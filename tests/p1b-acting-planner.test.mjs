import test from "node:test";
import assert from "node:assert/strict";
import {
  ACTING_MODES,
  ACTING_STYLES,
  ACTING_STYLE_PROFILES,
  resolveActingMode,
  resolveActingStyle,
  planActionActing,
  blendExpressionParams,
} from "../styles/shared-animation/acting-planner.js";

const REQUIRED_FIELDS = [
  "active",
  "mode",
  "phase",
  "p",
  "eyeLead",
  "gazeBiasX",
  "gazeBiasY",
  "headYawOffset",
  "headTiltOffset",
  "torsoLeanOffset",
  "hipShiftX",
  "shoulderTilt",
  "shoulderLift",
  "ikWeight",
  "armRaise",
  "freeArmSway",
  "freeArmDrop",
  "squashY",
  "stretchX",
  "browLift",
  "mouthCorner",
  "gripLocked",
  "debugTag",
];

function assertValidActingState(state, label = "") {
  for (const field of REQUIRED_FIELDS) {
    assert.ok(Object.hasOwn(state, field), `${label} missing field ${field}`);
  }
  assert.equal(typeof state.active, "boolean", `${label} active must be boolean`);
  assert.equal(typeof state.gripLocked, "boolean", `${label} gripLocked must be boolean`);
  assert.equal(typeof state.phase, "string", `${label} phase must be string`);
  assert.equal(typeof state.debugTag, "string", `${label} debugTag must be string`);
  assert.ok(ACTING_MODES.includes(state.mode), `${label} invalid mode ${state.mode}`);

  for (const [k, v] of Object.entries(state)) {
    if (typeof v === "number") {
      assert.ok(Number.isFinite(v), `${label} field ${k} is not finite: ${v}`);
    }
  }
  assert.ok(state.p >= 0 && state.p <= 1, `${label} p out of range: ${state.p}`);
  assert.ok(state.ikWeight >= 0 && state.ikWeight <= 1, `${label} ikWeight out of range: ${state.ikWeight}`);
  assert.ok(state.eyeLead >= 0 && state.eyeLead <= 1, `${label} eyeLead out of range: ${state.eyeLead}`);
  assert.ok(state.squashY > 0.8 && state.squashY < 1.2, `${label} squashY out of bounds: ${state.squashY}`);
  assert.ok(state.stretchX > 0.8 && state.stretchX < 1.2, `${label} stretchX out of bounds: ${state.stretchX}`);
}

test("mode & style enums and resolvers default safely", () => {
  assert.deepEqual(ACTING_MODES, ["legacy", "preview"]);
  assert.deepEqual(ACTING_STYLES, ["deadpan", "natural", "expressive"]);

  assert.equal(resolveActingMode(), "preview");
  assert.equal(resolveActingMode(null), "preview");
  assert.equal(resolveActingMode({}), "preview");
  assert.equal(resolveActingMode({ actingMode: "unknown" }), "preview");
  assert.equal(resolveActingMode("invalid"), "preview");
  assert.equal(resolveActingMode("preview"), "preview");
  assert.equal(resolveActingMode("  PREVIEW "), "preview");
  assert.equal(resolveActingMode({ actingMode: "preview" }), "preview");
  assert.equal(resolveActingMode({ mode: "preview" }), "preview");
  assert.equal(resolveActingMode("legacy"), "legacy");
  assert.equal(resolveActingMode("  LEGACY "), "legacy");
  assert.equal(resolveActingMode({ actingMode: "legacy" }), "legacy");
  assert.equal(resolveActingMode({ mode: "legacy" }), "legacy");

  assert.equal(resolveActingStyle(), "natural");
  assert.equal(resolveActingStyle(""), "natural");
  assert.equal(resolveActingStyle("bogus"), "natural");
  assert.equal(resolveActingStyle("deadpan"), "deadpan");
  assert.equal(resolveActingStyle("  Expressive "), "expressive");
  assert.equal(resolveActingStyle("natural"), "natural");
});

