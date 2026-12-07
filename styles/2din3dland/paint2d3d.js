/**
 * Hand-Painted Procedural Ground Textures & Toon Ink Outlines for `2din3dland`.
 *
 * Inspired by `claude-animated-shorts` (`paint.ts` + `ink.ts`):
 * - Cached Canvas2D textures (`grass`, `dirt`, `asphalt`, `stone`, `sand`) with subtle
 *   color jitter so wide game-map ground skirts read richly instead of flat polygons.
 * - Subtle dark ink `EdgesGeometry` outlines on major 3D props/buildings while skipping
 *   2D billboard actors (`userData.noInk`) and tiny/transparent meshes.
 */

const textureCache = new Map();
const groundGrainCache = new Map();
let globalSkipInkEdges = false;

const textureQuality = {
  maxAnisotropy: 16,
  draft: false,
};

/**
 * Configure shared texture quality options (`maxAnisotropy`, `draft`) for `paint2d3d`.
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

/**
 * Enable or disable skipping `EdgesGeometry` line outlines when screen-space `InkPass` is active.
 */
export function setSkipToonInkEdges(skip = false) {
  globalSkipInkEdges = Boolean(skip);
}

function makePrng(seed) {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

/**
 * Infer ground texture category from stage name or palette.
 */
export function inferGroundKind(stageName = "") {
  const s = String(stageName).toLowerCase();
  if (s.includes("beach")) return "sand";
  if (s.includes("road") || s.includes("street") || s.includes("city") || s.includes("town") || s.includes("alley") || s.includes("campus") || s.includes("square")) {
    return "asphalt";
  }
  if (s.includes("isaan_village") || s.includes("haunted_house") || s.includes("rice")) return "dirt";
  if (s.includes("forest") || s.includes("park")) return "grass";
  return "stone";
}

function getTileableGrainCanvas(kind, seed) {
  const tileKey = `${kind}|${seed}`;
  if (groundGrainCache.has(tileKey)) return groundGrainCache.get(tileKey);
  if (typeof document === "undefined") return null;

  const tileSize = 256;
  const tile = document.createElement("canvas");
  tile.width = tileSize;
  tile.height = tileSize;
  const tg = tile.getContext("2d");
  if (!tg) return null;

  const rng = makePrng(seed);
  if (typeof tg.createImageData === "function" && typeof tg.putImageData === "function") {
    const img = tg.createImageData(tileSize, tileSize);
    const d = img.data;
    const isDark = kind === "asphalt";
    for (let i = 0; i < d.length; i += 4) {
      const n = rng();
      if (n < 0.45) {
        const bright = rng() > 0.5;
        d[i] = bright ? 255 : 26;
        d[i + 1] = bright ? 250 : 20;
        d[i + 2] = bright ? 240 : 26;
        d[i + 3] = bright
          ? Math.floor((isDark ? 16 : 14) + rng() * 14)
          : Math.floor((isDark ? 36 : 24) + rng() * 18);
      }
    }
    tg.putImageData(img, 0, 0);
  } else {
    for (let i = 0; i < 650; i++) {
      tg.fillStyle = i % 2 === 0 ? "rgba(255,250,240,0.08)" : "rgba(26,20,26,0.12)";
      tg.fillRect(rng() * tileSize, rng() * tileSize, 2, 2);
    }
  }
  groundGrainCache.set(tileKey, tile);
  return tile;
}

function stampGrainPattern(g, size, kind, seed, alpha = 1) {
  const tile = getTileableGrainCanvas(kind, seed);
  if (!tile) return;
  g.save();
  g.globalAlpha = alpha;
  if (typeof g.createPattern === "function") {
    const pat = g.createPattern(tile, "repeat");
    if (pat) {
      g.fillStyle = pat;
      g.fillRect(0, 0, size, size);
      g.restore();
      return;
    }
  }
  for (let y = 0; y < size; y += 256) {
    for (let x = 0; x < size; x += 256) {
      g.drawImage(tile, x, y);
    }
  }
  g.restore();
}

function drawDualSeamPaths(g, paths, lineWidth, darkAlpha = 0.3, lightAlpha = 0.14, bevelOffset = 1.5) {
  if (!paths.length) return;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";

  g.strokeStyle = `rgba(255, 250, 240, ${lightAlpha})`;
  g.lineWidth = Math.max(1, lineWidth * 0.68);
  g.beginPath();
  for (const pts of paths) {
    if (pts.length < 2) continue;
    g.moveTo(pts[0][0] - bevelOffset, pts[0][1] - bevelOffset);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i][0] - bevelOffset, pts[i][1] - bevelOffset);
    }
  }
  g.stroke();

  g.strokeStyle = `rgba(26, 20, 26, ${darkAlpha})`;
  g.lineWidth = lineWidth;
  g.beginPath();
  for (const pts of paths) {
    if (pts.length < 2) continue;
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i][0], pts[i][1]);
    }
  }
  g.stroke();
  g.restore();
}

