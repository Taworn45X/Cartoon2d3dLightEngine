import test from "node:test";
import assert from "node:assert/strict";

import {
  LIGHTING_PRESETS,
  resolveLightingPreset,
  getMoodPostGrade,
  resolveSkyStops,
  updateAtmosphere,
} from "../styles/3d-diorama/stages.js";
import { isDarkWorldPreset } from "../styles/2din3dland/world2d3d.js";

function createMockColor(initial = 0) {
  return {
    hex: initial,
    set(val) {
      this.hex = val;
      return this;
    },
    setHex(val) {
      this.hex = val;
      return this;
    },
    setRGB(r, g, b) {
      this.rgb = [r, g, b];
      return this;
    },
  };
}

function createMockLight() {
  return {
    color: createMockColor(),
    groundColor: createMockColor(),
    intensity: 0,
    position: {
      x: 0,
      y: 0,
      z: 0,
      set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
      },
    },
  };
}

class MockFogExp2 {
  constructor(color, density) {
    this.isFogExp2 = true;
    this.color = createMockColor(color);
    this.density = density;
  }
}

function createMockRig() {
  return {
    THREE: {
      Color: class {
        constructor(hex) {
          this.hex = hex;
        }
      },
      FogExp2: MockFogExp2,
    },
    scene: { background: null, fog: null },
    skyMat: { color: createMockColor() },
    defaultMood: "tense",
    defaultLighting: "campfire-moon",
    particlePools: [],
    lights: {
      ambient: createMockLight(),
      hemi: createMockLight(),
      keyLight: createMockLight(),
      rimLight: createMockLight(),
      accentLight: createMockLight(),
    },
  };
}

test("resolveLightingPreset maps warm-cool-rim alias to campfire-moon", () => {
  const canonical = resolveLightingPreset("campfire-moon");
  const alias = resolveLightingPreset("warm-cool-rim");
  assert.ok(canonical);
  assert.strictEqual(canonical, LIGHTING_PRESETS["campfire-moon"]);
  assert.strictEqual(alias, canonical);
  assert.strictEqual(canonical.fogDensity, 0.032);
  assert.strictEqual(canonical.animate, "campfire");
  assert.deepStrictEqual(canonical.keyPos, [0.0, 1.35, 2.2]);
  assert.deepStrictEqual(canonical.rimPos, [-3.6, 5.8, -4.2]);
  assert.deepStrictEqual(canonical.accentPos, [0.0, 0.85, 1.1]);
});

test("getMoodPostGrade returns campfire-moon bloom and warm/cool atmosphereWash", () => {
  const grade = getMoodPostGrade("tense", "campfire-moon");
  const aliasGrade = getMoodPostGrade("tense", "warm-cool-rim");
  assert.ok(grade.bloomStrength >= 0.3, `expected bloomStrength >= 0.3, got ${grade.bloomStrength}`);
  assert.strictEqual(grade.bloomStrength, 0.34);
  assert.strictEqual(grade.bloomThreshold, 1.46);
  assert.ok(grade.atmosphereWash, "expected non-null atmosphereWash");
  assert.deepStrictEqual(aliasGrade, grade);
});

test("resolveSkyStops uses dark night sky for campfire-moon and warm-cool-rim", () => {
  const sky = resolveSkyStops("tense", "campfire-moon");
  const aliasSky = resolveSkyStops("tense", "warm-cool-rim");
  assert.strictEqual(sky.key, "campfire-moon");
  assert.strictEqual(sky.theme, "night");
  assert.deepStrictEqual(aliasSky, sky);
});

test("isDarkWorldPreset returns true for campfire-moon string and object forms", () => {
  assert.strictEqual(isDarkWorldPreset("campfire-moon"), true);
  assert.strictEqual(isDarkWorldPreset("warm-cool-rim"), true);
  assert.strictEqual(isDarkWorldPreset({ lighting: "campfire-moon" }), true);
  assert.strictEqual(isDarkWorldPreset({ lighting: "warm-cool-rim" }), true);
});

test("updateAtmosphere applies FogExp2 and deterministic campfire flicker with steady moon rim", () => {
  const rig = createMockRig();
  const tA = 0.0;
  const tB = 0.25;

  updateAtmosphere(rig, { moodName: "tense", lightingName: "campfire-moon", effects: [], t: tA });
  assert.ok(rig.scene.fog instanceof MockFogExp2);
  assert.ok(rig.scene.fog.density >= 0.03, `expected density >= 0.03, got ${rig.scene.fog.density}`);
  assert.strictEqual(rig.scene.fog.density, 0.032);

  const keyA = rig.lights.keyLight.intensity;
  const accentA = rig.lights.accentLight.intensity;
  const rimA = rig.lights.rimLight.intensity;

  const expectedFlickerA = 1 + 0.1 * Math.sin(tA * 11) + 0.06 * Math.sin(tA * 23 + 1.3);
  assert.ok(Math.abs(keyA - 3.1 * expectedFlickerA) < 1e-9);
  assert.ok(Math.abs(accentA - 4.4 * expectedFlickerA) < 1e-9);
  assert.strictEqual(rimA, 2.65);

  updateAtmosphere(rig, { moodName: "tense", lightingName: "campfire-moon", effects: [], t: tB });
  const keyB = rig.lights.keyLight.intensity;
  const accentB = rig.lights.accentLight.intensity;
  const rimB = rig.lights.rimLight.intensity;

  const expectedFlickerB = 1 + 0.1 * Math.sin(tB * 11) + 0.06 * Math.sin(tB * 23 + 1.3);
  assert.ok(Math.abs(keyB - 3.1 * expectedFlickerB) < 1e-9);
  assert.ok(Math.abs(accentB - 4.4 * expectedFlickerB) < 1e-9);
  assert.notStrictEqual(keyB, keyA);
  assert.notStrictEqual(accentB, accentA);
  assert.strictEqual(rimB, 2.65);

  // Determinism check for tA
  updateAtmosphere(rig, { moodName: "tense", lightingName: "campfire-moon", effects: ["fog-heavy"], t: tA });
  assert.strictEqual(rig.lights.keyLight.intensity, keyA);
  assert.strictEqual(rig.lights.accentLight.intensity, accentA);
  assert.ok(Math.abs(rig.scene.fog.density - 0.0592) < 1e-9);
});
