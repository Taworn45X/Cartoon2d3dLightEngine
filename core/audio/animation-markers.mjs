import { SOUNDS } from "./sfx.mjs";

export const DEFAULT_MARKER_SFX_MAP = Object.freeze({
  footstep: "footstep",
  impact: "thud",
  hit: "thud",
  grab: "pop",
  release: "whoosh",
  whoosh: "whoosh",
  spark: "sparkle",
  door: "knock",
});

function clampPan(value) {
  if (!Number.isFinite(value)) return 0;
  return Number(Math.max(-1, Math.min(1, value)).toFixed(3));
}

function resolveGain(sfx, param, defaultGain) {
  const base = Number.isFinite(defaultGain)
    ? defaultGain
    : (SOUNDS[sfx]?.gain ?? 0.25);
  if (param && typeof param === "object") {
    if (Number.isFinite(param.gain)) {
      return Number(Math.max(0, param.gain).toFixed(3));
    }
    if (Number.isFinite(param.gainMul)) {
      return Number(Math.max(0, base * param.gainMul).toFixed(3));
    }
  }
  return Number(Math.max(0, base).toFixed(3));
}

function resolvePan(param, defaultPan) {
  if (param && typeof param === "object" && Number.isFinite(param.pan)) {
    return clampPan(param.pan);
  }
  return clampPan(defaultPan);
}

/**
 * Convert animation marker events (e.g. from `collectAnimationMarkers`) into
 * deterministic `{ sfx, at, gain, pan }` cue specs ready for the audio mixer.
 *
 * Deduplicates identical `(sfx, quantized at)` pairs firing within `minGapSec`.
 *
 * @param {Array<{ t?: number, at?: number, name: string, param?: any }>} markers
 * @param {{
 *   map?: Record<string, string | null>,
 *   minGapSec?: number,
 *   defaultGain?: number,
 *   defaultPan?: number,
 * }} [opts]
 * @returns {Array<{ sfx: string, at: number, gain: number, pan: number }>}
 */
export function markersToSfxCues(markers, opts = {}) {
  if (!Array.isArray(markers) || markers.length === 0) return [];

  const mapping = opts.map
    ? { ...DEFAULT_MARKER_SFX_MAP, ...opts.map }
    : DEFAULT_MARKER_SFX_MAP;
  const minGapSec = Number.isFinite(opts.minGapSec) && opts.minGapSec >= 0
    ? opts.minGapSec
    : 0.06;
  const defaultPan = Number.isFinite(opts.defaultPan) ? opts.defaultPan : 0;

  const normalized = [];
  for (const marker of markers) {
    if (!marker || typeof marker.name !== "string") continue;
    const rawTime = Number.isFinite(marker.t) ? marker.t : marker.at;
    if (!Number.isFinite(rawTime) || rawTime < 0) continue;

    const key = marker.name.trim().toLowerCase();
    const sfx = Object.hasOwn(mapping, key) ? mapping[key] : null;
    if (!sfx || typeof sfx !== "string") continue;

    normalized.push({
      sfx,
      at: rawTime,
      gain: resolveGain(sfx, marker.param, opts.defaultGain),
      pan: resolvePan(marker.param, defaultPan),
    });
  }

  normalized.sort((a, b) => {
    if (a.at !== b.at) return a.at - b.at;
    return a.sfx.localeCompare(b.sfx);
  });

  const cues = [];
  const lastEmittedAt = new Map();

  for (const item of normalized) {
    const prevAt = lastEmittedAt.get(item.sfx);
    if (minGapSec > 0 && prevAt !== undefined && item.at - prevAt < minGapSec - 1e-9) {
      continue;
    }
    lastEmittedAt.set(item.sfx, item.at);
    cues.push({
      sfx: item.sfx,
      at: Number(item.at.toFixed(3)),
      gain: item.gain,
      pan: item.pan,
    });
  }

  return cues;
}
