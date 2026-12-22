import test from "node:test";
import assert from "node:assert/strict";

import {
  BILLBOARD_CARD_HEIGHT_M,
  computeActorCentroid,
  computeMinSafeDistance,
  estimateBillboardEyesOffsetX,
  estimateFaceFrameRatio,
  evaluate2d3dCamera,
} from "../styles/2din3dland/camera2d3d.js";
import { computeCharacterRigMetrics } from "../styles/shared-2d/character2d.js";

const ASPECT_9_16 = 1080 / 1920;
const ASPECT_16_9 = 1920 / 1080;
const RAIL_CFG = { basePos: [0, 1.6, 7.2], fov: 54 };

function actorHeadMetrics(height) {
  const m = computeCharacterRigMetrics(null, { actorScale: height / BILLBOARD_CARD_HEIGHT_M }).world;
  return { headHeight: m.faceHeight, headCenterY: m.faceCenterY };
}

test("estimateFaceFrameRatio matches analytical perspective projection and guards degenerate camera", () => {
  const fovDeg = 40;
  const d = 2.0;
  const headH = 0.8;
  const headY = 1.7;
  const res = estimateFaceFrameRatio([0, headY, d], [0, headY, 0], fovDeg, headH, headY);
  const expectedVisibleH = 2 * d * Math.tan((fovDeg * Math.PI) / 360);
  const expectedRatio = headH / expectedVisibleH;

  assert.ok(Math.abs(res.faceHeightRatio - expectedRatio) < 1e-6);
  assert.ok(Math.abs(res.headTopNdc - expectedRatio) < 1e-6);
  assert.ok(Math.abs(res.headBottomNdc + expectedRatio) < 1e-6);

  const deg = estimateFaceFrameRatio([0, 1, 0], [0, 1, 0], fovDeg, headH, 1);
  assert.deepEqual(deg, { faceHeightRatio: 0, headTopNdc: 0, headBottomNdc: 0 });
});

test("extreme-close-up frames head tightly for standard, tall, and short actors in 9:16 and 16:9", () => {
  const heights = [
    { label: "short", height: 1.6 },
    { label: "standard", height: BILLBOARD_CARD_HEIGHT_M },
    { label: "tall", height: 3.2 },
  ];
  const aspects = [
    { label: "9:16", aspect: ASPECT_9_16 },
    { label: "16:9", aspect: ASPECT_16_9 },
  ];

  for (const { label: hLabel, height } of heights) {
    const bounds = computeActorCentroid([{ x: 0, y: 0, z: 0, height }]);
    const { headHeight, headCenterY } = actorHeadMetrics(height);

    for (const { label: aLabel, aspect } of aspects) {
      const cam = evaluate2d3dCamera("extreme-close-up", RAIL_CFG, 0.5, 0, bounds, null, { aspect });
      const framing = estimateFaceFrameRatio(cam.position, cam.target, cam.fov, headHeight, headCenterY);

      assert.ok(
        framing.faceHeightRatio >= 0.70 && framing.faceHeightRatio <= 0.96,
        `${hLabel}/${aLabel}: expected faceHeightRatio in [0.70, 0.96], got ${framing.faceHeightRatio.toFixed(3)}`
      );
      assert.ok(
        framing.headTopNdc <= 0.95 && framing.headBottomNdc >= -0.95,
        `${hLabel}/${aLabel}: head clipped (top=${framing.headTopNdc.toFixed(3)}, bottom=${framing.headBottomNdc.toFixed(3)})`
      );
    }
  }
});

