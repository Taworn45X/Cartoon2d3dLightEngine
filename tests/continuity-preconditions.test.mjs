import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateShotInteractions, buildShotEndSnapshot } from "../styles/3d-diorama/interactions.js";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { checkComposition } from "../core/qa/composition.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("P0: smooth sit_talk transition, persistent seated state after action ends, and smooth stand_up", () => {
  const shot = {
    id: "s1",
    actors: [
      {
        id: "ton",
        cast: "ton",
        sequence: [
          { action: "walk", from: [-0.8, 0.2], to: [0.0, -0.15], start: 0.0, end: 0.25 },
          { action: "sit_talk", seatOn: "sofa1", seatSlot: "center", start: 0.25, end: 0.55 },
          // Gap 0.55..0.75: Ton MUST remain seated (no snap back to standing!)
          { action: "stand_up", start: 0.75, end: 0.95 },
        ],
      },
    ],
  };
  const props = new Map([["sofa1", { x: 0, y: 0, z: -0.5, rotationY: 0, scale: 1, rendererType: "sofa" }]]);
  const actors = new Map([["ton", { x: -0.8, y: 0, z: 0.2, rotationY: 0, scale: 1, height: 1.05, actor: shot.actors[0] }]]);

  const startSit = evaluateShotInteractions(shot, props, actors, 0.29).actorStates.get("ton");
  assert.ok(startSit.sitBlend > 0.05 && startSit.sitBlend < 0.95, `Expected smooth sitBlend transition, got ${startSit.sitBlend}`);

  const holdSeated = evaluateShotInteractions(shot, props, actors, 0.65).actorStates.get("ton");
  assert.equal(holdSeated.sitBlend, 1, "Actor must stay seated after sit_talk ends");
  assert.equal(holdSeated.seatedOn, "sofa1");

  const midStand = evaluateShotInteractions(shot, props, actors, 0.85).actorStates.get("ton");
  assert.ok(midStand.sitBlend > 0.1 && midStand.sitBlend < 0.9, `Expected smooth stand_up blend, got ${midStand.sitBlend}`);

  const stood = evaluateShotInteractions(shot, props, actors, 0.98).actorStates.get("ton");
  assert.equal(stood.sitBlend, 0);
  assert.equal(stood.seatedOn, null);
});

test("P1: cross-shot continuity preserves item ownership, open door angle, and actor positions", () => {
  const s1 = {
    id: "s1",
    scene: "living_room",
    items: [{ id: "gift1", type: "gift_box", onProp: "table1" }],
    actors: [
      {
        id: "mint",
        cast: "mint",
        sequence: [
          { action: "pick_up", object: "gift1", start: 0.05, end: 0.35, transferAt: 0.2 },
          { action: "hand_over", object: "gift1", target: "ton", start: 0.4, end: 0.75, transferAt: 0.6 },
        ],
      },
      {
        id: "ton",
        cast: "ton",
        sequence: [{ action: "open_door", target: "door1", start: 0.05, end: 0.35 }],
      },
    ],
  };
  const props = new Map([
    ["table1", { x: -0.2, y: 0, z: 0.2, rotationY: 0, scale: 1, rendererType: "table" }],
    ["door1", { x: 0.7, y: 0, z: -0.3, rotationY: 0, scale: 1, rendererType: "interactive_door" }],
  ]);
  const actors1 = new Map([
    ["mint", { x: -0.2, y: 0, z: 0.5, rotationY: 0, scale: 1, height: 0.98, actor: s1.actors[0] }],
    ["ton", { x: 0.5, y: 0, z: 0.4, rotationY: 0, scale: 1, height: 1.05, actor: s1.actors[1] }],
  ]);

  const end1 = evaluateShotInteractions(s1, props, actors1, 1.0);
  assert.equal(end1.preconditionErrors.length, 0, JSON.stringify(end1.preconditionErrors));
  const snap1 = buildShotEndSnapshot(end1);

  // Shot 2 continues: Ton puts gift1 back down onto table1
  const s2 = {
    id: "s2",
    scene: "living_room",
    continuity: "continue",
    actors: [
      { id: "mint", cast: "mint" },
      {
        id: "ton",
        cast: "ton",
        sequence: [
          { action: "put_down", object: "gift1", onProp: "table1", start: 0.3, end: 0.7, transferAt: 0.5 },
        ],
      },
    ],
  };
  const actors2 = new Map([
    ["mint", { x: 0, y: 0, z: 0, rotationY: 0, scale: 1, height: 0.98, actor: s2.actors[0] }],
    ["ton", { x: 0, y: 0, z: 0, rotationY: 0, scale: 1, height: 1.05, actor: s2.actors[1] }],
  ]);

  const s2Start = evaluateShotInteractions(s2, props, actors2, 0.05, snap1);
  assert.equal(s2Start.itemStates.get("gift1").owner, "ton", "Ton must STILL hold gift1 at start of shot 2");
  assert.ok(s2Start.doorAngles.get("door1") > 1.3, "door1 must STILL be open in shot 2");

  const s2AfterPut = evaluateShotInteractions(s2, props, actors2, 0.8, snap1);
  assert.equal(s2AfterPut.itemStates.get("gift1").owner, null, "gift1 must be placed on table1 after put_down");
  assert.equal(s2AfterPut.itemStates.get("gift1").restPos[1], 0.775);

  // Deterministic backward seek in shot 2
  const s2Replay = evaluateShotInteractions(s2, props, actors2, 0.05, snap1);
  assert.equal(s2Replay.itemStates.get("gift1").owner, "ton");
});

