import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateShotInteractions, buildShotEndSnapshot, computeTransferReachWeight } from "../styles/3d-diorama/interactions.js";
import { decorateStage3D } from "../styles/3d-diorama/stage-details.js";
import { buildAssSubtitles, resolveSubtitleLang } from "../core/render/ass-subtitles.mjs";
import { writeSrt } from "../core/tts/srt.mjs";
import { buildSafeAreaSampleTimes } from "../core/qa/safe-area.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";
import { loadAssetCatalog, buildAssetLock } from "../core/assets/catalog-node.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = loadAssetCatalog(ROOT);

test("walk -> pick_up -> hand_over transfers item from table to actor A to actor B deterministically", () => {
  const shot = {
    id: "s1",
    key: "b1",
    t: "demo",
    scene: "living_room",
    items: [{ id: "gift1", type: "gift_box", onProp: "table1" }],
    actors: [
      {
        id: "mint",
        cast: "mint",
        holdHand: "left",
        sequence: [
          { action: "walk", from: [-1.1, 0.9], to: [-0.25, 0.55], start: 0.0, end: 0.28 },
          { action: "pick_up", object: "gift1", start: 0.28, end: 0.52, transferAt: 0.42 },
          { action: "walk", from: [-0.25, 0.55], to: [0.15, 0.9], start: 0.52, end: 0.68 },
          { action: "hand_over", object: "gift1", target: "ton", start: 0.68, end: 0.92, transferAt: 0.8 },
        ],
      },
      { id: "ton", cast: "ton", x: 0.72, z: 0.9 },
    ],
  };

  const propPlacements = new Map([
    ["table1", { x: -0.25, y: 0, z: 0.0, rotationY: 0, scale: 1, rendererType: "table" }],
  ]);
  const actorBase = new Map([
    ["mint", { x: -1.1, y: 0, z: 0.9, rotationY: 0, scale: 1, height: 0.98, actor: shot.actors[0] }],
    ["ton", { x: 0.72, y: 0, z: 0.9, rotationY: -0.3, scale: 1, height: 1.05, actor: shot.actors[1] }],
  ]);

  const at01 = evaluateShotInteractions(shot, propPlacements, actorBase, 0.1);
  assert.equal(at01.itemStates.get("gift1").owner, null);
  assert.equal(at01.itemStates.get("gift1").restPos[1], 0.775); // table top height
  assert.equal(at01.actorStates.get("mint").isWalking, true);
  assert.ok(at01.actorStates.get("mint").x > -1.1 && at01.actorStates.get("mint").x < -0.25);

  const at05 = evaluateShotInteractions(shot, propPlacements, actorBase, 0.5);
  assert.equal(at05.itemStates.get("gift1").owner, "mint");
  assert.equal(at05.itemStates.get("gift1").attachedHand, "left");

  const at09 = evaluateShotInteractions(shot, propPlacements, actorBase, 0.9);
  assert.equal(at09.itemStates.get("gift1").owner, "ton");
  assert.equal(at09.itemStates.get("gift1").attachedHand, "right");
  assert.ok(Math.abs(at09.actorStates.get("mint").x - 0.15) < 0.001);

  // Determinism check: seek backward from 0.9 -> 0.1 must reproduce exact same result
  const replay01 = evaluateShotInteractions(shot, propPlacements, actorBase, 0.1);
  assert.deepEqual(
    [...replay01.itemStates.entries()],
    [...at01.itemStates.entries()]
  );
  assert.deepEqual(
    [...replay01.actorStates.entries()],
    [...at01.actorStates.entries()]
  );
});

