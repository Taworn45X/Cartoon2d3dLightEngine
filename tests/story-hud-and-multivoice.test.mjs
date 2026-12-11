import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  resolveShotVoice,
  resolveEffectiveVoiceConfig,
  synthesizeShots,
} from "../core/tts/synth.mjs";
import { parseAccentText, buildCaptionCues } from "../core/render/subtitles.mjs";
import { formatAssAccentLine, buildAssSubtitles } from "../core/render/ass-subtitles.mjs";
import {
  SAFE_OVERLAY_BOUNDS,
  VALID_POV_FRAMES,
  evaluateStoryHudState,
} from "../core/render/story-hud.mjs";
import { evaluateExplainerOverlayState } from "../core/render/explainer-overlay.mjs";
import { validateStoryboard, sanitizeStoryboard } from "../core/qa/validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function makeBaseStoryboard(overrides = {}) {
  return {
    meta: { title: "Story HUD & Multi-Voice Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural", pitch: "+0Hz", edgeRate: "+0%" },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบบทบรรยาย",
        scene: "living_room",
      },
    ],
    ...overrides,
  };
}

function assertInsideSafeBounds(bounds, label) {
  assert.ok(bounds, `${label}: expected bounds`);
  assert.ok(bounds.x >= SAFE_OVERLAY_BOUNDS.xMin, `${label}: x (${bounds.x}) < xMin (${SAFE_OVERLAY_BOUNDS.xMin})`);
  assert.ok(
    bounds.x + bounds.w <= SAFE_OVERLAY_BOUNDS.xMax,
    `${label}: x+w (${bounds.x + bounds.w}) > xMax (${SAFE_OVERLAY_BOUNDS.xMax})`
  );
  assert.ok(bounds.y >= SAFE_OVERLAY_BOUNDS.yMin, `${label}: y (${bounds.y}) < yMin (${SAFE_OVERLAY_BOUNDS.yMin})`);
  assert.ok(
    bounds.y + bounds.h <= SAFE_OVERLAY_BOUNDS.yMax,
    `${label}: y+h (${bounds.y + bounds.h}) > yMax (${SAFE_OVERLAY_BOUNDS.yMax})`
  );
}

function computeExpectedHash(parts) {
  return crypto.createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 10);
}

// ---------------------------------------------------------------------------
// 1. Multi-Voice Resolution & TTS Cache Key Separation
// ---------------------------------------------------------------------------

test("resolveShotVoice handles narrator default, explicit cast, and shot.voice override", () => {
  const sb = makeBaseStoryboard({
    voice: {
      provider: "edge",
      id: "th-TH-NiwatNeural",
      pitch: "+0Hz",
      edgeRate: "+0%",
      cast: {
        mint: "th-TH-PremwadeeNeural",
        boss: { id: "th-TH-NiwatNeural", pitch: "-6Hz", edgeRate: "+5%" },
      },
    },
  });
  const eff = resolveEffectiveVoiceConfig(sb);

  // Narrator default (omitted speaker and explicit narrator)
  const vOmitted = resolveShotVoice(sb, { id: "s1", t: "a" }, eff, new Map());
  assert.equal(vOmitted.speaker, "narrator");
  assert.equal(vOmitted.provider, "edge");
  assert.equal(vOmitted.voice, "th-TH-NiwatNeural");
  assert.equal(vOmitted.pitch, "+0Hz");

  const vNarrator = resolveShotVoice(sb, { id: "s1", speaker: "narrator", t: "a" }, eff, new Map());
  assert.equal(vNarrator.speaker, "narrator");
  assert.equal(vNarrator.voice, "th-TH-NiwatNeural");

  // Explicit voice.cast[speaker] (string & object)
  const vMint = resolveShotVoice(sb, { id: "s2", speaker: "mint", t: "b" }, eff, new Map());
  assert.equal(vMint.speaker, "mint");
  assert.equal(vMint.voice, "th-TH-PremwadeeNeural");
  assert.equal(vMint.pitch, "+0Hz");

  const vBoss = resolveShotVoice(sb, { id: "s3", speaker: "boss", t: "c" }, eff, new Map());
  assert.equal(vBoss.speaker, "boss");
  assert.equal(vBoss.voice, "th-TH-NiwatNeural");
  assert.equal(vBoss.pitch, "-6Hz");
  assert.equal(vBoss.rate, "+5%");

  // Shot-level shot.voice override beats cast[speaker]
  const vShotOverride = resolveShotVoice(
    sb,
    { id: "s4", speaker: "mint", voice: { id: "th-TH-AcharaNeural", pitch: "+4Hz" }, t: "d" },
    eff,
    new Map()
  );
  assert.equal(vShotOverride.speaker, "mint");
  assert.equal(vShotOverride.voice, "th-TH-AcharaNeural");
  assert.equal(vShotOverride.pitch, "+4Hz");

  // Shot-level string override on narrator
  const vNarratorOverride = resolveShotVoice(
    sb,
    { id: "s5", speaker: "narrator", voice: "th-TH-AcharaNeural", t: "e" },
    eff,
    new Map()
  );
  assert.equal(vNarratorOverride.voice, "th-TH-AcharaNeural");
});

