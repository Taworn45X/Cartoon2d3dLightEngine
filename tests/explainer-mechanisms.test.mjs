import test from "node:test";
import assert from "node:assert/strict";
import { NOINK_LAYER } from "../styles/3d-diorama/stages.js";
import {
  evaluatePopInScale,
  evaluateRotatorAngle,
  evaluateBulbIntensity,
  evaluateSwitchClosedFactor,
  getMechanismFootprint,
  getMechanismSockets,
  resolveShotMechanisms,
  buildExplainerMechanism,
  updateExplainerMechanism,
} from "../styles/3d-diorama/explainer-props.js";

function makeMockTHREE({ withSprites = false } = {}) {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    clone() { return new Vector3(this.x, this.y, this.z); }
  }
  class Euler extends Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      super(x, y, z);
      this.order = "XYZ";
    }
  }
  class Layers {
    constructor() { this.mask = 1; }
    set(channel) { this.mask = (1 << channel) >>> 0; }
    enable(channel) { this.mask = (this.mask | (1 << channel)) >>> 0; }
    isEnabled(channel) { return (this.mask & (1 << channel)) !== 0; }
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
    constructor(kind = "buffer") { this.kind = kind; }
  }
  class BoxGeometry extends BufferGeometry { constructor(...args) { super("box"); this.args = args; } }
  class CylinderGeometry extends BufferGeometry { constructor(...args) { super("cylinder"); this.args = args; } }
  class SphereGeometry extends BufferGeometry { constructor(...args) { super("sphere"); this.args = args; } }
  class TorusGeometry extends BufferGeometry { constructor(...args) { super("torus"); this.args = args; } }
  class TubeGeometry extends BufferGeometry { constructor(...args) { super("tube"); this.args = args; } }

  class CatmullRomCurve3 {
    constructor(points = []) {
      this.points = points;
    }
    getPointAt(u, target = new Vector3()) {
      const clamped = Math.max(0, Math.min(1, u));
      if (this.points.length === 0) return target.set(0, 0, 0);
      if (this.points.length === 1) return target.copy(this.points[0]);
      const scaled = clamped * (this.points.length - 1);
      const idx = Math.min(this.points.length - 2, Math.floor(scaled));
      const frac = scaled - idx;
      const a = this.points[idx];
      const b = this.points[idx + 1];
      return target.set(
        a.x + (b.x - a.x) * frac,
        a.y + (b.y - a.y) * frac,
        a.z + (b.z - a.z) * frac
      );
    }
  }

  class Color {
    constructor(v = 0xffffff) { this.value = v; this.scalar = 1; }
    set(v) { this.value = v; this.scalar = 1; return this; }
    setHex(v) { this.value = v; this.scalar = 1; return this; }
    multiplyScalar(s) { this.scalar *= s; return this; }
  }

  class MeshStandardMaterial {
    constructor(opts = {}) {
      this.isMeshStandardMaterial = true;
      Object.assign(this, opts);
      this.color = new Color(opts.color ?? 0xffffff);
      this.emissive = new Color(opts.emissive ?? 0x000000);
      this.emissiveIntensity = opts.emissiveIntensity ?? 0;
    }
  }

  class SpriteMaterial {
    constructor(opts = {}) {
      this.isSpriteMaterial = true;
      Object.assign(this, opts);
      this.color = new Color(opts.color ?? 0xffffff);
    }
  }

  class Sprite extends Object3D {
    constructor(material = null) {
      super();
      this.isSprite = true;
      this.material = material;
    }
  }

  class CanvasTexture {
    constructor(canvas) {
      this.canvas = canvas;
      this.isCanvasTexture = true;
      this.needsUpdate = false;
    }
  }

  class PointLight extends Object3D {
    constructor(color = 0xffffff, intensity = 1, distance = 0, decay = 2) {
      super();
      this.isLight = true;
      this.color = new Color(color);
      this.intensity = intensity;
      this.distance = distance;
      this.decay = decay;
    }
  }

  const base = {
    Vector3,
    Euler,
    Layers,
    Object3D,
    Group,
    Mesh,
    BufferGeometry,
    BoxGeometry,
    CylinderGeometry,
    SphereGeometry,
    TorusGeometry,
    TubeGeometry,
    CatmullRomCurve3,
    Color,
    MeshStandardMaterial,
    PointLight,
    AdditiveBlending: 2,
    SRGBColorSpace: "srgb",
  };
  if (withSprites) {
    base.Sprite = Sprite;
    base.SpriteMaterial = SpriteMaterial;
    base.CanvasTexture = CanvasTexture;
  }
  return base;
}

