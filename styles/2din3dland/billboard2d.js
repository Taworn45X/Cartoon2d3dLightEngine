/**
 * 2D-in-3D Lit Billboard Character System for `2din3dland`.
 *
 * Inspired by `claude-animated-shorts` (`cast.ts` + `cardshade.ts`):
 * - Renders `drawCharacter2D` lazily onto distance-tiered pooled Canvas2D buffers
 *   (`1200x760` hero, `768x486` mid, `480x304` far) preserving exact 1200/760 aspect & 710/760 foot anchor.
 * - Wraps the canvas in a zero-mipmap `THREE.CanvasTexture` (`generateMipmaps = false`, `LinearFilter`)
 *   on a cel-shaded `THREE.MeshLambertMaterial` patched with `applyCardShadeShader` (`alphaTest: 0.5`, `DoubleSide`).
 * - Attaches `MeshDepthMaterial` (`RGBADepthPacking`, `alphaTest: 0.5`) so the 2D
 *   cartoon silhouette casts real 3D shadows on low-sun/dramatic presets and receives 3D sun shadows.
 * - Uses yaw-only billboarding toward the active camera + multiply-blended soft contact shadow blob.
 */

import { drawCharacter2D } from "../shared-2d/character2d.js";
import { NOINK_LAYER } from "../3d-diorama/stages.js";
import {
  applyCardShadeShader,
  updateCardShadeUniforms,
  shouldBillboardCastShadow,
} from "./toonShade.js";

const CARD_PX_W = 1200;
const CARD_PX_H = 760;
const FOOT_PX_Y = 710;
const FOOT_ANCHOR_RATIO = FOOT_PX_Y / CARD_PX_H;
const CARD_HEIGHT_M = 2.45;
const CARD_WIDTH_M = CARD_HEIGHT_M * (CARD_PX_W / CARD_PX_H);
const BASE_DRAW_SCALE = 1.25;

export const BILLBOARD_TIERS = Object.freeze({
  hero: Object.freeze({ name: "hero", width: 1200, height: 760, renderScale: 1.0 }),
  mid: Object.freeze({ name: "mid", width: 768, height: 486, renderScale: 0.64 }),
  far: Object.freeze({ name: "far", width: 480, height: 304, renderScale: 0.4 }),
});

const TIER_HERO_EXIT_M = 7.5;
const TIER_HERO_ENTER_M = 6.3; // 7.5 - 1.2m hysteresis
const TIER_FAR_ENTER_M = 16.0;
const TIER_FAR_EXIT_M = 14.8; // 16.0 - 1.2m hysteresis
const POOL_MAX_PER_TIER = 8;

const BLINK_DUR_SEC = 4 / 30;
const BLINK_ENVELOPE = [0.5, 1, 1, 0.5];
const NO_BLINK_EXPRESSIONS = new Set(["shock", "pop", "surprised", "cool", "sleepy"]);

/**
 * Resolve distance tier (`"hero"`, `"mid"`, `"far"`) with ±1.2m hysteresis
 * around 7.5m (6.3 / 7.5) and 16.0m (14.8 / 16.0).
 */
export function resolveBillboardTier(camDist, currentTier = null, isCloseCamera = false) {
  if (isCloseCamera) return "hero";
  if (camDist === undefined || camDist === null) return "hero";
  const d = Number(camDist);
  if (!Number.isFinite(d) || d < 0) return "hero";

  if (!currentTier || !BILLBOARD_TIERS[currentTier]) {
    if (d < TIER_HERO_EXIT_M) return "hero";
    if (d <= TIER_FAR_ENTER_M) return "mid";
    return "far";
  }

  if (currentTier === "hero") {
    if (d > TIER_FAR_ENTER_M) return "far";
    if (d >= TIER_HERO_EXIT_M) return "mid";
    return "hero";
  }

  if (currentTier === "mid") {
    if (d < TIER_HERO_ENTER_M) return "hero";
    if (d > TIER_FAR_ENTER_M) return "far";
    return "mid";
  }

  // currentTier === "far"
  if (d < TIER_HERO_ENTER_M) return "hero";
  if (d < TIER_FAR_EXIT_M) return "mid";
  return "far";
}

