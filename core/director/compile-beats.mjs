/**
 * Deterministic 2-step Beat Sheet -> Cinematic Director Storyboard Compiler.
 *
 * Input beat sheet shape:
 * {
 *   title,
 *   style?,       // defaults to "2din3dland"
 *   setting,      // scene id (e.g. "forest_camp")
 *   mood,         // e.g. "dread" | "tense" | "horror"
 *   lighting,     // e.g. "campfire-moon"
 *   hudMode?,     // e.g. "minimal" | "off"
 *   narrativeMode?, // defaults to "story"
 *   cast,         // { [id]: { character, outfit } }
 *   beats: [{
 *     text,
 *     speaker?,
 *     emotion?,
 *     action?,
 *     staging?,
 *     propSvg?,
 *     insertSvg?,
 *     insertMotion?,
 *     insertSfxText?,
 *     screenMode?,
 *     events?,
 *     svgAnim?,
 *     emphasis?,
 *     pause?,
 *     camera?,
 *     scene?,
 *     setting?,
 *     lighting?,
 *     effects?,
 *     sfx?,
 *   }]
 * }
 */

const DIALOGUE_CAMERAS = Object.freeze([
  "ots-foreground-left",
  "extreme-close-up",
  "wide-establish",
  "ots-foreground-right",
  "low-angle-hero",
  "dutch-left",
]);

const PEAK_CAMERAS = Object.freeze([
  "dutch-left",
  "extreme-close-up",
  "low-angle-hero",
]);

const BEAT_CUT_POOL = Object.freeze([
  "wide-establish",
  "extreme-close-up",
  "ots-foreground-left",
  "low-angle-hero",
  "ots-foreground-right",
  "dutch-left",
]);

const CREEPY_SILHOUETTE_RE = /เงา|คนยืน|ข้างหลัง|ใครบางคน|ผี/u;
const EMBER_LIGHTINGS = new Set(["campfire-moon", "candle"]);

const WHITE_HUD_FIELDS = Object.freeze([
  "statCard",
  "rankCard",
  "stampGrid",
  "compareCard",
  "meters",
  "factToast",
  "contextHud",
]);

const PEAK_EMOTIONS = new Set(["angry", "shock", "shocked", "dread", "terror", "panic"]);

const DEFAULT_VOICE = Object.freeze({
  provider: "omnivoice", // Primary: OmniVoice; secondary option: "kokoro"
  id: "narrator_male",
  rateCharsPerSec: 13.8,
  pitch: "+0Hz",
});

/**
 * Map a high-level beat emotion into character expression, manga decal indicator,
 * and asymmetric acting parameters.
 *
 * @param {string} [emotion]
 * @returns {{ expression: string, indicator?: string, leanDeg?: number, shoulderShrug?: number }}
 */
export function mapEmotionToActing(emotion) {
  const key = String(emotion || "neutral").trim().toLowerCase();
  if (key === "angry" || key === "furious" || key === "rage") {
    return { expression: "angry", indicator: "anger_vein", leanDeg: 8 };
  }
  if (key === "nervous" || key === "scared" || key === "afraid" || key === "anxious") {
    return { expression: "scared", indicator: "sweat_drops", shoulderShrug: 0.5 };
  }
  if (key === "shock" || key === "shocked" || key === "surprised" || key === "stunned") {
    return { expression: "shock", indicator: "shock_lines" };
  }
  if (key === "dread" || key === "fear" || key === "creepy" || key === "uneasy") {
    return { expression: "scared", indicator: "gloom_lines" };
  }
  return { expression: key || "neutral" };
}

/**
 * Estimate spoken duration in seconds for a Thai/mixed beat line.
 *
 * @param {string} text
 * @param {{ rateCharsPerSec?: number, pause?: number }} [opts]
 * @returns {number}
 */
export function estimateBeatDurationSec(text, opts = {}) {
  const clean = String(text || "").replace(/\[|\]/g, "").replace(/\s+/g, "");
  const rate = Number(opts.rateCharsPerSec) > 0 ? Number(opts.rateCharsPerSec) : DEFAULT_VOICE.rateCharsPerSec;
  const pause = Number.isFinite(Number(opts.pause)) ? Number(opts.pause) : 0.3;
  const speech = clean.length / rate;
  return Number((speech + Math.max(0, pause)).toFixed(2));
}

