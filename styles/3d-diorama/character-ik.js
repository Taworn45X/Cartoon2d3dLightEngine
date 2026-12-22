/**
 * Universal Target-Based Character Arm IK for `3d-diorama` & `2din3dland`.
 *
 * Kept Three.js-import-free so both Node unit tests and browser renderers can
 * evaluate exact analytical 2-bone arm IK, mechanism socket targeting, and
 * crank-handle orbital synchronization deterministically.
 */

import { getMechanismSockets, evaluateRotatorAngle } from "./explainer-props.js";

export const IK_ACTION_NAMES = Object.freeze([
  "point_at",
  "grab_hold",
  "crank_target",
]);

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, 0, 1) : 0;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function toVec3(v) {
  if (Array.isArray(v)) {
    return [Number(v[0] ?? 0), Number(v[1] ?? 0), Number(v[2] ?? 0)];
  }
  if (v && typeof v === "object") {
    return [Number(v.x ?? 0), Number(v.y ?? 0), Number(v.z ?? 0)];
  }
  return [0, 0, 0];
}

function resolveScaleVec(scaleSpec) {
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

/**
 * Analytical law-of-cosines 2-bone arm IK solver.
 * Assumes resting character arm hangs downward along `-Y`, forward is `+Z`, right is `+X`,
 * negative `shoulderRotX` pitches forward/up, positive `shoulderRotZ` abducts toward `+X`,
 * and negative `elbowRotX` bends forearm forward/up.
 *
 * Gracefully clamps targets exceeding `upperLen + lowerLen` so arms never detach.
 */
export function solveTwoBoneArmIK(
  shoulderPos,
  targetPos,
  upperLen = 0.28,
  lowerLen = 0.26,
  side = "right"
) {
  const [sx, sy, sz] = toVec3(shoulderPos);
  const [tx, ty, tz] = toVec3(targetPos);
  const L1 = Math.max(0.05, Number.isFinite(Number(upperLen)) ? Number(upperLen) : 0.28);
  const L2 = Math.max(0.05, Number.isFinite(Number(lowerLen)) ? Number(lowerLen) : 0.26);

  const dx = tx - sx;
  const dy = ty - sy;
  const dz = tz - sz;
  const rawDist = Math.hypot(dx, dy, dz);
  const maxReach = L1 + L2;
  const minReach = Math.abs(L1 - L2) + 1e-4;

  if (rawDist < 1e-6) {
    return {
      shoulderRotX: 0,
      shoulderRotY: 0,
      shoulderRotZ: 0,
      elbowRotX: 0,
      reachRatio: 0,
      aimAngle2D: +(-Math.PI / 2).toFixed(6),
      clamped: true,
      side: side === "left" ? "left" : "right",
    };
  }

  const clamped = rawDist > maxReach || rawDist < minReach;
  const d = clamp(rawDist, minReach, maxReach);
  const reachRatio = +Math.min(1, rawDist / maxReach).toFixed(6);

  // Law of cosines in the arm triangle (L1, L2, d)
  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const cosGamma = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const gamma = Math.acos(cosGamma);
  const elbowBend = Math.PI - gamma;
  const elbowRotX = +(-elbowBend).toFixed(6);

  // Unit vector toward target
  const ux = dx / rawDist;
  const uy = dy / rawDist;
  const uz = dz / rawDist;

  // Orthonormal pole direction pointing downward-back in the arm plane so elbow hangs naturally
  const dotDown = -uy; // dot(uTarget, (0, -1, 0))
  let px = -dotDown * ux;
  let py = -1 - dotDown * uy;
  let pz = -dotDown * uz;
  let pLen = Math.hypot(px, py, pz);
  if (pLen < 1e-5) {
    // Target is nearly colinear with straight-down/up; use +Z forward pole
    px = 0;
    py = 0;
    pz = 1;
    pLen = 1;
  }
  px /= pLen;
  py /= pLen;
  pz /= pLen;

  // Upper-arm unit direction deflected by `alpha` toward pole
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const dirX = cosA * ux + sinA * px;
  const dirY = cosA * uy + sinA * py;
  const dirZ = cosA * uz + sinA * pz;

  // Bend direction in the plane perpendicular to dirUpper, pointing toward uTarget
  // (Notice: -sin(alpha)*uTarget + cos(alpha)*uPerp points opposite to target; +sin(alpha)*uTarget - cos(alpha)*uPerp points toward target!)
  let bx = sinA * ux - cosA * px;
  let by = sinA * uy - cosA * py;
  let bz = sinA * uz - cosA * pz;
  const bLen = Math.hypot(bx, by, bz) || 1;
  bx /= bLen;
  by /= bLen;
  bz /= bLen;

  // Orthonormal shoulder basis: local -Y = dirUpper, local +Z = bendDir, local +X = Y x Z
  const yx = -dirX, yy = -dirY, yz = -dirZ;
  const zx = bx, zy = by, zz = bz;
  const xx = yy * zz - yz * zy;
  const xy = yz * zx - yx * zz;
  const xz = yx * zy - yy * zx;

  // Extract Three.js XYZ Euler angles from basis matrix M = [X | Y | Z]
  // Column 0 = X (m11=xx, m21=xy, m31=xz), Column 1 = Y (m12=yx, m22=yy, m32=yz), Column 2 = Z (m13=zx, m23=zy, m33=zz)
  const syRot = clamp(zx, -1, 1);
  const shoulderRotYVal = Math.asin(syRot);
  let shoulderRotXVal;
  let shoulderRotZVal;
  if (Math.abs(syRot) < 0.99999) {
    shoulderRotXVal = Math.atan2(-zy, zz);
    shoulderRotZVal = Math.atan2(-yx, xx);
  } else {
    shoulderRotXVal = Math.atan2(yz, yy);
    shoulderRotZVal = 0;
  }

  const shoulderRotX = +shoulderRotXVal.toFixed(6);
  const shoulderRotY = +shoulderRotYVal.toFixed(6);
  const shoulderRotZ = +shoulderRotZVal.toFixed(6);
  const aimAngle2D = +Math.atan2(dy, dx).toFixed(6);

  return {
    shoulderRotX,
    shoulderRotY,
    shoulderRotZ,
    elbowRotX,
    reachRatio,
    aimAngle2D,
    clamped,
    side: side === "left" ? "left" : "right",
  };
}

function findTargetMechanism(mechanisms, rawTarget) {
  if (!Array.isArray(mechanisms) || typeof rawTarget !== "string") return null;
  const trimmed = rawTarget.trim();
  if (!trimmed) return null;
  const dot = trimmed.indexOf(".");
  const mechId = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const socketName = dot > 0 ? trimmed.slice(dot + 1) : null;
  const mech = mechanisms.find((m) => m && m.id === mechId) || null;
  return mech ? { mech, socketName } : null;
}

/**
 * Compute world position of a rotator/rotor_unit crank handle synced to `evaluateRotatorAngle`.
 */
function computeRotatorCrankHandleWorldPos(mech, progress, durationSec) {
  const pos = Array.isArray(mech?.pos) ? mech.pos : [0, 0, 0];
  const mx = Number(pos[0] ?? 0);
  const my = Number(pos[1] ?? 0);
  const mz = Number(pos[2] ?? 0);
  const rotY = Array.isArray(mech?.rot) && Number.isFinite(Number(mech.rot[1])) ? Number(mech.rot[1]) : 0;
  const [sx, sy, sz] = resolveScaleVec(mech?.scale);
  const hubY = mech?.stand !== false ? 0.78 : 0;

  const angle = evaluateRotatorAngle(
    progress,
    mech?.rpm ?? 40,
    mech?.rpmTo ?? mech?.rpm ?? 40,
    Number.isFinite(Number(mech?.durationSec)) ? Number(mech.durationSec) : durationSec
  );

  // Matches buildRotator crank handle offset `(0, 0.20, 0.345)` rotated by `rotorPivot.rotation.z = -angle`
  const rCrank = 0.2;
  const zCrank = 0.345;
  const lx = rCrank * Math.sin(angle);
  const ly = rCrank * Math.cos(angle);
  const lz = zCrank;

  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const sxL = lx * sx;
  const szL = lz * sz;
  const wx = mx + (sxL * cosY + szL * sinY);
  const wy = my + hubY * sy + ly * sy;
  const wz = mz + (-sxL * sinY + szL * cosY);

  return {
    pos: [+wx.toFixed(4), +wy.toFixed(4), +wz.toFixed(4)],
    crankPhase: angle,
  };
}

/**
 * Resolve IK target and 2-bone solution for an actor performing `point_at`, `grab_hold`, or `crank_target`.
 * Returns `{ active, mode, side, targetPos, aimAngle2D, crankPhase, ... }`.
 */
export function resolveActorIkTarget(actorState, shot, progress = 0, t = 0, opts = {}) {
  const inactive = {
    active: false,
    mode: null,
    side: "right",
    targetPos: null,
    aimAngle2D: 0,
    crankPhase: 0,
  };

  if (!actorState || typeof actorState !== "object") return inactive;
  const mode = actorState.activeAction || actorState.action || actorState.pose || null;
  if (!IK_ACTION_NAMES.includes(mode)) return inactive;

  const p = clamp01(progress);
  const time = Number.isFinite(Number(t)) ? Number(t) : 0;
  const durationSec = Number.isFinite(Number(opts?.durationSec))
    ? Number(opts.durationSec)
    : Number.isFinite(Number(shot?.durationSec))
      ? Number(shot.durationSec)
      : 3;

  const rawTarget = actorState.activeTarget ?? actorState.target ?? opts?.target ?? null;
  let targetPos = null;
  let crankPhase = 0;

  if (Array.isArray(rawTarget) && rawTarget.length >= 3) {
    targetPos = [
      Number(rawTarget[0] ?? 0),
      Number(rawTarget[1] ?? 0),
      Number(rawTarget[2] ?? 0),
    ];
    if (mode === "crank_target") {
      crankPhase = +(time * Math.PI * 1.6).toFixed(6);
      targetPos = [
        +(targetPos[0] + Math.sin(crankPhase) * 0.16).toFixed(4),
        +(targetPos[1] + Math.cos(crankPhase) * 0.16).toFixed(4),
        targetPos[2],
      ];
    }
  } else if (typeof rawTarget === "string") {
    const hit = findTargetMechanism(shot?.mechanisms, rawTarget);
    if (hit) {
      const mType = String(hit.mech.type || "").toLowerCase();
      if (mode === "crank_target" && (mType === "rotator" || mType === "rotor_unit")) {
        const crank = computeRotatorCrankHandleWorldPos(hit.mech, p, durationSec);
        targetPos = crank.pos;
        crankPhase = crank.crankPhase;
      } else {
        const startPos = Array.isArray(hit.mech.pos) ? hit.mech.pos : [0, 0, 0];
        const endPos = hit.mech.posTo;
        const movingMech = Array.isArray(endPos) && endPos.length >= 3
          ? { ...hit.mech, pos: startPos.map((value, i) => lerp(Number(value), Number(endPos[i]), p)) }
          : hit.mech;
        const sockets = getMechanismSockets(movingMech);
        const sKey = hit.socketName && sockets[hit.socketName] ? hit.socketName : "center";
        targetPos = sockets[sKey] || sockets.center;
        if (mType === "cut_potato" && hit.socketName === "knife" && hit.mech.showKnife) {
          const pos = movingMech.pos || [0, 0, 0];
          const [, sy, sz] = resolveScaleVec(movingMech.scale);
          const ry = Array.isArray(movingMech.rot) ? Number(movingMech.rot[1] || 0) : Number(movingMech.rot || 0);
          targetPos = [
            Number(pos[0]) + Math.sin(ry) * 0.12 * sz,
            Number(pos[1]) + (1.58 - 0.48 * p) * sy,
            Number(pos[2]) + Math.cos(ry) * 0.12 * sz,
          ];
        }
        if (mode === "crank_target") {
          crankPhase = +(time * Math.PI * 1.6).toFixed(6);
          targetPos = [
            +(targetPos[0] + Math.sin(crankPhase) * 0.16).toFixed(4),
            +(targetPos[1] + Math.cos(crankPhase) * 0.16).toFixed(4),
            targetPos[2],
          ];
        }
      }
    } else if (opts?.actorStates?.has?.(rawTarget)) {
      const other = opts.actorStates.get(rawTarget);
      targetPos = [Number(other.x ?? 0), Number(other.y ?? 0) + 1.05, Number(other.z ?? 0)];
    } else if (opts?.propPlacements?.has?.(rawTarget)) {
      const prop = opts.propPlacements.get(rawTarget);
      targetPos = [Number(prop.x ?? 0), Number(prop.y ?? 0) + 0.65, Number(prop.z ?? 0)];
    }
  }

  if (!targetPos) return inactive;
  if (!targetPos.every(Number.isFinite)) return inactive;

  const ax = Number(actorState.x ?? 0);
  const ay = Number(actorState.y ?? 0);
  const az = Number(actorState.z ?? 0);
  const ry = Number(actorState.rotationY ?? 0);
  const bodyH = Math.max(0.4, Number(opts?.bodyHeight ?? actorState.bodyHeight ?? 1.0));

  const explicitSide = opts?.side || actorState.side || actorState.hand;
  let horizDot;
  if (opts?.camRight && typeof opts.camRight === "object") {
    const crx = Number.isFinite(Number(opts.camRight.x)) ? Number(opts.camRight.x) : 1;
    const crz = Number.isFinite(Number(opts.camRight.z)) ? Number(opts.camRight.z) : 0;
    const crLen = Math.hypot(crx, crz) || 1;
    horizDot = ((targetPos[0] - ax) * crx + (targetPos[2] - az) * crz) / crLen;
  } else {
    horizDot = targetPos[0] - ax;
  }
  const side = explicitSide === "left" || explicitSide === "right"
    ? explicitSide
    : horizDot >= -0.05
      ? "right"
      : "left";

  const sx = side === "left" ? -1 : 1;
  const cosR = Math.cos(ry);
  const sinR = Math.sin(ry);
  const shOffX = sx * 0.24 * bodyH;
  const shoulderPos = [
    +(ax + shOffX * cosR).toFixed(4),
    +(ay + 1.02 * bodyH).toFixed(4),
    +(az - shOffX * sinR).toFixed(4),
  ];

  // Rotate world delta into character-local frame so 3D shoulderRotX/Z match `actorObj.rotation.y`
  const wdx = targetPos[0] - shoulderPos[0];
  const wdy = targetPos[1] - shoulderPos[1];
  const wdz = targetPos[2] - shoulderPos[2];
  const localDx = wdx * cosR - wdz * sinR;
  const localDz = wdx * sinR + wdz * cosR;

  const ik3d = solveTwoBoneArmIK(
    [0, 0, 0],
    [localDx, wdy, localDz],
    0.28 * bodyH,
    0.26 * bodyH,
    side
  );

  // 2D camera-facing XY angle for 2din3dland billboard arms
  const aimAngle2D = +Math.atan2(wdy, wdx).toFixed(6);

  return {
    ...ik3d,
    active: true,
    mode,
    side,
    targetPos,
    shoulderPos,
    aimAngle2D,
    crankPhase,
  };
}

/**
 * Smoothly apply a solved 2-bone IK output onto a 3D character rig (`rig.rightArm` / `rig.leftArm`
 * or `rig.rightShoulder`/`rig.rightElbow` & `rig.leftShoulder`/`rig.leftElbow`).
 */
export function applyArmIkToRig3D(rig, ikSolution, side = null) {
  if (!rig || !ikSolution || ikSolution.active === false) return false;

  const resolvedSide = (side || ikSolution.side) === "left" ? "left" : "right";
  const armContainer = resolvedSide === "left" ? rig.leftArm : rig.rightArm;
  const shoulder = armContainer?.shoulder || (resolvedSide === "left" ? rig.leftShoulder : rig.rightShoulder);
  const elbow = armContainer?.elbow || (resolvedSide === "left" ? rig.leftElbow : rig.rightElbow);

  if (!shoulder && !elbow) return false;

  const blend = clamp01(ikSolution.blend ?? 1);
  if (shoulder?.rotation && Number.isFinite(ikSolution.shoulderRotX) && Number.isFinite(ikSolution.shoulderRotZ)) {
    shoulder.rotation.x = lerp(Number(shoulder.rotation.x ?? 0), ikSolution.shoulderRotX, blend);
    if (Number.isFinite(ikSolution.shoulderRotY)) {
      shoulder.rotation.y = lerp(Number(shoulder.rotation.y ?? 0), ikSolution.shoulderRotY, blend);
    }
    shoulder.rotation.z = lerp(Number(shoulder.rotation.z ?? 0), ikSolution.shoulderRotZ, blend);
  }
  if (elbow?.rotation && Number.isFinite(ikSolution.elbowRotX)) {
    elbow.rotation.x = lerp(Number(elbow.rotation.x ?? 0), ikSolution.elbowRotX, blend);
  }
  return true;
}

/**
 * Solve 2-bone arm IK directly in torso-local space using the rig's actual
 * shoulder, elbow, and hand-socket offsets (including the forward wrist offset).
 */
export function solveTorsoLocalReachIK(
  shoulderPos,
  elbowPos,
  handSocketPos,
  targetInTorso,
  side = "right",
  blend = 1
) {
  const ep = toVec3(elbowPos);
  const hp = toVec3(handSocketPos);
  const L1 = Math.max(0.05, Math.hypot(ep[0], ep[1], ep[2]));
  const hy = Math.max(0.01, -hp[1]);
  const hz = hp[2];
  const L2 = Math.max(0.05, Math.hypot(hy, hz));
  const elbowSocketOffset = Math.atan2(hz, hy);
  const sol = solveTwoBoneArmIK(shoulderPos, targetInTorso, L1, L2, side);
  return {
    ...sol,
    active: true,
    blend: clamp01(blend),
    elbowRotX: +(sol.elbowRotX + elbowSocketOffset).toFixed(6),
  };
}

/**
 * Clamp a joint angle (radians) within anatomical `[minAngle, maxAngle]` bounds
 * to prevent unnatural elbow or knee hyperextension.
 *
 * @param {number} angle
 * @param {number} minAngle
 * @param {number} maxAngle
 * @returns {number}
 */
export function clampJointAngle(angle, minAngle, maxAngle) {
  const loRaw = Number.isFinite(Number(minAngle)) ? Number(minAngle) : -Math.PI;
  const hiRaw = Number.isFinite(Number(maxAngle)) ? Number(maxAngle) : Math.PI;
  const lo = Math.min(loRaw, hiRaw);
  const hi = Math.max(loRaw, hiRaw);
  const a = Number.isFinite(Number(angle)) ? Number(angle) : 0;
  return clamp(a, lo, hi);
}

/**
 * Exponential / critically-damped target smoother matching Roblox
 * `IKControl.SmoothTime` with optional `Weight` blend (`0..1`).
 *
 * @param {number[]|{x:number,y:number,z:number}|null|undefined} prevTarget
 * @param {number[]|{x:number,y:number,z:number}} desiredTarget
 * @param {number} dt Elapsed time step in seconds.
 * @param {number} smoothTime Smoothing time constant in seconds (`<= 0` snaps immediately).
 * @param {number} [weight=1] Blend weight in `[0, 1]`.
 * @returns {[number, number, number]} Finite `[x, y, z]` smoothed target.
 */
export function smoothIkTarget(prevTarget, desiredTarget, dt, smoothTime, weight = 1) {
  const desiredRaw = toVec3(desiredTarget);
  const desired = [
    Number.isFinite(desiredRaw[0]) ? desiredRaw[0] : 0,
    Number.isFinite(desiredRaw[1]) ? desiredRaw[1] : 0,
    Number.isFinite(desiredRaw[2]) ? desiredRaw[2] : 0,
  ];
  if (prevTarget == null) {
    return desired;
  }
  const prevRaw = toVec3(prevTarget);
  const prev = [
    Number.isFinite(prevRaw[0]) ? prevRaw[0] : desired[0],
    Number.isFinite(prevRaw[1]) ? prevRaw[1] : desired[1],
    Number.isFinite(prevRaw[2]) ? prevRaw[2] : desired[2],
  ];

  const w = clamp01(weight);
  if (w === 0) return prev;

  const step = Number.isFinite(Number(dt)) ? Number(dt) : 0;
  const tau = Number.isFinite(Number(smoothTime)) ? Number(smoothTime) : 0;
  const alpha = tau <= 0 ? 1 : step <= 0 ? 0 : 1 - Math.exp(-step / tau);
  const blend = alpha * w;

  return [
    lerp(prev[0], desired[0], blend),
    lerp(prev[1], desired[1], blend),
    lerp(prev[2], desired[2], blend),
  ];
}

/**
 * Rotate/project a mid-joint (`elbowPos`) around the shoulder-to-wrist axis
 * onto the half-plane defined by `polePos`, preserving both upper-limb and
 * lower-limb lengths.
 *
 * @param {number[]|{x:number,y:number,z:number}} elbowPos
 * @param {number[]|{x:number,y:number,z:number}} shoulderPos
 * @param {number[]|{x:number,y:number,z:number}} wristPos
 * @param {number[]|{x:number,y:number,z:number}|null|undefined} polePos
 * @returns {[number, number, number]} Adjusted finite `[x, y, z]` elbow position.
 */
export function applyIkPoleHint(elbowPos, shoulderPos, wristPos, polePos) {
  const [ex, ey, ez] = toVec3(elbowPos);
  if (polePos == null) return [ex, ey, ez];

  const [sx, sy, sz] = toVec3(shoulderPos);
  const [wx, wy, wz] = toVec3(wristPos);
  const [px, py, pz] = toVec3(polePos);

  const ax = wx - sx;
  const ay = wy - sy;
  const az = wz - sz;
  const axisLen = Math.hypot(ax, ay, az);
  if (!Number.isFinite(axisLen) || axisLen < 1e-6) return [ex, ey, ez];

  const ux = ax / axisLen;
  const uy = ay / axisLen;
  const uz = az / axisLen;

  // Project elbow onto the shoulder->wrist axis
  const sex = ex - sx;
  const sey = ey - sy;
  const sez = ez - sz;
  const projDist = sex * ux + sey * uy + sez * uz;
  const qx = sx + projDist * ux;
  const qy = sy + projDist * uy;
  const qz = sz + projDist * uz;

  const eRadLen = Math.hypot(ex - qx, ey - qy, ez - qz);
  if (!Number.isFinite(eRadLen) || eRadLen < 1e-6) return [ex, ey, ez];

  // Perpendicular component of pole vector relative to shoulder->wrist axis
  const spx = px - sx;
  const spy = py - sy;
  const spz = pz - sz;
  const pDot = spx * ux + spy * uy + spz * uz;
  const prx = spx - pDot * ux;
  const pry = spy - pDot * uy;
  const prz = spz - pDot * uz;
  const pRadLen = Math.hypot(prx, pry, prz);
  if (!Number.isFinite(pRadLen) || pRadLen < 1e-6) return [ex, ey, ez];

  const scale = eRadLen / pRadLen;
  return [
    qx + prx * scale,
    qy + pry * scale,
    qz + prz * scale,
  ];
}

function normalizeTargetBox(rect) {
  if (!rect || typeof rect !== "object") return null;
  let minX;
  let maxX;
  let minY;
  let maxY;
  let minZ;
  let maxZ;
  let is3D = false;

  if (Array.isArray(rect.min) && Array.isArray(rect.max) && rect.min.length >= 2 && rect.max.length >= 2) {
    minX = Number(rect.min[0]);
    maxX = Number(rect.max[0]);
    minY = Number(rect.min[1]);
    maxY = Number(rect.max[1]);
    if (rect.min.length >= 3 && rect.max.length >= 3) {
      minZ = Number(rect.min[2]);
      maxZ = Number(rect.max[2]);
      is3D = true;
    }
  } else if (
    rect.minX !== undefined &&
    rect.maxX !== undefined &&
    rect.minY !== undefined &&
    rect.maxY !== undefined
  ) {
    minX = Number(rect.minX);
    maxX = Number(rect.maxX);
    minY = Number(rect.minY);
    maxY = Number(rect.maxY);
    if (rect.minZ !== undefined && rect.maxZ !== undefined) {
      minZ = Number(rect.minZ);
      maxZ = Number(rect.maxZ);
      is3D = true;
    }
  } else {
    const x0 = rect.x ?? rect.left;
    const y0 = rect.y ?? rect.top;
    const w = rect.w ?? rect.width;
    const h = rect.h ?? rect.height;
    if (x0 === undefined || y0 === undefined || w === undefined || h === undefined) {
      return null;
    }
    minX = Number(x0);
    maxX = minX + Number(w);
    minY = Number(y0);
    maxY = minY + Number(h);
    const z0 = rect.z ?? rect.front;
    const d = rect.d ?? rect.depth;
    if (z0 !== undefined && d !== undefined) {
      minZ = Number(z0);
      maxZ = minZ + Number(d);
      is3D = true;
    }
  }

  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxY)
  ) {
    return null;
  }
  if (minX > maxX) [minX, maxX] = [maxX, minX];
  if (minY > maxY) [minY, maxY] = [maxY, minY];

  if (is3D) {
    if (!Number.isFinite(minZ) || !Number.isFinite(maxZ)) return null;
    if (minZ > maxZ) [minZ, maxZ] = [maxZ, minZ];
  } else {
    minZ = 0;
    maxZ = 0;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ, is3D };
}

