/**
 * Thai & English deterministic karaoke subtitle renderer for 1080x1920 9:16 frames.
 * Uses Intl.Segmenter("th"), SUB_GLUE phrase merging, COMB combining-mark protection,
 * Kanit font family, and timed phrase changes in the 9:16 safe lane.
 */

export const COMB = /[ัิ-ฺ็-๎]/;
const COMB_ONLY_RE = /^[ัิ-ฺ็-๎]+$/;
const THAI_CHAR_RE = /[\u0E00-\u0E7F]/;
const THAI_LEADING_VOWEL_RE = /^[เแโใไ]+$/;
const THAI_REPEAT_RE = /^[ๆฯ]/;
const THAI_LOANWORD_TAIL_RE = /^[\u0E01-\u0E2E]{1,2}์$/;
const SHORT_NUMBER_RE = /^\d{1,3}$/;

export const SAFE_SUBTITLE_LANE = Object.freeze({
  xMin: 96,
  xMax: 904,
  yMin: 1340,
  yMax: 1520,
});

const MAX_CUE_WORDS = 3;
const MAX_CUE_CHARS = 26;
const FONT_SIZE = 72;

export const DEFAULT_SUB_GLUE = Object.freeze([
  "อย่างไรก็ตาม",
  "เพราะฉะนั้น",
  "นอกจากนี้",
  "ในที่สุด",
  "ไม่เป็นไร",
  "ตลอดเวลา",
]);

/**
 * Parse `[accent]` and `[!red pill!]` brackets from a caption line into plain characters,
 * highlight flags, and 3-tier highlight levels (0 = plain, 1 = gold, 2 = red-pill).
 * @param {string} rawText
 * @returns {{ plain: string[], hl: boolean[], tiers: number[], bracketPhrases: string[] }}
 */
export function parseAccentText(rawText) {
  const text = String(rawText ?? "");
  const plain = [];
  const hl = [];
  const tiers = [];
  const bracketPhrases = [];

  let i = 0;
  while (i < text.length) {
    if (text[i] === "[") {
      const close = text.indexOf("]", i + 1);
      if (close < 0) {
        for (let k = i + 1; k < text.length; k++) {
          plain.push(text[k]);
          hl.push(true);
          tiers.push(1);
        }
        break;
      }
      const isRedPill = text[i + 1] === "!" && close > i + 2 && text[close - 1] === "!";
      const inner = isRedPill ? text.slice(i + 2, close - 1) : text.slice(i + 1, close);
      const tier = isRedPill ? 2 : 1;
      for (const ch of inner) {
        plain.push(ch);
        hl.push(true);
        tiers.push(tier);
      }
      if (inner && !/\s/.test(inner)) {
        bracketPhrases.push(inner);
      }
      i = close + 1;
    } else {
      plain.push(text[i]);
      hl.push(false);
      tiers.push(0);
      i += 1;
    }
  }

  return { plain, hl, tiers, bracketPhrases };
}

/**
 * Segment Thai text using built-in Intl.Segmenter("th", { granularity: "word" }),
 * falling back safely to whitespace/script-boundary splitting if unavailable.
 * @param {string} text
 * @param {string} lang
 * @returns {Array<{ segment: string, isWordLike: boolean }>}
 */
function segmentThaiText(text, lang) {
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const seg = new Intl.Segmenter(lang.startsWith("th") ? lang : "th", { granularity: "word" });
    return [...seg.segment(text)];
  }
  return text
    .split(/(\s+|[^\s\u0E00-\u0E7F]+)/)
    .filter(Boolean)
    .map((segment) => ({
      segment,
      isWordLike: THAI_CHAR_RE.test(segment) || /[\p{L}\p{N}]/u.test(segment),
    }));
}

