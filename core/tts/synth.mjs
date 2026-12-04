import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EDGE_SYNTH_PY = path.join(__dirname, "edge_synth.py");

let cachedFfmpeg = null;

/**
 * Resolve ffmpeg binary: FFMPEG_BIN -> PATH -> Windows winget Gyan.FFmpeg package.
 * @returns {string}
 */
export function resolveFfmpeg() {
  if (cachedFfmpeg) return cachedFfmpeg;
  if (process.env.FFMPEG_BIN) {
    cachedFfmpeg = process.env.FFMPEG_BIN;
    return cachedFfmpeg;
  }
  const probe = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  if (probe.status === 0) {
    cachedFfmpeg = "ffmpeg";
    return cachedFfmpeg;
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const pkgRoot = path.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Packages");
    if (fs.existsSync(pkgRoot)) {
      for (const entry of fs.readdirSync(pkgRoot)) {
        if (!entry.startsWith("Gyan.FFmpeg")) continue;
        const base = path.join(pkgRoot, entry);
        for (const sub of fs.readdirSync(base)) {
          const candidate = path.join(base, sub, "bin", "ffmpeg.exe");
          if (fs.existsSync(candidate)) {
            cachedFfmpeg = candidate;
            return cachedFfmpeg;
          }
        }
      }
    }
  }
  throw new Error("ffmpeg not found. Set FFMPEG_BIN or install ffmpeg (winget install Gyan.FFmpeg / apt install ffmpeg).");
}

/**
 * Resolve Python interpreter with edge_tts installed.
 * @returns {{ cmd: string, pre: string[] }}
 */
export function resolvePython() {
  const candidates = process.platform === "win32"
    ? [["python", []], ["py", ["-3"]], ["python3", []]]
    : [["python3", []], ["python", []]];
  if (process.env.PYTHON_BIN) {
    candidates.unshift([process.env.PYTHON_BIN, []]);
  }
  for (const [cmd, pre] of candidates) {
    const r = spawnSync(cmd, [...pre, "-c", "import edge_tts"], { encoding: "utf8" });
    if (r.status === 0) return { cmd, pre };
  }
  throw new Error("Python with edge-tts not found. Install with: pip install edge-tts");
}

/**
 * Synthesize all storyboard shots into cached MP3 + WordBoundary JSON files.
 * @param {object} storyboard
 * @param {string} projectDir
 * @param {{ force?: boolean }} [options]
 */
export async function synthesizeShots(storyboard, projectDir, options = {}) {
  const force = Boolean(options.force);
  const voiceDir = path.join(projectDir, "assets", "voice");
  fs.mkdirSync(voiceDir, { recursive: true });

  const provider = storyboard.voice?.provider || "edge";
  const voiceId = storyboard.voice?.id || "th-TH-NiwatNeural";
  const edgeRate = storyboard.voice?.edgeRate || "+0%";
  const pitch = storyboard.voice?.pitch || "+0Hz";

  const lines = storyboard.shots.map((shot, idx) => {
    const spokenText = (shot.say ?? shot.t).replace(/[\[\]]/g, "").trim();
    const displayText = shot.t.replace(/[\[\]]/g, "");
    const hash = crypto
      .createHash("sha1")
      .update([provider, voiceId, spokenText, edgeRate, pitch].join("|"))
      .digest("hex")
      .slice(0, 10);
    const base = path.join(voiceDir, `line-${String(idx).padStart(2, "0")}-${hash}`);
    return {
      shot,
      idx,
      spokenText,
      displayText,
      voice: voiceId,
      rate: edgeRate,
      pitch,
      mp3: `${base}.mp3`,
      json: `${base}.json`,
    };
  });

  const todo = lines.filter((l) => force || !fs.existsSync(l.mp3) || !fs.existsSync(l.json));

  if (todo.length > 0) {
    if (provider === "edge") {
      const py = resolvePython();
      let lastResult = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const left = lines.filter(
          (l) => (force && attempt === 1) || !fs.existsSync(l.mp3) || !fs.existsSync(l.json) || fs.statSync(l.mp3).size === 0
        );
        if (left.length === 0) {
          lastResult = { status: 0 };
          break;
        }
        if (attempt > 1) {
          await new Promise((res) => setTimeout(res, 2500 * (attempt - 1)));
        }
        lastResult = spawnSync(py.cmd, [...py.pre, EDGE_SYNTH_PY], {
          input: JSON.stringify({
            concurrency: attempt === 1 ? 3 : 1,
            jobs: left.map((l) => ({
              voice: l.voice,
              text: l.spokenText,
              rate: l.rate,
              pitch: l.pitch,
              mp3: l.mp3,
              json: l.json,
            })),
          }),
          encoding: "utf8",
          maxBuffer: 1 << 26,
        });
        if (lastResult.status === 0 || lastResult.status === 3) break;
        for (const l of left) {
          if (!fs.existsSync(l.json)) fs.rmSync(l.mp3, { force: true });
        }
      }
      if (!lastResult || lastResult.status !== 0) {
        const msg = (lastResult?.stderr || "").trim().split("\n").slice(-3).join(" | ");
        throw new Error(`edge-tts failed (exit ${lastResult?.status ?? "?"}): ${msg}`);
      }
    } else if (provider === "piper" || provider === "sapi") {
      throw new Error(`TTS provider "${provider}" fallback hook is reserved; configure an external adapter or use "edge".`);
    } else {
      throw new Error(`Unsupported TTS provider "${provider}".`);
    }
  }

  // Prune stale cached line files
  const keep = new Set(lines.flatMap((l) => [path.basename(l.mp3), path.basename(l.json)]));
  for (const file of fs.readdirSync(voiceDir)) {
    if (/^line-\d+-[0-9a-f]+\.(mp3|json)$/.test(file) && !keep.has(file)) {
      fs.rmSync(path.join(voiceDir, file), { force: true });
    }
  }

  return { lines, voiceDir, cachedCount: lines.length - todo.length, synthCount: todo.length };
}
