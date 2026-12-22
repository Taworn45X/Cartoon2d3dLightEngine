import test from "node:test";
import assert from "node:assert/strict";

import {
  computeActorCentroid,
  computeMinSafeDistance,
  evaluate2d3dCamera,
  evaluateCameraBeats,
} from "../styles/2din3dland/camera2d3d.js";
import {
  resolveCameraDofConfig,
  resolveGradeConfig,
} from "../styles/2din3dland/postPipeline.js";

const DEG_TO_RAD = Math.PI / 180;
const NEW_PRESETS = [
  "ots-foreground-left",
  "ots-foreground-right",
  "extreme-close-up",
  "dutch-left",
  "dutch-right",
  "low-angle-hero",
  "high-angle-dread",
];

function makeBounds() {
  return computeActorCentroid([{ x: 0, y: 0, z: 0 }]);
}

function assertFiniteCamera(cam, label) {
  assert.ok(cam && typeof cam === "object", `${label}: camera object`);
  assert.equal(cam.position.length, 3, `${label}: position length`);
  assert.equal(cam.target.length, 3, `${label}: target length`);
  for (const v of cam.position) assert.ok(Number.isFinite(v), `${label}: finite position ${v}`);
  for (const v of cam.target) assert.ok(Number.isFinite(v), `${label}: finite target ${v}`);
  assert.ok(Number.isFinite(cam.fov), `${label}: finite fov`);
  assert.ok(Number.isFinite(cam.roll), `${label}: finite roll`);
}

test("all new cinematic camera presets return finite { position, target, fov, roll }", () => {
  const bounds = makeBounds();
  const railCfg = { basePos: [0, 1.6, 7.2], fov: 54 };

  for (const preset of NEW_PRESETS) {
    const cam = evaluate2d3dCamera(preset, railCfg, 0.5, 1.2, bounds, null);
    assertFiniteCamera(cam, preset);
  }
});

test("preset geometry, fov, and dutch tilt match spec", () => {
  const bounds = makeBounds();
  const [cx, cy, cz] = bounds.centroid;
  const railCfg = { basePos: [0, 1.6, 7.2], fov: 54 };

  const otsL = evaluate2d3dCamera("ots-foreground-left", railCfg, 0.5, 0, bounds, null);
  assert.ok(Math.abs(otsL.position[0] - (cx - 0.78)) < 1e-6);
  assert.ok(Math.abs(otsL.position[1] - (cy + 0.16)) < 1e-6);
  assert.ok(otsL.position[2] >= (bounds.maxZ ?? cz + 0.8) + 3.05 - 1e-6);
  assert.equal(otsL.fov, 48);

  const otsR = evaluate2d3dCamera("ots-foreground-right", railCfg, 0.5, 0, bounds, null);
  assert.ok(Math.abs(otsR.position[0] - (cx + 0.78)) < 1e-6);
  assert.ok(Math.abs(otsR.position[1] - (cy + 0.16)) < 1e-6);
  assert.ok(otsR.position[2] >= (bounds.maxZ ?? cz + 0.8) + 3.05 - 1e-6);
  assert.equal(otsR.fov, 48);

  const ecu = evaluate2d3dCamera("extreme-close-up", railCfg, 0.5, 0, bounds, null);
  const ecuMinDist = computeMinSafeDistance(bounds, { fovDeg: 38, aspect: 1080 / 1920, cameraType: "extreme-close-up" });
  assert.ok(ecu.cameraTrace && ecu.cameraTrace.predictedFaceRatio >= 0.70 && ecu.cameraTrace.predictedFaceRatio <= 0.96, `expected ECU face ratio in [0.70,0.96], got ${ecu.cameraTrace?.predictedFaceRatio}`);
  assert.ok(ecu.cameraTrace.eyesInFrame === true);
  assert.ok(Math.abs(ecu.position[2] - (cz + ecuMinDist)) < 1e-3);
  assert.ok(ecu.position[2] < cz + 1.5, `expected tight ECU z < cz+1.5, got ${ecu.position[2]}`);
  assert.equal(ecu.fov, 38);

  const dutchL = evaluate2d3dCamera("dutch-left", railCfg, 0.5, 0, bounds, null);
  const dutchR = evaluate2d3dCamera("dutch-right", railCfg, 0.5, 0, bounds, null);
  assert.ok(Math.abs(dutchL.position[0] - (cx - 0.55)) < 1e-6);
  assert.ok(Math.abs(dutchR.position[0] - (cx + 0.55)) < 1e-6);
  assert.ok(Math.abs(Math.abs(dutchL.roll) - 0.122) < 0.002, `expected |dutchL.roll|≈0.122, got ${dutchL.roll}`);
  assert.ok(Math.abs(Math.abs(dutchR.roll) - 0.122) < 0.002, `expected |dutchR.roll|≈0.122, got ${dutchR.roll}`);
  assert.ok(dutchL.roll < 0 && dutchR.roll > 0);

  const lowHero = evaluate2d3dCamera("low-angle-hero", railCfg, 0.5, 0, bounds, null);
  assert.ok(Math.abs(lowHero.position[1] - 0.52) < 1e-6);
  assert.ok(Math.abs(lowHero.target[1] - (cy + 0.52)) < 1e-6);
  assert.equal(lowHero.fov, 52);

  const highDread = evaluate2d3dCamera("high-angle-dread", railCfg, 0.5, 0, bounds, null);
  assert.ok(Math.abs(highDread.position[1] - (cy + 2.15)) < 1e-6);
  assert.ok(Math.abs(highDread.target[1] - (cy - 0.1)) < 1e-6);
  assert.equal(highDread.fov, 52);
});