test("ACTING_STYLE_PROFILES are frozen and distinct across deadpan/natural/expressive", () => {
  const { deadpan, natural, expressive } = ACTING_STYLE_PROFILES;
  assert.ok(Object.isFrozen(ACTING_STYLE_PROFILES));
  assert.ok(Object.isFrozen(deadpan));
  assert.ok(Object.isFrozen(natural));
  assert.ok(Object.isFrozen(expressive));

  assert.ok(deadpan.amplitude < natural.amplitude && natural.amplitude < expressive.amplitude);
  assert.ok(deadpan.timingScale < natural.timingScale && natural.timingScale < expressive.timingScale);
  assert.ok(deadpan.hipShiftAmp < natural.hipShiftAmp && natural.hipShiftAmp < expressive.hipShiftAmp);
  assert.ok(deadpan.squashAmp < natural.squashAmp && natural.squashAmp < expressive.squashAmp);
  assert.ok(deadpan.holdBias > natural.holdBias && natural.holdBias > expressive.holdBias);
  assert.ok(deadpan.browAmp < natural.browAmp && natural.browAmp < expressive.browAmp);
  assert.ok(deadpan.mouthAmp < natural.mouthAmp && natural.mouthAmp < expressive.mouthAmp);
});

test("explicit legacy mode in planActionActing returns inactive safe state", () => {
  const s = planActionActing({
    mode: "legacy",
    action: "point_at",
    start: 0,
    end: 2,
    t: 1,
  });
  assertValidActingState(s, "legacy-explicit");
  assert.equal(s.active, false);
  assert.equal(s.mode, "legacy");
  assert.equal(s.ikWeight, 0);
  assert.equal(s.hipShiftX, 0);
});

test("point_at follows beat sequence (rest -> eye_lead -> prep -> arm_raise -> hold -> settle)", () => {
  const base = {
    action: "point_at",
    start: 1.0,
    end: 3.0,
    actingStyle: "natural",
    facingDir: 1,
  };

  const s0 = planActionActing({ ...base, t: 1.0 }); // p=0.00 rest
  const s1 = planActionActing({ ...base, t: 1.36 }); // p=0.18 eye_lead
  const s2 = planActionActing({ ...base, t: 1.64 }); // p=0.32 prep
  const s3 = planActionActing({ ...base, t: 1.94 }); // p=0.47 arm_raise
  const s4 = planActionActing({ ...base, t: 2.34 }); // p=0.67 hold
  const s5 = planActionActing({ ...base, t: 2.84 }); // p=0.92 settle
  const s6 = planActionActing({ ...base, t: 3.0 }); // p=1.00 end

  for (const [idx, st] of [s0, s1, s2, s3, s4, s5, s6].entries()) {
    assertValidActingState(st, `point_at_${idx}`);
  }

  assert.equal(s0.phase, "rest");
  assert.equal(s0.ikWeight, 0, "point_at MUST NOT snap ikWeight to 1 on frame 0");

  assert.equal(s1.phase, "eye_lead");
  assert.ok(s1.eyeLead > 0.4, "eye lead should engage before head turn");
  assert.ok(Math.abs(s1.headYawOffset) < 0.05, "head should lag eye lead");
  assert.equal(s1.ikWeight, 0);

  assert.equal(s2.phase, "prep");
  assert.ok(Math.abs(s2.hipShiftX) > 0.005, "weight shift anticipation during prep");
  assert.ok(s2.headYawOffset > s1.headYawOffset);
  assert.equal(s2.ikWeight, 0);

  assert.equal(s3.phase, "arm_raise");
  assert.ok(s3.ikWeight > 0.1 && s3.ikWeight < 0.9, `arm_raise should blend smoothly: ${s3.ikWeight}`);

  assert.equal(s4.phase, "hold");
  assert.equal(s4.ikWeight, 1);
  assert.ok(s4.armRaise >= 0.99);

  assert.equal(s5.phase, "settle");
  assert.ok(s5.ikWeight > 0 && s5.ikWeight < 1, "settle should ease ikWeight down smoothly");
  assert.equal(s6.ikWeight, 0);
});

