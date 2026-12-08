// audio.js — every sound in the game is synthesised with WebAudio, so the
// game ships no sound files and loads nothing over the network. The mixer
// starts on the first user gesture (browsers block audio before one).

let ctx = null;
let master = null;
let muted = false;

function ensureContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function unlockAudio() {
  const c = ensureContext();
  if (c && c.state === 'suspended') c.resume();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

/** A short sine thump, used for kicks and passes. */
function thump(freq, dur, vol) {
  const c = ensureContext();
  if (!c || !master || muted) return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.4), t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** A whistle: two square tones, used for kick-off and full-time. */
function whistle(times) {
  const c = ensureContext();
  if (!c || !master || muted) return;
  const t0 = c.currentTime;
  times.forEach((span, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'square';
    osc.frequency.value = 2350;
    const start = t0 + i * 0.28;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
    gain.gain.setValueAtTime(0.12, start + span);
    gain.gain.exponentialRampToValueAtTime(0.001, start + span + 0.08);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + span + 0.1);
  });
}

/** A crowd cheer: filtered noise that swells and fades. */
function cheer(seconds) {
  const c = ensureContext();
  if (!c || !master || muted) return;
  const t = c.currentTime;
  const len = Math.floor(c.sampleRate * seconds);
  const buffer = c.createBuffer(1, len, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.min(1, (i / c.sampleRate) * 4) * (1 - i / len);
    data[i] = (Math.random() * 2 - 1) * env * 0.5;
  }
  const src = c.createBufferSource();
  src.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 900;
  filter.Q.value = 0.6;
  const gain = c.createGain();
  gain.gain.value = 0.9;
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

export const sfx = {
  kick(power) { thump(150 + power * 90, 0.14, 0.35 + power * 0.4); },
  pass() { thump(190, 0.09, 0.3); },
  bounce() { thump(110, 0.06, 0.18); },
  click() { thump(620, 0.05, 0.2); },
  goal() { cheer(2.2); thump(90, 0.5, 0.5); },
  whistleStart() { whistle([0.18]); },
  whistleFullTime() { whistle([0.18, 0.18, 0.45]); },
  save() { thump(120, 0.2, 0.4); },
};
