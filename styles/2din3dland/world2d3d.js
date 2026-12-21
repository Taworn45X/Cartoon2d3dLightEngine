/**
 * 3-Zone Expansive Game-Map World Builder & Strict Footprint Guard for `2din3dland`.
 *
 * Enforces production spatial layout rules:
 * 1. Asset Collision & Placement Padding (`FootprintGuard`):
 *    - Strict 2D bounding-box collision checks with `1.65m` minimum buffer between
 *      utility poles, signs, trees, fences, and building facades (no intersecting geometry).
 *    - Prohibits trees/props inside the road clearance volume or foreground camera frustum.
 *    - Enforces `3.0m` clear radius around crosswalks and T-junctions.
 * 2. Wide Roads & Setbacks:
 *    - `9.2m` wide 2-lane roads (`8.2m` rural) + `2.6m` sidewalk/shoulder setbacks.
 * 3. 3-Zone Over-Build + Mid-Ground Transition:
 *    - Zone 1 (Core Stage, 18m W x 60m L): detailed road, shoulders, poles, fences.
 *    - Zone 2 (Camera Buffer, +18m on all sides): kitbashed buildings/trees + T-Junction at z=-44m.
 *    - Mid-Ground Transition (28–52m): hedges, wooden fences, low trees hiding ground-to-mountain seams.
 *    - Zone 3 (Horizon, 68–135m): mountains & distant skyline pushed 2x–3x back, blended with distance fog.
 */

import { inferGroundKind, getWideGroundTexture, applyToonInkOutlines } from "./paint2d3d.js";

export const CHAR_SCALE_REF = Object.freeze({
  heightM: 1.65,        // Visual height of our 2D billboard cartoon character
  shoulderWidthM: 0.72, // Stylized cartoon head/shoulder width
  doorMinH: 2.18,       // Comfortable door height (~1.32x character height)
  doorMinW: 1.12,       // Comfortable door width (~1.55x character width)
  stiltClearanceM: 2.25,// Walkable under-house stilt headroom (ใต้ถุนสูง)
  tableH: 0.86,
  chairSeatH: 0.54,
});

export const WORLD_ZONES = Object.freeze({
  coreWidthM: 20,
  coreLengthM: 60,
  bufferMarginM: 20,
  roadWidthM: 9.2,
  sidewalkSetbackM: 2.6,
  minFootprintPaddingM: 1.65,
  junctionClearRadiusM: 3.0,
  tJunctionZ: -44,
  horizonMinR: 68,
  horizonMaxR: 135,
});

/**
 * Strict 2D Footprint Collision & Zone Clearance Guard.
 */
export class FootprintGuard {
  constructor(opts = {}) {
    this.minPadding = Number(opts.minPadding ?? WORLD_ZONES.minFootprintPaddingM);
    this.roadHalfW = Number(opts.roadHalfW ?? WORLD_ZONES.roadWidthM * 0.5);
    this.clearCircles = Array.isArray(opts.clearCircles) ? opts.clearCircles : [];
    this.footprints = [];
  }

  /**
   * Check whether a candidate footprint `(x, z, halfW, halfD)` satisfies all spatial clearance rules.
   */
  canPlace(x, z, halfW = 0.8, halfD = 0.8, opts = {}) {
    const pad = Number(opts.padding ?? this.minPadding);

    // 1. Road clearance volume (never spawn trees/poles/signs/buildings on the road surface)
    if (!opts.allowOnRoad && Math.abs(x) - halfW < this.roadHalfW + 0.65 && z > WORLD_ZONES.tJunctionZ - 4 && z < 24) {
      return false;
    }

    // 2. Active play zone & foreground camera frustum clearance
    if (!opts.allowInCorridor && isInCameraOrPlayCorridor(x, z, halfW, halfD)) {
      return false;
    }

    // 3. Intersection & crosswalk 3.0m clear radius
    for (const c of this.clearCircles) {
      const dist = Math.hypot(x - c.x, z - c.z);
      if (dist < (c.radius ?? WORLD_ZONES.junctionClearRadiusM) + Math.max(halfW, halfD)) {
        return false;
      }
    }

    // 4. Strict bounding-box collision check against all already-placed assets with 1.5–2.0m buffer
    for (const fp of this.footprints) {
      const reqX = fp.halfW + halfW + pad;
      const reqZ = fp.halfD + halfD + pad;
      if (Math.abs(x - fp.x) < reqX && Math.abs(z - fp.z) < reqZ) {
        return false;
      }
    }

    return true;
  }

  /**
   * Register a footprint if valid; returns `true` on success, `false` if rejected.
   */
  tryReserve(id, x, z, halfW = 0.8, halfD = 0.8, opts = {}) {
    if (!this.canPlace(x, z, halfW, halfD, opts)) return false;
    this.footprints.push({ id, x, z, halfW, halfD, kind: opts.kind || "prop" });
    return true;
  }
}

