/**
 * Continuous High-Detail Cutaway Macro-World Stages & Smooth Camera Glide
 * for `3d-diorama` & `2din3dland`.
 *
 * `valley_cutaway` builds ONE continuous stylized 3D world with 3 connected zones in the
 * same coordinate space, parameterized by `opts.macroTheme`:
 *   - "power_grid":       Hydro Dam + Open Powerhouse Generator -> Step-Up Booster -> 3 Lattice Towers -> Step-Down Pole Box -> House Weatherhead
 *   - "water_supply":     Reservoir Dam -> Water Treatment Plant -> Elevated Blue Water Tower + Main Pipeline -> Water Meter -> Kitchen Utility
 *   - "internet_network": Glass-Front Data Center (LED server racks) -> Glowing Cyan Fiber Conduit -> Telecom Cabinet + Relay Mast -> Fiber Terminal -> Home Router
 *   - "generic_town":     Clean valley, river + wooden bridge, cottages, pine trees, wildflowers, alpine mountains & clouds
 */

const NOINK_LAYER = 1; // Matches NOINK_LAYER = 1 in ./stages.js (kept local to avoid circular ESM import)

export const MACRO_STAGE_CONFIGS = Object.freeze({
  valley_cutaway: Object.freeze({
    outdoor: true,
    macroWorld: true,
    widePullback: 18,
    fov: 44,
    basePos: [0, 1.55, 4.6],
    baseTarget: [0, 1.1, 0],
    subjectOrigin: [0, 0, 0],
    grounded: true,
  }),
});

export const MACRO_STAGE_NAMES = Object.freeze(["valley_cutaway"]);

export const MACRO_THEMES = Object.freeze([
  "power_grid",
  "water_supply",
  "internet_network",
  "generic_town",
]);

export const MACRO_CAMERA_NAMES = Object.freeze([
  "cutaway-interior",
  "cutaway-pullout",
  "macro-midground",
  "macro-landmark",
  "macro-overview",
]);

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? (n < 0 ? 0 : n > 1 ? 1 : n) : 0;
}

function smootherstep(x) {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function addBox(THREE, parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, name = "") {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  if (name) m.name = name;
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(THREE, parent, rt, rb, h, seg, mat, x, y, z, rx = 0, ry = 0, rz = 0, name = "") {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  if (name) m.name = name;
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function markNoInkNode(node) {
  node.userData = node.userData || {};
  node.userData.noInk = true;
  node.layers?.set?.(NOINK_LAYER);
  node.castShadow = false;
  return node;
}

function addTubeCurve(THREE, parent, pts, radius, mat, name = "", noInk = false) {
  let node = null;
  if (typeof THREE.CatmullRomCurve3 === "function" && typeof THREE.TubeGeometry === "function") {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    node = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(12, pts.length * 8), radius, 8, false), mat);
    if (name) node.name = name;
    if (noInk) markNoInkNode(node);
    parent.add(node);
    return node;
  }
  const grp = new THREE.Group();
  if (name) grp.name = name;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const len = Math.max(0.05, Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]));
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
    seg.position.set((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5);
    if (noInk) markNoInkNode(seg);
    grp.add(seg);
  }
  parent.add(grp);
  return grp;
}

function addSaggingCable(THREE, parent, a, b, sag = 0.4, radius = 0.024, mat, name = "") {
  const mid = [
    (a[0] + b[0]) * 0.5,
    (a[1] + b[1]) * 0.5 - sag,
    (a[2] + b[2]) * 0.5,
  ];
  return addTubeCurve(THREE, parent, [a, mid, b], radius, mat, name, false);
}

/* ============================================================================
 *  HEADLESS-SAFE CANVASTEXTURE FACTORY
 * ============================================================================ */

const macroTexCache = new WeakMap();

function getCachedCanvasTex(THREE, key, width, height, drawFn, repeatX = 1, repeatY = 1) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  let map = macroTexCache.get(THREE);
  if (!map) {
    map = new Map();
    macroTexCache.set(THREE, map);
  }
  if (map.has(key)) return map.get(key);

  const cv = document.createElement("canvas");
  cv.width = width;
  cv.height = height;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    if (THREE.RepeatWrapping !== undefined) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    tex.repeat?.set?.(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  map.set(key, tex);
  return tex;
}

function makeWallpaperTexture(THREE) {
  return getCachedCanvasTex(THREE, "macro-wallpaper", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#f7ebd6";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ecd9bd";
    for (let x = 0; x < w; x += 32) {
      ctx.fillRect(x, 0, 12, h);
    }
    // Subtle diamond motifs
    ctx.fillStyle = "rgba(180, 142, 98, 0.22)";
    for (let y = 16; y < h; y += 32) {
      for (let x = 22; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 6);
        ctx.lineTo(x - 5, y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }, 3, 2);
}

function makeClockDialTexture(THREE) {
  return getCachedCanvasTex(THREE, "macro-clock-dial", 256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.fillStyle = "#fffdf7";
    ctx.beginPath();
    ctx.arc(cx, cy, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 10;
    ctx.stroke();

    // 12 hour ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const inner = i % 3 === 0 ? 82 : 94;
      const outer = 106;
      ctx.strokeStyle = i % 3 === 0 ? "#0f172a" : "#475569";
      ctx.lineWidth = i % 3 === 0 ? 7 : 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }

    // Hour hand (~10 o'clock) & minute hand (~2 o'clock)
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 48, cy - 30);
    ctx.stroke();

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 66, cy - 42);
    ctx.stroke();

    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  });
}

function makeMountainPaintingTexture(THREE) {
  return getCachedCanvasTex(THREE, "macro-mountain-painting", 256, 192, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
    sky.addColorStop(0, "#60a5fa");
    sky.addColorStop(1, "#bae6fd");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Warm sun
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(w * 0.78, h * 0.26, 20, 0, Math.PI * 2);
    ctx.fill();

    // Mountain peaks + snow caps
    const drawPeak = (px, baseW, peakY, col, snow = false) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(px - baseW * 0.5, h * 0.78);
      ctx.lineTo(px, peakY);
      ctx.lineTo(px + baseW * 0.5, h * 0.78);
      ctx.closePath();
      ctx.fill();
      if (snow) {
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.moveTo(px, peakY);
        ctx.lineTo(px - baseW * 0.16, peakY + (h * 0.78 - peakY) * 0.34);
        ctx.lineTo(px + baseW * 0.16, peakY + (h * 0.78 - peakY) * 0.34);
        ctx.closePath();
        ctx.fill();
      }
    };
    drawPeak(w * 0.28, 130, h * 0.3, "#475569", true);
    drawPeak(w * 0.56, 150, h * 0.2, "#334155", true);
    drawPeak(w * 0.82, 110, h * 0.38, "#4b5563", false);

    // Green meadow
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(0, h * 0.76, w, h * 0.24);
  });
}

function makeLightningSignTexture(THREE) {
  return getCachedCanvasTex(THREE, "macro-lightning-sign", 128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#18181b";
    ctx.beginPath();
    ctx.moveTo(72, 18);
    ctx.lineTo(34, 68);
    ctx.lineTo(62, 68);
    ctx.lineTo(48, 110);
    ctx.lineTo(94, 56);
    ctx.lineTo(66, 56);
    ctx.closePath();
    ctx.fill();
  });
}

/* ============================================================================
 *  ZONE 1: HIGH-DETAIL 2-STORY CUTAWAY HOUSE (SHARED ACROSS ALL THEMES)
 * ============================================================================ */

