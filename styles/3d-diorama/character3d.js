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
  const key = `${color}|${opts.roughness ?? 0.5}|${opts.metalness ?? 0.04}|${opts.side ?? 0}|${opts.emissive ?? ""}|${opts.tex ?? ""}`;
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
    const rough = opts.roughness ?? 0.5;
    const metal = opts.metalness ?? 0.04;
    if (!opts.emissive && rough >= 0.48 && metal < 0.2) {
      applyProceduralBump(THREE, m, opts.tex || "fabric", { repeatX: 2, repeatY: 2, bumpScale: 0.009 });
    }
    matCache.set(key, m);
  }
  return matCache.get(key);
}

const boxGeo = (THREE, w, h, d) => cachedGeo(`b:${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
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
    eye.add(part(THREE, sphGeo(THREE, 0.044, 14, 12), mat(THREE, "#ffffff", { roughness: 0.25 }), 0, 0, 0, 0.82, 1.15, 0.35));
    eye.add(part(THREE, sphGeo(THREE, 0.032, 14, 12), mat(THREE, face.eyeColor || "#111827", { roughness: 0.2 }), 0, -0.004, 0.012, 0.85, 1.08, 0.4));
    eye.add(
      part(
        THREE,
        sphGeo(THREE, 0.011, 10, 10),
        mat(THREE, "#ffffff", { roughness: 0.1, emissive: "#ffffff", emissiveIntensity: 0.7 }),
        sx * -0.01,
        0.016,
        0.026
      )
    );
    head.add(eye);
    eyes.push(eye);
  }

  // Brows (stored on rig for expressive emotion morphing)
  const browMat = mat(THREE, shade(hair.color || "#2a1d17", 0.05));
  const brows = [];
  for (const sx of [-1, 1]) {
    const brow = part(THREE, boxGeo(THREE, 0.076, 0.02, 0.02), browMat, sx * 0.08, 0.098, 0.203);
    brow.rotation.z = sx * (face.brows === "bold" ? 0.14 : 0.05);
    head.add(brow);
    brows.push(brow);
  }

  // Animated mouth
  const mouth = part(THREE, sphGeo(THREE, 0.038, 14, 10), mat(THREE, "#7a2323", { roughness: 0.45 }), 0, -0.078, 0.196, 1.2, 0.36, 0.35);
  mouth.name = "mouth";
  head.add(mouth);

  if (face.blush) {
    const blushMat = mat(THREE, "#f48fb1", { roughness: 0.75 });
    head.add(part(THREE, sphGeo(THREE, 0.034, 10, 10), blushMat, -0.135, -0.032, 0.168, 1.1, 0.55, 0.25));
    head.add(part(THREE, sphGeo(THREE, 0.034, 10, 10), blushMat, 0.135, -0.032, 0.168, 1.1, 0.55, 0.25));
  }

  buildHair(THREE, head, hair);
  return { head, eyes, brows, mouth };
}

function buildHair(THREE, head, hair) {
  const style = hair.style || "short";
  if (style === "bald") return;
  const hairMat = mat(THREE, hair.color || "#2a1d17", { roughness: 0.65 });

  // Blocky Roblox hair cap on top
  head.add(part(THREE, boxGeo(THREE, 0.44, 0.11, 0.44), hairMat, 0, 0.21, -0.01));
  // Front fringe blocks
  head.add(part(THREE, boxGeo(THREE, 0.42, 0.065, 0.08), hairMat, 0, 0.155, 0.185));
  // Back hair plate
  head.add(part(THREE, boxGeo(THREE, 0.44, 0.32, 0.08), hairMat, 0, 0.04, -0.195));
  // Sideburns
  for (const sx of [-1, 1]) {
    head.add(part(THREE, boxGeo(THREE, 0.06, 0.2, 0.24), hairMat, sx * 0.205, 0.08, -0.04));
  }

  if (style === "bob") {
    for (const sx of [-1, 1]) {
      head.add(part(THREE, boxGeo(THREE, 0.075, 0.34, 0.32), hairMat, sx * 0.215, -0.01, -0.04));
    }
    head.add(part(THREE, boxGeo(THREE, 0.46, 0.38, 0.1), hairMat, 0, -0.04, -0.195));
  } else if (style === "long") {
    for (const sx of [-1, 1]) {
      head.add(part(THREE, boxGeo(THREE, 0.075, 0.42, 0.28), hairMat, sx * 0.215, -0.06, -0.05));
    }
    head.add(part(THREE, boxGeo(THREE, 0.46, 0.62, 0.12), hairMat, 0, -0.22, -0.2));
  } else if (style === "ponytail") {
    head.add(part(THREE, boxGeo(THREE, 0.1, 0.06, 0.08), mat(THREE, "#ef4444"), 0, 0.12, -0.24));
    const tail = part(THREE, boxGeo(THREE, 0.13, 0.34, 0.13), hairMat, 0, -0.04, -0.3);
    tail.rotation.x = 0.28;
    head.add(tail);
  } else if (style === "bun") {
    head.add(part(THREE, sphGeo(THREE, 0.115, 14, 12), hairMat, 0, 0.28, -0.08));
  } else if (style === "spiky") {
    const spikeGeo = cachedGeo("robloxSpike", () => new THREE.ConeGeometry(0.065, 0.18, 4));
    for (let i = -2; i <= 2; i++) {
      const s = part(THREE, spikeGeo, hairMat, i * 0.085, 0.3, 0.04 - Math.abs(i) * 0.03);
      s.rotation.z = -i * 0.16;
      s.rotation.x = 0.15;
      head.add(s);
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
  const topMat = mat(THREE, top.color || "#3b82f6", { roughness: 0.52 });
  const accentMat = mat(THREE, top.accent || "#f8fafc", { roughness: 0.48 });

  const w = prof.torsoW;
  const d = prof.torsoD;
  const h = 0.48;
  torso.add(part(THREE, boxGeo(THREE, w, h, d), topMat, 0, h / 2, 0));

  const style = top.style || "tshirt";
  const frontZ = d / 2 + 0.008;

  if (style === "hoodie") {
    torso.add(part(THREE, boxGeo(THREE, w * 0.56, 0.12, 0.03), accentMat, 0, 0.11, frontZ));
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
    torso.add(part(THREE, boxGeo(THREE, 0.075, 0.075, 0.025), mat(THREE, "#facc15", { metalness: 0.75, roughness: 0.25 }), w * 0.24, 0.34, frontZ + 0.006));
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
  const sleeveMat = mat(THREE, sleeveColor, { roughness: 0.52 });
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

  shoulder.add(part(THREE, boxGeo(THREE, lw, 0.22, lw), sleeveMat, 0, -0.09, 0));
  if (top.style === "apron" && top.accent) {
    const cuffMat = mat(THREE, top.accent, { roughness: 0.55 });
    shoulder.add(part(THREE, boxGeo(THREE, lw * 1.04, 0.032, lw * 1.04), cuffMat, 0, -0.185, 0));
  }

  const elbow = new THREE.Group();
  elbow.position.set(0, -0.2, 0);
  shoulder.add(elbow);
  const forearmMat = longSleeve ? sleeveMat : skinMat;
  elbow.add(part(THREE, boxGeo(THREE, lw * 0.94, 0.2, lw * 0.94), forearmMat, 0, -0.1, 0));

  // Tribal / Sak Yant sleeve tattoos on bare forearms (ลายสักแขน)
  const tattoo = look.body?.tattoo || look.outfit?.tattoo || null;
  if (!longSleeve && (tattoo === "tribal_sleeve" || tattoo === "sak_yant")) {
    const inkMat = mat(THREE, "#1e293b", { roughness: 0.85 });
    for (const ty of [-0.04, -0.1, -0.16]) {
      elbow.add(part(THREE, boxGeo(THREE, lw * 0.97, 0.022, lw * 0.97), inkMat, 0, ty, 0));
    }
  }

  // Blocky Roblox hand + prop attachment socket
  elbow.add(part(THREE, boxGeo(THREE, lw * 0.88, 0.09, lw * 0.88), skinMat, 0, -0.23, 0));
  const handSocket = new THREE.Group();
  handSocket.name = `${side}-hand-socket`;
  handSocket.position.set(0, -0.25, 0.08);
  elbow.add(handSocket);

  return { shoulder, elbow, handSocket };
}

function buildLeg(THREE, side, look, skinMat, prof) {
  const sx = side === "left" ? -1 : 1;
  const outfit = look.outfit || DEFAULT_LOOK.outfit;
  const bottom = outfit.bottom || DEFAULT_LOOK.outfit.bottom;
  const isDress = outfit.top?.style === "dress";
  const bottomMat = mat(THREE, bottom.color || "#1e293b", { roughness: 0.6 });
  const thighMat = isDress || bottom.style === "skirt" ? skinMat : bottomMat;
  const shinMat =
    bottom.style === "pants" && !isDress ? bottomMat : outfit.socks ? mat(THREE, outfit.socks) : skinMat;
  const lw = prof.legW;

  const hip = new THREE.Group();
  hip.position.set(sx * (prof.torsoW * 0.26), -0.02, 0);
  hip.add(part(THREE, boxGeo(THREE, lw, 0.27, lw * 1.05), thighMat, 0, -0.14, 0));

  const knee = new THREE.Group();
  knee.position.set(0, -0.28, 0);
  hip.add(knee);
  knee.add(part(THREE, boxGeo(THREE, lw * 0.96, 0.24, lw * 1.02), shinMat, 0, -0.12, 0));
  knee.add(part(THREE, boxGeo(THREE, lw * 1.02, 0.1, lw * 1.32), mat(THREE, outfit.shoes?.color || "#111827", { roughness: 0.45 }), 0, -0.27, 0.03));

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
      rig.torso.add(part(THREE, boxGeo(THREE, 0.075, 0.075, 0.025), mat(THREE, "#facc15", { metalness: 0.75 }), 0.12, 0.35, d / 2 + 0.02));
    } else if (acc.type === "headband") {
      rig.head.add(part(THREE, boxGeo(THREE, 0.45, 0.055, 0.44), m, 0, 0.13, 0));
    }
  }
}

export function buildHandProp(THREE, propName) {
  if (!propName) return null;
  const g = new THREE.Group();
  g.name = `held-${propName}`;
  if (propName === "magnifier") {
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.02, 0.18, 10), mat(THREE, "#451a03"), 0, 0, 0));
    g.add(part(THREE, torGeo(THREE, 0.09, 0.018, 10, 20), mat(THREE, "#f59e0b", { metalness: 0.7 }), 0, 0.17, 0));
    g.add(part(THREE, cylGeo(THREE, 0.08, 0.08, 0.012, 16), mat(THREE, "#bae6fd", { roughness: 0.15 }), 0, 0.17, 0).rotateX(Math.PI / 2));
  } else if (propName === "coffee_cup") {
    g.add(part(THREE, cylGeo(THREE, 0.068, 0.052, 0.16, 14), mat(THREE, "#f8fafc"), 0, 0.04, 0));
    g.add(part(THREE, cylGeo(THREE, 0.072, 0.072, 0.03, 14), mat(THREE, "#451a03"), 0, 0.13, 0));
    g.add(part(THREE, cylGeo(THREE, 0.064, 0.06, 0.065, 14), mat(THREE, "#b45309"), 0, 0.04, 0));
  } else if (propName === "clipboard") {
    g.add(part(THREE, boxGeo(THREE, 0.22, 0.28, 0.022), mat(THREE, "#92400e"), 0, 0.06, 0));
    g.add(part(THREE, boxGeo(THREE, 0.18, 0.23, 0.026), mat(THREE, "#ffffff"), 0, 0.05, 0.005));
    g.add(part(THREE, boxGeo(THREE, 0.09, 0.035, 0.035), mat(THREE, "#94a3b8", { metalness: 0.7 }), 0, 0.19, 0.008));
  } else if (propName === "phone") {
    g.add(part(THREE, boxGeo(THREE, 0.09, 0.16, 0.018), mat(THREE, "#1e293b"), 0, 0.04, 0));
    g.add(part(THREE, boxGeo(THREE, 0.078, 0.135, 0.02), mat(THREE, "#38bdf8", { emissive: "#0284c7", emissiveIntensity: 0.6 }), 0, 0.04, 0.003));
  } else if (propName === "briefcase") {
    g.add(part(THREE, boxGeo(THREE, 0.34, 0.24, 0.1), mat(THREE, "#451a03"), 0, -0.14, 0));
    g.add(part(THREE, boxGeo(THREE, 0.12, 0.04, 0.04), mat(THREE, "#1e293b"), 0, -0.01, 0));
    g.add(part(THREE, boxGeo(THREE, 0.05, 0.04, 0.11), mat(THREE, "#facc15", { metalness: 0.75 }), 0, -0.08, 0));
  } else if (propName === "flashlight") {
    g.add(part(THREE, cylGeo(THREE, 0.032, 0.028, 0.22, 12), mat(THREE, "#334155", { metalness: 0.6 }), 0, 0, 0.04).rotateX(Math.PI / 2));
    g.add(part(THREE, cylGeo(THREE, 0.046, 0.034, 0.06, 12), mat(THREE, "#fef08a", { emissive: "#facc15", emissiveIntensity: 1.2 }), 0, 0, 0.16).rotateX(Math.PI / 2));
    const beam = new THREE.PointLight(0xfff3b0, 1.35, 5.0, 1.5);
    beam.position.set(0, 0.04, 0.35);
    g.add(beam);
  } else if (propName === "book") {
    g.add(part(THREE, boxGeo(THREE, 0.2, 0.26, 0.05), mat(THREE, "#2563eb"), 0, 0.05, 0));
    g.add(part(THREE, boxGeo(THREE, 0.18, 0.24, 0.04), mat(THREE, "#fefce8"), 0.012, 0.05, 0));
  } else if (propName === "frying_pan") {
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.02, 0.2, 10), mat(THREE, "#1e293b"), 0, 0, 0.08).rotateX(Math.PI / 2));
    g.add(part(THREE, cylGeo(THREE, 0.15, 0.13, 0.05, 16), mat(THREE, "#334155", { metalness: 0.65 }), 0, 0, 0.26));
  } else if (propName === "gift_box") {
    g.add(part(THREE, boxGeo(THREE, 0.22, 0.22, 0.22), mat(THREE, "#ef4444"), 0, 0.06, 0.06));
    g.add(part(THREE, boxGeo(THREE, 0.23, 0.045, 0.23), mat(THREE, "#facc15"), 0, 0.06, 0.06));
    g.add(part(THREE, boxGeo(THREE, 0.045, 0.23, 0.23), mat(THREE, "#facc15"), 0, 0.06, 0.06));
  } else if (propName === "key") {
    g.add(part(THREE, torGeo(THREE, 0.05, 0.014, 8, 16), mat(THREE, "#facc15", { metalness: 0.8 }), 0, 0.04, 0));
    g.add(part(THREE, boxGeo(THREE, 0.024, 0.14, 0.016), mat(THREE, "#facc15", { metalness: 0.8 }), 0, 0.14, 0));
    g.add(part(THREE, boxGeo(THREE, 0.05, 0.022, 0.016), mat(THREE, "#facc15", { metalness: 0.8 }), 0.03, 0.18, 0));
  } else if (propName === "bottle_beer") {
    g.add(part(THREE, cylGeo(THREE, 0.045, 0.045, 0.18, 10), mat(THREE, "#15803d", { roughness: 0.25 }), 0, 0.05, 0));
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.042, 0.11, 10), mat(THREE, "#15803d", { roughness: 0.25 }), 0, 0.19, 0));
    g.add(part(THREE, cylGeo(THREE, 0.047, 0.047, 0.07, 10), mat(THREE, "#facc15"), 0, 0.05, 0));
  } else if (propName === "bottle_liquor") {
    g.add(part(THREE, boxGeo(THREE, 0.085, 0.18, 0.06), mat(THREE, "#78350f", { roughness: 0.25 }), 0, 0.05, 0));
    g.add(part(THREE, cylGeo(THREE, 0.02, 0.028, 0.09, 10), mat(THREE, "#78350f", { roughness: 0.25 }), 0, 0.18, 0));
    g.add(part(THREE, boxGeo(THREE, 0.07, 0.08, 0.064), mat(THREE, "#fef3c7"), 0, 0.06, 0));
  } else if (propName === "microphone") {
    g.add(part(THREE, cylGeo(THREE, 0.022, 0.018, 0.2, 10), mat(THREE, "#1e293b", { metalness: 0.6 }), 0, 0.04, 0));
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
  const skinMat = mat(THREE, L.body?.skin || "#f5cd30", { roughness: 0.45 });

  const group = new THREE.Group();
  const scaleRoot = new THREE.Group();
  scaleRoot.scale.setScalar(Number(L.body?.height ?? 1.0));
  group.add(scaleRoot);

  const hips = new THREE.Group();
  hips.name = "hips";
  hips.position.set(0, 0.62, 0);
  scaleRoot.add(hips);

  const pelvisColor = L.outfit?.top?.style === "dress" ? L.outfit.top.color : L.outfit?.bottom?.color || "#1e293b";
  hips.add(part(THREE, boxGeo(THREE, prof.torsoW * 0.98, 0.12, prof.torsoD * 0.98), mat(THREE, pelvisColor), 0, 0.01, 0));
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
    for (const eye of eyes) eye.material = eerieEyeMat;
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
  rig.mouth.scale.set(isShocked ? 0.85 : isHappy ? 1.48 : isSad ? 0.82 : 1.2, Math.max(0.15, open), 0.35);
  rig.mouth.position.y = isSad ? -0.086 : -0.078;
}

export function characterCacheStats() {
  return { geometries: geoCache.size, materials: matCache.size };
}