function makePrng(seed) {
  let s = (Math.abs(Math.floor(seed)) * 9301 + 49297) % 233280 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashStr(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

export function classifyWorldTheme(stageKey = "", stageConfig = {}) {
  if (stageConfig && stageConfig.outdoor === false) return "indoor";
  const s = String(stageKey).toLowerCase();
  if (s === "isaan_road") return "highway_road";
  if (s.includes("market")) return "market";
  if (
    s.includes("isaan_village") ||
    s.includes("isaan_rice") ||
    s.includes("haunted_house_isaan") ||
    s.includes("isaan_welcome") ||
    s.includes("mor_lam")
  ) {
    return "rural_isaan";
  }
  if (
    s.includes("provincial_town") ||
    s.includes("street") ||
    s.includes("alley") ||
    s.includes("town_square") ||
    s.includes("city_") ||
    s.includes("campus") ||
    s.includes("rooftop")
  ) {
    return "urban_town";
  }
  if (s.includes("forest") || s.includes("park") || s.includes("beach")) {
    return "nature";
  }
  return stageConfig?.outdoor ? "rural_isaan" : "indoor";
}

/**
 * Returns true if (x, z) falls inside the Active Play Zone or Foreground Camera Frustum Corridor.
 */
export function isInCameraOrPlayCorridor(x, z, halfW = 0, halfD = 0) {
  const inPlayZone = Math.abs(x) - halfW <= 7.6 && z + halfD >= -6.5 && z - halfD <= 7.0;
  const inCameraCorridor = Math.abs(x) - halfW <= 8.8 && z + halfD > 1.5 && z - halfD <= 28.0;
  return inPlayZone || inCameraCorridor;
}

const archTexCache = new Map();
const archGrainCache = new Map();
const trackedStageMatCaches = new Set();
const trackedWorldMaterials = new Set();

const textureQuality = {
  maxAnisotropy: 16,
  draft: false,
};

const DARK_WORLD_MOODS = new Set(["horror", "dread", "hollow"]);
const DARK_WORLD_LIGHTINGS = new Set([
  "moonlight",
  "cold_corridor",
  "neon-rim",
  "noir_rim",
  "flicker",
  "dim-backlit",
  "candle",
  "warm_desk",
  "campfire-moon",
  "warm-cool-rim",
]);
const BRIGHT_OR_DRAMATIC_LIGHTINGS = new Set(["day", "overcast", "sunset"]);

export function isDarkWorldPreset(opts = {}) {
  const normOpts = typeof opts === "string" ? { lighting: opts } : opts;
  if (normOpts?.isDarkPreset !== undefined) return Boolean(normOpts.isDarkPreset);
  if (normOpts?.isDark !== undefined) return Boolean(normOpts.isDark);
  if (normOpts?.darkPreset !== undefined) return Boolean(normOpts.darkPreset);
  const lighting = typeof normOpts?.lighting === "string" ? normOpts.lighting.toLowerCase() : "";
  const mood = typeof normOpts?.mood === "string" ? normOpts.mood.toLowerCase() : "";
  const stageKey = typeof normOpts?.stageKey === "string" ? normOpts.stageKey.toLowerCase() : "";
  if (DARK_WORLD_LIGHTINGS.has(lighting)) return true;
  if (DARK_WORLD_MOODS.has(mood) && !BRIGHT_OR_DRAMATIC_LIGHTINGS.has(lighting)) return true;
  if (/night|haunted|alley|dark/.test(stageKey) && lighting !== "day" && lighting !== "overcast") return true;
  return false;
}

/**
 * Configure shared texture quality options (`maxAnisotropy`, `draft`) for `world2d3d`.
 * Merges partial updates safely and returns normalized `{ maxAnisotropy, draft }`.
 */
export function configureTextureQuality(opts = {}) {
  if (opts && typeof opts === "object") {
    if (opts.maxAnisotropy !== undefined && opts.maxAnisotropy !== null && opts.maxAnisotropy !== "") {
      const aniso = Number(opts.maxAnisotropy);
      if (Number.isFinite(aniso)) {
        textureQuality.maxAnisotropy = Math.max(1, Math.min(16, aniso));
      }
    }
    if (opts.draft !== undefined) {
      textureQuality.draft = Boolean(opts.draft);
    }
  }
  return {
    maxAnisotropy: textureQuality.maxAnisotropy,
    draft: textureQuality.draft,
  };
}

function releaseCanvasBacking(cv) {
  if (!cv || typeof cv !== "object") return;
  try {
    if (typeof cv.width === "number") cv.width = 0;
    if (typeof cv.height === "number") cv.height = 0;
  } catch {
    // Ignore read-only mock image descriptors
  }
}

/**
 * Dispose cached materials, procedural architectural textures, grain tiles,
 * and water rig references created by `world2d3d.js`.
 */
export function disposeWorldCaches() {
  for (const tex of archTexCache.values()) {
    tex?.dispose?.();
    releaseCanvasBacking(tex?.image);
  }
  archTexCache.clear();

  for (const tile of archGrainCache.values()) {
    releaseCanvasBacking(tile);
  }
  archGrainCache.clear();

  for (const cache of trackedStageMatCaches) {
    if (cache && typeof cache.values === "function") {
      for (const entry of cache.values()) {
        entry?.dispose?.();
        releaseCanvasBacking(entry?.image);
      }
      cache.clear?.();
    }
  }
  trackedStageMatCaches.clear();

  for (const mat of trackedWorldMaterials) {
    mat?.dispose?.();
  }
  trackedWorldMaterials.clear();

  cachedWaterRigScene = null;
  cachedWaterRig = null;
}

function getArchGrainTile(kind, seed) {
  const key = `${kind}|${seed}`;
  if (archGrainCache.has(key)) return archGrainCache.get(key);
  if (typeof document === "undefined") return null;
  const ts = 256;
  const tile = document.createElement("canvas");
  tile.width = ts;
  tile.height = ts;
  const tg = tile.getContext("2d");
  if (!tg) return null;
  const rng = makePrng(seed);
  if (typeof tg.createImageData === "function" && typeof tg.putImageData === "function") {
    const img = tg.createImageData(ts, ts);
    const d = img.data;
    const isDark = kind === "asphalt_isaan";
    for (let i = 0; i < d.length; i += 4) {
      if (rng() < 0.45) {
        const bright = rng() > 0.5;
        d[i] = bright ? 255 : 26;
        d[i + 1] = bright ? 250 : 20;
        d[i + 2] = bright ? 240 : 26;
        d[i + 3] = bright
          ? Math.floor((isDark ? 18 : 14) + rng() * 14)
          : Math.floor((isDark ? 34 : 24) + rng() * 18);
      }
    }
    tg.putImageData(img, 0, 0);
  } else {
    for (let i = 0; i < 600; i++) {
      tg.fillStyle = i % 2 === 0 ? "rgba(255,250,240,0.08)" : "rgba(26,20,26,0.12)";
      tg.fillRect(rng() * ts, rng() * ts, 2, 2);
    }
  }
  archGrainCache.set(key, tile);
  return tile;
}

function stampArchGrain(g, w, h, kind, seed, alpha = 1) {
  const tile = getArchGrainTile(kind, seed);
  if (!tile) return;
  g.save();
  g.globalAlpha = alpha;
  if (typeof g.createPattern === "function") {
    const pat = g.createPattern(tile, "repeat");
    if (pat) {
      g.fillStyle = pat;
      g.fillRect(0, 0, w, h);
      g.restore();
      return;
    }
  }
  for (let y = 0; y < h; y += 256) {
    for (let x = 0; x < w; x += 256) {
      g.drawImage(tile, x, y);
    }
  }
  g.restore();
}

function drawArchDualSeam(g, pts, lineWidth, darkAlpha = 0.34, lightAlpha = 0.14, bevelOffset = 1.5) {
  if (!pts.length) return;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";

  g.strokeStyle = `rgba(255,250,240,${lightAlpha})`;
  g.lineWidth = Math.max(1, lineWidth * 0.65);
  g.beginPath();
  g.moveTo(pts[0][0] - bevelOffset, pts[0][1] - bevelOffset);
  for (let i = 1; i < pts.length; i++) {
    g.lineTo(pts[i][0] - bevelOffset, pts[i][1] - bevelOffset);
  }
  g.stroke();

  g.strokeStyle = `rgba(26,20,26,${darkAlpha})`;
  g.lineWidth = lineWidth;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    g.lineTo(pts[i][0], pts[i][1]);
  }
  g.stroke();
  g.restore();
}

function makeMat(THREE, cache, color, opts = {}) {
  const emissiveIntensity = opts.emissive ? (opts.emissiveIntensity ?? 0.5) : "";
  const texTierKey = opts.texKind ? `${textureQuality.draft ? "d" : "h"}:${Math.min(16, textureQuality.maxAnisotropy)}` : "";
  const key = `${color}|${opts.roughness ?? 0.85}|${opts.metalness ?? 0.04}|${opts.emissive ?? ""}|${emissiveIntensity}|${opts.opacity ?? 1}|${opts.side ?? ""}|${opts.texKind ?? ""}|${opts.texText ?? ""}|${texTierKey}`;
  if (!cache?.has?.(key)) {
    const map = opts.texKind ? getArchTexture(THREE, cache, opts.texKind, color, opts.texText) : null;
    const isUnlitSign = map && (opts.texKind === "shop_sign" || opts.texKind === "road_sign");
    const mat = isUnlitSign
      ? new THREE.MeshBasicMaterial({
          map,
          color: 0xffffff,
          ...(opts.side !== undefined ? { side: opts.side } : {}),
        })
      : new THREE.MeshStandardMaterial({
          color: map && (opts.texKind === "striped_awning" || opts.texKind === "brick" || opts.texKind === "asphalt_isaan" || opts.texKind === "laterite_shoulder" || opts.texKind === "thatch_roof" || opts.texKind === "woven_bamboo" || opts.texKind === "red_dirt_road") ? 0xffffff : color,
          ...(map ? { map } : {}),
          roughness: opts.roughness ?? 0.85,
          metalness: opts.metalness ?? 0.04,
          ...(opts.side !== undefined ? { side: opts.side } : {}),
          ...(opts.emissive ? { emissive: opts.emissive, emissiveIntensity: opts.emissiveIntensity ?? 0.5 } : {}),
          ...(opts.opacity !== undefined && opts.opacity < 1 ? { transparent: true, opacity: opts.opacity } : {}),
        });
    if (isUnlitSign) {
      mat.userData = mat.userData || {};
      mat.userData.unlitSign = true;
    }
    cache?.set?.(key, mat);
    return mat;
  }
  return cache.get(key);
}

export function getArchTexture(THREE, cache, kind, colorHex, text = "") {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const size = textureQuality.draft ? 512 : 1024;
  const isShopSign = kind === "shop_sign";
  const isRoadSign = kind === "road_sign";
  const isSign = isShopSign || isRoadSign;
  const w = isSign ? 1024 : size;
  const h = isShopSign ? 256 : isRoadSign ? 512 : size;
  const aniso = Math.min(16, textureQuality.maxAnisotropy);
  const tKey = `tex:${kind}|${colorHex}|${text}|${w}x${h}|${aniso}`;
  if (cache?.has?.(tKey)) return cache.get(tKey);
  if (archTexCache.has(tKey)) {
    const cached = archTexCache.get(tKey);
    cache?.set?.(tKey, cached);
    return cached;
  }

  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  if (!g) return null;
  const k = w / 256;
  const hexStr = `#${Number(colorHex).toString(16).padStart(6, "0")}`;

  if (kind === "wood_planks") {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    const rows = 10;
    const rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const y0 = i * rh;
      const shade = 225 + ((i * 17) % 28);
      g.fillStyle = `rgb(${shade},${Math.round(shade * 0.96)},${Math.round(shade * 0.92)})`;
      g.fillRect(0, y0, w, rh);

      // Sunlit upper plank bevel + recessed horizontal seam
      g.fillStyle = "rgba(255,250,240,0.14)";
      g.fillRect(0, y0 + 2.5 * (k * 0.45), w, Math.max(1, 1.4 * (k * 0.45)));
      g.fillStyle = "rgba(26,20,26,0.36)";
      g.fillRect(0, y0, w, Math.max(2, 2.2 * (k * 0.45)));

      // Multi-band wood grain fibers
      g.fillStyle = "rgba(60,30,12,0.11)";
      g.fillRect(0, y0 + rh * 0.34, w, Math.max(1.5, 1.8 * (k * 0.45)));
      g.fillRect(0, y0 + rh * 0.68, w, Math.max(1, 1.3 * (k * 0.45)));

      // Staggered vertical plank butt-joints + nail pins
      const joints = [((i * 0.37 + 0.21) % 0.8 + 0.1) * w, ((i * 0.37 + 0.71) % 0.8 + 0.1) * w];
      for (const jx of joints) {
        g.fillStyle = "rgba(255,250,240,0.14)";
        g.fillRect(jx + 2 * (k * 0.45), y0, Math.max(1, 1.3 * (k * 0.45)), rh);
        g.fillStyle = "rgba(26,20,26,0.34)";
        g.fillRect(jx, y0, Math.max(1.8, 2.0 * (k * 0.45)), rh);
        for (const side of [-1, 1]) {
          for (const ny of [y0 + rh * 0.25, y0 + rh * 0.75]) {
            const nx = jx + side * 6 * (k * 0.5);
            const pr = Math.max(1.5, 1.4 * (k * 0.5));
            g.fillStyle = "rgba(26,20,26,0.36)";
            g.beginPath(); g.arc(nx, ny, pr, 0, Math.PI * 2); g.fill();
            g.fillStyle = "rgba(255,250,240,0.14)";
            g.beginPath(); g.arc(nx - pr * 0.25, ny - pr * 0.25, Math.max(0.7, pr * 0.4), 0, Math.PI * 2); g.fill();
          }
        }
      }
    }
    stampArchGrain(g, w, h, "wood_planks", 201, 0.35);
  } else if (kind === "corrugated_roof") {
    g.fillStyle = "#e8edf2";
    g.fillRect(0, 0, w, h);
    const ribs = 24;
    const ribW = w / ribs;
    for (let r = 0; r < ribs; r++) {
      const x = r * ribW;
      g.fillStyle = "rgba(255,250,240,0.28)";
      g.fillRect(x + ribW * 0.08, 0, ribW * 0.38, h);
      g.fillStyle = "rgba(255,250,240,0.14)";
      g.fillRect(x + ribW * 0.06, 0, Math.max(1, 1.4 * (k * 0.45)), h);
      g.fillStyle = "rgba(26,20,26,0.24)";
      g.fillRect(x + ribW * 0.52, 0, ribW * 0.4, h);
      // Rib trough sub-ink
      g.fillStyle = "rgba(26,20,26,0.34)";
      g.fillRect(x + ribW * 0.72, 0, Math.max(1.5, 1.6 * (k * 0.45)), h);
    }
    // Horizontal sheet overlap seams + lap rivets
    for (const ly of [h * 0.33, h * 0.67]) {
      g.fillStyle = "rgba(255,250,240,0.14)";
      g.fillRect(0, ly - Math.max(1, 1.2 * (k * 0.45)), w, Math.max(1, 1.2 * (k * 0.45)));
      g.fillStyle = "rgba(26,20,26,0.34)";
      g.fillRect(0, ly, w, Math.max(2, 2.2 * (k * 0.5)));
      for (let r = 0; r < ribs; r++) {
        const rx = r * ribW + ribW * 0.27;
        const ry = ly - 4 * (k * 0.5);
        const rr = Math.max(1.6, 1.5 * (k * 0.5));
        g.fillStyle = "rgba(26,20,26,0.36)";
        g.beginPath(); g.arc(rx, ry, rr, 0, Math.PI * 2); g.fill();
        g.fillStyle = "rgba(255,250,240,0.18)";
        g.beginPath(); g.arc(rx - rr * 0.25, ry - rr * 0.25, Math.max(0.7, rr * 0.4), 0, Math.PI * 2); g.fill();
      }
    }
  } else if (kind === "plaster") {
    g.fillStyle = "#f4f2ee";
    g.fillRect(0, 0, w, h);
    stampArchGrain(g, w, h, "plaster", 307, 0.45);
    // Subtle weathering & stucco mottling
    for (let i = 0; i < 65; i++) {
      const x = ((i * 73) % 256) * k;
      const y = ((i * 139) % 256) * k;
      g.fillStyle = i % 2 === 0 ? "rgba(120,110,95,0.08)" : "rgba(255,255,255,0.1)";
      g.beginPath();
      g.arc(x, y, (14 + (i % 18)) * k, 0, Math.PI * 2);
      g.fill();
    }
    // Subtle rain streak near top edge
    const grad = g.createLinearGradient(0, 0, 0, 48 * k);
    grad.addColorStop(0, "rgba(70,65,60,0.18)");
    grad.addColorStop(1, "rgba(70,65,60,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, 48 * k);

    // Architectural expansion control joints (horizontal + vertical panel seams)
    drawArchDualSeam(g, [[0, h * 0.5], [w, h * 0.5]], Math.max(1.8, 1.8 * (k * 0.45)), 0.28, 0.14, 1.5);
    drawArchDualSeam(g, [[w * 0.5, 0], [w * 0.5, h]], Math.max(1.8, 1.8 * (k * 0.45)), 0.26, 0.14, 1.5);
    drawArchDualSeam(
      g,
      [[w * 0.18, h * 0.18], [w * 0.24, h * 0.27], [w * 0.21, h * 0.38]],
      Math.max(1.2, 1.1 * (k * 0.45)),
      0.24,
      0.12,
      1.2
    );
  } else if (kind === "shutter") {
    g.fillStyle = "#cbd5e1";
    g.fillRect(0, 0, w, h);
    const slats = 24;
    const slatH = h / slats;
    for (let s = 0; s < slats; s++) {
      const y = s * slatH;
      // Rolling slat groove sub-ink + sunlit slat lip bevel
      g.fillStyle = "rgba(26,20,26,0.36)";
      g.fillRect(0, y, w, Math.max(2, slatH * 0.24));
      g.fillStyle = "rgba(255,250,240,0.16)";
      g.fillRect(0, y + slatH * 0.24, w, Math.max(1.5, slatH * 0.16));
      g.fillStyle = "rgba(30,41,59,0.08)";
      g.fillRect(0, y + slatH * 0.68, w, slatH * 0.32);
    }
    // Side guide-rail seam accents
    drawArchDualSeam(g, [[w * 0.04, 0], [w * 0.04, h]], Math.max(1.6, 1.5 * (k * 0.45)), 0.3, 0.14, 1.3);
    drawArchDualSeam(g, [[w * 0.96, 0], [w * 0.96, h]], Math.max(1.6, 1.5 * (k * 0.45)), 0.3, 0.14, 1.3);
  } else if (kind === "shop_sign") {
    g.fillStyle = hexStr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#fde047";
    g.lineWidth = 16;
    g.strokeRect(16, 16, w - 32, h - 32);
    g.strokeStyle = "rgba(26,20,26,0.28)";
    g.lineWidth = 3;
    g.strokeRect(26, 26, w - 52, h - 52);
    g.fillStyle = "#ffffff";
    g.font = "bold 104px Kanit, 'Noto Sans Thai', Tahoma, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text || "ร้านค้าชุมชน", w * 0.5, h * 0.52);
  } else if (kind === "road_sign") {
    g.fillStyle = hexStr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 24;
    g.strokeRect(24, 24, w - 48, h - 48);
    const lines = String(text || "ขอนแก่น 12 กม.|ทางแยกข้างหน้า").split("|");
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold 124px Kanit, 'Noto Sans Thai', Tahoma, sans-serif";
    g.fillText(lines[0] || "", w * 0.5, lines.length > 1 ? 184 : 256);
    if (lines[1]) {
      g.fillStyle = "#fde047";
      g.font = "bold 80px Kanit, 'Noto Sans Thai', Tahoma, sans-serif";
      g.fillText(lines[1], w * 0.5, 348);
    }
  } else if (kind === "bark") {
    g.fillStyle = "#d6c4b0";
    g.fillRect(0, 0, w, h);
    const cols = 16;
    const colW = w / cols;
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      g.fillStyle = c % 2 === 0 ? "rgba(45,25,12,0.28)" : "rgba(255,250,240,0.14)";
      g.fillRect(x, 0, colW * 0.42, h);
      if (c % 2 === 0) {
        g.fillStyle = "rgba(26,20,26,0.3)";
        g.fillRect(x + colW * 0.42, 0, Math.max(1.2, 1.3 * (k * 0.45)), h);
      }
    }
    for (let y = 0; y < h; y += 22 * k) {
      g.fillStyle = "rgba(26,20,26,0.26)";
      g.fillRect(0, y, w, Math.max(2, 2.2 * (k * 0.5)));
    }
  } else if (kind === "brick") {
    g.fillStyle = "#c8b6a6"; // mortar
    g.fillRect(0, 0, w, h);
    stampArchGrain(g, w, h, "brick", 409, 0.5);
    const rows = 16;
    const cols = 8;
    const rh = h / rows;
    const bw = w / cols;
    const gap = Math.max(2, 2.8 * (k * 0.5));
    const bevel = Math.max(1.2, 1.4 * (k * 0.5));
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset;
        const by = r * rh;
        if (bx + bw < 0 || bx > w) continue;
        const tone = 158 + ((r * 23 + ((c + cols) % cols) * 19) % 38);
        const ix = bx + gap;
        const iy = by + gap;
        const iw = bw - gap * 2;
        const ih = rh - gap * 2;
        g.fillStyle = `rgb(${tone},${Math.round(tone * 0.52)},${Math.round(tone * 0.36)})`;
        g.fillRect(ix, iy, iw, ih);

        // Sunlit upper-left brick bevel + recessed mortar sub-ink along bottom-right
        g.fillStyle = "rgba(255,250,240,0.14)";
        g.fillRect(ix, iy, iw, bevel);
        g.fillRect(ix, iy, bevel, ih);
        g.fillStyle = "rgba(26,20,26,0.32)";
        g.fillRect(ix, iy + ih - bevel, iw, bevel);
        g.fillRect(ix + iw - bevel, iy, bevel, ih);
      }
    }
  } else if (kind === "asphalt_isaan") {
    g.fillStyle = "#3b424d";
    g.fillRect(0, 0, w, h);
    stampArchGrain(g, w, h, "asphalt_isaan", 503, 0.9);
    // Subtle wheel-track wear bands
    g.fillStyle = "rgba(20,24,30,0.22)";
    g.fillRect(w * 0.16, 0, w * 0.19, h);
    g.fillRect(w * 0.65, 0, w * 0.19, h);
    // Aggregate pebble speckle scaled to w
    const speckCount = Math.round(650 * (k * 0.65));
    const speckSz = Math.max(1.6, 1.4 * (k * 0.5));
    for (let i = 0; i < speckCount; i++) {
      const x = ((i * 97) % 256) * k;
      const y = ((i * 53 + Math.floor(i / 5) * 19) % 256) * k;
      g.fillStyle = i % 3 === 0 ? "rgba(255,250,240,0.12)" : "rgba(26,20,26,0.26)";
      g.fillRect(x, y, speckSz, speckSz);
    }
    // Curb / shoulder expansion seams & longitudinal crack veins
    drawArchDualSeam(g, [[w * 0.065, 0], [w * 0.065, h]], Math.max(1.8, 1.8 * (k * 0.45)), 0.34, 0.14, 1.4);
    drawArchDualSeam(g, [[w * 0.935, 0], [w * 0.935, h]], Math.max(1.8, 1.8 * (k * 0.45)), 0.34, 0.14, 1.4);
    drawArchDualSeam(g, [[0, h * 0.5], [w, h * 0.5]], Math.max(1.8, 1.8 * (k * 0.45)), 0.32, 0.14, 1.4);
    drawArchDualSeam(
      g,
      [[w * 0.21, 0], [w * 0.24, h * 0.22], [w * 0.20, h * 0.48], [w * 0.23, h * 0.76], [w * 0.21, h]],
      Math.max(1.6, 1.5 * (k * 0.45)),
      0.36,
      0.12,
      1.3
    );
    drawArchDualSeam(
      g,
      [[w * 0.75, 0], [w * 0.78, h * 0.3], [w * 0.74, h * 0.62], [w * 0.77, h]],
      Math.max(1.6, 1.5 * (k * 0.45)),
      0.36,
      0.12,
      1.3
    );
    // Solid white outer road edge lines (เส้นขอบทางสีขาว)
    g.fillStyle = "rgba(248,250,252,0.88)";
    g.fillRect(w * 0.031, 0, w * 0.024, h);
    g.fillRect(w * 0.945, 0, w * 0.024, h);
  } else if (kind === "laterite_shoulder") {
    g.fillStyle = "#a34a22";
    g.fillRect(0, 0, w, h);
    stampArchGrain(g, w, h, "laterite_shoulder", 607, 0.85);
    for (let i = 0; i < 90; i++) {
      const x = ((i * 71) % 256) * k;
      const y = ((i * 113) % 256) * k;
      g.fillStyle = i % 2 === 0 ? "rgba(120,42,14,0.25)" : "rgba(220,130,72,0.18)";
      g.beginPath();
      g.ellipse(x, y, (16 + (i % 14)) * k, (10 + (i % 10)) * k, (i % 5) * 0.6, 0, Math.PI * 2);
      g.fill();
    }
    const pebCount = Math.round(480 * (k * 0.65));
    for (let i = 0; i < pebCount; i++) {
      const x = ((i * 89) % 256) * k;
      const y = ((i * 67 + Math.floor(i / 4) * 13) % 256) * k;
      g.fillStyle = i % 4 === 0 ? "rgba(245,215,180,0.35)" : "rgba(62,24,10,0.35)";
      g.fillRect(x, y, 2.2 * (k * 0.55), 1.8 * (k * 0.55));
    }
    drawArchDualSeam(
      g,
      [[w * 0.34, 0], [w * 0.36, h * 0.4], [w * 0.33, h * 0.78], [w * 0.34, h]],
      Math.max(1.5, 1.4 * (k * 0.45)),
      0.28,
      0.14,
      1.3
    );
  } else if (kind === "striped_awning") {
    const stripeW = w / 8;
    for (let s = 0; s < 8; s++) {
      const sx = s * stripeW;
      g.fillStyle = s % 2 === 0 ? hexStr : "#f8fafc";
      g.fillRect(sx, 0, stripeW, h);
    }
    stampArchGrain(g, w, h, "striped_awning", 709, 0.32);
    for (let s = 1; s < 8; s++) {
      drawArchDualSeam(g, [[s * stripeW, 0], [s * stripeW, h]], Math.max(1.4, 1.3 * (k * 0.45)), 0.26, 0.14, 1.2);
    }
  } else if (kind === "thatch_roof") {
    g.fillStyle = "#b59254";
    g.fillRect(0, 0, w, h);
    const rows = 8;
    const rowH = h / rows;
    for (let row = 0; row < rows; row++) {
      const y0 = row * rowH;
      g.fillStyle = "rgba(26,20,26,0.32)";
      g.fillRect(0, y0 + rowH - 5 * (k * 0.5), w, 5 * (k * 0.5));
      g.fillStyle = "rgba(255,250,240,0.14)";
      g.fillRect(0, y0, w, Math.max(1.2, 1.5 * (k * 0.45)));
    }
    const strawCount = Math.round(780 * (k * 0.65));
    for (let i = 0; i < strawCount; i++) {
      const x = ((i * 47 + Math.floor(i / 17) * 11) % 256) * k;
      const y = ((i * 83 + Math.floor(i / 13) * 7) % 256) * k;
      g.fillStyle = i % 3 === 0 ? "rgba(235,208,145,0.42)" : i % 3 === 1 ? "rgba(95,68,28,0.35)" : "rgba(155,120,62,0.38)";
      g.fillRect(x, y, 2.0 * (k * 0.55), (22 + (i % 18)) * (k * 0.65));
    }
  } else if (kind === "woven_bamboo") {
    g.fillStyle = "#c9a66b";
    g.fillRect(0, 0, w, h);
    const cells = 16;
    const step = w / cells;
    const pad = Math.max(1.5, step * 0.07);
    const bevel = Math.max(1.2, 1.4 * (k * 0.45));
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const even = (r + c) % 2 === 0;
        const cx = c * step + pad;
        const cy = r * step + pad;
        const cw = step - pad * 2;
        g.fillStyle = even ? "rgba(232,202,144,0.45)" : "rgba(110,78,36,0.36)";
        g.fillRect(cx, cy, cw, cw);
        g.fillStyle = "rgba(255,250,240,0.14)";
        g.fillRect(cx, cy, cw, bevel);
        g.fillRect(cx, cy, bevel, cw);
        g.strokeStyle = "rgba(26,20,26,0.34)";
        g.lineWidth = Math.max(1.2, 1.2 * (k * 0.45));
        g.strokeRect(c * step, r * step, step, step);
      }
    }
  } else if (kind === "red_dirt_road") {
    g.fillStyle = "#a64c24";
    g.fillRect(0, 0, w, h);
    stampArchGrain(g, w, h, "red_dirt_road", 823, 0.85);
    // Natural longitudinal wheel tracks & dusty center crown (no polka-dot ovals!)
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.0, "rgba(75,30,10,0.28)");
    grad.addColorStop(0.18, "rgba(180,95,48,0.12)");
    grad.addColorStop(0.28, "rgba(68,24,8,0.34)"); // left tire rut
    grad.addColorStop(0.38, "rgba(190,108,58,0.16)");
    grad.addColorStop(0.5, "rgba(215,132,76,0.22)"); // dusty center crown
    grad.addColorStop(0.62, "rgba(190,108,58,0.16)");
    grad.addColorStop(0.72, "rgba(68,24,8,0.34)"); // right tire rut
    grad.addColorStop(0.82, "rgba(180,95,48,0.12)");
    grad.addColorStop(1.0, "rgba(75,30,10,0.28)");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // Fine longitudinal drag lines + scattered laterite gravel
    for (let i = 0; i < 42; i++) {
      const x = ((i * 37) % 256) * k;
      g.fillStyle = i % 2 === 0 ? "rgba(70,25,10,0.14)" : "rgba(235,160,105,0.12)";
      g.fillRect(x, 0, (1.5 + (i % 3)) * (k * 0.55), h);
    }
    const gravCount = Math.round(650 * (k * 0.65));
    for (let i = 0; i < gravCount; i++) {
      const x = ((i * 91) % 256) * k;
      const y = ((i * 59 + Math.floor(i / 4) * 17) % 256) * k;
      g.fillStyle = i % 3 === 0 ? "rgba(240,195,150,0.28)" : "rgba(64,22,8,0.32)";
      g.fillRect(x, y, 2.0 * (k * 0.55), 1.6 * (k * 0.55));
    }
    // Shoulder edge seams + longitudinal wheel-rut crack veins
    drawArchDualSeam(g, [[w * 0.055, 0], [w * 0.055, h]], Math.max(1.8, 1.6 * (k * 0.45)), 0.32, 0.14, 1.4);
    drawArchDualSeam(g, [[w * 0.945, 0], [w * 0.945, h]], Math.max(1.8, 1.6 * (k * 0.45)), 0.32, 0.14, 1.4);
    drawArchDualSeam(
      g,
      [[w * 0.28, 0], [w * 0.30, h * 0.26], [w * 0.26, h * 0.54], [w * 0.29, h * 0.82], [w * 0.28, h]],
      Math.max(1.6, 1.5 * (k * 0.45)),
      0.34,
      0.14,
      1.3
    );
    drawArchDualSeam(
      g,
      [[w * 0.72, 0], [w * 0.70, h * 0.28], [w * 0.74, h * 0.58], [w * 0.71, h * 0.84], [w * 0.72, h]],
      Math.max(1.6, 1.5 * (k * 0.45)),
      0.34,
      0.14,
      1.3
    );
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  if (THREE.LinearMipmapLinearFilter !== undefined) {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  if (!isSign) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (kind === "asphalt_isaan" || kind === "red_dirt_road") {
      tex.repeat.set(1, 4);
    } else if (kind === "laterite_shoulder") {
      tex.repeat.set(1, 5);
    } else {
      tex.repeat.set(kind === "corrugated_roof" || kind === "thatch_roof" ? 2 : 1.5, kind === "corrugated_roof" ? 1.5 : 1.5);
    }
  }
  tex.needsUpdate = true;
  archTexCache.set(tKey, tex);
  cache?.set?.(tKey, tex);
  return tex;
}

