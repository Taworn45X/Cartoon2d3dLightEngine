/**
 * Pure, zero-DOM, stateless, deterministic acting-timing & micro-motion planner
 * for P1-B preview mode (`actingMode = "preview"`).
 *
 * Reuses easing curves from `./tween-manager.js` and references priority/mask
 * conventions from `./animator.js` without introducing a competing priority system.
 *
 * Units (all outputs are guaranteed finite / NaN-free):
 * - `p`, `eyeLead`, `ikWeight`, `freeArmDrop`: [0, 1]
 * - `armRaise`: [0, 1.15]
 * - `gazeBiasX`, `gazeBiasY`, `browLift`, `mouthCorner`: [-1, 1]
 * - `headYawOffset`, `headTiltOffset`, `torsoLeanOffset`, `shoulderTilt`, `freeArmSway`: radians
 * - `hipShiftX`, `shoulderLift`: normalized body-scale offsets
 * - `squashY`, `stretchX`: scale multipliers around feet anchor (y = 0)
 */

import { ANIMATION_MASKS, ANIMATION_PRIORITIES } from "./animator.js";
import { EASING_FNS } from "./tween-manager.js";

export const ACTING_MODES = Object.freeze(["legacy", "preview"]);
export const ACTING_STYLES = Object.freeze(["deadpan", "natural", "expressive"]);

export const ACTING_STYLE_PROFILES = Object.freeze({
  deadpan: Object.freeze({
    timingScale: 0.78,
    anticipationScale: 0.25,
    amplitude: 0.35,
    eyeLeadAmp: 0.65,
    headAmp: 0.35,
    torsoAmp: 0.22,
    hipShiftAmp: 0.25,
    shoulderAmp: 0.25,
    browAmp: 0.2,
    mouthAmp: 0.15,
    squashAmp: 0.008,
    holdBias: 0.06,
    settleEase: "cubicOut",
    raiseEase: "quadInOut",
    freeArmAmp: 0.2,
  }),
  natural: Object.freeze({
    timingScale: 1.0,
    anticipationScale: 1.0,
    amplitude: 1.0,
    eyeLeadAmp: 1.0,
    headAmp: 1.0,
    torsoAmp: 1.0,
    hipShiftAmp: 1.0,
    shoulderAmp: 1.0,
    browAmp: 1.0,
    mouthAmp: 1.0,
    squashAmp: 0.032,
    holdBias: 0.0,
    settleEase: "quadOut",
    raiseEase: "sineInOut",
    freeArmAmp: 1.0,
  }),
  expressive: Object.freeze({
    timingScale: 1.15,
    anticipationScale: 1.45,
    amplitude: 1.45,
    eyeLeadAmp: 1.35,
    headAmp: 1.4,
    torsoAmp: 1.45,
    hipShiftAmp: 1.45,
    shoulderAmp: 1.5,
    browAmp: 1.55,
    mouthAmp: 1.45,
    squashAmp: 0.072,
    holdBias: -0.04,
    settleEase: "backOut",
    raiseEase: "backOut",
    freeArmAmp: 1.45,
  }),
});

const GRIP_ACTIONS = new Set([
  "pick_up",
  "grab_hold",
  "drink",
  "put_down",
  "hold",
  "carry",
  "pour",
  "use_prop",
]);

const REACTION_ACTIONS = new Set([
  "look_at",
  "react",
  "reaction",
  "startle",
  "surprised",
  "double_take",
  "glance",
  "turn_head",
  "freeze",
]);

const WALK_ACTIONS = new Set(["walk", "run", "jog", "sprint", "stride"]);
const TALK_ACTIONS = new Set(["talk", "speak", "explain", "narrate", "argue"]);
const MARKER_ACCENT_RE = /point|hit|impact|tap|reveal|accent|cue|beat|grab|reach|look/i;

// Reference animator priority tiers (read-only alignment; no competing system).
const ACTION_MASK_HINT = ANIMATION_MASKS.includes("upper") ? "upper" : "full";
const ACTION_PRIORITY_HINT = ANIMATION_PRIORITIES.Action;

const EXPRESSION_PRESETS = Object.freeze({
  neutral: Object.freeze({
    eyeOpen: 1.0,
    pupilScale: 1.0,
    browLift: 0.0,
    browTilt: 0.0,
    mouthCorner: 0.0,
    mouthOpen: 0.0,
    squashHint: 0.0,
  }),
  deadpan: Object.freeze({
    eyeOpen: 0.86,
    pupilScale: 0.96,
    browLift: -0.04,
    browTilt: 0.0,
    mouthCorner: 0.0,
    mouthOpen: 0.0,
    squashHint: 0.0,
  }),
  calm: Object.freeze({
    eyeOpen: 0.95,
    pupilScale: 1.0,
    browLift: 0.02,
    browTilt: 0.0,
    mouthCorner: 0.05,
    mouthOpen: 0.0,
    squashHint: 0.0,
  }),
  curious: Object.freeze({
    eyeOpen: 1.08,
    pupilScale: 1.05,
    browLift: 0.28,
    browTilt: 0.2,
    mouthCorner: 0.04,
    mouthOpen: 0.06,
    squashHint: 0.015,
  }),
  thinking: Object.freeze({
    eyeOpen: 0.92,
    pupilScale: 0.98,
    browLift: 0.12,
    browTilt: -0.18,
    mouthCorner: -0.04,
    mouthOpen: 0.0,
    squashHint: -0.01,
  }),
  surprised: Object.freeze({
    eyeOpen: 1.32,
    pupilScale: 0.78,
    browLift: 0.52,
    browTilt: 0.12,
    mouthCorner: -0.05,
    mouthOpen: 0.65,
    squashHint: 0.06,
  }),
  shocked: Object.freeze({
    eyeOpen: 1.4,
    pupilScale: 0.68,
    browLift: 0.62,
    browTilt: 0.25,
    mouthCorner: -0.12,
    mouthOpen: 0.85,
    squashHint: 0.08,
  }),
  smug: Object.freeze({
    eyeOpen: 0.84,
    pupilScale: 0.95,
    browLift: 0.16,
    browTilt: -0.22,
    mouthCorner: 0.58,
    mouthOpen: 0.04,
    squashHint: 0.01,
  }),
  smirk: Object.freeze({
    eyeOpen: 0.88,
    pupilScale: 0.96,
    browLift: 0.14,
    browTilt: -0.16,
    mouthCorner: 0.45,
    mouthOpen: 0.0,
    squashHint: 0.0,
  }),
  holding_laugh: Object.freeze({
    eyeOpen: 0.8,
    pupilScale: 1.0,
    browLift: 0.22,
    browTilt: 0.1,
    mouthCorner: 0.68,
    mouthOpen: 0.06,
    squashHint: -0.025,
  }),
  happy: Object.freeze({
    eyeOpen: 1.02,
    pupilScale: 1.06,
    browLift: 0.26,
    browTilt: 0.06,
    mouthCorner: 0.82,
    mouthOpen: 0.34,
    squashHint: 0.03,
  }),
  laugh: Object.freeze({
    eyeOpen: 0.66,
    pupilScale: 1.04,
    browLift: 0.34,
    browTilt: 0.08,
    mouthCorner: 0.95,
    mouthOpen: 0.78,
    squashHint: 0.04,
  }),
  angry: Object.freeze({
    eyeOpen: 0.9,
    pupilScale: 0.88,
    browLift: -0.45,
    browTilt: -0.78,
    mouthCorner: -0.62,
    mouthOpen: 0.28,
    squashHint: -0.035,
  }),
  annoyed: Object.freeze({
    eyeOpen: 0.78,
    pupilScale: 0.94,
    browLift: -0.22,
    browTilt: -0.42,
    mouthCorner: -0.28,
    mouthOpen: 0.0,
    squashHint: -0.015,
  }),
  sad: Object.freeze({
    eyeOpen: 0.82,
    pupilScale: 1.04,
    browLift: -0.18,
    browTilt: 0.56,
    mouthCorner: -0.58,
    mouthOpen: 0.05,
    squashHint: -0.04,
  }),
  worried: Object.freeze({
    eyeOpen: 1.06,
    pupilScale: 0.9,
    browLift: 0.14,
    browTilt: 0.62,
    mouthCorner: -0.36,
    mouthOpen: 0.14,
    squashHint: -0.02,
  }),
  scared: Object.freeze({
    eyeOpen: 1.32,
    pupilScale: 0.72,
    browLift: 0.58,
    browTilt: 0.65,
    mouthCorner: -0.48,
    mouthOpen: 0.55,
    squashHint: -0.045,
  }),
  confused: Object.freeze({
    eyeOpen: 1.02,
    pupilScale: 0.96,
    browLift: 0.18,
    browTilt: -0.32,
    mouthCorner: -0.18,
    mouthOpen: 0.1,
    squashHint: 0.0,
  }),
  serious: Object.freeze({
    eyeOpen: 0.9,
    pupilScale: 0.95,
    browLift: -0.18,
    browTilt: -0.3,
    mouthCorner: -0.08,
    mouthOpen: 0.0,
    squashHint: -0.01,
  }),
});

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value <= min) return min;
  if (value >= max) return max;
  return value;
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

