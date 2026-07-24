// logic.js — pure functions over gameData + balance. The ONLY place gameData
// changes. No DOM, no canvas, no timers, no allocation in the hot path.

import {
  TYPE_UPPER, TYPE_DOWNER, TYPE_WATER, TYPE_BOMB, TYPE_FIRE,
} from './balance.js';
import { mulberry32 } from './rng.js';

export const PHASE_PLAYING = 0;
export const PHASE_GAMEOVER = 1;

export const KIND_DUST = 0;
export const KIND_SPLASH = 1;
export const KIND_STEAM = 2;
export const KIND_SMOKE = 3;
export const KIND_EMBER = 4;

// ---------------------------------------------------------------- game start

export function startGame(gd, b, seed) {
  gd.rand = mulberry32(seed);
  gd.height.fill(0);
  gd.water.fill(0);
  gd.waterDelta.fill(0);
  gd.lakeMask.fill(0);
  gd.phase = PHASE_PLAYING;
  gd.paused = 0;
  gd.time = 0;
  gd.score = 0;
  gd.drain = 0;
  gd.terrainSum = 0;
  gd.piecesDropped = 0;
  gd.fallSpeed = b.fallSpeedBase;
  gd.flowAcc = 0;
  gd.inMoveX = 0; gd.inMoveY = 0; gd.inRotate = 0;
  gd.inDrop = 0; gd.inPause = 0; gd.inRestart = 0;
  gd.shakeTime = 0;
  gd.quakeFlash = 0;
  gd.rainbowTime = 0;
  gd.popupTimer = 0;
  gd.popupValue = 0;
  gd.pCount = 0;
  rollNext(gd, b);
  spawnPiece(gd, b);
}

// -------------------------------------------------------------------- pieces

function rollNext(gd, b) {
  let roll = gd.rand() * b.weightTotal;
  let type = 0;
  for (let t = 0; t < b.typeWeights.length; t++) {
    roll -= b.typeWeights[t];
    if (roll <= 0) { type = t; break; }
  }
  const shapePick = (gd.rand() * b.typeShapeLen[type]) | 0;
  gd.nextType = type;
  gd.nextShape = b.typeShapeList[b.typeShapeStart[type] + shapePick];
}

function spawnPiece(gd, b) {
  gd.pieceType = gd.nextType;
  gd.pieceShape = gd.nextShape;
  gd.pieceRot = 0;
  gd.pieceX = b.gridW >> 1;
  gd.pieceY = b.gridH >> 1;
  gd.pieceAlt = b.spawnAlt;
  computePieceCells(gd, b);
  clampPiece(gd, b);
  rollNext(gd, b);
}

export function computePieceCells(gd, b) {
  const start = b.shapeStart[gd.pieceShape];
  const len = b.shapeLen[gd.pieceShape];
  const rot = gd.pieceRot;
  for (let i = 0; i < len; i++) {
    let x = b.shapeXY[(start + i) * 2];
    let y = b.shapeXY[(start + i) * 2 + 1];
    for (let k = 0; k < rot; k++) {
      const t = x;
      x = -y;
      y = t;
    }
    gd.pieceCellX[i] = x;
    gd.pieceCellY[i] = y;
  }
  gd.pieceCellCount = len;
}

