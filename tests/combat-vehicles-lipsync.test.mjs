import test from "node:test";
import assert from "node:assert/strict";
import { validateStoryboard } from "../core/qa/validate.mjs";
import {
  buildCharacter3D,
  animateCharacter3D,
  normalizeHairGlb,
  preloadHairGlb,
  clearHairGlbCache,
} from "../styles/3d-diorama/character3d.js";
import {
  evaluateShotInteractions,
  getVehicleSeatPoint,
} from "../styles/3d-diorama/interactions.js";
import { evaluateCameraRail } from "../styles/3d-diorama/stages.js";
import { evaluateCameraImpactPunch } from "../styles/camera-effects.js";
import { evaluateCameraTransform } from "../styles/shared-2d/engine2d.js";
import { drawCharacter2D } from "../styles/shared-2d/character2d.js";

function makeMockTHREE() {
  class Vector2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x; this.y = y; this.z = z;
    }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
    addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
    addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
    crossVectors(a, b) {
      const ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z;
      this.x = ay * bz - az * by;
      this.y = az * bx - ax * bz;
      this.z = ax * by - ay * bx;
      return this;
    }
    lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
    length() { return Math.sqrt(this.lengthSq()); }
    dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
    negate() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
    normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
    clone() { return new Vector3(this.x, this.y, this.z); }
  }
  class Euler extends Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      super(x, y, z);
      this.order = "XYZ";
    }
  }
  class Object3D {
    constructor() {
      this.name = "";
      this.children = [];
      this.parent = null;
      this.position = new Vector3();
      this.rotation = new Euler();
      this.scale = new Vector3(1, 1, 1);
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
    removeFromParent() {
      if (this.parent) {
        this.parent.children = this.parent.children.filter((c) => c !== this);
        this.parent = null;
      }
    }
    rotateZ(a) { this.rotation.z += a; return this; }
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
    updateMatrixWorld() {}
    clone(recursive = true) {
      const copy = new this.constructor();
      copy.name = this.name;
      copy.position.copy(this.position);
      copy.rotation.copy(this.rotation);
      copy.scale.copy(this.scale);
      copy.visible = this.visible;
      copy.castShadow = this.castShadow;
      copy.receiveShadow = this.receiveShadow;
      copy.isMesh = this.isMesh;
      copy.geometry = this.geometry;
      copy.material = this.material;
      if (recursive) {
        for (const c of this.children) copy.add(c.clone(true));
      }
      return copy;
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
    constructor(halfX = 0.2, halfY = 0.2, halfZ = 0.2) {
      this._bounds = { min: new Vector3(-halfX, -halfY, -halfZ), max: new Vector3(halfX, halfY, halfZ) };
      this.attributes = {
        position: { count: 0, getX: () => 0, getY: () => 0, getZ: () => 0, setX: () => {}, setY: () => {}, setZ: () => {}, setXYZ: () => {} },
      };
    }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    setIndex() { return this; }
    computeVertexNormals() { return this; }
    center() { return this; }
    rotateX() { return this; }
    rotateY() { return this; }
    rotateZ() { return this; }
    translate() { return this; }
    scale() { return this; }
    clone() { return this; }
  }
  class BoxGeometry extends BufferGeometry {
    constructor(w = 1, h = 1, d = 1) { super(w / 2, h / 2, d / 2); }
  }
  class CylinderGeometry extends BufferGeometry {
    constructor(rt = 0.5, rb = 0.5, h = 1) { super(Math.max(rt, rb), h / 2, Math.max(rt, rb)); }
  }
  class SphereGeometry extends BufferGeometry {
    constructor(r = 0.5) { super(r, r, r); }
  }
  class TorusGeometry extends BufferGeometry {
    constructor(r = 0.5, t = 0.1) { super(r + t, r + t, t); }
  }
  class PlaneGeometry extends BufferGeometry {
    constructor(w = 1, h = 1) { super(w / 2, h / 2, 0.01); }
  }
  class Shape {
    moveTo() { return this; }
    lineTo() { return this; }
    quadraticCurveTo() { return this; }
    bezierCurveTo() { return this; }
    absarc() { return this; }
    closePath() { return this; }
  }
  class ShapeGeometry extends BufferGeometry {}
  class ExtrudeGeometry extends BufferGeometry {}
  class LatheGeometry extends BufferGeometry {}
  class Float32BufferAttribute {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; }
  }
  class Box3 {
    constructor() {
      this.min = new Vector3(Infinity, Infinity, Infinity);
      this.max = new Vector3(-Infinity, -Infinity, -Infinity);
    }
    isEmpty() { return this.max.x < this.min.x; }
    setFromObject(root) {
      this.min.set(Infinity, Infinity, Infinity);
      this.max.set(-Infinity, -Infinity, -Infinity);
      const walk = (node, ox, oy, oz, sx, sy, sz) => {
        const nx = ox + node.position.x * sx;
        const ny = oy + node.position.y * sy;
        const nz = oz + node.position.z * sz;
        const nsx = sx * node.scale.x;
        const nsy = sy * node.scale.y;
        const nsz = sz * node.scale.z;
        if (node.isMesh && node.geometry?._bounds) {
          const b = node.geometry._bounds;
          const x0 = nx + b.min.x * nsx, x1 = nx + b.max.x * nsx;
          const y0 = ny + b.min.y * nsy, y1 = ny + b.max.y * nsy;
          const z0 = nz + b.min.z * nsz, z1 = nz + b.max.z * nsz;
          this.min.x = Math.min(this.min.x, x0, x1);
          this.max.x = Math.max(this.max.x, x0, x1);
          this.min.y = Math.min(this.min.y, y0, y1);
          this.max.y = Math.max(this.max.y, y0, y1);
          this.min.z = Math.min(this.min.z, z0, z1);
          this.max.z = Math.max(this.max.z, z0, z1);
        }
        for (const c of node.children) walk(c, nx, ny, nz, nsx, nsy, nsz);
      };
      walk(root, 0, 0, 0, 1, 1, 1);
      return this;
    }
    getSize(out) { return out.set(this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z); }
    getCenter(out) { return out.set((this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, (this.min.z + this.max.z) / 2); }
  }
  class Color {
    constructor(v) { this.v = v; }
    offsetHSL() { return this; }
    getHexString() { return "443322"; }
  }
  class Material {
    constructor(opts = {}) { Object.assign(this, opts); }
  }
  class PointLight extends Object3D {}

  return {
    Vector2,
    Vector3,
    Group,
    Mesh,
    BufferGeometry,
    BoxGeometry,
    CylinderGeometry,
    SphereGeometry,
    TorusGeometry,
    PlaneGeometry,
    Shape,
    ShapeGeometry,
    ExtrudeGeometry,
    LatheGeometry,
    Float32BufferAttribute,
    Box3,
    Color,
    MeshStandardMaterial: Material,
    MeshBasicMaterial: Material,
    PointLight,
    DoubleSide: 2,
  };
}

function makeMinimalStoryboard(style, overrides = {}) {
  return {
    meta: { title: "Feature Test", fps: 30, width: 1080, height: 1920 },
    style,
    mood: style === "3d-diorama" ? "tense" : "dread",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: {
      hero: { character: "char_ton" },
      rival: { character: "char_ploy" },
    },
    shots: [
      {
        id: "s1",
        key: "s1",
        scene: "isaan_road",
        t: "ทดสอบฟีเจอร์ใหม่",
        say: "ทดสอบฟีเจอร์ใหม่",
        actors: [{ cast: "hero", pose: "idle", at: "center" }],
        ...overrides.shot,
      },
    ],
    ...overrides.root,
  };
}

function makeMockCanvasCtx() {
  const calls = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  return {
    calls,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: (...a) => calls.push(["arc", ...a]),
    ellipse: (...a) => calls.push(["ellipse", ...a]),
    rect: noop,
    roundRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
  };
}

test("1. Real voice lip-sync: 3D animateCharacter3D responds to speechAmp and falls back to sine wave", () => {
  const THREE = makeMockTHREE();
  const char = buildCharacter3D(THREE, undefined, { pose: "idle" });
  const rig = char.userData.rig;

  animateCharacter3D(char, "idle", 0.5, { talking: true, speechAmp: 0.0 });
  const quietHeight = rig.mouth.scale.y;
  const quietOval = rig.mouth.children[1].visible;

  animateCharacter3D(char, "idle", 0.5, { talking: true, speechAmp: 0.95 });
  const loudHeight = rig.mouth.scale.y;
  const loudOval = rig.mouth.children[1].visible;

  assert.equal(quietOval, false, "Quiet speechAmp=0.0 should keep closed smile mouth");
  assert.equal(loudOval, true, "Loud speechAmp=0.95 should switch to open oval mouth");
  assert.ok(loudHeight > quietHeight + 0.4, `Expected loudHeight (${loudHeight}) > quietHeight (${quietHeight})`);

  // Fallback to sine wave when speechAmp is omitted
  animateCharacter3D(char, "idle", 0.12, { talking: true });
  const fallbackHeightA = rig.mouth.scale.y;
  animateCharacter3D(char, "idle", 0.36, { talking: true });
  const fallbackHeightB = rig.mouth.scale.y;
  assert.notEqual(fallbackHeightA, fallbackHeightB, "Fallback sine wave should animate mouth across time");
});

test("1b. Real voice lip-sync: 2D drawCharacter2D responds to speechAmp and falls back cleanly", () => {
  const ctxQuiet = makeMockCanvasCtx();
  drawCharacter2D(ctxQuiet, null, { talking: true, speechAmp: 0.0, t: 0.5, seed: 1 });
  const quietEllipses = ctxQuiet.calls.filter(([op]) => op === "ellipse");

  const ctxLoud = makeMockCanvasCtx();
  drawCharacter2D(ctxLoud, null, { talking: true, speechAmp: 0.95, t: 0.5, seed: 1 });
  const loudEllipses = ctxLoud.calls.filter(([op]) => op === "ellipse");

  assert.ok(
    loudEllipses.length > quietEllipses.length,
    `Expected more mouth ellipses when speechAmp=0.95 (${loudEllipses.length}) vs 0.0 (${quietEllipses.length})`
  );

  const ctxFallback = makeMockCanvasCtx();
  const box = drawCharacter2D(ctxFallback, null, { talking: true, t: 0.5, seed: 1 });
  assert.ok(box.w > 0 && box.h > 0);
});

test("2. GLB hair loader: normalizes to R15 head, caches by URL, and falls back to procedural hair", async () => {
  const THREE = makeMockTHREE();
  clearHairGlbCache();

  // Arbitrarily huge offset raw mesh
  const raw = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(10, 8, 10),
    new THREE.MeshStandardMaterial({ color: 0x332211 })
  );
  mesh.position.set(12, 25, -7);
  raw.add(mesh);

  const normalized = normalizeHairGlb(THREE, raw);
  normalized.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(normalized);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  assert.ok(Math.abs(size.x - 0.48) < 0.02, `Expected normalized width ~0.48, got ${size.x}`);
  assert.ok(Math.abs(center.x) < 0.01 && Math.abs(center.z) < 0.01, "Expected hair centered on X/Z");
  assert.ok(Math.abs(box.max.y - 0.255) < 0.02, `Expected hair crown near y=0.255, got ${box.max.y}`);
  assert.equal(normalized.children[0].children[0].castShadow, true);

  let loadCalls = 0;
  class MockGLTFLoader {
    async loadAsync(url) {
      loadCalls++;
      if (url.includes("missing")) throw new Error("404");
      return { scene: raw };
    }
  }

  const first = await preloadHairGlb(THREE, MockGLTFLoader, "assets/hair/hero.glb", { baseDir: "http://127.0.0.1/project" });
  const second = await preloadHairGlb(THREE, MockGLTFLoader, "assets/hair/hero.glb", { baseDir: "http://127.0.0.1/project" });
  assert.ok(first && second === first, "Expected cached template returned on second preload");
  assert.equal(loadCalls, 1, "Expected GLTFLoader invoked once due to caching");

  const charWithGlb = buildCharacter3D(THREE, { hair: { style: "short", color: "#111111", glb: "assets/hair/hero.glb" } });
  assert.ok(charWithGlb.userData.rig.head.getObjectByName("hair-glb"), "Expected hair-glb mounted on head");

  const missing = await preloadHairGlb(THREE, MockGLTFLoader, "assets/hair/missing.glb");
  assert.equal(missing, null);
  const charFallback = buildCharacter3D(THREE, { hair: { style: "spiky", color: "#111111", glb: "assets/hair/missing.glb" } });
  assert.equal(charFallback.userData.rig.head.getObjectByName("hair-glb"), undefined);
  assert.ok(charFallback.userData.rig.head.children.length > 6, "Expected procedural hair meshes on fallback");

  const okSb = makeMinimalStoryboard("3d-diorama", {
    root: { cast: { hero: { character: "char_ton", hair: { style: "short", glb: "assets/hair/hero.glb" } } } },
  });
  assert.equal(validateStoryboard(okSb).ok, true);

  const badSb = makeMinimalStoryboard("3d-diorama", {
    root: { cast: { hero: { character: "char_ton", hair: { style: "short", glb: "" } } } },
  });
  assert.equal(validateStoryboard(badSb).ok, false);

  clearHairGlbCache();
});

