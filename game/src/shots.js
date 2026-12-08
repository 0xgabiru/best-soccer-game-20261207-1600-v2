// shots.js — the four staged scenes the screenshots are taken from.
// Each one builds a full game state (the same shape main.js runs with),
// frozen at the moment the picture should catch: an attack, a pass, a
// goal, and the full-time report. Nothing here is random at run time: the
// seed is fixed, so the same shot number always stages the same scene.

import { BALL, GOAL_HALF, MATCH_SECONDS, PITCH } from './config.js';
import { formation, makeAiState } from './ai.js';
import { makeBall, makePlayer } from './physics.js';

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

function makeTeams() {
  const homeSpots = formation('home');
  const awaySpots = formation('away');
  const home = homeSpots.map((s, i) => makePlayer('home', i + 1, s.x, s.y));
  const away = awaySpots.map((s, i) => makePlayer('away', i + 1, s.x, s.y));
  for (const p of [...home, ...away]) {
    p.home = { x: p.x, y: p.y };
    p.face = p.team === 'home' ? 0 : Math.PI;
  }
  return { home, away };
}

function baseState() {
  const { home, away } = makeTeams();
  return {
    mode: 'match',
    phase: 'play',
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
    penalty: { taken: 0, aim: 0, results: [], phase: 'aim', keeperPick: 0 },
    time: 1.2, // frozen animation clock: the same shot always looks the same
  };
}

function makeConfetti(seed, n) {
  const rnd = seeded(seed);
  const colors = ['#ffd166', '#e8542f', '#2f6fd6', '#7ec850', '#ff8fb2', '#ffffff'];
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: 300 + rnd() * 680,
      y: 120 + rnd() * 200,
      fall: rnd() * 300,
      rot: rnd() * Math.PI * 2,
      color: colors[Math.floor(rnd() * colors.length)],
    });
  }
  return out;
}

function place(p, x, y, face, sprinting) {
  p.x = x;
  p.y = y;
  p.face = face;
  p.sprinting = sprinting;
  p.trail = sprinting
    ? [{ x: x - 26, y: y + 4, a: 0.3 }, { x: x - 52, y: y + 8, a: 0.18 }]
    : [];
}

/**
 * Shot 1 — the cover: a shot flying at the goal, the keeper diving, two
 * chasers sprinting in, and the power bar still glowing.
 */
function stageAttack() {
  const s = baseState();
  s.score = { home: 1, away: 0 };
  s.clock = 72;
  s.stats.shots = { home: 6, away: 3 };
  s.stats.shotsOnTarget = { home: 4, away: 1 };
  s.stats.possession.home = 58;
  s.power = 0.85;
  const cy = PITCH.y + PITCH.h / 2;
  // The ball is mid-flight, rising toward the top corner, close to goal.
  s.ball.x = PITCH.x + PITCH.w - 190;
  s.ball.y = cy - 58;
  s.ball.vx = 640;
  s.ball.vy = -60;
  s.ball.z = 34;
  s.ball.vz = 40;
  s.ball.trail = [
    { x: s.ball.x - 80, y: s.ball.y + 18, a: 0.4 },
    { x: s.ball.x - 160, y: s.ball.y + 34, a: 0.3 },
    { x: s.ball.x - 240, y: s.ball.y + 48, a: 0.18 },
  ];
  s.ball.lastTouch = 'home';
  // The shooter, just after the strike, and two chasers sprinting in.
  place(s.home[4], PITCH.x + PITCH.w - 380, cy - 16, 0, false);
  place(s.home[3], PITCH.x + PITCH.w - 520, cy + 120, 0.3, true);
  place(s.home[1], PITCH.x + PITCH.w - 660, cy - 150, 0.5, true);
  // The keeper dives across the mouth, body stretched toward the ball.
  place(s.away[0], PITCH.x + PITCH.w - 30, cy - 66, -1.35, true);
  s.away[0].trail = [{ x: PITCH.x + PITCH.w - 60, y: cy - 20, a: 0.3 }];
  // The rest hold a shape around the box.
  place(s.away[1], PITCH.x + PITCH.w - 190, cy - 130, Math.PI, false);
  place(s.away[2], PITCH.x + PITCH.w - 170, cy + 140, Math.PI, false);
  place(s.away[3], PITCH.x + PITCH.w - 380, cy + 60, Math.PI, false);
  place(s.away[4], PITCH.x + PITCH.w - 480, cy - 90, Math.PI, false);
  place(s.home[0], PITCH.x + 60, cy, 0, false);
  place(s.home[2], PITCH.x + PITCH.w - 640, cy + 170, 0, false);
  s.controlled = s.home[4];
  return s;
}

