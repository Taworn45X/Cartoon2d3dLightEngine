/**
 * 2D World-Space SVG Billboard & Framed Sign Prop Builder (shared by `2din3dland` and `3d-diorama`).
 * Preloads project-relative `.svg` files (`assets/svg/<name>.svg`), rasterizes them to crisp
 * Canvas2D buffers preserving `viewBox` aspect ratio, and maps them onto `THREE.CanvasTexture`
 * billboard or framed sign meshes with native `showAt`/`hideAt` & scene lighting integration.
 */

import { NOINK_LAYER } from "../3d-diorama/stages.js";

const svgCache = new Map();

export function resolveSvgPropUrl(svgRelPath, opts = {}) {
  if (typeof svgRelPath !== "string" || !svgRelPath.trim()) return null;
  const raw = svgRelPath.trim();
  if (raw.startsWith("data:image/svg+xml")) return raw;
  if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith("/") || raw.startsWith("\\")) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(raw)) return null;
  const cleanRel = raw.replace(/\\/g, "/").replace(/^\.\/+/, "");
  if (cleanRel.split("/").some((s) => s === "..")) return null;
  if (!/\.svg$/i.test(cleanRel)) return null;
  const baseDir = typeof opts.baseDir === "string" ? opts.baseDir.trim().replace(/\/+$/, "") : "";
  return baseDir ? `${baseDir}/${cleanRel}` : cleanRel;
}