function buildCutawayHouseZone(THREE, root, theme) {
  const zone1 = new THREE.Group();
  zone1.name = "macro-zone-cutaway-house";

  const wallpaperTex = makeWallpaperTexture(THREE);
  const clockTex = makeClockDialTexture(THREE);
  const paintingTex = makeMountainPaintingTexture(THREE);

  const woodFloorMat = new THREE.MeshStandardMaterial({ color: 0xa46b3e, roughness: 0.72, metalness: 0.04 });
  const woodBeamMat = new THREE.MeshStandardMaterial({ color: 0x6b3e20, roughness: 0.78, metalness: 0.05 });
  const woodOakMat = new THREE.MeshStandardMaterial({ color: 0xb9804d, roughness: 0.68, metalness: 0.04 });
  const wallPaperMat = new THREE.MeshStandardMaterial({
    color: wallpaperTex ? 0xffffff : 0xf4ead8,
    map: wallpaperTex || undefined,
    roughness: 0.85,
    metalness: 0.02,
  });
  const wallExtMat = new THREE.MeshStandardMaterial({ color: 0xe6d5b8, roughness: 0.82, metalness: 0.03 });
  const wainscotMat = new THREE.MeshStandardMaterial({ color: 0x7c5338, roughness: 0.76, metalness: 0.04 });
  const cutEdgeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.1 });
  const roofRedMat = new THREE.MeshStandardMaterial({ color: 0xd94336, roughness: 0.62, metalness: 0.08 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55, metalness: 0.05 });
  const rugBlueMat = new THREE.MeshStandardMaterial({ color: 0x2b7de9, roughness: 0.88, metalness: 0.02 });
  const rugCreamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.88, metalness: 0.02 });
  const rugSkyMat = new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.88, metalness: 0.02 });
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.82, metalness: 0.02 });
  const blanketMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.85 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const slateDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.12 });
  const slateLightMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.76, metalness: 0.06 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x6ba38d, roughness: 0.68, metalness: 0.05 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, metalness: 0.1 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.28, metalness: 0.78 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.2, metalness: 0.86 });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe082,
    emissive: 0xffb703,
    emissiveIntensity: 2.0,
    roughness: 0.25,
  });

  // Main Floor (y: 0) — keeps center acting lane x: -1.65..1.65, z: -0.5..1.35 completely clear
  addBox(THREE, zone1, 6.5, 0.16, 4.3, woodFloorMat, 0, -0.08, -0.45, 0, 0, 0, "house-main-floor");
  // Woven blue round rug under actors
  addCyl(THREE, zone1, 1.12, 1.12, 0.018, 28, rugBlueMat, 0, 0.009, 0.28, 0, 0, 0, "house-blue-rug");
  addCyl(THREE, zone1, 0.84, 0.84, 0.022, 24, rugCreamMat, 0, 0.011, 0.28, 0, 0, 0, "house-rug-ring");
  addCyl(THREE, zone1, 0.62, 0.62, 0.024, 24, rugSkyMat, 0, 0.012, 0.28, 0, 0, 0, "house-rug-inner");

  // Soccer ball parked neatly to the left front outside acting lane (x = -1.92, z = 0.88)
  const soccerBall = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), whiteMat);
  soccerBall.name = "bedroom-soccer-ball";
  soccerBall.position.set(-1.92, 0.14, 0.88);
  soccerBall.castShadow = true;
  zone1.add(soccerBall);
  for (const [ox, oy, oz] of [[0, 0.12, 0.05], [0.1, 0.04, 0.09], [-0.1, 0.04, 0.08]]) {
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), slateDarkMat);
    patch.position.set(-1.92 + ox, 0.14 + oy, 0.88 + oz);
    zone1.add(patch);
  }

  // Back wall (z = -2.55) with open center window (x: -1.05..+1.05, y: 0.98..2.22) framing Zone 2/3!
  addBox(THREE, zone1, 2.1, 2.9, 0.22, wallPaperMat, -2.15, 1.45, -2.55, 0, 0, 0, "house-back-left");
  addBox(THREE, zone1, 2.1, 2.9, 0.22, wallPaperMat, 2.15, 1.45, -2.55, 0, 0, 0, "house-back-right");
  addBox(THREE, zone1, 2.1, 0.98, 0.22, wallPaperMat, 0, 0.49, -2.55, 0, 0, 0, "house-back-below-win");
  addBox(THREE, zone1, 2.1, 0.68, 0.22, wallPaperMat, 0, 2.56, -2.55, 0, 0, 0, "house-back-above-win");

  // Wood baseboard, wainscot & crown trim
  addBox(THREE, zone1, 6.3, 0.14, 0.06, woodBeamMat, 0, 0.07, -2.42, 0, 0, 0, "bedroom-baseboard");
  addBox(THREE, zone1, 6.3, 0.68, 0.04, wainscotMat, 0, 0.38, -2.43);
  addBox(THREE, zone1, 6.3, 0.1, 0.08, woodBeamMat, 0, 2.75, -2.42, 0, 0, 0, "bedroom-crown-trim");

  // Window frame, sill, muntins, brass rod & pleated curtains
  addBox(THREE, zone1, 2.36, 0.09, 0.3, woodBeamMat, 0, 0.98, -2.52, 0, 0, 0, "window-sill");
  addBox(THREE, zone1, 2.36, 0.09, 0.28, woodBeamMat, 0, 2.22, -2.52);
  addBox(THREE, zone1, 0.08, 1.24, 0.26, woodBeamMat, -1.07, 1.6, -2.53);
  addBox(THREE, zone1, 0.08, 1.24, 0.26, woodBeamMat, 1.07, 1.6, -2.53);
  addBox(THREE, zone1, 0.04, 1.24, 0.05, woodBeamMat, 0, 1.6, -2.55);
  addBox(THREE, zone1, 2.1, 0.04, 0.05, woodBeamMat, 0, 1.6, -2.55);
  // Curtain rod & pleated folds
  addCyl(THREE, zone1, 0.02, 0.02, 2.85, 8, brassMat, 0, 2.34, -2.38, 0, 0, Math.PI / 2, "curtain-rod");
  for (const sideX of [-1.22, 1.22]) {
    for (let fold = -1; fold <= 1; fold++) {
      addCyl(THREE, zone1, 0.055, 0.065, 1.44, 10, curtainMat, sideX + fold * 0.08, 1.62, -2.36, 0, 0, 0, "curtain-pleat");
    }
  }

  // Side walls (x = +/-3.14, y: -2.2..2.85) + baseboards + cutaway edge trim
  for (const sx of [-3.14, 3.14]) {
    addBox(THREE, zone1, 0.24, 5.1, 4.2, wallExtMat, sx, 0.32, -0.45, 0, 0, 0, sx < 0 ? "house-wall-left" : "house-wall-right");
    addBox(THREE, zone1, 0.04, 2.75, 4.0, wallPaperMat, sx > 0 ? sx - 0.13 : sx + 0.13, 1.38, -0.45);
    addBox(THREE, zone1, 0.06, 0.14, 4.0, woodBeamMat, sx > 0 ? sx - 0.13 : sx + 0.13, 0.07, -0.45);
    addBox(THREE, zone1, 0.26, 5.1, 0.12, cutEdgeMat, sx, 0.32, 1.66, 0, 0, 0, "house-cutaway-trim");
  }
  addBox(THREE, zone1, 6.52, 0.18, 0.09, cutEdgeMat, 0, -0.08, 1.72, 0, 0, 0, "house-floor-cut-trim");

  // Framed Mountain Painting (back-left wall, x = -1.96, y = 1.98, z = -2.41)
  addBox(THREE, zone1, 0.84, 0.62, 0.05, woodBeamMat, -1.96, 1.98, -2.42, 0, 0, 0, "bedroom-painting-frame");
  const paintingMat = new THREE.MeshStandardMaterial({
    color: paintingTex ? 0xffffff : 0x60a5fa,
    map: paintingTex || undefined,
    roughness: 0.6,
  });
  addBox(THREE, zone1, 0.72, 0.5, 0.02, paintingMat, -1.96, 1.98, -2.39, 0, 0, 0, "bedroom-mountain-painting");

  // Wall Clock with CanvasTexture Dial + Physical 3D Hands (back-right wall, x = 1.96, y = 2.02, z = -2.41)
  const clockGroup = new THREE.Group();
  clockGroup.name = "bedroom-wall-clock";
  clockGroup.position.set(1.96, 2.02, -2.4);
  addCyl(THREE, clockGroup, 0.27, 0.27, 0.05, 20, woodBeamMat, 0, 0, -0.01, Math.PI / 2, 0, 0, "clock-bezel");
  const clockDialMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clockTex || undefined,
    roughness: 0.4,
  });
  addCyl(THREE, clockGroup, 0.23, 0.23, 0.04, 20, clockDialMat, 0, 0, 0.005, Math.PI / 2, 0, 0, "clock-dial");
  // Physical 3D hour & minute hands + center pin so clock always shows clear hands
  const hourHand = addBox(THREE, clockGroup, 0.026, 0.12, 0.02, slateDarkMat, -0.045, 0.035, 0.03, 0, 0, 0.85, "clock-hour-hand");
  const minHand = addBox(THREE, clockGroup, 0.018, 0.17, 0.02, slateDarkMat, 0.06, 0.04, 0.032, 0, 0, -0.95, "clock-minute-hand");
  const pin = addCyl(THREE, clockGroup, 0.022, 0.022, 0.03, 10, brassMat, 0, 0, 0.034, Math.PI / 2, 0, 0, "clock-center-pin");
  void hourHand; void minHand; void pin;
  zone1.add(clockGroup);

  // Far-Left Bed (x = -2.62, z = -1.15) — headboard, pillow, folded blanket
  const bedGroup = new THREE.Group();
  bedGroup.name = "bedroom-bed";
  bedGroup.position.set(-2.58, 0, -1.1);
  addBox(THREE, bedGroup, 0.92, 0.22, 1.75, woodBeamMat, 0, 0.24, 0);
  addBox(THREE, bedGroup, 0.94, 0.86, 0.1, woodBeamMat, 0, 0.43, -0.88, 0, 0, 0, "bed-headboard");
  addBox(THREE, bedGroup, 0.84, 0.18, 1.64, pillowMat, 0, 0.42, 0, 0, 0, 0, "bed-mattress");
  addBox(THREE, bedGroup, 0.64, 0.12, 0.34, pillowMat, 0, 0.55, -0.62, -0.1, 0, 0, "bed-pillow");
  addBox(THREE, bedGroup, 0.86, 0.19, 1.08, blanketMat, 0, 0.435, 0.26, 0, 0, 0, "bed-blanket");
  zone1.add(bedGroup);

  // Back-Left Colorful Bookshelf (x = -1.92, z = -2.18)
  const shelfGroup = new THREE.Group();
  shelfGroup.name = "bedroom-bookshelf";
  shelfGroup.position.set(-1.92, 0, -2.22);
  addBox(THREE, shelfGroup, 0.54, 1.38, 0.34, woodOakMat, 0, 0.69, 0);
  const shelfCols = [0xef4444, 0x38bdf8, 0xfacc15, 0x22c55e, 0xa855f7];
  for (let row = 0; row < 2; row++) {
    const sy = 0.44 + row * 0.46;
    addBox(THREE, shelfGroup, 0.48, 0.04, 0.3, woodBeamMat, 0, sy, 0.03);
    for (let b = 0; b < 4; b++) {
      const bMat = new THREE.MeshStandardMaterial({ color: shelfCols[(row * 2 + b) % shelfCols.length], roughness: 0.6 });
      addBox(THREE, shelfGroup, 0.08, 0.22 + (b % 2) * 0.05, 0.22, bMat, -0.15 + b * 0.1, sy + 0.13, 0.05);
    }
  }
  zone1.add(shelfGroup);

  // Far-Right Study Desk + Chair + Books + Pencil Cup + Glowing Desk Lamp (x = 2.52, z = -1.38)
  const deskGroup = new THREE.Group();
  deskGroup.name = "bedroom-study-desk";
  deskGroup.position.set(2.52, 0, -1.38);
  addBox(THREE, deskGroup, 0.88, 0.06, 1.1, woodOakMat, 0, 0.72, 0, 0, 0, 0, "desk-top");
  for (const [lx, lz] of [[-0.38, -0.48], [0.38, -0.48], [-0.38, 0.48], [0.38, 0.48]]) {
    addBox(THREE, deskGroup, 0.06, 0.7, 0.06, woodBeamMat, lx, 0.35, lz);
  }
  // Books stack + pencil cup + glowing lamp on desk
  const b1Mat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 });
  const b2Mat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.6 });
  addBox(THREE, deskGroup, 0.24, 0.06, 0.32, b1Mat, -0.15, 0.78, 0.25);
  addBox(THREE, deskGroup, 0.22, 0.05, 0.28, b2Mat, -0.14, 0.835, 0.25, 0, 0.18, 0);
  addCyl(THREE, deskGroup, 0.045, 0.04, 0.12, 10, curtainMat, -0.22, 0.81, -0.18, 0, 0, 0, "desk-pencil-cup");
  addCyl(THREE, deskGroup, 0.09, 0.09, 0.03, 12, brassMat, 0.16, 0.765, -0.3, 0, 0, 0, "desk-lamp-base");
  addCyl(THREE, deskGroup, 0.02, 0.02, 0.28, 8, brassMat, 0.16, 0.9, -0.32, -0.2, 0, 0);
  addCyl(THREE, deskGroup, 0.09, 0.16, 0.16, 12, lampGlowMat, 0.12, 1.05, -0.26, 0.2, 0, 0.2, "desk-lamp-shade");
  const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), lampGlowMat);
  lampGlow.position.set(0.12, 1.0, -0.26);
  markNoInkNode(lampGlow);
  deskGroup.add(lampGlow);
  zone1.add(deskGroup);

  // Study chair tucked beside desk
  const chairGroup = new THREE.Group();
  chairGroup.name = "bedroom-desk-chair";
  chairGroup.position.set(1.92, 0, -0.95);
  chairGroup.rotation.y = 0.6;
  addBox(THREE, chairGroup, 0.42, 0.05, 0.42, woodOakMat, 0, 0.44, 0);
  addBox(THREE, chairGroup, 0.42, 0.44, 0.05, woodOakMat, 0, 0.66, -0.18);
  for (const [cx, cz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
    addCyl(THREE, chairGroup, 0.022, 0.022, 0.44, 6, woodBeamMat, cx, 0.22, cz);
  }
  zone1.add(chairGroup);

  // Downstairs Cutaway Kitchen / Utility Room (y: -2.2 .. 0)
  addBox(THREE, zone1, 6.8, 0.3, 4.7, concreteMat, 0, -2.35, -0.45, 0, 0, 0, "house-foundation-slab");
  addBox(THREE, zone1, 6.4, 2.2, 0.24, wallExtMat, 0, -1.1, -2.55, 0, 0, 0, "basement-back-wall");
  // Checkered tile floor
  for (let ix = -3; ix <= 2; ix++) {
    for (let iz = -2; iz <= 1; iz++) {
      const mat = (ix + iz) % 2 === 0 ? slateDarkMat : slateLightMat;
      addBox(THREE, zone1, 1.02, 0.04, 1.02, mat, ix + 0.5, -2.18, iz + 0.15);
    }
  }

  // Kitchen Counter + Sink + Chrome Faucet + Stove + Fridge (right/center-right)
  const kitchenGroup = new THREE.Group();
  kitchenGroup.name = "basement-kitchen";
  addBox(THREE, kitchenGroup, 2.1, 0.84, 0.68, cabinetMat, 1.15, -1.76, -2.1, 0, 0, 0, "kitchen-cabinets");
  addBox(THREE, kitchenGroup, 2.16, 0.07, 0.72, woodOakMat, 1.15, -1.3, -2.1, 0, 0, 0, "kitchen-countertop");
  for (let k = 0; k < 3; k++) {
    addCyl(THREE, kitchenGroup, 0.024, 0.024, 0.03, 8, brassMat, 0.55 + k * 0.6, -1.65, -1.75, Math.PI / 2, 0, 0);
  }
  // Stainless sink & curved chrome faucet
  addBox(THREE, kitchenGroup, 0.52, 0.04, 0.42, chromeMat, 0.82, -1.25, -2.08, 0, 0, 0, "kitchen-sink");
  addCyl(THREE, kitchenGroup, 0.02, 0.02, 0.22, 8, chromeMat, 0.82, -1.14, -2.24, 0, 0, 0, "kitchen-faucet");
  addBox(THREE, kitchenGroup, 0.035, 0.035, 0.14, chromeMat, 0.82, -1.04, -2.18);
  // Stove & pot
  addBox(THREE, kitchenGroup, 0.62, 0.04, 0.46, slateDarkMat, 1.72, -1.25, -2.08, 0, 0, 0, "kitchen-stove");
  addCyl(THREE, kitchenGroup, 0.12, 0.11, 0.14, 12, chromeMat, 1.65, -1.16, -2.06);
  // Fridge on far right
  addBox(THREE, kitchenGroup, 0.72, 1.56, 0.68, slateLightMat, 2.62, -1.4, -2.08, 0, 0, 0, "kitchen-fridge");
  addBox(THREE, kitchenGroup, 0.03, 0.45, 0.04, chromeMat, 2.34, -1.15, -1.73);
  addBox(THREE, kitchenGroup, 0.03, 0.65, 0.04, chromeMat, 2.34, -1.65, -1.73);
  // Wall shelf with colorful plates & hanging pans
  addBox(THREE, kitchenGroup, 1.35, 0.05, 0.26, woodBeamMat, 1.25, -0.58, -2.32, 0, 0, 0, "kitchen-wall-shelf");
  for (let p = 0; p < 4; p++) {
    const pMat = new THREE.MeshStandardMaterial({ color: shelfCols[p], roughness: 0.45 });
    addCyl(THREE, kitchenGroup, 0.11, 0.11, 0.025, 12, pMat, 0.75 + p * 0.28, -0.45, -2.32, 0.3, 0, 0, `kitchen-plate-${p}`);
  }
  for (const px of [0.9, 1.4]) {
    addCyl(THREE, kitchenGroup, 0.11, 0.1, 0.03, 12, slateDarkMat, px, -0.82, -2.32, Math.PI / 2, 0, 0, "kitchen-hanging-pan");
    addBox(THREE, kitchenGroup, 0.025, 0.18, 0.02, brassMat, px, -0.68, -2.32);
  }
  zone1.add(kitchenGroup);

  // Theme-Matched Utility Node on left side of basement (x = -1.65, z = -2.32)
  const utilityGroup = new THREE.Group();
  utilityGroup.name = "basement-utility-panel";
  if (theme === "power_grid") {
    addBox(THREE, utilityGroup, 0.76, 0.92, 0.16, slateDarkMat, -1.65, -1.05, -2.34, 0, 0, 0, "home-breaker-panel");
    addBox(THREE, utilityGroup, 0.1, 0.42, 0.04, lampGlowMat, -1.42, -1.05, -2.25);
    // Internal brass conduit rising from breaker up to roof weatherhead mast
    addBox(THREE, utilityGroup, 1.32, 0.06, 0.06, brassMat, -2.31, -1.05, -2.38, 0, 0, 0, "home-breaker-conduit");
    addCyl(THREE, utilityGroup, 0.035, 0.035, 4.05, 8, brassMat, -2.95, 0.92, -2.42, 0, 0, 0, "home-power-riser");
    // Weatherhead mast on roof edge receiving drop cable from step-down pole
    addCyl(THREE, utilityGroup, 0.045, 0.045, 0.55, 8, slateDarkMat, -2.95, 2.95, -2.55, 0, 0, 0, "home-weatherhead-mast");
  } else if (theme === "water_supply") {
    const pipeBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.3 });
    addBox(THREE, utilityGroup, 0.68, 0.78, 0.22, pipeBlueMat, -1.65, -1.2, -2.32, 0, 0, 0, "home-water-manifold");
    addCyl(THREE, utilityGroup, 0.14, 0.14, 0.04, 12, roofRedMat, -1.65, -1.2, -2.18, Math.PI / 2, 0, 0, "home-shutoff-wheel");
    // Pipe from outside wall port into kitchen sink plumbing
    addTubeCurve(THREE, utilityGroup, [[-3.18, -1.25, -2.35], [-1.65, -1.25, -2.35], [0.82, -1.45, -2.24]], 0.045, pipeBlueMat, "home-water-plumbing");
  } else if (theme === "internet_network") {
    const fiberMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x22d3ee, emissiveIntensity: 1.9, roughness: 0.25 });
    addBox(THREE, utilityGroup, 0.58, 0.42, 0.14, slateDarkMat, -1.65, -1.1, -2.34, 0, 0, 0, "home-fiber-ont");
    addBox(THREE, utilityGroup, 0.42, 0.1, 0.24, slateDarkMat, -1.65, -1.42, -2.24, 0, 0, 0, "home-wifi-router");
    addCyl(THREE, utilityGroup, 0.015, 0.015, 0.24, 6, slateDarkMat, -1.8, -1.26, -2.28, 0, 0, 0.18);
    addCyl(THREE, utilityGroup, 0.015, 0.015, 0.24, 6, slateDarkMat, -1.5, -1.26, -2.28, 0, 0, -0.18);
    addBox(THREE, utilityGroup, 0.3, 0.04, 0.04, fiberMat, -1.65, -1.42, -2.11);
    addTubeCurve(THREE, utilityGroup, [[-3.18, -1.15, -2.34], [-1.65, -1.15, -2.34]], 0.028, fiberMat, "home-fiber-patch", true);
  } else {
    addBox(THREE, utilityGroup, 0.9, 0.45, 0.44, woodOakMat, -1.65, -1.94, -2.18, 0, 0, 0, "basement-bench");
    addCyl(THREE, utilityGroup, 0.035, 0.035, 1.3, 8, woodBeamMat, -2.35, -1.52, -2.2);
  }
  zone1.add(utilityGroup);

  // Pitched Red-Tile Gable Roof + Cutaway Rafters + Chimney (y: 2.8 .. 4.35)
  const slopeLen = 4.05;
  const slopeAngle = 0.44;
  addBox(THREE, zone1, slopeLen, 0.18, 4.4, roofRedMat, -1.78, 3.62, -0.45, 0, 0, slopeAngle, "house-roof-left");
  addBox(THREE, zone1, slopeLen, 0.18, 4.4, roofRedMat, 1.78, 3.62, -0.45, 0, 0, -slopeAngle, "house-roof-right");
  addBox(THREE, zone1, 0.28, 0.28, 4.5, woodBeamMat, 0, 4.4, -0.45, 0, 0, 0, "house-roof-ridge");
  for (let rx = -2.4; rx <= 2.4; rx += 1.2) {
    const ry = 4.25 - Math.abs(rx) * 0.44;
    addBox(THREE, zone1, 0.12, 0.16, 4.1, woodBeamMat, rx, ry, -0.45);
  }
  addBox(THREE, zone1, 0.48, 1.1, 0.48, roofRedMat, 2.05, 4.1, -1.5, 0, 0, 0, "house-chimney");

  // Exterior Front Yard: Grass Lawn Apron, White Picket Fence, Stepping Stones, Flowers & Shrubs
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x4ca64c, roughness: 0.88, metalness: 0.02 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82 });
  const flowerColors = [0xf43f5e, 0xfacc15, 0xec4899, 0xa855f7];

  addBox(THREE, zone1, 26, 0.28, 8.4, grassMat, 0, -2.38, -0.5, 0, 0, 0, "house-lawn-apron");
  // Left & Right White Picket Fences
  for (const sideDir of [-1, 1]) {
    addBox(THREE, zone1, 3.4, 0.06, 0.05, whiteMat, sideDir * 4.85, -1.85, 1.95);
    addBox(THREE, zone1, 3.4, 0.06, 0.05, whiteMat, sideDir * 4.85, -1.62, 1.95);
    for (let p = 0; p < 7; p++) {
      addBox(THREE, zone1, 0.1, 0.62, 0.06, whiteMat, sideDir * (3.35 + p * 0.5), -1.9, 1.95, 0, 0, 0, "yard-picket");
    }
    // Shrubs & wildflowers along front yard
    for (let f = 0; f < 4; f++) {
      const fx = sideDir * (3.75 + f * 0.72);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), shrubMat);
      bush.position.set(fx, -2.05, 1.45);
      zone1.add(bush);
      const flMat = new THREE.MeshStandardMaterial({ color: flowerColors[f % flowerColors.length], roughness: 0.6 });
      const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), flMat);
      blossom.position.set(fx, -1.84, 1.52);
      zone1.add(blossom);
    }
  }
  // Stepping stones in front yard
  for (let s = 0; s < 4; s++) {
    addCyl(THREE, zone1, 0.26, 0.28, 0.04, 10, stoneMat, -0.45 + s * 0.35, -2.21, 2.15 + s * 0.45, 0, 0, 0, "yard-stepping-stone");
  }

  root.add(zone1);
  return zone1;
}