function finiteOr(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function ease(name, x) {
  const fn = EASING_FNS[name] || EASING_FNS.quadOut;
  const clamped = clamp01(x);
  const out = fn(clamped);
  return Number.isFinite(out) ? out : clamped;
}

function spanProgress(p, a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) {
    return p >= b ? 1 : 0;
  }
  return clamp01((p - a) / (b - a));
}

function normalizeName(raw) {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function toFacingDir(raw) {
  if (Number.isFinite(raw)) {
    return raw < 0 ? -1 : 1;
  }
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "left" || lower === "l" || lower === "-1") return -1;
  }
  return 1;
}

function makeSquashStretch(delta) {
  const clampedDelta = clamp(finiteOr(delta, 0), -0.12, 0.12);
  const squashY = clamp(1 + clampedDelta, 0.88, 1.12);
  const stretchX = clamp(1 / squashY, 0.89, 1.14);
  return { squashY, stretchX };
}

function sanitizeState(raw) {
  return {
    active: Boolean(raw.active),
    mode: raw.mode === "preview" ? "preview" : "legacy",
    phase: typeof raw.phase === "string" && raw.phase ? raw.phase : "idle",
    p: clamp01(finiteOr(raw.p, 0)),
    eyeLead: clamp01(finiteOr(raw.eyeLead, 0)),
    gazeBiasX: clamp(finiteOr(raw.gazeBiasX, 0), -1, 1),
    gazeBiasY: clamp(finiteOr(raw.gazeBiasY, 0), -1, 1),
    headYawOffset: clamp(finiteOr(raw.headYawOffset, 0), -0.6, 0.6),
    headTiltOffset: clamp(finiteOr(raw.headTiltOffset, 0), -0.4, 0.4),
    torsoLeanOffset: clamp(finiteOr(raw.torsoLeanOffset, 0), -0.35, 0.35),
    hipShiftX: clamp(finiteOr(raw.hipShiftX, 0), -0.25, 0.25),
    shoulderTilt: clamp(finiteOr(raw.shoulderTilt, 0), -0.3, 0.3),
    shoulderLift: clamp(finiteOr(raw.shoulderLift, 0), -0.15, 0.25),
    ikWeight: clamp01(finiteOr(raw.ikWeight, 0)),
    armRaise: clamp(finiteOr(raw.armRaise, 0), 0, 1.15),
    freeArmSway: clamp(finiteOr(raw.freeArmSway, 0), -0.5, 0.5),
    freeArmDrop: clamp01(finiteOr(raw.freeArmDrop, 0)),
    squashY: clamp(finiteOr(raw.squashY, 1), 0.85, 1.15),
    stretchX: clamp(finiteOr(raw.stretchX, 1), 0.85, 1.15),
    browLift: clamp(finiteOr(raw.browLift, 0), -1, 1),
    mouthCorner: clamp(finiteOr(raw.mouthCorner, 0), -1, 1),
    gripLocked: Boolean(raw.gripLocked),
    debugTag: typeof raw.debugTag === "string" ? raw.debugTag : "",
  };
}

function buildInactiveState(mode = "legacy") {
  return sanitizeState({
    active: false,
    mode,
    phase: "inactive",
    p: 0,
    eyeLead: 0,
    gazeBiasX: 0,
    gazeBiasY: 0,
    headYawOffset: 0,
    headTiltOffset: 0,
    torsoLeanOffset: 0,
    hipShiftX: 0,
    shoulderTilt: 0,
    shoulderLift: 0,
    ikWeight: 0,
    armRaise: 0,
    freeArmSway: 0,
    freeArmDrop: 0,
    squashY: 1,
    stretchX: 1,
    browLift: 0,
    mouthCorner: 0,
    gripLocked: false,
    debugTag: `${mode}:inactive`,
  });
}

function resolveExpressionPreset(expr) {
  if (expr && typeof expr === "object") {
    const base = EXPRESSION_PRESETS.neutral;
    return {
      eyeOpen: clamp(finiteOr(expr.eyeOpen, base.eyeOpen), 0.4, 1.5),
      pupilScale: clamp(finiteOr(expr.pupilScale, base.pupilScale), 0.6, 1.3),
      browLift: clamp(finiteOr(expr.browLift, base.browLift), -1, 1),
      browTilt: clamp(finiteOr(expr.browTilt, base.browTilt), -1, 1),
      mouthCorner: clamp(finiteOr(expr.mouthCorner, base.mouthCorner), -1, 1),
      mouthOpen: clamp(finiteOr(expr.mouthOpen, base.mouthOpen), 0, 1),
      squashHint: clamp(finiteOr(expr.squashHint, base.squashHint), -0.1, 0.1),
    };
  }
  const key = normalizeName(expr);
  if (key && Object.hasOwn(EXPRESSION_PRESETS, key)) {
    return EXPRESSION_PRESETS[key];
  }
  return EXPRESSION_PRESETS.neutral;
}

