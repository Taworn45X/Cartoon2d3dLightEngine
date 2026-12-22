/**
 * Deterministic Shot-Level Visual FX Event Module.
 *
 * Pure state evaluation (`evaluateShotEvents`) runs in Node or browser with zero DOM,
 * enabling deterministic headless rendering and unit testing.
 * DOM overlay (`createShotEventsOverlay`) is a safe no-op when `document` is unavailable.
 */

export const VALID_SHOT_EVENT_TYPES = Object.freeze([
  "light-dip",
  "blackout",
  "flash",
  "spot-pulse",
  "shake",
  "zoom-punch",
  "glitch",
  "vignette-hit",
]);

const VALID_TYPE_SET = new Set(VALID_SHOT_EVENT_TYPES);

const DEFAULT_DURATION = 0.08;
const DEFAULT_INTENSITY = 1;
const DEFAULT_DIM_COLOR = "#000000";
const DEFAULT_FLASH_COLOR = "#ffffff";
const DEFAULT_SPOT_COLOR = "#fff6cc";
const DEFAULT_SPOT_RADIUS_PCT = 28;
const DEFAULT_VIGNETTE_COLOR = "#7f1d1d";
const DEFAULT_SHAKE_PX = 14;
const DEFAULT_ZOOM_AMOUNT = 0.08;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value, fallback = 0) {
  const num = Number(value);
  return clamp(Number.isFinite(num) ? num : fallback, 0, 1);
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeColor(value, fallback) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function normalizePct(value, fallback = 50) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num >= 0 && num <= 1) return num * 100;
  return clamp(num, 0, 100);
}

function normalizeRadiusPct(value, fallback = DEFAULT_SPOT_RADIUS_PCT) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  if (num <= 1) return clamp(num * 100, 5, 100);
  return clamp(num, 5, 100);
}

/**
 * Crisp fast-attack, smooth-release envelope in [0, 1].
 * Starts immediately legible at u=0 so short events remain clear at 15fps draft render.
 */
function computeCrispEnvelope(u) {
  if (u < 0 || u > 1) return 0;
  const attack = 0.12;
  if (u <= attack) {
    return 0.85 + 0.15 * (u / attack);
  }
  const release = (u - attack) / (1 - attack);
  return (1 - release) * (1 - release);
}

/**
 * Blackout envelope: fast attack to full hold (0.08..0.65), smooth release (0.65..1.0).
 */
function computeBlackoutEnvelope(u) {
  if (u < 0 || u > 1) return 0;
  const attack = 0.08;
  const holdEnd = 0.65;
  if (u <= attack) {
    return 0.92 + 0.08 * (u / attack);
  }
  if (u <= holdEnd) {
    return 1;
  }
  const release = (u - holdEnd) / (1 - holdEnd);
  return (1 - release) * (1 - release);
}

/**
 * Deterministic sin/cos jitter offset in pixels from time, progress, and event index.
 */
function computeDeterministicShake(t, progress, index, ampPx) {
  const timeVal = toFiniteNumber(t, 0);
  const phase = timeVal * 67.3 + progress * 113.7 + index * 19.1;
  return {
    x: Math.sin(phase) * ampPx,
    y: Math.cos(phase * 1.37 + 0.7) * ampPx * 0.85,
  };
}

function createEmptyState() {
  return {
    active: false,
    dimOpacity: 0,
    dimColor: DEFAULT_DIM_COLOR,
    flashOpacity: 0,
    flashColor: DEFAULT_FLASH_COLOR,
    spot: {
      active: false,
      xPct: 50,
      yPct: 50,
      radiusPct: DEFAULT_SPOT_RADIUS_PCT,
      color: DEFAULT_SPOT_COLOR,
      opacity: 0,
    },
    vignette: {
      active: false,
      color: DEFAULT_VIGNETTE_COLOR,
      opacity: 0,
    },
    shakeX: 0,
    shakeY: 0,
    scale: 1,
    glitchOpacity: 0,
  };
}

/**
 * Deterministically evaluate combined visual FX state for `shot.events[]`
 * at normalized `progress` in [0, 1] and elapsed time `t` (seconds).
 */