/**
 * Build a true 3D curved, V-folded, tapered banana leaf (`BufferGeometry`):
 * rises upward along a smooth parabolic arch, widens in the middle, tapers to a
 * rounded tip, and droops gracefully with a natural V-trough fold along the midrib.
 */
function buildCurvedBananaLeafGeo(THREE, length = 1.85, maxWidth = 0.56, archHeight = 0.52, droopTip = 0.42, vFold = 0.085) {
  const segs = 8;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs; // 0 = base at petiole, 1 = leaf tip
    // Natural paddle width profile: narrow petiole (0..0.18), broad lush blade (0.2..0.82), tapered tip (1.0)
    const wProfile =
      u < 0.16
        ? 0.06 + (u / 0.16) * 0.22
        : Math.sin(((u - 0.12) / 0.88) * Math.PI) * 0.96 + 0.04;
    const halfW = maxWidth * 0.5 * Math.max(0.02, wProfile);

    // Smooth parabolic arch: rises up in first half, then sweeps outward & droops toward tip
    const z = u * length;
    const y = Math.sin(u * Math.PI * 0.86) * archHeight - Math.pow(u, 2.3) * droopTip;
    const foldY = vFold * wProfile;

    // 3 vertices across leaf width: left edge, center midrib, right edge
    positions.push(-halfW, y + foldY, z);
    positions.push(0, y, z);
    positions.push(halfW, y + foldY, z);
  }

  for (let i = 0; i < segs; i++) {
    const row0 = i * 3;
    const row1 = (i + 1) * 3;
    // Left blade strip (L0, M0, L1, M1)
    indices.push(row0, row0 + 1, row1, row1, row0 + 1, row1 + 1);
    // Right blade strip (M0, R0, M1, R1)
    indices.push(row0 + 1, row0 + 2, row1 + 1, row1 + 1, row0 + 2, row1 + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ref-accurate Stylized Thai Trees (3 distinct species):
 * - Variant 0: Curved segmented Coconut/Sugar Palm with coconuts & arching multi-segment fronds
 * - Variant 1: Broadleaf Thai Mango/Rain Tree with forked branches & multi-tone sunlit foliage clusters
 * - Variant 3: Ref-accurate Thai Banana Clump (กอกล้วย) with 3D curved V-folded arching leaves,
 *   central upright rolled spear (ยอดอ่อน), overlapping sheath pseudostem, and fruiting bunch + blossom.
 */
export function buildLowPolyTree(THREE, matCache, variant, scale = 1, heightStretch = 1) {
  const g = new THREE.Group();
  const trunkMat = makeMat(THREE, matCache, 0x855936, { roughness: 0.92, texKind: "bark" });
  const leafDark = makeMat(THREE, matCache, 0x367834, { roughness: 0.86 });
  const leafMid = makeMat(THREE, matCache, 0x4e943e, { roughness: 0.84 });
  const leafLight = makeMat(THREE, matCache, 0x68ad4d, { roughness: 0.82 });
  const nutMat = makeMat(THREE, matCache, 0x5c7d22, { roughness: 0.72 });

  const kind = variant % 4;
  if (kind === 0) {
    const segs = 6;
    const segH = 0.82;
    const lean = (variant % 2 === 0 ? 1 : -1) * 0.14;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < segs; i++) {
      const tilt = lean * (0.25 + i * 0.22);
      const rBot = 0.24 - i * 0.022;
      const rTop = 0.21 - i * 0.022;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH + 0.05, 7), trunkMat);
      seg.position.set(cx + Math.sin(tilt) * segH * 0.5, cy + segH * 0.5, 0);
      seg.rotation.z = -tilt;
      g.add(seg);
      cx += Math.sin(tilt) * segH;
      cy += Math.cos(tilt) * segH;
    }
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), nutMat);
      nut.position.set(cx + Math.cos(a) * 0.17, cy - 0.1, Math.sin(a) * 0.17);
      g.add(nut);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.2;
      const droop = 0.24 + (i % 2) * 0.2;
      const fg = new THREE.Group();
      fg.position.set(cx, cy + 0.06, 0);
      fg.rotation.y = a;
      const baseLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 1.45), i % 2 === 0 ? leafMid : leafDark);
      baseLeaf.position.set(0, -0.06, 0.72);
      baseLeaf.rotation.x = droop;
      const tipLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 1.05), leafLight);
      tipLeaf.position.set(0, -0.32, 1.54);
      tipLeaf.rotation.x = droop + 0.44;
      fg.add(baseLeaf, tipLeaf);
      g.add(fg);
    }
  } else if (kind === 3) {
    // Ref-accurate Thai Banana Clump (กอกล้วย) based on botanical low-poly proportions:
    // 55% layered sheath pseudostem + central upright rolled spear + 3D curved V-folded starburst canopy
    const stemBaseMat = makeMat(THREE, matCache, 0x5b7d33, { roughness: 0.9 });
    const stemUpperMat = makeMat(THREE, matCache, 0x76a23e, { roughness: 0.85 });
    const spearMat = makeMat(THREE, matCache, 0x84cc16, { roughness: 0.78 });
    const leafTopMat = makeMat(THREE, matCache, 0x6ab83b, { roughness: 0.78, side: THREE.DoubleSide });
    const leafMidMat = makeMat(THREE, matCache, 0x529b31, { roughness: 0.82, side: THREE.DoubleSide });
    const leafOuterMat = makeMat(THREE, matCache, 0x3f822b, { roughness: 0.86, side: THREE.DoubleSide });
    const blossomMat = makeMat(THREE, matCache, 0x8f2424, { roughness: 0.68 });
    const fruitMat = makeMat(THREE, matCache, 0x65a30d, { roughness: 0.72 });

    // Pre-build 3 curved 3D leaf tiers (inner upright, middle sweeping, outer heavy droop)
    const innerLeafGeo = buildCurvedBananaLeafGeo(THREE, 1.55, 0.48, 0.88, 0.18, 0.09);
    const midLeafGeo = buildCurvedBananaLeafGeo(THREE, 1.95, 0.58, 0.64, 0.42, 0.1);
    const outerLeafGeo = buildCurvedBananaLeafGeo(THREE, 2.05, 0.6, 0.36, 0.76, 0.09);

    const stems = [
      { x: 0, z: 0, h: 2.35, r: 0.17, leanX: 0.04, leanZ: 0.02, hasBunch: true },
      { x: 0.52, z: 0.26, h: 1.78, r: 0.135, leanX: 0.13, leanZ: 0.07, hasBunch: false },
      { x: -0.46, z: 0.22, h: 1.42, r: 0.115, leanX: -0.15, leanZ: 0.06, hasBunch: false },
    ];

    for (const st of stems) {
      const sg = new THREE.Group();
      sg.position.set(st.x, 0, st.z);
      sg.rotation.set(st.leanZ, 0, -st.leanX);
      const sMul = st.h / 2.35;

      // 3-tier overlapping leaf-sheath pseudostem (กาบกล้วย) — hexagonal/heptagonal crisp silhouette
      const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(st.r * 0.94, st.r * 1.28, st.h * 0.38, 7), stemBaseMat);
      seg1.position.y = st.h * 0.19;
      const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(st.r * 0.84, st.r * 1.0, st.h * 0.36, 7), stemUpperMat);
      seg2.position.y = st.h * 0.52;
      const seg3 = new THREE.Mesh(new THREE.CylinderGeometry(st.r * 0.76, st.r * 0.88, st.h * 0.32, 7), stemUpperMat);
      seg3.position.y = st.h * 0.82;
      sg.add(seg1, seg2, seg3);

      // Central upright tightly rolled new leaf spear (ยอดอ่อน)
      const spear = new THREE.Mesh(new THREE.ConeGeometry(0.055 * sMul, 0.82 * sMul, 6), spearMat);
      spear.position.set(0.03 * sMul, st.h + 0.36 * sMul, -0.02 * sMul);
      spear.rotation.z = -0.1;
      sg.add(spear);

      // Asymmetric 3-tier starburst canopy of true 3D curved V-folded banana leaves
      const tiers = st.hasBunch
        ? [
            { geo: innerLeafGeo, mat: leafTopMat, count: 3, yOff: 0.02, aOff: 0.3, sc: 0.92 * sMul },
            { geo: midLeafGeo, mat: leafMidMat, count: 5, yOff: -0.08, aOff: 0.95, sc: 1.0 * sMul },
            { geo: outerLeafGeo, mat: leafOuterMat, count: 4, yOff: -0.22, aOff: 0.15, sc: 0.98 * sMul },
          ]
        : [
            { geo: innerLeafGeo, mat: leafTopMat, count: 2, yOff: 0.0, aOff: 0.5 + st.x, sc: 0.9 * sMul },
            { geo: midLeafGeo, mat: leafMidMat, count: 4, yOff: -0.08, aOff: 0.2 + st.x, sc: 0.96 * sMul },
            { geo: outerLeafGeo, mat: leafOuterMat, count: 3, yOff: -0.18, aOff: 1.1 + st.x, sc: 0.94 * sMul },
          ];

      for (const tier of tiers) {
        for (let i = 0; i < tier.count; i++) {
          const a = tier.aOff + (i / tier.count) * Math.PI * 2 + ((i % 2) - 0.5) * 0.18;
          const leaf = new THREE.Mesh(tier.geo, tier.mat);
          leaf.position.set(0, st.h + tier.yOff, 0);
          leaf.rotation.y = a;
          const lenJitter = 0.9 + ((i * 7) % 3) * 0.09;
          leaf.scale.set(tier.sc, tier.sc * lenJitter, tier.sc * lenJitter);
          leaf.userData.noInk = true;
          sg.add(leaf);
        }
      }

      // Chunky stylized banana bunch (เครือกล้วย) + maroon blossom teardrop (ปลีกล้วย)
      if (st.hasBunch) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.62, 6), spearMat);
        stalk.position.set(0.24, st.h - 0.34, 0.28);
        stalk.rotation.set(0.35, 0, -0.32);
        sg.add(stalk);
        for (let hIdx = 0; hIdx < 3; hIdx++) {
          const hand = new THREE.Mesh(new THREE.CylinderGeometry(0.16 - hIdx * 0.02, 0.13 - hIdx * 0.02, 0.11, 7), fruitMat);
          hand.position.set(0.32, st.h - 0.46 - hIdx * 0.12, 0.38);
          sg.add(hand);
        }
        const blossom = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.28, 7), blossomMat);
        blossom.rotation.x = Math.PI;
        blossom.position.set(0.32, st.h - 0.92, 0.38);
        sg.add(blossom);
      }

      g.add(sg);
    }
  } else {
    const baseTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 1.85, 8), trunkMat);
    baseTrunk.position.y = 0.92;
    g.add(baseTrunk);
    const branches = [
      { x: -0.45, y: 2.15, z: 0.15, rz: 0.48, rx: 0.12 },
      { x: 0.48, y: 2.2, z: -0.18, rz: -0.45, rx: -0.15 },
      { x: 0.05, y: 2.3, z: 0.38, rz: -0.1, rx: 0.42 },
    ];
    for (const br of branches) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 1.15, 6), trunkMat);
      b.position.set(br.x * 0.65, br.y, br.z * 0.65);
      b.rotation.set(br.rx, 0, br.rz);
      g.add(b);
    }
    const clusters = [
      { x: 0, y: 2.85, z: 0, r: 1.35, sx: 1.25, sy: 0.78, sz: 1.15, m: leafDark },
      { x: -0.88, y: 2.75, z: 0.35, r: 0.98, sx: 1.15, sy: 0.82, sz: 1.05, m: leafMid },
      { x: 0.92, y: 2.82, z: -0.32, r: 1.02, sx: 1.12, sy: 0.85, sz: 1.08, m: leafMid },
      { x: 0.12, y: 2.95, z: 0.82, r: 0.9, sx: 1.1, sy: 0.8, sz: 1.0, m: leafMid },
      { x: -0.35, y: 3.55, z: -0.15, r: 1.05, sx: 1.2, sy: 0.78, sz: 1.1, m: leafLight },
      { x: 0.45, y: 3.65, z: 0.25, r: 0.88, sx: 1.15, sy: 0.76, sz: 1.05, m: leafLight },
    ];
    for (const c of clusters) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(c.r, 1), c.m);
      puff.position.set(c.x, c.y, c.z);
      puff.scale.set(c.sx, c.sy, c.sz);
      g.add(puff);
    }
  }
  g.scale.set(scale, scale * heightStretch, scale);
  return g;
}

function buildHedgeRow(THREE, matCache, length = 7.0, variant = 0) {
  const g = new THREE.Group();
  const hedgeMat = makeMat(THREE, matCache, variant % 2 === 0 ? 0x49873e : 0x589845, { roughness: 0.92 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.15, length), hedgeMat);
  body.position.y = 0.575;
  g.add(body);
  return g;
}

function makeGableShapeGeo(THREE, widthZ, heightY, depthX) {
  const shape = new THREE.Shape();
  shape.moveTo(-widthZ * 0.5, 0);
  shape.lineTo(widthZ * 0.5, 0);
  shape.lineTo(0, heightY);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: depthX, bevelEnabled: false });
  // Rotate so triangle spans Z (-widthZ/2..+widthZ/2), Y (0..heightY), and extrudes along X (-depthX/2..+depthX/2)
  geo.rotateY(Math.PI / 2);
  geo.translate(-depthX * 0.5, 0, 0);
  return geo;
}

/**
 * Ref-accurate Thai Rural House (2 authentic variants: Classic Isaan Stilt House &
 * Semi-Concrete/Timber House) with exact trig-fitted gable roofs, aligned stairs,
 * shuttered windows with mullions, side windows, and timber plank trim.
 */
