import test from "node:test";
import assert from "node:assert/strict";

import {
  computeRegionLumaDelta,
  computeRectOverlapRatio,
  checkSubtitleCollision,
  checkFaceVisibleRatio,
  evaluateEventVisibility,
} from "../core/qa/v2-visual-qa.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

function makeV2Storyboard(shotOverrides = {}, rootOverrides = {}) {
  return {
    version: 2,
    meta: { title: "V2 QA Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "tense",
    voice: { provider: "omnivoice", id: "narrator_male" },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบช็อต v2",
        scene: "corridor",
        ...shotOverrides,
      },
    ],
    ...rootOverrides,
  };
}

function makeGrid(width, height, fill = 0.2) {
  return new Float32Array(width * height).fill(fill);
}

function fillRect(grid, width, height, rect, value) {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(height, Math.ceil(rect.y + rect.h));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      grid[y * width + x] = value;
    }
  }
}

test("computeRegionLumaDelta catches subtitles changing while lamp region did not flicker", () => {
  const W = 100;
  const H = 100;
  const lampRegion = { x: 20, y: 10, w: 30, h: 25 };
  const subtitleRegion = { x: 10, y: 75, w: 80, h: 18 };

  const frameA = makeGrid(W, H, 0.25);
  const frameB = makeGrid(W, H, 0.25);
  // Only subtitle pixels changed — the lamp region stayed flat.
  fillRect(frameB, W, H, subtitleRegion, 0.95);

  const lampDelta = computeRegionLumaDelta(frameA, frameB, W, H, lampRegion);
  const subDelta = computeRegionLumaDelta(frameA, frameB, W, H, subtitleRegion);

  assert.equal(lampDelta.meanDelta, 0);
  assert.equal(lampDelta.maxDelta, 0);
  assert.equal(lampDelta.changedRatio, 0);
  assert.ok(subDelta.meanDelta > 0.6);
  assert.equal(subDelta.changedRatio, 1);

  const vis = evaluateEventVisibility({
    beforeDelta: 0.01,
    duringDelta: lampDelta.meanDelta,
    afterDelta: 0.01,
    minPeakDelta: 0.04,
  });
  assert.equal(vis.ok, false);
  assert.match(vis.reason, /minPeakDelta/i);
});

test("computeRegionLumaDelta and evaluateEventVisibility pass when target region actually flickers", () => {
  const W = 64;
  const H = 64;
  const lampRegion = { x: 16, y: 8, w: 32, h: 20 };

  const frameBefore = makeGrid(W, H, 0.2);
  const frameDuring = makeGrid(W, H, 0.2);
  fillRect(frameDuring, W, H, lampRegion, 0.85);

  const delta = computeRegionLumaDelta(frameBefore, frameDuring, W, H, lampRegion);
  assert.ok(Math.abs(delta.meanDelta - 0.65) < 1e-5);
  assert.ok(Math.abs(delta.maxDelta - 0.65) < 1e-5);
  assert.equal(delta.changedRatio, 1);

  const okVis = evaluateEventVisibility({
    beforeDelta: 0.005,
    duringDelta: delta.meanDelta,
    afterDelta: 0.01,
    minPeakDelta: 0.04,
  });
  assert.equal(okVis.ok, true);

  const flatVis = evaluateEventVisibility({
    beforeDelta: 0.2,
    duringDelta: 0.15,
    afterDelta: 0.1,
    minPeakDelta: 0.04,
  });
  assert.equal(flatVis.ok, false);
  assert.match(flatVis.reason, /baseline/i);
});

test("checkSubtitleCollision catches subtitle covering stamp or amount rect >5%", () => {
  const subRect = { x: 100, y: 1400, w: 880, h: 180 };
  const stampRect = { id: "stamp", label: "ตราประทับ", x: 150, y: 1350, w: 200, h: 100 };
  const amountRect = { id: "amount", label: "ยอดเงิน", x: 600, y: 1420, w: 200, h: 60 };
  const safeBadge = { id: "badge", label: "มุมบน", x: 60, y: 80, w: 240, h: 70 };

  // stamp overlap: 200x50 / (200*100) = 0.50 (>0.05)
  assert.ok(Math.abs(computeRectOverlapRatio(subRect, stampRect) - 0.5) < 1e-6);
  // amount fully covered: 1.0
  assert.equal(computeRectOverlapRatio(subRect, amountRect), 1);
  // safeBadge not covered: 0
  assert.equal(computeRectOverlapRatio(subRect, safeBadge), 0);

  const res = checkSubtitleCollision(subRect, [stampRect, amountRect, safeBadge], 0.05);
  assert.equal(res.ok, false);
  assert.equal(res.violations.length, 2);
  assert.equal(res.violations[0].id, "stamp");
  assert.equal(res.violations[1].id, "amount");

  const okRes = checkSubtitleCollision(subRect, [safeBadge], 0.05);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.violations.length, 0);
});

