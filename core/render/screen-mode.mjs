/**
 * Deterministic Screen-Mode Overlay Module (`"none" | "cctv" | "frost" | "flashlight"`).
 *
 * Pure state evaluation (`evaluateScreenModeState`) runs in Node or browser with zero DOM,
 * enabling deterministic headless rendering and unit testing.
 * DOM overlay (`createScreenModeOverlay`) is a safe no-op when `document` is unavailable.
 */

export const VALID_SCREEN_MODES = Object.freeze([
  "none",
  "cctv",
  "frost",
  "flashlight",
]);

const VALID_MODE_SET = new Set(VALID_SCREEN_MODES);

const DEFAULT_CAM_LABEL = "CAM 1";
const DEFAULT_TEMP_LABEL = "-18°C";
const DEFAULT_BEAM_TARGET = Object.freeze([0.5, 0.5]);
const CCTV_SCANLINE_OPACITY = 0.22;
const FLASHLIGHT_RADIUS_PCT = 30;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value) {
  const num = Number(value);
  return clamp(Number.isFinite(num) ? num : 0.5, 0, 1);
}

function toFiniteTime(t) {
  const num = Number(t);
  return Number.isFinite(num) ? num : 0;
}

function normalizeLabel(value, fallback = null) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function normalizePeopleCount(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.floor(num);
}

function normalizeBeamTarget(raw) {
  if (Array.isArray(raw) && raw.length >= 2) {
    return [clamp01(raw[0]), clamp01(raw[1])];
  }
  if (raw && typeof raw === "object") {
    const x = raw.x ?? raw[0];
    const y = raw.y ?? raw[1];
    if (x !== undefined || y !== undefined) {
      return [clamp01(x), clamp01(y)];
    }
  }
  return [DEFAULT_BEAM_TARGET[0], DEFAULT_BEAM_TARGET[1]];
}

