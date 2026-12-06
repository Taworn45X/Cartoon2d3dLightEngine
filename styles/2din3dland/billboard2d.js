/**
 * 2D-in-3D Lit Billboard Character System for `2din3dland`.
 *
 * Inspired by `claude-animated-shorts` (`cast.ts` + `cardshade.ts`):
 * - Renders `drawCharacter2D` onto a reusable per-actor offscreen Canvas2D (`640x760`).
 * - Wraps the canvas in a `THREE.CanvasTexture` on a lit `THREE.MeshStandardMaterial`
 *   vertical card (`alphaTest: 0.42`, `DoubleSide`, `roughness: 0.84`).
 * - Attaches `MeshDepthMaterial` (`RGBADepthPacking`, `alphaTest: 0.42`) so the 2D
 *   cartoon silhouette casts real 3D shadows and receives 3D scene lighting.
 * - Uses yaw-only billboarding toward the active camera + soft contact shadow blob.
 */

import { drawCharacter2D } from "../shared-2d/character2d.js";

const CARD_PX_W = 640;
const CARD_PX_H = 760;
const FOOT_PX_Y = 710;
const CARD_HEIGHT_M = 2.45;
const CARD_WIDTH_M = CARD_HEIGHT_M * (CARD_PX_W / CARD_PX_H);
const BASE_DRAW_SCALE = 1.25;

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
    cv.width = cv.height = 64;
    const g = cv.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(18, 16, 22, 0.48)");
    grad.addColorStop(0.5, "rgba(18, 16, 22, 0.22)");
    grad.addColorStop(1, "rgba(18, 16, 22, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    sharedShadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    sharedShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
  }
}

/**
 * Create a 2D-in-3D billboard actor rig.
 * Returns `{ group, cardMesh, shadowMesh, update(opts), faceCamera(camWorldPos), dispose() }`.
 */
export function createBillboardActor(THREE, actorId, look, seed = 1) {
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

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.42,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });

  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: texture,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });

  const cardMesh = new THREE.Mesh(sharedCardGeo, material);
  cardMesh.name = `billboard-card-${actorId}`;
  cardMesh.customDepthMaterial = depthMaterial;
  cardMesh.castShadow = true;
  cardMesh.receiveShadow = true;
  cardMesh.userData.noInk = true;
  cardMesh.renderOrder = 1;

  const shadowMesh = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
  shadowMesh.name = "contact-shadow";
  shadowMesh.scale.set(0.92, 1, 0.56);
  shadowMesh.position.set(0, 0.015, 0.02);
  shadowMesh.userData.noInk = true;

  const group = new THREE.Group();
  group.name = `actor-2din3d-${actorId}`;
  group.userData.isActorBillboard = true;
  group.userData.noInk = true;
  group.add(shadowMesh, cardMesh);

  let lastDrawSig = "";

  function update(drawOpts = {}) {
    const pose = drawOpts.pose || "idle";
    const action = drawOpts.action || null;
    const hold = drawOpts.hold || null;
    const expression = drawOpts.expression || null;
    const lookAt = drawOpts.lookAt || null;
    const talking = Boolean(drawOpts.talking);
    const speechAmp = drawOpts.speechAmp ?? 0;
    const mood = drawOpts.mood || "calm";
    const progress = Number(drawOpts.progress ?? 0);
    const actionProgress = Number(drawOpts.actionProgress ?? progress);
    const t = Number(drawOpts.t ?? 0);

    // Quantize time slightly (30fps) so deterministic redraws stay fast while smooth
    const qt = Math.round(t * 30) / 30;
    const qa = Math.round(Number(speechAmp || 0) * 20) / 20;
    const qp = Math.round(progress * 120) / 120;
    const qap = Math.round(actionProgress * 120) / 120;
    const sig = `${pose}|${action}|${hold}|${expression}|${lookAt}|${talking}|${qa}|${mood}|${qp}|${qap}|${qt}`;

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
        styleMode: "2d-atmos",
      });
      texture.needsUpdate = true;
    }

    // Subtle shadow shrink when airborne (jump / hit_launch)
    const airborne = pose === "jump" || action === "jump" || action === "hit_launch";
    const s = airborne ? 0.62 : 1.0;
    shadowMesh.scale.set(0.92 * s, 1, 0.56 * s);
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
  }

  function dispose() {
    texture.dispose();
    material.dispose();
    depthMaterial.dispose();
  }

  return { group, cardMesh, shadowMesh, update, faceCamera, dispose };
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