/* ============================================================================
 *  SHARED NATURAL BACKDROP HELPERS (HILLS, COTTAGES, TREES, MOUNTAINS, CLOUDS)
 * ============================================================================ */

function addRollingHillsAndCottages(THREE, zone2, { includeRiver = true } = {}) {
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x4ca64c, roughness: 0.9, metalness: 0.02 });
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x3b8c4e, roughness: 0.92, metalness: 0.02 });
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xd6b382, roughness: 0.92, metalness: 0.02 });
  const riverMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.18,
  });
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, metalness: 0.05 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3e20, roughness: 0.9 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x1e6f3d, roughness: 0.85 });
  const cottageWallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.82 });
  const cottageRoofColors = [0xd94336, 0x2563eb, 0xea580c, 0x0d9488];
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe082,
    emissive: 0xffb703,
    emissiveIntensity: 1.65,
    roughness: 0.3,
  });

  addBox(THREE, zone2, 54, 0.4, 28, grassMat, 0, -2.5, -16, 0, 0, 0, "valley-floor");
  for (let i = 0; i < 6; i++) {
    const zPos = -7 - i * 3.8;
    const hL = new THREE.Mesh(new THREE.ConeGeometry(5.5, 4.8 + (i % 2) * 1.4, 7), hillMat);
    hL.position.set(-14.0 - (i % 2) * 1.5, -0.4, zPos);
    const hR = new THREE.Mesh(new THREE.ConeGeometry(5.8, 5.2 + ((i + 1) % 2) * 1.6, 7), hillMat);
    hR.position.set(14.0 + (i % 2) * 1.5, -0.2, zPos);
    zone2.add(hL, hR);
  }

  if (includeRiver) {
    const riverSegs = [
      [-4.6, -5.5, 0.1],
      [-5.1, -10.5, 0.14],
      [-5.3, -15.5, -0.06],
      [-4.6, -20.5, -0.14],
      [-3.9, -25.0, 0.0],
    ];
    for (let i = 0; i < riverSegs.length; i++) {
      const [rx, rz, rotY] = riverSegs[i];
      addBox(THREE, zone2, 2.7, 0.1, 5.6, bankMat, rx, -2.34, rz, 0, rotY, 0);
      addBox(THREE, zone2, 2.1, 0.12, 5.6, riverMat, rx, -2.3, rz, 0, rotY, 0, `valley-river-${i}`);
    }
  }

  // Winding dirt path
  for (let i = 0; i < 5; i++) {
    const px = 1.6 + Math.sin(i * 0.9) * 1.1;
    const pz = -5.2 - i * 4.4;
    addBox(THREE, zone2, 1.35, 0.06, 4.8, pathMat, px, -2.28, pz, 0, Math.cos(i) * 0.2, 0, `valley-path-${i}`);
  }

  // Cottages
  const cottages = [
    [6.4, -8.2, -0.35, 0],
    [-8.4, -11.5, 0.4, 1],
    [7.2, -14.8, -0.2, 2],
    [-8.1, -18.5, 0.32, 3],
    [6.0, -20.8, -0.45, 0],
  ];
  for (let idx = 0; idx < cottages.length; idx++) {
    const [cx, cz, ry, rIdx] = cottages[idx];
    const cGroup = new THREE.Group();
    cGroup.name = `valley-cottage-${idx}`;
    cGroup.position.set(cx, -2.3, cz);
    cGroup.rotation.y = ry;
    addBox(THREE, cGroup, 1.9, 1.35, 1.6, cottageWallMat, 0, 0.675, 0);
    const roofMat = new THREE.MeshStandardMaterial({ color: cottageRoofColors[rIdx], roughness: 0.65 });
    addBox(THREE, cGroup, 1.35, 0.16, 1.85, roofMat, -0.52, 1.65, 0, 0, 0, 0.55);
    addBox(THREE, cGroup, 1.35, 0.16, 1.85, roofMat, 0.52, 1.65, 0, 0, 0, -0.55);
    addBox(THREE, cGroup, 0.36, 0.36, 0.08, winGlowMat, -0.42, 0.75, 0.81);
    addBox(THREE, cGroup, 0.36, 0.36, 0.08, winGlowMat, 0.42, 0.75, 0.81);
    zone2.add(cGroup);
  }

  // Pine trees
  const treeCoords = [
    [-7.2, -6.5], [-9.4, -8.5], [4.6, -6.4], [8.9, -10.8],
    [-7.4, -14.6], [4.5, -12.4], [8.6, -17.6], [-9.6, -21.5], [4.4, -18.5],
  ];
  for (let i = 0; i < treeCoords.length; i++) {
    const [tx, tz] = treeCoords[i];
    const sc = 0.85 + (i % 3) * 0.24;
    addCyl(THREE, zone2, 0.12 * sc, 0.16 * sc, 0.9 * sc, 7, trunkMat, tx, -2.3 + 0.45 * sc, tz);
    for (let tier = 0; tier < 3; tier++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry((0.85 - tier * 0.18) * sc, 1.2 * sc, 7), pineMat);
      cone.position.set(tx, -2.3 + (1.1 + tier * 0.65) * sc, tz);
      cone.castShadow = true;
      zone2.add(cone);
    }
  }
}

