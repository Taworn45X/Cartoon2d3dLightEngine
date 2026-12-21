/**
 * Thai ASS subtitle generator for 2D renders (engine-2d + ffmpeg libass burn-in).
 * Renders timed Kanit captions in the 9:16 safe lane, with [accent] phrases in gold.
 */

import fs from "node:fs";
import path from "node:path";
import { buildCaptionCues, SAFE_SUBTITLE_LANE } from "./subtitles.mjs";

const THAI_CHAR_RE = /[\u0E00-\u0E7F]/;
const VOICE_LOCALE_RE = /^(th|en|ja|zh|ko|fr|de|es|vi|id|ms)(?:[-_]|$)/i;
const THAI_PROVIDERS = new Set(["makham", "thonburian"]);

/**
 * Resolve subtitle segmentation language from text script, provider, and locale-prefixed voice IDs.
 * Avoids slicing offline voice IDs like `narrator_male` or `makham` into invalid 2-letter codes.
 * @param {object} storyboard
 * @param {string} [shotText]
 * @returns {string}
 */
export function resolveSubtitleLang(storyboard, shotText = "") {
  const explicit = storyboard?.voice?.lang || storyboard?.meta?.lang;
  if (typeof explicit === "string" && explicit.trim()) {
    return explicit.trim().toLowerCase();
  }
  if (THAI_CHAR_RE.test(String(shotText || ""))) return "th";

  const provider = String(storyboard?.voice?.provider || "").trim().toLowerCase();
  if (THAI_PROVIDERS.has(provider)) return "th";

  const voiceId = String(storyboard?.voice?.id || "").trim();
  const localeMatch = voiceId.match(VOICE_LOCALE_RE);
  if (localeMatch) return localeMatch[1].toLowerCase();
  if (provider === "kokoro" && /^[ab][fm]_/i.test(voiceId)) return "en";

  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  if (shots.some((s) => THAI_CHAR_RE.test(String(s?.t || "")))) return "th";
  if (voiceId && shots.some((s) => /[A-Za-z]/.test(String(s?.t || "")))) return "en";
  return "th";
}

function formatAssTime(sec) {
  const total = Math.max(0, Math.round(Number(sec) * 100));
  const hours = Math.floor(total / 360000);
  const minutes = Math.floor(total / 6000) % 60;
  const seconds = Math.floor(total / 100) % 60;
  const centis = total % 100;
  const fields = [minutes, seconds, centis].map((value) => String(value).padStart(2, "0"));
  return `${hours}:${fields[0]}:${fields[1]}.${fields[2]}`;
}

function escapeAssText(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

/**
 * Convert "[accent]" and "[!red pill!]" markup into ASS inline color overrides.
 */
export function formatAssAccentLine(rawText) {
  const src = String(rawText || "");
  let out = "";
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf("[", i);
    if (open < 0) {
      out += escapeAssText(src.slice(i));
      break;
    }
    const close = src.indexOf("]", open + 1);
    if (close < 0) {
      out += escapeAssText(src.slice(i));
      break;
    }
    out += escapeAssText(src.slice(i, open));
    const inner = src.slice(open + 1, close);
    const isRedPill = inner.length >= 2 && inner.startsWith("!") && inner.endsWith("!");
    if (isRedPill) {
      const redAccent = escapeAssText(inner.slice(1, -1));
      out += `{\\c&H002626DC&\\b1}${redAccent}{\\c&H00FFFFFF&\\b1}`;
    } else {
      const accent = escapeAssText(inner);
      out += `{\\c&H003FD2FF&\\b1}${accent}{\\c&H00FFFFFF&\\b1}`;
    }
    i = close + 1;
  }
  return out;
}

/**
 * Build ASS subtitle content for a storyboard + timing pair.
 */
export function buildAssSubtitles(storyboard, timing, opts = {}) {
  const width = Number(storyboard?.meta?.width || 1080);
  const height = Number(storyboard?.meta?.height || 1920);
  const subtitleStyle = opts?.subtitleStyle || storyboard?.subtitleStyle || "";
  const isViralPop = subtitleStyle === "viral-pop";
  const isLandscape = width > height;
  const fontSize = isLandscape
    ? Math.round(height * (isViralPop ? 0.072 : 0.056)) // ~78px viral-pop, ~60px default on 1080p
    : Math.round(width * (isViralPop ? 0.08 : 0.066)); // ~86px viral-pop, ~71px default on 1080w
  const outline = isViralPop ? 8 : 6;
  const marginLeft = isLandscape
    ? Math.round(width * 0.09)
    : Math.round(width * SAFE_SUBTITLE_LANE.xMin / 1080);
  const marginRight = isLandscape
    ? Math.round(width * 0.09)
    : Math.round(width * (1 - SAFE_SUBTITLE_LANE.xMax / 1080));
  const marginV = isLandscape
    ? Math.round(height * 0.065) // ~70px from bottom on 1080p
    : Math.round(height * 0.235); // ~451px from bottom -> sits inside y: 1210..1520

  const header = [
    "[Script Info]",
    `Title: ${storyboard?.meta?.title || "LightEngine Subtitles"}`,
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 1",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Kanit,${fontSize},&H00FFFFFF,&H003FD2FF,&H00120E0A,&H70000000,-1,0,0,0,100,100,0,0,1,${outline},2,2,${marginLeft},${marginRight},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const chunks = Array.isArray(timing?.chunks) ? timing.chunks : [];

  const events = [];
  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    const chunk = chunks.find((c) => c.key === shot.key || c.shotId === shot.id) || chunks[i];
    if (!chunk) continue;
    const lang = resolveSubtitleLang(storyboard, shot.t);
    const cueOpts = isViralPop
      ? {
          lang,
          subtitleStyle,
          maxWords: 2,
          maxChars: isLandscape ? 24 : 16,
          ...(isLandscape ? { isLandscape: true } : {}),
        }
      : { lang };
    for (const cue of buildCaptionCues(shot.t, chunk, cueOpts)) {
      const assembled = cue.words.map((word) => {
        if (word.tier === 2 || word.highlightTier === "red-pill") {
          return word.text.replace(/\S.*/u, "[!$&!]");
        }
        if (word.isHighlight) {
          return word.text.replace(/\S.*/u, "[$&]");
        }
        return word.text;
      }).join("");
      const line = formatAssAccentLine(assembled);
      events.push(`Dialogue: 0,${formatAssTime(cue.start)},${formatAssTime(cue.end)},Default,,0,0,0,,${line}`);
    }
  }

  return header.concat(events).join("\n") + "\n";
}

export function writeAssSubtitles(storyboard, timing, outPath) {
  const abs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const content = buildAssSubtitles(storyboard, timing);
  fs.writeFileSync(abs, content, "utf8");
  return abs;
}
