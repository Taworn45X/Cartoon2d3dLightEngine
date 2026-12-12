/**
 * Thai Vernacular 3D Prop Kit for `3d-diorama` stages.
 * Shared builders for Thai sois, lonely highways, Isaan rice fields and abandoned stilt houses:
 * concrete power poles + transformers + tangled wires, single-arm sodium lamps with light cones,
 * readable km stones / curve-warning / highway signs (CanvasTexture), roadside salas, zinc fences,
 * drains + manholes, meters, parked motorbikes / street carts, rice clumps (instanced), field huts,
 * scarecrows, fish traps, rain trees, toddy palms, banana groves, bamboo clumps, spirit shrines,
 * clay jars, layered mountain ranges and ground mist.
 *
 * Every CanvasTexture path is wrapped in `if (tex)` so headless Node builds never crash.
 */

import {
  makeThaiSurfaceMaterial,
  getSoftGlowTexture,
  getPuddleReflectionTexture,
  getMistTexture,
} from "./textures3d.js";

// ---------------------------------------------------------------------------
// Kit: per-stage material cache + deterministic RNG
// ---------------------------------------------------------------------------

export function makeKit(THREE, seed = 1) {
  const cache = new Map();
  let s = (seed >>> 0) || 1;
  const kit = {
    THREE,
    rand() {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    },
    mat(key, params) {
      if (!cache.has(key)) cache.set(key, new THREE.MeshStandardMaterial(params));
      return cache.get(key);
    },
    surf(kind, repeatX, repeatY, fallbackColor, extra = {}) {
      const key = `surf|${kind}|${repeatX}|${repeatY}|${extra.tint ?? ""}|${extra.side ?? ""}`;
      if (!cache.has(key)) {
        cache.set(key, makeThaiSurfaceMaterial(THREE, kind, { repeatX, repeatY, fallbackColor, ...extra }));
      }
      return cache.get(key);
    },
    glow(key, color, emissiveIntensity = 1.4) {
      return kit.mat(`glow|${key}`, { color, emissive: color, emissiveIntensity, roughness: 0.4 });
    },
  };
  return kit;
}

export function box(K, g, w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new K.THREE.Mesh(new K.THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  g.add(mesh);
  return mesh;
}

export function cyl(K, g, rt, rb, h, seg, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new K.THREE.Mesh(new K.THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  g.add(mesh);
  return mesh;
}

function group(K, parent, x, y, z, ry = 0, scale = 1) {
  const gr = new K.THREE.Group();
  gr.position.set(x, y, z);
  if (ry) gr.rotation.y = ry;
  if (scale !== 1) gr.scale.setScalar(scale);
  parent.add(gr);
  return gr;
}

/** Sagging cable between two world points (TubeGeometry when available, else segments). */
export function sagWire(K, g, a, b, sag = 0.3, radius = 0.012, m = null) {
  const { THREE } = K;
  const wireMat = m || K.mat("wire", { color: 0x0b0d12, roughness: 0.7, metalness: 0.2 });
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag * 2, (a[2] + b[2]) / 2];
  if (THREE.TubeGeometry && THREE.QuadraticBezierCurve3 && THREE.Vector3) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(...a),
      new THREE.Vector3(...mid),
      new THREE.Vector3(...b)
    );
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, radius, 4, false), wireMat);
    g.add(mesh);
    return mesh;
  }
  // Fallback: straight segment (headless stub THREE)
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return box(K, g, radius * 2, radius * 2, len, wireMat, mid[0], (a[1] + b[1]) / 2 - sag, mid[2]);
}

// ---------------------------------------------------------------------------
// Signage (CanvasTexture, readable Thai text)
// ---------------------------------------------------------------------------

const signCache = new Map();

export function makeCanvasSign(THREE, key, w, h, drawFn) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  if (signCache.has(key)) return signCache.get(key);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  signCache.set(key, tex);
  return tex;
}

function signPlane(K, g, tex, w, h, x, y, z, ry = 0, opts = {}) {
  const { THREE } = K;
  const params = { map: tex, roughness: 0.55, side: THREE.DoubleSide };
  if (opts.alphaTest) {
    params.transparent = false;
    params.alphaTest = opts.alphaTest;
  }
  if (opts.emissive) {
    params.emissive = 0xffffff;
    params.emissiveMap = tex;
    params.emissiveIntensity = opts.emissive;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial(params));
  mesh.position.set(x, y, z);
  if (ry) mesh.rotation.y = ry;
  g.add(mesh);
  return mesh;
}

const THAI_FONT = "Kanit, 'Noto Sans Thai', Tahoma, sans-serif";

/** Thai highway kilometre stone (หลักกิโลเมตร) — white concrete with black lettering. */
export function addKmStone(K, g, x, z, ry = 0, { route = "2", place = "ขอนแก่น", km = "12" } = {}) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  const white = K.mat("kmWhite", { color: 0xf1f5f9, roughness: 0.62 });
  const cap = K.mat("kmCap", { color: 0x1d4ed8, roughness: 0.5 });
  box(K, gr, 0.42, 0.72, 0.18, white, 0, 0.36, 0);
  const top = cyl(K, gr, 0.21, 0.21, 0.18, 16, cap, 0, 0.72, 0, Math.PI / 2, 0, 0);
  top.scale.set(1, 1, 1);
  box(K, gr, 0.5, 0.06, 0.26, K.mat("kmBase", { color: 0x64748b, roughness: 0.9 }), 0, 0.03, 0);
  const tex = makeCanvasSign(THREE, `km|${route}|${place}|${km}`, 256, 384, (ctx, w, h) => {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(0, 0, w, 92);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold 64px ${THAI_FONT}`;
    ctx.fillText(route, w / 2, 50);
    ctx.fillStyle = "#0f172a";
    ctx.font = `bold 44px ${THAI_FONT}`;
    ctx.fillText(place, w / 2, 150);
    ctx.font = `bold 124px ${THAI_FONT}`;
    ctx.fillText(km, w / 2, 262);
    ctx.font = `bold 40px ${THAI_FONT}`;
    ctx.fillText("กม.", w / 2, 352);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  });
  if (tex) {
    signPlane(K, gr, tex, 0.38, 0.57, 0, 0.47, 0.092);
    signPlane(K, gr, tex, 0.38, 0.57, 0, 0.47, -0.092, Math.PI);
  }
  return gr;
}

/** Yellow diamond curve-warning sign (ป้ายโค้งอันตราย) + text plate. */
export function addCurveWarningSign(K, g, x, z, ry = 0, { dir = "left", label = "โค้งอันตราย" } = {}) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  const pole = K.mat("signPole", { color: 0x94a3b8, roughness: 0.4, metalness: 0.6 });
  cyl(K, gr, 0.035, 0.035, 2.3, 8, pole, 0, 1.15, -0.03);
  const tex = makeCanvasSign(THREE, `curve|${dir}`, 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#111111";
    ctx.fillRect(-88, -88, 176, 176);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-80, -80, 160, 160);
    ctx.restore();
    ctx.strokeStyle = "#111111";
    ctx.fillStyle = "#111111";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    const s = dir === "left" ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(w / 2 - s * 18, h * 0.78);
    ctx.lineTo(w / 2 - s * 18, h * 0.52);
    ctx.quadraticCurveTo(w / 2 - s * 18, h * 0.36, w / 2 + s * 22, h * 0.34);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w / 2 + s * 52, h * 0.34);
    ctx.lineTo(w / 2 + s * 14, h * 0.2);
    ctx.lineTo(w / 2 + s * 14, h * 0.48);
    ctx.closePath();
    ctx.fill();
  });
  const plate = makeCanvasSign(THREE, `curveplate|${label}`, 256, 96, (ctx, w, h) => {
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = "#111";
    ctx.font = `bold 46px ${THAI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2 + 2);
  });
  if (tex) {
    signPlane(K, gr, tex, 0.95, 0.95, 0, 2.05, 0.0, 0, { alphaTest: 0.5 });
  } else {
    box(K, gr, 0.66, 0.66, 0.03, K.mat("warnYellow", { color: 0xfacc15, roughness: 0.5 }), 0, 2.05, 0, 0, 0, Math.PI / 4);
  }
  if (plate) signPlane(K, gr, plate, 0.72, 0.27, 0, 1.38, 0.0);
  else box(K, gr, 0.72, 0.27, 0.03, K.mat("warnYellow", { color: 0xfacc15, roughness: 0.5 }), 0, 1.38, 0);
  return gr;
}

/** Green Thai highway direction sign on two posts. */
export function addHighwaySign(K, g, x, z, ry = 0, lines = ["ขอนแก่น 12 กม.", "อุดรธานี 128"], scale = 1) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry, scale);
  const pole = K.mat("signPole", { color: 0x94a3b8, roughness: 0.4, metalness: 0.6 });
  for (const px of [-0.7, 0.7]) cyl(K, gr, 0.05, 0.05, 3.2, 8, pole, px, 1.6, -0.06);
  const tex = makeCanvasSign(THREE, `hwy|${lines.join("|")}`, 512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#166534";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.font = `bold 56px ${THAI_FONT}`;
    lines.forEach((ln, i) => {
      ctx.textAlign = "left";
      ctx.fillText(ln, 36, 74 + i * 104);
    });
    ctx.font = `bold 64px ${THAI_FONT}`;
    ctx.textAlign = "right";
    ctx.fillText("↑", w - 34, 74);
    ctx.fillText("↗", w - 34, 178);
  });
  if (tex) signPlane(K, gr, tex, 2.0, 1.0, 0, 2.75, 0);
  else box(K, gr, 2.0, 1.0, 0.05, K.mat("hwyGreen", { color: 0x166534, roughness: 0.5 }), 0, 2.75, 0);
  box(K, gr, 2.05, 1.05, 0.04, K.mat("signBack", { color: 0x64748b, roughness: 0.5, metalness: 0.4 }), 0, 2.75, -0.03);
  return gr;
}

