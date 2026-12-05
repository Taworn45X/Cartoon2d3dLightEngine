/**
 * Procedural PBR CanvasTexture Library for `3d-diorama` (Three.js).
 * Generates deterministic, cached tileable bump & micro-variation textures
 * (wood planks, plaster/stucco, woven fabric, asphalt, grass, brushed metal)
 * so 3D stages, props, and characters have rich surface response instead of flat plastic boxes.
 * Safely no-ops in headless Node unit tests where `document` is unavailable.
 */

const texCache = new Map();
const floorColorMaps = new WeakMap();

function seededRand(seed) {
  let s = (Number(seed) || 1) >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Get a cached tileable grayscale bump/roughness CanvasTexture.
 * @param {object} THREE
 * @param {"fabric"|"denim"|"skin"|"wood"|"plaster"|"asphalt"|"grass"|"sand"|"metal"|"tile"} kind
 * @param {number} repeatX
 * @param {number} repeatY
 */
export function getProceduralSurfaceTexture(THREE, kind = "plaster", repeatX = 2, repeatY = 2) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const key = `${kind}|${repeatX}|${repeatY}`;
  if (texCache.has(key)) return texCache.get(key);

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const rand = seededRand(kind.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  if (kind === "wood") {
    // Wood planks with subtle horizontal grain fibers
    for (let y = 0; y < size; y += 2) {
      const v = 115 + Math.floor(Math.sin(y * 0.28) * 14 + (rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 2);
    }
    ctx.strokeStyle = "#3a3a3a";
    ctx.lineWidth = 3;
    for (let py = 0; py < size; py += 64) {
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(size, py);
      const joint = py % 128 === 0 ? 64 : 192;
      ctx.moveTo(joint, py);
      ctx.lineTo(joint, py + 64);
      ctx.stroke();
    }
  } else if (kind === "fabric" || kind === "denim") {
    // Broad folds survive mipmapping in wide shots. Close shots resolve individual yarns.
    const img = ctx.createImageData(size, size);
    const turn = 2 * Math.PI / size;
    for (let y = 0; y < size; y++) {
      const warp = Math.cos(y * turn * 32);
      for (let x = 0; x < size; x++) {
        const weft = Math.cos(x * turn * 32);
        const yarn = kind === "denim" ? Math.cos((x + y) * turn * 32) : warp * weft;
        const fold = Math.cos(y * turn * 2 + 2 * Math.sin(x * turn));
        const v = 148 + 17 * yarn + 16 * fold ** 5 + (rand() - 0.5) * 5;
        const i = (y * size + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (kind === "skin") {
    ctx.fillStyle = "#777";
    for (let i = 0; i < 1200; i++) ctx.fillRect(rand() * size, rand() * size, 1, 1);
  } else if (kind === "tile") {
    ctx.fillStyle = "#d8d8d8";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "#525252";
    ctx.lineWidth = 4;
    for (let i = 0; i <= size; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    }
  } else if (kind === "asphalt" || kind === "grass" || kind === "sand") {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const spread = kind === "asphalt" ? 55 : 40;
    for (let i = 0; i < d.length; i += 4) {
      let v = 128 + (rand() - 0.5) * spread;
      if (kind === "sand") {
        const x = (i / 4) % size, y = Math.floor(i / 4 / size);
        const turn = 2 * Math.PI / size;
        v += 26 * Math.cos(5 * y * turn + Math.sin(x * turn));
      }
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  } else if (kind === "metal") {
    for (let y = 0; y < size; y += 2) {
      const v = 122 + Math.floor((rand() - 0.5) * 26);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 2);
    }
  } else {
    // Plaster / subtle architectural stucco
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, Math.floor(128 + (rand() - 0.5) * 24)));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  texCache.set(key, tex);
  return tex;
}

/**
 * Upgrade a MeshStandardMaterial in-place with a procedural bumpMap (safe no-op if already textured).
 */
export function applyProceduralBump(THREE, material, kind = "plaster", opts = {}) {
  if (!material || material.bumpMap || !material.isMeshStandardMaterial) return material;
  const tex = getProceduralSurfaceTexture(THREE, kind, opts.repeatX ?? 2, opts.repeatY ?? 2);
  if (!tex) return material;
  material.bumpMap = tex;
  material.bumpScale = opts.bumpScale ?? 0.015;
  material.needsUpdate = true;
  return material;
}

// ---------------------------------------------------------------------------
// Thai vernacular COLOR surface maps (cracked asphalt, laterite, paddy mud, คันนา,
// old concrete, rusty zinc, thatch, weathered wood, folding gates, neon puddles,
// light pools, ground mist). Deterministic + cached; returns null in headless Node.
// ---------------------------------------------------------------------------

const thaiCanvasCache = new Map();
const thaiTexCache = new Map();

function rgb(r, g, b, a = 1) {
  return `rgba(${Math.max(0, Math.min(255, r | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))},${a})`;
}

function noiseFill(ctx, size, base, spread, rand, alpha = 1) {
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * spread;
    d[i] = base[0] + n;
    d[i + 1] = base[1] + n;
    d[i + 2] = base[2] + n;
    d[i + 3] = 255 * alpha;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, size, rand, count, color, rMin, rMax) {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = rMin + rand() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    // Draw wrapped copies so the tile stays seamless.
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.restore();
      }
    }
  }
}

function crackLines(ctx, size, rand, count, color, width = 1.6) {
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    let x = rand() * size;
    let y = rand() * size;
    let a = rand() * Math.PI * 2;
    ctx.lineWidth = width * (0.6 + rand() * 0.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 6 + Math.floor(rand() * 10);
    for (let s = 0; s < steps; s++) {
      a += (rand() - 0.5) * 1.1;
      x += Math.cos(a) * (5 + rand() * 9);
      y += Math.sin(a) * (5 + rand() * 9);
      ctx.lineTo(x, y);
      if (rand() < 0.18) {
        // Small branching hairline
        const bx = x, by = y;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (rand() - 0.5) * 18, by + (rand() - 0.5) * 18);
        ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  }
}

const THAI_SURFACE_PAINTERS = {
  asphalt_cracked(ctx, s, rand) {
    noiseFill(ctx, s, [52, 54, 60], 26, rand);
    blotches(ctx, s, rand, 14, "rgba(20,22,28,0.55)", 18, 60); // wet dark stains
    blotches(ctx, s, rand, 8, "rgba(110,104,96,0.25)", 10, 34); // dusty worn patches
    // Rectangular patch repairs
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = rgb(40 + rand() * 12, 42 + rand() * 12, 46 + rand() * 12, 0.85);
      const w = 30 + rand() * 50, h = 20 + rand() * 40;
      ctx.fillRect(rand() * (s - w), rand() * (s - h), w, h);
    }
    for (let i = 0; i < 900; i++) {
      const v = 90 + rand() * 80;
      ctx.fillStyle = rgb(v, v, v * 0.96, 0.55);
      ctx.fillRect(rand() * s, rand() * s, 1.4, 1.4);
    }
    crackLines(ctx, s, rand, 16, "rgba(8,9,12,0.9)", 1.8);
  },
  asphalt_road(ctx, s, rand) {
    noiseFill(ctx, s, [58, 60, 66], 22, rand);
    blotches(ctx, s, rand, 10, "rgba(26,28,34,0.45)", 20, 70);
    for (let i = 0; i < 1100; i++) {
      const v = 95 + rand() * 70;
      ctx.fillStyle = rgb(v, v, v, 0.5);
      ctx.fillRect(rand() * s, rand() * s, 1.3, 1.3);
    }
    crackLines(ctx, s, rand, 6, "rgba(12,13,16,0.8)", 1.3);
  },
  concrete_road(ctx, s, rand) {
    noiseFill(ctx, s, [128, 126, 120], 18, rand);
    blotches(ctx, s, rand, 12, "rgba(70,68,62,0.35)", 14, 54);
    ctx.strokeStyle = "rgba(40,40,40,0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 1.5); ctx.lineTo(s, 1.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s); ctx.stroke();
    crackLines(ctx, s, rand, 7, "rgba(35,35,35,0.8)", 1.2);
  },
  laterite(ctx, s, rand) {
    noiseFill(ctx, s, [150, 74, 38], 34, rand);
    blotches(ctx, s, rand, 16, "rgba(110,48,22,0.45)", 10, 40);
    blotches(ctx, s, rand, 10, "rgba(196,120,70,0.35)", 8, 30);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rgb(90 + rand() * 90, 50 + rand() * 40, 30 + rand() * 30, 0.9);
      const r = 0.8 + rand() * 2.2;
      ctx.beginPath(); ctx.arc(rand() * s, rand() * s, r, 0, Math.PI * 2); ctx.fill();
    }
  },
  paddy_mud(ctx, s, rand) {
    noiseFill(ctx, s, [92, 74, 48], 28, rand);
    blotches(ctx, s, rand, 18, "rgba(60,72,40,0.45)", 12, 46);
    blotches(ctx, s, rand, 8, "rgba(44,36,26,0.5)", 10, 30);
    // Plough furrow rows
    ctx.strokeStyle = "rgba(48,38,26,0.35)";
    ctx.lineWidth = 3;
    for (let y = 8; y < s; y += 16) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y + (rand() - 0.5) * 4); ctx.stroke();
    }
  },
  bund_earth(ctx, s, rand) {
    noiseFill(ctx, s, [118, 88, 54], 30, rand);
    blotches(ctx, s, rand, 10, "rgba(84,62,36,0.5)", 10, 36);
    for (let i = 0; i < 520; i++) {
      const x = rand() * s, y = rand() * s;
      ctx.strokeStyle = rgb(60 + rand() * 50, 110 + rand() * 60, 30 + rand() * 30, 0.85);
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 5, y - 4 - rand() * 7); ctx.stroke();
    }
  },
  rice_rows(ctx, s, rand) {
    noiseFill(ctx, s, [70, 110, 34], 20, rand);
    for (let y = 0; y < s; y += 8) {
      for (let x = 0; x < s; x += 8) {
        const v = rand();
        ctx.fillStyle = rgb(70 + v * 60, 120 + v * 60, 30 + v * 20, 0.9);
        ctx.fillRect(x + rand() * 2, y + rand() * 2, 4, 5);
      }
    }
    ctx.fillStyle = "rgba(40,60,70,0.25)";
    for (let y = 6; y < s; y += 8) ctx.fillRect(0, y, s, 2);
  },
  old_concrete(ctx, s, rand) {
    noiseFill(ctx, s, [150, 146, 136], 20, rand);
    blotches(ctx, s, rand, 12, "rgba(96,92,80,0.35)", 16, 60);
    // Vertical rain/moss streaks running down the wall
    for (let i = 0; i < 26; i++) {
      const x = rand() * s;
      const w = 2 + rand() * 8;
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, "rgba(40,44,36,0.38)");
      g.addColorStop(1, "rgba(40,44,36,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, w, s * (0.3 + rand() * 0.7));
    }
    blotches(ctx, s, rand, 6, "rgba(48,70,40,0.35)", 8, 26); // moss
    crackLines(ctx, s, rand, 5, "rgba(50,48,44,0.8)", 1.1);
  },
  zinc(ctx, s, rand) {
    // Corrugated galvanized sheet (vertical ribs) with rust bleeding
    for (let x = 0; x < s; x++) {
      const v = 128 + Math.sin((x / s) * Math.PI * 2 * 16) * 38;
      ctx.fillStyle = rgb(v * 0.92, v * 0.95, v);
      ctx.fillRect(x, 0, 1, s);
    }
    blotches(ctx, s, rand, 16, "rgba(140,62,22,0.55)", 10, 44);
    blotches(ctx, s, rand, 8, "rgba(90,40,18,0.6)", 6, 20);
    ctx.fillStyle = "rgba(70,70,70,0.6)";
    for (let y = 20; y < s; y += 118) {
      for (let x = 8; x < s; x += 32) ctx.fillRect(x, y, 3, 3); // rivets
    }
  },
  thatch(ctx, s, rand) {
    noiseFill(ctx, s, [150, 118, 60], 26, rand);
    for (let i = 0; i < 1400; i++) {
      const x = rand() * s, y = rand() * s;
      ctx.strokeStyle = rgb(120 + rand() * 80, 90 + rand() * 60, 40 + rand() * 30, 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 3, y + 10 + rand() * 14); ctx.stroke();
    }
    ctx.fillStyle = "rgba(60,44,20,0.35)";
    for (let y = 30; y < s; y += 42) ctx.fillRect(0, y, s, 3);
  },
  wood_old(ctx, s, rand) {
    for (let y = 0; y < s; y += 2) {
      const v = 92 + Math.sin(y * 0.21) * 10 + (rand() - 0.5) * 18;
      ctx.fillStyle = rgb(v * 0.95, v * 0.82, v * 0.66);
      ctx.fillRect(0, y, s, 2);
    }
    ctx.strokeStyle = "rgba(24,18,12,0.85)";
    ctx.lineWidth = 3;
    for (let py = 0; py < s; py += 32) {
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(s, py); ctx.stroke();
    }
    blotches(ctx, s, rand, 10, "rgba(40,44,40,0.35)", 8, 30); // grey weathering
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = "rgba(20,14,10,0.75)";
      ctx.beginPath(); ctx.arc(rand() * s, rand() * s, 1.5 + rand() * 2, 0, Math.PI * 2); ctx.fill(); // nail holes / knots
    }
  },
  folding_gate(ctx, s, rand) {
    // Thai shophouse folding steel gate (ประตูเหล็กยืด)
    ctx.fillStyle = "#3a4048";
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 16) {
      ctx.fillStyle = "#8a929c";
      ctx.fillRect(x, 0, 5, s);
      ctx.fillStyle = "#5b636d";
      ctx.fillRect(x + 5, 0, 2, s);
    }
    ctx.strokeStyle = "rgba(160,168,176,0.7)";
    ctx.lineWidth = 2;
    for (let y = 0; y < s; y += 32) {
      for (let x = 0; x < s; x += 16) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 16, y + 32); ctx.moveTo(x + 16, y); ctx.lineTo(x, y + 32); ctx.stroke();
      }
    }
    blotches(ctx, s, rand, 10, "rgba(120,60,24,0.45)", 8, 26);
  },
};

