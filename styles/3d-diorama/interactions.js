/**
 * Pure Deterministic 3D Locomotion, Continuity & Interaction Solver (v2).
 *
 * Guarantees:
 * - P0 Intra-shot continuity: smooth stand <-> walk <-> sit <-> stand_up transitions,
 *   persistent post-action state (actors stay at destination / seated / holding), smooth turning.
 * - P1 Cross-shot continuity: `continuity: "continue"` inherits exact end-of-shot actor
 *   transforms, sit states, item ownership/positions, and door angles from previous shot.
 * - P2 Strict preconditions: reach distance, item ownership, free receiver hand, seat slot
 *   exclusivity — never teleports or silently transfers on invalid preconditions.
 * - P3 Multi-segment waypoint walking (`waypoints: [[x, z], ...]`) with arc-length speed
 *   and smooth corner turning.
 * - P4 Real state-changing actions: `put_down`, `stand_up`, `turn_to`.
 */

import {
  getStageNavMap,
  findObstacleFreePath,
  clampToWalkable,
  snapPolylineToLaneSpline,
} from "../../core/spatial/navmap.mjs";
import { expandShotStaging } from "../../core/spatial/staging.mjs";

export const FURNITURE_SEAT_ANCHORS = Object.freeze({
  chair: { y: 0.5, z: 0.04, slots: { left: 0, center: 0, right: 0 } },
  sofa: { y: 0.49, z: 0.14, slots: { left: -0.44, center: 0, right: 0.44 } },
  bench: { y: 0.5, z: 0.08, slots: { left: -0.42, center: 0, right: 0.42 } },
  bed: { y: 0.51, z: 0.22, slots: { left: -0.32, center: 0, right: 0.32 } },
  hospital_bed: { y: 0.75, z: 0.22, slots: { left: 0, center: 0, right: 0 } },
});

export const VEHICLE_SEAT_ANCHORS = Object.freeze({
  dek_waen_moto: { y: 0.74, z: -0.14, wheelRadius: 0.28, kind: "moto", slots: { left: 0, center: 0, right: 0 } },
  civic_car: { y: 0.32, z: -0.02, wheelRadius: 0.32, kind: "car", slots: { left: 0.3, center: -0.28, right: -0.28 } },
  racing_pickup: { y: 0.48, z: 0.16, wheelRadius: 0.36, kind: "car", slots: { left: 0.32, center: -0.3, right: -0.3 } },
  car: { y: 0.36, z: -0.02, wheelRadius: 0.32, kind: "car", slots: { left: 0.3, center: -0.28, right: -0.28 } },
});

export const IK_STATIONARY_ACTIONS = Object.freeze(["point_at", "grab_hold", "crank_target"]);

function resolveMechanismTargetPos(mechanisms, rawTarget) {
  if (!Array.isArray(mechanisms) || typeof rawTarget !== "string") return null;
  const trimmed = rawTarget.trim();
  if (!trimmed) return null;
  const dot = trimmed.indexOf(".");
  const mechId = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const mech = mechanisms.find((m) => m && m.id === mechId);
  if (!mech || !Array.isArray(mech.pos)) return null;
  return [Number(mech.pos[0] ?? 0), Number(mech.pos[2] ?? 0)];
}

export const VEHICLE_PROP_TYPES = new Set(Object.keys(VEHICLE_SEAT_ANCHORS));

export const PROP_SURFACE_HEIGHTS = Object.freeze({
  desk: 0.795,
  table: 0.775,
  counter: 0.985,
  school_desk: 0.775,
  crate: 0.9,
  cabinet: 1.5,
  pedestal_object: 0.85,
});

export const DOOR_PROP_TYPES = new Set(["interactive_door", "doorframe"]);

export const REACH_LIMITS = Object.freeze({
  pick_up: 1.4,
  hand_over: 1.6,
  put_down: 1.5,
  open_door: 1.6,
  sit_talk: 1.55,
});

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

export function getActorHoldHand(actor, x) {
  return actor?.holdHand || (actor?.hold && x > 0.55 ? "left" : "right");
}

function smoothstep(v) {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
}

/** Smooth 0 -> 1 -> 0 envelope peaking at `transferProgress` inside an interaction step. */
export function computeTransferReachWeight(actionProgress, transferProgress = 0.5) {
  const u = clamp01(actionProgress);
  const tu = clamp01(transferProgress);
  if (u <= tu) {
    return smoothstep(u / Math.max(0.02, tu));
  }
  return smoothstep((1 - u) / Math.max(0.02, 1 - tu));
}

function resolvePutDownTargetPos(step, actorAtEv, propPlacements) {
  if (step.onProp && propPlacements.has(step.onProp)) {
    const pl = propPlacements.get(step.onProp);
    const surf = getPropSurfacePoint(pl, pl.rendererType);
    return [surf.x, surf.y, surf.z];
  }
  if (step.placePos) {
    return [Number(step.placePos[0]), Number(step.placePos[1] ?? 0), Number(step.placePos[2])];
  }
  const ax = actorAtEv ? actorAtEv.x : 0;
  const az = actorAtEv ? actorAtEv.z : 0;
  const yaw = actorAtEv ? actorAtEv.rotationY : 0;
  return [+(ax + Math.sin(yaw) * 0.35).toFixed(4), 0, +(az + Math.cos(yaw) * 0.35).toFixed(4)];
}

/** Normalized action progress where a thrown object strikes its target. */
export const THROW_IMPACT_U = 0.82;
/** Normalized action progress where a cast_spell beam reaches its target. */
export const CAST_IMPACT_U = 0.55;
/** Approximate forward reach (actor origin -> sword tip) of an extended thai_sword thrust, in body-height units. */
export const SWORD_CLASH_REACH = 0.43;

/**
 * Lunge/contact weight for `sword_clash`: 0 during wind-up, ramps to 1 while both duelists
 * drive forward into the bind (0.30..0.72), then eases back during recovery.
 */
export function getSwordLungeWeight(u) {
  const v = Number(u) || 0;
  return smoothstep((v - 0.26) / 0.08) * (1 - smoothstep((v - 0.72) / 0.14));
}

/** Deterministic hit-reaction envelope (0..1) for a target struck at normalized action progress `u`. */
export function getHitReactAmount(action, u) {
  const v = Number(u) || 0;
  if (action === "throw_at" && v >= THROW_IMPACT_U) {
    const k = clamp01((v - THROW_IMPACT_U) / (1 - THROW_IMPACT_U));
    return Math.sin(Math.min(1, k * 4) * Math.PI * 0.5) * (1 - 0.6 * smoothstep(k));
  }
  if (action === "cast_spell" && v >= CAST_IMPACT_U) {
    const k = clamp01((v - CAST_IMPACT_U) / 0.12);
    return 0.75 * Math.sin(k * Math.PI * 0.5) * (1 - smoothstep((v - 0.88) / 0.12));
  }
  if (action === "staff_strike" && v >= 0.42 && v <= 0.78) {
    const k = clamp01((v - 0.42) / 0.12);
    return 0.85 * Math.sin(k * Math.PI * 0.5) * (1 - smoothstep((v - 0.64) / 0.14));
  }
  if (action === "shove" && v >= 0.32 && v <= 0.68) {
    const k = clamp01((v - 0.32) / 0.12);
    return 0.65 * Math.sin(k * Math.PI * 0.5) * (1 - smoothstep((v - 0.54) / 0.14));
  }
  return 0;
}

const PUSH_IMPACT_SPECS = Object.freeze({
  knockback: { dist: 0.85, slideDiv: 0.62, peakY: 0 },
  fall_down: { dist: 0.42, slideDiv: 0.62, peakY: 0 },
  pushed: { dist: 0.45, slideDiv: 0.72, peakY: 0 },
  hit_launch: { dist: 1.2, slideDiv: 1.0, peakY: 0.85 },
});

function findShoverId(actorId, actorBasePlacements) {
  let fallbackShover = null;
  for (const [peerId, peerBase] of actorBasePlacements.entries()) {
    if (peerId === actorId) continue;
    const peerSteps = normalizeActorSteps(peerBase.actor, peerBase);
    for (const ps of peerSteps) {
      if (ps.type !== "shove") continue;
      if (ps.target === actorId) return peerId;
      if (!ps.target && !fallbackShover) fallbackShover = peerId;
    }
  }
  return fallbackShover;
}

function resolvePushVector(targetId, x, z, rotationY, actorBasePlacements, propPlacements, carryOver = null) {
  let pushX = -Math.sin(rotationY);
  let pushZ = -Math.cos(rotationY);
  let hitFacing = null;
  if (targetId) {
    const actorBase = actorBasePlacements.get(targetId);
    const src = actorBase
      ? resolveActorInit(targetId, actorBase, carryOver)
      : propPlacements.get(targetId);
    if (src) {
      const dx = x - src.x;
      const dz = z - src.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) {
        pushX = dx / d;
        pushZ = dz / d;
        hitFacing = Math.atan2(src.x - x, src.z - z);
      }
    }
  }
  return { pushX, pushZ, hitFacing };
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

export function lerpAngle(a, b, u) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * u;
}

export function getFurnitureSeatPoint(propPlacement, rendererType, slot = "center") {
  const spec = FURNITURE_SEAT_ANCHORS[rendererType];
  if (!spec) return null;
  const s = Number(propPlacement.scale ?? 1);
  const rotY = Number(propPlacement.rotationY ?? 0);
  const localX = (spec.slots[slot] ?? 0) * s;
  const localZ = spec.z * s;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    x: propPlacement.x + localX * cos + localZ * sin,
    y: propPlacement.y + spec.y * s,
    z: propPlacement.z - localX * sin + localZ * cos,
    rotationY: rotY,
    seatHeight: spec.y * s,
  };
}

