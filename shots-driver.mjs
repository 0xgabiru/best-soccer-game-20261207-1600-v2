// shots-driver.mjs — takes SENJA DERBY II's four screenshots and runs the
// headless play-test, all through Chrome DevTools Protocol (Node's built-in
// WebSocket client; no dependency to install). Usage:
//   node shots-driver.mjs [--shots-only] [--test-only]
// Screenshots land in screenshots/ as 1280x720 JPEGs, each under 256 KiB.
// The play-test plays the title, a match, a goal and full-time, and fails
// loudly on any console error.

import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const gameRoot = join(here, 'game');
const shotsDir = join(here, 'screenshots');
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell';
const HTTP_PORT = 8091;
const CDP_PORT = 9223;
const W = 1280;
const H = 720;

const args = process.argv.slice(2);
const shotsOnly = args.includes('--shots-only');
const testOnly = args.includes('--test-only');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- a minimal static server for game/ (same shape as serve.ts)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = resolve(join(gameRoot, p));
  if (file !== gameRoot && !file.startsWith(gameRoot + sep)) { res.writeHead(403).end(); return; }
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(HTTP_PORT, '127.0.0.1', r));

// ---- Chrome
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${CDP_PORT}`, `--window-size=${W},${H}`,
  '--user-data-dir=/tmp/senja-chrome-profile', 'about:blank',
], { stdio: 'ignore' });

let target = null;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    target = list.find((t) => t.type === 'page');
  } catch { /* not up yet */ }
}
if (!target) throw new Error('Chrome DevTools did not come up');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 1;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(`exception: ${msg.params.exceptionDetails.text} ${msg.params.exceptionDetails.exception?.description ?? ''}`);
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
  }
  if (msg.method === 'Network.loadingFailed') {
    consoleErrors.push(`network failed: ${msg.params.errorText}`);
  }
};
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`);
  return r.result.value;
}
async function key(type, keyName, code, keyCode) {
  await send('Input.dispatchKeyEvent', { type, key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
}
async function pressKey(keyName, code, keyCode) {
  await key('keyDown', keyName, code, keyCode);
  await key('keyUp', keyName, code, keyCode);
}
async function shot(name, url) {
  await send('Page.navigate', { url });
  await sleep(1600);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
  const buf = Buffer.from(r.data, 'base64');
  const path = join(shotsDir, name);
  writeFileSync(path, buf);
  console.log(`${name}: ${buf.length} bytes${buf.length > 262144 ? '  OVER 256 KiB!' : ''}`);
  return buf.length;
}

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
mkdirSync(shotsDir, { recursive: true });

const failures = [];

// ---- screenshots
if (!testOnly) {
  const names = ['1-attack.jpg', '2-play.jpg', '3-goal.jpg', '4-fulltime.jpg'];
  for (let i = 0; i < 4; i++) {
    const size = await shot(names[i], `http://127.0.0.1:${HTTP_PORT}/?shot=${i + 1}`);
    if (size > 262144) failures.push(`${names[i]} over 256 KiB (${size})`);
  }
}

// ---- play-test
if (!shotsOnly) {
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/` });
  await sleep(1500);
  const hasGame = await evalJs(`!!window.__senja && !!document.querySelector('#game')`);
  console.log(`boot: game object present: ${hasGame}`);
  if (!hasGame) failures.push('game did not boot');

  const phase0 = await evalJs(`window.__senja.state.phase`);
  console.log(`title phase: ${phase0}`);
  if (phase0 !== 'title') failures.push(`expected title, got ${phase0}`);

  // Start a Quick Match with key 1.
  await pressKey('1', 'Digit1', 49);
  await sleep(400);
  console.log(`after pressing 1: ${await evalJs(`window.__senja.state.phase`)}`);

  // Run around: hold D + W for a second, then sprint.
  await key('keyDown', 'd', 'KeyD', 68);
  await key('keyDown', 'w', 'KeyW', 87);
  await sleep(900);
  await key('keyUp', 'd', 'KeyD', 68);
  await key('keyUp', 'w', 'KeyW', 87);
  const moved = await evalJs(`(() => { const s = window.__senja.state; const p = s.controlled; return { x: Math.round(p.x), y: Math.round(p.y), stamina: Math.round(p.stamina) }; })()`);
  console.log(`controlled player after moving: ${JSON.stringify(moved)}`);

  // Shoot: hold Space, release.
  await key('keyDown', ' ', 'Space', 32);
  await sleep(500);
  const power = await evalJs(`window.__senja.state.power`);
  console.log(`power while charging: ${power.toFixed(2)}`);
  await key('keyUp', ' ', 'Space', 32);
  await sleep(300);

  // Force a goal: put the ball on the line, flying in.
  await evalJs(`(() => { const s = window.__senja.state; s.ball.x = 1150; s.ball.y = 370; s.ball.vx = 700; s.ball.vy = 0; s.ball.z = 0; })()`);
  await sleep(800);
  const afterGoal = await evalJs(`(() => { const s = window.__senja.state; return { phase: s.phase, score: s.score, banner: s.lastScorer }; })()`);
  console.log(`after forced shot: ${JSON.stringify(afterGoal)}`);
  if (afterGoal.score.home < 1) failures.push('forced shot did not score');

  // Wait out the goal pause, then fast-forward to full-time.
  await sleep(2600);
  await evalJs(`window.__senja.state.clock = 1`);
  await sleep(1800);
  const end = await evalJs(`(() => { const s = window.__senja.state; return { phase: s.phase, score: s.score, scorers: s.scorers }; })()`);
  console.log(`at full-time: ${JSON.stringify(end)}`);
  if (end.phase !== 'fulltime') failures.push(`expected fulltime, got ${end.phase}`);

  // Penalty shootout boots and takes a kick.
  await pressKey('r', 'KeyR', 82);
  await sleep(300);
  await pressKey('2', 'Digit2', 50);
  await sleep(400);
  const pen = await evalJs(`window.__senja.state.mode`);
  console.log(`penalty mode: ${pen}`);
  await key('keyDown', ' ', 'Space', 32);
  await sleep(400);
  await key('keyUp', ' ', 'Space', 32);
  await sleep(1500);
  const penAfter = await evalJs(`(() => { const s = window.__senja.state; return { taken: s.penalty.taken, results: s.penalty.results }; })()`);
  console.log(`after one penalty kick: ${JSON.stringify(penAfter)}`);
  if (penAfter.taken < 1) failures.push('penalty kick did not register');
}

console.log(`console errors: ${consoleErrors.length}`);
for (const e of consoleErrors) { console.log(`  ${e}`); failures.push(e); }

ws.close();
chrome.kill();
server.close();

if (failures.length) {
  console.log(`PLAY-TEST FAILED (${failures.length})`);
  process.exitCode = 1;
} else {
  console.log('PLAY-TEST PASSED');
}
