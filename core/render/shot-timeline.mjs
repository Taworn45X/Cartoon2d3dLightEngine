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

function isSilentShot(shot) {
  if (!shot || typeof shot !== "object") return false;
  return shot.silent === true || (!String(shot.t || "").trim() && Number(shot.sec) > 0);
}

function chunkForShot(shot, index, chunks) {
  const byKey = chunks.find((c) => c.key === shot.key);
  if (byKey) return byKey;
  const byId = chunks.find((c) => c.shotId && c.shotId === shot.id);
  if (byId) return byId;
  if (isSilentShot(shot)) return null;
  return chunks[index] || null;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function roundBoundary(n) {
  return Math.round(n * 1000) / 1000;
}

function getShotSec(shot) {
  const sec = Number(shot?.sec);
  return Number.isFinite(sec) && sec > 0 ? sec : 3;
}

/**
 * Derive fallback timing from storyboard shots when timing.json is missing or has empty chunks.
 * Accumulates each shot's `sec` (using 3.0s only for legacy shots without a valid positive `sec`)
 * and rounds cumulative boundaries once.
 * @param {{ shots?: Array<{ id?: string, key?: string, sec?: number, t?: string, silent?: boolean }> }} storyboard
 */
export function buildFallbackTiming(storyboard) {
  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  if (!shots.length) {
    return { duration: 1, chunks: [] };
  }
  let rawCursor = 0;
  let prevEnd = 0;
  const chunks = shots.map((shot) => {
    const start = prevEnd;
    rawCursor += getShotSec(shot);
    const end = roundBoundary(rawCursor);
    prevEnd = end;
    const silent = isSilentShot(shot);
    return {
      key: shot.key,
      shotId: shot.id,
      start,
      end,
      words: [],
      ...(silent ? { silent: true } : {}),
    };
  });
  return {
    duration: Math.max(0.001, prevEnd),
    chunks,
  };
}

/**
 * Build the ordered list of shot windows once per storyboard/timing pair.
 * @param {{ shots?: Array<{ id: string, key: string }> }} storyboard
 * @param {{ duration?: number, chunks?: Array<{ key: string, shotId?: string, start: number, end: number }> }} timing
 */
export function buildShotWindows(storyboard, timing) {
  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const rawChunks = Array.isArray(timing?.chunks) ? timing.chunks : [];
  if (!shots.length) return [];

  if (rawChunks.length === 0) {
    const fallback = buildFallbackTiming(storyboard);
    return shots.map((shot, i) => {
      const chunk = fallback.chunks[i];
      return {
        shot,
        index: i,
        chunk,
        windowStart: chunk.start,
        windowEnd: chunk.end,
      };
    });
  }

  const chunks = rawChunks;
  const duration = Math.max(0.001, Number(timing?.duration) || shots.length * 3 || 1);

  const matched = shots.map((shot, i) => chunkForShot(shot, i, chunks));
  const hasExplicitSec = shots.some((shot) => Number(shot?.sec) > 0);
  const allMatched = matched.every(Boolean);

  if (!allMatched) {
    // Mixed timing (e.g. silent v2 beats with no TTS chunk alongside timed spoken beats)
    const anyMatched = matched.some(Boolean);
    if (anyMatched || hasExplicitSec) {
      let rawCursor = 0;
      let cursor = 0;
      const result = [];
      for (let i = 0; i < shots.length; i++) {
        const shot = shots[i];
        const silent = isSilentShot(shot);
        const existing = matched[i];
        const shotSec = getShotSec(shot);
        if (existing && !silent) {
          const windowStart = i === 0 ? 0 : cursor;
          const chunkEnd = Number(existing.end);
          const windowEnd = Math.max(windowStart + 0.001, chunkEnd);
          result.push({
            shot,
            index: i,
            chunk: existing,
            windowStart,
            windowEnd,
          });
          rawCursor = windowEnd;
          cursor = windowEnd;
        } else {
          const windowStart = cursor;
          rawCursor += shotSec;
          const windowEnd = roundBoundary(rawCursor);
          const chunk = silent
            ? { key: shot.key, shotId: shot.id, start: windowStart, end: windowEnd, words: [], silent: true }
            : existing
              ? { ...existing }
              : { key: shot.key, shotId: shot.id, start: windowStart, end: windowEnd, words: [] };
          result.push({
            shot,
            index: i,
            chunk,
            windowStart,
            windowEnd,
          });
          cursor = windowEnd;
        }
      }
      if (result.length > 0 && duration > result[result.length - 1].windowEnd && !hasExplicitSec) {
        result[result.length - 1].windowEnd = duration;
      }
      return result;
    }

    // Legacy fallback: accumulate shot sec (3.0s each when missing).
    const fallback = buildFallbackTiming(storyboard);
    return shots.map((shot, i) => {
      const chunk = fallback.chunks[i];
      return {
        shot,
        index: i,
        chunk,
        windowStart: chunk.start,
        windowEnd: chunk.end,
      };
    });
  }

  return shots.map((shot, i) => {
    const rawChunk = matched[i];
    const silent = isSilentShot(shot);
    const chunk = silent ? { ...rawChunk, words: [], silent: true } : rawChunk;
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
  if (!shot || typeof shot !== "object" || isSilentShot(shot) || !windowInfo?.chunk?.words?.length) return shot;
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

// --- P1-C Cross-cut character state continuity (pure, stateless, deterministic) ---

export const CONTINUITY_RELEASE_ACTIONS = Object.freeze([
  "put_down",
  "drop",
  "drop_spill",
  "throw_at",
  "splash_throw",
  "hand_over",
  "release",
  "discard",
]);

const CONTINUITY_RELEASE_SET = new Set(CONTINUITY_RELEASE_ACTIONS);
const CONTINUITY_PICKUP_ACTIONS = new Set(["pick_up", "grab_hold", "hold", "carry"]);

function hasOwnDefined(obj, key) {
  return Boolean(obj && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined);
}

function normContStr(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normContHeldItem(raw) {
  if (raw === null || raw === false) return null;
  const s = normContStr(raw);
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower === "none" || lower === "empty") return null;
  return s;
}

function normContTarget(raw) {
  if (raw === null || raw === false) return null;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s || s.toLowerCase() === "none") return null;
    return s;
  }
  if (Array.isArray(raw) && raw.length >= 2) {
    const coords = raw.map((n) => Number(n));
    if (coords.every((n) => Number.isFinite(n))) {
      return Object.freeze(coords);
    }
  }
  return null;
}

function normContFacingDir(rawDir, rawFacing) {
  if (rawDir === null || rawDir === false) return { specified: true, value: null };
  if (rawDir !== undefined) {
    const n = Number(rawDir);
    if (Number.isFinite(n) && n !== 0) {
      return { specified: true, value: n < 0 ? -1 : 1 };
    }
    return { specified: true, value: null };
  }
  if (typeof rawFacing === "string") {
    const f = rawFacing.trim().toLowerCase();
    if (f.includes("left")) return { specified: true, value: -1 };
    if (f.includes("right")) return { specified: true, value: 1 };
  }
  return { specified: false, value: null };
}

function classifyShotKind(shot) {
  if (shot && typeof shot === "object") {
    if (shot.montage) return "montage";
    if (shot.insertSvg) return "insertSvg";
  }
  return "scene";
}

function extractActorActionSteps(actorSpec, shot, isPrimaryActor) {
  const steps = [];
  if (Array.isArray(actorSpec?.sequence)) {
    const sorted = actorSpec.sequence
      .filter((st) => st && typeof st === "object" && normContStr(st.type))
      .map((st, i) => ({ st, i, start: Number.isFinite(Number(st.start)) ? Number(st.start) : i }))
      .sort((a, b) => a.start - b.start || a.i - b.i);
    for (const { st } of sorted) {
      steps.push({
        type: normContStr(st.type),
        object: normContHeldItem(st.object ?? st.item ?? st.hold),
        target: hasOwnDefined(st, "target") ? normContTarget(st.target) : undefined,
        hasTarget: hasOwnDefined(st, "target"),
        lookAt: hasOwnDefined(st, "lookAt") ? normContStr(st.lookAt) : undefined,
        hasLookAt: hasOwnDefined(st, "lookAt"),
      });
    }
  }
  if (steps.length === 0) {
    const directAction = normContStr(actorSpec?.action) || (isPrimaryActor ? normContStr(shot?.action) : null);
    if (directAction) {
      steps.push({
        type: directAction,
        object: normContHeldItem(actorSpec?.object ?? actorSpec?.item ?? (isPrimaryActor ? shot?.object ?? shot?.item : undefined)),
        target: undefined,
        hasTarget: false,
        lookAt: undefined,
        hasLookAt: false,
      });
    }
  }
  return steps;
}

function extractShotExpression(actorSpec, shot, isPrimaryActor) {
  if (Array.isArray(actorSpec?.expressionBeats) && actorSpec.expressionBeats.length > 0) {
    const sorted = actorSpec.expressionBeats
      .filter((b) => b && typeof b === "object")
      .map((b, i) => ({ b, i, at: Number.isFinite(Number(b.at)) ? Number(b.at) : i }))
      .sort((a, b) => a.at - b.at || a.i - b.i);
    const last = sorted[sorted.length - 1]?.b;
    if (last && (hasOwnDefined(last, "expression") || hasOwnDefined(last, "emotion"))) {
      return {
        specified: true,
        value: normContStr(last.expression ?? last.emotion),
      };
    }
  }
  if (hasOwnDefined(actorSpec, "expression")) {
    return { specified: true, value: normContStr(actorSpec.expression) };
  }
  if (hasOwnDefined(actorSpec, "emotion")) {
    return { specified: true, value: normContStr(actorSpec.emotion) };
  }
  if (isPrimaryActor && hasOwnDefined(shot, "expression")) {
    return { specified: true, value: normContStr(shot.expression) };
  }
  if (isPrimaryActor && hasOwnDefined(shot, "emotion")) {
    return { specified: true, value: normContStr(shot.emotion) };
  }
  return { specified: false, value: null };
}

function extractShotActorEntries(shot, kind) {
  const entries = [];
  const seenKeys = new Set();
  const shotActors = Array.isArray(shot?.actors) ? shot.actors : [];
  const shotPrimaryKey = normContStr(shot?.actor);

  for (let i = 0; i < shotActors.length; i++) {
    const a = shotActors[i];
    if (!a || typeof a !== "object") continue;
    const id = normContStr(a.id) || normContStr(a.cast) || normContStr(a.name);
    if (!id || seenKeys.has(id)) continue;
    seenKeys.add(id);
    const cast = normContStr(a.cast) || null;
    const isPrimary = shotPrimaryKey
      ? id === shotPrimaryKey || cast === shotPrimaryKey
      : shotActors.length === 1 || i === 0;
    entries.push({ key: id, id, cast, spec: a, isPrimary, isMontageActor: kind === "montage" });
  }

  if (shotPrimaryKey && !seenKeys.has(shotPrimaryKey)) {
    const matchesExistingCast = entries.some((e) => e.cast === shotPrimaryKey);
    if (!matchesExistingCast) {
      entries.push({
        key: shotPrimaryKey,
        id: shotPrimaryKey,
        cast: shotPrimaryKey,
        spec: shot,
        isPrimary: true,
        isMontageActor: kind === "montage",
      });
    }
  }

  return entries;
}

function createEmptyActorContinuity(actorId = null, cast = null) {
  return Object.freeze({
    actorId: actorId || null,
    cast: cast || null,
    heldItem: null,
    activeAction: null,
    prevAction: null,
    nextAction: null,
    target: null,
    lookAt: null,
    emotion: null,
    facingDir: null,
    actingStyle: null,
    carryoverActive: false,
    sourceShotIndex: null,
    sourceShotId: null,
    sourceShotKind: null,
    effective: Object.freeze({
      heldItem: null,
      activeAction: null,
      target: null,
      lookAt: null,
      emotion: null,
      facingDir: null,
      actingStyle: null,
    }),
    releasedHeldItem: false,
    overriddenFields: Object.freeze([]),
  });
}

function hasAnyCarriedValue(state) {
  if (!state) return false;
  return Boolean(
    state.heldItem !== null ||
    state.activeAction !== null ||
    state.target !== null ||
    state.lookAt !== null ||
    state.emotion !== null ||
    state.facingDir !== null ||
    state.actingStyle !== null
  );
}

function pickLatestPrior(isReset, stateById, stateByCast, id, cast) {
  if (isReset) return null;
  const candidates = [
    stateById.get(id),
    cast ? stateByCast.get(cast) : null,
    cast ? stateById.get(cast) : null,
    stateByCast.get(id),
  ];
  let best = null;
  for (const c of candidates) {
    if (!c) continue;
    if (!best || (Number(c.sourceShotIndex ?? -1) > Number(best.sourceShotIndex ?? -1))) {
      best = c;
    }
  }
  return best;
}

/**
 * Pure, stateless, deterministic cross-cut continuity snapshot builder (`scene <-> montage <-> scene`).
 * Does NOT mutate `storyboard` and requires zero new mandatory fields for legacy storyboards.
 *
 * @param {{ shots?: Array<object>, cast?: object }} storyboard
 */
export function buildShotContinuityMap(storyboard) {
  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  if (!shots.length) {
    return Object.freeze({ version: 1, shotCount: 0, shots: Object.freeze([]) });
  }
  const castDefs = storyboard?.cast && typeof storyboard.cast === "object" ? storyboard.cast : {};

  // Working mutable state across forward pass only (returned snapshots are frozen).
  const stateById = new Map();
  const stateByCast = new Map();
  const rawShots = [];

  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i] && typeof shots[i] === "object" ? shots[i] : {};
    const kind = classifyShotKind(shot);
    const shotId = normContStr(shot.id) ?? normContStr(shot.key) ?? null;
    const isReset = shot.continuity === "reset";
    const explicitContinue = shot.continuity === "continue";
    const continuityMode = explicitContinue ? "continue" : isReset ? "reset" : "auto";

    if (isReset) {
      stateById.clear();
      stateByCast.clear();
    }

    const entries = extractShotActorEntries(shot, kind);
    const actorsOut = {};
    const byCastOut = {};
    let shotCarryoverActive = false;

    for (const entry of entries) {
      const { key, id, cast, spec, isPrimary } = entry;
      const prior = pickLatestPrior(isReset, stateById, stateByCast, id, cast);

      const castDef = (cast && castDefs[cast]) || castDefs[id] || null;
      const incomingActive = Boolean(prior && hasAnyCarriedValue(prior));
      if (incomingActive) shotCarryoverActive = true;

      const steps = extractActorActionSteps(spec, shot, isPrimary);
      const firstAction = steps.length > 0 ? steps[0].type : null;
      const lastAction = steps.length > 0 ? steps[steps.length - 1].type : null;

      const overridden = [];
      let heldItemIncoming = prior ? prior.heldItem : null;
      let heldItemEff = heldItemIncoming;
      let releasedHeldItem = false;

      if (hasOwnDefined(spec, "hold")) {
        const nextHold = normContHeldItem(spec.hold);
        if (nextHold === null) {
          heldItemIncoming = null;
          heldItemEff = null;
          releasedHeldItem = true;
        } else {
          heldItemEff = nextHold;
        }
        overridden.push("heldItem");
      } else if (isPrimary && spec !== shot && hasOwnDefined(shot, "hold")) {
        const nextHold = normContHeldItem(shot.hold);
        if (nextHold === null) {
          heldItemIncoming = null;
          heldItemEff = null;
          releasedHeldItem = true;
        } else {
          heldItemEff = nextHold;
        }
        overridden.push("heldItem");
      }

      let targetEff = prior ? prior.target : null;
      let hasExplicitTarget = false;
      if (hasOwnDefined(spec, "target")) {
        targetEff = normContTarget(spec.target);
        hasExplicitTarget = true;
        overridden.push("target");
      } else if (isPrimary && spec !== shot && hasOwnDefined(shot, "target")) {
        targetEff = normContTarget(shot.target);
        hasExplicitTarget = true;
        overridden.push("target");
      }

      let lookAtEff = prior ? prior.lookAt : null;
      if (hasOwnDefined(spec, "lookAt")) {
        lookAtEff = normContStr(spec.lookAt);
        overridden.push("lookAt");
      } else if (isPrimary && spec !== shot && hasOwnDefined(shot, "lookAt")) {
        lookAtEff = normContStr(shot.lookAt);
        overridden.push("lookAt");
      }

      for (const st of steps) {
        const actLower = st.type.toLowerCase();
        if (CONTINUITY_RELEASE_SET.has(actLower)) {
          heldItemEff = null;
          releasedHeldItem = true;
          if (!overridden.includes("heldItem")) overridden.push("heldItem");
        } else if (CONTINUITY_PICKUP_ACTIONS.has(actLower) && st.object) {
          heldItemEff = st.object;
          releasedHeldItem = false;
          if (!overridden.includes("heldItem")) overridden.push("heldItem");
        }
        if (st.hasTarget) {
          targetEff = st.target;
          hasExplicitTarget = true;
          if (!overridden.includes("target")) overridden.push("target");
        }
        if (st.hasLookAt) {
          lookAtEff = st.lookAt;
          if (!overridden.includes("lookAt")) overridden.push("lookAt");
        }
      }

      const exprInfo = extractShotExpression(spec, shot, isPrimary);
      let emotionEff = prior ? prior.emotion : null;
      if (exprInfo.specified) {
        emotionEff = exprInfo.value;
        overridden.push("emotion");
      }

      let facingInfo = normContFacingDir(spec?.facingDir, spec?.facing);
      if (!facingInfo.specified && isPrimary && spec !== shot) {
        facingInfo = normContFacingDir(shot?.facingDir, shot?.facing);
      }
      let facingDirEff = prior ? prior.facingDir : null;
      if (facingInfo.specified) {
        facingDirEff = facingInfo.value;
        overridden.push("facingDir");
      }

      let actingStyleEff = prior ? prior.actingStyle : null;
      if (hasOwnDefined(spec, "actingStyle")) {
        actingStyleEff = normContStr(spec.actingStyle);
        overridden.push("actingStyle");
      } else if (isPrimary && spec !== shot && hasOwnDefined(shot, "actingStyle")) {
        actingStyleEff = normContStr(shot.actingStyle);
        overridden.push("actingStyle");
      } else if (!actingStyleEff && hasOwnDefined(castDef, "actingStyle")) {
        actingStyleEff = normContStr(castDef.actingStyle);
      }

      const activeActionEff = lastAction ?? (prior ? prior.activeAction : null);
      if (lastAction) {
        overridden.push("activeAction");
      }

      // If this shot explicitly changed action without carrying/specifying a target, keep prior target
      // untouched unless explicitly cleared via target: null/"".
      if (!hasExplicitTarget && prior && prior.target !== null) {
        targetEff = prior.target;
      }

      const record = {
        actorId: id,
        cast,
        heldItem: heldItemIncoming,
        activeAction: prior ? prior.activeAction : null,
        prevAction: prior ? prior.activeAction : null,
        nextAction: null,
        target: prior ? prior.target : null,
        lookAt: prior ? prior.lookAt : null,
        emotion: prior ? prior.emotion : null,
        facingDir: prior ? prior.facingDir : null,
        actingStyle: prior ? prior.actingStyle : null,
        carryoverActive: incomingActive,
        sourceShotIndex: prior ? prior.sourceShotIndex : null,
        sourceShotId: prior ? prior.sourceShotId : null,
        sourceShotKind: prior ? prior.sourceShotKind : null,
        firstAction,
        effective: {
          heldItem: heldItemEff,
          activeAction: activeActionEff,
          target: targetEff,
          lookAt: lookAtEff,
          emotion: emotionEff,
          facingDir: facingDirEff,
          actingStyle: actingStyleEff,
        },
        releasedHeldItem,
        overriddenFields: overridden,
      };

      actorsOut[key] = record;
      if (cast) byCastOut[cast] = key;

      const exitState = {
        heldItem: heldItemEff,
        activeAction: activeActionEff,
        target: targetEff,
        lookAt: lookAtEff,
        emotion: emotionEff,
        facingDir: facingDirEff,
        actingStyle: actingStyleEff,
        sourceShotIndex: i,
        sourceShotId: shotId,
        sourceShotKind: kind,
      };
      stateById.set(id, exitState);
      if (cast) stateByCast.set(cast, exitState);
    }

    rawShots.push({
      shotIndex: i,
      shotId,
      kind,
      continuityMode,
      reset: isReset,
      explicitContinue,
      carryoverActive: shotCarryoverActive,
      actors: actorsOut,
      byCast: byCastOut,
    });
  }

  // Backward pass: populate `nextAction` lookahead (nearest future shot, stopping at any continuity reset).
  const nextActionById = new Map();
  const nextActionByCast = new Map();
  const pickNearestNext = (id, cast) => {
    const candidates = [
      nextActionById.get(id),
      cast ? nextActionByCast.get(cast) : null,
      cast ? nextActionById.get(cast) : null,
      nextActionByCast.get(id),
    ];
    let best = null;
    for (const c of candidates) {
      if (!c) continue;
      if (!best || c.shotIndex < best.shotIndex) best = c;
    }
    return best ? best.action : null;
  };
  for (let i = rawShots.length - 1; i >= 0; i--) {
    const s = rawShots[i];
    for (const key of Object.keys(s.actors)) {
      const rec = s.actors[key];
      rec.nextAction = pickNearestNext(rec.actorId, rec.cast);
    }
    if (s.reset) {
      nextActionById.clear();
      nextActionByCast.clear();
    } else {
      for (const key of Object.keys(s.actors)) {
        const rec = s.actors[key];
        const act = rec.firstAction || rec.effective.activeAction || null;
        if (act) {
          const entry = { action: act, shotIndex: i };
          nextActionById.set(rec.actorId, entry);
          if (rec.cast) nextActionByCast.set(rec.cast, entry);
        }
      }
    }
  }

  const frozenShots = rawShots.map((s) => {
    const frozenActors = {};
    for (const key of Object.keys(s.actors)) {
      const rec = s.actors[key];
      frozenActors[key] = Object.freeze({
        actorId: rec.actorId,
        cast: rec.cast,
        heldItem: rec.heldItem,
        activeAction: rec.activeAction,
        prevAction: rec.prevAction,
        nextAction: rec.nextAction,
        target: rec.target,
        lookAt: rec.lookAt,
        emotion: rec.emotion,
        facingDir: rec.facingDir,
        actingStyle: rec.actingStyle,
        carryoverActive: rec.carryoverActive,
        sourceShotIndex: rec.sourceShotIndex,
        sourceShotId: rec.sourceShotId,
        sourceShotKind: rec.sourceShotKind,
        effective: Object.freeze({ ...rec.effective }),
        releasedHeldItem: rec.releasedHeldItem,
        overriddenFields: Object.freeze([...rec.overriddenFields]),
      });
    }
    return Object.freeze({
      shotIndex: s.shotIndex,
      shotId: s.shotId,
      kind: s.kind,
      continuityMode: s.continuityMode,
      reset: s.reset,
      explicitContinue: s.explicitContinue,
      carryoverActive: s.carryoverActive,
      actors: Object.freeze(frozenActors),
      byCast: Object.freeze({ ...s.byCast }),
    });
  });

  return Object.freeze({
    version: 1,
    shotCount: frozenShots.length,
    shots: Object.freeze(frozenShots),
  });
}