/**
 * Segment a plain string into karaoke word tokens, keeping Thai combining marks,
 * leading vowels, repetition marks, loanword silent tails, and punctuation attached
 * cleanly to real word boundaries, and merging glued phrases.
 * @param {string} plainText
 * @param {{ lang?: string, glue?: Iterable<string> }} [opts]
 * @returns {string[]}
 */
export function tokenizeLine(plainText, opts = {}) {
  const lang = opts.lang || "th";
  const s = String(plainText ?? "");
  if (!s) return [];
  const thai = lang.startsWith("th") || THAI_CHAR_RE.test(s);

  if (!thai) {
    return s.split(/(\s+)/).filter(Boolean);
  }

  const out = [];
  for (const { segment, isWordLike } of segmentThaiText(s, lang)) {
    const prev = out.length > 0 ? out[out.length - 1] : "";
    const hasPrevWord = prev.trim() !== "";
    const isStandaloneComb = COMB_ONLY_RE.test(segment) || COMB.test(segment[0]);
    const isThaiRepeat = THAI_REPEAT_RE.test(segment);
    const isLoanwordTail = THAI_LOANWORD_TAIL_RE.test(segment) && THAI_CHAR_RE.test(prev);
    const prevIsOrphanLeadingVowel = hasPrevWord && THAI_LEADING_VOWEL_RE.test(prev);
    const shouldGluePrev =
      hasPrevWord &&
      ((!isWordLike && segment.trim() !== "") ||
        isStandaloneComb ||
        isThaiRepeat ||
        isLoanwordTail ||
        (prevIsOrphanLeadingVowel && segment.trim() !== ""));

    if (shouldGluePrev) {
      out[out.length - 1] += segment;
    } else {
      out.push(segment);
    }
  }

  const glueSet = new Set([...DEFAULT_SUB_GLUE, ...(opts.glue || [])]);
  for (let i = 0; i < out.length; i++) {
    for (let n = Math.min(4, out.length - i); n >= 2; n--) {
      const joined = out.slice(i, i + n).join("");
      if (glueSet.has(joined)) {
        out.splice(i, n, joined);
        break;
      }
    }
  }

  return out;
}

/**
 * Inject scoped CSS for Kanit karaoke subtitles inside the 9:16 safe lane.
 * @param {Document} doc
 */
