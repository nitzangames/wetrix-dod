# Wetrix · DOD

A browser remake of the classic terrain-and-water puzzler **Wetrix** (Zed Two, 1998),
built with **data-oriented design** — plain ES modules, one `<canvas>`, zero
dependencies, zero per-frame allocation.

**▶ Play it: https://nitzangames.github.io/wetrix-dod/**

## How to play

Pieces fall onto a 12×12 isometric terrain grid:

| Piece | Effect |
|---|---|
| ▲ RAISE | raises land under each cell |
| ▼ LOWER | lowers land (never below ground) |
| ≈ WATER | dumps water that flows downhill and pools |
| ● BOMB | blasts a crater — below ground it becomes a hole that **leaks** |
| ✹ FIREBALL | evaporates the whole connected lake it lands in — points! |

Water that spills off the board edge (or leaks through bomb holes) fills the
**DRAIN** meter — when it's full, game over. Build walls, trap big lakes, and
evaporate them for big scores. Huge evaporations trigger a **RAINBOW** that
relieves the drain. Stack too much terrain and an **EARTHQUAKE** flattens it.

**Controls:** arrows / WASD move · Z / X rotate · SPACE drop · P pause · R restart

## Architecture

Data-oriented design, five components with a one-way dependency arrow
(Game → Board → Logic → Balance/GameData):

- `src/balance.js` — static config, flattened to TypedArrays, validated at author time
- `src/gameData.js` — all mutable state as parallel TypedArrays, allocated once
- `src/logic.js` — pure data-in → transform → data-out functions; the only place state changes
- `src/board.js` — isometric canvas renderer + input staging; allocation-free render
- `src/main.js` — the single `requestAnimationFrame` loop; owns everything

## Run locally

```sh
npm start          # python3 http server on :8642
npm test           # 15 pure-logic tests via node --test
```
