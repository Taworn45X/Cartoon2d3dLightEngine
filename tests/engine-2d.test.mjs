import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateStoryboard } from "../core/qa/validate.mjs";
import sketchEngine from "../styles/2d-sketch/engine.js";
import atmosEngine from "../styles/2d-atmos/engine.js";

const ENGINE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("2d-sketch and 2d-atmos export full Host Contract", () => {
  for (const eng of [sketchEngine, atmosEngine]) {
    assert.equal(typeof eng.init, "function");
    assert.equal(typeof eng.seek, "function");
    assert.equal(typeof eng.getSubjectBounds, "function");
    assert.equal(typeof eng.getActiveState, "function");
  }
});

test("2d-sketch validates catalog cast, actors, effects, and shared scenes without 3D-only warnings", () => {
  const sb = {
    meta: { title: "2D Sketch Catalog Test", width: 1080, height: 1920, fps: 30 },
    style: "2d-sketch",
    mood: "warm",
    seed: 7,
    voice: { provider: "edge", id: "th-TH-PremwadeeNeural", rate: "+0%" },
    cast: {
      mint: { character: "char_mint@1.0.0", outfit: "outfit_barista@1.0.0" },
      ton: { character: "char_ton@1.0.0", outfit: "outfit_detective_coat@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "กาแฟร้อนพร้อมเสิร์ฟ",
        scene: "cafe_shop",
        camera: "slow-push",
        effects: ["warm-dust"],
        chips: [{ text: "กาแฟวันละ [65 บาท]" }],
        counter: { from: 0, to: 23725, prefix: "฿" },
        actors: [
          { cast: "mint", pose: "waving", hold: "coffee_cup", at: "left" },
          { cast: "ton", pose: "thinking", hold: "magnifier", at: "right" },
        ],
        props: [{ type: "counter", at: "center", layer: "midground" }],
      },
    ],
  };
  const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, true, `Expected valid 2d-sketch storyboard, got errors: ${res.errors.join("; ")}`);
  const only3dWarnings = res.warnings.filter((w) => w.includes("only rendered by style"));
  assert.equal(only3dWarnings.length, 0, `Unexpected 3D-only warnings: ${only3dWarnings.join("; ")}`);
});

test("2d-atmos validates horror scenes, lighting, effects, and actors without 3D-only warnings", () => {
  const sb = {
    meta: { title: "2D Atmos Horror Test", width: 1080, height: 1920, fps: 30 },
    style: "2d-atmos",
    mood: "horror",
    lighting: "flicker",
    seed: 13,
    voice: { provider: "edge", id: "th-TH-NiwatNeural", rate: "+0%" },
    cast: {
      ton: { character: "char_ton@1.0.0", outfit: "outfit_detective_coat@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "เสียงฝีเท้าในทางเดินมืด",
        scene: "haunted_corridor",
        camera: "jolt",
        lighting: "emergency-red",
        effects: ["fog-heavy", "ghost-orbs"],
        actors: [
          { cast: "ton", pose: "scared", hold: "flashlight", action: "open_door", target: "door_main", at: "center" },
        ],
        props: [{ id: "door_main", type: "interactive_door", at: "right", layer: "background" }],
      },
    ],
  };
  const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, true, `Expected valid 2d-atmos storyboard, got errors: ${res.errors.join("; ")}`);
  const only3dWarnings = res.warnings.filter((w) => w.includes("only rendered by style"));
  assert.equal(only3dWarnings.length, 0, `Unexpected 3D-only warnings: ${only3dWarnings.join("; ")}`);
});
