/**
 * GLB Prop Loader, Height Normalizer & Cache for `2din3dland`.
 *
 * Supports:
 * - Explicit per-prop `prop.glb` path/URL
 * - Automatic type mapping: `assets/glb/props/<type>.glb` for vehicles (`civic_car`,
 *   `dek_waen_moto`, `racing_pickup`, `car`), trees (`tree`), and buildings (`house`,
 *   `shopfront`, `building`, `apartment`)
 * - Auto-scale height normalization (grounded at y=0, centered X/Z), `castShadow`/`receiveShadow`,
 *   `applyToonInkOutlines`, wheel-mesh discovery for vehicle spin, and seamless procedural fallback.
 */

import { applyToonInkOutlines } from "./paint2d3d.js";

export const AUTO_GLB_PROP_TYPES = new Set([
  "civic_car",
  "dek_waen_moto",
  "racing_pickup",
  "car",
  "tree",
  "house",
  "shopfront",
  "building",
  "apartment",
]);

export const PROP_TARGET_HEIGHTS = Object.freeze({
  civic_car: 1.15,
  dek_waen_moto: 1.0,
  racing_pickup: 1.45,
  car: 1.1,
  tree: 2.8,
  house: 2.9,
  shopfront: 2.4,
  building: 4.2,
  apartment: 4.2,
  streetlamp: 2.9,
  bench: 0.9,
  table: 0.78,
  desk: 0.85,
  chair: 1.0,
});

const glbPropCache = new Map();

/**
 * Resolve the `.glb` URL for a prop from explicit `prop.glb` or automatic type mapping.
 */
export function resolvePropGlbUrl(prop = {}, rendererType = "", opts = {}) {
  const explicit = typeof prop?.glb === "string" ? prop.glb.trim() : "";
  const assetRoot = typeof opts.assetRoot === "string" ? opts.assetRoot.replace(/\/+$/, "") : "";
  const baseDir = typeof opts.baseDir === "string" ? opts.baseDir.replace(/\/+$/, "") : "";

  if (explicit) {
    if (/^(https?:\/\/|\/|data:)/i.test(explicit)) return explicit;
    const clean = explicit.replace(/^\.\//, "");
    if (clean.startsWith("assets/")) return `${assetRoot}/${clean}`;
    if (baseDir) return `${baseDir}/${clean}`;
    return `${assetRoot}/${clean}`;
  }

  const rType = String(rendererType || prop?.type || "").trim();
  if (rType && (AUTO_GLB_PROP_TYPES.has(rType) || opts.autoMapAll)) {
    return `${assetRoot}/assets/glb/props/${encodeURIComponent(rType)}.glb`;
  }
  return null;
}

/**
 * Normalize a loaded GLB scene to sit cleanly on y=0 with target height, shadows,
 * toon ink outlines, and wheel-mesh discovery.
 */
export function normalizePropGlb(THREE, rawScene, opts = {}) {
  const wrapper = new THREE.Group();
  const rType = opts.rendererType || "prop";
  wrapper.name = `glb-prop-${rType}`;
  const model = typeof rawScene.clone === "function" ? rawScene.clone(true) : rawScene;

  model.traverse?.((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  model.updateMatrixWorld?.(true);

  if (THREE.Box3 && THREE.Vector3) {
    const box = new THREE.Box3().setFromObject(model);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const targetHeight = Number(
        opts.targetHeight ?? PROP_TARGET_HEIGHTS[rType] ?? 1.2
      );
      const srcH = size.y > 1e-4 ? size.y : Math.max(size.x, size.z, 1e-4);
      const scale = (targetHeight / srcH) * (Number(opts.scale) > 0 ? Number(opts.scale) : 1);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    }
  }

  wrapper.add(model);
  if (opts.ink !== false && THREE.EdgesGeometry && THREE.LineSegments && THREE.LineBasicMaterial) {
    applyToonInkOutlines(THREE, wrapper, { opacity: opts.inkOpacity ?? 0.3 });
  }

  const wheels = [];
  wrapper.traverse?.((node) => {
    if (node !== wrapper && /wheel|tire|rim/i.test(node.name || "")) {
      wheels.push(node);
    }
  });
  if (wheels.length > 0) {
    wrapper.userData.wheels = wheels;
  }
  wrapper.userData.isGlbProp = true;
  return wrapper;
}

/**
 * Preload & cache a prop `.glb`. Missing files cache `null` so repeated lookups don't retry 404s.
 */
export async function preloadPropGlb(THREE, GLTFLoader, url, opts = {}) {
  const key = String(url || "").trim();
  if (!key || !THREE || !GLTFLoader) return null;
  if (glbPropCache.has(key)) return glbPropCache.get(key);

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(key);
    const rootScene = gltf?.scene || gltf?.scenes?.[0] || null;
    if (!rootScene) {
      glbPropCache.set(key, null);
      return null;
    }
    const normalized = normalizePropGlb(THREE, rootScene, opts);
    glbPropCache.set(key, normalized);
    return normalized;
  } catch {
    glbPropCache.set(key, null);
    return null;
  }
}

/**
 * Fetch a fresh clone of a cached normalized GLB prop, or `null` if unavailable.
 */
export function getCachedPropGlb(url) {
  const key = String(url || "").trim();
  if (!key) return null;
  const cached = glbPropCache.get(key);
  if (!cached) return null;
  const clone = typeof cached.clone === "function" ? cached.clone(true) : cached;
  const wheels = [];
  clone.traverse?.((node) => {
    if (node !== clone && /wheel|tire|rim/i.test(node.name || "")) {
      wheels.push(node);
    }
  });
  if (wheels.length > 0) {
    clone.userData.wheels = wheels;
  }
  clone.userData.isGlbProp = true;
  return clone;
}

/**
 * Build a prop using its cached `.glb` model if available, otherwise fall back cleanly
 * to the procedural `fallbackBuilder` (`buildPresetProp`).
 */
export function buildPropWithGlbFallback(THREE, rendererType, prop = {}, opts = {}) {
  const url = resolvePropGlbUrl(prop, rendererType, opts);
  const glbObj = url ? getCachedPropGlb(url) : null;
  if (glbObj) {
    return { object: glbObj, source: "glb", url };
  }
  const fallback = typeof opts.fallbackBuilder === "function"
    ? opts.fallbackBuilder(THREE, rendererType, prop)
    : null;
  return { object: fallback, source: "procedural", url };
}

function disposeGroup(grp) {
  if (!grp || typeof grp.traverse !== "function") return;
  grp.traverse((node) => {
    if (node.geometry?.dispose) node.geometry.dispose();
    const mats = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const m of mats) {
      for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"]) {
        if (m?.[k]?.dispose) m[k].dispose();
      }
      m?.dispose?.();
    }
  });
}

export function clearPropGlbCache() {
  for (const grp of glbPropCache.values()) {
    if (grp) disposeGroup(grp);
  }
  glbPropCache.clear();
}