export function buildRuralHouse(THREE, matCache, variant, scale = 1, heightStretch = 1) {
  const g = new THREE.Group();
  const isSemiConcrete = variant % 3 === 1;

  const woodWallPalette = [0xa36336, 0x94562d, 0x854b26];
  const concretePalette = [0xe7dcc8, 0xd8e2dc, 0xede0d4];
  const roofPalette = [0x8895a3, 0xb5441b, 0x386e5f, 0x3f6d94];

  const woodMain = makeMat(THREE, matCache, woodWallPalette[variant % woodWallPalette.length], { roughness: 0.88, texKind: "wood_planks" });
  const woodTrim = makeMat(THREE, matCache, 0x724222, { roughness: 0.9 });
  const woodDark = makeMat(THREE, matCache, 0x4d2725, { roughness: 0.92 });
  const concreteMat = makeMat(THREE, matCache, concretePalette[variant % concretePalette.length], { roughness: 0.88, texKind: "plaster" });
  const footMat = makeMat(THREE, matCache, 0x9ca3af, { roughness: 0.9 });
  const roofMat = makeMat(THREE, matCache, roofPalette[variant % roofPalette.length], { roughness: 0.58, metalness: 0.28, texKind: "corrugated_roof" });
  const winGlow = makeMat(THREE, matCache, 0xfef3c7, { emissive: 0xf59e0b, emissiveIntensity: 0.45, roughness: 0.35 });
  const winDark = makeMat(THREE, matCache, 0x262c51, { roughness: 0.35, metalness: 0.2 });
  const jarMat = makeMat(THREE, matCache, 0x963a1a, { roughness: 0.38, metalness: 0.08 });
  const jarBandMat = makeMat(THREE, matCache, 0xd97706, { roughness: 0.45 });
  const bambooMat = makeMat(THREE, matCache, 0xb69554, { roughness: 0.78 });
  const bulbMat = makeMat(THREE, matCache, 0xfef08a, { emissive: 0xfde047, emissiveIntensity: 2.6, roughness: 0.25 });

  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, noInk = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    if (noInk) m.userData.noInk = true;
    g.add(m);
    return m;
  };

  const addMiniJar = (jx, jz, s = 1) => {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.22 * s, 0.82 * s, 10), jarMat);
    body.position.set(jx, 0.41 * s, jz);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.33 * s, 0.31 * s, 0.16 * s, 10), jarBandMat);
    band.position.set(jx, 0.48 * s, jz);
    band.userData.noInk = true;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 0.05 * s, 9), woodTrim);
    lid.position.set(jx, 0.84 * s, jz);
    g.add(body, band, lid);
  };

  // Helper: exact trig-matched 2-slope pitched gable roof with bargeboards (ปั้นลม), gable vent slats & overhang
  const addPitchedGableRoof = (cabinW, cabinD, baseY, centerZ, gableH, overhangX = 0.54, overhangZ = 0.58) => {
    const gableMesh = new THREE.Mesh(makeGableShapeGeo(THREE, cabinD, gableH, cabinW - 0.04), woodMain);
    gableMesh.position.set(0, baseY, centerZ);
    g.add(gableMesh);

    // Decorative wooden vent louvers on both gable ends (ช่องลมหน้าจั่ว)
    for (const gx of [-cabinW * 0.5 - 0.01, cabinW * 0.5 + 0.01]) {
      for (let v = 0; v < 3; v++) {
        addBox(0.04, 0.06, 0.72 - v * 0.16, woodDark, gx, baseY + 0.28 + v * 0.16, centerZ, 0, 0, 0, true);
      }
    }

    const halfRun = cabinD * 0.5 + overhangZ;
    const slopeAngle = Math.atan2(gableH, cabinD * 0.5);
    const slopeLen = halfRun / Math.cos(slopeAngle);
    const roofW = cabinW + overhangX * 2;
    const midY = baseY + gableH - (halfRun * 0.5) * Math.tan(slopeAngle) + 0.05;

    addBox(roofW, 0.08, slopeLen, roofMat, 0, midY, centerZ - halfRun * 0.5, -slopeAngle, 0, 0);
    addBox(roofW, 0.08, slopeLen, roofMat, 0, midY, centerZ + halfRun * 0.5, slopeAngle, 0, 0);
    addBox(roofW + 0.08, 0.12, 0.14, woodDark, 0, baseY + gableH + 0.06, centerZ);

    // Timber bargeboards (ปั้นลม) along left & right gable edges + fascia boards along front/back eaves
    for (const bx of [-roofW * 0.5 + 0.03, roofW * 0.5 - 0.03]) {
      addBox(0.08, 0.16, slopeLen + 0.04, woodDark, bx, midY - 0.03, centerZ - halfRun * 0.5, -slopeAngle, 0, 0);
      addBox(0.08, 0.16, slopeLen + 0.04, woodDark, bx, midY - 0.03, centerZ + halfRun * 0.5, slopeAngle, 0, 0);
    }
    const eaveY = baseY + gableH - halfRun * Math.tan(slopeAngle);
    addBox(roofW + 0.04, 0.12, 0.06, woodDark, 0, eaveY, centerZ + halfRun, 0, 0, 0, true);
    addBox(roofW + 0.04, 0.12, 0.06, woodDark, 0, eaveY, centerZ - halfRun, 0, 0, 0, true);
  };

  const addShutteredWindow = (x, y, z, lit, rotY = 0) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    const mk = (w, h, d, mat, lx, ly, lz, ry = 0, noInk = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(lx, ly, lz);
      if (ry) m.rotation.y = ry;
      if (noInk) m.userData.noInk = true;
      wg.add(m);
    };
    mk(0.76, 0.88, 0.08, woodDark, 0, 0, 0);
    mk(0.62, 0.74, 0.09, lit ? winGlow : winDark, 0, 0, 0.01, 0, true);
    mk(0.64, 0.04, 0.1, woodDark, 0, 0, 0.02, 0, true);
    mk(0.04, 0.76, 0.1, woodDark, 0, 0, 0.02, 0, true);
    mk(0.88, 0.07, 0.15, woodDark, 0, -0.46, 0.04);
    mk(0.86, 0.06, 0.12, woodDark, 0, 0.45, 0.03);
    mk(0.3, 0.84, 0.04, woodTrim, -0.46, 0, 0.08, 0.35);
    mk(0.3, 0.84, 0.04, woodTrim, 0.46, 0, 0.08, -0.35);
    g.add(wg);
  };

  if (isSemiConcrete) {
    // Variant B: Thai Semi-Concrete / Timber 2-Story Rural House (บ้านครึ่งปูนครึ่งไม้)
    addBox(4.65, 0.24, 3.65, footMat, 0, 0.12, 0);
    addBox(4.35, 2.2, 3.3, concreteMat, 0, 1.34, -0.05);
    // Concrete porch step + wooden door with brass handle + front & side windows
    addBox(1.35, 0.14, 0.55, footMat, 0.95, 0.07, 1.88);
    addBox(0.96, 1.88, 0.08, woodDark, 0.95, 1.18, 1.61);
    addBox(0.82, 1.76, 0.09, woodTrim, 0.95, 1.14, 1.63);
    addBox(0.06, 0.12, 0.06, jarBandMat, 1.24, 1.08, 1.69, 0, 0, 0, true);
    addShutteredWindow(-0.95, 1.42, 1.62, false, 0);
    addShutteredWindow(2.19, 1.42, -0.05, false, Math.PI / 2);
    addShutteredWindow(-2.19, 1.42, -0.05, false, -Math.PI / 2);

    // Front porch awning resting on 2 corner posts + diagonal knee braces + dragon water jar
    const postH = 2.02;
    const porchZ = 2.55;
    for (const px of [-2.05, 2.05]) {
      addBox(0.12, postH, 0.12, woodDark, px, 0.12 + postH * 0.5, porchZ);
      addBox(0.24, 0.14, 0.24, footMat, px, 0.07, porchZ);
      addBox(0.07, 0.45, 0.07, woodDark, px - Math.sign(px) * 0.18, postH - 0.06, porchZ, 0, 0, Math.sign(px) * 0.72);
    }
    addBox(4.35, 0.1, 0.12, woodDark, 0, 0.12 + postH, porchZ);
    const awningAngle = Math.atan2(0.32, 1.15);
    addBox(4.65, 0.07, 1.28, roofMat, 0, 2.28, 2.1, awningAngle, 0, 0);
    addMiniJar(-1.68, 2.08, 1.05);

    // Upper timber floor + vertical corner battens + horizontal trim + windows
    const upperY = 2.5;
    addBox(4.55, 0.14, 3.5, woodDark, 0, upperY, -0.05);
    addBox(4.35, 2.1, 3.3, woodMain, 0, upperY + 1.12, -0.05);
    for (const cx of [-2.16, 2.16]) {
      for (const cz of [-1.68, 1.58]) {
        addBox(0.12, 2.14, 0.12, woodDark, cx, upperY + 1.12, cz);
      }
    }
    for (const wx of [-1.25, 0.0, 1.25]) {
      addShutteredWindow(wx, upperY + 1.16, 1.62, (variant + Math.round(wx)) % 2 === 0, 0);
    }
    addShutteredWindow(2.19, upperY + 1.16, -0.05, true, Math.PI / 2);
    addShutteredWindow(-2.19, upperY + 1.16, -0.05, false, -Math.PI / 2);

    addPitchedGableRoof(4.35, 3.3, upperY + 2.17, -0.05, 1.15, 0.54, 0.58);
  } else {
    // Variant A: Classic Isaan Elevated Wooden Stilt House calibrated to CHAR_SCALE_REF (walkable 2.25m stilt clearance!)
    const deckY = CHAR_SCALE_REF.stiltClearanceM;
    for (const sx of [-2.25, 0, 2.25]) {
      for (const sz of [-1.5, 1.5]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, deckY, 7), woodDark);
        post.position.set(sx, deckY * 0.5, sz);
        g.add(post);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 7), footMat);
        pad.position.set(sx, 0.07, sz);
        g.add(pad);
      }
    }
    addBox(4.7, 0.11, 0.11, woodDark, 0, 1.15, -1.5);
    addBox(4.7, 0.11, 0.11, woodDark, 0, 1.15, 1.5);

    // Lived-in under-house space (ใต้ถุน): bamboo bench (แคร่ไม้ไผ่ 0.54m seat height) + waist-high dragon jars
    addBox(1.85, 0.08, 0.95, bambooMat, -1.1, CHAR_SCALE_REF.chairSeatH, 0.45);
    for (const lx of [-1.9, -0.3]) {
      for (const lz of [0.06, 0.84]) {
        addBox(0.07, CHAR_SCALE_REF.chairSeatH, 0.07, woodDark, lx, CHAR_SCALE_REF.chairSeatH * 0.5, lz);
      }
    }
    addMiniJar(1.85, 1.18, 1.05);
    addMiniJar(2.45, 0.72, 0.9);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 7, 6), bulbMat);
    bulb.position.set(-0.35, deckY - 0.18, 0.45);
    bulb.userData.noInk = true;
    g.add(bulb);

    // Raised timber deck + front veranda (ชานบ้าน) + balustrade posts & handrail
    addBox(5.3, 0.18, 3.85, woodDark, 0, deckY, 0);
    addBox(5.2, 0.08, 0.09, woodMain, 0, deckY + 0.85, 1.84);
    for (let rx = -2.4; rx <= 2.41; rx += 0.6) {
      if (Math.abs(rx - 0.95) < 0.62) continue;
      addBox(0.07, 0.82, 0.07, woodDark, rx, deckY + 0.42, 1.84);
    }

    // Main timber house cabin calibrated for 2.18m door & comfortable headroom
    const cabinW = 4.8;
    const cabinH = 2.55;
    const cabinD = 2.7;
    const cabinZ = -0.35;
    addBox(cabinW, cabinH, cabinD, woodMain, 0, deckY + 0.09 + cabinH * 0.5, cabinZ);
    addBox(cabinW + 0.12, 0.09, cabinD + 0.1, woodDark, 0, deckY + 0.09 + cabinH, cabinZ);
    for (const cx of [-cabinW * 0.5, cabinW * 0.5]) {
      for (const cz of [cabinZ - cabinD * 0.5, cabinZ + cabinD * 0.5]) {
        addBox(0.13, cabinH + 0.08, 0.13, woodDark, cx, deckY + 0.09 + cabinH * 0.5, cz);
      }
    }
    // Character-calibrated front door (1.12m wide x 2.18m tall!)
    addBox(CHAR_SCALE_REF.doorMinW + 0.12, CHAR_SCALE_REF.doorMinH + 0.08, 0.09, woodDark, 0.95, deckY + 0.09 + CHAR_SCALE_REF.doorMinH * 0.5, cabinZ + cabinD * 0.5 + 0.02);
    addBox(CHAR_SCALE_REF.doorMinW, CHAR_SCALE_REF.doorMinH, 0.1, woodTrim, 0.95, deckY + 0.09 + CHAR_SCALE_REF.doorMinH * 0.5 - 0.02, cabinZ + cabinD * 0.5 + 0.04);
    addShutteredWindow(-1.45, deckY + 1.42, cabinZ + cabinD * 0.5 + 0.03, true, 0);
    addShutteredWindow(-0.25, deckY + 1.42, cabinZ + cabinD * 0.5 + 0.03, true, 0);
    addShutteredWindow(cabinW * 0.5 + 0.03, deckY + 1.42, cabinZ, true, Math.PI / 2);
    addShutteredWindow(-cabinW * 0.5 - 0.03, deckY + 1.42, cabinZ, false, -Math.PI / 2);

    addPitchedGableRoof(cabinW, cabinD, deckY + 0.09 + cabinH, cabinZ, 1.32, 0.58, 0.72);

    // Wide character-calibrated wooden staircase (0.95m wide) descending from 2.25m deck to ground
    const stX = 0.95;
    const topZ = 1.88;
    const botZ = 3.25;
    const runZ = botZ - topZ;
    const riseY = deckY;
    const stringerLen = Math.hypot(runZ, riseY);
    const stairAngle = -Math.atan2(runZ, riseY);
    const midZ = (topZ + botZ) * 0.5;
    const midY = riseY * 0.5;
    addBox(0.09, stringerLen, 0.14, woodDark, stX - 0.46, midY, midZ, stairAngle, 0, 0);
    addBox(0.09, stringerLen, 0.14, woodDark, stX + 0.46, midY, midZ, stairAngle, 0, 0);
    addBox(0.06, stringerLen, 0.06, woodMain, stX + 0.46, midY + 0.78, midZ, stairAngle, 0, 0);
    addBox(0.06, 0.78, 0.06, woodDark, stX + 0.46, 0.39, botZ);
    const stepCount = 7;
    for (let s = 1; s <= stepCount; s++) {
      const f = s / (stepCount + 1);
      addBox(0.96, 0.07, 0.25, woodMain, stX, riseY * f, botZ - runZ * f);
    }
  }

  g.scale.set(scale, scale * heightStretch, scale);
  return g;
}

const SHOP_SIGN_TITLES = ["ร้านกาแฟสด", "ขายของชำ", "ก๋วยเตี๋ยวเรือ", "คลินิกเวชกรรม", "ตัดผมชาย"];

/**
 * Ref-accurate Thai Provincial Shophouse (ตึกแถวพาณิชย์ 2-3 ชั้น) v3:
 * Procedural weathered plaster, corrugated shutter & awning textures, real Thai fascia
 * signboard text, projecting street sign, exterior drainpipe, AC fan grille, rooftop tank,
 * and balcony planter box.
 */
export function buildShophouse(THREE, matCache, variant, floors = 2, scale = 1, heightStretch = 1, opts = {}) {
  const g = new THREE.Group();
  const darkPreset = isDarkWorldPreset(opts);
  const wallPalette = [0xfef3c7, 0xdbeafe, 0xf5ebd6, 0xe2e8f0, 0xfecdd3];
  const awningPalette = [0xa84b14, 0x169447, 0x2563eb, 0x0d9488, 0xc9610e];
  const signPalette = [0x4d2725, 0xa82424, 0x26449e, 0x1b683a, 0x262c51];
  const signTitle = SHOP_SIGN_TITLES[variant % SHOP_SIGN_TITLES.length];

  const wallMat = makeMat(THREE, matCache, wallPalette[variant % wallPalette.length], { roughness: 0.84, texKind: "plaster" });
  const trimMat = makeMat(THREE, matCache, 0xf8fafc, { roughness: 0.72 });
  const shutterMat = makeMat(THREE, matCache, 0x64748b, { roughness: 0.48, metalness: 0.45, texKind: "shutter" });
  const awningMat = makeMat(THREE, matCache, awningPalette[variant % awningPalette.length], { roughness: 0.54, metalness: 0.28, texKind: "corrugated_roof" });
  const signTexMat = makeMat(THREE, matCache, signPalette[variant % signPalette.length], { roughness: 0.55, texKind: "shop_sign", texText: signTitle });
  const shopGlassMat = makeMat(THREE, matCache, 0x334155, { emissive: 0xd97706, emissiveIntensity: 0.28, roughness: 0.22, metalness: 0.18 });
  const winLitMat = makeMat(THREE, matCache, 0xfde68a, { emissive: 0xf59e0b, emissiveIntensity: darkPreset ? 2.4 : 0.48, roughness: 0.35 });
  const winDarkMat = makeMat(THREE, matCache, 0x262c51, { roughness: 0.32, metalness: 0.25 });
  const ironMat = makeMat(THREE, matCache, 0x4b5468, { roughness: 0.48, metalness: 0.6 });
  const acMat = makeMat(THREE, matCache, 0xe2e8f0, { roughness: 0.55 });
  const pipeMat = makeMat(THREE, matCache, 0x475569, { roughness: 0.6, metalness: 0.3 });
  const plantMat = makeMat(THREE, matCache, 0x39913c, { roughness: 0.88 });
  const potMat = makeMat(THREE, matCache, 0xb5441b, { roughness: 0.85 });

  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, noInk = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    if (noInk) m.userData.noInk = true;
    g.add(m);
    return m;
  };

  const groundH = 3.45;
  const upperH = 2.75;
  const w = 4.1;
  const d = 3.3;
  const totalH = groundH + Math.max(1, floors - 1) * upperH + 0.55;
  const frontZ = d * 0.5;

  // Main shophouse mass + left/right white party pilasters + stepped rooftop parapet + rooftop water tank
  addBox(w, totalH, d, wallMat, 0, totalH * 0.5, 0);
  addBox(0.26, totalH, 0.2, trimMat, -w * 0.5 + 0.13, totalH * 0.5, frontZ + 0.04);
  addBox(0.26, totalH, 0.2, trimMat, w * 0.5 - 0.13, totalH * 0.5, frontZ + 0.04);
  addBox(w + 0.18, 0.32, d + 0.16, trimMat, 0, totalH + 0.16, 0);
  addBox(w + 0.28, 0.1, d + 0.24, trimMat, 0, totalH + 0.36, 0);
  // Rooftop stainless water tank silhouette
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.92, 10), acMat);
  tank.position.set(-0.95, totalH + 0.78, -0.55);
  g.add(tank);

  // Exterior rainwater drainpipe running down right pilaster
  const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, totalH - 0.2, 7), pipeMat);
  drain.position.set(w * 0.5 - 0.04, (totalH - 0.2) * 0.5, frontZ + 0.14);
  g.add(drain);

  // Ground floor storefront frame + glazed doors/mullions + raised rolling shutter + step
  const openW = w - 0.68;
  addBox(w, 0.12, 0.35, trimMat, 0, 0.06, frontZ + 0.16);
  addBox(openW + 0.12, 2.38, 0.1, ironMat, 0, 1.19, frontZ + 0.01);
  addBox(openW, 1.72, 0.08, shopGlassMat, 0, 0.88, frontZ + 0.03, 0, 0, 0, true);
  for (const mx of [-openW * 0.25, 0, openW * 0.25]) {
    addBox(0.05, 1.72, 0.1, ironMat, mx, 0.88, frontZ + 0.05, 0, 0, 0, true);
  }
  addBox(openW, 0.68, 0.11, shutterMat, 0, 2.04, frontZ + 0.04);
  addBox(openW, 0.05, 0.13, ironMat, 0, 1.72, frontZ + 0.05, 0, 0, 0, true);

  // Corrugated sloped awning + front valence drip-edge + diagonal underside iron struts
  const awningZ = frontZ + 0.62;
  const awningY = 2.46;
  addBox(w - 0.16, 0.07, 1.28, awningMat, 0, awningY, awningZ, 0.22, 0, 0);
  addBox(w - 0.16, 0.14, 0.04, awningMat, 0, awningY - 0.18, frontZ + 1.24, 0, 0, 0, true);
  for (const sx of [-w * 0.38, w * 0.38]) {
    const sdz = 0.95;
    const sdy = 0.38;
    const slen = Math.hypot(sdz, sdy);
    addBox(0.045, 0.045, slen, ironMat, sx, 1.95 + sdy * 0.5, frontZ + sdz * 0.5, -Math.atan2(sdy, sdz), 0, 0);
  }

  // Real Thai shop fascia signboard + projecting vertical street sign
  addBox(w * 0.84, 0.64, 0.12, ironMat, 0, 2.98, frontZ + 0.07);
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.82, 0.6), signTexMat);
  signFace.position.set(0, 2.98, frontZ + 0.14);
  signFace.userData.noInk = true;
  g.add(signFace);

  // Upper stories: cantilevered balcony slabs, iron railings, mullioned windows, AC unit & balcony planter
  for (let f = 1; f < floors; f++) {
    const slabY = groundH + (f - 1) * upperH;
    const wy = slabY + 1.38;
    addBox(w - 0.22, 0.12, 0.56, trimMat, 0, slabY, frontZ + 0.26);
    addBox(w - 0.26, 0.05, 0.05, ironMat, 0, slabY + 0.68, frontZ + 0.5);
    for (let rx = -1.7; rx <= 1.71; rx += 0.425) {
      addBox(0.035, 0.62, 0.035, ironMat, rx, slabY + 0.36, frontZ + 0.5);
    }
    const lit = (variant + f) % 2 === 0;
    for (const wx of [-0.9, 0.9]) {
      addBox(0.98, 1.18, 0.08, ironMat, wx, wy, frontZ + 0.02);
      addBox(0.84, 1.04, 0.09, lit ? winLitMat : winDarkMat, wx, wy, frontZ + 0.03, 0, 0, 0, true);
      addBox(0.86, 0.04, 0.1, ironMat, wx, wy, frontZ + 0.04, 0, 0, 0, true);
      addBox(0.04, 1.06, 0.1, ironMat, wx, wy, frontZ + 0.04, 0, 0, 0, true);
      addBox(1.06, 0.07, 0.16, trimMat, wx, wy - 0.6, frontZ + 0.06);
      // Concrete lintel rain-hood above window
      addBox(1.08, 0.08, 0.22, trimMat, wx, wy + 0.63, frontZ + 0.09);
    }
    if (f === 1) {
      // AC condenser box + dark fan grille circle
      addBox(0.62, 0.42, 0.28, acMat, 1.22, slabY + 0.28, frontZ + 0.16);
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 10), ironMat);
      fan.rotation.x = Math.PI / 2;
      fan.position.set(1.12, slabY + 0.28, frontZ + 0.31);
      fan.userData.noInk = true;
      g.add(fan);
      // Balcony potted plant on left
      addBox(0.42, 0.24, 0.24, potMat, -1.25, slabY + 0.18, frontZ + 0.28);
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), plantMat);
      bush.position.set(-1.25, slabY + 0.42, frontZ + 0.28);
      g.add(bush);
    }
  }

  g.scale.set(scale, scale * heightStretch, scale);
  return g;
}

