import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFallbackTiming, buildShotWindows, resolveShotAtTime } from "../core/render/shot-timeline.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

test("huss-p0-proof without timing sums s2(2.5)+s5(2.8)+s6(2.3)+s7(1.8) = 9.4s with exact boundaries", () => {
  const sbPath = path.join(ENGINE_ROOT, "projects", "huss-p0-proof", "storyboard.json");
  const sb = JSON.parse(fs.readFileSync(sbPath, "utf8"));

  const fallback = buildFallbackTiming(sb);
  assert.equal(fallback.duration, 9.4);
  assert.equal(fallback.chunks.length, 4);
  assert.deepEqual(
    fallback.chunks.map((c) => [c.shotId, c.start, c.end]),
    [
      ["s2", 0, 2.5],
      ["s5", 2.5, 5.3],
      ["s6", 5.3, 7.6],
      ["s7", 7.6, 9.4],
    ]
  );
  assert.equal(fallback.chunks[3].silent, true);
  assert.deepEqual(fallback.chunks[3].words, []);

  // Missing timing and empty chunks must produce identical windows
  for (const timing of [null, undefined, { duration: 0, chunks: [] }, { duration: 12, chunks: [] }]) {
    const windows = buildShotWindows(sb, timing);
    assert.equal(windows.length, 4);
    assert.deepEqual(
      windows.map((w) => [w.shot.id, w.windowStart, w.windowEnd]),
      [
        ["s2", 0, 2.5],
        ["s5", 2.5, 5.3],
        ["s6", 5.3, 7.6],
        ["s7", 7.6, 9.4],
      ]
    );
    assert.equal(windows[3].chunk.silent, true);
    assert.deepEqual(windows[3].chunk.words, []);
  }

  const atEnd = resolveShotAtTime(9.35, sb, null);
  assert.equal(atEnd.shot.id, "s7");
  assert.equal(atEnd.windowStart, 7.6);
  assert.equal(atEnd.windowEnd, 9.4);
});

test("legacy shots without valid positive sec fall back to 3.0s each", () => {
  const sb = {
    shots: [
      { id: "a", key: "a", t: "one" },
      { id: "b", key: "b", t: "two", sec: 0 },
      { id: "c", key: "c", t: "three", sec: -1.5 },
    ],
  };

  const fallback = buildFallbackTiming(sb);
  assert.equal(fallback.duration, 9.0);
  assert.deepEqual(
    fallback.chunks.map((c) => [c.shotId, c.start, c.end]),
    [
      ["a", 0, 3],
      ["b", 3, 6],
      ["c", 6, 9],
    ]
  );

  const windows = buildShotWindows(sb, { duration: 0, chunks: [] });
  assert.deepEqual(
    windows.map((w) => [w.shot.id, w.windowStart, w.windowEnd]),
    [
      ["a", 0, 3],
      ["b", 3, 6],
      ["c", 6, 9],
    ]
  );
});

test("mixed real TTS + silent beat preserves both real speech duration and silent sec", () => {
  const sb = {
    shots: [
      { id: "s1", key: "s1", t: "พูดแรก", sec: 2.0 },
      { id: "s2", key: "s2", t: "", sec: 1.8, silent: true },
      { id: "s3", key: "s3", t: "พูดจบ", sec: 2.0 },
    ],
  };
  const timing = {
    duration: 7.4,
    chunks: [
      { key: "s1", shotId: "s1", start: 0.2, end: 2.7, words: [{ w: "พูดแรก", s: 0.2, e: 2.5 }] },
      { key: "s3", shotId: "s3", start: 4.5, end: 7.4, words: [{ w: "พูดจบ", s: 4.5, e: 7.1 }] },
    ],
  };

  const windows = buildShotWindows(sb, timing);
  assert.equal(windows.length, 3);
  assert.equal(windows[0].windowStart, 0);
  assert.equal(windows[0].windowEnd, 2.7);
  assert.equal(windows[0].chunk.words.length, 1);

  assert.equal(windows[1].windowStart, 2.7);
  assert.equal(windows[1].windowEnd, 4.5);
  assert.equal(windows[1].chunk.silent, true);
  assert.deepEqual(windows[1].chunk.words, []);

  assert.equal(windows[2].windowStart, 4.5);
  assert.equal(windows[2].windowEnd, 7.4);
  assert.equal(windows[2].chunk.words.length, 1);
});

test("all-matched real TTS timing is never truncated", () => {
  const sb = {
    shots: [
      { id: "s1", key: "s1", t: "แรก", sec: 1.0 },
      { id: "s2", key: "s2", t: "สอง", sec: 1.0 },
    ],
  };
  const timing = {
    duration: 6.5,
    chunks: [
      { key: "s1", shotId: "s1", start: 0.1, end: 3.1, words: [{ w: "แรก", s: 0.1, e: 3.0 }] },
      { key: "s2", shotId: "s2", start: 3.1, end: 6.2, words: [{ w: "สอง", s: 3.1, e: 6.0 }] },
    ],
  };
  const windows = buildShotWindows(sb, timing);
  assert.equal(windows[0].windowStart, 0);
  assert.equal(windows[0].windowEnd, 3.1);
  assert.equal(windows[1].windowStart, 3.1);
  assert.equal(windows[1].windowEnd, 6.5);
});
