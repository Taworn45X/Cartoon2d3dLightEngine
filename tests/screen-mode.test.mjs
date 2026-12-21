import assert from "node:assert/strict";
import test from "node:test";

import {
  VALID_SCREEN_MODES,
  normalizeScreenModeSpec,
  evaluateScreenModeState,
  createScreenModeOverlay,
} from "../core/render/screen-mode.mjs";

test("VALID_SCREEN_MODES is frozen and includes all 4 modes", () => {
  assert.equal(Object.isFrozen(VALID_SCREEN_MODES), true);
  assert.deepEqual(VALID_SCREEN_MODES, ["none", "cctv", "frost", "flashlight"]);
});

test("normalizeScreenModeSpec handles strings, objects, falsy, and invalid values", () => {
  assert.deepEqual(normalizeScreenModeSpec(null), { mode: "none" });
  assert.deepEqual(normalizeScreenModeSpec(undefined), { mode: "none" });
  assert.deepEqual(normalizeScreenModeSpec(""), { mode: "none" });
  assert.deepEqual(normalizeScreenModeSpec("none"), { mode: "none" });
  assert.deepEqual(normalizeScreenModeSpec("unknown-mode"), { mode: "none" });
  assert.deepEqual(normalizeScreenModeSpec({ mode: "laser" }), { mode: "none" });

  assert.deepEqual(normalizeScreenModeSpec("  CCTV  "), {
    mode: "cctv",
    camLabel: null,
    timestamp: null,
    peopleCount: null,
  });

  assert.deepEqual(
    normalizeScreenModeSpec({
      mode: "cctv",
      camLabel: "CAM 3 - ประตูหน้าร้าน",
      timestamp: "02:14:09",
      peopleCount: 2,
    }),
    {
      mode: "cctv",
      camLabel: "CAM 3 - ประตูหน้าร้าน",
      timestamp: "02:14:09",
      peopleCount: 2,
    },
  );

  assert.deepEqual(normalizeScreenModeSpec("frost"), {
    mode: "frost",
    tempLabel: null,
  });

  assert.deepEqual(
    normalizeScreenModeSpec({ mode: "frost", tempLabel: "-24°C" }),
    { mode: "frost", tempLabel: "-24°C" },
  );

  assert.deepEqual(normalizeScreenModeSpec("flashlight"), {
    mode: "flashlight",
    beamTarget: [0.5, 0.5],
  });

  assert.deepEqual(
    normalizeScreenModeSpec({ mode: "flashlight", beamTarget: [1.4, -0.2] }),
    { mode: "flashlight", beamTarget: [1, 0] },
  );
});

test("evaluateScreenModeState returns inactive state for none/falsy/invalid", () => {
  assert.deepEqual(evaluateScreenModeState(null, 0.5, 1.2), {
    active: false,
    mode: "none",
  });
  assert.deepEqual(evaluateScreenModeState("none", 0.5, 1.2), {
    active: false,
    mode: "none",
  });
  assert.deepEqual(evaluateScreenModeState({ mode: "invalid" }, 0.5, 1.2), {
    active: false,
    mode: "none",
  });
});

test("evaluateScreenModeState cctv mode blinks recOn and preserves fields", () => {
  const spec = {
    mode: "cctv",
    camLabel: "CAM 3 - ประตูหน้าร้าน",
    timestamp: "03:00:12",
    peopleCount: 1,
  };
  const s0 = evaluateScreenModeState(spec, 0.25, 0);
  assert.equal(s0.active, true);
  assert.equal(s0.mode, "cctv");
  assert.equal(s0.camLabel, "CAM 3 - ประตูหน้าร้าน");
  assert.equal(s0.timestamp, "03:00:12");
  assert.equal(s0.peopleCount, 1);
  assert.equal(s0.scanlineOpacity, 0.22);

  const states = [];
  for (let i = 0; i < 40; i++) {
    const t = i * 0.1;
    const state = evaluateScreenModeState(spec, 0.5, t);
    assert.equal(state.recOn, Math.sin(t * 5.5) > -0.2);
    states.push(state.recOn);
  }
  assert.equal(states.includes(true), true, "recOn should turn ON during cycle");
  assert.equal(states.includes(false), true, "recOn should turn OFF during cycle");

  const stringCctv = evaluateScreenModeState("cctv", 0, 65, {
    camLabel: "CAM 2",
    peopleCount: 0,
  });
  assert.equal(stringCctv.camLabel, "CAM 2");
  assert.equal(stringCctv.timestamp, "00:01:05");
  assert.equal(stringCctv.peopleCount, 0);
});

