/**
 * Luma & Freeze QA Checker using FFmpeg raw grayscale frame sampling.
 * Detects pitch-black frames (mean luma < blackThreshold) and frozen sequences
 * (consecutive sampled frames with mean absolute pixel delta < freezeThreshold).
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

function probeDuration(videoPath) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      videoPath,
    ]);
    let out = "";
    let err = "";
    ff.stdout.on("data", (d) => (out += d.toString()));
    ff.stderr.on("data", (d) => (err += d.toString()));
    ff.on("error", reject);
    ff.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffprobe failed (${code}): ${err}`));
      const dur = parseFloat(out.trim());
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 1);
    });
  });
}

/**
 * Check a rendered video for pitch-black or frozen frames.
 * @param {object} options
 * @param {string} options.videoPath
 * @param {number} [options.sampleCount=8]
 * @param {number} [options.blackThreshold=6.0]
 * @param {number} [options.freezeThreshold=0.5]
 */
export async function checkLuma(options) {
  const videoPath = path.resolve(options.videoPath);
  const sampleCount = Math.max(2, Number(options.sampleCount ?? 8));
  const blackThreshold = Number(options.blackThreshold ?? 6.0);
  const freezeThreshold = Number(options.freezeThreshold ?? 0.5);

  const duration = await probeDuration(videoPath);
  const sampleFps = Math.max(0.2, sampleCount / duration);
  const w = 160;
  const h = 284;
  const frameBytes = w * h;

  const rawBuffer = await new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-v", "error",
      "-i", videoPath,
      "-vf", `fps=${sampleFps.toFixed(4)},scale=${w}:${h}`,
      "-f", "rawvideo",
      "-pix_fmt", "gray",
      "pipe:1",
    ]);
    const chunks = [];
    let err = "";
    ff.stdout.on("data", (d) => chunks.push(d));
    ff.stderr.on("data", (d) => (err += d.toString()));
    ff.on("error", reject);
    ff.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg luma-check failed (${code}): ${err}`));
      resolve(Buffer.concat(chunks));
    });
  });

  const numFrames = Math.floor(rawBuffer.length / frameBytes);
  const frames = [];
  const issues = [];

  let prevSlice = null;
  let freezeStreak = 0;

  for (let i = 0; i < numFrames; i++) {
    const offset = i * frameBytes;
    const slice = rawBuffer.subarray(offset, offset + frameBytes);
    let sum = 0;
    for (let p = 0; p < frameBytes; p++) sum += slice[p];
    const meanLuma = Number((sum / frameBytes).toFixed(2));

    let delta = null;
    if (prevSlice) {
      let diffSum = 0;
      for (let p = 0; p < frameBytes; p++) {
        diffSum += Math.abs(slice[p] - prevSlice[p]);
      }
      delta = Number((diffSum / frameBytes).toFixed(3));
      if (delta < freezeThreshold) {
        freezeStreak++;
      } else {
        freezeStreak = 0;
      }
    }

    frames.push({ index: i, meanLuma, delta });

    if (meanLuma < blackThreshold) {
      issues.push({ type: "pitch-black", frameIndex: i, meanLuma });
    }
    if (freezeStreak >= 2) {
      issues.push({ type: "frozen-sequence", frameIndex: i, delta, streak: freezeStreak + 1 });
    }

    prevSlice = slice;
  }

  return {
    ok: numFrames > 0 && issues.length === 0,
    duration,
    sampledFrames: numFrames,
    frames,
    issues,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const videoPath = getArg("--video") || args[0];
  if (!videoPath) {
    console.error("Usage: node luma-check.mjs --video <final.mp4> [--samples 8]");
    process.exit(1);
  }
  checkLuma({
    videoPath,
    sampleCount: getArg("--samples") ? Number(getArg("--samples")) : 8,
  })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(2);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
