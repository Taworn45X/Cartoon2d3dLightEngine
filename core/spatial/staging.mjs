/**
 * Poka-Yoke Spatial Guardrails & Auto-Staging Engine (`core/spatial/staging.mjs`).
 *
 * Single source of truth shared by:
 * - Runtime interaction solver (`styles/3d-diorama/interactions.js`)
 * - 2din3dland engine (`styles/2din3dland/engine.js`)
 * - Spatial composition QA (`core/qa/composition.mjs`)
 * - Storyboard validator & auto-fixer (`core/qa/validate.mjs`)
 */

import { getStageNavMap, clampToWalkable } from "./navmap.mjs";

export const ARCHITECTURE_PROP_TYPES = new Set([
  "house",
  "building",
  "apartment",
  "shopfront",
  "tree",
  "streetlamp",
]);

export const VEHICLE_PROP_TYPES = new Set([
  "civic_car",
  "dek_waen_moto",
  "racing_pickup",
  "car",
]);

export const SEATABLE_PROP_TYPES = new Set([
  "sofa",
  "chair",
  "bench",
  "bed",
  "hospital_bed",
]);

export const VALID_STAGING_PRESETS = Object.freeze([
  "dialogue",
  "argue",
  "chase",
  "walk_together",
  "confront",
  "sit_talk",
  "inspect",
  "hand_over",
  "spill",
  "pass_by",
  "campfire_circle",
  "ots_dialogue",
  "foreground_stalk",
]);

const STAGING_PRESET_SET = new Set(VALID_STAGING_PRESETS);

/**
 * Returns true if the stage already has built-in world/room geometry
 * (everything except bare `"pedestal"` and `"studio_stage"`).
 */
export function isPrebuiltWorldStage(stageName) {
  return Boolean(stageName && stageName !== "pedestal" && stageName !== "studio_stage");
}

/**
 * Returns true if spawning a macro architecture prop (`house`, `building`, `tree`, etc.)
 * on `stageName` is forbidden because the stage already has its own world/road layout.
 */
export function isArchitecturePropForbiddenOnStage(stageName, propType) {
  return Boolean(propType && ARCHITECTURE_PROP_TYPES.has(propType) && isPrebuiltWorldStage(stageName));
}

/**
 * Check if a static prop overlaps any active road lane in the stage's Spatial NavMap.
 * Vehicles (`civic_car`, `dek_waen_moto`, `racing_pickup`, `car`) are allowed on roads.
 */
export function isPropOnRoad(stageName, propType, x, z, halfW = 0.6, halfD = 0.6) {
  if (!stageName || !Number.isFinite(x) || !Number.isFinite(z)) {
    return { onRoad: false };
  }
  if (propType && VEHICLE_PROP_TYPES.has(propType)) {
    return { onRoad: false };
  }
  const navMap = getStageNavMap(stageName);
  const lanes = navMap?.roadLanes;
  if (!Array.isArray(lanes) || lanes.length === 0) {
    return { onRoad: false };
  }

  for (const lane of lanes) {
    const axis = lane.axis === "x" ? "x" : "z";
    const laneCenter = Number(lane.center ?? (axis === "z" ? lane.x : lane.z) ?? 0);
    const laneHalfW = Number(lane.width ?? 3.6) * 0.5;
    const minSpan = Number(lane.minSpan ?? (axis === "z" ? lane.zMin : lane.xMin) ?? -40);
    const maxSpan = Number(lane.maxSpan ?? (axis === "z" ? lane.zMax : lane.xMax) ?? 20);

    if (axis === "z") {
      if (
        Math.abs(x - laneCenter) < laneHalfW + halfW &&
        z + halfD > minSpan &&
        z - halfD < maxSpan
      ) {
        return {
          onRoad: true,
          reason: `Prop "${propType || "prop"}" at (${x.toFixed(2)}, ${z.toFixed(2)}) sits on road lane "${lane.id}" (x=${laneCenter}±${laneHalfW.toFixed(2)}).`,
        };
      }
    } else {
      if (
        Math.abs(z - laneCenter) < laneHalfW + halfD &&
        x + halfW > minSpan &&
        x - halfW < maxSpan
      ) {
        return {
          onRoad: true,
          reason: `Prop "${propType || "prop"}" at (${x.toFixed(2)}, ${z.toFixed(2)}) sits on road lane "${lane.id}" (z=${laneCenter}±${laneHalfW.toFixed(2)}).`,
        };
      }
    }
  }
  return { onRoad: false };
}

