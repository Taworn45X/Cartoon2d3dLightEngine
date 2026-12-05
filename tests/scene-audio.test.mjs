import test from "node:test";
import assert from "node:assert/strict";
import { resolveAmbienceSpans } from "../core/audio/ambience.mjs";
import { resolveSfxCues } from "../core/audio/sfx.mjs";
import { buildShotWindows } from "../core/render/shot-timeline.mjs";
import { RUN_STEP_SECONDS } from "../styles/shared-motion.js";

test("scene ambience follows picture cuts and sustains across adjacent shots in the same room", () => {
  const storyboard = { shots: ["alley", "convenience_store", "convenience_store", "park", "office"]
    .map((scene, key) => ({ key, scene })) };
  const timing = { duration: 13, chunks: storyboard.shots.map(({ key }) => ({
    key, start: key * 2 + 0.5, end: (key + 1) * 2,
  })) };
  const spans = resolveAmbienceSpans(buildShotWindows(storyboard, timing));
  assert.deepEqual(spans.map(({ start, end }) => [start, end]), [[0, 2], [2, 6], [8, 13]]);
  assert.equal(new Set(spans.map(({ profile }) => profile)).size, 3);
});

test("footsteps follow shared foot contacts and stop at the end of each style's run window", () => {
  const shots = [{
    key: "run",
    actors: [{ action: "run", at: "right", from: [0, 0], to: [1, 0] }],
  }];
  const timing = { duration: 3, chunks: [{ key: "run", start: 0.5, end: 2.5 }] };
  for (const [style, stop] of [["2d-atmos", 3 * 0.65], ["3d-diorama", 3 * 0.98]]) {
    const cues = resolveSfxCues({ style, shots }, timing).filter(({ name }) => name === "footstep");
    assert.equal(cues.length, Math.floor(stop / RUN_STEP_SECONDS));
    for (const [i, cue] of cues.entries()) {
      assert.equal(cue.t, Number(((i + 1) * RUN_STEP_SECONDS).toFixed(3)));
      assert.equal(cue.pan, 0.25);
    }
  }
});

test("3D sequences only emit footsteps in authored running intervals", () => {
  const storyboard = { style: "3d-diorama", shots: [{
    key: "approach",
    actors: [{ sequence: [
      { action: "idle", start: 0, end: 0.3 },
      { action: "approach_run", start: 0.3, end: 0.7 },
      { action: "idle", start: 0.7, end: 1 },
    ] }],
  }] };
  const timing = { duration: 3, chunks: [{ key: "approach", start: 0.5, end: 2.5 }] };
  const cues = resolveSfxCues(storyboard, timing).filter(({ name }) => name === "footstep");
  assert.deepEqual(cues.map(({ t }) => t), [4, 5, 6, 7].map((beat) => Number((beat * RUN_STEP_SECONDS).toFixed(3))));
});