test("point_at snaps raiseEnd near accent marker inside shot window", () => {
  const base = {
    action: "point_at",
    start: 0,
    end: 2.0,
    actingStyle: "natural",
  };
  const withoutMarker = planActionActing({ ...base, t: 1.4 }); // p=0.70 (hold)
  const withLateMarker = planActionActing({
    ...base,
    t: 1.25, // p=0.625 (still raising when marker is at 1.4s -> p=0.70)
    markers: [{ t: 1.4, name: "point_accent" }],
  });
  const atMarker = planActionActing({
    ...base,
    t: 1.42, // p=0.71 (just past marker -> hold)
    markers: [{ t: 1.4, name: "point_accent" }],
  });
  assert.equal(withoutMarker.phase, "hold");
  assert.equal(withLateMarker.phase, "arm_raise");
  assert.equal(atMarker.phase, "hold");
  assert.equal(atMarker.ikWeight, 1);
});

test("prevAction & nextAction carryover prevents drop between consecutive point_at shots", () => {
  const startCarry = planActionActing({
    action: "point_at",
    prevAction: "point_at",
    start: 2,
    end: 4,
    t: 2,
  });
  assertValidActingState(startCarry, "carry-in");
  assert.equal(startCarry.phase, "carryover");
  assert.equal(startCarry.ikWeight, 1);

  const endCarry = planActionActing({
    action: "point_at",
    nextAction: "point_at",
    start: 0,
    end: 2,
    t: 2,
  });
  assertValidActingState(endCarry, "carry-out");
  assert.equal(endCarry.phase, "hold_carryover");
  assert.equal(endCarry.ikWeight, 1);
});

test("duration adaptation across 0.4s, 1.2s, 2.5s, and 5.0s", () => {
  // 0.4s drops drawn-out rest/prep and gets straight to eye lead & action read
  const shortStart = planActionActing({ action: "point_at", start: 0, end: 0.4, t: 0.02 });
  const shortRaise = planActionActing({ action: "point_at", start: 0, end: 0.4, t: 0.12 });
  const shortHold = planActionActing({ action: "point_at", start: 0, end: 0.4, t: 0.25 });
  assert.equal(shortStart.phase, "eye_lead");
  assert.equal(shortRaise.phase, "arm_raise");
  assert.equal(shortHold.phase, "hold");
  assert.equal(shortHold.ikWeight, 1);

  // 1.2s & 2.5s keep standard readable beat proportions
  for (const dur of [1.2, 2.5]) {
    const rest = planActionActing({ action: "point_at", start: 0, end: dur, t: 0.05 * dur });
    const eye = planActionActing({ action: "point_at", start: 0, end: dur, t: 0.18 * dur });
    const prep = planActionActing({ action: "point_at", start: 0, end: dur, t: 0.32 * dur });
    const raise = planActionActing({ action: "point_at", start: 0, end: dur, t: 0.48 * dur });
    const hold = planActionActing({ action: "point_at", start: 0, end: dur, t: 0.68 * dur });
    const settle = planActionActing({ action: "point_at", start: 0, end: dur, t: 0.9 * dur });
    assert.equal(rest.phase, "rest");
    assert.equal(eye.phase, "eye_lead");
    assert.equal(prep.phase, "prep");
    assert.equal(raise.phase, "arm_raise");
    assert.equal(hold.phase, "hold");
    assert.equal(settle.phase, "settle");
  }

  // 5.0s caps turn/raise in real seconds and extends readable hold (NOT stretching head turn to 2.0s!)
  const longAt1p3s = planActionActing({ action: "point_at", start: 0, end: 5.0, t: 1.3 });
  const longAt3p5s = planActionActing({ action: "point_at", start: 0, end: 5.0, t: 3.5 });
  const longAt4p3s = planActionActing({ action: "point_at", start: 0, end: 5.0, t: 4.3 });
  assert.equal(longAt1p3s.phase, "hold", "5.0s shot should already be in readable hold at 1.3s");
  assert.equal(longAt1p3s.ikWeight, 1);
  assert.equal(longAt3p5s.phase, "hold");
  assert.equal(longAt4p3s.phase, "hold");
});

