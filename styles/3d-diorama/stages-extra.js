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
    const ground = new THREE.MeshStandardMaterial({ color: 0x244732, roughness: 0.92 });
    const tentMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.78 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const fireMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf97316, emissiveIntensity: 1.8 });
    ground.userData.surfaceKind = "grass";
    box(THREE, stageGroup, 36, 0.4, 42, ground, 0, -0.2, -2);
    // Triangular tent in background
    const tent = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.85, 4), tentMat);
    tent.rotation.y = Math.PI / 4;
    tent.position.set(-1.1, 0.92, -3.2);
    stageGroup.add(tent);
    // Glowing campfire + stone ring in midground
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), stone);
      st.position.set(1.1 + Math.cos(a) * 0.42, 0.1, -1.6 + Math.sin(a) * 0.42);
      stageGroup.add(st);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 6), fireMat);
    flame.position.set(1.1, 0.35, -1.6);
    const campLight = new THREE.PointLight(0xff8c2b, 2.2, 8);
    campLight.position.set(1.1, 0.75, -1.6);
    stageGroup.add(flame, campLight);
    addPineTree(THREE, stageGroup, -2.9, -2.5, 1.3, 0x163a2a);
    addPineTree(THREE, stageGroup, 2.8, -2.8, 1.35, 0x163a2a);
    addPineTree(THREE, stageGroup, 0.6, -5.2, 1.5, 0x102a1f);
    addDistantRidge(THREE, stageGroup, 0x304c43);
    for (const [x, z, size] of [[-5.6, -8.8, 1.25], [-3.3, -9.9, 1.1], [2.7, -10.8, 1.25], [5.6, -7.9, 1.4]]) {
      addPineTree(THREE, stageGroup, x, z, size, 0x304c43);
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