test("open_door opens ONLY the targeted door when multiple doors exist in the shot", () => {
  const shot = {
    id: "s2",
    actors: [{ id: "ton", cast: "ton", action: "open_door", target: "door_a", actionStart: 0.1, actionEnd: 0.6 }],
  };
  const propPlacements = new Map([
    ["door_a", { x: -0.5, y: 0, z: -0.6, rotationY: 0, scale: 1, rendererType: "interactive_door" }],
    ["door_b", { x: 0.9, y: 0, z: -0.6, rotationY: 0, scale: 1, rendererType: "interactive_door" }],
  ]);
  const actorBase = new Map([
    ["ton", { x: -0.5, y: 0, z: 0.3, rotationY: 0, scale: 1, height: 1.05, actor: shot.actors[0] }],
  ]);

  const before = evaluateShotInteractions(shot, propPlacements, actorBase, 0.05);
  assert.equal(before.doorAngles.get("door_a"), 0);
  assert.equal(before.doorAngles.get("door_b"), 0);

  const after = evaluateShotInteractions(shot, propPlacements, actorBase, 0.7);
  assert.ok(after.doorAngles.get("door_a") > 1.3, `Expected door_a open, got ${after.doorAngles.get("door_a")}`);
  assert.equal(after.doorAngles.get("door_b"), 0, "door_b must stay closed");
});

test("sit_talk snaps actor onto real furniture seat height and slot coordinates", () => {
  const shot = {
    id: "s3",
    actors: [{ id: "mint", cast: "mint", action: "sit_talk", seatOn: "sofa1", seatSlot: "left" }],
  };
  const propPlacements = new Map([
    ["sofa1", { x: 0.0, y: 0, z: -0.5, rotationY: 0, scale: 1, rendererType: "sofa" }],
  ]);
  const actorBase = new Map([
    ["mint", { x: -0.9, y: 0, z: 0.95, rotationY: 0, scale: 1, height: 0.98, actor: shot.actors[0] }],
  ]);

  const solved = evaluateShotInteractions(shot, propPlacements, actorBase, 0.5);
  const st = solved.actorStates.get("mint");
  assert.equal(st.seatHeight, 0.49);
  assert.ok(Math.abs(st.x - -0.44) < 0.001, `Expected left sofa slot x=-0.44, got ${st.x}`);
  assert.ok(Math.abs(st.z - -0.36) < 0.001, `Expected sofa seat z=-0.36, got ${st.z}`);
});

test("strict assetLock rejects empty lock and newly added unlocked assets", () => {
  const sb = {
    meta: { title: "Strict Lock", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-PremwadeeNeural" },
    cast: { mint: { character: "char_mint@1.0.0", outfit: "outfit_casual_hoodie@1.0.0" } },
    assetLock: { catalogVersion: "1.0.0", assets: {} },
    shots: [{ id: "s1", key: "b1", t: "test", scene: "living_room", actors: [{ cast: "mint" }] }],
  };

  const vEmpty = validateStoryboard(sb, { engineRoot: ROOT });
  assert.equal(vEmpty.ok, false, "Empty assetLock.assets must fail when storyboard uses catalog assets");
  assert.ok(vEmpty.errors.some((e) => e.includes("missing lock entry")));

  // Lock properly -> passes
  sb.assetLock = buildAssetLock(sb, catalog);
  assert.equal(validateStoryboard(sb, { engineRoot: ROOT }).ok, true);

  // Add a new prop after locking -> must fail
  sb.shots[0].props = [{ id: "s1_sofa", asset: "prop_sofa@1.0.0" }];
  const vAdded = validateStoryboard(sb, { engineRoot: ROOT });
  assert.equal(vAdded.ok, false);
  assert.ok(vAdded.errors.some((e) => e.includes("prop_sofa")));
});

test("validator rejects bad targets, wrong target types, missing items, and invalid time ranges", () => {
  const baseSb = () => ({
    meta: { title: "Bad Targets", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-PremwadeeNeural" },
    cast: { mint: { character: "char_mint@1.0.0" } },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "test",
        scene: "living_room",
        props: [{ id: "sofa1", asset: "prop_sofa@1.0.0" }, { id: "table1", asset: "prop_table@1.0.0" }],
        items: [{ id: "cup1", type: "coffee_cup", onProp: "table1" }],
        actors: [{ id: "mint", cast: "mint" }],
      },
    ],
  });

  // 1. open_door targeting sofa (wrong type)
  const sb1 = baseSb();
  sb1.shots[0].actors[0].sequence = [{ action: "open_door", target: "sofa1", start: 0.1, end: 0.5 }];
  const r1 = validateStoryboard(sb1, { engineRoot: ROOT });
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => e.includes("expected interactive_door or doorframe")));

  // 2. sit_talk targeting table (not seatable)
  const sb2 = baseSb();
  sb2.shots[0].actors[0].sequence = [{ action: "sit_talk", seatOn: "table1", start: 0.1, end: 0.9 }];
  const r2 = validateStoryboard(sb2, { engineRoot: ROOT });
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => e.includes("not seatable")));

  // 3. hand_over to nonexistent actor + nonexistent item + inverted time window
  const sb3 = baseSb();
  sb3.shots[0].actors[0].sequence = [{ action: "hand_over", object: "ghost_item", target: "ghost_actor", start: 0.8, end: 0.2 }];
  const r3 = validateStoryboard(sb3, { engineRoot: ROOT });
  assert.equal(r3.ok, false);
  assert.ok(r3.errors.some((e) => e.includes("ghost_item")));
  assert.ok(r3.errors.some((e) => e.includes("ghost_actor")));
  assert.ok(r3.errors.some((e) => e.includes("start must be < end")));
});

