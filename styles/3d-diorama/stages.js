/**
 * Pre-tuned 9:16 Three.js stages & decoupled mood/lighting/effects atmosphere rig.
 *
 * Geometry (buildStageGeometry) is completely separated from mood, lighting, sky gradient,
 * and particle effects (createAtmosphereRig / updateAtmosphere) so the same stage can
 * switch moods or lighting between shots without rebuilding geometry.
 *
 * Framing keeps foreground subjects (z ~ 1.0..1.35, h ~ 1.6) centered in the upper-middle
 * 9:16 safe zone so feet sit comfortably above the y=1210 subtitle lane.
 */

import { EXTRA_STAGE_CONFIGS, buildExtraStageGeometry } from "./stages-extra.js";
import { THEMED_STAGE_CONFIGS, buildThemedStageGeometry } from "./stages-themed.js";
import { STORYPACK_STAGE_CONFIGS, buildStorypackStageGeometry } from "./stages-storypacks.js";
import {
  MACRO_STAGE_CONFIGS,
  MACRO_STAGE_NAMES,
  MACRO_CAMERA_NAMES,
  buildMacroStageGeometry,
  evaluateMacroCamera,
  interpolateCameraGlide,
} from "./stages-macro.js";
import { decorateStage3D } from "./stage-details.js";
import { handheldShake, evaluateCameraImpactPunch } from "../camera-effects.js";

export const MOOD_PRESETS = Object.freeze({
  dread: {
    bg: 0x0b0f1c,
    skyTop: "#060913",
    skyMid: "#141b30",
    skyHorizon: "#2a1e2e",
    fog: 0x0d1222,
    fogDensity: 0.042,
    ambient: 0x3b496b,
    ambientIntensity: 0.22,
    hemiSky: 0x4b5d8a,
    hemiGround: 0x111522,
    keyColor: 0xc8dcff,
    keyIntensity: 2.2,
    rimColor: 0xff5a5f,
    rimIntensity: 1.65,
    accentColor: 0x38bdf8,
    accentIntensity: 1.0,
    floorColor: 0x1b2130,
    wallColor: 0x151b29,
    exposure: 0.96,
    gradeTint: "rgba(18, 28, 56, 0.14)",
    vignetteStrength: 0.48,
    vignetteColor: "#060913",
  },
  hollow: {
    bg: 0x111827,
    skyTop: "#0a101d",
    skyMid: "#1d2a42",
    skyHorizon: "#384b66",
    fog: 0x162033,
    fogDensity: 0.032,
    ambient: 0x64748b,
    ambientIntensity: 0.28,
    hemiSky: 0x7dd3fc,
    hemiGround: 0x1e293b,
    keyColor: 0xe2e8f0,
    keyIntensity: 2.0,
    rimColor: 0x38bdf8,
    rimIntensity: 1.45,
    accentColor: 0x94a3b8,
    accentIntensity: 0.9,
    floorColor: 0x263142,
    wallColor: 0x1d2636,
    exposure: 0.98,
    gradeTint: "rgba(30, 48, 72, 0.12)",
    vignetteStrength: 0.36,
    vignetteColor: "#0a101d",
  },
  calm: {
    bg: 0x1b2b44,
    skyTop: "#13294b",
    skyMid: "#2c5380",
    skyHorizon: "#89b4d8",
    fog: 0x273f5e,
    fogDensity: 0.02,
    ambient: 0x6f8fb8,
    ambientIntensity: 0.3,
    hemiSky: 0xbae6fd,
    hemiGround: 0x243044,
    keyColor: 0xfff0d6,
    keyIntensity: 2.65,
    rimColor: 0x7dd3fc,
    rimIntensity: 1.6,
    accentColor: 0xfbbf24,
    accentIntensity: 2.2,
    floorColor: 0x33475e,
    wallColor: 0x25354a,
    exposure: 1.03,
    gradeTint: "rgba(255, 240, 218, 0.05)",
    vignetteStrength: 0.24,
    vignetteColor: "#0f172a",
  },
  playful: {
    bg: 0x2a2356,
    skyTop: "#2e1f6b",
    skyMid: "#5b42a8",
    skyHorizon: "#f9a8d4",
    fog: 0x3a2e72,
    fogDensity: 0.018,
    ambient: 0x8b7bd4,
    ambientIntensity: 0.34,
    hemiSky: 0xfde68a,
    hemiGround: 0x3b1775,
    keyColor: 0xfff6dd,
    keyIntensity: 2.75,
    rimColor: 0xf472b6,
    rimIntensity: 1.75,
    accentColor: 0x34d399,
    accentIntensity: 2.4,
    floorColor: 0x3d326b,
    wallColor: 0x2e2554,
    exposure: 1.05,
    gradeTint: "rgba(244, 114, 182, 0.07)",
    vignetteStrength: 0.22,
    vignetteColor: "#1e1b4b",
  },
  warm: {
    bg: 0x2c1e28,
    skyTop: "#24193b",
    skyMid: "#7c3f58",
    skyHorizon: "#f59e56",
    fog: 0x4a2d36,
    fogDensity: 0.02,
    ambient: 0xb87e5a,
    ambientIntensity: 0.28,
    hemiSky: 0xffcfa0,
    hemiGround: 0x2c1914,
    keyColor: 0xffd599,
    keyIntensity: 2.8,
    rimColor: 0xfb923c,
    rimIntensity: 1.85,
    accentColor: 0xfbbf24,
    accentIntensity: 2.8,
    floorColor: 0x4a352a,
    wallColor: 0x3a2820,
    exposure: 1.02,
    gradeTint: "rgba(245, 130, 48, 0.10)",
    vignetteStrength: 0.3,
    vignetteColor: "#24130c",
  },
  clinical: {
    bg: 0xcfe4fa,
    skyTop: "#60a5fa",
    skyMid: "#bfdbfe",
    skyHorizon: "#f0f9ff",
    fog: 0xdbeafe,
    fogDensity: 0.015,
    ambient: 0xa7bed6,
    ambientIntensity: 0.38,
    hemiSky: 0xf0f9ff,
    hemiGround: 0x51647d,
    keyColor: 0xf8fcff,
    keyIntensity: 2.55,
    rimColor: 0x38bdf8,
    rimIntensity: 1.35,
    accentColor: 0x0ea5e9,
    accentIntensity: 1.8,
    floorColor: 0xd1dce8,
    wallColor: 0xe2e8f0,
    exposure: 1.0,
    gradeTint: "rgba(186, 224, 255, 0.07)",
    vignetteStrength: 0.18,
    vignetteColor: "#1e293b",
  },
  tense: {
    bg: 0x161424,
    skyTop: "#0e0c1a",
    skyMid: "#221e38",
    skyHorizon: "#4a334d",
    fog: 0x1a172b,
    fogDensity: 0.03,
    ambient: 0x3a3b63,
    ambientIntensity: 0.26,
    hemiSky: 0x5c688c,
    hemiGround: 0x120f1e,
    keyColor: 0xe8eef8,
    keyIntensity: 2.55,
    rimColor: 0xf59e0b,
    rimIntensity: 1.9,
    accentColor: 0xf97316,
    accentIntensity: 2.4,
    floorColor: 0x221f33,
    wallColor: 0x181626,
    exposure: 0.96,
    gradeTint: "rgba(32, 22, 52, 0.13)",
    vignetteStrength: 0.44,
    vignetteColor: "#0b0914",
  },
  horror: {
    bg: 0x090b12,
    skyTop: "#040509",
    skyMid: "#111622",
    skyHorizon: "#2a1219",
    fog: 0x0c0e17,
    fogDensity: 0.046,
    ambient: 0x2f3c56,
    ambientIntensity: 0.24,
    hemiSky: 0x4b5c78,
    hemiGround: 0x0b0e18,
    keyColor: 0xdbe8f8,
    keyIntensity: 2.65,
    rimColor: 0xef4444,
    rimIntensity: 2.15,
    accentColor: 0x22c55e,
    accentIntensity: 2.0,
    floorColor: 0x1a202c,
    wallColor: 0x151a24,
    exposure: 0.96,
    gradeTint: "rgba(24, 12, 24, 0.16)",
    vignetteStrength: 0.5,
    vignetteColor: "#030408",
  },
  urgent: {
    bg: 0x21141c,
    skyTop: "#1a0d16",
    skyMid: "#3d1c2a",
    skyHorizon: "#991b1b",
    fog: 0x2b1720,
    fogDensity: 0.026,
    ambient: 0x6b4554,
    ambientIntensity: 0.26,
    hemiSky: 0xfba78b,
    hemiGround: 0x1f0f18,
    keyColor: 0xffe4cc,
    keyIntensity: 2.75,
    rimColor: 0xf97316,
    rimIntensity: 2.05,
    accentColor: 0xf59e0b,
    accentIntensity: 2.6,
    floorColor: 0x311e26,
    wallColor: 0x26171d,
    exposure: 0.98,
    gradeTint: "rgba(145, 36, 24, 0.11)",
    vignetteStrength: 0.4,
    vignetteColor: "#1a080c",
  },
});

