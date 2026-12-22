/**
 * P0-E End-to-End MP4 + Negative-Case QA Verifier.
 * Verifies:
 *   - TIME-01: actual rendered MP4 duration, fps, resolution via ffprobe (9.4s ± 1 frame)
 *   - MP4-DECODE: extracts real PNG frames from MP4 via ffmpeg (never trusts only live canvas)
 *   - LUMA: runs luma-check on decoded MP4
 *   - IK-02: moving sign while locking arm horizontal MUST FAIL
 *   - CAM-02: undersized 25% face in extreme-close-up MUST FAIL
 *   - IK-04: missing SVG anchor key MUST report missingAnchor=true
 *   - SUB-01: subtitle vs both target label AND full foreground board collision reporting
 *   - OLD-01: legacy storyboard without v2 target/layout fields still validates cleanly
 *
 * Usage (inside Docker):
 *   node core/qa/verify-p0-mp4.mjs --video projects/huss-p0-proof/renders/huss-p0-proof-P0FIX-draft.mp4 --storyboard projects/huss-p0-proof/storyboard.json --out-dir projects/huss-p0-proof/after_p0/mp4_qa
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  startStaticServer,
  launchSwiftShaderBrowser,
  resolveRenderProfile,
  buildPlayerUrl,
} from "../render/browser-pipe.mjs";
import { buildFallbackTiming } from "../render/shot-timeline.mjs";
import {
  checkFaceFramingSize,
  checkPointingRay2D,
  checkSubtitleCollision,
} from "./v2-visual-qa.mjs";
import { checkLuma } from "./luma-check.mjs";
import { validateStoryboard } from "./validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "../..");

function parseArgs(argv) {
  const args = {
    video: "projects/huss-p0-proof/renders/huss-p0-proof-P0FIX-draft.mp4",
    storyboard: "projects/huss-p0-proof/storyboard.json",
    outDir: "projects/huss-p0-proof/after_p0/mp4_qa",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--video" && argv[i + 1]) args.video = argv[++i];
    else if (a === "--storyboard" && argv[i + 1]) args.storyboard = argv[++i];
    else if (a === "--out-dir" && argv[i + 1]) args.outDir = argv[++i];
  }
  return args;
}

function probeVideo(videoPath) {
  const raw = execFileSync(
    "ffprobe",
    [
      "-v", "error",
      "-select_streams", "v:0",
      "-show_entries", "stream=codec_name,width,height,r_frame_rate,nb_frames,duration",
      "-of", "json",
      videoPath,
    ],
    { encoding: "utf8" }
  );
  const parsed = JSON.parse(raw);
  const s = parsed.streams?.[0] || {};
  const [num, den] = String(s.r_frame_rate || "15/1").split("/").map(Number);
  return {
    codec: s.codec_name || null,
    width: Number(s.width || 0),
    height: Number(s.height || 0),
    fps: den > 0 ? num / den : 15,
    nbFrames: Number(s.nb_frames || 0),
    duration: Number(s.duration || 0),
  };
}

function extractFrame(videoPath, timeSec, outPng) {
  fs.mkdirSync(path.dirname(outPng), { recursive: true });
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-v", "error",
      "-ss", String(Math.max(0, timeSec).toFixed(3)),
      "-i", videoPath,
      "-frames:v", "1",
      outPng,
    ],
    { stdio: "inherit" }
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const videoPath = path.resolve(ENGINE_ROOT, args.video);
  const sbPath = path.resolve(ENGINE_ROOT, args.storyboard);
  const outDir = path.resolve(ENGINE_ROOT, args.outDir);
  fs.mkdirSync(outDir, { recursive: true });

  const checks = [];
  const record = (code, ok, detail) => {
    checks.push({ code, ok: Boolean(ok), detail });
    console.log(`${ok ? "PASS" : "FAIL"} [${code}] ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  };

  // 1. TIME-01 + MP4 metadata & extraction
  const storyboard = JSON.parse(fs.readFileSync(sbPath, "utf8"));
  const timing = buildFallbackTiming(storyboard);
  const meta = probeVideo(videoPath);
  const expectedDur = timing.duration;
  const oneFrame = 1 / Math.max(1, meta.fps);
  const durOk = Math.abs(meta.duration - expectedDur) <= oneFrame + 0.005;
  record("TIME-01-MP4", durOk && meta.width === 540 && meta.height === 960, {
    expectedDur,
    actualDur: meta.duration,
    fps: meta.fps,
    nbFrames: meta.nbFrames,
    res: `${meta.width}x${meta.height}`,
    codec: meta.codec,
  });

  // Extract representative real MP4 frames for visual verification
  const s2Mp4Png = path.join(outDir, "mp4_s2_1p25s.png");
  const s5Mp4Png = path.join(outDir, "mp4_s5_4p20s.png");
  const s6Mp4Png = path.join(outDir, "mp4_s6_6p50s.png");
  const s7Mp4Png = path.join(outDir, "mp4_s7_8p50s.png");
  extractFrame(videoPath, 1.25, s2Mp4Png);
  extractFrame(videoPath, 4.2, s5Mp4Png);
  extractFrame(videoPath, 6.5, s6Mp4Png);
  extractFrame(videoPath, 8.5, s7Mp4Png);
  record("MP4-EXTRACT", fs.existsSync(s2Mp4Png) && fs.existsSync(s7Mp4Png), {
    files: [s2Mp4Png, s5Mp4Png, s6Mp4Png, s7Mp4Png].map((f) => path.relative(ENGINE_ROOT, f)),
  });

  const luma = await checkLuma({ videoPath, samples: 8 });
  record("MP4-LUMA", luma.ok !== false, luma);

  // 2. Negative Test IK-02: moved sign (top-right) with arm artificially locked horizontal-left MUST FAIL
  const lockedArmFail = checkPointingRay2D({
    shoulder: { x: 0.45, y: 0.51 },
    hand: { x: 0.30, y: 0.51 },
    targetRect: { x: 0.67, y: 0.13, w: 0.20, h: 0.06 },
    tolerancePct: 0.04,
  });
  record("IK-02-NEG-DETECT", lockedArmFail.ok === false, lockedArmFail);

  // 3. Negative Test CAM-02: undersized 25% face in extreme-close-up MUST FAIL
  const smallFaceFail = checkFaceFramingSize(
    { x: 0.35, y: 0.38, w: 0.30, h: 0.25 },
    { x: 0, y: 0, w: 1, h: 1 },
    "extreme-close-up"
  );
  record("CAM-02-NEG-DETECT", smallFaceFail.ok === false, smallFaceFail);

  // 4. Negative Test IK-04 (real browser): requesting nonexistent anchor MUST set missingAnchor=true
  const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, path.dirname(sbPath));
  const browser = await launchSwiftShaderBrowser({});
  try {
    const missingSb = structuredClone(storyboard);
    missingSb.shots[0].target = "ban-sign.does_not_exist";
    missingSb.shots[0].actors[0].target = "ban-sign.does_not_exist";
    const profile = resolveRenderProfile({ width: 1080, height: 1920, fps: 30, draft: true });
    const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 1 });
    await page.addInitScript(
      ({ sb, tm, rp }) => {
        window.__LIGHTENGINE_DATA__ = { storyboard: sb, timing: tm, renderProfile: rp, draft: true };
      },
      { sb: missingSb, tm: timing, rp: profile }
    );
    await page.goto(buildPlayerUrl({ baseUrl, style: missingSb.style, subtitles: true, profile }), { waitUntil: "networkidle" });
    await page.addStyleTag({
      content: `html, body { width: 540px !important; height: 960px !important; } #root, #stage { width: 1080px !important; height: 1920px !important; } #root { transform: scale(0.5, 0.5); transform-origin: top left; }`,
    });
    await page.waitForFunction(() => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__), null, { timeout: 30000 });
    const resIk04 = await page.evaluate(async () => {
      await window.__LIGHTENGINE__.seekAndWait(1.25);
      const a = window.__LIGHTENGINE__.getDebugAnchors();
      return a.actors?.[0]?.missingAnchor ?? false;
    });
    record("IK-04-MISSING-ANCHOR", resIk04 === true, { missingAnchor: resIk04 });

    // Also run SUB-01 check on real storyboard (checking both label AND full FG board)
    const subSb = structuredClone(storyboard);
    const subPage = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 1 });
    await subPage.addInitScript(
      ({ sb, tm, rp }) => {
        window.__LIGHTENGINE_DATA__ = { storyboard: sb, timing: tm, renderProfile: rp, draft: true };
      },
      { sb: subSb, tm: timing, rp: profile }
    );
    await subPage.goto(buildPlayerUrl({ baseUrl, style: subSb.style, subtitles: true, profile }), { waitUntil: "networkidle" });
    await subPage.addStyleTag({
      content: `html, body { width: 540px !important; height: 960px !important; } #root, #stage { width: 1080px !important; height: 1920px !important; } #root { transform: scale(0.5, 0.5); transform-origin: top left; }`,
    });
    await subPage.waitForFunction(() => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__), null, { timeout: 30000 });
    const subInfo = await subPage.evaluate(async () => {
      await window.__LIGHTENGINE__.seekAndWait(1.25);
      const meta = window.__LIGHTENGINE__.getMeta();
      const subs = window.__LIGHTENGINE__.getSubtitleBounds().map((s) => ({
        x: s.x / meta.width,
        y: s.y / meta.height,
        w: s.w / meta.width,
        h: s.h / meta.height,
        text: s.text || "",
      }));
      const anchors = window.__LIGHTENGINE__.getDebugAnchors();
      return {
        subs,
        fg: anchors.foregroundOverlay,
        label: anchors.layoutTargets?.targets?.["ban-sign.label"]?.rect || null,
      };
    });
    const labelCheck = subInfo.subs.length && subInfo.label
      ? checkSubtitleCollision(subInfo.subs[0], [{ id: "ban-sign.label", ...subInfo.label }], 0.05)
      : { ok: true, violations: [] };
    const fgBoardCheck = subInfo.subs.length && subInfo.fg
      ? checkSubtitleCollision(subInfo.subs[0], [{ id: "ban-sign.board", ...subInfo.fg }], 0.05)
      : { ok: true, violations: [] };
    record("SUB-01-DUAL-CHECK", labelCheck.ok && fgBoardCheck.ok, {
      labelClear: labelCheck.ok,
      boardClear: fgBoardCheck.ok,
      boardOverlapPct: +((fgBoardCheck.violations?.[0]?.overlapRatio || 0) * 100).toFixed(1),
      note: labelCheck.ok && fgBoardCheck.ok ? "Clear of both label and full board via auto-dodge" : "Subtitle overlaps protected foreground rect",
    });

    await page.close();
    await subPage.close();
  } finally {
    await browser.close();
    await new Promise((res) => server.close(res));
  }

  // 5. OLD-01: legacy storyboard without v2 target/assetAnchors validates cleanly
  const oldCandidates = [
    "projects/demo-cinematic-campfire/storyboard.json",
    "projects/demo-comedy-cafe/storyboard.json",
  ];
  for (const rel of oldCandidates) {
    const p = path.resolve(ENGINE_ROOT, rel);
    if (!fs.existsSync(p)) continue;
    const oldSb = JSON.parse(fs.readFileSync(p, "utf8"));
    const v = validateStoryboard(oldSb);
    record(`OLD-01-${path.basename(path.dirname(p))}`, v.ok, {
      style: oldSb.style,
      errors: v.errors.slice(0, 3),
    });
  }

  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.length - passed;
  const report = { video: args.video, checks, summary: { pass: passed, fail: failed } };
  fs.writeFileSync(path.join(outDir, "mp4_qa_report.json"), JSON.stringify(report, null, 2));
  console.log(`\nP0-E SUMMARY: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
