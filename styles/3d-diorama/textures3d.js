/**
 * Procedural PBR CanvasTexture Library for `3d-diorama` (Three.js).
 * Generates deterministic, cached tileable bump & micro-variation textures
 * (wood planks, plaster/stucco, woven fabric, asphalt, grass, brushed metal)
 * so 3D stages, props, and characters have rich surface response instead of flat plastic boxes.
 * Safely no-ops in headless Node unit tests where `document` is unavailable.
 */

const texCache = new Map();
const noiseTileCache = new Map();
const floorColorMapSet = new Set();
let floorColorMaps = new WeakMap();

const textureQuality = {
  maxAnisotropy: 16,
  draft: false,
};

/**
 * Configure shared texture quality options (`maxAnisotropy`, `draft`) for `textures3d`.
 * Merges partial updates safely and returns normalized `{ maxAnisotropy, draft }`.
 */
export function configureTextureQuality(opts = {}) {
  if (opts && typeof opts === "object") {
    if (opts.maxAnisotropy !== undefined && opts.maxAnisotropy !== null && opts.maxAnisotropy !== "") {
      const aniso = Number(opts.maxAnisotropy);
      if (Number.isFinite(aniso)) {
        textureQuality.maxAnisotropy = Math.max(1, Math.min(16, aniso));
      }
    }
    if (opts.draft !== undefined) {
      textureQuality.draft = Boolean(opts.draft);
    }
  }
  return {
    maxAnisotropy: textureQuality.maxAnisotropy,
    draft: textureQuality.draft,
  };
}

