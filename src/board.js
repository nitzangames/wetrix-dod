// board.js — presentation + input. The only module (besides main) that touches
// canvas/DOM/events. Reads gameData to draw, stages raw input into gameData.
// All colors/strings precomputed in makeView; no allocation in render.

import {
  TYPE_WATER,
} from './balance.js';
import { PHASE_GAMEOVER } from './logic.js';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ geometry

function diamondPath(ctx, x, y, tw, th) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + tw / 2, y + th / 2);
  ctx.lineTo(x, y + th);
  ctx.lineTo(x - tw / 2, y + th / 2);
  ctx.closePath();
}

function quadPath(ctx, x1, y1, x2, y2, x3, y3, x4, y4) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
}

// ---------------------------------------------------------------------- view

export function makeView(ctx, canvas, b) {
  const view = {
    w: 960, h: 640,
    tw: 44, th: 22, hu: 10,
    ox: 300, oy: 140,
    panelX: 620,
    topCss: [], leftCss: [], rightCss: [],
    pitWallL: 'hsl(25, 25%, 15%)',
    pitWallR: 'hsl(25, 25%, 10%)',
    waterTop: 'rgba(84, 156, 255, 0.60)',
    waterSide: 'rgba(62, 124, 235, 0.48)',
    typeTop: [], typeLeft: [], typeRight: [],
    typeGlyph: ['▲', '▼', '≈', '●', '✹'],
    typeName: ['RAISE', 'LOWER', 'WATER', 'BOMB', 'FIREBALL'],
    particleCss: ['#c9b28a', '#7cc0ff', '#e8f2ff', '#555b66', '#ff9440'],
    rainbowCss: ['#e05555', '#e0a040', '#e0d84a', '#55c060', '#5580e0', '#9060d0'],
    order: new Uint8Array(8),
    bgGrad: null,
    // display-string caches — rebuilt only when the value changes
    cScore: -1, sScore: '0',
    cBest: -1, sBest: '0',
    cPieces: -1, sPieces: '0',
    cPopup: -1, sPopup: '',
  };

  for (let h = b.minHeight; h <= b.maxHeight; h++) {
    let hue, sat, lit;
    if (h < 0) {
      hue = 25; sat = 30; lit = 18 + h * 3;
    } else if (h === 0) {
      hue = 140; sat = 22; lit = 24;
    } else {
      const t = (h - 1) / (b.maxHeight - 1);
      hue = 95 - 50 * t;
      sat = 45 + 15 * t;
      lit = 34 + 20 * t;
    }
    view.topCss.push('hsl(' + hue + ', ' + sat + '%, ' + lit + '%)');
    view.leftCss.push('hsl(' + hue + ', ' + sat + '%, ' + (lit * 0.72) + '%)');
    view.rightCss.push('hsl(' + hue + ', ' + sat + '%, ' + (lit * 0.52) + '%)');
  }

  const typeHsl = [
    [45, 85, 62],   // raise — gold
    [0, 72, 58],    // lower — red
    [205, 85, 62],  // water — blue
    [220, 10, 38],  // bomb — slate
    [27, 90, 60],   // fireball — orange
  ];
  for (let t = 0; t < typeHsl.length; t++) {
    const [hh, ss, ll] = typeHsl[t];
    view.typeTop.push('hsl(' + hh + ', ' + ss + '%, ' + ll + '%)');
    view.typeLeft.push('hsl(' + hh + ', ' + ss + '%, ' + (ll * 0.72) + '%)');
    view.typeRight.push('hsl(' + hh + ', ' + ss + '%, ' + (ll * 0.52) + '%)');
  }

  view.bgGrad = ctx.createLinearGradient(0, 0, 0, view.h);
  view.bgGrad.addColorStop(0, '#182342');
  view.bgGrad.addColorStop(1, '#0b101c');
  return view;
}

// --------------------------------------------------------------------- input

