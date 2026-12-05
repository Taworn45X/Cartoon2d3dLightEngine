/**
 * Themed 3D Stage Library (8 rich, wide-environment Horror, Elevator, Isaan Rural, and Modern City stages).
 * Every stage is layered from foreground -> midground -> deep background -> horizon so camera pans
 * and helicopter flyovers reveal a populated, believable low-poly world.
 */

export const THEMED_STAGE_CONFIGS = Object.freeze({
  // Horror & Enclosed Tension
  haunted_corridor: { fov: 44, basePos: [0, 1.58, 6.8], baseTarget: [0, 0.72, -2.5], subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  elevator_interior: { fov: 46, basePos: [0, 1.55, 4.7], baseTarget: [0, 0.75, -0.5], subjectOrigin: [0, 0, 0], grounded: true, outdoor: false },
  haunted_house_isaan: { fov: 44, basePos: [0, 1.72, 7.6], baseTarget: [0, 0.85, -1.5], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },

  // Isaan / Rural Thailand
  isaan_rice_field: { fov: 45, basePos: [0, 1.82, 7.8], baseTarget: [0, 0.75, -1.8], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  isaan_road: { fov: 45, basePos: [0, 1.8, 7.8], baseTarget: [0, 0.78, -2.5], widePullback: 5.6, subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  isaan_welcome_sign: { fov: 46, basePos: [0, 1.95, 8.6], baseTarget: [0, 1.35, -3.0], subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },

  // Modern City & Aerial Flyover
  city_skyline: { fov: 50, basePos: [0, 3.2, 10.6], baseTarget: [0, 1.9, -7.0], subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  city_welcome_sign: { fov: 47, basePos: [0, 2.15, 9.0], baseTarget: [0, 1.45, -3.5], subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },

  // Cultural Concert & Campus
  mor_lam_stage: { fov: 46, basePos: [0, 1.85, 8.6], baseTarget: [0, 1.35, -2.5], subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
  rmuti_campus: { fov: 46, basePos: [0, 1.95, 8.8], baseTarget: [0, 1.35, -3.2], subjectOrigin: [0, 0, 0], grounded: true, outdoor: true },
});

function box(THREE, g, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

function makeSignTexture(THREE, lines, bgHex = "#1e3a8a", borderHex = "#facc15", textHex = "#ffffff") {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = textHex;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (lines.length === 1) {
    ctx.font = "bold 46px Kanit, sans-serif";
    ctx.fillText(lines[0], 256, 96);
  } else {
    ctx.font = "bold 42px Kanit, sans-serif";
    ctx.fillText(lines[0], 256, 66);
    ctx.font = "bold 32px Kanit, sans-serif";
    ctx.fillStyle = borderHex;
    ctx.fillText(lines[1], 256, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addDistantHills(THREE, g, zBase = -26, colorHex = 0x3b6e5c, count = 7) {
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.96 });
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * 8.5;
    const h = 4.2 + ((i * 19) % 5) * 1.1;
    const r = 6.2 + ((i * 7) % 3) * 1.6;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mat);
    hill.position.set(x, h * 0.42, zBase - (i % 2) * 4);
    hill.rotation.y = i * 0.7;
    g.add(hill);
  }
}

function addSugarPalm(THREE, g, x, z, scale = 1, lean = 0.06) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.78 });
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.rotation.z = lean;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.2 * scale, 4.4 * scale, 7), trunkMat);
  trunk.position.y = 2.2 * scale;
  tree.add(trunk);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.3 * scale, 0.06 * scale, 1.15 * scale), leafMat);
    frond.position.set(Math.sin(a) * 0.55 * scale, 4.35 * scale, Math.cos(a) * 0.55 * scale);
    frond.rotation.set(0.38, a, 0);
    tree.add(frond);
  }
  g.add(tree);
}

function addMangoTree(THREE, g, x, z, scale = 1, leafHex = 0x2d6a4f) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.8 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.24 * scale, 1.8 * scale, 7), trunkMat);
  trunk.position.set(x, 0.9 * scale, z);
  g.add(trunk);
  for (const [dx, dy, dz, s] of [[0, 2.3, 0, 1.35], [-0.65, 2.0, 0.2, 0.95], [0.65, 2.05, -0.2, 0.98], [0, 2.9, -0.1, 0.9]]) {
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(s * scale, 0), leafMat);
    crown.position.set(x + dx * scale, dy * scale, z + dz * scale);
    g.add(crown);
  }
}

function addBananaCluster(THREE, g, x, z, dark = false) {
  const stemMat = new THREE.MeshStandardMaterial({ color: dark ? 0x1b3320 : 0x3f6212, roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: dark ? 0x14331d : 0x4d7c0f, roughness: 0.78 });
  const gr = new THREE.Group();
  gr.position.set(x, 0, z);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.75, 6), stemMat);
  stem.position.y = 0.88;
  gr.add(stem);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const lf = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 1.4), leafMat);
    lf.position.set(Math.sin(a) * 0.64, 1.72, Math.cos(a) * 0.64);
    lf.rotation.set(0.42, a, 0);
    gr.add(lf);
  }
  g.add(gr);
}

function addGrassTuft(THREE, g, x, z, scale = 1, colorHex = 0x4d7c0f) {
  const m = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.9 });
  box(THREE, g, 0.14 * scale, 0.34 * scale, 0.14 * scale, m, x, 0.17 * scale, z, 0.18, 0.4, 0.12);
  box(THREE, g, 0.12 * scale, 0.28 * scale, 0.12 * scale, m, x + 0.12 * scale, 0.14 * scale, z + 0.08 * scale, -0.15, 1.1, -0.18);
}

