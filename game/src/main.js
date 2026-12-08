// main.js — the game itself: the loop, the state machine (title, play,
// goal, full-time, penalty shootout), scoring, passing and shooting, and
// the glue between input, physics, AI and rendering. The game runs from
// its own files only and needs no network.

import { BALL, CANVAS_H, CANVAS_W, GOAL_HALF, MATCH_SECONDS, PENALTY_KICKS, PITCH } from './config.js';
import { formation, driveAi, closestToBall, keeperDivePick, makeAiState } from './ai.js';
import { sfx, toggleMute, unlockAudio } from './audio.js';
import { initInput, isPowerHeld, mousePos, moveDirection, shotPower, sprintHeld, takeClick, takeKey, takePass, takeShot } from './input.js';
import { kickBall, makeBall, makePlayer, movePlayer, passBall, resolvePlayerBall, updateBall } from './physics.js';
import { drawBall, drawCrowd, drawFullTime, drawGoal, drawGoalBanner, drawHud, drawPenalty, drawPitch, drawPlayer, drawPowerBar, drawStatsStrip, drawTitle } from './render.js';
import { stageShot, shotTime } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;

const params = new URLSearchParams(location.search);
const shotParam = Number(params.get('shot') || 0);

function makeTeams() {
  const homeSpots = formation('home');
  const awaySpots = formation('away');
  const home = homeSpots.map((s, i) => makePlayer('home', i + 1, s.x, s.y));
  const away = awaySpots.map((s, i) => makePlayer('away', i + 1, s.x, s.y));
  return { home, away };
}

function freshState(mode) {
  const { home, away } = makeTeams();
  return {
    mode, // 'match' or 'penalty'
    phase: mode === 'penalty' ? 'penalty' : 'play',
    score: { home: 0, away: 0 },
    clock: MATCH_SECONDS,
    players: [...home, ...away],
    home,
    away,
    ball: makeBall(),
    controlled: home[4],
    stats: {
      shots: { home: 0, away: 0 },
      shotsOnTarget: { home: 0, away: 0 },
      possession: { home: 50 },
      possTime: { home: 0, away: 0 },
    },
    scorers: [],
    bannerT: 0,
    lastScorer: '',
    confetti: [],
    netShakeLeft: 0,
    netShakeRight: 0,
    crowdWave: 0,
    power: 0,
    ai: makeAiState(),
    penalty: { taken: 0, aim: 0, results: [], phase: 'aim', keeperPick: 0, flight: 0 },
    time: 0,
    goalT: 0,
    kickoffT: 0,
  };
}

// The title screen is its own little state, with a pitch behind it.
let state = freshState('match');
state.phase = 'title';
let titleDemo = freshState('match');
titleDemo.phase = 'play';

function resetPositions(s) {
  const { home, away } = makeTeams();
  s.home = home;
  s.away = away;
  s.players = [...home, ...away];
  s.ball = makeBall();
  s.controlled = home[4];
}

function kickoff(s) {
  resetPositions(s);
  s.phase = 'play';
  s.kickoffT = 0;
  s.ball.lastTouch = 'home';
}

/** A confetti burst for a goal, seeded so replays look the same. */
function burstConfetti(s) {
  let seed = 4242 + s.score.home * 97 + s.score.away * 13;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const colors = ['#ffd166', '#e8542f', '#2f6fd6', '#7ec850', '#ff8fb2', '#ffffff'];
  s.confetti = [];
  for (let i = 0; i < 110; i++) {
    s.confetti.push({
      x: 300 + rnd() * 680,
      y: 100 + rnd() * 220,
      fall: rnd() * 300,
      rot: rnd() * Math.PI * 2,
      color: colors[Math.floor(rnd() * colors.length)],
    });
  }
}

