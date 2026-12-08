import test from "node:test";
import assert from "node:assert/strict";
import { evaluateCameraBeats, computeActorCentroid } from "../styles/2din3dland/camera2d3d.js";
import { collectActiveFxCards } from "../styles/2din3dland/fxCards.js";
import {
  segmentIntersectsBox3,
  cullSightLineBlockers,
  buildCrowdSpecs,
} from "../styles/2din3dland/sightlineAndCrowd.js";
import { analyzeFrameStats } from "../core/qa/video-qa.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

test("evaluateCameraBeats blends smoothly across beats, supports hard cuts, and clamps indoor rooms", () => {
  const bounds = computeActorCentroid([
    { x: -1.0, y: 0, z: 0.5, halfW: 0.8, height: 2.45, halfD: 0.4 },
    { x: 1.0, y: 0, z: 0.5, halfW: 0.8, height: 2.45, halfD: 0.4 },
  ]);
  const railCfg = { basePos: [0, 1.8, 6.2], baseTarget: [0, 1.1, 0], fov: 54 };
  const shot = {
    camera: "wide-establish",
    cameraBeats: [
      { at: 0.0, camera: "wide-establish" },
      { at: 0.5, camera: "close-up", dur: 0.2 },
      { at: 0.85, camera: "jolt", cut: true },
    ],
  };
  const c0 = evaluateCameraBeats(shot, railCfg, 0.1, 0.3, bounds, null, { indoor: true });
  const cMid = evaluateCameraBeats(shot, railCfg, 0.6, 1.8, bounds, null, { indoor: true });
  const cCut = evaluateCameraBeats(shot, railCfg, 0.9, 2.7, bounds, null, { indoor: true });
  assert.ok(c0.position[2] <= bounds.centroid[2] + railCfg.basePos[2] + 1.15 + 1e-6);
  assert.ok(cMid.position[1] <= 2.85 + 1e-6);
  assert.ok(cMid.position[2] < c0.position[2]); // close-up pulls closer than wide-establish
  assert.ok(Number.isFinite(cCut.position[2]));
});

test("collectActiveFxCards auto-generates burst, stars, splash, notes, dust and resolves explicit fxCards", () => {
  const actorStates = new Map([
    ["a1", { x: -1, y: 0, z: 0.5, rotationY: 1.57, activeAction: "shove", actionProgress: 0.45, hitReact: { amount: 0 } }],
    ["a2", { x: 1, y: 0, z: 0.5, rotationY: -1.57, activeAction: "drop_spill", actionProgress: 0.55, pose: "running", isWalking: true }],
    ["a3", { x: 0, y: 0, z: 0.8, rotationY: 0, activeAction: "fall_down", actionProgress: 0.5, pose: "cheering" }],
  ]);
  const shot = {
    fxCards: [{ type: "notes", at: 0.2, dur: 0.5, target: "a1" }],
  };
  const cards = collectActiveFxCards(shot, { actorStates }, 0.45);
  const types = new Set(cards.map((c) => c.type));
  assert.equal(types.has("burst"), true);
  assert.equal(types.has("splash"), true);
  assert.equal(types.has("stars"), true);
  assert.equal(types.has("notes"), true);
  assert.equal(types.has("dust"), true);
  assert.ok(cards.some((c) => c.id.startsWith("explicit:0:notes") && c.x === -1));
});

test("cullSightLineBlockers hides blocker between camera and target, keeps background, and restores next frame", () => {
  assert.equal(segmentIntersectsBox3([0, 1, 8], [0, 1, 0], [-1, 0, 3], [1, 3, 5]), true);
  assert.equal(segmentIntersectsBox3([0, 1, 8], [0, 1, 0], [-1, 0, -6], [1, 3, -4]), false);

  const blocker = {
    isMesh: true,
    visible: true,
    name: "tree_block",
    userData: { sightLineCullable: true, _cullBox: { min: [-1, 0, 3], max: [1, 3, 5] } },
  };
  const bgHouse = {
    isMesh: true,
    visible: true,
    name: "bg_house",
    userData: { sightLineCullable: true, _cullBox: { min: [-1, 0, -8], max: [1, 4, -6] } },
  };
  const stageGroup = { name: "stage", children: [blocker, bgHouse] };
  const hiddenSet = new Set();

  const hidden1 = cullSightLineBlockers(stageGroup, [0, 1.5, 8], [0, 1.2, 0], hiddenSet);
  assert.equal(hidden1, 1);
  assert.equal(blocker.visible, false);
  assert.equal(bgHouse.visible, true);

  // Move camera to side where blocker no longer blocks sight line -> restored!
  const hidden2 = cullSightLineBlockers(stageGroup, [5, 1.5, 8], [0, 1.2, 0], hiddenSet);
  assert.equal(hidden2, 0);
  assert.equal(blocker.visible, true);
});

test("buildCrowdSpecs places extras outside active play zone", () => {
  const specs = buildCrowdSpecs("thai_market", "market", 3);
  assert.equal(specs.length, 4);
  for (const s of specs) {
    assert.ok(s.z <= -5.0, `crowd z=${s.z} should stay in background`);
    assert.ok(Math.abs(s.x) >= 3.2, `crowd |x|=${Math.abs(s.x)} should stay off center road`);
  }
});

test("analyzeFrameStats detects black, unplanned white, frozen >=12f, and pops while respecting planned cuts/flashes", () => {
  const lumas = new Array(30).fill(120);
  lumas[2] = 4; // black
  lumas[5] = 250; // planned flash
  lumas[6] = 250; // unplanned white
  const diffs = new Array(29).fill(3.5);
  for (let i = 10; i <= 22; i++) diffs[i] = 0.01; // 13 frozen diffs -> 14 frozen frames
  diffs[25] = 42.0; // planned cut
  diffs[27] = 45.0; // unplanned pop

  const res = analyzeFrameStats(lumas, diffs, {
    plannedFlashes: [5],
    plannedCuts: [26],
  });
  assert.equal(res.ok, false);
  assert.deepEqual(res.blackFrames, [2]);
  assert.deepEqual(res.unplannedWhiteFrames, [6]);
  assert.equal(res.frozenSpans.length, 1);
  assert.ok(res.frozenSpans[0].length >= 12);
  assert.equal(res.popFrames.includes(26), false);
  assert.equal(res.popFrames.includes(28), true);
});

test("validateStoryboard accepts cameraBeats, fxCards, transition flash/crossfade, foreground, and crowd", () => {
  const sb = {
    meta: { title: "Tier 1-3 Parity", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "ทดสอบระบบใหม่ครบชุดครับ",
        scene: "thai_market",
        transition: "flash",
        foreground: "bush",
        crowd: "market",
        cameraBeats: [
          { at: 0, camera: "wide-establish" },
          { at: 0.6, camera: "close-up", dur: 0.2 },
        ],
        fxCards: [{ type: "burst", at: 0.4, dur: 0.3, target: "mint" }],
        actors: [{ id: "mint", cast: "mint" }],
      },
    ],
  };
  const val = validateStoryboard(sb);
  assert.equal(val.ok, true, JSON.stringify(val.errors));
});
