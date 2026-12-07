/**
 * Extra 2D Cel-Shaded & Atmospheric Scene Renderers for `2d-sketch` and `2d-atmos`.
 * Canvas coordinate space: 1080 x 1920 (9:16 vertical short video), FLOOR_Y = 1330.
 *
 * Composition rules:
 * - Center standing/walking lane (x = 340..740, y = FLOOR_Y) stays free of tall blocking props.
 * - Bottom subtitle safe lane (y > 1580) stays visually calm and uncluttered.
 */

import {
  CANVAS_W,
  CANVAS_H,
  FLOOR_Y,
  getPalette,
  getRimColor,
} from "./scenes2d.js";

function seededRand(seed) {
  let s = (Number(seed) || 1) >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function isDarkContext(styleMode, mood) {
  return (
    styleMode === "2d-atmos" ||
    ["dread", "horror", "hollow", "cold", "neon", "ominous"].includes(mood)
  );
}

function buildTheme(opts = {}) {
  const {
    styleMode = "2d-sketch",
    mood = "calm",
    lighting = null,
    t = 0,
    seed = 1,
    doorOpen = 0,
  } = opts;
  const pal = getPalette(mood, styleMode);
  const dark = isDarkContext(styleMode, mood);
  const sketch = styleMode === "2d-sketch";
  const stroke = dark ? "#070a12" : "#1c1917";
  const rim = getRimColor(styleMode, lighting, mood) || (dark ? "#7dd3fc" : null);
  return {
    styleMode,
    mood,
    lighting,
    t: Number(t || 0),
    seed: Number(seed || 1),
    doorOpen: Math.max(0, Math.min(1, Number(doorOpen || 0))),
    pal,
    dark,
    sketch,
    stroke,
    rim,
  };
}

function roundRectPath(ctx, x, y, w, h, r = 10) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
}

function fillStrokeRect(ctx, x, y, w, h, fill, stroke, lw = 4, r = 0, wobble = false) {
  if (fill && fill !== "transparent") {
    ctx.fillStyle = fill;
    if (r > 0) {
      roundRectPath(ctx, x, y, w, h, r);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, w, h);
    }
  }
  if (stroke && lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (r > 0) {
      roundRectPath(ctx, x, y, w, h, r);
      ctx.stroke();
    } else if (wobble) {
      drawWobblePoly(
        ctx,
        [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ],
        null,
        stroke,
        lw,
        1.4
      );
    } else {
      ctx.strokeRect(x, y, w, h);
    }
  }
}

function drawWobblePoly(ctx, pts, fill, stroke, lw = 4, amp = 1.6) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    if (amp > 0) {
      const mx = (x1 + x2) / 2 + Math.sin(i * 2.1 + x1 * 0.03) * amp;
      const my = (y1 + y2) / 2 + Math.cos(i * 1.7 + y1 * 0.03) * amp;
      ctx.quadraticCurveTo(mx, my, x2, y2);
    } else {
      ctx.lineTo(x2, y2);
    }
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.restore();
}

function drawGlow(ctx, x, y, rInner, rOuter, innerColor, outerColor = "rgba(0,0,0,0)") {
  const g = ctx.createRadialGradient(x, y, rInner, x, y, rOuter);
  g.addColorStop(0, innerColor);
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, rOuter, 0, Math.PI * 2);
  ctx.fill();
}

function drawLightCone(ctx, xTop, yTop, halfTop, xBot, yBot, halfBot, topColor, botColor = "rgba(0,0,0,0)") {
  const g = ctx.createLinearGradient(xTop, yTop, xBot, yBot);
  g.addColorStop(0, topColor);
  g.addColorStop(1, botColor);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(xTop - halfTop, yTop);
  ctx.lineTo(xTop + halfTop, yTop);
  ctx.lineTo(xBot + halfBot, yBot);
  ctx.lineTo(xBot - halfBot, yBot);
  ctx.closePath();
  ctx.fill();
}

function drawSafeLaneFade(ctx, dark) {
  const g = ctx.createLinearGradient(0, 1560, 0, CANVAS_H);
  g.addColorStop(0, "rgba(0, 0, 0, 0)");
  g.addColorStop(1, dark ? "rgba(2, 6, 23, 0.58)" : "rgba(15, 23, 42, 0.14)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 1560, CANVAS_W, CANVAS_H - 1560);
}

function drawRimEdge(ctx, x1, y1, x2, y2, rimColor, alpha = 0.55, lw = 3) {
  if (!rimColor) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawInteriorBase(ctx, theme, {
  wallTop,
  wallBot,
  floorTop,
  floorBot,
  baseboard = null,
  wainscotY = null,
  tileGrid = false,
}) {
  const { stroke, dark } = theme;
  const wallHorizon = FLOOR_Y - 82;

  const wGrad = ctx.createLinearGradient(0, 0, 0, wallHorizon);
  wGrad.addColorStop(0, wallTop);
  wGrad.addColorStop(1, wallBot);
  ctx.fillStyle = wGrad;
  ctx.fillRect(0, 0, CANVAS_W, wallHorizon);

  if (wainscotY) {
    ctx.fillStyle = dark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.05)";
    ctx.fillRect(0, wainscotY, CANVAS_W, wallHorizon - wainscotY);
    fillStrokeRect(ctx, 0, wainscotY - 12, CANVAS_W, 14, dark ? "#1e293b" : "#e2e8f0", stroke, 3);
  }

  fillStrokeRect(
    ctx,
    0,
    wallHorizon - 26,
    CANVAS_W,
    26,
    baseboard || (dark ? "#0f172a" : "#e2e8f0"),
    stroke,
    3
  );

  const fGrad = ctx.createLinearGradient(0, wallHorizon, 0, CANVAS_H);
  fGrad.addColorStop(0, floorTop);
  fGrad.addColorStop(1, floorBot);
  ctx.fillStyle = fGrad;
  ctx.fillRect(0, wallHorizon, CANVAS_W, CANVAS_H - wallHorizon);

  // Subtle floor perspective seams kept calm below subtitle line
  ctx.strokeStyle = dark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.10)";
  ctx.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(540 + i * 145, wallHorizon);
    ctx.lineTo(540 + i * 290, 1590);
    ctx.stroke();
  }
  if (tileGrid) {
    for (const ty of [wallHorizon + 75, wallHorizon + 165, wallHorizon + 275]) {
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(CANVAS_W, ty);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, wallHorizon);
  ctx.lineTo(CANVAS_W, wallHorizon);
  ctx.stroke();
}