/** Blue Thai soi street-name sign on a short pole. */
export function addSoiSign(K, g, x, z, ry = 0, { main = "ซอย 9", sub = "ซอยสุขใจ" } = {}) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  cyl(K, gr, 0.04, 0.04, 2.6, 8, K.mat("signPole", { color: 0x94a3b8, roughness: 0.4, metalness: 0.6 }), 0, 1.3, -0.04);
  const tex = makeCanvasSign(THREE, `soi|${main}|${sub}`, 384, 192, (ctx, w, h) => {
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 7;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold 66px ${THAI_FONT}`;
    ctx.fillText(main, w / 2, 70);
    ctx.font = `bold 38px ${THAI_FONT}`;
    ctx.fillStyle = "#fde68a";
    ctx.fillText(sub, w / 2, 140);
  });
  if (tex) signPlane(K, gr, tex, 0.9, 0.45, 0, 2.45, 0);
  else box(K, gr, 0.9, 0.45, 0.04, K.mat("soiBlue", { color: 0x1e3a8a, roughness: 0.5 }), 0, 2.45, 0);
  return gr;
}

/** Wall poster / notice board (ประกาศ) using CanvasTexture. */
export function addWallNotice(K, g, x, y, z, ry, w, h, key, drawFn, emissive = 0) {
  const tex = makeCanvasSign(K.THREE, key, 256, Math.round((256 * h) / w), drawFn);
  if (tex) return signPlane(K, g, tex, w, h, x, y, z, ry, emissive ? { emissive } : {});
  return box(K, g, w, h, 0.02, K.mat("noticePaper", { color: 0xe7e5e4, roughness: 0.9 }), x, y, z, 0, ry, 0);
}

// ---------------------------------------------------------------------------
// Light: cones, pools, lamps
// ---------------------------------------------------------------------------

/**
 * Volumetric-looking light cone from a lamp head down to the ground + glowing ground pool.
 * `light` adds a real SpotLight (keep to 2-4 per stage for performance).
 */
export function addLightCone(K, g, x, y, z, { radius = 1.8, color = 0xffa53a, opacity = 0.11, light = false, intensity = 14, distance = 10, poolOpacity = 0.55 } = {}) {
  const { THREE } = K;
  const coneMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, y, 28, 1, true), coneMat);
  cone.position.set(x, y / 2, z);
  cone.renderOrder = 2;
  g.add(cone);
  // Inner brighter core cone
  const core = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.45, y, 20, 1, true), coneMat.clone());
  core.material.opacity = opacity * 0.9;
  core.position.copy(cone.position);
  core.renderOrder = 2;
  g.add(core);

  const poolTex = getSoftGlowTexture(THREE, "pool");
  const poolMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: poolOpacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  if (poolTex) poolMat.map = poolTex;
  else poolMat.opacity = poolOpacity * 0.35;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.35, 32), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(x, 0.025, z);
  pool.renderOrder = 1;
  g.add(pool);

  if (light && THREE.SpotLight) {
    const spot = new THREE.SpotLight(color, intensity, distance, Math.atan(radius * 1.25 / y), 0.55, 1.4);
    spot.position.set(x, y, z);
    spot.target.position.set(x, 0, z);
    g.add(spot, spot.target);
  }
  return cone;
}

/** Galvanized single-arm street lamp (เสาไฟกิ่งเดี่ยว) with sodium head + light cone. */
export function addSingleArmLamp(K, g, x, z, side = 1, { height = 5.2, armLen = 1.5, color = 0xffa53a, light = false, broken = false, coneRadius = 1.9 } = {}) {
  const pole = K.mat("lampPole", { color: 0x8b95a1, roughness: 0.42, metalness: 0.7 });
  cyl(K, g, 0.06, 0.1, height, 10, pole, x, height / 2, z);
  cyl(K, g, 0.16, 0.18, 0.5, 10, K.mat("lampBase", { color: 0x9ca3af, roughness: 0.85 }), x, 0.25, z);
  // Curved arm (2 segments)
  box(K, g, 0.06, 0.06, 0.7, pole, x + side * 0.22, height + 0.18, z, 0, Math.PI / 2, side * 0.55);
  box(K, g, armLen, 0.06, 0.06, pole, x + side * (0.45 + armLen / 2), height + 0.36, z);
  const hx = x + side * (0.45 + armLen);
  box(K, g, 0.5, 0.12, 0.24, K.mat("lampHead", { color: 0x475569, roughness: 0.5, metalness: 0.5 }), hx, height + 0.32, z);
  const bulb = broken
    ? K.mat("lampDead", { color: 0x3f3f46, roughness: 0.5 })
    : K.glow(`lampBulb${color}`, color, 2.2);
  box(K, g, 0.42, 0.04, 0.18, bulb, hx, height + 0.25, z);
  if (!broken && coneRadius > 0) addLightCone(K, g, hx, height + 0.22, z, { radius: coneRadius, color, light });
  return [hx, height + 0.25, z];
}

// ---------------------------------------------------------------------------
// Utility poles, transformers, tangled wires, meters
// ---------------------------------------------------------------------------

/**
 * Thai square concrete utility pole (เสาไฟฟ้าคอนกรีต) with cross-arms, insulators,
 * optional pole-mounted transformer, slack cable coils and meter boxes.
 * Returns attachment points for wires: { arms: [[x,y,z]...], low: [[x,y,z]...] }
 */
export function addConcretePole(K, g, x, z, { height = 7.2, transformer = false, coils = true, meters = 0, lampSide = 0, lamp = false, lampColor = 0xffa53a, armDir = 1 } = {}) {
  const concrete = K.surf("old_concrete", 1, 3, 0xa8a29e, { roughness: 0.92 });
  const armMat = K.mat("poleArm", { color: 0x6b7280, roughness: 0.55, metalness: 0.5 });
  const insMat = K.mat("insulator", { color: 0xe2e8f0, roughness: 0.3 });
  const pole = box(K, g, 0.24, height, 0.24, concrete, x, height / 2, z);
  pole.scale.set(1, 1, 1);
  // Step bolts climbing the pole
  for (let y = 2.2; y < height - 0.6; y += 0.45) {
    box(K, g, 0.2, 0.025, 0.025, armMat, x, y, z + ((Math.round(y * 10) % 2) ? 0.13 : -0.13), 0, Math.PI / 2, 0);
  }
  const arms = [];
  const low = [];
  for (const [ay, half] of [[height - 0.25, 0.85], [height - 0.9, 0.65]]) {
    box(K, g, half * 2, 0.1, 0.1, armMat, x, ay, z);
    for (const dx of [-half + 0.08, -half * 0.35, half * 0.35, half - 0.08]) {
      cyl(K, g, 0.035, 0.045, 0.14, 8, insMat, x + dx, ay + 0.12, z);
      arms.push([x + dx, ay + 0.18, z]);
    }
  }
  // Telecom / cable-TV bundle bracket lower down
  box(K, g, 0.5, 0.06, 0.06, armMat, x, height - 2.1, z);
  low.push([x - 0.2, height - 2.1, z], [x + 0.2, height - 2.1, z], [x, height - 2.3, z]);

  if (transformer) {
    const tankMat = K.mat("transformer", { color: 0x8a949e, roughness: 0.45, metalness: 0.55 });
    const finMat = K.mat("transformerFin", { color: 0x5b6470, roughness: 0.5, metalness: 0.5 });
    const ty = height - 2.9;
    const tx = x + armDir * 0.42;
    box(K, g, 0.7, 0.08, 0.5, armMat, x + armDir * 0.3, ty - 0.48, z);
    cyl(K, g, 0.28, 0.28, 0.85, 14, tankMat, tx, ty, z);
    cyl(K, g, 0.3, 0.3, 0.06, 14, finMat, tx, ty + 0.45, z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      box(K, g, 0.04, 0.6, 0.12, finMat, tx + Math.cos(a) * 0.3, ty, z + Math.sin(a) * 0.3, 0, -a, 0);
    }
    for (const bx of [-0.12, 0, 0.12]) cyl(K, g, 0.03, 0.04, 0.2, 8, insMat, tx + bx, ty + 0.56, z);
    // Drop leads from transformer to the arm
    for (const bx of [-0.12, 0.12]) sagWire(K, g, [tx + bx, ty + 0.64, z], [x + bx * 2, height - 0.9, z], 0.05, 0.01);
    // Fuse cut-outs
    for (const bx of [-0.45, 0.45]) box(K, g, 0.05, 0.22, 0.05, insMat, x + bx, height - 1.25, z);
  }
  if (coils) {
    const coilMat = K.mat("wire", { color: 0x0b0d12, roughness: 0.7, metalness: 0.2 });
    const { THREE } = K;
    for (const [cy, r, dz] of [[height - 2.55, 0.28, 0.16], [height - 2.9, 0.2, -0.15]]) {
      const torus = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 6, 18), coilMat);
      torus.position.set(x + 0.02, cy, z + dz);
      torus.rotation.set(Math.PI / 2 + 0.25, 0, 0.3);
      g.add(torus);
      const torus2 = torus.clone();
      torus2.scale.setScalar(0.85);
      torus2.position.y -= 0.05;
      g.add(torus2);
    }
  }
  for (let i = 0; i < meters; i++) addElectricMeter(K, g, x + 0.14, 1.55 + i * 0.42, z + 0.14, Math.PI / 4);
  let lampHead = null;
  if (lamp) {
    const side = lampSide || 1;
    const ly = height - 3.4;
    box(K, g, 1.3, 0.06, 0.06, armMat, x + side * 0.65, ly + 0.2, z, 0, 0, side * 0.18);
    const hx = x + side * 1.3;
    box(K, g, 0.48, 0.12, 0.22, K.mat("lampHead", { color: 0x475569, roughness: 0.5, metalness: 0.5 }), hx, ly + 0.32, z);
    box(K, g, 0.4, 0.04, 0.17, K.glow(`lampBulb${lampColor}`, lampColor, 2.2), hx, ly + 0.25, z);
    lampHead = [hx, ly + 0.22, z];
  }
  return { arms, low, lampHead };
}

/** Wire a row of poles (same attachment layout) with messy sagging cables. */
export function wirePoleRun(K, g, poles, { extraSlack = 0, bundles = 3 } = {}) {
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    const n = Math.min(a.arms.length, b.arms.length);
    for (let k = 0; k < n; k++) {
      const len = Math.hypot(b.arms[k][0] - a.arms[k][0], b.arms[k][2] - a.arms[k][2]);
      sagWire(K, g, a.arms[k], b.arms[k], 0.05 * len * (0.7 + K.rand() * 0.5) + extraSlack, 0.011);
    }
    // Thick droopy telecom bundles (สายสื่อสารพันยุ่ง)
    for (let k = 0; k < Math.min(a.low.length, b.low.length); k++) {
      const len = Math.hypot(b.low[k][0] - a.low[k][0], b.low[k][2] - a.low[k][2]);
      for (let j = 0; j < bundles; j++) {
        const jit = (K.rand() - 0.5) * 0.08;
        sagWire(K, g, [a.low[k][0] + jit, a.low[k][1] - j * 0.04, a.low[k][2]], [b.low[k][0] - jit, b.low[k][1] - j * 0.05, b.low[k][2]], 0.09 * len * (0.8 + K.rand() * 0.7) + extraSlack, 0.018 + j * 0.006);
      }
    }
  }
}

export function addElectricMeter(K, g, x, y, z, ry = 0) {
  const gr = group(K, g, x, y, z, ry);
  box(K, gr, 0.22, 0.32, 0.12, K.mat("meterBox", { color: 0x9ca3af, roughness: 0.5, metalness: 0.3 }), 0, 0, 0);
  cyl(K, gr, 0.07, 0.07, 0.03, 14, K.mat("meterGlass", { color: 0xcbd5e1, roughness: 0.08, metalness: 0.4, emissive: 0x1e293b, emissiveIntensity: 0.3 }), 0, 0.04, 0.065, Math.PI / 2, 0, 0);
  box(K, gr, 0.1, 0.03, 0.02, K.mat("meterDial", { color: 0x0f172a, roughness: 0.4 }), 0, -0.08, 0.065);
  return gr;
}

/** Blue PWA water meter (มิเตอร์น้ำประปา) with pipe stub at the wall base. */
export function addWaterMeter(K, g, x, z, ry = 0) {
  const gr = group(K, g, x, 0, z, ry);
  const blue = K.mat("pwaBlue", { color: 0x1d4ed8, roughness: 0.45, metalness: 0.2 });
  const pipe = K.mat("pvcPipe", { color: 0x2563eb, roughness: 0.4 });
  box(K, gr, 0.42, 0.22, 0.32, K.surf("old_concrete", 1, 1, 0x9ca3af), 0, 0.11, 0);
  cyl(K, gr, 0.07, 0.07, 0.12, 12, blue, 0, 0.28, 0);
  cyl(K, gr, 0.055, 0.055, 0.02, 12, K.mat("meterGlass", { color: 0xcbd5e1, roughness: 0.08, metalness: 0.4 }), 0, 0.35, 0);
  cyl(K, gr, 0.025, 0.025, 0.5, 8, pipe, -0.25, 0.28, 0, 0, 0, Math.PI / 2);
  cyl(K, gr, 0.025, 0.025, 0.6, 8, pipe, -0.5, 0.55, 0);
  return gr;
}

// ---------------------------------------------------------------------------
// Soi / alley street furniture
// ---------------------------------------------------------------------------

/** Old corrugated zinc fence (รั้วสังกะสี) along Z, with timber rails and rusty sheets. */
export function addZincFenceZ(K, g, x, z0, z1, h = 2.2, facing = 1) {
  const zinc = K.surf("zinc", 2, 1, 0x9ca3af, { roughness: 0.55, metalness: 0.45 });
  const timber = K.surf("wood_old", 1, 1, 0x5b4636);
  const len = Math.abs(z1 - z0);
  const n = Math.max(1, Math.round(len / 0.9));
  const step = len / n;
  const zs = Math.min(z0, z1);
  for (let i = 0; i < n; i++) {
    const zc = zs + step * (i + 0.5);
    const tilt = (K.rand() - 0.5) * 0.06;
    const hh = h * (0.9 + K.rand() * 0.12);
    box(K, g, 0.03, hh, step + 0.04, zinc, x + facing * (i % 2 ? 0.015 : 0), hh / 2, zc, tilt, 0, (K.rand() - 0.5) * 0.04);
  }
  for (let zp = zs; zp <= zs + len + 0.01; zp += 1.8) box(K, g, 0.09, h + 0.15, 0.09, timber, x - facing * 0.06, (h + 0.15) / 2, zp);
  for (const ry of [0.45, h - 0.35]) box(K, g, 0.06, 0.08, len, timber, x - facing * 0.06, ry, zs + len / 2);
}

/** Concrete drain gutter with perforated slab covers (รางระบายน้ำ) along Z. */
export function addDrainZ(K, g, x, z0, z1, width = 0.4) {
  const concrete = K.surf("old_concrete", 1, 4, 0x8f8b84);
  const dark = K.mat("drainDark", { color: 0x07090c, roughness: 0.9 });
  const len = Math.abs(z1 - z0);
  const zc = (z0 + z1) / 2;
  box(K, g, width + 0.12, 0.05, len, concrete, x, 0.012, zc);
  for (let z = Math.min(z0, z1) + 0.35; z < Math.max(z0, z1); z += 0.62) {
    box(K, g, width, 0.02, 0.55, concrete, x, 0.045, z);
    for (const dx of [-width * 0.25, 0, width * 0.25]) box(K, g, 0.06, 0.022, 0.32, dark, x + dx, 0.05, z);
  }
}

/** Cast-iron round manhole lid (ฝาท่อ). */
export function addManhole(K, g, x, z, r = 0.38) {
  const { THREE } = K;
  const iron = K.mat("manhole", { color: 0x2b2f36, roughness: 0.55, metalness: 0.6 });
  const rim = K.mat("manholeRim", { color: 0x55524c, roughness: 0.8 });
  cyl(K, g, r + 0.06, r + 0.06, 0.02, 24, rim, x, 0.012, z);
  cyl(K, g, r, r, 0.03, 24, iron, x, 0.022, z);
  const tex = makeCanvasSign(THREE, "manhole-lid", 128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#2b2f36";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#5b616b";
    ctx.lineWidth = 4;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath(); ctx.arc(w / 2, h / 2, i * 13, 0, Math.PI * 2); ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(w / 2, h / 2); ctx.lineTo(w / 2 + Math.cos(a) * 60, h / 2 + Math.sin(a) * 60); ctx.stroke();
    }
    ctx.fillStyle = "#8b919a";
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("กปน.", w / 2, h / 2 + 6);
  });
  if (tex) {
    const lid = new THREE.Mesh(new THREE.CircleGeometry(r * 0.98, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.55 }));
    lid.rotation.x = -Math.PI / 2;
    lid.position.set(x, 0.039, z);
    g.add(lid);
  }
}

/** Wet puddle that mirrors neon/lamp light (CanvasTexture smear + glossy base). */
export function addReflectivePuddle(K, g, x, z, sx, sz, colors, key, ry = 0) {
  const { THREE } = K;
  const base = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 24),
    new THREE.MeshStandardMaterial({ color: 0x0b1020, roughness: 0.04, metalness: 0.92 })
  );
  base.rotation.set(-Math.PI / 2, 0, ry);
  base.scale.set(sx * 0.9, sz * 0.9, 1);
  base.position.set(x, 0.014, z);
  g.add(base);
  const tex = getPuddleReflectionTexture(THREE, key, colors);
  if (tex) {
    const refl = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.95, blending: THREE.AdditiveBlending })
    );
    refl.rotation.set(-Math.PI / 2, 0, ry);
    refl.scale.set(sx * 1.15, sz * 1.15, 1);
    refl.position.set(x, 0.02, z);
    refl.renderOrder = 1;
    g.add(refl);
  }
  return base;
}

/** Parked Thai step-through motorbike (มอเตอร์ไซค์แบบเวฟ) oriented along +Z. */
export function addMotorbike(K, g, x, z, ry = 0, color = 0xb91c1c) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  const tyre = K.mat("tyre", { color: 0x111317, roughness: 0.85 });
  const chrome = K.mat("chrome", { color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
  const body = K.mat(`bikeBody${color}`, { color, roughness: 0.35, metalness: 0.3 });
  const black = K.mat("bikeBlack", { color: 0x1f2937, roughness: 0.6 });
  for (const wz of [-0.6, 0.6]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.07, 8, 20), tyre);
    wheel.position.set(0, 0.32, wz);
    wheel.rotation.y = Math.PI / 2;
    gr.add(wheel);
    cyl(K, gr, 0.08, 0.08, 0.1, 10, chrome, 0, 0.32, wz, 0, 0, Math.PI / 2);
  }
  box(K, gr, 0.22, 0.26, 0.7, body, 0, 0.55, -0.12);
  box(K, gr, 0.26, 0.12, 0.62, black, 0, 0.74, -0.24);
  box(K, gr, 0.2, 0.42, 0.18, body, 0, 0.62, 0.42, -0.3, 0, 0);
  box(K, gr, 0.12, 0.08, 0.5, black, 0, 0.42, 0.02, 0.1, 0, 0);
  cyl(K, gr, 0.02, 0.02, 0.62, 8, chrome, 0, 1.0, 0.52, 0, 0, Math.PI / 2);
  box(K, gr, 0.18, 0.16, 0.12, body, 0, 0.92, 0.6);
  box(K, gr, 0.1, 0.07, 0.03, K.glow("bikeHead", 0xfef9c3, 0.5), 0, 0.92, 0.67);
  box(K, gr, 0.1, 0.05, 0.03, K.glow("bikeTail", 0xdc2626, 0.6), 0, 0.72, -0.62);
  cyl(K, gr, 0.03, 0.04, 0.5, 8, chrome, 0.13, 0.28, -0.32, Math.PI / 2, 0, 0);
  // Side stand lean
  gr.rotation.z = 0.12;
  return gr;
}

/** Thai street-food push cart (รถเข็นขายของ) with glass case + faded umbrella. */
export function addStreetCart(K, g, x, z, ry = 0, { umbrella = true, lit = false } = {}) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  const steel = K.mat("cartSteel", { color: 0xa8b0b8, roughness: 0.35, metalness: 0.75 });
  const glass = K.mat("cartGlass", { color: 0xbfdbfe, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35 });
  const tyre = K.mat("tyre", { color: 0x111317, roughness: 0.85 });
  box(K, gr, 1.3, 0.08, 0.7, steel, 0, 0.82, 0);
  box(K, gr, 1.3, 0.6, 0.7, K.mat("cartBody", { color: 0x0f766e, roughness: 0.6 }), 0, 0.5, 0);
  box(K, gr, 1.1, 0.48, 0.55, glass, 0, 1.1, 0);
  for (const wx of [-0.5, 0.5]) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 6, 16), tyre);
    w.position.set(wx, 0.18, 0.36);
    gr.add(w);
  }
  box(K, gr, 0.04, 0.04, 0.6, steel, -0.85, 0.88, 0, 0, Math.PI / 2, 0);
  if (lit) {
    box(K, gr, 0.9, 0.03, 0.05, K.glow("cartTube", 0xe0f2fe, 1.6), 0, 1.36, 0);
  }
  if (umbrella) {
    cyl(K, gr, 0.02, 0.02, 1.4, 6, steel, 0.5, 1.5, 0);
    const u = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.32, 8), K.mat("umbrella", { color: 0xb45309, roughness: 0.7, side: THREE.DoubleSide }));
    u.position.set(0.5, 2.25, 0);
    gr.add(u);
  }
  return gr;
}

/** Orange convex traffic mirror (กระจกโค้ง) used at blind soi corners. */
export function addConvexMirror(K, g, x, z, ry = 0) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  cyl(K, gr, 0.04, 0.04, 2.7, 8, K.mat("mirrorPole", { color: 0xf97316, roughness: 0.5 }), 0, 1.35, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 24), K.mat("mirrorRim", { color: 0xf97316, roughness: 0.45 }));
  rim.position.set(0, 2.85, 0.05);
  gr.add(rim);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 10, 0, Math.PI * 2, 0, Math.PI / 4), K.mat("mirrorFace", { color: 0xe2e8f0, roughness: 0.02, metalness: 1.0 }));
  face.rotation.x = Math.PI / 2;
  face.position.set(0, 2.85, -0.12);
  gr.add(face);
  return gr;
}

/** Yellow/black speed bump (ลูกระนาด) across X. */
export function addSpeedBump(K, g, z, width = 4.0) {
  const yel = K.mat("bumpYellow", { color: 0xeab308, roughness: 0.6 });
  const blk = K.mat("bumpBlack", { color: 0x111827, roughness: 0.6 });
  const n = Math.round(width / 0.4);
  for (let i = 0; i < n; i++) {
    box(K, g, 0.4, 0.07, 0.38, i % 2 ? yel : blk, -width / 2 + 0.2 + i * 0.4, 0.035, z);
  }
}

/** Green Thai municipal trash bin (ถังขยะ กทม.). */
export function addThaiTrashBin(K, g, x, z, color = 0x15803d) {
  const body = K.mat(`thaiBin${color}`, { color, roughness: 0.6 });
  cyl(K, g, 0.26, 0.22, 0.75, 14, body, x, 0.38, z);
  cyl(K, g, 0.28, 0.28, 0.06, 14, K.mat("thaiBinLid", { color: 0x14532d, roughness: 0.6 }), x, 0.78, z);
  box(K, g, 0.3, 0.2, 0.25, K.mat("trashBag", { color: 0x111827, roughness: 0.4 }), x + 0.28, 0.1, z + 0.1, 0, 0.4, 0.1);
}

/** Thai two-storey shophouse façade (ตึกแถว) along Z, facing the soi (facing=+1 → +X). */
export function addShophouseRowZ(K, g, x, z0, z1, facing = 1, { floors = 3, bayWidth = 4.0, seed = 0, litRatio = 0.5, depth = 0.4 } = {}) {
  const plaster = K.surf("old_concrete", 2, 3, 0x8c8780);
  const gate = K.surf("folding_gate", 2, 1, 0x5b636d, { roughness: 0.5, metalness: 0.5 });
  const frame = K.mat("winFrame", { color: 0x1f2937, roughness: 0.6, metalness: 0.3 });
  const grille = K.mat("grille", { color: 0x111827, roughness: 0.4, metalness: 0.6 });
  const lit = K.glow("winLit", 0xffc978, 0.75);
  const dark = K.mat("winDark", { color: 0x0b1120, roughness: 0.3, metalness: 0.3 });
  const zs = Math.min(z0, z1);
  const len = Math.abs(z1 - z0);
  const floorH = 2.7;
  const totalH = floors * floorH + 0.6;
  // Back mass
  box(K, g, depth, totalH, len, plaster, x - facing * depth / 2, totalH / 2, zs + len / 2);
  const bays = Math.max(1, Math.floor(len / bayWidth));
  const bw = len / bays;
  const fx = x + facing * 0.02;
  for (let b = 0; b < bays; b++) {
    const zc = zs + bw * (b + 0.5);
    // Ground floor folding gate + party wall pilaster
    box(K, g, 0.06, 2.4, bw * 0.82, gate, fx, 1.2, zc);
    box(K, g, 0.16, totalH, 0.22, plaster, fx + facing * 0.06, totalH / 2, zs + bw * b);
    box(K, g, 0.5, 0.12, bw, plaster, fx + facing * 0.24, 2.6, zc); // canopy slab
    for (let f = 1; f < floors; f++) {
      const wy = f * floorH + 1.3;
      const isLit = ((b * 7 + f * 3 + seed) % 10) / 10 < litRatio;
      box(K, g, 0.05, 1.2, bw * 0.55, frame, fx, wy, zc);
      box(K, g, 0.06, 1.08, bw * 0.5, isLit ? lit : dark, fx + facing * 0.01, wy, zc);
      for (let k = -2; k <= 2; k++) box(K, g, 0.03, 1.15, 0.03, grille, fx + facing * 0.06, wy, zc + k * bw * 0.11);
      box(K, g, 0.42, 0.08, bw * 0.7, plaster, fx + facing * 0.2, wy - 0.72, zc); // balcony ledge
      if ((b + f + seed) % 2 === 0) addAcUnit(K, g, fx + facing * 0.26, wy - 0.55, zc + bw * 0.32, facing);
    }
  }
  // Roof parapet
  box(K, g, depth + 0.1, 0.3, len, K.mat("parapet", { color: 0x57534e, roughness: 0.9 }), x - facing * depth / 2, totalH + 0.15, zs + len / 2);
}

function addAcUnit(K, g, x, y, z, facing = 1) {
  const gr = group(K, g, x, y, z, facing > 0 ? Math.PI / 2 : -Math.PI / 2);
  box(K, gr, 0.62, 0.44, 0.26, K.mat("acBody", { color: 0xd6d3d1, roughness: 0.55 }), 0, 0.22, 0);
  cyl(K, gr, 0.15, 0.15, 0.03, 14, K.mat("acFan", { color: 0x1e293b, roughness: 0.6 }), -0.1, 0.22, 0.135, Math.PI / 2, 0, 0);
  box(K, gr, 0.05, 0.04, 0.32, K.mat("acBracket", { color: 0x475569, metalness: 0.6, roughness: 0.4 }), -0.22, -0.02, -0.04);
  box(K, gr, 0.05, 0.04, 0.32, K.mat("acBracket", { color: 0x475569, metalness: 0.6, roughness: 0.4 }), 0.22, -0.02, -0.04);
}

// ---------------------------------------------------------------------------
// Roadside: bus shelter, guardrail, grass & tree lines
// ---------------------------------------------------------------------------

/** Old roadside bus shelter (ศาลาพักผู้โดยสาร) — concrete posts, rusty zinc roof, flickering tube. */
export function addOldBusShelter(K, g, x, z, ry = 0, { lit = true, label = "ศาลาพักผู้โดยสาร" } = {}) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  const concrete = K.surf("old_concrete", 1, 1, 0xa8a29e);
  const zinc = K.surf("zinc", 2, 1, 0x9ca3af, { roughness: 0.55, metalness: 0.45, side: THREE.DoubleSide });
  box(K, gr, 3.0, 0.16, 1.7, concrete, 0, 0.08, 0);
  for (const px of [-1.35, 1.35]) {
    for (const pz of [-0.7, 0.7]) box(K, gr, 0.16, 2.5, 0.16, concrete, px, 1.33, pz);
  }
  box(K, gr, 2.85, 1.6, 0.08, concrete, 0, 0.96, -0.72); // back wall
  box(K, gr, 3.5, 0.06, 2.2, zinc, 0, 2.62, 0.05, -0.12, 0, 0.04);
  box(K, gr, 2.4, 0.08, 0.42, K.surf("wood_old", 1, 1, 0x6b4f35), 0, 0.5, -0.42);
  for (const bx of [-1.0, 1.0]) box(K, gr, 0.08, 0.42, 0.36, concrete, bx, 0.27, -0.42);
  const tex = makeCanvasSign(THREE, `sala|${label}`, 512, 96, (ctx, w, h) => {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1e3a8a";
    ctx.font = `bold 46px ${THAI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2 + 2);
    ctx.fillStyle = "rgba(90,60,30,0.35)";
    ctx.fillRect(0, h - 18, w, 18);
  });
  if (tex) signPlane(K, gr, tex, 2.4, 0.42, 0, 2.28, 0.76);
  // Faded posters on back wall
  addWallNotice(K, gr, -0.75, 1.15, -0.67, 0, 0.5, 0.7, "poster-lottery", (ctx, w, h) => {
    ctx.fillStyle = "#fef3c7"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#b91c1c"; ctx.font = `bold 40px ${THAI_FONT}`; ctx.textAlign = "center";
    ctx.fillText("ประกาศ", w / 2, 60);
    ctx.fillStyle = "#334155"; ctx.font = `28px ${THAI_FONT}`;
    ctx.fillText("คนหาย", w / 2, 120);
    ctx.fillStyle = "#94a3b8"; ctx.fillRect(48, 150, w - 96, 150);
    ctx.fillStyle = "#334155"; ctx.fillText("โทร 08x-xxx", w / 2, 340);
  });
  if (lit) {
    box(K, gr, 1.0, 0.04, 0.05, K.glow("salaTube", 0xd9f99d, 1.5), 0.3, 2.42, 0.2);
    const pt = new THREE.PointLight(0xd9f99d, 1.6, 4.5, 1.6);
    pt.position.set(0.3, 2.2, 0.3);
    gr.add(pt);
  }
  return gr;
}