function pointToBoxDist(px, py, pz, box) {
  const cx = clamp(px, box.minX, box.maxX);
  const cy = clamp(py, box.minY, box.maxY);
  const cz = box.is3D ? clamp(pz, box.minZ, box.maxZ) : pz;
  return Math.hypot(px - cx, py - cy, box.is3D ? pz - cz : 0);
}

function raySlabIntersects(origin, dir, box, use3D) {
  let tMin = 0;
  let tMax = Infinity;
  const axes = use3D ? 3 : 2;
  const mins = [box.minX, box.minY, box.minZ];
  const maxs = [box.maxX, box.maxY, box.maxZ];
  for (let i = 0; i < axes; i++) {
    const o = origin[i];
    const d = dir[i];
    if (Math.abs(d) < 1e-8) {
      if (o < mins[i] || o > maxs[i]) return false;
    } else {
      let t1 = (mins[i] - o) / d;
      let t2 = (maxs[i] - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return tMax >= Math.max(0, tMin);
}

/**
 * Check whether the forward ray from `shoulder` through `hand` intersects `targetRect`
 * within `tolerance` (supports both 2D and 3D coordinates/boxes).
 *
 * Returns `{ ok, missDist, dir }`.
 */
export function checkPointingRay({ shoulder, hand, targetRect, tolerance = 0.08 } = {}) {
  const fail = { ok: false, missDist: Infinity, dir: null };
  if (shoulder == null || hand == null) return fail;
  const s = toVec3(shoulder);
  const h = toVec3(hand);
  if (!s.every(Number.isFinite) || !h.every(Number.isFinite)) return fail;

  const box = normalizeTargetBox(targetRect);
  if (!box) return fail;

  const dx = h[0] - s[0];
  const dy = h[1] - s[1];
  const dz = box.is3D ? h[2] - s[2] : 0;
  const len = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(len) || len < 1e-6) return fail;

  const dir = [dx / len, dy / len, dz / len];
  const tol = Number.isFinite(Number(tolerance)) ? Math.max(0, Number(tolerance)) : 0.08;

  if (raySlabIntersects(s, dir, box, box.is3D)) {
    return {
      ok: true,
      missDist: 0,
      dir: dir.map((v) => +v.toFixed(6)),
    };
  }

  let best = pointToBoxDist(s[0], s[1], s[2], box);
  const xs = [box.minX, box.maxX];
  const ys = [box.minY, box.maxY];
  const zs = box.is3D ? [box.minZ, box.maxZ] : [0];
  for (const cx of xs) {
    for (const cy of ys) {
      for (const cz of zs) {
        const tProj = Math.max(0, (cx - s[0]) * dir[0] + (cy - s[1]) * dir[1] + (box.is3D ? (cz - s[2]) * dir[2] : 0));
        const px = s[0] + tProj * dir[0];
        const py = s[1] + tProj * dir[1];
        const pz = box.is3D ? s[2] + tProj * dir[2] : 0;
        const d = pointToBoxDist(px, py, pz, box);
        if (d < best) best = d;
      }
    }
  }

  if (box.is3D) {
    // Also sample closest approach against box center/edges for skewed 3D rays
    const edges = [
      [[box.minX, box.minY, box.minZ], [box.maxX, box.minY, box.minZ]],
      [[box.minX, box.maxY, box.minZ], [box.maxX, box.maxY, box.minZ]],
      [[box.minX, box.minY, box.maxZ], [box.maxX, box.minY, box.maxZ]],
      [[box.minX, box.maxY, box.maxZ], [box.maxX, box.maxY, box.maxZ]],
      [[box.minX, box.minY, box.minZ], [box.minX, box.maxY, box.minZ]],
      [[box.maxX, box.minY, box.minZ], [box.maxX, box.maxY, box.minZ]],
      [[box.minX, box.minY, box.maxZ], [box.minX, box.maxY, box.maxZ]],
      [[box.maxX, box.minY, box.maxZ], [box.maxX, box.maxY, box.maxZ]],
      [[box.minX, box.minY, box.minZ], [box.minX, box.minY, box.maxZ]],
      [[box.maxX, box.minY, box.minZ], [box.maxX, box.minY, box.maxZ]],
      [[box.minX, box.maxY, box.minZ], [box.minX, box.maxY, box.maxZ]],
      [[box.maxX, box.maxY, box.minZ], [box.maxX, box.maxY, box.maxZ]],
    ];
    for (const [a, b] of edges) {
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const ez = b[2] - a[2];
      const rx = s[0] - a[0];
      const ry = s[1] - a[1];
      const rz = s[2] - a[2];
      const A = dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2];
      const B = dir[0] * ex + dir[1] * ey + dir[2] * ez;
      const C = ex * ex + ey * ey + ez * ez;
      const D = dir[0] * rx + dir[1] * ry + dir[2] * rz;
      const E = ex * rx + ey * ry + ez * rz;
      const denom = A * C - B * B;
      let tRay = 0;
      let uSeg = 0;
      if (Math.abs(denom) > 1e-8) {
        tRay = clamp((B * E - C * D) / denom, 0, Infinity);
        uSeg = clamp((A * E - B * D) / denom, 0, 1);
      } else {
        uSeg = clamp(E / (C || 1), 0, 1);
      }
      tRay = Math.max(0, -(D - B * uSeg) / (A || 1));
      uSeg = clamp((B * tRay + E) / (C || 1), 0, 1);
      const qx = s[0] + tRay * dir[0];
      const qy = s[1] + tRay * dir[1];
      const qz = s[2] + tRay * dir[2];
      const exP = a[0] + uSeg * ex;
      const eyP = a[1] + uSeg * ey;
      const ezP = a[2] + uSeg * ez;
      const d = Math.hypot(qx - exP, qy - eyP, qz - ezP);
      if (d < best) best = d;
    }
  }

  return {
    ok: Number.isFinite(best) && best <= tol,
    missDist: Number.isFinite(best) ? +best.toFixed(6) : Infinity,
    dir: dir.map((v) => +v.toFixed(6)),
  };
}
