/**
 * Side-by-Side Visual QA Comparison Sheet Generator (`core/qa/sbs.mjs`).
 *
 * Usage: node core/qa/sbs.mjs --left <before.jpg> --right <after.jpg> --out <sbs.jpg>
 */

import path from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFfmpeg } from "../tts/synth.mjs";

export function buildSideBySideSheet({ leftPath, rightPath, outPath }) {
  const ffmpeg = resolveFfmpeg();
  const absL = path.resolve(leftPath);
  const absR = path.resolve(rightPath);
  const absOut = path.resolve(outPath);
  execFileSync(ffmpeg, [
    "-y", "-loglevel", "error",
    "-i", absL,
    "-i", absR,
    "-filter_complex", "[0:v]scale=-1:1080[l];[1:v]scale=-1:1080[r];[l][r]hstack=inputs=2[out]",
    "-map", "[out]",
    "-q:v", "3",
    absOut,
  ]);
  return absOut;
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1]).replace(/\\/g, "/")}`).href) {
  const args = process.argv.slice(2);
  const getArg = (k) => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : null;
  };
  const leftPath = getArg("--left");
  const rightPath = getArg("--right");
  const outPath = getArg("--out") || "sbs.jpg";
  if (!leftPath || !rightPath) {
    console.error("Usage: node core/qa/sbs.mjs --left <a.jpg> --right <b.jpg> --out <sbs.jpg>");
    process.exit(1);
  }
  const out = buildSideBySideSheet({ leftPath, rightPath, outPath });
  console.log(`Created SBS sheet: ${out}`);
}