test("pick_up and put_down expose smooth reachWeight peaking at transferAt and face target", () => {
  const shot = {
    id: "s_transfer",
    key: "b1",
    t: "demo",
    scene: "living_room",
    items: [{ id: "cup1", type: "coffee_cup", onProp: "table1" }],
    actors: [
      {
        id: "mint",
        cast: "mint",
        x: -0.35,
        z: 0.52,
        sequence: [
          { action: "pick_up", object: "cup1", start: 0.05, end: 0.45, transferAt: 0.25 },
          { action: "put_down", object: "cup1", onProp: "table1", start: 0.55, end: 0.95, transferAt: 0.75 },
        ],
      },
    ],
  };
  const propPlacements = new Map([
    ["table1", { x: -0.35, y: 0, z: -0.15, rotationY: 0, scale: 0.85, rendererType: "table" }],
  ]);
  const actorBase = new Map([
    ["mint", { x: -0.35, y: 0, z: 0.52, rotationY: 0, scale: 1, height: 0.98, actor: shot.actors[0] }],
  ]);

  assert.equal(computeTransferReachWeight(0, 0.5), 0);
  assert.equal(computeTransferReachWeight(0.5, 0.5), 1);
  assert.equal(computeTransferReachWeight(1, 0.5), 0);

  const atPickPeak = evaluateShotInteractions(shot, propPlacements, actorBase, 0.25);
  const mintPick = atPickPeak.actorStates.get("mint");
  assert.equal(mintPick.reachWeight, 1);
  assert.deepEqual(mintPick.activeTargetPos, [-0.35, 0.65875, -0.15]);
  assert.ok(Math.abs(Math.abs(mintPick.rotationY) - Math.PI) < 1e-4, `Expected facing -Z toward table, got ${mintPick.rotationY}`);

  const atPickEnd = evaluateShotInteractions(shot, propPlacements, actorBase, 0.45);
  assert.equal(atPickEnd.actorStates.get("mint").reachWeight, 0);
  assert.ok(Math.abs(atPickEnd.actorStates.get("mint").z - 0.52) < 1e-4);

  const atPutPeak = evaluateShotInteractions(shot, propPlacements, actorBase, 0.75);
  const mintPut = atPutPeak.actorStates.get("mint");
  assert.equal(mintPut.reachWeight, 1);
  assert.deepEqual(mintPut.activeTargetPos, [-0.35, 0.65875, -0.15]);
  assert.ok(Math.abs(Math.abs(mintPut.rotationY) - Math.PI) < 1e-4, `Expected put_down facing -Z toward table, got ${mintPut.rotationY}`);
});

function createMockThreeForStage() {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
  }
  class Node {
    constructor() {
      this.name = "";
      this.position = new Vec3();
      this.rotation = new Vec3();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.userData = {};
    }
    add(...items) {
      for (const item of items) this.children.push(item);
      return this;
    }
  }
  class Group extends Node {}
  class Mesh extends Node {
    constructor(geometry, material) {
      super();
      this.geometry = geometry;
      this.material = material;
    }
  }
  class BoxGeometry {
    constructor(w, h, d) { this.w = w; this.h = h; this.d = d; }
  }
  class CylinderGeometry {
    constructor(rt, rb, h) { this.rt = rt; this.rb = rb; this.h = h; }
  }
  class PlaneGeometry {
    constructor(w, h) { this.w = w; this.h = h; }
  }
  class SphereGeometry {
    constructor(r) { this.r = r; }
  }
  class MeshStandardMaterial {
    constructor(opts = {}) { Object.assign(this, opts); }
  }
  return { Group, Mesh, BoxGeometry, CylinderGeometry, PlaneGeometry, SphereGeometry, MeshStandardMaterial };
}

