/**
 * Full-Frame Video & Audio Mastering QA (`core/qa/video-qa.mjs`).
 *
 * Inspired by `claude-animated-shorts` `short_qa.py`:
 * - Streams EVERY frame via FFmpeg (`160x284` grayscale) to catch:
 *   1. `blackFrames`: pitch-black frames (`meanLuma < blackThreshold`)
 *   2. `unplannedWhiteFrames`: blown-out white frames outside planned `flash` windows
 *   3. `frozenSpans`: static/frozen sequences `>= minFrozenFrames` (default 12f)
 *   4. `popFrames`: unplanned frame-diff spikes `> 3 * localMedian + popBias` outside planned cuts
 * - Measures integrated loudness (`ebur128` LUFS / LRA / Peak) & silence gaps (`silencedetect`).
 *
 * Usage: node core/qa/video-qa.mjs --video <final.mp4> [--timing <timing.json>]
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

/**
 * Pure-JS frame-by-frame anomaly analyzer (zero external dependencies, unit-testable).
 *
 * @param {number[]} lumas - Mean 0..255 luma per frame
 * @param {number[]} diffs - Mean absolute pixel delta between frame i-1 and i (length = lumas.length - 1)
 * @param {object} [opts]
 */
export function analyzeFrameStats(lumas, diffs, opts = {}) {
  const blackThreshold = Number(opts.blackThreshold ?? 10);
  const whiteThreshold = Number(opts.whiteThreshold ?? 238);
  const freezeThreshold = Number(opts.freezeThreshold ?? 0.08);
  const minFrozenFrames = Math.max(2, Number(opts.minFrozenFrames ?? 12));
  const popBias = Number(opts.popBias ?? 2.0);
  const plannedCuts = new Set(opts.plannedCuts || []);
  const plannedFlashes = new Set(opts.plannedFlashes || []);

  const blackFrames = [];
  const unplannedWhiteFrames = [];
  for (let i = 0; i < lumas.length; i++) {
    const l = Number(lumas[i]);
    if (l < blackThreshold) blackFrames.push(i);
    if (l > whiteThreshold && !plannedFlashes.has(i)) unplannedWhiteFrames.push(i);
  }

  const frozenSpans = [];
  let runStart = null;
  for (let i = 0; i < diffs.length; i++) {
    if (Number(diffs[i]) < freezeThreshold) {
      if (runStart === null) runStart = i;
    } else {
      if (runStart !== null && i - runStart + 1 >= minFrozenFrames) {
        frozenSpans.push({ start: runStart, end: i, length: i - runStart + 1 });
      }
      runStart = null;
    }
  }
  if (runStart !== null && diffs.length - runStart + 1 >= minFrozenFrames) {
    frozenSpans.push({ start: runStart, end: diffs.length, length: diffs.length - runStart + 1 });
  }

  const popFrames = [];
  for (let i = 0; i < diffs.length; i++) {
    const frameIdx = i + 1;
    if (plannedCuts.has(frameIdx) || plannedFlashes.has(frameIdx)) continue;
    const winStart = Math.max(0, i - 8);
    const winEnd = Math.min(diffs.length, i + 9);
    const slice = diffs.slice(winStart, winEnd).slice().sort((a, b) => a - b);
    const med = slice[Math.floor(slice.length / 2)] || 0;
    if (Number(diffs[i]) > 3 * med + popBias) {
      popFrames.push(frameIdx);
    }
  }

  return {
    totalFrames: lumas.length,
    blackFrames,
    unplannedWhiteFrames,
    frozenSpans,
    popFrames,
    ok: blackFrames.length === 0 && unplannedWhiteFrames.length === 0 && frozenSpans.length === 0,
  };
}

function runCapture(cmd, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args);
    const out = [];
    const err = [];
    proc.stdout.on("data", (d) => out.push(d));
    proc.stderr.on("data", (d) => err.push(d));
    proc.on("error", reject);
    proc.on("close", (code) => {
      resolve({
        code,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString("utf8"),
      });
    });
  });
}

export async function probeVideoFps(videoPath, fallbackFps = 30) {
  const res = await runCapture("ffprobe", [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=r_frame_rate",
    "-of", "default=noprint_wrappers=1:nokey=1",
    path.resolve(videoPath),
  ]);
  if (res.code !== 0) return fallbackFps;
  const raw = res.stdout.toString("utf8").trim();
  const parts = raw.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den;
    }
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallbackFps;
}