test("resolveShotVoice auto-assigns distinct character voices for edge and kokoro without duplicating narrator", () => {
  // Edge pool auto-assignment across multiple characters (including wrap-around)
  const edgeSb = makeBaseStoryboard({
    voice: { provider: "edge", id: "th-TH-NiwatNeural", pitch: "+0Hz" },
    cast: {
      mint: { character: "char_mint@1.0.0" },
      ploy: { character: "char_ploy@1.0.0" },
      ton: { character: "char_ton@1.0.0" },
    },
  });
  const edgeEff = resolveEffectiveVoiceConfig(edgeSb);
  const edgeMap = new Map();
  const edgePairs = ["mint", "ploy", "ton", "extra_guest", "extra_guest_2"].map((spk) =>
    resolveShotVoice(edgeSb, { id: `s_${spk}`, speaker: spk, actors: [{ id: spk, cast: spk }] }, edgeEff, edgeMap)
  );
  for (const res of edgePairs) {
    assert.ok(
      res.voice !== "th-TH-NiwatNeural" || res.pitch !== "+0Hz",
      `edge character ${res.speaker} duplicated narrator (voice=${res.voice}, pitch=${res.pitch})`
    );
  }
  // Female hint selects Premwadee/Achara over Niwat
  assert.notEqual(edgePairs[0].voice, "th-TH-NiwatNeural");

  // Kokoro pool auto-assignment across multiple characters
  const kokoroSb = makeBaseStoryboard({
    voice: { provider: "kokoro", id: "m_mid_warm", pitch: "+0Hz" },
    cast: {
      mint: { character: "char_mint@1.0.0" },
      ton: { character: "char_ton@1.0.0" },
      somchai: { character: "char_somchai@1.0.0" },
    },
  });
  const kokoroEff = resolveEffectiveVoiceConfig(kokoroSb);
  const kokoroMap = new Map();
  for (const spk of ["mint", "ton", "somchai", "guest_a", "guest_b"]) {
    const res = resolveShotVoice(
      kokoroSb,
      { id: `k_${spk}`, speaker: spk, actors: [{ id: spk, cast: spk }] },
      kokoroEff,
      kokoroMap
    );
    assert.ok(
      res.voice !== "m_mid_warm" || res.pitch !== "+0Hz",
      `kokoro character ${spk} duplicated narrator (voice=${res.voice}, pitch=${res.pitch})`
    );
  }
});

