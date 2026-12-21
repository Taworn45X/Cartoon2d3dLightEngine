/**
 * Deterministic 9:16 Explainer Motion Overlay Renderer (1080x1920).
 * Renders comic-bold titleStamp (16-angle radial #1a1220 outline, -2deg tilt,
 * warm gradient + 3D shadow), unified dark-slate meters[] card, comic tag callouts[],
 * plus 5 universal visual explanation widgets:
 *   - eraBadge (top-left pill with inline SVG icon)
 *   - failureMark (comic red X or green check stamp)
 *   - crossOutTag (animated strike-through wrong -> highlighted right)
 *   - magnifierBubble (240px animated SVG zoom lens for 6 kinds + counter)
 *   - compareCard (dashed ghost comparison card + proportion bar)
 *   - Story HUD widgets (contextHud, factToast, statCard, rankCard, stampGrid, povFrame)
 * All strictly clamped inside the 9:16 safe zone (x: 96..900, y: 180..1300).
 */

import {
  evaluateContextHudState,
  evaluateStoryHudState,
  mountStoryHud,
  seekStoryHudContext,
  seekStoryHud,
  collectStoryHudBounds,
} from "./story-hud.mjs";

export const SAFE_OVERLAY_BOUNDS = Object.freeze({
  xMin: 96,
  xMax: 900,
  yMin: 180,
  yMax: 1300,
  frameWidth: 1080,
  frameHeight: 1920,
});

const OUTLINE_COLOR = "#1a1220";
const DEFAULT_TITLE_COLOR = "#ffd23f";
const DEFAULT_METER_COLOR = "#38d9a9";
const DEFAULT_CALLOUT_COLOR = "#ffd23f";
const DEFAULT_ERA_COLOR = "#ffd23f";
const DEFAULT_COMPARE_COLOR = "#ffd23f";

const SVG_NS = "http://www.w3.org/2000/svg";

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

function easeOutBack(x, c1 = 2.4) {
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

const THAI_COMB_RE = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g;

function estimateLines(text, charsPerLine = 20) {
  const base = String(text || "").trim().replace(THAI_COMB_RE, "");
  const len = [...base].length;
  return Math.max(1, Math.ceil(len / Math.max(6, charsPerLine)));
}

function buildTitleGradient(color) {
  const base = color || DEFAULT_TITLE_COLOR;
  if (base.toLowerCase() === DEFAULT_TITLE_COLOR) {
    return "linear-gradient(180deg, #fff9cc 0%, #ffd23f 52%, #ff8c2b 100%)";
  }
  return `linear-gradient(180deg, #ffffff 0%, ${base} 52%, ${base} 100%)`;
}

function buildRadialOutlineShadow(radius = 7, color = OUTLINE_COLOR) {
  const shadows = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    shadows.push(`${+(Math.cos(angle) * radius).toFixed(2)}px ${+(Math.sin(angle) * radius).toFixed(2)}px 0 ${color}`);
  }
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    shadows.push(`${+(Math.cos(angle) * radius * 0.5).toFixed(2)}px ${+(Math.sin(angle) * radius * 0.5).toFixed(2)}px 0 ${color}`);
  }
  shadows.push(`0 8px 0 ${color}`, `-4px 9px 0 ${color}`, `4px 9px 0 ${color}`, `0 14px 24px rgba(0, 0, 0, 0.42)`);
  return shadows.join(", ");
}

function buildHeadAvoidZones(avoidRects) {
  if (!Array.isArray(avoidRects)) return [];
  const zones = [];
  for (const r of avoidRects) {
    if (!r || typeof r !== "object") continue;
    if (typeof r.id === "string" && r.id.startsWith("mechanism-")) continue;
    const x = Number(r.x);
    const y = Number(r.y);
    const w = Number(r.w);
    const h = Number(r.h);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) continue;
    if (w <= 0 || h <= 0) continue;
    zones.push({ x, y, w, h: Math.max(24, h * 0.4) });
  }
  return zones;
}