function ensureSubtitleStyles(doc) {
  if (doc.getElementById("lightengine-subtitles-style")) return;
  const style = doc.createElement("style");
  style.id = "lightengine-subtitles-style";
  style.textContent = `
    #captions.le-captions {
      position: absolute;
      left: ${SAFE_SUBTITLE_LANE.xMin}px;
      top: ${SAFE_SUBTITLE_LANE.yMin}px;
      width: ${SAFE_SUBTITLE_LANE.xMax - SAFE_SUBTITLE_LANE.xMin}px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      text-align: center;
      pointer-events: none;
      z-index: 30;
      font-family: "Kanit", "Noto Sans Thai", sans-serif;
    }
    #captions.le-captions .le-speaker-pill {
      display: none;
      align-items: center;
      justify-content: center;
      max-width: 100%;
      padding: 4px 18px;
      border-radius: 999px;
      background: rgba(16, 18, 26, 0.88);
      border: 2px solid rgba(255, 255, 255, 0.28);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
      color: #f1f5f9;
      font-size: 22px;
      font-weight: 700;
      line-height: 1.34;
      letter-spacing: 0.3px;
      overflow-wrap: break-word;
      -webkit-text-stroke: 0px transparent;
      paint-order: normal;
      text-shadow: none;
      will-change: opacity;
    }
    #captions.le-captions .cap {
      display: none;
      width: 100%;
      line-height: 1.34;
      font-size: ${FONT_SIZE}px;
      font-weight: 800;
      letter-spacing: 0.2px;
      color: #ffffff;
      -webkit-text-stroke: 13px #0d0f14;
      paint-order: stroke fill;
      text-shadow: 0 6px 18px rgba(0, 0, 0, 0.78);
      white-space: nowrap;
    }
    #captions.le-captions .cap .line {
      display: inline-block;
    }
    #captions.le-captions .cap .w {
      position: relative;
      display: inline-block;
      white-space: pre;
      transform-origin: center bottom;
      will-change: transform, opacity, color;
    }
    #captions.le-captions .cap .w.red-pill {
      background: linear-gradient(180deg, #ef4444 0%, #dc2626 100%);
      color: #ffffff;
      -webkit-text-stroke: 0px transparent;
      paint-order: normal;
      padding: 4px 18px 6px;
      margin: 0 5px;
      border-radius: 16px;
      border: 3px solid #0d0f14;
      box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.28), 0 6px 0 #0d0f14, 0 10px 20px rgba(0, 0, 0, 0.52);
      text-shadow: 0 2px 4px rgba(0, 0, 0, 0.35);
      line-height: 1.32;
    }
    #captions.le-captions.viral-pop .cap {
      font-size: 86px;
      -webkit-text-stroke: 12px #0d0f14;
    }
    #captions.le-captions.viral-pop .cap .w {
      padding: 0 3px;
    }
    #captions.le-captions.viral-pop .cap .w.hl {
      transform-origin: center center;
    }
    #captions.le-captions.viral-pop .le-speaker-pill {
      display: none;
    }
    .le-landscape .le-captions,
    #captions.le-captions.le-landscape {
      left: 50%;
      top: auto;
      bottom: 6.5%;
      width: auto;
      max-width: 82%;
      transform: translateX(-50%);
    }
    .le-landscape .le-captions .cap,
    #captions.le-captions.le-landscape .cap {
      font-size: 62px;
      -webkit-text-stroke: 11px #0d0f14;
    }
    .le-landscape .le-captions.viral-pop .cap,
    #captions.le-captions.le-landscape.viral-pop .cap {
      font-size: 72px;
      -webkit-text-stroke: 13px #0d0f14;
    }
  `;
  doc.head.appendChild(style);
}

/**
 * Resolve word start times per character index from timing chunk words or linear fallback.
 * @param {string[]} plainChars
 * @param {{ start?: number, end?: number, words?: Array<{ w: string, s: number, e: number }> }} chunk
 * @returns {number[]}
 */
function buildCharTimes(plainChars, chunk) {
  const start = Number(chunk?.start ?? 0);
  const end = Number(chunk?.end ?? start + 2.0);
  const dur = Math.max(0.25, end - start);
  const n = Math.max(1, plainChars.length);
  const times = plainChars.map((_, k) => start + (k / n) * Math.max(0.2, dur - 0.15));

  const words = Array.isArray(chunk?.words) ? chunk.words : [];
  if (!words.length) return times;

  const plainStr = plainChars.join("");
  let cursor = 0;
  for (const wObj of words) {
    const token = String(wObj?.w ?? "");
    if (!token) continue;
    const foundAt = plainStr.indexOf(token, cursor);
    if (foundAt >= 0) {
      const len = [...token].length;
      const wStart = Number(wObj.s ?? start);
      const wEnd = Number(wObj.e ?? wStart + 0.15);
      for (let k = 0; k < len; k++) {
        const charIdx = [...plainStr.slice(0, foundAt)].length + k;
        if (charIdx < times.length) {
          times[charIdx] = wStart + (k / Math.max(1, len)) * Math.max(0.02, wEnd - wStart);
        }
      }
      cursor = foundAt + token.length;
    }
  }
  return times;
}

/**
 * Split a shot's caption into short cues using the existing Thai word timings.
 * @param {string} rawText
 * @param {{ start: number, end: number, words?: Array<{ w: string, s: number, e: number }> }} chunk
 * @param {{ lang?: string, glue?: Iterable<string> }} [opts]
 * @returns {Array<{ text: string, start: number, end: number, words: Array<{ text: string, t0: number, isHighlight: boolean }> }>}
 */