test("synthesizeShots strips [!red pill!] markup cleanly and separates SHA1 cache keys per speaker/voice", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-multivoice-cache-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const voiceDir = path.join(dir, "assets", "voice");
  fs.mkdirSync(voiceDir, { recursive: true });

  const rawText = "ราคา [ปกติ] กับราคา [!โปรพิเศษ!]";
  const expectedStripped = "ราคา ปกติ กับราคา โปรพิเศษ";

  const sbBase = makeBaseStoryboard({
    voice: {
      provider: "piper",
      id: "narrator_voice",
      pitch: "+0Hz",
      edgeRate: "+0%",
      cast: {
        mint: { id: "mint_voice", pitch: "+4Hz" },
      },
    },
    shots: [{ id: "s1", key: "k1", speaker: "narrator", t: rawText, scene: "living_room" }],
  });

  // Pre-seed cached MP3/JSON for narrator shot
  const effBase = resolveEffectiveVoiceConfig(sbBase);
  const resNarr = resolveShotVoice(sbBase, sbBase.shots[0], effBase, new Map());
  const hashNarr = computeExpectedHash([
    resNarr.provider,
    resNarr.voice,
    effBase.modelId,
    expectedStripped,
    resNarr.rate,
    resNarr.pitch,
    resNarr.speaker,
  ]);
  const narrBase = path.join(voiceDir, `line-00-${hashNarr}`);
  fs.writeFileSync(`${narrBase}.mp3`, "narr-mp3");
  fs.writeFileSync(`${narrBase}.json`, "[]");

  const outNarr = await synthesizeShots(sbBase, dir);
  assert.equal(outNarr.cachedCount, 1);
  assert.equal(outNarr.synthCount, 0);
  assert.equal(outNarr.lines[0].spokenText, expectedStripped);
  assert.equal(outNarr.lines[0].displayText, expectedStripped);
  assert.equal(outNarr.lines[0].speaker, "narrator");
  assert.equal(outNarr.lines[0].voice, "narrator_voice");

  // Now change speaker to "mint" -> cache miss must happen because speaker/voice/pitch are in SHA1
  const sbMint = makeBaseStoryboard({
    voice: sbBase.voice,
    shots: [{ id: "s1", key: "k1", speaker: "mint", t: rawText, scene: "living_room" }],
  });
  await assert.rejects(() => synthesizeShots(sbMint, dir), /TTS provider "piper" fallback hook is reserved/);

  // Seed cache for "mint" and verify distinct SHA1 file name & metadata
  const resMint = resolveShotVoice(sbMint, sbMint.shots[0], effBase, new Map());
  const hashMint = computeExpectedHash([
    resMint.provider,
    resMint.voice,
    effBase.modelId,
    expectedStripped,
    resMint.rate,
    resMint.pitch,
    resMint.speaker,
  ]);
  assert.notEqual(hashMint, hashNarr);
  const mintBase = path.join(voiceDir, `line-00-${hashMint}`);
  fs.writeFileSync(`${mintBase}.mp3`, "mint-mp3");
  fs.writeFileSync(`${mintBase}.json`, "[]");

  const outMint = await synthesizeShots(sbMint, dir);
  assert.equal(outMint.cachedCount, 1);
  assert.equal(outMint.lines[0].speaker, "mint");
  assert.equal(outMint.lines[0].voice, "mint_voice");
  assert.notEqual(path.basename(outMint.lines[0].mp3), path.basename(outNarr.lines[0].mp3));

  // Changing shot.voice override must also produce a new SHA1 cache key
  const sbOverride = makeBaseStoryboard({
    voice: sbBase.voice,
    shots: [
      {
        id: "s1",
        key: "k1",
        speaker: "mint",
        voice: { id: "mint_alt_voice", pitch: "-2Hz" },
        t: rawText,
        scene: "living_room",
      },
    ],
  });
  await assert.rejects(() => synthesizeShots(sbOverride, dir), /TTS provider "piper" fallback hook is reserved/);
});

// ---------------------------------------------------------------------------
// 2. 3-Tier Subtitles & ASS Subtitles
// ---------------------------------------------------------------------------

