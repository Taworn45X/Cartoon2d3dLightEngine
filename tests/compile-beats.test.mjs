import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compileBeatSheet, mapEmotionToActing } from "../core/director/compile-beats.mjs";
import { buildTemplateStoryboard, VALID_TEMPLATES } from "../core/templates.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

const WHITE_HUD_FIELDS = [
  "statCard",
  "rankCard",
  "stampGrid",
  "compareCard",
  "meters",
  "factToast",
  "contextHud",
];

const PEAK_CAMERAS = new Set(["dutch-left", "extreme-close-up", "low-angle-hero"]);

const CAMPFIRE_BEATS = {
  title: "เงารอบกองไฟ",
  setting: "forest_camp",
  mood: "dread",
  lighting: "campfire-moon",
  cast: {
    ton: { character: "char_ton@1.0.0", outfit: "outfit_street_jacket@1.0.0" },
    ploy: { character: "char_ploy@1.0.0", outfit: "outfit_cafe_dress@1.0.0" },
    beam: { character: "char_mint@1.0.0", outfit: "outfit_barista@1.0.0" },
  },
  beats: [
    {
      text: "กลางป่าลึกตีสอง ลมหนาวพัดผ่านกองไฟจนเปลวไฟสั่นไหวผิดปกติรอบเต็นท์ทั้งสามหลัง",
      speaker: "ton",
      emotion: "dread",
    },
    {
      text: "ทุกคนได้ยินเสียงนั้นไหม มันเหมือนเสียงใครกำลังลากรองเท้าผ่านใบไม้แห้งเข้ามาเรื่อยๆ เลยนะ",
      speaker: "ploy",
      emotion: "nervous",
    },
    {
      text: "บีมนี่เธอแกล้งเดินไปรอบเต็นท์หรือเปล่า อย่ามาล้อเล่นเวลานี้ได้ไหมคนกำลังขวัญเสียอยู่",
      speaker: "ton",
      emotion: "angry",
    },
    {
      text: "ฉันนั่งนิ่งอยู่ตรงนี้ตลอดไม่ได้ขยับเลยนะ แต่เมื่อกี้เห็นแสงไฟฉายวูบอยู่หลังต้นสนโน่น",
      speaker: "beam",
      emotion: "scared",
      propSvg: "assets/props/lantern.svg",
    },
    {
      text: "หยุดพูดแล้วมองไปที่แนวป่าด้านซ้ายมือสิ มีร่างคนยืนก้มหน้ามองพวกเราอยู่ไม่ไกลเลย!",
      speaker: "ploy",
      emotion: "shock",
      emphasis: "peak",
    },
    {
      text: "มันไม่ยอมขยับเลยนะ ไฟกองนี้เริ่มหรี่ลงแล้ว รีบเติมฟืนเข้ากองเดี๋ยวนี้ก่อนมันจะดับสนิท!",
      speaker: "ton",
      emotion: "nervous",
    },
    {
      text: "เดี๋ยวก่อน... ทำไมรองเท้าข้างเต็นท์ของต้นถึงถูกย้ายมากองรวมกันอยู่หน้ากองไฟแบบนี้ล่ะ!",
      speaker: "beam",
      emotion: "shock",
      propSvg: { svg: "assets/props/boot.svg", at: "right", motion: "wobble" },
    },
    {
      text: "ใครก็ได้อย่าหันหลังไปมองทางแม่น้ำนะ เสียงฝีเท้ามันเดินอ้อมมาหยุดอยู่ข้างหลังพวกเราแล้ว!",
      speaker: "ploy",
      emotion: "dread",
      emphasis: "peak",
    },
    {
      text: "วิ่ง! ทิ้งกระเป๋าไว้ตรงนี้แหละ รีบขึ้นไปที่รถกระบะบนเนินเขาก่อนมันจะคว้าตัวใครไว้ทัน!",
      speaker: "ton",
      emotion: "angry",
      action: "run",
      emphasis: "peak",
    },
    {
      text: "พอกลับมาถึงรถแล้วมองลงไป กองไฟดับสนิท... แต่หน้าเต็นท์กลับมีคนจุดไฟฉายส่องขึ้นมา",
      speaker: "beam",
      emotion: "dread",
    },
  ],
};