export function evaluateShotEvents(shot, progress = 0, t = 0) {
  const state = createEmptyState();
  const events = shot && typeof shot === "object" && Array.isArray(shot.events) ? shot.events : [];
  if (events.length === 0) {
    return state;
  }

  const p = clamp01(progress, 0);

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (!ev || typeof ev !== "object") continue;

    const type = typeof ev.type === "string" ? ev.type.trim().toLowerCase() : "";
    if (!VALID_TYPE_SET.has(type)) continue;

    const at = Number(ev.at);
    if (!Number.isFinite(at)) continue;

    const durRaw = Number(ev.dur);
    const dur = Number.isFinite(durRaw) && durRaw > 0 ? durRaw : DEFAULT_DURATION;
    const u = (p - at) / dur;
    if (u < 0 || u > 1) continue;

    const intensityRaw = Number(ev.intensity);
    const intensity =
      Number.isFinite(intensityRaw) && intensityRaw >= 0 ? intensityRaw : DEFAULT_INTENSITY;
    if (intensity === 0) continue;

    const env = type === "blackout" ? computeBlackoutEnvelope(u) : computeCrispEnvelope(u);
    if (env <= 0) continue;

    if (type === "light-dip") {
      const opacity = clamp01(env * 0.72 * intensity, 0);
      if (opacity >= state.dimOpacity) {
        state.dimOpacity = opacity;
        state.dimColor = normalizeColor(ev.color, DEFAULT_DIM_COLOR);
      }
      if (Number.isFinite(Number(ev.shake)) && Number(ev.shake) > 0) {
        const s = computeDeterministicShake(t, p, i, Number(ev.shake) * intensity * env);
        state.shakeX += s.x;
        state.shakeY += s.y;
      }
      continue;
    }

    if (type === "blackout") {
      const opacity = clamp01(env * 0.96 * intensity, 0);
      if (opacity >= state.dimOpacity) {
        state.dimOpacity = opacity;
        state.dimColor = normalizeColor(ev.color, DEFAULT_DIM_COLOR);
      }
      continue;
    }

    if (type === "flash") {
      const opacity = clamp01(env * 0.9 * intensity, 0);
      if (opacity >= state.flashOpacity) {
        state.flashOpacity = opacity;
        state.flashColor = normalizeColor(ev.color, DEFAULT_FLASH_COLOR);
      }
      continue;
    }

    if (type === "spot-pulse") {
      const opacity = clamp01(env * 0.85 * intensity, 0);
      if (opacity >= state.spot.opacity) {
        state.spot.opacity = opacity;
        state.spot.xPct = normalizePct(ev.x, 50);
        state.spot.yPct = normalizePct(ev.y, 50);
        state.spot.radiusPct = normalizeRadiusPct(ev.radius, DEFAULT_SPOT_RADIUS_PCT);
        state.spot.color = normalizeColor(ev.color, DEFAULT_SPOT_COLOR);
        state.spot.active = opacity > 0;
      }
      continue;
    }

    if (type === "shake") {
      const amp = toFiniteNumber(ev.shake, DEFAULT_SHAKE_PX);
      if (amp !== 0) {
        const s = computeDeterministicShake(t, p, i, amp * intensity * env);
        state.shakeX += s.x;
        state.shakeY += s.y;
      }
      continue;
    }

    if (type === "zoom-punch") {
      const amount = toFiniteNumber(ev.amount, DEFAULT_ZOOM_AMOUNT);
      state.scale = Math.max(0.5, state.scale + amount * intensity * env);
      continue;
    }

    if (type === "glitch") {
      const opacity = clamp01(env * 0.8 * intensity, 0);
      if (opacity > state.glitchOpacity) {
        state.glitchOpacity = opacity;
      }
      if (Number.isFinite(Number(ev.shake)) && Number(ev.shake) > 0) {
        const s = computeDeterministicShake(t, p, i, Number(ev.shake) * intensity * env);
        state.shakeX += s.x;
        state.shakeY += s.y * 0.35;
      }
      continue;
    }

    if (type === "vignette-hit") {
      const opacity = clamp01(env * 0.85 * intensity, 0);
      if (opacity >= state.vignette.opacity) {
        state.vignette.opacity = opacity;
        state.vignette.color = normalizeColor(ev.color, DEFAULT_VIGNETTE_COLOR);
        state.vignette.active = opacity > 0;
      }
    }
  }

  state.active =
    state.dimOpacity > 0 ||
    state.flashOpacity > 0 ||
    state.spot.active ||
    state.vignette.active ||
    Math.abs(state.shakeX) > 0.0001 ||
    Math.abs(state.shakeY) > 0.0001 ||
    Math.abs(state.scale - 1) > 0.0001 ||
    state.glitchOpacity > 0;

  return state;
}

function createEl(tag, cssText) {
  const el = document.createElement(tag);
  if (cssText) el.style.cssText = cssText;
  return el;
}

/**
 * Create a pointer-events:none absolute overlay div stack inside `containerEl`.
 * Safe no-op when `typeof document === "undefined"` or `!containerEl`.
 * `.update(shot, progress, t)` updates all FX layers and returns the evaluated state
 * so `player.html` can apply `shakeX`/`shakeY`/`scale` to `#stage`.
 */