export function attachInput(gd) {
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') { gd.inMoveX -= 1; e.preventDefault(); }
    else if (code === 'ArrowRight' || code === 'KeyD') { gd.inMoveX += 1; e.preventDefault(); }
    else if (code === 'ArrowUp' || code === 'KeyW') { gd.inMoveY -= 1; e.preventDefault(); }
    else if (code === 'ArrowDown' || code === 'KeyS') { gd.inMoveY += 1; e.preventDefault(); }
    else if ((code === 'KeyZ' || code === 'KeyQ') && !e.repeat) gd.inRotate = -1;
    else if ((code === 'KeyX' || code === 'KeyE') && !e.repeat) gd.inRotate = 1;
    else if (code === 'Space' && !e.repeat) { gd.inDrop = 1; e.preventDefault(); }
    else if (code === 'KeyP' && !e.repeat) gd.inPause = 1;
    else if ((code === 'KeyR' || code === 'Enter') && !e.repeat) gd.inRestart = 1;
  });
}

// -------------------------------------------------------------------- render

export function render(ctx, gd, b, view, meta) {
  const { tw, th, hu, ox, oy } = view;
  const W = b.gridW, H = b.gridH;

  ctx.fillStyle = view.bgGrad;
  ctx.fillRect(0, 0, view.w, view.h);

  ctx.save();
  if (gd.shakeTime > 0) {
    const a = gd.shakeTime;
    ctx.translate(Math.sin(gd.time * 55) * 6 * a, Math.cos(gd.time * 47) * 4 * a);
  }

  drawPlinth(ctx, view, W, H);

  // terrain + water, painter's order along diagonals (depth = r + c)
  for (let d = 0; d <= W + H - 2; d++) {
    const rStart = d - (W - 1) > 0 ? d - (W - 1) : 0;
    const rEnd = d < H - 1 ? d : H - 1;
    for (let r = rStart; r <= rEnd; r++) {
      const c = d - r;
      drawCell(ctx, gd, b, view, r, c);
    }
  }

  drawGhost(ctx, gd, b, view);
  drawPiece(ctx, gd, b, view);
  drawParticles(ctx, gd, view);
  drawPopup(ctx, gd, b, view);
  drawBanners(ctx, gd, view);

  ctx.restore();

  drawPanel(ctx, gd, b, view, meta);
  drawOverlays(ctx, gd, view);
}

function drawPlinth(ctx, view, W, H) {
  const { tw, th, ox, oy } = view;
  const ax = ox, ay = oy;                                  // north corner
  const bx = ox + W * tw / 2, by = oy + W * th / 2;        // east corner
  const cx = ox + (W - H) * tw / 2, cy = oy + (W + H) * th / 2; // south corner
  const dx = ox - H * tw / 2, dy = oy + H * th / 2;        // west corner
  const skirt = 46;
  ctx.fillStyle = '#10182a';
  quadPath(ctx, dx, dy, cx, cy, cx, cy + skirt, dx, dy + skirt);
  ctx.fill();
  quadPath(ctx, cx, cy, bx, by, bx, by + skirt, cx, cy + skirt);
  ctx.fill();
  ctx.fillStyle = '#1b2433';
  quadPath(ctx, ax, ay, bx, by, cx, cy, dx, dy);
  ctx.fill();
}