export const STAGE_CONFIGS = Object.freeze({
  room: {
    fov: 38,
    basePos: [0, 1.55, 6.8],
    baseTarget: [0, 0.45, 0.2],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  corridor: {
    widePullback: 5.6,
    fov: 40,
    basePos: [0, 1.55, 6.9],
    baseTarget: [0, 0.52, -0.6],
    subjectOrigin: [0, 0.0, -0.2],
    grounded: true,
    outdoor: false,
  },
  pedestal: {
    fov: 35,
    basePos: [0, 1.85, 6.8],
    baseTarget: [0, 0.55, 0],
    subjectOrigin: [0, 0.6, 0],
    grounded: false,
    outdoor: false,
  },
  studio_stage: {
    fov: 36,
    basePos: [0, 1.55, 6.7],
    baseTarget: [0, 0.45, 0.2],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  street: {
    fov: 40,
    basePos: [0, 1.65, 7.6],
    baseTarget: [0, 0.48, -0.2],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: true,
  },
  living_room: {
    fov: 38,
    basePos: [0, 1.55, 6.8],
    baseTarget: [0, 0.45, 0.2],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  classroom: {
    fov: 39,
    basePos: [0, 1.55, 7.0],
    baseTarget: [0, 0.48, 0.1],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  cafe_shop: {
    fov: 39,
    basePos: [0, 1.55, 7.0],
    baseTarget: [0, 0.48, 0.1],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  hospital_room: {
    fov: 39,
    basePos: [0, 1.55, 7.1],
    baseTarget: [0, 0.48, 0.1],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  detective_office: {
    fov: 39,
    basePos: [0, 1.55, 7.0],
    baseTarget: [0, 0.48, 0.1],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  kitchen: {
    fov: 39,
    basePos: [0, 1.55, 7.0],
    baseTarget: [0, 0.48, 0.1],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: false,
  },
  rooftop: {
    widePullback: 5.6,
    fov: 40,
    basePos: [0, 1.68, 7.4],
    baseTarget: [0, 0.5, -0.2],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: true,
  },
  town_square: {
    widePullback: 5.6,
    fov: 40,
    basePos: [0, 1.72, 7.7],
    baseTarget: [0, 0.5, -0.2],
    subjectOrigin: [0, 0.0, 0],
    grounded: true,
    outdoor: true,
  },
  ...EXTRA_STAGE_CONFIGS,
  ...THEMED_STAGE_CONFIGS,
  ...STORYPACK_STAGE_CONFIGS,
  ...MACRO_STAGE_CONFIGS,
});

export {
  MACRO_STAGE_CONFIGS,
  MACRO_STAGE_NAMES,
  MACRO_CAMERA_NAMES,
  buildMacroStageGeometry,
  evaluateMacroCamera,
  interpolateCameraGlide,
};

export const LIGHTING_PRESETS = Object.freeze({
  "studio-key": {
    ambientMul: 0.95,
    hemiSky: 0xdbeafe,
    hemiGround: 0x2b3648,
    hemiIntensity: 0.42,
    keyColor: 0xfff3de,
    keyIntensity: 2.75,
    keyPos: [4.2, 6.2, 4.4],
    rimColor: 0x7dd3fc,
    rimIntensity: 1.65,
    accentColor: 0xfde68a,
    accentIntensity: 2.2,
  },
  moonlight: {
    skyOverride: { skyTop: "#071024", skyMid: "#142952", skyHorizon: "#2e4d80", fog: 0x132445 },
    ambientColor: 0x3b5682,
    ambientMul: 0.85,
    hemiSky: 0x6ba6e8,
    hemiGround: 0x0c1324,
    hemiIntensity: 0.4,
    keyColor: 0xbcdbff,
    keyIntensity: 2.4,
    keyPos: [-3.8, 6.2, 4.2],
    rimColor: 0x38bdf8,
    rimIntensity: 1.95,
    accentColor: 0x60a5fa,
    accentIntensity: 2.4,
  },
  flicker: {
    skyOverride: { skyTop: "#060811", skyMid: "#141824", skyHorizon: "#26222c", fog: 0x10131e },
    ambientColor: 0x242c3d,
    ambientMul: 0.65,
    hemiSky: 0x4b5c7a,
    hemiGround: 0x0a0d14,
    hemiIntensity: 0.32,
    keyColor: 0xdbeafe,
    keyIntensity: 2.25,
    keyPos: [1.4, 5.5, 3.0],
    rimColor: 0xef4444,
    rimIntensity: 1.85,
    accentColor: 0x93c5fd,
    accentIntensity: 2.2,
    animate: "flicker",
  },
  candle: {
    skyOverride: { skyTop: "#140d0c", skyMid: "#2d1a14", skyHorizon: "#5c2e1c", fog: 0x261510 },
    ambientColor: 0x5c3624,
    ambientMul: 0.8,
    hemiSky: 0xffc785,
    hemiGround: 0x221210,
    hemiIntensity: 0.42,
    keyColor: 0xffba6b,
    keyIntensity: 2.85,
    keyPos: [3.2, 4.4, 3.2],
    rimColor: 0x60a5fa,
    rimIntensity: 1.35,
    accentColor: 0xffa43b,
    accentIntensity: 4.2,
    accentPos: [0, 2.9, 1.4],
    animate: "candle",
  },
  "neon-rim": {
    skyOverride: { skyTop: "#09071a", skyMid: "#1e1142", skyHorizon: "#4b164c", fog: 0x1a0f33 },
    ambientColor: 0x302454,
    ambientMul: 0.8,
    hemiSky: 0x67e8f9,
    hemiGround: 0x150c28,
    hemiIntensity: 0.38,
    keyColor: 0x8be9fd,
    keyIntensity: 2.35,
    keyPos: [4.2, 5.0, 3.8],
    rimColor: 0xf43f5e,
    rimIntensity: 2.45,
    accentColor: 0xc084fc,
    accentIntensity: 3.0,
  },
  sunset: {
    skyOverride: { skyTop: "#1c1840", skyMid: "#7d3857", skyHorizon: "#f5934c", fog: 0x562c3e },
    ambientColor: 0x6e3d42,
    ambientMul: 0.85,
    hemiSky: 0xffb878,
    hemiGround: 0x281426,
    hemiIntensity: 0.44,
    keyColor: 0xffa454,
    keyIntensity: 3.1,
    keyPos: [-5.2, 3.1, 4.0],
    rimColor: 0xfde047,
    rimIntensity: 2.1,
    rimPos: [3.8, 3.6, -3.4],
    accentColor: 0xff8a3d,
    accentIntensity: 3.2,
  },
  overcast: {
    skyOverride: { skyTop: "#526278", skyMid: "#8294ab", skyHorizon: "#cbd5e1", fog: 0x8294ab },
    ambientColor: 0x9aaec4,
    ambientMul: 1.05,
    hemiSky: 0xe2e8f0,
    hemiGround: 0x475569,
    hemiIntensity: 0.52,
    keyColor: 0xf1f5f9,
    keyIntensity: 2.0,
    keyPos: [2.2, 7.6, 3.8],
    rimColor: 0xcbd5e1,
    rimIntensity: 1.05,
    accentColor: 0xe2e8f0,
    accentIntensity: 1.4,
  },
  "dim-backlit": {
    skyOverride: { skyTop: "#090d14", skyMid: "#131b26", skyHorizon: "#1e293b", fog: 0x111824 },
    fogDensity: 0.034,
    ambientColor: 0x1e293b,
    ambientMul: 0.45,
    hemiSky: 0x334155,
    hemiGround: 0x090d14,
    hemiIntensity: 0.25,
    keyColor: 0x94a3b8,
    keyIntensity: 0.32,
    keyPos: [2.2, 5.8, 5.0],
    rimColor: 0xfbbf24,
    rimIntensity: 3.2,
    rimPos: [0, 3.8, -4.5],
    accentColor: 0x7dd3fc,
    accentIntensity: 2.6,
    accentPos: [0, 2.4, -3.2],
  },
  storm: {
    skyOverride: { skyTop: "#070b14", skyMid: "#131c2e", skyHorizon: "#243044", fog: 0x162032 },
    fogDensity: 0.036,
    ambientColor: 0x2c3a52,
    ambientMul: 0.68,
    hemiSky: 0x475569,
    hemiGround: 0x0b1120,
    hemiIntensity: 0.34,
    keyColor: 0x94a3b8,
    keyIntensity: 1.55,
    keyPos: [-3.2, 6.8, 4.0],
    rimColor: 0x38bdf8,
    rimIntensity: 1.75,
    accentColor: 0x7dd3fc,
    accentIntensity: 1.6,
  },
  "campfire-moon": {
    skyOverride: { skyTop: "#060b1a", skyMid: "#101e3c", skyHorizon: "#233658", fog: 0x0f1a30 },
    fogDensity: 0.032,
    ambientColor: 0x243454,
    ambientMul: 0.72,
    hemiSky: 0x4b7ec4,
    hemiGround: 0x1a0f0a,
    hemiIntensity: 0.36,
    keyColor: 0xff9640,
    keyIntensity: 3.1,
    keyPos: [0.0, 1.35, 2.2],
    rimColor: 0x5ba8ff,
    rimIntensity: 2.65,
    rimPos: [-3.6, 5.8, -4.2],
    accentColor: 0xff7b29,
    accentIntensity: 4.4,
    accentPos: [0.0, 0.85, 1.1],
    animate: "campfire",
  },
  studio_soft: null,
  noir_rim: null,
  warm_desk: null,
  cold_corridor: null,
});

export function resolveLightingPreset(name, moodName = null, effects = []) {
  const fx = Array.isArray(effects) ? effects : [];
  const normMood = typeof moodName === "string" ? moodName.toLowerCase() : "";
  const norm = typeof name === "string" ? name.toLowerCase() : "";
  const hasLightning = fx.includes("lightning");
  const hasRain = fx.includes("rain");
  if (norm === "overcast" && (hasLightning || DARK_SKY_MOODS.has(normMood) || (normMood === "tense" && hasRain))) {
    return LIGHTING_PRESETS.storm;
  }
  if ((!norm || norm === "studio-key" || norm === "studio_soft") && hasLightning) {
    return LIGHTING_PRESETS.storm;
  }
  if (!norm) return null;
  if (norm === "studio_soft") return LIGHTING_PRESETS["studio-key"];
  if (norm === "noir_rim") return LIGHTING_PRESETS["neon-rim"];
  if (norm === "warm_desk") return LIGHTING_PRESETS.candle;
  if (norm === "warm-cool-rim" || norm === "campfire-moon") return LIGHTING_PRESETS["campfire-moon"];
  if (norm === "cold_corridor" || norm === "night" || norm === "dark" || norm === "midnight") {
    return LIGHTING_PRESETS.moonlight;
  }
  if (norm === "storm" || norm === "thunder" || norm === "thunderstorm" || norm === "rainstorm") {
    return LIGHTING_PRESETS.storm;
  }
  if (norm === "horror" || norm === "dread" || norm === "hollow") {
    return { ...LIGHTING_PRESETS.flicker, animate: null };
  }
  return LIGHTING_PRESETS[name] || LIGHTING_PRESETS[norm] || null;
}

export function resolveMoodPreset(moodName) {
  return MOOD_PRESETS[moodName] || MOOD_PRESETS.calm;
}

/**
 * Compute mood-specific post-grading parameters (exposure, tint, vignette, HDR bloom).
 */
export function getMoodPostGrade(moodName, lightingName = null, effects = []) {
  const mood = resolveMoodPreset(moodName);
  const fx = Array.isArray(effects) ? effects : [];

  let exposure = Number(mood.exposure ?? 1.05);
  let gradeTint = mood.gradeTint || "rgba(0, 0, 0, 0)";
  let vignetteStrength = Number(mood.vignetteStrength ?? 0.2);
  const vignetteColor = mood.vignetteColor || "#0b0f1c";

  let atmosphereWash = null;
  const isNightMood = moodName === "horror" || moodName === "dread" || moodName === "hollow";
  const isDramaticMood = moodName === "warm" || moodName === "urgent" || moodName === "tense";
  const isStormGrade =
    lightingName === "storm" ||
    lightingName === "thunderstorm" ||
    (lightingName === "overcast" && (fx.includes("lightning") || isNightMood || (moodName === "tense" && fx.includes("rain")))) ||
    ((!lightingName || lightingName === "studio-key" || lightingName === "studio_soft") && fx.includes("lightning"));

  if (lightingName === "campfire-moon" || lightingName === "warm-cool-rim") {
    exposure -= 0.02;
    vignetteStrength += 0.09;
    atmosphereWash = "linear-gradient(180deg, rgba(58, 122, 218, 0.16) 0%, rgba(18, 28, 52, 0.05) 52%, rgba(255, 132, 48, 0.16) 100%)";
  } else if (lightingName === "candle" || lightingName === "warm_desk") {
    exposure -= 0.01;
    vignetteStrength += 0.08;
    atmosphereWash = "linear-gradient(180deg, rgba(255, 178, 84, 0.14) 0%, rgba(255, 148, 56, 0.04) 46%, rgba(28, 12, 8, 0.22) 100%)";
  } else if (lightingName === "sunset") {
    exposure -= 0.02;
    vignetteStrength += 0.08;
    atmosphereWash = "linear-gradient(180deg, rgba(255, 134, 62, 0.16) 0%, rgba(188, 64, 96, 0.07) 48%, rgba(24, 10, 26, 0.24) 100%)";
  } else if (isStormGrade) {
    exposure -= 0.04;
    vignetteStrength += 0.08;
    atmosphereWash = "linear-gradient(180deg, rgba(24, 38, 64, 0.20) 0%, rgba(12, 20, 38, 0.08) 54%, rgba(5, 8, 18, 0.28) 100%)";
  } else if (lightingName === "moonlight" || lightingName === "cold_corridor" || lightingName === "night") {
    exposure -= 0.03;
    vignetteStrength += 0.06;
    atmosphereWash = "linear-gradient(180deg, rgba(56, 128, 224, 0.14) 0%, rgba(16, 36, 74, 0.06) 55%, rgba(6, 10, 22, 0.24) 100%)";
  } else if (lightingName === "flicker" || lightingName === "horror" || lightingName === "dread") {
    vignetteStrength += 0.06;
    atmosphereWash = "linear-gradient(180deg, rgba(24, 34, 58, 0.14) 0%, rgba(0, 0, 0, 0) 50%, rgba(6, 8, 16, 0.26) 100%)";
  } else if (lightingName === "neon-rim" || lightingName === "noir_rim") {
    vignetteStrength += 0.08;
    atmosphereWash = "linear-gradient(180deg, rgba(46, 20, 88, 0.14) 0%, rgba(14, 18, 42, 0.06) 52%, rgba(8, 6, 18, 0.24) 100%)";
  } else if (lightingName === "dim-backlit") {
    exposure -= 0.05;
    vignetteStrength += 0.1;
    atmosphereWash = "linear-gradient(180deg, rgba(12, 18, 30, 0.18) 0%, rgba(0, 0, 0, 0) 50%, rgba(4, 6, 12, 0.3) 100%)";
  } else {
    atmosphereWash = "linear-gradient(180deg, rgba(255, 244, 228, 0.06) 0%, rgba(0, 0, 0, 0) 52%, rgba(12, 16, 28, 0.16) 100%)";
  }

  if (fx.includes("vignette-pulse") || fx.includes("vignette")) {
    vignetteStrength += 0.14;
  }

  exposure = Math.max(0.9, Math.min(1.16, +exposure.toFixed(3)));
  vignetteStrength = Math.max(0.08, Math.min(0.68, +vignetteStrength.toFixed(3)));

  // Selective HDR bloom calibration (safely above toonShade linear diffuse peak ~1.45)
  let bloomStrength = 0.16;
  let bloomThreshold = 1.58;
  const bloomRadius = 0.85;
  const isNightLighting =
    isStormGrade ||
    lightingName === "moonlight" ||
    lightingName === "cold_corridor" ||
    lightingName === "night" ||
    lightingName === "neon-rim" ||
    lightingName === "noir_rim" ||
    lightingName === "flicker" ||
    lightingName === "horror" ||
    lightingName === "dread" ||
    lightingName === "dim-backlit";
  const isDramaticLighting =
    lightingName === "sunset" ||
    lightingName === "candle" ||
    lightingName === "warm_desk";

  const isCampfireMoon = lightingName === "campfire-moon" || lightingName === "warm-cool-rim";
  if (isCampfireMoon) {
    bloomStrength = 0.34;
    bloomThreshold = 1.46;
  } else if (isNightLighting || (!isDramaticLighting && isNightMood)) {
    bloomStrength = 0.36;
    bloomThreshold = 1.45;
  } else if (isDramaticLighting || isDramaticMood) {
    bloomStrength = 0.26;
    bloomThreshold = 1.5;
  }

  return {
    exposure,
    gradeTint,
    vignetteStrength,
    vignetteColor,
    atmosphereWash,
    bloomStrength,
    bloomThreshold,
    bloomRadius,
  };
}

export const NOINK_LAYER = 1;
export const CUTOUT_INK_LAYER = 2;

const DEG2RAD = Math.PI / 180;
const DARK_SKY_MOODS = new Set(["dread", "horror", "hollow"]);

const SKY_4STOP_PRESETS = Object.freeze({
  day: Object.freeze({
    stops: ["#d8ecf7", "#8ccbf8", "#4aa3f2", "#2a7fe6"],
    elevDeg: [3, 12, 30],
    theme: "day",
    stars: 0,
    showClouds: true,
    showSunGlow: false,
  }),
  sunset: Object.freeze({
    stops: ["#ffd08a", "#ffad7e", "#e9849a", "#8c78c4"],
    elevDeg: [4, 14, 32],
    theme: "sunset",
    stars: 0,
    showClouds: true,
    showSunGlow: true,
  }),
  overcast: Object.freeze({
    stops: ["#cbd5e1", "#aab9ce", "#8294ab", "#526278"],
    elevDeg: [4, 14, 32],
    theme: "overcast",
    stars: 0,
    showClouds: true,
    showSunGlow: false,
  }),
  moonlight: Object.freeze({
    stops: ["#2e4d80", "#223c6b", "#142952", "#071024"],
    elevDeg: [4, 14, 32],
    theme: "night",
    cloudTheme: "night",
    stars: 1.0,
    showClouds: true,
    showSunGlow: false,
    showMoon: true,
  }),
  "neon-rim": Object.freeze({
    stops: ["#4b164c", "#381448", "#1e1142", "#09071a"],
    elevDeg: [4, 14, 32],
    theme: "night",
    stars: 0.9,
    showClouds: false,
    showSunGlow: false,
  }),
  flicker: Object.freeze({
    stops: ["#26222c", "#1e1d28", "#141824", "#060811"],
    elevDeg: [4, 14, 32],
    theme: "night",
    stars: 0.7,
    showClouds: false,
    showSunGlow: false,
  }),
  candle: Object.freeze({
    stops: ["#5c2e1c", "#472518", "#2d1a14", "#140d0c"],
    elevDeg: [4, 14, 32],
    theme: "night",
    stars: 0.25,
    showClouds: false,
    showSunGlow: false,
  }),
  "dim-backlit": Object.freeze({
    stops: ["#1e293b", "#192231", "#131b26", "#090d14"],
    elevDeg: [4, 14, 32],
    theme: "night",
    cloudTheme: "night",
    stars: 0.7,
    showClouds: true,
    showSunGlow: false,
    showMoon: true,
  }),
  "campfire-moon": Object.freeze({
    stops: ["#233658", "#182948", "#101e3c", "#060b1a"],
    elevDeg: [4, 14, 32],
    theme: "night",
    cloudTheme: "night",
    stars: 0.9,
    showClouds: true,
    showSunGlow: false,
    showMoon: true,
  }),
  dread: Object.freeze({
    stops: ["#2a1e2e", "#201d2f", "#141b30", "#060913"],
    elevDeg: [4, 14, 32],
    theme: "night",
    cloudTheme: "dread",
    stars: 1.0,
    showClouds: true,
    showSunGlow: false,
    showMoon: true,
  }),
  horror: Object.freeze({
    stops: ["#2a1219", "#1f141d", "#111622", "#040509"],
    elevDeg: [4, 14, 32],
    theme: "night",
    cloudTheme: "horror",
    stars: 1.0,
    showClouds: true,
    showSunGlow: false,
    showMoon: true,
  }),
  hollow: Object.freeze({
    stops: ["#384b66", "#2c3c56", "#1d2a42", "#0a101d"],
    elevDeg: [4, 14, 32],
    theme: "night",
    stars: 1.0,
    showClouds: false,
    showSunGlow: false,
  }),
  tense: Object.freeze({
    stops: ["#4a334d", "#382943", "#221e38", "#0e0c1a"],
    elevDeg: [4, 14, 32],
    theme: "night",
    stars: 0.4,
    showClouds: false,
    showSunGlow: false,
  }),
  urgent: Object.freeze({
    stops: ["#991b1b", "#6e1a22", "#3d1c2a", "#1a0d16"],
    elevDeg: [4, 14, 32],
    theme: "night",
    stars: 0,
    showClouds: false,
    showSunGlow: false,
  }),
  storm: Object.freeze({
    stops: ["#243044", "#1b2436", "#111827", "#070b14"],
    elevDeg: [4, 14, 32],
    theme: "night",
    cloudTheme: "storm",
    stars: 0,
    showClouds: true,
    showSunGlow: false,
  }),
});

/**
 * Deterministic double-pulse lightning flash timing shared by 3D atmosphere and 2din3dland overlay.
 */
export function evaluateLightningFlash(t = 0, seed = 1) {
  const time = Number(t) || 0;
  const s = Number(seed) || 1;
  const period = 2.2;
  const raw = time * 1.15 + s * 0.37;
  const cycle = ((raw % period) + period) % period;
  const primary = cycle > 0.7 && cycle < 0.84;
  const secondary = cycle > 0.92 && cycle < 1.04;
  return {
    active: primary || secondary,
    primary,
    secondary,
    intensity: primary ? 1.0 : secondary ? 0.65 : 0,
    strikeIndex: Math.floor(raw / period),
  };
}

/**
 * Resolve 4-stop elevation sky palette and cloud/sun-glow flags from `{ moodName, lightingName, effects }`.
 */
export function resolveSkyStops(moodName = "calm", lightingName = null, effects = []) {
  const fx = Array.isArray(effects) ? effects : [];
  const hasLightning = fx.includes("lightning");
  const hasRain = fx.includes("rain");
  const normMood = typeof moodName === "string" ? moodName.toLowerCase() : "calm";
  let canonicalLighting = typeof lightingName === "string" ? lightingName.toLowerCase() : null;
  if (canonicalLighting === "studio_soft") canonicalLighting = "studio-key";
  else if (canonicalLighting === "noir_rim") canonicalLighting = "neon-rim";
  else if (canonicalLighting === "warm_desk") canonicalLighting = "candle";
  else if (canonicalLighting === "warm-cool-rim") canonicalLighting = "campfire-moon";
  else if (canonicalLighting === "cold_corridor") canonicalLighting = "moonlight";
  else if (canonicalLighting === "night" || canonicalLighting === "dark" || canonicalLighting === "midnight") {
    canonicalLighting = "moonlight";
  } else if (
    canonicalLighting === "storm" ||
    canonicalLighting === "thunder" ||
    canonicalLighting === "thunderstorm" ||
    canonicalLighting === "rainstorm"
  ) {
    canonicalLighting = "storm";
  }

  let key = "day";
  if (
    canonicalLighting === "overcast" &&
    (hasLightning || DARK_SKY_MOODS.has(normMood) || (normMood === "tense" && hasRain))
  ) {
    key = "storm";
  } else if ((!canonicalLighting || canonicalLighting === "studio-key") && hasLightning) {
    key = DARK_SKY_MOODS.has(normMood) ? normMood : "storm";
  } else if (canonicalLighting && canonicalLighting !== "studio-key") {
    if (SKY_4STOP_PRESETS[canonicalLighting]) {
      key = canonicalLighting;
    } else if (DARK_SKY_MOODS.has(normMood)) {
      key = normMood;
    } else {
      key = "day";
    }
  } else if (DARK_SKY_MOODS.has(normMood)) {
    key = normMood;
  } else if (!canonicalLighting && SKY_4STOP_PRESETS[normMood]) {
    key = normMood;
  } else if (!canonicalLighting && normMood === "warm") {
    key = "sunset";
  } else if (canonicalLighting === "studio-key" && normMood === "tense") {
    key = "tense";
  }

  const preset = SKY_4STOP_PRESETS[key] || SKY_4STOP_PRESETS.day;
  return {
    key,
    stops: preset.stops,
    elevDeg: preset.elevDeg,
    horizonHex: preset.stops[0],
    theme: preset.theme,
    cloudTheme: preset.cloudTheme || null,
    stars: preset.stars,
    showClouds: preset.showClouds,
    showSunGlow: preset.showSunGlow,
    showMoon: Boolean(preset.showMoon),
  };
}

const SKY_DOME_VERT = /* glsl */ `
varying vec3 vP;
void main() {
  vP = position;
  vec4 clipPos = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  if ( clipPos.w > 0.0 && clipPos.z > clipPos.w * 0.9995 ) {
    clipPos.z = clipPos.w * 0.9995;
  }
  gl_Position = clipPos;
}
`;

const SKY_DOME_FRAG = /* glsl */ `
precision highp float;
varying vec3 vP;
uniform vec3 uStop0;
uniform vec3 uStop1;
uniform vec3 uStop2;
uniform vec3 uStop3;
uniform vec3 uElev;
uniform float uStars;
uniform float uMoon;

float skyHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 );
}

vec2 skyHash2( vec2 p ) {
  return vec2( skyHash( p ), skyHash( p + vec2( 37.2, 91.7 ) ) );
}

void main() {
  vec3 dir = normalize( vP );
  float elev = asin( clamp( dir.y, -1.0, 1.0 ) );
  vec3 col = uStop0;
  col = mix( col, uStop1, smoothstep( 0.0, uElev.x, elev ) );
  col = mix( col, uStop2, smoothstep( uElev.x, uElev.y, elev ) );
  col = mix( col, uStop3, smoothstep( uElev.y, uElev.z, elev ) );

  // Subtle moonlight atmospheric wash in upper-right sky band (visible in 9:16 vertical shots)
  if ( uMoon > 0.01 && elev > -0.04 ) {
    vec3 moonDir = normalize( vec3( 0.14, 0.215, -0.966 ) );
    float md = max( dot( dir, moonDir ), 0.0 );
    float wideGlow = pow( md, 5.0 ) * 0.20;
    float midGlow = pow( md, 22.0 ) * 0.26;
    float horizonMist = smoothstep( 0.28, 0.0, abs( elev ) ) * 0.08 * ( 0.45 + 0.55 * md );
    col += vec3( 0.42, 0.58, 0.88 ) * wideGlow * uMoon;
    col += vec3( 0.72, 0.84, 1.0 ) * midGlow * uMoon;
    col += vec3( 0.36, 0.52, 0.78 ) * horizonMist * uMoon;
  }

  // Refined multi-scale starfield: tiny varied pinpoints + rare delicate 4-point twinkle stars
  if ( uStars > 0.01 && elev > 0.08 ) {
    float az = atan( dir.x, dir.z );
    float elevFade = smoothstep( 0.08, 0.30, elev );

    // Layer 1: fine dust pinpoints
    vec2 g1 = vec2( az * 92.0, elev * 138.0 );
    vec2 c1 = floor( g1 );
    vec2 j1 = ( skyHash2( c1 ) - 0.5 ) * 0.62;
    vec2 f1 = fract( g1 ) - 0.5 - j1;
    float r1 = skyHash( c1 + vec2( 11.4, 7.3 ) );
    if ( r1 > 0.915 ) {
      float size1 = mix( 0.035, 0.085, ( r1 - 0.915 ) / 0.085 );
      float core1 = smoothstep( size1, size1 * 0.15, length( f1 ) );
      float mag1 = mix( 0.16, 0.52, skyHash( c1 + vec2( 3.1, 19.7 ) ) );
      float tint1 = skyHash( c1 + vec2( 23.9, 5.2 ) );
      vec3 scol1 = mix( vec3( 0.72, 0.84, 1.0 ), vec3( 1.0, 0.95, 0.86 ), tint1 );
      col += scol1 * core1 * mag1 * elevFade * uStars;
    }

    // Layer 2: sparse brighter stars with occasional tiny 4-point twinkle diamond
    vec2 g2 = vec2( az * 38.0 + 7.1, elev * 58.0 + 3.4 );
    vec2 c2 = floor( g2 );
    vec2 j2 = ( skyHash2( c2 + vec2( 5.5, 13.2 ) ) - 0.5 ) * 0.52;
    vec2 f2 = fract( g2 ) - 0.5 - j2;
    float r2 = skyHash( c2 + vec2( 41.7, 17.9 ) );
    if ( r2 > 0.968 ) {
      float d2 = length( f2 );
      float pinpoint = smoothstep( 0.072, 0.012, d2 );
      float halo2 = smoothstep( 0.19, 0.02, d2 ) * 0.22;
      float spark = 0.0;
      if ( r2 > 0.990 ) {
        float ax = abs( f2.x );
        float ay = abs( f2.y );
        spark = ( smoothstep( 0.18, 0.0, ax ) * smoothstep( 0.024, 0.0, ay )
                + smoothstep( 0.18, 0.0, ay ) * smoothstep( 0.024, 0.0, ax ) ) * 0.55;
      }
      float tint2 = skyHash( c2 + vec2( 29.3, 8.8 ) );
      vec3 scol2 = mix( vec3( 0.78, 0.89, 1.0 ), vec3( 1.0, 0.96, 0.88 ), tint2 );
      col += scol2 * ( pinpoint * 0.88 + halo2 + spark ) * elevFade * uStars;
    }
  }

  gl_FragColor = vec4( col, 1.0 );
  #include <colorspace_fragment>
}
`;

const cloudTexCache = new Map();
const CLOUD_PALETTES = Object.freeze({
  day: { mid: "#edf5fc", shade: "#b3d2ef", hi: "#ffffff" },
  sunset: { mid: "#f7b2a6", shade: "#9575b4", hi: "#ffe4bc" },
  overcast: { mid: "#d2dce7", shade: "#9eb1c5", hi: "#eef3f8" },
  storm: { mid: "#334155", shade: "#1e293b", hi: "#475569" },
  night: { mid: "rgba(56, 86, 134, 0.38)", shade: "rgba(18, 30, 56, 0.44)", hi: "rgba(176, 204, 245, 0.34)", wispy: true },
  dread: { mid: "rgba(58, 52, 86, 0.38)", shade: "rgba(20, 22, 42, 0.46)", hi: "rgba(154, 168, 214, 0.30)", wispy: true },
  horror: { mid: "rgba(68, 38, 48, 0.38)", shade: "rgba(22, 16, 24, 0.46)", hi: "rgba(166, 132, 150, 0.28)", wispy: true },
});
const CLOUD_LOBES = Object.freeze([
  [
    [52, 86, 32, 22],
    [94, 72, 42, 30],
    [142, 66, 46, 34],
    [186, 80, 38, 24],
    [214, 90, 24, 16],
  ],
  [
    [40, 88, 28, 18],
    [82, 78, 38, 24],
    [128, 72, 44, 26],
    [176, 78, 38, 22],
    [216, 88, 28, 16],
  ],
  [
    [58, 88, 32, 20],
    [98, 70, 40, 32],
    [140, 58, 44, 38],
    [182, 74, 36, 26],
    [212, 88, 24, 16],
  ],
]);

function getCloudTextures(THREE, theme = "day") {
  const key = CLOUD_PALETTES[theme] ? theme : "day";
  if (cloudTexCache.has(key)) return cloudTexCache.get(key);
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;

  const pal = CLOUD_PALETTES[key];
  const textures = CLOUD_LOBES.map((lobes) => {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    if (!ctx) return null;

    const drawSoftEllipse = (cx, cy, rx, ry, color) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      const grad = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
      grad.addColorStop(0.0, color);
      grad.addColorStop(0.55, color);
      grad.addColorStop(1.0, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    if (pal.wispy) {
      // Soft translucent layered wispy cloud bands for moody night skies
      for (const [cx, cy, rx, ry] of lobes) {
        drawSoftEllipse(cx, cy + 8, rx * 1.38, ry * 0.72, pal.shade);
        drawSoftEllipse(cx - 2, cy + 2, rx * 1.24, ry * 0.62, pal.mid);
        drawSoftEllipse(cx - 4, cy - 5, rx * 0.96, ry * 0.44, pal.hi);
      }
      drawSoftEllipse(128, 86, 118, 22, pal.shade);
      drawSoftEllipse(122, 74, 102, 14, pal.mid);
    } else {
      const drawLobes = (ox, oy, sx, sy, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (const [cx, cy, rx, ry] of lobes) {
          ctx.moveTo(cx + ox + rx * sx, cy + oy);
          ctx.ellipse(cx + ox, cy + oy, rx * sx, ry * sy, 0, 0, Math.PI * 2);
        }
        ctx.ellipse(128 + ox, 94 + oy, 92 * sx, 16 * sy, 0, 0, Math.PI * 2);
        ctx.fill();
      };

      // 1. Midtone cumulus silhouette
      drawLobes(0, 0, 1.0, 1.0, pal.mid);

      // 2. Crisp 3-tone shading clipped inside the cloud silhouette
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      // Cool shadow band along the underside
      ctx.fillStyle = pal.shade;
      ctx.beginPath();
      ctx.ellipse(128, 108, 124, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sunlit top-left crest highlight
      drawLobes(-6, -9, 0.88, 0.82, pal.hi);
      // Re-punch midtone core to separate crisp highlight band from underside shadow
      drawLobes(2, 4, 0.9, 0.78, pal.mid);
      ctx.fillStyle = pal.shade;
      ctx.beginPath();
      ctx.ellipse(132, 110, 122, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soft bottom feather so cloud bases sit cleanly above horizon haze
      ctx.globalCompositeOperation = "destination-out";
      const fade = ctx.createLinearGradient(0, 96, 0, 124);
      fade.addColorStop(0.0, "rgba(0,0,0,0)");
      fade.addColorStop(1.0, "rgba(0,0,0,0.85)");
      ctx.fillStyle = fade;
      ctx.fillRect(0, 96, 256, 32);
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });

  cloudTexCache.set(key, textures);
  return textures;
}

const sunGlowTexCache = new WeakMap();

function getSunGlowTexture(THREE) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  if (sunGlowTexCache.has(THREE)) return sunGlowTexCache.get(THREE);

  const size = 256;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, "rgba(255, 252, 232, 0.98)");
  grad.addColorStop(0.14, "rgba(255, 218, 138, 0.86)");
  grad.addColorStop(0.38, "rgba(255, 146, 78, 0.42)");
  grad.addColorStop(0.7, "rgba(236, 108, 118, 0.14)");
  grad.addColorStop(1.0, "rgba(236, 108, 118, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sunGlowTexCache.set(THREE, tex);
  return tex;
}

const moonGlowTexCache = new WeakMap();

function getMoonGlowTexture(THREE) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  if (moonGlowTexCache.has(THREE)) return moonGlowTexCache.get(THREE);

  const size = 512;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;

  const half = size * 0.5;
  // Multi-stop soft atmospheric radial halo
  const halo = ctx.createRadialGradient(half, half, 0, half, half, half);
  halo.addColorStop(0.0, "rgba(244, 248, 255, 0.95)");
  halo.addColorStop(0.09, "rgba(222, 236, 255, 0.62)");
  halo.addColorStop(0.20, "rgba(154, 188, 238, 0.30)");
  halo.addColorStop(0.42, "rgba(92, 134, 202, 0.12)");
  halo.addColorStop(0.72, "rgba(52, 86, 148, 0.04)");
  halo.addColorStop(1.0, "rgba(32, 56, 108, 0.0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Softly feathered pale-silver glowing moon disc
  const moonR = size * 0.088;
  ctx.save();
  ctx.beginPath();
  ctx.arc(half, half, moonR, 0, Math.PI * 2);
  ctx.clip();

  const disc = ctx.createRadialGradient(
    half - moonR * 0.25,
    half - moonR * 0.25,
    moonR * 0.08,
    half,
    half,
    moonR
  );
  disc.addColorStop(0.0, "rgba(255, 255, 252, 0.98)");
  disc.addColorStop(0.68, "rgba(232, 240, 252, 0.96)");
  disc.addColorStop(1.0, "rgba(186, 206, 236, 0.88)");
  ctx.fillStyle = disc;
  ctx.fillRect(half - moonR, half - moonR, moonR * 2, moonR * 2);

  // Subtle painterly lunar maria patches
  ctx.fillStyle = "rgba(154, 174, 206, 0.22)";
  ctx.beginPath();
  ctx.ellipse(half - moonR * 0.22, half - moonR * 0.14, moonR * 0.30, moonR * 0.22, -0.35, 0, Math.PI * 2);
  ctx.ellipse(half + moonR * 0.26, half + moonR * 0.18, moonR * 0.24, moonR * 0.18, 0.25, 0, Math.PI * 2);
  ctx.ellipse(half + moonR * 0.12, half - moonR * 0.32, moonR * 0.18, moonR * 0.14, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Gentle limb bloom so the moon disc melts smoothly into its corona
  const limb = ctx.createRadialGradient(half, half, moonR * 0.82, half, half, moonR * 1.24);
  limb.addColorStop(0.0, "rgba(238, 246, 255, 0.34)");
  limb.addColorStop(1.0, "rgba(238, 246, 255, 0.0)");
  ctx.fillStyle = limb;
  ctx.beginPath();
  ctx.arc(half, half, moonR * 1.24, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  moonGlowTexCache.set(THREE, tex);
  return tex;
}

const particleTexCache = new WeakMap();

function getSoftParticleTexture(THREE) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  if (particleTexCache.has(THREE)) return particleTexCache.get(THREE);

  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.35, "rgba(255, 255, 255, 0.85)");
  grad.addColorStop(0.7, "rgba(255, 255, 255, 0.3)");
  grad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  particleTexCache.set(THREE, tex);
  return tex;
}

/**
 * Build pure geometry for a stage (no lights, no scene background/fog mutation).
 * Multiple stages can coexist in the scene and toggle visibility per shot.
 */
export function buildStageGeometry(THREE, stageName = "pedestal", moodOrOpts = "calm", extraOpts = {}) {
  const opts =
    moodOrOpts && typeof moodOrOpts === "object"
      ? moodOrOpts
      : extraOpts && typeof extraOpts === "object"
        ? extraOpts
        : {};
  const moodName =
    typeof moodOrOpts === "string"
      ? moodOrOpts
      : typeof opts.mood === "string"
        ? opts.mood
        : "calm";
  const name = STAGE_CONFIGS[stageName] ? stageName : "pedestal";
  const cfg = STAGE_CONFIGS[name];
  const mood = resolveMoodPreset(moodName);

  const stageGroup = new THREE.Group();
  stageGroup.name = `stage-${name}`;

  const floorMat = new THREE.MeshStandardMaterial({
    color: mood.floorColor,
    roughness: 0.76,
    metalness: 0.1,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: mood.wallColor,
    roughness: 0.84,
    metalness: 0.06,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.22,
  });

  if (MACRO_STAGE_CONFIGS[name]) {
    buildMacroStageGeometry(THREE, name, stageGroup, opts);
  } else if (name === "room") {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 12), floorMat);
    floor.position.set(0, -0.2, 0);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.4), wallMat);
    backWall.position.set(0, 3.8, -4.5);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMat);
    leftWall.position.set(-4.8, 3.8, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMat);
    rightWall.position.set(4.8, 3.8, 0);
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.22, 0.14), trimMat);
    baseboard.position.set(0, 0.11, -4.25);
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.08, 0.1), trimMat);
    wainscot.position.set(0, 1.35, -4.27);
    stageGroup.add(floor, backWall, leftWall, rightWall, baseboard, wainscot);
  } else if (name === "corridor") {
    floorMat.userData.surfaceKind = "tile";
    const floor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.4, 36), floorMat);
    floor.position.set(0, -0.2, -4);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 36), wallMat);
    leftWall.position.set(-3.6, 3.3, -4);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 36), wallMat);
    rightWall.position.set(3.6, 3.3, -4);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.3, 36), wallMat);
    ceiling.position.set(0, 6.4, -4);
    stageGroup.add(floor, leftWall, rightWall, ceiling);

    for (let z = 2; z >= -21; z -= 3.2) {
      const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 6.4, 0.32), trimMat);
      ribL.position.set(-3.3, 3.1, z);
      const ribR = ribL.clone();
      ribR.position.x = 3.3;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.24, 0.32), trimMat);
      beam.position.set(0, 6.15, z);
      stageGroup.add(ribL, ribR, beam);
    }
  } else if (name === "studio_stage") {
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 0.4, 48), floorMat);
    floor.position.set(0, -0.2, 0);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.15 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.25, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.01, 0.4);
    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.2, 8.0, 40, 1, true, Math.PI * 0.72, Math.PI * 0.56),
      wallMat
    );
    backdrop.material.side = THREE.DoubleSide;
    backdrop.position.set(0, 3.8, 0.5);
    stageGroup.add(floor, ring, backdrop);
  } else if (name === "street") {
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x262f3f, roughness: 0.86 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x6b778c, roughness: 0.8 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x2f5e3e, roughness: 0.9 });

    const road = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 12), roadMat);
    road.position.set(0, -0.2, 3.2);
    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(20, 0.46, 5.2), sidewalkMat);
    sidewalk.position.set(0, -0.17, -1.0);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(20, 0.12, 0.24), curbMat);
    curb.position.set(0, 0.04, 1.62);
    const yard = new THREE.Mesh(new THREE.BoxGeometry(20, 0.44, 9.0), grassMat);
    yard.position.set(0, -0.18, -7.8);

    const dashMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
    for (let x = -6; x <= 6; x += 2.4) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.02, 0.14), dashMat);
      dash.position.set(x, 0.01, 2.85);
      stageGroup.add(dash);
    }
    // Distant skyline silhouettes with lit windows and rooftop details
    const farMat = new THREE.MeshStandardMaterial({ color: 0x1e2538, roughness: 0.95 });
    const winWarmMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
    const winAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const roofAcMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
    const farHeights = [3.6, 5.2, 4.1, 5.8, 3.8, 4.7];
    farHeights.forEach((fh, idx) => {
      const bx = (idx - 2.5) * 2.7;
      const bz = -11.2;
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, fh, 1.5), farMat);
      b.position.set(bx, fh / 2 - 0.1, bz);
      stageGroup.add(b);
      const ac = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.32, 0.55), roofAcMat);
      ac.position.set(bx + (idx % 2 === 0 ? -0.35 : 0.35), fh + 0.06, bz);
      stageGroup.add(ac);
      const rows = Math.max(2, Math.floor(fh / 0.95));
      for (let r = 0; r < rows; r++) {
        for (let c = -1; c <= 1; c++) {
          if ((r + c + idx) % 4 === 0) continue;
          const pane = new THREE.Mesh(
            new THREE.PlaneGeometry(0.28, 0.34),
            (r + idx) % 2 === 0 ? winWarmMat : winAmberMat
          );
          pane.position.set(bx + c * 0.55, 0.75 + r * 0.85, bz + 0.77);
          stageGroup.add(pane);
        }
      }
    });
    // Stylized sidewalk streetlamps + shop awning backdrop
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.5 });
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (const lx of [-3.4, 3.4]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.2, 10), poleMat);
      pole.position.set(lx, 1.6, 1.3);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.06), poleMat);
      arm.position.set(lx > 0 ? lx - 0.18 : lx + 0.18, 3.16, 1.3);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), lanternMat);
      head.position.set(lx > 0 ? lx - 0.34 : lx + 0.34, 3.06, 1.3);
      stageGroup.add(pole, arm, head);
    }
    stageGroup.add(road, sidewalk, curb, yard);
  } else if (name === "living_room") {
    const woodFloorMat = new THREE.MeshStandardMaterial({ color: 0x7a5438, roughness: 0.68 });
    woodFloorMat.userData.surfaceKind = "wood";
    const rugMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 });
    const rugBorderMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 });
    const warmWallMat = new THREE.MeshStandardMaterial({ color: 0xdfd3c3, roughness: 0.86 });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 12), woodFloorMat);
    floor.position.set(0, -0.2, 0);
    const rugBorder = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.02, 3.2), rugBorderMat);
    rugBorder.position.set(0, 0.01, 0.45);
    const rug = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.026, 2.8), rugMat);
    rug.position.set(0, 0.016, 0.45);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.4), warmWallMat);
    backWall.position.set(0, 3.8, -3.5);
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(12, 0.22, 0.12), trimMat);
    baseboard.position.set(0, 0.11, -3.28);
    const chairRail = new THREE.Mesh(new THREE.BoxGeometry(12, 0.1, 0.08), trimMat);
    chairRail.position.set(0, 1.15, -3.28);
    // Built-in lived-in living room landmarks: sofa, centered framed wall art, floor lamp, low foreground coffee table
    const sofaMat = new THREE.MeshStandardMaterial({ color: 0x3b6ea5, roughness: 0.78 });
    const woodMatLiv = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.65 });
    const lampGlow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2.6 });
    const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 0.85), sofaMat);
    sofaSeat.position.set(0, 0.32, -1.75);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.62, 0.22), sofaMat);
    sofaBack.position.set(0, 0.78, -2.08);
    const artFrame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.95, 0.08), woodMatLiv);
    artFrame.position.set(0.25, 2.25, -3.26);
    const artCanvas = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.76, 0.1), new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 }));
    artCanvas.position.set(0.25, 2.25, -3.24);
    // Low foreground coffee table (below actors' knees)
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.65), woodMatLiv);
    tableTop.position.set(0, 0.32, 2.05);
    const tableLegL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.55), woodMatLiv);
    tableLegL.position.set(-0.68, 0.14, 2.05);
    const tableLegR = tableLegL.clone();
    tableLegR.position.x = 0.68;
    const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.85, 10), woodMatLiv);
    lampPole.position.set(-1.65, 0.92, -1.8);
    const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.34, 14), lampGlow);
    lampShade.position.set(-1.65, 1.92, -1.8);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), warmWallMat);
    leftWall.position.set(-4.8, 3.8, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), warmWallMat);
    rightWall.position.set(4.8, 3.8, 0);
    stageGroup.add(
      floor, rugBorder, rug, backWall, baseboard, chairRail,
      sofaSeat, sofaBack, artFrame, artCanvas,
      tableTop, tableLegL, tableLegR,
      lampPole, lampShade, leftWall, rightWall
    );
  } else if (name === "classroom") {
    const floorMatCls = new THREE.MeshStandardMaterial({ color: 0xb08968, roughness: 0.72 });
    const wallMatCls = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.86 });
    const dadoMat = new THREE.MeshStandardMaterial({ color: 0xd6bfa2, roughness: 0.8 });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.75 });
    const frameWood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 12), floorMatCls);
    floor.position.set(0, -0.2, 0);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.4), wallMatCls);
    backWall.position.set(0, 3.8, -3.5);
    const dado = new THREE.Mesh(new THREE.BoxGeometry(12, 1.25, 0.1), dadoMat);
    dado.position.set(0, 0.625, -3.28);
    // Built-in green chalkboard + chalk tray + wall clock + teacher desk
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.35, 0.1), frameWood);
    boardFrame.position.set(0, 2.05, -3.26);
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.72, 1.15, 0.12), boardMat);
    board.position.set(0, 2.05, -3.24);
    const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 18), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
    clockFace.rotation.x = Math.PI / 2;
    clockFace.position.set(0, 3.02, -3.25);
    const teacherDesk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.78, 0.65), frameWood);
    teacherDesk.position.set(-1.1, 0.39, -1.75);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatCls);
    leftWall.position.set(-4.8, 3.8, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatCls);
    rightWall.position.set(4.8, 3.8, 0);
    stageGroup.add(floor, backWall, dado, boardFrame, board, clockFace, teacherDesk, leftWall, rightWall);
  } else if (name === "cafe_shop") {
    const floorMatCafe = new THREE.MeshStandardMaterial({ color: 0x6f4e37, roughness: 0.58 });
    floorMatCafe.userData.surfaceKind = "wood";
    const wallMatCafe = new THREE.MeshStandardMaterial({ color: 0xe3cfb8, roughness: 0.86 });
    const ceilingMatCafe = new THREE.MeshStandardMaterial({ color: 0xd9c3a8, roughness: 0.88 });
    const accentStripe = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.68 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c391e, roughness: 0.62 });
    const darkTopMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.35, metalness: 0.2 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.75 });
    const cupMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    const warmLampMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 3.0 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.35, roughness: 0.1 });
    const rugBorderMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.9 });
    const rugInnerMat = new THREE.MeshStandardMaterial({ color: 0xd6b48a, roughness: 0.92 });
    const rugAccentMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.88 });
    rugBorderMat.userData.surfaceKind = "fabric";
    rugInnerMat.userData.surfaceKind = "fabric";

    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 18), floorMatCafe);
    floor.name = "cafe-floor";
    floor.position.set(0, -0.2, 3);
    // Warm patterned area rug spanning z in [-0.5, 1.8]
    const rugBorder = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.016, 2.3), rugBorderMat);
    rugBorder.position.set(0, 0.008, 0.65);
    const rugInner = new THREE.Mesh(new THREE.BoxGeometry(3.04, 0.022, 1.96), rugInnerMat);
    rugInner.position.set(0, 0.011, 0.65);
    const rugStripeF = new THREE.Mesh(new THREE.BoxGeometry(2.76, 0.024, 0.14), rugAccentMat);
    rugStripeF.position.set(0, 0.012, 1.42);
    const rugStripeB = rugStripeF.clone();
    rugStripeB.position.z = -0.12;
    const rugMedallion = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.024, 24), rugBorderMat);
    rugMedallion.position.set(0, 0.012, 0.65);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.4), wallMatCafe);
    backWall.position.set(0, 3.8, -3.5);
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(12, 1.2, 0.1), woodMat);
    wainscot.position.set(0, 0.6, -3.28);
    const backBaseboard = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.18, 0.12), darkTopMat);
    backBaseboard.position.set(0, 0.09, -3.25);
    // Framed green cafe menu board clearly visible in 9:16 upper-mid frame
    const menuFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 0.1), woodMat);
    menuFrame.position.set(0, 2.35, -3.26);
    const menuBand = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.86, 0.12), accentStripe);
    menuBand.position.set(0, 2.35, -3.24);
    // Built-in wooden service counter behind actors so cafe_shop is instantly recognizable
    const counterBody = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.92, 0.72), woodMat);
    counterBody.position.set(0, 0.46, -1.55);
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.08, 0.82), darkTopMat);
    counterTop.position.set(0, 0.96, -1.55);
    // Espresso machine + pastry case + coffee cups on counter
    const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.44), metalMat);
    espresso.position.set(-0.95, 1.26, -1.58);
    const pastryCase = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.42, 0.48), glassMat);
    pastryCase.position.set(0.85, 1.21, -1.52);
    const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.048, 0.13, 12), cupMat);
    cup1.position.set(-0.18, 1.06, -1.42);
    const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.048, 0.13, 12), cupMat);
    cup2.position.set(0.12, 1.06, -1.45);
    // Hanging warm pendant lamps anchored up into the enclosed ceiling slab
    for (const lx of [-1.05, 0, 1.05]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.75, 8), darkTopMat);
      cord.position.set(lx, 3.625, -1.5);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.24, 14), darkTopMat);
      shade.position.set(lx, 2.75, -1.5);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), warmLampMat);
      bulb.position.set(lx, 2.63, -1.5);
      stageGroup.add(cord, shade, bulb);
    }
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 18), wallMatCafe);
    leftWall.position.set(-4.1, 3.8, 3);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 18), wallMatCafe);
    rightWall.position.set(4.1, 3.8, 3);
    const leftBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 17.6), darkTopMat);
    leftBaseboard.position.set(-3.88, 0.09, 3);
    const rightBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 17.6), darkTopMat);
    rightBaseboard.position.set(3.88, 0.09, 3);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.24, 18), ceilingMatCafe);
    ceiling.name = "cafe-ceiling";
    ceiling.position.set(0, 4.6, 3);
    const crownTrim = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.12, 0.14), woodMat);
    crownTrim.position.set(0, 4.44, -3.26);
    stageGroup.add(
      floor,
      rugBorder,
      rugInner,
      rugStripeF,
      rugStripeB,
      rugMedallion,
      backWall,
      wainscot,
      backBaseboard,
      menuFrame,
      menuBand,
      counterBody,
      counterTop,
      espresso,
      pastryCase,
      cup1,
      cup2,
      leftWall,
      rightWall,
      leftBaseboard,
      rightBaseboard,
      ceiling,
      crownTrim
    );
  } else if (name === "hospital_room") {
    const floorMatHosp = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55 });
    const wallMatHosp = new THREE.MeshStandardMaterial({ color: 0xd7f3ef, roughness: 0.78 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.6 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 12), floorMatHosp);
    floor.position.set(0, -0.2, 0);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.4), wallMatHosp);
    backWall.position.set(0, 3.8, -3.5);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(12, 0.24, 0.08), stripeMat);
    stripe.position.set(0, 1.45, -3.28);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.08), redMat);
    crossH.position.set(0, 2.55, -3.26);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.6, 0.08), redMat);
    crossV.position.set(0, 2.55, -3.26);
    // Built-in hospital bed + vital monitor stand
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 0.95), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.4 }));
    bedFrame.position.set(0, 0.42, -1.75);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.22, 0.88), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 }));
    mattress.position.set(0, 0.68, -1.75);
    const monitorScreen = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.08), new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x10b981, emissiveIntensity: 2.4 }));
    monitorScreen.position.set(1.35, 1.52, -1.8);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatHosp);
    leftWall.position.set(-4.8, 3.8, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatHosp);
    rightWall.position.set(4.8, 3.8, 0);
    stageGroup.add(floor, backWall, stripe, crossH, crossV, bedFrame, mattress, monitorScreen, leftWall, rightWall);
  } else if (name === "detective_office") {
    const floorMatDet = new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.72 });
    const wallMatDet = new THREE.MeshStandardMaterial({ color: 0x3f362e, roughness: 0.85 });
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x2c221b, roughness: 0.7 });
    const corkMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 12), floorMatDet);
    floor.position.set(0, -0.2, 0);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.4), wallMatDet);
    backWall.position.set(0, 3.8, -3.5);
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(12, 1.3, 0.12), panelMat);
    wainscot.position.set(0, 0.65, -3.28);
    // Built-in cork evidence board with pinned notes + detective desk
    const evBoard = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 0.1), corkMat);
    evBoard.position.set(0, 2.2, -3.26);
    const note1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.35, 0.04), new THREE.MeshStandardMaterial({ color: 0xfef9c3 }));
    note1.position.set(-0.65, 2.35, -3.19);
    const note2 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.04), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    note2.position.set(0.55, 2.1, -3.19);
    const detDesk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.82, 0.8), panelMat);
    detDesk.position.set(0, 0.41, -1.7);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatDet);
    leftWall.position.set(-4.8, 3.8, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatDet);
    rightWall.position.set(4.8, 3.8, 0);
    stageGroup.add(floor, backWall, wainscot, evBoard, note1, note2, detDesk, leftWall, rightWall);
  } else if (name === "kitchen") {
    const floorMatKit = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.65 });
    const wallMatKit = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.8 });
    const tileMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.55 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 12), floorMatKit);
    floor.position.set(0, -0.2, 0);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.4), wallMatKit);
    backWall.position.set(0, 3.8, -3.5);
    const backsplash = new THREE.Mesh(new THREE.BoxGeometry(12, 1.4, 0.08), tileMat);
    backsplash.position.set(0, 1.5, -3.28);
    // Built-in kitchen counter + upper cabinets + fridge
    const kCounter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 0.72), cabMat);
    kCounter.position.set(-0.3, 0.45, -1.75);
    const kTop = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 0.78), topMat);
    kTop.position.set(-0.3, 0.94, -1.75);
    const upperCab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.72, 0.42), cabMat);
    upperCab.position.set(-0.3, 2.45, -3.1);
    const fridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.3 }));
    fridge.position.set(1.85, 1.1, -1.8);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatKit);
    leftWall.position.set(-4.8, 3.8, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 12), wallMatKit);
    rightWall.position.set(4.8, 3.8, 0);
    stageGroup.add(floor, backWall, backsplash, kCounter, kTop, upperCab, fridge, leftWall, rightWall);
  } else if (name === "rooftop") {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.86 });
    concreteMat.userData.surfaceKind = "plaster";
    const deck = new THREE.Mesh(new THREE.BoxGeometry(19, 0.5, 21), concreteMat);
    deck.position.set(0, -0.25, 5.8);
    const parapetBack = new THREE.Mesh(new THREE.BoxGeometry(19, 0.88, 0.35), trimMat);
    parapetBack.position.set(0, 0.44, -4.4);
    const coping = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.1, 0.45), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 }));
    coping.position.set(0, 0.92, -4.4);
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 1.0), trimMat);
    hvac.position.set(-3.2, 0.48, -3.1);
    stageGroup.add(deck, parapetBack, coping, hvac);
  } else if (name === "town_square") {
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.82 });
    const tileMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78 });
    plazaMat.userData.surfaceKind = "tile";
    tileMat.userData.surfaceKind = "tile";
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 0.4, 40), plazaMat);
    floor.position.set(0, -0.2, 0);
    const centerRing = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.012, 36), tileMat);
    centerRing.position.set(0, -0.003, 0.2);
    stageGroup.add(floor, centerRing);
  } else if (buildExtraStageGeometry(THREE, stageGroup, name)) {
    // Geometry populated by stages-extra.js
  } else if (buildThemedStageGeometry(THREE, stageGroup, name)) {
    // Geometry populated by stages-themed.js
  } else if (buildStorypackStageGeometry(THREE, stageGroup, name)) {
    // Geometry + practical lights populated by stages-storypacks.js
  } else {
    // pedestal: clean showcase stage with glowing rim ring
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.4, 48), floorMat);
    floor.position.set(0, -0.2, 0);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x2d3748,
      roughness: 0.4,
      metalness: 0.38,
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.8, 0.6, 40), plinthMat);
    plinth.position.set(0, 0.3, 0);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.6,
    });
    const plinthRim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.035, 12, 48), rimMat);
    plinthRim.rotation.x = Math.PI / 2;
    plinthRim.position.set(0, 0.6, 0);
    stageGroup.add(floor, plinth, plinthRim);
  }

  if (!MACRO_STAGE_CONFIGS[name]) {
    decorateStage3D(THREE, stageGroup, name);
  }

  // Practical scene-specific point lights so key stages have rich local pools of light
  const addPractical = (color, intensity, distance, x, y, z, decay = 1.5) => {
    const pl = new THREE.PointLight(color, intensity, distance, decay);
    pl.position.set(x, y, z);
    pl.name = `practical-light-${name}`;
    stageGroup.add(pl);
  };
  if (name === "cafe_shop") {
    addPractical(0xffb85c, 4.0, 7.5, 0, 2.52, -1.4);
  } else if (name === "detective_office" || name === "office") {
    addPractical(0xffc272, 3.6, 6.5, 0.45, 1.58, -1.45);
  } else if (name === "alley") {
    addPractical(0xc084fc, 3.2, 6.5, 2.1, 2.45, -1.8);
    addPractical(0x38bdf8, 2.2, 6.0, -2.0, 2.6, -2.4);
  } else if (name === "mor_lam_stage") {
    addPractical(0xf43f5e, 4.2, 9.0, -2.2, 3.2, -1.2);
    addPractical(0x38bdf8, 4.2, 9.0, 2.2, 3.2, -1.2);
  } else if (name === "haunted_corridor") {
    addPractical(0x38bdf8, 1.8, 6.0, 0, 2.9, -2.6);
  }

  stageGroup.traverse((obj) => {
    if (obj.isMesh) obj.receiveShadow = true;
  });

  return { name, stageGroup, config: cfg };
}