/**
 * Pooled Canvas2D buffer manager across distance tiers (`hero`, `mid`, `far`).
 * Caps idle buffers per bucket to bound memory on multi-shot renders.
 */
export class BillboardCanvasPool {
  constructor({ maxPerTier = POOL_MAX_PER_TIER, createCanvas = null } = {}) {
    this.maxPerTier = Math.max(1, Number(maxPerTier) || POOL_MAX_PER_TIER);
    this._createCanvas = createCanvas;
    this.buckets = {
      hero: [],
      mid: [],
      far: [],
    };
  }

  _allocateCanvas(width, height) {
    if (typeof this._createCanvas === "function") {
      return this._createCanvas(width, height);
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  acquire(tier = "hero") {
    const spec = BILLBOARD_TIERS[tier] || BILLBOARD_TIERS.hero;
    const bucket = this.buckets[spec.name];
    let canvas = bucket.length > 0 ? bucket.pop() : null;
    if (!canvas) {
      canvas = this._allocateCanvas(spec.width, spec.height);
    } else if (canvas.width !== spec.width || canvas.height !== spec.height) {
      canvas.width = spec.width;
      canvas.height = spec.height;
    }
    const ctx = canvas.getContext("2d");
    return { canvas, ctx, tier: spec.name, spec };
  }

  release(tier, canvas) {
    if (!canvas) return false;
    const spec = BILLBOARD_TIERS[tier];
    if (!spec) {
      canvas.width = 0;
      canvas.height = 0;
      return false;
    }
    const bucket = this.buckets[spec.name];
    if (bucket.includes(canvas)) return true;
    if (bucket.length < this.maxPerTier) {
      bucket.push(canvas);
      return true;
    }
    canvas.width = 0;
    canvas.height = 0;
    return false;
  }

  clear() {
    for (const bucket of Object.values(this.buckets)) {
      while (bucket.length > 0) {
        const canvas = bucket.pop();
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    }
  }

  stats() {
    const hero = this.buckets.hero.length;
    const mid = this.buckets.mid.length;
    const far = this.buckets.far.length;
    return { hero, mid, far, total: hero + mid + far };
  }
}

export const billboardCanvasPool = new BillboardCanvasPool();

function blinkHash01(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Mirror `character2d.js` deterministic blink schedule so idle cache stays steady
 * between blinks without dropping any 4-frame blink envelope.
 */
function computeIdleBlinkLidCover(t, seed, expression) {
  if (NO_BLINK_EXPRESSIONS.has(expression)) return 0;
  if (!Number.isFinite(t) || t < 0) return 0;
  const safeT = t > 600 ? t % 600 : t;
  const s = Number.isFinite(seed) ? seed : 1;
  let cursor = 0;
  for (let cycle = 0; cycle < 1200; cycle++) {
    const interval = 0.5 + blinkHash01(s * 97.13 + cycle * 31.71) * 1.8;
    const blinkStart = cursor + interval;
    if (safeT < blinkStart) return 0;
    const localT = safeT - blinkStart;
    if (localT < BLINK_DUR_SEC) {
      const frameIdx = Math.min(3, Math.floor((localT / BLINK_DUR_SEC) * 4));
      return BLINK_ENVELOPE[frameIdx];
    }
    cursor = blinkStart + BLINK_DUR_SEC;
  }
  return 0;
}

let sharedCardGeo = null;
let sharedShadowGeo = null;
let sharedShadowMat = null;

function ensureSharedResources(THREE) {
  if (!sharedCardGeo) {
    sharedCardGeo = new THREE.PlaneGeometry(CARD_WIDTH_M, CARD_HEIGHT_M);
    // Shift geometry so Canvas2D y = FOOT_PX_Y sits at local y = 0 (ground plane)
    const footLift = CARD_HEIGHT_M * (0.5 - (CARD_PX_H - FOOT_PX_Y) / CARD_PX_H);
    sharedCardGeo.translate(0, footLift, 0);
  }
  if (!sharedShadowGeo || !sharedShadowMat) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    const g = cv.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 61);
    grad.addColorStop(0.0, "#6c6e8c");
    grad.addColorStop(0.32, "#767896");
    grad.addColorStop(0.52, "#a2a3b8");
    grad.addColorStop(0.72, "#d8d8e4");
    grad.addColorStop(0.88, "#f4f4f8");
    grad.addColorStop(1.0, "#ffffff");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    sharedShadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    sharedShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    sharedShadowMat.userData = sharedShadowMat.userData || {};
    sharedShadowMat.userData.noInk = true;
  }
}

/**
 * Create a 2D-in-3D billboard actor rig.
 * Returns `{ group, cardMesh, shadowMesh, texture, update(opts), releaseCanvas(), getTier(), getCanvas(), faceCamera(camWorldPos), setCardShade(opts), setShadowOffset(dx, dz), dispose() }`.
 */
export function createBillboardActor(THREE, actorId, look, seed = 1, opts = {}) {
  ensureSharedResources(THREE);
  const pool = opts?.canvasPool || billboardCanvasPool;

  const texture = new THREE.CanvasTexture(null);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = false;

  const material = applyCardShadeShader(
    new THREE.MeshLambertMaterial({
      map: texture,
      alphaTest: 0.5,
      transparent: false,
      side: THREE.DoubleSide,
    }),
    {
      THREE,
      lighting: opts?.lighting || null,
      mood: opts?.mood || "calm",
    }
  );

  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: texture,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });

  const cardMesh = new THREE.Mesh(sharedCardGeo, material);
  cardMesh.name = `billboard-card-${actorId}`;
  cardMesh.customDepthMaterial = depthMaterial;
  cardMesh.castShadow =
    opts?.castShadow !== undefined
      ? Boolean(opts.castShadow)
      : shouldBillboardCastShadow({ lighting: opts?.lighting || null, mood: opts?.mood || "calm" });
  cardMesh.receiveShadow = true;
  cardMesh.userData.noInk = true;
  cardMesh.layers?.set?.(NOINK_LAYER);
  cardMesh.renderOrder = 1;

  const shadowMesh = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
  shadowMesh.name = "contact-shadow";
  shadowMesh.scale.set(0.92, 1, 0.56);
  shadowMesh.position.set(0, 0.015, 0.02);
  shadowMesh.renderOrder = 0.5;
  shadowMesh.userData.noInk = true;
  shadowMesh.layers?.set?.(NOINK_LAYER);

  const tailShadowMesh = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
  tailShadowMesh.name = "tail-shadow";
  tailShadowMesh.scale.set(0.72, 1, 1.35);
  tailShadowMesh.position.set(0.15, 0.013, 0.35);
  tailShadowMesh.renderOrder = 0.45;
  tailShadowMesh.userData.noInk = true;
  tailShadowMesh.layers?.set?.(NOINK_LAYER);

  const group = new THREE.Group();
  group.name = `actor-2din3d-${actorId}`;
  group.userData.isActorBillboard = true;
  group.userData.noInk = true;
  group.layers?.set?.(NOINK_LAYER);
  group.add(tailShadowMesh, shadowMesh, cardMesh);

  let activeCanvas = null;
  let activeCtx = null;
  let activeTier = null;
  let activeSpec = null;
  let lastUploadedW = 0;
  let lastUploadedH = 0;
  let lastDrawSig = "";
  let lastExpressionKey = null;
  let swapBlinkCounter = 0;

  function releaseCanvas() {
    if (activeCanvas) {
      pool.release(activeTier, activeCanvas);
      activeCanvas = null;
      activeCtx = null;
      activeTier = null;
      activeSpec = null;
    }
    if (lastUploadedW > 0 || lastUploadedH > 0) {
      texture.dispose?.();
      lastUploadedW = 0;
      lastUploadedH = 0;
    }
    texture.image = null;
    texture.needsUpdate = false;
    lastDrawSig = "";
  }