/**
 * Nudge a prop off any active road lane onto the roadside/yard.
 */
export function nudgePropOffRoad(stageName, propType, x, z, halfW = 0.6, halfD = 0.6) {
  const check = isPropOnRoad(stageName, propType, x, z, halfW, halfD);
  if (!check.onRoad) return { nudged: false, x, z };
  const navMap = getStageNavMap(stageName);
  const lanes = navMap?.roadLanes || [];
  let nx = Number(x ?? 0);
  let nz = Number(z ?? 0);
  for (const lane of lanes) {
    const axis = lane.axis === "x" ? "x" : "z";
    const laneCenter = Number(lane.center ?? (axis === "z" ? lane.x : lane.z) ?? 0);
    const laneHalfW = Number(lane.width ?? 3.6) * 0.5;
    if (axis === "z") {
      if (Math.abs(nx - laneCenter) < laneHalfW + halfW) {
        const sign = nx >= laneCenter ? 1 : -1;
        nx = +(laneCenter + sign * (laneHalfW + halfW + 0.35)).toFixed(2);
      }
    } else {
      if (Math.abs(nz - laneCenter) < laneHalfW + halfD) {
        const sign = nz >= laneCenter ? 1 : -1;
        nz = +(laneCenter + sign * (laneHalfW + halfD + 0.35)).toFixed(2);
      }
    }
  }
  return { nudged: nx !== x || nz !== z, x: nx, z: nz, reason: check.reason };
}

function actorSlotBaseX(actor, idx, total) {
  if (typeof actor?.x === "number" && Number.isFinite(actor.x)) return actor.x;
  if (actor?.at === "left") return -1.2;
  if (actor?.at === "right") return 1.2;
  if (actor?.at === "center") return 0;
  if (total === 2) return idx === 0 ? -1.05 : 1.05;
  if (total === 3) return idx === 0 ? -1.55 : idx === 1 ? 0 : 1.55;
  return 0;
}

function actorSlotBaseZ(actor, idx) {
  if (typeof actor?.z === "number" && Number.isFinite(actor.z)) return actor.z;
  return 0.55 + (idx % 2) * 0.18;
}

function hasExplicitMotion(actor) {
  return Boolean(
    (Array.isArray(actor?.sequence) && actor.sequence.length > 0) ||
    actor?.action ||
    Array.isArray(actor?.from) ||
    Array.isArray(actor?.to)
  );
}

const NARROW_INDOOR_STAGES = new Set(["corridor", "haunted_corridor", "elevator_interior", "elevator_lobby", "bathroom"]);
const INDOOR_ROOM_STAGES = new Set([
  "room", "bedroom", "living_room", "kitchen", "classroom", "cafe_shop",
  "hospital_room", "detective_office", "office", "library",
  "convenience_store", "police_station", "attic", "basement",
]);

function clampVec2(pt, navMap, stageName = null) {
  let x = Number(pt?.[0] ?? 0);
  let z = Number(pt?.[1] ?? 0);
  if (navMap) {
    const [cx, cz] = clampToWalkable(x, z, navMap);
    x = cx;
    z = cz;
  }
  if (stageName && NARROW_INDOOR_STAGES.has(stageName)) {
    x = Math.max(-1.95, Math.min(1.95, x));
  } else if (stageName && INDOOR_ROOM_STAGES.has(stageName)) {
    x = Math.max(-2.75, Math.min(2.75, x));
  }
  return [+x.toFixed(3), +z.toFixed(3)];
}