test("parseAccentText and buildCaptionCues support 3-tier highlights including red-pill", () => {
  const parsed = parseAccentText("ปกติ [ทอง] และ [!แดงเด่น!] จบ");
  assert.equal(parsed.plain.join(""), "ปกติ ทอง และ แดงเด่น จบ");
  assert.deepEqual(parsed.bracketPhrases, ["ทอง", "แดงเด่น"]);

  // Tier 0 plain, Tier 1 gold, Tier 2 red-pill
  const idxGold = parsed.plain.join("").indexOf("ทอง");
  const idxRed = parsed.plain.join("").indexOf("แดงเด่น");
  assert.equal(parsed.tiers[0], 0);
  assert.equal(parsed.hl[0], false);
  assert.equal(parsed.tiers[idxGold], 1);
  assert.equal(parsed.hl[idxGold], true);
  assert.equal(parsed.tiers[idxRed], 2);
  assert.equal(parsed.hl[idxRed], true);
  assert.ok(!parsed.plain.includes("!"));

  const cues = buildCaptionCues("ปกติ [ทอง] [!แดงเด่น!]", { start: 0, end: 3.0 });
  assert.ok(cues.length >= 1);
  const allWords = cues.flatMap((c) => c.words);
  const plainWord = allWords.find((w) => w.text.includes("ปกติ"));
  const goldWord = allWords.find((w) => w.text.includes("ทอง"));
  const redWord = allWords.find((w) => w.text.includes("แดงเด่น"));

  assert.equal(plainWord.tier, 0);
  assert.equal(plainWord.highlightTier, "none");
  assert.equal(plainWord.isHighlight, false);

  assert.equal(goldWord.tier, 1);
  assert.equal(goldWord.highlightTier, "gold");
  assert.equal(goldWord.isHighlight, true);

  assert.equal(redWord.tier, 2);
  assert.equal(redWord.highlightTier, "red-pill");
  assert.equal(redWord.isHighlight, true);
  assert.ok(!redWord.text.includes("!"));
});

test("ass-subtitles formats [!red pill!] with red ASS emphasis and zero leftover !", () => {
  const line = formatAssAccentLine("ค่าใช้จ่าย [ปกติ] แต่ [!แพงเกิน!]");
  assert.ok(line.includes("{\\c&H003FD2FF&\\b1}ปกติ{\\c&H00FFFFFF&\\b1}"));
  assert.ok(line.includes("{\\c&H002626DC&\\b1}แพงเกิน{\\c&H00FFFFFF&\\b1}"));
  assert.ok(!line.includes("!"));
  assert.ok(!line.includes("["));
  assert.ok(!line.includes("]"));

  const ass = buildAssSubtitles(
    { meta: { title: "Red Pill ASS", width: 1080, height: 1920 }, shots: [{ id: "s1", key: "k1", t: "ลด [!ครึ่งราคา!]" }] },
    { duration: 3, chunks: [{ key: "k1", shotId: "s1", start: 0.2, end: 2.5 }] }
  );
  const dialogue = ass.split("\n").find((l) => l.startsWith("Dialogue:"));
  assert.ok(dialogue);
  assert.ok(dialogue.includes("{\\c&H002626DC&\\b1}ครึ่งราคา{\\c&H00FFFFFF&\\b1}"));
  assert.ok(!dialogue.includes("!"));
});

// ---------------------------------------------------------------------------
// 3. All 6 Story HUD Widgets & Safe Zone Clamping
// ---------------------------------------------------------------------------

