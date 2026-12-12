import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";

import {
  computeActorCentroid,
  computeMinSafeDistance,
  evaluate2d3dCamera,
} from "../styles/2din3dland/camera2d3d.js";
import {
  STAGE_CONFIGS,
  buildStageGeometry,
  evaluateCameraRail,
} from "../styles/3d-diorama/stages.js";
import { drawCharacter2D } from "../styles/shared-2d/character2d.js";

const ASPECT_9_16 = 1080 / 1920;

function visibleHorizontalSpanM(camState, targetZ = 0, aspect = ASPECT_9_16) {
  const dx = camState.position[0] - camState.target[0];
  const dy = camState.position[1] - camState.target[1];
  const dz = camState.position[2] - targetZ;
  const dist = Math.hypot(dx, dy, dz);
  const tanHalfV = Math.tan(((camState.fov ?? 54) * Math.PI) / 360);
  return 2 * dist * tanHalfV * aspect;
}

function makeTracingCanvas2D(width = 1200, height = 760) {
  const ops = [];
  const stack = [];
  let mat = [1, 0, 0, 1, 0, 0]; // a, b, c, d, e, f

  const mul = (m1, m2) => [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
  const xform = (x, y) => [mat[0] * x + mat[2] * y + mat[4], mat[1] * x + mat[3] * y + mat[5]];
  const makeGrad = () => ({ addColorStop() {} });

  const ctx = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: "12px sans-serif",
    textAlign: "left",
    textBaseline: "alphabetic",
    save() {
      stack.push([...mat]);
    },
    restore() {
      if (stack.length > 0) mat = stack.pop();
    },
    translate(tx, ty) {
      mat = mul(mat, [1, 0, 0, 1, tx, ty]);
    },
    scale(sx, sy) {
      mat = mul(mat, [sx, 0, 0, sy, 0, 0]);
    },
    rotate(rad) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      mat = mul(mat, [c, s, -s, c, 0, 0]);
    },
    clearRect() {},
    fillRect(x, y, w, h) {
      ops.push(["fillRect", ...xform(x, y).map((v) => +v.toFixed(2)), +w.toFixed(2), +h.toFixed(2)]);
    },
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo(x, y) {
      ops.push(["M", ...xform(x, y).map((v) => +v.toFixed(2))]);
    },
    lineTo(x, y) {
      ops.push(["L", ...xform(x, y).map((v) => +v.toFixed(2))]);
    },
    quadraticCurveTo(cx, cy, x, y) {
      ops.push(["Q", ...xform(cx, cy).map((v) => +v.toFixed(2)), ...xform(x, y).map((v) => +v.toFixed(2))]);
    },
    bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
      ops.push([
        "C",
        ...xform(c1x, c1y).map((v) => +v.toFixed(2)),
        ...xform(c2x, c2y).map((v) => +v.toFixed(2)),
        ...xform(x, y).map((v) => +v.toFixed(2)),
      ]);
    },
    rect() {},
    clip() {},
    arc(x, y, r) {
      ops.push(["arc", ...xform(x, y).map((v) => +v.toFixed(2)), +r.toFixed(2)]);
    },
    ellipse(x, y, rx, ry) {
      ops.push(["ellipse", ...xform(x, y).map((v) => +v.toFixed(2)), +rx.toFixed(2), +ry.toFixed(2)]);
    },
    roundRect(x, y, w, h) {
      ops.push(["roundRect", ...xform(x, y).map((v) => +v.toFixed(2)), +w.toFixed(2), +h.toFixed(2)]);
    },
    fill() {
      ops.push(["fill"]);
    },
    stroke() {
      ops.push(["stroke"]);
    },
    fillText() {},
    strokeText() {},
    measureText(text) {
      return { width: String(text || "").length * 8 };
    },
    setLineDash() {},
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    createPattern() {
      return {};
    },
    createImageData(w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData() {},
  };

  return { width, height, ctx, ops };
}

const SAMPLE_LOOK = {
  body: { height: 1.0, build: "regular", skin: "#f5cfb0", headScale: 1.0 },
  face: { eyeColor: "#1f2937", brows: "soft", blush: true },
  hair: { style: "short", color: "#261914" },
  outfit: { top: { style: "tshirt", color: "#3b82f6" }, bottom: { style: "pants", color: "#1e293b" } },
  accessories: [],
};