function rectOverlapArea(a, b) {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

function nudgeCalloutClearOfHeads(x, y, w, h, headZones, bounds) {
  const baseX = clamp(x, bounds.minX, bounds.maxX);
  const baseY = clamp(y, bounds.minY, bounds.maxY);
  if (!headZones.length) return { x: baseX, y: baseY, nudged: false };

  const totalOverlap = (cx, cy) => {
    const rect = { x: cx, y: cy, w, h };
    let sum = 0;
    for (const hz of headZones) sum += rectOverlapArea(rect, hz);
    return sum;
  };

  if (totalOverlap(baseX, baseY) <= 0) {
    return { x: baseX, y: baseY, nudged: false };
  }

  const candidates = [{ x: baseX, y: baseY }];
  for (const hz of headZones) {
    const rect = { x: baseX, y: baseY, w, h };
    if (rectOverlapArea(rect, hz) <= 0) continue;
    const aboveY = Math.round(hz.y - h - 16);
    const leftX = Math.round(hz.x - w - 18);
    const rightX = Math.round(hz.x + hz.w + 18);
    const belowY = Math.round(hz.y + hz.h + 14);
    candidates.push(
      { x: baseX, y: aboveY },
      { x: leftX, y: baseY },
      { x: rightX, y: baseY },
      { x: leftX, y: aboveY },
      { x: rightX, y: aboveY },
      { x: baseX, y: belowY }
    );
  }

  let bestX = baseX;
  let bestY = baseY;
  let bestOverlap = Infinity;
  let bestDist = Infinity;

  for (const cand of candidates) {
    const cx = clamp(cand.x, bounds.minX, bounds.maxX);
    const cy = clamp(cand.y, bounds.minY, bounds.maxY);
    const ov = totalOverlap(cx, cy);
    const dist = Math.hypot(cx - baseX, cy - baseY);
    if (ov < bestOverlap - 1e-6 || (Math.abs(ov - bestOverlap) <= 1e-6 && dist < bestDist)) {
      bestOverlap = ov;
      bestDist = dist;
      bestX = cx;
      bestY = cy;
    }
  }

  return { x: bestX, y: bestY, nudged: bestX !== baseX || bestY !== baseY };
}

function resolveAnchorPoint(spec, opts, frameW, frameH, defaultNorm = [0.5, 0.5]) {
  let anchorX = frameW * defaultNorm[0];
  let anchorY = frameH * defaultNorm[1];
  let anchorVisible = true;
  let source = "default";

  const hasWorld = Array.isArray(spec?.worldPos) && spec.worldPos.length === 3;
  const hasScreen = Array.isArray(spec?.screenPos) && spec.screenPos.length === 2;

  if (hasWorld && typeof opts?.projectWorldPoint === "function") {
    const proj = opts.projectWorldPoint(
      Number(spec.worldPos[0]) || 0,
      Number(spec.worldPos[1]) || 0,
      Number(spec.worldPos[2]) || 0
    );
    if (proj && proj.visible !== false && Number.isFinite(proj.x) && Number.isFinite(proj.y)) {
      anchorX = proj.x;
      anchorY = proj.y;
      anchorVisible = true;
      source = "worldPos";
    } else if (hasScreen) {
      anchorX = Number(spec.screenPos[0]) * frameW;
      anchorY = Number(spec.screenPos[1]) * frameH;
      anchorVisible = true;
      source = "screenPos";
    } else {
      anchorVisible = false;
      source = "worldPos-culled";
    }
  } else if (hasScreen) {
    anchorX = Number(spec.screenPos[0]) * frameW;
    anchorY = Number(spec.screenPos[1]) * frameH;
    anchorVisible = true;
    source = "screenPos";
  } else if (hasWorld) {
    source = "worldPos-fallback";
  }

  return { anchorX, anchorY, anchorVisible, source };
}

/**
 * Pure deterministic evaluator for shot explainer overlays at normalized shot progress [0..1].
 * Safe to call in Node unit tests without a DOM.
 *
 * @param {object|null|undefined} shot
 * @param {number} progress
 * @param {{ projectWorldPoint?: (x:number, y:number, z:number) => { x:number, y:number, visible?:boolean }, avoidRects?: Array, t?: number, frameWidth?: number, frameHeight?: number }} [opts]
 */
function isCleanStoryHud(storyboardOrOpts, shot) {
  const narrativeMode = storyboardOrOpts?.narrativeMode ?? shot?.narrativeMode;
  const hudMode = storyboardOrOpts?.hudMode ?? shot?.hudMode;
  return narrativeMode === "story" || hudMode === "clean";
}

function sanitizeShotForCleanHud(shot, cleanHud) {
  if (!cleanHud || !shot || typeof shot !== "object") return shot;
  const out = { ...shot };
  if (out.compareCard && !out.compareCard.forceShow) delete out.compareCard;
  if (Array.isArray(out.meters)) {
    const kept = out.meters.filter((m) => m && m.forceShow === true);
    if (kept.length > 0) out.meters = kept;
    else delete out.meters;
  }
  for (const key of ["statCard", "rankCard", "stampGrid", "factToast", "contextHud"]) {
    if (out[key] && !out[key].forceShow) delete out[key];
  }
  return out;
}

export function evaluateExplainerOverlayState(rawShot, progress = 0, opts = {}) {
  const shot = sanitizeShotForCleanHud(rawShot, isCleanStoryHud(opts, rawShot));
  const p = clamp01(progress);
  const timeSec = Number.isFinite(Number(opts?.t)) ? Number(opts.t) : p * 3.0;
  const frameW = Number(opts?.frameWidth) || SAFE_OVERLAY_BOUNDS.frameWidth;
  const frameH = Number(opts?.frameHeight) || SAFE_OVERLAY_BOUNDS.frameHeight;
  const { xMin, xMax, yMin, yMax } = SAFE_OVERLAY_BOUNDS;
  const safeW = xMax - xMin; // 804
  const safeCenterX = xMin + safeW * 0.5; // 498
  const headZones = buildHeadAvoidZones(opts?.avoidRects);

  // 0. eraBadge (top-left pill at x: 96, y: 186)
  let eraBadge = null;
  let reservedTopBottom = yMin;
  const rawEra = shot?.eraBadge;
  if (rawEra && typeof rawEra.text === "string" && rawEra.text.trim().length > 0) {
    const eraW = clamp(120 + [...rawEra.text].length * 16, 180, 520);
    const eraH = 48;
    const popP = clamp01(p / 0.12);
    eraBadge = {
      visible: true,
      text: rawEra.text,
      icon: rawEra.icon || "clock",
      color: rawEra.color || DEFAULT_ERA_COLOR,
      scale: +(0.85 + 0.15 * easeOutBack(popP, 1.8)).toFixed(4),
      opacity: +clamp01(popP * 3).toFixed(4),
      bounds: { x: xMin, y: 186, w: eraW, h: eraH },
    };
    reservedTopBottom = Math.max(reservedTopBottom, 252);
  }

  // 0b. contextHud (top-left persistent Day-in-the-Life anchor; coordinates with eraBadge & titleStamp)
  const contextHud = evaluateContextHudState(shot, p, { minY: eraBadge ? 252 : 184 });
  if (contextHud && contextHud.visible) {
    reservedTopBottom = Math.max(reservedTopBottom, contextHud.bounds.y + contextHud.bounds.h + 14);
  }

  // 1. titleStamp (centered in safe lane x: 96..900; shifts >= 252 when eraBadge/contextHud is present)
  let titleStamp = null;
  const rawTs = shot?.titleStamp;
  if (rawTs && typeof rawTs.text === "string" && rawTs.text.trim().length > 0) {
    const win = resolveWindowState(p, rawTs.at ?? 0, rawTs.duration ?? 1);
    const eased = easeOutBack(win.popP, 2.4);
    const boxW = 720;
    const hasPrefix = typeof rawTs.prefix === "string" && rawTs.prefix.trim().length > 0;
    const titleLines = estimateLines(rawTs.text, 16);
    const boxH = (hasPrefix ? 46 : 0) + titleLines * 108 + 20;
    const minTitleY = Math.max(
      eraBadge ? 252 : yMin + 14,
      contextHud ? contextHud.bounds.y + contextHud.bounds.h + 16 : yMin + 14
    );
    const defaultTitleY = Math.max(eraBadge ? 258 : 204, minTitleY);
    const maxAllowedY = Math.max(minTitleY, yMax - boxH - 28);
    const clampedY = clamp(Number.isFinite(Number(rawTs.y)) ? Number(rawTs.y) : defaultTitleY, minTitleY, maxAllowedY);
    const scale = win.active ? +(0.65 + 0.35 * eased).toFixed(4) : 0;
    const opacity = win.active ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;
    const translateY = win.active ? +((1 - eased) * 24).toFixed(2) : 24;
    const boxX = Math.round(safeCenterX - boxW * 0.5);

    if (clampedY < 540) {
      reservedTopBottom = Math.max(reservedTopBottom, clampedY + boxH + 16);
    }

    titleStamp = {
      visible: win.active,
      text: rawTs.text,
      prefix: hasPrefix ? rawTs.prefix : "",
      color: rawTs.color || DEFAULT_TITLE_COLOR,
      at: win.at,
      duration: win.duration,
      tiltDeg: -2,
      scale,
      opacity,
      translateY,
      bounds: {
        x: boxX,
        y: clampedY,
        w: boxW,
        h: boxH,
      },
    };
  }

  // 1b. crossOutTag (dark slate pill card with animated strike-through on wrong + highlighted right)
  let crossOutTag = null;
  const rawCross = shot?.crossOutTag;
  if (rawCross && typeof rawCross.wrong === "string" && typeof rawCross.right === "string") {
    const win = resolveWindowState(p, rawCross.at ?? 0, rawCross.duration ?? 1);
    const eased = easeOutBack(win.popP, 2.0);
    const crossW = 580;
    const crossH = 136;
    const crossX = Math.round(safeCenterX - crossW * 0.5);
    const minCrossY = eraBadge ? 254 : yMin + 12;
    const defaultCrossY = Math.max(minCrossY, reservedTopBottom + 6);
    const maxCrossY = Math.max(minCrossY, yMax - crossH - 16);
    const crossY = clamp(Number.isFinite(Number(rawCross.y)) ? Number(rawCross.y) : defaultCrossY, minCrossY, maxCrossY);
    const crossAt = clamp01(rawCross.crossAt ?? 0.35);
    const crossProgress = win.active ? clamp01((p - crossAt) / 0.16) : 0;
    const scale = win.active ? +(0.86 + 0.14 * eased).toFixed(4) : 0;
    const opacity = win.active ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;

    if (!Number.isFinite(Number(rawCross.y)) || crossY < 620) {
      reservedTopBottom = Math.max(reservedTopBottom, crossY + crossH + 16);
    }

    crossOutTag = {
      visible: win.active,
      wrong: rawCross.wrong,
      right: rawCross.right,
      at: win.at,
      duration: win.duration,
      crossAt,
      crossProgress: +crossProgress.toFixed(4),
      scale,
      opacity,
      bounds: { x: crossX, y: crossY, w: crossW, h: crossH },
    };
  }

  // 1c. compareCard (dashed ghost reference comparison card + proportion bar)
  let compareCard = null;
  const rawCmp = shot?.compareCard;
  if (rawCmp && typeof rawCmp.leftLabel === "string" && typeof rawCmp.rightLabel === "string") {
    const win = resolveWindowState(p, rawCmp.at ?? 0, rawCmp.duration ?? 1);
    const eased = easeOutBack(win.popP, 1.9);
    const cmpW = 620;
    const cmpH = 166;
    const cmpX = Math.round(safeCenterX - cmpW * 0.5);
    const minCmpY = eraBadge ? 256 : yMin + 12;
    const cmpY = clamp(Math.max(minCmpY, reservedTopBottom + 6), minCmpY, Math.max(minCmpY, yMax - cmpH - 16));
    const ratio = clamp(Number.isFinite(Number(rawCmp.ratio)) ? Number(rawCmp.ratio) : 0.5, 0.1, 1);
    const barProgress = +(ratio * smoothstep(clamp01((p - win.at) / 0.32))).toFixed(4);
    const scale = win.active ? +(0.88 + 0.12 * eased).toFixed(4) : 0;
    const opacity = win.active ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;

    reservedTopBottom = Math.max(reservedTopBottom, cmpY + cmpH + 16);

    compareCard = {
      visible: win.active,
      leftLabel: rawCmp.leftLabel,
      leftValue: String(rawCmp.leftValue ?? ""),
      rightLabel: rawCmp.rightLabel,
      rightValue: String(rawCmp.rightValue ?? ""),
      ratio,
      barProgress,
      color: rawCmp.color || DEFAULT_COMPARE_COLOR,
      at: win.at,
      duration: win.duration,
      scale,
      opacity,
      bounds: { x: cmpX, y: cmpY, w: cmpW, h: cmpH },
    };
  }

  // 2. meters[] (unified sleek dark-slate pill card, width 600px centered in x: 96..900)
  const rawMeters = Array.isArray(shot?.meters) ? shot.meters : [];
  const cardW = 600;
  const cardX = Math.round(safeCenterX - cardW * 0.5); // 198..798
  const cardPadY = 18;
  const rowH = 74;
  const rowGap = 14;
  const totalCardH = rawMeters.length
    ? cardPadY * 2 + rawMeters.length * rowH + Math.max(0, rawMeters.length - 1) * rowGap
    : 0;
  const minMeterY = eraBadge ? 254 : yMin + 8;
  const defaultMeterStartY =
    titleStamp && titleStamp.bounds.y < 540
      ? Math.max(398, reservedTopBottom)
      : Math.max(minMeterY, reservedTopBottom + 6);
  const cardY = clamp(defaultMeterStartY, minMeterY, Math.max(minMeterY, yMax - totalCardH - 12));

  const meters = rawMeters.map((m, idx) => {
    const at = clamp01(m?.at ?? 0);
    const visible = p >= at;
    const fromVal = clamp01(m?.value ?? 0);
    const toVal = m?.to !== undefined ? clamp01(m.to) : fromVal;
    const interpT = clamp01((p - at) / Math.max(0.05, 1 - at));
    const easedVal = fromVal + (toVal - fromVal) * smoothstep(interpT);
    const currentValue = +clamp01(easedVal).toFixed(4);
    const rawSegs = Number.isInteger(m?.segments) ? m.segments : Math.round(Number(m?.segments) || 10);
    const segments = clamp(rawSegs, 4, 16);
    const filledSegments = Math.round(currentValue * segments);
    const popP = clamp01((p - at) / 0.12);
    const scale = visible ? +(0.92 + 0.08 * easeOutBack(popP, 1.8)).toFixed(4) : 0;
    const opacity = visible ? +clamp01(popP * 2.5).toFixed(4) : 0;
    const rowY = clamp(cardY + cardPadY + idx * (rowH + rowGap), yMin, yMax - rowH);

    return {
      index: idx,
      visible,
      label: String(m?.label ?? ""),
      from: fromVal,
      to: toVal,
      value: currentValue,
      segments,
      filledSegments,
      color: m?.color || DEFAULT_METER_COLOR,
      at,
      scale,
      opacity,
      bounds: {
        x: cardX,
        y: rowY,
        w: cardW,
        h: rowH,
      },
    };
  });

  const anyMeterVisible = meters.some((m) => m.visible);
  const firstVisibleAt = rawMeters.reduce((minAt, m) => Math.min(minAt, clamp01(m?.at ?? 0)), 1);
  const cardPopP = rawMeters.length ? clamp01((p - firstVisibleAt) / 0.12) : 0;
  const metersCard = rawMeters.length
    ? {
        visible: anyMeterVisible,
        scale: anyMeterVisible ? +(0.92 + 0.08 * easeOutBack(cardPopP, 1.8)).toFixed(4) : 0,
        opacity: anyMeterVisible ? +clamp01(cardPopP * 2.5).toFixed(4) : 0,
        bounds: {
          x: cardX,
          y: cardY,
          w: cardW,
          h: totalCardH,
        },
      }
    : null;

  if (metersCard) {
    reservedTopBottom = Math.max(reservedTopBottom, cardY + totalCardH + 20);
  }

  // 3. callouts[] (chunky comic tag pill with downward triangle pointer right above target point)
  const rawCallouts = Array.isArray(shot?.callouts) ? shot.callouts : [];
  const badgeW = 260;
  const badgeH = 56;
  const pointerGap = 20;
  const callouts = rawCallouts.map((c, idx) => {
    const win = resolveWindowState(p, c?.at ?? 0, c?.duration ?? 1);
    const { anchorX, anchorY, anchorVisible, source } = resolveAnchorPoint(c, opts, frameW, frameH, [0.46, 0.46]);
    const visible = win.active && anchorVisible;
    const eased = easeOutBack(win.popP, 2.1);
    const scale = visible ? +(0.72 + 0.28 * eased).toFixed(4) : 0;
    const opacity = visible ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;

    const clampedAnchorX = clamp(anchorX, xMin + 24, xMax - 24);
    const clampedAnchorY = clamp(anchorY, yMin + badgeH + pointerGap, yMax);
    const rawBadgeX = clamp(Math.round(clampedAnchorX - badgeW * 0.5), xMin, xMax - badgeW);
    const rawBadgeY = clamp(Math.round(clampedAnchorY - badgeH - pointerGap), yMin, yMax - badgeH - pointerGap);
    const avoided = nudgeCalloutClearOfHeads(rawBadgeX, rawBadgeY, badgeW, badgeH, headZones, {
      minX: xMin,
      maxX: xMax - badgeW,
      minY: yMin,
      maxY: yMax - badgeH - pointerGap,
    });

    return {
      index: idx,
      visible,
      text: String(c?.text ?? ""),
      color: c?.color || DEFAULT_CALLOUT_COLOR,
      source,
      nudged: avoided.nudged,
      at: win.at,
      duration: win.duration,
      scale,
      opacity,
      anchor: { x: +clampedAnchorX.toFixed(1), y: +clampedAnchorY.toFixed(1) },
      bounds: { x: avoided.x, y: avoided.y, w: badgeW, h: badgeH },
    };
  });

  // 4. magnifierBubble (240px circular animated SVG zoom lens + bottom pill + optional counter)
  let magnifierBubble = null;
  const rawMag = shot?.magnifierBubble;
  if (rawMag && typeof rawMag.label === "string" && rawMag.label.trim().length > 0) {
    const win = resolveWindowState(p, rawMag.at ?? 0, rawMag.duration ?? 1);
    const { anchorX, anchorY, anchorVisible, source } = resolveAnchorPoint(rawMag, opts, frameW, frameH, [0.5, 0.46]);
    const visible = win.active && anchorVisible;
    const eased = easeOutBack(win.popP, 2.2);
    const scale = visible ? +(0.68 + 0.32 * eased).toFixed(4) : 0;
    const opacity = visible ? +(clamp01(win.popP * 2.5) * win.fadeOut).toFixed(4) : 0;

    const hasCounter = Number.isFinite(Number(rawMag.counterFrom)) && Number.isFinite(Number(rawMag.counterTo));
    const hasSub = typeof rawMag.sublabel === "string" && rawMag.sublabel.trim().length > 0;
    const magW = 290;
    const magH = 264 + (hasCounter ? 44 : 0) + (hasSub ? 28 : 0) + 42;
    const minMagY = Math.max(yMin + 12, reservedTopBottom < 520 ? reservedTopBottom : yMin + 12);
    const maxMagY = Math.max(minMagY, yMax - magH - 12);

    const rawMagX = clamp(Math.round(anchorX - magW * 0.5), xMin + 8, xMax - magW - 8);
    const rawMagY = clamp(Math.round(anchorY - magH * 0.5), minMagY, maxMagY);
    const avoided = nudgeCalloutClearOfHeads(rawMagX, rawMagY, magW, magH, headZones, {
      minX: xMin + 8,
      maxX: xMax - magW - 8,
      minY: minMagY,
      maxY: maxMagY,
    });

    let counterValue = null;
    let counterFormatted = "";
    if (hasCounter) {
      const cFrom = Number(rawMag.counterFrom);
      const cTo = Number(rawMag.counterTo);
      const cT = smoothstep(clamp01((p - win.at) / Math.max(0.1, win.span * 0.78)));
      counterValue = Math.round(cFrom + (cTo - cFrom) * cT);
      const formattedNum = counterValue.toLocaleString("en-US");
      const unit = typeof rawMag.counterUnit === "string" && rawMag.counterUnit.trim() ? ` ${rawMag.counterUnit.trim()}` : "";
      counterFormatted = `${formattedNum}${unit}`;
    }

    magnifierBubble = {
      visible,
      label: rawMag.label,
      sublabel: hasSub ? rawMag.sublabel : "",
      kind: rawMag.kind || "molecules",
      counterValue,
      counterFormatted,
      counterUnit: typeof rawMag.counterUnit === "string" ? rawMag.counterUnit : "",
      source,
      nudged: avoided.nudged,
      phase: +(timeSec % 100).toFixed(4),
      at: win.at,
      duration: win.duration,
      scale,
      opacity,
      anchor: { x: +anchorX.toFixed(1), y: +anchorY.toFixed(1) },
      bounds: { x: avoided.x, y: avoided.y, w: magW, h: magH },
    };
  }

  // 5. failureMark (chunky comic red X or green check stamp)
  let failureMark = null;
  const rawFail = shot?.failureMark;
  if (rawFail && typeof rawFail === "object") {
    const win = resolveWindowState(p, rawFail.at ?? 0, rawFail.duration ?? 1);
    const { anchorX, anchorY, anchorVisible, source } = resolveAnchorPoint(rawFail, opts, frameW, frameH, [0.5, 0.52]);
    const visible = win.active && anchorVisible;
    const eased = easeOutBack(win.popP, 2.5);
    const scale = visible ? +(0.55 + 0.45 * eased).toFixed(4) : 0;
    const opacity = visible ? +(clamp01(win.popP * 2.8) * win.fadeOut).toFixed(4) : 0;

    const hasLabel = typeof rawFail.label === "string" && rawFail.label.trim().length > 0;
    const fmW = hasLabel ? 220 : 148;
    const fmH = hasLabel ? 192 : 148;
    const minFmY = Math.max(yMin + 12, reservedTopBottom < 460 ? reservedTopBottom : yMin + 12);
    const maxFmY = Math.max(minFmY, yMax - fmH - 14);
    const fmX = clamp(Math.round(anchorX - fmW * 0.5), xMin + 10, xMax - fmW - 10);
    const fmY = clamp(Math.round(anchorY - fmH * 0.5), minFmY, maxFmY);

    failureMark = {
      visible,
      kind: rawFail.kind === "check" ? "check" : "cross",
      label: hasLabel ? rawFail.label : "",
      source,
      at: win.at,
      duration: win.duration,
      scale,
      opacity,
      anchor: { x: +anchorX.toFixed(1), y: +anchorY.toFixed(1) },
      bounds: { x: fmX, y: fmY, w: fmW, h: fmH },
    };
  }

  const storyHud = evaluateStoryHudState(shot, p, {
    reservedTopBottom,
    contextHudState: contextHud,
  });
  reservedTopBottom = storyHud.reservedTopBottom;

  return {
    progress: p,
    eraBadge,
    titleStamp,
    crossOutTag,
    compareCard,
    metersCard,
    meters,
    callouts,
    magnifierBubble,
    failureMark,
    storyHud,
    contextHud: storyHud.contextHud,
    factToast: storyHud.factToast,
    statCard: storyHud.statCard,
    rankCard: storyHud.rankCard,
    stampGrid: storyHud.stampGrid,
    svgOverlays: storyHud.svgOverlays,
    povFrame: storyHud.povFrame,
  };
}

function createEraIconSvg(doc, iconName, color) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "le-era-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  const strokeCol = OUTLINE_COLOR;
  const fillCol = color || DEFAULT_ERA_COLOR;

  const addPath = (d, fill = fillCol, stroke = strokeCol, sw = "1.8") => {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", fill);
    p.setAttribute("stroke", stroke);
    p.setAttribute("stroke-width", sw);
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    svg.appendChild(p);
  };

  if (iconName === "flame") {
    addPath("M12 2C12 2 18 7.5 18 13.2C18 17.2 15.2 21 12 21C8.8 21 6 17.2 6 13.2C6 10.6 7.4 8.2 8.8 6.8C9 9 10.2 9.8 10.2 9.8C9.8 7 12 2 12 2Z", "#ff6b35");
    addPath("M12 12C12 12 14.5 14.3 14.5 16.5C14.5 18.2 13.4 19.5 12 19.5C10.6 19.5 9.5 18.2 9.5 16.5C9.5 14.8 12 12 12 12Z", "#ffd23f", "none");
  } else if (iconName === "wave") {
    addPath("M2 9C4.5 6 7 6 9.5 9C12 12 14.5 12 17 9C19 6.6 20.5 6.6 22 9", "none", "#38bdf8", "3");
    addPath("M2 15C4.5 12 7 12 9.5 15C12 18 14.5 18 17 15C19 12.6 20.5 12.6 22 15", "none", "#ffd23f", "3");
  } else if (iconName === "home") {
    addPath("M3 11L12 3L21 11V20H15V14H9V20H3V11Z", "#ffd23f");
  } else if (iconName === "flask") {
    addPath("M9 3H15M10 3V8.5L5 18.5C4.5 19.5 5.2 21 6.5 21H17.5C18.8 21 19.5 19.5 19 18.5L14 8.5V3", "#38d9a9");
  } else if (iconName === "leaf") {
    addPath("M19 4C12 4 6 8 5 15C4.6 17.5 6 19 8.5 19C15.5 19 20 13 19 4Z", "#51cf66");
    addPath("M5 19C8 15 12 12 16 9", "none", strokeCol, "2");
  } else if (iconName === "heart") {
    addPath("M12 20.5C12 20.5 4 15.2 4 9.2C4 6.4 6.2 4.5 8.6 4.5C10.3 4.5 11.4 5.4 12 6.5C12.6 5.4 13.7 4.5 15.4 4.5C17.8 4.5 20 6.4 20 9.2C20 15.2 12 20.5 12 20.5Z", "#ff4757");
  } else if (iconName === "gear") {
    addPath("M12 8.5A3.5 3.5 0 1 0 12 15.5A3.5 3.5 0 1 0 12 8.5Z", "none", "#ffd23f", "3");
    addPath("M12 2V5M12 19V22M2 12H5M19 12H22M4.9 4.9L7.1 7.1M16.9 16.9L19.1 19.1M19.1 4.9L16.9 7.1M7.1 16.9L4.9 19.1", "none", "#ffd23f", "2.6");
  } else {
    // clock
    const c = doc.createElementNS(SVG_NS, "circle");
    c.setAttribute("cx", "12");
    c.setAttribute("cy", "12");
    c.setAttribute("r", "9");
    c.setAttribute("fill", fillCol);
    c.setAttribute("stroke", strokeCol);
    c.setAttribute("stroke-width", "2");
    svg.appendChild(c);
    addPath("M12 7V12L15.5 14", "none", strokeCol, "2.2");
  }
  return svg;
}