/** Galvanized W-beam guardrail along Z. */
export function addGuardrailZ(K, g, x, z0, z1) {
  const steel = K.mat("guardrail", { color: 0xb6bec8, roughness: 0.35, metalness: 0.75 });
  const len = Math.abs(z1 - z0);
  box(K, g, 0.06, 0.3, len, steel, x, 0.62, (z0 + z1) / 2);
  for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z += 2.0) {
    box(K, g, 0.1, 0.75, 0.1, steel, x + 0.06 * Math.sign(x), 0.38, z);
    box(K, g, 0.08, 0.1, 0.05, K.glow("reflector", 0xf97316, 0.35), x - 0.04 * Math.sign(x), 0.68, z);
  }
}

/** Instanced grass/rice blades. Each entry: [x, z, height, lean]. */
export function addBladeField(K, g, entries, color = 0x4d7c0f, { bladeW = 0.05, bladesPer = 5, spread = 0.12 } = {}) {
  const { THREE } = K;
  if (!entries.length) return null;
  const m = K.mat(`blade${color}`, { color, roughness: 0.85, side: THREE.DoubleSide });
  const geo = new THREE.ConeGeometry(bladeW, 1, 3, 1);
  geo.translate(0, 0.5, 0);
  const count = entries.length * bladesPer;
  if (!THREE.InstancedMesh || !THREE.Object3D) {
    entries.slice(0, 40).forEach(([x, z, h]) => box(K, g, 0.12, h, 0.12, m, x, h / 2, z));
    return null;
  }
  const inst = new THREE.InstancedMesh(geo, m, count);
  const dummy = new THREE.Object3D();
  let i = 0;
  for (const [x, z, h, lean = 0.25] of entries) {
    for (let b = 0; b < bladesPer; b++) {
      const a = (b / bladesPer) * Math.PI * 2 + K.rand() * 0.6;
      const r = spread * (0.3 + K.rand() * 0.7);
      dummy.position.set(x + Math.cos(a) * r * 0.4, 0, z + Math.sin(a) * r * 0.4);
      dummy.rotation.set(Math.sin(a) * lean * (0.6 + K.rand() * 0.6), a, Math.cos(a) * lean * (0.6 + K.rand() * 0.6));
      dummy.scale.set(1, h * (0.75 + K.rand() * 0.4), 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i++, dummy.matrix);
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  g.add(inst);
  return inst;
}

/** Scatter grass clumps in a rectangle (skipping a predicate region). */
export function scatterGrass(K, g, x0, x1, z0, z1, count, { h = 0.4, color = 0x4d7c0f, skip = null, lean = 0.35, bladesPer = 5 } = {}) {
  const entries = [];
  let guard = 0;
  while (entries.length < count && guard++ < count * 6) {
    const x = x0 + K.rand() * (x1 - x0);
    const z = z0 + K.rand() * (z1 - z0);
    if (skip && skip(x, z)) continue;
    entries.push([x, z, h * (0.6 + K.rand() * 0.8), lean]);
  }
  return addBladeField(K, g, entries, color, { bladesPer, spread: 0.2 });
}

/** Clustered canopy tree line (ทิวไม้) between z0..z1 on one side. */
export function addTreeLine(K, g, x0, x1, z0, z1, count, { dark = false, minH = 2.2, maxH = 4.6, leafColors = null } = {}) {
  const { THREE } = K;
  const trunk = K.mat(dark ? "trunkDark" : "trunk", { color: dark ? 0x1f1712 : 0x4a3424, roughness: 0.9 });
  const palette = leafColors || (dark ? [0x0f2418, 0x132c1d, 0x0b1c13] : [0x2d5a27, 0x356b2c, 0x24502a, 0x3f7a33]);
  const leafMats = palette.map((c) => K.mat(`leaf${c}`, { color: c, roughness: 0.82, flatShading: true }));
  for (let i = 0; i < count; i++) {
    const x = x0 + K.rand() * (x1 - x0);
    const z = z0 + K.rand() * (z1 - z0);
    const h = minH + K.rand() * (maxH - minH);
    cyl(K, g, 0.08 * h / 3, 0.13 * h / 3, h * 0.55, 6, trunk, x, h * 0.275, z);
    const lm = leafMats[i % leafMats.length];
    const puffs = 2 + Math.floor(K.rand() * 3);
    for (let p = 0; p < puffs; p++) {
      const r = h * (0.22 + K.rand() * 0.16);
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), lm);
      puff.position.set(x + (K.rand() - 0.5) * h * 0.35, h * (0.62 + K.rand() * 0.3), z + (K.rand() - 0.5) * h * 0.3);
      puff.rotation.set(K.rand(), K.rand(), K.rand());
      g.add(puff);
    }
  }
}