function coerceContinuityMap(timelineOrMap) {
  if (!timelineOrMap) return null;
  if (Array.isArray(timelineOrMap.shots) && timelineOrMap.version === 1 && typeof timelineOrMap.shotCount === "number") {
    return timelineOrMap;
  }
  if (Array.isArray(timelineOrMap.shots)) {
    return buildShotContinuityMap(timelineOrMap);
  }
  if (Array.isArray(timelineOrMap)) {
    const shots = timelineOrMap.map((entry) => (entry && entry.shot ? entry.shot : entry));
    return buildShotContinuityMap({ shots });
  }
  return null;
}

/**
 * Retrieve the frozen continuity snapshot for a shot index.
 * @param {object|Array} mapOrTimeline
 * @param {number} shotIndex
 */
export function resolveShotContinuityState(mapOrTimeline, shotIndex) {
  const map = coerceContinuityMap(mapOrTimeline);
  const idx = Math.trunc(Number(shotIndex));
  if (!map || !Number.isFinite(idx) || idx < 0 || idx >= map.shots.length) {
    return null;
  }
  return map.shots[idx];
}

/**
 * Lookup a single actor's continuity record inside a shot continuity snapshot.
 * Matches exact `actorId` first, then `cast` alias.
 * @param {object|null|undefined} shotContinuityState
 * @param {string|null|undefined} actorId
 * @param {string|null|undefined} [castKey=null]
 */
