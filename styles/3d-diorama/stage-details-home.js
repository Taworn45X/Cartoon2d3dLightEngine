/**
 * Home & Corridor 3D Set-Dressing & CanvasTexture Signage Library for `3d-diorama`.
 * Decorates `bedroom`, `bathroom`, `attic`, `basement`, and `corridor` without overlapping
 * base shell geometry or obstructing the central actor zone (`x` in [-1.2, 1.2], `z` in [-1.0, 1.5]).
 * Safely degrades in headless Node tests where `document` is undefined (`makeSignTexture` returns null).
 */

function addMesh(THREE, parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, castShadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  if (castShadow) m.castShadow = true;
  parent.add(m);
  return m;
}

function addBox(THREE, parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, castShadow = true) {
  return addMesh(THREE, parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz, castShadow);
}

function addTexPlane(THREE, parent, makeSignTexture, key, texW, texH, planeW, planeH, drawFn, opts) {
  if (typeof makeSignTexture !== "function") return null;
  const tex = makeSignTexture(THREE, key, texW, texH, drawFn);
  if (!tex) return null;
  const {
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    roughness = 0.65,
    metalness = 0.05,
  } = opts || {};
  return addMesh(
    THREE,
    parent,
    new THREE.PlaneGeometry(planeW, planeH),
    new THREE.MeshStandardMaterial({ map: tex, roughness, metalness }),
    x,
    y,
    z,
    rx,
    ry,
    rz,
    false
  );
}

function addFramedWallArt(THREE, parent, makeSignTexture, { key, x, y, z, w, h, frameHex = 0x7c4d2b, drawFn }) {
  const frameMat = new THREE.MeshStandardMaterial({ color: frameHex, roughness: 0.6 });
  const matteMat = new THREE.MeshStandardMaterial({ color: 0xf8f4ec, roughness: 0.82 });
  addBox(THREE, parent, w, h, 0.045, frameMat, x, y, z);
  addBox(THREE, parent, w - 0.09, h - 0.09, 0.052, matteMat, x, y, z + 0.005, 0, 0, 0, false);
  addTexPlane(THREE, parent, makeSignTexture, key, 256, Math.round((256 * h) / w), w - 0.14, h - 0.14, drawFn, {
    x,
    y,
    z: z + 0.034,
    roughness: 0.72,
  });
}

function addWarmLampLight(THREE, parent, color, intensity, distance, x, y, z) {
  if (!THREE?.PointLight) return;
  const light = new THREE.PointLight(color, intensity, distance);
  light.position.set(x, y, z);
  parent.add(light);
}

