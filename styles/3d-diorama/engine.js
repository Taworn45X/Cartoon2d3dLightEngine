/**
 * 3D Diorama Style Engine (Three.js + Asset Catalog + Forma GLB).
 * Implements the Host Contract:
 *   - init(root, storyboard, timing, opts)
 *   - seek(t, shot, ctx)       [pure function of t]
 *   - getSubjectBounds()       [returns [{ id, x, y, w, h }] in 1080x1920]
 *   - getActiveState()         [diagnostic snapshot for QA/tests]
 */

import {
  STAGE_CONFIGS,
  NOINK_LAYER,
  CUTOUT_INK_LAYER,
  buildStageGeometry,
  createAtmosphereRig,
  updateAtmosphere,
  evaluateCameraRail,
  interpolateCameraGlide,
  getMoodPostGrade,
} from "./stages.js";
import { createPostPipeline } from "../2din3dland/postPipeline.js";
import { applyTwoToneWorldShader, updateTwoToneUniforms } from "../2din3dland/toonShade.js";
import {
  resolvePropGlbUrl,
  preloadPropGlb,
  clearPropGlbCache,
} from "../2din3dland/glbProps.js";
import {
  preloadSvgPropResolved,
  buildSvgPropBillboard,
  updateSvgBillboardFacing,
  clearSvgPropCache,
} from "../2din3dland/svgPropBillboard.js";
import { buildPresetProp, animateCharacterPose } from "./props3d.js";
import { buildExplainerMechanism, updateExplainerMechanism } from "./explainer-props.js";
import {
  resolveActorIkTarget,
  solveTwoBoneArmIK,
  solveTorsoLocalReachIK,
  applyArmIkToRig3D,
} from "./character-ik.js";
import {
  buildCharacter3D,
  buildHandProp,
  characterCacheStats,
  preloadHairGlb,
  preloadHandPropGlb,
  clearHairGlbCache,
} from "./character3d.js";
import { enhanceGroupMaterials } from "./textures3d.js";
import { getForegroundEdge } from "../camera-effects.js";
import {
  evaluateShotInteractions,
  buildShotEndSnapshot,
  getActorHoldHand,
  resolveShotInputs,
  normalizeActorSteps,
  computeTransferReachWeight,
} from "./interactions.js";
import {
  indexCatalog,
  resolveCharacterLook,
  resolvePlacement,
} from "../../core/assets/catalog-resolver.mjs";
import { applyExplainerLayout } from "../../core/spatial/explainer-layout.mjs";

const LOCAL_THREE_URL = "/node_modules/three/build/three.module.js";
const LOCAL_GLTF_LOADER_URL = "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
const DEFAULT_THREE_URL = "https://esm.sh/three@0.170.0";
const DEFAULT_GLTF_LOADER_URL = "https://esm.sh/three@0.170.0/examples/jsm/loaders/GLTFLoader.js";

let THREE = null;
let renderer = null;
let scene = null;
let environmentTarget = null;
let shadowGeometry = null;
let shadowMaterial = null;

function initContactShadows() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(0,0,0,.46)");
  gradient.addColorStop(0.48, "rgba(0,0,0,.23)");
  gradient.addColorStop(1, "transparent");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  shadowMaterial = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
  });
}

function addContactShadow(object, isCharacter) {
  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty() || (!isCharacter && bounds.min.y > 0.12)) return;
  const size = bounds.getSize(new THREE.Vector3());
  const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
  shadow.name = "contact-shadow";
  if (isToonExplainer) {
    shadow.userData.noInk = true;
    shadow.layers?.set?.(NOINK_LAYER);
  }
  shadow.scale.set(isCharacter ? 0.80 : size.x * 1.25, 1, isCharacter ? 0.54 : size.z * 1.25);
  shadow.position.set(isCharacter ? 0 : (bounds.min.x + bounds.max.x) / 2, 0.012,
    isCharacter ? 0.03 : (bounds.min.z + bounds.max.z) / 2);
  object.add(shadow);
}
let camera = null;
let atmosphereRig = null;
let stagesRoot = null;
let stageMap = new Map();
let activeStage = null;
let subjectRoot = null;
let activeObjects = [];
let loadedAssets = new Map();
let catalog = null;
let activeShotId = null;
let lastInteractionSnapshot = null;
let viewportWidth = 1080;
let viewportHeight = 1920;
let defaultMoodName = "calm";
let defaultLightingName = null;
let storyboardSeed = 1;
let storyboardHasCastOrSpeakers = false;
let speechEnvelope = null;
let speechEnvelopeFps = 30;
let gradeOverlay = null;
let speedLinesOverlay = null;
let foregroundOverlay = null;
let isToonExplainer = false;
let loopMode = false;
let postPipeline = null;
let isDraftMode = false;
let enableBloomMode = true;
let twoToneWorldMaterials = new Set();
let lastTwoToneKey = null;
let activeBaseDir = "";
let activeAssetRoot = "";

function isNodeOnLayer(node, layer) {
  const layers = node?.layers;
  if (!layers) return layer === 0;
  if (typeof layers.isEnabled === "function") return layers.isEnabled(layer);
  if (typeof layers.mask === "number") return (layers.mask & (1 << layer)) !== 0;
  return layer === 0;
}

function classifyCutoutInkRecursive(node) {
  if (!node) return false;
  let found = false;
  if (node.isMesh && node.material && !node.userData?.noInk && !node.isLight) {
    const onNoInk = Boolean(node.layers) && isNodeOnLayer(node, NOINK_LAYER);
    const onLayer0 = !node.layers || isNodeOnLayer(node, 0);
    const alreadyCutout = Boolean(node.layers) && isNodeOnLayer(node, CUTOUT_INK_LAYER);
    if (!onNoInk && (onLayer0 || alreadyCutout)) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const isCutout = mats.some(
        (mat) => mat && Number(mat.alphaTest) > 0 && Boolean(mat.map || mat.alphaMap)
      );
      if (isCutout) {
        node.layers?.set?.(CUTOUT_INK_LAYER);
        found = true;
      }
    }
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      if (classifyCutoutInkRecursive(child)) found = true;
    }
  }
  return found;
}

function applyNoInkLayerRecursive(node, force = false) {
  if (!node) return;
  const name = typeof node.name === "string" ? node.name : "";
  const markSelf =
    force ||
    Boolean(node.userData?.noInk) ||
    name === "wide-horizon-skirt" ||
    name === "vfx-group" ||
    name === "contact-shadow" ||
    name === "sky-dome" ||
    name === "atmosphere-sun-glow" ||
    name === "atmosphere-clouds" ||
    name === "atmosphere-rain-streaks" ||
    name === "foot-dust" ||
    name.startsWith("cast-aura-") ||
    name.startsWith("atmosphere-particles") ||
    Boolean(node.isPoints || node.isSprite || node.isLine || node.isLineSegments);

  let matNoInk = false;
  if (node.isMesh && node.material) {
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    matNoInk = mats.some(
      (m) =>
        Boolean(m?.userData?.noInk) ||
        (Boolean(m?.transparent) && m?.depthWrite === false && !(Number(m?.alphaTest) > 0))
    );
  }

  const isNoInk = markSelf || matNoInk;
  if (isNoInk) {
    node.userData = node.userData || {};
    node.userData.noInk = true;
    if (!node.isLight) {
      node.layers?.set?.(NOINK_LAYER);
    }
  }

  if (Array.isArray(node.children)) {
    const cascade = force || Boolean(node.userData?.noInk);
    for (const child of node.children) {
      applyNoInkLayerRecursive(child, cascade);
    }
  }
}

function getLocalZThickness(mesh) {
  const geo = mesh?.geometry;
  if (!geo) return Infinity;
  if (!geo.boundingBox && typeof geo.computeBoundingBox === "function") {
    geo.computeBoundingBox();
  }
  const bb = geo.boundingBox;
  if (!bb) return Infinity;
  const sz = Math.abs(Number(mesh.scale?.z ?? 1));
  return Math.abs(bb.max.z - bb.min.z) * sz;
}

function applyCharacterDetailNoInk(characterObj) {
  const rig = characterObj?.userData?.rig;
  if (!rig) return;

  for (const eye of rig.eyes || []) {
    applyNoInkLayerRecursive(eye, true);
  }
  for (const brow of rig.brows || []) {
    applyNoInkLayerRecursive(brow, true);
  }
  if (rig.mouth) {
    applyNoInkLayerRecursive(rig.mouth, true);
  }
  if (rig.head && Array.isArray(rig.head.children)) {
    for (const child of rig.head.children) {
      if (child.name === "face-decal") {
        applyNoInkLayerRecursive(child, true);
        continue;
      }
      if (!child.isMesh) continue;
      // Front-face facial details (nose, blush cheeks, mustache, glasses) sit at z >= 0.14, y in [-0.12, 0.06]
      // while the head shell/neck sit at z=0, hair at y>=0.11, and caps at y>=0.17.
      if (child.position.z >= 0.14 && child.position.y >= -0.12 && child.position.y <= 0.06) {
        applyNoInkLayerRecursive(child, true);
      }
    }
  }
  if (rig.torso && Array.isArray(rig.torso.children)) {
    for (let i = 1; i < rig.torso.children.length; i++) {
      const child = rig.torso.children[i];
      if (!child.isMesh) continue;
      // Thin chest/back decals (pockets, buttons, ties, badges, buckles, tattoos)
      if (Math.abs(child.position.z) >= 0.09 && getLocalZThickness(child) <= 0.06) {
        applyNoInkLayerRecursive(child, true);
      }
    }
  }
}

function applyTwoToneToSubtree(node, opts = {}) {
  if (!node || !THREE) return;
  const includeNoInk = Boolean(opts.includeNoInk);
  if (node.name === "vfx-group" || node.name === "contact-shadow") {
    return;
  }
  if (!includeNoInk && node.userData?.noInk) {
    return;
  }
  if (node.isMesh && !node.isPoints && !node.isLineSegments && !node.isLine && !node.isSprite) {
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    const shaderOpts = {
      THREE,
      lighting: opts.lighting ?? defaultLightingName,
      mood: opts.mood ?? defaultMoodName,
    };
    for (const mat of mats) {
      if (!mat) continue;
      if (mat.isShaderMaterial || mat.isRawShaderMaterial || mat.userData?.cardShadeUniforms) continue;
      if (!mat.isMeshStandardMaterial && !mat.isMeshLambertMaterial && !mat.isMeshPhongMaterial) continue;
      applyTwoToneWorldShader(mat, shaderOpts);
      if (mat.userData?.twoToneUniforms) {
        twoToneWorldMaterials.add(mat);
      }
    }
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      applyTwoToneToSubtree(child, opts);
    }
  }
}

/* ===========================
 *  DETERMINISTIC 3D SHOT VFX
 * =========================== */
const vfxGeometries = new Set();
const vfxMaterials = new Set();
const vfxTextures = new Set();
let sharedVfxResources = null;

function trackVfxGeo(geo) {
  vfxGeometries.add(geo);
  return geo;
}

function trackVfxMat(mat) {
  vfxMaterials.add(mat);
  return mat;
}

function trackVfxTex(tex) {
  if (tex) vfxTextures.add(tex);
  return tex;
}