export function getVehicleSeatPoint(propPlacement, rendererType, slot = "center") {
  const spec = VEHICLE_SEAT_ANCHORS[rendererType];
  if (!spec) return null;
  const s = Number(propPlacement.scale ?? 1);
  const rotY = Number(propPlacement.rotationY ?? 0);
  const localX = (spec.slots[slot] ?? 0) * s;
  const localZ = spec.z * s;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    x: propPlacement.x + localX * cos + localZ * sin,
    y: propPlacement.y,
    z: propPlacement.z - localX * sin + localZ * cos,
    rotationY: rotY,
    seatHeight: spec.y * s,
    wheelRadius: spec.wheelRadius * s,
    kind: spec.kind,
  };
}

function findMatchingVehicleProp(propPlacements, actionType) {
  const wantMoto = actionType === "ride_moto";
  for (const [id, pl] of propPlacements.entries()) {
    if (wantMoto && pl.rendererType === "dek_waen_moto") return id;
    if (!wantMoto && (pl.rendererType === "civic_car" || pl.rendererType === "racing_pickup" || pl.rendererType === "car")) {
      return id;
    }
  }
  return null;
}

export function getPropSurfacePoint(propPlacement, rendererType) {
  const h = PROP_SURFACE_HEIGHTS[rendererType] ?? 0;
  const s = Number(propPlacement.scale ?? 1);
  return {
    x: propPlacement.x,
    y: propPlacement.y + h * s,
    z: propPlacement.z,
  };
}

/**
 * Evaluate a multi-segment polyline path `[from, ...waypoints, to]` by arc length.
 */
export function evaluatePolylinePath(points, u, initialYaw = 0) {
  if (!points || points.length < 2) {
    const pt = points?.[0] || [0, 0];
    return { x: pt[0], z: pt[1], yaw: initialYaw, totalDist: 0, traveled: 0 };
  }
  const segs = [];
  let totalDist = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-5) continue;
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, len, yaw, cumStart: totalDist, cumEnd: totalDist + len });
    totalDist += len;
  }
  if (!segs.length) {
    return { x: points[0][0], z: points[0][1], yaw: initialYaw, totalDist: 0, traveled: 0 };
  }

  const ease = smoothstep(clamp01(u));
  const traveled = totalDist * ease;
  let segIdx = segs.length - 1;
  for (let i = 0; i < segs.length; i++) {
    if (traveled <= segs[i].cumEnd || i === segs.length - 1) {
      segIdx = i;
      break;
    }
  }
  const seg = segs[segIdx];
  const localU = clamp01((traveled - seg.cumStart) / Math.max(1e-5, seg.len));
  const x = lerp(seg.a[0], seg.b[0], localU);
  const z = lerp(seg.a[1], seg.b[1], localU);

  // Smooth turn into segment direction over first 25% of segment (avoids instant rotation snap)
  const prevYaw = segIdx === 0 ? initialYaw : segs[segIdx - 1].yaw;
  const turnU = clamp01(localU / 0.25);
  const yaw = lerpAngle(prevYaw, seg.yaw, smoothstep(turnU));
  return { x, z, yaw, totalDist, traveled, endYaw: segs[segs.length - 1].yaw };
}

export function normalizeActorSteps(actor, basePlacement) {
  const steps = [];
  if (Array.isArray(actor.sequence) && actor.sequence.length > 0) {
    for (const st of actor.sequence) {
      const start = Number(st.start ?? 0);
      const end = Number(st.end ?? 1);
      steps.push({
        type: st.action || st.type || "idle",
        start,
        end: Math.max(start + 0.001, end),
        from: st.from || null,
        to: st.to || null,
        waypoints: Array.isArray(st.waypoints) ? st.waypoints : null,
        object: st.object || null,
        target: st.target || null,
        onProp: st.onProp || null,
        placePos: Array.isArray(st.placePos) ? st.placePos : null,
        seatOn: st.seatOn || (st.action === "sit_talk" ? st.target : null) || null,
        seatSlot: st.seatSlot || "center",
        transferAt: st.transferAt !== undefined ? Number(st.transferAt) : (start + end) * 0.5,
        pose: st.pose || null,
        faceEnd: st.faceEnd,
        angle: st.angle,
      });
    }
    return steps.sort((a, b) => a.start - b.start);
  }

  if (actor.action) {
    const start = Number(actor.actionStart ?? 0);
    const end = Number(actor.actionEnd ?? (actor.action === "walk_in" ? 0.45 : 1));
    let from = actor.from || null;
    let to = actor.to || null;
    if (actor.action === "walk_in" && !from) {
      const dir = actor.enterFrom === "right" ? 1 : -1;
      from = [basePlacement.x + dir * 2.2, basePlacement.z];
      to = Array.isArray(actor.to) ? actor.to : [basePlacement.x, basePlacement.z];
    }
    steps.push({
      type: actor.action,
      start,
      end: Math.max(start + 0.001, end),
      from,
      to,
      waypoints: Array.isArray(actor.waypoints) ? actor.waypoints : null,
      object: actor.object || null,
      target: actor.target || null,
      onProp: actor.onProp || null,
      placePos: Array.isArray(actor.placePos) ? actor.placePos : null,
      seatOn: actor.seatOn || (actor.action === "sit_talk" ? actor.target : null) || null,
      seatSlot: actor.seatSlot || "center",
      transferAt: actor.transferAt !== undefined ? Number(actor.transferAt) : (start + end) * 0.5,
      pose: actor.pose || null,
      faceEnd: actor.faceEnd,
      angle: actor.angle,
    });
  }
  return steps;
}

/**
 * Resolve effective starting state for an actor, applying cross-shot carryOver when present.
 */
function resolveActorInit(actorId, base, carryOver) {
  const prev = carryOver?.actors?.get(actorId) || null;
  const actor = base.actor;
  const hasExplicitPos = actor.x !== undefined || actor.z !== undefined || actor.at !== undefined;
  return {
    x: prev && !hasExplicitPos ? prev.x : base.x,
    y: prev && actor.y === undefined ? prev.y : base.y,
    z: prev && !hasExplicitPos ? prev.z : base.z,
    rotationY: prev && actor.rotationY === undefined && actor.facing === undefined ? prev.rotationY : base.rotationY,
    sitBlend: prev ? prev.sitBlend : 0,
    seatHeight: prev ? prev.seatHeight : null,
    seatedOn: prev ? prev.seatedOn : null,
    seatSlot: prev ? prev.seatSlot : "center",
    pose: actor.pose || prev?.pose || "idle",
  };
}

/**
 * Resolve effective shot inputs (`props`, `actors`, `carryOver`) across 2, 3, or N continuous shots.
 * Shared identically by `engine.js`, `validate.mjs`, and `composition.mjs` so multi-cut continuity
 * never drops props, doors, actors, or items when intermediate shots omit `props`/`actors`.
 */
export function resolveShotInputs(shot, prevResolved = null, opts = {}) {
  const useCarry = Boolean(
    shot?.continuity === "continue" &&
    prevResolved &&
    prevResolved.scene === shot?.scene
  );
  const props = Array.isArray(shot?.props)
    ? shot.props
    : useCarry && Array.isArray(prevResolved.props)
      ? prevResolved.props
      : [];
  const rawActors = Array.isArray(shot?.actors)
    ? shot.actors
    : useCarry && Array.isArray(prevResolved.actors)
      ? prevResolved.actors.map((a) => ({
          id: a.id,
          cast: a.cast,
          outfit: a.outfit,
          hair: a.hair,
          accessories: a.accessories,
          talking: a.talking,
        }))
      : [];
  const carryOver = useCarry ? prevResolved.snapshot : null;
  if (useCarry && !Array.isArray(shot?.actors)) {
    return { useCarry, props, actors: rawActors, items: Array.isArray(shot?.items) ? shot.items : [], camera: shot?.camera, carryOver };
  }
  const staged = expandShotStaging(
    { ...shot, props, actors: rawActors },
    { style: opts.style, stageName: opts.stageName || shot?.scene, autoFace: opts.autoFace }
  );
  return {
    useCarry,
    props: staged.props,
    actors: staged.actors,
    items: staged.items,
    camera: staged.camera || shot?.camera,
    cameraBeats: staged.cameraBeats,
    carryOver,
  };
}

/**
 * Pure evaluation of a single actor's locomotion, facing, sit/stand blend, and door triggers at `evalP`.
 */
