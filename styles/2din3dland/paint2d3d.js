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
let globalSkipInkEdges = false;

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

/**
 * Create/fetch a cached Canvas2D procedural ground texture for the wide terrain skirt.
 */
export function getWideGroundTexture(THREE, kind = "grass", baseHex = "#4f7a3e") {
  const key = `${kind}|${baseHex}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 512;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const g = cv.getContext("2d");
  const rng = makePrng(key.length * 131 + key.charCodeAt(0));

  g.fillStyle = baseHex;
  g.fillRect(0, 0, size, size);

  if (kind === "grass") {
    for (let i = 0; i < 65; i++) {
      g.fillStyle = pick(rng, ["rgba(96,160,60,0.22)", "rgba(38,85,30,0.18)", "rgba(150,205,95,0.16)"]);
      g.beginPath();
      g.ellipse(rng() * size, rng() * size, 28 + rng() * 54, 16 + rng() * 28, rng() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.lineCap = "round";
    for (let i = 0; i < 1400; i++) {
      const x = rng() * size;
      const y = rng() * size;
      g.strokeStyle = pick(rng, ["rgba(40,80,28,0.4)", "rgba(145,205,92,0.35)"]);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rng() - 0.5) * 4, y - (5 + rng() * 8));
      g.stroke();
    }
  } else if (kind === "dirt" || kind === "sand") {
    for (let i = 0; i < 80; i++) {
      g.fillStyle = pick(rng, ["rgba(0,0,0,0.08)", "rgba(255,255,255,0.07)"]);
      g.beginPath();
      g.ellipse(rng() * size, rng() * size, 20 + rng() * 48, 12 + rng() * 24, rng() * 3, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = pick(rng, ["rgba(60,42,24,0.24)", "rgba(255,240,210,0.2)"]);
      g.fillRect(rng() * size, rng() * size, 2 + rng() * 3, 2 + rng() * 3);
    }
  } else if (kind === "asphalt") {
    for (let i = 0; i < 1100; i++) {
      g.fillStyle = pick(rng, ["rgba(0,0,0,0.14)", "rgba(255,255,255,0.08)"]);
      g.fillRect(rng() * size, rng() * size, 2 + rng() * 2, 2 + rng() * 2);
    }
  } else {
    // stone / tile
    for (let row = 0; row < 8; row++) {
      let x = row % 2 ? -40 : 0;
      while (x < size) {
        const w = 78 + rng() * 60;
        g.fillStyle = pick(rng, ["rgba(255,255,255,0.07)", "rgba(0,0,0,0.07)"]);
        g.fillRect(x + 3, row * 64 + 3, w - 6, 58);
        g.strokeStyle = "rgba(24,22,28,0.16)";
        g.lineWidth = 2;
        g.strokeRect(x + 3, row * 64 + 3, w - 6, 58);
        x += w;
      }
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.anisotropy = 4;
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

export function disposePaintCache() {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}
