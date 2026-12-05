/**
 * Outdoor 3D Set-Dressing & CanvasTexture Signage Library for `3d-diorama`.
 * Decorates 7 outdoor stages (`alley`, `rooftop`, `town_square`, `forest`,
 * `forest_camp`, `park`, `beach`) while preserving base stage geometry and
 * keeping the center actor zone (x in [-1.3, 1.3], z in [-1.0, 1.5]) unobstructed.
 * Safely degrades when `document` is undefined (headless Node tests).
 */

import {
  makeKit,
  addSoiSign,
  addConcretePole,
  wirePoleRun,
  addDrainZ,
  addManhole,
  addMotorbike,
  addKmStone,
  addCurveWarningSign,
  addSingleArmLamp,
  addLightCone,
  addMeanderBund,
  addRicePlot,
  addScarecrow,
  addFishTrap,
  addFishingRods,
  addBambooClump,
  addGroundMist,
  addMoon,
  scatterGrass,
} from "./thai-vernacular3d.js";

function stdMat(THREE, color, roughness = 0.72, metalness = 0.08, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function addBox(THREE, parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(THREE, parent, rt, rb, h, seg, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addSignPlane(
  THREE,
  parent,
  makeSignTexture,
  key,
  texW,
  texH,
  drawFn,
  planeW,
  planeH,
  x,
  y,
  z,
  ry = 0,
  emissiveIntensity = 0
) {
  if (typeof makeSignTexture !== "function") return null;
  const tex = makeSignTexture(THREE, key, texW, texH, drawFn);
  if (!tex) return null;
  const matOpts = { map: tex, roughness: 0.55 };
  if (emissiveIntensity > 0) {
    matOpts.emissive = 0xffffff;
    matOpts.emissiveMap = tex;
    matOpts.emissiveIntensity = emissiveIntensity;
  }
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(planeW, planeH),
    new THREE.MeshStandardMaterial(matOpts)
  );
  plane.position.set(x, y, z);
  if (ry) plane.rotation.y = ry;
  parent.add(plane);
  return plane;
}

function addAcOutdoorUnit(THREE, parent, x, y, z, ry = 0, withBrackets = false) {
  const g = new THREE.Group();
  const bodyMat = stdMat(THREE, 0xe2e8f0, 0.55, 0.15);
  const darkMat = stdMat(THREE, 0x1e293b, 0.6, 0.3);
  const metalMat = stdMat(THREE, 0x64748b, 0.45, 0.65);

  addBox(THREE, g, 0.66, 0.46, 0.28, bodyMat, 0, 0.23, 0);
  // Top louver cap & side intake vents
  addBox(THREE, g, 0.68, 0.04, 0.3, metalMat, 0, 0.47, 0);
  // Circular fan grille on front (+Z)
  addCyl(THREE, g, 0.16, 0.16, 0.03, 16, darkMat, -0.11, 0.23, 0.145, Math.PI / 2, 0, 0);
  addCyl(THREE, g, 0.04, 0.04, 0.04, 10, metalMat, -0.11, 0.23, 0.15, Math.PI / 2, 0, 0);
  addBox(THREE, g, 0.28, 0.022, 0.03, metalMat, -0.11, 0.23, 0.155, 0, 0, 0.55);
  addBox(THREE, g, 0.28, 0.022, 0.03, metalMat, -0.11, 0.23, 0.155, 0, 0, -0.55);
  // Louver grill strips on right front
  for (let i = 0; i < 4; i++) {
    addBox(THREE, g, 0.18, 0.022, 0.02, darkMat, 0.18, 0.13 + i * 0.068, 0.145);
  }
  if (withBrackets) {
    for (const bx of [-0.22, 0.22]) {
      addBox(THREE, g, 0.05, 0.04, 0.34, metalMat, bx, -0.02, -0.02);
      addBox(THREE, g, 0.05, 0.26, 0.04, metalMat, bx, -0.13, -0.15);
    }
  } else {
    for (const bx of [-0.22, 0.22]) {
      addBox(THREE, g, 0.1, 0.06, 0.32, darkMat, bx, -0.03, 0);
    }
  }
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
  return g;
}

function addSaggingWire(THREE, parent, x1, y1, z1, x2, y2, z2, sag, radius, mat, segments = 8) {
  if (!THREE.Vector3) return;
  let prev = new THREE.Vector3(x1, y1, z1);
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const next = new THREE.Vector3(
      x1 + (x2 - x1) * t,
      y1 + (y2 - y1) * t - 4 * sag * t * (1 - t),
      z1 + (z2 - z1) * t
    );
    const len = prev.distanceTo(next);
    const mid = prev.clone().add(next).multiplyScalar(0.5);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
    seg.position.copy(mid);
    seg.lookAt(next);
    seg.rotateX(Math.PI / 2);
    parent.add(seg);
    prev = next;
  }
}

function addVintageLampPost(THREE, parent, x, y, z, height = 2.6, withLight = true) {
  const g = new THREE.Group();
  const ironMat = stdMat(THREE, 0x1e293b, 0.45, 0.7);
  const goldTrim = stdMat(THREE, 0xb45309, 0.4, 0.6);
  const glowMat = stdMat(THREE, 0xfef08a, 0.2, 0, { emissive: 0xfbbf24, emissiveIntensity: 1.6 });

  addCyl(THREE, g, 0.11, 0.17, 0.26, 10, ironMat, 0, 0.13, 0);
  addCyl(THREE, g, 0.055, 0.085, height - 0.55, 10, ironMat, 0, 0.26 + (height - 0.55) / 2, 0);
  addCyl(THREE, g, 0.13, 0.08, 0.1, 10, goldTrim, 0, height - 0.3, 0);

  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), glowMat);
  globe.position.y = height - 0.1;
  g.add(globe);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 8), ironMat);
  cap.position.y = height + 0.08;
  g.add(cap);

  if (withLight) {
    const pt = new THREE.PointLight(0xffd275, 1.15, 6.0);
    pt.position.set(0, height - 0.1, 0);
    g.add(pt);
  }
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function addParkBench(THREE, parent, x, y, z, ry = 0) {
  const g = new THREE.Group();
  const woodMat = stdMat(THREE, 0xb45309, 0.72, 0.05);
  const ironMat = stdMat(THREE, 0x1e293b, 0.5, 0.65);

  for (const sx of [-0.42, 0.42]) {
    addBox(THREE, g, 0.06, 0.4, 0.42, ironMat, sx, 0.2, 0);
    addBox(THREE, g, 0.05, 0.48, 0.06, ironMat, sx, 0.6, -0.18, -0.18, 0, 0);
    addBox(THREE, g, 0.05, 0.05, 0.42, ironMat, sx, 0.54, 0.02);
  }
  // Seat & backrest wooden slats
  for (const sz of [-0.1, 0.02, 0.14]) {
    addBox(THREE, g, 0.96, 0.045, 0.09, woodMat, 0, 0.41, sz);
  }
  for (const by of [0.58, 0.72]) {
    addBox(THREE, g, 0.96, 0.09, 0.045, woodMat, 0, by, -0.19 - (by - 0.58) * 0.18, -0.18, 0, 0);
  }
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
  return g;
}

