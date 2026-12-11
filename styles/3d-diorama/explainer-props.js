/**
 * Procedural 3D Explainer Mechanism Library for `3d-diorama` & `2din3dland`.
 *
 * Exports pure deterministic evaluators (safe in Node unit tests) and Three.js
 * mechanism builders/updaters for 6 cel-friendly, HDR-bloom-ready mechanisms:
 *   - rotator
 *   - energy_wire
 *   - bulb
 *   - transformer_core
 *   - switch_cutaway
 *   - breaker_box
 *
 * Glow halos, orbs, filaments, and pulse beads are tagged with `NOINK_LAYER`
 * and `userData.noInk = true` so `InkPass` never draws black outlines on light halos,
 * while solid parts stay on Layer 0 for crisp NPR ink outlines + two-tone cel shading.
 */

import { NOINK_LAYER } from "./stages.js";
import { buildMicrowaveOven, buildCutPotato, updateFoodDemoMechanism } from "./food-demo-props.js";
import {
  STORY_MECHANISM_TYPES,
  evaluateCounterBoardState,
  evaluateBarCompareState,
  evaluateDebtStackState,
  getStoryMechanismFootprint,
  getStoryMechanismSockets,
  buildStoryMechanism,
  updateStoryMechanism,
} from "./story-mechanisms.js";
import {
  getCachedPropGlb,
  resolvePropGlbUrl,
  applyFourBeatMotion,
  updateGlbAnimation,
} from "../2din3dland/glbProps.js";

const STORY_MECHANISM_SET = new Set(STORY_MECHANISM_TYPES);

const MECHANISM_TYPES = new Set([
  "microwave_oven",
  "cut_potato",
  "glb_hero",
  "rotator",
  "energy_wire",
  "bulb",
  "transformer_core",
  "switch_cutaway",
  "breaker_box",
  "flow_conduit",
  "rotor_unit",
  "vessel_tank",
  "piston_pump",
  "process_box",
  "emitter_indicator",
  ...STORY_MECHANISM_TYPES,
]);

export {
  evaluateCounterBoardState,
  evaluateBarCompareState,
  evaluateDebtStackState,
};

export const VALID_MECHANISM_TYPES = Object.freeze([...MECHANISM_TYPES]);

const bulbGlowTexCache = new WeakMap();

/**
 * Create a soft radial-gradient Sprite (or graceful NOINK_LAYER fallback in minimal Node mocks).
 */
function createSoftGlowSprite(THREE, name, colorHex, opacity = 0.72, baseScale = 0.72) {
  const glowTex = getSoftBulbGlowTexture(THREE);
  const hasSprite = typeof THREE.Sprite === "function" && typeof THREE.SpriteMaterial === "function";
  const additiveBlend = THREE.AdditiveBlending ?? 2;

  const mat = hasSprite
    ? new THREE.SpriteMaterial({
        map: glowTex,
        color: colorHex,
        transparent: true,
        opacity,
        blending: additiveBlend,
        depthWrite: false,
        depthTest: true,
        fog: false,
      })
    : new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 2.1,
        transparent: true,
        opacity,
        blending: additiveBlend,
        depthWrite: false,
        roughness: 0.2,
        metalness: 0.0,
      });

  let node;
  if (hasSprite) {
    node = new THREE.Sprite(mat);
    node.name = name;
    node.isSprite = true;
    markNoInk(node);
    setNodeScale(node, baseScale, baseScale, 1);
  } else {
    node = new THREE.Group();
    node.name = name;
    node.isSprite = true;
    node.material = mat;
    markNoInk(node);
  }
  return { node, mat, hasSprite, baseScale };
}

function buildVesselTank(THREE, spec) {
  const root = new THREE.Group();
  const liquidColor = spec?.liquidColor ?? spec?.color ?? 0x38bdf8;
  const glowColor = spec?.glowColor ?? liquidColor;
  const isCutaway = spec?.cutaway !== false;

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.28, metalness: 0.78 });
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.1 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: isCutaway ? 0.3 : 0.46,
    depthWrite: true,
  });
  const liquidMat = new THREE.MeshStandardMaterial({
    color: liquidColor,
    emissive: glowColor,
    emissiveIntensity: 1.75,
    roughness: 0.22,
    metalness: 0.08,
    transparent: true,
    opacity: 0.88,
  });
  const meniscusMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: glowColor,
    emissiveIntensity: 2.25,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  // Plinth base & top cap
  const base = makeSolidMesh(THREE, new THREE.BoxGeometry(0.88, 0.09, 0.64), frameMat, { name: "tank-base" });
  base.position.set(0, 0.045, 0);
  root.add(base);

  const topCap = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.36, 0.38, 0.08, 16), frameMat, { name: "tank-top-cap" });
  topCap.position.set(0, 1.07, 0);
  root.add(topCap);

  // Side corner pillars & inlet/outlet brass ports
  for (const sx of [-0.36, 0.36]) {
    const strut = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.032, 0.032, 0.98, 10), frameMat);
    strut.position.set(sx, 0.56, 0.22);
    root.add(strut);

    const strutBack = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.032, 0.032, 0.98, 10), frameMat);
    strutBack.position.set(sx, 0.56, -0.22);
    root.add(strutBack);
  }

  const inPort = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.065, 0.065, 0.12, 12), brassMat, { name: "tank-port-in" });
  inPort.rotation.z = Math.PI / 2;
  inPort.position.set(-0.4, 0.48, 0);
  const outPort = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.065, 0.065, 0.12, 12), brassMat, { name: "tank-port-out" });
  outPort.rotation.z = Math.PI / 2;
  outPort.position.set(0.4, 0.48, 0);
  root.add(inPort, outPort);

  // Back cutaway shell (or full glass cylinder)
  if (isCutaway) {
    const backShell = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.34, 0.34, 0.92, 18, 1, false, Math.PI * 0.5, Math.PI), frameMat, {
      name: "tank-cutaway-back",
    });
    backShell.position.set(0, 0.56, 0);
    root.add(backShell);
  }
  const glassShell = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.33, 0.33, 0.92, 18), glassMat, { name: "tank-glass" });
  glassShell.position.set(0, 0.56, 0);
  root.add(glassShell);

  // Graduated tick marks on front gauge rail
  for (let i = 0; i < 5; i++) {
    const ty = 0.22 + i * 0.17;
    const tick = makeSolidMesh(THREE, new THREE.BoxGeometry(i % 2 === 0 ? 0.11 : 0.07, 0.018, 0.02), tickMat, {
      name: `tank-tick-${i}`,
    });
    tick.position.set(-0.22, ty, 0.32);
    root.add(tick);
  }

  // Animated liquid fill pivot (scales Y from bottom y = 0.10)
  const fillMaxH = 0.88;
  const liquidPivot = new THREE.Group();
  liquidPivot.name = "tank-liquid-pivot";
  liquidPivot.position.set(0, 0.1, 0);
  const liquidCol = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.285, 0.285, fillMaxH, 16), liquidMat, {
    name: "tank-liquid-column",
    castShadow: false,
  });
  liquidCol.position.set(0, fillMaxH * 0.5, 0);
  liquidPivot.add(liquidCol);
  root.add(liquidPivot);

  const meniscus = makeGlowMesh(THREE, new THREE.CylinderGeometry(0.29, 0.29, 0.028, 16), meniscusMat, "tank-liquid-meniscus");
  meniscus.position.set(0, 0.1 + fillMaxH * 0.5, 0);
  root.add(meniscus);

  root.userData.parts = {
    liquidPivot,
    liquidMat,
    meniscus,
    fillMaxH,
    baseY: 0.1,
  };
  return root;
}

function buildPistonPump(THREE, spec) {
  const root = new THREE.Group();
  const bodyColor = spec?.color ?? 0x0284c7;

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.62 });
  const housingMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.4, metalness: 0.35 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.26, metalness: 0.8 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.82 });
  const valveMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: spec?.glowColor ?? 0xfb923c,
    emissiveIntensity: 1.7,
    roughness: 0.32,
    metalness: 0.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.34,
    depthWrite: true,
  });
  const chamberGlowMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: spec?.glowColor ?? 0x38bdf8,
    emissiveIntensity: 1.9,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  // Base plinth & ports
  const base = makeSolidMesh(THREE, new THREE.BoxGeometry(0.84, 0.1, 0.58), baseMat, { name: "pump-base" });
  base.position.set(0, 0.05, 0);
  root.add(base);

  const inPort = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.065, 0.065, 0.14, 12), brassMat, { name: "pump-port-in" });
  inPort.rotation.z = Math.PI / 2;
  inPort.position.set(-0.36, 0.36, 0);
  const outPort = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.065, 0.065, 0.14, 12), brassMat, { name: "pump-port-out" });
  outPort.rotation.z = Math.PI / 2;
  outPort.position.set(0.36, 0.62, 0);
  root.add(inPort, outPort);

  // Cutaway cylinder back & glass front
  const backCasing = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.28, 0.28, 0.72, 16, 1, false, Math.PI * 0.5, Math.PI), housingMat, {
    name: "pump-cylinder-back",
  });
  backCasing.position.set(0, 0.5, 0);
  root.add(backCasing);

  const glassWall = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.27, 0.27, 0.72, 16), glassMat, { name: "pump-cylinder-glass" });
  glassWall.position.set(0, 0.5, 0);
  root.add(glassWall);

  const topFlange = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.32, 0.32, 0.07, 16), baseMat, { name: "pump-top-flange" });
  topFlange.position.set(0, 0.88, 0);
  root.add(topFlange);

  // Reciprocating Piston Head + Vertical Rod + Top Crosshead
  const pistonGroup = new THREE.Group();
  pistonGroup.name = "pump-piston-group";
  pistonGroup.position.set(0, 0.48, 0);

  const pistonHead = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.23, 0.23, 0.11, 16), brassMat, { name: "pump-piston-head" });
  pistonGroup.add(pistonHead);
  const pistonRing = makeSolidMesh(THREE, new THREE.TorusGeometry(0.235, 0.015, 8, 18), baseMat);
  pistonRing.rotation.x = Math.PI / 2;
  pistonGroup.add(pistonRing);
  const rod = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.036, 0.036, 0.64, 10), steelMat, { name: "pump-piston-rod" });
  rod.position.set(0, 0.36, 0);
  pistonGroup.add(rod);
  const crosshead = makeSolidMesh(THREE, new THREE.BoxGeometry(0.18, 0.08, 0.12), housingMat, { name: "pump-crosshead" });
  crosshead.position.set(0, 0.68, 0);
  pistonGroup.add(crosshead);
  root.add(pistonGroup);

  // Moving Valve Plate on outlet channel
  const valvePivot = new THREE.Group();
  valvePivot.name = "pump-valve-pivot";
  valvePivot.position.set(0.24, 0.62, 0);
  const valvePlate = makeSolidMesh(THREE, new THREE.BoxGeometry(0.035, 0.14, 0.14), valveMat, { name: "pump-valve-plate" });
  valvePlate.position.set(0, -0.05, 0);
  valvePivot.add(valvePlate);
  root.add(valvePivot);

  const chamberGlow = makeGlowMesh(THREE, new THREE.CylinderGeometry(0.21, 0.21, 0.25, 12), chamberGlowMat, "pump-pressure-glow");
  chamberGlow.position.set(0, 0.32, 0);
  root.add(chamberGlow);

  root.userData.parts = {
    pistonGroup,
    valvePivot,
    chamberGlow,
    chamberGlowMat,
  };
  return root;
}

function buildProcessBox(THREE, spec) {
  const root = new THREE.Group();
  const bodyColor = spec?.color ?? 0x334155;
  const chassisMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.46, metalness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.4 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.28, metalness: 0.78 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: spec?.glowColor ?? 0x0ea5e9,
    emissiveIntensity: 1.9,
    roughness: 0.24,
    metalness: 0.6,
  });
  const statusMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 2.1,
    roughness: 0.22,
    metalness: 0.1,
  });
  const statusHaloMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.3,
    depthWrite: true,
  });

  // Cutaway machine enclosure
  const base = makeSolidMesh(THREE, new THREE.BoxGeometry(0.94, 0.09, 0.62), trimMat, { name: "process-base" });
  base.position.set(0, 0.045, 0);
  const backPlate = makeSolidMesh(THREE, new THREE.BoxGeometry(0.88, 0.88, 0.08), chassisMat, { name: "process-back" });
  backPlate.position.set(0, 0.52, -0.22);
  const leftWall = makeSolidMesh(THREE, new THREE.BoxGeometry(0.08, 0.88, 0.52), chassisMat);
  leftWall.position.set(-0.4, 0.52, 0);
  const rightWall = makeSolidMesh(THREE, new THREE.BoxGeometry(0.08, 0.88, 0.52), chassisMat);
  rightWall.position.set(0.4, 0.52, 0);
  const topRoof = makeSolidMesh(THREE, new THREE.BoxGeometry(0.92, 0.1, 0.56), chassisMat, { name: "process-top" });
  topRoof.position.set(0, 0.98, 0);
  root.add(base, backPlate, leftWall, rightWall, topRoof);

  // Cooling vent fins on roof
  for (let i = -2; i <= 2; i++) {
    const fin = makeSolidMesh(THREE, new THREE.BoxGeometry(0.06, 0.06, 0.42), trimMat);
    fin.position.set(i * 0.14, 1.05, 0);
    root.add(fin);
  }

  // Input / Output flange ports
  const inPort = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.075, 0.075, 0.12, 12), brassMat, { name: "process-port-in" });
  inPort.rotation.z = Math.PI / 2;
  inPort.position.set(-0.46, 0.5, 0);
  const outPort = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.075, 0.075, 0.12, 12), brassMat, { name: "process-port-out" });
  outPort.rotation.z = Math.PI / 2;
  outPort.position.set(0.46, 0.5, 0);
  root.add(inPort, outPort);

  // Inspection glass window
  const windowGlass = makeSolidMesh(THREE, new THREE.BoxGeometry(0.7, 0.72, 0.025), glassMat, { name: "process-window" });
  windowGlass.position.set(0, 0.5, 0.24);
  root.add(windowGlass);

  // Animated inner rotor / CPU core
  const innerCore = new THREE.Group();
  innerCore.name = "process-inner-core";
  innerCore.position.set(0, 0.5, 0);
  const coreHub = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.16, 0.16, 0.14, 8), coreMat, { name: "process-core-hub" });
  coreHub.rotation.x = Math.PI / 2;
  innerCore.add(coreHub);
  for (let i = 0; i < 4; i++) {
    const vane = makeSolidMesh(THREE, new THREE.BoxGeometry(0.42, 0.06, 0.08), brassMat);
    vane.rotation.z = (i * Math.PI) / 4;
    innerCore.add(vane);
  }
  root.add(innerCore);

  // Glowing status strip + NOINK_LAYER halo
  const statusStrip = makeSolidMesh(THREE, new THREE.BoxGeometry(0.62, 0.055, 0.04), statusMat, { name: "process-status-strip" });
  statusStrip.position.set(0, 0.88, 0.26);
  root.add(statusStrip);

  const statusHalo = makeGlowMesh(THREE, new THREE.BoxGeometry(0.68, 0.11, 0.07), statusHaloMat, "process-status-halo");
  statusHalo.position.set(0, 0.88, 0.27);
  root.add(statusHalo);

  root.userData.label = spec?.label || "";
  root.userData.parts = {
    innerCore,
    coreMat,
    statusMat,
    statusHaloMat,
    statusHalo,
  };
  return root;
}

