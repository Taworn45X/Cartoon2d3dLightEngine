import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compileBeatSheet } from "../core/director/compile-beats.mjs";
import { buildShotWindows, resolveShotAtTime } from "../core/render/shot-timeline.mjs";
import { resolveSfxCues } from "../core/audio/sfx.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

const HUSS_V2 = {
  version: 2,
  title: "หมู่บ้านห้ามฮัส",
  aspect: "9:16",
  seed: 73,
  assets: {
    square: "set/village-square",
    hero: "cast/ton",
    chief: "cast/chief",
    pa: "prop/horn",
    ban: "sign/ห้ามฮัส",
    mic: "prop/microphone",
    moon: "art/moon-with-lips",
    receipt: "receipt/ยอดรวม ๑๕๐,๐๐๐ บาท",
  },
  beats: [
    {
      id: "s1",
      sec: 2.4,
      scene: "square",
      actor: "hero",
      action: "cover-mouth",
      foreground: "pa",
      text: "ผมปิดปากแล้วนะ",
      show: "มือปิดปากสนิท แต่ลำโพงยังร้องฮัส",
      vfxOverlay: [{ type: "ring", at: 0.55, anchor: "pa" }],
    },
    {
      id: "s2",
      sec: 2.5,
      scene: "square",
      actor: "chief",
      action: "point",
      foreground: "ban",
      text: "ผู้ใหญ่บ้านเลยออกกฎ",
      show: "ปลายนิ้วชี้ที่คำว่าห้ามฮัส",
    },
    {
      id: "s3",
      sec: 2.4,
      scene: "square",
      actor: "hero",
      action: "chant",
      foreground: "mic",
      speaker: "hero",
      text: "ฮัส ฮัส ฮัส",
      show: "ปากเปิดพร้อมวงเสียงสามครั้ง",
      hits: [0.2, 0.45, 0.7],
    },
    {
      id: "s4",
      sec: 2.2,
      montage: { bg: "square" },
      crowd: { n: 300, act: "stare" },
      text: "สามร้อยคน หันมามองผม",
      show: "ทั้งสนามหันมาจ้องกล้องแล้วหยุดนิ่ง",
    },
    {
      id: "s5",
      sec: 2.8,
      insertSvg:
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 540 960'><rect width='540' height='960' fill='#172932'/><g id='stamp' opacity='0'><text x='270' y='455' text-anchor='middle' font-size='35'>ปรับคนละ ๕๐๐ บาท</text></g></svg>",
      svgAnim: [
        {
          target: "#stamp",
          prop: "opacity",
          easing: "step",
          keyframes: [
            { at: 0, value: 0 },
            { at: 0.45, value: 1 },
          ],
        },
      ],
      text: "ปรับคนละห้าร้อยบาท",
      show: "ยอดค่าปรับสีแดงปรากฏบนจอมือถือ",
    },
    {
      id: "s6",
      sec: 2.3,
      montage: { bg: "moon", behind: "ฮัส", grade: "bw", radial: 0.65 },
      actor: "hero",
      action: "look-up",
      text: "คืนนั้น พระจันทร์อ้าปาก",
      show: "ปากบนดวงจันทร์อ้ากว้าง ตัวหนังสือถูกหัวผมบังบางส่วน",
      vfxOverlay: [
        { type: "lightning", at: 0.42, anchor: "moon" },
        { type: "speedlines", at: 0.42, anchor: "hero" },
      ],
      events: [{ type: "zoom-punch", at: 0.42, dur: 0.16, sfx: "boom" }],
    },
    {
      id: "s7",
      sec: 1.8,
      scene: "square",
      actor: "chief",
      action: "lower",
      foreground: "ban",
      show: "ผู้ใหญ่บ้านลดป้ายลงช้า ๆ เผยหน้าตาย",
    },
  ],
};

test("beats-v2.schema.json exists and is valid draft/2020-12 JSON", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core", "schemas", "beats-v2.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.properties.version.const, 2);
  assert.ok(Array.isArray(schema.properties.beats.items.oneOf));
  assert.equal(schema.properties.beats.items.oneOf.length, 3);
  assert.ok(schema.properties.beats.items.properties.sec);
  assert.ok(schema.properties.beats.items.properties.show);
  assert.ok(schema.properties.beats.items.properties.foreground);
  assert.ok(schema.properties.beats.items.properties.hits);
  assert.ok(schema.properties.beats.items.properties.crowd);
  assert.ok(schema.properties.beats.items.properties.vfxOverlay);
  assert.ok(schema.properties.beats.items.properties.svgAnim);
  assert.ok(schema.properties.beats.items.properties.events);
});

