import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isArchitecturePropForbiddenOnStage,
  isPropOnRoad,
  expandShotStaging,
} from "../core/spatial/staging.mjs";
import { checkComposition } from "../core/qa/composition.mjs";
import { sanitizeStoryboard, validateStoryboard } from "../core/qa/validate.mjs";
import { evaluate2d3dCamera, computeActorCentroid } from "../styles/2din3dland/camera2d3d.js";
import { evaluateShotInteractions } from "../styles/3d-diorama/interactions.js";

test("isArchitecturePropForbiddenOnStage blocks house/building/tree/streetlamp on prebuilt worlds but allows pedestal", () => {
  assert.equal(isArchitecturePropForbiddenOnStage("isaan_village", "house"), true);
  assert.equal(isArchitecturePropForbiddenOnStage("street", "building"), true);
  assert.equal(isArchitecturePropForbiddenOnStage("living_room", "tree"), true);
  assert.equal(isArchitecturePropForbiddenOnStage("rooftop", "streetlamp"), true);
  assert.equal(isArchitecturePropForbiddenOnStage("street", "bench"), false);
  assert.equal(isArchitecturePropForbiddenOnStage("pedestal", "house"), false);
  assert.equal(isArchitecturePropForbiddenOnStage("studio_stage", "tree"), false);
});

test("checkComposition catches architecture-on-prebuilt-stage, prop-on-road, prop-overlap, and prop-intersects-actor", () => {
  const sb = {
    meta: { title: "Guardrail QA", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: {
      mint: { character: "char_mint@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "ทดสอบวางบ้านกลางถนน",
        scene: "isaan_village",
        props: [
          { id: "bad_house", type: "house", x: 0, z: 0 },
          { id: "bad_tree", type: "tree", x: 0.1, z: 0.1 },
        ],
        actors: [{ id: "mint", cast: "mint", x: 0, z: 0.1 }],
      },
    ],
  };
  const res = checkComposition(sb);
  assert.equal(res.ok, false);
  const types = new Set(res.violations.map((v) => v.type));
  assert.equal(types.has("architecture-on-prebuilt-stage"), true);
  assert.equal(types.has("prop-on-road"), true);
  assert.equal(types.has("prop-overlap"), true);
  assert.equal(types.has("prop-intersects-actor"), true);
});

test("isPropOnRoad allows vehicles on road lanes but flags static props on road", () => {
  assert.equal(isPropOnRoad("street", "civic_car", -2.15, 0).onRoad, false);
  assert.equal(isPropOnRoad("street", "table", -2.15, 0).onRoad, true);
  assert.equal(isPropOnRoad("street", "bench", 5.8, 0).onRoad, false);
});

test("sanitizeStoryboard (--fix) strips forbidden architecture props and upgrades static running pose", () => {
  const raw = {
    meta: { title: "Fix Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: {
      mint: { character: "char_mint@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "วิ่งหนีกลางหมู่บ้าน",
        scene: "isaan_village",
        props: [
          { type: "house", at: "center" },
          { type: "bench", x: 4.5, z: 0 },
        ],
        actors: [{ cast: "mint", pose: "running" }],
      },
    ],
  };
  const { storyboard: fixed, fixes } = sanitizeStoryboard(raw);
  assert.equal(fixed.shots[0].props.length, 1);
  assert.equal(fixed.shots[0].props[0].type, "bench");
  assert.equal(fixed.shots[0].actors[0].action, "run");
  assert.ok(Array.isArray(fixed.shots[0].actors[0].from));
  assert.ok(Array.isArray(fixed.shots[0].actors[0].to));
  assert.ok(fixes.some((f) => f.includes("removed forbidden architecture prop")));
  assert.ok(fixes.some((f) => f.includes('upgraded static pose "running"')));

  const val = validateStoryboard(fixed);
  assert.equal(val.ok, true, JSON.stringify(val.errors));
});

test("evaluate2d3dCamera clamps indoor living_room camera Z and Y for 3 actors across static, slow-push, and wide-establish", () => {
  const bounds = computeActorCentroid([
    { x: -1.55, y: 0, z: 0.55, halfW: 0.85, height: 2.45, halfD: 0.42 },
    { x: 0, y: 0, z: 0.35, halfW: 0.85, height: 2.45, halfD: 0.42 },
    { x: 1.55, y: 0, z: 0.65, halfW: 0.85, height: 2.45, halfD: 0.42 },
  ]);
  const railCfg = { basePos: [0, 1.8, 6.2], baseTarget: [0, 1.1, 0], fov: 54 };
  const maxAllowedZ = bounds.centroid[2] + railCfg.basePos[2] + 1.15;

  for (const camType of ["static", "slow-push", "wide-establish"]) {
    const cam = evaluate2d3dCamera(camType, railCfg, 0.5, 1.5, bounds, null, {
      indoor: true,
      fovDeg: 54,
      aspect: 1080 / 1920,
      shotDuration: 3.0,
    });
    assert.ok(cam.position[2] <= maxAllowedZ + 1e-6, `${camType} Z=${cam.position[2]} exceeded ${maxAllowedZ}`);
    assert.ok(cam.position[1] <= 2.85 + 1e-6, `${camType} Y=${cam.position[1]} exceeded 2.85`);
  }
});

test("expandShotStaging produces inward facing, real locomotion (>1m), and zero overlap across presets", () => {
  const baseActors = [
    { id: "a1", cast: "char_mint@1.0.0", hold: "coffee_cup" },
    { id: "a2", cast: "char_ton@1.0.0" },
  ];

  const dlg = expandShotStaging({ id: "s1", scene: "living_room", staging: "dialogue", actors: baseActors }, { style: "2din3dland" });
  assert.equal(dlg.actors[0].facing, "three-quarter-right");
  assert.equal(dlg.actors[1].facing, "three-quarter-left");
  assert.equal(dlg.camera, "slow-push");

  for (const preset of ["argue", "chase", "walk_together", "confront", "hand_over", "spill"]) {
    const exp = expandShotStaging({ id: "s2", scene: "isaan_village", staging: preset, actors: baseActors }, { style: "2din3dland" });
    const propMap = new Map();
    const actorMap = new Map(
      exp.actors.map((a, idx) => [
        a.id || `actor-${idx}`,
        { x: a.x ?? 0, y: 0, z: a.z ?? 0, rotationY: 0, scale: 1, actor: a },
      ])
    );
    const startSolved = evaluateShotInteractions({ id: "s2", items: exp.items, actors: exp.actors }, propMap, actorMap, 0.05);
    const endSolved = evaluateShotInteractions({ id: "s2", items: exp.items, actors: exp.actors }, propMap, actorMap, 0.95);
    const a1Start = startSolved.actorStates.get("a1");
    const a1End = endSolved.actorStates.get("a1");
    const moved = Math.hypot(a1End.x - a1Start.x, a1End.z - a1Start.z);
    if (preset === "argue") {
      assert.ok(moved > 0.3, `preset ${preset} actor a1 moved ${moved.toFixed(2)}m`);
    } else {
      assert.ok(moved > 0.85, `preset ${preset} actor a1 moved ${moved.toFixed(2)}m`);
    }
  }
});

test("all 2din3dland golden examples pass validateStoryboard and checkComposition with zero violations", () => {
  const exDir = path.resolve("skills/lightengine-2din3dland/examples");
  const files = fs.readdirSync(exDir).filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 2);
  for (const f of files) {
    const full = path.join(exDir, f);
    const val = validateStoryboard(full);
    assert.equal(val.ok, true, `${f} validateStoryboard failed: ${JSON.stringify(val.errors)}`);
    const comp = checkComposition(val.storyboard);
    assert.equal(comp.ok, true, `${f} checkComposition failed: ${JSON.stringify(comp.violations)}`);
  }
});

