import test from "node:test";
import assert from "node:assert/strict";
import { collectAnimationMarkers } from "../styles/shared-animation/animator.js";
import { DEFAULT_MARKER_SFX_MAP, markersToSfxCues } from "../core/audio/animation-markers.mjs";
import { SOUNDS } from "../core/audio/sfx.mjs";

test("DEFAULT_MARKER_SFX_MAP covers required markers with valid SOUNDS keys", () => {
  const expected = {
    footstep: "footstep",
    impact: "thud",
    hit: "thud",
    grab: "pop",
    release: "whoosh",
    whoosh: "whoosh",
    spark: "sparkle",
    door: "knock",
  };
  assert.deepEqual(DEFAULT_MARKER_SFX_MAP, expected);
  for (const sfx of Object.values(DEFAULT_MARKER_SFX_MAP)) {
    assert.ok(Object.hasOwn(SOUNDS, sfx), `Expected "${sfx}" in SOUNDS`);
  }
});

test("end-to-end collectAnimationMarkers -> markersToSfxCues maps sorted deterministic cues", () => {
  const tracks = [
    {
      id: "walk-1",
      anim: "walk",
      priority: "Movement",
      start: 1.0,
      end: 3.0,
      speed: 2,
      markers: [
        { at: 0.4, name: "footstep" }, // fires at 1.2
        { at: 1.2, name: "door", param: { pan: -0.4, gainMul: 0.5 } }, // fires at 1.6
      ],
    },
    {
      id: "punch-1",
      anim: "punch",
      priority: "Action2",
      start: 1.0,
      end: 2.0,
      markers: [
        { at: 0.5, normalized: true, name: "impact" }, // fires at 1.5
        { at: 0.8, normalized: true, name: "spark" }, // fires at 1.8
      ],
    },
  ];

  const markers = collectAnimationMarkers(tracks, 0, 5);
  const cues = markersToSfxCues(markers);

  assert.deepEqual(cues, [
    { sfx: "footstep", at: 1.2, gain: SOUNDS.footstep.gain, pan: 0 },
    { sfx: "thud", at: 1.5, gain: SOUNDS.thud.gain, pan: 0 },
    { sfx: "knock", at: 1.6, gain: Number((SOUNDS.knock.gain * 0.5).toFixed(3)), pan: -0.4 },
    { sfx: "sparkle", at: 1.8, gain: SOUNDS.sparkle.gain, pan: 0 },
  ]);
});

test("markersToSfxCues deduplicates identical sfx within minGapSec (0.06s)", () => {
  const markers = [
    { t: 1.0, name: "impact" },
    { t: 1.04, name: "hit" }, // also maps to "thud", within 0.06s -> dropped
    { t: 1.059, name: "impact" }, // still within 0.06s of 1.0 -> dropped
    { t: 1.06, name: "hit" }, // exactly 0.06s later -> kept
    { t: 1.02, name: "grab" }, // different sfx ("pop") -> kept
  ];

  const cues = markersToSfxCues(markers);
  assert.deepEqual(cues.map((c) => [c.sfx, c.at]), [
    ["thud", 1],
    ["pop", 1.02],
    ["thud", 1.06],
  ]);

  const tighter = markersToSfxCues(markers, { minGapSec: 0.02 });
  assert.equal(tighter.filter((c) => c.sfx === "thud").length, 3);
});

test("markersToSfxCues ignores unknown markers and supports custom map overrides", () => {
  const markers = [
    { t: 0.5, name: "unknown_event" },
    { t: 0.6, name: "custom_bell" },
    { t: 0.7, name: "release" },
    { t: -0.1, name: "grab" }, // negative time ignored
  ];

  assert.deepEqual(markersToSfxCues(markers), [
    { sfx: "whoosh", at: 0.7, gain: SOUNDS.whoosh.gain, pan: 0 },
  ]);

  const custom = markersToSfxCues(markers, {
    map: { custom_bell: "ding", release: null },
  });
  assert.deepEqual(custom, [
    { sfx: "ding", at: 0.6, gain: SOUNDS.ding.gain, pan: 0 },
  ]);
});
