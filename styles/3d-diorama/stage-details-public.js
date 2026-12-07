/**
 * Public Interior 3D Set-Dressing & CanvasTexture Signage for `3d-diorama`.
 * Populates 5 public interior stages (`office`, `elevator_lobby`, `library`,
 * `convenience_store`, `police_station`) while keeping the center actor zone
 * (`x` in [-1.2, 1.2], `z` in [-1.0, 1.5]) unobstructed and degrading safely
 * when `document` is undefined in headless Node tests.
 */

function addBox(THREE, parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(THREE, parent, rt, rb, h, segs, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addSignPlane(THREE, parent, tex, w, h, x, y, z, opts = {}) {
  if (!tex) return null;
  const matOpts = opts.emissive
    ? {
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: opts.emissiveIntensity ?? 0.9,
        roughness: opts.roughness ?? 0.35,
      }
    : {
        map: tex,
        roughness: opts.roughness ?? 0.55,
      };
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial(matOpts)
  );
  plane.position.set(x, y, z);
  if (opts.rx || opts.ry || opts.rz) {
    plane.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  }
  parent.add(plane);
  return plane;
}

function addCoffeeMug(THREE, parent, x, y, z, cupColor = 0xf8fafc) {
  const g = new THREE.Group();
  const cupMat = new THREE.MeshStandardMaterial({ color: cupColor, roughness: 0.3 });
  const coffeeMat = new THREE.MeshStandardMaterial({ color: 0x3b1f0e, roughness: 0.25 });
  addCyl(THREE, g, 0.048, 0.042, 0.1, 12, cupMat, 0, 0.05, 0);
  addCyl(THREE, g, 0.04, 0.04, 0.012, 12, coffeeMat, 0, 0.095, 0);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 8, 12), cupMat);
  handle.position.set(0.048, 0.05, 0);
  g.add(handle);
  g.position.set(x, y, z);
  parent.add(g);
}

function addBindersRow(THREE, parent, x, y, z, colors) {
  colors.forEach((hex, idx) => {
    const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55 });
    const spine = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 });
    const bx = x + (idx - (colors.length - 1) / 2) * 0.085;
    addBox(THREE, parent, 0.068, 0.28, 0.24, mat, bx, y + 0.14, z);
    addBox(THREE, parent, 0.042, 0.06, 0.015, spine, bx, y + 0.2, z + 0.122);
  });
}

function addMonitor(THREE, parent, makeSignTexture, key, accent, x, y, z, ry) {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.45 });
  const fallbackScreenMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });

  // Stand base & neck
  addBox(THREE, g, 0.18, 0.02, 0.14, frameMat, 0, 0.01, -0.02);
  addBox(THREE, g, 0.05, 0.16, 0.04, frameMat, 0, 0.09, -0.03);
  // Bezel & fallback screen
  addBox(THREE, g, 0.62, 0.38, 0.036, frameMat, 0, 0.31, 0);
  addBox(THREE, g, 0.57, 0.33, 0.04, fallbackScreenMat, 0, 0.31, 0.002);

  const tex = makeSignTexture?.(THREE, key, 256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#081224";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#122645";
    ctx.fillRect(10, 10, w - 20, 22);
    ctx.fillStyle = accent;
    ctx.fillRect(18, 16, 56, 10);
    for (let i = 0; i < 4; i++) {
      const bw = 42 + ((i * 39) % 88);
      ctx.fillStyle = i % 2 === 0 ? accent : "#7dd3fc";
      ctx.fillRect(18, 46 + i * 24, bw, 12);
    }
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(138, 134);
    ctx.lineTo(168, 92);
    ctx.lineTo(198, 108);
    ctx.lineTo(234, 58);
    ctx.stroke();
  });
  addSignPlane(THREE, g, tex, 0.56, 0.32, 0, 0.31, 0.024, {
    emissive: true,
    emissiveIntensity: 0.85,
  });

  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
}