function createMagnifierInteriorSvg(doc, kind) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "le-mag-svg");
  svg.setAttribute("viewBox", "0 0 224 224");

  const makeEl = (tag, attrs = {}) => {
    const el = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };

  // Subtle background radial grid
  svg.appendChild(makeEl("circle", { cx: 112, cy: 112, r: 96, fill: "none", stroke: "rgba(148,163,184,0.16)", "stroke-width": 1.5, "stroke-dasharray": "6 6" }));
  svg.appendChild(makeEl("circle", { cx: 112, cy: 112, r: 58, fill: "none", stroke: "rgba(148,163,184,0.14)", "stroke-width": 1.5 }));

  const nodes = [];
  if (kind === "molecules") {
    const basePts = [
      [68, 72], [148, 68], [108, 114], [64, 152], [156, 148], [112, 54],
    ];
    for (let i = 0; i < basePts.length; i++) {
      const g = makeEl("g");
      const ring = makeEl("circle", { cx: 0, cy: 0, r: 22, fill: "none", stroke: "#ff922b", "stroke-width": 2.5, opacity: 0.45 });
      const o = makeEl("circle", { cx: 0, cy: 0, r: 13, fill: "#ff4757", stroke: OUTLINE_COLOR, "stroke-width": 3 });
      const h1 = makeEl("circle", { cx: -12, cy: -9, r: 7.5, fill: "#f8fafc", stroke: OUTLINE_COLOR, "stroke-width": 2.5 });
      const h2 = makeEl("circle", { cx: 12, cy: -9, r: 7.5, fill: "#f8fafc", stroke: OUTLINE_COLOR, "stroke-width": 2.5 });
      g.append(ring, h1, h2, o);
      svg.appendChild(g);
      nodes.push({ g, ring, bx: basePts[i][0], by: basePts[i][1] });
    }
  } else if (kind === "waves_filter") {
    const barrier = makeEl("rect", { x: 112, y: 24, width: 12, height: 176, rx: 6, fill: "#94a3b8", stroke: OUTLINE_COLOR, "stroke-width": 3 });
    svg.appendChild(barrier);
    for (let sy = 42; sy <= 182; sy += 28) {
      svg.appendChild(makeEl("rect", { x: 110, y: sy, width: 16, height: 10, rx: 3, fill: "#1e293b" }));
    }
    const waveColors = ["#ffd23f", "#38bdf8", "#ff6b6b"];
    for (let i = 0; i < 3; i++) {
      const path = makeEl("path", { fill: "none", stroke: waveColors[i], "stroke-width": 5, "stroke-linecap": "round" });
      svg.appendChild(path);
      nodes.push({ path, rowY: 64 + i * 48, freq: 0.1 + i * 0.045, amp: 14 - i * 2, blocked: i === 2 });
    }
  } else if (kind === "cells") {
    const specs = [
      { cx: 76, cy: 86, r: 34, fill: "#51cf66" },
      { cx: 146, cy: 96, r: 30, fill: "#38d9a9" },
      { cx: 108, cy: 152, r: 32, fill: "#74c0fc" },
    ];
    for (const sp of specs) {
      const g = makeEl("g");
      const mem = makeEl("circle", { cx: sp.cx, cy: sp.cy, r: sp.r, fill: sp.fill, "fill-opacity": 0.35, stroke: sp.fill, "stroke-width": 4 });
      const nuc = makeEl("circle", { cx: sp.cx, cy: sp.cy, r: sp.r * 0.38, fill: "#ffd23f", stroke: OUTLINE_COLOR, "stroke-width": 3 });
      const org = makeEl("circle", { cx: sp.cx + 14, cy: sp.cy - 10, r: 5, fill: "#ffffff", stroke: OUTLINE_COLOR, "stroke-width": 2 });
      g.append(mem, nuc, org);
      svg.appendChild(g);
      nodes.push({ ...sp, mem, nuc, org });
    }
  } else if (kind === "gears") {
    const buildGear = (cx, cy, r, teeth, fill) => {
      const g = makeEl("g", { transform: `translate(${cx}, ${cy})` });
      for (let i = 0; i < teeth; i++) {
        const ang = (i / teeth) * 360;
        const t = makeEl("rect", {
          x: -7, y: -(r + 9), width: 14, height: 14, rx: 3, fill, stroke: OUTLINE_COLOR, "stroke-width": 2.5,
          transform: `rotate(${ang})`,
        });
        g.appendChild(t);
      }
      g.appendChild(makeEl("circle", { cx: 0, cy: 0, r, fill, stroke: OUTLINE_COLOR, "stroke-width": 4 }));
      g.appendChild(makeEl("circle", { cx: 0, cy: 0, r: r * 0.35, fill: "#1e293b", stroke: OUTLINE_COLOR, "stroke-width": 3 }));
      return g;
    };
    const gA = buildGear(84, 96, 40, 10, "#ffd23f");
    const gB = buildGear(148, 138, 32, 8, "#38bdf8");
    svg.append(gA, gB);
    nodes.push({ gA, gB });
  } else if (kind === "layers") {
    const colors = ["#ff6b6b", "#ffa94d", "#ffd23f", "#4dabf7"];
    for (let i = 0; i < 4; i++) {
      const y = 46 + i * 36;
      svg.appendChild(makeEl("rect", { x: 26, y, width: 172, height: 28, rx: 10, fill: colors[i], stroke: OUTLINE_COLOR, "stroke-width": 3 }));
    }
    for (let i = 0; i < 4; i++) {
      const dot = makeEl("circle", { cx: 58 + i * 36, cy: 40, r: 9, fill: "#ffffff", stroke: OUTLINE_COLOR, "stroke-width": 3 });
      svg.appendChild(dot);
      nodes.push({ dot, x: 58 + i * 36, offset: i * 0.25 });
    }
  } else {
    // particles
    const colors = ["#ffd23f", "#38bdf8", "#ff6b6b", "#51cf66"];
    for (let i = 0; i < 10; i++) {
      const dot = makeEl("circle", { cx: 40, cy: 112, r: 8 + (i % 3) * 2.5, fill: colors[i % colors.length], stroke: OUTLINE_COLOR, "stroke-width": 2.5 });
      svg.appendChild(dot);
      nodes.push({ dot, lane: i % 3, offset: i * 0.1 });
    }
  }

  return { svg, kind, nodes };
}