function collectNodes(root, predicate) {
  const out = [];
  root.traverse((n) => {
    if (predicate(n)) out.push(n);
  });
  return out;
}

test("evaluatePopInScale is deterministic with 0 before start, overshoot > 1, and settles to 1", () => {
  assert.equal(evaluatePopInScale(0.05, 0.1, 0.4), 0);
  const mid = evaluatePopInScale(0.25, 0.1, 0.4);
  assert.ok(mid > 1.0, `Expected overshoot > 1.0 mid-pop, got ${mid}`);
  assert.equal(evaluatePopInScale(0.4, 0.1, 0.4), 1);
  assert.equal(evaluatePopInScale(0.95, 0.1, 0.4), 1);
  assert.equal(evaluatePopInScale(0.25, 0.1, 0.4), mid);
  assert.equal(evaluatePopInScale(0.5, 0.5, 0.5), 1);
  assert.equal(evaluatePopInScale(0.49, 0.5, 0.5), 0);
});

test("evaluateRotatorAngle integrates constant and ramped RPM deterministically", () => {
  assert.equal(evaluateRotatorAngle(0, 60, 60, 1), 0);
  const oneRev = evaluateRotatorAngle(1, 60, 60, 1);
  assert.ok(Math.abs(oneRev - Math.PI * 2) < 1e-5, `Expected 2*PI, got ${oneRev}`);

  // Linear ramp 0 -> 120 RPM over 2s has avg 60 RPM -> 2 full revolutions = 4*PI
  const ramped = evaluateRotatorAngle(1, 0, 120, 2);
  assert.ok(Math.abs(ramped - Math.PI * 4) < 1e-5, `Expected 4*PI, got ${ramped}`);

  const a1 = evaluateRotatorAngle(0.25, 30, 90, 3);
  const a2 = evaluateRotatorAngle(0.75, 30, 90, 3);
  assert.ok(a2 > a1, "Angle must increase monotonically with progress");
  assert.equal(evaluateRotatorAngle(0.75, 30, 90, 3), a2);
});

test("evaluateBulbIntensity supports off, steady, blink, and blow states", () => {
  assert.equal(evaluateBulbIntensity("off", 0.5, 1.2, 2), 0);
  assert.equal(evaluateBulbIntensity("steady", 0.5, 1.2, 2), 1);

  const peak = evaluateBulbIntensity("blink", 0.5, 0, 2);
  const trough = evaluateBulbIntensity("blink", 0.5, 0.25, 2);
  assert.equal(peak, 1);
  assert.equal(trough, 0);

  const surge = evaluateBulbIntensity("blow", 0.5, 1.5, 2);
  const blown = evaluateBulbIntensity("blow", 0.9, 2.7, 2);
  assert.ok(surge > 1.5, `Expected blow surge > 1.5, got ${surge}`);
  assert.equal(blown, 0);
});

test("evaluateSwitchClosedFactor handles closedAt and openAt windows", () => {
  assert.equal(evaluateSwitchClosedFactor(0.1, 0.4, 0.8), 0);
  assert.equal(evaluateSwitchClosedFactor(0.6, 0.4, 0.8), 1);
  assert.equal(evaluateSwitchClosedFactor(0.95, 0.4, 0.8), 0);
});

