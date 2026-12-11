/**
 * Compound 3D Prop, Architecture & Character Library for 3d-diorama.
 * Every prop returns a THREE.Group with bottom-center origin (y = 0),
 * castShadow = true, receiveShadow = true, and procedural CanvasTexture / PBR materials.
 */

import { buildCharacter3D, animateCharacter3D, DEFAULT_LOOK } from "./character3d.js";

const textureCache = new Map();

function makeCanvasTexture(THREE, key, width, height, drawFn, repeatX = 1, repeatY = 1) {
  const cacheKey = `${key}:${width}x${height}:${repeatX}x${repeatY}`;
  if (textureCache.has(cacheKey)) return textureCache.get(cacheKey);
  if (typeof document === "undefined") return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  textureCache.set(cacheKey, tex);
  return tex;
}

function getWoodTexture(THREE, base = "#7c5234", grain = "#593821") {
  return makeCanvasTexture(THREE, `wood-${base}-${grain}`, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = grain;
    ctx.lineWidth = 2;
    for (let y = 4; y < h; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.33, y + ((y % 2) ? 2 : -2), w * 0.66, y - 1, w, y);
      ctx.stroke();
    }
  });
}

function getScreenTexture(THREE, accent = "#38bdf8") {
  return makeCanvasTexture(THREE, `screen-${accent}`, 256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#162238";
    ctx.fillRect(10, 10, w - 20, 22);
    ctx.fillStyle = accent;
    ctx.fillRect(18, 16, 48, 10);
    for (let i = 0; i < 6; i++) {
      const y = 44 + i * 16;
      const barW = 60 + ((i * 47) % 130);
      ctx.fillStyle = i % 2 === 0 ? accent : "#94a3b8";
      ctx.fillRect(18, y, barW, 8);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(150, 128);
    ctx.lineTo(175, 96);
    ctx.lineTo(200, 112);
    ctx.lineTo(234, 72);
    ctx.stroke();
  });
}

function getClockTexture(THREE) {
  return makeCanvasTexture(THREE, "clock-face", 128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5;
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
      ctx.lineTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52);
      ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
      ctx.stroke();
    }
    // Hour & minute hands
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 22, cy - 16);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 6, cy - 38);
    ctx.stroke();
  });
}

function getAwningTexture(THREE, colorA = "#dc2626", colorB = "#f8fafc") {
  return makeCanvasTexture(THREE, `awning-${colorA}-${colorB}`, 128, 64, (ctx, w, h) => {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(i * sw, 0, sw + 1, h);
    }
  });
}

function enableShadows(group) {
  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return group;
}

function stdMat(THREE, opts = {}) {
  return new THREE.MeshStandardMaterial({
    roughness: 0.65,
    metalness: 0.1,
    ...opts,
  });
}

function addBox(THREE, parent, w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

/* ===========================
 *  CHARACTERS (Stylized Articulated)
 * =========================== */
function buildCharacter(THREE, opts = {}) {
  const look = opts.look
    ? opts.look
    : {
        ...DEFAULT_LOOK,
        outfit: {
          ...DEFAULT_LOOK.outfit,
          top: {
            ...DEFAULT_LOOK.outfit.top,
            ...(opts.color ? { color: typeof opts.color === "number" ? `#${opts.color.toString(16).padStart(6, "0")}` : opts.color } : {}),
          },
        },
      };
  return buildCharacter3D(THREE, look, { pose: opts.pose || "idle", seed: opts.seed ?? 1 });
}

export function animateCharacterPose(group, pose = "idle", t = 0, opts = {}) {
  return animateCharacter3D(group, pose, t, opts);
}

/* ===========================
 *  FURNITURE & EVERYDAY PROPS
 * =========================== */
function buildDesk(THREE, opts = {}) {
  const g = new THREE.Group();
  const woodTex = getWoodTexture(THREE);
  const woodMat = stdMat(THREE, { color: opts.color ?? 0x9a6b44, map: woodTex, roughness: 0.58 });
  const metalMat = stdMat(THREE, { color: 0x334155, roughness: 0.38, metalness: 0.6 });

  addBox(THREE, g, 1.6, 0.07, 0.85, woodMat, 0, 0.76, 0);
  addBox(THREE, g, 1.5, 0.14, 0.76, woodMat, 0, 0.66, 0);
  // Drawer front + handle
  addBox(THREE, g, 0.56, 0.11, 0.03, stdMat(THREE, { color: 0x7c5234, roughness: 0.6 }), 0.38, 0.66, 0.39);
  addBox(THREE, g, 0.14, 0.025, 0.03, metalMat, 0.38, 0.66, 0.415);

  for (const lx of [-0.72, 0.72]) {
    for (const lz of [-0.36, 0.36]) {
      addBox(THREE, g, 0.06, 0.74, 0.06, metalMat, lx, 0.37, lz);
    }
  }
  return enableShadows(g);
}

function buildChair(THREE, opts = {}) {
  const g = new THREE.Group();
  const woodMat = stdMat(THREE, { color: opts.color ?? 0x8b5e3c, map: getWoodTexture(THREE), roughness: 0.6 });
  const cushionMat = stdMat(THREE, { color: 0x334155, roughness: 0.75 });

  addBox(THREE, g, 0.52, 0.06, 0.5, cushionMat, 0, 0.47, 0);
  addBox(THREE, g, 0.54, 0.04, 0.52, woodMat, 0, 0.43, 0);
  for (const lx of [-0.22, 0.22]) {
    for (const lz of [-0.21, 0.21]) {
      addBox(THREE, g, 0.05, 0.42, 0.05, woodMat, lx, 0.21, lz);
    }
  }
  // Backrest
  addBox(THREE, g, 0.05, 0.56, 0.05, woodMat, -0.22, 0.73, -0.21);
  addBox(THREE, g, 0.05, 0.56, 0.05, woodMat, 0.22, 0.73, -0.21);
  addBox(THREE, g, 0.5, 0.22, 0.05, cushionMat, 0, 0.86, -0.21);
  return enableShadows(g);
}

function buildBed(THREE, opts = {}) {
  const g = new THREE.Group();
  const woodMat = stdMat(THREE, { color: 0x6b4423, map: getWoodTexture(THREE), roughness: 0.62 });
  const sheetMat = stdMat(THREE, { color: 0xf1f5f9, roughness: 0.85 });
  const blanketMat = stdMat(THREE, { color: opts.color ?? 0x3b82f6, roughness: 0.8 });

  addBox(THREE, g, 1.35, 0.22, 2.0, woodMat, 0, 0.19, 0);
  addBox(THREE, g, 1.38, 0.85, 0.09, woodMat, 0, 0.43, -0.96);
  addBox(THREE, g, 1.26, 0.22, 1.88, sheetMat, 0, 0.4, 0.02);
  addBox(THREE, g, 1.28, 0.24, 1.25, blanketMat, 0, 0.41, 0.34);
  addBox(THREE, g, 0.48, 0.1, 0.3, sheetMat, -0.32, 0.55, -0.68, 0.12);
  addBox(THREE, g, 0.48, 0.1, 0.3, sheetMat, 0.32, 0.55, -0.68, 0.12);
  return enableShadows(g);
}

function buildSofa(THREE, opts = {}) {
  const g = new THREE.Group();
  const fabricMat = stdMat(THREE, { color: opts.color ?? 0x475569, roughness: 0.85 });
  const legMat = stdMat(THREE, { color: 0x3f2a1d, roughness: 0.5 });

  addBox(THREE, g, 1.9, 0.26, 0.86, fabricMat, 0, 0.23, 0);
  addBox(THREE, g, 1.6, 0.14, 0.78, stdMat(THREE, { color: 0x64748b, roughness: 0.82 }), 0, 0.42, 0.04);
  addBox(THREE, g, 1.9, 0.56, 0.22, fabricMat, 0, 0.58, -0.33);
  addBox(THREE, g, 0.2, 0.42, 0.86, fabricMat, -0.88, 0.48, 0);
  addBox(THREE, g, 0.2, 0.42, 0.86, fabricMat, 0.88, 0.48, 0);
  for (const lx of [-0.84, 0.84]) {
    for (const lz of [-0.35, 0.35]) {
      addBox(THREE, g, 0.07, 0.12, 0.07, legMat, lx, 0.06, lz);
    }
  }
  return enableShadows(g);
}

function buildTable(THREE, opts = {}) {
  const g = new THREE.Group();
  const woodMat = stdMat(THREE, { color: opts.color ?? 0x9c6b43, map: getWoodTexture(THREE), roughness: 0.52 });
  addBox(THREE, g, 1.3, 0.07, 1.0, woodMat, 0, 0.74, 0);
  for (const lx of [-0.54, 0.54]) {
    for (const lz of [-0.4, 0.4]) {
      addBox(THREE, g, 0.07, 0.72, 0.07, woodMat, lx, 0.36, lz);
    }
  }
  return enableShadows(g);
}

function buildLamp(THREE, opts = {}) {
  const g = new THREE.Group();
  const brassMat = stdMat(THREE, { color: 0xd4a359, roughness: 0.3, metalness: 0.75 });
  const shadeMat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0xfff3d1,
    emissive: 0xffb347,
    emissiveIntensity: 0.65,
    roughness: 0.5,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 20), brassMat);
  base.position.set(0, 0.03, 0);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.8, 14), brassMat);
  stem.position.set(0, 0.45, 0);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 0.34, 24, 1, true), shadeMat);
  shade.material.side = THREE.DoubleSide;
  shade.position.set(0, 0.92, 0);

  const bulb = new THREE.PointLight(0xffcb77, 1.4, 5.5, 1.6);
  bulb.position.set(0, 0.86, 0);

  g.add(base, stem, shade, bulb);
  return enableShadows(g);
}

function buildMonitor(THREE, opts = {}) {
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.4, metalness: 0.4 });
  const screenTex = getScreenTexture(THREE, opts.accent || "#38bdf8");
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: screenTex,
    emissive: 0x38bdf8,
    emissiveMap: screenTex,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });

  addBox(THREE, g, 0.38, 0.04, 0.28, bodyMat, 0, 0.02, 0);
  addBox(THREE, g, 0.08, 0.28, 0.06, bodyMat, 0, 0.16, -0.05);
  addBox(THREE, g, 0.98, 0.6, 0.05, bodyMat, 0, 0.54, 0);
  addBox(THREE, g, 0.9, 0.52, 0.02, screenMat, 0, 0.54, 0.024);
  return enableShadows(g);
}

