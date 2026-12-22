/**
 * Pure, zero-DOM visual QA measurement helpers for Cartoon2d3dLightEngine v2.
 * All functions operate on plain numeric grids/rects so they can run in Node unit tests
 * as well as headless verification pipelines.
 */

function normalizeRect(rect) {
  if (!rect || typeof rect !== "object") {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const x = Number.isFinite(rect.x) ? rect.x : 0;
  const y = Number.isFinite(rect.y) ? rect.y : 0;
  const w = Number.isFinite(rect.w) ? rect.w : Number.isFinite(rect.width) ? rect.width : 0;
  const h = Number.isFinite(rect.h) ? rect.h : Number.isFinite(rect.height) ? rect.height : 0;
  return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
}

function intersectionArea(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x1 || y2 <= y1) return 0;
  return (x2 - x1) * (y2 - y1);
}

/**
 * Compute luminance delta statistics inside a target pixel region between two frames.
 * Expects flat arrays/TypedArrays of length `width * height` with normalized luma values (0..1).
 *
 * @param {ArrayLike<number>} lumaGridA
 * @param {ArrayLike<number>} lumaGridB
 * @param {number} width
 * @param {number} height
 * @param {{ x?: number, y?: number, w?: number, h?: number, width?: number, height?: number }} [region]
 * @param {{ pixelThreshold?: number }} [options]
 * @returns {{ meanDelta: number, maxDelta: number, changedRatio: number }}
 */
export function computeRegionLumaDelta(
  lumaGridA,
  lumaGridB,
  width,
  height,
  region = null,
  options = {},
) {
  const W = Math.floor(Number(width));
  const H = Math.floor(Number(height));
  if (!lumaGridA || !lumaGridB || !Number.isFinite(W) || !Number.isFinite(H) || W <= 0 || H <= 0) {
    return { meanDelta: 0, maxDelta: 0, changedRatio: 0 };
  }

  const pixelThreshold = Number.isFinite(options?.pixelThreshold) ? options.pixelThreshold : 0.04;
  const r = region ? normalizeRect(region) : { x: 0, y: 0, w: W, h: H };
  const x0 = Math.max(0, Math.min(W, Math.floor(r.x)));
  const y0 = Math.max(0, Math.min(H, Math.floor(r.y)));
  const x1 = Math.max(x0, Math.min(W, Math.ceil(r.x + r.w)));
  const y1 = Math.max(y0, Math.min(H, Math.ceil(r.y + r.h)));

  let count = 0;
  let sumDelta = 0;
  let maxDelta = 0;
  let changed = 0;

  for (let y = y0; y < y1; y++) {
    const rowOffset = y * W;
    for (let x = x0; x < x1; x++) {
      const idx = rowOffset + x;
      const a = Number(lumaGridA[idx] ?? 0);
      const b = Number(lumaGridB[idx] ?? 0);
      const d = Math.abs(b - a);
      sumDelta += d;
      if (d > maxDelta) maxDelta = d;
      if (d >= pixelThreshold) changed += 1;
      count += 1;
    }
  }

  if (count === 0) {
    return { meanDelta: 0, maxDelta: 0, changedRatio: 0 };
  }

  return {
    meanDelta: sumDelta / count,
    maxDelta,
    changedRatio: changed / count,
  };
}

/**
 * Compute fraction [0..1] of `targetRect` covered by `subRect`.
 *
 * @param {{ x: number, y: number, w?: number, h?: number, width?: number, height?: number }} subRect
 * @param {{ x: number, y: number, w?: number, h?: number, width?: number, height?: number }} targetRect
 * @returns {number}
 */
export function computeRectOverlapRatio(subRect, targetRect) {
  const s = normalizeRect(subRect);
  const t = normalizeRect(targetRect);
  const targetArea = t.w * t.h;
  if (targetArea <= 0) return 0;
  const overlap = intersectionArea(s, t);
  return Math.max(0, Math.min(1, overlap / targetArea));
}

/**
 * Check whether a subtitle bounding rect overlaps any protected target rect (e.g. stamp, amount, face)
 * beyond `maxOverlapPct` (default 5% = 0.05).
 *
 * @param {{ x: number, y: number, w?: number, h?: number, width?: number, height?: number }} subRect
 * @param {Array<{ id?: string, label?: string, x: number, y: number, w?: number, h?: number, width?: number, height?: number }>} targetRects
 * @param {number} [maxOverlapPct=0.05]
 * @returns {{ ok: boolean, violations: Array<{ index: number, id: string | null, label: string | null, overlapRatio: number, target: object }> }}
 */