function drawSkyBase(ctx, theme, {
  skyTop,
  skyBot,
  horizonY = FLOOR_Y - 110,
  stars = false,
  moon = false,
  sun = false,
  celestialX = 830,
  celestialY = 270,
  clouds = true,
}) {
  const { dark, seed, t } = theme;
  const grad = ctx.createLinearGradient(0, 0, 0, horizonY + 80);
  grad.addColorStop(0, skyTop);
  grad.addColorStop(1, skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, horizonY + 80);

  if (stars) {
    const rand = seededRand(seed + 41);
    for (let i = 0; i < 60; i++) {
      const sx = rand() * CANVAS_W;
      const sy = 35 + rand() * (horizonY - 220);
      const sr = 1.4 + rand() * 2.4;
      const alpha = 0.35 + 0.5 * Math.sin(t * 2.1 + i * 1.3);
      ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (moon) {
    drawGlow(ctx, celestialX, celestialY, 20, 180, "rgba(226, 232, 240, 0.36)");
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(celestialX, celestialY, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
    ctx.beginPath();
    ctx.arc(celestialX - 14, celestialY - 10, 12, 0, Math.PI * 2);
    ctx.arc(celestialX + 16, celestialY + 12, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (sun) {
    drawGlow(ctx, celestialX, celestialY, 28, 210, "rgba(254, 240, 138, 0.55)");
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(celestialX, celestialY, 58, 0, Math.PI * 2);
    ctx.fill();
  }

  if (clouds) {
    ctx.fillStyle = dark ? "rgba(148, 163, 184, 0.14)" : "rgba(255, 255, 255, 0.72)";
    const cloudDefs = [
      [180, 250, 1.0],
      [510, 190, 0.85],
      [830, 390, 0.75],
    ];
    for (const [cx, cy, cs] of cloudDefs) {
      const drift = Math.sin(t * 0.25 + cx) * 8;
      ctx.beginPath();
      ctx.arc(cx + drift, cy, 40 * cs, 0, Math.PI * 2);
      ctx.arc(cx + drift + 42 * cs, cy - 12 * cs, 48 * cs, 0, Math.PI * 2);
      ctx.arc(cx + drift + 88 * cs, cy + 4 * cs, 34 * cs, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPottedPlant(ctx, x, y, theme, s = 1.0) {
  const { stroke, dark, rim } = theme;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  fillStrokeRect(ctx, -30, -56, 60, 56, dark ? "#7c2d12" : "#b45309", stroke, 4, 8);
  fillStrokeRect(ctx, -36, -68, 72, 16, dark ? "#451a03" : "#92400e", stroke, 4, 6);
  const leafPalette = dark ? ["#064e3b", "#065f46", "#047857"] : ["#15803d", "#16a34a", "#22c55e"];
  const leaves = [
    [-0.68, 16, 44, leafPalette[0]],
    [0.68, 16, 44, leafPalette[0]],
    [-0.32, 19, 54, leafPalette[1]],
    [0.32, 19, 54, leafPalette[1]],
    [0, 21, 60, leafPalette[2]],
  ];
  for (const [ang, rx, ry, col] of leaves) {
    ctx.save();
    ctx.translate(0, -68);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, -ry * 0.72, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, -ry * 1.25);
    ctx.stroke();
    ctx.restore();
  }
  if (rim) drawRimEdge(ctx, -34, -66, -30, -10, rim, 0.35, 2.5);
  ctx.restore();
}

function drawCitySkylineLayer(ctx, x, y, w, h, dark, stroke, seed, t = 0) {
  const rand = seededRand(seed);
  const cols = [
    dark ? "#0f172a" : "#475569",
    dark ? "#111827" : "#334155",
    dark ? "#1e293b" : "#64748b",
  ];
  let cx = x;
  let idx = 0;
  while (cx < x + w) {
    const bw = 58 + Math.floor(rand() * 72);
    const bh = h * (0.45 + rand() * 0.55);
    const by = y + h - bh;
    const drawW = Math.min(bw, x + w - cx);
    fillStrokeRect(ctx, cx, by, drawW, bh, cols[idx % cols.length], stroke, 3);

    // Roof spire or beacon on taller towers
    if (bh > h * 0.78 && drawW > 65) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + drawW / 2, by);
      ctx.lineTo(cx + drawW / 2, by - 36);
      ctx.stroke();
      const pulse = 0.5 + 0.5 * Math.sin(t * 3 + idx);
      ctx.fillStyle = `rgba(239, 68, 68, ${(0.45 + 0.55 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx + drawW / 2, by - 38, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lit windows
    for (let wy = by + 18; wy < y + h - 22; wy += 28) {
      for (let wx = cx + 12; wx < cx + drawW - 18; wx += 22) {
        if (rand() > 0.36) {
          ctx.fillStyle = dark
            ? rand() > 0.25
              ? "rgba(253, 224, 71, 0.75)"
              : "rgba(56, 189, 248, 0.55)"
            : "rgba(224, 242, 254, 0.68)";
          ctx.fillRect(wx, wy, 12, 16);
        }
      }
    }
    if (drawW <= 2) break;
    cx += drawW - 2;
    idx++;
  }
}

/* ============================================================================
 * 1. OFFICE
 * ============================================================================ */
function drawOfficeScene(ctx, theme) {
  const { pal, dark, sketch, stroke, rim, t, seed } = theme;
  drawInteriorBase(ctx, theme, {
    wallTop: dark ? "#141d2e" : pal.wallTop,
    wallBot: dark ? "#0c1322" : pal.wallBot,
    floorTop: dark ? "#111827" : "#bfa382",
    floorBot: dark ? "#070b14" : "#8b7355",
    wainscotY: FLOOR_Y - 310,
  });

  // Recessed ceiling strip lights
  for (const lx of [220, 760]) {
    fillStrokeRect(ctx, lx - 130, 34, 260, 26, dark ? "#1e293b" : "#f8fafc", stroke, 3, 6);
    fillStrokeRect(ctx, lx - 115, 42, 230, 12, dark ? "#7dd3fc" : "#ffffff", null, 0, 4);
    if (dark) {
      drawLightCone(ctx, lx, 60, 115, lx, 680, 250, "rgba(125, 211, 252, 0.10)");
    }
  }

  // Panoramic Grid Window with Skyline (right-back)
  const wx = 455;
  const wy = 165;
  const ww = 555;
  const wh = 575;
  fillStrokeRect(ctx, wx - 14, wy - 14, ww + 28, wh + 28, dark ? "#1e293b" : "#334155", stroke, 5, 10);
  ctx.save();
  roundRectPath(ctx, wx, wy, ww, wh, 4);
  ctx.clip();
  const skyG = ctx.createLinearGradient(wx, wy, wx, wy + wh);
  skyG.addColorStop(0, dark ? "#090f24" : "#7dd3fc");
  skyG.addColorStop(1, dark ? "#1e293b" : "#e0f2fe");
  ctx.fillStyle = skyG;
  ctx.fillRect(wx, wy, ww, wh);
  drawCitySkylineLayer(ctx, wx, wy + 130, ww, wh - 130, dark, stroke, seed + 12, t);
  ctx.restore();
  // Window grid mullions (3 cols x 3 rows)
  ctx.strokeStyle = dark ? "#0f172a" : "#334155";
  ctx.lineWidth = 10;
  for (let c = 1; c < 3; c++) {
    const mx = wx + (ww * c) / 3;
    ctx.beginPath();
    ctx.moveTo(mx, wy);
    ctx.lineTo(mx, wy + wh);
    ctx.stroke();
  }
  for (let r = 1; r < 3; r++) {
    const my = wy + (wh * r) / 3;
    ctx.beginPath();
    ctx.moveTo(wx, my);
    ctx.lineTo(wx + ww, my);
    ctx.stroke();
  }
  fillStrokeRect(ctx, wx, wy, ww, wh, "transparent", stroke, 4, 4);

  // Diagonal volumetric window light shaft
  drawLightCone(
    ctx,
    wx + ww * 0.5,
    wy + wh * 0.15,
    ww * 0.48,
    wx + ww * 0.25,
    FLOOR_Y + 90,
    ww * 0.62,
    dark ? "rgba(125, 211, 252, 0.11)" : "rgba(254, 249, 195, 0.24)"
  );

  // Whiteboard with upward chart (left wall)
  const bx = 55;
  const by = 225;
  const bw = 355;
  const bh = 285;
  fillStrokeRect(ctx, bx - 10, by - 10, bw + 20, bh + 20, "#94a3b8", stroke, 4, 10);
  fillStrokeRect(ctx, bx, by, bw, bh, dark ? "#cbd5e1" : "#ffffff", stroke, 3, 4, sketch);
  // Chart axes + bars + upward arrow
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(bx + 44, by + 48);
  ctx.lineTo(bx + 44, by + 225);
  ctx.lineTo(bx + 300, by + 225);
  ctx.stroke();
  const barCols = ["#38bdf8", "#34d399", "#fbbf24", "#f97316"];
  const barHeights = [55, 92, 120, 152];
  for (let i = 0; i < 4; i++) {
    fillStrokeRect(
      ctx,
      bx + 68 + i * 54,
      by + 225 - barHeights[i],
      34,
      barHeights[i],
      barCols[i],
      "#1e293b",
      2.5,
      4
    );
  }
  ctx.strokeStyle = "#ef4444";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(bx + 70, by + 160);
  ctx.lineTo(bx + 140, by + 125);
  ctx.lineTo(bx + 205, by + 95);
  ctx.lineTo(bx + 275, by + 48);
  ctx.stroke();
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.moveTo(bx + 286, by + 42);
  ctx.lineTo(bx + 260, by + 44);
  ctx.lineTo(bx + 276, by + 64);
  ctx.closePath();
  ctx.fill();
  // Marker tray
  fillStrokeRect(ctx, bx + 40, by + bh + 6, 175, 14, "#64748b", stroke, 3, 4);

  // Water Cooler (left side at FLOOR_Y - 78)
  const wcX = 115;
  const wcY = FLOOR_Y - 78;
  fillStrokeRect(ctx, wcX - 46, wcY - 220, 92, 220, dark ? "#cbd5e1" : "#f8fafc", stroke, 4, 10, sketch);
  fillStrokeRect(ctx, wcX - 36, wcY - 190, 72, 65, dark ? "#475569" : "#e2e8f0", stroke, 3, 6);
  // Blue & red taps
  fillStrokeRect(ctx, wcX - 24, wcY - 155, 14, 16, "#2563eb", stroke, 2, 3);
  fillStrokeRect(ctx, wcX + 10, wcY - 155, 14, 16, "#ef4444", stroke, 2, 3);
  // Water jug
  fillStrokeRect(ctx, wcX - 38, wcY - 345, 76, 122, "rgba(56, 189, 248, 0.72)", stroke, 4, 24);
  fillStrokeRect(ctx, wcX - 22, wcY - 235, 44, 18, "#0284c7", stroke, 3, 4);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fillRect(wcX - 24, wcY - 320, 12, 72);

  // Potted Plant (left beside water cooler, clear of x = 340)
  drawPottedPlant(ctx, 255, FLOOR_Y - 72, theme, 1.25);

  // Office Desk with Dual Glowing Monitors (right side x = 755..1045)
  const dx = 755;
  const dw = 290;
  const dBaseY = FLOOR_Y - 65;
  const dTopY = dBaseY - 175;
  // Rolling chair tucked behind desk
  fillStrokeRect(ctx, 845, dTopY - 125, 115, 130, dark ? "#1e293b" : "#334155", stroke, 4, 18);
  fillStrokeRect(ctx, 892, dBaseY - 85, 22, 85, "#475569", stroke, 3);
  // Desk body & drawer pedestal
  fillStrokeRect(ctx, dx + 18, dTopY + 24, 22, dBaseY - dTopY - 24, "#475569", stroke, 4);
  fillStrokeRect(ctx, dx + dw - 102, dTopY + 24, 88, dBaseY - dTopY - 24, dark ? "#334155" : "#78350f", stroke, 4, 6);
  for (const ry of [dTopY + 55, dTopY + 105]) {
    fillStrokeRect(ctx, dx + dw - 74, ry, 34, 8, "#cbd5e1", stroke, 2, 3);
  }
  fillStrokeRect(ctx, dx, dTopY, dw, 26, dark ? "#475569" : "#b45309", stroke, 4, 6, sketch);

  // Dual Glowing Monitors
  for (const [mx, mw, tilt] of [
    [dx + 26, 116, -0.05],
    [dx + 150, 116, 0.05],
  ]) {
    // Monitor stand
    fillStrokeRect(ctx, mx + mw / 2 - 8, dTopY - 26, 16, 26, "#334155", stroke, 3);
    fillStrokeRect(ctx, mx + mw / 2 - 26, dTopY - 6, 52, 8, "#475569", stroke, 3, 4);
    ctx.save();
    ctx.translate(mx + mw / 2, dTopY - 58);
    ctx.rotate(tilt);
    if (dark) {
      drawGlow(ctx, 0, 0, 15, 125, "rgba(56, 189, 248, 0.32)");
    }
    fillStrokeRect(ctx, -mw / 2, -40, mw, 78, "#0f172a", stroke, 4, 8);
    fillStrokeRect(ctx, -mw / 2 + 7, -33, mw - 14, 64, dark ? "#0284c7" : "#38bdf8", stroke, 2, 4);
    // Glowing UI lines
    ctx.fillStyle = "rgba(224, 242, 254, 0.85)";
    ctx.fillRect(-mw / 2 + 16, -22, mw * 0.55, 6);
    ctx.fillRect(-mw / 2 + 16, -8, mw * 0.72, 6);
    ctx.fillStyle = "#fde047";
    ctx.fillRect(-mw / 2 + 16, 8, mw * 0.4, 6);
    ctx.restore();
  }
  // Keyboard & coffee mug
  fillStrokeRect(ctx, dx + 85, dTopY - 8, 95, 10, "#1e293b", stroke, 3, 3);
  fillStrokeRect(ctx, dx + 205, dTopY - 28, 24, 28, "#f8fafc", stroke, 3, 5);
  if (rim) {
    drawRimEdge(ctx, dx + 4, dTopY, dx + dw - 4, dTopY, rim, 0.55, 3);
  }

  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 2. HOSPITAL ROOM
 * ============================================================================ */
function drawHospitalRoomScene(ctx, theme) {
  const { dark, sketch, stroke, rim, t } = theme;
  drawInteriorBase(ctx, theme, {
    wallTop: dark ? "#0c1b2a" : "#f0f9ff",
    wallBot: dark ? "#0f2940" : "#dbeafe",
    floorTop: dark ? "#111c29" : "#cbd5e1",
    floorBot: dark ? "#070b12" : "#94a3b8",
    wainscotY: FLOOR_Y - 340,
    tileGrid: true,
  });

  // Sunlit / Moonlit Hospital Window (right-center back)
  const wx = 545;
  const wy = 195;
  const ww = 395;
  const wh = 455;
  fillStrokeRect(ctx, wx - 14, wy - 14, ww + 28, wh + 28, dark ? "#1e293b" : "#f8fafc", stroke, 5, 10);
  const wSky = ctx.createLinearGradient(wx, wy, wx, wy + wh);
  wSky.addColorStop(0, dark ? "#0c1e35" : "#7dd3fc");
  wSky.addColorStop(1, dark ? "#1e3a5f" : "#fef9c3");
  fillStrokeRect(ctx, wx, wy, ww, wh, wSky, stroke, 3, 4);
  // Venetian blind slats at top
  for (let sy = wy + 14; sy < wy + 120; sy += 20) {
    fillStrokeRect(ctx, wx + 6, sy, ww - 12, 9, dark ? "#334155" : "#e2e8f0", stroke, 2);
  }
  // Cross mullions
  ctx.strokeStyle = dark ? "#334155" : "#f8fafc";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + wh * 0.55);
  ctx.lineTo(wx + ww, wy + wh * 0.55);
  ctx.stroke();

  // Diagonal sunlight / moonlight beam across room
  drawLightCone(
    ctx,
    wx + ww * 0.5,
    wy + 60,
    ww * 0.45,
    wx + ww * 0.1,
    FLOOR_Y + 70,
    ww * 0.62,
    dark ? "rgba(125, 211, 252, 0.14)" : "rgba(254, 249, 195, 0.30)"
  );

  // Wall medical headwall rail + medical cross sign (center-left back wall)
  fillStrokeRect(ctx, 20, 725, 480, 32, dark ? "#334155" : "#94a3b8", stroke, 3);
  fillStrokeRect(ctx, 365, 290, 118, 118, dark ? "#1e293b" : "#ffffff", stroke, 4, 14);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(411, 312, 26, 74);
  ctx.fillRect(387, 336, 74, 26);

  // Patient Bed on left side (x = 42..330, foreshortened perspective keeping x >= 340 clear)
  const bedX = 42;
  const bedW = 285;
  const bedY = FLOOR_Y - 72;
  // Bed legs & wheels
  for (const lx of [bedX + 20, bedX + bedW - 36]) {
    fillStrokeRect(ctx, lx, bedY - 52, 16, 46, "#64748b", stroke, 3);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(lx + 8, bedY - 4, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Headboard & footboard
  fillStrokeRect(ctx, bedX, bedY - 210, 26, 165, dark ? "#475569" : "#94a3b8", stroke, 4, 6);
  fillStrokeRect(ctx, bedX + bedW - 22, bedY - 145, 22, 100, dark ? "#475569" : "#94a3b8", stroke, 4, 6);
  // Mattress & crisp hospital blanket
  fillStrokeRect(ctx, bedX + 22, bedY - 115, bedW - 40, 62, dark ? "#334155" : "#f8fafc", stroke, 4, 12, sketch);
  fillStrokeRect(ctx, bedX + 86, bedY - 118, bedW - 104, 58, dark ? "#1d4ed8" : "#bae6fd", stroke, 4, 12);
  // Pillow
  fillStrokeRect(ctx, bedX + 28, bedY - 142, 68, 34, "#ffffff", stroke, 4, 12);
  // Side safety rail
  fillStrokeRect(ctx, bedX + 75, bedY - 150, 145, 10, "#cbd5e1", stroke, 3, 4);
  for (const rx of [bedX + 95, bedX + 145, bedX + 195]) {
    fillStrokeRect(ctx, rx, bedY - 140, 8, 35, "#94a3b8", stroke, 2);
  }

  // Glowing ECG Monitor on wall/cart next to bed (x = 195..315, y = 550..690)
  const ecgX = 195;
  const ecgY = 555;
  fillStrokeRect(ctx, ecgX + 46, ecgY + 95, 22, bedY - 150 - (ecgY + 95), "#64748b", stroke, 3);
  if (dark) {
    drawGlow(ctx, ecgX + 58, ecgY + 48, 12, 110, "rgba(34, 197, 94, 0.30)");
  }
  fillStrokeRect(ctx, ecgX, ecgY, 118, 96, "#1e293b", stroke, 4, 10);
  fillStrokeRect(ctx, ecgX + 10, ecgY + 10, 98, 66, "#052e16", stroke, 2, 6);
  // Animated ECG waveform
  ctx.save();
  ctx.beginPath();
  ctx.rect(ecgX + 12, ecgY + 12, 94, 62);
  ctx.clip();
  ctx.strokeStyle = "#4ade80";
  ctx.lineWidth = 3;
  ctx.beginPath();
  const phase = (t * 60) % 94;
  for (let i = 0; i <= 94; i += 3) {
    const px = ecgX + 12 + i;
    const d = ((i - phase + 94) % 94);
    let dy = 0;
    if (d > 10 && d < 16) dy = -10;
    else if (d >= 16 && d < 22) dy = 20;
    else if (d >= 22 && d < 28) dy = -26;
    else if (d >= 28 && d < 35) dy = 8;
    const py = ecgY + 46 + dy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#4ade80";
  ctx.font = "700 18px Kanit, sans-serif";
  ctx.fillText("78 BPM", ecgX + 16, ecgY + 89);

  // IV Pole with translucent saline bag (thin vertical pole at x = 326)
  const ivX = 326;
  fillStrokeRect(ctx, ivX - 4, 445, 8, bedY - 445, "#94a3b8", stroke, 3);
  fillStrokeRect(ctx, ivX - 24, bedY - 10, 48, 12, "#64748b", stroke, 3, 5);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ivX - 24, 455);
  ctx.lineTo(ivX + 24, 455);
  ctx.stroke();
  // Saline bag
  fillStrokeRect(ctx, ivX - 36, 464, 34, 58, "rgba(186, 230, 253, 0.85)", stroke, 3, 8);
  fillStrokeRect(ctx, ivX - 32, 488, 26, 28, "rgba(56, 189, 248, 0.55)", null, 0, 4);

  // Blue Privacy Curtain (overhead rail + gathered vertical pleated curtain on left edge)
  fillStrokeRect(ctx, 0, 88, 720, 14, "#64748b", stroke, 3, 6);
  const cW = 148;
  const cTop = 102;
  const cH = 970;
  const cGrad = ctx.createLinearGradient(0, cTop, cW, cTop);
  cGrad.addColorStop(0, dark ? "#0c4a6e" : "#0284c7");
  cGrad.addColorStop(0.5, dark ? "#075985" : "#38bdf8");
  cGrad.addColorStop(1, dark ? "#0c4a6e" : "#0369a1");
  fillStrokeRect(ctx, 0, cTop, cW, cH, cGrad, stroke, 4, 8);
  // Curtain vertical pleats + hooks
  ctx.strokeStyle = dark ? "rgba(7,10,18,0.65)" : "rgba(3,105,161,0.45)";
  ctx.lineWidth = 3;
  for (let px = 26; px < cW; px += 26) {
    ctx.beginPath();
    ctx.moveTo(px, cTop + 8);
    ctx.lineTo(px + Math.sin(t + px) * 3, cTop + cH - 12);
    ctx.stroke();
    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.arc(px, cTop - 4, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bedside cabinet / visitor chair on far right (x = 835..1025)
  fillStrokeRect(ctx, 845, bedY - 145, 165, 145, dark ? "#334155" : "#e2e8f0", stroke, 4, 10, sketch);
  fillStrokeRect(ctx, 858, bedY - 128, 139, 42, dark ? "#1e293b" : "#f8fafc", stroke, 3, 6);
  fillStrokeRect(ctx, 858, bedY - 76, 139, 62, dark ? "#1e293b" : "#f8fafc", stroke, 3, 6);
  drawPottedPlant(ctx, 928, bedY - 145, theme, 0.72);
  if (rim) {
    drawRimEdge(ctx, bedX + 26, bedY - 115, bedX + bedW - 22, bedY - 115, rim, 0.5, 3);
  }

  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 3. CONVENIENCE STORE
 * ============================================================================ */
function drawConvenienceStoreScene(ctx, theme) {
  const { dark, sketch, stroke, rim, seed } = theme;
  drawInteriorBase(ctx, theme, {
    wallTop: dark ? "#131c2e" : "#f8fafc",
    wallBot: dark ? "#0b1220" : "#e2e8f0",
    floorTop: dark ? "#111827" : "#d8e2ec",
    floorBot: dark ? "#060911" : "#94a3b8",
    tileGrid: true,
  });

  // Bright ceiling LED panels
  for (const lx of [250, 540, 830]) {
    fillStrokeRect(ctx, lx - 95, 36, 190, 22, dark ? "#bae6fd" : "#ffffff", stroke, 3, 6);
    if (dark) {
      drawLightCone(ctx, lx, 58, 85, lx, 620, 175, "rgba(186, 230, 253, 0.12)");
    }
  }

  // Store Header Stripes (Green / Orange / Red)
  fillStrokeRect(ctx, 0, 118, CANVAS_W, 44, dark ? "#15803d" : "#16a34a", stroke, 3);
  fillStrokeRect(ctx, 0, 162, CANVAS_W, 38, dark ? "#c2410c" : "#f97316", stroke, 3);
  fillStrokeRect(ctx, 0, 200, CANVAS_W, 28, dark ? "#b91c1c" : "#ef4444", stroke, 3);

  // "24H OPEN" Glowing Sign centered cleanly above coolers
  const sx = 355;
  const sy = 128;
  const sw = 370;
  const sh = 92;
  if (dark) {
    drawGlow(ctx, 540, sy + sh / 2, 24, 240, "rgba(34, 197, 94, 0.34)");
  }
  fillStrokeRect(ctx, sx, sy, sw, sh, "#090d16", dark ? "#4ade80" : stroke, 5, 16);
  ctx.fillStyle = "#4ade80";
  ctx.font = "800 50px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("24H OPEN", 540, sy + 64);
  ctx.textAlign = "left";

  // Stocked Drink Coolers along back wall (x = 55..705, y = 275..1095 — behind characters!)
  const coolX = 55;
  const coolY = 275;
  const coolW = 650;
  const coolH = 820;
  fillStrokeRect(ctx, coolX - 14, coolY - 14, coolW + 28, coolH + 28, dark ? "#1e293b" : "#475569", stroke, 5, 14);
  const bayW = (coolW - 36) / 3;
  const drinkCols = ["#ef4444", "#22c55e", "#38bdf8", "#f59e0b", "#a855f7", "#ec4899"];
  const rand = seededRand(seed + 103);

  for (let b = 0; b < 3; b++) {
    const bx = coolX + 9 + b * (bayW + 9);
    // Cooler glowing interior
    const cg = ctx.createLinearGradient(bx, coolY, bx, coolY + coolH);
    cg.addColorStop(0, dark ? "#0c4a6e" : "#e0f2fe");
    cg.addColorStop(1, dark ? "#082f49" : "#bae6fd");
    fillStrokeRect(ctx, bx, coolY + 12, bayW, coolH - 24, cg, stroke, 4, 8);

    // 5 shelves packed with drinks
    for (let s = 0; s < 5; s++) {
      const syShelf = coolY + 130 + s * 136;
      fillStrokeRect(ctx, bx + 6, syShelf, bayW - 12, 14, "#334155", stroke, 2);
      for (let d = 0; d < 6; d++) {
        const dx = bx + 14 + d * ((bayW - 32) / 6);
        const bh = 68 + Math.floor(rand() * 26);
        const col = drinkCols[(b * 5 + s + d) % drinkCols.length];
        fillStrokeRect(ctx, dx, syShelf - bh, 22, bh, col, stroke, 2.5, 6);
        // Cap & label highlight
        fillStrokeRect(ctx, dx + 5, syShelf - bh - 7, 12, 8, "#f8fafc", stroke, 2, 2);
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fillRect(dx + 4, syShelf - bh + 18, 14, 18);
      }
    }

    // Glass door sheen + handle
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(bx + 26, coolY + 40);
    ctx.lineTo(bx + 90, coolY + 145);
    ctx.stroke();
    fillStrokeRect(ctx, bx + bayW - 22, coolY + 330, 10, 120, "#cbd5e1", stroke, 3, 5);
  }

  // Snack Shelves (right side x = 755..1045, y = 480..FLOOR_Y - 70)
  const shX = 755;
  const shW = 290;
  const shBase = FLOOR_Y - 70;
  fillStrokeRect(ctx, shX, 470, shW, shBase - 470, dark ? "#1e293b" : "#f1f5f9", stroke, 5, 10, sketch);
  const snackCols = ["#f59e0b", "#ef4444", "#22c55e", "#ec4899", "#3b82f6"];
  for (let row = 0; row < 4; row++) {
    const ry = 590 + row * 160;
    fillStrokeRect(ctx, shX + 10, ry, shW - 20, 16, "#475569", stroke, 3);
    for (let c = 0; c < 4; c++) {
      const px = shX + 20 + c * 64;
      const col = snackCols[(row + c) % snackCols.length];
      fillStrokeRect(ctx, px, ry - 94, 52, 94, col, stroke, 3, 10);
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillRect(px + 10, ry - 66, 32, 26);
    }
  }

  // POS Checkout Counter (left side x = 0..330, y = FLOOR_Y - 220..FLOOR_Y - 40)
  const ctW = 328;
  const ctTop = FLOOR_Y - 225;
  const ctBot = FLOOR_Y - 40;
  fillStrokeRect(ctx, 0, ctTop + 26, ctW, ctBot - ctTop - 26, dark ? "#334155" : "#f8fafc", stroke, 5, 6);
  fillStrokeRect(ctx, 0, ctTop + 95, ctW - 14, 24, "#16a34a", stroke, 3);
  fillStrokeRect(ctx, 0, ctTop + 119, ctW - 14, 18, "#f97316", stroke, 3);
  fillStrokeRect(ctx, -10, ctTop, ctW + 22, 28, dark ? "#475569" : "#e2e8f0", stroke, 4, 8);
  // POS touchscreen monitor + bun steamer box
  fillStrokeRect(ctx, 68, ctTop - 102, 105, 82, "#0f172a", stroke, 4, 8);
  fillStrokeRect(ctx, 76, ctTop - 94, 89, 64, "#38bdf8", stroke, 2, 4);
  fillStrokeRect(ctx, 112, ctTop - 20, 18, 20, "#475569", stroke, 3);
  // Steamer box
  fillStrokeRect(ctx, 205, ctTop - 98, 92, 98, "rgba(254, 240, 138, 0.72)", stroke, 4, 8);
  fillStrokeRect(ctx, 205, ctTop - 98, 92, 22, "#ef4444", stroke, 3, 6);
  if (rim) {
    drawRimEdge(ctx, 4, ctTop, ctW + 8, ctTop, rim, 0.55, 3);
  }

  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 4. ALLEY
 * ============================================================================ */
function drawAlleyScene(ctx, theme) {
  const { pal, dark, sketch, stroke, rim, t, seed } = theme;
  const vpX = 540;
  const vpY = 760;

  // Distant sky opening at far alley end
  drawSkyBase(ctx, theme, {
    skyTop: dark ? "#070b14" : pal.skyTop,
    skyBot: dark ? "#182235" : pal.skyBot,
    horizonY: 1080,
    stars: dark,
    moon: dark,
    celestialX: 540,
    celestialY: 320,
    clouds: !dark,
  });

  // Distant buildings behind alley gap
  drawCitySkylineLayer(ctx, 360, 440, 360, 680, dark, stroke, seed + 19, t);

  // Narrowing Brick/Concrete Alley Walls
  const leftWallCol = dark ? "#1f2430" : "#7c5c4a";
  const rightWallCol = dark ? "#181d28" : "#6b4f40";
  drawWobblePoly(
    ctx,
    [
      [0, 0],
      [425, 340],
      [425, 1080],
      [0, FLOOR_Y - 40],
    ],
    leftWallCol,
    stroke,
    5,
    sketch ? 1.5 : 0
  );
  drawWobblePoly(
    ctx,
    [
      [CANVAS_W, 0],
      [655, 340],
      [655, 1080],
      [CANVAS_W, FLOOR_Y - 40],
    ],
    rightWallCol,
    stroke,
    5,
    sketch ? 1.5 : 0
  );

  // Subtle brick courses on left & right walls
  ctx.strokeStyle = dark ? "rgba(0,0,0,0.38)" : "rgba(28,25,23,0.22)";
  ctx.lineWidth = 2.5;
  for (let row = 0; row < 10; row++) {
    const tFrac = row / 10;
    const ly1 = 160 + tFrac * 1080;
    const ly2 = 420 + tFrac * 620;
    ctx.beginPath();
    ctx.moveTo(0, ly1);
    ctx.lineTo(425, ly2);
    ctx.moveTo(CANVAS_W, ly1);
    ctx.lineTo(655, ly2);
    ctx.stroke();
  }

  // AC condenser boxes mounted on walls
  fillStrokeRect(ctx, 210, 560, 95, 75, dark ? "#334155" : "#cbd5e1", stroke, 4, 6);
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(248, 598, 24, 0, Math.PI * 2);
  ctx.fill();
  fillStrokeRect(ctx, 765, 620, 88, 68, dark ? "#334155" : "#cbd5e1", stroke, 4, 6);

  // Wet asphalt alley floor
  const floorG = ctx.createLinearGradient(0, 1080, 0, CANVAS_H);
  floorG.addColorStop(0, dark ? "#0b101b" : "#334155");
  floorG.addColorStop(1, dark ? "#05070d" : "#1e293b");
  ctx.fillStyle = floorG;
  ctx.beginPath();
  ctx.moveTo(425, 1080);
  ctx.lineTo(655, 1080);
  ctx.lineTo(CANVAS_W, FLOOR_Y - 40);
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.lineTo(0, CANVAS_H);
  ctx.lineTo(0, FLOOR_Y - 40);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Thai Concrete Utility Pole + Tangled Wires (left side x = 110..146)
  fillStrokeRect(ctx, 110, 35, 34, FLOOR_Y - 30, dark ? "#475569" : "#94a3b8", stroke, 4);
  fillStrokeRect(ctx, 56, 155, 165, 16, "#64748b", stroke, 3, 4);
  fillStrokeRect(ctx, 64, 245, 145, 14, "#64748b", stroke, 3, 4);
  // Transformer drum
  fillStrokeRect(ctx, 144, 285, 58, 92, dark ? "#334155" : "#64748b", stroke, 4, 10);
  // Tangled overhead Thai cables arcing to right wall
  ctx.strokeStyle = dark ? "#020617" : "#1c1917";
  for (let w = 0; w < 9; w++) {
    ctx.lineWidth = w % 3 === 0 ? 5 : 3;
    const yStart = 158 + (w % 4) * 24;
    const yEnd = 195 + (w % 5) * 32;
    const sag = 85 + (w * 29) % 120;
    ctx.beginPath();
    ctx.moveTo(145, yStart);
    ctx.quadraticCurveTo(vpX + (w % 2 === 0 ? -40 : 40), Math.max(yStart, yEnd) + sag, 1020, yEnd);
    ctx.stroke();
  }

  // Neon Shop Sign on right wall (glowing magenta/cyan Thai sign)
  const nx = 845;
  const ny = 375;
  const nw = 135;
  const nh = 290;
  if (dark) {
    drawGlow(ctx, nx + nw / 2, ny + nh / 2, 20, 260, "rgba(232, 121, 249, 0.30)");
  }
  fillStrokeRect(ctx, nx, ny, nw, nh, "#0f0720", "#e879f9", 5, 14);
  fillStrokeRect(ctx, nx + 12, ny + 12, nw - 24, nh - 24, "transparent", "#38bdf8", 3, 10);
  ctx.fillStyle = "#f0abfc";
  ctx.font = "800 44px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("OPEN", nx + nw / 2, ny + 115);
  ctx.fillStyle = "#38bdf8";
  ctx.fillText("๒๔", nx + nw / 2, ny + 195);
  ctx.textAlign = "left";

  // Warm Streetlight + Cone (mounted on left pole arm)
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(144, 340);
  ctx.quadraticCurveTo(235, 290, 290, 315);
  ctx.stroke();
  fillStrokeRect(ctx, 265, 308, 62, 24, "#334155", stroke, 4, 8);
  drawGlow(ctx, 296, 336, 8, 95, "rgba(253, 224, 71, 0.55)");
  drawLightCone(
    ctx,
    296,
    334,
    24,
    340,
    FLOOR_Y + 95,
    255,
    dark ? "rgba(253, 224, 71, 0.25)" : "rgba(254, 240, 138, 0.22)"
  );

  // Reflective Puddle on wet alley center (low on floor, never blocks character)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(545, FLOOR_Y + 75, 245, 42, 0, 0, Math.PI * 2);
  const pudG = ctx.createLinearGradient(300, FLOOR_Y + 75, 790, FLOOR_Y + 75);
  pudG.addColorStop(0, "rgba(253, 224, 71, 0.34)");
  pudG.addColorStop(0.5, "rgba(56, 189, 248, 0.30)");
  pudG.addColorStop(1, "rgba(232, 121, 249, 0.38)");
  ctx.fillStyle = pudG;
  ctx.fill();
  ctx.strokeStyle = dark ? "rgba(186, 230, 253, 0.35)" : "rgba(255,255,255,0.45)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Trash Bins at far edges (x <= 185 on left, x >= 885 on right)
  fillStrokeRect(ctx, 48, FLOOR_Y - 175, 118, 165, dark ? "#14532d" : "#16a34a", stroke, 4, 10, sketch);
  fillStrokeRect(ctx, 40, FLOOR_Y - 192, 134, 22, dark ? "#166534" : "#22c55e", stroke, 4, 6);
  // Black trash bag beside bin
  ctx.fillStyle = "#18181b";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(205, FLOOR_Y - 38, 42, 46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  fillStrokeRect(ctx, 900, FLOOR_Y - 165, 120, 155, dark ? "#1e3a8a" : "#2563eb", stroke, 4, 10, sketch);
  fillStrokeRect(ctx, 892, FLOOR_Y - 182, 136, 22, dark ? "#1d4ed8" : "#3b82f6", stroke, 4, 6);

  if (rim) {
    drawRimEdge(ctx, 144, 40, 144, FLOOR_Y - 40, rim, 0.45, 3);
  }

  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 5. ROOFTOP
 * ============================================================================ */
function drawRooftopScene(ctx, theme) {
  const { dark, sketch, stroke, rim, t, seed } = theme;
  const duskOrNight = dark || theme.mood === "warm";

  drawSkyBase(ctx, theme, {
    skyTop: dark ? "#070b19" : "#1e1b4b",
    skyBot: dark ? "#1e1b4b" : "#f97316",
    horizonY: FLOOR_Y - 160,
    stars: true,
    moon: true,
    celestialX: 835,
    celestialY: 230,
    clouds: false,
  });

  // Dusk / night horizon glow
  const hGlow = ctx.createLinearGradient(0, 700, 0, FLOOR_Y - 140);
  hGlow.addColorStop(0, "rgba(0,0,0,0)");
  hGlow.addColorStop(1, dark ? "rgba(56, 189, 248, 0.14)" : "rgba(251, 146, 60, 0.38)");
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, 700, CANVAS_W, FLOOR_Y - 840);

  // Night / dusk city skyline behind parapet
  drawCitySkylineLayer(ctx, 0, 560, CANVAS_W, FLOOR_Y - 720, true, stroke, seed + 55, t);

  // Parapet wall + Safety Railing
  const paraTop = FLOOR_Y - 190;
  fillStrokeRect(ctx, 0, paraTop, CANVAS_W, 85, dark ? "#1e293b" : "#64748b", stroke, 4);
  fillStrokeRect(ctx, 0, paraTop - 16, CANVAS_W, 18, dark ? "#334155" : "#94a3b8", stroke, 4);
  // Metal railing bars above parapet
  fillStrokeRect(ctx, 0, paraTop - 96, CANVAS_W, 12, "#94a3b8", stroke, 3);
  fillStrokeRect(ctx, 0, paraTop - 56, CANVAS_W, 8, "#64748b", stroke, 2.5);
  for (let rx = 55; rx < CANVAS_W; rx += 130) {
    fillStrokeRect(ctx, rx, paraTop - 96, 10, 82, "#94a3b8", stroke, 3);
  }

  // Rooftop concrete floor
  const floorG = ctx.createLinearGradient(0, FLOOR_Y - 105, 0, CANVAS_H);
  floorG.addColorStop(0, dark ? "#1f2937" : "#94a3b8");
  floorG.addColorStop(1, dark ? "#090d16" : "#475569");
  ctx.fillStyle = floorG;
  ctx.fillRect(0, FLOOR_Y - 105, CANVAS_W, CANVAS_H - (FLOOR_Y - 105));
  ctx.strokeStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.16)";
  ctx.lineWidth = 3;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(540 + i * 165, FLOOR_Y - 105);
    ctx.lineTo(540 + i * 320, 1590);
    ctx.stroke();
  }

  // Elevated Water Tank (left side x = 35..265)
  const wtX = 48;
  const wtW = 190;
  // Steel support frame
  fillStrokeRect(ctx, wtX + 18, FLOOR_Y - 340, 16, 265, "#475569", stroke, 4);
  fillStrokeRect(ctx, wtX + wtW - 34, FLOOR_Y - 340, 16, 265, "#475569", stroke, 4);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(wtX + 26, FLOOR_Y - 300);
  ctx.lineTo(wtX + wtW - 26, FLOOR_Y - 140);
  ctx.moveTo(wtX + wtW - 26, FLOOR_Y - 300);
  ctx.lineTo(wtX + 26, FLOOR_Y - 140);
  ctx.stroke();
  // Ribbed cylindrical tank
  fillStrokeRect(ctx, wtX, FLOOR_Y - 565, wtW, 230, duskOrNight ? "#0369a1" : "#0284c7", stroke, 5, 28, sketch);
  for (const ry of [FLOOR_Y - 510, FLOOR_Y - 455, FLOOR_Y - 400]) {
    ctx.strokeStyle = dark ? "#082f49" : "#075985";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wtX + 6, ry);
    ctx.lineTo(wtX + wtW - 6, ry);
    ctx.stroke();
  }
  fillStrokeRect(ctx, wtX + 55, FLOOR_Y - 585, 80, 24, "#0ea5e9", stroke, 4, 6);

  // Stacked AC Condenser Units (right side x = 790..1030)
  for (const ay of [FLOOR_Y - 210, FLOOR_Y - 345]) {
    fillStrokeRect(ctx, 800, ay, 220, 128, dark ? "#334155" : "#e2e8f0", stroke, 4, 10, sketch);
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(868, ay + 64, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Fan blades
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 4;
    for (let a = 0; a < 3; a++) {
      const ang = t * 4 + (a * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(868, ay + 64);
      ctx.lineTo(868 + Math.cos(ang) * 34, ay + 64 + Math.sin(ang) * 34);
      ctx.stroke();
    }
    fillStrokeRect(ctx, 932, ay + 24, 68, 76, dark ? "#1e293b" : "#cbd5e1", stroke, 3, 6);
  }

  // Clothesline high overhead (y = 335..410, well above characters)
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(150, 345);
  ctx.quadraticCurveTo(540, 415, 940, 350);
  ctx.stroke();
  const laundry = [
    [290, 372, 68, 92, "#f8fafc"],
    [430, 385, 62, 86, "#38bdf8"],
    [650, 382, 74, 96, "#fca5a5"],
  ];
  for (const [lx, ly, lw, lh, col] of laundry) {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(Math.sin(t * 1.8 + lx) * 0.06);
    fillStrokeRect(ctx, -lw / 2, 0, lw, lh, col, stroke, 3.5, 8);
    fillStrokeRect(ctx, -lw / 2 - 14, 4, 18, 34, col, stroke, 3, 4);
    fillStrokeRect(ctx, lw / 2 - 4, 4, 18, 34, col, stroke, 3, 4);
    ctx.restore();
  }

  if (rim) {
    drawRimEdge(ctx, 0, paraTop - 96, CANVAS_W, paraTop - 96, rim, 0.5, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 6. PARK
 * ============================================================================ */
function drawParkScene(ctx, theme) {
  const { pal, dark, sketch, stroke, rim, t } = theme;
  drawSkyBase(ctx, theme, {
    skyTop: pal.skyTop,
    skyBot: pal.skyBot,
    horizonY: FLOOR_Y - 120,
    stars: dark,
    moon: dark,
    sun: !dark,
    celestialX: 820,
    celestialY: 250,
    clouds: !dark,
  });

  // Distant tree-line hills
  ctx.fillStyle = dark ? "#0c2017" : "#15803d";
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y - 100);
  ctx.quadraticCurveTo(260, FLOOR_Y - 260, 560, FLOOR_Y - 150);
  ctx.quadraticCurveTo(840, FLOOR_Y - 270, CANVAS_W, FLOOR_Y - 130);
  ctx.lineTo(CANVAS_W, FLOOR_Y);
  ctx.lineTo(0, FLOOR_Y);
  ctx.closePath();
  ctx.fill();

  // Grassy park ground
  const gGrad = ctx.createLinearGradient(0, FLOOR_Y - 120, 0, CANVAS_H);
  gGrad.addColorStop(0, dark ? "#0e291c" : "#4ade80");
  gGrad.addColorStop(1, dark ? "#05110b" : "#15803d");
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, FLOOR_Y - 120, CANVAS_W, CANVAS_H - (FLOOR_Y - 120));

  // Pond edge on right-midground (x = 670..1080, y = FLOOR_Y - 170..FLOOR_Y - 30)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(915, FLOOR_Y - 95, 245, 76, -0.05, 0, Math.PI * 2);
  const pondG = ctx.createLinearGradient(700, FLOOR_Y - 170, 1080, FLOOR_Y - 20);
  pondG.addColorStop(0, dark ? "#0c4a6e" : "#38bdf8");
  pondG.addColorStop(1, dark ? "#082f49" : "#0284c7");
  ctx.fillStyle = pondG;
  ctx.fill();
  ctx.strokeStyle = dark ? "#334155" : "#94a3b8";
  ctx.lineWidth = 10;
  ctx.stroke();
  // Pond ripples & lily pads
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(880, FLOOR_Y - 92, 54 + Math.sin(t * 2) * 5, 14, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = dark ? "#14532d" : "#22c55e";
  ctx.beginPath();
  ctx.ellipse(970, FLOOR_Y - 108, 22, 10, 0.2, 0.3, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Paved Winding Path sweeping cleanly through center standing zone (x = 340..740)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(475, FLOOR_Y - 120);
  ctx.quadraticCurveTo(430, FLOOR_Y - 40, 245, CANVAS_H);
  ctx.lineTo(845, CANVAS_H);
  ctx.quadraticCurveTo(640, FLOOR_Y - 40, 590, FLOOR_Y - 120);
  ctx.closePath();
  const pathG = ctx.createLinearGradient(0, FLOOR_Y - 120, 0, CANVAS_H);
  pathG.addColorStop(0, dark ? "#334155" : "#e2e8f0");
  pathG.addColorStop(1, dark ? "#1e293b" : "#94a3b8");
  ctx.fillStyle = pathG;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.stroke();
  // Subtle flagstone seams
  ctx.strokeStyle = dark ? "rgba(0,0,0,0.35)" : "rgba(100,116,139,0.45)";
  ctx.lineWidth = 2.5;
  for (const py of [FLOOR_Y - 60, FLOOR_Y + 15, FLOOR_Y + 110, FLOOR_Y + 215]) {
    ctx.beginPath();
    ctx.moveTo(355, py);
    ctx.lineTo(725, py);
    ctx.stroke();
  }
  ctx.restore();

  // Lush Park Trees framing left and right
  for (const [tx, ty, ts] of [
    [95, FLOOR_Y - 120, 1.22],
    [975, FLOOR_Y - 150, 1.15],
  ]) {
    fillStrokeRect(ctx, tx - 22 * ts, ty - 280 * ts, 44 * ts, 280 * ts, dark ? "#291d16" : "#78350f", stroke, 5);
    ctx.fillStyle = dark ? "#064e3b" : "#16a34a";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(tx, ty - 340 * ts, 118 * ts, 0, Math.PI * 2);
    ctx.arc(tx - 65 * ts, ty - 285 * ts, 82 * ts, 0, Math.PI * 2);
    ctx.arc(tx + 65 * ts, ty - 285 * ts, 82 * ts, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Flowering Bushes
  for (const [bx, by, bs] of [
    [55, FLOOR_Y - 55, 1.0],
    [1015, FLOOR_Y - 45, 0.95],
  ]) {
    ctx.fillStyle = dark ? "#065f46" : "#22c55e";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(bx, by, 58 * bs, 0, Math.PI * 2);
    ctx.arc(bx + 54 * bs, by + 12 * bs, 44 * bs, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Vintage Lamp Post with Warm Glow (left side at x = 235)
  const lpX = 235;
  const lpBase = FLOOR_Y - 90;
  fillStrokeRect(ctx, lpX - 18, lpBase - 26, 36, 26, "#1e293b", stroke, 4, 6);
  fillStrokeRect(ctx, lpX - 9, lpBase - 505, 18, 480, "#1e293b", stroke, 4);
  // Lantern head
  drawGlow(ctx, lpX, lpBase - 535, 18, 220, dark ? "rgba(253, 224, 71, 0.45)" : "rgba(254, 240, 138, 0.35)");
  drawLightCone(ctx, lpX, lpBase - 505, 22, lpX + 20, FLOOR_Y + 40, 210, dark ? "rgba(253, 224, 71, 0.24)" : "rgba(254, 240, 138, 0.14)");
  fillStrokeRect(ctx, lpX - 28, lpBase - 570, 56, 62, "#fef08a", stroke, 4, 10);
  drawWobblePoly(
    ctx,
    [
      [lpX - 38, lpBase - 570],
      [lpX, lpBase - 605],
      [lpX + 38, lpBase - 570],
    ],
    "#0f172a",
    stroke,
    4,
    0
  );

  // Curved Wooden Park Bench (left side x = 55..315, clear of x = 340)
  const bnX = 62;
  const bnW = 248;
  const bnY = FLOOR_Y - 35;
  // Wrought-iron legs
  fillStrokeRect(ctx, bnX + 18, bnY - 72, 14, 72, "#1e293b", stroke, 3);
  fillStrokeRect(ctx, bnX + bnW - 32, bnY - 72, 14, 72, "#1e293b", stroke, 3);
  // Curved backrest slats
  for (const sy of [bnY - 155, bnY - 125, bnY - 96]) {
    ctx.save();
    ctx.fillStyle = dark ? "#78350f" : "#b45309";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bnX, sy);
    ctx.quadraticCurveTo(bnX + bnW / 2, sy - 14, bnX + bnW, sy + 6);
    ctx.lineTo(bnX + bnW, sy + 24);
    ctx.quadraticCurveTo(bnX + bnW / 2, sy + 4, bnX, sy + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Seat plank
  fillStrokeRect(ctx, bnX - 6, bnY - 74, bnW + 12, 22, dark ? "#92400e" : "#d97706", stroke, 4, 8, sketch);

  if (rim) {
    drawRimEdge(ctx, lpX + 9, lpBase - 500, lpX + 9, lpBase - 26, rim, 0.5, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 7. BEACH
 * ============================================================================ */
function drawBeachScene(ctx, theme) {
  const { pal, dark, sketch, stroke, rim, t } = theme;
  const oceanTop = 870;
  const shoreY = FLOOR_Y - 125;

  drawSkyBase(ctx, theme, {
    skyTop: pal.skyTop,
    skyBot: pal.skyBot,
    horizonY: oceanTop,
    stars: dark,
    moon: dark,
    sun: !dark,
    celestialX: 830,
    celestialY: 255,
    clouds: true,
  });

  // Ocean band
  const oGrad = ctx.createLinearGradient(0, oceanTop, 0, shoreY);
  oGrad.addColorStop(0, dark ? "#082f49" : "#0284c7");
  oGrad.addColorStop(1, dark ? "#0e7490" : "#38bdf8");
  ctx.fillStyle = oGrad;
  ctx.fillRect(0, oceanTop, CANVAS_W, shoreY - oceanTop + 30);

  // Rolling waves & animated white surf foam
  for (let w = 0; w < 3; w++) {
    const wy = oceanTop + 65 + w * 95;
    ctx.strokeStyle = w === 2 ? "rgba(255,255,255,0.88)" : "rgba(224,242,254,0.55)";
    ctx.lineWidth = w === 2 ? 12 : 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let wx = 0; wx <= CANVAS_W; wx += 90) {
      const waveY = wy + Math.sin(t * 2.2 + wx * 0.015 + w) * 7;
      if (wx === 0) ctx.moveTo(wx, waveY);
      else ctx.quadraticCurveTo(wx - 45, waveY - 14, wx, waveY);
    }
    ctx.stroke();
  }

  // Golden / Moonlit Sandy Beach
  const sGrad = ctx.createLinearGradient(0, shoreY, 0, CANVAS_H);
  sGrad.addColorStop(0, dark ? "#4b4436" : "#fde68a");
  sGrad.addColorStop(0.55, dark ? "#2e2920" : "#fcd34d");
  sGrad.addColorStop(1, dark ? "#14120e" : "#d97706");
  ctx.fillStyle = sGrad;
  ctx.beginPath();
  ctx.moveTo(0, shoreY + 12);
  ctx.quadraticCurveTo(540, shoreY - 28, CANVAS_W, shoreY + 18);
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.lineTo(0, CANVAS_H);
  ctx.closePath();
  ctx.fill();

  // White surf edge along wet sand
  ctx.strokeStyle = "rgba(255,255,255,0.78)";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, shoreY + 12 + Math.sin(t * 1.8) * 5);
  ctx.quadraticCurveTo(540, shoreY - 28 + Math.cos(t * 1.8) * 5, CANVAS_W, shoreY + 18);
  ctx.stroke();

  // Leaning Coconut Palm Trees (left and right margins)
  const drawPalm = (baseX, baseY, tipX, tipY, flip) => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.fillStyle = dark ? "#451a03" : "#92400e";
    ctx.lineWidth = 5;
    const ctrlX = baseX + (tipX - baseX) * 0.35 + flip * 65;
    const ctrlY = (baseY + tipY) * 0.52;
    ctx.beginPath();
    ctx.moveTo(baseX - 24, baseY);
    ctx.quadraticCurveTo(ctrlX - 16, ctrlY, tipX - 10, tipY);
    ctx.lineTo(tipX + 10, tipY);
    ctx.quadraticCurveTo(ctrlX + 16, ctrlY, baseX + 24, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Coconuts
    ctx.fillStyle = "#451a03";
    for (const [cx, cy] of [
      [tipX - 12, tipY + 14],
      [tipX + 12, tipY + 12],
      [tipX, tipY + 24],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Fanned Palm Fronds
    const angles = [-2.4, -1.7, -0.9, -0.25, 0.35, 0.95];
    for (const ang of angles) {
      const sway = Math.sin(t * 1.5 + ang) * 0.04;
      ctx.save();
      ctx.translate(tipX, tipY);
      ctx.rotate(ang + sway);
      ctx.fillStyle = dark ? "#065f46" : "#16a34a";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(95, -48, 210, 12);
      ctx.quadraticCurveTo(105, 18, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };
  drawPalm(55, FLOOR_Y - 25, 175, 290, 1);
  drawPalm(1035, FLOOR_Y - 40, 915, 340, -1);

  // Striped Beach Umbrella + Lounge Chair (left side x = 60..325)
  const umbX = 195;
  const umbBase = FLOOR_Y - 10;
  fillStrokeRect(ctx, umbX - 6, umbBase - 340, 12, 340, "#e2e8f0", stroke, 3.5);
  // Umbrella canopy
  ctx.save();
  ctx.translate(umbX, umbBase - 345);
  ctx.rotate(-0.12);
  const segCols = ["#ef4444", "#ffffff", "#ef4444", "#ffffff", "#ef4444"];
  for (let i = 0; i < 5; i++) {
    const x1 = -135 + i * 54;
    const x2 = x1 + 54;
    ctx.fillStyle = dark && segCols[i] === "#ffffff" ? "#cbd5e1" : segCols[i];
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -68);
    ctx.quadraticCurveTo((x1 + x2) / 2, -25, x2, 18);
    ctx.lineTo(x1, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  // Lounge chair underneath
  fillStrokeRect(ctx, 78, FLOOR_Y - 72, 185, 22, "#fef3c7", stroke, 4, 8, sketch);
  fillStrokeRect(ctx, 72, FLOOR_Y - 122, 68, 56, "#38bdf8", stroke, 4, 8);
  fillStrokeRect(ctx, 96, FLOOR_Y - 50, 14, 48, "#78350f", stroke, 3);
  fillStrokeRect(ctx, 232, FLOOR_Y - 50, 14, 48, "#78350f", stroke, 3);

  // Surfboard + Beach Sign (right side x = 785..1015)
  ctx.save();
  ctx.translate(845, FLOOR_Y - 15);
  ctx.rotate(0.14);
  ctx.fillStyle = "#f97316";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, -145, 42, 155, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Racing stripe on surfboard
  fillStrokeRect(ctx, -10, -290, 20, 290, "#fef08a", stroke, 2.5, 4);
  ctx.restore();

  // Wooden beach sign
  fillStrokeRect(ctx, 955, FLOOR_Y - 220, 16, 210, "#78350f", stroke, 4);
  fillStrokeRect(ctx, 885, FLOOR_Y - 205, 130, 44, "#fde68a", stroke, 4, 6);
  ctx.fillStyle = "#78350f";
  ctx.font = "700 24px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("BEACH", 950, FLOOR_Y - 175);
  ctx.textAlign = "left";

  if (rim) {
    drawRimEdge(ctx, 78, FLOOR_Y - 72, 263, FLOOR_Y - 72, rim, 0.45, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 8. ISAAN RICE FIELD
 * ============================================================================ */
function drawIsaanRiceFieldScene(ctx, theme) {
  const { pal, dark, sketch, stroke, rim, t } = theme;
  const horizonY = 855;

  drawSkyBase(ctx, theme, {
    skyTop: dark ? "#090f20" : pal.skyTop,
    skyBot: dark ? "#1e293b" : pal.skyBot,
    horizonY,
    stars: dark,
    moon: dark,
    sun: !dark,
    celestialX: 810,
    celestialY: 260,
    clouds: true,
  });

  // Distant Phu Phan hills
  ctx.fillStyle = dark ? "#0f1f18" : "#4d7c0f";
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.quadraticCurveTo(220, horizonY - 135, 510, horizonY - 40);
  ctx.quadraticCurveTo(810, horizonY - 155, CANVAS_W, horizonY - 45);
  ctx.lineTo(CANVAS_W, horizonY + 40);
  ctx.lineTo(0, horizonY + 40);
  ctx.closePath();
  ctx.fill();

  // Iconic Toddy Palms (ต้นตาล) on distant horizon
  for (const [px, py, ph] of [
    [135, horizonY - 25, 290],
    [235, horizonY - 15, 235],
    [825, horizonY - 30, 310],
    [930, horizonY - 18, 245],
  ]) {
    fillStrokeRect(ctx, px - 7, py - ph, 14, ph, dark ? "#1c1917" : "#451a03", stroke, 3);
    ctx.fillStyle = dark ? "#064e3b" : "#15803d";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    for (let a = 0; a < 7; a++) {
      const ang = -Math.PI + (a * Math.PI) / 6;
      ctx.beginPath();
      ctx.ellipse(
        px + Math.cos(ang) * 32,
        py - ph + Math.sin(ang) * 18,
        34,
        11,
        ang,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
    }
  }

  // Flooded Paddy Reflection Ground
  const pGrad = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  pGrad.addColorStop(0, dark ? "#162d3d" : "#7dd3fc");
  pGrad.addColorStop(0.55, dark ? "#0f2419" : "#4d7c0f");
  pGrad.addColorStop(1, dark ? "#09120c" : "#365314");
  ctx.fillStyle = pGrad;
  ctx.fillRect(0, horizonY, CANVAS_W, CANVAS_H - horizonY);

  // Subtle sky reflection shimmer in paddy water
  ctx.fillStyle = dark ? "rgba(186, 230, 253, 0.14)" : "rgba(254, 249, 195, 0.35)";
  for (const [rx, ry, rw] of [
    [390, 965, 190],
    [520, 1070, 210],
    [350, 1175, 165],
  ]) {
    ctx.fillRect(rx + Math.sin(t * 1.4 + ry) * 8, ry, rw, 8);
  }

  // Winding Earthen Bunds (คันนา) + clear center dry standing path around x = 340..740, y = FLOOR_Y
  const bundColor = dark ? "#292018" : "#854d0e";
  const bundTopCol = dark ? "#1b2e19" : "#65a30d";
  const drawBund = (pts, width) => {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width + 8;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();

    ctx.strokeStyle = bundColor;
    ctx.lineWidth = width;
    ctx.stroke();

    ctx.strokeStyle = bundTopCol;
    ctx.lineWidth = width * 0.45;
    ctx.stroke();
    ctx.restore();
  };
  drawBund([[0, 1020], [340, 1005], [710, 1030], [CANVAS_W, 995]], 24);
  drawBund([[0, 1295], [320, 1320], [740, 1325], [CANVAS_W, 1285]], 46);
  drawBund([[295, 1005], [240, 1315]], 26);
  drawBund([[745, 1028], [805, 1315]], 26);

  // Rice Clumps (kept on left/right paddies and mid-background so center standing lane is clear)
  const riceSpots = [
    [95, 1110], [165, 1135], [220, 1080], [115, 1215], [195, 1230],
    [420, 960], [510, 955], [610, 965],
    [835, 1095], [915, 1125], [985, 1085], [875, 1210], [970, 1225],
  ];
  for (const [rx, ry] of riceSpots) {
    ctx.strokeStyle = dark ? "#15803d" : "#4d7c0f";
    ctx.lineWidth = 4;
    for (let b = -3; b <= 3; b++) {
      const sway = Math.sin(t * 2 + rx + b) * 4;
      ctx.beginPath();
      ctx.moveTo(rx + b * 6, ry);
      ctx.quadraticCurveTo(rx + b * 10, ry - 36, rx + b * 14 + sway, ry - 64);
      ctx.stroke();
    }
  }

  // Bamboo/Thatch Field Hut (เถียงนา) with Hanging Lantern (left midground x = 35..315)
  const hx = 48;
  const hy = 1140;
  const hw = 250;
  // Stilts
  for (const sx of [hx + 22, hx + hw - 36]) {
    fillStrokeRect(ctx, sx, hy - 145, 16, 155, "#451a03", stroke, 4);
  }
  // Raised bamboo platform
  fillStrokeRect(ctx, hx - 8, hy - 145, hw + 16, 22, "#92400e", stroke, 4, 4);
  // Roof posts
  fillStrokeRect(ctx, hx + 22, hy - 320, 14, 175, "#78350f", stroke, 3);
  fillStrokeRect(ctx, hx + hw - 36, hy - 320, 14, 175, "#78350f", stroke, 3);
  // Steep thatch roof
  drawWobblePoly(
    ctx,
    [
      [hx - 35, hy - 310],
      [hx + hw / 2, hy - 445],
      [hx + hw + 35, hy - 310],
    ],
    dark ? "#422006" : "#a16207",
    stroke,
    5,
    sketch ? 2.2 : 0
  );
  // Hanging Lantern glowing warm amber
  const lanX = hx + hw - 42;
  const lanY = hy - 265;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(lanX, hy - 310);
  ctx.lineTo(lanX, lanY);
  ctx.stroke();
  drawGlow(ctx, lanX, lanY + 18, 10, 155, "rgba(251, 191, 36, 0.55)");
  fillStrokeRect(ctx, lanX - 14, lanY, 28, 34, "#fde047", stroke, 3, 8);

  // Scarecrow (หุ่นไล่กา) on right-midground paddy
  const scX = 875;
  const scY = 1165;
  fillStrokeRect(ctx, scX - 6, scY - 210, 12, 210, "#78350f", stroke, 3);
  fillStrokeRect(ctx, scX - 75, scY - 155, 150, 10, "#78350f", stroke, 3);
  // Shirt & straw hat
  fillStrokeRect(ctx, scX - 36, scY - 165, 72, 85, dark ? "#7f1d1d" : "#dc2626", stroke, 4, 6);
  ctx.fillStyle = "#fde68a";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(scX, scY - 190, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawWobblePoly(
    ctx,
    [
      [scX - 48, scY - 198],
      [scX, scY - 235],
      [scX + 48, scY - 198],
    ],
    "#ca8a04",
    stroke,
    4,
    1.2
  );

  if (rim) {
    drawRimEdge(ctx, hx - 30, hy - 310, hx + hw / 2, hy - 445, rim, 0.45, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 9. ISAAN ROAD
 * ============================================================================ */
function drawIsaanRoadScene(ctx, theme) {
  const { pal, dark, sketch, stroke, rim, t } = theme;
  const horizonY = 850;
  const vpX = 540;

  drawSkyBase(ctx, theme, {
    skyTop: dark ? "#090f20" : pal.skyTop,
    skyBot: dark ? "#1e293b" : pal.skyBot,
    horizonY,
    stars: dark,
    moon: dark,
    sun: !dark,
    celestialX: 245,
    celestialY: 255,
    clouds: true,
  });

  // Distant Isaan treeline along horizon
  ctx.fillStyle = dark ? "#0c1f16" : "#3f6212";
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  for (let x = 0; x <= CANVAS_W; x += 65) {
    ctx.lineTo(x, horizonY - 28 - Math.abs(Math.sin(x * 0.04)) * 45);
  }
  ctx.lineTo(CANVAS_W, horizonY + 25);
  ctx.lineTo(0, horizonY + 25);
  ctx.closePath();
  ctx.fill();

  // Red-clay Isaan laterite shoulders (ดินลูกรัง)
  const dirtG = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  dirtG.addColorStop(0, dark ? "#2a1b14" : "#b45309");
  dirtG.addColorStop(1, dark ? "#120c09" : "#78350f");
  ctx.fillStyle = dirtG;
  ctx.fillRect(0, horizonY, CANVAS_W, CANVAS_H - horizonY);

  // 2-Lane Asphalt Road Receding to Horizon
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(vpX - 48, horizonY);
  ctx.lineTo(vpX + 48, horizonY);
  ctx.lineTo(955, CANVAS_H);
  ctx.lineTo(125, CANVAS_H);
  ctx.closePath();
  const roadG = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  roadG.addColorStop(0, dark ? "#1e293b" : "#475569");
  roadG.addColorStop(1, dark ? "#090d16" : "#1e293b");
  ctx.fillStyle = roadG;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.stroke();

  // White shoulder stripes
  ctx.strokeStyle = dark ? "rgba(226, 232, 240, 0.55)" : "#f8fafc";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(vpX - 42, horizonY);
  ctx.lineTo(165, CANVAS_H);
  ctx.moveTo(vpX + 42, horizonY);
  ctx.lineTo(915, CANVAS_H);
  ctx.stroke();

  // Dashed yellow center line receding in perspective
  ctx.strokeStyle = "#facc15";
  for (let i = 0; i < 8; i++) {
    const f1 = Math.pow(i / 8, 1.6);
    const f2 = Math.pow((i + 0.55) / 8, 1.6);
    const y1 = horizonY + f1 * (1620 - horizonY);
    const y2 = horizonY + f2 * (1620 - horizonY);
    ctx.lineWidth = 3 + f1 * 9;
    ctx.beginPath();
    ctx.moveTo(vpX, y1);
    ctx.lineTo(vpX, y2);
    ctx.stroke();
  }
  ctx.restore();

  // Roadside Wooden Sala (ศาลาพักริมทาง) on right midground (x = 765..1045)
  const saX = 780;
  const saY = 1140;
  const saW = 245;
  fillStrokeRect(ctx, saX + 20, saY - 190, 16, 190, "#78350f", stroke, 4);
  fillStrokeRect(ctx, saX + saW - 36, saY - 190, 16, 190, "#78350f", stroke, 4);
  fillStrokeRect(ctx, saX + 12, saY - 68, saW - 24, 20, "#b45309", stroke, 4, 4);
  drawWobblePoly(
    ctx,
    [
      [saX - 24, saY - 185],
      [saX + saW / 2, saY - 305],
      [saX + saW + 24, saY - 185],
    ],
    dark ? "#450a0a" : "#b91c1c",
    stroke,
    5,
    sketch ? 1.5 : 0
  );

  // Single-Arm Streetlights + Warm Sodium Light Cones along road
  const lamps = [
    [135, FLOOR_Y - 10, 495, 1],
    [325, 1020, 290, 1],
  ];
  for (const [lx, ly, lh, dir] of lamps) {
    fillStrokeRect(ctx, lx - 8, ly - lh, 16, lh, "#64748b", stroke, 3.5);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(lx, ly - lh + 10);
    ctx.quadraticCurveTo(lx + dir * 55, ly - lh - 22, lx + dir * 105, ly - lh + 6);
    ctx.stroke();
    const headX = lx + dir * 105;
    const headY = ly - lh + 8;
    fillStrokeRect(ctx, headX - 20, headY - 8, 40, 18, "#334155", stroke, 3, 6);
    drawGlow(ctx, headX, headY + 12, 8, 80, "rgba(251, 191, 36, 0.55)");
    drawLightCone(
      ctx,
      headX,
      headY + 10,
      18,
      headX + dir * 25,
      ly + 25,
      lh * 0.42,
      dark ? "rgba(251, 191, 36, 0.25)" : "rgba(254, 240, 138, 0.16)"
    );
  }

  // Thai KM Stone (หลักกิโลเมตร) on left shoulder (x = 155..245)
  const kmX = 155;
  const kmY = FLOOR_Y - 8;
  fillStrokeRect(ctx, kmX, kmY - 135, 86, 135, "#f8fafc", stroke, 4, 14, sketch);
  fillStrokeRect(ctx, kmX, kmY - 135, 86, 42, "#0f172a", stroke, 4, 10);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("22", kmX + 43, kmY - 107);
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 20px Kanit, sans-serif";
  ctx.fillText("ขอนแก่น", kmX + 43, kmY - 58);
  ctx.fillText("18", kmX + 43, kmY - 28);
  ctx.textAlign = "left";

  // Yellow Curve Warning Sign (right shoulder x = 855)
  const sgX = 875;
  const sgY = FLOOR_Y - 18;
  fillStrokeRect(ctx, sgX - 6, sgY - 265, 12, 265, "#94a3b8", stroke, 3.5);
  ctx.save();
  ctx.translate(sgX, sgY - 275);
  ctx.rotate(Math.PI / 4);
  fillStrokeRect(ctx, -46, -46, 92, 92, "#facc15", stroke, 5, 8);
  ctx.restore();
  // Curve arrow inside diamond
  ctx.strokeStyle = "#090d16";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(sgX - 10, sgY - 245);
  ctx.quadraticCurveTo(sgX - 12, sgY - 282, sgX + 14, sgY - 295);
  ctx.stroke();
  ctx.fillStyle = "#090d16";
  ctx.beginPath();
  ctx.moveTo(sgX + 26, sgY - 302);
  ctx.lineTo(sgX + 2, sgY - 304);
  ctx.lineTo(sgX + 16, sgY - 282);
  ctx.closePath();
  ctx.fill();

  if (rim) {
    drawRimEdge(ctx, kmX + 4, kmY - 135, kmX + 82, kmY - 135, rim, 0.45, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 10. HAUNTED HOUSE ISAAN
 * ============================================================================ */
function drawHauntedHouseIsaanScene(ctx, theme) {
  const { dark, sketch, stroke, rim, t } = theme;
  const night = true; // Haunted Isaan scene always favors twilight/eerie contrast
  const horizonY = 890;

  drawSkyBase(ctx, theme, {
    skyTop: dark ? "#060810" : "#111827",
    skyBot: dark ? "#14202b" : "#334155",
    horizonY,
    stars: true,
    moon: true,
    celestialX: 825,
    celestialY: 235,
    clouds: true,
  });

  // Ground clearing
  const gGrad = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  gGrad.addColorStop(0, "#0b1912");
  gGrad.addColorStop(1, "#050a08");
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, horizonY, CANVAS_W, CANVAS_H - horizonY);

  // Banana Grove (left edge x = 0..235)
  for (const [bx, by, bs] of [
    [55, FLOOR_Y - 155, 1.05],
    [155, FLOOR_Y - 185, 0.92],
  ]) {
    fillStrokeRect(ctx, bx - 14 * bs, by - 250 * bs, 28 * bs, 250 * bs, "#1a2e1a", stroke, 4);
    for (const [ang, len] of [
      [-2.3, 135],
      [-1.5, 145],
      [-0.6, 140],
      [0.2, 130],
    ]) {
      ctx.save();
      ctx.translate(bx, by - 240 * bs);
      ctx.rotate(ang + Math.sin(t * 1.1 + bx) * 0.03);
      ctx.fillStyle = "#143822";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(len * 0.55, 0, len * 0.58, 28 * bs, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Bamboo Clumps (right edge x = 835..1080)
  for (let i = 0; i < 6; i++) {
    const bx = 855 + i * 38;
    const sway = Math.sin(t * 1.2 + i) * 10;
    ctx.strokeStyle = "#1e3a23";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(bx, FLOOR_Y - 110);
    ctx.quadraticCurveTo(bx + 25, 620, bx + 65 + sway, 240 + (i % 3) * 55);
    ctx.stroke();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Weathered Wooden Stilt House (บ้านไม้ใต้ถุนสูง) set in background (y = 390..1150)
  const hx = 250;
  const hw = 580;
  const deckY = 965;
  const stiltBot = 1150;
  // Wooden stilts & cross-bracing (ใต้ถุน)
  for (const sx of [hx + 30, hx + 185, hx + 395, hx + hw - 48]) {
    fillStrokeRect(ctx, sx, deckY, 24, stiltBot - deckY, "#1c1410", stroke, 4);
  }
  ctx.strokeStyle = "#29201b";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(hx + 42, deckY + 25);
  ctx.lineTo(hx + 195, stiltBot - 20);
  ctx.moveTo(hx + 405, deckY + 25);
  ctx.lineTo(hx + hw - 36, stiltBot - 20);
  ctx.stroke();

  // Main timber house body
  fillStrokeRect(ctx, hx + 15, deckY - 275, hw - 30, 275, "#2b211a", stroke, 5, 4, sketch);
  // Plank grooves
  ctx.strokeStyle = "rgba(7, 10, 18, 0.65)";
  ctx.lineWidth = 3;
  for (let py = deckY - 240; py < deckY; py += 36) {
    ctx.beginPath();
    ctx.moveTo(hx + 18, py);
    ctx.lineTo(hx + hw - 18, py);
    ctx.stroke();
  }
  // Steep sagging Thai gable roof
  drawWobblePoly(
    ctx,
    [
      [hx - 55, deckY - 265],
      [540, deckY - 495],
      [hx + hw + 55, deckY - 265],
    ],
    "#181210",
    stroke,
    6,
    2.4
  );

  // Shuttered windows (right window eerie amber crack glow)
  fillStrokeRect(ctx, hx + 95, deckY - 205, 92, 118, "#0f0d0c", stroke, 4);
  fillStrokeRect(ctx, hx + 90, deckY - 205, 44, 118, "#3a2a20", stroke, 3);
  // Eerie lit window on right
  drawGlow(ctx, hx + 425, deckY - 145, 10, 150, "rgba(251, 191, 36, 0.34)");
  fillStrokeRect(ctx, hx + 380, deckY - 205, 92, 118, "rgba(251, 191, 36, 0.72)", stroke, 4);
  // Crooked half-shut shutter
  ctx.save();
  ctx.translate(hx + 380, deckY - 205);
  ctx.rotate(0.08);
  fillStrokeRect(ctx, -38, 0, 40, 118, "#3a2a20", stroke, 3);
  ctx.restore();

  // Crooked Wooden Ladder leaning to porch (left-center x = 285..355, y = 965..1170)
  ctx.save();
  ctx.strokeStyle = "#3f2b20";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(315, deckY - 5);
  ctx.lineTo(275, stiltBot + 20);
  ctx.moveTo(368, deckY + 4);
  ctx.lineTo(334, stiltBot + 24);
  ctx.stroke();
  ctx.lineWidth = 6;
  for (let r = 0; r < 5; r++) {
    const f = (r + 1) / 6;
    const rx1 = 315 + (275 - 315) * f;
    const ry1 = deckY - 5 + (stiltBot + 20 - (deckY - 5)) * f;
    const rx2 = 368 + (334 - 368) * f;
    const ry2 = deckY + 4 + (stiltBot + 24 - (deckY + 4)) * f;
    ctx.beginPath();
    ctx.moveTo(rx1, ry1);
    ctx.lineTo(rx2, ry2 + (r % 2 === 0 ? 4 : -3));
    ctx.stroke();
  }
  ctx.restore();

  // Spirit Shrine (ศาลเพียงตา) on left foreground edge (x = 75..215, y = FLOOR_Y - 260..FLOOR_Y)
  const spX = 140;
  const spY = FLOOR_Y - 15;
  fillStrokeRect(ctx, spX - 10, spY - 185, 20, 185, "#451a03", stroke, 4);
  fillStrokeRect(ctx, spX - 58, spY - 195, 116, 16, "#78350f", stroke, 4, 4);
  fillStrokeRect(ctx, spX - 42, spY - 262, 84, 68, "#573926", stroke, 4);
  drawWobblePoly(
    ctx,
    [
      [spX - 64, spY - 260],
      [spX, spY - 318],
      [spX + 64, spY - 260],
    ],
    "#7f1d1d",
    stroke,
    4,
    1.2
  );
  // Tattered red cloth & candle flicker glow
  ctx.fillStyle = "#dc2626";
  ctx.fillRect(spX - 38, spY - 178, 12, 48);
  ctx.fillRect(spX + 26, spY - 178, 12, 40);
  const flicker = 0.4 + 0.25 * Math.sin(t * 11);
  drawGlow(ctx, spX, spY - 210, 6, 85, `rgba(251, 191, 36, ${flicker.toFixed(2)})`);

  // Clay Water Jar (โอ่งดิน) on right foreground edge (x = 835..955)
  const jarX = 895;
  const jarY = FLOOR_Y - 15;
  ctx.fillStyle = "#7c2d12";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(jarX, jarY - 62, 54, 62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  fillStrokeRect(ctx, jarX - 42, jarY - 130, 84, 16, "#451a03", stroke, 4, 6);

  // Low Ground Mist drifting above floor & below standing characters
  for (let m = 0; m < 4; m++) {
    const mx = 140 + m * 270 + Math.sin(t * 0.45 + m * 1.6) * 45;
    const my = FLOOR_Y - 25 + (m % 2) * 35;
    const mistG = ctx.createRadialGradient(mx, my, 20, mx, my, 220);
    mistG.addColorStop(0, "rgba(186, 230, 253, 0.20)");
    mistG.addColorStop(1, "rgba(186, 230, 253, 0)");
    ctx.fillStyle = mistG;
    ctx.beginPath();
    ctx.ellipse(mx, my, 230, 56, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (rim) {
    drawRimEdge(ctx, hx - 55, deckY - 265, 540, deckY - 495, rim, 0.42, 3);
  }
  drawSafeLaneFade(ctx, night);
}

/* ============================================================================
 * 11. ISAAN VILLAGE (หมู่บ้านอีสาน)
 * ============================================================================ */
function resolveOutdoorSkyColors(theme) {
  const { pal, dark, lighting } = theme;
  const isSunset = !dark && lighting === "sunset";
  const isNight = dark || lighting === "moonlight" || lighting === "cold_corridor";
  const isOvercast = !isNight && lighting === "overcast";
  const isWarmLit = isNight || isSunset || lighting === "candle" || lighting === "warm_desk" || theme.mood === "warm";
  const skyTop = isNight ? "#090f20" : isSunset ? "#3b1d54" : isOvercast ? "#64748b" : pal.skyTop;
  const skyBot = isNight ? "#1e293b" : isSunset ? "#fb923c" : isOvercast ? "#cbd5e1" : pal.skyBot;
  return { isSunset, isNight, isOvercast, isWarmLit, skyTop, skyBot };
}

function drawSignPlate2D(ctx, x, y, w, h, bg, border, title, sub, stroke, { cross = false } = {}) {
  ctx.save();
  fillStrokeRect(ctx, x, y, w, h, bg, stroke, 4, 10);
  fillStrokeRect(ctx, x + 6, y + 6, w - 12, h - 12, "transparent", border, 3, 6);
  if (cross) {
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 20, y + h / 2 - 18, 12, 36);
    ctx.fillRect(x + 8, y + h / 2 - 6, 36, 12);
  }
  const cx = cross ? x + w * 0.58 : x + w * 0.5;
  ctx.fillStyle = bg === "#ffffff" ? "#0f172a" : "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${sub ? 26 : 30}px Kanit, sans-serif`;
  ctx.fillText(title, cx, sub ? y + h * 0.38 : y + h * 0.5);
  if (sub) {
    ctx.fillStyle = border;
    ctx.font = "700 17px Kanit, sans-serif";
    ctx.fillText(sub, cx, y + h * 0.74);
  }
  ctx.restore();
}

function drawIsaanVillageScene(ctx, theme) {
  const { dark, sketch, stroke, rim, t } = theme;
  const { isSunset, isNight, isOvercast, isWarmLit, skyTop, skyBot } = resolveOutdoorSkyColors(theme);
  const horizonY = 855;
  const vpX = 540;

  drawSkyBase(ctx, theme, {
    skyTop,
    skyBot,
    horizonY,
    stars: isNight,
    moon: isNight,
    sun: !isNight && !isOvercast,
    celestialX: isSunset ? 540 : 815,
    celestialY: isSunset ? 640 : 245,
    clouds: !isNight,
  });

  // Distant Phu Phan hills + Isaan palm tree silhouettes along horizon
  ctx.fillStyle = isNight ? "#0d1f16" : isSunset ? "#3f3834" : "#3f6212";
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.quadraticCurveTo(230, horizonY - 120, 520, horizonY - 38);
  ctx.quadraticCurveTo(810, horizonY - 135, CANVAS_W, horizonY - 40);
  ctx.lineTo(CANVAS_W, horizonY + 35);
  ctx.lineTo(0, horizonY + 35);
  ctx.closePath();
  ctx.fill();

  for (const [tx, ty, th] of [[410, horizonY - 18, 175], [475, horizonY - 12, 145], [635, horizonY - 22, 185]]) {
    fillStrokeRect(ctx, tx - 5, ty - th, 10, th, isNight ? "#111827" : "#451a03", stroke, 2.5);
    ctx.fillStyle = isNight ? "#064e3b" : "#15803d";
    for (let a = 0; a < 6; a++) {
      const ang = -Math.PI + (a * Math.PI) / 5;
      ctx.beginPath();
      ctx.ellipse(tx + Math.cos(ang) * 24, ty - th + Math.sin(ang) * 14, 24, 8, ang, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Lush grassy village ground
  const gGrad = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  gGrad.addColorStop(0, isNight ? "#0d2217" : "#4d7c0f");
  gGrad.addColorStop(1, isNight ? "#05100a" : "#365314");
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, horizonY, CANVAS_W, CANVAS_H - horizonY);

  // Warm dirt/laterite road (ถนนดินลูกรัง) receding cleanly through center foreground (x=340..740 clear)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(vpX - 42, horizonY);
  ctx.lineTo(vpX + 42, horizonY);
  ctx.lineTo(940, CANVAS_H);
  ctx.lineTo(140, CANVAS_H);
  ctx.closePath();
  const roadG = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  roadG.addColorStop(0, isNight ? "#331d13" : "#c25e22");
  roadG.addColorStop(1, isNight ? "#1c100a" : "#853814");
  ctx.fillStyle = roadG;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Subtle compacted cart/motorbike wheel ruts
  ctx.strokeStyle = isNight ? "rgba(12, 7, 5, 0.55)" : "rgba(101, 40, 14, 0.35)";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(vpX - 18, horizonY + 12);
  ctx.lineTo(355, CANVAS_H);
  ctx.moveTo(vpX + 18, horizonY + 12);
  ctx.lineTo(725, CANVAS_H);
  ctx.stroke();
  ctx.restore();

  // Background Village Pavilion (ศาลากลางบ้าน) on right-background (x=590..835, y=735..1005)
  const svX = 600;
  const svY = 995;
  const svW = 225;
  fillStrokeRect(ctx, svX - 8, svY - 14, svW + 16, 22, isNight ? "#475569" : "#e2e8f0", stroke, 3, 4);
  for (const px of [svX + 12, svX + svW / 2 - 6, svX + svW - 24]) {
    fillStrokeRect(ctx, px, svY - 150, 12, 138, isNight ? "#cbd5e1" : "#f8fafc", stroke, 3);
  }
  fillStrokeRect(ctx, svX + 8, svY - 54, svW - 16, 14, "#92400e", stroke, 3, 3);
  drawWobblePoly(
    ctx,
    [[svX - 24, svY - 148], [svX + svW / 2, svY - 235], [svX + svW + 24, svY - 148]],
    isNight ? "#450a0a" : "#b91c1c",
    stroke,
    4,
    sketch ? 1.4 : 0
  );
  drawSignPlate2D(ctx, svX + 36, svY - 168, svW - 72, 34, "#1e3a8a", "#facc15", "ศาลากลางบ้าน", null, stroke);
  if (isWarmLit) drawGlow(ctx, svX + svW / 2, svY - 115, 8, 90, "rgba(254, 240, 138, 0.35)");

  // Elevated Wooden Stilt House (บ้านไม้ยกใต้ถุนสูง) on left midground (x=14..348, y=515..1195)
  const hx = 18;
  const hw = 322;
  const deckY = 915;
  const stiltBot = 1190;
  // Wooden stilts & undercroft cross-beams
  for (const sx of [hx + 20, hx + 150, hx + hw - 36]) {
    fillStrokeRect(ctx, sx, deckY, 20, stiltBot - deckY, isNight ? "#24160e" : "#5c3a21", stroke, 4);
  }
  // Undercroft warm light bulb + glow pool
  if (isWarmLit) {
    drawGlow(ctx, hx + 165, deckY + 45, 12, 165, "rgba(251, 191, 36, 0.48)");
    drawLightCone(ctx, hx + 165, deckY + 25, 16, hx + 165, stiltBot + 20, 145, "rgba(251, 191, 36, 0.22)");
  }
  // Main timber house cabin & deck floor
  fillStrokeRect(ctx, hx + 8, deckY - 240, hw - 16, 240, isNight ? "#3f2616" : "#854d27", stroke, 5, 4, sketch);
  fillStrokeRect(ctx, hx - 4, deckY - 8, hw + 22, 22, isNight ? "#29180e" : "#6b4423", stroke, 4, 4);
  // Plank grooves
  ctx.strokeStyle = isNight ? "rgba(7, 10, 18, 0.6)" : "rgba(69, 26, 3, 0.35)";
  ctx.lineWidth = 2.5;
  for (let py = deckY - 208; py < deckY - 12; py += 32) {
    ctx.beginPath();
    ctx.moveTo(hx + 12, py);
    ctx.lineTo(hx + hw - 12, py);
    ctx.stroke();
  }
  // Corrugated zinc pitched roof (หลังคาสังกะสี)
  drawWobblePoly(
    ctx,
    [[hx - 28, deckY - 234], [hx + hw / 2 + 8, deckY - 375], [hx + hw + 32, deckY - 234]],
    isNight ? "#334155" : "#94a3b8",
    stroke,
    5,
    sketch ? 1.8 : 0
  );
  ctx.strokeStyle = isNight ? "rgba(15, 23, 42, 0.65)" : "rgba(51, 65, 85, 0.45)";
  ctx.lineWidth = 3;
  for (let rx = hx + 14; rx < hx + hw; rx += 22) {
    const f = Math.abs(rx - (hx + hw / 2 + 8)) / (hw / 2 + 28);
    ctx.beginPath();
    ctx.moveTo(rx, deckY - 372 + f * 136);
    ctx.lineTo(rx, deckY - 236);
    ctx.stroke();
  }
  // Open shutter windows with warm glow
  for (const wx of [hx + 52, hx + 185]) {
    const winCol = isWarmLit ? "rgba(251, 191, 36, 0.85)" : "#1e293b";
    if (isWarmLit) drawGlow(ctx, wx + 36, deckY - 135, 8, 95, "rgba(251, 191, 36, 0.38)");
    fillStrokeRect(ctx, wx, deckY - 180, 72, 92, winCol, stroke, 4, 4);
    fillStrokeRect(ctx, wx - 24, deckY - 180, 22, 92, "#5c3a21", stroke, 3);
    fillStrokeRect(ctx, wx + 74, deckY - 180, 22, 92, "#5c3a21", stroke, 3);
  }

  // Wooden front stairs (บันไดไม้) descending cleanly on house right edge (x=250..324, y=915..1205)
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(270, deckY + 6);
  ctx.lineTo(316, stiltBot + 15);
  ctx.moveTo(310, deckY + 6);
  ctx.lineTo(354, stiltBot + 15);
  ctx.stroke();
  ctx.strokeStyle = "#7c4a26";
  ctx.lineWidth = 6;
  ctx.stroke();
  for (let s = 1; s <= 5; s++) {
    const f = s / 6;
    const sx = 270 + (316 - 270) * f;
    const sy = deckY + 6 + (stiltBot + 15 - (deckY + 6)) * f;
    fillStrokeRect(ctx, sx - 6, sy - 6, 48, 11, "#92400e", stroke, 2.5, 3);
  }
  ctx.restore();

  // Bamboo bench (แคร่ไม้ไผ่) under stilts (x=34..210, y=1118..1195)
  fillStrokeRect(ctx, 46, 1142, 12, 55, "#78350f", stroke, 3);
  fillStrokeRect(ctx, 186, 1142, 12, 55, "#78350f", stroke, 3);
  fillStrokeRect(ctx, 32, 1126, 178, 20, "#b69554", stroke, 4, 6);
  fillStrokeRect(ctx, 48, 1118, 96, 10, "#b91c1c", stroke, 2.5, 3); // reed mat
  fillStrokeRect(ctx, 160, 1098, 28, 28, "#d4a359", stroke, 3, 6); // kratip sticky rice basket

  // Dragon Water Jars (โอ่งมังกร) beside stairs (x=218..315, y=1135..1235)
  for (const [jx, jy, jr] of [[228, 1190, 38], [288, 1205, 34]]) {
    ctx.fillStyle = "#7c2d12";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(jx, jy, jr, jr * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Gold dragon band + wooden lid
    fillStrokeRect(ctx, jx - jr + 4, jy - 8, (jr - 4) * 2, 16, "#d97706", stroke, 2.5, 4);
    fillStrokeRect(ctx, jx - jr * 0.65, jy - jr * 1.18, jr * 1.3, 12, "#451a03", stroke, 3, 4);
  }

  // Roadside Village Shop Stall (ร้านป้าแดง • ของชำ) on right midground (x=762..1068, y=915..1245)
  const shX = 772;
  const shY = 1235;
  const shW = 285;
  fillStrokeRect(ctx, shX + 18, shY - 265, 14, 265, "#5c3a21", stroke, 4);
  fillStrokeRect(ctx, shX + shW - 32, shY - 265, 14, 265, "#5c3a21", stroke, 4);
  fillStrokeRect(ctx, shX + 6, shY - 108, shW - 12, 108, isNight ? "#451a03" : "#92400e", stroke, 4, 6);
  // Snack jars on counter + red ice cooler
  for (const [jx, jcol] of [[shX + 36, "#ef4444"], [shX + 74, "#facc15"], [shX + 112, "#22c55e"]]) {
    fillStrokeRect(ctx, jx, shY - 148, 28, 40, jcol, stroke, 3, 8);
    fillStrokeRect(ctx, jx + 2, shY - 154, 24, 8, "#dc2626", stroke, 2, 3);
  }
  fillStrokeRect(ctx, shX + 165, shY - 155, 68, 48, "#dc2626", stroke, 3, 6);
  fillStrokeRect(ctx, shX + 163, shY - 163, 72, 12, "#f8fafc", stroke, 3, 4);
  // Corrugated stall awning + readable Thai sign + warm hanging bulb
  drawWobblePoly(
    ctx,
    [[shX - 24, shY - 245], [shX + shW + 20, shY - 285], [shX + shW + 20, shY - 255], [shX - 24, shY - 215]],
    isNight ? "#475569" : "#94a3b8",
    stroke,
    4,
    sketch ? 1.2 : 0
  );
  drawSignPlate2D(ctx, shX + 14, shY - 235, 245, 58, "#b91c1c", "#fde047", "ร้านป้าแดง", "ของชำ • กาแฟโบราณ", stroke);
  if (isWarmLit) {
    drawGlow(ctx, shX + 140, shY - 195, 10, 145, "rgba(251, 191, 36, 0.48)");
    drawLightCone(ctx, shX + 140, shY - 195, 14, shX + 140, shY + 35, 130, "rgba(251, 191, 36, 0.2)");
  }

  // Coconut & Banana Trees framing left & right edges
  // Left leaning coconut tree (x=0..150)
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 28;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(28, 1080);
  ctx.quadraticCurveTo(95, 680, 62, 265);
  ctx.stroke();
  ctx.strokeStyle = isNight ? "#291d16" : "#78350f";
  ctx.lineWidth = 20;
  ctx.stroke();
  for (const [cx, cy] of [[52, 282], [72, 286]]) {
    ctx.fillStyle = "#3f6212";
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [ang, len] of [[-2.6, 155], [-1.9, 165], [-0.9, 165], [-0.2, 160], [0.45, 145]]) {
    ctx.save();
    ctx.translate(62, 265);
    ctx.rotate(ang + Math.sin(t * 1.1 + ang) * 0.03);
    ctx.fillStyle = isNight ? "#143822" : "#16a34a";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(len * 0.52, 0, len * 0.55, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Right banana grove (x=945..1080, y=FLOOR_Y-220..FLOOR_Y)
  for (const [bx, by, bs] of [[975, FLOOR_Y - 75, 0.95], [1040, FLOOR_Y - 120, 1.05]]) {
    fillStrokeRect(ctx, bx - 12 * bs, by - 210 * bs, 24 * bs, 210 * bs, isNight ? "#1a2e1a" : "#3f6212", stroke, 4);
    for (const [ang, len] of [[-2.4, 125], [-1.6, 135], [-0.7, 130], [0.15, 120]]) {
      ctx.save();
      ctx.translate(bx, by - 205 * bs);
      ctx.rotate(ang + Math.sin(t * 1.2 + bx) * 0.03);
      ctx.fillStyle = isNight ? "#143822" : "#4d7c0f";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(len * 0.52, 0, len * 0.55, 25 * bs, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Wooden Utility Poles with Sagging Power Lines (x=135 left, x=815 right)
  fillStrokeRect(ctx, 122, 115, 26, 1110, isNight ? "#291a10" : "#5c3a21", stroke, 4);
  fillStrokeRect(ctx, 64, 175, 142, 14, "#451a03", stroke, 3, 4);
  fillStrokeRect(ctx, 76, 245, 118, 12, "#451a03", stroke, 3, 4);
  fillStrokeRect(ctx, 804, 380, 16, 675, isNight ? "#291a10" : "#5c3a21", stroke, 3.5);
  fillStrokeRect(ctx, 760, 418, 102, 10, "#451a03", stroke, 3, 3);
  // Warm enamel streetlamp on foreground left pole
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(148, 330);
  ctx.quadraticCurveTo(215, 295, 255, 315);
  ctx.stroke();
  drawWobblePoly(ctx, [[232, 325], [255, 305], [278, 325]], "#166534", stroke, 3.5, 0);
  if (isWarmLit) {
    drawGlow(ctx, 255, 335, 8, 95, "rgba(254, 240, 138, 0.58)");
    drawLightCone(ctx, 255, 330, 14, 265, FLOOR_Y - 40, 145, "rgba(254, 240, 138, 0.18)");
  }
  // Sagging power lines arcing across sky above foreground
  ctx.strokeStyle = isNight ? "#020617" : "#1c1917";
  for (let w = 0; w < 4; w++) {
    ctx.lineWidth = w < 2 ? 4.5 : 3;
    const y1 = 180 + w * 22;
    const y2 = 418 + (w % 2) * 18;
    const sag = 65 + w * 24;
    ctx.beginPath();
    ctx.moveTo(148, y1);
    ctx.quadraticCurveTo(495, Math.max(y1, y2) + sag, 808, y2);
    ctx.stroke();
  }

  if (rim) {
    drawRimEdge(ctx, hx - 20, deckY - 234, hx + hw / 2 + 8, deckY - 375, rim, 0.42, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 12. PROVINCIAL TOWN (ตัวเมืองต่างจังหวัด + หอนาฬิกา)
 * ============================================================================ */
function drawProvincialTownScene(ctx, theme) {
  const { dark, sketch, stroke, rim, t } = theme;
  const { isSunset, isNight, isOvercast, isWarmLit, skyTop, skyBot } = resolveOutdoorSkyColors(theme);
  const horizonY = 880;
  const vpX = 540;

  drawSkyBase(ctx, theme, {
    skyTop,
    skyBot,
    horizonY,
    stars: isNight,
    moon: isNight,
    sun: !isNight && !isOvercast,
    celestialX: isSunset ? 540 : 835,
    celestialY: isSunset ? 620 : 230,
    clouds: !isNight,
  });

  // Distant low-rise provincial skyline behind roundabout
  drawCitySkylineLayer(ctx, 260, 620, 560, 275, isNight, stroke, theme.seed + 71, t);

  // Asphalt avenue + raised concrete sidewalks on left/right (x=340..740 standing lane clean!)
  const roadG = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  roadG.addColorStop(0, isNight ? "#1e293b" : "#475569");
  roadG.addColorStop(1, isNight ? "#090d16" : "#1e293b");
  ctx.fillStyle = roadG;
  ctx.fillRect(0, horizonY, CANVAS_W, CANVAS_H - horizonY);

  // Left & Right Concrete Sidewalks + Classic Thai Red-and-White Curbs
  const sideCol = isNight ? "#334155" : "#cbd5e1";
  drawWobblePoly(ctx, [[0, 1080], [435, horizonY], [462, horizonY], [305, CANVAS_H], [0, CANVAS_H]], sideCol, stroke, 4, 0);
  drawWobblePoly(ctx, [[CANVAS_W, 1080], [645, horizonY], [618, horizonY], [775, CANVAS_H], [CANVAS_W, CANVAS_H]], sideCol, stroke, 4, 0);

  // Red-and-white curb segments along road edges
  for (let i = 0; i < 9; i++) {
    const f1 = Math.pow(i / 9, 1.35);
    const f2 = Math.pow((i + 0.92) / 9, 1.35);
    const y1 = horizonY + f1 * (CANVAS_H - horizonY);
    const y2 = horizonY + f2 * (CANVAS_H - horizonY);
    const lx1 = 462 - f1 * 157;
    const lx2 = 462 - f2 * 157;
    const rx1 = 618 + f1 * 157;
    const rx2 = 618 + f2 * 157;
    const col = i % 2 === 0 ? "#dc2626" : "#f8fafc";
    ctx.strokeStyle = col;
    ctx.lineWidth = 8 + f1 * 10;
    ctx.beginPath();
    ctx.moveTo(lx1, y1);
    ctx.lineTo(lx2, y2);
    ctx.moveTo(rx1, y1);
    ctx.lineTo(rx2, y2);
    ctx.stroke();
  }

  // Yellow dashed road divider (above crosswalk) & Zebra Crossing (ทางม้าลาย) in foreground road
  ctx.strokeStyle = "#facc15";
  for (let i = 1; i < 5; i++) {
    const f1 = Math.pow(i / 7, 1.45);
    const f2 = Math.pow((i + 0.5) / 7, 1.45);
    const y1 = horizonY + 80 + f1 * (1310 - horizonY);
    const y2 = horizonY + 80 + f2 * (1310 - horizonY);
    ctx.lineWidth = 4 + f1 * 6;
    ctx.beginPath();
    ctx.moveTo(vpX, y1);
    ctx.lineTo(vpX, y2);
    ctx.stroke();
  }
  for (let cx = 290; cx <= 740; cx += 88) {
    drawWobblePoly(
      ctx,
      [[cx, 1348], [cx + 46, 1348], [cx + 52, 1430], [cx - 8, 1430]],
      isNight ? "rgba(241, 245, 249, 0.72)" : "#f8fafc",
      stroke,
      3,
      0
    );
  }

  // Town Clocktower Roundabout (หอนาฬิกา) centered in far background (x=475..605, y=410..935)
  const ctX = 540;
  const ctBase = 925;
  // Circular roundabout curb & greenery
  ctx.fillStyle = isNight ? "#14532d" : "#16a34a";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(ctX, ctBase, 108, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (const [fx, fy, fc] of [[470, ctBase - 6, "#f43f5e"], [505, ctBase + 6, "#facc15"], [575, ctBase + 4, "#ec4899"], [608, ctBase - 6, "#f97316"]]) {
    ctx.fillStyle = fc;
    ctx.beginPath();
    ctx.arc(fx, fy, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Clocktower cream shaft & plinth
  fillStrokeRect(ctx, ctX - 48, ctBase - 58, 96, 52, "#fef3c7", stroke, 4, 6);
  fillStrokeRect(ctx, ctX - 34, ctBase - 290, 68, 234, isNight ? "#cbd5e1" : "#fef9c3", stroke, 4);
  fillStrokeRect(ctx, ctX - 42, ctBase - 300, 84, 16, "#d97706", stroke, 3, 4);
  // Clock chamber + glowing round dial
  fillStrokeRect(ctx, ctX - 42, ctBase - 386, 84, 88, isNight ? "#e2e8f0" : "#fffbeb", stroke, 4, 6);
  if (isWarmLit) drawGlow(ctx, ctX, ctBase - 342, 12, 105, "rgba(253, 224, 71, 0.48)");
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#b45309";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(ctX, ctBase - 342, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ctX, ctBase - 342);
  ctx.lineTo(ctX - 13, ctBase - 352);
  ctx.moveTo(ctX, ctBase - 342);
  ctx.lineTo(ctX + 16, ctBase - 356);
  ctx.stroke();
  // Tiered Thai pagoda roof & golden spire
  drawWobblePoly(ctx, [[ctX - 54, ctBase - 386], [ctX, ctBase - 442], [ctX + 54, ctBase - 386]], "#991b1b", stroke, 4, 0);
  drawWobblePoly(ctx, [[ctX - 32, ctBase - 434], [ctX, ctBase - 485], [ctX + 32, ctBase - 434]], "#d97706", stroke, 3.5, 0);
  fillStrokeRect(ctx, ctX - 3, ctBase - 525, 6, 42, "#facc15", stroke, 2.5);

  // 2-3 Story Thai Shophouses (ตึกแถวพาณิชย์) framing Left (x=0..330) and Right (x=750..1080)
  // Left Shophouse block (2 perspective bays)
  drawWobblePoly(ctx, [[0, 295], [315, 495], [315, 1130], [0, 1245]], isNight ? "#3f3830" : "#fef3c7", stroke, 5, sketch ? 1.4 : 0);
  drawWobblePoly(ctx, [[315, 495], [452, 590], [452, 920], [315, 1130]], isNight ? "#283548" : "#dbeafe", stroke, 4, 0);
  // Left upper windows + AC condensers + balcony bars
  for (const [wx, wy, ww, wh] of [[44, 430, 82, 108], [168, 495, 72, 96], [348, 608, 44, 62]]) {
    fillStrokeRect(ctx, wx, wy, ww, wh, isWarmLit ? "rgba(253, 224, 71, 0.85)" : "#1e293b", stroke, 3.5, 4);
    fillStrokeRect(ctx, wx + ww - 20, wy + wh + 14, 46, 32, "#cbd5e1", stroke, 3, 4);
  }
  // Left ground rolling shutter & warm shop interior + corrugated awning
  drawWobblePoly(ctx, [[16, 865], [275, 895], [275, 1145], [16, 1235]], isWarmLit ? "rgba(251, 191, 36, 0.45)" : "#1e293b", stroke, 4, 0);
  drawWobblePoly(ctx, [[16, 865], [275, 895], [275, 955], [16, 945]], "#64748b", stroke, 3.5, 0);
  drawWobblePoly(ctx, [[0, 815], [335, 862], [358, 922], [0, 890]], isNight ? "#451a03" : "#92400e", stroke, 4, 0);

  // Right Shophouse block (2 perspective bays)
  drawWobblePoly(ctx, [[CANVAS_W, 295], [765, 495], [765, 1130], [CANVAS_W, 1245]], isNight ? "#26303d" : "#e2e8f0", stroke, 5, sketch ? 1.4 : 0);
  drawWobblePoly(ctx, [[765, 495], [628, 590], [628, 920], [765, 1130]], isNight ? "#3b242c" : "#fecdd3", stroke, 4, 0);
  for (const [wx, wy, ww, wh] of [[835, 495, 74, 96], [952, 430, 82, 108], [688, 608, 44, 62]]) {
    fillStrokeRect(ctx, wx, wy, ww, wh, isWarmLit ? "rgba(253, 224, 71, 0.85)" : "#1e293b", stroke, 3.5, 4);
    fillStrokeRect(ctx, wx - 22, wy + wh + 14, 46, 32, "#cbd5e1", stroke, 3, 4);
  }
  drawWobblePoly(ctx, [[805, 895], [1064, 865], [1064, 1235], [805, 1145]], isWarmLit ? "rgba(224, 242, 254, 0.55)" : "#1e293b", stroke, 4, 0);
  drawWobblePoly(ctx, [[805, 895], [1064, 865], [1064, 945], [805, 955]], "#64748b", stroke, 3.5, 0);
  drawWobblePoly(ctx, [[CANVAS_W, 815], [745, 862], [722, 922], [CANVAS_W, 890]], isNight ? "#064e3b" : "#0f766e", stroke, 4, 0);

  // Readable Thai Shop Signs ("ร้านกาแฟ", "ขายของชำ", "คลินิก")
  drawSignPlate2D(ctx, 138, 672, 185, 76, "#451a03", "#fde047", "ร้านกาแฟ", "กาแฟสด • ชาไทย", stroke);
  drawSignPlate2D(ctx, 286, 774, 150, 62, "#991b1b", "#fde047", "ขายของชำ", "เครื่องดื่ม", stroke);
  drawSignPlate2D(ctx, 756, 672, 185, 76, "#ffffff", "#0f766e", "คลินิก", "เวชกรรม", stroke, { cross: true });
  drawSignPlate2D(ctx, 644, 774, 145, 62, "#14532d", "#ffffff", "ขายยา", "เภสัชกร", stroke);

  // Streetlamps & Overhead Utility Lines on Far Sidewalks
  for (const [lx, dir] of [[248, 1], [832, -1]]) {
    fillStrokeRect(ctx, lx - 7, 575, 14, 625, "#64748b", stroke, 3.5);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(lx, 585);
    ctx.quadraticCurveTo(lx + dir * 45, 550, lx + dir * 82, 578);
    ctx.stroke();
    const hx = lx + dir * 82;
    fillStrokeRect(ctx, hx - 18, 572, 36, 16, "#334155", stroke, 3, 5);
    if (isWarmLit) {
      drawGlow(ctx, hx, 592, 8, 90, "rgba(251, 191, 36, 0.55)");
      drawLightCone(ctx, hx, 590, 14, hx + dir * 15, FLOOR_Y - 10, 145, "rgba(251, 191, 36, 0.2)");
    }
  }
  ctx.strokeStyle = isNight ? "#020617" : "#1c1917";
  for (let w = 0; w < 3; w++) {
    ctx.lineWidth = 3.5;
    const y0 = 155 + w * 26;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.quadraticCurveTo(540, y0 + 85 + w * 18, CANVAS_W, y0 + 12);
    ctx.stroke();
  }

  // Parked Pickup Truck & Motorbike Silhouettes tucked strictly on far curb sides (clear of x=340..740)
  // Left curb parked pickup (x=18..252, y=1135..1255)
  fillStrokeRect(ctx, 22, 1182, 224, 52, isNight ? "#075985" : "#0284c7", stroke, 4, 10);
  fillStrokeRect(ctx, 88, 1140, 106, 46, "rgba(186, 230, 253, 0.72)", stroke, 4, 10);
  for (const wx of [66, 202]) {
    ctx.fillStyle = "#111827";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(wx, 1236, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (isWarmLit) drawGlow(ctx, 244, 1205, 4, 28, "rgba(254, 240, 138, 0.7)");

  // Right curb parked motorbike (x=835..985, y=1175..1260) & green trash bin
  fillStrokeRect(ctx, 855, 1192, 92, 28, "#b91c1c", stroke, 3.5, 10);
  fillStrokeRect(ctx, 864, 1184, 54, 12, "#111827", stroke, 3, 5);
  for (const wx of [864, 942]) {
    ctx.fillStyle = "#111827";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(wx, 1236, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  fillStrokeRect(ctx, 982, 1152, 62, 92, isNight ? "#14532d" : "#16a34a", stroke, 3.5, 8);
  fillStrokeRect(ctx, 976, 1140, 74, 16, "#22c55e", stroke, 3.5, 5);

  if (rim) {
    drawRimEdge(ctx, ctX - 42, ctBase - 386, ctX, ctBase - 442, rim, 0.45, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

/* ============================================================================
 * 13. THAI MARKET (ตลาดนัด)
 * ============================================================================ */
function drawThaiMarketScene(ctx, theme) {
  const { dark, sketch, stroke, rim, t } = theme;
  const { isSunset, isNight, isOvercast, isWarmLit, skyTop, skyBot } = resolveOutdoorSkyColors(theme);
  const horizonY = 875;
  const vpX = 540;

  drawSkyBase(ctx, theme, {
    skyTop,
    skyBot,
    horizonY,
    stars: isNight,
    moon: isNight,
    sun: !isNight && !isOvercast,
    celestialX: isSunset ? 540 : 835,
    celestialY: isSunset ? 620 : 230,
    clouds: !isNight,
  });

  // Distant low-rise town treeline behind the market lane
  drawCitySkylineLayer(ctx, 220, 620, 640, 265, isNight, stroke, theme.seed + 89, t);

  // Market ground & concrete pedestrian lane (x=340..740 standing lane clean!)
  const groundG = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
  groundG.addColorStop(0, isNight ? "#1e293b" : "#64748b");
  groundG.addColorStop(1, isNight ? "#0f172a" : "#475569");
  ctx.fillStyle = groundG;
  ctx.fillRect(0, horizonY, CANVAS_W, CANVAS_H - horizonY);

  const laneCol = isNight ? "#334155" : "#cbd5e1";
  drawWobblePoly(ctx, [[vpX - 55, horizonY], [vpX + 55, horizonY], [820, CANVAS_H], [260, CANVAS_H]], laneCol, stroke, 4, 0);

  // Subtle concrete paver seams along pedestrian lane
  ctx.strokeStyle = isNight ? "rgba(15, 23, 42, 0.45)" : "rgba(51, 65, 85, 0.25)";
  ctx.lineWidth = 2.5;
  for (let i = 1; i <= 7; i++) {
    const f = Math.pow(i / 7, 1.35);
    const py = horizonY + f * (CANVAS_H - horizonY);
    const hw = 55 + f * 225;
    ctx.beginPath();
    ctx.moveTo(vpX - hw, py);
    ctx.lineTo(vpX + hw, py);
    ctx.stroke();
  }

  // Left & right colorful striped canvas tent rows (flanks x=0..325 and x=755..1080)
  const tentRows = [
    { side: -1, yTop: 650, yBot: 1185, xOuter: 0, xInner: 300, cA: "#dc2626", cB: "#f8fafc", tableCol: "#1d4ed8" },
    { side: -1, yTop: 770, yBot: 1030, xOuter: 235, xInner: 410, cA: "#2563eb", cB: "#f8fafc", tableCol: "#b91c1c" },
    { side: 1, yTop: 650, yBot: 1185, xOuter: CANVAS_W, xInner: 780, cA: "#f97316", cB: "#fef08a", tableCol: "#15803d" },
    { side: 1, yTop: 770, yBot: 1030, xOuter: 845, xInner: 670, cA: "#ec4899", cB: "#f8fafc", tableCol: "#7c3aed" },
  ];
  for (const r of tentRows) {
    const xL = Math.min(r.xOuter, r.xInner);
    const xR = Math.max(r.xOuter, r.xInner);
    const w = xR - xL;
    const h = r.yBot - r.yTop;
    // Steel tent poles
    for (const px of [xL + 14, xR - 14]) {
      fillStrokeRect(ctx, px - 5, r.yTop + 85, 10, h - 85, "#cbd5e1", stroke, 3);
    }
    // Table + skirt + colorful produce crates
    const tblY = r.yBot - Math.round(h * 0.28);
    fillStrokeRect(ctx, xL + 16, tblY, w - 32, r.yBot - tblY, r.tableCol, stroke, 3.5, 6);
    fillStrokeRect(ctx, xL + 10, tblY - 12, w - 20, 16, "#a16207", stroke, 3, 4);
    for (let c = 0; c < 3; c++) {
      const cx = xL + 26 + c * Math.floor((w - 60) / 3);
      const col = ["#16a34a", "#facc15", "#ef4444"][c % 3];
      fillStrokeRect(ctx, cx, tblY - 40, 44, 28, col, stroke, 2.5, 4);
    }
    // Striped canvas tent canopy
    const midX = (xL + xR) / 2;
    drawWobblePoly(ctx, [[xL - 10, r.yTop + 92], [midX, r.yTop], [xR + 10, r.yTop + 92]], r.cA, stroke, 4, sketch ? 1.4 : 0);
    const sw = (w + 20) / 6;
    for (let s = 0; s < 6; s++) {
      const sx = xL - 10 + s * sw;
      fillStrokeRect(ctx, sx, r.yTop + 92, sw, 30, s % 2 === 0 ? r.cA : r.cB, stroke, 2.5);
    }
    if (isWarmLit) {
      drawGlow(ctx, midX, r.yTop + 140, 8, 95, "rgba(254, 240, 138, 0.42)");
    }
  }

  // Overhead "ตลาดนัด" Entrance Banner spanning high above lane (y=310..445)
  fillStrokeRect(ctx, 250, 320, 18, 860, "#64748b", stroke, 4);
  fillStrokeRect(ctx, 812, 320, 18, 860, "#64748b", stroke, 4);
  drawSignPlate2D(ctx, 258, 322, 564, 118, "#831843", "#fde047", "ตลาดนัด", "ของกิน • ผลไม้ • เปิดทุกวัน", stroke);

  // Hanging overhead string bulbs across upper frame
  for (let row = 0; row < 2; row++) {
    const yEnd = 490 + row * 125;
    const xL = 160 + row * 95;
    const xR = 920 - row * 95;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(xL, yEnd);
    ctx.quadraticCurveTo(vpX, yEnd + 55, xR, yEnd);
    ctx.stroke();
    const cols = ["#fef08a", "#fbbf24", "#f472b6", "#38bdf8", "#fef08a"];
    for (let i = 1; i <= 7; i++) {
      const u = i / 8;
      const bx = xL + (xR - xL) * u;
      const by = yEnd + 4 * 27.5 * u * (1 - u) + 8;
      const bc = cols[(i + row) % cols.length];
      if (isWarmLit) drawGlow(ctx, bx, by, 3, 28, "rgba(254, 240, 138, 0.55)");
      ctx.fillStyle = bc;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  if (rim) {
    drawRimEdge(ctx, 265, 322, 815, 322, rim, 0.45, 3);
  }
  drawSafeLaneFade(ctx, dark);
}

const EXTRA_SCENE_HANDLERS = {
  office: drawOfficeScene,
  hospital_room: drawHospitalRoomScene,
  convenience_store: drawConvenienceStoreScene,
  alley: drawAlleyScene,
  rooftop: drawRooftopScene,
  park: drawParkScene,
  beach: drawBeachScene,
  isaan_rice_field: drawIsaanRiceFieldScene,
  isaan_road: drawIsaanRoadScene,
  haunted_house_isaan: drawHauntedHouseIsaanScene,
  isaan_village: drawIsaanVillageScene,
  provincial_town: drawProvincialTownScene,
  thai_market: drawThaiMarketScene,
};

/**
 * Render one of the 12 extra 2D scenes onto a 1080x1920 canvas context.
 * Returns true if sceneName was handled, false otherwise.
 */
export function drawExtraScene2D(ctx, sceneName, opts = {}) {
  const handler = EXTRA_SCENE_HANDLERS[sceneName];
  if (!handler) return false;

  const theme = buildTheme(opts);
  ctx.save();
  handler(ctx, theme);
  ctx.restore();
  return true;
}