function buildLaptop(THREE, opts = {}) {
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: 0xcbd5e1, roughness: 0.35, metalness: 0.65 });
  const keyMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.6 });
  const screenTex = getScreenTexture(THREE, opts.accent || "#a78bfa");
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: screenTex,
    emissive: 0x818cf8,
    emissiveMap: screenTex,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });

  addBox(THREE, g, 0.56, 0.03, 0.38, bodyMat, 0, 0.015, 0);
  addBox(THREE, g, 0.48, 0.01, 0.22, keyMat, 0, 0.033, -0.04);

  const lid = new THREE.Group();
  lid.position.set(0, 0.03, -0.18);
  lid.rotation.x = -0.25;
  addBox(THREE, lid, 0.56, 0.36, 0.02, bodyMat, 0, 0.18, 0);
  addBox(THREE, lid, 0.5, 0.31, 0.012, screenMat, 0, 0.18, 0.012);
  g.add(lid);
  return enableShadows(g);
}

function buildBookshelf(THREE, opts = {}) {
  const g = new THREE.Group();
  const woodMat = stdMat(THREE, { color: opts.color ?? 0x6b4423, map: getWoodTexture(THREE), roughness: 0.65 });
  addBox(THREE, g, 1.1, 1.85, 0.04, woodMat, 0, 0.925, -0.18);
  addBox(THREE, g, 0.05, 1.85, 0.38, woodMat, -0.525, 0.925, 0);
  addBox(THREE, g, 0.05, 1.85, 0.38, woodMat, 0.525, 0.925, 0);

  const bookColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899];
  for (let s = 0; s < 4; s++) {
    const sy = 0.12 + s * 0.48;
    addBox(THREE, g, 1.0, 0.04, 0.36, woodMat, 0, sy, 0);
    if (s < 3) {
      for (let b = 0; b < 6; b++) {
        const bh = 0.24 + ((b + s) % 3) * 0.04;
        const bMat = stdMat(THREE, { color: bookColors[(b + s * 2) % bookColors.length], roughness: 0.6 });
        addBox(THREE, g, 0.075, bh, 0.24, bMat, -0.36 + b * 0.11, sy + 0.02 + bh / 2, 0.02);
      }
    }
  }
  addBox(THREE, g, 1.1, 0.05, 0.4, woodMat, 0, 1.85, 0);
  return enableShadows(g);
}

function buildCabinet(THREE, opts = {}) {
  const g = new THREE.Group();
  const mat = stdMat(THREE, { color: opts.color ?? 0x475569, roughness: 0.5, metalness: 0.25 });
  const handleMat = stdMat(THREE, { color: 0xe2e8f0, roughness: 0.25, metalness: 0.8 });

  addBox(THREE, g, 0.96, 1.5, 0.52, mat, 0, 0.75, 0);
  addBox(THREE, g, 0.44, 1.36, 0.03, mat, -0.23, 0.75, 0.265);
  addBox(THREE, g, 0.44, 1.36, 0.03, mat, 0.23, 0.75, 0.265);
  addBox(THREE, g, 0.03, 0.18, 0.03, handleMat, -0.06, 0.78, 0.29);
  addBox(THREE, g, 0.03, 0.18, 0.03, handleMat, 0.06, 0.78, 0.29);
  return enableShadows(g);
}

function buildClock(THREE, opts = {}) {
  const g = new THREE.Group();
  const frameMat = stdMat(THREE, { color: opts.color ?? 0x334155, roughness: 0.35, metalness: 0.5 });
  const faceMat = stdMat(THREE, { color: 0xffffff, map: getClockTexture(THREE), roughness: 0.4 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 28), frameMat);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.44, 0);

  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 28), faceMat);
  face.rotation.x = Math.PI / 2;
  face.position.set(0, 0.44, 0.05);

  addBox(THREE, g, 0.48, 0.06, 0.22, frameMat, 0, 0.03, 0);
  g.add(body, face);
  return enableShadows(g);
}

function buildCrate(THREE, opts = {}) {
  const g = new THREE.Group();
  const woodMat = stdMat(THREE, { color: opts.color ?? 0xa47148, map: getWoodTexture(THREE), roughness: 0.75 });
  const trimMat = stdMat(THREE, { color: 0x7c5234, roughness: 0.8 });
  addBox(THREE, g, 0.9, 0.9, 0.9, woodMat, 0, 0.45, 0);
  addBox(THREE, g, 0.94, 0.1, 0.94, trimMat, 0, 0.05, 0);
  addBox(THREE, g, 0.94, 0.1, 0.94, trimMat, 0, 0.85, 0);
  addBox(THREE, g, 0.09, 0.96, 0.09, trimMat, 0, 0.45, 0.43, 0, 0, 0.78);
  return enableShadows(g);
}

function buildBarrel(THREE, opts = {}) {
  const g = new THREE.Group();
  const woodMat = stdMat(THREE, { color: opts.color ?? 0x8b5a2b, map: getWoodTexture(THREE), roughness: 0.7 });
  const bandMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.35, metalness: 0.75 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.36, 0.95, 20), woodMat);
  body.position.set(0, 0.475, 0);
  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.07, 20), bandMat);
  band1.position.set(0, 0.22, 0);
  const band2 = band1.clone();
  band2.position.y = 0.72;
  g.add(body, band1, band2);
  return enableShadows(g);
}

function buildPedestalObject(THREE, opts = {}) {
  const g = new THREE.Group();
  const stoneMat = stdMat(THREE, { color: 0x334155, roughness: 0.45, metalness: 0.3 });
  const gemMat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0xfbbf24,
    emissive: opts.color ?? 0xf59e0b,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.7,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.85, 24), stoneMat);
  plinth.position.set(0, 0.425, 0);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), gemMat);
  gem.position.set(0, 1.28, 0);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.035, 12, 32), gemMat);
  ring.position.set(0, 1.28, 0);
  ring.rotation.x = 0.45;
  g.add(plinth, gem, ring);
  return enableShadows(g);
}

function buildPillar(THREE, opts = {}) {
  const g = new THREE.Group();
  const mat = stdMat(THREE, { color: opts.color ?? 0xcbd5e1, roughness: 0.5, metalness: 0.1 });
  addBox(THREE, g, 0.85, 0.16, 0.85, mat, 0, 0.08, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.9, 18), mat);
  shaft.position.set(0, 1.11, 0);
  g.add(shaft);
  addBox(THREE, g, 0.82, 0.16, 0.82, mat, 0, 2.14, 0);
  return enableShadows(g);
}

/* ===========================
 *  HOUSES, BUILDINGS & ARCH
 * =========================== */
function buildHouse(THREE, opts = {}) {
  const g = new THREE.Group();
  const wallMat = stdMat(THREE, { color: opts.color ?? 0xf3e5d0, roughness: 0.82 });
  const roofMat = stdMat(THREE, { color: 0xb43c32, roughness: 0.62 });
  const trimMat = stdMat(THREE, { color: 0xf8fafc, roughness: 0.55 });
  const stoneMat = stdMat(THREE, { color: 0x64748b, roughness: 0.85 });
  const woodMat = stdMat(THREE, { color: 0x6b4423, map: getWoodTexture(THREE), roughness: 0.62 });
  const shutterMat = stdMat(THREE, { color: 0x3b6e8c, roughness: 0.65 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfff7d6,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });

  // Stone foundation + porch steps
  addBox(THREE, g, 2.72, 0.22, 2.25, stoneMat, 0, 0.11, 0);
  addBox(THREE, g, 0.96, 0.14, 0.55, stoneMat, 0, 0.07, 1.32);
  addBox(THREE, g, 0.84, 0.08, 0.34, stoneMat, 0, 0.18, 1.24);

  // Main cottage walls + corner timber posts
  addBox(THREE, g, 2.48, 1.72, 2.02, wallMat, 0, 1.08, 0);
  for (const sx of [-1.24, 1.24]) {
    for (const sz of [-1.01, 1.01]) {
      addBox(THREE, g, 0.1, 1.74, 0.1, trimMat, sx, 1.08, sz);
    }
  }

  // Front & back gable triangles (extruded prism via 3-sided cylinder)
  const gableGeo = new THREE.CylinderGeometry(0, 1.48, 0.82, 4, 1);
  const gable = new THREE.Mesh(gableGeo, wallMat);
  gable.rotation.y = Math.PI / 4;
  gable.scale.set(1.18, 1.0, 0.96);
  gable.position.set(0, 2.34, 0);
  g.add(gable);

  // Pitched roof slabs with wide eaves + white fascia trim + ridge
  addBox(THREE, g, 1.78, 0.13, 2.46, roofMat, -0.7, 2.28, 0, 0, 0, 0.55);
  addBox(THREE, g, 1.78, 0.13, 2.46, roofMat, 0.7, 2.28, 0, 0, 0, -0.55);
  addBox(THREE, g, 0.24, 0.18, 2.5, roofMat, 0, 2.73, 0);
  addBox(THREE, g, 2.66, 0.08, 2.2, trimMat, 0, 1.92, 0);

  // Chimney with brick cap
  addBox(THREE, g, 0.34, 0.78, 0.34, stoneMat, 0.7, 2.62, -0.46);
  addBox(THREE, g, 0.42, 0.08, 0.42, roofMat, 0.7, 3.02, -0.46);

  // Framed door with porch canopy & brass knob
  addBox(THREE, g, 0.62, 1.06, 0.08, trimMat, 0, 0.74, 1.02);
  addBox(THREE, g, 0.5, 0.98, 0.09, woodMat, 0, 0.71, 1.04);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 10), stdMat(THREE, { color: 0xfbbf24, metalness: 0.8, roughness: 0.25 }));
  knob.position.set(0.16, 0.68, 1.1);
  g.add(knob);
  addBox(THREE, g, 0.95, 0.08, 0.48, roofMat, 0, 1.32, 1.24, 0.24, 0, 0);

  // Framed windows with mullions, sills, and shutters
  for (const wx of [-0.76, 0.76]) {
    addBox(THREE, g, 0.5, 0.5, 0.07, trimMat, wx, 1.2, 1.02);
    addBox(THREE, g, 0.42, 0.42, 0.08, winMat, wx, 1.2, 1.04);
    addBox(THREE, g, 0.44, 0.035, 0.1, trimMat, wx, 1.2, 1.06);
    addBox(THREE, g, 0.035, 0.44, 0.1, trimMat, wx, 1.2, 1.06);
    addBox(THREE, g, 0.58, 0.06, 0.14, trimMat, wx, 0.93, 1.06);
    addBox(THREE, g, 0.16, 0.46, 0.05, shutterMat, wx - 0.34, 1.2, 1.03);
    addBox(THREE, g, 0.16, 0.46, 0.05, shutterMat, wx + 0.34, 1.2, 1.03);
  }
  // Round attic window
  const atticFrame = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 10, 20), trimMat);
  atticFrame.position.set(0, 2.25, 1.03);
  const atticGlass = new THREE.Mesh(new THREE.CircleGeometry(0.15, 18), winMat);
  atticGlass.position.set(0, 2.25, 1.03);
  g.add(atticFrame, atticGlass);

  return enableShadows(g);
}