function decorateBedroom(THREE, stageGroup, helpers) {
  const { makeSignTexture, addPottedPlant, addWindowWithCurtains, addBookshelf } = helpers;

  const oakMat = new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.64 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.68 });
  const whiteTrimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const linenMat = new THREE.MeshStandardMaterial({ color: 0xfaf5ef, roughness: 0.85 });
  const duvetMat = new THREE.MeshStandardMaterial({ color: 0xefe4d2, roughness: 0.88 });
  const blanketMat = new THREE.MeshStandardMaterial({ color: 0x5b6e8c, roughness: 0.86 });
  const accentPillowMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.8 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.78, roughness: 0.28 });
  const shadeGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.35,
    roughness: 0.35,
  });

  addWarmLampLight(THREE, stageGroup, 0xaacfff, 1.8, 4.6, 0.12, 2.3, -3.2);

  // Baseboard along back wall
  addBox(THREE, stageGroup, 11.6, 0.18, 0.08, darkWoodMat, 0, 0.09, -3.66, 0, 0, 0, false);

  // Add crisp mullions + sill to existing center back window (clearing curtains at x = ±0.83)
  addBox(THREE, stageGroup, 1.62, 0.07, 0.14, whiteTrimMat, 0, 1.56, -3.59);
  addBox(THREE, stageGroup, 0.05, 1.48, 0.04, whiteTrimMat, 0, 2.35, -3.61, 0, 0, 0, false);
  addBox(THREE, stageGroup, 1.62, 0.05, 0.04, whiteTrimMat, 0, 2.35, -3.61, 0, 0, 0, false);

  // Side-wall window with curtains via shared helper
  if (typeof addWindowWithCurtains === "function") {
    const sideWinGroup = new THREE.Group();
    addWindowWithCurtains(THREE, sideWinGroup, 0, 0, 0, 1.55, 1.35, 0xfef3c7);
    sideWinGroup.rotation.y = -Math.PI / 2;
    sideWinGroup.position.set(5.84, 2.25, -1.65);
    stageGroup.add(sideWinGroup);
  }

  // Patterned area rug overlaid flat on existing rug (y = 0.03)
  const fringeMat = new THREE.MeshStandardMaterial({ color: 0xe7dccb, roughness: 0.9 });
  addBox(THREE, stageGroup, 3.04, 0.008, 2.1, fringeMat, 0, 0.034, 0.25, 0, 0, 0, false);
  addTexPlane(THREE, stageGroup, makeSignTexture, "bedroom-patterned-rug", 512, 384, 2.94, 2.04, (ctx, w, h) => {
    ctx.fillStyle = "#9a4a35";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#f5e9d6";
    ctx.lineWidth = 14;
    ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.strokeStyle = "#1e3a5f";
    ctx.lineWidth = 8;
    ctx.strokeRect(42, 42, w - 84, h - 84);
    ctx.fillStyle = "#d9c2a3";
    ctx.fillRect(54, 54, w - 108, h - 108);
    // Woven diamond medallion & border ticks
    ctx.fillStyle = "#8c3b2b";
    ctx.beginPath();
    ctx.moveTo(w / 2, 82);
    ctx.lineTo(w - 96, h / 2);
    ctx.lineTo(w / 2, h - 82);
    ctx.lineTo(96, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#1e3a5f";
    ctx.beginPath();
    ctx.moveTo(w / 2, 124);
    ctx.lineTo(w - 156, h / 2);
    ctx.lineTo(w / 2, h - 124);
    ctx.lineTo(156, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f5e9d6";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 28, 0, Math.PI * 2);
    ctx.fill();
  }, { x: 0, y: 0.039, z: 0.25, rx: -Math.PI / 2, roughness: 0.92 });

  // Cozy bed behind actor zone (x in [-0.39, 1.29], z in [-3.54, -1.70], headboard below window)
  const bx = 0.45;
  addBox(THREE, stageGroup, 1.68, 1.10, 0.10, oakMat, bx, 0.55, -3.49);
  addBox(THREE, stageGroup, 1.72, 0.07, 0.13, darkWoodMat, bx, 1.12, -3.49);
  addBox(THREE, stageGroup, 1.66, 0.20, 1.84, oakMat, bx, 0.22, -2.60);
  addBox(THREE, stageGroup, 1.66, 0.44, 0.08, oakMat, bx, 0.26, -1.70);
  for (const lx of [bx - 0.74, bx + 0.74]) {
    for (const lz of [-3.44, -1.74]) {
      addBox(THREE, stageGroup, 0.09, 0.14, 0.09, darkWoodMat, lx, 0.07, lz);
    }
  }
  addBox(THREE, stageGroup, 1.54, 0.24, 1.72, linenMat, bx, 0.44, -2.60);
  addBox(THREE, stageGroup, 1.58, 0.12, 1.24, duvetMat, bx, 0.54, -2.35);
  // Folded throw blanket across foot of bed
  addBox(THREE, stageGroup, 1.61, 0.10, 0.44, blanketMat, bx, 0.60, -1.96);
  addBox(THREE, stageGroup, 1.62, 0.04, 0.12, new THREE.MeshStandardMaterial({ color: 0x3b4d6b, roughness: 0.88 }), bx, 0.64, -1.80);
  // Fluffy pillows
  addBox(THREE, stageGroup, 0.60, 0.16, 0.38, linenMat, bx - 0.36, 0.65, -3.22, -0.34, 0.06, 0);
  addBox(THREE, stageGroup, 0.60, 0.16, 0.38, linenMat, bx + 0.36, 0.65, -3.22, -0.34, -0.06, 0);
  addBox(THREE, stageGroup, 0.42, 0.14, 0.28, accentPillowMat, bx, 0.66, -3.02, -0.45, 0, 0.08);

  // Nightstand + warm glowing table lamp (x in [-1.09, -0.51], z in [-3.46, -2.94])
  const nx = -0.80;
  const nz = -3.20;
  addBox(THREE, stageGroup, 0.58, 0.58, 0.52, oakMat, nx, 0.29, nz);
  addBox(THREE, stageGroup, 0.62, 0.05, 0.56, darkWoodMat, nx, 0.58, nz);
  addBox(THREE, stageGroup, 0.48, 0.18, 0.04, darkWoodMat, nx, 0.44, nz + 0.26);
  addMesh(THREE, stageGroup, new THREE.SphereGeometry(0.025, 10, 8), brassMat, nx, 0.44, nz + 0.29, 0, 0, 0, false);
  // Stacked bedside books on nightstand corner
  addBox(THREE, stageGroup, 0.22, 0.04, 0.16, new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.7 }), nx + 0.12, 0.625, nz + 0.10, 0, 0.18, 0);
  addBox(THREE, stageGroup, 0.19, 0.035, 0.14, new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 }), nx + 0.12, 0.662, nz + 0.10, 0, -0.1, 0);
  // Table lamp
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.08, 0.11, 0.09, 14), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45 }), nx - 0.06, 0.65, nz - 0.05);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.02, 0.025, 0.22, 10), brassMat, nx - 0.06, 0.78, nz - 0.05);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.11, 0.20, 0.24, 16), shadeGlowMat, nx - 0.06, 0.96, nz - 0.05);
  addWarmLampLight(THREE, stageGroup, 0xffb347, 1.35, 4.5, nx - 0.06, 0.96, nz + 0.08);

  // Framed wall art (CanvasTexture) flanking window cleanly outside x in [-1.25, 1.25]
  addFramedWallArt(THREE, stageGroup, makeSignTexture, {
    key: "bedroom-art-botanical",
    x: -1.68,
    y: 2.38,
    z: -3.67,
    w: 0.64,
    h: 0.82,
    drawFn: (ctx, w, h) => {
      ctx.fillStyle = "#efe5d6";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#c97b55";
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.42, w * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3f624d";
      ctx.fillRect(w * 0.48, h * 0.36, 8, h * 0.46);
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(w * (i % 2 === 0 ? 0.38 : 0.62), h * (0.42 + i * 0.07), 22, 10, i % 2 === 0 ? -0.4 : 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  });
  addFramedWallArt(THREE, stageGroup, makeSignTexture, {
    key: "bedroom-art-sunset",
    x: -1.68,
    y: 1.56,
    z: -3.67,
    w: 0.58,
    h: 0.46,
    drawFn: (ctx, w, h) => {
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#ea580c";
      ctx.beginPath();
      ctx.arc(w * 0.65, h * 0.38, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7c2d12";
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(w * 0.38, h * 0.46);
      ctx.lineTo(w * 0.72, h * 0.78);
      ctx.lineTo(w, h * 0.52);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    },
  });
  addFramedWallArt(THREE, stageGroup, makeSignTexture, {
    key: "bedroom-art-abstract",
    x: 1.82,
    y: 2.48,
    z: -3.67,
    w: 0.68,
    h: 0.52,
    drawFn: (ctx, w, h) => {
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.arc(w * 0.38, h * 0.62, 54, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#d97706";
      ctx.beginPath();
      ctx.arc(w * 0.68, h * 0.36, 26, 0, Math.PI * 2);
      ctx.fill();
    },
  });

  // Wall shelf with clock & books on right back wall
  addBox(THREE, stageGroup, 1.04, 0.06, 0.26, oakMat, 1.82, 1.76, -3.56);
  // Shelf clock
  const clockX = 1.46;
  const clockY = 1.92;
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.12, 0.12, 0.06, 18), darkWoodMat, clockX, clockY, -3.54, Math.PI / 2, 0, 0);
  addTexPlane(THREE, stageGroup, makeSignTexture, "bedroom-shelf-clock", 128, 128, 0.20, 0.20, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = "#fffbeb";
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 22, cy - 16);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 26, cy - 26);
    ctx.stroke();
  }, { x: clockX, y: clockY, z: -3.505, roughness: 0.4 });
  // Books on shelf
  const shelfBookColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b];
  for (let i = 0; i < 4; i++) {
    const bh = 0.22 + (i % 2) * 0.05;
    addBox(
      THREE,
      stageGroup,
      0.065,
      bh,
      0.18,
      new THREE.MeshStandardMaterial({ color: shelfBookColors[i], roughness: 0.65 }),
      1.70 + i * 0.08,
      1.79 + bh / 2,
      -3.54,
      0,
      0,
      i === 3 ? -0.22 : 0
    );
  }
  // Mini succulent cup on shelf end
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.055, 0.042, 0.09, 10), whiteTrimMat, 2.18, 1.835, -3.54);
  addMesh(THREE, stageGroup, new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 }), 2.18, 1.90, -3.54);

  // Corner bookshelf + potted plant via shared helpers
  if (typeof addBookshelf === "function") {
    addBookshelf(THREE, stageGroup, -2.68, 0, -3.44);
  }
  if (typeof addPottedPlant === "function") {
    addPottedPlant(THREE, stageGroup, 1.98, 0, -3.12, 1.1);
  }
}