function addIsaanStiltHouse(THREE, g, x, z, scale = 1, eerie = false, rotY = 0) {
  const gr = new THREE.Group();
  gr.position.set(x, 0, z);
  gr.rotation.y = rotY;
  gr.scale.setScalar(scale);

  const woodMain = new THREE.MeshStandardMaterial({ color: eerie ? 0x3b281c : 0x7c4a26, roughness: 0.9 });
  const woodDark = new THREE.MeshStandardMaterial({ color: eerie ? 0x22160f : 0x4a2c15, roughness: 0.94 });
  const roofMat = new THREE.MeshStandardMaterial({ color: eerie ? 0x334155 : 0x9a3412, roughness: 0.72, metalness: 0.28 });
  const winMat = new THREE.MeshStandardMaterial({
    color: eerie ? 0x090d16 : 0xfef3c7,
    emissive: eerie ? 0x1e293b : 0xf59e0b,
    emissiveIntensity: eerie ? 0.2 : 0.45,
  });
  const jarMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });

  // 6 wooden stilts
  for (const sx of [-1.9, 0, 1.9]) {
    for (const sz of [-1.2, 1.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.85, 7), woodDark);
      post.position.set(sx, 0.92, sz);
      gr.add(post);
    }
  }
  // Raised deck + front veranda railing
  box(THREE, gr, 4.6, 0.18, 3.2, woodDark, 0, 1.85, 0);
  box(THREE, gr, 4.5, 0.08, 0.08, woodMain, 0, 2.55, 1.52);
  for (let rx = -2.1; rx <= 2.1; rx += 0.7) {
    box(THREE, gr, 0.07, 0.65, 0.07, woodDark, rx, 2.22, 1.52);
  }
  // Main house cabin
  box(THREE, gr, 4.2, 2.1, 2.3, woodMain, 0, 2.95, -0.25);
  // Windows + wooden shutters (one ajar if eerie!)
  box(THREE, gr, 0.72, 0.85, 0.08, winMat, -1.1, 3.05, 0.92);
  box(THREE, gr, 0.72, 0.85, 0.08, winMat, 1.1, 3.05, 0.92);
  box(THREE, gr, 0.34, 0.88, 0.06, woodDark, -1.56, 3.05, 0.98, 0, 0.35, 0);
  box(THREE, gr, 0.34, 0.88, 0.06, woodDark, 1.56, 3.05, 0.98, 0, eerie ? -0.85 : -0.3, 0);
  // Front wooden stairs
  box(THREE, gr, 0.09, 2.2, 0.09, woodDark, -0.35, 0.95, 1.9, 0.42, 0, 0);
  box(THREE, gr, 0.09, 2.2, 0.09, woodDark, 0.35, 0.95, 1.9, 0.42, 0, 0);
  for (let s = 0; s < 5; s++) {
    box(THREE, gr, 0.72, 0.07, 0.14, woodMain, 0, 0.3 + s * 0.35, 2.24 - s * 0.16);
  }
  // Pitched Thai gable roof + gable triangle trim
  box(THREE, gr, 5.2, 0.14, 2.2, roofMat, 0, 4.48, -0.92, -0.45, 0, 0);
  box(THREE, gr, 5.2, 0.14, 2.2, roofMat, 0, 4.48, 0.56, 0.45, 0, 0);
  // Clay water jars (โอ่งน้ำ) under stilts
  for (const jx of [-1.25, -0.75]) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.58, 9), jarMat);
    jar.position.set(jx, 0.29, 0.85);
    gr.add(jar);
  }
  g.add(gr);
}

function addRoadsideSala(THREE, g, x, z, rotY = 0) {
  // Traditional Thai roadside pavilion (ศาลาพักผู้โดยสาร)
  const gr = new THREE.Group();
  gr.position.set(x, 0, z);
  gr.rotation.y = rotY;
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.6 });
  box(THREE, gr, 2.4, 0.18, 1.5, postMat, 0, 0.09, 0);
  for (const px of [-1.0, 1.0]) {
    for (const pz of [-0.55, 0.55]) {
      box(THREE, gr, 0.14, 2.2, 0.14, postMat, px, 1.15, pz);
    }
  }
  box(THREE, gr, 1.9, 0.1, 0.48, woodMat, 0, 0.55, -0.22);
  box(THREE, gr, 2.8, 0.12, 1.25, roofMat, 0, 2.52, -0.42, -0.42, 0, 0);
  box(THREE, gr, 2.8, 0.12, 1.25, roofMat, 0, 2.52, 0.42, 0.42, 0, 0);
  g.add(gr);
}

function addStreetCar(THREE, g, x, z, colorHex = 0xef4444, dirZ = -1) {
  const gr = new THREE.Group();
  gr.position.set(x, 0, z);
  if (dirZ > 0) gr.rotation.y = Math.PI;
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.15, metalness: 0.6 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.5 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2e2e, emissive: 0xef4444, emissiveIntensity: 1.4 });

  box(THREE, gr, 1.15, 0.45, 2.25, bodyMat, 0, 0.42, 0);
  box(THREE, gr, 0.98, 0.42, 1.15, glassMat, 0, 0.82, 0.1);
  for (const [wx, wz] of [[-0.58, 0.68], [0.58, 0.68], [-0.58, -0.68], [0.58, -0.68]]) {
    box(THREE, gr, 0.18, 0.34, 0.34, wheelMat, wx, 0.18, wz);
  }
  box(THREE, gr, 0.24, 0.12, 0.06, headMat, -0.36, 0.46, -1.14);
  box(THREE, gr, 0.24, 0.12, 0.06, headMat, 0.36, 0.46, -1.14);
  box(THREE, gr, 0.24, 0.12, 0.06, tailMat, -0.36, 0.46, 1.14);
  box(THREE, gr, 0.24, 0.12, 0.06, tailMat, 0.36, 0.46, 1.14);
  g.add(gr);
}

function addStreetLamp(THREE, g, x, z, faceDir = 1) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.65 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.4 });
  box(THREE, g, 0.12, 4.2, 0.12, poleMat, x, 2.1, z);
  box(THREE, g, 1.05, 0.09, 0.09, poleMat, x + faceDir * 0.48, 4.12, z);
  box(THREE, g, 0.36, 0.09, 0.22, bulbMat, x + faceDir * 0.88, 4.04, z);
}

function addSkyscraper(THREE, g, x, z, w, h, d, bodyHex, accentHex, seed = 1, hasBillboard = false) {
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.32, metalness: 0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.4 });
  const glassStripe = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.18, metalness: 0.72 });
  const winLit = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: accentHex, emissiveIntensity: 0.9, roughness: 0.2 });
  const winDark = new THREE.MeshStandardMaterial({ color: 0x0b1120, roughness: 0.25, metalness: 0.5 });

  // Main tower + stepped upper crown
  box(THREE, g, w, h, d, bodyMat, x, h / 2, z);
  box(THREE, g, w * 0.72, Math.min(2.2, h * 0.18), d * 0.72, glassStripe, x, h + Math.min(1.1, h * 0.09), z);
  // Rooftop AC units & cornice
  box(THREE, g, w + 0.16, 0.18, d + 0.16, trimMat, x, h, z);
  box(THREE, g, 0.55, 0.42, 0.48, trimMat, x - w * 0.2, h + 0.22, z + d * 0.15);

  if (h >= 8.5) {
    const topY = h + Math.min(2.2, h * 0.18);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.09, 2.2, 6), trimMat);
    spire.position.set(x, topY + 1.1, z);
    g.add(spire);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 1.8 })
    );
    beacon.position.set(x, topY + 2.2, z);
    g.add(beacon);
  }

  // Dense glowing window bands on front AND inner street-facing side
  const rows = Math.min(11, Math.floor((h - 1.2) / 0.72));
  const cols = Math.max(2, Math.min(4, Math.floor(w / 0.6)));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = ((r * 7 + c * 11 + seed * 13) % 5) < 3;
      const wx = x + (c - (cols - 1) / 2) * (w * 0.72 / Math.max(1, cols - 1 || 1));
      const wy = 1.2 + r * 0.72;
      box(THREE, g, 0.28, 0.38, 0.05, lit ? winLit : winDark, wx, wy, z + d / 2 + 0.02);
    }
  }

  if (hasBillboard) {
    const bbMat = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 1.35, roughness: 0.2 });
    const sideX = x < 0 ? x + w / 2 + 0.08 : x - w / 2 - 0.08;
    box(THREE, g, 0.12, 1.5, 2.1, bbMat, sideX, Math.min(h * 0.55, 4.6), z);
  }
}

