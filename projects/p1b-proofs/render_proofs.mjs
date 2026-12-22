#!/usr/bin/env node
/**
 * Render P1-B proof storyboards in `legacy` vs `preview` actingMode,
 * capture per-frame median/p95 timings, and build ffmpeg side-by-side contact sheets.
 *
 * Usage (inside Docker or local env with Playwright + Chromium + ffmpeg):
 *   node projects/p1b-proofs/render_proofs.mjs [--group expression|interaction|body-motion|emotion|all]
 *     [--modes legacy,preview] [--width 540] [--height 960] [--fps 15] [--skip-sheets]
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  ENGINE_ROOT,
  startStaticServer,
  launchSwiftShaderBrowser,
  resolveRenderProfile,
  buildPlayerUrl,
} from "../../core/render/browser-pipe.mjs";
import { buildFallbackTiming } from "../../core/render/shot-timeline.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROOFS_ROOT = __dirname;
const ALL_GROUPS = ["expression", "interaction", "body-motion", "emotion"];

// Sample timestamps (in seconds) for side-by-side contact sheets per proof group
const SHEET_TIMESTAMPS = {
  expression: [0.2, 1.2, 3.0, 4.0, 5.5, 6.62, 8.2, 9.2],
  interaction: [0.0, 1.3, 3.48, 5.2, 6.6, 8.2, 10.2, 11.6],
  "body-motion": [0.8, 2.5, 3.8, 5.2, 6.5, 8.0, 8.8, 9.6],
  emotion: [0.8, 1.9, 2.3, 3.2, 4.8, 6.6, 7.6, 9.2],
};

function parseArgs(argv) {
  const args = {
    group: "expression,interaction",
    modes: ["legacy", "preview"],
    width: 540,
    height: 960,
    fps: 15,
    skipSheets: false,
    timingOut: path.join(PROOFS_ROOT, "timing_compare.json"),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--group" && argv[i + 1]) args.group = argv[++i];
    else if (a === "--modes" && argv[i + 1]) {
      args.modes = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    } else if (a === "--width" && argv[i + 1]) args.width = Number(argv[++i]);
    else if (a === "--height" && argv[i + 1]) args.height = Number(argv[++i]);
    else if (a === "--fps" && argv[i + 1]) args.fps = Number(argv[++i]);
    else if (a === "--timing-out" && argv[i + 1]) args.timingOut = path.resolve(argv[++i]);
    else if (a === "--skip-sheets") args.skipSheets = true;
  }
  return args;
}

function resolveGroups(groupArg) {
  const raw = String(groupArg || "").trim().toLowerCase();
  if (!raw || raw === "default") return ["expression", "interaction"];
  if (raw === "all") return [...ALL_GROUPS];
  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  for (const g of parts) {
    if (!ALL_GROUPS.includes(g)) {
      throw new Error(`Unknown proof group "${g}". Allowed: ${ALL_GROUPS.join(", ")}, all`);
    }
  }
  return parts;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return +sorted[idx].toFixed(2);
}

function summarizeTimings(samples) {
  if (!samples.length) {
    return { frames: 0, meanMs: 0, medianMs: 0, p95Ms: 0, minMs: 0, maxMs: 0, totalMs: 0 };
  }
  const totalMs = samples.reduce((acc, v) => acc + v, 0);
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    frames: samples.length,
    meanMs: +(totalMs / samples.length).toFixed(2),
    medianMs: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    minMs: +sorted[0].toFixed(2),
    maxMs: +sorted[sorted.length - 1].toFixed(2),
    totalMs: +totalMs.toFixed(1),
  };
}

function writeFrameWithBackpressure(stream, buffer) {
  return new Promise((resolve, reject) => {
    if (stream.write(buffer)) return resolve();
    const onDrain = () => {
      stream.off("error", onError);
      resolve();
    };
    const onError = (err) => {
      stream.off("drain", onDrain);
      reject(err);
    };
    stream.once("drain", onDrain);
    stream.once("error", onError);
  });
}

function appendActingModeParam(url, mode) {
  if (/[?&]actingMode=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}actingMode=${encodeURIComponent(mode)}`;
}

async function renderProofVariant({ group, mode, width, height, fps }) {
  const projectDir = path.join(PROOFS_ROOT, group);
  const sbPath = path.join(projectDir, "storyboard.json");
  const storyboard = JSON.parse(fs.readFileSync(sbPath, "utf8"));
  const timing = buildFallbackTiming(storyboard);
  const duration = Math.max(0.1, Number(timing.duration || 1));
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const outPath = path.join(projectDir, "renders", `${group}-${mode}-draft.mp4`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const baseProfile = resolveRenderProfile({
    width: storyboard.meta?.width || 1080,
    height: storyboard.meta?.height || 1920,
    fps: storyboard.meta?.fps || 30,
    fpsOverride: fps,
    draft: true,
    outputWidth: width,
    outputHeight: height,
    rasterWidth: width,
    rasterHeight: height,
    actingMode: mode,
  });
  const profile = { ...baseProfile, actingMode: mode };

  const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
  const browser = await launchSwiftShaderBrowser();
  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));

    await page.addInitScript(
      ({ sb, tm, rp, am }) => {
        window.__LIGHTENGINE_DATA__ = {
          storyboard: sb,
          timing: tm,
          renderProfile: { ...rp, actingMode: am },
          proxy: Boolean(rp?.proxy),
          draft: Boolean(rp?.draft),
          actingMode: am,
        };
      },
      { sb: storyboard, tm: timing, rp: profile, am: mode }
    );

    const playerUrl = appendActingModeParam(
      buildPlayerUrl({
        baseUrl,
        style: storyboard.style || "2din3dland",
        subtitles: false,
        profile,
      }),
      mode
    );

    await page.goto(playerUrl, { waitUntil: "networkidle" });
    const sx = width / profile.logicalWidth;
    const sy = height / profile.logicalHeight;
    await page.addStyleTag({
      content: `html, body { width: ${width}px !important; height: ${height}px !important; } #root, #stage { width: ${profile.logicalWidth}px !important; height: ${profile.logicalHeight}px !important; } #root { transform: scale(${sx}, ${sy}); transform-origin: top left; }`,
    });
    await page.waitForFunction(
      () => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__),
      null,
      { timeout: 30000 }
    );
    const bootErr = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
    if (bootErr) throw new Error(`[${group}/${mode}] Player boot error: ${bootErr}`);

    const ff = spawn(
      "ffmpeg",
      [
        "-y",
        "-f", "image2pipe",
        "-vcodec", "png",
        "-r", String(fps),
        "-i", "pipe:0",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-preset", "fast",
        "-crf", "18",
        "-an",
        "-movflags", "+faststart",
        outPath,
      ],
      { stdio: ["pipe", "pipe", "pipe"] }
    );
    let ffStderr = "";
    ff.stderr.on("data", (d) => {
      ffStderr += d.toString();
    });
    const ffDone = new Promise((resolve, reject) => {
      ff.on("error", reject);
      ff.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited ${code}:\n${ffStderr.slice(-1200)}`));
      });
    });

    const frameTimesMs = [];
    const seekTimesMs = [];
    const sampledStates = [];

    const sampleSet = new Set((SHEET_TIMESTAMPS[group] || []).map((t) => Math.min(totalFrames - 1, Math.round(t * fps))));
    for (let f = 0; f < totalFrames; f++) {
      const t = +(f / fps).toFixed(4);
      const t0 = performance.now();
      const s0 = performance.now();
      const anchorSnapshot = await page.evaluate(
        async ({ timeSec, capture }) => {
          const api = window.__LIGHTENGINE__;
          if (typeof api.seekAndWait === "function") await api.seekAndWait(timeSec);
          else api.seek(timeSec);
          if (!capture) return null;
          const anchors = api.getDebugAnchors?.() || [];
          const first = Array.isArray(anchors) ? anchors[0] : anchors?.actors?.[0] || null;
          return {
            t: timeSec,
            actingState: first?.actingState ?? null,
            feetPos: first?.feetPos ?? null,
            aimAngle2D: first?.aimAngle2D ?? null,
            shoulderNorm: first?.shoulderNorm ?? null,
            handNorm: first?.handNorm ?? null,
            fingertipNorm: first?.fingertipNorm ?? null,
          };
        },
        { timeSec: t, capture: sampleSet.has(f) }
      );
      const s1 = performance.now();
      const pngBuffer = await page.screenshot({ type: "png" });
      await writeFrameWithBackpressure(ff.stdin, pngBuffer);
      const t1 = performance.now();
      seekTimesMs.push(s1 - s0);
      frameTimesMs.push(t1 - t0);
      if (anchorSnapshot) sampledStates.push(anchorSnapshot);
    }

    ff.stdin.end();
    await ffDone;

    const result = {
      group,
      mode,
      outPath: path.relative(ENGINE_ROOT, outPath).replace(/\\/g, "/"),
      duration,
      fps,
      resolution: `${width}x${height}`,
      frameTiming: summarizeTimings(frameTimesMs),
      seekTiming: summarizeTimings(seekTimesMs),
      consoleErrors,
      sampledStates,
    };
    console.log(
      `[proof] ${group}/${mode}: ${result.frameTiming.frames} frames | ` +
      `median=${result.frameTiming.medianMs}ms p95=${result.frameTiming.p95Ms}ms ` +
      `seekMed=${result.seekTiming.medianMs}ms -> ${result.outPath}`
    );
    return result;
  } finally {
    await browser.close();
    await new Promise((res) => server.close(res));
  }
}

function buildComparisonSheet(group, legacyMp4, previewMp4) {
  const projectDir = path.join(PROOFS_ROOT, group);
  const rendersDir = path.join(projectDir, "renders");
  const tmpDir = path.join(rendersDir, "_sheet_tmp");
  fs.mkdirSync(tmpDir, { recursive: true });
  const timestamps = SHEET_TIMESTAMPS[group] || [0.5, 2.0, 4.0, 6.0];
  const pairPaths = [];

  try {
    const thumbW = 270;
    const thumbH = 480;
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const legPng = path.join(tmpDir, `leg_${i}.png`);
      const prePng = path.join(tmpDir, `pre_${i}.png`);
      const pairPng = path.join(tmpDir, `pair_${i}.png`);
      execFileSync("ffmpeg", [
        "-y", "-ss", String(ts), "-i", legacyMp4,
        "-frames:v", "1", "-vf", `scale=${thumbW}:${thumbH}`, legPng,
      ], { stdio: "ignore" });
      execFileSync("ffmpeg", [
        "-y", "-ss", String(ts), "-i", previewMp4,
        "-frames:v", "1", "-vf", `scale=${thumbW}:${thumbH}`, prePng,
      ], { stdio: "ignore" });

      // Side-by-side legacy (left) vs preview (right) with thin center divider
      const filterWithLabel =
        `[0:v]pad=${thumbW + 4}:${thumbH}:0:0:0x111827,drawtext=text='L ${ts.toFixed(2)}s':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6[l];` +
        `[1:v]drawtext=text='P ${ts.toFixed(2)}s':x=8:y=8:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.6[r];` +
        `[l][r]hstack=inputs=2`;
      try {
        execFileSync("ffmpeg", [
          "-y", "-i", legPng, "-i", prePng,
          "-filter_complex", filterWithLabel, pairPng,
        ], { stdio: "ignore" });
      } catch {
        // Fallback when ffmpeg lacks libfreetype/drawtext
        execFileSync("ffmpeg", [
          "-y", "-i", legPng, "-i", prePng,
          "-filter_complex",
          `[0:v]pad=${thumbW + 4}:${thumbH}:0:0:0x111827[l];[l][1:v]hstack=inputs=2`,
          pairPng,
        ], { stdio: "ignore" });
      }
      pairPaths.push(pairPng);
    }

    // Tile pairs into 2 rows x ceil(N/2) cols (or 4x2 grid for 8 pairs -> 2160x960)
    const sheetPath = path.join(rendersDir, `${group}-compare-sheet.png`);
    const cols = Math.min(4, pairPaths.length);
    const rows = Math.ceil(pairPaths.length / cols);
    const inputs = [];
    for (const p of pairPaths) inputs.push("-i", p);
    const layoutParts = [];
    for (let i = 0; i < pairPaths.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      layoutParts.push(`${col * (thumbW * 2 + 4)}_${row * thumbH}`);
    }
    const padCount = cols * rows;
    if (pairPaths.length === 1) {
      fs.copyFileSync(pairPaths[0], sheetPath);
    } else {
      const labels = pairPaths.map((_, i) => `[${i}:v]`).join("");
      const xstackFilter = `${labels}xstack=inputs=${pairPaths.length}:layout=${layoutParts.join("|")}:fill=0x0f172a`;
      execFileSync("ffmpeg", [
        "-y", ...inputs,
        "-filter_complex", xstackFilter,
        sheetPath,
      ], { stdio: "ignore" });
    }
    const rel = path.relative(ENGINE_ROOT, sheetPath).replace(/\\/g, "/");
    console.log(`[sheet] ${group}: ${pairPaths.length} L|P pairs (${cols}x${rows}, ${padCount} slots) -> ${rel}`);
    return rel;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const groups = resolveGroups(args.group);

  let existing = { generatedAt: null, config: {}, groups: {} };
  if (fs.existsSync(args.timingOut)) {
    try {
      existing = JSON.parse(fs.readFileSync(args.timingOut, "utf8"));
      if (!existing.groups || typeof existing.groups !== "object") existing.groups = {};
    } catch {
      existing = { generatedAt: null, config: {}, groups: {} };
    }
  }

  for (const group of groups) {
    const groupEntry = { modes: {}, sheet: null, comparison: null };
    for (const mode of args.modes) {
      const res = await renderProofVariant({
        group,
        mode,
        width: args.width,
        height: args.height,
        fps: args.fps,
      });
      groupEntry.modes[mode] = res;
    }

    if (groupEntry.modes.legacy && groupEntry.modes.preview) {
      const leg = groupEntry.modes.legacy.frameTiming;
      const pre = groupEntry.modes.preview.frameTiming;
      groupEntry.comparison = {
        medianDeltaMs: +(pre.medianMs - leg.medianMs).toFixed(2),
        medianRatio: leg.medianMs > 0 ? +(pre.medianMs / leg.medianMs).toFixed(3) : null,
        p95DeltaMs: +(pre.p95Ms - leg.p95Ms).toFixed(2),
        p95Ratio: leg.p95Ms > 0 ? +(pre.p95Ms / leg.p95Ms).toFixed(3) : null,
        seekMedianDeltaMs: +(
          groupEntry.modes.preview.seekTiming.medianMs -
          groupEntry.modes.legacy.seekTiming.medianMs
        ).toFixed(2),
      };

      if (!args.skipSheets) {
        const legMp4 = path.join(ENGINE_ROOT, groupEntry.modes.legacy.outPath);
        const preMp4 = path.join(ENGINE_ROOT, groupEntry.modes.preview.outPath);
        groupEntry.sheet = buildComparisonSheet(group, legMp4, preMp4);
      }
    }

    existing.groups[group] = groupEntry;
  }

  existing.generatedAt = new Date().toISOString();
  existing.config = { width: args.width, height: args.height, fps: args.fps, modes: args.modes };
  fs.mkdirSync(path.dirname(args.timingOut), { recursive: true });
  fs.writeFileSync(args.timingOut, JSON.stringify(existing, null, 2) + "\n", "utf8");
  console.log(`[done] timing comparison written to ${path.relative(ENGINE_ROOT, args.timingOut).replace(/\\/g, "/")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
