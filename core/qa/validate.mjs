import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAssetCatalog, verifyAssetLock } from "../assets/catalog-node.mjs";
import {
  FACING_RADIANS,
  lookupCatalogItem,
  resolveCharacterLook,
  resolvePlacement,
} from "../assets/catalog-resolver.mjs";
import {
  evaluateShotInteractions,
  buildShotEndSnapshot,
  normalizeActorSteps,
  resolveShotInputs,
} from "../../styles/3d-diorama/interactions.js";
import {
  VALID_STAGING_PRESETS,
  isArchitecturePropForbiddenOnStage,
  isPropOnRoad,
  nudgePropOffRoad,
  areScenesWorldCompatible,
  suggestCompatibleScene,
} from "../spatial/staging.mjs";
import { getMechanismFootprint } from "../../styles/3d-diorama/explainer-props.js";
import { applyExplainerLayout, VALID_EXPLAINER_LAYOUTS } from "../spatial/explainer-layout.mjs";
import {
  resolveProjectSvgPath,
  validateSvgFile,
  SUBTITLE_LANE_TOP_Y,
} from "./svg-guard.mjs";
import {
  VALID_SVG_OVERLAY_SLOTS,
  VALID_SVG_OVERLAY_MOTIONS,
  evaluateStoryHudState,
} from "../render/story-hud.mjs";
import { VALID_SCREEN_MODES } from "../render/screen-mode.mjs";
import {
  VALID_INSERT_MOTIONS,
  VALID_SVG_ANIM_PROPS,
  VALID_SVG_ANIM_EASINGS,
} from "../render/insert-svg.mjs";
import { VALID_SHOT_EVENT_TYPES } from "../render/shot-events.mjs";
import {
  VALID_SVG_PROP_MOTIONS,
  VALID_SVG_ATTACH_PARTS,
} from "../../styles/2din3dland/svgPropBillboard.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "../..");
const VALID_STYLES = ["2d-sketch", "2d-atmos", "3d-diorama", "2din3dland"];
const VALID_LOOKS = ["standard", "toon-explainer"];
const VALID_MACRO_THEMES = ["power_grid", "water_supply", "internet_network", "generic_town"];
const VALID_MECHANISM_TYPES = [
  "microwave_oven", "cut_potato", "glb_hero",
  "energy_wire", "rotator", "bulb", "switch_cutaway", "transformer_core", "breaker_box",
  "flow_conduit", "rotor_unit", "vessel_tank", "piston_pump", "process_box", "emitter_indicator",
  "sign_board", "counter_board", "bar_compare_3d", "debt_stack_3d",
];
const VALID_MECHANISM_THEMES = ["dark", "light", "green", "red", "gold"];
const NUMERIC_FROM_TO_MECHANISMS = new Set(["counter_board", "debt_stack_3d"]);
const VALID_WIRE_MODES = ["flow", "high_voltage", "overheat", "off"];
const VALID_CONDUIT_MEDIUMS = ["electricity", "water", "blood", "air", "data", "heat"];
const VALID_EMITTER_KINDS = ["bulb", "flame", "signal", "sound"];
const VALID_BULB_STATES = ["off", "blink", "steady", "blow", "idle", "active", "overload"];
const VALID_GLB_MOTIONS = ["none", "chop", "spin", "bob", "press", "open_lid", "tilt_pour"];
const VALID_MECHANISM_SOCKETS = new Set(["in", "out", "top", "center"]);
const VALID_CAMERA_CONTINUITY = ["cut", "glide"];
const VALID_IK_ACTIONS = new Set(["point_at", "grab_hold", "crank_target"]);
const VALID_ERA_ICONS = ["flame", "clock", "wave", "home", "flask", "leaf", "heart", "gear"];
const VALID_FAILURE_KINDS = ["cross", "check"];
const VALID_MAGNIFIER_KINDS = ["molecules", "waves_filter", "cells", "gears", "layers", "particles"];
const is3DLikeStyle = (style) => style === "3d-diorama" || style === "2din3dland";
const VALID_PROVIDERS = ["edge", "elevenlabs", "kokoro", "makham", "thonburian", "omnivoice", "piper", "sapi"];
const SCENES_WITH_BUILTIN_DOOR = new Set([
  "room",
  "bedroom",
  "living_room",
  "kitchen",
  "corridor",
  "haunted_corridor",
  "office",
  "detective_office",
  "hospital_room",
  "elevator_lobby",
  "elevator_interior",
  "hotel_lobby",
  "security_room",
  "food_factory",
  "science_lab",
  "supermarket_aisle",
]);
const BUILTIN_DOOR_FORBIDDEN_PROPS = new Set(["door", "doorframe", "window_frame"]);

function collectOpenDoorTargets(shot) {
  const targets = new Set();
  if (!Array.isArray(shot?.actors)) return targets;
  for (const a of shot.actors) {
    if (!a || typeof a !== "object") continue;
    if (a.action === "open_door" && typeof a.target === "string" && a.target.trim()) {
      targets.add(a.target.trim());
    }
    if (Array.isArray(a.sequence)) {
      for (const st of a.sequence) {
        if (st && st.action === "open_door" && typeof st.target === "string" && st.target.trim()) {
          targets.add(st.target.trim());
        }
      }
    }
  }
  return targets;
}
const VALID_MUSIC_MOODS = ["dread", "hollow", "calm", "playful", "none"];
const VALID_PROP_AT = ["center", "left", "right", "top", "bottom"];
const VALID_LAYERS = ["background", "midground", "foreground"];
const VALID_FACING = Object.keys(FACING_RADIANS);
const VALID_HAIR_STYLES = ["short", "bob", "long", "ponytail", "bun", "spiky", "bald", "wolf_cut", "curtain", "messy_curl", "twin_tails"];
const VALID_ACCESSORY_TYPES = [
  "glasses",
  "cap",
  "backpack",
  "scarf",
  "stethoscope",
  "chef_hat",
  "police_cap",
  "fedora",
  "nurse_cap",
  "mustache",
  "badge",
  "headband",
];
const VALID_LOOK_AT = ["left", "right", "camera"];
const VALID_ENTER_FROM = ["left", "right"];
const VALID_SEAT_SLOTS = ["left", "center", "right"];
const VALID_FACE_STYLES = ["3d", "decal", "bean"];
const VALID_WHIP_PAN_DIRS = ["left", "right", "up", "down"];
const VALID_POV_FRAMES = ["window_home", "window_train", "window_plane"];
const VALID_SFX = ["tick", "pop", "blip", "ding", "chime", "whoosh", "knock", "thud", "footstep", "coin", "sparkle", "stamp", "reveal", "heart", "creak", "sting", "boom"];
const SFX_ALIAS_MAP = {
  bang: "thud",
  slam: "thud",
  crash: "thud",
  hit: "thud",
  swoosh: "whoosh",
  bell: "chime",
  dingdong: "ding",
  step: "footstep",
};
const VALID_TRANSITIONS = ["dip-to-black", "flash", "crossfade", "none"];
const VALID_FX_CARD_TYPES = ["burst", "stars", "splash", "notes", "dust"];
const VALID_FOREGROUND_MODES = ["none", "bush", "leaves", "cart", "railing", "auto"];
const VALID_CROWD_MODES = ["none", "sparse", "market", "street"];
const SEATABLE_TYPES = new Set(["chair", "sofa", "bench", "bed", "hospital_bed"]);
const VEHICLE_TYPES = new Set(["dek_waen_moto", "civic_car", "racing_pickup", "car"]);
const DOOR_TYPES = new Set(["interactive_door", "doorframe"]);
// A roughly six-second shot at the default Thai narration rate has room for ~85 characters.
const LONG_NARRATION_CHARS = 85;
const TELL_DONT_SHOW_RE = /(กะพริบ|ดับ|สั่น|กระแทก|เปิดประตู|ปิดประตู|โผล่|แตก|ระเบิด)/u;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string" && v.trim().length > 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isVec2 = (v) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);
const isVec3 = (v) => Array.isArray(v) && v.length === 3 && isNum(v[0]) && isNum(v[1]) && isNum(v[2]);
const stripAccentMarkers = (s) => String(s ?? "").replace(/\[!|!\]|[\[\]]/gu, "");

