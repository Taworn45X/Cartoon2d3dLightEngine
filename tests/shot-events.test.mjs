import test from "node:test";
import assert from "node:assert/strict";

import {
  VALID_SHOT_EVENT_TYPES,
  evaluateShotEvents,
  createShotEventsOverlay,
} from "../core/render/shot-events.mjs";

test("VALID_SHOT_EVENT_TYPES contains the expected 8 frozen event types", () => {
  assert.deepEqual(VALID_SHOT_EVENT_TYPES, [
    "light-dip",
    "blackout",
    "flash",
    "spot-pulse",
    "shake",
    "zoom-punch",
    "glitch",
    "vignette-hit",
  ]);
  assert.equal(Object.isFrozen(VALID_SHOT_EVENT_TYPES), true);
});

test("empty, missing, and invalid events degrade gracefully to neutral state", () => {
  for (const shot of [null, undefined, {}, { events: null }, { events: [] }]) {
    const state = evaluateShotEvents(shot, 0.5, 1.2);
    assert.equal(state.active, false);
    assert.equal(state.dimOpacity, 0);
    assert.equal(state.dimColor, "#000000");
    assert.equal(state.flashOpacity, 0);
    assert.equal(state.flashColor, "#ffffff");
    assert.equal(state.spot.active, false);
    assert.equal(state.spot.opacity, 0);
    assert.equal(state.vignette.active, false);
    assert.equal(state.vignette.opacity, 0);
    assert.equal(state.shakeX, 0);
    assert.equal(state.shakeY, 0);
    assert.equal(state.scale, 1);
    assert.equal(state.glitchOpacity, 0);
  }

  const invalidShot = {
    events: [
      null,
      "light-dip",
      { type: "unknown-fx", at: 0.2 },
      { type: "flash", at: NaN },
      { type: "blackout", at: 0.3, intensity: 0 },
    ],
  };
  assert.equal(evaluateShotEvents(invalidShot, 0.3, 0.9).active, false);
});

test("3-pulse cooler flicker (light-dip at 0.20, 0.45, 0.70) peaks on each pulse and clears between", () => {
  const shot = {
    events: [
      { at: 0.2, type: "light-dip", dur: 0.08, intensity: 0.9, color: "#0b1320" },
      { at: 0.45, type: "light-dip", dur: 0.08, intensity: 1.0, color: "#0b1320" },
      { at: 0.7, type: "light-dip", dur: 0.08, intensity: 0.85, color: "#0b1320" },
    ],
  };

  // Between pulses -> clear
  assert.equal(evaluateShotEvents(shot, 0.1, 0.3).active, false);
  assert.equal(evaluateShotEvents(shot, 0.35, 1.05).active, false);
  assert.equal(evaluateShotEvents(shot, 0.6, 1.8).active, false);
  assert.equal(evaluateShotEvents(shot, 0.9, 2.7).active, false);

  // At trigger frames (15fps draft legibility) and peaks
  for (const at of [0.2, 0.45, 0.7]) {
    const startState = evaluateShotEvents(shot, at, at * 3);
    const peakState = evaluateShotEvents(shot, at + 0.08 * 0.12, (at + 0.01) * 3);
    const tailState = evaluateShotEvents(shot, at + 0.06, (at + 0.06) * 3);
    assert.equal(startState.active, true);
    assert.ok(startState.dimOpacity > 0.45, `pulse at ${at} should be strong on trigger frame`);
    assert.ok(peakState.dimOpacity >= startState.dimOpacity);
    assert.ok(tailState.dimOpacity < peakState.dimOpacity);
    assert.equal(peakState.dimColor, "#0b1320");
  }
});

test("blackout holds near full dim through mid-envelope and releases smoothly", () => {
  const shot = { events: [{ at: 0.5, type: "blackout", dur: 0.2, intensity: 1 }] };
  const start = evaluateShotEvents(shot, 0.5, 1.5);
  const midHold = evaluateShotEvents(shot, 0.58, 1.74);
  const release = evaluateShotEvents(shot, 0.68, 2.04);
  const after = evaluateShotEvents(shot, 0.75, 2.25);

  assert.ok(start.dimOpacity > 0.85);
  assert.ok(midHold.dimOpacity >= 0.95);
  assert.ok(release.dimOpacity > 0 && release.dimOpacity < midHold.dimOpacity);
  assert.equal(after.active, false);
});