test("evaluateStoryHudState and evaluateExplainerOverlayState evaluate all 6 widgets deterministically inside SAFE_OVERLAY_BOUNDS", () => {
  const shot = {
    id: "s1",
    key: "k1",
    t: "ทดสอบ HUD",
    povFrame: "window_plane",
    contextHud: { badge: "DAY 1", badgeColor: "#2563eb", time: "08:30", location: "โตเกียว" },
    statCard: {
      title: "ประหยัดได้ทั้งหมด",
      valueFrom: 0,
      valueTo: 14500,
      prefix: "฿",
      suffix: " บ.",
      subtitle: "เทียบกับซื้อแยกเที่ยว",
      source: "ที่มา: 2025",
      at: 0.05,
      duration: 0.9,
    },
    rankCard: {
      title: "เทียบตัวเลือก",
      subtitle: "ราคาต่อ 7 วัน",
      rows: [
        { label: "ซื้อแยก", value: "3,200" },
        { label: "พาสเหมา", value: "1,850", highlight: true, badge: "คุ้มสุด" },
        { label: "แท็กซี่", value: "9,500" },
      ],
      at: 0.05,
      duration: 0.9,
    },
    stampGrid: {
      title: "เช็กลิสต์เอกสาร",
      columns: 2,
      stamps: [
        { label: "พาสปอร์ต", sublabel: "อายุ > 6 เดือน", color: "#16a34a" },
        { label: "ตั๋วไป-กลับ", sublabel: "ยืนยันแล้ว", color: "#2563eb" },
        { label: "ประกัน", sublabel: "ครบวงเงิน", color: "#dc2626" },
      ],
      at: 0.1,
      duration: 0.85,
    },
    factToast: {
      tag: "ตอนนี้",
      tagColor: "red",
      headline: "คนใช้พาสเพิ่ม 2 เท่า",
      source: "ที่มา: สำรวจ 2025",
      at: 0.05,
      duration: 0.9,
    },
  };

  // Determinism check
  const a = evaluateStoryHudState(shot, 0.45);
  const b = evaluateStoryHudState(shot, 0.45);
  assert.deepEqual(a, b);

  // povFrame
  assert.deepEqual(a.povFrame, { visible: true, kind: "window_plane" });
  for (const frame of VALID_POV_FRAMES) {
    assert.equal(evaluateStoryHudState({ povFrame: frame }, 0.5).povFrame.kind, frame);
  }
  assert.equal(evaluateStoryHudState({ povFrame: "invalid_frame" }, 0.5).povFrame, null);

  // contextHud
  assert.equal(a.contextHud.visible, true);
  assert.equal(a.contextHud.badge, "DAY 1");
  assertInsideSafeBounds(a.contextHud.bounds, "contextHud");

  // statCard count-up interpolation (start -> mid -> end)
  const sStart = evaluateStoryHudState({ statCard: shot.statCard }, 0.05).statCard;
  const sMid = evaluateStoryHudState({ statCard: shot.statCard }, 0.35).statCard;
  const sEnd = evaluateStoryHudState({ statCard: shot.statCard }, 0.9).statCard;
  assert.equal(sStart.value, 0);
  assert.equal(sStart.formattedValue, "฿0 บ.");
  assert.ok(sMid.value > 0 && sMid.value < 14500, `expected mid value in (0, 14500), got ${sMid.value}`);
  assert.equal(sEnd.value, 14500);
  assert.equal(sEnd.formattedValue, "฿14,500 บ.");
  assertInsideSafeBounds(sMid.bounds, "statCard");

  // rankCard row stagger & highlight badge
  const rEarly = evaluateStoryHudState({ rankCard: shot.rankCard }, 0.06).rankCard;
  const rMid = evaluateStoryHudState({ rankCard: shot.rankCard }, 0.4).rankCard;
  assert.equal(rEarly.rows[0].visible, true);
  assert.equal(rEarly.rows[2].visible, false);
  assert.equal(rMid.rows[2].visible, true);
  assert.equal(rMid.rows[1].highlight, true);
  assert.equal(rMid.rows[1].badge, "คุ้มสุด");
  assertInsideSafeBounds(rMid.bounds, "rankCard");

  // Default checkmark badge when highlight: true and badge omitted
  const rDefaultBadge = evaluateStoryHudState(
    { rankCard: { title: "T", rows: [{ label: "A", value: "1", highlight: true }] } },
    0.5
  ).rankCard;
  assert.equal(rDefaultBadge.rows[0].badge, "✓");

  // stampGrid stagger & slam scale (1.55 -> 1.0)
  const gEarly = evaluateStoryHudState({ stampGrid: shot.stampGrid }, 0.11).stampGrid;
  const gLate = evaluateStoryHudState({ stampGrid: shot.stampGrid }, 0.7).stampGrid;
  assert.equal(gEarly.stamps[0].visible, true);
  assert.ok(gEarly.stamps[0].scale > 1.0 && gEarly.stamps[0].scale <= 1.55);
  assert.equal(gEarly.stamps[2].visible, false);
  assert.equal(gLate.stamps[2].visible, true);
  assert.equal(gLate.stamps[2].scale, 1);
  assert.notEqual(gLate.stamps[0].tiltDeg, 0);
  assertInsideSafeBounds(gLate.bounds, "stampGrid");

  // factToast color normalization & bounds
  assert.equal(a.factToast.visible, true);
  assert.equal(a.factToast.tagColor, "#dc2626");
  const greenToast = evaluateStoryHudState(
    { factToast: { tag: "ประหยัด", tagColor: "green", headline: "ถูกลงครึ่งหนึ่ง" } },
    0.5
  ).factToast;
  assert.equal(greenToast.tagColor, "#16a34a");
  assertInsideSafeBounds(greenToast.bounds, "factToast");

  // Combined overlay state clamps every widget inside SAFE_OVERLAY_BOUNDS and avoids titleStamp/eraBadge collision
  const overlay = evaluateExplainerOverlayState(
    {
      ...shot,
      eraBadge: { text: "2025", icon: "clock" },
      titleStamp: { text: "สรุปค่าใช้จ่าย" },
    },
    0.5
  );
  assert.equal(overlay.povFrame.kind, "window_plane");
  assertInsideSafeBounds(overlay.contextHud.bounds, "overlay.contextHud");
  assertInsideSafeBounds(overlay.statCard.bounds, "overlay.statCard");
  assertInsideSafeBounds(overlay.rankCard.bounds, "overlay.rankCard");
  assertInsideSafeBounds(overlay.stampGrid.bounds, "overlay.stampGrid");
  assertInsideSafeBounds(overlay.factToast.bounds, "overlay.factToast");
  assert.ok(
    overlay.contextHud.bounds.y >= overlay.eraBadge.bounds.y + overlay.eraBadge.bounds.h,
    "contextHud should sit below eraBadge without colliding"
  );
});

