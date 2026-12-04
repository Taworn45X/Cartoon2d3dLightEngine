import test from "node:test";
import assert from "node:assert/strict";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { buildSafeAreaSampleTimes, evaluateFrameSafeArea } from "../core/qa/safe-area.mjs";

test("a paragraph of narration warns the editor while preserving storyboard compatibility", () => {
  const shot = { id: "opening", key: "intro", scene: "living_room", t: "มินท์ยื่นกล่องให้ต้น" };
  const storyboard = {
    meta: { title: "Gift", width: 1080, height: 1920, fps: 30 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    shots: [shot],
  };
  assert.deepEqual(validateStoryboard(storyboard).warnings, []);

  shot.say = "มินท์คิดอยู่นานว่าจะให้ของขวัญอะไรเพื่อนดี ".repeat(4);
  const result = validateStoryboard(storyboard);
  assert.equal(result.ok, true);
  assert.match(result.warnings.join("\n"), /opening.*narration.*split/i);
});

test("safe-area QA flags caption content clipped by its own lane inside the frame", () => {
  const rect = { id: "cap-1", x: 100, y: 1220, w: 800, h: 260 };
  assert.deepEqual(evaluateFrameSafeArea({ textRects: [rect] }), []);
  const textRects = [{ ...rect, overflow: true }];
  const violations = evaluateFrameSafeArea({ textRects, t: 2 });
  assert.equal(violations.length, 1);
  assert.equal(violations[0].type, "text-clipped");
  assert.equal(violations[0].id, "cap-1");
});

test("safe-area QA samples both early and late cues of a single narration chunk", () => {
  const words = ["Mint", "finds", "a", "gift", "for", "Ton"].map((w, i) => ({ w, s: i, e: i + 1 }));
  const storyboard = {
    voice: { id: "en-US-GuyNeural" },
    shots: [{ id: "s1", key: "gift", t: "Mint finds a gift for Ton" }],
  };
  const timing = { duration: 6, chunks: [{ key: "gift", start: 0, end: 6, words }] };
  const samples = buildSafeAreaSampleTimes(storyboard, timing);
  assert.ok(samples.some((time) => 0 < time && time < 3));
  assert.ok(samples.some((time) => 3 < time && time < 6));
});