function buildEmitterIndicator(THREE, spec) {
  const kind = String(spec?.kind || "bulb").toLowerCase();
  if (kind === "bulb") {
    return buildBulb(THREE, spec);
  }

  const root = new THREE.Group();
  const posY = Array.isArray(spec?.pos) && Number.isFinite(Number(spec.pos[1])) ? Number(spec.pos[1]) : 0;
  const isHanging = posY >= 1.8;
  const cordLength = Math.max(0.05, Number.isFinite(Number(spec?.cordLength)) ? Number(spec.cordLength) : 0.55);

  const defaultGlow = kind === "flame" ? 0xff6b1a : kind === "sound" ? 0xa855f7 : 0x38bdf8;
  const glowHex = spec?.glowColor ?? defaultGlow;
  const bodyMat = new THREE.MeshStandardMaterial({ color: spec?.color ?? 0x475569, roughness: 0.42, metalness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.26, metalness: 0.8 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: glowHex,
    emissiveIntensity: 2.5,
    roughness: 0.18,
    metalness: 0.0,
  });

  // Anchor/base (hang downward if placed overhead like y=2.75, else stand upward from y=0)
  let emitterY = 0.56;
  if (isHanging) {
    const canopy = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.07, 0.09, 0.04, 12), bodyMat, { name: "emitter-canopy" });
    canopy.position.set(0, -0.02, 0);
    const cord = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.018, 0.018, cordLength, 8), bodyMat, { name: "emitter-cord" });
    cord.position.set(0, -cordLength * 0.5, 0);
    root.add(canopy, cord);
    emitterY = -cordLength - 0.16;
  } else {
    const pedestal = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.18, 0.24, 0.12, 14), bodyMat, { name: "emitter-base" });
    pedestal.position.set(0, 0.06, 0);
    const mast = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.045, 0.06, 0.42, 12), brassMat, { name: "emitter-mast" });
    mast.position.set(0, 0.33, 0);
    root.add(pedestal, mast);
    emitterY = 0.6;
  }

  const housing = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.09, 0.11, 0.12, 14), brassMat, { name: "emitter-housing" });
  housing.position.set(0, emitterY - 0.08, 0);
  root.add(housing);

  // Soft Radial Glow Sprite on NOINK_LAYER (NEVER hard-edged spheres!)
  const haloSprite = createSoftGlowSprite(THREE, "emitter-glow-sprite", glowHex, 0.78, 0.95);
  haloSprite.node.position.set(0, emitterY, 0);
  root.add(haloSprite.node);

  const waveNodes = [];
  const waveMats = [];

  if (kind === "flame") {
    const outerFlameMat = new THREE.MeshStandardMaterial({
      color: 0xff9f1c,
      emissive: glowHex,
      emissiveIntensity: 2.3,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const innerFlameMat = new THREE.MeshStandardMaterial({
      color: 0xfff3b0,
      emissive: 0xffe066,
      emissiveIntensity: 2.9,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const flameOuter = makeGlowMesh(THREE, new THREE.CylinderGeometry(0.02, 0.12, 0.34, 12), outerFlameMat, "emitter-flame-outer");
    flameOuter.position.set(0, emitterY + 0.08, 0);
    const flameInner = makeGlowMesh(THREE, new THREE.CylinderGeometry(0.015, 0.07, 0.22, 10), innerFlameMat, "emitter-flame-inner");
    flameInner.position.set(0, emitterY + 0.04, 0);
    root.add(flameOuter, flameInner);
    waveNodes.push(flameOuter, flameInner);
  } else {
    // Beacon core tip + 3 expanding wave rings/arcs on NOINK_LAYER
    const tip = makeGlowMesh(THREE, new THREE.CylinderGeometry(0.055, 0.065, 0.1, 12), coreMat, "emitter-core-tip");
    tip.position.set(0, emitterY, 0);
    root.add(tip);

    const arc = kind === "sound" ? Math.PI * 0.75 : Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const wMat = new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: glowHex,
        emissiveIntensity: 2.2,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const ring = makeGlowMesh(THREE, new THREE.TorusGeometry(0.16, 0.016, 8, 22, arc), wMat, `emitter-wave-${i}`);
      ring.position.set(0, emitterY, 0);
      if (kind === "sound") {
        ring.rotation.z = -arc * 0.5;
      }
      root.add(ring);
      waveNodes.push(ring);
      waveMats.push(wMat);
    }
  }

  let pointLight = null;
  if (typeof THREE.PointLight === "function") {
    pointLight = new THREE.PointLight(glowHex, 1.8, 4.5, 1.8);
    pointLight.position.set(0, emitterY, 0);
    pointLight.name = "emitter-point-light";
    root.add(pointLight);
  }

  root.userData.parts = {
    kind,
    haloSprite,
    coreMat,
    waveNodes,
    waveMats,
    pointLight,
    baseGlowHex: glowHex,
  };
  return root;
}

/**
 * Create a cached 128x128 soft Gaussian radial-gradient CanvasTexture for bulb glow sprites.
 * Returns null gracefully in headless Node environments where `document` is absent.
 */
function getSoftBulbGlowTexture(THREE) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  if (bulbGlowTexCache.has(THREE)) return bulbGlowTexCache.get(THREE);

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  const stops = [0, 0.08, 0.16, 0.25, 0.36, 0.48, 0.62, 0.76, 0.88, 1.0];
  for (const r of stops) {
    const alpha = r >= 1 ? 0 : +Math.exp(-5.2 * r * r).toFixed(4);
    grad.addColorStop(r, `rgba(255, 255, 255, ${alpha})`);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  bulbGlowTexCache.set(THREE, tex);
  return tex;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, 0, 1) : 0;
}

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function wrap01(v) {
  const r = v % 1;
  return r < 0 ? r + 1 : r;
}

function smoothstep01(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function setColorValue(targetColor, value) {
  if (!targetColor || value === undefined || value === null) return;
  if (typeof targetColor.set === "function") {
    targetColor.set(value);
  } else if (typeof targetColor.setHex === "function" && typeof value === "number") {
    targetColor.setHex(value);
  }
}

function setNodeScale(node, sx, sy = sx, sz = sx) {
  if (!node?.scale) return;
  if (typeof node.scale.set === "function") {
    node.scale.set(sx, sy, sz);
  } else {
    node.scale.x = sx;
    node.scale.y = sy;
    node.scale.z = sz;
  }
}

function markNoInk(node) {
  if (!node) return node;
  node.userData = node.userData || {};
  node.userData.noInk = true;
  if (!node.isLight) {
    node.layers?.set?.(NOINK_LAYER);
  }
  node.castShadow = false;
  node.receiveShadow = false;
  return node;
}

function makeSolidMesh(THREE, geometry, material, { castShadow = true, receiveShadow = true, name = "" } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function makeGlowMesh(THREE, geometry, material, name = "") {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  markNoInk(mesh);
  return mesh;
}

function resolveBaseScale(scaleSpec) {
  if (Array.isArray(scaleSpec) && scaleSpec.length >= 3) {
    return [
      Number.isFinite(Number(scaleSpec[0])) ? Number(scaleSpec[0]) : 1,
      Number.isFinite(Number(scaleSpec[1])) ? Number(scaleSpec[1]) : 1,
      Number.isFinite(Number(scaleSpec[2])) ? Number(scaleSpec[2]) : 1,
    ];
  }
  const s = Number.isFinite(Number(scaleSpec)) ? Number(scaleSpec) : 1;
  return [s, s, s];
}

function resolvePopInRange(spec, defaultRange = null) {
  const raw = spec?.popInRange !== undefined ? spec.popInRange : spec?.popIn;
  if (raw === undefined || raw === null || raw === false) return defaultRange;
  if (raw === true) return [0, 0.25];
  if (Array.isArray(raw) && raw.length >= 2) {
    const s = clamp01(raw[0]);
    const e = clamp(Number(raw[1]), s, 1);
    return [s, e];
  }
  if (typeof raw === "object") {
    const s = clamp01(raw.start ?? 0);
    const e = clamp(Number(raw.end ?? Math.min(1, s + 0.25)), s, 1);
    return [s, e];
  }
  if (Number.isFinite(Number(raw))) {
    const s = clamp01(raw);
    return [s, Math.min(1, s + 0.22)];
  }
  return defaultRange;
}

/* ============================================================================
 *  PURE DETERMINISTIC MATH HELPERS (Node-testable, zero THREE dependency)
 * ============================================================================ */

/**
 * Spring overshoot pop-in scale in [0 .. ~1.15 .. 1].
 * Returns 0 before `start`, overshoots > 1.0 mid-window, settles cleanly to 1 at `end`.
 */
export function evaluatePopInScale(progress, start = 0, end = 0.25) {
  const p = clamp01(progress);
  const s = Number.isFinite(Number(start)) ? Number(start) : 0;
  const e = Number.isFinite(Number(end)) ? Number(end) : s;

  if (e <= s) {
    return p >= s ? 1 : 0;
  }
  if (p < s) return 0;
  if (p >= e) return 1;

  const u = (p - s) / (e - s);
  const c1 = 2.2;
  const c3 = c1 + 1;
  const t = u - 1;
  const eased = 1 + c3 * t * t * t + c1 * t * t;
  return +Math.max(0, eased).toFixed(6);
}

/**
 * Exact integrated rotation angle (radians) for a linear RPM ramp from `rpm` to `rpmTo`
 * over `durationSec` seconds evaluated at normalized `progress` in [0, 1].
 */
export function evaluateRotatorAngle(progress, rpm = 0, rpmTo = rpm, durationSec = 3) {
  const p = clamp01(progress);
  const dur = Number.isFinite(Number(durationSec)) ? Math.max(0, Number(durationSec)) : 3;
  if (dur <= 0 || p <= 0) return 0;

  const r0 = Number.isFinite(Number(rpm)) ? Number(rpm) : 0;
  const r1 = rpmTo !== undefined && rpmTo !== null && Number.isFinite(Number(rpmTo)) ? Number(rpmTo) : r0;
  const radPerSecPerRpm = (2 * Math.PI) / 60;
  const integralRpmProgress = r0 * p + 0.5 * (r1 - r0) * p * p;
  return +(dur * radPerSecPerRpm * integralRpmProgress).toFixed(6);
}

/**
 * Deterministic light intensity for bulb states: "off" | "blink" | "steady" | "blow".
 * - "off": 0
 * - "steady": 1
 * - "blink": cosine pulse in [0, 1] at `blinkHz` (t=0 is peak 1, half-period is 0)
 * - "blow": ramps & flickers up to an overload flash (> 1.5), then drops to 0 burned out
 */
export function evaluateBulbIntensity(state = "steady", progress = 0, t = 0, blinkHz = 2) {
  const mode = String(state || "steady").toLowerCase();
  if (mode === "off") return 0;
  if (mode === "steady") return 1;

  if (mode === "blink") {
    const hz = Math.max(0.1, Number.isFinite(Number(blinkHz)) ? Number(blinkHz) : 2);
    const time = Number.isFinite(Number(t)) ? Number(t) : 0;
    const raw = 0.5 + 0.5 * Math.cos(time * hz * Math.PI * 2);
    return +clamp01(raw).toFixed(6);
  }

  if (mode === "blow") {
    const p = clamp01(progress);
    const time = Number.isFinite(Number(t)) ? Number(t) : 0;
    if (p < 0.45) {
      const ramp = p / 0.45;
      const flicker = 0.12 * Math.sin(time * 38);
      return +Math.max(0.2, 0.85 + 0.75 * ramp + flicker).toFixed(6);
    }
    if (p < 0.58) {
      // Overload flash peak
      const flashU = (p - 0.45) / 0.13;
      return +(1.7 + 0.5 * Math.sin(flashU * Math.PI)).toFixed(6);
    }
    if (p < 0.72) {
      const cool = 1 - (p - 0.58) / 0.14;
      return +Math.max(0, 1.7 * cool * cool).toFixed(6);
    }
    return 0;
  }

  return 1;
}

/**
 * Pure helper for knife-switch closed factor in [0, 1] (0 = open, 1 = closed).
 */
export function evaluateSwitchClosedFactor(progress, closedAt, openAt) {
  const p = clamp01(progress);
  const hasClose = closedAt !== undefined && closedAt !== null && Number.isFinite(Number(closedAt));
  const hasOpen = openAt !== undefined && openAt !== null && Number.isFinite(Number(openAt));
  if (!hasClose && !hasOpen) return 1;

  const cAt = hasClose ? clamp01(closedAt) : null;
  const oAt = hasOpen ? clamp01(openAt) : null;
  const win = 0.06;

  if (hasClose && !hasOpen) {
    return +smoothstep01((p - (cAt - win * 0.5)) / win).toFixed(6);
  }
  if (!hasClose && hasOpen) {
    return +(1 - smoothstep01((p - (oAt - win * 0.5)) / win)).toFixed(6);
  }

  // Both closedAt and openAt provided
  if (cAt <= oAt) {
    const closeIn = smoothstep01((p - (cAt - win * 0.5)) / win);
    const openOut = 1 - smoothstep01((p - (oAt - win * 0.5)) / win);
    return +Math.min(closeIn, openOut).toFixed(6);
  }
  // Starts closed, opens at openAt, re-closes at closedAt
  const openOut = 1 - smoothstep01((p - (oAt - win * 0.5)) / win);
  const recloseIn = smoothstep01((p - (cAt - win * 0.5)) / win);
  return +(Math.max(openOut, recloseIn)).toFixed(6);
}

/**
 * Pure bounding footprint helper for spatial QA clearances across all 6 mechanism types.
 * Returns `{ x, y, z, halfW, halfD, minY, maxY, isFloorStanding }`.
 */
export function getMechanismFootprint(spec = {}) {
  const type = String(spec?.type || "rotator").toLowerCase();
  const pos = Array.isArray(spec?.pos) ? spec.pos : [0, 0, 0];
  const px = Number.isFinite(Number(pos[0])) ? Number(pos[0]) : 0;
  const py = Number.isFinite(Number(pos[1])) ? Number(pos[1]) : 0;
  const pz = Number.isFinite(Number(pos[2])) ? Number(pos[2]) : 0;
  const [rawSx, rawSy, rawSz] = resolveBaseScale(spec?.scale);
  const sx = Math.abs(rawSx);
  const sy = Math.abs(rawSy);
  const sz = Math.abs(rawSz);
  const r4 = (v) => +Number(v).toFixed(4);

  if (type === "microwave_oven" || type === "cut_potato") {
    const oven = type === "microwave_oven";
    return { x: r4(px), y: r4(py), z: r4(pz), halfW: r4((oven ? 0.82 : 1.2) * sx),
      halfD: r4((oven ? 0.45 : 0.5) * sz), minY: r4(py), maxY: r4(py + (oven ? 1.05 : 0.9) * sy), isFloorStanding: false };
  }

  if (type === "glb_hero") {
    const targetH = Number.isFinite(Number(spec?.targetHeight)) && Number(spec.targetHeight) > 0
      ? Number(spec.targetHeight)
      : 1.0;
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.45 * sx),
      halfD: r4(0.45 * sz),
      minY: r4(py),
      maxY: r4(py + targetH * sy),
      isFloorStanding: true,
    };
  }

  if (type === "rotator" || type === "rotor_unit") {
    const hasStand = spec?.stand !== false;
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.62 * sx),
      halfD: r4(0.35 * sz),
      minY: r4(py + (hasStand ? 0 : -0.62 * sy)),
      maxY: r4(py + (hasStand ? 1.38 : 0.62) * sy),
      isFloorStanding: hasStand,
    };
  }

  if (type === "transformer_core") {
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.58 * sx),
      halfD: r4(0.32 * sz),
      minY: r4(py),
      maxY: r4(py + 1.02 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "bulb") {
    const cordLength = Math.max(0.05, Number.isFinite(Number(spec?.cordLength)) ? Number(spec.cordLength) : 0.65);
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.16 * sx),
      halfD: r4(0.16 * sz),
      minY: r4(py - (cordLength + 0.34) * sy),
      maxY: r4(py),
      isFloorStanding: false,
    };
  }

  if (type === "emitter_indicator") {
    const kind = String(spec?.kind || "bulb").toLowerCase();
    const isHanging = py >= 1.8 || kind === "bulb";
    if (isHanging) {
      const cordLength = Math.max(0.05, Number.isFinite(Number(spec?.cordLength)) ? Number(spec.cordLength) : 0.55);
      return {
        x: r4(px),
        y: r4(py),
        z: r4(pz),
        halfW: r4(0.2 * sx),
        halfD: r4(0.2 * sz),
        minY: r4(py - (cordLength + 0.34) * sy),
        maxY: r4(py),
        isFloorStanding: false,
      };
    }
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.32 * sx),
      halfD: r4(0.32 * sz),
      minY: r4(py),
      maxY: r4(py + 1.02 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "switch_cutaway") {
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.43 * sx),
      halfD: r4(0.22 * sz),
      minY: r4(py),
      maxY: r4(py + 1.04 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "breaker_box") {
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.42 * sx),
      halfD: r4(0.22 * sz),
      minY: r4(py),
      maxY: r4(py + 1.27 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "vessel_tank") {
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.44 * sx),
      halfD: r4(0.32 * sz),
      minY: r4(py),
      maxY: r4(py + 1.15 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "piston_pump") {
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.42 * sx),
      halfD: r4(0.3 * sz),
      minY: r4(py),
      maxY: r4(py + 1.22 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "process_box") {
    return {
      x: r4(px),
      y: r4(py),
      z: r4(pz),
      halfW: r4(0.48 * sx),
      halfD: r4(0.32 * sz),
      minY: r4(py),
      maxY: r4(py + 1.08 * sy),
      isFloorStanding: true,
    };
  }

  if (type === "energy_wire" || type === "flow_conduit") {
    const rawPts = Array.isArray(spec?.points) && spec.points.length >= 2
      ? spec.points
      : [[-1.1, 0.35, 0], [-0.35, 0.65, 0.12], [0.35, 0.25, -0.1], [1.1, 0.45, 0]];
    const rad = Math.max(0.01, Number.isFinite(Number(spec?.radius)) ? Number(spec.radius) : 0.032);
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (const pt of rawPts) {
      const wx = px + (Number(pt?.[0] ?? 0)) * sx;
      const wy = py + (Number(pt?.[1] ?? 0)) * sy;
      const wz = pz + (Number(pt?.[2] ?? 0)) * sz;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;
    }
    return {
      x: r4((minX + maxX) * 0.5),
      y: r4((minY + maxY) * 0.5),
      z: r4((minZ + maxZ) * 0.5),
      halfW: r4((maxX - minX) * 0.5 + rad * sx),
      halfD: r4((maxZ - minZ) * 0.5 + rad * sz),
      minY: r4(minY - rad * sy),
      maxY: r4(maxY + rad * sy),
      isFloorStanding: false,
    };
  }

  if (STORY_MECHANISM_SET.has(type)) {
    return getStoryMechanismFootprint(spec);
  }

  throw new Error(`Unsupported mechanism type: "${spec?.type}"`);
}