/**
 * Create a single shared lighting + sky dome + deterministic particle effects rig.
 */
export function createAtmosphereRig(THREE, scene, moodName = "calm", lightingName = null) {
  const mood = resolveMoodPreset(moodName);
  const rigGroup = new THREE.Group();
  rigGroup.name = "atmosphere-rig";

  const initSky = resolveSkyStops(moodName, lightingName);
  const skyGeo = new THREE.SphereGeometry(220, 32, 20);
  const skyUniforms = typeof THREE.ShaderMaterial === "function"
    ? {
        uStop0: { value: new THREE.Color(initSky.stops[0]) },
        uStop1: { value: new THREE.Color(initSky.stops[1]) },
        uStop2: { value: new THREE.Color(initSky.stops[2]) },
        uStop3: { value: new THREE.Color(initSky.stops[3]) },
        uElev: {
          value: new THREE.Vector3(
            initSky.elevDeg[0] * DEG2RAD,
            initSky.elevDeg[1] * DEG2RAD,
            initSky.elevDeg[2] * DEG2RAD
          ),
        },
        uStars: { value: initSky.stars },
        uMoon: { value: initSky.showMoon ? 1.0 : 0.0 },
      }
    : null;
  const skyMat = skyUniforms
    ? new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: SKY_DOME_VERT,
        fragmentShader: SKY_DOME_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      })
    : new THREE.MeshBasicMaterial({
        color: initSky.horizonHex,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = "sky-dome";
  skyDome.userData.noInk = true;
  skyDome.layers?.enable?.(NOINK_LAYER);
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;

  // Additive sunset sun-glow halo sprite + night moon disc/halo + wide horizon ring of clouds (r ~145–185m)
  let sunGlow = null;
  let moonGlow = null;
  let cloudGroup = null;
  const cloudSprites = [];
  if (typeof THREE.Sprite === "function" && typeof THREE.SpriteMaterial === "function") {
    const sunTex = getSunGlowTexture(THREE);
    if (sunTex) {
      const sunMat = new THREE.SpriteMaterial({
        map: sunTex,
        color:
          typeof THREE.Color === "function" && (initSky.theme === "sunset" || moodName === "warm" || lightingName === "sunset")
            ? new THREE.Color(1.8, 1.35, 0.9)
            : typeof THREE.Color === "function"
              ? new THREE.Color(1.0, 1.0, 1.0)
              : undefined,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      sunGlow = new THREE.Sprite(sunMat);
      sunGlow.name = "atmosphere-sun-glow";
      sunGlow.userData.noInk = true;
      sunGlow.layers?.enable?.(NOINK_LAYER);
      sunGlow.renderOrder = -9.5;
      sunGlow.position.set(-28, 30, -184);
      sunGlow.scale.set(74, 74, 1);
      sunGlow.visible = false;
      skyDome.add(sunGlow);
    }

    const moonTex = getMoonGlowTexture(THREE);
    if (moonTex) {
      const moonMat = new THREE.SpriteMaterial({
        map: moonTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      moonGlow = new THREE.Sprite(moonMat);
      moonGlow.name = "atmosphere-moon-glow";
      moonGlow.userData.noInk = true;
      moonGlow.layers?.enable?.(NOINK_LAYER);
      moonGlow.renderOrder = -9.6;
      // Positioned in upper-right/upper-center sky band so it reads clearly in 9:16 vertical shots
      moonGlow.position.set(26, 40, -182);
      moonGlow.scale.set(58, 58, 1);
      moonGlow.visible = false;
      skyDome.add(moonGlow);
    }

    const initCloudTheme = initSky.cloudTheme || (initSky.theme === "sunset" || initSky.theme === "overcast" ? initSky.theme : "day");
    const initCloudTextures = getCloudTextures(THREE, initCloudTheme);
    if (initCloudTextures) {
      cloudGroup = new THREE.Group();
      cloudGroup.name = "atmosphere-clouds";
      cloudGroup.userData.noInk = true;
      cloudGroup.layers?.enable?.(NOINK_LAYER);
      // Hero forward-sky angles (-Z) plus evenly spaced 360° horizon ring (145..185m)
      const cloudAnglesDeg = [
        -35, -14, 8, 28, 50, 72, 95, 118, 142, 165, 188, 212, 236, 260, 282, 304,
      ];
      cloudAnglesDeg.forEach((deg, idx) => {
        const variant = idx % initCloudTextures.length;
        const cMat = new THREE.SpriteMaterial({
          map: initCloudTextures[variant],
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        });
        const sprite = new THREE.Sprite(cMat);
        sprite.name = `atmosphere-cloud-${idx}`;
        sprite.userData.noInk = true;
        sprite.layers?.enable?.(NOINK_LAYER);
        sprite.renderOrder = -9;

        const baseAngle = deg * DEG2RAD;
        const radius = 148 + ((idx * 17) % 36);
        const baseY = 23 + ((idx * 11) % 24);
        const w = 28 + ((idx * 7) % 16);
        const h = w * (0.38 + ((idx * 3) % 4) * 0.025);
        sprite.position.set(Math.sin(baseAngle) * radius, baseY, -Math.cos(baseAngle) * radius);
        sprite.scale.set(w, h, 1);
        cloudGroup.add(sprite);
        cloudSprites.push({
          sprite,
          variant,
          baseAngle,
          radius,
          baseY,
          driftSpeed: 0.004 + (idx % 3) * 0.0015,
        });
      });
      skyDome.add(cloudGroup);
    }
  }
  rigGroup.add(skyDome);

  const ambient = new THREE.AmbientLight(mood.ambient, mood.ambientIntensity);
  const hemi = new THREE.HemisphereLight(mood.hemiSky, mood.hemiGround, 0.44);

  const keyLight = new THREE.DirectionalLight(mood.keyColor, mood.keyIntensity);
  keyLight.position.set(3.8, 6.2, 4.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 24;
  keyLight.shadow.camera.left = -5.0;
  keyLight.shadow.camera.right = 5.0;
  keyLight.shadow.camera.top = 5.0;
  keyLight.shadow.camera.bottom = -5.0;

  const rimLight = new THREE.DirectionalLight(mood.rimColor, mood.rimIntensity);
  rimLight.position.set(-3.8, 4.0, -3.4);

  const accentLight = new THREE.PointLight(mood.accentColor, mood.accentIntensity, 14, 1.3);
  accentLight.position.set(0, 2.9, 2.2);

  // Deterministic multi-layer particle pools for simultaneous decoupled effects (up to 3 layers)
  const particleCount = 60;
  const particlePools = [];
  const particleMap = getSoftParticleTexture(THREE);
  for (let pIdx = 0; pIdx < 3; pIdx++) {
    const particleGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xfde68a,
      size: 0.08,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      alphaTest: 0.01,
      ...(particleMap ? { map: particleMap } : {}),
    });
    const points = new THREE.Points(particleGeo, particleMat);
    points.visible = false;
    points.name = pIdx === 0 ? "atmosphere-particles" : `atmosphere-particles-${pIdx}`;
    rigGroup.add(points);
    particlePools.push({ points, positions });
  }

  // Dedicated diagonal LineSegments pool for crisp rain streaks (instead of round dots)
  const rainCount = 110;
  const rainGeo = new THREE.BufferGeometry();
  const rainPositions = new Float32Array(rainCount * 2 * 3);
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.visible = false;
  rainLines.name = "atmosphere-rain-streaks";
  rainLines.userData.noInk = true;
  rainLines.layers?.set?.(NOINK_LAYER);
  rigGroup.add(rainLines);

  // 3D jagged branching lightning bolt in upper sky backdrop (y ~ 1.5..8.5, z ~ -5.5)
  let lightningBolt = null;
  if (
    typeof THREE.Mesh === "function" &&
    typeof THREE.BoxGeometry === "function" &&
    typeof THREE.MeshBasicMaterial === "function"
  ) {
    lightningBolt = new THREE.Group();
    lightningBolt.name = "atmosphere-lightning-bolt";
    lightningBolt.visible = false;
    lightningBolt.userData.noInk = true;
    lightningBolt.layers?.set?.(NOINK_LAYER);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      fog: false,
      toneMapped: false,
    });
    coreMat.userData = { ...(coreMat.userData || {}), noInk: true };

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    glowMat.userData = { ...(glowMat.userData || {}), noInk: true };

    const addBoltSegment = (a, b, coreW, glowW) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      const mx = (a[0] + b[0]) * 0.5;
      const my = (a[1] + b[1]) * 0.5;
      const mz = (a[2] + b[2]) * 0.5;
      const rz = -Math.atan2(dx, dy);

      const glowMesh = new THREE.Mesh(new THREE.BoxGeometry(glowW, len + glowW * 0.3, glowW), glowMat);
      glowMesh.position.set(mx, my, mz);
      glowMesh.rotation.z = rz;
      glowMesh.userData.noInk = true;
      glowMesh.layers?.set?.(NOINK_LAYER);
      glowMesh.castShadow = false;
      glowMesh.receiveShadow = false;
      glowMesh.renderOrder = -2;
      lightningBolt.add(glowMesh);

      const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(coreW, len + coreW * 0.4, coreW), coreMat);
      coreMesh.position.set(mx, my, mz);
      coreMesh.rotation.z = rz;
      coreMesh.userData.noInk = true;
      coreMesh.layers?.set?.(NOINK_LAYER);
      coreMesh.castShadow = false;
      coreMesh.receiveShadow = false;
      coreMesh.renderOrder = -1;
      lightningBolt.add(coreMesh);
    };

    const mainTrunk = [
      [-0.45, 8.5, -5.5],
      [-0.95, 7.2, -5.5],
      [-0.25, 6.0, -5.5],
      [-1.05, 4.7, -5.5],
      [-0.15, 3.6, -5.5],
      [-0.75, 2.5, -5.5],
      [-0.35, 1.5, -5.5],
    ];
    for (let i = 0; i < mainTrunk.length - 1; i++) {
      addBoltSegment(mainTrunk[i], mainTrunk[i + 1], 0.065, 0.22);
    }

    const branches = [
      [[-0.25, 6.0, -5.5], [0.45, 5.1, -5.5], [0.95, 4.1, -5.5], [1.35, 3.3, -5.5]],
      [[-1.05, 4.7, -5.5], [-1.65, 3.8, -5.5], [-2.05, 2.9, -5.5]],
      [[-0.15, 3.6, -5.5], [0.45, 2.8, -5.5], [0.75, 2.0, -5.5]],
    ];
    for (const branch of branches) {
      for (let i = 0; i < branch.length - 1; i++) {
        addBoltSegment(branch[i], branch[i + 1], 0.04, 0.14);
      }
    }

    rigGroup.add(lightningBolt);
  }

  // Story-metaphor 3D mesh pools (coins_rain, bills_drain, coins_rise)
  let metaphorGroup = null;
  let metaphorEffects = null;
  if (
    typeof THREE.Mesh === "function" &&
    typeof THREE.CylinderGeometry === "function" &&
    typeof THREE.BoxGeometry === "function" &&
    typeof THREE.MeshStandardMaterial === "function"
  ) {
    metaphorGroup = new THREE.Group();
    metaphorGroup.name = "atmosphere-metaphor-fx";
    metaphorGroup.userData.noInk = true;
    metaphorGroup.layers?.set?.(NOINK_LAYER);

    const coinGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.022, 14);
    const billGeo = new THREE.BoxGeometry(0.24, 0.012, 0.12);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xb45309,
      emissiveIntensity: 0.45,
      metalness: 0.62,
      roughness: 0.25,
    });
    const greenBillMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x15803d,
      emissiveIntensity: 0.28,
      roughness: 0.55,
    });
    const redBillMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.30,
      roughness: 0.55,
    });
    for (const mat of [coinMat, greenBillMat, redBillMat]) {
      mat.userData = { ...(mat.userData || {}), noInk: true };
    }

    const makePoolGroup = (groupName, count, buildMesh) => {
      const grp = new THREE.Group();
      grp.name = groupName;
      grp.visible = false;
      grp.userData.noInk = true;
      grp.layers?.set?.(NOINK_LAYER);
      const items = [];
      for (let i = 0; i < count; i++) {
        const mesh = buildMesh(i);
        mesh.userData.noInk = true;
        mesh.layers?.set?.(NOINK_LAYER);
        grp.add(mesh);
        items.push(mesh);
      }
      metaphorGroup.add(grp);
      return { group: grp, items };
    };

    const coinsRain = makePoolGroup("metaphor-coins-rain", 28, () => new THREE.Mesh(coinGeo, coinMat));
    const billsDrain = makePoolGroup("metaphor-bills-drain", 28, (i) => {
      if (i % 3 === 2) return new THREE.Mesh(coinGeo, coinMat);
      return new THREE.Mesh(billGeo, i % 2 === 0 ? redBillMat : greenBillMat);
    });
    const coinsRise = makePoolGroup("metaphor-coins-rise", 26, () => new THREE.Mesh(coinGeo, coinMat));

    rigGroup.add(metaphorGroup);
    metaphorEffects = { coinsRain, billsDrain, coinsRise };
  }

  rigGroup.add(ambient, hemi, keyLight, rimLight, accentLight);
  scene.add(rigGroup);

  const rig = {
    THREE,
    scene,
    rigGroup,
    skyDome,
    skyMat,
    skyUniforms,
    cloudGroup,
    cloudSprites,
    sunGlow,
    moonGlow,
    lastSkyKey: null,
    lastCloudTheme: initSky.theme,
    resolvedSky: initSky,
    particles: particlePools[0].points,
    particlePositions: particlePools[0].positions,
    particlePools,
    rainLines,
    rainPositions,
    lightningBolt,
    metaphorGroup,
    metaphorEffects,
    lights: { ambient, hemi, keyLight, rimLight, accentLight },
    defaultMood: moodName,
    defaultLighting: lightingName,
  };

  updateAtmosphere(rig, { moodName, lightingName, effects: [], t: 0, seed: 1 });
  return rig;
}