function addDenseCityBlock(THREE, g, zStart = -4) {
  // Elevated skytrain/highway overpass bridge spanning across the avenue
  const concrete = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 });
  const railGlow = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.1 });
  const bridgeZ = zStart - 7.5;
  box(THREE, g, 22, 0.75, 2.2, concrete, 0, 5.1, bridgeZ);
  box(THREE, g, 22, 0.12, 2.32, railGlow, 0, 5.45, bridgeZ);
  box(THREE, g, 0.85, 5.1, 0.9, concrete, -5.1, 2.55, bridgeZ);
  box(THREE, g, 0.85, 5.1, 0.9, concrete, 5.1, 2.55, bridgeZ);

  // Multi-tier skyscraper grid stretching deep into the horizon
  const towers = [
    // Left avenue row
    [-6.2, zStart - 0.5, 3.0, 9.2, 2.8, 0x1e293b, 0x38bdf8, 1, true],
    [-6.4, zStart - 5.2, 3.2, 11.4, 3.0, 0x0f172a, 0xec4899, 2, true],
    [-6.6, zStart - 10.8, 3.4, 13.0, 3.2, 0x1e293b, 0xfbbf24, 3, false],
    [-6.8, zStart - 16.5, 3.6, 14.5, 3.4, 0x0f172a, 0x38bdf8, 4, true],
    [-10.4, zStart - 3.0, 3.4, 10.5, 3.2, 0x334155, 0x60a5fa, 5, false],
    [-10.8, zStart - 10.0, 3.8, 14.8, 3.6, 0x1e293b, 0xf472b6, 6, false],
    // Right avenue row
    [6.2, zStart - 0.8, 3.0, 8.6, 2.8, 0x334155, 0xfbbf24, 7, true],
    [6.4, zStart - 5.6, 3.2, 12.2, 3.0, 0x1e293b, 0x38bdf8, 8, true],
    [6.6, zStart - 11.2, 3.4, 11.8, 3.2, 0x0f172a, 0xec4899, 9, false],
    [6.8, zStart - 17.0, 3.6, 15.2, 3.4, 0x1e293b, 0xf59e0b, 10, true],
    [10.4, zStart - 3.4, 3.4, 11.0, 3.2, 0x0f172a, 0x38bdf8, 11, false],
    [10.8, zStart - 10.6, 3.8, 15.5, 3.6, 0x334155, 0x60a5fa, 12, false],
    // Deep horizon central skyline towers
    [-3.4, zStart - 21.0, 3.4, 15.8, 3.2, 0x0f172a, 0x38bdf8, 13, false],
    [3.6, zStart - 21.5, 3.4, 14.6, 3.2, 0x1e293b, 0xec4899, 14, false],
    [0.0, zStart - 25.5, 4.2, 18.5, 3.6, 0x0f172a, 0x38bdf8, 15, false],
    [-8.5, zStart - 24.0, 4.0, 16.2, 3.6, 0x1e293b, 0xfbbf24, 16, false],
    [8.8, zStart - 24.5, 4.0, 16.8, 3.6, 0x0f172a, 0x60a5fa, 17, false],
  ];
  for (const t of towers) addSkyscraper(THREE, g, ...t);

  // Streetlamps & roadside trees lining both sides of the avenue
  for (let z = zStart + 2.5; z >= zStart - 18; z -= 4.8) {
    addStreetLamp(THREE, g, -4.35, z, 1);
    addStreetLamp(THREE, g, 4.35, z, -1);
  }
  // Cars driving along both directions
  addStreetCar(THREE, g, -2.0, zStart - 1.8, 0xef4444, -1);
  addStreetCar(THREE, g, -2.0, zStart - 9.2, 0x38bdf8, -1);
  addStreetCar(THREE, g, 2.0, zStart - 5.2, 0xfacc15, 1);
  addStreetCar(THREE, g, 2.0, zStart - 14.0, 0xf8fafc, 1);
}

/**
 * Build geometry for one of the 8 themed stages. Returns true if matched.
 */