function clampPiece(gd, b) {
  let minX = 127, maxX = -128, minY = 127, maxY = -128;
  for (let i = 0; i < gd.pieceCellCount; i++) {
    const x = gd.pieceCellX[i], y = gd.pieceCellY[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (gd.pieceX + minX < 0) gd.pieceX = -minX;
  if (gd.pieceX + maxX > b.gridW - 1) gd.pieceX = b.gridW - 1 - maxX;
  if (gd.pieceY + minY < 0) gd.pieceY = -minY;
  if (gd.pieceY + maxY > b.gridH - 1) gd.pieceY = b.gridH - 1 - maxY;
}

function landingSurface(gd, b) {
  let land = -128;
  for (let i = 0; i < gd.pieceCellCount; i++) {
    const idx = (gd.pieceY + gd.pieceCellY[i]) * b.gridW + gd.pieceX + gd.pieceCellX[i];
    const s = gd.height[idx] + gd.water[idx];
    if (s > land) land = s;
  }
  return land;
}

export function applyPiece(gd, b) {
  const W = b.gridW;
  const hgt = gd.height;
  const wat = gd.water;
  const type = gd.pieceType;
  let fireWaterIdx = -1;

  for (let i = 0; i < gd.pieceCellCount; i++) {
    const c = gd.pieceX + gd.pieceCellX[i];
    const r = gd.pieceY + gd.pieceCellY[i];
    const idx = r * W + c;
    if (type === TYPE_UPPER) {
      if (hgt[idx] < b.maxHeight) hgt[idx]++;
      spawnParticle(gd, b, c + 0.5, r + 0.5, hgt[idx], 0, 0, 3 + gd.rand() * 2, 0.4, KIND_DUST);
    } else if (type === TYPE_DOWNER) {
      if (hgt[idx] > 0) hgt[idx]--;
      spawnParticle(gd, b, c + 0.5, r + 0.5, hgt[idx] + 0.5, 0, 0, 2, 0.4, KIND_DUST);
    } else if (type === TYPE_WATER) {
      wat[idx] += b.waterPerCell;
      spawnParticle(gd, b, c + 0.3 + gd.rand() * 0.4, r + 0.3 + gd.rand() * 0.4,
        hgt[idx] + wat[idx], (gd.rand() - 0.5) * 2, (gd.rand() - 0.5) * 2, 4, 0.5, KIND_SPLASH);
    } else if (type === TYPE_BOMB) {
      applyCrater(gd, b, c, r);
    } else if (type === TYPE_FIRE) {
      if (fireWaterIdx < 0 && wat[idx] > 0.05) fireWaterIdx = idx;
    }
  }

  if (type === TYPE_FIRE) {
    if (fireWaterIdx >= 0) {
      evaporateLake(gd, b, fireWaterIdx);
    } else {
      for (let i = 0; i < gd.pieceCellCount; i++) {
        const c = gd.pieceX + gd.pieceCellX[i];
        const r = gd.pieceY + gd.pieceCellY[i];
        const idx = r * W + c;
        if (hgt[idx] > 0) hgt[idx]--;
        spawnParticle(gd, b, c + 0.5, r + 0.5, hgt[idx] + 1, (gd.rand() - 0.5) * 2,
          (gd.rand() - 0.5) * 2, 5, 0.6, KIND_EMBER);
      }
    }
  }

  gd.score += b.placeScore;
  gd.piecesDropped++;
  const speed = b.fallSpeedBase + gd.piecesDropped * b.fallSpeedInc;
  gd.fallSpeed = speed < b.fallSpeedMax ? speed : b.fallSpeedMax;
}

function applyCrater(gd, b, cc, cr) {
  const W = b.gridW, H = b.gridH;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = cr + dr, c = cc + dc;
      const inside = r >= 0 && r < H && c >= 0 && c < W;
      if (!inside) continue;
      const idx = r * W + c;
      const straight = dr === 0 || dc === 0;
      const center = dr === 0 && dc === 0;
      const depth = center ? b.bombCenterDepth : straight ? b.bombOrthoDepth : b.bombDiagDepth;
      let h = gd.height[idx] - depth;
      if (h < b.minHeight) h = b.minHeight;
      gd.height[idx] = h;
      spawnParticle(gd, b, c + 0.5, r + 0.5, 1 + gd.rand() * 2, (gd.rand() - 0.5) * 3,
        (gd.rand() - 0.5) * 3, 4 + gd.rand() * 3, 0.7, KIND_SMOKE);
    }
  }
  gd.shakeTime = 0.35;
}

// --------------------------------------------------------------- evaporation

