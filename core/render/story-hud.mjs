/**
 * Deterministic 9:16 Story HUD Overlay Renderer (1080x1920).
 * Provides 6 data-driven storytelling & POV framing widgets:
 *   - contextHud (top-left persistent Day-in-the-Life anchor)
 *   - factToast (dark translucent reality-contrast card with red/green tag & source)
 *   - statCard (cream/white hero data card with deterministic animated count-up)
 *   - rankCard (cream/white comparison table with staggered rows & emerald highlight)
 *   - stampGrid (cream/white passport/checklist card with slam-in tilted stamps)
 *   - povFrame (SVG viewport framing overlay behind HUD & subtitles)
 *
 * Foreground HUD cards are strictly clamped inside SAFE_OVERLAY_BOUNDS (x: 96..900, y: 180..1300)
 * and coordinate via `reservedTopBottom` so widgets never collide with each other or subtitles.
 */

export const SAFE_OVERLAY_BOUNDS = Object.freeze({
  xMin: 96,
  xMax: 900,
  yMin: 180,
  yMax: 1300,
  frameWidth: 1080,
  frameHeight: 1920,
});

export const SAFE_SVG_OVERLAY_BOUNDS = Object.freeze({
  xMin: 96,
  xMax: 900,
  yMin: 180,
  yMax: 1200,
  frameWidth: 1080,
  frameHeight: 1920,
});

export const VALID_SVG_OVERLAY_SLOTS = Object.freeze([
  "phone-screen",
  "center-insert",
  "top-card",
  "pip-top-right",
]);

export const VALID_SVG_OVERLAY_MOTIONS = Object.freeze([
  "pop",
  "slide-up",
  "zoom-in",
  "float",
  "none",
]);

export const VALID_POV_FRAMES = Object.freeze([
  "window_home",
  "window_train",
  "window_plane",
]);

const OUTLINE_COLOR = "#1a1220";
const SVG_NS = "http://www.w3.org/2000/svg";
const STAMP_PALETTE = ["#dc2626", "#2563eb", "#16a34a", "#d97706", "#7c3aed"];
const STAMP_TILTS = [-4.5, 3.2, -2.8, 4.1, -3.6, 2.5];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v) {
  return clamp(Number.isFinite(Number(v)) ? Number(v) : 0, 0, 1);
}

