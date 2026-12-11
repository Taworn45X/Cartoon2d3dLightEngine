import test from "node:test";
import assert from "node:assert/strict";
import { NOINK_LAYER } from "../styles/3d-diorama/stages.js";
import {
  MACRO_STAGE_CONFIGS,
  MACRO_STAGE_NAMES,
  MACRO_THEMES,
  MACRO_CAMERA_NAMES,
  buildMacroStageGeometry,
  evaluateMacroCamera,
  interpolateCameraGlide,
} from "../styles/3d-diorama/stages-macro.js";

function makeMockTHREE() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Euler extends Vector3 {
    constructor(x = 0, y = 0, z = 0) { super(x, y, z); this.order = "XYZ"; }
  }
  class Layers {
    constructor() { this.mask = 1; }
    set(ch) { this.mask = (1 << ch) >>> 0; }
    isEnabled(ch) { return (this.mask & (1 << ch)) !== 0; }
  }
  class Object3D {
    constructor() {
      this.name = "";
      this.children = [];
      this.parent = null;
      this.position = new Vector3();
      this.rotation = new Euler();
      this.scale = new Vector3(1, 1, 1);
      this.layers = new Layers();
      this.visible = true;
      this.castShadow = false;
      this.receiveShadow = false;
      this.userData = {};
    }
    add(...objs) {
      for (const o of objs) {
        if (!o) continue;
        o.parent = this;
        this.children.push(o);
      }
      return this;
    }
    traverse(fn) {
      fn(this);
      for (const c of this.children) c.traverse(fn);
    }
    getObjectByName(name) {
      if (this.name === name) return this;
      for (const c of this.children) {
        const hit = c.getObjectByName(name);
        if (hit) return hit;
      }
      return undefined;
    }
  }
  class Group extends Object3D {}
  class Mesh extends Object3D {
    constructor(geometry = null, material = null) {
      super();
      this.isMesh = true;
      this.geometry = geometry;
      this.material = material;
    }
  }
  class BufferGeometry {
    constructor(kind, dims = {}) { this.kind = kind; this.dims = dims; }
  }
  class BoxGeometry extends BufferGeometry {
    constructor(w = 1, h = 1, d = 1) { super("box", { w, h, d }); }
  }
  class CylinderGeometry extends BufferGeometry {
    constructor(rt = 1, rb = 1, h = 1) { super("cylinder", { rt, rb, h }); }
  }
  class ConeGeometry extends BufferGeometry {
    constructor(r = 1, h = 1) { super("cone", { r, h }); }
  }
  class SphereGeometry extends BufferGeometry {
    constructor(r = 1) { super("sphere", { r }); }
  }
  class TubeGeometry extends BufferGeometry {
    constructor() { super("tube", {}); }
  }
  class CatmullRomCurve3 {
    constructor(pts = []) { this.points = pts; }
  }
  class MeshStandardMaterial {
    constructor(opts = {}) { Object.assign(this, opts); }
  }

  return {
    Vector3,
    Euler,
    Layers,
    Object3D,
    Group,
    Mesh,
    BoxGeometry,
    CylinderGeometry,
    ConeGeometry,
    SphereGeometry,
    TubeGeometry,
    CatmullRomCurve3,
    MeshStandardMaterial,
  };
}

test("MACRO_STAGE_CONFIGS, MACRO_STAGE_NAMES, MACRO_THEMES, and MACRO_CAMERA_NAMES expose all presets", () => {
  assert.deepEqual(MACRO_STAGE_NAMES, ["valley_cutaway"]);
  assert.deepEqual(MACRO_THEMES, ["power_grid", "water_supply", "internet_network", "generic_town"]);
  assert.deepEqual(MACRO_CAMERA_NAMES, [
    "cutaway-interior",
    "cutaway-pullout",
    "macro-midground",
    "macro-landmark",
    "macro-overview",
  ]);
  const cfg = MACRO_STAGE_CONFIGS.valley_cutaway;
  assert.equal(cfg.outdoor, true);
  assert.equal(cfg.macroWorld, true);
  assert.equal(cfg.widePullback, 18);
  assert.equal(cfg.fov, 44);
  assert.deepEqual(cfg.basePos, [0, 1.55, 4.6]);
  assert.deepEqual(cfg.baseTarget, [0, 1.1, 0]);
});

