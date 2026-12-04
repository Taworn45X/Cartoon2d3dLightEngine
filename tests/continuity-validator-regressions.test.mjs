import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateShotInteractions,
  buildShotEndSnapshot,
  resolveShotInputs,
} from "../styles/3d-diorama/interactions.js";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { checkComposition } from "../core/qa/composition.mjs";

function makeBaseStoryboard(shots) {
  return {
    meta: { title: "regression-test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "calm",
    voice: { provider: "edge", id: "th-TH-PremwadeeNeural" },
    cast: {
      mint: { character: "char_mint" },
      ton: { character: "char_ton" },
    },
    shots,
  };
}

test("1. Ground put_down without placePos freezes world coordinates when actor walks away + seek determinism", () => {
  const props = new Map([
    ["table1", { x: -0.9, y: 0, z: 0.2, rotationY: 0, scale: 1, rendererType: "table" }],
  ]);
  const shot = {
    id: "s1",
    scene: "living_room",
    items: [{ id: "box1", type: "gift_box", owner: "ton" }],
    actors: [
      {
        id: "ton",
        cast: "ton",
        x: -0.3,
        z: 0.5,
        rotationY: 0,
        sequence: [
          { action: "put_down", object: "box1", start: 0.1, end: 0.35, transferAt: 0.22 },
          { action: "walk", from: [-0.3, 0.5], to: [1.1, 0.9], start: 0.4, end: 0.9 },
        ],
      },
    ],
  };
  const actors = new Map([
    ["ton", { x: -0.3, y: 0, z: 0.5, rotationY: 0, scale: 1, height: 1, actor: shot.actors[0] }],
  ]);

  const beforePut = evaluateShotInteractions(shot, props, actors, 0.15);
  assert.equal(beforePut.itemStates.get("box1").owner, "ton");

  const rightAfterPut = evaluateShotInteractions(shot, props, actors, 0.25);
  const frozenPos = [...rightAfterPut.itemStates.get("box1").worldPos];
  assert.equal(rightAfterPut.itemStates.get("box1").owner, null);
  assert.equal(frozenPos[1], 0, "Ground put_down y must be 0");

  // Seek while actor is walking away and after walk finishes
  for (const p of [0.55, 0.75, 0.95, 1.0, 0.3, 0.85, 0.25]) {
    const s = evaluateShotInteractions(shot, props, actors, p);
    const it = s.itemStates.get("box1");
    assert.equal(it.owner, null, `box1 must remain unowned at p=${p}`);
    assert.deepEqual(it.worldPos, frozenPos, `box1 must NOT slide with actor at p=${p}`);
    assert.equal(s.preconditionErrors.length, 0);
  }
  const finalActor = evaluateShotInteractions(shot, props, actors, 1.0).actorStates.get("ton");
  assert.ok(Math.hypot(finalActor.x - frozenPos[0], finalActor.z - frozenPos[2]) > 1.0, "Actor actually walked away from placed item");
});

test("2. 3+ shot continuity preserves doors, props, items, and actors when Shot 2 and Shot 3 omit props, and resets on scene change", () => {
  const sb = makeBaseStoryboard([
    {
      id: "s1",
      key: "b1",
      t: "ช็อตหนึ่ง",
      scene: "living_room",
      props: [
        { id: "door_left", type: "interactive_door", x: -0.9, z: -1.1 },
        { id: "door_right", type: "interactive_door", x: 0.9, z: -1.1 },
        { id: "table1", type: "table", x: 0, z: 0.25, scale: 0.75 },
      ],
      items: [{ id: "gift1", type: "gift_box", onProp: "table1" }],
      actors: [
        {
          id: "mint",
          cast: "mint",
          x: -0.45,
          z: 0.55,
          sequence: [
            { action: "pick_up", object: "gift1", start: 0.1, end: 0.4, transferAt: 0.25 },
            { action: "hand_over", object: "gift1", target: "ton", start: 0.45, end: 0.85, transferAt: 0.65 },
          ],
        },
        { id: "ton", cast: "ton", x: 0.35, z: 0.55 },
      ],
    },
    {
      id: "s2",
      key: "b2",
      t: "ช็อตสอง",
      scene: "living_room",
      continuity: "continue",
      // Intentionally omits `props`!
      actors: [
        { id: "mint", cast: "mint" },
        {
          id: "ton",
          cast: "ton",
          sequence: [
            { action: "walk", to: [-0.85, -0.35], waypoints: [[0.7, -0.35]], start: 0.05, end: 0.35 },
            { action: "open_door", target: "door_left", start: 0.38, end: 0.58 },
            { action: "put_down", object: "gift1", start: 0.6, end: 0.75, transferAt: 0.68 },
            { action: "walk", to: [0.65, 0.75], waypoints: [[0.65, -0.35]], start: 0.78, end: 0.98 },
          ],
        },
      ],
    },
    {
      id: "s3",
      key: "b3",
      t: "ช็อตสาม",
      scene: "living_room",
      continuity: "continue",
      // Intentionally omits BOTH `props` and `actors`!
    },
    {
      id: "s4",
      key: "b4",
      t: "เปลี่ยนฉาก",
      scene: "office",
      continuity: "reset",
      props: [{ id: "door_left", type: "interactive_door", x: -0.9, z: -1.1 }],
      actors: [{ id: "ton", cast: "ton", x: 0, z: 0.5 }],
    },
  ]);

  const v = validateStoryboard(sb);
  assert.equal(v.ok, true, `3-shot continuity storyboard must validate cleanly, got: ${v.errors.join("; ")}`);

  const comp = checkComposition(sb);
  assert.equal(comp.checkedShots, 4);

  // Verify resolveShotInputs across all 4 shots directly
  let prevResolved = null;
  const snapshots = [];
  for (const shot of sb.shots) {
    const res = resolveShotInputs(shot, prevResolved);
    const propMap = new Map(res.props.map((pr, i) => [pr.id || `p-${i}`, { x: pr.x ?? 0, y: 0, z: pr.z ?? 0, rotationY: 0, scale: pr.scale ?? 1, rendererType: pr.type }]));
    const actMap = new Map(res.actors.map((a, i) => [a.id || `a-${i}`, { x: a.x ?? 0, y: 0, z: a.z ?? 0, rotationY: 0, scale: 1, height: 1, actor: a }]));
    const endSolved = evaluateShotInteractions(shot, propMap, actMap, 1.0, res.carryOver);
    const startSolved = evaluateShotInteractions(shot, propMap, actMap, 0.0, res.carryOver);
    snapshots.push({ id: shot.id, res, startSolved, endSolved });
    prevResolved = { scene: shot.scene, props: res.props, actors: res.actors, snapshot: buildShotEndSnapshot(endSolved) };
  }

  // Shot 3 must still have door_left open (1.35), door_right closed (0), and gift1 at the exact floor position from Shot 2!
  const s2End = snapshots[1].endSolved;
  const s3Start = snapshots[2].startSolved;
  const s3End = snapshots[2].endSolved;
  assert.equal(s3Start.doorAngles.get("door_left"), 1.35, "door_left must stay open in Shot 3");
  assert.equal(s3Start.doorAngles.get("door_right"), 0, "door_right must stay closed in Shot 3");
  assert.equal(s3End.doorAngles.get("door_left"), 1.35, "door_left must remain open through Shot 3 end");
  assert.equal(s3Start.itemStates.get("gift1").owner, null);
  assert.deepEqual(s3Start.itemStates.get("gift1").worldPos, s2End.itemStates.get("gift1").worldPos, "gift1 floor pos persists into Shot 3");
  assert.equal(s3Start.actorStates.get("ton").x, s2End.actorStates.get("ton").x, "ton x persists into Shot 3");

  // Shot 4 (scene change + reset) must reset door_left back to 0 and drop gift1
  const s4Start = snapshots[3].startSolved;
  assert.equal(s4Start.doorAngles.get("door_left"), 0, "door_left must reset on scene change");
  assert.equal(s4Start.itemStates.has("gift1"), false, "gift1 must not leak across reset/scene change");
});

test("3. Out-of-reach pick_up and hand_over NEVER transfer ownership even when seeking past step.end", () => {
  const props = new Map();
  const shotPick = {
    id: "s_far_pick",
    scene: "living_room",
    items: [{ id: "g1", type: "gift_box", x: 1.5, y: 0, z: 0.2 }],
    actors: [
      {
        id: "mint",
        cast: "mint",
        x: -1.5,
        z: 0.2,
        sequence: [{ action: "pick_up", object: "g1", start: 0.1, end: 0.4, transferAt: 0.25 }],
      },
    ],
  };
  const actorsPick = new Map([
    ["mint", { x: -1.5, y: 0, z: 0.2, rotationY: 0, scale: 1, height: 1, actor: shotPick.actors[0] }],
  ]);

  for (const p of [0.05, 0.3, 0.6, 1.0]) {
    const res = evaluateShotInteractions(shotPick, props, actorsPick, p);
    assert.equal(res.itemStates.get("g1").owner, null, `Out-of-reach pick_up must NEVER own item at p=${p}`);
    if (p >= 0.25) {
      assert.ok(res.preconditionErrors.some((e) => e.type === "pickup-out-of-reach"), `Must report pickup-out-of-reach at p=${p}`);
    }
  }

  const shotHand = {
    id: "s_far_hand",
    scene: "living_room",
    items: [{ id: "g1", type: "gift_box", owner: "mint" }],
    actors: [
      {
        id: "mint",
        cast: "mint",
        x: -1.5,
        z: 0.2,
        sequence: [{ action: "hand_over", object: "g1", target: "ton", start: 0.1, end: 0.4, transferAt: 0.25 }],
      },
      { id: "ton", cast: "ton", x: 1.5, z: 0.2 },
    ],
  };
  const actorsHand = new Map([
    ["mint", { x: -1.5, y: 0, z: 0.2, rotationY: 0, scale: 1, height: 1, actor: shotHand.actors[0] }],
    ["ton", { x: 1.5, y: 0, z: 0.2, rotationY: 0, scale: 1, height: 1, actor: shotHand.actors[1] }],
  ]);

  for (const p of [0.05, 0.3, 0.6, 1.0]) {
    const res = evaluateShotInteractions(shotHand, props, actorsHand, p);
    assert.equal(res.itemStates.get("g1").owner, "mint", `Out-of-reach hand_over must keep owner=mint at p=${p}`);
    if (p >= 0.25) {
      assert.ok(res.preconditionErrors.some((e) => e.type === "handover-out-of-reach"), `Must report handover-out-of-reach at p=${p}`);
    }
  }
});

test("4. Validator rejects missing required fields, non-numeric coords, overlapping/out-of-order steps, and wrong target types with shot/actor/action context", () => {
  const cases = [
    {
      name: "open_door missing target",
      expectRe: /shots\[0\].*actor "ton".*open_door.*target/i,
      shot: {
        id: "s_no_door",
        key: "b1",
        t: "test",
        scene: "living_room",
        props: [{ id: "d1", type: "interactive_door", x: 0, z: -1 }],
        actors: [{ id: "ton", cast: "ton", sequence: [{ action: "open_door", start: 0.1, end: 0.5 }] }],
      },
    },
    {
      name: "pick_up missing object",
      expectRe: /shots\[0\].*actor "mint".*pick_up.*object/i,
      shot: {
        id: "s_no_obj",
        key: "b1",
        t: "test",
        scene: "living_room",
        items: [{ id: "g1", type: "gift_box", x: 0, z: 0 }],
        actors: [{ id: "mint", cast: "mint", sequence: [{ action: "pick_up", start: 0.1, end: 0.5 }] }],
      },
    },
    {
      name: "walk non-numeric from",
      expectRe: /shots\[0\].*actor "mint".*walk.*from/i,
      shot: {
        id: "s_bad_from",
        key: "b1",
        t: "test",
        scene: "living_room",
        actors: [{ id: "mint", cast: "mint", sequence: [{ action: "walk", from: ["left", 0], to: [0.5, 0.5], start: 0.1, end: 0.5 }] }],
      },
    },
    {
      name: "overlapping walk steps",
      expectRe: /shots\[0\].*actor "mint".*overlaps/i,
      shot: {
        id: "s_overlap",
        key: "b1",
        t: "test",
        scene: "living_room",
        actors: [
          {
            id: "mint",
            cast: "mint",
            sequence: [
              { action: "walk", from: [-0.5, 0], to: [0.2, 0], start: 0.1, end: 0.6 },
              { action: "walk", to: [0.8, 0.4], start: 0.4, end: 0.9 },
            ],
          },
        ],
      },
    },
    {
      name: "out-of-order sequence steps",
      expectRe: /shots\[0\].*actor "mint".*chronologically ordered/i,
      shot: {
        id: "s_order",
        key: "b1",
        t: "test",
        scene: "living_room",
        actors: [
          {
            id: "mint",
            cast: "mint",
            sequence: [
              { action: "walk", from: [-0.5, 0], to: [0.2, 0], start: 0.5, end: 0.8 },
              { action: "walk", to: [0.8, 0.4], start: 0.1, end: 0.4 },
            ],
          },
        ],
      },
    },
    {
      name: "conflicting overlapping walk + sit_talk",
      expectRe: /shots\[0\].*actor "mint".*overlaps/i,
      shot: {
        id: "s_conflict",
        key: "b1",
        t: "test",
        scene: "living_room",
        props: [{ id: "sofa1", type: "sofa", x: 0, z: -0.2 }],
        actors: [
          {
            id: "mint",
            cast: "mint",
            sequence: [
              { action: "walk", from: [-0.8, 0.4], to: [0, 0.1], start: 0.1, end: 0.6 },
              { action: "sit_talk", seatOn: "sofa1", start: 0.3, end: 0.9 },
            ],
          },
        ],
      },
    },
    {
      name: "nonexistent item and mismatched target type",
      expectRe: /shots\[0\].*actor "ton".*open_door.*expected interactive_door/i,
      shot: {
        id: "s_wrong_type",
        key: "b1",
        t: "test",
        scene: "living_room",
        props: [{ id: "table1", type: "table", x: 0, z: 0.2 }],
        actors: [
          {
            id: "ton",
            cast: "ton",
            sequence: [
              { action: "open_door", target: "table1", start: 0.1, end: 0.4 },
              { action: "pick_up", object: "ghost_item", start: 0.5, end: 0.8 },
            ],
          },
        ],
      },
    },
  ];

  for (const tc of cases) {
    const res = validateStoryboard(makeBaseStoryboard([tc.shot]));
    assert.equal(res.ok, false, `Case "${tc.name}" must fail validation`);
    assert.ok(
      res.errors.some((e) => tc.expectRe.test(e)),
      `Case "${tc.name}" error must match ${tc.expectRe}, got:\n${res.errors.join("\n")}`
    );
  }
});
