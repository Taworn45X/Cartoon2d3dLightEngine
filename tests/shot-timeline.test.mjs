// Regression tests for the canonical shot timeline (run: node --test tests/)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveShotAtTime, buildShotWindows } from "../core/render/shot-timeline.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));

// Real smoke-3d data (s1 speech 0.5..3.633, s2 speech 3.903..6.86, duration 8.01)
const smokeSb = readJson("tests/fixtures/smoke-3d.storyboard.json");
const smokeTm = readJson("tests/fixtures/smoke-3d.timing.json");

test("pre-speech lead-in shows shot 1 (regression: t=0.0333 used to select s2)", () => {
  for (const t of [0, 1 / 30, 0.2, 0.4999]) {
    const r = resolveShotAtTime(t, smokeSb, smokeTm);
    assert.equal(r.shot.id, "s1", `t=${t}`);
    assert.equal(r.phase, "lead", `t=${t}`);
  }
  const at05 = resolveShotAtTime(0.5, smokeSb, smokeTm);
  assert.equal(at05.shot.id, "s1");
  assert.equal(at05.phase, "speech");
});

test("every frame of the first second stays on s1 (no flash)", () => {
  for (let f = 0; f < 30; f++) {
    assert.equal(resolveShotAtTime(f / 30, smokeSb, smokeTm).shot.id, "s1", `frame ${f}`);
  }
});

test("gap between lines belongs to the next shot (its pause), cut at previous chunk end", () => {
  assert.equal(resolveShotAtTime(3.632, smokeSb, smokeTm).shot.id, "s1");
  const gap = resolveShotAtTime(3.7, smokeSb, smokeTm);
  assert.equal(gap.shot.id, "s2");
  assert.equal(gap.phase, "lead");
  assert.equal(gap.speechProgress, 0);
});

test("outro after the last line holds the last shot in tail phase", () => {
  const r = resolveShotAtTime(7.9, smokeSb, smokeTm);
  assert.equal(r.shot.id, "s2");
  assert.equal(r.phase, "tail");
  assert.equal(r.speechProgress, 1);
  assert.ok(r.progress > 0.9 && r.progress <= 1);
  assert.equal(resolveShotAtTime(99, smokeSb, smokeTm).shot.id, "s2");
});

test("camera progress is continuous inside a window and spans the whole window", () => {
  const ws = buildShotWindows(smokeSb, smokeTm);
  assert.deepEqual(ws.map((w) => [w.windowStart, w.windowEnd]), [[0, 3.633], [3.633, 8.01]]);
  let prev = -1;
  for (let t = 0; t < 3.633; t += 0.05) {
    const p = resolveShotAtTime(t, smokeSb, smokeTm).progress;
    assert.ok(p >= prev, `progress decreased at t=${t}`);
    prev = p;
  }
  assert.ok(resolveShotAtTime(0.3, smokeSb, smokeTm).progress > 0, "camera must move during lead-in");
});

test("three shots with a long hush pause in the middle", () => {
  const sb = { shots: [{ id: "a", key: "k1" }, { id: "b", key: "k2" }, { id: "c", key: "k3" }] };
  const tm = {
    duration: 12,
    chunks: [
      { key: "k1", start: 0.3, end: 3 },
      { key: "k2", start: 5.5, end: 8 }, // 2.5s pause before b
      { key: "k3", start: 8.3, end: 11 },
    ],
  };
  assert.equal(resolveShotAtTime(0.1, sb, tm).shot.id, "a");
  assert.equal(resolveShotAtTime(4.0, sb, tm).shot.id, "b"); // pause shows b, not c (old bug: last shot)
  assert.equal(resolveShotAtTime(4.0, sb, tm).phase, "lead");
  assert.equal(resolveShotAtTime(8.1, sb, tm).shot.id, "c");
  assert.equal(resolveShotAtTime(11.5, sb, tm).shot.id, "c");
});

test("chunks are matched by key even if timing order differs; legacy fallback by index", () => {
  const sb = { shots: [{ id: "a", key: "k1" }, { id: "b", key: "k2" }] };
  const swapped = { duration: 6, chunks: [{ key: "k2", start: 3.2, end: 5.5 }, { key: "k1", start: 0.3, end: 3 }] };
  assert.equal(resolveShotAtTime(1, sb, swapped).shot.id, "a");
  assert.equal(resolveShotAtTime(4, sb, swapped).shot.id, "b");
  const noTiming = resolveShotAtTime(4, sb, { duration: 6 });
  assert.equal(noTiming.shot.id, "b");
});

test("WP4 shot-timeline exposes timeToSpeechSec, timeToEndSec, and nextShot across lead, speech, and tail", () => {
  const empty = resolveShotAtTime(0, { shots: [] }, { duration: 1 });
  assert.equal(empty.timeToSpeechSec, 0);
  assert.equal(empty.timeToEndSec, 0);
  assert.equal(empty.nextShot, null);

  // In smoke-3d: s1 chunk [0.5, 3.633] (window [0, 3.633]), s2 chunk [3.903, 6.86] (window [3.633, 8.01])
  const lead1 = resolveShotAtTime(0.45, smokeSb, smokeTm);
  assert.equal(lead1.shot.id, "s1");
  assert.equal(lead1.phase, "lead");
  assert.ok(Math.abs(lead1.timeToSpeechSec - 0.05) < 1e-6);
  assert.ok(Math.abs(lead1.timeToEndSec - (3.633 - 0.45)) < 1e-6);
  assert.equal(lead1.nextShot?.id, "s2");

  const speech1 = resolveShotAtTime(3.55, smokeSb, smokeTm);
  assert.equal(speech1.shot.id, "s1");
  assert.equal(speech1.phase, "speech");
  assert.equal(speech1.timeToSpeechSec, 0);
  assert.ok(Math.abs(speech1.timeToEndSec - (3.633 - 3.55)) < 1e-6);
  assert.equal(speech1.nextShot?.id, "s2");

  const lead2 = resolveShotAtTime(3.85, smokeSb, smokeTm);
  assert.equal(lead2.shot.id, "s2");
  assert.equal(lead2.phase, "lead");
  assert.ok(Math.abs(lead2.timeToSpeechSec - (3.903 - 3.85)) < 1e-6);
  assert.ok(Math.abs(lead2.timeToEndSec - (8.01 - 3.85)) < 1e-6);
  assert.equal(lead2.nextShot, null);

  const tail2 = resolveShotAtTime(7.9, smokeSb, smokeTm);
  assert.equal(tail2.shot.id, "s2");
  assert.equal(tail2.phase, "tail");
  assert.equal(tail2.timeToSpeechSec, 0);
  assert.ok(Math.abs(tail2.timeToEndSec - (8.01 - 7.9)) < 1e-6);
  assert.equal(tail2.nextShot, null);

  const pastEnd = resolveShotAtTime(99, smokeSb, smokeTm);
  assert.equal(pastEnd.timeToSpeechSec, 0);
  assert.equal(pastEnd.timeToEndSec, 0);
  assert.equal(pastEnd.nextShot, null);
});