function buildYantRuneTexture() {
  if (typeof document === "undefined") return null;
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Warm golden outer aura
  const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 246);
  glow.addColorStop(0, "rgba(254, 240, 138, 0.55)");
  glow.addColorStop(0.42, "rgba(251, 191, 36, 0.24)");
  glow.addColorStop(0.82, "rgba(251, 146, 60, 0.12)");
  glow.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const ring = (r, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  };

  ring(236, "rgba(253, 224, 71, 0.9)", 3);
  ring(222, "rgba(250, 204, 21, 0.95)", 5);
  ring(190, "rgba(56, 189, 248, 0.85)", 3);
  ring(144, "rgba(253, 224, 71, 0.85)", 3);
  ring(90, "rgba(254, 240, 138, 0.95)", 3.5);

  // Thai Yant Paet Thit (8-pointed sacred star squares)
  for (const rot of [0, Math.PI / 4]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const side = 190 * Math.SQRT2;
    ctx.strokeStyle = "rgba(253, 224, 71, 0.92)";
    ctx.lineWidth = 4;
    ctx.strokeRect(-side / 2, -side / 2, side, side);
    ctx.strokeStyle = "rgba(251, 146, 60, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(-side / 2 + 8, -side / 2 + 8, side - 16, side - 16);
    ctx.restore();
  }

  // 8-petal sacred lotus ring
  ctx.strokeStyle = "rgba(254, 240, 138, 0.92)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -90);
    ctx.quadraticCurveTo(28, -118, 0, -144);
    ctx.quadraticCurveTo(-28, -118, 0, -90);
    ctx.stroke();
    ctx.restore();
  }

  // 16 outer sacred ticks + triple-dot Yant marks
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? "rgba(254, 240, 138, 0.98)" : "rgba(56, 189, 248, 0.9)";
    if (i % 2 === 0) {
      ctx.beginPath();
      ctx.arc(0, -206, 4.5, 0, Math.PI * 2);
      ctx.arc(-9, -203, 2.5, 0, Math.PI * 2);
      ctx.arc(9, -203, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-2, -214, 4, 16);
    }
    ctx.restore();
  }

  // Central Unalom spiral + sacred upward finial
  ctx.strokeStyle = "rgba(254, 249, 195, 0.98)";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let t = 0; t <= Math.PI * 3.5; t += 0.15) {
    const r = 4 + t * 2.5;
    const x = cx + Math.cos(t) * r;
    const y = cy + 16 + Math.sin(t) * r;
    if (t === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineTo(cx - 10, cy - 18);
  ctx.lineTo(cx + 10, cy - 32);
  ctx.lineTo(cx - 8, cy - 46);
  ctx.lineTo(cx, cy - 66);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getSharedVfxResources() {
  if (sharedVfxResources || !THREE) return sharedVfxResources;
  sharedVfxResources = {
    puddleGeo: trackVfxGeo(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2)),
    puddleRingGeo: trackVfxGeo(new THREE.RingGeometry(0.42, 0.5, 24).rotateX(-Math.PI / 2)),
    dropletGeo: trackVfxGeo(new THREE.SphereGeometry(0.032, 8, 8)),
    projectileGeo: trackVfxGeo(new THREE.DodecahedronGeometry(0.09, 0)),
    trailRingGeo: trackVfxGeo(new THREE.TorusGeometry(0.095, 0.015, 6, 14)),
    trailNodeGeo: trackVfxGeo(new THREE.SphereGeometry(0.055, 8, 8)),
    impactFlashGeo: trackVfxGeo(new THREE.SphereGeometry(0.14, 12, 10)),
    impactRingGeo: trackVfxGeo(new THREE.RingGeometry(0.14, 0.24, 20)),
    shockwaveRingGeo: trackVfxGeo(new THREE.RingGeometry(0.24, 0.36, 28)),
    groundShockRingGeo: trackVfxGeo(new THREE.RingGeometry(0.26, 0.38, 28).rotateX(-Math.PI / 2)),
    sparkCoreGeo: trackVfxGeo(new THREE.OctahedronGeometry(0.11, 0)),
    sparkRayGeo: trackVfxGeo(new THREE.BoxGeometry(0.018, 0.018, 0.24)),
    sparkFlareGeo: trackVfxGeo(new THREE.PlaneGeometry(0.48, 0.075)),
    slashArcGeo: trackVfxGeo(new THREE.RingGeometry(0.32, 0.54, 24, 1, -Math.PI * 0.42, Math.PI * 0.84)),
    yantPlaneGeo: trackVfxGeo(new THREE.PlaneGeometry(1.38, 1.38)),
    yantRingGeo: trackVfxGeo(new THREE.RingGeometry(0.62, 0.68, 32)),
    orbCoreGeo: trackVfxGeo(new THREE.SphereGeometry(0.105, 14, 12)),
    orbAuraGeo: trackVfxGeo(new THREE.SphereGeometry(0.17, 14, 12)),
    beamGeo: trackVfxGeo(new THREE.CylinderGeometry(0.022, 0.032, 1, 10).rotateX(Math.PI / 2)),
    beamAuraGeo: trackVfxGeo(new THREE.CylinderGeometry(0.068, 0.095, 1, 12).rotateX(Math.PI / 2)),
    yantTexture: trackVfxTex(buildYantRuneTexture()),
  };
  return sharedVfxResources;
}

function disposeVfxResources() {
  for (const g of vfxGeometries) g.dispose?.();
  for (const m of vfxMaterials) m.dispose?.();
  for (const tex of vfxTextures) tex.dispose?.();
  vfxGeometries.clear();
  vfxMaterials.clear();
  vfxTextures.clear();
  sharedVfxResources = null;
}

function getOrCreateVfxEntry(vfxGroup, vfxPool, key, buildFn) {
  if (vfxPool.has(key)) return vfxPool.get(key);
  const entry = buildFn(getSharedVfxResources());
  entry.group.visible = false;
  if (isToonExplainer) {
    applyNoInkLayerRecursive(entry.group, true);
  }
  vfxGroup.add(entry.group);
  vfxPool.set(key, entry);
  return entry;
}

function getSpillColorHex(itemType) {
  if (itemType === "coffee_cup") return 0x3b2114;
  if (itemType === "bottle_beer") return 0xd97706;
  if (itemType === "bottle_liquor") return 0x92400e;
  return 0x38bdf8;
}

function resolveVfxTargetPos(targetId, targetPos, actorState, item, solved, fallbackDist) {
  if (targetId) {
    if (solved.actorStates.has(targetId)) {
      const ta = solved.actorStates.get(targetId);
      return [ta.x, ta.y + 0.95, ta.z];
    }
    if (item.propPlacements.has(targetId)) {
      const pr = item.propPlacements.get(targetId);
      return [pr.x, pr.y + 0.7, pr.z];
    }
    if (solved.itemStates.has(targetId)) {
      const it = solved.itemStates.get(targetId);
      return [it.restPos[0], it.restPos[1] + 0.1, it.restPos[2]];
    }
  }
  if (Array.isArray(targetPos)) {
    return [Number(targetPos[0]), Math.max(0.12, Number(targetPos[1] ?? 0)), Number(targetPos[2])];
  }
  const yaw = actorState.rotationY || 0;
  return [
    actorState.x + Math.sin(yaw) * fallbackDist,
    actorState.y + 0.95,
    actorState.z + Math.cos(yaw) * fallbackDist,
  ];
}

function updateShotVfx(item, solved, progress, t, shot = null) {
  if (!item?.vfxGroup || !item?.vfxPool || !THREE) return;
  for (const entry of item.vfxPool.values()) {
    entry.group.visible = false;
  }

  const effectiveShot = shot || item.shot;

  // 1. drop_spill: cup falls & tumbles from hand (0.15..0.44), lands/tips on floor, puddle & splash burst (0.42..0.92)
  for (const [actorId, base] of item.actorBasePlacements.entries()) {
    const steps = normalizeActorSteps(base.actor, base);
    steps.forEach((st, si) => {
      if (st.type !== "drop_spill" || progress < st.start) return;
      const dur = Math.max(0.001, st.end - st.start);
      const stepU = progress > st.end ? 1 : Math.min(1, Math.max(0, (progress - st.start) / dur));
      if (stepU < 0.15) return;

      // Lock world-space impact coordinates at impactProgress so later actor motion/knockback never slides the puddle or cup
      item.dropSpillAnchors = item.dropSpillAnchors || new Map();
      const anchorKey = `${item.shotId}:${actorId}:${si}`;
      let anchor = item.dropSpillAnchors.get(anchorKey);
      if (!anchor) {
        const impactProgress = Math.min(st.end, st.start + dur * 0.44);
        const impactSolved = evaluateShotInteractions(
          effectiveShot,
          item.propPlacements,
          item.actorBasePlacements,
          impactProgress,
          item.carryOver || null
        );
        const impactActor = impactSolved.actorStates.get(actorId);
        const yaw = impactActor ? impactActor.rotationY : (base.rotationY || 0);
        const ax = impactActor ? impactActor.x : base.x;
        const ay = impactActor ? impactActor.y : (base.y || 0);
        const az = impactActor ? impactActor.z : base.z;
        const handSide = getActorHoldHand(base?.actor, ax) === "left" ? -1 : 1;
        const sc = base?.scale ?? 1;
        const hScale = (base?.height ?? 1) * sc;
        const startX = ax + Math.cos(yaw) * (handSide * 0.24 * sc) + Math.sin(yaw) * 0.3;
        const startY = ay + 0.92 * hScale;
        const startZ = az - Math.sin(yaw) * (handSide * 0.24 * sc) + Math.cos(yaw) * 0.3;

        let px = ax + Math.sin(yaw) * 0.36;
        let pz = az + Math.cos(yaw) * 0.36;
        let itemType = base.actor?.hold || st.object;
        if (st.object) {
          const landProgress = Math.min(st.end, st.start + dur * 0.65);
          const landSolved = landProgress === impactProgress
            ? impactSolved
            : evaluateShotInteractions(
                effectiveShot,
                item.propPlacements,
                item.actorBasePlacements,
                landProgress,
                item.carryOver || null
              );
          const landItem = landSolved.itemStates.get(st.object);
          if (landItem) {
            px = landItem.restPos[0];
            pz = landItem.restPos[2];
            itemType = landItem.type || itemType;
          }
        }
        const landX = px + Math.cos(yaw) * 0.24 + Math.sin(yaw) * 0.14;
        const landZ = pz - Math.sin(yaw) * 0.24 + Math.cos(yaw) * 0.14;
        anchor = { yaw, startX, startY, startZ, px, pz, landX, landZ, itemType };
        item.dropSpillAnchors.set(anchorKey, anchor);
      }

      const itState = st.object ? solved.itemStates.get(st.object) : null;
      const { yaw, startX, startY, startZ, px, pz, landX, landZ, itemType } = anchor;
      const colorHex = getSpillColorHex(itemType);

      const entry = getOrCreateVfxEntry(item.vfxGroup, item.vfxPool, `drop:${actorId}:${si}`, (res) => {
        const g = new THREE.Group();
        const puddleMat = trackVfxMat(new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.14,
          metalness: 0.08,
          emissive: colorHex,
          emissiveIntensity: 0.04,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }));
        const puddleGroup = new THREE.Group();
        const lobes = [
          { x: 0, z: 0, sx: 1.0, sz: 0.84, ry: 0.2 },
          { x: 0.22, z: 0.1, sx: 0.66, sz: 0.54, ry: 0.7 },
          { x: -0.2, z: 0.14, sx: 0.58, sz: 0.68, ry: -0.5 },
          { x: 0.06, z: -0.2, sx: 0.52, sz: 0.44, ry: 1.1 },
        ];
        for (const l of lobes) {
          const disc = new THREE.Mesh(res.puddleGeo, puddleMat);
          disc.position.set(l.x, 0, l.z);
          disc.scale.set(l.sx, 1, l.sz);
          disc.rotation.y = l.ry;
          puddleGroup.add(disc);
        }
        puddleGroup.position.set(0, 0.015, 0);

        const ringMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }));
        const ring = new THREE.Mesh(res.puddleRingGeo, ringMat);
        ring.position.set(0, 0.017, 0);

        const dropMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }));
        const droplets = [];
        for (let i = 0; i < 12; i++) {
          const d = new THREE.Mesh(res.dropletGeo, dropMat);
          droplets.push(d);
          g.add(d);
        }
        const cupProp = buildHandProp(THREE, itemType === "coffee_cup" || !itemType ? "coffee_cup" : itemType);
        const tippedCup = cupProp || new THREE.Group();
        tippedCup.visible = false;
        g.add(puddleGroup, ring, tippedCup);
        return { group: g, puddleGroup, puddleMat, ring, ringMat, droplets, dropMat, tippedCup };
      });

      entry.group.visible = true;
      entry.puddleMat.color.setHex(colorHex);
      entry.puddleMat.emissive.setHex(colorHex);
      entry.dropMat.color.setHex(colorHex);

      const impactU = 0.42;

      entry.tippedCup.visible = !itState;
      if (entry.tippedCup.visible) {
        if (stepU < impactU) {
          const fallU = Math.min(1, Math.max(0, (stepU - 0.15) / (impactU - 0.15)));
          const fx = startX + (landX - startX) * fallU;
          const fz = startZ + (landZ - startZ) * fallU;
          const fy = startY + (0.068 - startY) * (fallU * fallU);
          entry.tippedCup.position.set(fx, fy, fz);
          entry.tippedCup.rotation.set(fallU * (Math.PI / 2), 0, yaw + 0.55 * fallU);
        } else {
          const rollU = Math.min(1, (stepU - impactU) / 0.25);
          const bounce = rollU < 0.5 ? Math.sin((rollU / 0.5) * Math.PI) * 0.045 : 0;
          entry.tippedCup.position.set(landX + Math.cos(yaw) * 0.05 * rollU, 0.068 + bounce, landZ - Math.sin(yaw) * 0.05 * rollU);
          entry.tippedCup.rotation.set(Math.PI / 2, 0, yaw + 0.55 + 0.25 * rollU);
        }
      }

      const showPuddle = stepU >= impactU - 0.02;
      entry.puddleGroup.visible = showPuddle;
      if (showPuddle) {
        const expandU = Math.min(1, Math.max(0, (stepU - (impactU - 0.02)) / 0.5));
        const ease = 1 - (1 - expandU) * (1 - expandU);
        entry.puddleGroup.position.set(px, 0.015, pz);
        entry.puddleGroup.scale.set(0.14 + 0.98 * ease, 1, 0.12 + 0.84 * ease);
        entry.puddleMat.opacity = 0.88;
      }

      const showSplash = progress <= st.end && stepU >= impactU && stepU <= 0.92;
      entry.ring.visible = showSplash;
      if (showSplash) {
        const splashU = Math.min(1, Math.max(0, (stepU - impactU) / (0.92 - impactU)));
        entry.ring.position.set(px, 0.017, pz);
        entry.ring.scale.setScalar(0.2 + 1.05 * splashU);
        entry.ringMat.opacity = 0.45 * (1 - splashU);
        for (let i = 0; i < entry.droplets.length; i++) {
          const d = entry.droplets[i];
          d.visible = true;
          const ang = (i / entry.droplets.length) * Math.PI * 2 + (i % 2) * 0.25;
          const rad = 0.22 + ((i * 37) % 10) * 0.032;
          const peak = 0.2 + ((i * 53) % 10) * 0.024;
          d.position.set(
            px + Math.cos(ang) * rad * splashU,
            0.03 + 4 * peak * splashU * (1 - splashU),
            pz + Math.sin(ang) * rad * splashU
          );
          d.scale.setScalar(Math.max(0.25, 1 - splashU * 0.62));
        }
        entry.dropMat.opacity = 0.86 * (1 - splashU * splashU);
      } else {
        for (let i = 0; i < entry.droplets.length; i++) {
          entry.droplets[i].visible = false;
        }
      }
    });
  }

  // 2. throw_at / sword_clash / cast_spell active per-actor VFX
  const startVec = new THREE.Vector3();
  const endVec = new THREE.Vector3();
  const midVec = new THREE.Vector3();
  const dirVec = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (const [actorId, st] of solved.actorStates.entries()) {
    const stepU = st.actionProgress;

    if (st.activeAction === "throw_at" && stepU >= 0.35 && stepU <= 1.0) {
      const inFlight = stepU <= 0.9;
      const flyU = Math.min(1, (stepU - 0.35) / 0.55);
      const base = item.actorBasePlacements.get(actorId);
      const itState = st.activeObject ? solved.itemStates.get(st.activeObject) : null;
      const itemObj = st.activeObject ? item.itemObjects.get(st.activeObject) : null;
      if (itemObj && itState && itState.owner === null) {
        itemObj.rotation.set(flyU * 14, flyU * 10, flyU * 16);
      }

      const target = resolveVfxTargetPos(st.activeTarget, st.activeTargetPos, st, item, solved, 1.45);
      const aimYaw = Math.atan2(target[0] - st.x, target[2] - st.z);
      const handSide = getActorHoldHand(base?.actor, st.x) === "left" ? -1 : 1;
      const sc = base?.scale ?? 1;
      const hScale = (base?.height ?? 1) * sc;
      const hx = st.x + Math.cos(aimYaw) * (handSide * 0.24 * sc) + Math.sin(aimYaw) * 0.34;
      const hy = st.y + 0.9 * hScale;
      const hz = st.z - Math.sin(aimYaw) * (handSide * 0.24 * sc) + Math.cos(aimYaw) * 0.34;
      const endY = Math.max(0.25, target[1]);
      const dist = Math.hypot(target[0] - hx, target[2] - hz);
      const arcHeight = Math.max(0.42, Math.min(1.35, dist * 0.36));

      let px;
      let py;
      let pz;
      if (itState && itState.owner === null) {
        [px, py, pz] = itState.restPos;
      } else {
        px = hx + (target[0] - hx) * flyU;
        pz = hz + (target[2] - hz) * flyU;
        py = hy + (endY - hy) * flyU + 4 * arcHeight * flyU * (1 - flyU);
      }

      const entry = getOrCreateVfxEntry(item.vfxGroup, item.vfxPool, `throw:${actorId}`, (res) => {
        const g = new THREE.Group();
        const projGroup = new THREE.Group();
        const projMat = trackVfxMat(new THREE.MeshStandardMaterial({
          color: 0x94a3b8, roughness: 0.45, metalness: 0.25, emissive: 0x334155, emissiveIntensity: 0.3,
        }));
        const proj = new THREE.Mesh(res.projectileGeo, projMat);
        const ringMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xe2e8f0, transparent: true, opacity: 0.55, depthWrite: false,
        }));
        const ring = new THREE.Mesh(res.trailRingGeo, ringMat);
        projGroup.add(proj, ring);

        const trailNodes = [];
        for (let i = 0; i < 4; i++) {
          const tMat = trackVfxMat(new THREE.MeshBasicMaterial({
            color: 0xf1f5f9, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
          }));
          const tMesh = new THREE.Mesh(res.trailNodeGeo, tMat);
          trailNodes.push({ mesh: tMesh, mat: tMat });
          g.add(tMesh);
        }

        const impactGroup = new THREE.Group();
        const impCoreMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfef08a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const impCore = new THREE.Mesh(res.impactFlashGeo, impCoreMat);
        const impRingMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfb923c, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const impRing = new THREE.Mesh(res.impactRingGeo, impRingMat);
        const impLight = new THREE.PointLight(0xfde047, 0, 3.0, 1.5);
        impactGroup.add(impCore, impRing, impLight);

        g.add(projGroup, impactGroup);
        return { group: g, projGroup, proj, ring, ringMat, trailNodes, impactGroup, impCore, impCoreMat, impRing, impRingMat, impLight };
      });

      entry.group.visible = true;
      entry.group.position.set(0, 0, 0);

      entry.projGroup.visible = inFlight;
      if (inFlight) {
        entry.projGroup.position.set(px, py, pz);
        entry.proj.visible = !itemObj;
        entry.proj.scale.setScalar(1.35);
        entry.proj.rotation.set(flyU * 16, flyU * 12, flyU * 14);
        entry.ring.rotation.set(flyU * 10, t * 8, flyU * 14);
        entry.ring.scale.setScalar(1.35);
        entry.ringMat.opacity = 0.65 * Math.sin(flyU * Math.PI);
      }

      const arcSin = Math.sin(flyU * Math.PI);
      for (let i = 0; i < entry.trailNodes.length; i++) {
        const tn = entry.trailNodes[i];
        const uTrail = flyU - (i + 1) * 0.055;
        tn.mesh.visible = inFlight && uTrail > 0;
        if (!tn.mesh.visible) continue;
        const tx = hx + (target[0] - hx) * uTrail;
        const tz = hz + (target[2] - hz) * uTrail;
        const ty = hy + (endY - hy) * uTrail + 4 * arcHeight * uTrail * (1 - uTrail);
        tn.mesh.position.set(tx, ty, tz);
        tn.mesh.scale.setScalar(1.35 * (0.88 - i * 0.18));
        tn.mat.opacity = (0.58 - i * 0.12) * Math.max(0.25, arcSin);
      }

      const showImpact = stepU >= 0.82;
      entry.impactGroup.visible = showImpact;
      if (showImpact) {
        const impU = Math.min(1, (stepU - 0.82) / 0.18);
        const fade = 1 - impU;
        entry.impactGroup.position.set(target[0], endY, target[2]);
        entry.impCore.scale.setScalar(0.5 + impU * 1.4);
        entry.impCoreMat.opacity = 0.95 * fade;
        entry.impRing.scale.setScalar(0.6 + impU * 2.1);
        entry.impRingMat.opacity = 0.85 * fade;
        entry.impLight.intensity = 2.8 * fade;
      }
    }

    if (st.activeAction === "sword_clash" && stepU >= 0.34 && stepU <= 0.68) {
      // Avoid duplicate burst when two actors clash against each other simultaneously
      const opp = st.activeTarget ? solved.actorStates.get(st.activeTarget) : null;
      if (opp && opp.activeAction === "sword_clash" && opp.activeTarget === actorId && actorId > st.activeTarget) {
        continue;
      }
      const flashU = (stepU - 0.34) / 0.34;
      const burst = Math.sin(flashU * Math.PI);
      const target = resolveVfxTargetPos(st.activeTarget, st.activeTargetPos, st, item, solved, 1.25);
      const mx = (st.x + target[0]) * 0.5;
      const my = st.y + 1.05;
      const mz = (st.z + target[2]) * 0.5;

      const entry = getOrCreateVfxEntry(item.vfxGroup, item.vfxPool, `clash:${actorId}`, (res) => {
        const g = new THREE.Group();
        const coreMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfde047, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const core = new THREE.Mesh(res.sparkCoreGeo, coreMat);
        const flareMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfde047, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const flareA = new THREE.Mesh(res.sparkFlareGeo, flareMat);
        const flareB = new THREE.Mesh(res.sparkFlareGeo, flareMat);
        flareA.rotation.z = Math.PI / 4;
        flareB.rotation.z = -Math.PI / 4;

        const goldMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfde047, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const orangeMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfb923c, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const sparks = [];
        for (let i = 0; i < 14; i++) {
          const theta = (i / 14) * Math.PI * 2;
          const phi = ((i % 3) - 1) * 0.55;
          const dx = Math.cos(theta) * Math.cos(phi);
          const dy = Math.sin(phi);
          const dz = Math.sin(theta) * Math.cos(phi);
          const sp = new THREE.Mesh(res.sparkRayGeo, i % 2 === 0 ? goldMat : orangeMat);
          sparks.push({ mesh: sp, dir: [dx, dy, dz], speed: 0.48 + (i % 4) * 0.11 });
          g.add(sp);
        }
        const slashMatA = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfef08a, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const slashMatB = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfb923c, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const slashArcA = new THREE.Mesh(res.slashArcGeo, slashMatA);
        const slashArcB = new THREE.Mesh(res.slashArcGeo, slashMatB);

        const light = new THREE.PointLight(0xfde047, 0, 3.4, 1.6);
        g.add(core, flareA, flareB, slashArcA, slashArcB, light);
        return { group: g, core, coreMat, flareA, flareB, flareMat, goldMat, orangeMat, sparks, slashArcA, slashArcB, slashMatA, slashMatB, light };
      });

      entry.group.visible = true;
      entry.group.position.set(mx, my, mz);
      entry.core.scale.setScalar(0.35 + burst * 1.25);
      entry.core.rotation.set(flashU * 4, flashU * 5, 0);
      entry.coreMat.opacity = burst;
      entry.flareA.scale.set(0.45 + burst * 1.55, 0.55 + burst * 0.85, 1);
      entry.flareB.scale.set(0.45 + burst * 1.55, 0.55 + burst * 0.85, 1);
      entry.flareA.rotation.z = Math.PI / 4 + flashU * 0.8;
      entry.flareB.rotation.z = -Math.PI / 4 + flashU * 0.8;
      entry.flareMat.opacity = burst * 0.95;
      entry.slashArcA.scale.setScalar(0.65 + burst * 0.75);
      entry.slashArcB.scale.setScalar(0.65 + burst * 0.75);
      entry.slashArcA.rotation.set(0.35, 0.4, -0.55 + flashU * 1.1);
      entry.slashArcB.rotation.set(-0.35, -0.4, 2.55 - flashU * 1.1);
      entry.slashMatA.opacity = burst * 0.78;
      entry.slashMatB.opacity = burst * 0.72;
      entry.goldMat.opacity = burst;
      entry.orangeMat.opacity = burst * 0.95;
      entry.light.intensity = burst * 3.5;

      for (const sp of entry.sparks) {
        const dist = 0.08 + flashU * sp.speed;
        dirVec.set(sp.dir[0], sp.dir[1], sp.dir[2]).normalize();
        sp.mesh.position.copy(dirVec).multiplyScalar(dist);
        sp.mesh.quaternion.setFromUnitVectors(zAxis, dirVec);
        sp.mesh.scale.set(0.9, 0.9, 0.45 + burst * 1.2);
      }
    }

    if (st.activeAction === "cast_spell") {
      const circleAlpha = stepU < 0.15 ? stepU / 0.15 : stepU > 0.85 ? (1 - stepU) / 0.15 : 1;
      const entry = getOrCreateVfxEntry(item.vfxGroup, item.vfxPool, `spell:${actorId}`, (res) => {
        const g = new THREE.Group();
        const yantGroup = new THREE.Group();
        const yantMat = trackVfxMat(new THREE.MeshBasicMaterial({
          map: res.yantTexture || null,
          color: 0xfde047,
          transparent: true,
          opacity: 0.94,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const yantDisc = new THREE.Mesh(res.yantTexture ? res.yantPlaneGeo : res.yantRingGeo, yantMat);
        const accentMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const accentRing = new THREE.Mesh(res.yantRingGeo, accentMat);
        accentRing.position.z = 0.012;
        yantGroup.add(yantDisc, accentRing);

        const orbCoreMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfef08a, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const orbAuraMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfb923c, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const orb = new THREE.Group();
        orb.add(new THREE.Mesh(res.orbCoreGeo, orbCoreMat), new THREE.Mesh(res.orbAuraGeo, orbAuraMat));
        const beamMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfffbeb, transparent: true, opacity: 0.96, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const beam = new THREE.Mesh(res.beamGeo, beamMat);
        const beamAuraMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfbbf24, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        const beamAura = new THREE.Mesh(res.beamAuraGeo, beamAuraMat);
        const light = new THREE.PointLight(0xfbbf24, 0, 4.0, 1.5);
        const impactLight = new THREE.PointLight(0xfde047, 0, 3.8, 1.4);
        g.add(yantGroup, orb, beam, beamAura, light, impactLight);
        return { group: g, yantGroup, yantDisc, yantMat, accentRing, accentMat, orb, orbCoreMat, orbAuraMat, beam, beamMat, beamAura, beamAuraMat, light, impactLight };
      });

      const base = item.actorBasePlacements.get(actorId);
      const hScale = (base?.height ?? 1) * (base?.scale ?? 1);
      const yaw = st.rotationY || 0;

      entry.group.visible = true;
      entry.yantGroup.position.set(
        st.x + Math.sin(yaw) * 0.46,
        st.y + 1.05 * hScale,
        st.z + Math.cos(yaw) * 0.46
      );
      entry.yantGroup.rotation.set(-(Math.PI / 2 - (62 * Math.PI) / 180), 0, 0);
      const circleScale = 0.78 + 0.16 * circleAlpha + Math.sin(t * 7.5) * 0.04;
      entry.yantGroup.scale.setScalar(circleScale);
      entry.yantDisc.rotation.z = t * 1.45;
      entry.yantMat.opacity = 0.94 * circleAlpha;

      entry.accentRing.rotation.z = -t * 2.1;
      entry.accentRing.scale.setScalar(1.05);
      entry.accentMat.opacity = 0.55 * circleAlpha;

      startVec.set(st.x + Math.sin(yaw) * 0.38, st.y + 1.24 * hScale, st.z + Math.cos(yaw) * 0.38);
      const tgt = resolveVfxTargetPos(st.activeTarget, st.activeTargetPos, st, item, solved, 2.2);
      endVec.set(tgt[0], tgt[1], tgt[2]);
      entry.impactLight.position.copy(endVec);

      if (stepU < 0.35) {
        const ch = stepU / 0.35;
        entry.orb.position.copy(startVec);
        entry.orb.scale.setScalar(0.28 + 0.82 * ch);
        entry.orbCoreMat.opacity = 0.95 * ch;
        entry.orbAuraMat.opacity = 0.65 * ch;
        entry.beam.visible = false;
        entry.beamAura.visible = false;
        entry.light.position.copy(startVec);
        entry.light.intensity = 2.0 * ch;
        entry.impactLight.intensity = 0;
      } else if (stepU <= 0.85) {
        const travelU = (stepU - 0.35) / 0.5;
        midVec.lerpVectors(startVec, endVec, travelU);
        midVec.y += Math.sin(travelU * Math.PI) * 0.08;
        entry.orb.position.copy(midVec);
        const pulse = 1.0 + Math.sin(t * 20) * 0.16;
        entry.orb.scale.setScalar(pulse);
        entry.orbCoreMat.opacity = 0.98;
        entry.orbAuraMat.opacity = 0.72;
        entry.light.position.copy(midVec);
        entry.light.intensity = 2.6;
        entry.impactLight.intensity = stepU >= 0.55 ? 2.8 * Math.min(1, (stepU - 0.55) / 0.15) : 0;

        dirVec.subVectors(midVec, startVec);
        const beamDist = dirVec.length();
        const showBeam = beamDist > 0.04;
        entry.beam.visible = showBeam;
        entry.beamAura.visible = showBeam;
        if (showBeam) {
          dirVec.divideScalar(beamDist);
          entry.beam.position.lerpVectors(startVec, midVec, 0.5);
          entry.beam.quaternion.setFromUnitVectors(zAxis, dirVec);
          entry.beamAura.position.copy(entry.beam.position);
          entry.beamAura.quaternion.copy(entry.beam.quaternion);
          const wPulse = 0.85 + Math.sin(t * 24) * 0.18;
          entry.beam.scale.set(wPulse, wPulse, beamDist);
          entry.beamAura.scale.set(wPulse * 1.15, wPulse * 1.15, beamDist);
          entry.beamMat.opacity = 0.96 * (1 - travelU * 0.18);
          entry.beamAuraMat.opacity = 0.48 * (1 - travelU * 0.22);
        }
      } else {
        const impU = (stepU - 0.85) / 0.15;
        entry.orb.position.copy(endVec);
        entry.orb.scale.setScalar(1.0 + impU * 1.45);
        entry.orbCoreMat.opacity = 0.95 * (1 - impU);
        entry.orbAuraMat.opacity = 0.7 * (1 - impU);
        dirVec.subVectors(endVec, startVec);
        const fullDist = dirVec.length();
        const showBeam = fullDist > 0.04;
        entry.beam.visible = showBeam;
        entry.beamAura.visible = showBeam;
        if (showBeam) {
          dirVec.divideScalar(fullDist);
          entry.beam.position.lerpVectors(startVec, endVec, 0.5);
          entry.beam.quaternion.setFromUnitVectors(zAxis, dirVec);
          entry.beamAura.position.copy(entry.beam.position);
          entry.beamAura.quaternion.copy(entry.beam.quaternion);
          const wFade = 1 - impU * 0.6;
          entry.beam.scale.set(wFade, wFade, fullDist);
          entry.beamAura.scale.set(wFade * 1.15, wFade * 1.15, fullDist);
          entry.beamMat.opacity = 0.8 * (1 - impU);
          entry.beamAuraMat.opacity = 0.4 * (1 - impU);
        }
        entry.light.position.copy(endVec);
        entry.light.intensity = 2.8 * (1 - impU);
        entry.impactLight.intensity = 3.2 * (1 - impU);
      }
    }

    if (st.activeAction === "splash_throw" && stepU >= 0.3 && stepU <= 0.96) {
      const splashU = Math.min(1, Math.max(0, (stepU - 0.3) / 0.66));
      const base = item.actorBasePlacements.get(actorId);
      const itState = st.activeObject ? solved.itemStates.get(st.activeObject) : null;
      const itemType = itState?.type || base?.actor?.hold || st.activeObject;
      const colorHex = getSpillColorHex(itemType);
      const target = resolveVfxTargetPos(st.activeTarget, st.activeTargetPos, st, item, solved, 1.55);
      const aimYaw = Math.atan2(target[0] - st.x, target[2] - st.z);
      const handSide = getActorHoldHand(base?.actor, st.x) === "left" ? -1 : 1;
      const sc = base?.scale ?? 1;
      const hScale = (base?.height ?? 1) * sc;
      const hx = st.x + Math.cos(aimYaw) * (handSide * 0.22 * sc) + Math.sin(aimYaw) * 0.42;
      const hy = st.y + 1.02 * hScale;
      const hz = st.z - Math.sin(aimYaw) * (handSide * 0.22 * sc) + Math.cos(aimYaw) * 0.42;
      const targetDist = Math.max(0.85, Math.min(2.4, Math.hypot(target[0] - hx, target[2] - hz)));

      const entry = getOrCreateVfxEntry(item.vfxGroup, item.vfxPool, `splash:${actorId}`, (res) => {
        const g = new THREE.Group();
        const dropMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        }));
        const droplets = [];
        for (let i = 0; i < 14; i++) {
          const d = new THREE.Mesh(res.dropletGeo, dropMat);
          droplets.push(d);
          g.add(d);
        }
        return { group: g, droplets, dropMat };
      });

      entry.group.visible = true;
      entry.dropMat.color.setHex(colorHex);
      entry.dropMat.opacity = 0.92 * (1 - splashU * splashU);

      for (let i = 0; i < entry.droplets.length; i++) {
        const d = entry.droplets[i];
        const delay = (i % 4) * 0.035;
        const du = (splashU - delay) / (1 - delay);
        if (du <= 0 || du > 1) {
          d.visible = false;
          continue;
        }
        d.visible = true;
        const fanFrac = i / (entry.droplets.length - 1) - 0.5;
        const spreadYaw = aimYaw + fanFrac * 0.68;
        const reach = targetDist * (0.76 + ((i * 37) % 7) * 0.065);
        const endY = Math.max(0.18, target[1] + ((i % 3) - 1) * 0.14 + 0.08);
        const peak = 0.22 + (i % 3) * 0.085;
        d.position.set(
          hx + Math.sin(spreadYaw) * reach * du,
          Math.max(0.03, hy + (endY - hy) * du + 4 * peak * du * (1 - du) - 0.18 * du * du),
          hz + Math.cos(spreadYaw) * reach * du
        );
        const s = (0.72 + (i % 3) * 0.18) * (1 - du * 0.48);
        d.scale.set(s * 0.9, s * 0.9, s * 1.45);
        d.rotation.y = spreadYaw;
      }
    }

    if (st.activeAction === "staff_strike" && stepU >= 0.42 && stepU <= 0.72) {
      const burstU = Math.min(1, Math.max(0, (stepU - 0.42) / 0.3));
      const fade = 1 - burstU;
      const pop = Math.sin(Math.min(1, burstU / 0.25) * Math.PI * 0.5);
      const target = resolveVfxTargetPos(st.activeTarget, st.activeTargetPos, st, item, solved, 1.15);
      const floorY = st.activeTarget && solved.actorStates.has(st.activeTarget)
        ? solved.actorStates.get(st.activeTarget).y
        : 0;

      const entry = getOrCreateVfxEntry(item.vfxGroup, item.vfxPool, `staff:${actorId}`, (res) => {
        const g = new THREE.Group();
        const ringMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfef08a,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const shockRing = new THREE.Mesh(res.shockwaveRingGeo, ringMat);
        const groundMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.75,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const groundRing = new THREE.Mesh(res.groundShockRingGeo, groundMat);
        const coreMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfffbeb,
          transparent: true,
          opacity: 0.98,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const core = new THREE.Mesh(res.impactFlashGeo, coreMat);
        const slashMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfb923c,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const slashArc = new THREE.Mesh(res.slashArcGeo, slashMat);
        const flareMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const flareA = new THREE.Mesh(res.sparkFlareGeo, flareMat);
        const flareB = new THREE.Mesh(res.sparkFlareGeo, flareMat);
        flareA.rotation.z = Math.PI / 4;
        flareB.rotation.z = -Math.PI / 4;

        const rayMat = trackVfxMat(new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        const rays = [];
        for (let i = 0; i < 10; i++) {
          const theta = (i / 10) * Math.PI * 2;
          const phi = ((i % 3) - 1) * 0.45;
          const dx = Math.cos(theta) * Math.cos(phi);
          const dy = Math.sin(phi);
          const dz = Math.sin(theta) * Math.cos(phi);
          const sp = new THREE.Mesh(res.sparkRayGeo, rayMat);
          rays.push({ mesh: sp, dir: [dx, dy, dz], speed: 0.45 + (i % 4) * 0.14 });
          g.add(sp);
        }
        const light = new THREE.PointLight(0xfde047, 0, 3.8, 1.5);
        g.add(shockRing, groundRing, core, slashArc, flareA, flareB, light);
        return { group: g, shockRing, ringMat, groundRing, groundMat, core, coreMat, slashArc, slashMat, flareA, flareB, flareMat, rays, rayMat, light };
      });

      entry.group.visible = true;
      entry.group.position.set(target[0], target[1], target[2]);
      entry.shockRing.scale.setScalar(0.5 + burstU * 2.25);
      entry.shockRing.rotation.set(0.25, st.rotationY || 0, -0.35);
      entry.ringMat.opacity = 0.95 * (1 - burstU * burstU);

      entry.groundRing.position.set(0, floorY + 0.03 - target[1], 0);
      entry.groundRing.scale.setScalar(0.45 + burstU * 2.1);
      entry.groundMat.opacity = 0.72 * fade;

      entry.core.scale.setScalar(0.45 + pop * 1.15 * (1 - 0.35 * burstU));
      entry.coreMat.opacity = 0.96 * fade;

      entry.slashArc.scale.setScalar(0.75 + burstU * 1.05);
      entry.slashArc.rotation.set(0.32, (st.rotationY || 0) * 0.5, -0.75 + burstU * 0.65);
      entry.slashMat.opacity = 0.88 * Math.max(0, 1 - burstU * 1.35);

      entry.flareA.scale.set(0.5 + burstU * 1.65, 0.6 + pop * 0.9, 1);
      entry.flareB.scale.set(0.5 + burstU * 1.65, 0.6 + pop * 0.9, 1);
      entry.flareMat.opacity = 0.92 * fade;
      entry.rayMat.opacity = 0.95 * fade;
      entry.light.intensity = 3.4 * fade;

      for (const sp of entry.rays) {
        const dist = 0.08 + burstU * sp.speed;
        dirVec.set(sp.dir[0], sp.dir[1], sp.dir[2]).normalize();
        sp.mesh.position.copy(dirVec).multiplyScalar(dist);
        sp.mesh.quaternion.setFromUnitVectors(zAxis, dirVec);
        sp.mesh.scale.set(0.95, 0.95, 0.5 + pop * 1.25 * fade);
      }
    }
  }
}

