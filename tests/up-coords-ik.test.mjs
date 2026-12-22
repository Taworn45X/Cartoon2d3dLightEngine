import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveNamedIkTargetPos,
  getDebugAnchors,
  checkPointingRay as engineCheckPointingRay,
} from "../styles/2din3dland/engine.js";
import {
  resolveActorIkTarget,
  checkPointingRay,
} from "../styles/3d-diorama/character-ik.js";

function estimateHandFromIk(ik, bodyHeight = 1.0) {
  const [sx, sy, sz] = ik.shoulderPos;
  const [tx, ty, tz] = ik.targetPos;
  const dx = tx - sx;
  const dy = ty - sy;
  const dz = tz - sz;
  const len = Math.hypot(dx, dy, dz);
  const reach = Math.min(len, 0.54 * bodyHeight);
  return [
    sx + (dx / len) * reach,
    sy + (dy / len) * reach,
    sz + (dz / len) * reach,
  ];
}

function makeTargetBox(pos, half = 0.12) {
  return {
    minX: pos[0] - half,
    maxX: pos[0] + half,
    minY: pos[1] - half,
    maxY: pos[1] + half,
    minZ: pos[2] - half,
    maxZ: pos[2] + half,
  };
}

test("moving overlay target (upper-left, upper-right, below-shoulder) updates arm side and aim direction", () => {
  const assets = { "notice-card": "assets/notice.svg" };
  const shot = { id: "shot-a", scene: "street", foreground: "notice-card", durationSec: 2.0 };
  const actor = { id: "host", x: 0, y: 0, z: 0, rotationY: 0, activeAction: "point_at", target: "notice-card.label" };
  const basis = { camRight: { x: 1, y: 0, z: 0 }, camUp: { x: 0, y: 1, z: 0 }, camForward: { x: 0, y: 0, z: -1 } };

  // Upper-left
  const upperLeftPos = resolveNamedIkTargetPos(actor.target, actor, shot, {
    assets,
    ...basis,
    overlayRect: { left: 0.05, top: 0.1, width: 0.3, height: 0.25 },
  });
  const ikUL = resolveActorIkTarget({ ...actor, target: upperLeftPos, activeTarget: upperLeftPos }, shot, 0.5, 1.0, basis);
  assert.equal(ikUL.active, true);
  assert.equal(ikUL.side, "left");
  assert.ok(ikUL.targetPos[0] < actor.x, "upper-left target should be left of actor");
  assert.ok(ikUL.targetPos[1] > ikUL.shoulderPos[1], "upper-left target should be above shoulder");
  assert.ok(ikUL.aimAngle2D > Math.PI / 2, `expected upward-left aimAngle2D > PI/2, got ${ikUL.aimAngle2D}`);

  // Upper-right
  const upperRightPos = resolveNamedIkTargetPos(actor.target, actor, shot, {
    assets,
    ...basis,
    overlayRect: { left: 0.65, top: 0.1, width: 0.3, height: 0.25 },
  });
  const ikUR = resolveActorIkTarget({ ...actor, target: upperRightPos, activeTarget: upperRightPos }, shot, 0.5, 1.0, basis);
  assert.equal(ikUR.active, true);
  assert.equal(ikUR.side, "right");
  assert.ok(ikUR.targetPos[0] > actor.x, "upper-right target should be right of actor");
  assert.ok(ikUR.targetPos[1] > ikUR.shoulderPos[1], "upper-right target should be above shoulder");
  assert.ok(ikUR.aimAngle2D > 0 && ikUR.aimAngle2D < Math.PI / 2, `expected upward-right aimAngle2D in (0, PI/2), got ${ikUR.aimAngle2D}`);

  // Below-shoulder via explicit side + verticalFrac
  const belowPos = resolveNamedIkTargetPos(actor.target, actor, shot, {
    assets,
    ...basis,
    side: "right",
    verticalFrac: 0.82,
  });
  const ikBelow = resolveActorIkTarget({ ...actor, target: belowPos, activeTarget: belowPos }, shot, 0.5, 1.0, basis);
  assert.equal(ikBelow.active, true);
  assert.equal(ikBelow.side, "right");
  assert.ok(ikBelow.targetPos[1] < ikBelow.shoulderPos[1], "below-shoulder target should be below shoulder");
  assert.ok(ikBelow.aimAngle2D < 0, `expected downward aimAngle2D < 0, got ${ikBelow.aimAngle2D}`);

  // Verify pointing ray hits each target box
  for (const ik of [ikUL, ikUR, ikBelow]) {
    const hand = estimateHandFromIk(ik, 1.0);
    const ray = checkPointingRay({ shoulder: ik.shoulderPos, hand, targetRect: makeTargetBox(ik.targetPos, 0.1) });
    assert.equal(ray.ok, true, `ray missed target: ${JSON.stringify(ray)}`);
    assert.equal(ray.missDist, 0);
  }
});