function validateVoiceSpec(val, pathLabel, errors) {
  if (typeof val === "string") {
    if (!isStr(val)) {
      errors.push(`${pathLabel}: must be a non-empty voice id string or voice config object.`);
    }
    return;
  }
  if (!isObj(val)) {
    errors.push(`${pathLabel}: must be a non-empty voice id string or voice config object.`);
    return;
  }
  if (!isStr(val.id)) {
    errors.push(`${pathLabel}.id: must be a non-empty string.`);
  }
  if (val.provider !== undefined && (!isStr(val.provider) || !VALID_PROVIDERS.includes(val.provider))) {
    errors.push(`${pathLabel}.provider: invalid "${val.provider}". Allowed: ${VALID_PROVIDERS.join(", ")}`);
  }
  if (val.pitch !== undefined && typeof val.pitch !== "string") {
    errors.push(`${pathLabel}.pitch: must be a string (e.g. "+0Hz").`);
  }
  if (val.edgeRate !== undefined && typeof val.edgeRate !== "string") {
    errors.push(`${pathLabel}.edgeRate: must be a string (e.g. "+0%").`);
  }
  if (val.refAudio !== undefined && !isStr(val.refAudio)) {
    errors.push(`${pathLabel}.refAudio: must be a non-empty string.`);
  }
  if (val.refText !== undefined && !isStr(val.refText)) {
    errors.push(`${pathLabel}.refText: must be a non-empty string.`);
  }
  if (val.instruct !== undefined && !isStr(val.instruct)) {
    errors.push(`${pathLabel}.instruct: must be a non-empty string.`);
  }
  if (val.modelId !== undefined && !isStr(val.modelId)) {
    errors.push(`${pathLabel}.modelId: must be a non-empty string.`);
  }
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function findClosestEnum(val, allowed) {
  if (!val || !Array.isArray(allowed) || allowed.length === 0) return null;
  const v = String(val).trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!v) return null;
  const exact = allowed.find((a) => a.toLowerCase() === v || a.toLowerCase().replace(/[\s-]+/g, "_") === v);
  if (exact) return exact;
  const sub = allowed.find((a) => {
    const al = a.toLowerCase().replace(/[\s-]+/g, "_");
    return al.includes(v) || v.includes(al);
  });
  if (sub) return sub;
  let best = null;
  let bestDist = Infinity;
  for (const a of allowed) {
    const al = a.toLowerCase().replace(/[\s-]+/g, "_");
    const d = editDistance(v, al);
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  const threshold = Math.max(2, Math.floor(Math.max(v.length, (best || "").length) * 0.4));
  return bestDist <= threshold ? best : null;
}

function closestMatch(val, allowed) {
  const hit = findClosestEnum(val, allowed);
  return hit ? ` Did you mean "${hit}"?` : "";
}

/**
 * Load a style's manifest.json from styles/<style>/manifest.json.
 * @param {string} style
 * @param {string} [engineRoot]
 */
export function loadStyleManifest(style, engineRoot = ENGINE_ROOT) {
  const manifestPath = path.join(engineRoot, "styles", style, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing style manifest: ${manifestPath}`);
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

/**
 * Zero-dependency storyboard validator (<50ms).
 * Checks schema structure, duplicate shot keys/ids, and style manifest enums.
 * @param {string|object} input - Path to storyboard.json or parsed object
 * @param {{ engineRoot?: string }} [options]
 */
export function validateStoryboard(input, options = {}) {
  const t0 = performance.now();
  const engineRoot = options.engineRoot || ENGINE_ROOT;
  let projectDir = typeof options.projectDir === "string" && options.projectDir.trim()
    ? path.resolve(options.projectDir)
    : null;
  const errors = [];
  const warnings = [];
  let sb = input;

  if (typeof input === "string") {
    const abs = path.resolve(input);
    projectDir = projectDir || path.dirname(abs);
    if (!fs.existsSync(abs)) {
      return {
        ok: false,
        errors: [`File not found: ${abs}`],
        warnings,
        storyboard: null,
        manifest: null,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
    }
    try {
      sb = JSON.parse(fs.readFileSync(abs, "utf8"));
    } catch (err) {
      return {
        ok: false,
        errors: [`Invalid JSON in ${abs}: ${err.message}`],
        warnings,
        storyboard: null,
        manifest: null,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
    }
  }

  if (!isObj(sb)) {
    return {
      ok: false,
      errors: ["Storyboard root must be a JSON object."],
      warnings,
      storyboard: null,
      manifest: null,
      elapsedMs: +(performance.now() - t0).toFixed(2),
    };
  }

  // 1. meta
  if (!isObj(sb.meta)) {
    errors.push("meta: required object is missing.");
  } else {
    if (!isStr(sb.meta.title)) errors.push("meta.title: must be a non-empty string.");
    if (!Number.isInteger(sb.meta.fps) || sb.meta.fps < 1 || sb.meta.fps > 120) {
      errors.push("meta.fps: must be an integer between 1 and 120.");
    }
    if (!Number.isInteger(sb.meta.width) || sb.meta.width < 120) {
      errors.push("meta.width: must be an integer >= 120.");
    }
    if (!Number.isInteger(sb.meta.height) || sb.meta.height < 120) {
      errors.push("meta.height: must be an integer >= 120.");
    }
  }

  // 2. style & manifest
  let manifest = null;
  if (!VALID_STYLES.includes(sb.style)) {
    errors.push(`style: invalid "${sb.style}". Allowed: ${VALID_STYLES.join(", ")}`);
  } else {
    try {
      manifest = loadStyleManifest(sb.style, engineRoot);
    } catch (err) {
      errors.push(err.message);
    }
  }

  // 2b. look & loop (optional)
  if (sb.look !== undefined) {
    if (typeof sb.look !== "string" || !VALID_LOOKS.includes(sb.look)) {
      errors.push(`look: invalid "${sb.look}".${closestMatch(sb.look, VALID_LOOKS)} Allowed: ${VALID_LOOKS.join(", ")}`);
    }
  }
  if (sb.loop !== undefined && typeof sb.loop !== "boolean") {
    errors.push("loop: must be a boolean.");
  }
  if (sb.macroTheme !== undefined) {
    if (typeof sb.macroTheme !== "string" || !VALID_MACRO_THEMES.includes(sb.macroTheme)) {
      errors.push(`macroTheme: invalid "${sb.macroTheme}".${closestMatch(sb.macroTheme, VALID_MACRO_THEMES)} Allowed: ${VALID_MACRO_THEMES.join(", ")}`);
    }
  }
  const VALID_SUBTITLE_STYLES = ["default", "viral-pop"];
  if (sb.subtitleStyle !== undefined && (typeof sb.subtitleStyle !== "string" || !VALID_SUBTITLE_STYLES.includes(sb.subtitleStyle))) {
    errors.push(`subtitleStyle: invalid "${sb.subtitleStyle}".${closestMatch(sb.subtitleStyle, VALID_SUBTITLE_STYLES)} Allowed: ${VALID_SUBTITLE_STYLES.join(", ")}`);
  }
  const VALID_NARRATIVE_MODES = ["explainer", "story"];
  if (sb.narrativeMode !== undefined && (typeof sb.narrativeMode !== "string" || !VALID_NARRATIVE_MODES.includes(sb.narrativeMode))) {
    errors.push(`narrativeMode: invalid "${sb.narrativeMode}".${closestMatch(sb.narrativeMode, VALID_NARRATIVE_MODES)} Allowed: ${VALID_NARRATIVE_MODES.join(", ")}`);
  }
  const VALID_HUD_MODES = ["default", "clean"];
  if (sb.hudMode !== undefined && (typeof sb.hudMode !== "string" || !VALID_HUD_MODES.includes(sb.hudMode))) {
    errors.push(`hudMode: invalid "${sb.hudMode}".${closestMatch(sb.hudMode, VALID_HUD_MODES)} Allowed: ${VALID_HUD_MODES.join(", ")}`);
  }

  // 3. mood
  if (!isStr(sb.mood)) {
    errors.push("mood: must be a non-empty string.");
  } else if (manifest && Array.isArray(manifest.moods) && !manifest.moods.includes(sb.mood)) {
    errors.push(`mood: "${sb.mood}" is not valid for style "${sb.style}".${closestMatch(sb.mood, manifest.moods)} Allowed: ${manifest.moods.join(", ")}`);
  }

  // 4. voice
  if (!isObj(sb.voice)) {
    errors.push("voice: required object is missing.");
  } else {
    if (!VALID_PROVIDERS.includes(sb.voice.provider)) {
      errors.push(`voice.provider: invalid "${sb.voice.provider}". Allowed: ${VALID_PROVIDERS.join(", ")}`);
    }
    if (!isStr(sb.voice.id)) {
      errors.push("voice.id: must be a non-empty string (e.g. \"th-TH-NiwatNeural\").");
    }
    if (sb.voice.rateCharsPerSec !== undefined && (!isNum(sb.voice.rateCharsPerSec) || sb.voice.rateCharsPerSec < 0 || sb.voice.rateCharsPerSec > 40)) {
      errors.push("voice.rateCharsPerSec: must be a number between 0 and 40.");
    }
    if (sb.voice.pitch !== undefined && typeof sb.voice.pitch !== "string") {
      errors.push("voice.pitch: must be a string (e.g. \"+0Hz\").");
    }
    if (sb.voice.edgeRate !== undefined && typeof sb.voice.edgeRate !== "string") {
      errors.push("voice.edgeRate: must be a string (e.g. \"+0%\").");
    }
    if (sb.voice.instruct !== undefined && !isStr(sb.voice.instruct)) {
      errors.push("voice.instruct: must be a non-empty string.");
    }
    if (sb.voice.modelId !== undefined && !isStr(sb.voice.modelId)) {
      errors.push("voice.modelId: must be a non-empty string.");
    }
    if (sb.voice.cast !== undefined) {
      if (!isObj(sb.voice.cast)) {
        errors.push("voice.cast: must be an object mapping speaker ID -> voice id or config.");
      } else {
        const narratorProvider = isStr(sb.voice.provider) ? sb.voice.provider : "";
        const narratorId = isStr(sb.voice.id) ? sb.voice.id.trim() : "";
        const narratorPitch = typeof sb.voice.pitch === "string" && sb.voice.pitch.trim() ? sb.voice.pitch.trim() : "+0Hz";
        for (const [spk, entry] of Object.entries(sb.voice.cast)) {
          if (!isStr(spk)) {
            errors.push("voice.cast: speaker ID keys must be non-empty strings.");
            continue;
          }
          validateVoiceSpec(entry, `voice.cast.${spk}`, errors);
          const entryId = isStr(entry) ? entry.trim() : (isObj(entry) && isStr(entry.id) ? entry.id.trim() : "");
          const entryProvider = isObj(entry) && isStr(entry.provider) ? entry.provider : narratorProvider;
          const entryPitch = isObj(entry) && typeof entry.pitch === "string" && entry.pitch.trim() ? entry.pitch.trim() : "+0Hz";
          if (narratorId && entryId && entryId === narratorId && entryPitch === narratorPitch && entryProvider === narratorProvider) {
            warnings.push(
              `voice.cast.${spk}: [speaker-same-voice-as-narrator] speaker "${spk}" duplicates narrator voice (${entryId}, ${entryPitch}); character speech may sound identical to narration.`
            );
          }
        }
      }
    }
  }

  // 5. music (optional)
  if (sb.music !== undefined) {
    if (!isObj(sb.music)) {
      errors.push("music: must be an object.");
    } else {
      if (sb.music.mood !== undefined && !VALID_MUSIC_MOODS.includes(sb.music.mood)) {
        errors.push(`music.mood: invalid "${sb.music.mood}". Allowed: ${VALID_MUSIC_MOODS.join(", ")}`);
      }
      if (sb.music.level !== undefined && (!isNum(sb.music.level) || sb.music.level < 0 || sb.music.level > 1)) {
        errors.push("music.level: must be a number between 0 and 1.");
      }
      if (sb.music.hushPauseSec !== undefined && (!isNum(sb.music.hushPauseSec) || sb.music.hushPauseSec < 0)) {
        errors.push("music.hushPauseSec: must be a non-negative number.");
      }
    }
  }

  // 5b. seed, cast, assetLock (optional, catalog-backed)
  let catalog = null;
  try {
    catalog = loadAssetCatalog(engineRoot);
  } catch (err) {
    warnings.push(`Asset catalog not loaded: ${err.message}`);
  }

  if (sb.seed !== undefined && !Number.isInteger(sb.seed)) {
    errors.push("seed: must be an integer.");
  }

  if (sb.cast !== undefined) {
    if (!isObj(sb.cast)) {
      errors.push("cast: must be an object mapping alias -> character definition.");
    } else {
      for (const [alias, def] of Object.entries(sb.cast)) {
        const cp = `cast.${alias}`;
        if (!isObj(def) || !isStr(def.character)) {
          errors.push(`${cp}: must be an object with non-empty "character" id.`);
          continue;
        }
        if (def.hair !== undefined) {
          if (!isObj(def.hair) || (def.hair.style && !VALID_HAIR_STYLES.includes(def.hair.style))) {
            errors.push(`${cp}.hair: invalid hair style. Allowed: ${VALID_HAIR_STYLES.join(", ")}`);
          } else if (def.hair.glb !== undefined && !isStr(def.hair.glb)) {
            errors.push(`${cp}.hair.glb: must be a non-empty path or URL string.`);
          }
        }
        if (def.accessories !== undefined) {
          if (!Array.isArray(def.accessories)) {
            errors.push(`${cp}.accessories: must be an array.`);
          } else {
            def.accessories.forEach((acc, ai) => {
              if (!isObj(acc) || !VALID_ACCESSORY_TYPES.includes(acc.type)) {
                errors.push(`${cp}.accessories[${ai}].type: invalid. Allowed: ${VALID_ACCESSORY_TYPES.join(", ")}`);
              }
            });
          }
        }
        if (catalog) {
          const res = resolveCharacterLook(catalog, { cast: alias }, sb.cast);
          for (const e of res.errors) errors.push(`${cp}: ${e}`);
        }
      }
    }
  }

  if (sb.assetLock !== undefined) {
    if (!isObj(sb.assetLock) || !isStr(sb.assetLock.catalogVersion) || !isObj(sb.assetLock.assets)) {
      errors.push("assetLock: must have non-empty catalogVersion string and assets object.");
    } else if (catalog) {
      for (const e of verifyAssetLock(sb, catalog)) {
        errors.push(e);
      }
    }
  }

  // 6. shots
  if (!Array.isArray(sb.shots) || sb.shots.length === 0) {
    errors.push("shots: must be a non-empty array.");
  } else {
    const seenKeys = new Map();
    const seenIds = new Map();
    let prevShotCtx = null;

    sb.shots.forEach((shot, idx) => {
      const p = `shots[${idx}]`;
      if (!isObj(shot)) {
        errors.push(`${p}: must be an object.`);
        return;
      }

      if (!isStr(shot.id)) {
        errors.push(`${p}.id: must be a non-empty string.`);
      } else if (seenIds.has(shot.id)) {
        errors.push(`${p}.id: duplicate id "${shot.id}" (first seen at shots[${seenIds.get(shot.id)}]).`);
      } else {
        seenIds.set(shot.id, idx);
      }

      if (!isStr(shot.key)) {
        errors.push(`${p}.key: must be a non-empty string.`);
      } else if (seenKeys.has(shot.key)) {
        errors.push(`${p}.key: duplicate key "${shot.key}" (first seen at shots[${seenKeys.get(shot.key)}]).`);
      } else {
        seenKeys.set(shot.key, idx);
      }

      const isV2Shot =
        sb.version === 2 ||
        shot.montage !== undefined ||
        shot.silent !== undefined ||
        shot.sec !== undefined ||
        shot.vfxOverlay !== undefined ||
        isObj(shot.crowd);
      const isSilentShot =
        isV2Shot &&
        (shot.silent === true || shot.t === "" || shot.t === undefined);
      const hasDisplayText = isStr(shot.t) && isStr(stripAccentMarkers(shot.t));
      const hasBeatText = isStr(shot.text) && isStr(stripAccentMarkers(shot.text));

      if (!isSilentShot && !hasDisplayText) {
        errors.push(`${p}.t: must be a non-empty display text string.`);
      } else if (isSilentShot && shot.t !== undefined && typeof shot.t !== "string") {
        errors.push(`${p}.t: must be a string.`);
      }
      if (shot.say !== undefined && typeof shot.say !== "string") {
        errors.push(`${p}.say: must be a string.`);
      }
      if (shot.speaker !== undefined && !isStr(shot.speaker)) {
        errors.push(`${p}.speaker: must be a non-empty string.`);
      } else if (isV2Shot && isStr(shot.speaker) && !hasDisplayText && !hasBeatText && !isStr(shot.say)) {
        errors.push(`${p}.speaker: requires non-empty text (shot.t or shot.text).`);
      }
      if (shot.speakerLabel !== undefined && !isStr(shot.speakerLabel)) {
        errors.push(`${p}.speakerLabel: must be a non-empty string.`);
      }
      if (shot.voice !== undefined) {
        validateVoiceSpec(shot.voice, `${p}.voice`, errors);
      }
      const narration = typeof shot.say === "string" ? shot.say : shot.t;
      if (isStr(narration)) {
        const length = [...stripAccentMarkers(narration).replace(/\s/gu, "")].length;
        if (length > LONG_NARRATION_CHARS) {
          warnings.push(`${p} (${shot.id || "?"}): narration has ${length} characters. Split it into shorter beats with a visual change for each.`);
        }
      }
      if (shot.pause !== undefined && (!isNum(shot.pause) || shot.pause < 0 || shot.pause > 30)) {
        errors.push(`${p}.pause: must be a number between 0 and 30.`);
      }

      const enforceV2BaseMode = sb.version === 2 || shot.montage !== undefined;
      const hasScene = isStr(shot.scene);
      const hasMontage = shot.montage !== undefined;
      const hasInsertSvg = isStr(shot.insertSvg);
      if (enforceV2BaseMode) {
        const activeModes = [];
        if (hasScene) activeModes.push("scene");
        if (hasMontage) activeModes.push("montage");
        if (hasInsertSvg) activeModes.push("insertSvg");
        if (activeModes.length === 0) {
          errors.push(`${p}: must specify exactly one base mode ("scene", "montage", or "insertSvg").`);
        } else if (activeModes.length > 1) {
          errors.push(`${p}: base modes are mutually exclusive (${activeModes.join(", ")}); specify only one of "scene", "montage", or "insertSvg".`);
        }
        if (hasScene && manifest && Array.isArray(manifest.scenes) && !manifest.scenes.includes(shot.scene)) {
          errors.push(`${p}.scene: "${shot.scene}" is not valid for style "${sb.style}".${closestMatch(shot.scene, manifest.scenes)} Allowed: ${manifest.scenes.join(", ")}`);
        }
      } else if (!hasScene) {
        errors.push(`${p}.scene: must be a non-empty string.`);
      } else if (manifest && Array.isArray(manifest.scenes) && !manifest.scenes.includes(shot.scene)) {
        errors.push(`${p}.scene: "${shot.scene}" is not valid for style "${sb.style}".${closestMatch(shot.scene, manifest.scenes)} Allowed: ${manifest.scenes.join(", ")}`);
      }

      const cam = shot.camera ?? "static";
      if (!isStr(cam)) {
        errors.push(`${p}.camera: must be a non-empty string.`);
      } else if (manifest && Array.isArray(manifest.cameras) && !manifest.cameras.includes(cam)) {
        errors.push(`${p}.camera: "${cam}" is not valid for style "${sb.style}".${closestMatch(cam, manifest.cameras)} Allowed: ${manifest.cameras.join(", ")}`);
      }

      if (shot.slowPush !== undefined && typeof shot.slowPush !== "boolean") {
        errors.push(`${p}.slowPush: must be a boolean.`);
      }
      if (shot.twist !== undefined && typeof shot.twist !== "boolean") {
        errors.push(`${p}.twist: must be a boolean.`);
      }

      if (shot.cameraContinuity !== undefined && !VALID_CAMERA_CONTINUITY.includes(shot.cameraContinuity)) {
        errors.push(`${p}.cameraContinuity: invalid "${shot.cameraContinuity}".${closestMatch(shot.cameraContinuity, VALID_CAMERA_CONTINUITY)} Allowed: ${VALID_CAMERA_CONTINUITY.join(", ")}`);
      }

      if (shot.reactionLeadFrames !== undefined && (!Number.isInteger(shot.reactionLeadFrames) || shot.reactionLeadFrames < 0 || shot.reactionLeadFrames > 3)) {
        errors.push(`${p}.reactionLeadFrames: must be an integer between 0 and 3.`);
      }
      if (shot.rollDeg !== undefined && (!isNum(shot.rollDeg) || shot.rollDeg < -15 || shot.rollDeg > 15)) {
        errors.push(`${p}.rollDeg: must be a finite number between -15 and 15.`);
      }
      if (shot.dofStrength !== undefined && (!isNum(shot.dofStrength) || shot.dofStrength < 0 || shot.dofStrength > 2)) {
        errors.push(`${p}.dofStrength: must be a finite number between 0 and 2.`);
      }
      if (shot.focusActor !== undefined && !isStr(shot.focusActor)) {
        errors.push(`${p}.focusActor: must be a non-empty string.`);
      }

      if (shot.whipPan !== undefined) {
        if (!isObj(shot.whipPan)) {
          errors.push(`${p}.whipPan: must be an object.`);
        } else {
          if (shot.whipPan.dir !== undefined && !VALID_WHIP_PAN_DIRS.includes(shot.whipPan.dir)) {
            errors.push(`${p}.whipPan.dir: invalid "${shot.whipPan.dir}".${closestMatch(shot.whipPan.dir, VALID_WHIP_PAN_DIRS)} Allowed: ${VALID_WHIP_PAN_DIRS.join(", ")}`);
          }
          if (shot.whipPan.at !== undefined && (!isNum(shot.whipPan.at) || shot.whipPan.at < 0 || shot.whipPan.at > 1)) {
            errors.push(`${p}.whipPan.at: must be a finite number in [0, 1].`);
          }
          if (shot.whipPan.durFrames !== undefined && (!Number.isInteger(shot.whipPan.durFrames) || shot.whipPan.durFrames < 1 || shot.whipPan.durFrames > 60)) {
            errors.push(`${p}.whipPan.durFrames: must be an integer between 1 and 60.`);
          }
          if (shot.whipPan.strength !== undefined && (!isNum(shot.whipPan.strength) || shot.whipPan.strength <= 0 || shot.whipPan.strength > 3)) {
            errors.push(`${p}.whipPan.strength: must be a finite number > 0 and <= 3.`);
          }
        }
      }

      if (shot.pose !== undefined) {
        if (!isStr(shot.pose)) {
          errors.push(`${p}.pose: must be a non-empty string.`);
        } else if (manifest && Array.isArray(manifest.poses) && !manifest.poses.includes(shot.pose)) {
          errors.push(`${p}.pose: "${shot.pose}" is not valid for style "${sb.style}".${closestMatch(shot.pose, manifest.poses)} Allowed: ${manifest.poses.join(", ")}`);
        }
      }

      if (shot.staging !== undefined) {
        if (!isStr(shot.staging) || !VALID_STAGING_PRESETS.includes(shot.staging)) {
          errors.push(`${p}.staging: "${shot.staging}" is not valid.${closestMatch(shot.staging, VALID_STAGING_PRESETS)} Allowed: ${VALID_STAGING_PRESETS.join(", ")}`);
        }
      }

      if (shot.lighting !== undefined) {
        if (!isStr(shot.lighting)) {
          errors.push(`${p}.lighting: must be a non-empty string.`);
        } else if (manifest && Array.isArray(manifest.lighting) && !manifest.lighting.includes(shot.lighting)) {
          errors.push(`${p}.lighting: "${shot.lighting}" is not valid for style "${sb.style}".${closestMatch(shot.lighting, manifest.lighting)} Allowed: ${manifest.lighting.join(", ")}`);
        }
      }

      if (shot.mood !== undefined) {
        if (!isStr(shot.mood)) {
          errors.push(`${p}.mood: must be a non-empty string.`);
        } else if (manifest && Array.isArray(manifest.moods) && !manifest.moods.includes(shot.mood)) {
          errors.push(`${p}.mood: "${shot.mood}" is not valid for style "${sb.style}".${closestMatch(shot.mood, manifest.moods)} Allowed: ${manifest.moods.join(", ")}`);
        }
      }

      if (shot.sfx !== undefined) {
        const checkSfxSpec = (spec, label) => {
          if (!isStr(spec)) {
            errors.push(`${label}: must be a non-empty string.`);
            return;
          }
          const sfxBase = spec.split("|")[0].split("@")[0].trim();
          if (!VALID_SFX.includes(sfxBase)) {
            const alias = SFX_ALIAS_MAP[sfxBase];
            const hint = alias ? ` Did you mean "${alias}"?` : closestMatch(sfxBase, VALID_SFX);
            errors.push(`${label}: "${spec}" is not a valid sfx.${hint} Allowed: ${VALID_SFX.join(", ")}`);
          }
        };
        if (Array.isArray(shot.sfx)) {
          if (shot.sfx.length === 0) {
            errors.push(`${p}.sfx: must be a non-empty string or array of sfx strings.`);
          } else {
            shot.sfx.forEach((spec, si) => checkSfxSpec(spec, `${p}.sfx[${si}]`));
          }
        } else {
          checkSfxSpec(shot.sfx, `${p}.sfx`);
        }
      }

      if (idx >= 1) {
        const prevShot = sb.shots[idx - 1];
        if (
          isObj(prevShot) &&
          isStr(prevShot.scene) &&
          isStr(shot.scene) &&
          prevShot.scene !== shot.scene &&
          shot.transition !== "crossfade" &&
          shot.transition !== "dip-to-black" &&
          !areScenesWorldCompatible(prevShot.scene, shot.scene)
        ) {
          const suggested = suggestCompatibleScene(prevShot.scene, shot.scene);
          warnings.push(
            `${p}.scene: "${prevShot.scene}" -> "${shot.scene}" jumps across incompatible location worlds without transition "crossfade"/"dip-to-black". Suggested compatible scene: "${suggested}".`
          );
        }
      }

      if (shot.effects !== undefined) {
        if (!Array.isArray(shot.effects)) {
          errors.push(`${p}.effects: must be an array of effect names.`);
        } else {
          shot.effects.forEach((ef, ei) => {
            if (!isStr(ef)) {
              errors.push(`${p}.effects[${ei}]: must be a non-empty string.`);
            } else if (manifest && Array.isArray(manifest.effects) && !manifest.effects.includes(ef)) {
              errors.push(`${p}.effects[${ei}]: "${ef}" is not valid for style "${sb.style}".${closestMatch(ef, manifest.effects)} Allowed: ${manifest.effects.join(", ")}`);
            }
          });
        }
      }

      if (shot.chips !== undefined) {
        if (!Array.isArray(shot.chips)) {
          errors.push(`${p}.chips: must be an array of chip strings or objects.`);
        } else {
          shot.chips.forEach((chip, ci) => {
            if (!isStr(chip) && (!isObj(chip) || !isStr(chip.text))) {
              errors.push(`${p}.chips[${ci}]: must be a non-empty string or object with non-empty "text".`);
            }
          });
        }
      }

      if (shot.counter !== undefined) {
        if (!isObj(shot.counter) || !isNum(shot.counter.to)) {
          errors.push(`${p}.counter: must be an object with numeric "to".`);
        }
      }

      if (shot.transition !== undefined && !VALID_TRANSITIONS.includes(shot.transition)) {
        errors.push(`${p}.transition: invalid "${shot.transition}".${closestMatch(shot.transition, VALID_TRANSITIONS)} Allowed: ${VALID_TRANSITIONS.join(", ")}`);
      }

      if (shot.foreground !== undefined) {
        const isAssetForeground =
          isStr(shot.foreground) &&
          isObj(sb.assets) &&
          Object.prototype.hasOwnProperty.call(sb.assets, shot.foreground);
        if (!VALID_FOREGROUND_MODES.includes(shot.foreground) && !isAssetForeground) {
          errors.push(`${p}.foreground: invalid "${shot.foreground}".${closestMatch(shot.foreground, VALID_FOREGROUND_MODES)} Allowed: ${VALID_FOREGROUND_MODES.join(", ")}`);
        }
      }

      if (shot.crowd !== undefined) {
        if (isObj(shot.crowd)) {
          if (!Number.isInteger(shot.crowd.n) || shot.crowd.n < 10 || shot.crowd.n > 300) {
            errors.push(`${p}.crowd.n: must be an integer between 10 and 300.`);
          }
        } else if (!VALID_CROWD_MODES.includes(shot.crowd)) {
          errors.push(`${p}.crowd: invalid "${shot.crowd}".${closestMatch(shot.crowd, VALID_CROWD_MODES)} Allowed: ${VALID_CROWD_MODES.join(", ")}`);
        }
      }

      if (shot.titleStamp !== undefined) {
        const tp = `${p}.titleStamp`;
        if (!isObj(shot.titleStamp)) {
          errors.push(`${tp}: must be an object.`);
        } else {
          const ts = shot.titleStamp;
          if (!isStr(ts.text)) {
            errors.push(`${tp}.text: must be a non-empty string.`);
          }
          if (ts.prefix !== undefined && typeof ts.prefix !== "string") {
            errors.push(`${tp}.prefix: must be a string.`);
          }
          if (ts.at !== undefined && (!isNum(ts.at) || ts.at < 0 || ts.at > 1)) {
            errors.push(`${tp}.at: must be a finite number in [0, 1].`);
          }
          if (ts.duration !== undefined && (!isNum(ts.duration) || ts.duration < 0 || ts.duration > 1)) {
            errors.push(`${tp}.duration: must be a finite number in [0, 1].`);
          }
          if (ts.color !== undefined && !isStr(ts.color)) {
            errors.push(`${tp}.color: must be a non-empty string.`);
          }
          if (ts.y !== undefined) {
            if (!isNum(ts.y)) {
              errors.push(`${tp}.y: must be a finite number.`);
            } else if (ts.y < 180 || ts.y > 1300) {
              warnings.push(`${tp}.y: ${ts.y} is outside 9:16 safe overlay band [180, 1300] and will be clamped.`);
            }
          }
        }
      }

      if (shot.meters !== undefined) {
        if (!Array.isArray(shot.meters)) {
          errors.push(`${p}.meters: must be an array.`);
        } else {
          shot.meters.forEach((m, mi) => {
            const mp = `${p}.meters[${mi}]`;
            if (!isObj(m)) {
              errors.push(`${mp}: must be an object.`);
              return;
            }
            if (!isStr(m.label)) {
              errors.push(`${mp}.label: must be a non-empty string.`);
            }
            if (!isNum(m.value) || m.value < 0 || m.value > 1) {
              errors.push(`${mp}.value: must be a finite number in [0, 1].`);
            }
            if (m.to !== undefined && (!isNum(m.to) || m.to < 0 || m.to > 1)) {
              errors.push(`${mp}.to: must be a finite number in [0, 1].`);
            }
            if (m.segments !== undefined && (!Number.isInteger(m.segments) || m.segments < 4 || m.segments > 16)) {
              errors.push(`${mp}.segments: must be an integer between 4 and 16.`);
            }
            if (m.color !== undefined && !isStr(m.color)) {
              errors.push(`${mp}.color: must be a non-empty string.`);
            }
            if (m.at !== undefined && (!isNum(m.at) || m.at < 0 || m.at > 1)) {
              errors.push(`${mp}.at: must be a finite number in [0, 1].`);
            }
          });
        }
      }

      if (shot.callouts !== undefined) {
        if (!Array.isArray(shot.callouts)) {
          errors.push(`${p}.callouts: must be an array.`);
        } else {
          shot.callouts.forEach((c, ci) => {
            const cp = `${p}.callouts[${ci}]`;
            if (!isObj(c)) {
              errors.push(`${cp}: must be an object.`);
              return;
            }
            if (!isStr(c.text)) {
              errors.push(`${cp}.text: must be a non-empty string.`);
            }
            if (c.worldPos !== undefined && !isVec3(c.worldPos)) {
              errors.push(`${cp}.worldPos: must be a [x, y, z] triple of finite numbers.`);
            }
            if (c.screenPos !== undefined && (!isVec2(c.screenPos) || c.screenPos[0] < 0 || c.screenPos[0] > 1 || c.screenPos[1] < 0 || c.screenPos[1] > 1)) {
              errors.push(`${cp}.screenPos: must be a normalized [nx, ny] pair in [0, 1].`);
            }
            if (c.color !== undefined && !isStr(c.color)) {
              errors.push(`${cp}.color: must be a non-empty string.`);
            }
            if (c.at !== undefined && (!isNum(c.at) || c.at < 0 || c.at > 1)) {
              errors.push(`${cp}.at: must be a finite number in [0, 1].`);
            }
            if (c.duration !== undefined && (!isNum(c.duration) || c.duration < 0 || c.duration > 1)) {
              errors.push(`${cp}.duration: must be a finite number in [0, 1].`);
            }
          });
        }
      }

      if (shot.eraBadge !== undefined) {
        const ep = `${p}.eraBadge`;
        if (!isObj(shot.eraBadge)) {
          errors.push(`${ep}: must be an object.`);
        } else {
          const eb = shot.eraBadge;
          if (!isStr(eb.text)) errors.push(`${ep}.text: must be a non-empty string.`);
          if (eb.icon !== undefined && (!isStr(eb.icon) || !VALID_ERA_ICONS.includes(eb.icon))) {
            errors.push(`${ep}.icon: invalid "${eb.icon}".${closestMatch(eb.icon, VALID_ERA_ICONS)} Allowed: ${VALID_ERA_ICONS.join(", ")}`);
          }
          if (eb.color !== undefined && !isStr(eb.color)) errors.push(`${ep}.color: must be a non-empty string.`);
        }
      }

      if (shot.failureMark !== undefined) {
        const fp = `${p}.failureMark`;
        if (!isObj(shot.failureMark)) {
          errors.push(`${fp}: must be an object.`);
        } else {
          const fm = shot.failureMark;
          if (fm.kind !== undefined && (!isStr(fm.kind) || !VALID_FAILURE_KINDS.includes(fm.kind))) {
            errors.push(`${fp}.kind: invalid "${fm.kind}".${closestMatch(fm.kind, VALID_FAILURE_KINDS)} Allowed: ${VALID_FAILURE_KINDS.join(", ")}`);
          }
          if (fm.at !== undefined && (!isNum(fm.at) || fm.at < 0 || fm.at > 1)) {
            errors.push(`${fp}.at: must be a finite number in [0, 1].`);
          }
          if (fm.duration !== undefined && (!isNum(fm.duration) || fm.duration < 0 || fm.duration > 1)) {
            errors.push(`${fp}.duration: must be a finite number in [0, 1].`);
          }
          if (fm.worldPos !== undefined && !isVec3(fm.worldPos)) {
            errors.push(`${fp}.worldPos: must be a [x, y, z] triple of finite numbers.`);
          }
          if (fm.screenPos !== undefined && (!isVec2(fm.screenPos) || fm.screenPos[0] < 0 || fm.screenPos[0] > 1 || fm.screenPos[1] < 0 || fm.screenPos[1] > 1)) {
            errors.push(`${fp}.screenPos: must be a normalized [nx, ny] pair in [0, 1].`);
          }
          if (fm.label !== undefined && typeof fm.label !== "string") {
            errors.push(`${fp}.label: must be a string.`);
          }
        }
      }

      if (shot.crossOutTag !== undefined) {
        const xp = `${p}.crossOutTag`;
        if (!isObj(shot.crossOutTag)) {
          errors.push(`${xp}: must be an object.`);
        } else {
          const ct = shot.crossOutTag;
          if (!isStr(ct.wrong)) errors.push(`${xp}.wrong: must be a non-empty string.`);
          if (!isStr(ct.right)) errors.push(`${xp}.right: must be a non-empty string.`);
          for (const f of ["at", "duration", "crossAt"]) {
            if (ct[f] !== undefined && (!isNum(ct[f]) || ct[f] < 0 || ct[f] > 1)) {
              errors.push(`${xp}.${f}: must be a finite number in [0, 1].`);
            }
          }
          if (ct.y !== undefined && !isNum(ct.y)) errors.push(`${xp}.y: must be a finite number.`);
        }
      }

      if (shot.magnifierBubble !== undefined) {
        const mp = `${p}.magnifierBubble`;
        if (!isObj(shot.magnifierBubble)) {
          errors.push(`${mp}: must be an object.`);
        } else {
          const mb = shot.magnifierBubble;
          if (!isStr(mb.label)) errors.push(`${mp}.label: must be a non-empty string.`);
          if (mb.sublabel !== undefined && typeof mb.sublabel !== "string") {
            errors.push(`${mp}.sublabel: must be a string.`);
          }
          if (mb.kind !== undefined && (!isStr(mb.kind) || !VALID_MAGNIFIER_KINDS.includes(mb.kind))) {
            errors.push(`${mp}.kind: invalid "${mb.kind}".${closestMatch(mb.kind, VALID_MAGNIFIER_KINDS)} Allowed: ${VALID_MAGNIFIER_KINDS.join(", ")}`);
          }
          if (mb.counterFrom !== undefined && !isNum(mb.counterFrom)) {
            errors.push(`${mp}.counterFrom: must be a finite number.`);
          }
          if (mb.counterTo !== undefined && !isNum(mb.counterTo)) {
            errors.push(`${mp}.counterTo: must be a finite number.`);
          }
          if (mb.counterUnit !== undefined && typeof mb.counterUnit !== "string") {
            errors.push(`${mp}.counterUnit: must be a string.`);
          }
          if (mb.at !== undefined && (!isNum(mb.at) || mb.at < 0 || mb.at > 1)) {
            errors.push(`${mp}.at: must be a finite number in [0, 1].`);
          }
          if (mb.duration !== undefined && (!isNum(mb.duration) || mb.duration < 0 || mb.duration > 1)) {
            errors.push(`${mp}.duration: must be a finite number in [0, 1].`);
          }
          if (mb.worldPos !== undefined && !isVec3(mb.worldPos)) {
            errors.push(`${mp}.worldPos: must be a [x, y, z] triple of finite numbers.`);
          }
          if (mb.screenPos !== undefined && (!isVec2(mb.screenPos) || mb.screenPos[0] < 0 || mb.screenPos[0] > 1 || mb.screenPos[1] < 0 || mb.screenPos[1] > 1)) {
            errors.push(`${mp}.screenPos: must be a normalized [nx, ny] pair in [0, 1].`);
          }
        }
      }

      if (shot.compareCard !== undefined) {
        const cp = `${p}.compareCard`;
        if (!isObj(shot.compareCard)) {
          errors.push(`${cp}: must be an object.`);
        } else {
          const cc = shot.compareCard;
          for (const k of ["leftLabel", "leftValue", "rightLabel", "rightValue"]) {
            if (!isStr(cc[k])) errors.push(`${cp}.${k}: must be a non-empty string.`);
          }
          if (cc.ratio !== undefined && (!isNum(cc.ratio) || cc.ratio < 0.1 || cc.ratio > 1)) {
            errors.push(`${cp}.ratio: must be a finite number in [0.1, 1].`);
          }
          if (cc.at !== undefined && (!isNum(cc.at) || cc.at < 0 || cc.at > 1)) {
            errors.push(`${cp}.at: must be a finite number in [0, 1].`);
          }
          if (cc.duration !== undefined && (!isNum(cc.duration) || cc.duration < 0 || cc.duration > 1)) {
            errors.push(`${cp}.duration: must be a finite number in [0, 1].`);
          }
          if (cc.color !== undefined && !isStr(cc.color)) {
            errors.push(`${cp}.color: must be a non-empty string.`);
          }
        }
      }

      if (shot.contextHud !== undefined) {
        const chp = `${p}.contextHud`;
        if (!isObj(shot.contextHud)) {
          errors.push(`${chp}: must be an object.`);
        } else {
          const ch = shot.contextHud;
          for (const k of ["badge", "badgeColor", "time", "location"]) {
            if (ch[k] !== undefined && !isStr(ch[k])) {
              errors.push(`${chp}.${k}: must be a non-empty string.`);
            }
          }
        }
      }

      if (shot.factToast !== undefined) {
        const ftp = `${p}.factToast`;
        if (!isObj(shot.factToast)) {
          errors.push(`${ftp}: must be an object.`);
        } else {
          const ft = shot.factToast;
          if (!isStr(ft.tag)) errors.push(`${ftp}.tag: must be a non-empty string.`);
          if (ft.tagColor !== undefined && !isStr(ft.tagColor)) errors.push(`${ftp}.tagColor: must be a non-empty string.`);
          if (!isStr(ft.headline)) errors.push(`${ftp}.headline: must be a non-empty string.`);
          if (ft.source !== undefined && typeof ft.source !== "string") errors.push(`${ftp}.source: must be a string.`);
          if (ft.at !== undefined && (!isNum(ft.at) || ft.at < 0 || ft.at > 1)) {
            errors.push(`${ftp}.at: must be a finite number in [0, 1].`);
          }
          if (ft.duration !== undefined && (!isNum(ft.duration) || ft.duration < 0 || ft.duration > 1)) {
            errors.push(`${ftp}.duration: must be a finite number in [0, 1].`);
          }
        }
      }

      if (shot.statCard !== undefined) {
        const scp = `${p}.statCard`;
        if (!isObj(shot.statCard)) {
          errors.push(`${scp}: must be an object.`);
        } else {
          const sc = shot.statCard;
          if (!isStr(sc.title)) errors.push(`${scp}.title: must be a non-empty string.`);
          if (sc.valueFrom !== undefined && !isNum(sc.valueFrom)) errors.push(`${scp}.valueFrom: must be a finite number.`);
          if (sc.valueTo !== undefined && !isNum(sc.valueTo)) errors.push(`${scp}.valueTo: must be a finite number.`);
          for (const k of ["prefix", "suffix", "valueText", "subtitle", "source"]) {
            if (sc[k] !== undefined && typeof sc[k] !== "string") {
              errors.push(`${scp}.${k}: must be a string.`);
            }
          }
          if (sc.accentColor !== undefined && !isStr(sc.accentColor)) errors.push(`${scp}.accentColor: must be a non-empty string.`);
          if (sc.at !== undefined && (!isNum(sc.at) || sc.at < 0 || sc.at > 1)) {
            errors.push(`${scp}.at: must be a finite number in [0, 1].`);
          }
          if (sc.duration !== undefined && (!isNum(sc.duration) || sc.duration < 0 || sc.duration > 1)) {
            errors.push(`${scp}.duration: must be a finite number in [0, 1].`);
          }
        }
      }

      if (shot.rankCard !== undefined) {
        const rcp = `${p}.rankCard`;
        if (!isObj(shot.rankCard)) {
          errors.push(`${rcp}: must be an object.`);
        } else {
          const rc = shot.rankCard;
          if (!isStr(rc.title)) errors.push(`${rcp}.title: must be a non-empty string.`);
          if (rc.subtitle !== undefined && typeof rc.subtitle !== "string") errors.push(`${rcp}.subtitle: must be a string.`);
          if (!Array.isArray(rc.rows) || rc.rows.length === 0) {
            errors.push(`${rcp}.rows: must be a non-empty array.`);
          } else {
            rc.rows.forEach((row, ri) => {
              const rp = `${rcp}.rows[${ri}]`;
              if (!isObj(row)) {
                errors.push(`${rp}: must be an object.`);
                return;
              }
              if (!isStr(row.label)) errors.push(`${rp}.label: must be a non-empty string.`);
              if (!isStr(row.value)) errors.push(`${rp}.value: must be a non-empty string.`);
              if (row.highlight !== undefined && typeof row.highlight !== "boolean") {
                errors.push(`${rp}.highlight: must be a boolean.`);
              }
              if (row.badge !== undefined && typeof row.badge !== "string") {
                errors.push(`${rp}.badge: must be a string.`);
              }
            });
          }
          if (rc.at !== undefined && (!isNum(rc.at) || rc.at < 0 || rc.at > 1)) {
            errors.push(`${rcp}.at: must be a finite number in [0, 1].`);
          }
          if (rc.duration !== undefined && (!isNum(rc.duration) || rc.duration < 0 || rc.duration > 1)) {
            errors.push(`${rcp}.duration: must be a finite number in [0, 1].`);
          }
        }
      }

      if (shot.stampGrid !== undefined) {
        const sgp = `${p}.stampGrid`;
        if (!isObj(shot.stampGrid)) {
          errors.push(`${sgp}: must be an object.`);
        } else {
          const sg = shot.stampGrid;
          if (!isStr(sg.title)) errors.push(`${sgp}.title: must be a non-empty string.`);
          if (!Array.isArray(sg.stamps) || sg.stamps.length === 0) {
            errors.push(`${sgp}.stamps: must be a non-empty array.`);
          } else {
            sg.stamps.forEach((st, si) => {
              const stp = `${sgp}.stamps[${si}]`;
              if (!isObj(st)) {
                errors.push(`${stp}: must be an object.`);
                return;
              }
              if (!isStr(st.label)) errors.push(`${stp}.label: must be a non-empty string.`);
              if (st.sublabel !== undefined && typeof st.sublabel !== "string") {
                errors.push(`${stp}.sublabel: must be a string.`);
              }
              if (st.color !== undefined && !isStr(st.color)) {
                errors.push(`${stp}.color: must be a non-empty string.`);
              }
            });
          }
          if (sg.columns !== undefined && (!Number.isInteger(sg.columns) || sg.columns < 1 || sg.columns > 4)) {
            errors.push(`${sgp}.columns: must be an integer between 1 and 4.`);
          }
          if (sg.at !== undefined && (!isNum(sg.at) || sg.at < 0 || sg.at > 1)) {
            errors.push(`${sgp}.at: must be a finite number in [0, 1].`);
          }
          if (sg.duration !== undefined && (!isNum(sg.duration) || sg.duration < 0 || sg.duration > 1)) {
            errors.push(`${sgp}.duration: must be a finite number in [0, 1].`);
          }
        }
      }

      if (shot.povFrame !== undefined) {
        if (!isStr(shot.povFrame) || !VALID_POV_FRAMES.includes(shot.povFrame)) {
          errors.push(`${p}.povFrame: invalid "${shot.povFrame}".${closestMatch(shot.povFrame, VALID_POV_FRAMES)} Allowed: ${VALID_POV_FRAMES.join(", ")}`);
        }
      }

      if (shot.svgOverlays !== undefined) {
        if (!Array.isArray(shot.svgOverlays)) {
          errors.push(`${p}.svgOverlays: must be an array.`);
        } else {
          const CARD_ZONE_SLOTS = new Set(["top-card", "center-insert", "phone-screen"]);
          const windowsOverlap = (aAt, aDur, bAt, bDur) => {
            const sA = Math.max(0, Math.min(1, Number(aAt ?? 0)));
            const eA = Math.min(1, sA + Math.max(0, Math.min(1, Number(aDur ?? 1))));
            const sB = Math.max(0, Math.min(1, Number(bAt ?? 0)));
            const eB = Math.min(1, sB + Math.max(0, Math.min(1, Number(bDur ?? 1))));
            return Math.min(eA, eB) - Math.max(sA, sB) > 1e-6;
          };
          const seenSlotWindows = [];

          shot.svgOverlays.forEach((ov, oi) => {
            const ovp = `${p}.svgOverlays[${oi}]`;
            if (!isObj(ov)) {
              errors.push(`${ovp}: must be an object.`);
              return;
            }
            if (ov.id !== undefined && !isStr(ov.id)) {
              errors.push(`${ovp}.id: must be a non-empty string.`);
            }
            if (!isStr(ov.svg)) {
              errors.push(`${ovp}.svg: must be a non-empty relative .svg path.`);
            } else {
              const pathCheck = resolveProjectSvgPath(ov.svg, projectDir || engineRoot);
              if (!pathCheck.ok) {
                errors.push(`${ovp}.svg: ${pathCheck.error}`);
              } else if (projectDir) {
                const fileRes = validateSvgFile(ov.svg, projectDir, `${ovp}.svg`);
                for (const err of fileRes.errors) errors.push(err);
                for (const w of fileRes.warnings) warnings.push(w);
              }
            }
            const slot = ov.slot !== undefined ? ov.slot : "center-insert";
            if (ov.slot !== undefined && (!isStr(ov.slot) || !VALID_SVG_OVERLAY_SLOTS.includes(ov.slot))) {
              errors.push(`${ovp}.slot: invalid "${ov.slot}".${closestMatch(ov.slot, VALID_SVG_OVERLAY_SLOTS)} Allowed: ${VALID_SVG_OVERLAY_SLOTS.join(", ")}`);
            }
            if (ov.motion !== undefined && (!isStr(ov.motion) || !VALID_SVG_OVERLAY_MOTIONS.includes(ov.motion))) {
              errors.push(`${ovp}.motion: invalid "${ov.motion}".${closestMatch(ov.motion, VALID_SVG_OVERLAY_MOTIONS)} Allowed: ${VALID_SVG_OVERLAY_MOTIONS.join(", ")}`);
            }
            if (ov.at !== undefined && (!isNum(ov.at) || ov.at < 0 || ov.at > 1)) {
              errors.push(`${ovp}.at: must be a finite number in [0, 1].`);
            }
            if (ov.duration !== undefined && (!isNum(ov.duration) || ov.duration < 0 || ov.duration > 1)) {
              errors.push(`${ovp}.duration: must be a finite number in [0, 1].`);
            }
            if (ov.scale !== undefined && (!isNum(ov.scale) || ov.scale <= 0 || ov.scale > 5)) {
              errors.push(`${ovp}.scale: must be a finite number > 0 and <= 5.`);
            }
            if (ov.dimBg !== undefined && typeof ov.dimBg !== "boolean") {
              errors.push(`${ovp}.dimBg: must be a boolean.`);
            }
            if (ov.width !== undefined && (!isNum(ov.width) || ov.width <= 0)) {
              errors.push(`${ovp}.width: must be a finite positive number.`);
            }
            if (ov.height !== undefined && (!isNum(ov.height) || ov.height <= 0)) {
              errors.push(`${ovp}.height: must be a finite positive number.`);
            }
            if (ov.y !== undefined) {
              if (!isNum(ov.y)) {
                errors.push(`${ovp}.y: must be a finite number.`);
              } else {
                const sampleP = Math.min(1, Math.max(0, (ov.at ?? 0) + (ov.duration ?? 1) * 0.5));
                const hudEval = evaluateStoryHudState(shot, sampleP);
                const ovEval = hudEval.svgOverlays?.find((entry) => entry.index === oi);
                const estBottom = ov.y + (ovEval?.bounds?.h ?? 0);
                if (ov.y > SUBTITLE_LANE_TOP_Y || estBottom > SUBTITLE_LANE_TOP_Y) {
                  warnings.push(
                    `${ovp}.y: [svg-subtitle-overlap] y=${ov.y} (bottom ~${Math.round(estBottom)}) invades subtitle lane (y > ${SUBTITLE_LANE_TOP_Y}).`
                  );
                }
              }
            }

            if (VALID_SVG_OVERLAY_SLOTS.includes(slot)) {
              if (CARD_ZONE_SLOTS.has(slot)) {
                if (isObj(shot.statCard) && windowsOverlap(ov.at, ov.duration, shot.statCard.at, shot.statCard.duration)) {
                  warnings.push(
                    `${ovp}: [svg-hud-collision] slot "${slot}" collides with statCard in overlapping time window.`
                  );
                }
                if (isObj(shot.rankCard) && windowsOverlap(ov.at, ov.duration, shot.rankCard.at, shot.rankCard.duration)) {
                  warnings.push(
                    `${ovp}: [svg-hud-collision] slot "${slot}" collides with rankCard in overlapping time window.`
                  );
                }
              }
              for (const prev of seenSlotWindows) {
                if (prev.slot === slot && windowsOverlap(ov.at, ov.duration, prev.at, prev.duration)) {
                  warnings.push(
                    `${ovp}: [svg-hud-collision] slot "${slot}" collides with svgOverlays[${prev.idx}] in overlapping time window.`
                  );
                }
              }
              seenSlotWindows.push({ idx: oi, slot, at: ov.at, duration: ov.duration });
            }
          });
        }
      }

      if (shot.explainerLayout !== undefined) {
        if (!isStr(shot.explainerLayout) || !VALID_EXPLAINER_LAYOUTS.includes(shot.explainerLayout)) {
          errors.push(`${p}.explainerLayout: invalid "${shot.explainerLayout}".${closestMatch(shot.explainerLayout, VALID_EXPLAINER_LAYOUTS)} Allowed: ${VALID_EXPLAINER_LAYOUTS.join(", ")}`);
        }
      }

      if (shot.mechanisms !== undefined) {
        if (!Array.isArray(shot.mechanisms)) {
          errors.push(`${p}.mechanisms: must be an array.`);
        } else {
          const mechIds = new Set(
            shot.mechanisms.filter((m) => isObj(m) && isStr(m.id)).map((m) => m.id.trim())
          );
          shot.mechanisms.forEach((m, mi) => {
            const mp = `${p}.mechanisms[${mi}]`;
            if (!isObj(m)) {
              errors.push(`${mp}: must be an object.`);
              return;
            }
            if (!isStr(m.type) || !VALID_MECHANISM_TYPES.includes(m.type)) {
              errors.push(`${mp}.type: "${m.type}" is not valid.${closestMatch(m.type, VALID_MECHANISM_TYPES)} Allowed: ${VALID_MECHANISM_TYPES.join(", ")}`);
            }
            if (m.id !== undefined && !isStr(m.id)) {
              errors.push(`${mp}.id: must be a non-empty string.`);
            }
            if (m.pos !== undefined && !isVec3(m.pos)) {
              errors.push(`${mp}.pos: must be a [x, y, z] triple of finite numbers.`);
            }
            if (m.rot !== undefined && !isVec3(m.rot) && !isNum(m.rot)) {
              errors.push(`${mp}.rot: must be a [rx, ry, rz] triple or finite number.`);
            }
            if (m.scale !== undefined && (!isNum(m.scale) || m.scale <= 0 || m.scale > 10)) {
              errors.push(`${mp}.scale: must be a finite number > 0 and <= 10.`);
            }
            if (m.popIn !== undefined) {
              const validPopIn =
                typeof m.popIn === "boolean" ||
                (isNum(m.popIn) && m.popIn >= 0 && m.popIn <= 1) ||
                (isVec2(m.popIn) && m.popIn[0] >= 0 && m.popIn[0] <= 1 && m.popIn[1] >= 0 && m.popIn[1] <= 1);
              if (!validPopIn) {
                errors.push(`${mp}.popIn: must be a boolean, number in [0, 1], or [start, end] pair in [0, 1].`);
              }
            }
            if (m.color !== undefined && !isStr(m.color) && !Number.isInteger(m.color)) {
              errors.push(`${mp}.color: must be a non-empty string or integer hex color.`);
            }
            if (m.glowColor !== undefined && !isStr(m.glowColor) && !Number.isInteger(m.glowColor)) {
              errors.push(`${mp}.glowColor: must be a non-empty string or integer hex color.`);
            }
            if (m.liquidColor !== undefined && !isStr(m.liquidColor) && !Number.isInteger(m.liquidColor)) {
              errors.push(`${mp}.liquidColor: must be a non-empty string or integer hex color.`);
            }
            if (m.points !== undefined) {
              if (!Array.isArray(m.points) || m.points.length < 2 || m.points.some((pt) => !isVec3(pt))) {
                errors.push(`${mp}.points: must be an array of at least 2 [x, y, z] triples.`);
              }
            }
            const isNumericRangeMech = NUMERIC_FROM_TO_MECHANISMS.has(m.type);
            for (const refKey of ["from", "to"]) {
              if (m[refKey] !== undefined) {
                if (isNumericRangeMech) {
                  if (!isNum(m[refKey]) || (m.type === "debt_stack_3d" && m[refKey] < 0)) {
                    errors.push(
                      `${mp}.${refKey}: must be a finite ${m.type === "debt_stack_3d" ? "non-negative " : ""}number for "${m.type}".`
                    );
                  }
                } else if (!isStr(m[refKey])) {
                  errors.push(`${mp}.${refKey}: must be a non-empty mechanism id string.`);
                } else {
                  const rawRef = m[refKey].trim();
                  const dotIdx = rawRef.indexOf(".");
                  const refId = dotIdx >= 0 ? rawRef.slice(0, dotIdx) : rawRef;
                  const refSocket = dotIdx >= 0 ? rawRef.slice(dotIdx + 1) : null;
                  if (!refId || !mechIds.has(refId)) {
                    warnings.push(`${mp}.${refKey}: mechanism id "${refId || rawRef}" not found in ${p}.mechanisms.`);
                  } else if (refSocket !== null && !VALID_MECHANISM_SOCKETS.has(refSocket)) {
                    warnings.push(`${mp}.${refKey}: unknown socket "${refSocket}" on "${refId}". Expected in, out, top, or center.`);
                  }
                }
              }
            }
            if (m.medium !== undefined && (!isStr(m.medium) || !VALID_CONDUIT_MEDIUMS.includes(m.medium))) {
              errors.push(`${mp}.medium: invalid "${m.medium}".${closestMatch(m.medium, VALID_CONDUIT_MEDIUMS)} Allowed: ${VALID_CONDUIT_MEDIUMS.join(", ")}`);
            }
            if (m.kind !== undefined && (!isStr(m.kind) || !VALID_EMITTER_KINDS.includes(m.kind))) {
              errors.push(`${mp}.kind: invalid "${m.kind}".${closestMatch(m.kind, VALID_EMITTER_KINDS)} Allowed: ${VALID_EMITTER_KINDS.join(", ")}`);
            }
            if (m.label !== undefined && !isStr(m.label)) {
              errors.push(`${mp}.label: must be a non-empty string.`);
            }
            if (m.radius !== undefined && (!isNum(m.radius) || m.radius <= 0)) {
              errors.push(`${mp}.radius: must be a finite number > 0.`);
            }
            if (m.speed !== undefined && !isNum(m.speed)) {
              errors.push(`${mp}.speed: must be a finite number.`);
            }
            if (m.pulseCount !== undefined && (!Number.isInteger(m.pulseCount) || m.pulseCount < 0 || m.pulseCount > 64)) {
              errors.push(`${mp}.pulseCount: must be an integer between 0 and 64.`);
            }
            if (m.mode !== undefined && (!isStr(m.mode) || !VALID_WIRE_MODES.includes(m.mode))) {
              errors.push(`${mp}.mode: invalid "${m.mode}".${closestMatch(m.mode, VALID_WIRE_MODES)} Allowed: ${VALID_WIRE_MODES.join(", ")}`);
            }
            if (m.cutGap !== undefined && (!isNum(m.cutGap) || m.cutGap < 0)) {
              errors.push(`${mp}.cutGap: must be a non-negative finite number.`);
            }
            if (m.rpm !== undefined && !isNum(m.rpm)) {
              errors.push(`${mp}.rpm: must be a finite number.`);
            }
            if (m.rpmTo !== undefined && !isNum(m.rpmTo)) {
              errors.push(`${mp}.rpmTo: must be a finite number.`);
            }
            if (m.spokes !== undefined && (!Number.isInteger(m.spokes) || m.spokes < 1 || m.spokes > 32)) {
              errors.push(`${mp}.spokes: must be an integer between 1 and 32.`);
            }
            if (m.attachments !== undefined) {
              const validAtt =
                typeof m.attachments === "string" ||
                isObj(m.attachments) ||
                (Array.isArray(m.attachments) && m.attachments.every((a) => typeof a === "string" || isObj(a)));
              if (!validAtt) {
                errors.push(`${mp}.attachments: must be a string, object, or array of strings/objects.`);
              }
            }
            if (m.stand !== undefined && typeof m.stand !== "boolean" && typeof m.stand !== "string") {
              errors.push(`${mp}.stand: must be a boolean or string.`);
            }
            if (m.cutaway !== undefined && typeof m.cutaway !== "boolean") {
              errors.push(`${mp}.cutaway: must be a boolean.`);
            }
            if (m.state !== undefined && (!isStr(m.state) || !VALID_BULB_STATES.includes(m.state))) {
              errors.push(`${mp}.state: invalid "${m.state}".${closestMatch(m.state, VALID_BULB_STATES)} Allowed: ${VALID_BULB_STATES.join(", ")}`);
            }
            if (m.blinkHz !== undefined && (!isNum(m.blinkHz) || m.blinkHz < 0)) {
              errors.push(`${mp}.blinkHz: must be a non-negative finite number.`);
            }
            if (m.strokeHz !== undefined && (!isNum(m.strokeHz) || m.strokeHz < 0)) {
              errors.push(`${mp}.strokeHz: must be a non-negative finite number.`);
            }
            if (m.cordLength !== undefined && (!isNum(m.cordLength) || m.cordLength < 0)) {
              errors.push(`${mp}.cordLength: must be a non-negative finite number.`);
            }
            for (const unitField of ["closedAt", "openAt", "activeAt", "tripAt", "fillFrom", "fillTo", "valveOpenAt"]) {
              if (m[unitField] !== undefined && (!isNum(m[unitField]) || m[unitField] < 0 || m[unitField] > 1)) {
                errors.push(`${mp}.${unitField}: must be a finite number in [0, 1].`);
              }
            }
            for (const turnField of ["primaryTurns", "secondaryTurns"]) {
              if (m[turnField] !== undefined && (!Number.isInteger(m[turnField]) || m[turnField] < 1 || m[turnField] > 64)) {
                errors.push(`${mp}.${turnField}: must be an integer between 1 and 64.`);
              }
            }
            if (m.highVoltage !== undefined && typeof m.highVoltage !== "boolean") {
              errors.push(`${mp}.highVoltage: must be a boolean.`);
            }
            if (m.glb !== undefined && !isStr(m.glb)) {
              errors.push(`${mp}.glb: must be a non-empty path or URL string.`);
            }
            if (m.motion !== undefined && (!isStr(m.motion) || !VALID_GLB_MOTIONS.includes(m.motion))) {
              errors.push(`${mp}.motion: invalid "${m.motion}".${closestMatch(m.motion, VALID_GLB_MOTIONS)} Allowed: ${VALID_GLB_MOTIONS.join(", ")}`);
            }
            if (m.clip !== undefined && !isStr(m.clip)) {
              errors.push(`${mp}.clip: must be a non-empty animation clip name string.`);
            }
            if (m.targetHeight !== undefined && (!isNum(m.targetHeight) || m.targetHeight <= 0)) {
              errors.push(`${mp}.targetHeight: must be a finite number > 0.`);
            }
            if (m.title !== undefined && !isStr(m.title)) {
              errors.push(`${mp}.title: must be a non-empty string.`);
            }
            if (m.subtitle !== undefined && typeof m.subtitle !== "string") {
              errors.push(`${mp}.subtitle: must be a string.`);
            }
            if (m.theme !== undefined && (!isStr(m.theme) || !VALID_MECHANISM_THEMES.includes(m.theme))) {
              errors.push(`${mp}.theme: invalid "${m.theme}".${closestMatch(m.theme, VALID_MECHANISM_THEMES)} Allowed: ${VALID_MECHANISM_THEMES.join(", ")}`);
            }
            if (m.prefix !== undefined && typeof m.prefix !== "string") {
              errors.push(`${mp}.prefix: must be a string.`);
            }
            if (m.suffix !== undefined && typeof m.suffix !== "string") {
              errors.push(`${mp}.suffix: must be a string.`);
            }
            if (m.at !== undefined && (!isNum(m.at) || m.at < 0 || m.at > 1)) {
              errors.push(`${mp}.at: must be a finite number in [0, 1].`);
            }
            if (m.maxValue !== undefined && (!isNum(m.maxValue) || m.maxValue <= 0)) {
              errors.push(`${mp}.maxValue: must be a finite number > 0.`);
            }
            if (m.bars !== undefined) {
              if (!Array.isArray(m.bars) || m.bars.length === 0) {
                errors.push(`${mp}.bars: must be a non-empty array of { label, value, color?, highlight? }.`);
              } else {
                m.bars.forEach((bar, bi) => {
                  const bp = `${mp}.bars[${bi}]`;
                  if (!isObj(bar)) {
                    errors.push(`${bp}: must be an object.`);
                    return;
                  }
                  if (!isStr(bar.label)) {
                    errors.push(`${bp}.label: must be a non-empty string.`);
                  }
                  if (!isNum(bar.value) || bar.value < 0) {
                    errors.push(`${bp}.value: must be a finite non-negative number.`);
                  }
                  if (bar.color !== undefined && !isStr(bar.color) && !Number.isInteger(bar.color)) {
                    errors.push(`${bp}.color: must be a non-empty string or integer hex color.`);
                  }
                  if (bar.highlight !== undefined && typeof bar.highlight !== "boolean") {
                    errors.push(`${bp}.highlight: must be a boolean.`);
                  }
                });
              }
            }
          });
        }
      }

      if (shot.cameraBeats !== undefined) {
        if (!Array.isArray(shot.cameraBeats)) {
          errors.push(`${p}.cameraBeats: must be an array.`);
        } else {
          shot.cameraBeats.forEach((beat, bi) => {
            const bp = `${p}.cameraBeats[${bi}]`;
            if (!isObj(beat)) {
              errors.push(`${bp}: must be an object.`);
              return;
            }
            if (beat.at !== undefined && (!isNum(beat.at) || beat.at < 0 || beat.at > 1)) {
              errors.push(`${bp}.at: must be a finite number in [0, 1].`);
            }
            if (beat.at === undefined && !isStr(beat.atWord)) {
              errors.push(`${bp}: must provide either "at" in [0, 1] or non-empty "atWord".`);
            }
            if (!isStr(beat.camera)) {
              errors.push(`${bp}.camera: must be a non-empty string.`);
            } else if (manifest && Array.isArray(manifest.cameras) && !manifest.cameras.includes(beat.camera)) {
              errors.push(`${bp}.camera: "${beat.camera}" is not valid for style "${sb.style}".${closestMatch(beat.camera, manifest.cameras)}`);
            }
            if (beat.dur !== undefined && (!isNum(beat.dur) || beat.dur < 0 || beat.dur > 1)) {
              errors.push(`${bp}.dur: must be a finite number in [0, 1].`);
            }
            if (beat.cut !== undefined && typeof beat.cut !== "boolean") {
              errors.push(`${bp}.cut: must be a boolean.`);
            }
          });
        }
      }

      if (shot.fxCards !== undefined) {
        if (!Array.isArray(shot.fxCards)) {
          errors.push(`${p}.fxCards: must be an array.`);
        } else {
          shot.fxCards.forEach((fx, fi) => {
            const fp = `${p}.fxCards[${fi}]`;
            if (!isObj(fx)) {
              errors.push(`${fp}: must be an object.`);
              return;
            }
            if (!isStr(fx.type) || !VALID_FX_CARD_TYPES.includes(fx.type)) {
              errors.push(`${fp}.type: "${fx.type}" is not valid.${closestMatch(fx.type, VALID_FX_CARD_TYPES)} Allowed: ${VALID_FX_CARD_TYPES.join(", ")}`);
            }
            if (fx.at !== undefined && (!isNum(fx.at) || fx.at < 0 || fx.at > 1)) {
              errors.push(`${fp}.at: must be a finite number in [0, 1].`);
            }
            if (fx.dur !== undefined && (!isNum(fx.dur) || fx.dur <= 0 || fx.dur > 1)) {
              errors.push(`${fp}.dur: must be a finite number in (0, 1].`);
            }
          });
        }
      }

      if (shot.actors !== undefined) {
        if (!Array.isArray(shot.actors)) {
          errors.push(`${p}.actors: must be an array.`);
        } else {
          shot.actors.forEach((actor, ai) => {
            const ap = `${p}.actors[${ai}]`;
            if (!isObj(actor) || !isStr(actor.cast)) {
              errors.push(`${ap}: must be an object with non-empty "cast" alias or catalog character id.`);
              return;
            }
            if (actor.pose !== undefined && manifest && Array.isArray(manifest.poses) && !manifest.poses.includes(actor.pose)) {
              errors.push(`${ap}.pose: "${actor.pose}" is not valid.${closestMatch(actor.pose, manifest.poses)} Allowed: ${manifest.poses.join(", ")}`);
            }
            const hasMotionPath =
              Array.isArray(actor.from) ||
              Array.isArray(actor.to) ||
              Array.isArray(actor.moveTo) ||
              Boolean(actor.enterFrom) ||
              Boolean(actor.exitTo) ||
              (Array.isArray(actor.sequence) && actor.sequence.length > 0) ||
              ["chase", "walk_together", "pass_by"].includes(shot.staging);
            const isLocomotionPose = actor.pose === "running" || actor.pose === "walking";
            const isLocomotionAction = ["walk", "walking", "run", "running", "sneak"].includes(actor.action);
            if ((isLocomotionPose || isLocomotionAction) && !hasMotionPath && !["pan-left", "pan-right"].includes(shot.camera)) {
              warnings.push(`${ap}: static locomotion (${actor.action || actor.pose}) without from/to/moveTo/staging will animate in place (treadmill).`);
            }
            if (actor.pose === "sitting" && actor.action !== "sit_talk" && !actor.seatOn) {
              const hasSeatProp = Array.isArray(shot.props) && shot.props.some((pr) =>
                ["chair", "sofa", "bench", "bed", "hospital_bed", "school_desk"].includes(pr?.type));
              if (!hasSeatProp) {
                warnings.push(`${ap}.pose: "sitting" without seatOn or seat prop may float in mid-air.`);
              }
            }
            if (actor.expression !== undefined) {
              const VALID_EXPRESSIONS = manifest?.expressions || ["neutral", "happy", "sad", "angry", "surprised", "scared", "curious", "serious", "smug", "tired", "shock", "pop", "whistle", "side", "cry", "cool", "sleepy"];
              if (!VALID_EXPRESSIONS.includes(actor.expression)) {
                errors.push(`${ap}.expression: "${actor.expression}" is not valid.${closestMatch(actor.expression, VALID_EXPRESSIONS)} Allowed: ${VALID_EXPRESSIONS.join(", ")}`);
              }
            }
            if (actor.faceStyle !== undefined && !VALID_FACE_STYLES.includes(actor.faceStyle)) {
              errors.push(`${ap}.faceStyle: invalid "${actor.faceStyle}".${closestMatch(actor.faceStyle, VALID_FACE_STYLES)} Allowed: ${VALID_FACE_STYLES.join(", ")}`);
            }
            if (actor.limbStyle !== undefined && actor.limbStyle !== "tube" && actor.limbStyle !== "stick") {
              errors.push(`${ap}.limbStyle: invalid "${actor.limbStyle}". Allowed: tube, stick`);
            }
            if (actor.submerge !== undefined && (!isNum(actor.submerge) || actor.submerge < 0 || actor.submerge > 0.75)) {
              errors.push(`${ap}.submerge: must be a finite number in [0, 0.75].`);
            }
            if (actor.expressionBeats !== undefined) {
              if (!Array.isArray(actor.expressionBeats)) {
                errors.push(`${ap}.expressionBeats: must be an array.`);
              } else {
                const VALID_EXPRESSIONS = manifest?.expressions || ["neutral", "happy", "sad", "angry", "surprised", "scared", "curious", "serious", "smug", "tired", "shock", "pop", "whistle", "side", "cry", "cool", "sleepy"];
                actor.expressionBeats.forEach((eb, ebi) => {
                  const ebp = `${ap}.expressionBeats[${ebi}]`;
                  if (!isObj(eb)) {
                    errors.push(`${ebp}: must be an object.`);
                    return;
                  }
                  if (!isStr(eb.expression) || !VALID_EXPRESSIONS.includes(eb.expression)) {
                    errors.push(`${ebp}.expression: "${eb.expression}" is not valid.${closestMatch(eb.expression, VALID_EXPRESSIONS)}`);
                  }
                  if (eb.at !== undefined && (!isNum(eb.at) || eb.at < 0 || eb.at > 1)) {
                    errors.push(`${ebp}.at: must be a finite number in [0, 1].`);
                  }
                  if (eb.at === undefined && !isStr(eb.atWord)) {
                    errors.push(`${ebp}: must provide either "at" in [0, 1] or non-empty "atWord".`);
                  }
                });
              }
            }
            if (actor.action !== undefined && manifest && Array.isArray(manifest.actions) && !manifest.actions.includes(actor.action)) {
              errors.push(`${ap}.action: "${actor.action}" is not valid.${closestMatch(actor.action, manifest.actions)} Allowed: ${manifest.actions.join(", ")}`);
            }
            if (actor.hair !== undefined) {
              if (!isObj(actor.hair) || (actor.hair.style && !VALID_HAIR_STYLES.includes(actor.hair.style))) {
                errors.push(`${ap}.hair: invalid hair style. Allowed: ${VALID_HAIR_STYLES.join(", ")}`);
              } else if (actor.hair.glb !== undefined && !isStr(actor.hair.glb)) {
                errors.push(`${ap}.hair.glb: must be a non-empty path or URL string.`);
              }
            }
            if (actor.hold !== undefined && manifest && Array.isArray(manifest.handItems) && !manifest.handItems.includes(actor.hold)) {
              errors.push(`${ap}.hold: "${actor.hold}" is not valid.${closestMatch(actor.hold, manifest.handItems)} Allowed: ${manifest.handItems.join(", ")}`);
            }
            if (actor.lookAt !== undefined && !VALID_LOOK_AT.includes(actor.lookAt)) {
              errors.push(`${ap}.lookAt: invalid "${actor.lookAt}". Allowed: ${VALID_LOOK_AT.join(", ")}`);
            }
            if (actor.indicator !== undefined) {
              const VALID_INDICATORS = ["glow_nose", "question", "exclamation", "sweat", "heart", "anger_vein", "sweat_drops", "shock_lines", "gloom_lines"];
              if (!VALID_INDICATORS.includes(actor.indicator)) {
                errors.push(`${ap}.indicator: invalid "${actor.indicator}". Allowed: ${VALID_INDICATORS.join(", ")}`);
              }
            }
            if (actor.enterFrom !== undefined && !VALID_ENTER_FROM.includes(actor.enterFrom)) {
              errors.push(`${ap}.enterFrom: invalid "${actor.enterFrom}". Allowed: ${VALID_ENTER_FROM.join(", ")}`);
            }
            if (actor.at !== undefined && !VALID_PROP_AT.includes(actor.at)) {
              errors.push(`${ap}.at: invalid "${actor.at}". Allowed: ${VALID_PROP_AT.join(", ")}`);
            }
            if (actor.layer !== undefined && !VALID_LAYERS.includes(actor.layer)) {
              errors.push(`${ap}.layer: invalid "${actor.layer}". Allowed: ${VALID_LAYERS.join(", ")}`);
            }
            if (actor.facing !== undefined && !VALID_FACING.includes(actor.facing)) {
              errors.push(`${ap}.facing: invalid "${actor.facing}". Allowed: ${VALID_FACING.join(", ")}`);
            }
            if (actor.scale !== undefined && (!isNum(actor.scale) || actor.scale <= 0 || actor.scale > 5)) {
              errors.push(`${ap}.scale: must be a number > 0 and <= 5.`);
            }
            if (catalog) {
              const res = resolveCharacterLook(catalog, actor, sb.cast || {});
              for (const e of res.errors) errors.push(`${ap}: ${e}`);
            }
          });
        }
      }

      if (shot.backdropSvg !== undefined) {
        if (!isStr(shot.backdropSvg)) {
          errors.push(`${p}.backdropSvg: must be a non-empty relative .svg path.`);
        } else {
          const pathCheck = resolveProjectSvgPath(shot.backdropSvg, projectDir || engineRoot);
          if (!pathCheck.ok) {
            errors.push(`${p}.backdropSvg: ${pathCheck.error}`);
          } else if (projectDir) {
            const fileRes = validateSvgFile(shot.backdropSvg, projectDir, `${p}.backdropSvg`);
            for (const err of fileRes.errors) errors.push(err);
            for (const w of fileRes.warnings) warnings.push(w);
          }
        }
      }
      for (const bdField of ["backdropHeight", "backdropY", "backdropZ"]) {
        if (shot[bdField] !== undefined && !isNum(shot[bdField])) {
          errors.push(`${p}.${bdField}: must be a finite number.`);
        }
      }

      if (shot.screenMode !== undefined) {
        if (typeof shot.screenMode === "string") {
          if (!VALID_SCREEN_MODES.includes(shot.screenMode)) {
            const hint = closestMatch(shot.screenMode, VALID_SCREEN_MODES);
            errors.push(
              `${p}.screenMode: invalid "${shot.screenMode}". Allowed: ${VALID_SCREEN_MODES.join(", ")}.${hint ? ` Did you mean "${hint}"?` : ""}`,
            );
          }
        } else if (isObj(shot.screenMode)) {
          const sm = shot.screenMode;
          if (!isStr(sm.mode) || !VALID_SCREEN_MODES.includes(sm.mode)) {
            const hint = isStr(sm.mode) ? closestMatch(sm.mode, VALID_SCREEN_MODES) : null;
            errors.push(
              `${p}.screenMode.mode: invalid "${sm.mode}". Allowed: ${VALID_SCREEN_MODES.join(", ")}.${hint ? ` Did you mean "${hint}"?` : ""}`,
            );
          }
          for (const lblField of ["camLabel", "timestamp", "tempLabel"]) {
            if (sm[lblField] !== undefined && !isStr(sm[lblField])) {
              errors.push(`${p}.screenMode.${lblField}: must be a non-empty string.`);
            }
          }
          if (sm.peopleCount !== undefined && (!isNum(sm.peopleCount) || sm.peopleCount < 0)) {
            errors.push(`${p}.screenMode.peopleCount: must be a non-negative finite number.`);
          }
          if (sm.beamTarget !== undefined && !isVec2(sm.beamTarget)) {
            errors.push(`${p}.screenMode.beamTarget: must be a [x, y] array of 2 finite numbers.`);
          }
        } else {
          errors.push(
            `${p}.screenMode: must be a string (${VALID_SCREEN_MODES.join(", ")}) or an object { mode, camLabel?, timestamp?, peopleCount?, tempLabel?, beamTarget? }.`,
          );
        }
      }

      if (shot.insertSvg !== undefined) {
        if (!isStr(shot.insertSvg)) {
          errors.push(`${p}.insertSvg: must be a non-empty relative .svg path.`);
        } else if (isV2Shot && shot.insertSvg.trimStart().startsWith("<svg")) {
          // Inline <svg> markup is allowed on v2 shots.
        } else {
          const pathCheck = resolveProjectSvgPath(shot.insertSvg, projectDir || engineRoot);
          if (!pathCheck.ok) {
            errors.push(`${p}.insertSvg: ${pathCheck.error}`);
          } else if (projectDir) {
            const fileRes = validateSvgFile(shot.insertSvg, projectDir, `${p}.insertSvg`);
            for (const err of fileRes.errors) errors.push(err);
            for (const w of fileRes.warnings) warnings.push(w);
          }
        }
      }
      if (shot.insertMotion !== undefined) {
        if (!isStr(shot.insertMotion) || !VALID_INSERT_MOTIONS.includes(shot.insertMotion)) {
          const hint = isStr(shot.insertMotion) ? closestMatch(shot.insertMotion, VALID_INSERT_MOTIONS) : null;
          errors.push(
            `${p}.insertMotion: invalid "${shot.insertMotion}". Allowed: ${VALID_INSERT_MOTIONS.join(", ")}.${hint ? ` Did you mean "${hint}"?` : ""}`,
          );
        }
      }
      if (shot.insertSfxText !== undefined) {
        if (!Array.isArray(shot.insertSfxText)) {
          errors.push(`${p}.insertSfxText: must be an array.`);
        } else {
          shot.insertSfxText.forEach((sx, si) => {
            const sp = `${p}.insertSfxText[${si}]`;
            if (!isObj(sx)) {
              errors.push(`${sp}: must be an object { text, x?, y?, at?, color? }.`);
              return;
            }
            if (!isStr(sx.text)) {
              errors.push(`${sp}.text: must be a non-empty string.`);
            }
            if (sx.x !== undefined && (!isNum(sx.x) || sx.x < 0 || sx.x > 100)) {
              errors.push(`${sp}.x: must be a finite number in [0, 100].`);
            }
            if (sx.y !== undefined && (!isNum(sx.y) || sx.y < 0 || sx.y > 100)) {
              errors.push(`${sp}.y: must be a finite number in [0, 100].`);
            }
            if (sx.at !== undefined && (!isNum(sx.at) || sx.at < 0 || sx.at > 1)) {
              errors.push(`${sp}.at: must be a finite number in [0, 1].`);
            }
            if (sx.color !== undefined && !isStr(sx.color)) {
              errors.push(`${sp}.color: must be a non-empty string.`);
            }
          });
        }
      }

      if (shot.events !== undefined) {
        if (!Array.isArray(shot.events)) {
          errors.push(`${p}.events: must be an array.`);
        } else {
          shot.events.forEach((ev, ei) => {
            const ep = `${p}.events[${ei}]`;
            if (!isObj(ev)) {
              errors.push(`${ep}: must be an object { type, at, dur?, intensity?, amount? }.`);
              return;
            }
            if (!isStr(ev.type) || !VALID_SHOT_EVENT_TYPES.includes(ev.type)) {
              const hint = isStr(ev.type) ? closestMatch(ev.type, VALID_SHOT_EVENT_TYPES) : "";
              errors.push(
                `${ep}.type: invalid "${ev.type}".${hint} Allowed: ${VALID_SHOT_EVENT_TYPES.join(", ")}`,
              );
            }
            if (!isNum(ev.at) || ev.at < 0 || ev.at > 1) {
              errors.push(`${ep}.at: must be a finite number in [0, 1].`);
            }
            for (const numField of ["dur", "intensity", "amount"]) {
              if (ev[numField] !== undefined && !isNum(ev[numField])) {
                errors.push(`${ep}.${numField}: must be a finite number.`);
              }
            }
            if (isV2Shot && isNum(ev.at) && isNum(ev.dur) && ev.at + ev.dur > 1.001) {
              errors.push(`${ep}: at + dur (${(ev.at + ev.dur).toFixed(4)}) exceeds 1.001.`);
            }
          });
        }
      }

      if (shot.svgAnim !== undefined) {
        if (!Array.isArray(shot.svgAnim)) {
          errors.push(`${p}.svgAnim: must be an array.`);
        } else {
          if (isV2Shot && shot.svgAnim.length > 0 && !isStr(shot.insertSvg)) {
            errors.push(`${p}.svgAnim: requires "insertSvg" on v2 shots.`);
          }
          shot.svgAnim.forEach((anim, ai) => {
            const ap = `${p}.svgAnim[${ai}]`;
            if (!isObj(anim)) {
              errors.push(`${ap}: must be an object { target, prop, easing?, keyframes }.`);
              return;
            }
            if (!isStr(anim.target)) {
              errors.push(`${ap}.target: must be a non-empty string.`);
            }
            if (!isStr(anim.prop) || !VALID_SVG_ANIM_PROPS.includes(anim.prop)) {
              const hint = isStr(anim.prop) ? closestMatch(anim.prop, VALID_SVG_ANIM_PROPS) : "";
              errors.push(
                `${ap}.prop: invalid "${anim.prop}".${hint} Allowed: ${VALID_SVG_ANIM_PROPS.join(", ")}`,
              );
            }
            if (anim.easing !== undefined && (!isStr(anim.easing) || !VALID_SVG_ANIM_EASINGS.includes(anim.easing))) {
              const hint = isStr(anim.easing) ? closestMatch(anim.easing, VALID_SVG_ANIM_EASINGS) : "";
              errors.push(
                `${ap}.easing: invalid "${anim.easing}".${hint} Allowed: ${VALID_SVG_ANIM_EASINGS.join(", ")}`,
              );
            }
            if (!Array.isArray(anim.keyframes) || anim.keyframes.length === 0) {
              errors.push(`${ap}.keyframes: must be a non-empty array.`);
            } else {
              anim.keyframes.forEach((kf, ki) => {
                const kp = `${ap}.keyframes[${ki}]`;
                if (!isObj(kf)) {
                  errors.push(`${kp}: must be an object { at, value }.`);
                  return;
                }
                if (!isNum(kf.at) || kf.at < 0 || kf.at > 1) {
                  errors.push(`${kp}.at: must be a finite number in [0, 1].`);
                }
              });
            }
          });
        }
      }

      if (isStr(narration)) {
        const cleanNarration = stripAccentMarkers(narration);
        const actionMatch = TELL_DONT_SHOW_RE.exec(cleanNarration);
        const hasEvents = Array.isArray(shot.events) && shot.events.length > 0;
        const hasSvgAnim = Array.isArray(shot.svgAnim) && shot.svgAnim.length > 0;
        const hasSfx = Array.isArray(shot.sfx) ? shot.sfx.length > 0 : isStr(shot.sfx);
        const isDoorVerb = actionMatch && (actionMatch[1] === "เปิดประตู" || actionMatch[1] === "ปิดประตู");
        const hasActorDoorAction = isDoorVerb && Array.isArray(shot.actors) && shot.actors.some((a) => {
          if (!isObj(a)) return false;
          if (a.action === "open_door" || a.action === "close_door") return true;
          return Array.isArray(a.sequence) && a.sequence.some((st) => st?.action === "open_door" || st?.action === "close_door" || st?.type === "open_door" || st?.type === "close_door");
        });
        if (actionMatch && !hasEvents && !hasSvgAnim && !hasSfx && !hasActorDoorAction) {
          warnings.push(
            `${p} (${shot.id || "?"}): [tell-dont-show] narration mentions "${actionMatch[1]}" without visual events[], svgAnim[], or sfx.`,
          );
        }
      }

      if (shot.props !== undefined) {
        if (!Array.isArray(shot.props)) {
          errors.push(`${p}.props: must be an array.`);
        } else {
          shot.props.forEach((prop, pi) => {
            const pp = `${p}.props[${pi}]`;
            if (!isObj(prop)) {
              errors.push(`${pp}: must be an object.`);
              return;
            }
            if (!isStr(prop.type) && !isStr(prop.asset) && !isStr(prop.svg)) {
              errors.push(`${pp}: must have non-empty "type", "asset", or "svg".`);
            }
            if (prop.svg !== undefined) {
              if (!isStr(prop.svg)) {
                errors.push(`${pp}.svg: must be a non-empty relative .svg path.`);
              } else {
                const pathCheck = resolveProjectSvgPath(prop.svg, projectDir || engineRoot);
                if (!pathCheck.ok) {
                  errors.push(`${pp}.svg: ${pathCheck.error}`);
                } else if (projectDir) {
                  const fileRes = validateSvgFile(prop.svg, projectDir, `${pp}.svg`);
                  for (const err of fileRes.errors) errors.push(err);
                  for (const w of fileRes.warnings) warnings.push(w);
                }
              }
            }
            if (prop.framed !== undefined && typeof prop.framed !== "boolean") {
              errors.push(`${pp}.framed: must be a boolean.`);
            }
            if (prop.billboard !== undefined && typeof prop.billboard !== "boolean") {
              errors.push(`${pp}.billboard: must be a boolean.`);
            }
            if (prop.width !== undefined && (!isNum(prop.width) || prop.width <= 0)) {
              errors.push(`${pp}.width: must be a finite positive number.`);
            }
            if (prop.height !== undefined && (!isNum(prop.height) || prop.height <= 0)) {
              errors.push(`${pp}.height: must be a finite positive number.`);
            }
            for (const vecField of ["from", "to", "attachOffset"]) {
              if (prop[vecField] !== undefined) {
                if (
                  !Array.isArray(prop[vecField]) ||
                  prop[vecField].length !== 3 ||
                  !prop[vecField].every(isNum)
                ) {
                  errors.push(`${pp}.${vecField}: must be an array of 3 finite numbers.`);
                }
              }
            }
            for (const numField of ["arcHeight", "tumble", "motionSpeed", "motionAmp"]) {
              if (prop[numField] !== undefined && !isNum(prop[numField])) {
                errors.push(`${pp}.${numField}: must be a finite number.`);
              }
            }
            for (const unitField of ["moveStart", "moveEnd", "attachStart", "attachEnd"]) {
              if (prop[unitField] !== undefined && (!isNum(prop[unitField]) || prop[unitField] < 0 || prop[unitField] > 1)) {
                errors.push(`${pp}.${unitField}: must be a finite number in [0, 1].`);
              }
            }
            if (prop.motion !== undefined && (!isStr(prop.motion) || !VALID_SVG_PROP_MOTIONS.includes(prop.motion))) {
              errors.push(`${pp}.motion: invalid "${prop.motion}".${closestMatch(prop.motion, VALID_SVG_PROP_MOTIONS)} Allowed: ${VALID_SVG_PROP_MOTIONS.join(", ")}`);
            }
            if (prop.attachTo !== undefined && !isStr(prop.attachTo)) {
              errors.push(`${pp}.attachTo: must be a non-empty string.`);
            }
            if (prop.attachPart !== undefined && (!isStr(prop.attachPart) || !VALID_SVG_ATTACH_PARTS.includes(prop.attachPart))) {
              errors.push(`${pp}.attachPart: invalid "${prop.attachPart}".${closestMatch(prop.attachPart, VALID_SVG_ATTACH_PARTS)} Allowed: ${VALID_SVG_ATTACH_PARTS.join(", ")}`);
            }
            if (isStr(prop.type) && manifest && Array.isArray(manifest.props) && !manifest.props.includes(prop.type)) {
              errors.push(`${pp}.type: "${prop.type}" is not valid for style "${sb.style}".${closestMatch(prop.type, manifest.props)} Allowed: ${manifest.props.join(", ")}`);
            }
            if (isStr(prop.asset) && catalog) {
              const found = lookupCatalogItem(catalog.propsById, prop.asset);
              if (!found.item) {
                errors.push(`${pp}.asset: unknown catalog prop "${prop.asset}".`);
              } else if (found.versionMismatch) {
                errors.push(`${pp}.asset: "${found.id}" version mismatch (requested ${found.version}, catalog has ${found.item.version}).`);
              }
            }
            if (prop.at !== undefined && !VALID_PROP_AT.includes(prop.at)) {
              errors.push(`${pp}.at: invalid "${prop.at}". Allowed: ${VALID_PROP_AT.join(", ")}`);
            }
            if (prop.layer !== undefined && !VALID_LAYERS.includes(prop.layer)) {
              errors.push(`${pp}.layer: invalid "${prop.layer}". Allowed: ${VALID_LAYERS.join(", ")}`);
            }
            if (prop.facing !== undefined && !VALID_FACING.includes(prop.facing)) {
              errors.push(`${pp}.facing: invalid "${prop.facing}". Allowed: ${VALID_FACING.join(", ")}`);
            }
            if (prop.scale !== undefined && (!isNum(prop.scale) || prop.scale <= 0 || prop.scale > 10)) {
              errors.push(`${pp}.scale: must be a number > 0 and <= 10.`);
            }
            if (prop.showAt !== undefined && (!isNum(prop.showAt) || prop.showAt < 0 || prop.showAt > 1)) {
              errors.push(`${pp}.showAt: must be a finite number in [0, 1].`);
            }
            if (prop.hideAt !== undefined && (!isNum(prop.hideAt) || prop.hideAt < 0 || prop.hideAt > 1)) {
              errors.push(`${pp}.hideAt: must be a finite number in [0, 1].`);
            }
            if (isNum(prop.showAt) && isNum(prop.hideAt) && prop.showAt >= prop.hideAt) {
              errors.push(`${pp}: invalid visibility window [${prop.showAt}, ${prop.hideAt}] (showAt must be < hideAt).`);
            }
            if (is3DLikeStyle(sb.style) && isStr(prop.type)) {
              const px = isNum(prop.x) ? prop.x : prop.at === "left" ? -1.5 : prop.at === "right" ? 1.5 : 0;
              const pz = isNum(prop.z) ? prop.z : 0;
              const roadCheck = isPropOnRoad(shot.scene, prop.type, px, pz);
              if (roadCheck.onRoad) {
                warnings.push(`${pp}: ${roadCheck.reason}`);
              }
            }
            if (isStr(prop.type) && SCENES_WITH_BUILTIN_DOOR.has(shot.scene)) {
              const doorTargets = collectOpenDoorTargets(shot);
              const targeted = isStr(prop.id) && doorTargets.has(prop.id);
              if (BUILTIN_DOOR_FORBIDDEN_PROPS.has(prop.type) && !targeted) {
                errors.push(`${pp}.type: floating "${prop.type}" is forbidden on "${shot.scene}" because the scene already has built-in architecture/doors.`);
              } else if (prop.type === "interactive_door" && !targeted) {
                warnings.push(`${pp}.type: "interactive_door" on "${shot.scene}" is unused by any open_door action; built-in door already exists.`);
              }
            }
          });
        }
      }

      if (shot.forma_parts !== undefined) {
        if (!Array.isArray(shot.forma_parts)) {
          errors.push(`${p}.forma_parts: must be an array.`);
        } else {
          if (!is3DLikeStyle(sb.style)) {
            warnings.push(`${p}.forma_parts: ignored unless style is "3d-diorama" or "2din3dland".`);
          }
          shot.forma_parts.forEach((part, fi) => {
            if (!isObj(part) || !isStr(part.id) || !isStr(part.pipe)) {
              errors.push(`${p}.forma_parts[${fi}]: must have non-empty "id" and "pipe" strings.`);
            }
          });
        }
      }

      // Cross-reference validation for items[], actor targets, door/seat types, and action timing
      const isContinue = shot.continuity === "continue";
      if (shot.continuity !== undefined && shot.continuity !== "reset" && shot.continuity !== "continue") {
        errors.push(`${p}.continuity: invalid "${shot.continuity}". Allowed: reset, continue`);
      }
      if (isContinue) {
        if (idx === 0 || !prevShotCtx) {
          errors.push(`${p}.continuity: "continue" is not allowed on the first shot.`);
        } else if (shot.scene !== prevShotCtx.scene) {
          errors.push(`${p}.continuity: "continue" requires same scene as previous shot ("${prevShotCtx.scene}" != "${shot.scene}"). Use "reset" when changing locations.`);
        }
      }

      const effectiveShot =
        is3DLikeStyle(sb.style) && (shot.explainerLayout || (Array.isArray(shot.mechanisms) && shot.mechanisms.length > 0))
          ? applyExplainerLayout(shot, { style: sb.style })
          : shot;

      const resolved = resolveShotInputs(effectiveShot, prevShotCtx);
      const effectiveProps = resolved.props;
      const effectiveActors = resolved.actors;

      const shotPropTypes = new Map();
      const propPlacements = new Map();
      effectiveProps.forEach((prop, pi) => {
        if (!isObj(prop)) return;
        const isChar = prop.type === "character" || prop.type === "person" || Boolean(prop.cast || prop.character);
        let rType = prop.type || null;
        if (!rType && prop.asset && catalog) {
          rType = lookupCatalogItem(catalog.propsById, prop.asset).item?.rendererType || null;
        }
        const pid = prop.id || `${rType || "prop"}-${pi}`;
        shotPropTypes.set(pid, rType);
        if (!isChar && catalog) {
          const pl = resolvePlacement(catalog, shot.scene, prop, false, { style: sb.style });
          propPlacements.set(pid, {
            x: pl.x,
            y: pl.y,
            z: pl.z,
            rotationY: pl.rotationY,
            scale: pl.scale,
            rendererType: pl.rendererType,
          });
        }
      });

      const shotActorIds = new Set();
      const actorBasePlacements = new Map();
      effectiveActors.forEach((actor, ai) => {
        if (!isObj(actor)) return;
        const aid = actor.id || actor.cast || `actor-${ai}`;
        shotActorIds.add(aid);
        if (catalog) {
          const lookRes = resolveCharacterLook(catalog, actor, sb.cast || {});
          const pl = resolvePlacement(catalog, shot.scene, actor, true, { style: sb.style });
          actorBasePlacements.set(aid, {
            x: pl.x,
            y: pl.y,
            z: pl.z,
            rotationY: pl.rotationY,
            scale: lookRes.scale || 1,
            height: Number(lookRes.look?.body?.height ?? 1.0),
            actor,
          });
        }
      });

      if (is3DLikeStyle(sb.style) && Array.isArray(effectiveShot.mechanisms) && effectiveShot.mechanisms.length > 0 && effectiveActors.length > 0) {
        const actorPosList = effectiveActors.map((actor, ai) => {
          const aid = actor?.id || actor?.cast || `actor-${ai}`;
          const base = actorBasePlacements.get(aid);
          if (base) {
            return { id: aid, x: base.x, y: base.y ?? 0, z: base.z };
          }
          const fallbackX = isNum(actor?.x) ? actor.x : actor?.at === "left" ? -0.8 : actor?.at === "right" ? 0.8 : 0;
          const fallbackY = isNum(actor?.y) ? actor.y : 0;
          const fallbackZ = isNum(actor?.z) ? actor.z : 0.5;
          return { id: aid, x: fallbackX, y: fallbackY, z: fallbackZ };
        });

        effectiveShot.mechanisms.forEach((m, mi) => {
          if (!isObj(m) || !VALID_MECHANISM_TYPES.includes(String(m.type || ""))) return;
          const fp = getMechanismFootprint(m);
          const mLabel = `${m.type} "${m.id || mi}"`;
          if (fp.isFloorStanding) {
            const minDx = 0.38 + fp.halfW + 0.12;
            const minDz = 0.38 + fp.halfD + 0.20;
            for (const a of actorPosList) {
              if (Math.abs(a.x - fp.x) < minDx && Math.abs(a.z - fp.z) < minDz) {
                warnings.push(
                  `${p} (${shot.id || "?"}): [actor-mechanism-overlap] actor "${a.id}" at (${a.x.toFixed(2)}, ${a.z.toFixed(2)}) overlaps ${mLabel} at (${fp.x.toFixed(2)}, ${fp.z.toFixed(2)}) (requires |dx| >= ${minDx.toFixed(2)}m or |dz| >= ${minDz.toFixed(2)}m).`
                );
              }
            }
          } else if (m.type === "bulb" || (m.type === "emitter_indicator" && (!m.kind || m.kind === "bulb"))) {
            const s = isNum(m.scale) && m.scale > 0 ? m.scale : 1;
            const cordLength = Math.max(0.05, isNum(m.cordLength) ? m.cordLength : 0.65) * s;
            const glassY = fp.y - cordLength;
            for (const a of actorPosList) {
              const dist = Math.hypot(a.x - fp.x, a.z - fp.z);
              if (glassY >= a.y + 1.15 && glassY <= a.y + 2.15 && dist < 0.58) {
                warnings.push(
                  `${p} (${shot.id || "?"}): [bulb-face-overlap] ${m.type} "${m.id || mi}" glass at y=${glassY.toFixed(2)}m overlaps actor "${a.id}" head band [${(a.y + 1.15).toFixed(2)}..${(a.y + 2.15).toFixed(2)}] (horizontal dist ${dist.toFixed(2)}m < 0.58m).`
                );
              }
            }
          }
        });
      }

      const shotMechIds = new Set();
      if (Array.isArray(effectiveShot.mechanisms)) {
        for (const m of effectiveShot.mechanisms) {
          if (isObj(m) && isStr(m.id)) shotMechIds.add(m.id.trim());
        }
      }
      const isMechanismTarget = (targetVal) => {
        if (!isStr(targetVal)) return false;
        const raw = targetVal.trim();
        const dotIdx = raw.indexOf(".");
        const baseId = dotIdx >= 0 ? raw.slice(0, dotIdx) : raw;
        const socket = dotIdx >= 0 ? raw.slice(dotIdx + 1) : null;
        if (!baseId || !shotMechIds.has(baseId)) return false;
        return socket === null || VALID_MECHANISM_SOCKETS.has(socket) ||
          (socket === "knife" && effectiveShot.mechanisms.some((m) =>
            m?.id === baseId && m.type === "cut_potato" && m.showKnife === true));
      };
      const isAssetTarget = (targetVal) => {
        if (!isStr(targetVal) || !isObj(sb.assets)) return false;
        const baseKey = targetVal.trim().split(".")[0];
        return Boolean(baseKey) && Object.prototype.hasOwnProperty.call(sb.assets, baseKey);
      };

      const shotItemIds = new Set();
      if (isContinue && prevShotCtx?.snapshot?.items) {
        for (const id of prevShotCtx.snapshot.items.keys()) shotItemIds.add(id);
      }
      if (shot.items !== undefined) {
        if (!Array.isArray(shot.items)) {
          errors.push(`${p}.items: must be an array.`);
        } else {
          const localItemIds = new Set();
          shot.items.forEach((it, ii) => {
            const ip = `${p}.items[${ii}]`;
            if (!isObj(it)) {
              errors.push(`${ip}: must be an object.`);
              return;
            }
            if (!isStr(it.id)) {
              errors.push(`${ip}.id: must be a non-empty string.`);
            } else if (localItemIds.has(it.id)) {
              errors.push(`${ip}.id: duplicate item id "${it.id}".`);
            } else {
              localItemIds.add(it.id);
              shotItemIds.add(it.id);
            }
            if (!isStr(it.type)) {
              errors.push(`${ip}.type: must be a non-empty string.`);
            } else if (manifest && Array.isArray(manifest.handItems) && !manifest.handItems.includes(it.type)) {
              errors.push(`${ip}.type: "${it.type}" is not a valid hand item.${closestMatch(it.type, manifest.handItems)} Allowed: ${manifest.handItems.join(", ")}`);
            }
            if (it.onProp !== undefined && !shotPropTypes.has(it.onProp)) {
              errors.push(`${ip}.onProp: prop "${it.onProp}" does not exist in ${p}.props.`);
            }
            if (it.owner !== undefined && !shotActorIds.has(it.owner)) {
              errors.push(`${ip}.owner: actor "${it.owner}" does not exist in ${p}.actors.`);
            }
          });
        }
      }

      if (sb.style === "2din3dland" && shot.focusTarget !== undefined) {
        const focus = shot.focusTarget;
        const actorFocus = (focus === "feet" || focus === "face") && shotActorIds.size > 0;
        const mechanismFocus = isMechanismTarget(focus);
        if (!isStr(focus) || !(actorFocus || shotActorIds.has(focus) || shotPropTypes.has(focus) || shotItemIds.has(focus) || mechanismFocus)) {
          errors.push(`${p}.focusTarget: target "${focus}" or its socket does not exist in this shot.`);
        }
      }

      const validateStep = (step, sp, actorId, isSequenceStep = false) => {
        const act = step.action;
        const ctxTag = `${p} (${shot.id || "?"}) actor "${actorId}" action "${act || "?"}"`;
        if (isSequenceStep && !isStr(act)) {
          errors.push(`${ctxTag} [${sp}]: sequence step requires a non-empty "action".`);
        } else if (act !== undefined && manifest && Array.isArray(manifest.actions) && !manifest.actions.includes(act)) {
          errors.push(`${ctxTag} [${sp}.action]: "${act}" is not valid.${closestMatch(act, manifest.actions)} Allowed: ${manifest.actions.join(", ")}`);
        }
        const s = step.start ?? step.actionStart;
        const e = step.end ?? step.actionEnd;
        if (s !== undefined && (!isNum(s) || s < 0 || s > 1)) {
          errors.push(`${ctxTag} [${sp}.start]: must be a finite number in [0, 1].`);
        }
        if (e !== undefined && (!isNum(e) || e < 0 || e > 1)) {
          errors.push(`${ctxTag} [${sp}.end]: must be a finite number in [0, 1].`);
        }
        if (isNum(s) && isNum(e) && s >= e) {
          errors.push(`${ctxTag} [${sp}]: invalid time window [${s}, ${e}] (start must be < end).`);
        }
        if (step.transferAt !== undefined) {
          if (!isNum(step.transferAt) || step.transferAt < 0 || step.transferAt > 1) {
            errors.push(`${ctxTag} [${sp}.transferAt]: must be a finite number in [0, 1].`);
          } else if (isNum(s) && isNum(e) && (step.transferAt < s || step.transferAt > e)) {
            errors.push(`${ctxTag} [${sp}.transferAt]: (${step.transferAt}) must fall within [${s}, ${e}].`);
          }
        }
        if (step.from !== undefined && !isVec2(step.from)) {
          errors.push(`${ctxTag} [${sp}.from]: must be a [x, z] pair of finite numbers.`);
        }
        if (step.to !== undefined && !isVec2(step.to)) {
          errors.push(`${ctxTag} [${sp}.to]: must be a [x, z] pair of finite numbers.`);
        }
        if (step.placePos !== undefined && !isVec3(step.placePos)) {
          errors.push(`${ctxTag} [${sp}.placePos]: must be a [x, y, z] triple of finite numbers.`);
        }
        if (step.angle !== undefined && !isNum(step.angle)) {
          errors.push(`${ctxTag} [${sp}.angle]: must be a finite number.`);
        }
        if (step.faceEnd !== undefined && !isNum(step.faceEnd)) {
          errors.push(`${ctxTag} [${sp}.faceEnd]: must be a finite number.`);
        }
        if (step.waypoints !== undefined) {
          if (!Array.isArray(step.waypoints) || step.waypoints.some((w) => !isVec2(w))) {
            errors.push(`${ctxTag} [${sp}.waypoints]: must be an array of [x, z] numeric pairs.`);
          }
        }
        if (step.seatSlot !== undefined && !VALID_SEAT_SLOTS.includes(step.seatSlot)) {
          errors.push(`${ctxTag} [${sp}.seatSlot]: invalid "${step.seatSlot}". Allowed: ${VALID_SEAT_SLOTS.join(", ")}`);
        }

        // Strict required fields & target/object cross-references per action
        if (step.object !== undefined && !shotItemIds.has(step.object)) {
          errors.push(`${ctxTag} [${sp}.object]: item "${step.object}" does not exist in ${p}.items (or carried over from previous shot).`);
        }
        if (act === "pick_up") {
          if (!isStr(step.object)) {
            errors.push(`${ctxTag} [${sp}.object]: pick_up requires a non-empty "object" item id.`);
          }
        }
        if (act === "put_down") {
          if (!isStr(step.object)) {
            errors.push(`${ctxTag} [${sp}.object]: put_down requires a non-empty "object" item id.`);
          }
          if (step.onProp !== undefined && !shotPropTypes.has(step.onProp)) {
            errors.push(`${ctxTag} [${sp}.onProp]: prop "${step.onProp}" does not exist in ${p}.props.`);
          }
        }
        if (act === "hand_over") {
          if (!isStr(step.object)) {
            errors.push(`${ctxTag} [${sp}.object]: hand_over requires a non-empty "object" item id.`);
          }
          if (!isStr(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: hand_over requires a non-empty receiver actor "target".`);
          } else if (!shotActorIds.has(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: receiver actor "${step.target}" does not exist in ${p}.actors.`);
          } else if (step.target === actorId) {
            errors.push(`${ctxTag} [${sp}.target]: actor "${actorId}" cannot hand_over to themselves.`);
          }
        }
        if (act === "open_door") {
          if (!isStr(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: open_door requires a non-empty door prop "target".`);
          } else if (!shotPropTypes.has(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: door prop "${step.target}" does not exist in ${p}.props.`);
          } else if (!DOOR_TYPES.has(shotPropTypes.get(step.target))) {
            errors.push(`${ctxTag} [${sp}.target]: prop "${step.target}" has type "${shotPropTypes.get(step.target)}", expected interactive_door or doorframe.`);
          }
        }
        const seatTarget = step.seatOn || (act === "sit_talk" ? step.target : undefined);
        if (act === "sit_talk" && !isStr(seatTarget)) {
          errors.push(`${ctxTag} [${sp}.seatOn]: sit_talk requires a seatable furniture prop via "seatOn" (or "target").`);
        } else if (seatTarget !== undefined && act !== "ride_moto" && act !== "drive_car") {
          if (!shotPropTypes.has(seatTarget)) {
            errors.push(`${ctxTag} [${sp}.seatOn]: furniture prop "${seatTarget}" does not exist in ${p}.props.`);
          } else if (!SEATABLE_TYPES.has(shotPropTypes.get(seatTarget))) {
            errors.push(`${ctxTag} [${sp}.seatOn]: prop "${seatTarget}" has type "${shotPropTypes.get(seatTarget)}", which is not seatable (${[...SEATABLE_TYPES].join(", ")}).`);
          }
        }
        if (act === "ride_moto" || act === "drive_car") {
          const vehTarget = step.target || step.seatOn;
          if (vehTarget !== undefined) {
            if (!isStr(vehTarget)) {
              errors.push(`${ctxTag} [${sp}.target]: vehicle target must be a non-empty prop id.`);
            } else if (!shotPropTypes.has(vehTarget)) {
              errors.push(`${ctxTag} [${sp}.target]: vehicle prop "${vehTarget}" does not exist in ${p}.props.`);
            } else if (!VEHICLE_TYPES.has(shotPropTypes.get(vehTarget))) {
              errors.push(`${ctxTag} [${sp}.target]: prop "${vehTarget}" has type "${shotPropTypes.get(vehTarget)}", expected a vehicle (${[...VEHICLE_TYPES].join(", ")}).`);
            }
          }
        }
        if (act === "walk") {
          if (step.to === undefined && !isStr(step.seatOn) && !isStr(step.target)) {
            errors.push(`${ctxTag} [${sp}]: walk requires a destination ("to", "seatOn", or "target").`);
          } else if (step.to === undefined && isStr(step.target) && !shotPropTypes.has(step.target) && !shotActorIds.has(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: walk target "${step.target}" does not exist in ${p} (props or actors).`);
          }
        }
        if (act === "look_at") {
          if (isSequenceStep && !isStr(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: look_at in sequence requires a "target" (actor, prop, or item).`);
          } else if (step.target !== undefined && !shotActorIds.has(step.target) && !shotPropTypes.has(step.target) && !shotItemIds.has(step.target) && !isMechanismTarget(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: look_at target "${step.target}" does not exist in ${p} (actors, props, items, or mechanisms).`);
          }
        }
        if (sb.version === 2 && act === "point_at" && !isStr(step.target) && !isVec3(step.target)) {
          errors.push(`${shot.id || p} / ${actorId} / point_at / target missing`);
        } else if (VALID_IK_ACTIONS.has(act) && step.target !== undefined) {
          if (!isStr(step.target) && !isVec3(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: target must be a non-empty id string or [x, y, z] triple.`);
          } else if (
            isStr(step.target) &&
            !shotActorIds.has(step.target) &&
            !shotPropTypes.has(step.target) &&
            !shotItemIds.has(step.target) &&
            !isMechanismTarget(step.target) &&
            !(sb.version === 2 && isAssetTarget(step.target))
          ) {
            errors.push(`${ctxTag} [${sp}.target]: target "${step.target}" does not exist in ${p} (actors, props, items, or mechanisms).`);
          }
        }
        if ([
          "drop_spill", "throw_at", "sword_clash", "cast_spell", "knockback", "fall_down",
          "splash_throw", "staff_strike", "hold_hands", "drag_actor", "dragged", "shove", "pushed", "hit_launch",
        ].includes(act) && step.target !== undefined) {
          if (!isStr(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: target must be a non-empty string.`);
          } else if (!shotActorIds.has(step.target) && !shotPropTypes.has(step.target) && !shotItemIds.has(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: target "${step.target}" does not exist in ${p} (actors, props, or items).`);
          }
        }
      };

      (Array.isArray(shot.actors) ? shot.actors : []).forEach((actor, ai) => {
        if (!isObj(actor)) return;
        const ap = `${p}.actors[${ai}]`;
        const aid = actor.id || actor.cast || `actor-${ai}`;
        for (const coord of ["x", "y", "z", "rotationY"]) {
          if (actor[coord] !== undefined && !isNum(actor[coord])) {
            errors.push(`${p} (${shot.id || "?"}) actor "${aid}" [${ap}.${coord}]: must be a finite number.`);
          }
        }
        if (actor.lookAtTarget !== undefined) {
          if (!shotActorIds.has(actor.lookAtTarget) && !shotPropTypes.has(actor.lookAtTarget) && !shotItemIds.has(actor.lookAtTarget) && !isMechanismTarget(actor.lookAtTarget)) {
            errors.push(`${p} (${shot.id || "?"}) actor "${aid}" [${ap}.lookAtTarget]: target "${actor.lookAtTarget}" does not exist in ${p}.`);
          }
        }
        validateStep(actor, ap, aid, false);
        if (actor.sequence !== undefined) {
          if (!Array.isArray(actor.sequence)) {
            errors.push(`${p} (${shot.id || "?"}) actor "${aid}" [${ap}.sequence]: must be an array.`);
          } else {
            let prevWin = null;
            actor.sequence.forEach((st, si) => {
              if (!isObj(st)) {
                errors.push(`${p} (${shot.id || "?"}) actor "${aid}" [${ap}.sequence[${si}]]: must be an object.`);
                return;
              }
              validateStep(st, `${ap}.sequence[${si}]`, aid, true);
              const curStart = st.start !== undefined ? st.start : 0;
              const curEnd = st.end !== undefined ? st.end : 1;
              if (isNum(curStart) && isNum(curEnd) && curStart < curEnd) {
                if (prevWin) {
                  if (curStart < prevWin.start - 1e-6) {
                    errors.push(`${p} (${shot.id || "?"}) actor "${aid}" action "${st.action || "?"}": sequence[${si}] starts at ${curStart} before previous step sequence[${prevWin.idx}] action "${prevWin.action}" (${prevWin.start}) — steps must be chronologically ordered.`);
                  } else if (curStart < prevWin.end - 1e-6) {
                    errors.push(`${p} (${shot.id || "?"}) actor "${aid}" action "${st.action || "?"}": sequence[${si}] [${curStart}, ${curEnd}] overlaps previous step sequence[${prevWin.idx}] action "${prevWin.action}" [${prevWin.start}, ${prevWin.end}].`);
                  }
                }
                prevWin = { start: curStart, end: curEnd, action: st.action || "?", idx: si };
              }
            });
          }
        }
      });

      // Dry-run precondition simulation for 3d-diorama (catches invalid ownership, reach, occupied seats!)
      const carryOver = resolved.carryOver;
      let endSnapshot = null;
      if (is3DLikeStyle(sb.style) && catalog && actorBasePlacements.size > 0) {
        const sampleTimes = new Set([0, 1]);
        for (const base of actorBasePlacements.values()) {
          for (const st of normalizeActorSteps(base.actor, base)) {
            sampleTimes.add(st.start);
            sampleTimes.add(st.transferAt);
            sampleTimes.add(st.end);
          }
        }
        const reportedErrs = new Set();
        for (const tp of [...sampleTimes].sort((a, b) => a - b)) {
          const sim = evaluateShotInteractions(shot, propPlacements, actorBasePlacements, tp, carryOver);
          for (const pe of sim.preconditionErrors) {
            if (!reportedErrs.has(pe.message)) {
              reportedErrs.add(pe.message);
              errors.push(`${p} (${shot.id || "?"}): [${pe.type}] ${pe.message}`);
            }
          }
          if (tp === 1) endSnapshot = buildShotEndSnapshot(sim);
        }
      }
      prevShotCtx = { scene: shot.scene, shot, props: effectiveProps, actors: effectiveActors, snapshot: endSnapshot };
    });

    const usesStoryHud = sb.shots.some(
      (s) => isObj(s) && (s.contextHud || s.factToast || s.statCard || s.rankCard || s.stampGrid)
    );
    if (usesStoryHud && sb.shots.length >= 2 && isObj(sb.shots[0]) && isStr(sb.shots[0].t)) {
      const hookText = stripAccentMarkers(sb.shots[0].t);
      const hasHookCue = /(\?|ไหม|ยังไง|แบบไหน|เท่าไร|ถ้า|ทำไม|เกิดอะไร|จะเกิด|ผลลัพธ์|ระวัง|อย่า|รู้ไหม|เมื่อไร|เคย|what if|why|how)/iu.test(hookText);
      if (!hasHookCue) {
        warnings.push(
          `shots[0] (${sb.shots[0].id || "?"}): [weak-opening-hook] Story HUD explainer opening lacks clear stakes/what-if/question hook (e.g. "ถ้าคุณ... จะเกิดอะไร/ยังไง?").`
        );
      }
    }

    // Anti-slop guardrails (non-breaking warnings; fail under --strict)
    const WHITE_HUD_CARDS = ["statCard", "rankCard", "stampGrid", "compareCard", "factToast", "contextHud"];
    if (sb.narrativeMode === "story") {
      for (let i = 0; i < sb.shots.length; i++) {
        const s = sb.shots[i];
        if (!isObj(s)) continue;
        const hitCards = WHITE_HUD_CARDS.filter((k) => s[k] !== undefined && s[k] !== null && s[k] !== false);
        if (hitCards.length > 0) {
          warnings.push(
            `shots[${i}] (${s.id || "?"}): [story-mode-hud-card] narrativeMode "story" shot contains white HUD card(s) (${hitCards.join(", ")}); remove them or switch narrativeMode to "explainer".`
          );
        }
      }
    }

    let sameFramingRun = 0;
    let sameCameraRun = 0;
    let prevScene = null;
    let prevCam = null;
    let prevCamOnly = null;
    for (let i = 0; i < sb.shots.length; i++) {
      const s = sb.shots[i];
      if (!isObj(s) || !isStr(s.scene)) {
        sameFramingRun = 0;
        sameCameraRun = 0;
        prevScene = null;
        prevCam = null;
        prevCamOnly = null;
        continue;
      }
      const scene = s.scene.trim();
      const cam = isStr(s.camera) ? s.camera.trim() : "static";
      if (scene === prevScene && cam === prevCam) {
        sameFramingRun += 1;
        if (sameFramingRun === 3) {
          warnings.push(
            `shots[${i}] (${s.id || "?"}): [repetitive-framing] 3+ consecutive shots reuse identical scene "${scene}" and camera "${cam}". Vary camera or scene.`
          );
        }
      } else {
        sameFramingRun = 1;
        prevScene = scene;
        prevCam = cam;
      }
      if (cam === prevCamOnly) {
        sameCameraRun += 1;
        if (sameCameraRun === 3) {
          warnings.push(
            `shots[${i}] (${s.id || "?"}): [repetitive-camera] 3+ consecutive shots repeat camera "${cam}". Vary camera framing.`
          );
        }
      } else {
        sameCameraRun = 1;
        prevCamOnly = cam;
      }
    }

    const longPauseShots = sb.shots.filter((s) => isObj(s) && s.pause !== undefined && Number(s.pause) > 0.4);
    if (longPauseShots.length > 2) {
      warnings.push(
        `shots: [excessive-pauses] ${longPauseShots.length} shots have pause > 0.4s (${longPauseShots.map((s) => s.id || "?").join(", ")}); reserve long pauses for intentional silent beats.`
      );
    }

    const NUMERIC_STAT_RE = /(?:\d[\d.,]*\s*(?:°C|องศา|%|บาท|เท่า|อันดับ|นาที|วินาที|ก้าว|ครั้ง)|อันดับ\s*\d+)/iu;
    const numericStatShots = sb.shots.filter(
      (s) => isObj(s) && isStr(s.t) && NUMERIC_STAT_RE.test(stripAccentMarkers(s.t))
    );
    const hasVisualProof = sb.shots.some(
      (s) => isObj(s) && (s.statCard || s.rankCard || s.compareCard || s.factToast || s.counter || (Array.isArray(s.mechanisms) && s.mechanisms.length > 0))
    );
    if (numericStatShots.length >= 3 && !hasVisualProof) {
      warnings.push(
        `shots: [missing-visual-proof] ${numericStatShots.length} shots cite numeric stats/units without visual proof (statCard, rankCard, compareCard, factToast, counter, or mechanisms).`
      );
    }

    const isThaiStoryboard = sb.shots.some((s) => isObj(s) && isStr(s.t) && /[\u0E00-\u0E7F]/u.test(s.t));
    const hasCaptionEmphasis = sb.shots.some((s) => isObj(s) && isStr(s.t) && /\[[^\]]+\]/.test(s.t));
    const hasRedPillEmphasis = sb.shots.some((s) => isObj(s) && isStr(s.t) && /\[![^!\]]+!\]/.test(s.t));
    if (isThaiStoryboard && sb.shots.length >= 6 && usesStoryHud) {
      if (!hasCaptionEmphasis) {
        warnings.push(
          `shots: [missing-caption-emphasis] Thai Story HUD storyboard (${sb.shots.length} shots) has zero [...] or [!...!] caption highlight markers in shot.t.`
        );
      } else if (!hasRedPillEmphasis) {
        warnings.push(
          `shots: [missing-caption-emphasis] Thai Story HUD storyboard (${sb.shots.length} shots) uses [gold] but has zero Tier-2 [!red pill!] punchline markers in shot.t.`
        );
      }
    }

    const hasVoiceCast = isObj(sb.voice?.cast) && Object.keys(sb.voice.cast).length > 0;
    const hasAnyShotSpeaker = sb.shots.some((s) => isObj(s) && isStr(s.speaker));
    const storyboardHasCastOrSpeakers = hasVoiceCast || hasAnyShotSpeaker;
    if (storyboardHasCastOrSpeakers) {
      const missingSpeakerShots = sb.shots.filter((s) => {
        if (!isObj(s) || isStr(s.speaker)) return false;
        if (s.silent === true) return false;
        const shotText = isStr(s.t) ? s.t : (isStr(s.text) ? s.text : (isStr(s.say) ? s.say : ""));
        if (!isStr(shotText)) return false;
        return true;
      });
      if (missingSpeakerShots.length > 0) {
        const sampleIds = missingSpeakerShots
          .slice(0, 5)
          .map((s) => s.id || s.key || "?")
          .join(", ");
        const more = missingSpeakerShots.length > 5 ? ` (+${missingSpeakerShots.length - 5} more)` : "";
        warnings.push(
          `shots: [missing-speaker] ${missingSpeakerShots.length} shot(s) omit shot.speaker (${sampleIds}${more}) while voice.cast or other speakers are configured; explicitly set "speaker": "narrator" on narration shots so actors do not lip-sync to narrator lines.`
        );
      }
    }

    if (sb.shots.length >= 6) {
      const allActors = sb.shots.flatMap((s) => (isObj(s) && Array.isArray(s.actors) ? s.actors.filter(isObj) : []));
      if (allActors.length > 0) {
        const hasAnyAction = allActors.some((a) => isStr(a.action));
        const hasAnySequence = allActors.some((a) => Array.isArray(a.sequence) && a.sequence.length > 0);
        const distinctPoses = new Set(allActors.map((a) => (isStr(a.pose) ? a.pose.trim() : "idle")));
        if ((!hasAnyAction && !hasAnySequence) || distinctPoses.size <= 1) {
          warnings.push(
            `shots: [static-actors-all-shots] ${sb.shots.length} shots include ${allActors.length} actor placement(s) with no actions/sequences or <= 1 distinct pose; add actions (walk/run/sit_talk/point_at/hold) and varied poses so characters feel alive.`
          );
        }
      }
    }

    const GENERIC_SPEAKER_LABELS = new Set([
      "เธอ", "เขา", "ฉัน", "ผม", "คุณ", "ผู้ชาย", "ผู้หญิง", "คนพากย์",
      "hero", "narrator", "character", "actor", "he", "she", "you", "me",
    ]);
    const PHONE_VERB_RE = /(?:เลื่อนจอ|ไถจอ|ดูมือถือ|เล่นมือถือ|กดมือถือ|โทร\s*\d+)/u;
    const MOVE_VERB_RE = /(?:วิ่ง|พุ่งเข้า|เดินไป|เดินชน|เดินเข้า|เดินออก)/u;
    const DOOR_VERB_RE = /(?:เปิดประตู|ประตูเปิด)/u;
    const SLEEP_VERB_RE = /(?:นอนหลับ|นอนไป|เข้านอน|นอนชด|นอนอยู่)/u;
    const STORY_FIGURE_NOUN_RE = /(?:เงา|คนยืน|ข้างหลัง|ใครบางคน|ผี)/u;
    const MOVE_ACTIONS = new Set(["walk", "run", "walk_in", "approach_walk", "approach_run", "knockback", "fall_down"]);
    const RESTING_POSES = new Set(["sitting", "fall_down", "crouch", "kneel", "knockback"]);
    const OPEN_MOUTH_NARRATOR_EXPRS = new Set(["shock", "sleepy"]);

    const clockEntries = [];
    for (let i = 0; i < sb.shots.length; i++) {
      const s = sb.shots[i];
      if (!isObj(s)) continue;
      const sid = s.id || s.key || `#${i}`;
      const shotActors = Array.isArray(s.actors) ? s.actors.filter(isObj) : [];
      const shotProps = Array.isArray(s.props) ? s.props.filter(isObj) : [];

      if (isStr(s.speakerLabel) && GENERIC_SPEAKER_LABELS.has(s.speakerLabel.trim().toLowerCase())) {
        warnings.push(
          `shots[${i}] (${sid}): [generic-speaker-label] speakerLabel "${s.speakerLabel.trim()}" is a generic pronoun/placeholder; use a real Thai character name (e.g. "แก่น", "มิ้นท์", "ต้น").`
        );
      }

      const isNarratorShot =
        (isStr(s.speaker) && s.speaker.trim().toLowerCase() === "narrator") ||
        (!isStr(s.speaker) && storyboardHasCastOrSpeakers);
      if (isNarratorShot && shotActors.length > 0) {
        const gaping = shotActors.find(
          (a) => a.talking !== true && isStr(a.expression) && OPEN_MOUTH_NARRATOR_EXPRS.has(a.expression.trim().toLowerCase())
        );
        if (gaping) {
          warnings.push(
            `shots[${i}] (${sid}): [narrator-open-mouth-expression] actor "${gaping.id || gaping.cast || "?"}" uses open-mouth expression "${gaping.expression}" on a narrator shot; use a closed-mouth expression ("serious", "scared", "tired", "sad", "surprised") unless talking: true.`
          );
        }
      }

      if (isStr(s.t) && shotActors.length > 0) {
        const plainT = stripAccentMarkers(s.t);
        const actorActions = new Set();
        for (const a of shotActors) {
          if (isStr(a.action)) actorActions.add(a.action.trim());
          if (Array.isArray(a.sequence)) {
            for (const step of a.sequence) {
              if (isObj(step) && isStr(step.action)) actorActions.add(step.action.trim());
            }
          }
        }
        if (PHONE_VERB_RE.test(plainT)) {
          const hasPhone =
            shotActors.some((a) => isStr(a.hold) && /phone/i.test(a.hold)) ||
            shotProps.some((pr) => (isStr(pr.type) && /phone/i.test(pr.type)) || (isStr(pr.svg) && /phone/i.test(pr.svg))) ||
            (Array.isArray(s.svgOverlays) && s.svgOverlays.some((ov) => isObj(ov) && ov.slot === "phone-screen"));
          if (!hasPhone) {
            warnings.push(
              `shots[${i}] (${sid}): [verb-visual-mismatch] narration mentions phone/scrolling/calling without an actor holding "phone" (add hold: "phone" or a phone prop).`
            );
          }
        }
        if (MOVE_VERB_RE.test(plainT)) {
          const hasMove =
            [...actorActions].some((act) => MOVE_ACTIONS.has(act)) ||
            shotActors.some((a) => isStr(a.pose) && (a.pose === "walking" || a.pose === "running"));
          if (!hasMove) {
            warnings.push(
              `shots[${i}] (${sid}): [verb-visual-mismatch] narration describes walking/running/bumping without a movement action (walk/run/walk_in) on any actor.`
            );
          }
        }
        if (DOOR_VERB_RE.test(plainT) && !actorActions.has("open_door")) {
          warnings.push(
            `shots[${i}] (${sid}): [verb-visual-mismatch] narration mentions opening a door without action: "open_door".`
          );
        }
        if (SLEEP_VERB_RE.test(plainT)) {
          const anyResting = shotActors.some(
            (a) =>
              (isStr(a.pose) && RESTING_POSES.has(a.pose.trim())) ||
              a.action === "sit_talk" ||
              a.action === "fall_down" ||
              isStr(a.seatOn)
          );
          if (!anyResting) {
            warnings.push(
              `shots[${i}] (${sid}): [verb-visual-mismatch] narration describes sleeping/resting while all actors are standing upright; use pose: "sitting"/"fall_down" or seatOn.`
            );
          }
        }
        if (STORY_FIGURE_NOUN_RE.test(plainT)) {
          const hasSilhouetteActor = shotActors.some((a) => a.silhouette === true);
          const hasHorrorEffect =
            Array.isArray(s.effects) && s.effects.some((ef) => ef === "ghost-orbs" || ef === "fog-heavy");
          if (!hasSilhouetteActor && !hasHorrorEffect) {
            warnings.push(
              `shots[${i}] (${sid}): [missing-story-visual] narration mentions a shadow/figure/ghost without a silhouette actor (silhouette: true) or horror atmosphere effect ("ghost-orbs"/"fog-heavy").`
            );
          }
        }
      }

      if (isObj(s.contextHud) && isStr(s.contextHud.time)) {
        const m = s.contextHud.time.trim().match(/^(\d{1,2}):(\d{2})$/);
        if (m) {
          const hh = Number(m[1]);
          const mm = Number(m[2]);
          if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
            clockEntries.push({ shotIdx: i, sid, raw: s.contextHud.time.trim(), mins: hh * 60 + mm });
          }
        }
      }
    }

    if (clockEntries.length >= 3) {
      let forwardSteps = 0;
      for (let k = 1; k < clockEntries.length; k++) {
        if (clockEntries[k].mins > clockEntries[k - 1].mins) forwardSteps += 1;
      }
      if (forwardSteps > 0) {
        for (let k = 1; k < clockEntries.length; k++) {
          const prev = clockEntries[k - 1];
          const curr = clockEntries[k];
          const isMidnightRollover = prev.mins >= 22 * 60 && curr.mins <= 5 * 60;
          if (prev.mins - curr.mins > 60 && !isMidnightRollover) {
            warnings.push(
              `shots[${curr.shotIdx}] (${curr.sid}): [hud-time-regression] contextHud.time jumped backward from "${prev.raw}" to "${curr.raw}" without crossing midnight.`
            );
          }
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    storyboard: sb,
    manifest,
    elapsedMs: +(performance.now() - t0).toFixed(2),
  };
}

/**
 * Auto-sanitize common low/mid-tier model mistakes in a storyboard object:
 * - fills missing meta / voice defaults
 * - snaps typo'd enums (style, mood, scene, camera, lighting, pose, action, expression, hold, effects, hair.style, prop.type)
 * - fills missing or duplicate shot ids & keys
 * - spreads overlapping actors sharing the same `at` slot across left/center/right
 * - normalizes out-of-range pauses and actionStart/actionEnd windows
 *
 * Returns a deep-cloned fixed storyboard + human-readable `fixes[]` log.
 */
export function sanitizeStoryboard(input, options = {}) {
  const engineRoot = options.engineRoot || ENGINE_ROOT;
  const raw = typeof input === "string" ? JSON.parse(fs.readFileSync(input, "utf8")) : input;
  const sb = structuredClone(isObj(raw) ? raw : {});
  const fixes = [];

  const snapField = (obj, field, allowed, label, fallback = null) => {
    if (!Array.isArray(allowed) || allowed.length === 0) return;
    const cur = obj[field];
    if (cur === undefined) return;
    if (typeof cur === "string" && allowed.includes(cur)) return;
    const hit = typeof cur === "string" ? findClosestEnum(cur, allowed) : null;
    const next = hit || fallback;
    if (next && next !== cur) {
      fixes.push(`${label}: "${cur}" -> "${next}"`);
      obj[field] = next;
    }
  };

  if (!isObj(sb.meta)) {
    sb.meta = { title: "Untitled Story", fps: 30, width: 1080, height: 1920 };
    fixes.push("meta: created default 1080x1920 @ 30fps");
  } else {
    if (!isStr(sb.meta.title)) { sb.meta.title = "Untitled Story"; fixes.push('meta.title: set default "Untitled Story"'); }
    if (!Number.isInteger(sb.meta.fps) || sb.meta.fps < 1 || sb.meta.fps > 120) { sb.meta.fps = 30; fixes.push("meta.fps: set 30"); }
    if (!Number.isInteger(sb.meta.width) || sb.meta.width < 120) { sb.meta.width = 1080; fixes.push("meta.width: set 1080"); }
    if (!Number.isInteger(sb.meta.height) || sb.meta.height < 120) { sb.meta.height = 1920; fixes.push("meta.height: set 1920"); }
  }

  if (!VALID_STYLES.includes(sb.style)) {
    const rawStyle = String(sb.style || "").toLowerCase();
    const mapped = rawStyle.includes("3d") || rawStyle.includes("diorama")
      ? "3d-diorama"
      : rawStyle.includes("atmos") || rawStyle.includes("horror")
        ? "2d-atmos"
        : findClosestEnum(sb.style, VALID_STYLES) || "3d-diorama";
    fixes.push(`style: "${sb.style}" -> "${mapped}"`);
    sb.style = mapped;
  }

  if (sb.look !== undefined && !VALID_LOOKS.includes(sb.look)) {
    snapField(sb, "look", VALID_LOOKS, "look", "standard");
  }
  if (sb.macroTheme !== undefined && !VALID_MACRO_THEMES.includes(sb.macroTheme)) {
    snapField(sb, "macroTheme", VALID_MACRO_THEMES, "macroTheme", "generic_town");
  }

  let catalog = null;
  try {
    catalog = loadAssetCatalog(engineRoot);
  } catch {
    catalog = null;
  }

  let manifest = null;
  try {
    manifest = loadStyleManifest(sb.style, engineRoot);
  } catch {
    manifest = null;
  }

  if (manifest) {
    if (!isStr(sb.mood) || !manifest.moods.includes(sb.mood)) {
      const nextMood = findClosestEnum(sb.mood, manifest.moods) || manifest.moods[0];
      fixes.push(`mood: "${sb.mood}" -> "${nextMood}"`);
      sb.mood = nextMood;
    }
  }

  if (!isObj(sb.voice)) {
    sb.voice = { provider: "edge", id: "th-TH-NiwatNeural" };
    fixes.push("voice: created default Thai Edge TTS voice");
  } else {
    if (!VALID_PROVIDERS.includes(sb.voice.provider)) {
      fixes.push(`voice.provider: "${sb.voice.provider}" -> "edge"`);
      sb.voice.provider = "edge";
    }
    if (!isStr(sb.voice.id)) {
      sb.voice.id = "th-TH-NiwatNeural";
      fixes.push('voice.id: set "th-TH-NiwatNeural"');
    }
  }

  if (isObj(sb.music) && sb.music.mood !== undefined && !VALID_MUSIC_MOODS.includes(sb.music.mood)) {
    const nextM = findClosestEnum(sb.music.mood, VALID_MUSIC_MOODS) || "calm";
    fixes.push(`music.mood: "${sb.music.mood}" -> "${nextM}"`);
    sb.music.mood = nextM;
  }

  if (isObj(sb.cast)) {
    for (const [alias, def] of Object.entries(sb.cast)) {
      if (isObj(def) && isObj(def.hair) && def.hair.style !== undefined) {
        snapField(def.hair, "style", VALID_HAIR_STYLES, `cast.${alias}.hair.style`, "short");
      }
    }
  }

  if (Array.isArray(sb.shots)) {
    const usedIds = new Set();
    const usedKeys = new Set();
    const exprAllowed = manifest?.expressions || ["neutral", "happy", "sad", "angry", "surprised", "scared", "curious", "serious", "smug", "tired"];

    sb.shots.forEach((shot, idx) => {
      if (!isObj(shot)) return;
      const sp = `shots[${idx}]`;

      if (!isStr(shot.id) || usedIds.has(shot.id)) {
        let nextId = `s${idx + 1}`;
        let k = 1;
        while (usedIds.has(nextId)) nextId = `s${idx + 1}_${k++}`;
        fixes.push(`${sp}.id: "${shot.id ?? ""}" -> "${nextId}"`);
        shot.id = nextId;
      }
      usedIds.add(shot.id);

      if (!isStr(shot.key) || usedKeys.has(shot.key)) {
        let nextKey = `b${idx + 1}`;
        let k = 1;
        while (usedKeys.has(nextKey)) nextKey = `b${idx + 1}_${k++}`;
        fixes.push(`${sp}.key: "${shot.key ?? ""}" -> "${nextKey}"`);
        shot.key = nextKey;
      }
      usedKeys.add(shot.key);

      if (shot.pause !== undefined && (!isNum(shot.pause) || shot.pause < 0 || shot.pause > 30)) {
        const clamped = isNum(shot.pause) ? Math.max(0, Math.min(30, shot.pause)) : 0.3;
        fixes.push(`${sp}.pause: ${shot.pause} -> ${clamped}`);
        shot.pause = clamped;
      }

      if (isObj(shot.whipPan) && shot.whipPan.dir !== undefined) {
        snapField(shot.whipPan, "dir", VALID_WHIP_PAN_DIRS, `${sp}.whipPan.dir`, "right");
      }

      if (manifest) {
        snapField(shot, "scene", manifest.scenes, `${sp}.scene`, manifest.scenes[0]);
        if (idx >= 1) {
          const prevShot = sb.shots[idx - 1];
          if (
            isObj(prevShot) &&
            isStr(prevShot.scene) &&
            isStr(shot.scene) &&
            prevShot.scene !== shot.scene &&
            shot.transition !== "crossfade" &&
            shot.transition !== "dip-to-black" &&
            !areScenesWorldCompatible(prevShot.scene, shot.scene)
          ) {
            const nextScene = suggestCompatibleScene(prevShot.scene, shot.scene);
            fixes.push(`${sp}.scene: "${shot.scene}" -> "${nextScene}" (world continuity with "${prevShot.scene}")`);
            shot.scene = nextScene;
          }
        }
        snapField(shot, "camera", manifest.cameras, `${sp}.camera`, "static");
        snapField(shot, "lighting", manifest.lighting, `${sp}.lighting`);
        snapField(shot, "mood", manifest.moods, `${sp}.mood`);
        snapField(shot, "pose", manifest.poses, `${sp}.pose`);
        if (shot.staging !== undefined) {
          snapField(shot, "staging", VALID_STAGING_PRESETS, `${sp}.staging`);
        }
        if (shot.transition !== undefined) {
          snapField(shot, "transition", VALID_TRANSITIONS, `${sp}.transition`, "none");
        }
        if (shot.foreground !== undefined) {
          const isAssetForeground =
            isStr(shot.foreground) &&
            isObj(sb.assets) &&
            Object.prototype.hasOwnProperty.call(sb.assets, shot.foreground);
          if (!isAssetForeground) {
            snapField(shot, "foreground", VALID_FOREGROUND_MODES, `${sp}.foreground`, "none");
          }
        }
        if (shot.crowd !== undefined) {
          snapField(shot, "crowd", VALID_CROWD_MODES, `${sp}.crowd`, "none");
        }
        if (shot.explainerLayout !== undefined) {
          snapField(shot, "explainerLayout", VALID_EXPLAINER_LAYOUTS, `${sp}.explainerLayout`);
        }
        if (shot.cameraContinuity !== undefined) {
          snapField(shot, "cameraContinuity", VALID_CAMERA_CONTINUITY, `${sp}.cameraContinuity`, "cut");
        }
        if (shot.povFrame !== undefined) {
          snapField(shot, "povFrame", VALID_POV_FRAMES, `${sp}.povFrame`);
        }
        if (shot.sfx !== undefined) {
          const snapOneSfx = (rawSfx, label) => {
            const sfxStr = typeof rawSfx === "string" ? rawSfx : "";
            const pipeIdx = sfxStr.indexOf("|");
            const head = pipeIdx >= 0 ? sfxStr.slice(0, pipeIdx) : sfxStr;
            const pipeSuffix = pipeIdx >= 0 ? sfxStr.slice(pipeIdx) : "";
            const atIdx = head.indexOf("@");
            const sfxBase = (atIdx >= 0 ? head.slice(0, atIdx) : head).trim();
            const atSuffix = atIdx >= 0 ? head.slice(atIdx) : "";
            if (!VALID_SFX.includes(sfxBase)) {
              const alias = SFX_ALIAS_MAP[sfxBase.toLowerCase()];
              const nextBase = alias || findClosestEnum(sfxBase, VALID_SFX) || "pop";
              fixes.push(`${label}: "${rawSfx}" -> "${nextBase}${atSuffix}${pipeSuffix}"`);
              return `${nextBase}${atSuffix}${pipeSuffix}`;
            }
            return rawSfx;
          };
          if (Array.isArray(shot.sfx)) {
            shot.sfx = shot.sfx.map((item, si) => snapOneSfx(item, `${sp}.sfx[${si}]`));
          } else {
            shot.sfx = snapOneSfx(shot.sfx, `${sp}.sfx`);
          }
        }
        if (Array.isArray(shot.mechanisms)) {
          shot.mechanisms.forEach((m, mi) => {
            if (!isObj(m)) return;
            if (m.theme !== undefined) snapField(m, "theme", VALID_MECHANISM_THEMES, `${sp}.mechanisms[${mi}].theme`, "dark");
          });
        }
        if (Array.isArray(shot.cameraBeats)) {
          shot.cameraBeats.forEach((beat, bi) => {
            if (isObj(beat) && beat.camera !== undefined) {
              snapField(beat, "camera", manifest.cameras, `${sp}.cameraBeats[${bi}].camera`, "static");
            }
          });
        }

        if (Array.isArray(shot.effects)) {
          const cleanFx = [];
          for (let ei = 0; ei < shot.effects.length; ei++) {
            const ef = shot.effects[ei];
            if (manifest.effects.includes(ef)) {
              if (!cleanFx.includes(ef)) cleanFx.push(ef);
            } else {
              const hit = findClosestEnum(ef, manifest.effects);
              if (hit && !cleanFx.includes(hit)) {
                fixes.push(`${sp}.effects[${ei}]: "${ef}" -> "${hit}"`);
                cleanFx.push(hit);
              } else {
                fixes.push(`${sp}.effects[${ei}]: removed invalid "${ef}"`);
              }
            }
          }
          shot.effects = cleanFx;
        }
      }

      if (Array.isArray(shot.props) && manifest) {
        if (SCENES_WITH_BUILTIN_DOOR.has(shot.scene)) {
          const doorTargets = collectOpenDoorTargets(shot);
          const filtered = [];
          for (let pi = 0; pi < shot.props.length; pi++) {
            const pr = shot.props[pi];
            const targeted = isObj(pr) && isStr(pr.id) && doorTargets.has(pr.id);
            if (isObj(pr) && isStr(pr.type) && !targeted && (BUILTIN_DOOR_FORBIDDEN_PROPS.has(pr.type) || pr.type === "interactive_door")) {
              fixes.push(`${sp}.props[${pi}]: removed duplicate "${pr.type}" on built-in door scene "${shot.scene}"`);
              continue;
            }
            filtered.push(pr);
          }
          shot.props = filtered;
        }
        if (is3DLikeStyle(sb.style)) {
          const keptProps = [];
          for (let pi = 0; pi < shot.props.length; pi++) {
            const pr = shot.props[pi];
            if (isObj(pr) && pr.type && isArchitecturePropForbiddenOnStage(shot.scene, pr.type)) {
              fixes.push(`${sp}.props[${pi}]: removed forbidden architecture prop "${pr.type}" on prebuilt stage "${shot.scene}"`);
              continue;
            }
            if (isObj(pr) && pr.type) {
              const px = isNum(pr.x) ? pr.x : pr.at === "left" ? -1.5 : pr.at === "right" ? 1.5 : 0;
              const pz = isNum(pr.z) ? pr.z : 0;
              const nudged = nudgePropOffRoad(shot.scene, pr.type, px, pz);
              if (nudged.nudged) {
                pr.x = nudged.x;
                pr.z = nudged.z;
                if (pr.at === "center") delete pr.at;
                fixes.push(`${sp}.props[${pi}]: nudged "${pr.type}" off road to (${pr.x}, ${pr.z})`);
              }
            }
            keptProps.push(pr);
          }
          shot.props = keptProps;
        }
        shot.props.forEach((pr, pi) => {
          if (!isObj(pr)) return;
          if (pr.type !== undefined) snapField(pr, "type", manifest.props, `${sp}.props[${pi}].type`);
          if (pr.at !== undefined) snapField(pr, "at", VALID_PROP_AT, `${sp}.props[${pi}].at`, "center");
          if (pr.layer !== undefined) snapField(pr, "layer", VALID_LAYERS, `${sp}.props[${pi}].layer`, "midground");
          if (pr.facing !== undefined) snapField(pr, "facing", VALID_FACING, `${sp}.props[${pi}].facing`, "front");
        });
      }

      if (Array.isArray(shot.actors)) {
        shot.actors.forEach((actor, ai) => {
          if (!isObj(actor)) return;
          const ap = `${sp}.actors[${ai}]`;
          if (manifest) {
            snapField(actor, "pose", manifest.poses, `${ap}.pose`, "idle");
            snapField(actor, "action", manifest.actions, `${ap}.action`);
            snapField(actor, "hold", manifest.handItems, `${ap}.hold`);
          }
          snapField(actor, "expression", exprAllowed, `${ap}.expression`);
          snapField(actor, "faceStyle", VALID_FACE_STYLES, `${ap}.faceStyle`, "3d");
          snapField(actor, "at", VALID_PROP_AT, `${ap}.at`, "center");
          snapField(actor, "layer", VALID_LAYERS, `${ap}.layer`, "foreground");
          snapField(actor, "facing", VALID_FACING, `${ap}.facing`, "front");
          snapField(actor, "lookAt", VALID_LOOK_AT, `${ap}.lookAt`);
          if (isObj(actor.hair) && actor.hair.style !== undefined) {
            snapField(actor.hair, "style", VALID_HAIR_STYLES, `${ap}.hair.style`, "short");
          }
          if (isNum(actor.actionStart) && isNum(actor.actionEnd) && actor.actionStart >= actor.actionEnd) {
            fixes.push(`${ap}.actionStart/End: [${actor.actionStart}, ${actor.actionEnd}] -> [0, 1]`);
            actor.actionStart = 0;
            actor.actionEnd = 1;
          }
          const hasMotionPath =
            Array.isArray(actor.from) ||
            Array.isArray(actor.to) ||
            Array.isArray(actor.moveTo) ||
            Boolean(actor.enterFrom) ||
            Boolean(actor.exitTo) ||
            (Array.isArray(actor.sequence) && actor.sequence.length > 0) ||
            ["chase", "walk_together", "pass_by"].includes(shot.staging);
          const isStaticLocoPose = actor.pose === "running" || actor.pose === "walking";
          const isStaticLocoAction = ["walk", "walking", "run", "running", "sneak"].includes(actor.action);
          if (is3DLikeStyle(sb.style) && (isStaticLocoPose || isStaticLocoAction) && !hasMotionPath) {
            if (actor.talking) {
              const prevDesc = actor.action || actor.pose;
              actor.pose = "idle";
              if (isStaticLocoAction) delete actor.action;
              fixes.push(`${ap}: downgraded static talking locomotion "${prevDesc}" to "idle"`);
            } else {
              const prevPose = actor.pose;
              const baseX = actor.at === "left" ? -1.2 : actor.at === "right" ? 1.2 : 0;
              const baseZ = 0.55 + (ai % 2) * 0.2;
              const dir = actor.facing === "left" ? -1 : 1;
              actor.action = (actor.pose === "running" || actor.action === "run" || actor.action === "running") ? "run" : (actor.action === "sneak" ? "sneak" : "walk");
              actor.actionStart = 0;
              actor.actionEnd = 1;
              actor.from = [+(baseX - dir * 1.4).toFixed(2), baseZ];
              actor.to = [+(baseX + dir * 1.4).toFixed(2), baseZ];
              if (!actor.facing) actor.facing = dir > 0 ? "right" : "left";
              fixes.push(`${ap}: upgraded static pose "${prevPose || actor.action}" to moving "${actor.action}" from [${actor.from.join(",")}] to [${actor.to.join(",")}]`);
            }
          }
          if (shot.scene === "living_room" && !shot.staging && shot.actors.length >= 2 && !Array.isArray(actor.moveTo) && !Array.isArray(actor.events)) {
            if (isNum(actor.z) && actor.z > 1.2) {
              fixes.push(`${ap}.z: ${actor.z} -> 0.6 (kept clear of living_room coffee table)`);
              actor.z = 0.6;
            }
          }
          if (Array.isArray(actor.sequence) && manifest) {
            actor.sequence.forEach((st, si) => {
              if (!isObj(st)) return;
              snapField(st, "action", manifest.actions, `${ap}.sequence[${si}].action`);
              if (st.pose !== undefined) snapField(st, "pose", manifest.poses, `${ap}.sequence[${si}].pose`);
            });
          }
        });

        // Spread overlapping actors that share the exact same `at` slot without explicit coordinates
        if (!shot.explainerLayout) {
          const slotActors = shot.actors.filter((a) => isObj(a) && a.x === undefined && !Array.isArray(a.pos));
          if (slotActors.length >= 2 && slotActors.length <= 3) {
            const seenAt = new Set();
            let hasDup = false;
            for (const a of slotActors) {
              const slot = a.at || "center";
              if (seenAt.has(slot)) { hasDup = true; break; }
              seenAt.add(slot);
            }
            if (hasDup) {
              const spread = slotActors.length === 2 ? ["left", "right"] : ["left", "center", "right"];
              slotActors.forEach((a, i) => {
                if (a.at !== spread[i]) {
                  fixes.push(`${sp}.actors[${i}].at: "${a.at ?? "center"}" -> "${spread[i]}" (de-overlapped)`);
                  a.at = spread[i];
                }
              });
            }
          }
        }

        // Auto-nudge actors clear of floor-standing mechanisms (after resolving explainerLayout)
        if (is3DLikeStyle(sb.style) && Array.isArray(shot.mechanisms) && shot.mechanisms.length > 0) {
          const layoutCheck = applyExplainerLayout(shot, { style: sb.style });
          const checkMechs = Array.isArray(layoutCheck.mechanisms) ? layoutCheck.mechanisms : shot.mechanisms;
          const checkActors = Array.isArray(layoutCheck.actors) ? layoutCheck.actors : shot.actors;
          checkMechs.forEach((m, mi) => {
            if (!isObj(m) || !VALID_MECHANISM_TYPES.includes(String(m.type || ""))) return;
            const fp = getMechanismFootprint(m);
            if (!fp.isFloorStanding) return;
            const minDxReq = 0.38 + fp.halfW + 0.12;
            const minDxTarget = 0.38 + fp.halfW + 0.15;
            const minDzReq = 0.38 + fp.halfD + 0.20;
            shot.actors.forEach((actor, ai) => {
              if (!isObj(actor)) return;
              const effectiveActor = isObj(checkActors[ai]) ? checkActors[ai] : actor;
              const pl = catalog
                ? resolvePlacement(catalog, shot.scene, effectiveActor, true, { style: sb.style })
                : {
                    x: isNum(effectiveActor.x) ? effectiveActor.x : effectiveActor.at === "left" ? -0.8 : effectiveActor.at === "right" ? 0.8 : 0,
                    z: isNum(effectiveActor.z) ? effectiveActor.z : 0.5,
                  };
              if (Math.abs(pl.x - fp.x) < minDxReq && Math.abs(pl.z - fp.z) < minDzReq) {
                const dir =
                  pl.x < fp.x
                    ? -1
                    : pl.x > fp.x
                      ? 1
                      : actor.at === "left"
                        ? -1
                        : actor.at === "right"
                          ? 1
                          : ai % 2 === 0
                            ? -1
                            : 1;
                const nextX = +(fp.x + dir * minDxTarget).toFixed(2);
                fixes.push(`${sp}.actors[${ai}].x: ${pl.x.toFixed(2)} -> ${nextX} (nudged clear of ${m.type} "${m.id || mi}")`);
                actor.x = nextX;
              }
            });
          });
        }
      }
    });
  }

  return { storyboard: sb, fixes };
}