function onGoal(s, team) {
  s.score[team]++;
  const scorer = team === 'home'
    ? `No. 9 RAKA heads it home — SENJA ${s.score.home}-${s.score.away}`
    : `No. 7 DIMAS finishes — BIRU ${s.score.away}-${s.score.home}`;
  s.lastScorer = scorer;
  s.scorers.push(
    team === 'home'
      ? `9 Raka (SENJA) ${Math.round(MATCH_SECONDS - s.clock)}'`
      : `7 Dimas (BIRU) ${Math.round(MATCH_SECONDS - s.clock)}'`,
  );
  s.phase = 'goal';
  s.goalT = 0;
  s.bannerT = 0;
  s.crowdWave = 1;
  if (team === 'home') s.netShakeRight = 1;
  else s.netShakeLeft = 1;
  burstConfetti(s);
  sfx.goal();
}

function endMatch(s) {
  s.phase = 'fulltime';
  sfx.whistleFullTime();
  s.crowdWave = 0;
}

/** The best pass target: forward, in the direction the player faces. */
function bestPassTarget(s, from) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of s.home) {
    if (mate === from || mate.num === 1) continue;
    const dx = mate.x - from.x;
    const dy = mate.y - from.y;
    const d = Math.hypot(dx, dy) || 1;
    const forward = dx / d; // toward the enemy goal
    const facing = Math.cos(from.face) * (dx / d) + Math.sin(from.face) * (dy / d);
    const score = forward * 0.8 + facing * 1.2 - d / 900;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

function shootAtGoal(s, from, power) {
  const cy = PITCH.y + PITCH.h / 2;
  const dir = moveDirection();
  const aimY = cy + dir.y * 66 + (Math.random() - 0.5) * 20;
  const goalX = PITCH.x + PITCH.w;
  s.stats.shots[from.team]++;
  if (Math.abs(aimY - cy) < GOAL_HALF - 6) s.stats.shotsOnTarget[from.team]++;
  kickBall(s.ball, from, goalX, aimY, power);
  sfx.kick(power);
}

// ---------------------------------------------------------------- the loop

function updateMatch(s, dt) {
  // Possession follows the last touch.
  s.stats.possTime[s.ball.lastTouch] += dt;
  const total = s.stats.possTime.home + s.stats.possTime.away;
  if (total > 0) s.stats.possession.home = Math.round((s.stats.possTime.home / total) * 100);

  // The human controls the closest outfield SENJA player to the ball.
  const outfield = s.home.filter((p) => p.num !== 1);
  s.controlled = closestToBall(outfield, s.ball) || s.controlled;

  // Human input.
  const dir = moveDirection();
  movePlayer(s.controlled, dir.x, dir.y, sprintHeld(), dt);
  if (takePass()) {
    const target = bestPassTarget(s, s.controlled);
    if (target && Math.hypot(s.ball.x - s.controlled.x, s.ball.y - s.controlled.y) < 60) {
      passBall(s.ball, s.controlled, target);
      sfx.pass();
    }
  }
  const shot = takeShot();
  if (shot !== null) {
    const near = Math.hypot(s.ball.x - s.controlled.x, s.ball.y - s.controlled.y) < 70;
    if (near && shot > 0.05) shootAtGoal(s, s.controlled, shot);
  }
  s.power = shotPower();

  // The computer drives everyone else.
  for (const p of s.players) {
    if (p === s.controlled) continue;
    const mates = p.team === 'home' ? s.home : s.away;
    const foes = p.team === 'home' ? s.away : s.home;
    driveAi(s.ai, p, mates, foes, s.ball, s.controlled, dt);
  }

  resolvePlayerBall(s.players, s.ball, dt);
  const event = updateBall(s.ball, dt);
  // Only a live match scores: the title demo runs the same update, and its
  // ball may sit in a net after a demo goal without ending anything.
  if ((event === 'home' || event === 'away') && s.phase === 'play') onGoal(s, event);
  if (event === 'post') sfx.bounce();

  s.clock -= dt;
  if (s.clock <= 0) {
    s.clock = 0;
    endMatch(s);
  }
}

function updateGoalPause(s, dt) {
  s.goalT += dt;
  s.bannerT += dt;
  s.netShakeLeft = Math.max(0, s.netShakeLeft - dt * 0.7);
  s.netShakeRight = Math.max(0, s.netShakeRight - dt * 0.7);
  s.crowdWave = Math.max(0, s.crowdWave - dt * 0.45);
  // The ball settles in the net; the scorer keeps running.
  s.ball.vx *= Math.max(0, 1 - 3 * dt);
  s.ball.vy *= Math.max(0, 1 - 3 * dt);
  if (s.goalT > 2.4) kickoff(s);
}

function updatePenalty(s, dt) {
  const p = s.penalty;
  const cy = PITCH.y + PITCH.h / 2;
  const shooter = s.home[4];
  const keeper = s.away[0];
  const goalX = PITCH.x + PITCH.w;

  if (p.phase === 'aim') {
    const dir = moveDirection();
    if (dir.y !== 0) p.aim = Math.max(-1, Math.min(1, p.aim + dir.y * dt * 1.6));
    shooter.x = PITCH.x + PITCH.w - 330;
    shooter.y = cy + 10;
    shooter.face = 0;
    keeper.x = goalX - 30;
    keeper.y = cy + Math.sin(s.time * 1.5) * 18;
    keeper.face = Math.PI;
    s.ball.x = shooter.x + 26;
    s.ball.y = shooter.y + 6;
    s.ball.vx = 0;
    s.ball.vy = 0;
    s.ball.z = 0;
    s.power = shotPower();
    const shot = takeShot();
    if (shot !== null && shot > 0.05) {
      p.keeperPick = keeperDivePick(Math.random);
      p.phase = 'flight';
      p.flight = 0;
      const aimY = cy + p.aim * 56;
      const aimX = goalX + 8;
      s.stats.shots.home++;
      if (Math.abs(p.aim) < 0.95) s.stats.shotsOnTarget.home++;
      kickBall(s.ball, shooter, aimX, aimY, Math.max(0.55, shot));
      sfx.kick(shot);
    }
  } else if (p.phase === 'flight') {
    p.flight += dt;
    // The keeper dives toward his pick.
    const diveY = cy + p.keeperPick * 56;
    keeper.y += (diveY - keeper.y) * Math.min(1, dt * 7);
    keeper.x = goalX - 46;
    updateBall(s.ball, dt);
    if (p.flight > 0.55 || s.ball.x > goalX - 4) {
      const saved = Math.abs(p.keeperPick - Math.round(p.aim)) < 0.5 && Math.abs(p.aim) < 1.2;
      const scored = !saved && s.ball.x > goalX - 10;
      p.results.push(scored);
      p.taken++;
      if (scored) {
        s.score.home++;
        s.scorers.push(`Kick ${p.taken} — scored`);
        s.lastScorer = `GOAL! Kick ${p.taken} beats the keeper`;
        s.bannerT = 0;
        s.crowdWave = 1;
        s.netShakeRight = 1;
        burstConfetti(s);
        sfx.goal();
      } else {
        s.lastScorer = `SAVED! The keeper reads kick ${p.taken}`;
        sfx.save();
      }
      p.phase = 'result';
      p.flight = 0;
    }
  } else {
    // Result pause, then the next kick or the shootout report.
    p.flight += dt;
    s.bannerT += dt;
    s.netShakeRight = Math.max(0, s.netShakeRight - dt * 0.7);
    s.crowdWave = Math.max(0, s.crowdWave - dt * 0.45);
    if (p.flight > 1.8) {
      if (p.taken >= PENALTY_KICKS) {
        s.phase = 'fulltime';
        sfx.whistleFullTime();
      } else {
        p.phase = 'aim';
        p.aim = 0;
        s.ball.vx = 0;
        s.ball.vy = 0;
      }
    }
  }
}

function update(s, dt) {
  s.time += dt;
  if (s.phase === 'play') updateMatch(s, dt);
  else if (s.phase === 'goal') updateGoalPause(s, dt);
  else if (s.phase === 'penalty') updatePenalty(s, dt);
}

function render(s) {
  const t = s.time;
  drawCrowd(ctx, t, s.crowdWave);
  drawPitch(ctx);
  drawGoal(ctx, 'left', s.netShakeLeft, t);
  drawGoal(ctx, 'right', s.netShakeRight, t);

  if (s.phase === 'title') {
    // A quiet demo match plays behind the title.
    for (const p of titleDemo.players) drawPlayer(ctx, p, false);
    drawBall(ctx, titleDemo.ball);
    drawHud(ctx, { ...s, score: { home: 0, away: 0 }, clock: MATCH_SECONDS, mode: 'match' });
    drawTitle(ctx, t, mousePos());
    return;
  }

  // Players, sorted so lower ones draw over higher ones.
  const ordered = [...s.players].sort((a, b) => a.y - b.y);
  for (const p of ordered) drawPlayer(ctx, p, s.phase === 'play' && p === s.controlled);
  drawBall(ctx, s.ball);
  drawHud(ctx, s);
  if (s.phase === 'play' || s.phase === 'goal') {
    drawStatsStrip(ctx, s);
    if (s.phase === 'play' && s.controlled) {
      drawPowerBar(ctx, s.power, s.controlled.x, s.controlled.y - 56);
    }
  }
  if (s.phase === 'goal') drawGoalBanner(ctx, s, t);
  if (s.phase === 'penalty') {
    drawPenalty(ctx, s, t);
    if (s.penalty.phase === 'result' && s.penalty.results[s.penalty.results.length - 1]) {
      drawGoalBanner(ctx, s, t);
    }
    if (s.phase === 'penalty') drawPowerBar(ctx, s.power, PITCH.x + PITCH.w - 330, PITCH.y + PITCH.h / 2 - 90);
  }
  if (s.phase === 'fulltime') {
    if (s.mode === 'penalty') {
      drawFullTime(ctx, {
        ...s,
        score: { home: s.score.home, away: PENALTY_KICKS - s.score.home },
        scorers: s.scorers.length ? s.scorers : ['No kicks scored'],
      });
    } else {
      drawFullTime(ctx, s);
    }
  }
}

function startMode(mode) {
  unlockAudio();
  state = freshState(mode);
  if (mode === 'match') {
    sfx.whistleStart();
  }
}

function titleInput() {
  if (takeKey('1')) { startMode('match'); return; }
  if (takeKey('2')) { startMode('penalty'); return; }
  if (takeClick()) {
    const m = mousePos();
    if (m.y > 300 && m.y < 470) {
      if (m.x > 30 && m.x < 470) startMode('match');
      else if (m.x > 550 && m.x < 990) startMode('penalty');
    }
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (takeKey('m')) toggleMute();
  if (takeKey('r') && state.phase !== 'title') state.phase = 'title';
  if (state.phase === 'title') {
    // The demo behind the title keeps moving.
    updateMatch(titleDemo, dt);
    titleDemo.clock = MATCH_SECONDS;
    titleInput();
  } else {
    update(state, dt);
  }
  render(state);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot

initInput(canvas);
canvas.addEventListener('mousedown', unlockAudio, { once: true });

// Staged screenshots: ?shot=1..4 renders one frozen scene, no loop needed
// beyond a single frame, so the picture is the same every time.
if (shotParam >= 1 && shotParam <= 4) {
  const staged = stageShot(shotParam);
  staged.time = shotTime();
  render(staged);
  document.title = `SENJA DERBY II — shot ${shotParam}`;
  window.__senjaShot = shotParam;
} else {
  document.title = 'SENJA DERBY II — Make the best soccer game';
  requestAnimationFrame(frame);
}

// A handle for headless play-tests: window.__senja.state, .startMode.
window.__senja = {
  get state() { return state; },
  startMode,
  freshState,
  moveDir: moveDirection,
};