function addTrashBin(THREE, parent, x, y, z, variant = "metal") {
  const g = new THREE.Group();
  if (variant === "park") {
    const metal = stdMat(THREE, 0x1e293b, 0.5, 0.6);
    const wood = stdMat(THREE, 0x92400e, 0.75, 0.05);
    addBox(THREE, g, 0.38, 0.58, 0.38, metal, 0, 0.29, 0);
    for (const sx of [-0.12, 0, 0.12]) {
      addBox(THREE, g, 0.07, 0.48, 0.4, wood, sx, 0.28, 0);
    }
    addBox(THREE, g, 0.42, 0.06, 0.42, metal, 0, 0.6, 0);
  } else {
    const binMat = stdMat(THREE, 0x475569, 0.55, 0.45);
    const lidMat = stdMat(THREE, 0x334155, 0.5, 0.5);
    addCyl(THREE, g, 0.2, 0.17, 0.54, 12, binMat, 0, 0.27, 0);
    addCyl(THREE, g, 0.22, 0.22, 0.06, 12, lidMat, 0, 0.56, 0);
    addBox(THREE, g, 0.1, 0.04, 0.04, lidMat, 0, 0.6, 0);
  }
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function addFlowerCluster(THREE, parent, x, y, z, petalColor = 0xf472b6, scale = 1) {
  const g = new THREE.Group();
  const leafMat = stdMat(THREE, 0x16a34a, 0.75, 0.02);
  const petalMat = stdMat(THREE, petalColor, 0.65, 0.02);
  const centerMat = stdMat(THREE, 0xfacc15, 0.5, 0.05);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.08, 7, 6), leafMat);
    leaf.scale.set(1.2, 0.45, 0.8);
    leaf.position.set(Math.cos(a) * 0.06, 0.04, Math.sin(a) * 0.06);
    g.add(leaf);
  }
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.075, 0), petalMat);
  head.position.y = 0.12;
  const bud = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), centerMat);
  bud.position.y = 0.15;
  g.add(head, bud);
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);
  return g;
}

function decorateAlley(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;
  const metalMat = stdMat(THREE, 0x334155, 0.45, 0.65);
  const pipeMat = stdMat(THREE, 0x1e293b, 0.5, 0.6);
  const boxMat = stdMat(THREE, 0xb45309, 0.85, 0.02);
  const boxTape = stdMat(THREE, 0xfde68a, 0.7, 0.02);
  const puddleMat = stdMat(THREE, 0x0f172a, 0.05, 0.88, {
    emissive: 0x1e1b4b,
    emissiveIntensity: 0.35,
  });
  const wireMat = stdMat(THREE, 0x090d16, 0.7, 0.2);

  // Wall-mounted AC outdoor units (left wall x=-2.4, right wall x=+2.4)
  addAcOutdoorUnit(THREE, stageGroup, -3.04, 2.2, -1.32, Math.PI / 2, true);
  addAcOutdoorUnit(THREE, stageGroup, -3.04, 2.9, -1.38, Math.PI / 2, true);
  addAcOutdoorUnit(THREE, stageGroup, 3.04, 2.45, -4.55, -Math.PI / 2, true);

  // Vertical rain gutter down left wall + horizontal utility conduit
  addCyl(THREE, stageGroup, 0.055, 0.055, 5.2, 10, pipeMat, -3.13, 2.6, -0.95);
  addCyl(THREE, stageGroup, 0.03, 0.03, 7.0, 8, metalMat, 3.14, 3.25, -3.5, Math.PI / 2, 0, 0);

  // Projecting glowing neon kanji/Thai shop sign (CanvasTexture) on left wall
  const signFrame = addBox(THREE, stageGroup, 0.88, 0.46, 0.09, pipeMat, -2.58, 2.22, -3.95);
  addBox(THREE, stageGroup, 0.45, 0.035, 0.035, metalMat, -2.98, 2.38, -3.95);
  addBox(THREE, stageGroup, 0.45, 0.035, 0.035, metalMat, -2.98, 2.06, -3.95);
  addSignPlane(
    THREE,
    signFrame,
    makeSignTexture,
    "alley-neon-ramen",
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = "#0f0720";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 4;
      ctx.strokeRect(28, 28, w - 56, h - 56);
      ctx.fillStyle = "#22d3ee";
      ctx.font = "bold 58px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ラーメン • 24H", w / 2, 114);
      ctx.fillStyle = "#fda4af";
      ctx.font = "bold 40px sans-serif";
      ctx.fillText("ราเม็งเปิดดึก", w / 2, 186);
    },
    0.82,
    0.4,
    0,
    0,
    0.052,
    0,
    0.95
  );
  const neonGlow = new THREE.PointLight(0xf43f5e, 1.05, 5.2);
  neonGlow.position.set(-2.35, 2.15, -3.6);
  stageGroup.add(neonGlow);

  // Secondary vertical/small neon shop sign on right wall
  const rSign = addBox(THREE, stageGroup, 0.66, 0.36, 0.08, pipeMat, 2.68, 2.38, -1.55);
  addBox(THREE, stageGroup, 0.38, 0.03, 0.03, metalMat, 3.0, 2.38, -1.55);
  addSignPlane(
    THREE,
    rSign,
    makeSignTexture,
    "alley-neon-bar",
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = "#081426";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.fillStyle = "#fde047";
      ctx.font = "bold 62px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("OPEN • ร้านชา", w / 2, 145);
    },
    0.6,
    0.31,
    0,
    0,
    0.048,
    0,
    0.9
  );

  // Hanging glowing red paper lantern on right wall
  addBox(THREE, stageGroup, 0.62, 0.04, 0.04, pipeMat, 2.88, 3.04, -2.32);
  addCyl(THREE, stageGroup, 0.012, 0.012, 0.32, 6, pipeMat, 2.62, 2.88, -2.32);
  const lanternMat = stdMat(THREE, 0xef4444, 0.35, 0, {
    emissive: 0xff4500,
    emissiveIntensity: 1.55,
  });
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), lanternMat);
  lantern.scale.set(1, 1.38, 1);
  lantern.position.set(2.62, 2.52, -2.32);
  stageGroup.add(lantern);
  addCyl(THREE, stageGroup, 0.11, 0.11, 0.04, 12, pipeMat, 2.62, 2.77, -2.32);
  addCyl(THREE, stageGroup, 0.11, 0.11, 0.04, 12, pipeMat, 2.62, 2.26, -2.32);
  const lanternLight = new THREE.PointLight(0xff6b35, 1.5, 5.8);
  lanternLight.position.set(2.52, 2.45, -2.25);
  stageGroup.add(lanternLight);

  // Trash bins & stacked cardboard boxes along wall edges (clear of [-1.3, 1.3])
  addTrashBin(THREE, stageGroup, 1.94, 0, -1.85);
  addTrashBin(THREE, stageGroup, -1.96, 0, -1.95);
  addTrashBin(THREE, stageGroup, 1.88, 0, -4.85);
  addBox(THREE, stageGroup, 0.46, 0.38, 0.44, boxMat, 1.96, 0.19, -2.62, 0, 0.18, 0);
  addBox(THREE, stageGroup, 0.47, 0.05, 0.08, boxTape, 1.96, 0.38, -2.62, 0, 0.18, 0);
  addBox(THREE, stageGroup, 0.36, 0.3, 0.34, boxMat, 1.92, 0.53, -2.58, 0, -0.22, 0);

  // Reflective rain puddles on wet asphalt
  for (const [px, pz, sx, sz, tint] of [
    [0.18, -1.85, 0.85, 0.58, 0x3b1d4a],
    [-0.28, -3.55, 0.95, 0.65, 0x164e63],
    [0.25, 0.35, 0.72, 0.45, 0x1e293b],
  ]) {
    const pMat = puddleMat.clone();
    pMat.emissive.setHex(tint);
    const puddle = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.012, 18), pMat);
    puddle.scale.set(sx, 1, sz);
    puddle.position.set(px, 0.008, pz);
    stageGroup.add(puddle);
  }

  // Overhead sagging utility wires crossing the alley
  addSaggingWire(THREE, stageGroup, -3.18, 3.75, -1.65, 3.18, 3.62, -1.95, 0.36, 0.015, wireMat);
  addSaggingWire(THREE, stageGroup, -3.18, 3.92, -2.85, 3.18, 3.8, -3.25, 0.42, 0.015, wireMat);
  addSaggingWire(THREE, stageGroup, -3.18, 3.55, -4.25, 3.18, 3.72, -4.55, 0.32, 0.014, wireMat);

  // Distant recessed back-alley building closure at z=-16.8 so corridor doesn't end in void
  const windowGlow = stdMat(THREE, 0xffd891, 0.4, 0, { emissive: 0xe6a653, emissiveIntensity: 0.6 });
  for (const side of [-1, 1]) {
    for (const z of [-8.2, -12.3]) {
      addBox(THREE, stageGroup, 0.15, 1.18, 1.48, pipeMat, side * 3.13, 3.35, z);
      addBox(THREE, stageGroup, 0.1, 0.94, 1.22, windowGlow, side * 3.04, 3.35, z);
    }
  }
  const endWall = stdMat(THREE, 0x1e293b, 0.9, 0.05);
  addBox(THREE, stageGroup, 6.8, 7.6, 0.4, endWall, 0, 3.6, -16.8);
  addBox(THREE, stageGroup, 1.1, 2.1, 0.1, pipeMat, 0, 1.05, -16.56);

  // Thai vernacular alley details: concrete utility poles, tangled wires, soi sign, drains, motorbike
  const K = makeKit(THREE, 41);
  const p1 = addConcretePole(K, stageGroup, -2.55, -3.9, { height: 6.4, transformer: true, coils: true, meters: 2, lampSide: 1, lamp: true });
  const p2 = addConcretePole(K, stageGroup, -2.55, -11.5, { height: 6.4, coils: true, meters: 1, lampSide: 1, lamp: true });
  wirePoleRun(K, stageGroup, [p1, p2], { extraSlack: 0.25, bundles: 3 });
  addSoiSign(K, stageGroup, -2.2, -2.15, Math.PI / 2, { main: "ซอย 9", sub: "ซอยสุขใจ" });
  addDrainZ(K, stageGroup, -2.75, -15.5, 2.5, 0.36);
  addDrainZ(K, stageGroup, 2.75, -15.5, 2.5, 0.36);
  addManhole(K, stageGroup, 0.0, -4.6, 0.36);
  addMotorbike(K, stageGroup, 2.05, -5.2, 0.2, 0xb91c1c);
}

