/**
 * 540x960 Contact Sheet Generator via FFmpeg.
 */

import fs from "node:fs";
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
 * Generate a 540x960 contact sheet image from a rendered video.
 * @param {object} options
 * @param {string} options.videoPath
 * @param {string} options.outPath
 * @param {number} [options.cols=4]
 * @param {number} [options.rows=4]
 * @param {number} [options.width=540]
 * @param {number} [options.height=960]
 */
export async function generateContactSheet(options) {
  const videoPath = path.resolve(options.videoPath);
  const outPath = path.resolve(options.outPath);
  const cols = Math.max(1, Number(options.cols ?? 4));
  const rows = Math.max(1, Number(options.rows ?? 4));
  const width = Number(options.width ?? 540);
  const height = Number(options.height ?? 960);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const duration = await probeDuration(videoPath);
  const totalCells = cols * rows;
  const sampleFps = Math.max(0.1, totalCells / duration);
  const tileW = Math.floor(width / cols / 2) * 2;
  const tileH = Math.floor(height / rows / 2) * 2;

  const vf = [
    `fps=${sampleFps.toFixed(4)}`,
    `scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease`,
    `pad=max(iw\\,${tileW}):max(ih\\,${tileH}):(ow-iw)/2:(oh-ih)/2:color=#090b10`,
    `tile=${cols}x${rows}`,
    `scale=${width}:${height}`,
  ].join(",");

  await new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-y",
      "-v", "error",
      "-i", videoPath,
      "-frames:v", "1",
      "-vf", vf,
      outPath,
    ]);
    let err = "";
    ff.stderr.on("data", (d) => (err += d.toString()));
    ff.on("error", reject);
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg sheet failed (${code}): ${err}`));
    });
  });

  return { ok: true, outPath, width, height, grid: `${cols}x${rows}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const videoPath = getArg("--video") || args[0];
  const outPath = getArg("--out") || "sheet.jpg";
  if (!videoPath) {
    console.error("Usage: node sheet.mjs --video <final.mp4> [--out <sheet.jpg>] [--cols 4] [--rows 4]");
    process.exit(1);
  }
  generateContactSheet({
    videoPath,
    outPath,
    cols: getArg("--cols") ? Number(getArg("--cols")) : 4,
    rows: getArg("--rows") ? Number(getArg("--rows")) : 4,
  })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
