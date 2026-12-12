import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { validateStoryboard } from "../core/qa/validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function makeBaseStory(shots, extra = {}) {
  return {
    meta: { title: "Strict Gate Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "urgent",
    voice: {
      provider: "omnivoice",
      id: "narrator_male",
      pitch: "+0Hz",
      cast: {
        mint: { id: "f_young" },
      },
    },
    cast: {
      mint: { character: "char_mint@1.0.0" },
    },
    shots,
    ...extra,
  };
}

test("validateStoryboard emits all 6 new/tightened anti-slop guardrails as non-breaking warnings", () => {
  const sloppy = makeBaseStory([
    {
      id: "s1",
      key: "k1",
      speaker: "narrator",
      scene: "bedroom",
      camera: "wide-establish",
      contextHud: { badge: "นอน", time: "23:30", location: "ห้องนอน" },
      t: "ถ้าคุณ [นอนหลับ] ไม่พอจะเกิดอะไร",
      actors: [{ id: "mint", cast: "mint", pose: "thinking", expression: "shock", x: 0 }],
    },
    {
      id: "s2",
      key: "k2",
      speaker: "narrator",
      scene: "bedroom",
      camera: "close-up",
      contextHud: { badge: "นอน", time: "00:15", location: "ห้องนอน" },
      t: "คืนนี้คุณยังเลื่อนจออยู่คนเดียว",
      actors: [{ id: "mint", cast: "mint", pose: "idle", expression: "sleepy", x: 0 }],
    },
    {
      id: "s3",
      key: "k3",
      speaker: "narrator",
      scene: "kitchen",
      camera: "wide-establish",
      contextHud: { badge: "นอน", time: "08:00", location: "ครัว" },
      t: "เช้ามาเดินชนโต๊ะไม่รู้ตัว",
      actors: [{ id: "mint", cast: "mint", pose: "idle", expression: "tired", x: 0 }],
    },
    {
      id: "s4",
      key: "k4",
      speaker: "narrator",
      scene: "bedroom",
      camera: "close-left",
      contextHud: { badge: "นอน", time: "00:47", location: "ห้องนอน" },
      t: "แค่เปิดประตูห้องออกมาก็มึน",
      actors: [{ id: "mint", cast: "mint", pose: "sad", expression: "sad", x: 0 }],
    },
    {
      id: "s5",
      key: "k5",
      speaker: "mint",
      speakerLabel: "เธอ",
      scene: "bedroom",
      camera: "close-right",
      contextHud: { badge: "นอน", time: "07:30", location: "ห้องนอน" },
      t: "เมื่อคืนฉันก็นอนตั้งห้าชั่วโมงนะ",
      actors: [{ id: "mint", cast: "mint", pose: "idle", expression: "sad", x: 0 }],
    },
    {
      id: "s6",
      key: "k6",
      speaker: "narrator",
      scene: "bedroom",
      camera: "pull-back",
      t: "ระวังหนี้การนอนสะสมทุกคืน",
      actors: [{ id: "mint", cast: "mint", pose: "thinking", expression: "serious", x: 0 }],
    },
  ]);

  const res = validateStoryboard(sloppy, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, true, `Warnings must stay non-breaking; errors: ${res.errors.join("; ")}`);
  const w = res.warnings.join("\n");
  assert.match(w, /\[static-actors-all-shots\]/, "poses cycling without any action/sequence must warn");
  assert.match(w, /\[verb-visual-mismatch\].*sleeping\/resting/);
  assert.match(w, /\[verb-visual-mismatch\].*phone\/scrolling/);
  assert.match(w, /\[verb-visual-mismatch\].*walking\/running/);
  assert.match(w, /\[verb-visual-mismatch\].*opening a door/);
  assert.match(w, /\[generic-speaker-label\]/);
  assert.match(w, /\[narrator-open-mouth-expression\].*"shock"/);
  assert.match(w, /\[narrator-open-mouth-expression\].*"sleepy"/);
  assert.match(w, /\[missing-caption-emphasis\].*red pill/);
  assert.match(w, /\[hud-time-regression\].*08:00.*00:47/);
});

