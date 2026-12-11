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
  const animations = Array.isArray(opts.animations)
    ? [...opts.animations]
    : Array.isArray(rawScene?.animations)
      ? [...rawScene.animations]
      : [];
  if (animations.length > 0) {
    wrapper.userData.animations = animations;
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
    const normalized = normalizePropGlb(THREE, rootScene, {
      ...opts,
      animations: Array.isArray(gltf?.animations) ? gltf.animations : rootScene?.animations,
    });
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
  if (Array.isArray(cached.userData?.animations) && cached.userData.animations.length > 0) {
    clone.userData.animations = [...cached.userData.animations];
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

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}

function smoothstep01(v) {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic 4-beat animation curve evaluator:
 * - Anticipation:  0.00 .. 0.20 (wind-up)
 * - Strike:        0.20 .. 0.45 (power stroke)
 * - Impact/Hold:   0.45 .. 0.65 (contact hold + impactPulse peak)
 * - Follow-Through:0.65 .. 1.00 (settle / recovery)
 *
 * Supports: "chop" | "spin" | "bob" | "press" | "open_lid" | "tilt_pour".
 */
export function evaluateFourBeatMotion(motion = "none", progress = 0, opts = {}) {
  const m = String(motion || "none").toLowerCase();
  const p = clamp01(progress);
  const amp = Number.isFinite(Number(opts?.amplitude)) ? Number(opts.amplitude) : 1;
  const r4 = (v) => +Number(v).toFixed(4);
  const zero = { dx: 0, dy: 0, dz: 0, rx: 0, ry: 0, rz: 0, impactPulse: 0 };
  if (m === "none" || !m) return zero;

  // Signed 4-beat envelope: 0 -> -1 (0..0.20), -1 -> +1 (0.20..0.45), +1 (0.45..0.65), +1 -> 0 (0.65..1.0)
  let signed = 0;
  let strike01 = 0;
  if (p <= 0.2) {
    signed = -smoothstep01(p / 0.2);
    strike01 = 0;
  } else if (p <= 0.45) {
    const u = smoothstep01((p - 0.2) / 0.25);
    signed = -1 + 2 * u;
    strike01 = u;
  } else if (p <= 0.65) {
    signed = 1;
    strike01 = 1;
  } else {
    const u = (p - 0.65) / 0.35;
    const ret = 1 - smoothstep01(u);
    const bounce = Math.sin(u * Math.PI * 1.5) * 0.06 * (1 - u);
    signed = ret + bounce;
    strike01 = ret;
  }

  // Impact pulse peaks cleanly during Impact/Hold (0.45..0.65)
  const impactPulse = p >= 0.44 && p <= 0.66
    ? r4(Math.sin(((p - 0.44) / 0.22) * Math.PI))
    : 0;

  if (m === "chop") {
    const dy = (signed < 0 ? -signed * 0.18 : -signed * 0.06) * amp;
    const dz = (signed > 0 ? signed * 0.05 : signed * 0.03) * amp;
    const rx = signed * 0.58 * amp;
    return { dx: 0, dy: r4(dy), dz: r4(dz), rx: r4(rx), ry: 0, rz: 0, impactPulse };
  }

  if (m === "spin") {
    let ry = 0;
    if (p <= 0.2) {
      ry = -0.35 * smoothstep01(p / 0.2);
    } else if (p <= 0.45) {
      const u = smoothstep01((p - 0.2) / 0.25);
      ry = -0.35 + (Math.PI * 2 + 0.35) * u;
    } else if (p <= 0.65) {
      ry = Math.PI * 2 + 0.08 * impactPulse;
    } else {
      const u = (p - 0.65) / 0.35;
      ry = Math.PI * 2 + Math.sin(u * Math.PI) * 0.06 * (1 - u);
    }
    return { dx: 0, dy: r4(0.04 * impactPulse * amp), dz: 0, rx: 0, ry: r4(ry * amp), rz: 0, impactPulse };
  }

  if (m === "bob") {
    const dy = (signed < 0 ? signed * 0.06 : signed * 0.2) * amp;
    const rz = signed * 0.08 * amp;
    return { dx: 0, dy: r4(dy), dz: 0, rx: 0, ry: 0, rz: r4(rz), impactPulse };
  }

  if (m === "press") {
    const dy = (signed < 0 ? -signed * 0.08 : -signed * 0.14) * amp;
    return { dx: 0, dy: r4(dy), dz: 0, rx: 0, ry: 0, rz: 0, impactPulse };
  }

  if (m === "open_lid") {
    let rx = 0;
    if (p <= 0.2) {
      rx = 0.08 * smoothstep01(p / 0.2);
    } else if (p <= 0.45) {
      const u = smoothstep01((p - 0.2) / 0.25);
      rx = 0.08 - 1.33 * u;
    } else if (p <= 0.65) {
      rx = -1.25 - 0.06 * impactPulse;
    } else {
      const u = smoothstep01((p - 0.65) / 0.35);
      rx = -1.25 + 0.15 * u;
    }
    return { dx: 0, dy: r4(0.03 * strike01 * amp), dz: 0, rx: r4(rx * amp), ry: 0, rz: 0, impactPulse };
  }

  if (m === "tilt_pour") {
    const rz = -signed * 0.78 * amp;
    const dy = (signed > 0 ? signed * 0.08 : -signed * 0.03) * amp;
    return { dx: r4(signed * 0.04 * amp), dy: r4(dy), dz: 0, rx: 0, ry: 0, rz: r4(rz), impactPulse };
  }

  return zero;
}

/**
 * Apply deterministic 4-beat motion offsets onto a Three.js group/object without drift.
 */
export function applyFourBeatMotion(group, motion = "none", progress = 0, t = 0, opts = {}) {
  if (!group) return evaluateFourBeatMotion(motion, progress, opts);
  if (!group.userData) group.userData = {};
  if (!group.userData._fourBeatBase) {
    group.userData._fourBeatBase = {
      px: Number(group.position?.x ?? 0),
      py: Number(group.position?.y ?? 0),
      pz: Number(group.position?.z ?? 0),
      rx: Number(group.rotation?.x ?? 0),
      ry: Number(group.rotation?.y ?? 0),
      rz: Number(group.rotation?.z ?? 0),
    };
  }
  const base = group.userData._fourBeatBase;
  const evalMotion = evaluateFourBeatMotion(motion, progress, opts);
  if (group.position) {
    if (typeof group.position.set === "function") {
      group.position.set(base.px + evalMotion.dx, base.py + evalMotion.dy, base.pz + evalMotion.dz);
    } else {
      group.position.x = base.px + evalMotion.dx;
      group.position.y = base.py + evalMotion.dy;
      group.position.z = base.pz + evalMotion.dz;
    }
  }
  if (group.rotation) {
    if (typeof group.rotation.set === "function") {
      group.rotation.set(base.rx + evalMotion.rx, base.ry + evalMotion.ry, base.rz + evalMotion.rz);
    } else {
      group.rotation.x = base.rx + evalMotion.rx;
      group.rotation.y = base.ry + evalMotion.ry;
      group.rotation.z = base.rz + evalMotion.rz;
    }
  }
  group.userData.fourBeatMotion = evalMotion;
  return evalMotion;
}

/**
 * Deterministically scrub embedded GLB AnimationClips using THREE.AnimationMixer.
 */
export function updateGlbAnimation(group, THREE, t = 0, clipName = null) {
  const clips = group?.userData?.animations;
  if (!Array.isArray(clips) || clips.length === 0 || !THREE?.AnimationMixer) return false;
  const clip = (clipName ? clips.find((c) => c && c.name === clipName) : null) || clips[0];
  if (!clip) return false;

  if (!group.userData._glbMixer) {
    group.userData._glbMixer = new THREE.AnimationMixer(group);
  }
  const mixer = group.userData._glbMixer;
  if (group.userData._glbActiveClip !== clip) {
    if (group.userData._glbActiveAction?.stop) {
      group.userData._glbActiveAction.stop();
    }
    const action = mixer.clipAction(clip);
    action.reset?.();
    action.play?.();
    group.userData._glbActiveClip = clip;
    group.userData._glbActiveAction = action;
  }

  const dur = Number(clip.duration) > 1e-4 ? Number(clip.duration) : 1;
  const rawT = Number.isFinite(Number(t)) ? Number(t) : 0;
  const scrubT = ((rawT % dur) + dur) % dur;
  if (typeof mixer.setTime === "function") {
    mixer.setTime(scrubT);
  } else if (typeof mixer.update === "function") {
    mixer.time = 0;
    mixer.update(scrubT);
  }
  return true;
}