function updateMagnifierInterior(magObj, progress, phase) {
  const { kind, nodes } = magObj;
  const t = Number(phase) || 0;
  if (kind === "molecules") {
    nodes.forEach((n, i) => {
      const dx = Math.sin(t * 14 + i * 1.7) * 9;
      const dy = Math.cos(t * 11 + i * 2.3) * 9;
      const rot = Math.sin(t * 9 + i) * 28;
      n.g.setAttribute("transform", `translate(${(n.bx + dx).toFixed(1)}, ${(n.by + dy).toFixed(1)}) rotate(${rot.toFixed(1)})`);
      n.ring.setAttribute("r", (18 + 6 * Math.sin(t * 12 + i)).toFixed(1));
    });
  } else if (kind === "waves_filter") {
    nodes.forEach((n) => {
      const maxX = n.blocked ? 110 : 204;
      let d = "";
      for (let x = 20; x <= maxX; x += 6) {
        const y = n.rowY + Math.sin(x * n.freq - t * 9) * n.amp;
        d += `${x === 20 ? "M" : "L"}${x} ${y.toFixed(1)} `;
      }
      n.path.setAttribute("d", d.trim());
    });
  } else if (kind === "cells") {
    nodes.forEach((n, i) => {
      const pulse = Math.sin(t * 6 + i * 1.4);
      n.mem.setAttribute("r", (n.r + pulse * 3).toFixed(1));
      n.nuc.setAttribute("r", (n.r * 0.38 - pulse * 1.8).toFixed(1));
      const ang = t * 3 + i * 2.1;
      n.org.setAttribute("cx", (n.cx + Math.cos(ang) * 16).toFixed(1));
      n.org.setAttribute("cy", (n.cy + Math.sin(ang) * 16).toFixed(1));
    });
  } else if (kind === "gears" && nodes[0]) {
    const degA = progress * 360;
    const degB = -progress * 450 + 22.5;
    nodes[0].gA.setAttribute("transform", `translate(84, 96) rotate(${degA.toFixed(1)})`);
    nodes[0].gB.setAttribute("transform", `translate(148, 138) rotate(${degB.toFixed(1)})`);
  } else if (kind === "layers") {
    nodes.forEach((n) => {
      const u = (progress * 1.6 + n.offset) % 1;
      n.dot.setAttribute("cy", (36 + u * 148).toFixed(1));
    });
  } else if (kind === "particles") {
    nodes.forEach((n) => {
      const u = (progress * 1.8 + n.offset) % 1;
      const x = 28 + u * 168;
      const y = 68 + n.lane * 44 + Math.sin(u * Math.PI * 3 + n.lane) * 14;
      n.dot.setAttribute("cx", x.toFixed(1));
      n.dot.setAttribute("cy", y.toFixed(1));
    });
  }
}