test("getMechanismFootprint returns exact spatial footprints for all 6 mechanism types", () => {
  const rot = getMechanismFootprint({ type: "rotator", pos: [1, 0, -0.5], scale: 1 });
  assert.deepEqual(rot, { x: 1, y: 0, z: -0.5, halfW: 0.62, halfD: 0.35, minY: 0, maxY: 1.38, isFloorStanding: true });

  const xfmr = getMechanismFootprint({ type: "transformer_core", pos: [0, 0, 0], scale: 1.5 });
  assert.equal(xfmr.isFloorStanding, true);
  assert.equal(xfmr.halfW, 0.87);
  assert.equal(xfmr.halfD, 0.48);

  const bulb = getMechanismFootprint({ type: "bulb", pos: [0, 2.75, 0.2], cordLength: 0.45 });
  assert.equal(bulb.isFloorStanding, false);
  assert.equal(bulb.maxY, 2.75);
  assert.ok(Math.abs(bulb.minY - (2.75 - 0.79)) < 1e-4);

  const sw = getMechanismFootprint({ type: "switch_cutaway", pos: [-0.8, 0, 0.1] });
  assert.equal(sw.isFloorStanding, true);
  assert.equal(sw.halfW, 0.43);

  const brk = getMechanismFootprint({ type: "breaker_box", pos: [0.8, 0, 0.1] });
  assert.equal(brk.isFloorStanding, true);
  assert.equal(brk.halfW, 0.42);

  const wire = getMechanismFootprint({
    type: "energy_wire",
    points: [[-1, 0.5, 0], [1, 1.5, 0.4]],
    radius: 0.05,
  });
  assert.equal(wire.isFloorStanding, false);
  assert.equal(wire.x, 0);
  assert.equal(wire.y, 1);
  assert.ok(Math.abs(wire.halfW - 1.05) < 1e-4);
  assert.ok(Math.abs(wire.minY - 0.45) < 1e-4);
  assert.ok(Math.abs(wire.maxY - 1.55) < 1e-4);
});

test("rotator builds stand, red/blue rim, spokes, hub, crank, attachments and animates staggered popIn + spin", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "gen-rotator",
    type: "rotator",
    pos: [0.5, 0, -0.3],
    rpm: 30,
    rpmTo: 120,
    durationSec: 3,
    spokes: 6,
    attachments: ["magnet", "coil", "blade"],
    popInRange: [0.1, 0.5],
  };

  const group = buildExplainerMechanism(THREE, spec);
  assert.equal(group.name, "mechanism-gen-rotator");
  assert.ok(group.getObjectByName("rotator-stand"));
  assert.ok(group.getObjectByName("rim-red"));
  assert.ok(group.getObjectByName("rim-blue"));
  assert.ok(group.getObjectByName("rotator-spokes"));
  assert.ok(group.getObjectByName("rotator-hub"));
  assert.ok(group.getObjectByName("rotator-crank"));
  assert.ok(group.getObjectByName("rotator-attachments"));

  const noInkNodes = collectNodes(group, (n) => n.layers.isEnabled(NOINK_LAYER));
  assert.ok(noInkNodes.length >= 1, "Coil glow cores should be placed on NOINK_LAYER");
  for (const n of noInkNodes) {
    assert.equal(n.userData.noInk, true);
    assert.ok(n.material.emissiveIntensity >= 1.6);
  }

  // Before popIn starts -> hidden
  updateExplainerMechanism(group, spec, 0.02, 0.06);
  assert.equal(group.visible, false);

  // Mid popIn -> stand visible while attachments are still popping in / hidden
  updateExplainerMechanism(group, spec, 0.22, 0.66);
  assert.equal(group.getObjectByName("rotator-stand").visible, true);

  // Settled & spinning
  updateExplainerMechanism(group, spec, 0.8, 2.4);
  assert.equal(group.visible, true);
  assert.equal(group.getObjectByName("rotator-attachments").visible, true);
  const expectedAngle = evaluateRotatorAngle(0.8, 30, 120, 3);
  const pivot = group.getObjectByName("rotator-pivot");
  assert.ok(Math.abs(pivot.rotation.z + expectedAngle) < 1e-5);
});

