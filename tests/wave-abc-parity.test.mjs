import test from "node:test";
import assert from "node:assert/strict";
import { expandShotStaging } from "../core/spatial/staging.mjs";
import { resolveAtWordProgress, resolveShotWordTimestamps } from "../core/render/shot-timeline.mjs";
import { parseEbur128Summary } from "../core/qa/video-qa.mjs";
import { computeHandOverBridgePos } from "../styles/2din3dland/itemCards2d.js";
import { evaluate2d3dCamera, computeActorCentroid } from "../styles/2din3dland/camera2d3d.js";
import { checkComposition } from "../core/qa/composition.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

test("Wave A: staging uses three-quarter for standing dialogue/argue, staggers Z >= 0.14m, tightens hand_over, and auto-generates cameraBeats", () => {
  const actors = [
    { id: "a1", cast: "char_mint@1.0.0", hold: "coffee_cup" },
    { id: "a2", cast: "char_ton@1.0.0" },
  ];
  const dlg = expandShotStaging({ id: "s1", scene: "living_room", staging: "dialogue", actors }, { style: "2din3dland" });
  assert.equal(dlg.actors[0].facing, "three-quarter-right");
  assert.equal(dlg.actors[1].facing, "three-quarter-left");
  assert.ok(Math.abs(dlg.actors[0].z - dlg.actors[1].z) >= 0.13);
  assert.ok(Array.isArray(dlg.cameraBeats) && dlg.cameraBeats.length >= 2);

  const ho = expandShotStaging({ id: "s2", scene: "street", staging: "hand_over", actors }, { style: "2din3dland" });
  const walkToX = ho.actors[0].sequence[0].to[0];
  const recvX = ho.actors[1].x;
  assert.ok(Math.abs(recvX - walkToX) <= 1.25, `hand_over distance=${Math.abs(recvX - walkToX)} should be <= 1.25m`);
});

test("Wave A: resolveAtWordProgress and resolveShotWordTimestamps resolve Thai atWord timings", () => {
  const win = {
    windowStart: 2.0,
    windowEnd: 6.0,
    chunk: {
      start: 2.2,
      end: 6.0,
      words: [
        { word: "ต้น", start: 2.3, end: 2.6 },
        { word: "หลุดมือ", start: 4.0, end: 4.5 },
      ],
    },
  };
  const p = resolveAtWordProgress("หลุดมือ", win, 0);
  assert.ok(Math.abs(p - 0.5) < 0.01);

  const shot = {
    id: "s1",
    cameraBeats: [{ atWord: "หลุดมือ", camera: "jolt", cut: true }],
    fxCards: [{ type: "splash", atWord: "หลุดมือ" }],
    actors: [{ id: "a1", cast: "mint", expressionBeats: [{ atWord: "หลุดมือ", expression: "shock" }] }],
  };
  const resolved = resolveShotWordTimestamps(shot, win);
  assert.ok(Math.abs(resolved.cameraBeats[0].at - 0.5) < 0.01);
  assert.ok(Math.abs(resolved.fxCards[0].at - 0.5) < 0.01);
  assert.ok(Math.abs(resolved.actors[0].expressionBeats[0].at - 0.5) < 0.01);
});

test("Wave A: parseEbur128Summary reads Summary block instead of first-frame -70 LUFS", () => {
  const sampleStderr = `
[Parsed_ebur128_0 @ 0000] t: 0.1  M: -70.0 S: -70.0  I: -70.0 LUFS  LRA: 0.0 LU
[Parsed_ebur128_0 @ 0000] Summary:
  Integrated loudness:
    I:         -14.2 LUFS
    Threshold: -24.5 LUFS
  Loudness range:
    LRA:         3.1 LU
`;
  const parsed = parseEbur128Summary(sampleStderr);
  assert.equal(parsed.integratedLufs, -14.2);
  assert.equal(parsed.lraLu, 3.1);
});