test("room left window clears room backWall (-4.3) and has zero coplanar Z faces", () => {
  const THREE = createMockThreeForStage();
  const roomGroup = new THREE.Group();
  decorateStage3D(THREE, roomGroup, "room");
  const roomWindow = roomGroup.children.find((c) => c.name === "window-with-curtains");
  assert.ok(roomWindow, "room stage must build window-with-curtains");
  assert.equal(roomWindow.position.z, -4.26);

  const livingGroup = new THREE.Group();
  decorateStage3D(THREE, livingGroup, "living_room");
  const livingWindow = livingGroup.children.find((c) => c.name === "window-with-curtains");
  assert.ok(livingWindow, "living_room stage must build window-with-curtains");
  assert.equal(livingWindow.position.z, -3.26);

  const zPlanes = new Map();
  for (const child of roomWindow.children) {
    if (child.geometry instanceof THREE.BoxGeometry) {
      const worldZ = roomWindow.position.z + child.position.z;
      const halfD = child.geometry.d / 2;
      const backZ = +(worldZ - halfD).toFixed(4);
      const frontZ = +(worldZ + halfD).toFixed(4);
      assert.ok(backZ > -4.3, `${child.name} backZ=${backZ} must clear room backWall front face (-4.3)`);
      if (child.name === "window-curtain-right") continue; // twin curtains intentionally share Z plane
      for (const [label, planeZ] of [["back", backZ], ["front", frontZ]]) {
        assert.equal(
          zPlanes.has(planeZ),
          false,
          `Coplanar Z=${planeZ} between ${child.name}(${label}) and ${zPlanes.get(planeZ)}`
        );
        zPlanes.set(planeZ, `${child.name}(${label})`);
      }
    }
  }
});

