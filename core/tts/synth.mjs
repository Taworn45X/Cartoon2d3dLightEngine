import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "../..");
const EDGE_SYNTH_PY = path.join(__dirname, "edge_synth.py");
const MAKHAM_SYNTH_PY = path.join(__dirname, "makham_synth.py");
const KOKORO_WAYU_SYNTH_PY = path.join(__dirname, "kokoro_wayu_synth.py");
const THONBURIAN_SYNTH_PY = path.join(__dirname, "thonburian_synth.py");
const VENV_TTS_PYTHON = process.platform === "win32"
  ? path.join(ENGINE_ROOT, ".venv-tts", "Scripts", "python.exe")
  : path.join(ENGINE_ROOT, ".venv-tts", "bin", "python");

let cachedFfmpeg = null;

/**
 * Load key=value pairs from `<engineRoot>/.env` into `process.env` without overriding existing env vars.
 * @param {string} [envPath]
 */
export function loadEngineEnv(envPath = path.join(ENGINE_ROOT, ".env")) {
  if (!fs.existsSync(envPath)) return false;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
  return true;
}

/**
 * Check whether ElevenLabs TTS is enabled and has an API key configured.
 */
export function isElevenLabsEnabled() {
  const flag = String(process.env.ELEVENLABS_ENABLED ?? "true").trim().toLowerCase();
  if (["false", "0", "off", "no"].includes(flag)) return false;
  return Boolean(String(process.env.ELEVENLABS_API_KEY ?? "").trim());
}

/**
 * Convert ElevenLabs character-level alignment into `{ text, t, d }` events for `align.mjs`.
 */
export function elevenLabsAlignmentToEvents(alignment, fallbackText = "") {
  const chars = Array.isArray(alignment?.characters) ? alignment.characters : [];
  const starts = Array.isArray(alignment?.character_start_times_seconds) ? alignment.character_start_times_seconds : [];
  const ends = Array.isArray(alignment?.character_end_times_seconds) ? alignment.character_end_times_seconds : [];
  const events = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = String(chars[i] ?? "");
    if (!ch.trim()) continue;
    const s = Number(starts[i] ?? (events.length ? events[events.length - 1].t + events[events.length - 1].d : 0));
    const e = Number(ends[i] ?? s + 0.05);
    events.push({
      text: ch,
      t: +s.toFixed(4),
      d: +Math.max(0.01, e - s).toFixed(4),
    });
  }
  if (events.length === 0 && fallbackText) {
    return [{ text: fallbackText, t: 0, d: 0.5 }];
  }
  return events;
}

/**
 * Resolve effective TTS provider & voice settings respecting `.env` toggle and override flags.
 */
export function resolveEffectiveVoiceConfig(storyboard) {
  loadEngineEnv();
  const rawProvider = storyboard.voice?.provider || "edge";
  const rawId = storyboard.voice?.id || "th-TH-NiwatNeural";
  const enabled = isElevenLabsEnabled();
  const overrideAll = ["true", "1", "on", "yes"].includes(
    String(process.env.ELEVENLABS_OVERRIDE_ALL ?? "false").trim().toLowerCase()
  );

  const overrideMakham = ["true", "1", "on", "yes"].includes(
    String(process.env.MAKHAM_OVERRIDE_ALL ?? "false").trim().toLowerCase()
  );
  const overrideThonburian = ["true", "1", "on", "yes"].includes(
    String(process.env.THONBURIAN_OVERRIDE_ALL ?? "false").trim().toLowerCase()
  );
  const overrideKokoro = ["true", "1", "on", "yes"].includes(
    String(process.env.KOKORO_OVERRIDE_ALL ?? "false").trim().toLowerCase()
  );

  let provider = rawProvider;
  let voiceId = rawId;
  let fallbackUsed = false;

  if (overrideKokoro) {
    provider = "kokoro";
    const envVoice = String(process.env.KOKORO_VOICE_ID ?? "").trim();
    if (envVoice) {
      voiceId = envVoice;
    } else if (!voiceId) {
      voiceId = "f_young_clear";
    }
  } else if (overrideThonburian) {
    provider = "thonburian";
    const envVoice = String(process.env.THONBURIAN_VOICE_ID ?? "").trim();
    if (envVoice) {
      voiceId = envVoice;
    } else if (!voiceId) {
      voiceId = "default_female";
    }
  } else if (overrideMakham) {
    provider = "makham";
    const envVoice = String(process.env.MAKHAM_VOICE_ID ?? "").trim();
    if (envVoice) {
      voiceId = envVoice;
    } else if (!voiceId) {
      voiceId = "paradee";
    }
  } else if (overrideAll && enabled) {
    provider = "elevenlabs";
    if (!voiceId || voiceId.endsWith("Neural")) {
      voiceId = process.env.ELEVENLABS_VOICE_ID || "pNInz6obpgDQGcFmaJgB";
    }
  } else if (rawProvider === "elevenlabs" && !enabled) {
    provider = "edge";
    fallbackUsed = true;
    if (!voiceId || !voiceId.endsWith("Neural")) {
      voiceId = "th-TH-NiwatNeural";
    }
  }

  const modelId = storyboard.voice?.modelId || process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2";
  const stability = Number(storyboard.voice?.stability ?? process.env.ELEVENLABS_STABILITY ?? 0.45);
  const similarityBoost = Number(storyboard.voice?.similarityBoost ?? process.env.ELEVENLABS_SIMILARITY ?? 0.75);
  const style = Number(storyboard.voice?.style ?? process.env.ELEVENLABS_STYLE ?? 0.35);

  return { provider, voiceId, modelId, stability, similarityBoost, style, fallbackUsed };
}