function buildBuilding(THREE, opts = {}) {
  const g = new THREE.Group();
  const seed = Number(opts.seed || 1);
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0x334155, roughness: 0.78, metalness: 0.12 });
  const trimMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.5 });
  const litMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const darkMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.25, metalness: 0.4 });

  addBox(THREE, g, 2.3, 3.8, 1.9, bodyMat, 0, 1.9, 0);
  addBox(THREE, g, 2.42, 0.14, 2.02, trimMat, 0, 3.84, 0);
  addBox(THREE, g, 0.55, 0.32, 0.45, trimMat, -0.45, 4.04, -0.2);

  // Entrance
  addBox(THREE, g, 0.65, 0.85, 0.06, darkMat, 0, 0.425, 0.96);
  addBox(THREE, g, 0.85, 0.08, 0.35, trimMat, 0, 0.92, 1.08);

  // Seeded lit window grid (4 floors x 3 cols)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const hash = ((row * 7 + col * 13 + seed * 19) % 11);
      const isLit = hash < 6;
      addBox(
        THREE,
        g,
        0.38,
        0.42,
        0.04,
        isLit ? litMat : darkMat,
        (col - 1) * 0.64,
        1.35 + row * 0.62,
        0.96
      );
    }
  }
  return enableShadows(g);
}

function buildShopfront(THREE, opts = {}) {
  const g = new THREE.Group();
  const wallMat = stdMat(THREE, { color: opts.color ?? 0x475569, roughness: 0.72 });
  const awningMat = stdMat(THREE, { map: getAwningTexture(THREE), roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0xfde68a,
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.2,
  });
  const signMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });

  addBox(THREE, g, 2.6, 2.3, 1.5, wallMat, 0, 1.15, 0);
  addBox(THREE, g, 1.35, 1.05, 0.06, glassMat, -0.4, 0.78, 0.76);
  addBox(THREE, g, 0.56, 1.25, 0.06, stdMat(THREE, { color: 0x1e293b }), 0.74, 0.63, 0.76);
  addBox(THREE, g, 2.4, 0.14, 0.62, awningMat, 0, 1.52, 0.98, 0.35);
  addBox(THREE, g, 2.1, 0.34, 0.1, signMat, 0, 1.98, 0.78);
  return enableShadows(g);
}

function buildDoorframe(THREE, opts = {}) {
  const g = new THREE.Group();
  const frameMat = stdMat(THREE, { color: 0x334155, roughness: 0.5 });
  const doorMat = stdMat(THREE, { color: opts.color ?? 0x5c3a21, map: getWoodTexture(THREE), roughness: 0.6 });
  const handleMat = stdMat(THREE, { color: 0xfbbf24, roughness: 0.25, metalness: 0.85 });

  addBox(THREE, g, 0.14, 2.25, 0.2, frameMat, -0.56, 1.125, 0);
  addBox(THREE, g, 0.14, 2.25, 0.2, frameMat, 0.56, 1.125, 0);
  addBox(THREE, g, 1.26, 0.14, 0.22, frameMat, 0, 2.25, 0);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.48, 0, 0);
  doorPivot.rotation.y = opts.closed ? 0 : 0.28;
  addBox(THREE, doorPivot, 0.96, 2.15, 0.07, doorMat, 0.48, 1.08, 0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), handleMat);
  knob.position.set(0.86, 1.02, 0.06);
  doorPivot.add(knob);
  g.add(doorPivot);
  g.userData.doorPivot = doorPivot;

  const underLight = new THREE.PointLight(0xffb74d, 1.2, 4.5);
  underLight.position.set(0, 0.25, -0.35);
  g.add(underLight);
  return enableShadows(g);
}

function buildWindowFrame(THREE, opts = {}) {
  const g = new THREE.Group();
  const frameMat = stdMat(THREE, { color: 0x475569, roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0x93c5fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.2,
  });

  addBox(THREE, g, 1.3, 0.1, 0.24, frameMat, 0, 0.05, 0);
  addBox(THREE, g, 1.26, 0.08, 0.18, frameMat, 0, 1.36, 0);
  addBox(THREE, g, 0.08, 1.32, 0.18, frameMat, -0.59, 0.71, 0);
  addBox(THREE, g, 0.08, 1.32, 0.18, frameMat, 0.59, 0.71, 0);
  addBox(THREE, g, 1.1, 1.22, 0.03, glassMat, 0, 0.71, 0);
  addBox(THREE, g, 0.04, 1.22, 0.07, frameMat, 0, 0.71, 0);
  addBox(THREE, g, 1.1, 0.04, 0.07, frameMat, 0, 0.71, 0);
  return enableShadows(g);
}

function buildStreetlamp(THREE, opts = {}) {
  const g = new THREE.Group();
  const ironMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: opts.color ?? 0xffcc66,
    emissiveIntensity: 1.4,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.28, 14), ironMat);
  base.position.set(0, 0.14, 0);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 2.7, 14), ironMat);
  pole.position.set(0, 1.5, 0);
  addBox(THREE, g, 0.58, 0.07, 0.07, ironMat, 0.24, 2.82, 0);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.22, 12), bulbMat);
  head.position.set(0.48, 2.7, 0);

  const light = new THREE.PointLight(0xffcb77, 1.8, 9, 1.5);
  light.position.set(0.48, 2.55, 0);
  g.add(base, pole, head, light);
  return enableShadows(g);
}

function buildTree(THREE, opts = {}) {
  const g = new THREE.Group();
  const trunkMat = stdMat(THREE, { color: 0x6b4423, map: getWoodTexture(THREE, "#6b4423", "#4a2c15"), roughness: 0.86 });
  const leafMain = stdMat(THREE, { color: opts.color ?? 0x2f855a, roughness: 0.74 });
  const leafLight = stdMat(THREE, { color: 0x48bb78, roughness: 0.72 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 1.25, 12), trunkMat);
  trunk.position.set(0, 0.625, 0);
  g.add(trunk);

  const puffs = [
    { x: 0, y: 1.55, z: 0, r: 0.62, m: leafMain },
    { x: -0.36, y: 1.42, z: 0.14, r: 0.42, m: leafMain },
    { x: 0.36, y: 1.45, z: -0.1, r: 0.44, m: leafMain },
    { x: 0.06, y: 1.98, z: 0.08, r: 0.46, m: leafLight },
    { x: -0.22, y: 1.82, z: -0.18, r: 0.36, m: leafLight },
  ];
  for (const p of puffs) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(p.r, 16, 12), p.m);
    s.position.set(p.x, p.y, p.z);
    g.add(s);
  }
  return enableShadows(g);
}

function buildCar(THREE, opts = {}) {
  const g = new THREE.Group();
  const paintMat = stdMat(THREE, { color: opts.color ?? 0xdc2626, roughness: 0.3, metalness: 0.45 });
  const cabinMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.2, metalness: 0.5 });
  const tireMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.85 });
  const headLightMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.2 });
  const tailLightMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.9 });

  addBox(THREE, g, 1.15, 0.42, 2.3, paintMat, 0, 0.42, 0);
  addBox(THREE, g, 0.98, 0.36, 1.22, cabinMat, 0, 0.78, -0.08);
  // Headlights & taillights
  addBox(THREE, g, 0.2, 0.1, 0.04, headLightMat, -0.36, 0.44, 1.16);
  addBox(THREE, g, 0.2, 0.1, 0.04, headLightMat, 0.36, 0.44, 1.16);
  addBox(THREE, g, 0.22, 0.1, 0.04, tailLightMat, -0.36, 0.44, -1.16);
  addBox(THREE, g, 0.22, 0.1, 0.04, tailLightMat, 0.36, 0.44, -1.16);

  for (const wx of [-0.58, 0.58]) {
    for (const wz of [-0.72, 0.72]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 18), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.22, wz);
      g.add(wheel);
    }
  }
  return enableShadows(g);
}

/* ===========================
 *  GENRE PROPS (School, Shop, Hospital, Detective, Outdoor)
 * =========================== */
function buildSchoolDesk(THREE) {
  const g = new THREE.Group();
  const wood = stdMat(THREE, { color: 0xc2935c, map: getWoodTexture(THREE, "#c2935c", "#9c6f3e"), roughness: 0.6 });
  const metal = stdMat(THREE, { color: 0x475569, metalness: 0.55, roughness: 0.4 });
  addBox(THREE, g, 0.92, 0.07, 0.58, wood, 0, 0.74, 0);
  addBox(THREE, g, 0.82, 0.12, 0.46, wood, 0, 0.64, -0.02);
  for (const sx of [-0.38, 0.38]) {
    for (const sz of [-0.22, 0.22]) {
      addBox(THREE, g, 0.05, 0.72, 0.05, metal, sx, 0.36, sz);
    }
  }
  return enableShadows(g);
}

function buildBlackboard(THREE) {
  const g = new THREE.Group();
  const frame = stdMat(THREE, { color: 0x92400e, roughness: 0.65 });
  const board = stdMat(THREE, { color: 0x14532d, roughness: 0.85 });
  const chalk = stdMat(THREE, { color: 0xf8fafc, roughness: 0.9 });
  addBox(THREE, g, 2.55, 1.35, 0.09, frame, 0, 1.65, 0);
  addBox(THREE, g, 2.38, 1.18, 0.11, board, 0, 1.65, 0.01);
  addBox(THREE, g, 2.45, 0.07, 0.16, frame, 0, 0.96, 0.06);
  addBox(THREE, g, 0.22, 0.04, 0.05, chalk, -0.6, 1.01, 0.1);
  addBox(THREE, g, 0.85, 0.035, 0.02, chalk, -0.4, 1.85, 0.07);
  addBox(THREE, g, 0.65, 0.035, 0.02, chalk, -0.5, 1.62, 0.07);
  return enableShadows(g);
}

function buildCounter(THREE, opts = {}) {
  const g = new THREE.Group();
  const base = stdMat(THREE, { color: opts.color ?? 0x78350f, map: getWoodTexture(THREE), roughness: 0.65 });
  const top = stdMat(THREE, { color: 0xf8fafc, roughness: 0.35 });
  addBox(THREE, g, 2.3, 0.9, 0.74, base, 0, 0.45, 0);
  addBox(THREE, g, 2.42, 0.09, 0.84, top, 0, 0.94, 0);
  return enableShadows(g);
}