  function update(drawOpts = {}) {
    const pose = drawOpts.pose || "idle";
    const action = drawOpts.action || null;
    const hold = drawOpts.hold || null;
    const expression = drawOpts.expression || null;
    const lookAt = drawOpts.lookAt || null;
    const talking = Boolean(drawOpts.talking);
    const speechAmp = typeof drawOpts.speechAmp === "number" && Number.isFinite(drawOpts.speechAmp) ? drawOpts.speechAmp : null;
    const mood = drawOpts.mood || opts?.mood || "calm";
    const progress = Number(drawOpts.progress ?? 0);
    const actionProgress = Number(drawOpts.actionProgress ?? progress);
    const t = Number(drawOpts.t ?? 0);
    const styleMode = drawOpts.styleMode || "2d-sketch";
    const in3D = true;
    const inVehicle = drawOpts.inVehicle || null;
    const frontView = Boolean(drawOpts.frontView);
    const sideView = Boolean(drawOpts.sideView);
    const back3q = Boolean(drawOpts.back3q || pose === "back-3q");
    const leanDeg = Number.isFinite(Number(drawOpts.leanDeg))
      ? Math.max(-18, Math.min(18, Number(drawOpts.leanDeg)))
      : 0;
    const shoulderShrug = Number.isFinite(Number(drawOpts.shoulderShrug))
      ? Math.max(0, Math.min(1, Number(drawOpts.shoulderShrug)))
      : 0;
    const facingDir = drawOpts.facingDir !== undefined ? (drawOpts.facingDir < 0 ? -1 : 1) : 1;
    const isMoving = Boolean(drawOpts.isMoving);
    const strideDist = Number.isFinite(Number(drawOpts.strideDist)) ? Number(drawOpts.strideDist) : 0;
    const noSlide = drawOpts.noSlide !== undefined ? Boolean(drawOpts.noSlide) : true;
    const silhouette = Boolean(drawOpts.silhouette);
    const indicator = drawOpts.indicator || null;
    const holdHandsSide = drawOpts.holdHandsSide || null;
    const holdHand = drawOpts.holdHand || "right";
    const faceStyle = drawOpts.faceStyle || null;
    const inkScale =
      typeof drawOpts.inkScale === "number" && Number.isFinite(drawOpts.inkScale)
        ? drawOpts.inkScale
        : null;
    const hitReact = drawOpts.hitReact || null;
    const lightAngle = Number.isFinite(Number(drawOpts.lightAngle)) ? Number(drawOpts.lightAngle) : 0.6;
    const submerge = Number.isFinite(Number(drawOpts.submerge)) ? Math.max(0, Math.min(0.75, Number(drawOpts.submerge))) : 0;
    const ik = drawOpts.ik?.active ? drawOpts.ik : null;
    const acting = drawOpts.acting?.active ? drawOpts.acting : null;

    const effExprKey = expression || look?.face?.expression || "neutral";
    if (lastExpressionKey !== null && effExprKey !== lastExpressionKey && !NO_BLINK_EXPRESSIONS.has(effExprKey)) {
      swapBlinkCounter = 4;
    }
    lastExpressionKey = effExprKey;
    const forceBlinkCover = swapBlinkCounter > 0 ? (BLINK_ENVELOPE[4 - swapBlinkCounter] ?? 0) : 0;
    if (swapBlinkCounter > 0) swapBlinkCounter--;

    const nextTier = resolveBillboardTier(drawOpts.camDist, activeTier, Boolean(drawOpts.isCloseCamera));
    if (!activeCanvas || nextTier !== activeTier) {
      if (activeCanvas) {
        pool.release(activeTier, activeCanvas);
      }
      const acquired = pool.acquire(nextTier);
      activeCanvas = acquired.canvas;
      activeCtx = acquired.ctx;
      activeTier = acquired.tier;
      activeSpec = acquired.spec;
      if (lastUploadedW > 0 && (lastUploadedW !== activeSpec.width || lastUploadedH !== activeSpec.height)) {
        texture.dispose?.();
        lastUploadedW = 0;
        lastUploadedH = 0;
      }
      texture.image = activeCanvas;
    }

    const qhr = Math.round(Number(hitReact?.amount || 0) * 20) / 20;
    const qlAng = Math.round(lightAngle * 4) / 4;
    const qSub = Math.round(submerge * 20) / 20;
    const isTrulyIdle =
      !talking &&
      !action &&
      !ik &&
      !acting &&
      pose === "idle" &&
      !isMoving &&
      !inVehicle &&
      !indicator &&
      forceBlinkCover === 0 &&
      qhr === 0;
    let qt;
    if (isTrulyIdle) {
      // Coarse 4fps breath + full 30fps blink fidelity so stationary characters hit cache
      const effectiveExpr = expression || look?.face?.expression || null;
      const lidCover = silhouette ? 0 : computeIdleBlinkLidCover(t, seed, effectiveExpr);
      qt = lidCover > 0 ? `b${lidCover}` : Math.round(t * 4) / 4;
    } else {
      // Quantize time slightly (30fps) so deterministic redraws stay fast while smooth
      qt = Math.round(t * 30) / 30;
    }
    const qa = speechAmp === null ? "null" : speechAmp.toFixed(2);
    const qink = inkScale === null ? "null" : inkScale.toFixed(2);
    const qp = Math.round(progress * 120) / 120;
    const qap = Math.round(actionProgress * 120) / 120;
    const qStride = isMoving ? Math.round(strideDist * 60) : 0;
    const qIk = ik
      ? `${ik.mode}:${ik.side}:${Math.round(Number(ik.aimAngle2D ?? 0) * 60)}:${Math.round(Number(ik.crankPhase ?? 0) * 30)}:${ik.handCardPosition?.map((n) => Math.round(n * 100)).join(",") ?? ""}`
      : "none";
    const qLean = Math.round(leanDeg * 2) / 2;
    const qShrug = Math.round(shoulderShrug * 20) / 20;
    const qAct = acting
      ? `|${acting.phase}:${Math.round(Number(acting.hipShiftX || 0) * 200)}:${Math.round(Number(acting.torsoLeanOffset || 0) * 120)}:${Math.round(Number(acting.headTiltOffset || 0) * 120)}:${Math.round(Number(acting.shoulderTilt || 0) * 120)}:${Math.round(Number(acting.shoulderLift || 0) * 200)}:${Math.round(Number(acting.ikWeight || 0) * 60)}:${Math.round(Number(acting.freeArmSway || 0) * 60)}:${Math.round(Number(acting.freeArmDrop || 0) * 60)}:${Math.round(Number(acting.squashY || 1) * 200)}:${Math.round(Number(acting.browLift || 0) * 60)}:${Math.round(Number(acting.mouthCorner || 0) * 60)}:${Math.round(Number(acting.gazeBiasX || 0) * 40)}:${Math.round(Number(acting.gazeBiasY || 0) * 40)}`
      : "";
    const sig = `${activeTier}|${pose}|${action}|${hold}|${expression}|${lookAt}|${talking}|${qa}|${mood}|${qp}|${qap}|${qt}|${styleMode}|${in3D}|${inVehicle}|${frontView}|${sideView}|${back3q}|${qLean}|${qShrug}|${facingDir}|${isMoving}|${qStride}|${noSlide}|${silhouette}|${indicator}|${holdHandsSide}|${holdHand}|${faceStyle}|${qink}|${qhr}|${qlAng}|${qSub}|${forceBlinkCover}|${qIk}${qAct}`;

    if (sig !== lastDrawSig) {
      lastDrawSig = sig;
      const cw = activeSpec.width;
      const ch = activeSpec.height;
      activeCtx.clearRect(0, 0, cw, ch);
      drawCharacter2D(activeCtx, look, {
        x: cw * 0.5,
        y: ch * FOOT_ANCHOR_RATIO,
        scale: BASE_DRAW_SCALE * activeSpec.renderScale,
        pose,
        action,
        hold,
        expression,
        lookAt,
        talking,
        speechAmp,
        mood,
        progress,
        actionProgress,
        t,
        seed,
        styleMode,
        in3D,
        inVehicle,
        frontView,
        sideView,
        back3q,
        leanDeg,
        shoulderShrug,
        facingDir,
        isMoving,
        strideDist,
        noSlide,
        silhouette,
        indicator,
        holdHandsSide,
        holdHand,
        faceStyle,
        inkScale: inkScale ?? undefined,
        hitReact,
        lightAngle,
        forceBlinkCover,
        submerge,
        ik,
        acting,
      });
      texture.image = activeCanvas;
      texture.needsUpdate = true;
      lastUploadedW = cw;
      lastUploadedH = ch;
    }

    // Subtle shadow shrink when airborne (jump / hit_launch)
    const airborne = pose === "jump" || action === "jump" || action === "hit_launch";
    const s = airborne ? 0.62 : 1.0;
    shadowMesh.scale.set(0.92 * s, 1, 0.56 * s);
    tailShadowMesh.visible = !cardMesh.castShadow && !inVehicle && !airborne;
  }