test("legacy compileBeatSheet path remains intact when version is omitted or !== 2", () => {
  const sb = compileBeatSheet({
    title: "Legacy Story",
    setting: "forest_camp",
    mood: "dread",
    cast: { ton: { character: "char_ton@1.0.0" } },
    beats: [{ text: "เสียงลมแรงพัดผ่านป่าลึกตอนตีสอง", speaker: "ton", emotion: "dread" }],
  });
  assert.equal(sb.version, undefined);
  assert.equal(sb.narrativeMode, "story");
  assert.equal(sb.subtitleStyle, "viral-pop");
  assert.equal(sb.shots[0].id, "s1");
  assert.equal(sb.shots[0].key, "b1");
  assert.equal(sb.shots[0].camera, "wide-establish");
});

test("v2 compileBeatSheet compiles s2, s5, s6, s7 accurately and forwards v2 fields", () => {
  const sb = compileBeatSheet(HUSS_V2);
  assert.equal(sb.version, 2);
  assert.equal(sb.aspect, "9:16");
  assert.equal(sb.seed, 73);
  assert.equal(sb.meta.width, 1080);
  assert.equal(sb.meta.height, 1920);
  assert.deepEqual(sb.assets, HUSS_V2.assets);
  assert.notEqual(sb.assets, HUSS_V2.assets, "assets should be cloned");
  assert.equal(sb.shots.length, 7);

  // s2: scene with narrator default, no forced mouth movement
  const s2 = sb.shots.find((s) => s.id === "s2");
  assert.equal(s2.sec, 2.5);
  assert.equal(s2.show, "ปลายนิ้วชี้ที่คำว่าห้ามฮัส");
  assert.equal(s2.speaker, "narrator");
  assert.equal(s2.foreground, "ban");
  assert.equal(s2.actors[0].cast, "chief");
  assert.equal(s2.actors[0].mouth, "closed");

  // s3: explicit speaker matches actor, hits forwarded
  const s3 = sb.shots.find((s) => s.id === "s3");
  assert.equal(s3.speaker, "hero");
  assert.deepEqual(s3.hits, [0.2, 0.45, 0.7]);
  assert.equal(s3.actors[0].mouth, undefined);

  // s4 & s6: montage has no auto-injected actors or cameraBeats
  const s4 = sb.shots.find((s) => s.id === "s4");
  assert.deepEqual(s4.montage, { bg: "square" });
  assert.deepEqual(s4.crowd, { n: 300, act: "stare" });
  assert.equal(s4.actors, undefined);
  assert.equal(s4.cameraBeats, undefined);

  const s6 = sb.shots.find((s) => s.id === "s6");
  assert.deepEqual(s6.montage, { bg: "moon", behind: "ฮัส", grade: "bw", radial: 0.65 });
  assert.equal(s6.actors, undefined);
  assert.equal(s6.cameraBeats, undefined);
  assert.equal(s6.actor, "hero");
  assert.equal(s6.action, "look-up");
  assert.deepEqual(s6.vfxOverlay, HUSS_V2.beats[5].vfxOverlay);
  assert.deepEqual(s6.events, HUSS_V2.beats[5].events);

  // s5: inline insertSvg + svgAnim, no auto-injected actors or cameraBeats
  const s5 = sb.shots.find((s) => s.id === "s5");
  assert.ok(s5.insertSvg.startsWith("<svg "));
  assert.deepEqual(s5.svgAnim, HUSS_V2.beats[4].svgAnim);
  assert.equal(s5.actors, undefined);
  assert.equal(s5.cameraBeats, undefined);

  // s7: silent beat keeps empty text, silent: true, no speaker
  const s7 = sb.shots.find((s) => s.id === "s7");
  assert.equal(s7.t, "");
  assert.equal(s7.silent, true);
  assert.equal(s7.speaker, undefined);
  assert.equal(s7.sec, 1.8);
  assert.equal(s7.actors[0].mouth, "closed");
});

