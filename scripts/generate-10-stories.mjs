/**
 * Generates 10 distinct genre Roblox-style 3D storyboards, locks their catalog assets,
 * creates deterministic timing.json, and validates schema + composition/occlusion rules.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAssetCatalog, buildAssetLock } from "../core/assets/catalog-node.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { checkComposition } from "../core/qa/composition.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const catalog = loadAssetCatalog(ROOT);

const BASE_VOICE = { provider: "edge", id: "th-TH-PremwadeeNeural", rateCharsPerSec: 14.4, pitch: "+0Hz" };
const BASE_META = (title) => ({ title, fps: 30, width: 1080, height: 1920 });

const STORIES = [
  {
    slug: "story-01-home-morning",
    title: "เช้าวันใหม่ที่บ้าน",
    mood: "warm",
    seed: 101,
    cast: {
      mint: { character: "char_mint@1.0.0", outfit: "outfit_casual_hoodie@1.0.0" },
      nong: { character: "char_nong@1.0.0", outfit: "outfit_student_boy@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "น้องรีบ [เดินเข้าห้อง] เตรียมไปโรงเรียน", scene: "living_room", mood: "warm", lighting: "studio-key", camera: "slow-push",
        actors: [
          { cast: "mint", x: -0.58, pose: "waving", talking: true },
          { cast: "nong", x: 0.56, action: "walk_in", enterFrom: "right", talking: false },
        ],
        props: [{ asset: "prop_sofa@1.0.0", at: "center" }, { asset: "prop_lamp@1.0.0", at: "right" }],
      },
      {
        id: "s2", key: "b2", t: "สองพี่น้อง [นั่งคุย] วางแผนวันหยุดด้วยกัน", scene: "living_room", mood: "calm", lighting: "warm_desk", camera: "pull-back",
        actors: [
          { cast: "mint", x: -0.55, action: "sit_talk", lookAt: "right", talking: true },
          { cast: "nong", x: 0.55, action: "sit_talk", lookAt: "left", talking: false },
        ],
        props: [{ asset: "prop_sofa@1.0.0", at: "center" }, { asset: "prop_lamp@1.0.0", at: "left" }],
      },
    ],
  },
  {
    slug: "story-02-school-quiz",
    title: "ห้องเรียนตอบคำถาม",
    mood: "clinical",
    seed: 102,
    cast: {
      teacher: { character: "char_ploy@1.0.0", outfit: "outfit_teacher@1.0.0" },
      student: { character: "char_nong@1.0.0", outfit: "outfit_student_boy@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "คุณครูชี้ [กระดานดำ] ตั้งโจทย์คณิตวันนี้", scene: "classroom", mood: "clinical", lighting: "studio-key", camera: "slow-push",
        actors: [
          { cast: "teacher", x: -0.58, pose: "pointing", talking: true },
          { cast: "student", x: 0.56, action: "look_at", lookAt: "left", talking: false },
        ],
        props: [{ asset: "prop_blackboard@1.0.0", at: "center" }, { asset: "prop_school_desk@1.0.0", at: "right" }],
      },
      {
        id: "s2", key: "b2", t: "นักเรียน [หยิบหนังสือ] ขึ้นมาตอบอย่างมั่นใจ", scene: "classroom", mood: "playful", lighting: "studio-key", camera: "static",
        actors: [
          { cast: "teacher", x: -0.58, pose: "cheering", talking: false },
          { cast: "student", x: 0.56, action: "pick_up", hold: "book", talking: true },
        ],
        props: [{ asset: "prop_blackboard@1.0.0", at: "center" }, { asset: "prop_school_desk@1.0.0", at: "right" }],
      },
    ],
  },
  {
    slug: "story-03-cafe-order",
    title: "ร้านกาแฟยามเช้า",
    mood: "warm",
    seed: 103,
    cast: {
      barista: { character: "char_mint@1.0.0", outfit: "outfit_barista@1.0.0" },
      customer: { character: "char_ton@1.0.0", outfit: "outfit_street_jacket@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "บาริสต้า [ส่งแก้วกาแฟ] หอมกรุ่นให้ลูกค้า", scene: "cafe_shop", mood: "warm", lighting: "studio-key", effects: ["warm-dust"], camera: "slow-push",
        actors: [
          { cast: "barista", x: -0.58, action: "hand_over", hold: "coffee_cup", talking: true },
          { cast: "customer", x: 0.58, action: "look_at", lookAt: "left", talking: false },
        ],
        props: [
          { asset: "prop_counter@1.0.0", at: "center" },
          { asset: "prop_coffee_machine@1.0.0", at: "left", y: 0.98 },
          { asset: "prop_cash_register@1.0.0", at: "right", y: 0.98 },
        ],
      },
      {
        id: "s2", key: "b2", t: "ลูกค้ายิ้ม [ถือแก้วกาแฟ] พร้อมเริ่มวันใหม่", scene: "cafe_shop", mood: "warm", lighting: "sunset", camera: "pull-back",
        actors: [
          { cast: "barista", x: -0.58, pose: "waving", talking: false },
          { cast: "customer", x: 0.58, action: "hold", hold: "coffee_cup", talking: true },
        ],
        props: [{ asset: "prop_counter@1.0.0", at: "center" }, { asset: "prop_coffee_machine@1.0.0", at: "left", y: 0.98 }],
      },
    ],
  },
  {
    slug: "story-04-hospital-checkup",
    title: "ตรวจสุขภาพที่โรงพยาบาล",
    mood: "clinical",
    seed: 104,
    cast: {
      doctor: { character: "char_boss@1.0.0", outfit: "outfit_doctor@1.0.0" },
      nurse: { character: "char_ploy@1.0.0", outfit: "outfit_nurse@1.0.0" },
      patient: { character: "char_nong@1.0.0", outfit: "outfit_sport_tee@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "คุณหมอ [ถือชาร์ตตรวจ] อธิบายผลกับคนไข้ตัวน้อย", scene: "hospital_room", mood: "clinical", lighting: "studio-key", camera: "slow-push",
        actors: [
          { cast: "doctor", x: -0.78, action: "hold", hold: "clipboard", talking: true },
          { cast: "patient", x: 0.0, action: "sit_talk", talking: false },
          { cast: "nurse", x: 0.78, pose: "waving", talking: false },
        ],
        props: [
          { asset: "prop_hospital_bed@1.0.0", at: "center" },
          { asset: "prop_iv_stand@1.0.0", at: "left" },
          { asset: "prop_medical_cart@1.0.0", at: "right" },
        ],
      },
      {
        id: "s2", key: "b2", t: "ผลตรวจแข็งแรง [หายห่วง] ทุกคนดีใจ", scene: "hospital_room", mood: "calm", lighting: "studio-key", camera: "pull-back",
        actors: [
          { cast: "doctor", x: -0.78, pose: "pointing", talking: false },
          { cast: "patient", x: 0.0, pose: "cheering", talking: true },
          { cast: "nurse", x: 0.78, pose: "cheering", talking: false },
        ],
        props: [{ asset: "prop_hospital_bed@1.0.0", at: "center" }, { asset: "prop_iv_stand@1.0.0", at: "left" }],
      },
    ],
  },
  {
    slug: "story-05-detective-clue",
    title: "ห้องสืบสวนคดีปริศนา",
    mood: "hollow",
    seed: 105,
    cast: {
      detective: { character: "char_uncle@1.0.0", outfit: "outfit_detective_trench@1.0.0" },
      partner: { character: "char_mint@1.0.0", outfit: "outfit_detective_coat@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "สารวัตรลุง [ส่องแว่นขยาย] ตรวจเบาะแสบนบอร์ด", scene: "detective_office", mood: "hollow", lighting: "candle", effects: ["warm-dust"], camera: "slow-push",
        actors: [
          { cast: "detective", x: -0.58, action: "hold", hold: "magnifier", lookAt: "right", talking: true },
          { cast: "partner", x: 0.58, pose: "thinking", talking: false },
        ],
        props: [{ asset: "prop_evidence_board@1.0.0", at: "center" }, { asset: "prop_filing_cabinet@1.0.0", at: "right" }],
      },
      {
        id: "s2", key: "b2", t: "ทั้งคู่ [หันมอง] เจอจุดเชื่อมโยงสำคัญของคดี", scene: "detective_office", mood: "dread", lighting: "moonlight", camera: "jolt",
        actors: [
          { cast: "detective", x: -0.58, pose: "pointing", hold: "magnifier", talking: false },
          { cast: "partner", x: 0.58, action: "look_at", lookAt: "left", talking: true },
        ],
        props: [{ asset: "prop_evidence_board@1.0.0", at: "center" }, { asset: "prop_filing_cabinet@1.0.0", at: "right" }],
      },
    ],
  },
  {
    slug: "story-06-night-door",
    title: "ประตูทางเดินยามค่ำ",
    mood: "dread",
    seed: 106,
    cast: {
      explorer: { character: "char_ton@1.0.0", outfit: "outfit_detective_coat@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "ต้นถือไฟฉายค่อยๆ [เปิดประตู] ที่ปลายทางเดิน", scene: "corridor", mood: "dread", lighting: "moonlight", effects: ["fog-heavy"], camera: "slow-push",
        actors: [{ cast: "explorer", x: -0.45, action: "open_door", hold: "flashlight", talking: true }],
        props: [{ asset: "prop_interactive_door@1.0.0", x: 0.45, z: -0.5 }],
      },
      {
        id: "s2", key: "b2", t: "ไฟกระพริบ [ตกใจ] เงาปริศนาข้างหน้า", scene: "corridor", mood: "dread", lighting: "flicker", camera: "jolt",
        actors: [{ cast: "explorer", x: 0.0, pose: "shocked", hold: "flashlight", talking: true }],
        props: [{ asset: "prop_interactive_door@1.0.0", x: 0.0, z: -1.4 }],
      },
    ],
  },
  {
    slug: "story-07-chef-kitchen",
    title: "ครัวเชฟจอมป่วน",
    mood: "warm",
    seed: 107,
    cast: {
      chef: { character: "char_boss@1.0.0", outfit: "outfit_chef@1.0.0" },
      helper: { character: "char_ploy@1.0.0", outfit: "outfit_cafe_dress@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "เชฟบอส [ถือกระทะ] โชว์เมนูเด็ดประจำร้าน", scene: "kitchen", mood: "warm", lighting: "studio-key", camera: "slow-push",
        actors: [
          { cast: "chef", x: -0.58, action: "hold", hold: "frying_pan", talking: true },
          { cast: "helper", x: 0.58, action: "look_at", lookAt: "left", talking: false },
        ],
        props: [{ asset: "prop_counter@1.0.0", at: "center" }],
      },
      {
        id: "s2", key: "b2", t: "หอมอร่อยจน [เฮลั่นครัว] พร้อมเสิร์ฟแล้ว", scene: "kitchen", mood: "playful", lighting: "studio-key", effects: ["sparkles"], camera: "pull-back",
        actors: [
          { cast: "chef", x: -0.58, pose: "cheering", hold: "frying_pan", talking: false },
          { cast: "helper", x: 0.58, pose: "cheering", talking: true },
        ],
        props: [{ asset: "prop_counter@1.0.0", at: "center" }],
      },
    ],
  },
  {
    slug: "story-08-police-street",
    title: "ตำรวจช่วยคืนกุญแจ",
    mood: "calm",
    seed: 108,
    cast: {
      police: { character: "char_boss@1.0.0", outfit: "outfit_police@1.0.0" },
      citizen: { character: "char_ton@1.0.0", outfit: "outfit_sport_tee@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "คุณตำรวจ [เดินเข้ามา] บนถนนยามฝนโปรย", scene: "street", mood: "hollow", lighting: "moonlight", effects: ["rain"], camera: "slow-push",
        actors: [
          { cast: "police", x: -0.58, action: "walk_in", enterFrom: "left", hold: "key", talking: true },
          { cast: "citizen", x: 0.58, pose: "sad", talking: false },
        ],
        props: [{ asset: "prop_house@1.0.0", at: "center" }, { asset: "prop_streetlamp@1.0.0", at: "right" }],
      },
      {
        id: "s2", key: "b2", t: "ส่งคืน [กุญแจรถ] ที่ทำหล่นไว้เรียบร้อย", scene: "street", mood: "warm", lighting: "sunset", camera: "pull-back",
        actors: [
          { cast: "police", x: -0.58, action: "hand_over", hold: "key", talking: false },
          { cast: "citizen", x: 0.58, pose: "cheering", talking: true },
        ],
        props: [{ asset: "prop_house@1.0.0", at: "center" }, { asset: "prop_car@1.0.0", at: "left", z: -1.1, facing: "right" }],
      },
    ],
  },
  {
    slug: "story-09-rooftop-talk",
    title: "คุยเปิดใจบนดาดฟ้า",
    mood: "hollow",
    seed: 109,
    cast: {
      mint: { character: "char_mint@1.0.0", outfit: "outfit_casual_hoodie@1.0.0" },
      ploy: { character: "char_ploy@1.0.0", outfit: "outfit_school_uniform@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "พลอยนั่ง [เศร้าใจ] บนดาดฟ้าใต้แสงจันทร์", scene: "rooftop", mood: "hollow", lighting: "moonlight", camera: "slow-push",
        actors: [
          { cast: "mint", x: -0.56, action: "look_at", lookAt: "right", talking: true },
          { cast: "ploy", x: 0.56, pose: "sad", talking: false },
        ],
        props: [{ asset: "prop_bench@1.0.0", at: "center", z: -0.4 }, { asset: "prop_building@1.0.0", at: "right", scale: 0.8 }],
      },
      {
        id: "s2", key: "b2", t: "มินท์ให้กำลังใจจน [กลับมายิ้ม] อีกครั้ง", scene: "rooftop", mood: "playful", lighting: "neon-rim", effects: ["sparkles"], camera: "orbit",
        actors: [
          { cast: "mint", x: -0.56, action: "sit_talk", talking: true },
          { cast: "ploy", x: 0.56, pose: "cheering", talking: false },
        ],
        props: [{ asset: "prop_bench@1.0.0", at: "center", z: -0.4 }, { asset: "prop_building@1.0.0", at: "right", scale: 0.8 }],
      },
    ],
  },
  {
    slug: "story-10-square-festival",
    title: "งานเทศกาลสามเกลอ",
    mood: "playful",
    seed: 110,
    cast: {
      mint: { character: "char_mint@1.0.0", outfit: "outfit_cafe_dress@1.0.0" },
      nong: { character: "char_nong@1.0.0", outfit: "outfit_sport_tee@1.0.0" },
      ton: { character: "char_ton@1.0.0", outfit: "outfit_street_jacket@1.0.0" },
    },
    shots: [
      {
        id: "s1", key: "b1", t: "สามเพื่อนซี้รวมตัว [ลานเทศกาล] ทำคนละท่า", scene: "town_square", mood: "warm", lighting: "sunset", effects: ["warm-dust"], camera: "slow-push",
        actors: [
          { cast: "mint", x: -0.78, pose: "waving", talking: true },
          { cast: "nong", x: 0.0, action: "hand_over", hold: "gift_box", talking: false },
          { cast: "ton", x: 0.78, pose: "cheering", talking: false },
        ],
        props: [
          { asset: "prop_shopfront@1.0.0", at: "center" },
          { asset: "prop_tree@1.0.0", at: "left" },
          { asset: "prop_vending_machine@1.0.0", at: "right" },
        ],
      },
      {
        id: "s2", key: "b2", t: "ฉลองค่ำคืน [เทศกาลแสงไฟ] อย่างมีความสุข", scene: "town_square", mood: "playful", lighting: "neon-rim", effects: ["sparkles"], camera: "orbit",
        actors: [
          { cast: "mint", x: -0.78, pose: "cheering", talking: false },
          { cast: "nong", x: 0.0, action: "hold", hold: "gift_box", talking: true },
          { cast: "ton", x: 0.78, pose: "waving", talking: false },
        ],
        props: [{ asset: "prop_shopfront@1.0.0", at: "center" }, { asset: "prop_vending_machine@1.0.0", at: "right" }],
      },
    ],
  },
];

const summary = [];
let failed = 0;

for (const st of STORIES) {
  const dir = path.join(ROOT, "projects", st.slug);
  fs.mkdirSync(dir, { recursive: true });
  const sb = {
    meta: BASE_META(st.title),
    style: "3d-diorama",
    mood: st.mood,
    seed: st.seed,
    voice: BASE_VOICE,
    music: { mood: "calm", level: 0.14, hushPauseSec: 1.5 },
    cast: st.cast,
    shots: st.shots,
  };
  sb.assetLock = buildAssetLock(sb, catalog);

  const sbPath = path.join(dir, "storyboard.json");
  fs.writeFileSync(sbPath, JSON.stringify(sb, null, 2) + "\n", "utf8");

  // Deterministic 2-shot timing (3.4s total -> 102 frames @ 30fps) so 10-story batch renders quickly & cleanly
  const timing = {
    duration: 3.4,
    tempo: 1.0,
    chunks: [
      { key: "b1", shotId: "s1", start: 0.2, end: 1.6, words: [] },
      { key: "b2", shotId: "s2", start: 1.85, end: 3.2, words: [] },
    ],
    hushWindows: [],
  };
  fs.writeFileSync(path.join(dir, "timing.json"), JSON.stringify(timing, null, 2) + "\n", "utf8");

  const v = validateStoryboard(sbPath, { engineRoot: ROOT });
  const comp = checkComposition(sb, { engineRoot: ROOT, catalog });
  if (!v.ok || !comp.ok) failed++;
  summary.push({
    slug: st.slug,
    valid: v.ok,
    compOk: comp.ok,
    lockedAssets: Object.keys(sb.assetLock.assets).length,
    errors: v.errors,
    compViolations: comp.violations,
    compWarnings: comp.warnings,
  });
}

console.log(JSON.stringify({ total: summary.length, failed, stories: summary }, null, 2));
if (failed > 0) process.exit(1);
