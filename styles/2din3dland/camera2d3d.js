/**
 * Dynamic Subject-Tracking Camera & 9:16 Margin Guard for `2din3dland`.
 *
 * Pure-JS module (no WebGL/DOM required) so both the Three.js runtime (`engine.js`)
 * and Node unit tests can evaluate and verify camera bounds deterministically.
 */

export const BILLBOARD_CARD_HEIGHT_M = 2.45;
export const BILLBOARD_CARD_WIDTH_M = BILLBOARD_CARD_HEIGHT_M * (640 / 760); // ~2.063m
const DEFAULT_ASPECT = 1080 / 1920; // 0.5625 (9:16 vertical)

const VEHICLE_PROP_TYPES = new Set(["civic_car", "dek_waen_moto", "racing_pickup", "car"]);

const PROP_DEFAULT_BOUNDS = Object.freeze({
  civic_car: { w: 1.7, h: 1.15, d: 3.45 },
  racing_pickup: { w: 1.8, h: 1.45, d: 3.75 },
  dek_waen_moto: { w: 0.75, h: 1.05, d: 1.85 },
  car: { w: 1.5, h: 1.1, d: 2.6 },
});

/**
 * Compute world-space bounding box and centroid from active subject entries.
 * Each subject: `{ x, y, z, halfW, height, halfD, kind?, id? }`.
 *
 * @param {Array<{x:number,y:number,z:number,halfW?:number,height?:number,halfD?:number}>} subjects
 * @param {number[]} [fallbackTarget=[0, 1.1, 0]]
 */