function addAlpineMountainsAndClouds(THREE, zone3) {
  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x3b556e, roughness: 0.92 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  const peaks = [
    [-16, -44, 11, 21],
    [-6, -47, 13, 25],
    [5, -45, 12, 23],
    [16, -43, 10.5, 19],
    [0, -52, 15, 28],
  ];
  for (let i = 0; i < peaks.length; i++) {
    const [mx, mz, rad, h] = peaks[i];
    const baseCone = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 7), mountainMat);
    baseCone.position.set(mx, h * 0.5 - 2.4, mz);
    baseCone.name = `alpine-peak-${i}`;
    zone3.add(baseCone);

    const snowH = h * 0.36;
    const snowCap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.37, snowH, 7), snowMat);
    snowCap.position.set(mx, h - snowH * 0.5 - 2.35, mz);
    zone3.add(snowCap);
  }

  const cloudSpots = [
    [-11, 13.5, -35],
    [-2, 15.2, -39],
    [9, 13.0, -34],
  ];
  for (let ci = 0; ci < cloudSpots.length; ci++) {
    const [cx, cy, cz] = cloudSpots[ci];
    const cGrp = new THREE.Group();
    cGrp.name = `macro-cloud-${ci}`;
    cGrp.position.set(cx, cy, cz);
    for (const [ox, oy, r] of [[-1.3, 0, 1.05], [0, 0.45, 1.35], [1.4, -0.05, 1.0]]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat);
      puff.position.set(ox, oy, 0);
      markNoInkNode(puff);
      cGrp.add(puff);
    }
    zone3.add(cGrp);
  }
}