test("Outdoor wide-establish expands scale & horizontal span vs close-up and indoor wide-establish", () => {
  const bounds = computeActorCentroid([{ x: 0, y: 0, z: 0.4 }]);
  const outdoorCfg = STAGE_CONFIGS.isaan_rice_field;
  const indoorCfg = STAGE_CONFIGS.living_room;

  const outdoorWide = evaluate2d3dCamera("wide-establish", outdoorCfg, 0.0, 0.0, bounds, evaluateCameraRail, {
    fovDeg: 54,
    aspect: ASPECT_9_16,
    indoor: false,
    shotDuration: 3.0,
  });
  const indoorWide = evaluate2d3dCamera("wide-establish", indoorCfg, 0.0, 0.0, bounds, evaluateCameraRail, {
    fovDeg: 54,
    aspect: ASPECT_9_16,
    indoor: true,
    shotDuration: 3.0,
  });
  const outdoorClose = evaluate2d3dCamera("close-up", outdoorCfg, 0.5, 1.5, bounds, evaluateCameraRail, {
    fovDeg: 54,
    aspect: ASPECT_9_16,
    indoor: false,
    shotDuration: 3.0,
  });
  const outdoorHero = evaluate2d3dCamera("explainer-hero", outdoorCfg, 0.5, 1.5, bounds, evaluateCameraRail, {
    fovDeg: 54,
    aspect: ASPECT_9_16,
    indoor: false,
    shotDuration: 3.0,
  });

  const outWideSpan = visibleHorizontalSpanM(outdoorWide, bounds.centroid[2]);
  const inWideSpan = visibleHorizontalSpanM(indoorWide, bounds.centroid[2]);
  const closeSpan = visibleHorizontalSpanM(outdoorClose, bounds.centroid[2]);

  assert.ok(outdoorWide.fov >= 59.5, `outdoor wide-establish FOV should bump toward 60°, got ${outdoorWide.fov}`);
  assert.ok(outWideSpan >= 8.0 && outWideSpan <= 11.5, `outdoor wide horizontal span should be ~8–11m, got ${outWideSpan.toFixed(2)}m`);
  assert.ok(outWideSpan > inWideSpan * 1.45, `outdoor wide span (${outWideSpan.toFixed(2)}m) should clearly exceed indoor wide (${inWideSpan.toFixed(2)}m)`);
  assert.ok(outWideSpan > closeSpan * 2.2, `outdoor wide span (${outWideSpan.toFixed(2)}m) should strongly contrast close-up (${closeSpan.toFixed(2)}m)`);
  assert.ok(outdoorClose.position[2] < 5.5, `close-up must remain tight (z=${outdoorClose.position[2].toFixed(2)})`);
  assert.ok(outdoorHero.position[2] < 5.8, `explainer-hero must remain intimate (z=${outdoorHero.position[2].toFixed(2)})`);

  // Verify relaxed outdoor minSafeDistance thresholds vs close-up
  const safeOutWide = computeMinSafeDistance(bounds, { fovDeg: 60, aspect: ASPECT_9_16, cameraType: "wide-establish", outdoor: true });
  const safeOutPush = computeMinSafeDistance(bounds, { fovDeg: 54, aspect: ASPECT_9_16, cameraType: "slow-push", outdoor: true });
  const safeClose = computeMinSafeDistance(bounds, { fovDeg: 54, aspect: ASPECT_9_16, cameraType: "close-up", outdoor: true });
  assert.ok(safeOutWide >= 7.2 && safeOutWide <= 9.2, `outdoor wide minSafeDist=${safeOutWide.toFixed(2)}m`);
  assert.ok(safeOutPush >= 6.0 && safeOutPush < safeOutWide, `outdoor slow-push minSafeDist=${safeOutPush.toFixed(2)}m`);
  assert.ok(safeClose < 4.5, `close-up minSafeDist should stay tight (${safeClose.toFixed(2)}m)`);

  // Verify 3d-diorama evaluateCameraRail wide-establish uses outdoor pullback
  const railWide = evaluateCameraRail("wide-establish", outdoorCfg, 0.0, 0.0);
  assert.ok(railWide.position[2] >= 16.0, `stages.js wide-establish should pull back to ~16.8m, got ${railWide.position[2]}`);
});

