// balance.js — static config data. Authored here, flattened at module init
// (author/build time), never modified at runtime. Runtime code trusts it fully.

export const TYPE_UPPER = 0;
export const TYPE_DOWNER = 1;
export const TYPE_WATER = 2;
export const TYPE_BOMB = 3;
export const TYPE_FIRE = 4;
export const NUM_TYPES = 5;

// Piece shapes authored as [x,y] offset pairs around a pivot. Flattened below
// into shapeXY/shapeStart/shapeLen so runtime indexes flat arrays only.
const SHAPE_DEFS = [
  [0, 0],                          // 0 single
  [0, 0, 1, 0],                    // 1 domino
  [-1, 0, 0, 0, 1, 0],             // 2 line of 3
  [0, 0, 1, 0, 0, 1, 1, 1],        // 3 square
  [0, -1, 0, 0, 0, 1, 1, 1],       // 4 L
  [-1, 0, 0, 0, 1, 0, 0, 1],       // 5 T
  [1, 0, 0, 0, 0, 1, -1, 1],       // 6 S
];

// Which shapes each piece type may roll.
const TYPE_SHAPE_DEFS = [
  [1, 2, 3, 4, 5, 6], // upper
  [1, 2, 3, 4, 5, 6], // downer
  [0, 1, 3],          // water
  [0],                // bomb
  [0],                // fireball
];

function flattenShapes(defs) {
  let total = 0;
  for (let i = 0; i < defs.length; i++) total += defs[i].length / 2;
  const xy = new Int8Array(total * 2);
  const start = new Int16Array(defs.length);
  const len = new Uint8Array(defs.length);
  let cursor = 0;
  for (let i = 0; i < defs.length; i++) {
    start[i] = cursor;
    len[i] = defs[i].length / 2;
    for (let j = 0; j < defs[i].length; j++) xy[cursor * 2 + j] = defs[i][j];
    cursor += len[i];
  }
  return { xy, start, len };
}

function flattenLists(defs) {
  let total = 0;
  for (let i = 0; i < defs.length; i++) total += defs[i].length;
  const list = new Uint8Array(total);
  const start = new Int16Array(defs.length);
  const len = new Uint8Array(defs.length);
  let cursor = 0;
  for (let i = 0; i < defs.length; i++) {
    start[i] = cursor;
    len[i] = defs[i].length;
    for (let j = 0; j < defs[i].length; j++) list[cursor + j] = defs[i][j];
    cursor += defs[i].length;
  }
  return { list, start, len };
}

const shapes = flattenShapes(SHAPE_DEFS);
const typeShapes = flattenLists(TYPE_SHAPE_DEFS);

const typeWeights = new Float32Array([42, 16, 22, 8, 12]);
let weightTotal = 0;
for (let i = 0; i < typeWeights.length; i++) weightTotal += typeWeights[i];

export const balance = {
  // grid
  gridW: 12,
  gridH: 12,
  maxHeight: 8,
  minHeight: -3,

  // pieces
  shapeXY: shapes.xy,
  shapeStart: shapes.start,
  shapeLen: shapes.len,
  numShapes: SHAPE_DEFS.length,
  typeShapeList: typeShapes.list,
  typeShapeStart: typeShapes.start,
  typeShapeLen: typeShapes.len,
  typeWeights,
  weightTotal,
  maxPieceCells: 8,

  // falling
  spawnAlt: 13,
  fallSpeedBase: 2.2,
  fallSpeedInc: 0.055,
  fallSpeedMax: 8,

  // water
  waterPerCell: 2.4,
  flowStep: 1 / 60,      // fixed water substep, seconds
  flowK: 0.32,           // fraction of surface difference moved per substep
  traceEvapStep: 0.0025, // thin-film cleanup per substep
  traceEvapBelow: 0.04,
  holeDrainStep: 0.03,   // water lost per substep in a below-zero hole cell
  drainCapacity: 30,

  // bombs
  bombCenterDepth: 3,
  bombOrthoDepth: 2,
  bombDiagDepth: 1,

  // earthquake
  quakeLimit: 300,       // sum of positive heights that triggers a quake

  // scoring
  placeScore: 5,
  evapScorePerUnit: 12,
  evapSizeBonus: 0.12,
  rainbowThreshold: 250,
  rainbowRelief: 6,

  // effects
  maxParticles: 192,
  particleGravity: 25,
  popupTime: 1.5,
};

// Author-time gate — called once at startup / in tests. Runtime gameplay code
// carries zero defensive checks because this ran.
export function validate(b) {
  const errs = [];
  if (b.gridW < 4 || b.gridH < 4) errs.push('grid must be at least 4x4');
  if (b.maxHeight < 2 || b.maxHeight > 8) errs.push('maxHeight must be 2..8');
  if (b.minHeight < -8 || b.minHeight > -1) errs.push('minHeight must be -8..-1');
  if (b.typeWeights.length !== NUM_TYPES) errs.push('typeWeights must have one entry per type');
  if (b.weightTotal <= 0) errs.push('weightTotal must be positive');
  if (b.typeShapeLen.length !== NUM_TYPES) errs.push('typeShapes must have one list per type');
  for (let t = 0; t < NUM_TYPES; t++) {
    if (b.typeShapeLen[t] === 0) errs.push('type ' + t + ' has no shapes');
    for (let i = 0; i < b.typeShapeLen[t]; i++) {
      if (b.typeShapeList[b.typeShapeStart[t] + i] >= b.numShapes) {
        errs.push('type ' + t + ' references unknown shape');
      }
    }
  }
  for (let s = 0; s < b.numShapes; s++) {
    if (b.shapeLen[s] === 0 || b.shapeLen[s] > b.maxPieceCells) {
      errs.push('shape ' + s + ' cell count out of range');
    }
  }
  if (b.flowK <= 0 || b.flowK > 0.5) errs.push('flowK must be in (0, 0.5]');
  if (b.drainCapacity <= 0) errs.push('drainCapacity must be positive');
  if (b.quakeLimit <= 0) errs.push('quakeLimit must be positive');
  if (b.spawnAlt <= b.maxHeight) errs.push('spawnAlt must clear maxHeight');
  if (errs.length) throw new Error('balance invalid:\n' + errs.join('\n'));
}