/* ============================================================================
 *  THEME 1: POWER GRID (Dam + Powerhouse Generator -> Step-Up Booster ->
 *           3 Towers w/ Insulators -> Step-Down Pole Box -> House Mast)
 * ============================================================================ */

function buildPowerGridZones(THREE, root) {
  const zone2 = new THREE.Group();
  zone2.name = "macro-zone-valley-midground";
  addRollingHillsAndCottages(THREE, zone2, { includeRiver: true });

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.65 });
  const woodPoleMat = new THREE.MeshStandardMaterial({ color: 0x6b3e20, roughness: 0.8 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.65,
    roughness: 0.2,
  });
  const boosterGreenMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.42, metalness: 0.4 });
  const ceramicWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1 });
  const greyBoxMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.45, metalness: 0.55 });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xe07a24,
    emissive: 0xff8c1a,
    emissiveIntensity: 1.7,
    roughness: 0.25,
    metalness: 0.78,
  });
  const lightningTex = makeLightningSignTexture(THREE);
  const signMat = new THREE.MeshStandardMaterial({
    color: lightningTex ? 0xffffff : 0xfacc15,
    map: lightningTex || undefined,
    roughness: 0.4,
  });

  // Step-Up Booster Transformer beside powerhouse (x = 4.2, z = -23.4)
  const booster = new THREE.Group();
  booster.name = "powergrid-stepup-booster";
  booster.position.set(4.2, -2.3, -23.4);
  addBox(THREE, booster, 2.0, 1.5, 1.5, boosterGreenMat, 0, 0.75, 0, 0, 0, 0, "stepup-tank");
  for (const fx of [-0.7, -0.35, 0, 0.35, 0.7]) {
    addBox(THREE, booster, 0.08, 1.25, 1.64, steelMat, fx, 0.72, 0);
  }
  for (const cx of [-0.55, 0, 0.55]) {
    addCyl(THREE, booster, 0.11, 0.15, 0.65, 10, ceramicWhiteMat, cx, 1.82, 0, 0, 0, 0, "stepup-bushing");
    addCyl(THREE, booster, 0.2, 0.2, 0.14, 12, copperMat, cx, 1.52, 0);
  }
  zone2.add(booster);

  // 3 Steel Lattice Transmission Towers with Cyan Glass Insulator Strings
  const towerPositions = [
    [-1.4, -2.3, -8.8],
    [0.8, -2.3, -14.8],
    [0.4, -2.3, -20.5],
  ];
  const towerAnchors = [];
  for (let ti = 0; ti < towerPositions.length; ti++) {
    const [tx, ty, tz] = towerPositions[ti];
    const tGroup = new THREE.Group();
    tGroup.name = `transmission-tower-${ti}`;
    tGroup.position.set(tx, ty, tz);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = addCyl(THREE, tGroup, 0.045, 0.085, 5.4, 6, steelMat, sx * 0.34, 2.7, sz * 0.34);
        leg.rotation.z = sx * 0.075;
        leg.rotation.x = -sz * 0.075;
      }
    }
    for (const cy of [1.4, 2.7, 3.9, 4.9]) {
      const w = lerp(0.88, 0.42, cy / 5.4);
      addBox(THREE, tGroup, w, 0.06, w, steelMat, 0, cy, 0);
    }
    addBox(THREE, tGroup, 2.3, 0.1, 0.14, steelMat, 0, 4.2, 0);
    addBox(THREE, tGroup, 1.75, 0.1, 0.14, steelMat, 0, 5.05, 0);
    // Cyan glass insulator disc strings hanging from crossarms
    for (const ix of [-0.95, 0.95]) {
      addCyl(THREE, tGroup, 0.07, 0.07, 0.34, 10, insulatorMat, ix, 4.02, 0, 0, 0, 0, "tower-insulator");
    }
    addCyl(THREE, tGroup, 0.06, 0.06, 0.3, 10, insulatorMat, 0, 4.88, 0, 0, 0, 0, "tower-insulator-top");
    zone2.add(tGroup);

    towerAnchors.push([
      [tx - 0.95, ty + 3.86, tz],
      [tx + 0.95, ty + 3.86, tz],
      [tx, ty + 4.74, tz],
    ]);
  }

  // Step-Down Grey Box Transformer on Wooden Pole right outside the house (x = -3.4, z = -4.2)
  const poleGroup = new THREE.Group();
  poleGroup.name = "powergrid-stepdown-transformer";
  poleGroup.position.set(-3.4, -2.3, -4.2);
  addCyl(THREE, poleGroup, 0.12, 0.16, 5.4, 10, woodPoleMat, 0, 2.7, 0, 0, 0, 0, "stepdown-pole");
  addBox(THREE, poleGroup, 1.4, 0.1, 0.12, woodPoleMat, 0, 5.0, 0);
  // Grey Box Transformer with yellow lightning sign
  addBox(THREE, poleGroup, 0.72, 0.88, 0.62, greyBoxMat, 0.15, 3.85, 0.25, 0, 0, 0, "stepdown-grey-box");
  addBox(THREE, poleGroup, 0.42, 0.42, 0.03, signMat, 0.15, 3.88, 0.57, 0, 0, 0, "stepdown-lightning-sign");
  addCyl(THREE, poleGroup, 0.05, 0.06, 0.25, 8, ceramicWhiteMat, -0.05, 4.4, 0.25);
  addCyl(THREE, poleGroup, 0.05, 0.06, 0.25, 8, ceramicWhiteMat, 0.35, 4.4, 0.25);
  zone2.add(poleGroup);

  const boosterAnchors = [
    [3.65, -0.18, -23.4],
    [4.75, -0.18, -23.4],
    [4.2, -0.18, -23.4],
  ];
  const powerhouseOutAnchors = [
    [1.1, 0.72, -24.25],
    [1.9, 0.72, -24.25],
    [1.5, 0.72, -24.25],
  ];
  const stepDownInAnchors = [
    [-3.95, 2.7, -4.2],
    [-2.85, 2.7, -4.2],
    [-3.4, 2.75, -4.2],
  ];

  // Causal chain cables: Powerhouse -> Step-Up Booster -> Tower 2 -> Tower 1 -> Tower 0 -> Step-Down Pole -> House Mast
  const chain = [powerhouseOutAnchors, boosterAnchors, towerAnchors[2], towerAnchors[1], towerAnchors[0], stepDownInAnchors];
  for (let c = 0; c < chain.length - 1; c++) {
    for (let k = 0; k < 3; k++) {
      addSaggingCable(THREE, zone2, chain[c][k], chain[c + 1][k], 0.42, 0.025, cableMat);
    }
  }
  // Drop cable from Step-Down Grey Box secondary bushing directly into house rooftop weatherhead mast (-2.95, 3.15, -2.55)
  addSaggingCable(THREE, zone2, [-3.05, 2.08, -3.95], [-2.95, 3.15, -2.55], 0.18, 0.028, cableMat, "powergrid-drop-cable");

  root.add(zone2);

  // Zone 3: Hydro Dam + Open-Front Powerhouse with Visible Spinning Generator Wheel + Mountains
  const zone3 = new THREE.Group();
  zone3.name = "macro-zone-hydro-dam";
  const damConcreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82, metalness: 0.08 });
  const damDarkMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78, metalness: 0.18 });
  const reservoirMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, emissive: 0x0284c7, emissiveIntensity: 0.4, roughness: 0.2 });
  const waterfallMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 1.85, roughness: 0.18 });
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xf0f9ff, emissive: 0xe0f2fe, emissiveIntensity: 1.75, transparent: true, opacity: 0.78, depthWrite: false });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
  const redRimMat = new THREE.MeshStandardMaterial({ color: 0xe03e36, roughness: 0.4 });

  addBox(THREE, zone3, 30, 10.6, 3.4, damConcreteMat, 0, 2.9, -28.5, 0, 0, 0, "hydro-dam-wall");
  for (let bx = -11; bx <= 11; bx += 3.6) {
    addBox(THREE, zone3, 0.9, 10.2, 2.2, damDarkMat, bx, 2.7, -26.8, -0.22, 0, 0);
  }
  addBox(THREE, zone3, 30.6, 0.55, 4.2, damDarkMat, 0, 8.2, -28.5, 0, 0, 0, "hydro-dam-crest");
  addBox(THREE, zone3, 34, 0.5, 16, reservoirMat, 0, 6.4, -37.5, 0, 0, 0, "hydro-reservoir");

  addBox(THREE, zone3, 4.2, 10.0, 1.6, waterfallMat, -3.8, 2.6, -26.3, -0.24, 0, 0, "hydro-waterfall");
  addBox(THREE, zone3, 2.8, 9.6, 0.9, foamMat, -3.8, 2.5, -25.7, -0.24, 0, 0, "hydro-waterfall-foam");
  for (const [fx, fz, fr] of [[-3.8, -25.2, 1.9], [-4.5, -24.5, 1.3], [-3.1, -24.4, 1.2]]) {
    const splash = new THREE.Mesh(new THREE.CylinderGeometry(fr, fr * 1.15, 0.25, 16), foamMat);
    splash.position.set(fx, -2.18, fz);
    markNoInkNode(splash);
    zone3.add(splash);
  }

  // Open-front Powerhouse Shed with visible 3D Generator Wheel inside!
  const ph = new THREE.Group();
  ph.name = "hydro-powerhouse";
  ph.position.set(1.5, -2.3, -25.4);
  addBox(THREE, ph, 3.8, 0.2, 2.8, damDarkMat, 0, 0.1, 0);
  addBox(THREE, ph, 3.8, 2.6, 0.2, damDarkMat, 0, 1.4, -1.25);
  addBox(THREE, ph, 0.25, 2.6, 2.6, damDarkMat, -1.78, 1.4, 0);
  addBox(THREE, ph, 0.25, 2.6, 2.6, damDarkMat, 1.78, 1.4, 0);
  addBox(THREE, ph, 3.9, 0.22, 2.9, hazardMat, 0, 2.75, 0);
  // Rooftop output bushings connecting powerhouse generator -> Step-Up Booster cables
  for (const bx of [-0.4, 0, 0.4]) {
    addCyl(THREE, ph, 0.06, 0.08, 0.34, 8, ceramicWhiteMat, bx, 2.98, 1.15, 0, 0, 0, "powerhouse-roof-bushing");
  }
  // Visible 3D generator wheel & glowing copper coils inside open powerhouse
  const genWheel = new THREE.Group();
  genWheel.name = "powerhouse-generator-wheel";
  genWheel.position.set(0, 1.35, 0.2);
  addCyl(THREE, genWheel, 0.85, 0.85, 0.35, 18, redRimMat, 0, 0, 0, Math.PI / 2, 0, 0, "powerhouse-gen-rim");
  addCyl(THREE, genWheel, 0.55, 0.55, 0.42, 14, copperMat, 0, 0, 0, Math.PI / 2, 0, 0, "powerhouse-gen-coils");
  addCyl(THREE, genWheel, 0.18, 0.18, 0.6, 12, ceramicWhiteMat, 0, 0, 0, Math.PI / 2, 0, 0, "powerhouse-gen-hub");
  ph.add(genWheel);
  zone3.add(ph);

  addCyl(THREE, zone3, 0.45, 0.45, 6.2, 12, damConcreteMat, 1.5, 1.7, -26.4, -0.68, 0, 0, "hydro-penstock");
  addAlpineMountainsAndClouds(THREE, zone3);
  root.add(zone3);
}

