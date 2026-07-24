// main.js — the Game: owns balance + gameData + metaData, runs the single
// requestAnimationFrame loop, drives the Board.

import { balance, validate } from './balance.js';
import { allocateGameData } from './gameData.js';
import * as Logic from './logic.js';
import * as Board from './board.js';

validate(balance); // author-time gate, once

const canvas = document.getElementById('game');
const dpr = window.devicePixelRatio || 1;
canvas.width = 960 * dpr;
canvas.height = 640 * dpr;
canvas.style.width = '960px';
canvas.style.height = '640px';
const ctx = canvas.getContext('2d');
ctx.scale(dpr, dpr);

const gd = {};
allocateGameData(gd, balance);

// MetaData — persists across sessions
const meta = { best: Number(localStorage.getItem('wetrixdod.best') || 0) };

Logic.startGame(gd, balance, (Math.random() * 0xffffffff) >>> 0);

const view = Board.makeView(ctx, canvas, balance);
Board.attachInput(gd);

let last = performance.now();
let prevPhase = gd.phase;

function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.033) dt = 0.033; // clamp so a tab-switch doesn't explode the sim

  Logic.tick(gd, balance, dt);

  // react to end-of-frame results: persist best score on game over
  if (gd.phase === Logic.PHASE_GAMEOVER && prevPhase !== Logic.PHASE_GAMEOVER) {
    const score = Math.round(gd.score);
    if (score > meta.best) {
      meta.best = score;
      localStorage.setItem('wetrixdod.best', '' + score);
    }
  }
  prevPhase = gd.phase;

  Board.render(ctx, gd, balance, view, meta);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