function decorateRooftop(THREE, stageGroup, helpers) {
  const { makeSignTexture, addPottedPlant } = helpers;
  const steelMat = stdMat(THREE, 0x475569, 0.45, 0.7);
  const tankMat = stdMat(THREE, 0x94a3b8, 0.42, 0.55);
  const bandMat = stdMat(THREE, 0x334155, 0.5, 0.65);
  const wireMat = stdMat(THREE, 0xcbd5e1, 0.5, 0.4);

  // Elevated rooftop water tank on braced steel legs (back-left)
  const tankGroup = new THREE.Group();
  for (const [lx, lz] of [
    [-0.36, -0.36],
    [0.36, -0.36],
    [-0.36, 0.36],
    [0.36, 0.36],
  ]) {
    addBox(THREE, tankGroup, 0.07, 1.06, 0.07, steelMat, lx, 0.53, lz);
  }
  // Horizontal brace bars
  for (const by of [0.35, 0.88]) {
    addBox(THREE, tankGroup, 0.78, 0.045, 0.045, steelMat, 0, by, 0.36);
    addBox(THREE, tankGroup, 0.78, 0.045, 0.045, steelMat, 0, by, -0.36);
    addBox(THREE, tankGroup, 0.045, 0.045, 0.78, steelMat, -0.36, by, 0);
    addBox(THREE, tankGroup, 0.045, 0.045, 0.78, steelMat, 0.36, by, 0);
  }
  addBox(THREE, tankGroup, 0.88, 0.07, 0.88, steelMat, 0, 1.08, 0);
  addCyl(THREE, tankGroup, 0.42, 0.42, 1.02, 18, tankMat, 0, 1.62, 0);
  addCyl(THREE, tankGroup, 0.435, 0.435, 0.06, 18, bandMat, 0, 1.38, 0);
  addCyl(THREE, tankGroup, 0.435, 0.435, 0.06, 18, bandMat, 0, 1.85, 0);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.24, 18), tankMat);
  cap.position.y = 2.25;
  tankGroup.add(cap);
  // Water outlet pipe descending to roof
  addCyl(THREE, tankGroup, 0.035, 0.035, 1.15, 8, bandMat, 0.2, 0.58, 0.22);
  tankGroup.position.set(-1.38, 0, -3.55);
  stageGroup.add(tankGroup);

  // Dual AC condenser units on left midground (outside actor zone)
  addAcOutdoorUnit(THREE, stageGroup, -1.68, 0.06, -1.92, 0.32, false);
  addAcOutdoorUnit(THREE, stageGroup, -1.68, 0.06, -2.62, 0.28, false);

  // Safety railing / fence bars above back parapet (z=-4.4, parapet top y=0.97)
  for (let fx = -3.6; fx <= 3.6; fx += 0.9) {
    addCyl(THREE, stageGroup, 0.025, 0.025, 0.62, 8, steelMat, fx, 1.28, -4.4);
  }
  addBox(THREE, stageGroup, 7.3, 0.04, 0.04, steelMat, 0, 1.58, -4.4);
  addBox(THREE, stageGroup, 7.3, 0.025, 0.025, steelMat, 0, 1.28, -4.4);

  // Clothesline with hanging shirts (back-right)
  addCyl(THREE, stageGroup, 0.032, 0.04, 1.72, 8, steelMat, 0.22, 0.86, -3.45);
  addCyl(THREE, stageGroup, 0.032, 0.04, 1.72, 8, steelMat, 1.92, 0.86, -3.45);
  addSaggingWire(THREE, stageGroup, 0.22, 1.65, -3.45, 1.92, 1.65, -3.45, 0.07, 0.008, wireMat, 6);
  const shirts = [
    [0.62, 0xf8fafc, 0.34, 0.42],
    [1.08, 0x60a5fa, 0.36, 0.44],
    [1.54, 0xfca5a5, 0.32, 0.38],
  ];
  for (const [sx, col, sw, sh] of shirts) {
    const sm = stdMat(THREE, col, 0.82, 0.02);
    const dropY = 1.6 - 0.05;
    addBox(THREE, stageGroup, sw, sh, 0.05, sm, sx, dropY - sh / 2, -3.45, 0.05, 0, 0);
    // Sleeves
    addBox(THREE, stageGroup, 0.12, 0.14, 0.045, sm, sx - sw / 2 - 0.04, dropY - 0.08, -3.45, 0, 0, 0.35);
    addBox(THREE, stageGroup, 0.12, 0.14, 0.045, sm, sx + sw / 2 + 0.04, dropY - 0.08, -3.45, 0, 0, -0.35);
  }

  // Potted plants along parapet & right edge (reusing helpers.addPottedPlant)
  if (typeof addPottedPlant === "function") {
    addPottedPlant(THREE, stageGroup, 1.42, 0, -3.88, 0.95);
    addPottedPlant(THREE, stageGroup, 1.82, 0, -3.72, 1.08);
    addPottedPlant(THREE, stageGroup, 1.58, 0, -3.15, 0.82);
    addPottedPlant(THREE, stageGroup, 1.72, 0, -1.78, 0.9);
  }

  // Industrial rooftop access sign on parapet
  const signBox = addBox(THREE, stageGroup, 0.68, 0.34, 0.05, bandMat, 0.72, 0.62, -4.2);
  addSignPlane(
    THREE,
    signBox,
    makeSignTexture,
    "rooftop-access-sign",
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = "#facc15";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = "#1e293b";
      ctx.font = "bold 32px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ROOFTOP", w / 2, 56);
      ctx.font = "bold 24px sans-serif";
      ctx.fillText("AREA C-04", w / 2, 96);
    },
    0.62,
    0.29,
    0,
    0,
    0.032
  );

  // Distant glowing city skyline towers + rooftop antennas beyond parapet
  const skyTowerMat = stdMat(THREE, 0x1e293b, 0.85, 0.15);
  const winGlowWarm = stdMat(THREE, 0xfef08a, 0.25, 0, { emissive: 0xfbbf24, emissiveIntensity: 0.95 });
  const beaconMat = stdMat(THREE, 0xef4444, 0.2, 0, { emissive: 0xef4444, emissiveIntensity: 1.6 });
  // A paler skyline behind the lit towers remains visible between their roofs.
  const horizonMat = stdMat(THREE, 0x596c83, 0.94);
  for (const [x, h, w] of [[-11, 6.8, 4.2], [-7, 8.2, 2.8], [-3.8, 9.6, 2.9], [-0.3, 7.8, 3.2], [3, 9.4, 2.2], [6.2, 8.8, 3.4], [10.3, 7, 4.1]]) {
    addBox(THREE, stageGroup, w, h, 2.5, horizonMat, x, h / 2 - 2, -20);
  }
  // Expansion joints and flush drainage channels between the rooftop slabs.
  for (const x of [-3.4, -1.7, 0, 1.7, 3.4]) {
    addBox(THREE, stageGroup, 0.015, 0.003, 18, skyTowerMat, x, 0.001, 4.6);
  }
  for (const z of [-3.2, -0.5, 2.2, 4.9, 7.6]) {
    addBox(THREE, stageGroup, 18.8, 0.003, 0.015, skyTowerMat, 0, 0.002, z);
  }
  const towers = [
    [-4.8, 5.8, -11.5, 1.7, 1.6],
    [-3.1, 7.2, -12.8, 1.5, 1.5],
    [-1.4, 5.2, -10.5, 1.6, 1.4],
    [0.3, 6.8, -13.2, 1.8, 1.7],
    [2.1, 5.9, -11.0, 1.5, 1.5],
    [3.8, 7.6, -12.6, 1.7, 1.6],
    [5.4, 5.4, -10.8, 1.6, 1.5],
  ];
  towers.forEach(([tx, th, tz, tw, td], idx) => {
    addBox(THREE, stageGroup, tw, th, td, skyTowerMat, tx, th / 2 - 2.2, tz);
    // Scattered glowing skyline windows facing +Z
    const frontZ = tz + td / 2 + 0.02;
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col <= 1; col++) {
        if ((row + col + idx) % 3 === 0) continue;
        addBox(THREE, stageGroup, 0.22, 0.26, 0.03, winGlowWarm, tx + col * 0.42, th - 3.6 + row * 0.46, frontZ);
      }
    }
    if (idx % 2 === 1) {
      addCyl(THREE, stageGroup, 0.02, 0.035, 1.1, 6, steelMat, tx, th - 2.2 + 0.55, tz);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), beaconMat);
      beacon.position.set(tx, th - 2.2 + 1.12, tz);
      stageGroup.add(beacon);
    }
  });
}