test("energy_wire builds CatmullRomCurve3 + TubeGeometry and animates HDR NOINK_LAYER pulse beads across modes", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "main-wire",
    type: "energy_wire",
    points: [[-1, 0.5, 0], [0, 0.8, 0.2], [1, 0.5, 0]],
    radius: 0.03,
    pulseCount: 5,
    speed: 0.9,
    mode: "high_voltage",
    cutGap: 0.15,
  };

  const group = buildExplainerMechanism(THREE, spec);
  const tube = group.getObjectByName("wire-tube");
  assert.ok(tube, "Expected TubeGeometry mesh wire-tube");
  assert.equal(tube.geometry.kind, "tube");
  assert.ok(tube.material.emissiveIntensity >= 1.6, "Wire HDR core should emit >= 1.6");

  const sheath = group.getObjectByName("wire-glow-sheath");
  assert.ok(sheath, "Expected translucent NOINK_LAYER glow sheath");
  assert.ok(sheath.layers.isEnabled(NOINK_LAYER));
  assert.equal(sheath.userData.noInk, true);
  assert.ok(sheath.material.emissiveIntensity >= 1.6);

  const pulses = collectNodes(group, (n) => n.name.startsWith("wire-pulse-"));
  assert.equal(pulses.length, 5);
  for (const pNode of pulses) {
    assert.ok(pNode.layers.isEnabled(NOINK_LAYER));
    assert.equal(pNode.userData.noInk, true);
    for (const child of pNode.children) {
      assert.ok(child.layers.isEnabled(NOINK_LAYER));
      assert.ok(child.material.emissiveIntensity >= 1.6);
    }
  }

  updateExplainerMechanism(group, spec, 0.2, 0.1);
  const posA = pulses[0].position.clone();
  updateExplainerMechanism(group, spec, 0.5, 0.5);
  const posB = pulses[0].position.clone();
  assert.notDeepEqual([posA.x, posA.y, posA.z], [posB.x, posB.y, posB.z]);

  // Overheat mode pulses wire HDR emissive >= 1.6
  updateExplainerMechanism(group, { ...spec, mode: "overheat" }, 0.6, 1.0);
  assert.ok(tube.material.emissiveIntensity >= 1.6);

  // Off mode hides pulse beads and glow sheath
  updateExplainerMechanism(group, { ...spec, mode: "off" }, 0.7, 1.2);
  assert.equal(pulses[0].visible, false);
  assert.equal(sheath.visible, false);
});

test("bulb builds cord, brass socket, glass bulb, filament, soft radial glow sprites on NOINK_LAYER, and graceful headless fallback", () => {
  // 1. Sprite + CanvasTexture path (browser environment)
  const stops = [];
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, "canvas");
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            createRadialGradient() {
              return {
                addColorStop(offset, color) { stops.push([offset, color]); },
              };
            },
            fillRect() {},
          };
        },
      };
    },
  };

  try {
    const SpriteTHREE = makeMockTHREE({ withSprites: true });
    const spec = {
      id: "lab-bulb-sprite",
      type: "bulb",
      pos: [0, 2.1, 0],
      state: "blink",
      blinkHz: 2,
      cordLength: 0.7,
    };

    const group = buildExplainerMechanism(SpriteTHREE, spec);
    assert.ok(group.getObjectByName("bulb-cord"));
    assert.ok(group.getObjectByName("bulb-socket"));
    assert.ok(group.getObjectByName("bulb-glass"));
    const filament = group.getObjectByName("bulb-filament");
    const halo = group.getObjectByName("bulb-halo");
    const outerHalo = group.getObjectByName("bulb-outer-halo");
    const light = group.getObjectByName("bulb-point-light");
    assert.ok(filament && halo && outerHalo && light);
    assert.equal(halo.isSprite, true);
    assert.equal(outerHalo.isSprite, true);
    assert.equal(halo.material.isSpriteMaterial, true);
    assert.equal(halo.material.blending, SpriteTHREE.AdditiveBlending);
    assert.equal(halo.material.depthWrite, false);
    assert.equal(halo.material.transparent, true);
    assert.ok(halo.material.map?.isCanvasTexture, "Expected CanvasTexture radial glow map");
    assert.equal(stops[stops.length - 1][0], 1.0);
    assert.equal(stops[stops.length - 1][1], "rgba(255, 255, 255, 0)");
    assert.ok(halo.layers.isEnabled(NOINK_LAYER));
    assert.ok(outerHalo.layers.isEnabled(NOINK_LAYER));
    assert.ok(filament.layers.isEnabled(NOINK_LAYER));
    assert.equal(group.getObjectByName("bulb-glass").layers.isEnabled(NOINK_LAYER), false);

    // Ensure NO hard-edged SphereGeometry halos exist on bulb
    const sphereHalos = collectNodes(group, (n) => n.isMesh && n.geometry?.kind === "sphere" && n.name.includes("halo"));
    assert.equal(sphereHalos.length, 0);

    // Blink peak (t = 0) vs trough (t = 0.25 at 2Hz)
    updateExplainerMechanism(group, spec, 0.5, 0);
    assert.equal(halo.visible, true);
    assert.equal(outerHalo.visible, true);
    assert.ok(filament.material.emissiveIntensity >= 1.6);
    assert.ok(halo.material.opacity > 0.5);
    assert.ok(halo.material.color.scalar > 1.4);
    assert.ok(light.intensity > 0);

    updateExplainerMechanism(group, spec, 0.5, 0.25);
    assert.equal(halo.visible, false);
    assert.equal(outerHalo.visible, false);
    assert.equal(light.intensity, 0);

    // Blow state chars glass & extinguishes after overload
    updateExplainerMechanism(group, { ...spec, state: "blow" }, 0.5, 1.5);
    assert.ok(light.intensity > 1.5);
    updateExplainerMechanism(group, { ...spec, state: "blow" }, 0.9, 2.7);
    assert.equal(halo.visible, false);
    assert.equal(light.intensity, 0);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  // 2. Graceful fallback when document & THREE.Sprite are absent
  const BareTHREE = makeMockTHREE({ withSprites: false });
  const fallbackBulb = buildExplainerMechanism(BareTHREE, { type: "bulb", state: "steady" });
  const fbHalo = fallbackBulb.getObjectByName("bulb-halo");
  const fbOuter = fallbackBulb.getObjectByName("bulb-outer-halo");
  assert.ok(fbHalo && fbOuter);
  assert.ok(fbHalo.layers.isEnabled(NOINK_LAYER));
  assert.equal(fbHalo.userData.noInk, true);
  assert.equal(fbHalo.material.depthWrite, false);
  updateExplainerMechanism(fallbackBulb, { type: "bulb", state: "off" }, 0.5, 1.0);
  assert.equal(fbHalo.visible, false);
  assert.equal(fbOuter.visible, false);
});