test("evaluateScreenModeState frost mode breathes within [0.64, 0.80]", () => {
  const alphas = [];
  for (let i = 0; i < 60; i++) {
    const t = i * 0.15;
    const state = evaluateScreenModeState({ mode: "frost", tempLabel: "-18°C" }, 0.5, t);
    assert.equal(state.active, true);
    assert.equal(state.mode, "frost");
    assert.equal(state.tempLabel, "-18°C");
    assert.equal(state.frostAlpha, 0.72 + Math.sin(t * 1.4) * 0.08);
    assert.ok(state.frostAlpha >= 0.64 - 1e-12 && state.frostAlpha <= 0.8 + 1e-12);
    alphas.push(state.frostAlpha);
  }
  assert.ok(Math.max(...alphas) > 0.78, "frostAlpha should breathe near upper bound");
  assert.ok(Math.min(...alphas) < 0.66, "frostAlpha should breathe near lower bound");
});

test("evaluateScreenModeState flashlight sways subtly and stays bounded in [0, 1]", () => {
  const target = [0.6, 0.4];
  const xs = [];
  const ys = [];
  for (let i = 0; i < 80; i++) {
    const t = i * 0.1;
    const state = evaluateScreenModeState(
      { mode: "flashlight", beamTarget: target },
      0.5,
      t,
    );
    assert.equal(state.active, true);
    assert.equal(state.mode, "flashlight");
    assert.equal(state.radiusPct, 30);
    assert.ok(state.beamX >= 0 && state.beamX <= 1);
    assert.ok(state.beamY >= 0 && state.beamY <= 1);
    assert.ok(Math.abs(state.beamX - target[0]) <= 0.04);
    assert.ok(Math.abs(state.beamY - target[1]) <= 0.035);
    xs.push(state.beamX);
    ys.push(state.beamY);
  }
  assert.ok(Math.max(...xs) > Math.min(...xs), "beamX should sway over time");
  assert.ok(Math.max(...ys) > Math.min(...ys), "beamY should sway over time");

  const edgeLow = evaluateScreenModeState({ mode: "flashlight", beamTarget: [0, 0] }, 0.5, 3.1);
  assert.ok(edgeLow.beamX >= 0 && edgeLow.beamX <= 1);
  assert.ok(edgeLow.beamY >= 0 && edgeLow.beamY <= 1);

  const edgeHigh = evaluateScreenModeState({ mode: "flashlight", beamTarget: [1, 1] }, 0.5, 0.2);
  assert.ok(edgeHigh.beamX >= 0 && edgeHigh.beamX <= 1);
  assert.ok(edgeHigh.beamY >= 0 && edgeHigh.beamY <= 1);
});

test("evaluateScreenModeState is strictly deterministic", () => {
  const cases = [
    { mode: "cctv", camLabel: "CAM 3", timestamp: "01:02:03", peopleCount: 2 },
    { mode: "frost", tempLabel: "-18°C" },
    { mode: "flashlight", beamTarget: [0.35, 0.65] },
    "none",
  ];
  for (const spec of cases) {
    const a = evaluateScreenModeState(spec, 0.42, 7.35, { camLabel: "META CAM" });
    const b = evaluateScreenModeState(spec, 0.42, 7.35, { camLabel: "META CAM" });
    assert.deepEqual(a, b);
  }
});

test("createScreenModeOverlay is a safe no-op without document", () => {
  const overlay = createScreenModeOverlay(null);
  assert.equal(typeof overlay.update, "function");
  assert.equal(typeof overlay.destroy, "function");
  const state = overlay.update({ screenMode: "cctv" }, 0.5, 1.2, {
    camLabel: "CAM 3 - ประตูหน้าร้าน",
  });
  assert.equal(state.active, true);
  assert.equal(state.mode, "cctv");
  assert.equal(state.camLabel, "CAM 3 - ประตูหน้าร้าน");
  overlay.destroy();
});