test("Outdoor cameras smoothly track lateral x runs across [-5, +5] deterministically without edge clipping", () => {
  const outdoorCfg = STAGE_CONFIGS.isaan_rice_field;
  for (const cameraType of ["wide-establish", "slow-push", "static", "aerial-swoop"]) {
    for (const progress of [0, 0.25, 0.5, 0.75, 1.0]) {
      const liveX = -5 + progress * 10;
      const bounds = computeActorCentroid([{ x: liveX, y: 0, z: 0.4 }]);
      const opts = { fovDeg: 54, aspect: ASPECT_9_16, indoor: false, shotDuration: 3.0 };
      const camA = evaluate2d3dCamera(cameraType, outdoorCfg, progress, progress * 3.0, bounds, evaluateCameraRail, opts);
      const camB = evaluate2d3dCamera(cameraType, outdoorCfg, progress, progress * 3.0, bounds, evaluateCameraRail, opts);
      assert.deepEqual(camA, camB, `${cameraType} must be deterministic`);

      const targetErr = Math.abs(camA.target[0] - liveX);
      assert.ok(targetErr < 0.3, `${cameraType} p=${progress} target.x=${camA.target[0].toFixed(2)} drifted from x=${liveX}`);

      const halfSpan = visibleHorizontalSpanM(camA, bounds.centroid[2]) * 0.5;
      const actorHalfW = (bounds.maxX - bounds.minX) * 0.5;
      assert.ok(
        targetErr + actorHalfW < halfSpan,
        `${cameraType} p=${progress} actor edge (${(targetErr + actorHalfW).toFixed(2)}m) clipped halfSpan=${halfSpan.toFixed(2)}m`
      );
    }
  }
});

test("isaan_rice_field stage builds cleanly with expanded open-countryside layout and zero wireframes", () => {
  const cfg = STAGE_CONFIGS.isaan_rice_field;
  assert.equal(cfg.outdoor, true);
  assert.deepEqual(cfg.basePos, [0, 2.05, 9.6]);
  assert.equal(cfg.widePullback, 7.2);

  const built = buildStageGeometry(THREE, "isaan_rice_field", "calm", null);
  assert.ok(built?.stageGroup, "stageGroup should be built");

  const meshes = [];
  built.stageGroup.traverse((obj) => {
    if (!obj.isMesh) return;
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp);
    meshes.push({ obj, wp });
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      assert.notEqual(m?.wireframe, true, `Mesh "${obj.name || obj.geometry?.type}" must not use wireframe: true`);
    }
  });

  // Expanded paddy floor (>= 70m x 70m)
  const paddyBase = meshes.find(({ obj }) => {
    const p = obj.geometry?.parameters;
    return p && p.width >= 70 && p.depth >= 70;
  });
  assert.ok(paddyBase, "isaan_rice_field must contain >= 70m x 70m paddy expanse");

  // Foreground bund (width >= 50m around z=0.75) & bridge (x=0, width >= 2.0, z=-2.0)
  const fgBund = meshes.find(({ obj, wp }) => {
    const p = obj.geometry?.parameters;
    return p && p.width >= 50 && Math.abs(wp.z - 0.75) < 0.2;
  });
  assert.ok(fgBund, "isaan_rice_field must have expanded foreground earthen bund at z=0.75");

  const bridge = meshes.find(({ obj, wp }) => {
    const p = obj.geometry?.parameters;
    return p && Math.abs(p.width - 2.1) < 0.15 && Math.abs(wp.x) < 0.15 && Math.abs(wp.z - (-2.0)) < 0.15;
  });
  assert.ok(bridge, "isaan_rice_field must have wider wooden bridge centered at (0, -2.0)");

  // Open ground-level pavilion (ศาลาโล่งกลางนา) centered at hx=3.9, hz=-5.2
  const hutDeck = meshes.find(({ obj, wp }) => {
    const p = obj.geometry?.parameters;
    return p && p.width >= 2.2 && p.depth >= 2.0 && wp.y <= 0.25 && Math.abs(wp.x - 3.9) < 0.1 && Math.abs(wp.z - (-5.2)) < 0.1;
  });
  assert.ok(hutDeck, "isaan_rice_field pavilion deck should be ground-level at (3.9, -5.2)");

  const blockingHutFront = meshes.filter(({ obj, wp }) => {
    const box = new THREE.Box3().setFromObject(obj);
    return box.max.y > 0.35 && wp.x > 2.8 && wp.x < 4.6 && wp.z > -4.0 && wp.z < -2.7;
  });
  assert.equal(blockingHutFront.length, 0, "space in front of hut (x~3.7, z~-3.4) must stay unobstructed");
});