function buildCashRegister(THREE) {
  const g = new THREE.Group();
  const body = stdMat(THREE, { color: 0x334155, roughness: 0.45, metalness: 0.3 });
  const screen = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 });
  addBox(THREE, g, 0.48, 0.18, 0.42, body, 0, 0.09, 0);
  addBox(THREE, g, 0.42, 0.22, 0.3, body, 0, 0.28, -0.04);
  addBox(THREE, g, 0.24, 0.12, 0.04, screen, 0, 0.44, -0.1);
  return enableShadows(g);
}

function buildCoffeeMachine(THREE) {
  const g = new THREE.Group();
  const steel = stdMat(THREE, { color: 0xcbd5e1, metalness: 0.75, roughness: 0.25 });
  const dark = stdMat(THREE, { color: 0x1e293b, roughness: 0.4 });
  addBox(THREE, g, 0.56, 0.56, 0.44, steel, 0, 0.28, 0);
  addBox(THREE, g, 0.46, 0.24, 0.14, dark, 0, 0.2, 0.18);
  addBox(THREE, g, 0.12, 0.12, 0.12, stdMat(THREE, { color: 0xf8fafc }), -0.1, 0.14, 0.22);
  addBox(THREE, g, 0.12, 0.12, 0.12, stdMat(THREE, { color: 0xf8fafc }), 0.1, 0.14, 0.22);
  return enableShadows(g);
}

function buildHospitalBed(THREE) {
  const g = new THREE.Group();
  const frame = stdMat(THREE, { color: 0xe2e8f0, metalness: 0.45, roughness: 0.35 });
  const sheet = stdMat(THREE, { color: 0xf0fdfa, roughness: 0.8 });
  const blanket = stdMat(THREE, { color: 0x38bdf8, roughness: 0.78 });
  addBox(THREE, g, 1.32, 0.14, 2.0, frame, 0, 0.48, 0);
  addBox(THREE, g, 1.24, 0.2, 1.9, sheet, 0, 0.65, 0);
  addBox(THREE, g, 1.26, 0.22, 1.15, blanket, 0, 0.66, 0.36);
  addBox(THREE, g, 0.68, 0.14, 0.36, stdMat(THREE, { color: 0xffffff }), 0, 0.8, -0.68);
  addBox(THREE, g, 1.34, 0.78, 0.08, frame, 0, 0.78, -0.98);
  addBox(THREE, g, 1.34, 0.54, 0.08, frame, 0, 0.66, 0.98);
  for (const sx of [-0.58, 0.58]) {
    for (const sz of [-0.88, 0.88]) {
      addBox(THREE, g, 0.07, 0.44, 0.07, frame, sx, 0.22, sz);
    }
  }
  return enableShadows(g);
}

function buildIvStand(THREE) {
  const g = new THREE.Group();
  const steel = stdMat(THREE, { color: 0xcbd5e1, metalness: 0.8, roughness: 0.2 });
  const bag = stdMat(THREE, { color: 0xbae6fd, roughness: 0.25 });
  addBox(THREE, g, 0.44, 0.04, 0.06, steel, 0, 0.04, 0);
  addBox(THREE, g, 0.06, 0.04, 0.44, steel, 0, 0.04, 0);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.95, 12), steel);
  pole.position.set(0, 1.0, 0);
  g.add(pole);
  addBox(THREE, g, 0.32, 0.03, 0.03, steel, 0, 1.96, 0);
  addBox(THREE, g, 0.12, 0.22, 0.06, bag, 0.14, 1.78, 0);
  return enableShadows(g);
}

function buildMedicalCart(THREE) {
  const g = new THREE.Group();
  const body = stdMat(THREE, { color: 0xf8fafc, roughness: 0.4 });
  const accent = stdMat(THREE, { color: 0x0ea5e9, roughness: 0.45 });
  addBox(THREE, g, 0.82, 0.82, 0.54, body, 0, 0.48, 0);
  addBox(THREE, g, 0.72, 0.18, 0.04, accent, 0, 0.7, 0.27);
  addBox(THREE, g, 0.72, 0.18, 0.04, accent, 0, 0.46, 0.27);
  addBox(THREE, g, 0.72, 0.18, 0.04, accent, 0, 0.22, 0.27);
  return enableShadows(g);
}

function buildEvidenceBoard(THREE) {
  const g = new THREE.Group();
  const frame = stdMat(THREE, { color: 0x78350f, roughness: 0.65 });
  const cork = stdMat(THREE, { color: 0xb08968, roughness: 0.88 });
  const paper = stdMat(THREE, { color: 0xfefce8, roughness: 0.75 });
  const red = stdMat(THREE, { color: 0xdc2626, roughness: 0.5 });
  addBox(THREE, g, 2.15, 1.35, 0.09, frame, 0, 1.62, 0);
  addBox(THREE, g, 2.0, 1.2, 0.1, cork, 0, 1.62, 0.01);
  // Clues + red strings
  addBox(THREE, g, 0.34, 0.38, 0.02, paper, -0.62, 1.82, 0.07, 0, 0, 0.06);
  addBox(THREE, g, 0.36, 0.34, 0.02, paper, 0.04, 1.68, 0.07, 0, 0, -0.05);
  addBox(THREE, g, 0.34, 0.4, 0.02, paper, 0.64, 1.8, 0.07, 0, 0, 0.04);
  addBox(THREE, g, 0.32, 0.28, 0.02, paper, -0.28, 1.34, 0.07);
  addBox(THREE, g, 0.68, 0.02, 0.02, red, -0.3, 1.75, 0.085, 0, 0, -0.2);
  addBox(THREE, g, 0.64, 0.02, 0.02, red, 0.34, 1.74, 0.085, 0, 0, 0.18);
  addBox(THREE, g, 0.56, 0.02, 0.02, red, -0.45, 1.56, 0.085, 0, 0, -0.78);
  return enableShadows(g);
}

function buildFilingCabinet(THREE) {
  const g = new THREE.Group();
  const metal = stdMat(THREE, { color: 0x475569, metalness: 0.45, roughness: 0.45 });
  const handle = stdMat(THREE, { color: 0xcbd5e1, metalness: 0.8, roughness: 0.2 });
  addBox(THREE, g, 0.68, 1.44, 0.6, metal, 0, 0.72, 0);
  for (let i = 0; i < 4; i++) {
    const y = 0.22 + i * 0.34;
    addBox(THREE, g, 0.58, 0.28, 0.04, stdMat(THREE, { color: 0x334155 }), 0, y, 0.3);
    addBox(THREE, g, 0.18, 0.04, 0.05, handle, 0, y + 0.02, 0.33);
  }
  return enableShadows(g);
}

function buildBench(THREE) {
  const g = new THREE.Group();
  const wood = stdMat(THREE, { color: 0x92400e, map: getWoodTexture(THREE), roughness: 0.7 });
  const iron = stdMat(THREE, { color: 0x1e293b, metalness: 0.6, roughness: 0.45 });
  addBox(THREE, g, 1.62, 0.08, 0.52, wood, 0, 0.46, 0);
  addBox(THREE, g, 1.62, 0.38, 0.07, wood, 0, 0.76, -0.24, -0.15, 0, 0);
  for (const sx of [-0.68, 0.68]) {
    addBox(THREE, g, 0.08, 0.46, 0.48, iron, sx, 0.23, 0);
  }
  return enableShadows(g);
}

function buildVendingMachine(THREE) {
  const g = new THREE.Group();
  const body = stdMat(THREE, { color: 0xdc2626, roughness: 0.4, metalness: 0.25 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0xbae6fd, emissiveIntensity: 0.45, roughness: 0.15 });
  const dark = stdMat(THREE, { color: 0x1e293b, roughness: 0.5 });
  addBox(THREE, g, 1.04, 1.96, 0.76, body, 0, 0.98, 0);
  addBox(THREE, g, 0.68, 1.15, 0.05, glass, -0.1, 1.28, 0.38);
  addBox(THREE, g, 0.7, 0.28, 0.08, dark, -0.1, 0.32, 0.37);
  addBox(THREE, g, 0.18, 0.44, 0.05, dark, 0.36, 1.05, 0.38);
  return enableShadows(g);
}

/* ===========================
 *  PUBLIC BUILDER API
 * =========================== */
function buildBuffalo(THREE, opts = {}) {
  // Roblox-style low-poly water buffalo (ควายอีสาน)
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0x2f353d, roughness: 0.82 });
  const snoutMat = stdMat(THREE, { color: 0x4b5563, roughness: 0.75 });
  const hornMat = stdMat(THREE, { color: 0xd6d3d1, roughness: 0.55 });
  const hoofMat = stdMat(THREE, { color: 0x111827, roughness: 0.65 });
  const eyeMat = stdMat(THREE, { color: 0x09090b, roughness: 0.2 });

  addBox(THREE, g, 0.72, 0.66, 1.38, bodyMat, 0, 0.84, 0);
  addBox(THREE, g, 0.64, 0.18, 0.48, bodyMat, 0, 1.2, 0.28);
  addBox(THREE, g, 0.44, 0.42, 0.48, bodyMat, 0, 0.96, 0.84, 0.12, 0, 0);
  addBox(THREE, g, 0.34, 0.24, 0.2, snoutMat, 0, 0.86, 1.12);
  addBox(THREE, g, 0.05, 0.07, 0.05, eyeMat, -0.22, 1.03, 0.96);
  addBox(THREE, g, 0.05, 0.07, 0.05, eyeMat, 0.22, 1.03, 0.96);
  addBox(THREE, g, 0.18, 0.09, 0.12, bodyMat, -0.28, 1.08, 0.74, 0, 0, -0.25);
  addBox(THREE, g, 0.18, 0.09, 0.12, bodyMat, 0.28, 1.08, 0.74, 0, 0, 0.25);
  // Sweeping curved buffalo horns
  addBox(THREE, g, 0.36, 0.09, 0.09, hornMat, -0.34, 1.18, 0.78, 0, -0.28, 0.2);
  addBox(THREE, g, 0.09, 0.28, 0.09, hornMat, -0.52, 1.31, 0.72, -0.18, 0, -0.35);
  addBox(THREE, g, 0.36, 0.09, 0.09, hornMat, 0.34, 1.18, 0.78, 0, 0.28, -0.2);
  addBox(THREE, g, 0.09, 0.28, 0.09, hornMat, 0.52, 1.31, 0.72, -0.18, 0, 0.35);
  for (const [lx, lz] of [[-0.24, 0.46], [0.24, 0.46], [-0.24, -0.46], [0.24, -0.46]]) {
    addBox(THREE, g, 0.18, 0.52, 0.18, bodyMat, lx, 0.32, lz);
    addBox(THREE, g, 0.19, 0.1, 0.2, hoofMat, lx, 0.05, lz);
  }
  addBox(THREE, g, 0.07, 0.46, 0.07, bodyMat, 0, 0.68, -0.74, -0.25, 0, 0);
  addBox(THREE, g, 0.11, 0.14, 0.11, hoofMat, 0, 0.44, -0.82);
  return enableShadows(g);
}