function decorateTownSquare(THREE, stageGroup, helpers) {
  const { makeSignTexture, addPottedPlant, addWindowWithCurtains } = helpers;
  const stoneMat = stdMat(THREE, 0xcbd5e1, 0.78, 0.06);
  const cobbleDark = stdMat(THREE, 0x475569, 0.85, 0.05);
  const cobbleLight = stdMat(THREE, 0x94a3b8, 0.82, 0.05);
  const waterMat = stdMat(THREE, 0x38bdf8, 0.16, 0.1, { emissive: 0x0284c7, emissiveIntensity: 0.25 });
  const creamWall = stdMat(THREE, 0xfef3c7, 0.84, 0.04);
  const ochreWall = stdMat(THREE, 0xfde68a, 0.84, 0.04);
  const woodMat = stdMat(THREE, 0x78350f, 0.7, 0.05);
  const winWarm = stdMat(THREE, 0xfef08a, 0.25, 0, { emissive: 0xf59e0b, emissiveIntensity: 0.7 });

  // Cobblestone center ring border & flat mosaic inlays on existing centerRing (y=0.003, center=(0,0.2))
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const mat = i % 2 === 0 ? cobbleLight : cobbleDark;
    addBox(THREE, stageGroup, 0.42, 0.004, 0.22, mat, Math.cos(a) * 2.48, 0.006, 0.2 + Math.sin(a) * 2.48, 0, -a, 0);
  }
  for (const [cx, cz, cw, cd] of [
    [-0.95, -0.55, 0.34, 0.24],
    [0.92, -0.68, 0.32, 0.26],
    [-0.75, 0.95, 0.36, 0.22],
    [0.82, 0.88, 0.3, 0.24],
    [0.05, -1.35, 0.4, 0.26],
  ]) {
    addBox(THREE, stageGroup, cw, 0.004, cd, cobbleDark, cx, 0.006, cz, 0, cx * 0.4, 0);
  }

  // Beyond the fountain, pitched roofs rise across the far side of the square.
  for (const [x, z, h, facade] of [[-5.5, -11, 3.5, ochreWall], [-2.7, -12, 4.1, creamWall], [0.4, -13, 3.2, ochreWall], [3.4, -11.8, 3.8, creamWall], [6.3, -12.6, 3.4, ochreWall]]) {
    addBox(THREE, stageGroup, 2.7, h, 2.3, facade, x, h / 2, z);
    for (const side of [-1, 1]) {
      addBox(THREE, stageGroup, 1.66, 0.14, 2.6, woodMat, x + side * 0.72, h + 0.33, z, 0, 0, -side * 0.43);
      addBox(THREE, stageGroup, 0.47, 0.74, 0.08, woodMat, x + side * 0.64, h - 0.8, z + 1.15);
    }
  }
  // Tiered stone plaza fountain in background (z=-3.65, clear of actor zone)
  const fGroup = new THREE.Group();
  addCyl(THREE, fGroup, 0.94, 1.0, 0.36, 20, stoneMat, 0, 0.18, 0);
  addCyl(THREE, fGroup, 0.78, 0.78, 0.32, 20, waterMat, 0, 0.21, 0);
  addCyl(THREE, fGroup, 0.16, 0.22, 0.72, 12, stoneMat, 0, 0.56, 0);
  addCyl(THREE, fGroup, 0.44, 0.26, 0.18, 16, stoneMat, 0, 0.92, 0);
  addCyl(THREE, fGroup, 0.36, 0.36, 0.05, 16, waterMat, 0, 1.0, 0);
  addCyl(THREE, fGroup, 0.09, 0.12, 0.26, 10, stoneMat, 0, 1.12, 0);
  const spout = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), waterMat);
  spout.position.y = 1.28;
  fGroup.add(spout);
  fGroup.position.set(0, 0, -3.65);
  stageGroup.add(fGroup);

  // Right café shopfront with striped red/white awning + 'TOWN SQUARE' sign
  const cafe = new THREE.Group();
  addBox(THREE, cafe, 2.55, 3.8, 1.6, creamWall, 0, 1.9, 0);
  addBox(THREE, cafe, 2.62, 0.14, 1.68, woodMat, 0, 2.42, 0);
  addBox(THREE, cafe, 1.55, 1.15, 0.08, winWarm, -0.2, 1.12, 0.81);
  addBox(THREE, cafe, 0.62, 1.65, 0.08, woodMat, 0.85, 0.85, 0.81);
  // Striped awning
  const redMat = stdMat(THREE, 0xdc2626, 0.72, 0.04);
  const whiteMat = stdMat(THREE, 0xf8fafc, 0.75, 0.04);
  for (let i = 0; i < 7; i++) {
    const sx = -1.05 + i * 0.35;
    addBox(THREE, cafe, 0.35, 0.1, 0.86, i % 2 === 0 ? redMat : whiteMat, sx, 2.08, 1.16, 0.32, 0, 0);
  }
  const signBoard = addBox(THREE, cafe, 2.1, 0.56, 0.12, woodMat, 0, 2.66, 0.84);
  addSignPlane(
    THREE,
    signBoard,
    makeSignTexture,
    "town-square-sign",
    512,
    160,
    (ctx, w, h) => {
      ctx.fillStyle = "#451a03";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = "#fef3c7";
      ctx.font = "bold 46px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("TOWN SQUARE", w / 2, 76);
      ctx.fillStyle = "#fca5a5";
      ctx.font = "bold 26px sans-serif";
      ctx.fillText("CAFE  •  BAKERY", w / 2, 124);
    },
    1.96,
    0.46,
    0,
    0,
    0.072
  );
  if (typeof addWindowWithCurtains === "function") {
    addWindowWithCurtains(THREE, cafe, 0, 3.3, 0.82, 1.25, 0.85, 0xfef3c7);
  }
  if (typeof addPottedPlant === "function") {
    addPottedPlant(THREE, cafe, -1.12, 0, 1.05, 0.95);
    addPottedPlant(THREE, cafe, 1.18, 0, 1.05, 0.95);
  }
  cafe.position.set(2.05, 0, -4.35);
  cafe.rotation.y = -0.24;
  stageGroup.add(cafe);

  // Left European townhouse facade for depth
  const house = new THREE.Group();
  addBox(THREE, house, 2.35, 3.85, 1.6, ochreWall, 0, 1.92, 0);
  addBox(THREE, house, 1.35, 1.05, 0.08, winWarm, 0, 1.15, 0.81);
  if (typeof addWindowWithCurtains === "function") {
    addWindowWithCurtains(THREE, house, 0, 2.95, 0.82, 1.2, 0.95, 0xe0f2fe);
  }
  if (typeof addPottedPlant === "function") {
    addPottedPlant(THREE, house, 0.98, 0, 1.05, 0.95);
  }
  house.position.set(-2.12, 0, -4.45);
  house.rotation.y = 0.24;
  stageGroup.add(house);

  // Wooden planter boxes with colorful flowers
  const soilMat = stdMat(THREE, 0x3b2314, 0.92, 0);
  const flowerColors = [0xf43f5e, 0xfacc15, 0xa855f7, 0xfb923c, 0xf8fafc];
  for (const [px, pz, ry] of [
    [-1.68, -1.85, 0.32],
    [1.68, -2.18, -0.32],
  ]) {
    const pBox = new THREE.Group();
    addBox(THREE, pBox, 0.84, 0.28, 0.42, woodMat, 0, 0.14, 0);
    addBox(THREE, pBox, 0.76, 0.06, 0.34, soilMat, 0, 0.26, 0);
    for (let i = 0; i < 5; i++) {
      addFlowerCluster(THREE, pBox, -0.28 + i * 0.14, 0.27, (i % 2 === 0 ? -1 : 1) * 0.06, flowerColors[i], 0.92);
    }
    pBox.position.set(px, 0, pz);
    pBox.rotation.y = ry;
    stageGroup.add(pBox);
  }

  // Vintage street lamps, park bench & trash bin outside center actor zone
  addVintageLampPost(THREE, stageGroup, -1.75, 0, -2.85, 2.65, true);
  addVintageLampPost(THREE, stageGroup, 1.75, 0, -2.75, 2.65, true);
  addParkBench(THREE, stageGroup, 1.82, 0, -1.62, -0.72);
  addTrashBin(THREE, stageGroup, 1.96, 0, -2.28, "park");
}