function ensureOverlayStyles(doc) {
  if (!doc || doc.getElementById("lightengine-explainer-overlay-style")) return;
  const style = doc.createElement("style");
  style.id = "lightengine-explainer-overlay-style";
  style.textContent = `
    #explainer-overlay.le-explainer-overlay {
      position: absolute;
      inset: 0;
      width: 1080px;
      height: 1920px;
      pointer-events: none;
      z-index: 20;
      overflow: hidden;
      font-family: "Kanit", "Noto Sans Thai", sans-serif;
    }
    #explainer-overlay .le-shot-layer {
      position: absolute;
      inset: 0;
      display: none;
      pointer-events: none;
    }
    #explainer-overlay .le-era-badge {
      position: absolute;
      left: ${SAFE_OVERLAY_BOUNDS.xMin}px;
      top: 186px;
      max-width: 520px;
      min-height: 48px;
      display: none;
      align-items: center;
      gap: 10px;
      padding: 6px 18px 6px 12px;
      border-radius: 999px;
      background: rgba(22, 20, 38, 0.92);
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 5px 0 rgba(26, 18, 32, 0.55);
      color: #ffffff;
      font-size: 24px;
      font-weight: 800;
      line-height: 1.32;
      white-space: nowrap;
      overflow: hidden;
      transform-origin: left center;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-era-badge span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    #explainer-overlay .le-era-icon {
      width: 26px;
      height: 26px;
      flex-shrink: 0;
    }
    #explainer-overlay .le-title-stamp {
      position: absolute;
      left: 138px;
      width: 720px;
      display: none;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
      transform-origin: center center;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-title-prefix {
      display: inline-block;
      max-width: 100%;
      padding: 6px 22px;
      border-radius: 999px;
      background: ${OUTLINE_COLOR};
      color: #ffd23f;
      border: 3.5px solid #ffd23f;
      box-shadow: 0 5px 0 ${OUTLINE_COLOR}, 0 10px 18px rgba(0, 0, 0, 0.36);
      font-size: 24px;
      font-weight: 800;
      letter-spacing: 0.6px;
      line-height: 1.32;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-title-text-wrap {
      position: relative;
      display: inline-block;
      max-width: 720px;
      font-size: 80px;
      font-weight: 800;
      line-height: 1.32;
      letter-spacing: 0.2px;
      word-break: normal;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-title-outline {
      display: inline-block;
      padding: 16px 12px 10px;
      color: ${OUTLINE_COLOR};
      text-shadow: ${buildRadialOutlineShadow(6.5, OUTLINE_COLOR)};
    }
    #explainer-overlay .le-title-fill {
      position: absolute;
      inset: 0;
      display: inline-block;
      padding: 16px 12px 10px;
      -webkit-background-clip: text;
      background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    #explainer-overlay .le-crossout-card {
      position: absolute;
      left: 208px;
      width: 580px;
      display: none;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 16px 24px 18px;
      border-radius: 22px;
      background: rgba(22, 20, 38, 0.94);
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 8px 0 rgba(26, 18, 32, 0.55), 0 14px 24px rgba(0, 0, 0, 0.36);
      text-align: center;
      transform-origin: center center;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-crossout-wrong-wrap {
      position: relative;
      display: inline-block;
      max-width: 100%;
      padding: 2px 10px;
      font-size: 28px;
      font-weight: 700;
      color: #cbd5e1;
      line-height: 1.34;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-crossout-line {
      position: absolute;
      left: -4px;
      top: 50%;
      width: 0%;
      height: 7px;
      margin-top: -4px;
      border-radius: 999px;
      background: #ff4757;
      border: 2px solid ${OUTLINE_COLOR};
      transform: rotate(-2deg);
      transform-origin: left center;
    }
    #explainer-overlay .le-crossout-right {
      max-width: 100%;
      font-size: 34px;
      font-weight: 800;
      line-height: 1.34;
      color: #38d9a9;
      -webkit-text-stroke: 4px ${OUTLINE_COLOR};
      paint-order: stroke fill;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-compare-card {
      position: absolute;
      left: 188px;
      width: 620px;
      display: none;
      flex-direction: column;
      gap: 14px;
      padding: 18px 24px 20px;
      border-radius: 22px;
      background: rgba(22, 20, 38, 0.88);
      border: 3px dashed ${DEFAULT_COMPARE_COLOR};
      box-shadow: 0 0 0 3px ${OUTLINE_COLOR}, 0 8px 0 rgba(26, 18, 32, 0.55);
      transform-origin: center center;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-compare-cols {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    #explainer-overlay .le-compare-col {
      flex: 1 1 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    #explainer-overlay .le-compare-col.right {
      align-items: flex-end;
      text-align: right;
    }
    #explainer-overlay .le-compare-lbl {
      max-width: 100%;
      font-size: 22px;
      font-weight: 700;
      color: #cbd5e1;
      line-height: 1.32;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-compare-val {
      max-width: 100%;
      font-size: 34px;
      font-weight: 800;
      color: #ffffff;
      line-height: 1.32;
      -webkit-text-stroke: 4px ${OUTLINE_COLOR};
      paint-order: stroke fill;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-compare-vs {
      padding: 6px 14px;
      border-radius: 999px;
      background: ${OUTLINE_COLOR};
      color: #ffd23f;
      border: 2.5px solid #ffd23f;
      font-size: 20px;
      font-weight: 800;
      flex-shrink: 0;
    }
    #explainer-overlay .le-compare-track {
      width: 100%;
      height: 20px;
      border-radius: 999px;
      border: 3px solid ${OUTLINE_COLOR};
      background: rgba(15, 23, 42, 0.85);
      overflow: hidden;
    }
    #explainer-overlay .le-compare-fill {
      height: 100%;
      width: 50%;
      border-radius: 999px;
      background: linear-gradient(90deg, #38d9a9, #ffd23f);
      box-shadow: inset 0 4px 0 rgba(255, 255, 255, 0.38);
    }
    #explainer-overlay .le-meters-card {
      position: absolute;
      left: 198px;
      width: 600px;
      display: none;
      flex-direction: column;
      gap: 14px;
      padding: 18px 24px 20px;
      border-radius: 22px;
      background: rgba(22, 20, 38, 0.92);
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 8px 0 rgba(26, 18, 32, 0.55), 0 16px 28px rgba(0, 0, 0, 0.36);
      transform-origin: center center;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-meter-row {
      display: none;
      flex-direction: column;
      gap: 8px;
      width: 100%;
    }
    #explainer-overlay .le-meter-header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    #explainer-overlay .le-meter-label {
      font-size: 26px;
      font-weight: 800;
      line-height: 1.32;
      color: #ffffff;
      -webkit-text-stroke: 4px ${OUTLINE_COLOR};
      paint-order: stroke fill;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #explainer-overlay .le-meter-pct {
      font-size: 24px;
      font-weight: 800;
      line-height: 1.32;
      color: #ffd23f;
      -webkit-text-stroke: 4px ${OUTLINE_COLOR};
      paint-order: stroke fill;
      flex-shrink: 0;
    }
    #explainer-overlay .le-meter-track {
      display: flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      width: 100%;
    }
    #explainer-overlay .le-meter-seg {
      flex: 1 1 0;
      height: 100%;
      border-radius: 999px;
      border: 2.5px solid ${OUTLINE_COLOR};
      background: rgba(10, 8, 20, 0.78);
      box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.65);
      position: relative;
      overflow: hidden;
    }
    #explainer-overlay .le-meter-seg-fill {
      position: absolute;
      inset: 0;
      width: 0%;
      border-radius: 999px;
      box-shadow: inset 0 4px 0 rgba(255, 255, 255, 0.42);
    }
    #explainer-overlay .le-callout-pill {
      position: absolute;
      display: none;
      align-items: center;
      justify-content: center;
      max-width: 340px;
      padding: 8px 18px;
      border-radius: 16px;
      background: ${DEFAULT_CALLOUT_COLOR};
      color: ${OUTLINE_COLOR};
      border: 4px solid ${OUTLINE_COLOR};
      box-shadow: 0 5px 0 ${OUTLINE_COLOR};
      font-size: 26px;
      font-weight: 700;
      line-height: 1.32;
      text-align: center;
      white-space: normal;
      overflow-wrap: break-word;
      transform-origin: center bottom;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-callout-pointer {
      position: absolute;
      bottom: -18px;
      left: 50%;
      width: 28px;
      height: 18px;
      transform: translateX(-50%);
      pointer-events: none;
      overflow: visible;
    }
    #explainer-overlay .le-magnifier-wrap {
      position: absolute;
      display: none;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      width: 290px;
      transform-origin: center center;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-mag-lens-box {
      position: relative;
      width: 240px;
      height: 240px;
    }
    #explainer-overlay .le-mag-lens {
      position: relative;
      width: 240px;
      height: 240px;
      border-radius: 50%;
      border: 8px solid #ffffff;
      box-shadow: 0 0 0 5px ${OUTLINE_COLOR}, 0 14px 26px rgba(0, 0, 0, 0.45);
      background: radial-gradient(circle at 32% 28%, rgba(45, 58, 96, 0.94), rgba(16, 18, 34, 0.97));
      overflow: hidden;
    }
    #explainer-overlay .le-mag-svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    #explainer-overlay .le-mag-glint {
      position: absolute;
      left: 26px;
      top: 22px;
      width: 72px;
      height: 30px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.22);
      transform: rotate(-28deg);
      pointer-events: none;
    }
    #explainer-overlay .le-mag-label-pill {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 2px;
      padding: 8px 18px;
      border-radius: 18px;
      background: rgba(22, 20, 38, 0.94);
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 6px 0 ${OUTLINE_COLOR};
      max-width: 290px;
    }
    #explainer-overlay .le-mag-label {
      width: 100%;
      font-size: 24px;
      font-weight: 800;
      color: #ffffff;
      line-height: 1.32;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-mag-sub {
      width: 100%;
      font-size: 19px;
      font-weight: 600;
      color: #cbd5e1;
      line-height: 1.32;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-mag-counter {
      width: 100%;
      font-size: 26px;
      font-weight: 800;
      color: #ffd23f;
      line-height: 1.32;
      -webkit-text-stroke: 3px ${OUTLINE_COLOR};
      paint-order: stroke fill;
      overflow-wrap: break-word;
    }
    #explainer-overlay .le-failure-mark {
      position: absolute;
      display: none;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      transform-origin: center center;
      will-change: transform, opacity;
    }
    #explainer-overlay .le-failure-svg {
      width: 128px;
      height: 128px;
      filter: drop-shadow(0 8px 0 ${OUTLINE_COLOR});
    }
    #explainer-overlay .le-failure-label {
      padding: 5px 16px;
      border-radius: 999px;
      background: rgba(22, 20, 38, 0.92);
      border: 3px solid ${OUTLINE_COLOR};
      box-shadow: 0 4px 0 ${OUTLINE_COLOR};
      color: #ffffff;
      font-size: 22px;
      font-weight: 800;
      line-height: 1.32;
      max-width: 300px;
      text-align: center;
      white-space: normal;
      overflow-wrap: break-word;
    }
  `;
  doc.head.appendChild(style);
}