/**
 * Ref: Ban Sing Tha Old Town, Yasothon (ตึกเก่าบ้านสิงห์ท่า ยโสธร — Sino-Isaan Heritage):
 * Pastel ochre/cream weathered plaster + molded concrete cornice & pilasters, ground-floor
 * wooden louvered folding doors (บานเฟี้ยม), upper-floor arched windows with green/teak wooden
 * shutters, and clay-tile pitched roof.
 */
export function buildYasothonOldTownHouse(THREE, matCache, variant = 0, scale = 1, heightStretch = 1) {
  const g = new THREE.Group();
  const wallPalette = [0xf5dca8, 0xf3e5c8, 0xe8d5c4, 0xd8e6df];
  const shutterPalette = [0x257f59, 0x704120, 0x2f6796];

  const wallMat = makeMat(THREE, matCache, wallPalette[variant % wallPalette.length], { roughness: 0.84, texKind: "plaster" });
  const trimMat = makeMat(THREE, matCache, 0xfaf7f0, { roughness: 0.72 });
  const shutterMat = makeMat(THREE, matCache, shutterPalette[variant % shutterPalette.length], { roughness: 0.82 });
  const woodDark = makeMat(THREE, matCache, 0x54311a, { roughness: 0.88, texKind: "wood_planks" });
  const roofMat = makeMat(THREE, matCache, 0xb5441b, { roughness: 0.62, texKind: "corrugated_roof" });
  const winGlow = makeMat(THREE, matCache, 0xfef3c7, { emissive: 0xf59e0b, emissiveIntensity: 0.35, roughness: 0.35 });
  const winDark = makeMat(THREE, matCache, 0x262c51, { roughness: 0.3 });

  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, noInk = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    if (noInk) m.userData.noInk = true;
    g.add(m);
    return m;
  };

  const w = 4.6;
  const d = 3.6;
  const groundH = 3.2;
  const upperH = 2.9;
  const totalH = groundH + upperH;
  const frontZ = d * 0.5;

  // Main 2-story heritage mass + decorative white pilasters + mid-belt cornice + upper parapet cornice
  addBox(w, totalH, d, wallMat, 0, totalH * 0.5, 0);
  for (const px of [-w * 0.5 + 0.16, 0, w * 0.5 - 0.16]) {
    addBox(0.28, totalH, 0.18, trimMat, px, totalH * 0.5, frontZ + 0.04);
  }
  addBox(w + 0.2, 0.18, d + 0.18, trimMat, 0, groundH, 0);
  addBox(w + 0.24, 0.24, d + 0.22, trimMat, 0, totalH + 0.08, 0);

  // Ground floor: Classic Ban Sing Tha wooden folding doors (บานเฟี้ยม 4 บาน) + transoms
  addBox(w, 0.14, 0.42, trimMat, 0, 0.07, frontZ + 0.18);
  const doorW = 0.82;
  for (const dx of [-1.42, -0.58, 0.58, 1.42]) {
    addBox(doorW, 2.32, 0.09, woodDark, dx, 1.24, frontZ + 0.03);
    addBox(doorW - 0.14, 1.05, 0.11, shutterMat, dx, 1.65, frontZ + 0.04, 0, 0, 0, true);
  }
  // Vintage timber-framed transom fanlight above folding doors
  addBox(w - 0.5, 0.42, 0.08, trimMat, 0, 2.66, frontZ + 0.03);
  addBox(w - 0.72, 0.28, 0.1, winGlow, 0, 2.66, frontZ + 0.04, 0, 0, 0, true);

  // Upper floor: Sino-Portuguese Arched Windows with curved fanlight arches & green wooden shutters
  const wy = groundH + 1.42;
  for (const wx of [-1.18, 1.18]) {
    // White molded arch surround
    addBox(1.12, 1.28, 0.1, trimMat, wx, wy - 0.08, frontZ + 0.03);
    const archTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.1, 14, 1, false, 0, Math.PI), trimMat);
    archTrim.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    archTrim.position.set(wx, wy + 0.54, frontZ + 0.03);
    g.add(archTrim);

    // Recessed window glass + arched fanlight
    const glassMat = variant % 2 === 0 ? winGlow : winDark;
    addBox(0.86, 1.12, 0.11, glassMat, wx, wy - 0.06, frontZ + 0.04, 0, 0, 0, true);
    const archGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.11, 12, 1, false, 0, Math.PI), glassMat);
    archGlass.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    archGlass.position.set(wx, wy + 0.5, frontZ + 0.04);
    archGlass.userData.noInk = true;
    g.add(archGlass);

    // Molded window sill + open louvered wooden shutters
    addBox(1.26, 0.1, 0.22, trimMat, wx, wy - 0.74, frontZ + 0.09);
    addBox(0.38, 1.14, 0.05, shutterMat, wx - 0.62, wy - 0.06, frontZ + 0.12, 0, 0.36, 0);
    addBox(0.38, 1.14, 0.05, shutterMat, wx + 0.62, wy - 0.06, frontZ + 0.12, 0, -0.36, 0);
  }

  // Clay-tile pitched roof with gable infills & eaves overhang
  const gableH = 1.15;
  const gableMesh = new THREE.Mesh(makeGableShapeGeo(THREE, d, gableH, w - 0.04), wallMat);
  gableMesh.position.set(0, totalH + 0.2, 0);
  g.add(gableMesh);
  const halfRun = d * 0.5 + 0.45;
  const slopeAngle = Math.atan2(gableH, d * 0.5);
  const slopeLen = halfRun / Math.cos(slopeAngle);
  const midY = totalH + 0.2 + gableH - (halfRun * 0.5) * Math.tan(slopeAngle) + 0.05;
  addBox(w + 0.7, 0.09, slopeLen, roofMat, 0, midY, -halfRun * 0.5, -slopeAngle, 0, 0);
  addBox(w + 0.7, 0.09, slopeLen, roofMat, 0, midY, halfRun * 0.5, slopeAngle, 0, 0);
  addBox(w + 0.76, 0.13, 0.15, trimMat, 0, totalH + 0.2 + gableH + 0.06, 0);

  g.scale.set(scale, scale * heightStretch, scale);
  return g;
}

/**
 * Ref: Yasothon Old Town Boutique Cafe (คาเฟ่บ้านสิงห์ท่า / Vachi Oldtown vibe):
 * Exposed warm vintage brick + dark steel-framed glass storefront, striped canvas awning,
 * warm hanging Edison bulbs, Thai coffee signboard, outdoor bistro table + 2 chairs,
 * A-frame chalkboard menu, and potted greenery.
 */
export function buildYasothonCafe(THREE, matCache, variant = 0, scale = 1, heightStretch = 1) {
  const g = new THREE.Group();
  const brickMat = makeMat(THREE, matCache, 0xb36243, { roughness: 0.88, texKind: "brick" });
  const plasterMat = makeMat(THREE, matCache, 0xf3ead8, { roughness: 0.84, texKind: "plaster" });
  const steelMat = makeMat(THREE, matCache, 0x4b5468, { roughness: 0.45, metalness: 0.55 });
  const woodMat = makeMat(THREE, matCache, 0x965a31, { roughness: 0.84, texKind: "wood_planks" });
  const awningMat = makeMat(THREE, matCache, variant % 2 === 0 ? 0x1b6b3b : 0x983b19, { roughness: 0.78, texKind: "striped_awning" });
  const cafeGlow = makeMat(THREE, matCache, 0xfef3c7, { emissive: 0xf59e0b, emissiveIntensity: 0.55, roughness: 0.25 });
  const signMat = makeMat(THREE, matCache, 0x4d2725, {
    roughness: 0.55,
    texKind: "shop_sign",
    texText: variant % 2 === 0 ? "คาเฟ่สิงห์ท่า • COFFEE" : "วาชี โอลด์ทาวน์ • CAFE",
  });
  const bulbMat = makeMat(THREE, matCache, 0xfef08a, { emissive: 0xfde047, emissiveIntensity: 2.8, roughness: 0.2 });
  const plantMat = makeMat(THREE, matCache, 0x39913c, { roughness: 0.86 });
  const potMat = makeMat(THREE, matCache, 0xc86314, { roughness: 0.82 });

  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, noInk = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    if (noInk) m.userData.noInk = true;
    g.add(m);
    return m;
  };

  const w = 4.8;
  const d = 3.5;
  const groundH = 3.35;
  const upperH = 2.65;
  const frontZ = d * 0.5;

  // Exposed brick ground story + warm cream plastered upper loft + timber roof overhang
  addBox(w, groundH, d, brickMat, 0, groundH * 0.5, 0);
  addBox(w, upperH, d, plasterMat, 0, groundH + upperH * 0.5, 0);
  addBox(w + 0.22, 0.2, d + 0.2, steelMat, 0, groundH, 0);
  addBox(w + 0.3, 0.26, d + 0.26, steelMat, 0, groundH + upperH + 0.13, 0);

  // Large black-steel & glass cafe storefront + warm glowing coffee counter inside
  addBox(w + 0.2, 0.12, 1.55, plasterMat, 0, 0.06, frontZ + 0.72); // front patio deck
  addBox(3.9, 2.55, 0.08, steelMat, 0, 1.38, frontZ + 0.01);
  addBox(3.72, 2.38, 0.06, cafeGlow, 0, 1.38, frontZ + 0.05, 0, 0, 0, true);
  // Black steel storefront mullions + wooden cafe door on right
  for (const mx of [-1.24, 0, 0.85]) {
    addBox(0.06, 2.42, 0.08, steelMat, mx, 1.38, frontZ + 0.075, 0, 0, 0, true);
  }
  addBox(3.76, 0.06, 0.08, steelMat, 0, 1.92, frontZ + 0.075, 0, 0, 0, true);
  addBox(0.95, 2.1, 0.11, woodMat, 1.38, 1.18, frontZ + 0.07);

  // Striped canvas cafe awning + warm hanging Edison bulbs underneath
  addBox(4.35, 0.08, 1.35, awningMat, 0, 2.74, frontZ + 0.65, 0.28, 0, 0);
  addBox(4.35, 0.18, 0.04, awningMat, 0, 2.48, frontZ + 1.28, 0, 0, 0, true);
  for (let bx = -1.7; bx <= 1.71; bx += 0.68) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), bulbMat);
    bulb.position.set(bx, 2.42, frontZ + 1.12);
    bulb.userData.noInk = true;
    g.add(bulb);
  }

  // Cafe fascia wooden signboard above awning
  addBox(4.1, 0.64, 0.12, steelMat, 0, 3.24, frontZ + 0.08);
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.58), signMat);
  signFace.position.set(0, 3.24, frontZ + 0.15);
  signFace.userData.noInk = true;
  g.add(signFace);

  // Upper floor: wide loft picture window + timber window box with greenery
  const wy = groundH + 1.42;
  addBox(2.9, 1.35, 0.1, steelMat, 0, wy, frontZ + 0.03);
  addBox(2.74, 1.2, 0.11, cafeGlow, 0, wy, frontZ + 0.04, 0, 0, 0, true);
  addBox(0.06, 1.22, 0.12, steelMat, -0.68, wy, frontZ + 0.06, 0, 0, 0, true);
  addBox(0.06, 1.22, 0.12, steelMat, 0.68, wy, frontZ + 0.06, 0, 0, 0, true);
  addBox(2.95, 0.24, 0.3, woodMat, 0, wy - 0.78, frontZ + 0.16);
  for (const gx of [-1.0, -0.35, 0.35, 1.0]) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), plantMat);
    bush.position.set(gx, wy - 0.54, frontZ + 0.18);
    g.add(bush);
  }

  // Outdoor sidewalk bistro table + 2 chairs + A-frame chalkboard menu + potted plant!
  const patioZ = frontZ + 0.92;
  // Round wooden bistro table calibrated to CHAR_SCALE_REF
  const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 12), woodMat);
  tTop.position.set(-1.02, CHAR_SCALE_REF.tableH, patioZ);
  const tLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, CHAR_SCALE_REF.tableH - 0.1, 8), steelMat);
  tLeg.position.set(-1.02, (CHAR_SCALE_REF.tableH - 0.1) * 0.5 + 0.08, patioZ);
  const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.05, 10), steelMat);
  tBase.position.set(-1.02, 0.14, patioZ);
  g.add(tTop, tLeg, tBase);
  // 2 cafe chairs flanking table
  for (const side of [-1, 1]) {
    const cx = -1.02 + side * 0.68;
    addBox(0.46, 0.06, 0.46, woodMat, cx, CHAR_SCALE_REF.chairSeatH, patioZ);
    addBox(0.06, 0.48, 0.46, woodMat, cx + side * 0.21, CHAR_SCALE_REF.chairSeatH + 0.26, patioZ);
    addBox(0.045, CHAR_SCALE_REF.chairSeatH - 0.1, 0.045, steelMat, cx - 0.18, CHAR_SCALE_REF.chairSeatH * 0.5 + 0.05, patioZ - 0.18);
    addBox(0.045, CHAR_SCALE_REF.chairSeatH - 0.1, 0.045, steelMat, cx + 0.18, CHAR_SCALE_REF.chairSeatH * 0.5 + 0.05, patioZ + 0.18);
  }
  // A-frame chalkboard menu stand on right patio
  addBox(0.48, 0.86, 0.05, steelMat, 1.85, 0.52, patioZ + 0.12, -0.18, -0.25, 0);
  addBox(0.48, 0.86, 0.05, woodMat, 1.85, 0.52, patioZ - 0.12, 0.18, -0.25, 0);
  // Potted cafe plant on far left
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 9), potMat);
  pot.position.set(-2.05, 0.32, patioZ - 0.1);
  const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 1), plantMat);
  foliage.position.set(-2.05, 0.72, patioZ - 0.1);
  g.add(pot, foliage);

  g.scale.set(scale, scale * heightStretch, scale);
  return g;
}

/**
 * Ref: Phu Phan / Isaan Stratified Sandstone Rock Outcrop (กลุ่มหินทรายภูพาน):
 * Layered horizontal sandstone strata in warm terracotta / ochre / sun-baked sandstone
 * tones with flat beveled top ledges and wild grass tufts tucked in crevices.
 */
export function buildSandstoneRockCluster(THREE, matCache, variant = 0, scale = 1) {
  const g = new THREE.Group();
  const baseMat = makeMat(THREE, matCache, 0xad6943, { roughness: 0.94, texKind: "plaster" });
  const midMat = makeMat(THREE, matCache, 0xc98356, { roughness: 0.92, texKind: "plaster" });
  const topMat = makeMat(THREE, matCache, 0xd49c6a, { roughness: 0.9 });
  const grassMat = makeMat(THREE, matCache, 0x5c9418, { roughness: 0.88 });

  // Main stepped stratified sandstone boulder (3 horizontal geological strata)
  const s1 = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.65, 0.65, 7), baseMat);
  s1.position.set(0, 0.32, 0);
  s1.scale.set(1.25, 1, 0.88);
  s1.rotation.y = variant * 0.8;

  const s2 = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.38, 0.58, 7), midMat);
  s2.position.set(0.14, 0.88, -0.06);
  s2.scale.set(1.18, 1, 0.84);
  s2.rotation.y = variant * 0.8 + 0.25;

  const s3 = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 1.08, 0.44, 6), topMat);
  s3.position.set(0.22, 1.34, -0.1);
  s3.scale.set(1.12, 1, 0.82);
  s3.rotation.y = variant * 0.8 + 0.5;
  g.add(s1, s2, s3);

  // Flanking secondary sandstone slabs + pebbles
  const sideRock = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.88, 0.52, 6), midMat);
  sideRock.position.set(-1.35, 0.26, 0.52);
  sideRock.scale.set(1.15, 1, 0.9);
  sideRock.rotation.y = 0.6;

  const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), topMat);
  pebble.position.set(1.28, 0.16, 0.65);
  pebble.scale.set(1.3, 0.65, 1.0);
  g.add(sideRock, pebble);

  // Wild grass tufts tucked around rock crevices
  for (const [gx, gz] of [[-0.85, 0.95], [0.95, 0.88], [-1.55, -0.15]]) {
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.38, 4), grassMat);
      blade.position.set(gx + (b - 1.5) * 0.08, 0.18, gz + (b % 2) * 0.06);
      blade.rotation.set((b % 2 ? 1 : -1) * 0.2, 0, (b - 1.5) * 0.18);
      blade.userData.noInk = true;
      g.add(blade);
    }
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * Ref: Rural Isaan Asphalt Road + Red Laterite Shoulder (ถนนลาดยางอีสาน + ไหล่ทางดินแดง):
 * Weathered asphalt with wheel tracks & white edge lines, yellow dashed centerline,
 * red laterite gravel shoulder, white-black concrete guide posts (หลักนำทางขาว-ดำ),
 * kilometer stone (หลักกิโล), and roadside grass/sandstone pebbles.
 */
