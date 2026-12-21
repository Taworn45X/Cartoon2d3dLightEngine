/**
 * Extended 3D Stage Library (14 additional indoor, building, forest, and outdoor stages).
 * Imported by stages.js to keep stage geometry modular and readable.
 */

export const EXTRA_STAGE_CONFIGS = Object.freeze({
  // Home & Rooms
  bedroom: { fov: 38, basePos: [0, 1.55, 6.8], baseTarget: [0, 0.46, 0.15], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  bathroom: { fov: 39, basePos: [0, 1.55, 6.7], baseTarget: [0, 0.48, 0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  attic: { fov: 40, basePos: [0, 1.55, 6.9], baseTarget: [0, 0.5, 0.0], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  basement: { fov: 40, basePos: [0, 1.55, 7.0], baseTarget: [0, 0.5, 0.0], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },

  // Buildings & Public Interiors
  office: { fov: 39, basePos: [0, 1.58, 7.1], baseTarget: [0, 0.48, 0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  elevator_lobby: { fov: 39, basePos: [0, 1.58, 6.9], baseTarget: [0, 0.5, 0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  library: { fov: 39, basePos: [0, 1.58, 7.0], baseTarget: [0, 0.5, 0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  convenience_store: { fov: 39, basePos: [0, 1.58, 7.1], baseTarget: [0, 0.48, 0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  police_station: { fov: 39, basePos: [0, 1.58, 7.1], baseTarget: [0, 0.48, 0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },

  // Forest, Nature & Outdoor
  forest: { fov: 41, basePos: [0, 1.65, 7.4], baseTarget: [0, 0.48, -0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  forest_camp: { fov: 41, basePos: [0, 1.65, 7.5], baseTarget: [0, 0.48, -0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  park: { fov: 41, basePos: [0, 1.68, 7.5], baseTarget: [0, 0.48, -0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  beach: { fov: 41, basePos: [0, 1.68, 7.6], baseTarget: [0, 0.48, -0.1], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  alley: { fov: 41, basePos: [0, 1.6, 7.1], baseTarget: [0, 0.52, -0.4], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
});

function box(THREE, g, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

function addStylizedTree(THREE, g, x, z, scale = 1, leafHex = 0x2f855a) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 });
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.75 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.19 * scale, 1.5 * scale, 10), trunkMat);
  trunk.position.set(x, 0.75 * scale, z);
  g.add(trunk);
  const puffs = [
    [0, 1.85, 0, 0.72],
    [-0.4, 1.65, 0.15, 0.48],
    [0.4, 1.7, -0.12, 0.5],
    [0.05, 2.35, 0.05, 0.52],
  ];
  for (const [px, py, pz, r] of puffs) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r * scale, 12, 10), leafMat);
    s.position.set(x + px * scale, py * scale, z + pz * scale);
    g.add(s);
  }
}

function addPineTree(THREE, g, x, z, scale = 1, leafHex = 0x1e4d3b) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2c15, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.8 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * scale, 0.16 * scale, 1.1 * scale, 10), trunkMat);
  trunk.position.set(x, 0.55 * scale, z);
  g.add(trunk);
  for (const [r, h, y] of [[0.85, 1.15, 1.45], [0.68, 1.0, 2.1], [0.46, 0.85, 2.68]]) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(r * scale, h * scale, 10), leafMat);
    c.position.set(x, y * scale, z);
    g.add(c);
  }
}

function addPalmTree(THREE, g, x, z, lean = 0.25) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8d5b32, roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 });
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.rotation.z = lean;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 2.9, 10), trunkMat);
  trunk.position.y = 1.45;
  tree.add(trunk);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 1.15), leafMat);
    frond.position.set(Math.sin(a) * 0.55, 2.85, Math.cos(a) * 0.55);
    frond.rotation.set(0.32, a, 0);
    tree.add(frond);
  }
  g.add(tree);
}

function addDistantRidge(THREE, stageGroup, color) {
  const ridge = new THREE.MeshStandardMaterial({ color, roughness: 1 });
  for (const [x, z, h] of [[-8, -15, 3.1], [-2, -17, 4.2], [5, -16, 3.5], [11, -19, 4.4]]) {
    const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), ridge);
    hill.scale.set(6.4, h, 2.7);
    hill.position.set(x, -0.45, z);
    stageGroup.add(hill);
  }
}

// The outer bays share the room floor. Their fittings sit behind the acting marks.
function addBuiltIn(THREE, group, x, width, height, frame, face, profile) {
  const z = -3.38;
  const depth = 0.55;
  box(THREE, group, width, 0.1, depth + 0.08, frame, x, height, z);
  box(THREE, group, width, 0.1, depth, frame, x, 0.07, z);
  for (const side of [-1, 1]) {
    box(THREE, group, 0.07, height, depth, frame, x + side * (width / 2 - 0.035), height / 2, z);
  }
  if (profile === "shelves") {
    box(THREE, group, width, height, 0.05, face, x, height / 2, z - depth / 2);
    for (const fraction of [0.34, 0.67]) {
      box(THREE, group, width, 0.05, depth, frame, x, height * fraction, z);
    }
  } else {
    for (const side of [-1, 1]) {
      box(THREE, group, width / 2 - 0.1, height - 0.19, 0.055, face, x + side * width / 4, height / 2, z + depth / 2);
      box(THREE, group, 0.035, 0.17, 0.055, frame, x + side * 0.09, height * 0.56, z + 0.32);
    }
  }
}