test("buildMacroStageGeometry builds high-detail 2-story cutaway house with clear acting lane across all 4 themes", () => {
  const THREE = makeMockTHREE();
  assert.equal(buildMacroStageGeometry(THREE, "pedestal", new THREE.Group()), false);

  // Default theme is generic_town (zero industrial towers/dam)
  const genericRoot = new THREE.Group();
  assert.equal(buildMacroStageGeometry(THREE, "valley_cutaway", genericRoot), true);
  assert.equal(genericRoot.userData.macroTheme, "generic_town");
  assert.ok(genericRoot.getObjectByName("generic-wooden-bridge"));
  assert.ok(genericRoot.getObjectByName("alpine-peak-0"));
  assert.equal(genericRoot.getObjectByName("transmission-tower-0"), undefined);
  assert.equal(genericRoot.getObjectByName("hydro-dam-wall"), undefined);
  assert.equal(genericRoot.getObjectByName("water-elevated-tower"), undefined);
  assert.equal(genericRoot.getObjectByName("internet-data-center"), undefined);

  // Shared Zone 1 high-detail bedroom, kitchen & front yard checks
  const zone1 = genericRoot.getObjectByName("macro-zone-cutaway-house");
  assert.ok(zone1);
  for (const name of [
    "house-main-floor",
    "house-blue-rug",
    "bedroom-soccer-ball",
    "bedroom-bed",
    "bedroom-bookshelf",
    "bedroom-study-desk",
    "bedroom-desk-chair",
    "bedroom-wall-clock",
    "clock-hour-hand",
    "clock-minute-hand",
    "bedroom-mountain-painting",
    "curtain-rod",
    "basement-kitchen",
    "kitchen-sink",
    "kitchen-faucet",
    "kitchen-stove",
    "kitchen-fridge",
    "kitchen-wall-shelf",
    "kitchen-plate-0",
    "kitchen-hanging-pan",
    "yard-picket",
    "yard-stepping-stone",
  ]) {
    assert.ok(genericRoot.getObjectByName(name), `Expected Zone 1 detail object "${name}"`);
  }

  // Verify center acting lane (x: -1.65..1.65, z: -0.5..1.35, y: 0.1..2.6) has NO obstructive stage props in world space
  const checkWorldClear = (node, ox = 0, oy = 0, oz = 0) => {
    const wx = ox + node.position.x;
    const wy = oy + node.position.y;
    const wz = oz + node.position.z;
    if (
      node.isMesh &&
      !node.name.startsWith("house-main-floor") &&
      !node.name.startsWith("house-blue-rug") &&
      !node.name.startsWith("house-rug-")
    ) {
      const inLaneX = Math.abs(wx) < 1.65;
      const inLaneZ = wz > -0.5 && wz < 1.35;
      const inLaneY = wy > 0.1 && wy < 2.6;
      assert.equal(inLaneX && inLaneZ && inLaneY, false, `Mesh ${node.name} intrudes into center acting lane at (${wx}, ${wy}, ${wz})`);
    }
    for (const c of node.children) checkWorldClear(c, wx, wy, wz);
  };
  checkWorldClear(zone1);
});

test("buildMacroStageGeometry builds isolated causal chains for power_grid, water_supply, and internet_network", () => {
  const THREE = makeMockTHREE();

  // 1. power_grid
  const powerRoot = new THREE.Group();
  assert.equal(buildMacroStageGeometry(THREE, "valley_cutaway", powerRoot, { macroTheme: "power_grid" }), true);
  assert.equal(powerRoot.userData.macroTheme, "power_grid");
  for (const n of [
    "hydro-dam-wall",
    "hydro-waterfall",
    "hydro-powerhouse",
    "powerhouse-generator-wheel",
    "powergrid-stepup-booster",
    "transmission-tower-0",
    "transmission-tower-2",
    "powergrid-stepdown-transformer",
    "powergrid-drop-cable",
    "home-weatherhead-mast",
    "home-breaker-panel",
  ]) {
    assert.ok(powerRoot.getObjectByName(n), `power_grid missing ${n}`);
  }
  const cloud = powerRoot.getObjectByName("macro-cloud-0");
  assert.ok(cloud && cloud.children.every((p) => p.layers.isEnabled(NOINK_LAYER) && p.userData.noInk));
  assert.equal(powerRoot.getObjectByName("water-elevated-tower"), undefined);
  assert.equal(powerRoot.getObjectByName("internet-data-center"), undefined);

  // 2. water_supply (ZERO power towers!)
  const waterRoot = new THREE.Group();
  assert.equal(buildMacroStageGeometry(THREE, "valley_cutaway", waterRoot, { macroTheme: "water_supply" }), true);
  assert.equal(waterRoot.userData.macroTheme, "water_supply");
  for (const n of [
    "water-reservoir-dam",
    "water-treatment-plant",
    "water-elevated-tower",
    "water-main-pipeline",
    "water-meter-box",
    "home-water-manifold",
    "home-water-plumbing",
  ]) {
    assert.ok(waterRoot.getObjectByName(n), `water_supply missing ${n}`);
  }
  assert.equal(waterRoot.getObjectByName("transmission-tower-0"), undefined);
  assert.equal(waterRoot.getObjectByName("powergrid-stepup-booster"), undefined);
  assert.equal(waterRoot.getObjectByName("internet-data-center"), undefined);

  // 3. internet_network (ZERO dam or power towers!)
  const netRoot = new THREE.Group();
  assert.equal(buildMacroStageGeometry(THREE, "valley_cutaway", netRoot, { macroTheme: "internet_network" }), true);
  assert.equal(netRoot.userData.macroTheme, "internet_network");
  for (const n of [
    "internet-data-center",
    "server-rack-0",
    "internet-fiber-conduit",
    "internet-telecom-cabinet",
    "internet-relay-mast",
    "internet-fiber-terminal",
    "home-fiber-ont",
    "home-wifi-router",
  ]) {
    assert.ok(netRoot.getObjectByName(n), `internet_network missing ${n}`);
  }
  assert.equal(netRoot.getObjectByName("hydro-dam-wall"), undefined);
  assert.equal(netRoot.getObjectByName("transmission-tower-0"), undefined);
  assert.equal(netRoot.getObjectByName("water-elevated-tower"), undefined);
});