function isPeakBeat(beat, index, total) {
  if (beat.emphasis === true || beat.emphasis === "peak" || beat.emphasis === "high" || beat.emphasis === "climax") {
    return true;
  }
  const emo = String(beat.emotion || "").trim().toLowerCase();
  if (PEAK_EMOTIONS.has(emo)) return true;
  if (index >= total - 2 && total >= 4 && emo && emo !== "calm" && emo !== "neutral") {
    return true;
  }
  return false;
}

function pickNonRepeating(pool, startIdx, prevCamera) {
  for (let offset = 0; offset < pool.length; offset++) {
    const candidate = pool[(startIdx + offset) % pool.length];
    if (candidate !== prevCamera) return candidate;
  }
  return pool[0];
}

function normalizeCast(rawCast, beats) {
  if (rawCast && typeof rawCast === "object" && !Array.isArray(rawCast)) {
    return structuredClone(rawCast);
  }
  const cast = {};
  if (Array.isArray(rawCast)) {
    for (let i = 0; i < rawCast.length; i++) {
      const entry = rawCast[i];
      if (typeof entry === "string") {
        cast[entry] = { character: entry };
      } else if (entry && typeof entry === "object") {
        const id = entry.id || `char_${i + 1}`;
        const { id: _id, ...rest } = entry;
        cast[id] = rest;
      }
    }
    return cast;
  }
  for (const beat of beats) {
    if (beat?.speaker && !cast[beat.speaker]) {
      cast[beat.speaker] = { character: beat.speaker };
    }
  }
  return cast;
}

function normalizeProps(propSvg, shotIndex) {
  if (!propSvg) return undefined;
  const list = Array.isArray(propSvg) ? propSvg : [propSvg];
  const props = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (typeof item === "string" && item.trim()) {
      props.push({
        id: `prop_s${shotIndex + 1}_${i + 1}`,
        svg: item.trim(),
        at: "center",
        layer: "midground",
      });
    } else if (item && typeof item === "object" && typeof item.svg === "string" && item.svg.trim()) {
      props.push({
        id: item.id || `prop_s${shotIndex + 1}_${i + 1}`,
        at: item.at || "center",
        layer: item.layer || "midground",
        ...structuredClone(item),
      });
    }
  }
  return props.length > 0 ? props : undefined;
}

function buildActorsForBeat(beat, castIds, staging) {
  const speaker = beat.speaker && castIds.includes(beat.speaker) ? beat.speaker : castIds[0];
  if (!speaker) return undefined;

  const acting = mapEmotionToActing(beat.emotion);
  const actorIds = [speaker];
  for (const id of castIds) {
    if (id !== speaker && actorIds.length < 3) actorIds.push(id);
  }

function mapEmotionToPose(emotion) {
  const key = String(emotion || "neutral").trim().toLowerCase();
  if (key === "angry" || key === "furious" || key === "rage") return "pointing";
  if (key === "nervous" || key === "scared" || key === "afraid" || key === "anxious") return "scared";
  if (key === "shock" || key === "shocked" || key === "surprised" || key === "stunned") return "shocked";
  if (key === "dread" || key === "fear" || key === "creepy" || key === "uneasy") return "thinking";
  return "idle";
}

  const isOts = staging === "ots_dialogue" && actorIds.length >= 2;
  if (isOts) {
    // Place listener in foreground (idx 0, back-3q) and speaker in midground (idx 1, facing camera)
    const listener = actorIds.splice(1, 1)[0];
    actorIds.unshift(listener);
  }
  return actorIds.map((id, idx) => {
    const isSpeaker = id === speaker;
    const at = actorIds.length === 1 ? "center" : idx === 0 ? "left" : idx === 1 ? "right" : "center";
    const actor = {
      cast: id,
      at,
      ...(isSpeaker
        ? {
            pose: mapEmotionToPose(beat.emotion),
            expression: acting.expression,
            ...(isOts ? { facing: "three-quarter-left" } : {}),
            ...(acting.indicator ? { indicator: acting.indicator } : {}),
            ...(acting.leanDeg !== undefined ? { leanDeg: acting.leanDeg } : {}),
            ...(acting.shoulderShrug !== undefined ? { shoulderShrug: acting.shoulderShrug } : {}),
            ...(beat.action ? { action: beat.action } : {}),
          }
        : {
            expression: "neutral",
            ...(isOts ? { facing: "back-3q" } : {}),
          }),
    };
    return actor;
  });
}

