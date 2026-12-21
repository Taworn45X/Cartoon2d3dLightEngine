/**
 * Pure, deterministic, seekable TweenManager inspired by Roblox TweenService.
 * Features cancel-before-start conflict prevention on exact (targetId, prop)
 * pairs and ReducedMotionEnabled instant-snap support.
 */

export const EASING_FNS = Object.freeze({
  linear(t) {
    return t;
  },
  quadOut(t) {
    return 1 - (1 - t) * (1 - t);
  },
  quadInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  },
  cubicOut(t) {
    return 1 - Math.pow(1 - t, 3);
  },
  backOut(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  sineInOut(t) {
    return -(Math.cos(Math.PI * t) - 1) / 2;
  },
});

function clamp01(value) {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function isLiveAt(tween, t, reducedMotion) {
  if (tween.cancelled) return false;
  if (t === undefined) return true;
  if (reducedMotion) return t < tween.startTime;
  return t < tween.startTime + tween.duration;
}

/**
 * Create a deterministic tween manager instance.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.reducedMotion=false] When true, tweens snap directly to `to` once `t >= startTime`.
 */
export function createTweenManager(opts = {}) {
  const reducedMotion = Boolean(opts.reducedMotion);
  /** @type {Map<string, Map<string, object>>} */
  const targets = new Map();
  let nextId = 1;

  function play({
    targetId,
    prop,
    from,
    to,
    startTime = 0,
    duration = 0,
    easing = "quadOut",
  }) {
    if (targetId === undefined || targetId === null || targetId === "") {
      throw new TypeError("Tween targetId must be a non-empty value.");
    }
    if (prop === undefined || prop === null || prop === "") {
      throw new TypeError("Tween prop must be a non-empty value.");
    }
    if (typeof EASING_FNS[easing] !== "function") {
      throw new RangeError(`Unknown easing function: "${easing}"`);
    }

    const safeDuration = Math.max(0, Number(duration) || 0);
    const safeStartTime = Number(startTime) || 0;

    let propMap = targets.get(targetId);
    if (!propMap) {
      propMap = new Map();
      targets.set(targetId, propMap);
    }

    const cancelledIds = [];
    const existing = propMap.get(prop);
    if (existing && !existing.cancelled) {
      existing.cancelled = true;
      cancelledIds.push(existing.id);
    }

    const id = `tween_${nextId++}`;
    propMap.set(prop, {
      id,
      targetId,
      prop,
      from,
      to,
      startTime: safeStartTime,
      duration: safeDuration,
      easing,
      cancelled: false,
    });

    return { id, cancelledIds };
  }

  function cancel(targetId, prop) {
    const propMap = targets.get(targetId);
    if (!propMap) return [];

    const cancelledIds = [];
    if (prop !== undefined) {
      const existing = propMap.get(prop);
      if (existing && !existing.cancelled) {
        existing.cancelled = true;
        cancelledIds.push(existing.id);
      }
      propMap.delete(prop);
      if (propMap.size === 0) {
        targets.delete(targetId);
      }
      return cancelledIds;
    }

    for (const existing of propMap.values()) {
      if (!existing.cancelled) {
        existing.cancelled = true;
        cancelledIds.push(existing.id);
      }
    }
    targets.delete(targetId);
    return cancelledIds;
  }

  function evaluate(targetId, prop, t, fallback) {
    const propMap = targets.get(targetId);
    const tween = propMap?.get(prop);
    if (!tween || tween.cancelled) {
      return fallback;
    }
    if (t < tween.startTime) {
      return fallback !== undefined ? fallback : tween.from;
    }
    if (reducedMotion || tween.duration <= 0) {
      return tween.to;
    }

    const rawProgress = (t - tween.startTime) / tween.duration;
    if (rawProgress >= 1) {
      return tween.to;
    }

    const eased = EASING_FNS[tween.easing](clamp01(rawProgress));
    return tween.from + (tween.to - tween.from) * eased;
  }

  function getActiveCount(targetId, t) {
    let count = 0;
    if (targetId !== undefined) {
      const propMap = targets.get(targetId);
      if (!propMap) return 0;
      for (const tween of propMap.values()) {
        if (isLiveAt(tween, t, reducedMotion)) {
          count += 1;
        }
      }
      return count;
    }

    for (const propMap of targets.values()) {
      for (const tween of propMap.values()) {
        if (isLiveAt(tween, t, reducedMotion)) {
          count += 1;
        }
      }
    }
    return count;
  }

  return {
    play,
    cancel,
    evaluate,
    getActiveCount,
  };
}