/* ============================================================================
 *  THEME 2: WATER SUPPLY (Reservoir -> Treatment Plant -> Elevated Water Tower
 *           + Blue Main Pipeline -> Water Meter Box -> Kitchen Utility; ZERO towers!)
 * ============================================================================ */

function buildWaterSupplyZones(THREE, root) {
  const zone2 = new THREE.Group();
  zone2.name = "macro-zone-valley-midground";
  addRollingHillsAndCottages(THREE, zone2, { includeRiver: true });

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.5 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78 });
  const pipeBlueMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.32,
    metalness: 0.35,
  });
  const waterGlowMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.7,
    roughness: 0.2,
  });
  const redValveMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });

  // Elevated Blue Water Tower in valley midground (x = -1.6, z = -12.5)
  const tower = new THREE.Group();
  tower.name = "water-elevated-tower";
  tower.position.set(-1.6, -2.3, -12.5);
  for (const [lx, lz] of [[-0.65, -0.65], [0.65, -0.65], [-0.65, 0.65], [0.65, 0.65]]) {
    addCyl(THREE, tower, 0.08, 0.11, 4.2, 8, steelMat, lx, 2.1, lz);
  }
  addBox(THREE, tower, 1.4, 0.08, 1.4, steelMat, 0, 2.1, 0);
  addCyl(THREE, tower, 0.16, 0.16, 4.0, 12, pipeBlueMat, 0, 2.0, 0, 0, 0, 0, "water-tower-riser");
  addCyl(THREE, tower, 1.25, 1.2, 1.75, 20, pipeBlueMat, 0, 4.95, 0, 0, 0, 0, "water-tower-tank");
  addCyl(THREE, tower, 1.3, 1.3, 0.24, 20, steelMat, 0, 4.95, 0);
  const coneRoof = new THREE.Mesh(new THREE.ConeGeometry(1.32, 0.75, 20), pipeBlueMat);
  coneRoof.position.set(0, 6.2, 0);
  tower.add(coneRoof);
  zone2.add(tower);

  // Blue Water Meter Box outside house (x = -3.6, z = -3.8)
  const meter = new THREE.Group();
  meter.name = "water-meter-box";
  meter.position.set(-3.6, -2.3, -3.8);
  addBox(THREE, meter, 0.75, 0.2, 0.75, concreteMat, 0, 0.1, 0);
  addBox(THREE, meter, 0.56, 0.62, 0.46, pipeBlueMat, 0, 0.5, 0, 0, 0, 0, "water-meter-body");
  addCyl(THREE, meter, 0.15, 0.15, 0.08, 14, steelMat, 0, 0.56, 0.24, Math.PI / 2, 0, 0);
  addCyl(THREE, meter, 0.12, 0.12, 0.04, 12, redValveMat, 0.34, 0.5, 0, 0, 0, Math.PI / 2);
  zone2.add(meter);

  // Continuous Blue Main Pipeline: Treatment Plant -> Elevated Water Tower -> Water Meter -> Home Kitchen Wall Port
  addTubeCurve(
    THREE,
    zone2,
    [[1.6, -1.75, -21.8], [0.4, -1.85, -17.5], [-1.6, -1.85, -12.5], [-2.5, -1.85, -8.0], [-3.6, -1.85, -3.8], [-3.18, -1.25, -2.35]],
    0.13,
    pipeBlueMat,
    "water-main-pipeline"
  );
  root.add(zone2);

  // Zone 3: Reservoir Dam + Water Treatment & Filtration Plant + Mountains
  const zone3 = new THREE.Group();
  zone3.name = "macro-zone-water-treatment";
  addBox(THREE, zone3, 28, 8.6, 3.2, concreteMat, 0, 1.9, -29.5, 0, 0, 0, "water-reservoir-dam");
  addBox(THREE, zone3, 32, 0.5, 14, waterGlowMat, 0, 4.8, -37.0, 0, 0, 0, "water-reservoir-pool");

  // Water Treatment & Filtration Plant (settling tanks + pump house)
  const plant = new THREE.Group();
  plant.name = "water-treatment-plant";
  plant.position.set(1.6, -2.3, -23.5);
  for (const tx of [-1.2, 1.2]) {
    addCyl(THREE, plant, 1.05, 1.05, 1.35, 18, concreteMat, tx, 0.68, 0, 0, 0, 0, "treatment-clarifier-tank");
    addCyl(THREE, plant, 0.92, 0.92, 0.18, 16, waterGlowMat, tx, 1.32, 0);
    addBox(THREE, plant, 1.95, 0.12, 0.16, steelMat, tx, 1.46, 0);
  }
  addBox(THREE, plant, 2.2, 1.6, 1.8, steelMat, 0, 0.8, 2.2, 0, 0, 0, "treatment-pump-house");
  addBox(THREE, plant, 2.3, 0.2, 1.9, pipeBlueMat, 0, 1.68, 2.2);
  zone3.add(plant);

  // Raw water intake pipe from dam to treatment plant
  addTubeCurve(THREE, zone3, [[1.6, 1.2, -28.0], [1.6, -1.2, -23.5]], 0.22, pipeBlueMat, "water-intake-pipe");

  addAlpineMountainsAndClouds(THREE, zone3);
  root.add(zone3);
}

