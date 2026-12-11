import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRotatorAngle } from "../styles/3d-diorama/explainer-props.js";
import {
  IK_ACTION_NAMES,
  solveTwoBoneArmIK,
  solveTorsoLocalReachIK,
  resolveActorIkTarget,
  applyArmIkToRig3D,
} from "../styles/3d-diorama/character-ik.js";

/**
 * Forward-kinematics helper matching Three.js `"XYZ"` Euler `Rx(rx) * Ry(ry) * Rz(rz)` shoulder + `Rx(elbowX)` elbow.
 */
function forwardKinematicsHand(shoulderRotX, shoulderRotY, shoulderRotZ, elbowRotX, L1 = 0.28, L2 = 0.26) {
  const rotX = (v, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
  };
  const rotY = (v, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  };
  const rotZ = (v, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
  };

  // Upper arm vector (0, -L1, 0) + bent forearm (0, -L2, 0) rotated by elbowRotX
  const lowerInShoulder = rotX([0, -L2, 0], elbowRotX);
  const sumLocal = [lowerInShoulder[0], -L1 + lowerInShoulder[1], lowerInShoulder[2]];
  // Three.js Euler order "XYZ" applies R = Rx * Ry * Rz
  return rotX(rotY(rotZ(sumLocal, shoulderRotZ), shoulderRotY), shoulderRotX);
}

test("IK_ACTION_NAMES lists point_at, grab_hold, crank_target", () => {
  assert.deepEqual(IK_ACTION_NAMES, ["point_at", "grab_hold", "crank_target"]);
});

test("solveTwoBoneArmIK matches analytical law-of-cosines and forward kinematics", () => {
  const L1 = 0.28;
  const L2 = 0.26;

  // Forward horizontal reach
  const solFwd = solveTwoBoneArmIK([0, 0, 0], [0, 0, 0.4], L1, L2, "right");
  assert.equal(solFwd.clamped, false);
  assert.ok(solFwd.reachRatio > 0.7 && solFwd.reachRatio < 0.8);
  const fkFwd = forwardKinematicsHand(solFwd.shoulderRotX, solFwd.shoulderRotY, solFwd.shoulderRotZ, solFwd.elbowRotX, L1, L2);
  assert.ok(Math.hypot(fkFwd[0] - 0, fkFwd[1] - 0, fkFwd[2] - 0.4) < 1e-4, `FK mismatch: ${fkFwd}`);

  // Right-triangle distance -> exact 90-degree elbow bend (-PI/2)
  const dRight = Math.hypot(L1, L2);
  const sol90 = solveTwoBoneArmIK([0, 0, 0], [0, 0, dRight], L1, L2, "right");
  assert.ok(Math.abs(sol90.elbowRotX + Math.PI / 2) < 1e-4, `Expected -PI/2, got ${sol90.elbowRotX}`);

  // Diagonal 3D reach
  const target = [0.22, 0.12, 0.28];
  const solDiag = solveTwoBoneArmIK([0, 0, 0], target, L1, L2, "right");
  assert.equal(solDiag.clamped, false);
  const fkDiag = forwardKinematicsHand(solDiag.shoulderRotX, solDiag.shoulderRotY, solDiag.shoulderRotZ, solDiag.elbowRotX, L1, L2);
  assert.ok(
    Math.hypot(fkDiag[0] - target[0], fkDiag[1] - target[1], fkDiag[2] - target[2]) < 1e-4,
    `Diagonal FK mismatch: ${fkDiag} vs ${target}`
  );
});

test("solveTwoBoneArmIK clamps out-of-reach targets cleanly without detaching", () => {
  const sol = solveTwoBoneArmIK([0, 1.0, 0], [2.5, 1.5, 0.2], 0.28, 0.26, "right");
  assert.equal(sol.clamped, true);
  assert.equal(sol.reachRatio, 1);
  assert.equal(sol.elbowRotX, 0);
  assert.ok(sol.aimAngle2D > 0 && sol.aimAngle2D < Math.PI / 2);
});

test("resolveActorIkTarget supports point_at, grab_hold, and mechanism.socket targets", () => {
  const shot = {
    durationSec: 3,
    mechanisms: [
      { id: "tank1", type: "vessel_tank", pos: [0.55, 0, 0.2] },
      { id: "sw1", type: "switch_cutaway", pos: [0.6, 0, 0.2] },
    ],
  };

  // Inactive when pose/action is idle
  const idleIk = resolveActorIkTarget({ x: -0.85, y: 0, z: 0.2, activeAction: "idle" }, shot, 0.5, 1.5);
  assert.equal(idleIk.active, false);

  // point_at mechanism.socket
  const ptIk = resolveActorIkTarget(
    { x: -0.85, y: 0, z: 0.2, activeAction: "point_at", activeTarget: "tank1.top" },
    shot,
    0.5,
    1.5
  );
  assert.equal(ptIk.active, true);
  assert.equal(ptIk.mode, "point_at");
  assert.equal(ptIk.side, "right");
  assert.deepEqual(ptIk.targetPos, [0.55, 1.12, 0.2]);
  assert.ok(Math.abs(ptIk.aimAngle2D) < 0.2);

  // grab_hold with raw [x,y,z] target to the left of actor -> chooses left arm
  const grabIk = resolveActorIkTarget(
    { x: 0.85, y: 0, z: 0.2, activeAction: "grab_hold", activeTarget: [-0.2, 0.9, 0.25] },
    shot,
    0.5,
    1.5
  );
  assert.equal(grabIk.active, true);
  assert.equal(grabIk.mode, "grab_hold");
  assert.equal(grabIk.side, "left");
  assert.deepEqual(grabIk.targetPos, [-0.2, 0.9, 0.25]);
});

