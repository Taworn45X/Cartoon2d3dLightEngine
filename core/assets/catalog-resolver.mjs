/**
 * Pure-JS Asset Catalog Resolver (shared by Node validator/CLI and Browser 3D engine).
 * Resolves versioned character/outfit/prop/scene references and depth-aware 9:16 placements.
 */

export const FACING_RADIANS = Object.freeze({
  front: 0,
  back: Math.PI,
  "back-3q": Math.PI * 0.82,
  left: -Math.PI / 2,
  right: Math.PI / 2,
  "three-quarter-left": -0.38,
  "three-quarter-right": 0.38,
});

const DEFAULT_SCENE_ANCHORS = Object.freeze({
  background: { z: -2.4, xSpread: 1.6 },
  midground: { z: -0.7, xSpread: 1.3 },
  foreground: { z: 1.15, xSpread: 0.85 },
});

/**
 * Wide-map placement anchors tailored for `2din3dland` 2D-in-3D billboard cards
 * (`CARD_WIDTH_M ~ 2.06m`, `CARD_HEIGHT_M = 2.45m`) so actors and props have
 * comfortable horizontal and depth separation without crowding or clipping.
 */
export const WIDE_2DIN3D_ANCHORS = Object.freeze({
  background: { z: -3.6, xSpread: 3.4 },
  midground: { z: -1.35, xSpread: 2.35 },
  foreground: { z: 1.05, xSpread: 1.45 },
});

// Stage-specific character landmark overrides so actors stand in natural spatial relation
// to each 3D stage's real furniture, counter, doorway, or chalkboard.
const STAGE_CHARACTER_LANDMARKS = Object.freeze({
  cafe_shop: {
    left: { x: -0.56, z: 0.48, rotationY: 0.36 },
    right: { x: 0.54, z: 0.78, rotationY: -0.36 },
    center: { x: 0, z: 0.65, rotationY: 0 },
  },
  haunted_corridor: {
    left: { x: -0.45, z: 0.55, rotationY: 0.28 },
    right: { x: 0.45, z: 0.55, rotationY: -0.28 },
    center: { x: 0, z: 0.45, rotationY: 0 },
  },
  corridor: {
    left: { x: -0.48, z: 0.6, rotationY: 0.28 },
    right: { x: 0.48, z: 0.6, rotationY: -0.28 },
    center: { x: 0, z: 0.5, rotationY: 0 },
  },
  classroom: {
    left: { x: -0.62, z: 0.55, rotationY: 0.32 },
    right: { x: 0.62, z: 0.88, rotationY: -0.32 },
    center: { x: 0, z: 0.65, rotationY: 0 },
  },
  detective_office: {
    left: { x: -0.62, z: 0.6, rotationY: 0.34 },
    right: { x: 0.62, z: 0.82, rotationY: -0.34 },
    center: { x: 0, z: 0.72, rotationY: 0 },
  },
  mor_lam_stage: {
    left: { x: -0.72, z: 0.55, rotationY: 0.22 },
    right: { x: 0.72, z: 0.55, rotationY: -0.22 },
    center: { x: 0, z: 0.48, rotationY: 0 },
  },
});

/**
 * Parse "id@version" or bare "id".
 * @param {string} ref
 * @returns {{ id: string, version: string | null }}
 */
export function parseAssetRef(ref) {
  if (typeof ref !== "string" || !ref.trim()) return { id: "", version: null };
  const idx = ref.indexOf("@");
  if (idx < 0) return { id: ref.trim(), version: null };
  return { id: ref.slice(0, idx).trim(), version: ref.slice(idx + 1).trim() || null };
}

/**
 * Index raw catalog JSON payloads into fast lookup maps.
 */
export function indexCatalog(raw) {
  const characters = new Map();
  const outfits = new Map();
  const propsById = new Map();
  const propsByType = new Map();
  const scenesById = new Map();
  const scenesByStage = new Map();

  for (const item of raw?.characters?.items || []) characters.set(item.id, item);
  for (const item of raw?.outfits?.items || []) outfits.set(item.id, item);
  for (const item of raw?.props?.items || []) {
    propsById.set(item.id, item);
    if (item.rendererType) propsByType.set(item.rendererType, item);
  }
  for (const item of raw?.scenes?.items || []) {
    scenesById.set(item.id, item);
    if (item.stageType) scenesByStage.set(item.stageType, item);
  }

  return {
    catalogVersion: raw?.index?.catalogVersion || "1.0.0",
    characters,
    outfits,
    propsById,
    propsByType,
    scenesById,
    scenesByStage,
  };
}