function findAccentMarkerP(markers, start, end) {
  if (!Array.isArray(markers) || markers.length === 0) return null;
  const duration = end - start;
  if (!Number.isFinite(duration) || duration <= 0) return null;

  let preferred = null;
  let fallback = null;

  for (const marker of markers) {
    if (!marker || typeof marker !== "object") continue;
    const rawTime = Number.isFinite(marker.t)
      ? marker.t
      : (Number.isFinite(marker.at) ? (marker.normalized === true ? start + marker.at * duration : marker.at) : NaN);
    if (!Number.isFinite(rawTime)) continue;
    if (rawTime < start || rawTime > end) continue;

    const candidateP = clamp01((rawTime - start) / duration);
    if (candidateP < 0.2 || candidateP > 0.9) continue;

    const name = normalizeName(marker.name);
    if (name && MARKER_ACCENT_RE.test(name)) {
      if (preferred === null || candidateP < preferred) preferred = candidateP;
    } else if (fallback === null || candidateP < fallback) {
      fallback = candidateP;
    }
  }

  return preferred !== null ? preferred : fallback;
}

function computePointPhases(duration, markers, start, end) {
  let restEnd = 0.1;
  let eyeEnd = 0.25;
  let prepEnd = 0.4;
  let raiseEnd = 0.55;
  let holdEnd = 0.8;
  let secondaryScale = 1.0;

  if (duration < 0.7) {
    // Short shot (e.g. 0.4s): drop drawn-out rest/prep, keep crisp eye-lead + point read.
    restEnd = 0.0;
    eyeEnd = 0.18;
    prepEnd = 0.18;
    raiseEnd = 0.42;
    holdEnd = 0.82;
    secondaryScale = 0.35;
  } else if (duration > 3.0) {
    // Long shot (e.g. 5.0s): cap anticipation/turn in real seconds; extend readable hold.
    const restSec = Math.min(0.1 * duration, 0.25);
    const eyeSec = Math.min(0.15 * duration, 0.28);
    const prepSec = Math.min(0.15 * duration, 0.32);
    const raiseSec = Math.min(0.15 * duration, 0.35);
    const settleSec = Math.min(0.2 * duration, 0.55);

    restEnd = restSec / duration;
    eyeEnd = restEnd + eyeSec / duration;
    prepEnd = eyeEnd + prepSec / duration;
    raiseEnd = prepEnd + raiseSec / duration;
    holdEnd = 1.0 - settleSec / duration;
  }

  const markerP = findAccentMarkerP(markers, start, end);
  if (markerP !== null) {
    const minRaise = prepEnd + 0.05;
    const maxRaise = holdEnd - 0.05;
    if (maxRaise > minRaise) {
      raiseEnd = clamp(markerP, minRaise, maxRaise);
    }
  }

  return { restEnd, eyeEnd, prepEnd, raiseEnd, holdEnd, secondaryScale };
}

function makeDebugTag(action, styleName, phase, p, ikWeight) {
  const safeAction = action || "idle";
  return `${safeAction}:${styleName}:${phase}:p${p.toFixed(2)}:ik${ikWeight.toFixed(2)}`;
}

/**
 * Resolves the acting pipeline mode. Defaults to `"preview"` unless
 * `"legacy"` is explicitly requested (`COMPAT`).
 *
 * @param {string | { actingMode?: string, mode?: string } | null | undefined} opts
 * @returns {"legacy" | "preview"}
 */
export function resolveActingMode(opts) {
  const raw = typeof opts === "string"
    ? opts
    : (opts && typeof opts === "object" ? (opts.actingMode ?? opts.mode) : "");
  return normalizeName(raw) === "legacy" ? "legacy" : "preview";
}

/**
 * Resolves an acting style name, defaulting cleanly to `"natural"`.
 *
 * @param {string | null | undefined} styleName
 * @returns {"deadpan" | "natural" | "expressive"}
 */
export function resolveActingStyle(styleName) {
  const key = normalizeName(styleName);
  return ACTING_STYLES.includes(key) ? key : "natural";
}

/**
 * Pure numeric helper interpolating continuous eye, brow, mouth, and squash
 * parameters between two expressions (preset names or parameter objects).
 *
 * @param {string | object | null | undefined} fromExpr
 * @param {string | object | null | undefined} toExpr
 * @param {number} blend01
 * @returns {{ eyeOpen: number, pupilScale: number, browLift: number, browTilt: number, mouthCorner: number, mouthOpen: number, squashHint: number, blend: number }}
 */
export function blendExpressionParams(fromExpr, toExpr, blend01) {
  const from = resolveExpressionPreset(fromExpr);
  const to = resolveExpressionPreset(toExpr);
  const b = clamp01(finiteOr(blend01, 0));

  return {
    eyeOpen: clamp(lerp(from.eyeOpen, to.eyeOpen, b), 0.4, 1.5),
    pupilScale: clamp(lerp(from.pupilScale, to.pupilScale, b), 0.6, 1.3),
    browLift: clamp(lerp(from.browLift, to.browLift, b), -1, 1),
    browTilt: clamp(lerp(from.browTilt, to.browTilt, b), -1, 1),
    mouthCorner: clamp(lerp(from.mouthCorner, to.mouthCorner, b), -1, 1),
    mouthOpen: clamp(lerp(from.mouthOpen, to.mouthOpen, b), 0, 1),
    squashHint: clamp(lerp(from.squashHint, to.squashHint, b), -0.1, 0.1),
    blend: b,
  };
}