/* ============================================================================
 *  THEME 3: INTERNET NETWORK (Glass Data Center -> Glowing Cyan Fiber Conduit
 *           -> Street Telecom Cabinet + Relay Mast -> Home Fiber Terminal; ZERO dam/towers!)
 * ============================================================================ */

function buildInternetNetworkZones(THREE, root) {
  const zone2 = new THREE.Group();
  zone2.name = "macro-zone-valley-midground";
  addRollingHillsAndCottages(THREE, zone2, { includeRiver: false });

  const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.5 });
  const whiteMastMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.25 });
  const fiberMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });
  const fiberSheathMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.9,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const ledGreenMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 2.0 });

  // Paved town road down the valley center-left
  addBox(THREE, zone2, 3.2, 0.08, 26, roadMat, -2.2, -2.26, -15, 0, 0, 0, "internet-town-road");

  // Street Telecom Cabinet + Cellular Relay Mast (NOT a power tower)
  const telecom = new THREE.Group();
  telecom.name = "internet-telecom-cabinet";
  telecom.position.set(2.4, -2.3, -11.8);
  addBox(THREE, telecom, 0.9, 1.3, 0.65, cabinetMat, 0, 0.65, 0, 0, 0, 0, "telecom-cabinet-body");
  addBox(THREE, telecom, 0.55, 0.08, 0.04, fiberMat, 0, 1.05, 0.34);
  addBox(THREE, telecom, 0.55, 0.08, 0.04, ledGreenMat, 0, 0.88, 0.34);
  // Cellular relay mast beside cabinet
  addCyl(THREE, telecom, 0.12, 0.2, 5.2, 12, whiteMastMat, 1.15, 2.6, 0, 0, 0, 0, "internet-relay-mast");
  for (let a = 0; a < 3; a++) {
    const ang = (a / 3) * Math.PI * 2;
    addBox(THREE, telecom, 0.16, 0.72, 0.09, whiteMastMat, 1.15 + Math.sin(ang) * 0.26, 4.85, Math.cos(ang) * 0.26, 0, ang, 0, "relay-sector-antenna");
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), fiberMat);
  beacon.position.set(1.15, 5.35, 0);
  markNoInkNode(beacon);
  telecom.add(beacon);
  zone2.add(telecom);

  // Home Fiber Terminal Box outside the house (x = -3.55, z = -3.8)
  const homeTerm = new THREE.Group();
  homeTerm.name = "internet-fiber-terminal";
  homeTerm.position.set(-3.55, -2.3, -3.8);
  addBox(THREE, homeTerm, 0.52, 0.72, 0.38, cabinetMat, 0, 0.65, 0, 0, 0, 0, "fiber-terminal-box");
  addCyl(THREE, homeTerm, 0.07, 0.07, 0.6, 8, cabinetMat, 0, 0.3, 0);
  addBox(THREE, homeTerm, 0.3, 0.08, 0.04, fiberMat, 0, 0.78, 0.2);
  zone2.add(homeTerm);

  // Glowing Cyan Fiber-Optic Conduit running from Data Center -> Telecom Cabinet -> Home Terminal -> Home ONT
  const fiberPts = [
    [0, -1.9, -24.5],
    [1.2, -1.95, -18.5],
    [2.4, -1.95, -11.8],
    [-0.6, -1.95, -7.2],
    [-3.55, -1.65, -3.8],
    [-3.18, -1.15, -2.34],
  ];
  addTubeCurve(THREE, zone2, fiberPts, 0.07, fiberMat, "internet-fiber-conduit");
  addTubeCurve(THREE, zone2, fiberPts, 0.15, fiberSheathMat, "internet-fiber-sheath", true);

  root.add(zone2);

  // Zone 3: Glass-Front Data Center with Glowing Server Racks + Mountains (ZERO hydro dam!)
  const zone3 = new THREE.Group();
  zone3.name = "macro-zone-data-center";

  const dcGroup = new THREE.Group();
  dcGroup.name = "internet-data-center";
  dcGroup.position.set(0, -2.3, -28.0);
  const dcBodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.55 });
  const dcGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.36,
    depthWrite: true,
  });
  addBox(THREE, dcGroup, 14, 0.4, 8, dcBodyMat, 0, 0.2, 0);
  addBox(THREE, dcGroup, 13.4, 6.2, 0.4, dcBodyMat, 0, 3.3, -3.6);
  addBox(THREE, dcGroup, 0.5, 6.2, 7.2, dcBodyMat, -6.5, 3.3, 0);
  addBox(THREE, dcGroup, 0.5, 6.2, 7.2, dcBodyMat, 6.5, 3.3, 0);
  addBox(THREE, dcGroup, 13.8, 0.5, 7.6, dcBodyMat, 0, 6.6, 0, 0, 0, 0, "data-center-roof");
  // Glass front facade
  addBox(THREE, dcGroup, 12.5, 5.8, 0.12, dcGlassMat, 0, 3.3, 3.4, 0, 0, 0, "data-center-glass-front");
  // Glowing LED Server Racks visible behind glass
  for (let r = -4; r <= 4; r += 2) {
    addBox(THREE, dcGroup, 1.3, 4.6, 1.2, roadMat, r * 1.15, 2.7, 0.5, 0, 0, 0, `server-rack-${r + 4}`);
    for (let row = 0; row < 4; row++) {
      const stripMat = row % 2 === 0 ? fiberMat : ledGreenMat;
      addBox(THREE, dcGroup, 1.05, 0.14, 0.08, stripMat, r * 1.15, 1.2 + row * 1.05, 1.14);
    }
  }
  // Rooftop chillers
  for (const cx of [-3.5, 0, 3.5]) {
    addBox(THREE, dcGroup, 1.8, 0.9, 1.8, cabinetMat, cx, 7.3, 0);
  }
  zone3.add(dcGroup);

  addAlpineMountainsAndClouds(THREE, zone3);
  root.add(zone3);
}

