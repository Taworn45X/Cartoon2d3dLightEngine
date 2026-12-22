/**
 * `2din3dland` Hybrid Style Engine (2D Cel-Shaded Billboard Characters in a Wide 3D Toon World).
 *
 * Combines our deterministic 3D stage/interaction/vehicle pipeline with patterns from
 * `claude-animated-shorts`:
 * - 2D Canvas characters (`drawCharacter2D`) rendered onto cel-shaded `THREE.MeshLambertMaterial`
 *   billboard cards (`applyCardShadeShader`) that receive 3D sun shadows, cast silhouette shadows
 *   on dramatic presets, and drop multiply-blended contact shadow blobs.
 * - Wide game-map terrain skirt with hand-painted procedural ground textures + subtle toon
 *   ink outlines (`EdgesGeometry`) on 3D buildings, props, and vehicles.
 * - Deterministic `seek(t, shot, ctx)` supporting all 39+ 3D stages, wide-map & aerial cameras,
 *   vehicles (`ride_moto`, `drive_car`), and world-locked spill/splash/dust VFX.
 */

import {
  MOOD_PRESETS,
  STAGE_CONFIGS,
  NOINK_LAYER,
  CUTOUT_INK_LAYER,
  resolveSkyStops,
  evaluateLightningFlash,
  buildStageGeometry,
  createAtmosphereRig,
  updateAtmosphere,
  evaluateCameraRail,
  getMoodPostGrade,
} from "../3d-diorama/stages.js";
import { buildPresetProp } from "../3d-diorama/props3d.js";
import { buildHandProp, preloadHandPropGlb } from "../3d-diorama/character3d.js";
import {
  buildExplainerMechanism,
  updateExplainerMechanism,
} from "../3d-diorama/explainer-props.js";
import {
  configureTextureQuality as configureTextures3dQuality,
  disposeTextures3dCache,
  enhanceGroupMaterials,
} from "../3d-diorama/textures3d.js";
import { getForegroundEdge } from "../camera-effects.js";
import {
  evaluateShotInteractions,
  buildShotEndSnapshot,
  getActorHoldHand,
  resolveShotInputs,
  normalizeActorSteps,
} from "../3d-diorama/interactions.js";
import { getStageNavMap } from "../../core/spatial/navmap.mjs";
import {
  indexCatalog,
  resolveCharacterLook,
  resolvePlacement,
} from "../../core/assets/catalog-resolver.mjs";
import { createBillboardActor, disposeBillboardSharedResources } from "./billboard2d.js";
import { applyTwoToneWorldShader, updateTwoToneUniforms } from "./toonShade.js";
import {
  applyToonInkOutlines,
  configureTextureQuality as configurePaintQuality,
  disposePaintCache,
  setSkipToonInkEdges,
} from "./paint2d3d.js";
import { createPostPipeline } from "./postPipeline.js";
import {
  computeActorCentroid,
  trackActiveSubjectBounds,
  evaluate2d3dCamera,
  evaluateCameraBeats,
  resolveMechanismCameraFocus,
} from "./camera2d3d.js";
import { collectActiveFxCards, updateFxCardMeshes } from "./fxCards.js";
import {
  cullSightLineBlockers,
  updateForegroundFraming,
  createBackgroundCrowd,
} from "./sightlineAndCrowd.js";
import { resolveShotWordTimestamps, getActorContinuityFromShotState } from "../../core/render/shot-timeline.mjs";
import { updateWorldItemCards2D } from "./itemCards2d.js";
import {
  buildMacroWorldForStage,
  configureTextureQuality as configureWorldQuality,
  disposeWorldCaches,
} from "./world2d3d.js";
import { isArchitecturePropForbiddenOnStage } from "../../core/spatial/staging.mjs";
import { applyExplainerLayout } from "../../core/spatial/explainer-layout.mjs";
import {
  MACRO_STAGE_CONFIGS,
  interpolateCameraGlide,
} from "../3d-diorama/stages-macro.js";
import { resolveActorIkTarget, checkPointingRay } from "../3d-diorama/character-ik.js";
export { checkPointingRay };
import { computeCharacterRigMetrics, computeActingLocalOffsets } from "../shared-2d/character2d.js";
import {
  planActionActing,
  blendExpressionParams,
  resolveActingMode,
  resolveActingStyle,
} from "../shared-animation/acting-planner.js";
import { projectContactToCard } from "./interaction-contact.js";
import {
  resolvePropGlbUrl,
  preloadPropGlb,
  buildPropWithGlbFallback,
  clearPropGlbCache,
} from "./glbProps.js";
import {
  preloadSvgPropResolved,
  buildSvgPropBillboard,
  buildSvgBackdropMesh,
  evaluateSvgPropMotion,
  updateSvgBillboardFacing,
  clearSvgPropCache,
} from "./svgPropBillboard.js";

export { computeActorCentroid, trackActiveSubjectBounds, evaluate2d3dCamera };

const LOCAL_THREE_URL = "/node_modules/three/build/three.module.js";
const LOCAL_GLTF_LOADER_URL = "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
const DEFAULT_THREE_URL = "https://esm.sh/three@0.170.0";
const DEFAULT_GLTF_LOADER_URL = "https://esm.sh/three@0.170.0/examples/jsm/loaders/GLTFLoader.js";
// 28mm equivalent wide-angle FOV for 9:16 vertical framing (avoids narrow 50mm+ tunnel vision)
const WIDE_2DIN3D_FOV = 54;

const VEHICLE_SEAT_TUNE = Object.freeze({
  civic_car: { hipOffset: 0.30, scaleMul: 0.72, cardForwardBias: 0 },
  car: { hipOffset: 0.30, scaleMul: 0.74, cardForwardBias: 0 },
  racing_pickup: { hipOffset: 0.30, scaleMul: 0.76, cardForwardBias: 0 },
  dek_waen_moto: { hipOffset: 0.30, scaleMul: 0.92, cardForwardBias: 0.24 },
});

let sharedPropShadowGeo = null;
let sharedPropShadowMat = null;

function attachPropContactShadow(THREE, obj, placement) {
  if (!THREE || !obj || typeof document === "undefined") return;
  if (!sharedPropShadowGeo || !sharedPropShadowMat) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 64;
    const g = cv.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    grad.addColorStop(0, "rgba(15, 14, 22, 0.52)");
    grad.addColorStop(0.55, "rgba(15, 14, 22, 0.24)");
    grad.addColorStop(1, "rgba(15, 14, 22, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    sharedPropShadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    sharedPropShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
  }
  const b = placement?.propMeta?.bounds || { w: 1.2, d: 1.2 };
  const shadow = new THREE.Mesh(sharedPropShadowGeo, sharedPropShadowMat);
  shadow.name = "contact-shadow";
  shadow.userData.noInk = true;
  shadow.layers?.set?.(NOINK_LAYER);
  shadow.position.set(0, 0.016, 0);
  shadow.scale.set(Math.max(0.7, b.w * 1.15), 1, Math.max(0.7, b.d * 1.15));
  obj.add(shadow);
}

let THREE = null;
let renderer = null;
let scene = null;
let environmentTarget = null;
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
let defaultMoodName = "calm";
let defaultLightingName = null;
let storyboardSeed = 1;
let storyboardAssets = null;
let storyboardCast = null;
let storyboardHasCastOrSpeakers = false;
let activeActingMode = "preview";
let viewportWidth = 1080;
let viewportHeight = 1920;
let speechEnvelope = null;
let speechEnvelopeFps = 30;
let lastInteractionSnapshot = null;
let lastContinuityState = null;
let lastDebugAnchors = [];
let activeBaseDir = "";
let activeAssetRoot = "";
let twoToneWorldMaterials = new Set();
let lastTwoToneKey = null;
let postPipeline = null;
let isDraftMode = false;
let enableBloomMode = true;
let isLoopEnabled = false;
let whipProbeCam = null;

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

export function attenuateActingForCamera(actingState, camName) {
  if (!actingState?.active) return actingState;
  const name = typeof camName === "string" ? camName.trim().toLowerCase() : "";
  const isEcu = name === "extreme-close-up";
  const isClose =
    name === "close-up" ||
    name === "close-left" ||
    name === "close-right" ||
    name === "over-shoulder-left" ||
    name === "over-shoulder-right";
  if (!isEcu && !isClose) return actingState;
  const hipScale = isEcu ? 0.15 : 0.5;
  const hipCap = isEcu ? 0.004 : 0.025;
  const torsoScale = isEcu ? 0.25 : 0.65;
  const headTiltScale = isEcu ? 0.35 : 0.7;
  const headTiltCap = isEcu ? 0.035 : 0.12;
  const gazeScale = isEcu ? 0.4 : 0.85;
  const rawHip = Number(actingState.hipShiftX);
  const rawTorso = Number(actingState.torsoLeanOffset);
  const rawHeadTilt = Number(actingState.headTiltOffset);
  const rawGazeX = Number(actingState.gazeBiasX);
  const safeHip = Number.isFinite(rawHip) ? rawHip : 0;
  const safeTorso = Number.isFinite(rawTorso) ? rawTorso : 0;
  const safeHeadTilt = Number.isFinite(rawHeadTilt) ? rawHeadTilt : 0;
  const safeGazeX = Number.isFinite(rawGazeX) ? rawGazeX : 0;
  const clampedHip = Math.max(-hipCap, Math.min(hipCap, safeHip * hipScale));
  const clampedTorso = safeTorso * torsoScale;
  const clampedHeadTilt = Math.max(-headTiltCap, Math.min(headTiltCap, safeHeadTilt * headTiltScale));
  const clampedGazeX = Math.max(-1, Math.min(1, safeGazeX * gazeScale));
  return {
    ...actingState,
    hipShiftX: +clampedHip.toFixed(6),
    torsoLeanOffset: +clampedTorso.toFixed(6),
    ...(actingState.headTiltOffset !== undefined ? { headTiltOffset: +clampedHeadTilt.toFixed(6) } : {}),
    ...(actingState.gazeBiasX !== undefined ? { gazeBiasX: +clampedGazeX.toFixed(6) } : {}),
  };
}

const CLOSE_BILLBOARD_CAMERAS = new Set([
  "close-up",
  "close-left",
  "close-right",
  "over-shoulder-left",
  "over-shoulder-right",
]);

const IMPACT_ANTICIPATION_ACTIONS = new Set([
  "drop_spill",
  "pushed",
  "knockback",
  "hit_launch",
  "fall_down",
]);

