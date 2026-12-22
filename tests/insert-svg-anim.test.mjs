import test from "node:test";
import assert from "node:assert/strict";
import {
  VALID_SVG_ANIM_PROPS,
  VALID_SVG_ANIM_EASINGS,
  evaluateSvgAnim,
} from "../core/render/insert-svg.mjs";

test("VALID_SVG_ANIM_PROPS and VALID_SVG_ANIM_EASINGS are frozen and complete", () => {
  assert.equal(Object.isFrozen(VALID_SVG_ANIM_PROPS), true);
  assert.deepEqual(VALID_SVG_ANIM_PROPS, [
    "opacity",
    "x",
    "y",
    "scale",
    "rotate",
    "fill",
  ]);
  assert.equal(Object.isFrozen(VALID_SVG_ANIM_EASINGS), true);
  assert.deepEqual(VALID_SVG_ANIM_EASINGS, ["linear", "smooth", "step"]);
});

test("evaluateSvgAnim returns empty array for missing, empty, or invalid inputs", () => {
  assert.deepEqual(evaluateSvgAnim(undefined, 0.5), []);
  assert.deepEqual(evaluateSvgAnim(null, 0.5), []);
  assert.deepEqual(evaluateSvgAnim([], 0.5), []);
  assert.deepEqual(
    evaluateSvgAnim(
      [
        null,
        { target: "no-hash", prop: "opacity", keyframes: [{ at: 0, value: 1 }] },
        { target: "#", prop: "opacity", keyframes: [{ at: 0, value: 1 }] },
        { target: "#lamp", prop: "skew", keyframes: [{ at: 0, value: 10 }] },
        { target: "#lamp", prop: "opacity", keyframes: [] },
        { target: "#lamp", prop: "opacity", keyframes: [{ at: "bad", value: 1 }] },
      ],
      0.5,
    ),
    [],
  );
});

test("evaluateSvgAnim handles 3x opacity blink with step easing", () => {
  const anim = [
    {
      target: "#bulb",
      prop: "opacity",
      easing: "step",
      keyframes: [
        { at: 0.0, value: 1 },
        { at: 0.15, value: 0 },
        { at: 0.3, value: 1 },
        { at: 0.45, value: 0 },
        { at: 0.6, value: 1 },
        { at: 0.75, value: 0 },
        { at: 0.9, value: 1 },
      ],
    },
  ];

  const samples = [0, 0.1, 0.15, 0.25, 0.3, 0.45, 0.6, 0.75, 0.9, 1.0].map(
    (p) => evaluateSvgAnim(anim, p)[0].value,
  );
  assert.deepEqual(samples, [1, 1, 0, 0, 1, 0, 1, 0, 1, 1]);
});

test("evaluateSvgAnim distinguishes linear, smooth, and step easings", () => {
  const makeTrack = (easing) => [
    {
      target: "#door",
      prop: "x",
      easing,
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
    },
  ];

  // At 0.25: linear = 25, smoothstep = 0.25^2 * (3 - 0.5) * 100 = 15.625, step = 0
  assert.equal(evaluateSvgAnim(makeTrack("linear"), 0.25)[0].value, 25);
  assert.equal(evaluateSvgAnim(makeTrack("smooth"), 0.25)[0].value, 15.625);
  assert.equal(evaluateSvgAnim(makeTrack("step"), 0.25)[0].value, 0);

  // Midpoint 0.5: linear = 50, smooth = 50, step = 0
  assert.equal(evaluateSvgAnim(makeTrack("linear"), 0.5)[0].value, 50);
  assert.equal(evaluateSvgAnim(makeTrack("smooth"), 0.5)[0].value, 50);
  assert.equal(evaluateSvgAnim(makeTrack("step"), 0.5)[0].value, 0);

  // Endpoints
  assert.equal(evaluateSvgAnim(makeTrack("smooth"), 0)[0].value, 0);
  assert.equal(evaluateSvgAnim(makeTrack("smooth"), 1)[0].value, 100);
  assert.equal(evaluateSvgAnim(makeTrack("step"), 1)[0].value, 100);

  // Unknown easing falls back to linear
  assert.equal(evaluateSvgAnim(makeTrack("bounce"), 0.25)[0].value, 25);
});

test("evaluateSvgAnim evaluates transform props (x, y, scale, rotate) and clamps opacity", () => {
  const anim = [
    {
      target: "#hand",
      prop: "x",
      keyframes: [
        { at: 0, value: -10 },
        { at: 1, value: 30 },
      ],
    },
    {
      target: "#hand",
      prop: "y",
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 20 },
      ],
    },
    {
      target: "#hand",
      prop: "scale",
      keyframes: [
        { at: 0, value: 1 },
        { at: 1, value: 1.5 },
      ],
    },
    {
      target: "#hand",
      prop: "rotate",
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 90 },
      ],
    },
    {
      target: "#hand",
      prop: "opacity",
      keyframes: [
        { at: 0, value: -0.5 },
        { at: 1, value: 2.0 },
      ],
    },
  ];

  const mid = evaluateSvgAnim(anim, 0.5);
  assert.deepEqual(mid, [
    { target: "#hand", prop: "x", value: 10 },
    { target: "#hand", prop: "y", value: 10 },
    { target: "#hand", prop: "scale", value: 1.25 },
    { target: "#hand", prop: "rotate", value: 45 },
    { target: "#hand", prop: "opacity", value: 0.75 },
  ]);

  assert.equal(evaluateSvgAnim(anim, 0)[4].value, 0);
  assert.equal(evaluateSvgAnim(anim, 1)[4].value, 1);
});

test("evaluateSvgAnim handles fill color switch with step transition", () => {
  const anim = [
    {
      target: "#indicator",
      prop: "fill",
      easing: "linear", // fill always uses step transition
      keyframes: [
        { at: 0.5, value: "#ff2a2a" },
        { at: 0.1, value: "#22cc66" },
        { at: 0.8, value: "#ffd23f" },
      ],
    },
  ];

  assert.equal(evaluateSvgAnim(anim, 0)[0].value, "#22cc66");
  assert.equal(evaluateSvgAnim(anim, 0.49)[0].value, "#22cc66");
  assert.equal(evaluateSvgAnim(anim, 0.5)[0].value, "#ff2a2a");
  assert.equal(evaluateSvgAnim(anim, 0.79)[0].value, "#ff2a2a");
  assert.equal(evaluateSvgAnim(anim, 0.8)[0].value, "#ffd23f");
  assert.equal(evaluateSvgAnim(anim, 1.0)[0].value, "#ffd23f");
});

test("evaluateSvgAnim is pure, sorts unsorted keyframes, and clamps progress", () => {
  const anim = [
    {
      target: "#eye",
      prop: "scale",
      keyframes: [
        { at: 1, value: 2 },
        { at: 0, value: 1 },
      ],
    },
  ];

  assert.equal(evaluateSvgAnim(anim, -5)[0].value, 1);
  assert.equal(evaluateSvgAnim(anim, 5)[0].value, 2);
  assert.deepEqual(evaluateSvgAnim(anim, 0.4), evaluateSvgAnim(anim, 0.4));
});