/** Low roadside shrubs (พุ่มไม้) row. */
export function addShrubs(K, g, x0, x1, z0, z1, count, color = 0x2f5d2a) {
  const { THREE } = K;
  const m = K.mat(`shrub${color}`, { color, roughness: 0.85, flatShading: true });
  for (let i = 0; i < count; i++) {
    const r = 0.3 + K.rand() * 0.45;
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), m);
    s.position.set(x0 + K.rand() * (x1 - x0), r * 0.6, z0 + K.rand() * (z1 - z0));
    s.scale.set(1.3, 0.8 + K.rand() * 0.4, 1.1);
    s.rotation.y = K.rand() * 3;
    g.add(s);
  }
}

/** Layered horizon mountain range (ทิวเขา) — two ridges for atmospheric depth. */
export function addMountainRange(K, g, { z = -30, width = 56, near = 0x35524a, far = 0x56707a, heightMul = 1 } = {}) {
  const { THREE } = K;
  for (const [layer, color, dz, hBase] of [[0, far, -3.5, 6.5], [1, near, 0, 4.4]]) {
    const m = K.mat(`ridge${color}`, { color, roughness: 1, flatShading: true });
    const n = 7 + layer * 2;
    for (let i = 0; i < n; i++) {
      const x = -width / 2 + (i + 0.5) * (width / n) + (K.rand() - 0.5) * 3;
      const h = (hBase + K.rand() * 3.2) * heightMul;
      const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), m);
      hill.scale.set(width / n * (0.85 + K.rand() * 0.5), h, 3.2);
      hill.position.set(x, -0.6, z + dz + (K.rand() - 0.5) * 2);
      hill.rotation.y = K.rand() * 0.5;
      g.add(hill);
    }
  }
}

