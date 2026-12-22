import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  FACE_FRAMING_RANGES,
  checkFaceVisibleRatio,
  checkFaceFramingSize,
  checkPointingRay2D,
} from "../core/qa/v2-visual-qa.mjs";

const PLAYER_HTML_PATH = path.resolve(process.cwd(), "core/render/player.html");

test("checkFaceFramingSize catches fully visible face that is too small for extreme-close-up", () => {
  const frame = { x: 0, y: 0, w: 1080, h: 1920 };
  // Face fully inside frame (visible ratio = 1.0) yet only ~20% tall — like a wide/full shot.
  const undersizedFace = { x: 420, y: 400, w: 240, h: 380 };

  const visibility = checkFaceVisibleRatio(undersizedFace, frame, 0.90);
  assert.equal(visibility.ok, true);
  assert.equal(visibility.visibleRatio, 1);

  const framing = checkFaceFramingSize(undersizedFace, frame, "extreme-close-up");
  assert.equal(framing.ok, false);
  assert.deepEqual(framing.expectedRange, [0.70, 1.10]);
  assert.ok(framing.heightRatio > 0.19 && framing.heightRatio < 0.21);
  assert.match(framing.reason, /too small/i);
});

test("checkFaceFramingSize validates all shotType framing ranges accurately", () => {
  const frame = { x: 0, y: 0, w: 1, h: 1 };

  const validSamples = [
    ["wide", 0.25],
    ["full", 0.78],
    ["medium", 0.42],
    ["close-up", 0.52],
    ["extreme-close-up", 0.85],
  ];

  for (const [shotType, h] of validSamples) {
    const res = checkFaceFramingSize({ x: 0.2, y: 0.05, w: 0.4, h }, frame, shotType);
    assert.equal(res.ok, true, `${shotType} at h=${h} should pass: ${res.reason}`);
    assert.deepEqual(res.expectedRange, [...FACE_FRAMING_RANGES[shotType]]);
  }

  const tooLargeWide = checkFaceFramingSize({ x: 0.2, y: 0.1, w: 0.4, h: 0.60 }, frame, "wide");
  assert.equal(tooLargeWide.ok, false);
  assert.match(tooLargeWide.reason, /too large/i);

  const unknownType = checkFaceFramingSize({ x: 0.2, y: 0.1, w: 0.4, h: 0.5 }, frame, "bird-eye");
  assert.equal(unknownType.ok, false);
  assert.match(unknownType.reason, /unknown/i);
});

test("checkPointingRay2D passes on left-high and right-high target hits", () => {
  const leftHighTarget = { x: 0.03, y: 0.18, w: 0.28, h: 0.22 };
  const leftHit = checkPointingRay2D({
    shoulder: { x: 0.56, y: 0.52 },
    hand: { x: 0.36, y: 0.40 },
    targetRect: leftHighTarget,
  });
  assert.equal(leftHit.ok, true);
  assert.equal(leftHit.intersected, true);
  assert.equal(leftHit.missDist, 0);

  const rightHighTarget = { x: 0.69, y: 0.18, w: 0.28, h: 0.22 };
  const rightHit = checkPointingRay2D({
    shoulder: { x: 0.44, y: 0.52 },
    hand: { x: 0.64, y: 0.40 },
    targetRect: rightHighTarget,
  });
  assert.equal(rightHit.ok, true);
  assert.equal(rightHit.intersected, true);
  assert.equal(rightHit.missDist, 0);
});

test("checkPointingRay2D fails when pointing horizontally below upper-left target or away", () => {
  const upperLeftTarget = { x: 0.03, y: 0.18, w: 0.26, h: 0.20 };

  // Arm points horizontally left at y=0.55, passing well below target bottom (y=0.38).
  const horizMiss = checkPointingRay2D({
    shoulder: { x: 0.58, y: 0.55 },
    hand: { x: 0.34, y: 0.55 },
    targetRect: upperLeftTarget,
    tolerancePct: 0.06,
  });
  assert.equal(horizMiss.ok, false);
  assert.equal(horizMiss.intersected, false);
  assert.ok(horizMiss.missDist > 0.15, `expected missDist > 0.15, got ${horizMiss.missDist}`);

  // Arm points right, away from upper-left target.
  const awayMiss = checkPointingRay2D({
    shoulder: { x: 0.50, y: 0.50 },
    hand: { x: 0.72, y: 0.48 },
    targetRect: upperLeftTarget,
    tolerancePct: 0.06,
  });
  assert.equal(awayMiss.ok, false);
  assert.equal(awayMiss.intersected, false);
  assert.ok(awayMiss.missDist > 0.20);
});

test("checkPointingRay2D honors tolerancePct for near misses and handles degenerate inputs", () => {
  const target = { x: 0.10, y: 0.20, w: 0.20, h: 0.15 }; // bottom at y=0.35
  // Horizontal ray at y=0.39 passes 0.04 below the target bottom.
  const withinTol = checkPointingRay2D({
    shoulder: { x: 0.60, y: 0.39 },
    hand: { x: 0.40, y: 0.39 },
    targetRect: target,
    tolerancePct: 0.06,
  });
  assert.equal(withinTol.intersected, false);
  assert.equal(withinTol.ok, true);
  assert.ok(Math.abs(withinTol.missDist - 0.04) < 1e-6);

  const strictTol = checkPointingRay2D({
    shoulder: { x: 0.60, y: 0.39 },
    hand: { x: 0.40, y: 0.39 },
    targetRect: target,
    tolerancePct: 0.02,
  });
  assert.equal(strictTol.ok, false);

  const degenerate = checkPointingRay2D({
    shoulder: { x: 0.5, y: 0.5 },
    hand: { x: 0.5, y: 0.5 },
    targetRect: target,
  });
  assert.equal(degenerate.ok, false);
  assert.equal(degenerate.intersected, false);
});

test("player.html grounds foreground SVG overlay, supports foregroundSide, and exposes getDebugAnchors", () => {
  const html = fs.readFileSync(PLAYER_HTML_PATH, "utf8");
  assert.match(html, /bottom:\s*8%/);
  assert.match(html, /object-position:\s*left bottom/);
  assert.match(html, /data-side="right"/);
  assert.match(html, /object-position:\s*right bottom/);
  assert.match(html, /foregroundSide/);
  assert.match(html, /getDebugAnchors:\s*\(\)\s*=>/);
  assert.match(html, /foregroundOverlay:\s*getForegroundOverlayRect\(\)/);
});

test("player.html honors draft/rasterWidth/rasterHeight from query params and renderProfile", () => {
  const html = fs.readFileSync(PLAYER_HTML_PATH, "utf8");
  assert.match(html, /params\.get\("draft"\)/);
  assert.match(html, /params\.get\("rasterWidth"\)/);
  assert.match(html, /params\.get\("rasterHeight"\)/);
  assert.match(html, /injected\.renderProfile/);
  assert.match(html, /draft:\s*isDraft/);
});