function parseHexRgb(hex) {
  if (typeof hex !== "string") return [11, 15, 28];
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [11, 15, 28];
}

function updateGradeOverlay(grade, effects, t) {
  if (!gradeOverlay) return;
  const fx = Array.isArray(effects) ? effects : [];
  if (postPipeline?.active) {
    // WebGL GradePass handles tone mapping, tint, and radial vignette without CSS double-darkening
    gradeOverlay.style.backgroundImage = "none";
    gradeOverlay.style.backgroundColor = "transparent";
  } else {
    const [vr, vg, vb] = parseHexRgb(grade.vignetteColor);
    let vig = grade.vignetteStrength;
    if (fx.includes("vignette-pulse")) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.0);
      vig = Math.min(0.68, vig * (0.86 + 0.28 * pulse));
    }

    const layers = [
      `radial-gradient(ellipse at 50% 44%, rgba(0, 0, 0, 0) 38%, rgba(${vr}, ${vg}, ${vb}, ${vig.toFixed(3)}) 100%)`,
      `linear-gradient(${grade.gradeTint}, ${grade.gradeTint})`,
    ];
    if (grade.atmosphereWash) {
      layers.splice(1, 0, grade.atmosphereWash);
    }

    if (fx.includes("spotlight")) {
      layers.unshift(
        "radial-gradient(ellipse 46% 56% at 50% 42%, rgba(255, 250, 230, 0.14) 0%, rgba(0, 0, 0, 0) 65%, rgba(0, 0, 0, 0.26) 100%)"
      );
    }

    gradeOverlay.style.backgroundImage = layers.join(", ");
  }

  if (speedLinesOverlay) {
    if (fx.includes("speed-lines")) {
      const angle = ((t * 90) % 360).toFixed(1);
      speedLinesOverlay.style.display = "block";
      speedLinesOverlay.style.backgroundImage = `repeating-conic-gradient(from ${angle}deg at 50% 46%, rgba(255, 255, 255, 0.28) 0deg 2.2deg, transparent 2.2deg 11deg)`;
    } else {
      speedLinesOverlay.style.display = "none";
    }
  }
}