function decorateBathroom(THREE, stageGroup, helpers) {
  const { makeSignTexture, addPottedPlant } = helpers;

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.18 });
  const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const woodShelfMat = new THREE.MeshStandardMaterial({ color: 0x9c7a5b, roughness: 0.65 });
  const drainMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });
  const ledGlowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.5 });

  // Tiled backsplash & accent wall strip (CanvasTexture)
  const drawTileGrid = (ctx, w, h, bg, grout, cols, rows) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = grout;
    ctx.lineWidth = 4;
    for (let c = 0; c <= cols; c++) {
      const x = (c / cols) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      const y = (r / rows) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  };
  addTexPlane(THREE, stageGroup, makeSignTexture, "bathroom-wall-tiles", 512, 256, 6.4, 1.36, (ctx, w, h) => {
    drawTileGrid(ctx, w, h, "#f1f5f9", "#94a3b8", 16, 6);
  }, { x: 0, y: 0.68, z: -3.685, roughness: 0.38 });
  addTexPlane(THREE, stageGroup, makeSignTexture, "bathroom-accent-strip", 256, 384, 1.15, 1.72, (ctx, w, h) => {
    drawTileGrid(ctx, w, h, "#bae6fd", "#7dd3fc", 6, 10);
  }, { x: 1.52, y: 2.50, z: -3.685, roughness: 0.32 });

  // Overhead vanity LED light bar above mirror
  addBox(THREE, stageGroup, 1.24, 0.09, 0.12, chromeMat, 0, 2.86, -3.62);
  addBox(THREE, stageGroup, 1.16, 0.08, 0.11, ledGlowMat, 0, 2.84, -3.57, 0, 0, 0, false);

  addWarmLampLight(THREE, stageGroup, 0xc6eaff, 2.1, 4.2, 0, 2.7, -3.2);

  addWarmLampLight(THREE, stageGroup, 0xffd9bb, 1.15, 3.3, 2.2, 2.6, -2.9);

  // Vanity mirror CanvasTexture reflection overlay (existing mirror glass front is z = -3.595)
  addTexPlane(THREE, stageGroup, makeSignTexture, "bathroom-mirror-reflection", 256, 256, 1.24, 0.99, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#dbeafe");
    grad.addColorStop(0.55, "#eff6ff");
    grad.addColorStop(1, "#bfdbfe");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Reflected subtle towel shelf silhouette in top-right corner
    ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
    ctx.fillRect(w * 0.56, h * 0.24, w * 0.38, 10);
    ctx.fillStyle = "rgba(134, 239, 172, 0.45)";
    ctx.beginPath();
    ctx.arc(w * 0.65, h * 0.20, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(253, 230, 138, 0.45)";
    ctx.beginPath();
    ctx.arc(w * 0.78, h * 0.20, 12, 0, Math.PI * 2);
    ctx.fill();
    // Diagonal glass reflection streaks
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(26, h * 0.68);
    ctx.lineTo(w * 0.58, 18);
    ctx.moveTo(64, h * 0.85);
    ctx.lineTo(w * 0.78, 34);
    ctx.stroke();
  }, { x: 0, y: 2.05, z: -3.585, roughness: 0.12, metalness: 0.35 });

  // Vanity sink basin rim, chrome faucet & counter props (top of vanity at y = 0.90)
  addBox(THREE, stageGroup, 0.74, 0.045, 0.46, porcelainMat, 0, 0.922, -3.28);
  addBox(THREE, stageGroup, 0.56, 0.03, 0.32, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 }), 0, 0.935, -3.26, 0, 0, 0, false);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.035, 0.035, 0.01, 12), drainMat, 0, 0.952, -3.26, 0, 0, 0, false);
  // Chrome faucet
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.024, 0.032, 0.16, 10), chromeMat, 0, 0.98, -3.48);
  addBox(THREE, stageGroup, 0.035, 0.035, 0.15, chromeMat, 0, 1.07, -3.41);
  addBox(THREE, stageGroup, 0.03, 0.04, 0.03, chromeMat, 0, 1.045, -3.35);
  for (const hx of [-0.10, 0.10]) {
    addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.022, 0.022, 0.05, 8), chromeMat, hx, 0.96, -3.48);
  }
  // Soap dispenser on left counter
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.052, 0.056, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0xd9f99d, roughness: 0.35 }), -0.62, 0.97, -3.18);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.022, 0.025, 0.05, 10), chromeMat, -0.62, 1.06, -3.18);
  addBox(THREE, stageGroup, 0.022, 0.018, 0.06, chromeMat, -0.62, 1.09, -3.15);
  // Toothbrush cup & twin colorful toothbrushes on right counter
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.054, 0.046, 0.13, 12), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3 }), 0.58, 0.965, -3.20);
  addBox(THREE, stageGroup, 0.016, 0.18, 0.016, new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }), 0.56, 1.07, -3.20, 0.1, 0, 0.18);
  addBox(THREE, stageGroup, 0.016, 0.17, 0.016, new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 }), 0.60, 1.065, -3.19, -0.08, 0, -0.15);

  // Rolled towels wooden shelf + stacked pastel towel rolls + lower hanging towel bar (x = 1.52)
  addBox(THREE, stageGroup, 0.88, 0.06, 0.34, woodShelfMat, 1.52, 1.78, -3.52);
  const towelSpecs = [
    [1.28, 1.89, 0x86efac],
    [1.52, 1.89, 0xfef3c7],
    [1.76, 1.89, 0x93c5fd],
    [1.40, 2.04, 0xfef3c7],
    [1.64, 2.04, 0x86efac],
  ];
  for (const [tx, ty, hex] of towelSpecs) {
    addMesh(
      THREE,
      stageGroup,
      new THREE.CylinderGeometry(0.078, 0.078, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 }),
      tx,
      ty,
      -3.50,
      Math.PI / 2,
      0,
      0
    );
  }
  // Chrome towel bar + wall brackets + draped towel
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.016, 0.016, 0.72, 10), chromeMat, 1.52, 1.08, -3.57, 0, 0, Math.PI / 2);
  addBox(THREE, stageGroup, 0.035, 0.04, 0.13, chromeMat, 1.18, 1.08, -3.63);
  addBox(THREE, stageGroup, 0.035, 0.04, 0.13, chromeMat, 1.86, 1.08, -3.63);
  addBox(THREE, stageGroup, 0.42, 0.46, 0.05, new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.88 }), 1.52, 0.86, -3.55);

  // Toilet paper holder on left wall beside vanity
  addBox(THREE, stageGroup, 0.06, 0.06, 0.14, chromeMat, -1.44, 0.88, -3.61);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.014, 0.014, 0.20, 8), chromeMat, -1.35, 0.88, -3.56, 0, 0, Math.PI / 2);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.07, 0.07, 0.14, 14), porcelainMat, -1.34, 0.88, -3.56, 0, 0, Math.PI / 2);
  addBox(THREE, stageGroup, 0.13, 0.14, 0.012, porcelainMat, -1.34, 0.78, -3.495);

  // Bath mat flat on floor in front of vanity (behind z = -1.0 actor zone)
  addBox(THREE, stageGroup, 1.38, 0.024, 0.76, new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.9 }), 0, 0.012, -2.18, 0, 0, 0, false);
  addBox(THREE, stageGroup, 1.24, 0.028, 0.62, new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.92 }), 0, 0.015, -2.18, 0, 0, 0, false);
  addTexPlane(THREE, stageGroup, makeSignTexture, "bathroom-bath-mat", 256, 160, 1.22, 0.60, (ctx, w, h) => {
    ctx.fillStyle = "#dbeafe";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
    for (let y = 28; y < h - 24; y += 14) {
      ctx.fillRect(24, y, w - 48, 5);
    }
  }, { x: 0, y: 0.031, z: -2.18, rx: -Math.PI / 2, roughness: 0.95 });

  if (typeof addPottedPlant === "function") {
    addPottedPlant(THREE, stageGroup, -1.68, 0, -2.95, 0.88);
  }
}