export function computeActorCentroid(subjects = [], fallbackTarget = [0, 1.1, 0]) {
  if (!Array.isArray(subjects) || subjects.length === 0) {
    const fx = Number(fallbackTarget?.[0] ?? 0);
    const fy = Number(fallbackTarget?.[1] ?? 1.1);
    const fz = Number(fallbackTarget?.[2] ?? 0);
    return {
      count: 0,
      centroid: [fx, fy, fz],
      minX: fx - 0.9,
      maxX: fx + 0.9,
      minY: Math.max(0, fy - BILLBOARD_CARD_HEIGHT_M * 0.5),
      maxY: Math.max(BILLBOARD_CARD_HEIGHT_M, fy + BILLBOARD_CARD_HEIGHT_M * 0.5),
      minZ: fz - 0.5,
      maxZ: fz + 0.5,
      spanX: 1.8,
      spanY: BILLBOARD_CARD_HEIGHT_M,
      spanZ: 1.0,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const s of subjects) {
    const x = Number(s.x ?? 0);
    const y = Number(s.y ?? 0);
    const z = Number(s.z ?? 0);
    const hw = Math.max(0.35, Number(s.halfW ?? BILLBOARD_CARD_WIDTH_M * 0.42));
    const h = Math.max(0.8, Number(s.height ?? BILLBOARD_CARD_HEIGHT_M));
    const hd = Math.max(0.25, Number(s.halfD ?? 0.45));

    if (x - hw < minX) minX = x - hw;
    if (x + hw > maxX) maxX = x + hw;
    if (y < minY) minY = y;
    if (y + h > maxY) maxY = y + h;
    if (z - hd < minZ) minZ = z - hd;
    if (z + hd > maxZ) maxZ = z + hd;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  return {
    count: subjects.length,
    centroid: [cx, cy, cz],
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    spanX: Math.max(1.2, maxX - minX),
    spanY: Math.max(BILLBOARD_CARD_HEIGHT_M, maxY - minY),
    spanZ: Math.max(0.6, maxZ - minZ),
  };
}

/**
 * Collect active subject bounds from solved interaction state (actors + active vehicles/dynamic props).
 *
 * @param {object} solved - Result from `evaluateShotInteractions`
 * @param {object} [opts]
 * @param {Map} [opts.actorBasePlacements]
 * @param {Map} [opts.propPlacements]
 * @param {number[]} [opts.stageOrigin=[0,0,0]]
 * @param {number[]} [opts.fallbackTarget=[0,1.1,0]]
 */
export function trackActiveSubjectBounds(solved, opts = {}) {
  const origin = opts.stageOrigin || [0, 0, 0];
  const ox = Number(origin[0] ?? 0);
  const oy = Number(origin[1] ?? 0);
  const oz = Number(origin[2] ?? 0);
  const actorBasePlacements = opts.actorBasePlacements;
  const propPlacements = opts.propPlacements;

  const subjects = [];

  if (solved?.actorStates) {
    for (const [actorId, st] of solved.actorStates.entries()) {
      const base = actorBasePlacements?.get?.(actorId);
      const scale = Number(base?.scale ?? 1.0);
      subjects.push({
        id: actorId,
        kind: "actor",
        x: ox + Number(st.x ?? 0),
        y: oy + Number(st.y ?? 0),
        z: oz + Number(st.z ?? 0),
        halfW: BILLBOARD_CARD_WIDTH_M * 0.42 * scale,
        height: BILLBOARD_CARD_HEIGHT_M * scale,
        halfD: 0.42 * scale,
      });
    }
  }

  // Include active vehicles and dynamically moving props so camera never clips a car/moto
  const seenProps = new Set();
  if (solved?.propStates) {
    for (const [propId, dyn] of solved.propStates.entries()) {
      seenProps.add(propId);
      const base = propPlacements?.get?.(propId);
      const rType = base?.rendererType || dyn.rendererType || "car";
      const sc = Number(base?.scale ?? 1.0);
      const b = PROP_DEFAULT_BOUNDS[rType] || { w: 1.5, h: 1.2, d: 2.4 };
      // Account for yaw rotation when computing world X/Z footprint
      const yaw = Number(dyn.rotationY ?? base?.rotationY ?? 0);
      const c = Math.abs(Math.cos(yaw));
      const s = Math.abs(Math.sin(yaw));
      const worldW = (b.w * c + b.d * s) * sc;
      const worldD = (b.w * s + b.d * c) * sc;
      subjects.push({
        id: propId,
        kind: "vehicle",
        x: ox + Number(dyn.x ?? 0),
        y: oy + Number(dyn.y ?? 0),
        z: oz + Number(dyn.z ?? 0),
        halfW: worldW * 0.5,
        height: Math.max(1.2, b.h * sc),
        halfD: worldD * 0.5,
      });
    }
  }

  // Also include static vehicles in the shot so they aren't clipped
  if (propPlacements) {
    for (const [propId, pl] of propPlacements.entries()) {
      if (seenProps.has(propId)) continue;
      if (!VEHICLE_PROP_TYPES.has(pl.rendererType)) continue;
      const b = PROP_DEFAULT_BOUNDS[pl.rendererType] || { w: 1.6, h: 1.2, d: 2.8 };
      const sc = Number(pl.scale ?? 1.0);
      const yaw = Number(pl.rotationY ?? 0);
      const c = Math.abs(Math.cos(yaw));
      const s = Math.abs(Math.sin(yaw));
      const worldW = (b.w * c + b.d * s) * sc;
      const worldD = (b.w * s + b.d * c) * sc;
      subjects.push({
        id: propId,
        kind: "vehicle",
        x: ox + Number(pl.x ?? 0),
        y: oy + Number(pl.y ?? 0),
        z: oz + Number(pl.z ?? 0),
        halfW: worldW * 0.5,
        height: Math.max(1.2, b.h * sc),
        halfD: worldD * 0.5,
      });
    }
  }

  return computeActorCentroid(subjects, opts.fallbackTarget);
}

/**
 * Compute minimum camera distance needed so `bounds` fits inside the 9:16 viewport
 * with safe top/bottom/side margins (protecting the 2D billboard head & bottom subtitle lane).
 *
 * @param {object} bounds - Output of `computeActorCentroid` / `trackActiveSubjectBounds`
 * @param {object} [opts]
 * @param {number} [opts.fovDeg=46]
 * @param {number} [opts.aspect=0.5625]
 * @param {string} [opts.cameraType="wide-establish"]
 */
export function computeMinSafeDistance(bounds, opts = {}) {
  const fovDeg = Math.max(28, Number(opts.fovDeg ?? 54));
  const aspect = Math.max(0.35, Number(opts.aspect ?? DEFAULT_ASPECT));
  const cameraType = opts.cameraType || "wide-establish";

  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * aspect;

  const isClose =
    cameraType === "close-up" ||
    cameraType === "close-left" ||
    cameraType === "close-right";
  const isAerial =
    cameraType === "aerial-swoop" ||
    cameraType === "helicopter-flyover" ||
    cameraType === "city-pan-in";

  // Vertical fill: leave headroom + bottom subtitle safe zone (~25% bottom)
  const maxVFill = isClose ? 0.68 : isAerial ? 0.44 : 0.52;
  // Horizontal fill: keep actors comfortably inside 9:16 portrait edges
  const maxHFill = isClose ? 0.86 : 0.78;
  const padX = isClose ? 0.35 : 0.9;

  const effectiveH = Math.max(BILLBOARD_CARD_HEIGHT_M, Number(bounds?.spanY ?? BILLBOARD_CARD_HEIGHT_M));
  const effectiveW = Math.max(BILLBOARD_CARD_WIDTH_M * 0.75, Number(bounds?.spanX ?? 1.8)) + padX;
  const halfDepth = Number(bounds?.spanZ ?? 1.0) * 0.5;

  const distV = (effectiveH * 0.5) / (tanHalfV * maxVFill);
  const distH = (effectiveW * 0.5) / (tanHalfH * maxHFill);
  const floorMin = isClose ? 4.4 : isAerial ? 7.8 : 6.4;

  return Math.max(distV, distH, floorMin) + halfDepth * 0.5;
}

/**
 * Clamp a proposed `{ position, target }` camera state so it never flies past,
 * clips, or zooms through the active 2D-in-3D subjects.
 */
export function clampCameraToSubjectBounds(camState, bounds, opts = {}) {
  const cameraType = opts.cameraType || "wide-establish";
  const minDist = computeMinSafeDistance(bounds, opts);
  const [cx, cy, cz] = bounds.centroid;

  const isClose =
    cameraType === "close-up" ||
    cameraType === "close-left" ||
    cameraType === "close-right" ||
    cameraType === "over-shoulder-left" ||
    cameraType === "over-shoulder-right";

  // Aim slightly below vertical center so subjects sit in the upper-middle 9:16 safe lane
  const safeTargetY = isClose ? Math.max(1.05, cy + 0.12) : Math.max(0.65, cy - 0.14);
  const trackBlend = isClose ? 0.65 : 0.88;

  const rawTarget = camState.target || [cx, safeTargetY, cz];
  const tx = rawTarget[0] * (1 - trackBlend) + cx * trackBlend;
  const ty = rawTarget[1] * (1 - trackBlend) + safeTargetY * trackBlend;
  const tz = rawTarget[2] * (1 - trackBlend) + cz * trackBlend;

  const rawPos = camState.position || [cx, cy + 1.8, cz + minDist];
  let dx = rawPos[0] - tx;
  let dy = rawPos[1] - ty;
  let dz = rawPos[2] - tz;

  // Never let the camera pass behind/over the front of the active subject cluster
  const minFrontZ = Math.max(minDist * 0.68, (bounds.maxZ - tz) + 3.2);
  if (dz < minFrontZ) {
    dz = minFrontZ;
  }

  // Enforce 3D radial distance >= minDist
  const horizDist = Math.hypot(dx, dz);
  const totalDist = Math.hypot(dx, dy, dz);
  if (totalDist < minDist && totalDist > 1e-4) {
    const scale = minDist / totalDist;
    dx *= scale;
    dy *= scale;
    dz *= scale;
  } else if (horizDist < minDist * 0.85) {
    const scale = (minDist * 0.85) / Math.max(1e-4, horizDist);
    dx *= scale;
    dz *= scale;
  }

  // Clamp elevation angle so top-down view never flattens 2D billboard cards (< ~36 deg pitch)
  const finalHoriz = Math.hypot(dx, dz);
  const maxDy = finalHoriz * 0.62;
  if (dy > maxDy) dy = maxDy;
  const minCamY = Math.max(0.95, bounds.minY + 0.85);
  const finalY = Math.max(minCamY, ty + dy);

  return {
    position: [tx + dx, finalY, tz + dz],
    target: [tx, ty, tz],
    minSafeDistance: minDist,
  };
}

/**
 * Evaluate dynamic subject-tracking camera for `2din3dland`.
 * Handles `aerial-swoop` and `helicopter-flyover` natively around the live subject centroid,
 * and applies the 9:16 margin guard to all other rails.
 */
export function evaluate2d3dCamera(cameraType, railCfg, progress, t, bounds, baseEvaluator, opts = {}) {
  const p = Math.max(0, Math.min(1, Number(progress ?? 0)));
  const ease = p * p * (3 - 2 * p);
  const fovDeg = Number(opts.fovDeg ?? Math.max(54, railCfg?.fov ?? 54));
  const aspect = Number(opts.aspect ?? DEFAULT_ASPECT);
  const minDist = computeMinSafeDistance(bounds, { fovDeg, aspect, cameraType });
  const [cx, cy, cz] = bounds.centroid;
  const aimY = Math.max(0.68, cy - 0.12);

  if (cameraType === "aerial-swoop") {
    const angle = -0.42 + ease * 0.84;
    const radius = Math.max(minDist * 1.12, 9.4 - ease * 1.35);
    const height = Math.max(cy + 2.4, 3.85 - ease * 0.85);
    const sway = Math.sin(t * 0.45) * 0.1;
    const raw = {
      position: [
        cx + Math.sin(angle) * radius + sway,
        height,
        cz + Math.cos(angle) * radius,
      ],
      target: [cx, aimY, cz],
    };
    return clampCameraToSubjectBounds(raw, bounds, { fovDeg, aspect, cameraType });
  }

  if (cameraType === "helicopter-flyover") {
    const sweepX = -3.4 + ease * 6.8;
    const zDist = Math.max(minDist * 1.12, 10.2 - ease * 1.45);
    const height = Math.max(cy + 2.6, 4.35 - ease * 0.75) + Math.sin(t * 2.2) * 0.06;
    const raw = {
      position: [cx + sweepX, height, cz + zDist],
      target: [cx, aimY, cz],
    };
    return clampCameraToSubjectBounds(raw, bounds, { fovDeg, aspect, cameraType });
  }

  if (cameraType === "wide-establish") {
    const zDist = Math.max(minDist * 1.08, 9.6 - ease * 0.45);
    const raw = {
      position: [cx + (ease - 0.5) * 0.65, Math.max(cy + 1.15, 2.35), cz + zDist],
      target: [cx, aimY, cz],
    };
    return clampCameraToSubjectBounds(raw, bounds, { fovDeg, aspect, cameraType });
  }

  const raw = typeof baseEvaluator === "function"
    ? baseEvaluator(cameraType, railCfg, p, t, opts.railOpts || {})
    : { position: railCfg?.basePos || [cx, cy + 1.4, cz + minDist], target: [cx, aimY, cz] };

  return clampCameraToSubjectBounds(raw, bounds, { fovDeg, aspect, cameraType });
}