test("extreme-close-up is much tighter than close-up, ots, and wide-establish (and excludes boots)", () => {
  const bounds = computeActorCentroid([{ x: 0, y: 0, z: 0, height: BILLBOARD_CARD_HEIGHT_M }]);
  const { headHeight, headCenterY } = actorHeadMetrics(BILLBOARD_CARD_HEIGHT_M);

  const measure = (cameraType, opts = {}) => {
    const cam = evaluate2d3dCamera(cameraType, RAIL_CFG, 0.5, 0, bounds, null, {
      aspect: ASPECT_9_16,
      ...opts,
    });
    return {
      cam,
      ...estimateFaceFrameRatio(cam.position, cam.target, cam.fov, headHeight, headCenterY),
    };
  };

  const ecu = measure("extreme-close-up");
  const ecuIndoor = measure("extreme-close-up", { indoor: true });
  const closeUp = measure("close-up");
  const otsL = measure("ots-foreground-left");
  const otsR = measure("ots-foreground-right");
  const wide = measure("wide-establish");

  assert.ok(ecu.faceHeightRatio > closeUp.faceHeightRatio * 1.5, `ECU (${ecu.faceHeightRatio.toFixed(3)}) must be much tighter than close-up (${closeUp.faceHeightRatio.toFixed(3)})`);
  assert.ok(ecu.faceHeightRatio > otsL.faceHeightRatio * 1.5, `ECU (${ecu.faceHeightRatio.toFixed(3)}) must be much tighter than ots-left (${otsL.faceHeightRatio.toFixed(3)})`);
  assert.ok(ecu.faceHeightRatio > otsR.faceHeightRatio * 1.5, `ECU (${ecu.faceHeightRatio.toFixed(3)}) must be much tighter than ots-right (${otsR.faceHeightRatio.toFixed(3)})`);
  assert.ok(ecu.faceHeightRatio > wide.faceHeightRatio * 2.0, `ECU (${ecu.faceHeightRatio.toFixed(3)}) must be much tighter than wide (${wide.faceHeightRatio.toFixed(3)})`);

  // Indoor finalize must not push ECU out to full-body distance
  assert.ok(
    Math.abs(ecuIndoor.cam.position[2] - ecu.cam.position[2]) < 1e-6,
    `indoor finalize should keep ECU tight (indoor=${ecuIndoor.cam.position[2]}, outdoor=${ecu.cam.position[2]})`
  );

  // Full body check: boots (y=0) must be far below the bottom frame edge (ndc < -1.0)
  const feetCheck = estimateFaceFrameRatio(ecu.cam.position, ecu.cam.target, ecu.cam.fov, 0.01, 0);
  assert.ok(feetCheck.headBottomNdc < -1.2, `boots should be cropped well below frame, got ndc=${feetCheck.headBottomNdc.toFixed(3)}`);
});

test("multi-actor bounds do not push extreme-close-up back out to a wide shot", () => {
  const twoActorBounds = computeActorCentroid([
    { x: -1.6, y: 0, z: 0, height: BILLBOARD_CARD_HEIGHT_M },
    { x: 1.6, y: 0, z: 0, height: BILLBOARD_CARD_HEIGHT_M },
  ]);
  const ecuMinDist = computeMinSafeDistance(twoActorBounds, {
    fovDeg: 38,
    aspect: ASPECT_9_16,
    cameraType: "extreme-close-up",
  });
  const ecuCam = evaluate2d3dCamera("extreme-close-up", RAIL_CFG, 0.5, 0, twoActorBounds, null, {
    aspect: ASPECT_9_16,
  });

  assert.ok(ecuMinDist < 3.0, `multi-actor ECU minDist should stay tight, got ${ecuMinDist.toFixed(3)}`);
  assert.ok(ecuCam.position[2] <= 2.2, `multi-actor ECU camera z should stay tight, got ${ecuCam.position[2].toFixed(3)}`);
});

test("evaluate2d3dCamera extreme-close-up is strictly deterministic (no jitter)", () => {
  const bounds = computeActorCentroid([{ x: 0.4, y: 0, z: -0.2, height: BILLBOARD_CARD_HEIGHT_M }]);
  const first = evaluate2d3dCamera("extreme-close-up", RAIL_CFG, 0.37, 1.11, bounds, null, { aspect: ASPECT_9_16 });
  for (let i = 0; i < 20; i++) {
    const next = evaluate2d3dCamera("extreme-close-up", RAIL_CFG, 0.37, 1.11, bounds, null, { aspect: ASPECT_9_16 });
    assert.deepEqual(next, first);
  }
});

