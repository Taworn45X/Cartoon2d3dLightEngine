import test from "node:test";
import assert from "node:assert/strict";
import {
  ANIMATION_PRIORITIES,
  evaluateTrackBlend,
  collectAnimationMarkers,
  getTrackByAnimationId,
} from "../styles/shared-animation/animator.js";

test("ANIMATION_PRIORITIES exposes frozen Roblox priority ranks", () => {
  assert.deepEqual(ANIMATION_PRIORITIES, {
    Core: 0,
    Idle: 1,
    Movement: 2,
    Action: 3,
    Action2: 4,
    Action3: 5,
    Action4: 6,
  });
  assert.equal(Object.isFrozen(ANIMATION_PRIORITIES), true);
});

test("priority override: Action2 beats Movement beats Idle", () => {
  const tracks = [
    { id: "t-idle", anim: "idle", priority: "Idle", start: 0, end: 10 },
    { id: "t-move", anim: "walk", priority: "Movement", start: 1, end: 8 },
    { id: "t-act2", anim: "slash", priority: "Action2", start: 3, end: 5 },
  ];

  const at0 = evaluateTrackBlend(tracks, 0.5);
  assert.equal(at0.dominant?.id, "t-idle");
  assert.equal(at0.byMask.full.length, 1);
  assert.equal(at0.byMask.full[0].id, "t-idle");
  assert.equal(at0.byMask.full[0].blendWeight, 1);

  const at2 = evaluateTrackBlend(tracks, 2);
  assert.equal(at2.dominant?.id, "t-move");
  assert.equal(at2.byMask.full.length, 1);
  assert.equal(at2.byMask.full[0].id, "t-move");
  assert.equal(at2.byMask.full[0].blendWeight, 1);

  const at4 = evaluateTrackBlend(tracks, 4);
  assert.equal(at4.dominant?.id, "t-act2");
  assert.equal(at4.byMask.full.length, 1);
  assert.equal(at4.byMask.full[0].id, "t-act2");
  assert.equal(at4.byMask.full[0].blendWeight, 1);
  assert.equal(at4.activeTracks.length, 3);
});

test("smoothstep fadeIn and fadeOut blend smoothly across priority transitions", () => {
  const tracks = [
    { id: "t-move", anim: "walk", priority: "Movement", start: 0, end: 10, weight: 1 },
    {
      id: "t-act",
      anim: "wave",
      priority: "Action",
      start: 2,
      end: 6,
      fadeIn: 1,
      fadeOut: 1,
      weight: 0.8,
    },
  ];

  // Halfway through fadeIn (u = 0.5 -> smoothstep(0.5) = 0.5, * 0.8 = 0.4)
  const midIn = evaluateTrackBlend(tracks, 2.5);
  const actIn = midIn.byMask.full.find((t) => t.id === "t-act");
  const moveIn = midIn.byMask.full.find((t) => t.id === "t-move");
  assert.ok(Math.abs(actIn.blendWeight - 0.4) < 1e-9);
  assert.ok(Math.abs(moveIn.blendWeight - 0.6) < 1e-9);

  // Midpoint plateau -> full base weight 0.8, Movement fills remaining 0.2
  const plateau = evaluateTrackBlend(tracks, 4);
  const actPlat = plateau.byMask.full.find((t) => t.id === "t-act");
  const movePlat = plateau.byMask.full.find((t) => t.id === "t-move");
  assert.ok(Math.abs(actPlat.blendWeight - 0.8) < 1e-9);
  assert.ok(Math.abs(movePlat.blendWeight - 0.2) < 1e-9);

  // Quarter way into fadeOut (remaining = 0.25 -> smoothstep(0.25) = 0.15625, * 0.8 = 0.125)
  const lateOut = evaluateTrackBlend(tracks, 5.75);
  const actOut = lateOut.byMask.full.find((t) => t.id === "t-act");
  const moveOut = lateOut.byMask.full.find((t) => t.id === "t-move");
  const expectedOut = (0.25 * 0.25 * (3 - 2 * 0.25)) * 0.8;
  assert.ok(Math.abs(actOut.blendWeight - expectedOut) < 1e-9);
  assert.ok(Math.abs(moveOut.blendWeight - (1 - expectedOut)) < 1e-9);

  // Outside fadeIn/fadeOut window
  assert.equal(evaluateTrackBlend(tracks, 2).activeTracks.length, 1);
  assert.equal(evaluateTrackBlend(tracks, 6).activeTracks.length, 1);
});