test("3. Knockback / fall_down & vehicle riding (ride_moto, drive_car): validation, 3D kinematics & vehicle sync", () => {
  const THREE = makeMockTHREE();
  for (const style of ["3d-diorama", "2d-sketch", "2d-atmos"]) {
    for (const act of ["knockback", "fall_down", "ride_moto", "drive_car"]) {
      const sb = makeMinimalStoryboard(style, {
        shot: {
          props: [
            { id: "moto1", type: "dek_waen_moto", at: "center" },
            { id: "car1", type: "civic_car", at: "right" },
            { id: "pickup1", type: "racing_pickup", at: "left" },
          ],
          actors: [
            {
              cast: "hero",
              pose: act,
              action: act,
              target: act === "ride_moto" ? "moto1" : act === "drive_car" ? "car1" : "rival",
              at: "center",
            },
            { cast: "rival", pose: "idle", at: "left" },
          ],
        },
      });
      const res = validateStoryboard(sb);
      assert.equal(res.ok, true, `Expected valid ${act} in ${style}, got: ${res.errors.join("; ")}`);
    }

    const badVeh = makeMinimalStoryboard(style, {
      shot: {
        props: [{ id: "chair1", type: "chair", at: "center" }],
        actors: [{ cast: "hero", action: "ride_moto", target: "chair1", at: "center" }],
      },
    });
    assert.equal(validateStoryboard(badVeh).ok, false, `Expected invalid ride_moto target chair in ${style}`);
  }

  const propPlacements = new Map();
  const actorBase = new Map([
    ["ton", { x: -0.6, y: 0, z: 0.4, rotationY: 0, scale: 1, height: 1, actor: { id: "ton", cast: "hero", action: "cast_spell", target: "ploy" } }],
    ["ploy", { x: 0.6, y: 0, z: 0.4, rotationY: 0, scale: 1, height: 1, actor: { id: "ploy", cast: "rival", action: "knockback", target: "ton", actionStart: 0.4, actionEnd: 0.85 } }],
  ]);
  const shot = { id: "kb" };
  const early = evaluateShotInteractions(shot, propPlacements, actorBase, 0.2);
  const late = evaluateShotInteractions(shot, propPlacements, actorBase, 0.95);
  assert.ok(late.actorStates.get("ploy").x > early.actorStates.get("ploy").x + 0.6, "Knockback should push ploy away from ton (+X)");
  assert.equal(late.actorStates.get("ploy").pose, "knockback", "Fallen pose should persist after knockback ends");

  const kbChar = buildCharacter3D(THREE, undefined, { pose: "idle", hold: "coffee_cup" });
  animateCharacter3D(kbChar, "idle", 0.5, { action: "drop_spill", progress: 0.08 });
  assert.equal(kbChar.userData.rig.heldProp.visible, true, "Cup should still be visible in hand before release");
  animateCharacter3D(kbChar, "idle", 0.5, { action: "drop_spill", progress: 0.3 });
  assert.equal(kbChar.userData.rig.heldProp.visible, false, "Cup must hide from hand once dropped");
  animateCharacter3D(kbChar, "idle", 0.5, { action: "throw_at", progress: 0.2 });
  assert.equal(kbChar.userData.rig.heldProp.visible, true, "Thrown prop visible during wind-up");
  animateCharacter3D(kbChar, "idle", 0.5, { action: "throw_at", progress: 0.5 });
  assert.equal(kbChar.userData.rig.heldProp.visible, false, "Thrown prop must hide from hand after release");

  animateCharacter3D(kbChar, "knockback", 0.5, { action: "knockback", progress: 0.85 });
  assert.ok(kbChar.userData.rig.scaleRoot.rotation.x < -1.2, "Knockback should pitch character backward onto back");
  assert.ok(kbChar.userData.rig.hips.position.y < 0.3, "Knockback should lower hips to floor");

  for (const [action, propType] of [
    ["ride_moto", "dek_waen_moto"],
    ["drive_car", "civic_car"],
    ["drive_car", "racing_pickup"],
  ]) {
    const vProps = new Map([
      ["veh1", { x: -1.8, y: 0, z: 0.5, rotationY: Math.PI / 2, scale: 1, rendererType: propType }],
    ]);
    const vActors = new Map([
      [
        "driver",
        {
          x: 0,
          y: 0,
          z: 0,
          rotationY: 0,
          scale: 1,
          height: 1,
          actor: { id: "driver", cast: "hero", action, target: "veh1", from: [-1.8, 0.5], to: [1.8, 0.5] },
        },
      ],
    ]);
    const startSolved = evaluateShotInteractions({ id: "veh" }, vProps, vActors, 0.0);
    const midSolved = evaluateShotInteractions({ id: "veh" }, vProps, vActors, 0.5);
    const endSolved = evaluateShotInteractions({ id: "veh" }, vProps, vActors, 1.0);

    const vStart = startSolved.propStates.get("veh1");
    const vMid = midSolved.propStates.get("veh1");
    const vEnd = endSolved.propStates.get("veh1");
    assert.ok(vStart && vMid && vEnd, `Expected propStates for ${propType}`);
    assert.ok(vEnd.x > vMid.x && vMid.x > vStart.x, `Expected ${propType} to travel from -1.8 to +1.8`);
    assert.ok(vEnd.wheelSpin > 5, `Expected spinning wheels on ${propType}, got ${vEnd.wheelSpin}`);

    const seatMid = getVehicleSeatPoint({ ...vProps.get("veh1"), ...vMid }, propType, "center");
    const aMid = midSolved.actorStates.get("driver");
    assert.ok(Math.hypot(aMid.x - seatMid.x, aMid.z - seatMid.z) < 1e-4, `Driver must stay locked to ${propType} seat`);
    assert.equal(aMid.ridingVehicle, "veh1");
  }
});