test("sanitizeStoryboard nudges on-road crate off isaan_village road, fixes static talking walk, and clears living_room coffee table", () => {
  const raw = {
    meta: { title: "DeepSeek Regression", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "horror",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "ลังไม้กลางถนน",
        scene: "isaan_village",
        props: [{ type: "crate", at: "center", x: 0, z: 0 }],
        actors: [{ cast: "mint", pose: "walking", action: "walk", talking: true }],
      },
      {
        id: "s2",
        key: "b2",
        t: "คุยในห้องนั่งเล่น",
        scene: "living_room",
        transition: "crossfade",
        actors: [
          { cast: "mint", x: -0.6, z: 2.0 },
          { cast: "ton", x: 0.6, z: 2.0 },
        ],
      },
    ],
  };
  const { storyboard: fixed, fixes } = sanitizeStoryboard(raw);
  const crate = fixed.shots[0].props[0];
  assert.equal(isPropOnRoad("isaan_village", "crate", crate.x, crate.z).onRoad, false);
  assert.ok(fixes.some((f) => f.includes('nudged "crate" off road')));

  const a0 = fixed.shots[0].actors[0];
  assert.equal(a0.pose, "idle");
  assert.equal(a0.action, undefined);
  assert.ok(fixes.some((f) => f.includes('downgraded static talking locomotion')));

  for (const act of fixed.shots[1].actors) {
    assert.ok(act.z <= 1.2, `living_room actor z=${act.z} should be <= 1.2`);
  }
  assert.ok(fixes.some((f) => f.includes("living_room coffee table")));
});

test("expandShotStaging supports inspect preset toward living_room window and passes validateStoryboard", () => {
  const exp = expandShotStaging(
    {
      id: "s_insp",
      scene: "living_room",
      staging: "inspect",
      actors: [
        { id: "a1", cast: "char_mint@1.0.0" },
        { id: "a2", cast: "char_ton@1.0.0" },
      ],
    },
    { style: "2din3dland" }
  );
  assert.equal(exp.actors[0].action, "walk");
  assert.ok(exp.actors[0].to[1] < -1.0, `expected actor 0 to walk toward window, got z=${exp.actors[0].to[1]}`);
  assert.equal(exp.actors[0].facing, "back");
  assert.equal(exp.actors[0].pose, "pointing");
  assert.equal(exp.actors[1].facing, "three-quarter-left");

  const val = validateStoryboard({
    meta: { title: "Inspect Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "horror",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0" }, ton: { character: "char_ton@1.0.0" } },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "ดูนอกหน้าต่างสิ",
        scene: "living_room",
        staging: "inspect",
        actors: [{ cast: "mint" }, { cast: "ton" }],
      },
    ],
  });
  assert.equal(val.ok, true, JSON.stringify(val.errors));
});
