/**
 * Roblox-style R15 Blocky-Toy 3D Character Builder & Action Animator for 3d-diorama.
 *
 * Aesthetic: Iconic Roblox-inspired blocky limbs, beveled torso, cylindrical toy head
 * with expressive cartoon face, distinct body silhouettes (slim/regular/broad/stout/kid),
 * career outfits, hats/accessories, and right-hand prop sockets for interactions.
 *
 * Height ~ 1.62 units at body.height = 1.0. Origin = bottom-center between feet, facing +Z.
 * Geometry and materials are cached and shared across instances; every instance owns its
 * own joint Groups so poses/actions never leak between characters.
 */

import { getRunMotion, getRunStep, getShockStretch, isRunAction } from "../shared-motion.js";
import { applyProceduralBump } from "./textures3d.js";

const geoCache = new Map();
const matCache = new Map();
const glbHairCache = new Map();
const glbHandPropCache = new Map();

function resolveGlbUrl(url, baseDir = "") {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (/^(https?:|data:|blob:|\/)/i.test(raw)) return raw;
  const cleanBase = String(baseDir || "").replace(/\/+$/, "");
  return cleanBase ? `${cleanBase}/${raw.replace(/^\.?\//, "")}` : raw;
}

/**
 * Normalize a loaded GLB hair mesh to fit the R15 head (diameter ~0.41, crown top ~0.22).
 * Centers X/Z on the skull and anchors the crown just above the scalp dome so short and long hair both fit cleanly.
 */
export function normalizeHairGlb(THREE, rawScene, opts = {}) {
  const wrapper = new THREE.Group();
  wrapper.name = "hair-glb";
  const model = rawScene.clone(true);
  model.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  model.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(model);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const horizSpan = Math.max(size.x, size.z);
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const targetSpan = Number(opts.targetWidth ?? 0.48);
    let scale = targetSpan / (horizSpan > 1e-4 ? horizSpan : maxDim);
    // Keep very tall hair/hats within sensible R15 proportions
    if (size.y * scale > 1.25) {
      scale = 1.25 / Math.max(size.y, 1e-4);
    }
    const userScale = Number(opts.scale ?? 1);
    if (Number.isFinite(userScale) && userScale > 0) scale *= userScale;

    const targetCrownY = Number(opts.crownY ?? 0.255);
    model.scale.setScalar(scale);
    model.position.set(
      -center.x * scale + Number(opts.offset?.[0] ?? 0),
      targetCrownY - box.max.y * scale + Number(opts.offset?.[1] ?? 0),
      -center.z * scale + Number(opts.offset?.[2] ?? 0)
    );
  }
  wrapper.add(model);
  return wrapper;
}

/**
 * Load & cache a hair .glb via GLTFLoader.loadAsync(); returns a normalized template Group or null on failure.
 */
export async function preloadHairGlb(THREE, GLTFLoader, url, opts = {}) {
  const key = String(url || "").trim();
  if (!key || !THREE || !GLTFLoader) return null;
  if (glbHairCache.has(key)) return glbHairCache.get(key);

  const resolvedUrl = resolveGlbUrl(key, opts.baseDir);
  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(resolvedUrl);
    const rootScene = gltf?.scene || gltf?.scenes?.[0] || null;
    if (!rootScene) {
      glbHairCache.set(key, null);
      return null;
    }
    const normalized = normalizeHairGlb(THREE, rootScene, opts);
    glbHairCache.set(key, normalized);
    return normalized;
  } catch {
    glbHairCache.set(key, null);
    return null;
  }
}

export function getCachedHairGlb(url) {
  const key = String(url || "").trim();
  return key ? (glbHairCache.get(key) || null) : null;
}

function disposeCachedGlbGroup(grp) {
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

export function clearHairGlbCache() {
  for (const grp of glbHairCache.values()) disposeCachedGlbGroup(grp);
  for (const grp of glbHandPropCache.values()) disposeCachedGlbGroup(grp);
  glbHairCache.clear();
  glbHandPropCache.clear();
}

/**
 * Normalize an optional weapon/hand-prop .glb so its grip fits the R15 hand socket.
 */
export function normalizeHandPropGlb(THREE, rawScene, opts = {}) {
  const wrapper = new THREE.Group();
  wrapper.name = "hand-prop-glb";
  const model = rawScene.clone(true);
  model.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  model.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(model);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const targetLen = Number(opts.targetLength ?? 0.65);
    const scale = (targetLen / maxDim) * (Number(opts.scale) > 0 ? Number(opts.scale) : 1);
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  }
  wrapper.add(model);
  return wrapper;
}

export async function preloadHandPropGlb(THREE, GLTFLoader, url, opts = {}) {
  const key = String(url || "").trim();
  if (!key || !THREE || !GLTFLoader) return null;
  if (glbHandPropCache.has(key)) return glbHandPropCache.get(key);

  const resolvedUrl = resolveGlbUrl(key, opts.baseDir);
  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(resolvedUrl);
    const rootScene = gltf?.scene || gltf?.scenes?.[0] || null;
    if (!rootScene) {
      glbHandPropCache.set(key, null);
      return null;
    }
    const normalized = normalizeHandPropGlb(THREE, rootScene, opts);
    glbHandPropCache.set(key, normalized);
    return normalized;
  } catch {
    glbHandPropCache.set(key, null);
    return null;
  }
}

export function getCachedHandPropGlb(url) {
  const key = String(url || "").trim();
  return key ? (glbHandPropCache.get(key) || null) : null;
}

function cachedGeo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

function mat(THREE, color, opts = {}) {
  const key = `${color}|${opts.roughness ?? 0.5}|${opts.metalness ?? 0.04}|${opts.side ?? 0}|${opts.emissive ?? ""}|${opts.emissiveIntensity ?? 0.45}|${opts.tex ?? ""}`;
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: opts.roughness ?? 0.5,
      metalness: opts.metalness ?? 0.04,
      side: opts.side ?? THREE.FrontSide,
      ...(opts.emissive
        ? { emissive: new THREE.Color(opts.emissive), emissiveIntensity: opts.emissiveIntensity ?? 0.45 }
        : {}),
    });
    if (opts.tex) {
      applyProceduralBump(THREE, m, opts.tex, { repeatX: 2, repeatY: 2, bumpScale: opts.tex === "skin" ? 0.0008 : 0.003 });
    }
    matCache.set(key, m);
  }
  return matCache.get(key);
}