function addMossyBoulder(THREE, parent, x, y, z, r, rotY = 0) {
  const rockMat = stdMat(THREE, 0x64748b, 0.88, 0.04);
  const mossCapMat = stdMat(THREE, 0x4d7c0f, 0.9, 0.02);
  const g = new THREE.Group();
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
  rock.scale.set(1.15, 0.85, 1.0);
  rock.position.y = r * 0.65;
  const mossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 0.82, 0), mossCapMat);
  mossCap.scale.set(1.08, 0.35, 0.92);
  mossCap.position.set(0, r * 1.12, 0);
  g.add(rock, mossCap);
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);
}

function addMushroom(THREE, parent, x, y, z, scale = 1) {
  const stemMat = stdMat(THREE, 0xfef3c7, 0.8, 0.02);
  const capMat = stdMat(THREE, 0xef4444, 0.55, 0.04);
  const dotMat = stdMat(THREE, 0xffffff, 0.6, 0.02);
  const g = new THREE.Group();
  addCyl(THREE, g, 0.032, 0.045, 0.14, 8, stemMat, 0, 0.07, 0);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
  cap.position.y = 0.12;
  g.add(cap);
  for (const [dx, dy, dz] of [
    [0.05, 0.19, 0.05],
    [-0.06, 0.18, 0.03],
    [0.01, 0.21, -0.06],
  ]) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), dotMat);
    dot.position.set(dx, dy, dz);
    g.add(dot);
  }
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);
}

function decorateForest(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;
  const barkMat = stdMat(THREE, 0x5c3a21, 0.9, 0.02);
  const woodCutMat = stdMat(THREE, 0xd6b07c, 0.85, 0.02);
  const mossMat = stdMat(THREE, 0x4d7c0f, 0.92, 0.02);
  const plankMat = stdMat(THREE, 0x92400e, 0.78, 0.04);

  // Wooden trail signpost 'TRAIL ->' (CanvasTexture) on left edge of path
  const postGroup = new THREE.Group();
  addCyl(THREE, postGroup, 0.065, 0.078, 1.38, 8, barkMat, 0, 0.69, 0);
  const mainBoard = addBox(THREE, postGroup, 0.86, 0.28, 0.065, plankMat, 0.06, 1.14, 0.05);
  const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.2, 4), plankMat);
  arrowTip.rotation.z = -Math.PI / 2;
  arrowTip.rotation.x = Math.PI / 4;
  arrowTip.position.set(0.56, 1.14, 0.05);
  postGroup.add(arrowTip);
  addSignPlane(
    THREE,
    mainBoard,
    makeSignTexture,
    "forest-trail-sign",
    512,
    160,
    (ctx, w, h) => {
      ctx.fillStyle = "#78350f";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = "#fef3c7";
      ctx.font = "bold 66px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("TRAIL →", w / 2, 102);
    },
    0.78,
    0.23,
    0,
    0,
    0.04
  );
  addBox(THREE, postGroup, 0.68, 0.18, 0.055, barkMat, -0.04, 0.84, 0.05, 0, 0, -0.05);
  postGroup.position.set(-1.55, 0, -1.85);
  postGroup.rotation.y = 0.28;
  stageGroup.add(postGroup);

  // Mossy boulder clusters (carefully away from existing r1=(-1.9,-0.6) & r2=(1.95,-0.9))
  addMossyBoulder(THREE, stageGroup, 1.68, 0, -2.15, 0.34, 0.4);
  addMossyBoulder(THREE, stageGroup, 2.02, 0, -2.35, 0.24, 1.1);
  addMossyBoulder(THREE, stageGroup, -2.08, 0, -1.28, 0.28, -0.5);
  addMossyBoulder(THREE, stageGroup, -1.68, 0, -2.85, 0.3, 0.8);

  // Fallen mossy log on right side
  const log = new THREE.Group();
  addCyl(THREE, log, 0.21, 0.23, 1.48, 10, barkMat, 0, 0.2, 0, 0, 0, Math.PI / 2);
  addCyl(THREE, log, 0.16, 0.16, 1.5, 10, woodCutMat, 0, 0.2, 0, 0, 0, Math.PI / 2);
  addBox(THREE, log, 0.95, 0.08, 0.22, mossMat, -0.1, 0.4, 0.02);
  addCyl(THREE, log, 0.06, 0.08, 0.28, 8, barkMat, 0.35, 0.36, 0.08, 0.4, 0, -0.4);
  log.position.set(1.74, 0, -2.98);
  log.rotation.y = -0.52;
  stageGroup.add(log);

  // Stylized red/white mushrooms along forest edges
  for (const [mx, mz, ms] of [
    [-1.52, -1.32, 1.05],
    [-1.68, -1.46, 0.72],
    [1.46, -1.44, 1.1],
    [1.62, -1.58, 0.78],
    [1.56, -3.38, 0.95],
    [-1.74, -2.42, 0.85],
  ]) {
    addMushroom(THREE, stageGroup, mx, 0, mz, ms);
  }

  // Wildflowers flanking the dirt trail (strictly outside x in [-1.3, 1.3])
  const wfColors = [0xfef08a, 0xf472b6, 0xc084fc, 0xf8fafc, 0xfb923c];
  [
    [-1.42, -0.55],
    [-1.62, -0.95],
    [-1.46, -2.42],
    [1.42, -0.45],
    [1.64, -1.15],
    [1.48, -2.55],
    [1.55, 0.25],
    [-1.48, 0.32],
  ].forEach(([fx, fz], idx) => {
    addFlowerCluster(THREE, stageGroup, fx, 0, fz, wfColors[idx % wfColors.length], 0.95);
  });
}