function evaporateLake(gd, b, startIdx) {
  const W = b.gridW, H = b.gridH;
  const wat = gd.water;
  const mask = gd.lakeMask;
  const stack = gd.floodStack;
  mask.fill(0);
  let sp = 0;
  stack[sp++] = startIdx;
  mask[startIdx] = 1;
  let sum = 0, cells = 0, sumC = 0, sumR = 0;
  while (sp > 0) {
    const idx = stack[--sp];
    sum += wat[idx];
    wat[idx] = 0;
    const c = idx % W;
    const r = (idx / W) | 0;
    sumC += c;
    sumR += r;
    cells++;
    if (cells <= 40) {
      spawnParticle(gd, b, c + 0.2 + gd.rand() * 0.6, r + 0.2 + gd.rand() * 0.6,
        gd.height[idx] + 0.5, (gd.rand() - 0.5) * 0.6, (gd.rand() - 0.5) * 0.6,
        2 + gd.rand() * 2, 0.9 + gd.rand() * 0.5, KIND_STEAM);
    }
    if (c > 0 && !mask[idx - 1] && wat[idx - 1] > 0.02) { mask[idx - 1] = 1; stack[sp++] = idx - 1; }
    if (c < W - 1 && !mask[idx + 1] && wat[idx + 1] > 0.02) { mask[idx + 1] = 1; stack[sp++] = idx + 1; }
    if (r > 0 && !mask[idx - W] && wat[idx - W] > 0.02) { mask[idx - W] = 1; stack[sp++] = idx - W; }
    if (r < H - 1 && !mask[idx + W] && wat[idx + W] > 0.02) { mask[idx + W] = 1; stack[sp++] = idx + W; }
  }
  const points = Math.round(sum * b.evapScorePerUnit * (1 + b.evapSizeBonus * cells));
  gd.score += points;
  gd.popupTimer = b.popupTime;
  gd.popupValue = points;
  gd.popupGX = sumC / cells + 0.5;
  gd.popupGY = sumR / cells + 0.5;
  if (points >= b.rainbowThreshold) {
    gd.drain -= b.rainbowRelief;
    if (gd.drain < 0) gd.drain = 0;
    gd.rainbowTime = 2.0;
  }
}

// --------------------------------------------------------------------- water

// One fixed-timestep flow substep. Surface = height + water; water moves down
// the surface gradient. Outside the grid the surface is 0 with infinite
// capacity, so anything spilling over an edge is gone — into the drain meter.
export function waterStep(gd, b) {
  const W = b.gridW, H = b.gridH;
  const hgt = gd.height;
  const wat = gd.water;
  const dl = gd.waterDelta;
  const k = b.flowK;
  dl.fill(0);
  let drained = 0;

  for (let r = 0; r < H; r++) {
    const base = r * W;
    for (let c = 0; c < W; c++) {
      const idx = base + c;
      const w = wat[idx];
      if (w <= 0.0005) continue;
      const s = hgt[idx] + w;

      let d0 = s - (c > 0 ? hgt[idx - 1] + wat[idx - 1] : 0);
      let d1 = s - (c < W - 1 ? hgt[idx + 1] + wat[idx + 1] : 0);
      let d2 = s - (r > 0 ? hgt[idx - W] + wat[idx - W] : 0);
      let d3 = s - (r < H - 1 ? hgt[idx + W] + wat[idx + W] : 0);
      d0 = d0 > 0 ? d0 * 0.5 : 0;
      d1 = d1 > 0 ? d1 * 0.5 : 0;
      d2 = d2 > 0 ? d2 * 0.5 : 0;
      d3 = d3 > 0 ? d3 * 0.5 : 0;
      const total = d0 + d1 + d2 + d3;
      if (total <= 0.000001) continue;

      let move = total * k;
      if (move > w) move = w;
      const ratio = move / total;
      dl[idx] -= move;
      if (c > 0) dl[idx - 1] += d0 * ratio; else drained += d0 * ratio;
      if (c < W - 1) dl[idx + 1] += d1 * ratio; else drained += d1 * ratio;
      if (r > 0) dl[idx - W] += d2 * ratio; else drained += d2 * ratio;
      if (r < H - 1) dl[idx + W] += d3 * ratio; else drained += d3 * ratio;
    }
  }

  const n = W * H;
  for (let idx = 0; idx < n; idx++) {
    let w = wat[idx] + dl[idx];
    if (w > 0 && w < b.traceEvapBelow) w -= b.traceEvapStep;
    if (w < 0) w = 0;
    if (w > 0 && hgt[idx] < 0) {
      const dr = w < b.holeDrainStep ? w : b.holeDrainStep;
      w -= dr;
      drained += dr;
    }
    wat[idx] = w;
  }
  gd.drain += drained;
}

function flowWater(gd, b, dt) {
  gd.flowAcc += dt;
  let steps = 0;
  while (gd.flowAcc >= b.flowStep && steps < 4) {
    gd.flowAcc -= b.flowStep;
    steps++;
    waterStep(gd, b);
  }
  if (steps === 4) gd.flowAcc = 0; // never spiral after a long stall
}

// ----------------------------------------------------------------- particles