test("transformer_core builds wooden base, iron core, copper primary & electric blue-white secondary coils with popIn", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "xfmr",
    type: "transformer_core",
    primaryTurns: 4,
    secondaryTurns: 8,
    popIn: [0.05, 0.6],
  };

  const group = buildExplainerMechanism(THREE, spec);
  const coreGroup = group.getObjectByName("transformer-core");
  assert.ok(group.getObjectByName("transformer-base"));
  assert.ok(coreGroup);
  const frameMeshes = collectNodes(coreGroup, (n) => n.isMesh && n.name.startsWith("core-frame-"));
  assert.equal(frameMeshes.length, 12, "Expected 3 laminated plates x 4 frame bars");
  for (const fm of frameMeshes) {
    assert.ok(Number.isFinite(fm.position.x) && Number.isFinite(fm.position.y) && Number.isFinite(fm.position.z), "core-frame position must be finite (no NaN)");
    assert.equal(fm.visible, true);
    assert.ok(fm.scale.x > 0 && fm.scale.y > 0 && fm.scale.z > 0, "core-frame mesh scale must be > 0");
  }
  const boltHeads = collectNodes(coreGroup, (n) => n.name === "core-corner-bolt-head");
  assert.equal(boltHeads.length, 8, "Expected 4 front + 4 back corner bolt heads seated on frame faces");

  assert.equal(group.getObjectByName("transformer-primary-coils").children.filter((c) => c.name.startsWith("primary-turn-")).length, 4);
  assert.equal(group.getObjectByName("transformer-secondary-coils").children.filter((c) => c.name.startsWith("secondary-turn-")).length, 8);

  const pHalo = group.getObjectByName("primary-halo");
  const sHalo = group.getObjectByName("secondary-halo");
  assert.ok(pHalo.layers.isEnabled(NOINK_LAYER));
  assert.ok(sHalo.layers.isEnabled(NOINK_LAYER));
  assert.ok(pHalo.material.emissiveIntensity >= 1.6);
  assert.ok(sHalo.material.emissiveIntensity >= 1.6);

  // Early popIn: base & core-frame visible with scale > 0, last secondary turn not yet popped
  updateExplainerMechanism(group, spec, 0.15, 0.45);
  assert.equal(group.getObjectByName("transformer-base").visible, true);
  assert.equal(coreGroup.visible, true);
  assert.ok(coreGroup.scale.x > 0 && coreGroup.scale.y > 0 && coreGroup.scale.z > 0);
  for (const fm of frameMeshes) {
    assert.equal(fm.visible, true);
    assert.ok(fm.scale.x > 0 && fm.scale.y > 0 && fm.scale.z > 0);
  }
  assert.equal(group.getObjectByName("secondary-turn-7").visible, false);

  // Completed popIn
  updateExplainerMechanism(group, spec, 0.85, 2.55);
  assert.equal(coreGroup.visible, true);
  assert.equal(coreGroup.scale.x, 1);
  assert.equal(group.getObjectByName("secondary-turn-7").visible, true);
});

