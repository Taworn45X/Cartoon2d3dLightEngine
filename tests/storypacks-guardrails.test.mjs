import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateStoryboard, sanitizeStoryboard } from "../core/qa/validate.mjs";
import { drawScene2D } from "../styles/shared-2d/scenes2d.js";
import { drawStoryPackScene2D } from "../styles/shared-2d/scenes2d-storypacks.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

const STORYPACK_SCENES = [
  "checkpoint_gate",
  "hotel_lobby",
  "night_bus_stop",
  "security_room",
  "food_factory",
  "science_lab",
  "supermarket_aisle",
  "street_food_cart",
  "microscope_view",
];

function createMockCtx() {
  let saves = 0;
  let restores = 0;
  let draws = 0;
  const grad = { addColorStop() {} };
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    font: "",
    textAlign: "left",
    save() { saves++; },
    restore() { restores++; },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    roundRect() {},
    translate() {},
    rotate() {},
    fillRect() { draws++; },
    strokeRect() { draws++; },
    fill() { draws++; },
    stroke() { draws++; },
    fillText() { draws++; },
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
    getStats: () => ({ saves, restores, draws }),
  };
  return ctx;
}

test("StoryPacks: all 9 new scenes validate across 3d-diorama, 2d-sketch, 2d-atmos, and 2din3dland", () => {
  const styles = ["3d-diorama", "2d-sketch", "2d-atmos", "2din3dland"];
  for (const style of styles) {
    const sb = {
      meta: { title: `StoryPacks ${style}`, fps: 30, width: 1080, height: 1920 },
      style,
      mood: style === "2d-atmos" ? "dread" : "calm",
      voice: { provider: "makham", id: "paradee" },
      cast: { mint: { character: "char_mint@1.0.0" } },
      shots: STORYPACK_SCENES.map((scene, idx) => ({
        id: `s${idx + 1}`,
        key: `k${idx + 1}`,
        t: `ทดสอบฉาก ${scene}`,
        scene,
        actors: [{ id: "mint", cast: "mint", at: "center" }],
      })),
    };
    const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
    assert.equal(res.ok, true, `${style} failed: ${res.errors.join("; ")}`);
  }
});

test("StoryPacks Guardrail: built-in door scenes reject floating doorframe/window_frame and --fix strips them", () => {
  for (const style of ["3d-diorama", "2d-sketch"]) {
    const sb = {
      meta: { title: "Floating Door Guardrail", fps: 30, width: 1080, height: 1920 },
      style,
      mood: "tense",
      voice: { provider: "edge", id: "th-TH-NiwatNeural" },
      cast: { mint: { character: "char_mint@1.0.0" } },
      shots: [
        {
          id: "s1",
          key: "k1",
          t: "ห้ามเปิดประตูนี้",
          scene: "hotel_lobby",
          actors: [{ id: "mint", cast: "mint", at: "center" }],
          props: [
            { id: "bad_door", type: "doorframe", at: "left", layer: "background" },
            { id: "bad_win", type: "window_frame", at: "right", layer: "background" },
            { id: "ok_desk", type: "desk", at: "right", layer: "midground" },
          ],
        },
      ],
    };

    const bad = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
    assert.equal(bad.ok, false, `${style} should fail on floating doorframe/window_frame`);
    assert.ok(bad.errors.some((e) => e.includes('floating "doorframe" is forbidden on "hotel_lobby"')));
    assert.ok(bad.errors.some((e) => e.includes('floating "window_frame" is forbidden on "hotel_lobby"')));

    const sanitized = sanitizeStoryboard(sb, { engineRoot: ENGINE_ROOT });
    assert.equal(sanitized.storyboard.shots[0].props.length, 1);
    assert.equal(sanitized.storyboard.shots[0].props[0].id, "ok_desk");
    assert.ok(sanitized.fixes.some((f) => f.includes('removed duplicate "doorframe"')));

    const fixed = validateStoryboard(sanitized.storyboard, { engineRoot: ENGINE_ROOT });
    assert.equal(fixed.ok, true, `Sanitized ${style} failed: ${fixed.errors.join("; ")}`);
  }
});

test("StoryPacks 2D: drawStoryPackScene2D & drawScene2D render all 9 scenes x 2 modes cleanly", () => {
  for (const mode of ["2d-sketch", "2d-atmos"]) {
    const mood = mode === "2d-atmos" ? "dread" : "warm";
    for (const scene of STORYPACK_SCENES) {
      const ctx = createMockCtx();
      const handled = drawStoryPackScene2D(ctx, scene, { styleMode: mode, mood, t: 0.5, seed: 7, doorOpen: 0.3 });
      assert.equal(handled, true, `Expected drawStoryPackScene2D to handle ${scene}`);
      const st = ctx.getStats();
      assert.ok(st.draws > 5, `Expected draws > 5 for ${scene} (${mode}), got ${st.draws}`);
      assert.equal(st.saves, st.restores, `Unbalanced save/restore for ${scene} (${mode})`);

      const ctx2 = createMockCtx();
      drawScene2D(ctx2, scene, { styleMode: mode, mood, t: 1.0, seed: 12 });
      const st2 = ctx2.getStats();
      assert.ok(st2.draws > 5, `Expected drawScene2D draws > 5 for ${scene}`);
      assert.equal(st2.saves, st2.restores, `Unbalanced drawScene2D save/restore for ${scene}`);
    }
  }
  assert.equal(drawStoryPackScene2D(createMockCtx(), "non_existent_scene"), false);
});

test("StoryPacks World Continuity: warns on cross-world jump without transition and allows same-family transitions", () => {
  const base = {
    meta: { title: "World Continuity Check", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "tense",
    voice: { provider: "makham", id: "paradee" },
    cast: { mint: { character: "char_mint@1.0.0" } },
  };

  const badJump = validateStoryboard({
    ...base,
    shots: [
      { id: "s1", key: "k1", t: "กลางทุ่งนา", scene: "isaan_rice_field", actors: [{ id: "mint", cast: "mint", at: "center" }] },
      { id: "s2", key: "k2", t: "วาร์ปเข้าแล็บ", scene: "science_lab", actors: [{ id: "mint", cast: "mint", at: "center" }] },
    ],
  }, { engineRoot: ENGINE_ROOT });
  assert.ok(badJump.warnings.some((w) => w.includes("incompatible location worlds")), `Expected world warning, got: ${badJump.warnings.join("; ")}`);

  const okFlow = validateStoryboard({
    ...base,
    shots: [
      { id: "s1", key: "k1", t: "สายพานโรงงาน", scene: "food_factory", actors: [{ id: "mint", cast: "mint", at: "center" }] },
      { id: "s2", key: "k2", t: "ตรวจในห้องแล็บ", scene: "science_lab", actors: [{ id: "mint", cast: "mint", at: "center" }] },
    ],
  }, { engineRoot: ENGINE_ROOT });
  assert.equal(okFlow.warnings.some((w) => w.includes("incompatible location worlds")), false);
});