// ---------------------------------------------------------------------------
// 4. Schema & validateStoryboard Accepts / Rejects / Warnings
// ---------------------------------------------------------------------------

test("storyboard.schema.json keeps additionalProperties: false and includes Story HUD + multi-voice fields", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));

  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.voice.additionalProperties, false);
  assert.ok(schema.properties.voice.properties.cast);

  const shotProps = schema.properties.shots.items.properties;
  for (const field of [
    "speaker",
    "speakerLabel",
    "voice",
    "contextHud",
    "factToast",
    "statCard",
    "rankCard",
    "stampGrid",
    "povFrame",
  ]) {
    assert.ok(shotProps[field], `Missing shot schema property: ${field}`);
  }
  assert.deepEqual(shotProps.povFrame.enum, ["window_home", "window_train", "window_plane"]);
});

test("validateStoryboard accepts valid multi-voice, Story HUD widgets, new SFX, and [!red pill!]", () => {
  const sb = makeBaseStoryboard({
    voice: {
      provider: "edge",
      id: "th-TH-NiwatNeural",
      pitch: "+0Hz",
      cast: {
        mint: { id: "th-TH-PremwadeeNeural", pitch: "+4Hz" },
      },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        speaker: "mint",
        speakerLabel: "มินท์",
        t: "ค่าตั๋ว [!ถูกลงครึ่งหนึ่ง!] เลยนะ",
        sfx: "coin|sparkle|stamp|reveal",
        scene: "living_room",
        povFrame: "window_train",
        contextHud: { badge: "DAY 1", badgeColor: "#2563eb", time: "08:30", location: "ชินจูกุ" },
        statCard: { title: "ประหยัด", valueFrom: 0, valueTo: 3500, prefix: "฿", at: 0.1, duration: 0.8 },
      },
      {
        id: "s2",
        key: "k2",
        speaker: "narrator",
        voice: { id: "th-TH-AcharaNeural" },
        t: "เทียบกับ [พาสเหมา] แล้ว [!คุ้มกว่า!] มาก",
        scene: "living_room",
        factToast: { tag: "ตอนนี้", tagColor: "#dc2626", headline: "พาสคุ้มกว่าซื้อแยก", source: "ที่มา: JR" },
        rankCard: {
          title: "เทียบตัวเลือก",
          rows: [
            { label: "แยก", value: "3,200" },
            { label: "เหมา", value: "1,850", highlight: true, badge: "คุ้มสุด" },
          ],
        },
        stampGrid: {
          title: "เช็กลิสต์",
          columns: 2,
          stamps: [{ label: "ผ่าน", sublabel: "ครบ", color: "#16a34a" }],
        },
      },
    ],
  });

  const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, true, `Expected valid storyboard, got errors: ${res.errors.join("; ")}`);
  assert.equal(res.warnings.filter((w) => w.includes("speaker-same-voice-as-narrator")).length, 0);
});

