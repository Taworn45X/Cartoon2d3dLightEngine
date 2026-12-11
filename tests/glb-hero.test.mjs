import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateFourBeatMotion,
  applyFourBeatMotion,
  updateGlbAnimation,
  preloadPropGlb,
  getCachedPropGlb,
  clearPropGlbCache,
} from "../styles/2din3dland/glbProps.js";
import {
  VALID_MECHANISM_TYPES,
  getMechanismFootprint,
  getMechanismSockets,
  buildExplainerMechanism,
  updateExplainerMechanism,
} from "../styles/3d-diorama/explainer-props.js";

function makeMockTHREE() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  }
  class Euler extends Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      super(x, y, z);
      this.order = "XYZ";
    }
  }
  class Layers {
    constructor() { this.mask = 1; }
    set(ch) { this.mask = (1 << ch) >>> 0; }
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
    updateMatrixWorld() {}
    clone() {
      const copy = new this.constructor();
      copy.name = this.name;
      copy.position.copy(this.position);
      copy.rotation.copy(this.rotation);
      copy.scale.copy(this.scale);
      copy.visible = this.visible;
      copy.userData = { ...this.userData };
      for (const c of this.children) copy.add(c.clone(true));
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
  class BoxGeometry {}
  class CylinderGeometry {}
  class SphereGeometry {}
  class MeshStandardMaterial {
    constructor(opts = {}) { Object.assign(this, opts); }
  }
  class Box3 {
    constructor() {
      this.min = new Vector3(0, 0, 0);
      this.max = new Vector3(0.4, 2.0, 0.2);
      this._empty = false;
    }
    setFromObject() {
      this._empty = false;
      return this;
    }
    isEmpty() { return this._empty; }
    getSize(out) { return out.set(0.4, 2.0, 0.2); }
    getCenter(out) { return out.set(0, 1.0, 0); }
  }
  class AnimationMixer {
    constructor(root) {
      this.root = root;
      this.lastSetTime = null;
      this.actions = [];
    }
    clipAction(clip) {
      const act = {
        clip,
        played: false,
        stopped: false,
        reset() { return this; },
        play() { this.played = true; return this; },
        stop() { this.stopped = true; },
      };
      this.actions.push(act);
      return act;
    }
    setTime(sec) {
      this.lastSetTime = sec;
      this.root.userData._mixerTime = sec;
    }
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
    SphereGeometry,
    MeshStandardMaterial,
    Box3,
    AnimationMixer,
  };
}

test("evaluateFourBeatMotion drives all 6 motions with 4-beat peak in Impact/Hold (0.45..0.65)", () => {
  const zero = evaluateFourBeatMotion("none", 0.55);
  assert.deepEqual(zero, { dx: 0, dy: 0, dz: 0, rx: 0, ry: 0, rz: 0, impactPulse: 0 });

  for (const motion of ["chop", "spin", "bob", "press", "open_lid", "tilt_pour"]) {
    const rest = evaluateFourBeatMotion(motion, 0);
    const ant = evaluateFourBeatMotion(motion, 0.2);
    const strike = evaluateFourBeatMotion(motion, 0.35);
    const impact = evaluateFourBeatMotion(motion, 0.55);
    const follow = evaluateFourBeatMotion(motion, 0.9);

    assert.equal(rest.impactPulse, 0, `${motion}: rest impactPulse must be 0`);
    assert.equal(ant.impactPulse, 0, `${motion}: anticipation impactPulse must be 0`);
    assert.equal(strike.impactPulse, 0, `${motion}: strike impactPulse must be 0`);
    assert.ok(impact.impactPulse > 0.95, `${motion}: expected impactPulse peak at 0.55, got ${impact.impactPulse}`);
    assert.equal(follow.impactPulse, 0, `${motion}: follow-through impactPulse must be 0`);

    const antMag = Math.hypot(ant.dx, ant.dy, ant.dz, ant.rx, ant.ry, ant.rz);
    const impMag = Math.hypot(impact.dx, impact.dy, impact.dz, impact.rx, impact.ry, impact.rz);
    assert.ok(antMag > 0.01, `${motion}: anticipation must produce motion`);
    assert.ok(impMag > 0.05, `${motion}: impact must produce motion`);
    assert.deepEqual(evaluateFourBeatMotion(motion, 0.55), impact, `${motion}: must be deterministic`);
  }

  // Chop lifts during anticipation (dy > 0, rx < 0) and strikes down at impact (rx > 0, dy < 0)
  const chopAnt = evaluateFourBeatMotion("chop", 0.2);
  const chopImp = evaluateFourBeatMotion("chop", 0.55);
  assert.ok(chopAnt.dy > 0 && chopAnt.rx < 0);
  assert.ok(chopImp.dy < 0 && chopImp.rx > 0.4);
});

test("applyFourBeatMotion is seek-deterministic without drift and updateGlbAnimation scrubs AnimationMixer", () => {
  const THREE = makeMockTHREE();
  const grp = new THREE.Group();
  grp.position.set(1, 2, 3);
  grp.rotation.set(0.1, 0.2, 0.3);

  const m1 = applyFourBeatMotion(grp, "chop", 0.55, 1.2);
  applyFourBeatMotion(grp, "chop", 0.2, 0.4);
  const m2 = applyFourBeatMotion(grp, "chop", 0.55, 1.2);
  assert.deepEqual(m1, m2);
  assert.ok(Math.abs(grp.position.y - (2 + m1.dy)) < 1e-6);
  assert.ok(Math.abs(grp.rotation.x - (0.1 + m1.rx)) < 1e-6);

  // Embedded GLB clip scrubbing
  const clipA = { name: "slice", duration: 2.0 };
  const clipB = { name: "idle", duration: 1.5 };
  grp.userData.animations = [clipA, clipB];
  assert.equal(updateGlbAnimation(grp, THREE, 2.75, "slice"), true);
  assert.equal(grp.userData._glbMixer.lastSetTime, 0.75);
  assert.equal(updateGlbAnimation(grp, THREE, 2.0, "idle"), true);
  assert.equal(grp.userData._glbMixer.lastSetTime, 0.5);
  assert.equal(grp.userData._glbMixer.actions[0].stopped, true);
});

test("preloadPropGlb preserves gltf.animations on cached & cloned groups and glb_hero integrates cleanly", async () => {
  clearPropGlbCache();
  const THREE = makeMockTHREE();
  const clip = { name: "chop_clip", duration: 1.2 };
  class MockGLTFLoader {
    async loadAsync() {
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh({}, new THREE.MeshStandardMaterial()));
      return { scene, animations: [clip] };
    }
  }

  try {
    assert.ok(VALID_MECHANISM_TYPES.includes("glb_hero"));

    // Fallback path when GLB is not cached
    const missingSpec = { id: "hero_missing", type: "glb_hero", glb: "assets/glb/props/missing.glb", pos: [0.5, 0, 0.2], motion: "bob", targetHeight: 0.9 };
    const fp = getMechanismFootprint(missingSpec);
    assert.equal(fp.x, 0.5);
    assert.equal(fp.maxY, 0.9);
    const socks = getMechanismSockets(missingSpec);
    assert.deepEqual(socks.top, [0.5, 0.9, 0.2]);
    assert.deepEqual(socks.center, [0.5, 0.45, 0.2]);

    const fallbackGroup = buildExplainerMechanism(THREE, missingSpec);
    assert.equal(fallbackGroup.userData.glbSource, "procedural-fallback");
    updateExplainerMechanism(fallbackGroup, missingSpec, 0.55, 1.5);
    assert.ok(fallbackGroup.userData.fourBeat.impactPulse > 0.95);

    // Real preloaded GLB path with animation clip preservation
    const url = "assets/glb/props/chef_knife.glb";
    const cached = await preloadPropGlb(THREE, MockGLTFLoader, url, { ink: false });
    assert.ok(cached);
    assert.equal(cached.userData.animations.length, 1);
    assert.equal(cached.userData.animations[0].name, "chop_clip");

    const cloned = getCachedPropGlb(url);
    assert.ok(cloned);
    assert.equal(cloned.userData.animations.length, 1);
    assert.equal(cloned.userData.animations[0].name, "chop_clip");

    const heroSpec = { id: "knife1", type: "glb_hero", glb: url, motion: "chop", clip: "chop_clip", pos: [0, 0, 0], targetHeight: 0.8 };
    const heroGroup = buildExplainerMechanism(THREE, heroSpec);
    assert.equal(heroGroup.userData.glbSource, "glb");
    updateExplainerMechanism(heroGroup, heroSpec, 0.55, 1.8);
    assert.ok(heroGroup.userData.fourBeat.rx > 0.4);
    assert.equal(heroGroup.userData.glbAnimationActive, true);
    assert.ok(Math.abs(heroGroup.userData.parts.glbModel.userData._mixerTime - 0.6) < 1e-6);
  } finally {
    clearPropGlbCache();
  }
});