/** Glowing moon disc + halo. */
export function addMoon(K, g, x, y, z, r = 1.4) {
  const { THREE } = K;
  const moon = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false }));
  moon.position.set(x, y, z);
  moon.lookAt(0, 2, 12);
  g.add(moon);
  const tex = getSoftGlowTexture(THREE, "moonHalo", "rgba(254,249,195,0.55)");
  if (tex) {
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 6, r * 6),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })
    );
    halo.position.set(x, y, z + 0.1);
    halo.lookAt(0, 2, 12);
    g.add(halo);
  }
}

/** Low drifting ground mist layers. */
export function addGroundMist(K, g, x, z, w, d, { layers = 3, opacity = 0.32, y = 0.18, color = 0xc7d2fe } = {}) {
  const { THREE } = K;
  const tex = getMistTexture(THREE);
  for (let i = 0; i < layers; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: tex ? opacity : opacity * 0.4,
      depthWrite: false,
    });
    if (tex) mat.map = tex;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    sheet.rotation.x = -Math.PI / 2;
    sheet.rotation.z = i * 0.7;
    sheet.position.set(x + (i - 1) * 0.6, y + i * 0.16, z - i * 0.4);
    sheet.renderOrder = 3;
    g.add(sheet);
  }
}

// ---------------------------------------------------------------------------
// Isaan rural: paddies, bunds, huts, scarecrow, fishing gear, trees
// ---------------------------------------------------------------------------

/** Reflective flooded paddy plot (แปลงนาน้ำขัง) with sky tint + optional moon glint. */
export function addPaddyWater(K, g, x, z, w, d, { tint = 0x4c5f86, glint = false, ry = 0 } = {}) {
  const { THREE } = K;
  const water = K.mat(`paddyWater${tint}`, { color: 0x1c2a3a, roughness: 0.06, metalness: 0.85, emissive: tint, emissiveIntensity: 0.42 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), water);
  plane.rotation.set(-Math.PI / 2, 0, ry);
  plane.position.set(x, 0.035, z);
  g.add(plane);
  if (glint) {
    const tex = getSoftGlowTexture(THREE, "glint", "rgba(255,244,214,0.9)");
    const gm = new THREE.MeshBasicMaterial({ color: 0xfff1c1, transparent: true, opacity: tex ? 0.75 : 0.25, depthWrite: false, blending: THREE.AdditiveBlending });
    if (tex) gm.map = tex;
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, Math.min(d * 0.8, 4.5)), gm);
    gl.rotation.x = -Math.PI / 2;
    gl.position.set(x + w * 0.12, 0.04, z);
    g.add(gl);
  }
  return plane;
}