test("sampling across 8, 15, and 30 fps stays finite, bounded, and consistent", () => {
  for (const fps of [8, 15, 30]) {
    const dt = 1 / fps;
    let prevIk = -1;
    let sawPeak = false;
    for (let i = 0; i <= fps * 2; i++) {
      const t = Math.min(2.0, i * dt);
      const s = planActionActing({
        action: "point_at",
        start: 0,
        end: 2.0,
        t,
        actingStyle: "expressive",
      });
      assertValidActingState(s, `fps${fps}_f${i}`);
      if (t <= 1.2 && prevIk >= 0) {
        assert.ok(s.ikWeight >= prevIk - 1e-9, `fps${fps} ikWeight should not dip while raising/holding`);
      }
      if (s.ikWeight === 1) sawPeak = true;
      prevIk = s.ikWeight;
    }
    assert.ok(sawPeak, `fps${fps} should reach full ikWeight hold`);
  }
});

test("end === start, end < start, and NaN inputs produce zero NaN safe instant states", () => {
  const zeroDur = planActionActing({ action: "point_at", start: 2.5, end: 2.5, t: 2.5 });
  assertValidActingState(zeroDur, "zeroDur");
  assert.equal(zeroDur.phase, "instant");

  const negDur = planActionActing({ action: "look_at", start: 5.0, end: 3.0, t: 4.0 });
  assertValidActingState(negDur, "negDur");

  const nanInput = planActionActing({
    action: "point_at",
    start: NaN,
    end: Infinity,
    t: -Infinity,
    intensity: NaN,
    facingDir: NaN,
    emotion: "nonexistent_emotion",
    markers: [{ t: NaN, name: "bad" }, null],
  });
  assertValidActingState(nanInput, "nanInput");
});

test("grip invariant holds across pick_up, grab_hold, drink, put_down, and hasHold===true", () => {
  for (const action of ["pick_up", "grab_hold", "drink", "put_down"]) {
    const endState = planActionActing({
      action,
      start: 0,
      end: 2.0,
      t: 2.0,
      actingStyle: "natural",
    });
    assertValidActingState(endState, `grip_${action}_end`);
    assert.equal(endState.gripLocked, true, `${action} must lock grip`);
    assert.equal(endState.ikWeight, 1, `${action} must NEVER auto-drop ikWeight at end of shot`);
  }

  const withHasHold = planActionActing({
    action: "point_at",
    hasHold: true,
    start: 0,
    end: 2.0,
    t: 2.0,
  });
  assertValidActingState(withHasHold, "hasHold_end");
  assert.equal(withHasHold.gripLocked, true);
  assert.equal(withHasHold.ikWeight, 1);

  const idleWithHold = planActionActing({
    action: "idle",
    hasHold: true,
    start: 0,
    end: 2.0,
    t: 1.5,
  });
  assert.equal(idleWithHold.gripLocked, true);
  assert.equal(idleWithHold.ikWeight, 1);
});

test("reaction / look_at cleanly separates deadpan, natural, and expressive styles", () => {
  const sample = (style) =>
    planActionActing({
      action: "look_at",
      start: 0,
      end: 2.0,
      t: 0.9, // p=0.45 anticipate / peak reaction
      actingStyle: style,
      emotion: "surprised",
      facingDir: 1,
    });

  const deadpan = sample("deadpan");
  const natural = sample("natural");
  const expressive = sample("expressive");

  assertValidActingState(deadpan, "react_deadpan");
  assertValidActingState(natural, "react_natural");
  assertValidActingState(expressive, "react_expressive");

  assert.ok(Math.abs(deadpan.headYawOffset) < Math.abs(natural.headYawOffset));
  assert.ok(Math.abs(natural.headYawOffset) < Math.abs(expressive.headYawOffset));
  assert.ok(deadpan.browLift < natural.browLift && natural.browLift < expressive.browLift);
  assert.ok(deadpan.shoulderLift < natural.shoulderLift && natural.shoulderLift < expressive.shoulderLift);
  assert.ok(Math.abs(deadpan.squashY - 1) < Math.abs(expressive.squashY - 1));
});