test("switch_cutaway animates lever at closedAt/openAt and updates contact glow", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "knife-sw",
    type: "switch_cutaway",
    closedAt: 0.3,
    openAt: 0.75,
  };

  const group = buildExplainerMechanism(THREE, spec);
  const lever = group.getObjectByName("switch-lever-pivot");
  const glow = group.getObjectByName("switch-contact-glow");
  assert.ok(lever && glow);
  assert.ok(glow.layers.isEnabled(NOINK_LAYER));
  assert.ok(glow.material.emissiveIntensity >= 1.6);

  updateExplainerMechanism(group, spec, 0.1, 0.3);
  assert.equal(glow.visible, false);
  assert.ok(lever.rotation.z > 0.5, "Lever should be swung open before closedAt");

  updateExplainerMechanism(group, spec, 0.55, 1.65);
  assert.equal(glow.visible, true);
  assert.ok(Math.abs(lever.rotation.z) < 0.05, "Lever should be closed between closedAt and openAt");

  updateExplainerMechanism(group, spec, 0.9, 2.7);
  assert.equal(glow.visible, false);
  assert.ok(lever.rotation.z > 0.5, "Lever should re-open after openAt");
});

test("breaker_box toggles main breaker and swaps green/red indicator strips at tripAt", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "panel-1",
    type: "breaker_box",
    tripAt: 0.55,
  };

  const group = buildExplainerMechanism(THREE, spec);
  const mainPivot = group.getObjectByName("main-breaker-pivot");
  const greenHalo = group.getObjectByName("breaker-green-halo");
  const redHalo = group.getObjectByName("breaker-red-halo");
  const greenStrip = group.getObjectByName("breaker-green-strip");
  const redStrip = group.getObjectByName("breaker-red-strip");

  assert.ok(mainPivot && greenHalo && redHalo && greenStrip && redStrip);
  assert.ok(greenHalo.layers.isEnabled(NOINK_LAYER));
  assert.ok(redHalo.layers.isEnabled(NOINK_LAYER));

  // Before tripAt: green lit, red off
  updateExplainerMechanism(group, spec, 0.25, 0.75);
  assert.equal(greenHalo.visible, true);
  assert.equal(redHalo.visible, false);
  assert.ok(greenStrip.material.emissiveIntensity >= 1.6);
  assert.ok(mainPivot.rotation.x < 0);

  // After tripAt: main breaker flipped off, red lit, green off
  updateExplainerMechanism(group, spec, 0.8, 2.4);
  assert.equal(greenHalo.visible, false);
  assert.equal(redHalo.visible, true);
  assert.ok(redStrip.material.emissiveIntensity >= 1.6);
  assert.ok(mainPivot.rotation.x > 0.3);

  // Determinism: seeking back restores exact pre-trip state
  updateExplainerMechanism(group, spec, 0.25, 0.75);
  assert.equal(greenHalo.visible, true);
  assert.equal(redHalo.visible, false);
});

test("buildExplainerMechanism rejects unknown mechanism type", () => {
  const THREE = makeMockTHREE();
  assert.throws(() => buildExplainerMechanism(THREE, { type: "flux_capacitor" }), /Unsupported mechanism type/);
});

test("getMechanismFootprint and getMechanismSockets support all 12 mechanism types", () => {
  const allTypes = [
    { id: "m1", type: "rotator", pos: [0, 0, 0] },
    { id: "m2", type: "rotor_unit", pos: [1, 0, 0], stand: false },
    { id: "m3", type: "energy_wire", points: [[0, 0.2, 0], [1, 0.8, 0]] },
    { id: "m4", type: "flow_conduit", points: [[-1, 0.4, 0], [1, 0.6, 0]], medium: "water" },
    { id: "m5", type: "bulb", pos: [0, 2.7, 0], cordLength: 0.45 },
    { id: "m6", type: "transformer_core", pos: [0, 0, 0.2] },
    { id: "m7", type: "switch_cutaway", pos: [-1, 0, 0] },
    { id: "m8", type: "breaker_box", pos: [1, 0, 0] },
    { id: "m9", type: "vessel_tank", pos: [-0.8, 0, 0.2] },
    { id: "m10", type: "piston_pump", pos: [0, 0, 0.2] },
    { id: "m11", type: "process_box", pos: [0.8, 0, 0.2] },
    { id: "m12", type: "emitter_indicator", kind: "signal", pos: [0.55, 2.75, 0.2] },
  ];

  for (const spec of allTypes) {
    const fp = getMechanismFootprint(spec);
    assert.ok(Number.isFinite(fp.x) && Number.isFinite(fp.halfW) && Number.isFinite(fp.maxY));
    assert.equal(typeof fp.isFloorStanding, "boolean");

    const sockets = getMechanismSockets(spec);
    for (const key of ["in", "out", "top", "center"]) {
      assert.equal(sockets[key].length, 3, `Expected 3D socket ${key} for ${spec.type}`);
      assert.ok(sockets[key].every((n) => Number.isFinite(n)));
    }
  }
  assert.equal(getMechanismFootprint({ type: "rotor_unit", stand: false }).isFloorStanding, false);
  assert.equal(getMechanismFootprint({ type: "vessel_tank" }).isFloorStanding, true);
  assert.equal(getMechanismFootprint({ type: "piston_pump" }).isFloorStanding, true);
  assert.equal(getMechanismFootprint({ type: "process_box" }).isFloorStanding, true);
});