test("mask isolation separates upper, lower, and head while full acts as base layer", () => {
  const tracks = [
    { id: "t-idle", anim: "idle", priority: "Idle", mask: "full", start: 0, end: 10 },
    { id: "t-walk", anim: "walk", priority: "Movement", mask: "lower", start: 0, end: 10 },
    { id: "t-wave", anim: "wave", priority: "Action", mask: "upper", start: 0, end: 10 },
    { id: "t-nod", anim: "nod", priority: "Action2", mask: "head", start: 2, end: 4 },
  ];

  const blend = evaluateTrackBlend(tracks, 3);
  assert.equal(blend.byMask.upper[0].id, "t-wave");
  assert.equal(blend.byMask.upper.length, 1);
  assert.equal(blend.byMask.lower[0].id, "t-walk");
  assert.equal(blend.byMask.lower.length, 1);
  assert.equal(blend.byMask.head[0].id, "t-nod");
  assert.equal(blend.byMask.head.length, 1);
  assert.equal(blend.byMask.full[0].id, "t-idle");

  // Once head Action2 ends, head falls back to full Idle
  const afterNod = evaluateTrackBlend(tracks, 5);
  assert.equal(afterNod.byMask.head[0].id, "t-idle");
  assert.equal(afterNod.byMask.upper[0].id, "t-wave");
  assert.equal(afterNod.byMask.lower[0].id, "t-walk");
});

test("evaluateTrackBlend is deterministic, seekable, and handles empty/invalid inputs", () => {
  const tracks = [
    { id: "a", anim: "run", priority: "Movement", start: 1, end: 5, speed: 2, fadeIn: 0.5 },
  ];
  const first = evaluateTrackBlend(tracks, 1.25);
  const second = evaluateTrackBlend(tracks, 1.25);
  assert.deepEqual(first, second);
  assert.equal(first.dominant.localTime, 0.5);
  assert.ok(Math.abs(first.dominant.normalizedTime - 0.0625) < 1e-9);

  assert.deepEqual(evaluateTrackBlend([], 1), {
    activeTracks: [],
    byMask: { full: [], upper: [], lower: [], head: [] },
    dominant: null,
  });
  assert.deepEqual(evaluateTrackBlend(tracks, NaN), {
    activeTracks: [],
    byMask: { full: [], upper: [], lower: [], head: [] },
    dominant: null,
  });
});

test("collectAnimationMarkers supports speed scaling, normalized markers, sorting, and windowing", () => {
  const tracks = [
    {
      id: "t-walk",
      anim: "walk",
      start: 2,
      end: 6,
      speed: 2,
      markers: [
        { at: 1, name: "footstep", param: "left" }, // 2 + 1/2 = 2.5
        { at: 3, name: "footstep", param: "right" }, // 2 + 3/2 = 3.5
        { at: 10, name: "out_of_track" }, // 2 + 10/2 = 7 > end(6) -> excluded
      ],
    },
    {
      id: "t-swing",
      anim: "swing",
      start: 1,
      end: 5,
      markers: [
        { at: 0.5, name: "impact", param: 42, normalized: true }, // 1 + 0.5*4 = 3.0
        { at: 0, name: "whoosh", normalized: true }, // 1.0
      ],
    },
  ];

  const all = collectAnimationMarkers(tracks, 0, 10);
  assert.deepEqual(all, [
    { t: 1, trackId: "t-swing", anim: "swing", name: "whoosh", param: undefined },
    { t: 2.5, trackId: "t-walk", anim: "walk", name: "footstep", param: "left" },
    { t: 3, trackId: "t-swing", anim: "swing", name: "impact", param: 42 },
    { t: 3.5, trackId: "t-walk", anim: "walk", name: "footstep", param: "right" },
  ]);

  const windowSlice = collectAnimationMarkers(tracks, 2.5, 3.0);
  assert.deepEqual(
    windowSlice.map((e) => e.name),
    ["footstep", "impact"],
  );

  // Reversed bounds still behave deterministically
  assert.deepEqual(collectAnimationMarkers(tracks, 3.0, 2.5), windowSlice);
});

test("getTrackByAnimationId performs stateless live lookup and prefers highest priority", () => {
  const tracks = [
    { id: "t1", anim: "idle", priority: "Idle", start: 0, end: 10 },
    { id: "t2", anim: "attack", priority: "Action", start: 1, end: 3 },
    { id: "t3", anim: "attack", priority: "Action2", start: 2, end: 4 },
  ];

  assert.equal(getTrackByAnimationId(tracks, "idle")?.id, "t1");
  assert.equal(getTrackByAnimationId(tracks, "attack")?.id, "t3");
  assert.equal(getTrackByAnimationId(tracks, "missing"), null);
  assert.equal(getTrackByAnimationId(null, "idle"), null);
  assert.equal(getTrackByAnimationId(tracks, undefined), null);
});