export const PARTICLE_EFFECT_TYPES = new Set([
  "warm-dust",
  "sparkles",
  "snow",
  "fireflies",
  "ghost-orbs",
  "smoke-exhaust",
  "confetti",
  "embers",
  "coins_rain",
  "bills_drain",
  "coins_rise",
]);

const METAPHOR_EFFECT_NAMES = new Set(["coins_rain", "bills_drain", "coins_rise"]);

function updateMetaphorEffects(rig, effects, t, seed) {
  const mf = rig?.metaphorEffects;
  if (!mf) return;

  const hasCoinsRain = effects.includes("coins_rain");
  mf.coinsRain.group.visible = hasCoinsRain;
  if (hasCoinsRain) {
    const items = mf.coinsRain.items;
    for (let i = 0; i < items.length; i++) {
      const m = items[i];
      const h1 = ((i * 73 + seed * 17) % 100) / 100;
      const h2 = ((i * 37 + seed * 29) % 100) / 100;
      const h3 = ((i * 53 + seed * 13) % 100) / 100;
      const speed = 1.45 + h3 * 0.85;
      const age = ((h2 + t * speed * 0.28) % 1 + 1) % 1;
      const y = 4.6 - age * 4.55;
      const x = (h1 - 0.5) * 5.2 + Math.sin(t * 2.1 + i) * 0.14;
      const z = (h3 - 0.5) * 3.8;
      const s = age < 0.08 ? age / 0.08 : age > 0.88 ? (1 - age) / 0.12 : 1;
      m.position.set(x, y, z);
      m.rotation.set(t * 4.2 + i * 0.9, t * 2.6 + i * 1.3, Math.sin(t * 3.0 + i) * 0.5);
      m.scale.setScalar(Math.max(0.001, s));
    }
  }

  const hasBillsDrain = effects.includes("bills_drain");
  mf.billsDrain.group.visible = hasBillsDrain;
  if (hasBillsDrain) {
    const items = mf.billsDrain.items;
    for (let i = 0; i < items.length; i++) {
      const m = items[i];
      const h1 = ((i * 67 + seed * 19) % 100) / 100;
      const h2 = ((i * 43 + seed * 31) % 100) / 100;
      const h3 = ((i * 29 + seed * 11) % 100) / 100;
      const age = ((h2 + t * (0.34 + h3 * 0.18)) % 1 + 1) % 1;
      const angle = h1 * Math.PI * 2;
      const radial = 0.25 + Math.pow(age, 0.85) * 2.85;
      const x = Math.cos(angle) * radial + Math.sin(t * 3.4 + i) * 0.15;
      const y = 0.42 + age * 4.15;
      const z = Math.sin(angle) * radial * 0.65;
      const s = age < 0.10 ? age / 0.10 : age > 0.82 ? (1 - age) / 0.18 : 1;
      m.position.set(x, y, z);
      m.rotation.set(t * 3.2 + i * 0.7, t * 4.4 + i * 1.1, Math.cos(t * 3.8 + i) * 0.7);
      m.scale.setScalar(Math.max(0.001, s));
    }
  }

  const hasCoinsRise = effects.includes("coins_rise");
  mf.coinsRise.group.visible = hasCoinsRise;
  if (hasCoinsRise) {
    const items = mf.coinsRise.items;
    for (let i = 0; i < items.length; i++) {
      const m = items[i];
      const h1 = ((i * 59 + seed * 23) % 100) / 100;
      const h2 = ((i * 41 + seed * 17) % 100) / 100;
      const h3 = ((i * 31 + seed * 13) % 100) / 100;
      const age = ((h2 + t * (0.30 + h3 * 0.16)) % 1 + 1) % 1;
      const x = (h1 - 0.5) * 4.4 + Math.sin(t * 2.4 + i * 1.2) * 0.18;
      const y = 0.20 + age * 4.10;
      const z = (h3 - 0.5) * 3.2 + Math.cos(t * 1.9 + i) * 0.12;
      const s = age < 0.10 ? age / 0.10 : age > 0.86 ? (1 - age) / 0.14 : 1;
      m.position.set(x, y, z);
      m.rotation.set(Math.PI * 0.5 + Math.sin(t * 2.5 + i) * 0.35, t * 4.8 + i, t * 1.6 + i * 0.5);
      m.scale.setScalar(Math.max(0.001, s));
    }
  }
}