function planPointAt(ctx) {
  const {
    p,
    duration,
    localT,
    profile,
    styleName,
    expr,
    intensity,
    carryIn,
    carryOut,
    weightShiftAllowed,
    dir,
    markers,
    start,
    end,
    gripLocked,
  } = ctx;

  const { restEnd, eyeEnd, prepEnd, raiseEnd, holdEnd, secondaryScale } =
    computePointPhases(duration, markers, start, end);

  let phase = "hold";
  let eyeLead = 0;
  let gazeBiasX = 0;
  let gazeBiasY = 0;
  let headYawOffset = 0;
  let headTiltOffset = 0;
  let torsoLeanOffset = 0;
  let hipShiftX = 0;
  let shoulderTilt = 0;
  let shoulderLift = 0;
  let ikWeight = 0;
  let armRaise = 0;
  let freeArmSway = 0;
  let freeArmDrop = 0;
  let squashDelta = 0;
  let browOffset = expr.browLift * profile.browAmp;
  let mouthOffset = expr.mouthCorner;

  const breathe = Math.sin(localT * 2.4) * 0.006 * profile.amplitude * secondaryScale * intensity;

  if (duration <= 0) {
    phase = carryOut ? "hold_carryover" : "instant";
    eyeLead = 1;
    gazeBiasX = dir * 0.72 * profile.eyeLeadAmp;
    headYawOffset = dir * 0.22 * profile.headAmp;
    torsoLeanOffset = dir * 0.06 * profile.torsoAmp;
    hipShiftX = weightShiftAllowed ? dir * 0.04 * profile.hipShiftAmp : 0;
    ikWeight = 1;
    armRaise = 1;
    freeArmDrop = 0.25 * profile.freeArmAmp;
  } else if (p < restEnd) {
    phase = carryIn ? "carryover" : "rest";
    if (carryIn) {
      eyeLead = 1;
      gazeBiasX = dir * 0.65 * profile.eyeLeadAmp;
      headYawOffset = dir * 0.2 * profile.headAmp;
      torsoLeanOffset = dir * 0.05 * profile.torsoAmp;
      hipShiftX = weightShiftAllowed ? dir * 0.03 * profile.hipShiftAmp : 0;
      ikWeight = 1;
      armRaise = 1;
      freeArmDrop = 0.2 * profile.freeArmAmp;
    } else {
      ikWeight = gripLocked ? 1 : 0;
      armRaise = gripLocked ? 1 : 0;
      hipShiftX = 0;
    }
  } else if (p < eyeEnd) {
    phase = "eye_lead";
    const u = ease("quadOut", spanProgress(p, restEnd, eyeEnd));
    eyeLead = carryIn ? 1 : u;
    gazeBiasX = dir * lerp(carryIn ? 0.65 : 0, 0.78, u) * profile.eyeLeadAmp;
    gazeBiasY = -0.04 * u * profile.eyeLeadAmp;
    if (carryIn) {
      headYawOffset = dir * 0.2 * profile.headAmp;
      torsoLeanOffset = dir * 0.05 * profile.torsoAmp;
      hipShiftX = weightShiftAllowed ? dir * 0.03 * profile.hipShiftAmp : 0;
      ikWeight = 1;
      armRaise = 1;
    } else {
      headYawOffset = dir * 0.02 * u * profile.headAmp;
      ikWeight = gripLocked ? 1 : 0;
      armRaise = gripLocked ? 1 : 0;
    }
    browOffset += 0.08 * u * profile.browAmp;
  } else if (p < prepEnd) {
    phase = "prep";
    const u = ease("sineInOut", spanProgress(p, eyeEnd, prepEnd));
    const antic = profile.anticipationScale * secondaryScale;
    eyeLead = 1;
    gazeBiasX = dir * 0.78 * profile.eyeLeadAmp;
    gazeBiasY = -0.04 * profile.eyeLeadAmp;
    if (carryIn) {
      headYawOffset = dir * 0.22 * profile.headAmp;
      torsoLeanOffset = dir * 0.06 * profile.torsoAmp;
      hipShiftX = weightShiftAllowed ? dir * 0.035 * profile.hipShiftAmp : 0;
      ikWeight = 1;
      armRaise = 1;
    } else {
      headYawOffset = dir * lerp(0.02, 0.14, u) * profile.headAmp;
      headTiltOffset = -dir * 0.04 * u * profile.headAmp * secondaryScale;
      torsoLeanOffset = -dir * 0.05 * u * profile.torsoAmp * antic;
      hipShiftX = weightShiftAllowed ? -dir * 0.055 * u * profile.hipShiftAmp * antic : 0;
      shoulderLift = 0.055 * u * profile.shoulderAmp;
      shoulderTilt = -dir * 0.06 * u * profile.shoulderAmp;
      squashDelta = -profile.squashAmp * 0.65 * Math.sin(u * Math.PI) * secondaryScale;
      freeArmSway = dir * 0.1 * u * profile.freeArmAmp * secondaryScale;
      freeArmDrop = 0.18 * u * profile.freeArmAmp;
      ikWeight = gripLocked ? 1 : 0;
      armRaise = gripLocked ? 1 : 0;
    }
    browOffset += lerp(0.08, 0.18, u) * profile.browAmp;
  } else if (p < raiseEnd) {
    phase = "arm_raise";
    const rawU = spanProgress(p, prepEnd, raiseEnd);
    const raiseU = ease(profile.raiseEase, rawU);
    const boundedU = ease("sineInOut", rawU);
    eyeLead = 1;
    gazeBiasX = dir * lerp(0.78, 0.72, boundedU) * profile.eyeLeadAmp;
    gazeBiasY = -0.05 * profile.eyeLeadAmp;
    headYawOffset = dir * lerp(0.14, 0.26, boundedU) * profile.headAmp;
    headTiltOffset = dir * lerp(-0.04, 0.05, boundedU) * profile.headAmp * secondaryScale;
    torsoLeanOffset = dir * lerp(-0.05 * profile.anticipationScale, 0.08, boundedU) * profile.torsoAmp;
    hipShiftX = weightShiftAllowed
      ? dir * lerp(-0.055 * profile.anticipationScale * secondaryScale, 0.048, boundedU) * profile.hipShiftAmp
      : 0;
    shoulderLift = lerp(0.055, 0.032, boundedU) * profile.shoulderAmp;
    shoulderTilt = dir * lerp(-0.06, 0.055, boundedU) * profile.shoulderAmp;
    squashDelta = profile.squashAmp * 0.65 * Math.sin(boundedU * Math.PI) * secondaryScale;
    freeArmSway = -dir * lerp(-0.1, 0.18, boundedU) * profile.freeArmAmp * secondaryScale;
    freeArmDrop = lerp(0.18, 0.34, boundedU) * profile.freeArmAmp;

    ikWeight = (carryIn || gripLocked) ? 1 : clamp01(boundedU);
    armRaise = (carryIn || gripLocked) ? 1 : clamp(raiseU, 0, 1.15);
    browOffset += lerp(0.18, 0.22, boundedU) * profile.browAmp;
  } else if (p < holdEnd) {
    phase = "hold";
    const u = spanProgress(p, raiseEnd, holdEnd);
    const micro = Math.sin(u * Math.PI) * 0.012 * profile.amplitude * secondaryScale;
    eyeLead = 1;
    gazeBiasX = dir * 0.72 * profile.eyeLeadAmp;
    gazeBiasY = -0.05 * profile.eyeLeadAmp;
    headYawOffset = dir * (0.26 + micro) * profile.headAmp;
    headTiltOffset = dir * 0.05 * profile.headAmp * secondaryScale;
    torsoLeanOffset = dir * (0.08 + breathe) * profile.torsoAmp;
    hipShiftX = weightShiftAllowed ? dir * 0.048 * profile.hipShiftAmp : 0;
    shoulderLift = (0.032 + breathe * 0.6) * profile.shoulderAmp;
    shoulderTilt = dir * 0.055 * profile.shoulderAmp;
    squashDelta = breathe * 0.5;
    freeArmSway = -dir * 0.18 * profile.freeArmAmp * secondaryScale;
    freeArmDrop = 0.34 * profile.freeArmAmp;
    ikWeight = 1;
    armRaise = 1;
    browOffset += 0.22 * profile.browAmp;
  } else {
    if (carryOut || gripLocked) {
      phase = "hold_carryover";
      eyeLead = 1;
      gazeBiasX = dir * 0.72 * profile.eyeLeadAmp;
      gazeBiasY = -0.05 * profile.eyeLeadAmp;
      headYawOffset = dir * 0.26 * profile.headAmp;
      headTiltOffset = dir * 0.05 * profile.headAmp * secondaryScale;
      torsoLeanOffset = dir * (0.08 + breathe) * profile.torsoAmp;
      hipShiftX = weightShiftAllowed ? dir * 0.048 * profile.hipShiftAmp : 0;
      shoulderLift = 0.032 * profile.shoulderAmp;
      shoulderTilt = dir * 0.055 * profile.shoulderAmp;
      freeArmSway = -dir * 0.16 * profile.freeArmAmp * secondaryScale;
      freeArmDrop = 0.3 * profile.freeArmAmp;
      ikWeight = 1;
      armRaise = 1;
      browOffset += 0.2 * profile.browAmp;
    } else {
      phase = "settle";
      const u = spanProgress(p, holdEnd, 1.0);
      const eyeBack = ease("quadOut", clamp01(u * 1.4));
      const bodyBack = ease(profile.settleEase, u);
      const bodyRemain = clamp(1 - bodyBack, -0.08, 1);
      eyeLead = clamp01(1 - eyeBack);
      gazeBiasX = dir * 0.72 * (1 - eyeBack) * profile.eyeLeadAmp;
      gazeBiasY = -0.05 * (1 - eyeBack) * profile.eyeLeadAmp;
      headYawOffset = dir * 0.26 * bodyRemain * profile.headAmp;
      headTiltOffset = dir * 0.05 * bodyRemain * profile.headAmp * secondaryScale;
      torsoLeanOffset = dir * 0.08 * bodyRemain * profile.torsoAmp;
      hipShiftX = weightShiftAllowed ? dir * 0.048 * bodyRemain * profile.hipShiftAmp : 0;
      shoulderLift = 0.032 * Math.max(0, bodyRemain) * profile.shoulderAmp;
      shoulderTilt = dir * 0.055 * bodyRemain * profile.shoulderAmp;
      squashDelta = -profile.squashAmp * 0.25 * Math.sin(u * Math.PI) * secondaryScale;
      freeArmSway = -dir * 0.18 * bodyRemain * profile.freeArmAmp * secondaryScale;
      freeArmDrop = 0.34 * Math.max(0, bodyRemain) * profile.freeArmAmp;
      ikWeight = clamp01(1 - ease("sineInOut", u));
      armRaise = clamp(1 - bodyBack, 0, 1);
      browOffset += 0.22 * Math.max(0, bodyRemain) * profile.browAmp;
    }
  }

  const styled = applyIntensity(
    {
      headYawOffset,
      headTiltOffset,
      torsoLeanOffset,
      hipShiftX,
      shoulderTilt,
      shoulderLift,
      freeArmSway,
      freeArmDrop,
      squashDelta,
      browOffset,
      mouthOffset,
    },
    intensity,
    profile,
    expr,
  );

  const { squashY, stretchX } = makeSquashStretch(styled.squashDelta);

  return sanitizeState({
    active: true,
    mode: "preview",
    phase,
    p,
    eyeLead,
    gazeBiasX,
    gazeBiasY,
    headYawOffset: styled.headYawOffset,
    headTiltOffset: styled.headTiltOffset,
    torsoLeanOffset: styled.torsoLeanOffset,
    hipShiftX: weightShiftAllowed ? styled.hipShiftX : 0,
    shoulderTilt: styled.shoulderTilt,
    shoulderLift: styled.shoulderLift,
    ikWeight,
    armRaise,
    freeArmSway: styled.freeArmSway,
    freeArmDrop: styled.freeArmDrop,
    squashY,
    stretchX,
    browLift: styled.browLift,
    mouthCorner: styled.mouthCorner,
    gripLocked,
    debugTag: makeDebugTag("point_at", styleName, phase, p, ikWeight),
  });
}

