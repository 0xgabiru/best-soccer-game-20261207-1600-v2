// input.js — keyboard and mouse, kept in one small module so the game
// loop only ever asks "what is the player doing right now".
//
// Shooting works by charge: hold Space, J or the mouse button to fill the
// power bar, release to shoot. The release queues one shot with the charge
// it reached, so the game loop just asks takeShot() each frame.

const keys = new Set();
const mouse = { x: 0, y: 0, down: false, clicked: false };
let powerHeld = false;
let powerStart = 0;
let shotQueued = null;
let passQueued = false;
const pressed = new Set();

function charge() {
  return Math.min(1, (performance.now() - powerStart) / 700);
}

function releasePower() {
  if (powerHeld) {
    shotQueued = charge();
    powerHeld = false;
  }
}

export function initInput(canvas) {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
    const k = e.key.toLowerCase();
    if (!e.repeat) {
      pressed.add(k);
      if ((k === 'x' || k === 'k') && !e.repeat) passQueued = true;
      if ((k === ' ' || k === 'j') && !powerHeld) {
        powerHeld = true;
        powerStart = performance.now();
      }
    }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === ' ' || k === 'j') releasePower();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    powerHeld = false;
  });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  });
  canvas.addEventListener('mousedown', (e) => {
    mouse.down = true;
    mouse.clicked = true;
    if (e.button === 0 && !powerHeld) {
      powerHeld = true;
      powerStart = performance.now();
    }
  });
  window.addEventListener('mouseup', () => {
    mouse.down = false;
    releasePower();
  });
}

/** Movement direction from WASD or the arrow keys, normalised. */
export function moveDirection() {
  let dx = 0;
  let dy = 0;
  if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
  if (keys.has('d') || keys.has('arrowright')) dx += 1;
  if (keys.has('w') || keys.has('arrowup')) dy -= 1;
  if (keys.has('s') || keys.has('arrowdown')) dy += 1;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: 0, y: 0 };
  return { x: dx / len, y: dy / len };
}

export function sprintHeld() {
  return keys.has('shift');
}

/** True once when the pass key (X or K) was pressed. */
export function takePass() {
  const v = passQueued;
  passQueued = false;
  return v;
}

/** The queued shot's charge 0..1, or null when no shot was released. */
export function takeShot() {
  const v = shotQueued;
  shotQueued = null;
  return v;
}

/** Charge 0..1 while the shoot key or mouse button is held. */
export function shotPower() {
  return powerHeld ? charge() : 0;
}

export function isPowerHeld() {
  return powerHeld;
}

/** True once when the mouse was clicked since the last check. */
export function takeClick() {
  const v = mouse.clicked;
  mouse.clicked = false;
  return v;
}

export function mousePos() {
  return { x: mouse.x, y: mouse.y };
}

/** True once when a key was pressed since the last check (menus use this). */
export function takeKey(key) {
  const k = key.toLowerCase();
  if (pressed.has(k)) {
    pressed.delete(k);
    return true;
  }
  return false;
}