function applyTiledTextureSampling(THREE, tex, aniso = textureQuality.maxAnisotropy) {
  if (!tex) return tex;
  tex.anisotropy = Math.min(16, aniso);
  tex.generateMipmaps = true;
  if (THREE?.LinearMipmapLinearFilter !== undefined) {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.needsUpdate = true;
  return tex;
}

function releaseCanvasBacking(cv) {
  if (!cv || typeof cv !== "object") return;
  try {
    if (typeof cv.width === "number") cv.width = 0;
    if (typeof cv.height === "number") cv.height = 0;
  } catch {
    // Ignore read-only mock image descriptors
  }
}

function getOrCreateNoiseTile(tileKey, buildFn) {
  if (noiseTileCache.has(tileKey)) return noiseTileCache.get(tileKey);
  if (typeof document === "undefined") return null;
  const tileSize = 256;
  const tile = document.createElement("canvas");
  tile.width = tileSize;
  tile.height = tileSize;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;
  buildFn(tctx, tileSize);
  noiseTileCache.set(tileKey, tile);
  return tile;
}

function stampPatternTile(ctx, size, tile, alpha = 1) {
  if (!tile) return false;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (typeof ctx.createPattern === "function") {
    const pat = ctx.createPattern(tile, "repeat");
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
      return true;
    }
  }
  for (let y = 0; y < size; y += tile.height || 256) {
    for (let x = 0; x < size; x += tile.width || 256) {
      ctx.drawImage(tile, x, y);
    }
  }
  ctx.restore();
  return true;
}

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
  const size = textureQuality.draft ? 512 : 1024;
  const aniso = Math.min(16, textureQuality.maxAnisotropy);
  const key = `${kind}|${repeatX}|${repeatY}|${size}|${aniso}`;
  if (texCache.has(key)) return texCache.get(key);

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const k = size / 256;
  const rand = seededRand(kind.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  if (kind === "wood") {
    // Wood planks with crisp horizontal grain fibers, plank seams & bevel highlights
    const stripH = Math.max(2, Math.round(k));
    for (let y = 0; y < size; y += stripH) {
      const v = 115 + Math.floor(Math.sin((y / k) * 0.28) * 14 + (rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, stripH);
    }
    const plankH = size / 4;
    ctx.lineCap = "butt";
    for (let row = 0; row < 4; row++) {
      const py = row * plankH;
      const joint = row % 2 === 0 ? size * 0.25 : size * 0.75;
      ctx.strokeStyle = "#d8d8d8";
      ctx.lineWidth = Math.max(1, 1.4 * k * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, py + 1.5);
      ctx.lineTo(size, py + 1.5);
      ctx.moveTo(joint + 1.5, py);
      ctx.lineTo(joint + 1.5, py + plankH);
      ctx.stroke();

      ctx.strokeStyle = "#3a3a3a";
      ctx.lineWidth = Math.max(2, 2.8 * (k * 0.5));
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(size, py);
      ctx.moveTo(joint, py);
      ctx.lineTo(joint, py + plankH);
      ctx.stroke();
    }
  } else if (kind === "fabric" || kind === "denim") {
    // Deterministic 256x256 tileable weave + fold patch stamped across full 1024^2
    const tile = getOrCreateNoiseTile(`proc:${kind}`, (tctx, ts) => {
      const tRand = seededRand(kind === "denim" ? 3109 : 2107);
      if (typeof tctx.createImageData === "function" && typeof tctx.putImageData === "function") {
        const img = tctx.createImageData(ts, ts);
        const turn = (2 * Math.PI) / ts;
        for (let y = 0; y < ts; y++) {
          const warp = Math.cos(y * turn * 32);
          for (let x = 0; x < ts; x++) {
            const weft = Math.cos(x * turn * 32);
            const yarn = kind === "denim" ? Math.cos((x + y) * turn * 32) : warp * weft;
            const fold = Math.cos(y * turn * 2 + 2 * Math.sin(x * turn));
            const v = 148 + 17 * yarn + 16 * fold ** 5 + (tRand() - 0.5) * 5;
            const i = (y * ts + x) * 4;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
            img.data[i + 3] = 255;
          }
        }
        tctx.putImageData(img, 0, 0);
      } else {
        tctx.fillStyle = "#949494";
        tctx.fillRect(0, 0, ts, ts);
      }
    });
    stampPatternTile(ctx, size, tile);
    // Crisp high-res weave & fold seam lines
    ctx.strokeStyle = "rgba(38,38,38,0.16)";
    ctx.lineWidth = Math.max(1, 1.2 * (k * 0.5));
    ctx.beginPath();
    for (let s = 0; s < size; s += 32 * k) {
      ctx.moveTo(0, s);
      ctx.lineTo(size, s);
    }
    ctx.stroke();
  } else if (kind === "skin") {
    const tile = getOrCreateNoiseTile("proc:skin", (tctx, ts) => {
      const tRand = seededRand(4111);
      tctx.fillStyle = "#808080";
      tctx.fillRect(0, 0, ts, ts);
      tctx.fillStyle = "#777";
      for (let i = 0; i < 1200; i++) tctx.fillRect(tRand() * ts, tRand() * ts, 1, 1);
    });
    stampPatternTile(ctx, size, tile);
  } else if (kind === "tile") {
    ctx.fillStyle = "#d8d8d8";
    ctx.fillRect(0, 0, size, size);
    const step = size / 4;
    ctx.strokeStyle = "#f2f2f2";
    ctx.lineWidth = Math.max(1, 1.5 * (k * 0.5));
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath(); ctx.moveTo(i + 2, 0); ctx.lineTo(i + 2, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i + 2); ctx.lineTo(size, i + 2); ctx.stroke();
    }
    ctx.strokeStyle = "#525252";
    ctx.lineWidth = Math.max(2, 3.2 * (k * 0.5));
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    }
  } else if (kind === "asphalt" || kind === "grass" || kind === "sand") {
    const tile = getOrCreateNoiseTile(`proc:${kind}`, (tctx, ts) => {
      const tRand = seededRand(kind === "asphalt" ? 5113 : kind === "grass" ? 6119 : 7121);
      if (typeof tctx.createImageData === "function" && typeof tctx.putImageData === "function") {
        const img = tctx.createImageData(ts, ts);
        const d = img.data;
        const spread = kind === "asphalt" ? 55 : 40;
        const turn = (2 * Math.PI) / ts;
        for (let y = 0; y < ts; y++) {
          for (let x = 0; x < ts; x++) {
            let v = 128 + (tRand() - 0.5) * spread;
            if (kind === "sand") {
              v += 26 * Math.cos(5 * y * turn + Math.sin(x * turn));
            }
            const i = (y * ts + x) * 4;
            d[i] = d[i + 1] = d[i + 2] = v;
            d[i + 3] = 255;
          }
        }
        tctx.putImageData(img, 0, 0);
      } else {
        tctx.fillStyle = "#808080";
        tctx.fillRect(0, 0, ts, ts);
      }
    });
    stampPatternTile(ctx, size, tile);

    // Crisp vector overlay at full resolution
    if (kind === "asphalt") {
      crackLines(ctx, size, rand, 6, "rgba(38,38,38,0.62)", 1.2);
    } else if (kind === "grass") {
      ctx.strokeStyle = "rgba(210,210,210,0.28)";
      ctx.lineWidth = Math.max(1, 1.1 * (k * 0.5));
      ctx.beginPath();
      for (let i = 0; i < 420; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 4 * k, y - (4 + rand() * 7) * k);
      }
      ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(220,220,220,0.18)";
      ctx.lineWidth = Math.max(1, 1.4 * (k * 0.5));
      for (let row = 0; row < 10; row++) {
        const ry = (row + 0.5) * (size / 10);
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(size, ry);
        ctx.stroke();
      }
    }
  } else if (kind === "metal") {
    const stepY = Math.max(2, Math.round(k));
    for (let y = 0; y < size; y += stepY) {
      const v = 122 + Math.floor((rand() - 0.5) * 26);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, stepY);
    }
    ctx.strokeStyle = "rgba(52,52,52,0.45)";
    ctx.lineWidth = Math.max(1.5, 2 * (k * 0.5));
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();
  } else {
    // Plaster / subtle architectural stucco via tileable 256x256 patch + vector cracks
    const tile = getOrCreateNoiseTile("proc:plaster", (tctx, ts) => {
      const tRand = seededRand(8123);
      if (typeof tctx.createImageData === "function" && typeof tctx.putImageData === "function") {
        const img = tctx.createImageData(ts, ts);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const v = Math.max(0, Math.min(255, Math.floor(128 + (tRand() - 0.5) * 24)));
          d[i] = d[i + 1] = d[i + 2] = v;
          d[i + 3] = 255;
        }
        tctx.putImageData(img, 0, 0);
      } else {
        tctx.fillStyle = "#808080";
        tctx.fillRect(0, 0, ts, ts);
      }
    });
    stampPatternTile(ctx, size, tile);
    blotches(ctx, size, rand, 8, "rgba(96,96,96,0.14)", 14, 42);
    crackLines(ctx, size, rand, 3, "rgba(48,48,48,0.45)", 1.0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  applyTiledTextureSampling(THREE, tex, aniso);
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
  const tileSeed = Math.floor(rand() * 0xffffffff) >>> 0;
  const tileKey = `nf|${base[0]},${base[1]},${base[2]}|${spread}|${alpha}|${tileSeed}`;
  const tile = getOrCreateNoiseTile(tileKey, (tctx, ts) => {
    const tRand = seededRand(tileSeed);
    if (typeof tctx.createImageData === "function" && typeof tctx.putImageData === "function") {
      const img = tctx.createImageData(ts, ts);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const n = (tRand() - 0.5) * spread;
        d[i] = base[0] + n;
        d[i + 1] = base[1] + n;
        d[i + 2] = base[2] + n;
        d[i + 3] = 255 * alpha;
      }
      tctx.putImageData(img, 0, 0);
    } else {
      tctx.fillStyle = rgb(base[0], base[1], base[2], alpha);
      tctx.fillRect(0, 0, ts, ts);
    }
  });
  if (!stampPatternTile(ctx, size, tile)) {
    ctx.fillStyle = rgb(base[0], base[1], base[2], alpha);
    ctx.fillRect(0, 0, size, size);
  }
}