function spawnParticle(gd, b, gx, gy, z, vx, vy, vz, life, kind) {
  if (gd.pCount >= b.maxParticles) return;
  const i = gd.pCount++;
  gd.pGX[i] = gx; gd.pGY[i] = gy; gd.pZ[i] = z;
  gd.pVX[i] = vx; gd.pVY[i] = vy; gd.pVZ[i] = vz;
  gd.pLife[i] = life;
  gd.pKind[i] = kind;
}

function updateParticles(gd, b, dt) {
  let i = 0;
  while (i < gd.pCount) {
    gd.pLife[i] -= dt;
    if (gd.pLife[i] <= 0) {
      const last = --gd.pCount;
      gd.pGX[i] = gd.pGX[last]; gd.pGY[i] = gd.pGY[last]; gd.pZ[i] = gd.pZ[last];
      gd.pVX[i] = gd.pVX[last]; gd.pVY[i] = gd.pVY[last]; gd.pVZ[i] = gd.pVZ[last];
      gd.pLife[i] = gd.pLife[last];
      gd.pKind[i] = gd.pKind[last];
      continue;
    }
    gd.pGX[i] += gd.pVX[i] * dt;
    gd.pGY[i] += gd.pVY[i] * dt;
    gd.pZ[i] += gd.pVZ[i] * dt;
    if (gd.pKind[i] !== KIND_STEAM) gd.pVZ[i] -= b.particleGravity * dt;
    i++;
  }
}

// ---------------------------------------------------------------------- tick

export function tick(gd, b, dt) {
  gd.time += dt;
  if (gd.shakeTime > 0) gd.shakeTime -= dt;
  if (gd.quakeFlash > 0) gd.quakeFlash -= dt;
  if (gd.rainbowTime > 0) gd.rainbowTime -= dt;
  if (gd.popupTimer > 0) gd.popupTimer -= dt;

  if (gd.inPause && gd.phase === PHASE_PLAYING) gd.paused ^= 1;
  if (gd.inRestart && gd.phase === PHASE_GAMEOVER) {
    startGame(gd, b, (gd.rand() * 0xffffffff) >>> 0);
  }

  const playing = gd.phase === PHASE_PLAYING && gd.paused === 0;

  if (playing) {
    if (gd.inMoveX !== 0 || gd.inMoveY !== 0) {
      gd.pieceX += gd.inMoveX;
      gd.pieceY += gd.inMoveY;
      clampPiece(gd, b);
    }
    if (gd.inRotate !== 0) {
      gd.pieceRot = (gd.pieceRot + gd.inRotate + 4) & 3;
      computePieceCells(gd, b);
      clampPiece(gd, b);
    }

    gd.pieceAlt -= gd.fallSpeed * dt;
    const land = landingSurface(gd, b);
    if (gd.inDrop) gd.pieceAlt = land;
    if (gd.pieceAlt <= land) {
      gd.pieceAlt = land;
      applyPiece(gd, b);
      spawnPiece(gd, b);
    }

    flowWater(gd, b, dt);

    // earthquake: too much raised terrain flattens the world
    let sum = 0;
    const n = b.gridW * b.gridH;
    for (let idx = 0; idx < n; idx++) {
      const h = gd.height[idx];
      if (h > 0) sum += h;
    }
    gd.terrainSum = sum;
    if (sum > b.quakeLimit) {
      for (let idx = 0; idx < n; idx++) {
        if (gd.height[idx] > 0) gd.height[idx] >>= 1;
      }
      gd.shakeTime = 1.0;
      gd.quakeFlash = 1.8;
      for (let i = 0; i < 24; i++) {
        spawnParticle(gd, b, gd.rand() * b.gridW, gd.rand() * b.gridH,
          1 + gd.rand() * 3, (gd.rand() - 0.5) * 4, (gd.rand() - 0.5) * 4,
          3 + gd.rand() * 3, 0.8, KIND_DUST);
      }
    }

    if (gd.drain > b.drainCapacity) gd.drain = b.drainCapacity;
    if (gd.drain >= b.drainCapacity) gd.phase = PHASE_GAMEOVER;
  }

  updateParticles(gd, b, dt);

  // consume staged input every tick, even while paused
  gd.inMoveX = 0; gd.inMoveY = 0; gd.inRotate = 0;
  gd.inDrop = 0; gd.inPause = 0; gd.inRestart = 0;
}
