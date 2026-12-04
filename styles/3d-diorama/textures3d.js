/**
 * Procedural PBR CanvasTexture Library for `3d-diorama` (Three.js).
 * Generates deterministic, cached tileable bump & micro-variation textures
 * (wood planks, plaster/stucco, woven fabric, asphalt, grass, brushed metal)
 * so 3D stages, props, and characters have rich surface response instead of flat plastic boxes.
 * Safely no-ops in headless Node unit tests where `document` is unavailable.
 */

const texCache = new Map();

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
 * @param {"fabric"|"wood"|"plaster"|"asphalt"|"grass"|"metal"|"tile"} kind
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
      ctx.stroke();
    }
  } else if (kind === "fabric") {
    // Fine woven crosshatch for character outfits
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const checker = ((x + y) / 4) % 2 === 0 ? 138 : 118;
        const v = checker + Math.floor((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 4, 4);
      }
    }
  } else if (kind === "tile") {
    ctx.fillStyle = "#d8d8d8";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "#525252";
    ctx.lineWidth = 4;
    for (let i = 0; i <= size; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    }
  } else if (kind === "asphalt" || kind === "grass") {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const spread = kind === "asphalt" ? 55 : 40;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, Math.floor(128 + (rand() - 0.5) * spread)));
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
      if (m.metalness >= 0.45) {
        kind = "metal";
        bumpScale = 0.008;
      } else if (child.name?.toLowerCase().includes("floor") || child.name?.toLowerCase().includes("ground")) {
        kind = defaultKind === "grass" ? "grass" : "wood";
        bumpScale = 0.022;
        repeat = 5;
      } else if (m.roughness >= 0.78) {
        kind = defaultKind;
        bumpScale = 0.018;
      }
      applyProceduralBump(THREE, m, kind, { repeatX: repeat, repeatY: repeat, bumpScale });
    }
  });
  return rootGroup;
}
