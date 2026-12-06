import test from "node:test";
import assert from "node:assert/strict";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { getForegroundEdge } from "../styles/camera-effects.js";
import { MOOD_PRESETS, evaluateCameraRail, getMoodPostGrade } from "../styles/3d-diorama/stages.js";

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

  test(`${style}: validator accepts new poses, handItems, and actions (with and without target)`, () => {
    const newPoses = ["zombie_walk", "sneak"];
    const newHandItems = ["thai_sword", "wooden_staff"];
    const newActions = ["drop_spill", "throw_at", "sword_clash", "cast_spell", "zombie_walk", "sneak"];

    for (const pose of newPoses) {
      const sb = makeMinimalStoryboard(style, {
        shot: {
          actors: [{ cast: "hero", pose, action: pose, at: "center" }],
        },
      });
      const res = validateStoryboard(sb);
      assert.equal(res.ok, true, `Expected valid pose "${pose}" for ${style}, got: ${res.errors.join("; ")}`);
    }

    for (const hold of newHandItems) {
      const sb = makeMinimalStoryboard(style, {
        shot: {
          actors: [{ cast: "hero", pose: "idle", hold, at: "center" }],
        },
      });
      const res = validateStoryboard(sb);
      assert.equal(res.ok, true, `Expected valid handItem "${hold}" for ${style}, got: ${res.errors.join("; ")}`);
    }

    for (const action of newActions) {
      const sbWithoutTarget = makeMinimalStoryboard(style, {
        shot: {
          actors: [{ cast: "hero", pose: "idle", action, at: "center" }],
        },
      });
      const resNoTarget = validateStoryboard(sbWithoutTarget);
      assert.equal(resNoTarget.ok, true, `Expected valid action "${action}" without target for ${style}, got: ${resNoTarget.errors.join("; ")}`);

      const sbWithTarget = makeMinimalStoryboard(style, {
        root: {
          cast: {
            hero: { character: "char_ton" },
            rival: { character: "char_ton" },
          },
        },
        shot: {
          actors: [
            {
              cast: "hero",
              pose: "idle",
              hold: "thai_sword",
              at: "left",
              sequence: [{ action, target: "rival", start: 0, end: 1 }],
            },
            { cast: "rival", pose: "idle", at: "right" },
          ],
        },
      });
      const resTarget = validateStoryboard(sbWithTarget);
      assert.equal(resTarget.ok, true, `Expected valid action "${action}" with actor target for ${style}, got: ${resTarget.errors.join("; ")}`);
    }
  });

  test(`${style}: validator accepts isaan_village, provincial_town, and new action/pose vocabulary`, () => {
    const newScenes = ["isaan_village", "provincial_town"];
    const newPoses = ["carry_backpack", "lift_heavy", "hold_hands", "dragged", "pushed", "hit_launch"];
    const newActions = [
      "splash_throw",
      "staff_strike",
      "carry_backpack",
      "lift_heavy",
      "hold_hands",
      "drag_actor",
      "dragged",
      "shove",
      "pushed",
      "hit_launch",
    ];
    const targetActions = new Set([
      "splash_throw",
      "staff_strike",
      "hold_hands",
      "drag_actor",
      "dragged",
      "shove",
      "pushed",
      "hit_launch",
    ]);

    for (const scene of newScenes) {
      const sb = makeMinimalStoryboard(style, { shot: { scene } });
      const res = validateStoryboard(sb);
      assert.equal(res.ok, true, `Expected valid scene "${scene}" for ${style}, got: ${res.errors.join("; ")}`);
    }

    for (const pose of newPoses) {
      const sb = makeMinimalStoryboard(style, {
        shot: {
          actors: [{ cast: "hero", pose, at: "center" }],
        },
      });
      const res = validateStoryboard(sb);
      assert.equal(res.ok, true, `Expected valid pose "${pose}" for ${style}, got: ${res.errors.join("; ")}`);
    }

    for (const action of newActions) {
      const sbWithoutTarget = makeMinimalStoryboard(style, {
        shot: {
          actors: [{ cast: "hero", pose: "idle", action, at: "center" }],
        },
      });
      const resNoTarget = validateStoryboard(sbWithoutTarget);
      assert.equal(resNoTarget.ok, true, `Expected valid action "${action}" without target for ${style}, got: ${resNoTarget.errors.join("; ")}`);

      if (targetActions.has(action)) {
        const sbWithTarget = makeMinimalStoryboard(style, {
          root: {
            cast: {
              hero: { character: "char_ton" },
              rival: { character: "char_ton" },
            },
          },
          shot: {
            actors: [
              {
                cast: "hero",
                pose: "walking",
                at: "left",
                sequence: [{ action, target: "rival", start: 0, end: 1 }],
              },
              { cast: "rival", pose: "idle", at: "right" },
            ],
          },
        });
        const resTarget = validateStoryboard(sbWithTarget);
        assert.equal(resTarget.ok, true, `Expected valid action "${action}" with target for ${style}, got: ${resTarget.errors.join("; ")}`);
      }
    }

    for (const locomotionAction of ["drag_actor", "dragged", "hold_hands"]) {
      const sbLocomotion = makeMinimalStoryboard(style, {
        shot: {
          actors: [{ cast: "hero", pose: "walking", action: locomotionAction, at: "center" }],
        },
      });
      const resLocomotion = validateStoryboard(sbLocomotion);
      assert.equal(resLocomotion.ok, true, `Expected valid locomotion "${locomotionAction}" for ${style}, got: ${resLocomotion.errors.join("; ")}`);
      assert.equal(
        resLocomotion.warnings.some((w) => w.includes("without locomotion action")),
        false,
        `Unexpected locomotion warning for "${locomotionAction}" in ${style}`,
      );
    }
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

test("storytelling rails add repeatable micro shake while static stays locked", () => {
  const rail = { basePos: [0, 1.55, 7], baseTarget: [0, 1, 0] };
  for (const name of ["slow-push", "close-up", "close-left", "close-right", "over-shoulder-left", "over-shoulder-right"]) {
    const first = evaluateCameraRail(name, rail, 0.4, 0);
    const second = evaluateCameraRail(name, rail, 0.4, 0.6);
    const delta = Math.hypot(...first.position.map((value, i) => value - second.position[i]));
    assert.ok(delta > 0 && delta < 0.01, name);
    assert.deepEqual(first.target, second.target);
    assert.deepEqual(second, evaluateCameraRail(name, rail, 0.4, 0.6));
  }
  assert.deepEqual(evaluateCameraRail("static", rail, 0.2, 0), evaluateCameraRail("static", rail, 0.7, 1.2));
});

test("close-up foreground edge clears the caption lane and fades near actors", () => {
  const center = { x: 350, y: 720, w: 270, h: 470 };
  const edge = getForegroundEdge("left", [center], 1080, 1920);
  assert.equal(edge.x, 0);
  assert.ok(edge.y + edge.h < 1210);
  assert.equal(edge.opacity, 1);

  const near = getForegroundEdge("left", [{ ...center, x: 178 }], 1080, 1920);
  assert.ok(near.opacity > 0 && near.opacity < 1);
  assert.equal(getForegroundEdge("left", [{ ...center, x: 120 }], 1080, 1920), null);
  const right = getForegroundEdge("right", [center], 1080, 1920);
  assert.equal(right.x + right.w, 1080);
});
