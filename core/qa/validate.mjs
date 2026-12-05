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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "../..");
const VALID_STYLES = ["2d-sketch", "2d-atmos", "3d-diorama"];
const VALID_PROVIDERS = ["edge", "piper", "sapi"];
const VALID_MUSIC_MOODS = ["dread", "hollow", "calm", "playful", "none"];
const VALID_PROP_AT = ["center", "left", "right", "top", "bottom"];
const VALID_LAYERS = ["background", "midground", "foreground"];
const VALID_FACING = Object.keys(FACING_RADIANS);
const VALID_HAIR_STYLES = ["short", "bob", "long", "ponytail", "bun", "spiky", "bald"];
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
const SEATABLE_TYPES = new Set(["chair", "sofa", "bench", "bed", "hospital_bed"]);
const DOOR_TYPES = new Set(["interactive_door", "doorframe"]);
// A roughly six-second shot at the default Thai narration rate has room for ~85 characters.
const LONG_NARRATION_CHARS = 85;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string" && v.trim().length > 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isVec2 = (v) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);
const isVec3 = (v) => Array.isArray(v) && v.length === 3 && isNum(v[0]) && isNum(v[1]) && isNum(v[2]);

function closestMatch(val, allowed) {
  if (!val || !Array.isArray(allowed) || allowed.length === 0) return "";
  const v = String(val).toLowerCase();
  const sub = allowed.find((a) => a.toLowerCase().includes(v) || v.includes(a.toLowerCase()));
  if (sub) return ` Did you mean "${sub}"?`;
  return "";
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
  const errors = [];
  const warnings = [];
  let sb = input;

  if (typeof input === "string") {
    const abs = path.resolve(input);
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
        if (def.hair !== undefined && (!isObj(def.hair) || (def.hair.style && !VALID_HAIR_STYLES.includes(def.hair.style)))) {
          errors.push(`${cp}.hair: invalid hair style. Allowed: ${VALID_HAIR_STYLES.join(", ")}`);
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

      if (!isStr(shot.t)) {
        errors.push(`${p}.t: must be a non-empty display text string.`);
      }
      if (shot.say !== undefined && typeof shot.say !== "string") {
        errors.push(`${p}.say: must be a string.`);
      }
      const narration = typeof shot.say === "string" ? shot.say : shot.t;
      if (isStr(narration)) {
        const length = [...narration.replace(/[\s\[\]]/gu, "")].length;
        if (length > LONG_NARRATION_CHARS) {
          warnings.push(`${p} (${shot.id || "?"}): narration has ${length} characters. Split it into shorter beats with a visual change for each.`);
        }
      }
      if (shot.pause !== undefined && (!isNum(shot.pause) || shot.pause < 0 || shot.pause > 30)) {
        errors.push(`${p}.pause: must be a number between 0 and 30.`);
      }

      if (!isStr(shot.scene)) {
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

      if (shot.pose !== undefined) {
        if (!isStr(shot.pose)) {
          errors.push(`${p}.pose: must be a non-empty string.`);
        } else if (manifest && Array.isArray(manifest.poses) && !manifest.poses.includes(shot.pose)) {
          errors.push(`${p}.pose: "${shot.pose}" is not valid for style "${sb.style}".${closestMatch(shot.pose, manifest.poses)} Allowed: ${manifest.poses.join(", ")}`);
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

      if (shot.transition !== undefined && shot.transition !== "dip-to-black" && shot.transition !== "none") {
        errors.push(`${p}.transition: invalid "${shot.transition}". Allowed: dip-to-black, none`);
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
            if (actor.expression !== undefined) {
              const VALID_EXPRESSIONS = manifest?.expressions || ["neutral", "happy", "sad", "angry", "surprised", "scared", "curious", "serious", "smug", "tired", "shock", "pop", "whistle", "side", "cry", "cool", "sleepy"];
              if (!VALID_EXPRESSIONS.includes(actor.expression)) {
                errors.push(`${ap}.expression: "${actor.expression}" is not valid.${closestMatch(actor.expression, VALID_EXPRESSIONS)} Allowed: ${VALID_EXPRESSIONS.join(", ")}`);
              }
            }
            if (actor.action !== undefined && manifest && Array.isArray(manifest.actions) && !manifest.actions.includes(actor.action)) {
              errors.push(`${ap}.action: "${actor.action}" is not valid.${closestMatch(actor.action, manifest.actions)} Allowed: ${manifest.actions.join(", ")}`);
            }
            if (actor.hold !== undefined && manifest && Array.isArray(manifest.handItems) && !manifest.handItems.includes(actor.hold)) {
              errors.push(`${ap}.hold: "${actor.hold}" is not valid.${closestMatch(actor.hold, manifest.handItems)} Allowed: ${manifest.handItems.join(", ")}`);
            }
            if (actor.lookAt !== undefined && !VALID_LOOK_AT.includes(actor.lookAt)) {
              errors.push(`${ap}.lookAt: invalid "${actor.lookAt}". Allowed: ${VALID_LOOK_AT.join(", ")}`);
            }
            if (actor.indicator !== undefined) {
              const VALID_INDICATORS = ["glow_nose", "question", "exclamation", "sweat", "heart"];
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
            if (!isStr(prop.type) && !isStr(prop.asset)) {
              errors.push(`${pp}: must have non-empty "type" or "asset".`);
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
          });
        }
      }

      if (shot.forma_parts !== undefined) {
        if (!Array.isArray(shot.forma_parts)) {
          errors.push(`${p}.forma_parts: must be an array.`);
        } else {
          if (sb.style !== "3d-diorama") {
            warnings.push(`${p}.forma_parts: ignored unless style is "3d-diorama".`);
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

      const resolved = resolveShotInputs(shot, prevShotCtx);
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
          const pl = resolvePlacement(catalog, shot.scene, prop, false);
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
          const pl = resolvePlacement(catalog, shot.scene, actor, true);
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
        } else if (seatTarget !== undefined) {
          if (!shotPropTypes.has(seatTarget)) {
            errors.push(`${ctxTag} [${sp}.seatOn]: furniture prop "${seatTarget}" does not exist in ${p}.props.`);
          } else if (!SEATABLE_TYPES.has(shotPropTypes.get(seatTarget))) {
            errors.push(`${ctxTag} [${sp}.seatOn]: prop "${seatTarget}" has type "${shotPropTypes.get(seatTarget)}", which is not seatable (${[...SEATABLE_TYPES].join(", ")}).`);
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
          } else if (step.target !== undefined && !shotActorIds.has(step.target) && !shotPropTypes.has(step.target) && !shotItemIds.has(step.target)) {
            errors.push(`${ctxTag} [${sp}.target]: look_at target "${step.target}" does not exist in ${p} (actors, props, or items).`);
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
          if (!shotActorIds.has(actor.lookAtTarget) && !shotPropTypes.has(actor.lookAtTarget) && !shotItemIds.has(actor.lookAtTarget)) {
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
      if (sb.style === "3d-diorama" && catalog && actorBasePlacements.size > 0) {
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
