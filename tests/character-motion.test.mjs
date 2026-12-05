import test from "node:test";
import assert from "node:assert/strict";
import {
  RUN_STEP_SECONDS,
  getRunStep,
  getRunMotion,
  getShockStretch,
} from "../styles/shared-motion.js";

test("running approaches alternate grounded impacts on a shared seekable cadence", () => {
  const first = getRunStep(12 * RUN_STEP_SECONDS);
  const second = getRunStep(13 * RUN_STEP_SECONDS);
  assert.equal(first.side, -1);
  assert.equal(second.side, 1);
  assert.ok(first.dustAge < 1e-8);
  assert.ok(second.dustAge < 1e-8);
  assert.equal(getRunStep(13.8 * RUN_STEP_SECONDS).dustAge, 1);
  assert.deepEqual(getRunStep(12 * RUN_STEP_SECONDS), first);
});

test("running and shocked deformation have brief pulses and return to rest", () => {
  assert.deepEqual(getRunMotion(0), { effort: 0, stretch: 0 });
  assert.deepEqual(getRunMotion(1), { effort: 0, stretch: 0 });
  assert.ok(getRunMotion(0.04).stretch < 0);
  assert.ok(getRunMotion(0.13).stretch > 0);
  assert.ok(getRunMotion(0.9).stretch < 0);
  assert.deepEqual(getRunMotion(0.5), { effort: 1, stretch: 0 });
  assert.ok(getShockStretch(0.04) > 0);
  assert.ok(getShockStretch(0.12) < 0);
  assert.equal(getShockStretch(0.5), 0);
});