function getThaiCanvas(kind) {
  if (thaiCanvasCache.has(kind)) return thaiCanvasCache.get(kind);
  const painter = THAI_SURFACE_PAINTERS[kind];
  if (!painter) return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rand = seededRand(kind.split("").reduce((a, c) => a * 33 + c.charCodeAt(0), 11));
  painter(ctx, size, rand);
  thaiCanvasCache.set(kind, canvas);
  return canvas;
}

/**
 * Cached tileable COLOR CanvasTexture for Thai vernacular surfaces.
 * @param {object} THREE
 * @param {"asphalt_cracked"|"asphalt_road"|"concrete_road"|"laterite"|"paddy_mud"|"bund_earth"|"rice_rows"|"old_concrete"|"zinc"|"thatch"|"wood_old"|"folding_gate"} kind
 */
export function getThaiSurfaceTexture(THREE, kind, repeatX = 1, repeatY = 1) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const key = `${kind}|${repeatX}|${repeatY}`;
  if (thaiTexCache.has(key)) return thaiTexCache.get(key);
  const canvas = getThaiCanvas(kind);
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  thaiTexCache.set(key, tex);
  return tex;
}

/**
 * Build a MeshStandardMaterial using a Thai surface color map. Falls back to a flat
 * `fallbackColor` when no canvas is available (headless Node tests).
 */