function evaluateActorAt(actorId, base, steps, shot, propPlacements, actorBasePlacements, carryOver, evalP, doorAngles = null, preconditionErrors = null, propStates = null) {
  const actor = base.actor;
  const init = resolveActorInit(actorId, base, carryOver);

  let x = init.x;
  let y = init.y;
  let z = init.z;
  let rotationY = init.rotationY;
  let sitBlend = init.sitBlend;
  let seatHeight = init.seatHeight;
  let seatedOn = init.seatedOn;
  let seatSlot = init.seatSlot;
  let strideDist = 0;
  let isWalking = false;
  let activeAction = null;
  let actionProgress = 0;
  let actionTransferProgress = 0.5;
  let activePose = actor.pose || shot?.pose || init.pose || "idle";
  let activeTarget = null;
  let activeObject = null;
  let activeTargetPos = null;
  let ridingVehicle = null;

  // If first step is walk/walk_in with explicit `from` or approach_walk/approach_run and no carryOver position, start at `from` (or deep background z = -3.4)
  const firstWalk = steps.find(
    (s) =>
      ((s.type === "walk" || s.type === "run" || s.type === "walk_in" || s.type === "zombie_walk" || s.type === "sneak") && s.from) ||
      s.type === "approach_walk" ||
      s.type === "approach_run"
  );
  if (firstWalk && evalP < firstWalk.start && !carryOver?.actors?.has(actorId)) {
    const startPt = firstWalk.from || [base.x, -3.4];
    x = startPt[0];
    z = startPt[1];
  }

  for (const st of steps) {
    // Distant approach locomotion: approach_walk / approach_run
    if (st.type === "approach_walk" || st.type === "approach_run") {
      const startPt = st.from || [base.x, -3.4];
      const endPt = st.to || [base.x, base.z];
      const polyline = [startPt, ...(st.waypoints || []), endPt];

      if (evalP >= st.start && evalP <= st.end) {
        const u = clamp01((evalP - st.start) / (st.end - st.start));
        const res = evaluatePolylinePath(polyline, u, rotationY);
        x = res.x;
        z = res.z;
        rotationY = res.yaw;
        strideDist += res.traveled;
        isWalking = res.totalDist > 0.02 && u < 0.98;
        if (sitBlend > 0) sitBlend = Math.max(0, sitBlend * (1 - clamp01(u / 0.2)));
        if (sitBlend === 0) {
          seatedOn = null;
          seatHeight = null;
        }
        activeAction = st.type;
        actionProgress = u;
        if (isWalking && st.type === "run") {
          activePose = "running";
        }
        if (isWalking) {
          activePose = st.type === "approach_run" ? "running" : "walking";
        }
      } else if (evalP > st.end) {
        const res = evaluatePolylinePath(polyline, 1, rotationY);
        x = res.x;
        z = res.z;
        strideDist += res.totalDist;
        sitBlend = 0;
        seatedOn = null;
        seatHeight = null;
        const turnU = clamp01((evalP - st.end) / 0.08);
        const targetRot = typeof st.faceEnd === "number" ? st.faceEnd : res.endYaw;
        rotationY = lerpAngle(res.endYaw, targetRot, smoothstep(turnU));
      }
      continue;
    }

    // Locomotion: walk / run / walk_in (supports multi-segment waypoints + stage NavMap A* avoidance)
    if (st.type === "walk" || st.type === "run" || st.type === "walk_in") {
      const navMap = getStageNavMap(shot?.scene);
      const startPt = st.from || [x, z];
      let endPt = st.to || [base.x, base.z];
      if (!st.to && st.seatOn && propPlacements.has(st.seatOn)) {
        const pl = propPlacements.get(st.seatOn);
        const seat = getFurnitureSeatPoint(pl, pl.rendererType, st.seatSlot);
        if (seat) endPt = [seat.x, seat.z + 0.3];
      } else if (!st.to && st.target && propPlacements.has(st.target)) {
        const pl = propPlacements.get(st.target);
        endPt = [pl.x, pl.z + 0.55];
      }
      if (navMap && !st.seatOn) {
        endPt = clampToWalkable(endPt[0], endPt[1], navMap);
      }
      let autoWaypoints = st.waypoints || [];
      if ((!st.waypoints || st.waypoints.length === 0) && navMap?.staticObstacles?.length) {
        autoWaypoints = findObstacleFreePath(startPt, endPt, navMap.staticObstacles, { navMap });
      }
      const polyline = [startPt, ...autoWaypoints, endPt];

      if (evalP >= st.start && evalP <= st.end) {
        const u = clamp01((evalP - st.start) / (st.end - st.start));
        const res = evaluatePolylinePath(polyline, u, rotationY);
        x = res.x;
        z = res.z;
        rotationY = res.yaw;
        strideDist += res.traveled;
        isWalking = res.totalDist > 0.02 && u < 0.98;
        // Smoothly stand up if starting walk from seated
        if (sitBlend > 0) sitBlend = Math.max(0, sitBlend * (1 - clamp01(u / 0.2)));
        if (sitBlend === 0) {
          seatedOn = null;
          seatHeight = null;
        }
        activeAction = st.type;
        actionProgress = u;
        if (isWalking && st.type === "run") {
          activePose = "running";
        }
      } else if (evalP > st.end) {
        const res = evaluatePolylinePath(polyline, 1, rotationY);
        x = res.x;
        z = res.z;
        strideDist += res.totalDist;
        sitBlend = 0;
        seatedOn = null;
        seatHeight = null;
        const turnU = clamp01((evalP - st.end) / 0.08);
        const targetRot = typeof st.faceEnd === "number" ? st.faceEnd : res.endYaw;
        rotationY = lerpAngle(res.endYaw, targetRot, smoothstep(turnU));
      }
      continue;
    }

    // Smooth turn_to (P4)
    if (st.type === "turn_to") {
      let targetYaw = typeof st.angle === "number" ? st.angle : rotationY;
      if (st.target) {
        if (propPlacements.has(st.target)) {
          const tp = propPlacements.get(st.target);
          targetYaw = Math.atan2(tp.x - x, tp.z - z);
        } else if (actorBasePlacements.has(st.target)) {
          const ta = actorBasePlacements.get(st.target);
          targetYaw = Math.atan2(ta.x - x, ta.z - z);
        }
      }
      if (evalP >= st.start && evalP <= st.end) {
        const u = clamp01((evalP - st.start) / (st.end - st.start));
        rotationY = lerpAngle(rotationY, targetYaw, smoothstep(u));
        activeAction = "turn_to";
        actionProgress = u;
      } else if (evalP > st.end) {
        rotationY = targetYaw;
      }
      continue;
    }

    // Smooth sit_talk with persistent seated state (P0 + P2)
    if (st.type === "sit_talk") {
      const targetSeatId = st.seatOn;
      if (targetSeatId && propPlacements.has(targetSeatId)) {
        const pl = propPlacements.get(targetSeatId);
        const seat = getFurnitureSeatPoint(pl, pl.rendererType, st.seatSlot);
        if (seat && evalP >= st.start) {
          const distToSeat = Math.hypot(seat.x - x, seat.z - z);
          const alreadyOnSameSeat = seatedOn === targetSeatId && seatSlot === st.seatSlot;
          if (!alreadyOnSameSeat && distToSeat > REACH_LIMITS.sit_talk) {
            if (preconditionErrors) {
              preconditionErrors.push({
                type: "sit-out-of-reach",
                actorId,
                action: "sit_talk",
                target: targetSeatId,
                message: `Actor "${actorId}" action "sit_talk": ${distToSeat.toFixed(2)}u away from seat "${targetSeatId}" (max ${REACH_LIMITS.sit_talk}u). Walk closer before sit_talk.`,
              });
            }
            continue;
          }
          // Smooth transition into seat over first 28% of step (zero warp!)
          const u = clamp01((evalP - st.start) / (st.end - st.start));
          const blend = alreadyOnSameSeat ? 1 : smoothstep(clamp01(u / 0.28));
          x = lerp(x, seat.x, blend);
          z = lerp(z, seat.z, blend);
          y = pl.y;
          rotationY = lerpAngle(rotationY, seat.rotationY, blend);
          sitBlend = Math.max(sitBlend, blend);
          seatHeight = seat.seatHeight;
          seatedOn = targetSeatId;
          seatSlot = st.seatSlot;

          if (evalP <= st.end) {
            activeAction = "sit_talk";
            actionProgress = u;
          }
        }
      }
      continue;
    }

    // Smooth stand_up (P4) — reverses sitBlend 1 -> 0 and steps cleanly forward
    if (st.type === "stand_up") {
      if (evalP >= st.start) {
        const u = clamp01((evalP - st.start) / (st.end - st.start));
        const ease = smoothstep(u);
        const standZ = z + 0.24;
        if (evalP <= st.end) {
          z = lerp(z, standZ, ease);
          sitBlend = 1 - ease;
          activeAction = "stand_up";
          actionProgress = u;
        } else {
          z = standZ;
          sitBlend = 0;
          seatedOn = null;
          seatHeight = null;
        }
      }
      continue;
    }

    // Targeted open_door with reach precondition (P2)
    if (st.type === "open_door") {
      const doorId = st.target;
      if (doorId && doorAngles && doorAngles.has(doorId) && evalP >= st.start) {
        const dp = propPlacements.get(doorId);
        const dist = Math.hypot(dp.x - x, dp.z - z);
        if (dist > REACH_LIMITS.open_door) {
          if (preconditionErrors) {
            preconditionErrors.push({
              type: "door-out-of-reach",
              actorId,
              action: "open_door",
              target: doorId,
              message: `Actor "${actorId}" action "open_door": ${dist.toFixed(2)}u away from door "${doorId}" (max ${REACH_LIMITS.open_door}u).`,
            });
          }
        } else {
          const openU = clamp01((evalP - st.start) / Math.max(0.001, st.end - st.start));
          doorAngles.set(doorId, smoothstep(openU) * 1.35);
        }
      }
      if (evalP >= st.start && evalP <= st.end) {
        activeAction = "open_door";
        actionProgress = clamp01((evalP - st.start) / (st.end - st.start));
        activeTarget = doorId;
        if (doorId && propPlacements.has(doorId)) {
          const dp = propPlacements.get(doorId);
          const targetYaw = Math.atan2(dp.x - x, dp.z - z);
          rotationY = lerpAngle(rotationY, targetYaw, smoothstep(clamp01(actionProgress / 0.25)));
        }
      }
      continue;
    }

    // Stylized stealth / horror locomotion: zombie_walk / sneak (supports optional polyline or in-place action)
    if (st.type === "zombie_walk" || st.type === "sneak") {
      const hasTargetActor = !st.to && !st.seatOn && st.target && actorBasePlacements.has(st.target);
      const hasTargetProp = !st.to && !st.seatOn && st.target && propPlacements.has(st.target);
      const hasMotion = Boolean(st.from || st.to || st.waypoints || st.seatOn || hasTargetProp || hasTargetActor);

      if (hasMotion) {
        const startPt = st.from || [x, z];
        let endPt = st.to || [base.x, base.z];
        if (!st.to && st.seatOn && propPlacements.has(st.seatOn)) {
          const pl = propPlacements.get(st.seatOn);
          const seat = getFurnitureSeatPoint(pl, pl.rendererType, st.seatSlot);
          if (seat) endPt = [seat.x, seat.z + 0.3];
        } else if (hasTargetProp) {
          const pl = propPlacements.get(st.target);
          endPt = [pl.x, pl.z + 0.55];
        } else if (hasTargetActor) {
          const ta = actorBasePlacements.get(st.target);
          const dx = ta.x - startPt[0];
          const dz = ta.z - startPt[1];
          const d = Math.hypot(dx, dz) || 1;
          endPt = [ta.x - (dx / d) * 0.65, ta.z - (dz / d) * 0.65];
        }
        const polyline = [startPt, ...(st.waypoints || []), endPt];

        if (evalP >= st.start && evalP <= st.end) {
          const u = clamp01((evalP - st.start) / (st.end - st.start));
          const res = evaluatePolylinePath(polyline, u, rotationY);
          x = res.x;
          z = res.z;
          rotationY = res.yaw;
          strideDist += res.traveled;
          isWalking = res.totalDist > 0.02 && u < 0.98;
          if (sitBlend > 0) sitBlend = Math.max(0, sitBlend * (1 - clamp01(u / 0.2)));
          if (sitBlend === 0) {
            seatedOn = null;
            seatHeight = null;
          }
          activeAction = st.type;
          actionProgress = u;
          activePose = st.pose || st.type;
          activeTarget = st.target;
        } else if (evalP > st.end) {
          const res = evaluatePolylinePath(polyline, 1, rotationY);
          if (res.totalDist > 0.001) {
            x = res.x;
            z = res.z;
            strideDist += res.totalDist;
            sitBlend = 0;
            seatedOn = null;
            seatHeight = null;
            const turnU = clamp01((evalP - st.end) / 0.08);
            const targetRot = typeof st.faceEnd === "number" ? st.faceEnd : res.endYaw;
            rotationY = lerpAngle(res.endYaw, targetRot, smoothstep(turnU));
          }
        }
      } else if (evalP >= st.start && evalP <= st.end) {
        const u = clamp01((evalP - st.start) / (st.end - st.start));
        if (sitBlend > 0) sitBlend = Math.max(0, sitBlend * (1 - clamp01(u / 0.2)));
        if (sitBlend === 0) {
          seatedOn = null;
          seatHeight = null;
        }
        activeAction = st.type;
        actionProgress = u;
        activePose = st.pose || st.type;
        activeTarget = st.target;
      }
      continue;
    }

    // Paired / carried locomotion actions with optional polyline path: carry_backpack, hold_hands, drag_actor, dragged
    if (st.type === "carry_backpack" || st.type === "hold_hands" || st.type === "drag_actor" || st.type === "dragged") {
      const hasMotion = Boolean(st.from || st.to || (Array.isArray(st.waypoints) && st.waypoints.length > 0));
      const persistPose = st.type === "drag_actor" ? null : st.type;
      if (hasMotion) {
        const startPt = st.from || [x, z];
        const endPt = st.to || [base.x, base.z];
        const polyline = [startPt, ...(st.waypoints || []), endPt];
        if (evalP >= st.start && evalP <= st.end) {
          const u = clamp01((evalP - st.start) / (st.end - st.start));
          const res = evaluatePolylinePath(polyline, u, rotationY);
          x = res.x;
          z = res.z;
          if (res.totalDist > 0.01) rotationY = res.yaw;
          strideDist += res.traveled;
          isWalking = res.totalDist > 0.02 && u < 0.98;
          if (sitBlend > 0) sitBlend = Math.max(0, sitBlend * (1 - clamp01(u / 0.2)));
          if (sitBlend === 0) {
            seatedOn = null;
            seatHeight = null;
          }
          activeAction = st.type;
          actionProgress = u;
          if (st.pose) activePose = st.pose;
          else if (persistPose) activePose = persistPose;
          else if (isWalking) activePose = "walking";
          activeTarget = st.target;
          activeObject = st.object;
        } else if (evalP > st.end) {
          const res = evaluatePolylinePath(polyline, 1, rotationY);
          if (res.totalDist > 0.001) {
            x = res.x;
            z = res.z;
            strideDist += res.totalDist;
            sitBlend = 0;
            seatedOn = null;
            seatHeight = null;
            const turnU = clamp01((evalP - st.end) / 0.08);
            const targetRot = typeof st.faceEnd === "number" ? st.faceEnd : res.endYaw;
            rotationY = lerpAngle(res.endYaw, targetRot, smoothstep(turnU));
          }
          if (st.pose) activePose = st.pose;
          else if (persistPose) activePose = persistPose;
        }
      } else if (evalP >= st.start && evalP <= st.end) {
        const u = clamp01((evalP - st.start) / (st.end - st.start));
        if (st.type !== "carry_backpack") {
          if (sitBlend > 0) sitBlend = Math.max(0, sitBlend * (1 - clamp01(u / 0.2)));
          if (sitBlend === 0) {
            seatedOn = null;
            seatHeight = null;
          }
        }
        activeAction = st.type;
        actionProgress = u;
        if (st.pose) activePose = st.pose;
        else if (persistPose) activePose = persistPose;
        activeTarget = st.target;
        activeObject = st.object;
      } else if (evalP > st.end && persistPose) {
        activePose = st.pose || persistPose;
      }
      continue;
    }

    // Impact displacement: knockback / fall_down / pushed / hit_launch
    if (st.type in PUSH_IMPACT_SPECS) {
      const spec = PUSH_IMPACT_SPECS[st.type];
      const pushSourceId = st.target || (st.type === "pushed" ? findShoverId(actorId, actorBasePlacements) : null);
      const { pushX, pushZ, hitFacing } = resolvePushVector(pushSourceId, x, z, rotationY, actorBasePlacements, propPlacements, carryOver);
      const startPt = st.from || [x, z];
      const endPt = st.to || [startPt[0] + pushX * spec.dist, startPt[1] + pushZ * spec.dist];
      const baseY = init.y;
      if (evalP >= st.start && evalP <= st.end) {
        if (hitFacing !== null) rotationY = hitFacing;
        const u = clamp01((evalP - st.start) / (st.end - st.start));
        const slideT = spec.slideDiv >= 1 ? u : smoothstep(clamp01(u / spec.slideDiv));
        x = lerp(startPt[0], endPt[0], slideT);
        z = lerp(startPt[1], endPt[1], slideT);
        y = spec.peakY > 0 ? baseY + 4 * spec.peakY * u * (1 - u) : baseY;
        sitBlend = 0;
        seatedOn = null;
        seatHeight = null;
        activeAction = st.type;
        actionProgress = u;
        activePose = st.pose || st.type;
        activeTarget = pushSourceId;
      } else if (evalP > st.end) {
        if (hitFacing !== null) rotationY = hitFacing;
        x = endPt[0];
        z = endPt[1];
        y = baseY;
        sitBlend = 0;
        seatedOn = null;
        seatHeight = null;
        activePose = st.type === "pushed" ? (st.pose || "idle") : (st.pose || st.type);
      }
      continue;
    }

    // Vehicle riding: ride_moto / drive_car (places actor on vehicle seat and moves vehicle + rider together)
    if (st.type === "ride_moto" || st.type === "drive_car") {
      const explicitVeh = st.target || st.seatOn || null;
      const vehId = explicitVeh && propPlacements.has(explicitVeh)
        ? explicitVeh
        : findMatchingVehicleProp(propPlacements, st.type);
      const vp = vehId ? propPlacements.get(vehId) : null;
      const vehSpec = vp ? VEHICLE_SEAT_ANCHORS[vp.rendererType] : null;
      const hasMotion = Boolean(st.from || st.to || (Array.isArray(st.waypoints) && st.waypoints.length > 0));

      if (vp && vehSpec) {
        const prevVeh = carryOver?.props?.get(vehId);
        const baseVehX = prevVeh ? prevVeh.x : vp.x;
        const baseVehZ = prevVeh ? prevVeh.z : vp.z;
        const baseVehRot = prevVeh ? prevVeh.rotationY : vp.rotationY;
        const startPt = st.from || [baseVehX, baseVehZ];
        const endPt = st.to || [baseVehX, baseVehZ];
        const rawPolyline = [startPt, ...(st.waypoints || []), endPt];
        const vehNavMap = getStageNavMap(shot?.scene);
        const polyline =
          hasMotion && vehNavMap && st.laneLock !== false && (!st.waypoints || st.waypoints.length === 0)
            ? snapPolylineToLaneSpline(rawPolyline, vehNavMap)
            : rawPolyline;

        let vx = baseVehX;
        let vz = baseVehZ;
        let vRot = baseVehRot;
        let wheelSpin = 0;
        let moving = false;

        // Compute natural initial lane heading from the first non-zero polyline segment
        let laneStartYaw = baseVehRot;
        if (hasMotion) {
          for (let pi = 0; pi < polyline.length - 1; pi++) {
            const dx0 = polyline[pi + 1][0] - polyline[pi][0];
            const dz0 = polyline[pi + 1][1] - polyline[pi][1];
            if (Math.hypot(dx0, dz0) > 1e-4) {
              laneStartYaw = Math.atan2(dx0, dz0);
              break;
            }
          }
        }

        if (evalP < st.start && hasMotion) {
          // Pre-align vehicle heading & seated driver before motion starts (prevents 90-deg snap / drift)
          vx = polyline[0][0];
          vz = polyline[0][1];
          vRot = laneStartYaw;
          const curVeh = { ...vp, x: vx, z: vz, rotationY: vRot };
          const seat = getVehicleSeatPoint(curVeh, vp.rendererType, st.seatSlot);
          x = seat.x;
          y = seat.y;
          z = seat.z;
          rotationY = seat.rotationY;
          sitBlend = 1;
          seatHeight = seat.seatHeight;
          seatedOn = vehId;
          seatSlot = st.seatSlot;
          ridingVehicle = vehId;
          activePose = st.pose || st.type;
          if (propStates && !propStates.has(vehId)) {
            propStates.set(vehId, { x: vx, y: vp.y, z: vz, rotationY: vRot, moving: false, wheelSpin: 0 });
          }
        } else if (evalP >= st.start && evalP <= st.end) {
          const u = clamp01((evalP - st.start) / (st.end - st.start));
          if (hasMotion) {
            const res = evaluatePolylinePath(polyline, u, laneStartYaw);
            vx = res.x;
            vz = res.z;
            vRot = res.totalDist > 0.01 ? res.yaw : baseVehRot;
            moving = res.totalDist > 0.02 && u < 0.98;
            wheelSpin = res.traveled / Math.max(0.1, vehSpec.wheelRadius * Number(vp.scale ?? 1));
          } else if (propStates?.has(vehId)) {
            const existing = propStates.get(vehId);
            vx = existing.x;
            vz = existing.z;
            vRot = existing.rotationY;
            moving = existing.moving;
            wheelSpin = existing.wheelSpin;
          }
          const curVeh = { ...vp, x: vx, z: vz, rotationY: vRot };
          const seat = getVehicleSeatPoint(curVeh, vp.rendererType, st.seatSlot);
          x = seat.x;
          y = seat.y;
          z = seat.z;
          rotationY = seat.rotationY;
          sitBlend = 1;
          seatHeight = seat.seatHeight;
          seatedOn = vehId;
          seatSlot = st.seatSlot;
          ridingVehicle = vehId;
          activeAction = st.type;
          actionProgress = u;
          activePose = st.pose || st.type;
          activeTarget = vehId;
          if (propStates && (hasMotion || !propStates.has(vehId))) {
            propStates.set(vehId, { x: vx, y: vp.y, z: vz, rotationY: vRot, moving, wheelSpin });
          }
        } else if (evalP > st.end) {
          if (hasMotion) {
            const res = evaluatePolylinePath(polyline, 1, baseVehRot);
            vx = res.x;
            vz = res.z;
            vRot = typeof st.faceEnd === "number" ? st.faceEnd : (res.totalDist > 0.01 ? res.endYaw : baseVehRot);
            wheelSpin = res.traveled / Math.max(0.1, vehSpec.wheelRadius * Number(vp.scale ?? 1));
          } else if (propStates?.has(vehId)) {
            const existing = propStates.get(vehId);
            vx = existing.x;
            vz = existing.z;
            vRot = existing.rotationY;
            wheelSpin = existing.wheelSpin;
          }
          const curVeh = { ...vp, x: vx, z: vz, rotationY: vRot };
          const seat = getVehicleSeatPoint(curVeh, vp.rendererType, st.seatSlot);
          x = seat.x;
          y = seat.y;
          z = seat.z;
          rotationY = seat.rotationY;
          sitBlend = 1;
          seatHeight = seat.seatHeight;
          seatedOn = vehId;
          seatSlot = st.seatSlot;
          ridingVehicle = vehId;
          activePose = st.pose || st.type;
          if (propStates && (hasMotion || !propStates.has(vehId))) {
            propStates.set(vehId, { x: vx, y: vp.y, z: vz, rotationY: vRot, moving: false, wheelSpin });
          }
        }
      } else {
        // Standalone ride_moto / drive_car pose/action without a vehicle prop in shot.props
        if (hasMotion) {
          const startPt = st.from || [x, z];
          const endPt = st.to || [base.x, base.z];
          const polyline = [startPt, ...(st.waypoints || []), endPt];
          if (evalP >= st.start && evalP <= st.end) {
            const u = clamp01((evalP - st.start) / (st.end - st.start));
            const res = evaluatePolylinePath(polyline, u, rotationY);
            x = res.x;
            z = res.z;
            if (res.totalDist > 0.01) rotationY = res.yaw;
            activeAction = st.type;
            actionProgress = u;
            activePose = st.pose || st.type;
          } else if (evalP > st.end) {
            const res = evaluatePolylinePath(polyline, 1, rotationY);
            x = res.x;
            z = res.z;
            if (res.totalDist > 0.01) rotationY = res.endYaw;
            activePose = st.pose || st.type;
          }
        } else if (evalP >= st.start && evalP <= st.end) {
          activeAction = st.type;
          actionProgress = clamp01((evalP - st.start) / (st.end - st.start));
          activePose = st.pose || st.type;
        }
      }
      continue;
    }

    // pick_up / hand_over / put_down / hold / look_at / point_at / grab_hold / crank_target / drop_spill / throw_at / splash_throw / sword_clash / staff_strike / cast_spell / lift_heavy / shove
    if (evalP >= st.start && evalP <= st.end) {
      const dur = Math.max(0.001, st.end - st.start);
      activeAction = st.type;
      actionProgress = clamp01((evalP - st.start) / dur);
      actionTransferProgress = clamp01((st.transferAt - st.start) / dur);
      activeTarget = st.target;
      activeObject = st.object;
      activeTargetPos = Array.isArray(st.target) && st.target.length >= 3
        ? [Number(st.target[0]), Number(st.target[1] ?? 0), Number(st.target[2])]
        : st.placePos
          ? [Number(st.placePos[0]), Number(st.placePos[1] ?? 0), Number(st.placePos[2])]
          : st.to
            ? [Number(st.to[0]), 0, Number(st.to[1])]
            : null;
      if (st.pose) activePose = st.pose;
      else if (st.type === "lift_heavy") activePose = "lift_heavy";
    } else if (evalP > st.end && st.type === "lift_heavy") {
      activePose = st.pose || "lift_heavy";
    } else if (evalP > st.end && (st.type === "pick_up" || st.type === "put_down") && sitBlend < 0.2) {
      let fx = null;
      let fz = null;
      if (st.type === "pick_up" && st.object) {
        const carried = carryOver?.items?.get(st.object);
        const itemSpec = shot?.items?.find((it) => it && it.id === st.object);
        if (itemSpec && itemSpec.reset === true) {
          if (itemSpec.onProp && propPlacements.has(itemSpec.onProp)) {
            const pl = propPlacements.get(itemSpec.onProp);
            fx = itemSpec.x !== undefined ? Number(itemSpec.x) : pl.x;
            fz = itemSpec.z !== undefined ? Number(itemSpec.z) : pl.z;
          } else {
            fx = Number(itemSpec.x ?? 0);
            fz = Number(itemSpec.z ?? 0);
          }
        } else if (carried?.restPos) {
          fx = carried.restPos[0];
          fz = carried.restPos[2];
        } else if (itemSpec) {
          if (itemSpec.onProp && propPlacements.has(itemSpec.onProp)) {
            const pl = propPlacements.get(itemSpec.onProp);
            fx = itemSpec.x !== undefined ? Number(itemSpec.x) : pl.x;
            fz = itemSpec.z !== undefined ? Number(itemSpec.z) : pl.z;
          } else {
            fx = Number(itemSpec.x ?? 0);
            fz = Number(itemSpec.z ?? 0);
          }
        }
      } else if (st.type === "put_down") {
        if (st.onProp && propPlacements.has(st.onProp)) {
          const pl = propPlacements.get(st.onProp);
          fx = pl.x;
          fz = pl.z;
        } else if (st.placePos) {
          fx = Number(st.placePos[0]);
          fz = Number(st.placePos[2]);
        }
      }
      if (fx !== null && fz !== null && Math.hypot(fx - x, fz - z) > 1e-4) {
        rotationY = Math.atan2(fx - x, fz - z);
      }
    }
  }

  return {
    id: actorId,
    x,
    y,
    z,
    rotationY,
    strideDist,
    isWalking,
    activeAction,
    actionProgress,
    actionTransferProgress,
    pose: activePose,
    sitBlend,
    seatHeight,
    seatedOn,
    seatSlot,
    ridingVehicle,
    activeTarget,
    activeObject,
    activeTargetPos,
    lookAtYaw: 0,
    lunge: 0,
    hitReact: null,
  };
}