/** Meandering earthen bund (คันนาคดเคี้ยว) through a list of [x,z] points. */
export function addMeanderBund(K, g, pts, { width = 0.55, height = 0.2, grass = true } = {}) {
  const earth = K.surf("bund_earth", 1, 2, 0x8b6a43);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(x1 - x0, z1 - z0);
    box(K, g, width, height, len + width * 0.6, earth, (x0 + x1) / 2, height / 2 - 0.02, (z0 + z1) / 2, 0, ang, 0);
  }
  if (grass) {
    const entries = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.6);
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const side = K.rand() < 0.5 ? -1 : 1;
        entries.push([x0 + (x1 - x0) * t + side * width * 0.45, z0 + (z1 - z0) * t, 0.22 + K.rand() * 0.2, 0.5]);
      }
    }
    addBladeField(K, g, entries, 0x5a7d2a, { bladesPer: 4, spread: 0.1 });
  }
}

/** Rice clump grid inside a paddy rectangle (instanced; multi-height rows). */
export function addRicePlot(K, g, x0, x1, z0, z1, { spacing = 0.42, height = 0.5, color = 0x65a30d, jitter = 0.08, skip = null } = {}) {
  const entries = [];
  for (let z = z0; z <= z1; z += spacing) {
    for (let x = x0; x <= x1; x += spacing) {
      const px = x + (K.rand() - 0.5) * jitter;
      const pz = z + (K.rand() - 0.5) * jitter;
      if (skip && skip(px, pz)) continue;
      entries.push([px, pz, height * (0.85 + K.rand() * 0.3), 0.32]);
    }
  }
  return addBladeField(K, g, entries, color, { bladesPer: 5, spread: 0.13, bladeW: 0.035 });
}

/** Clay water jar (ตุ่ม/โอ่งมังกร) using a lathe profile. */
export function addClayJar(K, g, x, z, s = 1, color = 0x8a4b22) {
  const { THREE } = K;
  const m = K.mat(`jar${color}`, { color, roughness: 0.6, metalness: 0.05 });
  if (THREE.LatheGeometry && THREE.Vector2) {
    const prof = [[0.0, 0], [0.16, 0], [0.24, 0.12], [0.3, 0.3], [0.28, 0.48], [0.18, 0.6], [0.17, 0.66], [0.19, 0.68]].map(([r, y]) => new THREE.Vector2(r * s, y * s));
    const jar = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), m);
    jar.position.set(x, 0, z);
    g.add(jar);
  } else {
    cyl(K, g, 0.2 * s, 0.17 * s, 0.68 * s, 10, m, x, 0.34 * s, z);
  }
  // Wooden lid / dipper
  cyl(K, g, 0.2 * s, 0.2 * s, 0.03, 12, K.surf("wood_old", 1, 1, 0x6b4f35), x, 0.69 * s, z);
}

/** Isaan field hut (เถียงนาน้อย) — bamboo posts, slatted cot, zinc or thatch roof, hanging lantern. */
export function addFieldHut(K, g, x, z, ry = 0, { roof = "thatch", lantern = true, light = true, scale = 1 } = {}) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry, scale);
  const bamboo = K.mat("bamboo", { color: 0xa98a4f, roughness: 0.7 });
  const bambooDark = K.mat("bambooDark", { color: 0x7a6236, roughness: 0.75 });
  const roofMat = roof === "zinc"
    ? K.surf("zinc", 2, 1, 0x9ca3af, { roughness: 0.55, metalness: 0.45, side: THREE.DoubleSide })
    : K.surf("thatch", 2, 1, 0xa16207, { side: THREE.DoubleSide });
  for (const px of [-1.05, 1.05]) {
    for (const pz of [-0.85, 0.85]) cyl(K, gr, 0.06, 0.07, 2.75, 7, bambooDark, px, 1.375, pz);
  }
  cyl(K, gr, 0.06, 0.07, 3.3, 7, bambooDark, 0, 1.65, -0.85);
  cyl(K, gr, 0.06, 0.07, 3.3, 7, bambooDark, 0, 1.65, 0.85);
  // Raised slatted bamboo floor (แคร่ไม้ไผ่)
  box(K, gr, 2.3, 0.08, 0.08, bambooDark, 0, 0.92, -0.85);
  box(K, gr, 2.3, 0.08, 0.08, bambooDark, 0, 0.92, 0.85);
  for (let sx = -1.05; sx <= 1.06; sx += 0.11) {
    cyl(K, gr, 0.035, 0.035, 1.8, 6, bamboo, sx, 0.99, 0, Math.PI / 2, 0, 0);
  }
  // Back half-wall of woven bamboo
  box(K, gr, 2.2, 0.7, 0.04, K.surf("thatch", 2, 1, 0x9a7b45), 0, 1.4, -0.86);
  // Gable roof
  box(K, gr, 2.8, 0.05, 1.25, roofMat, 0, 2.95, -0.5, 0.62, 0, 0);
  box(K, gr, 2.8, 0.05, 1.25, roofMat, 0, 2.95, 0.5, -0.62, 0, 0);
  box(K, gr, 2.8, 0.08, 0.08, bambooDark, 0, 3.32, 0);
  // Ladder
  for (const lx of [-0.2, 0.2]) cyl(K, gr, 0.03, 0.03, 1.1, 6, bambooDark, 0.6 + lx, 0.5, 1.2, -0.35, 0, 0);
  for (let s = 0; s < 4; s++) cyl(K, gr, 0.022, 0.022, 0.44, 6, bamboo, 0.6, 0.18 + s * 0.24, 1.36 - s * 0.085, 0, 0, Math.PI / 2);
  // Checked loincloth (ผ้าขาวม้า) hanging on a rail
  box(K, gr, 0.7, 0.4, 0.02, K.mat("pakama", { color: 0xb91c1c, roughness: 0.8 }), -0.55, 1.75, 0.88);
  box(K, gr, 0.7, 0.06, 0.025, K.mat("pakamaStripe", { color: 0x1e40af, roughness: 0.8 }), -0.55, 1.7, 0.885);
  addClayJar(K, gr, -1.3, 0.6, 0.9);
  // Sticky-rice basket (กระติ๊บข้าว) on the cot
  cyl(K, gr, 0.1, 0.12, 0.2, 10, K.mat("kratip", { color: 0xc89b5a, roughness: 0.8 }), 0.4, 1.13, -0.2);
  if (lantern) {
    cyl(K, gr, 0.008, 0.008, 0.4, 4, K.mat("wire", { color: 0x0b0d12, roughness: 0.7 }), 0.0, 2.55, 0.35);
    const glass = K.glow("lanternGlass", 0xffc46b, 2.0);
    cyl(K, gr, 0.07, 0.08, 0.18, 10, glass, 0, 2.27, 0.35);
    cyl(K, gr, 0.09, 0.09, 0.03, 10, K.mat("lanternMetal", { color: 0x3f3f46, metalness: 0.6, roughness: 0.4 }), 0, 2.38, 0.35);
    const haloTex = getSoftGlowTexture(THREE, "lanternHalo", "rgba(255,190,100,0.8)");
    if (haloTex) {
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.position.set(0, 2.27, 0.42);
      gr.add(halo);
    }
    if (light) {
      const pl = new THREE.PointLight(0xffb45c, 2.2, 6.5, 1.5);
      pl.position.set(0, 2.2, 0.45);
      gr.add(pl);
    }
  }
  return gr;
}

/** Scarecrow (หุ่นไล่กา) with straw hat and checked shirt. */
export function addScarecrow(K, g, x, z, ry = 0, scale = 1) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry, scale);
  const pole = K.mat("bambooDark", { color: 0x7a6236, roughness: 0.75 });
  cyl(K, gr, 0.04, 0.05, 2.0, 6, pole, 0, 1.0, 0);
  cyl(K, gr, 0.03, 0.03, 1.3, 6, pole, 0, 1.45, 0, 0, 0, Math.PI / 2);
  box(K, gr, 0.5, 0.6, 0.24, K.mat("scareShirt", { color: 0x2563eb, roughness: 0.85 }), 0, 1.25, 0, 0, 0, 0.05);
  box(K, gr, 0.5, 0.06, 0.25, K.mat("scareStripe", { color: 0xdc2626, roughness: 0.85 }), 0, 1.38, 0.002);
  for (const sx of [-1, 1]) box(K, gr, 0.42, 0.16, 0.16, K.mat("scareShirt", { color: 0x2563eb, roughness: 0.85 }), sx * 0.44, 1.45, 0, 0, 0, sx * -0.1);
  for (const sx of [-1, 1]) {
    const straw = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 5), K.mat("straw", { color: 0xd4a72c, roughness: 0.9 }));
    straw.position.set(sx * 0.7, 1.42, 0);
    straw.rotation.z = sx * Math.PI / 2;
    gr.add(straw);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), K.mat("scareHead", { color: 0xe7d7b4, roughness: 0.9 }));
  head.position.set(0, 1.75, 0);
  gr.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.22, 14), K.mat("strawHat", { color: 0xd4a72c, roughness: 0.85 }));
  hat.position.set(0, 1.93, 0);
  gr.add(hat);
  return gr;
}