test("compileBeatSheet compiles 10-beat campfire story with >=16 cuts, no repeats, viral-pop, and no white HUD", () => {
  const sb = compileBeatSheet(CAMPFIRE_BEATS);

  assert.equal(sb.style, "2din3dland");
  assert.equal(sb.mood, "dread");
  assert.equal(sb.narrativeMode, "story");
  assert.equal(sb.subtitleStyle, "viral-pop");
  assert.equal(sb.shots.length, 10);
  assert.equal(sb.shots[0].camera, "wide-establish");

  // Deterministic
  assert.deepEqual(sb, compileBeatSheet(CAMPFIRE_BEATS));

  let effectiveCuts = 0;
  for (let i = 0; i < sb.shots.length; i++) {
    const shot = sb.shots[i];
    if (i > 0) {
      assert.notEqual(
        shot.camera,
        sb.shots[i - 1].camera,
        `Shot ${i + 1} repeated camera "${shot.camera}"`
      );
    }
    effectiveCuts += 1 + (Array.isArray(shot.cameraBeats) ? shot.cameraBeats.length : 0);

    for (const hudField of WHITE_HUD_FIELDS) {
      assert.equal(shot[hudField], undefined, `Shot ${shot.id} must not include white HUD field "${hudField}"`);
    }
  }

  assert.ok(effectiveCuts >= 16, `Expected >= 16 effective camera cuts, got ${effectiveCuts}`);

  // Peak tension beats use peak cameras
  assert.ok(PEAK_CAMERAS.has(sb.shots[4].camera), `Expected peak camera on shot 5, got ${sb.shots[4].camera}`);
  assert.ok(PEAK_CAMERAS.has(sb.shots[7].camera), `Expected peak camera on shot 8, got ${sb.shots[7].camera}`);
  assert.ok(PEAK_CAMERAS.has(sb.shots[8].camera), `Expected peak camera on shot 9, got ${sb.shots[8].camera}`);

  // propSvg attached cleanly (string and object forms)
  assert.equal(sb.shots[3].props[0].svg, "assets/props/lantern.svg");
  assert.equal(sb.shots[6].props[0].svg, "assets/props/boot.svg");
  assert.equal(sb.shots[6].props[0].motion, "wobble");

  // Emotion -> acting & decal mappings on speaking actors
  const angryActor = sb.shots[2].actors.find((a) => a.cast === "ton");
  assert.equal(angryActor.expression, "angry");
  assert.equal(angryActor.indicator, "anger_vein");
  assert.equal(angryActor.leanDeg, 8);

  const nervousActor = sb.shots[1].actors.find((a) => a.cast === "ploy");
  assert.equal(nervousActor.indicator, "sweat_drops");
  assert.equal(nervousActor.shoulderShrug, 0.5);

  const scaredActor = sb.shots[3].actors.find((a) => a.cast === "beam");
  assert.equal(scaredActor.indicator, "sweat_drops");
  assert.equal(scaredActor.shoulderShrug, 0.5);

  const shockActor = sb.shots[4].actors.find((a) => a.cast === "ploy");
  assert.equal(shockActor.indicator, "shock_lines");

  const dreadActor = sb.shots[0].actors.find((a) => a.cast === "ton");
  assert.equal(dreadActor.indicator, "gloom_lines");
});

test("mapEmotionToActing maps core cinematic emotions accurately", () => {
  assert.deepEqual(mapEmotionToActing("angry"), { expression: "angry", indicator: "anger_vein", leanDeg: 8 });
  assert.deepEqual(mapEmotionToActing("nervous"), { expression: "scared", indicator: "sweat_drops", shoulderShrug: 0.5 });
  assert.deepEqual(mapEmotionToActing("scared"), { expression: "scared", indicator: "sweat_drops", shoulderShrug: 0.5 });
  assert.deepEqual(mapEmotionToActing("shock"), { expression: "shock", indicator: "shock_lines" });
  assert.deepEqual(mapEmotionToActing("dread"), { expression: "scared", indicator: "gloom_lines" });
});

test("cinematic_story template uses campfire-moon, ots_dialogue, viral-pop, and narrativeMode story", () => {
  assert.ok(VALID_TEMPLATES.includes("cinematic_story"));
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ENGINE_ROOT, "styles", "2din3dland", "manifest.json"), "utf8")
  );
  const sb = buildTemplateStoryboard({
    slug: "campfire-demo",
    style: "2din3dland",
    manifest,
    template: "cinematic_story",
  });
  assert.equal(sb.narrativeMode, "story");
  assert.equal(sb.subtitleStyle, "viral-pop");
  assert.ok(sb.shots.some((s) => s.lighting === "campfire-moon"));
  assert.ok(sb.shots.some((s) => s.staging === "ots_dialogue"));
});