function drawCell(ctx, gd, b, view, r, c) {
  const { tw, th, hu, ox, oy } = view;
  const idx = r * b.gridW + c;
  const h = gd.height[idx];
  const w = gd.water[idx];
  const x = ox + (c - r) * tw / 2;
  const yBase = oy + (c + r) * th / 2;
  const ci = h - b.minHeight;

  if (h > 0) {
    const yT = yBase - h * hu;
    ctx.fillStyle = view.leftCss[ci];
    quadPath(ctx, x - tw / 2, yT + th / 2, x, yT + th, x, yBase + th, x - tw / 2, yBase + th / 2);
    ctx.fill();
    ctx.fillStyle = view.rightCss[ci];
    quadPath(ctx, x, yT + th, x + tw / 2, yT + th / 2, x + tw / 2, yBase + th / 2, x, yBase + th);
    ctx.fill();
    ctx.fillStyle = view.topCss[ci];
    diamondPath(ctx, x, yT, tw, th);
    ctx.fill();
  } else if (h === 0) {
    ctx.fillStyle = view.topCss[ci];
    diamondPath(ctx, x, yBase, tw, th);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    // pit: back interior walls from ground level down, then the pit floor
    const yH = yBase - h * hu; // h < 0 so this is BELOW ground on screen
    ctx.fillStyle = view.pitWallL;
    quadPath(ctx, x - tw / 2, yBase + th / 2, x, yBase, x, yH, x - tw / 2, yH + th / 2);
    ctx.fill();
    ctx.fillStyle = view.pitWallR;
    quadPath(ctx, x, yBase, x + tw / 2, yBase + th / 2, x + tw / 2, yH + th / 2, x, yH);
    ctx.fill();
    ctx.fillStyle = view.topCss[ci];
    diamondPath(ctx, x, yH, tw, th);
    ctx.fill();
  }

  if (w > 0.02) {
    const ws = h + w;
    const yW = yBase - ws * hu;
    const yB = yBase - h * hu; // water sides reach down to the terrain top
    if (ws > h + 0.03) {
      ctx.fillStyle = view.waterSide;
      quadPath(ctx, x - tw / 2, yW + th / 2, x, yW + th, x, yB + th, x - tw / 2, yB + th / 2);
      ctx.fill();
      quadPath(ctx, x, yW + th, x + tw / 2, yW + th / 2, x + tw / 2, yB + th / 2, x, yB + th);
      ctx.fill();
    }
    ctx.fillStyle = view.waterTop;
    diamondPath(ctx, x, yW, tw, th);
    ctx.fill();
  }
}