/**
 * Expand high-level `shot.staging` choreography, upgrade static `pose: "running"/"walking"`
 * into real locomotion, and apply natural social facing so multi-actor shots interact
 * instead of standing in a row staring at the camera.
 *
 * Pure & non-mutating: returns `{ actors, props, items, camera, applied }`.
 */
export function expandShotStaging(shot, opts = {}) {
  const rawActors = Array.isArray(shot?.actors) ? shot.actors : [];
  const rawProps = Array.isArray(shot?.props) ? shot.props : [];
  const rawItems = Array.isArray(shot?.items) ? shot.items : [];

  const actors = rawActors.map((a) => (a && typeof a === "object" ? { ...a } : a));
  const props = rawProps.map((p) => (p && typeof p === "object" ? { ...p } : p));
  const items = rawItems.map((it) => (it && typeof it === "object" ? { ...it } : it));
  let camera = shot?.camera;
  let cameraBeats = Array.isArray(shot?.cameraBeats) ? shot.cameraBeats : undefined;
  let applied = false;

  if (actors.length === 0) {
    return { actors, props, items, camera, cameraBeats, applied };
  }

  const stageName = opts.stageName || shot?.scene || null;
  const navMap = stageName ? getStageNavMap(stageName) : null;
  const staging = typeof shot?.staging === "string" && STAGING_PRESET_SET.has(shot.staging)
    ? shot.staging
    : null;
  const isContinue = shot?.continuity === "continue";

  if (staging && !isContinue) {
    applied = true;
    const total = actors.length;
    const is2dIn3d = opts.style === "2din3dland";
    const fgZ = is2dIn3d ? 0.95 : 0.68;
    const bgZ = is2dIn3d ? 0.25 : 0.54;

    if (staging === "dialogue") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a) || a.x !== undefined || a.z !== undefined) return;
        if (total === 1) {
          a.x = 0;
          a.z = 0.65;
        } else if (total === 2) {
          a.x = i === 0 ? -1.02 : 1.02;
          a.z = i === 0 ? fgZ : bgZ;
          if (!a.facing) a.facing = i === 0 ? "three-quarter-right" : "three-quarter-left";
        } else {
          const xs = [-1.52, 0, 1.52];
          const zs = is2dIn3d ? [0.95, 0.25, 0.85] : [0.78, 0.30, 0.72];
          a.x = xs[i] ?? (i - (total - 1) * 0.5) * 1.35;
          a.z = zs[i] ?? (i % 2 === 0 ? fgZ : bgZ);
          if (!a.facing) a.facing = i === 0 ? "three-quarter-right" : "three-quarter-left";
        }
      });
      if (!camera || camera === "static") camera = "slow-push";
      if (!cameraBeats && total >= 2) {
        cameraBeats = [
          { at: 0, camera: camera || "wide-establish" },
          { at: 0.52, camera: "close-left", dur: 0.18 },
        ];
      }
    } else if (staging === "argue") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        if (i === 0) {
          if (a.x === undefined) a.x = -0.78;
          if (a.z === undefined) a.z = fgZ;
          if (!a.facing) a.facing = "three-quarter-right";
          if (!a.pose) a.pose = "pointing";
          if (!a.expression) a.expression = "angry";
          a.sequence = [
            {
              action: "walk",
              from: [-1.18, a.z],
              to: [-0.75, a.z],
              start: 0.04,
              end: 0.36,
              pose: "pointing",
              faceEnd: 0.38,
            },
          ];
        } else {
          if (a.x === undefined) a.x = 0.78 + (i - 1) * 0.9;
          if (a.z === undefined) a.z = bgZ - (i - 1) * 0.14;
          if (!a.facing) a.facing = "three-quarter-left";
          if (!a.expression) a.expression = "surprised";
        }
      });
      if (!camera || camera === "static") camera = "slow-push";
      if (!cameraBeats && total >= 2) {
        cameraBeats = [
          { at: 0, camera: camera || "wide-establish" },
          { at: 0.42, camera: "close-up", dur: 0.28 },
        ];
      }
    } else if (staging === "chase") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        if (i === 0) {
          const fromPt = clampVec2([-2.3, 0.55], navMap, stageName);
          const toPt = clampVec2([2.3, 0.55], navMap, stageName);
          a.x = fromPt[0];
          a.z = fromPt[1];
          a.action = "run";
          a.actionStart = 0;
          a.actionEnd = 1;
          a.from = fromPt;
          a.to = toPt;
          if (!a.facing) a.facing = "right";
        } else {
          const zRow = 0.85 + (i - 1) * 0.35;
          const fromPt = clampVec2([-3.5 - (i - 1) * 0.8, zRow], navMap, stageName);
          const toPt = clampVec2([1.1 - (i - 1) * 0.6, zRow], navMap, stageName);
          a.x = fromPt[0];
          a.z = fromPt[1];
          a.action = "run";
          a.actionStart = 0;
          a.actionEnd = 1;
          a.from = fromPt;
          a.to = toPt;
          if (!a.facing) a.facing = "right";
        }
      });
    } else if (staging === "walk_together") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        const zRow = 0.35 + i * 0.65;
        const fromPt = clampVec2([-2.1 - i * 1.35, zRow], navMap, stageName);
        const toPt = clampVec2([1.9 - i * 1.35, zRow], navMap, stageName);
        a.x = fromPt[0];
        a.z = fromPt[1];
        a.action = "walk";
        a.actionStart = 0;
        a.actionEnd = 1;
        a.from = fromPt;
        a.to = toPt;
        if (!a.facing) a.facing = "right";
      });
    } else if (staging === "confront") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        if (i === 0) {
          const fromPt = clampVec2([-2.3, fgZ], navMap, stageName);
          const toPt = clampVec2([-0.75, fgZ], navMap, stageName);
          a.x = fromPt[0];
          a.z = fromPt[1];
          a.action = "walk";
          a.actionStart = 0;
          a.actionEnd = 0.52;
          a.from = fromPt;
          a.to = toPt;
          a.faceEnd = 0.38;
          if (!a.facing) a.facing = "three-quarter-right";
          if (!a.pose) a.pose = "pointing";
        } else {
          if (a.x === undefined) a.x = 0.75 + (i - 1) * 0.9;
          if (a.z === undefined) a.z = bgZ - (i - 1) * 0.14;
          if (!a.facing) a.facing = "three-quarter-left";
          if (!a.expression) a.expression = "surprised";
        }
      });
      if (!camera || camera === "static") camera = "slow-push";
      if (!cameraBeats && total >= 2) {
        cameraBeats = [
          { at: 0, camera: camera || "slow-push" },
          { at: 0.58, camera: "close-up", dur: 0.16 },
        ];
      }
    } else if (staging === "sit_talk") {
      const seatProp = props.find((p) => SEATABLE_PROP_TYPES.has(p?.type));
      const seatPropId = seatProp ? (seatProp.id || seatProp.type) : null;
      if (seatProp && !seatProp.id) seatProp.id = seatPropId;
      const slots = ["left", "right", "center"];
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        if (seatPropId) {
          if (a.x === undefined) a.x = total === 1 ? 0 : i === 0 ? -1.1 : 1.1;
          if (a.z === undefined) a.z = 0.65;
          a.action = "sit_talk";
          a.seatOn = seatPropId;
          a.seatSlot = slots[i] || "center";
          if (!a.facing) a.facing = i === 0 ? "three-quarter-right" : "three-quarter-left";
        } else if (stageName === "living_room") {
          a.pose = "sitting";
          if (a.x === undefined) a.x = total === 1 ? 0 : i === 0 ? -0.62 : 0.62;
          if (a.z === undefined) a.z = -1.48;
          if (!a.facing) a.facing = i === 0 ? "three-quarter-right" : "three-quarter-left";
        } else {
          a.pose = "sitting";
          if (a.x === undefined) a.x = total === 1 ? 0 : i === 0 ? -0.85 : 0.85;
          if (a.z === undefined) a.z = 0.55;
          if (!a.facing) a.facing = i === 0 ? "three-quarter-right" : "three-quarter-left";
        }
      });
    } else if (staging === "inspect") {
      const toPt = (stageName === "living_room" || stageName === "room") ? [-1.35, -1.65] : [-1.1, -0.8];
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        if (i === 0) {
          a.action = "walk";
          a.actionStart = 0;
          a.actionEnd = 0.48;
          a.from = [-0.45, 0.7];
          a.to = toPt;
          a.faceEnd = 0.45;
          if (!a.facing) a.facing = "back";
          if (!a.pose) a.pose = "pointing";
        } else {
          if (a.x === undefined) a.x = 0.65 + (i - 1) * 0.85;
          if (a.z === undefined) a.z = 0.25 - (i - 1) * 0.14;
          if (!a.facing) a.facing = "three-quarter-left";
          if (!a.lookAt) a.lookAt = "left";
          if (!a.expression) a.expression = "curious";
        }
      });
      if (!camera || camera === "static") camera = "slow-push";
    } else if (staging === "hand_over") {
      const receiver = actors[1];
      const receiverId = receiver ? (receiver.id || receiver.cast || "actor-1") : null;
      if (receiver && !receiver.id) receiver.id = receiverId;
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        if (i === 0) {
          const aid = a.id || a.cast || "actor-0";
          if (!a.id) a.id = aid;
          let itemObj = items[0]?.id || null;
          if (!itemObj && a.hold && items.length === 0) {
            itemObj = "staged_item_0";
            items.push({ id: itemObj, type: a.hold, owner: aid });
          }
          if (itemObj) {
            delete a.hold;
          }
          a.x = -1.55;
          a.z = 0.68;
          if (!a.facing) a.facing = "three-quarter-right";
          const steps = [
            { action: "walk", from: [-1.55, 0.68], to: [-0.60, 0.68], start: 0, end: 0.38, faceEnd: 0.38 },
          ];
          if (receiverId && itemObj) {
            steps.push({
              action: "hand_over",
              target: receiverId,
              object: itemObj,
              start: 0.4,
              end: 0.92,
            });
          } else {
            steps.push({ action: "hand_over", target: receiverId || undefined, start: 0.4, end: 0.92 });
          }
          a.sequence = steps;
        } else if (i === 1) {
          if (a.x === undefined) a.x = 0.62;
          if (a.z === undefined) a.z = 0.54;
          if (!a.facing) a.facing = "three-quarter-left";
        }
      });
      if (!cameraBeats && total >= 2) {
        cameraBeats = [
          { at: 0, camera: camera || "wide-establish" },
          { at: 0.40, camera: "insert", dur: 0.34 },
        ];
      }
    } else if (staging === "spill") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        if (i === 0) {
          a.x = -1.5;
          a.z = 0.68;
          if (!a.facing) a.facing = "three-quarter-right";
          a.sequence = [
            { action: "walk", from: [-1.5, 0.68], to: [-0.52, 0.68], start: 0, end: 0.35, faceEnd: 0.38 },
            { action: "drop_spill", start: 0.35, end: 0.95 },
          ];
        } else {
          if (a.x === undefined) a.x = 0.78 + (i - 1) * 0.9;
          if (a.z === undefined) a.z = 0.54 - (i - 1) * 0.14;
          if (!a.facing) a.facing = "three-quarter-left";
          if (!a.expression) a.expression = "shock";
        }
      });
      if (!cameraBeats && total >= 2) {
        cameraBeats = [
          { at: 0, camera: camera || "slow-push" },
          { at: 0.42, camera: "jolt", cut: true },
        ];
      }
    } else if (staging === "pass_by") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a)) return;
        const goRight = i % 2 === 0;
        const zRow = goRight ? 0.35 + Math.floor(i / 2) * 0.3 : 1.05 + Math.floor(i / 2) * 0.3;
        const fromPt = clampVec2([goRight ? -2.2 : 2.2, zRow], navMap, stageName);
        const toPt = clampVec2([goRight ? 2.2 : -2.2, zRow], navMap, stageName);
        a.x = fromPt[0];
        a.z = fromPt[1];
        a.action = "walk";
        a.actionStart = 0;
        a.actionEnd = 1;
        a.from = fromPt;
        a.to = toPt;
        if (!a.facing) a.facing = goRight ? "right" : "left";
      });
    } else if (staging === "campfire_circle") {
      const centerZ = 0.35;
      const xs = [-1.15, 1.15, 0.0];
      const zs = [1.55, 0.25, -0.95];
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a) || a.x !== undefined || a.z !== undefined) return;
        if (i < xs.length) {
          a.x = xs[i];
          a.z = zs[i];
        } else {
          const angle = Math.PI + (i / Math.max(1, total - 1)) * Math.PI;
          a.x = +(Math.cos(angle) * 1.15).toFixed(2);
          a.z = +(centerZ + Math.sin(angle) * 1.25).toFixed(2);
        }
        if (!a.facing) {
          if (a.x < -0.25) a.facing = "three-quarter-right";
          else if (a.x > 0.25) a.facing = "three-quarter-left";
          else a.facing = a.z < centerZ ? "front" : "back-3q";
        }
      });
      if (!camera || camera === "static") camera = "slow-push";
    } else if (staging === "ots_dialogue") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a) || a.x !== undefined || a.z !== undefined) return;
        if (i === 0) {
          a.x = -0.95;
          a.z = 1.95;
          if (!a.facing) a.facing = "back-3q";
        } else {
          a.x = +(0.52 + (i - 1) * 0.72).toFixed(2);
          a.z = +(-0.35 - (i - 1) * 0.35).toFixed(2);
          if (!a.facing) a.facing = "three-quarter-left";
        }
      });
      if (!camera || camera === "static") camera = "ots-foreground-left";
      if (!cameraBeats && total >= 2) {
        cameraBeats = [
          { at: 0, camera: camera || "ots-foreground-left" },
          { at: 0.55, camera: "ots-foreground-right", dur: 0.2 },
        ];
      }
    } else if (staging === "foreground_stalk") {
      actors.forEach((a, i) => {
        if (hasExplicitMotion(a) || a.x !== undefined || a.z !== undefined) return;
        if (i === 0) {
          a.x = -0.82;
          a.z = 2.05;
          if (!a.facing) a.facing = "back-3q";
        } else {
          a.x = +(0.45 + (i - 1) * 0.7).toFixed(2);
          a.z = +(-1.10 - (i - 1) * 0.35).toFixed(2);
          if (!a.facing) a.facing = "three-quarter-left";
        }
      });
      if (!camera || camera === "static") camera = "low-angle-hero";
    }
  }

  // Anti-static locomotion upgrade: never let pose "running"/"walking" run in place without coordinates
  if (!isContinue) {
    actors.forEach((a, i) => {
      if (!a || typeof a !== "object") return;
      if ((a.pose === "running" || a.pose === "walking") && !hasExplicitMotion(a)) {
        const bx = actorSlotBaseX(a, i, actors.length);
        const bz = actorSlotBaseZ(a, i);
        const dir = a.facing === "left" ? -1 : 1;
        const fromPt = clampVec2([bx - dir * 1.5, bz], navMap, stageName);
        const toPt = clampVec2([bx + dir * 1.5, bz], navMap, stageName);
        a.action = a.pose === "running" ? "run" : "walk";
        a.actionStart = 0;
        a.actionEnd = 1;
        a.from = fromPt;
        a.to = toPt;
        if (!a.facing) a.facing = dir > 0 ? "right" : "left";
        applied = true;
      }
    });
  }

  // Auto-social facing: in 2din3dland or staged shots, 2+ actors face each other unless explicitly overridden
  const enableAutoFace = opts.autoFace !== false && (Boolean(staging) || opts.style === "2din3dland");
  if (enableAutoFace && actors.length >= 2) {
    const mid = actors.length / 2;
    actors.forEach((a, i) => {
      if (!a || typeof a !== "object") return;
      if (a.facing || a.lookAt === "camera") return;
      if (a.action === "ride_moto" || a.action === "drive_car") return;
      if (a.pose === "ride_moto" || a.pose === "drive_car") return;
      a.facing = i < mid ? "three-quarter-right" : "three-quarter-left";
      applied = true;
    });
  }

  return { actors, props, items, camera, cameraBeats, applied };
}

