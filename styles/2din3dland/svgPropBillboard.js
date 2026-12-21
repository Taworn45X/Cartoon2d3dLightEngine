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

export const VALID_SVG_PROP_MOTIONS = ["none", "bob", "float", "spin", "wobble", "pulse", "bounce"];
export const VALID_SVG_ATTACH_PARTS = ["head", "right_hand", "left_hand", "center"];

function clamp01(v) {
  return Math.max(0, Math.min(1, Number.isFinite(Number(v)) ? Number(v) : 0));
}

function getAttachOffset(part, actorScale = 1, customOffset = null) {
  const s = Number.isFinite(Number(actorScale)) && Number(actorScale) > 0 ? Number(actorScale) : 1;
  let ox = 0;
  let oy = 0.9 * s;
  let oz = 0.08;
  switch (part) {
    case "head":
      oy = 1.62 * s;
      oz = 0.06;
      break;
    case "right_hand":
      ox = 0.42 * s;
      oy = 0.98 * s;
      oz = 0.12;
      break;
    case "left_hand":
      ox = -0.42 * s;
      oy = 0.98 * s;
      oz = 0.12;
      break;
    default:
      oy = 0.9 * s;
      oz = 0.08;
      break;
  }
  if (Array.isArray(customOffset)) {
    ox += Number(customOffset[0] ?? 0) || 0;
    oy += Number(customOffset[1] ?? 0) || 0;
    oz += Number(customOffset[2] ?? 0) || 0;
  }
  return [ox, oy, oz];
}

/**
 * Pure deterministic motion & actor-attachment evaluator for free SVG / world props.
 * Supports:
 *  - `from: [x,y,z]` -> `to: [x,y,z]` across `moveStart..moveEnd` (smoothstep)
 *  - `arcHeight` parabolic arc on Y during flight
 *  - `attachTo` + `attachPart` (`head` | `right_hand` | `left_hand` | `center`) across `attachStart..attachEnd`
 *  - `motion`: `"none" | "bob" | "float" | "spin" | "wobble" | "pulse" | "bounce"`
 *
 * @param {object} propSpec
 * @param {{ x:number, y:number, z:number, rotationY?:number }} basePl
 * @param {number} progress - Normalized shot progress 0..1
 * @param {number} t - Elapsed time in seconds
 * @param {Map<string, { x:number, y?:number, z:number, scale?:number, rotationY?:number }>} [actorStates]
 */