function drawGhost(ctx, gd, b, view) {
  if (gd.phase === PHASE_GAMEOVER) return;
  const { tw, th, hu, ox, oy } = view;
  ctx.lineWidth = 2;
  ctx.strokeStyle = view.typeTop[gd.pieceType];
  ctx.globalAlpha = 0.45 + 0.3 * Math.sin(gd.time * 7);
  for (let i = 0; i < gd.pieceCellCount; i++) {
    const c = gd.pieceX + gd.pieceCellX[i];
    const r = gd.pieceY + gd.pieceCellY[i];
    const idx = r * b.gridW + c;
    const s = gd.height[idx] + gd.water[idx];
    const x = ox + (c - r) * tw / 2;
    const y = oy + (c + r) * th / 2 - s * hu;
    diamondPath(ctx, x, y, tw, th);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawPiece(ctx, gd, b, view) {
  if (gd.phase === PHASE_GAMEOVER) return;
  const { tw, th, hu, ox, oy } = view;
  const n = gd.pieceCellCount;
  const order = view.order;
  for (let i = 0; i < n; i++) order[i] = i;
  // insertion sort by depth (ax + ay), n <= 8
  for (let i = 1; i < n; i++) {
    const oi = order[i];
    const ki = gd.pieceCellX[oi] + gd.pieceCellY[oi];
    let j = i - 1;
    while (j >= 0 && gd.pieceCellX[order[j]] + gd.pieceCellY[order[j]] > ki) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = oi;
  }

  const type = gd.pieceType;
  if (type === TYPE_WATER) ctx.globalAlpha = 0.78;
  for (let k = 0; k < n; k++) {
    const i = order[k];
    const c = gd.pieceX + gd.pieceCellX[i];
    const r = gd.pieceY + gd.pieceCellY[i];
    const x = ox + (c - r) * tw / 2;
    const yBot = oy + (c + r) * th / 2 - gd.pieceAlt * hu;
    const yTop = yBot - hu;
    ctx.fillStyle = view.typeLeft[type];
    quadPath(ctx, x - tw / 2, yTop + th / 2, x, yTop + th, x, yBot + th, x - tw / 2, yBot + th / 2);
    ctx.fill();
    ctx.fillStyle = view.typeRight[type];
    quadPath(ctx, x, yTop + th, x + tw / 2, yTop + th / 2, x + tw / 2, yBot + th / 2, x, yBot + th);
    ctx.fill();
    ctx.fillStyle = view.typeTop[type];
    diamondPath(ctx, x, yTop, tw, th);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(view.typeGlyph[type], x, yTop + th / 2 + 4);
  }
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, gd, view) {
  const { tw, th, hu, ox, oy } = view;
  for (let i = 0; i < gd.pCount; i++) {
    const x = ox + (gd.pGX[i] - gd.pGY[i]) * tw / 2;
    const y = oy + (gd.pGX[i] + gd.pGY[i]) * th / 2 - gd.pZ[i] * hu;
    const life = gd.pLife[i];
    ctx.globalAlpha = life > 1 ? 1 : life;
    ctx.fillStyle = view.particleCss[gd.pKind[i]];
    ctx.beginPath();
    ctx.arc(x, y, gd.pKind[i] === 2 ? 4 : 2.5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPopup(ctx, gd, b, view) {
  if (gd.popupTimer <= 0) return;
  if (gd.popupValue !== view.cPopup) {
    view.cPopup = gd.popupValue;
    view.sPopup = '+' + gd.popupValue;
  }
  const { tw, th, ox, oy } = view;
  const x = ox + (gd.popupGX - gd.popupGY) * tw / 2;
  const y = oy + (gd.popupGX + gd.popupGY) * th / 2 - 60 - (b.popupTime - gd.popupTimer) * 24;
  ctx.globalAlpha = gd.popupTimer > 1 ? 1 : gd.popupTimer;
  ctx.font = 'bold 20px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#aee6ff';
  ctx.fillText(view.sPopup, x, y);
  ctx.globalAlpha = 1;
}

function drawBanners(ctx, gd, view) {
  if (gd.quakeFlash > 0) {
    ctx.globalAlpha = gd.quakeFlash > 1 ? 1 : gd.quakeFlash;
    ctx.font = 'bold 36px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('EARTHQUAKE!', view.ox, 90);
    ctx.globalAlpha = 1;
  }
  if (gd.rainbowTime > 0) {
    const a = gd.rainbowTime > 1 ? 1 : gd.rainbowTime;
    ctx.globalAlpha = a * 0.8;
    ctx.lineWidth = 6;
    for (let i = 0; i < view.rainbowCss.length; i++) {
      ctx.strokeStyle = view.rainbowCss[i];
      ctx.beginPath();
      ctx.arc(view.ox, 330, 150 + i * 7, Math.PI, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = a;
    ctx.font = 'bold 24px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8f2ff';
    ctx.fillText('RAINBOW! DRAIN RELIEF', view.ox, 160);
    ctx.globalAlpha = 1;
  }
}

function meter(ctx, x, y, wd, ht, frac, color, warn) {
  ctx.fillStyle = '#0d1322';
  ctx.fillRect(x, y, wd, ht);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, wd * (frac > 1 ? 1 : frac), ht);
  ctx.strokeStyle = warn ? '#ff5050' : '#39435c';
  ctx.lineWidth = warn ? 2 : 1;
  ctx.strokeRect(x + 0.5, y + 0.5, wd - 1, ht - 1);
}

function drawPanel(ctx, gd, b, view, meta) {
  const x = view.panelX;
  ctx.textAlign = 'left';

  ctx.font = 'bold 24px system-ui';
  ctx.fillStyle = '#e8f2ff';
  ctx.fillText('WETRIX · DOD', x, 48);
  ctx.font = '11px system-ui';
  ctx.fillStyle = '#7d8aa8';
  ctx.fillText('a data-oriented water puzzler', x, 66);

  const score = Math.round(gd.score);
  if (score !== view.cScore) { view.cScore = score; view.sScore = '' + score; }
  const best = meta.best;
  if (best !== view.cBest) { view.cBest = best; view.sBest = '' + best; }
  if (gd.piecesDropped !== view.cPieces) { view.cPieces = gd.piecesDropped; view.sPieces = '' + gd.piecesDropped; }

  ctx.font = '12px system-ui';
  ctx.fillStyle = '#7d8aa8';
  ctx.fillText('SCORE', x, 100);
  ctx.fillText('BEST', x + 170, 100);
  ctx.font = 'bold 28px system-ui';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(view.sScore, x, 128);
  ctx.fillStyle = '#b9c4dd';
  ctx.fillText(view.sBest, x + 170, 128);

  // next piece preview
  ctx.font = '12px system-ui';
  ctx.fillStyle = '#7d8aa8';
  ctx.fillText('NEXT', x, 168);
  ctx.fillStyle = '#101828';
  ctx.fillRect(x, 178, 300, 86);
  ctx.strokeStyle = '#39435c';
  ctx.strokeRect(x + 0.5, 178.5, 299, 85);
  const nt = gd.nextType;
  const ns = gd.nextShape;
  const nStart = b.shapeStart[ns];
  const nLen = b.shapeLen[ns];
  const pcx = x + 70, pcy = 214;
  for (let i = 0; i < nLen; i++) {
    const sx = b.shapeXY[(nStart + i) * 2];
    const sy = b.shapeXY[(nStart + i) * 2 + 1];
    ctx.fillStyle = view.typeTop[nt];
    diamondPath(ctx, pcx + (sx - sy) * 11, pcy + (sx + sy) * 5.5, 20, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.font = 'bold 16px system-ui';
  ctx.fillStyle = view.typeTop[nt];
  ctx.fillText(view.typeGlyph[nt], x + 150, 212);
  ctx.fillText(view.typeName[nt], x + 175, 212);
  ctx.font = '11px system-ui';
  ctx.fillStyle = '#7d8aa8';
  ctx.fillText('PIECES', x + 150, 240);
  ctx.fillStyle = '#b9c4dd';
  ctx.fillText(view.sPieces, x + 200, 240);

  // meters
  const drainFrac = gd.drain / b.drainCapacity;
  ctx.font = '12px system-ui';
  ctx.fillStyle = '#7d8aa8';
  ctx.fillText('DRAIN', x, 300);
  meter(ctx, x, 308, 300, 16, drainFrac, '#e05555',
    drainFrac > 0.75 && Math.sin(gd.time * 8) > 0);

  const quakeFrac = gd.terrainSum / b.quakeLimit;
  ctx.fillStyle = '#7d8aa8';
  ctx.fillText('TERRAIN (earthquake at full)', x, 352);
  meter(ctx, x, 360, 300, 16, quakeFrac, '#e0c040', quakeFrac > 0.85 && Math.sin(gd.time * 8) > 0);

  // controls
  ctx.font = '12px system-ui';
  ctx.fillStyle = '#67748f';
  ctx.fillText('←↑↓→ / WASD  move piece', x, 430);
  ctx.fillText('Z / X  rotate      SPACE  drop', x, 450);
  ctx.fillText('P  pause           R  restart (after game over)', x, 470);

  ctx.fillStyle = '#4d5872';
  ctx.font = '11px system-ui';
  ctx.fillText('▲ raise land   ▼ lower   ≈ water', x, 510);
  ctx.fillText('● bomb (blasts holes — holes leak!)', x, 528);
  ctx.fillText('✹ fireball (evaporates a lake = points)', x, 546);
  if (gd.piecesDropped < 4) {
    ctx.fillStyle = '#9fd4a8';
    ctx.fillText('TIP: build walls with ▲, trap ≈ inside,', x, 580);
    ctx.fillText('then hit the lake with ✹ to score big.', x, 598);
  }
}

function drawOverlays(ctx, gd, view) {
  if (gd.phase === PHASE_GAMEOVER) {
    ctx.fillStyle = 'rgba(5, 8, 14, 0.72)';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px system-ui';
    ctx.fillStyle = '#ff6b6b';
    ctx.fillText('GAME OVER', view.w / 2, 270);
    ctx.font = '14px system-ui';
    ctx.fillStyle = '#7d8aa8';
    ctx.fillText('THE DRAIN OVERFLOWED', view.w / 2, 300);
    ctx.fillText('SCORE', view.w / 2, 340);
    ctx.font = 'bold 32px system-ui';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(view.sScore, view.w / 2, 374);
    ctx.font = '14px system-ui';
    ctx.fillStyle = '#b9c4dd';
    ctx.fillText('press R to play again', view.w / 2, 420);
  } else if (gd.paused) {
    ctx.fillStyle = 'rgba(5, 8, 14, 0.55)';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.textAlign = 'center';
    ctx.font = 'bold 36px system-ui';
    ctx.fillStyle = '#e8f2ff';
    ctx.fillText('PAUSED', view.w / 2, 320);
  }
}