function buildBird(THREE, opts = {}) {
  // Roblox-style low-poly bird (นก)
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0x38bdf8, roughness: 0.55 });
  const bellyMat = stdMat(THREE, { color: 0xf8fafc, roughness: 0.6 });
  const wingMat = stdMat(THREE, { color: 0x0284c7, roughness: 0.5 });
  const beakMat = stdMat(THREE, { color: 0xf59e0b, roughness: 0.45 });
  const eyeMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.2 });

  addBox(THREE, g, 0.26, 0.24, 0.36, bodyMat, 0, 0.28, 0);
  addBox(THREE, g, 0.22, 0.14, 0.28, bellyMat, 0, 0.21, 0.03);
  addBox(THREE, g, 0.2, 0.2, 0.2, bodyMat, 0, 0.44, 0.14);
  addBox(THREE, g, 0.08, 0.06, 0.12, beakMat, 0, 0.42, 0.28);
  addBox(THREE, g, 0.04, 0.04, 0.04, eyeMat, -0.09, 0.47, 0.21);
  addBox(THREE, g, 0.04, 0.04, 0.04, eyeMat, 0.09, 0.47, 0.21);
  addBox(THREE, g, 0.06, 0.16, 0.28, wingMat, -0.16, 0.3, -0.02, 0, 0, -0.22);
  addBox(THREE, g, 0.06, 0.16, 0.28, wingMat, 0.16, 0.3, -0.02, 0, 0, 0.22);
  addBox(THREE, g, 0.18, 0.05, 0.22, wingMat, 0, 0.3, -0.25, 0.25, 0, 0);
  addBox(THREE, g, 0.04, 0.16, 0.04, beakMat, -0.07, 0.08, 0);
  addBox(THREE, g, 0.04, 0.16, 0.04, beakMat, 0.07, 0.08, 0);
  return enableShadows(g);
}

function buildDog(THREE, opts = {}) {
  // Roblox-style low-poly dog (หมา)
  const g = new THREE.Group();
  const furMat = stdMat(THREE, { color: opts.color ?? 0xc27838, roughness: 0.72 });
  const lightFur = stdMat(THREE, { color: 0xfde68a, roughness: 0.72 });
  const collarMat = stdMat(THREE, { color: 0xef4444, roughness: 0.45 });
  const noseMat = stdMat(THREE, { color: 0x111827, roughness: 0.25 });

  addBox(THREE, g, 0.34, 0.32, 0.66, furMat, 0, 0.44, 0);
  addBox(THREE, g, 0.28, 0.28, 0.3, furMat, 0, 0.64, 0.38);
  addBox(THREE, g, 0.16, 0.14, 0.18, lightFur, 0, 0.58, 0.58);
  addBox(THREE, g, 0.07, 0.05, 0.05, noseMat, 0, 0.62, 0.68);
  addBox(THREE, g, 0.04, 0.05, 0.04, noseMat, -0.09, 0.68, 0.52);
  addBox(THREE, g, 0.04, 0.05, 0.04, noseMat, 0.09, 0.68, 0.52);
  addBox(THREE, g, 0.08, 0.18, 0.12, furMat, -0.17, 0.68, 0.34, 0, 0, -0.18);
  addBox(THREE, g, 0.08, 0.18, 0.12, furMat, 0.17, 0.68, 0.34, 0, 0, 0.18);
  addBox(THREE, g, 0.32, 0.07, 0.12, collarMat, 0, 0.53, 0.28);
  for (const [lx, lz] of [[-0.12, 0.22], [0.12, 0.22], [-0.12, -0.22], [0.12, -0.22]]) {
    addBox(THREE, g, 0.1, 0.3, 0.1, furMat, lx, 0.15, lz);
  }
  addBox(THREE, g, 0.07, 0.28, 0.07, furMat, 0, 0.62, -0.36, -0.45, 0, 0);
  return enableShadows(g);
}

function buildCat(THREE, opts = {}) {
  // Roblox-style low-poly cat (แมว)
  const g = new THREE.Group();
  const furMat = stdMat(THREE, { color: opts.color ?? 0xf59e0b, roughness: 0.68 });
  const chestMat = stdMat(THREE, { color: 0xfef3c7, roughness: 0.7 });
  const noseMat = stdMat(THREE, { color: 0xf472b6, roughness: 0.4 });
  const eyeMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.2 });

  addBox(THREE, g, 0.26, 0.24, 0.54, furMat, 0, 0.34, 0);
  addBox(THREE, g, 0.2, 0.16, 0.12, chestMat, 0, 0.33, 0.24);
  addBox(THREE, g, 0.24, 0.22, 0.24, furMat, 0, 0.52, 0.3);
  addBox(THREE, g, 0.05, 0.04, 0.04, noseMat, 0, 0.49, 0.43);
  addBox(THREE, g, 0.04, 0.05, 0.04, eyeMat, -0.07, 0.55, 0.41);
  addBox(THREE, g, 0.04, 0.05, 0.04, eyeMat, 0.07, 0.55, 0.41);
  const earGeo = new THREE.ConeGeometry(0.06, 0.12, 4);
  const earL = new THREE.Mesh(earGeo, furMat);
  earL.position.set(-0.08, 0.68, 0.3);
  earL.rotation.y = Math.PI / 4;
  const earR = earL.clone();
  earR.position.x = 0.08;
  g.add(earL, earR);
  for (const [lx, lz] of [[-0.09, 0.18], [0.09, 0.18], [-0.09, -0.18], [0.09, -0.18]]) {
    addBox(THREE, g, 0.07, 0.24, 0.07, furMat, lx, 0.12, lz);
  }
  addBox(THREE, g, 0.05, 0.34, 0.05, furMat, 0, 0.54, -0.29, -0.22, 0, 0);
  addBox(THREE, g, 0.05, 0.14, 0.05, furMat, 0, 0.72, -0.24, 0.5, 0, 0);
  return enableShadows(g);
}

function buildSpeakerStack(THREE, opts = {}) {
  // Mor Lam PA Speaker Stack (ตู้เครื่องเสียงหน้าฮ้าน)
  const g = new THREE.Group();
  const cabMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.78 });
  const grillMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.65, metalness: 0.35 });
  const coneMat = stdMat(THREE, { color: 0x475569, roughness: 0.5, metalness: 0.3 });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.5 });

  for (let tier = 0; tier < 3; tier++) {
    const y = 0.42 + tier * 0.84;
    addBox(THREE, g, 0.95, 0.8, 0.8, cabMat, 0, y, 0);
    addBox(THREE, g, 0.84, 0.68, 0.04, grillMat, 0, y, 0.4);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 0.06, 12), coneMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(0, y, 0.43);
    g.add(cone);
    addBox(THREE, g, 0.08, 0.04, 0.03, ledMat, 0.34, y + 0.28, 0.42);
  }
  return enableShadows(g);
}

function buildBeerTable(THREE, opts = {}) {
  // Thai festival folding table with beer/liquor bottles, ice bucket & glasses
  const g = new THREE.Group();
  const topMat = stdMat(THREE, { color: 0xe2e8f0, roughness: 0.55 });
  const legMat = stdMat(THREE, { color: 0x475569, roughness: 0.5, metalness: 0.6 });
  const greenGlass = stdMat(THREE, { color: 0x15803d, roughness: 0.2 });
  const brownGlass = stdMat(THREE, { color: 0x78350f, roughness: 0.2 });
  const labelGold = stdMat(THREE, { color: 0xfacc15, roughness: 0.4 });
  const bucketRed = stdMat(THREE, { color: 0xdc2626, roughness: 0.45 });
  const iceMat = stdMat(THREE, { color: 0xe0f2fe, roughness: 0.15 });

  addBox(THREE, g, 1.35, 0.07, 0.85, topMat, 0, 0.74, 0);
  for (const [lx, lz] of [[-0.58, -0.34], [0.58, -0.34], [-0.58, 0.34], [0.58, 0.34]]) {
    addBox(THREE, g, 0.05, 0.72, 0.05, legMat, lx, 0.36, lz);
  }
  // Red ice bucket with ice cubes
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.24, 12), bucketRed);
  bucket.position.set(-0.36, 0.89, 0.04);
  g.add(bucket);
  addBox(THREE, g, 0.2, 0.07, 0.2, iceMat, -0.36, 1.01, 0.04);
  // Green beer bottles & brown liquor bottle
  for (const [bx, bz, isLiquor] of [[0.08, -0.1, false], [0.24, 0.12, false], [0.42, -0.05, true]]) {
    const bMat = isLiquor ? brownGlass : greenGlass;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), bMat);
    body.position.set(bx, 0.88, bz);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.046, 0.11, 10), bMat);
    neck.position.set(bx, 1.03, bz);
    const lbl = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.07, 10), labelGold);
    lbl.position.set(bx, 0.88, bz);
    g.add(body, neck, lbl);
  }
  // Two glasses
  for (const [gx, gz] of [[-0.1, 0.2], [0.1, 0.22]]) {
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.11, 10), iceMat);
    gl.position.set(gx, 0.83, gz);
    g.add(gl);
  }
  return enableShadows(g);
}

function buildDekWaenMoto(THREE, opts = {}) {
  // Thai lowered street-racer motorbike (มอเตอร์ไซค์เด็กแว้น — Wave/Sonic style)
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0x2563eb, roughness: 0.3, metalness: 0.45 });
  const darkMat = stdMat(THREE, { color: 0x111827, roughness: 0.7 });
  const goldRim = stdMat(THREE, { color: 0xfacc15, roughness: 0.25, metalness: 0.85 });
  const exhaustMat = stdMat(THREE, { color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
  const rainbowTip = stdMat(THREE, { color: 0xa855f7, roughness: 0.2, metalness: 0.85 });
  const ledHead = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.6 });

  // Two thin racing wheels with gold rims
  const wheels = [];
  for (const wz of [-0.62, 0.62]) {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 0.33, wz);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 16), darkMat);
    tire.rotation.y = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 12), goldRim);
    rim.rotation.z = Math.PI / 2;
    wheelGroup.add(tire, rim);
    g.add(wheelGroup);
    wheels.push(wheelGroup);
  }
  g.userData.wheels = wheels;
  // Lowered slim fairing + flat shaved racing seat (เบาะปาด)
  addBox(THREE, g, 0.26, 0.26, 0.96, bodyMat, 0, 0.56, -0.02);
  addBox(THREE, g, 0.24, 0.1, 0.72, darkMat, 0, 0.72, -0.15);
  // Front fork + aggressive dropped handlebars + blue LED headlight
  addBox(THREE, g, 0.18, 0.62, 0.14, bodyMat, 0, 0.72, 0.52, -0.25, 0, 0);
  addBox(THREE, g, 0.62, 0.05, 0.05, darkMat, 0, 0.96, 0.44);
  addBox(THREE, g, 0.22, 0.14, 0.08, ledHead, 0, 0.86, 0.62);
  // Iconic loud chrome racing exhaust pipe with titanium/rainbow tip (ท่อผ่า)
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.88, 10), exhaustMat);
  pipe.rotation.x = Math.PI / 2 - 0.18;
  pipe.position.set(0.2, 0.4, -0.26);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.16, 10), rainbowTip);
  tip.rotation.x = Math.PI / 2 - 0.18;
  tip.position.set(0.2, 0.48, -0.72);
  g.add(pipe, tip);
  return enableShadows(g);
}

