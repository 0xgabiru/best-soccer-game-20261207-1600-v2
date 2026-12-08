// render.js — everything the eye sees: the stands and their wave, the
// marked pitch, the goals and their nets, the players as facing figures
// (not discs), and the ball with its shadow and speed streak. All drawing
// is plain Canvas 2D; nothing here loads a file.

import { BALL, CANVAS_H, CANVAS_W, CROWD_COLORS, GOAL_DEPTH, GOAL_HALF, HUD_H, PITCH, PLAYER, TEAMS } from './config.js';

// One dot per seat, placed once so the crowd never shimmers between frames.
const crowdSeats = [];
(function seedCrowd() {
  let s = 1234567;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let band = 0; band < 2; band++) {
    const y0 = band === 0 ? HUD_H + 4 : PITCH.y + PITCH.h + 20;
    const y1 = band === 0 ? PITCH.y - 4 : CANVAS_H - 8;
    for (let y = y0; y < y1; y += 13) {
      for (let x = 8; x < CANVAS_W - 8; x += 11) {
        crowdSeats.push({
          x: x + rnd() * 6,
          y: y + rnd() * 5,
          r: 2.6 + rnd() * 1.8,
          c: CROWD_COLORS[Math.floor(rnd() * CROWD_COLORS.length)],
          ph: rnd() * Math.PI * 2,
        });
      }
    }
  }
})();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The stands: rows of coloured dots. `wave` 0..1 lifts a travelling wave. */
export function drawCrowd(ctx, t, wave) {
  ctx.fillStyle = '#1d2b45';
  ctx.fillRect(0, HUD_H, CANVAS_W, PITCH.y - HUD_H);
  ctx.fillRect(0, PITCH.y + PITCH.h + 16, CANVAS_W, CANVAS_H - (PITCH.y + PITCH.h + 16));
  for (const s of crowdSeats) {
    let lift = 0;
    if (wave > 0) {
      // A wave travels left to right; each seat jumps as it passes.
      const phase = (s.x / CANVAS_W) * Math.PI * 4 - t * 5;
      lift = Math.max(0, Math.sin(phase)) * 9 * wave;
    } else {
      lift = Math.sin(t * 2 + s.ph) * 0.8;
    }
    ctx.fillStyle = s.c;
    ctx.beginPath();
    ctx.arc(s.x, s.y - lift, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Advertising boards between the grass and the bottom stand.
  ctx.fillStyle = '#0e1626';
  ctx.fillRect(0, PITCH.y - 4, CANVAS_W, 4);
  ctx.fillRect(0, PITCH.y + PITCH.h, CANVAS_W, 16);
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ads = ['SENJA DERBY', 'MAKE.FUN', 'DERBY NIGHT', '5v5 • 2 MINUTES'];
  ads.forEach((a, i) => {
    ctx.fillStyle = i % 2 ? '#ffd166' : '#ffffff';
    ctx.fillText(a, 160 + i * 320, PITCH.y + PITCH.h + 8);
  });
}

/** The grass: mowing stripes, lines, boxes, spots and the centre circle. */
export function drawPitch(ctx) {
  const { x, y, w, h } = PITCH;
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 ? '#2f9e44' : '#2b8f3d';
    ctx.fillRect(x + (w / 12) * i, y, w / 12 + 1, h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes and six-yard boxes, both ends.
  for (const side of [0, 1]) {
    const gx = side === 0 ? x : x + w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(gx, gx + dir * 168), y + h / 2 - 150, 168, 300);
    ctx.strokeRect(Math.min(gx, gx + dir * 66), y + h / 2 - 92, 66, 184);
    ctx.beginPath();
    ctx.arc(gx + dir * 118, y + h / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx, y + h / 2, 78, side === 0 ? -Math.PI / 2 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI * 1.5);
    ctx.stroke();
  }
  // Corner arcs.
  for (const [cx, cy, a0, a1] of [
    [x, y, 0, Math.PI / 2], [x + w, y, Math.PI / 2, Math.PI],
    [x + w, y + h, Math.PI, Math.PI * 1.5], [x, y + h, Math.PI * 1.5, Math.PI * 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 16, a0, a1);
    ctx.stroke();
  }
}

/**
 * A goal at one end: posts, a net that ripples (`netShake` 0..1), and the
 * mouth the ball must cross. `side` is 'left' or 'right'.
 */
export function drawGoal(ctx, side, netShake, t) {
  const cy = PITCH.y + PITCH.h / 2;
  const gx = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
  const dir = side === 'left' ? -1 : 1;
  // Net: a mesh that bulges when the ball hits it.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  const bulge = netShake * 10;
  for (let i = 0; i <= 6; i++) {
    const ny = cy - GOAL_HALF + (i * GOAL_HALF * 2) / 6;
    const sag = Math.sin(t * 14 + i) * netShake * 3;
    ctx.beginPath();
    ctx.moveTo(gx, ny);
    ctx.quadraticCurveTo(gx + dir * (GOAL_DEPTH * 0.6 + bulge), ny + sag, gx + dir * GOAL_DEPTH, ny);
    ctx.stroke();
  }
  for (let i = 0; i <= 4; i++) {
    const nx = gx + dir * (i * GOAL_DEPTH) / 4;
    ctx.beginPath();
    ctx.moveTo(nx, cy - GOAL_HALF);
    ctx.lineTo(nx, cy + GOAL_HALF);
    ctx.stroke();
  }
  ctx.restore();
  // Posts and crossbar.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(gx - 3, cy - GOAL_HALF - 3, 6, 6);
  ctx.fillRect(gx - 3, cy + GOAL_HALF - 3, 6, 6);
  ctx.fillRect(gx - 3, cy - GOAL_HALF - 3, 6, GOAL_HALF * 2 + 6);
}

/** A player's sprint trail: fading footprints behind a running figure. */
function drawTrail(ctx, p) {
  for (const s of p.trail) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.x, s.y + 12, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * A player as a facing figure: a soft shadow, a kit body with a stripe,
 * shorts, a head that leads the direction of travel, and the shirt number.
 * `controlled` draws the selection ring and arrow.
 */
export function drawPlayer(ctx, p, controlled) {
  const team = TEAMS[p.team];
  drawTrail(ctx, p);
  // Shadow on the grass.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 15, 15, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (controlled) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    // Arrow above the controlled player.
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 34);
    ctx.lineTo(p.x - 7, p.y - 44);
    ctx.lineTo(p.x + 7, p.y - 44);
    ctx.closePath();
    ctx.fill();
  }

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.face);
  // Body: a capsule in the kit colour, stripe across the chest.
  ctx.fillStyle = team.kit;
  roundRect(ctx, -13, -10, 26, 20, 9);
  ctx.fill();
  ctx.fillStyle = team.trim;
  ctx.fillRect(-2, -10, 5, 20);
  // Shorts behind the body.
  ctx.fillStyle = team.shorts;
  roundRect(ctx, -16, -8, 7, 16, 3);
  ctx.fill();
  // Head leads the run: a circle at the front, hair on top.
  ctx.fillStyle = team.skin;
  ctx.beginPath();
  ctx.arc(16, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c1a17';
  ctx.beginPath();
  ctx.arc(15, -3, 7, Math.PI, Math.PI * 2);
  ctx.fill();
  // Facing tick: a small nose so the direction reads at a glance.
  ctx.fillStyle = team.skin;
  ctx.beginPath();
  ctx.moveTo(23, -3);
  ctx.lineTo(27, 0);
  ctx.lineTo(23, 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Shirt number, upright so it always reads.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 1);
}

/** The ball: a shadow on the grass, a speed streak, then the ball itself. */
export function drawBall(ctx, ball) {
  for (const s of ball.trail) {
    ctx.globalAlpha = s.a * 0.5;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(ball.x, ball.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Shadow stays on the ground even when the ball rises.
  const h = ball.z;
  ctx.fillStyle = `rgba(0,0,0,${0.3 - Math.min(0.18, h / 500)})`;
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 8, 10 - Math.min(4, h / 40), 4, 0, 0, Math.PI * 2);
  ctx.fill();
  const by = ball.y - h;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Pentagon patches so the ball reads while it moves.
  ctx.fillStyle = '#222222';
  ctx.beginPath();
  ctx.arc(ball.x - 3, by - 2, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ball.x + 4, by + 3, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ball.x + 3, by - 5, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

// ---------------------------------------------------------------- HUD

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The top bar: title, scoreboard and clock, always on screen. */
export function drawHud(ctx, state) {
  ctx.fillStyle = '#101c33';
  ctx.fillRect(0, 0, CANVAS_W, HUD_H);
  ctx.fillStyle = '#e8542f';
  ctx.fillRect(0, HUD_H - 4, CANVAS_W, 4);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('SENJA DERBY II', 18, HUD_H / 2 - 1);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '13px sans-serif';
  ctx.fillText('Make the best soccer game', 18, HUD_H - 16);

  // Scoreboard, centred.
  const cx = CANVAS_W / 2;
  ctx.fillStyle = '#0b1526';
  roundRect(ctx, cx - 190, 8, 380, 42, 10);
  ctx.fill();
  ctx.strokeStyle = '#2c4a7a';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#ff8a5c';
  ctx.fillText('SENJA', cx - 128, 29);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`${state.score.home}  -  ${state.score.away}`, cx, 29);
  ctx.fillStyle = '#7fb2ff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('BIRU', cx + 128, 29);

  // Clock, right.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  const clockText = state.mode === 'penalty'
    ? `KICKS ${state.penalty.taken}/5`
    : fmtClock(state.clock);
  ctx.fillText(clockText, CANVAS_W - 18, 22);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '12px sans-serif';
  ctx.fillText(state.mode === 'penalty' ? 'PENALTY SHOOTOUT' : 'QUICK MATCH • 5v5', CANVAS_W - 18, 44);
}

/**
 * The stats strip: shots on target, possession and the controlled player's
 * stamina, as a floating pill over the bottom of the pitch.
 */
export function drawStatsStrip(ctx, state) {
  const w = 620;
  const h = 34;
  const x = (CANVAS_W - w) / 2;
  const y = PITCH.y + PITCH.h - 42;
  ctx.fillStyle = 'rgba(10,18,34,0.88)';
  roundRect(ctx, x, y, w, h, 17);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`SHOTS ON TARGET  ${state.stats.shotsOnTarget.home} - ${state.stats.shotsOnTarget.away}`, x + 16, y + h / 2);
  const poss = state.stats.possession.home;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`POSSESSION  ${poss}% - ${100 - poss}%`, x + 250, y + h / 2);
  // Stamina bar of the controlled player.
  const st = state.controlled ? state.controlled.stamina : 100;
  ctx.fillStyle = '#9fb4d8';
  ctx.fillText('STAMINA', x + 448, y + h / 2);
  ctx.fillStyle = '#22314f';
  roundRect(ctx, x + 512, y + 11, 92, 12, 6);
  ctx.fill();
  ctx.fillStyle = st > 30 ? '#7ec850' : '#e8542f';
  roundRect(ctx, x + 512, y + 11, Math.max(8, 92 * st / 100), 12, 6);
  ctx.fill();
}

/** The power bar that fills while a shot is charged. */
export function drawPowerBar(ctx, power, x, y) {
  if (power <= 0.01) return;
  const w = 130;
  const h = 12;
  ctx.fillStyle = 'rgba(10,18,34,0.9)';
  roundRect(ctx, x - w / 2, y, w, h, 6);
  ctx.fill();
  const hue = power < 0.5 ? '#7ec850' : power < 0.8 ? '#ffd166' : '#e8542f';
  ctx.fillStyle = hue;
  roundRect(ctx, x - w / 2 + 2, y + 2, (w - 4) * power, h - 4, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('POWER', x, y - 8);
}

/** The GOAL! banner with the scorer, plus falling confetti. */
export function drawGoalBanner(ctx, state, t) {
  const cx = CANVAS_W / 2;
  const cy = 300;
  ctx.save();
  ctx.globalAlpha = Math.min(1, state.bannerT * 3);
  ctx.fillStyle = 'rgba(10,18,34,0.72)';
  roundRect(ctx, cx - 330, cy - 74, 660, 148, 18);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('GOAL!', cx, cy - 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(state.lastScorer || 'SENJA scores!', cx, cy + 34);
  ctx.restore();
  // Confetti.
  for (const c of state.confetti) {
    ctx.fillStyle = c.color;
    ctx.save();
    ctx.translate(c.x, c.y + ((t * 60 + c.fall) % 300));
    ctx.rotate(c.rot + t);
    ctx.fillRect(-4, -2, 8, 4);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- screens

/** The title screen: the game's name, two mode cards, and the controls. */
export function drawTitle(ctx, t, hover) {
  ctx.fillStyle = 'rgba(8,14,28,0.82)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText('SENJA DERBY II', CANVAS_W / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('A sunset derby under the lights — 5v5, stamina, and shots that rise.', CANVAS_W / 2, 205);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '16px sans-serif';
  ctx.fillText('Two modes • Passing, pressing, shooting • A match that can end', CANVAS_W / 2, 236);

  const cards = [
    { key: '1', title: 'QUICK MATCH', sub: '2 minutes • 5v5 • first to the final whistle', x: 250 },
    { key: '2', title: 'PENALTY SHOOTOUT', sub: '5 kicks • beat the keeper • sudden glory', x: 770 },
  ];
  for (const c of cards) {
    const hot = hover && hover.x > c.x - 220 && hover.x < c.x + 220 && hover.y > 300 && hover.y < 470;
    ctx.fillStyle = hot ? '#1d3a66' : '#14233d';
    roundRect(ctx, c.x - 220, 300, 440, 170, 16);
    ctx.fill();
    ctx.strokeStyle = hot ? '#ffd166' : '#2c4a7a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`PRESS ${c.key}  /  CLICK`, c.x, 330);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(c.title, c.x, 378);
    ctx.fillStyle = '#c7d6ee';
    ctx.font = '15px sans-serif';
    ctx.fillText(c.sub, c.x, 418);
  }

  ctx.fillStyle = '#9fb4d8';
  ctx.font = '15px sans-serif';
  ctx.fillText('Move  WASD / Arrows      Shoot  hold SPACE or mouse, release to fire      Pass  X      Sprint  SHIFT (uses stamina)      Mute  M', CANVAS_W / 2, 530);
  ctx.fillStyle = '#7f93b5';
  ctx.font = '13px sans-serif';
  ctx.fillText('An original game — no real clubs, no borrowed art. Built for make.fun.', CANVAS_W / 2, 566);
}

/** The full-time match report: result, scorers, shots and possession. */
export function drawFullTime(ctx, state) {
  ctx.fillStyle = 'rgba(8,14,28,0.86)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const cx = CANVAS_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText('FULL-TIME', cx, 96);
  const home = state.score.home;
  const away = state.score.away;
  const result = home > away ? 'SENJA WIN THE DERBY!' : away > home ? 'BIRU WIN THE DERBY!' : 'A DERBY DRAW UNDER THE LIGHTS';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`${result}`, cx, 148);
  ctx.font = 'bold 40px sans-serif';
  ctx.fillStyle = '#ff8a5c';
  ctx.fillText('SENJA', cx - 190, 210);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${home}  -  ${away}`, cx, 210);
  ctx.fillStyle = '#7fb2ff';
  ctx.fillText('BIRU', cx + 190, 210);

  // Report table.
  const y0 = 268;
  ctx.fillStyle = '#14233d';
  roundRect(ctx, cx - 360, y0, 720, 250, 16);
  ctx.fill();
  ctx.strokeStyle = '#2c4a7a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('MATCH REPORT', cx - 330, y0 + 28);
  const rows = [
    ['Goals', `${home}`, `${away}`],
    ['Shots', `${state.stats.shots.home}`, `${state.stats.shots.away}`],
    ['Shots on target', `${state.stats.shotsOnTarget.home}`, `${state.stats.shotsOnTarget.away}`],
    ['Possession', `${state.stats.possession.home}%`, `${100 - state.stats.possession.home}%`],
  ];
  ctx.font = '16px sans-serif';
  rows.forEach((r, i) => {
    const y = y0 + 66 + i * 34;
    ctx.fillStyle = '#c7d6ee';
    ctx.fillText(r[0], cx - 330, y);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(r[1], cx - 40, y);
    ctx.fillText(r[2], cx + 120, y);
    ctx.textAlign = 'left';
  });
  // Scorers.
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('SCORERS', cx + 190, y0 + 28);
  ctx.fillStyle = '#ffffff';
  ctx.font = '15px sans-serif';
  const scorers = state.scorers.length ? state.scorers : ['No goals — defences on top'];
  scorers.slice(0, 5).forEach((s, i) => {
    ctx.fillText(s, cx + 190, y0 + 66 + i * 26);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '15px sans-serif';
  ctx.fillText('Press R to play again  •  1 for Quick Match  •  2 for Penalties', cx, 566);
}

/** The penalty shootout scene: shooter, keeper, aim marker and kick tally. */
export function drawPenalty(ctx, state, t) {
  const cy = PITCH.y + PITCH.h / 2;
  const goalX = PITCH.x + PITCH.w - 40;
  drawGoal(ctx, 'right', state.netShake, t);
  // Aim marker: where the shot will go.
  const aimY = cy + state.penalty.aim * 56;
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(goalX - 10, aimY, 16 + Math.sin(t * 4) * 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(goalX - 10, aimY, 3, 0, Math.PI * 2);
  ctx.fill();
  // Kick tally.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#ffffff';
  const marks = state.penalty.results.map((r) => (r ? '●' : '○')).join('  ');
  ctx.fillText(`KICKS  ${marks || '— — — — —'}`, CANVAS_W / 2, PITCH.y + PITCH.h - 60);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '15px sans-serif';
  ctx.fillText('Aim with W/S or Up/Down, hold SPACE to charge, release to shoot', CANVAS_W / 2, PITCH.y + PITCH.h - 34);
}
