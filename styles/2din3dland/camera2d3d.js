/**
 * Dynamic Subject-Tracking Camera & 9:16 Margin Guard for `2din3dland`.
 *
 * Pure-JS module (no WebGL/DOM required) so both the Three.js runtime (`engine.js`)
 * and Node unit tests can evaluate and verify camera bounds deterministically.
 */

import { getStageNavMap } from "../../core/spatial/navmap.mjs";
import { getMechanismFootprint, getMechanismSockets } from "../3d-diorama/explainer-props.js";
import { resolveActorIkTarget } from "../3d-diorama/character-ik.js";
import {
  MACRO_CAMERA_NAMES,
  evaluateMacroCamera,
  interpolateCameraGlide,
} from "../3d-diorama/stages-macro.js";
import { computeCharacterRigMetrics } from "../shared-2d/character2d.js";

const MACRO_CAMERA_SET = new Set(MACRO_CAMERA_NAMES);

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

/** Resolve a mechanism or its named socket to a world-space camera target. */
export function resolveMechanismCameraFocus(shot, focusTarget, progress = 0, stageOrigin = [0, 0, 0]) {
  if (typeof focusTarget !== "string" || !focusTarget) return null;
  const [id, socket, ...extra] = focusTarget.split(".");
  if (extra.length || !id || (socket !== undefined && !socket)) return null;
  const mechanism = shot?.mechanisms?.find((entry) => entry?.id === id);
  if (!mechanism) return null;
  const start = Array.isArray(mechanism.pos) ? mechanism.pos : [0, 0, 0];
  const movesWithProgress = mechanism.type === "microwave_oven" || mechanism.type === "cut_potato";
  const end = movesWithProgress && Array.isArray(mechanism.posTo) ? mechanism.posTo : start;
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const pos = [0, 1, 2].map((i) => Number(start[i] ?? 0) + (Number(end[i] ?? start[i] ?? 0) - Number(start[i] ?? 0)) * p);
  const current = { ...mechanism, pos };
  const sockets = getMechanismSockets(current);
  const knifeTarget = socket === "knife" && mechanism.type === "cut_potato" && mechanism.showKnife === true;
  if (socket && !knifeTarget && !Object.hasOwn(sockets, socket)) return null;
  const footprint = getMechanismFootprint(current);
  const target = knifeTarget
    ? resolveActorIkTarget({ activeAction: "grab_hold", activeTarget: focusTarget }, shot, p, 0).targetPos
    : sockets[socket || "center"];
  return {
    point: target.map((v, i) => v + Number(stageOrigin[i] ?? 0)),
    halfWidth: footprint.halfW + Math.abs(target[0] - footprint.x),
    halfHeight: Math.max(0.05, Math.abs(footprint.maxY - target[1]), Math.abs(target[1] - footprint.minY)),
    halfDepth: footprint.halfD,
  };
}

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
/**
 * Estimate screen-space horizontal offset (meters) of a billboard character's
 * eyes/glasses center caused by `lookShift` (matching `character2d.js`).
 */
export function estimateBillboardEyesOffsetX({
  lookAt = null,
  action = null,
  facingDir = 1,
  faceStyle = null,
  pxToM = 0.00403,
  headR = 70,
  eyesHalfW = 0.16,
  lookAtIsScreenSpace = false,
} = {}) {
  const fDir = Number(facingDir) < 0 ? -1 : 1;
  const safePxToM = Number.isFinite(Number(pxToM)) && Number(pxToM) > 0 ? Number(pxToM) : 0.00403;
  const safeHeadR = Number.isFinite(Number(headR)) && Number(headR) > 0 ? Number(headR) : 70;
  const safeEyesHalfW = Number.isFinite(Number(eyesHalfW)) && Number(eyesHalfW) > 0 ? Number(eyesHalfW) : 0.16;

  let localLookShift = 0;
  if (lookAt === "left" || lookAt === "right") {
    const rawSign = lookAt === "left" ? -1 : 1;
    // Screen-space lookAt stays ±12 on screen; local lookAt flips with facingDir.
    localLookShift = lookAtIsScreenSpace ? rawSign * 12 * fDir : rawSign * 12;
  } else if (typeof lookAt === "number" && Number.isFinite(lookAt)) {
    localLookShift = Math.max(-14, Math.min(14, lookAt * 12));
  } else if (action === "look_at") {
    localLookShift = 12;
  } else if (lookAt !== "camera" && fDir < 0) {
    localLookShift = 8;
  }

  const isBean = String(faceStyle || "").toLowerCase() === "bean";
  // Eyes shift by full beanShift while glasses rims use lookShift; 0.65 balances both.
  const beanShift = isBean && localLookShift !== 0 ? Math.sign(localLookShift) * safeHeadR * 0.08 * 0.65 : 0;
  const screenOffset = (localLookShift + beanShift) * fDir * safePxToM;
  const maxOffset = safeEyesHalfW * 0.75;
  return Number.isFinite(screenOffset)
    ? +Math.max(-maxOffset, Math.min(maxOffset, screenOffset)).toFixed(5)
    : 0;
}