test("rotated camera basis projects target along camRight/camUp/camForward and selects camera-relative arm side", () => {
  const assets = { "panel-a": "assets/panel.svg" };
  const shot = { id: "shot-rot", scene: "office", foreground: "panel-a" };
  const actor = { id: "speaker", x: 0, y: 0, z: 0, rotationY: 0, activeAction: "point_at", target: "panel-a" };
  // Camera looking along -X: camRight is -Z, camUp is +Y, camForward is -X
  const rotatedBasis = {
    camRight: { x: 0, y: 0, z: -1 },
    camUp: { x: 0, y: 1, z: 0 },
    camForward: { x: -1, y: 0, z: 0 },
  };

  const rightTarget = resolveNamedIkTargetPos("panel-a", actor, shot, {
    assets,
    ...rotatedBasis,
    side: "right",
    verticalFrac: 0.3,
  });
  assert.ok(rightTarget[2] < actor.z, `expected right target along camRight (-Z), got ${rightTarget}`);
  assert.ok(rightTarget[0] > actor.x, `expected target pulled toward camera (+X), got ${rightTarget}`);

  const ikRight = resolveActorIkTarget({ ...actor, target: rightTarget, activeTarget: rightTarget }, shot, 0.5, 0.5, rotatedBasis);
  assert.equal(ikRight.active, true);
  assert.equal(ikRight.side, "right");

  const leftTarget = resolveNamedIkTargetPos("panel-a", actor, shot, {
    assets,
    ...rotatedBasis,
    side: "left",
    verticalFrac: 0.3,
  });
  const ikLeft = resolveActorIkTarget({ ...actor, target: leftTarget, activeTarget: leftTarget }, shot, 0.5, 0.5, rotatedBasis);
  assert.equal(ikLeft.active, true);
  assert.equal(ikLeft.side, "left");
});

test("tall vs short character both hit the same world target with shoulder-relative pointing ray", () => {
  const shot = { id: "shot-height", scene: "yard" };
  const fixedTarget = [-0.9, 1.15, 0.25];
  const targetBox = makeTargetBox(fixedTarget, 0.08);

  for (const bodyHeight of [0.7, 1.0, 1.45]) {
    const actor = { id: "person", x: 0.2, y: 0, z: 0, rotationY: 0, activeAction: "point_at", target: fixedTarget };
    const ik = resolveActorIkTarget(actor, shot, 0.5, 1.0, { bodyHeight });
    assert.equal(ik.active, true);
    assert.equal(ik.side, "left");
    const hand = estimateHandFromIk(ik, bodyHeight);
    const ray = checkPointingRay({ shoulder: ik.shoulderPos, hand, targetRect: targetBox, tolerance: 0.08 });
    assert.equal(ray.ok, true, `bodyHeight=${bodyHeight} ray missed: ${JSON.stringify(ray)}`);
  }

  // Taller actor points slightly downward relative to shorter actor pointing upward
  const shortIk = resolveActorIkTarget(
    { id: "short", x: 0.2, y: 0, z: 0, activeAction: "point_at", target: fixedTarget },
    shot,
    0.5,
    1.0,
    { bodyHeight: 0.7 }
  );
  const tallIk = resolveActorIkTarget(
    { id: "tall", x: 0.2, y: 0, z: 0, activeAction: "point_at", target: fixedTarget },
    shot,
    0.5,
    1.0,
    { bodyHeight: 1.45 }
  );
  assert.ok(shortIk.shoulderPos[1] < tallIk.shoulderPos[1]);
  assert.ok(tallIk.aimAngle2D !== shortIk.aimAngle2D);
});