function decorateAttic(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;

  const timberMat = new THREE.MeshStandardMaterial({ color: 0x4b2a14, roughness: 0.86 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x5c361b, roughness: 0.82 });
  const cardboardMat = new THREE.MeshStandardMaterial({ color: 0xc2955d, roughness: 0.85 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0x8a6133, roughness: 0.65 });
  const trunkWoodMat = new THREE.MeshStandardMaterial({ color: 0x562f16, roughness: 0.72 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x291a10, roughness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.82, roughness: 0.28 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.45 });
  const skyPaneMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde047,
    emissiveIntensity: 1.15,
    roughness: 0.25,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.55,
    roughness: 0.25,
  });

  // Interior timber rafters, eave purlins & vertical side posts framing the attic in 9:16
  for (const sx of [-1, 1]) {
    addBox(THREE, stageGroup, 0.16, 0.18, 5.2, timberMat, sx * 2.45, 3.08, -1.4);
  }
  for (const rzPos of [-3.3, -1.5, 0.3]) {
    for (const sx of [-1, 1]) {
      addBox(THREE, stageGroup, 0.16, 3.1, 0.16, timberMat, sx * 2.45, 1.55, rzPos);
      // Slanted roof rafters climbing from side post to high collar beam
      addBox(THREE, stageGroup, 2.35, 0.18, 0.18, beamMat, sx * 1.45, 3.58, rzPos, 0, 0, sx * -0.46);
      // Short knee brace
      addBox(THREE, stageGroup, 0.68, 0.12, 0.12, timberMat, sx * 2.22, 2.75, rzPos, 0, 0, sx * 0.78);
    }
  }

  addWarmLampLight(THREE, stageGroup, 0xc9dbff, 1.6, 4, 0, 2.5, -3.2);

  // Mullions on existing back round window (0, 2.55, -3.66)
  addBox(THREE, stageGroup, 0.05, 1.22, 0.04, timberMat, 0, 2.55, -3.63, 0, 0, 0, false);
  addBox(THREE, stageGroup, 1.22, 0.05, 0.04, timberMat, 0, 2.55, -3.63, 0, 0, 0, false);

  // Slanted skylight on upper-right roof pitch + warm translucent sunbeam shaft
  const skylightGroup = new THREE.Group();
  skylightGroup.position.set(1.38, 3.63, -2.42);
  skylightGroup.rotation.z = -0.47;
  addBox(THREE, skylightGroup, 1.05, 0.14, 1.25, timberMat, 0, 0, 0);
  addBox(THREE, skylightGroup, 0.86, 0.16, 1.06, skyPaneMat, 0, -0.02, 0, 0, 0, 0, false);
  addBox(THREE, skylightGroup, 0.88, 0.17, 0.05, timberMat, 0, -0.02, 0, 0, 0, 0, false);
  addBox(THREE, skylightGroup, 0.05, 0.17, 1.08, timberMat, 0, -0.02, 0, 0, 0, 0, false);
  stageGroup.add(skylightGroup);

  const sunbeamMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.42, 0.92, 3.55, 14, 1, true), sunbeamMat, 0.84, 1.98, -2.42, 0, 0, -0.32, false);
  addWarmLampLight(THREE, stageGroup, 0xffd275, 1.35, 5.5, 1.05, 2.75, -2.35);

  // Stacked taped cardboard boxes in left-back corner (behind z = -1.0)
  const addCardboardBox = (x, y, z, w, h, d, ry = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    addBox(THREE, g, w, h, d, cardboardMat, 0, h / 2, 0);
    // Top center packing tape + flap seam
    addBox(THREE, g, w + 0.01, 0.015, 0.09, tapeMat, 0, h + 0.004, 0, 0, 0, 0, false);
    addBox(THREE, g, 0.09, 0.12, 0.015, tapeMat, 0, h - 0.05, d / 2 + 0.005, 0, 0, 0, false);
    stageGroup.add(g);
    return g;
  };
  addCardboardBox(-1.62, 0, -2.82, 0.78, 0.62, 0.72, 0.08);
  addCardboardBox(-1.64, 0.62, -2.80, 0.54, 0.48, 0.52, -0.14);
  addCardboardBox(-1.02, 0, -3.15, 0.68, 0.54, 0.60, -0.12);
  addCardboardBox(-1.00, 0.54, -3.12, 0.46, 0.38, 0.44, 0.22);
  const frontBox = addCardboardBox(-1.78, 0, -1.96, 0.60, 0.46, 0.52, 0.34);
  addTexPlane(THREE, frontBox, makeSignTexture, "attic-box-label", 256, 128, 0.34, 0.17, (ctx, w, h) => {
    ctx.fillStyle = "#f5efe6";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#b91c1c";
    ctx.font = "bold 34px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FRAGILE", w / 2, 54);
    ctx.fillStyle = "#451a03";
    ctx.font = "22px sans-serif";
    ctx.fillText("ATTIC MEMORIES", w / 2, 96);
  }, { x: 0, y: 0.24, z: 0.266, roughness: 0.8 });

  // Vintage wooden trunk with arched lid & brass clasps (centered at (0.22, 0, -2.32))
  const trunk = new THREE.Group();
  trunk.position.set(0.22, 0, -2.32);
  trunk.rotation.y = -0.22;
  addBox(THREE, trunk, 1.12, 0.44, 0.62, trunkWoodMat, 0, 0.22, 0);
  addMesh(THREE, trunk, new THREE.CylinderGeometry(0.31, 0.31, 1.12, 14, 1, false, 0, Math.PI), trunkWoodMat, 0, 0.44, 0, 0, 0, Math.PI / 2);
  for (const sx of [-0.34, 0.34]) {
    addBox(THREE, trunk, 0.07, 0.46, 0.65, strapMat, sx, 0.23, 0);
    addMesh(THREE, trunk, new THREE.CylinderGeometry(0.322, 0.322, 0.07, 14, 1, false, 0, Math.PI), strapMat, sx, 0.44, 0, 0, 0, Math.PI / 2);
    addBox(THREE, trunk, 0.08, 0.09, 0.03, brassMat, sx, 0.42, 0.325);
  }
  // Front center brass lock plate & corner guards
  addBox(THREE, trunk, 0.14, 0.16, 0.03, brassMat, 0, 0.42, 0.32);
  for (const cx of [-0.54, 0.54]) {
    addBox(THREE, trunk, 0.08, 0.08, 0.64, brassMat, cx, 0.05, 0);
  }
  stageGroup.add(trunk);

  // Slatted wooden crate & hanging warm lantern on right side
  addBox(THREE, stageGroup, 0.56, 0.50, 0.56, beamMat, 1.54, 0.25, -2.35, 0, 0.18, 0);
  addBox(THREE, stageGroup, 0.58, 0.08, 0.58, timberMat, 1.54, 0.48, -2.35, 0, 0.18, 0);

  const lanternX = 1.48;
  const lanternY = 2.34;
  const lanternZ = -2.25;
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.012, 0.012, 1.05, 8), ironMat, lanternX, lanternY + 0.64, lanternZ);
  addMesh(THREE, stageGroup, new THREE.ConeGeometry(0.16, 0.12, 10), brassMat, lanternX, lanternY + 0.14, lanternZ);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.11, 0.13, 0.05, 12), brassMat, lanternX, lanternY - 0.14, lanternZ);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.075, 0.075, 0.22, 12), lanternGlowMat, lanternX, lanternY, lanternZ, 0, 0, 0, false);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.01, 0.01, 0.24, 6), ironMat, lanternX + Math.cos(ang) * 0.11, lanternY, lanternZ + Math.sin(ang) * 0.11);
  }
  addWarmLampLight(THREE, stageGroup, 0xffa94d, 1.55, 5.2, lanternX, lanternY, lanternZ);
}

