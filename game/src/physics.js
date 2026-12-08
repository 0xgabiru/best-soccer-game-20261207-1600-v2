// physics.js — the ball and the players: movement, friction, bounces,
// goal detection and the shot that rises. No rendering here, only numbers.

import { BALL, GOAL_DEPTH, GOAL_HALF, PITCH, PLAYER } from './config.js';

export function makeBall() {
  return {
    x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2,
    vx: 0, vy: 0, z: 0, vz: 0,
    lastTouch: 'home', // which team touched it last (drives possession)
    trail: [], // recent ground positions, for the speed streak
  };
}

export function makePlayer(team, num, x, y) {
  return {
    team, num, x, y, vx: 0, vy: 0,
    face: team === 'home' ? 0 : Math.PI, // radians the figure looks toward
    stamina: PLAYER.staminaMax,
    sprinting: false,
    exhausted: false,
    home: { x, y }, // formation anchor the AI returns to
    trail: [],
  };
}

/** Clamp a point inside the pitch, leaving room for the goal mouths. */
export function clampToPitch(p, r) {
  p.x = Math.max(PITCH.x + r, Math.min(PITCH.x + PITCH.w - r, p.x));
  p.y = Math.max(PITCH.y + r, Math.min(PITCH.y + PITCH.h - r, p.y));
}

/**
 * Move a player toward a direction for one frame. Sprinting costs stamina;
 * an exhausted player cannot sprint until stamina recovers past 30.
 */
export function movePlayer(p, dx, dy, sprint, dt) {
  const len = Math.hypot(dx, dy);
  if (len > 0.01) {
    p.face = Math.atan2(dy, dx);
    const wantSprint = sprint && !p.exhausted && p.stamina > 0;
    p.sprinting = wantSprint;
    const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const tx = (dx / len) * speed;
    const ty = (dy / len) * speed;
    p.vx += (tx - p.vx) * Math.min(1, PLAYER.accel * dt / speed);
    p.vy += (ty - p.vy) * Math.min(1, PLAYER.accel * dt / speed);
    if (wantSprint) {
      p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
      if (p.stamina <= PLAYER.exhaustedAt) p.exhausted = true;
    } else {
      p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
      if (p.exhausted && p.stamina > 30) p.exhausted = false;
    }
  } else {
    p.sprinting = false;
    p.vx *= Math.max(0, 1 - 8 * dt);
    p.vy *= Math.max(0, 1 - 8 * dt);
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
    if (p.exhausted && p.stamina > 30) p.exhausted = false;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  clampToPitch(p, PLAYER.radius);
  if (p.sprinting) {
    p.trail.push({ x: p.x, y: p.y, a: 0.35 });
    if (p.trail.length > 8) p.trail.shift();
  }
  for (const t of p.trail) t.a -= dt * 0.5;
  p.trail = p.trail.filter((t) => t.a > 0);
}

/** Push the ball along when a carrier dribbles into it, and keep players apart. */
export function resolvePlayerBall(players, ball, dt) {
  for (const p of players) {
    const dx = ball.x - p.x;
    const dy = ball.y - p.y;
    const d = Math.hypot(dx, dy);
    const min = PLAYER.radius + BALL.radius - 2;
    if (d < min && d > 0.001) {
      const push = (min - d) / min;
      ball.x += (dx / d) * push * 6;
      ball.y += (dy / d) * push * 6;
      ball.vx += (p.vx * 0.55 + (dx / d) * BALL.dribblePush) * dt * 10;
      ball.vy += (p.vy * 0.55 + (dy / d) * BALL.dribblePush) * dt * 10;
      ball.lastTouch = p.team;
    }
  }
  // Players never overlap: separate each pair a little.
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER.radius * 2 - 2;
      if (d < min && d > 0.001) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        clampToPitch(a, PLAYER.radius);
        clampToPitch(b, PLAYER.radius);
      }
    }
  }
}