export function getActorContinuityFromShotState(shotContinuityState, actorId, castKey = null) {
  if (!shotContinuityState || typeof shotContinuityState !== "object") return null;
  const actors = shotContinuityState.actors || {};
  const byCast = shotContinuityState.byCast || {};
  const id = normContStr(actorId);
  const cast = normContStr(castKey);
  if (id && Object.prototype.hasOwnProperty.call(actors, id)) return actors[id];
  if (id && Object.prototype.hasOwnProperty.call(byCast, id)) return actors[byCast[id]] || null;
  if (cast && Object.prototype.hasOwnProperty.call(byCast, cast)) return actors[byCast[cast]] || null;
  if (cast && Object.prototype.hasOwnProperty.call(actors, cast)) return actors[cast];
  return null;
}

/**
 * Resolve a single actor's deterministic continuity snapshot for `shot`.
 * Accepts a prebuilt continuity map, a storyboard object, or a shot/window array.
 *
 * @param {object|null|undefined} shot
 * @param {string|null|undefined} actorId
 * @param {object|Array|null|undefined} timeline
 */
export function resolveActorContinuity(shot, actorId, timeline) {
  const map = coerceContinuityMap(timeline);
  const key = normContStr(actorId);
  if (!map || !shot || typeof shot !== "object" || !key) {
    return createEmptyActorContinuity(key, null);
  }
  const targetId = normContStr(shot.id) ?? normContStr(shot.key) ?? null;
  let shotState = null;
  if (targetId !== null) {
    shotState = map.shots.find((s) => s.shotId === targetId) || null;
  }
  if (!shotState && Array.isArray(timeline?.shots)) {
    const idx = timeline.shots.indexOf(shot);
    if (idx >= 0 && idx < map.shots.length) shotState = map.shots[idx];
  } else if (!shotState && Array.isArray(timeline)) {
    const idx = timeline.findIndex((entry) => entry === shot || entry?.shot === shot);
    if (idx >= 0 && idx < map.shots.length) shotState = map.shots[idx];
  }
  return getActorContinuityFromShotState(shotState, key, null) || createEmptyActorContinuity(key, null);
}