function buildCivicCar(THREE, opts = {}) {
  // Sculpted sporty Honda Civic Type-R style fastback sedan (sloped hood/windshield, grille, mirrors, rims)
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0xdc2626, roughness: 0.22, metalness: 0.48 });
  const darkTrimMat = stdMat(THREE, { color: 0x111827, roughness: 0.42, metalness: 0.35 });
  const grilleMat = stdMat(THREE, { color: 0x1e293b, roughness: 0.55, metalness: 0.25 });
  const chromeMat = stdMat(THREE, { color: 0xe2e8f0, roughness: 0.18, metalness: 0.88 });
  const plateMat = stdMat(THREE, { color: 0xf8fafc, roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.65,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const rimRed = stdMat(THREE, { color: 0xef4444, roughness: 0.28, metalness: 0.65 });
  const ledHead = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 1.5 });
  const ledTail = new THREE.MeshStandardMaterial({ color: 0xff2e2e, emissive: 0xef4444, emissiveIntensity: 1.6 });

  // Sculpted lower chassis + carbon front splitter, side skirts & rear diffuser
  addBox(THREE, g, 1.62, 0.4, 3.32, bodyMat, 0, 0.42, 0);
  addBox(THREE, g, 1.66, 0.11, 3.46, darkTrimMat, 0, 0.21, 0);
  // Sloped aerodynamic hood & nose bumper (breaks boxiness!)
  addBox(THREE, g, 1.54, 0.14, 1.15, bodyMat, 0, 0.62, 1.06, 0.09, 0, 0);
  addBox(THREE, g, 1.58, 0.28, 0.26, bodyMat, 0, 0.38, 1.64, -0.14, 0, 0);
  // Recessed honeycomb front grille + chrome badge + front license plate
  addBox(THREE, g, 1.04, 0.16, 0.08, grilleMat, 0, 0.48, 1.72);
  addBox(THREE, g, 0.92, 0.13, 0.08, darkTrimMat, 0, 0.28, 1.74);
  addBox(THREE, g, 0.14, 0.11, 0.09, chromeMat, 0, 0.49, 1.74);
  addBox(THREE, g, 0.42, 0.13, 0.04, plateMat, 0, 0.28, 1.78);

  // Rear decklid + sculpted rear bumper + twin chrome exhaust tips
  addBox(THREE, g, 1.54, 0.16, 0.72, bodyMat, 0, 0.64, -1.26, -0.06, 0, 0);
  for (const ex of [-0.28, 0.28]) {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 10), chromeMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ex, 0.22, -1.74);
    g.add(tip);
  }

  // Sloped windshield, fastback rear glass, sleek roof & angled A/C-pillars (driver clearly visible)
  addBox(THREE, g, 1.34, 0.07, 1.18, bodyMat, 0, 1.24, -0.16);
  // Sloped front windshield glass + angled A-pillars
  addBox(THREE, g, 1.32, 0.05, 0.78, glassMat, 0, 0.95, 0.58, 0.78, 0, 0);
  for (const px of [-0.66, 0.66]) {
    addBox(THREE, g, 0.07, 0.76, 0.08, darkTrimMat, px, 0.95, 0.58, -0.58, 0, 0);
    // Angled rear C-pillars
    addBox(THREE, g, 0.08, 0.78, 0.09, bodyMat, px, 0.95, -0.92, 0.62, 0, 0);
    // Side window glass + side mirrors + door handles
    addBox(THREE, g, 0.04, 0.48, 1.18, glassMat, px, 0.95, -0.16);
    addBox(THREE, g, 0.22, 0.11, 0.14, bodyMat, px + Math.sign(px) * 0.14, 0.76, 0.52);
    addBox(THREE, g, 0.04, 0.05, 0.18, darkTrimMat, px + Math.sign(px) * 0.16, 0.54, 0.08);
  }
  // Sloped rear fastback window
  addBox(THREE, g, 1.32, 0.05, 0.78, glassMat, 0, 0.95, -0.92, -0.82, 0, 0);

  // Dashboard + steering wheel inside cabin
  addBox(THREE, g, 1.34, 0.2, 0.36, darkTrimMat, 0, 0.72, 0.54);
  const wheelSteering = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 16), darkTrimMat);
  wheelSteering.position.set(-0.28, 0.8, 0.38);
  wheelSteering.rotation.x = 0.45;
  g.add(wheelSteering);

  // Iconic Type-R GT Wing rear spoiler with endplates
  addBox(THREE, g, 0.07, 0.34, 0.18, darkTrimMat, -0.56, 0.86, -1.48);
  addBox(THREE, g, 0.07, 0.34, 0.18, darkTrimMat, 0.56, 0.86, -1.48);
  addBox(THREE, g, 1.64, 0.07, 0.3, bodyMat, 0, 1.04, -1.52, 0.1, 0, 0);
  addBox(THREE, g, 0.04, 0.22, 0.36, darkTrimMat, -0.82, 1.04, -1.52);
  addBox(THREE, g, 0.04, 0.22, 0.36, darkTrimMat, 0.82, 1.04, -1.52);

  // Sleek angled LED headlights & full-width rear taillight bar
  addBox(THREE, g, 0.38, 0.1, 0.08, ledHead, -0.56, 0.53, 1.69, 0, -0.18, 0);
  addBox(THREE, g, 0.38, 0.1, 0.08, ledHead, 0.56, 0.53, 1.69, 0, 0.18, 0);
  addBox(THREE, g, 1.46, 0.11, 0.07, ledTail, 0, 0.58, -1.67);

  // 4 deep-dish black tires with metallic alloy rims & red racing ring
  const wheels = [];
  for (const [wx, wz] of [[-0.82, 1.06], [0.82, 1.06], [-0.82, -1.06], [0.82, -1.06]]) {
    // Fender arch flare above each wheel
    addBox(THREE, g, 0.14, 0.18, 0.72, bodyMat, wx * 0.96, 0.56, wz);
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, 0.32, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 16), darkTrimMat);
    tire.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.26, 12), chromeMat);
    rim.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 10), rimRed);
    hub.rotation.z = Math.PI / 2;
    wheelGroup.add(tire, rim, hub);
    g.add(wheelGroup);
    wheels.push(wheelGroup);
  }
  g.userData.wheels = wheels;
  return enableShadows(g);
}

function buildRacingPickup(THREE, opts = {}) {
  // Thai street-racing pickup truck (กระบะแต่งซิ่ง: carbon hood, roll-bar, lowered stance, side exhaust)
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0x0284c7, roughness: 0.28, metalness: 0.45 });
  const carbonMat = stdMat(THREE, { color: 0x111827, roughness: 0.4, metalness: 0.38 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.65,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const chromeMat = stdMat(THREE, { color: 0xe2e8f0, roughness: 0.2, metalness: 0.9 });
  const goldRim = stdMat(THREE, { color: 0xfacc15, roughness: 0.25, metalness: 0.82 });
  const ledHead = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 1.6 });
  const ledTail = new THREE.MeshStandardMaterial({ color: 0xff2e2e, emissive: 0xef4444, emissiveIntensity: 1.5 });

  // Lowered pickup chassis + carbon-fiber hood (ฝากระโปรงคาร์บอน)
  addBox(THREE, g, 1.68, 0.56, 3.7, bodyMat, 0, 0.54, 0);
  addBox(THREE, g, 1.58, 0.08, 1.15, carbonMat, 0, 0.84, 1.2);
  // Open-interior cab with pillars, roof, steering wheel & translucent windows (driver clearly visible)
  addBox(THREE, g, 1.54, 0.08, 1.35, bodyMat, 0, 1.42, 0.15);
  addBox(THREE, g, 1.48, 0.56, 1.32, glassMat, 0, 1.11, 0.15);
  for (const [px, pz] of [[-0.72, 0.78], [0.72, 0.78], [-0.72, -0.48], [0.72, -0.48]]) {
    addBox(THREE, g, 0.08, 0.6, 0.09, bodyMat, px, 1.12, pz);
  }
  const wheelSteering = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.024, 8, 16), carbonMat);
  wheelSteering.position.set(-0.3, 0.96, 0.58);
  wheelSteering.rotation.x = 0.45;
  g.add(wheelSteering);
  // Open rear pickup bed (กระบะท้าย) + stainless roll-bar / Thai cage (คอกซิ่ง/โรลบาร์)
  addBox(THREE, g, 1.44, 0.16, 1.3, carbonMat, 0, 0.78, -1.12);
  for (const rx of [-0.74, 0.74]) {
    addBox(THREE, g, 0.08, 0.62, 0.08, chromeMat, rx, 1.1, -0.62);
    addBox(THREE, g, 0.08, 0.62, 0.08, chromeMat, rx, 1.1, -1.62);
    addBox(THREE, g, 0.07, 0.07, 1.08, chromeMat, rx, 1.4, -1.12);
  }
  addBox(THREE, g, 1.56, 0.08, 0.08, chromeMat, 0, 1.4, -0.62);
  // Chrome side-exit racing exhaust pipe
  const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.45, 10), chromeMat);
  exh.rotation.z = Math.PI / 2;
  exh.position.set(0.9, 0.3, -1.42);
  g.add(exh);
  // Headlights & taillights
  addBox(THREE, g, 0.36, 0.14, 0.06, ledHead, -0.56, 0.6, 1.86);
  addBox(THREE, g, 0.36, 0.14, 0.06, ledHead, 0.56, 0.6, 1.86);
  addBox(THREE, g, 0.24, 0.3, 0.06, ledTail, -0.66, 0.62, -1.86);
  addBox(THREE, g, 0.24, 0.3, 0.06, ledTail, 0.66, 0.62, -1.86);
  // 4 racing wheels with gold rims
  const wheels = [];
  for (const [wx, wz] of [[-0.86, 1.18], [0.86, 1.18], [-0.86, -1.15], [0.86, -1.15]]) {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, 0.36, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14), carbonMat);
    tire.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.28, 12), goldRim);
    rim.rotation.z = Math.PI / 2;
    wheelGroup.add(tire, rim);
    g.add(wheelGroup);
    wheels.push(wheelGroup);
  }
  g.userData.wheels = wheels;
  return enableShadows(g);
}