function decorateOffice(THREE, stageGroup, helpers) {
  const { makeSignTexture, addPottedPlant } = helpers;
  const oakMat = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.6 });
  const deskGrey = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.72 });
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.35 });

  // Executive desk placed cleanly behind the center actor standing zone
  const deskGroup = new THREE.Group();
  deskGroup.position.set(-0.38, 0, -2.05);
  addBox(THREE, deskGroup, 1.85, 0.06, 0.78, oakMat, 0, 0.75, 0);
  addBox(THREE, deskGroup, 0.44, 0.72, 0.72, deskGrey, -0.66, 0.36, 0);
  for (let d = 0; d < 3; d++) {
    addBox(THREE, deskGroup, 0.38, 0.19, 0.03, silverMat, -0.66, 0.17 + d * 0.22, 0.365);
  }
  addBox(THREE, deskGroup, 0.06, 0.72, 0.68, darkMetal, 0.82, 0.36, 0);
  addBox(THREE, deskGroup, 1.2, 0.38, 0.04, deskGrey, 0.18, 0.53, -0.32);

  // Dual glowing monitors, keyboard, mouse, warm desk lamp & coffee mug
  addMonitor(THREE, deskGroup, makeSignTexture, "pub-office-mon-left", "#22d3ee", -0.32, 0.78, -0.18, 0.22);
  addMonitor(THREE, deskGroup, makeSignTexture, "pub-office-mon-right", "#38bdf8", 0.32, 0.78, -0.18, -0.22);
  addBox(THREE, deskGroup, 0.72, 0.012, 0.28, darkMetal, -0.02, 0.786, 0.14);
  addBox(THREE, deskGroup, 0.44, 0.02, 0.14, darkMetal, -0.1, 0.8, 0.14);
  addBox(THREE, deskGroup, 0.4, 0.008, 0.1, deskGrey, -0.1, 0.812, 0.14);
  addBox(THREE, deskGroup, 0.065, 0.024, 0.1, darkMetal, 0.24, 0.8, 0.14);
  addCoffeeMug(THREE, deskGroup, 0.64, 0.78, 0.18, 0xf8fafc);

  // Warm tabletop lamp on left corner
  addCyl(THREE, deskGroup, 0.08, 0.1, 0.03, 12, silverMat, -0.72, 0.795, 0.16);
  addCyl(THREE, deskGroup, 0.015, 0.015, 0.26, 8, silverMat, -0.72, 0.93, 0.16);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.14, 14),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.95 })
  );
  lampShade.position.set(-0.72, 1.07, 0.16);
  deskGroup.add(lampShade);
  stageGroup.add(deskGroup);

  // Ergonomic swivel chair tucked behind desk
  const chair = new THREE.Group();
  chair.position.set(-0.38, 0, -2.62);
  addCyl(THREE, chair, 0.26, 0.28, 0.05, 10, darkMetal, 0, 0.05, 0);
  addCyl(THREE, chair, 0.035, 0.035, 0.38, 10, silverMat, 0, 0.25, 0);
  addBox(THREE, chair, 0.48, 0.08, 0.46, darkMetal, 0, 0.46, 0);
  addBox(THREE, chair, 0.46, 0.56, 0.08, darkMetal, 0, 0.78, -0.2);
  stageGroup.add(chair);

  // Freestanding whiteboard with chart & sticky notes on aluminum stand
  const wbGroup = new THREE.Group();
  wbGroup.position.set(1.18, 0, -3.14);
  wbGroup.rotation.y = -0.18;
  for (const lx of [-0.66, 0.66]) {
    addBox(THREE, wbGroup, 0.05, 2.38, 0.05, silverMat, lx, 1.19, 0);
    addBox(THREE, wbGroup, 0.07, 0.05, 0.44, darkMetal, lx, 0.025, 0);
  }
  addBox(THREE, wbGroup, 1.48, 0.98, 0.05, silverMat, 0, 1.98, 0);
  addBox(THREE, wbGroup, 1.4, 0.9, 0.06, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }), 0, 1.98, 0.004);
  // Marker tray + colorful markers
  addBox(THREE, wbGroup, 1.38, 0.035, 0.09, silverMat, 0, 1.48, 0.06);
  addBox(THREE, wbGroup, 0.12, 0.022, 0.025, new THREE.MeshStandardMaterial({ color: 0xef4444 }), -0.22, 1.51, 0.06);
  addBox(THREE, wbGroup, 0.12, 0.022, 0.025, new THREE.MeshStandardMaterial({ color: 0x2563eb }), -0.05, 1.51, 0.06);

  const wbTex = makeSignTexture?.(THREE, "pub-office-whiteboard", 512, 320, (ctx, w, h) => {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("Q4 GROWTH PLAN", 28, 44);
    // Bar chart
    const bars = [
      { x: 40, h: 72, c: "#3b82f6" },
      { x: 84, h: 108, c: "#0ea5e9" },
      { x: 128, h: 145, c: "#10b981" },
      { x: 172, h: 178, c: "#f59e0b" },
    ];
    for (const b of bars) {
      ctx.fillStyle = b.c;
      ctx.fillRect(b.x, 260 - b.h, 30, b.h);
    }
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(48, 178);
    ctx.lineTo(192, 74);
    ctx.stroke();
    // Sticky notes
    const notes = [
      [275, 58, "#fef08a"],
      [388, 66, "#fbcfe8"],
      [284, 170, "#bae6fd"],
      [392, 174, "#bbf7d0"],
    ];
    for (const [nx, ny, col] of notes) {
      ctx.fillStyle = col;
      ctx.fillRect(nx, ny, 88, 82);
      ctx.fillStyle = "#475569";
      ctx.fillRect(nx + 12, ny + 20, 62, 6);
      ctx.fillRect(nx + 12, ny + 36, 48, 6);
    }
  });
  addSignPlane(THREE, wbGroup, wbTex, 1.38, 0.88, 0, 1.98, 0.036);
  stageGroup.add(wbGroup);

  // Metal filing cabinet + upright folders/binders
  const cabX = 1.12;
  const cabZ = -2.18;
  addBox(THREE, stageGroup, 0.54, 0.92, 0.56, cabMat, cabX, 0.46, cabZ);
  for (let d = 0; d < 3; d++) {
    const dy = 0.18 + d * 0.28;
    addBox(THREE, stageGroup, 0.46, 0.23, 0.025, deskGrey, cabX, dy, cabZ + 0.285);
    addBox(THREE, stageGroup, 0.16, 0.025, 0.03, silverMat, cabX, dy + 0.02, cabZ + 0.305);
  }
  addBindersRow(THREE, stageGroup, cabX, 0.92, cabZ, [0x1e3a8a, 0xdc2626, 0x0f766e, 0x1e293b]);

  // Water cooler with translucent blue jug
  const cooler = new THREE.Group();
  cooler.position.set(1.76, 0, -2.02);
  cooler.rotation.y = -0.2;
  const bodyWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
  const jugBlue = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 0.78,
    roughness: 0.15,
  });
  addBox(THREE, cooler, 0.38, 0.96, 0.38, bodyWhite, 0, 0.48, 0);
  addBox(THREE, cooler, 0.28, 0.22, 0.08, darkMetal, 0, 0.72, 0.16);
  addBox(THREE, cooler, 0.04, 0.05, 0.04, new THREE.MeshStandardMaterial({ color: 0x2563eb }), -0.06, 0.78, 0.18);
  addBox(THREE, cooler, 0.04, 0.05, 0.04, new THREE.MeshStandardMaterial({ color: 0xef4444 }), 0.06, 0.78, 0.18);
  addCyl(THREE, cooler, 0.15, 0.15, 0.38, 16, jugBlue, 0, 1.18, 0);
  addCyl(THREE, cooler, 0.06, 0.15, 0.09, 16, jugBlue, 0, 1.41, 0);
  stageGroup.add(cooler);

  // Potted plant on left flank
  addPottedPlant?.(THREE, stageGroup, -1.72, 0, -2.15, 1.25);
}

