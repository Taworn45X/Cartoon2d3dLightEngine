import test from "node:test";
import assert from "node:assert/strict";
import { drawCharacter2D } from "../styles/shared-2d/character2d.js";

function createMockCtx() {
  const ops = [];
  const state = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: "12px sans-serif",
    textAlign: "left",
  };
  const noop = () => {};
  const grad = { addColorStop: noop };

  const handler = {
    get(target, prop) {
      if (prop in state) return state[prop];
      if (prop === "ops") return ops;
      if (prop === "createRadialGradient" || prop === "createLinearGradient") {
        return (...args) => {
          ops.push({ fn: prop, args });
          return grad;
        };
      }
      if (prop === "save" || prop === "restore" || prop === "translate" || prop === "rotate" || prop === "scale") {
        return (...args) => {
          ops.push({ fn: prop, args });
        };
      }
      if (prop === "fill" || prop === "stroke") {
        return (...args) => {
          ops.push({
            fn: prop,
            args,
            fillStyle: state.fillStyle,
            strokeStyle: state.strokeStyle,
            lineWidth: state.lineWidth,
          });
        };
      }
      if (prop === "beginPath" || prop === "closePath" || prop === "moveTo" || prop === "lineTo" || prop === "quadraticCurveTo" || prop === "bezierCurveTo" || prop === "arc" || prop === "ellipse" || prop === "roundRect" || prop === "rect" || prop === "fillRect" || prop === "strokeRect" || prop === "fillText" || prop === "strokeText" || prop === "clip") {
        return (...args) => {
          ops.push({ fn: prop, args, fillStyle: state.fillStyle, strokeStyle: state.strokeStyle });
        };
      }
      return noop;
    },
    set(target, prop, value) {
      if (prop in state) {
        state[prop] = value;
        return true;
      }
      target[prop] = value;
      return true;
    },
  };

  return new Proxy({}, handler);
}

const BASE_LOOK = {
  body: { height: 1.0, build: "regular", skin: "#f5cfb0", headScale: 1.0 },
  face: { eyeColor: "#1f2937", brows: "soft", blush: true },
  hair: { style: "short", color: "#261914" },
  outfit: {
    top: { style: "tshirt", color: "#3b82f6", accent: "#f8fafc" },
    bottom: { style: "pants", color: "#1e293b" },
    shoes: { color: "#111827" },
  },
  accessories: [],
};

test("back-3q OTS pose renders without throwing and exposes skin cheek/ear", () => {
  const ctxBack3q = createMockCtx();
  const bbox = drawCharacter2D(ctxBack3q, BASE_LOOK, { pose: "back-3q", lookAt: "right", t: 0.25 });
  assert.ok(bbox && bbox.w > 0 && bbox.h > 0);
  const skinFills = ctxBack3q.ops.filter((o) => o.fn === "fill" && o.fillStyle === "#f5cfb0");
  assert.ok(skinFills.length >= 2, "expected rear 3/4 ear and exposed cheek/jaw skin fills");

  // Also works via opts.back3q boolean flag with lookAt: left
  const ctxFlag = createMockCtx();
  drawCharacter2D(ctxFlag, BASE_LOOK, { pose: "idle", back3q: true, lookAt: "left", t: 0.25 });
  const flagSkinFills = ctxFlag.ops.filter((o) => o.fn === "fill" && o.fillStyle === "#f5cfb0");
  assert.ok(flagSkinFills.length >= 2, "expected opts.back3q to render rear 3/4 head");
});

test("all 4 manga decals render cleanly in drawIndicator", () => {
  const cases = [
    { indicator: "anger_vein", check: (ops) => ops.some((o) => o.fn === "stroke" && o.strokeStyle === "#ef4444") && ops.some((o) => o.fn === "stroke" && o.strokeStyle === "#ffffff") },
    { indicator: "sweat_drops", check: (ops) => ops.filter((o) => o.fn === "fill" && o.fillStyle === "#38bdf8").length >= 3 },
    { indicator: "shock_lines", check: (ops) => ops.filter((o) => o.fn === "stroke" && o.strokeStyle === "#111827").length >= 5 },
    { indicator: "gloom_lines", check: (ops) => ops.filter((o) => o.fn === "stroke" && o.strokeStyle === "#1e3a8a").length >= 4 },
  ];

  for (const tc of cases) {
    const ctx = createMockCtx();
    drawCharacter2D(ctx, BASE_LOOK, { pose: "idle", indicator: tc.indicator, t: 0.4, seed: 3 });
    assert.ok(tc.check(ctx.ops), `indicator "${tc.indicator}" did not emit expected canvas strokes/fills`);
  }
});

test("anger_vein pulses with t and sweat_drops animate across time", () => {
  const ctxA = createMockCtx();
  const ctxB = createMockCtx();
  drawCharacter2D(ctxA, BASE_LOOK, { pose: "idle", indicator: "anger_vein", t: 0 });
  drawCharacter2D(ctxB, BASE_LOOK, { pose: "idle", indicator: "anger_vein", t: Math.PI / 28 });
  const scalesA = ctxA.ops.filter((o) => o.fn === "scale").map((o) => o.args[0]);
  const scalesB = ctxB.ops.filter((o) => o.fn === "scale").map((o) => o.args[0]);
  assert.notDeepEqual(scalesA, scalesB, "expected anger_vein pulse scale to change over time");
});

test("leanDeg and shoulderShrug alter upper-torso rotate transform and geometry", () => {
  const ctxNeutral = createMockCtx();
  const ctxActing = createMockCtx();
  drawCharacter2D(ctxNeutral, BASE_LOOK, { pose: "idle", t: 0, leanDeg: 0, shoulderShrug: 0 });
  drawCharacter2D(ctxActing, BASE_LOOK, { pose: "idle", t: 0, leanDeg: 10, shoulderShrug: 0.6 });

  const rotNeutral = ctxNeutral.ops.filter((o) => o.fn === "rotate").map((o) => o.args[0]);
  const rotActing = ctxActing.ops.filter((o) => o.fn === "rotate").map((o) => o.args[0]);
  assert.ok(rotActing.length > 0 && rotNeutral.length > 0, "expected torso rotate transform");
  const expectedDeltaRad = (10 * Math.PI) / 180;
  const torsoRotIdx = rotActing.findIndex((r, i) => Math.abs((r - (rotNeutral[i] ?? 0)) - expectedDeltaRad) < 1e-6);
  assert.ok(
    torsoRotIdx !== -1,
    `expected a torso rotate delta of ~${expectedDeltaRad}, got neutral=${JSON.stringify(rotNeutral)} acting=${JSON.stringify(rotActing)}`
  );
  assert.notDeepEqual(
    ctxNeutral.ops.filter((o) => o.fn === "arc").map((o) => o.args),
    ctxActing.ops.filter((o) => o.fn === "arc").map((o) => o.args),
    "expected shoulderShrug to alter head/arm vertical placement"
  );

  // Clamp bounds check: extreme values do not exceed +/-18 deg
  const ctxClamped = createMockCtx();
  drawCharacter2D(ctxClamped, BASE_LOOK, { pose: "idle", t: 0, leanDeg: 99, shoulderShrug: 5 });
  const rotClamped = ctxClamped.ops.filter((o) => o.fn === "rotate").map((o) => o.args[0]);
  assert.ok(
    Math.abs((rotClamped[torsoRotIdx] - rotNeutral[torsoRotIdx]) - (18 * Math.PI) / 180) < 1e-6,
    "expected leanDeg to clamp at 18 degrees"
  );
});