function formatCctvTimestamp(t) {
  const totalSec = Math.max(0, Math.floor(t));
  const hours = Math.floor(totalSec / 3600) % 24;
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Normalize a raw screenMode spec (string or object) into a canonical object.
 * Invalid, falsy, or unknown modes resolve to `{ mode: "none" }`.
 */
export function normalizeScreenModeSpec(raw) {
  if (!raw) {
    return { mode: "none" };
  }

  if (typeof raw === "string") {
    const mode = raw.trim().toLowerCase();
    if (!VALID_MODE_SET.has(mode) || mode === "none") {
      return { mode: "none" };
    }
    return buildDefaultSpecForMode(mode, {});
  }

  if (typeof raw === "object") {
    const modeRaw = typeof raw.mode === "string" ? raw.mode.trim().toLowerCase() : "";
    if (!VALID_MODE_SET.has(modeRaw) || modeRaw === "none") {
      return { mode: "none" };
    }
    return buildDefaultSpecForMode(modeRaw, raw);
  }

  return { mode: "none" };
}

function buildDefaultSpecForMode(mode, raw) {
  if (mode === "cctv") {
    return {
      mode: "cctv",
      camLabel: normalizeLabel(raw.camLabel, null),
      timestamp: normalizeLabel(raw.timestamp, null),
      peopleCount: normalizePeopleCount(raw.peopleCount),
    };
  }
  if (mode === "frost") {
    return {
      mode: "frost",
      tempLabel: normalizeLabel(raw.tempLabel, null),
    };
  }
  if (mode === "flashlight") {
    return {
      mode: "flashlight",
      beamTarget: normalizeBeamTarget(raw.beamTarget),
    };
  }
  return { mode: "none" };
}

/**
 * Pure deterministic evaluation of the active screen mode overlay state.
 */
export function evaluateScreenModeState(raw, progress, t, meta = {}) {
  const spec = normalizeScreenModeSpec(raw);
  const time = toFiniteTime(t);
  const safeMeta = meta && typeof meta === "object" ? meta : {};

  if (spec.mode === "cctv") {
    const camLabel = spec.camLabel ?? normalizeLabel(safeMeta.camLabel, DEFAULT_CAM_LABEL);
    const timestamp =
      spec.timestamp ?? normalizeLabel(safeMeta.timestamp, formatCctvTimestamp(time));
    const peopleCount =
      spec.peopleCount !== null ? spec.peopleCount : normalizePeopleCount(safeMeta.peopleCount);

    return {
      active: true,
      mode: "cctv",
      recOn: Math.sin(time * 5.5) > -0.2,
      camLabel,
      timestamp,
      peopleCount,
      scanlineOpacity: CCTV_SCANLINE_OPACITY,
    };
  }

  if (spec.mode === "frost") {
    const tempLabel = spec.tempLabel ?? normalizeLabel(safeMeta.tempLabel, DEFAULT_TEMP_LABEL);
    return {
      active: true,
      mode: "frost",
      frostAlpha: 0.72 + Math.sin(time * 1.4) * 0.08,
      tempLabel,
    };
  }

  if (spec.mode === "flashlight") {
    const [baseX, baseY] = spec.beamTarget;
    const swayX = Math.sin(time * 1.7) * 0.025 + Math.sin(time * 3.9 + 1.1) * 0.01;
    const swayY = Math.cos(time * 1.3 + 0.4) * 0.02 + Math.sin(time * 2.8 + 2.3) * 0.008;
    return {
      active: true,
      mode: "flashlight",
      beamX: clamp01(baseX + swayX),
      beamY: clamp01(baseY + swayY),
      radiusPct: FLASHLIGHT_RADIUS_PCT,
    };
  }

  return {
    active: false,
    mode: "none",
  };
}

function createEl(tag, cssText) {
  const el = document.createElement(tag);
  if (cssText) el.style.cssText = cssText;
  return el;
}

/**
 * Create a DOM screen-mode overlay mounted inside `container`.
 * Safe no-op when `typeof document === "undefined"` or `!container`.
 */
export function createScreenModeOverlay(container, opts = {}) {
  if (typeof document === "undefined" || !container) {
    return {
      update(shot, progress = 0, t = 0, meta = {}) {
        const raw =
          shot && typeof shot === "object" && "screenMode" in shot ? shot.screenMode : shot;
        return evaluateScreenModeState(raw, progress, t, meta);
      },
      destroy() {},
    };
  }

  const zIndex = Number.isFinite(Number(opts.zIndex)) ? Number(opts.zIndex) : 18;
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
  root.setAttribute("data-screen-mode-overlay", "none");

  // --- CCTV layer ---
  const cctvLayer = createEl(
    "div",
    "position:absolute;inset:0;display:none;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#f8fafc;",
  );
  const cctvScanlines = createEl(
    "div",
    [
      "position:absolute",
      "inset:0",
      "background-image:repeating-linear-gradient(0deg,rgba(0,0,0,0.65) 0px,rgba(0,0,0,0.65) 2px,transparent 2px,transparent 4px)",
      `opacity:${CCTV_SCANLINE_OPACITY}`,
    ].join(";"),
  );
  const cctvVignette = createEl(
    "div",
    "position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,transparent 54%,rgba(0,0,0,0.58) 100%);",
  );
  const cctvTopBar = createEl(
    "div",
    "position:absolute;top:52px;left:48px;right:48px;display:flex;align-items:center;justify-content:space-between;gap:16px;text-shadow:0 2px 6px rgba(0,0,0,0.85);",
  );
  const cctvLeft = createEl("div", "display:flex;align-items:center;gap:12px;");
  const cctvRecDot = createEl(
    "span",
    "display:inline-block;width:16px;height:16px;border-radius:9999px;background:#ef4444;box-shadow:0 0 10px rgba(239,68,68,0.85);",
  );
  const cctvRecText = createEl(
    "span",
    "font-size:24px;font-weight:700;letter-spacing:0.08em;color:#f87171;",
  );
  cctvRecText.textContent = "REC";
  const cctvCamLabel = createEl(
    "span",
    "font-size:24px;font-weight:600;letter-spacing:0.04em;color:#f8fafc;",
  );
  cctvLeft.append(cctvRecDot, cctvRecText, cctvCamLabel);
  const cctvTimestamp = createEl(
    "div",
    "font-size:22px;font-weight:600;letter-spacing:0.05em;color:#e2e8f0;background:rgba(15,23,42,0.55);padding:6px 12px;border-radius:6px;border:1px solid rgba(255,255,255,0.22);",
  );
  cctvTopBar.append(cctvLeft, cctvTimestamp);
  const cctvPeopleBadge = createEl(
    "div",
    "position:absolute;bottom:64px;left:48px;display:none;font-size:22px;font-weight:600;letter-spacing:0.04em;color:#f8fafc;background:rgba(15,23,42,0.62);padding:6px 14px;border-radius:6px;border:1px solid rgba(255,255,255,0.25);",
  );
  cctvLayer.append(cctvScanlines, cctvVignette, cctvTopBar, cctvPeopleBadge);

  // --- Frost layer ---
  const frostLayer = createEl("div", "position:absolute;inset:0;display:none;");
  const frostEdge = createEl(
    "div",
    [
      "position:absolute",
      "inset:0",
      "background:radial-gradient(ellipse at 50% 50%,transparent 48%,rgba(186,230,253,0.42) 76%,rgba(224,242,254,0.88) 100%)",
      "box-shadow:inset 0 0 90px rgba(186,230,253,0.85),inset 0 0 28px rgba(255,255,255,0.92)",
    ].join(";"),
  );
  const frostBadge = createEl(
    "div",
    [
      "position:absolute",
      "top:52px",
      "right:48px",
      "font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace",
      "font-size:28px",
      "font-weight:700",
      "letter-spacing:0.04em",
      "color:#e0f2fe",
      "background:rgba(12,74,110,0.62)",
      "padding:8px 16px",
      "border-radius:10px",
      "border:1px solid rgba(186,230,253,0.65)",
      "text-shadow:0 2px 8px rgba(2,132,199,0.65)",
    ].join(";"),
  );
  frostLayer.append(frostEdge, frostBadge);

  // --- Flashlight layer ---
  const flashlightLayer = createEl("div", "position:absolute;inset:0;display:none;");

  root.append(cctvLayer, frostLayer, flashlightLayer);
  container.appendChild(root);

  function update(shot, progress = 0, t = 0, meta = {}) {
    const raw =
      shot && typeof shot === "object" && "screenMode" in shot ? shot.screenMode : shot;
    const state = evaluateScreenModeState(raw, progress, t, meta);
    root.setAttribute("data-screen-mode-overlay", state.mode);

    cctvLayer.style.display = "none";
    frostLayer.style.display = "none";
    flashlightLayer.style.display = "none";

    if (!state.active) {
      root.style.display = "none";
      return state;
    }

    root.style.display = "block";

    if (state.mode === "cctv") {
      cctvLayer.style.display = "block";
      cctvScanlines.style.opacity = String(state.scanlineOpacity);
      cctvRecDot.style.opacity = state.recOn ? "1" : "0.18";
      cctvRecText.style.opacity = state.recOn ? "1" : "0.45";
      cctvCamLabel.textContent = state.camLabel;
      cctvTimestamp.textContent = state.timestamp;
      if (state.peopleCount !== null) {
        cctvPeopleBadge.style.display = "block";
        cctvPeopleBadge.textContent = `PEOPLE: ${state.peopleCount}`;
      } else {
        cctvPeopleBadge.style.display = "none";
      }
      return state;
    }

    if (state.mode === "frost") {
      frostLayer.style.display = "block";
      frostEdge.style.opacity = String(state.frostAlpha.toFixed(4));
      frostBadge.textContent = state.tempLabel;
      return state;
    }

    if (state.mode === "flashlight") {
      const cx = (state.beamX * 100).toFixed(2);
      const cy = (state.beamY * 100).toFixed(2);
      const inner = Math.max(8, state.radiusPct * 0.55).toFixed(2);
      const outer = state.radiusPct.toFixed(2);
      flashlightLayer.style.display = "block";
      flashlightLayer.style.background = `radial-gradient(circle at ${cx}% ${cy}%, rgba(255,248,220,0.08) 0%, rgba(255,248,220,0) ${inner}%, rgba(2,4,10,0.92) ${outer}%, rgba(0,0,0,0.96) 100%)`;
      return state;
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