function decorateElevatorLobby(THREE, stageGroup, helpers) {
  const { makeSignTexture, addPottedPlant } = helpers;
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.78, roughness: 0.24 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.18 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });
  const marbleDado = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.32, metalness: 0.1 });
  const inlayMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35 });
  const warmCove = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.9 });

  // Subtle flat floor marble inlay frame
  addBox(THREE, stageGroup, 3.1, 0.012, 0.09, inlayMat, 0, 0.006, -2.6);
  addBox(THREE, stageGroup, 3.1, 0.012, 0.09, inlayMat, 0, 0.006, 0.65);
  addBox(THREE, stageGroup, 0.09, 0.012, 3.34, inlayMat, -1.55, 0.006, -0.975);
  addBox(THREE, stageGroup, 0.09, 0.012, 3.34, inlayMat, 1.55, 0.006, -0.975);

  // Door center seam & chrome portal lintel
  addBox(THREE, stageGroup, 0.025, 2.48, 0.02, darkMetal, 0, 1.24, -3.505);
  addBox(THREE, stageGroup, 2.44, 0.09, 0.14, chromeMat, 0, 2.75, -3.62);

  // Marble wainscoting & brass/chrome trim molding flanking the elevator portal
  for (const sx of [-1, 1]) {
    const cx = sx * 2.86;
    addBox(THREE, stageGroup, 3.4, 1.12, 0.06, marbleDado, cx, 0.56, -3.67);
    addBox(THREE, stageGroup, 3.4, 0.06, 0.08, brassMat, cx, 1.15, -3.655);
    addBox(THREE, stageGroup, 3.4, 0.1, 0.08, chromeMat, cx, 0.05, -3.655);
  }
  addBox(THREE, stageGroup, 9.2, 0.16, 0.12, chromeMat, 0, 3.48, -3.635);
  addBox(THREE, stageGroup, 9.0, 0.08, 0.08, warmCove, 0, 3.6, -3.62);

  // Suspended linear lobby light fixture high overhead
  addBox(THREE, stageGroup, 2.9, 0.06, 0.34, chromeMat, 0, 3.74, -2.15);
  addBox(THREE, stageGroup, 2.7, 0.03, 0.24, warmCove, 0, 3.7, -2.15);
  for (const rx of [-1.05, 1.05]) {
    addCyl(THREE, stageGroup, 0.015, 0.015, 0.75, 8, chromeMat, rx, 4.12, -2.15);
  }

  // Glowing floor indicator '5 ▲' mounted cleanly over existing indicator face
  addBox(THREE, stageGroup, 0.68, 0.26, 0.024, darkMetal, 0, 2.95, -3.555);
  const floorTex = makeSignTexture?.(THREE, "pub-elevator-floor-5", 256, 96, (ctx, w, h) => {
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 56px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("5 ▲", w / 2, h / 2 + 2);
  });
  addSignPlane(THREE, stageGroup, floorTex, 0.6, 0.2, 0, 2.95, -3.54, {
    emissive: true,
    emissiveIntensity: 0.95,
  });

  // Up/down call button panel beside elevator frame
  const callPanel = new THREE.Group();
  callPanel.position.set(-1.36, 1.24, -3.64);
  addBox(THREE, callPanel, 0.18, 0.36, 0.04, chromeMat, 0, 0, 0);
  addBox(THREE, callPanel, 0.14, 0.31, 0.045, darkMetal, 0, 0, 0.005);
  addCyl(
    THREE,
    callPanel,
    0.034,
    0.034,
    0.025,
    12,
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.2 }),
    0,
    0.065,
    0.028,
    Math.PI / 2
  );
  addCyl(THREE, callPanel, 0.034, 0.034, 0.025, 12, chromeMat, 0, -0.065, 0.028, Math.PI / 2);
  stageGroup.add(callPanel);

  // Building directory board (CanvasTexture) on right back wall
  addBox(THREE, stageGroup, 1.22, 1.08, 0.06, darkMetal, 1.85, 2.02, -3.66);
  addBox(THREE, stageGroup, 1.14, 1.0, 0.065, chromeMat, 1.85, 2.02, -3.655);
  const dirTex = makeSignTexture?.(THREE, "pub-elevator-directory", 384, 340, (ctx, w, h) => {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(14, 14, w - 28, 56);
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("DIRECTORY", w / 2, 52);
    const floors = [
      ["5F", "EXECUTIVE SUITES"],
      ["4F", "DESIGN & MEDIA"],
      ["3F", "ENGINEERING LAB"],
      ["2F", "CONFERENCE HALL"],
      ["1F", "MAIN LOBBY"],
    ];
    ctx.textAlign = "left";
    ctx.font = "bold 22px sans-serif";
    floors.forEach(([num, label], i) => {
      const y = 104 + i * 44;
      ctx.fillStyle = "#334155";
      ctx.fillRect(18, y - 24, w - 36, 34);
      ctx.fillStyle = "#38bdf8";
      ctx.fillText(num, 28, y);
      ctx.fillStyle = "#f1f5f9";
      ctx.fillText(label, 82, y);
    });
  });
  addSignPlane(THREE, stageGroup, dirTex, 1.1, 0.96, 1.85, 2.02, -3.62);

  // Upholstered waiting bench under directory (right-back, clear of center zone)
  const bench = new THREE.Group();
  bench.position.set(1.86, 0, -2.88);
  const woodBench = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.6 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.78 });
  addBox(THREE, bench, 1.24, 0.12, 0.48, cushionMat, 0, 0.43, 0);
  addBox(THREE, bench, 1.26, 0.06, 0.46, woodBench, 0, 0.34, 0);
  for (const lx of [-0.52, 0.52]) {
    for (const lz of [-0.16, 0.16]) {
      addBox(THREE, bench, 0.06, 0.32, 0.06, woodBench, lx, 0.16, lz);
    }
  }
  stageGroup.add(bench);

  // Potted ficus on left side of elevator doors
  addPottedPlant?.(THREE, stageGroup, -1.65, 0, -2.95, 1.38);
  const ficusTrunk = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85 });
  const ficusLeaf = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.58 });
  addCyl(THREE, stageGroup, 0.032, 0.048, 0.7, 8, ficusTrunk, -1.65, 0.75, -2.95);
  for (const [ox, oy, oz, r] of [
    [0, 1.24, 0, 0.25],
    [-0.14, 1.12, 0.08, 0.18],
    [0.14, 1.15, -0.06, 0.18],
  ]) {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), ficusLeaf);
    crown.position.set(-1.65 + ox, oy, -2.95 + oz);
    stageGroup.add(crown);
  }
}