export function buildThemedStageGeometry(THREE, stageGroup, name) {
  if (name === "haunted_corridor") {
    const floorDark = new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.88 });
    const floorTile = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.82 });
    const wallLower = new THREE.MeshStandardMaterial({ color: 0x1e2a26, roughness: 0.92 });
    const wallUpper = new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.95 });
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x12151a, roughness: 0.96 });
    const doorWood = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.88 });
    const rustTrim = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.78, metalness: 0.4 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.65 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.8 });
    const exitRed = new THREE.MeshStandardMaterial({ color: 0xff2e2e, emissive: 0xdc2626, emissiveIntensity: 1.6 });
    const dimBulb = new THREE.MeshStandardMaterial({ color: 0xd9f99d, emissive: 0xa3e635, emissiveIntensity: 0.9 });
    const spillLight = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.7 });

    // Base floor + checkered institutional tiles
    box(THREE, stageGroup, 5.2, 0.4, 28, floorDark, 0, -0.2, -7);
    for (let z = 3; z >= -18; z -= 1.4) {
      for (let x = -1.8; x <= 1.8; x += 1.2) {
        if ((Math.round(z) + Math.round(x)) % 2 === 0) {
          box(THREE, stageGroup, 1.15, 0.02, 1.35, floorTile, x, 0.01, z);
        }
      }
    }
    // Two-tone peeling institutional walls + baseboard + wainscoting rail
    box(THREE, stageGroup, 0.4, 1.4, 28, wallLower, -2.55, 0.7, -7);
    box(THREE, stageGroup, 0.4, 4.2, 28, wallUpper, -2.55, 3.5, -7);
    box(THREE, stageGroup, 0.4, 1.4, 28, wallLower, 2.55, 0.7, -7);
    box(THREE, stageGroup, 0.4, 4.2, 28, wallUpper, 2.55, 3.5, -7);
    box(THREE, stageGroup, 0.1, 0.14, 28, rustTrim, -2.32, 1.4, -7);
    box(THREE, stageGroup, 0.1, 0.14, 28, rustTrim, 2.32, 1.4, -7);
    box(THREE, stageGroup, 5.6, 0.35, 28, ceilingMat, 0, 5.3, -7);
    box(THREE, stageGroup, 5.2, 5.6, 0.4, ceilingMat, 0, 2.6, -19.5);

    // Overhead rusty steel pipes running along the ceiling
    for (const px of [-1.75, -1.45, 1.65]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 26, 8), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, 4.92, -7);
      stageGroup.add(pipe);
    }

    // Structural ribs, caged ceiling lamps (one crooked!), and recessed side doors with handles
    for (let z = 1.5; z >= -16.5; z -= 3.4) {
      box(THREE, stageGroup, 0.22, 5.2, 0.26, rustTrim, -2.26, 2.6, z);
      box(THREE, stageGroup, 0.22, 5.2, 0.26, rustTrim, 2.26, 2.6, z);
      box(THREE, stageGroup, 4.6, 0.2, 0.26, rustTrim, 0, 5.02, z);
      const crooked = z === -5.3 ? 0.18 : 0;
      box(THREE, stageGroup, 0.78, 0.08, 0.16, dimBulb, 0, 4.86, z, 0, 0, crooked);
      // Side doors + brass handles
      box(THREE, stageGroup, 0.14, 2.32, 1.18, rustTrim, -2.3, 1.16, z - 1.7);
      box(THREE, stageGroup, 0.12, 2.22, 1.05, doorWood, -2.25, 1.12, z - 1.7);
      box(THREE, stageGroup, 0.06, 0.06, 0.06, brassMat, -2.18, 1.02, z - 1.35);

      box(THREE, stageGroup, 0.14, 2.32, 1.18, rustTrim, 2.3, 1.16, z - 1.7);
      if (z === -5.3) {
        // One door eerily ajar with warm glow peeking from inside!
        box(THREE, stageGroup, 0.12, 2.22, 1.05, spillLight, 2.28, 1.12, z - 1.7);
        box(THREE, stageGroup, 0.12, 2.22, 1.05, doorWood, 1.95, 1.12, z - 1.45, 0, -0.6, 0);
      } else {
        box(THREE, stageGroup, 0.12, 2.22, 1.05, doorWood, 2.25, 1.12, z - 1.7);
        box(THREE, stageGroup, 0.06, 0.06, 0.06, brassMat, 2.18, 1.02, z - 1.35);
      }
    }

    // Abandoned crooked wooden bench further down the hall
    box(THREE, stageGroup, 0.55, 0.08, 1.6, doorWood, -1.65, 0.48, -6.2, 0, 0.18, 0);
    box(THREE, stageGroup, 0.48, 0.45, 0.08, rustTrim, -1.72, 0.24, -5.6);
    box(THREE, stageGroup, 0.48, 0.45, 0.08, rustTrim, -1.58, 0.24, -6.8);

    // Red glowing EXIT sign box at far end
    box(THREE, stageGroup, 1.12, 0.44, 0.16, ceilingMat, 0, 3.65, -12.6);
    box(THREE, stageGroup, 0.96, 0.32, 0.18, exitRed, 0, 3.65, -12.56);
    const eerieLight = new THREE.PointLight(0xef4444, 2.0, 11.0);
    eerieLight.position.set(0, 3.2, -11.5);
    stageGroup.add(eerieLight);
    return true;
  }

  if (name === "elevator_interior") {
    const steelWall = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.34, metalness: 0.68 });
    const seamDark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.5 });
    const floorBase = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const floorTile = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });
    const doorSteel = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.28, metalness: 0.76 });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.08, metalness: 0.92 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.88 });
    const ceilLight = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x7dd3fc, emissiveIntensity: 1.2 });
    const ledRed = new THREE.MeshStandardMaterial({ color: 0xff4444, emissive: 0xef4444, emissiveIntensity: 1.6 });
    const btnGlow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.15 });
    const signTex = makeSignTexture(THREE, ["13 ▼"], "#090d16", "#ef4444", "#ff4444");
    const dispMat = signTex
      ? new THREE.MeshStandardMaterial({ map: signTex, emissive: 0x7f1d1d, emissiveIntensity: 0.9 })
      : ledRed;

    // Cabin shell + floor tiles + brushed panel seams
    box(THREE, stageGroup, 3.8, 0.3, 4.4, floorBase, 0, -0.15, 0);
    for (let x = -1.2; x <= 1.2; x += 0.8) {
      for (let z = -1.2; z <= 1.2; z += 0.8) {
        if ((Math.round(x * 10) + Math.round(z * 10)) % 16 === 0) {
          box(THREE, stageGroup, 0.76, 0.02, 0.76, floorTile, x, 0.01, z);
        }
      }
    }
    box(THREE, stageGroup, 3.8, 4.4, 0.25, steelWall, 0, 2.2, -1.9);
    box(THREE, stageGroup, 0.25, 4.4, 4.6, steelWall, -1.85, 2.2, 0.1);
    box(THREE, stageGroup, 0.25, 4.4, 4.6, steelWall, 1.85, 2.2, 0.1);
    box(THREE, stageGroup, 3.9, 0.25, 4.6, seamDark, 0, 4.35, 0.1);
    // Vertical steel panel seams & kickplates
    for (const sz of [-0.9, 0.1, 1.1]) {
      box(THREE, stageGroup, 0.04, 4.2, 0.04, seamDark, -1.72, 2.1, sz);
      box(THREE, stageGroup, 0.04, 4.2, 0.04, seamDark, 1.72, 2.1, sz);
    }
    box(THREE, stageGroup, 3.6, 0.24, 0.06, seamDark, 0, 0.12, -1.76);
    // Ceiling light grid (4 frosted panels)
    for (const [cx, cz] of [[-0.65, -0.65], [0.65, -0.65], [-0.65, 0.55], [0.65, 0.55]]) {
      box(THREE, stageGroup, 1.05, 0.08, 0.95, ceilLight, cx, 4.2, cz);
    }
    // Double sliding elevator doors + brushed door frame + floor track
    box(THREE, stageGroup, 2.25, 2.7, 0.12, seamDark, 0, 1.35, -1.78);
    box(THREE, stageGroup, 0.98, 2.56, 0.08, doorSteel, -0.51, 1.28, -1.72);
    box(THREE, stageGroup, 0.98, 2.56, 0.08, doorSteel, 0.51, 1.28, -1.72);
    box(THREE, stageGroup, 0.04, 2.56, 0.1, seamDark, 0, 1.28, -1.7);
    // Digital floor indicator display ("13 ▼") above doors
    box(THREE, stageGroup, 0.88, 0.34, 0.1, seamDark, 0, 2.95, -1.74);
    box(THREE, stageGroup, 0.74, 0.24, 0.11, dispMat, 0, 2.95, -1.72);
    // Framed mirror + inspection certificate plaque on left wall
    box(THREE, stageGroup, 0.06, 1.65, 1.75, seamDark, -1.71, 2.15, -0.35);
    box(THREE, stageGroup, 0.07, 1.52, 1.62, mirrorMat, -1.7, 2.15, -0.35);
    // Wrap-around stainless handrails
    box(THREE, stageGroup, 0.07, 0.07, 3.2, railMat, -1.64, 1.02, -0.1);
    box(THREE, stageGroup, 0.07, 0.07, 3.2, railMat, 1.64, 1.02, -0.1);
    // Detailed button console on right wall (floor buttons + red ALARM + speaker grille)
    box(THREE, stageGroup, 0.1, 1.35, 0.44, seamDark, 1.68, 1.48, -1.12);
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 2; c++) {
        const isAlarm = r === 0 && c === 0;
        const isThirteen = r === 4 && c === 1;
        box(THREE, stageGroup, 0.11, 0.07, 0.07, isAlarm || isThirteen ? ledRed : btnGlow, 1.65, 1.02 + r * 0.15, -1.2 + c * 0.16);
      }
    }
    const cabinLight = new THREE.PointLight(0xdbeafe, 1.65, 6.8);
    cabinLight.position.set(0, 3.85, -0.15);
    stageGroup.add(cabinLight);
    return true;
  }

  if (name === "haunted_house_isaan") {
    const dirtMat = new THREE.MeshStandardMaterial({ color: 0x221d17, roughness: 0.96 });
    const oldWood = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.94 });
    const mistMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.18, roughness: 1.0 });
    const lanternGlow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.4 });

    // Wide dark earthen yard + distant dark treeline hills
    box(THREE, stageGroup, 42, 0.4, 42, dirtMat, 0, -0.2, -8);
    addDistantHills(THREE, stageGroup, -22, 0x111827, 6);

    // Detailed eerie Isaan stilt house (บ้านไม้ใต้ถุนสูงเก่า) + hanging lantern
    addIsaanStiltHouse(THREE, stageGroup, -0.1, -4.2, 1.12, true, 0);
    box(THREE, stageGroup, 0.2, 0.3, 0.2, lanternGlow, 1.05, 1.5, -2.85);
    const lLight = new THREE.PointLight(0xf59e0b, 1.7, 7.5);
    lLight.position.set(1.05, 1.4, -2.7);
    stageGroup.add(lLight);

    // Crooked weathered wooden fence & half-open gate in midground
    for (let fx = -4.8; fx <= -1.2; fx += 0.65) {
      box(THREE, stageGroup, 0.09, 1.05, 0.09, oldWood, fx, 0.52, -0.9, 0, 0, ((fx * 7) % 3 - 1) * 0.08);
    }
    box(THREE, stageGroup, 3.8, 0.08, 0.06, oldWood, -3.0, 0.78, -0.9);
    for (let fx = 1.6; fx <= 4.8; fx += 0.65) {
      box(THREE, stageGroup, 0.09, 1.05, 0.09, oldWood, fx, 0.52, -0.9, 0, 0, ((fx * 5) % 3 - 1) * 0.08);
    }
    box(THREE, stageGroup, 3.4, 0.08, 0.06, oldWood, 3.2, 0.78, -0.9);

    // Weathered spirit house (ศาลพระภูมิ) with faded garland on the right
    const shMat = new THREE.MeshStandardMaterial({ color: 0x6b6560, roughness: 0.88 });
    const shGold = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.6 });
    const garland = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 });
    box(THREE, stageGroup, 0.22, 1.45, 0.22, shMat, 2.55, 0.72, -1.7);
    box(THREE, stageGroup, 0.82, 0.12, 0.82, shMat, 2.55, 1.48, -1.7);
    box(THREE, stageGroup, 0.58, 0.58, 0.58, shMat, 2.55, 1.82, -1.7);
    box(THREE, stageGroup, 0.42, 0.1, 0.12, garland, 2.55, 1.56, -1.32);
    const shRoof = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.6, 4), shGold);
    shRoof.position.set(2.55, 2.38, -1.7);
    shRoof.rotation.y = Math.PI / 4;
    stageGroup.add(shRoof);

    // Gnarled dead tree on left + thick banana clusters + dark grass tufts + low ground mist
    addBananaCluster(THREE, stageGroup, -3.1, -2.5, true);
    addBananaCluster(THREE, stageGroup, 3.4, -3.2, true);
    addBananaCluster(THREE, stageGroup, -4.4, -5.8, true);
    addSugarPalm(THREE, stageGroup, -4.2, -7.2, 1.15, 0.09);
    addSugarPalm(THREE, stageGroup, 4.5, -7.8, 1.1, -0.06);
    for (const [gx, gz] of [[-2.4, -0.4], [-1.8, -1.5], [1.9, -0.5], [3.2, -1.8], [-3.6, -1.2]]) {
      addGrassTuft(THREE, stageGroup, gx, gz, 1.25, 0x1b3320);
    }
    box(THREE, stageGroup, 16, 0.08, 14, mistMat, 0, 0.16, -2.5);
    return true;
  }

  if (name === "isaan_rice_field") {
    const paddyGreen = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.92 });
    const paddyLush = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.9 });
    const paddyGold = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.88 });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.18, metalness: 0.45 });
    const bundMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.95 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x713f12, roughness: 0.86 });
    const thatchMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.94 });
    const strawMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.92 });
    const jarMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });

    // Wide multi-patch rice paddies + distant rolling Isaan hills
    box(THREE, stageGroup, 48, 0.4, 48, paddyGreen, 0, -0.22, -10);
    addDistantHills(THREE, stageGroup, -26, 0x3b6e5c, 7);
    box(THREE, stageGroup, 12, 0.08, 9, paddyGold, -6.5, 0.03, -6.5);
    box(THREE, stageGroup, 12, 0.08, 9, paddyLush, 6.2, 0.03, -7.2);
    box(THREE, stageGroup, 14, 0.08, 8, paddyGold, 0, 0.03, -15.5);

    // Shimmering irrigation canal + wooden plank bridge
    box(THREE, stageGroup, 42, 0.06, 1.35, waterMat, 0, 0.02, -1.7);
    box(THREE, stageGroup, 1.65, 0.12, 1.85, woodMat, 0.1, 0.11, -1.7);

    // Raised earthen bund walkways (คันนา) + bamboo fence posts
    box(THREE, stageGroup, 36, 0.18, 1.55, bundMat, 0, 0.06, 0.55);
    box(THREE, stageGroup, 0.75, 0.16, 20, bundMat, -2.2, 0.06, -9.5);
    box(THREE, stageGroup, 0.75, 0.16, 20, bundMat, 2.6, 0.06, -9.5);
    for (let fx = -4.5; fx <= -1.4; fx += 0.9) {
      box(THREE, stageGroup, 0.08, 0.8, 0.08, woodMat, fx, 0.44, -0.35);
    }
    box(THREE, stageGroup, 3.4, 0.06, 0.06, woodMat, -2.95, 0.65, -0.35);

    // Rice stalk tufts across the paddies
    for (const [rx, rz, col] of [
      [-3.5, -3.5, 0x65a30d], [-2.8, -4.6, 0xca8a04], [-4.2, -5.8, 0x84cc16],
      [-1.0, -4.2, 0x65a30d], [0.8, -4.8, 0x84cc16], [1.4, -3.4, 0x65a30d],
      [3.5, -4.4, 0x65a30d], [4.6, -6.2, 0xca8a04], [-1.5, -8.5, 0xca8a04],
    ]) {
      addGrassTuft(THREE, stageGroup, rx, rz, 1.35, col);
    }

    // Golden straw haystacks (กองฟาง)
    for (const [hx, hz, s] of [[-3.6, -5.2, 1.1], [-4.8, -6.8, 0.85]]) {
      const hay = new THREE.Mesh(new THREE.ConeGeometry(0.85 * s, 1.45 * s, 8), strawMat);
      hay.position.set(hx, 0.72 * s, hz);
      stageGroup.add(hay);
    }

    // Detailed Isaan field hut (เถียงนา) with ladder, railing, lantern & water jar
    const hx = 2.85;
    const hz = -4.2;
    for (const dx of [-0.95, 0.95]) {
      for (const dz of [-0.85, 0.85]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.6, 7), woodMat);
        post.position.set(hx + dx, 1.3, hz + dz);
        stageGroup.add(post);
      }
    }
    box(THREE, stageGroup, 2.2, 0.14, 2.0, woodMat, hx, 1.0, hz);
    box(THREE, stageGroup, 2.2, 0.07, 0.07, woodMat, hx, 1.55, hz + 0.92);
    box(THREE, stageGroup, 2.9, 0.16, 2.6, thatchMat, hx, 2.62, hz, 0.24, 0, 0);
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.56, 9), jarMat);
    jar.position.set(hx - 0.65, 0.28, hz + 0.75);
    stageGroup.add(jar);

    // Distant village stilt house on horizon + sugar palms + mango & banana trees
    addIsaanStiltHouse(THREE, stageGroup, -5.5, -13.5, 0.95, false, 0.25);
    addSugarPalm(THREE, stageGroup, -3.6, -5.6, 1.12, -0.06);
    addSugarPalm(THREE, stageGroup, -1.8, -8.5, 1.25, 0.05);
    addSugarPalm(THREE, stageGroup, 4.2, -6.5, 1.15, 0.08);
    addSugarPalm(THREE, stageGroup, 0.6, -12.8, 1.3, -0.04);
    addMangoTree(THREE, stageGroup, 5.4, -10.5, 1.15);
    addBananaCluster(THREE, stageGroup, -3.2, -2.8, false);
    return true;
  }

  if (name === "isaan_road") {
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    const redDirt = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.95 });
    const paddyGreen = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.92 });
    const paddyGold = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.88 });
    const dashYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const texHwy = makeSignTexture(THREE, ["ขอนแก่น 12 กม."], "#15803d", "#ffffff", "#ffffff");
    const signMat = texHwy
      ? new THREE.MeshStandardMaterial({ map: texHwy, roughness: 0.45 })
      : new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 });

    // Wide paddies + red-dirt shoulders + long rural two-lane highway + horizon hills
    box(THREE, stageGroup, 48, 0.4, 52, paddyGreen, 0, -0.24, -12);
    box(THREE, stageGroup, 14, 0.06, 22, paddyGold, -11, 0.02, -14);
    box(THREE, stageGroup, 8.2, 0.42, 46, redDirt, 0, -0.21, -12);
    box(THREE, stageGroup, 4.8, 0.44, 46, asphalt, 0, -0.19, -12);
    addDistantHills(THREE, stageGroup, -28, 0x3b6e5c, 7);
    for (let z = 4; z >= -26; z -= 2.2) {
      box(THREE, stageGroup, 0.14, 0.03, 1.0, dashYellow, 0, 0.04, z);
    }

    // Roadside Thai bus-stop sala (ศาลาพักผู้โดยสาร) on left + kilometer stone (หลักกิโล) on right
    addRoadsideSala(THREE, stageGroup, -4.4, -4.6, Math.PI / 2);
    box(THREE, stageGroup, 0.28, 0.62, 0.2, whiteMat, 2.95, 0.31, -2.0);
    box(THREE, stageGroup, 0.29, 0.18, 0.21, wireMat, 2.95, 0.56, -2.0);

    // Highway green direction sign on left
    box(THREE, stageGroup, 0.09, 2.3, 0.09, poleMat, -3.0, 1.15, -2.6);
    box(THREE, stageGroup, 1.7, 0.72, 0.09, signMat, -3.0, 2.25, -2.6);

    // Concrete utility poles + overhead power wires stretching into distance
    for (let z = -1.2; z >= -24; z -= 4.8) {
      box(THREE, stageGroup, 0.16, 4.6, 0.16, poleMat, 3.3, 2.3, z);
      box(THREE, stageGroup, 1.25, 0.1, 0.1, poleMat, 3.3, 4.25, z);
    }
    box(THREE, stageGroup, 0.03, 0.03, 24, wireMat, 2.8, 4.3, -13);
    box(THREE, stageGroup, 0.03, 0.03, 24, wireMat, 3.8, 4.3, -13);

    // Village houses, trees, banana clusters & roadside grass stretching deep along the road
    addIsaanStiltHouse(THREE, stageGroup, 7.2, -9.5, 0.95, false, -Math.PI / 2);
    addIsaanStiltHouse(THREE, stageGroup, -7.6, -13.0, 1.0, false, Math.PI / 2);
    addMangoTree(THREE, stageGroup, -5.8, -8.2, 1.15);
    addMangoTree(THREE, stageGroup, 6.2, -15.5, 1.2);
    addSugarPalm(THREE, stageGroup, -4.5, -5.6, 1.15, -0.05);
    addSugarPalm(THREE, stageGroup, 4.9, -7.4, 1.22, 0.06);
    addSugarPalm(THREE, stageGroup, -4.2, -14.5, 1.2, 0.04);
    addSugarPalm(THREE, stageGroup, 5.2, -18.5, 1.25, -0.05);
    addBananaCluster(THREE, stageGroup, -3.9, -2.0, false);
    for (const [gx, gz] of [[-3.3, -0.6], [3.3, -0.4], [-3.5, -3.4], [3.5, -3.8], [-3.6, -7.2]]) {
      addGrassTuft(THREE, stageGroup, gx, gz, 1.15, 0x4d7c0f);
    }
    return true;
  }

  if (name === "isaan_welcome_sign") {
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    const redDirt = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.95 });
    const paddyGreen = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.92 });
    const paddyGold = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.88 });
    const dashYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });
    const pillarRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 });
    const goldTrim = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.58 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const tex = makeSignTexture(THREE, ["ยินดีต้อนรับ", "สู่ถิ่นอีสาน"], "#7f1d1d", "#facc15", "#ffffff");
    const signMat = tex
      ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38 })
      : new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.45 });

    // Wide rural paddies + road extending deep THROUGH the welcome gate into a lively Isaan village
    box(THREE, stageGroup, 48, 0.4, 52, paddyGreen, 0, -0.24, -12);
    box(THREE, stageGroup, 14, 0.06, 22, paddyGold, 11, 0.02, -14);
    box(THREE, stageGroup, 7.6, 0.42, 46, redDirt, 0, -0.21, -12);
    box(THREE, stageGroup, 4.6, 0.44, 46, asphalt, 0, -0.19, -12);
    addDistantHills(THREE, stageGroup, -28, 0x3b6e5c, 7);
    for (let z = 4; z >= -26; z -= 2.2) {
      box(THREE, stageGroup, 0.14, 0.03, 1.0, dashYellow, 0, 0.04, z);
    }

    // Ornate Isaan arched welcome gate (ซุ้มประตูยินดีต้อนรับ)
    const gz = -2.8;
    box(THREE, stageGroup, 0.54, 3.6, 0.54, pillarRed, -2.5, 1.8, gz);
    box(THREE, stageGroup, 0.54, 3.6, 0.54, pillarRed, 2.5, 1.8, gz);
    box(THREE, stageGroup, 0.74, 0.3, 0.74, goldTrim, -2.5, 0.16, gz);
    box(THREE, stageGroup, 0.74, 0.3, 0.74, goldTrim, 2.5, 0.16, gz);
    box(THREE, stageGroup, 0.68, 0.18, 0.68, goldTrim, -2.5, 3.55, gz);
    box(THREE, stageGroup, 0.68, 0.18, 0.68, goldTrim, 2.5, 3.55, gz);
    box(THREE, stageGroup, 5.5, 1.22, 0.3, signMat, 0, 3.45, gz);
    box(THREE, stageGroup, 5.75, 0.14, 0.38, goldTrim, 0, 2.82, gz);
    box(THREE, stageGroup, 5.75, 0.14, 0.38, goldTrim, 0, 4.08, gz);
    const gable = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.05, 4), goldTrim);
    gable.position.set(0, 4.66, gz);
    gable.rotation.y = Math.PI / 4;
    stageGroup.add(gable);

    // Populated Isaan village & countryside stretching BEHIND the welcome gate!
    addRoadsideSala(THREE, stageGroup, -4.3, -8.2, Math.PI / 2);
    addIsaanStiltHouse(THREE, stageGroup, 6.4, -9.0, 0.95, false, -Math.PI / 2);
    addIsaanStiltHouse(THREE, stageGroup, -6.8, -14.2, 1.0, false, Math.PI / 2);
    addIsaanStiltHouse(THREE, stageGroup, 6.8, -17.5, 1.05, false, -Math.PI / 2);
    addStreetCar(THREE, stageGroup, -1.1, -11.5, 0xf59e0b, -1);
    for (let z = -5.5; z >= -24; z -= 5.2) {
      box(THREE, stageGroup, 0.15, 4.4, 0.15, poleMat, 3.25, 2.2, z);
      box(THREE, stageGroup, 1.1, 0.09, 0.09, poleMat, 3.25, 4.08, z);
    }
    box(THREE, stageGroup, 0.03, 0.03, 20, wireMat, 3.25, 4.14, -15);
    addMangoTree(THREE, stageGroup, -5.2, -5.2, 1.1);
    addMangoTree(THREE, stageGroup, 5.4, -13.2, 1.2);
    addSugarPalm(THREE, stageGroup, -4.1, -4.4, 1.12, -0.07);
    addSugarPalm(THREE, stageGroup, 4.2, -5.0, 1.18, 0.06);
    addSugarPalm(THREE, stageGroup, -4.8, -11.5, 1.25, 0.04);
    addSugarPalm(THREE, stageGroup, 4.6, -16.0, 1.22, -0.05);
    addBananaCluster(THREE, stageGroup, -3.5, -1.8, false);
    addBananaCluster(THREE, stageGroup, 3.6, -2.0, false);
    return true;
  }

  if (name === "city_skyline") {
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 });
    const sidewalk = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 });
    const medianMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 });
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
    const laneWhite = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });

    // Wide 6-lane metropolitan avenue + median island + zebra crosswalks + huge dense city
    box(THREE, stageGroup, 56, 0.4, 60, sidewalk, 0, -0.24, -14);
    box(THREE, stageGroup, 8.6, 0.44, 54, roadMat, 0, -0.2, -14);
    box(THREE, stageGroup, 0.65, 0.14, 46, medianMat, 0, 0.06, -14);
    for (let z = 2; z >= -26; z -= 3.8) {
      box(THREE, stageGroup, 0.48, 0.36, 1.4, bushMat, 0, 0.24, z);
    }
    for (let z = 6; z >= -30; z -= 2.2) {
      box(THREE, stageGroup, 0.12, 0.03, 1.0, laneWhite, -2.15, 0.03, z);
      box(THREE, stageGroup, 0.12, 0.03, 1.0, laneWhite, 2.15, 0.03, z);
    }
    // Crosswalk stripes in foreground
    for (let cx = -3.4; cx <= 3.4; cx += 0.85) {
      if (Math.abs(cx) > 0.45) box(THREE, stageGroup, 0.45, 0.03, 1.5, laneWhite, cx, 0.035, 1.8);
    }

    addDenseCityBlock(THREE, stageGroup, -2.0);
    return true;
  }

  if (name === "city_welcome_sign") {
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 });
    const sidewalk = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 });
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 });
    const laneWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.78 });
    const ledFrame = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.35 });
    const tex = makeSignTexture(THREE, ["METRO CITY", "ยินดีต้อนรับสู่มหานคร"], "#0f172a", "#38bdf8", "#ffffff");
    const signMat = tex
      ? new THREE.MeshStandardMaterial({ map: tex, emissive: 0x0c4a6e, emissiveIntensity: 0.5, roughness: 0.25 })
      : new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });

    // Wide modern expressway entering a full dense metropolis!
    box(THREE, stageGroup, 56, 0.4, 60, sidewalk, 0, -0.24, -14);
    box(THREE, stageGroup, 8.2, 0.44, 52, roadMat, 0, -0.2, -14);
    // Concrete expressway guardrails on both sides
    box(THREE, stageGroup, 0.32, 0.65, 48, barrierMat, -4.15, 0.32, -14);
    box(THREE, stageGroup, 0.32, 0.65, 48, barrierMat, 4.15, 0.32, -14);
    for (let z = 5; z >= -28; z -= 2.2) {
      box(THREE, stageGroup, 0.12, 0.03, 1.0, laneWhite, -1.9, 0.03, z);
      box(THREE, stageGroup, 0.12, 0.03, 1.0, laneWhite, 1.9, 0.03, z);
    }

    // Modern overhead expressway steel gantry welcome sign
    const gz = -2.8;
    box(THREE, stageGroup, 0.42, 4.35, 0.42, steelMat, -3.8, 2.18, gz);
    box(THREE, stageGroup, 0.42, 4.35, 0.42, steelMat, 3.8, 2.18, gz);
    box(THREE, stageGroup, 8.0, 0.24, 0.32, steelMat, 0, 4.28, gz);
    box(THREE, stageGroup, 5.8, 1.42, 0.28, signMat, 0, 3.55, gz);
    box(THREE, stageGroup, 6.0, 0.1, 0.32, ledFrame, 0, 4.32, gz);
    box(THREE, stageGroup, 6.0, 0.1, 0.32, ledFrame, 0, 2.78, gz);

    // FULL dense metropolitan skyline, overpass, streetlamps & cars stretching BEHIND the welcome sign!
    addDenseCityBlock(THREE, stageGroup, -5.5);
    return true;
  }

  if (name === "mor_lam_stage") {
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x2b241d, roughness: 0.94 });
    const stageDeck = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.72 });
    const spkBox = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 });
    const spkCone = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.3 });
    const texBanner = makeSignTexture(THREE, ["เวทีหมอลำซิ่ง", "อีสานม่วนซื่น"], "#831843", "#facc15", "#ffffff");
    const bannerMat = texBanner
      ? new THREE.MeshStandardMaterial({ map: texBanner, emissive: 0x701a75, emissiveIntensity: 0.65, roughness: 0.3 })
      : new THREE.MeshStandardMaterial({ color: 0x831843, emissive: 0x701a75, emissiveIntensity: 0.6 });

    // Wide festival plaza (ลานหน้าฮ้าน) + surrounding trees & village silhouette
    box(THREE, stageGroup, 42, 0.4, 42, plazaMat, 0, -0.2, -6);
    addDistantHills(THREE, stageGroup, -22, 0x1e293b, 6);

    // Raised Mor Lam Concert Stage + Steel Truss Rig + Glowing Vinyl Banner
    const sz = -4.6;
    box(THREE, stageGroup, 7.6, 1.1, 3.6, stageDeck, 0, 0.55, sz);
    box(THREE, stageGroup, 7.8, 0.14, 0.2, new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xec4899, emissiveIntensity: 1.2 }), 0, 1.12, sz + 1.82);
    // 4 steel truss towers + roof truss frame
    for (const tx of [-3.6, 3.6]) {
      for (const tz of [sz - 1.6, sz + 1.6]) {
        box(THREE, stageGroup, 0.24, 4.6, 0.24, trussMat, tx, 2.8, tz);
      }
    }
    box(THREE, stageGroup, 7.6, 0.28, 3.8, trussMat, 0, 5.1, sz);
    box(THREE, stageGroup, 6.2, 1.45, 0.2, bannerMat, 0, 4.3, sz + 1.65);
    // Backstage LED backdrop wall
    box(THREE, stageGroup, 6.6, 3.2, 0.2, new THREE.MeshStandardMaterial({ color: 0x1e1b4b, emissive: 0x4338ca, emissiveIntensity: 0.45 }), 0, 2.7, sz - 1.5);

    // 6 colorful stage spotlights along front truss
    const spotColors = [0xec4899, 0x38bdf8, 0xfacc15, 0x22c55e, 0xa855f7, 0xf97316];
    spotColors.forEach((hex, i) => {
      const lx = -2.5 + i * 1.0;
      box(THREE, stageGroup, 0.24, 0.22, 0.24, new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.8 }), lx, 4.92, sz + 1.72);
    });
    const stageGlowL = new THREE.PointLight(0xec4899, 2.4, 12);
    stageGlowL.position.set(-2.5, 3.8, sz + 2.4);
    const stageGlowR = new THREE.PointLight(0x38bdf8, 2.4, 12);
    stageGlowR.position.set(2.5, 3.8, sz + 2.4);
    stageGroup.add(stageGlowL, stageGlowR);

    // Towering PA Speaker Stacks (ตู้เครื่องเสียงหน้าฮ้าน) on left & right of stage
    for (const side of [-4.6, 4.6]) {
      for (let tier = 0; tier < 3; tier++) {
        box(THREE, stageGroup, 1.25, 1.1, 1.05, spkBox, side, 0.55 + tier * 1.15, sz + 1.2);
        const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.08, 12), spkCone);
        cone.rotation.x = Math.PI / 2;
        cone.position.set(side, 0.55 + tier * 1.15, sz + 1.74);
        stageGroup.add(cone);
      }
    }

    // Colorful Thai festival bunting flags (ธงราวงานบุญ) strung across the plaza
    const flagCols = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xec4899, 0xf97316];
    for (let i = 0; i < 12; i++) {
      const fx = -5.0 + i * 0.9;
      const fy = 4.2 - Math.sin((i / 11) * Math.PI) * 0.55;
      box(THREE, stageGroup, 0.34, 0.42, 0.04, new THREE.MeshStandardMaterial({ color: flagCols[i % flagCols.length], roughness: 0.6 }), fx, fy, -1.2, 0, 0, 0.12);
    }
    addSugarPalm(THREE, stageGroup, -6.4, -7.5, 1.15, -0.06);
    addSugarPalm(THREE, stageGroup, 6.4, -7.5, 1.15, 0.06);
    return true;
  }

  if (name === "rmuti_campus") {
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.86 });
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x2f855a, roughness: 0.9 });
    const walkMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78 });
    const bldgWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
    const rmutiOrange = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45 });
    const winBlue = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.45 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.7 });
    const texGate = makeSignTexture(THREE, ["มทร.อีสาน", "RMUTI • ราชมงคลอีสาน"], "#ea580c", "#ffffff", "#ffffff");
    const signMat = texGate
      ? new THREE.MeshStandardMaterial({ map: texGate, roughness: 0.35 })
      : rmutiOrange;

    // Wide university quadrangle: green lawn + campus road + sidewalks
    box(THREE, stageGroup, 50, 0.4, 50, lawnMat, 0, -0.24, -10);
    box(THREE, stageGroup, 6.4, 0.44, 42, roadMat, 0, -0.2, -10);
    box(THREE, stageGroup, 9.2, 0.42, 42, walkMat, 0, -0.22, -10);
    addDistantHills(THREE, stageGroup, -28, 0x3b6e5c, 6);

    // Iconic RMUTI Orange-White Campus Monument Sign (ป้าย มทร.อีสาน)
    box(THREE, stageGroup, 0.45, 2.8, 0.45, rmutiOrange, -2.8, 1.4, -2.5);
    box(THREE, stageGroup, 0.45, 2.8, 0.45, rmutiOrange, 2.8, 1.4, -2.5);
    box(THREE, stageGroup, 5.8, 1.25, 0.28, signMat, 0, 2.6, -2.5);
    box(THREE, stageGroup, 6.0, 0.12, 0.34, bldgWhite, 0, 3.26, -2.5);

    // 4-Story Thai University Academic Building behind the quadrangle
    const bz = -10.5;
    box(THREE, stageGroup, 15.5, 8.2, 4.6, bldgWhite, 0, 4.1, bz);
    box(THREE, stageGroup, 16.2, 0.55, 5.2, rmutiOrange, 0, 8.35, bz);
    box(THREE, stageGroup, 4.2, 1.4, 0.3, rmutiOrange, 0, 7.6, bz + 2.32);
    // Long open-air campus balconies + classroom windows across 4 floors
    for (let fl = 0; fl < 4; fl++) {
      const fy = 1.4 + fl * 1.85;
      box(THREE, stageGroup, 15.6, 0.18, 0.55, bldgWhite, 0, fy - 0.65, bz + 2.45);
      for (let wx = -6.0; wx <= 6.0; wx += 1.5) {
        box(THREE, stageGroup, 0.95, 0.9, 0.08, winBlue, wx, fy, bz + 2.32);
      }
    }
    // Central portico entrance columns
    for (const cx of [-2.2, -0.8, 0.8, 2.2]) {
      box(THREE, stageGroup, 0.35, 3.2, 0.35, bldgWhite, cx, 1.6, bz + 2.7);
    }

    // Thai National Flagpole (เสาธงชาติไทย) in front of the academic building
    box(THREE, stageGroup, 0.14, 6.8, 0.14, poleMat, 3.6, 3.4, -5.8);
    box(THREE, stageGroup, 1.5, 0.15, 0.04, new THREE.MeshStandardMaterial({ color: 0xdc2626 }), 4.35, 6.5, -5.8);
    box(THREE, stageGroup, 1.5, 0.15, 0.04, bldgWhite, 4.35, 6.35, -5.8);
    box(THREE, stageGroup, 1.5, 0.28, 0.04, new THREE.MeshStandardMaterial({ color: 0x1e3a8a }), 4.35, 6.14, -5.8);
    box(THREE, stageGroup, 1.5, 0.15, 0.04, bldgWhite, 4.35, 5.93, -5.8);
    box(THREE, stageGroup, 1.5, 0.15, 0.04, new THREE.MeshStandardMaterial({ color: 0xdc2626 }), 4.35, 5.78, -5.8);

    // Campus shade trees & student benches
    addMangoTree(THREE, stageGroup, -5.6, -4.8, 1.2);
    addMangoTree(THREE, stageGroup, 5.8, -5.2, 1.25);
    addMangoTree(THREE, stageGroup, -6.5, -9.0, 1.3);
    addMangoTree(THREE, stageGroup, 6.8, -9.2, 1.3);
    addStreetLamp(THREE, stageGroup, -3.8, -1.2, 1);
    addStreetLamp(THREE, stageGroup, 3.8, -1.2, -1);
    return true;
  }

  return false;
}