test("validateStoryboard emits speaker-same-voice-as-narrator warning and rejects malformed Story HUD / voice.cast", () => {
  const sameVoiceSb = makeBaseStoryboard({
    voice: {
      provider: "edge",
      id: "th-TH-NiwatNeural",
      pitch: "+0Hz",
      cast: {
        clone_speaker: "th-TH-NiwatNeural",
      },
    },
  });
  const warnRes = validateStoryboard(sameVoiceSb, { engineRoot: ENGINE_ROOT });
  assert.equal(warnRes.ok, true);
  assert.ok(
    warnRes.warnings.some((w) => w.includes("speaker-same-voice-as-narrator")),
    `Expected speaker-same-voice-as-narrator warning, got: ${warnRes.warnings.join("; ")}`
  );

  const badSb = makeBaseStoryboard({
    voice: {
      provider: "edge",
      id: "th-TH-NiwatNeural",
      cast: { "": "" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        speaker: "",
        speakerLabel: "",
        t: "ทดสอบ error",
        sfx: "not_an_sfx",
        scene: "living_room",
        povFrame: "window_submarine",
        factToast: { tag: "", headline: "", at: 2, duration: -1 },
        statCard: { title: "", valueFrom: "abc", at: -0.5 },
        rankCard: { title: "", rows: [] },
        stampGrid: { title: "", stamps: [], columns: 6 },
      },
    ],
  });
  const badRes = validateStoryboard(badSb, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  const errJoined = badRes.errors.join("\n");
  for (const needle of [
    "speaker",
    "speakerLabel",
    "povFrame",
    "factToast",
    "statCard",
    "rankCard",
    "stampGrid",
    "sfx",
  ]) {
    assert.ok(errJoined.includes(needle), `Expected error mentioning "${needle}", got:\n${errJoined}`);
  }

  // sanitizeStoryboard snaps invalid povFrame cleanly
  const { storyboard: sanitized, fixes } = sanitizeStoryboard({
    ...makeBaseStoryboard(),
    shots: [{ id: "s1", key: "k1", t: "ทดสอบ", scene: "living_room", povFrame: "window_plane_typo" }],
  });
  assert.ok(VALID_POV_FRAMES.includes(sanitized.shots[0].povFrame));
  assert.ok(fixes.length >= 1);
});

test("validateStoryboard emits [weak-opening-hook] only on flat Story HUD openings", () => {
  const flatSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "วันนี้ไปเดินตลาดซื้อของ",
        scene: "living_room",
        contextHud: { badge: "DAY 1", time: "08:00", location: "ตลาด" },
      },
      {
        id: "s2",
        key: "k2",
        t: "ของแพงขึ้นมาก",
        scene: "living_room",
      },
    ],
  });
  const flatRes = validateStoryboard(flatSb, { engineRoot: ENGINE_ROOT });
  assert.equal(flatRes.ok, true);
  assert.ok(
    flatRes.warnings.some((w) => w.includes("[weak-opening-hook]")),
    `Expected [weak-opening-hook] warning, got: ${flatRes.warnings.join("; ")}`
  );

  const hookSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ถ้าคุณจ่ายแค่ [!ขั้นต่ำ!] ทุกเดือน หนี้จะจบยังไง",
        scene: "living_room",
        contextHud: { badge: "DAY 1", time: "08:00", location: "ห้องนั่งเล่น" },
      },
      {
        id: "s2",
        key: "k2",
        t: "ดอกเบี้ยทบต้นเร็วมาก",
        scene: "living_room",
      },
    ],
  });
  const hookRes = validateStoryboard(hookSb, { engineRoot: ENGINE_ROOT });
  assert.equal(hookRes.ok, true);
  assert.equal(
    hookRes.warnings.some((w) => w.includes("[weak-opening-hook]")),
    false,
    `Did not expect [weak-opening-hook] warning, got: ${hookRes.warnings.join("; ")}`
  );
});