/**
 * Pure world-space socket coordinates for any of the 12 mechanism types.
 * Returns `{ in: [x,y,z], out: [x,y,z], top: [x,y,z], center: [x,y,z] }`.
 */
export function getMechanismSockets(spec = {}) {
  const type = String(spec?.type || "rotator").toLowerCase();
  if (!MECHANISM_TYPES.has(type)) {
    if (STORY_MECHANISM_SET.has(type)) {
    return getStoryMechanismFootprint(spec);
  }

  throw new Error(`Unsupported mechanism type: "${spec?.type}"`);
  }

  const pos = Array.isArray(spec?.pos) ? spec.pos : [0, 0, 0];
  const px = Number.isFinite(Number(pos[0])) ? Number(pos[0]) : 0;
  const py = Number.isFinite(Number(pos[1])) ? Number(pos[1]) : 0;
  const pz = Number.isFinite(Number(pos[2])) ? Number(pos[2]) : 0;
  const rotY = Array.isArray(spec?.rot) && Number.isFinite(Number(spec.rot[1])) ? Number(spec.rot[1]) : 0;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const [sx, sy, sz] = resolveBaseScale(spec?.scale);
  const r4 = (v) => +Number(v).toFixed(4);

  const toWorld = (lx, ly, lz) => {
    const sxL = lx * sx;
    const syL = ly * sy;
    const szL = lz * sz;
    const rx = sxL * cosY + szL * sinY;
    const rz = -sxL * sinY + szL * cosY;
    return [r4(px + rx), r4(py + syL), r4(pz + rz)];
  };

  if (type === "microwave_oven" || type === "cut_potato") {
    return { in: toWorld(-0.5, 0.5, 0), out: toWorld(0.5, 0.5, 0), top: toWorld(0, 1, 0), center: toWorld(0, 0.5, 0) };
  }

  if (type === "glb_hero") {
    const targetH = Number.isFinite(Number(spec?.targetHeight)) && Number(spec.targetHeight) > 0
      ? Number(spec.targetHeight)
      : 1.0;
    return {
      in: toWorld(-0.45, targetH * 0.5, 0),
      out: toWorld(0.45, targetH * 0.5, 0),
      top: toWorld(0, targetH, 0),
      center: toWorld(0, targetH * 0.5, 0),
    };
  }

  if (type === "rotator" || type === "rotor_unit") {
    const hubY = spec?.stand !== false ? 0.78 : 0;
    return {
      in: toWorld(-0.48, hubY, 0),
      out: toWorld(0.48, hubY, 0),
      top: toWorld(0, hubY + 0.56, 0),
      center: toWorld(0, hubY, 0),
    };
  }

  if (type === "transformer_core") {
    return {
      in: toWorld(-0.5, 0.56, 0),
      out: toWorld(0.5, 0.56, 0),
      top: toWorld(0, 0.98, 0),
      center: toWorld(0, 0.56, 0),
    };
  }

  if (type === "bulb") {
    const cordLength = Math.max(0.05, Number.isFinite(Number(spec?.cordLength)) ? Number(spec.cordLength) : 0.65);
    const bulbCenterY = -(cordLength + 0.2);
    return {
      in: toWorld(0, -0.02, 0),
      out: toWorld(0, bulbCenterY - 0.14, 0),
      top: toWorld(0, 0, 0),
      center: toWorld(0, bulbCenterY, 0),
    };
  }

  if (type === "emitter_indicator") {
    const kind = String(spec?.kind || "bulb").toLowerCase();
    const isHanging = py >= 1.8 || kind === "bulb";
    if (isHanging) {
      const cordLength = Math.max(0.05, Number.isFinite(Number(spec?.cordLength)) ? Number(spec.cordLength) : 0.55);
      const centerY = -(cordLength + 0.2);
      return {
        in: toWorld(0, -0.02, 0),
        out: toWorld(0, centerY - 0.14, 0),
        top: toWorld(0, 0, 0),
        center: toWorld(0, centerY, 0),
      };
    }
    return {
      in: toWorld(-0.24, 0.36, 0),
      out: toWorld(0.24, 0.36, 0),
      top: toWorld(0, 0.96, 0),
      center: toWorld(0, 0.45, 0),
    };
  }

  if (type === "switch_cutaway") {
    return {
      in: toWorld(-0.43, 0.51, 0),
      out: toWorld(0.43, 0.51, 0),
      top: toWorld(0, 1.04, 0),
      center: toWorld(0, 0.51, 0),
    };
  }

  if (type === "breaker_box") {
    return {
      in: toWorld(-0.42, 0.53, 0),
      out: toWorld(0.42, 0.53, 0),
      top: toWorld(0, 1.27, 0),
      center: toWorld(0, 0.53, 0),
    };
  }

  if (type === "vessel_tank") {
    return {
      in: toWorld(-0.44, 0.48, 0),
      out: toWorld(0.44, 0.48, 0),
      top: toWorld(0, 1.12, 0),
      center: toWorld(0, 0.55, 0),
    };
  }

  if (type === "piston_pump") {
    return {
      in: toWorld(-0.4, 0.36, 0),
      out: toWorld(0.4, 0.62, 0),
      top: toWorld(0, 1.18, 0),
      center: toWorld(0, 0.52, 0),
    };
  }

  if (type === "process_box") {
    return {
      in: toWorld(-0.48, 0.5, 0),
      out: toWorld(0.48, 0.5, 0),
      top: toWorld(0, 1.06, 0),
      center: toWorld(0, 0.5, 0),
    };
  }

  if (STORY_MECHANISM_SET.has(type)) {
    return getStoryMechanismSockets(spec);
  }

  // energy_wire / flow_conduit
  const rawPts = Array.isArray(spec?.points) && spec.points.length >= 2
    ? spec.points
    : [[-1.1, 0.35, 0], [1.1, 0.45, 0]];
  const pStart = rawPts[0];
  const pEnd = rawPts[rawPts.length - 1];
  const fp = getMechanismFootprint(spec);
  return {
    in: toWorld(Number(pStart?.[0] ?? 0), Number(pStart?.[1] ?? 0), Number(pStart?.[2] ?? 0)),
    out: toWorld(Number(pEnd?.[0] ?? 0), Number(pEnd?.[1] ?? 0), Number(pEnd?.[2] ?? 0)),
    top: [fp.x, fp.maxY, fp.z],
    center: [fp.x, fp.y, fp.z],
  };
}

function parseSocketRef(ref, defaultSocket) {
  if (typeof ref !== "string" || !ref.trim()) return null;
  const trimmed = ref.trim();
  const dot = trimmed.indexOf(".");
  if (dot > 0) {
    return { id: trimmed.slice(0, dot), socket: trimmed.slice(dot + 1) || defaultSocket };
  }
  return { id: trimmed, socket: defaultSocket };
}

/**
 * Pure resolver converting `from` / `to` mechanism IDs on `flow_conduit` / `energy_wire`
 * into smooth curved 3D `points[]` between real mechanism sockets.
 * Returns a new cloned array without mutating the input array.
 */