export function makeThaiSurfaceMaterial(THREE, kind, opts = {}) {
  const { repeatX = 1, repeatY = 1, fallbackColor = 0x808080, tint = 0xffffff, roughness = 0.9, metalness = 0.04, bumpScale = 0.02, side } = opts;
  const params = { color: fallbackColor, roughness, metalness };
  if (side !== undefined) params.side = side;
  const tex = getThaiSurfaceTexture(THREE, kind, repeatX, repeatY);
  if (tex) {
    params.map = tex;
    params.color = tint;
    params.bumpMap = tex;
    params.bumpScale = bumpScale;
  }
  return new THREE.MeshStandardMaterial(params);
}

/**
 * Soft radial alpha sprite texture (light pools on the ground, lantern halos, moon glint).
 */
export function getSoftGlowTexture(THREE, key = "glow", inner = "rgba(255,255,255,1)", outer = "rgba(255,255,255,0)") {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const cacheKey = `glow|${key}`;
  if (thaiTexCache.has(cacheKey)) return thaiTexCache.get(cacheKey);
  const s = 128;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, inner.replace(/[\d.]+\)$/, "0.45)"));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  thaiTexCache.set(cacheKey, tex);
  return tex;
}

/**
 * Wet puddle reflection texture: dark water with smeared vertical neon/lamp streaks.
 * @param {string[]} colors CSS colors of light sources mirrored in the puddle
 */
