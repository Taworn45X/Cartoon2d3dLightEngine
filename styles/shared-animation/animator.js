/**
 * Pure, deterministic, seekable Animator module inspired by
 * `nonlooped/roblox-suite/roblox-animation`.
 *
 * Zero THREE/DOM dependencies so it runs identically in Node, `3d-diorama`,
 * and `2din3dland`.
 */

export const ANIMATION_PRIORITIES = Object.freeze({
  Core: 0,
  Idle: 1,
  Movement: 2,
  Action: 3,
  Action2: 4,
  Action3: 5,
  Action4: 6,
});

export const ANIMATION_MASKS = Object.freeze(["full", "upper", "lower", "head"]);

const EPSILON = 1e-6;
const TIME_EPSILON = 1e-9;

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function smoothstep(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function resolvePriority(priority) {
  if (typeof priority === "string" && Object.hasOwn(ANIMATION_PRIORITIES, priority)) {
    return { name: priority, value: ANIMATION_PRIORITIES[priority] };
  }
  if (typeof priority === "number" && Number.isFinite(priority)) {
    for (const [name, value] of Object.entries(ANIMATION_PRIORITIES)) {
      if (value === priority) return { name, value };
    }
    return { name: String(priority), value: priority };
  }
  return { name: "Core", value: ANIMATION_PRIORITIES.Core };
}

function resolveMask(mask) {
  return ANIMATION_MASKS.includes(mask) ? mask : "full";
}

function resolveSpeed(speed) {
  return Number.isFinite(speed) && speed > 0 ? speed : 1;
}

function compareEntries(a, b) {
  if (b.priorityValue !== a.priorityValue) return b.priorityValue - a.priorityValue;
  if (b.effectiveWeight !== a.effectiveWeight) return b.effectiveWeight - a.effectiveWeight;
  if (b.start !== a.start) return b.start - a.start;
  return String(a.id ?? "").localeCompare(String(b.id ?? ""));
}

/**
 * Computes the effective blend weight for a single track at time `t` using
 * smoothstep fade-in/fade-out ramps multiplied by `track.weight`.
 */
function computeTrackWeight(track, t) {
  const start = track?.start;
  const end = track?.end;
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(t)) return 0;
  if (end <= start || t < start || t > end) return 0;

  const baseWeight = Number.isFinite(track.weight) ? clamp01(track.weight) : 1;
  if (baseWeight <= 0) return 0;

  const fadeIn = Number.isFinite(track.fadeIn) && track.fadeIn > 0 ? track.fadeIn : 0;
  const fadeOut = Number.isFinite(track.fadeOut) && track.fadeOut > 0 ? track.fadeOut : 0;

  const fadeInFactor = fadeIn > 0 ? smoothstep((t - start) / fadeIn) : 1;
  const fadeOutFactor = fadeOut > 0 ? smoothstep((end - t) / fadeOut) : 1;

  return fadeInFactor * fadeOutFactor * baseWeight;
}

/**
 * Resolves a mask's candidate tracks strictly by descending priority tier.
 * Higher-priority tracks consume remaining blend budget first; lower-priority
 * tracks only show through whatever budget remains during smooth fade ramps.
 */
function resolveMaskBlend(candidates) {
  if (candidates.length === 0) return [];

  const tiers = new Map();
  for (const entry of candidates) {
    let list = tiers.get(entry.priorityValue);
    if (!list) {
      list = [];
      tiers.set(entry.priorityValue, list);
    }
    list.push(entry);
  }

  const orderedPriorities = Array.from(tiers.keys()).sort((a, b) => b - a);
  const resolved = [];
  let remaining = 1;

  for (const priorityValue of orderedPriorities) {
    if (remaining <= EPSILON) break;
    const tierTracks = tiers.get(priorityValue);
    const tierWeightSum = tierTracks.reduce((sum, entry) => sum + entry.effectiveWeight, 0);
    if (tierWeightSum <= EPSILON) continue;

    const scale = tierWeightSum > remaining ? remaining / tierWeightSum : 1;
    for (const entry of tierTracks) {
      const blendWeight = entry.effectiveWeight * scale;
      if (blendWeight <= EPSILON) continue;
      resolved.push({
        id: entry.id,
        anim: entry.anim,
        priority: entry.priority,
        priorityValue: entry.priorityValue,
        mask: entry.mask,
        rawWeight: entry.rawWeight,
        effectiveWeight: entry.effectiveWeight,
        blendWeight,
        localTime: entry.localTime,
        normalizedTime: entry.normalizedTime,
      });
    }

    remaining = Math.max(0, remaining - tierWeightSum * scale);
  }

  return resolved.sort(compareEntries);
}

/**
 * Evaluates active animation tracks and resolves priority-based blending per
 * bone mask at deterministic seek time `t`.
 *
 * @param {Array<object>} tracks
 * @param {number} t
 * @returns {{ activeTracks: Array<object>, byMask: Record<string, Array<object>>, dominant: object | null }}
 */