test("omnivoice schema, OMNIVOICE_OVERRIDE_ALL, auto-distinct voice pool, and instruct pass-through", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  assert.ok(schema.properties.voice.properties.provider.enum.includes("omnivoice"));
  assert.ok(schema.properties.voice.properties.instruct);

  const omniSb = makeBaseStoryboard({
    voice: {
      provider: "omnivoice",
      id: "narrator_male",
      modelId: "k2-fsa/OmniVoice",
      instruct: "male, middle-aged, low pitch",
      cast: {
        mint: { id: "f_young", instruct: "female, young adult, high pitch" },
      },
    },
    cast: {
      mint: { character: "char_mint@1.0.0" },
      ton: { character: "char_ton@1.0.0" },
    },
    shots: [
      { id: "s1", key: "k1", t: "ถ้าคุณใช้ระบบใหม่ จะเป็นยังไง", scene: "living_room" },
      {
        id: "s2",
        key: "k2",
        speaker: "mint",
        t: "เสียงชัดมาก",
        scene: "living_room",
        actors: [{ id: "mint", cast: "mint" }],
      },
      {
        id: "s3",
        key: "k3",
        speaker: "ton",
        t: "เสียงผู้ชายก็แยกชัด",
        scene: "living_room",
        actors: [{ id: "ton", cast: "ton" }],
      },
    ],
  });

  const val = validateStoryboard(omniSb, { engineRoot: ENGINE_ROOT });
  assert.equal(val.ok, true, `Expected omnivoice storyboard valid, got: ${val.errors.join("; ")}`);

  const eff = resolveEffectiveVoiceConfig(omniSb);
  assert.equal(eff.provider, "omnivoice");
  assert.equal(eff.voiceId, "narrator_male");
  assert.equal(eff.modelId, "k2-fsa/OmniVoice");

  const idxMap = new Map();
  const vNarrator = resolveShotVoice(omniSb, omniSb.shots[0], eff, idxMap);
  assert.equal(vNarrator.voice, "narrator_male");
  assert.equal(vNarrator.instruct, "male, middle-aged, low pitch");

  const vMint = resolveShotVoice(omniSb, omniSb.shots[1], eff, idxMap);
  assert.equal(vMint.voice, "f_young");
  assert.equal(vMint.instruct, "female, young adult, high pitch");

  const vTon = resolveShotVoice(omniSb, omniSb.shots[2], eff, idxMap);
  assert.notEqual(vTon.voice, "narrator_male");
  assert.ok(["m_young", "m_elder"].includes(vTon.voice), `Expected male omnivoice preset for ton, got: ${vTon.voice}`);

  const prevOverride = process.env.OMNIVOICE_OVERRIDE_ALL;
  const prevVoice = process.env.OMNIVOICE_VOICE_ID;
  const prevModel = process.env.OMNIVOICE_MODEL_ID;
  try {
    process.env.OMNIVOICE_OVERRIDE_ALL = "true";
    process.env.OMNIVOICE_VOICE_ID = "narrator_female";
    process.env.OMNIVOICE_MODEL_ID = "hotdogs/omnivoice-thai";
    const ov = resolveEffectiveVoiceConfig(makeBaseStoryboard());
    assert.equal(ov.provider, "omnivoice");
    assert.equal(ov.voiceId, "narrator_female");
    assert.equal(ov.modelId, "hotdogs/omnivoice-thai");
  } finally {
    if (prevOverride === undefined) delete process.env.OMNIVOICE_OVERRIDE_ALL;
    else process.env.OMNIVOICE_OVERRIDE_ALL = prevOverride;
    if (prevVoice === undefined) delete process.env.OMNIVOICE_VOICE_ID;
    else process.env.OMNIVOICE_VOICE_ID = prevVoice;
    if (prevModel === undefined) delete process.env.OMNIVOICE_MODEL_ID;
    else process.env.OMNIVOICE_MODEL_ID = prevModel;
  }
});