test("9:16 extreme-close-up centers lateral lookAt/bean eyes+glasses safely inside frame and keeps NaN-free wide pullback", () => {
  const bean = computeCharacterRigMetrics(null, { faceStyle: "bean" });
  const baseBounds = computeActorCentroid([{ x: 0, y: 0, z: 0, height: BILLBOARD_CARD_HEIGHT_M }]);

  for (const lookAt of ["right", "left"]) {
    const eyesOffsetX = estimateBillboardEyesOffsetX({
      lookAt,
      facingDir: 1,
      faceStyle: "bean",
      pxToM: bean.pxToM,
      headR: bean.local.headR,
      eyesHalfW: bean.world.eyesHalfW,
      lookAtIsScreenSpace: true,
    });
    assert.ok(Number.isFinite(eyesOffsetX) && Math.sign(eyesOffsetX) === (lookAt === "right" ? 1 : -1));

    const bounds = {
      ...baseBounds,
      primaryHeadMetrics: {
        ...bean.world,
        actorBaseY: 0,
        x: 0,
        z: 0,
        eyesOffsetX,
      },
    };
    const cam = evaluate2d3dCamera("extreme-close-up", RAIL_CFG, 0.5, 0, bounds, null, { aspect: ASPECT_9_16 });
    assert.equal(cam.cameraTrace.eyesInFrame, true);
    assert.ok(cam.cameraTrace.predictedFaceRatio >= 0.70 && cam.cameraTrace.predictedFaceRatio <= 0.96);
    assert.ok(Math.abs(cam.target[0] - eyesOffsetX) < 1e-4, `camera target X (${cam.target[0]}) should track eyesOffsetX (${eyesOffsetX})`);

    // Verify outer glasses rim (40.5 px from shifted eye center) stays comfortably inside [-0.95, +0.95] NDC
    const dist = cam.position[2] - cam.target[2];
    const halfVisibleW = dist * Math.tan((cam.fov * Math.PI) / 360) * ASPECT_9_16;
    const glassOuterHalfW = 40.5 * bean.pxToM;
    const leftEdgeNdc = (eyesOffsetX - glassOuterHalfW - cam.target[0]) / halfVisibleW;
    const rightEdgeNdc = (eyesOffsetX + glassOuterHalfW - cam.target[0]) / halfVisibleW;
    assert.ok(leftEdgeNdc >= -0.92 && rightEdgeNdc <= 0.92, `${lookAt}: glasses rim clipped [${leftEdgeNdc.toFixed(3)}, ${rightEdgeNdc.toFixed(3)}]`);
  }

  // Carried action="look_at" with facingDir=-1 shifts screen-left and camera compensates left
  const carriedOffset = estimateBillboardEyesOffsetX({
    lookAt: null,
    action: "look_at",
    facingDir: -1,
    faceStyle: "bean",
    pxToM: bean.pxToM,
    headR: bean.local.headR,
    eyesHalfW: bean.world.eyesHalfW,
  });
  assert.ok(carriedOffset < -0.02, `expected negative screen-left offset for look_at facingDir=-1, got ${carriedOffset}`);

  // Extra-wide face/glasses pulls camera back to keep eyes inside frame instead of shrinking back in
  const wideBounds = {
    ...baseBounds,
    primaryHeadMetrics: {
      ...bean.world,
      eyesHalfW: 0.24,
      actorBaseY: 0,
      x: 0,
      z: 0,
      eyesOffsetX: 0,
    },
  };
  const wideCam = evaluate2d3dCamera("extreme-close-up", RAIL_CFG, 0.5, 0, wideBounds, null, { aspect: ASPECT_9_16 });
  assert.equal(wideCam.cameraTrace.eyesInFrame, true);

  // NaN resilience
  assert.equal(estimateBillboardEyesOffsetX({ lookAt: NaN, facingDir: NaN, pxToM: NaN, eyesHalfW: NaN }), 0);
});