function decorateLibrary(THREE, stageGroup, helpers) {
  const { makeSignTexture, addWindowWithCurtains, addBookshelf } = helpers;
  const oakWood = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.65 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x3f2614, roughness: 0.7 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, metalness: 0.72, roughness: 0.28 });
  const rugMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.9 });

  // Vertical wooden bookcase pilasters placed cleanly in gaps between existing back-wall book columns
  for (const px of [-2.99, -2.07, -1.15, 1.15, 2.07, 2.99]) {
    addBox(THREE, stageGroup, 0.07, 3.35, 0.06, darkWood, px, 1.675, -3.29);
  }
  addBox(THREE, stageGroup, 8.7, 0.12, 0.42, darkWood, 0, 3.63, -3.48);

  // 'SILENCE / LIBRARY' wooden plaque mounted cleanly in front of top center shelf
  addBox(THREE, stageGroup, 1.56, 0.36, 0.06, darkWood, 0, 3.32, -3.24);
  const plaqueTex = makeSignTexture?.(THREE, "pub-library-silence", 512, 128, (ctx, w, h) => {
    ctx.fillStyle = "#451a03";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = "#fde68a";
    ctx.font = "bold 40px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SILENCE • LIBRARY", w / 2, h / 2 + 2);
  });
  addSignPlane(THREE, stageGroup, plaqueTex, 1.46, 0.28, 0, 3.32, -3.205);

  // Extra side bookshelves on angled left nook and left side wall
  const leftAlcove = new THREE.Group();
  leftAlcove.position.set(-2.35, 0, -2.55);
  leftAlcove.rotation.y = 0.48;
  addBookshelf?.(THREE, leftAlcove, 0, 0, 0);
  stageGroup.add(leftAlcove);

  const farLeftShelf = new THREE.Group();
  farLeftShelf.position.set(-4.35, 0, -1.75);
  farLeftShelf.rotation.y = Math.PI / 2;
  addBookshelf?.(THREE, farLeftShelf, 0, 0, 0);
  stageGroup.add(farLeftShelf);

  // Angled right library reading-nook bay holding arched/curtained window + framed portrait
  const rightBay = new THREE.Group();
  rightBay.position.set(2.55, 0, -2.35);
  rightBay.rotation.y = -0.62;
  addBox(THREE, rightBay, 2.15, 3.7, 0.14, new THREE.MeshStandardMaterial({ color: 0x4a3121, roughness: 0.8 }), 0, 1.85, 0);
  addBox(THREE, rightBay, 2.15, 0.9, 0.18, darkWood, 0, 0.45, 0.02);

  // Arched/curtained window (helpers.addWindowWithCurtains + golden arch transom above rod)
  addWindowWithCurtains?.(THREE, rightBay, 0.36, 1.82, 0.09, 1.0, 1.2, 0xb45309);
  const archGlow = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.6,
    roughness: 0.25,
  });
  const archGlass = new THREE.Mesh(new THREE.CircleGeometry(0.49, 24, 0, Math.PI), archGlow);
  archGlass.position.set(0.36, 2.66, 0.11);
  const archFrame = new THREE.Mesh(new THREE.TorusGeometry(0.51, 0.045, 8, 24, Math.PI), oakWood);
  archFrame.position.set(0.36, 2.66, 0.12);
  rightBay.add(archGlass, archFrame);

  // Framed classical portrait beside window
  addBox(THREE, rightBay, 0.66, 0.86, 0.06, brassMat, -0.62, 2.02, 0.09);
  addBox(THREE, rightBay, 0.54, 0.74, 0.07, new THREE.MeshStandardMaterial({ color: 0x1e293b }), -0.62, 2.02, 0.095);
  const portTex = makeSignTexture?.(THREE, "pub-library-portrait", 192, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#1c1917");
    g.addColorStop(1, "#451a03");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.arc(w / 2, 102, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#292524";
    ctx.beginPath();
    ctx.ellipse(w / 2, 205, 52, 65, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#57534e";
    ctx.fillRect(w / 2 - 42, 72, 84, 30);
  });
  addSignPlane(THREE, rightBay, portTex, 0.52, 0.72, -0.62, 2.02, 0.132);
  stageGroup.add(rightBay);

  // Reading table + green banker lamp + stacked books + reading chair (behind center actor zone)
  addBox(THREE, stageGroup, 2.2, 0.02, 1.4, rugMat, 0.3, 0.01, -1.92);
  const tbl = new THREE.Group();
  tbl.position.set(0.32, 0, -1.86);
  addBox(THREE, tbl, 1.46, 0.06, 0.7, oakWood, 0, 0.73, 0);
  for (const lx of [-0.62, 0.62]) {
    for (const lz of [-0.26, 0.26]) {
      addBox(THREE, tbl, 0.07, 0.7, 0.07, darkWood, lx, 0.35, lz);
    }
  }

  // Green banker lamp
  addCyl(THREE, tbl, 0.08, 0.1, 0.04, 12, brassMat, -0.44, 0.78, -0.06);
  addCyl(THREE, tbl, 0.018, 0.02, 0.24, 8, brassMat, -0.44, 0.91, -0.06);
  addBox(
    THREE,
    tbl,
    0.3,
    0.13,
    0.16,
    new THREE.MeshStandardMaterial({ color: 0x15803d, emissive: 0x22c55e, emissiveIntensity: 0.65 }),
    -0.44,
    1.04,
    -0.02
  );

  // Open reading book
  addBox(THREE, tbl, 0.34, 0.025, 0.24, new THREE.MeshStandardMaterial({ color: 0x7c2d12 }), 0, 0.77, 0.08);
  const pageMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.8 });
  addBox(THREE, tbl, 0.3, 0.028, 0.2, pageMat, 0, 0.785, 0.08);
  const bookTex = makeSignTexture?.(THREE, "pub-library-book", 256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#fef9c3";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d6d3d1";
    ctx.fillRect(w / 2 - 2, 0, 4, h);
    ctx.fillStyle = "#475569";
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(18, 22 + i * 20, 88, 6);
      ctx.fillRect(w / 2 + 16, 22 + i * 20, 88, 6);
    }
  });
  addSignPlane(THREE, tbl, bookTex, 0.29, 0.19, 0, 0.802, 0.08, { rx: -Math.PI / 2 });

  // Stacked colorful books on table corner
  const stackColors = [0xdc2626, 0x2563eb, 0x16a34a, 0xd97706];
  stackColors.forEach((hex, idx) => {
    addBox(
      THREE,
      tbl,
      0.26,
      0.055,
      0.19,
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 }),
      0.46,
      0.788 + idx * 0.055,
      -0.05,
      0,
      idx * 0.12 - 0.15,
      0
    );
  });
  stageGroup.add(tbl);

  // Wooden chair behind reading table
  const rChair = new THREE.Group();
  rChair.position.set(0.32, 0, -2.38);
  addBox(THREE, rChair, 0.44, 0.05, 0.42, oakWood, 0, 0.45, 0);
  addBox(THREE, rChair, 0.44, 0.5, 0.05, oakWood, 0, 0.72, -0.18);
  for (const lx of [-0.18, 0.18]) {
    for (const lz of [-0.17, 0.17]) {
      addBox(THREE, rChair, 0.05, 0.44, 0.05, darkWood, lx, 0.22, lz);
    }
  }
  stageGroup.add(rChair);
}