function updateParticlePool(pool, effectName, t, seed) {
  const { points, positions } = pool;
  const count = positions.length / 3;
  points.visible = true;

  if (effectName === "rain") {
    points.material.color.setHex(0x93c5fd);
    points.material.size = 0.065;
    points.material.opacity = 0.68;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 73 + seed * 17) % 100) / 100;
      const h2 = ((i * 37 + seed * 29) % 100) / 100;
      const h3 = ((i * 53 + seed * 13) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 6.0;
      positions[i * 3 + 1] = ((h2 * 5.0 - t * 4.8) % 5.0 + 5.0) % 5.0;
      positions[i * 3 + 2] = (h3 - 0.5) * 5.0;
    }
  } else if (effectName === "snow") {
    points.material.color.setHex(0xf8fafc);
    points.material.size = 0.095;
    points.material.opacity = 0.85;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 61 + seed * 19) % 100) / 100;
      const h2 = ((i * 41 + seed * 31) % 100) / 100;
      const h3 = ((i * 23 + seed * 11) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 6.0 + Math.sin(t * 1.6 + i) * 0.2;
      positions[i * 3 + 1] = ((h2 * 4.8 - t * 0.7) % 4.8 + 4.8) % 4.8;
      positions[i * 3 + 2] = (h3 - 0.5) * 5.0;
    }
  } else if (effectName === "fireflies") {
    points.material.color.setHex(0xd9f99d);
    points.material.size = 0.12;
    points.material.opacity = 0.92;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 71 + seed * 19) % 100) / 100;
      const h2 = ((i * 47 + seed * 23) % 100) / 100;
      const h3 = ((i * 31 + seed * 13) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 6.4 + Math.sin(t * 1.8 + i * 1.7) * 0.45;
      positions[i * 3 + 1] = 0.4 + h2 * 2.8 + Math.cos(t * 2.1 + i) * 0.25;
      positions[i * 3 + 2] = (h3 - 0.5) * 5.0;
    }
  } else if (effectName === "ghost-orbs") {
    points.material.color.setHex(0x4ade80);
    points.material.size = 0.16;
    points.material.opacity = 0.85;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 59 + seed * 29) % 100) / 100;
      const h2 = ((i * 37 + seed * 17) % 100) / 100;
      const h3 = ((i * 43 + seed * 11) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 5.4 + Math.cos(t * 0.9 + i) * 0.35;
      positions[i * 3 + 1] = 0.5 + ((h2 * 3.2 + t * 0.35) % 3.2);
      positions[i * 3 + 2] = (h3 - 0.5) * 4.5;
    }
  } else if (effectName === "smoke-exhaust") {
    points.material.color.setHex(0xcbd5e1);
    points.material.size = 0.13;
    points.material.opacity = 0.44;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 41 + seed * 13) % 100) / 100;
      const h2 = ((i * 53 + seed * 29) % 100) / 100;
      const h3 = ((i * 29 + seed * 17) % 100) / 100;
      const age = (h2 + t * 0.55) % 1.0;
      positions[i * 3] = (h1 - 0.5) * 2.8 + Math.sin(t * 1.4 + i) * 0.14;
      positions[i * 3 + 1] = 0.12 + age * 1.15;
      positions[i * 3 + 2] = -0.25 + (h3 - 0.5) * 2.4 + Math.cos(t * 1.1 + i) * 0.1;
    }
  } else if (effectName === "confetti") {
    const confPalette = [0xfacc15, 0xec4899, 0x38bdf8, 0x22c55e];
    points.material.color.setHex(confPalette[Math.floor(t * 4) % confPalette.length]);
    points.material.size = 0.13;
    points.material.opacity = 0.92;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 67 + seed * 19) % 100) / 100;
      const h2 = ((i * 43 + seed * 31) % 100) / 100;
      const h3 = ((i * 23 + seed * 11) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 6.2 + Math.sin(t * 3.2 + i) * 0.35;
      positions[i * 3 + 1] = ((h2 * 5.0 - t * 1.4) % 5.0 + 5.0) % 5.0;
      positions[i * 3 + 2] = (h3 - 0.5) * 4.8;
    }
  } else if (effectName === "embers") {
    points.material.color.setHex(0xfb923c);
    points.material.size = 0.095;
    points.material.opacity = 0.9;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 53 + seed * 19) % 100) / 100;
      const h2 = ((i * 41 + seed * 29) % 100) / 100;
      const h3 = ((i * 31 + seed * 11) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 5.2 + Math.sin(t * 2.4 + i * 1.3) * 0.32;
      positions[i * 3 + 1] = 0.15 + ((h2 * 4.2 + t * (0.9 + h3 * 0.7)) % 4.2);
      positions[i * 3 + 2] = (h3 - 0.5) * 4.4 + Math.cos(t * 1.9 + i) * 0.18;
    }
  } else if (effectName === "coins_rain") {
    points.material.color.setHex(0xfacc15);
    points.material.size = 0.16;
    points.material.opacity = 0.95;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 73 + seed * 17) % 100) / 100;
      const h2 = ((i * 37 + seed * 29) % 100) / 100;
      const h3 = ((i * 53 + seed * 13) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 5.2 + Math.sin(t * 2.1 + i) * 0.14;
      positions[i * 3 + 1] = ((h2 * 4.6 - t * (1.45 + h3 * 0.85)) % 4.6 + 4.6) % 4.6;
      positions[i * 3 + 2] = (h3 - 0.5) * 3.8;
    }
  } else if (effectName === "bills_drain") {
    points.material.color.setHex(Math.floor(t * 3) % 2 === 0 ? 0xef4444 : 0x22c55e);
    points.material.size = 0.16;
    points.material.opacity = 0.92;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 67 + seed * 19) % 100) / 100;
      const h2 = ((i * 43 + seed * 31) % 100) / 100;
      const h3 = ((i * 29 + seed * 11) % 100) / 100;
      const age = (h2 + t * (0.34 + h3 * 0.18)) % 1.0;
      const angle = h1 * Math.PI * 2;
      const radial = 0.25 + Math.pow(age, 0.85) * 2.85;
      positions[i * 3] = Math.cos(angle) * radial + Math.sin(t * 3.4 + i) * 0.15;
      positions[i * 3 + 1] = 0.42 + age * 4.15;
      positions[i * 3 + 2] = Math.sin(angle) * radial * 0.65;
    }
  } else if (effectName === "coins_rise") {
    points.material.color.setHex(0xfacc15);
    points.material.size = 0.16;
    points.material.opacity = 0.95;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 59 + seed * 23) % 100) / 100;
      const h2 = ((i * 41 + seed * 17) % 100) / 100;
      const h3 = ((i * 31 + seed * 13) % 100) / 100;
      const age = (h2 + t * (0.30 + h3 * 0.16)) % 1.0;
      positions[i * 3] = (h1 - 0.5) * 4.4 + Math.sin(t * 2.4 + i * 1.2) * 0.18;
      positions[i * 3 + 1] = 0.20 + age * 4.10;
      positions[i * 3 + 2] = (h3 - 0.5) * 3.2 + Math.cos(t * 1.9 + i) * 0.12;
    }
  } else {
    points.material.color.setHex(effectName === "sparkles" ? 0xfef08a : 0xfdba74);
    points.material.size = effectName === "sparkles" ? 0.1 : 0.07;
    points.material.opacity = 0.78;
    for (let i = 0; i < count; i++) {
      const h1 = ((i * 67 + seed * 23) % 100) / 100;
      const h2 = ((i * 43 + seed * 13) % 100) / 100;
      const h3 = ((i * 29 + seed * 37) % 100) / 100;
      positions[i * 3] = (h1 - 0.5) * 5.2 + Math.sin(t * 0.9 + i) * 0.16;
      positions[i * 3 + 1] = 0.3 + ((h2 * 3.4 + t * 0.22) % 3.4);
      positions[i * 3 + 2] = (h3 - 0.5) * 4.2;
    }
  }
  points.geometry.attributes.position.needsUpdate = true;
}