function decorateForestCamp(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;
  const woodMat = stdMat(THREE, 0x5c3a21, 0.88, 0.03);
  const splitWood = stdMat(THREE, 0xd6b07c, 0.82, 0.02);
  const metalMat = stdMat(THREE, 0x475569, 0.45, 0.65);
  const packMat = stdMat(THREE, 0x0284c7, 0.75, 0.05);
  const strapMat = stdMat(THREE, 0x78350f, 0.8, 0.05);
  const rollMat = stdMat(THREE, 0xfacc15, 0.78, 0.04);

  // Hanging lantern on wooden pole beside camp
  const poleGroup = new THREE.Group();
  addCyl(THREE, poleGroup, 0.045, 0.058, 1.88, 8, woodMat, 0, 0.94, 0);
  addBox(THREE, poleGroup, 0.42, 0.055, 0.055, woodMat, 0.18, 1.8, 0);
  addBox(THREE, poleGroup, 0.28, 0.04, 0.04, woodMat, 0.1, 1.66, 0, 0, 0, 0.78);
  addCyl(THREE, poleGroup, 0.012, 0.012, 0.22, 6, metalMat, 0.34, 1.68, 0);
  const lanternGlow = stdMat(THREE, 0xfef08a, 0.2, 0, { emissive: 0xffa726, emissiveIntensity: 1.6 });
  addCyl(THREE, poleGroup, 0.11, 0.09, 0.04, 8, metalMat, 0.34, 1.56, 0);
  addCyl(THREE, poleGroup, 0.085, 0.085, 0.18, 8, lanternGlow, 0.34, 1.46, 0);
  addCyl(THREE, poleGroup, 0.095, 0.11, 0.04, 8, metalMat, 0.34, 1.35, 0);
  const lLight = new THREE.PointLight(0xffb74d, 1.25, 5.5);
  lLight.position.set(0.34, 1.45, 0);
  poleGroup.add(lLight);
  poleGroup.position.set(-1.68, 0, -1.85);
  stageGroup.add(poleGroup);

  // Stacked firewood pyramid + chopping stump with axe (right background)
  const stack = new THREE.Group();
  for (let row = 0; row < 3; row++) {
    const count = 3 - row;
    for (let i = 0; i < count; i++) {
      const lx = (i - (count - 1) / 2) * 0.15;
      const ly = 0.075 + row * 0.13;
      addCyl(THREE, stack, 0.07, 0.07, 0.56, 8, woodMat, lx, ly, 0, Math.PI / 2, 0, 0);
    }
  }
  stack.position.set(1.72, 0, -2.55);
  stack.rotation.y = -0.35;
  stageGroup.add(stack);

  // Chopping stump + embedded axe
  const stump = new THREE.Group();
  addCyl(THREE, stump, 0.22, 0.26, 0.42, 10, woodMat, 0, 0.21, 0);
  addCyl(THREE, stump, 0.2, 0.2, 0.02, 10, splitWood, 0, 0.425, 0);
  const axeBlade = stdMat(THREE, 0x94a3b8, 0.35, 0.8);
  addBox(THREE, stump, 0.04, 0.16, 0.18, axeBlade, 0, 0.47, 0.02, 0.25, 0, 0);
  addBox(THREE, stump, 0.045, 0.48, 0.055, splitWood, 0, 0.66, -0.14, -0.68, 0, 0);
  stump.position.set(1.64, 0, -3.22);
  stump.rotation.y = -0.45;
  stageGroup.add(stump);

  // Cozy sitting logs outside actor zone
  addCyl(THREE, stageGroup, 0.15, 0.16, 0.92, 9, woodMat, -1.62, 0.14, -1.25, Math.PI / 2, 0, 0.58);
  addCyl(THREE, stageGroup, 0.15, 0.16, 0.88, 9, woodMat, 1.74, 0.14, -1.38, Math.PI / 2, 0, -0.68);

  // Backpack & sleeping roll beside orange tent (tent is at (-1.1, -3.2))
  const gear = new THREE.Group();
  addBox(THREE, gear, 0.36, 0.44, 0.24, packMat, 0, 0.24, 0);
  addBox(THREE, gear, 0.38, 0.12, 0.26, packMat, 0, 0.44, 0.01);
  addBox(THREE, gear, 0.26, 0.2, 0.08, packMat, 0, 0.18, 0.14);
  for (const sx of [-0.1, 0.1]) {
    addBox(THREE, gear, 0.04, 0.36, 0.03, strapMat, sx, 0.26, 0.14);
  }
  addCyl(THREE, gear, 0.095, 0.095, 0.44, 10, rollMat, 0, 0.52, -0.02, 0, 0, Math.PI / 2);
  gear.position.set(0.24, 0, -2.52);
  gear.rotation.y = -0.38;
  stageGroup.add(gear);

  // Campfire charred logs, glowing embers & rising sparks at (1.1, 0, -1.6)
  const charMat = stdMat(THREE, 0x292524, 0.95, 0);
  const emberMat = stdMat(THREE, 0xf97316, 0.3, 0, { emissive: 0xff3d00, emissiveIntensity: 1.85 });
  const sparkMat = stdMat(THREE, 0xfef08a, 0.2, 0, { emissive: 0xfde047, emissiveIntensity: 2.0 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    addCyl(THREE, stageGroup, 0.055, 0.06, 0.56, 7, charMat, 1.1, 0.11, -1.6, Math.PI / 2, a, 0.18);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = 0.12 + (i % 2) * 0.1;
    const ember = new THREE.Mesh(new THREE.DodecahedronGeometry(0.05, 0), emberMat);
    ember.position.set(1.1 + Math.cos(a) * r, 0.05, -1.6 + Math.sin(a) * r);
    stageGroup.add(ember);
  }
  for (let i = 0; i < 8; i++) {
    const a = i * 1.3;
    const r = 0.08 + (i % 3) * 0.07;
    const spark = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.032), sparkMat);
    spark.position.set(1.1 + Math.cos(a) * r, 0.62 + i * 0.11, -1.6 + Math.sin(a) * r);
    stageGroup.add(spark);
  }

  // 'CAMP SITE' wooden sign (CanvasTexture)
  const signPost = new THREE.Group();
  addCyl(THREE, signPost, 0.045, 0.055, 1.15, 8, woodMat, -0.34, 0.57, 0);
  addCyl(THREE, signPost, 0.045, 0.055, 1.15, 8, woodMat, 0.34, 0.57, 0);
  const board = addBox(THREE, signPost, 0.88, 0.38, 0.06, splitWood, 0, 0.96, 0.03);
  addSignPlane(
    THREE,
    board,
    makeSignTexture,
    "forest-camp-sign",
    512,
    192,
    (ctx, w, h) => {
      ctx.fillStyle = "#451a03";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = "#fef3c7";
      ctx.font = "bold 52px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CAMP SITE", w / 2, 92);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText("PINE GROVE • NO. 5", w / 2, 148);
    },
    0.8,
    0.32,
    0,
    0,
    0.036
  );
  signPost.position.set(1.48, 0, -3.72);
  signPost.rotation.y = -0.24;
  stageGroup.add(signPost);
}