function blotches(ctx, size, rand, count, color, rMin, rMax) {
  const k = size / 256;
  const sMin = rMin * k;
  const sMax = rMax * k;
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = sMin + rand() * (sMax - sMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    // Draw wrapped copies so the tile stays seamless.
    for (const ox of [-size, 0, size]) {
      if (x + ox + r < 0 || x + ox - r > size) continue;
      for (const oy of [-size, 0, size]) {
        if (y + oy + r < 0 || y + oy - r > size) continue;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.restore();
      }
    }
  }
}

function crackLines(ctx, size, rand, count, color, width = 1.6, bevelColor = null) {
  const k = size / 256;
  const paths = [];
  for (let i = 0; i < count; i++) {
    let x = rand() * size;
    let y = rand() * size;
    let a = rand() * Math.PI * 2;
    const lw = width * (k * 0.65) * (0.6 + rand() * 0.8);
    const pts = [[x, y]];
    const branches = [];
    const steps = 6 + Math.floor(rand() * 10);
    for (let s = 0; s < steps; s++) {
      a += (rand() - 0.5) * 1.1;
      x += Math.cos(a) * (5 + rand() * 9) * k;
      y += Math.sin(a) * (5 + rand() * 9) * k;
      pts.push([x, y]);
      if (rand() < 0.18) {
        branches.push([
          [x, y],
          [x + (rand() - 0.5) * 18 * k, y + (rand() - 0.5) * 18 * k],
        ]);
      }
    }
    paths.push({ lw, pts, branches });
  }

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (bevelColor) {
    const off = Math.max(1, 0.7 * k);
    ctx.strokeStyle = bevelColor;
    for (const p of paths) {
      ctx.lineWidth = Math.max(1, p.lw * 0.65);
      ctx.beginPath();
      ctx.moveTo(p.pts[0][0] - off, p.pts[0][1] - off);
      for (let idx = 1; idx < p.pts.length; idx++) ctx.lineTo(p.pts[idx][0] - off, p.pts[idx][1] - off);
      for (const [b0, b1] of p.branches) {
        ctx.moveTo(b0[0] - off, b0[1] - off);
        ctx.lineTo(b1[0] - off, b1[1] - off);
      }
      ctx.stroke();
    }
  }
  ctx.strokeStyle = color;
  for (const p of paths) {
    ctx.lineWidth = p.lw;
    ctx.beginPath();
    ctx.moveTo(p.pts[0][0], p.pts[0][1]);
    for (let idx = 1; idx < p.pts.length; idx++) ctx.lineTo(p.pts[idx][0], p.pts[idx][1]);
    for (const [b0, b1] of p.branches) {
      ctx.moveTo(b0[0], b0[1]);
      ctx.lineTo(b1[0], b1[1]);
    }
    ctx.stroke();
  }
  ctx.restore();
}

