// gameData.js — all mutable runtime state as parallel TypedArrays plus scalar
// fields. Allocated ONCE here, sized from balance. Only logic.js modifies it.

export function allocateGameData(gd, b) {
  const n = b.gridW * b.gridH;

  // terrain + water, flat grids indexed r * gridW + c
  gd.height = new Int8Array(n);        // minHeight..maxHeight; < 0 is a hole/drain
  gd.water = new Float32Array(n);      // water depth per cell
  gd.waterDelta = new Float32Array(n); // scratch for one flow substep
  gd.lakeMask = new Uint8Array(n);     // scratch for flood fill
  gd.floodStack = new Int32Array(n);   // scratch stack for flood fill

  // current piece (identity is plain scalars + fixed-size cell arrays)
  gd.pieceType = 0;
  gd.pieceShape = 0;
  gd.pieceRot = 0;
  gd.pieceX = 0;
  gd.pieceY = 0;
  gd.pieceAlt = 0;
  gd.pieceCellX = new Int8Array(b.maxPieceCells);
  gd.pieceCellY = new Int8Array(b.maxPieceCells);
  gd.pieceCellCount = 0;
  gd.nextType = 0;
  gd.nextShape = 0;

  // run state
  gd.phase = 0;          // PHASE_PLAYING / PHASE_GAMEOVER
  gd.paused = 0;
  gd.time = 0;
  gd.score = 0;
  gd.drain = 0;
  gd.terrainSum = 0;
  gd.piecesDropped = 0;
  gd.fallSpeed = 0;
  gd.flowAcc = 0;

  // staged input (Board writes, logic consumes + zeroes each tick)
  gd.inMoveX = 0;
  gd.inMoveY = 0;
  gd.inRotate = 0;
  gd.inDrop = 0;
  gd.inPause = 0;
  gd.inRestart = 0;

  // effect timers + score popup
  gd.shakeTime = 0;
  gd.quakeFlash = 0;
  gd.rainbowTime = 0;
  gd.popupTimer = 0;
  gd.popupValue = 0;
  gd.popupGX = 0;
  gd.popupGY = 0;

  // particle pool (array + count)
  const p = b.maxParticles;
  gd.pGX = new Float32Array(p);   // grid-space x (continuous)
  gd.pGY = new Float32Array(p);   // grid-space y
  gd.pZ = new Float32Array(p);    // altitude in height units
  gd.pVX = new Float32Array(p);
  gd.pVY = new Float32Array(p);
  gd.pVZ = new Float32Array(p);
  gd.pLife = new Float32Array(p);
  gd.pKind = new Uint8Array(p);
  gd.pCount = 0;

  gd.rand = null; // seeded in startGame
}