export function trackActiveSubjectBounds(solved, opts = {}) {
  const origin = opts.stageOrigin || [0, 0, 0];
  const ox = Number(origin[0] ?? 0);
  const oy = Number(origin[1] ?? 0);
  const oz = Number(origin[2] ?? 0);
  const actorBasePlacements = opts.actorBasePlacements;
  const propPlacements = opts.propPlacements;

  const subjects = [];
  const navMap = opts.stageName ? getStageNavMap(opts.stageName) : null;
  const leftPortal = navMap?.portals?.find((pt) => pt.side === "left") || null;
  let hasWalkIn = false;
  let hasLeftEntrance = Boolean(opts.hasLeftEntrance ?? leftPortal);
  let walkInProgress = 1;
  let walkInFocusX = null;

  let primaryHeadMetrics = null;
  if (solved?.actorStates) {
    for (const [actorId, st] of solved.actorStates.entries()) {
      const base = actorBasePlacements?.get?.(actorId);
      const scale = Number(base?.scale ?? 1.0);
      const headM = base?.rigMetrics?.world
        ? { ...base.rigMetrics.world, actorBaseY: oy + Number(st.y ?? 0) }
        : (() => {
            const m = computeCharacterRigMetrics(base?.look, {
              actorScale: scale,
              faceStyle: base?.actor?.faceStyle || base?.look?.face?.style || null,
            }).world;
            return { ...m, actorBaseY: oy + Number(st.y ?? 0) };
          })();
      if (!primaryHeadMetrics) {
        const rotY = Number(st.rotationY ?? 0);
        const sinRot = Math.sin(rotY);
        const baseFacingDir = Math.abs(sinRot) <= 0.35 ? 1 : (sinRot < 0 ? -1 : 1);
        const actorDef = base?.actor || {};
        const contActors = opts.continuityState?.actors || null;
        const contByCast = opts.continuityState?.byCast || null;
        const contRec = contActors
          ? (contActors[actorId] ||
             (actorDef.cast && contByCast?.[actorDef.cast] ? contActors[contByCast[actorDef.cast]] : null) ||
             null)
          : null;
        const useCont = Boolean(opts.useContinuity && contRec && !opts.continuityState?.reset);
        const hasExplicitFacing =
          (actorDef.facingDir !== undefined && actorDef.facingDir !== null) ||
          (typeof actorDef.facing === "string" &&
            (actorDef.facing.toLowerCase().includes("left") || actorDef.facing.toLowerCase().includes("right")));
        const effectiveFacingDir =
          hasExplicitFacing && Number.isFinite(Number(actorDef.facingDir)) && Number(actorDef.facingDir) !== 0
            ? (Number(actorDef.facingDir) < 0 ? -1 : 1)
            : (!hasExplicitFacing && Math.abs(sinRot) <= 0.35 && useCont && contRec?.facingDir
                ? contRec.facingDir
                : baseFacingDir);
        const hasExplicitLookAt =
          Object.prototype.hasOwnProperty.call(actorDef, "lookAt") && actorDef.lookAt !== undefined;
        const effectiveLookAt = hasExplicitLookAt
          ? (actorDef.lookAt || null)
          : (useCont ? (contRec?.lookAt || null) : null);
        const eyesOffsetX = estimateBillboardEyesOffsetX({
          lookAt: effectiveLookAt,
          action: st.activeAction || actorDef.action || null,
          facingDir: effectiveFacingDir,
          faceStyle: actorDef.faceStyle || base?.look?.face?.style || null,
          pxToM: base?.rigMetrics?.pxToM,
          headR: base?.rigMetrics?.local?.headR,
          eyesHalfW: headM.eyesHalfW,
          lookAtIsScreenSpace: effectiveLookAt === "left" || effectiveLookAt === "right",
        });
        primaryHeadMetrics = {
          actorId,
          x: ox + Number(st.x ?? 0),
          z: oz + Number(st.z ?? 0),
          eyesOffsetX,
          ...headM,
        };
      }
      let ax = Number(st.x ?? 0);
      if (st.activeAction === "walk_in") {
        hasWalkIn = true;
        walkInProgress = Math.min(walkInProgress, Number(st.actionProgress ?? 0));
        const actorFromX = Number(base?.actor?.from?.[0] ?? st.x ?? 0);
        const entersFromLeft =
          base?.actor?.enterFrom === "left" ||
          actorFromX <= -4.5 ||
          Number(st.x ?? 0) < Number(base?.x ?? 0) - 2.0;
        if (opts.indoor && actorFromX <= -4.5) {
          hasLeftEntrance = true;
        }
        // Keep offscreen walk_in spawn within doorway bounds so p=0 avoids extreme lateral camera swing
        const minWalkX =
          hasLeftEntrance && entersFromLeft
            ? Math.min(-4.2, Number(base?.x ?? -1.5))
            : Math.min(-1.5, Number(base?.x ?? -1.5));
        const maxWalkX = Math.max(1.5, Number(base?.x ?? 1.5));
        ax = Math.max(minWalkX, Math.min(maxWalkX, ax));
        if (hasLeftEntrance && entersFromLeft) {
          const candidateFocus = Math.min(-3.6, ax);
          walkInFocusX = walkInFocusX === null ? candidateFocus : Math.min(walkInFocusX, candidateFocus);
        }
      }
      subjects.push({
        id: actorId,
        kind: "actor",
        x: ox + ax,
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

  // Include explainer mechanisms so camera frames character + mechanism together cleanly
  if (Array.isArray(opts.mechanisms)) {
    for (let mi = 0; mi < opts.mechanisms.length; mi++) {
      const m = opts.mechanisms[mi];
      if (!m || typeof m !== "object" || !m.type) continue;
      const mType = String(m.type).toLowerCase();
      const sc = Number(m.scale ?? 1);
      if (mType === "energy_wire" && Array.isArray(m.points) && m.points.length > 0) {
        let wxMin = Infinity;
        let wxMax = -Infinity;
        let wyMin = Infinity;
        let wyMax = -Infinity;
        let wzMin = Infinity;
        let wzMax = -Infinity;
        for (const pt of m.points) {
          const px = Number(pt?.[0] ?? 0);
          const py = Number(pt?.[1] ?? 0);
          const pz = Number(pt?.[2] ?? 0);
          if (px < wxMin) wxMin = px;
          if (px > wxMax) wxMax = px;
          if (py < wyMin) wyMin = py;
          if (py > wyMax) wyMax = py;
          if (pz < wzMin) wzMin = pz;
          if (pz > wzMax) wzMax = pz;
        }
        subjects.push({
          id: m.id || `mech-${mi}`,
          kind: "mechanism",
          x: ox + (wxMin + wxMax) * 0.5,
          y: oy + Math.max(0, wyMin),
          z: oz + (wzMin + wzMax) * 0.5,
          halfW: Math.max(0.35, (wxMax - wxMin) * 0.5),
          height: Math.max(0.8, wyMax - Math.max(0, wyMin)),
          halfD: Math.max(0.25, (wzMax - wzMin) * 0.5),
        });
        continue;
      }
      const pos = Array.isArray(m.pos) ? m.pos : [0, 0, 0];
      const px = Number(pos[0] ?? 0);
      const py = Number(pos[1] ?? 0);
      const pz = Number(pos[2] ?? 0);
      const cordLen = Number(m.cordLength ?? 0.65);
      const isHanging = mType === "bulb" || (mType === "emitter_indicator" && py >= 1.8);
      const baseY = isHanging ? Math.max(0, py - (cordLen + 0.35)) : py;
      const h = isHanging ? (cordLen + 0.35) * sc : 1.15 * sc;
      subjects.push({
        id: m.id || `mech-${mi}`,
        kind: "mechanism",
        x: ox + px,
        y: oy + baseY,
        z: oz + pz,
        halfW: (isHanging ? 0.35 : 0.55) * sc,
        height: Math.max(0.8, h),
        halfD: 0.38 * sc,
      });
    }
  }

  const bounds = computeActorCentroid(subjects, opts.fallbackTarget);
  bounds.hasWalkIn = hasWalkIn;
  bounds.hasLeftEntrance = hasLeftEntrance;
  if (primaryHeadMetrics) {
    bounds.primaryHeadMetrics = primaryHeadMetrics;
  }
  if (hasWalkIn) {
    bounds.walkInProgress = walkInProgress;
    if (walkInFocusX !== null) bounds.walkInFocusX = walkInFocusX;
  }
  return bounds;
}

const DEFAULT_REF_RIG_WORLD = computeCharacterRigMetrics(null, { actorScale: 1.0 }).world;

/**
 * Resolve true face/eyes/mouth world metrics for framing from `bounds.primaryHeadMetrics`
 * (or exact `character2d.js` default geometry when absent — never a guessed 30% ratio).
 */
export function resolvePrimaryHeadMetrics(bounds) {
  const { minY, maxY, actorH, scale } = deriveActorVerticalSpan(bounds);
  const m = bounds?.primaryHeadMetrics;
  if (m && Number.isFinite(Number(m.faceHeight)) && Number.isFinite(Number(m.faceCenterY))) {
    const baseY = Number.isFinite(Number(m.actorBaseY)) ? Number(m.actorBaseY) : minY;
    return {
      x: Number.isFinite(Number(m.x)) ? Number(m.x) : Number(bounds?.centroid?.[0] ?? 0),
      z: Number.isFinite(Number(m.z)) ? Number(m.z) : Number(bounds?.centroid?.[2] ?? 0),
      baseY,
      faceHeight: Number(m.faceHeight),
      faceWidth: Number.isFinite(Number(m.faceWidth)) ? Number(m.faceWidth) : Number(m.faceHeight),
      faceCenterY: baseY + Number(m.faceCenterY),
      eyesCenterY: baseY + (Number.isFinite(Number(m.eyesCenterY)) ? Number(m.eyesCenterY) : Number(m.faceCenterY)),
      eyesHalfH: Number.isFinite(Number(m.eyesHalfH)) ? Number(m.eyesHalfH) : Number(m.faceHeight) * 0.12,
      eyesHalfW: Number.isFinite(Number(m.eyesHalfW)) ? Number(m.eyesHalfW) : Number(m.faceHeight) * 0.31,
      eyesOffsetX: Number.isFinite(Number(m.eyesOffsetX)) ? Number(m.eyesOffsetX) : 0,
      mouthCenterY: baseY + (Number.isFinite(Number(m.mouthCenterY)) ? Number(m.mouthCenterY) : Number(m.faceCenterY) - Number(m.faceHeight) * 0.2),
      mouthHalfH: Number.isFinite(Number(m.mouthHalfH)) ? Number(m.mouthHalfH) : Number(m.faceHeight) * 0.08,
      actorH,
      scale,
      source: "rig-metrics",
    };
  }
  const fh = DEFAULT_REF_RIG_WORLD.faceHeight * scale;
  const fcy = minY + DEFAULT_REF_RIG_WORLD.faceCenterY * scale;
  return {
    x: Number(bounds?.centroid?.[0] ?? 0),
    z: Number(bounds?.centroid?.[2] ?? 0),
    baseY: minY,
    faceHeight: fh,
    faceWidth: DEFAULT_REF_RIG_WORLD.faceWidth * scale,
    faceCenterY: fcy,
    eyesCenterY: minY + DEFAULT_REF_RIG_WORLD.eyesCenterY * scale,
    eyesHalfH: DEFAULT_REF_RIG_WORLD.eyesHalfH * scale,
    eyesHalfW: DEFAULT_REF_RIG_WORLD.eyesHalfW * scale,
    eyesOffsetX: 0,
    mouthCenterY: minY + DEFAULT_REF_RIG_WORLD.mouthCenterY * scale,
    mouthHalfH: DEFAULT_REF_RIG_WORLD.mouthHalfH * scale,
    actorH,
    scale,
    source: "character2d-default",
  };
}

function solveExtremeCloseUpCamera(head, fovDeg, aspect, maxIterations = 3) {
  const safeFov = Math.max(15, Math.min(120, Number(fovDeg ?? 38)));
  const safeAspect = Math.max(0.35, Number(aspect ?? DEFAULT_ASPECT));
  const tanHalfV = Math.tan((safeFov * Math.PI) / 360);
  const tanHalfH = tanHalfV * safeAspect;

  const targetFaceRatio = 0.73;
  const minFaceRatio = 0.70;
  const maxFaceRatio = 0.96;
  const eyesSafeX = 0.85;
  const rawOffsetX = Number(head.eyesOffsetX);
  const safeOffsetX = Number.isFinite(rawOffsetX)
    ? Math.max(-head.eyesHalfW * 0.75, Math.min(head.eyesHalfW * 0.75, rawOffsetX))
    : 0;
  const targetX = head.x + safeOffsetX;
  const targetY = head.faceCenterY;
  // Required distance to hit target face height ratio
  let dist = (head.faceHeight * 0.5) / (tanHalfV * targetFaceRatio);
  // Ensure eyes + glasses core never clips horizontally even in narrow 9:16
  // (1.02 / 0.85 = 1.20 keeps bean faces >= 0.70 heightRatio for CAM-01-9x16 while pulling genuinely wide faces back)
  const minEyesHorizDist = (head.eyesHalfW * 1.02) / (tanHalfH * eyesSafeX);
  if (minEyesHorizDist > dist) dist = minEyesHorizDist;

  let iterations = 0;
  let lastRatio = 0;
  for (let i = 0; i < Math.max(1, maxIterations); i++) {
    iterations = i + 1;
    const camPos = [targetX, targetY, head.z + dist];
    const tgtPos = [targetX, targetY, head.z];
    const check = estimateFaceFrameRatio(camPos, tgtPos, safeFov, head.faceHeight, head.faceCenterY);
    lastRatio = check.faceHeightRatio;
    if (lastRatio >= minFaceRatio && lastRatio <= maxFaceRatio) break;
    if (lastRatio > 1e-4) {
      dist *= lastRatio / targetFaceRatio;
      // Preserve minimum near-plane clearance AND horizontal eyes-safe distance
      dist = Math.max(0.35, minEyesHorizDist, dist);
      if (dist === minEyesHorizDist) break;
    }
  }
  const finalCamPos = [targetX, targetY, head.z + dist];
  const finalTgtPos = [targetX, targetY, head.z];
  const finalCheck = estimateFaceFrameRatio(finalCamPos, finalTgtPos, safeFov, head.faceHeight, head.faceCenterY);
  const eyesTopNdc = Math.abs((head.eyesCenterY + head.eyesHalfH - targetY) / Math.max(1e-4, dist * tanHalfV));
  const eyesSideNdc = Math.abs(head.eyesHalfW / Math.max(1e-4, dist * tanHalfH));
  const mouthBotNdc = Math.abs((head.mouthCenterY - head.mouthHalfH - targetY) / Math.max(1e-4, dist * tanHalfV));

  return {
    position: finalCamPos,
    target: finalTgtPos,
    distance: +dist.toFixed(4),
    eyesOffsetX: +safeOffsetX.toFixed(5),
    iterations,
    predictedFaceRatio: +finalCheck.faceHeightRatio.toFixed(4),
    eyesInFrame: eyesTopNdc <= 0.92 && eyesSideNdc <= 0.95 && mouthBotNdc <= 0.95,
    source: head.source,
  };
}

function deriveActorVerticalSpan(bounds) {
  const minY = Number.isFinite(Number(bounds?.minY)) ? Number(bounds.minY) : 0;
  const maxY = Number.isFinite(Number(bounds?.maxY))
    ? Number(bounds.maxY)
    : minY + BILLBOARD_CARD_HEIGHT_M;
  const actorH = Math.max(0.8, maxY - minY);
  const scale = actorH / BILLBOARD_CARD_HEIGHT_M;
  return { minY, maxY, actorH, scale };
}

/**
 * Estimate how tightly a perspective camera frames a character's head/face vertically.
 * Pure math helper usable in Node tests without Three.js/WebGL.
 *
 * @param {number[]} camPos - Camera world position `[x, y, z]`
 * @param {number[]} targetPos - Camera look-at world position `[x, y, z]`
 * @param {number} fovDeg - Vertical field of view in degrees
 * @param {number} headHeight - Head/face vertical height in meters
 * @param {number} headCenterY - World Y coordinate of the head/face center in meters
 * @returns {{ faceHeightRatio: number, headTopNdc: number, headBottomNdc: number }}
 */
export function estimateFaceFrameRatio(camPos, targetPos, fovDeg, headHeight, headCenterY) {
  const cx = Number(camPos?.[0] ?? 0);
  const cy = Number(camPos?.[1] ?? 0);
  const cz = Number(camPos?.[2] ?? 0);
  const tx = Number(targetPos?.[0] ?? 0);
  const ty = Number(targetPos?.[1] ?? 0);
  const tz = Number(targetPos?.[2] ?? 0);
  const h = Math.max(0, Number(headHeight ?? 0));
  const hcY = Number(headCenterY ?? ty);
  const fov = Math.max(1, Math.min(179, Number(fovDeg ?? 46)));
  const tanHalfV = Math.tan((fov * Math.PI) / 360);

  let fx = tx - cx;
  let fy = ty - cy;
  let fz = tz - cz;
  const fLen = Math.hypot(fx, fy, fz);
  if (fLen <= 1e-6) {
    return { faceHeightRatio: 0, headTopNdc: 0, headBottomNdc: 0 };
  }
  fx /= fLen;
  fy /= fLen;
  fz /= fLen;

  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rLen = Math.hypot(rx, ry, rz);
  if (rLen <= 1e-6) {
    rx = 1;
    ry = 0;
    rz = 0;
  } else {
    rx /= rLen;
    rz /= rLen;
  }
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  const projectYToNdc = (worldY) => {
    const vx = tx - cx;
    const vy = worldY - cy;
    const vz = tz - cz;
    const zCam = vx * fx + vy * fy + vz * fz;
    if (zCam <= 1e-4) return 0;
    const yCam = vx * ux + vy * uy + vz * uz;
    return yCam / (zCam * tanHalfV);
  };

  const headTopNdc = projectYToNdc(hcY + h * 0.5);
  const headBottomNdc = projectYToNdc(hcY - h * 0.5);
  const faceHeightRatio = Math.abs(headTopNdc - headBottomNdc) * 0.5;
  return { faceHeightRatio, headTopNdc, headBottomNdc };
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
  const isOutdoor = !opts.indoor && Boolean(opts.outdoor ?? opts.stageConfig?.outdoor);

  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * aspect;

  if (cameraType === "extreme-close-up") {
    const head = resolvePrimaryHeadMetrics(bounds);
    const ecu = solveExtremeCloseUpCamera(head, fovDeg, aspect, 3);
    return ecu.distance;
  }

  const isHero = cameraType === "explainer-hero" || cameraType === "cutaway-interior";
  const isClose =
    cameraType === "close-up" ||
    cameraType === "close-left" ||
    cameraType === "close-right";
  const isAerial =
    cameraType === "aerial-swoop" ||
    cameraType === "helicopter-flyover" ||
    cameraType === "city-pan-in";
  const isOutdoorWide = isOutdoor && cameraType === "wide-establish";
  const isOutdoorPushOrStatic = isOutdoor && (cameraType === "slow-push" || cameraType === "static");

  // Vertical fill: leave headroom + bottom subtitle safe zone; relax on outdoor wide/establishing shots
  const maxVFill = isHero
    ? 0.72
    : isClose
      ? 0.86
      : isAerial
        ? (isOutdoor ? 0.42 : 0.48)
        : isOutdoorWide
          ? 0.40
          : isOutdoorPushOrStatic
            ? 0.50
            : 0.62;
  // Horizontal fill: keep actors & rightmost mechanisms comfortably clear of 9:16 right-rail (x >= 920)
  const maxHFill = isHero ? 0.76 : isClose ? 0.86 : 0.78;
  const padX = isHero ? 0.28 : isClose ? 0.25 : isOutdoorWide ? 0.65 : 0.55;

  const effectiveH = Math.max(BILLBOARD_CARD_HEIGHT_M, Number(bounds?.spanY ?? BILLBOARD_CARD_HEIGHT_M));
  const effectiveW = Math.max(
    BILLBOARD_CARD_WIDTH_M * 0.75,
    Number(bounds?.spanX ?? 1.8) + padX
  );
  const halfDepth = Number(bounds?.spanZ ?? 1.0) * 0.5;

  const distV = (effectiveH * 0.5) / (tanHalfV * maxVFill);
  const distH = (effectiveW * 0.5) / (tanHalfH * maxHFill);
  const floorMin = isHero
    ? 3.5
    : isClose
      ? 2.85
      : isAerial
        ? (isOutdoor ? 7.6 : 6.8)
        : isOutdoorWide
          ? 8.0
          : isOutdoorPushOrStatic
            ? 6.2
            : 4.8;

  return Math.max(distV, distH, floorMin) + halfDepth * 0.5;
}

/**
 * Clamp a proposed `{ position, target }` camera state so it never flies past,
 * clips, or zooms through the active 2D-in-3D subjects.
 */
export function clampCameraToSubjectBounds(camState, bounds, opts = {}) {
  const cameraType = opts.cameraType || "wide-establish";
  const rawMinDist = computeMinSafeDistance(bounds, opts);
  const maxZDist =
    typeof opts.maxZDist === "number" && Number.isFinite(opts.maxZDist)
      ? opts.maxZDist
      : Infinity;
  const minDist = Math.min(rawMinDist, maxZDist);
  const [cx, cy, cz] = bounds.centroid;

  const isHero = cameraType === "explainer-hero" || cameraType === "cutaway-interior";
  const isCloseShot =
    cameraType === "close-up" ||
    cameraType === "close-left" ||
    cameraType === "close-right";
  const isClose =
    isHero ||
    isCloseShot ||
    cameraType === "over-shoulder-left" ||
    cameraType === "over-shoulder-right";

  // Aim slightly above hip-center so subjects fill upper-mid 9:16 without 40% empty floor;
  // for wide multi-subject explainer-hero shots, bias target.x slightly right so rightmost mechanism clears right-rail.
  const rightRailBiasX = isHero && Number(bounds?.spanX ?? 0) > 2.2
    ? Math.min(0.34, (Number(bounds.spanX) - 2.2) * 0.14)
    : 0;
  const safeTargetX = cx + rightRailBiasX;
  const safeTargetY = isHero
    ? Math.max(1.02, Math.min(1.10, cy - 0.12))
    : isCloseShot
      ? Math.max(1.18, cy + 0.24)
      : isClose
        ? Math.max(1.12, cy + 0.16)
        : (!isHero && !isClose && opts.outdoor && cameraType === "wide-establish")
          ? Math.max(1.38, cy + 0.28)
          : Math.max(0.84, cy - 0.02);
  const isOutdoor = !opts.indoor && Boolean(opts.outdoor ?? opts.stageConfig?.outdoor);
  const trackBlend = isClose ? 0.65 : isOutdoor ? 0.96 : 0.88;
  const trackBlendX = opts.preserveTargetX ? 0.15 : trackBlend;

  const rawTarget = camState.target || [safeTargetX, safeTargetY, cz];
  const tx = rawTarget[0] * (1 - trackBlendX) + safeTargetX * trackBlendX;
  const ty = rawTarget[1] * (1 - trackBlend) + safeTargetY * trackBlend;
  const tz = rawTarget[2] * (1 - trackBlend) + cz * trackBlend;

  const rawPos = camState.position || [cx, cy + 1.8, cz + minDist];
  let dx = rawPos[0] - tx;
  let dy = rawPos[1] - ty;
  let dz = rawPos[2] - tz;

  // Never let the camera pass behind/over the front of the active subject cluster
  const minActorClearZ = (bounds.maxZ - tz) + (isHero ? 3.05 : isCloseShot ? 2.65 : 3.2);
  const minFrontZ = Math.max(minDist * 0.68, minActorClearZ);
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

  if (Number.isFinite(maxZDist) && dz > maxZDist) {
    dz = Math.max(minActorClearZ, maxZDist);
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

const IMPACT_PEAK_U = Object.freeze({
  drop_spill: 0.44,
  sword_clash: 0.40,
  shove: 0.36,
  impact: 0.0,
});
const KICK_FRAMES = 7;

function collectKickEvents(cameraType, opts = {}) {
  const events = [];
  const explicitKickAt = opts.kickAt ?? opts.shot?.kickAt;
  if (explicitKickAt !== undefined && explicitKickAt !== null && Number.isFinite(Number(explicitKickAt))) {
    events.push({ kickAt: Number(explicitKickAt), strength: Number(opts.kickStrength ?? 1.0) });
  }

  const shotImpact = opts.impact ?? opts.shot?.impact;
  if (shotImpact !== undefined && shotImpact !== null && shotImpact !== false) {
    if (typeof shotImpact === "number" && Number.isFinite(shotImpact)) {
      events.push({ kickAt: shotImpact, strength: 1.0 });
    } else if (typeof shotImpact === "object") {
      const at = Number(shotImpact.kickAt ?? shotImpact.at ?? shotImpact.progress ?? 0);
      if (Number.isFinite(at)) {
        events.push({ kickAt: at, strength: Number(shotImpact.strength ?? 1.0) });
      }
    } else if (shotImpact === true) {
      events.push({ kickAt: 0, strength: 1.0 });
    }
  }

  if (Array.isArray(opts.impactActions)) {
    for (const item of opts.impactActions) {
      const act = item?.action;
      if (!(act in IMPACT_PEAK_U)) continue;
      const peakU = IMPACT_PEAK_U[act];
      const strength = act === "drop_spill" ? 0.85 : act === "shove" ? 0.9 : 1.0;
      if (Number.isFinite(Number(item.kickAt))) {
        events.push({ kickAt: Number(item.kickAt), strength });
      } else if (Number.isFinite(Number(item.start)) && Number.isFinite(Number(item.end))) {
        const start = Number(item.start);
        const end = Math.max(start + 0.001, Number(item.end));
        events.push({ kickAt: start + (end - start) * peakU, strength });
      } else if (Number.isFinite(Number(item.u))) {
        events.push({ relU: Number(item.u) - peakU, durSec: Number(item.durationSec), strength });
      }
    }
  }

  const actors = Array.isArray(opts.shot?.actors) ? opts.shot.actors : null;
  if (actors) {
    for (const actor of actors) {
      const steps = Array.isArray(actor?.sequence) && actor.sequence.length > 0
        ? actor.sequence
        : actor?.action
          ? [{ action: actor.action, start: actor.actionStart ?? 0, end: actor.actionEnd ?? 1 }]
          : [];
      for (const st of steps) {
        const act = st?.action || st?.type;
        if (!(act in IMPACT_PEAK_U)) continue;
        const start = Number(st.start ?? 0);
        const end = Math.max(start + 0.001, Number(st.end ?? 1));
        const kickAt = start + (end - start) * IMPACT_PEAK_U[act];
        const strength = act === "drop_spill" ? 0.85 : act === "shove" ? 0.9 : 1.0;
        events.push({ kickAt, strength });
      }
    }
  } else if (opts.solved?.actorStates) {
    for (const st of opts.solved.actorStates.values()) {
      const act = st?.activeAction;
      if (!(act in IMPACT_PEAK_U)) continue;
      const peakU = IMPACT_PEAK_U[act];
      const strength = act === "drop_spill" ? 0.85 : act === "shove" ? 0.9 : 1.0;
      events.push({ relU: Number(st.actionProgress ?? 0) - peakU, strength });
    }
  }

  if (cameraType === "jolt" && !Number.isFinite(Number(explicitKickAt))) {
    events.push({ kickAt: 0, strength: 1.0 });
  }

  return events;
}

/**
 * Evaluate crisp 7-frame alternating impact kick (`sign = (frameIdx % 2 === 0 ? 1 : -1) * decay`)
 * for `jolt` camera or shots with `impact` / `sword_clash` / `shove` / `drop_spill` near peak contact.
 */
export function evaluateImpactKick(cameraType, progress, t, opts = {}) {
  const p = Math.max(0, Math.min(1, Number(progress ?? 0)));
  const fps = Math.max(1, Number(opts.fps ?? 30));
  const shotDuration = Math.max(0.25, Number(opts.shotDuration ?? 3.0));
  const events = collectKickEvents(cameraType, opts);
  if (events.length === 0) {
    return { active: false, sign: 0, decay: 0, offsetX: 0, offsetY: 0, roll: 0, frameIdx: 0 };
  }

  let bestDecay = 0;
  let bestStrength = 0;
  for (const ev of events) {
    let relFrame;
    if (ev.relU !== undefined) {
      const durSec = Math.max(0.25, Number(ev.durSec || shotDuration));
      relFrame = ev.relU * durSec * fps;
    } else {
      relFrame = (p - ev.kickAt) * shotDuration * fps;
    }
    if (relFrame < -1e-6 || relFrame >= KICK_FRAMES) continue;
    const clampedFrame = Math.max(0, relFrame);
    const decay = (1 - clampedFrame / KICK_FRAMES) * Math.exp(-clampedFrame * 0.18);
    const weighted = decay * ev.strength;
    if (weighted > bestDecay * bestStrength) {
      bestDecay = decay;
      bestStrength = ev.strength;
    }
  }

  if (bestDecay <= 1e-4) {
    return { active: false, sign: 0, decay: 0, offsetX: 0, offsetY: 0, roll: 0, frameIdx: 0 };
  }

  const frameIdx = Math.round(Math.max(0, Number(t ?? 0)) * fps);
  const sign = (frameIdx % 2 === 0 ? 1 : -1) * bestDecay;
  const amp = bestStrength;
  return {
    active: true,
    sign,
    decay: bestDecay,
    frameIdx,
    offsetX: sign * 0.11 * amp,
    offsetY: sign * 0.055 * amp,
    roll: sign * 0.022 * amp,
  };
}

const CONTINUOUS_PUSH_CAMERAS = new Set([
  "static",
  "wide-establish",
  "close-up",
  "close-left",
  "close-right",
  "over-shoulder-left",
  "over-shoulder-right",
  "explainer-hero",
  "slow-push",
  "insert",
]);
const WHIP_PAN_DIRS = new Set(["left", "right", "up", "down"]);

/**
 * Perlin C2-continuous smootherstep easing in [0, 1].
 * Eliminates second-derivative acceleration snaps at shot boundaries.
 *
 * @param {number} p
 * @returns {number}
 */
export function smootherstep(p) {
  const x = Math.max(0, Math.min(1, Number(p) || 0));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function resolveWhipPanConfig(cameraType, opts = {}) {
  const raw = opts.whipPan !== undefined ? opts.whipPan : opts.shot?.whipPan;
  if (raw === false) return null;
  if (!raw && cameraType !== "whip-pan") return null;
  const cfg = typeof raw === "object" && raw !== null
    ? raw
    : typeof raw === "string"
      ? { dir: raw }
      : {};
  const dir = WHIP_PAN_DIRS.has(cfg.dir) ? cfg.dir : "right";
  const durFrames = Math.max(1, Number.isFinite(Number(cfg.durFrames)) ? Number(cfg.durFrames) : 7);
  const strength = Math.max(0.1, Number.isFinite(Number(cfg.strength)) ? Number(cfg.strength) : 1.0);
  const hasAt = cfg.at !== undefined && cfg.at !== null && Number.isFinite(Number(cfg.at));
  const at = hasAt ? Math.max(0, Math.min(1, Number(cfg.at))) : null;
  return { dir, at, hasAt, durFrames, strength };
}

function applyContinuousSlowPush(raw, bounds, pushFactor, minSafeDist, enabled) {
  if (!enabled || pushFactor <= 1) return raw;
  const pos = raw.position;
  const tgt = raw.target || bounds.centroid;
  const vx = pos[0] - tgt[0];
  const vy = pos[1] - tgt[1];
  const vz = pos[2] - tgt[2];
  const curDist = Math.hypot(vx, vy, vz);
  if (curDist <= 1e-4) return raw;
  // Split continuous slow-push between safe dolly (~45%) and micro focal zoom (~55% in effectiveFov)
  const dollyFactor = 1 + (pushFactor - 1) * 0.45;
  const desiredDist = Math.max(minSafeDist, curDist / dollyFactor);
  if (desiredDist >= curDist) return raw;
  const scale = desiredDist / curDist;
  return {
    ...raw,
    position: [tgt[0] + vx * scale, tgt[1] + vy * scale, tgt[2] + vz * scale],
  };
}

function applyWhipPan(camState, whipCfg, progress, shotDuration) {
  if (!whipCfg) return camState;
  const durNorm = Math.min(1, Math.max(1e-4, (whipCfg.durFrames / 30) / Math.max(0.25, shotDuration)));
  let u0 = 0;
  let u1 = durNorm;
  if (whipCfg.hasAt) {
    u0 = Math.max(0, Math.min(1 - durNorm, whipCfg.at - durNorm * 0.5));
    u1 = Math.min(1, u0 + durNorm);
  }
  const u = Math.max(0, Math.min(1, (progress - u0) / Math.max(1e-5, u1 - u0)));
  const eased = smootherstep(u);
  const phaseOffset = !whipCfg.hasAt || whipCfg.at < 0.35 ? eased - 1 : eased;
  if (Math.abs(phaseOffset) <= 1e-7) return camState;

  const [px, py, pz] = camState.position;
  const [tx, ty, tz] = camState.target;
  const vx = tx - px;
  const vy = ty - py;
  const vz = tz - pz;
  const horizLen = Math.hypot(vx, vz);
  const fx = horizLen > 1e-4 ? vx / horizLen : 0;
  const fz = horizLen > 1e-4 ? vz / horizLen : -1;
  const rx = -fz;
  const rz = fx;
  const panRad = ((28 * Math.PI) / 180) * whipCfg.strength;

  if (whipCfg.dir === "left" || whipCfg.dir === "right") {
    const sign = whipCfg.dir === "left" ? -1 : 1;
    const delta = sign * phaseOffset;
    const latSweep = 3.8 * whipCfg.strength;
    const shift = delta * latSweep;
    const theta = -delta * panRad;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const rvx = vx * cosT + vz * sinT;
    const rvz = -vx * sinT + vz * cosT;
    const nx = px + rx * shift;
    const nz = pz + rz * shift;
    return {
      ...camState,
      position: [nx, py, nz],
      target: [nx + rvx, py + vy, nz + rvz],
    };
  }

  const sign = whipCfg.dir === "down" ? -1 : 1;
  const delta = sign * phaseOffset;
  const vertSweep = Math.min(1.35, Math.max(0.45, py - 0.35)) * whipCfg.strength;
  const phi = delta * panRad;
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  const baseHoriz = Math.max(1e-4, horizLen);
  const rHoriz = baseHoriz * cosP - vy * sinP;
  const rvy = baseHoriz * sinP + vy * cosP;
  const ny = Math.max(0.25, py + delta * vertSweep);
  return {
    ...camState,
    position: [px, ny, pz],
    target: [px + fx * rHoriz, ny + rvy, pz + fz * rHoriz],
  };
}

function applyImpactKick(camState, kick) {
  if (!kick?.active) {
    return { ...camState, roll: 0 };
  }
  return {
    ...camState,
    position: [
      camState.position[0] + kick.offsetX,
      camState.position[1] + kick.offsetY,
      camState.position[2],
    ],
    target: [
      camState.target[0] + kick.offsetX * 0.65,
      camState.target[1] + kick.offsetY * 0.65,
      camState.target[2],
    ],
    roll: kick.roll,
  };
}

const DEG_TO_RAD = Math.PI / 180;

function clampRollDeg(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-15, Math.min(15, n));
}

const PRESET_FOV_DEFAULTS = Object.freeze({
  "ots-foreground-left": 48,
  "ots-foreground-right": 48,
  "extreme-close-up": 38,
  "low-angle-hero": 52,
  "high-angle-dread": 52,
});

/**
 * Evaluate dynamic subject-tracking camera for `2din3dland`.
 * Handles `aerial-swoop`, `helicopter-flyover`, `wide-establish`, `whip-pan`, `jolt`,
 * `ots-foreground-left/right`, `extreme-close-up`, `dutch-left/right`, `low-angle-hero`,
 * and `high-angle-dread` around the live subject centroid with Perlin `smootherstep` glides,
 * continuous `0.15%/f` slow push (`fov` + safe dolly), 9:16 margin guard, and 7-frame
 * `kickAt` impact shake.
 */
export function evaluate2d3dCamera(cameraType, railCfg, progress, t, bounds, baseEvaluator, opts = {}) {
  const p = Math.max(0, Math.min(1, Number(progress ?? 0)));
  const ease = smootherstep(p);
  const shotDuration = Math.max(0.25, Number(opts.shotDuration ?? 3.0));
  const isIndoor = Boolean(opts.indoor);
  const isOutdoor = !isIndoor && Boolean(opts.outdoor ?? opts.stageConfig?.outdoor ?? railCfg?.outdoor);
  const presetFov = Object.prototype.hasOwnProperty.call(PRESET_FOV_DEFAULTS, cameraType)
    ? PRESET_FOV_DEFAULTS[cameraType]
    : null;
  const rawBaseFov = opts.fovDeg != null && Number.isFinite(Number(opts.fovDeg))
    ? Number(opts.fovDeg)
    : presetFov != null
      ? presetFov
      : Math.max(54, railCfg?.fov ?? 54);
  const baseFov = isOutdoor && cameraType === "wide-establish" ? Math.max(60, rawBaseFov) : rawBaseFov;
  const aspect = Number(opts.aspect ?? DEFAULT_ASPECT);

  const shotSlowPush = opts.shot?.slowPush ?? opts.slowPush;
  const enableSlowPush =
    CONTINUOUS_PUSH_CAMERAS.has(cameraType) &&
    !opts.noSlowPush &&
    shotSlowPush !== false;
  const localFrame = Math.max(0, p * shotDuration * 30);
  const pushRate = opts.punchPush ? 0.0045 : 0.0015;
  const pushFactor = enableSlowPush ? 1 + Math.min(0.18, localFrame * pushRate) : 1;
  const minFovClamp = Math.min(presetFov ?? 42, baseFov);
  const effectiveFov = enableSlowPush
    ? Math.max(minFovClamp, Math.min(baseFov, baseFov / (1 + (pushFactor - 1) * 0.55)))
    : baseFov;

  const minDist = computeMinSafeDistance(bounds, {
    fovDeg: effectiveFov,
    aspect,
    cameraType,
    indoor: isIndoor,
    outdoor: isOutdoor,
  });
  const [cx, cy, cz] = bounds.centroid;
  const aimY = Math.max(0.84, cy - 0.02);
  const kick = evaluateImpactKick(cameraType, p, t, opts);
  const whipCfg = resolveWhipPanConfig(cameraType, opts);
  const basePos = railCfg?.basePos || [0, 1.6, 7.2];
  const maxIndoorZ =
    cameraType === "explainer-hero"
      ? basePos[2] + Math.max(4.5, (railCfg?.widePullback ?? 3.5) + 1.5)
      : basePos[2] + 1.15;
  const stagingName = opts.shot?.staging;
  const emphasisRoll =
    stagingName === "argue" ? 0.045 * Math.sin(p * Math.PI)
    : stagingName === "confront" ? -0.045 * Math.sin(p * Math.PI)
    : 0;

  const rawRollDeg = opts.rollDeg !== undefined ? opts.rollDeg : opts.shot?.rollDeg;
  const shotRollRad = rawRollDeg != null ? clampRollDeg(rawRollDeg) * DEG_TO_RAD : 0;

  const finalize = (clamped, presetRoll = 0) => {
    const whipped = applyWhipPan(clamped, whipCfg, p, shotDuration);
    const kicked = applyImpactKick(whipped, kick);
    const rollBase = (kicked.roll ?? 0) + presetRoll + shotRollRad;
    kicked.roll = emphasisRoll !== 0 && !kick?.active ? rollBase + emphasisRoll : rollBase;
    if (isIndoor) {
      kicked.position = [
        kicked.position[0],
        Math.min(kicked.position[1], 2.85),
        Math.min(kicked.position[2], cz + maxIndoorZ),
      ];
    }
    return { ...kicked, fov: effectiveFov };
  };

  if (cameraType === "ots-foreground-left" || cameraType === "ots-foreground-right") {
    const side = cameraType === "ots-foreground-left" ? -1 : 1;
    const fgZ = Number.isFinite(bounds.maxZ) ? bounds.maxZ : cz + 0.8;
    const otsZ = Math.max(fgZ + 3.05, cz + minDist * 0.85);
    const raw = {
      position: [cx + side * 0.78, cy + 0.16, otsZ],
      target: [cx - side * 0.08, aimY + 0.08, cz - 0.25],
    };
    return finalize(raw);
  }

  if (cameraType === "extreme-close-up") {
    const head = resolvePrimaryHeadMetrics(bounds);
    const ecu = solveExtremeCloseUpCamera(head, effectiveFov, aspect, 3);
    const initial = { position: [...ecu.position], target: [...ecu.target], fov: effectiveFov };
    const finalized = finalize({ position: [...ecu.position], target: [...ecu.target] });
    return {
      ...finalized,
      cameraTrace: {
        preset: "extreme-close-up",
        headSource: ecu.source,
        iterations: ecu.iterations,
        predictedFaceRatio: ecu.predictedFaceRatio,
        eyesOffsetX: ecu.eyesOffsetX,
        eyesInFrame: ecu.eyesInFrame,
        initial,
        finalized: { position: [...finalized.position], target: [...finalized.target], fov: finalized.fov },
      },
    };
  }

  if (cameraType === "dutch-left" || cameraType === "dutch-right") {
    const dutchSign = cameraType === "dutch-left" ? -1 : 1;
    const dutchZ = Math.max(minDist * 0.92, 4.6 - ease * 0.25);
    const raw = {
      position: [cx + dutchSign * 0.55, Math.max(1.22, cy + 0.18), cz + dutchZ],
      target: [cx, aimY, cz],
    };
    return finalize(raw, dutchSign * 7.0 * DEG_TO_RAD);
  }

  if (cameraType === "low-angle-hero") {
    const heroZ = Math.max(minDist * 0.85, 3.85 - ease * 0.22);
    const raw = {
      position: [cx + (ease - 0.5) * 0.22, 0.52, cz + heroZ],
      target: [cx, cy + 0.52, cz],
    };
    return finalize(raw);
  }

  if (cameraType === "high-angle-dread") {
    const dreadZ = Math.max(minDist * 0.92, 4.9 - ease * 0.25);
    const raw = {
      position: [cx + (ease - 0.5) * 0.24, cy + 2.15, cz + dreadZ],
      target: [cx, cy - 0.1, cz],
    };
    return finalize(raw);
  }

  if (cameraType === "insert" && Array.isArray(opts.insertPoint)) {
    const [ix, iy, iz] = opts.insertPoint;
    const hasFocusSize = Number(opts.insertHalfWidth) > 0 && Number(opts.insertHalfHeight) > 0;
    const tangent = Math.tan((effectiveFov * Math.PI) / 360);
    const insertDist = hasFocusSize
      ? Math.max(0.6, Number(opts.insertHalfWidth) / (tangent * aspect * 0.72), Number(opts.insertHalfHeight) / (tangent * 0.72)) + Math.max(0, Number(opts.insertHalfDepth) || 0)
      : Math.max(2.75, Math.min(3.35, 3.25 - ease * 0.40));
    const raw = {
      position: hasFocusSize ? [ix, iy, iz + insertDist] : [ix + 0.35 * (1 - ease), Math.max(0.55, iy + 0.45), iz + insertDist],
      target: hasFocusSize ? [ix, iy, iz] : [ix, Math.max(0.25, iy), iz],
    };
    return finalize(raw);
  }

  if (MACRO_CAMERA_SET.has(cameraType)) {
    const macro = evaluateMacroCamera(cameraType, railCfg, p, t, opts);
    if (cameraType === "cutaway-interior" && bounds && Number(bounds.count) > 0) {
      const heroFov = Math.max(baseFov, Number(macro.fov ?? 44));
      const heroMinDist = computeMinSafeDistance(bounds, {
        fovDeg: heroFov,
        aspect,
        cameraType: "cutaway-interior",
      });
      const rightRailBiasX = Number(bounds?.spanX ?? 0) > 2.2
        ? Math.min(0.34, (Number(bounds.spanX) - 2.2) * 0.14)
        : 0;
      const clamped = clampCameraToSubjectBounds(
        {
          position: [
            macro.pos[0] + cx + rightRailBiasX,
            Math.max(macro.pos[1], cy + 0.22),
            cz + Math.max(macro.pos[2], heroMinDist),
          ],
          target: [cx + rightRailBiasX, macro.target[1], cz + (macro.target[2] ?? 0)],
        },
        bounds,
        {
          fovDeg: heroFov,
          aspect,
          cameraType: "cutaway-interior",
        }
      );
      const whipped = applyWhipPan(clamped, whipCfg, p, shotDuration);
      const kicked = applyImpactKick(whipped, kick);
      return { ...kicked, fov: heroFov };
    }
    const rawMacro = {
      position: [...macro.pos],
      target: [...macro.target],
      roll: 0,
    };
    const whipped = applyWhipPan(rawMacro, whipCfg, p, shotDuration);
    const kicked = applyImpactKick(whipped, kick);
    return { ...kicked, fov: Number(macro.fov ?? baseFov) };
  }

  if (cameraType === "explainer-hero") {
    const angleSign = stagingName === "argue" || stagingName === "hand_over" ? -1 : 1;
    const angleOffset = angleSign * (0.65 + (ease - 0.5) * 0.16);
    const rightRailBiasX = Number(bounds?.spanX ?? 0) > 2.2
      ? Math.min(0.34, (Number(bounds.spanX) - 2.2) * 0.14)
      : 0;
    const heroTargetX = cx + rightRailBiasX;
    const heroZ = isIndoor
      ? Math.min(Math.max(minDist, 3.65 - ease * 0.22), maxIndoorZ)
      : Math.max(minDist, 3.65 - ease * 0.25);
    const heroY = Math.max(1.32, Math.min(1.58, cy + 0.24));
    const heroTargetY = Math.max(1.02, Math.min(1.10, cy - 0.12));
    const raw = applyContinuousSlowPush(
      {
        position: [heroTargetX + angleOffset, heroY, cz + heroZ],
        target: [heroTargetX, heroTargetY, cz],
      },
      bounds,
      pushFactor,
      minDist,
      enableSlowPush
    );
    return finalize(
      clampCameraToSubjectBounds(raw, bounds, {
        fovDeg: effectiveFov,
        aspect,
        cameraType,
        indoor: isIndoor,
        outdoor: isOutdoor,
        maxZDist: isIndoor ? maxIndoorZ : undefined,
      })
    );
  }

  if (cameraType === "aerial-swoop") {
    const angle = -0.42 + ease * 0.84;
    const radius = Math.max(minDist * 1.12, (isOutdoor ? 11.4 : 9.4) - ease * (isOutdoor ? 1.45 : 1.35));
    const height = Math.max(cy + (isOutdoor ? 2.8 : 2.4), (isOutdoor ? 4.35 : 3.85) - ease * 0.85);
    const sway = Math.sin(t * 0.45) * 0.1;
    const raw = {
      position: [
        cx + Math.sin(angle) * radius + sway,
        height,
        cz + Math.cos(angle) * radius,
      ],
      target: [cx, aimY, cz],
    };
    return finalize(clampCameraToSubjectBounds(raw, bounds, { fovDeg: effectiveFov, aspect, cameraType, indoor: isIndoor, outdoor: isOutdoor, maxZDist: isIndoor ? maxIndoorZ : undefined }));
  }

  if (cameraType === "helicopter-flyover") {
    const sweepX = -3.4 + ease * 6.8;
    const zDist = Math.max(minDist * 1.12, 10.2 - ease * 1.45);
    const height = Math.max(cy + 2.6, 4.35 - ease * 0.75) + Math.sin(t * 2.2) * 0.06;
    const raw = {
      position: [cx + sweepX, height, cz + zDist],
      target: [cx, aimY, cz],
    };
    return finalize(clampCameraToSubjectBounds(raw, bounds, { fovDeg: effectiveFov, aspect, cameraType, indoor: isIndoor, outdoor: isOutdoor, maxZDist: isIndoor ? maxIndoorZ : undefined }));
  }

  if (cameraType === "wide-establish") {
    const hasWalkIn = Boolean(opts.hasWalkIn ?? bounds?.hasWalkIn);
    const hasLeftEntrance = Boolean(opts.hasLeftEntrance ?? bounds?.hasLeftEntrance);
    const outdoorWideZ = Math.min(
      16.8,
      Math.max(13.8, basePos[2] + Number(railCfg?.widePullback ?? 5.6))
    );
    let zDist = isIndoor
      ? Math.min(Math.max(minDist * 1.02, basePos[2]), maxIndoorZ)
      : isOutdoor
        ? Math.max(minDist * 1.04, outdoorWideZ - ease * 0.45)
        : Math.max(minDist * 1.02, 7.2 - ease * 0.55);
    let targetX = cx;
    const obliqueRaw =
      stagingName === "argue" ? -0.95
      : stagingName === "dialogue" ? 0.85
      : stagingName === "hand_over" ? -0.75
      : stagingName === "confront" ? 0.90
      : stagingName === "sit_talk" ? 0.70
      : 0;
    const obliqueX = isIndoor ? Math.max(-0.9, Math.min(0.9, obliqueRaw)) : obliqueRaw;
    let camX = cx + obliqueX + (ease - 0.5) * 0.65;
    if (isIndoor && hasWalkIn && hasLeftEntrance) {
      const wu = Math.max(0, Math.min(1, Number(bounds?.walkInProgress ?? p)));
      const wSmooth = 1 - smootherstep(wu);
      const focusX = Number(bounds?.walkInFocusX ?? Math.min(cx, -3.6));
      targetX = cx + (focusX - cx) * 0.75 * wSmooth;
      camX = targetX + 0.55 * wSmooth + (ease - 0.5) * (0.65 - 0.3 * wSmooth);
      zDist = Math.min(maxIndoorZ, Math.max(zDist, basePos[2] + 1.2 * wSmooth));
    }
    const wideY = isOutdoor ? Math.max(cy + 0.55, 1.85) : Math.max(cy + 1.15, 2.35);
    const wideTargetY = isOutdoor ? Math.max(aimY + 0.35, cy + 0.28, 1.42) : aimY;
    const raw = applyContinuousSlowPush(
      {
        position: [camX, wideY, cz + zDist],
        target: [targetX, wideTargetY, cz],
      },
      bounds,
      pushFactor,
      minDist,
      enableSlowPush
    );
    return finalize(
      clampCameraToSubjectBounds(raw, bounds, {
        fovDeg: effectiveFov,
        aspect,
        cameraType,
        indoor: isIndoor,
        outdoor: isOutdoor,
        maxZDist: isIndoor ? maxIndoorZ : undefined,
        preserveTargetX: isIndoor && hasWalkIn && hasLeftEntrance,
      })
    );
  }

  if (cameraType === "jolt") {
    const baseStatic = typeof baseEvaluator === "function"
      ? baseEvaluator("static", railCfg, p, t, opts.railOpts || {})
      : { position: railCfg?.basePos || [cx, cy + 1.4, cz + minDist], target: [cx, aimY, cz] };
    const raw = {
      position: [
        baseStatic.position[0],
        baseStatic.position[1],
        baseStatic.position[2] - ease * 0.4,
      ],
      target: baseStatic.target,
    };
    return finalize(clampCameraToSubjectBounds(raw, bounds, { fovDeg: effectiveFov, aspect, cameraType, indoor: isIndoor, outdoor: isOutdoor, maxZDist: isIndoor ? maxIndoorZ : undefined }));
  }

  const evalType = cameraType === "whip-pan" ? "static" : cameraType;
  let baseRaw = typeof baseEvaluator === "function"
    ? baseEvaluator(evalType, railCfg, p, t, opts.railOpts || {})
    : { position: railCfg?.basePos || [cx, cy + 1.4, cz + minDist], target: [cx, aimY, cz] };
  const isCloseOrOts =
    evalType === "close-up" ||
    evalType === "close-left" ||
    evalType === "close-right" ||
    evalType === "over-shoulder-left" ||
    evalType === "over-shoulder-right";
  if (isOutdoor && !isCloseOrOts && bounds?.count > 0) {
    const refTargetX = Number(baseRaw.target?.[0] ?? cx);
    const latShift = cx - refTargetX;
    baseRaw = {
      ...baseRaw,
      position: [baseRaw.position[0] + latShift, baseRaw.position[1], baseRaw.position[2]],
      target: [cx, baseRaw.target?.[1] ?? aimY, baseRaw.target?.[2] ?? cz],
    };
  } else if (isOutdoor && (evalType === "close-up" || evalType === "close-left" || evalType === "close-right")) {
    const closeZ = Math.max(minDist * 0.78, 3.15 - ease * 0.22);
    const closeY = Math.max(1.26, Math.min(1.56, cy + 0.30));
    baseRaw = {
      ...baseRaw,
      position: [baseRaw.position[0], Math.min(baseRaw.position[1], closeY), cz + closeZ],
      target: [baseRaw.target?.[0] ?? cx, Math.max(aimY + 0.14, cy + 0.22), baseRaw.target?.[2] ?? cz],
    };
  }
  const raw = applyContinuousSlowPush(baseRaw, bounds, pushFactor, minDist, enableSlowPush);

  return finalize(clampCameraToSubjectBounds(raw, bounds, { fovDeg: effectiveFov, aspect, cameraType, indoor: isIndoor, outdoor: isOutdoor, maxZDist: isIndoor ? maxIndoorZ : undefined }));
}

function lerpCamState(a, b, k) {
  return {
    position: [
      a.position[0] + (b.position[0] - a.position[0]) * k,
      a.position[1] + (b.position[1] - a.position[1]) * k,
      a.position[2] + (b.position[2] - a.position[2]) * k,
    ],
    target: [
      a.target[0] + (b.target[0] - a.target[0]) * k,
      a.target[1] + (b.target[1] - a.target[1]) * k,
      a.target[2] + (b.target[2] - a.target[2]) * k,
    ],
    fov: (a.fov ?? 54) + ((b.fov ?? 54) - (a.fov ?? 54)) * k,
    roll: (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * k,
  };
}

/**
 * Evaluate multi-beat camera cuts/glides (`shot.cameraBeats[]`) within a single shot,
 * falling back to `evaluate2d3dCamera` when `cameraBeats` is empty/absent.
 */
export function evaluateCameraBeats(shot, railCfg, progress, t, bounds, baseEvaluator, opts = {}) {
  const baseOpts = opts.shot ? opts : { ...opts, shot };
  const beatsRaw = Array.isArray(shot?.cameraBeats) ? shot.cameraBeats : [];
  if (beatsRaw.length === 0) {
    return evaluate2d3dCamera(shot?.camera || "wide-establish", railCfg, progress, t, bounds, baseEvaluator, baseOpts);
  }
  const beats = [...beatsRaw].sort((a, b) => Number(a.at ?? 0) - Number(b.at ?? 0));
  const p = Math.max(0, Math.min(1, Number(progress ?? 0)));
  let idx = 0;
  for (let i = 0; i < beats.length; i++) {
    if (p >= Number(beats[i].at ?? 0)) idx = i;
  }

  const makeBeatOpts = (beat) => {
    const next = { ...baseOpts };
    if (beat?.fov != null && Number.isFinite(Number(beat.fov))) {
      next.fovDeg = Number(beat.fov);
    }
    if (beat?.rollDeg !== undefined) {
      next.rollDeg = beat.rollDeg;
    }
    return next;
  };

  const curBeat = beats[idx];
  const curState = evaluate2d3dCamera(
    curBeat.camera || shot?.camera || "wide-establish",
    railCfg,
    p,
    t,
    bounds,
    baseEvaluator,
    makeBeatOpts(curBeat)
  );
  let out = curState;

  if (idx > 0 && !curBeat.cut) {
    const dur = Math.max(1e-4, Number(curBeat.dur ?? 0.16));
    const u = (p - Number(curBeat.at ?? 0)) / dur;
    if (u >= 0 && u < 1) {
      const prevBeat = beats[idx - 1];
      const prevState = evaluate2d3dCamera(
        prevBeat.camera || shot?.camera || "wide-establish",
        railCfg,
        p,
        t,
        bounds,
        baseEvaluator,
        makeBeatOpts(prevBeat)
      );
      out = lerpCamState(prevState, curState, smootherstep(u));
    }
  }

  if (opts.indoor) {
    const basePos = railCfg?.basePos || [0, 1.6, 7.2];
    const hasHeroBeat = shot?.camera === "explainer-hero" || beats.some((b) => b?.camera === "explainer-hero");
    const maxIndoorZ =
      hasHeroBeat
        ? basePos[2] + Math.max(4.5, (railCfg?.widePullback ?? 3.5) + 1.5)
        : basePos[2] + 1.15;
    out = {
      ...out,
      position: [
        out.position[0],
        Math.min(out.position[1], 2.85),
        Math.min(out.position[2], bounds.centroid[2] + maxIndoorZ),
      ],
    };
  }
  return out;
}