export function buildIsaanRoadShowcaseSegment(THREE, matCache) {
  const g = new THREE.Group();
  const asphaltMat = makeMat(THREE, matCache, 0x3b424d, { roughness: 0.9, texKind: "asphalt_isaan" });
  const lateriteMat = makeMat(THREE, matCache, 0xb8582c, { roughness: 0.95, texKind: "laterite_shoulder" });
  const dashMat = makeMat(THREE, matCache, 0xfacc15, { roughness: 0.7 });
  const whiteMat = makeMat(THREE, matCache, 0xf8fafc, { roughness: 0.72 });
  const blackMat = makeMat(THREE, matCache, 0x262c51, { roughness: 0.78 });

  // 9.0m weathered asphalt carriageway
  const road = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 14.0), asphaltMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01;
  road.userData.noInk = true;
  g.add(road);

  // Dashed yellow centerline
  for (let z = -5.5; z <= 5.5; z += 3.2) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.5), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.018, z);
    dash.userData.noInk = true;
    g.add(dash);
  }

  // 2.6m red laterite gravel shoulders on both sides
  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 14.0), lateriteMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(side * 5.9, 0.006, 0);
    sh.userData.noInk = true;
    g.add(sh);

    // Classic Thai white-and-black striped concrete roadside guide posts (หลักนำทางขาว-ดำ)
    for (const gz of [-4.2, 0.0, 4.2]) {
      const pWhite = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.16), whiteMat);
      pWhite.position.set(side * 5.15, 0.36, gz);
      const pBand = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.18, 0.17), blackMat);
      pBand.position.set(side * 5.15, 0.56, gz);
      pBand.userData.noInk = true;
      g.add(pWhite, pBand);
    }
  }

  // Classic Thai highway kilometer stone (หลักกิโลเมตร) on right shoulder
  const kmBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.68, 0.24), whiteMat);
  kmBase.position.set(5.8, 0.34, 1.6);
  const kmTop = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.2, 0.25), blackMat);
  kmTop.position.set(5.8, 0.62, 1.6);
  g.add(kmBase, kmTop);

  // Sandstone rock accent on left embankment
  const rock = buildSandstoneRockCluster(THREE, matCache, 1, 0.55);
  rock.position.set(-6.4, 0, -2.0);
  g.add(rock);

  return g;
}

/**
 * Ref: Traditional Isaan Thiang Na (เถียงนา / บ้านนา):
 * 6 hardwood stilts on field stones, slatted bamboo raised deck + open veranda,
 * woven bamboo walls (ฝาขัดแตะ) with propped-open shading shutter, steep layered
 * thatch grass roof (หลังคามุงหญ้าคา/แฝก), bamboo ladder, clay water jar & shaded hammock below.
 */
export function buildThiangNaHut(THREE, matCache, variant = 0, scale = 1) {
  const g = new THREE.Group();
  const postMat = makeMat(THREE, matCache, 0x754b2c, { roughness: 0.92, texKind: "bark" });
  const bambooMat = makeMat(THREE, matCache, 0xb89658, { roughness: 0.84 });
  const wovenMat = makeMat(THREE, matCache, 0xc9a66b, { roughness: 0.88, texKind: "woven_bamboo" });
  const thatchMat = makeMat(THREE, matCache, 0xb59254, { roughness: 0.95, texKind: "thatch_roof" });
  const stoneMat = makeMat(THREE, matCache, 0x78716c, { roughness: 0.92 });
  const jarMat = makeMat(THREE, matCache, 0xa1512c, { roughness: 0.55 });
  const clothMat = makeMat(THREE, matCache, variant % 2 === 0 ? 0x1d4ed8 : 0xb91c1c, { roughness: 0.85 });

  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, noInk = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    if (noInk) m.userData.noInk = true;
    g.add(m);
    return m;
  };

  const deckY = 1.92;
  const hutW = 3.85;
  const hutD = 3.15;

  // 6 natural hardwood stilts resting on flat field stones (calibrated to CHAR_SCALE_REF)
  for (const sx of [-1.75, 0, 1.75]) {
    for (const sz of [-1.32, 1.32]) {
      const h = deckY + 2.25;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.115, h, 7), postMat);
      post.position.set(sx, h * 0.5, sz);
      g.add(post);
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 0.12, 6), stoneMat);
      stone.position.set(sx, 0.06, sz);
      g.add(stone);
    }
  }

  // Raised bamboo floor beams + slatted bamboo floor deck (พื้นฟากไม้ไผ่)
  addBox(hutW + 0.4, 0.12, 0.14, postMat, 0, deckY - 0.05, -1.32);
  addBox(hutW + 0.4, 0.12, 0.14, postMat, 0, deckY - 0.05, 1.32);
  for (let i = 0; i < 12; i++) {
    const pz = -1.42 + i * 0.26;
    addBox(hutW + 0.36, 0.06, 0.2, bambooMat, 0, deckY + 0.04, pz);
  }
  // Low bamboo railing along left & back veranda
  addBox(hutW + 0.24, 0.07, 0.07, bambooMat, 0, deckY + 0.72, -1.34);
  addBox(0.07, 0.07, hutD, bambooMat, -1.78, deckY + 0.72, 0);

  // Breathable woven bamboo walls (ฝาขัดแตะ) — 2.15m tall for comfortable standing headroom!
  const wallH = 2.15;
  addBox(hutW, wallH, 0.08, wovenMat, 0, deckY + 0.08 + wallH * 0.5, -1.34);
  addBox(0.08, wallH, hutD * 0.65, wovenMat, -1.78, deckY + 0.08 + wallH * 0.5, -0.42);
  addBox(0.08, wallH * 0.45, hutD * 0.65, wovenMat, 1.78, deckY + 0.08 + wallH * 0.22, -0.42);
  // Propped-open woven shutter awning on right side with bamboo prop stick
  addBox(0.07, 1.15, 1.48, wovenMat, 2.26, deckY + 1.72, -0.42, 0, 0, 0.85);
  addBox(0.045, 1.05, 0.045, bambooMat, 2.24, deckY + 1.18, -0.42, 0, 0, -0.35);

  // Steep layered thatch grass gable roof (หลังคามุงแฝก/หญ้าคา)
  const roofBaseY = deckY + 2.22;
  const gableH = 1.42;
  const gableMesh = new THREE.Mesh(makeGableShapeGeo(THREE, hutD, gableH, hutW - 0.04), wovenMat);
  gableMesh.position.set(0, roofBaseY, 0);
  g.add(gableMesh);

  const halfRun = hutD * 0.5 + 0.82;
  const slopeAngle = Math.atan2(gableH, hutD * 0.5);
  const slopeLen = halfRun / Math.cos(slopeAngle);
  const roofW = hutW + 1.35;
  const midY = roofBaseY + gableH - (halfRun * 0.5) * Math.tan(slopeAngle) + 0.07;
  addBox(roofW, 0.2, slopeLen, thatchMat, 0, midY, -halfRun * 0.5, -slopeAngle, 0, 0);
  addBox(roofW, 0.2, slopeLen, thatchMat, 0, midY, halfRun * 0.5, slopeAngle, 0, 0);
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, roofW + 0.2, 7), bambooMat);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.set(0, roofBaseY + gableH + 0.14, 0);
  g.add(ridge);

  // Wide character-calibrated bamboo ladder (0.82m wide!) from ground (z=2.45) up to deck (z=1.45, y=deckY)
  const ladX = 0.85;
  const lRun = 2.45 - 1.45;
  const lLen = Math.hypot(lRun, deckY);
  const lAngle = -Math.atan2(lRun, deckY);
  for (const dx of [-0.39, 0.39]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, lLen, 6), bambooMat);
    rail.position.set(ladX + dx, deckY * 0.5, (2.45 + 1.45) * 0.5);
    rail.rotation.x = lAngle;
    g.add(rail);
  }
  for (let r = 1; r <= 6; r++) {
    const f = r / 7;
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.82, 6), bambooMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(ladX, deckY * f, 2.45 - lRun * f);
    g.add(rung);
  }

  // Shaded under-hut hammock (เปลญวน) + waist-high clay water jar
  addBox(1.85, 0.09, 0.62, clothMat, -0.85, 0.68, 0.0, 0, 0.35, 0);
  const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.72, 9), jarMat);
  jar.position.set(1.55, 0.36, 0.75);
  g.add(jar);

  g.scale.setScalar(scale);
  return g;
}

function makeLinearColor(THREE, hex) {
  if (THREE?.Color) return new THREE.Color(hex);
  return {
    r: ((hex >> 16) & 255) / 255,
    g: ((hex >> 8) & 255) / 255,
    b: (hex & 255) / 255,
  };
}

let cachedWaterRigScene = null;
let cachedWaterRig = null;

function syncWaterAtmosphereUniforms(scene, uniforms) {
  if (!scene || !uniforms) return;
  if (cachedWaterRigScene !== scene || !cachedWaterRig) {
    cachedWaterRigScene = scene;
    cachedWaterRig = typeof scene.getObjectByName === "function" ? scene.getObjectByName("atmosphere-rig") : null;
  }

  let keyLight = null;
  let hemiLight = null;
  if (cachedWaterRig?.children) {
    for (const child of cachedWaterRig.children) {
      if (child.isDirectionalLight && !keyLight) keyLight = child;
      else if (child.isHemisphereLight && !hemiLight) hemiLight = child;
    }
  }

  let sunset = 0.0;
  let nightDim = 1.0;
  let rbGap = 0.0;

  if (keyLight?.color) {
    rbGap = keyLight.color.r - keyLight.color.b;
    sunset = Math.max(0, Math.min(1, (rbGap - 0.45) / 0.4));
  }

  if (scene.fog?.color) {
    const fc = scene.fog.color;
    const fogLuma = 0.2126 * fc.r + 0.7152 * fc.g + 0.0722 * fc.b;
    const hemiLuma = hemiLight?.color
      ? 0.2126 * hemiLight.color.r + 0.7152 * hemiLight.color.g + 0.0722 * hemiLight.color.b
      : 0.4;
    if (sunset < 0.1 && fogLuma < 0.045 && (hemiLuma < 0.42 || rbGap < -0.15)) {
      nightDim = 0.56;
    }
  }

  uniforms.uSunset.value = sunset;
  uniforms.uNightDim.value = nightDim;
}

const WATER_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;
#include <common>
#include <fog_pars_vertex>

void main() {
  vec4 worldPosition = modelMatrix * vec4( position, 1.0 );
  vWorldPos = worldPosition.xyz;
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uNearDay;
uniform vec3 uHorizonDay;
uniform vec3 uNearSunset;
uniform vec3 uHorizonSunset;
uniform vec3 uGlintDay;
uniform vec3 uGlintSunset;
uniform float uSunset;
uniform float uNightDim;
uniform float uGolden;

varying vec3 vWorldPos;

#include <common>
#include <fog_pars_fragment>

void main() {
  vec3 V = vWorldPos - cameraPosition;
  float d = max( length( V ), 1e-4 );
  float dep = asin( clamp( -V.y / d, 0.0, 1.0 ) );

  float nearMix = smoothstep( 0.025, 0.28, dep );
  vec3 dayCol = mix( uHorizonDay, uNearDay, nearMix );
  vec3 sunsetCol = mix( uHorizonSunset, uNearSunset, nearMix );
  vec3 baseCol = mix( dayCol, sunsetCol, clamp( uSunset, 0.0, 1.0 ) );

  if ( uGolden > 0.5 ) {
    baseCol = mix( baseCol, baseCol * vec3( 1.02, 1.05, 0.86 ), nearMix * 0.35 );
  }

  // Subtle crisp horizontal wave glint lines with derivative Nyquist fade to prevent shimmer
  float wx = vWorldPos.x * 1.1 + sin( vWorldPos.z * 1.35 ) * 0.38;
  float wz1 = vWorldPos.z * 1.65 + sin( vWorldPos.x * 0.75 ) * 0.18;
  float rowId1 = floor( wz1 );
  float fw1 = max( fwidth( wz1 ), 0.02 );
  float halfW1 = clamp( fw1 * 0.82, 0.035, 0.2 );
  float mask1 = 1.0 - smoothstep( halfW1 * 0.38, halfW1, abs( fract( wz1 ) - 0.5 ) );
  float aaFade1 = 1.0 - smoothstep( 0.28, 0.55, fw1 );
  float dash1 = smoothstep( 0.36, 0.62, sin( wx * 2.2 + rowId1 * 2.17 ) * 0.5 + 0.5 )
              * smoothstep( 0.3, 0.62, cos( wx * 1.05 - rowId1 * 1.73 ) * 0.5 + 0.5 );

  float wz2 = vWorldPos.z * 2.85 + sin( vWorldPos.x * 1.25 + 1.7 ) * 0.14;
  float rowId2 = floor( wz2 );
  float fw2 = max( fwidth( wz2 ), 0.02 );
  float halfW2 = clamp( fw2 * 0.82, 0.04, 0.22 );
  float mask2 = 1.0 - smoothstep( halfW2 * 0.38, halfW2, abs( fract( wz2 ) - 0.5 ) );
  float aaFade2 = 1.0 - smoothstep( 0.26, 0.52, fw2 );
  float dash2 = smoothstep( 0.42, 0.68, sin( wx * 2.8 - rowId2 * 1.91 ) * 0.5 + 0.5 )
              * smoothstep( 0.34, 0.66, cos( wx * 1.4 + rowId2 * 2.41 ) * 0.5 + 0.5 );

  float glintAngle = smoothstep( 0.015, 0.075, dep ) * ( 1.0 - smoothstep( 0.34, 0.92, dep ) );
  float glint = clamp(
    ( mask1 * dash1 * aaFade1 * 0.9 + mask2 * dash2 * aaFade2 * 0.5 ) * glintAngle,
    0.0,
    1.0
  );

  vec3 glintCol = mix( uGlintDay, uGlintSunset, clamp( uSunset, 0.0, 1.0 ) );
  vec3 waterCol = mix( baseCol, glintCol, glint * 0.32 ) * uNightDim;

  gl_FragColor = vec4( waterCol, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/**
 * Create a depression-angle sky-reflecting water shader material for flooded rice paddies and ponds.
 */
export function createDepressionWaterMaterial(THREE, opts = {}) {
  const golden = Boolean(opts.golden);
  if (!THREE?.ShaderMaterial) {
    const fallback = new THREE.MeshStandardMaterial({
      color: golden ? 0x247ca8 : 0x1a7db0,
      roughness: 0.16,
      metalness: 0.25,
    });
    fallback.userData = { ...(fallback.userData || {}), noInk: true };
    return fallback;
  }

  const uniforms = {
    uNearDay: { value: makeLinearColor(THREE, 0x0c5a8c) },
    uHorizonDay: { value: makeLinearColor(THREE, 0x2a9cc8) },
    uNearSunset: { value: makeLinearColor(THREE, 0x23306a) },
    uHorizonSunset: { value: makeLinearColor(THREE, 0xb98a9e) },
    uGlintDay: { value: makeLinearColor(THREE, 0xdcf4ff) },
    uGlintSunset: { value: makeLinearColor(THREE, 0xffd7c4) },
    uSunset: { value: 0.0 },
    uNightDim: { value: 1.0 },
    uGolden: { value: golden ? 1.0 : 0.0 },
    fogColor: { value: makeLinearColor(THREE, 0x273f5e) },
    fogDensity: { value: 0.01 },
    fogNear: { value: 1.0 },
    fogFar: { value: 1000.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    fog: true,
    toneMapped: true,
    transparent: false,
  });
  mat.userData = { ...(mat.userData || {}), noInk: true, waterUniforms: uniforms };
  return mat;
}

/**
 * Ref: Isaan Flooded Rice Paddy Plot (ทุ่งนาอีสาน):
 * Raised hand-packed earthen bunds (คันนา) framing all 4 sides, mirror-like shallow
 * water surface reflecting sky, neat planted rows of emerald/golden-green rice stalks,
 * and a bamboo drainage culvert pipe through the bund.
 */
export function buildIsaanRicePaddyPlot(THREE, matCache, opts = {}) {
  const g = new THREE.Group();
  const w = Number(opts.w ?? 9.5);
  const d = Number(opts.d ?? 8.5);
  const golden = Boolean(opts.golden);

  const bundMat = makeMat(THREE, matCache, 0x85633f, { roughness: 0.94, texKind: "laterite_shoulder" });
  const bundGrassMat = makeMat(THREE, matCache, 0x5c9418, { roughness: 0.88 });
  const waterKey = `water_dep_shader|${golden ? 1 : 0}`;
  let waterMat = matCache?.get?.(waterKey);
  if (!waterMat) {
    waterMat = createDepressionWaterMaterial(THREE, { golden });
    matCache?.set?.(waterKey, waterMat);
  }
  const stalkMat1 = makeMat(THREE, matCache, golden ? 0xd8c13b : 0x5bb832, { roughness: 0.82 });
  const stalkMat2 = makeMat(THREE, matCache, golden ? 0xb0b830 : 0x73d143, { roughness: 0.8 });
  const pipeMat = makeMat(THREE, matCache, 0x9ca3af, { roughness: 0.85 });

  // Mirror-like flooded paddy water plane
  const water = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.5, d - 0.5), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.06;
  water.userData.noInk = true;
  if (waterMat?.userData?.waterUniforms) {
    water.onBeforeRender = (_renderer, scene) => {
      syncWaterAtmosphereUniforms(scene, waterMat.userData.waterUniforms);
    };
  }
  g.add(water);

  // Raised sloped earthen bunds (คันนา) around all 4 edges with grassy crown strip
  const bundH = 0.28;
  const bundW = 0.62;
  const addBund = (bw, bd, x, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bundH, bd), bundMat);
    b.position.set(x, bundH * 0.5, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.82, 0.06, bd * 0.82), bundGrassMat);
    top.position.set(x, bundH + 0.02, z);
    top.userData.noInk = true;
    g.add(b, top);
  };
  addBund(w + bundW, bundW, 0, -d * 0.5);
  addBund(w + bundW, bundW, 0, d * 0.5);
  addBund(bundW, d, -w * 0.5, 0);
  addBund(bundW, d, w * 0.5, 0);

  // Concrete/bamboo irrigation drain pipe cutting across front bund
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, bundW + 0.35, 8), pipeMat);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(w * 0.22, 0.14, d * 0.5);
  g.add(pipe);

  // Lush fan-shaped rice stalk clusters (กอข้าว) planted in dense natural rows
  const cols = Math.max(7, Math.floor((w - 1.2) / 0.78));
  const rows = Math.max(7, Math.floor((d - 1.2) / 0.78));
  const bladeGeo = new THREE.BoxGeometry(0.045, 0.58, 0.015);
  bladeGeo.translate(0, 0.29, 0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jx = (((r * 13 + c * 7) % 5) - 2) * 0.04;
      const jz = (((r * 5 + c * 17) % 5) - 2) * 0.04;
      const rx = -w * 0.5 + 0.8 + (c / Math.max(1, cols - 1)) * (w - 1.6) + jx;
      const rz = -d * 0.5 + 0.8 + (r / Math.max(1, rows - 1)) * (d - 1.6) + jz;
      const mat = (r + c) % 2 === 0 ? stalkMat1 : stalkMat2;
      // 5 fanning grassy blades per rice hill (reads as real lush rice tuft, not cones!)
      for (let b = 0; b < 5; b++) {
        const ang = (b / 5) * Math.PI * 2 + r * 0.6;
        const blade = new THREE.Mesh(bladeGeo, mat);
        blade.position.set(rx, 0.05, rz);
        blade.rotation.set(0.32 + (b % 2) * 0.14, ang, 0);
        blade.scale.set(1, 0.82 + ((r + c + b) % 3) * 0.16, 1);
        blade.userData.noInk = true;
        g.add(blade);
      }
    }
  }

  return g;
}

