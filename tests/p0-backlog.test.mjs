import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SOUNDS, VALID_SFX, buildSounds, resolveSfxCues } from "../core/audio/sfx.mjs";
import { MUSIC_MOOD_EXPR, MUSIC_MOOD_FILTER, mixAudio } from "../core/audio/mixer.mjs";
import { extractWavEnvelope } from "../core/audio/envelope.mjs";
import { resolveOwnVoiceFile, synthesizeShots, resolveFfmpeg } from "../core/tts/synth.mjs";
import { alignVoiceover } from "../core/tts/align.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function getFfmpegOrSkip(t) {
  try {
    return resolveFfmpeg();
  } catch {
    t.skip("ffmpeg unavailable");
    return null;
  }
}

test("SOUNDS registers procedural drama/horror SFX (heart, creak, sting, boom) and synthesizes valid WAVs", (t) => {
  for (const name of ["heart", "creak", "sting", "boom"]) {
    assert.ok(SOUNDS[name], `SOUNDS.${name} must exist`);
    assert.ok(VALID_SFX.includes(name), `VALID_SFX must include ${name}`);
    assert.ok(SOUNDS[name].d > 0 && SOUNDS[name].gain > 0);
  }

  const ffmpeg = getFfmpegOrSkip(t);
  if (!ffmpeg) return;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-p0-sfx-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const sfxDir = path.join(dir, "sfx");
  const made = buildSounds(sfxDir, ["heart", "creak", "sting", "boom"]);
  assert.equal(made, 4);

  for (const name of ["heart", "creak", "sting", "boom"]) {
    const wavPath = path.join(sfxDir, `${name}.wav`);
    assert.ok(fs.existsSync(wavPath), `${name}.wav should be created`);
    const stat = fs.statSync(wavPath);
    assert.ok(stat.size > 1000, `${name}.wav should be non-empty (${stat.size} bytes)`);
  }

  // Re-running buildSounds skips already generated files
  assert.equal(buildSounds(sfxDir, ["heart", "creak", "sting", "boom"]), 0);
});

test("resolveSfxCues supports explicit drama/horror SFX and semantic auto-cue hooks with deduplication", () => {
  const storyboard = {
    style: "3d-diorama",
    shots: [
      {
        key: "k1_context_stat",
        id: "s1",
        contextHud: { badge: "DAY 1", time: "07:30", location: "ห้องนอน" },
        statCard: { title: "ค่าใช้จ่าย", valueTo: 500, at: 0.25, duration: 0.7 },
        t: "เช้าวันแรก",
      },
      {
        key: "k2_rank_dedup_pop",
        id: "s2",
        rankCard: { title: "อันดับ", rows: [{ label: "ก", value: "1" }] },
        sfx: "pop@0.1",
        t: "ดูอันดับ",
      },
      {
        key: "k3_toast_dedup_tick",
        id: "s3",
        contextHud: { time: "08:00" },
        factToast: { tag: "FACT", headline: "ข้อเท็จจริง", at: 0.5 },
        sfx: ["tick@0.2", "heart@w:หัวใจ|L*0.8"],
        t: "เสียงหัวใจเต้นแรง",
      },
      {
        key: "k4_twist_auto",
        id: "s4",
        twist: true,
        sfx: "creak",
        t: "ความจริงคือ...",
      },
      {
        key: "k5_twist_dedup_boom",
        id: "s5",
        twist: true,
        sfx: "boom@0.1",
        t: "หักมุมซ้ำ",
      },
    ],
  };

  const timing = {
    duration: 21,
    chunks: [
      { key: "k1_context_stat", start: 0.3, end: 3.5, words: [] },
      { key: "k2_rank_dedup_pop", start: 4.0, end: 7.5, words: [] },
      { key: "k3_toast_dedup_tick", start: 8.0, end: 11.5, words: [{ w: "หัวใจ", s: 8.6, e: 9.0 }] },
      { key: "k4_twist_auto", start: 12.0, end: 15.5, words: [] },
      { key: "k5_twist_dedup_boom", start: 16.0, end: 19.5, words: [] },
    ],
  };

  const cues = resolveSfxCues(storyboard, timing);
  const byShot = (key) => cues.filter((c) => c.why.startsWith(`${key} `) || c.why.startsWith(`${key}(`));

  // Shot 1: window [0, 3.5] -> contextHud.time auto tick at 0, statCard auto reveal at 0 + 0.25*3.5 = 0.875
  const s1 = byShot("k1_context_stat");
  assert.deepEqual(
    s1.map((c) => [c.name, c.t]),
    [
      ["tick", 0],
      ["reveal", 0.875],
    ]
  );

  // Shot 2: explicit pop suppresses auto reveal
  const s2 = byShot("k2_rank_dedup_pop");
  assert.deepEqual(
    s2.map((c) => c.name),
    ["pop"]
  );

  // Shot 3: explicit tick suppresses auto tick; explicit heart resolves word timestamp; factToast triggers auto reveal
  const s3 = byShot("k3_toast_dedup_tick");
  assert.equal(s3.filter((c) => c.name === "tick").length, 1);
  const heartCue = s3.find((c) => c.name === "heart");
  assert.ok(heartCue);
  assert.equal(heartCue.t, 8.6);
  assert.equal(heartCue.pan, -0.7);
  const s3Reveal = s3.find((c) => c.name === "reveal");
  assert.ok(s3Reveal);
  // windowStart = 7.5, windowEnd = 11.5 -> duration 4.0 -> at 0.5 => 9.5
  assert.equal(s3Reveal.t, 9.5);

  // Shot 4: explicit creak + twist: true auto boom + sting
  const s4 = byShot("k4_twist_auto");
  assert.deepEqual(
    s4.map((c) => [c.name, c.t]),
    [
      ["creak", 12],
      ["boom", 12],
      ["sting", 12.06],
    ]
  );

  // Shot 5: explicit boom suppresses auto boom, still emits auto sting
  const s5 = byShot("k5_twist_dedup_boom");
  assert.equal(s5.filter((c) => c.name === "boom").length, 1);
  assert.equal(s5.filter((c) => c.name === "sting").length, 1);
});