test("Wave C: computeHandOverBridgePos interpolates smoothly during u in [0.35..0.65]", () => {
  const giver = { x: -0.44, z: 0.68 };
  const recv = { x: 0.44, z: 0.54 };
  assert.equal(computeHandOverBridgePos(giver, recv, 0.2).active, false);
  const mid = computeHandOverBridgePos(giver, recv, 0.5);
  assert.equal(mid.active, true);
  assert.ok(Math.abs(mid.pos[0]) < 0.05);
  assert.ok(mid.pos[1] > 1.1);
});

test("Wave C: evaluate2d3dCamera supports insert focusTarget, punchPush, and emphasis roll", () => {
  const bounds = computeActorCentroid([{ x: 0, y: 0, z: 0.5, halfW: 0.8, height: 2.45, halfD: 0.4 }]);
  const railCfg = { basePos: [0, 1.6, 7.2], baseTarget: [0, 1.1, 0], fov: 54 };
  const ins = evaluate2d3dCamera("insert", railCfg, 0.5, 1.5, bounds, null, {
    insertPoint: [1.2, 0.8, 0.4],
  });
  assert.ok(Math.abs(ins.target[0] - 1.2) < 0.01);
  assert.ok(ins.position[2] < 4.5);

  const arg = evaluate2d3dCamera("slow-push", railCfg, 0.5, 1.5, bounds, null, {
    shot: { staging: "argue" },
    punchPush: true,
  });
  assert.ok(Math.abs(arg.roll) > 0.02);
});

test("Wave C: checkComposition allows actor behind counter/market_stall without false prop-occludes-actor", () => {
  const sb = {
    meta: { title: "Behind Counter", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0" } },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "ยืนขายของหลังเคาน์เตอร์",
        scene: "cafe_shop",
        props: [{ id: "c1", type: "counter", x: 0, z: 0.8 }],
        actors: [{ id: "mint", cast: "mint", x: 0, z: 0.2 }],
      },
    ],
  };
  const comp = checkComposition(sb);
  assert.equal(comp.ok, true, JSON.stringify(comp.violations));
});

test("Wave A-C: validateStoryboard accepts expressionBeats, atWord, limbStyle, submerge, focusTarget, insert", () => {
  const sb = {
    meta: { title: "All Waves", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "จังหวะที่ [ตกใจ] สีหน้าเปลี่ยนทันทีครับ",
        scene: "thai_market",
        camera: "insert",
        focusTarget: "mint",
        cameraBeats: [{ atWord: "ตกใจ", camera: "close-up", dur: 0.15 }],
        actors: [
          {
            id: "mint",
            cast: "mint",
            limbStyle: "stick",
            submerge: 0.25,
            expressionBeats: [{ atWord: "ตกใจ", expression: "shock" }],
          },
        ],
      },
    ],
  };
  const val = validateStoryboard(sb);
  assert.equal(val.ok, true, JSON.stringify(val.errors));
});

test("Visual Polish: evaluate2d3dCamera tight framing, oblique wide-establish, and close insert", () => {
  const bounds = { centroid: [0, 1.0, 0.5], minY: 0, maxY: 2.0, minZ: 0.2, maxZ: 0.8, spanX: 1.8, spanY: 2.0, spanZ: 0.6 };
  const railCfg = { basePos: [0, 1.6, 7.2], fov: 54 };
  const argWide = evaluate2d3dCamera("wide-establish", railCfg, 0.2, 0.5, bounds, null, { shot: { staging: "argue" } });
  const dlgWide = evaluate2d3dCamera("wide-establish", railCfg, 0.2, 0.5, bounds, null, { shot: { staging: "dialogue" } });
  assert.ok(argWide.position[0] < 0, `expected negative oblique X for argue, got ${argWide.position[0]}`);
  assert.ok(dlgWide.position[0] > 0, `expected positive oblique X for dialogue, got ${dlgWide.position[0]}`);
  const ins = evaluate2d3dCamera("insert", railCfg, 0.5, 1.0, bounds, null, { insertPoint: [0.1, 0.9, 0.6] });
  assert.ok(ins.position[2] - 0.6 <= 3.4, `expected tight insert distance <= 3.4, got ${ins.position[2] - 0.6}`);
});