export function buildCaptionCues(rawText, chunk, opts = {}) {
  const start = Number(chunk.start ?? 0);
  const end = Number(chunk.end ?? start);
  if (!(end > start)) return [];

  const { plain, hl, tiers, bracketPhrases } = parseAccentText(rawText);
  const charTimes = buildCharTimes(plain, chunk);
  const segments = tokenizeLine(plain.join(""), {
    lang: opts.lang,
    glue: [...(opts.glue || []), ...bracketPhrases],
  });
  const isViralPop = opts.subtitleStyle === "viral-pop";
  const maxWords = isViralPop
    ? Math.min(3, Math.max(1, Number(opts.maxWords) || 2))
    : Number.isFinite(Number(opts.maxWords)) ? Math.max(1, Number(opts.maxWords)) : MAX_CUE_WORDS;
  const viralMaxCharsCap = opts.isLandscape ? 24 : 16;
  const maxChars = isViralPop
    ? Number.isFinite(Number(opts.maxChars)) ? Math.min(viralMaxCharsCap, Math.max(1, Number(opts.maxChars))) : viralMaxCharsCap
    : Number.isFinite(Number(opts.maxChars)) ? Math.max(1, Number(opts.maxChars)) : MAX_CUE_CHARS;

  const isThai = (opts.lang || "th").startsWith("th") || THAI_CHAR_RE.test(plain.join(""));
  const groups = [];
  let words = [];
  let width = 0;
  let charIndex = 0;
  let space = "";
  let prevWasSpaceBreak = false;
  for (const segment of segments) {
    const index = charIndex;
    const length = [...segment].length;
    charIndex += length;
    if (!segment.trim()) {
      space = " ";
      continue;
    }
    const prevWordText = words.length ? words[words.length - 1].text.trim() : "";
    const keepNumberWithUnit = isViralPop && isThai && space && SHORT_NUMBER_RE.test(prevWordText);
    const thaiSpaceClauseBreak = isViralPop && isThai && Boolean(space) && words.length > 0 && !keepNumberWithUnit;
    if (words.length && (thaiSpaceClauseBreak || words.length === maxWords || width + space.length + length > maxChars)) {
      groups.push({ words, width, brokeOnSpace: prevWasSpaceBreak });
      words = [];
      width = 0;
      prevWasSpaceBreak = thaiSpaceClauseBreak;
    }
    const prefix = words.length ? space : "";
    const tier = tiers[index] ?? (hl[index] ? 1 : 0);
    const highlightTier = tier === 2 ? "red-pill" : tier === 1 ? "gold" : "none";
    words.push({
      text: prefix + segment,
      t0: charTimes[index] ?? start,
      isHighlight: Boolean(hl[index]),
      tier,
      highlightTier,
    });
    width += prefix.length + length;
    space = "";
  }
  if (words.length) groups.push({ words, width, brokeOnSpace: prevWasSpaceBreak });

  // Merge a trailing 1-word Thai orphan into the previous group within the same clause
  // when viral-pop allows up to 3 words and the cue still fits maxChars.
  if (isViralPop && isThai) {
    const merged = [];
    for (let i = 0; i < groups.length; i++) {
      const cur = groups[i];
      const prev = merged[merged.length - 1];
      if (
        prev &&
        !cur.brokeOnSpace &&
        cur.words.length === 1 &&
        prev.words.length + cur.words.length <= 3 &&
        prev.width + cur.width <= maxChars &&
        (i === groups.length - 1 || groups[i + 1].brokeOnSpace)
      ) {
        prev.words.push(...cur.words);
        prev.width += cur.width;
      } else {
        merged.push(cur);
      }
    }
    groups.splice(0, groups.length, ...merged);
  }
  const cueGroups = groups.map((g) => g.words);

  // A fallback word can share a timestamp with its neighbor. Keep the cues in order
  // and reserve one video frame per cue when the duration allows it.
  const minSpan = Math.min(1 / 30, (end - start) / Math.max(1, cueGroups.length));
  let previousStart = start - minSpan;
  const starts = cueGroups.map((group, index) => {
    const latest = end - (cueGroups.length - index) * minSpan;
    previousStart = Math.min(latest, Math.max(previousStart + minSpan, group[0].t0));
    return previousStart;
  });
  return cueGroups.map((group, index) => ({
    text: group.map((word) => word.text).join(""),
    start: starts[index],
    end: starts[index + 1] ?? end,
    words: group,
  }));
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutBack(x) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function resolveSpeakerLabel(shot) {
  if (typeof shot?.speakerLabel === "string" && shot.speakerLabel.trim()) {
    return shot.speakerLabel.trim();
  }
  return "";
}

/**
 * Create a deterministic, pure-seek subtitle renderer bound to a container element.
 * @param {HTMLElement} container
 * @param {object} storyboard
 * @param {object} timing
 * @param {{ lang?: string, glue?: string[], accentColor?: string, baseColor?: string }} [opts]
 */
export function createSubtitleRenderer(container, storyboard, timing, opts = {}) {
  const doc = container.ownerDocument;
  ensureSubtitleStyles(doc);
  const subtitleStyle = opts.subtitleStyle || storyboard?.subtitleStyle || "";
  const isViralPop = subtitleStyle === "viral-pop";
  const isLandscape = Number(opts?.width || storyboard?.meta?.width || 1080) > Number(opts?.height || storyboard?.meta?.height || 1920);
  container.classList?.add?.("le-captions");
  if (isLandscape) container.classList?.add?.("le-landscape");
  else container.classList?.remove?.("le-landscape");
  if (isViralPop) container.classList?.add?.("viral-pop");
  else container.classList?.remove?.("viral-pop");
  container.innerHTML = "";

  const speakerEl = doc.createElement("div");
  speakerEl.className = "le-speaker-pill";
  container.appendChild(speakerEl);

  const lang = opts.lang || doc.documentElement.lang || "th";
  const accentColor = opts.accentColor || "#ffd23f";
  const baseColor = opts.baseColor || "#ffffff";
  const globalGlue = Array.isArray(globalThis.SUB_GLUE) ? globalThis.SUB_GLUE : [];

  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const chunks = Array.isArray(timing?.chunks) ? timing.chunks : [];
  const chunkByKey = new Map(chunks.map((c) => [c.key, c]));
  const chunkByShotId = new Map(chunks.map((c) => [c.shotId, c]));

  let cursorTime = 0;
  const entries = shots.flatMap((shot, i) => {
    const chunk = chunkByKey.get(shot.key) || chunkByShotId.get(shot.id) || chunks[i] || {
      key: shot.key,
      shotId: shot.id,
      start: cursorTime,
      end: cursorTime + Math.max(1.5, Number(shot.pause || 0) + 2.0),
      words: [],
    };
    cursorTime = Number(chunk.end ?? cursorTime + 2.0);

    const speakerLabel = resolveSpeakerLabel(shot);
    const forceSpeakerLabel = shot?.forceSpeakerLabel === true;
    const cues = buildCaptionCues(shot.t, chunk, {
      lang,
      glue: [...globalGlue, ...(opts.glue || [])],
      subtitleStyle,
      ...(isLandscape ? { isLandscape: true } : {}),
    });
    const shotStart = cues[0]?.start ?? Number(chunk.start ?? 0);
    return cues.map((cue, cueIndex) => {
      const el = doc.createElement("div");
      el.className = "cap";
      el.id = `cap-${i}-${cueIndex}`;
      const line = doc.createElement("span");
      line.className = "line";
      const words = cue.words.map((word) => {
        const isRed = word.tier === 2 || word.highlightTier === "red-pill";
        if (isRed && word.text.startsWith(" ")) {
          line.appendChild(doc.createTextNode(" "));
        }
        const span = doc.createElement("span");
        span.className = isRed ? "w hl red-pill" : word.isHighlight ? "w hl" : "w";
        span.textContent = isRed ? word.text.trimStart() : word.text;
        line.appendChild(span);
        return { ...word, el: span, t0: Math.max(cue.start, word.t0 - 0.04) };
      });
      el.appendChild(line);
      container.appendChild(el);
      return { ...cue, speakerLabel, forceSpeakerLabel, shotStart, el, line, words };
    });
  });

  let visible;
  function seek(t) {
    const entry = entries.findLast((candidate) => t >= candidate.start && t < candidate.end);
    if (entry !== visible) {
      if (visible) visible.el.style.display = "none";
      visible = entry;
      if (entry) entry.el.style.display = "block";
    }
    if (!entry) {
      speakerEl.style.display = "none";
      return;
    }

    const showSpeaker = Boolean(entry.speakerLabel) && (!isViralPop || entry.forceSpeakerLabel === true);
    if (showSpeaker) {
      if (speakerEl.textContent !== entry.speakerLabel) {
        speakerEl.textContent = entry.speakerLabel;
      }
      speakerEl.style.display = "inline-flex";
      speakerEl.style.opacity = String(clamp01((t - entry.shotStart) / 0.12));
    } else {
      speakerEl.style.display = "none";
    }

    if (!entry.fitted) {
      const maxWidth = container.clientWidth - 36; // Reserve space for stroke, red-pill shadow, and pop animation.
      if (maxWidth > 0 && entry.line.offsetWidth > maxWidth) {
        entry.line.style.transform = `scale(${maxWidth / entry.line.offsetWidth})`;
      }
      entry.fitted = true;
    }
    const lineIn = clamp01((t - entry.start) / 0.12);
    entry.el.style.opacity = String(lineIn);
    entry.el.style.transform = `translateY(${((1 - lineIn) * 10).toFixed(2)}px)`;

    for (let wordIdx = 0; wordIdx < entry.words.length; wordIdx++) {
      const word = entry.words[wordIdx];
      const dt = t - word.t0;
      const isActiveWindow = dt >= -0.02 && dt < 0.36;
      let popAmount = 0;
      if (isActiveWindow) {
        const u = clamp01((dt + 0.02) / 0.38);
        popAmount = u < 0.4 ? easeOutBack(u / 0.4) : 1 - clamp01((u - 0.4) / 0.6);
      }
      const ty = -4 * popAmount;
      const sc = 1 + (isViralPop ? 0.16 : 0.08) * popAmount;
      const isAccent = word.tier === 1 || word.tier === 2 || word.isHighlight;
      const tiltDeg = isViralPop && isAccent ? (wordIdx % 2 === 0 ? -2 : 2) * popAmount : 0;
      word.el.style.opacity = "1";
      word.el.style.zIndex = isActiveWindow ? "2" : "1";
      word.el.style.transform = isViralPop
        ? `translateY(${ty.toFixed(2)}px) scale(${sc.toFixed(3)}) rotate(${tiltDeg.toFixed(2)}deg)`
        : `translateY(${ty.toFixed(2)}px) scale(${sc.toFixed(3)})`;
      if (word.tier === 2 || word.highlightTier === "red-pill") {
        word.el.style.color = "#ffffff";
      } else if (word.tier === 1 || word.isHighlight || isActiveWindow) {
        word.el.style.color = accentColor;
      } else {
        word.el.style.color = baseColor;
      }
    }
  }

  return {
    seek,
    getVisibleBounds() {
      if (!visible) return [];
      const r = visible.line.getBoundingClientRect();
      if (!r.width || !r.height) return [];
      return [{ id: visible.el.id, x: r.left, y: r.top, w: r.width, h: r.height, text: visible.line.textContent || "" }];
    },
  };
}
