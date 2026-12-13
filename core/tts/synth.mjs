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
const OMNIVOICE_SYNTH_PY = path.join(__dirname, "omnivoice_synth.py");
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
  const overrideOmnivoice = ["true", "1", "on", "yes"].includes(
    String(process.env.OMNIVOICE_OVERRIDE_ALL ?? "false").trim().toLowerCase()
  );

  let provider = rawProvider;
  let voiceId = rawId;
  let fallbackUsed = false;

  if (overrideOmnivoice) {
    provider = "omnivoice";
    const envVoice = String(process.env.OMNIVOICE_VOICE_ID ?? "").trim();
    if (envVoice) {
      voiceId = envVoice;
    } else if (!voiceId || voiceId.endsWith("Neural")) {
      voiceId = "narrator_male";
    }
  } else if (overrideKokoro) {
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

  const modelId =
    provider === "omnivoice"
      ? storyboard.voice?.modelId || process.env.OMNIVOICE_MODEL_ID || "k2-fsa/OmniVoice"
      : storyboard.voice?.modelId || process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2";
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
  if ((moduleCheck === "thonburian" || moduleCheck === "omnivoice") && fs.existsSync(VENV_TTS_PYTHON)) {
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
        : moduleCheck === "omnivoice"
          ? "import torch, soundfile, omnivoice"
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
  if (moduleCheck === "omnivoice") {
    throw new Error("Python with OmniVoice deps (torch, soundfile, omnivoice) not found. Install into .venv-tts.");
  }
  throw new Error("Python with edge-tts not found. Install with: pip install edge-tts");
}

const EDGE_VOICE_POOL = ["th-TH-PremwadeeNeural", "th-TH-NiwatNeural", "th-TH-AcharaNeural"];
const EDGE_FEMALE_POOL = ["th-TH-PremwadeeNeural", "th-TH-AcharaNeural"];
const EDGE_MALE_POOL = ["th-TH-NiwatNeural"];

const KOKORO_FEMALE_POOL = [
  "f_young_clear",
  "f_young_bright",
  "f_mid_clear",
  "f_teen_bright",
  "f_elderly_soft",
  "f_elderly_low",
];
const KOKORO_MALE_POOL = ["m_young_clear", "m_mid_warm", "m_elderly_deep"];
const KOKORO_ALL_POOL = [
  "f_young_clear",
  "m_young_clear",
  "f_young_bright",
  "m_mid_warm",
  "f_mid_clear",
  "m_elderly_deep",
  "f_teen_bright",
  "f_elderly_soft",
  "f_elderly_low",
];
const KOKORO_ALIASES = {
  female: "f_young_clear",
  premwadee: "f_young_clear",
  "th-th-premwadeeneural": "f_young_clear",
  "th-th-achara": "f_mid_clear",
  default_female: "f_young_clear",
  paradee: "f_young_clear",
  kokoro_female: "f_young_clear",
  male: "m_young_clear",
  niwat: "m_young_clear",
  "th-th-niwatneural": "m_young_clear",
  kokoro_male: "m_young_clear",
};

const MAKHAM_FEMALE_POOL = ["kokoro_female", "paradee"];
const MAKHAM_MALE_POOL = ["kokoro_male"];
const MAKHAM_ALL_POOL = ["kokoro_female", "kokoro_male", "paradee"];

const OMNIVOICE_FEMALE_POOL = ["f_young", "narrator_female", "f_elder"];
const OMNIVOICE_MALE_POOL = ["m_young", "narrator_male", "m_elder"];
const OMNIVOICE_ALL_POOL = ["f_young", "m_young", "narrator_female", "narrator_male", "f_elder", "m_elder"];

const PITCH_OFFSETS_HZ = [4, -4, 8, -8, 12, -12];

const FEMALE_CHAR_IDS = new Set([
  "char_mint",
  "char_ploy",
  "char_phi_krasue",
  "char_thai_ghost",
  "char_ghost_broken",
]);
const MALE_CHAR_IDS = new Set([
  "char_ton",
  "char_boss",
  "char_nong",
  "char_uncle",
  "char_dek_waen",
]);

function defaultVoiceForProvider(provider) {
  switch (provider) {
    case "kokoro":
      return "f_young_clear";
    case "makham":
      return "paradee";
    case "thonburian":
      return "default_female";
    case "omnivoice":
      return "narrator_male";
    case "elevenlabs":
      return process.env.ELEVENLABS_VOICE_ID || "pNInz6obpgDQGcFmaJgB";
    default:
      return "th-TH-NiwatNeural";
  }
}

function shiftHz(basePitch, deltaHz) {
  const m = String(basePitch || "+0Hz")
    .trim()
    .match(/^([+-]?\d+(?:\.\d+)?)\s*Hz$/i);
  const base = m ? Number(m[1]) : 0;
  const next = Math.round((base + deltaHz) * 10) / 10;
  return `${next >= 0 ? "+" : ""}${next}Hz`;
}

function normalizeKokoroNarratorId(voiceId) {
  const raw = String(voiceId || "").trim();
  if (!raw) return "f_young_clear";
  const stripped = raw.replace(/^spk\d+_/i, "");
  const low = stripped.toLowerCase();
  if (KOKORO_ALIASES[low]) return KOKORO_ALIASES[low];
  if (low.includes("male") && !low.includes("female")) return "m_young_clear";
  return stripped;
}

function normalizeMakhamNarratorId(voiceId) {
  const v = String(voiceId || "").trim().toLowerCase();
  if (v === "paradee" || v === "paradee_int8" || v === "fast") return "paradee";
  if ((v.includes("male") || v.includes("niwat") || v.includes("man")) && !v.includes("female")) {
    return "kokoro_male";
  }
  return "kokoro_female";
}

function inferSpeakerHints(storyboard, shot, speaker) {
  const actors = Array.isArray(shot?.actors) ? shot.actors : [];
  const castMap = storyboard?.cast && typeof storyboard.cast === "object" ? storyboard.cast : {};
  const matchedActor = actors.find((a) => a && (a.id === speaker || a.cast === speaker)) || null;
  const castEntry = matchedActor?.cast ? castMap[matchedActor.cast] : castMap[speaker] || null;

  const rawChar = matchedActor?.character || castEntry?.character || "";
  const charId = String(rawChar).split("@")[0].trim().toLowerCase();
  const explicitGender = String(matchedActor?.gender || castEntry?.gender || "")
    .trim()
    .toLowerCase();

  let gender = null;
  if (explicitGender === "female" || explicitGender === "f") gender = "female";
  else if (explicitGender === "male" || explicitGender === "m") gender = "male";
  else if (FEMALE_CHAR_IDS.has(charId)) gender = "female";
  else if (MALE_CHAR_IDS.has(charId)) gender = "male";
  else {
    const tokens = [speaker, matchedActor?.id, matchedActor?.cast, charId]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (/(female|woman|girl|sister|mom|mother|grandma|aunt|ploy|mint|krasue|หญิง|สาว|แม่|ยาย|ป้า|พลอย|มินท์)/.test(tokens)) {
      gender = "female";
    } else if (/(\bmale\b|\bman\b|\bboy\b|brother|dad|father|grandpa|uncle|somchai|\bton\b|\bboss\b|\bnong\b|dek_waen|ชาย|หนุ่ม|พ่อ|ลุง|ต้น|บอส|สมชาย)/.test(tokens)) {
      gender = "male";
    }
  }

  let age = null;
  const ageTokens = [speaker, charId].filter(Boolean).join(" ").toLowerCase();
  if (/(uncle|elder|grandpa|grandma|somchai|ลุง|ยาย|ตา|ปู่)/.test(ageTokens)) age = "elder";
  else if (/(teen|nong|kid|child|น้อง)/.test(ageTokens)) age = "teen";

  return { gender, age };
}

function applyVoiceSpec(spec, fallback) {
  if (typeof spec === "string") {
    const id = spec.trim();
    if (!id) return { ...fallback };
    return { ...fallback, voice: id };
  }
  if (spec && typeof spec === "object") {
    const provider =
      typeof spec.provider === "string" && spec.provider.trim() ? spec.provider.trim() : fallback.provider;
    const voice =
      typeof spec.id === "string" && spec.id.trim()
        ? spec.id.trim()
        : typeof spec.voice === "string" && spec.voice.trim()
          ? spec.voice.trim()
          : provider === fallback.provider
            ? fallback.voice
            : defaultVoiceForProvider(provider);
    const rate =
      typeof spec.edgeRate === "string" && spec.edgeRate.trim()
        ? spec.edgeRate.trim()
        : typeof spec.rate === "string" && spec.rate.trim()
          ? spec.rate.trim()
          : fallback.rate;
    const pitch = typeof spec.pitch === "string" && spec.pitch.trim() ? spec.pitch.trim() : fallback.pitch;
    const refAudio = spec.refAudio !== undefined ? String(spec.refAudio || "") : fallback.refAudio;
    const refText = spec.refText !== undefined ? String(spec.refText || "") : fallback.refText;
    const instruct = spec.instruct !== undefined ? String(spec.instruct || "") : fallback.instruct;
    const modelId = spec.modelId !== undefined ? String(spec.modelId || "") : fallback.modelId;
    return { provider, voice, rate, pitch, refAudio, refText, instruct, modelId };
  }
  return { ...fallback };
}

function pickFromPool(pool, narratorId, basePitch, spkIdx) {
  const candidates = pool.filter((v) => v !== narratorId);
  const activePool = candidates.length > 0 ? candidates : pool;
  const voice = activePool[spkIdx % activePool.length];
  const wrapRound = Math.floor(spkIdx / activePool.length);
  let pitch = basePitch;
  if (wrapRound > 0) {
    pitch = shiftHz(basePitch, PITCH_OFFSETS_HZ[(wrapRound - 1) % PITCH_OFFSETS_HZ.length]);
  } else if (voice === narratorId) {
    pitch = shiftHz(basePitch, PITCH_OFFSETS_HZ[spkIdx % PITCH_OFFSETS_HZ.length]);
  }
  return { voice, pitch };
}

/**
 * Resolve per-shot speaker voice configuration with narrator fallback,
 * `shot.voice` override, `storyboard.voice.cast[speaker]`, or automatic
 * distinct character voice assignment.
 *
 * @param {object} storyboard
 * @param {object} shot
 * @param {object} [eff]
 * @param {Map<string, number>} [speakerIndexMap]
 * @returns {{ speaker: string, provider: string, voice: string, rate: string, pitch: string, refAudio: string, refText: string }}
 */
export function resolveShotVoice(
  storyboard = {},
  shot = {},
  eff = resolveEffectiveVoiceConfig(storyboard),
  speakerIndexMap = new Map()
) {
  const rawSpeaker = typeof shot?.speaker === "string" ? shot.speaker.trim() : "";
  const speaker = rawSpeaker || "narrator";
  const baseRate = storyboard?.voice?.edgeRate || "+0%";
  const basePitch = storyboard?.voice?.pitch || "+0Hz";
  const narratorBase = {
    provider: eff.provider,
    voice: eff.voiceId,
    rate: baseRate,
    pitch: basePitch,
    refAudio: storyboard?.voice?.refAudio || "",
    refText: storyboard?.voice?.refText || "",
    instruct: storyboard?.voice?.instruct || "",
    modelId: eff.modelId || "",
  };

  if (speaker === "narrator") {
    if (shot?.voice) {
      return { speaker, ...applyVoiceSpec(shot.voice, narratorBase) };
    }
    return { speaker, ...narratorBase };
  }

  const castEntry = storyboard?.voice?.cast?.[speaker];
  if (shot?.voice) {
    if (typeof shot.voice === "string") {
      return { speaker, ...applyVoiceSpec(shot.voice, narratorBase) };
    }
    const baseAfterCast = castEntry ? applyVoiceSpec(castEntry, narratorBase) : narratorBase;
    return { speaker, ...applyVoiceSpec(shot.voice, baseAfterCast) };
  }

  if (castEntry) {
    return { speaker, ...applyVoiceSpec(castEntry, narratorBase) };
  }

  let spkIdx = 0;
  if (speakerIndexMap && typeof speakerIndexMap.get === "function") {
    if (speakerIndexMap.has(speaker)) {
      spkIdx = speakerIndexMap.get(speaker);
    } else {
      spkIdx = speakerIndexMap.size;
      speakerIndexMap.set(speaker, spkIdx);
    }
  }

  const { gender, age } = inferSpeakerHints(storyboard, shot, speaker);
  const provider = narratorBase.provider;

  if (provider === "edge") {
    const gendered =
      gender === "female"
        ? EDGE_FEMALE_POOL.filter((v) => v !== narratorBase.voice)
        : gender === "male"
          ? EDGE_MALE_POOL.filter((v) => v !== narratorBase.voice)
          : [];
    const pool = gendered.length > 0 ? gendered : EDGE_VOICE_POOL;
    const { voice, pitch } = pickFromPool(pool, narratorBase.voice, narratorBase.pitch, spkIdx);
    return { ...narratorBase, speaker, voice, pitch };
  }

  if (provider === "kokoro") {
    const normNarrator = normalizeKokoroNarratorId(narratorBase.voice);
    let pool =
      gender === "female"
        ? [...KOKORO_FEMALE_POOL]
        : gender === "male"
          ? [...KOKORO_MALE_POOL]
          : [...KOKORO_ALL_POOL];
    if (age === "elder") {
      pool.sort((a, b) => Number(b.includes("elderly")) - Number(a.includes("elderly")));
    } else if (age === "teen") {
      pool.sort((a, b) => Number(b.includes("teen")) - Number(a.includes("teen")));
    }
    if (pool.filter((v) => v !== normNarrator).length === 0) {
      pool = [...KOKORO_ALL_POOL];
    }
    const { voice, pitch } = pickFromPool(pool, normNarrator, narratorBase.pitch, spkIdx);
    return { ...narratorBase, speaker, voice, pitch };
  }

  if (provider === "makham") {
    const normNarrator = normalizeMakhamNarratorId(narratorBase.voice);
    let pool =
      gender === "female"
        ? [...MAKHAM_FEMALE_POOL]
        : gender === "male"
          ? [...MAKHAM_MALE_POOL]
          : [...MAKHAM_ALL_POOL];
    if (pool.filter((v) => v !== normNarrator).length === 0) {
      pool = [...MAKHAM_ALL_POOL];
    }
    const { voice, pitch } = pickFromPool(pool, normNarrator, narratorBase.pitch, spkIdx);
    return { ...narratorBase, speaker, voice, pitch };
  }

  if (provider === "omnivoice") {
    let pool =
      gender === "female"
        ? [...OMNIVOICE_FEMALE_POOL]
        : gender === "male"
          ? [...OMNIVOICE_MALE_POOL]
          : [...OMNIVOICE_ALL_POOL];
    if (age === "elder") {
      pool.sort((a, b) => Number(b.includes("elder")) - Number(a.includes("elder")));
    } else if (age === "teen") {
      pool.sort((a, b) => Number(b.includes("young")) - Number(a.includes("young")));
    }
    if (pool.filter((v) => v !== narratorBase.voice).length === 0) {
      pool = [...OMNIVOICE_ALL_POOL];
    }
    const { voice, pitch } = pickFromPool(pool, narratorBase.voice, narratorBase.pitch, spkIdx);
    return { ...narratorBase, speaker, voice, pitch, instruct: "" };
  }

  return {
    ...narratorBase,
    speaker,
    pitch: shiftHz(narratorBase.pitch, PITCH_OFFSETS_HZ[spkIdx % PITCH_OFFSETS_HZ.length]),
  };
}

/**
 * Resolve a human voiceover override file under `<projectDir>/assets/voice/own/<shotKey>.(wav|mp3)`.
 * @param {string} projectDir
 * @param {object} shot
 * @param {boolean|string} [ownOption]
 * @returns {{ audioPath: string, jsonPath: string|null, ownDir: string } | null}
 */
export function resolveOwnVoiceFile(projectDir, shot, ownOption = true) {
  const ownDir =
    typeof ownOption === "string" && ownOption.trim()
      ? path.resolve(projectDir, ownOption.trim())
      : path.join(projectDir, "assets", "voice", "own");
  const candidates = [shot?.key, shot?.id]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter((v, i, arr) => v && arr.indexOf(v) === i);

  for (const name of candidates) {
    for (const ext of [".wav", ".mp3"]) {
      const audioPath = path.join(ownDir, `${name}${ext}`);
      if (fs.existsSync(audioPath)) {
        const companionJson = path.join(ownDir, `${name}.json`);
        return {
          audioPath,
          jsonPath: fs.existsSync(companionJson) ? companionJson : null,
          ownDir,
        };
      }
    }
  }
  return null;
}

/**
 * Synthesize all storyboard shots into cached MP3 + WordBoundary JSON files.
 * Supports `--own` human voiceover override (`assets/voice/own/<shotKey>.wav` or `.mp3`).
 * @param {object} storyboard
 * @param {string} projectDir
 * @param {{ force?: boolean, own?: boolean|string }} [options]
 */
export async function synthesizeShots(storyboard, projectDir, options = {}) {
  const force = Boolean(options.force);
  const useOwn = Boolean(options.own);
  const voiceDir = path.join(projectDir, "assets", "voice");
  fs.mkdirSync(voiceDir, { recursive: true });

  const eff = resolveEffectiveVoiceConfig(storyboard);
  const speakerIndexMap = new Map();

  if (eff.fallbackUsed && !useOwn) {
    console.warn("[TTS] ElevenLabs disabled or ELEVENLABS_API_KEY missing -> falling back to edge-tts");
  }

  const stripMarkup = (text) => String(text ?? "").replace(/\[!|!\]|[\[\]]/g, "");

  const lines = storyboard.shots.map((shot, idx) => {
    const spokenText = stripMarkup(shot.say ?? shot.t).trim();
    const displayText = stripMarkup(shot.t);
    const resolved = resolveShotVoice(storyboard, shot, eff, speakerIndexMap);
    const hashParts = [
      resolved.provider,
      resolved.voice,
      resolved.modelId || eff.modelId,
      spokenText,
      resolved.rate,
      resolved.pitch,
      resolved.speaker,
    ];
    if (resolved.refAudio) hashParts.push(resolved.refAudio);
    if (resolved.refText) hashParts.push(resolved.refText);
    if (resolved.instruct) hashParts.push(resolved.instruct);
    const hash = crypto
      .createHash("sha1")
      .update(hashParts.join("|"))
      .digest("hex")
      .slice(0, 10);
    const base = path.join(voiceDir, `line-${String(idx).padStart(2, "0")}-${hash}`);

    if (useOwn) {
      const ownMatch = resolveOwnVoiceFile(projectDir, shot, options.own);
      if (ownMatch) {
        let jsonPath = ownMatch.jsonPath;
        if (!jsonPath) {
          jsonPath = `${base}.json`;
          if (!fs.existsSync(jsonPath)) {
            fs.writeFileSync(jsonPath, "[]", "utf8");
          }
        }
        return {
          shot,
          idx,
          speaker: resolved.speaker,
          provider: "own",
          isOwn: true,
          ownPath: ownMatch.audioPath,
          spokenText,
          displayText,
          voice: "own",
          rate: resolved.rate,
          pitch: resolved.pitch,
          refAudio: resolved.refAudio,
          refText: resolved.refText,
          instruct: resolved.instruct || "",
          modelId: resolved.modelId || eff.modelId,
          mp3: ownMatch.audioPath,
          json: jsonPath,
        };
      }
      const expectedDir =
        typeof options.own === "string" && options.own.trim()
          ? path.resolve(projectDir, options.own.trim())
          : path.join(projectDir, "assets", "voice", "own");
      console.warn(
        `[TTS --own] No own voice file found for shot "${shot.key}" in ${expectedDir}; falling back to ${resolved.provider}`
      );
    }

    return {
      shot,
      idx,
      speaker: resolved.speaker,
      provider: resolved.provider,
      isOwn: false,
      spokenText,
      displayText,
      voice: resolved.voice,
      rate: resolved.rate,
      pitch: resolved.pitch,
      refAudio: resolved.refAudio,
      refText: resolved.refText,
      instruct: resolved.instruct || "",
      modelId: resolved.modelId || eff.modelId,
      mp3: `${base}.mp3`,
      json: `${base}.json`,
    };
  });

  const todo = lines.filter((l) => !l.isOwn && (force || !fs.existsSync(l.mp3) || !fs.existsSync(l.json)));

  if (todo.length > 0) {
    const todoByProvider = new Map();
    for (const l of todo) {
      if (!todoByProvider.has(l.provider)) todoByProvider.set(l.provider, []);
      todoByProvider.get(l.provider).push(l);
    }

    for (const [provider, groupLines] of todoByProvider.entries()) {
      if (provider === "edge") {
        const py = resolvePython();
        let lastResult = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          const left = groupLines.filter(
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
        await synthesizeWithElevenLabs(groupLines, eff);
      } else if (provider === "makham") {
        const py = resolvePython("makham");
        const res = spawnSync(py.cmd, [...py.pre, MAKHAM_SYNTH_PY], {
          input: JSON.stringify({
            ffmpeg: resolveFfmpeg(),
            jobs: groupLines.map((l) => ({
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
            jobs: groupLines.map((l) => ({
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
        const res = spawnSync(py.cmd, [...py.pre, THONBURIAN_SYNTH_PY], {
          input: JSON.stringify({
            ffmpeg: resolveFfmpeg(),
            jobs: groupLines.map((l) => ({
              voice: l.voice,
              text: l.spokenText,
              rate: l.rate,
              refAudio: l.refAudio || storyboard.voice?.refAudio || "",
              refText: l.refText || storyboard.voice?.refText || "",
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
      } else if (provider === "omnivoice") {
        const py = resolvePython("omnivoice");
        const res = spawnSync(py.cmd, [...py.pre, OMNIVOICE_SYNTH_PY], {
          input: JSON.stringify({
            ffmpeg: resolveFfmpeg(),
            jobs: groupLines.map((l) => ({
              voice: l.voice,
              instruct: l.instruct || "",
              modelId: l.modelId || eff.modelId,
              text: l.spokenText,
              rate: l.rate,
              pitch: l.pitch,
              refAudio: l.refAudio || storyboard.voice?.refAudio || "",
              refText: l.refText || storyboard.voice?.refText || "",
              mp3: l.mp3,
              json: l.json,
            })),
          }),
          encoding: "utf8",
          maxBuffer: 1 << 26,
        });
        if (res.status !== 0) {
          const msg = (res.stderr || "").trim().split("\n").slice(-3).join(" | ");
          throw new Error(`omnivoice-tts failed (exit ${res.status ?? "?"}): ${msg}`);
        }
      } else if (provider === "piper" || provider === "sapi") {
        throw new Error(`TTS provider "${provider}" fallback hook is reserved; configure an external adapter or use "edge".`);
      } else {
        throw new Error(`Unsupported TTS provider "${provider}".`);
      }
    }
  }

  // Prune stale cached line files
  const keep = new Set(lines.flatMap((l) => [path.basename(l.mp3), path.basename(l.json)]));
  for (const file of fs.readdirSync(voiceDir)) {
    if (/^line-\d+-[0-9a-f]+\.(mp3|json)$/.test(file) && !keep.has(file)) {
      fs.rmSync(path.join(voiceDir, file), { force: true });
    }
  }

  const ownCount = lines.filter((l) => l.isOwn).length;
  return {
    lines,
    voiceDir,
    cachedCount: lines.length - todo.length - ownCount,
    synthCount: todo.length,
    ownCount,
  };
}
