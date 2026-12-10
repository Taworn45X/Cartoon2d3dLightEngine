/**
 * Shared 2D Cel-Shaded Scene, Prop & Atmosphere Renderer for `2d-sketch` and `2d-atmos`.
 * Canvas coordinate space: 1080 x 1920 (9:16 vertical short video).
 * Floor baseline sits around y = 1240..1360 so 430px characters sit cleanly above the
 * bottom subtitle safe lane (y >= 1340).
 */

import { drawExtraScene2D } from "./scenes2d-extra.js";
import { drawStoryPackScene2D } from "./scenes2d-storypacks.js";
import { getForegroundEdge } from "../camera-effects.js";

export const CANVAS_W = 1080;
export const CANVAS_H = 1920;
export const FLOOR_Y = 1330;

export const SCENES_WITH_BUILTIN_DOOR = new Set([
  "corridor",
  "haunted_corridor",
  "elevator_lobby",
  "elevator_interior",
  "room",
  "bedroom",
  "living_room",
  "office",
  "detective_office",
  "hospital_room",
  "hotel_lobby",
  "security_room",
  "food_factory",
  "science_lab",
  "supermarket_aisle",
]);

function seededRand(seed) {
  let s = (Number(seed) || 1) >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r = 10) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
}

function fillStrokeRect(ctx, x, y, w, h, fill, stroke, lw = 4, r = 0) {
  ctx.fillStyle = fill;
  if (r > 0) {
    roundRect(ctx, x, y, w, h, r);
    ctx.fill();
    if (stroke && lw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  } else {
    ctx.fillRect(x, y, w, h);
    if (stroke && lw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.strokeRect(x, y, w, h);
    }
  }
}

const MOOD_PALETTES = Object.freeze({
  warm: { skyTop: "#fde68a", skyBot: "#fef3c7", wallTop: "#fef9ef", wallBot: "#f3e5cc", floor: "#d6b88d", accent: "#f59e0b", tint: "rgba(251, 191, 36, 0.08)" },
  playful: { skyTop: "#7dd3fc", skyBot: "#e0f2fe", wallTop: "#fffbeb", wallBot: "#fde68a", floor: "#e5c391", accent: "#f97316", tint: "rgba(249, 115, 22, 0.06)" },
  curious: { skyTop: "#93c5fd", skyBot: "#eff6ff", wallTop: "#f8fafc", wallBot: "#e2e8f0", floor: "#cbd5e1", accent: "#3b82f6", tint: "rgba(59, 130, 246, 0.06)" },
  energetic: { skyTop: "#fdba74", skyBot: "#fef08a", wallTop: "#fff7ed", wallBot: "#fed7aa", floor: "#d97706", accent: "#ef4444", tint: "rgba(239, 68, 68, 0.07)" },
  calm: { skyTop: "#bae6fd", skyBot: "#f0f9ff", wallTop: "#f8fafc", wallBot: "#e2e8f0", floor: "#cbb59d", accent: "#0ea5e9", tint: "rgba(14, 165, 233, 0.05)" },
  clinical: { skyTop: "#e0f2fe", skyBot: "#f8fafc", wallTop: "#f8fafc", wallBot: "#e2e8f0", floor: "#cbd5e1", accent: "#06b6d4", tint: "rgba(6, 182, 212, 0.06)" },
  tense: { skyTop: "#334155", skyBot: "#475569", wallTop: "#334155", wallBot: "#1e293b", floor: "#1e293b", accent: "#f59e0b", tint: "rgba(15, 23, 42, 0.22)" },
  urgent: { skyTop: "#450a0a", skyBot: "#7f1d1d", wallTop: "#3f1d1d", wallBot: "#241111", floor: "#1c1917", accent: "#ef4444", tint: "rgba(220, 38, 38, 0.16)" },
  dread: { skyTop: "#090d16", skyBot: "#1e293b", wallTop: "#151c2c", wallBot: "#0b101b", floor: "#090d14", accent: "#38bdf8", tint: "rgba(9, 13, 24, 0.36)" },
  horror: { skyTop: "#07070c", skyBot: "#1a1118", wallTop: "#140e14", wallBot: "#09070a", floor: "#070508", accent: "#dc2626", tint: "rgba(18, 5, 10, 0.42)" },
  hollow: { skyTop: "#0f172a", skyBot: "#1e293b", wallTop: "#1e293b", wallBot: "#0f172a", floor: "#0b1120", accent: "#94a3b8", tint: "rgba(15, 23, 42, 0.32)" },
  cold: { skyTop: "#0c1e35", skyBot: "#1d3b5c", wallTop: "#152b44", wallBot: "#0d1b2c", floor: "#091320", accent: "#38bdf8", tint: "rgba(56, 189, 248, 0.12)" },
  neon: { skyTop: "#090418", skyBot: "#1e103d", wallTop: "#150c2e", wallBot: "#0b061a", floor: "#080414", accent: "#e879f9", tint: "rgba(192, 38, 211, 0.14)" },
  ominous: { skyTop: "#0c1317", skyBot: "#1c2826", wallTop: "#162120", wallBot: "#0c1414", floor: "#080d0d", accent: "#10b981", tint: "rgba(6, 20, 18, 0.36)" },
});

export function getPalette(mood = "calm", styleMode = "2d-sketch") {
  const base = MOOD_PALETTES[mood] || (styleMode === "2d-atmos" ? MOOD_PALETTES.dread : MOOD_PALETTES.calm);
  if (styleMode === "2d-atmos" && !["dread", "horror", "hollow", "cold", "neon", "ominous", "tense", "urgent"].includes(mood)) {
    return {
      skyTop: "#0f172a",
      skyBot: "#1e293b",
      wallTop: "#1a2335",
      wallBot: "#0f1623",
      floor: "#0b111c",
      accent: base.accent,
      tint: "rgba(10, 15, 28, 0.32)",
    };
  }
  return base;
}

export function getRimColor(styleMode = "2d-sketch", lighting = null, mood = "calm") {
  if (styleMode !== "2d-atmos") return null;
  if (lighting === "emergency-red") return "#f87171";
  if (lighting === "neon-rim") return "#e879f9";
  if (lighting === "candle") return "#fbbf24";
  if (lighting === "streetlight") return "#fde047";
  if (lighting === "dim-backlit") return "#fde68a";
  if (mood === "horror") return "#ef4444";
  if (mood === "neon") return "#f0abfc";
  return "#7dd3fc";
}

function drawSkyBackdrop(ctx, topColor, botColor, floorColor, stroke, dark, opts = {}) {
  const grad = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, botColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, FLOOR_Y + 40);

  // Sun or moon
  const cx = opts.celestialX ?? 830;
  const cy = opts.celestialY ?? 300;
  if (dark) {
    const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 160);
    glow.addColorStop(0, "rgba(226, 232, 240, 0.45)");
    glow.addColorStop(1, "rgba(226, 232, 240, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 160, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "rgba(254, 240, 138, 0.85)";
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fill();
    // Soft clouds
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    for (const [x, y, s] of [[220, 260, 1], [540, 210, 0.85], [880, 410, 0.75]]) {
      ctx.beginPath();
      ctx.arc(x, y, 42 * s, 0, Math.PI * 2);
      ctx.arc(x + 42 * s, y - 10 * s, 48 * s, 0, Math.PI * 2);
      ctx.arc(x + 90 * s, y + 4 * s, 36 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ground plane
  const gGrad = ctx.createLinearGradient(0, FLOOR_Y - 60, 0, CANVAS_H);
  gGrad.addColorStop(0, floorColor);
  gGrad.addColorStop(1, dark ? "#06080f" : "#64748b");
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, FLOOR_Y - 60, CANVAS_W, CANVAS_H - (FLOOR_Y - 60));

  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y - 60);
  ctx.lineTo(CANVAS_W, FLOOR_Y - 60);
  ctx.stroke();
}

function drawInteriorShell(ctx, wallTop, wallBot, floorColor, stroke, dark, opts = {}) {
  const grad = ctx.createLinearGradient(0, 0, 0, FLOOR_Y - 80);
  grad.addColorStop(0, wallTop);
  grad.addColorStop(1, wallBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, FLOOR_Y - 80);

  // Subtle wall paneling / wainscot
  if (opts.wainscot) {
    ctx.fillStyle = dark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.06)";
    ctx.fillRect(0, FLOOR_Y - 340, CANVAS_W, 260);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y - 340);
    ctx.lineTo(CANVAS_W, FLOOR_Y - 340);
    ctx.stroke();
  }

  // Baseboard
  fillStrokeRect(ctx, 0, FLOOR_Y - 106, CANVAS_W, 26, dark ? "#0f172a" : "#e2e8f0", stroke, 3);

  // Floor with perspective lines
  const fGrad = ctx.createLinearGradient(0, FLOOR_Y - 80, 0, CANVAS_H);
  fGrad.addColorStop(0, floorColor);
  fGrad.addColorStop(1, dark ? "#05070c" : "#8b7355");
  ctx.fillStyle = fGrad;
  ctx.fillRect(0, FLOOR_Y - 80, CANVAS_W, CANVAS_H - (FLOOR_Y - 80));

  ctx.strokeStyle = dark ? "rgba(255,255,255,0.07)" : "rgba(15,23,42,0.12)";
  ctx.lineWidth = 2;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(540 + i * 160, FLOOR_Y - 80);
    ctx.lineTo(540 + i * 310, CANVAS_H);
    ctx.stroke();
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y - 80);
  ctx.lineTo(CANVAS_W, FLOOR_Y - 80);
  ctx.stroke();
}

