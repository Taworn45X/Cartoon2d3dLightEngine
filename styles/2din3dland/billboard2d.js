/**
 * 2D-in-3D Lit Billboard Character System for `2din3dland`.
 *
 * Inspired by `claude-animated-shorts` (`cast.ts` + `cardshade.ts`):
 * - Renders `drawCharacter2D` onto a reusable per-actor offscreen Canvas2D (`1200x760`).
 * - Wraps the canvas in a `THREE.CanvasTexture` on a cel-shaded `THREE.MeshLambertMaterial`
 *   patched with `applyCardShadeShader` (`alphaTest: 0.5`, `DoubleSide`).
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
const CARD_HEIGHT_M = 2.45;
const CARD_WIDTH_M = CARD_HEIGHT_M * (CARD_PX_W / CARD_PX_H);
const BASE_DRAW_SCALE = 1.25;

const BLINK_DUR_SEC = 4 / 30;
const BLINK_ENVELOPE = [0.5, 1, 1, 0.5];
const NO_BLINK_EXPRESSIONS = new Set(["shock", "pop", "surprised", "cool", "sleepy"]);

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
 * Returns `{ group, cardMesh, shadowMesh, update(opts), faceCamera(camWorldPos), setCardShade(opts), setShadowOffset(dx, dz), dispose() }`.
 */
export function createBillboardActor(THREE, actorId, look, seed = 1, opts = {}) {
  ensureSharedResources(THREE);

  const canvas = document.createElement("canvas");
  canvas.width = CARD_PX_W;
  canvas.height = CARD_PX_H;
  const ctx = canvas.getContext("2d");

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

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

  const group = new THREE.Group();
  group.name = `actor-2din3d-${actorId}`;
  group.userData.isActorBillboard = true;
  group.userData.noInk = true;
  group.layers?.set?.(NOINK_LAYER);
  group.add(shadowMesh, cardMesh);

  let lastDrawSig = "";

  function update(drawOpts = {}) {
    const pose = drawOpts.pose || "idle";
    const action = drawOpts.action || null;
    const hold = drawOpts.hold || null;
    const expression = drawOpts.expression || null;
    const lookAt = drawOpts.lookAt || null;
    const talking = Boolean(drawOpts.talking);
    const speechAmp = typeof drawOpts.speechAmp === "number" && Number.isFinite(drawOpts.speechAmp) ? drawOpts.speechAmp : null;
    const mood = drawOpts.mood || "calm";
    const progress = Number(drawOpts.progress ?? 0);
    const actionProgress = Number(drawOpts.actionProgress ?? progress);
    const t = Number(drawOpts.t ?? 0);
    const styleMode = drawOpts.styleMode || "2d-sketch";
    const in3D = true;
    const inVehicle = drawOpts.inVehicle || null;
    const frontView = Boolean(drawOpts.frontView);
    const sideView = Boolean(drawOpts.sideView);
    const facingDir = drawOpts.facingDir !== undefined ? (drawOpts.facingDir < 0 ? -1 : 1) : 1;
    const isMoving = Boolean(drawOpts.isMoving);
    const noSlide = drawOpts.noSlide !== undefined ? Boolean(drawOpts.noSlide) : true;
    const silhouette = Boolean(drawOpts.silhouette);
    const indicator = drawOpts.indicator || null;
    const holdHandsSide = drawOpts.holdHandsSide || null;
    const holdHand = drawOpts.holdHand || "right";
    const faceStyle = drawOpts.faceStyle || null;
    const hitReact = drawOpts.hitReact || null;

    const qhr = Math.round(Number(hitReact?.amount || 0) * 20) / 20;
    const isTrulyIdle =
      !talking &&
      !action &&
      pose === "idle" &&
      !isMoving &&
      !inVehicle &&
      !indicator &&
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
    const qp = Math.round(progress * 120) / 120;
    const qap = Math.round(actionProgress * 120) / 120;
    const sig = `${pose}|${action}|${hold}|${expression}|${lookAt}|${talking}|${qa}|${mood}|${qp}|${qap}|${qt}|${styleMode}|${in3D}|${inVehicle}|${frontView}|${sideView}|${facingDir}|${isMoving}|${noSlide}|${silhouette}|${indicator}|${holdHandsSide}|${holdHand}|${faceStyle}|${qhr}`;

    if (sig !== lastDrawSig) {
      lastDrawSig = sig;
      ctx.clearRect(0, 0, CARD_PX_W, CARD_PX_H);
      drawCharacter2D(ctx, look, {
        x: CARD_PX_W * 0.5,
        y: FOOT_PX_Y,
        scale: BASE_DRAW_SCALE,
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
        facingDir,
        isMoving,
        noSlide,
        silhouette,
        indicator,
        holdHandsSide,
        holdHand,
        faceStyle,
        hitReact,
      });
      texture.needsUpdate = true;
    }

    // Subtle shadow shrink when airborne (jump / hit_launch)
    const airborne = pose === "jump" || action === "jump" || action === "hit_launch";
    const s = airborne ? 0.62 : 1.0;
    shadowMesh.scale.set(0.92 * s, 1, 0.56 * s);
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
    texture.dispose();
    material.dispose();
    depthMaterial.dispose();
  }

  return { group, cardMesh, shadowMesh, update, faceCamera, setCardShade, setShadowOffset, dispose };
}

export function disposeBillboardSharedResources() {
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