function buildMarketStall(THREE, opts = {}) {
  const g = new THREE.Group();
  const postMat = stdMat(THREE, { color: 0x94a3b8, roughness: 0.4, metalness: 0.65 });
  const woodTex = getWoodTexture(THREE, "#8b5e34", "#5c391e");
  const woodMat = stdMat(THREE, { ...(woodTex ? { map: woodTex } : { color: 0x8b5e34 }), roughness: 0.7 });
  const clothMat = stdMat(THREE, { color: opts.color ?? 0xdc2626, roughness: 0.78 });
  const awningTex = getAwningTexture(THREE, "#dc2626", "#fef08a");
  const awningMat = stdMat(THREE, { ...(awningTex ? { map: awningTex } : { color: 0xdc2626 }), roughness: 0.62 });
  const crateGreen = stdMat(THREE, { color: 0x16a34a, roughness: 0.65 });
  const crateOrange = stdMat(THREE, { color: 0xf97316, roughness: 0.65 });
  const signTex = makeCanvasTexture(THREE, "prop-market-stall-sign", 256, 72, (ctx, w, h) => {
    ctx.fillStyle = "#831843";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ตลาดนัด • ของอร่อย", w / 2, h / 2 + 2);
  });

  // 4 corner tent poles + sloped striped awning roof
  for (const [px, pz] of [[-1.05, -0.58], [1.05, -0.58], [-1.05, 0.58], [1.05, 0.58]]) {
    addBox(THREE, g, 0.06, 2.3, 0.06, postMat, px, 1.15, pz);
  }
  addBox(THREE, g, 2.3, 0.1, 1.35, awningMat, 0, 2.32, 0, 0.14, 0, 0);
  // Folding vendor table + tablecloth skirt
  addBox(THREE, g, 2.05, 0.07, 0.8, woodMat, 0, 0.78, 0.08);
  addBox(THREE, g, 1.98, 0.72, 0.72, clothMat, 0, 0.39, 0.08);
  // Produce crates + fruit display + snack jars on table
  addBox(THREE, g, 0.5, 0.22, 0.42, crateGreen, -0.56, 0.92, 0.1);
  addBox(THREE, g, 0.5, 0.22, 0.42, crateOrange, 0.02, 0.92, 0.1);
  for (const [fx, fcol] of [[-0.64, 0xfacc15], [-0.48, 0xef4444], [-0.06, 0x22c55e], [0.1, 0xf97316]]) {
    const item = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), stdMat(THREE, { color: fcol, roughness: 0.4 }));
    item.position.set(fx, 1.06, 0.1);
    g.add(item);
  }
  for (let i = 0; i < 3; i++) {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.2, 10),
      stdMat(THREE, { color: [0x38bdf8, 0xf43f5e, 0xfacc15][i], roughness: 0.3 })
    );
    jar.position.set(0.46 + i * 0.18, 0.92, 0.12);
    g.add(jar);
  }
  // Hanging warm bulb + front signboard
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.5 })
  );
  bulb.position.set(0, 2.05, 0.32);
  g.add(bulb);
  if (signTex) {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.42),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
    );
    sign.position.set(0, 1.98, 0.62);
    g.add(sign);
  }
  return enableShadows(g);
}

/* ===========================
 *  EVERYDAY / FINANCE / EXPLAINER PROPS
 * =========================== */
export const STORY_PROP_TYPES = Object.freeze([
  "credit_card",
  "banknote_stack",
  "coin_pile",
  "receipt_bill",
  "piggy_bank",
  "calculator",
  "document_contract",
]);

function getCreditCardTexture(THREE, accentHex = "#1d4ed8") {
  return makeCanvasTexture(THREE, `credit-card-${accentHex}`, 256, 160, (ctx, w, h) => {
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.beginPath();
    ctx.arc(w * 0.85, h * 0.15, 76, 0, Math.PI * 2);
    ctx.fill();
    // Gold EMV chip
    ctx.fillStyle = "#facc15";
    ctx.fillRect(28, 52, 42, 32);
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 52, 42, 32);
    // Header & masked number
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText("CREDIT CARD", 26, 32);
    ctx.font = "bold 20px monospace";
    ctx.fillText("•••• •••• •••• 4829", 26, 118);
    ctx.fillStyle = "#fde047";
    ctx.fillRect(w - 64, h - 34, 42, 16);
  });
}

function getBanknoteTexture(THREE, colorHex = "#16a34a") {
  return makeCanvasTexture(THREE, `banknote-${colorHex}`, 256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#dcfce7";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = colorHex;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("฿", w * 0.5, h * 0.5 + 2);
    ctx.fillStyle = colorHex;
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("1000", 42, 30);
    ctx.fillText("1000", w - 42, h - 28);
  });
}

function getReceiptTexture(THREE) {
  return makeCanvasTexture(THREE, "receipt-bill-face", 192, 288, (ctx, w, h) => {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("RECEIPT", w * 0.5, 36);
    ctx.fillRect(20, 48, w - 40, 3);
    ctx.fillStyle = "#64748b";
    for (let i = 0; i < 6; i++) {
      const y = 68 + i * 24;
      ctx.fillRect(22, y, 82, 8);
      ctx.fillRect(w - 58, y, 36, 8);
    }
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(20, 214, w - 40, 3);
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("TOTAL", 22, 244);
    ctx.textAlign = "right";
    ctx.fillText("฿50,000", w - 22, 244);
    ctx.fillStyle = "#1e293b";
    for (let bx = 26; bx < w - 26; bx += 7) {
      ctx.fillRect(bx, 258, bx % 14 === 0 ? 4 : 2, 18);
    }
  });
}

function getCalculatorScreenTexture(THREE) {
  return makeCanvasTexture(THREE, "calculator-lcd", 192, 80, (ctx, w, h) => {
    ctx.fillStyle = "#bbf7d0";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#166534";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = "#052e16";
    ctx.font = "bold 36px monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("65,800", w - 16, h * 0.54);
  });
}

function getContractTexture(THREE) {
  return makeCanvasTexture(THREE, "document-contract-face", 224, 288, (ctx, w, h) => {
    ctx.fillStyle = "#fffdf5";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CONTRACT", w * 0.5, 40);
    ctx.fillStyle = "#64748b";
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(24, 68 + i * 24, i % 2 === 0 ? w - 48 : w - 74, 8);
    }
    // Signature line + red stamp
    ctx.fillStyle = "#334155";
    ctx.fillRect(26, 236, 92, 3);
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w - 58, 224, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#dc2626";
    ctx.font = "bold 12px sans-serif";
    ctx.fillText("SIGNED", w - 58, 228);
  });
}

function buildCreditCard(THREE, opts = {}) {
  const g = new THREE.Group();
  const baseHex = opts.color ?? 0x1d4ed8;
  const cssHex = typeof baseHex === "number" ? `#${baseHex.toString(16).padStart(6, "0")}` : String(baseHex);
  const cardTex = getCreditCardTexture(THREE, cssHex);
  const cardMat = stdMat(THREE, {
    color: cardTex ? 0xffffff : baseHex,
    ...(cardTex ? { map: cardTex } : {}),
    roughness: 0.28,
    metalness: 0.2,
  });
  const chipMat = stdMat(THREE, { color: 0xfacc15, roughness: 0.25, metalness: 0.8 });
  const stripeMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.45 });
  const standMat = stdMat(THREE, { color: 0x334155, roughness: 0.45, metalness: 0.5 });

  if (!opts.handItem) {
    addBox(THREE, g, 0.44, 0.04, 0.16, standMat, 0, 0.02, 0);
  }
  const cardPivot = new THREE.Group();
  cardPivot.position.set(0, opts.handItem ? 0.18 : 0.22, 0);
  cardPivot.rotation.x = opts.handItem ? 0 : -0.18;
  addBox(THREE, cardPivot, 0.56, 0.36, 0.03, cardMat, 0, 0, 0);
  addBox(THREE, cardPivot, 0.085, 0.065, 0.012, chipMat, -0.16, 0.02, 0.016);
  addBox(THREE, cardPivot, 0.54, 0.065, 0.008, stripeMat, 0, 0.09, -0.017);
  g.add(cardPivot);
  return enableShadows(g);
}

function buildBanknoteStack(THREE, opts = {}) {
  const g = new THREE.Group();
  const baseHex = opts.color ?? 0x16a34a;
  const cssHex = typeof baseHex === "number" ? `#${baseHex.toString(16).padStart(6, "0")}` : String(baseHex);
  const noteTex = getBanknoteTexture(THREE, cssHex);
  const sideMat = stdMat(THREE, { color: baseHex, roughness: 0.6 });
  const topMat = stdMat(THREE, {
    color: noteTex ? 0xffffff : 0xdcfce7,
    ...(noteTex ? { map: noteTex } : {}),
    roughness: 0.5,
  });
  const strapMat = stdMat(THREE, { color: 0xfef3c7, roughness: 0.55 });

  for (let i = 0; i < 4; i++) {
    const y = 0.03 + i * 0.052;
    const isTop = i === 3;
    addBox(THREE, g, 0.52, 0.046, 0.28, isTop ? topMat : sideMat, (i % 2 === 0 ? 1 : -1) * 0.01, y, 0, 0, (i - 1.5) * 0.03, 0);
  }
  addBox(THREE, g, 0.12, 0.215, 0.295, strapMat, 0, 0.11, 0);
  return enableShadows(g);
}

function buildCoinPile(THREE, opts = {}) {
  const g = new THREE.Group();
  const goldMat = stdMat(THREE, { color: opts.color ?? 0xfacc15, roughness: 0.22, metalness: 0.85 });
  const rimMat = stdMat(THREE, { color: 0xd97706, roughness: 0.3, metalness: 0.78 });

  const stacks = [
    { x: -0.13, z: 0.03, count: 6 },
    { x: 0.12, z: -0.04, count: 4 },
    { x: 0.04, z: 0.13, count: 3 },
  ];
  for (const st of stacks) {
    for (let i = 0; i < st.count; i++) {
      const y = 0.025 + i * 0.046;
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.038, 16), goldMat);
      coin.position.set(st.x + ((i % 2) * 0.008 - 0.004), y, st.z);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.014, 16), rimMat);
      rim.position.set(coin.position.x, y, st.z);
      g.add(coin, rim);
    }
  }
  // Leaning accent coins at base
  for (const [lx, lz, rz] of [[-0.26, 0.12, 0.42], [0.24, 0.14, -0.38]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.032, 14), goldMat);
    c.position.set(lx, 0.05, lz);
    c.rotation.z = rz;
    g.add(c);
  }
  return enableShadows(g);
}