/**
 * Deterministically update mood, sky gradient, fog, lights, and particle effects at time t.
 */
export function updateAtmosphere(rig, opts = {}) {
  if (!rig?.lights) return;
  const { THREE, scene, skyMat } = rig;
  const pools = rig.particlePools || [{ points: rig.particles, positions: rig.particlePositions }];
  const { ambient, hemi, keyLight, rimLight, accentLight } = rig.lights;
  const t = Number(opts.t ?? 0);
  const seed = Number(opts.seed ?? 1);
  const effMood = opts.moodName || rig.defaultMood;
  const effLighting = opts.lightingName !== undefined ? opts.lightingName : rig.defaultLighting;
  const mood = resolveMoodPreset(effMood);
  const effects = Array.isArray(opts.effects) ? opts.effects : [];
  const preset = resolveLightingPreset(effLighting, effMood, effects);

  const skyInfo = resolveSkyStops(effMood, effLighting, effects);
  rig.resolvedSky = skyInfo;

  if (rig.lastSkyKey !== skyInfo.key) {
    if (rig.skyUniforms) {
      rig.skyUniforms.uStop0.value.set(skyInfo.stops[0]);
      rig.skyUniforms.uStop1.value.set(skyInfo.stops[1]);
      rig.skyUniforms.uStop2.value.set(skyInfo.stops[2]);
      rig.skyUniforms.uStop3.value.set(skyInfo.stops[3]);
      rig.skyUniforms.uElev.value.set(
        skyInfo.elevDeg[0] * DEG2RAD,
        skyInfo.elevDeg[1] * DEG2RAD,
        skyInfo.elevDeg[2] * DEG2RAD
      );
      rig.skyUniforms.uStars.value = skyInfo.stars;
      if (rig.skyUniforms.uMoon) rig.skyUniforms.uMoon.value = skyInfo.showMoon ? 1.0 : 0.0;
    } else if (skyMat?.color?.set) {
      skyMat.color.set(skyInfo.horizonHex);
    }
    rig.lastSkyKey = skyInfo.key;
  }

  const isOutdoor = opts.outdoor !== false;
  if (rig.sunGlow) {
    rig.sunGlow.visible = isOutdoor && skyInfo.showSunGlow;
    if (rig.sunGlow.visible) {
      const s = 74 + Math.sin(t * 0.8) * 1.5;
      rig.sunGlow.scale.set(s, s, 1);
      if (rig.sunGlow.material?.color?.setRGB) {
        if (effLighting === "sunset" || effMood === "warm" || skyInfo.theme === "sunset") {
          rig.sunGlow.material.color.setRGB(1.8, 1.35, 0.9);
        } else {
          rig.sunGlow.material.color.setRGB(1.0, 1.0, 1.0);
        }
      }
    }
  }
  if (rig.moonGlow) {
    rig.moonGlow.visible = isOutdoor && Boolean(skyInfo.showMoon);
    if (rig.moonGlow.visible) {
      const ms = 58 + Math.sin(t * 0.45) * 0.8;
      rig.moonGlow.scale.set(ms, ms, 1);
    }
  }
  if (rig.cloudGroup) {
    const showClouds = isOutdoor && skyInfo.showClouds;
    rig.cloudGroup.visible = showClouds;
    if (showClouds) {
      const cloudTheme = skyInfo.cloudTheme || (skyInfo.theme === "sunset" || skyInfo.theme === "overcast" ? skyInfo.theme : "day");
      if (rig.lastCloudTheme !== cloudTheme) {
        const textures = getCloudTextures(THREE, cloudTheme);
        if (textures) {
          for (const c of rig.cloudSprites) {
            c.sprite.material.map = textures[c.variant];
            c.sprite.material.needsUpdate = true;
          }
        }
        rig.lastCloudTheme = cloudTheme;
      }
      for (const c of rig.cloudSprites) {
        const ang = c.baseAngle + t * c.driftSpeed;
        c.sprite.position.set(Math.sin(ang) * c.radius, c.baseY, -Math.cos(ang) * c.radius);
      }
    }
  }

  const fogColor = preset?.skyOverride?.fog ?? mood.fog;
  scene.background = new THREE.Color(fogColor);
  const fogScale = effects.includes("fog-heavy") ? 1.85 : 1.0;
  const baseFogDensity = preset?.fogDensity ?? mood.fogDensity;
  if (!scene.fog) {
    scene.fog = new THREE.FogExp2(fogColor, baseFogDensity * fogScale);
  } else if (scene.fog.isFogExp2) {
    scene.fog.color.setHex(fogColor);
    scene.fog.density = baseFogDensity * fogScale;
  } else if (scene.fog.color?.setHex) {
    scene.fog.color.setHex(fogColor);
  }

  hemi.color.setHex(preset?.hemiSky ?? mood.hemiSky);
  hemi.groundColor.setHex(preset?.hemiGround ?? mood.hemiGround);
  hemi.intensity = preset?.hemiIntensity ?? 0.44;

  if (!preset) {
    ambient.color.setHex(mood.ambient);
    ambient.intensity = mood.ambientIntensity;
    keyLight.color.setHex(mood.keyColor);
    keyLight.intensity = mood.keyIntensity;
    keyLight.position.set(3.5, 6.5, 5.0);
    rimLight.color.setHex(mood.rimColor);
    rimLight.intensity = mood.rimIntensity;
    rimLight.position.set(-4.0, 4.4, -3.5);
    accentLight.color.setHex(mood.accentColor);
    accentLight.intensity = mood.accentIntensity;
    accentLight.position.set(0, 3.0, 2.8);
  } else {
    ambient.color.setHex(preset.ambientColor ?? mood.ambient);
    ambient.intensity = mood.ambientIntensity * (preset.ambientMul ?? 1.0);
    keyLight.color.setHex(preset.keyColor);
    keyLight.position.set(...preset.keyPos);
    rimLight.color.setHex(preset.rimColor);
    rimLight.intensity = preset.rimIntensity;
    if (Array.isArray(preset.rimPos)) {
      rimLight.position.set(...preset.rimPos);
    } else {
      rimLight.position.set(-4.0, 4.4, -3.5);
    }
    accentLight.color.setHex(preset.accentColor);
    if (Array.isArray(preset.accentPos)) {
      accentLight.position.set(...preset.accentPos);
    } else {
      accentLight.position.set(0, 3.0, 2.8);
    }

    let keyMul = 1.0;
    let accentMul = 1.0;
    if (preset.animate === "flicker") {
      const wave = Math.sin(t * 23.0 + seed) * Math.sin(t * 7.3) + Math.cos(t * 41.0) * 0.4;
      keyMul = wave > 0.55 ? 0.3 : 0.88 + 0.12 * Math.sin(t * 13.0);
      accentMul = wave > 0.55 ? 0.25 : 1.0;
    } else if (preset.animate === "candle") {
      const sway = 0.88 + 0.12 * Math.sin(t * 6.4 + seed) + 0.05 * Math.cos(t * 11.7);
      keyMul = sway;
      accentMul = sway;
      accentLight.position.x = Math.sin(t * 4.2) * 0.14;
    } else if (preset.animate === "campfire") {
      const flicker = 1 + 0.10 * Math.sin(t * 11) + 0.06 * Math.sin(t * 23 + 1.3);
      keyMul = flicker;
      accentMul = flicker;
    }
    keyLight.intensity = preset.keyIntensity * keyMul;
    accentLight.intensity = preset.accentIntensity * accentMul;
  }

  // Dynamic lighting effects (disco-lights, lightning)
  if (effects.includes("disco-lights")) {
    const palette = [0xec4899, 0x38bdf8, 0xfacc15, 0x22c55e, 0xa855f7];
    const idxA = Math.floor(t * 3.5) % palette.length;
    const idxB = (idxA + 2) % palette.length;
    rimLight.color.setHex(palette[idxA]);
    rimLight.intensity = 2.6 + Math.sin(t * 9) * 0.6;
    accentLight.color.setHex(palette[idxB]);
    accentLight.intensity = 2.4 + Math.cos(t * 8) * 0.6;
    accentLight.position.x = Math.sin(t * 3.2) * 3.0;
  }
  const hasLightning = effects.includes("lightning");
  const boltState = hasLightning ? evaluateLightningFlash(t, seed) : null;
  if (rig.lightningBolt) {
    rig.lightningBolt.visible = Boolean(boltState?.active);
    if (boltState?.active) {
      const idx = Math.abs(boltState.strikeIndex);
      rig.lightningBolt.position.x = ((idx % 3) - 1) * 1.05;
      rig.lightningBolt.scale.x = idx % 2 === 0 ? 1 : -1;
    }
  }
  if (boltState?.active) {
    keyLight.color.setHex(0xe0f2fe);
    keyLight.intensity = boltState.primary ? 7.2 : 5.4;
    ambient.intensity = boltState.primary ? 2.8 : 2.1;
  }
  if (effects.includes("vignette-pulse")) {
    const pulse = 0.86 + 0.14 * Math.sin(t * 5.0);
    rimLight.intensity *= pulse;
  }
  if (effects.includes("speed-lines")) {
    rimLight.intensity = Math.max(rimLight.intensity, 1.85);
  }

  // Diagonal rain streaks (LineSegments)
  if (rig.rainLines && rig.rainPositions) {
    if (!effects.includes("rain")) {
      rig.rainLines.visible = false;
    } else {
      rig.rainLines.visible = true;
      const rPos = rig.rainPositions;
      const rCount = rPos.length / 6;
      for (let i = 0; i < rCount; i++) {
        const h1 = ((i * 73 + seed * 17) % 100) / 100;
        const h2 = ((i * 37 + seed * 29) % 100) / 100;
        const h3 = ((i * 53 + seed * 13) % 100) / 100;
        const rx = (h1 - 0.5) * 6.4;
        const ry = ((h2 * 6.2 - t * 6.8) % 6.2 + 6.2) % 6.2;
        const rz = (h3 - 0.5) * 5.5 + 0.75;
        rPos[i * 6] = rx;
        rPos[i * 6 + 1] = ry;
        rPos[i * 6 + 2] = rz;
        rPos[i * 6 + 3] = rx - 0.09;
        rPos[i * 6 + 4] = ry - 0.56;
        rPos[i * 6 + 5] = rz;
      }
      rig.rainLines.geometry.attributes.position.needsUpdate = true;
    }
  }

  updateMetaphorEffects(rig, effects, t, seed);

  // Deterministic simultaneous particle layers (up to 3 pools) decoupled from stage geometry
  const activeParticleEffects = [];
  for (const eff of effects) {
    if (rig.metaphorEffects && METAPHOR_EFFECT_NAMES.has(eff)) continue;
    if (PARTICLE_EFFECT_TYPES.has(eff) && !activeParticleEffects.includes(eff)) {
      activeParticleEffects.push(eff);
      if (activeParticleEffects.length >= pools.length) break;
    }
  }
  for (let pIdx = 0; pIdx < pools.length; pIdx++) {
    const pool = pools[pIdx];
    const effectName = activeParticleEffects[pIdx];
    if (!effectName) {
      pool.points.visible = false;
    } else {
      updateParticlePool(pool, effectName, t, seed + pIdx * 17);
    }
  }
}

