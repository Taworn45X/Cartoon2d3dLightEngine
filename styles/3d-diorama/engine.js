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
  buildStageGeometry,
  createAtmosphereRig,
  updateAtmosphere,
  evaluateCameraRail,
  getMoodPostGrade,
} from "./stages.js";
import { buildPresetProp, animateCharacterPose } from "./props3d.js";
import { buildCharacter3D, buildHandProp, characterCacheStats } from "./character3d.js";
import { enhanceGroupMaterials } from "./textures3d.js";
import { evaluateShotInteractions, buildShotEndSnapshot, getActorHoldHand, resolveShotInputs } from "./interactions.js";
import {
  indexCatalog,
  resolveCharacterLook,
  resolvePlacement,
} from "../../core/assets/catalog-resolver.mjs";

const LOCAL_THREE_URL = "/node_modules/three/build/three.module.js";
const LOCAL_GLTF_LOADER_URL = "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
const DEFAULT_THREE_URL = "https://esm.sh/three@0.170.0";
const DEFAULT_GLTF_LOADER_URL = "https://esm.sh/three@0.170.0/examples/jsm/loaders/GLTFLoader.js";

let THREE = null;
let renderer = null;
let scene = null;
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
let gradeOverlay = null;
let speedLinesOverlay = null;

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
  const [vr, vg, vb] = parseHexRgb(grade.vignetteColor);
  let vig = grade.vignetteStrength;
  if (fx.includes("vignette-pulse")) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 5.0);
    vig = Math.min(0.68, vig * (0.86 + 0.28 * pulse));
  }

  const layers = [
    `radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 48%, rgba(${vr}, ${vg}, ${vb}, ${vig.toFixed(3)}) 100%)`,
    `linear-gradient(${grade.gradeTint}, ${grade.gradeTint})`,
  ];

  if (fx.includes("spotlight")) {
    layers.unshift(
      "radial-gradient(ellipse 46% 56% at 50% 42%, rgba(255, 250, 230, 0.14) 0%, rgba(0, 0, 0, 0) 65%, rgba(0, 0, 0, 0.26) 100%)"
    );
  }

  gradeOverlay.style.backgroundImage = layers.join(", ");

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
  const formaParts = Array.isArray(shot?.forma_parts) ? shot.forma_parts : [];
  const props = resolvedInputs ? resolvedInputs.props : Array.isArray(shot?.props) ? shot.props : [];
  const actors = resolvedInputs ? resolvedInputs.actors : Array.isArray(shot?.actors) ? shot.actors : [];
  const items = Array.isArray(shot?.items) ? [...shot.items] : [];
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
    let px = placement.x;
    let pz = placement.z;
    if (hasCenterPedestalProp && placement.rendererType === "pedestal_object" && (!prop.at || prop.at === "center")) {
      px -= 0.72;
    }
    // Snap interactive_door / doorframe flush to indoor back wall (never floating mid-room) unless explicit pos given
    const INDOOR_WALL_STAGES = new Set([
      "room", "bedroom", "living_room", "office", "detective_office", "hospital_room",
      "classroom", "cafe_shop", "corridor", "haunted_corridor", "basement", "attic",
      "police_station", "library", "convenience_store",
    ]);
    if (
      (placement.rendererType === "interactive_door" || placement.rendererType === "doorframe") &&
      !Array.isArray(prop.pos) &&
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
      holdHand: getActorHoldHand(actor, placement.x),
      indicator: actor.indicator || null,
      expression: actor.expression || null,
      faceStyle: actor.faceStyle || resolved.look?.face?.style || "3d",
      lookAt: actor.lookAt || null,
      enterFrom: actor.enterFrom || null,
      silhouette: Boolean(actor.silhouette),
      seed: actor.seed ?? baseSeed * 31 + idx + 1,
    });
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

  if (!stageInfo.config.grounded && formaParts.length === 0 && props.length === 0 && actors.length === 0 && items.length === 0) {
    const hero = buildPresetProp(THREE, "pedestal_object", { color: 0xfbbf24 });
    hero.name = "hero-default";
    hero.position.set(0, 0, 0);
    group.add(hero);
  }

  return { group, shot, propPlacements, propObjects, actorBasePlacements, actorObjects, itemObjects };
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
  defaultMoodName = storyboard?.mood || "calm";
  storyboardSeed = Number(storyboard?.seed ?? 1);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(viewportWidth, viewportHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  if (gradeOverlay) {
    gradeOverlay.remove();
    gradeOverlay = null;
    speedLinesOverlay = null;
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
    gradeOverlay.appendChild(speedLinesOverlay);

    root.appendChild(gradeOverlay);
  }

  scene = new THREE.Scene();

  const firstShot = storyboard?.shots?.[0];
  defaultLightingName = firstShot?.lighting || storyboard?.lighting || null;

  // Build ONE shared atmosphere rig (decoupled from stage geometry)
  atmosphereRig = createAtmosphereRig(THREE, scene, defaultMoodName, defaultLightingName);

  // Build every unique stage referenced in storyboard.shots so stage switching is instant and zero-allocation in seek()
  stagesRoot = new THREE.Group();
  stagesRoot.name = "stages-root";
  scene.add(stagesRoot);
  stageMap = new Map();

  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const neededStages = new Set(shots.map((s) => resolveStageKey(s?.scene)));
  if (neededStages.size === 0) neededStages.add("pedestal");

  for (const stageKey of neededStages) {
    const info = buildStageGeometry(THREE, stageKey, defaultMoodName);
    const texKind = /forest|park|rice_field|camp/.test(stageKey)
      ? "grass"
      : /street|road|alley|city|skyline|rooftop/.test(stageKey)
        ? "asphalt"
        : /hospital|bathroom|convenience|elevator/.test(stageKey)
          ? "tile"
          : "plaster";
    enhanceGroupMaterials(THREE, info.stageGroup, texKind);
    info.stageGroup.visible = false;
    stagesRoot.add(info.stageGroup);
    stageMap.set(stageKey, info);
  }

  const firstStageKey = resolveStageKey(firstShot?.scene);
  activeStage = stageMap.get(firstStageKey);
  activeStage.stageGroup.visible = true;

  camera = new THREE.PerspectiveCamera(
    activeStage.config.fov,
    viewportWidth / viewportHeight,
    0.1,
    120
  );
  camera.position.set(...activeStage.config.basePos);
  camera.lookAt(...activeStage.config.baseTarget);

  // Preload Forma GLB models if available under projectDir/assets/forma/<id>.glb
  loadedAssets = new Map();
  const baseDir = opts.projectDir ? opts.projectDir.replace(/\/+$/, "") : "";
  if (baseDir) {
    const ids = new Set();
    for (const shot of shots) {
      for (const part of shot.forma_parts || []) {
        if (part?.id) ids.add(part.id);
      }
    }
    await Promise.all(
      [...ids].map(async (id) => {
        const model = await tryLoadGlb(GLTFLoader, `${baseDir}/assets/forma/${encodeURIComponent(id)}.glb`);
        if (model) loadedAssets.set(id, model);
      })
    );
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
      shot,
      built.propPlacements,
      built.actorBasePlacements,
      1.0,
      resolved.carryOver
    );
    prevResolved = {
      scene: shot?.scene,
      props: resolved.props,
      actors: resolved.actors,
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
  if (camera.fov !== activeStage.config.fov) {
    camera.fov = activeStage.config.fov;
    camera.updateProjectionMatrix();
  }

  const isSpeech = ctx.phase === "speech";

  // 2. Toggle active shot group & evaluate pure deterministic locomotion/interactions
  const progress = Number(ctx.progress ?? 0);
  lastInteractionSnapshot = null;

  for (const item of activeObjects) {
    const isVisible = item.shotId === targetId;
    item.group.visible = isVisible;
    if (isVisible) {
      if (!activeStage.config.grounded) {
        item.group.rotation.y = Math.sin(t * 0.7) * 0.28;
        item.group.position.y = activeStage.config.subjectOrigin[1] + Math.sin(t * 1.6) * 0.04;
      } else {
        item.group.rotation.y = 0;
        item.group.position.y = activeStage.config.subjectOrigin[1];
      }

      const solved = evaluateShotInteractions(
        shot || item.shot,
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
      for (const [actorId, actorObj] of item.actorObjects.entries()) {
        const st = solved.actorStates.get(actorId);
        if (!st) continue;
        actorObj.position.set(st.x, st.y, st.z);
        actorObj.rotation.y = st.rotationY;
        const talking =
          actorObj.userData.talkingOverride !== undefined
            ? Boolean(actorObj.userData.talkingOverride) && isSpeech
            : isSpeech;
        const animPose = st.pose;
        const animAction =
          st.activeAction === "approach_walk"
            ? "walk"
            : st.activeAction === "approach_run"
              ? "running"
              : st.activeAction;
        animateCharacterPose(actorObj, animPose, t, {
          talking,
          progress: st.actionProgress,
          action: animAction,
          evalState: st,
          hasOwnedItem: ownersWithItem.has(actorId),
        });
      }

      // Legacy prop-based characters (backward compatibility for smoke-3d etc.)
      for (const child of item.group.children) {
        if (child.userData?.isCharacter && !child.userData.actorId) {
          const pose = child.userData.actorPose || shot?.pose || child.userData.basePose || "idle";
          const talking =
            child.userData.talkingOverride !== undefined ? Boolean(child.userData.talkingOverride) && isSpeech : isSpeech;
          animateCharacterPose(child, pose, t, { talking, progress });
        }
      }

      // Apply targeted door angles (ONLY the targeted door opens)
      for (const [doorId, angle] of solved.doorAngles.entries()) {
        const doorObj = item.propObjects.get(doorId);
        if (doorObj?.userData?.doorPivot) {
          doorObj.userData.doorPivot.rotation.y = angle;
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
    }
  }

  // 3. Update decoupled mood, lighting, sky dome, effects, and post-grade overlay
  const moodName = shot?.mood || defaultMoodName;
  const lightingName = shot?.lighting || defaultLightingName;
  const effects = Array.isArray(shot?.effects) ? shot.effects : [];
  updateAtmosphere(atmosphereRig, {
    moodName,
    lightingName,
    effects,
    t,
    seed: storyboardSeed,
  });

  const grade = getMoodPostGrade(moodName, lightingName, effects);
  renderer.toneMappingExposure = grade.exposure;
  updateGradeOverlay(grade, effects, t);

  // 4. Evaluate deterministic 9:16 camera rail (auto pullback for 3+ actors to avoid edge clipping)
  const activeItem = activeObjects.find((item) => item.shotId === targetId);
  const charCount = activeItem ? activeItem.actorObjects.size : 0;
  const railCfg =
    charCount >= 3
      ? { ...activeStage.config, basePos: [activeStage.config.basePos[0], activeStage.config.basePos[1], activeStage.config.basePos[2] + 0.65] }
      : activeStage.config;
  const camState = evaluateCameraRail(
    shot?.camera || "slow-push",
    railCfg,
    progress,
    t
  );
  camera.position.set(...camState.position);
  camera.lookAt(...camState.target);
  camera.updateMatrixWorld(true);

  renderer.render(scene, camera);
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
    box.setFromObject(child);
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
    stageName: activeStage?.name || null,
    stageCount: stageMap.size,
    fov: camera?.fov || null,
    actors,
    doors,
    items,
    preconditionErrors: lastInteractionSnapshot?.preconditionErrors || [],
    cacheStats: characterCacheStats(),
  };
}

export function dispose() {
  if (gradeOverlay) {
    gradeOverlay.remove();
    gradeOverlay = null;
    speedLinesOverlay = null;
  }
  if (renderer) {
    renderer.dispose?.();
    renderer = null;
  }
  scene = null;
  camera = null;
  atmosphereRig = null;
}

export default { init, seek, getSubjectBounds, getActiveState, dispose };