test("P2: validator rejects hand_over of unowned item, out-of-reach receiver, and duplicate seat slot", () => {
  const mkSb = (shots) => ({
    meta: { title: "Precondition Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-PremwadeeNeural" },
    cast: {
      mint: { character: "char_mint@1.0.0" },
      ton: { character: "char_ton@1.0.0" },
    },
    shots,
  });

  // 1. Hand over item Mint does NOT hold
  const rUnowned = validateStoryboard(
    mkSb([
      {
        id: "s1", key: "b1", t: "t", scene: "living_room",
        items: [{ id: "g1", type: "gift_box", x: 0, z: 0 }],
        actors: [
          { id: "mint", cast: "mint", x: -0.3, z: 0.5, sequence: [{ action: "hand_over", object: "g1", target: "ton", start: 0.2, end: 0.8 }] },
          { id: "ton", cast: "ton", x: 0.3, z: 0.5 },
        ],
      },
    ]),
    { engineRoot: ROOT }
  );
  assert.equal(rUnowned.ok, false);
  assert.ok(rUnowned.errors.some((e) => e.includes("handover-not-owner")));

  // 2. Hand over to receiver who is too far away (3.0u apart)
  const rFar = validateStoryboard(
    mkSb([
      {
        id: "s1", key: "b1", t: "t", scene: "living_room",
        items: [{ id: "g1", type: "gift_box", owner: "mint" }],
        actors: [
          { id: "mint", cast: "mint", x: -1.5, z: 0.5, sequence: [{ action: "hand_over", object: "g1", target: "ton", start: 0.2, end: 0.8 }] },
          { id: "ton", cast: "ton", x: 1.5, z: 0.5 },
        ],
      },
    ]),
    { engineRoot: ROOT }
  );
  assert.equal(rFar.ok, false);
  assert.ok(rFar.errors.some((e) => e.includes("handover-out-of-reach")));

  // 3. Two actors sitting in the same sofa slot
  const rSeatDup = validateStoryboard(
    mkSb([
      {
        id: "s1", key: "b1", t: "t", scene: "living_room",
        props: [{ id: "sofa1", asset: "prop_sofa@1.0.0", x: 0, z: -0.5 }],
        actors: [
          { id: "mint", cast: "mint", x: -0.3, z: -0.2, sequence: [{ action: "sit_talk", seatOn: "sofa1", seatSlot: "left", start: 0.0, end: 1.0 }] },
          { id: "ton", cast: "ton", x: -0.3, z: -0.2, sequence: [{ action: "sit_talk", seatOn: "sofa1", seatSlot: "left", start: 0.0, end: 1.0 }] },
        ],
      },
    ]),
    { engineRoot: ROOT }
  );
  assert.equal(rSeatDup.ok, false);
  assert.ok(rSeatDup.errors.some((e) => e.includes("seat-slot-occupied")));

  // 4. Continuity across different scenes must fail
  const rCrossScene = validateStoryboard(
    mkSb([
      { id: "s1", key: "b1", t: "t1", scene: "living_room", actors: [{ id: "mint", cast: "mint" }] },
      { id: "s2", key: "b2", t: "t2", scene: "cafe_shop", continuity: "continue", actors: [{ id: "mint", cast: "mint" }] },
    ]),
    { engineRoot: ROOT }
  );
  assert.equal(rCrossScene.ok, false);
  assert.ok(rCrossScene.errors.some((e) => e.includes("requires same scene")));
});

test("P3: waypoint walk curves around table without collision while straight walk triggers walk-prop-collision", () => {
  const mkWalkSb = (waypoints) => ({
    style: "3d-diorama",
    cast: { mint: { character: "char_mint@1.0.0" } },
    shots: [
      {
        id: "s1", key: "b1", t: "t", scene: "living_room",
        props: [{ id: "table1", asset: "prop_table@1.0.0", x: 0, z: 0 }],
        actors: [
          {
            id: "mint", cast: "mint", x: -1.1, z: 0,
            sequence: [{ action: "walk", from: [-1.1, 0], ...(waypoints ? { waypoints } : {}), to: [1.1, 0], start: 0, end: 1 }],
          },
        ],
      },
    ],
  });

  const straight = checkComposition(mkWalkSb(null), { engineRoot: ROOT });
  assert.equal(straight.ok, false);
  assert.ok(straight.violations.some((v) => v.type === "walk-prop-collision"));

  const around = checkComposition(mkWalkSb([[0, 0.85]]), { engineRoot: ROOT });
  assert.equal(around.ok, true, JSON.stringify(around.violations));
});