export function resolveShotMechanisms(mechanisms = []) {
  if (!Array.isArray(mechanisms)) return [];
  const socketMap = new Map();
  for (const m of mechanisms) {
    if (!m || typeof m !== "object" || !m.id) continue;
    if (MECHANISM_TYPES.has(String(m.type || "").toLowerCase())) {
      socketMap.set(m.id, getMechanismSockets(m));
    }
  }

  const r4 = (v) => +Number(v).toFixed(4);
  return mechanisms.map((m) => {
    if (!m || typeof m !== "object") return m;
    const copy = { ...m };
    const type = String(copy.type || "").toLowerCase();
    if (type !== "flow_conduit" && type !== "energy_wire") return copy;
    if (Array.isArray(copy.points) && copy.points.length >= 2) return copy;

    const fromRef = parseSocketRef(copy.from, "out");
    const toRef = parseSocketRef(copy.to, "in");
    const fromSockets = fromRef ? socketMap.get(fromRef.id) : null;
    const toSockets = toRef ? socketMap.get(toRef.id) : null;

    if (!fromSockets && !toSockets) return copy;

    const p0World = fromSockets
      ? (fromSockets[fromRef.socket] || fromSockets.out || fromSockets.center)
      : [toSockets.in[0] - 0.8, toSockets.in[1], toSockets.in[2]];
    const p3World = toSockets
      ? (toSockets[toRef.socket] || toSockets.in || toSockets.center)
      : [fromSockets.out[0] + 0.8, fromSockets.out[1], fromSockets.out[2]];

    const pos = Array.isArray(copy.pos) ? copy.pos : [0, 0, 0];
    const ox = Number(pos[0] ?? 0);
    const oy = Number(pos[1] ?? 0);
    const oz = Number(pos[2] ?? 0);

    const p0 = [p0World[0] - ox, p0World[1] - oy, p0World[2] - oz];
    const p3 = [p3World[0] - ox, p3World[1] - oy, p3World[2] - oz];
    const dx = p3[0] - p0[0];
    const dy = p3[1] - p0[1];
    const dz = p3[2] - p0[2];

    let p1;
    let p2;
    if (dy > 0.55) {
      // Sweeping upward arc (e.g. generator/transformer up to ceiling bulb/emitter)
      p1 = [p0[0] + dx * 0.35, p0[1] + dy * 0.2, p0[2] + dz * 0.35 + 0.08];
      p2 = [p0[0] + dx * 0.72, p0[1] + dy * 0.78, p0[2] + dz * 0.72 + 0.05];
    } else if (dy < -0.55) {
      p1 = [p0[0] + dx * 0.28, p0[1] + dy * 0.22, p0[2] + dz * 0.28 + 0.05];
      p2 = [p0[0] + dx * 0.68, p0[1] + dy * 0.82, p0[2] + dz * 0.68 + 0.08];
    } else {
      // Horizontal/gentle arch between adjacent floor mechanisms
      p1 = [p0[0] + dx * 0.33, Math.max(0.18, p0[1] + dy * 0.33 + 0.14), p0[2] + dz * 0.33 + 0.08];
      p2 = [p0[0] + dx * 0.67, Math.max(0.18, p0[1] + dy * 0.67 - 0.04), p0[2] + dz * 0.67 + 0.06];
    }

    copy.points = [p0, p1, p2, p3].map((pt) => [r4(pt[0]), r4(pt[1]), r4(pt[2])]);
    return copy;
  });
}

/* ============================================================================
 *  INTERNAL BUILDERS FOR THE 6 MECHANISM TYPES
 * ============================================================================ */

function normalizeAttachments(attachments) {
  if (!attachments) return [{ type: "magnet" }];
  const list = Array.isArray(attachments) ? attachments : [attachments];
  const out = [];
  for (const item of list) {
    if (typeof item === "string") {
      out.push({ type: item.toLowerCase() });
    } else if (item && typeof item === "object" && item.type) {
      out.push({ ...item, type: String(item.type).toLowerCase() });
    }
  }
  return out.length > 0 ? out : [{ type: "magnet" }];
}

function buildRotator(THREE, spec) {
  const root = new THREE.Group();
  const hasStand = spec?.stand !== false;
  const radius = 0.44;
  const hubY = hasStand ? 0.78 : 0;
  const spokeCount = clampInt(spec?.spokes ?? 6, 3, 12, 6);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6334, roughness: 0.72, metalness: 0.04 });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x6b3e20, roughness: 0.78, metalness: 0.05 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.26, metalness: 0.8 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.34, metalness: 0.74 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.82 });
  const redRimMat = new THREE.MeshStandardMaterial({
    color: spec?.color ?? 0xef3b33,
    roughness: 0.38,
    metalness: 0.12,
  });
  const blueRimMat = new THREE.MeshStandardMaterial({ color: 0x1d6fe8, roughness: 0.38, metalness: 0.12 });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xe07a24,
    emissive: 0xff8c1a,
    emissiveIntensity: 1.75,
    roughness: 0.24,
    metalness: 0.78,
  });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.34, metalness: 0.3 });

  let standGroup = null;
  if (hasStand) {
    standGroup = new THREE.Group();
    standGroup.name = "rotator-stand";

    const base = makeSolidMesh(THREE, new THREE.BoxGeometry(1.12, 0.075, 0.6), woodDarkMat, { name: "stand-base" });
    base.position.set(0, 0.0375, 0);
    standGroup.add(base);

    const upperPlinth = makeSolidMesh(THREE, new THREE.BoxGeometry(0.94, 0.045, 0.48), woodMat, { name: "stand-plinth-top" });
    upperPlinth.position.set(0, 0.095, 0);
    standGroup.add(upperPlinth);

    // 4 corner bolts on base
    for (const bx of [-0.47, 0.47]) {
      for (const bz of [-0.23, 0.23]) {
        const bolt = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.026, 0.026, 0.032, 6), brassMat);
        bolt.position.set(bx, 0.09, bz);
        standGroup.add(bolt);
      }
    }

    // Wooden A-frame legs (front z=+0.17, back z=-0.17)
    const legLen = Math.hypot(0.32, hubY - 0.06);
    const legAngle = Math.atan2(0.32, hubY - 0.06);
    for (const zSign of [-1, 1]) {
      const zPos = zSign * 0.17;
      for (const xSign of [-1, 1]) {
        const leg = makeSolidMesh(THREE, new THREE.BoxGeometry(0.07, legLen, 0.065), woodMat);
        leg.position.set(xSign * 0.17, 0.06 + (hubY - 0.06) * 0.5, zPos);
        leg.rotation.z = xSign * legAngle;
        standGroup.add(leg);
      }
      const crossTie = makeSolidMesh(THREE, new THREE.BoxGeometry(0.46, 0.055, 0.055), woodDarkMat);
      crossTie.position.set(0, 0.32, zPos);
      standGroup.add(crossTie);

      const bearing = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.085, 0.085, 0.08, 14), brassMat);
      bearing.rotation.x = Math.PI / 2;
      bearing.position.set(0, hubY, zPos);
      standGroup.add(bearing);
    }

    root.add(standGroup);
  }

  const rotorPivot = new THREE.Group();
  rotorPivot.name = "rotator-pivot";
  rotorPivot.position.set(0, hubY, 0);
  root.add(rotorPivot);

  // Center Hub + axle
  const hubGroup = new THREE.Group();
  hubGroup.name = "rotator-hub";
  const axle = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.038, 0.038, 0.54, 12), steelMat);
  axle.rotation.x = Math.PI / 2;
  hubGroup.add(axle);

  const hubCore = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.11, 0.11, 0.1, 16), steelMat);
  hubCore.rotation.x = Math.PI / 2;
  hubGroup.add(hubCore);

  const hubCap = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.075, 0.075, 0.125, 16), brassMat);
  hubCap.rotation.x = Math.PI / 2;
  hubGroup.add(hubCap);
  rotorPivot.add(hubGroup);

  // Spokes
  const spokesGroup = new THREE.Group();
  spokesGroup.name = "rotator-spokes";
  const spokeLen = radius - 0.07;
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.z = a;
    const spoke = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.02, 0.025, spokeLen, 8), woodMat);
    spoke.position.set(0, 0.06 + spokeLen * 0.5, 0);
    holder.add(spoke);
    const collar = makeSolidMesh(THREE, new THREE.BoxGeometry(0.055, 0.04, 0.055), brassMat);
    collar.position.set(0, radius - 0.03, 0);
    holder.add(collar);
    spokesGroup.add(holder);
  }
  rotorPivot.add(spokesGroup);

  // Painted Red / Blue Split Rim
  const rimGroup = new THREE.Group();
  rimGroup.name = "rotator-rim";
  const redArc = makeSolidMesh(THREE, new THREE.TorusGeometry(radius, 0.038, 10, 18, Math.PI), redRimMat, { name: "rim-red" });
  rimGroup.add(redArc);
  const blueArc = makeSolidMesh(THREE, new THREE.TorusGeometry(radius, 0.038, 10, 18, Math.PI), blueRimMat, { name: "rim-blue" });
  blueArc.rotation.z = Math.PI;
  rimGroup.add(blueArc);
  const innerLiner = makeSolidMesh(THREE, new THREE.TorusGeometry(radius - 0.042, 0.015, 8, 28), brassMat, { name: "rim-liner" });
  rimGroup.add(innerLiner);
  rotorPivot.add(rimGroup);

  // Hand Crank
  const crankGroup = new THREE.Group();
  crankGroup.name = "rotator-crank";
  crankGroup.position.set(0, 0, 0.26);
  const crankArm = makeSolidMesh(THREE, new THREE.BoxGeometry(0.05, 0.24, 0.03), steelMat);
  crankArm.position.set(0, 0.1, 0);
  crankGroup.add(crankArm);
  const crankHandle = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.03, 0.03, 0.16, 10), woodDarkMat);
  crankHandle.rotation.x = Math.PI / 2;
  crankHandle.position.set(0, 0.2, 0.085);
  crankGroup.add(crankHandle);
  const crankTip = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.034, 0.034, 0.025, 10), brassMat);
  crankTip.rotation.x = Math.PI / 2;
  crankTip.position.set(0, 0.2, 0.17);
  crankGroup.add(crankTip);
  rotorPivot.add(crankGroup);

  // Perimeter Attachments (magnet N-S poles, coil copper rings, blade turbine paddles)
  const attachmentsGroup = new THREE.Group();
  attachmentsGroup.name = "rotator-attachments";
  const attachDefs = normalizeAttachments(spec?.attachments);
  const attachmentNodes = [];

  for (let ai = 0; ai < attachDefs.length; ai++) {
    const def = attachDefs[ai];
    const count = clampInt(def.count ?? spokeCount, 2, 12, spokeCount);
    const angleOffset = (ai / attachDefs.length) * (Math.PI / count);

    for (let i = 0; i < count; i++) {
      const a = angleOffset + (i / count) * Math.PI * 2;
      const slot = new THREE.Group();
      slot.rotation.z = a;

      if (def.type === "coil" || def.type === "coils") {
        const coil = makeSolidMesh(THREE, new THREE.TorusGeometry(0.078, 0.024, 10, 18), copperMat);
        coil.position.set(0, radius + 0.07, 0);
        coil.rotation.y = Math.PI / 2;
        slot.add(coil);

        const innerCoil = makeSolidMesh(THREE, new THREE.TorusGeometry(0.056, 0.016, 8, 16), copperMat);
        innerCoil.position.set(0, radius + 0.07, 0);
        innerCoil.rotation.y = Math.PI / 2;
        slot.add(innerCoil);

        const glowCore = makeGlowMesh(
          THREE,
          new THREE.SphereGeometry(0.048, 10, 8),
          new THREE.MeshStandardMaterial({
            color: 0xffd23f,
            emissive: spec?.glowColor ?? 0xff9f1c,
            emissiveIntensity: 2.2,
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
          }),
          `coil-glow-${i}`
        );
        glowCore.position.set(0, radius + 0.07, 0);
        slot.add(glowCore);
      } else if (def.type === "blade" || def.type === "blades" || def.type === "turbine") {
        const bracket = makeSolidMesh(THREE, new THREE.BoxGeometry(0.04, 0.05, 0.04), brassMat);
        bracket.position.set(0, radius + 0.03, 0);
        slot.add(bracket);

        const paddle = makeSolidMesh(THREE, new THREE.BoxGeometry(0.14, 0.15, 0.02), bladeMat);
        paddle.position.set(0, radius + 0.11, 0);
        paddle.rotation.y = 0.52;
        slot.add(paddle);
      } else if (def.type === "gear_tooth" || def.type === "gear" || def.type === "gear_teeth") {
        const toothBase = makeSolidMesh(THREE, new THREE.BoxGeometry(0.095, 0.055, 0.09), steelMat, {
          name: `gear-base-${i}`,
        });
        toothBase.position.set(0, radius + 0.035, 0);
        slot.add(toothBase);

        const toothTip = makeSolidMesh(THREE, new THREE.BoxGeometry(0.068, 0.065, 0.082), brassMat, {
          name: `gear-tooth-${i}`,
        });
        toothTip.position.set(0, radius + 0.09, 0);
        slot.add(toothTip);
      } else {
        // Default: Crisp Red/Blue N-S Pole Magnet with silver divider
        const nPole = makeSolidMesh(THREE, new THREE.BoxGeometry(0.105, 0.072, 0.095), redRimMat);
        nPole.position.set(0, radius + 0.095, 0);
        slot.add(nPole);

        const sPole = makeSolidMesh(THREE, new THREE.BoxGeometry(0.105, 0.072, 0.095), blueRimMat);
        sPole.position.set(0, radius + 0.025, 0);
        slot.add(sPole);

        const collar = makeSolidMesh(THREE, new THREE.BoxGeometry(0.112, 0.018, 0.102), silverMat);
        collar.position.set(0, radius + 0.06, 0);
        slot.add(collar);
      }

      attachmentsGroup.add(slot);
      attachmentNodes.push(slot);
    }
  }
  rotorPivot.add(attachmentsGroup);

  root.userData.parts = {
    standGroup,
    rotorPivot,
    hubGroup,
    spokesGroup,
    rimGroup,
    crankGroup,
    attachmentsGroup,
    attachmentNodes,
  };
  return root;
}

const CONDUIT_MEDIA = Object.freeze({
  electricity: {
    wireColor: 0xd97706,
    color: 0xffe066,
    emissive: 0xffb703,
    wireEmissive: 1.7,
    sheathEmissive: 1.9,
    pulseEmissive: 2.7,
    sheathOpacity: 0.34,
  },
  water: {
    wireColor: 0x0284c7,
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    wireEmissive: 0.55,
    sheathEmissive: 1.65,
    pulseEmissive: 2.1,
    sheathOpacity: 0.36,
  },
  blood: {
    wireColor: 0x991b1b,
    color: 0xff6b6b,
    emissive: 0xef4444,
    wireEmissive: 0.65,
    sheathEmissive: 1.7,
    pulseEmissive: 2.2,
    sheathOpacity: 0.34,
  },
  air: {
    wireColor: 0x94a3b8,
    color: 0xf0f9ff,
    emissive: 0xbae6fd,
    wireEmissive: 0.45,
    sheathEmissive: 1.6,
    pulseEmissive: 1.95,
    sheathOpacity: 0.28,
  },
  data: {
    wireColor: 0x047857,
    color: 0x5eead4,
    emissive: 0x10b981,
    wireEmissive: 0.9,
    sheathEmissive: 1.85,
    pulseEmissive: 2.5,
    sheathOpacity: 0.34,
  },
  heat: {
    wireColor: 0xc2410c,
    color: 0xfdba74,
    emissive: 0xff4500,
    wireEmissive: 1.65,
    sheathEmissive: 2.0,
    pulseEmissive: 2.8,
    sheathOpacity: 0.36,
  },
});