function planGripAction(ctx) {
  const {
    action,
    p,
    duration,
    localT,
    profile,
    styleName,
    expr,
    intensity,
    prevHeld,
    weightShiftAllowed,
    dir,
  } = ctx;

  // Grip invariant: pick_up / grab_hold / drink / put_down ALWAYS keep gripLocked === true
  // and NEVER auto-drop ikWeight at end of shot.
  const gripLocked = true;
  const secondaryScale = duration > 0 && duration < 0.7 ? 0.45 : 1.0;
  const breath = Math.sin(localT * 2.2) * 0.008 * profile.amplitude * intensity;

  let phase = action;
  let eyeLead = 1;
  let gazeBiasX = dir * 0.35 * profile.eyeLeadAmp;
  let gazeBiasY = 0;
  let headYawOffset = dir * 0.1 * profile.headAmp;
  let headTiltOffset = 0;
  let torsoLeanOffset = 0;
  let hipShiftX = weightShiftAllowed ? dir * 0.03 * profile.hipShiftAmp : 0;
  let shoulderTilt = 0;
  let shoulderLift = 0.02 * profile.shoulderAmp;
  let ikWeight = 1;
  let armRaise = 0.75;
  let freeArmSway = -dir * 0.08 * profile.freeArmAmp * secondaryScale;
  let freeArmDrop = 0.2 * profile.freeArmAmp;
  let squashDelta = breath * 0.4;
  let browOffset = expr.browLift * profile.browAmp;
  let mouthOffset = expr.mouthCorner;

  if (action === "pick_up") {
    if (duration <= 0) {
      phase = "instant";
      gazeBiasY = 0.22;
      ikWeight = 1;
      armRaise = 0.72;
    } else if (p < 0.2) {
      phase = "eye_lead";
      const u = ease("quadOut", spanProgress(p, 0, 0.2));
      eyeLead = u;
      gazeBiasY = 0.45 * u * profile.eyeLeadAmp;
      ikWeight = prevHeld ? 1 : 0;
      armRaise = prevHeld ? 0.7 : 0;
    } else if (p < 0.55) {
      phase = "reach";
      const u = ease("sineInOut", spanProgress(p, 0.2, 0.55));
      gazeBiasY = lerp(0.45, 0.62, u) * profile.eyeLeadAmp;
      torsoLeanOffset = dir * 0.1 * Math.sin(u * Math.PI) * profile.torsoAmp;
      hipShiftX = weightShiftAllowed ? dir * 0.04 * u * profile.hipShiftAmp : 0;
      shoulderLift = 0.045 * u * profile.shoulderAmp;
      squashDelta = -profile.squashAmp * 0.7 * Math.sin(u * Math.PI) * secondaryScale;
      ikWeight = prevHeld ? 1 : u;
      armRaise = lerp(prevHeld ? 0.7 : 0, 0.85, u);
    } else {
      phase = "hold";
      const u = ease("quadOut", spanProgress(p, 0.55, 1.0));
      gazeBiasY = lerp(0.62, 0.12, u) * profile.eyeLeadAmp;
      torsoLeanOffset = dir * lerp(0.05, 0.01, u) * profile.torsoAmp;
      shoulderLift = lerp(0.045, 0.02, u) * profile.shoulderAmp;
      ikWeight = 1;
      armRaise = lerp(0.85, 0.68, u);
    }
  } else if (action === "drink") {
    if (duration <= 0) {
      phase = "drink";
      headTiltOffset = -dir * 0.12 * profile.headAmp;
      ikWeight = 1;
      armRaise = 1.0;
    } else if (p < 0.25) {
      phase = "arm_raise";
      const u = ease("sineInOut", spanProgress(p, 0, 0.25));
      gazeBiasY = -0.18 * u * profile.eyeLeadAmp;
      headTiltOffset = -dir * 0.06 * u * profile.headAmp;
      shoulderLift = 0.06 * u * profile.shoulderAmp;
      ikWeight = 1;
      armRaise = lerp(0.68, 1.0, u);
    } else if (p < 0.78) {
      phase = "drink";
      const u = spanProgress(p, 0.25, 0.78);
      const sip = Math.sin(u * Math.PI);
      gazeBiasY = -0.22 * profile.eyeLeadAmp;
      headTiltOffset = -dir * (0.1 + 0.06 * sip) * profile.headAmp;
      torsoLeanOffset = -dir * 0.04 * sip * profile.torsoAmp;
      shoulderLift = (0.06 + 0.02 * sip) * profile.shoulderAmp;
      squashDelta = profile.squashAmp * 0.2 * sip * secondaryScale;
      ikWeight = 1;
      armRaise = 1.0 + 0.05 * sip;
    } else {
      phase = "hold_carryover";
      const u = ease("quadOut", spanProgress(p, 0.78, 1.0));
      gazeBiasY = lerp(-0.22, 0.0, u) * profile.eyeLeadAmp;
      headTiltOffset = -dir * lerp(0.1, 0.0, u) * profile.headAmp;
      shoulderLift = lerp(0.06, 0.02, u) * profile.shoulderAmp;
      ikWeight = 1;
      armRaise = lerp(1.0, 0.68, u);
    }
  } else if (action === "put_down") {
    if (duration <= 0) {
      phase = "lower";
      gazeBiasY = 0.5;
      ikWeight = 1;
      armRaise = 0.4;
    } else if (p < 0.25) {
      phase = "eye_lead";
      const u = ease("quadOut", spanProgress(p, 0, 0.25));
      eyeLead = u;
      gazeBiasY = 0.55 * u * profile.eyeLeadAmp;
      headTiltOffset = dir * 0.06 * u * profile.headAmp;
      ikWeight = 1;
      armRaise = 0.68;
    } else if (p < 0.75) {
      phase = "lower";
      const u = ease("sineInOut", spanProgress(p, 0.25, 0.75));
      gazeBiasY = 0.58 * profile.eyeLeadAmp;
      torsoLeanOffset = dir * 0.09 * Math.sin(u * Math.PI) * profile.torsoAmp;
      headTiltOffset = dir * 0.08 * u * profile.headAmp;
      squashDelta = -profile.squashAmp * 0.5 * Math.sin(u * Math.PI) * secondaryScale;
      ikWeight = 1;
      armRaise = lerp(0.68, 0.35, u);
    } else {
      phase = "hold_carryover";
      const u = ease("quadOut", spanProgress(p, 0.75, 1.0));
      gazeBiasY = lerp(0.58, 0.25, u) * profile.eyeLeadAmp;
      torsoLeanOffset = dir * lerp(0.02, 0.0, u) * profile.torsoAmp;
      // Never auto-drop ikWeight or release grip at end of shot.
      ikWeight = 1;
      armRaise = lerp(0.35, 0.38, u);
    }
  } else {
    // grab_hold / hold / carry / pour / use_prop
    phase = "hold";
    ikWeight = 1;
    armRaise = 0.72 + breath * 0.8;
    gazeBiasY = 0.05 * profile.eyeLeadAmp;
    torsoLeanOffset = dir * 0.02 * profile.torsoAmp;
  }

  const styled = applyIntensity(
    {
      headYawOffset,
      headTiltOffset,
      torsoLeanOffset,
      hipShiftX,
      shoulderTilt,
      shoulderLift,
      freeArmSway,
      freeArmDrop,
      squashDelta,
      browOffset,
      mouthOffset,
    },
    intensity,
    profile,
    expr,
  );
  const { squashY, stretchX } = makeSquashStretch(styled.squashDelta);

  return sanitizeState({
    active: true,
    mode: "preview",
    phase,
    p,
    eyeLead,
    gazeBiasX,
    gazeBiasY,
    headYawOffset: styled.headYawOffset,
    headTiltOffset: styled.headTiltOffset,
    torsoLeanOffset: styled.torsoLeanOffset,
    hipShiftX: weightShiftAllowed ? styled.hipShiftX : 0,
    shoulderTilt: styled.shoulderTilt,
    shoulderLift: styled.shoulderLift,
    ikWeight,
    armRaise,
    freeArmSway: styled.freeArmSway,
    freeArmDrop: styled.freeArmDrop,
    squashY,
    stretchX,
    browLift: styled.browLift,
    mouthCorner: styled.mouthCorner,
    gripLocked,
    debugTag: makeDebugTag(action, styleName, phase, p, ikWeight),
  });
}