/**
 * Advance the ball one frame. Returns 'home' or 'away' when it crosses a goal
 * line inside the mouth, 'post' when it clips a post, or null.
 */
export function updateBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const decay = Math.pow(BALL.friction, dt);
  ball.vx *= decay;
  ball.vy *= decay;
  if (Math.hypot(ball.vx, ball.vy) < 6) { ball.vx = 0; ball.vy = 0; }

  // Height: a shot rises and falls back to the grass.
  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= 520 * dt;
    if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }
  }

  ball.trail.push({ x: ball.x, y: ball.y, a: 0.4 });
  if (ball.trail.length > 10) ball.trail.shift();
  for (const t of ball.trail) t.a -= dt * 0.9;
  ball.trail = ball.trail.filter((t) => t.a > 0);

  const cy = PITCH.y + PITCH.h / 2;
  const top = PITCH.x;
  const right = PITCH.x + PITCH.w;
  let event = null;

  // Goal lines: a ball crossing the line inside the mouth is a goal. The
  // mouth check comes before the wall clamp, or the wall would bounce every
  // shot back before it could cross.
  if (ball.x + BALL.radius > right) {
    if (Math.abs(ball.y - cy) < GOAL_HALF - 4 && ball.z < 40) {
      event = 'home';
    } else {
      const nearPost = Math.abs(ball.y - (cy - GOAL_HALF)) < BALL.radius + 3 || Math.abs(ball.y - (cy + GOAL_HALF)) < BALL.radius + 3;
      if (nearPost) { ball.vx = -Math.abs(ball.vx) * 0.7; event = 'post'; }
      else { ball.x = right - BALL.radius; ball.vx = -Math.abs(ball.vx) * BALL.wallBounce; }
    }
  }
  if (ball.x - BALL.radius < top) {
    if (Math.abs(ball.y - cy) < GOAL_HALF - 4 && ball.z < 40) {
      event = 'away';
    } else {
      const nearPost = Math.abs(ball.y - (cy - GOAL_HALF)) < BALL.radius + 3 || Math.abs(ball.y - (cy + GOAL_HALF)) < BALL.radius + 3;
      if (nearPost) { ball.vx = Math.abs(ball.vx) * 0.7; event = 'post'; }
      else { ball.x = top + BALL.radius; ball.vx = Math.abs(ball.vx) * BALL.wallBounce; }
    }
  }
  if (event) return event;

  // Side walls.
  if (ball.y - BALL.radius < PITCH.y) { ball.y = PITCH.y + BALL.radius; ball.vy = Math.abs(ball.vy) * BALL.wallBounce; }
  if (ball.y + BALL.radius > PITCH.y + PITCH.h) { ball.y = PITCH.y + PITCH.h - BALL.radius; ball.vy = -Math.abs(ball.vy) * BALL.wallBounce; }
  // Inside the net (past the line but outside the mouth's goal) the ball
  // is trapped by the net's back: it cannot fly through the goal frame.
  if (ball.x - BALL.radius < top - GOAL_DEPTH) { ball.x = top - GOAL_DEPTH + BALL.radius; ball.vx = Math.abs(ball.vx) * BALL.wallBounce; }
  if (ball.x + BALL.radius > right + GOAL_DEPTH) { ball.x = right + GOAL_DEPTH - BALL.radius; ball.vx = -Math.abs(ball.vx) * BALL.wallBounce; }
  return event;
}

/** Kick the ball from a player toward a target, with a power of 0..1. */
export function kickBall(ball, from, tx, ty, power) {
  const dx = tx - from.x;
  const dy = ty - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = BALL.shotMin + (BALL.maxKick - BALL.shotMin) * power;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = 60 + power * 190; // a harder shot rises higher
  ball.lastTouch = from.team;
}

/** A pass: a flat, fast ball straight to a teammate's feet. */
export function passBall(ball, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / d) * BALL.passSpeed;
  ball.vy = (dy / d) * BALL.passSpeed;
  ball.vz = 0;
  ball.lastTouch = from.team;
}
