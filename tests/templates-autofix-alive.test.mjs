import test from "node:test";
import assert from "node:assert/strict";
import { buildTemplateStoryboard, VALID_TEMPLATES } from "../core/templates.mjs";
import { validateStoryboard, sanitizeStoryboard, loadStyleManifest } from "../core/qa/validate.mjs";
import { evaluateShotInteractions } from "../styles/3d-diorama/interactions.js";

test("all 5 beat-blueprint templates validate cleanly across all 3 styles (15 combos)", () => {
  for (const style of ["2d-sketch", "2d-atmos", "3d-diorama"]) {
    const manifest = loadStyleManifest(style);
    for (const template of VALID_TEMPLATES) {
      const sb = buildTemplateStoryboard({ slug: `demo-${template}`, style, manifest, template });
      const res = validateStoryboard(sb);
      assert.equal(
        res.ok,
        true,
        `Template "${template}" failed validation in "${style}": ${res.errors.join("; ")}`
      );
      assert.ok(sb.shots.length >= 3, `Template "${template}" should contain >= 3 beats`);
    }
  }
});

test("sanitizeStoryboard (--fix) repairs typos, missing keys, and overlapping actor slots", () => {
  const broken = {
    meta: { title: "Messy Model Output" },
    style: "3d",
    mood: "tens",
    cast: {
      ton: { character: "char_ton", hair: { style: "spikyy" } },
      ploy: { character: "char_ploy" },
    },
    shots: [
      {
        t: "ทดสอบแก้คำผิด",
        scene: "cafe_shops",
        camera: "wide_establish",
        lighting: "warm_desks",
        effects: ["ember", "totally_fake_fx"],
        actors: [
          { cast: "ton", pose: "arms_crossd", expression: "smugg", hold: "coffe_cup", at: "center", actionStart: 0.8, actionEnd: 0.2 },
          { cast: "ploy", pose: "faceplam", expression: "scard", at: "center" },
        ],
      },
      {
        id: "s1",
        key: "b1",
        t: "ช็อตที่สอง",
        scene: "isaan_roads",
        camera: "static",
        actors: [{ cast: "ton", pose: "idle", at: "center" }],
      },
    ],
  };

  const { storyboard, fixes } = sanitizeStoryboard(broken);
  assert.ok(fixes.length >= 10, `Expected >=10 auto-fixes, got ${fixes.length}`);
  assert.equal(storyboard.style, "3d-diorama");
  assert.equal(storyboard.mood, "tense");
  assert.equal(storyboard.shots[0].scene, "cafe_shop");
  assert.equal(storyboard.shots[0].camera, "wide-establish");
  assert.equal(storyboard.shots[0].lighting, "warm_desk");
  assert.deepEqual(storyboard.shots[0].effects, ["embers"]);
  assert.equal(storyboard.shots[0].actors[0].pose, "arms_crossed");
  assert.equal(storyboard.shots[0].actors[0].expression, "smug");
  assert.equal(storyboard.shots[0].actors[0].hold, "coffee_cup");
  assert.equal(storyboard.shots[0].actors[0].at, "left");
  assert.equal(storyboard.shots[0].actors[1].at, "right");
  assert.notEqual(storyboard.shots[0].id, storyboard.shots[1].id);
  assert.notEqual(storyboard.shots[0].key, storyboard.shots[1].key);

  const check = validateStoryboard(storyboard);
  assert.equal(check.ok, true, `Expected sanitized storyboard to validate cleanly, got: ${check.errors.join("; ")}`);
});

test("3D auto look-at glances toward peer actors when lookAt is unset and respects lookAt: camera", () => {
  const props = new Map();
  const actors = new Map([
    ["leftActor", { x: -0.9, y: 0, z: 0.4, rotationY: 0, scale: 1, height: 1, actor: { id: "leftActor", cast: "ton", pose: "idle" } }],
    ["rightActor", { x: 0.9, y: 0, z: 0.4, rotationY: 0, scale: 1, height: 1, actor: { id: "rightActor", cast: "ploy", pose: "idle" } }],
  ]);
  const solved = evaluateShotInteractions({ id: "s1" }, props, actors, 0.5);
  assert.ok(solved.actorStates.get("leftActor").lookAtYaw > 0.1, "Left actor should glance right toward peer");
  assert.ok(solved.actorStates.get("rightActor").lookAtYaw < -0.1, "Right actor should glance left toward peer");

  const camLocked = new Map([
    ["leftActor", { x: -0.9, y: 0, z: 0.4, rotationY: 0, scale: 1, height: 1, actor: { id: "leftActor", cast: "ton", pose: "idle", lookAt: "camera" } }],
    ["rightActor", { x: 0.9, y: 0, z: 0.4, rotationY: 0, scale: 1, height: 1, actor: { id: "rightActor", cast: "ploy", pose: "idle" } }],
  ]);
  const solvedLocked = evaluateShotInteractions({ id: "s2" }, props, camLocked, 0.5);
  assert.equal(solvedLocked.actorStates.get("leftActor").lookAtYaw, 0, 'lookAt: "camera" must opt out of auto look-at');
});