/**
 * Ref: Rural Isaan Red Laterite Dirt Road (ถนนดินแดงลูกรังอีสาน):
 * Crimson/burnt-orange laterite road with compacted dark wheel ruts, grassy embankment
 * edges, scattered gravel pebbles, rustic wooden fence, and wooden plank culvert crossing.
 */
export function buildRedDirtRoadSegment(THREE, matCache) {
  const g = new THREE.Group();
  const dirtMat = makeMat(THREE, matCache, 0xc05d2f, { roughness: 0.95, texKind: "red_dirt_road" });
  const grassEdgeMat = makeMat(THREE, matCache, 0x5c9418, { roughness: 0.92 });
  const pebbleMat = makeMat(THREE, matCache, 0x924521, { roughness: 0.95 });
  const woodMat = makeMat(THREE, matCache, 0x85552d, { roughness: 0.9, texKind: "wood_planks" });

  // 7.6m wide crimson laterite dirt road with wheel ruts
  const road = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 14.0), dirtMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.015;
  road.userData.noInk = true;
  g.add(road);

  // Wild grass tufts & loose laterite stones lining both road edges
  for (const side of [-1, 1]) {
    for (let z = -5.8; z <= 5.8; z += 1.6) {
      const gx = side * (3.95 + ((Math.abs(Math.round(z)) % 3) * 0.18));
      for (let b = 0; b < 3; b++) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 4), grassEdgeMat);
        tuft.position.set(gx + (b - 1) * 0.14, 0.2, z + (b % 2) * 0.12);
        tuft.rotation.set((b % 2 ? 1 : -1) * 0.18, 0, (b - 1) * 0.22);
        tuft.userData.noInk = true;
        g.add(tuft);
      }
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), pebbleMat);
      stone.position.set(side * 3.65, 0.06, z + 0.45);
      stone.scale.set(1.3, 0.6, 1.0);
      stone.userData.noInk = true;
      g.add(stone);
    }
  }

  // Rustic wooden plank bridge/crossing leading off left side into paddy field
  for (let i = 0; i < 4; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.24), woodMat);
    plank.position.set(-4.55, 0.05, -0.45 + i * 0.28);
    g.add(plank);
  }

  // Rustic wooden pasture fence along right edge
  const fence = buildFenceSegment(THREE, matCache, 10.5, false);
  fence.position.set(4.85, 0, 0);
  g.add(fence);

  return g;
}

export function buildFenceSegment(THREE, matCache, length = 5.6, isUrban = false) {
  const g = new THREE.Group();
  const mat = makeMat(THREE, matCache, isUrban ? 0xdbe2ea : 0x94643d, {
    roughness: 0.88,
    texKind: isUrban ? "plaster" : "wood_planks",
  });
  const capMat = makeMat(THREE, matCache, isUrban ? 0x94a3b8 : 0x54311a, { roughness: 0.85 });
  const railH = isUrban ? 1.25 : 1.05;
  if (isUrban) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, length), mat);
    wall.position.y = 0.525;
    const coping = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, length + 0.04), capMat);
    coping.position.y = 1.08;
    g.add(wall, coping);
  } else {
    for (const ry of [0.36, 0.78]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, length), mat);
      rail.position.y = ry;
      g.add(rail);
    }
  }
  const posts = Math.max(2, Math.round(length / 2.2) + 1);
  for (let i = 0; i < posts; i++) {
    const z = -length * 0.5 + (i / (posts - 1)) * length;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, railH, 0.24), mat);
    post.position.set(0, railH * 0.5, z);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.3), capMat);
    cap.position.set(0, railH + 0.04, z);
    g.add(post, cap);
  }
  return g;
}

export function buildUtilityPole(THREE, matCache, sideSign = 1, withTransformer = false) {
  const g = new THREE.Group();
  const poleMat = makeMat(THREE, matCache, 0x94a3b8, { roughness: 0.86, texKind: "plaster" });
  const armMat = makeMat(THREE, matCache, 0x4b5468, { roughness: 0.72, metalness: 0.35 });
  const ceramicMat = makeMat(THREE, matCache, 0x963a1a, { roughness: 0.45 });
  const lampMat = makeMat(THREE, matCache, 0xfef08a, { emissive: 0xfde047, emissiveIntensity: 3.1, roughness: 0.3 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.36), armMat);
  base.position.y = 0.16;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 6.5, 4), poleMat);
  pole.position.y = 3.25;
  pole.rotation.y = Math.PI / 4;
  g.add(base, pole);

  for (const cy of [5.35, 5.75]) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.09, 0.09), armMat);
    cross.position.set(0, cy, 0);
    g.add(cross);
    if (cy > 5.6) {
      for (const ix of [-0.58, 0, 0.58]) {
        const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.16, 7), ceramicMat);
        ins.position.set(ix, cy + 0.12, 0);
        g.add(ins);
      }
    }
  }

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.07, 0.07), armMat);
  arm.position.set(-sideSign * 0.65, 6.18, 0);
  arm.rotation.z = sideSign * 0.14;
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.11, 0.28), armMat);
  hood.position.set(-sideSign * 1.25, 6.26, 0);
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.2), lampMat);
  bulb.position.set(-sideSign * 1.25, 6.19, 0);
  bulb.userData.noInk = true;
  g.add(arm, hood, bulb);

  if (withTransformer) {
    const tx = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.48), armMat);
    tx.position.set(sideSign * 0.34, 4.35, 0);
    g.add(tx);
  }
  return g;
}

export function buildRoadSign(THREE, matCache, isHighway = true, label = "") {
  const g = new THREE.Group();
  const postMat = makeMat(THREE, matCache, 0x94a3b8, { roughness: 0.55, metalness: 0.35 });
  const footMat = makeMat(THREE, matCache, 0x64748b, { roughness: 0.85 });
  const signText = label || (isHighway ? "ขอนแก่น 12 กม.|ทางแยกข้างหน้า" : "ตัวเมือง 3 กม.|ลดความเร็ว");
  const faceMat = makeMat(THREE, matCache, isHighway ? 0x15803d : 0x1d4ed8, {
    roughness: 0.55,
    texKind: "road_sign",
    texText: signText,
  });

  for (const px of [-0.72, 0.72]) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.18, 7), footMat);
    pad.position.set(px, 0.09, -0.1);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 3.15, 7), postMat);
    post.position.set(px, 1.58, -0.1);
    g.add(pad, post);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.22, 0.08), postMat);
  back.position.set(0, 2.88, 0);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.16), faceMat);
  face.position.set(0, 2.88, 0.048);
  face.userData.noInk = true;
  g.add(back, face);
  return g;
}

function addRoadWithTJunction(THREE, parent, matCache, theme, rng, guard, opts = {}) {
  const {
    width = WORLD_ZONES.roadWidthM,
    zStart = 20,
    tJunctionZ = WORLD_ZONES.tJunctionZ,
    color = 0x334155,
    shoulderColor = 0x9c5a32,
    dashed = true,
    y = -0.014,
  } = opts;

  const length = zStart - tJunctionZ;
  const centerZ = (zStart + tJunctionZ) * 0.5;
  const isUrban = theme === "urban_town";
  const isUrbanLike = isUrban || theme === "market";
  const isMarket = theme === "market";
  const roadMat = theme === "rural_isaan"
    ? makeMat(THREE, matCache, color, { roughness: 0.94, texKind: "red_dirt_road" })
    : makeMat(THREE, matCache, color, { roughness: 0.9, texKind: "asphalt_isaan" });

  const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(width, length), roadMat);
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(0, y, centerZ);
  mainRoad.receiveShadow = true;
  mainRoad.userData.noInk = true;
  parent.add(mainRoad);

  const crossRoadMat = theme === "rural_isaan"
    ? makeMat(THREE, matCache, 0x334155, { roughness: 0.9, texKind: "asphalt_isaan" })
    : roadMat;
  // For highway_road, let the road continue straight into the flat Yasothon paddy horizon (no abrupt T-junction cutoff!)
  if (theme !== "highway_road") {
    const crossRoad = new THREE.Mesh(new THREE.PlaneGeometry(88, width + 0.6), crossRoadMat);
    crossRoad.rotation.x = -Math.PI / 2;
    crossRoad.position.set(0, y + 0.001, tJunctionZ);
    crossRoad.receiveShadow = true;
    crossRoad.userData.noInk = true;
    parent.add(crossRoad);
  }

  // Curb / shoulder expansion seams + T-junction apron joint
  if (shoulderColor) {
    const seamDarkMat = makeMat(THREE, matCache, isUrbanLike ? 0x3f4350 : 0x3d2418, { roughness: 0.92 });
    const seamHiMat = makeMat(THREE, matCache, isUrbanLike ? 0xcfd6e0 : 0xc48b63, { roughness: 0.88 });
    const seamLen = theme === "highway_road" ? length : Math.max(4, zStart - (tJunctionZ + width * 0.5));
    const seamCenterZ = theme === "highway_road" ? centerZ : (zStart + (tJunctionZ + width * 0.5)) * 0.5;
    for (const side of [-1, 1]) {
      const seam = new THREE.Mesh(new THREE.PlaneGeometry(0.11, seamLen), seamDarkMat);
      seam.rotation.x = -Math.PI / 2;
      seam.position.set(side * (width * 0.5 + 0.02), y + 0.002, seamCenterZ);
      seam.receiveShadow = true;
      seam.userData.noInk = true;
      parent.add(seam);

      const bevel = new THREE.Mesh(new THREE.PlaneGeometry(0.06, seamLen), seamHiMat);
      bevel.rotation.x = -Math.PI / 2;
      bevel.position.set(side * (width * 0.5 + 0.095), y + 0.0025, seamCenterZ);
      bevel.receiveShadow = true;
      bevel.userData.noInk = true;
      parent.add(bevel);
    }
    if (theme !== "highway_road") {
      const apronJoint = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.2, 0.12), seamDarkMat);
      apronJoint.rotation.x = -Math.PI / 2;
      apronJoint.position.set(0, y + 0.0022, tJunctionZ + width * 0.5);
      apronJoint.receiveShadow = true;
      apronJoint.userData.noInk = true;
      parent.add(apronJoint);
    }
  }

  // Sidewalk / gravel shoulder setbacks on both sides (narrower muted gravel for highway_road so it never looks pasted-on)
  if (shoulderColor) {
    const shW = theme === "highway_road" ? 1.15 : WORLD_ZONES.sidewalkSetbackM;
    const shMat = makeMat(THREE, matCache, shoulderColor, {
      roughness: 0.94,
      texKind: isUrbanLike ? "plaster" : theme === "highway_road" ? "asphalt_isaan" : "laterite_shoulder",
    });
    for (const side of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(shW, length), shMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.set(side * (width * 0.5 + shW * 0.5), y - 0.002, centerZ);
      sh.receiveShadow = true;
      sh.userData.noInk = true;
      parent.add(sh);
    }
    if (theme !== "highway_road") {
      const crossSh = new THREE.Mesh(new THREE.PlaneGeometry(90, width + shW * 2), shMat);
      crossSh.rotation.x = -Math.PI / 2;
      crossSh.position.set(0, y - 0.003, tJunctionZ);
      crossSh.receiveShadow = true;
      crossSh.userData.noInk = true;
      parent.add(crossSh);
    }
  }

  if (dashed || theme === "rural_isaan") {
    const dashMat = makeMat(THREE, matCache, 0xfacc15, { roughness: 0.8 });
    if (dashed) {
      for (let z = tJunctionZ + 6.0; z <= zStart - 2; z += 4.2) {
        if (z > -5.5 && z < 5.5) continue;
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.0), dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(0, y + 0.004, z);
        dash.userData.noInk = true;
        parent.add(dash);
      }
    }
    if (theme !== "highway_road") {
      for (let x = -38; x <= 38; x += 4.6) {
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.18), dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(x, y + 0.004, tJunctionZ);
        dash.userData.noInk = true;
        parent.add(dash);
      }
    }
  }

  // T-Junction End-Cap: keep highway_road & rural_isaan road centers OPEN to the horizon/main road (no houses blocking the highway!)
  const capZ = tJunctionZ - 8.2;
  if (isUrbanLike) {
    const junctionSign = buildRoadSign(THREE, matCache, false);
    if (guard.tryReserve("t-junction-sign", 0, tJunctionZ - 6.2, 1.1, 0.4, { allowOnRoad: true, padding: 1.5 })) {
      junctionSign.position.set(0, 0, tJunctionZ - 6.2);
      parent.add(junctionSign);
    }
  }

  const capXs = isUrbanLike
    ? [-21, -13, -5.2, 5.2, 13, 21]
    : theme === "highway_road"
      ? [-24, -15, 15, 24]
      : [-22, -13, 13, 22];
  capXs.forEach((cx, idx) => {
    const cz = capZ - (idx % 2) * 2.4;
    if (!guard.tryReserve(`t-cap-bldg-${idx}`, cx, cz, 2.5, 2.2, { allowOnRoad: true, padding: 1.65 })) return;
    const sc = 1.0 + (rng() - 0.5) * 0.16;
    const hs = 0.94 + rng() * 0.16;
    const bldg =
      isUrbanLike
        ? (idx % 3 === 0
            ? (isMarket ? buildMarketTentCluster(THREE, matCache, idx, sc) : buildYasothonCafe(THREE, matCache, idx, sc, hs))
            : idx % 3 === 1
              ? buildYasothonOldTownHouse(THREE, matCache, idx, sc, hs)
              : buildShophouse(THREE, matCache, idx + 2, idx % 2 === 0 ? 3 : 2, sc, hs, { isDarkPreset: Boolean(opts.isDarkPreset) }))
        : buildRuralHouse(THREE, matCache, idx + 1, sc, hs);
    bldg.position.set(cx, 0, cz);
    bldg.rotation.y = (rng() - 0.5) * 0.14;
    parent.add(bldg);
  });

  // Highway white-and-black roadside guide posts (หลักนำทางขาว-ดำ) placed cleanly beyond the guardrail stretch
  if (theme === "highway_road") {
    const whiteMat = makeMat(THREE, matCache, 0xf8fafc, { roughness: 0.72 });
    const blackMat = makeMat(THREE, matCache, 0x262c51, { roughness: 0.78 });
    for (let z = -24; z >= tJunctionZ + 6; z -= 6.5) {
      for (const side of [-1, 1]) {
        const gx = side * (width * 0.5 + 0.82);
        const pWhite = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.14), whiteMat);
        pWhite.position.set(gx, 0.36, z);
        const pBand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 0.15), blackMat);
        pBand.position.set(gx, 0.56, z);
        pBand.userData.noInk = true;
        parent.add(pWhite, pBand);
      }
    }
  }

  // Mid-ground transition hedges & trees behind T-junction buildings (keep highway_road center open!)
  for (let i = 0; i < 14; i++) {
    const tx = -30 + i * 4.6 + (rng() - 0.5) * 1.2;
    if (theme === "highway_road" && Math.abs(tx) < 10.5) continue;
    const tz = capZ - 5.2 - rng() * 4.5;
    if (!guard.tryReserve(`t-cap-tree-${i}`, tx, tz, 1.3, 1.3, { allowOnRoad: true, padding: 1.5 })) continue;
    const tree = buildLowPolyTree(THREE, matCache, i, 1.15 + rng() * 0.45, 0.9 + rng() * 0.25);
    tree.position.set(tx, 0, tz);
    tree.rotation.y = rng() * Math.PI * 2;
    parent.add(tree);
  }
}

function addRicePaddiesAndPonds(THREE, parent, matCache, rng, guard) {
  const patches = [
    { x: -18.5, z: -13, w: 12.5, d: 10.5, golden: false },
    { x: 18.5, z: -14, w: 12.5, d: 10.5, golden: true },
    { x: -20.5, z: -27, w: 14.0, d: 11.0, golden: true },
    { x: 20.5, z: -28, w: 14.0, d: 11.0, golden: false },
  ];

  patches.forEach((p, i) => {
    const plot = buildIsaanRicePaddyPlot(THREE, matCache, { w: p.w, d: p.d, golden: p.golden });
    plot.position.set(p.x, -0.02, p.z);
    parent.add(plot);
  });

  // Place character-calibrated Thiang Na huts (เถียงนา) overlooking the rice paddies + sandstone outcrops
  const hutSlots = [
    { x: -12.6, z: -18.5, ry: 0.45, v: 0 },
    { x: 12.8, z: -20.5, ry: -0.45, v: 1 },
  ];
  for (const h of hutSlots) {
    if (!guard || guard.tryReserve(`thiang-na-${h.v}`, h.x, h.z, 2.3, 2.0, { kind: "building" })) {
      const hut = buildThiangNaHut(THREE, matCache, h.v, 1.0);
      hut.position.set(h.x, 0, h.z);
      hut.rotation.y = h.ry;
      parent.add(hut);
    }
  }

  const rockSlots = [
    { x: -10.8, z: -9.5, s: 0.72, v: 0 },
    { x: 11.2, z: -11.8, s: 0.68, v: 1 },
    { x: -11.5, z: -29.5, s: 0.85, v: 2 },
  ];
  for (const r of rockSlots) {
    if (!guard || guard.tryReserve(`sandstone-${r.v}`, r.x, r.z, 1.4 * r.s, 1.2 * r.s, { kind: "rock" })) {
      const rock = buildSandstoneRockCluster(THREE, matCache, r.v, r.s);
      rock.position.set(r.x, 0, r.z);
      parent.add(rock);
    }
  }
}

/**
 * Mid-Ground Transition Layer (hedges, low trees, wooden fences) between roadside buildings
 * and distant Zone 3 mountains to mask the hard ground-to-mountain seam.
 */