function decorateConvenienceStore(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.24,
    roughness: 0.1,
  });

  // Populate the 3 existing beverage coolers (cx = -2, 0, 2, front z = -3.42) with shelves, bottles & glass doors
  const bottleColors = [0x22c55e, 0xf97316, 0x38bdf8, 0xef4444, 0xfacc15, 0xa855f7];
  for (const cx of [-2.0, 0.0, 2.0]) {
    for (let row = 0; row < 4; row++) {
      const sy = 0.52 + row * 0.44;
      addBox(THREE, stageGroup, 1.24, 0.025, 0.08, silverMat, cx, sy, -3.37);
      for (let b = 0; b < 7; b++) {
        const bx = cx - 0.48 + b * 0.16;
        const bMat = new THREE.MeshStandardMaterial({
          color: bottleColors[(row * 2 + b) % bottleColors.length],
          emissive: bottleColors[(row * 2 + b) % bottleColors.length],
          emissiveIntensity: 0.35,
          roughness: 0.25,
        });
        addCyl(THREE, stageGroup, 0.036, 0.04, 0.2, 8, bMat, bx, sy + 0.11, -3.35);
      }
    }
    // Framed twin glass doors + steel vertical handles
    addBox(THREE, stageGroup, 1.32, 2.02, 0.02, glassMat, cx, 1.25, -3.27);
    addBox(THREE, stageGroup, 0.04, 2.02, 0.04, darkMetal, cx, 1.25, -3.26);
    addCyl(THREE, stageGroup, 0.015, 0.015, 0.56, 8, silverMat, cx - 0.07, 1.2, -3.23);
    addCyl(THREE, stageGroup, 0.015, 0.015, 0.56, 8, silverMat, cx + 0.07, 1.2, -3.23);
  }

  // Hanging glowing '24H OPEN' neon sign above checkout counter
  const neonGroup = new THREE.Group();
  neonGroup.position.set(-1.82, 2.38, -2.12);
  neonGroup.rotation.y = 0.2;
  addBox(THREE, neonGroup, 1.12, 0.62, 0.06, darkMetal, 0, 0, 0);
  addCyl(THREE, neonGroup, 0.014, 0.014, 1.25, 8, silverMat, -0.4, 0.92, 0);
  addCyl(THREE, neonGroup, 0.014, 0.014, 1.25, 8, silverMat, 0.4, 0.92, 0);
  const neonTex = makeSignTexture?.(THREE, "pub-cstore-24h-open", 384, 216, (ctx, w, h) => {
    ctx.fillStyle = "#090d1b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f472b6";
    ctx.font = "bold 74px sans-serif";
    ctx.fillText("24H", w / 2, 92);
    ctx.fillStyle = "#22d3ee";
    ctx.font = "bold 62px sans-serif";
    ctx.fillText("OPEN", w / 2, 168);
  });
  addSignPlane(THREE, neonGroup, neonTex, 1.04, 0.54, 0, 0, 0.035, {
    emissive: true,
    emissiveIntensity: 1.0,
  });
  stageGroup.add(neonGroup);

  // Checkout counter with POS register & shopping baskets (left midground, clear of [-1.2, 1.2])
  const counter = new THREE.Group();
  counter.position.set(-1.88, 0, -2.05);
  counter.rotation.y = 0.2;
  const counterWood = new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.6 });
  const counterTop = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
  addBox(THREE, counter, 1.24, 0.88, 0.62, counterWood, 0, 0.44, 0);
  addBox(THREE, counter, 1.3, 0.06, 0.68, counterTop, 0, 0.91, 0);
  // Front under-counter snack cubby strips
  for (let i = 0; i < 4; i++) {
    addBox(
      THREE,
      counter,
      0.2,
      0.16,
      0.06,
      new THREE.MeshStandardMaterial({ color: bottleColors[i], roughness: 0.5 }),
      -0.38 + i * 0.25,
      0.56,
      0.32
    );
  }
  // POS Cash Register
  addBox(THREE, counter, 0.36, 0.08, 0.32, darkMetal, -0.24, 0.98, 0.02);
  addBox(THREE, counter, 0.06, 0.14, 0.06, darkMetal, -0.24, 1.08, -0.06);
  addBox(THREE, counter, 0.28, 0.2, 0.04, darkMetal, -0.24, 1.2, -0.04, -0.25, 0, 0);
  const posTex = makeSignTexture?.(THREE, "pub-cstore-pos", 192, 128, (ctx, w, h) => {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#16a34a";
    ctx.fillRect(10, 10, w - 20, 34);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px monospace";
    ctx.fillText("TOTAL 125฿", 18, 34);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(12, 56, 72, 24);
    ctx.fillStyle = "#f97316";
    ctx.fillRect(96, 56, 84, 24);
  });
  addSignPlane(THREE, counter, posTex, 0.24, 0.16, -0.24, 1.2, -0.015, {
    rx: -0.25,
    emissive: true,
    emissiveIntensity: 0.75,
  });

  // Countertop shopping basket with snacks inside
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
  addBox(THREE, counter, 0.32, 0.16, 0.22, basketMat, 0.34, 1.02, 0.06);
  addBox(THREE, counter, 0.08, 0.14, 0.06, new THREE.MeshStandardMaterial({ color: 0xfacc15 }), 0.3, 1.12, 0.06);
  addBox(THREE, counter, 0.08, 0.12, 0.06, new THREE.MeshStandardMaterial({ color: 0x3b82f6 }), 0.4, 1.11, 0.06);
  stageGroup.add(counter);

  // Stacked spare baskets on floor right beside counter edge
  for (let i = 0; i < 2; i++) {
    addBox(THREE, stageGroup, 0.32, 0.16, 0.24, basketMat, -1.38, 0.08 + i * 0.14, -1.62);
  }

  // Stocked colorful snack / chip shelves on right midground
  const addSnackRack = (rx, rz, ry) => {
    const rack = new THREE.Group();
    rack.position.set(rx, 0, rz);
    rack.rotation.y = ry;
    const shelfBlue = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.45 });
    const priceRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    addBox(THREE, rack, 1.22, 1.44, 0.08, silverMat, 0, 0.72, 0);
    for (let row = 0; row < 4; row++) {
      const sy = 0.26 + row * 0.35;
      addBox(THREE, rack, 1.18, 0.035, 0.46, shelfBlue, 0, sy, 0.12);
      addBox(THREE, rack, 1.18, 0.03, 0.02, priceRed, 0, sy, 0.355);
      for (let c = 0; c < 6; c++) {
        const sx = -0.46 + c * 0.185;
        const bagColor = bottleColors[(row + c) % bottleColors.length];
        addBox(
          THREE,
          rack,
          0.13,
          0.19,
          0.07,
          new THREE.MeshStandardMaterial({ color: bagColor, roughness: 0.42 }),
          sx,
          sy + 0.11,
          0.18,
          -0.24,
          0,
          0
        );
      }
    }
    stageGroup.add(rack);
  };

  addSnackRack(1.84, -2.05, -0.28);
  addSnackRack(3.25, -2.65, -0.18);

  // Entrance "OPEN" transom sign, floor welcome mat, and exterior sidewalk bollard/trash bin
  const openSignTex = makeSignTexture?.(THREE, "pub-cstore-door-open", 256, 112, (ctx, w, h) => {
    ctx.fillStyle = "#090d1b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#16a34a";
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = "#4ade80";
    ctx.font = "bold 54px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("OPEN", w / 2, h / 2 + 2);
  });
  addBox(THREE, stageGroup, 0.05, 0.28, 0.66, darkMetal, -5.88, 2.26, 0.6);
  addSignPlane(THREE, stageGroup, openSignTex, 0.62, 0.24, -5.845, 2.26, 0.6, {
    ry: Math.PI / 2,
    emissive: true,
    emissiveIntensity: 0.95,
  });
  addSignPlane(THREE, stageGroup, openSignTex, 0.62, 0.24, -5.915, 2.26, 0.6, {
    ry: -Math.PI / 2,
    emissive: true,
    emissiveIntensity: 0.95,
  });

  // Floor welcome mat just inside the left glass entrance (x = -5.42, z = 0.6)
  const matBase = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.94 });
  const matTrim = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.88 });
  addBox(THREE, stageGroup, 0.96, 0.018, 1.66, matBase, -5.42, 0.009, 0.6);
  addBox(THREE, stageGroup, 0.86, 0.022, 1.54, matTrim, -5.42, 0.011, 0.6);
  const welcomeTex = makeSignTexture?.(THREE, "pub-cstore-welcome-mat", 256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 40px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("WELCOME", w / 2, h / 2);
  });
  addSignPlane(THREE, stageGroup, welcomeTex, 1.44, 0.74, -5.42, 0.024, 0.6, {
    rx: -Math.PI / 2,
    rz: Math.PI / 2,
    roughness: 0.95,
  });

  // Exterior sidewalk trash bin & safety bollards outside doorway flanks (keeping z in [-0.6, 1.8] clear)
  const binGreen = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.62 });
  addCyl(THREE, stageGroup, 0.24, 0.2, 0.74, 12, binGreen, -6.85, 0.37, -1.25);
  addCyl(THREE, stageGroup, 0.26, 0.26, 0.06, 12, darkMetal, -6.85, 0.76, -1.25);
  const bollardYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
  for (const bz of [-0.95, 2.15]) {
    addCyl(THREE, stageGroup, 0.08, 0.08, 0.78, 10, bollardYellow, -9.65, 0.39, bz);
    addCyl(THREE, stageGroup, 0.084, 0.084, 0.12, 10, darkMetal, -9.65, 0.66, bz);
  }
}