function buildReceiptBill(THREE, opts = {}) {
  const g = new THREE.Group();
  const tex = getReceiptTexture(THREE);
  const paperMat = stdMat(THREE, {
    color: tex ? 0xffffff : 0xf8fafc,
    ...(tex ? { map: tex } : {}),
    roughness: 0.72,
  });
  const clipMat = stdMat(THREE, { color: 0x334155, roughness: 0.35, metalness: 0.65 });
  const backingMat = stdMat(THREE, { color: opts.color ?? 0x475569, roughness: 0.6 });

  if (!opts.handItem) {
    addBox(THREE, g, 0.32, 0.035, 0.16, clipMat, 0, 0.018, 0);
  }
  const sheetPivot = new THREE.Group();
  sheetPivot.position.set(0, opts.handItem ? 0.24 : 0.31, 0);
  sheetPivot.rotation.x = opts.handItem ? 0 : -0.16;
  addBox(THREE, sheetPivot, 0.38, 0.56, 0.018, backingMat, 0, 0, -0.008);
  addBox(THREE, sheetPivot, 0.35, 0.52, 0.014, paperMat, 0, -0.005, 0.008);
  addBox(THREE, sheetPivot, 0.14, 0.05, 0.032, clipMat, 0, 0.27, 0.005);
  g.add(sheetPivot);
  return enableShadows(g);
}

function buildPiggyBank(THREE, opts = {}) {
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0xf472b6, roughness: 0.32, metalness: 0.05 });
  const snoutMat = stdMat(THREE, { color: 0xf9a8d4, roughness: 0.36 });
  const darkMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.25 });
  const coinMat = stdMat(THREE, { color: 0xfacc15, roughness: 0.22, metalness: 0.85 });

  // Chubby rounded body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), bodyMat);
  body.scale.set(1.0, 0.92, 1.24);
  body.position.set(0, 0.31, 0);
  g.add(body);

  // Snout + nostrils
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.09, 14), snoutMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.29, 0.33);
  g.add(snout);
  for (const nx of [-0.032, 0.032]) {
    addBox(THREE, g, 0.022, 0.03, 0.02, darkMat, nx, 0.29, 0.375);
  }
  // Eyes
  for (const ex of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), darkMat);
    eye.position.set(ex, 0.39, 0.25);
    g.add(eye);
  }
  // Ears
  for (const ex of [-0.12, 0.12]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.06, 0.11, 8), bodyMat);
    ear.position.set(ex, 0.52, 0.14);
    ear.rotation.z = ex < 0 ? 0.35 : -0.35;
    g.add(ear);
  }
  // 4 stubby legs
  for (const [lx, lz] of [[-0.12, 0.14], [0.12, 0.14], [-0.12, -0.14], [0.12, -0.14]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.14, 10), bodyMat);
    leg.position.set(lx, 0.07, lz);
    g.add(leg);
  }
  // Coin slot + gold coin dropping in
  addBox(THREE, g, 0.032, 0.024, 0.14, darkMat, 0, 0.54, -0.02);
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.018, 14), coinMat);
  coin.rotation.z = Math.PI / 2;
  coin.position.set(0, 0.58, -0.02);
  g.add(coin);

  return enableShadows(g);
}

function buildCalculator(THREE, opts = {}) {
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, { color: opts.color ?? 0x334155, roughness: 0.42, metalness: 0.25 });
  const screenTex = getCalculatorScreenTexture(THREE);
  const screenMat = stdMat(THREE, {
    color: screenTex ? 0xffffff : 0xbbf7d0,
    ...(screenTex ? { map: screenTex } : {}),
    roughness: 0.3,
  });
  const keyMat = stdMat(THREE, { color: 0xe2e8f0, roughness: 0.45 });
  const eqMat = stdMat(THREE, { color: 0xf97316, roughness: 0.4 });

  const calcPivot = new THREE.Group();
  calcPivot.position.set(0, opts.handItem ? 0.22 : 0.24, 0);
  calcPivot.rotation.x = opts.handItem ? -0.25 : -0.68;

  addBox(THREE, calcPivot, 0.38, 0.52, 0.06, bodyMat, 0, 0, 0);
  addBox(THREE, calcPivot, 0.31, 0.12, 0.015, screenMat, 0, 0.16, 0.032);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const kx = -0.1 + col * 0.1;
      const ky = 0.04 - row * 0.075;
      const isEq = row === 3 && col === 2;
      addBox(THREE, calcPivot, 0.072, 0.052, 0.022, isEq ? eqMat : keyMat, kx, ky, 0.032);
    }
  }
  g.add(calcPivot);
  return enableShadows(g);
}

function buildDocumentContract(THREE, opts = {}) {
  const g = new THREE.Group();
  const tex = getContractTexture(THREE);
  const paperMat = stdMat(THREE, {
    color: tex ? 0xffffff : 0xfffdf5,
    ...(tex ? { map: tex } : {}),
    roughness: 0.72,
  });
  const folderMat = stdMat(THREE, { color: opts.color ?? 0x1e3a8a, roughness: 0.55 });
  const sealMat = stdMat(THREE, { color: 0xdc2626, roughness: 0.4 });
  const penMat = stdMat(THREE, { color: 0x0f172a, roughness: 0.3, metalness: 0.65 });
  const goldMat = stdMat(THREE, { color: 0xfacc15, roughness: 0.25, metalness: 0.85 });

  const docPivot = new THREE.Group();
  docPivot.position.set(0, opts.handItem ? 0.24 : 0.28, 0);
  docPivot.rotation.x = opts.handItem ? 0 : -0.26;

  addBox(THREE, docPivot, 0.48, 0.6, 0.024, folderMat, 0, 0, -0.008);
  addBox(THREE, docPivot, 0.43, 0.54, 0.016, paperMat, 0, 0, 0.008);
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.016, 14), sealMat);
  seal.rotation.x = Math.PI / 2;
  seal.position.set(0.11, -0.14, 0.018);
  docPivot.add(seal);

  // Diagonal pen
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.34, 10), penMat);
  pen.rotation.z = 0.58;
  pen.position.set(0.14, -0.02, 0.03);
  const penTip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.012, 0.05, 8), goldMat);
  penTip.rotation.z = 0.58;
  penTip.position.set(0.24, -0.18, 0.03);
  docPivot.add(pen, penTip);

  g.add(docPivot);
  return enableShadows(g);
}

export function buildProp(THREE, propType = "pedestal_object", opts = {}) {
  const g = buildPresetProp(THREE, propType, opts);
  if (opts?.handItem) {
    const wrap = new THREE.Group();
    wrap.name = `hand-prop-${propType}`;
    g.scale.setScalar(Number.isFinite(Number(opts.handScale)) ? Number(opts.handScale) : 0.42);
    wrap.add(g);
    wrap.userData.isHandItem = true;
    wrap.userData.propType = propType;
    return wrap;
  }
  return g;
}

export function buildHandItem(THREE, propType, opts = {}) {
  return buildProp(THREE, propType, { ...opts, handItem: true });
}

export function buildPresetProp(THREE, propType = "pedestal_object", opts = {}) {
  switch (propType) {
    case "character":
    case "person":
      return buildCharacter(THREE, opts);
    case "desk":
      return buildDesk(THREE, opts);
    case "school_desk":
      return buildSchoolDesk(THREE, opts);
    case "blackboard":
      return buildBlackboard(THREE, opts);
    case "counter":
      return buildCounter(THREE, opts);
    case "cash_register":
      return buildCashRegister(THREE, opts);
    case "coffee_machine":
      return buildCoffeeMachine(THREE, opts);
    case "hospital_bed":
      return buildHospitalBed(THREE, opts);
    case "iv_stand":
      return buildIvStand(THREE, opts);
    case "medical_cart":
      return buildMedicalCart(THREE, opts);
    case "evidence_board":
      return buildEvidenceBoard(THREE, opts);
    case "filing_cabinet":
      return buildFilingCabinet(THREE, opts);
    case "bench":
      return buildBench(THREE, opts);
    case "vending_machine":
      return buildVendingMachine(THREE, opts);
    case "interactive_door":
      return buildDoorframe(THREE, { ...opts, closed: true });
    case "chair":
      return buildChair(THREE, opts);
    case "bed":
      return buildBed(THREE, opts);
    case "sofa":
      return buildSofa(THREE, opts);
    case "table":
      return buildTable(THREE, opts);
    case "lamp":
      return buildLamp(THREE, opts);
    case "monitor":
      return buildMonitor(THREE, opts);
    case "laptop":
      return buildLaptop(THREE, opts);
    case "bookshelf":
      return buildBookshelf(THREE, opts);
    case "cabinet":
      return buildCabinet(THREE, opts);
    case "clock":
      return buildClock(THREE, opts);
    case "crate":
      return buildCrate(THREE, opts);
    case "barrel":
      return buildBarrel(THREE, opts);
    case "pillar":
      return buildPillar(THREE, opts);
    case "house":
      return buildHouse(THREE, opts);
    case "building":
    case "apartment":
      return buildBuilding(THREE, opts);
    case "shopfront":
      return buildShopfront(THREE, opts);
    case "doorframe":
      return buildDoorframe(THREE, opts);
    case "window_frame":
      return buildWindowFrame(THREE, opts);
    case "streetlamp":
      return buildStreetlamp(THREE, opts);
    case "tree":
      return buildTree(THREE, opts);
    case "car":
      return buildCar(THREE, opts);
    case "buffalo":
      return buildBuffalo(THREE, opts);
    case "bird":
      return buildBird(THREE, opts);
    case "dog":
      return buildDog(THREE, opts);
    case "cat":
      return buildCat(THREE, opts);
    case "speaker_stack":
      return buildSpeakerStack(THREE, opts);
    case "beer_table":
      return buildBeerTable(THREE, opts);
    case "dek_waen_moto":
      return buildDekWaenMoto(THREE, opts);
    case "civic_car":
      return buildCivicCar(THREE, opts);
    case "racing_pickup":
      return buildRacingPickup(THREE, opts);
    case "market_stall":
      return buildMarketStall(THREE, opts);
    case "credit_card":
      return buildCreditCard(THREE, opts);
    case "banknote_stack":
      return buildBanknoteStack(THREE, opts);
    case "coin_pile":
      return buildCoinPile(THREE, opts);
    case "receipt_bill":
      return buildReceiptBill(THREE, opts);
    case "piggy_bank":
      return buildPiggyBank(THREE, opts);
    case "calculator":
      return buildCalculator(THREE, opts);
    case "document_contract":
      return buildDocumentContract(THREE, opts);
    case "pedestal_object":
    default:
      return buildPedestalObject(THREE, opts);
  }
}