function buildShotLayer(doc, shot, shotKey, hudOpts = {}) {
  const layer = doc.createElement("div");
  layer.className = "le-shot-layer";
  layer.dataset.shotKey = shotKey;

  // 0. eraBadge
  let eraObj = null;
  if (shot?.eraBadge && typeof shot.eraBadge.text === "string" && shot.eraBadge.text.trim()) {
    const el = doc.createElement("div");
    el.className = "le-era-badge";
    el.id = `overlay-era-${shotKey}`;
    el.setAttribute("data-safe-check", "true");
    el.appendChild(createEraIconSvg(doc, shot.eraBadge.icon || "clock", shot.eraBadge.color));
    const txt = doc.createElement("span");
    txt.textContent = shot.eraBadge.text;
    el.appendChild(txt);
    layer.appendChild(el);
    eraObj = { el };
  }

  // 1. Title stamp
  let titleObj = null;
  if (shot?.titleStamp && typeof shot.titleStamp.text === "string" && shot.titleStamp.text.trim()) {
    const el = doc.createElement("div");
    el.className = "le-title-stamp";
    el.id = `overlay-title-${shotKey}`;
    el.setAttribute("data-safe-check", "true");

    let prefixEl = null;
    if (typeof shot.titleStamp.prefix === "string" && shot.titleStamp.prefix.trim()) {
      prefixEl = doc.createElement("span");
      prefixEl.className = "le-title-prefix";
      prefixEl.textContent = shot.titleStamp.prefix;
      el.appendChild(prefixEl);
    }

    const wrapEl = doc.createElement("div");
    wrapEl.className = "le-title-text-wrap";

    const outlineEl = doc.createElement("span");
    outlineEl.className = "le-title-outline";
    outlineEl.setAttribute("aria-hidden", "true");
    outlineEl.textContent = shot.titleStamp.text;

    const fillEl = doc.createElement("span");
    fillEl.className = "le-title-fill";
    fillEl.textContent = shot.titleStamp.text;
    fillEl.style.backgroundImage = buildTitleGradient(shot.titleStamp.color);

    wrapEl.appendChild(outlineEl);
    wrapEl.appendChild(fillEl);
    el.appendChild(wrapEl);

    layer.appendChild(el);
    titleObj = { el, prefixEl, wrapEl };
  }

  // 1b. crossOutTag
  let crossObj = null;
  if (shot?.crossOutTag && typeof shot.crossOutTag.wrong === "string" && typeof shot.crossOutTag.right === "string") {
    const card = doc.createElement("div");
    card.className = "le-crossout-card";
    card.id = `overlay-crossout-${shotKey}`;
    card.setAttribute("data-safe-check", "true");

    const wrongWrap = doc.createElement("div");
    wrongWrap.className = "le-crossout-wrong-wrap";
    const wrongText = doc.createElement("span");
    wrongText.textContent = shot.crossOutTag.wrong;
    const strikeLine = doc.createElement("div");
    strikeLine.className = "le-crossout-line";
    wrongWrap.append(wrongText, strikeLine);

    const rightEl = doc.createElement("div");
    rightEl.className = "le-crossout-right";
    rightEl.textContent = shot.crossOutTag.right;

    card.append(wrongWrap, rightEl);
    layer.appendChild(card);
    crossObj = { card, strikeLine, rightEl };
  }

  // 1c. compareCard
  let compareObj = null;
  if (shot?.compareCard && typeof shot.compareCard.leftLabel === "string") {
    const cc = shot.compareCard;
    const card = doc.createElement("div");
    card.className = "le-compare-card";
    card.id = `overlay-compare-${shotKey}`;
    card.style.borderColor = cc.color || DEFAULT_COMPARE_COLOR;
    card.setAttribute("data-safe-check", "true");

    const cols = doc.createElement("div");
    cols.className = "le-compare-cols";

    const leftCol = doc.createElement("div");
    leftCol.className = "le-compare-col";
    const lLbl = doc.createElement("span");
    lLbl.className = "le-compare-lbl";
    lLbl.textContent = cc.leftLabel;
    const lVal = doc.createElement("span");
    lVal.className = "le-compare-val";
    lVal.textContent = String(cc.leftValue ?? "");
    leftCol.append(lLbl, lVal);

    const vs = doc.createElement("span");
    vs.className = "le-compare-vs";
    vs.textContent = "VS";

    const rightCol = doc.createElement("div");
    rightCol.className = "le-compare-col right";
    const rLbl = doc.createElement("span");
    rLbl.className = "le-compare-lbl";
    rLbl.textContent = cc.rightLabel;
    const rVal = doc.createElement("span");
    rVal.className = "le-compare-val";
    rVal.style.color = cc.color || DEFAULT_COMPARE_COLOR;
    rVal.textContent = String(cc.rightValue ?? "");
    rightCol.append(rLbl, rVal);

    cols.append(leftCol, vs, rightCol);

    const track = doc.createElement("div");
    track.className = "le-compare-track";
    const fill = doc.createElement("div");
    fill.className = "le-compare-fill";
    if (cc.color) fill.style.background = `linear-gradient(90deg, #38d9a9, ${cc.color})`;
    track.appendChild(fill);

    card.append(cols, track);
    layer.appendChild(card);
    compareObj = { card, fill };
  }

  // 2. Unified dark-slate meters card
  const rawMeters = Array.isArray(shot?.meters) ? shot.meters : [];
  let metersCardObj = null;
  const meterObjs = [];
  if (rawMeters.length > 0) {
    const card = doc.createElement("div");
    card.className = "le-meters-card";
    card.id = `overlay-meters-${shotKey}`;
    card.setAttribute("data-safe-check", "true");

    rawMeters.forEach((m) => {
      const row = doc.createElement("div");
      row.className = "le-meter-row";

      const header = doc.createElement("div");
      header.className = "le-meter-header";

      const labelEl = doc.createElement("span");
      labelEl.className = "le-meter-label";
      labelEl.textContent = String(m?.label ?? "");

      const pctEl = doc.createElement("span");
      pctEl.className = "le-meter-pct";
      pctEl.textContent = "0%";

      header.appendChild(labelEl);
      header.appendChild(pctEl);
      row.appendChild(header);

      const track = doc.createElement("div");
      track.className = "le-meter-track";
      const segCount = clamp(
        Number.isInteger(m?.segments) ? m.segments : Math.round(Number(m?.segments) || 10),
        4,
        16
      );
      const segColor = m?.color || DEFAULT_METER_COLOR;
      const segFills = [];
      for (let si = 0; si < segCount; si++) {
        const seg = doc.createElement("div");
        seg.className = "le-meter-seg";
        const fill = doc.createElement("div");
        fill.className = "le-meter-seg-fill";
        fill.style.background = `linear-gradient(180deg, rgba(255,255,255,0.45) 0%, ${segColor} 45%, ${segColor} 100%)`;
        seg.appendChild(fill);
        track.appendChild(seg);
        segFills.push({ seg, fill, color: segColor });
      }
      row.appendChild(track);
      card.appendChild(row);
      meterObjs.push({ row, pctEl, segFills });
    });

    layer.appendChild(card);
    metersCardObj = { card };
  }

  // 3. Callouts (chunky comic tag pills with downward triangle pointer)
  const rawCallouts = Array.isArray(shot?.callouts) ? shot.callouts : [];
  const calloutObjs = [];
  if (rawCallouts.length > 0) {
    rawCallouts.forEach((c, ci) => {
      const fillColor = c?.color || DEFAULT_CALLOUT_COLOR;
      const pill = doc.createElement("div");
      pill.className = "le-callout-pill";
      pill.id = `overlay-callout-${shotKey}-${ci}`;
      pill.style.background = fillColor;
      pill.setAttribute("data-safe-check", "true");

      const textEl = doc.createElement("span");
      textEl.textContent = String(c?.text ?? "");
      pill.appendChild(textEl);

      const pointerSvg = doc.createElementNS(SVG_NS, "svg");
      pointerSvg.setAttribute("class", "le-callout-pointer");
      pointerSvg.setAttribute("viewBox", "0 0 28 18");

      const triOutline = doc.createElementNS(SVG_NS, "polygon");
      triOutline.setAttribute("points", "2,0 26,0 14,16");
      triOutline.setAttribute("fill", OUTLINE_COLOR);

      const triFill = doc.createElementNS(SVG_NS, "polygon");
      triFill.setAttribute("points", "6,-1 22,-1 14,11");
      triFill.setAttribute("fill", fillColor);

      pointerSvg.appendChild(triOutline);
      pointerSvg.appendChild(triFill);
      pill.appendChild(pointerSvg);

      layer.appendChild(pill);
      calloutObjs.push({ pill, pointerSvg });
    });
  }

  // 4. magnifierBubble
  let magObj = null;
  if (shot?.magnifierBubble && typeof shot.magnifierBubble.label === "string" && shot.magnifierBubble.label.trim()) {
    const mb = shot.magnifierBubble;
    const wrap = doc.createElement("div");
    wrap.className = "le-magnifier-wrap";
    wrap.id = `overlay-magnifier-${shotKey}`;
    wrap.setAttribute("data-safe-check", "true");

    const lensBox = doc.createElement("div");
    lensBox.className = "le-mag-lens-box";
    const lens = doc.createElement("div");
    lens.className = "le-mag-lens";
    const interior = createMagnifierInteriorSvg(doc, mb.kind || "molecules");
    const glint = doc.createElement("div");
    glint.className = "le-mag-glint";
    lens.append(interior.svg, glint);
    lensBox.appendChild(lens);

    const pill = doc.createElement("div");
    pill.className = "le-mag-label-pill";
    const lbl = doc.createElement("div");
    lbl.className = "le-mag-label";
    lbl.textContent = mb.label;
    pill.appendChild(lbl);

    let subEl = null;
    if (typeof mb.sublabel === "string" && mb.sublabel.trim()) {
      subEl = doc.createElement("div");
      subEl.className = "le-mag-sub";
      subEl.textContent = mb.sublabel;
      pill.appendChild(subEl);
    }

    let counterEl = null;
    if (Number.isFinite(Number(mb.counterFrom)) && Number.isFinite(Number(mb.counterTo))) {
      counterEl = doc.createElement("div");
      counterEl.className = "le-mag-counter";
      counterEl.textContent = "0";
      pill.appendChild(counterEl);
    }

    wrap.append(lensBox, pill);
    layer.appendChild(wrap);
    magObj = { wrap, interior, counterEl };
  }

  // 5. failureMark
  let failObj = null;
  if (shot?.failureMark && typeof shot.failureMark === "object") {
    const fm = shot.failureMark;
    const wrap = doc.createElement("div");
    wrap.className = "le-failure-mark";
    wrap.id = `overlay-failure-${shotKey}`;
    wrap.setAttribute("data-safe-check", "true");

    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "le-failure-svg");
    svg.setAttribute("viewBox", "0 0 128 128");
    const path = doc.createElementNS(SVG_NS, "path");
    if (fm.kind === "check") {
      path.setAttribute("d", "M22 68 L50 96 L106 34");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", OUTLINE_COLOR);
      path.setAttribute("stroke-width", "30");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      const inner = doc.createElementNS(SVG_NS, "path");
      inner.setAttribute("d", "M22 68 L50 96 L106 34");
      inner.setAttribute("fill", "none");
      inner.setAttribute("stroke", "#2ed573");
      inner.setAttribute("stroke-width", "16");
      inner.setAttribute("stroke-linecap", "round");
      inner.setAttribute("stroke-linejoin", "round");
      svg.append(path, inner);
    } else {
      path.setAttribute("d", "M28 28 L100 100 M100 28 L28 100");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", OUTLINE_COLOR);
      path.setAttribute("stroke-width", "30");
      path.setAttribute("stroke-linecap", "round");
      const inner = doc.createElementNS(SVG_NS, "path");
      inner.setAttribute("d", "M28 28 L100 100 M100 28 L28 100");
      inner.setAttribute("fill", "none");
      inner.setAttribute("stroke", "#ff4757");
      inner.setAttribute("stroke-width", "16");
      inner.setAttribute("stroke-linecap", "round");
      svg.append(path, inner);
    }
    wrap.appendChild(svg);

    if (typeof fm.label === "string" && fm.label.trim()) {
      const lbl = doc.createElement("div");
      lbl.className = "le-failure-label";
      lbl.textContent = fm.label;
      wrap.appendChild(lbl);
    }

    layer.appendChild(wrap);
    failObj = { wrap };
  }

  const storyHudObj = mountStoryHud(doc, layer, shot, shotKey, hudOpts);

  return { layer, eraObj, titleObj, crossObj, compareObj, metersCardObj, meterObjs, calloutObjs, magObj, failObj, storyHudObj };
}