export function getPuddleReflectionTexture(THREE, key, colors = ["#f43f5e", "#22d3ee"]) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const cacheKey = `puddle|${key}`;
  if (thaiTexCache.has(cacheKey)) return thaiTexCache.get(cacheKey);
  const s = 256;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rand = seededRand(key.length * 97 + 13);
  ctx.clearRect(0, 0, s, s);
  // Irregular puddle silhouette with soft alpha edge
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = s * (0.36 + rand() * 0.11);
    const x = s / 2 + Math.cos(a) * r;
    const y = s / 2 + Math.sin(a) * r * 0.9;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(10,14,24,0.92)";
  ctx.shadowColor = "rgba(10,14,24,0.9)";
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.clip();
  colors.forEach((c, i) => {
    const x = s * (0.28 + (i / Math.max(1, colors.length - 1 || 1)) * 0.44) + (rand() - 0.5) * 20;
    const g = ctx.createLinearGradient(0, s * 0.1, 0, s * 0.95);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.35, c);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = g;
    ctx.filter = "blur(6px)";
    ctx.fillRect(x - 14, 0, 28, s);
    ctx.filter = "none";
    ctx.globalAlpha = 0.5;
    ctx.fillRect(x - 3, s * 0.2, 6, s * 0.6);
  });
  ctx.globalAlpha = 1;
  // Ripple rings
  ctx.strokeStyle = "rgba(200,220,255,0.18)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(s * (0.3 + rand() * 0.4), s * (0.3 + rand() * 0.4), 8 + rand() * 18, 4 + rand() * 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  thaiTexCache.set(cacheKey, tex);
  return tex;
}

