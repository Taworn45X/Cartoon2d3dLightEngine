/**
 * Canonical shot timeline: which shot is on screen at time t.
 *
 * Policy (shared with engine-2d `resolve_active_shot`, keep both in sync):
 *   - Shot i owns the window [windowStart_i, windowEnd_i):
 *       windowStart_0 = 0                      (lead-in before the first word belongs to shot 1)
 *       windowStart_i = chunk_{i-1}.end        (the cut happens right after the previous line's tail,
 *                                               so a shot's `pause` is spent on its own picture)
 *       windowEnd_i   = chunk_i.end, last shot = timing.duration (outro holds the last shot)
 *   - phase:
 *       "lead"   t < chunk.start              (pre-speech silence / pause of this shot)
 *       "speech" chunk.start <= t < chunk.end
 *       "tail"   t >= chunk.end               (only possible on the last shot: outro)
 *   - progress       = normalized position inside the full window (drives camera rails; never frozen)
 *   - speechProgress = normalized position inside the spoken chunk (0 during lead, 1 during tail)
 *
 * Chunks are matched to shots by key, then shotId, then index (legacy timing files).
 * Shots with no chunk get an evenly divided window so old storyboards without timing still play.
 */

function chunkForShot(shot, index, chunks) {
  return (
    chunks.find((c) => c.key === shot.key) ||
    chunks.find((c) => c.shotId && c.shotId === shot.id) ||
    chunks[index] ||
    null
  );
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/**
 * Build the ordered list of shot windows once per storyboard/timing pair.
 * @param {{ shots?: Array<{ id: string, key: string }> }} storyboard
 * @param {{ duration?: number, chunks?: Array<{ key: string, shotId?: string, start: number, end: number }> }} timing
 */
export function buildShotWindows(storyboard, timing) {
  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const chunks = Array.isArray(timing?.chunks) ? timing.chunks : [];
  const duration = Math.max(0.001, Number(timing?.duration) || shots.length * 3 || 1);
  if (!shots.length) return [];

  const matched = shots.map((shot, i) => chunkForShot(shot, i, chunks));
  const allMatched = matched.every(Boolean);

  if (!allMatched) {
    // Legacy / missing timing: divide duration evenly; treat whole slot as speech.
    const slot = duration / shots.length;
    return shots.map((shot, i) => ({
      shot,
      index: i,
      chunk: { key: shot.key, shotId: shot.id, start: i * slot, end: (i + 1) * slot, words: [] },
      windowStart: i * slot,
      windowEnd: i === shots.length - 1 ? duration : (i + 1) * slot,
    }));
  }

  return shots.map((shot, i) => {
    const chunk = matched[i];
    const windowStart = i === 0 ? 0 : Number(matched[i - 1].end);
    const windowEnd = i === shots.length - 1 ? Math.max(duration, Number(chunk.end)) : Number(chunk.end);
    return { shot, index: i, chunk, windowStart, windowEnd };
  });
}

/**
 * Resolve the active shot at time t.
 * @returns {{ shot: object|null, chunk: object|null, index: number, progress: number,
 *            speechProgress: number, phase: "lead"|"speech"|"tail", windowStart: number, windowEnd: number,
 *            timeToSpeechSec: number, timeToEndSec: number, nextShot: object|null }}
 */
export function resolveShotAtTime(t, storyboard, timing, windows = null) {
  const list = windows || buildShotWindows(storyboard, timing);
  if (!list.length) {
    return {
      shot: null,
      chunk: null,
      index: 0,
      progress: 0,
      speechProgress: 0,
      phase: "lead",
      windowStart: 0,
      windowEnd: 0,
      timeToSpeechSec: 0,
      timeToEndSec: 0,
      nextShot: null,
    };
  }
  const time = Math.max(0, Number(t) || 0);

  let w = list[list.length - 1];
  for (const candidate of list) {
    if (time < candidate.windowEnd) {
      w = candidate;
      break;
    }
  }

  const { chunk } = w;
  const start = Number(chunk.start);
  const end = Number(chunk.end);
  const phase = time < start ? "lead" : time < end ? "speech" : "tail";
  return {
    shot: w.shot,
    chunk,
    index: w.index,
    progress: clamp01((time - w.windowStart) / Math.max(0.001, w.windowEnd - w.windowStart)),
    speechProgress: clamp01((time - start) / Math.max(0.001, end - start)),
    phase,
    windowStart: w.windowStart,
    windowEnd: w.windowEnd,
    timeToSpeechSec: Math.max(0, start - time),
    timeToEndSec: Math.max(0, w.windowEnd - time),
    nextShot: w.index + 1 < list.length ? list[w.index + 1].shot : null,
  };
}

function cleanWordToken(raw) {
  return String(raw ?? "")
    .replace(/\[!|!\]|[\[\]]/g, "")
    .trim()
    .toLowerCase();
}

function getWordText(item) {
  return cleanWordToken(item?.word ?? item?.w ?? "");
}

function getWordStart(item) {
  const raw = item?.start ?? item?.s;
  return raw === undefined || raw === null ? NaN : Number(raw);
}

/**
 * Resolve a Thai/EN `atWord` query inside a shot's `chunk.words[]` into normalized
 * window progress `[0..1]`. Supports both `{ w, s, e }` (from `align.mjs`) and
 * `{ word, start, end }`. Falls back to `fallback` if word timings are missing.
 */
export function resolveAtWordProgress(wordQuery, windowInfo, fallback = 0.5) {
  const words = windowInfo?.chunk?.words;
  if (!wordQuery || !Array.isArray(words) || words.length === 0) return fallback;
  const clean = cleanWordToken(wordQuery);
  if (!clean) return fallback;

  let hit =
    words.find((w) => getWordText(w) === clean) ||
    words.find((w) => getWordText(w).includes(clean));

  // If Thai word segmentation split a multi-word query across consecutive entries, match joined span starting at words[i].
  if (!hit && clean.length >= 2) {
    for (let i = 0; i < words.length; i++) {
      const firstPart = getWordText(words[i]);
      if (!firstPart || !clean.startsWith(firstPart)) continue;
      let joined = firstPart;
      for (let j = i + 1; j < Math.min(words.length, i + 6); j++) {
        const part = getWordText(words[j]);
        if (!part) continue;
        joined += part;
        if (joined.startsWith(clean)) {
          hit = words[i];
          break;
        }
        if (!clean.startsWith(joined)) break;
      }
      if (hit) break;
    }
  }

  const startSec = getWordStart(hit);
  if (!hit || !Number.isFinite(startSec)) return fallback;
  const ws = Number(windowInfo.windowStart ?? windowInfo.chunk?.start ?? 0);
  const we = Number(windowInfo.windowEnd ?? windowInfo.chunk?.end ?? ws + 1);
  return clamp01((startSec - ws) / Math.max(0.001, we - ws));
}

/**
 * Non-mutatingly resolve `atWord` fields in `cameraBeats[]`, `fxCards[]`,
 * `actors[].expressionBeats[]`, and `actors[].sequence[]` into numeric `[0..1]` timings.
 */
export function resolveShotWordTimestamps(shot, windowInfo) {
  if (!shot || typeof shot !== "object" || !windowInfo?.chunk?.words?.length) return shot;
  const out = { ...shot };
  if (Array.isArray(shot.cameraBeats)) {
    out.cameraBeats = shot.cameraBeats.map((b) =>
      b && b.atWord && b.at === undefined
        ? { ...b, at: resolveAtWordProgress(b.atWord, windowInfo, 0.5) }
        : b
    );
  }
  if (Array.isArray(shot.fxCards)) {
    out.fxCards = shot.fxCards.map((f) =>
      f && f.atWord && f.at === undefined
        ? { ...f, at: resolveAtWordProgress(f.atWord, windowInfo, 0.45) }
        : f
    );
  }
  if (Array.isArray(shot.actors)) {
    out.actors = shot.actors.map((a) => {
      if (!a || typeof a !== "object") return a;
      let nextA = a;
      if (Array.isArray(a.expressionBeats)) {
        nextA = {
          ...nextA,
          expressionBeats: a.expressionBeats.map((eb) =>
            eb && eb.atWord && eb.at === undefined
              ? { ...eb, at: resolveAtWordProgress(eb.atWord, windowInfo, 0.5) }
              : eb
          ),
        };
      }
      if (Array.isArray(a.sequence)) {
        nextA = {
          ...nextA,
          sequence: a.sequence.map((st) =>
            st && st.atWord && st.start === undefined
              ? { ...st, start: resolveAtWordProgress(st.atWord, windowInfo, 0.35) }
              : st
          ),
        };
      }
      return nextA;
    });
  }
  return out;
}