export const SCENE_WORLD_FAMILIES = Object.freeze({
  urban_building: new Set([
    "corridor", "haunted_corridor", "elevator_lobby", "elevator_interior", "office",
    "detective_office", "hospital_room", "police_station", "rooftop", "street", "alley",
    "city_skyline", "city_welcome_sign", "convenience_store", "cafe_shop",
    "bedroom", "bathroom", "living_room", "kitchen", "room",
    "checkpoint_gate", "hotel_lobby", "night_bus_stop", "security_room",
    "supermarket_aisle", "street_food_cart",
  ]),
  home_indoor: new Set([
    "living_room", "bedroom", "bathroom", "kitchen", "room", "attic", "basement",
    "corridor", "street", "park",
  ]),
  isaan_rural: new Set([
    "isaan_village", "isaan_rice_field", "isaan_road", "isaan_welcome_sign",
    "haunted_house_isaan", "mor_lam_stage", "thai_market", "provincial_town",
    "forest", "forest_camp",
  ]),
  school_campus: new Set([
    "classroom", "library", "rmuti_campus", "corridor", "park",
    "thai_market", "cafe_shop", "street",
  ]),
  town_market: new Set([
    "cafe_shop", "thai_market", "convenience_store", "street", "alley",
    "town_square", "provincial_town", "park", "living_room",
    "street_food_cart", "supermarket_aisle", "night_bus_stop",
  ]),
  nature_outdoor: new Set([
    "forest", "forest_camp", "park", "beach", "isaan_rice_field", "isaan_road",
  ]),
  food_explainer: new Set([
    "food_factory", "science_lab", "supermarket_aisle", "street_food_cart",
    "microscope_view", "kitchen", "convenience_store", "thai_market", "cafe_shop",
  ]),
  rules_thriller: new Set([
    "checkpoint_gate", "hotel_lobby", "night_bus_stop", "security_room",
    "street", "alley", "corridor", "haunted_corridor", "police_station",
    "city_welcome_sign", "town_square",
  ]),
});

