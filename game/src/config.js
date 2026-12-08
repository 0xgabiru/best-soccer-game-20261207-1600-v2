// config.js — every tunable number of SENJA DERBY II in one place.
// The pitch, the teams, the clock and the feel of the ball live here so the
// rest of the game reads them instead of inventing its own numbers.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// The pitch sits between the crowd stands: a top HUD bar, a top stand, the
// grass, then a bottom stand.
export const HUD_H = 58;
export const PITCH = { x: 64, y: 106, w: 1152, h: 528 };
export const GOAL_HALF = 78; // half the height of a goal mouth, in pixels
export const GOAL_DEPTH = 26; // how far the net sticks out past the line

export const MATCH_SECONDS = 120; // Quick Match is a 2-minute 5v5
export const PENALTY_KICKS = 5;

export const TEAMS = {
  home: {
    name: 'SENJA',
    full: 'Senja United',
    kit: '#e8542f', // sunset orange
    kitDark: '#b23a1d',
    trim: '#ffd166',
    shorts: '#26221f',
    skin: '#e8b98a',
  },
  away: {
    name: 'BIRU',
    full: 'Biru City',
    kit: '#2f6fd6', // evening blue
    kitDark: '#1d4a94',
    trim: '#bfe3ff',
    shorts: '#e8e8e8',
    skin: '#c98d5f',
  },
};

// How a player moves and tires.
export const PLAYER = {
  radius: 15,
  walkSpeed: 205,
  sprintSpeed: 305,
  accel: 1500,
  staminaMax: 100,
  sprintDrain: 26, // per second while sprinting
  staminaRegen: 15, // per second while not sprinting
  exhaustedAt: 12, // below this, no sprint until it recovers past 30
};

// How the ball behaves.
export const BALL = {
  radius: 10,
  friction: 0.62, // velocity kept per second on grass
  wallBounce: 0.55,
  maxKick: 760,
  passSpeed: 520,
  shotMin: 380,
  dribblePush: 26, // nudge the ball gets from a dribbling carrier
};

// AI reaction: how often the computer re-picks a target, in seconds.
export const AI_THINK = 0.25;

// Crowd colours, picked once per seat from this palette.
export const CROWD_COLORS = [
  '#f2f2f2', '#ffd166', '#e8542f', '#2f6fd6', '#7ec850',
  '#ff8fb2', '#8a5cf6', '#f2a541', '#c9c9c9', '#4fc3c3',
];