test("MUSIC_MOOD_EXPR upgrades dread & calm beds and executes cleanly through FFmpeg + mixAudio", (t) => {
  assert.match(MUSIC_MOOD_EXPR.dread, /46\*t.*47\.2\*t|47\.2\*t/); // detuned sub-bass beating
  assert.match(MUSIC_MOOD_EXPR.dread, /random\(0\)/); // noise rumble
  assert.match(MUSIC_MOOD_FILTER.dread, /lowpass=f=\d+/); // lowpass noise rumble shaping
  assert.match(MUSIC_MOOD_EXPR.calm, /110\.4\*t/); // warm chorus pad
  assert.match(MUSIC_MOOD_EXPR.calm, /mod\(t,2\)/); // gentle ambient accents

  const ffmpeg = getFfmpegOrSkip(t);
  if (!ffmpeg) return;

  for (const mood of ["dread", "hollow", "calm", "playful"]) {
    const expr = MUSIC_MOOD_EXPR[mood];
    const filter = MUSIC_MOOD_FILTER[mood] || "lowpass=f=1800";
    const res = spawnSync(
      ffmpeg,
      ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", `aevalsrc='${expr}':s=44100:d=2.5`, "-af", filter, "-f", "null", "-"],
      { encoding: "utf8" }
    );
    assert.equal(res.status, 0, `FFmpeg mood "${mood}" failed: ${res.stderr}`);
  }
});