test("v2 rejects beat with missing or multiple of scene | montage | insertSvg", () => {
  assert.throws(
    () =>
      compileBeatSheet({
        version: 2,
        title: "Bad",
        aspect: "9:16",
        seed: 1,
        assets: {},
        beats: [{ id: "s1", sec: 1, show: "nothing" }],
      }),
    /exactly one of scene, montage, or insertSvg/
  );
  assert.throws(
    () =>
      compileBeatSheet({
        version: 2,
        title: "Bad",
        aspect: "9:16",
        seed: 1,
        assets: { a: "set/a" },
        beats: [{ id: "s1", sec: 1, show: "both", scene: "a", montage: { bg: "a" } }],
      }),
    /exactly one of scene, montage, or insertSvg/
  );
});

test("shot-timeline preserves silent beat duration sec with empty words", () => {
  const sb = compileBeatSheet({
    version: 2,
    title: "Silent Timeline",
    aspect: "9:16",
    seed: 5,
    assets: { square: "set/square", chief: "cast/chief" },
    beats: [
      { id: "s1", sec: 2.0, scene: "square", text: "เปิดเรื่อง", show: "opening" },
      { id: "s2", sec: 1.8, scene: "square", actor: "chief", action: "lower", show: "silent hold" },
      { id: "s3", sec: 2.2, scene: "square", text: "จบเรื่อง", show: "closing" },
    ],
  });

  // No TTS chunks yet (pure v2 pre-TTS animatic)
  const windowsNoTiming = buildShotWindows(sb, { duration: 0, chunks: [] });
  assert.equal(windowsNoTiming.length, 3);
  assert.equal(windowsNoTiming[0].windowStart, 0);
  assert.equal(windowsNoTiming[0].windowEnd, 2.0);
  assert.equal(windowsNoTiming[1].windowStart, 2.0);
  assert.equal(windowsNoTiming[1].windowEnd, 3.8);
  assert.deepEqual(windowsNoTiming[1].chunk.words, []);
  assert.equal(windowsNoTiming[2].windowStart, 3.8);
  assert.equal(windowsNoTiming[2].windowEnd, 6.0);

  const atSilent = resolveShotAtTime(2.9, sb, { duration: 6.0, chunks: [] }, windowsNoTiming);
  assert.equal(atSilent.shot.id, "s2");
  assert.deepEqual(atSilent.chunk.words, []);

  // Mixed TTS chunks where silent shot s2 has no chunk
  const mixedTiming = {
    duration: 6.0,
    chunks: [
      { key: "s1", shotId: "s1", start: 0.0, end: 2.0, words: [{ w: "เปิด", s: 0.0, e: 0.8 }] },
      { key: "s3", shotId: "s3", start: 3.8, end: 6.0, words: [{ w: "จบ", s: 3.8, e: 4.5 }] },
    ],
  };
  const windowsMixed = buildShotWindows(sb, mixedTiming);
  assert.equal(windowsMixed[1].windowStart, 2.0);
  assert.equal(windowsMixed[1].windowEnd, 3.8);
  assert.deepEqual(windowsMixed[1].chunk.words, []);
  assert.equal(windowsMixed[2].chunk.key, "s3");
});

test("sfx bridge converts shot.events[].sfx at start + at * (end - start) and deduplicates", () => {
  const sb = {
    style: "2din3dland",
    shots: [
      {
        id: "s1",
        key: "s1",
        t: "test",
        events: [
          { type: "zoom-punch", at: 0.5, dur: 0.16, sfx: "boom" },
          { type: "flash", at: 0.5, dur: 0.08, sfx: "boom" }, // duplicate id at same timestamp
          { type: "light-dip", at: 0.25, dur: 0.1, sfx: "sting|L*0.5" },
        ],
      },
    ],
  };
  const timing = {
    duration: 4.0,
    chunks: [{ key: "s1", shotId: "s1", start: 1.0, end: 3.0, words: [] }],
  };
  const windows = buildShotWindows(sb, timing);
  // windowStart = 0, windowEnd = 4.0 -> dur = 4.0
  const cues = resolveSfxCues(sb, timing, windows);
  const boomCues = cues.filter((c) => c.name === "boom");
  const stingCues = cues.filter((c) => c.name === "sting");

  assert.equal(boomCues.length, 1, "duplicate boom at same timestamp must be deduped");
  assert.equal(boomCues[0].t, 2.0);
  assert.equal(stingCues.length, 1);
  assert.equal(stingCues[0].t, 1.0);
  assert.equal(stingCues[0].pan, -0.7);
});