test("CLI compile-beats writes compiled storyboard JSON", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "le-compile-beats-"));
  const beatsFile = path.join(tmpDir, "beats.json");
  const outFile = path.join(tmpDir, "storyboard.json");
  fs.writeFileSync(beatsFile, JSON.stringify(CAMPFIRE_BEATS, null, 2), "utf8");

  try {
    const output = execFileSync(
      process.execPath,
      [path.join(ENGINE_ROOT, "core", "cli.mjs"), "compile-beats", beatsFile, "--out", outFile],
      { encoding: "utf8" }
    );
    assert.match(output, /Compiled:/);
    const written = JSON.parse(fs.readFileSync(outFile, "utf8"));
    assert.equal(written.narrativeMode, "story");
    assert.equal(written.subtitleStyle, "viral-pop");
    assert.equal(written.shots.length, 10);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("compileBeatSheet forwards hudMode, screenMode, insertSvg, insertMotion, insertSfxText", () => {
  const screenMode = { type: "cctv", peopleCount: 0, label: "CAM-01" };
  const insertSfxText = { text: "ติ๊ก…", x: 82, y: 12 };
  const sb = compileBeatSheet({
    title: "Test Insert Forwarding",
    setting: "convenience_store",
    mood: "dread",
    lighting: "night-fluorescent",
    hudMode: "minimal",
    cast: {
      clerk: { character: "char_ton@1.0.0" },
    },
    beats: [
      {
        text: "ตีสามสิบเจ็ดนาที ร้านสะดวกซื้อเงียบสนิทจนได้ยินเสียงคอมเพรสเซอร์ตู้แช่",
        screenMode,
        emotion: "dread",
      },
      {
        text: "บนเคาน์เตอร์มีกระดาษโน้ตเก่าๆ วางทับไว้ด้วยกฎข้อเดียวที่ไม่ควรฝ่าฝืน",
        camera: "insert",
        insertSvg: "assets/svg/note-rule.svg",
        insertMotion: "slow-push",
        insertSfxText,
        emotion: "dread",
      },
    ],
  });

  assert.equal(sb.hudMode, "minimal");
  assert.deepEqual(sb.shots[0].screenMode, screenMode);
  assert.notEqual(sb.shots[0].screenMode, screenMode, "screenMode should be cloned");
  assert.equal(sb.shots[1].insertSvg, "assets/svg/note-rule.svg");
  assert.equal(sb.shots[1].insertMotion, "slow-push");
  assert.deepEqual(sb.shots[1].insertSfxText, insertSfxText);
  assert.notEqual(sb.shots[1].insertSfxText, insertSfxText, "insertSfxText should be cloned");
});

test("compileBeatSheet defaults shot.speaker to narrator in story mode and keeps explicit speaker", () => {
  const sb = compileBeatSheet({
    title: "Narrator Default Test",
    setting: "forest_camp",
    mood: "dread",
    cast: {
      ton: { character: "char_ton@1.0.0" },
    },
    beats: [
      { text: "เสียงฝีเท้าดังขึ้นเบาๆ ข้างหน้าต่างโดยไม่มีใครพูดอะไรเลย" },
      { text: "ใครอยู่ตรงนั้น ออกมาเดี๋ยวนี้นะ!", speaker: "ton", emotion: "angry" },
    ],
  });

  assert.equal(sb.narrativeMode, "story");
  assert.equal(sb.shots[0].speaker, "narrator");
  assert.equal(sb.shots[1].speaker, "ton");
});

test("compileBeatSheet does not auto-inject cameraBeats onto insert or insertSvg shots", () => {
  const longText =
    "นี่คือประโยคเล่าเรื่องที่ยาวมากพอที่จะทำให้ระบบคอมไพล์ปกติสร้างการตัดกล้องอัตโนมัติในช็อตนี้ได้อย่างแน่นอน";
  const sb = compileBeatSheet({
    title: "Insert CameraBeats Guard",
    setting: "convenience_store",
    mood: "dread",
    cast: {
      clerk: { character: "char_ton@1.0.0" },
    },
    beats: [
      { text: longText, camera: "wide-establish" },
      { text: longText, camera: "insert" },
      { text: longText, camera: "extreme-close-up", insertSvg: "assets/svg/receipt.svg" },
    ],
  });

  assert.ok(Array.isArray(sb.shots[0].cameraBeats) && sb.shots[0].cameraBeats.length > 0);
  assert.equal(sb.shots[1].cameraBeats, undefined);
  assert.equal(sb.shots[2].cameraBeats, undefined);
});

test("compileBeatSheet defaults voice.provider to omnivoice with id narrator_male", () => {
  const sb = compileBeatSheet({
    title: "Voice Default Test",
    setting: "forest_camp",
    mood: "dread",
    beats: [{ text: "ทดสอบเสียงพากย์เริ่มต้น" }],
  });

  assert.equal(sb.voice.provider, "omnivoice");
  assert.equal(sb.voice.id, "narrator_male");
});

test("compileBeatSheet forwards and clones events and svgAnim", () => {
  const events = [
    { at: 0.22, type: "light-dip", dur: 0.08, intensity: 0.8 },
    { at: 0.74, type: "spot-pulse", x: 52, y: 42, radius: 42, color: "#93c5fd" },
  ];
  const svgAnim = [
    {
      target: "#buyer-reveal",
      prop: "opacity",
      easing: "step",
      keyframes: [
        { at: 0, value: 0 },
        { at: 0.52, value: 1 },
      ],
    },
  ];
  const sb = compileBeatSheet({
    title: "Events And SvgAnim Forwarding",
    setting: "convenience_store",
    mood: "dread",
    beats: [
      { text: "ไฟตู้แช่กะพริบสามครั้ง", events },
      { text: "ใบเสร็จปริ้นต์ออกมาเอง", camera: "insert", insertSvg: "assets/svg/receipt.svg", svgAnim },
    ],
  });

  assert.deepEqual(sb.shots[0].events, events);
  assert.notEqual(sb.shots[0].events, events, "events should be cloned");
  assert.notEqual(sb.shots[0].events[0], events[0], "event items should be cloned");
  assert.deepEqual(sb.shots[1].svgAnim, svgAnim);
  assert.notEqual(sb.shots[1].svgAnim, svgAnim, "svgAnim should be cloned");
  assert.notEqual(sb.shots[1].svgAnim[0], svgAnim[0], "svgAnim items should be cloned");
});