export function evaluateSvgPropMotion(propSpec = {}, basePl = {}, progress = 0, t = 0, actorStates = null) {
  let x = Number(basePl?.x ?? 0) || 0;
  let y = Number(basePl?.y ?? 0) || 0;
  let z = Number(basePl?.z ?? 0) || 0;
  let rotationY = Number(basePl?.rotationY ?? 0) || 0;
  let rotationZ = Number(propSpec?.rotationZ ?? 0) || 0;
  let scaleMul = 1;
  let attached = false;

  const p = clamp01(progress);
  const time = Number.isFinite(Number(t)) ? Number(t) : 0;

  const hasMove = Array.isArray(propSpec?.from) && Array.isArray(propSpec?.to);
  const moveStart = propSpec?.moveStart !== undefined ? clamp01(propSpec.moveStart) : (propSpec?.showAt !== undefined ? clamp01(propSpec.showAt) : 0);
  const moveEnd = propSpec?.moveEnd !== undefined ? clamp01(propSpec.moveEnd) : (propSpec?.hideAt !== undefined ? clamp01(propSpec.hideAt) : 1);
  const moveSpan = Math.max(0.0001, moveEnd - moveStart);

  if (hasMove) {
    const rawU = clamp01((p - moveStart) / moveSpan);
    const smooth = rawU * rawU * (3 - 2 * rawU);
    const fx = Number(propSpec.from[0] ?? x) || 0;
    const fy = Number(propSpec.from[1] ?? y) || 0;
    const fz = Number(propSpec.from[2] ?? z) || 0;
    const tx = Number(propSpec.to[0] ?? x) || 0;
    const ty = Number(propSpec.to[1] ?? y) || 0;
    const tz = Number(propSpec.to[2] ?? z) || 0;
    x = fx + (tx - fx) * smooth;
    y = fy + (ty - fy) * smooth;
    z = fz + (tz - fz) * smooth;

    const arcH = Number(propSpec?.arcHeight ?? (propSpec?.arc ? 1.25 : 0)) || 0;
    if (arcH !== 0 && p >= moveStart && p <= moveEnd) {
      y += Math.sin(rawU * Math.PI) * arcH;
    }
    if (propSpec?.tumble && p >= moveStart && p <= moveEnd) {
      const turns = Number.isFinite(Number(propSpec.tumble)) ? Number(propSpec.tumble) : 1;
      rotationZ += rawU * Math.PI * 2 * turns;
    }
  }

  const attachId = typeof propSpec?.attachTo === "string" ? propSpec.attachTo.trim() : "";
  if (attachId && actorStates && typeof actorStates.get === "function") {
    const attachStart = propSpec?.attachStart !== undefined ? clamp01(propSpec.attachStart) : 0;
    const attachEnd = propSpec?.attachEnd !== undefined ? clamp01(propSpec.attachEnd) : 1;
    if (p >= attachStart && p <= attachEnd) {
      const act = actorStates.get(attachId);
      if (act && Number.isFinite(Number(act.x)) && Number.isFinite(Number(act.z))) {
        const part = VALID_SVG_ATTACH_PARTS.includes(propSpec.attachPart) ? propSpec.attachPart : "center";
        const [ox, oy, oz] = getAttachOffset(part, act.scale ?? 1, propSpec.attachOffset);
        x = Number(act.x) + ox;
        y = (Number(act.y ?? 0) || 0) + oy;
        z = Number(act.z) + oz;
        attached = true;
      }
    }
  }

  const motion = typeof propSpec?.motion === "string" ? propSpec.motion : "none";
  const speed = Number.isFinite(Number(propSpec?.motionSpeed)) ? Number(propSpec.motionSpeed) : 1;
  const amp = Number.isFinite(Number(propSpec?.motionAmp)) ? Number(propSpec.motionAmp) : 1;
  const phase = time * speed;

  if (motion === "bob") {
    y += Math.sin(phase * 3.2) * 0.09 * amp;
  } else if (motion === "float") {
    y += Math.sin(phase * 2.0) * 0.14 * amp;
    rotationZ += Math.sin(phase * 1.4) * 0.06 * amp;
  } else if (motion === "bounce") {
    y += Math.abs(Math.sin(phase * 4.5)) * 0.18 * amp;
  } else if (motion === "spin") {
    rotationZ += phase * Math.PI * 1.2 * amp;
  } else if (motion === "wobble") {
    rotationZ += Math.sin(phase * 5.0) * 0.14 * amp;
  } else if (motion === "pulse") {
    scaleMul = 1 + Math.sin(phase * 4.0) * 0.1 * amp;
  }

  return { x, y, z, rotationY, rotationZ, scaleMul, attached };
}

export function buildSvgBackdropMesh(THREE, svgRelPath, opts = {}) {
  const cached = getCachedSvgProp(svgRelPath, opts);
  const canvas = cached?.canvas || makeFallbackCanvas(1024, 1024);
  const aspect = cached?.aspect || 1;
  const targetH = Number.isFinite(Number(opts.height)) && Number(opts.height) > 0 ? Number(opts.height) : 11.5;
  const targetW = Math.max(9.0, targetH * aspect);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(targetW, targetH);
  geo.translate(0, targetH * 0.5, 0);

  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: tex,
    side: THREE.DoubleSide,
    depthWrite: true,
    transparent: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "custom-svg-backdrop";
  mesh.position.set(0, Number(opts.y ?? -0.2), Number(opts.z ?? -5.6));
  mesh.userData.isSvgBackdrop = true;
  mesh.userData.noInk = true;
  mesh.layers?.set?.(NOINK_LAYER);
  mesh.renderOrder = -2;
  return mesh;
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
