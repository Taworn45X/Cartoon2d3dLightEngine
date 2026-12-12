import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";

import { ambienceTrack, resolveAmbienceSpans } from "../core/audio/ambience.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { resolveActorTalking3D } from "../styles/3d-diorama/engine.js";
import { buildCharacter3D, animateCharacter3D } from "../styles/3d-diorama/character3d.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

test("ambienceTrack lowers room-tone target to -32 LUFS and softens thai_market/alley high-frequency hiss", () => {
  const spans = resolveAmbienceSpans([
    { shot: { scene: "thai_market" }, windowStart: 0, windowEnd: 4 },
    { shot: { scene: "alley" }, windowStart: 4, windowEnd: 8 },
  ]);
  assert.equal(spans.length, 2);

  const marketTrack = ambienceTrack(spans[0], 0, 1);
  assert.match(marketTrack.filter, /loudnorm=I=-32:TP=-9:LRA=7/);
  assert.match(marketTrack.filter, /highpass=f=120,lowpass=f=1100/);
  assert.doesNotMatch(marketTrack.filter, /lowpass=f=2200/);

  const alleyTrack = ambienceTrack(spans[1], 1, 2);
  assert.match(alleyTrack.filter, /loudnorm=I=-32:TP=-9:LRA=7/);
  assert.match(alleyTrack.filter, /highpass=f=220,lowpass=f=1800/);
  assert.doesNotMatch(alleyTrack.filter, /lowpass=f=4400/);

  // Verify the exact generated lavfi source and filter_complex run cleanly in FFmpeg when available.
  const hasFfmpeg = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" }).status === 0;
  if (hasFfmpeg) {
    for (const [idx, span] of spans.entries()) {
      const tr = ambienceTrack(span, idx, 0);
      const res = spawnSync(
        "ffmpeg",
        ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", tr.source, "-filter_complex", tr.filter, "-map", tr.label, "-f", "null", "-"],
        { encoding: "utf8" }
      );
      assert.equal(res.status, 0, `FFmpeg failed for span ${idx}: ${res.stderr}`);
    }
  }
});

