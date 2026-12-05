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

import { applyProceduralBump } from "./textures3d.js";

const geoCache = new Map();
const matCache = new Map();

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
function buildHead(THREE, look, skinMat) {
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

  // Expressive Roblox-style cartoon eyes
  const eyes = [];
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
  const brows = [];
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
  const mouth = new THREE.Group();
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

  if (face.blush) {
    const cheekMat = mat(THREE, "#e99084", { roughness: 0.65 });
    for (const side of [-1, 1]) {
      const cheek = part(THREE, sphGeo(THREE, 0.032, 12, 8), cheekMat, side * 0.136, -0.038, 0.156, 1.16, 0.54, 0.18);
      cheek.castShadow = false;
      cheek.rotation.y = side * 0.7;
      head.add(cheek);
    }
  }

  buildHair(THREE, head, hair);
  return { head, eyes, brows, mouth };
}

function buildHair(THREE, head, hair) {
  const style = hair.style || "short";
  if (style === "bald") return;
  const baseHex = hair.color || "#2a1d17";
  const hairMat = mat(THREE, baseHex, { roughness: 0.58 });
  const sheen = mat(THREE, shade(baseHex, 0.26), { roughness: 0.42 });
  const deepMat = mat(THREE, shade(baseHex, -0.18), { roughness: 0.72 });

  const lockGeo = sphGeo(THREE, 1, 14, 10);
  const coneGeo = cachedGeo("hairCone10", () => new THREE.ConeGeometry(1, 1, 10));
  const addLock = (m, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const mesh = part(THREE, lockGeo, m, x, y, z, sx, sy, sz);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    head.add(mesh);
    return mesh;
  };
  const addTip = (m, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => {
    const mesh = part(THREE, coneGeo, m, x, y, z, r, h, r);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    head.add(mesh);
    return mesh;
  };
  // Cylindrical side-temple wrap hugging the head radius (0.205) seamlessly
  const addSideWrap = (m, sx, angle, y, sy, sz, thickness = 0.03, radius = 0.198) =>
    addLock(m, sx * radius * Math.cos(angle), y, radius * Math.sin(angle), thickness, sy, sz, 0, -sx * angle, 0);
  const addTempleWraps = (sideMat = hairMat, backMat = deepMat, includeEarSide = true) => {
    for (const sx of [-1, 1]) {
      addSideWrap(sideMat, sx, 0.72, 0.146, 0.048, 0.058);
      addSideWrap(sideMat, sx, 0.44, 0.106, 0.072, 0.068);
      if (includeEarSide) addSideWrap(sideMat, sx, 0.06, 0.078, 0.096, 0.088);
      addSideWrap(backMat, sx, -0.4, 0.055, 0.108, 0.085);
    }
  };

  // Sculpted rounded crown cap + curved back-of-head shell (replaces flat boxy bevelGeo)
  addLock(hairMat, 0, 0.165, -0.015, 0.228, 0.118, 0.222);
  addLock(deepMat, 0, 0.04, -0.145, 0.212, 0.165, 0.095, 0.12, 0, 0);
  addLock(hairMat, 0, 0.09, -0.115, 0.218, 0.14, 0.11, 0.08, 0, 0);

  if (style === "short") {
    // Asymmetric side-parted swept bangs + seamless temple wraps + tapered sideburns + crown tufts
    addTempleWraps(hairMat, deepMat, false);
    const bangs = [
      [-0.14, 0.142, 0.155, 0.07, 0.044, 0.044, 0.25, 0.35, -0.64],
      [-0.06, 0.165, 0.185, 0.095, 0.044, 0.045, 0.22, 0.1, -0.36],
      [0.04, 0.175, 0.185, 0.095, 0.042, 0.045, 0.2, -0.1, -0.22],
      [0.135, 0.155, 0.15, 0.074, 0.042, 0.044, 0.25, -0.35, 0.55],
    ];
    bangs.forEach(([x, y, z, sx, sy, sz, rx, ry, rz], idx) =>
      addLock(idx === 1 ? sheen : hairMat, x, y, z, sx, sy, sz, rx, ry, rz)
    );
    addLock(sheen, -0.02, 0.242, 0.02, 0.145, 0.028, 0.08, 0.24, 0, 0.06);
    // Wispy downward brow tips
    addTip(hairMat, -0.09, 0.115, 0.195, 0.026, 0.09, 2.85, 0, -0.25);
    addTip(sheen, 0.01, 0.125, 0.205, 0.024, 0.085, 2.9, 0, 0.18);
    // Tapered sideburns + subtle top cowlick
    for (const sx of [-1, 1]) {
      addLock(hairMat, sx * 0.202, 0.055, 0.015, 0.032, 0.115, 0.085, 0.08, 0, sx * 0.08);
      addLock(deepMat, sx * 0.196, 0.02, -0.02, 0.028, 0.085, 0.068, 0.06, 0, sx * 0.05);
    }
    addTip(sheen, -0.02, 0.285, -0.01, 0.028, 0.09, -0.25, 0, 0.38);
  } else if (style === "bob") {
    // Full soft-layered bangs + seamless temple transition + glossy halo + rounded inward-curving chin-length bob
    addTempleWraps(hairMat, deepMat, false);
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.068;
      const z = 0.192 - Math.abs(i) * 0.018;
      addLock(i === 0 ? sheen : hairMat, x, 0.145 - Math.abs(i) * 0.008, z, 0.054, 0.068, 0.044, 0.22, -i * 0.15, i * 0.06);
    }
    // Glossy crown sheen band
    addLock(sheen, 0, 0.235, 0.04, 0.165, 0.032, 0.085, 0.35, 0, 0);
    // Curved inward-tucking side locks (3 overlapping tapered strands per side)
    for (const sx of [-1, 1]) {
      addLock(hairMat, sx * 0.212, 0.04, 0.025, 0.044, 0.16, 0.11, 0.05, 0, -sx * 0.06);
      addLock(sheen, sx * 0.205, -0.085, 0.042, 0.036, 0.118, 0.075, -0.08, 0, -sx * 0.2);
      addLock(deepMat, sx * 0.194, -0.035, -0.09, 0.044, 0.155, 0.095, 0.1, 0, -sx * 0.08);
    }
    // Rounded curved back bob shell (5 overlapping vertical strands curving inward at nape)
    for (let i = -2; i <= 2; i++) {
      addLock(i % 2 === 0 ? hairMat : deepMat, i * 0.078, -0.04, -0.175 + Math.abs(i) * 0.018, 0.068, 0.185, 0.065, -0.14, i * 0.12, 0);
    }
  } else if (style === "long") {
    // Center-parted sweeping curtain bangs + seamless temple bridge + long hime cheek locks + multi-strand flowing back
    addTempleWraps(hairMat, deepMat, false);
    addLock(sheen, 0, 0.238, 0.02, 0.16, 0.03, 0.095, 0.25, 0, 0);
    for (const sx of [-1, 1]) {
      addLock(sheen, sx * 0.075, 0.16, 0.18, 0.082, 0.048, 0.045, 0.25, -sx * 0.28, -sx * 0.42);
      addLock(hairMat, sx * 0.155, 0.11, 0.14, 0.055, 0.085, 0.048, 0.2, -sx * 0.4, -sx * 0.22);
      // Long face-framing cheek locks
      addLock(sheen, sx * 0.212, -0.1, 0.065, 0.036, 0.24, 0.052, 0.04, 0, sx * 0.06);
      addTip(hairMat, sx * 0.205, -0.34, 0.075, 0.032, 0.12, 3.08, 0, -sx * 0.12);
      // Mid-side curtain
      addLock(hairMat, sx * 0.215, -0.12, -0.04, 0.048, 0.26, 0.095, 0.05, 0, sx * 0.04);
    }
    // Flowing multi-strand back curtain (7 tapered strands with wave/flare tips)
    for (let i = -3; i <= 3; i++) {
      const bx = i * 0.062;
      const bz = -0.195 + Math.abs(i) * 0.014;
      const m = i === 0 || Math.abs(i) === 2 ? sheen : i % 2 === 0 ? hairMat : deepMat;
      addLock(m, bx, -0.18, bz, 0.054, 0.34, 0.058, 0.08, i * 0.08, i * 0.03);
      addTip(m, bx * 1.08, -0.52, bz - 0.02, 0.042, 0.16, 3.0, 0, i * 0.06);
    }
  } else if (style === "ponytail") {
    // Sleek pulled-back crown + seamless temple wraps + temple wisps + high arching flared ponytail
    addTempleWraps(hairMat, deepMat, true);
    addLock(sheen, -0.055, 0.168, 0.168, 0.095, 0.044, 0.054, 0.22, 0.18, -0.28);
    addLock(hairMat, 0.055, 0.168, 0.168, 0.095, 0.044, 0.054, 0.22, -0.18, 0.28);
    addLock(sheen, 0, 0.245, -0.03, 0.155, 0.036, 0.125, -0.22, 0, 0);
    addLock(hairMat, 0, 0.225, -0.11, 0.145, 0.048, 0.095, -0.35, 0, 0);
    for (const sx of [-1, 1]) {
      addSideWrap(sheen, sx, 0.22, 0.122, 0.024, 0.075, 0.022, 0.205);
      addTip(sheen, sx * 0.186, 0.026, 0.092, 0.017, 0.082, 2.96, 0, sx * 0.22);
    }
    // Hair tie scrunchy ring high on the upper back crown
    const tie = part(
      THREE,
      cachedGeo("ponytailTie", () => new THREE.TorusGeometry(0.056, 0.019, 8, 16)),
      mat(THREE, "#ef4444", { roughness: 0.45 }),
      0, 0.205, -0.182
    );
    tie.rotation.x = 0.72;
    head.add(tie);
    // High arching sculpted ponytail (crest peeks above crown + flared curls peek beside neck in front view)
    addLock(hairMat, 0, 0.252, -0.222, 0.078, 0.078, 0.092, 0.52, 0, 0);
    addLock(sheen, 0, 0.278, -0.232, 0.056, 0.052, 0.075, 0.42, 0, 0);
    addLock(hairMat, 0, 0.14, -0.292, 0.088, 0.14, 0.076, 0.34, 0, 0);
    addLock(deepMat, 0, 0.02, -0.305, 0.08, 0.14, 0.068, 0.2, 0, 0);
    for (const sx of [-1, 1]) {
      addLock(sx < 0 ? sheen : hairMat, sx * 0.072, -0.04, -0.285, 0.064, 0.135, 0.06, 0.18, sx * 0.24, -sx * 0.22);
      addTip(sx < 0 ? sheen : hairMat, sx * 0.132, -0.195, -0.245, 0.036, 0.13, 2.78, 0, sx * 0.36);
    }
    addTip(hairMat, 0, -0.23, -0.312, 0.055, 0.18, 2.94, 0, 0);
  } else if (style === "bun") {
    // Sleek pulled-back crown + seamless temple wraps + temple wisps + braided/twisted bun + decorative hairpin
    addTempleWraps(hairMat, deepMat, true);
    addLock(sheen, -0.055, 0.168, 0.168, 0.095, 0.044, 0.054, 0.22, 0.18, -0.28);
    addLock(hairMat, 0.055, 0.168, 0.168, 0.095, 0.044, 0.054, 0.22, -0.18, 0.28);
    addLock(sheen, 0, 0.238, -0.02, 0.155, 0.034, 0.115, -0.15, 0, 0);
    for (const sx of [-1, 1]) {
      addSideWrap(sheen, sx, 0.22, 0.122, 0.024, 0.075, 0.022, 0.205);
      addTip(sheen, sx * 0.186, 0.026, 0.092, 0.017, 0.082, 2.96, 0, sx * 0.22);
    }
    addLock(deepMat, 0, 0.245, -0.075, 0.105, 0.035, 0.105);
    addLock(hairMat, 0, 0.295, -0.075, 0.11, 0.095, 0.11);
    const braid = part(
      THREE,
      cachedGeo("bunBraid", () => new THREE.TorusGeometry(0.095, 0.024, 8, 18)),
      sheen,
      0, 0.255, -0.075
    );
    braid.rotation.x = Math.PI / 2 - 0.18;
    head.add(braid);
    // Decorative wooden/gold hairpin stick
    const pin = part(
      THREE,
      cachedGeo("bunPin", () => new THREE.CylinderGeometry(0.008, 0.012, 0.32, 8)),
      mat(THREE, "#f59e0b", { roughness: 0.35, metalness: 0.4 }),
      0.01, 0.31, -0.075
    );
    pin.rotation.z = 1.15;
    head.add(pin);
  } else if (style === "spiky") {
    // Seamless temple wraps + full spiky base fringe + layered crown transition locks + multi-tier dynamic spikes
    addTempleWraps(hairMat, deepMat, true);
    // Full spiky base fringe bridging across forehead so bang spikes grow out of hair mass
    for (let i = -2; i <= 2; i++) {
      addLock(i === 0 ? sheen : hairMat, i * 0.064, 0.168 - Math.abs(i) * 0.006, 0.172 - Math.abs(i) * 0.016, 0.056, 0.044, 0.048, 0.24, -i * 0.18, i * 0.08);
    }
    // Layered crown transition tufts at spike roots + textured sideburns
    addLock(hairMat, 0, 0.232, 0.065, 0.145, 0.056, 0.095, 0.25, 0, 0);
    addLock(sheen, 0, 0.255, -0.02, 0.155, 0.062, 0.12);
    addLock(deepMat, 0, 0.205, -0.105, 0.155, 0.065, 0.088, -0.28, 0, 0);
    for (const sx of [-1, 1]) {
      addLock(hairMat, sx * 0.145, 0.205, -0.015, 0.078, 0.062, 0.105, 0, 0, sx * 0.42);
      addLock(hairMat, sx * 0.202, 0.048, 0.022, 0.032, 0.095, 0.075, 0.08, 0, sx * 0.08);
      addTip(deepMat, sx * 0.198, -0.035, 0.045, 0.022, 0.075, 2.95, 0, sx * 0.12);
    }
    const crownSpikes = [
      [0, 0.318, -0.01, 0.072, 0.2, 0.15, 0, 0, sheen],
      [-0.105, 0.292, 0.01, 0.062, 0.18, 0.12, 0, 0.38, hairMat],
      [0.105, 0.292, 0.01, 0.062, 0.18, 0.12, 0, -0.38, hairMat],
      [-0.07, 0.278, -0.105, 0.064, 0.175, -0.35, 0, 0.25, deepMat],
      [0.07, 0.278, -0.105, 0.064, 0.175, -0.35, 0, -0.25, deepMat],
      [-0.162, 0.238, -0.055, 0.055, 0.155, -0.1, 0, 0.65, hairMat],
      [0.162, 0.238, -0.055, 0.055, 0.155, -0.1, 0, -0.65, hairMat],
    ];
    for (const [x, y, z, r, h, rx, ry, rz, m] of crownSpikes) {
      addTip(m, x, y, z, r, h, rx, ry, rz);
    }
    // Overlapping jagged spiky front bangs rooted in the fringe base
    for (let i = -2; i <= 2; i++) {
      addTip(i === 0 ? sheen : hairMat, i * 0.064, 0.145, 0.184 - Math.abs(i) * 0.016, 0.044, 0.132, 2.78, 0, -i * 0.16);
    }
    // Outward side spikes (upper temple + lower side)
    for (const sx of [-1, 1]) {
      addTip(hairMat, sx * 0.215, 0.115, 0.02, 0.04, 0.13, 0.15, 0, -sx * 1.15);
      addTip(deepMat, sx * 0.21, 0.045, -0.05, 0.034, 0.11, -0.15, 0, -sx * 1.25);
    }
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
 *  ROBLOX R15 ARMS & LEGS
 * =========================== */
function buildArm(THREE, side, look, skinMat, prof) {
  const sx = side === "left" ? -1 : 1;
  const top = look.outfit?.top || DEFAULT_LOOK.outfit.top;
  const sleeveColor = top.style === "apron" ? shade(top.color || "#fef3c7", 0.86) : (top.color || "#3b82f6");
  const sleeveMat = mat(THREE, sleeveColor, { roughness: 0.62, tex: "fabric" });
  const longSleeve = LONG_SLEEVE_TOPS.has(top.style);
  const lw = prof.limbW;

  const shoulder = new THREE.Group();
  shoulder.position.set(sx * (prof.torsoW / 2 + lw / 2 + 0.015), 0.42, 0);

  // Stylized ghost/horror severed arm showing cartoon white bone! (แขนขาดเห็นกระดูก)
  if (look.body?.missingArm === side) {
    shoulder.add(part(THREE, boxGeo(THREE, lw, 0.12, lw), sleeveMat, 0, -0.05, 0));
    const cuffMat = mat(THREE, "#991b1b", { roughness: 0.7 });
    const boneMat = mat(THREE, "#f8fafc", { roughness: 0.4 });
    shoulder.add(part(THREE, boxGeo(THREE, lw * 0.92, 0.045, lw * 0.92), cuffMat, 0, -0.12, 0));
    // Exposed cartoon bone shaft + twin condyle knobs
    shoulder.add(part(THREE, cylGeo(THREE, 0.026, 0.024, 0.15, 8), boneMat, 0, -0.2, 0));
    shoulder.add(part(THREE, sphGeo(THREE, 0.032, 8, 8), boneMat, -0.022, -0.275, 0));
    shoulder.add(part(THREE, sphGeo(THREE, 0.032, 8, 8), boneMat, 0.022, -0.275, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.2, 0);
    shoulder.add(elbow);
    const handSocket = new THREE.Group();
    handSocket.name = `${side}-hand-socket`;
    elbow.add(handSocket);
    return { shoulder, elbow, handSocket };
  }

  shoulder.add(part(THREE, bevelGeo(THREE, lw, 0.22, lw), sleeveMat, 0, -0.09, 0));
  if (top.style === "apron" && top.accent) {
    const cuffMat = mat(THREE, top.accent, { roughness: 0.55 });
    shoulder.add(part(THREE, boxGeo(THREE, lw * 1.04, 0.032, lw * 1.04), cuffMat, 0, -0.185, 0));
  }

  const elbow = new THREE.Group();
  elbow.position.set(0, -0.2, 0);
  shoulder.add(elbow);
  const forearmMat = longSleeve ? sleeveMat : skinMat;
  elbow.add(part(THREE, bevelGeo(THREE, lw * 0.94, 0.2, lw * 0.94), forearmMat, 0, -0.1, 0));

  if (longSleeve) {
    const cuff = mat(THREE, shade(sleeveColor, -0.19), { roughness: 0.7, tex: "fabric" });
    elbow.add(part(THREE, bevelGeo(THREE, lw * 0.96, 0.04, lw * 0.96), cuff, 0, -0.179, 0));
  }

  // Tribal / Sak Yant sleeve tattoos on bare forearms (ลายสักแขน)
  const tattoo = look.body?.tattoo || look.outfit?.tattoo || null;
  if (!longSleeve && (tattoo === "tribal_sleeve" || tattoo === "sak_yant")) {
    const inkMat = mat(THREE, "#1e293b", { roughness: 0.85 });
    for (const ty of [-0.04, -0.1, -0.16]) {
      elbow.add(part(THREE, boxGeo(THREE, lw * 0.97, 0.022, lw * 0.97), inkMat, 0, ty, 0));
    }
  }

  // Blocky Roblox hand + prop attachment socket
  elbow.add(part(THREE, bevelGeo(THREE, lw * 0.88, 0.09, lw * 0.88), skinMat, 0, -0.23, 0));
  const handSocket = new THREE.Group();
  handSocket.name = `${side}-hand-socket`;
  elbow.add(part(THREE, bevelGeo(THREE, lw * 0.32, 0.064, lw * 0.43), skinMat, -sx * lw * 0.32, -0.219, lw * 0.46));
  handSocket.position.set(0, -0.24, lw * 0.49);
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
      rig.torso.add(part(THREE, boxGeo(THREE, 0.34, 0.36, 0.16), m, 0, 0.24, -d / 2 - 0.08));
      rig.torso.add(part(THREE, boxGeo(THREE, 0.26, 0.16, 0.05), mat(THREE, shade(acc.color || "#d97706", -0.15)), 0, 0.18, -d / 2 - 0.17));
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
  }
  return g;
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

  const { head, eyes, brows, mouth } = buildHead(THREE, L, skinMat);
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

  if (opts.hold) {
    const held = buildHandProp(THREE, opts.hold);
    const targetSocket = opts.holdHand === "left" ? leftArm.handSocket : rightArm.handSocket;
    if (held) targetSocket.add(held);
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
    scaleRoot,
    hips,
    torso,
    head,
    eyes,
    brows,
    mouth,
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
  };
  buildAccessories(THREE, rig, L, prof);

  group.userData.isCharacter = true;
  group.userData.bodyHeight = Number(L.body?.height ?? 1.0);
  group.userData.basePose = opts.pose || "idle";
  group.userData.action = opts.action || null;
  group.userData.holdHand = opts.holdHand === "left" ? "left" : "right";
  group.userData.openMouth = L.face?.mouth === "open";
  group.userData.hold = opts.hold || null;
  group.userData.lookAt = opts.lookAt || null;
  group.userData.enterFrom = opts.enterFrom || null;
  group.userData.seed = Number(opts.seed ?? 1);
  group.userData.rig = rig;

  animateCharacter3D(group, group.userData.basePose, 0, { action: opts.action, progress: 0 });
  return group;
}

/**
 * Deterministic pose + action + interaction animator (pure function of t & progress).
 */
export function animateCharacter3D(group, pose = "idle", t = 0, opts = {}) {
  const rig = group?.userData?.rig;
  if (!rig) return;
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

  // Reset rig transforms
  scaleRoot.position.set(0, 0, 0);
  scaleRoot.rotation.set(0, 0, 0);
  hips.position.y = 0.62;
  hips.rotation.set(0, 0, 0);
  torso.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  leftShoulder.rotation.set(0, 0, -0.08);
  rightShoulder.rotation.set(0, 0, 0.08);
  leftElbow.rotation.set(-0.08, 0, 0);
  rightElbow.rotation.set(-0.08, 0, 0);
  for (const j of [leftHip, leftKnee, rightHip, rightKnee]) j.rotation.set(0, 0, 0);

  const breath = Math.sin(t * 2.1 + ph) * 0.02;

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
      } else {
        torso.rotation.x = breath;
        if (holdingSomething) {
          rightShoulder.rotation.set(-0.95, -0.1, 0.12);
          rightElbow.rotation.set(-0.7, 0, 0);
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
  } else if (action === "pick_up") {
    const bend = Math.sin(Math.min(1, p) * Math.PI);
    torso.rotation.x = bend * 0.5;
    hips.position.y = 0.62 - bend * 0.14;
    leftHip.rotation.x = -bend * 0.34;
    rightHip.rotation.x = -bend * 0.34;
    leftKnee.rotation.x = bend * 0.58;
    rightKnee.rotation.x = bend * 0.58;
    rightShoulder.rotation.set(-0.85 - (1 - bend) * 0.25, -0.1, 0.1);
    rightElbow.rotation.set(-0.2 - (1 - bend) * 0.55, 0, 0);
  } else if (action === "hold") {
    torso.rotation.x = breath;
    rightShoulder.rotation.set(-1.05, -0.15, 0.12);
    rightElbow.rotation.set(-0.75 + Math.sin(t * 2.5 + ph) * 0.06, 0, 0);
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
  } else if (action === "put_down") {
    const reach = Math.sin(Math.min(1, p) * Math.PI);
    torso.rotation.x = reach * 0.28;
    rightShoulder.rotation.set(-0.85 - 0.35 * reach, -0.1, 0.12);
    rightElbow.rotation.set(-0.65 + 0.35 * reach, 0, 0);
  } else if (action === "stand_up") {
    torso.rotation.x = Math.sin(Math.min(1, p) * Math.PI) * 0.22;
    if (holdingSomething) {
      rightShoulder.rotation.set(-0.98, -0.12, 0.12);
      rightElbow.rotation.set(-0.72, 0, 0);
    }
  } else if (action === "turn_to") {
    torso.rotation.x = breath;
    if (holdingSomething) {
      rightShoulder.rotation.set(-0.98, -0.12, 0.12);
      rightElbow.rotation.set(-0.72, 0, 0);
    }
  } else if (action === "sit_talk") {
    const gest = Math.sin(t * 4.2 + ph);
    torso.rotation.x = breath;
    head.rotation.set(Math.sin(t * 2.4 + ph) * 0.07, 0, 0);
    rightShoulder.rotation.set(holdingSomething ? -0.95 : -0.72 + gest * 0.2, 0, 0.16);
    rightElbow.rotation.set(holdingSomething ? -0.7 : -0.82 + gest * 0.16, 0, 0);
    leftShoulder.rotation.set(-0.55 - gest * 0.14, 0, -0.14);
    leftElbow.rotation.set(-0.72, 0, 0);
  } else if (action === "look_at") {
    torso.rotation.x = breath;
    if (holdingSomething) {
      rightShoulder.rotation.set(-0.98, -0.12, 0.12);
      rightElbow.rotation.set(-0.72, 0, 0);
    }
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
    leftShoulder.rotation.set(-1.15, 0.35, -0.35 + tremble);
    rightShoulder.rotation.set(-1.15, -0.35, 0.35 - tremble);
    leftElbow.rotation.set(-1.45, 0, 0);
    rightElbow.rotation.set(-1.45, 0, 0);
  } else if (action === "shocked") {
    const shiver = Math.sin(t * 28 + ph) * 0.03;
    hips.position.y = 0.6;
    torso.rotation.x = -0.18;
    head.rotation.set(-0.16, shiver, 0);
    leftShoulder.rotation.set(-0.85, 0.15, -1.95);
    rightShoulder.rotation.set(-0.85, -0.15, 1.95);
    leftElbow.rotation.set(-1.25, 0, 0);
    rightElbow.rotation.set(-1.25, 0, 0);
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
      case "idle":
      default:
        torso.rotation.x = breath;
        head.rotation.set(0, Math.sin(t * 0.8 + ph) * 0.08, Math.sin(t * 0.6 + ph) * 0.02);
        if (holdingSomething) {
          rightShoulder.rotation.set(-0.98, -0.12, 0.12);
          rightElbow.rotation.set(-0.72, 0, 0);
        }
        break;
    }
  }

  // Item actions were authored for the right arm; reflect their joint rotations
  // across the sagittal plane when the selected socket is on the left.
  const itemAction = ["pick_up", "put_down", "hold", "hand_over", "receive"].includes(action);
  const carryPose = holdingSomething && ((!action && pose === "idle") ||
    ["walk", "walk_in", "turn_to", "look_at", "sit_talk", "stand_up"].includes(action));
  if (group.userData.holdHand === "left" && (itemAction || carryPose)) {
    for (const [left, right] of [[leftShoulder, rightShoulder], [leftElbow, rightElbow]]) {
      const { x, y, z } = left.rotation;
      left.rotation.set(right.rotation.x, -right.rotation.y, -right.rotation.z);
      right.rotation.set(x, -y, -z);
    }
  }
  // Let the wrist counter the elbow bend to keep cups and other upright items readable.
  for (const [socket, shoulder, elbow] of [[rig.leftHandSocket, leftShoulder, leftElbow], [rig.rightHandSocket, rightShoulder, rightElbow]]) {
    socket.rotation.x = Math.min(1.55, Math.max(-0.45, -(shoulder.rotation.x + elbow.rotation.x) * 0.85));
  }

  // Continuous sit/stand lower-body blend driven by evalState.sitBlend (persists after sit_talk ends!)
  if (evalState && evalState.sitBlend > 0.001) {
    const sb = Math.max(0, Math.min(1, evalState.sitBlend));
    const targetHipY = evalState.seatHeight != null ? evalState.seatHeight / bodyHeight + 0.06 : 0.44;
    hips.position.y = 0.62 + (targetHipY - 0.62) * sb;
    leftHip.rotation.x = -1.48 * sb;
    rightHip.rotation.x = -1.48 * sb;
    leftKnee.rotation.x = 1.48 * sb;
    rightKnee.rotation.x = 1.48 * sb;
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
  const talking = Boolean(opts.talking);
  const isShocked = pose === "shocked" || action === "shocked";
  const isScared = pose === "scared" || action === "scared" || pose === "hide_behind";
  const isSad = pose === "sad";
  const isSkeptical = pose === "thinking" || pose === "pointing";
  const isHappy = pose === "cheering" || pose === "waving";

  const baseEyeY = isShocked ? 1.32 : isSkeptical ? 0.8 : isSad ? 0.86 : 1.0;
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
    } else if (isSkeptical) {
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
    ? 0.35 + 0.95 * Math.abs(Math.sin(t * 13 + ph)) * (0.6 + 0.4 * Math.sin(t * 3.1))
    : isShocked
      ? 1.55
      : isScared
        ? 0.72 + Math.abs(Math.sin(t * 24)) * 0.25
        : isHappy
          ? 0.68
          : isSad
            ? 0.22
            : 0.36;
  const oval = isShocked || isScared || group.userData.openMouth ||
    (talking && !isHappy && !isSad && Math.sin(t * 13 + ph) > 0.56);
  rig.mouth.children[0].visible = !oval;
  rig.mouth.children[1].visible = oval;
  rig.mouth.rotation.z = isSad && !oval ? Math.PI : 0;
  const lipHeight = isShocked ? 1.35 + open * 0.18 : isScared ? 0.7 + open * 0.2 :
    oval ? Math.max(0.42, open) : (isSad ? 0.46 : isHappy ? 1.0 : 0.72) + (talking ? open * 0.42 : 0);
  rig.mouth.scale.set(isShocked ? 0.9 : isHappy ? 1.38 : isSad ? 0.82 : 1.13, lipHeight, 1);
  rig.mouth.position.y = isSad ? -0.086 : -0.078;
}

export function characterCacheStats() {
  return { geometries: geoCache.size, materials: matCache.size };
}
