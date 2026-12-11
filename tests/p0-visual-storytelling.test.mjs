import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildExplainerMechanism,
  updateExplainerMechanism,
  getMechanismFootprint,
  getMechanismSockets,
} from "../styles/3d-diorama/explainer-props.js";
import {
  STORY_MECHANISM_TYPES,
  evaluateCounterBoardState,
  evaluateBarCompareState,
  evaluateDebtStackState,
} from "../styles/3d-diorama/story-mechanisms.js";
import {
  STORY_PROP_TYPES,
  buildProp,
  buildHandItem,
} from "../styles/3d-diorama/props3d.js";
import { PARTICLE_EFFECT_TYPES } from "../styles/3d-diorama/stages.js";
import { collectActiveFxCards } from "../styles/2din3dland/fxCards.js";
import { evaluatePropWindowScale as evalPropWin2d3d } from "../styles/2din3dland/engine.js";
import { evaluatePropWindowScale as evalPropWin3d } from "../styles/3d-diorama/engine.js";
import { resolveAtWordProgress, resolveShotWordTimestamps } from "../core/render/shot-timeline.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function makeMockTHREE() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    set(x, y, z) {
      this.x = x;
      this.y = y;
      this.z = z;
      return this;
    }
    setScalar(s) {
      this.x = s;
      this.y = s;
      this.z = s;
      return this;
    }
    copy(v) {
      this.x = v.x;
      this.y = v.y;
      this.z = v.z;
      return this;
    }
    clone() {
      return new Vector3(this.x, this.y, this.z);
    }
  }
  class Euler extends Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      super(x, y, z);
      this.order = "XYZ";
    }
  }
  class Layers {
    constructor() {
      this.mask = 1;
    }
    set(channel) {
      this.mask = (1 << channel) >>> 0;
    }
    enable(channel) {
      this.mask = (this.mask | (1 << channel)) >>> 0;
    }
    isEnabled(channel) {
      return (this.mask & (1 << channel)) !== 0;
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
    constructor(kind = "buffer") {
      this.kind = kind;
    }
  }
  class BoxGeometry extends BufferGeometry {
    constructor(...args) {
      super("box");
      this.args = args;
    }
  }
  class CylinderGeometry extends BufferGeometry {
    constructor(...args) {
      super("cylinder");
      this.args = args;
    }
  }
  class SphereGeometry extends BufferGeometry {
    constructor(...args) {
      super("sphere");
      this.args = args;
    }
  }
  class PlaneGeometry extends BufferGeometry {
    constructor(...args) {
      super("plane");
      this.args = args;
    }
  }
  class Color {
    constructor(v = 0xffffff) {
      this.value = v;
      this.scalar = 1;
    }
    set(v) {
      this.value = v;
      this.scalar = 1;
      return this;
    }
    setHex(v) {
      this.value = v;
      this.scalar = 1;
      return this;
    }
    multiplyScalar(s) {
      this.scalar *= s;
      return this;
    }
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
  class CanvasTexture {
    constructor(canvas) {
      this.canvas = canvas;
      this.isCanvasTexture = true;
      this.needsUpdate = false;
    }
  }

  return {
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
    PlaneGeometry,
    Color,
    MeshStandardMaterial,
    CanvasTexture,
    SRGBColorSpace: "srgb",
  };
}

function makeBaseStoryboard(overrides = {}) {
  return {
    meta: { title: "P0 Visual Storytelling", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: {
      ton: { character: "char_ton@1.0.0" },
      mint: { character: "char_mint@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "จ่ายแค่ขั้นต่ำบัตรเครดิต ดอกเบี้ยพุ่งทุกวัน",
        scene: "living_room",
        actors: [{ id: "ton", cast: "ton", at: "left" }],
      },
    ],
    ...overrides,
  };
}

test("all 4 new story mechanisms build, expose footprints/sockets, and update deterministically via explainer-props.js", () => {
  const THREE = makeMockTHREE();
  assert.deepEqual(STORY_MECHANISM_TYPES, [
    "sign_board",
    "counter_board",
    "bar_compare_3d",
    "debt_stack_3d",
  ]);

  // 1. sign_board
  const signSpec = {
    id: "sign1",
    type: "sign_board",
    title: "หนี้ครัวเรือน",
    subtitle: "89% GDP",
    theme: "red",
    pos: [-1.2, 0, -0.3],
  };
  const signFp = getMechanismFootprint(signSpec);
  assert.equal(signFp.isFloorStanding, true);
  assert.ok(signFp.halfW > 0.5 && signFp.maxY > 1.0);
  assert.ok(getMechanismSockets(signSpec).top);
  const signGroup = buildExplainerMechanism(THREE, signSpec);
  updateExplainerMechanism(signGroup, signSpec, 0.5, 1.5);
  assert.equal(signGroup.userData.signTitle, "หนี้ครัวเรือน");
  assert.equal(signGroup.userData.signSubtitle, "89% GDP");
  assert.equal(signGroup.userData.signTheme, "red");

  // 2. counter_board
  const counterSpec = {
    id: "cnt1",
    type: "counter_board",
    title: "ยอดรวม",
    label: "รวมดอกเบี้ย",
    prefix: "฿",
    from: 50000,
    to: 65800,
    suffix: " บ.",
    at: 0.2,
    theme: "dark",
    pos: [1.1, 0.8, -0.2],
  };
  const counterFp = getMechanismFootprint(counterSpec);
  assert.equal(counterFp.isFloorStanding, false, "counter_board elevated above 0.4m should float");
  const counterGroup = buildExplainerMechanism(THREE, counterSpec);
  updateExplainerMechanism(counterGroup, counterSpec, 0.05, 0.2);
  assert.equal(counterGroup.userData.counterValue, 50000);
  assert.equal(counterGroup.userData.counterFormatted, "฿50,000 บ.");

  updateExplainerMechanism(counterGroup, counterSpec, 0.2, 0.8);
  const pulseAtStart = counterGroup.userData.counterPulse;
  assert.ok(pulseAtStart > 0.9, `Expected strong pulse at 'at', got ${pulseAtStart}`);

  updateExplainerMechanism(counterGroup, counterSpec, 0.95, 2.8);
  assert.equal(counterGroup.userData.counterValue, 65800);
  assert.equal(counterGroup.userData.counterFormatted, "฿65,800 บ.");
  assert.deepEqual(
    evaluateCounterBoardState(counterSpec, 0.5),
    evaluateCounterBoardState(counterSpec, 0.5)
  );

  // 3. bar_compare_3d
  const barSpec = {
    id: "cmp1",
    type: "bar_compare_3d",
    bars: [
      { label: "ขั้นต่ำ 8%", value: 15800, color: "#dc2626" },
      { label: "5,000/ด.", value: 4100, color: "#d97706" },
      { label: "จ่ายเต็ม", value: 0, color: "#16a34a", highlight: true },
    ],
    maxValue: 16000,
    pos: [0, 0, -0.4],
  };
  const barFp = getMechanismFootprint(barSpec);
  assert.equal(barFp.isFloorStanding, true);
  assert.ok(barFp.halfW > 0.6);
  const barGroup = buildExplainerMechanism(THREE, barSpec);
  updateExplainerMechanism(barGroup, barSpec, 0, 0);
  const s0 = [...barGroup.userData.barScales];
  updateExplainerMechanism(barGroup, barSpec, 0.95, 2.5);
  const s1 = [...barGroup.userData.barScales];
  assert.ok(s1[0] > s0[0] && s1[0] > s1[1] && s1[1] > s1[2], `Unexpected bar scale order: ${s1}`);
  // Determinism on seek backwards
  updateExplainerMechanism(barGroup, barSpec, 0, 0);
  assert.deepEqual(barGroup.userData.barScales, s0);
  assert.deepEqual(evaluateBarCompareState(barSpec, 0.55), evaluateBarCompareState(barSpec, 0.55));

  // 4. debt_stack_3d
  const debtSpec = {
    id: "debt1",
    type: "debt_stack_3d",
    from: 50000,
    to: 65800,
    prefix: "฿",
    label: "ยอดหนี้สะสม",
    color: "#dc2626",
    pos: [1.2, 0, 0.1],
  };
  const debtFp = getMechanismFootprint(debtSpec);
  assert.equal(debtFp.isFloorStanding, true);
  const debtGroup = buildExplainerMechanism(THREE, debtSpec);
  updateExplainerMechanism(debtGroup, debtSpec, 0.02, 0.1);
  const debtLow = debtGroup.userData.debtValue;
  const ratioLow = debtGroup.userData.debtRatio;
  updateExplainerMechanism(debtGroup, debtSpec, 0.95, 2.5);
  const debtHigh = debtGroup.userData.debtValue;
  const ratioHigh = debtGroup.userData.debtRatio;
  assert.equal(debtLow, 50000);
  assert.equal(debtHigh, 65800);
  assert.ok(ratioHigh > ratioLow, `Expected growing stack ratio (${ratioHigh} > ${ratioLow})`);
  assert.equal(debtGroup.userData.parts.warningAura.visible, true);
  assert.deepEqual(evaluateDebtStackState(debtSpec, 0.6), evaluateDebtStackState(debtSpec, 0.6));
});

test("all 7 new finance/everyday props build cleanly in props3d.js (regular and handItem)", () => {
  const THREE = makeMockTHREE();
  const expectedProps = [
    "credit_card",
    "banknote_stack",
    "coin_pile",
    "receipt_bill",
    "piggy_bank",
    "calculator",
    "document_contract",
  ];
  assert.deepEqual(STORY_PROP_TYPES, expectedProps);

  for (const propType of expectedProps) {
    const worldProp = buildProp(THREE, propType);
    assert.ok(worldProp && worldProp.children.length > 0, `${propType} should build meshes`);
    let meshCount = 0;
    worldProp.traverse((n) => {
      if (n.isMesh) meshCount++;
    });
    assert.ok(meshCount >= 2, `${propType} should be a compound 3D model (meshes=${meshCount})`);

    const handProp = buildHandItem(THREE, propType);
    assert.equal(handProp.userData.isHandItem, true);
    assert.equal(handProp.userData.propType, propType);
  }
});

test("evaluatePropWindowScale supports deterministic showAt/hideAt prop swaps across both engines", () => {
  for (const fn of [evalPropWin2d3d, evalPropWin3d]) {
    // Unwindowed preserves default behavior
    assert.deepEqual(fn(undefined, undefined, 0.5), {
      hasWindow: false,
      visible: true,
      scaleFactor: 1,
    });

    // Out of bounds hidden
    assert.equal(fn(0.45, undefined, 0.2).visible, false);
    assert.equal(fn(undefined, 0.45, 0.5).visible, false);

    // Pop-in at showAt
    const midPopIn = fn(0.45, undefined, 0.49);
    assert.equal(midPopIn.visible, true);
    assert.ok(midPopIn.scaleFactor > 0 && midPopIn.scaleFactor < 1);
    assert.equal(fn(0.45, undefined, 0.7).scaleFactor, 1);

    // Pop-out before hideAt
    const midPopOut = fn(undefined, 0.45, 0.41);
    assert.equal(midPopOut.visible, true);
    assert.ok(midPopOut.scaleFactor > 0 && midPopOut.scaleFactor < 1);
    assert.equal(fn(undefined, 0.45, 0.2).scaleFactor, 1);
  }
});

test("fxCards.js does NOT auto-emit notes on pose 'cheering', while keeping dance notes", () => {
  const cheeringSolved = {
    actorStates: new Map([
      ["ton", { x: -0.5, y: 0, z: 0.2, rotationY: 0, pose: "cheering", activeAction: "idle", actionProgress: 0.5 }],
    ]),
  };
  const cheeringFx = collectActiveFxCards({ fxCards: [] }, cheeringSolved, 0.5);
  assert.equal(cheeringFx.some((e) => e.type === "notes"), false, "cheering must not emit musical notes");

  const danceSolved = {
    actorStates: new Map([
      ["mint", { x: 0.5, y: 0, z: 0.2, rotationY: 0, pose: "idle", activeAction: "mor_lam_dance", actionProgress: 0.5 }],
    ]),
  };
  const danceFx = collectActiveFxCards({ fxCards: [] }, danceSolved, 0.5);
  assert.equal(danceFx.some((e) => e.type === "notes"), true, "mor_lam_dance should still emit notes");
});

test("shot-timeline.mjs resolveAtWordProgress matches { w, s, e } from align.mjs and legacy { word, start, end }", () => {
  const windowInfo = {
    windowStart: 1.0,
    windowEnd: 5.0,
    chunk: {
      start: 1.4,
      end: 5.0,
      words: [
        { w: "จ่าย", s: 1.4, e: 1.7 },
        { w: "ขั้น", s: 1.8, e: 2.1 },
        { w: "ต่ำ", s: 2.1, e: 2.5 },
        { w: "[!บัตรเครดิต!]", s: 2.6, e: 3.4 },
        { word: "ดอกเบี้ย", start: 3.8, end: 4.4 },
      ],
    },
  };

  // Single token { w, s, e }
  const pSingle = resolveAtWordProgress("จ่าย", windowInfo, 0.5);
  assert.ok(Math.abs(pSingle - 0.1) < 1e-6, `Expected 0.1, got ${pSingle}`);

  // Multi-segment Thai compound split across { w, s, e } entries
  const pCompound = resolveAtWordProgress("ขั้นต่ำ", windowInfo, 0.5);
  assert.ok(Math.abs(pCompound - 0.2) < 1e-6, `Expected 0.2 (start of 'ขั้น'), got ${pCompound}`);

  // Tier-2 [! ... !] markup stripped cleanly
  const pMarkup = resolveAtWordProgress("บัตรเครดิต", windowInfo, 0.5);
  assert.ok(Math.abs(pMarkup - 0.4) < 1e-6, `Expected 0.4, got ${pMarkup}`);

  // Legacy { word, start, end }
  const pLegacy = resolveAtWordProgress("ดอกเบี้ย", windowInfo, 0.5);
  assert.ok(Math.abs(pLegacy - 0.7) < 1e-6, `Expected 0.7, got ${pLegacy}`);

  const resolvedShot = resolveShotWordTimestamps(
    {
      id: "s1",
      cameraBeats: [{ atWord: "ขั้นต่ำ", camera: "close" }],
      fxCards: [{ type: "burst", atWord: "บัตรเครดิต" }],
    },
    windowInfo
  );
  assert.ok(Math.abs(resolvedShot.cameraBeats[0].at - 0.2) < 1e-6);
  assert.ok(Math.abs(resolvedShot.fxCards[0].at - 0.4) < 1e-6);
});

test("schema & validateStoryboard accept new P0 primitives and reject invalid showAt/hideAt or bad bars", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  const mechEnum = schema.properties.shots.items.properties.mechanisms.items.properties.type.enum;
  for (const t of ["sign_board", "counter_board", "bar_compare_3d", "debt_stack_3d"]) {
    assert.ok(mechEnum.includes(t), `schema missing mechanism type ${t}`);
  }
  const propProps = schema.properties.shots.items.properties.props.items.properties;
  assert.ok(propProps.showAt && propProps.hideAt, "schema missing showAt/hideAt on props");

  for (const eff of ["coins_rain", "bills_drain", "coins_rise"]) {
    assert.equal(PARTICLE_EFFECT_TYPES.has(eff), true, `stages.js missing ${eff}`);
  }

  // Valid storyboard with all new mechanisms, all 7 props, all 3 effects, and showAt/hideAt
  const validSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ถ้าคุณจ่ายแค่ขั้นต่ำบัตรเครดิต หนี้จะจบยังไง",
        scene: "living_room",
        effects: ["coins_rain", "bills_drain", "coins_rise"],
        actors: [{ id: "ton", cast: "ton", at: "left", hold: "credit_card" }],
        props: [
          { id: "p1", type: "credit_card", x: 1.0, z: 0.4, hideAt: 0.45 },
          { id: "p2", type: "piggy_bank", x: 1.0, z: 0.4, showAt: 0.45 },
          { id: "p3", type: "banknote_stack", x: 1.4, z: 0.2 },
          { id: "p4", type: "coin_pile", x: 1.4, z: -0.2 },
          { id: "p5", type: "receipt_bill", x: -1.4, z: 0.3 },
          { id: "p6", type: "calculator", x: -1.4, z: -0.2 },
          { id: "p7", type: "document_contract", x: 0.4, z: -0.8 },
        ],
        mechanisms: [
          { id: "m1", type: "sign_board", title: "89% GDP", subtitle: "หนี้", theme: "red", pos: [-1.4, 0, -1.2] },
          { id: "m2", type: "counter_board", prefix: "฿", from: 50000, to: 65800, suffix: " บ.", at: 0.1, theme: "dark", pos: [1.3, 0.8, -0.9] },
          {
            id: "m3",
            type: "bar_compare_3d",
            bars: [
              { label: "ขั้นต่ำ", value: 15800, color: "#dc2626" },
              { label: "จ่ายเต็ม", value: 0, color: "#16a34a", highlight: true },
            ],
            maxValue: 16000,
            pos: [0.0, 0, -1.5],
          },
          { id: "m4", type: "debt_stack_3d", from: 50000, to: 65800, color: "#dc2626", label: "หนี้", pos: [1.5, 0, 0.5] },
        ],
      },
    ],
  });
  const okRes = validateStoryboard(validSb, { engineRoot: ENGINE_ROOT });
  assert.equal(okRes.ok, true, `Expected ok, got errors: ${okRes.errors.join("; ")}`);

  // Invalid showAt >= hideAt, out-of-range hideAt, empty bars, negative bar value, non-numeric debt_stack_3d.from
  const invalidSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ถ้าคุณจ่ายแค่ขั้นต่ำบัตรเครดิต หนี้จะจบยังไง",
        scene: "living_room",
        actors: [{ id: "ton", cast: "ton", at: "left" }],
        props: [
          { id: "bad_win", type: "receipt_bill", x: 1.0, z: 0.3, showAt: 0.6, hideAt: 0.4 },
          { id: "bad_range", type: "piggy_bank", x: 1.2, z: 0.3, hideAt: 1.4 },
        ],
        mechanisms: [
          { id: "bad_bars_empty", type: "bar_compare_3d", bars: [] },
          { id: "bad_bars_neg", type: "bar_compare_3d", bars: [{ label: "A", value: -5 }] },
          { id: "bad_debt", type: "debt_stack_3d", from: -10, to: "abc" },
        ],
      },
    ],
  });
  const badRes = validateStoryboard(invalidSb, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  const joined = badRes.errors.join("\n");
  assert.ok(joined.includes("invalid visibility window"), `Expected showAt >= hideAt error, got:\n${joined}`);
  assert.ok(joined.includes("hideAt: must be a finite number in [0, 1]"), `Expected range error, got:\n${joined}`);
  assert.ok(joined.includes(".bars: must be a non-empty array"), `Expected empty bars error, got:\n${joined}`);
  assert.ok(joined.includes(".value: must be a finite non-negative number"), `Expected negative bar value error, got:\n${joined}`);
  assert.ok(joined.includes(".from: must be a finite non-negative number"), `Expected negative debt from error, got:\n${joined}`);
  assert.ok(joined.includes(".to: must be a finite non-negative number"), `Expected non-numeric debt to error, got:\n${joined}`);
});