function campRand(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCampGlowTexture(THREE, innerRgba, midRgba, outerRgba) {
  if (typeof document === "undefined") return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 2, c, c, c);
  grad.addColorStop(0.0, innerRgba);
  grad.addColorStop(0.22, midRgba);
  grad.addColorStop(0.55, outerRgba);
  grad.addColorStop(0.82, "rgba(120, 46, 14, 0.06)");
  grad.addColorStop(1.0, "rgba(60, 22, 8, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createForestFloorPatchTexture(THREE) {
  if (typeof document === "undefined") return null;
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rng = campRand(4207);
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
  const baseGrad = ctx.createRadialGradient(c, c, 20, c, c, c * 0.96);
  baseGrad.addColorStop(0.0, "rgba(84, 62, 42, 0.88)");
  baseGrad.addColorStop(0.45, "rgba(66, 56, 38, 0.78)");
  baseGrad.addColorStop(0.75, "rgba(42, 62, 40, 0.45)");
  baseGrad.addColorStop(1.0, "rgba(32, 56, 38, 0)");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Mottled earth and moss pockets
  for (let i = 0; i < 110; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * c * 0.78;
    const x = c + Math.cos(angle) * dist;
    const y = c + Math.sin(angle) * dist;
    const r = 10 + rng() * 34;
    const isMoss = rng() > 0.48;
    const alpha = (1 - dist / (c * 0.92)) * (0.08 + rng() * 0.14);
    ctx.fillStyle = isMoss
      ? `rgba(${46 + Math.floor(rng() * 24)}, ${82 + Math.floor(rng() * 28)}, ${44 + Math.floor(rng() * 18)}, ${alpha.toFixed(3)})`
      : `rgba(${96 + Math.floor(rng() * 34)}, ${68 + Math.floor(rng() * 24)}, ${40 + Math.floor(rng() * 18)}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.65 + rng() * 0.45), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle fallen pine needles and pebbles
  for (let i = 0; i < 240; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * c * 0.8;
    const x = c + Math.cos(angle) * dist;
    const y = c + Math.sin(angle) * dist;
    const a = rng() * Math.PI * 2;
    const len = 3 + rng() * 8;
    ctx.strokeStyle = rng() > 0.35
      ? `rgba(116, 86, 48, ${(0.18 + rng() * 0.22).toFixed(2)})`
      : `rgba(74, 108, 58, ${(0.16 + rng() * 0.2).toFixed(2)})`;
    ctx.lineWidth = 1 + rng() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * len * 0.5, y - Math.sin(a) * len * 0.5);
    ctx.lineTo(x + Math.cos(a) * len * 0.5, y + Math.sin(a) * len * 0.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function addLushPineTree(THREE, g, x, z, scale = 1, baseHex = 0x1b4634, seed = 1) {
  const rng = campRand(seed);
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.rotation.y = rng() * Math.PI * 2;
  const s = scale * (0.94 + rng() * 0.14);
  tree.scale.setScalar(s);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b301c, roughness: 0.92 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.165, 1.35, 9), trunkMat);
  trunk.position.y = 0.67;
  tree.add(trunk);

  // Subtle root flare grounding the trunk into the moss
  const rootFlare = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.24, 8), trunkMat);
  rootFlare.position.y = 0.1;
  tree.add(rootFlare);

  // 5 layered drooping tiered boughs with organic rotation, tilt, and tint variation
  const tiers = [
    { r: 1.02, h: 0.88, y: 1.18, segs: 10, boughs: 6, droop: 0.36, hueShift: -0.015, lightShift: -0.03 },
    { r: 0.86, h: 0.84, y: 1.66, segs: 10, boughs: 5, droop: 0.32, hueShift: -0.005, lightShift: -0.01 },
    { r: 0.70, h: 0.78, y: 2.12, segs: 9, boughs: 5, droop: 0.28, hueShift: 0.004, lightShift: 0.01 },
    { r: 0.52, h: 0.70, y: 2.54, segs: 9, boughs: 4, droop: 0.22, hueShift: 0.01, lightShift: 0.025 },
    { r: 0.34, h: 0.66, y: 2.94, segs: 8, boughs: 0, droop: 0.12, hueShift: 0.016, lightShift: 0.04 },
  ];

  tiers.forEach((t, idx) => {
    const tierColor = new THREE.Color(baseHex);
    tierColor.offsetHSL(
      t.hueShift + (rng() - 0.5) * 0.015,
      (rng() - 0.5) * 0.05,
      t.lightShift + (rng() - 0.5) * 0.02
    );
    const tierMat = new THREE.MeshStandardMaterial({ color: tierColor, roughness: 0.84 });

    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, t.segs), tierMat);
    cone.position.y = t.y;
    cone.rotation.set(
      (rng() - 0.5) * 0.06,
      idx * 0.62 + rng() * 0.4,
      (rng() - 0.5) * 0.06
    );
    tree.add(cone);

    // Scalloped drooping outer bough lobes around the rim for a lush storybook silhouette
    for (let b = 0; b < t.boughs; b++) {
      const a = (b / t.boughs) * Math.PI * 2 + idx * 0.45 + (rng() - 0.5) * 0.22;
      const boughGeo = new THREE.ConeGeometry(t.r * 0.44, t.h * 0.58, 6);
      const bough = new THREE.Mesh(boughGeo, tierMat);
      const rad = t.r * 0.62;
      bough.position.set(
        Math.sin(a) * rad,
        t.y - t.h * 0.24 - rng() * 0.05,
        Math.cos(a) * rad
      );
      bough.rotation.order = "YXZ";
      bough.rotation.y = a;
      bough.rotation.x = t.droop + rng() * 0.14;
      bough.scale.set(0.95 + rng() * 0.22, 0.88 + rng() * 0.2, 1.15);
      tree.add(bough);
    }
  });

  g.add(tree);
}

function addGrassTuft(THREE, g, x, z, scale = 1, seed = 1) {
  const rng = campRand(seed);
  const palette = [0x356b42, 0x2a5736, 0x457944, 0x2e613b];
  const tuft = new THREE.Group();
  tuft.position.set(x, 0, z);
  const bladeCount = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < bladeCount; i++) {
    const colorHex = palette[Math.floor(rng() * palette.length)];
    const bladeMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.86 });
    const h = (0.24 + rng() * 0.18) * scale;
    const r = (0.032 + rng() * 0.014) * scale;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), bladeMat);
    const a = (i / bladeCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    blade.position.set(Math.sin(a) * 0.05 * scale, h * 0.44, Math.cos(a) * 0.05 * scale);
    blade.rotation.order = "YXZ";
    blade.rotation.y = a;
    blade.rotation.x = 0.24 + rng() * 0.34;
    tuft.add(blade);
  }
  g.add(tuft);
}

function addMossyRock(THREE, g, x, z, scale = 1, seed = 1) {
  const rng = campRand(seed);
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rng() * Math.PI * 2;

  const stoneColor = new THREE.Color(0x5c6873).offsetHSL(
    (rng() - 0.5) * 0.03,
    (rng() - 0.5) * 0.06,
    (rng() - 0.5) * 0.08
  );
  const rockMat = new THREE.MeshStandardMaterial({ color: stoneColor, roughness: 0.9 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f7042, roughness: 0.92 });

  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 * scale, 1), rockMat);
  rock.scale.set(1.25 + rng() * 0.35, 0.55 + rng() * 0.2, 0.95 + rng() * 0.3);
  rock.position.y = 0.1 * scale;
  group.add(rock);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale, 8, 6), mossMat);
  cap.scale.set(1.1, 0.26, 0.9);
  cap.position.set(0.02 * scale, 0.22 * scale, 0.02 * scale);
  group.add(cap);

  g.add(group);
}

function addFallenLog(THREE, g, x, z, rotY = 0, length = 1.4, radius = 0.12, withMoss = true) {
  const logGroup = new THREE.Group();
  logGroup.position.set(x, radius * 0.82, z);
  logGroup.rotation.y = rotY;
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x523420, roughness: 0.92 });
  const cutMat = new THREE.MeshStandardMaterial({ color: 0x9c7248, roughness: 0.88 });
  const log = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius, length, 9), [barkMat, cutMat, cutMat]);
  log.rotation.z = Math.PI / 2;
  logGroup.add(log);
  if (withMoss) {
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f7042, roughness: 0.92 });
    const patch = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.9, 8, 6), mossMat);
    patch.scale.set(2.2, 0.45, 0.95);
    patch.position.set(-length * 0.16, radius * 0.78, 0);
    logGroup.add(patch);
  }
  g.add(logGroup);
}

/**
 * Build geometry for one of the 14 extended stages. Returns true if matched.
 */
export function buildExtraStageGeometry(THREE, stageGroup, name) {
  const trim = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.2 });

  if (name === "bedroom") {
    const wood = new THREE.MeshStandardMaterial({ color: 0x9c6f44, roughness: 0.68 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xe9d8c9, roughness: 0.86 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xc4b5fd, roughness: 0.85 });
    const curtain = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.85 });
    const winGlow = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x93c5fd, emissiveIntensity: 0.65 });
    wood.userData.surfaceKind = "wood";
    box(THREE, stageGroup, 15, 0.4, 23, wood, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 8, 0.4, wall, 0, 3.8, -3.9);
    box(THREE, stageGroup, 0.4, 8, 21, wall, -6.1, 3.8, 0);
    box(THREE, stageGroup, 0.4, 8, 21, wall, 6.1, 3.8, 0);
    box(THREE, stageGroup, 4.2, 0.03, 3.0, accent, 0, 0.015, 0.3);
    // Window + curtains on back wall
    box(THREE, stageGroup, 1.7, 1.5, 0.1, winGlow, 0, 2.35, -3.68);
    box(THREE, stageGroup, 0.34, 1.85, 0.14, curtain, -1.0, 2.25, -3.62);
    box(THREE, stageGroup, 0.34, 1.85, 0.14, curtain, 1.0, 2.25, -3.62);
    box(THREE, stageGroup, 2.5, 0.08, 0.14, trim, 0, 3.22, -3.62);
    addBuiltIn(THREE, stageGroup, 2.96, 1.24, 2.18, wood, accent, "doors");
    box(THREE, stageGroup, 12.25, 0.14, 0.2, wood, 0, 3.95, -3.64);
    return true;
  }

  if (name === "bathroom") {
    const tileFloor = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.45 });
    const tileWall = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.55 });
    const band = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.5 });
    const mirror = new THREE.MeshStandardMaterial({ color: 0xf0f9ff, metalness: 0.85, roughness: 0.12 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    tileFloor.userData.surfaceKind = "tile";
    box(THREE, stageGroup, 15, 0.4, 23, tileFloor, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 8, 0.4, tileWall, 0, 3.8, -3.9);
    box(THREE, stageGroup, 0.4, 8, 21, tileWall, -6.1, 3.8, 0);
    box(THREE, stageGroup, 0.4, 8, 21, tileWall, 6.1, 3.8, 0);
    box(THREE, stageGroup, 12, 0.22, 0.08, band, 0, 1.5, -3.68);
    // Vanity + mirror
    box(THREE, stageGroup, 1.9, 0.9, 0.7, white, 0, 0.45, -3.3);
    box(THREE, stageGroup, 1.4, 1.15, 0.08, trim, 0, 2.05, -3.66);
    box(THREE, stageGroup, 1.28, 1.03, 0.09, mirror, 0, 2.05, -3.64);
    addBuiltIn(THREE, stageGroup, -2.82, 1.0, 1.28, white, tileFloor, "shelves");
    box(THREE, stageGroup, 12.25, 0.14, 0.2, band, 0, 3.95, -3.64);
    return true;
  }

  if (name === "attic") {
    const plank = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.82 });
    const timber = new THREE.MeshStandardMaterial({ color: 0x452714, roughness: 0.85 });
    const winGlow = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.55 });
    plank.userData.surfaceKind = "wood";
    box(THREE, stageGroup, 15, 0.4, 23, plank, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 7.5, 0.4, plank, 0, 3.5, -3.9);
    // Slanted pitched roof walls
    box(THREE, stageGroup, 0.35, 7.5, 21, timber, -4.5, 2.9, 0, 0, 0, -0.48);
    box(THREE, stageGroup, 0.35, 7.5, 21, timber, 4.5, 2.9, 0, 0, 0, 0.48);
    for (let z = 1.5; z >= -3.5; z -= 2.4) {
      box(THREE, stageGroup, 8.2, 0.22, 0.24, timber, 0, 4.1, z);
    }
    const roundWin = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), winGlow);
    roundWin.position.set(0, 2.55, -3.66);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.07, 10, 24), timber);
    frame.position.set(0, 2.55, -3.65);
    stageGroup.add(roundWin, frame);
    addBuiltIn(THREE, stageGroup, -3.1, 1.32, 0.83, timber, plank, "doors");
    return true;
  }

  if (name === "basement") {
    const concrete = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.92 });
    const darkWall = new THREE.MeshStandardMaterial({ color: 0x2e3440, roughness: 0.94 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.4 });
    concrete.userData.surfaceKind = "plaster";
    box(THREE, stageGroup, 15, 0.4, 23, concrete, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 8, 0.4, darkWall, 0, 3.8, -3.9);
    box(THREE, stageGroup, 0.4, 8, 21, darkWall, -6.1, 3.8, 0);
    box(THREE, stageGroup, 0.4, 8, 21, darkWall, 6.1, 3.8, 0);
    // Exposed overhead pipes + cellar stairs silhouette on left
    const pipe1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 11, 12), pipeMat);
    pipe1.rotation.z = Math.PI / 2;
    pipe1.position.set(0, 3.35, -3.45);
    const pipe2 = pipe1.clone();
    pipe2.position.set(0, 3.1, -3.45);
    stageGroup.add(pipe1, pipe2);
    for (let i = 0; i < 6; i++) {
      box(THREE, stageGroup, 1.35, 0.22, 0.42, concrete, -2.5, 0.25 + i * 0.34, -3.4 + i * 0.28);
    }
    addBuiltIn(THREE, stageGroup, 3.03, 1.45, 1.68, pipeMat, darkWall, "shelves");
    box(THREE, stageGroup, 12.25, 0.14, 0.2, pipeMat, 0, 3.95, -3.64);
    return true;
  }

  if (name === "office") {
    const carpet = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.28, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.46, depthWrite: false });
    const mullion = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.35 });
    const cityMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });
    carpet.userData.surfaceKind = "fabric";
    box(THREE, stageGroup, 15, 0.4, 23, carpet, 0, -0.2, 0);
    box(THREE, stageGroup, 0.4, 7, 21, mullion, -6.1, 3.5, 0);
    box(THREE, stageGroup, 0.4, 7, 21, mullion, 6.1, 3.5, 0);
    // Tall glass curtain wall with mullions + city silhouettes outside
    box(THREE, stageGroup, 15, 7, 0.12, glass, 0, 3.5, -3.8);
    for (let x = -7.5; x <= 7.5; x += 1.5) {
      box(THREE, stageGroup, 0.1, 7.2, 0.18, mullion, x, 3.5, -3.74);
    }
    box(THREE, stageGroup, 15, 0.14, 0.18, mullion, 0, 1.2, -3.74);
    box(THREE, stageGroup, 15, 0.14, 0.18, mullion, 0, 3.1, -3.74);
    const heights = [4.2, 5.8, 3.9, 6.2, 4.7];
    heights.forEach((h, i) => {
      box(THREE, stageGroup, 1.6, h, 1.2, cityMat, (i - 2) * 2.1, h / 2 - 0.5, -6.5);
    });
    addBuiltIn(THREE, stageGroup, -2.78, 1.42, 0.86, mullion, carpet, "doors");
    box(THREE, stageGroup, 12.25, 0.14, 0.2, mullion, 0, 3.95, -3.64);
    return true;
  }

  if (name === "elevator_lobby") {
    const marble = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.18 });
    const wall = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.25 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.55, metalness: 0.7 });
    marble.userData.surfaceKind = "tile";
    box(THREE, stageGroup, 15, 0.4, 23, marble, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 8, 0.4, wall, 0, 3.8, -3.9);
    box(THREE, stageGroup, 0.4, 8, 21, wall, -6.1, 3.8, 0);
    box(THREE, stageGroup, 0.4, 8, 21, wall, 6.1, 3.8, 0);
    // Twin metallic elevator doors + floor indicator
    box(THREE, stageGroup, 2.3, 2.7, 0.18, trim, 0, 1.35, -3.68);
    box(THREE, stageGroup, 0.96, 2.48, 0.12, steel, -0.5, 1.24, -3.58);
    box(THREE, stageGroup, 0.96, 2.48, 0.12, steel, 0.5, 1.24, -3.58);
    box(THREE, stageGroup, 0.65, 0.24, 0.1, gold, 0, 2.95, -3.62);
    addBuiltIn(THREE, stageGroup, -3.03, 1.28, 0.76, steel, wall, "doors");
    box(THREE, stageGroup, 12.25, 0.14, 0.2, steel, 0, 3.95, -3.64);
    return true;
  }

  if (name === "library") {
    const oak = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.68 });
    const wall = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.82 });
    const shelfWood = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.65 });
    const bookColors = [0xdc2626, 0x2563eb, 0x16a34a, 0xd97706, 0x7c3aed, 0x0d9488];
    oak.userData.surfaceKind = "wood";
    box(THREE, stageGroup, 15, 0.4, 23, oak, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 8, 0.4, wall, 0, 3.8, -3.9);
    box(THREE, stageGroup, 0.4, 8, 21, wall, -6.1, 3.8, 0);
    box(THREE, stageGroup, 0.4, 8, 21, wall, 6.1, 3.8, 0);
    // Wall-to-wall tall library shelves with colorful books
    for (let row = 0; row < 5; row++) {
      const y = 0.6 + row * 0.62;
      box(THREE, stageGroup, 8.6, 0.08, 0.45, shelfWood, 0, y, -3.55);
      for (let col = -8; col <= 8; col++) {
        const bm = new THREE.MeshStandardMaterial({ color: bookColors[Math.abs(col * 3 + row * 5) % bookColors.length], roughness: 0.7 });
        box(THREE, stageGroup, 0.34, 0.44, 0.3, bm, col * 0.46, y + 0.26, -3.52);
      }
    }
    for (const side of [-1, 1]) {
      addBuiltIn(THREE, stageGroup, side * 5.25, 1.55, 2.6, oak, shelfWood, "shelves");
    }
    box(THREE, stageGroup, 12.25, 0.14, 0.2, oak, 0, 3.95, -3.64);
    return true;
  }

  if (name === "convenience_store") {
    const floor = new THREE.MeshStandardMaterial({ color: 0xc8d2de, roughness: 0.62, metalness: 0.04 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.84 });
    const green = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.5 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
    const red = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    const cooler = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x7dd3fc, emissiveIntensity: 0.45, roughness: 0.2 });
    const doorGlass = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.2,
      depthWrite: false,
    });
    const glassGlintMat = new THREE.MeshStandardMaterial({
      color: 0xf0f9ff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      depthWrite: false,
    });
    const alumMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.72 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
    const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
    const whiteCurb = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.68 });
    const redCurb = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });
    const lampGlow = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 1.5 });
    const extBuildingMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 });
    const extWindowMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.45 });
    floor.userData.surfaceKind = "tile";
    sidewalkMat.userData.surfaceKind = "plaster";
    asphaltMat.userData.surfaceKind = "asphalt";

    // Interior floor bounded at x = -6.3 so exterior sidewalk meets threshold cleanly at x < -6.2
    box(THREE, stageGroup, 12.6, 0.4, 23, floor, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 8, 0.4, wall, 0, 3.8, -3.9);
    // Split leftWall (x = -6.1) around entrance doorway (z in [-0.6, 1.8]) + flanking storefront sidelights
    box(THREE, stageGroup, 0.4, 8, 7.9, wall, -6.1, 3.8, -6.55);
    box(THREE, stageGroup, 0.4, 8, 6.7, wall, -6.1, 3.8, 7.15);
    box(THREE, stageGroup, 0.4, 5.3, 6.4, wall, -6.1, 5.15, 0.6);
    box(THREE, stageGroup, 0.4, 1.05, 2.0, wall, -6.1, 0.325, -1.6);
    box(THREE, stageGroup, 0.4, 1.05, 2.0, wall, -6.1, 0.325, 2.8);
    box(THREE, stageGroup, 0.4, 8, 21, wall, 6.1, 3.8, 0);
    // Crisp interior dark baseboards grounding walls onto the tile floor
    box(THREE, stageGroup, 12.2, 0.14, 0.08, trim, 0, 0.07, -3.68);
    box(THREE, stageGroup, 0.06, 0.14, 9.9, trim, -5.88, 0.07, -5.55);
    box(THREE, stageGroup, 0.06, 0.14, 8.7, trim, -5.88, 0.07, 6.15);
    box(THREE, stageGroup, 0.06, 0.14, 21, trim, 5.88, 0.07, 0);

    // Full-depth doorway portal jambs, threshold sill, transom, and storefront sidelight windows
    box(THREE, stageGroup, 0.48, 2.5, 0.09, trim, -6.1, 1.25, -0.555);
    box(THREE, stageGroup, 0.48, 2.5, 0.09, trim, -6.1, 1.25, 1.755);
    box(THREE, stageGroup, 0.48, 0.09, 2.4, trim, -6.1, 2.46, 0.6);
    box(THREE, stageGroup, 0.24, 0.06, 2.34, trim, -6.06, 2.08, 0.6);
    box(THREE, stageGroup, 0.42, 0.022, 2.4, alumMat, -6.11, 0.011, 0.6);
    box(THREE, stageGroup, 0.04, 0.34, 2.28, doorGlass, -6.08, 2.27, 0.6);
    box(THREE, stageGroup, 0.045, 0.3, 0.05, glassGlintMat, -6.075, 2.27, 0.2, 0.55, 0, 0);
    box(THREE, stageGroup, 0.045, 0.3, 0.05, glassGlintMat, -6.075, 2.27, 1.0, 0.55, 0, 0);
    // Flanking storefront glass windows (z in [-2.6, -0.6] and [1.8, 3.8], y in [0.85, 2.5])
    for (const [zc, outerZ] of [[-1.6, -2.56], [2.8, 3.76]]) {
      box(THREE, stageGroup, 0.48, 0.08, 2.04, trim, -6.1, 0.87, zc);
      box(THREE, stageGroup, 0.48, 0.08, 2.04, trim, -6.1, 2.46, zc);
      box(THREE, stageGroup, 0.48, 1.66, 0.08, trim, -6.1, 1.66, outerZ);
      box(THREE, stageGroup, 0.44, 1.58, 0.06, trim, -6.1, 1.66, zc);
      box(THREE, stageGroup, 0.04, 1.54, 1.92, doorGlass, -6.06, 1.66, zc);
      box(THREE, stageGroup, 0.045, 0.95, 0.07, glassGlintMat, -6.055, 1.68, zc - 0.36, 0.55, 0, 0);
      box(THREE, stageGroup, 0.045, 0.65, 0.04, glassGlintMat, -6.055, 1.62, zc + 0.44, 0.55, 0, 0);
    }
    // Green / orange / red convenience-store storefront fascia stripes visible from inside & outside
    box(THREE, stageGroup, 0.5, 0.14, 6.44, green, -6.1, 2.66, 0.6);
    box(THREE, stageGroup, 0.5, 0.09, 6.44, orange, -6.1, 2.54, 0.6);
    box(THREE, stageGroup, 0.5, 0.05, 6.44, red, -6.1, 2.47, 0.6);
    // Parted transparent sliding glass panels (open center corridor z in [0.04, 1.16])
    for (const pz of [-0.24, 1.44]) {
      const handleZ = pz < 0.6 ? -0.02 : 1.22;
      box(THREE, stageGroup, 0.04, 2.02, 0.56, doorGlass, -6.04, 1.04, pz);
      box(THREE, stageGroup, 0.045, 0.72, 0.055, glassGlintMat, -6.035, 1.54, pz, 0.52, 0, 0);
      box(THREE, stageGroup, 0.08, 2.04, 0.05, alumMat, -6.04, 1.04, pz - 0.26);
      box(THREE, stageGroup, 0.08, 2.04, 0.05, alumMat, -6.04, 1.04, pz + 0.26);
      box(THREE, stageGroup, 0.08, 0.06, 0.56, alumMat, -6.04, 0.04, pz);
      box(THREE, stageGroup, 0.08, 0.06, 0.56, alumMat, -6.04, 2.04, pz);
      box(THREE, stageGroup, 0.06, 0.08, 0.52, green, -6.04, 1.08, pz);
      box(THREE, stageGroup, 0.06, 0.04, 0.52, orange, -6.04, 1.01, pz);
      box(THREE, stageGroup, 0.06, 0.44, 0.03, alumMat, -5.99, 1.04, handleZ);
    }

    // Continuous exterior sidewalk, red-white curb, asphalt road & across-street silhouettes outside x < -6.2
    box(THREE, stageGroup, 4.0, 0.38, 28, sidewalkMat, -8.2, -0.2, -2);
    box(THREE, stageGroup, 8.8, 0.34, 28, asphaltMat, -14.6, -0.24, -2);
    for (let cz = -12.5; cz <= 8.5; cz += 1.0) {
      box(THREE, stageGroup, 0.22, 0.12, 0.94, Math.abs(Math.round(cz)) % 2 === 0 ? whiteCurb : redCurb, -10.12, 0.02, cz);
    }
    // Exterior canopy overhang + warm exterior streetlamps outside glass
    box(THREE, stageGroup, 1.1, 0.16, 3.2, wall, -6.9, 2.66, 0.6);
    box(THREE, stageGroup, 1.14, 0.08, 3.24, green, -6.9, 2.74, 0.6);
    box(THREE, stageGroup, 1.14, 0.06, 3.24, orange, -6.9, 2.62, 0.6);
    for (const lz of [-2.0, 3.6]) {
      const extPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 8), trim);
      extPole.position.set(-9.5, 1.7, lz);
      const extHead = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.22), lampGlow);
      extHead.position.set(-9.25, 3.35, lz);
      stageGroup.add(extPole, extHead);
    }
    for (const [bx, bz, bh, bd] of [[-19.6, -6.5, 4.2, 5.4], [-19.6, 0.4, 3.8, 4.8], [-19.6, 6.8, 4.4, 5.0]]) {
      box(THREE, stageGroup, 1.8, bh, bd, extBuildingMat, bx, bh * 0.5 - 0.1, bz);
      box(THREE, stageGroup, 0.08, 0.72, bd * 0.56, extWindowMat, bx + 0.91, 1.65, bz);
    }
    if (THREE.PointLight) {
      const extLight = new THREE.PointLight(0xffedd5, 2.2, 9.5, 1.35);
      extLight.position.set(-7.6, 2.45, 0.6);
      stageGroup.add(extLight);
    }

    // Brand stripe banner + glowing beverage coolers
    box(THREE, stageGroup, 10, 0.28, 0.1, green, 0, 3.15, -3.65);
    box(THREE, stageGroup, 10, 0.16, 0.1, orange, 0, 2.9, -3.65);
    for (const cx of [-2.0, 0.0, 2.0]) {
      box(THREE, stageGroup, 1.5, 2.25, 0.25, trim, cx, 1.25, -3.6);
      box(THREE, stageGroup, 1.32, 2.05, 0.28, cooler, cx, 1.25, -3.56);
    }
    addBuiltIn(THREE, stageGroup, 3.5, 1.24, 1.48, green, wall, "shelves");
    box(THREE, stageGroup, 12.25, 0.14, 0.2, green, 0, 3.95, -3.64);
    return true;
  }

  if (name === "police_station") {
    const floor = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
    const wallTop = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.8 });
    const wallBot = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.75 });
    const barMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.25 });
    const badge = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });
    floor.userData.surfaceKind = "tile";
    box(THREE, stageGroup, 15, 0.4, 23, floor, 0, -0.2, 0);
    box(THREE, stageGroup, 15, 8, 0.4, wallTop, 0, 3.8, -3.9);
    box(THREE, stageGroup, 12, 1.4, 0.1, wallBot, 0, 0.7, -3.68);
    box(THREE, stageGroup, 0.4, 8, 21, wallTop, -6.1, 3.8, 0);
    box(THREE, stageGroup, 0.4, 8, 21, wallTop, 6.1, 3.8, 0);
    // Emblem + holding cell bars on right back
    box(THREE, stageGroup, 0.65, 0.65, 0.08, badge, 0, 2.65, -3.66, 0, 0, Math.PI / 4);
    for (let bx = 1.4; bx <= 3.0; bx += 0.28) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 8), barMat);
      bar.position.set(bx, 1.3, -3.45);
      stageGroup.add(bar);
    }
    addBuiltIn(THREE, stageGroup, 3.48, 1.08, 1.54, barMat, wallBot, "doors");
    box(THREE, stageGroup, 12.25, 0.14, 0.2, wallBot, 0, 3.95, -3.64);
    return true;
  }

  if (name === "forest") {
    const moss = new THREE.MeshStandardMaterial({ color: 0x2d5a3c, roughness: 0.92 });
    const pathMat = new THREE.MeshStandardMaterial({ color: 0x8b6b4a, roughness: 0.9 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
    moss.userData.surfaceKind = "grass";
    box(THREE, stageGroup, 36, 0.4, 42, moss, 0, -0.2, -2);
    box(THREE, stageGroup, 2.4, 0.05, 18, pathMat, 0, 0.02, -1);
    addStylizedTree(THREE, stageGroup, -2.5, -1.8, 1.15, 0x2f855a);
    addStylizedTree(THREE, stageGroup, 2.5, -2.0, 1.2, 0x276749);
    addPineTree(THREE, stageGroup, -1.4, -4.2, 1.35, 0x1e4d3b);
    addPineTree(THREE, stageGroup, 1.5, -4.5, 1.4, 0x1b4332);
    addPineTree(THREE, stageGroup, 0.0, -6.2, 1.55, 0x143628);
    // Boulders
    const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), rockMat);
    r1.position.set(-1.9, 0.25, -0.6);
    const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), rockMat);
    r2.position.set(1.95, 0.2, -0.9);
    stageGroup.add(r1, r2);
    addDistantRidge(THREE, stageGroup, 0x38574e);
    for (const [x, z, size] of [[-5.6, -8.8, 1.25], [-3.3, -9.9, 1.1], [2.7, -10.8, 1.25], [5.6, -7.9, 1.4]]) {
      addPineTree(THREE, stageGroup, x, z, size, 0x38574e);
    }
    return true;
  }

  if (name === "forest_camp") {
    const ground = new THREE.MeshStandardMaterial({ color: 0x203f2c, roughness: 0.94 });
    const tentMat = new THREE.MeshStandardMaterial({ color: 0xf06e1e, roughness: 0.82 });
    const tentFlapMat = new THREE.MeshStandardMaterial({ color: 0x3a2417, roughness: 0.9 });
    ground.userData.surfaceKind = "grass";
    box(THREE, stageGroup, 36, 0.4, 42, ground, 0, -0.2, -2);

    // Subtle textured forest-floor earth/moss patch under the camp clearing
    const patchTex = createForestFloorPatchTexture(THREE);
    const clearingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: patchTex || undefined,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: patchTex ? 0.92 : 0.72,
      depthWrite: false,
    });
    if (!patchTex) clearingMat.color.setHex(0x423626);
    const clearing = new THREE.Mesh(new THREE.CircleGeometry(3.55, 36), clearingMat);
    clearing.rotation.x = -Math.PI / 2;
    clearing.scale.set(1.16, 0.9, 1);
    clearing.position.set(0.1, 0.011, -1.75);
    stageGroup.add(clearing);

    // Warm radial campfire bounce-light pool on the ground
    const fireX = 1.1;
    const fireZ = -1.6;
    const warmPoolTex = createCampGlowTexture(
      THREE,
      "rgba(255, 224, 132, 0.88)",
      "rgba(255, 148, 46, 0.56)",
      "rgba(196, 82, 22, 0.22)"
    );
    if (warmPoolTex) {
      const bounceDisc = new THREE.Mesh(
        new THREE.CircleGeometry(3.15, 36),
        new THREE.MeshBasicMaterial({
          map: warmPoolTex,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        })
      );
      bounceDisc.rotation.x = -Math.PI / 2;
      bounceDisc.position.set(fireX, 0.018, fireZ);
      stageGroup.add(bounceDisc);

      const coreGlowDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.75, 28),
        new THREE.MeshBasicMaterial({
          map: warmPoolTex,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      coreGlowDisc.rotation.x = -Math.PI / 2;
      coreGlowDisc.position.set(fireX, 0.024, fireZ);
      stageGroup.add(coreGlowDisc);
    }

    // Triangular tent in background with grounded base flap
    const tent = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.85, 4), tentMat);
    tent.rotation.y = Math.PI / 4;
    tent.position.set(-1.1, 0.92, -3.2);
    stageGroup.add(tent);
    const flap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.92, 3), tentFlapMat);
    flap.position.set(-0.42, 0.45, -2.52);
    flap.rotation.set(-0.42, Math.PI / 4, 0);
    stageGroup.add(flap);

    // Upgraded campfire: scorched ash bed, irregular stone ring, charred cross-logs, glowing embers & layered flame
    const ashBed = new THREE.Mesh(
      new THREE.CircleGeometry(0.44, 18),
      new THREE.MeshStandardMaterial({ color: 0x221d1a, roughness: 1.0 })
    );
    ashBed.rotation.x = -Math.PI / 2;
    ashBed.position.set(fireX, 0.026, fireZ);
    stageGroup.add(ashBed);

    const ringRng = campRand(901);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (ringRng() - 0.5) * 0.14;
      const rad = 0.44 + (ringRng() - 0.5) * 0.05;
      const stTone = new THREE.Color(0x5e6974).offsetHSL((ringRng() - 0.5) * 0.04, 0, (ringRng() - 0.5) * 0.12);
      const st = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.11 + ringRng() * 0.035, 1),
        new THREE.MeshStandardMaterial({ color: stTone, roughness: 0.9 })
      );
      st.scale.set(1.15 + ringRng() * 0.3, 0.62 + ringRng() * 0.25, 0.95 + ringRng() * 0.25);
      st.position.set(fireX + Math.cos(a) * rad, 0.075, fireZ + Math.sin(a) * rad);
      st.rotation.y = ringRng() * Math.PI;
      stageGroup.add(st);
    }

    // Charred cross-logs stacked in a teepee over the embers
    const charredMat = new THREE.MeshStandardMaterial({ color: 0x2b1d15, roughness: 0.95 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.062, 0.64, 7), charredMat);
      log.position.set(fireX + Math.cos(a) * 0.16, 0.14, fireZ + Math.sin(a) * 0.16);
      log.rotation.order = "YXZ";
      log.rotation.y = -a + Math.PI / 2;
      log.rotation.x = 1.12;
      stageGroup.add(log);
    }

    // Glowing embers bed
    const emberRng = campRand(712);
    for (let i = 0; i < 12; i++) {
      const a = emberRng() * Math.PI * 2;
      const d = Math.sqrt(emberRng()) * 0.24;
      const emberMat = new THREE.MeshStandardMaterial({
        color: emberRng() > 0.45 ? 0xff7b1a : 0xff3d00,
        emissive: emberRng() > 0.5 ? 0xff6d00 : 0xd53200,
        emissiveIntensity: 1.5 + emberRng() * 0.8,
        roughness: 0.6,
      });
      const coal = new THREE.Mesh(new THREE.DodecahedronGeometry(0.042 + emberRng() * 0.025, 0), emberMat);
      coal.position.set(fireX + Math.cos(a) * d, 0.06 + emberRng() * 0.04, fireZ + Math.sin(a) * d);
      stageGroup.add(coal);
    }

    // Multi-layered flame: outer translucent orange + mid amber + bright yellow inner core
    const outerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.78, 8),
      new THREE.MeshStandardMaterial({
        color: 0xff7b1a,
        emissive: 0xff5500,
        emissiveIntensity: 1.6,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    outerFlame.position.set(fireX, 0.42, fireZ);
    const midFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.19, 0.58, 7),
      new THREE.MeshStandardMaterial({
        color: 0xffb326,
        emissive: 0xff8c00,
        emissiveIntensity: 2.0,
        transparent: true,
        opacity: 0.84,
        depthWrite: false,
      })
    );
    midFlame.position.set(fireX + 0.02, 0.36, fireZ - 0.02);
    midFlame.rotation.z = -0.09;
    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.36, 7),
      new THREE.MeshStandardMaterial({
        color: 0xfff7a8,
        emissive: 0xfde047,
        emissiveIntensity: 2.4,
      })
    );
    innerFlame.position.set(fireX - 0.01, 0.25, fireZ + 0.01);
    const campLight = new THREE.PointLight(0xff8c2b, 3.0, 9.5, 1.5);
    campLight.position.set(fireX, 0.68, fireZ);
    const emberFill = new THREE.PointLight(0xffa94d, 1.0, 4.4, 2);
    emberFill.position.set(fireX, 0.26, fireZ + 0.22);
    stageGroup.add(outerFlame, midFlame, innerFlame, campLight, emberFill);

    // Rising spark flecks above flame
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    for (const [sx, sy, sz] of [[0.08, 0.88, -0.04], [-0.07, 1.06, 0.06]]) {
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), sparkMat);
      spark.position.set(fireX + sx, sy, fireZ + sz);
      stageGroup.add(spark);
    }

    // Perimeter scatter: seating log, fallen logs, mossy rocks, layered grass tufts (center actor zone stays clear!)
    addFallenLog(THREE, stageGroup, 2.25, -1.25, 0.82, 1.25, 0.13, false);
    addFallenLog(THREE, stageGroup, -2.55, -1.15, -0.35, 1.55, 0.12, true);
    const twigMat = new THREE.MeshStandardMaterial({ color: 0x4b3320, roughness: 0.94 });
    for (const [tx, tz, ry, len] of [
      [-1.95, -0.55, 0.6, 0.52],
      [1.95, -0.45, -0.8, 0.44],
      [-2.35, -2.35, 1.2, 0.58],
      [1.75, -2.65, 0.35, 0.48],
    ]) {
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, len, 6), twigMat);
      twig.position.set(tx, 0.02, tz);
      twig.rotation.set(0, ry, Math.PI / 2);
      stageGroup.add(twig);
    }

    const rocks = [
      [-2.2, -1.75, 1.15, 101],
      [-1.85, -3.55, 1.0, 102],
      [2.15, -2.35, 1.2, 103],
      [2.65, -0.75, 0.85, 104],
      [-2.85, -0.45, 0.9, 105],
      [0.15, -4.15, 1.25, 106],
    ];
    for (const [rx, rz, rs, rseed] of rocks) {
      addMossyRock(THREE, stageGroup, rx, rz, rs, rseed);
    }

    const tufts = [
      [-2.15, -0.25, 1.1, 201],
      [-2.75, -1.65, 1.25, 202],
      [-2.35, -3.15, 1.15, 203],
      [-1.65, -4.1, 1.2, 204],
      [2.15, -0.2, 1.05, 205],
      [2.85, -1.45, 1.2, 206],
      [2.45, -3.2, 1.15, 207],
      [1.35, -3.85, 1.1, 208],
      [-0.3, -4.35, 1.15, 209],
      [-3.15, -2.25, 1.3, 210],
      [3.2, -2.4, 1.25, 211],
      [1.85, -0.75, 0.88, 212],
      [-1.95, -0.85, 0.92, 213],
    ];
    for (const [gx, gz, gs, gseed] of tufts) {
      addGrassTuft(THREE, stageGroup, gx, gz, gs, gseed);
    }

    // Lush 5-tier drooping pine trees with subtle scale/rotation/tint variation
    addLushPineTree(THREE, stageGroup, -2.95, -2.55, 1.32, 0x1a4431, 301);
    addLushPineTree(THREE, stageGroup, 2.85, -2.8, 1.38, 0x183d2e, 302);
    addLushPineTree(THREE, stageGroup, 0.55, -5.25, 1.54, 0x143326, 303);
    addLushPineTree(THREE, stageGroup, -3.85, -4.6, 1.42, 0x1c3f31, 304);
    addLushPineTree(THREE, stageGroup, 3.9, -4.8, 1.46, 0x1c3f31, 305);
    addDistantRidge(THREE, stageGroup, 0x304c43);
    for (const [x, z, size, seed] of [
      [-5.6, -8.8, 1.28, 401],
      [-3.3, -9.9, 1.15, 402],
      [2.7, -10.8, 1.3, 403],
      [5.6, -7.9, 1.42, 404],
    ]) {
      addLushPineTree(THREE, stageGroup, x, z, size, 0x2c4b41, seed);
    }
    return true;
  }

  if (name === "park") {
    const grass = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.88 });
    const stone = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78 });
    const fence = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
    grass.userData.surfaceKind = "grass";
    box(THREE, stageGroup, 36, 0.4, 42, grass, 0, -0.2, -2);
    box(THREE, stageGroup, 2.8, 0.05, 16, stone, 0, 0.02, 0);
    // Park wooden fence rail in background
    box(THREE, stageGroup, 14, 0.1, 0.1, fence, 0, 0.75, -3.8);
    box(THREE, stageGroup, 14, 0.1, 0.1, fence, 0, 0.4, -3.8);
    for (let x = -5; x <= 5; x += 1.6) {
      box(THREE, stageGroup, 0.12, 0.95, 0.12, fence, x, 0.48, -3.8);
    }
    addStylizedTree(THREE, stageGroup, -2.6, -2.6, 1.15, 0x22c55e);
    addStylizedTree(THREE, stageGroup, 2.6, -2.8, 1.2, 0x16a34a);
    addDistantRidge(THREE, stageGroup, 0x5d806c);
    for (const [x, z, size] of [[-5.6, -8.8, 1.25], [-3.3, -9.9, 1.1], [2.7, -10.8, 1.25], [5.6, -7.9, 1.4]]) {
      addStylizedTree(THREE, stageGroup, x, z, size, 0x5d806c);
    }
    return true;
  }

  if (name === "beach") {
    const sand = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.88 });
    const water = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.25, metalness: 0.15 });
    const foam = new THREE.MeshStandardMaterial({ color: 0xf0fdfa, roughness: 0.6 });
    sand.userData.surfaceKind = "sand";
    box(THREE, stageGroup, 40, 0.4, 18, sand, 0, -0.2, 5.2);
    box(THREE, stageGroup, 60, 0.36, 46, water, 0, -0.22, -26.2);
    box(THREE, stageGroup, 40, 0.04, 0.55, foam, 0, 0.01, -3.5);
    const island = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x658c91, roughness: 1 }));
    island.scale.set(6.4, 1.4, 2.2);
    island.position.set(-5.2, -0.2, -24);
    stageGroup.add(island);
    addPalmTree(THREE, stageGroup, -2.5, -2.0, -0.22);
    addPalmTree(THREE, stageGroup, 2.5, -2.2, 0.24);
    return true;
  }

  if (name === "alley") {
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.15 });
    const brick = new THREE.MeshStandardMaterial({ color: 0x4b2e2b, roughness: 0.9 });
    const neon = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xf43f5e, emissiveIntensity: 1.6 });
    const neon2 = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.4 });
    asphalt.userData.surfaceKind = "asphalt";
    box(THREE, stageGroup, 6.8, 0.4, 36, asphalt, 0, -0.2, -3);
    box(THREE, stageGroup, 0.4, 8, 36, brick, -3.4, 3.8, -3);
    box(THREE, stageGroup, 0.4, 8, 36, brick, 3.4, 3.8, -3);
    // Glowing neon signs mounted on alley walls
    box(THREE, stageGroup, 0.12, 1.3, 0.55, neon, -3.1, 2.4, -2.2);
    box(THREE, stageGroup, 0.12, 1.1, 0.5, neon2, 3.1, 2.1, -3.6);
    const dumpster = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.95, 1.5), new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.75 }));
    dumpster.position.set(-1.7, 0.48, -3.2);
    stageGroup.add(dumpster);
    return true;
  }

  return false;
}