function drawWrappedEllipse(g, size, cx, cy, rx, ry, rot) {
  for (const ox of [-size, 0, size]) {
    if (cx + ox + rx < 0 || cx + ox - rx > size) continue;
    for (const oy of [-size, 0, size]) {
      if (cy + oy + ry < 0 || cy + oy - ry > size) continue;
      g.beginPath();
      g.ellipse(cx + ox, cy + oy, rx, ry, rot, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/**
 * Create/fetch a cached Canvas2D procedural ground texture for the wide terrain skirt.
 */
export function getWideGroundTexture(THREE, kind = "grass", baseHex = "#4f7a3e") {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const size = textureQuality.draft ? 1024 : 2048;
  const aniso = Math.min(16, textureQuality.maxAnisotropy);
  const key = `${kind}|${baseHex}|${size}|${aniso}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const g = cv.getContext("2d");
  if (!g) return null;

  const sUnit = size / 1024;
  const rng = makePrng(`${kind}|${baseHex}`.length * 131 + kind.charCodeAt(0));

  g.fillStyle = baseHex;
  g.fillRect(0, 0, size, size);

  if (kind === "grass") {
    for (let i = 0; i < 95; i++) {
      g.fillStyle = pick(rng, ["rgba(96,160,60,0.20)", "rgba(38,85,30,0.16)", "rgba(150,205,95,0.15)"]);
      drawWrappedEllipse(
        g,
        size,
        rng() * size,
        rng() * size,
        (36 + rng() * 76) * sUnit,
        (22 + rng() * 40) * sUnit,
        rng() * Math.PI
      );
    }
    stampGrainPattern(g, size, "grass", 701, 0.72);

    // Multi-scale blade clusters (~3800 blades at 2048^2) batched by style for fast Canvas2D fill
    const totalBlades = size >= 2048 ? 3800 : 1850;
    const buckets = [
      { stroke: "rgba(26,20,26,0.24)", width: 2.2 * sUnit, segments: [] },
      { stroke: "rgba(40,80,28,0.38)", width: 2.0 * sUnit, segments: [] },
      { stroke: "rgba(74,132,46,0.34)", width: 1.7 * sUnit, segments: [] },
      { stroke: "rgba(145,205,92,0.35)", width: 1.5 * sUnit, segments: [] },
      { stroke: "rgba(255,250,240,0.14)", width: 1.1 * sUnit, segments: [] },
    ];
    let drawn = 0;
    while (drawn < totalBlades) {
      const cx = rng() * size;
      const cy = rng() * size;
      const clusterSize = drawn % 5 === 0 ? 3 : drawn % 2 === 0 ? 2 : 1;
      for (let b = 0; b < clusterSize && drawn < totalBlades; b++, drawn++) {
        const tier = rng();
        const bx = cx + (rng() - 0.5) * 10 * sUnit;
        const by = cy + (rng() - 0.5) * 6 * sUnit;
        const lean = (rng() - 0.5) * 9 * sUnit;
        const h = (tier < 0.25 ? 14 + rng() * 14 : tier < 0.78 ? 8 + rng() * 11 : 5 + rng() * 7) * sUnit;
        const bIdx = tier < 0.14 ? 0 : tier < 0.48 ? 1 : tier < 0.72 ? 2 : tier < 0.92 ? 3 : 4;
        buckets[bIdx].segments.push([bx, by, bx + lean, by - h]);
      }
    }
    g.lineCap = "round";
    for (const bucket of buckets) {
      if (!bucket.segments.length) continue;
      g.strokeStyle = bucket.stroke;
      g.lineWidth = bucket.width;
      g.beginPath();
      for (const [x0, y0, x1, y1] of bucket.segments) {
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
      }
      g.stroke();
    }
  } else if (kind === "dirt" || kind === "sand") {
    for (let i = 0; i < 110; i++) {
      g.fillStyle = pick(rng, ["rgba(26,20,26,0.08)", "rgba(255,250,240,0.07)"]);
      drawWrappedEllipse(
        g,
        size,
        rng() * size,
        rng() * size,
        (28 + rng() * 68) * sUnit,
        (16 + rng() * 34) * sUnit,
        rng() * Math.PI
      );
    }
    stampGrainPattern(g, size, kind, kind === "sand" ? 809 : 811, 0.85);

    const gritCount = Math.round(950 * sUnit);
    for (let i = 0; i < gritCount; i++) {
      g.fillStyle = i % 3 === 0 ? "rgba(255,250,240,0.16)" : "rgba(60,42,24,0.22)";
      const sz = (1.6 + rng() * 2.6) * sUnit;
      g.fillRect(rng() * size, rng() * size, sz, sz);
    }

    const seamPaths = [];
    if (kind === "dirt") {
      // Subtle compacted wheel-rut bands + branching desiccation seams
      for (const rx of [size * 0.28, size * 0.72]) {
        g.fillStyle = "rgba(26,20,26,0.09)";
        g.fillRect(rx - 44 * sUnit, 0, 88 * sUnit, size);
        seamPaths.push([
          [rx - 36 * sUnit, 0],
          [rx - 32 * sUnit, size * 0.35],
          [rx - 38 * sUnit, size * 0.7],
          [rx - 36 * sUnit, size],
        ]);
      }
      for (let i = 0; i < 12; i++) {
        let sx = rng() * size;
        let sy = rng() * size;
        let ang = rng() * Math.PI * 2;
        const pts = [[sx, sy]];
        const segs = 5 + Math.floor(rng() * 5);
        for (let k = 0; k < segs; k++) {
          ang += (rng() - 0.5) * 0.9;
          sx += Math.cos(ang) * (18 + rng() * 26) * sUnit;
          sy += Math.sin(ang) * (18 + rng() * 26) * sUnit;
          pts.push([sx, sy]);
        }
        seamPaths.push(pts);
      }
      drawDualSeamPaths(g, seamPaths, 1.8 * sUnit, 0.28, 0.14, 1.3 * sUnit);
    } else {
      // Wind-ripple & dry desiccation seams for sand
      for (let row = 0; row < 12; row++) {
        const y0 = (row + 0.5) * (size / 12);
        const pts = [];
        for (let step = 0; step <= 8; step++) {
          const x = (step / 8) * size;
          const wave = Math.sin((step / 8) * Math.PI * 2 + row * 1.1) * 8 * sUnit;
          pts.push([x, y0 + wave]);
        }
        seamPaths.push(pts);
      }
      drawDualSeamPaths(g, seamPaths, 1.5 * sUnit, 0.24, 0.14, 1.4 * sUnit);
    }
  } else if (kind === "asphalt") {
    stampGrainPattern(g, size, "asphalt", 907, 1.0);
    for (let i = 0; i < 65; i++) {
      g.fillStyle = i % 2 === 0 ? "rgba(26,20,26,0.12)" : "rgba(255,250,240,0.06)";
      drawWrappedEllipse(
        g,
        size,
        rng() * size,
        rng() * size,
        (18 + rng() * 52) * sUnit,
        (12 + rng() * 34) * sUnit,
        rng() * Math.PI
      );
    }
    const specCount = Math.round(900 * sUnit);
    for (let i = 0; i < specCount; i++) {
      g.fillStyle = i % 3 === 0 ? "rgba(255,250,240,0.10)" : "rgba(26,20,26,0.22)";
      const sz = (1.5 + rng() * 1.8) * sUnit;
      g.fillRect(rng() * size, rng() * size, sz, sz);
    }

    // Tarmac expansion joints + hairline thermal cracks
    const jointPaths = [
      [[0, size * 0.25], [size, size * 0.25]],
      [[0, size * 0.75], [size, size * 0.75]],
      [[size * 0.5, 0], [size * 0.5, size]],
    ];
    drawDualSeamPaths(g, jointPaths, 2.6 * sUnit, 0.34, 0.14, 1.5 * sUnit);

    const crackPaths = [];
    for (let i = 0; i < 14; i++) {
      let cx = rng() * size;
      let cy = rng() * size;
      let ang = rng() * Math.PI * 2;
      const pts = [[cx, cy]];
      const segs = 6 + Math.floor(rng() * 6);
      for (let s = 0; s < segs; s++) {
        ang += (rng() - 0.5) * 0.95;
        cx += Math.cos(ang) * (16 + rng() * 22) * sUnit;
        cy += Math.sin(ang) * (16 + rng() * 22) * sUnit;
        pts.push([cx, cy]);
        if (rng() < 0.25) {
          crackPaths.push([
            [cx, cy],
            [cx + (rng() - 0.5) * 28 * sUnit, cy + (rng() - 0.5) * 28 * sUnit],
          ]);
        }
      }
      crackPaths.push(pts);
    }
    drawDualSeamPaths(g, crackPaths, 1.6 * sUnit, 0.30, 0.12, 1.2 * sUnit);
  } else {
    // stone / flagstone masonry with staggered mortar seams, sunlit bevels, and cracks
    stampGrainPattern(g, size, "stone", 1013, 0.88);
    const rows = 12;
    const rowH = size / rows;
    const mortarPad = 3.2 * sUnit;
    const crackPaths = [];

    for (let row = 0; row < rows; row++) {
      const cols = 6;
      const weights = [];
      let sum = 0;
      for (let c = 0; c < cols; c++) {
        const w = 0.75 + rng() * 0.5;
        weights.push(w);
        sum += w;
      }
      const rowOffset = row % 2 ? size / (cols * 2) : 0;
      let x = -rowOffset;
      for (let c = 0; c < cols; c++) {
        const sw = (weights[c] / sum) * size;
        const sy = row * rowH;
        const fillTint = pick(rng, ["rgba(255,250,240,0.07)", "rgba(26,20,26,0.07)", "rgba(255,250,240,0.03)"]);
        const hasCrack = rng() < 0.34;
        const crackPts = hasCrack
          ? [
              [sw * (0.2 + rng() * 0.2), rowH * (0.25 + rng() * 0.25)],
              [sw * (0.45 + rng() * 0.15), rowH * (0.45 + rng() * 0.2)],
              [sw * (0.68 + rng() * 0.18), rowH * (0.65 + rng() * 0.2)],
            ]
          : null;

        for (const ox of [0, size]) {
          const sx = x + ox;
          if (sx + sw < 0 || sx > size) continue;
          const ix = sx + mortarPad;
          const iy = sy + mortarPad;
          const iw = Math.max(4, sw - mortarPad * 2);
          const ih = Math.max(4, rowH - mortarPad * 2);

          g.fillStyle = fillTint;
          g.fillRect(ix, iy, iw, ih);

          // Upper/left sunlit stone bevel
          g.strokeStyle = "rgba(255,250,240,0.14)";
          g.lineWidth = Math.max(1, 1.5 * sUnit);
          g.beginPath();
          g.moveTo(ix, iy + ih);
          g.lineTo(ix, iy);
          g.lineTo(ix + iw, iy);
          g.stroke();

          // Recessed warm-dark mortar seam
          g.strokeStyle = "rgba(26,20,26,0.34)";
          g.lineWidth = Math.max(1.5, 2.2 * sUnit);
          g.strokeRect(ix, iy, iw, ih);

          if (crackPts) {
            crackPaths.push(crackPts.map(([px, py]) => [sx + px, sy + py]));
          }
        }
        x += sw;
      }
    }
    drawDualSeamPaths(g, crackPaths, 1.5 * sUnit, 0.28, 0.12, 1.2 * sUnit);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  if (THREE.LinearMipmapLinearFilter !== undefined) {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Add subtle cartoon ink outlines (`EdgesGeometry`) to major 3D meshes in `rootGroup`.
 * Skips `userData.noInk`, lines/points/sprites, transparent meshes, tiny details,
 * and skips entirely when `opts.skipEdges` (or `setSkipToonInkEdges(true)`) is active.
 */
export function applyToonInkOutlines(THREE, rootGroup, opts = {}) {
  if (!rootGroup) return;
  const skipEdges = opts.skipEdges !== undefined ? Boolean(opts.skipEdges) : globalSkipInkEdges;
  if (skipEdges) return;
  const thresholdAngle = opts.thresholdAngle ?? 32;
  const opacity = opts.opacity ?? 0.34;
  const color = opts.color ?? 0x1c1917;

  const lineMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
  });

  const targets = [];
  rootGroup.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (obj.userData?.noInk || obj.userData?.hasInkOutline) return;
    if (obj.name === "contact-shadow" || obj.name === "wide-horizon-skirt") return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (mat?.transparent && (mat.opacity ?? 1) < 0.75) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    const bb = obj.geometry.boundingBox;
    if (!bb) return;
    const sx = bb.max.x - bb.min.x;
    const sy = bb.max.y - bb.min.y;
    const sz = bb.max.z - bb.min.z;
    if (Math.max(sx, sy, sz) < 0.24) return;
    targets.push(obj);
  });

  for (const mesh of targets) {
    try {
      const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
      const outline = new THREE.LineSegments(edges, lineMat);
      outline.name = "toon-ink-outline";
      outline.userData.noInk = true;
      outline.raycast = () => {};
      mesh.add(outline);
      mesh.userData.hasInkOutline = true;
    } catch {
      // Skip non-standard/indexed geometries gracefully
    }
  }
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

export function disposePaintCache() {
  for (const tex of textureCache.values()) {
    tex?.dispose?.();
    releaseCanvasBacking(tex?.image);
  }
  textureCache.clear();
  for (const tile of groundGrainCache.values()) {
    releaseCanvasBacking(tile);
  }
  groundGrainCache.clear();
}
