export function handheldShake(t, amp) {
  return [
    amp * (0.72 * Math.sin(t * 7.1) + 0.28 * Math.sin(t * 13.7)),
    amp * (0.46 * Math.sin(t * 5.3) + 0.24 * Math.sin(t * 11.3)),
  ];
}

export const IMPACT_PUNCH_START = 0.40;
export const IMPACT_PUNCH_END = 0.72;

/**
 * Compute deterministic camera impact punch/shake for `sword_clash` and `cast_spell`
 * within normalized action progress [0.40..0.72]. Returns zero outside the window.
 *
 * @param {Array<{ action: string, u: number }>} [impactActions]
 * @param {number} [t=0]
 * @returns {{ active: boolean, strength: number, x: number, y: number, zoom: number, kind: string | null }}
 */
export function evaluateCameraImpactPunch(impactActions, t = 0) {
  if (!Array.isArray(impactActions) || impactActions.length === 0) {
    return { active: false, strength: 0, x: 0, y: 0, zoom: 0, kind: null };
  }

  let bestEnv = 0;
  let bestKind = null;
  for (const item of impactActions) {
    const act = item?.action;
    if (act !== "sword_clash" && act !== "cast_spell") continue;
    const u = Number(item.u);
    if (!Number.isFinite(u) || u < IMPACT_PUNCH_START || u > IMPACT_PUNCH_END) continue;
    const k = (u - IMPACT_PUNCH_START) / (IMPACT_PUNCH_END - IMPACT_PUNCH_START);
    const attack = Math.min(1, k / 0.14);
    const decay = Math.exp(-k * 3.4) * (1 - k);
    const weight = act === "sword_clash" ? 1.0 : 0.88;
    const env = Math.min(1, attack * decay * 1.48 * weight);
    if (env > bestEnv) {
      bestEnv = env;
      bestKind = act;
    }
  }

  if (bestEnv <= 1e-4) {
    return { active: false, strength: 0, x: 0, y: 0, zoom: 0, kind: null };
  }

  const freqX = bestKind === "sword_clash" ? 58 : 44;
  const freqY = bestKind === "sword_clash" ? 67 : 51;
  const time = Number(t) || 0;
  return {
    active: true,
    strength: bestEnv,
    x: (0.72 * Math.sin(time * freqX + 0.6) + 0.28 * Math.sin(time * (freqX * 1.63))) * bestEnv,
    y: (0.68 * Math.cos(time * freqY + 0.4) + 0.32 * Math.sin(time * (freqY * 1.41))) * bestEnv,
    zoom: bestEnv,
    kind: bestKind,
  };
}

/** Screen-space foreground bounds. Fade the edge out as a subject approaches it. */
export function getForegroundEdge(setting, bounds, width, height) {
  const right = setting === "right";
  const w = width * 0.09;
  const x = right ? width - w : 0;
  const y = height * 0.39;
  const h = height * 0.23; // Ends at y=1190.4 on the 1920px master.
  const padding = width * 0.05;
  let opacity = 1;

  for (const box of bounds) {
    if (box.y + box.h < y - padding || box.y > y + h + padding) continue;
    const clearance = right ? x - box.x - box.w : box.x - w;
    opacity = Math.min(opacity, (clearance - padding) / padding);
  }

  return opacity > 0 ? { x, y, w, h, right, opacity } : null;
}