test("drawCharacter2D supports distance-synced strideDist and narrow-track isBackView depth gait", () => {
  // 1. Distance-synced strideDist at fixed wall-clock t=0
  const walkA = makeTracingCanvas2D();
  const walkB = makeTracingCanvas2D();
  const walkRepeat = makeTracingCanvas2D();
  drawCharacter2D(walkA.ctx, SAMPLE_LOOK, {
    x: 600,
    y: 710,
    t: 0,
    action: "walk",
    sideView: true,
    strideDist: 0.17,
    in3D: true,
  });
  drawCharacter2D(walkB.ctx, SAMPLE_LOOK, {
    x: 600,
    y: 710,
    t: 0,
    action: "walk",
    sideView: true,
    strideDist: 0.51,
    in3D: true,
  });
  drawCharacter2D(walkRepeat.ctx, SAMPLE_LOOK, {
    x: 600,
    y: 710,
    t: 0,
    action: "walk",
    sideView: true,
    strideDist: 0.17,
    in3D: true,
  });
  assert.ok(walkA.ops.length > 20, "walk should emit 2D drawing commands");
  assert.deepEqual(walkA.ops, walkRepeat.ops, "strideDist draw must be deterministic");
  assert.notDeepEqual(walkA.ops, walkB.ops, "changing strideDist at fixed t=0 must advance walk pose");

  const runA = makeTracingCanvas2D();
  const runB = makeTracingCanvas2D();
  drawCharacter2D(runA.ctx, SAMPLE_LOOK, {
    x: 600,
    y: 710,
    t: 0,
    p: 0.5,
    actionProgress: 0.5,
    action: "run",
    sideView: true,
    strideDist: 0.25,
    in3D: true,
  });
  drawCharacter2D(runB.ctx, SAMPLE_LOOK, {
    x: 600,
    y: 710,
    t: 0,
    p: 0.5,
    actionProgress: 0.5,
    action: "run",
    sideView: true,
    strideDist: 0.79,
    in3D: true,
  });
  assert.notDeepEqual(runA.ops, runB.ops, "changing strideDist at fixed t=0 must advance run pose");

  // 2. isBackView depth gait: legs stay on narrow vertical tracks (no crab-walk horizontal swing) with alternating vertical lift
  const backSamples = [0.05, 0.22, 0.39, 0.56].map((sd) => {
    const cv = makeTracingCanvas2D();
    drawCharacter2D(cv.ctx, SAMPLE_LOOK, {
      x: 600,
      y: 710,
      t: 0,
      pose: "back-view",
      action: "walk",
      strideDist: sd,
      in3D: true,
    });
    return cv;
  });
  assert.notDeepEqual(backSamples[0].ops, backSamples[2].ops, "back-view walk must animate vertical heel lift across strideDist");

  // Track left/right shoe ellipse centers in back-view across stride phases:
  // X stays locked on narrow vertical tracks while Y lifts vertically; side-view swings X broadly.
  const backShoeCenters = backSamples.flatMap((cv) =>
    cv.ops.filter((op) => op[0] === "ellipse" && op[2] >= 660 && op[3] >= 8)
  );
  const backLeftXs = backShoeCenters.filter((op) => op[1] < 600).map((op) => op[1]);
  const backRightXs = backShoeCenters.filter((op) => op[1] > 600).map((op) => op[1]);
  const backYs = backShoeCenters.map((op) => op[2]);
  assert.ok(backLeftXs.length >= 2 && backRightXs.length >= 2, "expected left & right shoe ellipses in back-view");
  const backLeftSwingX = Math.max(...backLeftXs) - Math.min(...backLeftXs);
  const backRightSwingX = Math.max(...backRightXs) - Math.min(...backRightXs);
  const backLiftY = Math.max(...backYs) - Math.min(...backYs);
  assert.ok(backLeftSwingX < 6 && backRightSwingX < 6, `back-view shoes must not crab-walk sideways (dxL=${backLeftSwingX.toFixed(1)}, dxR=${backRightSwingX.toFixed(1)})`);
  assert.ok(backLiftY >= 12, `back-view walk must show alternating vertical heel lift (dy=${backLiftY.toFixed(1)}px)`);

  const sideSamples = [0.05, 0.22, 0.39, 0.56].map((sd) => {
    const cv = makeTracingCanvas2D();
    drawCharacter2D(cv.ctx, SAMPLE_LOOK, {
      x: 600,
      y: 710,
      t: 0,
      action: "walk",
      sideView: true,
      strideDist: sd,
      in3D: true,
    });
    return cv;
  });
  const sideShoeXs = sideSamples.flatMap((cv) =>
    cv.ops.filter((op) => op[0] === "ellipse" && op[2] >= 660).map((op) => op[1])
  );
  const sideSwingX = Math.max(...sideShoeXs) - Math.min(...sideShoeXs);
  assert.ok(sideSwingX >= 40, `side-view walk should swing feet horizontally across stride (dx=${sideSwingX.toFixed(1)}px)`);
});