test("evaluateMacroCamera evaluates all 5 macro cameras deterministically", () => {
  const cfg = MACRO_STAGE_CONFIGS.valley_cutaway;
  for (const camName of MACRO_CAMERA_NAMES) {
    const start = evaluateMacroCamera(camName, cfg, 0, 0);
    const mid = evaluateMacroCamera(camName, cfg, 0.5, 1.5);
    const end = evaluateMacroCamera(camName, cfg, 1, 3);

    for (const st of [start, mid, end]) {
      assert.equal(st.pos.length, 3);
      assert.equal(st.target.length, 3);
      assert.ok(st.pos.every(Number.isFinite));
      assert.ok(st.target.every(Number.isFinite));
      assert.ok(Number.isFinite(st.fov) && st.fov >= 35 && st.fov <= 60);
    }
    assert.deepEqual(evaluateMacroCamera(camName, cfg, 0.5, 1.5), mid);
  }

  // Pullout pulls camera Z smoothly outward
  const pullStart = evaluateMacroCamera("cutaway-pullout", cfg, 0, 0);
  const pullEnd = evaluateMacroCamera("cutaway-pullout", cfg, 1, 3);
  assert.ok(pullEnd.pos[2] > pullStart.pos[2] + 5);

  // Midground and landmark progress deeper toward dam (-Z) with clear elevated viewpoints
  const midEnd = evaluateMacroCamera("macro-midground", cfg, 1, 3);
  const landEnd = evaluateMacroCamera("macro-landmark", cfg, 1, 3);
  assert.ok(midEnd.pos[2] < -10 && midEnd.pos[1] >= 7.0);
  assert.ok(landEnd.target[2] < -25 && landEnd.pos[1] >= 6.5 && landEnd.pos[0] >= 2.0);
});

test("interpolateCameraGlide guarantees zero jump (jump === 0) at progress === 0 and clears house roof", () => {
  const cfg = MACRO_STAGE_CONFIGS.valley_cutaway;
  const chain = ["cutaway-interior", "cutaway-pullout", "macro-midground", "macro-landmark"];

  let prevEnd = evaluateMacroCamera(chain[0], cfg, 1, 3);
  for (let i = 1; i < chain.length; i++) {
    const nextStartTarget = evaluateMacroCamera(chain[i], cfg, 0, 0);
    const nextMidTarget = evaluateMacroCamera(chain[i], cfg, 0.5, 1.5);
    const nextEndTarget = evaluateMacroCamera(chain[i], cfg, 1, 3);

    const glidedAtZero = interpolateCameraGlide(prevEnd, nextStartTarget, 0);
    const jumpPos = Math.hypot(
      glidedAtZero.pos[0] - prevEnd.pos[0],
      glidedAtZero.pos[1] - prevEnd.pos[1],
      glidedAtZero.pos[2] - prevEnd.pos[2]
    );
    const jumpTarget = Math.hypot(
      glidedAtZero.target[0] - prevEnd.target[0],
      glidedAtZero.target[1] - prevEnd.target[1],
      glidedAtZero.target[2] - prevEnd.target[2]
    );
    assert.equal(jumpPos, 0, `Expected zero position jump at start of ${chain[i]}`);
    assert.equal(jumpTarget, 0, `Expected zero target jump at start of ${chain[i]}`);
    assert.equal(glidedAtZero.fov, prevEnd.fov);

    const glidedMid = interpolateCameraGlide(prevEnd, nextMidTarget, 0.5);
    assert.ok(glidedMid.pos.every(Number.isFinite));
    if (chain[i] === "macro-midground") {
      // Must arc well above the y=4.4 house roof ridge while crossing the house zone
      assert.ok(glidedMid.pos[1] > 6.5, `Expected roof-clearance arc y > 6.5, got ${glidedMid.pos[1]}`);
    }

    const glidedEnd = interpolateCameraGlide(prevEnd, nextEndTarget, 1);
    assert.deepEqual(glidedEnd, nextEndTarget);

    prevEnd = glidedEnd;
  }

  // Deep macro return glide (macro-landmark -> cutaway-interior) swoops back within first 40%
  const interiorTarget = evaluateMacroCamera("cutaway-interior", cfg, 0.5, 1.5);
  const returnAtZero = interpolateCameraGlide(prevEnd, interiorTarget, 0);
  assert.deepEqual(returnAtZero.pos, prevEnd.pos);
  assert.deepEqual(returnAtZero.target, prevEnd.target);
  const returnAtForty = interpolateCameraGlide(prevEnd, interiorTarget, 0.4);
  assert.deepEqual(returnAtForty, interiorTarget);
});