  let shadowOffsetWorldX = 0;
  let shadowOffsetWorldZ = 0.02;

  function applyShadowPlacement() {
    const wx = Number.isFinite(shadowOffsetWorldX) ? shadowOffsetWorldX : 0;
    const wz = Number.isFinite(shadowOffsetWorldZ) ? shadowOffsetWorldZ : 0;
    const ry = group.rotation?.y || 0;
    const cosY = Math.cos(ry);
    const sinY = Math.sin(ry);
    const lx = wx * cosY - wz * sinY;
    const lz = wx * sinY + wz * cosY;
    shadowMesh.position.set(lx, 0.015, lz);
    tailShadowMesh.position.set(lx * 3.2, 0.013, lz * 3.2);
    tailShadowMesh.rotation.y = Math.atan2(lx, lz);
  }

  function faceCamera(camWorldPos) {
    if (!camWorldPos) return;
    const worldPos = new THREE.Vector3();
    group.getWorldPosition(worldPos);
    const worldYaw = Math.atan2(camWorldPos.x - worldPos.x, camWorldPos.z - worldPos.z);
    // Compensate for parent group's world Y rotation so the card faces the camera cleanly
    const parentQuat = new THREE.Quaternion();
    group.getWorldQuaternion(parentQuat);
    const parentEuler = new THREE.Euler().setFromQuaternion(parentQuat, "YXZ");
    cardMesh.rotation.y = worldYaw - parentEuler.y;
    shadowMesh.rotation.y = cardMesh.rotation.y;
    applyShadowPlacement();
  }