test("4. Dynamic Camera Impact Punch: active in [0.40..0.72] for sword_clash & cast_spell, zero outside", () => {
  for (const act of ["sword_clash", "cast_spell"]) {
    assert.equal(evaluateCameraImpactPunch([{ action: act, u: 0.35 }], 1.0).active, false);
    assert.equal(evaluateCameraImpactPunch([{ action: act, u: 0.75 }], 1.0).active, false);
    const hit = evaluateCameraImpactPunch([{ action: act, u: 0.46 }], 1.0);
    assert.equal(hit.active, true, `Expected active punch for ${act} at u=0.46`);
    assert.ok(hit.strength > 0.3 && hit.zoom > 0.3);
  }
  assert.equal(evaluateCameraImpactPunch([{ action: "walk", u: 0.5 }], 1.0).active, false);

  const rail = { basePos: [0, 1.55, 7], baseTarget: [0, 1, 0] };
  const base3d = evaluateCameraRail("static", rail, 0.46, 1.0);
  const punched3d = evaluateCameraRail("static", rail, 0.46, 1.0, {
    impactActions: [{ action: "sword_clash", u: 0.46 }],
  });
  const after3d = evaluateCameraRail("static", rail, 0.80, 1.0, {
    impactActions: [{ action: "sword_clash", u: 0.80 }],
  });
  assert.ok(punched3d.position[2] < base3d.position[2] - 0.03, "3D impact punch should push camera forward slightly");
  assert.deepEqual(after3d, base3d, "3D camera should return cleanly to baseline outside [0.40..0.72]");

  const base2d = evaluateCameraTransform("static", 0.46, 1.0);
  const punched2d = evaluateCameraTransform("static", 0.46, 1.0, {
    impactActions: [{ action: "cast_spell", u: 0.46 }],
  });
  const after2d = evaluateCameraTransform("static", 0.80, 1.0, {
    impactActions: [{ action: "cast_spell", u: 0.80 }],
  });
  assert.ok(punched2d.scale > base2d.scale + 0.005, "2D impact punch should zoom in subtly to cover shake");
  assert.ok(Math.hypot(punched2d.tx, punched2d.ty) > 0.5, "2D impact punch should apply subtle offset");
  assert.deepEqual(after2d, base2d, "2D camera should return cleanly to baseline outside [0.40..0.72]");
});