function buildCameraBeats(primaryCamera, durationSec, isPeak, seedIndex) {
  if (durationSec <= 3.2) return undefined;
  const beatPool = isPeak ? PEAK_CAMERAS : BEAT_CUT_POOL;
  const beats = [];

  if (durationSec >= 5.0) {
    const cam1 = pickNonRepeating(beatPool, seedIndex + 1, primaryCamera);
    const cam2 = pickNonRepeating(beatPool, seedIndex + 2, cam1);
    beats.push({ at: 0.38, camera: cam1, cut: true });
    beats.push({ at: 0.72, camera: cam2, cut: true });
  } else {
    const cam1 = pickNonRepeating(beatPool, seedIndex + 1, primaryCamera);
    beats.push({ at: 0.55, camera: cam1, cut: true });
  }

  return beats;
}

function isInlineSvg(value) {
  return typeof value === "string" && /^\s*<svg[\s>]/i.test(value);
}

function compileBeatSheetV2(beatSheet, opts = {}) {
  const aspect = beatSheet.aspect || "9:16";
  const width = aspect === "16:9" ? 1920 : 1080;
  const height = aspect === "16:9" ? 1080 : 1920;
  const style = opts.style || beatSheet.style || "2din3dland";
  const assets = beatSheet.assets && typeof beatSheet.assets === "object"
    ? structuredClone(beatSheet.assets)
    : {};
  const cast = {};
  for (const [key, ref] of Object.entries(assets)) {
    if (typeof ref === "string" && ref.startsWith("cast/")) {
      cast[key] = { character: ref };
    }
  }
  const voice = { ...DEFAULT_VOICE, ...(beatSheet.voice || {}), ...(opts.voice || {}) };

  const shots = beatSheet.beats.map((beat, i) => {
    if (!beat || typeof beat !== "object") {
      throw new Error(`compileBeatSheet (v2): beats[${i}] must be an object.`);
    }
    const id = String(beat.id || `s${i + 1}`).trim();
    const sec = Number(beat.sec);
    if (!Number.isFinite(sec) || sec <= 0 || sec > 60) {
      throw new Error(`compileBeatSheet (v2): beats[${i}].sec must be a number in (0, 60].`);
    }
    const show = String(beat.show || "").trim();
    if (!show) {
      throw new Error(`compileBeatSheet (v2): beats[${i}].show must be a non-empty string.`);
    }

    const hasScene = beat.scene !== undefined;
    const hasMontage = beat.montage !== undefined;
    const hasInsertSvg = beat.insertSvg !== undefined;
    const modeCount = Number(hasScene) + Number(hasMontage) + Number(hasInsertSvg);
    if (modeCount !== 1) {
      throw new Error(
        `compileBeatSheet (v2): beats[${i}] ("${id}") must specify exactly one of scene, montage, or insertSvg.`
      );
    }

    const hasText = typeof beat.text === "string" && beat.text.trim().length > 0;
    const shot = {
      id,
      key: id,
      t: hasText ? beat.text.trim() : "",
      sec,
      show,
    };

    if (hasText) {
      const speaker = beat.speaker || "narrator";
      shot.speaker = speaker;
    } else {
      shot.silent = true;
    }

    if (hasScene) {
      shot.scene = beat.scene;
      if (beat.actor !== undefined) {
        shot.actor = beat.actor;
        shot.actors = [
          {
            id: beat.actor,
            cast: beat.actor,
            at: "center",
            ...(beat.action !== undefined ? { action: beat.action } : {}),
            ...(beat.target !== undefined ? { target: structuredClone(beat.target) } : {}),
            ...(hasText && shot.speaker === beat.actor ? {} : { mouth: "closed" }),
          },
        ];
      }
      if (beat.action !== undefined) shot.action = beat.action;
      if (beat.target !== undefined) shot.target = structuredClone(beat.target);
    } else if (hasMontage) {
      shot.montage = structuredClone(beat.montage);
      if (beat.actor !== undefined) shot.actor = beat.actor;
      if (beat.action !== undefined) shot.action = beat.action;
    } else if (hasInsertSvg) {
      shot.insertSvg = isInlineSvg(beat.insertSvg) ? beat.insertSvg.trim() : beat.insertSvg;
    }

    if (beat.foreground !== undefined) shot.foreground = beat.foreground;
    if (beat.crowd !== undefined) shot.crowd = structuredClone(beat.crowd);
    if (beat.vfxOverlay !== undefined) shot.vfxOverlay = structuredClone(beat.vfxOverlay);
    if (beat.hits !== undefined) shot.hits = structuredClone(beat.hits);
    if (beat.svgAnim !== undefined) shot.svgAnim = structuredClone(beat.svgAnim);
    if (beat.events !== undefined) shot.events = structuredClone(beat.events);

    for (const hudKey of WHITE_HUD_FIELDS) {
      delete shot[hudKey];
    }
    return shot;
  });

  return {
    version: 2,
    meta: {
      title: beatSheet.title || "Untitled Story",
      fps: 30,
      width,
      height,
    },
    aspect,
    seed: Number.isInteger(beatSheet.seed) ? beatSheet.seed : 0,
    style,
    assets,
    voice,
    cast,
    shots,
  };
}