function resolveWireModeStyle(mode, glowOverride = null, medium = null) {
  const m = String(mode || "").toLowerCase();
  if (m === "off") {
    return { mode: "off", medium: medium || "electricity", wireColor: 0x64748b, color: 0x64748b, emissive: 0x000000, wireEmissive: 0, sheathEmissive: 0, pulseEmissive: 0, sheathOpacity: 0, active: false };
  }
  if (m === "high_voltage" || m === "high-voltage") {
    const col = glowOverride ?? 0x00e5ff;
    return { mode: "high_voltage", medium: "electricity", wireColor: 0x0284c7, color: 0x7dd3fc, emissive: col, wireEmissive: 1.95, sheathEmissive: 2.25, pulseEmissive: 3.1, sheathOpacity: 0.36, active: true };
  }
  if (m === "overheat") {
    const col = glowOverride ?? 0xff3b00;
    return { mode: "overheat", medium: medium || "heat", wireColor: 0xc2410c, color: 0xff6b35, emissive: col, wireEmissive: 2.35, sheathEmissive: 2.5, pulseEmissive: 3.4, sheathOpacity: 0.38, active: true };
  }

  const medKey = String(medium || "electricity").toLowerCase();
  const med = CONDUIT_MEDIA[medKey] || CONDUIT_MEDIA.electricity;
  const col = glowOverride ?? med.emissive;
  return {
    mode: m || "flow",
    medium: CONDUIT_MEDIA[medKey] ? medKey : "electricity",
    wireColor: med.wireColor,
    color: med.color,
    emissive: col,
    wireEmissive: med.wireEmissive,
    sheathEmissive: med.sheathEmissive,
    pulseEmissive: med.pulseEmissive,
    sheathOpacity: med.sheathOpacity,
    active: true,
  };
}

function buildEnergyWire(THREE, spec) {
  const root = new THREE.Group();
  const rawPts = Array.isArray(spec?.points) && spec.points.length >= 2
    ? spec.points
    : [[-1.1, 0.35, 0], [-0.35, 0.65, 0.12], [0.35, 0.25, -0.1], [1.1, 0.45, 0]];

  const pts = rawPts.map((pt) => new THREE.Vector3(
    Number(pt?.[0] ?? 0),
    Number(pt?.[1] ?? 0),
    Number(pt?.[2] ?? 0)
  ));
  if (pts.length === 1) {
    pts.push(new THREE.Vector3(pts[0].x + 0.5, pts[0].y, pts[0].z));
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  const distSq = (last.x - first.x) ** 2 + (last.y - first.y) ** 2 + (last.z - first.z) ** 2;
  if (distSq < 1e-6) {
    pts[pts.length - 1] = new THREE.Vector3(last.x + 0.05, last.y, last.z);
  }

  const radius = Math.max(0.01, Number.isFinite(Number(spec?.radius)) ? Number(spec.radius) : 0.032);
  const pulseCount = clampInt(spec?.pulseCount ?? 6, 1, 24, 6);
  const cutGap = clamp(Number(spec?.cutGap ?? 0), 0, 0.45);
  const initialMode = spec?.highVoltage && !spec?.mode ? "high_voltage" : (spec?.mode || "flow");
  const modeStyle = resolveWireModeStyle(initialMode, spec?.glowColor ?? null, spec?.medium ?? null);

  let curve = null;
  if (typeof THREE.CatmullRomCurve3 === "function") {
    curve = new THREE.CatmullRomCurve3(pts);
  } else {
    // Minimal deterministic polyline fallback for bare mocks
    curve = {
      getPointAt(u, out = new THREE.Vector3()) {
        const clamped = clamp01(u);
        const scaled = clamped * (pts.length - 1);
        const idx = Math.min(pts.length - 2, Math.floor(scaled));
        const frac = scaled - idx;
        const a = pts[idx];
        const b = pts[idx + 1];
        return out.set(a.x + (b.x - a.x) * frac, a.y + (b.y - a.y) * frac, a.z + (b.z - a.z) * frac);
      },
    };
  }

  const wireMat = new THREE.MeshStandardMaterial({
    color: spec?.color ?? modeStyle.wireColor,
    emissive: modeStyle.emissive,
    emissiveIntensity: modeStyle.wireEmissive,
    roughness: 0.28,
    metalness: modeStyle.medium === "water" || modeStyle.medium === "air" ? 0.25 : 0.72,
  });

  const sheathMat = new THREE.MeshStandardMaterial({
    color: modeStyle.color,
    emissive: modeStyle.emissive,
    emissiveIntensity: Math.max(1.6, modeStyle.sheathEmissive),
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    roughness: 0.2,
    metalness: 0.0,
  });
  let glowSheath = null;

  if (typeof THREE.TubeGeometry === "function" && typeof THREE.CatmullRomCurve3 === "function") {
    const segs = Math.max(20, pts.length * 10);
    const tubeGeo = new THREE.TubeGeometry(curve, segs, radius, 10, false);
    root.add(makeSolidMesh(THREE, tubeGeo, wireMat, { name: "wire-tube" }));

    const sheathGeo = new THREE.TubeGeometry(curve, segs, radius * 1.9, 10, false);
    glowSheath = makeGlowMesh(THREE, sheathGeo, sheathMat, "wire-glow-sheath");
    root.add(glowSheath);
  } else {
    glowSheath = new THREE.Group();
    glowSheath.name = "wire-glow-sheath";
    markNoInk(glowSheath);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.max(0.02, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
      const seg = makeSolidMesh(THREE, new THREE.CylinderGeometry(radius, radius, len, 8), wireMat, { name: `wire-seg-${i}` });
      seg.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
      root.add(seg);

      const sheathSeg = makeGlowMesh(THREE, new THREE.CylinderGeometry(radius * 1.9, radius * 1.9, len, 8), sheathMat, `wire-sheath-seg-${i}`);
      sheathSeg.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
      glowSheath.add(sheathSeg);
    }
    root.add(glowSheath);
  }

  // Optional cutaway insulation collar sleeves leaving exposed copper core in the middle
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.1 });
  const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xd4a024, roughness: 0.3, metalness: 0.8 });
  for (const endU of [0, 1]) {
    const pEnd = curve.getPointAt(endU, new THREE.Vector3());
    const ferrule = makeSolidMesh(THREE, new THREE.SphereGeometry(radius * 1.6, 10, 8), ferruleMat, { name: `wire-ferrule-${endU}` });
    ferrule.position.set(pEnd.x, pEnd.y, pEnd.z);
    root.add(ferrule);
  }
  if (cutGap > 0) {
    for (const sleeveU of [Math.max(0.05, 0.5 - cutGap), Math.min(0.95, 0.5 + cutGap)]) {
      const sp = curve.getPointAt(sleeveU, new THREE.Vector3());
      const collar = makeSolidMesh(THREE, new THREE.SphereGeometry(radius * 1.45, 10, 8), sleeveMat, { name: "wire-cut-collar" });
      collar.position.set(sp.x, sp.y, sp.z);
      root.add(collar);
    }
  }

  // Animated HDR pulse beads on NOINK_LAYER
  const pulseCoreMat = new THREE.MeshStandardMaterial({
    color: modeStyle.color,
    emissive: modeStyle.emissive,
    emissiveIntensity: Math.max(1.8, modeStyle.pulseEmissive),
    roughness: 0.15,
    metalness: 0.0,
  });
  const pulseHaloMat = new THREE.MeshStandardMaterial({
    color: modeStyle.color,
    emissive: modeStyle.emissive,
    emissiveIntensity: Math.max(1.6, modeStyle.pulseEmissive * 0.78),
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    roughness: 0.2,
    metalness: 0.0,
  });

  const pulseNodes = [];
  for (let i = 0; i < pulseCount; i++) {
    const beadGroup = new THREE.Group();
    beadGroup.name = `wire-pulse-${i}`;
    markNoInk(beadGroup);

    const core = makeGlowMesh(THREE, new THREE.SphereGeometry(radius * 1.6, 10, 8), pulseCoreMat, `pulse-core-${i}`);
    const halo = makeGlowMesh(THREE, new THREE.SphereGeometry(radius * 2.85, 10, 8), pulseHaloMat, `pulse-halo-${i}`);
    beadGroup.add(core, halo);
    const pInit = curve.getPointAt(i / pulseCount, new THREE.Vector3());
    beadGroup.position.set(pInit.x, pInit.y, pInit.z);
    root.add(beadGroup);
    pulseNodes.push(beadGroup);
  }

  root.userData.parts = {
    curve,
    wireMat,
    sheathMat,
    glowSheath,
    pulseCoreMat,
    pulseHaloMat,
    pulseNodes,
    tempVec: new THREE.Vector3(),
  };
  return root;
}

function buildBulb(THREE, spec) {
  const root = new THREE.Group();
  const cordLength = Math.max(0.05, Number.isFinite(Number(spec?.cordLength)) ? Number(spec.cordLength) : 0.65);
  const glowHex = spec?.glowColor ?? 0xffb82e;

  const cordMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.05 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.26, metalness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: spec?.color ?? 0xfff8e7,
    emissive: glowHex,
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.05,
    transparent: true,
    opacity: 0.56,
    depthWrite: true, // Keep Layer 0 ink outline on outer glass bulb
  });
  const filamentMat = new THREE.MeshStandardMaterial({
    color: 0xfff6c4,
    emissive: glowHex,
    emissiveIntensity: 2.9,
    roughness: 0.18,
    metalness: 0.0,
  });

  const glowTex = getSoftBulbGlowTexture(THREE);
  const hasSprite = typeof THREE.Sprite === "function" && typeof THREE.SpriteMaterial === "function";
  const additiveBlend = THREE.AdditiveBlending ?? 2;

  const haloMat = hasSprite
    ? new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffe082,
        transparent: true,
        opacity: 0.72,
        blending: additiveBlend,
        depthWrite: false,
        depthTest: true,
        fog: false,
      })
    : new THREE.MeshStandardMaterial({
        color: 0xffe082,
        emissive: glowHex,
        emissiveIntensity: 2.4,
        transparent: true,
        opacity: 0.52,
        blending: additiveBlend,
        depthWrite: false,
        roughness: 0.2,
        metalness: 0.0,
      });

  const outerHaloMat = hasSprite
    ? new THREE.SpriteMaterial({
        map: glowTex,
        color: glowHex,
        transparent: true,
        opacity: 0.44,
        blending: additiveBlend,
        depthWrite: false,
        depthTest: true,
        fog: false,
      })
    : new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: glowHex,
        emissiveIntensity: 1.95,
        transparent: true,
        opacity: 0.28,
        blending: additiveBlend,
        depthWrite: false,
        roughness: 0.2,
        metalness: 0.0,
      });

  // Ceiling rose + cord hanging downward from local y=0
  const canopy = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.065, 0.085, 0.04, 12), cordMat, { name: "bulb-canopy" });
  canopy.position.set(0, -0.02, 0);
  root.add(canopy);

  const cord = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.014, 0.014, cordLength, 8), cordMat, { name: "bulb-cord" });
  cord.position.set(0, -cordLength * 0.5, 0);
  root.add(cord);

  const socketY = -cordLength - 0.05;
  const socket = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.055, 0.048, 0.11, 14), brassMat, { name: "bulb-socket" });
  socket.position.set(0, socketY, 0);
  root.add(socket);

  const collar = makeSolidMesh(THREE, new THREE.TorusGeometry(0.056, 0.012, 8, 16), brassMat, { name: "bulb-collar" });
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, socketY + 0.045, 0);
  root.add(collar);

  const bulbCenterY = socketY - 0.15;
  const neck = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.046, 0.095, 0.08, 14), glassMat, { name: "bulb-neck" });
  neck.position.set(0, socketY - 0.065, 0);
  root.add(neck);

  const glass = makeSolidMesh(THREE, new THREE.SphereGeometry(0.14, 18, 14), glassMat, { name: "bulb-glass" });
  glass.position.set(0, bulbCenterY, 0);
  root.add(glass);

  // Inner filament + soft radial-gradient glow sprites on NOINK_LAYER (never hard spheres)
  const filament = makeGlowMesh(THREE, new THREE.TorusGeometry(0.038, 0.009, 8, 14, Math.PI), filamentMat, "bulb-filament");
  filament.position.set(0, bulbCenterY + 0.01, 0);
  root.add(filament);

  let halo;
  let outerHalo;
  if (hasSprite) {
    halo = new THREE.Sprite(haloMat);
    halo.name = "bulb-halo";
    halo.isSprite = true;
    markNoInk(halo);
    halo.position.set(0, bulbCenterY, 0);
    setNodeScale(halo, 0.72, 0.72, 1);

    outerHalo = new THREE.Sprite(outerHaloMat);
    outerHalo.name = "bulb-outer-halo";
    outerHalo.isSprite = true;
    markNoInk(outerHalo);
    outerHalo.position.set(0, bulbCenterY, 0);
    setNodeScale(outerHalo, 1.45, 1.45, 1);
  } else {
    // Graceful headless fallback when THREE.Sprite is unavailable in minimal mocks
    halo = new THREE.Group();
    halo.name = "bulb-halo";
    halo.isSprite = true;
    halo.material = haloMat;
    markNoInk(halo);
    halo.position.set(0, bulbCenterY, 0);

    outerHalo = new THREE.Group();
    outerHalo.name = "bulb-outer-halo";
    outerHalo.isSprite = true;
    outerHalo.material = outerHaloMat;
    markNoInk(outerHalo);
    outerHalo.position.set(0, bulbCenterY, 0);
  }
  root.add(halo, outerHalo);

  let pointLight = null;
  if (typeof THREE.PointLight === "function") {
    pointLight = new THREE.PointLight(glowHex, 2.4, 5.5, 1.6);
    pointLight.position.set(0, bulbCenterY, 0);
    pointLight.name = "bulb-point-light";
    root.add(pointLight);
  }

  root.userData.parts = {
    glassMat,
    filamentMat,
    haloMat,
    outerHaloMat,
    halo,
    outerHalo,
    filament,
    pointLight,
    baseGlowHex: glowHex,
    hasSprite,
  };
  return root;
}