function inferCueExpressionFromActorSpec(spec) {
  if (!spec) return null;
  if (spec.expression) return spec.expression;
  const poseOrAct = spec.pose || spec.action;
  if (poseOrAct === "shocked" || poseOrAct === "knockback" || poseOrAct === "pushed" || poseOrAct === "hit_launch" || poseOrAct === "fall_down" || poseOrAct === "drop_spill") {
    return "surprised";
  }
  if (poseOrAct === "scared" || poseOrAct === "dragged") return "scared";
  if (poseOrAct === "cheering" || poseOrAct === "waving" || poseOrAct === "hold_hands") return "happy";
  if (poseOrAct === "sad") return "sad";
  if (poseOrAct === "angry" || poseOrAct === "punch_flurry" || poseOrAct === "shove") return "angry";
  if (poseOrAct === "thinking" || poseOrAct === "look_at") return "curious";
  return null;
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
    name === "atmosphere-lightning-bolt" ||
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

function applyTwoToneToSubtree(node, opts = {}) {
  if (!node || !THREE) return;
  const includeNoInk = Boolean(opts.includeNoInk);
  if (node.userData?.isActorBillboard || node.name === "vfx-group" || node.name === "contact-shadow") {
    return;
  }
  if (!includeNoInk && (node.userData?.noInk || (Boolean(node.layers) && isNodeOnLayer(node, NOINK_LAYER)))) {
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

let gradeOverlay = null;
let speedLinesOverlay = null;
let lightningFlashOverlay = null;
let foregroundOverlay = null;
let transitionOverlay = null;
let fgFramingRig = null;
const sightLineHiddenSet = new Set();

async function importWithFallback(localUrl, remoteUrl) {
  try {
    return await import(localUrl);
  } catch {
    return await import(remoteUrl);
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

async function tryLoadGlb(GLTFLoader, url) {
  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    return gltf.scene || null;
  } catch {
    return null;
  }
}

function resolveStageKey(sceneName) {
  return STAGE_CONFIGS[sceneName] || MACRO_STAGE_CONFIGS[sceneName] ? sceneName : "pedestal";
}

function buildFallbackPropMesh(color = 0x60a5fa) {
  const geo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const vfxGeometries = new Set();
const vfxMaterials = new Set();
let sharedVfxResources = null;

function trackVfxGeo(geo) {
  vfxGeometries.add(geo);
  return geo;
}

function trackVfxMat(mat) {
  vfxMaterials.add(mat);
  return mat;
}

function getSharedVfxResources() {
  if (sharedVfxResources || !THREE) return sharedVfxResources;
  sharedVfxResources = {
    puddleGeo: trackVfxGeo(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2)),
    puddleRingGeo: trackVfxGeo(new THREE.RingGeometry(0.42, 0.5, 24).rotateX(-Math.PI / 2)),
    dropletGeo: trackVfxGeo(new THREE.SphereGeometry(0.032, 8, 8)),
  };
  return sharedVfxResources;
}

function disposeVfxResources() {
  for (const g of vfxGeometries) g.dispose?.();
  for (const m of vfxMaterials) m.dispose?.();
  vfxGeometries.clear();
  vfxMaterials.clear();
  sharedVfxResources = null;
}

function getOrCreateVfxEntry(vfxGroup, vfxPool, key, buildFn) {
  if (vfxPool.has(key)) return vfxPool.get(key);
  const entry = buildFn(getSharedVfxResources());
  entry.group.visible = false;
  entry.group.userData.noInk = true;
  applyNoInkLayerRecursive(entry.group, true);
  vfxGroup.add(entry.group);
  vfxPool.set(key, entry);
  return entry;
}

function getSpillColorHex(itemType) {
  if (itemType === "coffee_cup") return 0x3b2114;
  if (itemType === "bottle_beer") return 0xd97706;
  if (itemType === "bottle_liquor") return 0x92400e;
  if (typeof itemType === "string" && /milk|tea|boba/i.test(itemType)) return 0xc28550;
  return 0x38bdf8;
}

function getVfxMesh(item, key, createFn) {
  let mesh = item.vfxPool.get(key);
  if (!mesh) {
    mesh = createFn();
    mesh.userData.noInk = true;
    applyNoInkLayerRecursive(mesh, true);
    item.vfxGroup.add(mesh);
    item.vfxPool.set(key, mesh);
  }
  return mesh;
}

function updateShotVfx(item, solved, progress, t, shot = null) {
  for (const entry of item.vfxPool.values()) {
    if (entry.group) entry.group.visible = false;
    else entry.visible = false;
  }

  const effectiveShot = shot || item.shot;

  // 1. drop_spill: cup falls & tumbles from hand (0.15..0.44), lands/tips on floor, 4-lobe puddle & splash burst (persists after st.end)
  for (const [actorId, base] of item.actorBasePlacements.entries()) {
    const steps = normalizeActorSteps(base.actor, base);
    steps.forEach((st, si) => {
      if (st.type !== "drop_spill" || progress < st.start) return;
      const dur = Math.max(0.001, st.end - st.start);
      const stepU = progress > st.end ? 1 : Math.min(1, Math.max(0, (progress - st.start) / dur));
      if (stepU < 0.15) return;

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
        const cupKind = itemType === "bottle_beer" || itemType === "bottle_liquor" ? itemType : "coffee_cup";
        let tippedCup = buildHandProp(THREE, cupKind);
        if (!tippedCup || !tippedCup.children?.length) {
          tippedCup = new THREE.Group();
          const fallbackCup = new THREE.Mesh(
            trackVfxGeo(new THREE.CylinderGeometry(0.068, 0.052, 0.16, 12)),
            trackVfxMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }))
          );
          fallbackCup.position.y = 0.04;
          tippedCup.add(fallbackCup);
        }
        tippedCup.scale.setScalar(1.15);
        tippedCup.visible = false;
        g.add(puddleGroup, ring, tippedCup);
        return { group: g, puddleGroup, puddleMat, ring, ringMat, droplets, dropMat, tippedCup };
      });

      entry.group.visible = true;
      entry.puddleMat.color.setHex(colorHex);
      entry.puddleMat.emissive.setHex(colorHex);
      entry.dropMat.color.setHex(colorHex);

      const impactU = 0.44;

      entry.tippedCup.visible = !itState;
      if (entry.tippedCup.visible) {
        if (stepU < impactU) {
          const fallU = Math.min(1, Math.max(0, (stepU - 0.15) / (impactU - 0.15)));
          const fx = startX + (landX - startX) * fallU;
          const fz = startZ + (landZ - startZ) * fallU;
          const fy = startY + (0.068 - startY) * (fallU * fallU) + Math.sin(fallU * Math.PI) * 0.16;
          entry.tippedCup.position.set(fx, fy, fz);
          entry.tippedCup.rotation.set(fallU * (Math.PI / 2), fallU * 0.65, yaw + 0.55 * fallU);
        } else {
          const rollU = Math.min(1, (stepU - impactU) / 0.25);
          const bounce = rollU < 0.5 ? Math.sin((rollU / 0.5) * Math.PI) * 0.045 : 0;
          entry.tippedCup.position.set(landX + Math.cos(yaw) * 0.05 * rollU, 0.068 + bounce, landZ - Math.sin(yaw) * 0.05 * rollU);
          entry.tippedCup.rotation.set(Math.PI / 2, 0.65, yaw + 0.55 + 0.25 * rollU);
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

  for (const [actorId, st] of solved.actorStates.entries()) {
    // 2. Footstep dust puffs on walk / run
    if (st.activeAction === "walk" || st.activeAction === "run" || st.activeAction === "approach_walk") {
      const dust = getVfxMesh(item, `dust-${actorId}`, () => {
        const g = new THREE.SphereGeometry(0.16, 10, 8);
        const m = new THREE.MeshBasicMaterial({ color: 0xe7e5e4, transparent: true, opacity: 0.36, depthWrite: false });
        return new THREE.Mesh(g, m);
      });
      const pulse = Math.abs(Math.sin(t * (st.activeAction === "run" ? 13 : 8)));
      dust.visible = true;
      dust.position.set(st.x, 0.08 + pulse * 0.06, st.z - Math.cos(st.rotationY) * 0.25);
      dust.scale.set(0.8 + pulse * 0.5, 0.45 + pulse * 0.25, 0.8 + pulse * 0.5);
      dust.material.opacity = 0.28 * (1 - pulse * 0.5);
    }

    // 3. Splash throw arc
    if (st.activeAction === "splash_throw") {
      const u = st.actionProgress;
      if (u >= 0.15 && u <= 0.95) {
        const splash = getVfxMesh(item, `splash-${actorId}`, () => {
          const g = new THREE.SphereGeometry(0.18, 10, 8);
          const m = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.72 });
          return new THREE.Mesh(g, m);
        });
        const arc = Math.sin(((u - 0.15) / 0.8) * Math.PI);
        const dirX = Math.sin(st.rotationY);
        const dirZ = Math.cos(st.rotationY);
        const dist = 0.5 + (u - 0.15) * 2.2;
        splash.visible = true;
        splash.position.set(st.x + dirX * dist, 1.05 + arc * 0.85 - u * 0.4, st.z + dirZ * dist);
        splash.scale.set(1.1, 0.85, 1.4);
      }
    }

    // 4. Impact shockwave ring (staff_strike, sword_clash, hit_launch)
    if (st.activeAction === "staff_strike" || st.activeAction === "sword_clash" || st.activeAction === "hit_launch") {
      const u = st.actionProgress;
      if (u >= 0.25 && u <= 0.85) {
        const ring = getVfxMesh(item, `impact-${actorId}`, () => {
          const g = new THREE.RingGeometry(0.25, 0.42, 24);
          g.rotateX(-Math.PI / 2);
          const m = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
          return new THREE.Mesh(g, m);
        });
        const k = (u - 0.25) / 0.6;
        ring.visible = true;
        ring.position.set(st.x, 0.04, st.z);
        ring.scale.setScalar(0.7 + k * 2.1);
        ring.material.opacity = 0.82 * (1 - k);
      }
    }
  }
}

function updateGradeOverlay(grade, effects = [], t = 0, seed = storyboardSeed) {
  if (!gradeOverlay) return;
  if (postPipeline?.active) {
    // WebGL GradePass handles tone mapping, tint, and radial vignette without CSS double-darkening
    gradeOverlay.style.background = "none";
    gradeOverlay.style.backgroundColor = "transparent";
  } else {
    const vignette = Number(grade?.vignetteStrength ?? grade?.vignette ?? 0.25);
    const tint = grade?.gradeTint || grade?.tint || "rgba(0,0,0,0)";
    gradeOverlay.style.background = `radial-gradient(circle at 50% 48%, transparent 52%, rgba(8, 10, 18, ${vignette.toFixed(2)}) 100%)`;
    gradeOverlay.style.backgroundColor = tint;
  }

  if (speedLinesOverlay) {
    const hasSpeed = effects.includes("speed-lines");
    speedLinesOverlay.style.display = hasSpeed ? "block" : "none";
    if (hasSpeed) {
      const angle = (t * 240) % 360;
      speedLinesOverlay.style.background = `repeating-conic-gradient(from ${angle}deg at 50% 48%, rgba(255,255,255,0.14) 0deg 0.35deg, transparent 0.35deg 9deg)`;
    }
  }

  if (lightningFlashOverlay) {
    const hasLightning = effects.includes("lightning");
    const flash = hasLightning ? evaluateLightningFlash(t, seed) : null;
    if (flash?.active) {
      lightningFlashOverlay.style.display = "block";
      lightningFlashOverlay.style.backgroundColor = flash.primary
        ? "rgba(224, 242, 254, 0.38)"
        : "rgba(224, 242, 254, 0.24)";
    } else {
      lightningFlashOverlay.style.display = "none";
      lightningFlashOverlay.style.backgroundColor = "transparent";
    }
  }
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
    { ...(shot || {}), actors: rawActors },
    { style: "2din3dland" }
  );
  const formaParts = Array.isArray(laidOutShot?.forma_parts) ? laidOutShot.forma_parts : [];
  const props = resolvedInputs ? resolvedInputs.props : Array.isArray(laidOutShot?.props) ? laidOutShot.props : [];
  const actors = Array.isArray(laidOutShot?.actors) ? laidOutShot.actors : rawActors;
  const items = Array.isArray(resolvedInputs?.items)
    ? [...resolvedInputs.items]
    : Array.isArray(laidOutShot?.items)
      ? [...laidOutShot.items]
      : [];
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
  const actorWorlds = new Map();
  const itemObjects = new Map();
  const itemTypes = new Map();
  const mechanismEntries = [];

  // 0. Optional custom SVG world backdrop (gives stories true non-preset locations)
  if (typeof shot?.backdropSvg === "string" && shot.backdropSvg.trim()) {
    const backdropMesh = buildSvgBackdropMesh(THREE, shot.backdropSvg.trim(), {
      baseDir: activeBaseDir,
      height: shot?.backdropHeight ?? 11.5,
      y: shot?.backdropY ?? -0.2,
      z: shot?.backdropZ ?? -5.6,
    });
    group.add(backdropMesh);
  }

  // 1. Forma custom GLB parts
  formaParts.forEach((part, idx) => {
    const cached = loadedAssets.get(part.id);
    const obj = cached ? cached.clone(true) : buildFallbackPropMesh(0x60a5fa);
    obj.name = part.id || `forma-${idx}`;
    obj.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    if (formaParts.length > 1) {
      obj.position.x += (idx - (formaParts.length - 1) / 2) * 1.35;
    }
    applyToonInkOutlines(THREE, obj, { skipEdges: Boolean(postPipeline?.active) });
    group.add(obj);
  });

  // 2. Props[]
  props.forEach((prop, idx) => {
    const isChar = prop.type === "character" || prop.type === "person" || Boolean(prop.cast || prop.character);
    const placement = resolvePlacement(catalog, stageName, prop, isChar, { style: "2din3dland" });
    const propSeed = prop.seed ?? baseSeed * 17 + idx + 1;
    const propId = prop.id || `${placement.rendererType || "prop"}-${idx}`;

    if (isChar) {
      const resolved = resolveCharacterLook(catalog, prop, castMap);
      const rig = createBillboardActor(THREE, propId, resolved.look, propSeed, {
        lighting: shot?.lighting || defaultLightingName,
        mood: shot?.mood || defaultMoodName,
      });
      rig.group.name = propId;
      rig.group.scale.setScalar(placement.scale);
      rig.group.position.set(placement.x, placement.y, placement.z);
      rig.group.rotation.y = placement.rotationY;
      rig.update({
        pose: prop.pose || shot?.pose || "idle",
        expression: prop.expression || resolved.look?.face?.expression || null,
        lookAt: prop.lookAt || null,
        mood: shot?.mood || defaultMoodName,
        indicator: prop.indicator || null,
        silhouette: Boolean(prop.silhouette),
        faceStyle: prop.faceStyle || null,
        inkScale: prop.inkScale,
      });
      group.add(rig.group);
      actorWorlds.set(propId, { rig, look: resolved.look, prop, baseScale: placement.scale });
      return;
    }

    if (isArchitecturePropForbiddenOnStage(stageName, placement.rendererType)) {
      console.warn(`[2din3dland] Skipping forbidden architecture prop "${placement.rendererType}" on prebuilt stage "${stageName}".`);
      return;
    }

    let obj;
    let isSvgProp = false;
    if (typeof prop?.svg === "string" && prop.svg.trim()) {
      isSvgProp = true;
      obj = buildSvgPropBillboard(THREE, prop, {
        baseDir: activeBaseDir,
        lighting: shot?.lighting || defaultLightingName,
        mood: shot?.mood || defaultMoodName,
      });
    } else {
      const builtProp = buildPropWithGlbFallback(THREE, placement.rendererType, prop, {
        baseDir: activeBaseDir,
        assetRoot: activeAssetRoot,
        fallbackBuilder: (T, rType, pSpec) =>
          buildPresetProp(T, rType, {
            ...pSpec,
            pose: pSpec.pose || shot?.pose,
            seed: propSeed,
          }),
      });
      obj = builtProp.object;
      if (builtProp.source !== "glb") {
        applyToonInkOutlines(THREE, obj, { skipEdges: Boolean(postPipeline?.active) });
      }
    }
    obj.name = propId;
    obj.scale.setScalar(placement.scale);
    obj.position.set(placement.x, placement.y, placement.z);
    obj.rotation.y = placement.rotationY;
    if (!isSvgProp || Math.abs(placement.y) < 0.12) {
      attachPropContactShadow(THREE, obj, placement);
    }
    group.add(obj);

    propPlacements.set(propId, {
      x: placement.x,
      y: placement.y,
      z: placement.z,
      rotationY: placement.rotationY,
      scale: placement.scale,
      rendererType: placement.rendererType,
      showAt: prop.showAt,
      hideAt: prop.hideAt,
      propSpec: prop,
    });
    propObjects.set(propId, obj);
  });

  // 3. Explicit cast actors[] as lit 2D-in-3D billboard characters
  actors.forEach((actor, idx) => {
    const resolved = resolveCharacterLook(catalog, actor, castMap);
    const placement = resolvePlacement(catalog, stageName, actor, true, { style: "2din3dland" });
    const actorId = actor.id || actor.cast || `actor-${idx}`;
    const actorSeed = actor.seed ?? baseSeed * 31 + idx + 1;

    const rig = createBillboardActor(THREE, actorId, resolved.look, actorSeed, {
      lighting: shot?.lighting || defaultLightingName,
      mood: shot?.mood || defaultMoodName,
    });
    rig.group.name = actorId;
    rig.group.userData.actorId = actorId;
    rig.group.userData.talkingOverride = actor.talking;
    rig.group.scale.setScalar(resolved.scale);
    rig.group.position.set(placement.x, placement.y, placement.z);
    rig.group.rotation.y = placement.rotationY;
    group.add(rig.group);

    actorBasePlacements.set(actorId, {
      x: placement.x,
      y: placement.y,
      z: placement.z,
      rotationY: placement.rotationY,
      scale: resolved.scale,
      height: Number(resolved.look?.body?.height ?? 1.0),
      look: resolved.look,
      rigMetrics: computeCharacterRigMetrics(resolved.look, {
        actorScale: resolved.scale,
        faceStyle: actor.faceStyle || resolved.look?.face?.style || null,
      }),
      actor,
    });
    actorObjects.set(actorId, rig);
  });

  // 4. World-space interactive items[]
  items.forEach((item) => {
    const obj = buildHandProp(THREE, item.type);
    if (!obj) return;
    obj.name = item.id;
    obj.scale.setScalar(Number(item.scale ?? 1.15));
    applyToonInkOutlines(THREE, obj, { opacity: 0.28, skipEdges: Boolean(postPipeline?.active) });
    group.add(obj);
    itemObjects.set(item.id, obj);
    itemTypes.set(item.id, item.type);
  });

  const vfxGroup = new THREE.Group();
  vfxGroup.name = "vfx-group";
  vfxGroup.userData.noInk = true;
  applyNoInkLayerRecursive(vfxGroup, true);
  group.add(vfxGroup);

  const crowdRig = shot?.crowd && shot.crowd !== "none"
    ? createBackgroundCrowd(THREE, stageName, shot.crowd, baseSeed)
    : null;
  if (crowdRig?.group) {
    group.add(crowdRig.group);
  }

  // 5. Procedural 3D Explainer Mechanisms[]
  const mechanisms = Array.isArray(laidOutShot?.mechanisms) ? laidOutShot.mechanisms : [];
  mechanisms.forEach((mechSpec) => {
    if (!mechSpec || typeof mechSpec !== "object" || !mechSpec.type) return;
    const mechGroup = buildExplainerMechanism(THREE, mechSpec, {
      baseDir: activeBaseDir,
      assetRoot: activeAssetRoot,
    });
    if (mechGroup.userData?.glbSource !== "glb") {
      applyToonInkOutlines(THREE, mechGroup, { skipEdges: Boolean(postPipeline?.active) });
    }
    group.add(mechGroup);
    mechanismEntries.push({ group: mechGroup, spec: mechSpec });
  });

  applyTwoToneToSubtree(group, {
    includeNoInk: false,
    lighting: laidOutShot?.lighting || defaultLightingName,
    mood: laidOutShot?.mood || defaultMoodName,
  });
  applyNoInkLayerRecursive(group);
  const hasCutoutInk = classifyCutoutInkRecursive(group);

  return {
    group,
    shot: laidOutShot,
    hasCutoutInk,
    propPlacements,
    propObjects,
    actorBasePlacements,
    actorObjects,
    actorWorlds,
    itemObjects,
    itemTypes,
    mechanismEntries,
    vfxGroup,
    vfxPool: new Map(),
    fxCardPool: new Map(),
    itemCardPool: new Map(),
    crowdRig,
  };
}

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
  if (renderer || environmentTarget || gradeOverlay || postPipeline) {
    dispose();
  }

  const urlParams =
    typeof window !== "undefined" && window.location?.search
      ? new URLSearchParams(window.location.search)
      : null;
  const injectedProfile =
    typeof window !== "undefined" ? window.__LIGHTENGINE_DATA__?.renderProfile || null : null;
  const isProxy = Boolean(
    opts?.proxy ||
      injectedProfile?.proxy ||
      urlParams?.get("proxy") === "1" ||
      urlParams?.get("proxy") === "true"
  );
  const rawRasterW = Number(
    opts?.rasterWidth ?? injectedProfile?.rasterWidth ?? urlParams?.get("rasterWidth")
  );
  const rawRasterH = Number(
    opts?.rasterHeight ?? injectedProfile?.rasterHeight ?? urlParams?.get("rasterHeight")
  );
  const rasterWidth =
    Number.isFinite(rawRasterW) && rawRasterW > 0
      ? Math.round(rawRasterW)
      : isProxy
        ? viewportWidth > viewportHeight
          ? 480
          : 270
        : viewportWidth;
  const rasterHeight =
    Number.isFinite(rawRasterH) && rawRasterH > 0
      ? Math.round(rawRasterH)
      : isProxy
        ? viewportWidth > viewportHeight
          ? 270
          : 480
        : viewportHeight;

  defaultMoodName = storyboard?.mood || "calm";
  storyboardSeed = Number(storyboard?.seed ?? 1);
  storyboardAssets = storyboard?.assets && typeof storyboard.assets === "object" ? storyboard.assets : null;
  storyboardCast =
    storyboard?.voice?.cast && typeof storyboard.voice.cast === "object"
      ? storyboard.voice.cast
      : storyboard?.cast && typeof storyboard.cast === "object"
        ? storyboard.cast
        : null;
  activeActingMode = resolveActingMode(
    opts?.actingMode ?? injectedProfile?.actingMode ?? urlParams?.get("actingMode")
  );
  storyboardHasCastOrSpeakers = Boolean(
    (storyboard?.voice?.cast && Object.keys(storyboard.voice.cast).length > 0) ||
    (Array.isArray(storyboard?.shots) && storyboard.shots.some((s) => typeof s?.speaker === "string" && s.speaker.trim()))
  );
  isLoopEnabled = Boolean(storyboard?.loop);
  speechEnvelope = Array.isArray(timing?.speechEnvelope) && timing.speechEnvelope.length > 0
    ? timing.speechEnvelope
    : null;
  speechEnvelopeFps = Number(timing?.speechEnvelopeFps || storyboard?.meta?.fps || 30);

  renderer = new THREE.WebGLRenderer({
    antialias: !isProxy,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(rasterWidth, rasterHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const maxAnisotropy = Math.min(16, renderer?.capabilities?.getMaxAnisotropy?.() ?? 16);
  const isDraft = Boolean(
    isProxy ||
      opts?.draft ||
      injectedProfile?.draft ||
      urlParams?.get("draft") === "1" ||
      rasterWidth <= 540
  );
  isDraftMode = isDraft;
  enableBloomMode = !isProxy && opts?.enableBloom !== false;
  configurePaintQuality({ maxAnisotropy, draft: isDraft });
  configureWorldQuality({ maxAnisotropy, draft: isDraft });
  configureTextures3dQuality({ maxAnisotropy, draft: isDraft });

  if (isProxy) {
    // Proxy mode skips heavy post-FX (InkPass, LensBlurPass DOF, Bloom) and renders straight to the small drawingBuffer
    postPipeline = null;
    setSkipToonInkEdges(false);
  } else {
    postPipeline = createPostPipeline({
      THREE,
      renderer,
      width: rasterWidth,
      height: rasterHeight,
      draft: isDraft,
      enableBloom: enableBloomMode,
    });
    setSkipToonInkEdges(Boolean(postPipeline?.active));
  }

  const gl = typeof renderer.getContext === "function" ? renderer.getContext() : null;
  const dbWidth = gl?.drawingBufferWidth ?? renderer.domElement?.width ?? rasterWidth;
  const dbHeight = gl?.drawingBufferHeight ?? renderer.domElement?.height ?? rasterHeight;
  const actualPixelRatio = typeof renderer.getPixelRatio === "function" ? renderer.getPixelRatio() : 1;
  console.log(
    `[2din3dland] init drawingBuffer=${dbWidth}x${dbHeight} logical=${viewportWidth}x${viewportHeight} pixelRatio=${actualPixelRatio} proxy=${isProxy} draft=${isDraft} postFX=${Boolean(postPipeline?.active)}`
  );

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
      "radial-gradient(ellipse 68% 58% at 50% 48%, transparent 54%, black 90%)";
    speedLinesOverlay.style.maskImage =
      "radial-gradient(ellipse 68% 58% at 50% 48%, transparent 54%, black 90%)";

    foregroundOverlay = document.createElement("div");
    foregroundOverlay.setAttribute("data-le-foreground", "1");
    foregroundOverlay.style.position = "absolute";
    foregroundOverlay.style.display = "none";

    lightningFlashOverlay = document.createElement("div");
    lightningFlashOverlay.id = "lightning-flash";
    lightningFlashOverlay.setAttribute("data-le-lightning", "1");
    lightningFlashOverlay.style.position = "absolute";
    lightningFlashOverlay.style.inset = "0";
    lightningFlashOverlay.style.pointerEvents = "none";
    lightningFlashOverlay.style.display = "none";
    lightningFlashOverlay.style.backgroundColor = "transparent";
    lightningFlashOverlay.style.zIndex = "3";

    transitionOverlay = document.createElement("div");
    transitionOverlay.setAttribute("data-le-transition", "1");
    transitionOverlay.style.position = "absolute";
    transitionOverlay.style.inset = "0";
    transitionOverlay.style.pointerEvents = "none";
    transitionOverlay.style.display = "none";
    transitionOverlay.style.zIndex = "5";

    gradeOverlay.append(foregroundOverlay, speedLinesOverlay, lightningFlashOverlay, transitionOverlay);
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

  const firstShot = storyboard?.shots?.[0];
  defaultLightingName = firstShot?.lighting || storyboard?.lighting || null;
  atmosphereRig = createAtmosphereRig(THREE, scene, defaultMoodName, defaultLightingName);
  if (atmosphereRig?.lights?.keyLight?.target && !atmosphereRig.lights.keyLight.target.parent) {
    scene.add(atmosphereRig.lights.keyLight.target);
  }
  if (atmosphereRig) {
    applyNoInkLayerRecursive(atmosphereRig.skyDome, true);
    applyNoInkLayerRecursive(atmosphereRig.sunGlow, true);
    applyNoInkLayerRecursive(atmosphereRig.cloudGroup, true);
    for (const pool of atmosphereRig.particlePools || []) {
      applyNoInkLayerRecursive(pool?.points, true);
    }
    applyNoInkLayerRecursive(atmosphereRig.rainLines, true);
    applyNoInkLayerRecursive(atmosphereRig.lightningBolt, true);
    applyNoInkLayerRecursive(atmosphereRig.metaphorGroup, true);
  }

  stagesRoot = new THREE.Group();
  stagesRoot.name = "stages-root";
  scene.add(stagesRoot);
  stageMap = new Map();

  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const neededStages = new Set(shots.map((s) => resolveStageKey(s?.scene)));
  if (neededStages.size === 0) neededStages.add("isaan_village");

  twoToneWorldMaterials = new Set();
  lastTwoToneKey = null;

  for (const stageKey of neededStages) {
    const info = buildStageGeometry(THREE, stageKey, {
      mood: defaultMoodName,
      macroTheme: storyboard?.macroTheme,
    });
    const texKind = /forest|park|rice_field|camp/.test(stageKey)
      ? "grass"
      : /street|road|alley|city|skyline|rooftop|town/.test(stageKey)
        ? "asphalt"
        : /hospital|bathroom|convenience|elevator/.test(stageKey)
          ? "tile"
          : "plaster";
    enhanceGroupMaterials(THREE, info.stageGroup, texKind);
    applyToonInkOutlines(THREE, info.stageGroup, { skipEdges: Boolean(postPipeline?.active) });
    const isMacroWorldStage = Boolean(
      STAGE_CONFIGS[stageKey]?.macroWorld ||
      info?.config?.macroWorld ||
      MACRO_STAGE_CONFIGS[stageKey]?.macroWorld
    );
    if (!isMacroWorldStage) {
      buildMacroWorldForStage(THREE, info, stageKey, {
        mood: defaultMoodName,
        lighting: defaultLightingName,
      });
    }
    applyTwoToneToSubtree(info.stageGroup, {
      includeNoInk: true,
      lighting: defaultLightingName,
      mood: defaultMoodName,
    });
    applyNoInkLayerRecursive(info.stageGroup);
    info.hasCutoutInk = classifyCutoutInkRecursive(info.stageGroup);
    info.stageGroup.visible = false;
    stagesRoot.add(info.stageGroup);
    stageMap.set(stageKey, info);
  }

  const firstStageKey = resolveStageKey(firstShot?.scene);
  activeStage = stageMap.get(firstStageKey);
  activeStage.stageGroup.visible = true;

  camera = new THREE.PerspectiveCamera(
    Math.max(WIDE_2DIN3D_FOV, activeStage.config.fov),
    viewportWidth / viewportHeight,
    0.1,
    280
  );
  camera.layers?.enable?.(NOINK_LAYER);
  camera.layers?.enable?.(CUTOUT_INK_LAYER);
  camera.position.set(...activeStage.config.basePos);
  camera.lookAt(...activeStage.config.baseTarget);

  loadedAssets = new Map();
  const baseDir = opts.projectDir ? opts.projectDir.replace(/\/+$/, "") : "";
  const assetRoot = typeof opts.assetRoot === "string" ? opts.assetRoot.replace(/\/+$/, "") : "";
  activeBaseDir = baseDir;
  activeAssetRoot = assetRoot;
  const preloadJobs = [];
  const seenPropGlbUrls = new Set();
  for (const shot of shots) {
    if (typeof shot?.backdropSvg === "string" && shot.backdropSvg.trim()) {
      preloadJobs.push(preloadSvgPropResolved(shot.backdropSvg.trim(), { baseDir, maxDim: 1600 }));
    }
    for (const prop of shot.props || []) {
      const isChar = prop?.type === "character" || prop?.type === "person" || Boolean(prop?.cast || prop?.character);
      if (isChar) continue;
      if (typeof prop?.svg === "string" && prop.svg.trim()) {
        preloadJobs.push(preloadSvgPropResolved(prop.svg.trim(), { baseDir }));
        continue;
      }
      const stageKey = resolveStageKey(shot?.scene);
      const pl = resolvePlacement(catalog, stageKey, prop, false, { style: "2din3dland" });
      if (isArchitecturePropForbiddenOnStage(stageKey, pl.rendererType)) continue;
      const glbUrl = resolvePropGlbUrl(prop, pl.rendererType, { baseDir, assetRoot });
      if (glbUrl && !seenPropGlbUrls.has(glbUrl)) {
        seenPropGlbUrls.add(glbUrl);
        preloadJobs.push(
          preloadPropGlb(THREE, GLTFLoader, glbUrl, {
            rendererType: pl.rendererType,
            targetHeight: pl.propMeta?.bounds?.h,
            ink: !postPipeline?.active,
          })
        );
      }
    }
    for (const mech of shot.mechanisms || []) {
      const rawGlb = typeof mech?.glb === "string" ? mech.glb.trim() : "";
      if (!rawGlb) continue;
      const glbUrl = resolvePropGlbUrl(mech, mech.type || "glb_hero", { baseDir, assetRoot });
      if (glbUrl && !seenPropGlbUrls.has(glbUrl)) {
        seenPropGlbUrls.add(glbUrl);
        preloadJobs.push(
          preloadPropGlb(THREE, GLTFLoader, glbUrl, {
            rendererType: mech.type || "glb_hero",
            targetHeight: mech.targetHeight,
            ink: !postPipeline?.active,
          })
        );
      }
    }
  }
  if (baseDir) {
    const ids = new Set();
    for (const shot of shots) {
      for (const part of shot.forma_parts || []) {
        if (part?.id) ids.add(part.id);
      }
      for (const actor of shot.actors || []) {
        if (typeof actor?.holdGlb === "string" && actor.holdGlb.trim()) {
          preloadJobs.push(preloadHandPropGlb(THREE, GLTFLoader, actor.holdGlb.trim(), { baseDir }));
        }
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
    const resolved = resolveShotInputs(shot, prevResolved, { style: "2din3dland", stageName: stageKey });
    const stagedShot = {
      ...shot,
      actors: resolved.actors,
      props: resolved.props,
      items: resolved.items,
      camera: resolved.camera || shot?.camera,
      cameraBeats: resolved.cameraBeats || shot?.cameraBeats,
    };
    const built = buildShotGroup(stagedShot, stInfo, storyboard, resolved);
    const effectiveShot = built.shot || stagedShot;
    built.group.visible = false;
    subjectRoot.add(built.group);
    activeObjects.push({ shotId: shot.id, stageKey, carryOver: resolved.carryOver, ...built, shot: effectiveShot });

    const endSolved = evaluateShotInteractions(
      effectiveShot,
      built.propPlacements,
      built.actorBasePlacements,
      1.0,
      resolved.carryOver
    );
    prevResolved = {
      scene: shot?.scene,
      props: resolved.props,
      actors: effectiveShot.actors,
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
  for (let i = 1; i < activeObjects.length; i++) {
    for (const rig of activeObjects[i].actorObjects?.values() || []) rig.releaseCanvas?.();
    for (const { rig } of activeObjects[i].actorWorlds?.values() || []) rig.releaseCanvas?.();
  }
}

export function seek(t, shot, ctx = {}) {
  if (!renderer || !scene || !camera) return;

  const targetId = shot?.id || activeObjects[0]?.shotId;
  activeShotId = targetId;

  const desiredStageKey = resolveStageKey(shot?.scene);
  const nextStage = stageMap.get(desiredStageKey) || activeStage;
  if (nextStage && nextStage !== activeStage) {
    for (const st of stageMap.values()) {
      st.stageGroup.visible = st === nextStage;
    }
    activeStage = nextStage;
  }
  const desiredFov = Math.max(WIDE_2DIN3D_FOV, activeStage.config.fov);
  if (camera.fov !== desiredFov) {
    camera.fov = desiredFov;
    camera.updateProjectionMatrix();
  }

  const isSpeech = ctx.phase === "speech";
  let speechAmp = null;
  if (speechEnvelope && speechEnvelope.length > 0) {
    const frameIdx = Math.floor(t * speechEnvelopeFps);
    const rawAmp = frameIdx >= 0 && frameIdx < speechEnvelope.length ? Number(speechEnvelope[frameIdx]) : 0;
    speechAmp = Number.isFinite(rawAmp) ? Math.max(0, Math.min(1, rawAmp)) : 0;
  }

  const progress = Number(ctx.progress ?? 0);
  const moodName = shot?.mood || defaultMoodName;
  const lightingName = shot?.lighting || defaultLightingName;
  lastInteractionSnapshot = null;
  lastContinuityState = ctx?.continuityState || null;
  lastDebugAnchors = [];

  // Update mood, lighting, and atmosphere first so camera direction is fresh
  const effects = Array.isArray(shot?.effects) ? shot.effects : [];
  const isOutdoorStage = Boolean(activeStage?.config?.outdoor);
  const skyInfo = resolveSkyStops(moodName, lightingName, effects);
  const effectiveWorldLighting =
    skyInfo?.key === "storm"
      ? "moonlight"
      : lightingName === "night"
        ? "moonlight"
        : lightingName === "horror" || lightingName === "dread"
          ? "flicker"
          : lightingName;
  const horizonHex = skyInfo?.horizonHex || MOOD_PRESETS[moodName]?.skyHorizon || "#d8ecf7";
  if (isOutdoorStage && (!scene.fog || !scene.fog.isFog)) {
    scene.fog = new THREE.Fog(horizonHex, 24, 185);
  } else if (!isOutdoorStage && (!scene.fog || !scene.fog.isFogExp2)) {
    scene.fog = new THREE.FogExp2(MOOD_PRESETS[moodName]?.fog ?? 0x1a172b, 0.012);
  }

  scene.environmentIntensity = ["dread", "horror"].includes(moodName) ? 0.14 : 0.34;
  updateAtmosphere(atmosphereRig, {
    moodName,
    lightingName,
    effects,
    t,
    seed: storyboardSeed,
    outdoor: isOutdoorStage,
  });

  const twoToneKey = `${moodName}|${lightingName ?? ""}|${skyInfo?.key ?? ""}`;
  if (twoToneKey !== lastTwoToneKey) {
    for (const mat of twoToneWorldMaterials) {
      updateTwoToneUniforms(mat, { lighting: effectiveWorldLighting, mood: moodName });
    }
    const winTheme = skyInfo?.theme || "day";
    const winColor = winTheme === "night" ? 0x0f172a : winTheme === "sunset" ? 0xfdba74 : winTheme === "overcast" ? 0x94a3b8 : 0x7dd3fc;
    const winEmissive = winTheme === "night" ? 0x1e293b : winTheme === "sunset" ? 0xf97316 : winTheme === "overcast" ? 0x64748b : 0x38bdf8;
    const winEmissiveInt = winTheme === "night" ? 0.22 : winTheme === "sunset" ? 0.4 : winTheme === "overcast" ? 0.3 : 0.45;
    for (const st of stageMap.values()) {
      st.stageGroup?.traverse((obj) => {
        if (obj.userData?.isWindowGlass && obj.material) {
          obj.material.color?.setHex(winColor);
          obj.material.emissive?.setHex(winEmissive);
          obj.material.emissiveIntensity = winEmissiveInt;
        }
      });
    }
    lastTwoToneKey = twoToneKey;
  }

  // Outdoor linear horizon fog matching sky stop 0 for clean 20–40% aerial perspective haze
  if (isOutdoorStage && scene.fog?.isFog) {
    const fogScale = effects.includes("fog-heavy") ? 0.5 : 1.0;
    const isSunsetFog = skyInfo?.theme === "sunset";
    const isOvercastFog = skyInfo?.theme === "overcast";
    const isDarkFog = skyInfo?.theme === "night";
    const near = (isDarkFog ? 14 : isSunsetFog || isOvercastFog ? 20 : 24) * fogScale;
    const far = (isDarkFog ? 125 : isSunsetFog || isOvercastFog ? 165 : 185) * fogScale;
    scene.fog.color.set(horizonHex);
    scene.fog.near = near;
    scene.fog.far = far;
    if (scene.background?.set) {
      scene.background.set(horizonHex);
    }
  } else if (scene.fog?.isFogExp2) {
    scene.fog.density = Math.max(0.0085, Math.min(scene.fog.density, 0.0125));
  }

  const grade = getMoodPostGrade(moodName, lightingName, effects);
  renderer.toneMappingExposure = grade.exposure;
  updateGradeOverlay(grade, effects, t, storyboardSeed);

  // Solve active shot interactions BEFORE camera evaluation so camera tracks live actors & vehicles
  const activeIdx = activeObjects.findIndex((item) => item.shotId === targetId);
  const activeItem = activeIdx >= 0 ? activeObjects[activeIdx] : null;
  const rawShotObj = activeItem?.shot || shot || null;
  const activeShotObj = rawShotObj ? resolveShotWordTimestamps(rawShotObj, ctx) : null;

  const evaluateCameraForItem = (itemObj, shotObj, evalProgress, evalT, evalCtx = {}, preSolved = null) => {
    const itemStage = stageMap.get(itemObj?.stageKey) || activeStage;
    const itemStageCfg = itemStage?.config || activeStage.config;
    const solved = preSolved || (itemObj
      ? evaluateShotInteractions(
          shotObj,
          itemObj.propPlacements,
          itemObj.actorBasePlacements,
          evalProgress,
          itemObj.carryOver || null
        )
      : null);
    const isIndoorItem = !itemStageCfg.outdoor;
    const navMap = getStageNavMap(itemStage.name);
    const leftPortal = navMap?.portals?.find((pt) => pt.side === "left") || null;
    const hasLeftEntrance = Boolean(leftPortal);
    const camEvalActingMode =
      evalCtx?.actingMode !== undefined ? resolveActingMode(evalCtx.actingMode) : activeActingMode;
    const bounds = trackActiveSubjectBounds(solved, {
      actorBasePlacements: itemObj?.actorBasePlacements,
      propPlacements: itemObj?.propPlacements,
      mechanisms: shotObj?.mechanisms,
      stageOrigin: itemStageCfg.subjectOrigin,
      fallbackTarget: itemStageCfg.baseTarget,
      indoor: isIndoorItem,
      hasLeftEntrance,
      continuityState: evalCtx?.continuityState || null,
      useContinuity:
        camEvalActingMode === "preview" ||
        shotObj?.continuity === "continue" ||
        Boolean(evalCtx?.continuityState?.explicitContinue),
    });

    const charCount = itemObj ? itemObj.actorObjects.size : 0;
    const basePos = itemStageCfg.basePos;
    const railCfg =
      charCount >= 3 || (itemStageCfg.grounded && !itemStageCfg.macroWorld)
        ? { ...itemStageCfg, basePos: [basePos[0], basePos[1] + 0.18, basePos[2] + (charCount >= 3 ? 1.15 : 0.65)] }
        : itemStageCfg;

    const itemCamName = shotObj?.camera || "wide-establish";
    const itemFov = Math.max(WIDE_2DIN3D_FOV, itemStageCfg.fov);
    const durFromCtx = Number(evalCtx.windowEnd) > Number(evalCtx.windowStart)
      ? Number(evalCtx.windowEnd) - Number(evalCtx.windowStart)
      : null;
    const durFromShot = Number(shotObj?.durationSec) > 0 ? Number(shotObj.durationSec) : null;
    const evalDuration = durFromCtx || durFromShot || 3.0;

    let insertPoint = null;
    let mechanismFocus = null;
    const focusTgt = shotObj?.focusTarget;
    if (focusTgt && solved) {
      mechanismFocus = resolveMechanismCameraFocus(shotObj, focusTgt, evalProgress, itemStageCfg.subjectOrigin);
      if (mechanismFocus) {
        insertPoint = mechanismFocus.point;
      } else if (focusTgt === "feet" || focusTgt === "face") {
        const firstSt = [...solved.actorStates.values()][0];
        if (firstSt) insertPoint = [firstSt.x, firstSt.y + (focusTgt === "face" ? 1.55 : 0.22), firstSt.z];
      } else if (solved.actorStates.has(focusTgt)) {
        const st = solved.actorStates.get(focusTgt);
        insertPoint = [st.x, st.y + 1.35, st.z];
      } else if (itemObj?.propPlacements?.has(focusTgt)) {
        const pl = itemObj.propPlacements.get(focusTgt);
        insertPoint = [pl.x, pl.y + 0.55, pl.z];
      } else if (solved.itemStates?.has(focusTgt)) {
        const it = solved.itemStates.get(focusTgt);
        if (it.owner && solved.actorStates.has(it.owner)) {
          const ost = solved.actorStates.get(it.owner);
          insertPoint = [ost.x, ost.y + 1.05, ost.z];
        } else {
          insertPoint = [it.restPos[0], it.restPos[1] + 0.25, it.restPos[2]];
        }
      }
    }
    const hasInsertBeat =
      itemCamName === "insert" ||
      (Array.isArray(shotObj?.cameraBeats) && shotObj.cameraBeats.some((b) => b?.camera === "insert"));
    if (insertPoint === null && hasInsertBeat && solved) {
      for (const st of solved.actorStates.values()) {
        if (st.activeAction === "hand_over" && st.activeTarget && solved.actorStates.has(st.activeTarget)) {
          const recv = solved.actorStates.get(st.activeTarget);
          insertPoint = [(st.x + recv.x) * 0.5, (st.y + recv.y) * 0.5 + 1.05, (st.z + recv.z) * 0.5];
          break;
        }
      }
      if (insertPoint === null && itemObj?.actorBasePlacements) {
        for (const [aid, baseMeta] of itemObj.actorBasePlacements.entries()) {
          if (!baseMeta?.actor) continue;
          const handStep = normalizeActorSteps(baseMeta.actor, baseMeta).find(
            (s) => s.type === "hand_over" && s.target && solved.actorStates.has(s.target)
          );
          if (handStep && solved.actorStates.has(aid)) {
            const giver = solved.actorStates.get(aid);
            const recv = solved.actorStates.get(handStep.target);
            insertPoint = [(giver.x + recv.x) * 0.5, (giver.y + recv.y) * 0.5 + 1.05, (giver.z + recv.z) * 0.5];
            break;
          }
        }
      }
      if (insertPoint === null && solved.itemStates?.size > 0) {
        const firstIt = [...solved.itemStates.values()][0];
        if (firstIt.owner && solved.actorStates.has(firstIt.owner)) {
          const ost = solved.actorStates.get(firstIt.owner);
          insertPoint = [ost.x, ost.y + 1.05, ost.z];
        } else if (firstIt?.restPos) {
          insertPoint = [firstIt.restPos[0], firstIt.restPos[1] + 0.25, firstIt.restPos[2]];
        }
      }
      if (insertPoint === null) {
        insertPoint = [bounds.centroid[0], bounds.centroid[1] + 0.08, bounds.centroid[2]];
      }
    }

    const hasAccentWords = typeof shotObj?.t === "string" && shotObj.t.includes("[");
    const camEvalOpts = {
      fovDeg: itemFov,
      aspect: viewportWidth / viewportHeight,
      indoor: isIndoorItem,
      hasLeftEntrance,
      shot: shotObj,
      solved,
      actorBasePlacements: itemObj?.actorBasePlacements,
      fps: speechEnvelopeFps,
      shotDuration: evalDuration,
      kickAt: shotObj?.kickAt,
      insertPoint,
      insertHalfWidth: mechanismFocus?.halfWidth,
      insertHalfHeight: mechanismFocus?.halfHeight,
      insertHalfDepth: mechanismFocus?.halfDepth,
      punchPush: hasAccentWords && evalCtx.phase === "speech",
    };
    const evaluated = evaluateCameraBeats(
      shotObj || { camera: itemCamName },
      railCfg,
      evalProgress,
      evalT,
      bounds,
      evaluateCameraRail,
      camEvalOpts
    );
    return { camState: evaluated, bounds, solved, railCfg, camEvalOpts, camName: itemCamName, shotDuration: evalDuration };
  };

  let activeSolved = null;
  if (activeItem) {
    activeSolved = evaluateShotInteractions(
      activeShotObj,
      activeItem.propPlacements,
      activeItem.actorBasePlacements,
      progress,
      activeItem.carryOver || null
    );
    lastInteractionSnapshot = activeSolved;
  }

  const evalResult = evaluateCameraForItem(activeItem, activeShotObj || shot, progress, t, ctx, activeSolved);
  const subjectBounds = evalResult.bounds;
  const railCfg = evalResult.railCfg;
  const camName = evalResult.camName;
  const shotDuration = evalResult.shotDuration;
  const camEvalOpts = evalResult.camEvalOpts;
  let camState = evalResult.camState;

  const prevItem = activeIdx > 0 ? activeObjects[activeIdx - 1] : null;
  const canGlide =
    activeShotObj?.cameraContinuity === "glide" &&
    prevItem &&
    prevItem.stageKey === activeItem?.stageKey;
  if (canGlide) {
    const prevEval = evaluateCameraForItem(
      prevItem,
      prevItem.shot,
      1.0,
      Number.isFinite(Number(ctx.windowStart)) ? Math.max(0, Number(ctx.windowStart)) : Math.max(0, t),
      {}
    );
    const glided = interpolateCameraGlide(
      {
        pos: prevEval.camState.position,
        target: prevEval.camState.target,
        fov: prevEval.camState.fov,
      },
      {
        pos: camState.position,
        target: camState.target,
        fov: camState.fov,
      },
      progress
    );
    camState = {
      ...camState,
      position: glided.pos,
      target: glided.target,
      fov: glided.fov,
    };
  }

  const loopEnabled = Boolean(ctx?.loop ?? isLoopEnabled);
  const firstItem = activeObjects[0] || null;
  if (
    loopEnabled &&
    activeIdx >= 0 &&
    activeIdx === activeObjects.length - 1 &&
    firstItem &&
    firstItem.stageKey === activeItem?.stageKey &&
    progress > 0.85
  ) {
    const wrapU = Math.max(0, Math.min(1, (progress - 0.85) / 0.15));
    const firstStart = evaluateCameraForItem(firstItem, firstItem.shot, 0, 0, {});
    const wrapped = interpolateCameraGlide(
      {
        pos: camState.position,
        target: camState.target,
        fov: camState.fov,
      },
      {
        pos: firstStart.camState.position,
        target: firstStart.camState.target,
        fov: firstStart.camState.fov,
      },
      wrapU
    );
    camState = {
      ...camState,
      position: wrapped.pos,
      target: wrapped.target,
      fov: wrapped.fov,
    };
  }

  if (camera.far < 120) {
    camera.far = 280;
    camera.updateProjectionMatrix();
  }
  if (typeof camState?.fov === "number" && Number.isFinite(camState.fov) && camState.fov !== camera.fov) {
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(...camState.position);
  camera.rotation.z = 0;
  camera.lookAt(...camState.target);
  camera.updateMatrixWorld(true);
  cullSightLineBlockers(activeStage?.stageGroup, camState.position, camState.target, sightLineHiddenSet);
  fgFramingRig = updateForegroundFraming(
    THREE,
    scene,
    camera,
    fgFramingRig,
    resolveForegroundMode(activeShotObj?.foreground, storyboardAssets),
    subjectBounds,
    t
  );
  if (atmosphereRig?.skyDome) {
    atmosphereRig.skyDome.position.copy(camera.position);
  }

  let whipBlurVec = [0, 0];
  const hasWhipPan =
    (camName === "whip-pan" && activeShotObj?.whipPan !== false) ||
    Boolean(activeShotObj?.whipPan);
  if (hasWhipPan) {
    const safeFps = Math.max(1, Number(speechEnvelopeFps || 30));
    const dt = 1 / safeFps;
    const dp = dt / Math.max(0.25, shotDuration);
    const pPrev = Math.max(0, progress - dp);
    const pNext = Math.min(1, progress + dp);
    const stepFrames = Math.max(1e-4, (pNext - pPrev) / dp);
    const camPrev = evaluate2d3dCamera(
      camName,
      railCfg,
      pPrev,
      Math.max(0, t - dt),
      subjectBounds,
      evaluateCameraRail,
      camEvalOpts
    );
    const camNext = evaluate2d3dCamera(
      camName,
      railCfg,
      pNext,
      t + dt,
      subjectBounds,
      evaluateCameraRail,
      camEvalOpts
    );
    if (!whipProbeCam) {
      whipProbeCam = new THREE.PerspectiveCamera(
        desiredFov,
        viewportWidth / viewportHeight,
        camera.near ?? 0.1,
        camera.far ?? 280
      );
    }
    whipProbeCam.aspect = camera.aspect;
    whipProbeCam.near = camera.near;
    whipProbeCam.far = camera.far;
    whipProbeCam.updateProjectionMatrix();

    const [cx, cy, cz] = subjectBounds.centroid;
    const targetVec = new THREE.Vector3(cx, cy, cz);
    const projectUv = (cs) => {
      const fov = typeof cs?.fov === "number" && Number.isFinite(cs.fov) ? cs.fov : desiredFov;
      if (whipProbeCam.fov !== fov) {
        whipProbeCam.fov = fov;
        whipProbeCam.updateProjectionMatrix();
      }
      whipProbeCam.position.set(...cs.position);
      whipProbeCam.lookAt(...cs.target);
      whipProbeCam.updateMatrixWorld(true);
      if (typeof cs?.roll === "number" && Number.isFinite(cs.roll) && cs.roll !== 0) {
        whipProbeCam.rotateZ(cs.roll);
        whipProbeCam.updateMatrixWorld(true);
      }
      const pProj = targetVec.clone().project(whipProbeCam);
      return [pProj.x * 0.5 + 0.5, pProj.y * 0.5 + 0.5];
    };
    const uvPrev = projectUv(camPrev);
    const uvNext = projectUv(camNext);
    let vx = (uvNext[0] - uvPrev[0]) / stepFrames;
    let vy = (uvNext[1] - uvPrev[1]) / stepFrames;
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) {
      vx = 0;
      vy = 0;
    }
    const len = Math.hypot(vx, vy);
    if (len > 0.06) {
      const sc = 0.06 / len;
      vx *= sc;
      vy *= sc;
    }
    whipBlurVec = [vx, vy];
  }

  const camRight3D = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  if (camRight3D.lengthSq() > 1e-6) camRight3D.normalize();
  else camRight3D.set(1, 0, 0);
  const camUp3D = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  if (camUp3D.lengthSq() > 1e-6) camUp3D.normalize();
  else camUp3D.set(0, 1, 0);
  const camForward3D = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  if (camForward3D.lengthSq() > 1e-6) camForward3D.normalize();
  else camForward3D.set(0, 0, -1);

  const camRight = camRight3D.clone();
  camRight.y = 0;
  if (camRight.lengthSq() > 1e-6) camRight.normalize();
  else camRight.set(1, 0, 0);
  const camForward = camForward3D.clone();
  camForward.y = 0;
  if (camForward.lengthSq() > 1e-6) camForward.normalize();
  else camForward.set(0, 0, -1);
  if (typeof camState.roll === "number" && Number.isFinite(camState.roll) && camState.roll !== 0) {
    camera.rotateZ(camState.roll);
    camera.updateMatrixWorld(true);
  }
  const actorForward = new THREE.Vector3();

  // Dynamic keyLight shadow frustum tracking active subject bounds + cardShade sun direction
  const keyLight = atmosphereRig?.lights?.keyLight;
  const keyDir = new THREE.Vector3(0.45, 0.72, 0.52).normalize();
  if (keyLight) {
    if (keyLight.position.lengthSq() > 1e-6) {
      keyDir.copy(keyLight.position).normalize();
    }
    const [cx, cy, cz] = subjectBounds.centroid;
    const camDist = Math.hypot(
      camera.position.x - cx,
      camera.position.y - cy,
      camera.position.z - cz
    );
    const Rr = Math.min(95, Math.max(12, camDist * 1.15 + 7));
    const sunDist = Math.max(40, Rr * 2.2);
    keyLight.target.position.set(cx, cy, cz);
    keyLight.position.set(
      cx + keyDir.x * sunDist,
      cy + keyDir.y * sunDist,
      cz + keyDir.z * sunDist
    );
    const sc = keyLight.shadow.camera;
    sc.left = -Rr;
    sc.right = Rr;
    sc.top = Rr;
    sc.bottom = -Rr;
    sc.near = Math.max(1, sunDist - Rr * 1.6);
    sc.far = sunDist + Rr * 1.8;
    sc.updateProjectionMatrix();
    keyLight.shadow.normalBias = 0.02 * (Rr / 12);
    keyLight.updateMatrixWorld(true);
    keyLight.target.updateMatrixWorld(true);
  }

  const sunDirViewX = keyDir.dot(camRight);
  const horizLen = Math.hypot(keyDir.x, keyDir.z);
  const awayX = horizLen > 1e-4 ? -keyDir.x / horizLen : 0;
  const awayZ = horizLen > 1e-4 ? -keyDir.z / horizLen : 0.02;
  const sunElev = Math.max(0.15, Math.min(0.98, keyDir.y));
  const shadowOffsetDist = Math.min(0.16, Math.max(0.04, 0.06 / Math.tan(Math.asin(sunElev))));
  const shadowDx = awayX * shadowOffsetDist;
  const shadowDz = awayZ * shadowOffsetDist;

  const actorWorldPos = new THREE.Vector3();
  const isCloseCamera = CLOSE_BILLBOARD_CAMERAS.has(camName);

  for (const item of activeObjects) {
    const isVisible = item.shotId === targetId;
    item.group.visible = isVisible;
    if (!isVisible) {
      for (const rig of item.actorObjects?.values() || []) rig.releaseCanvas?.();
      for (const { rig } of item.actorWorlds?.values() || []) rig.releaseCanvas?.();
      continue;
    }

    item.group.rotation.y = 0;
    item.group.position.y = activeStage.config.subjectOrigin[1];

    const effectiveItemShot = item.shot || shot;
    const solved = item === activeItem && activeSolved
      ? activeSolved
      : evaluateShotInteractions(
          effectiveItemShot,
          item.propPlacements,
          item.actorBasePlacements,
          progress,
          item.carryOver || null
        );
    lastInteractionSnapshot = solved;

    const rawLeadFrames = effectiveItemShot?.reactionLeadFrames;
    const leadFrames = Math.max(
      0,
      Math.min(
        3,
        rawLeadFrames !== undefined && rawLeadFrames !== null && Number.isFinite(Number(rawLeadFrames))
          ? Number(rawLeadFrames)
          : 2
      )
    );
    const safeFps = Math.max(1, Number(speechEnvelopeFps || 30));
    const leadSec = leadFrames / safeFps;
    const exprProgress = Math.min(1, progress + leadSec / Math.max(0.25, shotDuration));
    const phase = ctx.phase || (isSpeech ? "speech" : "lead");
    const timeToSpeechSec =
      ctx.timeToSpeechSec !== undefined && Number.isFinite(Number(ctx.timeToSpeechSec))
        ? Math.max(0, Number(ctx.timeToSpeechSec))
        : ctx.chunk?.start !== undefined && Number.isFinite(Number(ctx.chunk.start))
          ? Math.max(0, Number(ctx.chunk.start) - t)
          : Infinity;
    const timeToEndSec =
      ctx.timeToEndSec !== undefined && Number.isFinite(Number(ctx.timeToEndSec))
        ? Math.max(0, Number(ctx.timeToEndSec))
        : ctx.windowEnd !== undefined && Number.isFinite(Number(ctx.windowEnd))
          ? Math.max(0, Number(ctx.windowEnd) - t)
          : Infinity;
    const nextShot = ctx.nextShot || null;
    const isAnticipatingSpeech = leadSec > 0 && phase === "lead" && timeToSpeechSec <= leadSec;
    const isTailCue = leadSec > 0 && Boolean(nextShot) && timeToEndSec <= leadSec;

    const exprSolved =
      leadSec > 0 && exprProgress > progress + 1e-6
        ? evaluateShotInteractions(
            effectiveItemShot,
            item.propPlacements,
            item.actorBasePlacements,
            exprProgress,
            item.carryOver || null
          )
        : solved;

    const impactActorPositions = [];
    let hasUpcomingKickAt = false;
    if (leadSec > 0 && exprProgress > progress + 1e-6) {
      const rawKick =
        effectiveItemShot?.kickAt ??
        (typeof effectiveItemShot?.impact === "object"
          ? (effectiveItemShot.impact?.kickAt ?? effectiveItemShot.impact?.at ?? effectiveItemShot.impact?.progress)
          : effectiveItemShot?.impact);
      if (typeof rawKick === "number" && Number.isFinite(rawKick) && progress < rawKick && exprProgress >= rawKick) {
        hasUpcomingKickAt = true;
      }
      for (const [aid, baseMeta] of item.actorBasePlacements.entries()) {
        const curSt = solved.actorStates.get(aid);
        const futSt = exprSolved.actorStates.get(aid);
        if (!curSt || !futSt) continue;
        let actorHasImpactLead =
          (IMPACT_ANTICIPATION_ACTIONS.has(futSt.activeAction) && curSt.activeAction !== futSt.activeAction) ||
          (IMPACT_ANTICIPATION_ACTIONS.has(futSt.pose) && curSt.pose !== futSt.pose) ||
          ((futSt.hitReact?.amount ?? 0) > 0.08 && (curSt.hitReact?.amount ?? 0) <= 0.08);
        if (!actorHasImpactLead && baseMeta?.actor) {
          for (const step of normalizeActorSteps(baseMeta.actor, baseMeta)) {
            if (!IMPACT_ANTICIPATION_ACTIONS.has(step.type)) continue;
            const dur = Math.max(0.001, step.end - step.start);
            if (step.type === "drop_spill") {
              const dropP = step.start + dur * 0.15;
              const impactP = step.start + dur * 0.44;
              if (
                (progress < step.start && exprProgress >= step.start) ||
                (progress < dropP && exprProgress >= dropP) ||
                (progress < impactP && exprProgress >= impactP)
              ) {
                actorHasImpactLead = true;
                break;
              }
            } else if (progress < step.start && exprProgress >= step.start) {
              actorHasImpactLead = true;
              break;
            }
          }
        }
        if (actorHasImpactLead) {
          impactActorPositions.push({ actorId: aid, x: futSt.x, z: futSt.z });
        }
      }
    }

    // Map owned world-space item per actor + track active hand_over bridges (u in [0.35..0.65])
    const actorHeldItem = new Map();
    for (const [itemId, itState] of solved.itemStates.entries()) {
      if (itState.owner) {
        actorHeldItem.set(itState.owner, item.itemTypes.get(itemId) || itemId);
      }
    }
    const managedItemTypes = new Set(item.itemTypes ? item.itemTypes.values() : []);
    const activeBridgeActors = new Set();
    for (const [aid, ast] of solved.actorStates.entries()) {
      if (
        ast.activeAction === "hand_over" &&
        ast.activeTarget &&
        ast.actionProgress >= 0.35 &&
        ast.actionProgress <= 0.65
      ) {
        activeBridgeActors.add(aid);
        activeBridgeActors.add(ast.activeTarget);
      }
    }

    const actorEntries = [...item.actorObjects.entries()];
    const hasExplicitSpeaker = actorEntries.some(([aid, r]) => {
      const ab = item.actorBasePlacements.get(aid)?.actor;
      return (ab?.talking ?? r.group.userData.talkingOverride) === true;
    });
    let speakerActorId = null;
    for (let si = 0; si < actorEntries.length; si++) {
      const [aid, r] = actorEntries[si];
      const ab = item.actorBasePlacements.get(aid)?.actor;
      const isSpk = resolveActorDesignatedSpeaker({
        shot: activeShotObj,
        actorId: aid,
        actor: ab,
        talkingOverride: r.group.userData.talkingOverride,
        hasExplicitSpeaker,
        hasCastOrSpeakers: storyboardHasCastOrSpeakers,
        actorCount: actorEntries.length,
        index: si,
      });
      if (isSpk) {
        speakerActorId = aid;
        break;
      }
    }

    actorEntries.forEach(([actorId, rig], idx) => {
      const st = solved.actorStates.get(actorId);
      if (!st) return;
      const exprSt = exprSolved?.actorStates?.get(actorId) || st;
      const baseMeta = item.actorBasePlacements.get(actorId);
      const baseScale = Number(baseMeta?.scale ?? 1.0);
      const vehType = st.ridingVehicle ? item.propPlacements.get(st.ridingVehicle)?.rendererType : null;
      const seatTune = vehType ? VEHICLE_SEAT_TUNE[vehType] : null;
      const yFinal = seatTune
        ? (st.seatHeight > 0 ? st.y + Math.max(0, st.seatHeight - (seatTune.hipOffset ?? 0.30)) : Math.max(0, st.y))
        : st.y;
      rig.group.position.set(st.x, yFinal, st.z);
      rig.group.rotation.y = st.rotationY;
      rig.group.scale.setScalar(seatTune ? baseScale * seatTune.scaleMul : baseScale);
      if (rig.shadowMesh) {
        rig.shadowMesh.visible = !seatTune;
      }
      rig.group.updateWorldMatrix?.(true, false);
      if (typeof rig.group.getWorldPosition === "function") {
        rig.group.getWorldPosition(actorWorldPos);
      } else {
        actorWorldPos.set(
          (item.group.position?.x || 0) + st.x,
          (item.group.position?.y || 0) + yFinal,
          (item.group.position?.z || 0) + st.z
        );
      }
      const camDist =
        typeof camera.position.distanceTo === "function"
          ? camera.position.distanceTo(actorWorldPos)
          : Math.hypot(
              camera.position.x - actorWorldPos.x,
              camera.position.y - actorWorldPos.y,
              camera.position.z - actorWorldPos.z
            );

      const actorBase = baseMeta?.actor;
      const isDesignatedSpeaker = resolveActorDesignatedSpeaker({
        shot: activeShotObj,
        actorId,
        actor: actorBase,
        talkingOverride: rig.group.userData.talkingOverride,
        hasExplicitSpeaker,
        hasCastOrSpeakers: storyboardHasCastOrSpeakers,
        actorCount: actorEntries.length,
        index: idx,
      });
      const talking = isDesignatedSpeaker && (isSpeech || isAnticipatingSpeech);
      const effectiveSpeechAmp = isSpeech
        ? speechAmp
        : isDesignatedSpeaker && isAnticipatingSpeech
          ? (speechAmp !== null ? Math.max(0.26, speechAmp) : 0.26)
          : speechAmp;

      // Determine screen-relative facing, back-view, and local eye gaze for 2D character drawing
      const effectiveActingMode =
        ctx?.actingMode !== undefined ? resolveActingMode(ctx.actingMode) : activeActingMode;
      const shotContinuity = ctx?.continuityState || null;
      const rawActorCont = shotContinuity
        ? getActorContinuityFromShotState(shotContinuity, actorId, actorBase?.cast || null)
        : null;
      const useP1cContinuity = Boolean(
        rawActorCont &&
        !shotContinuity.reset &&
        (effectiveActingMode === "preview" || activeShotObj?.continuity === "continue" || shotContinuity.explicitContinue)
      );
      const actorContinuity = useP1cContinuity ? rawActorCont : null;
      const hasOwnDef = (obj, k) =>
        Boolean(obj && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined);
      const hasExplicitLookAt = hasOwnDef(actorBase, "lookAt");
      const hasExplicitFacing =
        hasOwnDef(actorBase, "facingDir") ||
        (typeof actorBase?.facing === "string" &&
          (actorBase.facing.toLowerCase().includes("left") || actorBase.facing.toLowerCase().includes("right")));

      actorForward.set(Math.sin(st.rotationY), 0, Math.cos(st.rotationY));
      const dotRight = actorForward.dot(camRight);
      const dotForward = actorForward.dot(camForward);
      const dead = st.isWalking ? 0.14 : 0.35;
      const baseFacingDir = Math.abs(dotRight) <= dead ? 1 : dotRight < 0 ? -1 : 1;
      const facingDir =
        !hasExplicitFacing && Math.abs(dotRight) <= dead && actorContinuity?.facingDir
          ? actorContinuity.facingDir
          : baseFacingDir;
      const inVehicle =
        st.activeAction === "ride_moto" || st.pose === "ride_moto"
          ? "moto"
          : st.activeAction === "drive_car" || st.pose === "drive_car"
            ? "car"
            : null;
      const frontView = Boolean(inVehicle && dotForward < -0.4 && Math.abs(dotRight) <= 0.5);
      const leadLookAtYaw =
        leadSec > 0 && Math.abs(exprSt.lookAtYaw || 0) > Math.abs(st.lookAtYaw || 0) + 0.05
          ? exprSt.lookAtYaw
          : st.lookAtYaw;
      const headYaw = st.rotationY + (leadLookAtYaw || 0);
      const headDotRight = Math.sin(headYaw) * camRight.x + Math.cos(headYaw) * camRight.z;
      let derivedLookAt = hasExplicitLookAt
        ? (actorBase.lookAt || null)
        : (actorContinuity?.lookAt || null);
      if (frontView && Math.abs(dotRight) <= 0.35) {
        derivedLookAt = "camera";
      } else if (derivedLookAt === "camera") {
        derivedLookAt = hasExplicitLookAt ? null : "camera";
      } else if (Math.abs(headDotRight) > 0.18 && (hasExplicitLookAt || !actorContinuity?.lookAt)) {
        const screenLook = headDotRight < 0 ? -1 : 1;
        derivedLookAt = screenLook * facingDir > 0 ? "right" : "left";
      } else if (derivedLookAt === "left" || derivedLookAt === "right") {
        const screenLook = derivedLookAt === "left" ? -1 : 1;
        derivedLookAt = screenLook * facingDir > 0 ? "right" : "left";
      }

      const steerLookTowardWorldPos = (wx, wz) => {
        const dx = wx - st.x;
        const dz = wz - st.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0.05) return;
        const dot = (dx / d) * camRight.x + (dz / d) * camRight.z;
        if (Math.abs(dot) > 0.14) {
          const screenLook = dot < 0 ? -1 : 1;
          derivedLookAt = screenLook * facingDir > 0 ? "right" : "left";
        }
      };

      const isMovingLocomotion =
        st.activeAction === "walk" ||
        st.activeAction === "walking" ||
        st.activeAction === "run" ||
        st.activeAction === "running" ||
        st.activeAction === "approach_walk" ||
        st.activeAction === "approach_run" ||
        st.pose === "walking" ||
        st.pose === "running";
      if (!hasExplicitLookAt && !actorContinuity?.lookAt && !frontView && !isMovingLocomotion) {
        if (actorEntries.length >= 2) {
          if (!isDesignatedSpeaker && speakerActorId && solved.actorStates.has(speakerActorId)) {
            const spk = solved.actorStates.get(speakerActorId);
            steerLookTowardWorldPos(spk.x, spk.z);
          } else {
            let nearest = null;
            let bestDist = Infinity;
            for (const [otherId] of actorEntries) {
              if (otherId === actorId) continue;
              const ost = solved.actorStates.get(otherId);
              if (!ost) continue;
              const d = Math.hypot(ost.x - st.x, ost.z - st.z);
              if (d < bestDist) {
                bestDist = d;
                nearest = ost;
              }
            }
            if (nearest) {
              steerLookTowardWorldPos(nearest.x, nearest.z);
            }
          }
        } else if (isAnticipatingSpeech && isDesignatedSpeaker && derivedLookAt === null) {
          derivedLookAt = "camera";
        }
      }

      const hasExplicitExpression = hasOwnDef(actorBase, "expression") || hasOwnDef(actorBase, "emotion");
      let effectiveExpression =
        actorBase?.expression ||
        actorBase?.emotion ||
        (!hasExplicitExpression ? actorContinuity?.emotion : null) ||
        null;
      let prevExpressionBeat = effectiveExpression || "neutral";
      let exprBeatProgress = 1;
      const exprBeats = Array.isArray(activeShotObj?.actors?.[idx]?.expressionBeats)
        ? activeShotObj.actors[idx].expressionBeats
        : Array.isArray(actorBase?.expressionBeats)
          ? actorBase.expressionBeats
          : null;
      if (exprBeats && exprBeats.length > 0) {
        const sortedBeats = [...exprBeats].sort((a, b) => Number(a.at ?? 0) - Number(b.at ?? 0));
        const blendDurU = Math.min(0.18, 0.22 / Math.max(0.25, Number(shotDuration) || 1));
        for (const eb of sortedBeats) {
          const ebAt = Number(eb.at ?? 0);
          if (progress >= ebAt && eb.expression) {
            prevExpressionBeat = effectiveExpression || "neutral";
            effectiveExpression = eb.expression;
            exprBeatProgress = blendDurU > 1e-4 ? Math.max(0, Math.min(1, (progress - ebAt) / blendDurU)) : 1;
          }
        }
      }
      if (impactActorPositions.length > 0 || hasUpcomingKickAt) {
        if (!effectiveExpression || effectiveExpression === "neutral") {
          effectiveExpression = "surprised";
        }
        if (!actorBase?.lookAt && !frontView && impactActorPositions.length > 0) {
          const peerImpact = impactActorPositions.find((p) => p.actorId !== actorId);
          if (peerImpact) {
            steerLookTowardWorldPos(peerImpact.x, peerImpact.z);
          }
        }
      }

      if (isTailCue) {
        const nextActors = Array.isArray(nextShot?.actors) ? nextShot.actors : [];
        const nextActorSpec =
          nextActors.find((a) => a?.id && a.id === actorId) ||
          (actorBase?.cast ? nextActors.find((a) => a?.cast === actorBase.cast) : null) ||
          (nextActors.length === 1 && actorEntries.length === 1 ? nextActors[0] : null);
        const tailExpr = inferCueExpressionFromActorSpec(nextActorSpec);
        if (tailExpr) {
          effectiveExpression = tailExpr;
        }
        if (nextActorSpec?.lookAt === "camera") {
          derivedLookAt = "camera";
        } else if (nextActorSpec?.lookAt === "left" || nextActorSpec?.lookAt === "right") {
          const screenLook = nextActorSpec.lookAt === "left" ? -1 : 1;
          derivedLookAt = screenLook * facingDir > 0 ? "right" : "left";
        } else if (!actorBase?.lookAt && !frontView) {
          const incomingCueActor = nextActors.find(
            (a) =>
              a &&
              a !== nextActorSpec &&
              (a.enterFrom === "left" ||
                a.enterFrom === "right" ||
                (a.talking === true && (a.at === "left" || a.at === "right")))
          );
          if (incomingCueActor) {
            const cueSide = incomingCueActor.enterFrom || incomingCueActor.at;
            const screenLook = cueSide === "left" ? -1 : 1;
            derivedLookAt = screenLook * facingDir > 0 ? "right" : "left";
          }
        }
      }

      const hasExplicitHold = hasOwnDef(actorBase, "hold");
      const fallbackHold =
        actorBase?.hold && !managedItemTypes.has(actorBase.hold)
          ? actorBase.hold
          : (!hasExplicitHold && actorContinuity?.heldItem && !managedItemTypes.has(actorContinuity.heldItem)
              ? actorContinuity.heldItem
              : null);
      let holdItem = activeBridgeActors.has(actorId) ? null : (actorHeldItem.get(actorId) || fallbackHold);
      if (actorBase) {
        for (const step of normalizeActorSteps(actorBase, item.actorBasePlacements.get(actorId))) {
          const dur = Math.max(0.001, step.end - step.start);
          if ((step.type === "drop_spill" && progress >= step.start + dur * 0.15) ||
              ((step.type === "throw_at" || step.type === "splash_throw") && progress >= step.start + dur * 0.35) ||
              ((step.type === "put_down" || step.type === "drop" || step.type === "release" || step.type === "discard") && progress >= step.start + dur * 0.5)) {
            holdItem = null;
            break;
          }
        }
      }

      let animAction = st.activeAction;
      const isFallOrLaunch =
        st.pose === "knockback" ||
        st.pose === "fall_down" ||
        st.pose === "hit_launch" ||
        animAction === "knockback" ||
        animAction === "fall_down" ||
        animAction === "hit_launch";
      let pose = dotForward > (Math.abs(dotRight) > 0.42 ? 0.76 : 0.58) && !inVehicle && !st.ridingVehicle && !isFallOrLaunch ? "back-view" : st.pose;
      if (!st.isWalking) {
        if (pose === "walking" || pose === "running") {
          pose = "idle";
        }
        if (["walk", "walking", "run", "running", "sneak"].includes(animAction)) {
          animAction = null;
        }
      }
      const isBackView = pose === "back-view" || Boolean(actorBase?.silhouette);
  const bodyHeightScaled = Number(baseMeta?.height ?? 1.0) * baseScale;
      const rigMetrics = baseMeta?.rigMetrics || computeCharacterRigMetrics(baseMeta?.look, {
        actorScale: baseScale,
        faceStyle: actorBase?.faceStyle || baseMeta?.look?.face?.style || null,
        pose: st.pose,
        action: st.activeAction,
      });
      const ox = Number(item.group.position?.x || 0);
      const oy = Number(item.group.position?.y || 0);
      const oz = Number(item.group.position?.z || 0);
      const frameW = Math.max(1, Number(ctx?.layoutTargets?.frame?.width || viewportWidth));
      const frameH = Math.max(1, Number(ctx?.layoutTargets?.frame?.height || viewportHeight));
      let rawIkTarget = st.activeTarget ?? st.target ?? actorBase?.target ?? activeShotObj?.target ?? null;
      if (rawIkTarget === null && !hasOwnDef(actorBase, "target") && !hasOwnDef(activeShotObj, "target") && actorContinuity?.target != null) {
        const carriedTgt = actorContinuity.target;
        if (Array.isArray(carriedTgt)) {
          rawIkTarget = [...carriedTgt];
        } else if (typeof carriedTgt === "string") {
          const carriedLayout = lookupLayoutTarget(ctx?.layoutTargets, carriedTgt);
          const hasWorldRef =
            item.propPlacements?.has(carriedTgt) ||
            solved.actorStates?.has(carriedTgt) ||
            (Array.isArray(activeShotObj?.mechanisms) && activeShotObj.mechanisms.some((m) => m && (m.id === carriedTgt || carriedTgt.startsWith(`${m.id}.`))));
          if (hasWorldRef || (carriedLayout?.rect && !carriedLayout?.missingAnchor) || !carriedTgt.includes(".")) {
            rawIkTarget = carriedTgt;
          }
        }
      }
      const layoutTargetEntry = lookupLayoutTarget(ctx?.layoutTargets, rawIkTarget);
      const resolvedIkTarget =
        typeof rawIkTarget === "string"
          ? resolveNamedIkTargetPos(
              rawIkTarget,
              { x: st.x, y: yFinal, z: st.z },
              activeShotObj || effectiveItemShot,
              {
                assets: storyboardAssets,
                camPos: camera?.position,
                camRight: camRight3D,
                camUp: camUp3D,
                camForward: camForward3D,
                fovDeg: camera?.fov,
                aspect: camera?.aspect || (viewportWidth / viewportHeight),
                layoutTargets: ctx?.layoutTargets || null,
                overlayRect: actorBase?.overlayRect ?? activeShotObj?.overlayRect ?? ctx?.foregroundOverlay ?? null,
                side: actorBase?.side || actorBase?.hand || null,
                verticalFrac: actorBase?.verticalFrac,
                bodyHeight: bodyHeightScaled,
                shoulderY: rigMetrics.world.shoulderY,
                actorStates: solved.actorStates,
                propPlacements: item.propPlacements,
              }
            ) ?? rawIkTarget
          : rawIkTarget;
      const ikRaw = resolveActorIkTarget(
        {
          ...st,
          x: st.x,
          y: yFinal,
          z: st.z,
          rotationY: st.rotationY,
          side: actorBase?.side || actorBase?.hand,
          target: resolvedIkTarget,
          activeTarget: resolvedIkTarget,
        },
        activeShotObj || effectiveItemShot,
        progress,
        t,
        {
          durationSec: shotDuration,
          bodyHeight: bodyHeightScaled,
          camRight: camRight3D,
          actorStates: solved.actorStates,
          propPlacements: item.propPlacements,
        }
      );

      // P1-B preview acting plan (strictly bypassed in legacy mode).
      let actingState = null;
      let actingStyleUsed = null;
      if (effectiveActingMode === "preview") {
        const castDef =
          (actorBase?.cast && storyboardCast?.[actorBase.cast]) ||
          storyboardCast?.[actorId] ||
          null;
        actingStyleUsed = resolveActingStyle(
          actorBase?.actingStyle || castDef?.actingStyle || activeShotObj?.actingStyle || actorContinuity?.actingStyle || "natural"
        );
        const durSec = Math.max(0.001, Number(shotDuration) || 1);
        const sortedSteps = actorBase
          ? normalizeActorSteps(actorBase, baseMeta).sort((a, b) => a.start - b.start)
          : [];
        let activeStepIdx = -1;
        for (let si = 0; si < sortedSteps.length; si++) {
          const step = sortedSteps[si];
          if (progress >= step.start && progress <= step.end + 1e-6) {
            activeStepIdx = si;
          }
        }
        const activeStep = activeStepIdx >= 0 ? sortedSteps[activeStepIdx] : null;
        const prevStep = activeStepIdx > 0 ? sortedSteps[activeStepIdx - 1] : null;
        const nextStep = activeStepIdx >= 0 && activeStepIdx + 1 < sortedSteps.length ? sortedSteps[activeStepIdx + 1] : null;
        const plannedAction =
          activeStep?.type ||
          (ikRaw?.active && ikRaw.mode === "point_at" ? "point_at" : null) ||
          animAction ||
          (st.isWalking ? "walk" : pose || "idle");
        const stepStartSec = activeStep ? activeStep.start * durSec : 0;
        const stepEndSec = activeStep ? activeStep.end * durSec : durSec;
        const tLocalSec = progress * durSec;
        const rawIntensity = actorBase?.acting?.intensity ?? activeShotObj?.acting?.intensity;
        actingState = planActionActing({
          action: plannedAction,
          start: stepStartSec,
          end: stepEndSec,
          t: tLocalSec,
          markers: Array.isArray(activeStep?.markers)
            ? activeStep.markers
            : Array.isArray(activeShotObj?.markers)
              ? activeShotObj.markers
              : undefined,
          emotion: effectiveExpression,
          expression: effectiveExpression,
          prevAction: prevStep?.type || actorContinuity?.prevAction || null,
          nextAction: nextStep?.type || actorContinuity?.nextAction || null,
          actingStyle: actingStyleUsed,
          intensity: rawIntensity,
          hasHold: Boolean(holdItem),
          isSitting: pose === "sitting" || animAction === "sit_talk",
          isRunning:
            animAction === "run" ||
            animAction === "running" ||
            animAction === "approach_run" ||
            pose === "running",
          isSpeaker: talking,
          facingDir,
          actingMode: "preview",
        });
        if (actingState?.active && exprBeatProgress < 0.999 && prevExpressionBeat !== effectiveExpression) {
          const exprBlend = blendExpressionParams(prevExpressionBeat, effectiveExpression || "neutral", exprBeatProgress);
          actingState = {
            ...actingState,
            exprBlend,
            browLift: Math.max(-1, Math.min(1, Number(actingState.browLift || 0) * 0.4 + Number(exprBlend.browLift || 0) * 0.6)),
            mouthCorner: Math.max(-1, Math.min(1, Number(actingState.mouthCorner || 0) * 0.4 + Number(exprBlend.mouthCorner || 0) * 0.6)),
          };
        }
        actingState = attenuateActingForCamera(actingState, camState?.cameraTrace?.preset || camName);
      }

      const computeTransformedShoulderWorld = (useFrontArm, fDir) => {
        const localShX = useFrontArm ? rigMetrics.local.shR : rigMetrics.local.shL;
        if (!actingState?.active) {
          const wShX = (useFrontArm ? rigMetrics.world.rightShoulderX : rigMetrics.world.leftShoulderX) * fDir;
          return [
            ox + st.x + camRight3D.x * wShX,
            oy + yFinal + rigMetrics.world.shoulderY,
            oz + st.z + camRight3D.z * wShX,
          ];
        }
        const isSittingNow = pose === "sitting" || animAction === "sit_talk";
        const isRunningNow =
          animAction === "run" ||
          animAction === "running" ||
          animAction === "approach_run" ||
          pose === "running";
        const off = computeActingLocalOffsets(actingState, {
          facingDir: fDir,
          torsoW: rigMetrics.local.torsoW,
          allowContrapposto: !isSittingNow && !isRunningNow && !st.isWalking && !inVehicle,
        });
        const leanRad = ((Number(actorBase?.leanDeg) || 0) * Math.PI) / 180 + off.torsoLeanRad;
        const shrugLiftPx = Math.max(0, Math.min(1, Number(actorBase?.shoulderShrug) || 0)) * 14;
        const shTilt = useFrontArm ? off.shoulderTiltPx : -off.shoulderTiltPx;
        const localShY = rigMetrics.local.armShoulderY - shrugLiftPx - off.shoulderLiftPx + shTilt;
        const hipYLocal = rigMetrics.local.hipY;
        const rx = localShX;
        const ry = localShY - hipYLocal;
        const cL = Math.cos(leanRad);
        const sL = Math.sin(leanRad);
        const finalLocalX = (off.hipShiftLocalX + rx * cL - ry * sL) * off.stretchX;
        const finalLocalY = (hipYLocal + rx * sL + ry * cL) * off.squashY;
        const screenShX = finalLocalX * fDir * rigMetrics.pxToM;
        const screenShY = -finalLocalY * rigMetrics.pxToM;
        return [
          ox + st.x + camRight3D.x * screenShX,
          oy + yFinal + screenShY,
          oz + st.z + camRight3D.z * screenShX,
        ];
      };

      let effectiveIk = null;
      let effectiveFacingDir = facingDir;
      let activeShoulderWorld = null;
      let activeTargetRectNorm = layoutTargetEntry?.rect || null;
      const missingAnchor = Boolean(layoutTargetEntry?.missingAnchor);
      if (ikRaw.active && ikRaw.targetPos && ikRaw.shoulderPos) {
        const targetWorldPt = [
          ox + ikRaw.targetPos[0],
          oy + ikRaw.targetPos[1],
          oz + ikRaw.targetPos[2],
        ];
        // Refine facing direction & exact rendered shoulder/aimAngle2D in aspect-correct pixel space
        const prelimDx =
          (ikRaw.targetPos[0] - ikRaw.shoulderPos[0]) * camRight.x +
          (ikRaw.targetPos[2] - ikRaw.shoulderPos[2]) * camRight.z;
        const prelimDy = ikRaw.targetPos[1] - ikRaw.shoulderPos[1];
        let aimAngle2D = Math.atan2(prelimDy, prelimDx);
        if (!actorBase?.facing && Math.abs(dotRight) <= 0.35) {
          effectiveFacingDir = prelimDx < -0.05 ? -1 : 1;
        }
        const computeActiveShoulderWorld = (aimRad) => {
          const useFrontArm = Math.cos(aimRad) * effectiveFacingDir >= -0.25;
          return computeTransformedShoulderWorld(useFrontArm, effectiveFacingDir);
        };

        activeShoulderWorld = computeActiveShoulderWorld(aimAngle2D);
        // Project exact shoulder and target center to output-normalized coords for true aspect-corrected angle
        let targetNormCenter = activeTargetRectNorm
          ? {
              x: activeTargetRectNorm.x + activeTargetRectNorm.w * 0.5,
              y: activeTargetRectNorm.y + activeTargetRectNorm.h * 0.5,
            }
          : null;
        if (!targetNormCenter) {
          const tProj = projectWorldPoint(targetWorldPt[0], targetWorldPt[1], targetWorldPt[2]);
          if (tProj.visible || Number.isFinite(tProj.x)) {
            targetNormCenter = { x: tProj.x / viewportWidth, y: tProj.y / viewportHeight };
          }
        }
        if (targetNormCenter) {
          for (let iter = 0; iter < 2; iter++) {
            const sProj = projectWorldPoint(
              activeShoulderWorld[0],
              activeShoulderWorld[1],
              activeShoulderWorld[2]
            );
            const sxPx = (sProj.x / viewportWidth) * frameW;
            const syPx = (sProj.y / viewportHeight) * frameH;
            const txPx = targetNormCenter.x * frameW;
            const tyPx = targetNormCenter.y * frameH;
            if (Math.hypot(txPx - sxPx, tyPx - syPx) > 1e-3) {
              aimAngle2D = Math.atan2(-(tyPx - syPx), txPx - sxPx);
              activeShoulderWorld = computeActiveShoulderWorld(aimAngle2D);
            }
          }
        }

        // Steer eyes toward pointing target when not explicitly overridden
        if (!actorBase?.lookAt && ikRaw.mode === "point_at") {
          const screenLook = Math.cos(aimAngle2D) < -0.1 ? -1 : Math.cos(aimAngle2D) > 0.1 ? 1 : 0;
          if (screenLook !== 0) {
            derivedLookAt = screenLook * effectiveFacingDir > 0 ? "right" : "left";
          }
        }

        effectiveIk = {
          ...ikRaw,
          shoulderPos: [
            +(activeShoulderWorld[0] - ox).toFixed(4),
            +(activeShoulderWorld[1] - oy).toFixed(4),
            +(activeShoulderWorld[2] - oz).toFixed(4),
          ],
          aimAngle2D: +aimAngle2D.toFixed(6),
        };
        if (ikRaw.mode === "grab_hold") {
          rig.faceCamera(camera.position);
          const contact = projectContactToCard(THREE, camera, item.group, rig.cardMesh, ikRaw.targetPos);
          if (contact) effectiveIk.handCardPosition = contact;
        }
      }
      const sideDotThresh = (animAction === "hand_over" || animAction === "receive") ? 0.88 : 0.72;
      const sideView = Boolean(
        !isFallOrLaunch &&
        !isBackView &&
        Math.abs(dotRight) > 0.45 &&
        (inVehicle === "moto"
          ? !frontView
          : !inVehicle && (Math.abs(dotRight) > sideDotThresh || ["sneak", "shove", "walk", "run"].includes(animAction)))
      );
      const isBack3q = actorBase?.facing === "back-3q" || pose === "back-3q";
      rig.update({
        pose,
        action: animAction,
        hold: holdItem,
        expression: effectiveExpression,
        lookAt: derivedLookAt,
        talking,
        speechAmp: effectiveSpeechAmp,
        mood: moodName,
        inkScale: actorBase?.inkScale,
        camDist,
        isCloseCamera,
        progress: st.actionProgress,
        actionProgress: st.actionProgress,
        t,
        inVehicle,
        frontView,
        sideView,
        back3q: isBack3q,
        leanDeg: actorBase?.leanDeg,
        shoulderShrug: actorBase?.shoulderShrug,
        facingDir: effectiveFacingDir,
        isMoving: Boolean(st.isWalking),
        strideDist: Number(st.strideDist ?? 0),
        indicator: actorBase?.indicator || null,
        silhouette: Boolean(actorBase?.silhouette),
        holdHandsSide: st.holdHandSide || null,
        holdHand: st.holdHandSide || "right",
        faceStyle: actorBase?.faceStyle || null,
        hitReact: st.hitReact || null,
        lightAngle: Math.atan2(-keyDir.y, sunDirViewX),
        submerge: Number(actorBase?.submerge ?? 0),
        ik: effectiveIk,
        acting: actingState,
      });
      rig.setCardShade?.({
        lighting: lightingName,
        mood: moodName,
        sunDirViewX,
      });
      rig.setShadowOffset?.(shadowDx, shadowDz);
      rig.faceCamera(camera.position);
      const cardBias = seatTune?.cardForwardBias || 0;
      if (cardBias > 0) {
        const localScale = Math.max(0.1, rig.group.scale.x || 1);
        const b = cardBias / localScale;
        rig.cardMesh.position.set(
          Math.sin(rig.cardMesh.rotation.y) * b,
          0,
          Math.cos(rig.cardMesh.rotation.y) * b
        );
      } else {
        rig.cardMesh.position.set(0, 0, 0);
      }

      const feetPos = [+(ox + st.x).toFixed(4), +(oy + yFinal).toFixed(4), +(oz + st.z).toFixed(4)];
      const shoulderPos = activeShoulderWorld
        ? [+activeShoulderWorld[0].toFixed(4), +activeShoulderWorld[1].toFixed(4), +activeShoulderWorld[2].toFixed(4)]
        : effectiveIk?.shoulderPos
          ? [+(ox + effectiveIk.shoulderPos[0]).toFixed(4), +(oy + effectiveIk.shoulderPos[1]).toFixed(4), +(oz + effectiveIk.shoulderPos[2]).toFixed(4)]
          : actingState?.active
            ? computeTransformedShoulderWorld(true, effectiveFacingDir).map((n) => +n.toFixed(4))
            : [+(ox + st.x).toFixed(4), +(oy + yFinal + rigMetrics.world.shoulderY).toFixed(4), +(oz + st.z).toFixed(4)];
      const targetPosWorld = effectiveIk?.targetPos
        ? [+(ox + effectiveIk.targetPos[0]).toFixed(4), +(oy + effectiveIk.targetPos[1]).toFixed(4), +(oz + effectiveIk.targetPos[2]).toFixed(4)]
        : null;
      let handPosWorld = null;
      let fingertipPosWorld = null;
      let shoulderNorm = null;
      let handNorm = null;
      let fingertipNorm = null;
      const shProj = projectWorldPoint(shoulderPos[0], shoulderPos[1], shoulderPos[2]);
      if (Number.isFinite(shProj.x) && Number.isFinite(shProj.y)) {
        shoulderNorm = {
          x: +(shProj.x / viewportWidth).toFixed(5),
          y: +(shProj.y / viewportHeight).toFixed(5),
        };
      }
      if (effectiveIk?.active) {
        const aim = Number(effectiveIk.aimAngle2D ?? 0);
        const reachBase =
          effectiveIk.mode === "point_at"
            ? rigMetrics.world.armReach * 0.92
            : effectiveIk.mode === "grab_hold"
              ? rigMetrics.world.armReach * 0.80
              : rigMetrics.world.armReach * 0.82;
        const fingerLen = effectiveIk.mode === "point_at" ? rigMetrics.world.pointFingerLen : 0;
        const rawDirX = Math.cos(aim);
        const rawDirY = Math.sin(aim);
        const ikBlend =
          actingState?.active && !actingState.gripLocked && Number.isFinite(Number(actingState.ikWeight))
            ? Math.max(0, Math.min(1, Number(actingState.ikWeight)))
            : 1;
        // Blend hand endpoint from rest (hanging downward along -camUp) to target arm direction
        const restDx = (rawDirX >= 0 ? 1 : -1) * 0.14 * reachBase;
        const restDy = -0.92 * reachBase;
        const handDx = restDx + (rawDirX * reachBase - restDx) * ikBlend;
        const handDy = restDy + (rawDirY * reachBase - restDy) * ikBlend;
        const tipScale = ikBlend >= 0.08 ? fingerLen : 0;
        handPosWorld = [
          +(shoulderPos[0] + camRight3D.x * handDx + camUp3D.x * handDy).toFixed(4),
          +(shoulderPos[1] + camRight3D.y * handDx + camUp3D.y * handDy).toFixed(4),
          +(shoulderPos[2] + camRight3D.z * handDx + camUp3D.z * handDy).toFixed(4),
        ];
        fingertipPosWorld = [
          +(handPosWorld[0] + (camRight3D.x * rawDirX + camUp3D.x * rawDirY) * tipScale).toFixed(4),
          +(handPosWorld[1] + (camRight3D.y * rawDirX + camUp3D.y * rawDirY) * tipScale).toFixed(4),
          +(handPosWorld[2] + (camRight3D.z * rawDirX + camUp3D.z * rawDirY) * tipScale).toFixed(4),
        ];
        const hProj = projectWorldPoint(handPosWorld[0], handPosWorld[1], handPosWorld[2]);
        const fProj = projectWorldPoint(fingertipPosWorld[0], fingertipPosWorld[1], fingertipPosWorld[2]);
        if (Number.isFinite(hProj.x) && Number.isFinite(hProj.y)) {
          handNorm = { x: +(hProj.x / viewportWidth).toFixed(5), y: +(hProj.y / viewportHeight).toFixed(5) };
        }
        if (Number.isFinite(fProj.x) && Number.isFinite(fProj.y)) {
          fingertipNorm = { x: +(fProj.x / viewportWidth).toFixed(5), y: +(fProj.y / viewportHeight).toFixed(5) };
        }
      }
      const projectWorldRectM = (centerYOffsetM, halfWM, halfHM) => {
        const cx = ox + st.x;
        const cy = oy + yFinal + centerYOffsetM;
        const cz = oz + st.z;
        const p0 = projectWorldPoint(
          cx - camRight3D.x * halfWM - camUp3D.x * halfHM,
          cy - camRight3D.y * halfWM - camUp3D.y * halfHM,
          cz - camRight3D.z * halfWM - camUp3D.z * halfHM
        );
        const p1 = projectWorldPoint(
          cx + camRight3D.x * halfWM + camUp3D.x * halfHM,
          cy + camRight3D.y * halfWM + camUp3D.y * halfHM,
          cz + camRight3D.z * halfWM + camUp3D.z * halfHM
        );
        const minX = Math.min(p0.x, p1.x);
        const maxX = Math.max(p0.x, p1.x);
        const minY = Math.min(p0.y, p1.y);
        const maxY = Math.max(p0.y, p1.y);
        return {
          x: Math.round(minX * 100) / 100,
          y: Math.round(minY * 100) / 100,
          w: Math.round(Math.max(0, maxX - minX) * 100) / 100,
          h: Math.round(Math.max(0, maxY - minY) * 100) / 100,
        };
      };
      const pxRectToNorm = (r) => ({
        x: +(r.x / viewportWidth).toFixed(5),
        y: +(r.y / viewportHeight).toFixed(5),
        w: +(r.w / viewportWidth).toFixed(5),
        h: +(r.h / viewportHeight).toFixed(5),
      });
      const faceRect = projectWorldRectM(
        rigMetrics.world.faceCenterY,
        rigMetrics.world.faceWidth * 0.5,
        rigMetrics.world.faceHeight * 0.5
      );
      const eyesRect = projectWorldRectM(
        rigMetrics.world.eyesCenterY,
        rigMetrics.world.eyesHalfW,
        rigMetrics.world.eyesHalfH
      );
      const mouthRect = projectWorldRectM(
        rigMetrics.world.mouthCenterY,
        rigMetrics.world.mouthHalfW,
        rigMetrics.world.mouthHalfH
      );
      lastDebugAnchors.push({
        id: actorId,
        screenSpace: "output-normalized",
        faceRect,
        eyesRect,
        mouthRect,
        faceRectNorm: pxRectToNorm(faceRect),
        eyesRectNorm: pxRectToNorm(eyesRect),
        mouthRectNorm: pxRectToNorm(mouthRect),
        shoulderPos,
        handPos: handPosWorld,
        fingertipPos: fingertipPosWorld,
        targetPos: targetPosWorld,
        shoulderNorm,
        handNorm,
        fingertipNorm,
        targetRectNorm: activeTargetRectNorm,
        aimAngle2D: effectiveIk ? effectiveIk.aimAngle2D : null,
        missingAnchor,
        cameraTrace: camState?.cameraTrace || null,
        feetPos,
        actingState: actingState?.active
          ? {
              active: true,
              mode: actingState.mode,
              phase: actingState.phase,
              ikWeight: actingState.ikWeight,
              actingStyle: actingStyleUsed,
              hipShiftX: actingState.hipShiftX,
              torsoLeanOffset: actingState.torsoLeanOffset,
              headTiltOffset: actingState.headTiltOffset,
              browLift: actingState.browLift,
              mouthCorner: actingState.mouthCorner,
              squashY: actingState.squashY,
              stretchX: actingState.stretchX,
              debugTag: actingState.debugTag,
            }
          : null,
        continuity: actorContinuity
          ? {
              carryoverActive: Boolean(actorContinuity.carryoverActive),
              sourceShotId: actorContinuity.sourceShotId,
              sourceShotKind: actorContinuity.sourceShotKind,
              heldItem: holdItem || null,
              prevAction: actorContinuity.prevAction,
              nextAction: actorContinuity.nextAction,
              lookAt: derivedLookAt,
              emotion: effectiveExpression,
              facingDir: effectiveFacingDir,
              actingStyle: actingStyleUsed || actorContinuity.actingStyle || null,
              target: rawIkTarget,
            }
          : null,
      });
    });

    for (const entry of item.actorWorlds.values()) {
      const { rig, look, prop, baseScale } = entry;
      const propVis = evaluatePropWindowScale(prop?.showAt, prop?.hideAt, progress);
      if (propVis.hasWindow) {
        rig.group.visible = propVis.visible;
        if (!propVis.visible) continue;
        rig.group.scale.setScalar((Number(baseScale) || 1) * Math.max(0.0001, propVis.scaleFactor));
      }
      rig.group.updateWorldMatrix?.(true, false);
      if (typeof rig.group.getWorldPosition === "function") {
        rig.group.getWorldPosition(actorWorldPos);
      } else {
        actorWorldPos.set(
          (item.group.position?.x || 0) + (rig.group.position?.x || 0),
          (item.group.position?.y || 0) + (rig.group.position?.y || 0),
          (item.group.position?.z || 0) + (rig.group.position?.z || 0)
        );
      }
      const propCamDist =
        typeof camera.position.distanceTo === "function"
          ? camera.position.distanceTo(actorWorldPos)
          : Math.hypot(
              camera.position.x - actorWorldPos.x,
              camera.position.y - actorWorldPos.y,
              camera.position.z - actorWorldPos.z
            );
      const propPose = prop.pose || effectiveItemShot?.pose || "idle";
      rig.update({
        pose: propPose,
        expression: prop.expression || look?.face?.expression || null,
        lookAt: prop.lookAt || null,
        mood: moodName,
        inkScale: prop?.inkScale,
        camDist: propCamDist,
        isCloseCamera,
        back3q: prop?.facing === "back-3q" || propPose === "back-3q",
        leanDeg: prop?.leanDeg,
        shoulderShrug: prop?.shoulderShrug,
        indicator: prop.indicator || null,
        silhouette: Boolean(prop.silhouette),
        faceStyle: prop.faceStyle || null,
        t,
        progress,
      });
      rig.setCardShade?.({
        lighting: lightingName,
        mood: moodName,
        sunDirViewX,
      });
      rig.setShadowOffset?.(shadowDx, shadowDz);
      rig.faceCamera(camera.position);
    }

    for (const [doorId, angle] of solved.doorAngles.entries()) {
      const doorObj = item.propObjects.get(doorId);
      if (doorObj?.userData?.doorPivot) {
        doorObj.userData.doorPivot.rotation.y = angle;
      }
    }

    for (const [propId, propObj] of item.propObjects.entries()) {
      const dyn = solved.propStates?.get(propId);
      const basePl = item.propPlacements.get(propId);
      const propVis = evaluatePropWindowScale(basePl?.showAt, basePl?.hideAt, progress);
      const baseScale = Number(basePl?.scale ?? 1);
      if (propVis.hasWindow) {
        propObj.visible = propVis.visible;
        propObj.scale.setScalar(baseScale * Math.max(0.0001, propVis.scaleFactor));
      }
      if (dyn) {
        propObj.position.set(dyn.x, dyn.y, dyn.z);
        propObj.rotation.y = dyn.rotationY;
        if (Array.isArray(propObj.userData?.wheels)) {
          for (const w of propObj.userData.wheels) w.rotation.x = dyn.wheelSpin || 0;
        }
      } else if (basePl) {
        const ps = basePl.propSpec;
        const hasFreeMotion =
          ps &&
          ((Array.isArray(ps.from) && Array.isArray(ps.to)) ||
            (typeof ps.attachTo === "string" && ps.attachTo.trim().length > 0) ||
            (typeof ps.motion === "string" && ps.motion !== "none"));
        if (hasFreeMotion) {
          const mv = evaluateSvgPropMotion(ps, basePl, progress, t, solved.actorStates);
          propObj.position.set(mv.x, mv.y, mv.z);
          propObj.rotation.y = mv.rotationY;
          const visMul = propVis.hasWindow ? Math.max(0.0001, propVis.scaleFactor) : 1;
          propObj.scale.setScalar(baseScale * visMul * mv.scaleMul);
          if (propObj.userData?.isSvgBillboard) {
            const cardPlane = propObj.children.find((c) => c.isMesh && c.userData?.noInk);
            if (cardPlane) cardPlane.rotation.z = mv.rotationZ;
          } else {
            propObj.rotation.z = mv.rotationZ;
          }
        } else {
          propObj.position.set(basePl.x, basePl.y, basePl.z);
          propObj.rotation.y = basePl.rotationY;
          if (Array.isArray(propObj.userData?.wheels)) {
            for (const w of propObj.userData.wheels) w.rotation.x = 0;
          }
        }
      }
      updateSvgBillboardFacing(propObj, camera, THREE);
    }

    // Use 2D plum-ink world item cards for unowned items and smooth hand_over bridges
    for (const itemObj of item.itemObjects.values()) {
      itemObj.visible = false;
    }
    updateWorldItemCards2D(THREE, item.vfxGroup, item.itemCardPool, solved.itemStates, item.itemTypes, solved, camera);

    updateShotVfx(item, solved, progress, t, activeShotObj || shot || item.shot);
    const fxCardEvents = collectActiveFxCards(activeShotObj || effectiveItemShot, solved, progress, item.actorBasePlacements);
    updateFxCardMeshes(THREE, item.vfxGroup, item.fxCardPool, fxCardEvents, camera);
    if (Array.isArray(item.mechanismEntries)) {
      for (const entry of item.mechanismEntries) {
        updateExplainerMechanism(entry.group, entry.spec, progress, t, {
          durationSec: shotDuration,
          THREE,
        });
      }
    }
    item.crowdRig?.update?.(t, camera);
  }

  if (transitionOverlay) {
    const tr = activeShotObj?.transition || "none";
    const effFps = Math.max(1, Number(speechEnvelopeFps || 30));
    const localF = progress * shotDuration * effFps;
    if (tr === "flash" && localF < 4) {
      const alpha = Math.max(0, 1 - localF / 4);
      transitionOverlay.style.display = "block";
      transitionOverlay.style.backgroundColor = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    } else if (tr === "dip-to-black" && (localF < 6 || (shotDuration * effFps - localF) < 6)) {
      const fadeIn = localF < 6 ? 1 - localF / 6 : 0;
      const fadeOut = (shotDuration * effFps - localF) < 6 ? 1 - (shotDuration * effFps - localF) / 6 : 0;
      const alpha = Math.max(0, Math.min(1, Math.max(fadeIn, fadeOut)));
      transitionOverlay.style.display = "block";
      transitionOverlay.style.backgroundColor = `rgba(8, 8, 12, ${alpha.toFixed(3)})`;
    } else if (tr === "crossfade" && localF < 6) {
      const alpha = Math.max(0, (1 - localF / 6) * 0.45);
      transitionOverlay.style.display = "block";
      transitionOverlay.style.backgroundColor = `rgba(20, 22, 32, ${alpha.toFixed(3)})`;
    } else {
      transitionOverlay.style.display = "none";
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

  const focusActorId =
    typeof (activeShotObj?.focusActor ?? shot?.focusActor) === "string"
      ? (activeShotObj?.focusActor ?? shot?.focusActor).trim()
      : "";
  const focusActorState =
    focusActorId && activeSolved?.actorStates?.has(focusActorId)
      ? activeSolved.actorStates.get(focusActorId)
      : null;
  const [focusX, focusY, focusZ] = focusActorState
    ? [
        (activeItem?.group?.position?.x || 0) + focusActorState.x,
        (activeItem?.group?.position?.y || 0) + (focusActorState.y || 0) + 1.25,
        (activeItem?.group?.position?.z || 0) + focusActorState.z,
      ]
    : subjectBounds.centroid;
  const focusDist =
    Number.isFinite(Number(shot?.focusDist)) && Number(shot.focusDist) > 0
      ? Number(shot.focusDist)
      : Math.max(
          1.0,
          Math.hypot(camera.position.x - focusX, camera.position.y - focusY, camera.position.z - focusZ)
        );
  const dofStrengthOpt =
    Number.isFinite(Number(shot?.dofStrength)) && shot?.dofStrength !== null && shot?.dofStrength !== ""
      ? Number(shot.dofStrength)
      : undefined;

  if (postPipeline) {
    postPipeline.render(scene, camera, {
      cameraType: camName,
      focusDist,
      ...(dofStrengthOpt !== undefined ? { dofStrength: dofStrengthOpt } : {}),
      mood: moodName,
      lighting: effectiveWorldLighting,
      effects,
      exposure: grade?.exposure ?? renderer.toneMappingExposure,
      vignetteStrength: grade?.vignetteStrength,
      vignetteColor: grade?.vignetteColor,
      t,
      hasCutoutInk: Boolean(activeStage?.hasCutoutInk || activeItem?.hasCutoutInk),
      draft: isDraftMode,
      enableBloom: enableBloomMode,
      whipBlurVec,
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
 * Project a 3D world-space coordinate through the active camera into viewport pixels.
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
      if (node.isMesh && node.name !== "contact-shadow" && node.name !== "wide-horizon-skirt") {
        box.expandByObject(node);
      }
    });
    if (box.isEmpty()) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let anyInFront = false;

    for (const cx of [box.min.x, box.max.x]) {
      for (const cy of [box.min.y, box.max.y]) {
        for (const cz of [box.min.z, box.max.z]) {
          corner.set(cx, cy, cz).applyMatrix4(camera.matrixWorldInverse);
          if (corner.z < -(camera.near ?? 0.1)) anyInFront = true;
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
    if (!anyInFront) continue;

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
      };
    }
    for (const [id, ang] of lastInteractionSnapshot.doorAngles.entries()) {
      doors[id] = +ang.toFixed(3);
    }
    for (const [id, it] of lastInteractionSnapshot.itemStates.entries()) {
      items[id] = { owner: it.owner, worldPos: it.restPos };
    }
  }
  return {
    shotId: activeShotId,
    stageName: activeStage?.name || null,
    stageCount: stageMap.size,
    fov: camera?.fov || null,
    actors,
    doors,
    items,
    preconditionErrors: lastInteractionSnapshot?.preconditionErrors || [],
    continuity: lastContinuityState,
  };
}

export function dispose() {
  setSkipToonInkEdges(false);
  activeActingMode = "preview";
  storyboardCast = null;
  if (postPipeline) {
    postPipeline.dispose();
    postPipeline = null;
  }
  if (gradeOverlay) {
    gradeOverlay.remove();
    gradeOverlay = null;
    speedLinesOverlay = null;
    lightningFlashOverlay = null;
    foregroundOverlay = null;
    transitionOverlay = null;
  }
  sightLineHiddenSet.clear();
  if (fgFramingRig?.group) {
    fgFramingRig.group.traverse?.((node) => {
      if (node.isMesh) {
        node.geometry?.dispose?.();
        node.material?.dispose?.();
      }
    });
    fgFramingRig = null;
  }
  for (const item of activeObjects) {
    for (const rig of item.actorObjects?.values() || []) rig.dispose();
    for (const { rig } of item.actorWorlds?.values() || []) rig.dispose();
    item.crowdRig?.dispose?.();
    for (const m of item.fxCardPool?.values() || []) {
      m.geometry?.dispose?.();
      m.material?.map?.dispose?.();
      m.material?.dispose?.();
    }
    for (const m of item.itemCardPool?.values() || []) {
      m.geometry?.dispose?.();
      m.material?.map?.dispose?.();
      m.material?.dispose?.();
    }
    for (const m of item.vfxPool?.values() || []) {
      const rootObj = m.group || m;
      rootObj.traverse?.((node) => {
        if (node.isMesh) {
          node.geometry?.dispose?.();
          if (Array.isArray(node.material)) node.material.forEach((mt) => mt?.dispose?.());
          else node.material?.dispose?.();
        }
      });
    }
    for (const entry of item.mechanismEntries || []) {
      entry.group?.traverse?.((node) => {
        if (node.isMesh) {
          node.geometry?.dispose?.();
          if (Array.isArray(node.material)) node.material.forEach((mt) => mt?.dispose?.());
          else node.material?.dispose?.();
        }
      });
    }
  }
  disposeVfxResources();
  disposeBillboardSharedResources();
  disposePaintCache();
  disposeTextures3dCache();
  disposeWorldCaches();
  clearPropGlbCache();
  clearSvgPropCache();
  isDraftMode = false;
  enableBloomMode = true;
  isLoopEnabled = false;
  whipProbeCam = null;
  if (sharedPropShadowGeo) {
    sharedPropShadowGeo.dispose();
    sharedPropShadowGeo = null;
  }
  if (sharedPropShadowMat) {
    sharedPropShadowMat.map?.dispose();
    sharedPropShadowMat.dispose();
    sharedPropShadowMat = null;
  }
  activeBaseDir = "";
  activeAssetRoot = "";
  twoToneWorldMaterials.clear();
  lastTwoToneKey = null;
  environmentTarget?.dispose();
  environmentTarget = null;
  activeObjects = [];
  stageMap.clear();
  loadedAssets.clear();
  activeStage = null;
  subjectRoot = null;
  stagesRoot = null;
  lastInteractionSnapshot = null;
  lastContinuityState = null;
  lastDebugAnchors = [];
  if (renderer) {
    renderer.dispose?.();
    renderer = null;
  }
  scene = null;
  camera = null;
  atmosphereRig = null;
  storyboardAssets = null;
  storyboardHasCastOrSpeakers = false;
}

export function isAssetForegroundKey(foreground, assets) {
  if (typeof foreground !== "string") return false;
  const key = foreground.trim();
  if (!key || key === "none" || key === "auto") return false;
  return Boolean(assets && typeof assets === "object" && Object.prototype.hasOwnProperty.call(assets, key));
}

export function resolveForegroundMode(foreground, assets) {
  return isAssetForegroundKey(foreground, assets) ? "none" : (foreground || "none");
}

export function getDebugAnchors() {
  return lastDebugAnchors.map((a) => ({
    id: a.id,
    screenSpace: a.screenSpace || "output-normalized",
    faceRect: a.faceRect ? { ...a.faceRect } : null,
    eyesRect: a.eyesRect ? { ...a.eyesRect } : null,
    mouthRect: a.mouthRect ? { ...a.mouthRect } : null,
    faceRectNorm: a.faceRectNorm ? { ...a.faceRectNorm } : null,
    eyesRectNorm: a.eyesRectNorm ? { ...a.eyesRectNorm } : null,
    mouthRectNorm: a.mouthRectNorm ? { ...a.mouthRectNorm } : null,
    shoulderPos: a.shoulderPos ? [...a.shoulderPos] : null,
    handPos: a.handPos ? [...a.handPos] : null,
    fingertipPos: a.fingertipPos ? [...a.fingertipPos] : null,
    targetPos: a.targetPos ? [...a.targetPos] : null,
    shoulderNorm: a.shoulderNorm ? { ...a.shoulderNorm } : null,
    handNorm: a.handNorm ? { ...a.handNorm } : null,
    fingertipNorm: a.fingertipNorm ? { ...a.fingertipNorm } : null,
    targetRectNorm: a.targetRectNorm ? { ...a.targetRectNorm } : null,
    aimAngle2D: a.aimAngle2D ?? null,
    missingAnchor: Boolean(a.missingAnchor),
    cameraTrace: a.cameraTrace || null,
    feetPos: a.feetPos ? [...a.feetPos] : null,
    actingState: a.actingState ? { ...a.actingState } : null,
  }));
}

export function lookupLayoutTarget(layoutTargets, rawTarget) {
  if (!layoutTargets || typeof layoutTargets !== "object" || typeof rawTarget !== "string") return null;
  const trimmed = rawTarget.trim();
  if (!trimmed) return null;
  const targets = layoutTargets.targets && typeof layoutTargets.targets === "object" ? layoutTargets.targets : {};
  if (Object.prototype.hasOwnProperty.call(targets, trimmed)) {
    return { ...targets[trimmed], key: trimmed, missingAnchor: false };
  }
  const dot = trimmed.indexOf(".");
  if (dot > 0) {
    const baseKey = trimmed.slice(0, dot);
    if (Object.prototype.hasOwnProperty.call(targets, baseKey)) {
      return { ...targets[baseKey], key: trimmed, fallbackFrom: baseKey, missingAnchor: true };
    }
  }
  return null;
}

export function unprojectNormalizedTargetToPlane({
  normX,
  normY,
  planeOrigin,
  camPos,
  camRight,
  camUp,
  camForward,
  fovDeg = 54,
  aspect = 1080 / 1920,
}) {
  const cx = Number(normX);
  const cy = Number(normY);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  const cp = normalizeBasisVec3(camPos, [0, 1.5, 5]);
  const cPosArr = Array.isArray(camPos)
    ? [Number(camPos[0] ?? 0), Number(camPos[1] ?? 1.5), Number(camPos[2] ?? 5)]
    : camPos && typeof camPos === "object"
      ? [Number(camPos.x ?? 0), Number(camPos.y ?? 1.5), Number(camPos.z ?? 5)]
      : cp;
  const right = normalizeBasisVec3(camRight, [1, 0, 0]);
  const fwd = normalizeBasisVec3(camForward, [0, 0, -1]);
  const up = normalizeBasisVec3(camUp, [0, 1, 0]);
  const po = Array.isArray(planeOrigin)
    ? [Number(planeOrigin[0] ?? 0), Number(planeOrigin[1] ?? 1.1), Number(planeOrigin[2] ?? 0)]
    : [Number(planeOrigin?.x ?? 0), Number(planeOrigin?.y ?? 1.1), Number(planeOrigin?.z ?? 0)];
  const relX = po[0] - cPosArr[0];
  const relY = po[1] - cPosArr[1];
  const relZ = po[2] - cPosArr[2];
  const depth = Math.max(0.25, relX * fwd[0] + relY * fwd[1] + relZ * fwd[2]);
  const ndcX = cx * 2 - 1;
  const ndcY = 1 - cy * 2;
  const safeFov = Math.max(10, Math.min(140, Number(fovDeg ?? 54)));
  const safeAspect = Math.max(0.25, Number(aspect ?? 1080 / 1920));
  const tanHalfV = Math.tan((safeFov * Math.PI) / 360);
  const tanHalfH = tanHalfV * safeAspect;
  const ox = ndcX * depth * tanHalfH;
  const oy = ndcY * depth * tanHalfV;
  return [
    +(cPosArr[0] + fwd[0] * depth + right[0] * ox + up[0] * oy).toFixed(4),
    +(cPosArr[1] + fwd[1] * depth + right[1] * ox + up[1] * oy).toFixed(4),
    +(cPosArr[2] + fwd[2] * depth + right[2] * ox + up[2] * oy).toFixed(4),
  ];
}

function normalizeBasisVec3(v, fallback) {
  if (!v || typeof v !== "object") return [...fallback];
  const x = Array.isArray(v) ? Number(v[0]) : Number(v.x);
  const y = Array.isArray(v) ? Number(v[1] ?? 0) : Number(v.y ?? 0);
  const z = Array.isArray(v) ? Number(v[2]) : Number(v.z);
  const fx = Number.isFinite(x) ? x : fallback[0];
  const fy = Number.isFinite(y) ? y : fallback[1];
  const fz = Number.isFinite(z) ? z : fallback[2];
  const len = Math.hypot(fx, fy, fz);
  return len > 1e-6 ? [fx / len, fy / len, fz / len] : [...fallback];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function parseOverlayRect(rect) {
  if (!rect || typeof rect !== "object") return null;
  const rawLeft = rect.left ?? rect.x;
  const rawTop = rect.top ?? rect.y;
  const rawW = rect.width ?? rect.w;
  const rawH = rect.height ?? rect.h;
  const left = Number(rawLeft);
  const top = Number(rawTop);
  const width = Number(rawW);
  const height = Number(rawH);
  if (
    !Number.isFinite(left) ||
    !Number.isFinite(top) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { left, top, width, height };
}

export function resolveNamedIkTargetPos(rawTarget, actorState, shot, opts = {}) {
  if (Array.isArray(rawTarget) && rawTarget.length >= 3) {
    const x = Number(rawTarget[0]);
    const y = Number(rawTarget[1]);
    const z = Number(rawTarget[2]);
    return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? [x, y, z] : null;
  }
  if (typeof rawTarget !== "string") return null;
  const trimmed = rawTarget.trim();
  if (!trimmed) return null;

  const dot = trimmed.indexOf(".");
  const baseKey = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const anchorName = dot > 0 ? trimmed.slice(dot + 1) : null;

  // 1. Registered 3D prop placement (exact key or baseKey before ".")
  const propMap = opts?.propPlacements;
  if (propMap && typeof propMap.get === "function") {
    const prop = propMap.get(trimmed) || propMap.get(baseKey);
    if (prop) {
      const yOffset = anchorName === "label" ? 0.95 : 0.65;
      return [
        +(Number(prop.x ?? 0)).toFixed(4),
        +(Number(prop.y ?? 0) + yOffset).toFixed(4),
        +(Number(prop.z ?? 0)).toFixed(4),
      ];
    }
  }

  // 2. Registered actor state (exact key or baseKey before ".")
  const actorMap = opts?.actorStates;
  if (actorMap && typeof actorMap.get === "function") {
    const other = actorMap.get(trimmed) || actorMap.get(baseKey);
    if (other) {
      return [
        +(Number(other.x ?? 0)).toFixed(4),
        +(Number(other.y ?? 0) + 1.05).toFixed(4),
        +(Number(other.z ?? 0)).toFixed(4),
      ];
    }
  }

  // 3. Shared layoutTargets entry (exact camera unprojection onto actor's shoulder plane)
  const layoutHit = lookupLayoutTarget(opts?.layoutTargets, trimmed);
  if (layoutHit?.rect && opts?.camPos) {
    const lr = layoutHit.rect;
    const bodyH = Math.max(0.4, Number(opts?.bodyHeight ?? actorState?.bodyHeight ?? 1.0));
    const shY = Number.isFinite(Number(opts?.shoulderY))
      ? Number(actorState?.y ?? 0) + Number(opts.shoulderY)
      : Number(actorState?.y ?? 0) + 1.02 * bodyH;
    const projected = unprojectNormalizedTargetToPlane({
      normX: lr.x + lr.w * 0.5,
      normY: lr.y + lr.h * 0.5,
      planeOrigin: [Number(actorState?.x ?? 0), shY, Number(actorState?.z ?? 0)],
      camPos: opts.camPos,
      camRight: opts?.camRight,
      camUp: opts?.camUp,
      camForward: opts?.camForward,
      fovDeg: opts?.fovDeg,
      aspect: opts?.aspect,
    });
    if (projected) return projected;
  }

  // 4. Custom foreground SVG overlay asset fallback (e.g. unit tests without live camera)
  const assets = opts?.assets || null;
  const fgKey = typeof shot?.foreground === "string" ? shot.foreground.trim() : "";
  const isForegroundMatch = Boolean(fgKey && fgKey === baseKey);
  const isAssetMatch = Boolean(
    assets && typeof assets === "object" && Object.prototype.hasOwnProperty.call(assets, baseKey)
  );
  if (isForegroundMatch || isAssetMatch) {
    const ax = Number(actorState?.x ?? 0);
    const ay = Number(actorState?.y ?? 0);
    const az = Number(actorState?.z ?? 0);
    const bodyH = Math.max(0.4, Number(opts?.bodyHeight ?? actorState?.bodyHeight ?? 1.0));
    const shoulderY = ay + 1.02 * bodyH;

    // Build orthonormal camera basis (camRight, camUp, camForward)
    const camRightVec = normalizeBasisVec3(opts?.camRight, [1, 0, 0]);
    const camForwardVec = opts?.camForward
      ? normalizeBasisVec3(opts.camForward, [0, 0, -1])
      : normalizeBasisVec3(cross3([0, 1, 0], camRightVec), [0, 0, -1]);
    const camUpVec = opts?.camUp
      ? normalizeBasisVec3(opts.camUp, [0, 1, 0])
      : normalizeBasisVec3(cross3(camRightVec, camForwardVec), [0, 1, 0]);
    const towardCamVec = [-camForwardVec[0], -camForwardVec[1], -camForwardVec[2]];

    const overlayRect = parseOverlayRect(opts?.overlayRect);
    let side = opts?.side === "left" || opts?.side === "right" ? opts.side : null;
    let sideDist;
    if (overlayRect) {
      const cx = overlayRect.left + overlayRect.width * 0.5;
      if (!side) side = cx >= 0.5 ? "right" : "left";
      const horizNorm = (cx - 0.5) * 2;
      sideDist = horizNorm * 2.2 * Math.max(0.7, bodyH);
    } else {
      if (!side) side = "left";
      const sign = side === "right" ? 1 : -1;
      const baseDist = anchorName === "label" ? 1.15 : 1.0;
      sideDist = sign * baseDist;
    }

    let vFrac;
    if (opts?.verticalFrac !== undefined && Number.isFinite(Number(opts.verticalFrac))) {
      vFrac = Number(opts.verticalFrac);
    } else if (overlayRect) {
      const anchorV =
        anchorName === "top"
          ? 0.15
          : anchorName === "label"
            ? 0.35
            : anchorName === "bottom"
              ? 0.85
              : 0.5;
      vFrac = overlayRect.top + overlayRect.height * anchorV;
    } else {
      vFrac =
        anchorName === "top"
          ? 0.22
          : anchorName === "label"
            ? 0.36
            : anchorName === "bottom"
              ? 0.78
              : 0.48;
    }

    const verticalSpan = 1.4 * bodyH;
    const upOffset = (0.5 - vFrac) * verticalSpan;
    const towardCamDist = 0.35;

    return [
      +(ax + camRightVec[0] * sideDist + camUpVec[0] * upOffset + towardCamVec[0] * towardCamDist).toFixed(4),
      +(shoulderY + camRightVec[1] * sideDist + camUpVec[1] * upOffset + towardCamVec[1] * towardCamDist).toFixed(4),
      +(az + camRightVec[2] * sideDist + camUpVec[2] * upOffset + towardCamVec[2] * towardCamDist).toFixed(4),
    ];
  }

  return null;
}

export function resolveActorDesignatedSpeaker({
  shot,
  actorId,
  actor,
  talkingOverride,
  hasExplicitSpeaker = false,
  hasCastOrSpeakers = false,
  actorCount = 1,
  index = 0,
}) {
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
  return explicitTalking !== undefined
    ? Boolean(explicitTalking)
    : !hasExplicitSpeaker && (actorCount === 1 || index === 0);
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

export default { init, seek, getSubjectBounds, getActiveState, getDebugAnchors, projectWorldPoint, checkPointingRay, dispose };