test("resolveShotMechanisms resolves from/to IDs into curved 3D points between sockets", () => {
  const specs = [
    { id: "pump1", type: "piston_pump", pos: [-0.85, 0, 0.2] },
    { id: "tank1", type: "vessel_tank", pos: [0.85, 0, 0.2] },
    { id: "pipe1", type: "flow_conduit", medium: "water", from: "pump1", to: "tank1" },
    { id: "beacon1", type: "emitter_indicator", kind: "signal", pos: [0.85, 2.75, 0.2] },
    { id: "wire1", type: "energy_wire", from: "tank1.top", to: "beacon1" },
  ];

  const resolved = resolveShotMechanisms(specs);
  const pipe = resolved[2];
  const wire = resolved[4];
  const pumpSockets = getMechanismSockets(specs[0]);
  const tankSockets = getMechanismSockets(specs[1]);
  const beaconSockets = getMechanismSockets(specs[3]);

  assert.equal(pipe.points.length, 4);
  assert.deepEqual(pipe.points[0], pumpSockets.out);
  assert.deepEqual(pipe.points[3], tankSockets.in);

  assert.equal(wire.points.length, 4);
  assert.deepEqual(wire.points[0], tankSockets.top);
  assert.deepEqual(wire.points[3], beaconSockets.in);

  // Original input array remains unmutated
  assert.equal(specs[2].points, undefined);
});

test("flow_conduit supports all 6 media (electricity, water, blood, air, data, heat) on NOINK_LAYER", () => {
  const THREE = makeMockTHREE();
  for (const medium of ["electricity", "water", "blood", "air", "data", "heat"]) {
    const spec = {
      id: `conduit-${medium}`,
      type: "flow_conduit",
      medium,
      points: [[-0.8, 0.4, 0], [0, 0.6, 0.1], [0.8, 0.4, 0]],
      pulseCount: 4,
    };
    const group = buildExplainerMechanism(THREE, spec);
    const sheath = group.getObjectByName("wire-glow-sheath");
    assert.ok(sheath && sheath.layers.isEnabled(NOINK_LAYER));
    assert.ok(sheath.material.emissiveIntensity >= 1.6);
    updateExplainerMechanism(group, spec, 0.5, 0.8);
    assert.equal(group.userData.wireMedium, medium);
  }
});

test("rotor_unit supports gear_tooth attachments and stand: false", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "gear-rotor",
    type: "rotor_unit",
    stand: false,
    spokes: 4,
    attachments: [{ type: "gear_tooth", count: 8 }],
    rpm: 60,
  };
  const group = buildExplainerMechanism(THREE, spec);
  assert.equal(group.getObjectByName("rotator-stand"), undefined);
  assert.ok(group.getObjectByName("gear-tooth-0"));
  assert.ok(group.getObjectByName("gear-tooth-7"));
  updateExplainerMechanism(group, spec, 0.5, 1.5);
  assert.ok(group.getObjectByName("rotator-pivot").rotation.z < 0);
});