test("shot.rollDeg and beat.rollDeg clamp to +-15 deg and beat.fov overrides fov", () => {
  const bounds = makeBounds();
  const railCfg = { basePos: [0, 1.6, 7.2], fov: 54 };
  const maxRad = 15 * DEG_TO_RAD;

  const camPos = evaluate2d3dCamera("wide-establish", railCfg, 0.5, 0, bounds, null, {
    shot: { rollDeg: 42 },
  });
  const camNeg = evaluate2d3dCamera("wide-establish", railCfg, 0.5, 0, bounds, null, {
    shot: { rollDeg: -90 },
  });
  assert.ok(Math.abs(camPos.roll - maxRad) < 1e-6);
  assert.ok(Math.abs(camNeg.roll + maxRad) < 1e-6);

  const shot = {
    camera: "wide-establish",
    rollDeg: 5,
    cameraBeats: [
      { at: 0.0, camera: "wide-establish", cut: true },
      { at: 0.5, camera: "low-angle-hero", rollDeg: 30, fov: 44, cut: true },
    ],
  };

  const beat0 = evaluateCameraBeats(shot, railCfg, 0.1, 0, bounds, null);
  assert.ok(Math.abs(beat0.roll - 5 * DEG_TO_RAD) < 1e-6, "inherits shot.rollDeg once without doubling");

  const beat1 = evaluateCameraBeats(shot, railCfg, 0.8, 0, bounds, null);
  assert.ok(Math.abs(beat1.roll - maxRad) < 1e-6, "beat.rollDeg overrides and clamps to +15 deg");
  assert.equal(beat1.fov, 44, "beat.fov overrides preset fov");
});

test("resolveCameraDofConfig calibrates new camera types and scales by dofStrength", () => {
  assert.equal(resolveCameraDofConfig("extreme-close-up").cInf, 14);
  assert.equal(resolveCameraDofConfig("ots-foreground-left").cInf, 11);
  assert.equal(resolveCameraDofConfig("ots-foreground-right").cInf, 11);
  assert.equal(resolveCameraDofConfig("dutch-left").cInf, 6);
  assert.equal(resolveCameraDofConfig("dutch-right").cInf, 6);
  assert.equal(resolveCameraDofConfig("low-angle-hero").cInf, 4);
  assert.equal(resolveCameraDofConfig("high-angle-dread").cInf, 4);

  assert.equal(resolveCameraDofConfig("extreme-close-up", { dofStrength: 1.2 }).cInf, 16.8);
  assert.equal(resolveCameraDofConfig("extreme-close-up", { dofStrength: 0 }).cInf, 0);
  assert.equal(resolveCameraDofConfig("extreme-close-up", { dofStrength: 5 }).cInf, 28);
  assert.equal(resolveCameraDofConfig("extreme-close-up", { dofStrength: -1 }).cInf, 0);
});

test("resolveGradeConfig maps lighting 'campfire-moon' to campfire_moon preset", () => {
  const grade = resolveGradeConfig({ lighting: "campfire-moon" });
  assert.equal(grade.presetKey, "campfire_moon");
  assert.equal(grade.midLift, -0.008);
  assert.deepEqual(grade.satZone, [0.92, 1.08, 1.02]);
  assert.deepEqual(grade.tintShadow, [0.84, 0.92, 1.12]);
  assert.deepEqual(grade.tintMid, [1.06, 0.98, 0.90]);
  assert.deepEqual(grade.tintHigh, [1.08, 0.99, 0.86]);
});