export function evaluateTrackBlend(tracks, t) {
  const byMask = {
    full: [],
    upper: [],
    lower: [],
    head: [],
  };

  if (!Array.isArray(tracks) || tracks.length === 0 || !Number.isFinite(t)) {
    return { activeTracks: [], byMask, dominant: null };
  }

  const activeTracks = [];
  for (const track of tracks) {
    if (!track || typeof track !== "object") continue;
    const effectiveWeight = computeTrackWeight(track, t);
    if (effectiveWeight <= EPSILON) continue;

    const { name: priority, value: priorityValue } = resolvePriority(track.priority);
    const mask = resolveMask(track.mask);
    const speed = resolveSpeed(track.speed);
    const duration = track.end - track.start;

    activeTracks.push({
      id: track.id,
      anim: track.anim,
      priority,
      priorityValue,
      mask,
      start: track.start,
      end: track.end,
      speed,
      rawWeight: effectiveWeight,
      effectiveWeight,
      localTime: (t - track.start) * speed,
      normalizedTime: clamp01((t - track.start) / duration),
    });
  }

  activeTracks.sort(compareEntries);

  for (const mask of ANIMATION_MASKS) {
    const candidates = activeTracks.filter(
      (entry) => entry.mask === mask || (mask !== "full" && entry.mask === "full"),
    );
    byMask[mask] = resolveMaskBlend(candidates);
  }

  return {
    activeTracks,
    byMask,
    dominant: activeTracks.length > 0 ? activeTracks[0] : null,
  };
}

/**
 * Deterministic equivalent of Roblox `GetMarkerReachedSignal`.
 * Collects all marker events whose absolute fire time lies within `[tStart, tEnd]`
 * (and within the owning track's `[start, end]` window).
 *
 * Non-normalized markers fire at `track.start + marker.at / speed`.
 * Normalized markers (`marker.normalized === true`) fire at
 * `track.start + marker.at * (track.end - track.start)`.
 *
 * @param {Array<object>} tracks
 * @param {number} tStart
 * @param {number} tEnd
 * @returns {Array<{ t: number, trackId: any, anim: any, name: string, param: any }>}
 */
export function collectAnimationMarkers(tracks, tStart, tEnd) {
  if (!Array.isArray(tracks) || !Number.isFinite(tStart) || !Number.isFinite(tEnd)) {
    return [];
  }
  const minT = Math.min(tStart, tEnd);
  const maxT = Math.max(tStart, tEnd);
  const events = [];

  for (const track of tracks) {
    if (!track || !Array.isArray(track.markers) || track.markers.length === 0) continue;
    const { start, end } = track;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue;

    const speed = resolveSpeed(track.speed);
    const duration = end - start;

    for (const marker of track.markers) {
      if (!marker || typeof marker.name !== "string" || !Number.isFinite(marker.at)) continue;

      const fireTime = marker.normalized === true
        ? start + marker.at * duration
        : start + marker.at / speed;

      if (fireTime < start - TIME_EPSILON || fireTime > end + TIME_EPSILON) continue;
      if (fireTime < minT - TIME_EPSILON || fireTime > maxT + TIME_EPSILON) continue;

      events.push({
        t: fireTime,
        trackId: track.id,
        anim: track.anim,
        name: marker.name,
        param: marker.param,
      });
    }
  }

  events.sort((a, b) => {
    if (Math.abs(a.t - b.t) > TIME_EPSILON) return a.t - b.t;
    const idCmp = String(a.trackId ?? "").localeCompare(String(b.trackId ?? ""));
    if (idCmp !== 0) return idCmp;
    return a.name.localeCompare(b.name);
  });

  return events;
}

/**
 * Stateless live track lookup by animation id (matching Roblox Server Authority
 * best practice of querying live tracks instead of caching stale handles).
 *
 * If multiple tracks share the same `animId`, returns the highest-priority
 * match (tie-break: latest `start`).
 *
 * @param {Array<object>} tracks
 * @param {string} animId
 * @returns {object | null}
 */
export function getTrackByAnimationId(tracks, animId) {
  if (!Array.isArray(tracks) || animId === undefined || animId === null) {
    return null;
  }

  let best = null;
  let bestPriority = -Infinity;
  let bestStart = -Infinity;

  for (const track of tracks) {
    if (!track || track.anim !== animId) continue;
    const priorityValue = resolvePriority(track.priority).value;
    const start = Number.isFinite(track.start) ? track.start : -Infinity;

    if (
      best === null ||
      priorityValue > bestPriority ||
      (priorityValue === bestPriority && start > bestStart)
    ) {
      best = track;
      bestPriority = priorityValue;
      bestStart = start;
    }
  }

  return best;
}