/**
 * Canonical deterministic FNV-1a 64-bit-ish hex hash for any JSON-serializable value.
 * Used in lockfiles so browser and Node agree without extra dependencies.
 */
export function fingerprintAsset(value) {
  const canonical = canonicalJson(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

function canonicalJson(val) {
  if (val === null || typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(val[k])}`).join(",")}}`;
}

export function lookupCatalogItem(map, ref) {
  const { id, version } = parseAssetRef(ref);
  const item = map.get(id) || null;
  if (!item) return { item: null, id, version, versionMismatch: false };
  const versionMismatch = Boolean(version && item.version && version !== item.version);
  return { item, id, version, versionMismatch };
}

/**
 * Resolve a character instance (from storyboard `cast` + per-shot `actors[]` or `props[]` overrides)
 * into a concrete `look` object for `buildCharacter3D` plus referenced catalog items for locking.
 */
export function resolveCharacterLook(catalog, actorSpec = {}, castMap = {}) {
  const refs = [];
  const errors = [];

  // Resolve cast alias if `actorSpec.cast` points to root `storyboard.cast[alias]`
  let castEntry = null;
  let charRef = actorSpec.character || null;
  if (actorSpec.cast) {
    if (castMap && castMap[actorSpec.cast]) {
      castEntry = castMap[actorSpec.cast];
      charRef = charRef || castEntry.character;
    } else {
      charRef = charRef || actorSpec.cast;
    }
  }

  let charItem = null;
  if (charRef) {
    const res = lookupCatalogItem(catalog.characters, charRef);
    if (!res.item) {
      errors.push(`Unknown character "${charRef}"`);
    } else if (res.versionMismatch) {
      errors.push(`Character "${res.id}" version mismatch: requested ${res.version}, catalog has ${res.item.version}`);
    } else {
      charItem = res.item;
      refs.push({ kind: "character", item: charItem });
    }
  }

  const outfitRef = actorSpec.outfit || castEntry?.outfit || charItem?.defaultOutfit || null;
  let outfitItem = null;
  if (outfitRef) {
    const res = lookupCatalogItem(catalog.outfits, outfitRef);
    if (!res.item) {
      errors.push(`Unknown outfit "${outfitRef}"`);
    } else if (res.versionMismatch) {
      errors.push(`Outfit "${res.id}" version mismatch: requested ${res.version}, catalog has ${res.item.version}`);
    } else {
      outfitItem = res.item;
      refs.push({ kind: "outfit", item: outfitItem });
    }
  }

  const hair = {
    ...(charItem?.defaultHair || { style: "short", color: "#2a1d17" }),
    ...(castEntry?.hair || {}),
    ...(actorSpec.hair || {}),
  };

  // Accessories: actor override replaces, else cast override replaces, else combine char + outfit defaults
  let accessories = [];
  if (Array.isArray(actorSpec.accessories)) {
    accessories = actorSpec.accessories;
  } else if (Array.isArray(castEntry?.accessories)) {
    accessories = castEntry.accessories;
  } else {
    accessories = [
      ...(charItem?.defaultAccessories || []),
      ...(outfitItem?.accessories || []),
    ];
  }

  const topColorOverride = actorSpec.color;
  const outfit = outfitItem
    ? {
        top: { ...outfitItem.top, ...(topColorOverride ? { color: topColorOverride } : {}) },
        bottom: { ...outfitItem.bottom },
        shoes: { ...outfitItem.shoes },
        ...(outfitItem.socks ? { socks: outfitItem.socks } : {}),
      }
    : {
        top: { style: "tshirt", color: topColorOverride || "#3b82f6", accent: "#f8fafc" },
        bottom: { style: "pants", color: "#1f2937" },
        shoes: { color: "#111827" },
      };

  const look = {
    body: { ...(charItem?.body || { height: 1.0, build: "regular", skin: "#f2c9a4", headScale: 1.0 }) },
    face: { ...(charItem?.face || { eyeColor: "#2b1a12", brows: "soft", blush: true, mouth: "smile" }) },
    hair,
    outfit,
    accessories,
  };

  const baseScale = Number(actorSpec.scale ?? castEntry?.scale ?? 1.0);
  return { look, character: charItem, outfit: outfitItem, scale: baseScale, refs, errors };
}

/**
 * Resolve depth-aware 3D placement for a prop or actor in a given scene.
 * Pass `{ style: "2din3dland" }` for wide-map 2D-in-3D billboard spacing.
 */
export function resolvePlacement(catalog, sceneName, item = {}, isCharacter = false, opts = {}) {
  const is2dIn3d = opts?.style === "2din3dland";
  const sceneItem = catalog.scenesByStage.get(sceneName) || catalog.scenesById.get(sceneName) || null;
  const anchors = is2dIn3d ? WIDE_2DIN3D_ANCHORS : (sceneItem?.anchors || DEFAULT_SCENE_ANCHORS);

  let propMeta = null;
  if (item.asset) {
    propMeta = lookupCatalogItem(catalog.propsById, item.asset).item;
  } else if (item.type) {
    propMeta = catalog.propsByType.get(item.type) || null;
  }

  const layer = item.layer || (isCharacter ? "foreground" : propMeta?.defaultLayer || "midground");
  const slot = anchors[layer] || (is2dIn3d ? WIDE_2DIN3D_ANCHORS.midground : DEFAULT_SCENE_ANCHORS.midground);
  const stageLandmark =
    !is2dIn3d && isCharacter && !item.layer && STAGE_CHARACTER_LANDMARKS[sceneName]?.[item.at || "center"]
      ? STAGE_CHARACTER_LANDMARKS[sceneName][item.at || "center"]
      : null;

  const posArr = Array.isArray(item.pos) && item.pos.length >= 3 ? item.pos : null;

  let x = 0;
  if (typeof item.x === "number" && Number.isFinite(item.x)) {
    x = item.x;
  } else if (posArr && typeof posArr[0] === "number" && Number.isFinite(posArr[0])) {
    x = posArr[0];
  } else if (stageLandmark) {
    x = stageLandmark.x;
  } else if (item.at === "left") {
    x = -slot.xSpread;
  } else if (item.at === "right") {
    x = slot.xSpread;
  } else {
    x = 0;
  }

  let y = 0;
  if (typeof item.y === "number" && Number.isFinite(item.y)) {
    y = item.y;
  } else if (posArr && typeof posArr[1] === "number" && Number.isFinite(posArr[1])) {
    y = posArr[1];
  } else if (item.at === "top") {
    y = 1.6;
  }

  let z = stageLandmark ? stageLandmark.z : slot.z;
  if (is2dIn3d && isCharacter && !item.layer && (!item.at || item.at === "center")) {
    // Slight depth stagger for center billboard actor so 3-actor shots form a natural V-formation
    z = slot.z - 0.22;
  }
  if (typeof item.z === "number" && Number.isFinite(item.z)) {
    z = item.z;
  } else if (posArr && typeof posArr[2] === "number" && Number.isFinite(posArr[2])) {
    z = posArr[2];
  }

  let rotationY = 0;
  if (typeof item.rotationY === "number" && Number.isFinite(item.rotationY)) {
    rotationY = item.rotationY;
  } else if (typeof item.facing === "string" && item.facing in FACING_RADIANS) {
    rotationY = FACING_RADIANS[item.facing];
  } else if (stageLandmark) {
    rotationY = stageLandmark.rotationY;
  } else if (isCharacter && item.at === "left") {
    rotationY = 0.24; // slight three-quarter turn toward center
  } else if (isCharacter && item.at === "right") {
    rotationY = -0.24;
  }

  const scale = Number(item.scale ?? propMeta?.defaultScale ?? 1.0);
  return {
    x,
    y,
    z,
    rotationY,
    scale,
    layer,
    propMeta,
    rendererType: propMeta?.rendererType || item.type || "pedestal_object",
  };
}