/**
 * Create a deterministic, pure-seek explainer overlay renderer mounted on `containerEl`.
 *
 * @param {HTMLElement|null} containerEl
 * @param {object} storyboard
 * @param {{ projectWorldPoint?: (x:number, y:number, z:number) => { x:number, y:number, visible?:boolean }, getAvoidRects?: () => Array }} [opts]
 */
export function createExplainerOverlay(containerEl, storyboard, opts = {}) {
  if (!containerEl || !containerEl.ownerDocument) {
    return {
      seek() {},
      getVisibleBounds() {
        return [];
      },
    };
  }

  const doc = containerEl.ownerDocument;
  ensureOverlayStyles(doc);
  containerEl.classList.add("le-explainer-overlay");
  containerEl.innerHTML = "";

  const frameWidth = Number(storyboard?.meta?.width) || SAFE_OVERLAY_BOUNDS.frameWidth;
  const frameHeight = Number(storyboard?.meta?.height) || SAFE_OVERLAY_BOUNDS.frameHeight;

  const resolvedProjectDir =
    (typeof opts?.projectDir === "string" && opts.projectDir.trim()) ||
    (typeof doc?.defaultView?.location?.search === "string"
      ? new URLSearchParams(doc.defaultView.location.search).get("projectDir") || ""
      : typeof globalThis?.location?.search === "string"
        ? new URLSearchParams(globalThis.location.search).get("projectDir") || ""
        : "");
  const cleanHud = isCleanStoryHud(storyboard, opts);
  const hudOpts = { projectDir: resolvedProjectDir, svgDataMap: opts?.svgDataMap };

  const shotLayers = new Map();
  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  shots.forEach((shot, i) => {
    const key = String(shot?.id || shot?.key || `s${i}`);
    const built = buildShotLayer(doc, sanitizeShotForCleanHud(shot, cleanHud), key, hudOpts);
    containerEl.appendChild(built.layer);
    shotLayers.set(shot, built);
  });

  let activeLayer = null;
  let adHocSeq = 0;

  function clampElementToSafeBounds(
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

  function seek(t, shot, ctx = {}) {
    if (!shot) {
      if (activeLayer) {
        activeLayer.layer.style.display = "none";
        activeLayer = null;
      }
      return;
    }

    let entry = shotLayers.get(shot);
    if (!entry) {
      const key = String(shot?.id || shot?.key || `adhoc-${++adHocSeq}`);
      entry = buildShotLayer(doc, sanitizeShotForCleanHud(shot, cleanHud), key, hudOpts);
      containerEl.appendChild(entry.layer);
      shotLayers.set(shot, entry);
    }

    if (activeLayer !== entry) {
      if (activeLayer) activeLayer.layer.style.display = "none";
      activeLayer = entry;
      activeLayer.layer.style.display = "block";
    }

    const progress = clamp01(ctx?.progress ?? 0);
    const avoidRects = typeof opts?.getAvoidRects === "function" ? opts.getAvoidRects() : opts?.avoidRects;
    const headZones = buildHeadAvoidZones(avoidRects);
    const state = evaluateExplainerOverlayState(shot, progress, {
      projectWorldPoint: opts?.projectWorldPoint,
      avoidRects,
      t: Number(t) || 0,
      frameWidth,
      frameHeight,
      narrativeMode: storyboard?.narrativeMode,
      hudMode: storyboard?.hudMode,
    });

    let occupiedTopBottom = SAFE_OVERLAY_BOUNDS.yMin;

    // 0. eraBadge
    if (entry.eraObj) {
      const eb = state.eraBadge;
      const { el } = entry.eraObj;
      if (!eb || !eb.visible) {
        el.style.display = "none";
      } else {
        el.style.display = "inline-flex";
        el.style.opacity = String(eb.opacity);
        const placed = clampElementToSafeBounds(el, eb.bounds.x, eb.bounds.y, 0, 1.03, false);
        el.style.transform = `scale(${eb.scale})`;
        occupiedTopBottom = Math.max(occupiedTopBottom, placed.top + placed.h + 14, 252);
      }
    }

    // 0b. contextHud (coordinates with eraBadge before titleStamp)
    occupiedTopBottom = seekStoryHudContext(entry.storyHudObj, state.storyHud, {
      occupiedTopBottom,
      clampElementToSafeBounds,
    });

    // 1. titleStamp
    if (entry.titleObj) {
      const ts = state.titleStamp;
      const { el } = entry.titleObj;
      if (!ts || !ts.visible) {
        el.style.display = "none";
      } else {
        el.style.display = "flex";
        el.style.opacity = String(ts.opacity);
        const placed = clampElementToSafeBounds(
          el,
          ts.bounds.x,
          ts.bounds.y,
          0,
          1.08,
          true,
          Math.max(entry.eraObj ? 252 : SAFE_OVERLAY_BOUNDS.yMin, occupiedTopBottom)
        );
        el.style.transform = `translateY(${ts.translateY}px) rotate(${ts.tiltDeg}deg) scale(${ts.scale})`;
        if (placed.top < 540) {
          occupiedTopBottom = Math.max(occupiedTopBottom, placed.top + placed.h + 18);
        }
      }
    }

    // 1b. crossOutTag
    if (entry.crossObj) {
      const cs = state.crossOutTag;
      const { card, strikeLine, rightEl } = entry.crossObj;
      if (!cs || !cs.visible) {
        card.style.display = "none";
      } else {
        card.style.display = "flex";
        card.style.opacity = String(cs.opacity);
        const desiredY = Math.max(cs.bounds.y, occupiedTopBottom + 4);
        const placed = clampElementToSafeBounds(card, cs.bounds.x, desiredY, 0, 1.03, true);
        card.style.transform = `scale(${cs.scale})`;
        strikeLine.style.width = `${(cs.crossProgress * 104).toFixed(1)}%`;
        rightEl.style.opacity = cs.crossProgress > 0.2 ? "1" : "0.62";
        if (!Number.isFinite(Number(shot?.crossOutTag?.y)) || placed.top < 640) {
          occupiedTopBottom = Math.max(occupiedTopBottom, placed.top + placed.h + 16);
        }
      }
    }

    // 1c. compareCard
    if (entry.compareObj) {
      const cmp = state.compareCard;
      const { card, fill } = entry.compareObj;
      if (!cmp || !cmp.visible) {
        card.style.display = "none";
      } else {
        card.style.display = "flex";
        card.style.opacity = String(cmp.opacity);
        const desiredY = Math.max(cmp.bounds.y, occupiedTopBottom + 4);
        const placed = clampElementToSafeBounds(card, cmp.bounds.x, desiredY, 0, 1.03, true);
        card.style.transform = `scale(${cmp.scale})`;
        fill.style.width = `${(cmp.barProgress * 100).toFixed(1)}%`;
        occupiedTopBottom = Math.max(occupiedTopBottom, placed.top + placed.h + 16);
      }
    }

    // 2. Unified meters[] card
    if (entry.metersCardObj && state.metersCard) {
      const mc = state.metersCard;
      const { card } = entry.metersCardObj;
      if (!mc.visible) {
        card.style.display = "none";
      } else {
        card.style.display = "flex";
        card.style.opacity = String(mc.opacity);
        entry.meterObjs.forEach((mObj, mi) => {
          const ms = state.meters[mi];
          if (!ms || !ms.visible) {
            mObj.row.style.display = "none";
            return;
          }
          mObj.row.style.display = "flex";
          mObj.pctEl.textContent = `${Math.round(ms.value * 100)}%`;

          const total = mObj.segFills.length;
          const exactUnits = ms.value * total;
          mObj.segFills.forEach(({ seg, fill, color }, si) => {
            const segFill = clamp01(exactUnits - si);
            fill.style.width = `${(segFill * 100).toFixed(1)}%`;
            seg.style.boxShadow =
              segFill > 0.05
                ? `0 0 10px ${color}, inset 0 2px 4px rgba(0, 0, 0, 0.35)`
                : "inset 0 2px 4px rgba(0, 0, 0, 0.65)";
          });
        });

        const desiredMeterY = Math.max(mc.bounds.y, occupiedTopBottom);
        const placed = clampElementToSafeBounds(card, mc.bounds.x, desiredMeterY, 0, 1.02, true);
        card.style.transform = `scale(${mc.scale})`;
        occupiedTopBottom = Math.max(occupiedTopBottom, placed.top + placed.h + 16);
      }
    }

    // 2b. Story HUD cards + povFrame
    occupiedTopBottom = seekStoryHud(entry.storyHudObj, state.storyHud, {
      occupiedTopBottom,
      skipContextHud: true,
      clampElementToSafeBounds,
    });

    // 3. callouts[]
    entry.calloutObjs.forEach((cObj, ci) => {
      const cs = state.callouts[ci];
      if (!cs || !cs.visible) {
        cObj.pill.style.display = "none";
        return;
      }
      cObj.pill.style.display = "inline-flex";
      cObj.pill.style.opacity = String(cs.opacity);
      const pw = cObj.pill.offsetWidth || cs.bounds.w;
      const ph = cObj.pill.offsetHeight || cs.bounds.h;
      const maxScale = 1.06;
      const padX = Math.ceil(pw * Math.max(0, maxScale - 1) * 0.5 + 8);
      const padY = Math.ceil(ph * Math.max(0, maxScale - 1) * 0.5 + 14);
      const minLeft = SAFE_OVERLAY_BOUNDS.xMin + padX;
      const maxLeft = Math.max(minLeft, SAFE_OVERLAY_BOUNDS.xMax - pw - padX);
      const minTop = SAFE_OVERLAY_BOUNDS.yMin + padY;
      const maxTop = Math.max(minTop, SAFE_OVERLAY_BOUNDS.yMax - ph - padY - 20);
      const desiredLeft = Math.round(cs.anchor.x - pw * 0.5);
      const desiredTop = Math.round(cs.anchor.y - ph - 20);
      const avoided = nudgeCalloutClearOfHeads(desiredLeft, desiredTop, pw, ph, headZones, {
        minX: minLeft,
        maxX: maxLeft,
        minY: minTop,
        maxY: maxTop,
      });
      const placed = clampElementToSafeBounds(cObj.pill, avoided.x, avoided.y, 20, maxScale, true);
      cObj.pill.style.transform = `scale(${cs.scale})`;

      const pointerOffset = clamp(Math.round(cs.anchor.x - placed.left), 24, Math.max(24, placed.w - 24));
      cObj.pointerSvg.style.left = `${pointerOffset}px`;
    });

    // 4. magnifierBubble
    if (entry.magObj) {
      const ms = state.magnifierBubble;
      const { wrap, interior, counterEl } = entry.magObj;
      if (!ms || !ms.visible) {
        wrap.style.display = "none";
      } else {
        wrap.style.display = "flex";
        wrap.style.opacity = String(ms.opacity);
        if (counterEl && ms.counterFormatted) {
          counterEl.textContent = ms.counterFormatted;
        }
        updateMagnifierInterior(interior, progress, Number(t) || ms.phase);
        const mw = wrap.offsetWidth || ms.bounds.w;
        const mh = wrap.offsetHeight || ms.bounds.h;
        const maxScale = 1.07;
        const padX = Math.ceil(mw * Math.max(0, maxScale - 1) * 0.5 + 8);
        const padY = Math.ceil(mh * Math.max(0, maxScale - 1) * 0.5 + 14);
        const minLeft = SAFE_OVERLAY_BOUNDS.xMin + padX;
        const maxLeft = Math.max(minLeft, SAFE_OVERLAY_BOUNDS.xMax - mw - padX);
        const minTop = Math.max(SAFE_OVERLAY_BOUNDS.yMin + padY, occupiedTopBottom < 520 ? occupiedTopBottom : SAFE_OVERLAY_BOUNDS.yMin + padY);
        const maxTop = Math.max(minTop, SAFE_OVERLAY_BOUNDS.yMax - mh - padY);
        const avoided = nudgeCalloutClearOfHeads(
          Math.round(ms.anchor.x - mw * 0.5),
          Math.round(ms.anchor.y - mh * 0.5),
          mw,
          mh,
          headZones,
          { minX: minLeft, maxX: maxLeft, minY: minTop, maxY: maxTop }
        );
        clampElementToSafeBounds(wrap, avoided.x, avoided.y, 0, maxScale, true, minTop);
        wrap.style.transform = `scale(${ms.scale})`;
      }
    }

    // 5. failureMark
    if (entry.failObj) {
      const fsState = state.failureMark;
      const { wrap } = entry.failObj;
      if (!fsState || !fsState.visible) {
        wrap.style.display = "none";
      } else {
        wrap.style.display = "flex";
        wrap.style.opacity = String(fsState.opacity);
        const fw = wrap.offsetWidth || fsState.bounds.w;
        const fh = wrap.offsetHeight || fsState.bounds.h;
        clampElementToSafeBounds(
          wrap,
          Math.round(fsState.anchor.x - fw * 0.5),
          Math.round(fsState.anchor.y - fh * 0.5),
          0,
          1.11,
          true
        );
        wrap.style.transform = `scale(${fsState.scale})`;
      }
    }
  }

  function getVisibleBounds() {
    if (!activeLayer) return [];
    const results = [];
    const collect = (el, kind) => {
      if (!el || el.style.display === "none") return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      results.push({ id: el.id, kind, x: r.left, y: r.top, w: r.width, h: r.height });
    };
    if (activeLayer.eraObj) collect(activeLayer.eraObj.el, "eraBadge");
    if (activeLayer.titleObj) collect(activeLayer.titleObj.el, "titleStamp");
    if (activeLayer.crossObj) collect(activeLayer.crossObj.card, "crossOutTag");
    if (activeLayer.compareObj) collect(activeLayer.compareObj.card, "compareCard");
    if (activeLayer.metersCardObj) collect(activeLayer.metersCardObj.card, "meters");
    activeLayer.calloutObjs.forEach((c) => collect(c.pill, "callout"));
    if (activeLayer.magObj) collect(activeLayer.magObj.wrap, "magnifierBubble");
    if (activeLayer.failObj) collect(activeLayer.failObj.wrap, "failureMark");
    if (activeLayer.storyHudObj) {
      results.push(...collectStoryHudBounds(activeLayer.storyHudObj));
    }
    return results;
  }

  return {
    seek,
    getVisibleBounds,
  };
}
