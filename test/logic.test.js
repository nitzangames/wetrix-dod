// Logic tests — pure DOD functions over plain data, no DOM needed.
// Run with: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  balance, validate,
  TYPE_UPPER, TYPE_DOWNER, TYPE_WATER, TYPE_BOMB, TYPE_FIRE,
} from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import * as L from '../src/logic.js';

function fresh(seed = 42) {
  const gd = {};
  allocateGameData(gd, balance);
  L.startGame(gd, balance, seed);
  return gd;
}

function setPiece(gd, type, shape, x, y) {
  gd.pieceType = type;
  gd.pieceShape = shape;
  gd.pieceRot = 0;
  gd.pieceX = x;
  gd.pieceY = y;
  L.computePieceCells(gd, balance);
}

test('balance validates at author time', () => {
  validate(balance);
});

test('startGame resets to a flat, playing board', () => {
  const gd = fresh();
  assert.equal(gd.phase, L.PHASE_PLAYING);
  assert.equal(gd.score, 0);
  assert.equal(gd.drain, 0);
  assert.ok(gd.pieceCellCount > 0);
  for (let i = 0; i < balance.gridW * balance.gridH; i++) {
    assert.equal(gd.height[i], 0);
    assert.equal(gd.water[i], 0);
  }
});

test('same seed produces the same piece sequence', () => {
  const a = fresh(123);
  const b = fresh(123);
  assert.equal(a.pieceType, b.pieceType);
  assert.equal(a.pieceShape, b.pieceShape);
  assert.equal(a.nextType, b.nextType);
  assert.equal(a.nextShape, b.nextShape);
});

test('an upper piece raises terrain by one', () => {
  const gd = fresh();
  setPiece(gd, TYPE_UPPER, 0, 5, 5);
  const idx = 5 * balance.gridW + 5;
  L.applyPiece(gd, balance);
  assert.equal(gd.height[idx], 1);
  assert.ok(gd.score >= balance.placeScore);
});

test('a downer lowers terrain but never below zero', () => {
  const gd = fresh();
  const idx = 5 * balance.gridW + 5;
  gd.height[idx] = 1;
  setPiece(gd, TYPE_DOWNER, 0, 5, 5);
  L.applyPiece(gd, balance);
  assert.equal(gd.height[idx], 0);
  setPiece(gd, TYPE_DOWNER, 0, 5, 5);
  L.applyPiece(gd, balance);
  assert.equal(gd.height[idx], 0);
});

test('water flows downhill toward lower surfaces', () => {
  const gd = fresh();
  const W = balance.gridW;
  const center = 5 * W + 5;
  gd.water[center] = 2;
  for (let i = 0; i < 10; i++) L.waterStep(gd, balance);
  assert.ok(gd.water[center] < 2, 'source cell lost water');
  assert.ok(gd.water[center + 1] > 0, 'neighbor gained water');
});

test('water at the board edge drains off and fills the drain meter', () => {
  const gd = fresh();
  gd.water[0] = 2; // corner cell
  for (let i = 0; i < 30; i++) L.waterStep(gd, balance);
  assert.ok(gd.drain > 0, 'drain meter filled');
});

test('bomb blasts a crater that can go below zero', () => {
  const gd = fresh();
  setPiece(gd, TYPE_BOMB, 0, 5, 5);
  const idx = 5 * balance.gridW + 5;
  L.applyPiece(gd, balance);
  assert.ok(gd.height[idx] < 0, 'crater center is a hole');
});

test('holes leak trapped water into the drain', () => {
  const gd = fresh();
  const W = balance.gridW;
  const center = 5 * W + 5;
  // wall off the hole so water cannot escape sideways
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      gd.height[(5 + dr) * W + 5 + dc] = 5;
    }
  }
  gd.height[center] = -2;
  gd.water[center] = 1;
  for (let i = 0; i < 20; i++) L.waterStep(gd, balance);
  assert.ok(gd.drain > 0, 'hole drained water');
  assert.ok(gd.water[center] < 1, 'water level dropped');
});

test('fireball evaporates a connected lake and scores', () => {
  const gd = fresh();
  const W = balance.gridW;
  const cells = [5 * W + 5, 5 * W + 6, 6 * W + 5];
  for (const idx of cells) gd.water[idx] = 1;
  const scoreBefore = gd.score;
  setPiece(gd, TYPE_FIRE, 0, 5, 5);
  L.applyPiece(gd, balance);
  for (const idx of cells) assert.equal(gd.water[idx], 0);
  assert.ok(gd.score > scoreBefore + balance.placeScore, 'evaporation scored points');
});

test('fireball on dry land scorches terrain down', () => {
  const gd = fresh();
  const idx = 5 * balance.gridW + 5;
  gd.height[idx] = 3;
  setPiece(gd, TYPE_FIRE, 0, 5, 5);
  L.applyPiece(gd, balance);
  assert.equal(gd.height[idx], 2);
});

test('too much terrain triggers an earthquake that flattens it', () => {
  const gd = fresh();
  gd.height.fill(5); // sum 720 > quakeLimit 300
  gd.pieceAlt = balance.spawnAlt; // keep the piece airborne through the tick
  L.tick(gd, balance, 0.016);
  let maxH = 0;
  for (let i = 0; i < gd.height.length; i++) {
    if (gd.height[i] > maxH) maxH = gd.height[i];
  }
  assert.ok(maxH <= 2, 'terrain was halved');
  assert.ok(gd.shakeTime > 0, 'screen shake started');
});

test('a full drain meter ends the game', () => {
  const gd = fresh();
  gd.drain = balance.drainCapacity;
  L.tick(gd, balance, 0.016);
  assert.equal(gd.phase, L.PHASE_GAMEOVER);
});

test('pieces stay inside the grid when moved and rotated', () => {
  const gd = fresh();
  setPiece(gd, TYPE_UPPER, 2, 0, 0); // 3-long line at the corner
  gd.inMoveX = -5;
  gd.inMoveY = -5;
  gd.pieceAlt = balance.spawnAlt;
  L.tick(gd, balance, 0.001);
  for (let i = 0; i < gd.pieceCellCount; i++) {
    const c = gd.pieceX + gd.pieceCellX[i];
    const r = gd.pieceY + gd.pieceCellY[i];
    assert.ok(c >= 0 && c < balance.gridW, 'column in range');
    assert.ok(r >= 0 && r < balance.gridH, 'row in range');
  }
});

test('tick never allocates into the grid arrays (identity stable)', () => {
  const gd = fresh();
  const h = gd.height, w = gd.water;
  for (let i = 0; i < 120; i++) L.tick(gd, balance, 0.016);
  assert.equal(gd.height, h);
  assert.equal(gd.water, w);
});