function smoothstep(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function easeOutBack(x, c1 = 2.1) {
  const t = clamp01(x);
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function resolveWindowState(progress, atRaw = 0, durationRaw = 1) {
  const p = clamp01(progress);
  const at = clamp01(atRaw ?? 0);
  const duration = clamp01(durationRaw ?? 1);
  const end = Math.min(1, at + duration);
  const active = duration > 0 && p >= at && (end >= 1 ? p <= 1 : p < end);
  const span = Math.max(0.001, end - at);
  const popWindow = Math.min(0.16, Math.max(0.04, span * 0.35));
  const popP = clamp01((p - at) / popWindow);
  const fadeWindow = Math.min(0.06, Math.max(0.02, span * 0.25));
  const fadeOut = end < 1 ? clamp01((end - p) / fadeWindow) : 1;
  return { p, at, duration, end, active, span, popP, fadeOut };
}

function normalizeTagColor(color) {
  if (typeof color !== "string" || !color.trim()) return "#dc2626";
  const key = color.trim().toLowerCase();
  if (key === "red") return "#dc2626";
  if (key === "green") return "#16a34a";
  return color.trim();
}

function pickContrastText(bgColor) {
  const hex = String(bgColor || "").trim().replace(/^#/, "");
  const fullHex = /^[0-9a-fA-F]{3}$/.test(hex)
    ? hex.split("").map((c) => c + c).join("")
    : hex;
  if (/^[0-9a-fA-F]{6}$/.test(fullHex)) {
    const r = parseInt(fullHex.slice(0, 2), 16);
    const g = parseInt(fullHex.slice(2, 4), 16);
    const b = parseInt(fullHex.slice(4, 6), 16);
    const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luma > 0.62 ? "#111827" : "#ffffff";
  }
  return "#111827";
}

function colorWithAlpha(color, alpha = 0.08) {
  const raw = String(color || "").trim();
  const hex = raw.replace(/^#/, "");
  const fullHex = /^[0-9a-fA-F]{3}$/.test(hex)
    ? hex.split("").map((c) => c + c).join("")
    : hex;
  if (/^[0-9a-fA-F]{6}$/.test(fullHex)) {
    const r = parseInt(fullHex.slice(0, 2), 16);
    const g = parseInt(fullHex.slice(2, 4), 16);
    const b = parseInt(fullHex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(220, 38, 38, ${alpha})`;
}

function formatNumericValue(rawVal, fromVal, toVal) {
  const bothInts = Number.isInteger(fromVal) && Number.isInteger(toVal);
  if (bothInts) {
    return {
      value: Math.round(rawVal),
      formatted: Math.round(rawVal).toLocaleString("en-US"),
    };
  }
  const rounded = +rawVal.toFixed(2);
  return {
    value: rounded,
    formatted: rounded.toLocaleString("en-US", { maximumFractionDigits: 2 }),
  };
}

const THAI_COMB_RE = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g;

function estimateLines(text, charsPerLine = 26) {
  const base = String(text || "").trim().replace(THAI_COMB_RE, "");
  const len = [...base].length;
  return Math.max(1, Math.ceil(len / Math.max(8, charsPerLine)));
}

/**
 * Evaluate the persistent top-left Day-in-the-Life contextHud anchor.
 * Exported separately so `explainer-overlay.mjs` can reserve its top-left space before `titleStamp`.
 *
 * @param {object|null|undefined} shot
 * @param {number} progress
 * @param {{ minY?: number }} [opts]
 */
export function evaluateContextHudState(shot, progress = 0, opts = {}) {
  const raw = shot?.contextHud;
  if (!raw || typeof raw !== "object") return null;

  const badge = typeof raw.badge === "string" ? raw.badge.trim() : "";
  const time = typeof raw.time === "string" ? raw.time.trim() : "";
  const location = typeof raw.location === "string" ? raw.location.trim() : "";
  if (!badge && !time && !location) return null;

  const p = clamp01(progress);
  const popP = clamp01(p / 0.12);
  const scale = +(0.88 + 0.12 * easeOutBack(popP, 1.8)).toFixed(4);
  const opacity = +clamp01(popP * 3).toFixed(4);

  const badgeLen = [...badge].length;
  const timeLen = [...time].length;
  const locLen = [...location].length;
  const estW = Math.max(
    badge ? 84 + badgeLen * 13 : 0,
    time ? 64 + timeLen * 25 : 0,
    location ? 60 + locLen * 13 : 0
  );
  const w = clamp(estW, 220, 440);
  const rows = (badge ? 1 : 0) + (time ? 1 : 0) + (location ? 1 : 0);
  const badgeLines = badge ? estimateLines(badge, 24) : 0;
  const timeLines = time ? estimateLines(time, 14) : 0;
  const locLines = location ? estimateLines(location, 24) : 0;
  const h = clamp(
    28 +
      (badge ? 10 + badgeLines * 24 : 0) +
      (time ? timeLines * 58 : 0) +
      (location ? locLines * 28 : 0) +
      Math.max(0, rows - 1) * 6,
    68,
    240
  );

  const minY = Math.max(184, Number.isFinite(Number(opts?.minY)) ? Number(opts.minY) : 184);
  const y = clamp(minY, SAFE_OVERLAY_BOUNDS.yMin, SAFE_OVERLAY_BOUNDS.yMax - h);

  return {
    visible: true,
    badge,
    badgeColor: typeof raw.badgeColor === "string" && raw.badgeColor.trim() ? raw.badgeColor.trim() : "#ffd23f",
    time,
    location,
    scale,
    opacity,
    bounds: { x: SAFE_OVERLAY_BOUNDS.xMin, y, w, h },
  };
}

/**
 * Pure deterministic evaluator for Story HUD widgets at normalized shot progress [0..1].
 * Safe to call in Node unit tests without a DOM.
 *
 * @param {object|null|undefined} shot
 * @param {number} progress
 * @param {{ reservedTopBottom?: number, minContextY?: number, contextHudState?: object|null }} [opts]
 */
export function evaluateStoryHudState(shot, progress = 0, opts = {}) {
  const p = clamp01(progress);
  const { xMin, xMax, yMin, yMax } = SAFE_OVERLAY_BOUNDS;
  const safeCenterX = xMin + (xMax - xMin) * 0.5; // 498

  // 0. povFrame (viewport framing behind HUD & subtitles)
  const rawPov = typeof shot?.povFrame === "string" ? shot.povFrame.trim() : "";
  const povFrame = VALID_POV_FRAMES.includes(rawPov)
    ? { visible: true, kind: rawPov }
    : null;

  // 1. contextHud (persistent top-left Day-in-the-Life anchor)
  const contextHud =
    opts && "contextHudState" in opts
      ? opts.contextHudState
      : evaluateContextHudState(shot, p, { minY: opts?.minContextY });

  let reservedTopBottom = Math.max(
    yMin,
    Number.isFinite(Number(opts?.reservedTopBottom)) ? Number(opts.reservedTopBottom) : yMin
  );
  if (contextHud && contextHud.visible) {
    reservedTopBottom = Math.max(reservedTopBottom, contextHud.bounds.y + contextHud.bounds.h + 14);
  }

  // Helper to place a centered card strictly inside SAFE_OVERLAY_BOUNDS and advance reservedTopBottom when visible
  function placeCard(cardW, cardH, visible) {
    const w = clamp(cardW, 120, xMax - xMin);
    const h = clamp(cardH, 48, yMax - yMin);
    const minY = yMin + 8;
    const maxY = Math.max(minY, yMax - h - 8);
    const desiredY = Math.max(minY, reservedTopBottom + 4);
    let fw = w;
    let fh = h;
    let y = desiredY;
    let fitScale = 1;
    if (desiredY > maxY) {
      const avail = yMax - 8 - desiredY;
      if (avail >= 96) {
        fitScale = Math.max(0.65, avail / h);
        fw = Math.round(w * fitScale);
        fh = Math.min(avail, Math.round(h * fitScale));
      } else {
        y = maxY;
      }
    }
    const x = clamp(Math.round(safeCenterX - fw * 0.5), xMin, xMax - fw);
    if (visible) {
      reservedTopBottom = Math.max(reservedTopBottom, y + fh + 14);
    }
    return { x, y, w: fw, h: fh, fitScale: +fitScale.toFixed(4) };
  }

  function evaluateSvgMotion(motion, win, progressNorm) {
    if (!win.active) {
      return {
        scale: 0,
        opacity: 0,
        translateY: motion === "slide-up" ? 80 : 0,
      };
    }
    if (motion === "none") {
      return { scale: 1, opacity: 1, translateY: 0 };
    }
    if (motion === "slide-up") {
      const u = smoothstep(win.popP);
      return {
        scale: 1,
        opacity: +(clamp01(win.popP * 2.8) * win.fadeOut).toFixed(4),
        translateY: +((1 - u) * 80).toFixed(2),
      };
    }
    if (motion === "zoom-in") {
      const u = smoothstep(win.popP);
      return {
        scale: +(0.55 + 0.45 * u).toFixed(4),
        opacity: +(clamp01(win.popP * 2.8) * win.fadeOut).toFixed(4),
        translateY: 0,
      };
    }
    if (motion === "float") {
      const u = smoothstep(win.popP);
      return {
        scale: +(0.9 + 0.1 * u).toFixed(4),
        opacity: +(clamp01(win.popP * 2.8) * win.fadeOut).toFixed(4),
        translateY: +(Math.sin(progressNorm * Math.PI * 4) * 8).toFixed(2),
      };
    }
    // default "pop"
    const eased = easeOutBack(win.popP, 1.9);
    return {
      scale: +(0.84 + 0.16 * eased).toFixed(4),
      opacity: +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4),
      translateY: +((1 - eased) * 18).toFixed(2),
    };
  }

  function placeSvgOverlaySlot(ov, slot, userScale, visible) {
    const svgYMin = SAFE_SVG_OVERLAY_BOUNDS.yMin;
    const svgYMax = SAFE_SVG_OVERLAY_BOUNDS.yMax;
    const safeW = xMax - xMin;
    const explicitY = Number.isFinite(Number(ov?.y)) ? Number(ov.y) : null;

    let baseW = 700;
    let baseH = 520;
    if (slot === "phone-screen") {
      baseW = 420;
      baseH = 740;
    } else if (slot === "top-card") {
      baseW = 680;
      baseH = 260;
    } else if (slot === "pip-top-right") {
      baseW = 240;
      baseH = 180;
    }
    if (Number.isFinite(Number(ov?.width)) && Number(ov.width) > 0) baseW = Number(ov.width);
    if (Number.isFinite(Number(ov?.height)) && Number(ov.height) > 0) baseH = Number(ov.height);

    const maxSlotW = slot === "pip-top-right" ? 360 : safeW - 16;
    let targetW = Math.round(baseW * userScale);
    let targetH = Math.round(baseH * userScale);
    if (targetW > maxSlotW) {
      const r = maxSlotW / targetW;
      targetW = maxSlotW;
      targetH = Math.max(64, Math.round(targetH * r));
    }

    if (slot === "pip-top-right") {
      const maxH = svgYMax - svgYMin - 16;
      if (targetH > maxH) {
        const r = maxH / targetH;
        targetH = maxH;
        targetW = Math.max(64, Math.round(targetW * r));
      }
      const y = clamp(explicitY !== null ? explicitY : svgYMin + 6, svgYMin, svgYMax - targetH);
      const x = clamp(xMax - targetW, xMin, xMax - targetW);
      if (visible) {
        reservedTopBottom = Math.max(reservedTopBottom, y + targetH + 14);
      }
      return { x, y, w: targetW, h: targetH, fitScale: 1 };
    }

    const startMinY = Math.max(svgYMin + 6, reservedTopBottom + 6);
    const availH = Math.max(120, svgYMax - 8 - startMinY);
    let fitScale = 1;
    let fw = targetW;
    let fh = targetH;
    if (fh > availH) {
      fitScale = Math.max(0.42, availH / fh);
      fw = Math.max(96, Math.round(fw * fitScale));
      fh = Math.min(availH, Math.round(fh * fitScale));
    }

    let y;
    if (explicitY !== null) {
      y = clamp(explicitY, svgYMin, svgYMax - fh);
    } else if (slot === "center-insert" || slot === "phone-screen") {
      const freeSlack = Math.max(0, availH - fh);
      y = clamp(startMinY + Math.round(freeSlack * 0.5), svgYMin, svgYMax - fh);
    } else {
      y = clamp(startMinY, svgYMin, svgYMax - fh);
    }

    const x = clamp(Math.round(safeCenterX - fw * 0.5), xMin, xMax - fw);
    if (visible) {
      reservedTopBottom = Math.max(reservedTopBottom, y + fh + 14);
    }
    return { x, y, w: fw, h: fh, fitScale: +fitScale.toFixed(4) };
  }

  const rawSvgOverlays = Array.isArray(shot?.svgOverlays) ? shot.svgOverlays : [];
  const svgOverlaySpecs = rawSvgOverlays.map((ov, idx) => {
    const valid = ov && typeof ov === "object" && typeof ov.svg === "string" && ov.svg.trim().length > 0;
    const slot = VALID_SVG_OVERLAY_SLOTS.includes(ov?.slot) ? ov.slot : "center-insert";
    const motion = VALID_SVG_OVERLAY_MOTIONS.includes(ov?.motion) ? ov.motion : "pop";
    const win = valid ? resolveWindowState(p, ov.at ?? 0, ov.duration ?? 1) : resolveWindowState(p, 1, 0);
    const userScale = Number.isFinite(Number(ov?.scale)) && Number(ov.scale) > 0
      ? clamp(Number(ov.scale), 0.2, 3)
      : 1;
    return { ov, idx, valid, slot, motion, win, userScale };
  });
  const svgOverlays = new Array(svgOverlaySpecs.length).fill(null);

  const evalSvgItem = (spec) => {
    if (!spec.valid) return;
    const { ov, idx, slot, motion, win, userScale } = spec;
    const mState = evaluateSvgMotion(motion, win, p);
    const bounds = placeSvgOverlaySlot(ov, slot, userScale, win.active);
    svgOverlays[idx] = {
      index: idx,
      id: typeof ov.id === "string" && ov.id.trim() ? ov.id.trim() : `svg-${idx}`,
      visible: win.active,
      svg: ov.svg.trim(),
      slot,
      motion,
      dimBg: Boolean(ov.dimBg),
      at: win.at,
      duration: win.duration,
      userScale,
      scale: mState.scale,
      opacity: mState.opacity,
      translateY: mState.translateY,
      bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    };
  };

  for (const spec of svgOverlaySpecs) {
    if (spec.slot === "pip-top-right") evalSvgItem(spec);
  }
  for (const spec of svgOverlaySpecs) {
    if (spec.slot === "top-card") evalSvgItem(spec);
  }

  // 2. statCard (cream/white hero data card with deterministic count-up)
  let statCard = null;
  const rawStat = shot?.statCard;
  if (rawStat && typeof rawStat.title === "string" && rawStat.title.trim().length > 0) {
    const win = resolveWindowState(p, rawStat.at ?? 0, rawStat.duration ?? 1);
    const eased = easeOutBack(win.popP, 1.9);
    const scale = win.active ? +(0.86 + 0.14 * eased).toFixed(4) : 0;
    const opacity = win.active ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;
    const translateY = win.active ? +((1 - eased) * 18).toFixed(2) : 18;

    const hasTo = Number.isFinite(Number(rawStat.valueTo));
    const hasFrom = Number.isFinite(Number(rawStat.valueFrom));
    const prefix = typeof rawStat.prefix === "string" ? rawStat.prefix : "";
    const suffix = typeof rawStat.suffix === "string" ? rawStat.suffix : "";
    const valueText = typeof rawStat.valueText === "string" ? rawStat.valueText.trim() : "";
    const subtitle = typeof rawStat.subtitle === "string" ? rawStat.subtitle.trim() : "";
    const source = typeof rawStat.source === "string" ? rawStat.source.trim() : "";

    let value = null;
    let formattedValue = valueText ? `${prefix}${valueText}${suffix}` : "";
    let valueFrom = null;
    let valueTo = null;

    if (hasTo) {
      valueFrom = hasFrom ? Number(rawStat.valueFrom) : 0;
      valueTo = Number(rawStat.valueTo);
      const countT = smoothstep(clamp01((p - win.at) / Math.max(0.1, win.span * 0.72)));
      const currentRaw = valueFrom + (valueTo - valueFrom) * countT;
      const fmt = formatNumericValue(currentRaw, valueFrom, valueTo);
      value = fmt.value;
      formattedValue = `${prefix}${fmt.formatted}${suffix}`;
    }

    const titleLines = estimateLines(rawStat.title.trim(), 24);
    const subLines = subtitle ? estimateLines(subtitle, 28) : 0;
    const srcLines = source ? estimateLines(source, 36) : 0;
    const estH = 54 + titleLines * 32 + 90 + (subLines ? subLines * 32 + 8 : 0) + (srcLines ? 14 + srcLines * 24 : 0);
    const bounds = placeCard(640, estH, win.active);
    const finalScale = +(scale * (bounds.fitScale ?? 1)).toFixed(4);

    statCard = {
      visible: win.active,
      title: rawStat.title.trim(),
      value,
      formattedValue,
      valueFrom,
      valueTo,
      prefix,
      suffix,
      valueText,
      subtitle,
      source,
      accentColor: typeof rawStat.accentColor === "string" && rawStat.accentColor.trim() ? rawStat.accentColor.trim() : "#0f766e",
      at: win.at,
      duration: win.duration,
      scale: finalScale,
      opacity,
      translateY,
      bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    };
  }

  // 3. rankCard (cream/white comparison table with staggered rows & emerald highlight)
  let rankCard = null;
  const rawRank = shot?.rankCard;
  if (
    rawRank &&
    typeof rawRank.title === "string" &&
    rawRank.title.trim().length > 0 &&
    Array.isArray(rawRank.rows) &&
    rawRank.rows.length > 0
  ) {
    const win = resolveWindowState(p, rawRank.at ?? 0, rawRank.duration ?? 1);
    const eased = easeOutBack(win.popP, 1.8);
    const scale = win.active ? +(0.88 + 0.12 * eased).toFixed(4) : 0;
    const opacity = win.active ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;
    const subtitle = typeof rawRank.subtitle === "string" ? rawRank.subtitle.trim() : "";

    const count = rawRank.rows.length;
    const staggerStep = Math.min(0.11, (win.span * 0.6) / Math.max(1, count));
    const rows = rawRank.rows.map((r, idx) => {
      const rowAt = win.at + idx * staggerStep;
      const rowP = clamp01((p - rowAt) / 0.09);
      const visible = win.active && p >= rowAt;
      const highlight = Boolean(r?.highlight);
      const badge =
        typeof r?.badge === "string" && r.badge.trim()
          ? r.badge.trim()
          : highlight
          ? "✓"
          : "";
      return {
        index: idx,
        label: String(r?.label ?? ""),
        value: String(r?.value ?? ""),
        highlight,
        badge,
        visible,
        opacity: visible ? +(rowP * win.fadeOut).toFixed(4) : 0,
        translateX: visible ? +((1 - smoothstep(rowP)) * -22).toFixed(2) : -22,
      };
    });

    const isCompact = count >= 5;
    const titleLines = estimateLines(rawRank.title.trim(), 24);
    const subLines = subtitle ? estimateLines(subtitle, 32) : 0;
    const rowBaseH = isCompact ? 48 : 58;
    const rowGap = isCompact ? 6 : 8;
    const rowsH = rawRank.rows.reduce((sum, r, idx) => {
      const lblLines = estimateLines(String(r?.label ?? ""), isCompact ? 20 : 18);
      return sum + (lblLines > 1 ? rowBaseH + (lblLines - 1) * 28 : rowBaseH) + (idx > 0 ? rowGap : 0);
    }, 0);
    const estH = (isCompact ? 46 : 56) + titleLines * 38 + (subLines ? subLines * 26 + 4 : 0) + rowsH;
    const bounds = placeCard(680, estH, win.active);
    const finalScale = +(scale * (bounds.fitScale ?? 1)).toFixed(4);

    rankCard = {
      visible: win.active,
      title: rawRank.title.trim(),
      subtitle,
      rows,
      at: win.at,
      duration: win.duration,
      scale: finalScale,
      opacity,
      bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    };
  }

  // 4. stampGrid (cream/white passport/checklist card with slam-in tilted stamps)
  let stampGrid = null;
  const rawGrid = shot?.stampGrid;
  if (
    rawGrid &&
    typeof rawGrid.title === "string" &&
    rawGrid.title.trim().length > 0 &&
    Array.isArray(rawGrid.stamps) &&
    rawGrid.stamps.length > 0
  ) {
    const win = resolveWindowState(p, rawGrid.at ?? 0, rawGrid.duration ?? 1);
    const eased = easeOutBack(win.popP, 1.8);
    const scale = win.active ? +(0.88 + 0.12 * eased).toFixed(4) : 0;
    const opacity = win.active ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;

    const count = rawGrid.stamps.length;
    const defaultCols = count === 4 ? 2 : Math.min(3, count);
    const columns = clamp(
      Number.isInteger(rawGrid.columns) ? rawGrid.columns : Math.round(Number(rawGrid.columns) || defaultCols),
      1,
      4
    );
    const staggerStep = Math.min(0.12, (win.span * 0.65) / Math.max(1, count));
    const stamps = rawGrid.stamps.map((s, idx) => {
      const stampAt = win.at + idx * staggerStep;
      const slamP = clamp01((p - stampAt) / 0.12);
      const visible = win.active && p >= stampAt;
      const slamScale = visible ? +(1.55 - 0.55 * smoothstep(slamP)).toFixed(4) : 0;
      const stampOpacity = visible ? +(clamp01(slamP * 3) * win.fadeOut).toFixed(4) : 0;
      return {
        index: idx,
        label: String(s?.label ?? ""),
        sublabel: typeof s?.sublabel === "string" ? s.sublabel.trim() : "",
        color: typeof s?.color === "string" && s.color.trim() ? s.color.trim() : STAMP_PALETTE[idx % STAMP_PALETTE.length],
        tiltDeg: STAMP_TILTS[idx % STAMP_TILTS.length],
        visible,
        scale: slamScale,
        opacity: stampOpacity,
      };
    });

    const isCompact = count >= 6;
    const titleLines = estimateLines(rawGrid.title.trim(), 24);
    const rowCount = Math.ceil(count / columns);
    const cellH = isCompact ? 82 : 96;
    const gridGap = isCompact ? 10 : 14;
    const estH = (isCompact ? 50 : 60) + titleLines * 36 + rowCount * cellH + Math.max(0, rowCount - 1) * gridGap;
    const bounds = placeCard(680, estH, win.active);
    const finalScale = +(scale * (bounds.fitScale ?? 1)).toFixed(4);

    stampGrid = {
      visible: win.active,
      title: rawGrid.title.trim(),
      columns,
      stamps,
      at: win.at,
      duration: win.duration,
      scale: finalScale,
      opacity,
      bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    };
  }

  // 5. factToast (dark translucent reality-contrast card)
  let factToast = null;
  const rawToast = shot?.factToast;
  if (
    rawToast &&
    typeof rawToast.tag === "string" &&
    rawToast.tag.trim().length > 0 &&
    typeof rawToast.headline === "string" &&
    rawToast.headline.trim().length > 0
  ) {
    const win = resolveWindowState(p, rawToast.at ?? 0, rawToast.duration ?? 1);
    const eased = easeOutBack(win.popP, 2.0);
    const scale = win.active ? +(0.88 + 0.12 * eased).toFixed(4) : 0;
    const opacity = win.active ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;
    const translateY = win.active ? +((1 - eased) * 16).toFixed(2) : 16;

    const headline = rawToast.headline.trim();
    const source = typeof rawToast.source === "string" ? rawToast.source.trim() : "";
    const tagColor = normalizeTagColor(rawToast.tagColor);
    const headlineLines = estimateLines(headline, 24);
    const srcLines = source ? estimateLines(source, 34) : 0;
    const estH = 62 + 34 + headlineLines * 41 + (srcLines ? 10 + srcLines * 25 : 0);
    const bounds = placeCard(680, estH, win.active);
    const finalScale = +(scale * (bounds.fitScale ?? 1)).toFixed(4);

    factToast = {
      visible: win.active,
      tag: rawToast.tag.trim(),
      tagColor,
      headline,
      source,
      at: win.at,
      duration: win.duration,
      scale: finalScale,
      opacity,
      translateY,
      bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    };
  }

  for (const spec of svgOverlaySpecs) {
    if (spec.slot !== "pip-top-right" && spec.slot !== "top-card") evalSvgItem(spec);
  }

  return {
    progress: p,
    povFrame,
    contextHud,
    factToast,
    statCard,
    rankCard,
    stampGrid,
    svgOverlays: svgOverlays.filter(Boolean),
    reservedTopBottom,
  };
}

/**
 * Inject scoped CSS for all 6 Story HUD widgets.
 * @param {Document} doc
 */
export function ensureStoryHudStyles(doc) {
  if (!doc || doc.getElementById("lightengine-story-hud-style")) return;
  const style = doc.createElement("style");
  style.id = "lightengine-story-hud-style";
  style.textContent = `
    #explainer-overlay .le-pov-frame {
      position: absolute;
      inset: 0;
      width: 1080px;
      height: 1920px;
      pointer-events: none;
      z-index: 0;
    }
    #explainer-overlay .le-pov-svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    #explainer-overlay .le-context-hud {
      box-sizing: border-box;
      position: absolute;
      left: ${SAFE_OVERLAY_BOUNDS.xMin}px;
      top: 184px;
      min-width: 220px;
      max-width: 440px;
      display: none;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      padding: 12px 18px 14px;
      border-radius: 18px;
      background: rgba(16, 18, 26, 0.88);
      border: 2px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.38);
      backdrop-filter: blur(8px);
      z-index: 2;
      transform-origin: left top;
      will-change: transform, opacity;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-context-badge {
      display: inline-block;
      max-width: 100%;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 18px;
      font-weight: 800;
      line-height: 1.32;
      letter-spacing: 0.4px;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-context-time {
      max-width: 100%;
      font-size: 44px;
      font-weight: 800;
      line-height: 1.32;
      color: #ffffff;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.5px;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-context-location {
      max-width: 100%;
      font-size: 21px;
      font-weight: 600;
      line-height: 1.32;
      color: #cbd5e1;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-fact-toast {
      box-sizing: border-box;
      position: absolute;
      width: 680px;
      display: none;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
      padding: 18px 24px;
      border-radius: 20px;
      background: rgba(16, 18, 26, 0.90);
      border: 2px solid rgba(255, 255, 255, 0.14);
      border-left: 7px solid #dc2626;
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(8px);
      z-index: 3;
      transform-origin: center center;
      will-change: transform, opacity;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-fact-tag {
      display: inline-block;
      max-width: 100%;
      padding: 4px 14px;
      border-radius: 999px;
      background: #dc2626;
      color: #ffffff;
      font-size: 20px;
      font-weight: 800;
      line-height: 1.32;
      letter-spacing: 0.3px;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-fact-headline {
      width: 100%;
      font-size: 30px;
      font-weight: 800;
      line-height: 1.36;
      color: #ffffff;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-fact-source {
      width: 100%;
      font-size: 18px;
      font-weight: 500;
      line-height: 1.34;
      color: #94a3b8;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stat-card {
      box-sizing: border-box;
      position: absolute;
      width: 640px;
      display: none;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
      padding: 22px 28px 20px;
      border-radius: 24px;
      background: #f7f5ee;
      color: #111827;
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 10px 0 rgba(26, 18, 32, 0.32), 0 20px 36px rgba(0, 0, 0, 0.35);
      z-index: 3;
      transform-origin: center center;
      will-change: transform, opacity;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stat-title {
      width: 100%;
      font-size: 24px;
      font-weight: 700;
      line-height: 1.34;
      color: #475569;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stat-value {
      width: 100%;
      font-size: 68px;
      font-weight: 800;
      line-height: 1.32;
      font-variant-numeric: tabular-nums;
      color: #0f766e;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stat-sub {
      width: 100%;
      font-size: 24px;
      font-weight: 600;
      line-height: 1.34;
      color: #1e293b;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stat-source {
      width: 100%;
      margin-top: 4px;
      padding-top: 10px;
      border-top: 1.5px solid rgba(15, 23, 42, 0.12);
      font-size: 18px;
      font-weight: 500;
      line-height: 1.34;
      color: #64748b;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-rank-card {
      box-sizing: border-box;
      position: absolute;
      width: 680px;
      display: none;
      flex-direction: column;
      gap: 12px;
      padding: 20px 24px 22px;
      border-radius: 24px;
      background: #f7f5ee;
      color: #0f172a;
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 10px 0 rgba(26, 18, 32, 0.32), 0 20px 36px rgba(0, 0, 0, 0.35);
      z-index: 3;
      transform-origin: center center;
      will-change: transform, opacity;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-rank-card.is-compact {
      gap: 10px;
      padding: 16px 22px 18px;
    }
    #explainer-overlay .le-rank-header {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    #explainer-overlay .le-rank-title {
      width: 100%;
      font-size: 28px;
      font-weight: 800;
      line-height: 1.34;
      color: #0f172a;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-rank-sub {
      width: 100%;
      font-size: 19px;
      font-weight: 600;
      line-height: 1.34;
      color: #64748b;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-rank-rows {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    #explainer-overlay .le-rank-card.is-compact .le-rank-rows {
      gap: 6px;
    }
    #explainer-overlay .le-rank-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      border-radius: 14px;
      background: #ffffff;
      border: 1.5px solid #e2e8f0;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-rank-card.is-compact .le-rank-row {
      padding: 8px 14px;
    }
    #explainer-overlay .le-rank-row.is-highlight {
      background: #ecfdf5;
      border: 2.5px solid #10b981;
      box-shadow: 0 4px 12px rgba(16, 185, 129, 0.16);
    }
    #explainer-overlay .le-rank-row-left {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1 1 auto;
      min-width: 0;
    }
    #explainer-overlay .le-rank-row-label {
      font-size: 23px;
      font-weight: 700;
      color: #1e293b;
      line-height: 1.34;
      min-width: 0;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-rank-card.is-compact .le-rank-row-label {
      font-size: 21px;
    }
    #explainer-overlay .le-rank-row.is-highlight .le-rank-row-label {
      color: #064e3b;
      font-weight: 800;
    }
    #explainer-overlay .le-rank-row-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    #explainer-overlay .le-rank-row-val {
      font-size: 24px;
      font-weight: 800;
      line-height: 1.32;
      color: #334155;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    #explainer-overlay .le-rank-card.is-compact .le-rank-row-val {
      font-size: 22px;
    }
    #explainer-overlay .le-rank-row.is-highlight .le-rank-row-val {
      color: #047857;
    }
    #explainer-overlay .le-rank-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 3px 10px;
      border-radius: 999px;
      background: #e2e8f0;
      color: #1e293b;
      font-size: 18px;
      font-weight: 800;
      line-height: 1.32;
      white-space: nowrap;
    }
    #explainer-overlay .le-rank-row.is-highlight .le-rank-badge {
      background: #10b981;
      color: #ffffff;
    }
    #explainer-overlay .le-stamp-card {
      box-sizing: border-box;
      position: absolute;
      width: 680px;
      display: none;
      flex-direction: column;
      gap: 14px;
      padding: 20px 24px 24px;
      border-radius: 24px;
      background: #f7f5ee;
      color: #0f172a;
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 10px 0 rgba(26, 18, 32, 0.32), 0 20px 36px rgba(0, 0, 0, 0.35);
      z-index: 3;
      transform-origin: center center;
      will-change: transform, opacity;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stamp-card.is-compact {
      gap: 10px;
      padding: 16px 22px 18px;
    }
    #explainer-overlay .le-stamp-title {
      width: 100%;
      font-size: 27px;
      font-weight: 800;
      line-height: 1.34;
      color: #0f172a;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stamp-grid {
      display: grid;
      gap: 14px;
    }
    #explainer-overlay .le-stamp-card.is-compact .le-stamp-grid {
      gap: 10px;
    }
    #explainer-overlay .le-stamp-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 4px;
      min-width: 0;
      min-height: 86px;
      padding: 10px 12px;
      border-radius: 16px;
      border: 3.5px solid #dc2626;
      background: rgba(220, 38, 38, 0.08);
      box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.45);
      transform-origin: center center;
      will-change: transform, opacity;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stamp-card.is-compact .le-stamp-item {
      min-height: 74px;
      padding: 8px 10px;
    }
    #explainer-overlay .le-stamp-label {
      width: 100%;
      font-size: 23px;
      font-weight: 800;
      line-height: 1.32;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stamp-card.is-compact .le-stamp-label {
      font-size: 21px;
    }
    #explainer-overlay .le-stamp-sub {
      width: 100%;
      font-size: 17px;
      font-weight: 700;
      line-height: 1.32;
      opacity: 0.85;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-stamp-card.is-compact .le-stamp-sub {
      font-size: 16px;
    }
    #explainer-overlay .le-svg-dim-bg {
      position: absolute;
      inset: 0;
      width: 1080px;
      height: 1920px;
      background: rgba(8, 10, 18, 0.54);
      pointer-events: none;
      z-index: 2;
      display: none;
      will-change: opacity;
    }
    #explainer-overlay .le-svg-overlay {
      box-sizing: border-box;
      position: absolute;
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 3;
      transform-origin: center center;
      will-change: transform, opacity;
      pointer-events: none;
    }
    #explainer-overlay .le-svg-overlay.le-svg-slot-phone-screen {
      padding: 26px 14px 18px;
      border-radius: 42px;
      background: linear-gradient(165deg, #27272a 0%, #09090b 60%, #18181b 100%);
      border: 3.5px solid ${OUTLINE_COLOR};
      box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.14), 0 12px 0 rgba(26, 18, 32, 0.34), 0 24px 44px rgba(0, 0, 0, 0.5);
    }
    #explainer-overlay .le-phone-status {
      position: absolute;
      top: 7px;
      left: 26px;
      right: 26px;
      height: 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 800;
      color: #e2e8f0;
      letter-spacing: 0.3px;
    }
    #explainer-overlay .le-phone-notch {
      position: absolute;
      top: 6px;
      left: 50%;
      transform: translateX(-50%);
      width: 92px;
      height: 17px;
      border-radius: 999px;
      background: #020617;
      border: 1.5px solid rgba(255, 255, 255, 0.12);
    }
    #explainer-overlay .le-phone-screen {
      width: 100%;
      height: 100%;
      border-radius: 24px;
      overflow: hidden;
      background: #0f172a;
      border: 2px solid rgba(255, 255, 255, 0.1);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    #explainer-overlay .le-phone-home-bar {
      position: absolute;
      bottom: 6px;
      left: 50%;
      transform: translateX(-50%);
      width: 104px;
      height: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.36);
    }
    #explainer-overlay .le-svg-overlay.le-svg-slot-center-insert,
    #explainer-overlay .le-svg-overlay.le-svg-slot-top-card {
      padding: 10px;
      border-radius: 24px;
      background: #f7f5ee;
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 10px 0 rgba(26, 18, 32, 0.32), 0 20px 36px rgba(0, 0, 0, 0.38);
      overflow: hidden;
    }
    #explainer-overlay .le-svg-overlay.le-svg-slot-pip-top-right {
      padding: 8px;
      border-radius: 18px;
      background: rgba(16, 18, 26, 0.92);
      border: 2.5px solid rgba(255, 255, 255, 0.22);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.44);
      overflow: hidden;
    }
    #explainer-overlay .le-svg-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
  `;
  doc.head.appendChild(style);
}

function buildPovFrameSvg(doc, kind) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "le-pov-svg");
  svg.setAttribute("viewBox", "0 0 1080 1920");
  svg.setAttribute("preserveAspectRatio", "none");

  const makeEl = (tag, attrs = {}) => {
    const el = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };

  if (kind === "window_plane") {
    // Oval/rounded-cabin airplane window mask leaving safe zone x: 96..900 completely clear
    svg.appendChild(makeEl("path", {
      d: "M0 0 H1080 V1920 H0 Z M202 108 H878 C984 108 1044 180 1044 310 V1420 C1044 1550 984 1624 878 1624 H202 C96 1624 36 1550 36 1420 V310 C36 180 96 108 202 108 Z",
      fill: "#1b202c",
      "fill-opacity": "0.94",
      "fill-rule": "evenodd",
    }));
    svg.appendChild(makeEl("rect", {
      x: 36, y: 108, width: 1008, height: 1516, rx: 196, ry: 210,
      fill: "none", stroke: "#cbd5e1", "stroke-width": 16, "stroke-opacity": "0.75",
    }));
    svg.appendChild(makeEl("rect", {
      x: 48, y: 120, width: 984, height: 1492, rx: 186, ry: 198,
      fill: "none", stroke: "#0f172a", "stroke-width": 6, "stroke-opacity": "0.85",
    }));
    // Pull-down shade notch at top
    svg.appendChild(makeEl("rect", {
      x: 460, y: 86, width: 160, height: 18, rx: 9,
      fill: "#475569", stroke: "#0f172a", "stroke-width": 3,
    }));
  } else if (kind === "window_train") {
    // Train car window perimeter + bottom sill + edge grab rail + glass glint
    svg.appendChild(makeEl("path", {
      d: "M0 0 H1080 V1920 H0 Z M56 128 H1024 C1038 128 1048 138 1048 152 V1610 C1048 1626 1036 1638 1020 1638 H60 C44 1638 32 1626 32 1610 V152 C32 138 42 128 56 128 Z",
      fill: "#18202c",
      "fill-opacity": "0.92",
      "fill-rule": "evenodd",
    }));
    svg.appendChild(makeEl("rect", {
      x: 32, y: 128, width: 1016, height: 1510, rx: 38, ry: 38,
      fill: "none", stroke: "#64748b", "stroke-width": 10,
    }));
    // Subtle vertical train mullion bars along outer edges
    svg.appendChild(makeEl("rect", { x: 18, y: 140, width: 14, height: 1500, rx: 6, fill: "#475569" }));
    svg.appendChild(makeEl("rect", { x: 1048, y: 140, width: 14, height: 1500, rx: 6, fill: "#475569" }));
    // Train sill ledge at bottom
    svg.appendChild(makeEl("rect", { x: 0, y: 1638, width: 1080, height: 24, fill: "#334155" }));
    svg.appendChild(makeEl("line", {
      x1: 90, y1: 180, x2: 260, y2: 460,
      stroke: "rgba(255,255,255,0.12)", "stroke-width": 18, "stroke-linecap": "round",
    }));
  } else {
    // window_home: warm window casing + subtle upper transom bar + bottom sill
    svg.appendChild(makeEl("path", {
      d: "M0 0 H1080 V1920 H0 Z M44 132 H1036 V1646 H44 Z",
      fill: "#261c17",
      "fill-opacity": "0.90",
      "fill-rule": "evenodd",
    }));
    svg.appendChild(makeEl("rect", {
      x: 44, y: 132, width: 992, height: 1514,
      fill: "none", stroke: "#5c4033", "stroke-width": 14,
    }));
    // Thin top transom bar (y: 156, clear of HUD y >= 180)
    svg.appendChild(makeEl("rect", {
      x: 44, y: 146, width: 992, height: 10, fill: "#4a3328", "fill-opacity": "0.85",
    }));
    // Home window sill at bottom (below subtitles)
    svg.appendChild(makeEl("rect", { x: 0, y: 1646, width: 1080, height: 34, rx: 4, fill: "#6e4d3b" }));
    svg.appendChild(makeEl("rect", { x: 0, y: 1646, width: 1080, height: 6, fill: "#9c7258", "fill-opacity": "0.65" }));
  }

  return svg;
}

function resolveProjectSvgUrl(svgRel, projectDir, svgDataMap = null) {
  const cleanRel = String(svgRel || "").trim().replace(/^\.\/+/, "").replace(/^\/+/, "");
  if (svgDataMap && typeof svgDataMap[svgRel] === "string") {
    return svgDataMap[svgRel];
  }
  if (svgDataMap && typeof svgDataMap[cleanRel] === "string") {
    return svgDataMap[cleanRel];
  }
  if (!cleanRel) return "";
  if (projectDir && typeof projectDir === "string" && projectDir.trim()) {
    return `${projectDir.trim().replace(/\/+$/, "")}/${cleanRel}`;
  }
  return cleanRel;
}

/**
 * Mount DOM nodes for all Story HUD widgets present on `shot` inside `layer`.
 *
 * @param {Document} doc
 * @param {HTMLElement} layer
 * @param {object} shot
 * @param {string} shotKey
 * @param {{ projectDir?: string, svgDataMap?: Record<string, string> }} [opts]
 */
export function mountStoryHud(doc, layer, shot, shotKey, opts = {}) {
  if (!doc || !layer) return null;
  ensureStoryHudStyles(doc);
  const resolvedProjectDir =
    (typeof opts?.projectDir === "string" && opts.projectDir.trim()) ||
    (typeof doc?.defaultView?.location?.search === "string"
      ? new URLSearchParams(doc.defaultView.location.search).get("projectDir") || ""
      : typeof globalThis?.location?.search === "string"
        ? new URLSearchParams(globalThis.location.search).get("projectDir") || ""
        : "");

  // 0. povFrame (first child so it sits behind HUD cards & subtitles)
  let povObj = null;
  const rawPov = typeof shot?.povFrame === "string" ? shot.povFrame.trim() : "";
  if (VALID_POV_FRAMES.includes(rawPov)) {
    const wrap = doc.createElement("div");
    wrap.className = `le-pov-frame le-pov-${rawPov}`;
    wrap.id = `overlay-pov-${shotKey}`;
    wrap.appendChild(buildPovFrameSvg(doc, rawPov));
    layer.insertBefore(wrap, layer.firstChild);
    povObj = { wrap, kind: rawPov };
  }

  // 1. contextHud
  let contextObj = null;
  const rawCtx = shot?.contextHud;
  if (rawCtx && typeof rawCtx === "object" && (rawCtx.badge || rawCtx.time || rawCtx.location)) {
    const el = doc.createElement("div");
    el.className = "le-context-hud";
    el.id = `overlay-context-${shotKey}`;
    el.setAttribute("data-safe-check", "true");

    if (typeof rawCtx.badge === "string" && rawCtx.badge.trim()) {
      const badgeEl = doc.createElement("span");
      badgeEl.className = "le-context-badge";
      const bg = typeof rawCtx.badgeColor === "string" && rawCtx.badgeColor.trim() ? rawCtx.badgeColor.trim() : "#ffd23f";
      badgeEl.style.background = bg;
      badgeEl.style.color = pickContrastText(bg);
      badgeEl.textContent = rawCtx.badge.trim();
      el.appendChild(badgeEl);
    }
    if (typeof rawCtx.time === "string" && rawCtx.time.trim()) {
      const timeEl = doc.createElement("div");
      timeEl.className = "le-context-time";
      timeEl.textContent = rawCtx.time.trim();
      el.appendChild(timeEl);
    }
    if (typeof rawCtx.location === "string" && rawCtx.location.trim()) {
      const locEl = doc.createElement("div");
      locEl.className = "le-context-location";
      locEl.textContent = rawCtx.location.trim();
      el.appendChild(locEl);
    }

    layer.appendChild(el);
    contextObj = { el };
  }

  // 2. statCard
  let statObj = null;
  const rawStat = shot?.statCard;
  if (rawStat && typeof rawStat.title === "string" && rawStat.title.trim()) {
    const card = doc.createElement("div");
    card.className = "le-stat-card";
    card.id = `overlay-stat-${shotKey}`;
    card.setAttribute("data-safe-check", "true");

    const titleEl = doc.createElement("div");
    titleEl.className = "le-stat-title";
    titleEl.textContent = rawStat.title.trim();

    const valueEl = doc.createElement("div");
    valueEl.className = "le-stat-value";
    if (typeof rawStat.accentColor === "string" && rawStat.accentColor.trim()) {
      valueEl.style.color = rawStat.accentColor.trim();
    }
    valueEl.textContent = typeof rawStat.valueText === "string" ? rawStat.valueText.trim() : "0";
    card.append(titleEl, valueEl);

    if (typeof rawStat.subtitle === "string" && rawStat.subtitle.trim()) {
      const subEl = doc.createElement("div");
      subEl.className = "le-stat-sub";
      subEl.textContent = rawStat.subtitle.trim();
      card.appendChild(subEl);
    }
    if (typeof rawStat.source === "string" && rawStat.source.trim()) {
      const srcEl = doc.createElement("div");
      srcEl.className = "le-stat-source";
      const src = rawStat.source.trim();
      srcEl.textContent = src.startsWith("ที่มา:") ? src : `ที่มา: ${src}`;
      card.appendChild(srcEl);
    }

    layer.appendChild(card);
    statObj = { card, valueEl };
  }

  // 3. rankCard
  let rankObj = null;
  const rawRank = shot?.rankCard;
  if (rawRank && typeof rawRank.title === "string" && rawRank.title.trim() && Array.isArray(rawRank.rows) && rawRank.rows.length) {
    const card = doc.createElement("div");
    card.className = rawRank.rows.length >= 5 ? "le-rank-card is-compact" : "le-rank-card";
    card.id = `overlay-rank-${shotKey}`;
    card.setAttribute("data-safe-check", "true");

    const header = doc.createElement("div");
    header.className = "le-rank-header";
    const titleEl = doc.createElement("div");
    titleEl.className = "le-rank-title";
    titleEl.textContent = rawRank.title.trim();
    header.appendChild(titleEl);

    if (typeof rawRank.subtitle === "string" && rawRank.subtitle.trim()) {
      const subEl = doc.createElement("div");
      subEl.className = "le-rank-sub";
      subEl.textContent = rawRank.subtitle.trim();
      header.appendChild(subEl);
    }
    card.appendChild(header);

    const rowsWrap = doc.createElement("div");
    rowsWrap.className = "le-rank-rows";
    const rowObjs = rawRank.rows.map((r) => {
      const rowEl = doc.createElement("div");
      rowEl.className = r?.highlight ? "le-rank-row is-highlight" : "le-rank-row";

      const left = doc.createElement("div");
      left.className = "le-rank-row-left";
      const lbl = doc.createElement("span");
      lbl.className = "le-rank-row-label";
      lbl.textContent = String(r?.label ?? "");
      left.appendChild(lbl);

      const right = doc.createElement("div");
      right.className = "le-rank-row-right";
      const val = doc.createElement("span");
      val.className = "le-rank-row-val";
      val.textContent = String(r?.value ?? "");
      right.appendChild(val);

      const badgeText =
        typeof r?.badge === "string" && r.badge.trim()
          ? r.badge.trim()
          : r?.highlight
          ? "✓"
          : "";
      if (badgeText) {
        const b = doc.createElement("span");
        b.className = "le-rank-badge";
        b.textContent = badgeText;
        right.appendChild(b);
      }

      rowEl.append(left, right);
      rowsWrap.appendChild(rowEl);
      return { rowEl };
    });

    card.appendChild(rowsWrap);
    layer.appendChild(card);
    rankObj = { card, rowObjs };
  }

  // 4. stampGrid
  let stampObj = null;
  const rawGrid = shot?.stampGrid;
  if (rawGrid && typeof rawGrid.title === "string" && rawGrid.title.trim() && Array.isArray(rawGrid.stamps) && rawGrid.stamps.length) {
    const card = doc.createElement("div");
    card.className = rawGrid.stamps.length >= 6 ? "le-stamp-card is-compact" : "le-stamp-card";
    card.id = `overlay-stamp-${shotKey}`;
    card.setAttribute("data-safe-check", "true");

    const titleEl = doc.createElement("div");
    titleEl.className = "le-stamp-title";
    titleEl.textContent = rawGrid.title.trim();
    card.appendChild(titleEl);

    const grid = doc.createElement("div");
    grid.className = "le-stamp-grid";
    const defaultCols = rawGrid.stamps.length === 4 ? 2 : Math.min(3, rawGrid.stamps.length);
    const cols = clamp(
      Number.isInteger(rawGrid.columns) ? rawGrid.columns : Math.round(Number(rawGrid.columns) || defaultCols),
      1,
      4
    );
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;

    const itemObjs = rawGrid.stamps.map((s, idx) => {
      const color = typeof s?.color === "string" && s.color.trim() ? s.color.trim() : STAMP_PALETTE[idx % STAMP_PALETTE.length];
      const item = doc.createElement("div");
      item.className = "le-stamp-item";
      item.style.borderColor = color;
      item.style.color = color;
      item.style.background = colorWithAlpha(color, 0.08);

      const lbl = doc.createElement("div");
      lbl.className = "le-stamp-label";
      lbl.textContent = String(s?.label ?? "");
      item.appendChild(lbl);

      if (typeof s?.sublabel === "string" && s.sublabel.trim()) {
        const sub = doc.createElement("div");
        sub.className = "le-stamp-sub";
        sub.textContent = s.sublabel.trim();
        item.appendChild(sub);
      }

      grid.appendChild(item);
      return { item };
    });

    card.appendChild(grid);
    layer.appendChild(card);
    stampObj = { card, itemObjs };
  }

  // 5. factToast
  let toastObj = null;
  const rawToast = shot?.factToast;
  if (rawToast && typeof rawToast.tag === "string" && rawToast.tag.trim() && typeof rawToast.headline === "string" && rawToast.headline.trim()) {
    const card = doc.createElement("div");
    card.className = "le-fact-toast";
    card.id = `overlay-fact-${shotKey}`;
    card.setAttribute("data-safe-check", "true");

    const tagColor = normalizeTagColor(rawToast.tagColor);
    card.style.borderLeftColor = tagColor;

    const tagEl = doc.createElement("span");
    tagEl.className = "le-fact-tag";
    tagEl.style.background = tagColor;
    tagEl.style.color = pickContrastText(tagColor);
    tagEl.textContent = rawToast.tag.trim();

    const headEl = doc.createElement("div");
    headEl.className = "le-fact-headline";
    headEl.textContent = rawToast.headline.trim();

    card.append(tagEl, headEl);

    if (typeof rawToast.source === "string" && rawToast.source.trim()) {
      const srcEl = doc.createElement("div");
      srcEl.className = "le-fact-source";
      const src = rawToast.source.trim();
      srcEl.textContent = src.startsWith("ที่มา:") ? src : `ที่มา: ${src}`;
      card.appendChild(srcEl);
    }

    layer.appendChild(card);
    toastObj = { card };
  }

  // 6. svgOverlays[]
  const svgObjs = [];
  const rawSvgOverlays = Array.isArray(shot?.svgOverlays) ? shot.svgOverlays : [];
  rawSvgOverlays.forEach((ov, idx) => {
    if (!ov || typeof ov !== "object" || typeof ov.svg !== "string" || !ov.svg.trim()) return;
    const slot = VALID_SVG_OVERLAY_SLOTS.includes(ov.slot) ? ov.slot : "center-insert";
    const url = resolveProjectSvgUrl(ov.svg, resolvedProjectDir, opts?.svgDataMap);

    let dimBgEl = null;
    if (ov.dimBg) {
      dimBgEl = doc.createElement("div");
      dimBgEl.className = "le-svg-dim-bg";
      dimBgEl.id = `overlay-svg-dim-${shotKey}-${idx}`;
      layer.appendChild(dimBgEl);
    }

    const el = doc.createElement("div");
    el.className = `le-svg-overlay le-svg-slot-${slot}`;
    el.id = `overlay-svg-${shotKey}-${idx}`;
    el.setAttribute("data-safe-check", "true");
    el.setAttribute("data-svg-slot", slot);

    const img = doc.createElement("img");
    img.className = "le-svg-img";
    img.alt = typeof ov.id === "string" ? ov.id : `svg-${idx}`;
    if ("decoding" in img) img.decoding = "sync";
    if (url) {
      img.src = url;
      if (typeof Image === "function") {
        const pre = new Image();
        pre.src = url;
        pre.decode?.().catch(() => {});
      }
    }

    if (slot === "phone-screen") {
      const statusBar = doc.createElement("div");
      statusBar.className = "le-phone-status";
      const timeSpan = doc.createElement("span");
      timeSpan.textContent = "9:41";
      const sigSpan = doc.createElement("span");
      sigSpan.textContent = "5G  100%";
      statusBar.append(timeSpan, sigSpan);

      const notch = doc.createElement("div");
      notch.className = "le-phone-notch";

      const screen = doc.createElement("div");
      screen.className = "le-phone-screen";
      screen.appendChild(img);

      const homeBar = doc.createElement("div");
      homeBar.className = "le-phone-home-bar";

      el.append(statusBar, notch, screen, homeBar);
    } else {
      el.appendChild(img);
    }

    layer.appendChild(el);
    svgObjs.push({ index: idx, slot, el, dimBgEl, img });
  });

  return { povObj, contextObj, statObj, rankObj, stampObj, toastObj, svgObjs };
}

function defaultClampToSafeBounds(
  el,
  desiredLeft,
  desiredTop,
  extraY = 0,
  maxScale = 1.06,
  centerOrigin = false,
  customMinTop = SAFE_OVERLAY_BOUNDS.yMin,
  customMaxBottom = SAFE_OVERLAY_BOUNDS.yMax
) {
  const w = el.offsetWidth || parseFloat(el.style.width) || 0;
  const h = el.offsetHeight || parseFloat(el.style.height) || 0;
  const padX = centerOrigin ? Math.ceil(w * Math.max(0, maxScale - 1) * 0.5 + 8) : 0;
  const padY = centerOrigin ? Math.ceil(h * Math.max(0, maxScale - 1) * 0.5 + 14) : Math.ceil(h * Math.max(0, maxScale - 1));
  const minLeft = SAFE_OVERLAY_BOUNDS.xMin + padX;
  const maxLeft = Math.max(minLeft, SAFE_OVERLAY_BOUNDS.xMax - w - padX);
  const effectiveMaxBottom = Math.min(
    SAFE_OVERLAY_BOUNDS.yMax,
    Number.isFinite(Number(customMaxBottom)) ? Number(customMaxBottom) : SAFE_OVERLAY_BOUNDS.yMax
  );
  const minTop = Math.max(SAFE_OVERLAY_BOUNDS.yMin + (centerOrigin ? padY : 0), customMinTop);
  const maxTop = Math.max(minTop, effectiveMaxBottom - h - padY - Math.max(0, extraY));
  const left = clamp(desiredLeft, minLeft, maxLeft);
  const top = clamp(desiredTop, minTop, maxTop);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  return { left, top, w, h };
}

/**
 * Position and animate the top-left contextHud widget so `titleStamp` can yield to it.
 * @returns {number} updated occupiedTopBottom
 */
export function seekStoryHudContext(hudObj, hudState, opts = {}) {
  let occupiedTopBottom = Number.isFinite(Number(opts?.occupiedTopBottom))
    ? Number(opts.occupiedTopBottom)
    : SAFE_OVERLAY_BOUNDS.yMin;
  if (!hudObj?.contextObj) return occupiedTopBottom;

  const clampFn = opts?.clampElementToSafeBounds || defaultClampToSafeBounds;
  const cs = hudState?.contextHud;
  const { el } = hudObj.contextObj;
  if (!cs || !cs.visible) {
    el.style.display = "none";
    return occupiedTopBottom;
  }

  el.style.display = "flex";
  el.style.opacity = String(cs.opacity);
  const placed = clampFn(el, cs.bounds.x, cs.bounds.y, 0, 1.03, false, cs.bounds.y);
  el.style.transform = `scale(${cs.scale})`;
  return Math.max(occupiedTopBottom, placed.top + placed.h + 14);
}

/**
 * Seek all mounted Story HUD widgets deterministically.
 *
 * @param {object|null} hudObj
 * @param {object|null} hudState
 * @param {{ occupiedTopBottom?: number, skipContextHud?: boolean, clampElementToSafeBounds?: Function }} [opts]
 * @returns {number} updated occupiedTopBottom
 */
export function seekStoryHud(hudObj, hudState, opts = {}) {
  let occupiedTopBottom = Number.isFinite(Number(opts?.occupiedTopBottom))
    ? Number(opts.occupiedTopBottom)
    : SAFE_OVERLAY_BOUNDS.yMin;
  if (!hudObj || !hudState) return occupiedTopBottom;

  const clampFn = opts?.clampElementToSafeBounds || defaultClampToSafeBounds;

  if (hudObj.povObj) {
    hudObj.povObj.wrap.style.display = hudState.povFrame?.visible ? "block" : "none";
  }

  if (!opts?.skipContextHud) {
    occupiedTopBottom = seekStoryHudContext(hudObj, hudState, {
      occupiedTopBottom,
      clampElementToSafeBounds: clampFn,
    });
  }

  function placeDomCard(card, cardState, withTranslateY = false) {
    const safeCenterX = SAFE_OVERLAY_BOUNDS.xMin + (SAFE_OVERLAY_BOUNDS.xMax - SAFE_OVERLAY_BOUNDS.xMin) * 0.5;
    const cardW = card.offsetWidth || cardState.bounds.w;
    const cardH = card.offsetHeight || cardState.bounds.h;
    const desiredX = clamp(Math.round(safeCenterX - cardW * 0.5), SAFE_OVERLAY_BOUNDS.xMin, SAFE_OVERLAY_BOUNDS.xMax - cardW);
    const desiredY = Math.max(cardState.bounds.y, occupiedTopBottom + 4);
    const avail = SAFE_OVERLAY_BOUNDS.yMax - 14 - desiredY;
    const tyPrefix = withTranslateY ? `translateY(${cardState.translateY}px) ` : "";
    if (cardH > avail && avail >= 96) {
      const fitScale = Math.max(0.65, avail / cardH);
      card.style.transformOrigin = "center top";
      card.style.left = `${desiredX}px`;
      card.style.top = `${desiredY}px`;
      card.style.transform = `${tyPrefix}scale(${+(cardState.scale * fitScale).toFixed(4)})`;
      occupiedTopBottom = Math.max(occupiedTopBottom, desiredY + Math.round(cardH * fitScale) + 14);
    } else {
      card.style.transformOrigin = "";
      const placed = clampFn(card, desiredX, desiredY, 0, 1.03, true);
      card.style.transform = `${tyPrefix}scale(${cardState.scale})`;
      occupiedTopBottom = Math.max(occupiedTopBottom, placed.top + placed.h + 14);
    }
  }

  // statCard
  if (hudObj.statObj) {
    const ss = hudState.statCard;
    const { card, valueEl } = hudObj.statObj;
    if (!ss || !ss.visible) {
      card.style.display = "none";
    } else {
      card.style.display = "flex";
      card.style.opacity = String(ss.opacity);
      if (ss.formattedValue) valueEl.textContent = ss.formattedValue;
      placeDomCard(card, ss, true);
    }
  }

  // rankCard
  if (hudObj.rankObj) {
    const rs = hudState.rankCard;
    const { card, rowObjs } = hudObj.rankObj;
    if (!rs || !rs.visible) {
      card.style.display = "none";
    } else {
      card.style.display = "flex";
      card.style.opacity = String(rs.opacity);
      rowObjs.forEach((rObj, idx) => {
        const rState = rs.rows[idx];
        if (!rState || !rState.visible) {
          rObj.rowEl.style.opacity = "0";
          rObj.rowEl.style.transform = "translateX(-22px)";
        } else {
          rObj.rowEl.style.opacity = String(rState.opacity);
          rObj.rowEl.style.transform = `translateX(${rState.translateX}px)`;
        }
      });
      placeDomCard(card, rs, false);
    }
  }

  // stampGrid
  if (hudObj.stampObj) {
    const gs = hudState.stampGrid;
    const { card, itemObjs } = hudObj.stampObj;
    if (!gs || !gs.visible) {
      card.style.display = "none";
    } else {
      card.style.display = "flex";
      card.style.opacity = String(gs.opacity);
      itemObjs.forEach((sObj, idx) => {
        const sState = gs.stamps[idx];
        if (!sState || !sState.visible) {
          sObj.item.style.opacity = "0";
          sObj.item.style.transform = `rotate(${sState?.tiltDeg ?? 0}deg) scale(1.55)`;
        } else {
          sObj.item.style.opacity = String(sState.opacity);
          sObj.item.style.transform = `rotate(${sState.tiltDeg}deg) scale(${sState.scale})`;
        }
      });
      placeDomCard(card, gs, false);
    }
  }

  // factToast
  if (hudObj.toastObj) {
    const fs = hudState.factToast;
    const { card } = hudObj.toastObj;
    if (!fs || !fs.visible) {
      card.style.display = "none";
    } else {
      card.style.display = "flex";
      card.style.opacity = String(fs.opacity);
      placeDomCard(card, fs, true);
    }
  }

  // svgOverlays[]
  if (Array.isArray(hudObj.svgObjs) && hudObj.svgObjs.length > 0) {
    const svgStateByIdx = new Map((hudState.svgOverlays || []).map((s) => [s.index, s]));
    for (const sObj of hudObj.svgObjs) {
      const ss = svgStateByIdx.get(sObj.index);
      if (!ss || !ss.visible) {
        sObj.el.style.display = "none";
        if (sObj.dimBgEl) sObj.dimBgEl.style.display = "none";
        continue;
      }
      if (sObj.dimBgEl) {
        sObj.dimBgEl.style.display = "block";
        sObj.dimBgEl.style.opacity = String(ss.opacity);
      }
      sObj.el.style.display = "flex";
      sObj.el.style.opacity = String(ss.opacity);
      sObj.el.style.width = `${ss.bounds.w}px`;
      sObj.el.style.height = `${ss.bounds.h}px`;
      const placed = clampFn(
        sObj.el,
        ss.bounds.x,
        ss.bounds.y,
        0,
        1.03,
        true,
        SAFE_SVG_OVERLAY_BOUNDS.yMin,
        SAFE_SVG_OVERLAY_BOUNDS.yMax
      );
      sObj.el.style.transform = `translateY(${ss.translateY}px) scale(${ss.scale})`;
      occupiedTopBottom = Math.max(occupiedTopBottom, placed.top + placed.h + 14);
    }
  }

  return occupiedTopBottom;
}

/**
 * Collect DOM bounding boxes for all visible foreground Story HUD widgets.
 * `povFrame` is excluded because it is a full-viewport framing layer behind HUD & subtitles.
 *
 * @param {object|null} hudObj
 * @returns {Array<{ id: string, kind: string, x: number, y: number, w: number, h: number }>}
 */
export function collectStoryHudBounds(hudObj) {
  if (!hudObj) return [];
  const results = [];
  const collect = (el, kind) => {
    if (!el || el.style.display === "none") return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    results.push({ id: el.id, kind, x: r.left, y: r.top, w: r.width, h: r.height });
  };
  if (hudObj.contextObj) collect(hudObj.contextObj.el, "contextHud");
  if (hudObj.statObj) collect(hudObj.statObj.card, "statCard");
  if (hudObj.rankObj) collect(hudObj.rankObj.card, "rankCard");
  if (hudObj.stampObj) collect(hudObj.stampObj.card, "stampGrid");
  if (hudObj.toastObj) collect(hudObj.toastObj.card, "factToast");
  if (Array.isArray(hudObj.svgObjs)) {
    for (const sObj of hudObj.svgObjs) collect(sObj.el, "svgOverlay");
  }
  return results;
}