/**
 * Compile a compact beat sheet into a full cinematic `2din3dland` storyboard.
 * Pure & deterministic.
 *
 * @param {object} beatSheet
 * @param {{ style?: string, voice?: object, music?: object }} [opts]
 * @returns {object}
 */
export function compileBeatSheet(beatSheet, opts = {}) {
  if (!beatSheet || typeof beatSheet !== "object") {
    throw new Error("compileBeatSheet: beatSheet must be an object.");
  }
  if (!Array.isArray(beatSheet.beats) || beatSheet.beats.length === 0) {
    throw new Error("compileBeatSheet: beatSheet.beats must be a non-empty array.");
  }
  if (beatSheet.version === 2) {
    return compileBeatSheetV2(beatSheet, opts);
  }

  const style = opts.style || beatSheet.style || "2din3dland";
  const setting = beatSheet.setting || "forest_camp";
  const mood = beatSheet.mood || "dread";
  const lighting = beatSheet.lighting || "campfire-moon";
  const narrativeMode = opts.narrativeMode || beatSheet.narrativeMode || "story";
  const hudMode = opts.hudMode !== undefined ? opts.hudMode : beatSheet.hudMode;
  const voice = { ...DEFAULT_VOICE, ...(beatSheet.voice || {}), ...(opts.voice || {}) };
  const MUSIC_MOOD_ALLOWED = new Set(["dread", "hollow", "calm", "playful", "none"]);
  const musicMood = MUSIC_MOOD_ALLOWED.has(mood)
    ? mood
    : mood === "horror" || mood === "tense" || mood === "urgent"
      ? "dread"
      : mood === "warm" || mood === "clinical"
        ? "calm"
        : "dread";
  const music = {
    mood: musicMood,
    level: 0.16,
    hushPauseSec: 1.5,
    ...(beatSheet.music || {}),
    ...(opts.music || {}),
  };

  const cast = normalizeCast(beatSheet.cast, beatSheet.beats);
  const castIds = Object.keys(cast);
  const shots = [];

  let prevCamera = null;
  let dialogueCursor = 0;
  let peakCursor = 0;

  for (let i = 0; i < beatSheet.beats.length; i++) {
    const beat = beatSheet.beats[i];
    if (!beat || typeof beat !== "object" || !String(beat.text || "").trim()) {
      throw new Error(`compileBeatSheet: beats[${i}].text must be a non-empty string.`);
    }

    const peak = isPeakBeat(beat, i, beatSheet.beats.length);
    const pause = Number.isFinite(Number(beat.pause)) ? Number(beat.pause) : peak ? 0.35 : 0.28;
    const durationSec = Number.isFinite(Number(beat.duration))
      ? Number(beat.duration)
      : estimateBeatDurationSec(beat.text, { rateCharsPerSec: voice.rateCharsPerSec, pause });

    let camera;
    if (i === 0) {
      camera = beat.camera && beat.camera !== prevCamera ? beat.camera : "wide-establish";
    } else if (beat.camera && beat.camera !== prevCamera) {
      camera = beat.camera;
    } else if (peak) {
      camera = pickNonRepeating(PEAK_CAMERAS, peakCursor++, prevCamera);
    } else {
      camera = pickNonRepeating(DIALOGUE_CAMERAS, dialogueCursor++, prevCamera);
    }
    prevCamera = camera;

    const scene = beat.scene || beat.setting || setting;
    const shotLighting = beat.lighting || lighting;
    const staging =
      beat.staging ||
      (i === 0
        ? castIds.length >= 3
          ? "campfire_circle"
          : undefined
        : castIds.length >= 2 && (camera.startsWith("ots-") || camera.startsWith("close-"))
          ? "ots_dialogue"
          : undefined);

    const shot = {
      id: `s${i + 1}`,
      key: `b${i + 1}`,
      t: String(beat.text).trim(),
      pause,
      scene,
      lighting: shotLighting,
      camera,
    };

    const speaker = beat.speaker || (narrativeMode === "story" ? "narrator" : undefined);
    if (speaker) shot.speaker = speaker;

    if (staging) shot.staging = staging;

    const isInsertShot = camera === "insert" || Boolean(beat.insertSvg);
    const cameraBeats = isInsertShot ? undefined : buildCameraBeats(camera, durationSec, peak, i);
    if (cameraBeats) shot.cameraBeats = cameraBeats;

    const actors = buildActorsForBeat(beat, castIds, staging);
    if (actors) {
      if (
        castIds.length > 0 &&
        CREEPY_SILHOUETTE_RE.test(shot.t) &&
        !actors.some((a) => a.silhouette === true)
      ) {
        actors.push({
          id: "shadow_bg",
          cast: castIds[0],
          silhouette: true,
          pose: "idle",
          x: 0.35,
          z: -3.6,
          facing: "front",
        });
      }
      shot.actors = actors;
    }

    const props = normalizeProps(beat.propSvg, i);
    if (props) shot.props = props;

    if (beat.screenMode !== undefined) shot.screenMode = structuredClone(beat.screenMode);
    if (beat.insertSvg !== undefined) shot.insertSvg = structuredClone(beat.insertSvg);
    if (beat.insertMotion !== undefined) shot.insertMotion = beat.insertMotion;
    if (beat.insertSfxText !== undefined) shot.insertSfxText = structuredClone(beat.insertSfxText);
    if (beat.events !== undefined) shot.events = structuredClone(beat.events);
    if (beat.svgAnim !== undefined) shot.svgAnim = structuredClone(beat.svgAnim);

    if (Array.isArray(beat.effects) && beat.effects.length > 0) {
      shot.effects = [...beat.effects];
    } else if (beat.effects === undefined && EMBER_LIGHTINGS.has(shotLighting)) {
      shot.effects = ["embers"];
    }
    if (beat.sfx) shot.sfx = beat.sfx;

    // Guarantee zero white HUD cards leak into compiled story shots.
    for (const hudKey of WHITE_HUD_FIELDS) {
      delete shot[hudKey];
    }

    shots.push(shot);
  }

  return {
    meta: {
      title: beatSheet.title || "Untitled Story",
      fps: 30,
      width: 1080,
      height: 1920,
    },
    style,
    mood,
    narrativeMode,
    ...(hudMode !== undefined ? { hudMode } : {}),
    subtitleStyle: "viral-pop",
    voice,
    music,
    cast,
    shots,
  };
}