/* ============================================================================
 *  THEME 4: GENERIC TOWN (Clean Valley, Wooden Bridge, Cottages, Mountains)
 * ============================================================================ */

function buildGenericTownZones(THREE, root) {
  const zone2 = new THREE.Group();
  zone2.name = "macro-zone-valley-midground";
  addRollingHillsAndCottages(THREE, zone2, { includeRiver: true });

  const woodBridgeMat = new THREE.MeshStandardMaterial({ color: 0x8c5832, roughness: 0.78 });
  const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
  const lampGlowMat = new THREE.MeshStandardMaterial({ color: 0xffe082, emissive: 0xffb703, emissiveIntensity: 1.8 });

  // Charming wooden bridge over the river (x = -4.9, z = -12.5)
  const bridge = new THREE.Group();
  bridge.name = "generic-wooden-bridge";
  bridge.position.set(-4.9, -2.1, -12.5);
  addBox(THREE, bridge, 3.4, 0.16, 1.4, woodBridgeMat, 0, 0.15, 0);
  addBox(THREE, bridge, 3.4, 0.08, 0.08, woodBridgeMat, 0, 0.75, 0.64);
  addBox(THREE, bridge, 3.4, 0.08, 0.08, woodBridgeMat, 0, 0.75, -0.64);
  for (const bx of [-1.4, 0, 1.4]) {
    addCyl(THREE, bridge, 0.07, 0.08, 0.85, 8, woodBridgeMat, bx, 0.4, 0.64);
    addCyl(THREE, bridge, 0.07, 0.08, 0.85, 8, woodBridgeMat, bx, 0.4, -0.64);
  }
  zone2.add(bridge);

  // Warm town lampposts along dirt path
  for (let i = 0; i < 4; i++) {
    const lx = 2.6 + (i % 2) * 0.7;
    const lz = -7.0 - i * 4.5;
    addCyl(THREE, zone2, 0.04, 0.05, 1.8, 8, lampPostMat, lx, -1.4, lz);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), lampGlowMat);
    bulb.position.set(lx, -0.48, lz);
    markNoInkNode(bulb);
    zone2.add(bulb);
  }
  root.add(zone2);

  const zone3 = new THREE.Group();
  zone3.name = "macro-zone-alpine-horizon";
  addAlpineMountainsAndClouds(THREE, zone3);
  root.add(zone3);
}

/**
 * Populate `root` with the continuous 3-zone cutaway macro-world if `stageName` is in `MACRO_STAGE_NAMES`.
 * Supports `(THREE, stageName, root, opts)` and `(THREE, root, stageName, opts)`.
 * `opts.macroTheme`: "power_grid" | "water_supply" | "internet_network" | "generic_town" (default "generic_town").
 */
export function buildMacroStageGeometry(THREE, stageName, root, opts = {}) {
  let resolvedName = stageName;
  let resolvedRoot = root;
  if (typeof stageName === "object" && stageName !== null && typeof root === "string") {
    resolvedRoot = stageName;
    resolvedName = root;
  }
  if (!MACRO_STAGE_NAMES.includes(resolvedName) || !resolvedRoot) {
    return false;
  }

  const options = opts && typeof opts === "object" ? opts : {};
  const theme = MACRO_THEMES.includes(options.macroTheme) ? options.macroTheme : "generic_town";
  resolvedRoot.userData = resolvedRoot.userData || {};
  resolvedRoot.userData.macroTheme = theme;

  buildCutawayHouseZone(THREE, resolvedRoot, theme);
  if (theme === "power_grid") {
    buildPowerGridZones(THREE, resolvedRoot);
  } else if (theme === "water_supply") {
    buildWaterSupplyZones(THREE, resolvedRoot);
  } else if (theme === "internet_network") {
    buildInternetNetworkZones(THREE, resolvedRoot);
  } else {
    buildGenericTownZones(THREE, resolvedRoot);
  }
  return true;
}

/**
 * Pure deterministic macro camera evaluator returning `{ pos: [x,y,z], target: [x,y,z], fov }`
 * for all 5 macro cameras (`cutaway-interior`, `cutaway-pullout`, `macro-midground`, `macro-landmark`, `macro-overview`).
 */
export function evaluateMacroCamera(cameraType = "cutaway-interior", railCfg = {}, progress = 0, _t = 0, _opts = {}) {
  const ease = smootherstep(progress);
  const originY = railCfg?.subjectOrigin?.[1] ?? 0;

  switch (cameraType) {
    case "cutaway-interior": {
      return {
        pos: [
          +(0.55 - ease * 0.15).toFixed(4),
          +(originY + 1.48).toFixed(4),
          +(4.15 - ease * 0.22).toFixed(4),
        ],
        target: [0, +(originY + 1.08).toFixed(4), 0.25],
        fov: 42,
      };
    }
    case "cutaway-pullout": {
      return {
        pos: [
          +(1.5 + ease * 1.5).toFixed(4),
          +(originY + 3.0 + ease * 2.6).toFixed(4),
          +(8.2 + ease * 5.6).toFixed(4),
        ],
        target: [
          0,
          +(originY + 0.8 - ease * 0.2).toFixed(4),
          +(-0.5 - ease * 2.5).toFixed(4),
        ],
        fov: 48,
      };
    }
    case "macro-midground": {
      return {
        pos: [
          +(2.8 - ease * 1.4).toFixed(4),
          +(8.0 - ease * 0.6).toFixed(4),
          +(-3.2 - ease * 9.6).toFixed(4),
        ],
        target: [
          -0.8,
          +(originY + 1.0).toFixed(4),
          +(-18.0 - ease * 6.0).toFixed(4),
        ],
        fov: 50,
      };
    }
    case "macro-landmark": {
      return {
        pos: [
          +(8.5 - ease * 2.0).toFixed(4),
          +(originY + 9.6 - ease * 0.6).toFixed(4),
          +(-2.5 - ease * 4.5).toFixed(4),
        ],
        target: [
          -1.6,
          +(originY + 5.2).toFixed(4),
          -30.5,
        ],
        fov: +(56 - ease * 2).toFixed(3),
      };
    }
    case "macro-overview": {
      return {
        pos: [
          +(4.5 - ease * 9.0).toFixed(4),
          +(12.5 + ease * 1.5).toFixed(4),
          +(11.0 - ease * 4.0).toFixed(4),
        ],
        target: [0, 1.5, -16.0],
        fov: 50,
      };
    }
    default: {
      const bp = railCfg?.basePos || [0, 1.55, 4.6];
      const bt = railCfg?.baseTarget || [0, 1.1, 0];
      return {
        pos: [bp[0], bp[1], bp[2]],
        target: [bt[0], bt[1], bt[2]],
        fov: Number(railCfg?.fov ?? 44),
      };
    }
  }
}

/**
 * Smooth camera glide interpolation between `prevEndState` and `targetState`.
 * At `progress === 0`, returns `prevEndState` with zero jump (`jump === 0`);
 * at `progress === 1`, settles cleanly onto `targetState`.
 */
export function interpolateCameraGlide(prevEndState, targetState, progress = 0) {
  const targetPos = targetState?.pos || targetState?.position || [0, 1.55, 4.6];
  const targetLook = targetState?.target || [0, 1.1, 0];
  const targetFov = Number(targetState?.fov ?? 44);

  if (!prevEndState) {
    return {
      pos: [...targetPos],
      target: [...targetLook],
      fov: targetFov,
    };
  }

  const prevPos = prevEndState.pos || prevEndState.position || targetPos;
  const prevLook = prevEndState.target || targetLook;
  const prevFov = Number(prevEndState.fov ?? targetFov);
  const returningFromDeepMacro = prevLook[2] < -10 && targetLook[2] > -2;
  const effectiveP = returningFromDeepMacro ? Math.min(1, clamp01(progress) / 0.4) : progress;
  const blend = smootherstep(effectiveP);

  // Smooth vertical clearance arc when gliding over the cutaway house zone so the camera flies OVER the roof
  const crossesHouseZone =
    (prevPos[2] > 1.2 && targetPos[2] < -1.2) ||
    (prevPos[2] < -1.2 && targetPos[2] > 1.2);
  const roofClearanceY = crossesHouseZone ? Math.sin(blend * Math.PI) * 3.8 : 0;

  return {
    pos: [
      +lerp(prevPos[0], targetPos[0], blend).toFixed(6),
      +(lerp(prevPos[1], targetPos[1], blend) + roofClearanceY).toFixed(6),
      +lerp(prevPos[2], targetPos[2], blend).toFixed(6),
    ],
    target: [
      +lerp(prevLook[0], targetLook[0], blend).toFixed(6),
      +lerp(prevLook[1], targetLook[1], blend).toFixed(6),
      +lerp(prevLook[2], targetLook[2], blend).toFixed(6),
    ],
    fov: +lerp(prevFov, targetFov, blend).toFixed(6),
  };
}