const boxGeo = (THREE, w, h, d) => cachedGeo(`b:${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
// Round only silhouette pieces. The broad faces retain their planar normals and UVs.
function bevelGeo(THREE, w, h, d) {
  return cachedGeo(`bevel:${w}|${h}|${d}`, () => {
    const geo = new THREE.BoxGeometry(2, 2, 2, 3, 3, 3);
    const pos = geo.attributes.position;
    const normals = geo.attributes.normal;
    const radius = Math.min(0.033, w * 0.18, h * 0.18, d * 0.18);
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      n.set(Math.abs(x) > 0.9 ? x : 0, Math.abs(y) > 0.9 ? y : 0, Math.abs(z) > 0.9 ? z : 0).normalize();
      pos.setXYZ(i, Math.sign(x) * (w / 2 - radius) + radius * n.x,
        Math.sign(y) * (h / 2 - radius) + radius * n.y,
        Math.sign(z) * (d / 2 - radius) + radius * n.z);
      normals.setXYZ(i, n.x, n.y, n.z);
    }
    return geo;
  });
}
const cylGeo = (THREE, rt, rb, h, seg = 20) => cachedGeo(`cy:${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const sphGeo = (THREE, r, ws = 18, hs = 14) => cachedGeo(`sp:${r}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
const torGeo = (THREE, r, tube, rs = 10, ts = 22) => cachedGeo(`to:${r}|${tube}|${rs}|${ts}`, () => new THREE.TorusGeometry(r, tube, rs, ts));

function part(THREE, geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  if (sx !== 1 || sy !== 1 || sz !== 1) m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const DEFAULT_LOOK = Object.freeze({
  body: { height: 1.0, build: "regular", skin: "#f5cd30", headScale: 1.0 },
  face: { eyeColor: "#111827", brows: "soft", blush: true, mouth: "smile" },
  hair: { style: "short", color: "#2a1d17" },
  outfit: {
    top: { style: "tshirt", color: "#3b82f6", accent: "#f8fafc" },
    bottom: { style: "pants", color: "#1e293b" },
    shoes: { color: "#111827" },
  },
  accessories: [],
});

const BUILD_PROFILES = Object.freeze({
  slim: { torsoW: 0.42, torsoD: 0.24, limbW: 0.14, legW: 0.16 },
  regular: { torsoW: 0.48, torsoD: 0.27, limbW: 0.16, legW: 0.18 },
  broad: { torsoW: 0.6, torsoD: 0.32, limbW: 0.19, legW: 0.21 },
  stout: { torsoW: 0.58, torsoD: 0.35, limbW: 0.17, legW: 0.2 },
  kid: { torsoW: 0.4, torsoD: 0.24, limbW: 0.135, legW: 0.15 },
});

const LONG_SLEEVE_TOPS = new Set(["hoodie", "jacket", "lab_coat", "chef_coat", "cardigan", "trench"]);

function shade(hex, amt) {
  const n = parseInt(String(hex || "#888888").replace("#", ""), 16);
  const ch = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * (1 + amt))));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

/* ===========================
 *  ROBLOX HEAD + HAIR + FACE
 * =========================== */
const faceDecalCache = new Map();

function getFaceDecalTexture(THREE, expr = "neutral", talking = false, blink = false) {
  if (typeof document === "undefined") return null;
  const key = `${expr}|${talking ? 1 : 0}|${blink ? 1 : 0}`;
  if (faceDecalCache.has(key)) return faceDecalCache.get(key);

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  g.scale(2, 2);
  const K = "#141414";
  g.fillStyle = K;
  g.strokeStyle = K;
  g.lineCap = "round";
  g.lineJoin = "round";

  const dot = (x, y, rx = 11, ry = 16) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  const whiteEye = (x, y, r, px = 0, py = 0, pr = 6) => {
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(x, y, r, r * 1.12, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 5.5;
    g.strokeStyle = K;
    g.stroke();
    g.fillStyle = K;
    g.beginPath();
    g.arc(x + px, y + py, pr, 0, Math.PI * 2);
    g.fill();
  };

  if (blink && !["shock", "pop", "surprised", "cool", "sleepy", "happy"].includes(expr)) {
    g.lineWidth = 8;
    for (const x of [92, 164]) {
      g.beginPath();
      g.moveTo(x - 16, 108);
      g.lineTo(x + 16, 108);
      g.stroke();
    }
  } else if (expr === "happy") {
    for (const x of [94, 162]) {
      g.lineWidth = 8;
      g.beginPath();
      g.arc(x, 112, 14, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(90, 148);
    g.quadraticCurveTo(128, 200, 166, 148);
    g.closePath();
    g.fill();
  } else if (expr === "shock" || expr === "surprised" || expr === "scared") {
    whiteEye(92, 102, 26, 0, 0, 6);
    whiteEye(164, 102, 26, 0, 0, 6);
    g.lineWidth = 7;
    g.beginPath();
    if (expr === "scared") {
      g.ellipse(128, 174, 16, 12, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      g.moveTo(114, 182);
      g.quadraticCurveTo(128, 172, 142, 182);
      g.stroke();
    }
  } else if (expr === "pop") {
    whiteEye(90, 100, 32, 0, 0, 5);
    whiteEye(166, 100, 32, 0, 0, 5);
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(116, 178);
    g.quadraticCurveTo(122, 172, 128, 178);
    g.quadraticCurveTo(122, 186, 116, 192);
    g.stroke();
  } else if (expr === "smug") {
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(72, 92);
    g.quadraticCurveTo(94, 72, 114, 92);
    g.moveTo(142, 86);
    g.quadraticCurveTo(164, 78, 186, 92);
    g.stroke();
    for (const x of [94, 162]) {
      g.beginPath();
      g.ellipse(x, 106, 12, 7, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(92, 162);
    g.quadraticCurveTo(132, 178, 170, 142);
    g.stroke();
  } else if (expr === "whistle") {
    for (const x of [94, 162]) dot(x, 104, 10, 14);
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(140, 160);
    g.quadraticCurveTo(120, 164, 134, 174);
    g.quadraticCurveTo(120, 184, 140, 188);
    g.stroke();
  } else if (expr === "side") {
    whiteEye(98, 100, 24, 8, -9, 6);
    whiteEye(166, 100, 24, 8, -9, 6);
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(112, 162);
    g.quadraticCurveTo(94, 166, 108, 176);
    g.quadraticCurveTo(94, 186, 112, 190);
    g.stroke();
  } else if (expr === "angry") {
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(70, 76); g.lineTo(112, 92);
    g.moveTo(186, 76); g.lineTo(144, 92);
    g.stroke();
    dot(96, 112, 11, 12);
    dot(160, 112, 11, 12);
    g.beginPath();
    g.ellipse(128, 172, 14, 10, 0, 0, Math.PI * 2);
    g.fill();
  } else if (expr === "sad" || expr === "cry") {
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(72, 88); g.lineTo(110, 78);
    g.moveTo(184, 88); g.lineTo(146, 78);
    g.stroke();
    dot(94, 108, 10, 13);
    dot(162, 108, 10, 13);
    if (expr === "cry") {
      g.fillStyle = "#6fc3ff";
      g.fillRect(84, 118, 14, 68);
      g.fillRect(156, 118, 14, 68);
      g.fillStyle = K;
    }
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(98, 178);
    g.quadraticCurveTo(128, 150, 158, 178);
    g.stroke();
  } else if (expr === "cool") {
    g.beginPath();
    g.roundRect(60, 88, 64, 36, 10);
    g.roundRect(132, 88, 64, 36, 10);
    g.fill();
    g.fillRect(118, 96, 20, 8);
    g.fillStyle = "rgba(255,255,255,0.4)";
    g.fillRect(70, 94, 14, 6);
    g.fillRect(142, 94, 14, 6);
    g.fillStyle = K;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(98, 158);
    g.quadraticCurveTo(132, 174, 162, 152);
    g.stroke();
  } else if (expr === "sleepy" || expr === "tired") {
    for (const x of [94, 162]) {
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(x - 18, 110);
      g.quadraticCurveTo(x, 120, x + 18, 110);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(128, 172, 10, 7, 0, 0, Math.PI * 2);
    g.fill();
  } else if (expr === "curious") {
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(74, 82); g.quadraticCurveTo(94, 70, 112, 84);
    g.moveTo(146, 94); g.lineTo(182, 90);
    g.stroke();
    dot(94, 106, 11, 15);
    dot(162, 106, 11, 15);
    g.beginPath();
    g.ellipse(128, 168, 9, 8, 0, 0, Math.PI * 2);
    g.fill();
  } else if (expr === "serious") {
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(72, 88); g.lineTo(114, 90);
    g.moveTo(142, 90); g.lineTo(184, 88);
    g.stroke();
    dot(94, 106, 11, 13);
    dot(162, 106, 11, 13);
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(102, 164); g.lineTo(154, 164);
    g.stroke();
  } else {
    dot(94, 104);
    dot(162, 104);
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(92, 150);
    g.quadraticCurveTo(128, 184, 164, 150);
    g.stroke();
  }

  if (talking && !["happy", "shock", "pop", "scared", "angry"].includes(expr)) {
    g.fillStyle = K;
    g.beginPath();
    g.ellipse(128, 166, 14, 11, 0, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  faceDecalCache.set(key, tex);
  return tex;
}

function buildHead(THREE, look, skinMat, opts = {}) {
  const head = new THREE.Group();
  head.name = "head";
  const face = look.face || {};
  const hair = look.hair || DEFAULT_LOOK.hair;

  // Classic Roblox rounded cylinder head (r=0.20, h=0.34 with domed top & bottom caps)
  head.add(part(THREE, cylGeo(THREE, 0.205, 0.205, 0.28, 24), skinMat, 0, 0, 0));
  head.add(part(THREE, sphGeo(THREE, 0.205, 24, 14), skinMat, 0, 0.14, 0, 1, 0.38, 1));
  head.add(part(THREE, sphGeo(THREE, 0.205, 24, 14), skinMat, 0, -0.14, 0, 1, 0.34, 1));
  // Subtle Roblox neck stud
  head.add(part(THREE, cylGeo(THREE, 0.08, 0.08, 0.08, 14), skinMat, 0, -0.22, 0));

  const useDecalFace = (opts.faceStyle || face.style) === "decal";
  const eyes = [];
  const brows = [];
  let mouth = null;
  let faceDecalMat = null;

  if (useDecalFace) {
    const faceGeo = cachedGeo("faceDecalCyl", () => {
      const g = new THREE.PlaneGeometry(0.32, 0.27, 10, 4);
      const pos = g.attributes.position;
      const r = 0.208;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const theta = px / r;
        pos.setX(i, Math.sin(theta) * r);
        pos.setZ(i, Math.cos(theta) * r);
      }
      g.computeVertexNormals();
      return g;
    });
    const initTex = getFaceDecalTexture(THREE, opts.expression || "neutral", false, false);
    faceDecalMat = new THREE.MeshStandardMaterial({
      map: initTex,
      transparent: true,
      roughness: 0.35,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    const decalMesh = new THREE.Mesh(faceGeo, faceDecalMat);
    decalMesh.name = "face-decal";
    head.add(decalMesh);
  } else {
    // Expressive Roblox-style cartoon eyes
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(sx * 0.078, 0.02, 0.195);
    eye.rotation.y = sx * 0.22;
    eye.add(part(THREE, sphGeo(THREE, 0.047, 14, 12), mat(THREE, "#ffffff", { roughness: 0.25 }), 0, 0, 0, 0.82, 1.15, 0.35));
    eye.add(part(THREE, sphGeo(THREE, 0.032, 14, 12), mat(THREE, face.eyeColor || "#111827", { roughness: 0.2 }), 0, -0.004, 0.012, 0.85, 1.08, 0.4));
    const iris = eye.children[1];
    iris.name = "iris";
    eye.add(part(THREE, sphGeo(THREE, 0.018, 12, 8), mat(THREE, "#15121c", { roughness: 0.18 }), 0, -0.003, 0.024, 0.85, 1.2, 0.38));
    eye.add(
      part(
        THREE,
        sphGeo(THREE, 0.011, 10, 10),
        mat(THREE, "#ffffff", { roughness: 0.1, emissive: "#ffffff", emissiveIntensity: 0.7 }),
        -0.009,
        0.016,
        0.031
      )
    );
    head.add(eye);
    eyes.push(eye);
  }

  // Brows (stored on rig for expressive emotion morphing)
  const browMat = mat(THREE, shade(hair.color || "#2a1d17", 0.05), { side: THREE.DoubleSide });
  const browGeo = cachedGeo(`brow:${face.brows === "bold"}`, () => {
    const shape = new THREE.Shape();
    const arch = face.brows === "bold" ? 0.021 : 0.015;
    shape.moveTo(-0.046, -0.008);
    shape.quadraticCurveTo(-0.025, arch + 0.006, 0.036, arch * 0.48);
    shape.quadraticCurveTo(0.046, arch * 0.3, 0.043, -0.008);
    shape.quadraticCurveTo(0.004, -0.002, -0.046, -0.008);
    return new THREE.ShapeGeometry(shape, 8);
  });
  for (const sx of [-1, 1]) {
    const brow = part(THREE, browGeo, browMat, sx * 0.08, 0.098, 0.205);
    brow.scale.x = -sx;
    brow.rotation.y = sx * 0.25;
    brow.rotation.z = sx * (face.brows === "bold" ? 0.14 : 0.05);
    head.add(brow);
    brows.push(brow);
  }

  // Animated mouth
  mouth = new THREE.Group();
  mouth.name = "mouth";
  mouth.position.set(0, -0.078, 0.207);
  const lip = mat(THREE, "#612b33", { roughness: 0.46, side: THREE.DoubleSide });
  const smile = cachedGeo("smile", () => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.048, 0.016);
    shape.quadraticCurveTo(0, -0.004, 0.048, 0.016);
    shape.bezierCurveTo(0.04, -0.041, -0.028, -0.05, -0.048, 0.016);
    return new THREE.ShapeGeometry(shape, 10);
  });
  mouth.add(part(THREE, smile, lip));
  mouth.add(part(THREE, sphGeo(THREE, 0.035, 16, 10), lip, 0, 0, 0, 1, 1, 0.23));
    head.add(mouth);
    head.add(part(THREE, sphGeo(THREE, 0.027, 14, 10), skinMat, 0, -0.027, 0.202, 1.05, 0.8, 0.72));
  }

  if (face.blush) {
    const cheekMat = mat(THREE, "#e99084", { roughness: 0.65 });
    for (const side of [-1, 1]) {
      const cheek = part(THREE, sphGeo(THREE, 0.032, 12, 8), cheekMat, side * 0.136, -0.038, 0.156, 1.16, 0.54, 0.18);
      cheek.castShadow = false;
      cheek.rotation.y = side * 0.7;
      head.add(cheek);
    }
  }

  const hairGlbTemplate = hair.glb
    ? (opts.hairGlbAsset || opts.hairGlbMap?.get(hair.glb) || getCachedHairGlb(hair.glb))
    : null;
  if (hairGlbTemplate) {
    const hairMesh = hairGlbTemplate.clone(true);
    if (typeof hair.scale === "number" && Number.isFinite(hair.scale) && hair.scale > 0) {
      hairMesh.scale.multiplyScalar(hair.scale);
    }
    if (Array.isArray(hair.offset) && hair.offset.length === 3) {
      hairMesh.position.x += Number(hair.offset[0]) || 0;
      hairMesh.position.y += Number(hair.offset[1]) || 0;
      hairMesh.position.z += Number(hair.offset[2]) || 0;
    }
    head.add(hairMesh);
  } else {
    buildHair(THREE, head, hair);
  }
  return { head, eyes, brows, mouth, faceDecalMat };
}

function shadeHair(hex, amt) {
  const n = parseInt(String(hex || "#2a1d17").replace("#", ""), 16);
  const ch = (s) => {
    const v = (n >> s) & 255;
    const lifted = amt > 0 ? v * (1 + amt) + 22 * amt : v * (1 + amt);
    return Math.max(0, Math.min(255, Math.round(lifted)));
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

function headRadiusAtY(y) {
  if (y > 0.14) {
    const t = Math.min(1, (y - 0.14) / 0.0779);
    return 0.205 * Math.sqrt(Math.max(0, 1 - t * t));
  }
  if (y < -0.14) {
    const t = Math.min(1, (-0.14 - y) / 0.0697);
    return 0.205 * Math.sqrt(Math.max(0, 1 - t * t));
  }
  return 0.205;
}

/**
 * Tight-fitting sculpted scalp + nape shell that hugs the Roblox head dome & cylinder
 * with zero bald gaps while staying clear of eyebrows on the front hairline.
 */
function hairShellGeo(THREE, opts = {}) {
  const napeY = opts.napeY ?? -0.105;
  const frontY = opts.frontY ?? 0.148;
  const sideY = opts.sideY ?? 0.015;
  const thickness = opts.thickness ?? 0.014;
  const topBoost = opts.topBoost ?? 0.004;
  const key = `hairShell:${napeY}|${frontY}|${sideY}|${thickness}|${topBoost}`;

  return cachedGeo(key, () => {
    const uSegs = 28;
    const vSegs = 12;
    const pos = [];
    const idx = [];

    for (let iv = 0; iv <= vSegs; iv++) {
      const v = iv / vSegs;
      for (let iu = 0; iu <= uSegs; iu++) {
        const theta = (iu / uSegs) * Math.PI * 2 - Math.PI;
        const cosT = Math.cos(theta);
        const frontW = Math.max(0, cosT) ** 2;
        const backW = Math.max(0, -cosT) ** 2;
        const sideW = 1 - frontW - backW;
        const yRim = frontY * frontW + sideY * sideW + napeY * backW;
        const y = 0.218 - Math.pow(v, 1.38) * (0.218 - yRim);
        const rHead = headRadiusAtY(y);
        const rimTaper = Math.sin(Math.min(1, (1 - v) * 2.5) * Math.PI * 0.5);
        const t = (thickness + topBoost * (1 - v) * (1 - v)) * rimTaper * (0.72 + 0.28 * backW) + 0.002;
        const r = iv === 0 ? 0 : rHead + t;
        const yLift = y > 0.14 ? t * ((y - 0.14) / 0.078) : 0;
        pos.push(r * Math.sin(theta), y + yLift, r * Math.cos(theta));
      }
    }

    const stride = uSegs + 1;
    for (let iv = 0; iv < vSegs; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = (iv + 1) * stride + iu + 1;
        const d = (iv + 1) * stride + iu;
        if (iv > 0) idx.push(a, c, b);
        idx.push(a, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Reusable sculpted multi-segment curved & tapered hair clump with a faceted
 * almond/crested-diamond cross-section anchored at root (0, 0, 0).
 */
function sculptedLockGeo(THREE, opts = {}) {
  const w = opts.w ?? 0.048;
  const d = opts.d ?? 0.026;
  const len = opts.len ?? 0.22;
  const dir = opts.dir ?? -1;
  const cx = opts.cx ?? 0;
  const cz = opts.cz ?? 0;
  const wx = opts.wx ?? 0;
  const wz = opts.wz ?? 0;
  const hook = opts.hook ?? 0;
  const ridge = opts.ridge ?? 0.4;
  const pinch = opts.pinch ?? 0.82;
  const rootTaper = opts.rootTaper ?? 0.92;
  const rootDepth = opts.rootDepth ?? 0.34;
  const taperPow = opts.taperPow ?? 1.8;
  const segs = Math.max(4, Math.round(opts.segs ?? 10));
  const sides = 8;

  const key = `sLock:${w}|${d}|${len}|${dir}|${cx}|${cz}|${wx}|${wz}|${hook}|${ridge}|${pinch}|${rootTaper}|${rootDepth}|${taperPow}|${segs}`;
  return cachedGeo(key, () => {
    const spine = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const wave = Math.sin(t * Math.PI * 1.65) * t;
      spine.push(
        new THREE.Vector3(
          cx * t * t + wx * wave,
          dir * len * (t - hook * 0.14 * t * t * t),
          cz * t * t + wz * wave
        )
      );
    }

    const pos = [];
    const idx = [];
    const T = new THREE.Vector3();
    const B = new THREE.Vector3(0, 0, 1);
    const N = new THREE.Vector3();
    const vPos = new THREE.Vector3();

    // Root cap center
    pos.push(spine[0].x, spine[0].y, spine[0].z);

    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      T.subVectors(spine[Math.min(segs, i + 1)], spine[Math.max(0, i - 1)]).normalize();
      if (i === 0) {
        if (Math.abs(B.dot(T)) > 0.92) B.set(0, 1, 0);
        N.crossVectors(B, T).normalize();
        B.crossVectors(T, N).normalize();
      } else {
        B.addScaledVector(T, -B.dot(T));
        if (B.lengthSq() < 1e-6) {
          B.set(0, 0, 1);
          if (Math.abs(B.dot(T)) > 0.9) B.set(1, 0, 0);
          B.addScaledVector(T, -B.dot(T));
        }
        B.normalize();
        N.crossVectors(B, T).normalize();
      }

      const swell = rootTaper + (1.06 - rootTaper) * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5);
      const dSwell = rootDepth + (1.06 - rootDepth) * Math.sin(Math.min(1, t * 2.6) * Math.PI * 0.5);
      const taper = 1 - Math.pow(t, taperPow);
      const env = taper * swell;
      const dEnv = taper * dSwell;
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const ax = Math.sign(ca) * Math.pow(Math.abs(ca), pinch) * w * env;
        const az = (sa >= 0 ? sa * (1 + ridge * sa) : sa * 0.65) * d * dEnv;
        vPos.copy(spine[i]).addScaledVector(N, ax).addScaledVector(B, az);
        pos.push(vPos.x, vPos.y, vPos.z);
      }
    }

    // Tip apex
    pos.push(spine[segs].x, spine[segs].y, spine[segs].z);
    const tipIdx = 1 + segs * sides;
    const ringBase = (i) => 1 + i * sides;

    for (let k = 0; k < sides; k++) {
      const kn = (k + 1) % sides;
      idx.push(0, ringBase(0) + kn, ringBase(0) + k);
    }
    for (let i = 0; i < segs - 1; i++) {
      const r0 = ringBase(i);
      const r1 = ringBase(i + 1);
      for (let k = 0; k < sides; k++) {
        const kn = (k + 1) % sides;
        idx.push(r0 + k, r0 + kn, r1 + kn, r0 + k, r1 + kn, r1 + k);
      }
    }
    const last = ringBase(segs - 1);
    for (let k = 0; k < sides; k++) {
      const kn = (k + 1) % sides;
      idx.push(last + k, last + kn, tipIdx);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Beveled crescent/teardrop hair blade via ExtrudeGeometry wrapped radially for bangs & side sweeps.
 */
function beveledBladeGeo(THREE, opts = {}) {
  const w = opts.w ?? 0.046;
  const len = opts.len ?? 0.105;
  const cx = opts.cx ?? 0.024;
  const depth = opts.depth ?? 0.014;
  const wrapZ = opts.wrapZ ?? -0.022;
  const curveArch = opts.curveArch ?? -0.45;
  const key = `bBlade:${w}|${len}|${cx}|${depth}|${wrapZ}|${curveArch}`;

  return cachedGeo(key, () => {
    const shape = new THREE.Shape();
    shape.moveTo(-w * 0.58, 0);
    shape.quadraticCurveTo(-w * 1.02 + cx * 0.32, -len * 0.42, cx, -len);
    shape.quadraticCurveTo(w * 0.84 + cx * 0.55, -len * 0.4, w * 0.58, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: depth * 0.5,
      bevelSize: w * 0.14,
      bevelSegments: 2,
      curveSegments: 8,
    });
    geo.translate(0, 0, -depth * 0.5);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const yn = Math.min(1, Math.max(0, -y / len));
      pos.setZ(i, z + wrapZ * yn * yn + curveArch * x * x);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Fluted organic curl puff cluster for voluminous curly hair (replaces smooth spheres).
 */
function curlPuffGeo(THREE, r = 0.066, lobes = 4, groove = 0.22) {
  return cachedGeo(`cPuff:${r}|${lobes}|${groove}`, () => {
    const geo = new THREE.SphereGeometry(1, 14, 10);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const theta = Math.atan2(x, z);
      const phi = Math.acos(Math.max(-1, Math.min(1, y)));
      const mod = 1 + groove * Math.sin(lobes * theta + phi * 2.5) * Math.sin(phi);
      pos.setXYZ(i, x * r * mod, y * r * (0.86 + 0.12 * mod), z * r * mod);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

function bunWhorlGeo(THREE, r = 0.112, h = 0.105) {
  return cachedGeo(`bunWhorl:${r}|${h}`, () => {
    const pts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(r * 0.62, h * 0.08),
      new THREE.Vector2(r, h * 0.34),
      new THREE.Vector2(r * 0.85, h * 0.54),
      new THREE.Vector2(r * 0.94, h * 0.74),
      new THREE.Vector2(r * 0.58, h * 0.93),
      new THREE.Vector2(0, h),
    ];
    const geo = new THREE.LatheGeometry(pts, 20);
    geo.computeVertexNormals();
    return geo;
  });
}

function crownHaloGeo(THREE, r = 0.214) {
  return cachedGeo(`crownHalo:${r}`, () => {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const phi = 0.34 + (i / 8) * 0.46;
      const y = 0.14 + 0.088 * Math.cos(phi);
      const rr = (r + 0.004 * Math.sin((i / 8) * Math.PI)) * Math.sin(phi);
      pts.push(new THREE.Vector2(rr, y));
    }
    const geo = new THREE.LatheGeometry(pts, 24);
    geo.computeVertexNormals();
    return geo;
  });
}

function buildHair(THREE, head, hair) {
  const rawStyle = hair.style || "short";
  if (rawStyle === "bald") return;
  const known = new Set(["short", "bob", "long", "ponytail", "bun", "spiky", "wolf_cut", "curtain", "messy_curl", "twin_tails"]);
  const style = known.has(rawStyle) ? rawStyle : "short";

  const baseHex = hair.color || "#2a1d17";
  const hairMat = mat(THREE, baseHex, { roughness: 0.56 });
  const sheen = mat(THREE, shadeHair(baseHex, 0.26), { roughness: 0.38 });
  const deepMat = mat(THREE, shadeHair(baseHex, -0.2), { roughness: 0.72 });

  const addMesh = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, order = "XYZ") => {
    const mesh = part(THREE, geo, m, x, y, z);
    mesh.rotation.order = order;
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    head.add(mesh);
    return mesh;
  };

  // Place a sculpted lock or blade radially around the head using YXZ order:
  // ry spins around Y to face outward, rx tilts radially, rz sweeps tangentially.
  const addRadial = (geo, m, angleDeg, y, rOff = 0, outTilt = 0, sweep = 0) => {
    const rad = (angleDeg * Math.PI) / 180;
    const r = headRadiusAtY(y) + rOff;
    return addMesh(geo, m, r * Math.sin(rad), y, r * Math.cos(rad), outTilt, rad, sweep, "YXZ");
  };

  const addLock = (m, lockOpts, angleDeg, y, rOff = 0, outTilt = 0, sweep = 0) =>
    addRadial(sculptedLockGeo(THREE, lockOpts), m, angleDeg, y, rOff, outTilt, sweep);

  const addBlade = (m, bladeOpts, angleDeg, y, rOff = 0, outTilt = 0, sweep = 0) =>
    addRadial(beveledBladeGeo(THREE, bladeOpts), m, angleDeg, y, rOff, outTilt, sweep);

  // Sleek pulled-back crown sheen halo + delicate temple wisps hugging the head contour
  const addCrownHalo = () => head.add(part(THREE, crownHaloGeo(THREE, 0.215), sheen));

  const addSleekCrown = () => {
    addCrownHalo();
    for (const sx of [-1, 1]) {
      addBlade(sx < 0 ? sheen : hairMat, { w: 0.052, len: 0.088, cx: sx * 0.038, depth: 0.012, wrapZ: -0.022 }, sx * 22, 0.185, -0.002, -0.14, sx * 0.22);
      // Delicate temple wisps framing cheeks without jutting outward
      addLock(sheen, { w: 0.022, d: 0.012, len: 0.14, dir: -1, cx: -sx * 0.016, cz: -0.006, wx: sx * 0.008, ridge: 0.34 }, sx * 68, 0.102, 0.002, -0.04, -sx * 0.06);
    }
  };

  // Fitted scalp cap tailored per style silhouette (prevents any skin gap at crown, temples, or nape)
  const capOpts = style === "messy_curl"
    ? { napeY: -0.115, frontY: 0.15, sideY: 0.012, thickness: 0.018, topBoost: 0.005 }
    : style === "short"
      ? { napeY: -0.105, frontY: 0.148, sideY: 0.02, thickness: 0.013, topBoost: 0.004 }
      : style === "spiky"
        ? { napeY: -0.112, frontY: 0.148, sideY: 0.018, thickness: 0.014, topBoost: 0.004 }
        : { napeY: -0.12, frontY: 0.152, sideY: 0.012, thickness: 0.011, topBoost: 0.004 };
  head.add(part(THREE, hairShellGeo(THREE, capOpts), style === "messy_curl" ? deepMat : hairMat));

  if (style === "short") {
    // Asymmetric side-swept sculpted bangs + crown ridge tufts + tapered sideburns + natural staggered nape
    const bangs = [
      [-46, 0.178, -0.001, 0.048, 0.098, 0.026, -0.16, 0.2, hairMat],
      [-24, 0.186, 0.002, 0.052, 0.106, 0.032, -0.18, 0.16, sheen],
      [-2, 0.19, 0.004, 0.054, 0.108, 0.034, -0.2, 0.14, sheen],
      [20, 0.186, 0.002, 0.052, 0.102, 0.03, -0.18, 0.12, hairMat],
      [44, 0.176, -0.001, 0.048, 0.094, -0.022, -0.16, -0.16, deepMat],
    ];
    for (const [ang, y, rOff, w, len, cx, tilt, sweep, m] of bangs) {
      addBlade(m, { w, len, cx, depth: 0.014, wrapZ: -0.024 }, ang, y, rOff, tilt, sweep);
    }
    addCrownHalo();
    addLock(sheen, { w: 0.022, d: 0.014, len: 0.075, dir: 1, cx: 0.022, cz: -0.02, ridge: 0.44, rootDepth: 0.7 }, -15, 0.222, 0.002, -0.25, -0.22);
    for (const sx of [-1, 1]) {
      addLock(hairMat, { w: 0.036, d: 0.016, len: 0.14, dir: -1, cx: -sx * 0.018, cz: -0.012, ridge: 0.34 }, sx * 76, 0.095, 0.002, -0.04, -sx * 0.08);
      addLock(deepMat, { w: 0.032, d: 0.014, len: 0.12, dir: -1, cx: -sx * 0.01, cz: -0.01, ridge: 0.28 }, sx * 96, 0.075, 0.002, -0.02, 0);
    }
    const shortNape = [
      [-130, 0.035, 0.135, 0.064, 0.014, hairMat, -0.08],
      [-155, 0.015, 0.125, 0.068, 0.008, deepMat, -0.04],
      [180, 0.01, 0.132, 0.07, 0, hairMat, 0.04],
      [155, 0.015, 0.125, 0.068, -0.008, deepMat, 0.06],
      [130, 0.035, 0.135, 0.064, -0.014, hairMat, 0.08],
    ];
    for (const [ang, y, len, w, cx, m, sweep] of shortNape) {
      addLock(m, { w, d: 0.016, len, dir: -1, cx, cz: -0.016, ridge: 0.26, rootDepth: 0.25 }, ang, y, 0.001, -0.02, sweep);
    }
  } else if (style === "bob") {
    // Full soft-layered bangs + glossy halo + seamless inward-curving chin-length bob
    for (let i = -2; i <= 2; i++) {
      const ang = i * 22;
      const m = i === 0 || i === -1 ? sheen : hairMat;
      addBlade(m, { w: 0.052, len: 0.104 - Math.abs(i) * 0.006, cx: i * 0.01, depth: 0.015, wrapZ: -0.026 }, ang, 0.184 - Math.abs(i) * 0.004, 0.003, -0.17, i * 0.05);
    }
    addCrownHalo();
    for (const ang of [-102, -134, -162, 180, 162, 134, 102]) {
      addLock(deepMat, { w: 0.08, d: 0.022, len: 0.275, dir: -1, cz: -0.052, hook: 0.35, ridge: 0.22, rootTaper: 0.96, rootDepth: 0.3, taperPow: 2.0 }, ang, 0.125, -0.003, -0.12, 0);
    }
    const bobRing = [
      [-65, 0.152, 0.335, -0.03, -0.048, sheen, 0.14],
      [-92, 0.154, 0.34, -0.01, -0.054, hairMat, 0.06],
      [-120, 0.156, 0.34, 0, -0.058, sheen, 0],
      [-150, 0.156, 0.335, 0, -0.058, hairMat, 0],
      [180, 0.156, 0.335, 0, -0.058, sheen, 0],
      [150, 0.156, 0.335, 0, -0.058, hairMat, 0],
      [120, 0.156, 0.34, 0, -0.058, deepMat, 0],
      [92, 0.154, 0.34, 0.01, -0.054, hairMat, -0.06],
      [65, 0.152, 0.335, 0.03, -0.048, sheen, -0.14],
    ];
    for (const [ang, y, len, cx, cz, m, sweep] of bobRing) {
      addLock(m, { w: 0.072, d: 0.025, len, dir: -1, cx, cz, hook: 0.42, ridge: 0.34, rootTaper: 0.96, rootDepth: 0.38, taperPow: 1.9 }, ang, y, 0.004, -0.18, sweep);
    }
  } else if (style === "long") {
    // Center-parted sweeping bangs + glossy crown + long face-framing hime locks + cohesive flowing S-wave back curtain
    addCrownHalo();
    for (const sx of [-1, 1]) {
      addBlade(sheen, { w: 0.052, len: 0.115, cx: sx * 0.044, depth: 0.014, wrapZ: -0.024 }, sx * 16, 0.186, 0.002, -0.17, sx * 0.2);
      addBlade(hairMat, { w: 0.048, len: 0.135, cx: sx * 0.034, depth: 0.014, wrapZ: -0.02 }, sx * 42, 0.172, 0.002, -0.14, sx * 0.14);
      addLock(sheen, { w: 0.038, d: 0.022, len: 0.46, dir: -1, cx: -sx * 0.016, cz: -0.012, wz: 0.016, ridge: 0.4, rootTaper: 0.92 }, sx * 66, 0.14, 0.004, -0.1, -sx * 0.04);
      addLock(hairMat, { w: 0.054, d: 0.025, len: 0.57, dir: -1, cx: sx * 0.012, cz: 0.026, wz: 0.02, ridge: 0.34, rootTaper: 0.95 }, sx * 92, 0.14, 0.004, -0.12, 0);
    }
    for (const ang of [-114, -138, -160, 180, 160, 138, 114]) {
      addLock(deepMat, { w: 0.088, d: 0.024, len: 0.62, dir: -1, cz: 0.062, wz: 0.016, ridge: 0.22, rootTaper: 0.98, rootDepth: 0.28, taperPow: 2.1 }, ang, 0.122, -0.003, -0.1, 0);
    }
    const longBack = [
      [-114, hairMat, 0.65, -0.02, 0.009],
      [-136, sheen, 0.68, -0.012, 0.012],
      [-158, hairMat, 0.7, -0.005, 0.009],
      [180, sheen, 0.71, 0, 0.012],
      [158, hairMat, 0.7, 0.005, 0.009],
      [136, deepMat, 0.68, 0.012, 0.011],
      [114, hairMat, 0.65, 0.02, 0.009],
    ];
    for (const [ang, m, len, cx, rOff] of longBack) {
      addLock(m, { w: 0.078, d: 0.028, len, dir: -1, cx, cz: 0.078, wz: 0.026, ridge: 0.36, rootTaper: 0.88, rootDepth: 0.56, taperPow: 1.95 }, ang, 0.155, rOff, -0.2, 0);
    }
  } else if (style === "ponytail") {
    // Sleek pulled-back crown + temple wisps + scrunchy tie + arching sculpted multi-lock ponytail
    addSleekCrown();
    const tie = part(
      THREE,
      cachedGeo("ponytailTie", () => new THREE.TorusGeometry(0.054, 0.019, 10, 18)),
      mat(THREE, hair.tieColor || "#ef4444", { roughness: 0.42 }),
      0, 0.196, -0.192
    );
    tie.rotation.x = 0.85;
    head.add(tie);

    // Arching sculpted ponytail cascading gracefully downward behind the head
    const tailStrands = [
      [sheen, { w: 0.056, d: 0.034, len: 0.48, dir: -1, cz: 0.145, wz: 0.026, hook: 0.26, ridge: 0.46, rootTaper: 0.64, rootDepth: 0.62, taperPow: 1.55 }, 0, 0.202, -0.2, -0.72, Math.PI, 0],
      [hairMat, { w: 0.062, d: 0.034, len: 0.5, dir: -1, cz: 0.12, wz: 0.024, hook: 0.22, ridge: 0.38, rootTaper: 0.66, rootDepth: 0.64, taperPow: 1.6 }, 0, 0.194, -0.198, -0.5, Math.PI, 0],
      [deepMat, { w: 0.054, d: 0.03, len: 0.46, dir: -1, cz: 0.095, wz: 0.02, ridge: 0.3, rootTaper: 0.64, rootDepth: 0.62, taperPow: 1.55 }, 0, 0.186, -0.195, -0.34, Math.PI, 0],
      [sheen, { w: 0.044, d: 0.028, len: 0.45, dir: -1, cx: 0.072, cz: 0.125, wx: 0.018, hook: 0.2, ridge: 0.44, rootTaper: 0.62, rootDepth: 0.6, taperPow: 1.55 }, -0.018, 0.198, -0.198, -0.58, Math.PI - 0.22, 0.2],
      [hairMat, { w: 0.044, d: 0.028, len: 0.45, dir: -1, cx: -0.072, cz: 0.125, wx: -0.018, hook: 0.2, ridge: 0.44, rootTaper: 0.62, rootDepth: 0.6, taperPow: 1.55 }, 0.018, 0.198, -0.198, -0.58, Math.PI + 0.22, -0.2],
      [deepMat, { w: 0.036, d: 0.024, len: 0.34, dir: -1, cx: 0.052, cz: 0.1, ridge: 0.38, rootTaper: 0.6, rootDepth: 0.58, taperPow: 1.5 }, -0.015, 0.19, -0.195, -0.42, Math.PI - 0.32, 0.24],
      [hairMat, { w: 0.036, d: 0.024, len: 0.34, dir: -1, cx: -0.052, cz: 0.1, ridge: 0.38, rootTaper: 0.6, rootDepth: 0.58, taperPow: 1.5 }, 0.015, 0.19, -0.195, -0.42, Math.PI + 0.32, -0.24],
    ];
    for (const [m, opts, x, y, z, rx, ry, rz] of tailStrands) {
      addMesh(sculptedLockGeo(THREE, opts), m, x, y, z, rx, ry, rz, "YXZ");
    }
  } else if (style === "bun") {
    // Sleek pulled-back crown + temple wisps + sculpted Lathe whorl bun + coiled wrap strands + hairpin
    addSleekCrown();
    const bunGroup = new THREE.Group();
    bunGroup.position.set(0, 0.218, -0.078);
    bunGroup.rotation.x = -0.2;
    bunGroup.add(part(THREE, bunWhorlGeo(THREE, 0.114, 0.106), hairMat, 0, 0, 0));
    bunGroup.add(part(THREE, bunWhorlGeo(THREE, 0.096, 0.036), deepMat, 0, -0.005, 0));
    // Sculpted coiled wrap locks hugging the bun perimeter
    for (const [m, ang, rz] of [[sheen, 0, 0.95], [hairMat, Math.PI, -0.95]]) {
      const wrap = part(THREE, sculptedLockGeo(THREE, { w: 0.032, d: 0.02, len: 0.22, dir: -1, cx: 0.055, cz: 0.055, ridge: 0.4 }), m, 0.092 * Math.sin(ang), 0.042, 0.092 * Math.cos(ang));
      wrap.rotation.order = "YXZ";
      wrap.rotation.set(0.35, ang, rz);
      bunGroup.add(wrap);
    }
    const pin = part(
      THREE,
      cachedGeo("bunPin", () => new THREE.CylinderGeometry(0.008, 0.012, 0.32, 10)),
      mat(THREE, "#f59e0b", { roughness: 0.35, metalness: 0.4 }),
      0.01, 0.068, 0
    );
    pin.rotation.z = 1.15;
    bunGroup.add(pin);
    head.add(bunGroup);
  } else if (style === "spiky") {
    // Layered spiky forehead fringe + curved sculpted multi-tier spikes (organic blade curves, no cones)
    for (let i = -2; i <= 2; i++) {
      const m = i === 0 ? sheen : i % 2 === 0 ? hairMat : deepMat;
      addLock(m, { w: 0.05, d: 0.024, len: 0.106 - Math.abs(i) * 0.006, dir: -1, cx: i * 0.012, cz: 0.022, ridge: 0.56, pinch: 0.72, rootTaper: 0.94, taperPow: 1.55 }, i * 22, 0.186 - Math.abs(i) * 0.003, 0.004, -0.22, i * 0.12);
    }
    const spikes = [
      [sheen, { w: 0.062, d: 0.036, len: 0.195, dir: 1, cx: 0.025, cz: -0.048, ridge: 0.58, pinch: 0.72, rootTaper: 0.85, taperPow: 1.4 }, 0, 0.205, -0.16, 0.18, 0.1, -0.08],
      [hairMat, { w: 0.054, d: 0.032, len: 0.175, dir: 1, cx: -0.028, cz: -0.04, ridge: 0.54, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, -45, 0.192, -0.07, 0.32, 0.28, 0.24],
      [hairMat, { w: 0.054, d: 0.032, len: 0.175, dir: 1, cx: 0.028, cz: -0.04, ridge: 0.54, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, 45, 0.192, -0.07, 0.32, -0.28, -0.24],
      [deepMat, { w: 0.056, d: 0.032, len: 0.17, dir: 1, cz: -0.042, ridge: 0.5, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, -140, 0.185, -0.04, 0.55, 0.15, 0],
      [deepMat, { w: 0.056, d: 0.032, len: 0.17, dir: 1, cz: -0.042, ridge: 0.5, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, 140, 0.185, -0.04, 0.55, -0.15, 0],
      [sheen, { w: 0.05, d: 0.028, len: 0.16, dir: 1, cz: -0.036, ridge: 0.55, pinch: 0.72, rootTaper: 0.85, taperPow: 1.4 }, 180, 0.17, -0.03, 0.72, 0, 0],
      [hairMat, { w: 0.044, d: 0.026, len: 0.145, dir: 1, cz: -0.032, ridge: 0.52, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, -84, 0.145, -0.01, 0.88, 0, 0.12],
      [hairMat, { w: 0.044, d: 0.026, len: 0.145, dir: 1, cz: -0.032, ridge: 0.52, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, 84, 0.145, -0.01, 0.88, 0, -0.12],
      [deepMat, { w: 0.038, d: 0.022, len: 0.125, dir: 1, cz: -0.026, ridge: 0.48, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, -108, 0.085, -0.005, 1.05, 0, 0.1],
      [deepMat, { w: 0.038, d: 0.022, len: 0.125, dir: 1, cz: -0.026, ridge: 0.48, pinch: 0.74, rootTaper: 0.85, taperPow: 1.4 }, 108, 0.085, -0.005, 1.05, 0, -0.1],
    ];
    for (const [m, opts, ang, y, rOff, tilt, sweep] of spikes) {
      addLock(m, opts, ang, y, rOff, tilt, sweep);
    }
    for (const sx of [-1, 1]) {
      addLock(hairMat, { w: 0.034, d: 0.018, len: 0.145, dir: -1, cx: -sx * 0.012, cz: 0.016, ridge: 0.48 }, sx * 74, 0.092, 0.003, -0.08, -sx * 0.06);
    }
    for (const [ang, m] of [[-148, deepMat], [180, hairMat], [148, deepMat]]) {
      addLock(m, { w: 0.056, d: 0.022, len: 0.11, dir: -1, cz: 0.032, ridge: 0.48, rootTaper: 0.9 }, ang, -0.025, 0.004, -0.12, 0);
    }
  } else if (style === "wolf_cut") {
    // Tousled crown + choppy swept bangs + cheek-framing side locks + cohesive feathered & flared back-nape clumps
    addCrownHalo();
    const wolfBangs = [
      [-42, 0.182, 0.002, 0.048, 0.106, -0.026, -0.18, -0.12, hairMat],
      [-18, 0.188, 0.004, 0.048, 0.1, 0.016, -0.2, 0.1, sheen],
      [4, 0.19, 0.005, 0.048, 0.094, 0.022, -0.2, 0.12, hairMat],
      [24, 0.186, 0.003, 0.048, 0.102, 0.028, -0.18, 0.16, sheen],
      [46, 0.18, 0.001, 0.048, 0.11, 0.028, -0.18, 0.16, deepMat],
    ];
    for (const [ang, y, rOff, w, len, cx, tilt, sweep, m] of wolfBangs) {
      addBlade(m, { w, len, cx, depth: 0.014, wrapZ: -0.024 }, ang, y, rOff, tilt, sweep);
    }
    for (const sx of [-1, 1]) {
      addLock(sheen, { w: 0.046, d: 0.024, len: 0.24, dir: -1, cx: -sx * 0.042, cz: 0.024, wx: sx * 0.018, ridge: 0.44 }, sx * 66, 0.142, 0.012, -0.14, -sx * 0.14);
      addLock(hairMat, { w: 0.052, d: 0.026, len: 0.36, dir: -1, cx: -sx * 0.032, cz: 0.048, wx: sx * 0.028, ridge: 0.42 }, sx * 84, 0.138, 0.014, -0.15, -sx * 0.12);
    }
    for (const [ang, m] of [[-114, hairMat], [-146, sheen], [180, hairMat], [146, sheen], [114, hairMat]]) {
      addLock(m, { w: 0.082, d: 0.024, len: 0.285, dir: -1, cz: 0.042, wz: 0.014, ridge: 0.36, rootTaper: 0.96, rootDepth: 0.38, taperPow: 1.9 }, ang, 0.158, 0.004, -0.19, 0);
    }
    const napeFlares = [
      [-104, -0.03, hairMat],
      [-128, -0.02, deepMat],
      [-154, -0.012, sheen],
      [180, 0, deepMat],
      [154, 0.012, sheen],
      [128, 0.02, deepMat],
      [104, 0.03, hairMat],
    ];
    for (const [ang, cx, m] of napeFlares) {
      addLock(m, { w: 0.064, d: 0.026, len: 0.36, dir: -1, cx, cz: 0.095, wz: 0.022, ridge: 0.46, rootTaper: 0.96, taperPow: 1.85 }, ang, 0.03, 0.002, -0.16, 0);
    }
  } else if (style === "curtain") {
    // Distinct center-parted crown + smooth S-curved curtain bangs framing temples & forehead
    addCrownHalo();
    for (const sx of [-1, 1]) {
      addBlade(hairMat, { w: 0.054, len: 0.195, cx: sx * 0.092, depth: 0.016, wrapZ: -0.026, curveArch: -0.4 }, sx * 16, 0.188, 0.005, -0.18, sx * 0.18);
      addLock(sheen, { w: 0.034, d: 0.02, len: 0.22, dir: -1, cx: sx * 0.078, cz: -0.012, wx: -sx * 0.016, ridge: 0.42 }, sx * 22, 0.184, 0.007, -0.15, sx * 0.2);
      addLock(hairMat, { w: 0.054, d: 0.022, len: 0.255, dir: -1, cx: -sx * 0.014, cz: -0.028, ridge: 0.34, rootTaper: 0.95 }, sx * 54, 0.155, 0.004, -0.1, sx * 0.06);
    }
    for (const [ang, m] of [[-78, sheen], [-108, hairMat], [-142, deepMat], [180, hairMat], [142, deepMat], [108, hairMat], [78, sheen]]) {
      addLock(m, { w: 0.076, d: 0.024, len: 0.295, dir: -1, cz: -0.032, hook: 0.22, ridge: 0.28, rootTaper: 0.96, taperPow: 1.9 }, ang, 0.145, 0.002, -0.1, 0);
    }
  } else if (style === "messy_curl") {
    // Voluminous sculpted curl puffs + coiled C/S-curl locks layered across crown, bangs, temples & nape
    const puffs = [
      [0, 0.222, 0.005, 0.078, hairMat, 4],
      [-0.092, 0.21, 0.025, 0.074, sheen, 4],
      [0.092, 0.21, 0.025, 0.074, hairMat, 4],
      [-0.068, 0.205, -0.095, 0.076, deepMat, 5],
      [0.068, 0.205, -0.095, 0.076, sheen, 4],
      [0, 0.178, -0.158, 0.078, hairMat, 5],
      [-0.18, 0.138, 0.045, 0.07, sheen, 4],
      [0.18, 0.138, 0.045, 0.07, hairMat, 4],
      [-0.198, 0.058, -0.03, 0.072, hairMat, 4],
      [0.198, 0.058, -0.03, 0.072, sheen, 4],
      [-0.185, -0.02, -0.075, 0.068, deepMat, 4],
      [0.185, -0.02, -0.075, 0.068, hairMat, 4],
      [-0.12, 0.105, -0.168, 0.076, hairMat, 5],
      [0.12, 0.105, -0.168, 0.076, deepMat, 5],
      [-0.115, 0.01, -0.176, 0.072, sheen, 4],
      [0.115, 0.01, -0.176, 0.072, hairMat, 4],
      [0, 0.07, -0.192, 0.08, sheen, 5],
      [0, -0.032, -0.185, 0.074, deepMat, 4],
    ];
    for (const [x, y, z, r, m, lobes] of puffs) {
      head.add(part(THREE, curlPuffGeo(THREE, r, lobes, 0.22), m, x, y, z));
    }
    for (const [ang, wx, len, m] of [[-40, -0.028, 0.115, hairMat], [-14, 0.03, 0.108, sheen], [14, -0.028, 0.104, hairMat], [40, 0.028, 0.115, sheen]]) {
      addLock(m, { w: 0.044, d: 0.026, len, dir: -1, cx: wx * 0.6, cz: 0.024, wx, wz: 0.02, hook: 0.48, ridge: 0.36, rootTaper: 0.88, taperPow: 1.55 }, ang, 0.186, 0.015, -0.22, 0);
    }
    for (const sx of [-1, 1]) {
      addLock(sheen, { w: 0.044, d: 0.024, len: 0.16, dir: 1, cx: sx * 0.022, cz: -0.055, wx: sx * 0.018, ridge: 0.38, rootTaper: 0.85 }, sx * 34, 0.205, 0.012, -0.78, sx * 0.14);
      addLock(sheen, { w: 0.044, d: 0.026, len: 0.25, dir: -1, cx: -sx * 0.014, cz: 0.018, wx: sx * 0.032, wz: 0.024, hook: 0.45, ridge: 0.34 }, sx * 68, 0.125, 0.016, -0.16, 0);
      addLock(hairMat, { w: 0.048, d: 0.028, len: 0.27, dir: -1, cz: 0.022, wx: -sx * 0.028, wz: 0.026, hook: 0.42, ridge: 0.34 }, sx * 96, 0.105, 0.016, -0.14, 0);
    }
    for (const [ang, m] of [[-128, deepMat], [-154, hairMat], [180, sheen], [154, hairMat], [128, deepMat]]) {
      addLock(m, { w: 0.062, d: 0.028, len: 0.2, dir: -1, cz: 0.026, wz: 0.026, hook: 0.45, ridge: 0.32 }, ang, 0.02, 0.014, -0.14, 0);
    }
  } else if (style === "twin_tails") {
    // Sleek center-parted crown + soft bangs + symmetrical hair ties + lush curving flared twin-tail locks
    addCrownHalo();
    for (const sx of [-1, 1]) {
      addBlade(sx < 0 ? sheen : hairMat, { w: 0.05, len: 0.102, cx: sx * 0.024, depth: 0.014, wrapZ: -0.024 }, sx * 22, 0.186, 0.002, -0.17, sx * 0.12);
      addLock(sheen, { w: 0.028, d: 0.018, len: 0.24, dir: -1, cx: -sx * 0.016, cz: -0.008, ridge: 0.36 }, sx * 62, 0.122, 0.004, -0.08, -sx * 0.06);

      const tie = part(
        THREE,
        cachedGeo("twinTailTie", () => new THREE.TorusGeometry(0.042, 0.016, 10, 18)),
        mat(THREE, hair.tieColor || "#ef4444", { roughness: 0.42 }),
        sx * 0.19, 0.156, -0.072
      );
      tie.rotation.order = "YXZ";
      tie.rotation.set(0.18, sx * 1.25, -sx * 0.38);
      head.add(tie);

      const tailX = sx * 0.196;
      const tailY = 0.158;
      const tailZ = -0.078;
      const baseAngle = sx * 114;
      const tailSpecs = [
        [sheen, { w: 0.056, d: 0.032, len: 0.56, dir: -1, cx: sx * 0.018, cz: 0.12, wx: sx * 0.022, wz: 0.024, ridge: 0.46, rootTaper: 0.62, rootDepth: 0.62, taperPow: 1.65 }, -0.62, -sx * 0.08],
        [hairMat, { w: 0.064, d: 0.032, len: 0.54, dir: -1, cx: 0, cz: 0.098, wx: sx * 0.018, wz: 0.02, ridge: 0.38, rootTaper: 0.65, rootDepth: 0.64, taperPow: 1.65 }, -0.5, 0],
        [deepMat, { w: 0.058, d: 0.028, len: 0.5, dir: -1, cz: 0.076, wz: 0.016, ridge: 0.3, rootTaper: 0.62, rootDepth: 0.6, taperPow: 1.6 }, -0.4, sx * 0.06],
        [sheen, { w: 0.042, d: 0.024, len: 0.32, dir: -1, cx: sx * 0.04, cz: 0.105, ridge: 0.42, rootTaper: 0.58, rootDepth: 0.58, taperPow: 1.55 }, -0.74, -sx * 0.16],
      ];
      for (const [m, opts, tilt, sweep] of tailSpecs) {
        addMesh(sculptedLockGeo(THREE, opts), m, tailX, tailY, tailZ, tilt, (baseAngle * Math.PI) / 180, sweep, "YXZ");
      }
    }
    addBlade(sheen, { w: 0.048, len: 0.1, cx: 0.008, depth: 0.014, wrapZ: -0.024 }, 0, 0.188, 0.003, -0.18, 0);
  }
}

/* ===========================
 *  ROBLOX TORSO + CAREER TOPS
 * =========================== */
function buildTorso(THREE, look, prof) {
  const torso = new THREE.Group();
  torso.name = "torso";
  const top = look.outfit?.top || DEFAULT_LOOK.outfit.top;
  const topMat = mat(THREE, top.color || "#3b82f6", { roughness: 0.62, tex: "fabric" });
  const accentMat = mat(THREE, top.accent || "#f8fafc", { roughness: 0.58, tex: "fabric" });

  const w = prof.torsoW;
  const d = prof.torsoD;
  const h = 0.48;
  const shell = cachedGeo(`shirt:${w}|${d}`, () => {
    const geo = bevelGeo(THREE, w, h, d).clone();
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const height = pos.getY(i) / h + 0.5;
      pos.setX(i, pos.getX(i) * (0.88 + 0.12 * height));
    }
    return geo;
  });
  torso.add(part(THREE, shell, topMat, 0, h / 2, 0));

  const style = top.style || "tshirt";
  const frontZ = d / 2 + 0.008;

  const seam = mat(THREE, shade(top.color || "#3b82f6", -0.16), { roughness: 0.7, tex: "fabric" });
  if (["tshirt", "hoodie", "jacket", "cardigan"].includes(style)) {
    torso.add(part(THREE, bevelGeo(THREE, w * 0.9, 0.032, d * 1.015), seam, 0, 0.028, 0));
  }
  if (style === "tshirt" || style === "jacket") {
    torso.add(part(THREE, bevelGeo(THREE, w * 0.22, 0.084, 0.018), seam, -w * 0.27, 0.31, frontZ));
    torso.add(part(THREE, boxGeo(THREE, w * 0.22, 0.009, 0.02), accentMat, -w * 0.27, 0.345, frontZ));
  }
  if (style === "hoodie") {
    torso.add(part(THREE, bevelGeo(THREE, w * 0.56, 0.12, 0.03), accentMat, 0, 0.11, frontZ));
    torso.add(part(THREE, boxGeo(THREE, w * 0.65, 0.1, 0.16), topMat, 0, h - 0.03, -d / 2 - 0.05));
    for (const sx of [-1, 1]) {
      torso.add(part(THREE, boxGeo(THREE, 0.02, 0.14, 0.02), accentMat, sx * 0.06, 0.36, frontZ));
    }
  } else if (style === "jacket" || style === "trench") {
    torso.add(part(THREE, boxGeo(THREE, w * 0.34, h * 0.9, 0.02), accentMat, 0, h / 2, frontZ));
    for (const sx of [-1, 1]) {
      torso.add(part(THREE, boxGeo(THREE, w * 0.18, 0.22, 0.028), topMat, sx * w * 0.22, 0.33, frontZ + 0.006));
    }
    if (style === "trench") {
      torso.add(part(THREE, boxGeo(THREE, w + 0.03, 0.06, d + 0.03), mat(THREE, "#451a03"), 0, 0.1, 0));
      torso.add(part(THREE, boxGeo(THREE, 0.07, 0.07, 0.03), mat(THREE, "#fbbf24", { metalness: 0.7 }), 0, 0.1, frontZ + 0.015));
    }
  } else if (style === "lab_coat") {
    // White doctor lab coat open over colored scrubs
    torso.add(part(THREE, boxGeo(THREE, w * 0.38, h * 0.94, 0.022), accentMat, 0, h / 2, frontZ));
    // Coat pocket + pen
    torso.add(part(THREE, boxGeo(THREE, 0.1, 0.09, 0.025), mat(THREE, "#e2e8f0"), w * 0.26, 0.31, frontZ + 0.006));
    torso.add(part(THREE, boxGeo(THREE, 0.015, 0.06, 0.015), mat(THREE, "#2563eb"), w * 0.24, 0.36, frontZ + 0.012));
  } else if (style === "uniform") {
    // Police / official uniform with dark tie, gold badge, and belt
    torso.add(part(THREE, boxGeo(THREE, 0.06, 0.32, 0.022), mat(THREE, "#0f172a"), 0, 0.29, frontZ));
    torso.add(part(THREE, bevelGeo(THREE, 0.075, 0.075, 0.025), mat(THREE, "#facc15", { metalness: 0.75, roughness: 0.25 }), w * 0.24, 0.34, frontZ + 0.006));
    torso.add(part(THREE, boxGeo(THREE, w + 0.03, 0.065, d + 0.03), mat(THREE, "#111827"), 0, 0.05, 0));
    torso.add(part(THREE, boxGeo(THREE, 0.08, 0.065, 0.03), mat(THREE, "#facc15", { metalness: 0.75 }), 0, 0.05, frontZ + 0.012));
  } else if (style === "chef_coat") {
    // Double-breasted chef coat with two columns of buttons + red neckerchief
    const btnMat = mat(THREE, "#1e293b");
    for (const sx of [-0.075, 0.075]) {
      for (const by of [0.16, 0.27, 0.38]) {
        torso.add(part(THREE, sphGeo(THREE, 0.018, 8, 8), btnMat, sx, by, frontZ + 0.006));
      }
    }
    torso.add(part(THREE, boxGeo(THREE, 0.22, 0.07, 0.05), accentMat, 0, h - 0.02, frontZ));
  } else if (style === "apron") {
    // Barista / shopkeeper apron bib over shirt
    torso.add(part(THREE, boxGeo(THREE, w * 0.78, h * 0.84, 0.03), accentMat, 0, 0.2, frontZ + 0.005));
    torso.add(part(THREE, boxGeo(THREE, w * 0.45, 0.1, 0.035), mat(THREE, shade(top.accent || "#78350f", -0.15)), 0, 0.14, frontZ + 0.012));
  } else if (style === "cardigan") {
    // Teacher cardigan + inner white shirt + tie
    torso.add(part(THREE, boxGeo(THREE, w * 0.32, h * 0.9, 0.022), accentMat, 0, h / 2, frontZ));
    torso.add(part(THREE, boxGeo(THREE, 0.055, 0.3, 0.026), mat(THREE, "#b91c1c"), 0, 0.3, frontZ + 0.005));
  } else if (style === "blouse") {
    torso.add(part(THREE, boxGeo(THREE, 0.24, 0.07, 0.03), accentMat, 0, h - 0.04, frontZ));
    torso.add(part(THREE, boxGeo(THREE, 0.09, 0.07, 0.035), accentMat, 0, h - 0.11, frontZ + 0.005));
  } else if (style === "dress") {
    torso.add(part(THREE, boxGeo(THREE, w + 0.02, 0.05, d + 0.02), accentMat, 0, 0.08, 0));
  } else if (style === "chut_thai") {
    // Traditional Thai Sabai diagonal golden sash + ornate gold waist belt
    const sabai = part(THREE, boxGeo(THREE, w * 0.34, h * 1.15, d + 0.03), accentMat, 0.02, h / 2, 0);
    sabai.rotation.z = -0.58;
    torso.add(sabai);
    torso.add(part(THREE, boxGeo(THREE, w + 0.03, 0.075, d + 0.03), mat(THREE, "#facc15", { metalness: 0.72, roughness: 0.28 }), 0, 0.06, 0));
  } else if (style === "isaan_mor_lam") {
    // Indigo Mo Hom shirt + checkered Pha Khao Ma (ผ้าขาวม้า) sash across waist & shoulder
    const pkmRed = mat(THREE, "#dc2626", { roughness: 0.65 });
    const pkmWhite = mat(THREE, "#fef3c7", { roughness: 0.65 });
    torso.add(part(THREE, boxGeo(THREE, w + 0.035, 0.09, d + 0.035), pkmRed, 0, 0.07, 0));
    for (const sx of [-0.14, 0, 0.14]) {
      torso.add(part(THREE, boxGeo(THREE, 0.045, 0.095, d + 0.04), pkmWhite, sx, 0.07, 0));
    }
    const sash = part(THREE, boxGeo(THREE, 0.11, h * 1.12, d + 0.028), pkmRed, 0, h / 2, 0);
    sash.rotation.z = 0.52;
    torso.add(sash);
  } else if (style === "ghost_shroud") {
    // Weathered tattered Thai ghost shroud
    const dirtPatch = mat(THREE, "#64748b", { roughness: 0.95 });
    torso.add(part(THREE, boxGeo(THREE, w * 0.42, 0.16, 0.02), dirtPatch, -0.08, 0.16, frontZ));
    torso.add(part(THREE, boxGeo(THREE, w * 0.26, 0.12, 0.02), dirtPatch, 0.11, 0.32, frontZ));
  } else {
    // tshirt collar stripe
    torso.add(part(THREE, boxGeo(THREE, 0.18, 0.045, d + 0.015), accentMat, 0, h - 0.02, 0));
  }

  // Sak Yant / chest & back tattoo geometry (ลายสักยันต์ไทย)
  const tattoo = look.body?.tattoo || look.outfit?.tattoo || null;
  if (tattoo === "sak_yant" || tattoo === "dragon_chest") {
    const inkMat = mat(THREE, "#0f172a", { roughness: 0.85 });
    // 5-row Sak Yant (ยันต์ห้าแถว) on front chest + Gao Yord spire on back
    for (let r = 0; r < 5; r++) {
      torso.add(part(THREE, boxGeo(THREE, 0.014, 0.22, 0.012), inkMat, -0.1 + r * 0.05, 0.28, frontZ + 0.008));
    }
    torso.add(part(THREE, boxGeo(THREE, 0.24, 0.018, 0.012), inkMat, 0, 0.39, frontZ + 0.008));
    // Back Yant Gao Yord geometric pyramid
    const backZ = -d / 2 - 0.012;
    for (let tier = 0; tier < 3; tier++) {
      torso.add(part(THREE, boxGeo(THREE, 0.22 - tier * 0.06, 0.02, 0.012), inkMat, 0, 0.24 + tier * 0.06, backZ));
    }
    torso.add(part(THREE, boxGeo(THREE, 0.022, 0.22, 0.012), inkMat, 0, 0.33, backZ));
  }

  return torso;
}

/* ===========================
 *  SCULPTED 3D ARMS & LEGS
 * =========================== */
function buildArm(THREE, side, look, skinMat, prof) {
  const sx = side === "left" ? -1 : 1;
  const top = look.outfit?.top || DEFAULT_LOOK.outfit.top;
  const sleeveColor = top.style === "apron" ? shade(top.color || "#fef3c7", 0.86) : (top.color || "#3b82f6");
  const sleeveMat = mat(THREE, sleeveColor, { roughness: 0.62, tex: "fabric" });
  const sleeveHemMat = mat(THREE, shade(sleeveColor, -0.18), { roughness: 0.7, tex: "fabric" });
  const longSleeve = LONG_SLEEVE_TOPS.has(top.style);
  const lw = prof.limbW;
  const rShoulder = lw * 0.45;
  const rElbow = lw * 0.37;
  const rWrist = lw * 0.31;

  const shoulder = new THREE.Group();
  shoulder.name = `${side}-shoulder`;
  // Tuck shoulder cleanly against torso edge so raising arms never leaves a floating air gap
  shoulder.position.set(sx * (prof.torsoW / 2 + rShoulder * 0.86), 0.415, 0);

  // Stylized ghost/horror severed arm showing cartoon white bone! (แขนขาดเห็นกระดูก)
  if (look.body?.missingArm === side) {
    shoulder.add(part(THREE, sphGeo(THREE, rShoulder * 1.02, 14, 10), sleeveMat, 0, 0, 0, 1.0, 0.95, 0.98));
    shoulder.add(part(THREE, cylGeo(THREE, rShoulder * 1.02, rShoulder * 0.96, 0.12, 14), sleeveMat, 0, -0.06, 0));
    const cuffMat = mat(THREE, "#991b1b", { roughness: 0.7 });
    const boneMat = mat(THREE, "#f8fafc", { roughness: 0.4 });
    shoulder.add(part(THREE, cylGeo(THREE, rShoulder * 0.94, rShoulder * 0.9, 0.04, 14), cuffMat, 0, -0.125, 0));
    shoulder.add(part(THREE, cylGeo(THREE, 0.025, 0.023, 0.145, 10), boneMat, 0, -0.2, 0));
    shoulder.add(part(THREE, sphGeo(THREE, 0.03, 10, 8), boneMat, -0.02, -0.27, 0));
    shoulder.add(part(THREE, sphGeo(THREE, 0.03, 10, 8), boneMat, 0.02, -0.27, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.21, 0);
    shoulder.add(elbow);
    const handSocket = new THREE.Group();
    handSocket.name = `${side}-hand-socket`;
    elbow.add(handSocket);
    return { shoulder, elbow, handSocket };
  }

  // Rounded deltoid shoulder cap bridges torso <-> upper arm smoothly at every angle
  shoulder.add(part(THREE, sphGeo(THREE, rShoulder * 1.04, 16, 12), sleeveMat, 0, 0.002, 0, 1.0, 0.96, 0.98));

  if (longSleeve) {
    // Full tapered long-sleeve upper arm
    shoulder.add(part(THREE, cylGeo(THREE, rShoulder * 1.02, rElbow * 1.05, 0.21, 16), sleeveMat, 0, -0.105, 0));
  } else {
    // Crisp short-sleeve cap + hem ring + bare tapered upper arm
    shoulder.add(part(THREE, cylGeo(THREE, rShoulder * 1.06, rShoulder * 1.01, 0.12, 16), sleeveMat, 0, -0.058, 0));
    const trimMat = top.style === "apron" && top.accent ? mat(THREE, top.accent, { roughness: 0.55 }) : sleeveHemMat;
    shoulder.add(part(THREE, cylGeo(THREE, rShoulder * 1.03, rShoulder * 1.03, 0.022, 16), trimMat, 0, -0.118, 0));
    shoulder.add(part(THREE, cylGeo(THREE, rShoulder * 0.92, rElbow * 0.98, 0.105, 16), skinMat, 0, -0.158, 0));
  }

  const elbow = new THREE.Group();
  elbow.name = `${side}-elbow`;
  elbow.position.set(0, -0.21, 0);
  shoulder.add(elbow);

  const forearmMat = longSleeve ? sleeveMat : skinMat;
  const elbowR = rElbow * (longSleeve ? 1.04 : 0.98);
  const wristR = rWrist * (longSleeve ? 1.06 : 0.96);

  // Seamless rounded elbow ball joint prevents any gap or corner tear during deep bends
  elbow.add(part(THREE, sphGeo(THREE, elbowR, 14, 10), forearmMat, 0, 0, 0));
  // Tapered forearm from elbow to wrist
  elbow.add(part(THREE, cylGeo(THREE, elbowR, wristR, 0.195, 16), forearmMat, 0, -0.098, 0));

  if (longSleeve) {
    elbow.add(part(THREE, cylGeo(THREE, wristR * 1.09, wristR * 1.06, 0.034, 16), sleeveHemMat, 0, -0.184, 0));
  }

  // Tribal / Sak Yant sleeve tattoos on bare forearms (ลายสักแขน)
  const tattoo = look.body?.tattoo || look.outfit?.tattoo || null;
  if (!longSleeve && (tattoo === "tribal_sleeve" || tattoo === "sak_yant")) {
    const inkMat = mat(THREE, "#1e293b", { roughness: 0.85 });
    for (const ty of [-0.045, -0.1, -0.155]) {
      const bandR = elbowR + (wristR - elbowR) * (Math.abs(ty) / 0.195) + 0.002;
      elbow.add(part(THREE, cylGeo(THREE, bandR, bandR, 0.02, 14), inkMat, 0, ty, 0));
    }
  }

  // Sculpted rounded cartoon wrist + palm + soft inner thumb
  elbow.add(part(THREE, sphGeo(THREE, rWrist * 0.94, 12, 10), skinMat, 0, -0.196, 0));
  elbow.add(part(THREE, sphGeo(THREE, rWrist * 1.24, 14, 12), skinMat, 0, -0.232, 0.005, 0.9, 1.15, 0.84));
  const thumb = part(THREE, sphGeo(THREE, rWrist * 0.56, 10, 8), skinMat, -sx * rWrist * 0.68, -0.218, rWrist * 0.54, 0.78, 1.18, 0.82);
  thumb.rotation.set(0.32, 0, sx * 0.35);
  elbow.add(thumb);

  const handSocket = new THREE.Group();
  handSocket.name = `${side}-hand-socket`;
  handSocket.position.set(0, -0.238, rWrist * 1.18);
  elbow.add(handSocket);

  return { shoulder, elbow, handSocket };
}

function buildLeg(THREE, side, look, skinMat, prof) {
  const sx = side === "left" ? -1 : 1;
  const outfit = look.outfit || DEFAULT_LOOK.outfit;
  const bottom = outfit.bottom || DEFAULT_LOOK.outfit.bottom;
  const isDress = outfit.top?.style === "dress";
  const bottomMat = mat(THREE, bottom.color || "#1e293b", { roughness: 0.74, tex: bottom.style === "pants" ? "denim" : "fabric" });
  const thighMat = isDress || bottom.style === "skirt" ? skinMat : bottomMat;
  const shinMat =
    bottom.style === "pants" && !isDress ? bottomMat : outfit.socks ? mat(THREE, outfit.socks) : skinMat;
  const lw = prof.legW;

  const hip = new THREE.Group();
  hip.position.set(sx * (prof.torsoW * 0.26), -0.02, 0);
  hip.add(part(THREE, bevelGeo(THREE, lw, 0.27, lw * 1.05), thighMat, 0, -0.14, 0));

  const knee = new THREE.Group();
  knee.position.set(0, -0.28, 0);
  hip.add(knee);
  knee.add(part(THREE, bevelGeo(THREE, lw * 0.96, 0.24, lw * 1.02), shinMat, 0, -0.12, 0));
  knee.add(part(THREE, bevelGeo(THREE, lw * 1.02, 0.085, lw * 1.32), mat(THREE, outfit.shoes?.color || "#111827", { roughness: 0.45 }), 0, -0.261, 0.03));
  const sole = mat(THREE, "#bfc3bd", { roughness: 0.78 });
  knee.add(part(THREE, bevelGeo(THREE, lw * 1.06, 0.024, lw * 1.38), sole, 0, -0.308, 0.03));

  return { hip, knee };
}

/* ===========================
 *  ACCESSORIES & HAND PROPS
 * =========================== */
function buildAccessories(THREE, rig, look, prof) {
  for (const acc of look.accessories || []) {
    const m = mat(THREE, acc.color || "#1e293b", { roughness: 0.4, metalness: acc.type === "glasses" || acc.type === "badge" ? 0.55 : 0.06 });
    const d = prof.torsoD;
    if (acc.type === "glasses") {
      for (const sx of [-1, 1]) {
        rig.head.add(part(THREE, torGeo(THREE, 0.052, 0.01, 8, 20), m, sx * 0.08, 0.02, 0.222));
      }
      rig.head.add(part(THREE, boxGeo(THREE, 0.06, 0.014, 0.014), m, 0, 0.025, 0.222));
    } else if (acc.type === "cap") {
      rig.head.add(part(THREE, cylGeo(THREE, 0.225, 0.23, 0.12, 20), m, 0, 0.22, 0));
      rig.head.add(part(THREE, boxGeo(THREE, 0.34, 0.03, 0.2), m, 0, 0.17, 0.18));
    } else if (acc.type === "police_cap") {
      rig.head.add(part(THREE, cylGeo(THREE, 0.25, 0.22, 0.13, 20), m, 0, 0.23, 0));
      rig.head.add(part(THREE, boxGeo(THREE, 0.36, 0.028, 0.18), mat(THREE, "#0f172a"), 0, 0.17, 0.18));
      rig.head.add(part(THREE, boxGeo(THREE, 0.065, 0.065, 0.025), mat(THREE, "#facc15", { metalness: 0.75 }), 0, 0.23, 0.235));
    } else if (acc.type === "chef_hat") {
      const whiteMat = mat(THREE, "#ffffff", { roughness: 0.55 });
      rig.head.add(part(THREE, cylGeo(THREE, 0.21, 0.21, 0.12, 20), whiteMat, 0, 0.24, 0));
      rig.head.add(part(THREE, sphGeo(THREE, 0.16, 16, 12), whiteMat, 0, 0.38, 0, 1.35, 0.95, 1.35));
      rig.head.add(part(THREE, sphGeo(THREE, 0.11, 14, 10), whiteMat, -0.1, 0.36, 0.06));
      rig.head.add(part(THREE, sphGeo(THREE, 0.11, 14, 10), whiteMat, 0.1, 0.36, -0.05));
    } else if (acc.type === "fedora") {
      rig.head.add(part(THREE, cylGeo(THREE, 0.33, 0.33, 0.028, 22), m, 0, 0.19, 0));
      rig.head.add(part(THREE, cylGeo(THREE, 0.19, 0.22, 0.15, 20), m, 0, 0.27, 0));
      rig.head.add(part(THREE, cylGeo(THREE, 0.222, 0.222, 0.035, 20), mat(THREE, "#1e293b"), 0, 0.215, 0));
    } else if (acc.type === "nurse_cap") {
      const whiteMat = mat(THREE, "#ffffff", { roughness: 0.5 });
      rig.head.add(part(THREE, boxGeo(THREE, 0.32, 0.13, 0.14), whiteMat, 0, 0.28, -0.02));
      rig.head.add(part(THREE, boxGeo(THREE, 0.08, 0.025, 0.02), mat(THREE, "#ef4444"), 0, 0.28, 0.055));
      rig.head.add(part(THREE, boxGeo(THREE, 0.025, 0.08, 0.02), mat(THREE, "#ef4444"), 0, 0.28, 0.055));
    } else if (acc.type === "stethoscope") {
      const tubeMat = mat(THREE, acc.color || "#0f172a", { roughness: 0.45 });
      const metalMat = mat(THREE, "#cbd5e1", { metalness: 0.8, roughness: 0.2 });
      const loop = part(THREE, torGeo(THREE, 0.14, 0.018, 8, 20), tubeMat, 0, 0.46, 0.02);
      loop.rotation.x = Math.PI / 2.2;
      rig.torso.add(loop);
      rig.torso.add(part(THREE, boxGeo(THREE, 0.022, 0.18, 0.022), tubeMat, -0.11, 0.35, d / 2 + 0.02));
      rig.torso.add(part(THREE, boxGeo(THREE, 0.022, 0.16, 0.022), tubeMat, 0.11, 0.36, d / 2 + 0.02));
      rig.torso.add(part(THREE, cylGeo(THREE, 0.042, 0.042, 0.022, 14), metalMat, -0.11, 0.25, d / 2 + 0.025).rotateX(Math.PI / 2));
    } else if (acc.type === "backpack") {
      const strapMat = mat(THREE, shade(acc.color || "#d97706", -0.24), { roughness: 0.72 });
      rig.torso.add(part(THREE, boxGeo(THREE, 0.34, 0.36, 0.16), m, 0, 0.24, -d / 2 - 0.08));
      rig.torso.add(part(THREE, boxGeo(THREE, 0.26, 0.16, 0.05), mat(THREE, shade(acc.color || "#d97706", -0.15)), 0, 0.18, -d / 2 - 0.17));
      for (const sx of [-1, 1]) {
        rig.torso.add(part(THREE, boxGeo(THREE, 0.046, 0.34, 0.022), strapMat, sx * 0.125, 0.29, d / 2 + 0.012));
        rig.torso.add(part(THREE, boxGeo(THREE, 0.046, 0.026, d + 0.04), strapMat, sx * 0.125, 0.472, 0));
      }
    } else if (acc.type === "scarf") {
      const scarf = part(THREE, torGeo(THREE, 0.14, 0.045, 10, 20), m, 0, 0.47, 0);
      scarf.rotation.x = Math.PI / 2;
      rig.torso.add(scarf);
      rig.torso.add(part(THREE, boxGeo(THREE, 0.09, 0.24, 0.04), m, 0.08, 0.34, d / 2 + 0.02));
    } else if (acc.type === "mustache") {
      rig.head.add(part(THREE, boxGeo(THREE, 0.18, 0.04, 0.03), mat(THREE, acc.color || "#9ca3af"), 0, -0.048, 0.205));
    } else if (acc.type === "badge") {
      rig.torso.add(part(THREE, bevelGeo(THREE, 0.075, 0.075, 0.025), mat(THREE, "#facc15", { metalness: 0.75 }), 0.12, 0.35, d / 2 + 0.02));
    } else if (acc.type === "headband") {
      rig.head.add(part(THREE, boxGeo(THREE, 0.45, 0.055, 0.44), m, 0, 0.13, 0));
    }
  }
}

export function buildHandProp(THREE, propName) {
  if (!propName) return null;
  const g = new THREE.Group();
  g.name = `held-${propName}`;
  const brass = mat(THREE, "#d4a15a", { metalness: 0.68, roughness: 0.32 });
  const steel = mat(THREE, "#abb9bf", { metalness: 0.72, roughness: 0.32 });
  if (propName === "magnifier") {
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.02, 0.18, 10), mat(THREE, "#451a03"), 0, 0, 0));
    g.add(part(THREE, torGeo(THREE, 0.09, 0.018, 10, 20), mat(THREE, "#f59e0b", { metalness: 0.7 }), 0, 0.17, 0));
    g.add(part(THREE, cylGeo(THREE, 0.08, 0.08, 0.012, 16), mat(THREE, "#bae6fd", { roughness: 0.15 }), 0, 0.17, 0).rotateX(Math.PI / 2));
    g.add(part(THREE, cylGeo(THREE, 0.023, 0.024, 0.027, 12), brass, 0, 0.072, 0));
    const glint = part(THREE, bevelGeo(THREE, 0.052, 0.009, 0.004), mat(THREE, "#eafaff"), -0.023, 0.19, 0.008);
    glint.rotation.z = 0.62;
    g.add(glint);
  } else if (propName === "coffee_cup") {
    g.add(part(THREE, cylGeo(THREE, 0.068, 0.052, 0.16, 14), mat(THREE, "#f8fafc"), 0, 0.04, 0));
    g.add(part(THREE, cylGeo(THREE, 0.072, 0.072, 0.03, 14), mat(THREE, "#451a03"), 0, 0.13, 0));
    g.add(part(THREE, cylGeo(THREE, 0.064, 0.06, 0.065, 14), mat(THREE, "#b45309"), 0, 0.04, 0));
    g.add(part(THREE, cylGeo(THREE, 0.058, 0.065, 0.014, 20), mat(THREE, "#794327"), 0, 0.149, 0));
    g.add(part(THREE, sphGeo(THREE, 0.023, 14, 10), mat(THREE, "#fff5d5"), 0, 0.042, 0.063, 1, 1, 0.17));
  } else if (propName === "clipboard") {
    g.add(part(THREE, bevelGeo(THREE, 0.22, 0.28, 0.022), mat(THREE, "#92400e"), 0, 0.06, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.18, 0.23, 0.026), mat(THREE, "#ffffff"), 0, 0.05, 0.005));
    g.add(part(THREE, bevelGeo(THREE, 0.09, 0.035, 0.035), mat(THREE, "#94a3b8", { metalness: 0.7 }), 0, 0.19, 0.008));
    for (let row = 0; row < 3; row++) {
      const y = 0.115 - row * 0.046;
      g.add(part(THREE, boxGeo(THREE, 0.019, 0.016, 0.004), mat(THREE, "#38918b"), -0.059, y, 0.02));
      g.add(part(THREE, boxGeo(THREE, 0.073, 0.008, 0.003), mat(THREE, "#73869a"), 0.009, y, 0.02));
    }
  } else if (propName === "phone") {
    g.add(part(THREE, bevelGeo(THREE, 0.09, 0.16, 0.018), mat(THREE, "#1e293b"), 0, 0.04, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.078, 0.135, 0.02), mat(THREE, "#38bdf8", { emissive: "#0284c7", emissiveIntensity: 0.6 }), 0, 0.04, 0.003));
    g.add(part(THREE, bevelGeo(THREE, 0.05, 0.021, 0.005), mat(THREE, "#d6f5ff"), -0.006, 0.064, 0.014));
    g.add(part(THREE, bevelGeo(THREE, 0.037, 0.018, 0.005), mat(THREE, "#245789"), 0.011, 0.035, 0.014));
    g.add(part(THREE, bevelGeo(THREE, 0.031, 0.018, 0.008), steel, -0.024, 0.096, -0.009));
  } else if (propName === "briefcase") {
    g.add(part(THREE, bevelGeo(THREE, 0.34, 0.24, 0.1), mat(THREE, "#451a03"), 0, -0.14, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.12, 0.04, 0.04), mat(THREE, "#1e293b"), 0, -0.01, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.05, 0.04, 0.11), mat(THREE, "#facc15", { metalness: 0.75 }), 0, -0.08, 0));
    for (const x of [-0.11, 0.11]) {
      g.add(part(THREE, bevelGeo(THREE, 0.026, 0.24, 0.104), mat(THREE, "#754326"), x, -0.14, 0));
      g.add(part(THREE, bevelGeo(THREE, 0.03, 0.028, 0.014), brass, x, -0.082, 0.054));
    }
  } else if (propName === "flashlight") {
    g.add(part(THREE, cylGeo(THREE, 0.032, 0.028, 0.22, 12), mat(THREE, "#334155", { metalness: 0.6 }), 0, 0, 0.04).rotateX(Math.PI / 2));
    g.add(part(THREE, cylGeo(THREE, 0.046, 0.034, 0.06, 12), mat(THREE, "#fef08a", { emissive: "#facc15", emissiveIntensity: 1.2 }), 0, 0, 0.16).rotateX(Math.PI / 2));
    for (const z of [-0.038, 0.005, 0.051]) {
      g.add(part(THREE, cylGeo(THREE, 0.034, 0.034, 0.012, 12), steel, 0, 0, z).rotateX(Math.PI / 2));
    }
    const beam = new THREE.PointLight(0xfff3b0, 1.35, 5.0, 1.5);
    beam.position.set(0, 0.04, 0.35);
    g.add(beam);
  } else if (propName === "book") {
    g.add(part(THREE, bevelGeo(THREE, 0.2, 0.26, 0.05), mat(THREE, "#2563eb"), 0, 0.05, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.18, 0.24, 0.04), mat(THREE, "#fefce8"), 0.012, 0.05, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.027, 0.26, 0.056), mat(THREE, "#143784"), -0.089, 0.05, 0));
    g.add(part(THREE, boxGeo(THREE, 0.105, 0.014, 0.006), brass, 0.016, 0.105, 0.026));
    g.add(part(THREE, boxGeo(THREE, 0.023, 0.035, 0.008), mat(THREE, "#d94849"), 0.042, -0.077, 0));
  } else if (propName === "frying_pan") {
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.02, 0.2, 10), mat(THREE, "#1e293b"), 0, 0, 0.08).rotateX(Math.PI / 2));
    g.add(part(THREE, cylGeo(THREE, 0.15, 0.13, 0.05, 16), mat(THREE, "#334155", { metalness: 0.65 }), 0, 0, 0.26));
    g.add(part(THREE, torGeo(THREE, 0.144, 0.009, 6, 24), steel, 0, 0.024, 0.26).rotateX(Math.PI / 2));
  } else if (propName === "gift_box") {
    g.add(part(THREE, bevelGeo(THREE, 0.22, 0.22, 0.22), mat(THREE, "#ef4444"), 0, 0.06, 0.06));
    g.add(part(THREE, bevelGeo(THREE, 0.23, 0.045, 0.23), mat(THREE, "#facc15"), 0, 0.06, 0.06));
    g.add(part(THREE, bevelGeo(THREE, 0.045, 0.23, 0.23), mat(THREE, "#facc15"), 0, 0.06, 0.06));
    for (const side of [-1, 1]) {
      const bow = part(THREE, torGeo(THREE, 0.029, 0.008, 6, 16), mat(THREE, "#ffd758"), side * 0.029, 0.19, 0.061, 1.18, 0.6, 1);
      bow.rotation.z = side * 0.48;
      g.add(bow);
    }
  } else if (propName === "key") {
    g.add(part(THREE, torGeo(THREE, 0.05, 0.014, 8, 16), mat(THREE, "#facc15", { metalness: 0.8 }), 0, 0.04, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.024, 0.14, 0.016), mat(THREE, "#facc15", { metalness: 0.8 }), 0, 0.14, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.05, 0.022, 0.016), mat(THREE, "#facc15", { metalness: 0.8 }), 0.03, 0.18, 0));
    g.add(part(THREE, boxGeo(THREE, 0.038, 0.016, 0.016), brass, 0.019, 0.146, 0));
  } else if (propName === "bottle_beer") {
    g.add(part(THREE, cylGeo(THREE, 0.045, 0.045, 0.18, 10), mat(THREE, "#15803d", { roughness: 0.25 }), 0, 0.05, 0));
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.042, 0.11, 10), mat(THREE, "#15803d", { roughness: 0.25 }), 0, 0.19, 0));
    g.add(part(THREE, cylGeo(THREE, 0.047, 0.047, 0.07, 10), mat(THREE, "#facc15"), 0, 0.05, 0));
    g.add(part(THREE, cylGeo(THREE, 0.023, 0.023, 0.021, 16), brass, 0, 0.248, 0));
    g.add(part(THREE, cylGeo(THREE, 0.048, 0.048, 0.016, 12), mat(THREE, "#994e29"), 0, 0.066, 0));
  } else if (propName === "bottle_liquor") {
    g.add(part(THREE, bevelGeo(THREE, 0.085, 0.18, 0.06), mat(THREE, "#78350f", { roughness: 0.25 }), 0, 0.05, 0));
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.028, 0.09, 10), mat(THREE, "#78350f", { roughness: 0.25 }), 0, 0.18, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.07, 0.08, 0.064), mat(THREE, "#fef3c7"), 0, 0.06, 0));
    g.add(part(THREE, cylGeo(THREE, 0.024, 0.024, 0.028, 14), brass, 0, 0.228, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.034, 0.019, 0.006), mat(THREE, "#823a29"), 0, 0.066, 0.033));
  } else if (propName === "microphone") {
    g.add(part(THREE, cylGeo(THREE, 0.022, 0.018, 0.2, 10), mat(THREE, "#1e293b", { metalness: 0.6 }), 0, 0.04, 0));
    g.add(part(THREE, cylGeo(THREE, 0.026, 0.023, 0.018, 14), brass, 0, 0.12, 0));
    g.add(part(THREE, cylGeo(THREE, 0.049, 0.049, 0.009, 16), steel, 0, 0.16, 0));
    g.add(part(THREE, sphGeo(THREE, 0.048, 10, 10), mat(THREE, "#cbd5e1", { metalness: 0.8, roughness: 0.25 }), 0, 0.16, 0));
  } else if (propName === "thai_sword") {
    const wrapMat = mat(THREE, "#451a03", { roughness: 0.8 });
    const cordMat = mat(THREE, "#7f1d1d", { roughness: 0.72 });
    const bladeMat = mat(THREE, "#dbe4ee", { metalness: 0.88, roughness: 0.2 });
    const spineMat = mat(THREE, "#94a3b8", { metalness: 0.76, roughness: 0.3 });
    // Wrapped hilt + cord rings + brass pommel
    g.add(part(THREE, cylGeo(THREE, 0.021, 0.022, 0.14, 12), wrapMat, 0, 0.02, 0));
    for (const ry of [-0.025, 0.015, 0.055]) {
      g.add(part(THREE, torGeo(THREE, 0.023, 0.0045, 6, 14), cordMat, 0, ry, 0).rotateX(Math.PI / 2));
    }
    g.add(part(THREE, sphGeo(THREE, 0.028, 10, 8), brass, 0, -0.058, 0));
    // Flared brass guard + blade collar
    g.add(part(THREE, cylGeo(THREE, 0.052, 0.036, 0.024, 14), brass, 0, 0.095, 0));
    g.add(part(THREE, bevelGeo(THREE, 0.036, 0.018, 0.11), brass, 0, 0.098, 0));
    g.add(part(THREE, cylGeo(THREE, 0.022, 0.026, 0.032, 12), brass, 0, 0.12, 0));
    // Curved Thai steel blade (5 tapered segments curving gently back toward -Z, edge facing +Z)
    const segs = [
      [0.19, -0.002, -0.03, 0.014, 0.14, 0.044],
      [0.31, -0.01, -0.09, 0.013, 0.14, 0.042],
      [0.43, -0.026, -0.16, 0.012, 0.14, 0.038],
      [0.55, -0.051, -0.24, 0.01, 0.13, 0.032],
    ];
    for (const [sy, sz, rx, bw, bh, bd] of segs) {
      const seg = part(THREE, bevelGeo(THREE, bw, bh, bd), bladeMat, 0, sy, sz);
      seg.rotation.x = rx;
      g.add(seg);
      const spine = part(THREE, boxGeo(THREE, bw * 1.12, bh * 0.92, bd * 0.28), spineMat, 0, sy, sz - bd * 0.34);
      spine.rotation.x = rx;
      g.add(spine);
    }
    const tip = part(THREE, cylGeo(THREE, 0.001, 0.016, 0.115, 4), bladeMat, 0, 0.652, -0.084, 0.55, 1, 1.35);
    tip.rotation.x = -0.34;
    g.add(tip);
  } else if (propName === "wooden_staff") {
    const woodMat = mat(THREE, "#78350f", { roughness: 0.68, tex: "wood" });
    const carvedMat = mat(THREE, "#451a03", { roughness: 0.72, tex: "wood" });
    // Long wooden shaft + carved wood grip rings & collar + brass tip/ferrule
    g.add(part(THREE, cylGeo(THREE, 0.021, 0.023, 1.16, 12), woodMat, 0, 0.08, 0));
    g.add(part(THREE, cylGeo(THREE, 0.028, 0.028, 0.045, 12), carvedMat, 0, 0.41, 0));
    for (const ry of [-0.06, 0.06, 0.38, 0.44]) {
      g.add(part(THREE, torGeo(THREE, 0.025, 0.0055, 6, 14), carvedMat, 0, ry, 0).rotateX(Math.PI / 2));
    }
    g.add(part(THREE, cylGeo(THREE, 0.026, 0.024, 0.06, 14), brass, 0, 0.635, 0));
    g.add(part(THREE, sphGeo(THREE, 0.032, 12, 10), brass, 0, 0.68, 0));
    g.add(part(THREE, cylGeo(THREE, 0.004, 0.018, 0.055, 10), brass, 0, 0.72, 0));
    g.add(part(THREE, cylGeo(THREE, 0.024, 0.02, 0.045, 12), brass, 0, -0.51, 0));
  }
  return g;
}

export const buildHandItem = buildHandProp;

function smooth01(v) {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
}

/** Mirrors interactions.getSwordLungeWeight for rigs animated without an evaluated state. */
function swordLungeEnvelope(u) {
  return smooth01((u - 0.26) / 0.08) * (1 - smooth01((u - 0.72) / 0.14));
}

function applyCarryBackpackArms(rig, bob = 0) {
  rig.leftShoulder.rotation.set(-0.34 + bob, 0.36, -0.14);
  rig.rightShoulder.rotation.set(-0.34 - bob, -0.36, 0.14);
  rig.leftElbow.rotation.set(-1.82, 0, 0);
  rig.rightElbow.rotation.set(-1.82, 0, 0);
}

function applyHoldHandsArms(rig, holdSide, innerSwing = 0, holdingSomething = false, holdHand = "right", outerSwing = 0) {
  const isLeft = holdSide === "left";
  const innerShoulder = isLeft ? rig.leftShoulder : rig.rightShoulder;
  const innerElbow = isLeft ? rig.leftElbow : rig.rightElbow;
  const outerShoulder = isLeft ? rig.rightShoulder : rig.leftShoulder;
  const outerElbow = isLeft ? rig.rightElbow : rig.leftElbow;
  const innerSign = isLeft ? -1 : 1;

  innerShoulder.rotation.set(-0.34 + innerSwing, 0, innerSign * 0.56);
  innerElbow.rotation.set(-0.26, 0, 0);

  if (holdingSomething && holdHand !== holdSide) {
    outerShoulder.rotation.set(-0.95, innerSign * 0.1, -innerSign * 0.12);
    outerElbow.rotation.set(-0.7, 0, 0);
  } else {
    outerShoulder.rotation.set(outerSwing, 0, -innerSign * 0.09);
    outerElbow.rotation.set(-0.18, 0, 0);
  }
}

function applyDrinkingPose(rig, sip) {
  rig.head.rotation.x = -0.16 * sip;
  rig.rightShoulder.rotation.set(-0.98 - 0.44 * sip, -0.14 - 0.22 * sip, 0.12);
  rig.rightElbow.rotation.set(-0.72 - 0.78 * sip, 0, 0);
}

/**
 * Build a Roblox-style 3D character instance from a resolved look.
 */
export function buildCharacter3D(THREE, look = DEFAULT_LOOK, opts = {}) {
  const L = { ...DEFAULT_LOOK, ...look };
  const buildKey = L.body?.build || "regular";
  const prof = BUILD_PROFILES[buildKey] || BUILD_PROFILES.regular;
  const skinMat = mat(THREE, L.body?.skin || "#f5cd30", { roughness: 0.52, tex: "skin" });

  const group = new THREE.Group();
  const scaleRoot = new THREE.Group();
  scaleRoot.scale.setScalar(Number(L.body?.height ?? 1.0));
  group.add(scaleRoot);

  const hips = new THREE.Group();
  hips.name = "hips";
  hips.position.set(0, 0.62, 0);
  scaleRoot.add(hips);

  const pelvisColor = L.outfit?.top?.style === "dress" ? L.outfit.top.color : L.outfit?.bottom?.color || "#1e293b";
  hips.add(part(THREE, bevelGeo(THREE, prof.torsoW * 0.92, 0.12, prof.torsoD * 0.98), mat(THREE, pelvisColor), 0, 0.01, 0));
  if ((L.outfit?.bottom?.style === "skirt" || L.outfit?.top?.style === "dress") && L.outfit?.bottom?.color) {
    const skirtColor = L.outfit?.top?.style === "dress" ? L.outfit.top.color : L.outfit.bottom.color;
    hips.add(part(THREE, cylGeo(THREE, prof.torsoW * 0.46, prof.torsoW * 0.66, 0.26, 18), mat(THREE, skirtColor), 0, -0.07, 0));
  }

  const torso = buildTorso(THREE, L, prof);
  torso.position.set(0, 0.07, 0);
  hips.add(torso);

  const { head, eyes, brows, mouth, faceDecalMat } = buildHead(THREE, L, skinMat, opts);
  const headScale = Number(L.body?.headScale ?? 1.0);
  head.scale.setScalar(headScale);
  head.position.set(0, 0.54 + 0.18 * headScale, 0);
  torso.add(head);

  const leftArm = buildArm(THREE, "left", L, skinMat, prof);
  const rightArm = buildArm(THREE, "right", L, skinMat, prof);
  torso.add(leftArm.shoulder, rightArm.shoulder);

  const leftLeg = buildLeg(THREE, "left", L, skinMat, prof);
  const rightLeg = buildLeg(THREE, "right", L, skinMat, prof);
  hips.add(leftLeg.hip, rightLeg.hip);

  // Thai Ghost — Phi Krasue (ผีกระสือ: floating spectral head + glowing stylized trail)
  if (L.body?.ghostType === "krasue") {
    torso.children.forEach((ch) => {
      if (ch !== head) ch.visible = false;
    });
    leftLeg.hip.visible = false;
    rightLeg.hip.visible = false;
    hips.children.forEach((ch) => {
      if (ch !== torso) ch.visible = false;
    });
    const glowGreen = mat(THREE, "#4ade80", { emissive: "#22c55e", emissiveIntensity: 1.4, roughness: 0.3 });
    const glowRed = mat(THREE, "#f87171", { emissive: "#ef4444", emissiveIntensity: 1.1, roughness: 0.4 });
    // Stylized cartoon floating spectral tendrils & glowing aura under neck
    head.add(part(THREE, sphGeo(THREE, 0.11, 10, 10), glowRed, 0, -0.32, 0));
    for (const [tx, tz, len] of [[-0.08, 0.03, 0.45], [0.08, -0.02, 0.48], [0, -0.06, 0.56], [-0.04, -0.07, 0.38]]) {
      head.add(part(THREE, cylGeo(THREE, 0.025, 0.012, len, 7), glowGreen, tx, -0.34 - len / 2, tz));
    }
    const krasueLight = new THREE.PointLight(0x4ade80, 1.8, 5.0);
    krasueLight.position.set(0, -0.35, 0.15);
    head.add(krasueLight);
  }

  // Glowing spectral eyes for ghosts
  if (L.body?.ghostType === "thai_ghost" || L.body?.ghostType === "krasue" || L.body?.missingArm) {
    const eerieEyeMat = mat(THREE, "#ef4444", { emissive: "#dc2626", emissiveIntensity: 1.6 });
    for (const eye of eyes) eye.getObjectByName("iris").material = eerieEyeMat;
  }

  let heldProp = null;
  const holdGlbTemplate = opts.holdGlb
    ? (opts.holdGlbAsset || getCachedHandPropGlb(opts.holdGlb))
    : null;
  if (holdGlbTemplate) {
    heldProp = holdGlbTemplate.clone(true);
    const targetSocket = opts.holdHand === "left" ? leftArm.handSocket : rightArm.handSocket;
    targetSocket.add(heldProp);
  } else if (opts.hold) {
    heldProp = buildHandProp(THREE, opts.hold);
    const targetSocket = opts.holdHand === "left" ? leftArm.handSocket : rightArm.handSocket;
    if (heldProp) targetSocket.add(heldProp);
  }

  // Visual storytelling indicator on head (glow_nose, question, exclamation, sweat, heart)
  let indicatorMesh = null;
  if (opts.indicator) {
    const ind = new THREE.Group();
    ind.name = `indicator-${opts.indicator}`;
    if (opts.indicator === "glow_nose") {
      // Crisp localized glowing nose bulb (tight PointLight so eyes/expression stay clear, not red-washed)
      const noseMat = mat(THREE, "#ff2a1f", { emissive: "#ff2418", emissiveIntensity: 2.8, roughness: 0.15 });
      ind.add(part(THREE, sphGeo(THREE, 0.058, 14, 12), noseMat, 0, -0.025, 0.22));
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xff5a4f, transparent: true, opacity: 0.34 });
      ind.add(part(THREE, sphGeo(THREE, 0.082, 14, 12), haloMat, 0, -0.025, 0.225));
      const noseLight = new THREE.PointLight(0xff3b30, 0.75, 0.9, 2.0);
      noseLight.position.set(0, -0.025, 0.28);
      ind.add(noseLight);
    } else if (opts.indicator === "exclamation") {
      const exMat = mat(THREE, "#ef4444", { emissive: "#dc2626", emissiveIntensity: 1.1, roughness: 0.3 });
      ind.add(part(THREE, boxGeo(THREE, 0.065, 0.22, 0.055), exMat, 0, 0.48, 0.02));
      ind.add(part(THREE, sphGeo(THREE, 0.04, 10, 10), exMat, 0, 0.32, 0.02));
    } else if (opts.indicator === "question") {
      const qMat = mat(THREE, "#facc15", { emissive: "#eab308", emissiveIntensity: 1.0, roughness: 0.3 });
      ind.add(part(THREE, torGeo(THREE, 0.075, 0.026, 10, 18), qMat, 0, 0.52, 0.02));
      ind.add(part(THREE, boxGeo(THREE, 0.05, 0.11, 0.05), qMat, 0, 0.41, 0.02));
      ind.add(part(THREE, sphGeo(THREE, 0.036, 10, 10), qMat, 0, 0.31, 0.02));
    } else if (opts.indicator === "sweat") {
      const swMat = mat(THREE, "#38bdf8", { emissive: "#0284c7", emissiveIntensity: 0.8, roughness: 0.15 });
      ind.add(part(THREE, sphGeo(THREE, 0.042, 10, 10), swMat, 0.21, 0.09, 0.14, 0.8, 1.35, 0.8));
    } else if (opts.indicator === "heart") {
      const hMat = mat(THREE, "#fb7185", { emissive: "#f43f5e", emissiveIntensity: 1.1, roughness: 0.3 });
      ind.add(part(THREE, sphGeo(THREE, 0.065, 10, 10), hMat, -0.048, 0.46, 0.02));
      ind.add(part(THREE, sphGeo(THREE, 0.065, 10, 10), hMat, 0.048, 0.46, 0.02));
      ind.add(part(THREE, boxGeo(THREE, 0.11, 0.11, 0.08), hMat, 0, 0.41, 0.02).rotateZ(Math.PI / 4));
    }
    head.add(ind);
    indicatorMesh = ind;
  }

  const rig = {
    THREE,
    scaleRoot,
    hips,
    torso,
    head,
    eyes,
    brows,
    mouth,
    faceDecalMat,
    indicatorMesh,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    leftHandSocket: leftArm.handSocket,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightHandSocket: rightArm.handSocket,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    heldProp,
    heldPropName: heldProp ? opts.hold : null,
  };
  buildAccessories(THREE, rig, L, prof);

  const silFrontMat = mat(THREE, "#05070c", { roughness: 0.95, metalness: 0 });
  const silDoubleMat = mat(THREE, "#05070c", { roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  group.userData._silMats = { front: silFrontMat, double: silDoubleMat };
  group.userData.silhouette = Boolean(opts.silhouette);
  group.userData._silApplied = false;

  group.userData.isCharacter = true;
  group.userData.bodyHeight = Number(L.body?.height ?? 1.0);
  group.userData.basePose = opts.pose || "idle";
  group.userData.expression = opts.expression || null;
  group.userData.action = opts.action || null;
  group.userData.holdHand = opts.holdHand === "left" ? "left" : "right";
  group.userData.openMouth = L.face?.mouth === "open";
  group.userData.hold = opts.hold || null;
  group.userData.lookAt = opts.lookAt || null;
  group.userData.enterFrom = opts.enterFrom || null;
  group.userData.seed = Number(opts.seed ?? 1);
  group.userData.rig = rig;

  applySilhouette(group, group.userData.silhouette);

  animateCharacter3D(group, group.userData.basePose, 0, {
    action: opts.action,
    progress: 0,
    expression: group.userData.expression,
    silhouette: group.userData.silhouette,
  });
  return group;
}

function applySilhouette(group, enabled) {
  const want = Boolean(enabled);
  const mats = group?.userData?._silMats;
  if (!mats || group.userData._silApplied === want) return;
  group.userData.silhouette = want;
  group.userData._silApplied = want;
  group.traverse((child) => {
    if (!child.isMesh) return;
    if (want) {
      if (!child.userData._baseMaterial) child.userData._baseMaterial = child.material;
      const base = child.userData._baseMaterial;
      child.material = base && base.side === 2 ? mats.double : mats.front;
    } else if (child.userData._baseMaterial) {
      child.material = child.userData._baseMaterial;
    }
  });
}

const footDustTextures = new WeakMap();

function createFootDust(THREE) {
  if (typeof document === "undefined") return null;
  let texture = footDustTextures.get(THREE);
  if (!texture) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    for (const [x, y, radius] of [[15, 39, 12], [34, 35, 19], [49, 41, 11]]) {
      const puff = ctx.createRadialGradient(x, y, 0, x, y, radius);
      puff.addColorStop(0, "rgba(255,255,255,0.85)");
      puff.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = puff;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    texture = new THREE.CanvasTexture(canvas);
    footDustTextures.set(THREE, texture);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, color: 0xb5a18b, transparent: true, depthWrite: false,
  }));
  sprite.name = "foot-dust";
  return sprite;
}

function updateFootDust(rig, step, effort) {
  if (!step || step.dustAge >= 1 || effort <= 0 || !rig.leftHip.visible) {
    rig.footDust?.removeFromParent();
    return;
  }
  const dust = rig.footDust ??= createFootDust(rig.THREE);
  if (!dust) return;
  if (!dust.parent) rig.scaleRoot.add(dust);

  const { side, dustAge } = step;
  const hip = side < 0 ? rig.leftHip : rig.rightHip;
  dust.position.set(hip.position.x + side * dustAge * 0.03, 0.048 + dustAge * 0.056, -0.035 - dustAge * 0.135);
  dust.scale.set(0.17 + dustAge * 0.2, 0.13 + dustAge * 0.12, 1);
  dust.material.opacity = 0.42 * (1 - dustAge) ** 2 * effort;
}

function applyAliveIdlePose(rig, t, ph, breath, holdingSomething, lockHead) {
  const { hips, torso, head, leftShoulder, leftElbow, rightShoulder, rightElbow } = rig;
  const shift = Math.sin(t * 0.9 + ph);
  const armSway = Math.sin(t * 1.4 + ph) * 0.045;
  hips.position.x = shift * 0.015;
  torso.rotation.x = breath;
  torso.rotation.z = shift * 0.025;
  if (!lockHead) {
    head.rotation.set(
      Math.sin(t * 1.1 + ph) * 0.022,
      Math.sin(t * 0.8 + ph) * 0.08,
      Math.sin(t * 0.6 + ph) * 0.025
    );
  }
  leftShoulder.rotation.set(armSway, 0, -0.09);
  leftElbow.rotation.set(-0.22, 0, 0);
  if (holdingSomething) {
    rightShoulder.rotation.set(-0.98, -0.12, 0.12);
    rightElbow.rotation.set(-0.72, 0, 0);
  } else {
    rightShoulder.rotation.set(-armSway, 0, 0.09);
    rightElbow.rotation.set(-0.22, 0, 0);
  }
}

/**
 * Deterministic pose + action + interaction animator (pure function of t & progress).
 */
export function animateCharacter3D(group, pose = "idle", t = 0, opts = {}) {
  const rig = group?.userData?.rig;
  if (!rig) return;
  if (opts.silhouette !== undefined) {
    applySilhouette(group, Boolean(opts.silhouette));
  } else if (group.userData.silhouette) {
    applySilhouette(group, true);
  }
  const {
    scaleRoot,
    hips,
    torso,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    rightHip,
    rightKnee,
  } = rig;

  const seed = group.userData.seed || 1;
  const ph = seed * 1.37;
  const evalState = opts.evalState || null;
  const p = Math.max(0, Math.min(1, Number(opts.progress ?? 0)));
  const action = opts.action || (evalState ? evalState.activeAction : group.userData.action) || null;
  const bodyHeight = Number(group.userData.bodyHeight || 1.0);
  const holdingSomething = Boolean(opts.hasOwnedItem || group.userData.hold);
  const runningAction = isRunAction(action);
  const runMotion = runningAction ? getRunMotion(p) : { effort: 1, stretch: 0 };
  const running = (runningAction && (!evalState || evalState.isWalking)) || action === "running" || (!action && pose === "running");
  const runStep = running ? getRunStep(t) : null;
  const shocked = action === "shocked" || pose === "shocked";
  const reactionProgress = action === "shocked" ? p : Number(opts.shotProgress ?? p);
  const stretch = runMotion.stretch + (shocked ? getShockStretch(reactionProgress) : 0);

  // Reset rig transforms
  scaleRoot.position.set(0, 0, 0);
  scaleRoot.rotation.set(0, 0, 0);
  hips.position.set(0, 0.62, 0);
  hips.rotation.set(0, 0, 0);
  torso.rotation.set(0, 0, 0);
  torso.scale.set(1 - stretch * 0.48, 1 + stretch, 1 - stretch * 0.48);
  head.rotation.set(0, 0, 0);
  leftShoulder.rotation.set(0, 0, -0.09);
  rightShoulder.rotation.set(0, 0, 0.09);
  leftElbow.rotation.set(-0.14, 0, 0);
  rightElbow.rotation.set(-0.14, 0, 0);
  for (const j of [leftHip, leftKnee, rightHip, rightKnee]) j.rotation.set(0, 0, 0);
  if (rig.castGlow) rig.castGlow.visible = false;
  if (rig.heldProp) {
    const released =
      Boolean(opts.heldPropReleased) ||
      (action === "drop_spill" && p >= 0.15) ||
      (action === "throw_at" && p >= 0.35);
    rig.heldProp.visible = !released;
  }
  let swordBladeAngle = null;
  let strikeWeaponAngle = null;

  const breath = Math.sin(t * 2.1 + ph) * 0.032;
  const talking = Boolean(opts.talking);
  const hasSpeechAmp = typeof opts.speechAmp === "number" && Number.isFinite(opts.speechAmp);
  const speechAmp = hasSpeechAmp ? Math.max(0, Math.min(1, opts.speechAmp)) : null;
  const hasLookAtLock = Boolean((evalState && evalState.lookAtYaw) || group.userData.lookAt);

  // 1. Action-driven motion takes priority over static pose
  if (action === "walk" || action === "walk_in") {
    if (evalState) {
      // World-space locomotion driven by interactions.js with distance-synced stride
      if (evalState.isWalking) {
        const stridePhase = evalState.strideDist / (0.36 * bodyHeight);
        const s = Math.sin(stridePhase * Math.PI);
        const c = Math.cos(stridePhase * Math.PI);
        hips.position.y = 0.62 + Math.abs(s) * 0.035;
        torso.rotation.y = s * 0.08;
        leftHip.rotation.x = s * 0.58;
        rightHip.rotation.x = -s * 0.58;
        leftKnee.rotation.x = Math.max(0, -c) * 0.62;
        rightKnee.rotation.x = Math.max(0, c) * 0.62;
        leftShoulder.rotation.x = -s * 0.5;
        rightShoulder.rotation.x = holdingSomething ? -0.95 : s * 0.5;
        if (holdingSomething) rightElbow.rotation.set(-0.65, 0, 0);
        if (pose === "carry_backpack") {
          torso.rotation.x = 0.08;
          applyCarryBackpackArms(rig, Math.sin(stridePhase * Math.PI * 2) * 0.04);
        } else if (pose === "hold_hands") {
          applyHoldHandsArms(rig, evalState.holdHandSide || "right", s * 0.08, holdingSomething, group.userData.holdHand, -s * 0.45);
        } else if (pose === "drinking" || pose === "drink") {
          applyDrinkingPose(rig, 0.85 + 0.15 * Math.sin(t * 2.8 + ph));
        }
      } else {
        if (pose === "carry_backpack") {
          torso.rotation.x = 0.06 + breath;
          applyCarryBackpackArms(rig, Math.sin(t * 2.4 + ph) * 0.03);
        } else if (pose === "hold_hands") {
          torso.rotation.x = breath;
          applyHoldHandsArms(rig, evalState.holdHandSide || "right", Math.sin(t * 2.2 + ph) * 0.03, holdingSomething, group.userData.holdHand, 0);
        } else if (pose === "drinking" || pose === "drink") {
          torso.rotation.x = breath;
          applyDrinkingPose(rig, 0.85 + 0.15 * Math.sin(t * 2.8 + ph));
        } else {
          applyAliveIdlePose(rig, t, ph, breath, holdingSomething, hasLookAtLock);
        }
      }
    } else {
      // Legacy fallback when called without evalState
      const enterDir = group.userData.enterFrom === "right" ? 1 : -1;
      const arrive = Math.min(1, p / 0.45);
      const ease = arrive * arrive * (3 - 2 * arrive);
      scaleRoot.position.x = enterDir * (1 - ease) * 2.4;
      if (arrive < 0.99) {
        scaleRoot.rotation.y = enterDir > 0 ? -Math.PI / 2 : Math.PI / 2;
        const s = Math.sin(t * 7.5 + ph);
        const c = Math.cos(t * 7.5 + ph);
        hips.position.y = 0.62 + Math.abs(c) * 0.035;
        leftHip.rotation.x = s * 0.55;
        rightHip.rotation.x = -s * 0.55;
        leftKnee.rotation.x = Math.max(0, -c) * 0.65;
        rightKnee.rotation.x = Math.max(0, c) * 0.65;
        leftShoulder.rotation.x = -s * 0.5;
        rightShoulder.rotation.x = s * 0.5;
      }
    }
  } else if (action === "pick_up" || action === "put_down") {
    const tu = Number.isFinite(evalState?.actionTransferProgress) ? evalState.actionTransferProgress : 0.5;
    const rw = Number.isFinite(evalState?.reachWeight)
      ? evalState.reachWeight
      : p <= tu
        ? smooth01(p / Math.max(0.02, tu))
        : smooth01((1 - p) / Math.max(0.02, 1 - tu));
    const targetPos = evalState?.activeTargetPos;
    const actorY = Number(evalState?.y ?? 0);
    const targetRelY = Array.isArray(targetPos) ? (Number(targetPos[1] ?? 0) - actorY) / Math.max(0.4, bodyHeight) : 0.45;
    const lowFrac = Math.max(0, Math.min(1, (0.65 - targetRelY) / 0.65));
    const highFrac = Math.max(0, Math.min(1, (targetRelY - 0.85) / 0.35));
    const crouchDrop = (0.08 + 0.38 * lowFrac) * (1 - 0.85 * highFrac);
    const leanPitch = (0.52 + 0.56 * lowFrac) * (1 - 0.52 * highFrac);
    const crouchScale = 1 + 1.8 * lowFrac;
    const reachSide = group.userData.holdHand === "left" ? -1 : 1;
    torso.rotation.x = leanPitch * rw;
    torso.rotation.y = -reachSide * 0.38 * rw;
    hips.position.y = 0.62 - crouchDrop * rw;
    leftHip.rotation.x = -0.34 * crouchScale * rw;
    rightHip.rotation.x = -0.34 * crouchScale * rw;
    leftKnee.rotation.x = 0.58 * crouchScale * rw;
    rightKnee.rotation.x = 0.58 * crouchScale * rw;
    // Base arm pose: idle when hand is empty (before pick_up transfer / after put_down transfer),
    // carry pose when holding item (after pick_up transfer / before put_down transfer).
    const showCarryBase = action === "pick_up" ? (p > tu || holdingSomething) : (p <= tu && holdingSomething);
    if (showCarryBase) {
      rightShoulder.rotation.set(-0.98, -0.12, 0.12);
      rightElbow.rotation.set(-0.72, 0, 0);
    } else if (!Array.isArray(targetPos)) {
      rightShoulder.rotation.set(-0.85 * rw, -0.1 * rw, 0.1);
      rightElbow.rotation.set(-0.25 * rw, 0, 0);
    }
  } else if (action === "hold") {
    torso.rotation.x = breath;
    rightShoulder.rotation.set(-1.05, -0.15, 0.12);
    rightElbow.rotation.set(-0.75 + Math.sin(t * 2.5 + ph) * 0.06, 0, 0);
    leftShoulder.rotation.set(0.05, 0, -0.1);
  } else if (action === "drink" || action === "drinking" || (!action && (pose === "drinking" || pose === "drink"))) {
    const sip = action === "drink" || action === "drinking"
      ? Math.sin(Math.min(1, p) * Math.PI)
      : 0.85 + 0.15 * Math.sin(t * 2.8 + ph);
    if (pose === "sitting") {
      hips.position.y = 0.42;
      leftHip.rotation.x = -1.45;
      rightHip.rotation.x = -1.45;
      leftKnee.rotation.x = 1.45;
      rightKnee.rotation.x = 1.45;
    }
    torso.rotation.x = breath;
    applyDrinkingPose(rig, sip);
    leftShoulder.rotation.set(0.05, 0, -0.1);
  } else if (action === "hand_over") {
    const ext = Math.sin(Math.min(1, p) * Math.PI);
    torso.rotation.x = 0.06 * ext;
    rightShoulder.rotation.set(-0.85 - 0.55 * ext, -0.2 * ext, 0.12);
    rightElbow.rotation.set(-0.55 + 0.35 * ext, 0, 0);
    leftShoulder.rotation.set(-0.2 * ext, 0, -0.12);
  } else if (action === "receive") {
    const ext = Math.sin(Math.min(1, p) * Math.PI);
    rightShoulder.rotation.set(-0.85 - 0.45 * ext, 0.15 * ext, 0.1);
    rightElbow.rotation.set(-0.6 + 0.25 * ext, 0, 0);
  } else if (action === "open_door") {
    const reach = Math.sin(Math.min(1, p) * Math.PI);
    rightShoulder.rotation.set(-1.25 * reach - 0.25, -0.18 * reach, 0.14);
    rightElbow.rotation.set(-0.22, 0, 0);
  } else if (action === "stand_up") {
    torso.rotation.x = Math.sin(Math.min(1, p) * Math.PI) * 0.22;
    if (holdingSomething) {
      rightShoulder.rotation.set(-0.98, -0.12, 0.12);
      rightElbow.rotation.set(-0.72, 0, 0);
    }
  } else if (action === "turn_to") {
    applyAliveIdlePose(rig, t, ph, breath, holdingSomething, hasLookAtLock);
  } else if (action === "sit_talk") {
    const gest = Math.sin(t * 4.2 + ph);
    torso.rotation.x = breath;
    head.rotation.set(Math.sin(t * 2.4 + ph) * 0.07, 0, 0);
    rightShoulder.rotation.set(holdingSomething ? -0.95 : -0.72 + gest * 0.2, 0, 0.16);
    rightElbow.rotation.set(holdingSomething ? -0.7 : -0.82 + gest * 0.16, 0, 0);
    leftShoulder.rotation.set(-0.55 - gest * 0.14, 0, -0.14);
    leftElbow.rotation.set(-0.72, 0, 0);
  } else if (action === "look_at") {
    applyAliveIdlePose(rig, t, ph, breath, holdingSomething, true);
  } else if (action === "punch_flurry" || (!action && pose === "punch_flurry")) {
    // Rapid alternating boxing flurry ("huss huss huss!")
    const punch = Math.sin(t * 16.5 + ph);
    const rExt = Math.max(0, punch);
    const lExt = Math.max(0, -punch);
    hips.position.y = 0.58 + Math.abs(punch) * 0.025;
    leftHip.rotation.x = -0.22;
    rightHip.rotation.x = 0.16;
    leftKnee.rotation.x = 0.36;
    rightKnee.rotation.x = 0.24;
    torso.rotation.x = 0.16;
    torso.rotation.y = punch * 0.36;
    head.rotation.set(-0.08, -punch * 0.2, 0);
    rightShoulder.rotation.set(-0.95 - rExt * 0.65, -0.18, 0.18);
    rightElbow.rotation.set(-1.45 + rExt * 1.38, 0, 0);
    leftShoulder.rotation.set(-0.95 - lExt * 0.65, 0.18, -0.18);
    leftElbow.rotation.set(-1.45 + lExt * 1.38, 0, 0);
  } else if (action === "mor_lam_dance" || (!action && pose === "mor_lam_dance")) {
    // Energetic Isaan Mor Lam dance (bouncy knees, joyful swaying torso & raised waving arms)
    const beat = Math.sin(t * 7.8 + ph);
    const bounce = Math.abs(Math.sin(t * 7.8 + ph));
    hips.position.y = 0.55 + bounce * 0.075;
    hips.rotation.z = beat * 0.12;
    leftHip.rotation.x = -0.28 * (1 - bounce);
    rightHip.rotation.x = -0.28 * (1 - bounce);
    leftKnee.rotation.x = 0.48 * (1 - bounce);
    rightKnee.rotation.x = 0.48 * (1 - bounce);
    torso.rotation.y = beat * 0.28;
    torso.rotation.z = -beat * 0.08;
    head.rotation.set(0.04 * bounce, -beat * 0.18, beat * 0.12);
    leftShoulder.rotation.set(-0.35, 0, -1.85 - beat * 0.48);
    rightShoulder.rotation.set(-0.35, 0, 1.85 - beat * 0.48);
    leftElbow.rotation.set(-0.75 + beat * 0.32, 0, -0.25);
    rightElbow.rotation.set(-0.75 - beat * 0.32, 0, 0.25);
  } else if (action === "fon_dance" || (!action && pose === "fon_dance")) {
    // Graceful traditional Isaan/Thai Fon dance (smooth knee dip, alternating high/low curved arms)
    const w = Math.sin(t * 3.1 + ph);
    const w2 = Math.cos(t * 3.1 + ph);
    hips.position.y = 0.57 + w2 * 0.035;
    leftHip.rotation.x = -0.22;
    rightHip.rotation.x = -0.22;
    leftKnee.rotation.x = 0.38;
    rightKnee.rotation.x = 0.38;
    torso.rotation.y = w * 0.22;
    torso.rotation.z = w * 0.06;
    head.rotation.set(0.05, w * 0.16, -w * 0.14);
    const blend = (w + 1) * 0.5;
    leftShoulder.rotation.set(-0.35, 0.15, -1.05 - blend * 1.15);
    leftElbow.rotation.set(-1.1 + blend * 0.48, 0, -0.35);
    rightShoulder.rotation.set(-0.35, -0.15, 2.2 - blend * 1.15);
    rightElbow.rotation.set(-0.62 - blend * 0.48, 0, 0.35);
  } else if (action === "scared" || (!action && pose === "scared")) {
    // Trembling crouched fear pose with defensive arms raised & nervous head glances
    const tremble = Math.sin(t * 34 + ph) * 0.035;
    hips.position.y = 0.53 + Math.abs(tremble) * 0.2;
    leftHip.rotation.x = -0.38;
    rightHip.rotation.x = -0.38;
    leftKnee.rotation.x = 0.62;
    rightKnee.rotation.x = 0.62;
    torso.rotation.x = 0.22;
    torso.rotation.z = tremble;
    head.rotation.set(0.08, Math.sin(t * 4.5 + ph) * 0.42 + tremble, tremble * 1.2);
    leftShoulder.rotation.set(-1.02, 0.36, -0.24 + tremble);
    rightShoulder.rotation.set(-1.02, -0.36, 0.24 - tremble);
    leftElbow.rotation.set(-1.18, 0, 0);
    rightElbow.rotation.set(-1.18, 0, 0);
  } else if (action === "shocked") {
    const shiver = Math.sin(t * 28 + ph) * 0.03;
    hips.position.y = 0.6;
    torso.rotation.x = -0.18;
    head.rotation.set(-0.16, shiver, 0);
    leftShoulder.rotation.set(-0.85, 0.15, -1.95);
    rightShoulder.rotation.set(-0.85, -0.15, 1.95);
    leftElbow.rotation.set(-1.25, 0, 0);
    rightElbow.rotation.set(-1.25, 0, 0);
  } else if (action === "knockback" || action === "fall_down" || (!action && (pose === "knockback" || pose === "fall_down"))) {
    const isActive = action === "knockback" || action === "fall_down";
    const isLaunch = action === "knockback" || pose === "knockback";
    const fallRaw = isActive ? Math.min(1, p / 0.56) : 1;
    const fallT = fallRaw * fallRaw * (3 - 2 * fallRaw);
    const arcU = isActive ? Math.min(1, p / 0.44) : 1;
    const arcY = isActive && arcU < 1 ? Math.sin(arcU * Math.PI) * (isLaunch ? 0.26 : 0.08) : 0;
    const bounceU = isActive && p >= 0.56 && p < 0.78 ? (p - 0.56) / 0.22 : 1;
    const bounceY = bounceU < 1 ? Math.sin(bounceU * Math.PI) * (isLaunch ? 0.07 : 0.03) : 0;
    const impactShake = isActive && p >= 0.52 && p < 0.76 ? Math.sin(t * 58 + ph) * 0.055 * (1 - (p - 0.52) / 0.24) : 0;

    scaleRoot.position.y = arcY + bounceY + 0.06 * fallT;
    scaleRoot.rotation.x = (-Math.PI / 2) * fallT;
    scaleRoot.rotation.z = impactShake + (isLaunch ? 0.06 * fallT : -0.05 * fallT);
    hips.position.y = 0.62 - 0.50 * fallT;
    torso.rotation.x = -0.18 * (1 - 0.5 * fallT);
    head.rotation.set(-0.28 * (1 - 0.45 * fallT), isActive ? impactShake * 2 : Math.sin(t * 2.2 + ph) * 0.1, impactShake);
    leftShoulder.rotation.set(0.18 * fallT, 0, -0.42 * fallT);
    rightShoulder.rotation.set(0.14 * fallT, 0, 0.48 * fallT);
    leftElbow.rotation.set(-0.22 * fallT, 0, 0);
    rightElbow.rotation.set(-0.24 * fallT, 0, 0);
    leftHip.rotation.set(0.06 * fallT, 0, -0.10 * fallT);
    rightHip.rotation.set(0.08 * fallT, 0, 0.12 * fallT);
    leftKnee.rotation.x = 0.12 * fallT;
    rightKnee.rotation.x = 0.10 * fallT;
  } else if (action === "ride_moto" || (!action && pose === "ride_moto")) {
    const vib = Math.sin(t * 28 + ph) * 0.012;
    const steer = Math.sin(t * 2.6 + ph) * 0.06;
    hips.position.y = 0.72 + vib;
    torso.rotation.set(0.32 + vib * 0.5, steer * 0.4, -steer * 0.6);
    head.rotation.set(-0.24, steer * 0.6, steer * 0.3);
    leftHip.rotation.set(-1.05, 0, -0.24);
    rightHip.rotation.set(-1.05, 0, 0.24);
    leftKnee.rotation.x = 1.28;
    rightKnee.rotation.x = 1.28;
    leftShoulder.rotation.set(-1.26, 0.12 + steer * 0.4, -0.18);
    rightShoulder.rotation.set(-1.26, -0.12 + steer * 0.4, 0.18);
    leftElbow.rotation.set(-0.42, 0, 0);
    rightElbow.rotation.set(-0.42, 0, 0);
  } else if (action === "drive_car" || (!action && pose === "drive_car")) {
    const vib = Math.sin(t * 22 + ph) * 0.008;
    const steer = Math.sin(t * 2.2 + ph) * 0.14;
    hips.position.y = 0.42 + vib;
    torso.rotation.set(0.06, steer * 0.2, 0);
    head.rotation.set(-0.04, steer * 0.35, 0);
    leftHip.rotation.set(-1.42, 0, -0.06);
    rightHip.rotation.set(-1.42, 0, 0.06);
    leftKnee.rotation.x = 1.38;
    rightKnee.rotation.x = 1.38;
    leftShoulder.rotation.set(-1.12 - steer * 0.16, 0.18, -0.1);
    rightShoulder.rotation.set(-1.12 + steer * 0.16, -0.18, 0.1);
    leftElbow.rotation.set(-0.58, 0, 0);
    rightElbow.rotation.set(-0.58, 0, 0);
  } else if (action === "zombie_walk" || (!action && pose === "zombie_walk")) {
    const moving = evalState ? evalState.isWalking : true;
    const phase = (evalState && moving)
      ? (evalState.strideDist / (0.32 * bodyHeight)) * Math.PI
      : t * 3.4 + ph;
    const lurch = Math.sin(phase);
    const step = Math.max(0, lurch);
    hips.position.y = 0.56 + Math.abs(lurch) * 0.03;
    hips.rotation.z = lurch * 0.09;
    torso.rotation.set(0.28 + Math.abs(lurch) * 0.06, lurch * 0.13, lurch * 0.15);
    head.rotation.set(0.16, -lurch * 0.18, 0.22 + lurch * 0.1);
    leftShoulder.rotation.set(-1.38 + lurch * 0.08, 0.06, -0.18);
    rightShoulder.rotation.set(-1.44 - lurch * 0.08, -0.06, 0.18);
    leftElbow.rotation.set(-0.28 + lurch * 0.06, 0, 0);
    rightElbow.rotation.set(-0.24 - lurch * 0.06, 0, 0);
    // Dragging uneven zombie gait: left leg steps forward while right leg drags stiffly behind
    leftHip.rotation.x = step * 0.48 - 0.08;
    leftKnee.rotation.x = step * 0.38;
    rightHip.rotation.x = -0.22 - lurch * 0.2;
    rightKnee.rotation.x = 0.14 + Math.max(0, -lurch) * 0.2;
  } else if (action === "sneak" || (!action && pose === "sneak")) {
    const moving = evalState ? evalState.isWalking : true;
    const phase = (evalState && moving)
      ? (evalState.strideDist / (0.28 * bodyHeight)) * Math.PI
      : t * 4.2 + ph;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    hips.position.y = 0.48 + Math.abs(s) * 0.025;
    torso.rotation.set(0.36, s * 0.1, 0);
    head.rotation.set(-0.2, Math.sin(t * 2.6 + ph) * 0.28, 0);
    leftHip.rotation.x = -0.45 + s * 0.42;
    rightHip.rotation.x = -0.45 - s * 0.42;
    leftKnee.rotation.x = 0.78 + Math.max(0, -c) * 0.36;
    rightKnee.rotation.x = 0.78 + Math.max(0, c) * 0.36;
    leftShoulder.rotation.set(-0.55 - s * 0.12, 0.26, -0.24);
    rightShoulder.rotation.set(holdingSomething ? -0.88 : -0.55 + s * 0.12, -0.26, 0.24);
    leftElbow.rotation.set(-1.35, 0, 0.2);
    rightElbow.rotation.set(holdingSomething ? -0.92 : -1.35, 0, -0.2);
  } else if (action === "drop_spill") {
    if (p < 0.15) {
      const slip = p / 0.15;
      torso.rotation.x = 0.08 * slip;
      rightShoulder.rotation.set(-0.88 + slip * 0.2, -0.1, 0.16);
      rightElbow.rotation.set(-0.62 + slip * 0.36, 0, 0);
    } else {
      const rp = Math.min(1, (p - 0.15) / 0.85);
      const jerk = Math.sin(Math.min(1, rp / 0.35) * Math.PI * 0.5) * (1 - Math.max(0, rp - 0.65) * 0.45);
      const shiver = Math.sin(t * 24 + ph) * 0.04 * jerk;
      hips.position.y = 0.62 - Math.sin(rp * Math.PI) * 0.045;
      torso.rotation.set(-0.22 * jerk, 0, shiver);
      head.rotation.set(-0.18 * jerk, shiver * 1.4, 0.06 * jerk);
      rightShoulder.rotation.set(-0.92 - 0.36 * jerk, -0.16 * jerk, 0.56 * jerk);
      rightElbow.rotation.set(-0.42 - 0.56 * jerk, 0, 0);
      leftShoulder.rotation.set(-0.84 * jerk, 0.16 * jerk, -0.54 * jerk);
      leftElbow.rotation.set(-0.88 * jerk, 0, 0);
    }
  } else if (action === "throw_at") {
    if (p < 0.35) {
      const wind = Math.sin((p / 0.35) * Math.PI * 0.5);
      torso.rotation.set(-0.14 * wind, -0.52 * wind, 0);
      head.rotation.set(0.04 * wind, 0.42 * wind, 0);
      rightShoulder.rotation.set(-2.35 * wind - 0.25, 0.35 * wind, 0.45 * wind);
      rightElbow.rotation.set(-1.25 * wind - 0.1, 0, 0);
      leftShoulder.rotation.set(-0.95 * wind, 0.2 * wind, -0.22);
      leftElbow.rotation.set(-0.35 * wind, 0, 0);
      leftHip.rotation.x = -0.18 * wind;
      leftKnee.rotation.x = 0.28 * wind;
      rightHip.rotation.x = 0.24 * wind;
    } else {
      const snapU = Math.min(1, (p - 0.35) / 0.24);
      const snap = snapU * snapU * (3 - 2 * snapU);
      const recover = Math.max(0, (p - 0.68) / 0.32);
      const follow = 1 - recover * 0.45;
      torso.rotation.set((-0.14 + 0.42 * snap) * follow, (-0.52 + 1.02 * snap) * follow, 0);
      head.rotation.set(0.04, (0.42 - 0.65 * snap) * follow, 0);
      rightShoulder.rotation.set(-2.6 + 2.15 * snap + recover * 0.15, (0.35 - 0.65 * snap) * follow, (0.45 - 0.3 * snap) * follow);
      rightElbow.rotation.set(-1.35 + 1.2 * snap - recover * 0.25, 0, 0);
      leftShoulder.rotation.set(-0.95 + 0.85 * snap, 0.2 * (1 - snap), -0.22);
      leftHip.rotation.x = -0.18 - 0.14 * snap * follow;
      leftKnee.rotation.x = 0.28 + 0.2 * snap * follow;
      rightHip.rotation.x = 0.24 * (1 - snap);
    }
  } else if (action === "sword_clash") {
    // Lunge weight comes from interactions.js (actors physically drive toward each other);
    // fall back to the same envelope when animated without an evaluated state.
    const lunge = evalState && evalState.lunge !== undefined
      ? Math.max(0, Math.min(1, Number(evalState.lunge) || 0))
      : swordLungeEnvelope(p);
    // Fencing lunge stance: front knee drives forward, rear leg extends behind
    hips.position.y = 0.56 - 0.06 * lunge;
    leftHip.rotation.x = -0.28 - 0.62 * lunge;
    leftKnee.rotation.x = 0.44 + 0.3 * lunge;
    rightHip.rotation.x = 0.22 + 0.42 * lunge;
    rightKnee.rotation.x = 0.28 - 0.16 * lunge;
    leftShoulder.rotation.set(-0.52 + 0.18 * lunge, 0.24, -0.36 - 0.26 * lunge);
    leftElbow.rotation.set(-0.86 + 0.32 * lunge, 0, 0);
    const sm = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
    // Blade direction in the arm's sagittal plane: (up, forward) = (cos a, sin a)
    const GUARD = 0.9;
    const RAISED = -0.55;
    const THRUST = 1.3;
    if (p < 0.26) {
      const wind = Math.sin((p / 0.26) * Math.PI * 0.5);
      torso.rotation.set(-0.12 * wind, -0.36 * wind, 0);
      rightShoulder.rotation.set(-0.95 - 1.48 * wind, -0.25 * wind, 0.48 * wind);
      rightElbow.rotation.set(-0.65 + 0.2 * wind, 0, 0);
      swordBladeAngle = GUARD + (RAISED - GUARD) * wind;
    } else if (p < 0.38) {
      // Descending diagonal strike that ends with the arm fully extended toward the opponent
      const slash = sm((p - 0.26) / 0.12);
      torso.rotation.set(-0.12 + 0.36 * slash, -0.36 + 0.5 * slash, 0);
      rightShoulder.rotation.set(-2.43 + 0.81 * slash, -0.25 + 0.25 * slash, 0.48 - 0.7 * slash);
      rightElbow.rotation.set(-0.45 + 0.33 * slash, 0, 0);
      swordBladeAngle = RAISED + (THRUST - RAISED) * slash;
    } else if (p < 0.72) {
      // Bind: arms locked straight, blades pressed tip-to-tip with a grinding tremor
      const bindU = (p - 0.38) / 0.34;
      const vib = Math.sin(t * 46 + ph) * 0.035 * (1 - bindU * 0.5) + Math.sin(bindU * 30) * Math.exp(-bindU * 6) * 0.06;
      torso.rotation.set(0.24 + vib * 0.4, 0.14 + vib * 0.5, vib * 0.3);
      head.rotation.set(-0.08, 0, 0);
      rightShoulder.rotation.set(-1.62 + vib, 0, -0.22);
      rightElbow.rotation.set(-0.12, 0, 0);
      swordBladeAngle = THRUST + vib * 0.5;
    } else {
      const recU = sm((p - 0.72) / 0.28);
      torso.rotation.set(0.24 * (1 - recU) + 0.08 * recU, 0.14 * (1 - recU), 0);
      rightShoulder.rotation.set(-1.62 + 0.67 * recU, 0, -0.22 + 0.3 * recU);
      rightElbow.rotation.set(-0.12 - 0.53 * recU, 0, 0);
      swordBladeAngle = THRUST + (GUARD - THRUST) * recU;
    }
  } else if (action === "splash_throw") {
    // Arm sweeps forward splashing liquid from held cup (cup stays in hand!)
    if (p < 0.28) {
      const wind = Math.sin((p / 0.28) * Math.PI * 0.5);
      torso.rotation.set(-0.08 * wind, -0.36 * wind, 0);
      head.rotation.set(0.03 * wind, 0.28 * wind, 0);
      rightShoulder.rotation.set(-0.55 - 0.65 * wind, 0.34 * wind, 0.42 * wind);
      rightElbow.rotation.set(-1.18 - 0.18 * wind, 0, 0);
      leftShoulder.rotation.set(-0.35 * wind, 0.12 * wind, -0.2 * wind);
      leftElbow.rotation.set(-0.45 * wind, 0, 0);
    } else if (p < 0.65) {
      const whip = smooth01((p - 0.28) / 0.24);
      torso.rotation.set(-0.08 + 0.36 * whip, -0.36 + 0.78 * whip, 0);
      head.rotation.set(0.03, 0.28 - 0.32 * whip, 0);
      rightShoulder.rotation.set(-1.20 - 0.42 * whip, 0.34 - 0.62 * whip, 0.42 - 0.32 * whip);
      rightElbow.rotation.set(-1.36 + 1.14 * whip, 0, 0);
      leftShoulder.rotation.set(-0.35 + 0.55 * whip, 0.12 * (1 - whip), -0.24);
      leftElbow.rotation.set(-0.45, 0, 0);
      leftHip.rotation.x = -0.18 * whip;
      leftKnee.rotation.x = 0.26 * whip;
      rightHip.rotation.x = 0.18 * whip;
    } else {
      const rec = smooth01((p - 0.65) / 0.35);
      torso.rotation.set(0.28 * (1 - rec) + breath * rec, 0.42 * (1 - rec), 0);
      head.rotation.set(0, -0.04 * (1 - rec), 0);
      rightShoulder.rotation.set(-1.62 + 0.64 * rec, -0.28 + 0.16 * rec, 0.1 + 0.02 * rec);
      rightElbow.rotation.set(-0.22 - 0.5 * rec, 0, 0);
      leftShoulder.rotation.set(0.2 * (1 - rec), 0, -0.24 + 0.15 * rec);
      leftElbow.rotation.set(-0.45 + 0.31 * rec, 0, 0);
      leftHip.rotation.x = -0.18 * (1 - rec);
      leftKnee.rotation.x = 0.26 * (1 - rec);
      rightHip.rotation.x = 0.18 * (1 - rec);
    }
  } else if (action === "staff_strike") {
    // Heavy overhead/diagonal strike with wooden_staff / thai_sword / frying_pan
    const GUARD = 0.48;
    const RAISED = -0.68;
    const STRIKE = 1.72;
    if (p < 0.35) {
      const wind = Math.sin((p / 0.35) * Math.PI * 0.5);
      hips.position.y = 0.62 - 0.02 * wind;
      torso.rotation.set(-0.18 * wind, -0.45 * wind, -0.12 * wind);
      head.rotation.set(-0.08 * wind, 0.32 * wind, 0);
      rightShoulder.rotation.set(-0.95 - 1.65 * wind, -0.25 * wind, 0.55 * wind);
      rightElbow.rotation.set(-0.65 + 0.25 * wind, 0, 0);
      leftShoulder.rotation.set(-1.15 * wind, 0.35 * wind, -0.25 * wind);
      leftElbow.rotation.set(-0.75 * wind, 0, 0);
      leftHip.rotation.x = -0.2 * wind;
      leftKnee.rotation.x = 0.3 * wind;
      rightHip.rotation.x = 0.25 * wind;
      strikeWeaponAngle = GUARD + (RAISED - GUARD) * wind;
    } else if (p < 0.5) {
      const chop = smooth01((p - 0.35) / 0.11);
      hips.position.y = 0.6 - 0.08 * chop;
      torso.rotation.set(-0.18 + 0.52 * chop, -0.45 + 0.85 * chop, -0.12 + 0.28 * chop);
      head.rotation.set(-0.08 + 0.16 * chop, 0.32 - 0.36 * chop, 0);
      rightShoulder.rotation.set(-2.6 + 1.25 * chop, -0.25 + 0.32 * chop, 0.55 - 0.82 * chop);
      rightElbow.rotation.set(-0.4 + 0.26 * chop, 0, 0);
      leftShoulder.rotation.set(-1.15 + 0.35 * chop, 0.35 - 0.1 * chop, -0.25 - 0.15 * chop);
      leftElbow.rotation.set(-0.75 - 0.1 * chop, 0, 0);
      leftHip.rotation.x = -0.2 - 0.42 * chop;
      leftKnee.rotation.x = 0.3 + 0.45 * chop;
      rightHip.rotation.x = 0.25 + 0.2 * chop;
      strikeWeaponAngle = RAISED + (STRIKE - RAISED) * chop;
    } else if (p < 0.72) {
      const impU = (p - 0.5) / 0.22;
      const vib = Math.sin(t * 48 + ph) * 0.04 * (1 - impU);
      hips.position.y = 0.52;
      torso.rotation.set(0.34 + vib * 0.4, 0.4 + vib * 0.5, 0.16 + vib * 0.3);
      head.rotation.set(0.08, -0.04, 0);
      rightShoulder.rotation.set(-1.35 + vib, 0.07, -0.27);
      rightElbow.rotation.set(-0.14, 0, 0);
      leftShoulder.rotation.set(-0.8, 0.25, -0.4);
      leftElbow.rotation.set(-0.85, 0, 0);
      leftHip.rotation.x = -0.62;
      leftKnee.rotation.x = 0.75;
      rightHip.rotation.x = 0.45;
      strikeWeaponAngle = STRIKE + vib * 0.45;
    } else {
      const rec = smooth01((p - 0.72) / 0.28);
      hips.position.y = 0.52 + 0.1 * rec;
      torso.rotation.set(0.34 * (1 - rec) + 0.06 * rec, 0.4 * (1 - rec), 0.16 * (1 - rec));
      rightShoulder.rotation.set(-1.35 + 0.4 * rec, 0.07 * (1 - rec), -0.27 + 0.36 * rec);
      rightElbow.rotation.set(-0.14 - 0.51 * rec, 0, 0);
      leftShoulder.rotation.set(-0.8 * (1 - rec), 0.25 * (1 - rec), -0.4 + 0.3 * rec);
      leftElbow.rotation.set(-0.85 + 0.71 * rec, 0, 0);
      leftHip.rotation.x = -0.62 * (1 - rec);
      leftKnee.rotation.x = 0.75 * (1 - rec);
      rightHip.rotation.x = 0.45 * (1 - rec);
      strikeWeaponAngle = STRIKE + (GUARD - STRIKE) * rec;
    }
  } else if (action === "carry_backpack" || (!action && pose === "carry_backpack")) {
    if (evalState?.isWalking) {
      const stridePhase = evalState.strideDist / (0.36 * bodyHeight);
      const s = Math.sin(stridePhase * Math.PI);
      const c = Math.cos(stridePhase * Math.PI);
      hips.position.y = 0.62 + Math.abs(s) * 0.035;
      torso.rotation.set(0.08, s * 0.06, 0);
      leftHip.rotation.x = s * 0.58;
      rightHip.rotation.x = -s * 0.58;
      leftKnee.rotation.x = Math.max(0, -c) * 0.62;
      rightKnee.rotation.x = Math.max(0, c) * 0.62;
      applyCarryBackpackArms(rig, Math.sin(stridePhase * Math.PI * 2) * 0.04);
    } else {
      torso.rotation.x = 0.06 + breath;
      head.rotation.set(0, Math.sin(t * 0.9 + ph) * 0.08, 0);
      applyCarryBackpackArms(rig, Math.sin(t * 2.4 + ph) * 0.03);
    }
  } else if (action === "lift_heavy" || (!action && pose === "lift_heavy")) {
    const u = action === "lift_heavy" ? p : 1;
    if (u < 0.35) {
      const crouch = smooth01(u / 0.35);
      hips.position.y = 0.62 - 0.24 * crouch;
      leftHip.rotation.set(-0.85 * crouch, 0, -0.14 * crouch);
      rightHip.rotation.set(-0.85 * crouch, 0, 0.14 * crouch);
      leftKnee.rotation.x = 1.38 * crouch;
      rightKnee.rotation.x = 1.38 * crouch;
      torso.rotation.x = 0.44 * crouch;
      head.rotation.x = -0.22 * crouch;
      leftShoulder.rotation.set(-0.95 * crouch, 0.18 * crouch, -0.14);
      rightShoulder.rotation.set(-0.95 * crouch, -0.18 * crouch, 0.14);
      leftElbow.rotation.set(-0.35 * crouch, 0, 0);
      rightElbow.rotation.set(-0.35 * crouch, 0, 0);
    } else if (u < 0.75) {
      const lift = smooth01((u - 0.35) / 0.4);
      const strain = Math.sin(t * 28 + ph) * 0.025 * Math.sin(lift * Math.PI);
      hips.position.y = 0.38 + 0.22 * lift;
      leftHip.rotation.set(-0.85 + 0.63 * lift, 0, -0.14);
      rightHip.rotation.set(-0.85 + 0.63 * lift, 0, 0.14);
      leftKnee.rotation.x = 1.38 - 0.98 * lift;
      rightKnee.rotation.x = 1.38 - 0.98 * lift;
      torso.rotation.set(0.44 - 0.56 * lift, strain, strain * 0.6);
      head.rotation.set(-0.22 + 0.14 * lift, 0, strain);
      leftShoulder.rotation.set(-0.95 - 0.25 * lift, 0.18 + 0.1 * lift, -0.14 + strain);
      rightShoulder.rotation.set(-0.95 - 0.25 * lift, -0.18 - 0.1 * lift, 0.14 - strain);
      leftElbow.rotation.set(-0.35 - 0.85 * lift, 0, 0);
      rightElbow.rotation.set(-0.35 - 0.85 * lift, 0, 0);
    } else {
      const heft = Math.sin(t * 3.8 + ph) * 0.02;
      const tremor = Math.sin(t * 22 + ph) * 0.01;
      hips.position.y = 0.6 + heft * 0.4;
      leftHip.rotation.set(-0.22, 0, -0.14);
      rightHip.rotation.set(-0.22, 0, 0.14);
      leftKnee.rotation.x = 0.4;
      rightKnee.rotation.x = 0.4;
      torso.rotation.set(-0.12 + heft, 0, tremor);
      head.rotation.set(-0.08 + heft * 0.5, 0, 0);
      leftShoulder.rotation.set(-1.2 + heft, 0.28, -0.14);
      rightShoulder.rotation.set(-1.2 + heft, -0.28, 0.14);
      leftElbow.rotation.set(-1.2, 0, 0);
      rightElbow.rotation.set(-1.2, 0, 0);
    }
  } else if (action === "hold_hands" || (!action && pose === "hold_hands")) {
    const holdSide = evalState?.holdHandSide || "right";
    if (evalState?.isWalking) {
      const stridePhase = evalState.strideDist / (0.36 * bodyHeight);
      const s = Math.sin(stridePhase * Math.PI);
      const c = Math.cos(stridePhase * Math.PI);
      hips.position.y = 0.62 + Math.abs(s) * 0.035;
      torso.rotation.y = s * 0.06;
      leftHip.rotation.x = s * 0.56;
      rightHip.rotation.x = -s * 0.56;
      leftKnee.rotation.x = Math.max(0, -c) * 0.6;
      rightKnee.rotation.x = Math.max(0, c) * 0.6;
      applyHoldHandsArms(rig, holdSide, s * 0.08, holdingSomething, group.userData.holdHand, -s * 0.45);
    } else {
      torso.rotation.x = breath;
      applyHoldHandsArms(rig, holdSide, Math.sin(t * 2.2 + ph) * 0.03, holdingSomething, group.userData.holdHand, 0);
    }
  } else if (action === "drag_actor") {
    const tug = Math.sin(t * 5.2 + ph) * 0.05;
    if (evalState?.isWalking) {
      const stridePhase = evalState.strideDist / (0.32 * bodyHeight);
      const s = Math.sin(stridePhase * Math.PI);
      const c = Math.cos(stridePhase * Math.PI);
      hips.position.y = 0.56 + Math.abs(s) * 0.03;
      torso.rotation.set(0.36, -0.22 + s * 0.08, 0.05);
      head.rotation.set(-0.14, 0.25, 0);
      leftHip.rotation.x = -0.15 + s * 0.52;
      rightHip.rotation.x = -0.15 - s * 0.52;
      leftKnee.rotation.x = 0.36 + Math.max(0, -c) * 0.55;
      rightKnee.rotation.x = 0.36 + Math.max(0, c) * 0.55;
      rightShoulder.rotation.set(0.68 + s * 0.1, -0.2, 0.24);
      rightElbow.rotation.set(-0.42, 0, 0);
      leftShoulder.rotation.set(-0.55 - s * 0.28, 0.12, -0.18);
      leftElbow.rotation.set(-0.92, 0, 0);
    } else {
      hips.position.y = 0.56 + Math.abs(tug) * 0.2;
      torso.rotation.set(0.36 + tug, -0.24, 0.06);
      head.rotation.set(-0.14, 0.28, 0);
      leftHip.rotation.x = -0.35;
      leftKnee.rotation.x = 0.55;
      rightHip.rotation.x = 0.28;
      rightKnee.rotation.x = 0.22;
      rightShoulder.rotation.set(0.65 + tug * 1.4, -0.22, 0.24);
      rightElbow.rotation.set(-0.45, 0, 0);
      leftShoulder.rotation.set(-0.55 - tug, 0.12, -0.18);
      leftElbow.rotation.set(-0.95, 0, 0);
    }
  } else if (action === "dragged" || (!action && pose === "dragged")) {
    const moving = evalState ? evalState.strideDist > 0.01 : action === "dragged";
    const phase = evalState?.strideDist
      ? (evalState.strideDist / (0.28 * bodyHeight)) * Math.PI
      : t * 6.5 + ph;
    const stumble = moving ? Math.sin(phase) : Math.sin(t * 3.4 + ph) * 0.25;
    hips.position.y = 0.52 + Math.abs(stumble) * 0.025;
    torso.rotation.set(-0.32, stumble * 0.14, stumble * 0.06);
    head.rotation.set(0.14, Math.sin(t * 7 + ph) * 0.16, -0.08);
    rightShoulder.rotation.set(-1.35, -0.15, 0.18);
    rightElbow.rotation.set(-0.22, 0, 0);
    leftShoulder.rotation.set(-0.55, 0.1, -0.48 + stumble * 0.18);
    leftElbow.rotation.set(-0.85, 0, 0);
    leftHip.rotation.x = -0.38 + stumble * 0.28;
    rightHip.rotation.x = -0.45 - stumble * 0.24;
    leftKnee.rotation.x = 0.42 + Math.max(0, -stumble) * 0.36;
    rightKnee.rotation.x = 0.36 + Math.max(0, stumble) * 0.36;
  } else if (action === "shove") {
    if (p < 0.25) {
      const wind = Math.sin((p / 0.25) * Math.PI * 0.5);
      torso.rotation.x = -0.14 * wind;
      leftShoulder.rotation.set(-0.75 * wind, 0.15 * wind, -0.25 * wind);
      rightShoulder.rotation.set(-0.75 * wind, -0.15 * wind, 0.25 * wind);
      leftElbow.rotation.set(-1.55 * wind, 0, 0);
      rightElbow.rotation.set(-1.55 * wind, 0, 0);
    } else if (p < 0.6) {
      const thrust = smooth01((p - 0.25) / 0.18);
      hips.position.y = 0.62 - 0.04 * thrust;
      torso.rotation.x = -0.14 + 0.42 * thrust;
      head.rotation.x = -0.08 * thrust;
      leftHip.rotation.x = -0.34 * thrust;
      leftKnee.rotation.x = 0.48 * thrust;
      rightHip.rotation.x = 0.28 * thrust;
      rightKnee.rotation.x = 0.12 * thrust;
      leftShoulder.rotation.set(-0.75 - 0.85 * thrust, 0.15 - 0.12 * thrust, -0.25 + 0.18 * thrust);
      rightShoulder.rotation.set(-0.75 - 0.85 * thrust, -0.15 + 0.12 * thrust, 0.25 - 0.18 * thrust);
      leftElbow.rotation.set(-1.55 + 1.47 * thrust, 0, 0);
      rightElbow.rotation.set(-1.55 + 1.47 * thrust, 0, 0);
    } else {
      const rec = smooth01((p - 0.6) / 0.4);
      hips.position.y = 0.58 + 0.04 * rec;
      torso.rotation.x = 0.28 * (1 - rec) + breath * rec;
      leftHip.rotation.x = -0.34 * (1 - rec);
      leftKnee.rotation.x = 0.48 * (1 - rec);
      rightHip.rotation.x = 0.28 * (1 - rec);
      rightKnee.rotation.x = 0.12 * (1 - rec);
      leftShoulder.rotation.set(-1.6 * (1 - rec), 0.03 * (1 - rec), -0.07 - 0.02 * rec);
      rightShoulder.rotation.set(-1.6 * (1 - rec), -0.03 * (1 - rec), 0.07 + 0.02 * rec);
      leftElbow.rotation.set(-0.08 - 0.06 * rec, 0, 0);
      rightElbow.rotation.set(-0.08 - 0.06 * rec, 0, 0);
    }
  } else if (action === "pushed" || (!action && pose === "pushed")) {
    const u = action === "pushed" ? p : 0.55;
    const settle = action === "pushed" ? smooth01((u - 0.78) / 0.22) : 0;
    const jolt = Math.sin(Math.min(1, u / 0.35) * Math.PI * 0.5) * (1 - settle);
    const step = Math.sin(u * Math.PI * 2.5) * (1 - u * 0.4) * (1 - settle);
    hips.position.y = 0.62 - 0.06 * jolt;
    scaleRoot.rotation.x = -0.18 * jolt;
    torso.rotation.set(-0.28 * jolt, step * 0.16, step * 0.08);
    head.rotation.set(-0.24 * jolt, -step * 0.18, 0);
    leftShoulder.rotation.set(-0.95 * jolt, 0.2, -0.85 * jolt - 0.1);
    rightShoulder.rotation.set(-0.95 * jolt, -0.2, 0.85 * jolt + 0.1);
    leftElbow.rotation.set(-0.65 * jolt, 0, 0);
    rightElbow.rotation.set(-0.65 * jolt, 0, 0);
    leftHip.rotation.x = -0.32 * jolt + step * 0.35;
    rightHip.rotation.x = -0.15 * jolt - step * 0.35;
    leftKnee.rotation.x = 0.42 * jolt + Math.max(0, step) * 0.25;
    rightKnee.rotation.x = 0.38 * jolt + Math.max(0, -step) * 0.25;
  } else if (action === "hit_launch" || (!action && pose === "hit_launch")) {
    const isActive = action === "hit_launch";
    const u = isActive ? p : 1;
    const tiltU = smooth01(Math.min(1, u / 0.85));
    const airborne = isActive ? Math.sin(u * Math.PI) : 0;
    const impactShake = isActive && u >= 0.84 && u < 0.98
      ? Math.sin(t * 54 + ph) * 0.045 * (1 - (u - 0.84) / 0.14)
      : 0;
    if (!evalState && isActive) {
      scaleRoot.position.y = 4 * 0.85 * u * (1 - u);
    }
    scaleRoot.rotation.x = -1.48 * tiltU;
    scaleRoot.rotation.z = impactShake + 0.07 * tiltU;
    hips.position.y = 0.62 - 0.42 * tiltU;
    torso.rotation.set(-0.26 * airborne - 0.12 * tiltU, 0, impactShake);
    head.rotation.set(-0.34 * tiltU, impactShake * 1.6, 0.06 * tiltU);
    leftShoulder.rotation.set(-1.35 * tiltU - 0.35 * airborne, 0.18 * tiltU, -0.88 * tiltU - 0.35 * airborne);
    rightShoulder.rotation.set(-1.28 * tiltU - 0.35 * airborne, -0.18 * tiltU, 0.88 * tiltU + 0.35 * airborne);
    leftElbow.rotation.set(-0.52 * tiltU, 0, 0);
    rightElbow.rotation.set(-0.58 * tiltU, 0, 0);
    leftHip.rotation.set(-0.36 * tiltU - 0.38 * airborne, 0, -0.16 * tiltU);
    rightHip.rotation.set(-0.24 * tiltU + 0.25 * airborne, 0, 0.18 * tiltU);
    leftKnee.rotation.x = 0.44 * tiltU + 0.48 * airborne;
    rightKnee.rotation.x = 0.32 * tiltU + 0.28 * airborne;
  } else if (action === "cast_spell") {
    const ramp = Math.sin(Math.min(1, p / 0.24) * Math.PI * 0.5);
    const fade = p > 0.85 ? 1 - (p - 0.85) / 0.15 : 1;
    const ch = ramp * (0.4 + 0.6 * fade);
    const tremor = Math.sin(t * 26 + ph) * 0.05 * ch;
    const hover = (0.5 + 0.5 * Math.sin(t * 7.5 + ph)) * ch;
    hips.position.y = 0.62 + hover * 0.04;
    torso.rotation.set(-0.1 * ch, tremor * 0.5, tremor * 0.4);
    head.rotation.set(-0.14 * ch, tremor * 0.8, 0);
    leftShoulder.rotation.set(-1.38 * ch + tremor, 0.26 * ch, -0.22 * ch);
    rightShoulder.rotation.set(-1.56 * ch - tremor, -0.18 * ch, 0.26 * ch);
    leftElbow.rotation.set(-0.46 + tremor * 1.1, 0, 0);
    rightElbow.rotation.set(-0.34 - tremor * 0.9, 0, 0);
    if (rig.THREE) {
      if (!rig.castGlow) {
        const gMat = new rig.THREE.MeshBasicMaterial({
          color: 0xfde047, transparent: true, opacity: 0.65, depthWrite: false,
        });
        const lOrb = new rig.THREE.Mesh(sphGeo(rig.THREE, 0.065, 10, 8), gMat);
        const rOrb = new rig.THREE.Mesh(sphGeo(rig.THREE, 0.065, 10, 8), gMat);
        lOrb.name = "cast-aura-l";
        rOrb.name = "cast-aura-r";
        rig.leftHandSocket.add(lOrb);
        rig.rightHandSocket.add(rOrb);
        rig.castGlow = {
          lOrb, rOrb, mat: gMat,
          set visible(v) { lOrb.visible = v; rOrb.visible = v; },
        };
      }
      const s = 0.65 + 0.45 * ch + Math.sin(t * 14 + ph) * 0.15;
      rig.castGlow.lOrb.scale.setScalar(s);
      rig.castGlow.rOrb.scale.setScalar(s);
      rig.castGlow.mat.opacity = 0.55 * ch;
      rig.castGlow.visible = ch > 0.05;
    }
  } else if (runStep) {
    const { effort } = runMotion;
    const s = Math.sin(runStep.angle) * effort;
    const c = Math.cos(runStep.angle);
    const pump = s * 0.88;
    hips.position.y = 0.62 + 0.028 * effort + Math.abs(s) * 0.025;
    torso.rotation.x = 0.22 * effort;
    torso.rotation.y = s * 0.14;
    head.rotation.x = -0.14 * effort;
    leftHip.rotation.x = pump;
    rightHip.rotation.x = -pump;
    leftKnee.rotation.x = (0.22 + Math.max(0, -c) * 0.95) * effort;
    rightKnee.rotation.x = (0.22 + Math.max(0, c) * 0.95) * effort;
    leftShoulder.rotation.set(-pump, 0, -0.08 - 0.06 * effort);
    rightShoulder.rotation.set(holdingSomething ? -1.05 + s * 0.25 : pump, 0, 0.08 + 0.06 * effort);
    leftElbow.rotation.set(-0.08 - (1.07 + Math.max(0, -s) * 0.25) * effort, 0, 0);
    rightElbow.rotation.set(holdingSomething ? -0.85 : -0.08 - (1.07 + Math.max(0, s) * 0.25) * effort, 0, 0);
    if (pose === "carry_backpack") {
      applyCarryBackpackArms(rig, Math.sin(runStep.angle * 2) * 0.04 * effort);
    }
  } else {
    // 2. Standard poses
    switch (pose) {
      case "pointing":
        torso.rotation.y = -0.16;
        head.rotation.set(0, 0.22, 0.03);
        rightShoulder.rotation.set(-1.45, 0, 0.25);
        rightElbow.rotation.set(-0.05, 0, 0);
        break;
      case "thinking":
        head.rotation.set(0.12, -0.14, 0.1);
        rightShoulder.rotation.set(-0.6, 0, 0.45);
        rightElbow.rotation.set(-1.9, 0, 0);
        leftShoulder.rotation.set(-0.35, 0, -0.55);
        leftElbow.rotation.set(-1.3, 0, 0);
        break;
      case "shocked": {
        const shiver = Math.sin(t * 28 + ph) * 0.03;
        hips.position.y = 0.6;
        torso.rotation.x = -0.18;
        head.rotation.set(-0.16, shiver, 0);
        leftShoulder.rotation.set(-0.85, 0.15, -1.95);
        rightShoulder.rotation.set(-0.85, -0.15, 1.95);
        leftElbow.rotation.set(-1.25, 0, 0);
        rightElbow.rotation.set(-1.25, 0, 0);
        break;
      }
      case "walking": {
        const s = Math.sin(t * 5.8 + ph);
        const c = Math.cos(t * 5.8 + ph);
        hips.position.y = 0.62 + Math.abs(c) * 0.03;
        torso.rotation.y = s * 0.08;
        leftHip.rotation.x = s * 0.5;
        rightHip.rotation.x = -s * 0.5;
        leftKnee.rotation.x = Math.max(0, -c) * 0.65;
        rightKnee.rotation.x = Math.max(0, c) * 0.65;
        leftShoulder.rotation.x = -s * 0.45;
        rightShoulder.rotation.x = s * 0.45;
        break;
      }
      case "sitting":
        hips.position.y = 0.42;
        leftHip.rotation.x = -1.45;
        rightHip.rotation.x = -1.45;
        leftKnee.rotation.x = 1.45;
        rightKnee.rotation.x = 1.45;
        leftShoulder.rotation.set(-0.4, 0, -0.1);
        rightShoulder.rotation.set(-0.4, 0, 0.1);
        leftElbow.rotation.set(-0.7, 0, 0);
        rightElbow.rotation.set(-0.7, 0, 0);
        torso.rotation.x = breath;
        break;
      case "waving": {
        const w = Math.sin(t * 7.2 + ph);
        head.rotation.set(0, 0, 0.06);
        rightShoulder.rotation.set(0, 0, 2.55);
        rightElbow.rotation.set(0, 0, 0.35 + w * 0.35);
        break;
      }
      case "cheering": {
        const b = Math.abs(Math.sin(t * 4.8 + ph));
        hips.position.y = 0.62 + b * 0.06;
        head.rotation.x = -0.1;
        leftShoulder.rotation.set(0, 0, -2.6 - b * 0.15);
        rightShoulder.rotation.set(0, 0, 2.6 + b * 0.15);
        break;
      }
      case "sad":
        torso.rotation.x = 0.2;
        head.rotation.set(0.32, 0, 0.08);
        leftShoulder.rotation.set(0.12, 0, -0.04);
        rightShoulder.rotation.set(0.12, 0, 0.04);
        break;
      case "hide_behind": {
        // Tuck arms & held prop behind back while glancing nervously
        const glance = Math.sin(t * 3.4 + ph) * 0.22;
        torso.rotation.x = 0.12;
        head.rotation.set(0.06, glance, -0.05);
        leftShoulder.rotation.set(0.58, 0.35, -0.18);
        rightShoulder.rotation.set(0.58, -0.35, 0.18);
        leftElbow.rotation.set(-1.35, 0, 0);
        rightElbow.rotation.set(-1.35, 0, 0);
        break;
      }
      case "shrug":
        torso.rotation.x = breath;
        head.rotation.set(0.04, 0, 0.1);
        leftShoulder.rotation.set(-0.25, 0, -0.58);
        rightShoulder.rotation.set(-0.25, 0, 0.58);
        leftElbow.rotation.set(-1.35, 0, -0.45);
        rightElbow.rotation.set(-1.35, 0, 0.45);
        break;
      case "arms_crossed":
        torso.rotation.x = breath;
        leftShoulder.rotation.set(-0.95, 0.55, 0.15);
        rightShoulder.rotation.set(-0.95, -0.55, -0.15);
        leftElbow.rotation.set(-1.3, 0, 1.25);
        rightElbow.rotation.set(-1.3, 0, -1.25);
        break;
      case "facepalm":
        torso.rotation.x = 0.06;
        head.rotation.set(0.24, -0.06, 0.05);
        rightShoulder.rotation.set(-2.15, -0.35, 0.15);
        rightElbow.rotation.set(-1.45, 0, -0.35);
        leftShoulder.rotation.set(0.05, 0, -0.1);
        break;
      case "idle":
      case "standing":
      default:
        applyAliveIdlePose(rig, t, ph, breath, holdingSomething, hasLookAtLock);
        break;
    }
  }

  updateFootDust(rig, runningAction ? runStep : null, runMotion.effort);

  // Item actions were authored for the right arm; reflect their joint rotations
  // across the sagittal plane when the selected socket is on the left.
  const itemAction = ["pick_up", "put_down", "hold", "drink", "drinking", "hand_over", "receive", "drop_spill", "throw_at", "splash_throw", "sword_clash", "staff_strike"].includes(action);
  const carryPose = holdingSomething && pose !== "carry_backpack" && pose !== "hold_hands" && (
    (!action && (pose === "idle" || pose === "standing" || pose === "drinking" || pose === "drink")) ||
    ["walk", "walk_in", "turn_to", "look_at", "sit_talk", "stand_up", "zombie_walk", "sneak"].includes(action)
  );
  if (group.userData.holdHand === "left" && (itemAction || carryPose)) {
    for (const [left, right] of [[leftShoulder, rightShoulder], [leftElbow, rightElbow]]) {
      const { x, y, z } = left.rotation;
      left.rotation.set(right.rotation.x, -right.rotation.y, -right.rotation.z);
      right.rotation.set(x, -y, -z);
    }
  }

  // Expressive speech-driven talking gestures in conversational poses (avoiding locomotion, combat, vehicles, held props, and IK overrides)
  const hitAmount = evalState?.hitReact && evalState.sitBlend < 0.5
    ? Math.max(0, Math.min(1, Number(evalState.hitReact.amount) || 0))
    : 0;
  const isWalkingLocomotion =
    ((action === "walk" || action === "walk_in") && (!evalState || evalState.isWalking)) ||
    running ||
    (!action && pose === "walking") ||
    action === "zombie_walk" || (!action && pose === "zombie_walk") ||
    action === "sneak" || (!action && pose === "sneak");
  const isNonConversationalAction = [
    "fall_down", "knockback", "hit_launch", "pushed", "dragged", "drag_actor",
    "punch_flurry", "sword_clash", "staff_strike", "throw_at", "splash_throw",
    "shove", "drop_spill", "cast_spell", "lift_heavy", "mor_lam_dance", "fon_dance",
    "scared", "shocked", "ride_moto", "drive_car", "pick_up", "put_down",
    "hand_over", "receive", "open_door", "stand_up", "drink", "drinking",
  ].includes(action);
  const isNonConversationalPose = !action && [
    "fall_down", "knockback", "hit_launch", "pushed", "dragged",
    "punch_flurry", "mor_lam_dance", "fon_dance", "scared", "shocked",
    "ride_moto", "drive_car", "zombie_walk", "sneak", "lift_heavy",
    "drinking", "drink",
  ].includes(pose);
  if (talking && !isWalkingLocomotion && !isNonConversationalAction && !isNonConversationalPose && hitAmount <= 0.001) {
    const amp = speechAmp !== null ? speechAmp : 0.5;
    head.rotation.x += -0.04 + Math.sin(t * 6.2 + ph) * 0.09 * amp;
    head.rotation.z += Math.sin(t * 3.1 + ph) * 0.07 * amp;
    torso.rotation.x += 0.04 + 0.04 * amp;
    torso.rotation.y += Math.sin(t * 2.8 + ph) * 0.07 * amp;

    const holdActive = Boolean(holdingSomething || (rig.heldProp && rig.heldProp.visible));
    const heldOnLeft = holdActive && group.userData.holdHand === "left";
    const heldOnRight = holdActive && !heldOnLeft;
    const ikActiveAction = ["point_at", "grab_hold", "crank_target"].includes(action);
    const holdHandSide = (pose === "hold_hands" || action === "hold_hands") ? (evalState?.holdHandSide || "right") : null;
    const armLockedPoses = ["thinking", "cheering", "arms_crossed", "shrug", "hide_behind", "carry_backpack"];
    const sharedArmLock = pose === "carry_backpack" || action === "carry_backpack" || (!action && armLockedPoses.includes(pose));
    const rightPoseLocked = !action && (pose === "pointing" || pose === "waving" || pose === "facepalm");
    const rightArmLocked = heldOnRight || sharedArmLock || rightPoseLocked || action === "hold" || action === "sit_talk" || holdHandSide === "right" || ikActiveAction;
    const leftArmLocked = heldOnLeft || sharedArmLock || action === "sit_talk" || holdHandSide === "left" || ikActiveAction;

    if (!rightArmLocked) {
      rightShoulder.rotation.x = -0.45 - 0.35 * amp * (0.5 + 0.5 * Math.sin(t * 4.8 + ph));
      rightShoulder.rotation.z = 0.16 + 0.12 * amp;
      rightElbow.rotation.x = -0.65 - 0.25 * amp;
    }
    if (!leftArmLocked) {
      leftShoulder.rotation.x = -0.24 - 0.22 * amp * (0.5 + 0.5 * Math.cos(t * 4.1 + ph));
      leftElbow.rotation.x = -0.48 - 0.18 * amp;
    }
  }
  // Let the wrist counter the elbow bend to keep cups and other upright items readable,
  // while letting dynamic slash/throw actions swing naturally with the forearm.
  const panOffset = group.userData.hold === "frying_pan" ? -Math.PI * 0.5 : 0;
  for (const [socket, shoulder, elbow] of [[rig.leftHandSocket, leftShoulder, leftElbow], [rig.rightHandSocket, rightShoulder, rightElbow]]) {
    if (action === "sword_clash" && swordBladeAngle !== null) {
      // Solve the wrist so the blade points along the authored direction regardless of arm pose
      socket.rotation.x = swordBladeAngle - (shoulder.rotation.x + elbow.rotation.x);
    } else if (action === "staff_strike" && strikeWeaponAngle !== null) {
      socket.rotation.x = (strikeWeaponAngle + panOffset) - (shoulder.rotation.x + elbow.rotation.x);
    } else if (action === "splash_throw") {
      const tip = p >= 0.28 && p <= 0.7 ? Math.sin(((p - 0.28) / 0.42) * Math.PI) * 0.48 : 0;
      socket.rotation.x = Math.min(1.55, Math.max(-0.45, -(shoulder.rotation.x + elbow.rotation.x) * 0.85 + tip));
    } else if (action === "throw_at") {
      socket.rotation.x = 0.05;
    } else if (action === "drink" || action === "drinking" || (!action && (pose === "drinking" || pose === "drink")) || (action === "walk" && (pose === "drinking" || pose === "drink"))) {
      const sip = action === "drink" || action === "drinking"
        ? Math.sin(Math.min(1, p) * Math.PI)
        : 0.85 + 0.15 * Math.sin(t * 2.8 + ph);
      socket.rotation.x = -(shoulder.rotation.x + elbow.rotation.x) - (0.22 + 0.34 * sip);
    } else {
      socket.rotation.x = Math.min(1.55, Math.max(-0.45, -(shoulder.rotation.x + elbow.rotation.x) * 0.85));
    }
  }

  // Hit reaction overlay (thrown object / spell impact): flinch back, head snap, arms jerk up, body shudder
  const hit = hitAmount;
  if (hit > 0.001) {
    const shudder = Math.sin(t * 62 + ph) * 0.075 * hit;
    scaleRoot.position.x += Math.sin(t * 71 + ph) * 0.045 * hit;
    scaleRoot.rotation.x -= 0.24 * hit;
    hips.position.y -= 0.05 * hit;
    leftKnee.rotation.x += 0.28 * hit;
    rightKnee.rotation.x += 0.28 * hit;
    torso.rotation.x -= 0.42 * hit;
    torso.rotation.z += shudder;
    head.rotation.x -= 0.38 * hit;
    head.rotation.z += shudder * 1.6;
    leftShoulder.rotation.x = Math.max(-2.15, leftShoulder.rotation.x - 0.65 * hit);
    leftShoulder.rotation.z = Math.max(-1.05, leftShoulder.rotation.z - 0.45 * hit);
    rightShoulder.rotation.x = Math.max(-2.15, rightShoulder.rotation.x - 0.65 * hit);
    rightShoulder.rotation.z = Math.min(1.05, rightShoulder.rotation.z + 0.45 * hit);
    leftElbow.rotation.x = Math.max(-1.42, leftElbow.rotation.x - 0.38 * hit);
    rightElbow.rotation.x = Math.max(-1.42, rightElbow.rotation.x - 0.38 * hit);
  }

  // Continuous sit/stand lower-body blend driven by evalState.sitBlend (persists after sit_talk / vehicle mount!)
  const isVehiclePose = action === "ride_moto" || action === "drive_car" || (!action && (pose === "ride_moto" || pose === "drive_car"));
  if (evalState && evalState.sitBlend > 0.001) {
    const sb = Math.max(0, Math.min(1, evalState.sitBlend));
    const targetHipY = evalState.seatHeight != null ? evalState.seatHeight / bodyHeight + 0.06 : 0.44;
    if (isVehiclePose) {
      const vib = Math.sin(t * 26 + ph) * 0.008;
      hips.position.y = targetHipY + vib;
    } else {
      hips.position.y = 0.62 + (targetHipY - 0.62) * sb;
      leftHip.rotation.x = -1.48 * sb;
      rightHip.rotation.x = -1.48 * sb;
      leftKnee.rotation.x = 1.48 * sb;
      rightKnee.rotation.x = 1.48 * sb;
    }
  }

  // World-space lookAt yaw from interactions.js (or legacy lookAt left/right)
  if (evalState && evalState.lookAtYaw) {
    head.rotation.y = evalState.lookAtYaw;
  } else if (action !== "look_at" && group.userData.lookAt) {
    if (group.userData.lookAt === "left") head.rotation.y += -0.32;
    else if (group.userData.lookAt === "right") head.rotation.y += 0.32;
  }

  // Deterministic blink + expressive emotion eyes, brows & mouth
  const blinkCycle = (t + seed * 0.77) % 3.4;
  const explicitExpr = opts.expression || rig.expression || group.userData.expression || null;
  const expr = explicitExpr || (
    hit > 0.2 ? "surprised"
    : (pose === "hit_launch" || action === "hit_launch") ? (p > 0.72 ? "scared" : "surprised")
    : (pose === "knockback" || action === "knockback" || pose === "fall_down" || action === "fall_down") ? (p > 0.55 ? "scared" : "surprised")
    : (pose === "pushed" || action === "pushed") ? "surprised"
    : (pose === "ride_moto" || action === "ride_moto" || pose === "drive_car" || action === "drive_car") ? "cool"
    : (pose === "shocked" || action === "shocked" || (action === "drop_spill" && p > 0.15)) ? "surprised"
    : (pose === "scared" || action === "scared" || pose === "hide_behind" || pose === "dragged" || action === "dragged") ? "scared"
    : (action === "sword_clash" || action === "throw_at" || action === "splash_throw" || action === "staff_strike" || action === "shove") ? "angry"
    : (action === "cast_spell" || action === "sneak" || pose === "sneak" || action === "lift_heavy" || pose === "lift_heavy" || action === "drag_actor") ? "serious"
    : (action === "zombie_walk" || pose === "zombie_walk") ? "tired"
    : pose === "sad" ? "sad"
    : (pose === "thinking" || pose === "pointing") ? "curious"
    : (pose === "cheering" || pose === "waving" || pose === "hold_hands" || action === "hold_hands" || pose === "carry_backpack" || action === "carry_backpack") ? "happy"
    : "neutral"
  );

  if (rig.faceDecalMat && rig.THREE) {
    const isBlink = blinkCycle < 0.12;
    const isTalk = talking && (hasSpeechAmp ? speechAmp > 0.12 : Math.sin(t * 16 + ph) > 0.15);
    const tex = getFaceDecalTexture(rig.THREE, expr, isTalk, isBlink);
    if (tex && rig.faceDecalMat.map !== tex) {
      rig.faceDecalMat.map = tex;
      rig.faceDecalMat.needsUpdate = true;
    }
    return;
  }
  if (!rig.mouth) return;

  const isShocked = expr === "surprised" || expr === "shock" || expr === "pop";
  const isScared = expr === "scared";
  const isSad = expr === "sad" || expr === "cry";
  const isCurious = expr === "curious" || expr === "whistle" || expr === "side";
  const isHappy = expr === "happy";
  const isAngry = expr === "angry";
  const isSerious = expr === "serious";
  const isSmug = expr === "smug" || expr === "cool";
  const isTired = expr === "tired" || expr === "sleepy";

  if (explicitExpr === "curious") {
    head.rotation.z += 0.08;
  }

  const baseEyeY = isShocked ? 1.32
    : isTired ? 0.52
    : isAngry ? 0.72
    : isCurious ? 0.8
    : isSmug ? 0.84
    : (isSad || isSerious) ? 0.86
    : 1.0;
  const eyeY = blinkCycle < 0.12 ? 0.12 : baseEyeY;
  for (const eye of rig.eyes) eye.scale.y = eyeY;

  if (Array.isArray(rig.brows) && rig.brows.length === 2) {
    const [lBrow, rBrow] = rig.brows;
    if (isShocked) {
      lBrow.position.y = 0.122; rBrow.position.y = 0.122;
      lBrow.rotation.z = 0.16; rBrow.rotation.z = -0.16;
    } else if (isScared) {
      lBrow.position.y = 0.112; rBrow.position.y = 0.112;
      lBrow.rotation.z = 0.3; rBrow.rotation.z = -0.3;
    } else if (isSad) {
      lBrow.position.y = 0.088; rBrow.position.y = 0.088;
      lBrow.rotation.z = 0.34; rBrow.rotation.z = -0.34;
    } else if (isAngry) {
      lBrow.position.y = 0.084; rBrow.position.y = 0.084;
      lBrow.rotation.z = -0.36; rBrow.rotation.z = 0.36;
    } else if (isSerious) {
      lBrow.position.y = 0.086; rBrow.position.y = 0.086;
      lBrow.rotation.z = -0.04; rBrow.rotation.z = 0.04;
    } else if (isSmug) {
      lBrow.position.y = 0.118; rBrow.position.y = 0.086;
      lBrow.rotation.z = 0.14; rBrow.rotation.z = 0.12;
    } else if (isTired) {
      lBrow.position.y = 0.082; rBrow.position.y = 0.082;
      lBrow.rotation.z = 0.22; rBrow.rotation.z = -0.22;
    } else if (isCurious) {
      lBrow.position.y = 0.116; rBrow.position.y = 0.084;
      lBrow.rotation.z = 0.12; rBrow.rotation.z = 0.24;
    } else if (isHappy) {
      lBrow.position.y = 0.11; rBrow.position.y = 0.11;
      lBrow.rotation.z = 0.08; rBrow.rotation.z = -0.08;
    } else {
      lBrow.position.y = 0.098; rBrow.position.y = 0.098;
      lBrow.rotation.z = -0.05; rBrow.rotation.z = 0.05;
    }
  }

  const open = talking
    ? (hasSpeechAmp
        ? 0.22 + 1.15 * speechAmp
        : 0.35 + 0.95 * Math.abs(Math.sin(t * 13 + ph)) * (0.6 + 0.4 * Math.sin(t * 3.1)))
    : isShocked
      ? 1.55
      : isScared
        ? 0.72 + Math.abs(Math.sin(t * 24)) * 0.25
        : isHappy
          ? 0.68
          : isSad || isAngry || isTired || isSerious
            ? 0.22
            : 0.36;
  const oval = isShocked || isScared || group.userData.openMouth ||
    (talking && !isHappy && !isSad && (hasSpeechAmp ? speechAmp > 0.28 : Math.sin(t * 13 + ph) > 0.56));
  rig.mouth.children[0].visible = !oval;
  rig.mouth.children[1].visible = oval;
  rig.mouth.rotation.z = (isSad || isAngry) && !oval ? Math.PI : isSmug && !oval ? 0.18 : 0;
  const lipHeight = isShocked ? 1.35 + open * 0.18 : isScared ? 0.7 + open * 0.2 :
    oval ? Math.max(0.42, open)
    : (isSad ? 0.46 : isAngry ? 0.32 : (isSerious || isTired) ? 0.24 : isSmug ? 0.55 : isHappy ? 1.0 : 0.72) + (talking ? open * 0.42 : 0);
  const lipWidth = isShocked ? 0.9 : isHappy ? 1.38 : isSad ? 0.82 : isTired ? 0.75 : isSmug ? 1.18 : (isAngry || isSerious) ? 1.05 : 1.13;
  rig.mouth.scale.set(lipWidth, lipHeight, 1);
  rig.mouth.position.y = isSad ? -0.086 : (isAngry || isTired) ? -0.082 : isSerious ? -0.08 : isSmug ? -0.077 : -0.078;
}

export function characterCacheStats() {
  return { geometries: geoCache.size, materials: matCache.size };
}