test("monotonic countdown contextHud.time does NOT false-positive [hud-time-regression] and CLI --strict gates exit codes", () => {
  const clean = makeBaseStory([
    {
      id: "s1",
      key: "k1",
      speaker: "narrator",
      scene: "bedroom",
      camera: "wide-establish",
      contextHud: { badge: "เวลา", time: "04:00", location: "ห้องนอน" },
      statCard: { title: "เวลานอน", valueFrom: 0, valueTo: 7, suffix: " ชม." },
      props: [{ id: "chair1", type: "chair", x: 0, z: 0 }],
      t: "ถ้าคุณ [!นอนไม่พอ!] ทุกคืนจะเกิดอะไร",
      actors: [{ id: "mint", cast: "mint", pose: "sitting", seatOn: "chair1", expression: "tired", x: 0 }],
    },
    {
      id: "s2",
      key: "k2",
      speaker: "narrator",
      scene: "bedroom",
      camera: "close-left",
      contextHud: { badge: "เวลา", time: "03:00", location: "ห้องนอน" },
      t: "เที่ยงคืนแล้วยัง [เลื่อนจอ] ไม่หยุด",
      actors: [{ id: "mint", cast: "mint", action: "hold", hold: "phone", expression: "serious", x: 0 }],
    },
    {
      id: "s3",
      key: "k3",
      speaker: "narrator",
      scene: "alley",
      camera: "over-shoulder-right",
      contextHud: { badge: "เวลา", time: "02:00", location: "ตรอก" },
      props: [{ id: "door_left", type: "interactive_door", x: -0.3, z: 0.0 }],
      t: "รีบ [เปิดประตู] รับแสงเช้า",
      actors: [{ id: "mint", cast: "mint", action: "open_door", target: "door_left", expression: "serious", x: 0 }],
    },
    {
      id: "s4",
      key: "k4",
      speaker: "narrator",
      scene: "street",
      camera: "close-up",
      contextHud: { badge: "เวลา", time: "01:00", location: "ถนน" },
      t: "ต้อง [!เดินไป!] ข้างหน้าอีกไกล",
      actors: [{ id: "mint", cast: "mint", action: "walk", from: [-0.8, 0.2], to: [0.2, 0.2], expression: "serious", x: 0 }],
    },
    {
      id: "s5",
      key: "k5",
      speaker: "mint",
      speakerLabel: "มิ้นท์",
      scene: "bedroom",
      camera: "close-right",
      contextHud: { badge: "เวลา", time: "00:30", location: "ห้องนอน" },
      props: [{ id: "chair5", type: "chair", x: 0, z: 0 }],
      t: "คืนนี้ฉันต้อง [!นอนหลับ!] ให้ครบเจ็ดชั่วโมง",
      actors: [{ id: "mint", cast: "mint", pose: "sitting", seatOn: "chair5", expression: "happy", x: 0 }],
    },
    {
      id: "s6",
      key: "k6",
      speaker: "narrator",
      scene: "bedroom",
      camera: "pull-back",
      contextHud: { badge: "เวลา", time: "00:00", location: "ห้องนอน" },
      t: "พรุ่งนี้สมองจะได้ [!สดใส!] อีกครั้ง",
      actors: [{ id: "mint", cast: "mint", pose: "idle", expression: "happy", x: 0 }],
    },
  ]);

  const cleanRes = validateStoryboard(clean, { engineRoot: ENGINE_ROOT });
  assert.equal(cleanRes.ok, true, `Clean storyboard failed: ${cleanRes.errors.join("; ")}`);
  assert.equal(cleanRes.warnings.length, 0, `Expected 0 warnings, got: ${cleanRes.warnings.join("\n")}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "le-strict-test-"));
  try {
    const cleanPath = path.join(tmpDir, "clean.json");
    const sloppyPath = path.join(tmpDir, "sloppy.json");
    fs.writeFileSync(cleanPath, JSON.stringify(clean), "utf8");
    const bad = makeBaseStory(clean.shots.map((s) => ({ ...s, speakerLabel: s.speaker === "mint" ? "เธอ" : undefined })));
    fs.writeFileSync(sloppyPath, JSON.stringify(bad), "utf8");

    const cliPath = path.join(ENGINE_ROOT, "core", "cli.mjs");
    const okRun = spawnSync(process.execPath, [cliPath, "validate", cleanPath, "--strict"], { encoding: "utf8" });
    assert.equal(okRun.status, 0, `Expected strict exit 0 on clean storyboard, got ${okRun.status}: ${okRun.stderr}`);

    const badRun = spawnSync(process.execPath, [cliPath, "validate", sloppyPath, "--strict"], { encoding: "utf8" });
    assert.equal(badRun.status, 1, `Expected strict exit 1 on sloppy storyboard, got ${badRun.status}`);
    assert.match(badRun.stderr, /STRICT FAILED/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