export function parseSvgMetrics(svgText) {
  if (typeof svgText !== "string") return { width: 512, height: 512, aspect: 1 };
  const svgTagMatch = svgText.match(/<svg\b([^>]*)>/i);
  const attrs = svgTagMatch ? svgTagMatch[1] : "";
  const vbMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3], aspect: parts[2] / parts[3] };
    }
  }
  const wMatch = attrs.match(/\bwidth\s*=\s*["']([\d.]+)/i);
  const hMatch = attrs.match(/\bheight\s*=\s*["']([\d.]+)/i);
  const w = wMatch ? Number(wMatch[1]) : 512;
  const h = hMatch ? Number(hMatch[1]) : 512;
  if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
    return { width: w, height: h, aspect: w / h };
  }
  return { width: 512, height: 512, aspect: 1 };
}

export function sanitizeSvgMarkupForRaster(svgText) {
  let s = String(svgText || "");
  s = s.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  s = s.replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, "");
  s = s.replace(/\son[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
  return s;
}

export function computeSvgWorldDimensions(aspect = 1, prop = {}) {
  const safeAspect = Number.isFinite(Number(aspect)) && Number(aspect) > 0 ? Number(aspect) : 1;
  const reqW = Number(prop?.width);
  const reqH = Number(prop?.height);
  if (Number.isFinite(reqW) && reqW > 0 && Number.isFinite(reqH) && reqH > 0) {
    return { w: reqW, h: reqH };
  }
  if (Number.isFinite(reqW) && reqW > 0) {
    return { w: reqW, h: reqW / safeAspect };
  }
  if (Number.isFinite(reqH) && reqH > 0) {
    return { w: reqH * safeAspect, h: reqH };
  }
  if (safeAspect >= 1) {
    const w = 1.25;
    return { w, h: w / safeAspect };
  }
  const h = 1.35;
  return { w: h * safeAspect, h };
}

export function resolveSvgBillboardMode(prop = {}) {
  if (prop?.billboard === true || prop?.facing === "billboard") return "yaw";
  const hasFacing = typeof prop?.facing === "string" && prop.facing.trim().length > 0;
  const hasRot = typeof prop?.rotationY === "number" && Number.isFinite(prop.rotationY);
  return hasFacing || hasRot ? "fixed" : "yaw";
}

function injectExplicitSvgSize(svgText, targetW, targetH) {
  return svgText.replace(/<svg\b([^>]*)>/i, (full, attrs) => {
    const cleaned = attrs
      .replace(/\swidth\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")
      .replace(/\sheight\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
    return `<svg${cleaned} width="${targetW}" height="${targetH}">`;
  });
}

function makeFallbackCanvas(targetW = 256, targetH = 256) {
  if (typeof document === "undefined") {
    return { width: targetW, height: targetH, getContext: () => null };
  }
  const cv = document.createElement("canvas");
  cv.width = targetW;
  cv.height = targetH;
  const g = cv.getContext("2d");
  if (g) {
    g.fillStyle = "#f8fafc";
    g.fillRect(0, 0, targetW, targetH);
    g.strokeStyle = "#241726";
    g.lineWidth = Math.max(4, Math.round(Math.min(targetW, targetH) * 0.03));
    g.strokeRect(4, 4, targetW - 8, targetH - 8);
  }
  return cv;
}

export async function rasterizeSvgToCanvas(svgText, maxDim = 1024) {
  const metrics = parseSvgMetrics(svgText);
  const scale = maxDim / Math.max(metrics.width, metrics.height, 1);
  const targetW = Math.max(64, Math.round(metrics.width * Math.min(4, scale)));
  const targetH = Math.max(64, Math.round(metrics.height * Math.min(4, scale)));

  if (typeof document === "undefined" || typeof Image === "undefined" || typeof Blob === "undefined") {
    return { canvas: makeFallbackCanvas(targetW, targetH), aspect: metrics.aspect, width: targetW, height: targetH };
  }

  const safeMarkup = injectExplicitSvgSize(sanitizeSvgMarkupForRaster(svgText), targetW, targetH);
  const blob = new Blob([safeMarkup], { type: "image/svg+xml;charset=utf-8" });
  const blobUrl = URL.createObjectURL(blob);

  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (err) => reject(err || new Error("SVG image decode failed"));
      img.src = blobUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
    }
    return { canvas, aspect: metrics.aspect, width: targetW, height: targetH };
  } catch {
    return { canvas: makeFallbackCanvas(targetW, targetH), aspect: metrics.aspect, width: targetW, height: targetH };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export async function preloadSvgProp(svgRelPath, opts = {}) {
  const url = resolveSvgPropUrl(svgRelPath, opts);
  if (!url) return null;
  const cacheKey = `${opts.baseDir || ""}|${svgRelPath}`;
  if (svgCache.has(cacheKey)) return svgCache.get(cacheKey);

  const job = (async () => {
    try {
      let svgText = typeof opts.svgText === "string" ? opts.svgText : null;
      if (!svgText && typeof fetch === "function") {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        svgText = await res.text();
      }
      if (!svgText) {
        return { canvas: makeFallbackCanvas(512, 512), aspect: 1, width: 512, height: 512 };
      }
      return await rasterizeSvgToCanvas(svgText, opts.maxDim || 1024);
    } catch {
      return { canvas: makeFallbackCanvas(512, 512), aspect: 1, width: 512, height: 512 };
    }
  })();

  svgCache.set(cacheKey, job);
  return job;
}

export function getCachedSvgProp(svgRelPath, opts = {}) {
  const cacheKey = `${opts.baseDir || ""}|${svgRelPath}`;
  const entry = svgCache.get(cacheKey);
  if (!entry || typeof entry.then === "function") return null;
  return entry;
}

export function clearSvgPropCache() {
  svgCache.clear();
}

// Wrap preloadSvgProp so resolved results are stored synchronously for buildSvgPropBillboard
export async function preloadSvgPropResolved(svgRelPath, opts = {}) {
  const res = await preloadSvgProp(svgRelPath, opts);
  const cacheKey = `${opts.baseDir || ""}|${svgRelPath}`;
  if (res) svgCache.set(cacheKey, res);
  return res;
}

export function buildSvgPropBillboard(THREE, prop = {}, opts = {}) {
  const cached = getCachedSvgProp(prop.svg, opts);
  const canvas = cached?.canvas || makeFallbackCanvas(512, 512);
  const aspect = cached?.aspect || 1;
  const { w, h } = computeSvgWorldDimensions(aspect, prop);

  const group = new THREE.Group();
  group.name = prop.id || "svg-billboard";
  group.userData.isSvgBillboard = true;
  group.userData.billboardMode = resolveSvgBillboardMode(prop);
  group.userData.svg = prop.svg;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h * 0.5, 0);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    alphaTest: 0.08,
    transparent: true,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const cardMesh = new THREE.Mesh(geo, mat);
  cardMesh.name = `${group.name}-plane`;
  cardMesh.castShadow = true;
  cardMesh.receiveShadow = true;
  cardMesh.userData.noInk = true;
  cardMesh.layers?.set?.(NOINK_LAYER);
  cardMesh.renderOrder = 1.1;

  if (prop.framed) {
    cardMesh.position.z = 0.012;
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x241726,
      roughness: 0.55,
      metalness: 0.15,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.85,
      metalness: 0.02,
    });
    const frameT = 0.045;
    const frameD = 0.04;
    const backing = new THREE.Mesh(new THREE.BoxGeometry(w + frameT, h + frameT, 0.018), backMat);
    backing.position.set(0, h * 0.5, -0.004);
    backing.castShadow = true;
    backing.receiveShadow = true;

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 2, frameT, frameD), frameMat);
    topBar.position.set(0, h + frameT * 0.5, 0);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 2, frameT, frameD), frameMat);
    botBar.position.set(0, -frameT * 0.5, 0);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, h, frameD), frameMat);
    leftBar.position.set(-w * 0.5 - frameT * 0.5, h * 0.5, 0);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, h, frameD), frameMat);
    rightBar.position.set(w * 0.5 + frameT * 0.5, h * 0.5, 0);

    for (const part of [backing, topBar, botBar, leftBar, rightBar]) {
      part.castShadow = true;
      part.receiveShadow = true;
      group.add(part);
    }
  }

  group.add(cardMesh);
  return group;
}

export function updateSvgBillboardFacing(propObj, camera, THREE = null) {
  if (!propObj || !propObj.visible || !propObj.userData?.isSvgBillboard) return;
  if (propObj.userData.billboardMode !== "yaw" || !camera) return;
  let wx = propObj.position.x;
  let wz = propObj.position.z;
  if (THREE && typeof propObj.getWorldPosition === "function") {
    const wp = new THREE.Vector3();
    propObj.getWorldPosition(wp);
    wx = wp.x;
    wz = wp.z;
  } else if (propObj.parent?.position) {
    wx += propObj.parent.position.x;
    wz += propObj.parent.position.z;
  }
  const dx = camera.position.x - wx;
  const dz = camera.position.z - wz;
  if (Math.hypot(dx, dz) > 1e-4) {
    propObj.rotation.y = Math.atan2(dx, dz);
  }
}