/** Bamboo fish trap (ลอบ/ไซ) — solid low-poly bamboo hoops + slats on a stake. */
export function addFishTrap(K, g, x, z, ry = 0) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  const bambooMat = K.mat("bamboo", { color: 0xa98a4f, roughness: 0.7 });
  const slatMat = K.mat("bambooWeave", { color: 0xb38a4c, roughness: 0.78 });
  const stakeMat = K.mat("bambooDark", { color: 0x7a6236, roughness: 0.75 });

  // 3 bamboo hoop rings tapering from wide mouth (x = -0.44) to narrow tail (x = +0.44)
  for (const [hx, r] of [[-0.44, 0.24], [0, 0.2], [0.44, 0.16]]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 6, 14), bambooMat);
    hoop.position.set(hx, 0.2, 0);
    hoop.rotation.y = Math.PI / 2;
    gr.add(hoop);
  }

  // 6 thin solid longitudinal bamboo slats around the perimeter
  const span = 0.9;
  const rBack = 0.24;
  const rFront = 0.16;
  const rMid = (rBack + rFront) * 0.5;
  const slatLen = Math.hypot(span, rFront - rBack);
  const slatGeo = new THREE.BoxGeometry(slatLen, 0.016, 0.022);
  const slatTilt = Math.atan2(rFront - rBack, span);
  for (let i = 0; i < 6; i++) {
    const pivot = group(K, gr, 0, 0.2, 0);
    pivot.rotation.x = (i / 6) * Math.PI * 2;
    const slat = new THREE.Mesh(slatGeo, slatMat);
    slat.position.set(0, rMid, 0);
    slat.rotation.z = slatTilt;
    pivot.add(slat);
  }

  // Vertical anchoring bamboo stake
  cyl(K, gr, 0.02, 0.02, 1.0, 5, stakeMat, 0.1, 0.45, 0.08);
  return gr;
}

/** Row of planted fishing rods (เบ็ดปัก) leaning over water. */
export function addFishingRods(K, g, x, z, count = 3, dir = 1) {
  const rod = K.mat("bamboo", { color: 0xa98a4f, roughness: 0.7 });
  const line = K.mat("fishLine", { color: 0xe5e7eb, roughness: 0.4 });
  for (let i = 0; i < count; i++) {
    const zz = z + i * 0.55;
    const lean = dir * (0.55 + K.rand() * 0.2);
    const len = 1.6 + K.rand() * 0.4;
    const m = cyl(K, g, 0.012, 0.022, len, 5, rod, x + Math.sin(lean) * len / 2, Math.cos(lean) * len / 2, zz, 0, 0, -lean);
    m.castShadow = false;
    const tipX = x + Math.sin(lean) * len;
    const tipY = Math.cos(lean) * len;
    cyl(K, g, 0.003, 0.003, tipY, 3, line, tipX, tipY / 2, zz);
  }
}

/** Rain tree (ต้นก้ามปู/จามจุรี) — wide umbrella canopy on a forked trunk. */
export function addRainTree(K, g, x, z, s = 1, dark = false) {
  const { THREE } = K;
  const trunk = K.mat(dark ? "trunkDark" : "trunk", { color: dark ? 0x1f1712 : 0x4a3424, roughness: 0.9 });
  const leaf = K.mat(dark ? "rainLeafDark" : "rainLeaf", { color: dark ? 0x12271a : 0x2f6b2f, roughness: 0.82, flatShading: true });
  cyl(K, g, 0.22 * s, 0.38 * s, 2.4 * s, 8, trunk, x, 1.2 * s, z);
  for (const [dx, rz] of [[-0.7, 0.55], [0.75, -0.5], [0.1, 0.1]]) {
    cyl(K, g, 0.1 * s, 0.18 * s, 2.0 * s, 6, trunk, x + dx * s * 0.6, 2.9 * s, z, 0, 0, rz);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = i === 0 ? 0 : 1.9 * s;
    const p = new THREE.Mesh(new THREE.SphereGeometry(1.5 * s, 9, 6), leaf);
    p.scale.set(1.4, 0.48, 1.25);
    p.position.set(x + Math.cos(a) * r, 3.9 * s + (i % 2) * 0.3 * s, z + Math.sin(a) * r * 0.8);
    g.add(p);
  }
}

/** Toddy/sugar palm (ต้นตาล) with palmate fan crown + dry skirt. */
export function addToddyPalm(K, g, x, z, s = 1, lean = 0.05) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z);
  gr.rotation.z = lean;
  const trunk = K.mat("palmTrunk", { color: 0x3d3027, roughness: 0.95 });
  const fan = K.mat("palmFan", { color: 0x3f6f35, roughness: 0.8, side: THREE.DoubleSide, flatShading: true });
  const dry = K.mat("palmDry", { color: 0x7c5b33, roughness: 0.9, side: THREE.DoubleSide });
  cyl(K, gr, 0.14 * s, 0.24 * s, 6.2 * s, 8, trunk, 0, 3.1 * s, 0);
  cyl(K, gr, 0.3 * s, 0.22 * s, 0.6 * s, 8, dry, 0, 5.9 * s, 0);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const up = i % 2 ? 0.35 : -0.1;
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.75 * s, 9, 0, Math.PI), i < 3 ? dry : fan);
    leaf.position.set(Math.cos(a) * 0.55 * s, 6.35 * s + up * s * 0.6, Math.sin(a) * 0.55 * s);
    leaf.rotation.set(-Math.PI / 2 + up + (i < 3 ? 1.1 : 0), -a + Math.PI / 2, 0);
    gr.add(leaf);
  }
  return gr;
}

/** Banana grove (กอกล้วย) with torn drooping leaves; some dead brown. */
export function addBananaGrove(K, g, x, z, count = 4, { dark = false, spread = 1.1, scale = 1 } = {}) {
  const stemMat = K.mat(dark ? "banStemD" : "banStem", { color: dark ? 0x23402a : 0x5c7f2a, roughness: 0.85 });
  const leafMat = K.mat(dark ? "banLeafD" : "banLeaf", { color: dark ? 0x1a3a22 : 0x4d8a1f, roughness: 0.75, side: K.THREE.DoubleSide });
  const deadMat = K.mat("banDead", { color: 0x6b5330, roughness: 0.9, side: K.THREE.DoubleSide });
  for (let i = 0; i < count; i++) {
    const px = x + (K.rand() - 0.5) * spread;
    const pz = z + (K.rand() - 0.5) * spread;
    const h = (1.7 + K.rand() * 1.0) * scale;
    cyl(K, g, 0.09 * scale, 0.15 * scale, h, 7, stemMat, px, h / 2, pz, (K.rand() - 0.5) * 0.12, 0, (K.rand() - 0.5) * 0.12);
    const leaves = 5 + Math.floor(K.rand() * 3);
    for (let l = 0; l < leaves; l++) {
      const a = (l / leaves) * Math.PI * 2 + K.rand();
      const droop = 0.3 + K.rand() * 0.9;
      const dead = K.rand() < 0.22;
      const len = (1.1 + K.rand() * 0.6) * scale;
      const lf = box(K, g, 0.38 * scale, 0.02, len, dead ? deadMat : leafMat, px + Math.sin(a) * len * 0.42, h + 0.05 - (dead ? 0.5 : 0) - droop * 0.25, pz + Math.cos(a) * len * 0.42, droop * (dead ? 1.6 : 1), a, 0);
      lf.rotation.order = "YXZ";
      lf.rotation.set(droop * (dead ? 1.6 : 1), a, (K.rand() - 0.5) * 0.4);
    }
  }
}

/** Bamboo clump (กอไผ่) — tall leaning culms with leafy tops. */
export function addBambooClump(K, g, x, z, { count = 12, height = 6, dark = false, spread = 0.6 } = {}) {
  const { THREE } = K;
  const culm = K.mat(dark ? "culmD" : "culm", { color: dark ? 0x3d5a2a : 0x7a9a3a, roughness: 0.6 });
  const leaf = K.mat(dark ? "bambooLeafD" : "bambooLeaf", { color: dark ? 0x173a1f : 0x3f7d2a, roughness: 0.8, flatShading: true });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + K.rand() * 0.4;
    const r = spread * K.rand();
    const lean = 0.08 + K.rand() * 0.22;
    const h = height * (0.7 + K.rand() * 0.45);
    const gr = group(K, g, x + Math.cos(a) * r, 0, z + Math.sin(a) * r);
    gr.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
    cyl(K, gr, 0.04, 0.06, h, 6, culm, 0, h / 2, 0);
    for (let k = 0; k < 3; k++) {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 + K.rand() * 0.3, 0), leaf);
      p.position.set((K.rand() - 0.5) * 0.6, h * (0.72 + k * 0.12), (K.rand() - 0.5) * 0.6);
      p.scale.set(1.2, 0.7, 1.2);
      gr.add(p);
    }
  }
}

/** Simple wooden spirit shrine on a single post (ศาลเพียงตา) with offerings. */
export function addSpiritShrineSimple(K, g, x, z, ry = 0, { eerie = true } = {}) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry);
  const wood = K.surf("wood_old", 1, 1, 0x4a3424);
  box(K, gr, 0.14, 1.15, 0.14, wood, 0, 0.58, 0);
  box(K, gr, 0.7, 0.06, 0.55, wood, 0, 1.18, 0);
  for (const [px, pz] of [[-0.3, -0.22], [0.3, -0.22], [-0.3, 0.22], [0.3, 0.22]]) box(K, gr, 0.04, 0.5, 0.04, wood, px, 1.45, pz);
  box(K, gr, 0.85, 0.04, 0.42, K.surf("zinc", 1, 1, 0x9ca3af, { metalness: 0.4 }), 0, 1.78, -0.16, 0.45, 0, 0);
  box(K, gr, 0.85, 0.04, 0.42, K.surf("zinc", 1, 1, 0x9ca3af, { metalness: 0.4 }), 0, 1.78, 0.16, -0.45, 0, 0);
  // Offerings: red drink bottles, tiny figurines, faded garland, incense
  for (const bx of [-0.18, -0.08]) cyl(K, gr, 0.025, 0.025, 0.12, 6, K.mat("redDrink", { color: 0xdc2626, roughness: 0.2, transparent: true, opacity: 0.85 }), bx, 1.27, 0.12);
  for (const fx of [0.1, 0.2]) {
    const fig = new THREE.Mesh(new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.025, 0.06, 2, 6) : new THREE.SphereGeometry(0.03, 6, 5), K.mat("figurine", { color: 0xe5e7eb, roughness: 0.6 }));
    fig.position.set(fx, 1.26, 0.05);
    gr.add(fig);
  }
  const garland = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 6, 12), K.mat("garland", { color: eerie ? 0x9a3412 : 0xfacc15, roughness: 0.8 }));
  garland.position.set(0, 1.12, 0.29);
  gr.add(garland);
  for (const ix of [-0.04, 0, 0.04]) {
    cyl(K, gr, 0.004, 0.004, 0.22, 3, K.mat("incense", { color: 0xb91c1c, roughness: 0.8 }), ix, 1.32, 0.2);
    box(K, gr, 0.012, 0.012, 0.012, K.glow("incenseTip", 0xff6b2c, 2.0), ix, 1.43, 0.2);
  }
  return gr;
}