test("vessel_tank animates fillFrom -> fillTo level, tick marks, and cutaway shell", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "water-tank",
    type: "vessel_tank",
    fillFrom: 0.15,
    fillTo: 0.9,
    liquidColor: 0x38bdf8,
    cutaway: true,
  };
  const group = buildExplainerMechanism(THREE, spec);
  assert.ok(group.getObjectByName("tank-cutaway-back"));
  assert.ok(group.getObjectByName("tank-tick-0"));
  assert.ok(group.getObjectByName("tank-tick-4"));
  const pivot = group.getObjectByName("tank-liquid-pivot");
  const meniscus = group.getObjectByName("tank-liquid-meniscus");
  assert.ok(meniscus.layers.isEnabled(NOINK_LAYER));

  updateExplainerMechanism(group, spec, 0, 0);
  const lowLevel = pivot.scale.y;
  updateExplainerMechanism(group, spec, 1, 3);
  const highLevel = pivot.scale.y;
  assert.ok(Math.abs(lowLevel - 0.15) < 1e-4);
  assert.ok(Math.abs(highLevel - 0.9) < 1e-4);
  assert.ok(meniscus.position.y > 0.7);
});

test("piston_pump reciprocates piston rod and opens valve plate at valveOpenAt", () => {
  const THREE = makeMockTHREE();
  const spec = {
    id: "main-pump",
    type: "piston_pump",
    strokeHz: 1,
    valveOpenAt: 0.5,
  };
  const group = buildExplainerMechanism(THREE, spec);
  const piston = group.getObjectByName("pump-piston-group");
  const valve = group.getObjectByName("pump-valve-pivot");
  const glow = group.getObjectByName("pump-pressure-glow");
  assert.ok(piston && valve && glow);
  assert.ok(glow.layers.isEnabled(NOINK_LAYER));

  updateExplainerMechanism(group, spec, 0.25, 0.25); // sin(PI/2) = +1
  const yPeak = piston.position.y;
  assert.equal(valve.rotation.z, 0);
  updateExplainerMechanism(group, spec, 0.75, 0.75); // sin(3*PI/2) = -1, p >= valveOpenAt
  const yTrough = piston.position.y;
  assert.ok(yPeak > yTrough);
  assert.ok(valve.rotation.z > 0.5);
});

test("process_box animates inner rotor and status strip across idle, active, and overload states", () => {
  const THREE = makeMockTHREE();
  const spec = { id: "filter-cpu", type: "process_box", state: "active", label: "Filter" };
  const group = buildExplainerMechanism(THREE, spec);
  const core = group.getObjectByName("process-inner-core");
  const halo = group.getObjectByName("process-status-halo");
  const strip = group.getObjectByName("process-status-strip");
  assert.ok(core && halo && strip);
  assert.ok(halo.layers.isEnabled(NOINK_LAYER));

  updateExplainerMechanism(group, { ...spec, state: "idle" }, 0.5, 1.0);
  assert.equal(halo.visible, false);
  updateExplainerMechanism(group, { ...spec, state: "active" }, 0.5, 1.0);
  assert.equal(halo.visible, true);
  assert.ok(strip.material.emissiveIntensity >= 1.6);
  const rotActive = core.rotation.z;
  updateExplainerMechanism(group, { ...spec, state: "overload" }, 0.5, 1.0);
  assert.ok(Math.abs(core.rotation.z) > Math.abs(rotActive));
});

test("emitter_indicator supports bulb, flame, signal, and sound with soft glow sprites on NOINK_LAYER", () => {
  const THREE = makeMockTHREE({ withSprites: true });
  for (const kind of ["bulb", "flame", "signal", "sound"]) {
    const spec = { id: `em-${kind}`, type: "emitter_indicator", kind, pos: [0, 0, 0], state: "steady" };
    const group = buildExplainerMechanism(THREE, spec);
    const sphereHalos = collectNodes(group, (n) => n.isMesh && n.geometry?.kind === "sphere" && n.name.includes("halo"));
    assert.equal(sphereHalos.length, 0, `${kind} must never use hard SphereGeometry halos`);

    if (kind === "bulb") {
      assert.ok(group.getObjectByName("bulb-halo").isSprite);
    } else {
      const sprite = group.getObjectByName("emitter-glow-sprite");
      assert.ok(sprite && sprite.isSprite && sprite.layers.isEnabled(NOINK_LAYER));
      updateExplainerMechanism(group, spec, 0.5, 0.4);
      assert.equal(sprite.visible, true);
      updateExplainerMechanism(group, { ...spec, state: "off" }, 0.5, 0.4);
      assert.equal(sprite.visible, false);
    }
  }
});