function planReaction(ctx) {
  const {
    action,
    p,
    duration,
    localT,
    profile,
    styleName,
    expr,
    intensity,
    carryOut,
    weightShiftAllowed,
    dir,
    gripLocked,
  } = ctx;

  // Duration-adaptive windows: eye dart -> head turn -> brow/shoulder anticipation -> hold/settle
  let dartEnd = 0.16;
  let headEnd = 0.34;
  let anticEnd = 0.5;
  let holdEnd = clamp(0.8 + profile.holdBias, 0.72, 0.88);
  let secondaryScale = 1.0;

  if (duration > 0 && duration < 0.7) {
    dartEnd = 0.22;
    headEnd = 0.48;
    anticEnd = 0.48;
    holdEnd = 0.84;
    secondaryScale = 0.4;
  } else if (duration > 3.0) {
    const dartSec = Math.min(0.16 * duration, 0.22);
    const headSec = Math.min(0.18 * duration, 0.3);
    const anticSec = Math.min(0.16 * duration, 0.26);
    const settleSec = Math.min(0.2 * duration, 0.55);
    dartEnd = dartSec / duration;
    headEnd = dartEnd + headSec / duration;
    anticEnd = headEnd + anticSec / duration;
    holdEnd = 1.0 - settleSec / duration;
  }

  let phase = "hold";
  let eyeLead = 0;
  let gazeBiasX = 0;
  let gazeBiasY = 0;
  let headYawOffset = 0;
  let headTiltOffset = 0;
  let torsoLeanOffset = 0;
  let hipShiftX = 0;
  let shoulderTilt = 0;
  let shoulderLift = 0;
  let squashDelta = 0;
  let freeArmSway = 0;
  let browOffset = expr.browLift * profile.browAmp;
  let mouthOffset = expr.mouthCorner;

  const isFreeze = action === "freeze";
  const breath = isFreeze ? 0 : Math.sin(localT * 2.1) * 0.006 * profile.amplitude * intensity;

  if (duration <= 0) {
    phase = "instant";
    eyeLead = 1;
    gazeBiasX = dir * 0.82 * profile.eyeLeadAmp;
    headYawOffset = dir * 0.28 * profile.headAmp;
    shoulderLift = 0.06 * profile.shoulderAmp;
    browOffset += 0.28 * profile.browAmp;
  } else if (p < dartEnd) {
    phase = "dart";
    const u = ease("cubicOut", spanProgress(p, 0, dartEnd));
    eyeLead = u;
    gazeBiasX = dir * 0.88 * u * profile.eyeLeadAmp;
    gazeBiasY = -0.06 * u * profile.eyeLeadAmp;
    headYawOffset = dir * 0.02 * u * profile.headAmp;
    browOffset += 0.08 * u * profile.browAmp;
  } else if (p < headEnd) {
    phase = "eye_lead";
    const u = ease("sineInOut", spanProgress(p, dartEnd, headEnd));
    eyeLead = 1;
    gazeBiasX = dir * lerp(0.88, 0.78, u) * profile.eyeLeadAmp;
    gazeBiasY = -0.06 * profile.eyeLeadAmp;
    headYawOffset = dir * lerp(0.02, 0.28, u) * profile.headAmp;
    headTiltOffset = dir * 0.05 * u * profile.headAmp * secondaryScale;
    torsoLeanOffset = -dir * 0.04 * u * profile.torsoAmp * profile.anticipationScale;
    hipShiftX = weightShiftAllowed
      ? -dir * 0.05 * u * profile.hipShiftAmp * profile.anticipationScale
      : 0;
    browOffset += lerp(0.08, 0.18, u) * profile.browAmp;
    squashDelta = profile.squashAmp * 0.55 * Math.sin(u * Math.PI) * secondaryScale;
  } else if (p < anticEnd) {
    phase = "anticipate";
    const u = ease("sineInOut", spanProgress(p, headEnd, anticEnd));
    eyeLead = 1;
    gazeBiasX = dir * 0.78 * profile.eyeLeadAmp;
    gazeBiasY = -0.05 * profile.eyeLeadAmp;
    headYawOffset = dir * 0.28 * profile.headAmp;
    headTiltOffset = dir * lerp(0.05, 0.08, u) * profile.headAmp * secondaryScale;
    torsoLeanOffset = dir * lerp(-0.04, 0.04, u) * profile.torsoAmp;
    hipShiftX = weightShiftAllowed ? dir * lerp(-0.05, 0.032, u) * profile.hipShiftAmp : 0;
    shoulderLift = 0.085 * u * profile.shoulderAmp;
    shoulderTilt = -dir * 0.06 * u * profile.shoulderAmp;
    squashDelta = -profile.squashAmp * 0.55 * Math.sin(u * Math.PI) * secondaryScale;
    freeArmSway = -dir * 0.14 * u * profile.freeArmAmp * secondaryScale;
    browOffset += lerp(0.18, 0.24, u) * profile.browAmp;
  } else if (p < holdEnd) {
    phase = "hold";
    eyeLead = 1;
    gazeBiasX = dir * 0.76 * profile.eyeLeadAmp;
    gazeBiasY = -0.04 * profile.eyeLeadAmp;
    headYawOffset = dir * 0.28 * profile.headAmp;
    headTiltOffset = dir * 0.07 * profile.headAmp * secondaryScale;
    torsoLeanOffset = dir * (0.04 + breath) * profile.torsoAmp;
    hipShiftX = weightShiftAllowed ? dir * 0.032 * profile.hipShiftAmp : 0;
    shoulderLift = (0.065 + breath * 0.5) * profile.shoulderAmp;
    shoulderTilt = -dir * 0.045 * profile.shoulderAmp;
    freeArmSway = -dir * 0.1 * profile.freeArmAmp * secondaryScale;
    browOffset += 0.22 * profile.browAmp;
  } else if (carryOut) {
    phase = "hold_carryover";
    eyeLead = 1;
    gazeBiasX = dir * 0.72 * profile.eyeLeadAmp;
    headYawOffset = dir * 0.26 * profile.headAmp;
    headTiltOffset = dir * 0.06 * profile.headAmp * secondaryScale;
    torsoLeanOffset = dir * 0.035 * profile.torsoAmp;
    hipShiftX = weightShiftAllowed ? dir * 0.03 * profile.hipShiftAmp : 0;
    shoulderLift = 0.055 * profile.shoulderAmp;
    browOffset += 0.18 * profile.browAmp;
  } else {
    phase = "settle";
    const u = spanProgress(p, holdEnd, 1.0);
    const remain = clamp(1 - ease(profile.settleEase, u), -0.06, 1);
    eyeLead = clamp01(1 - ease("quadOut", u));
    gazeBiasX = dir * 0.76 * Math.max(0, remain) * profile.eyeLeadAmp;
    gazeBiasY = -0.04 * Math.max(0, remain) * profile.eyeLeadAmp;
    headYawOffset = dir * 0.28 * remain * profile.headAmp;
    headTiltOffset = dir * 0.07 * remain * profile.headAmp * secondaryScale;
    torsoLeanOffset = dir * 0.04 * remain * profile.torsoAmp;
    hipShiftX = weightShiftAllowed ? dir * 0.032 * remain * profile.hipShiftAmp : 0;
    shoulderLift = 0.065 * Math.max(0, remain) * profile.shoulderAmp;
    shoulderTilt = -dir * 0.045 * remain * profile.shoulderAmp;
    freeArmSway = -dir * 0.1 * remain * profile.freeArmAmp * secondaryScale;
    browOffset += 0.22 * Math.max(0, remain) * profile.browAmp;
  }

  const ikWeight = gripLocked ? 1 : 0;
  const styled = applyIntensity(
    {
      headYawOffset,
      headTiltOffset,
      torsoLeanOffset,
      hipShiftX,
      shoulderTilt,
      shoulderLift,
      freeArmSway,
      freeArmDrop: 0.12 * profile.freeArmAmp,
      squashDelta,
      browOffset,
      mouthOffset,
    },
    intensity,
    profile,
    expr,
  );
  const { squashY, stretchX } = makeSquashStretch(styled.squashDelta);

  return sanitizeState({
    active: true,
    mode: "preview",
    phase,
    p,
    eyeLead,
    gazeBiasX,
    gazeBiasY,
    headYawOffset: styled.headYawOffset,
    headTiltOffset: styled.headTiltOffset,
    torsoLeanOffset: styled.torsoLeanOffset,
    hipShiftX: weightShiftAllowed ? styled.hipShiftX : 0,
    shoulderTilt: styled.shoulderTilt,
    shoulderLift: styled.shoulderLift,
    ikWeight,
    armRaise: gripLocked ? 0.72 : 0,
    freeArmSway: styled.freeArmSway,
    freeArmDrop: styled.freeArmDrop,
    squashY,
    stretchX,
    browLift: styled.browLift,
    mouthCorner: styled.mouthCorner,
    gripLocked,
    debugTag: makeDebugTag(action, styleName, phase, p, ikWeight),
  });
}