async function importWithFallback(primaryUrl, fallbackUrl) {
  try {
    return await import(primaryUrl);
  } catch {
    return await import(fallbackUrl);
  }
}

async function fetchCatalogBrowser(basePrefix = "../../assets/catalog") {
  try {
    const names = ["index", "characters", "outfits", "props", "scenes"];
    const entries = await Promise.all(
      names.map(async (n) => {
        const res = await fetch(`${basePrefix}/${n}.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return [n, await res.json()];
      })
    );
    return indexCatalog(Object.fromEntries(entries));
  } catch {
    return indexCatalog({});
  }
}

function buildFallbackPropMesh(propType = "box", colorHex = 0x94a3b8) {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.42,
    metalness: 0.3,
  });

  switch (propType) {
    case "sphere":
    case "orb":
      return new THREE.Mesh(new THREE.SphereGeometry(0.65, 28, 20), mat);
    case "pillar":
    case "cylinder":
      return new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 1.6, 24), mat);
    case "cone":
    case "crystal":
      return new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.5, 6), mat);
    case "torus":
    case "ring":
      return new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.18, 16, 36), mat);
    default:
      return new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), mat);
  }
}

async function tryLoadGlb(GLTFLoader, url) {
  const loader = new GLTFLoader();
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => resolve(gltf.scene || gltf.scenes?.[0] || null),
      undefined,
      () => resolve(null)
    );
  });
}

function resolveStageKey(sceneName) {
  return STAGE_CONFIGS[sceneName] ? sceneName : "pedestal";
}

function buildShotGroup(shot, stageInfo, storyboard, resolvedInputs = null) {
  const origin = stageInfo.config.subjectOrigin;
  const stageName = stageInfo.name;
  const castMap = storyboard?.cast || {};
  const baseSeed = Number(storyboard?.seed ?? 1);

  const group = new THREE.Group();
  group.name = `shot-${shot?.id || "default"}`;
  group.position.set(origin[0], origin[1], origin[2]);

  const carryOver = resolvedInputs?.carryOver || null;
  const rawActors = resolvedInputs ? resolvedInputs.actors : Array.isArray(shot?.actors) ? shot.actors : [];
  const laidOutShot = applyExplainerLayout(
    shot && typeof shot === "object" ? { ...shot, actors: rawActors } : shot,
    { style: "3d-diorama" }
  );
  const formaParts = Array.isArray(laidOutShot?.forma_parts) ? laidOutShot.forma_parts : [];
  const props = resolvedInputs ? resolvedInputs.props : Array.isArray(laidOutShot?.props) ? laidOutShot.props : [];
  const actors = Array.isArray(laidOutShot?.actors) ? laidOutShot.actors : rawActors;
  const mechanisms = Array.isArray(laidOutShot?.mechanisms) ? laidOutShot.mechanisms : [];
  const items = Array.isArray(laidOutShot?.items) ? [...laidOutShot.items] : [];
  // Carry over world-space items from previous shot when continuity === "continue"
  if (carryOver?.items) {
    const existingIds = new Set(items.map((it) => it.id));
    for (const prevIt of carryOver.items.values()) {
      if (!existingIds.has(prevIt.id)) {
        items.push({ id: prevIt.id, type: prevIt.type, scale: prevIt.scale });
      }
    }
  }

  const propPlacements = new Map();
  const propObjects = new Map();
  const actorBasePlacements = new Map();
  const actorObjects = new Map();
  const itemObjects = new Map();
  const mechanismEntries = [];

  const hasCenterPedestalProp =
    formaParts.length > 0 &&
    props.some((p) => (p.type === "pedestal_object" || p.asset === "prop_pedestal_object") && (!p.at || p.at === "center"));

  // 1. Forma custom GLB parts
  formaParts.forEach((part, idx) => {
    const cached = loadedAssets.get(part.id);
    const obj = cached ? cached.clone(true) : buildFallbackPropMesh("box", 0x60a5fa);
    obj.name = part.id || `forma-${idx}`;
    obj.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    if (formaParts.length > 1) {
      obj.position.x += (idx - (formaParts.length - 1) / 2) * 1.35;
    } else if (hasCenterPedestalProp) {
      obj.position.x += 0.72;
    }
    group.add(obj);
  });

  // 2. Props[] first so actors & items can reference furniture/door/surface propIds
  props.forEach((prop, idx) => {
    const isChar = prop.type === "character" || prop.type === "person" || Boolean(prop.cast || prop.character);
    const placement = resolvePlacement(catalog, stageName, prop, isChar);
    const propSeed = prop.seed ?? baseSeed * 17 + idx + 1;
    const propId = prop.id || `${placement.rendererType || "prop"}-${idx}`;

    let obj;
    if (isChar) {
      const resolved = resolveCharacterLook(catalog, prop, castMap);
      obj = buildCharacter3D(THREE, resolved.look, {
        pose: prop.pose || shot?.pose || "idle",
        seed: propSeed,
        silhouette: Boolean(prop.silhouette),
        faceStyle: prop.faceStyle || resolved.look?.face?.style || "3d",
      });
      obj.userData.actorPose = prop.pose || null;
      obj.userData.talkingOverride = prop.talking;
      obj.userData.silhouette = Boolean(prop.silhouette);
      obj.userData.baseScale = placement.scale;
      obj.userData.showAt = prop.showAt;
      obj.userData.hideAt = prop.hideAt;
    } else if (typeof prop?.svg === "string" && prop.svg.trim()) {
      obj = buildSvgPropBillboard(THREE, prop, {
        baseDir: activeBaseDir,
        lighting: shot?.lighting || defaultLightingName,
        mood: shot?.mood || defaultMoodName,
      });
    } else {
      const propOpts = {
        ...prop,
        pose: prop.pose || shot?.pose,
        seed: propSeed,
      };
      obj = buildPresetProp(THREE, placement.rendererType, propOpts);
    }

    obj.name = propId;
    obj.scale.setScalar(placement.scale);
    if (stageInfo.config.grounded && Math.abs(placement.y) < 0.05) {
      addContactShadow(obj, isChar);
      const sh = obj.getObjectByName("contact-shadow");
      if (sh && placement.scale > 0 && placement.scale !== 1) {
        sh.position.y = 0.012 / Math.max(0.1, placement.scale);
      }
    }
    let px = placement.x;
    let pz = placement.z;
    if (hasCenterPedestalProp && placement.rendererType === "pedestal_object" && (!prop.at || prop.at === "center")) {
      px -= 0.72;
    }
    // Snap interactive_door / doorframe flush to indoor back wall (never floating mid-room) unless explicit z/pos given
    const INDOOR_WALL_STAGES = new Set([
      "room", "bedroom", "living_room", "office", "detective_office", "hospital_room",
      "classroom", "cafe_shop", "corridor", "haunted_corridor", "basement", "attic",
      "police_station", "library", "convenience_store",
    ]);
    const hasExplicitDoorZ =
      (typeof prop.z === "number" && Number.isFinite(prop.z)) ||
      (Array.isArray(prop.pos) && prop.pos.length >= 3 && typeof prop.pos[2] === "number" && Number.isFinite(prop.pos[2]));
    if (
      (placement.rendererType === "interactive_door" || placement.rendererType === "doorframe") &&
      !hasExplicitDoorZ &&
      INDOOR_WALL_STAGES.has(stageName)
    ) {
      pz = Math.min(pz, -2.18);
    }
    obj.position.set(px, placement.y, pz);
    obj.rotation.y = placement.rotationY;
    group.add(obj);

    if (!isChar) {
      propPlacements.set(propId, {
        x: px,
        y: placement.y,
        z: pz,
        rotationY: placement.rotationY,
        scale: placement.scale,
        rendererType: placement.rendererType,
        showAt: prop.showAt,
        hideAt: prop.hideAt,
      });
      propObjects.set(propId, obj);
    }
  });

  // 3. Explicit cast actors[] with deterministic locomotion & interaction metadata
  actors.forEach((actor, idx) => {
    const resolved = resolveCharacterLook(catalog, actor, castMap);
    const placement = resolvePlacement(catalog, stageName, actor, true);
    const actorId = actor.id || actor.cast || `actor-${idx}`;
    const obj = buildCharacter3D(THREE, resolved.look, {
      pose: actor.pose || shot?.pose || "idle",
      action: actor.action || null,
      hold: actor.hold || null,
      holdGlb: actor.holdGlb || null,
      holdHand: getActorHoldHand(actor, placement.x),
      indicator: actor.indicator || null,
      expression: actor.expression || null,
      faceStyle: actor.faceStyle || resolved.look?.face?.style || "3d",
      lookAt: actor.lookAt || null,
      enterFrom: actor.enterFrom || null,
      silhouette: Boolean(actor.silhouette),
      seed: actor.seed ?? baseSeed * 31 + idx + 1,
    });
    if (stageInfo.config.grounded && Math.abs(placement.y) < 0.05) addContactShadow(obj, true);
    obj.name = actorId;
    obj.userData.actorId = actorId;
    obj.userData.actorPose = actor.pose || null;
    obj.userData.action = actor.action || null;
    obj.userData.expression = actor.expression || null;
    obj.userData.talkingOverride = actor.talking;
    obj.userData.silhouette = Boolean(actor.silhouette);
    obj.scale.setScalar(resolved.scale);
    obj.position.set(placement.x, placement.y, placement.z);
    obj.rotation.y = placement.rotationY;
    group.add(obj);

    actorBasePlacements.set(actorId, {
      x: placement.x,
      y: placement.y,
      z: placement.z,
      rotationY: placement.rotationY,
      scale: resolved.scale,
      height: Number(resolved.look?.body?.height ?? 1.0),
      actor,
    });
    actorObjects.set(actorId, obj);
  });

  // 4. World-space interactive items[] (can sit on floor/table, be picked up, and handed over)
  items.forEach((item) => {
    const obj = buildHandProp(THREE, item.type);
    if (!obj) return;
    obj.name = item.id;
    obj.scale.setScalar(Number(item.scale ?? 1.15));
    group.add(obj);
    itemObjects.set(item.id, obj);
  });

  // 5. Procedural 3D explainer mechanisms[]
  mechanisms.forEach((mechSpec) => {
    if (!mechSpec || typeof mechSpec !== "object") return;
    const mechGroup = buildExplainerMechanism(THREE, mechSpec, {
      baseDir: activeBaseDir,
      assetRoot: activeAssetRoot,
    });
    group.add(mechGroup);
    mechanismEntries.push({ group: mechGroup, spec: mechSpec });
  });

  if (
    !stageInfo.config.grounded &&
    formaParts.length === 0 &&
    props.length === 0 &&
    actors.length === 0 &&
    items.length === 0 &&
    mechanisms.length === 0
  ) {
    const hero = buildPresetProp(THREE, "pedestal_object", { color: 0xfbbf24 });
    hero.name = "hero-default";
    hero.position.set(0, 0, 0);
    group.add(hero);
  }

  const vfxGroup = new THREE.Group();
  vfxGroup.name = "vfx-group";
  group.add(vfxGroup);
  const vfxPool = new Map();

  let hasCutoutInk = false;
  if (isToonExplainer) {
    applyTwoToneToSubtree(group, {
      lighting: shot?.lighting || defaultLightingName,
      mood: shot?.mood || defaultMoodName,
    });
    for (const actorObj of actorObjects.values()) {
      applyCharacterDetailNoInk(actorObj);
    }
    for (const child of group.children) {
      if (child.userData?.isCharacter && !child.userData.actorId) {
        applyCharacterDetailNoInk(child);
      }
    }
    applyNoInkLayerRecursive(group);
    hasCutoutInk = classifyCutoutInkRecursive(group);
  }

  return {
    group,
    shot: laidOutShot,
    propPlacements,
    propObjects,
    actorBasePlacements,
    actorObjects,
    itemObjects,
    mechanismEntries,
    vfxGroup,
    vfxPool,
    hasCutoutInk,
  };
}

/**
 * Initialize Three.js WebGLRenderer, stage pool for all unique scenes, atmosphere rig, and shot groups.
 */
export async function init(root, storyboard, timing, opts = {}) {
  THREE = opts.threeUrl
    ? await import(opts.threeUrl)
    : await importWithFallback(LOCAL_THREE_URL, DEFAULT_THREE_URL);
  const { GLTFLoader } = opts.gltfLoaderUrl
    ? await import(opts.gltfLoaderUrl)
    : await importWithFallback(LOCAL_GLTF_LOADER_URL, DEFAULT_GLTF_LOADER_URL);

  catalog = opts.catalog || (await fetchCatalogBrowser());

  viewportWidth = Number(storyboard?.meta?.width || 1080);
  viewportHeight = Number(storyboard?.meta?.height || 1920);
  if (renderer || environmentTarget || shadowGeometry || shadowMaterial || gradeOverlay || postPipeline) {
    dispose();
  }

  isToonExplainer = storyboard?.look === "toon-explainer";
  loopMode = Boolean(storyboard?.loop);
  defaultMoodName = storyboard?.mood || "calm";
  storyboardSeed = Number(storyboard?.seed ?? 1);
  storyboardHasCastOrSpeakers = Boolean(
    (storyboard?.voice?.cast && Object.keys(storyboard.voice.cast).length > 0) ||
    (Array.isArray(storyboard?.shots) && storyboard.shots.some((s) => typeof s?.speaker === "string" && s.speaker.trim()))
  );
  speechEnvelope = Array.isArray(timing?.speechEnvelope) && timing.speechEnvelope.length > 0
    ? timing.speechEnvelope
    : null;
  speechEnvelopeFps = Number(timing?.speechEnvelopeFps || storyboard?.meta?.fps || 30);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(viewportWidth, viewportHeight, false);
  renderer.toneMapping = isToonExplainer
    ? (THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping)
    : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const isDraft = Boolean(opts?.draft || viewportWidth <= 540);
  isDraftMode = isDraft;
  enableBloomMode = opts?.enableBloom !== false;
  if (isToonExplainer) {
    postPipeline = createPostPipeline({
      THREE,
      renderer,
      width: viewportWidth,
      height: viewportHeight,
      draft: isDraft,
      enableBloom: enableBloomMode,
    });
  }

  if (gradeOverlay) {
    gradeOverlay.remove();
    gradeOverlay = null;
    speedLinesOverlay = null;
    foregroundOverlay = null;
  }

  root.innerHTML = "";
  if (root.style && (!root.style.position || root.style.position === "static")) {
    root.style.position = "relative";
  }
  renderer.domElement.style.width = `${viewportWidth}px`;
  renderer.domElement.style.height = `${viewportHeight}px`;
  renderer.domElement.style.display = "block";
  root.appendChild(renderer.domElement);

  if (typeof document !== "undefined") {
    gradeOverlay = document.createElement("div");
    gradeOverlay.setAttribute("data-le-grade", "1");
    gradeOverlay.style.position = "absolute";
    gradeOverlay.style.inset = "0";
    gradeOverlay.style.pointerEvents = "none";
    gradeOverlay.style.zIndex = "2";

    speedLinesOverlay = document.createElement("div");
    speedLinesOverlay.setAttribute("data-le-speedlines", "1");
    speedLinesOverlay.style.position = "absolute";
    speedLinesOverlay.style.inset = "0";
    speedLinesOverlay.style.pointerEvents = "none";
    speedLinesOverlay.style.display = "none";
    speedLinesOverlay.style.webkitMaskImage =
      "radial-gradient(circle at 50% 46%, transparent 42%, black 72%)";
    speedLinesOverlay.style.maskImage =
      "radial-gradient(circle at 50% 46%, transparent 42%, black 72%)";
    foregroundOverlay = document.createElement("div");
    foregroundOverlay.setAttribute("data-le-foreground", "1");
    foregroundOverlay.style.position = "absolute";
    foregroundOverlay.style.display = "none";
    gradeOverlay.append(foregroundOverlay, speedLinesOverlay);

    root.appendChild(gradeOverlay);
  }

  scene = new THREE.Scene();
  const { RoomEnvironment } = await importWithFallback(
    "/node_modules/three/examples/jsm/environments/RoomEnvironment.js",
    "https://esm.sh/three@0.170.0/examples/jsm/environments/RoomEnvironment.js"
  );
  const room = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  environmentTarget = generator.fromScene(room, 0.04);
  scene.environment = environmentTarget.texture;
  room.dispose();
  generator.dispose();
  initContactShadows();

  const firstShot = storyboard?.shots?.[0];
  defaultLightingName = firstShot?.lighting || storyboard?.lighting || null;

  // Build ONE shared atmosphere rig (decoupled from stage geometry)
  atmosphereRig = createAtmosphereRig(THREE, scene, defaultMoodName, defaultLightingName);
  if (isToonExplainer && atmosphereRig?.rigGroup) {
    applyNoInkLayerRecursive(atmosphereRig.rigGroup);
  }

  // Build every unique stage referenced in storyboard.shots so stage switching is instant and zero-allocation in seek()
  stagesRoot = new THREE.Group();
  stagesRoot.name = "stages-root";
  scene.add(stagesRoot);
  stageMap = new Map();
  twoToneWorldMaterials = new Set();
  lastTwoToneKey = null;

  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const neededStages = new Set(shots.map((s) => resolveStageKey(s?.scene)));
  if (neededStages.size === 0) neededStages.add("pedestal");

  for (const stageKey of neededStages) {
    const info = buildStageGeometry(THREE, stageKey, {
      mood: defaultMoodName,
      macroTheme: storyboard?.macroTheme,
    });
    const texKind = /forest|park|rice_field|camp/.test(stageKey)
      ? "grass"
      : /street|road|alley|city|skyline|rooftop/.test(stageKey)
        ? "asphalt"
        : /hospital|bathroom|convenience|elevator/.test(stageKey)
          ? "tile"
          : "plaster";
    enhanceGroupMaterials(THREE, info.stageGroup, texKind);
    if (isToonExplainer) {
      applyTwoToneToSubtree(info.stageGroup, {
        includeNoInk: true,
        lighting: defaultLightingName,
        mood: defaultMoodName,
      });
      applyNoInkLayerRecursive(info.stageGroup);
      info.hasCutoutInk = classifyCutoutInkRecursive(info.stageGroup);
    }
    info.stageGroup.visible = false;
    stagesRoot.add(info.stageGroup);
    stageMap.set(stageKey, info);
  }

  const firstStageKey = resolveStageKey(firstShot?.scene);
  activeStage = stageMap.get(firstStageKey);
  activeStage.stageGroup.visible = true;

  const hasMacroWorld = Array.from(stageMap.values()).some((st) => Boolean(st.config?.macroWorld));
  camera = new THREE.PerspectiveCamera(
    activeStage.config.fov,
    viewportWidth / viewportHeight,
    0.1,
    hasMacroWorld ? 280 : 120
  );
  camera.layers?.enable?.(NOINK_LAYER);
  camera.layers?.enable?.(CUTOUT_INK_LAYER);
  camera.position.set(...activeStage.config.basePos);
  camera.lookAt(...activeStage.config.baseTarget);

  // Preload Forma GLB models & optional character hair.glb / holdGlb / mechanisms[].glb assets
  loadedAssets = new Map();
  const baseDir = opts.projectDir ? opts.projectDir.replace(/\/+$/, "") : "";
  const assetRoot = typeof opts.assetRoot === "string" ? opts.assetRoot.replace(/\/+$/, "") : "";
  activeBaseDir = baseDir;
  activeAssetRoot = assetRoot;
  const preloadJobs = [];
  const hairGlbUrls = new Set();
  const holdGlbUrls = new Set();
  const seenMechGlbUrls = new Set();
  if (storyboard?.cast && typeof storyboard.cast === "object") {
    for (const def of Object.values(storyboard.cast)) {
      if (typeof def?.hair?.glb === "string" && def.hair.glb.trim()) hairGlbUrls.add(def.hair.glb.trim());
    }
  }
  for (const shot of shots) {
    for (const actor of shot.actors || []) {
      if (typeof actor?.hair?.glb === "string" && actor.hair.glb.trim()) hairGlbUrls.add(actor.hair.glb.trim());
      if (typeof actor?.holdGlb === "string" && actor.holdGlb.trim()) holdGlbUrls.add(actor.holdGlb.trim());
    }
    for (const prop of shot.props || []) {
      if (typeof prop?.hair?.glb === "string" && prop.hair.glb.trim()) hairGlbUrls.add(prop.hair.glb.trim());
      if (typeof prop?.svg === "string" && prop.svg.trim()) {
        preloadJobs.push(preloadSvgPropResolved(prop.svg.trim(), { baseDir }));
      }
    }
  }
  if (baseDir) {
    const ids = new Set();
    for (const shot of shots) {
      for (const part of shot.forma_parts || []) {
        if (part?.id) ids.add(part.id);
      }
    }
    for (const id of ids) {
      preloadJobs.push(
        tryLoadGlb(GLTFLoader, `${baseDir}/assets/forma/${encodeURIComponent(id)}.glb`).then((model) => {
          if (model) loadedAssets.set(id, model);
        })
      );
    }
  }
  for (const url of hairGlbUrls) {
    preloadJobs.push(preloadHairGlb(THREE, GLTFLoader, url, { baseDir }));
  }
  for (const url of holdGlbUrls) {
    preloadJobs.push(preloadHandPropGlb(THREE, GLTFLoader, url, { baseDir }));
  }
  for (const shot of shots) {
    for (const mech of shot.mechanisms || []) {
      const rawGlb = typeof mech?.glb === "string" ? mech.glb.trim() : "";
      if (!rawGlb) continue;
      const glbUrl = resolvePropGlbUrl(mech, mech.type || "glb_hero", { baseDir, assetRoot });
      if (glbUrl && !seenMechGlbUrls.has(glbUrl)) {
        seenMechGlbUrls.add(glbUrl);
        preloadJobs.push(
          preloadPropGlb(THREE, GLTFLoader, glbUrl, {
            rendererType: mech.type || "glb_hero",
            targetHeight: mech.targetHeight,
            ink: !(isToonExplainer && postPipeline?.active),
          })
        );
      }
    }
  }
  if (preloadJobs.length > 0) {
    await Promise.all(preloadJobs);
  }

  subjectRoot = new THREE.Group();
  subjectRoot.name = "subject-root";
  scene.add(subjectRoot);

  activeObjects = [];
  let prevResolved = null;
  for (const shot of shots) {
    const stageKey = resolveStageKey(shot?.scene);
    const stInfo = stageMap.get(stageKey);
    const resolved = resolveShotInputs(shot, prevResolved);
    const built = buildShotGroup(shot, stInfo, storyboard, resolved);
    built.group.visible = false;
    subjectRoot.add(built.group);
    activeObjects.push({ shotId: shot.id, stageKey, carryOver: resolved.carryOver, ...built });

    // Precompute exact end-of-shot snapshot (progress=1.0) for multi-cut cross-shot continuity
    const endSolved = evaluateShotInteractions(
      built.shot || shot,
      built.propPlacements,
      built.actorBasePlacements,
      1.0,
      resolved.carryOver
    );
    prevResolved = {
      scene: shot?.scene,
      props: resolved.props,
      actors: built.shot?.actors || resolved.actors,
      snapshot: buildShotEndSnapshot(endSolved),
    };
  }
  if (!activeObjects.length) {
    const built = buildShotGroup({}, activeStage, storyboard, null);
    subjectRoot.add(built.group);
    activeObjects.push({ shotId: "default", stageKey: firstStageKey, carryOver: null, ...built });
  }

  activeShotId = activeObjects[0].shotId;
  activeObjects[0].group.visible = true;
}

/**
 * Pure deterministic seek(t, shot, ctx) — switches stage, updates atmosphere/effects, animates characters.
 */
export function seek(t, shot, ctx = {}) {
  if (!renderer || !scene || !camera) return;

  const targetId = shot?.id || activeObjects[0]?.shotId;
  activeShotId = targetId;

  // 1. Switch stage geometry when shot.scene changes
  const desiredStageKey = resolveStageKey(shot?.scene);
  const nextStage = stageMap.get(desiredStageKey) || activeStage;
  if (nextStage && nextStage !== activeStage) {
    for (const st of stageMap.values()) {
      st.stageGroup.visible = st === nextStage;
    }
    activeStage = nextStage;
  }

  const isSpeech = ctx.phase === "speech";
  let speechAmp = null;
  if (speechEnvelope && speechEnvelope.length > 0) {
    const frameIdx = Math.floor(t * speechEnvelopeFps);
    const rawAmp = frameIdx >= 0 && frameIdx < speechEnvelope.length ? Number(speechEnvelope[frameIdx]) : 0;
    speechAmp = Number.isFinite(rawAmp) ? Math.max(0, Math.min(1, rawAmp)) : 0;
  }

  // 2. Toggle active shot group & evaluate pure deterministic locomotion/interactions
  const progress = Number(ctx.progress ?? 0);
  lastInteractionSnapshot = null;

  for (const item of activeObjects) {
    const isVisible = item.shotId === targetId;
    item.group.visible = isVisible;
    if (isVisible) {
      const shotDurationSec =
        Number.isFinite(Number(ctx.windowEnd)) &&
        Number.isFinite(Number(ctx.windowStart)) &&
        ctx.windowEnd > ctx.windowStart
          ? ctx.windowEnd - ctx.windowStart
          : Number(shot?.durationSec || item.shot?.durationSec || 3);
      if (!activeStage.config.grounded) {
        item.group.rotation.y = Math.sin(t * 0.7) * 0.28;
        item.group.position.y = activeStage.config.subjectOrigin[1] + Math.sin(t * 1.6) * 0.04;
      } else {
        item.group.rotation.y = 0;
        item.group.position.y = activeStage.config.subjectOrigin[1];
      }

      const solved = evaluateShotInteractions(
        item.shot || shot,
        item.propPlacements,
        item.actorBasePlacements,
        progress,
        item.carryOver || null
      );
      lastInteractionSnapshot = solved;

      // Determine which actors currently own a world-space item
      const ownersWithItem = new Set();
      for (const itState of solved.itemStates.values()) {
        if (itState.owner) ownersWithItem.add(itState.owner);
      }

      // Apply evaluated actor transforms & poses
      const activeShotObj = item.shot || shot;
      for (const [actorId, actorObj] of item.actorObjects.entries()) {
        const st = solved.actorStates.get(actorId);
        if (!st) continue;
        actorObj.position.set(st.x, st.y, st.z);
        actorObj.rotation.y = st.rotationY;
        const animPose = st.pose;
        const animAction = st.activeAction === "approach_walk" ? "walk" : st.activeAction;
        const actorBase = item.actorBasePlacements.get(actorId);
        const talking = resolveActorTalking3D({
          shot: activeShotObj,
          actorId,
          actor: actorBase?.actor,
          talkingOverride: actorObj.userData.talkingOverride,
          isSpeech,
          hasCastOrSpeakers: storyboardHasCastOrSpeakers,
        });
        const sh = actorObj.getObjectByName("contact-shadow");
        if (sh && actorBase) {
          const lift = Math.max(0, st.y - (actorBase.y || 0));
          const sc = Math.max(0.1, actorBase.scale ?? 1);
          sh.position.y = (0.012 - lift) / sc;
          const shScale = Math.max(0.45, 1 - lift * 0.45);
          sh.scale.set(0.8 * shScale, 1, 0.54 * shScale);
        }
        let heldPropReleased = false;
        if (actorBase) {
          for (const step of normalizeActorSteps(actorBase.actor, actorBase)) {
            const dur = Math.max(0.001, step.end - step.start);
            if (step.type === "drop_spill" && progress >= step.start + dur * 0.15) {
              heldPropReleased = true;
              break;
            }
            if (step.type === "throw_at" && progress >= step.start + dur * 0.35) {
              heldPropReleased = true;
              break;
            }
          }
        }
        animateCharacterPose(actorObj, animPose, t, {
          talking,
          speechAmp,
          progress: st.actionProgress,
          shotProgress: progress,
          action: animAction,
          evalState: st,
          hasOwnedItem: ownersWithItem.has(actorId),
          heldPropReleased,
        });
        const ikBodyH = (actorBase?.height ?? 1.0) * (actorBase?.scale ?? 1.0);
        const ikActorState = {
          ...st,
          bodyHeight: ikBodyH,
          side: actorBase?.actor?.hand || actorBase?.actor?.side,
          target: st.activeTarget ?? actorBase?.actor?.target,
        };
        let ikSol = resolveActorIkTarget(ikActorState, item.shot || shot, progress, t, {
          durationSec: shotDurationSec,
          actorStates: solved.actorStates,
          propPlacements: item.propPlacements,
          bodyHeight: ikBodyH,
          side: ikActorState.side,
        });
        if (ikSol.active && actorObj.userData?.rig) {
          if (!Number.isFinite(ikSol.shoulderRotX) && ikSol.shoulderPos && ikSol.targetPos) {
            ikSol = {
              ...ikSol,
              ...solveTwoBoneArmIK(ikSol.shoulderPos, ikSol.targetPos, 0.28 * ikBodyH, 0.26 * ikBodyH, ikSol.side),
            };
          }
          applyArmIkToRig3D(actorObj.userData.rig, ikSol, ikSol.side);
        } else if ((st.activeAction === "pick_up" || st.activeAction === "put_down") && st.activeTargetPos && actorObj.userData?.rig) {
          const rig = actorObj.userData.rig;
          const reachBlend = st.reachWeight ?? computeTransferReachWeight(st.actionProgress, st.actionTransferProgress);
          if (reachBlend > 1e-4) {
            const itState = st.activeObject ? solved.itemStates.get(st.activeObject) : null;
            const reachSide = itState?.attachedHand || actorObj.userData.holdHand || "right";
            const isLeft = reachSide === "left";
            const shoulder = isLeft ? rig.leftShoulder : rig.rightShoulder;
            const elbow = isLeft ? rig.leftElbow : rig.rightElbow;
            const socket = isLeft ? rig.leftHandSocket : rig.rightHandSocket;
            if (shoulder && elbow && socket && rig.torso) {
              rig.torso.updateWorldMatrix(true, false);
              item.group.updateWorldMatrix(true, false);
              const worldTarget = item.group.localToWorld(
                new THREE.Vector3(st.activeTargetPos[0], st.activeTargetPos[1], st.activeTargetPos[2])
              );
              const localTarget = rig.torso.worldToLocal(worldTarget);
              const transferIk = solveTorsoLocalReachIK(
                [shoulder.position.x, shoulder.position.y, shoulder.position.z],
                [elbow.position.x, elbow.position.y, elbow.position.z],
                [socket.position.x, socket.position.y, socket.position.z],
                [localTarget.x, localTarget.y, localTarget.z],
                reachSide,
                reachBlend
              );
              applyArmIkToRig3D(rig, transferIk, reachSide);
              const targetSocketPitch = -(rig.torso.rotation.x + shoulder.rotation.x + elbow.rotation.x);
              socket.rotation.x += (targetSocketPitch - socket.rotation.x) * reachBlend;
            }
          }
        }
        if (isToonExplainer) {
          for (const fxName of ["foot-dust", "cast-aura-l", "cast-aura-r"]) {
            const fxObj = actorObj.getObjectByName(fxName);
            if (fxObj && !fxObj.userData?.noInk) {
              applyNoInkLayerRecursive(fxObj, true);
            }
          }
        }
      }

      // Legacy prop-based characters (backward compatibility for smoke-3d etc.)
      for (const child of item.group.children) {
        if (child.userData?.isCharacter && !child.userData.actorId) {
          const propVis = evaluatePropWindowScale(child.userData.showAt, child.userData.hideAt, progress);
          if (propVis.hasWindow) {
            child.visible = propVis.visible;
            if (!propVis.visible) continue;
            child.scale.setScalar((Number(child.userData.baseScale) || 1) * Math.max(0.0001, propVis.scaleFactor));
          }
          const pose = child.userData.actorPose || shot?.pose || child.userData.basePose || "idle";
          const talking = resolveActorTalking3D({
            shot: activeShotObj,
            actorId: child.name || child.userData?.id || "",
            actor: null,
            talkingOverride: child.userData.talkingOverride,
            isSpeech,
            hasCastOrSpeakers: storyboardHasCastOrSpeakers,
          });
          animateCharacterPose(child, pose, t, { talking, speechAmp, progress });
        }
      }

      // Apply targeted door angles (ONLY the targeted door opens)
      for (const [doorId, angle] of solved.doorAngles.entries()) {
        const doorObj = item.propObjects.get(doorId);
        if (doorObj?.userData?.doorPivot) {
          doorObj.userData.doorPivot.rotation.y = angle;
        }
      }

      // Apply deterministic moving prop transforms (e.g. vehicles driven by ride_moto / drive_car)
      for (const [propId, propObj] of item.propObjects.entries()) {
        const dyn = solved.propStates?.get(propId);
        const basePl = item.propPlacements.get(propId);
        const propVis = evaluatePropWindowScale(basePl?.showAt, basePl?.hideAt, progress);
        if (propVis.hasWindow) {
          propObj.visible = propVis.visible;
          const baseScale = Number(basePl?.scale ?? 1);
          propObj.scale.setScalar(baseScale * Math.max(0.0001, propVis.scaleFactor));
        }
        if (dyn) {
          propObj.position.set(dyn.x, dyn.y, dyn.z);
          propObj.rotation.y = dyn.rotationY;
          if (Array.isArray(propObj.userData?.wheels)) {
            for (const w of propObj.userData.wheels) {
              w.rotation.x = dyn.wheelSpin || 0;
            }
          }
        } else if (basePl) {
          propObj.position.set(basePl.x, basePl.y, basePl.z);
          propObj.rotation.y = basePl.rotationY;
          if (Array.isArray(propObj.userData?.wheels)) {
            for (const w of propObj.userData.wheels) {
              w.rotation.x = 0;
            }
          }
        }
      }

      // Reparent & position world-space items deterministically (floor/prop <-> actor hand socket)
      for (const [itemId, itState] of solved.itemStates.entries()) {
        const itemObj = item.itemObjects.get(itemId);
        if (!itemObj) continue;
        if (itState.owner && item.actorObjects.has(itState.owner)) {
          const ownerObj = item.actorObjects.get(itState.owner);
          const rig = ownerObj.userData?.rig;
          const socket = itState.attachedHand === "left" ? rig?.leftHandSocket : rig?.rightHandSocket;
          if (socket) {
            if (itemObj.parent !== socket) socket.add(itemObj);
            itemObj.position.set(0, 0, 0);
            itemObj.rotation.set(0, 0, 0);
          }
        } else {
          if (itemObj.parent !== item.group) item.group.add(itemObj);
          itemObj.position.set(itState.restPos[0], itState.restPos[1], itState.restPos[2]);
          itemObj.rotation.set(0, 0, 0);
        }
      }

      // Update deterministic per-shot 3D explainer mechanisms[]
      if (Array.isArray(item.mechanismEntries) && item.mechanismEntries.length > 0) {
        item.mechanismEntries.forEach((entry, idx) => {
          const mechSpec = item.shot?.mechanisms?.[idx] || entry.spec;
          updateExplainerMechanism(entry.group, mechSpec, progress, t, {
            durationSec: shotDurationSec,
            THREE,
          });
        });
      }

      // Update deterministic per-shot 3D VFX
      updateShotVfx(item, solved, progress, t, shot || item.shot);
    }
  }

  // 3. Update decoupled mood, lighting, sky dome, effects, and post-grade overlay
  const moodName = shot?.mood || defaultMoodName;
  const lightingName = shot?.lighting || defaultLightingName;
  const darkLighting = ["moonlight", "cold_corridor", "flicker", "dim-backlit", "neon-rim", "noir_rim"].includes(lightingName);
  const dramaticLighting = ["candle", "warm_desk", "sunset"].includes(lightingName);
  scene.environmentIntensity =
    ["dread", "horror"].includes(moodName) || lightingName === "dim-backlit" || lightingName === "flicker"
      ? 0.08
      : darkLighting
        ? 0.13
        : dramaticLighting || ["tense", "urgent", "hollow"].includes(moodName)
          ? 0.2
          : ["clinical"].includes(moodName) || lightingName === "overcast"
            ? 0.32
            : 0.26;
  const effects = Array.isArray(shot?.effects) ? shot.effects : [];
  updateAtmosphere(atmosphereRig, {
    moodName,
    lightingName,
    effects,
    t,
    seed: storyboardSeed,
  });

  if (isToonExplainer) {
    const twoToneKey = `${moodName}|${lightingName ?? ""}`;
    if (twoToneKey !== lastTwoToneKey) {
      for (const mat of twoToneWorldMaterials) {
        updateTwoToneUniforms(mat, { lighting: lightingName, mood: moodName });
      }
      lastTwoToneKey = twoToneKey;
    }
  }

  const grade = getMoodPostGrade(moodName, lightingName, effects);
  renderer.toneMappingExposure = grade.exposure;
  updateGradeOverlay(grade, effects, t);

  // 4. Evaluate deterministic 9:16 camera rail (auto pullback for 3+ actors + dynamic impact punch + smooth glide)
  const activeIdx = activeObjects.findIndex((item) => item.shotId === targetId);
  const activeItem = activeIdx >= 0 ? activeObjects[activeIdx] : null;
  const charCount = activeItem ? activeItem.actorObjects.size : 0;
  const railCfg =
    charCount >= 3
      ? { ...activeStage.config, basePos: [activeStage.config.basePos[0], activeStage.config.basePos[1], activeStage.config.basePos[2] + 0.65] }
      : activeStage.config;
  const impactActions = [];
  if (lastInteractionSnapshot?.actorStates) {
    for (const st of lastInteractionSnapshot.actorStates.values()) {
      if (st.activeAction === "sword_clash" || st.activeAction === "cast_spell") {
        impactActions.push({ action: st.activeAction, u: st.actionProgress });
      }
    }
  }
  const camName = shot?.camera || activeItem?.shot?.camera || "slow-push";
  let camState = evaluateCameraRail(
    camName,
    railCfg,
    progress,
    t,
    { impactActions }
  );
  if (camName === "static" && shot?.slowPush !== false && activeItem?.shot?.slowPush !== false) {
    const clampedP = Math.max(0, Math.min(1, progress));
    const ease = clampedP * clampedP * (3 - 2 * clampedP);
    const dx = camState.target[0] - camState.position[0];
    const dy = camState.target[1] - camState.position[1];
    const dz = camState.target[2] - camState.position[2];
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-4) {
      const drift = 0.18 * ease;
      camState = {
        ...camState,
        position: [
          camState.position[0] + (dx / len) * drift,
          camState.position[1] + (dy / len) * drift,
          camState.position[2] + (dz / len) * drift,
        ],
      };
    }
  }

  const continuityMode = shot?.cameraContinuity || activeItem?.shot?.cameraContinuity;
  if (continuityMode === "glide" && activeIdx > 0) {
    const prevItem = activeObjects[activeIdx - 1];
    const curStageKey = resolveStageKey(shot?.scene ?? activeItem?.shot?.scene);
    if (prevItem && prevItem.stageKey === curStageKey) {
      const prevStage = stageMap.get(prevItem.stageKey) || activeStage;
      const prevCharCount = prevItem.actorObjects?.size || 0;
      const prevRailCfg =
        prevCharCount >= 3
          ? { ...prevStage.config, basePos: [prevStage.config.basePos[0], prevStage.config.basePos[1], prevStage.config.basePos[2] + 0.65] }
          : prevStage.config;
      const prevCamName = prevItem.shot?.camera || "slow-push";
      const prevEndRaw = evaluateCameraRail(prevCamName, prevRailCfg, 1.0, t);
      const prevEndState = {
        pos: prevEndRaw.position,
        target: prevEndRaw.target,
        fov: prevEndRaw.fov ?? prevStage.config.fov,
      };
      const targetState = {
        pos: camState.position,
        target: camState.target,
        fov: camState.fov ?? activeStage.config.fov,
      };
      const glided = interpolateCameraGlide(prevEndState, targetState, progress);
      camState = {
        position: glided.pos,
        target: glided.target,
        fov: glided.fov,
      };
    }
  }

  const isLoopEnabled = Boolean(ctx?.loop ?? loopMode);
  if (isLoopEnabled && activeObjects.length > 0 && activeIdx === activeObjects.length - 1 && progress > 0.85) {
    const firstItem = activeObjects[0];
    const curStageKey = resolveStageKey(shot?.scene ?? activeItem?.shot?.scene);
    if (firstItem && firstItem.stageKey === curStageKey) {
      const firstStage = stageMap.get(firstItem.stageKey) || activeStage;
      const firstCharCount = firstItem.actorObjects?.size || 0;
      const firstRailCfg =
        firstCharCount >= 3
          ? { ...firstStage.config, basePos: [firstStage.config.basePos[0], firstStage.config.basePos[1], firstStage.config.basePos[2] + 0.65] }
          : firstStage.config;
      const firstCamName = firstItem.shot?.camera || "slow-push";
      const firstStartRaw = evaluateCameraRail(firstCamName, firstRailCfg, 0.0, 0.0);
      const loopTargetState = {
        pos: firstStartRaw.position,
        target: firstStartRaw.target,
        fov: firstStartRaw.fov ?? firstStage.config.fov,
      };
      const curCamState = {
        pos: camState.position,
        target: camState.target,
        fov: camState.fov ?? activeStage.config.fov,
      };
      const loopBlend = Math.max(0, Math.min(1, (progress - 0.85) / 0.15));
      const wrapped = interpolateCameraGlide(curCamState, loopTargetState, loopBlend);
      camState = {
        position: wrapped.pos,
        target: wrapped.target,
        fov: wrapped.fov,
      };
    }
  }

  const desiredFov = Number(camState.fov ?? activeStage.config.fov);
  if (Number.isFinite(desiredFov) && Math.abs(camera.fov - desiredFov) > 1e-4) {
    camera.fov = desiredFov;
    camera.updateProjectionMatrix();
  }

  camera.position.set(...camState.position);
  camera.lookAt(...camState.target);
  camera.updateMatrixWorld(true);

  if (activeItem?.propObjects) {
    for (const propObj of activeItem.propObjects.values()) {
      updateSvgBillboardFacing(propObj, camera, THREE);
    }
  }

  if (foregroundOverlay) {
    const edge = shot?.camera === "close-up" && shot.foregroundEdge !== false
      ? getForegroundEdge(shot.foregroundEdge, getSubjectBounds(), viewportWidth, viewportHeight)
      : null;
    foregroundOverlay.style.display = edge ? "block" : "none";
    if (edge) {
      foregroundOverlay.style.left = `${edge.x}px`;
      foregroundOverlay.style.top = `${edge.y}px`;
      foregroundOverlay.style.width = `${edge.w}px`;
      foregroundOverlay.style.height = `${edge.h}px`;
      foregroundOverlay.style.opacity = edge.opacity;
      foregroundOverlay.style.backgroundImage = `radial-gradient(ellipse 100% 50% at ${edge.right ? "right" : "left"} center, rgba(9, 13, 24, 0.38), transparent)`;
    }
  }

  if (isToonExplainer && postPipeline?.active) {
    const [focusX, focusY, focusZ] = camState.target || activeStage?.config?.baseTarget || [0, 0.9, 0];
    const focusDist =
      Number.isFinite(Number(shot?.focusDist)) && Number(shot.focusDist) > 0
        ? Number(shot.focusDist)
        : Math.max(
            1.0,
            Math.hypot(camera.position.x - focusX, camera.position.y - focusY, camera.position.z - focusZ)
          );
    postPipeline.render(scene, camera, {
      cameraType: camName,
      focusDist,
      mood: moodName,
      lighting: lightingName,
      effects,
      exposure: grade?.exposure ?? renderer.toneMappingExposure,
      vignetteStrength: grade?.vignetteStrength,
      vignetteColor: grade?.vignetteColor,
      t,
      hasCutoutInk: Boolean(activeStage?.hasCutoutInk || activeItem?.hasCutoutInk),
      draft: isDraftMode,
      enableBloom: enableBloomMode,
      fogColor: scene.fog?.color ?? null,
      fogNear: scene.fog?.isFog ? scene.fog.near : undefined,
      fogFar: scene.fog?.isFog ? scene.fog.far : undefined,
      fogDensity: scene.fog?.isFogExp2 ? scene.fog.density : undefined,
    });
  } else {
    renderer.render(scene, camera);
  }
}

/**
 * Project a 3D world-space coordinate through the active camera into 1080x1920 viewport pixels.
 */
export function projectWorldPoint(x, y, z) {
  if (!THREE || !camera) return { x: 0, y: 0, visible: false };
  let wx = x;
  let wy = y;
  let wz = z;
  if (Array.isArray(x)) {
    wx = x[0];
    wy = x[1];
    wz = x[2];
  } else if (x && typeof x === "object") {
    wx = x.x;
    wy = x.y;
    wz = x.z;
  }
  const nx = Number(wx);
  const ny = Number(wy);
  const nz = Number(wz);
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
    return { x: 0, y: 0, visible: false };
  }
  camera.updateMatrixWorld(true);
  const v = new THREE.Vector3(nx, ny, nz).project(camera);
  const sx = (v.x * 0.5 + 0.5) * viewportWidth;
  const sy = (-v.y * 0.5 + 0.5) * viewportHeight;
  const inFront = Number.isFinite(v.z) && v.z >= -1 && v.z <= 1;
  const onScreen =
    Number.isFinite(sx) &&
    Number.isFinite(sy) &&
    sx >= 0 &&
    sx <= viewportWidth &&
    sy >= 0 &&
    sy <= viewportHeight;
  return {
    x: Math.round(sx * 100) / 100,
    y: Math.round(sy * 100) / 100,
    visible: Boolean(inFront && onScreen),
  };
}

/**
 * Project active 3D subject bounding boxes into 1080x1920 screen coordinates.
 */
export function getSubjectBounds() {
  if (!THREE || !camera || !activeObjects.length) return [];
  const active = activeObjects.find((item) => item.shotId === activeShotId) || activeObjects[0];
  if (!active || !active.group.visible) return [];

  camera.updateMatrixWorld(true);
  active.group.updateMatrixWorld(true);

  const bounds = [];
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();

  for (const child of active.group.children) {
    if (child.name === "vfx-group") continue;
    box.makeEmpty();
    child.traverse((node) => {
      if (node.isMesh && node.name !== "contact-shadow" && node.name !== "foot-dust" && !node.name.startsWith("cast-aura-")) {
        box.expandByObject(node);
      }
    });
    if (box.isEmpty()) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const cx of [box.min.x, box.max.x]) {
      for (const cy of [box.min.y, box.max.y]) {
        for (const cz of [box.min.z, box.max.z]) {
          corner.set(cx, cy, cz).project(camera);
          const sx = (corner.x * 0.5 + 0.5) * viewportWidth;
          const sy = (-corner.y * 0.5 + 0.5) * viewportHeight;
          if (sx < minX) minX = sx;
          if (sx > maxX) maxX = sx;
          if (sy < minY) minY = sy;
          if (sy > maxY) maxY = sy;
        }
      }
    }

    bounds.push({
      id: child.name || active.shotId,
      x: Math.round(minX),
      y: Math.round(minY),
      w: Math.max(0, Math.round(maxX - minX)),
      h: Math.max(0, Math.round(maxY - minY)),
    });
  }

  return bounds;
}

export function getActiveState() {
  const actors = {};
  const doors = {};
  const items = {};
  const hands = {};
  if (lastInteractionSnapshot) {
    for (const [id, st] of lastInteractionSnapshot.actorStates.entries()) {
      actors[id] = {
        x: +st.x.toFixed(3),
        y: +st.y.toFixed(3),
        z: +st.z.toFixed(3),
        rotationY: +st.rotationY.toFixed(3),
        action: st.activeAction,
        sitBlend: +st.sitBlend.toFixed(3),
        seatHeight: st.seatHeight,
        seatedOn: st.seatedOn,
        lookAtYaw: +st.lookAtYaw.toFixed(3),
      };
    }
    for (const [id, ang] of lastInteractionSnapshot.doorAngles.entries()) {
      doors[id] = +ang.toFixed(3);
    }
    const active = activeObjects.find((o) => o.shotId === activeShotId);
    const v = THREE ? new THREE.Vector3() : null;
    if (v) {
      for (const [id, actor] of active?.actorObjects?.entries() || []) {
        const rig = actor.userData?.rig;
        const positions = {};
        for (const side of ["left", "right"]) {
          const socket = side === "left" ? rig?.leftHandSocket : rig?.rightHandSocket;
          if (!socket) continue;
          socket.updateWorldMatrix(true, false);
          socket.getWorldPosition(v);
          positions[side] = [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
        }
        if (Object.keys(positions).length) hands[id] = positions;
      }
    }
    for (const [id, it] of lastInteractionSnapshot.itemStates.entries()) {
      let worldPos = it.restPos;
      const obj = active?.itemObjects?.get(id);
      if (obj && v) {
        obj.updateWorldMatrix(true, false);
        obj.getWorldPosition(v);
        worldPos = [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
      }
      items[id] = { owner: it.owner, worldPos };
    }
  }
  return {
    shotId: activeShotId,
    look: isToonExplainer ? "toon-explainer" : "standard",
    postPipelineActive: Boolean(postPipeline?.active),
    stageName: activeStage?.name || null,
    stageCount: stageMap.size,
    fov: camera?.fov || null,
    actors,
    hands,
    doors,
    items,
    preconditionErrors: lastInteractionSnapshot?.preconditionErrors || [],
    cacheStats: characterCacheStats(),
  };
}

export function dispose() {
  if (postPipeline) {
    postPipeline.dispose();
    postPipeline = null;
  }
  twoToneWorldMaterials.clear();
  lastTwoToneKey = null;
  isToonExplainer = false;
  loopMode = false;
  isDraftMode = false;
  enableBloomMode = true;
  if (gradeOverlay) {
    gradeOverlay.remove();
    gradeOverlay = null;
    speedLinesOverlay = null;
    foregroundOverlay = null;
  }
  environmentTarget?.dispose();
  shadowGeometry?.dispose();
  shadowMaterial?.map.dispose();
  shadowMaterial?.dispose();
  disposeVfxResources();
  clearHairGlbCache();
  clearPropGlbCache();
  clearSvgPropCache();
  activeBaseDir = "";
  activeAssetRoot = "";
  environmentTarget = shadowGeometry = shadowMaterial = null;
  for (const item of activeObjects) {
    for (const entry of item.mechanismEntries || []) {
      entry.group?.traverse?.((node) => {
        if (node.isMesh) {
          node.geometry?.dispose?.();
          if (Array.isArray(node.material)) node.material.forEach((m) => m?.dispose?.());
          else node.material?.dispose?.();
        }
      });
    }
  }
  activeObjects = [];
  stageMap.clear();
  loadedAssets.clear();
  activeStage = null;
  subjectRoot = null;
  stagesRoot = null;
  lastInteractionSnapshot = null;
  if (renderer) {
    renderer.dispose?.();
    renderer = null;
  }
  scene = null;
  camera = null;
  atmosphereRig = null;
  storyboardHasCastOrSpeakers = false;
}

export function resolveActorTalking3D({
  shot,
  actorId,
  actor,
  talkingOverride,
  isSpeech,
  hasCastOrSpeakers = false,
}) {
  if (!isSpeech) return false;
  const rawSpeaker = typeof shot?.speaker === "string" ? shot.speaker.trim() : "";
  const explicitTalking = actor?.talking !== undefined ? actor.talking : talkingOverride;
  if (rawSpeaker) {
    if (rawSpeaker === "narrator") {
      return explicitTalking === true;
    }
    const matchesActor = actorId === rawSpeaker || actor?.id === rawSpeaker;
    return matchesActor || explicitTalking === true;
  }
  if (hasCastOrSpeakers) {
    return explicitTalking === true;
  }
  return explicitTalking !== undefined ? Boolean(explicitTalking) : true;
}

export function evaluatePropWindowScale(showAt, hideAt, progress) {
  const hasShow = showAt !== undefined && showAt !== null && Number.isFinite(Number(showAt));
  const hasHide = hideAt !== undefined && hideAt !== null && Number.isFinite(Number(hideAt));
  if (!hasShow && !hasHide) {
    return { hasWindow: false, visible: true, scaleFactor: 1 };
  }
  const s = hasShow ? Math.max(0, Math.min(1, Number(showAt))) : 0;
  const h = hasHide ? Math.max(0, Math.min(1, Number(hideAt))) : 1;
  const p = Math.max(0, Math.min(1, Number(progress ?? 0)));

  if (h < s || p < s) {
    return { hasWindow: true, visible: false, scaleFactor: 0 };
  }
  if (hasHide && (h < 1 ? p >= h : p >= 1)) {
    return { hasWindow: true, visible: false, scaleFactor: 0 };
  }

  const span = Math.max(0, h - s);
  const fadeInLen = hasShow ? (hasHide ? Math.min(0.08, span * 0.5) : 0.08) : 0;
  const fadeOutLen = hasHide ? (hasShow ? Math.min(0.08, span * 0.5) : 0.08) : 0;

  let factor = 1;
  if (hasShow && fadeInLen > 0 && p < s + fadeInLen) {
    const u = Math.max(0, Math.min(1, (p - s) / fadeInLen));
    factor *= u * u * (3 - 2 * u);
  }
  if (hasHide && fadeOutLen > 0 && p > h - fadeOutLen) {
    const u = Math.max(0, Math.min(1, (h - p) / fadeOutLen));
    factor *= u * u * (3 - 2 * u);
  }

  return {
    hasWindow: true,
    visible: factor > 0.0001,
    scaleFactor: factor,
  };
}

export default { init, seek, getSubjectBounds, getActiveState, projectWorldPoint, dispose };