const KNOWN_WORLD_SCENES = new Set(
  Object.values(SCENE_WORLD_FAMILIES).flatMap((set) => [...set])
);

export function areScenesWorldCompatible(sceneA, sceneB) {
  if (!sceneA || !sceneB || sceneA === sceneB) return true;
  if (sceneA === "studio_stage" || sceneA === "pedestal" || sceneB === "studio_stage" || sceneB === "pedestal") {
    return true;
  }
  if (!KNOWN_WORLD_SCENES.has(sceneA) || !KNOWN_WORLD_SCENES.has(sceneB)) return true;
  for (const familySet of Object.values(SCENE_WORLD_FAMILIES)) {
    if (familySet.has(sceneA) && familySet.has(sceneB)) return true;
  }
  return false;
}

export function suggestCompatibleScene(prevScene, badScene) {
  if (!prevScene) return badScene || "living_room";
  const compatible = new Set();
  for (const familySet of Object.values(SCENE_WORLD_FAMILIES)) {
    if (familySet.has(prevScene)) {
      for (const s of familySet) compatible.add(s);
    }
  }
  if (compatible.size === 0) return prevScene;
  if (badScene && compatible.has(badScene)) return badScene;
  if (badScene && badScene.includes("haunted") && compatible.has("haunted_corridor")) return "haunted_corridor";
  if (badScene && badScene.includes("house") && compatible.has("living_room")) return "living_room";
  if (badScene && badScene.includes("village") && compatible.has("street")) return "street";
  if (badScene && badScene.includes("street") && compatible.has("isaan_road")) return "isaan_road";
  return prevScene;
}