/**
 * Extract integrated LUFS & LRA from the `Summary:` block of ffmpeg `ebur128` stderr.
 */
export function parseEbur128Summary(stderrText) {
  const txt = String(stderrText || "");
  const sumIdx = txt.lastIndexOf("Summary:");
  const tail = sumIdx >= 0 ? txt.slice(sumIdx) : txt;
  const lufsMatch = tail.match(/I:\s*([-\d.]+)\s*LUFS/);
  const lraMatch = tail.match(/LRA:\s*([\d.]+)\s*LU/);
  return {
    integratedLufs: lufsMatch ? Number(lufsMatch[1]) : null,
    lraLu: lraMatch ? Number(lraMatch[1]) : null,
  };
}

/**
 * Full-frame video + audio loudness QA on a rendered MP4.
 */
export async function analyzeVideoQA({ videoPath, timingPath = null, fps = null }) {
  const absVideo = path.resolve(videoPath);
  const actualFps = Number.isFinite(Number(fps)) && Number(fps) > 0
    ? Number(fps)
    : await probeVideoFps(absVideo, 30);
  const w = 160;
  const h = 284;
  const frameBytes = w * h;

  const plannedCuts = [];
  const plannedFlashes = [];
  if (timingPath && fs.existsSync(timingPath)) {
    const timing = JSON.parse(fs.readFileSync(timingPath, "utf8"));
    for (const wnd of timing.windows || timing.chunks || []) {
      const f = Math.round(Number(wnd.windowStart ?? wnd.start ?? 0) * actualFps);
      plannedCuts.push(Math.max(0, f - 1), f, f + 1);
      if (wnd.transition === "flash") {
        for (let k = 0; k < 5; k++) plannedFlashes.push(f + k);
      }
    }
  }

  const rawRes = await runCapture("ffmpeg", [
    "-v", "error",
    "-i", absVideo,
    "-vf", `scale=${w}:${h}:flags=area`,
    "-f", "rawvideo",
    "-pix_fmt", "gray",
    "pipe:1",
  ]);
  if (rawRes.code !== 0) {
    throw new Error(`ffmpeg video decode failed: ${rawRes.stderr}`);
  }

  const buf = rawRes.stdout;
  const n = Math.floor(buf.length / frameBytes);
  const lumas = new Array(n);
  const diffs = new Array(Math.max(0, n - 1));
  let prev = null;
  for (let i = 0; i < n; i++) {
    const slice = buf.subarray(i * frameBytes, (i + 1) * frameBytes);
    let sum = 0;
    let diffSum = 0;
    for (let p = 0; p < frameBytes; p++) {
      const v = slice[p];
      sum += v;
      if (prev) diffSum += Math.abs(v - prev[p]);
    }
    lumas[i] = sum / frameBytes;
    if (prev) diffs[i - 1] = diffSum / frameBytes;
    prev = slice;
  }

  const frameReport = analyzeFrameStats(lumas, diffs, { plannedCuts, plannedFlashes });
  const ebuRes = await runCapture("ffmpeg", [
    "-i", absVideo, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-",
  ]);
  const { integratedLufs, lraLu } = parseEbur128Summary(ebuRes.stderr);
  const silRes = await runCapture("ffmpeg", [
    "-i", absVideo, "-map", "0:a:0", "-af", "silencedetect=n=-45dB:d=0.4", "-f", "null", "-",
  ]);
  const silenceCount = (silRes.stderr.match(/silence_start:/g) || []).length;

  return {
    ...frameReport,
    fps: actualFps,
    loudness: {
      integratedLufs,
      lraLu,
      silenceCount,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const vIdx = args.indexOf("--video");
  const tIdx = args.indexOf("--timing");
  if (vIdx < 0 || !args[vIdx + 1]) {
    console.error("Usage: node core/qa/video-qa.mjs --video <final.mp4> [--timing <timing.json>]");
    process.exit(1);
  }
  const res = await analyzeVideoQA({
    videoPath: args[vIdx + 1],
    timingPath: tIdx >= 0 ? args[tIdx + 1] : null,
  });
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
}