export function checkSubtitleCollision(subRect, targetRects, maxOverlapPct = 0.05) {
  const list = Array.isArray(targetRects) ? targetRects : [];
  const violations = [];

  for (let i = 0; i < list.length; i++) {
    const target = list[i];
    if (!target || typeof target !== "object") continue;
    const overlapRatio = computeRectOverlapRatio(subRect, target);
    if (overlapRatio > maxOverlapPct) {
      violations.push({
        index: i,
        id: typeof target.id === "string" ? target.id : null,
        label: typeof target.label === "string" ? target.label : null,
        overlapRatio,
        target,
      });
    }
  }

  return { ok: violations.length === 0, violations };
}

export const FACE_FRAMING_RANGES = Object.freeze({
  wide: Object.freeze([0.15, 0.35]),
  full: Object.freeze([0.65, 0.90]),
  medium: Object.freeze([0.30, 0.55]),
  "close-up": Object.freeze([0.40, 0.65]),
  "extreme-close-up": Object.freeze([0.70, 1.10]),
});

/**
 * Check whether `faceRect` height matches the expected framing ratio for `shotType`.
 * Separate from `checkFaceVisibleRatio` so a fully visible yet undersized face fails framing checks.
 *
 * @param {{ x?: number, y?: number, w?: number, h?: number, width?: number, height?: number }} faceRect
 * @param {{ x?: number, y?: number, w?: number, h?: number, width?: number, height?: number }} frameRect
 * @param {string} shotType
 * @returns {{ ok: boolean, heightRatio: number, expectedRange: [number, number] | null, reason: string }}
 */
export function checkFaceFramingSize(faceRect, frameRect, shotType) {
  const face = normalizeRect(faceRect);
  const frame = normalizeRect(frameRect);
  const key = typeof shotType === "string" ? shotType.trim().toLowerCase() : "";
  const range = Object.prototype.hasOwnProperty.call(FACE_FRAMING_RANGES, key)
    ? FACE_FRAMING_RANGES[key]
    : null;

  if (frame.h <= 0) {
    return {
      ok: false,
      heightRatio: 0,
      expectedRange: range ? [range[0], range[1]] : null,
      reason: "Frame height must be greater than 0.",
    };
  }

  const heightRatio = face.h / frame.h;
  if (!range) {
    return {
      ok: false,
      heightRatio,
      expectedRange: null,
      reason: `Unknown shotType "${String(shotType ?? "")}".`,
    };
  }

  const [minRatio, maxRatio] = range;
  if (heightRatio < minRatio) {
    return {
      ok: false,
      heightRatio,
      expectedRange: [minRatio, maxRatio],
      reason: `Face height ratio ${heightRatio.toFixed(3)} is too small for "${key}" (expected ${minRatio.toFixed(2)}-${maxRatio.toFixed(2)}).`,
    };
  }
  if (heightRatio > maxRatio) {
    return {
      ok: false,
      heightRatio,
      expectedRange: [minRatio, maxRatio],
      reason: `Face height ratio ${heightRatio.toFixed(3)} is too large for "${key}" (expected ${minRatio.toFixed(2)}-${maxRatio.toFixed(2)}).`,
    };
  }

  return {
    ok: true,
    heightRatio,
    expectedRange: [minRatio, maxRatio],
    reason: `Face height ratio ${heightRatio.toFixed(3)} fits "${key}" (${minRatio.toFixed(2)}-${maxRatio.toFixed(2)}).`,
  };
}

function rayIntersectsRect2D(ox, oy, ux, uy, rect) {
  const minX = rect.x;
  const maxX = rect.x + rect.w;
  const minY = rect.y;
  const maxY = rect.y + rect.h;

  let tMin = 0;
  let tMax = Infinity;

  if (Math.abs(ux) < 1e-12) {
    if (ox < minX || ox > maxX) return false;
  } else {
    const invX = 1 / ux;
    let t1 = (minX - ox) * invX;
    let t2 = (maxX - ox) * invX;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMax < tMin) return false;
  }

  if (Math.abs(uy) < 1e-12) {
    if (oy < minY || oy > maxY) return false;
  } else {
    const invY = 1 / uy;
    let t1 = (minY - oy) * invY;
    let t2 = (maxY - oy) * invY;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMax < tMin) return false;
  }

  return tMax >= Math.max(0, tMin);
}

function distancePointToRect2D(px, py, rect) {
  const cx = Math.max(rect.x, Math.min(rect.x + rect.w, px));
  const cy = Math.max(rect.y, Math.min(rect.y + rect.h, py));
  return Math.hypot(px - cx, py - cy);
}