/** Shot 2 — open play: a pass travelling between two SENJA players. */
function stagePlay() {
  const s = baseState();
  s.clock = 94;
  s.stats.shots = { home: 2, away: 2 };
  s.stats.shotsOnTarget = { home: 1, away: 1 };
  s.stats.possession.home = 54;
  const cy = PITCH.y + PITCH.h / 2;
  const midX = PITCH.x + PITCH.w / 2;
  place(s.home[3], midX - 60, cy - 40, 0.4, false);
  place(s.home[4], midX + 210, cy + 90, -0.4, true);
  s.ball.x = midX + 60;
  s.ball.y = cy + 12;
  s.ball.vx = 420;
  s.ball.vy = 90;
  s.ball.trail = [{ x: midX - 20, y: cy - 24, a: 0.35 }];
  s.ball.lastTouch = 'home';
  place(s.away[3], midX + 90, cy - 110, Math.PI, true);
  place(s.away[1], midX - 190, cy + 130, Math.PI * 0.8, false);
  place(s.home[1], midX - 300, cy + 150, 0.2, false);
  place(s.home[2], midX - 260, cy - 170, 0.2, false);
  place(s.away[4], midX + 320, cy - 60, Math.PI, false);
  s.controlled = s.home[4];
  s.controlled.stamina = 64;
  return s;
}

/** Shot 3 — the goal: the ball has crossed the line, the net ripples. */
function stageGoal() {
  const s = baseState();
  s.phase = 'goal';
  s.score = { home: 2, away: 1 };
  s.clock = 41;
  s.stats.shots = { home: 8, away: 5 };
  s.stats.shotsOnTarget = { home: 5, away: 2 };
  s.stats.possession.home = 57;
  s.scorers = ['9 Raka (SENJA) 24\u2032', '7 Dimas (BIRU) 51\u2032', '9 Raka (SENJA) 79\u2032'];
  s.lastScorer = 'No. 9 RAKA — SENJA lead 2-1!';
  s.bannerT = 1;
  s.confetti = makeConfetti(99, 90);
  s.netShakeRight = 1;
  s.crowdWave = 1;
  const cy = PITCH.y + PITCH.h / 2;
  // The ball is inside the net, past the line.
  s.ball.x = PITCH.x + PITCH.w + 12;
  s.ball.y = cy - 30;
  s.ball.z = 12;
  s.ball.trail = [{ x: PITCH.x + PITCH.w - 90, y: cy - 20, a: 0.3 }];
  // The keeper is beaten, flat on the grass; the scorer wheels away.
  place(s.away[0], PITCH.x + PITCH.w - 60, cy + 40, Math.PI / 2, false);
  place(s.home[4], PITCH.x + PITCH.w - 320, cy - 110, -0.6, true);
  place(s.home[3], PITCH.x + PITCH.w - 420, cy + 30, 0, true);
  place(s.away[1], PITCH.x + PITCH.w - 240, cy - 150, Math.PI, false);
  place(s.away[2], PITCH.x + PITCH.w - 220, cy + 160, Math.PI, false);
  place(s.home[1], PITCH.x + PITCH.w - 560, cy + 140, 0, false);
  s.controlled = s.home[4];
  return s;
}

/** Shot 4 — full-time: the match report over the pitch. */
function stageFullTime() {
  const s = baseState();
  s.phase = 'fulltime';
  s.score = { home: 3, away: 2 };
  s.clock = 0;
  s.stats.shots = { home: 11, away: 8 };
  s.stats.shotsOnTarget = { home: 7, away: 4 };
  s.stats.possession.home = 56;
  s.scorers = [
    '9 Raka (SENJA) 24\u2032',
    '7 Dimas (BIRU) 51\u2032',
    '9 Raka (SENJA) 79\u2032',
    '4 Gilang (SENJA) 88\u2032',
    '10 Bara (BIRU) 90\u2032',
  ];
  return s;
}

/** Build the staged state for shot number 1..4. */
export function stageShot(n) {
  if (n === 1) return stageAttack();
  if (n === 2) return stagePlay();
  if (n === 3) return stageGoal();
  return stageFullTime();
}

/** The frozen animation clock a staged shot renders with. */
export function shotTime() {
  return 1.2;
}