function decoratePark(THREE, stageGroup, _helpers) {
  const paverMat = stdMat(THREE, 0xe2e8f0, 0.8, 0.04);
  const paverAlt = stdMat(THREE, 0x94a3b8, 0.82, 0.04);
  const cedarMat = stdMat(THREE, 0x92400e, 0.78, 0.04);
  const soilMat = stdMat(THREE, 0x3b2314, 0.92, 0);
  const pondMat = stdMat(THREE, 0x38bdf8, 0.16, 0.12, { emissive: 0x0284c7, emissiveIntensity: 0.2 });
  const pebbleMat = stdMat(THREE, 0x94a3b8, 0.85, 0.05);
  const reedMat = stdMat(THREE, 0x15803d, 0.78, 0.02);
  const cattailMat = stdMat(THREE, 0x451a03, 0.85, 0.02);

  // Paved stepping stones along walkway (flat 0.018m slabs, zero occlusion)
  for (let i = 0; i < 8; i++) {
    const z = 1.0 - i * 0.62;
    const x = (i % 2 === 0 ? -0.35 : 0.35);
    addBox(THREE, stageGroup, 0.62, 0.018, 0.38, i % 2 === 0 ? paverMat : paverAlt, x, 0.052, z, 0, (i % 3 - 1) * 0.08, 0);
  }

  // Wooden flowerbed border with colorful blooms (right edge outside walkway)
  const bed = new THREE.Group();
  addBox(THREE, bed, 0.42, 0.2, 2.05, cedarMat, 0, 0.1, 0);
  addBox(THREE, bed, 0.32, 0.06, 1.94, soilMat, 0, 0.18, 0);
  const bloomCols = [0xf43f5e, 0xfacc15, 0xc084fc, 0xf8fafc, 0xfb923c];
  for (let i = 0; i < 8; i++) {
    const bz = -0.82 + i * 0.23;
    addFlowerCluster(THREE, bed, (i % 2 === 0 ? -0.06 : 0.06), 0.19, bz, bloomCols[i % bloomCols.length], 0.92);
  }
  bed.position.set(1.58, 0, -2.08);
  stageGroup.add(bed);

  // Vintage lamp posts with warm globe, bench & park trash bin
  addVintageLampPost(THREE, stageGroup, -1.65, 0, -3.15, 2.55, true);
  addVintageLampPost(THREE, stageGroup, 1.62, 0, -3.35, 2.55, true);
  addParkBench(THREE, stageGroup, -1.72, 0, -1.98, 0.56);
  addTrashBin(THREE, stageGroup, -1.68, 0, -1.28, "park");

  // Small pond edge + cattails + stylized duck prop (right side beyond flowerbed)
  const pond = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.03, 24), pondMat);
  pond.scale.set(0.84, 1, 1.24);
  pond.position.set(2.26, 0.015, -2.35);
  stageGroup.add(pond);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const px = 2.26 + Math.cos(a) * 0.85;
    const pz = -2.35 + Math.sin(a) * 1.24;
    if (px < 1.38) continue;
    const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 + (i % 2) * 0.04, 0), pebbleMat);
    pebble.scale.set(1.2, 0.55, 1.0);
    pebble.position.set(px, 0.04, pz);
    stageGroup.add(pebble);
  }
  for (const [rx, rz] of [[1.92, -3.22], [2.04, -3.12]]) {
    addCyl(THREE, stageGroup, 0.015, 0.018, 0.56, 6, reedMat, rx, 0.28, rz);
    addCyl(THREE, stageGroup, 0.032, 0.032, 0.14, 8, cattailMat, rx, 0.48, rz);
  }

  // Stylized floating duck on pond
  const duck = new THREE.Group();
  const duckBody = stdMat(THREE, 0x78350f, 0.72, 0.04);
  const duckHead = stdMat(THREE, 0x15803d, 0.5, 0.1);
  const billMat = stdMat(THREE, 0xf59e0b, 0.55, 0.05);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), duckBody);
  body.scale.set(1.0, 0.75, 1.35);
  body.position.y = 0.08;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), duckHead);
  head.position.set(0, 0.2, 0.12);
  const bill = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 6), billMat);
  bill.rotation.x = Math.PI / 2;
  bill.position.set(0, 0.19, 0.22);
  duck.add(body, head, bill);
  duck.position.set(1.82, 0.02, -2.18);
  duck.rotation.y = -0.82;
  stageGroup.add(duck);
}

function addStarfish(THREE, parent, x, z, scale = 1, colorHex = 0xf97316) {
  const mat = stdMat(THREE, colorHex, 0.75, 0.02);
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.14, 5), mat);
    arm.rotation.x = Math.PI / 2;
    arm.rotation.z = -a;
    arm.position.set(Math.sin(a) * 0.055, 0.015, Math.cos(a) * 0.055);
    g.add(arm);
  }
  g.position.set(x, 0.01, z);
  g.scale.setScalar(scale);
  parent.add(g);
}

function addSeashell(THREE, parent, x, z, ry = 0, colorHex = 0xfecdd3) {
  const mat = stdMat(THREE, colorHex, 0.5, 0.05);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.025, 0.032, 7, 1, false, -0.7, 1.4), mat);
  shell.position.set(x, 0.02, z);
  shell.rotation.y = ry;
  parent.add(shell);
}

