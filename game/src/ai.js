// ai.js — the computer side of the match: teammates who spread out and
// offer a pass, opponents who press the carrier, and keepers who guard
// their line and dive at shots. The human's team uses the same brains for
// its four off-ball players.

import { AI_THINK, GOAL_HALF, PITCH, PLAYER } from './config.js';
import { movePlayer } from './physics.js';

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The closest player of a team to the ball. */
export function closestToBall(players, ball) {
  let best = null;
  let bd = Infinity;
  for (const p of players) {
    const d = dist(p, ball);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/**
 * Where a midfielder or forward should stand: their formation anchor, slid
 * toward the ball so the team shapes around play instead of standing still.
 */
export function supportSpot(p, ball, attackRight) {
  const shift = (ball.x - (PITCH.x + PITCH.w / 2)) / (PITCH.w / 2);
  const lean = attackRight ? 1 : -1;
  return {
    x: p.home.x + shift * 130 * lean,
    y: p.home.y + (ball.y - (PITCH.y + PITCH.h / 2)) * 0.28,
  };
}

export function makeAiState() {
  return { timer: 0, targets: new Map() };
}

/**
 * Drive one computer-controlled player for a frame. `mates` are the player's
 * own team, `foes` the other team, `controlled` is the human's player (never
 * steered by AI). Keepers get special handling: they hug their line and
 * dive at a fast ball heading for their goal.
 */
export function driveAi(ai, p, mates, foes, ball, controlled, dt) {
  ai.timer -= dt;
  if (ai.timer <= 0) {
    ai.timer = AI_THINK;
    ai.targets.clear();
  }

  const isKeeper = p.num === 1;
  const cy = PITCH.y + PITCH.h / 2;
  const ownGoalX = p.team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
  const attackRight = p.team === 'home';

  if (isKeeper) {
    // Guard the line: track the ball's height, stay a step off the line.
    const guardX = ownGoalX + (attackRight ? 26 : -26);
    const wantY = Math.max(cy - GOAL_HALF + 14, Math.min(cy + GOAL_HALF - 14, ball.y));
    // Dive: a fast ball heading for this goal gets a lunge across it.
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const comingIn = attackRight ? ball.vx < -260 : ball.vx > 260;
    const nearGoal = Math.abs(ball.x - ownGoalX) < 320;
    if (comingIn && nearGoal && ballSpeed > 300) {
      const diveY = Math.max(cy - GOAL_HALF + 10, Math.min(cy + GOAL_HALF - 10, ball.y + ball.vy * 0.25));
      movePlayer(p, guardX - p.x, (diveY - p.y) * 2.2, true, dt);
      return;
    }
    movePlayer(p, guardX - p.x, wantY - p.y, false, dt);
    return;
  }

  const carrier = closestToBall([...mates, ...foes], ball);
  const myTeamHasIt = carrier && carrier.team === p.team;
  const iAmClosestMate = closestToBall(mates, ball) === p;

  if (myTeamHasIt) {
    if (iAmClosestMate && carrier === p) {
      // I have the ball: dribble toward the enemy goal, veering off the
      // nearest defender instead of running straight into them.
      const goalX = attackRight ? PITCH.x + PITCH.w : PITCH.x;
      let dx = goalX - p.x;
      let dy = (cy - p.y) * 0.4;
      const nearestFoe = closestToBall(foes, p);
      if (nearestFoe && dist(nearestFoe, p) < 90) {
        dy += (p.y < nearestFoe.y ? -1 : 1) * 120;
      }
      movePlayer(p, dx, dy, false, dt);
    } else {
      const spot = supportSpot(p, ball, attackRight);
      movePlayer(p, spot.x - p.x, spot.y - p.y, false, dt);
    }
    return;
  }

  // The other team has it: the closest mate presses, the rest mark space.
  if (iAmClosestMate) {
    movePlayer(p, ball.x - p.x, ball.y - p.y, true, dt);
  } else {
    const spot = supportSpot(p, ball, attackRight);
    // Drop slightly goal-side so a through pass has to beat us.
    const goalSide = attackRight ? -70 : 70;
    movePlayer(p, spot.x + goalSide - p.x, spot.y - p.y, false, dt);
  }
}

/** A keeper's dive pick for the penalty shootout: left, middle or right. */
export function keeperDivePick(random) {
  const r = random();
  if (r < 0.38) return -1;
  if (r < 0.76) return 1;
  return 0;
}

/** Formation anchors for a 5v5 team, facing right (home) or left (away). */
export function formation(team) {
  const L = PITCH.x;
  const R = PITCH.x + PITCH.w;
  const T = PITCH.y;
  const B = PITCH.y + PITCH.h;
  const cy = (T + B) / 2;
  const m = team === 'home' ? 1 : -1;
  const at = (fx, fy) => ({
    x: (L + R) / 2 + fx * m * (PITCH.w / 2),
    y: cy + fy * (PITCH.h / 2),
  });
  return [
    at(-0.86, 0), // 1 keeper
    at(-0.42, -0.52), // 2 left back
    at(-0.42, 0.52), // 3 right back
    at(0.05, 0), // 4 midfield
    at(0.42, 0), // 5 striker
  ];
}