function decoratePoliceStation(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;
  const darkSlate = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 });
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.38 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.75 });
  const deskWood = new THREE.MeshStandardMaterial({ color: 0x7c5c43, roughness: 0.65 });
  const corkFrame = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
  const corkBoard = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 });

  // 'POLICE STATION' crest board on upper left-center wall (clear of existing badge at x=0, y=2.65)
  addBox(THREE, stageGroup, 1.44, 0.58, 0.06, new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.45 }), -1.32, 2.84, -3.62);
  const crestTex = makeSignTexture?.(THREE, "pub-police-crest", 512, 200, (ctx, w, h) => {
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    // Shield crest icon
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(76, 40);
    ctx.lineTo(124, 52);
    ctx.lineTo(116, 128);
    ctx.lineTo(76, 162);
    ctx.lineTo(36, 128);
    ctx.lineTo(28, 52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#1e3a8a";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("★", 76, 114);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.font = "bold 48px sans-serif";
    ctx.fillText("POLICE", 156, 94);
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("STATION", 156, 148);
  });
  addSignPlane(THREE, stageGroup, crestTex, 1.38, 0.52, -1.32, 2.84, -3.585);

  // Wanted / case corkboard below crest board (above y=1.40 wainscoting)
  addBox(THREE, stageGroup, 1.48, 0.88, 0.06, corkFrame, -1.32, 1.95, -3.62);
  addBox(THREE, stageGroup, 1.36, 0.76, 0.065, corkBoard, -1.32, 1.95, -3.615);
  const corkTex = makeSignTexture?.(THREE, "pub-police-corkboard", 512, 288, (ctx, w, h) => {
    ctx.fillStyle = "#b45309";
    ctx.fillRect(0, 0, w, h);
    // Wanted poster & mugshots
    ctx.fillStyle = "#fef9c3";
    ctx.fillRect(34, 34, 118, 150);
    ctx.fillStyle = "#dc2626";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("WANTED", 50, 58);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(93, 102, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(68, 128, 50, 38);

    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(200, 40, 116, 112);
    ctx.fillRect(358, 124, 114, 116);
    ctx.fillStyle = "#bae6fd";
    ctx.fillRect(190, 178, 118, 82);
    // Red investigation strings
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(93, 44);
    ctx.lineTo(258, 92);
    ctx.lineTo(415, 168);
    ctx.lineTo(248, 212);
    ctx.closePath();
    ctx.stroke();
  });
  addSignPlane(THREE, stageGroup, corkTex, 1.34, 0.74, -1.32, 1.95, -3.58);

  // Wall clock between emblem and holding cell
  addCyl(
    THREE,
    stageGroup,
    0.27,
    0.27,
    0.06,
    20,
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4 }),
    0.95,
    2.85,
    -3.62,
    Math.PI / 2
  );
  addCyl(THREE, stageGroup, 0.22, 0.22, 0.065, 20, new THREE.MeshStandardMaterial({ color: 0xf8fafc }), 0.95, 2.85, -3.615, Math.PI / 2);
  const clockTex = makeSignTexture?.(THREE, "pub-police-clock", 128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1e3a8a";
    ctx.lineWidth = 6;
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42);
      ctx.lineTo(cx + Math.cos(a) * 51, cy + Math.sin(a) * 51);
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 22, cy - 14);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 4, cy - 36);
    ctx.stroke();
  });
  addSignPlane(THREE, stageGroup, clockTex, 0.42, 0.42, 0.95, 2.85, -3.575);

  // Finish holding cell header frame + blue/red police accent indicator light bar on top
  addBox(THREE, stageGroup, 1.72, 0.1, 0.12, darkSlate, 2.1, 2.655, -3.45);
  addBox(THREE, stageGroup, 0.54, 0.08, 0.14, darkSlate, 1.84, 2.75, -3.45);
  addBox(
    THREE,
    stageGroup,
    0.22,
    0.1,
    0.13,
    new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x3b82f6, emissiveIntensity: 1.35 }),
    1.71,
    2.84,
    -3.45
  );
  addBox(
    THREE,
    stageGroup,
    0.22,
    0.1,
    0.13,
    new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 1.35 }),
    1.97,
    2.84,
    -3.45
  );

  // Metal filing cabinets along left-back wall
  addBox(THREE, stageGroup, 0.56, 1.38, 0.52, cabMat, -2.18, 0.69, -3.32);
  for (let d = 0; d < 4; d++) {
    const dy = 0.2 + d * 0.32;
    addBox(THREE, stageGroup, 0.48, 0.27, 0.025, silverMat, -2.18, dy, -3.05);
    addBox(THREE, stageGroup, 0.16, 0.025, 0.03, darkSlate, -2.18, dy + 0.02, -3.03);
  }
  addBindersRow(THREE, stageGroup, -2.18, 1.38, -3.32, [0x1e3a8a, 0x0f172a, 0x334155]);

  addBox(THREE, stageGroup, 1.05, 0.78, 0.5, cabMat, -1.32, 0.39, -3.32);
  for (const cx of [-1.58, -1.06]) {
    for (let d = 0; d < 2; d++) {
      addBox(THREE, stageGroup, 0.45, 0.32, 0.025, silverMat, cx, 0.2 + d * 0.36, -3.06);
    }
  }
  addBox(THREE, stageGroup, 0.36, 0.08, 0.26, new THREE.MeshStandardMaterial({ color: 0xfef9c3 }), -1.32, 0.82, -3.32);

  // Police duty desk with desk radio, report pad & coffee mug (behind center actor zone)
  const pDesk = new THREE.Group();
  pDesk.position.set(-0.78, 0, -2.02);
  addBox(THREE, pDesk, 1.48, 0.06, 0.7, deskWood, 0, 0.74, 0);
  addBox(THREE, pDesk, 0.38, 0.7, 0.64, cabMat, -0.5, 0.35, 0);
  addBox(THREE, pDesk, 0.08, 0.7, 0.62, cabMat, 0.64, 0.35, 0);
  addBox(THREE, pDesk, 0.9, 0.42, 0.04, cabMat, 0.14, 0.48, -0.28);

  // Desk radio + antenna + handheld walkie
  addBox(THREE, pDesk, 0.24, 0.09, 0.18, darkSlate, -0.34, 0.815, -0.06);
  addBox(
    THREE,
    pDesk,
    0.1,
    0.03,
    0.02,
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
    -0.38,
    0.82,
    0.035
  );
  addCyl(THREE, pDesk, 0.008, 0.01, 0.26, 6, darkSlate, -0.25, 0.98, -0.1);
  addBox(THREE, pDesk, 0.07, 0.16, 0.05, darkSlate, -0.52, 0.85, 0.1);

  // Notepad & police coffee mug
  addBox(THREE, pDesk, 0.28, 0.015, 0.22, new THREE.MeshStandardMaterial({ color: 0xf8fafc }), 0.12, 0.778, 0.06);
  addCoffeeMug(THREE, pDesk, 0.48, 0.77, 0.12, 0x1e3a8a);
  stageGroup.add(pDesk);

  // Swivel chair tucked behind desk
  const pChair = new THREE.Group();
  pChair.position.set(-0.78, 0, -2.55);
  addCyl(THREE, pChair, 0.24, 0.26, 0.05, 10, darkSlate, 0, 0.05, 0);
  addCyl(THREE, pChair, 0.03, 0.03, 0.38, 10, silverMat, 0, 0.24, 0);
  addBox(THREE, pChair, 0.44, 0.07, 0.42, darkSlate, 0, 0.45, 0);
  addBox(THREE, pChair, 0.42, 0.5, 0.07, darkSlate, 0, 0.74, -0.18);
  stageGroup.add(pChair);
}

