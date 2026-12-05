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

export const FURNITURE_SEAT_ANCHORS = Object.freeze({
  chair: { y: 0.5, z: 0.04, slots: { left: 0, center: 0, right: 0 } },
  sofa: { y: 0.49, z: 0.14, slots: { left: -0.44, center: 0, right: 0.44 } },
  bench: { y: 0.5, z: 0.08, slots: { left: -0.42, center: 0, right: 0.42 } },
  bed: { y: 0.51, z: 0.22, slots: { left: -0.32, center: 0, right: 0.32 } },
  hospital_bed: { y: 0.75, z: 0.22, slots: { left: 0, center: 0, right: 0 } },
});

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
      to = [basePlacement.x, basePlacement.z];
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
export function resolveShotInputs(shot, prevResolved = null) {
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
  const actors = Array.isArray(shot?.actors)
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
  return { useCarry, props, actors, carryOver };
}

/**
 * Pure evaluation of a single actor's locomotion, facing, sit/stand blend, and door triggers at `evalP`.
 */
function evaluateActorAt(actorId, base, steps, shot, propPlacements, actorBasePlacements, carryOver, evalP, doorAngles = null, preconditionErrors = null) {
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
  let activePose = actor.pose || shot?.pose || init.pose || "idle";
  let activeTarget = null;
  let activeObject = null;

  // If first step is walk/walk_in with explicit `from` or approach_walk/approach_run and no carryOver position, start at `from` (or deep background z = -3.4)
  const firstWalk = steps.find(
    (s) =>
      ((s.type === "walk" || s.type === "walk_in") && s.from) ||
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

    // Locomotion: walk / walk_in (supports multi-segment waypoints!)
    if (st.type === "walk" || st.type === "walk_in") {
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
      const polyline = [startPt, ...(st.waypoints || []), endPt];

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

    // pick_up / hand_over / put_down / hold / look_at
    if (evalP >= st.start && evalP <= st.end) {
      activeAction = st.type;
      actionProgress = clamp01((evalP - st.start) / (st.end - st.start));
      activeTarget = st.target;
      activeObject = st.object;
      if (st.pose) activePose = st.pose;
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
    pose: activePose,
    sitBlend,
    seatHeight,
    seatedOn,
    seatSlot,
    activeTarget,
    activeObject,
    lookAtYaw: 0,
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
  const itemStates = new Map();
  const preconditionErrors = [];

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
      preconditionErrors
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
    if (p < ev.at) continue;
    const it = itemStates.get(ev.itemId);
    if (!it) continue;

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
      let targetPos = null;
      if (ev.step.onProp && propPlacements.has(ev.step.onProp)) {
        const pl = propPlacements.get(ev.step.onProp);
        const surf = getPropSurfacePoint(pl, pl.rendererType);
        targetPos = [surf.x, surf.y, surf.z];
      } else if (ev.step.placePos) {
        targetPos = [Number(ev.step.placePos[0]), Number(ev.step.placePos[1] ?? 0), Number(ev.step.placePos[2])];
      } else {
        const ax = actorAtEv ? actorAtEv.x : 0;
        const az = actorAtEv ? actorAtEv.z : 0;
        const yaw = actorAtEv ? actorAtEv.rotationY : 0;
        targetPos = [+(ax + Math.sin(yaw) * 0.35).toFixed(4), 0, +(az + Math.cos(yaw) * 0.35).toFixed(4)];
      }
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
    }
  }

  // 5. Resolve world-space lookAt yaw & smooth facing toward interaction targets
  for (const [actorId, st] of actorStates.entries()) {
    const actor = actorBasePlacements.get(actorId).actor;
    const targetId =
      actor.lookAtTarget ||
      (st.activeAction === "look_at" ? st.activeTarget : null) ||
      (st.activeAction === "hand_over" ? st.activeTarget : null) ||
      (st.activeAction === "pick_up" ? st.activeObject : null) ||
      (st.activeAction === "put_down" ? st.activeTarget : null);

    let targetPos = null;
    if (targetId) {
      if (actorStates.has(targetId)) {
        const a = actorStates.get(targetId);
        targetPos = [a.x, a.z];
      } else if (propPlacements.has(targetId)) {
        const pr = propPlacements.get(targetId);
        targetPos = [pr.x, pr.z];
      } else if (itemStates.has(targetId)) {
        const it = itemStates.get(targetId);
        targetPos = [it.restPos[0], it.restPos[2]];
      }
    }

    if (targetPos) {
      const worldYaw = Math.atan2(targetPos[0] - st.x, targetPos[1] - st.z);
      let relYaw = worldYaw - st.rotationY;
      while (relYaw > Math.PI) relYaw -= Math.PI * 2;
      while (relYaw < -Math.PI) relYaw += Math.PI * 2;
      st.lookAtYaw = Math.max(-0.85, Math.min(0.85, relYaw));
      if ((st.activeAction === "hand_over" || st.activeAction === "pick_up") && Math.abs(relYaw) > 0.35 && st.sitBlend < 0.2) {
        st.rotationY = lerpAngle(st.rotationY, worldYaw, smoothstep(clamp01(st.actionProgress * 2)));
        st.lookAtYaw = Math.max(-0.6, Math.min(0.6, worldYaw - st.rotationY));
      }
    } else if (actor.lookAt === "left") {
      st.lookAtYaw = -0.45;
    } else if (actor.lookAt === "right") {
      st.lookAtYaw = 0.45;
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
  return { actorStates, doorAngles, itemStates, preconditionErrors };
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
  return { actors, doors, items };
}