function decorateBasement(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.36 });
  const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.48 });
  const copperPipeMat = new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: 0.68, roughness: 0.38 });
  const redValveMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.2 });
  const shelfPlankMat = new THREE.MeshStandardMaterial({ color: 0x7c5434, roughness: 0.78 });
  const bulbGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });

  // Mounting brackets on existing pipes + extra cross ceiling pipes + red shutoff valves
  for (const bx of [-2.2, -0.6, 1.0, 2.6]) {
    addBox(THREE, stageGroup, 0.09, 0.42, 0.22, darkIronMat, bx, 3.22, -3.55);
  }
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.075, 0.075, 9.0, 12), copperPipeMat, 0, 3.62, -2.62, 0, 0, Math.PI / 2);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.065, 0.065, 4.6, 12), steelMat, 1.15, 3.48, -1.35, Math.PI / 2, 0, 0);

  const addHandwheelValve = (vx, vy, vz) => {
    addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.025, 0.025, 0.14, 8), copperPipeMat, vx, vy, vz - 0.06, Math.PI / 2, 0, 0);
    addMesh(THREE, stageGroup, new THREE.TorusGeometry(0.11, 0.022, 8, 16), redValveMat, vx, vy, vz);
    addBox(THREE, stageGroup, 0.20, 0.024, 0.024, redValveMat, vx, vy, vz);
    addBox(THREE, stageGroup, 0.024, 0.20, 0.024, redValveMat, vx, vy, vz);
  };
  addHandwheelValve(-0.45, 3.10, -3.30);
  addHandwheelValve(1.35, 3.35, -3.30);

  addWarmLampLight(THREE, stageGroup, 0x90bcd5, 1.65, 4, -2.4, 2.6, -3);

  // Wall breaker box with conduits & CanvasTexture warning label (right of stairs x = -1.825)
  const boxX = -0.92;
  const boxY = 1.68;
  const boxZ = -3.61;
  addBox(THREE, stageGroup, 0.68, 0.94, 0.16, steelMat, boxX, boxY, boxZ);
  addBox(THREE, stageGroup, 0.58, 0.84, 0.03, darkIronMat, boxX, boxY, boxZ + 0.08);
  // Conduits rising to ceiling pipes and descending to floor
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.026, 0.026, 1.32, 8), steelMat, boxX - 0.16, 2.75, boxZ - 0.02);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.026, 0.026, 1.32, 8), steelMat, boxX + 0.14, 2.75, boxZ - 0.02);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.03, 0.03, 1.22, 8), steelMat, boxX, 0.61, boxZ - 0.02);
  addTexPlane(THREE, stageGroup, makeSignTexture, "basement-breaker-panel", 256, 320, 0.52, 0.76, (ctx, w, h) => {
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, 0, w, h);
    // Yellow/black high-voltage warning header
    ctx.fillStyle = "#facc15";
    ctx.fillRect(14, 14, w - 28, 62);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CAUTION 240V", w / 2, 54);
    // Breaker switches
    for (let r = 0; r < 6; r++) {
      const sy = 104 + r * 32;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(36, sy, 68, 20);
      ctx.fillRect(152, sy, 68, 20);
      ctx.fillStyle = r === 0 ? "#ef4444" : "#94a3b8";
      ctx.fillRect(42, sy + 4, 26, 12);
      ctx.fillRect(158, sy + 4, 26, 12);
    }
  }, { x: boxX, y: boxY, z: boxZ + 0.10, roughness: 0.45, metalness: 0.35 });

  // Metal utility shelf with paint cans & red toolbox (x in [0.44, 1.92], z in [-3.46, -2.90])
  const shX = 1.18;
  const shZ = -3.18;
  for (const ux of [shX - 0.70, shX + 0.70]) {
    for (const uz of [shZ - 0.24, shZ + 0.24]) {
      addBox(THREE, stageGroup, 0.055, 1.96, 0.055, darkIronMat, ux, 0.98, uz);
    }
  }
  for (const sy of [0.36, 1.04, 1.70]) {
    addBox(THREE, stageGroup, 1.46, 0.05, 0.54, shelfPlankMat, shX, sy, shZ);
  }
  // Paint cans on shelves
  const paintSpecs = [
    [shX - 0.44, 0.385, shZ + 0.06, 0xef4444],
    [shX - 0.16, 0.385, shZ - 0.04, 0x14b8a6],
    [shX + 0.12, 0.385, shZ + 0.05, 0xeab308],
    [shX - 0.42, 1.065, shZ + 0.04, 0x3b82f6],
    [shX - 0.14, 1.065, shZ - 0.05, 0xf97316],
  ];
  for (const [px, py, pz, bandHex] of paintSpecs) {
    addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.105, 0.105, 0.23, 12), steelMat, px, py + 0.115, pz);
    addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.108, 0.108, 0.09, 12), new THREE.MeshStandardMaterial({ color: bandHex, roughness: 0.5 }), px, py + 0.12, pz);
  }
  // Red steel toolbox on middle shelf right
  const tbX = shX + 0.34;
  const tbY = 1.065;
  addBox(THREE, stageGroup, 0.44, 0.21, 0.24, redValveMat, tbX, tbY + 0.105, shZ);
  addBox(THREE, stageGroup, 0.20, 0.03, 0.03, steelMat, tbX, tbY + 0.24, shZ);
  addBox(THREE, stageGroup, 0.04, 0.06, 0.02, steelMat, tbX - 0.11, tbY + 0.14, shZ + 0.125);
  addBox(THREE, stageGroup, 0.04, 0.06, 0.02, steelMat, tbX + 0.11, tbY + 0.14, shZ + 0.125);
  // Storage crate on top shelf
  const boxCrateMat = new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.85 });
  addBox(THREE, stageGroup, 0.48, 0.28, 0.36, boxCrateMat, shX + 0.28, 1.865, shZ);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.08, 0.09, 0.20, 10), copperPipeMat, shX - 0.38, 1.825, shZ);

  // Hanging caged bulb suspended directly from overhead cross pipe (y = 3.62, z = -2.62)
  const bulbX = 0.42;
  const bulbY = 2.52;
  const bulbZ = -2.62;
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.014, 0.014, 1.08, 8), darkIronMat, bulbX, bulbY + 0.62, bulbZ);
  addMesh(THREE, stageGroup, new THREE.ConeGeometry(0.11, 0.09, 10), darkIronMat, bulbX, bulbY + 0.10, bulbZ);
  addMesh(THREE, stageGroup, new THREE.SphereGeometry(0.08, 12, 10), bulbGlowMat, bulbX, bulbY - 0.03, bulbZ, 0, 0, 0, false);
  for (let i = 0; i < 3; i++) {
    addMesh(THREE, stageGroup, new THREE.TorusGeometry(0.115, 0.008, 6, 14), darkIronMat, bulbX, bulbY - 0.04, bulbZ, 0, (i * Math.PI) / 3, 0);
  }
  addWarmLampLight(THREE, stageGroup, 0xff9f43, 1.85, 5.6, bulbX, bulbY - 0.06, bulbZ);

  // Floor drain grate (flat low profile at y = 0.01, behind actor zone)
  const drainX = 0.22;
  const drainZ = -1.52;
  addBox(THREE, stageGroup, 0.56, 0.02, 0.56, darkIronMat, drainX, 0.01, drainZ, 0, 0, 0, false);
  addBox(THREE, stageGroup, 0.46, 0.022, 0.46, new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.95 }), drainX, 0.011, drainZ, 0, 0, 0, false);
  for (let i = -2; i <= 2; i++) {
    addBox(THREE, stageGroup, 0.46, 0.026, 0.035, steelMat, drainX, 0.013, drainZ + i * 0.09, 0, 0, 0, false);
  }
}

