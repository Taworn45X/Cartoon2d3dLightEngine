import test from "node:test";
import assert from "node:assert/strict";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { MOOD_PRESETS, getMoodPostGrade } from "../styles/3d-diorama/stages.js";

function makeMinimalStoryboard(style, overrides = {}) {
  return {
    meta: { title: "Mood Expression Test", fps: 30, width: 1080, height: 1920 },
    style,
    mood: style === "3d-diorama" ? "tense" : "dread",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: {
      hero: { character: "char_ton" },
    },
    shots: [
      {
        id: "s1",
        key: "s1",
        scene: "cafe_shop",
        t: "ทดสอบสีหน้าและอารมณ์",
        say: "ทดสอบสีหน้าและอารมณ์",
        effects: ["embers", "speed-lines", "spotlight", "vignette-pulse"],
        actors: [
          {
            cast: "hero",
            pose: "arms_crossed",
            expression: "smug",
            at: "center",
          },
        ],
        ...overrides.shot,
      },
    ],
    ...overrides.root,
  };
}

for (const style of ["3d-diorama", "2d-sketch", "2d-atmos"]) {
  test(`${style}: validator accepts expression, new poses, moods, and multi-effects`, () => {
    const sb = makeMinimalStoryboard(style);
    const res = validateStoryboard(sb);
    assert.equal(res.ok, true, `Expected valid for ${style}, got errors: ${res.errors.join("; ")}`);
  });

  test(`${style}: validator rejects invalid actor.expression with closestMatch hint`, () => {
    const sb = makeMinimalStoryboard(style, {
      shot: {
        actors: [{ cast: "hero", pose: "facepalm", expression: "smugg", at: "center" }],
      },
    });
    const res = validateStoryboard(sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes(".expression:") && e.includes("smug")));
  });
}

test("3d-diorama MOOD_PRESETS and getMoodPostGrade cover all moods with luma-safe bounds", () => {
  for (const mood of ["dread", "hollow", "calm", "playful", "warm", "clinical", "tense", "horror", "urgent"]) {
    assert.ok(MOOD_PRESETS[mood], `Missing MOOD_PRESETS.${mood}`);
    const grade = getMoodPostGrade(mood, "studio-key", ["vignette-pulse", "spotlight"]);
    assert.equal(typeof grade.exposure, "number");
    assert.ok(grade.exposure >= 0.90 && grade.exposure <= 1.16, `Unsafe exposure ${grade.exposure} for ${mood}`);
    assert.ok(grade.vignetteStrength >= 0.08 && grade.vignetteStrength <= 0.68, `Unsafe vignette ${grade.vignetteStrength} for ${mood}`);
    assert.ok(typeof grade.gradeTint === "string" && grade.gradeTint.startsWith("rgba("));
  }
});
