import test from "node:test";
import assert from "node:assert/strict";
import { EASING_FNS, createTweenManager } from "../styles/shared-animation/tween-manager.js";

function assertClose(actual, expected, eps = 1e-6, msg) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg ?? `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

test("EASING_FNS exposes all required curves with valid endpoints and shapes", () => {
  const names = ["linear", "quadOut", "quadInOut", "cubicOut", "backOut", "sineInOut"];
  for (const name of names) {
    assert.equal(typeof EASING_FNS[name], "function", `Missing easing ${name}`);
    assertClose(EASING_FNS[name](0), 0, 1e-9, `${name}(0) should be 0`);
    assertClose(EASING_FNS[name](1), 1, 1e-9, `${name}(1) should be 1`);
  }

  assertClose(EASING_FNS.linear(0.5), 0.5);
  assertClose(EASING_FNS.quadOut(0.5), 0.75);
  assertClose(EASING_FNS.quadInOut(0.25), 0.125);
  assertClose(EASING_FNS.quadInOut(0.5), 0.5);
  assertClose(EASING_FNS.quadInOut(0.75), 0.875);
  assertClose(EASING_FNS.cubicOut(0.5), 0.875);
  assertClose(EASING_FNS.sineInOut(0.5), 0.5);
  assert.ok(EASING_FNS.backOut(0.7) > 1, "backOut should overshoot above 1");
});

test("play() cancels conflicting active tween on the exact (targetId, prop)", () => {
  const mgr = createTweenManager();
  const first = mgr.play({
    targetId: "hero",
    prop: "x",
    from: 0,
    to: 100,
    startTime: 0,
    duration: 2,
    easing: "linear",
  });
  assert.deepEqual(first.cancelledIds, []);
  assert.equal(mgr.getActiveCount("hero"), 1);

  const second = mgr.play({
    targetId: "hero",
    prop: "x",
    from: 50,
    to: 200,
    startTime: 1,
    duration: 2,
    easing: "linear",
  });
  assert.notEqual(second.id, first.id);
  assert.deepEqual(second.cancelledIds, [first.id]);
  assert.equal(mgr.getActiveCount("hero"), 1);

  // Before second tween starts, fallback is returned (first tween is cancelled).
  assert.equal(mgr.evaluate("hero", "x", 0.5, 42), 42);
  // Halfway through second tween -> 125.
  assertClose(mgr.evaluate("hero", "x", 2, 42), 125);
  // After second tween ends -> 200.
  assert.equal(mgr.evaluate("hero", "x", 3.5, 42), 200);
});

test("multi-property tweens on the same target and across targets are independent", () => {
  const mgr = createTweenManager();
  const tx = mgr.play({
    targetId: "hero",
    prop: "x",
    from: 0,
    to: 10,
    startTime: 0,
    duration: 1,
    easing: "linear",
  });
  const ty = mgr.play({
    targetId: "hero",
    prop: "y",
    from: 100,
    to: 200,
    startTime: 0,
    duration: 2,
    easing: "quadOut",
  });
  const other = mgr.play({
    targetId: "villain",
    prop: "x",
    from: 50,
    to: 0,
    startTime: 0,
    duration: 1,
    easing: "linear",
  });

  assert.deepEqual(tx.cancelledIds, []);
  assert.deepEqual(ty.cancelledIds, []);
  assert.deepEqual(other.cancelledIds, []);
  assert.equal(mgr.getActiveCount(), 3);
  assert.equal(mgr.getActiveCount("hero"), 2);
  assert.equal(mgr.getActiveCount("villain"), 1);

  // At t=0.5 all 3 are live; at t=1.5 only hero.y is still live.
  assert.equal(mgr.getActiveCount(undefined, 0.5), 3);
  assert.equal(mgr.getActiveCount(undefined, 1.5), 1);
  assert.equal(mgr.getActiveCount("hero", 1.5), 1);
  assert.equal(mgr.getActiveCount("villain", 1.5), 0);

  // Seekable deterministic evaluation out of order.
  assertClose(mgr.evaluate("hero", "y", 1, 0), 175);
  assertClose(mgr.evaluate("hero", "x", 0.5, 0), 5);
  assertClose(mgr.evaluate("villain", "x", 0.5, 0), 25);
  assertClose(mgr.evaluate("hero", "y", 1, 0), 175);
});

test("explicit cancel() supports single-property and full-target cancellation", () => {
  const mgr = createTweenManager();
  const a = mgr.play({
    targetId: "lamp",
    prop: "intensity",
    from: 0,
    to: 1,
    startTime: 0,
    duration: 1,
    easing: "linear",
  });
  const b = mgr.play({
    targetId: "lamp",
    prop: "colorTemp",
    from: 3000,
    to: 6000,
    startTime: 0,
    duration: 1,
    easing: "linear",
  });

  const singleCancelled = mgr.cancel("lamp", "intensity");
  assert.deepEqual(singleCancelled, [a.id]);
  assert.equal(mgr.evaluate("lamp", "intensity", 0.5, -1), -1);
  assertClose(mgr.evaluate("lamp", "colorTemp", 0.5, -1), 4500);
  assert.equal(mgr.getActiveCount("lamp"), 1);

  const allCancelled = mgr.cancel("lamp");
  assert.deepEqual(allCancelled, [b.id]);
  assert.equal(mgr.evaluate("lamp", "colorTemp", 0.5, -1), -1);
  assert.equal(mgr.getActiveCount("lamp"), 0);
  assert.deepEqual(mgr.cancel("lamp"), []);
});

test("reducedMotion: true snaps immediately to `to` when t >= startTime", () => {
  const mgr = createTweenManager({ reducedMotion: true });
  mgr.play({
    targetId: "cam",
    prop: "fov",
    from: 50,
    to: 35,
    startTime: 1,
    duration: 2,
    easing: "cubicOut",
  });

  assert.equal(mgr.evaluate("cam", "fov", 0.99, 50), 50);
  assert.equal(mgr.getActiveCount("cam", 0.99), 1);
  assert.equal(mgr.evaluate("cam", "fov", 1, 50), 35);
  assert.equal(mgr.evaluate("cam", "fov", 1.5, 50), 35);
  assert.equal(mgr.evaluate("cam", "fov", 5, 50), 35);
  assert.equal(mgr.getActiveCount("cam", 1), 0);
});

test("play() validates unknown easing functions", () => {
  const mgr = createTweenManager();
  assert.throws(
    () =>
      mgr.play({
        targetId: "hero",
        prop: "x",
        from: 0,
        to: 1,
        startTime: 0,
        duration: 1,
        easing: "notAnEasing",
      }),
    RangeError
  );
});