test("out-of-reach, missing, and non-finite targets degrade cleanly without distorting arm", () => {
  const shot = { id: "shot-edge", scene: "hall" };
  const actor = { id: "a", x: 0, y: 0, z: 0, activeAction: "point_at" };

  // Missing target
  const missingResolved = resolveNamedIkTargetPos("nonexistent-prop.anchor", actor, shot, { assets: {} });
  assert.equal(missingResolved, null);
  const missingIk = resolveActorIkTarget({ ...actor, target: missingResolved, activeTarget: missingResolved }, shot, 0.5, 1);
  assert.equal(missingIk.active, false);
  assert.equal(missingIk.targetPos, null);

  // Non-finite target
  const badResolved = resolveNamedIkTargetPos([Number.NaN, 1, 0], actor, shot);
  assert.equal(badResolved, null);
  const badIk = resolveActorIkTarget({ ...actor, target: [Number.POSITIVE_INFINITY, 1, 0], activeTarget: [Number.POSITIVE_INFINITY, 1, 0] }, shot, 0.5, 1);
  assert.equal(badIk.active, false);
  assert.equal(badIk.targetPos, null);

  // Out-of-reach target clamps cleanly (arm stays attached & straight)
  const farIk = resolveActorIkTarget({ ...actor, target: [10, 1.02, 0], activeTarget: [10, 1.02, 0] }, shot, 0.5, 1);
  assert.equal(farIk.active, true);
  assert.equal(farIk.clamped, true);
  assert.equal(farIk.reachRatio, 1);
  assert.equal(farIk.elbowRotX, 0);
});

test("checkPointingRay handles 2D/3D hits, tolerances, misses, and engine re-export + getDebugAnchors", () => {
  assert.equal(engineCheckPointingRay, checkPointingRay);
  assert.deepEqual(getDebugAnchors(), []);

  // 2D hit
  const hit2d = checkPointingRay({
    shoulder: [0, 1],
    hand: [0.5, 1.2],
    targetRect: { x: 1.0, y: 1.25, w: 0.4, h: 0.4 },
  });
  assert.equal(hit2d.ok, true);
  assert.equal(hit2d.missDist, 0);
  assert.ok(Array.isArray(hit2d.dir) && hit2d.dir.length === 3);

  // 2D clear miss
  const miss2d = checkPointingRay({
    shoulder: [0, 1],
    hand: [0.5, 1],
    targetRect: { x: 1.0, y: 2.0, w: 0.4, h: 0.4 },
    tolerance: 0.08,
  });
  assert.equal(miss2d.ok, false);
  assert.ok(miss2d.missDist > 0.5);

  // 2D within tolerance
  const nearMiss = checkPointingRay({
    shoulder: [0, 0],
    hand: [1, 0],
    targetRect: { x: 2, y: 0.05, w: 0.5, h: 0.5 },
    tolerance: 0.08,
  });
  assert.equal(nearMiss.ok, true);
  assert.ok(nearMiss.missDist > 0 && nearMiss.missDist <= 0.08);

  // Pointing away from target
  const away = checkPointingRay({
    shoulder: [0, 0, 0],
    hand: [-0.5, 0, 0],
    targetRect: { minX: 1, maxX: 2, minY: -0.5, maxY: 0.5, minZ: -0.5, maxZ: 0.5 },
  });
  assert.equal(away.ok, false);
  assert.ok(away.missDist >= 1);

  // Degenerate zero-length ray
  const zero = checkPointingRay({
    shoulder: [1, 1],
    hand: [1, 1],
    targetRect: { x: 2, y: 1, w: 1, h: 1 },
  });
  assert.equal(zero.ok, false);
});