export function createStage(THREE, scene, stageName = "pedestal", moodName = "calm", lightingName) {
  const geo = buildStageGeometry(THREE, stageName, moodName);
  scene.add(geo.stageGroup);
  const rig = createAtmosphereRig(THREE, scene, moodName, lightingName);
  return {
    ...geo,
    mood: resolveMoodPreset(moodName),
    lightingName: lightingName || null,
    lights: rig.lights,
    rig,
  };
}

export function updateStageLighting(stageInfo, lightingName, t = 0) {
  if (stageInfo?.rig) {
    updateAtmosphere(stageInfo.rig, { lightingName, t });
  }
}

const HANDHELD_RAIL_AMPLITUDES = new Map([
  ["close-up", 0.004],
  ["close-left", 0.004],
  ["close-right", 0.004],
  ["over-shoulder-left", 0.005],
  ["over-shoulder-right", 0.005],
  ["slow-push", 0.002],
]);

export function smootherstep(p) {
  const x = Math.max(0, Math.min(1, Number(p) || 0));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Compute deterministic camera position & target along safe 9:16 rails,
 * with optional dynamic impact punch/shake for `sword_clash` & `cast_spell` (0.40..0.72).
 */
export function evaluateCameraRail(cameraType = "slow-push", railConfig, progress = 0, t = 0, opts = {}) {
  const p = Math.max(0, Math.min(1, progress));
  const ease = smootherstep(p);
  const [bx, by, bz] = railConfig.basePos;
  const [tx, ty, tz] = railConfig.baseTarget;

  let x = bx;
  let y = by;
  let z = bz;
  const targetX = tx;
  const targetY = ty;
  const targetZ = tz;
  const [shakeX, shakeY] = handheldShake(t, HANDHELD_RAIL_AMPLITUDES.get(cameraType) ?? 0);
  const punch = evaluateCameraImpactPunch(opts?.impactActions, t);

  const finalize = (position, target) => {
    if (!punch.active) return { position, target };
    const px = punch.x * 0.068;
    const py = punch.y * 0.05;
    const pz = -punch.zoom * 0.14;
    return {
      position: [position[0] + px, position[1] + py, position[2] + pz],
      target: [target[0] + px * 0.35, target[1] + py * 0.35, target[2]],
    };
  };

  if (MACRO_CAMERA_NAMES.includes(cameraType)) {
    const macro = evaluateMacroCamera(cameraType, railConfig, p, t, opts);
    const fin = finalize(macro.pos, macro.target);
    return { ...fin, fov: macro.fov };
  }

  switch (cameraType) {
    case "pull-back":
      z = bz - 0.55 + ease * 1.15;
      y = by + ease * 0.18;
      break;
    case "orbit": {
      const angle = (ease - 0.5) * 0.65;
      const radius = Math.hypot(bx - tx, bz - tz);
      x = tx + Math.sin(angle) * radius;
      z = tz + Math.cos(angle) * radius;
      break;
    }
    case "jolt": {
      const decay = Math.exp(-p * 7.5);
      x = bx + Math.sin(t * 42) * 0.14 * decay;
      y = by + Math.cos(t * 36) * 0.1 * decay;
      z = bz - ease * 0.4;
      break;
    }
    case "helicopter-flyover": {
      // Aerial helicopter sweep high across city/road with gentle rotor bob
      x = bx - 4.2 + ease * 8.4;
      y = by + 3.1 - ease * 1.15 + Math.sin(t * 2.2) * 0.08;
      z = bz + 2.8 - ease * 5.2;
      return finalize(
        [x, y, z],
        [tx + (ease - 0.5) * 1.6, ty + 0.75, tz - 2.6]
      );
    }
    case "city-pan-in": {
      // Elevated establishing glide descending smoothly into city/welcome sign
      x = bx - 1.6 + ease * 1.6;
      y = by + 2.6 - ease * 2.15;
      z = bz + 4.4 - ease * 4.8;
      return finalize(
        [x, y, z],
        [tx, ty + 0.55 * (1 - ease), tz - 1.2 * (1 - ease)]
      );
    }
    case "wide-establish": {
      // Wide establishing shot showing lived-in place + furniture + full cast
      x = bx + (ease - 0.5) * 0.45;
      y = by + (railConfig?.outdoor ? 0.65 : 0.42);
      z = bz + (railConfig?.widePullback ?? (railConfig?.outdoor ? 4.8 : 1.95)) - ease * 0.35;
      return finalize(
        [x, y, z],
        [tx, ty + 0.25, tz - 0.8]
      );
    }
    case "close-up": {
      // Centered close-up framing upper-body/face above the bottom subtitle lane
      x = bx + (ease - 0.5) * 0.08;
      y = by + 0.04;
      z = bz - 2.28 - ease * 0.22;
      return finalize(
        [x + shakeX, y + shakeY, z],
        [tx, 1.06, 0.52]
      );
    }
    case "close-left": {
      // Tight close-up on left actor's face & upper body above subtitle lane
      x = -0.58 + ease * 0.06;
      y = by + 0.04;
      z = bz - 2.42 - ease * 0.25;
      return finalize(
        [x + shakeX, y + shakeY, z],
        [-0.56, 1.08, 0.48]
      );
    }
    case "close-right": {
      // Tight close-up on right actor's face & upper body above subtitle lane
      x = 0.56 - ease * 0.06;
      y = by + 0.04;
      z = bz - 2.35 - ease * 0.25;
      return finalize(
        [x + shakeX, y + shakeY, z],
        [0.54, 1.08, 0.72]
      );
    }
    case "over-shoulder-left": {
      // Angled 3/4 depth shot from left looking across toward right actor
      x = -1.55 + ease * 0.22;
      y = by + 0.16;
      z = bz - 0.55 - ease * 0.3;
      return finalize(
        [x + shakeX, y + shakeY, z],
        [0.32, 1.18, 0.52]
      );
    }
    case "over-shoulder-right": {
      // Angled 3/4 depth shot from right looking across toward left actor
      x = 1.55 - ease * 0.22;
      y = by + 0.16;
      z = bz - 0.55 - ease * 0.3;
      return finalize(
        [x + shakeX, y + shakeY, z],
        [-0.32, 1.18, 0.52]
      );
    }
    case "explainer-hero": {
      // Medium-Close 3/4 framing (distance ~3.5-3.7, slight 3/4 offset) filling 65-75% of 9:16 frame
      const originY = railConfig?.subjectOrigin?.[1] ?? 0;
      const heroTargetZ = tz + 0.35;
      x = bx + 0.65 - ease * 0.14;
      y = originY + 1.42;
      z = heroTargetZ + 3.65 - ease * 0.22;
      return finalize(
        [x + shakeX, y + shakeY, z],
        [tx, originY + 1.05, heroTargetZ]
      );
    }
    case "static":
      break;
    case "slow-push":
    default:
      z = bz - ease * 0.9;
      y = by - ease * 0.06;
      break;
  }

  return finalize(
    [x + shakeX, y + shakeY, z],
    [targetX, targetY, targetZ]
  );
}