test("grab_hold follows a moving mechanism throughout the shot", () => {
  const shot = { mechanisms: [{ id: "food", type: "cut_potato", pos: [0, 1, 0], posTo: [0.6, 1, 0] }] };
  const actor = { x: -0.4, y: 0, z: 0, activeAction: "grab_hold", activeTarget: "food" };
  const start = resolveActorIkTarget(actor, shot, 0, 0);
  const middle = resolveActorIkTarget(actor, shot, 0.5, 1);
  const end = resolveActorIkTarget(actor, shot, 1, 2);
  assert.ok(Math.abs(middle.targetPos[0] - start.targetPos[0] - 0.3) < 1e-6);
  assert.ok(Math.abs(end.targetPos[0] - start.targetPos[0] - 0.6) < 1e-6);
});

test("grab_hold follows the descending potato knife grip", () => {
  const shot = { mechanisms: [{ id: "food", type: "cut_potato", pos: [0, 0.5, 0], scale: 1, showKnife: true }] };
  const actor = { x: -0.4, y: 0, z: 0, activeAction: "grab_hold", activeTarget: "food.knife" };
  const start = resolveActorIkTarget(actor, shot, 0, 0);
  const end = resolveActorIkTarget(actor, shot, 1, 2);
  assert.ok(Math.abs(end.targetPos[1] - start.targetPos[1] + 0.48) < 1e-6);
});

test("resolveActorIkTarget crank_target orbits crank handle synced with evaluateRotatorAngle", () => {
  const shot = {
    durationSec: 3,
    mechanisms: [
      { id: "gen1", type: "rotor_unit", pos: [0.55, 0, 0.2], rpm: 30, rpmTo: 90, stand: true },
    ],
  };
  const actorState = { x: -0.85, y: 0, z: 0.2, activeAction: "crank_target", activeTarget: "gen1" };

  const ikA = resolveActorIkTarget(actorState, shot, 0.25, 0.75);
  const ikB = resolveActorIkTarget(actorState, shot, 0.75, 2.25);

  const expectedAngleA = evaluateRotatorAngle(0.25, 30, 90, 3);
  const expectedAngleB = evaluateRotatorAngle(0.75, 30, 90, 3);

  assert.equal(ikA.active, true);
  assert.equal(ikA.mode, "crank_target");
  assert.equal(ikA.crankPhase, expectedAngleA);
  assert.equal(ikB.crankPhase, expectedAngleB);
  assert.notDeepEqual(ikA.targetPos, ikB.targetPos);

  // Verify crank handle sits on exact 0.20m circle around hub (0.55, 0.78)
  const radA = Math.hypot(ikA.targetPos[0] - 0.55, ikA.targetPos[1] - 0.78);
  assert.ok(Math.abs(radA - 0.2) < 1e-3, `Expected crank radius 0.20m, got ${radA}`);
});

test("applyArmIkToRig3D applies rotations to both rig.rightArm and rig.rightShoulder/rightElbow", () => {
  const sol = solveTwoBoneArmIK([0, 0, 0], [0, 0, 0.4], 0.28, 0.26, "right");

  const rigArmStyle = {
    rightArm: { shoulder: { rotation: { x: 0, z: 0 } }, elbow: { rotation: { x: 0 } } },
  };
  assert.equal(applyArmIkToRig3D(rigArmStyle, { ...sol, active: true }, "right"), true);
  assert.equal(rigArmStyle.rightArm.shoulder.rotation.x, sol.shoulderRotX);
  assert.equal(rigArmStyle.rightArm.elbow.rotation.x, sol.elbowRotX);

  const rigChar3dStyle = {
    leftShoulder: { rotation: { x: 0, z: 0 } },
    leftElbow: { rotation: { x: 0 } },
  };
  assert.equal(applyArmIkToRig3D(rigChar3dStyle, { ...sol, active: true, blend: 0.5 }, "left"), true);
  assert.ok(Math.abs(rigChar3dStyle.leftShoulder.rotation.x - sol.shoulderRotX * 0.5) < 1e-6);
  assert.ok(Math.abs(rigChar3dStyle.leftElbow.rotation.x - sol.elbowRotX * 0.5) < 1e-6);
});

test("solveTorsoLocalReachIK accounts for elbow and forward handSocket offset via FK", () => {
  const rotX = (v, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
  };
  const rotY = (v, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  };
  const rotZ = (v, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
  };

  const elbowPos = [0, -0.21, 0];
  const socketPos = [0, -0.238, 0.051212];
  for (const [side, shoulderPos, target] of [
    ["right", [0.264, 0.415, 0], [0.05, 0.17, 0.25]],
    ["left", [-0.264, 0.415, 0], [-0.04, 0.16, 0.24]],
  ]) {
    const sol = solveTorsoLocalReachIK(shoulderPos, elbowPos, socketPos, target, side, 1);
    assert.equal(sol.active, true);
    assert.equal(sol.clamped, false);
    const forearmInShoulder = rotX(socketPos, sol.elbowRotX);
    const sumInShoulder = [
      elbowPos[0] + forearmInShoulder[0],
      elbowPos[1] + forearmInShoulder[1],
      elbowPos[2] + forearmInShoulder[2],
    ];
    const fkShoulder = rotX(rotY(rotZ(sumInShoulder, sol.shoulderRotZ), sol.shoulderRotY), sol.shoulderRotX);
    const handInTorso = [
      shoulderPos[0] + fkShoulder[0],
      shoulderPos[1] + fkShoulder[1],
      shoulderPos[2] + fkShoulder[2],
    ];
    const err = Math.hypot(handInTorso[0] - target[0], handInTorso[1] - target[1], handInTorso[2] - target[2]);
    assert.ok(err < 1e-4, `${side} hand FK error ${err}: got ${handInTorso}, expected ${target}`);
  }
});