/**
 * Decaying Isaan stilt house (บ้านไม้ใต้ถุนสูงผุพัง): tall stilts, cot + jars + loom frame
 * underneath, slanted broken staircase, ajar shutters, missing wall planks, slipping zinc sheets.
 */
export function addRuinedStiltHouse(K, g, x, z, ry = 0, s = 1) {
  const { THREE } = K;
  const gr = group(K, g, x, 0, z, ry, s);
  const wood = K.surf("wood_old", 2, 2, 0x4a3424);
  const woodDark = K.mat("ruinWoodDark", { color: 0x241a13, roughness: 0.95 });
  const zinc = K.surf("zinc", 3, 1, 0x7d8590, { roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide });
  const voidMat = K.mat("ruinVoid", { color: 0x020305, roughness: 1 });
  const H = 2.4; // under-house height (ใต้ถุนสูง)
  // 3x3 stilts (one rotted, leaning)
  for (const sx of [-2.2, 0, 2.2]) {
    for (const sz of [-1.5, 0, 1.5]) {
      const leanZ = sx === 2.2 && sz === 1.5 ? 0.09 : 0;
      cyl(K, gr, 0.12, 0.15, H + 0.2, 7, woodDark, sx, (H + 0.2) / 2, sz, 0, 0, leanZ);
      cyl(K, gr, 0.2, 0.22, 0.14, 8, K.mat("stiltFoot", { color: 0x57534e, roughness: 0.9 }), sx, 0.07, sz);
    }
  }
  // Floor deck + joists
  box(K, gr, 5.0, 0.16, 3.6, wood, 0, H + 0.08, 0);
  for (const sz of [-1.5, 0, 1.5]) box(K, gr, 5.0, 0.14, 0.14, woodDark, 0, H - 0.06, sz);
  // Walls: back + sides solid, front wall with gaps (missing planks) + door + 2 windows
  const wallH = 2.3;
  const wy = H + 0.16 + wallH / 2;
  box(K, gr, 4.6, wallH, 0.08, wood, 0, wy, -1.35);
  box(K, gr, 0.08, wallH, 2.7, wood, -2.3, wy, 0);
  box(K, gr, 0.08, wallH, 2.7, wood, 2.3, wy, 0);
  box(K, gr, 4.5, wallH - 0.05, 0.05, voidMat, 0, wy, -1.28); // dark interior
  const frontZ = 1.35;
  const planks = 26;
  for (let i = 0; i < planks; i++) {
    const px = -2.25 + (i + 0.5) * (4.5 / planks);
    const inDoor = Math.abs(px) < 0.45;
    const inWin = Math.abs(Math.abs(px) - 1.45) < 0.42;
    if (inDoor) continue;
    if (K.rand() < 0.14) continue; // missing plank
    if (inWin) {
      box(K, gr, 4.5 / planks - 0.01, 0.62, 0.06, wood, px, H + 0.16 + 0.31, frontZ);
      box(K, gr, 4.5 / planks - 0.01, 0.55, 0.06, wood, px, H + 0.16 + wallH - 0.275, frontZ);
      continue;
    }
    const broken = K.rand() < 0.12 ? 0.5 + K.rand() * 0.4 : 1;
    box(K, gr, 4.5 / planks - 0.01, wallH * broken, 0.06, wood, px, H + 0.16 + (wallH * broken) / 2, frontZ, 0, 0, (K.rand() - 0.5) * 0.03);
  }
  // Door frame + half-open door
  box(K, gr, 0.08, 2.0, 0.1, woodDark, -0.46, H + 1.16, frontZ);
  box(K, gr, 0.08, 2.0, 0.1, woodDark, 0.46, H + 1.16, frontZ);
  box(K, gr, 1.0, 0.1, 0.1, woodDark, 0, H + 2.16, frontZ);
  const door = box(K, gr, 0.84, 1.92, 0.05, wood, -0.2, H + 1.12, frontZ + 0.35, 0, -1.0, 0);
  door.position.x = -0.62;
  door.position.z = frontZ + 0.33;
  // Windows with ajar shutters (หน้าต่างไม้แง้ม)
  for (const sx of [-1.45, 1.45]) {
    box(K, gr, 0.84, 1.1, 0.05, voidMat, sx, H + 1.33, frontZ - 0.02);
    box(K, gr, 0.42, 1.06, 0.04, wood, sx - 0.55, H + 1.33, frontZ + 0.18, 0, sx < 0 ? 0.9 : 0.4, 0);
    box(K, gr, 0.42, 1.06, 0.04, wood, sx + 0.52, H + 1.33, frontZ + 0.14, 0, sx < 0 ? -0.35 : -1.2, sx > 0 ? 0.12 : 0);
  }
  // Faint glow inside one window (something is home...)
  box(K, gr, 0.3, 0.3, 0.02, K.glow("ruinEyeGlow", 0x7dd3fc, 0.35), 1.45, H + 1.4, frontZ - 0.05);
  // Veranda (ชาน) with broken railing
  box(K, gr, 5.0, 0.12, 1.1, wood, 0, H + 0.1, frontZ + 0.6);
  for (let rx = -2.4; rx <= 2.41; rx += 0.4) {
    if (Math.abs(rx) < 0.5) continue;
    const missing = K.rand() < 0.25;
    if (!missing) box(K, gr, 0.06, 0.7, 0.06, woodDark, rx, H + 0.5, frontZ + 1.12, 0, 0, (K.rand() - 0.5) * 0.25);
  }
  box(K, gr, 2.0, 0.07, 0.07, woodDark, -1.45, H + 0.86, frontZ + 1.12, 0, 0, 0.04);
  box(K, gr, 1.6, 0.07, 0.07, woodDark, 1.75, H + 0.62, frontZ + 1.14, 0, 0, -0.32); // snapped rail
  // Tilted broken staircase (บันไดไม้เอียง) descending toward +X side
  const st = group(K, gr, 1.3, 0, frontZ + 1.25, 0);
  st.rotation.set(0, -0.12, 0.05);
  for (const lx of [-0.38, 0.38]) box(K, st, 0.09, 3.2, 0.12, woodDark, lx, 1.25, 0.95, 0.72, 0, 0);
  for (let i = 0; i < 7; i++) {
    if (i === 3) continue; // missing tread
    box(K, st, 0.72, 0.06, 0.24, wood, 0, 0.22 + i * 0.33, 1.95 - i * 0.29, 0, 0, i === 5 ? 0.18 : 0);
  }
  // Roof: gable with slipping/torn zinc sheets
  box(K, gr, 5.6, 0.05, 2.3, zinc, 0, H + wallH + 0.95, -0.92, -0.62, 0, 0);
  box(K, gr, 3.4, 0.05, 2.3, zinc, -1.1, H + wallH + 0.95, 0.92, 0.62, 0, 0);
  box(K, gr, 1.8, 0.05, 2.0, zinc, 1.95, H + wallH + 0.7, 1.05, 0.85, 0.12, -0.18); // slipped sheet
  box(K, gr, 5.6, 0.1, 0.1, woodDark, 0, H + wallH + 1.6, 0);
  for (const gx of [-2.3, 2.3]) {
    const gable = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.35, 3), wood);
    gable.rotation.set(0, Math.PI / 2, 0);
    gable.scale.set(0.05, 1, 1);
    gable.position.set(gx, H + wallH + 0.82, 0);
    gr.add(gable);
  }
  // Under the house (ใต้ถุน): bamboo cot, clay jars, old loom frame, hanging basket
  const cot = group(K, gr, -0.9, 0, 0.3);
  box(K, cot, 1.8, 0.08, 1.1, K.mat("bamboo", { color: 0xa98a4f, roughness: 0.7 }), 0, 0.48, 0, 0, 0, 0.03);
  for (const [cx, cz] of [[-0.8, -0.45], [0.8, -0.45], [-0.8, 0.45], [0.8, 0.45]]) box(K, cot, 0.07, 0.46, 0.07, woodDark, cx, 0.23, cz);
  addClayJar(K, gr, 1.1, -0.7, 1.2, 0x6b3a1c);
  addClayJar(K, gr, 1.75, -0.35, 1.05, 0x5c3418);
  addClayJar(K, gr, 1.35, 0.25, 0.85, 0x7a4320);
  // Loom frame (หูก)
  for (const lx of [-2.0, -1.3]) box(K, gr, 0.07, 1.4, 0.07, woodDark, lx, 0.7, -1.0);
  box(K, gr, 0.8, 0.07, 0.07, woodDark, -1.65, 1.38, -1.0);
  box(K, gr, 0.7, 0.5, 0.02, K.mat("loomCloth", { color: 0x7f1d1d, roughness: 0.9 }), -1.65, 1.0, -1.0);
  return gr;
}
