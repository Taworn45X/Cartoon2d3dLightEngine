/** Build a review worksheet from a rendered video; it does not judge visual quality. */
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { generateContactSheet } from "./sheet.mjs";

function capture(command, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args);
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (data) => { stdout += data; });
    proc.stderr.on("data", (data) => { stderr += data; });
    proc.on("error", reject);
    proc.on("close", (code) => code === 0 ? resolve(stdout) : reject(new Error(`${command} failed: ${stderr}`)));
  });
}

/** Build timestamped manual review sections from ffprobe output. */
export function formatReview({ video, probe, interval = 2 }) {
  const duration = Number(probe?.format?.duration);
  const videoStream = probe?.streams?.find((stream) => stream.codec_type === "video");
  if (!videoStream || !Number.isFinite(duration) || duration <= 0) throw new Error("A video stream and positive duration are required.");
  if (!Number.isFinite(interval) || interval < 0.1 || duration / interval > 10000) {
    throw new Error("interval must be at least 0.1 seconds and produce no more than 10000 rows.");
  }
  const audio = probe.streams.some((stream) => stream.codec_type === "audio");
  const rows = [];
  for (let start = 0; start < duration; start += interval) {
    rows.push(`| ${start.toFixed(2)}–${Math.min(start + interval, duration).toFixed(2)} | ไม่ตรวจ | | | |`);
  }
  return `# Review: ${video}\n\n` +
    `## Technical — ข้อมูลที่ตรวจอัตโนมัติ\n\n` +
    `- ความยาว: ${duration.toFixed(2)} วินาที; วิดีโอ: ${videoStream.width}×${videoStream.height}\n` +
    `- Audio stream: ${audio ? "พบ" : "ไม่พบ"}; ไม่ยืนยันว่าเสียงฟังได้หรือซิงก์\n` +
    `- สถานะเทคนิค: ยังไม่ตัดสิน — ตรวจ decode, ความมืด, เสียง และซับจากคลิปจริง\n\n` +
    `## Visual / story — ตรวจโดยผู้ตรวจเท่านั้น\n\n` +
    `สถานะ: **ยังไม่ตรวจ** (contact sheet ไม่แทนการดูคลิปต่อเนื่องและฟังเสียง)\n\n` +
    `ตรวจ: คำถามหลักและเหตุผล, ขนาด/การบังวัตถุ, โมเดล, จุดสัมผัสและการเคลื่อนไหว, ความต่อเนื่อง, จังหวะภาพ–เสียง, ความถูกต้อง และการอ่านบนมือถือ\n\n` +
    `| เวลา (วินาที) | สถานะ | สิ่งที่ควรเห็น / พบจริง | จุดแก้: โมเดล / กล้อง / แอนิเมชัน / บท / เสียง | หลักฐานตรวจซ้ำ |\n` +
    `| --- | --- | --- | --- | --- |\n${rows.join("\n")}\n\n` +
    `หลังแก้ให้เรนเดอร์ช่วงที่เกี่ยวข้อง ตรวจซ้ำ และระบุไฟล์กับเวลา ห้ามเปลี่ยนเป็นผ่านหากยังไม่ได้ดูหรือฟังจริง\n`;
}

async function main(args) {
  const get = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
  const video = get("--video");
  const output = get("--out");
  if (!video || !output) throw new Error("Usage: node core/qa/review-pack.mjs --video <video.mp4> --out <new-directory> [--interval 2]");
  const absoluteVideo = path.resolve(video);
  const absoluteOutput = path.resolve(output);
  const probe = JSON.parse(await capture("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", absoluteVideo]));
  const worksheet = formatReview({ video: absoluteVideo, probe, interval: Number(get("--interval") ?? 2) });
  // Never overwrite an existing review, which may contain human observations.
  await fs.mkdir(absoluteOutput);
  await fs.writeFile(path.join(absoluteOutput, "review.md"), worksheet, "utf8");
  await generateContactSheet({ videoPath: absoluteVideo, outPath: path.join(absoluteOutput, "contact-sheet.jpg") });
  console.log(`Review pack: ${absoluteOutput}\nVisual/story status: NOT REVIEWED`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