const THAI_SURFACE_PAINTERS = {
  asphalt_cracked(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [52, 54, 60], 26, rand);
    blotches(ctx, s, rand, 14, "rgba(20,22,28,0.55)", 18, 60); // wet dark stains
    blotches(ctx, s, rand, 8, "rgba(110,104,96,0.25)", 10, 34); // dusty worn patches
    // Rectangular patch repairs
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = rgb(40 + rand() * 12, 42 + rand() * 12, 46 + rand() * 12, 0.85);
      const w = (30 + rand() * 50) * k, h = (20 + rand() * 40) * k;
      ctx.fillRect(rand() * (s - w), rand() * (s - h), w, h);
    }
    const speckCount = Math.round(900 * k);
    const sz = Math.max(1.4, 1.1 * k);
    for (let i = 0; i < speckCount; i++) {
      const v = 90 + rand() * 80;
      ctx.fillStyle = rgb(v, v, v * 0.96, 0.48);
      ctx.fillRect(rand() * s, rand() * s, sz, sz);
    }
    crackLines(ctx, s, rand, 16, "rgba(26,20,26,0.38)", 1.6, "rgba(255,250,240,0.12)");
  },
  asphalt_road(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [58, 60, 66], 22, rand);
    blotches(ctx, s, rand, 10, "rgba(26,28,34,0.45)", 20, 70);
    const speckCount = Math.round(1100 * k);
    const sz = Math.max(1.3, 1.0 * k);
    for (let i = 0; i < speckCount; i++) {
      const v = 95 + rand() * 70;
      ctx.fillStyle = rgb(v, v, v, 0.45);
      ctx.fillRect(rand() * s, rand() * s, sz, sz);
    }
    crackLines(ctx, s, rand, 7, "rgba(26,20,26,0.34)", 1.3, "rgba(255,250,240,0.12)");
  },
  concrete_road(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [128, 126, 120], 18, rand);
    blotches(ctx, s, rand, 12, "rgba(70,68,62,0.35)", 14, 54);
    // Crisp concrete slab expansion joints + chamfer highlights
    const bevel = Math.max(1, 0.85 * k);
    ctx.save();
    ctx.lineCap = "butt";
    ctx.strokeStyle = "rgba(255,250,240,0.14)";
    ctx.lineWidth = Math.max(1.5, 1.1 * k);
    ctx.beginPath();
    ctx.moveTo(0, 1.5 * k + bevel); ctx.lineTo(s, 1.5 * k + bevel);
    ctx.moveTo(0, s * 0.5 + bevel); ctx.lineTo(s, s * 0.5 + bevel);
    ctx.moveTo(s * 0.5 + bevel, 0); ctx.lineTo(s * 0.5 + bevel, s);
    ctx.stroke();

    ctx.strokeStyle = "rgba(26,20,26,0.36)";
    ctx.lineWidth = Math.max(2, 1.8 * k);
    ctx.beginPath();
    ctx.moveTo(0, 1.5 * k); ctx.lineTo(s, 1.5 * k);
    ctx.moveTo(0, s * 0.5); ctx.lineTo(s, s * 0.5);
    ctx.moveTo(s * 0.5, 0); ctx.lineTo(s * 0.5, s);
    ctx.stroke();
    ctx.restore();
    crackLines(ctx, s, rand, 7, "rgba(26,20,26,0.32)", 1.2, "rgba(255,250,240,0.14)");
  },
  laterite(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [150, 74, 38], 34, rand);
    blotches(ctx, s, rand, 16, "rgba(110,48,22,0.45)", 10, 40);
    blotches(ctx, s, rand, 10, "rgba(196,120,70,0.35)", 8, 30);
    const pebbleCount = Math.round(420 * k);
    for (let i = 0; i < pebbleCount; i++) {
      ctx.fillStyle = rgb(90 + rand() * 90, 50 + rand() * 40, 30 + rand() * 30, 0.85);
      const r = (0.7 + rand() * 1.8) * (k * 0.65);
      ctx.beginPath(); ctx.arc(rand() * s, rand() * s, r, 0, Math.PI * 2); ctx.fill();
    }
  },
  paddy_mud(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [92, 74, 48], 28, rand);
    blotches(ctx, s, rand, 18, "rgba(60,72,40,0.45)", 12, 46);
    blotches(ctx, s, rand, 8, "rgba(44,36,26,0.5)", 10, 30);
    // Plough furrow rows
    ctx.strokeStyle = "rgba(26,20,26,0.32)";
    ctx.lineWidth = Math.max(2, 1.8 * k);
    const step = s / 16;
    for (let y = step * 0.5; y < s; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y + (rand() - 0.5) * 4 * k); ctx.stroke();
    }
  },
  bund_earth(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [118, 88, 54], 30, rand);
    blotches(ctx, s, rand, 10, "rgba(84,62,36,0.5)", 10, 36);
    const bladeCount = Math.round(520 * k);
    for (let i = 0; i < bladeCount; i++) {
      const x = rand() * s, y = rand() * s;
      ctx.strokeStyle = rgb(60 + rand() * 50, 110 + rand() * 60, 30 + rand() * 30, 0.82);
      ctx.lineWidth = Math.max(1, 0.9 * k);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 5 * k, y - (4 + rand() * 7) * k); ctx.stroke();
    }
  },
  rice_rows(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [70, 110, 34], 20, rand);
    const step = s / 32;
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        const v = rand();
        ctx.fillStyle = rgb(70 + v * 60, 120 + v * 60, 30 + v * 20, 0.9);
        ctx.fillRect(x + rand() * 2 * k, y + rand() * 2 * k, step * 0.55, step * 0.65);
      }
    }
    ctx.fillStyle = "rgba(26,20,26,0.24)";
    for (let y = step * 0.75; y < s; y += step) ctx.fillRect(0, y, s, Math.max(1.5, 1.5 * k));
  },
  old_concrete(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [150, 146, 136], 20, rand);
    blotches(ctx, s, rand, 12, "rgba(96,92,80,0.35)", 16, 60);
    // Vertical rain/moss streaks running down the wall
    for (let i = 0; i < 26; i++) {
      const x = rand() * s;
      const w = (2 + rand() * 8) * k;
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, "rgba(40,44,36,0.38)");
      g.addColorStop(1, "rgba(40,44,36,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, w, s * (0.3 + rand() * 0.7));
    }
    blotches(ctx, s, rand, 6, "rgba(48,70,40,0.35)", 8, 26); // moss
    crackLines(ctx, s, rand, 5, "rgba(26,20,26,0.34)", 1.1, "rgba(255,250,240,0.12)");
  },
  zinc(ctx, s, rand) {
    const k = s / 256;
    // Corrugated galvanized sheet (vertical ribs) with rust bleeding & seam rivets
    for (let x = 0; x < s; x++) {
      const v = 128 + Math.sin((x / s) * Math.PI * 2 * 16) * 38;
      ctx.fillStyle = rgb(v * 0.92, v * 0.95, v);
      ctx.fillRect(x, 0, 1, s);
    }
    const ribW = s / 16;
    ctx.strokeStyle = "rgba(26,20,26,0.26)";
    ctx.lineWidth = Math.max(1.2, 1.0 * k);
    ctx.beginPath();
    for (let r = 0; r < 16; r++) {
      const troughX = (r + 0.75) * ribW;
      ctx.moveTo(troughX, 0);
      ctx.lineTo(troughX, s);
    }
    ctx.stroke();

    blotches(ctx, s, rand, 16, "rgba(140,62,22,0.55)", 10, 44);
    blotches(ctx, s, rand, 8, "rgba(90,40,18,0.6)", 6, 20);

    // Horizontal sheet overlap seams + crisp seam rivets
    const lapYs = [s * 0.12, s * 0.58];
    for (const ly of lapYs) {
      ctx.fillStyle = "rgba(255,250,240,0.14)";
      ctx.fillRect(0, ly - Math.max(1, 0.8 * k), s, Math.max(1, 0.8 * k));
      ctx.fillStyle = "rgba(26,20,26,0.34)";
      ctx.fillRect(0, ly, s, Math.max(2, 1.6 * k));
      for (let r = 0; r < 16; r++) {
        const rx = (r + 0.25) * ribW;
        const ry = ly - Math.max(3, 2.6 * k);
        const rad = Math.max(2, 1.6 * k);
        ctx.fillStyle = "rgba(26,20,26,0.38)";
        ctx.beginPath(); ctx.arc(rx, ry, rad + 0.8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(165,172,180,0.85)";
        ctx.beginPath(); ctx.arc(rx, ry, rad * 0.75, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,250,240,0.18)";
        ctx.beginPath(); ctx.arc(rx - rad * 0.25, ry - rad * 0.25, Math.max(0.8, rad * 0.35), 0, Math.PI * 2); ctx.fill();
      }
    }
  },
  thatch(ctx, s, rand) {
    const k = s / 256;
    noiseFill(ctx, s, [150, 118, 60], 26, rand);
    const strawCount = Math.round(1400 * k);
    for (let i = 0; i < strawCount; i++) {
      const x = rand() * s, y = rand() * s;
      ctx.strokeStyle = rgb(120 + rand() * 80, 90 + rand() * 60, 40 + rand() * 30, 0.8);
      ctx.lineWidth = Math.max(1, 0.85 * k);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 3 * k, y + (10 + rand() * 14) * k); ctx.stroke();
    }
    const rowStep = s / 6;
    ctx.fillStyle = "rgba(26,20,26,0.32)";
    for (let y = rowStep * 0.7; y < s; y += rowStep) ctx.fillRect(0, y, s, Math.max(2, 2.2 * k));
  },
  wood_old(ctx, s, rand) {
    const k = s / 256;
    const stripH = Math.max(2, Math.round(k * 1.5));
    for (let y = 0; y < s; y += stripH) {
      const v = 92 + Math.sin((y / k) * 0.21) * 10 + (rand() - 0.5) * 18;
      ctx.fillStyle = rgb(v * 0.95, v * 0.82, v * 0.66);
      ctx.fillRect(0, y, s, stripH);
    }
    const boards = 8;
    const boardH = s / boards;
    const bevelOff = Math.max(1, 1.0 * k);
    for (let b = 0; b < boards; b++) {
      const py = b * boardH;
      const jointX = ((b * 3 + 1) % 4) * (s * 0.25) + s * 0.12;
      // Upper/left sunlit chamfer highlight
      ctx.strokeStyle = "rgba(255,250,240,0.14)";
      ctx.lineWidth = Math.max(1, 0.9 * k);
      ctx.beginPath();
      ctx.moveTo(0, py + bevelOff); ctx.lineTo(s, py + bevelOff);
      ctx.moveTo(jointX + bevelOff, py); ctx.lineTo(jointX + bevelOff, py + boardH);
      ctx.stroke();

      // Weathered warm-dark board seam
      ctx.strokeStyle = "rgba(26,20,26,0.38)";
      ctx.lineWidth = Math.max(2, 1.8 * k);
      ctx.beginPath();
      ctx.moveTo(0, py); ctx.lineTo(s, py);
      ctx.moveTo(jointX, py); ctx.lineTo(jointX, py + boardH);
      ctx.stroke();
    }
    blotches(ctx, s, rand, 10, "rgba(40,44,40,0.35)", 8, 30); // grey weathering
    for (let i = 0; i < 18; i++) {
      const kx = rand() * s;
      const ky = rand() * s;
      const kr = (1.5 + rand() * 2) * (k * 0.7);
      ctx.fillStyle = "rgba(26,20,26,0.38)";
      ctx.beginPath(); ctx.arc(kx, ky, kr, 0, Math.PI * 2); ctx.fill(); // nail holes / knots
      ctx.fillStyle = "rgba(255,250,240,0.14)";
      ctx.beginPath(); ctx.arc(kx - kr * 0.25, ky - kr * 0.25, Math.max(0.8, kr * 0.35), 0, Math.PI * 2); ctx.fill();
    }
  },
  folding_gate(ctx, s, rand) {
    const k = s / 256;
    // Thai shophouse folding steel gate (ประตูเหล็กยืด) with crisp pickets, lattice & cross-pins
    ctx.fillStyle = "#3a4048";
    ctx.fillRect(0, 0, s, s);
    const stepX = s / 16;
    const stepY = s / 8;
    const barW = 5 * k;
    const shadeW = 2 * k;
    for (let x = 0; x < s; x += stepX) {
      ctx.fillStyle = "rgba(255,250,240,0.14)";
      ctx.fillRect(x, 0, Math.max(1, 0.8 * k), s);
      ctx.fillStyle = "#8a929c";
      ctx.fillRect(x + Math.max(1, 0.6 * k), 0, barW, s);
      ctx.fillStyle = "#5b636d";
      ctx.fillRect(x + barW, 0, shadeW, s);
      ctx.fillStyle = "rgba(26,20,26,0.34)";
      ctx.fillRect(x + barW + shadeW, 0, Math.max(1.2, 0.9 * k), s);
    }
    // Diagonal scissor lattice bars with dual-stroke shadow/highlight
    ctx.lineCap = "butt";
    ctx.strokeStyle = "rgba(26,20,26,0.34)";
    ctx.lineWidth = Math.max(2, 2.2 * k);
    ctx.beginPath();
    for (let y = 0; y < s; y += stepY) {
      for (let x = 0; x < s; x += stepX) {
        ctx.moveTo(x, y); ctx.lineTo(x + stepX, y + stepY);
        ctx.moveTo(x + stepX, y); ctx.lineTo(x, y + stepY);
      }
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(160,168,176,0.78)";
    ctx.lineWidth = Math.max(1.5, 1.5 * k);
    ctx.beginPath();
    for (let y = 0; y < s; y += stepY) {
      for (let x = 0; x < s; x += stepX) {
        ctx.moveTo(x, y); ctx.lineTo(x + stepX, y + stepY);
        ctx.moveTo(x + stepX, y); ctx.lineTo(x, y + stepY);
      }
    }
    ctx.stroke();

    // Lattice cross-pins at X-crossings & picket pivots
    const pinR = Math.max(1.8, 1.4 * k);
    for (let y = 0; y < s; y += stepY) {
      for (let x = 0; x < s; x += stepX) {
        for (const [px, py] of [[x + stepX * 0.5, y + stepY * 0.5], [x + barW * 0.5, y]]) {
          ctx.fillStyle = "rgba(26,20,26,0.38)";
          ctx.beginPath(); ctx.arc(px, py, pinR + 0.8, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "rgba(212,196,158,0.82)";
          ctx.beginPath(); ctx.arc(px, py, pinR * 0.72, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "rgba(255,250,240,0.18)";
          ctx.beginPath(); ctx.arc(px - pinR * 0.25, py - pinR * 0.25, Math.max(0.7, pinR * 0.32), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    blotches(ctx, s, rand, 10, "rgba(120,60,24,0.45)", 8, 26);
  },
};

function getThaiCanvas(kind) {
  const size = textureQuality.draft ? 512 : 1024;
  const cacheKey = `${kind}|${size}`;
  if (thaiCanvasCache.has(cacheKey)) return thaiCanvasCache.get(cacheKey);
  const painter = THAI_SURFACE_PAINTERS[kind];
  if (!painter) return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rand = seededRand(kind.split("").reduce((a, c) => a * 33 + c.charCodeAt(0), 11));
  painter(ctx, size, rand);
  thaiCanvasCache.set(cacheKey, canvas);
  return canvas;
}

/**
 * Cached tileable COLOR CanvasTexture for Thai vernacular surfaces.
 * @param {object} THREE
 * @param {"asphalt_cracked"|"asphalt_road"|"concrete_road"|"laterite"|"paddy_mud"|"bund_earth"|"rice_rows"|"old_concrete"|"zinc"|"thatch"|"wood_old"|"folding_gate"} kind
 */
export function getThaiSurfaceTexture(THREE, kind, repeatX = 1, repeatY = 1) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const size = textureQuality.draft ? 512 : 1024;
  const aniso = Math.min(16, textureQuality.maxAnisotropy);
  const key = `${kind}|${repeatX}|${repeatY}|${size}|${aniso}`;
  if (thaiTexCache.has(key)) return thaiTexCache.get(key);
  const canvas = getThaiCanvas(kind);
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  applyTiledTextureSampling(THREE, tex, aniso);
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
export function floorColorMap(THREE, relief) {
  if (!relief?.image || typeof document === "undefined" || !THREE?.CanvasTexture) return null;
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
  if (relief.repeat && tex.repeat?.copy) tex.repeat.copy(relief.repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  applyTiledTextureSampling(THREE, tex, textureQuality.maxAnisotropy);
  floorColorMaps.set(relief, tex);
  floorColorMapSet.add(tex);
  return tex;
}

/**
 * Dispose all cached procedural textures, Thai surface canvases/textures, noise tiles,
 * and floor color maps created by `textures3d.js`.
 */
export function disposeTextures3dCache() {
  for (const tex of texCache.values()) {
    tex?.dispose?.();
    releaseCanvasBacking(tex?.image);
  }
  texCache.clear();

  for (const tex of thaiTexCache.values()) {
    tex?.dispose?.();
    releaseCanvasBacking(tex?.image);
  }
  thaiTexCache.clear();

  for (const tex of floorColorMapSet) {
    tex?.dispose?.();
    releaseCanvasBacking(tex?.image);
  }
  floorColorMapSet.clear();
  floorColorMaps = new WeakMap();

  for (const cv of thaiCanvasCache.values()) {
    releaseCanvasBacking(cv);
  }
  thaiCanvasCache.clear();

  for (const tile of noiseTileCache.values()) {
    releaseCanvasBacking(tile);
  }
  noiseTileCache.clear();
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