function drawWindow(ctx, x, y, w, h, stroke, dark, tint = null) {
  fillStrokeRect(ctx, x - 12, y - 12, w + 24, h + 24, dark ? "#1e293b" : "#f8fafc", stroke, 4, 8);
  const sky = ctx.createLinearGradient(x, y, x, y + h);
  sky.addColorStop(0, tint || (dark ? "#0f172a" : "#7dd3fc"));
  sky.addColorStop(1, dark ? "#1e293b" : "#e0f2fe");
  fillStrokeRect(ctx, x, y, w, h, sky, stroke, 3, 4);

  // Mullions
  ctx.strokeStyle = dark ? "#334155" : "#f8fafc";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.moveTo(x, y + h * 0.52);
  ctx.lineTo(x + w, y + h * 0.52);
  ctx.stroke();

  // Glass glare
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + 24, y + h - 28);
  ctx.lineTo(x + 88, y + 24);
  ctx.stroke();

  // Diagonal volumetric sunbeam / moonlight shaft across interior
  ctx.save();
  const beamGrad = ctx.createLinearGradient(x, y, x + w * 1.4, y + h * 2.1);
  beamGrad.addColorStop(0, dark ? "rgba(125, 211, 252, 0.14)" : "rgba(254, 249, 195, 0.28)");
  beamGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w + 280, y + h + 460);
  ctx.lineTo(x + 140, y + h + 460);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPottedPlant2D(ctx, x, y, stroke, s = 1.0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  fillStrokeRect(ctx, -28, -52, 56, 52, "#b45309", stroke, 4, 8);
  fillStrokeRect(ctx, -34, -62, 68, 14, "#92400e", stroke, 4, 5);
  ctx.fillStyle = "#16a34a";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  for (const [ang, rx, ry] of [[-0.55, 18, 42], [0, 20, 50], [0.55, 18, 42]]) {
    ctx.save();
    ctx.translate(0, -64);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.ellipse(0, -ry * 0.65, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawWallShelf2D(ctx, x, y, w, stroke) {
  fillStrokeRect(ctx, x, y, w, 16, "#78350f", stroke, 4, 5);
  const cols = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#f8fafc"];
  for (let i = 0; i < Math.floor((w - 24) / 48); i++) {
    const bx = x + 16 + i * 48;
    const bh = 38 + (i % 3) * 14;
    fillStrokeRect(ctx, bx, y - bh, 32, bh, cols[i % cols.length], stroke, 3, 6);
  }
}

function drawDistantHills(ctx, yBase, color1, color2) {
  ctx.fillStyle = color1;
  ctx.beginPath();
  ctx.moveTo(0, yBase);
  ctx.quadraticCurveTo(220, yBase - 140, 520, yBase - 40);
  ctx.quadraticCurveTo(820, yBase - 160, CANVAS_W, yBase - 50);
  ctx.lineTo(CANVAS_W, yBase + 60);
  ctx.lineTo(0, yBase + 60);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = color2;
  ctx.beginPath();
  ctx.moveTo(0, yBase + 10);
  ctx.quadraticCurveTo(320, yBase - 85, 680, yBase - 10);
  ctx.quadraticCurveTo(920, yBase - 65, CANVAS_W, yBase + 10);
  ctx.lineTo(CANVAS_W, yBase + 80);
  ctx.lineTo(0, yBase + 80);
  ctx.closePath();
  ctx.fill();
}

function drawRoadStrip(ctx, stroke, dark, laneCount = 2) {
  fillStrokeRect(ctx, 0, FLOOR_Y - 50, CANVAS_W, 420, dark ? "#111827" : "#334155", stroke, 4);
  // Sidewalk curb
  fillStrokeRect(ctx, 0, FLOOR_Y - 78, CANVAS_W, 32, dark ? "#334155" : "#cbd5e1", stroke, 3);
  // Dashed lane lines
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 8;
  ctx.setLineDash([48, 34]);
  for (let l = 1; l <= laneCount - 1; l++) {
    const ly = FLOOR_Y + (l * 240) / laneCount;
    ctx.beginPath();
    ctx.moveTo(0, ly);
    ctx.lineTo(CANVAS_W, ly);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawWelcomeSign(ctx, title, subtitle, stroke, dark) {
  // Two concrete posts + Thai highway arch/sign
  fillStrokeRect(ctx, 210, FLOOR_Y - 520, 26, 460, dark ? "#334155" : "#cbd5e1", stroke, 4);
  fillStrokeRect(ctx, 844, FLOOR_Y - 520, 26, 460, dark ? "#334155" : "#cbd5e1", stroke, 4);
  fillStrokeRect(ctx, 165, FLOOR_Y - 560, 750, 190, dark ? "#14532d" : "#15803d", stroke, 6, 18);
  fillStrokeRect(ctx, 182, FLOOR_Y - 543, 716, 156, "transparent", "#f8fafc", 4, 12);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 54px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, 540, FLOOR_Y - 465);
  ctx.font = "600 32px Kanit, sans-serif";
  ctx.fillStyle = "#fde047";
  ctx.fillText(subtitle, 540, FLOOR_Y - 415);
  ctx.textAlign = "left";
}

/**
 * Draw full 1080x1920 2D scene background for any of the 37+ supported scenes.
 */
export function drawScene2D(ctx, sceneName = "room", opts = {}) {
  if (drawStoryPackScene2D(ctx, sceneName, opts)) return;
  if (drawExtraScene2D(ctx, sceneName, opts)) return;
  const { styleMode = "2d-sketch", mood = "calm", t = 0, seed = 1, doorOpen = 0 } = opts;
  const pal = getPalette(mood, styleMode);
  const dark = styleMode === "2d-atmos" || ["dread", "horror", "hollow", "cold", "neon", "ominous"].includes(mood);
  const stroke = dark ? "#070a12" : "#1c1917";
  const openAmt = Math.max(0, Math.min(1, Number(doorOpen || 0)));

  ctx.save();

  switch (sceneName) {
    case "blank":
    case "whiteboard": {
      ctx.fillStyle = dark ? "#0f172a" : "#fcfbf7";
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      // Faint notebook grid
      ctx.strokeStyle = dark ? "rgba(148,163,184,0.08)" : "rgba(148,163,184,0.18)";
      ctx.lineWidth = 2;
      for (let x = 60; x < CANVAS_W; x += 60) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, CANVAS_H); ctx.stroke();
      }
      for (let y = 60; y < CANVAS_H; y += 60) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); ctx.stroke();
      }
      if (sceneName === "whiteboard") {
        fillStrokeRect(ctx, 90, 210, 900, 620, dark ? "#1e293b" : "#ffffff", stroke, 6, 16);
        fillStrokeRect(ctx, 290, 830, 500, 22, "#94a3b8", stroke, 4, 6);
      }
      // Subtle floor horizon line
      ctx.strokeStyle = dark ? "rgba(255,255,255,0.16)" : "rgba(28,25,23,0.22)";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(80, FLOOR_Y + 4); ctx.lineTo(CANVAS_W - 80, FLOOR_Y + 4); ctx.stroke();
      break;
    }

    case "split": {
      ctx.fillStyle = dark ? "#0f172a" : "#fef3c7";
      ctx.fillRect(0, 0, CANVAS_W / 2, CANVAS_H);
      ctx.fillStyle = dark ? "#1e1b4b" : "#e0f2fe";
      ctx.fillRect(CANVAS_W / 2, 0, CANVAS_W / 2, CANVAS_H);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(CANVAS_W / 2, 0); ctx.lineTo(CANVAS_W / 2, CANVAS_H); ctx.stroke();
      break;
    }

    case "void":
    case "space": {
      const grad = ctx.createRadialGradient(540, 760, 80, 540, 760, 1080);
      grad.addColorStop(0, sceneName === "space" ? "#1e1b4b" : "#111827");
      grad.addColorStop(1, "#030712");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      if (sceneName === "space") {
        const rand = seededRand(seed + 77);
        for (let i = 0; i < 85; i++) {
          const sx = rand() * CANVAS_W;
          const sy = rand() * 1450;
          const sr = 1.5 + rand() * 3.5;
          const alpha = 0.4 + 0.5 * Math.sin(t * 2.5 + i);
          ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(2)})`;
          ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
        }
      }
      break;
    }

    case "pedestal":
    case "studio_stage":
    case "stage": {
      drawInteriorShell(ctx, dark ? "#111827" : "#1e293b", dark ? "#090d16" : "#334155", dark ? "#0b1120" : "#475569", stroke, true);
      // Spotlight cone
      const cone = ctx.createRadialGradient(540, 900, 60, 540, 900, 540);
      cone.addColorStop(0, "rgba(254, 240, 138, 0.28)");
      cone.addColorStop(1, "rgba(254, 240, 138, 0)");
      ctx.fillStyle = cone;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      // Center stage riser
      ctx.fillStyle = "#334155";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(540, FLOOR_Y + 8, 340, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case "corridor":
    case "haunted_corridor": {
      const haunted = sceneName === "haunted_corridor";
      ctx.fillStyle = haunted ? "#0b0d12" : pal.wallBot;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      // One-point perspective corridor
      const vpX = 540;
      const vpY = 660;
      // Left & right walls
      ctx.fillStyle = haunted ? "#141820" : pal.wallTop;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(340, 380); ctx.lineTo(340, 1080); ctx.lineTo(0, 1460); ctx.closePath();
      ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 4; ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(CANVAS_W, 0); ctx.lineTo(740, 380); ctx.lineTo(740, 1080); ctx.lineTo(CANVAS_W, 1460); ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Floor
      ctx.fillStyle = haunted ? "#0d1117" : pal.floor;
      ctx.beginPath();
      ctx.moveTo(0, 1460); ctx.lineTo(340, 1080); ctx.lineTo(740, 1080); ctx.lineTo(CANVAS_W, 1460);
      ctx.lineTo(CANVAS_W, CANVAS_H); ctx.lineTo(0, CANVAS_H); ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Far end architectural wall door (swings open smoothly when doorOpen > 0)
      fillStrokeRect(ctx, 420, 548, 240, 532, haunted ? "#111827" : "#451a03", stroke, 6, 4);
      fillStrokeRect(ctx, 430, 560, 220, 520, haunted ? "#05070c" : "#1e1b18", stroke, 4);
      if (openAmt > 0.02) {
        const spill = ctx.createRadialGradient(540, 820, 20, 540, 820, 260);
        spill.addColorStop(0, haunted ? "rgba(251, 191, 36, 0.28)" : "rgba(254, 243, 199, 0.35)");
        spill.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = spill;
        ctx.fillRect(360, 520, 360, 620);
      }
      const corridorLeafW = Math.max(26, 220 * Math.cos(openAmt * Math.PI * 0.44));
      fillStrokeRect(ctx, 430, 560, corridorLeafW, 520, haunted ? "#29201b" : "#78350f", stroke, 5);
      // Recessed door panel & brass knob
      if (corridorLeafW > 60) {
        fillStrokeRect(ctx, 448, 595, corridorLeafW - 36, 175, "rgba(0,0,0,0.16)", stroke, 3, 4);
        fillStrokeRect(ctx, 448, 805, corridorLeafW - 36, 220, "rgba(0,0,0,0.16)", stroke, 3, 4);
      }
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(430 + corridorLeafW - 22, 825, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Overhead corridor lights
      const flick = haunted ? (Math.sin(t * 24) > 0.72 ? 0.25 : 0.85) : 0.9;
      ctx.fillStyle = `rgba(254, 240, 138, ${flick})`;
      ctx.fillRect(465, 240, 150, 24);
      ctx.fillRect(495, 420, 90, 16);
      // Perspective doorframes along left/right walls
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.strokeRect(110, 440, 130, 680);
      ctx.strokeRect(840, 440, 130, 680);
      if (haunted) {
        // Cracks / cobweb hint
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(340, 380); ctx.lineTo(390, 460); ctx.lineTo(360, 520);
        ctx.stroke();
      }
      break;
    }

    case "elevator_lobby":
    case "elevator_interior": {
      const inside = sceneName === "elevator_interior";
      drawInteriorShell(ctx, dark ? "#1e293b" : "#cbd5e1", dark ? "#0f172a" : "#94a3b8", dark ? "#111827" : "#475569", stroke, dark);
      // Metallic sliding elevator doors (slide apart smoothly when doorOpen > 0)
      const doorH = FLOOR_Y - 440;
      fillStrokeRect(ctx, 270, 360, 540, doorH, "#05070c", stroke, 6, 6);
      const slide = openAmt * 210;
      const halfW = Math.max(36, 270 - slide);
      fillStrokeRect(ctx, 270, 360, halfW, doorH, dark ? "#334155" : "#94a3b8", stroke, 5);
      fillStrokeRect(ctx, 810 - halfW, 360, halfW, doorH, dark ? "#334155" : "#94a3b8", stroke, 5);
      // Floor indicator LED
      fillStrokeRect(ctx, 440, 270, 200, 64, "#090d16", stroke, 4, 8);
      ctx.fillStyle = dark ? "#ef4444" : "#22c55e";
      ctx.font = "700 38px Kanit, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(inside ? "13 ▼" : "G ▲", 540, 316);
      ctx.textAlign = "left";
      break;
    }

    case "classroom": {
      drawInteriorShell(ctx, "#fef9ef", "#f1e4cc", "#c9a679", stroke, dark, { wainscot: true });
      // Green chalkboard
      fillStrokeRect(ctx, 140, 280, 800, 410, "#14532d", "#78350f", 12, 8);
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "600 34px Kanit, sans-serif";
      ctx.fillText("1 + 1 = 2", 210, 410);
      ctx.fillText("บทเรียนวันนี้", 210, 475);
      // Wall clock
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(540, 190, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(540, 190); ctx.lineTo(540, 162); ctx.moveTo(540, 190); ctx.lineTo(564, 196); ctx.stroke();
      break;
    }

    case "cafe_shop": {
      drawInteriorShell(ctx, "#fef3c7", "#e7d3b0", "#9a6f47", stroke, dark, { wainscot: true });
      drawWindow(ctx, 110, 290, 310, 380, stroke, dark);
      // Menu chalkboard
      fillStrokeRect(ctx, 500, 270, 470, 310, "#1f2937", "#78350f", 10, 10);
      ctx.fillStyle = "#fde68a";
      ctx.font = "700 38px Kanit, sans-serif";
      ctx.fillText("CAFE MENU", 560, 345);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "400 28px Kanit, sans-serif";
      ctx.fillText("• Espresso   65฿", 560, 410);
      ctx.fillText("• Thai Tea   55฿", 560, 465);
      ctx.fillText("• Croissant  70฿", 560, 520);
      // Pendant lamps with warm light cones + wall shelf & potted plants
      for (const lx of [280, 540, 800]) {
        ctx.strokeStyle = stroke; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, 175); ctx.stroke();
        const cone = ctx.createLinearGradient(lx, 205, lx, 620);
        cone.addColorStop(0, "rgba(254, 240, 138, 0.26)");
        cone.addColorStop(1, "rgba(254, 240, 138, 0)");
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(lx - 26, 205); ctx.lineTo(lx + 26, 205);
        ctx.lineTo(lx + 125, 620); ctx.lineTo(lx - 125, 620);
        ctx.closePath(); ctx.fill();
        fillStrokeRect(ctx, lx - 36, 175, 72, 34, "#f59e0b", stroke, 4, 14);
      }
      drawWallShelf2D(ctx, 515, 680, 420, stroke);
      drawPottedPlant2D(ctx, 115, FLOOR_Y - 76, stroke, 1.35);
      drawPottedPlant2D(ctx, 965, FLOOR_Y - 76, stroke, 1.25);
      break;
    }

    case "hospital_room": {
      drawInteriorShell(ctx, "#f0f9ff", "#e0f2fe", "#cbd5e1", stroke, dark);
      drawWindow(ctx, 640, 270, 320, 360, stroke, dark);
      // Medical cross & wall rail
      fillStrokeRect(ctx, 0, 740, CANVAS_W, 24, "#94a3b8", stroke, 3);
      fillStrokeRect(ctx, 180, 320, 130, 130, "#ffffff", stroke, 4, 14);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(232, 344, 26, 82);
      ctx.fillRect(204, 372, 82, 26);
      break;
    }

    case "detective_office":
    case "office":
    case "police_station":
    case "library": {
      const isDet = sceneName === "detective_office";
      const isLib = sceneName === "library";
      drawInteriorShell(ctx, dark ? "#1e293b" : "#ede9fe", dark ? "#0f172a" : "#dbeafe", dark ? "#111827" : "#a88b6b", stroke, dark, { wainscot: true });
      drawWindow(ctx, 660, 260, 300, 390, stroke, dark);
      if (isDet || sceneName === "police_station") {
        // Cork evidence board
        fillStrokeRect(ctx, 110, 280, 460, 340, "#b45309", "#451a03", 10, 8);
        fillStrokeRect(ctx, 150, 320, 110, 90, "#fef9c3", stroke, 3);
        fillStrokeRect(ctx, 360, 350, 130, 95, "#f8fafc", stroke, 3);
        fillStrokeRect(ctx, 240, 465, 110, 85, "#fee2e2", stroke, 3);
        ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(205, 365); ctx.lineTo(425, 395); ctx.lineTo(295, 505); ctx.stroke();
      } else if (isLib) {
        // Tall bookshelves
        for (const bx of [90, 360]) {
          fillStrokeRect(ctx, bx, 250, 230, FLOOR_Y - 330, "#78350f", stroke, 5, 6);
          for (let sy = 340; sy < FLOOR_Y - 120; sy += 130) {
            fillStrokeRect(ctx, bx + 12, sy, 206, 16, "#451a03", stroke, 3);
            const colors = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6"];
            for (let b = 0; b < 6; b++) {
              fillStrokeRect(ctx, bx + 20 + b * 31, sy - 76, 26, 76, colors[(b + bx) % colors.length], stroke, 2, 3);
            }
          }
        }
      }
      break;
    }

    case "convenience_store": {
      drawInteriorShell(ctx, "#f8fafc", "#e2e8f0", "#cbd5e1", stroke, dark);
      // Striped banner
      fillStrokeRect(ctx, 0, 180, CANVAS_W, 44, "#16a34a", stroke, 3);
      fillStrokeRect(ctx, 0, 224, CANVAS_W, 34, "#f97316", stroke, 3);
      fillStrokeRect(ctx, 0, 258, CANVAS_W, 24, "#ef4444", stroke, 3);
      // Chiller shelves
      fillStrokeRect(ctx, 110, 340, 860, 560, "#bae6fd", stroke, 6, 12);
      for (let sy = 450; sy <= 780; sy += 110) {
        fillStrokeRect(ctx, 124, sy, 832, 14, "#475569", stroke, 3);
      }
      break;
    }

    case "street":
    case "alley":
    case "town_square":
    case "city_skyline":
    case "city_welcome_sign": {
      drawSkyBackdrop(ctx, pal.skyTop, pal.skyBot, dark ? "#1f2937" : "#64748b", stroke, dark);
      // City skyline silhouettes
      const buildings = [
        [20, 480, 160, 700, "#475569"],
        [190, 360, 190, 820, "#334155"],
        [395, 430, 175, 750, "#475569"],
        [585, 310, 210, 870, "#1e293b"],
        [810, 450, 240, 730, "#334155"],
      ];
      for (const [bx, by, bw, bh, col] of buildings) {
        fillStrokeRect(ctx, bx, by, bw, bh, dark ? "#111827" : col, stroke, 4);
        // Lit windows
        ctx.fillStyle = dark ? "#fde047" : "rgba(224, 242, 254, 0.7)";
        for (let wy = by + 34; wy < FLOOR_Y - 120; wy += 62) {
          for (let wx = bx + 22; wx < bx + bw - 34; wx += 44) {
            ctx.fillRect(wx, wy, 24, 34);
          }
        }
      }
      drawRoadStrip(ctx, stroke, dark, sceneName === "city_skyline" ? 4 : 2);
      if (sceneName === "city_welcome_sign") {
        drawWelcomeSign(ctx, "กรุงเทพมหานคร", "BANGKOK METROPOLIS", stroke, dark);
      }
      break;
    }

    case "isaan_rice_field":
    case "isaan_road":
    case "isaan_welcome_sign":
    case "haunted_house_isaan": {
      const haunted = sceneName === "haunted_house_isaan";
      drawSkyBackdrop(
        ctx,
        haunted ? "#090d16" : pal.skyTop,
        haunted ? "#1e293b" : pal.skyBot,
        haunted ? "#14261c" : "#65a30d",
        stroke,
        dark || haunted
      );
      drawDistantHills(ctx, FLOOR_Y - 90, dark || haunted ? "#0f1f18" : "#4d7c0f", dark || haunted ? "#14291e" : "#65a30d");
      // Rice field lines
      ctx.strokeStyle = dark || haunted ? "rgba(74, 222, 128, 0.14)" : "rgba(254, 240, 138, 0.35)";
      ctx.lineWidth = 4;
      for (let rx = 80; rx < CANVAS_W; rx += 90) {
        ctx.beginPath(); ctx.moveTo(rx, FLOOR_Y - 60); ctx.lineTo(rx - 70, CANVAS_H); ctx.stroke();
      }
      if (sceneName === "isaan_road") {
        drawRoadStrip(ctx, stroke, dark, 2);
      } else if (sceneName === "isaan_welcome_sign") {
        drawWelcomeSign(ctx, "ยินดีต้อนรับสู่อีสาน", "WELCOME TO ISAAN", stroke, dark);
      } else if (haunted) {
        // Traditional Thai wooden stilt house silhouette
        fillStrokeRect(ctx, 290, FLOOR_Y - 360, 500, 220, "#29201b", stroke, 5);
        // Stilts
        for (const sx of [320, 460, 620, 750]) {
          fillStrokeRect(ctx, sx, FLOOR_Y - 140, 22, 100, "#1c1917", stroke, 4);
        }
        // Steep Thai gable roof
        ctx.fillStyle = "#1c1917";
        ctx.beginPath();
        ctx.moveTo(230, FLOOR_Y - 350);
        ctx.lineTo(540, FLOOR_Y - 560);
        ctx.lineTo(850, FLOOR_Y - 350);
        ctx.closePath();
        ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 6; ctx.stroke();
        // Glowing spooky window
        fillStrokeRect(ctx, 490, FLOOR_Y - 290, 100, 110, "rgba(251, 191, 36, 0.55)", stroke, 4);
      }
      break;
    }

    case "mor_lam_stage": {
      drawSkyBackdrop(ctx, "#090418", "#1e103d", "#18181b", stroke, true);
      // Truss & colorful stage lights
      fillStrokeRect(ctx, 80, 230, 920, 34, "#334155", stroke, 4);
      fillStrokeRect(ctx, 80, 230, 32, FLOOR_Y - 290, "#334155", stroke, 4);
      fillStrokeRect(ctx, 968, 230, 32, FLOOR_Y - 290, "#334155", stroke, 4);
      const bulbColors = ["#ef4444", "#f59e0b", "#22c55e", "#06b6d4", "#ec4899"];
      for (let i = 0; i < 9; i++) {
        const bx = 150 + i * 96;
        const col = bulbColors[(i + Math.floor(t * 4)) % bulbColors.length];
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(bx, 272, 18, 0, Math.PI * 2); ctx.fill();
        // Light beam
        ctx.fillStyle = `${col}26`;
        ctx.beginPath();
        ctx.moveTo(bx - 12, 276); ctx.lineTo(bx + 12, 276);
        ctx.lineTo(bx + 110, FLOOR_Y); ctx.lineTo(bx - 110, FLOOR_Y);
        ctx.closePath(); ctx.fill();
      }
      // LED Backdrop Banner
      fillStrokeRect(ctx, 180, 340, 720, 220, "#312e81", "#f472b6", 6, 14);
      ctx.fillStyle = "#fde047";
      ctx.font = "800 58px Kanit, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("หมอลำซิ่ง LIVE!", 540, 470);
      ctx.textAlign = "left";
      break;
    }

    case "rmuti_campus": {
      drawSkyBackdrop(ctx, pal.skyTop, pal.skyBot, dark ? "#14532d" : "#86efac", stroke, dark);
      // Campus main building
      fillStrokeRect(ctx, 140, FLOOR_Y - 460, 800, 400, dark ? "#1e293b" : "#f8fafc", stroke, 5, 10);
      fillStrokeRect(ctx, 140, FLOOR_Y - 460, 800, 68, "#ea580c", stroke, 4);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 38px Kanit, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("RMUTI CAMPUS", 540, FLOOR_Y - 414);
      ctx.textAlign = "left";
      for (let wx = 200; wx <= 800; wx += 150) {
        drawWindow(ctx, wx, FLOOR_Y - 350, 95, 110, stroke, dark);
      }
      break;
    }

    case "forest":
    case "forest_camp":
    case "park": {
      drawSkyBackdrop(ctx, pal.skyTop, pal.skyBot, dark ? "#0f2419" : "#4ade80", stroke, dark);
      drawDistantHills(ctx, FLOOR_Y - 80, dark ? "#0c1f17" : "#15803d", dark ? "#112b1f" : "#22c55e");
      // Background tree silhouettes
      for (const [tx, ts] of [[120, 1.1], [310, 0.9], [770, 0.95], [960, 1.15]]) {
        fillStrokeRect(ctx, tx - 18 * ts, FLOOR_Y - 290 * ts, 36 * ts, 240 * ts, dark ? "#1c1917" : "#78350f", stroke, 4);
        ctx.fillStyle = dark ? "#064e3b" : "#16a34a";
        ctx.strokeStyle = stroke; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(tx, FLOOR_Y - 340 * ts, 105 * ts, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      if (sceneName === "forest_camp") {
        // Campfire glow
        const glow = ctx.createRadialGradient(540, FLOOR_Y - 40, 15, 540, FLOOR_Y - 40, 260);
        glow.addColorStop(0, "rgba(251, 146, 60, 0.55)");
        glow.addColorStop(1, "rgba(251, 146, 60, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(540, FLOOR_Y - 40, 260, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }

    case "beach": {
      drawSkyBackdrop(ctx, pal.skyTop, pal.skyBot, "#fde68a", stroke, dark);
      // Ocean strip
      fillStrokeRect(ctx, 0, FLOOR_Y - 220, CANVAS_W, 170, dark ? "#0c4a6e" : "#0ea5e9", stroke, 4);
      // Waves
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 5;
      for (let wy = FLOOR_Y - 170; wy <= FLOOR_Y - 80; wy += 45) {
        ctx.beginPath();
        for (let wx = 0; wx <= CANVAS_W; wx += 90) {
          ctx.quadraticCurveTo(wx + 45, wy - 14 + Math.sin(t * 2 + wx) * 4, wx + 90, wy);
        }
        ctx.stroke();
      }
      break;
    }

    case "rooftop": {
      drawSkyBackdrop(ctx, pal.skyTop, pal.skyBot, dark ? "#1e293b" : "#94a3b8", stroke, dark);
      // Safety railing
      fillStrokeRect(ctx, 0, FLOOR_Y - 180, CANVAS_W, 14, "#64748b", stroke, 3);
      for (let rx = 60; rx < CANVAS_W; rx += 120) {
        fillStrokeRect(ctx, rx, FLOOR_Y - 180, 12, 120, "#64748b", stroke, 3);
      }
      break;
    }

    case "bedroom":
    case "living_room":
    case "kitchen":
    case "bathroom":
    case "attic":
    case "basement":
    case "desk":
    case "room":
    default: {
      const isDim = sceneName === "attic" || sceneName === "basement";
      drawInteriorShell(
        ctx,
        isDim ? "#1e293b" : pal.wallTop,
        isDim ? "#0f172a" : pal.wallBot,
        isDim ? "#1f2937" : pal.floor,
        stroke,
        dark || isDim,
        { wainscot: sceneName === "living_room" || sceneName === "bedroom" }
      );
      if (sceneName !== "basement") {
        drawWindow(ctx, 640, 260, 300, 360, stroke, dark || isDim);
      }
      if (sceneName === "kitchen") {
        // Upper kitchen cabinets + backsplash tiles
        fillStrokeRect(ctx, 90, 250, 440, 200, "#f8fafc", stroke, 5, 8);
        ctx.beginPath(); ctx.moveTo(310, 250); ctx.lineTo(310, 450); ctx.stroke();
      } else if (sceneName === "bathroom") {
        // Mirror
        fillStrokeRect(ctx, 180, 280, 280, 360, "#bae6fd", stroke, 6, 20);
      } else if (sceneName === "room" || sceneName === "living_room" || sceneName === "bedroom") {
        // Architectural wall door flush on left baseboard wall (swings open when doorOpen > 0)
        const dTop = FLOOR_Y - 520;
        const dH = 440;
        fillStrokeRect(ctx, 98, dTop - 14, 214, dH + 14, dark ? "#1e293b" : "#451a03", stroke, 5, 6);
        fillStrokeRect(ctx, 112, dTop, 186, dH, dark ? "#05070c" : "#1c1917", stroke, 4);
        const leafW = Math.max(24, 186 * Math.cos(openAmt * Math.PI * 0.44));
        fillStrokeRect(ctx, 112, dTop, leafW, dH, dark ? "#3f2b20" : "#92400e", stroke, 5);
        if (leafW > 60) {
          fillStrokeRect(ctx, 128, dTop + 30, leafW - 32, 145, "rgba(0,0,0,0.14)", stroke, 3, 4);
          fillStrokeRect(ctx, 128, dTop + 205, leafW - 32, 185, "rgba(0,0,0,0.14)", stroke, 3, 4);
        }
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(112 + leafW - 18, dTop + 230, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Framed wall art center-left + wall shelf + potted plant
        fillStrokeRect(ctx, 355, 310, 230, 195, dark ? "#1e293b" : "#fef3c7", "#78350f", 10, 8);
        ctx.fillStyle = pal.accent;
        ctx.beginPath(); ctx.arc(470, 408, 48, 0, Math.PI * 2); ctx.fill();
        drawWallShelf2D(ctx, 355, 620, 240, stroke);
        drawPottedPlant2D(ctx, 945, FLOOR_Y - 76, stroke, 1.3);
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Draw a 2D cel-shaded prop at (x, y) bottom-center.
 * Returns { x, y, w, h } bounding box in canvas pixels.
 */
export function drawProp2D(ctx, prop = {}, opts = {}) {
  const {
    x = 540,
    y = FLOOR_Y,
    scale = 1.0,
    styleMode = "2d-sketch",
    doorOpen = 0,
    facingDir = 1,
    t = 0,
  } = opts;
  const type = prop.type || prop.rendererType || "crate";
  const dark = styleMode === "2d-atmos";
  const stroke = dark ? "#070a12" : "#1c1917";
  const s = Number(scale ?? 1.0);
  const flip = facingDir < 0 ? -1 : 1;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s * flip, s);

  let bw = 160;
  let bh = 160;

  switch (type) {
    case "desk":
    case "school_desk":
    case "table":
    case "beer_table":
    case "counter": {
      const w = type === "counter" ? 320 : 240;
      const h = type === "counter" ? 175 : 145;
      bw = w; bh = h;
      fillStrokeRect(ctx, -w / 2, -h, w, 24, "#b45309", stroke, 4, 6);
      fillStrokeRect(ctx, -w / 2 + 16, -h + 24, 18, h - 24, "#78350f", stroke, 4);
      fillStrokeRect(ctx, w / 2 - 34, -h + 24, 18, h - 24, "#78350f", stroke, 4);
      if (type === "counter") {
        fillStrokeRect(ctx, -w / 2 + 10, -h + 24, w - 20, h - 24, "#92400e", stroke, 4);
      }
      break;
    }

    case "chair":
    case "bench": {
      const w = type === "bench" ? 260 : 110;
      bw = w; bh = 155;
      fillStrokeRect(ctx, -w / 2, -155, w, 65, "#92400e", stroke, 4, 8);
      fillStrokeRect(ctx, -w / 2 - 6, -90, w + 12, 20, "#b45309", stroke, 4, 6);
      fillStrokeRect(ctx, -w / 2 + 10, -70, 14, 70, "#451a03", stroke, 4);
      fillStrokeRect(ctx, w / 2 - 24, -70, 14, 70, "#451a03", stroke, 4);
      break;
    }

    case "sofa": {
      bw = 320; bh = 175;
      fillStrokeRect(ctx, -150, -175, 300, 105, "#3b82f6", stroke, 5, 18);
      fillStrokeRect(ctx, -160, -90, 320, 68, "#2563eb", stroke, 5, 14);
      fillStrokeRect(ctx, -165, -135, 36, 110, "#1d4ed8", stroke, 5, 12);
      fillStrokeRect(ctx, 129, -135, 36, 110, "#1d4ed8", stroke, 5, 12);
      fillStrokeRect(ctx, -140, -22, 18, 22, "#451a03", stroke, 3);
      fillStrokeRect(ctx, 122, -22, 18, 22, "#451a03", stroke, 3);
      break;
    }

    case "bed":
    case "hospital_bed": {
      bw = 320; bh = 165;
      const sheet = type === "hospital_bed" ? "#e0f2fe" : "#fca5a5";
      fillStrokeRect(ctx, -160, -165, 28, 165, "#64748b", stroke, 4, 6);
      fillStrokeRect(ctx, 132, -110, 28, 110, "#64748b", stroke, 4, 6);
      fillStrokeRect(ctx, -140, -100, 280, 66, sheet, stroke, 4, 12);
      fillStrokeRect(ctx, -132, -124, 76, 30, "#ffffff", stroke, 4, 12);
      break;
    }

    case "door":
    case "doorframe":
    case "interactive_door": {
      bw = 190; bh = 370;
      const open = Math.max(0, Math.min(1, Number(doorOpen || 0)));
      // Frame + dark interior behind door
      fillStrokeRect(ctx, -95, -370, 190, 370, "#451a03", stroke, 6, 8);
      fillStrokeRect(ctx, -80, -355, 160, 355, "#090d16", stroke, 4);
      // Swinging leaf (foreshortened width as door opens)
      const leafW = Math.max(24, 160 * Math.cos(open * Math.PI * 0.44));
      fillStrokeRect(ctx, -80, -355, leafW, 355, "#92400e", stroke, 5);
      // Knob
      ctx.fillStyle = "#fbbf24";
      ctx.strokeStyle = stroke; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(-80 + leafW - 18, -175, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      break;
    }

    case "laptop":
    case "monitor": {
      bw = 110; bh = 85;
      fillStrokeRect(ctx, -52, -82, 104, 66, "#1e293b", stroke, 4, 6);
      fillStrokeRect(ctx, -44, -74, 88, 50, "#38bdf8", stroke, 2, 4);
      fillStrokeRect(ctx, -60, -16, 120, 14, "#94a3b8", stroke, 4, 4);
      break;
    }

    case "lamp":
    case "streetlamp": {
      const tall = type === "streetlamp";
      bw = 90; bh = tall ? 430 : 210;
      fillStrokeRect(ctx, -8, -bh + 40, 16, bh - 40, "#334155", stroke, 4);
      fillStrokeRect(ctx, -38, -bh, 76, 48, "#fde047", stroke, 4, 12);
      const glow = ctx.createRadialGradient(0, -bh + 24, 10, 0, -bh + 24, tall ? 180 : 120);
      glow.addColorStop(0, "rgba(254, 240, 138, 0.45)");
      glow.addColorStop(1, "rgba(254, 240, 138, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, -bh + 24, tall ? 180 : 120, 0, Math.PI * 2); ctx.fill();
      break;
    }

    case "tree": {
      bw = 220; bh = 360;
      fillStrokeRect(ctx, -22, -190, 44, 190, "#78350f", stroke, 5);
      ctx.fillStyle = dark ? "#065f46" : "#16a34a";
      ctx.strokeStyle = stroke; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -255, 86, 0, Math.PI * 2);
      ctx.arc(-58, -210, 62, 0, Math.PI * 2);
      ctx.arc(58, -210, 62, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      break;
    }

    case "house":
    case "building":
    case "apartment":
    case "shopfront": {
      bw = 300; bh = 340;
      fillStrokeRect(ctx, -140, -240, 280, 240, dark ? "#334155" : "#fef3c7", stroke, 5, 6);
      if (type === "house") {
        ctx.fillStyle = "#b91c1c";
        ctx.beginPath(); ctx.moveTo(-165, -235); ctx.lineTo(0, -355); ctx.lineTo(165, -235); ctx.closePath();
        ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 5; ctx.stroke();
      }
      fillStrokeRect(ctx, -38, -120, 76, 120, "#78350f", stroke, 4);
      fillStrokeRect(ctx, -110, -195, 58, 58, "#7dd3fc", stroke, 4);
      fillStrokeRect(ctx, 52, -195, 58, 58, "#7dd3fc", stroke, 4);
      break;
    }

    case "car":
    case "civic_car":
    case "racing_pickup":
    case "dek_waen_moto": {
      const moto = type === "dek_waen_moto";
      const pickup = type === "racing_pickup";
      const civic = type === "civic_car";
      bw = moto ? 190 : 330;
      bh = moto ? 125 : 158;
      const bodyCol = prop.color || (pickup ? "#0284c7" : civic ? "#dc2626" : "#3b82f6");
      if (moto) {
        // Chrome loud exhaust + slim racing body + shaved seat + handlebars + gold-rim wheels
        fillStrokeRect(ctx, -84, -46, 68, 12, "#cbd5e1", stroke, 3, 5);
        fillStrokeRect(ctx, -68, -76, 126, 32, bodyCol, stroke, 4, 12);
        fillStrokeRect(ctx, -58, -86, 74, 14, "#111827", stroke, 3, 6);
        // Front fork + handlebars + LED headlight
        ctx.strokeStyle = stroke; ctx.lineWidth = 7; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(46, -28); ctx.lineTo(66, -104); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(52, -104); ctx.lineTo(74, -100); ctx.stroke();
        fillStrokeRect(ctx, 62, -94, 18, 14, "#38bdf8", stroke, 3, 5);
        for (const wx of [-56, 56]) {
          ctx.fillStyle = "#111827"; ctx.strokeStyle = stroke; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(wx, -28, 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#facc15";
          ctx.beginPath(); ctx.arc(wx, -28, 15, 0, Math.PI * 2); ctx.fill();
        }
      } else if (pickup) {
        // Thai street-racing pickup: cab + open rear bed + chrome roll-bar + gold rims
        fillStrokeRect(ctx, -162, -96, 324, 62, bodyCol, stroke, 5, 14);
        fillStrokeRect(ctx, 52, -102, 102, 12, "#111827", stroke, 3, 4); // carbon hood
        fillStrokeRect(ctx, -20, -154, 118, 60, "rgba(186, 230, 253, 0.72)", stroke, 5, 14);
        // Chrome roll-bar in rear pickup bed
        ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 7; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-142, -96); ctx.lineTo(-142, -148); ctx.lineTo(-34, -148); ctx.lineTo(-34, -96); ctx.stroke();
        for (const wx of [-98, 98]) {
          ctx.fillStyle = "#111827"; ctx.strokeStyle = stroke; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(wx, -32, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#facc15";
          ctx.beginPath(); ctx.arc(wx, -32, 17, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // Civic / sedan with translucent cabin + optional Type-R GT spoiler
        fillStrokeRect(ctx, -155, -96, 310, 62, bodyCol, stroke, 5, 16);
        fillStrokeRect(ctx, -92, -150, 178, 60, "rgba(186, 230, 253, 0.72)", stroke, 5, 16);
        if (civic) {
          fillStrokeRect(ctx, -152, -132, 14, 38, "#111827", stroke, 3, 3);
          fillStrokeRect(ctx, -166, -138, 42, 12, bodyCol, stroke, 3, 4);
        }
        for (const wx of [-96, 96]) {
          ctx.fillStyle = "#111827"; ctx.strokeStyle = stroke; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(wx, -32, 32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          if (civic) {
            ctx.fillStyle = "#ef4444";
            ctx.beginPath(); ctx.arc(wx, -32, 16, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      break;
    }

    case "buffalo":
    case "dog":
    case "cat":
    case "bird": {
      const big = type === "buffalo";
      bw = big ? 230 : 110;
      bh = big ? 160 : 90;
      const col = type === "buffalo" ? "#334155" : type === "dog" ? "#d97706" : type === "cat" ? "#f8fafc" : "#38bdf8";
      if (type === "bird") {
        const flap = Math.sin(t * 10) * 14;
        ctx.fillStyle = col; ctx.strokeStyle = stroke; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(0, -45, 36, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-10, -48); ctx.lineTo(-42, -72 + flap); ctx.lineTo(12, -52); ctx.fill(); ctx.stroke();
      } else {
        const w = big ? 170 : 88;
        const h = big ? 92 : 48;
        fillStrokeRect(ctx, -w / 2, -h - 42, w, h, col, stroke, 4, 18);
        fillStrokeRect(ctx, -w / 2 + 12, -44, 16, 44, col, stroke, 4);
        fillStrokeRect(ctx, w / 2 - 28, -44, 16, 44, col, stroke, 4);
        ctx.fillStyle = col; ctx.strokeStyle = stroke; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(w / 2 + 10, -h - 24, big ? 34 : 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      break;
    }

    case "speaker_stack":
    case "vending_machine":
    case "bookshelf":
    case "cabinet":
    case "filing_cabinet": {
      bw = 150; bh = 260;
      const col = type === "speaker_stack" ? "#1f2937" : type === "vending_machine" ? "#ef4444" : "#78350f";
      fillStrokeRect(ctx, -75, -260, 150, 260, col, stroke, 5, 10);
      if (type === "speaker_stack") {
        ctx.fillStyle = "#0f172a"; ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, -185, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, -78, 52, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      break;
    }

    case "lightbulb": {
      bw = 86; bh = 120;
      ctx.fillStyle = "#fde047"; ctx.strokeStyle = stroke; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, -72, 38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      fillStrokeRect(ctx, -18, -36, 36, 26, "#94a3b8", stroke, 4, 6);
      break;
    }

    case "chart": {
      bw = 180; bh = 140;
      fillStrokeRect(ctx, -90, -140, 180, 140, "#ffffff", stroke, 4, 10);
      fillStrokeRect(ctx, -64, -68, 28, 56, "#3b82f6", stroke, 3);
      fillStrokeRect(ctx, -14, -96, 28, 84, "#22c55e", stroke, 3);
      fillStrokeRect(ctx, 36, -120, 28, 108, "#f59e0b", stroke, 3);
      break;
    }

    case "speech_bubble": {
      bw = 210; bh = 110;
      fillStrokeRect(ctx, -105, -110, 210, 86, "#ffffff", stroke, 4, 24);
      break;
    }

    case "coin":
    case "jar":
    case "clock": {
      bw = 96; bh = 96;
      ctx.fillStyle = type === "coin" ? "#facc15" : "#f8fafc";
      ctx.strokeStyle = stroke; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, -48, 42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      break;
    }

    case "crate":
    case "barrel":
    case "pedestal_object":
    default: {
      bw = 110; bh = 110;
      fillStrokeRect(ctx, -55, -110, 110, 110, "#b45309", stroke, 4, 8);
      ctx.strokeStyle = stroke; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-55, -110); ctx.lineTo(55, 0); ctx.moveTo(55, -110); ctx.lineTo(-55, 0); ctx.stroke();
      break;
    }
  }

  ctx.restore();
  return {
    x: x - (bw * s) / 2,
    y: y - bh * s,
    w: bw * s,
    h: bh * s,
  };
}

export function drawForegroundEdge2D(ctx, setting, bounds) {
  const edge = getForegroundEdge(setting, bounds, CANVAS_W, CANVAS_H);
  if (!edge) return;

  ctx.save();
  ctx.translate(edge.right ? edge.x + edge.w : edge.x, edge.y + edge.h / 2);
  ctx.scale(edge.right ? -edge.w : edge.w, edge.h / 2);
  const blur = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  blur.addColorStop(0, "rgba(9, 13, 24, 0.38)");
  blur.addColorStop(1, "rgba(9, 13, 24, 0)");
  ctx.globalAlpha *= edge.opacity;
  ctx.fillStyle = blur;
  ctx.fillRect(0, -1, 1, 2);
  ctx.restore();
}

/**
 * Draw lighting grade, atmospheric vignette, and deterministic particle effects.
 */
export function drawAtmosphere2D(ctx, opts = {}) {
  const {
    styleMode = "2d-sketch",
    mood = "calm",
    lighting = null,
    effects = [],
    t = 0,
    seed = 1,
  } = opts;
  const pal = getPalette(mood, styleMode);

  ctx.save();

  // Mood tint wash
  if (pal.tint) {
    ctx.fillStyle = pal.tint;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  // Lighting overlays
  if (lighting === "flicker") {
    const hasPulse = Array.isArray(effects) && effects.includes("vignette-pulse");
    const maxDim = styleMode === "2d-atmos" ? (hasPulse ? 0.10 : 0.16) : (hasPulse ? 0.16 : 0.24);
    const dim = Math.sin(t * 27) > 0.72 ? maxDim : 0.02;
    ctx.fillStyle = `rgba(0, 0, 0, ${dim})`;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  } else if (lighting === "emergency-red") {
    const pulse = 0.14 + 0.14 * Math.sin(t * 6);
    ctx.fillStyle = `rgba(220, 38, 38, ${pulse.toFixed(3)})`;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  } else if (lighting === "candle" || lighting === "warm_desk") {
    const g = ctx.createRadialGradient(540, 960, 80, 540, 960, 760);
    g.addColorStop(0, "rgba(251, 191, 36, 0.16)");
    g.addColorStop(1, "rgba(15, 23, 42, 0.25)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  } else if (lighting === "neon-rim") {
    const g = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
    g.addColorStop(0, "rgba(232, 121, 249, 0.16)");
    g.addColorStop(0.5, "rgba(0, 0, 0, 0)");
    g.addColorStop(1, "rgba(56, 189, 248, 0.16)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  } else if (lighting === "dim-backlit") {
    ctx.fillStyle = "rgba(8, 12, 22, 0.38)";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const halo = ctx.createRadialGradient(540, 860, 40, 540, 860, 540);
    halo.addColorStop(0, "rgba(253, 230, 138, 0.24)");
    halo.addColorStop(0.45, "rgba(125, 211, 252, 0.12)");
    halo.addColorStop(1, "rgba(8, 12, 22, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const vig = ctx.createRadialGradient(540, 920, 320, 540, 960, 1080);
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(4, 7, 14, 0.56)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  // Deterministic effects
  const efList = Array.isArray(effects) ? effects : [];
  for (const ef of efList) {
    const rand = seededRand(seed * 31 + ef.length * 17);
    if (ef === "rain") {
      ctx.strokeStyle = "rgba(186, 230, 253, 0.5)";
      ctx.lineWidth = 3;
      for (let i = 0; i < 65; i++) {
        const rx = ((rand() * CANVAS_W + t * 180) % (CANVAS_W + 100)) - 50;
        const ry = ((rand() * CANVAS_H + t * 1150) % (CANVAS_H + 100)) - 50;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 14, ry + 48); ctx.stroke();
      }
    } else if (ef === "snow") {
      ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
      for (let i = 0; i < 55; i++) {
        const sx = (rand() * CANVAS_W + Math.sin(t * 1.6 + i) * 32 + CANVAS_W) % CANVAS_W;
        const sy = (rand() * CANVAS_H + t * (90 + rand() * 80)) % CANVAS_H;
        ctx.beginPath(); ctx.arc(sx, sy, 3 + rand() * 5, 0, Math.PI * 2); ctx.fill();
      }
    } else if (ef === "warm-dust" || ef === "fireflies") {
      const col = ef === "fireflies" ? "rgba(250, 204, 21, 0.78)" : "rgba(254, 243, 199, 0.45)";
      ctx.fillStyle = col;
      for (let i = 0; i < 28; i++) {
        const px = (rand() * CANVAS_W + Math.sin(t * 0.9 + i * 1.7) * 42 + CANVAS_W) % CANVAS_W;
        const py = (rand() * 1400 + Math.cos(t * 0.7 + i) * 34 + 1400) % 1400;
        ctx.beginPath(); ctx.arc(px, py, 4 + rand() * 4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (ef === "ghost-orbs") {
      // Soft radial glowing spirit orbs (sparse & ethereal, not polka dots)
      for (let i = 0; i < 10; i++) {
        const px = (rand() * CANVAS_W + Math.sin(t * 0.7 + i * 2.1) * 55 + CANVAS_W) % CANVAS_W;
        const py = (220 + rand() * 1050 + Math.cos(t * 0.5 + i) * 40);
        const r = 24 + rand() * 34;
        const pulse = 0.24 + 0.14 * Math.sin(t * 2.2 + i * 1.3);
        const g = ctx.createRadialGradient(px, py, 2, px, py, r);
        g.addColorStop(0, `rgba(186, 230, 253, ${pulse.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(56, 189, 248, ${(pulse * 0.4).toFixed(3)})`);
        g.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
    } else if (ef === "sparkles" || ef === "confetti") {
      const cols = ["#facc15", "#f472b6", "#38bdf8", "#4ade80", "#fb923c"];
      for (let i = 0; i < 42; i++) {
        const px = (rand() * CANVAS_W + Math.sin(t * 2 + i) * 28 + CANVAS_W) % CANVAS_W;
        const py = (rand() * CANVAS_H + t * 240) % CANVAS_H;
        ctx.fillStyle = ef === "sparkles" ? "#fef08a" : cols[i % cols.length];
        ctx.fillRect(px, py, 10, 10);
      }
    } else if (ef === "fog-heavy") {
      const fog = ctx.createLinearGradient(0, FLOOR_Y - 260, 0, CANVAS_H);
      fog.addColorStop(0, "rgba(148, 163, 184, 0)");
      fog.addColorStop(0.55, "rgba(148, 163, 184, 0.34)");
      fog.addColorStop(1, "rgba(15, 23, 42, 0.65)");
      ctx.fillStyle = fog;
      ctx.fillRect(0, FLOOR_Y - 260, CANVAS_W, CANVAS_H - (FLOOR_Y - 260));
    } else if (ef === "lightning") {
      if (Math.sin(t * 17) > 0.94) {
        ctx.fillStyle = "rgba(248, 250, 252, 0.52)";
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }
    } else if (ef === "disco-lights") {
      const cols = ["rgba(236,72,153,0.18)", "rgba(56,189,248,0.18)", "rgba(250,204,21,0.18)"];
      for (let i = 0; i < 3; i++) {
        const x0 = 200 + i * 340;
        const sway = Math.sin(t * 3 + i * 2) * 260;
        ctx.fillStyle = cols[i];
        ctx.beginPath();
        ctx.moveTo(x0, 0); ctx.lineTo(x0 + sway - 130, CANVAS_H); ctx.lineTo(x0 + sway + 130, CANVAS_H);
        ctx.closePath(); ctx.fill();
      }
    } else if (ef === "embers") {
      for (let i = 0; i < 34; i++) {
        const speed = 110 + rand() * 140;
        const px = (rand() * CANVAS_W + Math.sin(t * 1.8 + i * 1.4) * 28 + CANVAS_W) % CANVAS_W;
        const py = ((rand() * CANVAS_H - t * speed) % CANVAS_H + CANVAS_H) % CANVAS_H;
        const r = 2.5 + rand() * 4.5;
        const flicker = 0.55 + 0.45 * Math.sin(t * 4.2 + i * 2.1);
        ctx.fillStyle = `rgba(249, 115, 22, ${(0.28 * flicker).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(px, py, r * 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = i % 3 === 0
          ? `rgba(254, 240, 138, ${(0.9 * flicker).toFixed(3)})`
          : `rgba(251, 146, 60, ${(0.88 * flicker).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
    } else if (ef === "speed-lines") {
      const cx = CANVAS_W * 0.5;
      const cy = 860;
      const rxClear = CANVAS_W * 0.30;
      const ryClear = CANVAS_H * 0.30;
      const rOuter = Math.hypot(CANVAS_W, CANVAS_H) * 0.65;
      for (let i = 0; i < 44; i++) {
        const ang = (i / 44) * Math.PI * 2 + (rand() - 0.5) * 0.07;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const rClear = 1 / Math.hypot(cosA / rxClear, sinA / ryClear);
        const rStart = rClear + rand() * 110 + ((t * 360 + i * 41) % 70);
        const halfSpread = 0.007 + rand() * 0.011;
        const alpha = 0.24 + rand() * 0.28;
        ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cx + cosA * rStart, cy + sinA * rStart);
        ctx.lineTo(cx + Math.cos(ang - halfSpread) * rOuter, cy + Math.sin(ang - halfSpread) * rOuter);
        ctx.lineTo(cx + Math.cos(ang + halfSpread) * rOuter, cy + Math.sin(ang + halfSpread) * rOuter);
        ctx.closePath();
        ctx.fill();
      }
    } else if (ef === "spotlight") {
      const g = ctx.createRadialGradient(540, 820, 140, 540, 820, 920);
      g.addColorStop(0, "rgba(255, 251, 235, 0.12)");
      g.addColorStop(0.38, "rgba(0, 0, 0, 0)");
      g.addColorStop(0.75, "rgba(3, 7, 18, 0.48)");
      g.addColorStop(1, "rgba(3, 7, 18, 0.78)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    } else if (ef === "vignette-pulse") {
      const beat = 0.5 + 0.5 * Math.sin(t * 5.5);
      const midAlpha = 0.06 + 0.07 * beat;
      const edgeAlpha = 0.24 + 0.20 * beat;
      const g = ctx.createRadialGradient(540, 860, 280, 540, 960, 1120);
      g.addColorStop(0, "rgba(0, 0, 0, 0)");
      g.addColorStop(0.55, `rgba(127, 29, 29, ${midAlpha.toFixed(3)})`);
      g.addColorStop(1, `rgba(69, 10, 10, ${edgeAlpha.toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }
  }

  // Style vignette (strong in 2d-atmos, subtle in 2d-sketch)
  const vig = ctx.createRadialGradient(540, 860, 320, 540, 960, 1180);
  if (styleMode === "2d-atmos") {
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(3, 7, 18, 0.72)");
  } else {
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(28, 25, 23, 0.14)");
  }
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Mood-aware foreground depth framing (kept strictly above bottom subtitle safe lane y >= 1340)
  if (["dread", "horror", "tense", "ominous"].includes(mood)) {
    const cornerR = 680;
    const tl = ctx.createRadialGradient(0, 0, 20, 0, 0, cornerR);
    tl.addColorStop(0, "rgba(2, 6, 23, 0.42)");
    tl.addColorStop(1, "rgba(2, 6, 23, 0)");
    ctx.fillStyle = tl;
    ctx.fillRect(0, 0, cornerR, cornerR);

    const tr = ctx.createRadialGradient(CANVAS_W, 0, 20, CANVAS_W, 0, cornerR);
    tr.addColorStop(0, "rgba(2, 6, 23, 0.42)");
    tr.addColorStop(1, "rgba(2, 6, 23, 0)");
    ctx.fillStyle = tr;
    ctx.fillRect(CANVAS_W - cornerR, 0, cornerR, cornerR);
  } else if (mood === "warm" || mood === "playful") {
    const topGlow = ctx.createLinearGradient(0, 0, 0, 520);
    topGlow.addColorStop(0, "rgba(251, 191, 36, 0.14)");
    topGlow.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, CANVAS_W, 520);
  }

  ctx.restore();
}