function buildMarketTentCluster(THREE, matCache, idx = 0, scale = 1.0) {
  const g = new THREE.Group();
  const tentPal = [0xdc2626, 0x2563eb, 0x16a34a, 0xf97316, 0xec4899];
  const color = tentPal[idx % tentPal.length];
  const poleMat = makeMat(THREE, matCache, 0xcbd5e1, { roughness: 0.4, metalness: 0.6 });
  const roofMat = makeMat(THREE, matCache, color, { roughness: 0.72, texKind: "striped_awning" });
  const tableMat = makeMat(THREE, matCache, 0x945a31, { roughness: 0.75, texKind: "wood_planks" });
  const skirtMat = makeMat(THREE, matCache, tentPal[(idx + 2) % tentPal.length], { roughness: 0.8 });

  for (const [px, pz] of [[-1.35, -0.95], [1.35, -0.95], [-1.35, 0.95], [1.35, 0.95]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8), poleMat);
    p.position.set(px, 1.25, pz);
    g.add(p);
  }
  const peak = new THREE.Mesh(new THREE.ConeGeometry(2.0, 0.78, 4), roofMat);
  peak.rotation.y = Math.PI / 4;
  peak.position.set(0, 2.86, 0);
  const valance = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.24, 2.1), roofMat);
  valance.position.set(0, 2.42, 0);
  const tbl = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.78, 0.95), skirtMat);
  tbl.position.set(0, 0.39, 0.15);
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.07, 1.02), tableMat);
  top.position.set(0, 0.81, 0.15);
  g.add(peak, valance, tbl, top);
  g.scale.setScalar(scale);
  return g;
}

function addMidGroundTransition(THREE, transitionGroup, matCache, theme, rng) {
  const isUrban = theme === "urban_town" || theme === "market";
  for (let i = 0; i < 18; i++) {
    const u = i / 17;
    const angle = -Math.PI * 0.72 + u * Math.PI * 1.44;
    const dist = 46 + (i % 3) * 6.5;
    const x = Math.sin(angle) * dist;
    const z = -Math.cos(angle) * dist;
    if (z > 14 && Math.abs(x) < 20) continue;
    // Keep highway & rural village center vistas open (never drop trees/hedges on road vanishing point)
    if (!isUrban && Math.abs(x) < 12.5) continue;

    if (isUrban && i % 3 === 0) {
      const hedge = buildHedgeRow(THREE, matCache, 7.5, i);
      hedge.position.set(x, 0, z);
      hedge.rotation.y = angle + Math.PI * 0.5;
      transitionGroup.add(hedge);
    } else if (isUrban && i % 3 === 1) {
      const fence = buildFenceSegment(THREE, matCache, 7.0, isUrban);
      fence.position.set(x, 0, z);
      fence.rotation.y = angle + Math.PI * 0.5;
      transitionGroup.add(fence);
    } else {
      // Rural/highway Yasothon countryside: natural scattered broadleaf/palm trees (NO boxy European hedges!)
      if (!isUrban && i % 2 === 1) continue;
      const tree = buildLowPolyTree(THREE, matCache, i, 1.05 + rng() * 0.35, 0.85 + rng() * 0.2);
      tree.position.set(x, 0, z);
      tree.rotation.y = rng() * Math.PI * 2;
      transitionGroup.add(tree);
    }
  }
}

/**
 * Zone 3 Horizon Backdrop (68–135m radius): sculpted undulating mountain ridges
 * (two atmospheric depth layers — NO pointy pyramid cones!) + distant urban skyline.
 */
function buildMountainRidgeStrip(THREE, mat, radius, baseH, ampH, phase, arcStart, arcEnd, segs = 48) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const h =
      baseH +
      Math.sin(u * Math.PI * 5.2 + phase) * ampH * 0.55 +
      Math.sin(u * Math.PI * 11.4 + phase * 1.7) * ampH * 0.28 +
      Math.cos(u * Math.PI * 2.4 + phase * 0.5) * ampH * 0.22;
    const y = Math.max(2.0, h) * Math.sin(u * Math.PI);
    pts.push([u, y]);
  }
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const u = pts[i][0];
    const angle = arcStart + u * (arcEnd - arcStart);
    const x = Math.sin(angle) * radius;
    const z = -Math.cos(angle) * radius;
    positions.push(x, -0.8, z);
    positions.push(x, pts[i][1], z);
  }
  for (let i = 0; i < segs; i++) {
    const b0 = i * 2;
    const t0 = i * 2 + 1;
    const b1 = (i + 1) * 2;
    const t1 = (i + 1) * 2 + 1;
    indices.push(b0, b1, t0, t0, b1, t1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noInk = true;
  return mesh;
}

function addZone3Horizon(THREE, horizonGroup, matCache, theme, rng) {
  // Authentic Yasothon / Khorat Plateau flat horizon: NO tall mountain walls!
  // Instead, render low distant treeline silhouettes (แนวป่าหัวไร่ปลายนา, 2.5–4.8m tall) + open Isaan sky.
  const isUrbanHorizon = theme === "urban_town" || theme === "market";
  const nearColor = isUrbanHorizon ? 0x52637a : theme === "highway_road" ? 0x48764a : 0x45794b;
  const farColor = isUrbanHorizon ? 0x6b7c93 : theme === "highway_road" ? 0x5b8961 : 0x57895f;

  const nearMat = makeMat(THREE, matCache, nearColor, { roughness: 0.96, side: THREE.DoubleSide });
  const farMat = makeMat(THREE, matCache, farColor, { roughness: 0.98, side: THREE.DoubleSide });

  horizonGroup.add(
    buildMountainRidgeStrip(THREE, nearMat, 88, 2.8, 1.8, 0.7, -Math.PI * 0.78, Math.PI * 0.78, 64),
    buildMountainRidgeStrip(THREE, farMat, 126, 4.2, 2.2, 2.3, -Math.PI * 0.82, Math.PI * 0.82, 64)
  );

  // For rural/highway Yasothon landscapes, add distant Thiang Na huts (เถียงนา) on the far rice paddies
  if (!isUrbanHorizon) {
    const farHuts = [
      { x: -16, z: -62, ry: 0.35 },
      { x: 18, z: -68, ry: -0.4 },
      { x: 2.5, z: -74, ry: 0.15 },
    ];
    for (let i = 0; i < farHuts.length; i++) {
      const fh = farHuts[i];
      if (theme === "highway_road" && Math.abs(fh.x) < 12) continue;
      const hut = buildThiangNaHut(THREE, matCache, i, 1.0);
      hut.position.set(fh.x, 0, fh.z);
      hut.rotation.y = fh.ry;
      horizonGroup.add(hut);
    }
  }

  if (isUrbanHorizon) {
    const towerMat = makeMat(THREE, matCache, 0x7c8aa0, { roughness: 0.9 });
    const towerMat2 = makeMat(THREE, matCache, 0x64748b, { roughness: 0.9 });
    for (let i = -8; i <= 8; i++) {
      // Keep center directly behind clocktower lower/stepped so no giant solid wall blocks the sky
      const centerFactor = Math.abs(i) <= 1 ? 0.62 : 1.0;
      const tx = i * 8.6 + (rng() - 0.5) * 2.0;
      const tz = -76 - (Math.abs(i) % 3) * 10;
      const tw = 4.6 + rng() * 2.8;
      const th = (9.5 + rng() * 10.5) * centerFactor;
      const mat = i % 2 === 0 ? towerMat : towerMat2;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), mat);
      tower.position.set(tx, th * 0.5, tz);
      // Stepped rooftop mechanical penthouse for authentic skyline silhouette
      const crown = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.62, 1.8, tw * 0.62), mat);
      crown.position.set(tx, th + 0.9, tz);
      horizonGroup.add(tower, crown);
    }
  }
}

/**
 * Build the 3-zone wide game-map around a `2din3dland` stage with strict FootprintGuard clearance.
 */
export function buildMacroWorldForStage(THREE, stageInfo, stageKey, opts = {}) {
  if (!stageInfo?.config?.grounded) {
    return { theme: "ungrounded", midgroundCount: 0, horizonCount: 0, hasTJunction: false, placedFootprints: 0 };
  }

  const theme = classifyWorldTheme(stageKey, stageInfo.config);
  if (theme === "indoor") {
    return { theme, midgroundCount: 0, horizonCount: 0, hasTJunction: false, placedFootprints: 0 };
  }

  const darkPreset = isDarkWorldPreset({
    stageKey,
    mood: opts?.mood ?? stageInfo?.mood ?? stageInfo?.config?.mood,
    lighting: opts?.lighting ?? stageInfo?.lighting ?? stageInfo?.config?.lighting,
    isDark: opts?.isDark ?? stageInfo?.isDark,
    isDarkPreset: opts?.isDarkPreset,
  });

  const kind = inferGroundKind(stageKey);
  const paletteColor =
    kind === "grass"
      ? "#5c914a"
      : kind === "sand"
        ? "#d6c096"
        : kind === "dirt"
          ? "#9b7d59"
          : kind === "asphalt"
            ? "#3f4652"
            : "#64748b";

  const tex = getWideGroundTexture(THREE, kind, paletteColor);
  const skirtGeo = new THREE.PlaneGeometry(420, 420);
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = new THREE.MeshStandardMaterial({
    ...(tex ? { map: tex } : { color: paletteColor }),
    roughness: 0.94,
    metalness: 0.02,
  });
  trackedWorldMaterials.add(skirtMat);
  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  skirt.name = "wide-horizon-skirt";
  skirt.position.set(0, -0.028, 0);
  skirt.receiveShadow = true;
  skirt.userData.noInk = true;
  stageInfo.stageGroup.add(skirt);

  const rng = makePrng(hashStr(stageKey) + 131);
  const matCache = new Map();
  trackedStageMatCaches.add(matCache);
  const isRural = theme === "rural_isaan";
  const isUrban = theme === "urban_town";
  const isMarket = theme === "market";
  const isUrbanLike = isUrban || isMarket;
  const roadW = isRural ? 8.2 : isMarket ? 4.8 : WORLD_ZONES.roadWidthM;

  // Enforce 3.0m clear radius around crosswalk (z=0.9) and T-Junction (z=-44)
  const guard = new FootprintGuard({
    minPadding: WORLD_ZONES.minFootprintPaddingM,
    roadHalfW: roadW * 0.5,
    clearCircles: [
      { x: 0, z: 0.9, radius: WORLD_ZONES.junctionClearRadiusM + 2.0 },
      { x: 0, z: WORLD_ZONES.tJunctionZ, radius: WORLD_ZONES.junctionClearRadiusM + 2.5 },
    ],
  });
  if (isMarket) {
    // Protect core stage's pedestrian market stall strips from Zone 2 overlaps
    guard.tryReserve("stage-market-row-l", -3.8, -9.0, 1.4, 8.5, { allowOnRoad: true, allowInCorridor: true });
    guard.tryReserve("stage-market-row-r", 3.8, -9.0, 1.4, 8.5, { allowOnRoad: true, allowInCorridor: true });
  }

  const macroRoot = new THREE.Group();
  macroRoot.name = "macro-world-root";

  const bufferGroup = new THREE.Group();
  bufferGroup.name = "layer-camera-buffer";
  const transitionGroup = new THREE.Group();
  transitionGroup.name = "layer-midground-transition";
  const horizonGroup = new THREE.Group();
  horizonGroup.name = "layer-horizon";

  let midgroundCount = 0;
  const placeGuarded = (id, obj, x, z, halfW, halfD, rotY = 0, opts = {}) => {
    if (!guard.tryReserve(id, x, z, halfW, halfD, opts)) return false;
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    obj.traverse((c) => {
      if (c.isMesh) c.receiveShadow = true;
    });
    bufferGroup.add(obj);
    midgroundCount++;
    return true;
  };

  let hasTJunction = false;
  if (theme === "highway_road" || isRural || isUrbanLike) {
    hasTJunction = true;
    addRoadWithTJunction(THREE, bufferGroup, matCache, theme, rng, guard, {
      width: roadW,
      color: isRural ? 0xae673d : isMarket ? 0x475569 : 0x334155,
      shoulderColor: isUrbanLike ? 0x94a3b8 : isRural ? 0x825b36 : 0x5c5852,
      dashed: !isRural && !isMarket,
      isDarkPreset: darkPreset,
    });

    if (!isUrbanLike) {
      addRicePaddiesAndPonds(THREE, bufferGroup, matCache, rng, guard);
    }

    // Utility poles with strict 1.65m buffer & sidewalk setback (skip highway_road where stage owns clean right-verge poles)
    const poleX = roadW * 0.5 + WORLD_ZONES.sidewalkSetbackM + (isMarket ? 1.4 : 0.4);
    if (theme !== "highway_road") {
      for (let z = isMarket ? -20 : -10; z >= -36; z -= 8.5) {
        for (const side of [-1, 1]) {
          placeGuarded(
            `pole-${side}-${z}`,
            buildUtilityPole(THREE, matCache, side, side === 1 && Math.abs(Math.round(z)) % 17 < 9),
            side * poleX,
            z,
            0.45,
            0.45,
            0,
            { kind: "pole" }
          );
        }
      }
    }
    // Avoid duplicating stage's foreground left sign; place far roadside directional sign cleanly on right
    placeGuarded(
      "sign-r",
      buildRoadSign(
        THREE,
        matCache,
        theme === "highway_road",
        theme === "highway_road" ? "สามแยกข้างหน้า|ลดความเร็ว" : isMarket ? "ตลาดนัดชุมชน|เปิดทุกวัน" : "ย่านเมืองเก่า|บ้านสิงห์ท่า"
      ),
      poleX + 0.35,
      -26.0,
      1.1,
      0.35,
      -0.14,
      { kind: "sign" }
    );

    // Zone 2 Camera Buffer: Kitbashed buildings placed with 2.5m+ setback beyond poles & 1.65m inter-building buffer
    // For highway_road, push rural houses far into distant farm clusters (|x| >= 22) so open Yasothon rice paddies dominate!
    const bldgSetback = theme === "highway_road" ? 15.5 : 4.8;
    for (const side of [-1, 1]) {
      for (let z = 6; z >= -36; z -= 8.4) {
        if (theme === "highway_road" && Math.abs(Math.round(z)) % 3 !== 0) continue;
        const innerX = side * (poleX + bldgSetback) + (rng() - 0.5) * 1.0;
        const sc = 0.92 + rng() * 0.18;
        const hs = 0.94 + rng() * 0.14;
        // Align naturally toward the street with subtle organic ±6 deg variation (never chaotic spin)
        const rot = (isUrbanLike ? side * (-Math.PI / 2) : side * (-Math.PI / 2 + 0.18)) + (rng() - 0.5) * 0.12;
        const idx = Math.abs(Math.round(z)) + (side > 0 ? 1 : 0);
        const obj = isMarket
          ? (idx % 2 === 0
              ? buildMarketTentCluster(THREE, matCache, idx, sc)
              : buildShophouse(THREE, matCache, idx, 2 + (idx % 2), sc, hs, { isDarkPreset: darkPreset }))
          : isUrban
            ? (idx % 3 === 0
                ? buildYasothonCafe(THREE, matCache, idx, sc, hs)
                : idx % 3 === 1
                  ? buildYasothonOldTownHouse(THREE, matCache, idx, sc, hs)
                  : buildShophouse(THREE, matCache, idx, 2 + (idx % 2), sc, hs, { isDarkPreset: darkPreset }))
            : buildRuralHouse(THREE, matCache, idx, sc, hs);
        placeGuarded(`bldg-in-${side}-${z}`, obj, innerX, z, 2.6 * sc, 2.3 * sc, rot, { kind: "building" });

        // Far market tent cluster along outer lane past z = -19
        if (isMarket && z <= -19) {
          placeGuarded(
            `mkt-tent-far-${side}-${z}`,
            buildMarketTentCluster(THREE, matCache, idx + 3, 0.95),
            side * 4.2,
            z,
            1.4,
            1.1,
            side * (-Math.PI / 2),
            { kind: "stall" }
          );
        }

        // Outer Zone 2 row (|x| ~ 24..31m)
        if (Math.abs(Math.round(z)) % 2 === 0) {
          const outerX = side * (24.0 + rng() * 7.0);
          const osc = 0.92 + rng() * 0.2;
          const ohs = 0.92 + rng() * 0.18;
          const oObj = isUrbanLike
            ? buildShophouse(THREE, matCache, idx + 3, 2 + ((idx + 1) % 3), osc, ohs, { isDarkPreset: darkPreset })
            : buildRuralHouse(THREE, matCache, idx + 2, osc, ohs);
          placeGuarded(`bldg-out-${side}-${z}`, oObj, outerX, z - 2.2, 2.6 * osc, 2.3 * osc, side * (-Math.PI / 2) + (rng() - 0.5) * 0.22, { kind: "building" });
        }
      }
    }

    // Kitbashed trees across Zone 2 Buffer — strictly checked by FootprintGuard so zero overlap with roofs/poles/signs!
    for (let i = 0; i < 40; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tx = side * (poleX + 2.6 + rng() * 24);
      const tz = -38 + rng() * 50;
      const sc = 0.85 + rng() * 0.42;
      placeGuarded(
        `tree-${i}`,
        buildLowPolyTree(THREE, matCache, i, sc, 0.88 + rng() * 0.26),
        tx,
        tz,
        1.25 * sc,
        1.25 * sc,
        rng() * Math.PI * 2,
        { kind: "tree" }
      );
    }
  } else {
    for (let i = 0; i < 52; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = 11.0 + rng() * 28;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist - 10;
      const sc = 0.88 + rng() * 0.48;
      placeGuarded(
        `nat-tree-${i}`,
        buildLowPolyTree(THREE, matCache, i, sc, 0.86 + rng() * 0.28),
        tx,
        tz,
        1.3 * sc,
        1.3 * sc,
        rng() * Math.PI * 2,
        { kind: "tree" }
      );
    }
  }

  addMidGroundTransition(THREE, transitionGroup, matCache, theme, rng);
  addZone3Horizon(THREE, horizonGroup, matCache, theme, rng);

  macroRoot.add(bufferGroup, transitionGroup, horizonGroup);
  applyToonInkOutlines(THREE, bufferGroup, { opacity: 0.24 });
  stageInfo.stageGroup.add(macroRoot);

  return {
    theme,
    midgroundCount,
    horizonCount: horizonGroup.children.length,
    transitionCount: transitionGroup.children.length,
    hasTJunction,
    placedFootprints: guard.footprints.length,
  };
}
