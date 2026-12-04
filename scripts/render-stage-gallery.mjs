/**
 * Fast 14-stage visual QA gallery renderer (1 frame per new stage -> tiled contact sheet).
 * Runs inside Docker with SwiftShader Playwright + ffmpeg.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { startStaticServer, launchSwiftShaderBrowser, ENGINE_ROOT } from "../core/render/browser-pipe.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

const NEW_STAGES = [
  { scene: "bedroom", mood: "warm", lighting: "warm_desk", actor: "char_mint@1.0.0", outfit: "outfit_casual_hoodie@1.0.0", pose: "waving", label: "bedroom (ห้องนอน)" },
  { scene: "bathroom", mood: "clinical", lighting: "studio-key", actor: "char_ploy@1.0.0", outfit: "outfit_cafe_dress@1.0.0", pose: "idle", label: "bathroom (ห้องน้ำ)" },
  { scene: "attic", mood: "hollow", lighting: "candle", actor: "char_ton@1.0.0", outfit: "outfit_detective_coat@1.0.0", pose: "thinking", hold: "flashlight", label: "attic (ห้องใต้หลังคา)" },
  { scene: "basement", mood: "dread", lighting: "moonlight", actor: "char_ton@1.0.0", outfit: "outfit_detective_coat@1.0.0", pose: "shocked", hold: "flashlight", label: "basement (ห้องใต้ดิน)" },
  { scene: "office", mood: "calm", lighting: "studio-key", actor: "char_boss@1.0.0", outfit: "outfit_teacher@1.0.0", pose: "pointing", hold: "briefcase", label: "office (ออฟฟิศในตึก)" },
  { scene: "elevator_lobby", mood: "calm", lighting: "studio-key", actor: "char_mint@1.0.0", outfit: "outfit_street_jacket@1.0.0", pose: "idle", hold: "phone", label: "elevator_lobby (โถงลิฟต์)" },
  { scene: "library", mood: "warm", lighting: "warm_desk", actor: "char_ploy@1.0.0", outfit: "outfit_teacher@1.0.0", action: "hold", hold: "book", label: "library (ห้องสมุด)" },
  { scene: "convenience_store", mood: "clinical", lighting: "studio-key", actor: "char_mint@1.0.0", outfit: "outfit_barista@1.0.0", pose: "waving", label: "convenience_store (มินิมาร์ท)" },
  { scene: "police_station", mood: "calm", lighting: "studio-key", actor: "char_boss@1.0.0", outfit: "outfit_police@1.0.0", pose: "pointing", label: "police_station (สถานีตำรวจ)" },
  { scene: "forest", mood: "calm", lighting: "sunset", actor: "char_ton@1.0.0", outfit: "outfit_street_jacket@1.0.0", pose: "waving", label: "forest (ในป่า)" },
  { scene: "forest_camp", mood: "hollow", lighting: "moonlight", actor: "char_uncle@1.0.0", outfit: "outfit_detective_trench@1.0.0", pose: "idle", effects: ["warm-dust"], label: "forest_camp (แคมป์ในป่า)" },
  { scene: "park", mood: "playful", lighting: "studio-key", actor: "char_nong@1.0.0", outfit: "outfit_sport_tee@1.0.0", pose: "cheering", label: "park (สวนสาธารณะ)" },
  { scene: "beach", mood: "warm", lighting: "studio-key", actor: "char_ploy@1.0.0", outfit: "outfit_cafe_dress@1.0.0", pose: "waving", label: "beach (ชายหาด)" },
  { scene: "alley", mood: "dread", lighting: "neon-rim", actor: "char_uncle@1.0.0", outfit: "outfit_detective_trench@1.0.0", action: "hold", hold: "magnifier", effects: ["rain"], label: "alley (ซอยเปลี่ยว)" },
];

const outDir = path.join(ENGINE_ROOT, "projects", "stage-gallery-14", "renders");
fs.mkdirSync(outDir, { recursive: true });

const sb = {
  meta: { title: "14 New Stages Gallery", fps: 30, width: 1080, height: 1920 },
  style: "3d-diorama",
  mood: "warm",
  seed: 777,
  voice: { provider: "edge", id: "th-TH-PremwadeeNeural" },
  shots: NEW_STAGES.map((s, i) => ({
    id: `s${i + 1}`,
    key: `b${i + 1}`,
    t: s.label,
    scene: s.scene,
    mood: s.mood,
    lighting: s.lighting,
    ...(s.effects ? { effects: s.effects } : {}),
    camera: "static",
    actors: [
      {
        cast: s.actor,
        outfit: s.outfit,
        at: "center",
        ...(s.pose ? { pose: s.pose } : {}),
        ...(s.action ? { action: s.action } : {}),
        ...(s.hold ? { hold: s.hold } : {}),
      },
    ],
  })),
};

const v = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
if (!v.ok) {
  console.error("Validation failed:", v.errors);
  process.exit(1);
}

const timing = {
  duration: NEW_STAGES.length * 2,
  chunks: NEW_STAGES.map((_, i) => ({ key: `b${i + 1}`, shotId: `s${i + 1}`, start: i * 2 + 0.1, end: (i + 1) * 2 - 0.1, words: [] })),
};

const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, path.dirname(outDir));
const browser = await launchSwiftShaderBrowser();
const frameFiles = [];
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.addInitScript(({ s, t }) => {
    window.__LIGHTENGINE_DATA__ = { storyboard: s, timing: t };
  }, { s: sb, t: timing });

  await page.goto(`${baseUrl}/core/render/player.html?style=3d-diorama&subtitles=true`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__), null, { timeout: 30000 });
  const err = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
  if (err) throw new Error(err);

  for (let i = 0; i < NEW_STAGES.length; i++) {
    const t = i * 2 + 0.5;
    await page.evaluate((sec) => window.__LIGHTENGINE__.seek(sec), t);
    const fpath = path.join(outDir, `stage_${String(i + 1).padStart(2, "0")}_${NEW_STAGES[i].scene}.png`);
    await page.screenshot({ path: fpath, type: "png" });
    frameFiles.push(fpath);
  }
} finally {
  await browser.close();
  server.close();
}

// Tile into 7x2 contact sheet
const sheetPath = path.join(outDir, "gallery_14_stages.jpg");
const inputs = frameFiles.flatMap((f) => ["-i", f]);
const scales = frameFiles.map((_, i) => `[${i}:v]scale=216:384[v${i}]`).join(";");
const row1 = frameFiles.slice(0, 7).map((_, i) => `[v${i}]`).join("") + "hstack=inputs=7[top]";
const row2 = frameFiles.slice(7, 14).map((_, i) => `[v${i + 7}]`).join("") + "hstack=inputs=7[bot]";
execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", `${scales};${row1};${row2};[top][bot]vstack`, sheetPath]);
console.log(JSON.stringify({ ok: true, stages: NEW_STAGES.length, sheetPath }, null, 2));