function planAmbientAction(ctx) {
  const {
    action,
    p,
    localT,
    profile,
    styleName,
    expr,
    intensity,
    isSpeaker,
    isRunning,
    weightShiftAllowed,
    dir,
    gripLocked,
  } = ctx;

  const isWalk = WALK_ACTIONS.has(action) || isRunning;
  const isTalk = TALK_ACTIONS.has(action) || isSpeaker;

  let phase = isWalk ? "walk" : (isTalk ? "talk" : "idle");
  const swayWave = Math.sin(localT * (isWalk ? 6.0 : 1.7));
  const breath = Math.sin(localT * 2.3);

  const hipShiftX = weightShiftAllowed
    ? (0.025 + 0.015 * swayWave) * dir * profile.hipShiftAmp
    : 0;
  const torsoLeanOffset = isWalk
    ? dir * 0.045 * profile.torsoAmp
    : dir * 0.012 * breath * profile.torsoAmp;
  const headTiltOffset = isTalk
    ? dir * 0.04 * Math.sin(localT * 3.1) * profile.headAmp
    : dir * 0.018 * swayWave * profile.headAmp;
  const headYawOffset = isTalk ? dir * 0.06 * profile.headAmp : 0;
  const shoulderTilt = isWalk
    ? 0.03 * swayWave * profile.shoulderAmp
    : -0.02 * swayWave * profile.shoulderAmp;
  const shoulderLift = (0.012 * (0.5 + 0.5 * breath) + (isTalk ? 0.015 : 0)) * profile.shoulderAmp;
  const freeArmSway = (isWalk ? 0.28 * swayWave : 0.07 * swayWave) * profile.freeArmAmp;
  const squashDelta = isWalk
    ? -profile.squashAmp * 0.22 * Math.abs(swayWave)
    : profile.squashAmp * 0.14 * breath;
  const browOffset = expr.browLift * profile.browAmp + (isTalk ? 0.08 * (0.5 + 0.5 * Math.sin(localT * 4.2)) * profile.browAmp : 0);
  const mouthOffset = expr.mouthCorner;

  const ikWeight = gripLocked ? 1 : 0;
  const styled = applyIntensity(
    {
      headYawOffset,
      headTiltOffset,
      torsoLeanOffset,
      hipShiftX,
      shoulderTilt,
      shoulderLift,
      freeArmSway,
      freeArmDrop: isTalk ? 0.16 * profile.freeArmAmp : 0.08 * profile.freeArmAmp,
      squashDelta,
      browOffset,
      mouthOffset,
    },
    intensity,
    profile,
    expr,
  );
  const { squashY, stretchX } = makeSquashStretch(styled.squashDelta);

  return sanitizeState({
    active: true,
    mode: "preview",
    phase,
    p,
    eyeLead: isTalk ? 0.35 : 0,
    gazeBiasX: isTalk ? dir * 0.18 * profile.eyeLeadAmp : 0,
    gazeBiasY: 0,
    headYawOffset: styled.headYawOffset,
    headTiltOffset: styled.headTiltOffset,
    torsoLeanOffset: styled.torsoLeanOffset,
    hipShiftX: weightShiftAllowed ? styled.hipShiftX : 0,
    shoulderTilt: styled.shoulderTilt,
    shoulderLift: styled.shoulderLift,
    ikWeight,
    armRaise: gripLocked ? 0.72 : 0,
    freeArmSway: styled.freeArmSway,
    freeArmDrop: styled.freeArmDrop,
    squashY,
    stretchX,
    browLift: styled.browLift,
    mouthCorner: styled.mouthCorner,
    gripLocked,
    debugTag: `${makeDebugTag(action || "idle", styleName, phase, p, ikWeight)}:m${ACTION_MASK_HINT}:pr${ACTION_PRIORITY_HINT}`,
  });
}

