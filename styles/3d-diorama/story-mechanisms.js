/**
 * Procedural 3D Story Mechanism Library for `3d-diorama` & `2din3dland`.
 *
 * Implements 4 deterministic, 9:16-readable story mechanisms:
 *   - `sign_board`     : 3D standing/wall sign with CanvasTexture (`title`, `subtitle`, `theme`)
 *   - `counter_board`  : 3D digital readout board (`prefix`, `from`, `to`, `suffix`, `at`, `theme`)
 *   - `bar_compare_3d` : 3D pedestal + animated comparison pillars (`bars`, `maxValue`)
 *   - `debt_stack_3d`  : 3D banknote + coin stack growing/shrinking across `p` (`from`, `to`, `color`, `label`)
 *
 * Safe in headless Node tests without DOM via `typeof document !== "undefined"` guards.
 * CanvasTexture redraws are dirty-keyed so seeking across frames stays fast.
 */

import { NOINK_LAYER } from "./stages.js";

export const STORY_MECHANISM_TYPES = Object.freeze([
  "sign_board",
  "counter_board",
  "bar_compare_3d",
  "debt_stack_3d",
]);

export const STORY_BOARD_THEMES = Object.freeze({
  dark: Object.freeze({
    bg: "#0f172a",
    card: "#1e293b",
    border: "#38bdf8",
    title: "#f8fafc",
    subtitle: "#cbd5e1",
    accent: "#38bdf8",
    frameHex: 0x1e293b,
    trimHex: 0x38bdf8,
    glowHex: 0x38bdf8,
  }),
  light: Object.freeze({
    bg: "#f8fafc",
    card: "#ffffff",
    border: "#1e293b",
    title: "#0f172a",
    subtitle: "#475569",
    accent: "#2563eb",
    frameHex: 0x334155,
    trimHex: 0x2563eb,
    glowHex: 0x60a5fa,
  }),
  green: Object.freeze({
    bg: "#052e16",
    card: "#14532d",
    border: "#4ade80",
    title: "#f0fdf4",
    subtitle: "#bbf7d0",
    accent: "#22c55e",
    frameHex: 0x14532d,
    trimHex: 0x22c55e,
    glowHex: 0x4ade80,
  }),
  red: Object.freeze({
    bg: "#450a0a",
    card: "#7f1d1d",
    border: "#f87171",
    title: "#fef2f2",
    subtitle: "#fecaca",
    accent: "#ef4444",
    frameHex: 0x450a0a,
    trimHex: 0xef4444,
    glowHex: 0xf87171,
  }),
  gold: Object.freeze({
    bg: "#451a03",
    card: "#78350f",
    border: "#fbbf24",
    title: "#fffbeb",
    subtitle: "#fde68a",
    accent: "#facc15",
    frameHex: 0x78350f,
    trimHex: 0xfacc15,
    glowHex: 0xfbbf24,
  }),
});