function minDistRayToRect2D(ox, oy, ux, uy, rect) {
  let minDist = distancePointToRect2D(ox, oy, rect);
  const corners = [
    [rect.x, rect.y],
    [rect.x + rect.w, rect.y],
    [rect.x, rect.y + rect.h],
    [rect.x + rect.w, rect.y + rect.h],
  ];
  for (const [cx, cy] of corners) {
    const t = Math.max(0, (cx - ox) * ux + (cy - oy) * uy);
    const px = ox + t * ux;
    const py = oy + t * uy;
    const d = Math.hypot(px - cx, py - cy);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/**
 * Check whether the 2D pointing ray from `shoulder` through `hand` intersects `targetRect`
 * (or passes within `tolerancePct` Euclidean distance in normalized 0..1 coordinates).
 *
 * @param {{ shoulder: { x: number, y: number }, hand: { x: number, y: number }, targetRect: { x: number, y: number, w?: number, h?: number, width?: number, height?: number }, tolerancePct?: number }} params
 * @returns {{ ok: boolean, missDist: number, intersected: boolean }}
 */
export function checkPointingRay2D({ shoulder, hand, targetRect, tolerancePct = 0.06 } = {}) {
  const sx = Number(shoulder?.x);
  const sy = Number(shoulder?.y);
  const hx = Number(hand?.x);
  const hy = Number(hand?.y);
  const target = normalizeRect(targetRect);
  const tol = Number.isFinite(tolerancePct) ? Math.max(0, tolerancePct) : 0.06;

  if (
    !Number.isFinite(sx) ||
    !Number.isFinite(sy) ||
    !Number.isFinite(hx) ||
    !Number.isFinite(hy) ||
    target.w <= 0 ||
    target.h <= 0
  ) {
    return { ok: false, missDist: Infinity, intersected: false };
  }

  const dx = hx - sx;
  const dy = hy - sy;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return { ok: false, missDist: Infinity, intersected: false };
  }

  const ux = dx / len;
  const uy = dy / len;
  const intersected = rayIntersectsRect2D(sx, sy, ux, uy, target);
  if (intersected) {
    return { ok: true, missDist: 0, intersected: true };
  }

  const missDist = minDistRayToRect2D(sx, sy, ux, uy, target);
  return {
    ok: missDist <= tol,
    missDist,
    intersected: false,
  };
}

/**
 * Check what fraction of `faceRect` remains visible inside `frameRect`.
 *
 * @param {{ x: number, y: number, w?: number, h?: number, width?: number, height?: number }} faceRect
 * @param {{ x: number, y: number, w?: number, h?: number, width?: number, height?: number }} frameRect
 * @param {number} [minVisibleRatio=0.90]
 * @returns {{ ok: boolean, visibleRatio: number }}
 */
export function checkFaceVisibleRatio(faceRect, frameRect, minVisibleRatio = 0.90) {
  const visibleRatio = computeRectOverlapRatio(frameRect, faceRect);
  return {
    ok: visibleRatio >= minVisibleRatio,
    visibleRatio,
  };
}

function toDeltaNumber(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (val && typeof val === "object" && Number.isFinite(val.meanDelta)) return val.meanDelta;
  return 0;
}

/**
 * Verify that an event (e.g. light flicker / dip / blackout) produced a visible change
 * during its active window compared to before/after baseline deltas.
 *
 * @param {{ beforeDelta?: number | { meanDelta: number }, duringDelta?: number | { meanDelta: number }, afterDelta?: number | { meanDelta: number }, minPeakDelta?: number }} params
 * @returns {{ ok: boolean, reason: string }}
 */
export function evaluateEventVisibility({
  beforeDelta = 0,
  duringDelta = 0,
  afterDelta = 0,
  minPeakDelta = 0.04,
} = {}) {
  const before = toDeltaNumber(beforeDelta);
  const during = toDeltaNumber(duringDelta);
  const after = toDeltaNumber(afterDelta);

  if (during < minPeakDelta) {
    return {
      ok: false,
      reason: `Event region delta ${during.toFixed(4)} is below minPeakDelta ${minPeakDelta.toFixed(4)}.`,
    };
  }

  const baseline = Math.max(before, after);
  if (during <= baseline) {
    return {
      ok: false,
      reason: `Event region delta ${during.toFixed(4)} did not exceed baseline delta ${baseline.toFixed(4)}.`,
    };
  }

  return {
    ok: true,
    reason: `Event visible: duringDelta=${during.toFixed(4)} > baseline=${baseline.toFixed(4)} (minPeakDelta=${minPeakDelta.toFixed(4)}).`,
  };
}
