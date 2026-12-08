# SENJA DERBY II

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/0xgabiru/best-soccer-game-20261207-1600-v2/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/0xgabiru/best-soccer-game-20261207-1600-v2/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

A sunset derby under the lights — an original 5v5 soccer game for the
[Make the best soccer game](https://make.fun/c/best-soccer-game-20261207-1600)
bounty. No real clubs, no borrowed art: every pixel and sound is drawn and
synthesised by this game's own code.

## Play

- **Quick Match** — 2 minutes, 5v5, first to the final whistle.
- **Penalty Shootout** — 5 kicks against a diving keeper.

Move with WASD or the arrow keys. Hold SPACE (or the mouse button) to charge
a shot and release to fire; X passes to the best teammate; SHIFT sprints and
drains stamina. The scoreboard, clock and a stats strip (shots on target,
possession, stamina) are always on screen, and full-time brings a match
report with scorers, shots and possession.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

The game is static files under `game/` with no build step and no network
request: open `game/index.html` in desktop Chrome and play.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored make.fun library
(`vendor/makefun-game.ts`, copied from the kit unchanged).

## Layout

- `game/src/config.js` — pitch, teams, speeds, stamina, ball feel
- `game/src/audio.js` — synthesised WebAudio sounds (kicks, whistle, crowd)
- `game/src/physics.js` — ball, players, goals, rising shots
- `game/src/ai.js` — teammates, pressing opponents, diving keepers
- `game/src/input.js` — keyboard and mouse, charged shots
- `game/src/render.js` — stands, pitch, figures, HUD, screens
- `game/src/shots.js` — the four staged screenshot scenes
- `game/src/main.js` — loop, match flow, penalty shootout
- `shots-driver.mjs` — headless screenshots + play-test via Chrome DevTools