function decorateCorridor(THREE, stageGroup, helpers) {
  const { makeSignTexture, addPottedPlant } = helpers;

  const dadoMat = new THREE.MeshStandardMaterial({ color: 0x5c82a3, roughness: 0.72 });
  const trimRailMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
  const trofferFrameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.35 });
  const ceilingGlowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.45 });
  const corkFrameMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.65 });
  const corkMat = new THREE.MeshStandardMaterial({ color: 0xb87941, roughness: 0.88 });
  const cabinetRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.3 });
  const extRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.25 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.28 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
  const lockerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.48, metalness: 0.4 });

  // Segmented wall dado strips between structural ribs (ribs at z = 2, -1.2, -4.4, -7.6, -10.8)
  const baySpans = [
    [-20.2, -17.45],
    [-17.0, -14.25],
    [-13.8, -11.05],
    [-10.55, -7.85],
    [-7.35, -4.65],
    [-4.15, -1.45],
    [-0.95, 1.75],
  ];
  for (const [zStart, zEnd] of baySpans) {
    const len = zEnd - zStart;
    const zMid = (zStart + zEnd) / 2;
    for (const sx of [-1, 1]) {
      addBox(THREE, stageGroup, 0.04, 1.06, len, dadoMat, sx * 3.38, 0.53, zMid, 0, 0, 0, false);
      addBox(THREE, stageGroup, 0.06, 0.07, len, trimRailMat, sx * 3.37, 1.08, zMid, 0, 0, 0, false);
    }
  }

  // Overhead emissive ceiling light panels centered between beams (y = 6.22)
  for (const lz of [-2.8, -6.0, -9.2, -12.4, -15.2]) {
    addBox(THREE, stageGroup, 1.85, 0.06, 1.55, trofferFrameMat, 0, 6.22, lz, 0, 0, 0, false);
    addBox(THREE, stageGroup, 1.65, 0.07, 1.35, ceilingGlowMat, 0, 6.20, lz, 0, 0, 0, false);
  }
  addWarmLampLight(THREE, stageGroup, 0xe0f2fe, 1.15, 8.0, 0, 4.4, -5.8);

  // Bulletin board with pinned flyers (CanvasTexture) on left wall
  const addBulletinBoard = (bz, wLen, hVal, key) => {
    addBox(THREE, stageGroup, 0.06, hVal, wLen, corkFrameMat, -3.35, 1.94, bz);
    addBox(THREE, stageGroup, 0.07, hVal - 0.12, wLen - 0.12, corkMat, -3.34, 1.94, bz, 0, 0, 0, false);
    addTexPlane(THREE, stageGroup, makeSignTexture, key, 512, 320, wLen - 0.14, hVal - 0.14, (ctx, w, h) => {
      ctx.fillStyle = "#b87941";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(w * 0.34, 14, w * 0.32, 32);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 20px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("NOTICE BOARD", w / 2, 37);
      const flyers = [
        [36, 66, 120, 96, "#fef08a", "#ef4444"],
        [190, 60, 128, 108, "#e0f2fe", "#2563eb"],
        [348, 70, 122, 92, "#dcfce7", "#16a34a"],
        [52, 184, 124, 98, "#fce7f3", "#db2777"],
        [204, 186, 120, 96, "#f8fafc", "#ea580c"],
        [352, 180, 118, 104, "#ede9fe", "#7c3aed"],
      ];
      for (const [fx, fy, fw, fh, bg, pin] of flyers) {
        ctx.fillStyle = bg;
        ctx.fillRect(fx, fy, fw, fh);
        ctx.fillStyle = pin;
        ctx.beginPath();
        ctx.arc(fx + fw / 2, fy + 10, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(30, 41, 59, 0.45)";
        ctx.fillRect(fx + 14, fy + 28, fw - 28, 8);
        ctx.fillRect(fx + 14, fy + 44, fw - 38, 6);
        ctx.fillRect(fx + 14, fy + 58, fw - 32, 6);
      }
    }, { x: -3.295, y: 1.94, z: bz, ry: Math.PI / 2, roughness: 0.85 });
  };
  addBulletinBoard(-6.0, 1.84, 1.14, "corridor-bulletin-main");
  addBulletinBoard(-2.8, 1.24, 0.90, "corridor-bulletin-near");

  // Fire extinguisher in right wall cabinet box (z = -6.0)
  const fx = 3.29;
  const fz = -6.0;
  addBox(THREE, stageGroup, 0.16, 0.72, 0.40, cabinetRedMat, fx, 1.42, fz);
  addBox(THREE, stageGroup, 0.14, 0.62, 0.30, darkMat, fx - 0.02, 1.42, fz, 0, 0, 0, false);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.08, 0.08, 0.42, 12), extRedMat, fx - 0.04, 1.38, fz);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.082, 0.082, 0.09, 12), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }), fx - 0.04, 1.38, fz);
  addMesh(THREE, stageGroup, new THREE.CylinderGeometry(0.028, 0.032, 0.07, 8), metalMat, fx - 0.04, 1.62, fz);
  addBox(THREE, stageGroup, 0.03, 0.16, 0.04, darkMat, fx - 0.04, 1.54, fz + 0.08, 0.25, 0, 0);
  // Red FIRE sign plaque above extinguisher box
  addBox(THREE, stageGroup, 0.04, 0.22, 0.26, cabinetRedMat, 3.36, 1.94, fz);
  addTexPlane(THREE, stageGroup, makeSignTexture, "corridor-fire-sign", 128, 128, 0.22, 0.18, (ctx, w, h) => {
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FIRE", w / 2, h * 0.62);
  }, { x: 3.335, y: 1.94, z: fz, ry: -Math.PI / 2, roughness: 0.45 });

  // Room number plaques (CanvasTexture) mounted on wall bays (no floating doors)
  const addRoomPlaque = (px, py, pz, sideDir, roomNum) => {
    addBox(THREE, stageGroup, 0.04, 0.24, 0.42, trimRailMat, px, py, pz);
    addTexPlane(THREE, stageGroup, makeSignTexture, `corridor-room-${roomNum}`, 256, 128, 0.38, 0.20, (ctx, w, h) => {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 46px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(roomNum, w / 2, 80);
    }, { x: px + sideDir * 0.025, y: py, z: pz, ry: sideDir > 0 ? Math.PI / 2 : -Math.PI / 2, roughness: 0.45 });
  };
  addRoomPlaque(3.36, 2.08, -2.8, -1, "101");
  addRoomPlaque(-3.36, 2.08, -3.7, 1, "102");
  addRoomPlaque(3.36, 2.08, -8.3, -1, "103");
  addRoomPlaque(-3.36, 2.08, -9.2, 1, "104");

  // Slim blue-grey locker bank in deep right bay (z in [-10.52, -8.68])
  addBox(THREE, stageGroup, 0.38, 1.90, 1.84, lockerMat, 3.18, 0.95, -9.6);
  for (let i = 0; i < 4; i++) {
    const lz = -10.29 + i * 0.46;
    addBox(THREE, stageGroup, 0.02, 1.78, 0.025, darkMat, 2.985, 0.95, lz - 0.22);
    addBox(THREE, stageGroup, 0.02, 0.05, 0.22, darkMat, 2.985, 1.66, lz);
    addBox(THREE, stageGroup, 0.02, 0.12, 0.03, metalMat, 2.985, 0.98, lz + 0.14);
  }

  // Fire doors close the long sightline. A lit transom separates the two leaves.
  addBox(THREE, stageGroup, 7.2, 6.4, 0.3, dadoMat, 0, 3.2, -21.8);
  addBox(THREE, stageGroup, 3.15, 3.05, 0.12, trimRailMat, 0, 1.52, -21.6);
  for (const side of [-1, 1]) {
    addBox(THREE, stageGroup, 1.44, 2.68, 0.1, lockerMat, side * 0.74, 1.34, -21.48);
    addBox(THREE, stageGroup, 0.42, 0.78, 0.06, ceilingGlowMat, side * 0.56, 1.94, -21.4);
    addBox(THREE, stageGroup, 1.1, 0.06, 0.08, metalMat, side * 0.74, 1.02, -21.39);
  }
  addBox(THREE, stageGroup, 1.12, 0.19, 0.08, ceilingGlowMat, 0, 3.22, -21.56);
  addWarmLampLight(THREE, stageGroup, 0xffd49c, 3.2, 6, 0, 2.8, -20.9);

  // Potted corner plants outside actor zone
  if (typeof addPottedPlant === "function") {
    addPottedPlant(THREE, stageGroup, -2.14, 0, -4.95, 1.15);
    addPottedPlant(THREE, stageGroup, 2.14, 0, -7.15, 0.95);
  }
}

/**
 * Decorate one of the 5 home/corridor indoor stages with stylized 3D set-dressing and CanvasTexture art.
 * Returns true if the stage name matched one of the 5 home scenes.
 */
export function decorateHomeStages3D(THREE, stageGroup, name, helpers = {}) {
  const safeHelpers = helpers || {};
  switch (name) {
    case "bedroom":
      decorateBedroom(THREE, stageGroup, safeHelpers);
      return true;
    case "bathroom":
      decorateBathroom(THREE, stageGroup, safeHelpers);
      return true;
    case "attic":
      decorateAttic(THREE, stageGroup, safeHelpers);
      return true;
    case "basement":
      decorateBasement(THREE, stageGroup, safeHelpers);
      return true;
    case "corridor":
      decorateCorridor(THREE, stageGroup, safeHelpers);
      return true;
    default:
      return false;
  }
}