function buildTransformerCore(THREE, spec) {
  const root = new THREE.Group();
  const primaryTurns = clampInt(spec?.primaryTurns ?? 5, 2, 12, 5);
  const secondaryTurns = clampInt(spec?.secondaryTurns ?? 9, 3, 20, 9);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.78, metalness: 0.04 });
  const ironMat = new THREE.MeshStandardMaterial({ color: spec?.color ?? 0x4b5563, roughness: 0.36, metalness: 0.74 });
  const ironDarkMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0ac2b, roughness: 0.26, metalness: 0.8 });

  const primaryMat = new THREE.MeshStandardMaterial({
    color: 0xe07a24,
    emissive: 0xff8c1a,
    emissiveIntensity: 1.85,
    roughness: 0.26,
    metalness: 0.75,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: spec?.glowColor ?? 0x38bdf8,
    emissiveIntensity: 2.35,
    roughness: 0.2,
    metalness: 0.62,
  });
  const primaryGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff9f1c,
    emissive: 0xff8c1a,
    emissiveIntensity: 1.8,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const secondaryGlowMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: spec?.glowColor ?? 0x38bdf8,
    emissiveIntensity: 2.1,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });

  // Wooden base
  const baseGroup = new THREE.Group();
  baseGroup.name = "transformer-base";
  const plinth = makeSolidMesh(THREE, new THREE.BoxGeometry(1.18, 0.09, 0.6), woodMat, { name: "base-plinth" });
  plinth.position.set(0, 0.045, 0);
  baseGroup.add(plinth);
  for (const fx of [-0.48, 0.48]) {
    for (const fz of [-0.22, 0.22]) {
      const foot = makeSolidMesh(THREE, new THREE.BoxGeometry(0.11, 0.04, 0.11), brassMat);
      foot.position.set(fx, 0.02, fz);
      baseGroup.add(foot);
    }
  }
  root.add(baseGroup);

  // Layered iron square core with corner bolts mounted directly on front & back faces
  const coreGroup = new THREE.Group();
  coreGroup.name = "transformer-core";
  const coreCenterY = 0.56;
  const halfW = 0.36;
  const halfH = 0.34;
  const limbThick = 0.16;

  // Laminated steel plates along Z (scalar zOff values!)
  const plateOffsets = [-0.056, 0, 0.056];
  const plateDepth = 0.054;
  const halfDepth = 0.056 + plateDepth * 0.5;
  for (let layerIdx = 0; layerIdx < plateOffsets.length; layerIdx++) {
    const zOff = plateOffsets[layerIdx];
    const mat = layerIdx % 2 === 0 ? ironMat : ironDarkMat;
    const leftLimb = makeSolidMesh(THREE, new THREE.BoxGeometry(limbThick, halfH * 2 + limbThick, plateDepth), mat, {
      name: `core-frame-left-${layerIdx}`,
    });
    leftLimb.position.set(-halfW, coreCenterY, zOff);
    const rightLimb = makeSolidMesh(THREE, new THREE.BoxGeometry(limbThick, halfH * 2 + limbThick, plateDepth), mat, {
      name: `core-frame-right-${layerIdx}`,
    });
    rightLimb.position.set(halfW, coreCenterY, zOff);
    const topYoke = makeSolidMesh(THREE, new THREE.BoxGeometry(halfW * 2 - limbThick, limbThick, plateDepth), mat, {
      name: `core-frame-top-${layerIdx}`,
    });
    topYoke.position.set(0, coreCenterY + halfH, zOff);
    const botYoke = makeSolidMesh(THREE, new THREE.BoxGeometry(halfW * 2 - limbThick, limbThick, plateDepth), mat, {
      name: `core-frame-bot-${layerIdx}`,
    });
    botYoke.position.set(0, coreCenterY - halfH, zOff);
    coreGroup.add(leftLimb, rightLimb, topYoke, botYoke);
  }

  // 4 corner clamping bolts + flush hex heads directly on front & back steel frame faces
  for (const bx of [-halfW, halfW]) {
    for (const by of [coreCenterY - halfH, coreCenterY + halfH]) {
      const boltShaft = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.028, 0.028, halfDepth * 2 + 0.02, 6), brassMat, {
        name: "core-corner-bolt",
      });
      boltShaft.rotation.x = Math.PI / 2;
      boltShaft.position.set(bx, by, 0);
      coreGroup.add(boltShaft);

      for (const zDir of [-1, 1]) {
        const boltHead = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.044, 0.044, 0.026, 6), brassMat, {
          name: "core-corner-bolt-head",
        });
        boltHead.rotation.x = Math.PI / 2;
        boltHead.position.set(bx, by, zDir * (halfDepth + 0.01));
        coreGroup.add(boltHead);
      }
    }
  }
  root.add(coreGroup);

  // Primary Copper Coils on Left Leg
  const primaryGroup = new THREE.Group();
  primaryGroup.name = "transformer-primary-coils";
  const primaryNodes = [];
  const coilSpan = 0.44;
  for (let i = 0; i < primaryTurns; i++) {
    const u = primaryTurns === 1 ? 0.5 : i / (primaryTurns - 1);
    const y = coreCenterY - coilSpan * 0.5 + u * coilSpan;
    const turn = makeSolidMesh(THREE, new THREE.TorusGeometry(0.145, 0.034, 10, 18), primaryMat, { name: `primary-turn-${i}` });
    turn.rotation.x = Math.PI / 2;
    turn.position.set(-halfW, y, 0);
    primaryGroup.add(turn);
    primaryNodes.push(turn);
  }
  const primaryHalo = makeGlowMesh(THREE, new THREE.CylinderGeometry(0.19, 0.19, coilSpan + 0.08, 14), primaryGlowMat, "primary-halo");
  primaryHalo.position.set(-halfW, coreCenterY, 0);
  primaryGroup.add(primaryHalo);
  root.add(primaryGroup);

  // Tight Electric Blue-White Secondary Coils on Right Leg
  const secondaryGroup = new THREE.Group();
  secondaryGroup.name = "transformer-secondary-coils";
  const secondaryNodes = [];
  for (let i = 0; i < secondaryTurns; i++) {
    const u = secondaryTurns === 1 ? 0.5 : i / (secondaryTurns - 1);
    const y = coreCenterY - coilSpan * 0.5 + u * coilSpan;
    const turn = makeSolidMesh(THREE, new THREE.TorusGeometry(0.132, 0.02, 8, 18), secondaryMat, { name: `secondary-turn-${i}` });
    turn.rotation.x = Math.PI / 2;
    turn.position.set(halfW, y, 0);
    secondaryGroup.add(turn);
    secondaryNodes.push(turn);
  }
  const secondaryHalo = makeGlowMesh(THREE, new THREE.CylinderGeometry(0.175, 0.175, coilSpan + 0.08, 14), secondaryGlowMat, "secondary-halo");
  secondaryHalo.position.set(halfW, coreCenterY, 0);
  secondaryGroup.add(secondaryHalo);
  root.add(secondaryGroup);

  root.userData.parts = {
    baseGroup,
    coreGroup,
    primaryGroup,
    secondaryGroup,
    primaryNodes,
    secondaryNodes,
    primaryMat,
    secondaryMat,
    primaryHalo,
    secondaryHalo,
  };
  return root;
}

function buildSwitchCutaway(THREE, spec) {
  const root = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: spec?.color ?? 0x334155, roughness: 0.52, metalness: 0.45 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.05 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.1 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.25, metalness: 0.8 });
  const copperLiveMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: spec?.glowColor ?? 0xffb703,
    emissiveIntensity: 1.9,
    roughness: 0.24,
    metalness: 0.78,
  });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42, metalness: 0.08 });
  const sparkMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: spec?.glowColor ?? 0x38bdf8,
    emissiveIntensity: 2.5,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });

  // Wall box cutaway (back + sides + top + bottom, open front)
  const back = makeSolidMesh(THREE, new THREE.BoxGeometry(0.86, 1.02, 0.06), boxMat, { name: "switch-back" });
  back.position.set(0, 0.51, -0.14);
  root.add(back);

  for (const sx of [-0.41, 0.41]) {
    const side = makeSolidMesh(THREE, new THREE.BoxGeometry(0.05, 1.02, 0.28), boxMat);
    side.position.set(sx, 0.51, -0.02);
    root.add(side);
  }
  const topWall = makeSolidMesh(THREE, new THREE.BoxGeometry(0.86, 0.05, 0.28), boxMat);
  topWall.position.set(0, 1.0, -0.02);
  const botWall = makeSolidMesh(THREE, new THREE.BoxGeometry(0.86, 0.05, 0.28), boxMat);
  botWall.position.set(0, 0.025, -0.02);
  const hazardTrim = makeSolidMesh(THREE, new THREE.BoxGeometry(0.86, 0.035, 0.04), hazardMat);
  hazardTrim.position.set(0, 0.99, 0.11);
  const insulator = makeSolidMesh(THREE, new THREE.BoxGeometry(0.7, 0.84, 0.04), ceramicMat, { name: "switch-insulator" });
  insulator.position.set(0, 0.51, -0.09);
  root.add(topWall, botWall, hazardTrim, insulator);

  // Vertical copper bus bars (incoming left, outgoing right)
  const leftBus = makeSolidMesh(THREE, new THREE.BoxGeometry(0.085, 0.68, 0.04), copperMat, { name: "bus-bar-left" });
  leftBus.position.set(-0.18, 0.51, -0.04);
  const rightBus = makeSolidMesh(THREE, new THREE.BoxGeometry(0.085, 0.68, 0.04), copperLiveMat, { name: "bus-bar-right" });
  rightBus.position.set(0.18, 0.51, -0.04);
  root.add(leftBus, rightBus);

  // Jaw clip on right bus bar
  const jawClip = makeSolidMesh(THREE, new THREE.BoxGeometry(0.11, 0.12, 0.09), copperMat, { name: "switch-jaw" });
  jawClip.position.set(0.18, 0.56, 0.01);
  root.add(jawClip);

  // Pivoting knife-switch lever bridging left bus bar to right jaw
  const leverPivot = new THREE.Group();
  leverPivot.name = "switch-lever-pivot";
  leverPivot.position.set(-0.18, 0.56, 0.02);

  const hinge = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.035, 0.035, 0.1, 10), copperMat);
  hinge.rotation.z = Math.PI / 2;
  leverPivot.add(hinge);

  const blade = makeSolidMesh(THREE, new THREE.BoxGeometry(0.38, 0.045, 0.025), copperMat, { name: "switch-blade" });
  blade.position.set(0.19, 0, 0);
  leverPivot.add(blade);

  const handleNeck = makeSolidMesh(THREE, new THREE.BoxGeometry(0.06, 0.045, 0.07), handleMat);
  handleNeck.position.set(0.38, 0, 0.03);
  leverPivot.add(handleNeck);

  const handleGrip = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.032, 0.032, 0.18, 12), handleMat, { name: "switch-handle" });
  handleGrip.rotation.x = Math.PI / 2;
  handleGrip.position.set(0.38, 0, 0.13);
  leverPivot.add(handleGrip);
  root.add(leverPivot);

  const contactGlow = makeGlowMesh(THREE, new THREE.SphereGeometry(0.095, 12, 10), sparkMat, "switch-contact-glow");
  contactGlow.position.set(0.18, 0.56, 0.03);
  root.add(contactGlow);

  root.userData.parts = {
    leverPivot,
    rightBusMat: copperLiveMat,
    contactGlow,
    sparkMat,
  };
  return root;
}

function buildBreakerBox(THREE, spec) {
  const root = new THREE.Group();
  const cabinetMat = new THREE.MeshStandardMaterial({ color: spec?.color ?? 0x475569, roughness: 0.5, metalness: 0.45 });
  const backplateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.2 });
  const switchBodyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.15 });
  const toggleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.1 });
  const mainHandleMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.1 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a024, roughness: 0.3, metalness: 0.78 });

  const greenStripMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 2.0,
    roughness: 0.25,
    metalness: 0.05,
  });
  const redStripMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: spec?.glowColor ?? 0xff2a2a,
    emissiveIntensity: 0.1,
    roughness: 0.25,
    metalness: 0.05,
  });
  const greenHaloMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 1.85,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const redHaloMat = new THREE.MeshStandardMaterial({
    color: 0xf87171,
    emissive: spec?.glowColor ?? 0xff2a2a,
    emissiveIntensity: 2.4,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  // Panel cabinet
  const body = makeSolidMesh(THREE, new THREE.BoxGeometry(0.84, 1.06, 0.22), cabinetMat, { name: "breaker-cabinet" });
  body.position.set(0, 0.53, -0.06);
  root.add(body);

  const innerPanel = makeSolidMesh(THREE, new THREE.BoxGeometry(0.72, 0.92, 0.04), backplateMat, { name: "breaker-backplate" });
  innerPanel.position.set(0, 0.53, 0.05);
  root.add(innerPanel);

  // Top conduit pipe + brass collar
  const conduit = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.04, 0.04, 0.24, 10), brassMat);
  conduit.position.set(0, 1.15, -0.06);
  root.add(conduit);

  // Main Breaker at top-center
  const mainBody = makeSolidMesh(THREE, new THREE.BoxGeometry(0.32, 0.22, 0.08), switchBodyMat, { name: "main-breaker-body" });
  mainBody.position.set(-0.08, 0.78, 0.09);
  root.add(mainBody);

  const mainBreakerPivot = new THREE.Group();
  mainBreakerPivot.name = "main-breaker-pivot";
  mainBreakerPivot.position.set(-0.08, 0.78, 0.13);
  const mainHandle = makeSolidMesh(THREE, new THREE.BoxGeometry(0.22, 0.055, 0.1), mainHandleMat, { name: "main-breaker-handle" });
  mainHandle.position.set(0, 0, 0.04);
  mainBreakerPivot.add(mainHandle);
  root.add(mainBreakerPivot);

  // Branch toggle switches along bottom
  const togglePivots = [];
  for (let i = 0; i < 4; i++) {
    const tx = -0.22 + i * 0.145;
    const swBody = makeSolidMesh(THREE, new THREE.BoxGeometry(0.11, 0.18, 0.06), switchBodyMat);
    swBody.position.set(tx, 0.32, 0.085);
    root.add(swBody);

    const tPivot = new THREE.Group();
    tPivot.name = `branch-toggle-${i}`;
    tPivot.position.set(tx, 0.32, 0.115);
    const tLever = makeSolidMesh(THREE, new THREE.BoxGeometry(0.05, 0.032, 0.07), toggleMat);
    tLever.position.set(0, 0, 0.03);
    tPivot.add(tLever);
    root.add(tPivot);
    togglePivots.push(tPivot);
  }

  // Red & Green indicator strips + HDR halos on NOINK_LAYER
  const greenStrip = makeSolidMesh(THREE, new THREE.BoxGeometry(0.045, 0.2, 0.035), greenStripMat, { name: "breaker-green-strip" });
  greenStrip.position.set(0.23, 0.82, 0.085);
  const redStrip = makeSolidMesh(THREE, new THREE.BoxGeometry(0.045, 0.2, 0.035), redStripMat, { name: "breaker-red-strip" });
  redStrip.position.set(0.23, 0.56, 0.085);
  root.add(greenStrip, redStrip);

  const greenHalo = makeGlowMesh(THREE, new THREE.BoxGeometry(0.085, 0.24, 0.055), greenHaloMat, "breaker-green-halo");
  greenHalo.position.set(0.23, 0.82, 0.095);
  const redHalo = makeGlowMesh(THREE, new THREE.BoxGeometry(0.085, 0.24, 0.055), redHaloMat, "breaker-red-halo");
  redHalo.position.set(0.23, 0.56, 0.095);
  root.add(greenHalo, redHalo);

  root.userData.parts = {
    mainBreakerPivot,
    togglePivots,
    greenStripMat,
    redStripMat,
    greenHalo,
    redHalo,
  };
  return root;
}