export function createShotEventsOverlay(containerEl, opts = {}) {
  if (typeof document === "undefined" || !containerEl) {
    return {
      update(shot, progress = 0, t = 0) {
        return evaluateShotEvents(shot, progress, t);
      },
      destroy() {},
    };
  }

  const zIndex = Number.isFinite(Number(opts.zIndex)) ? Number(opts.zIndex) : 22;
  const root = createEl(
    "div",
    [
      "position:absolute",
      "inset:0",
      "pointer-events:none",
      "overflow:hidden",
      `z-index:${zIndex}`,
      "display:none",
    ].join(";"),
  );
  root.setAttribute("data-shot-events-overlay", "idle");

  const dimLayer = createEl(
    "div",
    "position:absolute;inset:0;pointer-events:none;opacity:0;display:none;",
  );
  dimLayer.setAttribute("data-fx-layer", "dim");

  const flashLayer = createEl(
    "div",
    "position:absolute;inset:0;pointer-events:none;opacity:0;display:none;",
  );
  flashLayer.setAttribute("data-fx-layer", "flash");

  const spotLayer = createEl(
    "div",
    "position:absolute;inset:0;pointer-events:none;opacity:0;display:none;mix-blend-mode:screen;",
  );
  spotLayer.setAttribute("data-fx-layer", "spot");

  const vignetteLayer = createEl(
    "div",
    "position:absolute;inset:0;pointer-events:none;opacity:0;display:none;",
  );
  vignetteLayer.setAttribute("data-fx-layer", "vignette");

  const glitchLayer = createEl(
    "div",
    [
      "position:absolute",
      "inset:0",
      "pointer-events:none",
      "opacity:0",
      "display:none",
      "background-image:repeating-linear-gradient(0deg,rgba(0,255,255,0.22) 0px,rgba(0,255,255,0.22) 2px,transparent 2px,transparent 6px,rgba(255,0,90,0.2) 6px,rgba(255,0,90,0.2) 8px,transparent 8px,transparent 14px)",
      "mix-blend-mode:screen",
    ].join(";"),
  );
  glitchLayer.setAttribute("data-fx-layer", "glitch");

  root.append(dimLayer, spotLayer, vignetteLayer, glitchLayer, flashLayer);
  containerEl.appendChild(root);

  function update(shot, progress = 0, t = 0) {
    const state = evaluateShotEvents(shot, progress, t);
    root.setAttribute("data-shot-events-overlay", state.active ? "active" : "idle");

    if (!state.active) {
      root.style.display = "none";
      dimLayer.style.display = "none";
      flashLayer.style.display = "none";
      spotLayer.style.display = "none";
      vignetteLayer.style.display = "none";
      glitchLayer.style.display = "none";
      return state;
    }

    root.style.display = "block";

    if (state.dimOpacity > 0) {
      dimLayer.style.display = "block";
      dimLayer.style.backgroundColor = state.dimColor;
      dimLayer.style.opacity = state.dimOpacity.toFixed(4);
    } else {
      dimLayer.style.display = "none";
    }

    if (state.flashOpacity > 0) {
      flashLayer.style.display = "block";
      flashLayer.style.backgroundColor = state.flashColor;
      flashLayer.style.opacity = state.flashOpacity.toFixed(4);
    } else {
      flashLayer.style.display = "none";
    }

    if (state.spot.active) {
      const cx = state.spot.xPct.toFixed(2);
      const cy = state.spot.yPct.toFixed(2);
      const r = state.spot.radiusPct.toFixed(2);
      spotLayer.style.display = "block";
      spotLayer.style.background = `radial-gradient(circle at ${cx}% ${cy}%, ${state.spot.color} 0%, transparent ${r}%)`;
      spotLayer.style.opacity = state.spot.opacity.toFixed(4);
    } else {
      spotLayer.style.display = "none";
    }

    if (state.vignette.active) {
      vignetteLayer.style.display = "block";
      vignetteLayer.style.background = `radial-gradient(ellipse at 50% 50%, transparent 40%, ${state.vignette.color} 100%)`;
      vignetteLayer.style.opacity = state.vignette.opacity.toFixed(4);
    } else {
      vignetteLayer.style.display = "none";
    }

    if (state.glitchOpacity > 0) {
      const shiftX = Math.sin(toFiniteNumber(t, 0) * 91.7 + clamp01(progress, 0) * 143.3) * 10;
      glitchLayer.style.display = "block";
      glitchLayer.style.opacity = state.glitchOpacity.toFixed(4);
      glitchLayer.style.transform = `translate3d(${shiftX.toFixed(2)}px, 0, 0)`;
    } else {
      glitchLayer.style.display = "none";
    }

    return state;
  }

  function destroy() {
    if (root.parentNode) {
      root.parentNode.removeChild(root);
    }
  }

  return { update, destroy };
}