test("Visual Polish: expandShotStaging auto cameraBeats for argue/hand_over and 3-actor arc for dialogue", () => {
  const argue = expandShotStaging({ staging: "argue", actors: [{ cast: "a" }, { cast: "b" }] });
  assert.equal(argue.cameraBeats?.[1]?.camera, "close-up");
  const hand = expandShotStaging({ staging: "hand_over", actors: [{ cast: "a", hold: "coffee_cup" }, { cast: "b" }] });
  assert.equal(hand.cameraBeats?.[1]?.camera, "insert");
  assert.equal(hand.items?.[0]?.type, "coffee_cup");
  assert.equal(hand.actors[0].hold, undefined, "promoted hold should be cleared so giver does not ghost-hold after transfer");
  const dlg3 = expandShotStaging({ staging: "dialogue", actors: [{ cast: "a" }, { cast: "b" }, { cast: "c" }] });
  assert.ok(dlg3.actors[1].z < dlg3.actors[0].z && dlg3.actors[1].z < dlg3.actors[2].z, "middle actor should be recessed in arc");
});

test("Visual Polish: 9:16 ASS subtitles use >= 68px font size", async () => {
  const { buildAssSubtitles } = await import("../core/render/ass-subtitles.mjs");
  const ass = buildAssSubtitles({ meta: { width: 1080, height: 1920 }, shots: [{ id: "s1", t: "สวัสดี" }] }, { chunks: [{ start: 0, end: 1 }] });
  const m = ass.match(/Style: Default,Kanit,(\d+),/);
  assert.ok(m && Number(m[1]) >= 68, `expected ASS fontSize >= 68, got ${m?.[1]}`);
});