function applyIntensity(offsets, intensity, profile, expr) {
  const k = clamp(finiteOr(intensity, 1), 0, 2);
  // Keep neutral mouthCorner strictly 0 when base expression is neutral and intensity is 0.
  const baseMouth = expr.mouthCorner * profile.mouthAmp;
  return {
    headYawOffset: offsets.headYawOffset * k,
    headTiltOffset: offsets.headTiltOffset * k,
    torsoLeanOffset: offsets.torsoLeanOffset * k,
    hipShiftX: offsets.hipShiftX * k,
    shoulderTilt: offsets.shoulderTilt * k,
    shoulderLift: offsets.shoulderLift * k,
    freeArmSway: offsets.freeArmSway * k,
    freeArmDrop: offsets.freeArmDrop * k,
    squashDelta: offsets.squashDelta * k,
    browLift: offsets.browOffset * k,
    mouthCorner: baseMouth === 0 ? 0 : offsets.mouthOffset * profile.mouthAmp * k,
  };
}

/**
 * Computes stateless, deterministic, NaN-free acting state for one frame.
 *
 * Calling with the same `input` in forward, backward, or random-seek order
 * always produces bit-identical output.
 *
 * @param {object} [input]
 * @returns {object}
 */
export function planActionActing(input = {}) {
  const safeInput = input && typeof input === "object" ? input : {};
  const explicitMode = safeInput.actingMode ?? safeInput.mode;
  if (explicitMode !== undefined && resolveActingMode(explicitMode) === "legacy") {
    return buildInactiveState("legacy");
  }

  const action = normalizeName(safeInput.action) || "idle";
  const prevAction = normalizeName(safeInput.prevAction);
  const nextAction = normalizeName(safeInput.nextAction);
  const styleName = resolveActingStyle(safeInput.actingStyle);
  const profile = ACTING_STYLE_PROFILES[styleName];
  const expr = resolveExpressionPreset(safeInput.emotion ?? safeInput.expression);
  const dir = toFacingDir(safeInput.facingDir);
  const intensity = clamp(finiteOr(safeInput.intensity, 1), 0, 2);
  const hasHold = Boolean(safeInput.hasHold);
  const isSitting = Boolean(safeInput.isSitting);
  const isRunning = Boolean(safeInput.isRunning) || action === "run" || action === "jog" || action === "sprint";
  const isSpeaker = Boolean(safeInput.isSpeaker);
  const weightShiftAllowed = !isSitting && !isRunning;

  const start = finiteOr(safeInput.start, 0);
  const end = finiteOr(safeInput.end, start);
  const t = finiteOr(safeInput.t, start);
  const duration = end > start ? end - start : 0;
  const p = duration > 0 ? clamp01((t - start) / duration) : (t >= start ? 1 : 0);
  const localT = duration > 0 ? p * duration : 0;

  const gripLocked = hasHold || GRIP_ACTIONS.has(action);
  const prevHeld = hasHold || GRIP_ACTIONS.has(prevAction);
  const carryIn = prevAction === action && action !== "";
  const carryOut = nextAction === action && action !== "";

  const ctx = {
    action,
    start,
    end,
    duration,
    p,
    localT,
    profile,
    styleName,
    expr,
    intensity,
    carryIn,
    carryOut,
    prevHeld,
    gripLocked,
    isSpeaker,
    isSitting,
    isRunning,
    weightShiftAllowed,
    dir,
    markers: safeInput.markers,
  };

  if (action === "point_at") {
    return planPointAt(ctx);
  }
  if (GRIP_ACTIONS.has(action)) {
    return planGripAction(ctx);
  }
  if (REACTION_ACTIONS.has(action)) {
    return planReaction(ctx);
  }
  return planAmbientAction(ctx);
}