function makeBase3DStory({ voice, cast, shots }) {
  return {
    meta: { title: "Guardrail Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: voice ?? { provider: "edge", id: "th-TH-NiwatNeural", pitch: "+0Hz" },
    cast: cast ?? {
      ton: { character: "char_ton@1.0.0" },
    },
    shots,
  };
}

test("validateStoryboard emits [missing-speaker] and [static-actors-all-shots] as non-breaking warnings and omits on well-directed storyboards", () => {
  const sloppy = makeBase3DStory({
    voice: {
      provider: "edge",
      id: "th-TH-NiwatNeural",
      pitch: "+0Hz",
      cast: {
        ton: { id: "th-TH-PremwadeeNeural", pitch: "+4Hz" },
      },
    },
    shots: [
      { id: "s1", key: "k1", scene: "living_room", camera: "wide-establish", speaker: "ton", actors: [{ cast: "ton", x: 0 }], t: "ต้นยืนรออยู่" },
      { id: "s2", key: "k2", scene: "living_room", camera: "slow-push", actors: [{ cast: "ton", x: 0 }], t: "เสียงบรรยายเล่าต่อ" },
      { id: "s3", key: "k3", scene: "living_room", camera: "close-up", actors: [{ cast: "ton", pose: "idle", x: 0 }], t: "ยังยืนนิ่งอยู่" },
      { id: "s4", key: "k4", scene: "bedroom", camera: "wide-establish", actors: [{ cast: "ton", x: 0 }], t: "ย้ายห้องแล้ว" },
      { id: "s5", key: "k5", scene: "bedroom", camera: "slow-push", actors: [{ cast: "ton", x: 0 }], t: "ก็ยังยืนนิ่ง" },
      { id: "s6", key: "k6", scene: "bedroom", camera: "close-up", actors: [{ cast: "ton", x: 0 }], t: "จบแล้ว" },
    ],
  });

  const sloppyRes = validateStoryboard(sloppy, { engineRoot: ENGINE_ROOT });
  assert.equal(sloppyRes.ok, true, `Warnings must stay non-breaking; errors: ${sloppyRes.errors.join("; ")}`);
  const sloppyWarn = sloppyRes.warnings.join("\n");
  assert.match(sloppyWarn, /\[missing-speaker\]/);
  assert.match(sloppyWarn, /\[static-actors-all-shots\]/);

  // Also triggers [missing-speaker] when >=1 shot has speaker even without voice.cast
  const partialSpeakerOnly = makeBase3DStory({
    shots: [
      { id: "s1", key: "k1", scene: "living_room", speaker: "ton", actors: [{ cast: "ton", pose: "pointing" }], t: "คุยกัน" },
      { id: "s2", key: "k2", scene: "living_room", actors: [{ cast: "ton", pose: "thinking" }], t: "ลืมใส่ speaker" },
    ],
  });
  const partialRes = validateStoryboard(partialSpeakerOnly, { engineRoot: ENGINE_ROOT });
  assert.equal(partialRes.ok, true, `Errors: ${partialRes.errors.join("; ")}`);
  assert.match(partialRes.warnings.join("\n"), /\[missing-speaker\]/);
  assert.doesNotMatch(partialRes.warnings.join("\n"), /\[static-actors-all-shots\]/);

  const wellDirected = makeBase3DStory({
    voice: {
      provider: "edge",
      id: "th-TH-NiwatNeural",
      pitch: "+0Hz",
      cast: {
        ton: { id: "th-TH-PremwadeeNeural", pitch: "+4Hz" },
      },
    },
    shots: [
      { id: "s1", key: "k1", scene: "living_room", camera: "wide-establish", speaker: "narrator", actors: [{ cast: "ton", pose: "thinking", x: 0 }], t: "ต้นกำลังคิดหนัก" },
      { id: "s2", key: "k2", scene: "living_room", camera: "slow-push", speaker: "ton", props: [{ id: "lamp1", type: "lamp", x: 1.2, z: -0.5 }], actors: [{ cast: "ton", action: "look_at", target: "lamp1", x: 0 }], t: "เอาไงดีนะ" },
      { id: "s3", key: "k3", scene: "living_room", camera: "close-up", speaker: "narrator", actors: [{ cast: "ton", pose: "pointing", x: 0 }], t: "เขาชี้ไปที่ประตู" },
      { id: "s4", key: "k4", scene: "bedroom", camera: "wide-establish", speaker: "ton", props: [{ id: "bed1", type: "bed", x: 1.4, z: -0.4 }], actors: [{ cast: "ton", sequence: [{ action: "walk_in", start: 0, end: 0.6 }, { action: "look_at", target: "bed1", start: 0.6, end: 1 }], x: 0 }], t: "ลองดูทางนี้" },
      { id: "s5", key: "k5", scene: "bedroom", camera: "slow-push", speaker: "narrator", actors: [{ cast: "ton", pose: "sitting", x: 0 }], t: "แล้วก็นั่งพัก" },
      { id: "s6", key: "k6", scene: "bedroom", camera: "close-up", speaker: "ton", actors: [{ cast: "ton", pose: "waving", x: 0 }], t: "ไว้เจอกันใหม่" },
    ],
  });

  const cleanRes = validateStoryboard(wellDirected, { engineRoot: ENGINE_ROOT });
  assert.equal(cleanRes.ok, true, `Errors: ${cleanRes.errors.join("; ")}`);
  const cleanWarn = cleanRes.warnings.join("\n");
  assert.doesNotMatch(cleanWarn, /\[missing-speaker\]/);
  assert.doesNotMatch(cleanWarn, /\[static-actors-all-shots\]/);
});

test("resolveActorTalking3D defaults omitted shot.speaker to narrator-silent when hasCastOrSpeakers is true and preserves legacy default when false", () => {
  // Cast/speakers configured, shot.speaker omitted -> treat as narration (do not lip-sync actors)
  assert.equal(
    resolveActorTalking3D({
      shot: { id: "s1" },
      actorId: "ton",
      actor: { id: "ton" },
      isSpeech: true,
      hasCastOrSpeakers: true,
    }),
    false
  );

  // Explicit actor.talking: true still overrides even when shot.speaker is omitted
  assert.equal(
    resolveActorTalking3D({
      shot: { id: "s1" },
      actorId: "ton",
      actor: { id: "ton", talking: true },
      isSpeech: true,
      hasCastOrSpeakers: true,
    }),
    true
  );

  // Legacy single-voice storyboard (hasCastOrSpeakers: false) keeps legacy default true
  assert.equal(
    resolveActorTalking3D({
      shot: { id: "s1" },
      actorId: "ton",
      actor: { id: "ton" },
      isSpeech: true,
      hasCastOrSpeakers: false,
    }),
    true
  );

  // Explicit shot.speaker matches only the designated speaker
  assert.equal(
    resolveActorTalking3D({
      shot: { id: "s2", speaker: "ton" },
      actorId: "ton",
      actor: { id: "ton" },
      isSpeech: true,
      hasCastOrSpeakers: true,
    }),
    true
  );
  assert.equal(
    resolveActorTalking3D({
      shot: { id: "s2", speaker: "ton" },
      actorId: "ploy",
      actor: { id: "ploy" },
      isSpeech: true,
      hasCastOrSpeakers: true,
    }),
    false
  );
});

test("animateCharacter3D delivers alive idle breathing/sway, speech-driven talking gestures, and grounded fall_down", () => {
  const char = buildCharacter3D(THREE, undefined, { pose: "idle" });
  const rig = char.userData.rig;

  // 1. Alive idle: relaxed bent elbow + torso/hips/shoulder motion over time
  animateCharacter3D(char, "idle", 0.25, { talking: false });
  assert.ok(rig.leftElbow.rotation.x <= -0.18, `Expected relaxed bent leftElbow in idle, got ${rig.leftElbow.rotation.x}`);
  const hipX0 = rig.hips.position.x;
  const shoulderX0 = rig.leftShoulder.rotation.x;
  const torsoZ0 = rig.torso.rotation.z;

  animateCharacter3D(char, "idle", 1.35, { talking: false });
  const movedIdle =
    Math.abs(rig.hips.position.x - hipX0) > 1e-4 ||
    Math.abs(rig.leftShoulder.rotation.x - shoulderX0) > 1e-4 ||
    Math.abs(rig.torso.rotation.z - torsoZ0) > 1e-4;
  assert.ok(movedIdle, "Expected alive idle sway/breathing across time");

  // 2. Talking gesture motion when talking: true
  animateCharacter3D(char, "idle", 0.6, { talking: false });
  const idleRightShoulder = rig.rightShoulder.rotation.x;
  const idleRightElbow = rig.rightElbow.rotation.x;
  const idleHeadX = rig.head.rotation.x;

  animateCharacter3D(char, "idle", 0.6, { talking: true, speechAmp: 0.85 });
  const gestureDelta =
    Math.abs(rig.rightShoulder.rotation.x - idleRightShoulder) +
    Math.abs(rig.rightElbow.rotation.x - idleRightElbow) +
    Math.abs(rig.head.rotation.x - idleHeadX);
  assert.ok(gestureDelta > 0.15, `Expected talking gestures to move arm/head noticeably (delta=${gestureDelta})`);

  // 3. Grounded fall_down pose (rests on back with relaxed shoulders instead of -1.35 stiffness)
  animateCharacter3D(char, "fall_down", 0.5, { action: "fall_down", progress: 1.0 });
  assert.ok(rig.scaleRoot.rotation.x <= -1.5, `Expected grounded fall_down pitch <= -1.5, got ${rig.scaleRoot.rotation.x}`);
  assert.ok(rig.leftShoulder.rotation.x > -0.5, `Expected relaxed leftShoulder on floor (> -0.5), got ${rig.leftShoulder.rotation.x}`);
  assert.ok(rig.rightShoulder.rotation.x > -0.5, `Expected relaxed rightShoulder on floor (> -0.5), got ${rig.rightShoulder.rotation.x}`);
});