function decorateBeach(THREE, stageGroup, helpers) {
  const { makeSignTexture } = helpers;
  const woodMat = stdMat(THREE, 0x92400e, 0.78, 0.04);
  const driftWood = stdMat(THREE, 0xb45309, 0.85, 0.02);
  const redMat = stdMat(THREE, 0xef4444, 0.6, 0.04);
  const whiteMat = stdMat(THREE, 0xf8fafc, 0.65, 0.04);
  const cushionMat = stdMat(THREE, 0x38bdf8, 0.78, 0.02);
  const foamMat = stdMat(THREE, 0xf0fdfa, 0.65, 0.02);

  // Striped red/white beach umbrella (left side)
  const umb = new THREE.Group();
  addCyl(THREE, umb, 0.035, 0.04, 1.98, 8, driftWood, 0, 0.99, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const panel = new THREE.Mesh(
      new THREE.ConeGeometry(0.86, 0.36, 4, 1, false, a, Math.PI / 4),
      i % 2 === 0 ? redMat : whiteMat
    );
    panel.position.y = 1.84;
    umb.add(panel);
  }
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), whiteMat);
  finial.position.y = 2.04;
  umb.add(finial);
  umb.position.set(-1.7, 0, -2.2);
  umb.rotation.z = 0.1;
  stageGroup.add(umb);

  // Wooden slatted lounge chair under umbrella
  const chair = new THREE.Group();
  addBox(THREE, chair, 0.56, 0.06, 1.05, woodMat, 0, 0.22, 0);
  addBox(THREE, chair, 0.52, 0.06, 0.56, woodMat, 0, 0.38, -0.58, -0.58, 0, 0);
  for (const [lx, lz] of [[-0.22, 0.42], [0.22, 0.42], [-0.22, -0.4], [0.22, -0.4]]) {
    addBox(THREE, chair, 0.05, 0.2, 0.05, woodMat, lx, 0.1, lz);
  }
  addBox(THREE, chair, 0.48, 0.06, 0.96, cushionMat, 0, 0.27, 0);
  addBox(THREE, chair, 0.46, 0.06, 0.48, cushionMat, 0, 0.41, -0.55, -0.58, 0, 0);
  chair.position.set(-1.64, 0, -1.78);
  chair.rotation.y = 0.54;
  stageGroup.add(chair);

  // Surfboard stand + wooden 'SURF / BEACH' sign (CanvasTexture) on right side
  const stand = new THREE.Group();
  addCyl(THREE, stand, 0.045, 0.055, 1.82, 8, driftWood, -0.42, 0.91, 0);
  addCyl(THREE, stand, 0.045, 0.055, 1.82, 8, driftWood, 0.42, 0.91, 0);
  addBox(THREE, stand, 0.98, 0.06, 0.06, driftWood, 0, 0.72, 0);
  addBox(THREE, stand, 0.98, 0.06, 0.06, driftWood, 0, 0.18, 0);
  const signPlank = addBox(THREE, stand, 0.98, 0.42, 0.065, woodMat, 0, 1.56, 0.04);
  addSignPlane(
    THREE,
    signPlank,
    makeSignTexture,
    "beach-surf-sign",
    512,
    224,
    (ctx, w, h) => {
      ctx.fillStyle = "#0ea5e9";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(0, h - 42, w, 42);
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 56px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SURF / BEACH", w / 2, 106);
      ctx.fillStyle = "#78350f";
      ctx.font = "bold 24px sans-serif";
      ctx.fillText("RENTALS  •  SUNSET COVE", w / 2, 198);
    },
    0.9,
    0.36,
    0,
    0,
    0.04
  );
  // Two stylized surfboards leaning on the stand
  for (const [bx, col, stripeCol, rz] of [
    [-0.18, 0x22d3ee, 0xfef08a, 0.08],
    [0.18, 0xfb7185, 0xf8fafc, -0.06],
  ]) {
    const board = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), stdMat(THREE, col, 0.3, 0.1));
    board.scale.set(0.95, 3.6, 0.2);
    board.position.set(bx, 0.68, 0.12);
    board.rotation.set(-0.18, 0, rz);
    stand.add(board);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.12, 0.08), stdMat(THREE, stripeCol, 0.3, 0.05));
    stripe.position.set(bx, 0.68, 0.12);
    stripe.rotation.set(-0.18, 0, rz);
    stand.add(stripe);
  }
  // Red lifebuoy ring hung on side post
  const buoy = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 8, 16), redMat);
  buoy.position.set(-0.48, 1.12, 0.08);
  buoy.rotation.y = 0.2;
  stand.add(buoy);
  stand.position.set(1.64, 0, -2.28);
  stand.rotation.y = -0.28;
  stageGroup.add(stand);

  // Seashells, starfish & sand bucket on beach sand
  addStarfish(THREE, stageGroup, -1.42, 0.42, 1.1, 0xf97316);
  addStarfish(THREE, stageGroup, 1.44, -0.35, 1.0, 0xef4444);
  addStarfish(THREE, stageGroup, 0.85, -2.75, 0.9, 0xfb923c);
  addSeashell(THREE, stageGroup, -0.78, -2.58, 0.5, 0xfecdd3);
  addSeashell(THREE, stageGroup, 1.38, 0.62, -0.8, 0xfef3c7);
  addSeashell(THREE, stageGroup, -1.38, -0.25, 1.1, 0xfde68a);
  addCyl(THREE, stageGroup, 0.12, 0.09, 0.18, 10, redMat, -1.45, 0.09, -2.55);

  // Stylized white scalloped foam wave crests along shoreline (z ~ -3.35 & -4.25)
  for (let wx = -4.2; wx <= 4.2; wx += 0.65) {
    const wave1 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), foamMat);
    wave1.scale.set(1.25, 0.09, 0.65);
    wave1.position.set(wx, 0.022, -3.28 + Math.sin(wx * 1.4) * 0.14);
    const wave2 = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), foamMat);
    wave2.scale.set(1.3, 0.07, 0.5);
    wave2.position.set(wx + 0.3, 0.015, -4.18 + Math.cos(wx * 1.2) * 0.16);
    stageGroup.add(wave1, wave2);
  }
}

function decorateIsaanRoad(THREE, stageGroup) {
  const K = makeKit(THREE, 102);
  addKmStone(K, stageGroup, 2.68, -1.25, -0.2, { route: "2", place: "ขอนแก่น", km: "12" });
  addCurveWarningSign(K, stageGroup, -2.75, -4.1, 0.12, { dir: "right", label: "โค้งอันตราย" });
  addSingleArmLamp(K, stageGroup, -3.15, -1.8, 1, { height: 5.0, armLen: 1.4, light: true, coneRadius: 1.85 });
  addSingleArmLamp(K, stageGroup, 3.15, -8.5, -1, { height: 5.0, armLen: 1.4, light: true, coneRadius: 1.85 });
  addSingleArmLamp(K, stageGroup, -3.15, -15.5, 1, { height: 5.0, armLen: 1.4, broken: true });
  scatterGrass(K, stageGroup, -4.5, -2.6, -14, 1.5, 22, { h: 0.36, color: 0x4d7c0f });
  scatterGrass(K, stageGroup, 2.6, 4.5, -14, 1.5, 22, { h: 0.36, color: 0x4d7c0f });
}

function decorateIsaanRiceField(THREE, stageGroup) {
  const K = makeKit(THREE, 203);
  addMeanderBund(K, stageGroup, [[-4.8, -2.8], [-2.2, -3.1], [0.2, -2.9], [3.6, -3.2]], { width: 0.52, height: 0.18, grass: true });
  addRicePlot(K, stageGroup, -5.2, -1.4, -7.8, -3.4, { spacing: 0.55, height: 0.48, color: 0x65a30d });
  addRicePlot(K, stageGroup, 1.4, 5.2, -8.2, -5.4, { spacing: 0.58, height: 0.5, color: 0x84cc16 });
  addScarecrow(K, stageGroup, -1.95, -3.8, 0.25, 1.0);
  addFishTrap(K, stageGroup, -1.15, -1.65, 0.4);
  addFishingRods(K, stageGroup, 1.35, -1.55, 2, -1);
  scatterGrass(K, stageGroup, -5.2, 5.2, -3.2, -2.5, 18, { h: 0.32, color: 0x4d7c0f });
}

function decorateHauntedHouseIsaan(THREE, stageGroup) {
  const K = makeKit(THREE, 304);
  addBambooClump(K, stageGroup, -3.9, -4.4, { count: 10, height: 5.4, dark: true, spread: 0.55 });
  addBambooClump(K, stageGroup, 4.0, -4.8, { count: 10, height: 5.2, dark: true, spread: 0.55 });
  addGroundMist(K, stageGroup, 0, -2.2, 12, 9, { layers: 3, opacity: 0.28, y: 0.22, color: 0x94a3b8 });
  addMoon(K, stageGroup, -4.6, 7.6, -18, 1.35);
  addLightCone(K, stageGroup, 1.05, 1.45, -2.85, { radius: 1.15, color: 0xf59e0b, opacity: 0.12, light: false });
  scatterGrass(K, stageGroup, -4.8, -1.5, -3.2, 0.8, 16, { h: 0.4, color: 0x1b3320 });
  scatterGrass(K, stageGroup, 1.5, 4.8, -3.2, 0.8, 16, { h: 0.4, color: 0x1b3320 });
}

const OUTDOOR_DECORATORS = {
  alley: decorateAlley,
  rooftop: decorateRooftop,
  town_square: decorateTownSquare,
  forest: decorateForest,
  forest_camp: decorateForestCamp,
  park: decoratePark,
  beach: decorateBeach,
  isaan_road: decorateIsaanRoad,
  isaan_rice_field: decorateIsaanRiceField,
  haunted_house_isaan: decorateHauntedHouseIsaan,
};

/**
 * Decorate one of the 7 outdoor 3D stages with moodboard-aligned props and signage.
 * Reuses `helpers` from `stage-details.js` and safely degrades in headless Node.
 */
export function decorateOutdoorStages3D(THREE, stageGroup, name, helpers = {}) {
  const fn = OUTDOOR_DECORATORS[name];
  if (!fn) return false;
  fn(THREE, stageGroup, helpers || {});
  return true;
}