/**
 * Pure evaluation of an entire shot at normalized progress `p` in [0..1],
 * optionally starting from `carryOver` (end-of-shot snapshot of previous shot when `continuity === "continue"`).
 */
export function evaluateShotInteractions(shot, propPlacements, actorBasePlacements, progress = 0, carryOver = null) {
  const p = clamp01(Number(progress ?? 0));
  const actorStates = new Map();
  const actorStepsMap = new Map();
  const doorAngles = new Map();
  const propStates = new Map();
  const itemStates = new Map();
  const preconditionErrors = [];

  if (carryOver?.props) {
    for (const [pid, pst] of carryOver.props.entries()) {
      if (propPlacements.has(pid)) propStates.set(pid, { ...pst });
    }
  }

  // 1. Initialize doors (carry over open angle if continuity === "continue")
  for (const [propId, pl] of propPlacements.entries()) {
    if (DOOR_PROP_TYPES.has(pl.rendererType)) {
      const prevAngle = carryOver?.doors?.get(propId);
      doorAngles.set(propId, prevAngle !== undefined ? prevAngle : pl.rendererType === "interactive_door" ? 0 : 0.28);
    }
  }

  // 2. Initialize world items (carry over previous shot items first, then apply explicit shot.items[])
  if (carryOver?.items) {
    for (const [itemId, prevIt] of carryOver.items.entries()) {
      itemStates.set(itemId, {
        id: prevIt.id,
        type: prevIt.type,
        owner: prevIt.owner,
        restPos: [...prevIt.restPos],
        worldPos: [...prevIt.restPos],
        scale: prevIt.scale,
        ...(prevIt.spill ? { spill: { ...prevIt.spill, puddle: [...prevIt.spill.puddle] } } : {}),
      });
    }
  }

  for (const item of shot?.items || []) {
    if (carryOver?.items?.has(item.id) && item.reset !== true) {
      // Already carried over seamlessly; keep ownership & position unless reset requested
      continue;
    }
    let x = Number(item.x ?? 0);
    let y = Number(item.y ?? 0);
    let z = Number(item.z ?? 0);
    if (item.onProp && propPlacements.has(item.onProp)) {
      const pl = propPlacements.get(item.onProp);
      const surf = getPropSurfacePoint(pl, pl.rendererType);
      x = item.x !== undefined ? Number(item.x) : surf.x;
      y = item.y !== undefined ? Number(item.y) : surf.y;
      z = item.z !== undefined ? Number(item.z) : surf.z;
    }
    itemStates.set(item.id, {
      id: item.id,
      type: item.type,
      owner: item.owner || null,
      restPos: [x, y, z],
      worldPos: [x, y, z],
      scale: Number(item.scale ?? 1.15),
    });
  }

  // 3. Evaluate each actor's continuous locomotion, transitions, persistent sit/stand state at `p`
  const events = [];
  const occupiedSeats = new Map(); // `${propId}:${slot}` -> actorId

  for (const [actorId, base] of actorBasePlacements.entries()) {
    const steps = normalizeActorSteps(base.actor, base);
    actorStepsMap.set(actorId, steps);

    for (const st of steps) {
      if (st.type === "pick_up" && st.object) {
        events.push({ at: st.transferAt, kind: "pick_up", actorId, itemId: st.object, step: st });
      } else if (st.type === "hand_over" && st.object && st.target) {
        events.push({ at: st.transferAt, kind: "hand_over", actorId, targetId: st.target, itemId: st.object, step: st });
      } else if (st.type === "put_down" && st.object) {
        events.push({ at: st.transferAt, kind: "put_down", actorId, itemId: st.object, step: st });
      } else if ((st.type === "drop_spill" || st.type === "throw_at") && st.object) {
        events.push({ at: st.start, kind: st.type, actorId, itemId: st.object, step: st });
      }
    }

    const stOut = evaluateActorAt(
      actorId,
      base,
      steps,
      shot,
      propPlacements,
      actorBasePlacements,
      carryOver,
      p,
      doorAngles,
      preconditionErrors,
      propStates
    );

    // Check seat exclusivity (P2: no two actors sitting in the same furniture slot!)
    if (stOut.seatedOn && stOut.sitBlend > 0.5) {
      const seatKey = `${stOut.seatedOn}:${stOut.seatSlot}`;
      if (occupiedSeats.has(seatKey) && occupiedSeats.get(seatKey) !== actorId) {
        preconditionErrors.push({
          type: "seat-slot-occupied",
          actorId,
          action: "sit_talk",
          target: stOut.seatedOn,
          message: `Actor "${actorId}" action "sit_talk": seat "${seatKey}" is already occupied by "${occupiedSeats.get(seatKey)}".`,
        });
      } else {
        occupiedSeats.set(seatKey, actorId);
      }
    }

    actorStates.set(actorId, stOut);
  }

  // 4. Evaluate item transfer events strictly in chronological order AT EACH EVENT'S EXACT TIMESTAMP `ev.at`!
  //    This guarantees:
  //    - Ground `put_down` freezes the world coordinates at `ev.at` (never slides when actor walks away).
  //    - Out-of-reach `pick_up`/`hand_over`/`put_down` are ALWAYS rejected even when seeking past `ev.step.end`.
  const eventPoseCache = new Map();
  const getActorPoseAt = (aid, evalP) => {
    const key = `${aid}@${evalP}`;
    if (eventPoseCache.has(key)) return eventPoseCache.get(key);
    const base = actorBasePlacements.get(aid);
    if (!base) return null;
    const steps = actorStepsMap.get(aid) || [];
    const pose = evaluateActorAt(aid, base, steps, shot, propPlacements, actorBasePlacements, carryOver, evalP, null, null);
    eventPoseCache.set(key, pose);
    return pose;
  };

  events.sort((a, b) => a.at - b.at);
  for (const ev of events) {
    const it = itemStates.get(ev.itemId);
    if (!it) continue;
    if (p >= ev.step.start && p <= ev.step.end) {
      const stActor = actorStates.get(ev.actorId);
      if (stActor) {
        if (ev.kind === "pick_up") {
          stActor.activeTargetPos = [...it.restPos];
        } else if (ev.kind === "put_down") {
          const actorAtEv = getActorPoseAt(ev.actorId, ev.at);
          stActor.activeTargetPos = resolvePutDownTargetPos(ev.step, actorAtEv, propPlacements);
        }
      }
    }
    if (p < ev.at) continue;

    if (ev.kind === "pick_up") {
      if (it.owner !== null && it.owner !== ev.actorId) {
        preconditionErrors.push({
          type: "pickup-item-owned",
          actorId: ev.actorId,
          action: "pick_up",
          object: ev.itemId,
          message: `Actor "${ev.actorId}" action "pick_up": cannot pick up "${ev.itemId}" because it is already held by "${it.owner}".`,
        });
        continue;
      }
      const actorAtEv = getActorPoseAt(ev.actorId, ev.at);
      if (actorAtEv) {
        const dist = Math.hypot(actorAtEv.x - it.restPos[0], actorAtEv.z - it.restPos[2]);
        if (dist > REACH_LIMITS.pick_up) {
          preconditionErrors.push({
            type: "pickup-out-of-reach",
            actorId: ev.actorId,
            action: "pick_up",
            object: ev.itemId,
            message: `Actor "${ev.actorId}" action "pick_up": ${dist.toFixed(2)}u away from item "${ev.itemId}" at t=${ev.at} (max ${REACH_LIMITS.pick_up}u).`,
          });
          continue;
        }
      }
      it.owner = ev.actorId;
    } else if (ev.kind === "hand_over") {
      if (it.owner !== ev.actorId) {
        preconditionErrors.push({
          type: "handover-not-owner",
          actorId: ev.actorId,
          action: "hand_over",
          target: ev.targetId,
          object: ev.itemId,
          message: `Actor "${ev.actorId}" action "hand_over": cannot hand over "${ev.itemId}" because they do not hold it (current owner: ${it.owner ?? "none"}).`,
        });
        continue;
      }
      const recvBusy = [...itemStates.values()].some((other) => other.id !== it.id && other.owner === ev.targetId);
      if (recvBusy) {
        preconditionErrors.push({
          type: "handover-receiver-busy",
          actorId: ev.actorId,
          action: "hand_over",
          target: ev.targetId,
          object: ev.itemId,
          message: `Actor "${ev.actorId}" action "hand_over": receiver "${ev.targetId}" already holds another item and cannot receive "${ev.itemId}".`,
        });
        continue;
      }
      const senderAtEv = getActorPoseAt(ev.actorId, ev.at);
      const recvAtEv = getActorPoseAt(ev.targetId, ev.at);
      if (senderAtEv && recvAtEv) {
        const dist = Math.hypot(senderAtEv.x - recvAtEv.x, senderAtEv.z - recvAtEv.z);
        if (dist > REACH_LIMITS.hand_over) {
          preconditionErrors.push({
            type: "handover-out-of-reach",
            actorId: ev.actorId,
            action: "hand_over",
            target: ev.targetId,
            object: ev.itemId,
            message: `Actor "${ev.actorId}" action "hand_over": receiver "${ev.targetId}" is ${dist.toFixed(2)}u away at t=${ev.at} (max ${REACH_LIMITS.hand_over}u).`,
          });
          continue;
        }
      }
      it.owner = ev.targetId;
    } else if (ev.kind === "put_down") {
      if (it.owner !== ev.actorId) {
        preconditionErrors.push({
          type: "putdown-not-owner",
          actorId: ev.actorId,
          action: "put_down",
          object: ev.itemId,
          message: `Actor "${ev.actorId}" action "put_down": cannot put down "${ev.itemId}" because they do not hold it (current owner: ${it.owner ?? "none"}).`,
        });
        continue;
      }
      const actorAtEv = getActorPoseAt(ev.actorId, ev.at);
      const targetPos = resolvePutDownTargetPos(ev.step, actorAtEv, propPlacements);
      if (actorAtEv) {
        const dist = Math.hypot(actorAtEv.x - targetPos[0], actorAtEv.z - targetPos[2]);
        if (dist > REACH_LIMITS.put_down) {
          preconditionErrors.push({
            type: "putdown-out-of-reach",
            actorId: ev.actorId,
            action: "put_down",
            object: ev.itemId,
            message: `Actor "${ev.actorId}" action "put_down": ${dist.toFixed(2)}u away from target at t=${ev.at} (max ${REACH_LIMITS.put_down}u).`,
          });
          continue;
        }
      }
      it.owner = null;
      it.restPos = targetPos;
      it.worldPos = [...targetPos];
    } else if (ev.kind === "drop_spill" || ev.kind === "throw_at") {
      if (it.owner !== null && it.owner !== ev.actorId) continue;
      const wasOwned = it.owner === ev.actorId;
      const base = actorBasePlacements.get(ev.actorId);
      const dur = Math.max(0.001, ev.step.end - ev.step.start);
      const u = clamp01((p - ev.step.start) / dur);
      const isThrow = ev.kind === "throw_at";
      const releaseU = isThrow ? 0.35 : 0.08;
      const landU = isThrow ? THROW_IMPACT_U : 0.65;
      const releaseEvalP = ev.step.start + dur * releaseU;
      const landEvalP = ev.step.start + dur * landU;
      const actorAtRel = getActorPoseAt(ev.actorId, releaseEvalP);
      const ax = actorAtRel ? actorAtRel.x : (base?.x ?? 0);
      const ay = actorAtRel ? actorAtRel.y : (base?.y ?? 0);
      const az = actorAtRel ? actorAtRel.z : (base?.z ?? 0);

      // Resolve landing destination on floor
      let endPos = null;
      let hitFloorY = null;
      if (ev.step.placePos) {
        endPos = [Number(ev.step.placePos[0]), Number(ev.step.placePos[1] ?? 0), Number(ev.step.placePos[2])];
      } else if (ev.step.to) {
        endPos = [Number(ev.step.to[0]), ay, Number(ev.step.to[1])];
      } else if (ev.step.target) {
        if (actorBasePlacements.has(ev.step.target)) {
          const targetAtLand = getActorPoseAt(ev.step.target, landEvalP);
          if (targetAtLand) {
            // Thrown objects strike the target's chest, not their feet
            const tb = actorBasePlacements.get(ev.step.target);
            const th = (tb?.height ?? 1) * (tb?.scale ?? 1);
            endPos = isThrow
              ? [targetAtLand.x, targetAtLand.y + 0.95 * th, targetAtLand.z]
              : [targetAtLand.x, targetAtLand.y, targetAtLand.z];
            if (isThrow) hitFloorY = targetAtLand.y;
          }
        } else if (propPlacements.has(ev.step.target)) {
          const pr = propPlacements.get(ev.step.target);
          endPos = [pr.x, pr.y, pr.z];
        }
      }

      const baseYaw = actorAtRel ? actorAtRel.rotationY : (base?.rotationY ?? 0);
      const aimYaw = endPos ? Math.atan2(endPos[0] - ax, endPos[2] - az) : baseYaw;
      const handSide = getActorHoldHand(base?.actor, ax) === "left" ? -1 : 1;
      const sc = base?.scale ?? 1;
      const hScale = (base?.height ?? 1) * sc;
      const handPos = [
        +(ax + Math.cos(aimYaw) * (handSide * 0.24 * sc) + Math.sin(aimYaw) * 0.34).toFixed(4),
        +(ay + 0.9 * hScale).toFixed(4),
        +(az - Math.sin(aimYaw) * (handSide * 0.24 * sc) + Math.cos(aimYaw) * 0.34).toFixed(4),
      ];
      const startPos = (wasOwned || it.restPos[1] <= 0.05) ? handPos : [...it.restPos];
      if (!endPos) {
        // Dropped cups land beside the actor's feet (next to, not under, the spill)
        const distOut = isThrow ? 1.45 : 0.4;
        endPos = [
          +(startPos[0] + Math.sin(aimYaw) * distOut).toFixed(4),
          ay,
          +(startPos[2] + Math.cos(aimYaw) * distOut).toFixed(4),
        ];
      }

      if (wasOwned && u < releaseU) {
        it.owner = ev.actorId;
        it.worldPos = [...startPos];
      } else {
        it.owner = null;
        const flyU = clamp01((u - releaseU) / Math.max(0.001, landU - releaseU));
        const px = lerp(startPos[0], endPos[0], flyU);
        const pz = lerp(startPos[2], endPos[2], flyU);
        let py;
        let fx = px;
        let fz = pz;
        if (isThrow) {
          const dist = Math.hypot(endPos[0] - startPos[0], endPos[2] - startPos[2]);
          const arcHeight = Math.max(0.42, Math.min(1.35, dist * 0.36));
          py = lerp(startPos[1], endPos[1], flyU) + 4 * arcHeight * flyU * (1 - flyU);
          if (hitFloorY !== null && u > landU) {
            // Ricochet off the target's chest and clatter to the floor in front of them
            const fallU = clamp01((u - landU) / 0.13);
            const bx = startPos[0] - endPos[0];
            const bz = startPos[2] - endPos[2];
            const bl = Math.hypot(bx, bz) || 1;
            fx = endPos[0] + (bx / bl) * 0.34 * fallU;
            fz = endPos[2] + (bz / bl) * 0.34 * fallU;
            const bounce = 0.09 * Math.sin(clamp01((u - landU - 0.13) / 0.05) * Math.PI);
            py = lerp(endPos[1], hitFloorY + 0.04, fallU * fallU) + bounce;
          }
        } else {
          py = lerp(startPos[1], endPos[1], flyU * flyU);
          // Cup tips over sideways as it falls; spill pools out of its open mouth
          const mouthYaw = aimYaw + handSide * Math.PI * 0.5;
          it.spill = {
            tip: +smoothstep(flyU).toFixed(4),
            yaw: +mouthYaw.toFixed(4),
            puddle: [
              +(endPos[0] + Math.sin(mouthYaw) * 0.38).toFixed(4),
              +(endPos[2] + Math.cos(mouthYaw) * 0.38).toFixed(4),
            ],
          };
        }
        const pos = [+fx.toFixed(4), +py.toFixed(4), +fz.toFixed(4)];
        it.restPos = pos;
        it.worldPos = [...pos];
      }
    }
  }

  // 4b. sword_clash lunge: duelists drive forward into each other so the blade tips can actually meet
  const preLunge = new Map();
  for (const [actorId, st] of actorStates.entries()) preLunge.set(actorId, [st.x, st.z]);
  for (const [actorId, st] of actorStates.entries()) {
    if (st.activeAction !== "sword_clash" || !st.activeTarget || st.sitBlend > 0.2) continue;
    if (!actorStates.has(st.activeTarget) || st.activeTarget === actorId) continue;
    const opp = actorStates.get(st.activeTarget);
    const [ax, az] = preLunge.get(actorId);
    const [bx, bz] = preLunge.get(st.activeTarget);
    const dx = bx - ax;
    const dz = bz - az;
    const sep = Math.hypot(dx, dz);
    if (sep < 1e-3) continue;
    const w = getSwordLungeWeight(st.actionProgress);
    st.lunge = w;
    if (w <= 0) continue;
    const baseA = actorBasePlacements.get(actorId);
    const baseB = actorBasePlacements.get(st.activeTarget);
    const reachOf = (b) => SWORD_CLASH_REACH * (b?.height ?? 1) * (b?.scale ?? 1);
    const desired = reachOf(baseA) + reachOf(baseB);
    const mutual = opp.activeAction === "sword_clash" && opp.activeTarget === actorId;
    const close = Math.max(0, Math.min(0.65, sep - desired)) * (mutual ? 0.5 : 1);
    st.x = +(st.x + (dx / sep) * close * w).toFixed(4);
    st.z = +(st.z + (dz / sep) * close * w).toFixed(4);
  }

  // 4b1. pick_up / put_down reach weight & smooth step-in so hand socket reaches target without gap
  for (const [actorId, st] of actorStates.entries()) {
    if (st.activeAction !== "pick_up" && st.activeAction !== "put_down") continue;
    const rw = computeTransferReachWeight(st.actionProgress, st.actionTransferProgress);
    st.reachWeight = rw;
    if (rw <= 0 || st.sitBlend >= 0.2 || st.ridingVehicle || !st.activeTargetPos) continue;
    const dx = st.activeTargetPos[0] - st.x;
    const dz = st.activeTargetPos[2] - st.z;
    const horizD = Math.hypot(dx, dz);
    const maxReach = REACH_LIMITS[st.activeAction] ?? 1.5;
    if (horizD < 1e-4 || horizD > maxReach + 0.01) continue;
    const base = actorBasePlacements.get(actorId);
    const bodyH = (base?.height ?? 1.0) * (base?.scale ?? 1.0);
    const desiredHoriz = 0.46 * bodyH;
    const stepDist = Math.max(0, horizD - desiredHoriz) * rw;
    if (stepDist > 0) {
      st.x = +(st.x + (dx / horizD) * stepDist).toFixed(4);
      st.z = +(st.z + (dz / horizD) * stepDist).toFixed(4);
    }
  }

  // 4b2. dragged trailing behind dragger when dragged has no explicit from/to/waypoints
  const DRAG_OVERRIDDEN_TYPES = new Set([
    "walk", "run", "walk_in", "approach_walk", "approach_run", "sit_talk", "stand_up",
    "knockback", "fall_down", "pushed", "hit_launch", "dragged", "zombie_walk", "sneak", "ride_moto", "drive_car",
  ]);
  for (const [actorId, steps] of actorStepsMap.entries()) {
    let activeDrag = null;
    for (let si = 0; si < steps.length; si++) {
      const st = steps[si];
      if (st.type !== "dragged" || p < st.start) continue;
      if (st.from || st.to || (Array.isArray(st.waypoints) && st.waypoints.length > 0)) continue;
      const overriddenLater = p > st.end && steps.slice(si + 1).some((later) => p >= later.start && DRAG_OVERRIDDEN_TYPES.has(later.type));
      if (!overriddenLater) activeDrag = st;
    }
    if (!activeDrag) continue;

    let draggerId = activeDrag.target && actorBasePlacements.has(activeDrag.target) ? activeDrag.target : null;
    if (!draggerId) {
      for (const [peerId, peerSteps] of actorStepsMap.entries()) {
        if (peerId === actorId) continue;
        if (peerSteps.some((ps) => ps.type === "drag_actor" && (!ps.target || ps.target === actorId) && Math.min(p, activeDrag.end) >= ps.start)) {
          draggerId = peerId;
          break;
        }
      }
    }
    if (!draggerId) continue;

    const anchorP = Math.min(p, activeDrag.end);
    const dragger = getActorPoseAt(draggerId, anchorP);
    const victimInit = getActorPoseAt(actorId, activeDrag.start);
    const targetSt = actorStates.get(actorId);
    if (!dragger || !victimInit || !targetSt) continue;

    const trailDist = 0.72;
    const bx = dragger.x - Math.sin(dragger.rotationY) * trailDist;
    const bz = dragger.z - Math.cos(dragger.rotationY) * trailDist;
    const dragU = clamp01((p - activeDrag.start) / Math.max(0.001, activeDrag.end - activeDrag.start));
    const catchUp = p <= activeDrag.end ? smoothstep(clamp01(dragU / 0.22)) : 1;
    targetSt.x = +lerp(victimInit.x, bx, catchUp).toFixed(4);
    targetSt.z = +lerp(victimInit.z, bz, catchUp).toFixed(4);
    const dragDist = Math.hypot(targetSt.x - victimInit.x, targetSt.z - victimInit.z);
    targetSt.strideDist += dragDist;
    targetSt.isWalking = dragDist > 0.02 && p <= activeDrag.end && dragU < 0.98;
    targetSt.rotationY = Math.atan2(dragger.x - targetSt.x, dragger.z - targetSt.z);
  }

  // 4c. Hit reactions: targets of throw_at / cast_spell / staff_strike / shove impacts flinch & recoil
  const EXPLICIT_IMPACT_ACTIONS = new Set(["knockback", "fall_down", "pushed", "hit_launch", "dragged"]);
  for (const [actorId, st] of actorStates.entries()) {
    if (!st.activeTarget || st.activeTarget === actorId || !actorStates.has(st.activeTarget)) continue;
    const amount = getHitReactAmount(st.activeAction, st.actionProgress);
    if (amount <= 0.001) continue;
    const tgt = actorStates.get(st.activeTarget);
    const dx = tgt.x - st.x;
    const dz = tgt.z - st.z;
    const d = Math.hypot(dx, dz) || 1;
    if (EXPLICIT_IMPACT_ACTIONS.has(st.activeAction) || EXPLICIT_IMPACT_ACTIONS.has(tgt.activeAction)) {
      // Explicit displacement actions handle their own knockback/launch cleanly
    } else if ((tgt.hitReact?.amount ?? 0) >= amount) continue;
    else {
      const knock = (st.activeAction === "throw_at" ? 0.16 : st.activeAction === "staff_strike" ? 0.14 : st.activeAction === "shove" ? 0.12 : 0.1) * amount;
      tgt.x = +(tgt.x + (dx / d) * knock).toFixed(4);
      tgt.z = +(tgt.z + (dz / d) * knock).toFixed(4);
      tgt.hitReact = {
        amount: +amount.toFixed(4),
        dirX: +(dx / d).toFixed(4),
        dirZ: +(dz / d).toFixed(4),
        source: actorId,
        kind: st.activeAction,
      };
    }
  }

  // 4d. Resolve inner hand side for hold_hands actors based on partner's lateral position
  for (const [actorId, st] of actorStates.entries()) {
    if (st.activeAction !== "hold_hands" && st.pose !== "hold_hands") continue;
    let partner = st.activeTarget && actorStates.has(st.activeTarget) && st.activeTarget !== actorId
      ? actorStates.get(st.activeTarget)
      : null;
    if (!partner) {
      let bestDist = Infinity;
      for (const [peerId, peer] of actorStates.entries()) {
        if (peerId === actorId) continue;
        if (peer.activeAction !== "hold_hands" && peer.pose !== "hold_hands") continue;
        const dist = Math.hypot(peer.x - st.x, peer.z - st.z);
        if (dist < bestDist) {
          bestDist = dist;
          partner = peer;
        }
      }
    }
    if (partner) {
      const sideDot = (partner.x - st.x) * Math.cos(st.rotationY) - (partner.z - st.z) * Math.sin(st.rotationY);
      st.holdHandSide = sideDot >= 0 ? "right" : "left";
    } else {
      st.holdHandSide = "right";
    }
  }

  // 5. Resolve world-space lookAt yaw & smooth facing toward interaction targets
  const TARGETED_LOOK_ACTIONS = ["throw_at", "splash_throw", "sword_clash", "staff_strike", "cast_spell", "shove"];
  for (const [actorId, st] of actorStates.entries()) {
    const actor = actorBasePlacements.get(actorId).actor;
    const isIkAction = IK_STATIONARY_ACTIONS.includes(st.activeAction);
    const targetId =
      actor.lookAtTarget ||
      (st.activeAction === "look_at" ? st.activeTarget : null) ||
      (isIkAction ? st.activeTarget : null) ||
      (st.activeAction === "hand_over" ? st.activeTarget : null) ||
      (st.activeAction === "pick_up" ? st.activeObject : null) ||
      (TARGETED_LOOK_ACTIONS.includes(st.activeAction) ? st.activeTarget : null);

    let targetPos = null;
    if (typeof targetId === "string" && targetId) {
      if (actorStates.has(targetId)) {
        const a = actorStates.get(targetId);
        targetPos = [a.x, a.z];
      } else if (propPlacements.has(targetId)) {
        const pr = propPlacements.get(targetId);
        targetPos = [pr.x, pr.z];
      } else if (itemStates.has(targetId)) {
        const it = itemStates.get(targetId);
        targetPos = [it.restPos[0], it.restPos[2]];
      } else {
        targetPos = resolveMechanismTargetPos(shot?.mechanisms, targetId);
      }
    } else if (st.activeTargetPos && (TARGETED_LOOK_ACTIONS.includes(st.activeAction) || isIkAction || st.activeAction === "put_down")) {
      targetPos = [st.activeTargetPos[0], st.activeTargetPos[2]];
    }

    const faceTargetPos =
      (st.activeAction === "pick_up" || st.activeAction === "put_down") && st.activeTargetPos
        ? [st.activeTargetPos[0], st.activeTargetPos[2]]
        : targetPos;

    if (faceTargetPos && ["hand_over", "pick_up", "put_down", ...TARGETED_LOOK_ACTIONS].includes(st.activeAction) && st.sitBlend < 0.2) {
      const faceWorldYaw = Math.atan2(faceTargetPos[0] - st.x, faceTargetPos[1] - st.z);
      let faceRelYaw = faceWorldYaw - st.rotationY;
      while (faceRelYaw > Math.PI) faceRelYaw -= Math.PI * 2;
      while (faceRelYaw < -Math.PI) faceRelYaw += Math.PI * 2;
      if (Math.abs(faceRelYaw) > 0.02) {
        const turnWindow = st.activeAction === "pick_up" || st.activeAction === "put_down"
          ? Math.max(0.08, Math.min(0.35, (st.actionTransferProgress ?? 0.5) * 0.7))
          : 1 / 3;
        st.rotationY = lerpAngle(st.rotationY, faceWorldYaw, smoothstep(clamp01(st.actionProgress / turnWindow)));
      }
    }

    if (targetPos) {
      const worldYaw = Math.atan2(targetPos[0] - st.x, targetPos[1] - st.z);
      let relYaw = worldYaw - st.rotationY;
      while (relYaw > Math.PI) relYaw -= Math.PI * 2;
      while (relYaw < -Math.PI) relYaw += Math.PI * 2;
      st.lookAtYaw = Math.max(-0.85, Math.min(0.85, relYaw));
      if (["hand_over", "pick_up", "put_down", ...TARGETED_LOOK_ACTIONS].includes(st.activeAction)) {
        st.lookAtYaw = Math.max(-0.6, Math.min(0.6, relYaw));
      }
    } else if (actor.lookAt === "left") {
      st.lookAtYaw = -0.45;
    } else if (actor.lookAt === "right") {
      st.lookAtYaw = 0.45;
    } else if (
      actor.lookAt !== "camera" &&
      actorStates.size >= 2 &&
      !st.isWalking &&
      !st.ridingVehicle &&
      !["knockback", "fall_down", "hit_launch", "pushed", "dragged", "zombie_walk"].includes(st.activeAction || st.pose)
    ) {
      // Auto Look-At: glance naturally toward an active or nearest peer actor
      let bestPeer = null;
      let bestScore = Infinity;
      for (const [peerId, peer] of actorStates.entries()) {
        if (peerId === actorId) continue;
        const d = Math.hypot(peer.x - st.x, peer.z - st.z);
        const activeBonus = peer.activeAction ? -2.0 : 0;
        const score = d + activeBonus;
        if (score < bestScore) {
          bestScore = score;
          bestPeer = peer;
        }
      }
      if (bestPeer && Math.hypot(bestPeer.x - st.x, bestPeer.z - st.z) > 0.2) {
        const worldYaw = Math.atan2(bestPeer.x - st.x, bestPeer.z - st.z);
        let relYaw = worldYaw - st.rotationY;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        st.lookAtYaw = Math.max(-0.38, Math.min(0.38, relYaw * 0.48));
      }
    }
  }

  // 6. Receiver visual gesture during hand_over
  for (const [actorId, st] of actorStates.entries()) {
    if (st.activeAction === "hand_over" && st.activeTarget && actorStates.has(st.activeTarget)) {
      const recv = actorStates.get(st.activeTarget);
      if (!recv.activeAction) {
        recv.activeAction = "receive";
        recv.actionProgress = st.actionProgress;
      }
    }
  }

  for (const item of itemStates.values()) {
    const base = actorBasePlacements.get(item.owner);
    item.attachedHand = item.owner ? getActorHoldHand(base?.actor, base?.x) : null;
  }
  return { actorStates, doorAngles, propStates, itemStates, preconditionErrors };
}

/**
 * Snapshot the exact end-of-shot state (at progress=1.0) to feed into the next shot
 * when `nextShot.continuity === "continue"`.
 */
export function buildShotEndSnapshot(solved) {
  const actors = new Map();
  for (const [id, st] of solved.actorStates.entries()) {
    actors.set(id, {
      x: st.x,
      y: st.y,
      z: st.z,
      rotationY: st.rotationY,
      sitBlend: st.sitBlend,
      seatHeight: st.seatHeight,
      seatedOn: st.seatedOn,
      seatSlot: st.seatSlot,
      pose: st.pose,
    });
  }
  const doors = new Map(solved.doorAngles.entries());
  const props = new Map();
  if (solved.propStates) {
    for (const [pid, pst] of solved.propStates.entries()) {
      props.set(pid, { ...pst });
    }
  }
  const items = new Map();
  for (const [id, it] of solved.itemStates.entries()) {
    items.set(id, {
      id: it.id,
      type: it.type,
      owner: it.owner,
      restPos: [...it.restPos],
      scale: it.scale,
    });
  }
  return { actors, doors, props, items };
}