const FONT_STACK = "'Kanit', 'Noto Sans Thai', 'Segoe UI', sans-serif";

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, 0, 1) : 0;
}

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function smoothstep01(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(x) {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

function resolveTheme(themeName) {
  const key = String(themeName || "dark").toLowerCase();
  return STORY_BOARD_THEMES[key] || STORY_BOARD_THEMES.dark;
}

function resolveBaseScale(scaleSpec) {
  if (Array.isArray(scaleSpec) && scaleSpec.length >= 3) {
    return [
      Number.isFinite(Number(scaleSpec[0])) ? Number(scaleSpec[0]) : 1,
      Number.isFinite(Number(scaleSpec[1])) ? Number(scaleSpec[1]) : 1,
      Number.isFinite(Number(scaleSpec[2])) ? Number(scaleSpec[2]) : 1,
    ];
  }
  const s = Number.isFinite(Number(scaleSpec)) ? Number(scaleSpec) : 1;
  return [s, s, s];
}

function setNodeScale(node, sx, sy = sx, sz = sx) {
  if (!node?.scale) return;
  if (typeof node.scale.set === "function") {
    node.scale.set(sx, sy, sz);
  } else {
    node.scale.x = sx;
    node.scale.y = sy;
    node.scale.z = sz;
  }
}

function markNoInk(node) {
  if (!node) return node;
  node.userData = node.userData || {};
  node.userData.noInk = true;
  if (!node.isLight) {
    node.layers?.set?.(NOINK_LAYER);
  }
  node.castShadow = false;
  node.receiveShadow = false;
  return node;
}

function makeSolidMesh(THREE, geometry, material, { castShadow = true, receiveShadow = true, name = "" } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function makeNoInkMesh(THREE, geometry, material, name = "") {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  markNoInk(mesh);
  return mesh;
}

function makePlaneOrThinBox(THREE, w, h) {
  if (typeof THREE.PlaneGeometry === "function") {
    return new THREE.PlaneGeometry(w, h);
  }
  return new THREE.BoxGeometry(w, h, 0.01);
}

function parseColorValue(colorInput, fallbackHex = 0x38bdf8) {
  if (typeof colorInput === "number" && Number.isFinite(colorInput)) return colorInput;
  if (typeof colorInput === "string") {
    const trimmed = colorInput.trim();
    if (trimmed.startsWith("#")) {
      const hex = trimmed.slice(1);
      const norm = hex.length === 3
        ? hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]
        : hex;
      const parsed = Number.parseInt(norm, 16);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallbackHex;
}

function toCssHex(colorInput, fallback = "#38bdf8") {
  if (typeof colorInput === "string" && colorInput.trim()) return colorInput.trim();
  if (typeof colorInput === "number" && Number.isFinite(colorInput)) {
    return `#${(colorInput >>> 0).toString(16).padStart(6, "0").slice(-6)}`;
  }
  return fallback;
}

function formatNumber(val, decimals = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "0";
  if (decimals <= 0) {
    return Math.round(n).toLocaleString("en-US");
  }
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function detectDecimals(from, to) {
  const hasFrac = (v) => Number.isFinite(Number(v)) && Math.abs(Number(v) - Math.round(Number(v))) > 1e-4;
  return hasFrac(from) || hasFrac(to) ? 1 : 0;
}

function createCanvasSurface(THREE, width, height) {
  if (typeof document === "undefined" || typeof THREE?.CanvasTexture !== "function") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const texture = new THREE.CanvasTexture(canvas);
  if (THREE.SRGBColorSpace !== undefined) {
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  texture.needsUpdate = true;
  return { canvas, ctx, texture };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  const raw = String(text ?? "").trim();
  if (!raw) return [];
  if (typeof ctx.measureText !== "function") return [raw];

  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    if (ctx.measureText(raw).width <= maxWidth) return [raw];
    // Character-level wrap for Thai text without spaces
    const lines = [];
    let current = "";
    for (const ch of raw) {
      const next = current + ch;
      if (current && ctx.measureText(next).width > maxWidth) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines - 1) {
          current += raw.slice(lines.join("").length + 1);
          break;
        }
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
    return lines.slice(0, maxLines);
  }

  const lines = [];
  let line = "";
  for (const w of words) {
    const cand = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(cand).width > maxWidth) {
      lines.push(line);
      line = w;
      if (lines.length >= maxLines - 1) {
        continue;
      }
    } else {
      line = cand;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

/* ============================================================================
 *  PURE DETERMINISTIC EVALUATORS (Node-testable, zero THREE dependency)
 * ============================================================================ */

/**
 * Deterministically evaluate `counter_board` value, formatted string, and pulse at `progress`.
 */
export function evaluateCounterBoardState(spec = {}, progress = 0) {
  const p = clamp01(progress);
  const from = Number.isFinite(Number(spec?.from)) ? Number(spec.from) : 0;
  const to = Number.isFinite(Number(spec?.to)) ? Number(spec.to) : 100;
  const at = clamp01(spec?.at ?? 0.1);
  const defaultEnd = Math.max(at + 0.12, Math.min(0.92, at + 0.65));
  const end = clamp(
    Number.isFinite(Number(spec?.end)) ? Number(spec.end) : defaultEnd,
    Math.min(1, at + 0.02),
    1
  );

  const span = Math.max(0.02, end - at);
  const u = p < at ? 0 : smoothstep01((p - at) / span);
  const value = from + (to - from) * u;
  const decimals = detectDecimals(from, to);
  const formattedNum = formatNumber(value, decimals);
  const prefix = typeof spec?.prefix === "string" ? spec.prefix : "";
  const suffix = typeof spec?.suffix === "string" ? spec.suffix : "";
  const formatted = `${prefix}${formattedNum}${suffix}`;

  // Subtle pulse/glow peaking cleanly around `at`
  const distFromAt = (p - at) / 0.085;
  const pulse = +Math.exp(-distFromAt * distFromAt).toFixed(4);

  return {
    value: +value.toFixed(decimals > 0 ? 2 : 0),
    formatted,
    pulse,
    u: +u.toFixed(6),
    at,
  };
}

/**
 * Deterministically evaluate `bar_compare_3d` pillar heights and labels at `progress`.
 */
export function evaluateBarCompareState(spec = {}, progress = 0) {
  const p = clamp01(progress);
  const rawBars = Array.isArray(spec?.bars) && spec.bars.length > 0
    ? spec.bars.slice(0, 6)
    : [
        { label: "A", value: 100, color: "#ef4444", highlight: false },
        { label: "B", value: 50, color: "#f59e0b", highlight: false },
        { label: "C", value: 10, color: "#22c55e", highlight: true },
      ];

  const parsedBars = rawBars.map((b, idx) => {
    const rawVal = b?.value;
    const numeric = typeof rawVal === "number"
      ? (Number.isFinite(rawVal) ? Math.max(0, rawVal) : 0)
      : Math.max(0, Number.parseFloat(String(rawVal ?? "0").replace(/,/g, "")) || 0);
    const displayValue = typeof b?.displayValue === "string" && b.displayValue.trim()
      ? b.displayValue.trim()
      : typeof rawVal === "string" && rawVal.trim()
        ? rawVal.trim()
        : formatNumber(numeric, detectDecimals(numeric, numeric));
    return {
      label: String(b?.label ?? `Item ${idx + 1}`),
      value: numeric,
      displayValue,
      color: toCssHex(b?.color, idx === 0 ? "#ef4444" : idx === 1 ? "#f59e0b" : "#22c55e"),
      highlight: Boolean(b?.highlight),
    };
  });

  const maxBarVal = parsedBars.reduce((mx, b) => Math.max(mx, b.value), 0);
  const explicitMax = Number(spec?.maxValue);
  const maxValue = Number.isFinite(explicitMax) && explicitMax > 0
    ? explicitMax
    : Math.max(1, maxBarVal);

  const count = parsedBars.length;
  const bars = parsedBars.map((b, idx) => {
    const start = Math.min(0.45, 0.06 + idx * 0.08);
    const end = Math.min(0.95, start + 0.42);
    const rise = p <= start ? 0 : p >= end ? 1 : easeOutCubic((p - start) / Math.max(0.05, end - start));
    const targetRatio = b.value <= 0 ? 0.04 : clamp(b.value / maxValue, 0.06, 1);
    const heightScale = Math.max(0.015, targetRatio * rise);
    return {
      ...b,
      ratio: +targetRatio.toFixed(4),
      rise: +rise.toFixed(6),
      heightScale: +heightScale.toFixed(6),
    };
  });

  return { maxValue, count, bars };
}

/**
 * Deterministically evaluate `debt_stack_3d` level and layer fills at `progress`.
 */
export function evaluateDebtStackState(spec = {}, progress = 0) {
  const p = clamp01(progress);
  const from = Math.max(0, Number.isFinite(Number(spec?.from)) ? Number(spec.from) : 100);
  const to = Math.max(0, Number.isFinite(Number(spec?.to)) ? Number(spec.to) : 25);
  const at = clamp01(spec?.at ?? 0.08);
  const end = clamp(Number.isFinite(Number(spec?.end)) ? Number(spec.end) : 0.9, at + 0.05, 1);
  const u = p < at ? 0 : smoothstep01((p - at) / Math.max(0.02, end - at));

  const maxRef = Math.max(1, Number(spec?.maxValue) || Math.max(from, to));
  const ratioFrom = from <= 0 ? 0 : clamp(from / maxRef, 0.08, 1);
  const ratioTo = to <= 0 ? 0 : clamp(to / maxRef, 0.08, 1);
  const ratio = clamp01(ratioFrom + (ratioTo - ratioFrom) * u);

  const value = from + (to - from) * u;
  const decimals = detectDecimals(from, to);
  const prefix = typeof spec?.prefix === "string" ? spec.prefix : "";
  const suffix = typeof spec?.suffix === "string" ? spec.suffix : "";
  const formatted = `${prefix}${formatNumber(value, decimals)}${suffix}`;

  return {
    value: +value.toFixed(decimals > 0 ? 2 : 0),
    formatted,
    ratio: +ratio.toFixed(6),
    ratioFrom: +ratioFrom.toFixed(4),
    ratioTo: +ratioTo.toFixed(4),
    u: +u.toFixed(6),
    growing: to > from,
  };
}

/**
 * Pure bounding footprint helper for the 4 story mechanisms.
 */
export function getStoryMechanismFootprint(spec = {}) {
  const type = String(spec?.type || "").toLowerCase();
  const pos = Array.isArray(spec?.pos) ? spec.pos : [0, 0, 0];
  const px = Number.isFinite(Number(pos[0])) ? Number(pos[0]) : 0;
  const py = Number.isFinite(Number(pos[1])) ? Number(pos[1]) : 0;
  const pz = Number.isFinite(Number(pos[2])) ? Number(pos[2]) : 0;
  const [rawSx, rawSy, rawSz] = resolveBaseScale(spec?.scale);
  const sx = Math.abs(rawSx);
  const sy = Math.abs(rawSy);
  const sz = Math.abs(rawSz);
  const r4 = (v) => +Number(v).toFixed(4);

  if (type === "sign_board") {
    const isWall = Boolean(spec?.wall) || py > 0.4;
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.74 * sx),
      halfD: r4(0.22 * sz),
      minY: r4(py),
      maxY: r4(py + 1.46 * sy),
      isFloorStanding: !isWall,
    };
  }

  if (type === "counter_board") {
    const isFloating = py > 0.4;
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.68 * sx),
      halfD: r4(0.22 * sz),
      minY: r4(py),
      maxY: r4(py + 1.38 * sy),
      isFloorStanding: !isFloating,
    };
  }

  if (type === "bar_compare_3d") {
    const count = clampInt(Array.isArray(spec?.bars) && spec.bars.length ? spec.bars.length : 3, 1, 6, 3);
    const pedestalW = Math.max(1.16, count * 0.46 + 0.26);
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4((pedestalW * 0.5 + 0.04) * sx),
      halfD: r4(0.32 * sz),
      minY: r4(py),
      maxY: r4(py + 1.48 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "debt_stack_3d") {
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.52 * sx),
      halfD: r4(0.36 * sz),
      minY: r4(py),
      maxY: r4(py + 1.32 * sy),
      isFloorStanding: true,
    };
  }

  return null;
}

/**
 * Pure world-space socket coordinates for the 4 story mechanisms.
 */
export function getStoryMechanismSockets(spec = {}) {
  const fp = getStoryMechanismFootprint(spec);
  if (!fp) return null;

  const pos = Array.isArray(spec?.pos) ? spec.pos : [0, 0, 0];
  const px = Number.isFinite(Number(pos[0])) ? Number(pos[0]) : 0;
  const py = Number.isFinite(Number(pos[1])) ? Number(pos[1]) : 0;
  const pz = Number.isFinite(Number(pos[2])) ? Number(pos[2]) : 0;
  const rotY = Array.isArray(spec?.rot) && Number.isFinite(Number(spec.rot[1])) ? Number(spec.rot[1]) : 0;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const [sx, sy, sz] = resolveBaseScale(spec?.scale);
  const r4 = (v) => +Number(v).toFixed(4);
  const midY = (fp.maxY - fp.minY) * 0.5 / Math.max(0.01, sy);
  const topY = (fp.maxY - fp.minY) / Math.max(0.01, sy);
  const localHalfW = fp.halfW / Math.max(0.01, sx);

  const toWorld = (lx, ly, lz) => {
    const sxL = lx * sx;
    const syL = ly * sy;
    const szL = lz * sz;
    return [
      r4(px + sxL * cosY + szL * sinY),
      r4(py + syL),
      r4(pz - sxL * sinY + szL * cosY),
    ];
  };

  return {
    in: toWorld(-localHalfW, midY, 0),
    out: toWorld(localHalfW, midY, 0),
    top: toWorld(0, topY, 0),
    center: toWorld(0, midY, 0),
  };
}

/* ============================================================================
 *  CANVAS DRAWING HELPERS
 * ============================================================================ */

function drawSignBoardCanvas(ctx, w, h, title, subtitle, themeKey) {
  const theme = resolveTheme(themeKey);
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = theme.card;
  drawRoundedRectPath(ctx, 14, 14, w - 28, h - 28, 18);
  ctx.fill();

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 14, 14, w - 28, h - 28, 18);
  ctx.stroke();

  // Top accent bar
  ctx.fillStyle = theme.accent;
  drawRoundedRectPath(ctx, 36, 28, w - 72, 10, 5);
  ctx.fill();

  // Title text (up to 2 lines, auto-sized for Thai legibility)
  const titleStr = String(title || "SIGN BOARD");
  const subStr = String(subtitle || "");
  let titleSize = titleStr.length > 22 ? 40 : titleStr.length > 14 ? 46 : 54;
  ctx.font = `800 ${titleSize}px ${FONT_STACK}`;
  const titleLines = wrapTextLines(ctx, titleStr, w - 84, 2);
  if (titleLines.length > 1 && titleSize > 42) {
    titleSize = 42;
    ctx.font = `800 ${titleSize}px ${FONT_STACK}`;
  }

  ctx.fillStyle = theme.title;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const hasSub = subStr.length > 0;
  const baseCenterY = hasSub ? (titleLines.length > 1 ? 112 : 126) : h * 0.52;
  const lineH = titleSize * 1.24;
  titleLines.forEach((ln, i) => {
    const ly = baseCenterY + (i - (titleLines.length - 1) * 0.5) * lineH;
    ctx.fillText(ln, w * 0.5, ly);
  });

  if (hasSub) {
    const subSize = subStr.length > 28 ? 26 : 32;
    ctx.font = `600 ${subSize}px ${FONT_STACK}`;
    ctx.fillStyle = theme.subtitle;
    const subLines = wrapTextLines(ctx, subStr, w - 92, 2);
    subLines.forEach((ln, i) => {
      ctx.fillText(ln, w * 0.5, 224 + i * (subSize * 1.2));
    });
  }
}

function drawCounterBoardCanvas(ctx, w, h, label, formatted, progressRatio, themeKey) {
  const theme = resolveTheme(themeKey);
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = theme.card;
  drawRoundedRectPath(ctx, 14, 14, w - 28, h - 28, 18);
  ctx.fill();

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 14, 14, w - 28, h - 28, 18);
  ctx.stroke();

  if (label) {
    ctx.fillStyle = theme.subtitle;
    ctx.font = `700 30px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(label), w * 0.5, 62);
  }

  const len = formatted.length;
  const numSize = len > 12 ? 62 : len > 9 ? 74 : 90;
  ctx.font = `900 ${numSize}px ${FONT_STACK}`;
  ctx.fillStyle = theme.title;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(formatted, w * 0.5, label ? 168 : h * 0.48);

  // Clean progress bar footer
  const barX = 48;
  const barY = h - 54;
  const barW = w - 96;
  ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
  drawRoundedRectPath(ctx, barX, barY, barW, 14, 7);
  ctx.fill();

  const fillW = Math.max(12, Math.round(barW * clamp01(progressRatio)));
  ctx.fillStyle = theme.accent;
  drawRoundedRectPath(ctx, barX, barY, fillW, 14, 7);
  ctx.fill();
}

function drawBarBadgeCanvas(ctx, w, h, valueText, labelText, accentCss, highlight) {
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = highlight ? "#14532d" : "#0f172a";
  drawRoundedRectPath(ctx, 6, 6, w - 12, h - 12, 16);
  ctx.fill();

  ctx.strokeStyle = highlight ? "#4ade80" : accentCss;
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 6, 6, w - 12, h - 12, 16);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const valSize = valueText.length > 8 ? 34 : 42;
  ctx.font = `900 ${valSize}px ${FONT_STACK}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(valueText, w * 0.5, h * 0.38);

  const lblSize = labelText.length > 10 ? 22 : 26;
  ctx.font = `700 ${lblSize}px ${FONT_STACK}`;
  ctx.fillStyle = highlight ? "#bbf7d0" : "#cbd5e1";
  ctx.fillText(labelText, w * 0.5, h * 0.74);
}

function drawDebtPlaqueCanvas(ctx, w, h, label, formatted, accentCss) {
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = "#0f172a";
  drawRoundedRectPath(ctx, 8, 8, w - 16, h - 16, 14);
  ctx.fill();

  ctx.strokeStyle = accentCss;
  ctx.lineWidth = 5;
  drawRoundedRectPath(ctx, 8, 8, w - 16, h - 16, 14);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (label) {
    ctx.font = `700 26px ${FONT_STACK}`;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(String(label), w * 0.5, 42);
  }
  const size = formatted.length > 10 ? 44 : 52;
  ctx.font = `900 ${size}px ${FONT_STACK}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(formatted, w * 0.5, label ? 98 : h * 0.5);
}

/* ============================================================================
 *  3D STORY MECHANISM BUILDERS
 * ============================================================================ */

function buildSignBoard(THREE, spec) {
  const root = new THREE.Group();
  const themeKey = String(spec?.theme || "dark").toLowerCase();
  const theme = resolveTheme(themeKey);
  const posY = Array.isArray(spec?.pos) && Number.isFinite(Number(spec.pos[1])) ? Number(spec.pos[1]) : 0;
  const isWall = Boolean(spec?.wall) || posY > 0.4;

  const frameMat = new THREE.MeshStandardMaterial({ color: theme.frameHex, roughness: 0.42, metalness: 0.45 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: theme.trimHex,
    emissive: theme.glowHex,
    emissiveIntensity: 1.65,
    roughness: 0.25,
    metalness: 0.2,
  });

  if (!isWall) {
    const base = makeSolidMesh(THREE, new THREE.BoxGeometry(1.36, 0.08, 0.42), postMat, { name: "sign-base" });
    base.position.set(0, 0.04, 0);
    root.add(base);

    for (const px of [-0.62, 0.62]) {
      const post = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.032, 0.036, 1.36, 10), postMat, { name: "sign-post" });
      post.position.set(px, 0.72, 0);
      root.add(post);
    }
  }

  const boardY = 1.02;
  const backing = makeSolidMesh(THREE, new THREE.BoxGeometry(1.44, 0.78, 0.09), frameMat, { name: "sign-backing" });
  backing.position.set(0, boardY, 0);
  root.add(backing);

  const topTrim = makeNoInkMesh(THREE, new THREE.BoxGeometry(1.46, 0.055, 0.11), trimMat, "sign-top-trim");
  topTrim.position.set(0, boardY + 0.39, 0);
  root.add(topTrim);

  const surface = createCanvasSurface(THREE, 640, 320);
  const faceMat = new THREE.MeshStandardMaterial({
    color: surface ? 0xffffff : parseColorValue(theme.card, 0x1e293b),
    ...(surface ? { map: surface.texture } : {}),
    roughness: 0.35,
    metalness: 0.05,
  });
  const face = makeNoInkMesh(THREE, makePlaneOrThinBox(THREE, 1.34, 0.68), faceMat, "sign-face");
  face.position.set(0, boardY, 0.05);
  root.add(face);

  root.userData.parts = {
    surface,
    faceMat,
    trimMat,
    topTrim,
    lastRenderKey: null,
  };
  return root;
}

function buildCounterBoard(THREE, spec) {
  const root = new THREE.Group();
  const themeKey = String(spec?.theme || "dark").toLowerCase();
  const theme = resolveTheme(themeKey);

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.55 });
  const housingMat = new THREE.MeshStandardMaterial({ color: theme.frameHex, roughness: 0.38, metalness: 0.4 });
  const glowBarMat = new THREE.MeshStandardMaterial({
    color: theme.trimHex,
    emissive: theme.glowHex,
    emissiveIntensity: 1.75,
    roughness: 0.2,
    metalness: 0.1,
  });
  const haloMat = new THREE.MeshStandardMaterial({
    color: theme.trimHex,
    emissive: theme.glowHex,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });

  const base = makeSolidMesh(THREE, new THREE.BoxGeometry(1.18, 0.08, 0.42), baseMat, { name: "counter-base" });
  base.position.set(0, 0.04, 0);
  const column = makeSolidMesh(THREE, new THREE.BoxGeometry(0.18, 0.6, 0.14), baseMat, { name: "counter-column" });
  column.position.set(0, 0.38, -0.02);
  root.add(base, column);

  const boardY = 0.96;
  const housing = makeSolidMesh(THREE, new THREE.BoxGeometry(1.32, 0.72, 0.12), housingMat, { name: "counter-housing" });
  housing.position.set(0, boardY, 0);
  root.add(housing);

  const pulseBar = makeNoInkMesh(THREE, new THREE.BoxGeometry(1.24, 0.05, 0.14), glowBarMat, "counter-pulse-bar");
  pulseBar.position.set(0, boardY + 0.36, 0);
  root.add(pulseBar);

  const pulseHalo = makeNoInkMesh(THREE, new THREE.BoxGeometry(1.38, 0.78, 0.04), haloMat, "counter-pulse-halo");
  pulseHalo.position.set(0, boardY, 0.04);
  root.add(pulseHalo);

  const surface = createCanvasSurface(THREE, 640, 340);
  const faceMat = new THREE.MeshStandardMaterial({
    color: surface ? 0xffffff : parseColorValue(theme.card, 0x1e293b),
    ...(surface ? { map: surface.texture } : {}),
    roughness: 0.28,
    metalness: 0.05,
  });
  const face = makeNoInkMesh(THREE, makePlaneOrThinBox(THREE, 1.22, 0.62), faceMat, "counter-face");
  face.position.set(0, boardY, 0.066);
  root.add(face);

  root.userData.parts = {
    surface,
    faceMat,
    glowBarMat,
    haloMat,
    pulseBar,
    pulseHalo,
    housing,
    lastRenderKey: null,
  };
  return root;
}

function buildBarCompare3D(THREE, spec) {
  const root = new THREE.Group();
  const initialState = evaluateBarCompareState(spec, 1);
  const count = initialState.count;
  const pedestalW = Math.max(1.16, count * 0.46 + 0.26);

  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.55 });
  const tickMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.3 });

  const plinth = makeSolidMesh(THREE, new THREE.BoxGeometry(pedestalW, 0.12, 0.58), plinthMat, { name: "bar-pedestal" });
  plinth.position.set(0, 0.06, 0);
  root.add(plinth);

  const backGrid = makeSolidMesh(THREE, new THREE.BoxGeometry(pedestalW - 0.08, 1.16, 0.04), trimMat, { name: "bar-back-grid" });
  backGrid.position.set(0, 0.7, -0.22);
  root.add(backGrid);

  for (let tIdx = 1; tIdx <= 4; tIdx++) {
    const ty = 0.12 + (tIdx / 4) * 1.02;
    const tick = makeSolidMesh(THREE, new THREE.BoxGeometry(pedestalW - 0.14, 0.015, 0.055), tickMat, { name: `bar-tick-${tIdx}` });
    tick.position.set(0, ty, -0.21);
    root.add(tick);
  }

  const maxBarH = 1.02;
  const stepX = count === 1 ? 0 : Math.min(0.46, (pedestalW - 0.34) / Math.max(1, count - 1));
  const startX = -((count - 1) * stepX) * 0.5;
  const barW = clamp(stepX * 0.62 || 0.34, 0.22, 0.36);

  const barEntries = [];
  for (let i = 0; i < count; i++) {
    const barDef = initialState.bars[i];
    const bx = startX + i * stepX;
    const colHex = parseColorValue(barDef.color, 0x38bdf8);

    const barMat = new THREE.MeshStandardMaterial({
      color: colHex,
      ...(barDef.highlight ? { emissive: colHex, emissiveIntensity: 0.45 } : {}),
      roughness: 0.34,
      metalness: 0.16,
    });

    const pivot = new THREE.Group();
    pivot.name = `bar-pivot-${i}`;
    pivot.position.set(bx, 0.12, 0.02);

    const pillar = makeSolidMesh(THREE, new THREE.BoxGeometry(barW, maxBarH, 0.24), barMat, { name: `bar-pillar-${i}` });
    pillar.position.set(0, maxBarH * 0.5, 0);
    pivot.add(pillar);

    let highlightCrown = null;
    if (barDef.highlight) {
      const crownMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: colHex,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      });
      highlightCrown = makeNoInkMesh(THREE, new THREE.BoxGeometry(barW + 0.04, 0.04, 0.28), crownMat, `bar-highlight-${i}`);
      highlightCrown.position.set(0, maxBarH + 0.02, 0);
      pivot.add(highlightCrown);
    }

    root.add(pivot);

    // Floating value + label badge riding cleanly above each pillar
    const surface = createCanvasSurface(THREE, 256, 128);
    const badgeMat = new THREE.MeshStandardMaterial({
      color: surface ? 0xffffff : colHex,
      ...(surface ? { map: surface.texture } : {}),
      roughness: 0.3,
    });
    if (surface) {
      drawBarBadgeCanvas(surface.ctx, 256, 128, barDef.displayValue, barDef.label, barDef.color, barDef.highlight);
      surface.texture.needsUpdate = true;
    }

    const badgeGroup = new THREE.Group();
    badgeGroup.name = `bar-badge-${i}`;
    const badgeBack = makeSolidMesh(THREE, new THREE.BoxGeometry(0.42, 0.22, 0.03), plinthMat, { name: `bar-badge-back-${i}` });
    const badgeFace = makeNoInkMesh(THREE, makePlaneOrThinBox(THREE, 0.4, 0.2), badgeMat, `bar-badge-face-${i}`);
    badgeFace.position.set(0, 0, 0.018);
    badgeGroup.add(badgeBack, badgeFace);
    badgeGroup.position.set(bx, 0.3, 0.08);
    root.add(badgeGroup);

    barEntries.push({
      pivot,
      pillar,
      badgeGroup,
      surface,
      maxBarH,
      highlightCrown,
    });
  }

  root.userData.parts = {
    barEntries,
    maxBarH,
  };
  return root;
}

function buildDebtStack3D(THREE, spec) {
  const root = new THREE.Group();
  const baseHex = parseColorValue(spec?.color, 0x16a34a);
  const trayMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.55 });
  const billMat = new THREE.MeshStandardMaterial({ color: baseHex, roughness: 0.48, metalness: 0.08 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55, metalness: 0.05 });
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.24, metalness: 0.82 });
  const coinRimMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.78 });
  const auraMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.9,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });

  const tray = makeSolidMesh(THREE, new THREE.BoxGeometry(0.98, 0.08, 0.68), trayMat, { name: "debt-tray" });
  tray.position.set(0, 0.04, 0);
  root.add(tray);

  // Banknote stack (left side)
  const billLayers = [];
  const billCount = 10;
  for (let i = 0; i < billCount; i++) {
    const layer = new THREE.Group();
    layer.name = `debt-bill-${i}`;
    const y = 0.115 + i * 0.072;
    layer.position.set(-0.18 + ((i % 2 === 0 ? 1 : -1) * 0.012), y, -0.02);
    layer.rotation.y = ((i % 3) - 1) * 0.04;

    const brick = makeSolidMesh(THREE, new THREE.BoxGeometry(0.46, 0.058, 0.26), billMat);
    const strap = makeSolidMesh(THREE, new THREE.BoxGeometry(0.11, 0.064, 0.27), bandMat);
    layer.add(brick, strap);
    root.add(layer);
    billLayers.push(layer);
  }

  // Coin stack (right side)
  const coinLayers = [];
  const coinCount = 12;
  for (let i = 0; i < coinCount; i++) {
    const coin = new THREE.Group();
    coin.name = `debt-coin-${i}`;
    const y = 0.11 + i * 0.065;
    coin.position.set(0.24 + ((i % 2) * 0.01 - 0.005), y, 0.04);

    const disc = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.145, 0.145, 0.048, 16), coinMat);
    const rim = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.15, 0.15, 0.018, 16), coinRimMat);
    coin.add(disc, rim);
    root.add(coin);
    coinLayers.push(coin);
  }

  // Front angled plaque showing live amount / label
  const surface = createCanvasSurface(THREE, 440, 144);
  const plaqueMat = new THREE.MeshStandardMaterial({
    color: surface ? 0xffffff : 0x0f172a,
    ...(surface ? { map: surface.texture } : {}),
    roughness: 0.3,
  });
  const plaqueFrame = makeSolidMesh(THREE, new THREE.BoxGeometry(0.84, 0.28, 0.04), trayMat, { name: "debt-plaque-frame" });
  plaqueFrame.position.set(0, 0.19, 0.31);
  plaqueFrame.rotation.x = -0.34;
  root.add(plaqueFrame);

  const plaqueFace = makeNoInkMesh(THREE, makePlaneOrThinBox(THREE, 0.78, 0.24), plaqueMat, "debt-plaque-face");
  plaqueFace.position.set(0, 0.198, 0.332);
  plaqueFace.rotation.x = -0.34;
  root.add(plaqueFace);

  const warningAura = makeNoInkMesh(THREE, new THREE.BoxGeometry(0.92, 0.03, 0.62), auraMat, "debt-warning-aura");
  warningAura.position.set(0, 0.09, 0);
  root.add(warningAura);

  root.userData.parts = {
    billLayers,
    coinLayers,
    surface,
    plaqueMat,
    warningAura,
    auraMat,
    lastRenderKey: null,
  };
  return root;
}

/* ============================================================================
 *  PUBLIC STORY MECHANISM DISPATCHERS
 * ============================================================================ */

export function buildStoryMechanism(THREE, spec = {}) {
  const type = String(spec?.type || "").toLowerCase();
  if (type === "sign_board") return buildSignBoard(THREE, spec);
  if (type === "counter_board") return buildCounterBoard(THREE, spec);
  if (type === "bar_compare_3d") return buildBarCompare3D(THREE, spec);
  if (type === "debt_stack_3d") return buildDebtStack3D(THREE, spec);
  throw new Error(`Unsupported story mechanism type: "${spec?.type}"`);
}

export function updateStoryMechanism(group, spec = {}, progress = 0, t = 0) {
  if (!group) return;
  const type = String(spec?.type || group.userData?.mechanismType || "").toLowerCase();
  const p = clamp01(progress);
  const time = Number.isFinite(Number(t)) ? Number(t) : 0;
  const parts = group.userData?.parts || {};

  if (type === "sign_board") {
    const title = String(spec?.title ?? "SIGN");
    const subtitle = String(spec?.subtitle ?? "");
    const themeKey = String(spec?.theme || "dark").toLowerCase();
    const renderKey = `${title}|${subtitle}|${themeKey}`;
    if (parts.surface && parts.lastRenderKey !== renderKey) {
      drawSignBoardCanvas(parts.surface.ctx, parts.surface.canvas.width, parts.surface.canvas.height, title, subtitle, themeKey);
      parts.surface.texture.needsUpdate = true;
      parts.lastRenderKey = renderKey;
    }
    if (parts.trimMat) {
      parts.trimMat.emissiveIntensity = 1.65 + 0.2 * Math.sin(time * 3);
    }
    group.userData.signTitle = title;
    group.userData.signSubtitle = subtitle;
    group.userData.signTheme = themeKey;
    return;
  }

  if (type === "counter_board") {
    const st = evaluateCounterBoardState(spec, p);
    const themeKey = String(spec?.theme || "dark").toLowerCase();
    const label = typeof spec?.label === "string" ? spec.label : "";
    const progressBucket = Math.round(st.u * 40);
    const renderKey = `${label}|${st.formatted}|${progressBucket}|${themeKey}`;
    if (parts.surface && parts.lastRenderKey !== renderKey) {
      drawCounterBoardCanvas(
        parts.surface.ctx,
        parts.surface.canvas.width,
        parts.surface.canvas.height,
        label,
        st.formatted,
        st.u,
        themeKey
      );
      parts.surface.texture.needsUpdate = true;
      parts.lastRenderKey = renderKey;
    }
    if (parts.glowBarMat) {
      parts.glowBarMat.emissiveIntensity = 1.7 + 1.2 * st.pulse;
    }
    if (parts.haloMat) {
      parts.haloMat.opacity = 0.2 + 0.45 * st.pulse;
      parts.haloMat.emissiveIntensity = 1.8 + 1.4 * st.pulse;
    }
    if (parts.pulseHalo) {
      const hs = 1 + 0.04 * st.pulse;
      setNodeScale(parts.pulseHalo, hs, hs, 1);
    }
    group.userData.counterValue = st.value;
    group.userData.counterFormatted = st.formatted;
    group.userData.counterPulse = st.pulse;
    return;
  }

  if (type === "bar_compare_3d") {
    const st = evaluateBarCompareState(spec, p);
    const entries = parts.barEntries || [];
    const barScales = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const b = st.bars[i];
      const hs = b ? b.heightScale : 0.015;
      barScales.push(hs);
      if (entry.pivot) {
        setNodeScale(entry.pivot, 1, hs, 1);
      }
      if (entry.badgeGroup) {
        entry.badgeGroup.position.y = 0.12 + entry.maxBarH * hs + 0.16;
      }
    }
    group.userData.barScales = barScales;
    group.userData.barState = st;
    return;
  }

  if (type === "debt_stack_3d") {
    const st = evaluateDebtStackState(spec, p);
    const bills = parts.billLayers || [];
    const coins = parts.coinLayers || [];

    const exactBills = st.ratio * bills.length;
    for (let i = 0; i < bills.length; i++) {
      const frac = clamp01(exactBills - i);
      bills[i].visible = frac > 0.02;
      if (bills[i].visible) {
        setNodeScale(bills[i], 0.9 + 0.1 * frac, frac, 0.9 + 0.1 * frac);
      }
    }

    const exactCoins = st.ratio * coins.length;
    for (let i = 0; i < coins.length; i++) {
      const frac = clamp01(exactCoins - i);
      coins[i].visible = frac > 0.02;
      if (coins[i].visible) {
        setNodeScale(coins[i], 0.85 + 0.15 * frac, frac, 0.85 + 0.15 * frac);
      }
    }

    const accentCss = toCssHex(spec?.color, st.growing ? "#ef4444" : "#22c55e");
    const label = typeof spec?.label === "string" ? spec.label : "";
    const renderKey = `${label}|${st.formatted}|${accentCss}`;
    if (parts.surface && parts.lastRenderKey !== renderKey) {
      drawDebtPlaqueCanvas(parts.surface.ctx, parts.surface.canvas.width, parts.surface.canvas.height, label, st.formatted, accentCss);
      parts.surface.texture.needsUpdate = true;
      parts.lastRenderKey = renderKey;
    }

    if (parts.warningAura) {
      parts.warningAura.visible = st.growing && st.ratio > 0.25;
      if (parts.auraMat) {
        parts.auraMat.opacity = 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(time * 5));
      }
    }
    group.userData.debtValue = st.value;
    group.userData.debtRatio = st.ratio;
    group.userData.debtFormatted = st.formatted;
  }
}