test("Thai lang auto-detection parity handles offline voices across ASS, SRT, and safe-area", () => {
  const thaiLong = "สวัสดีครับวันนี้อากาศดีมากเลยนะครับ";
  assert.equal(resolveSubtitleLang({ voice: { provider: "omnivoice", id: "narrator_male" }, shots: [{ t: thaiLong }] }, thaiLong), "th");
  assert.equal(resolveSubtitleLang({ voice: { provider: "makham", id: "makham" }, shots: [{ t: "OK!" }] }, "OK!"), "th");
  assert.equal(resolveSubtitleLang({ voice: { provider: "edge", id: "en-US-AriaNeural" }, shots: [{ t: "Hello world!" }] }, "Hello world!"), "en");
  assert.equal(resolveSubtitleLang({ voice: { provider: "omnivoice", id: "narrator_male" }, shots: [{ t: "Hello world!" }] }, "Hello world!"), "en");

  const sb = {
    meta: { title: "Offline Thai Parity", fps: 30, width: 1080, height: 1920 },
    voice: { provider: "omnivoice", id: "narrator_male" },
    shots: [{ id: "s1", key: "b1", t: thaiLong }],
  };
  const timing = {
    duration: 3.0,
    chunks: [{ key: "b1", shotId: "s1", start: 0.0, end: 3.0, words: [] }],
  };

  const ass = buildAssSubtitles(sb, timing);
  const dialogues = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
  assert.ok(dialogues.length >= 2, `Expected Thai ASS cue splitting for narrator_male, got ${dialogues.length}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "le-srt-"));
  try {
    const srtPath = path.join(tmpDir, "out.srt");
    writeSrt(sb, timing, srtPath);
    const srt = fs.readFileSync(srtPath, "utf8");
    const srtBlocks = srt.trim().split(/\n\n+/);
    assert.ok(srtBlocks.length >= 2, `Expected Thai SRT cue splitting for narrator_male, got ${srtBlocks.length}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const samples = buildSafeAreaSampleTimes(sb, timing);
  assert.ok(samples.length >= 4, `Expected multi-cue safe-area samples for narrator_male, got ${samples.length}`);
});

test("left-hand pick_up -> walk -> ground put_down and door_left continuity behave deterministically", () => {
  const shot1 = {
    id: "s1",
    key: "b1",
    t: "demo",
    scene: "living_room",
    props: [
      { id: "table1", asset: "prop_table@1.0.0", x: -0.35, z: -0.15, scale: 0.85 },
      { id: "door_left", asset: "prop_interactive_door@1.0.0", x: -1.1, z: -1.3, scale: 0.88 },
      { id: "door_right", asset: "prop_interactive_door@1.0.0", x: 1.35, z: -1.65, scale: 0.88 },
    ],
    items: [{ id: "cup1", type: "coffee_cup", onProp: "table1" }],
    actors: [
      {
        id: "mint",
        cast: "mint",
        holdHand: "left",
        x: -0.35,
        z: 0.52,
        sequence: [
          { action: "pick_up", object: "cup1", start: 0.05, end: 0.35, transferAt: 0.2 },
          { action: "walk", from: [-0.35, 0.52], to: [0.3, 0.7], start: 0.35, end: 0.55 },
          { action: "put_down", object: "cup1", start: 0.55, end: 0.85, transferAt: 0.7 },
          { action: "walk", from: [0.3, 0.7], to: [0.9, 0.9], start: 0.85, end: 1.0 },
        ],
      },
      {
        id: "ton",
        cast: "ton",
        x: -0.88,
        z: -0.5,
        sequence: [{ action: "open_door", target: "door_left", start: 0.05, end: 0.45 }],
      },
    ],
  };

  const propPlacements = new Map([
    ["table1", { x: -0.35, y: 0, z: -0.15, rotationY: 0, scale: 0.85, rendererType: "table" }],
    ["door_left", { x: -1.1, y: 0, z: -1.3, rotationY: 0, scale: 0.88, rendererType: "interactive_door" }],
    ["door_right", { x: 1.35, y: 0, z: -1.65, rotationY: 0, scale: 0.88, rendererType: "interactive_door" }],
  ]);
  const actorBase = new Map([
    ["mint", { x: -0.35, y: 0, z: 0.52, rotationY: 0, scale: 1, height: 0.98, actor: shot1.actors[0] }],
    ["ton", { x: -0.88, y: 0, z: -0.5, rotationY: 0, scale: 1, height: 1.05, actor: shot1.actors[1] }],
  ]);

  const atPick = evaluateShotInteractions(shot1, propPlacements, actorBase, 0.25);
  assert.equal(atPick.itemStates.get("cup1").owner, "mint");
  assert.equal(atPick.itemStates.get("cup1").attachedHand, "left");

  const atPutPeak = evaluateShotInteractions(shot1, propPlacements, actorBase, 0.7);
  assert.equal(atPutPeak.actorStates.get("mint").reachWeight, 1);
  assert.equal(atPutPeak.itemStates.get("cup1").owner, null);
  const droppedPos = [...atPutPeak.itemStates.get("cup1").restPos];

  const atEnd = evaluateShotInteractions(shot1, propPlacements, actorBase, 1.0);
  assert.deepEqual(atEnd.itemStates.get("cup1").restPos, droppedPos, "ground put_down must stay frozen when actor walks away");
  assert.ok(atEnd.doorAngles.get("door_left") > 1.3);
  assert.equal(atEnd.doorAngles.get("door_right"), 0);

  const carryOver = buildShotEndSnapshot(atEnd);
  const shot2 = { id: "s2", key: "b2", t: "next", scene: "living_room", continuity: "continue", actors: [] };
  const continued = evaluateShotInteractions(shot2, propPlacements, new Map(), 0.2, carryOver);
  assert.ok(continued.doorAngles.get("door_left") > 1.3);
  assert.equal(continued.doorAngles.get("door_right"), 0);
  assert.deepEqual(continued.itemStates.get("cup1").restPos, droppedPos);
});