test("--own human voiceover override skips TTS API synthesis and runs align + envelope + mixAudio (-14 LUFS)", async (t) => {
  const ffmpeg = getFfmpegOrSkip(t);
  if (!ffmpeg) return;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-p0-own-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const ownDir = path.join(dir, "assets", "voice", "own");
  fs.mkdirSync(ownDir, { recursive: true });

  // Create k1.wav (with 0.35s leading silence + 0.6s tone) and k2.mp3 (0.5s tone)
  const k1Wav = path.join(ownDir, "k1.wav");
  const k2Mp3 = path.join(ownDir, "k2.mp3");
  execFileSync(ffmpeg, [
    "-y", "-loglevel", "error",
    "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono:d=0.35",
    "-f", "lavfi", "-i", "sine=frequency=280:sample_rate=24000:duration=0.6",
    "-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1[out]",
    "-map", "[out]",
    k1Wav,
  ]);
  execFileSync(ffmpeg, [
    "-y", "-loglevel", "error",
    "-f", "lavfi", "-i", "sine=frequency=340:sample_rate=24000:duration=0.5",
    "-c:a", "libmp3lame",
    k2Mp3,
  ]);

  const storyboard = {
    meta: { title: "Own Voice Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "dark",
    // Intentionally configure an uncallable/missing provider key to prove TTS API is skipped
    voice: { provider: "elevenlabs", id: "missing_voice", rateCharsPerSec: 14.4 },
    music: { mood: "dread", level: 0.22 },
    shots: [
      {
        id: "s1",
        key: "k1",
        scene: "room",
        contextHud: { time: "23:55" },
        t: "เสียงแปลกดังขึ้นในห้องมืด",
      },
      {
        id: "s2",
        key: "k2",
        scene: "room",
        twist: true,
        t: "ประตูเปิดออกเองช้าๆ",
      },
    ],
  };

  assert.equal(resolveOwnVoiceFile(dir, storyboard.shots[0])?.audioPath, k1Wav);
  assert.equal(resolveOwnVoiceFile(dir, storyboard.shots[1])?.audioPath, k2Mp3);

  const synthRes = await synthesizeShots(storyboard, dir, { own: true });
  assert.equal(synthRes.ownCount, 2);
  assert.equal(synthRes.synthCount, 0);
  assert.equal(synthRes.lines[0].mp3, k1Wav);
  assert.equal(synthRes.lines[1].mp3, k2Mp3);
  assert.equal(synthRes.lines[0].isOwn, true);

  const alignRes = alignVoiceover(storyboard, synthRes.lines, dir, { tempo: 1 });
  assert.ok(fs.existsSync(alignRes.voiceoverPath));
  assert.equal(alignRes.timing.chunks.length, 2);
  // Leading 0.35s silence on k1 should have been trimmed (~0.6s active speech remains)
  assert.ok(alignRes.timing.chunks[0].words.length >= 3, "Intl.Segmenter('th') fallback should segment Thai words");
  const k1SpeechDur = alignRes.timing.chunks[0].end - alignRes.timing.chunks[0].start;
  assert.ok(k1SpeechDur < 1.0, `Expected trimmed k1 speech (< 1.0s), got ${k1SpeechDur}`);

  const env = extractWavEnvelope(alignRes.voiceoverPath, 30);
  assert.ok(env.length > 0 && env.some((v) => v > 0.5), "speechEnvelope should capture RMS peaks");

  const mixRes = mixAudio(storyboard, alignRes.timing, dir, alignRes.voiceoverPath);
  assert.ok(fs.existsSync(mixRes.mixPath));
  assert.ok(mixRes.cues.some((c) => c.name === "tick"), "auto tick cue should be mixed");
  assert.ok(mixRes.cues.some((c) => c.name === "boom"), "auto boom cue should be mixed");
  assert.ok(mixRes.cues.some((c) => c.name === "sting"), "auto sting cue should be mixed");
});

test("CLI voice --own works in both flag positions without invoking TTS API", (t) => {
  const ffmpeg = getFfmpegOrSkip(t);
  if (!ffmpeg) return;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-p0-cli-own-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const ownDir = path.join(dir, "assets", "voice", "own");
  fs.mkdirSync(ownDir, { recursive: true });
  execFileSync(ffmpeg, [
    "-y", "-loglevel", "error",
    "-f", "lavfi", "-i", "sine=frequency=260:sample_rate=24000:duration=0.45",
    path.join(ownDir, "k1.wav"),
  ]);

  const sb = {
    meta: { title: "CLI Own Flag Test", fps: 30, width: 1080, height: 1920 },
    style: "2d-atmos",
    mood: "dread",
    voice: { provider: "piper", id: "unused" },
    music: { mood: "calm", level: 0.16 },
    shots: [
      {
        id: "s1",
        key: "k1",
        scene: "bedroom",
        mood: "dread",
        camera: "static",
        t: "ทดสอบเสียงพากย์จริงผ่านซีแอลไอ",
      },
    ],
  };
  const sbPath = path.join(dir, "storyboard.json");
  fs.writeFileSync(sbPath, JSON.stringify(sb, null, 2), "utf8");

  const cliPath = path.join(ENGINE_ROOT, "core", "cli.mjs");

  // Flag before path: `voice --own <dir>`
  const r1 = spawnSync(process.execPath, [cliPath, "voice", "--own", dir], { encoding: "utf8" });
  assert.equal(r1.status, 0, `CLI voice --own <dir> failed: ${r1.stderr}\n${r1.stdout}`);
  assert.match(r1.stdout, /own:1/);

  // Flag after path: `voice <dir> --own`
  const r2 = spawnSync(process.execPath, [cliPath, "voice", dir, "--own"], { encoding: "utf8" });
  assert.equal(r2.status, 0, `CLI voice <dir> --own failed: ${r2.stderr}\n${r2.stdout}`);

  assert.ok(fs.existsSync(path.join(dir, "timing.json")));
  assert.ok(fs.existsSync(path.join(dir, "mix.wav")));
  assert.ok(fs.existsSync(path.join(dir, `${path.basename(dir)}.th_TH.srt`)));
  const timing = JSON.parse(fs.readFileSync(path.join(dir, "timing.json"), "utf8"));
  assert.ok(Array.isArray(timing.speechEnvelope) && timing.speechEnvelope.length > 0);
});