test("Stage & LLM Guardrails: narrow corridor clamp, living_room sofa sit_talk, and sfx validation/fix", async () => {
  const { sanitizeStoryboard } = await import("../core/qa/validate.mjs");
  const hc = expandShotStaging(
    { staging: "walk_together", scene: "haunted_corridor", actors: [{ cast: "a" }, { cast: "b" }] },
    { stageName: "haunted_corridor" }
  );
  for (const a of hc.actors) {
    assert.ok(Math.abs(a.x) <= 1.95 && Math.abs(a.from[0]) <= 1.95 && Math.abs(a.to[0]) <= 1.95, `expected corridor clamp <= 1.95, got x=${a.x}, from=${a.from[0]}, to=${a.to[0]}`);
  }
  const sit = expandShotStaging(
    { staging: "sit_talk", scene: "living_room", actors: [{ cast: "a" }, { cast: "b" }] },
    { stageName: "living_room" }
  );
  assert.ok(sit.actors.every((a) => a.z <= -1.2 && a.pose === "sitting"), "living_room sit_talk should sit on built-in sofa");

  const badSb = {
    meta: { title: "SFX Check", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [{ id: "s1", key: "b1", t: "ทดสอบเสียง", scene: "living_room", sfx: "boom", actors: [{ id: "mint", cast: "mint" }] }],
  };
  const vBad = validateStoryboard(badSb);
  assert.equal(vBad.ok, false);
  assert.ok(vBad.errors.some((e) => e.includes("sfx") && e.includes("thud")));

  const repaired = sanitizeStoryboard(badSb);
  assert.equal(repaired.storyboard.shots[0].sfx, "thud");
});

test("Stage & LLM Guardrails: scene world continuity warns on teleport and --fix repairs", async () => {
  const { areScenesWorldCompatible, suggestCompatibleScene } = await import("../core/spatial/staging.mjs");
  const { sanitizeStoryboard } = await import("../core/qa/validate.mjs");
  assert.equal(areScenesWorldCompatible("bedroom", "haunted_house_isaan"), false);
  assert.equal(areScenesWorldCompatible("bedroom", "haunted_corridor"), true);
  assert.equal(suggestCompatibleScene("bedroom", "haunted_house_isaan"), "haunted_corridor");

  const jumpSb = {
    meta: { title: "World Jump", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "horror",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [
      { id: "s1", key: "b1", t: "อยู่ในห้องนอน", scene: "bedroom", actors: [{ id: "mint", cast: "mint" }] },
      { id: "s2", key: "b2", t: "โผล่บ้านผีกลางทุ่ง", scene: "haunted_house_isaan", actors: [{ id: "mint", cast: "mint" }] },
    ],
  };
  const valWarn = validateStoryboard(jumpSb);
  assert.equal(valWarn.ok, true);
  assert.ok(valWarn.warnings.some((w) => w.includes("incompatible location worlds")));

  jumpSb.shots[1].transition = "crossfade";
  const valXfade = validateStoryboard(jumpSb);
  assert.equal(valXfade.warnings.some((w) => w.includes("incompatible location worlds")), false);

  delete jumpSb.shots[1].transition;
  const fixed = sanitizeStoryboard(jumpSb);
  assert.equal(fixed.storyboard.shots[1].scene, "haunted_corridor");
});

test("TTS ElevenLabs: schema validation, alignment conversion, and toggle-off fallback", async () => {
  const { elevenLabsAlignmentToEvents, resolveEffectiveVoiceConfig } = await import("../core/tts/synth.mjs");
  const sb = {
    meta: { title: "ElevenLabs Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "elevenlabs", id: "pNInz6obpgDQGcFmaJgB", modelId: "eleven_multilingual_v2", stability: 0.45 },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [{ id: "s1", key: "b1", t: "สวัสดีครับ", scene: "living_room", actors: [{ id: "mint", cast: "mint" }] }],
  };
  const val = validateStoryboard(sb);
  assert.equal(val.ok, true, JSON.stringify(val.errors));

  const events = elevenLabsAlignmentToEvents({
    characters: ["ส", "ว", " ", "ด", "ี"],
    character_start_times_seconds: [0.0, 0.05, 0.1, 0.12, 0.18],
    character_end_times_seconds: [0.05, 0.1, 0.12, 0.18, 0.25],
  });
  assert.equal(events.length, 4);
  assert.equal(events[0].text, "ส");
  assert.equal(events[3].t, 0.18);

  const prevEnabled = process.env.ELEVENLABS_ENABLED;
  const prevOverride = process.env.ELEVENLABS_OVERRIDE_ALL;
  try {
    process.env.ELEVENLABS_ENABLED = "false";
    process.env.ELEVENLABS_OVERRIDE_ALL = "false";
    const effOff = resolveEffectiveVoiceConfig(sb);
    assert.equal(effOff.provider, "edge");
    assert.equal(effOff.fallbackUsed, true);
    assert.equal(effOff.voiceId, "th-TH-NiwatNeural");
  } finally {
    if (prevEnabled === undefined) delete process.env.ELEVENLABS_ENABLED;
    else process.env.ELEVENLABS_ENABLED = prevEnabled;
    if (prevOverride === undefined) delete process.env.ELEVENLABS_OVERRIDE_ALL;
    else process.env.ELEVENLABS_OVERRIDE_ALL = prevOverride;
  }
});

test("TTS MakHam: schema validation and MAKHAM_OVERRIDE_ALL resolution", async () => {
  const { resolveEffectiveVoiceConfig } = await import("../core/tts/synth.mjs");
  const sb = {
    meta: { title: "MakHam Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "makham", id: "paradee" },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [{ id: "s1", key: "b1", t: "สวัสดีค่ะ", scene: "living_room", actors: [{ id: "mint", cast: "mint" }] }],
  };
  const val = validateStoryboard(sb);
  assert.equal(val.ok, true, JSON.stringify(val.errors));

  const edgeSb = { ...sb, voice: { provider: "edge", id: "th-TH-PremwadeeNeural" } };
  const prevMakham = process.env.MAKHAM_OVERRIDE_ALL;
  const prevMakhamVoice = process.env.MAKHAM_VOICE_ID;
  try {
    delete process.env.MAKHAM_VOICE_ID;
    process.env.MAKHAM_OVERRIDE_ALL = "true";
    const eff = resolveEffectiveVoiceConfig(edgeSb);
    assert.equal(eff.provider, "makham");
    assert.equal(eff.voiceId, "th-TH-PremwadeeNeural");

    process.env.MAKHAM_VOICE_ID = "kokoro_male";
    const effEnvVoice = resolveEffectiveVoiceConfig(edgeSb);
    assert.equal(effEnvVoice.provider, "makham");
    assert.equal(effEnvVoice.voiceId, "kokoro_male");
  } finally {
    if (prevMakham === undefined) delete process.env.MAKHAM_OVERRIDE_ALL;
    else process.env.MAKHAM_OVERRIDE_ALL = prevMakham;
    if (prevMakhamVoice === undefined) delete process.env.MAKHAM_VOICE_ID;
    else process.env.MAKHAM_VOICE_ID = prevMakhamVoice;
  }
});

test("TTS Thonburian: schema validation and THONBURIAN_OVERRIDE_ALL resolution", async () => {
  const { resolveEffectiveVoiceConfig } = await import("../core/tts/synth.mjs");
  const sb = {
    meta: { title: "Thonburian Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "thonburian", id: "default_female" },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [{ id: "s1", key: "b1", t: "สวัสดีค่ะ", scene: "living_room", actors: [{ id: "mint", cast: "mint" }] }],
  };
  const val = validateStoryboard(sb);
  assert.equal(val.ok, true, JSON.stringify(val.errors));

  const edgeSb = { ...sb, voice: { provider: "edge", id: "th-TH-PremwadeeNeural" } };
  const prevOverride = process.env.THONBURIAN_OVERRIDE_ALL;
  const prevVoice = process.env.THONBURIAN_VOICE_ID;
  try {
    process.env.THONBURIAN_OVERRIDE_ALL = "true";
    process.env.THONBURIAN_VOICE_ID = "narrator_female";
    const eff = resolveEffectiveVoiceConfig(edgeSb);
    assert.equal(eff.provider, "thonburian");
    assert.equal(eff.voiceId, "narrator_female");
  } finally {
    if (prevOverride === undefined) delete process.env.THONBURIAN_OVERRIDE_ALL;
    else process.env.THONBURIAN_OVERRIDE_ALL = prevOverride;
    if (prevVoice === undefined) delete process.env.THONBURIAN_VOICE_ID;
    else process.env.THONBURIAN_VOICE_ID = prevVoice;
  }
});

test("TTS Kokoro Wayu: schema validation and KOKORO_OVERRIDE_ALL resolution", async () => {
  const { resolveEffectiveVoiceConfig } = await import("../core/tts/synth.mjs");
  const sb = {
    meta: { title: "Kokoro Wayu Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "kokoro", id: "f_young_clear" },
    cast: { mint: { character: "char_mint@1.0.0", faceStyle: "bean" } },
    shots: [{ id: "s1", key: "b1", t: "สวัสดีค่ะ", scene: "living_room", actors: [{ id: "mint", cast: "mint" }] }],
  };
  const val = validateStoryboard(sb);
  assert.equal(val.ok, true, JSON.stringify(val.errors));

  const edgeSb = { ...sb, voice: { provider: "edge", id: "th-TH-PremwadeeNeural" } };
  const prevOverride = process.env.KOKORO_OVERRIDE_ALL;
  const prevVoice = process.env.KOKORO_VOICE_ID;
  try {
    process.env.KOKORO_OVERRIDE_ALL = "true";
    process.env.KOKORO_VOICE_ID = "m_young_clear";
    const eff = resolveEffectiveVoiceConfig(edgeSb);
    assert.equal(eff.provider, "kokoro");
    assert.equal(eff.voiceId, "m_young_clear");
  } finally {
    if (prevOverride === undefined) delete process.env.KOKORO_OVERRIDE_ALL;
    else process.env.KOKORO_OVERRIDE_ALL = prevOverride;
    if (prevVoice === undefined) delete process.env.KOKORO_VOICE_ID;
    else process.env.KOKORO_VOICE_ID = prevVoice;
  }
});
