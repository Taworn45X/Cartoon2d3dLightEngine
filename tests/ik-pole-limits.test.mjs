import test from "node:test";
import assert from "node:assert/strict";
import {
  clampJointAngle,
  smoothIkTarget,
  applyIkPoleHint,
} from "../styles/3d-diorama/character-ik.js";

test("clampJointAngle bounds elbow/knee angles and handles swapped/non-finite inputs", () => {
  assert.equal(clampJointAngle(-0.5, -2.2, 0), -0.5);
  assert.equal(clampJointAngle(0.4, -2.2, 0), 0);
  assert.equal(clampJointAngle(-3.1, -2.2, 0), -2.2);

  // Swapped min/max bounds still clamp properly
  assert.equal(clampJointAngle(0.8, 0, -2.2), 0);
  assert.equal(clampJointAngle(-2.8, 0, -2.2), -2.2);

  // Non-finite angle falls back safely into range
  assert.equal(clampJointAngle(Number.NaN, -1.5, -0.2), -0.2);
  assert.equal(clampJointAngle(Number.POSITIVE_INFINITY, -1.5, 1.5), 0);
});

test("smoothIkTarget follows SmoothTime exponential damping and Weight blend", () => {
  const prev = [0, 0, 0];
  const desired = [1, 2, 3];

  // smoothTime <= 0 snaps immediately modulated by weight
  assert.deepEqual(smoothIkTarget(prev, desired, 0.016, 0, 1), [1, 2, 3]);
  assert.deepEqual(smoothIkTarget(prev, desired, 0.016, 0, 0.5), [0.5, 1, 1.5]);

  // weight = 0 keeps previous target
  assert.deepEqual(smoothIkTarget(prev, desired, 0.5, 0.1, 0), [0, 0, 0]);

  // dt <= 0 keeps previous target when smoothTime > 0
  assert.deepEqual(smoothIkTarget(prev, desired, 0, 0.2, 1), [0, 0, 0]);

  // Positive dt moves monotonically toward desired without overshoot
  const step1 = smoothIkTarget(prev, desired, 0.05, 0.2, 1);
  const step2 = smoothIkTarget(step1, desired, 0.05, 0.2, 1);
  assert.ok(step1[0] > 0 && step1[0] < step2[0] && step2[0] < 1);
  const expectedAlpha = 1 - Math.exp(-0.05 / 0.2);
  assert.ok(Math.abs(step1[0] - expectedAlpha) < 1e-6);

  // Large dt converges cleanly to desired
  const converged = smoothIkTarget(prev, desired, 10, 0.1, 1);
  assert.ok(Math.abs(converged[0] - 1) < 1e-9);
  assert.ok(Math.abs(converged[1] - 2) < 1e-9);
  assert.ok(Math.abs(converged[2] - 3) < 1e-9);

  // Missing prevTarget or {x, y, z} object inputs return finite [x, y, z]
  assert.deepEqual(smoothIkTarget(null, { x: 2, y: -1, z: 4 }, 0.016, 0.2, 1), [2, -1, 4]);
  const sanitized = smoothIkTarget([Number.NaN, 0, 0], [1, Number.POSITIVE_INFINITY, 2], 0.016, 0, 1);
  assert.deepEqual(sanitized, [1, 0, 2]);
  assert.ok(sanitized.every(Number.isFinite));
});

test("applyIkPoleHint rotates mid-joint into pole plane while preserving limb lengths", () => {
  const shoulder = [0, 0, 0];
  const wrist = [0, 0, 0.4];
  const elbow = [0, -0.2, 0.2]; // initially pointing down (-Y)

  const upperBefore = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1], elbow[2] - shoulder[2]);
  const lowerBefore = Math.hypot(elbow[0] - wrist[0], elbow[1] - wrist[1], elbow[2] - wrist[2]);

  // Pole to the right (+X) rotates elbow cleanly onto +X half-plane
  const poleRight = [1, 0, 0.2];
  const rotated = applyIkPoleHint(elbow, shoulder, wrist, poleRight);
  assert.ok(Math.abs(rotated[0] - 0.2) < 1e-6, `Expected x=0.2, got ${rotated[0]}`);
  assert.ok(Math.abs(rotated[1]) < 1e-6, `Expected y=0, got ${rotated[1]}`);
  assert.ok(Math.abs(rotated[2] - 0.2) < 1e-6, `Expected z=0.2, got ${rotated[2]}`);

  const upperAfter = Math.hypot(rotated[0] - shoulder[0], rotated[1] - shoulder[1], rotated[2] - shoulder[2]);
  const lowerAfter = Math.hypot(rotated[0] - wrist[0], rotated[1] - wrist[1], rotated[2] - wrist[2]);
  assert.ok(Math.abs(upperAfter - upperBefore) < 1e-9);
  assert.ok(Math.abs(lowerAfter - lowerBefore) < 1e-9);

  // Degenerate/collinear pole or null pole returns original elbow unchanged
  assert.deepEqual(applyIkPoleHint(elbow, shoulder, wrist, null), elbow);
  assert.deepEqual(applyIkPoleHint(elbow, shoulder, wrist, [0, 0, 1]), elbow);
  assert.deepEqual(applyIkPoleHint([0, 0, 0.2], shoulder, wrist, poleRight), [0, 0, 0.2]);
});