test("flash supports custom color and crisp fast-attack envelope", () => {
  const shot = { events: [{ at: 0.3, type: "flash", dur: 0.08, color: "#fef08a", intensity: 1 }] };
  const peak = evaluateShotEvents(shot, 0.31, 0.93);
  assert.equal(peak.active, true);
  assert.ok(peak.flashOpacity > 0.8);
  assert.equal(peak.flashColor, "#fef08a");
  assert.equal(evaluateShotEvents(shot, 0.42, 1.26).flashOpacity, 0);
});

test("spot-pulse normalizes fractional and percentage coordinates and radius", () => {
  const shot = {
    events: [
      {
        at: 0.25,
        type: "spot-pulse",
        dur: 0.12,
        x: 0.72,
        y: 0.38,
        radius: 0.22,
        color: "#bae6fd",
        intensity: 1,
      },
    ],
  };
  const state = evaluateShotEvents(shot, 0.27, 0.81);
  assert.equal(state.active, true);
  assert.equal(state.spot.active, true);
  assert.equal(state.spot.xPct, 72);
  assert.equal(state.spot.yPct, 38);
  assert.equal(state.spot.radiusPct, 22);
  assert.equal(state.spot.color, "#bae6fd");
  assert.ok(state.spot.opacity > 0.6);
});

test("shake produces deterministic non-zero sin/cos offsets for identical inputs", () => {
  const shot = { events: [{ at: 0.4, type: "shake", dur: 0.1, shake: 18, intensity: 1 }] };
  const a = evaluateShotEvents(shot, 0.42, 1.26);
  const b = evaluateShotEvents(shot, 0.42, 1.26);
  assert.equal(a.active, true);
  assert.deepEqual({ x: a.shakeX, y: a.shakeY }, { x: b.shakeX, y: b.shakeY });
  assert.ok(Math.abs(a.shakeX) > 0 || Math.abs(a.shakeY) > 0);
  assert.ok(Math.abs(a.shakeX) <= 18.001);
  assert.ok(Math.abs(a.shakeY) <= 18.001);
});

test("zoom-punch boosts scale and returns cleanly to 1 outside event window", () => {
  const shot = { events: [{ at: 0.6, type: "zoom-punch", dur: 0.1, amount: 0.12, intensity: 1 }] };
  assert.equal(evaluateShotEvents(shot, 0.5, 1.5).scale, 1);
  const hit = evaluateShotEvents(shot, 0.612, 1.836);
  assert.equal(hit.active, true);
  assert.ok(hit.scale > 1.1 && hit.scale <= 1.121);
  assert.equal(evaluateShotEvents(shot, 0.75, 2.25).scale, 1);
});

test("glitch and vignette-hit activate independently and can stack cleanly", () => {
  const shot = {
    events: [
      { at: 0.3, type: "glitch", dur: 0.1, intensity: 0.9, shake: 8 },
      { at: 0.3, type: "vignette-hit", dur: 0.12, color: "#991b1b", intensity: 1 },
    ],
  };
  const state = evaluateShotEvents(shot, 0.312, 0.936);
  assert.equal(state.active, true);
  assert.ok(state.glitchOpacity > 0.6);
  assert.equal(state.vignette.active, true);
  assert.equal(state.vignette.color, "#991b1b");
  assert.ok(state.vignette.opacity > 0.7);
  assert.ok(Math.abs(state.shakeX) > 0 || Math.abs(state.shakeY) > 0);
});

test("createShotEventsOverlay is a safe no-op without document and returns evaluated state", () => {
  const overlay = createShotEventsOverlay(null);
  const state = overlay.update({ events: [{ at: 0.2, type: "flash", dur: 0.08 }] }, 0.21, 0.63);
  assert.equal(state.active, true);
  assert.ok(state.flashOpacity > 0.7);
  overlay.destroy();
});