/* ============================================================================
 *  PUBLIC BUILDER & DETERMINISTIC UPDATER
 * ============================================================================ */

function lookupCachedGlbHero(spec, opts = {}) {
  const candidates = [];
  const resolved = resolvePropGlbUrl(spec, "glb_hero", opts);
  if (resolved) candidates.push(resolved);
  const rawGlb = typeof spec?.glb === "string" ? spec.glb.trim() : "";
  if (rawGlb) {
    const clean = rawGlb.replace(/^\.?\//, "");
    candidates.push(rawGlb, clean, `/${clean.replace(/^\/+/, "")}`);
  }
  for (const url of candidates) {
    const hit = getCachedPropGlb(url);
    if (hit) return { glbModel: hit, url };
  }
  return { glbModel: null, url: resolved || rawGlb || null };
}

function buildGlbHero(THREE, spec = {}, opts = {}) {
  const root = new THREE.Group();
  const modelRoot = new THREE.Group();
  modelRoot.name = "glb-hero-model";
  root.add(modelRoot);

  const targetH = Number.isFinite(Number(spec?.targetHeight)) && Number(spec.targetHeight) > 0
    ? Number(spec.targetHeight)
    : null;
  const { glbModel, url } = lookupCachedGlbHero(spec, opts);

  if (glbModel) {
    if (targetH !== null && THREE.Box3 && THREE.Vector3) {
      glbModel.updateMatrixWorld?.(true);
      const box = new THREE.Box3().setFromObject(glbModel);
      if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3());
        if (size.y > 1e-4) {
          const factor = targetH / size.y;
          const curS = Number(glbModel.scale?.x ?? 1);
          setNodeScale(glbModel, curS * factor);
        }
      }
    }
    modelRoot.add(glbModel);
    if (Array.isArray(glbModel.userData?.animations) && glbModel.userData.animations.length > 0) {
      modelRoot.userData.animations = [...glbModel.userData.animations];
      root.userData.animations = [...glbModel.userData.animations];
    }
    root.userData.glbSource = "glb";
    root.userData.glbUrl = url;
    root.userData.parts = { modelRoot, glbModel, isFallback: false };
    return root;
  }

  // Clean stylized procedural fallback when .glb is not yet preloaded/available
  const h = targetH ?? 1.0;
  const bodyColor = spec?.color ?? 0x64748b;
  const accentColor = spec?.glowColor ?? 0xf59e0b;
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.45 });
  const heroMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.36, metalness: 0.55 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.32, metalness: 0.35 });

  const plinth = makeSolidMesh(THREE, new THREE.CylinderGeometry(0.32, 0.36, 0.08 * h, 16), baseMat, { name: "glb-fallback-base" });
  plinth.position.set(0, 0.04 * h, 0);
  const body = makeSolidMesh(THREE, new THREE.BoxGeometry(0.34, 0.68 * h, 0.22), heroMat, { name: "glb-fallback-body" });
  body.position.set(0, 0.44 * h, 0);
  const cap = makeSolidMesh(THREE, new THREE.SphereGeometry(0.16 * Math.min(1, h), 14, 10), accentMat, { name: "glb-fallback-cap" });
  cap.position.set(0, 0.86 * h, 0);
  modelRoot.add(plinth, body, cap);

  root.userData.glbSource = "procedural-fallback";
  root.userData.glbUrl = url;
  root.userData.parts = { modelRoot, glbModel: null, isFallback: true };
  return root;
}

/**
 * Build a procedural 3D mechanism group from `spec`.
 */
export function buildExplainerMechanism(THREE, spec = {}, opts = {}) {
  const type = String(spec?.type || "rotator").toLowerCase();
  if (!MECHANISM_TYPES.has(type)) {
    if (STORY_MECHANISM_SET.has(type)) {
    return getStoryMechanismFootprint(spec);
  }

  throw new Error(`Unsupported mechanism type: "${spec?.type}"`);
  }

  let group;
  if (type === "microwave_oven") group = buildMicrowaveOven(THREE, spec);
  else if (type === "cut_potato") group = buildCutPotato(THREE, spec);
  else if (type === "glb_hero") group = buildGlbHero(THREE, spec, opts);
  else if (type === "rotator" || type === "rotor_unit") group = buildRotator(THREE, spec);
  else if (type === "energy_wire" || type === "flow_conduit") group = buildEnergyWire(THREE, spec);
  else if (type === "bulb") group = buildBulb(THREE, spec);
  else if (type === "transformer_core") group = buildTransformerCore(THREE, spec);
  else if (type === "switch_cutaway") group = buildSwitchCutaway(THREE, spec);
  else if (type === "breaker_box") group = buildBreakerBox(THREE, spec);
  else if (type === "vessel_tank") group = buildVesselTank(THREE, spec);
  else if (type === "piston_pump") group = buildPistonPump(THREE, spec);
  else if (type === "process_box") group = buildProcessBox(THREE, spec);
  else if (STORY_MECHANISM_SET.has(type)) group = buildStoryMechanism(THREE, spec);
  else group = buildEmitterIndicator(THREE, spec);

  group.name = spec?.id ? `mechanism-${spec.id}` : `mechanism-${type}`;
  const pos = Array.isArray(spec?.pos) ? spec.pos : [0, 0, 0];
  const rot = Array.isArray(spec?.rot) ? spec.rot : [0, 0, 0];
  const baseScale = resolveBaseScale(spec?.scale);

  group.position.set(Number(pos[0] ?? 0), Number(pos[1] ?? 0), Number(pos[2] ?? 0));
  group.rotation.set(Number(rot[0] ?? 0), Number(rot[1] ?? 0), Number(rot[2] ?? 0));
  setNodeScale(group, baseScale[0], baseScale[1], baseScale[2]);

  group.userData = {
    ...group.userData,
    THREE,
    isMechanism: true,
    mechanismType: type,
    mechanismSpec: spec,
    baseScale,
  };

  // Initialize deterministic state at progress=0, t=0
  updateExplainerMechanism(group, spec, 0, 0);
  return group;
}

/**
 * Deterministically update a mechanism group at normalized shot `progress` [0..1] and time `t` (sec).
 */