async function synthesizeWithElevenLabs(todoLines, cfg) {
  const apiKey = String(process.env.ELEVENLABS_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new Error("ELEVENLABS_API_KEY is missing. Set it in .env or environment variables.");
  }
  for (const l of todoLines) {
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (attempt > 1) {
        await new Promise((res) => setTimeout(res, 1500 * (attempt - 1)));
      }
      try {
        const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(l.voice)}/with-timestamps`;
        const resp = await fetch(url, {
          method: "POST",
          headers: {
            "xi-api-key": apiKey,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            text: l.spokenText,
            model_id: cfg.modelId,
            voice_settings: {
              stability: cfg.stability,
              similarity_boost: cfg.similarityBoost,
              style: cfg.style,
              use_speaker_boost: true,
            },
          }),
        });
        if (!resp.ok) {
          const errText = await resp.text().catch(() => "");
          const err = new Error(`ElevenLabs HTTP ${resp.status}: ${errText.slice(0, 260)}`);
          if (resp.status === 429 || resp.status >= 500) {
            lastErr = err;
            continue;
          }
          throw err;
        }
        const data = await resp.json();
        if (!data?.audio_base64) {
          throw new Error("ElevenLabs response missing audio_base64");
        }
        fs.writeFileSync(l.mp3, Buffer.from(data.audio_base64, "base64"));
        const events = elevenLabsAlignmentToEvents(data.alignment || data.normalized_alignment, l.spokenText);
        fs.writeFileSync(l.json, JSON.stringify(events), "utf8");
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        if (attempt === 3 || (e.message && e.message.includes("HTTP 401")) || (e.message && e.message.includes("HTTP 400"))) {
          break;
        }
      }
    }
    if (lastErr) throw lastErr;
  }
}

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
 * Resolve Python interpreter with required module(s) installed.
 * @param {string} [moduleCheck]
 * @returns {{ cmd: string, pre: string[] }}
 */
export function resolvePython(moduleCheck = "edge_tts") {
  const candidates = process.platform === "win32"
    ? [["python", []], ["py", ["-3"]], ["python3", []]]
    : [["python3", []], ["python", []]];
  if (moduleCheck === "thonburian" && fs.existsSync(VENV_TTS_PYTHON)) {
    candidates.unshift([VENV_TTS_PYTHON, []]);
  }
  if (process.env.PYTHON_BIN) {
    candidates.unshift([process.env.PYTHON_BIN, []]);
  }
  const importStmt = moduleCheck === "makham"
    ? "import onnxruntime, huggingface_hub, fastthaig2p"
    : moduleCheck === "kokoro"
      ? "import onnxruntime, huggingface_hub, tltk"
      : moduleCheck === "thonburian"
        ? "import torch, torchaudio, soundfile, f5_tts"
        : `import ${moduleCheck}`;
  for (const [cmd, pre] of candidates) {
    const r = spawnSync(cmd, [...pre, "-c", importStmt], { encoding: "utf8" });
    if (r.status === 0) return { cmd, pre };
  }
  if (moduleCheck === "makham") {
    throw new Error("Python with MakHamTTS deps (onnxruntime, huggingface_hub, fastthaig2p) not found.");
  }
  if (moduleCheck === "kokoro") {
    throw new Error("Python with Wayu Kokoro deps (onnxruntime, huggingface_hub, tltk) not found.");
  }
  if (moduleCheck === "thonburian") {
    throw new Error("Python with ThonburianTTS deps (torch, f5_tts, soundfile) not found. Check .venv-tts.");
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

  const eff = resolveEffectiveVoiceConfig(storyboard);
  const provider = eff.provider;
  const voiceId = eff.voiceId;
  const edgeRate = storyboard.voice?.edgeRate || "+0%";
  const pitch = storyboard.voice?.pitch || "+0Hz";

  if (eff.fallbackUsed) {
    console.warn("[TTS] ElevenLabs disabled or ELEVENLABS_API_KEY missing -> falling back to edge-tts");
  }

  const lines = storyboard.shots.map((shot, idx) => {
    const spokenText = (shot.say ?? shot.t).replace(/[\[\]]/g, "").trim();
    const displayText = shot.t.replace(/[\[\]]/g, "");
    const hash = crypto
      .createHash("sha1")
      .update([provider, voiceId, eff.modelId, spokenText, edgeRate, pitch].join("|"))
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
    } else if (provider === "elevenlabs") {
      await synthesizeWithElevenLabs(todo, eff);
    } else if (provider === "makham") {
      const py = resolvePython("makham");
      const res = spawnSync(py.cmd, [...py.pre, MAKHAM_SYNTH_PY], {
        input: JSON.stringify({
          ffmpeg: resolveFfmpeg(),
          jobs: todo.map((l) => ({
            voice: l.voice,
            text: l.spokenText,
            rate: l.rate,
            mp3: l.mp3,
            json: l.json,
          })),
        }),
        encoding: "utf8",
        maxBuffer: 1 << 26,
      });
      if (res.status !== 0) {
        const msg = (res.stderr || "").trim().split("\n").slice(-3).join(" | ");
        throw new Error(`makham-tts failed (exit ${res.status ?? "?"}): ${msg}`);
      }
    } else if (provider === "kokoro") {
      const py = resolvePython("kokoro");
      const res = spawnSync(py.cmd, [...py.pre, KOKORO_WAYU_SYNTH_PY], {
        input: JSON.stringify({
          ffmpeg: resolveFfmpeg(),
          jobs: todo.map((l) => ({
            voice: l.voice,
            text: l.spokenText,
            rate: l.rate,
            mp3: l.mp3,
            json: l.json,
          })),
        }),
        encoding: "utf8",
        maxBuffer: 1 << 26,
      });
      if (res.status !== 0) {
        const msg = (res.stderr || "").trim().split("\n").slice(-3).join(" | ");
        throw new Error(`kokoro-wayu-tts failed (exit ${res.status ?? "?"}): ${msg}`);
      }
    } else if (provider === "thonburian") {
      const py = resolvePython("thonburian");
      const refAudio = storyboard.voice?.refAudio || "";
      const refText = storyboard.voice?.refText || "";
      const res = spawnSync(py.cmd, [...py.pre, THONBURIAN_SYNTH_PY], {
        input: JSON.stringify({
          ffmpeg: resolveFfmpeg(),
          jobs: todo.map((l) => ({
            voice: l.voice,
            text: l.spokenText,
            rate: l.rate,
            refAudio,
            refText,
            mp3: l.mp3,
            json: l.json,
          })),
        }),
        encoding: "utf8",
        maxBuffer: 1 << 26,
      });
      if (res.status !== 0) {
        const msg = (res.stderr || "").trim().split("\n").slice(-3).join(" | ");
        throw new Error(`thonburian-tts failed (exit ${res.status ?? "?"}): ${msg}`);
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