test("checkFaceVisibleRatio catches cropped face (<90% visible)", () => {
  const frame = { x: 0, y: 0, w: 1080, h: 1920 };
  const fullFace = { x: 400, y: 300, w: 280, h: 320 };
  const slightlyCropped = { x: -20, y: 300, w: 280, h: 320 }; // 260/280 = 0.9286 >= 0.90
  const badlyCropped = { x: -60, y: 300, w: 280, h: 320 }; // 220/280 = 0.7857 < 0.90

  const fullRes = checkFaceVisibleRatio(fullFace, frame, 0.90);
  assert.equal(fullRes.ok, true);
  assert.equal(fullRes.visibleRatio, 1);

  const slightRes = checkFaceVisibleRatio(slightlyCropped, frame, 0.90);
  assert.equal(slightRes.ok, true);
  assert.ok(slightRes.visibleRatio > 0.90);

  const badRes = checkFaceVisibleRatio(badlyCropped, frame, 0.90);
  assert.equal(badRes.ok, false);
  assert.ok(badRes.visibleRatio < 0.90);
});

test("validateStoryboard enforces v2 base mode mutual exclusivity", () => {
  const bothSceneAndMontage = validateStoryboard(
    makeV2Storyboard({
      scene: "corridor",
      montage: { behind: "ZERO", grade: "bw" },
    }),
  );
  assert.equal(bothSceneAndMontage.ok, false);
  assert.ok(bothSceneAndMontage.errors.some((e) => e.includes("mutually exclusive")));

  const missingBase = validateStoryboard(
    makeV2Storyboard({
      scene: undefined,
    }),
  );
  assert.equal(missingBase.ok, false);
  assert.ok(missingBase.errors.some((e) => e.includes("base mode")));

  const validMontage = validateStoryboard(
    makeV2Storyboard({
      scene: undefined,
      montage: { behind: "03:17", grade: "bw" },
      crowd: { n: 80, act: "stare" },
    }),
  );
  assert.equal(validMontage.ok, true, validMontage.errors.join("; "));
});

test("validateStoryboard v2 validates event at+dur, svgAnim requires insertSvg, speaker text, crowd.n, and silent shots", () => {
  const badEventDur = validateStoryboard(
    makeV2Storyboard({
      events: [{ type: "blackout", at: 0.9, dur: 0.25 }],
    }),
  );
  assert.ok(badEventDur.errors.some((e) => e.includes("at + dur")));

  const svgAnimWithoutInsert = validateStoryboard(
    makeV2Storyboard({
      svgAnim: [{ target: "#hand", prop: "opacity", keyframes: [{ at: 0, value: 0 }, { at: 0.5, value: 1 }] }],
    }),
  );
  assert.ok(svgAnimWithoutInsert.errors.some((e) => e.includes('requires "insertSvg"')));

  const validInlineInsert = validateStoryboard(
    makeV2Storyboard({
      scene: undefined,
      insertSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g id="hand"/></svg>`,
      svgAnim: [{ target: "#hand", prop: "opacity", keyframes: [{ at: 0, value: 0 }, { at: 0.5, value: 1 }] }],
    }),
  );
  assert.equal(validInlineInsert.ok, true, validInlineInsert.errors.join("; "));

  const silentAllowed = validateStoryboard(
    makeV2Storyboard({
      t: "",
      silent: true,
      sec: 1.5,
    }),
  );
  assert.equal(silentAllowed.ok, true, silentAllowed.errors.join("; "));

  const speakerWithoutText = validateStoryboard(
    makeV2Storyboard({
      t: "",
      silent: true,
      speaker: "narrator",
    }),
  );
  assert.ok(speakerWithoutText.errors.some((e) => e.includes("speaker") && e.includes("non-empty text")));

  const badCrowdLow = validateStoryboard(makeV2Storyboard({ crowd: { n: 5 } }));
  assert.ok(badCrowdLow.errors.some((e) => e.includes("crowd.n")));

  const badCrowdHigh = validateStoryboard(makeV2Storyboard({ crowd: { n: 500 } }));
  assert.ok(badCrowdHigh.errors.some((e) => e.includes("crowd.n")));

  const tellDontShowWarn = validateStoryboard(
    makeV2Storyboard({
      t: "ไฟกะพริบสามครั้งก่อนดับ",
    }),
  );
  assert.equal(tellDontShowWarn.ok, true);
  assert.ok(tellDontShowWarn.warnings.some((w) => w.includes("[tell-dont-show]")));
});