export function updateExplainerMechanism(group, spec = null, progress = 0, t = 0, opts = {}) {
  if (!group) return;
  const s = spec || group.userData?.mechanismSpec || {};
  const type = String(s.type || group.userData?.mechanismType || "rotator").toLowerCase();
  const p = clamp01(progress);
  const time = Number.isFinite(Number(t)) ? Number(t) : 0;
  const parts = group.userData?.parts || {};
  const baseScale = group.userData?.baseScale || resolveBaseScale(s.scale);

  if (type === "microwave_oven" || type === "cut_potato") {
    updateFoodDemoMechanism(group, s, p);
    if (Array.isArray(s.posTo) && Array.isArray(s.pos)) {
      group.position.set(...[0, 1, 2].map(i => Number(s.pos[i] ?? 0) + (Number(s.posTo[i] ?? 0) - Number(s.pos[i] ?? 0)) * p));
    }
  }

  // Root-level popIn (when not handled purely by sub-parts)
  const popRange = resolvePopInRange(s, null);
  const isRotor = type === "rotator" || type === "rotor_unit";
  if (popRange && !isRotor && type !== "transformer_core") {
    const ps = evaluatePopInScale(p, popRange[0], popRange[1]);
    group.visible = ps > 0.001;
    setNodeScale(group, baseScale[0] * ps, baseScale[1] * ps, baseScale[2] * ps);
  } else {
    group.visible = true;
    setNodeScale(group, baseScale[0], baseScale[1], baseScale[2]);
  }

  if (isRotor) {
    // Staggered pop-in across stand, hub/spokes, rim, crank/attachments
    if (popRange) {
      const [pStart, pEnd] = popRange;
      const span = Math.max(0.01, pEnd - pStart);
      const standS = evaluatePopInScale(p, pStart, pStart + span * 0.38);
      const hubS = evaluatePopInScale(p, pStart + span * 0.15, pStart + span * 0.55);
      const rimS = evaluatePopInScale(p, pStart + span * 0.30, pStart + span * 0.75);
      const attS = evaluatePopInScale(p, pStart + span * 0.48, pEnd);

      if (parts.standGroup) {
        parts.standGroup.visible = standS > 0.001;
        setNodeScale(parts.standGroup, standS);
      }
      if (parts.hubGroup) {
        parts.hubGroup.visible = hubS > 0.001;
        setNodeScale(parts.hubGroup, hubS);
      }
      if (parts.spokesGroup) {
        parts.spokesGroup.visible = hubS > 0.001;
        setNodeScale(parts.spokesGroup, hubS);
      }
      if (parts.rimGroup) {
        parts.rimGroup.visible = rimS > 0.001;
        setNodeScale(parts.rimGroup, rimS);
      }
      if (parts.crankGroup) {
        parts.crankGroup.visible = attS > 0.001;
        setNodeScale(parts.crankGroup, attS);
      }
      if (parts.attachmentsGroup) {
        parts.attachmentsGroup.visible = attS > 0.001;
        setNodeScale(parts.attachmentsGroup, attS);
      }
      group.visible = standS > 0.001 || hubS > 0.001 || rimS > 0.001 || attS > 0.001;
    }

    const durationSec = Number(opts?.durationSec ?? s.durationSec ?? 3);
    const angle = evaluateRotatorAngle(p, s.rpm ?? 40, s.rpmTo ?? s.rpm ?? 40, durationSec);
    if (parts.rotorPivot) {
      parts.rotorPivot.rotation.z = -angle;
    }
    group.userData.rotatorAngle = angle;
    return;
  }

  if (type === "energy_wire" || type === "flow_conduit") {
    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const isBeforeActive = p < activeAt;
    const rawMode = s.highVoltage && !s.mode ? "high_voltage" : (s.mode || "flow");
    const effectiveMode = isBeforeActive ? "off" : rawMode;
    const ms = resolveWireModeStyle(effectiveMode, s.glowColor ?? null, s.medium ?? null);

    if (parts.wireMat) {
      setColorValue(parts.wireMat.emissive, ms.emissive);
      if (ms.mode === "overheat") {
        parts.wireMat.emissiveIntensity = 1.9 + 0.6 * (0.5 + 0.5 * Math.sin(time * 12));
      } else {
        parts.wireMat.emissiveIntensity = ms.wireEmissive;
      }
    }
    if (parts.sheathMat) {
      setColorValue(parts.sheathMat.color, ms.color);
      setColorValue(parts.sheathMat.emissive, ms.emissive);
      parts.sheathMat.emissiveIntensity = ms.active ? Math.max(1.6, ms.sheathEmissive) : 0;
      parts.sheathMat.opacity = ms.active ? (ms.sheathOpacity ?? 0.34) : 0;
    }
    if (parts.glowSheath) {
      parts.glowSheath.visible = ms.active;
    }

    const speed = Number.isFinite(Number(s.speed)) ? Number(s.speed) : 0.75;
    const nodes = parts.pulseNodes || [];
    const count = Math.max(1, nodes.length);
    const tempVec = parts.tempVec;

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      node.visible = ms.active;
      if (!ms.active || !parts.curve) continue;
      const u = wrap01(i / count + time * speed);
      const pt = parts.curve.getPointAt(u, tempVec);
      node.position.set(pt.x, pt.y, pt.z);
      const pulseScale = ms.mode === "high_voltage"
        ? 0.9 + 0.25 * Math.sin(time * 24 + i * 1.7)
        : 0.92 + 0.14 * Math.sin(time * 8 + i * 1.3);
      setNodeScale(node, pulseScale);
    }

    if (parts.pulseCoreMat) {
      setColorValue(parts.pulseCoreMat.color, ms.color);
      setColorValue(parts.pulseCoreMat.emissive, ms.emissive);
      parts.pulseCoreMat.emissiveIntensity = ms.active ? Math.max(1.8, ms.pulseEmissive) : 0;
    }
    if (parts.pulseHaloMat) {
      setColorValue(parts.pulseHaloMat.color, ms.color);
      setColorValue(parts.pulseHaloMat.emissive, ms.emissive);
      parts.pulseHaloMat.emissiveIntensity = ms.active ? Math.max(1.6, ms.pulseEmissive * 0.78) : 0;
    }
    group.userData.wireMode = ms.mode;
    group.userData.wireMedium = ms.medium;
    return;
  }

  if (type === "bulb" || (type === "emitter_indicator" && String(s.kind || "bulb").toLowerCase() === "bulb")) {
    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const rawState = s.state || "steady";
    const effectiveState = p < activeAt ? "off" : rawState;
    const intensity = evaluateBulbIntensity(effectiveState, p, time, s.blinkHz ?? 2);
    const lit = intensity > 0.02;

    if (parts.filamentMat) {
      parts.filamentMat.emissiveIntensity = lit ? 2.1 + 1.5 * intensity : 0;
    }
    if (parts.haloMat) {
      if (parts.hasSprite) {
        parts.haloMat.opacity = lit ? clamp(0.32 + 0.42 * intensity, 0, 0.9) : 0;
        setColorValue(parts.haloMat.color, 0xffe082);
        if (lit && typeof parts.haloMat.color?.multiplyScalar === "function") {
          parts.haloMat.color.multiplyScalar(1.4 + 0.65 * clamp(intensity, 0, 1.8));
        }
      } else {
        parts.haloMat.emissiveIntensity = lit ? 1.9 + 1.2 * intensity : 0;
        parts.haloMat.opacity = lit ? clamp(0.24 + 0.36 * intensity, 0, 0.8) : 0;
      }
    }
    if (parts.outerHaloMat) {
      if (parts.hasSprite) {
        parts.outerHaloMat.opacity = lit ? clamp(0.18 + 0.28 * intensity, 0, 0.6) : 0;
        setColorValue(parts.outerHaloMat.color, parts.baseGlowHex ?? 0xffb82e);
        if (lit && typeof parts.outerHaloMat.color?.multiplyScalar === "function") {
          parts.outerHaloMat.color.multiplyScalar(1.15 + 0.45 * clamp(intensity, 0, 1.8));
        }
      } else {
        parts.outerHaloMat.emissiveIntensity = lit ? 1.65 + 0.9 * intensity : 0;
        parts.outerHaloMat.opacity = lit ? clamp(0.14 + 0.2 * intensity, 0, 0.5) : 0;
      }
    }
    if (parts.halo) {
      parts.halo.visible = lit;
      const hs = (parts.hasSprite ? 0.72 : 1) * (0.88 + 0.28 * clamp(intensity, 0, 1.8));
      setNodeScale(parts.halo, hs, hs, parts.hasSprite ? 1 : hs);
    }
    if (parts.outerHalo) {
      parts.outerHalo.visible = lit;
      const os = (parts.hasSprite ? 1.45 : 1) * (0.92 + 0.32 * clamp(intensity, 0, 1.8));
      setNodeScale(parts.outerHalo, os, os, parts.hasSprite ? 1 : os);
    }
    if (parts.glassMat) {
      parts.glassMat.emissiveIntensity = lit ? 0.3 + 0.55 * intensity : 0;
      if (effectiveState === "blow" && !lit && p >= 0.72) {
        setColorValue(parts.glassMat.color, 0x475569);
        parts.glassMat.opacity = 0.72;
      } else {
        setColorValue(parts.glassMat.color, s.color ?? 0xfff8e7);
        parts.glassMat.opacity = 0.56;
      }
    }
    if (parts.pointLight) {
      parts.pointLight.intensity = lit ? 2.4 * intensity : 0;
    }
    group.userData.bulbIntensity = intensity;
    return;
  }

  if (type === "transformer_core") {
    if (popRange) {
      const [pStart, pEnd] = popRange;
      const span = Math.max(0.01, pEnd - pStart);
      const coreS = evaluatePopInScale(p, pStart, pStart + span * 0.35);
      if (parts.baseGroup) {
        parts.baseGroup.visible = coreS > 0.001;
        setNodeScale(parts.baseGroup, coreS);
      }
      if (parts.coreGroup) {
        parts.coreGroup.visible = coreS > 0.001;
        setNodeScale(parts.coreGroup, coreS);
      }

      const pTurns = parts.primaryNodes || [];
      for (let i = 0; i < pTurns.length; i++) {
        const subS = pStart + span * (0.25 + 0.35 * (i / Math.max(1, pTurns.length)));
        const subE = Math.min(pEnd, subS + span * 0.22);
        const ts = evaluatePopInScale(p, subS, subE);
        pTurns[i].visible = ts > 0.001;
        setNodeScale(pTurns[i], ts);
      }
      const sTurns = parts.secondaryNodes || [];
      for (let i = 0; i < sTurns.length; i++) {
        const subS = pStart + span * (0.45 + 0.38 * (i / Math.max(1, sTurns.length)));
        const subE = Math.min(pEnd, subS + span * 0.2);
        const ts = evaluatePopInScale(p, subS, subE);
        sTurns[i].visible = ts > 0.001;
        setNodeScale(sTurns[i], ts);
      }
    }

    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const energized = p >= activeAt;
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    if (parts.primaryMat) {
      parts.primaryMat.emissiveIntensity = energized ? 1.75 + 0.45 * pulse : 0.1;
    }
    if (parts.secondaryMat) {
      parts.secondaryMat.emissiveIntensity = energized ? 2.15 + 0.7 * (1 - pulse * 0.4) : 0.1;
    }
    if (parts.primaryHalo) parts.primaryHalo.visible = energized;
    if (parts.secondaryHalo) parts.secondaryHalo.visible = energized;
    group.userData.transformerEnergized = energized;
    return;
  }

  if (type === "switch_cutaway") {
    const closedFactor = evaluateSwitchClosedFactor(p, s.closedAt, s.openAt);
    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const closed = closedFactor >= 0.85 && p >= activeAt;

    if (parts.leverPivot) {
      // 0 = swung forward/open (+0.95 rad around Y? No, swing out toward +Z or up around Z:
      // around Z: 0 = horizontal closed bridging left->right, +1.05 rad = swung upward open!)
      parts.leverPivot.rotation.z = (1 - closedFactor) * 1.05;
    }
    if (parts.rightBusMat) {
      parts.rightBusMat.emissiveIntensity = closed ? 1.9 : 0;
    }
    if (parts.contactGlow) {
      parts.contactGlow.visible = closed;
      if (closed) {
        setNodeScale(parts.contactGlow, 0.9 + 0.25 * Math.sin(time * 16));
      }
    }
    group.userData.closedFactor = closedFactor;
    return;
  }

  if (type === "breaker_box") {
    const hasTrip = s.tripAt !== undefined && s.tripAt !== null && Number.isFinite(Number(s.tripAt));
    const tripAt = hasTrip ? clamp01(s.tripAt) : null;
    const tripped = hasTrip && p >= tripAt;
    const flipFactor = hasTrip ? smoothstep01((p - (tripAt - 0.03)) / 0.05) : 0;

    if (parts.mainBreakerPivot) {
      // ON = angled up (-0.38 rad), Tripped/OFF = snapped down (+0.52 rad)
      parts.mainBreakerPivot.rotation.x = -0.38 + flipFactor * 0.9;
    }
    for (const [idx, tp] of (parts.togglePivots || []).entries()) {
      tp.rotation.x = tripped ? 0.35 : -0.3 + idx * 0.02;
    }

    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const powered = !tripped && p >= activeAt;
    if (parts.greenStripMat) parts.greenStripMat.emissiveIntensity = powered ? 2.05 : 0.05;
    if (parts.redStripMat) parts.redStripMat.emissiveIntensity = tripped ? 2.45 : 0.05;
    if (parts.greenHalo) parts.greenHalo.visible = powered;
    if (parts.redHalo) parts.redHalo.visible = tripped;
    group.userData.tripped = tripped;
    return;
  }

  if (type === "vessel_tank") {
    const fillFrom = clamp01(s.fillFrom ?? 0.2);
    const fillTo = clamp01(s.fillTo ?? 0.85);
    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const interp = p < activeAt ? 0 : smoothstep01((p - activeAt) / Math.max(0.05, 1 - activeAt));
    const level = clamp(fillFrom + (fillTo - fillFrom) * interp, 0.02, 1);
    if (parts.liquidPivot) {
      parts.liquidPivot.visible = level > 0.01;
      setNodeScale(parts.liquidPivot, 1, level, 1);
    }
    if (parts.meniscus) {
      parts.meniscus.visible = level > 0.01;
      parts.meniscus.position.y = (parts.baseY ?? 0.1) + (parts.fillMaxH ?? 0.88) * level;
    }
    if (parts.liquidMat) {
      parts.liquidMat.emissiveIntensity = 1.65 + 0.25 * Math.sin(time * 4);
    }
    group.userData.fillLevel = +level.toFixed(4);
    return;
  }

  if (type === "piston_pump") {
    const strokeHz = Math.max(0.1, Number.isFinite(Number(s.strokeHz)) ? Number(s.strokeHz) : 1.2);
    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const active = p >= activeAt;
    const phase = active ? Math.sin(time * strokeHz * Math.PI * 2) : -1;
    const pistonY = 0.46 + phase * 0.16;
    if (parts.pistonGroup) {
      parts.pistonGroup.position.y = pistonY;
    }

    const hasValveAt = s.valveOpenAt !== undefined && s.valveOpenAt !== null && Number.isFinite(Number(s.valveOpenAt));
    const valveOpen = hasValveAt ? p >= clamp01(s.valveOpenAt) : (active && phase > 0);
    if (parts.valvePivot) {
      parts.valvePivot.rotation.z = valveOpen ? 0.65 : 0;
    }
    if (parts.chamberGlow) {
      parts.chamberGlow.visible = active && (phase > -0.2 || valveOpen);
      setNodeScale(parts.chamberGlow, 1, 0.7 + 0.4 * Math.max(0, phase), 1);
    }
    group.userData.pistonY = +pistonY.toFixed(4);
    group.userData.valveOpen = valveOpen;
    return;
  }

  if (type === "process_box") {
    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const rawState = String(s.state || "active").toLowerCase();
    const effectiveState = p < activeAt ? "idle" : rawState;

    const spinRate = effectiveState === "overload" ? 7.5 : effectiveState === "active" ? 3.2 : 0.4;
    if (parts.innerCore) {
      parts.innerCore.rotation.z = -time * spinRate;
    }
    const statusHex = effectiveState === "overload" ? 0xff3b00 : effectiveState === "active" ? 0x22c55e : 0x94a3b8;
    const statusIntensity = effectiveState === "overload"
      ? 2.4 + 0.6 * Math.sin(time * 16)
      : effectiveState === "active"
        ? 2.05
        : 0.35;

    if (parts.statusMat) {
      setColorValue(parts.statusMat.color, statusHex);
      setColorValue(parts.statusMat.emissive, statusHex);
      parts.statusMat.emissiveIntensity = statusIntensity;
    }
    if (parts.statusHaloMat) {
      setColorValue(parts.statusHaloMat.color, statusHex);
      setColorValue(parts.statusHaloMat.emissive, statusHex);
      parts.statusHaloMat.emissiveIntensity = effectiveState === "idle" ? 0 : Math.max(1.6, statusIntensity);
    }
    if (parts.statusHalo) {
      parts.statusHalo.visible = effectiveState !== "idle";
    }
    if (parts.coreMat) {
      parts.coreMat.emissiveIntensity = effectiveState === "idle" ? 0.3 : 1.9 + 0.4 * Math.sin(time * 8);
    }
    group.userData.processState = effectiveState;
    return;
  }

  if (type === "emitter_indicator") {
    const activeAt = s.activeAt !== undefined ? clamp01(s.activeAt) : 0;
    const rawState = s.state || "steady";
    const effectiveState = p < activeAt ? "off" : rawState;
    const intensity = evaluateBulbIntensity(effectiveState, p, time, s.blinkHz ?? 2);
    const lit = intensity > 0.02;

    if (parts.coreMat) {
      parts.coreMat.emissiveIntensity = lit ? 2.0 + 1.1 * intensity : 0;
    }
    if (parts.haloSprite) {
      const sp = parts.haloSprite;
      sp.node.visible = lit;
      sp.mat.opacity = lit ? clamp(0.32 + 0.44 * intensity, 0, 0.9) : 0;
      const sc = sp.baseScale * (0.85 + 0.3 * clamp(intensity, 0, 1.8));
      setNodeScale(sp.node, sc, sc, sp.hasSprite ? 1 : sc);
    }
    if (parts.kind === "flame") {
      const flicker = 0.88 + 0.2 * Math.sin(time * 18) + 0.1 * Math.cos(time * 29);
      for (const wn of parts.waveNodes || []) {
        wn.visible = lit;
        setNodeScale(wn, flicker, flicker * (0.95 + 0.2 * intensity), flicker);
      }
    } else {
      const nodes = parts.waveNodes || [];
      const mats = parts.waveMats || [];
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].visible = lit;
        if (!lit) continue;
        const phase = wrap01(time * 1.1 + i / Math.max(1, nodes.length));
        const sc = 0.75 + phase * 1.45;
        setNodeScale(nodes[i], sc, sc, sc);
        if (mats[i]) {
          mats[i].opacity = +(0.75 * (1 - phase) * clamp(intensity, 0, 1.2)).toFixed(4);
          mats[i].emissiveIntensity = 1.7 + (1 - phase) * 1.2;
        }
      }
    }
    if (parts.pointLight) {
      parts.pointLight.intensity = lit ? 1.8 * intensity : 0;
    }
    group.userData.emitterIntensity = intensity;
    return;
  }

  if (type === "glb_hero") {
    if (Array.isArray(s.posTo) && Array.isArray(s.pos)) {
      group.position.set(
        Number(s.pos[0] ?? 0) + (Number(s.posTo[0] ?? 0) - Number(s.pos[0] ?? 0)) * p,
        Number(s.pos[1] ?? 0) + (Number(s.posTo[1] ?? 0) - Number(s.pos[1] ?? 0)) * p,
        Number(s.pos[2] ?? 0) + (Number(s.posTo[2] ?? 0) - Number(s.pos[2] ?? 0)) * p
      );
    }
    const targetNode = parts.modelRoot || group;
    if (s.motion && s.motion !== "none") {
      group.userData.fourBeat = applyFourBeatMotion(targetNode, s.motion, p, time, { amplitude: s.amplitude });
    } else if (targetNode.userData?._fourBeatBase) {
      group.userData.fourBeat = applyFourBeatMotion(targetNode, "none", p, time);
    }
    const threeRef = opts?.THREE || group.userData?.THREE;
    const animHost = parts.glbModel?.userData?.animations?.length
      ? parts.glbModel
      : group.userData?.animations?.length
        ? group
        : null;
    if (animHost && threeRef) {
      group.userData.glbAnimationActive = updateGlbAnimation(animHost, threeRef, time, s.clip || null);
    }
    return;
  }

  if (STORY_MECHANISM_SET.has(type)) {
    updateStoryMechanism(group, s, p, time);
  }
}