  function setCardShade(shadeOpts = {}) {
    updateCardShadeUniforms(material, shadeOpts);
    if (shadeOpts.castShadow !== undefined) {
      cardMesh.castShadow = Boolean(shadeOpts.castShadow);
    } else if (shadeOpts.lighting !== undefined || shadeOpts.mood !== undefined) {
      cardMesh.castShadow = shouldBillboardCastShadow({
        lighting: shadeOpts.lighting ?? null,
        mood: shadeOpts.mood ?? "calm",
      });
    }
  }

  function setShadowOffset(dx = 0, dz = 0) {
    shadowOffsetWorldX = Number.isFinite(Number(dx)) ? Number(dx) : 0;
    shadowOffsetWorldZ = Number.isFinite(Number(dz)) ? Number(dz) : 0;
    applyShadowPlacement();
  }

  function dispose() {
    releaseCanvas();
    texture.dispose?.();
    material.dispose?.();
    depthMaterial.dispose?.();
  }

  return {
    group,
    cardMesh,
    shadowMesh,
    tailShadowMesh,
    texture,
    update,
    releaseCanvas,
    getTier: () => activeTier,
    getCanvas: () => activeCanvas,
    faceCamera,
    setCardShade,
    setShadowOffset,
    dispose,
  };
}

export function disposeBillboardSharedResources() {
  billboardCanvasPool.clear();
  if (sharedCardGeo) {
    sharedCardGeo.dispose();
    sharedCardGeo = null;
  }
  if (sharedShadowGeo) {
    sharedShadowGeo.dispose();
    sharedShadowGeo = null;
  }
  if (sharedShadowMat) {
    sharedShadowMat.map?.dispose();
    sharedShadowMat.dispose();
    sharedShadowMat = null;
  }
}