/**
 * Soft drifting mist sheet (alpha noise) for low ground fog layers.
 */
export function getMistTexture(THREE) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  if (thaiTexCache.has("mist")) return thaiTexCache.get("mist");
  const s = 256;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rand = seededRand(4242);
  ctx.clearRect(0, 0, s, s);
  blotches(ctx, s, rand, 40, "rgba(255,255,255,0.22)", 20, 70);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  thaiTexCache.set("mist", tex);
  return tex;
}

// Keep the catalog's floor color while letting plank joints and grout read in flat light.
function floorColorMap(THREE, relief) {
  if (floorColorMaps.has(relief)) return floorColorMaps.get(relief);
  const canvas = document.createElement("canvas");
  canvas.width = relief.image.width;
  canvas.height = relief.image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 0.25;
  ctx.drawImage(relief.image, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.copy(relief.repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  floorColorMaps.set(relief, tex);
  return tex;
}

/**
 * Auto-apply surface textures across a built 3D stage or prop group based on roughness/metalness.
 */
export function enhanceGroupMaterials(THREE, rootGroup, defaultKind = "plaster") {
  if (!rootGroup || typeof document === "undefined") return rootGroup;
  rootGroup.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (!m?.isMeshStandardMaterial || m.bumpMap || m.map || m.transparent) continue;
      let kind = defaultKind;
      let bumpScale = 0.014;
      let repeat = 3;
      if (m.userData?.surfaceKind) {
        kind = m.userData.surfaceKind;
        repeat = 5;
      } else if (m.metalness >= 0.45) {
        kind = "metal";
        bumpScale = 0.008;
      } else if (child.name?.toLowerCase().includes("floor") || child.name?.toLowerCase().includes("ground")) {
        kind = defaultKind === "plaster" ? "wood" : defaultKind;
        bumpScale = 0.022;
        repeat = 5;
      } else if (m.roughness >= 0.78) {
        kind = defaultKind;
        bumpScale = 0.018;
      }
      applyProceduralBump(THREE, m, kind, { repeatX: repeat, repeatY: repeat, bumpScale });
      if (m.userData?.surfaceKind && m.bumpMap) {
        const tex = floorColorMap(THREE, m.bumpMap);
        if (tex) m.map = tex;
      }
    }
  });
  return rootGroup;
}