// Place light close to each modeled practical, with a short throw onto adjacent surfaces.
const PRACTICAL_LIGHTS = {
  office: [[-1.1, 1.02, -1.84, 0xffce90], [1.1, 3.1, -3.3, 0xabdbff]],
  elevator_lobby: [[0, 3.55, -2.15, 0xffd9a9], [-1.35, 1.4, -3.3, 0xa3ddff]],
  library: [[-0.12, 1.0, -1.86, 0xffdb9f], [1.25, 2.8, -2.9, 0xc5dcff]],
  convenience_store: [[-1.82, 2.3, -1.9, 0xffac8c], [1.9, 1.6, -3.05, 0xa1e4ff]],
  police_station: [[1.71, 2.78, -3.18, 0x88b7ff], [-1.1, 1.9, -2, 0xffdda1]],
};

const PUBLIC_DECORATORS = Object.freeze({
  office: decorateOffice,
  elevator_lobby: decorateElevatorLobby,
  library: decorateLibrary,
  convenience_store: decorateConvenienceStore,
  police_station: decoratePoliceStation,
});

/**
 * Decorate one of the 5 public interior stages with stylized 3D set-dressing and CanvasTexture signage.
 * @param {object} THREE
 * @param {object} stageGroup
 * @param {string} name
 * @param {{ makeSignTexture?: Function, addPottedPlant?: Function, addWindowWithCurtains?: Function, addBookshelf?: Function }} helpers
 */
export function decoratePublicStages3D(THREE, stageGroup, name, helpers = {}) {
  const fn = PUBLIC_DECORATORS[name];
  if (!fn || !THREE || !stageGroup) return false;
  fn(THREE, stageGroup, helpers);
  for (const [x, y, z, color] of PRACTICAL_LIGHTS[name]) {
    const light = new THREE.PointLight(color, 1.8, 4.5);
    light.position.set(x, y, z);
    stageGroup.add(light);
  }
  return true;
}