test("neutral emotion keeps mouthCorner strictly 0 across all styles", () => {
  for (const style of ACTING_STYLES) {
    const s = planActionActing({
      action: "idle",
      emotion: "neutral",
      actingStyle: style,
      start: 0,
      end: 2,
      t: 1,
    });
    assert.equal(s.mouthCorner, 0, `${style} neutral mouthCorner must stay 0`);
  }
});

test("contrapposto weight shift is strictly damped to 0 when isSitting or isRunning", () => {
  const standing = planActionActing({ action: "point_at", start: 0, end: 2, t: 0.68, isSitting: false, isRunning: false });
  const sitting = planActionActing({ action: "point_at", start: 0, end: 2, t: 0.68, isSitting: true, isRunning: false });
  const running = planActionActing({ action: "point_at", start: 0, end: 2, t: 0.68, isSitting: false, isRunning: true });
  const runAction = planActionActing({ action: "run", start: 0, end: 2, t: 0.5 });

  assert.ok(Math.abs(standing.hipShiftX) > 0.01);
  assert.equal(sitting.hipShiftX, 0);
  assert.equal(running.hipShiftX, 0);
  assert.equal(runAction.hipShiftX, 0);
});

test("forward, backward, and random jump seek produce bit-identical results", () => {
  const times = Array.from({ length: 21 }, (_, i) => i * 0.1);
  const inputFor = (t) => ({
    action: "point_at",
    start: 0,
    end: 2.0,
    t,
    actingStyle: "expressive",
    emotion: "smug",
    facingDir: -1,
    markers: [{ t: 1.05, name: "accent" }],
  });

  const forward = times.map((t) => JSON.stringify(planActionActing(inputFor(t))));
  const backward = [...times].reverse().map((t) => JSON.stringify(planActionActing(inputFor(t)))).reverse();
  const shuffledIdx = [14, 2, 19, 0, 8, 11, 5, 20, 3, 16, 1, 7, 13, 4, 18, 9, 15, 6, 12, 10, 17];
  const randomMap = new Map();
  for (const idx of shuffledIdx) {
    randomMap.set(idx, JSON.stringify(planActionActing(inputFor(times[idx]))));
  }

  for (let i = 0; i < times.length; i++) {
    assert.equal(backward[i], forward[i], `backward mismatch at index ${i}`);
    assert.equal(randomMap.get(i), forward[i], `random seek mismatch at index ${i}`);
  }
});

test("blendExpressionParams interpolates smoothly and guards edge cases", () => {
  const start = blendExpressionParams("neutral", "surprised", 0);
  const mid = blendExpressionParams("neutral", "surprised", 0.5);
  const end = blendExpressionParams("neutral", "surprised", 1);

  assert.equal(start.mouthCorner, 0);
  assert.equal(start.mouthOpen, 0);
  assert.ok(mid.eyeOpen > start.eyeOpen && mid.eyeOpen < end.eyeOpen);
  assert.ok(mid.browLift > start.browLift && mid.browLift < end.browLift);
  assert.ok(mid.mouthOpen > start.mouthOpen && mid.mouthOpen < end.mouthOpen);
  assert.equal(end.blend, 1);

  const clampedLo = blendExpressionParams("deadpan", "happy", -2);
  const clampedHi = blendExpressionParams("deadpan", "happy", 5);
  const nanBlend = blendExpressionParams("deadpan", "happy", NaN);
  assert.equal(clampedLo.blend, 0);
  assert.equal(clampedHi.blend, 1);
  assert.equal(nanBlend.blend, 0);

  const custom = blendExpressionParams(
    { eyeOpen: 0.8, browLift: -0.2, mouthCorner: 0.0 },
    { eyeOpen: 1.2, browLift: 0.6, mouthCorner: 0.8 },
    0.25,
  );
  assert.ok(Math.abs(custom.eyeOpen - 0.9) < 1e-9);
  assert.ok(Math.abs(custom.browLift - 0.0) < 1e-9);
  assert.ok(Math.abs(custom.mouthCorner - 0.2) < 1e-9);
});
