import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateStoryboard, sanitizeStoryboard } from "../core/qa/validate.mjs";
import { evaluateFrameSafeArea, DEAD_ZONES_9_16 } from "../core/qa/safe-area.mjs";
import {
  SAFE_OVERLAY_BOUNDS,
  evaluateExplainerOverlayState,
  createExplainerOverlay,
} from "../core/render/explainer-overlay.mjs";
import { applyExplainerLayout, VALID_EXPLAINER_LAYOUTS } from "../core/spatial/explainer-layout.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function makeBaseStoryboard(overrides = {}) {
  return {
    meta: { title: "Explainer Phase 1", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "แรงดันกับกระแสต่างกันยังไง",
        scene: "pedestal",
      },
    ],
    ...overrides,
  };
}

test("storyboard.schema.json defines look, titleStamp, meters, and callouts while keeping additionalProperties: false", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));

  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.look.enum, ["standard", "toon-explainer"]);
  assert.equal(schema.properties.look.default, "standard");

  const shotSchema = schema.properties.shots.items;
  assert.equal(shotSchema.additionalProperties, false);
  assert.equal(shotSchema.properties.titleStamp.additionalProperties, false);
  assert.deepEqual(shotSchema.properties.titleStamp.required, ["text"]);
  assert.equal(shotSchema.properties.meters.items.additionalProperties, false);
  assert.deepEqual(shotSchema.properties.meters.items.required, ["label", "value"]);
  assert.equal(shotSchema.properties.meters.items.properties.segments.minimum, 4);
  assert.equal(shotSchema.properties.meters.items.properties.segments.maximum, 16);
  assert.equal(shotSchema.properties.meters.items.properties.segments.default, 10);
  assert.equal(shotSchema.properties.callouts.items.additionalProperties, false);
  assert.deepEqual(shotSchema.properties.callouts.items.required, ["text"]);

  const mechSchema = shotSchema.properties.mechanisms.items;
  assert.equal(mechSchema.additionalProperties, false);
  assert.deepEqual(mechSchema.required, ["type"]);
  assert.deepEqual(mechSchema.properties.type.enum, [
    "energy_wire",
    "rotator",
    "bulb",
    "switch_cutaway",
    "transformer_core",
    "breaker_box",
    "flow_conduit",
    "rotor_unit",
    "vessel_tank",
    "piston_pump",
    "process_box",
    "emitter_indicator",
    "glb_hero",
    "sign_board",
    "counter_board",
    "bar_compare_3d",
    "debt_stack_3d",
  ]);
  for (const field of [
    "id", "pos", "rot", "scale", "popIn", "color", "glowColor", "points", "radius",
    "speed", "pulseCount", "mode", "medium", "from", "to", "cutGap", "rpm", "rpmTo",
    "spokes", "attachments", "stand", "state", "blinkHz", "cordLength", "closedAt",
    "openAt", "primaryTurns", "secondaryTurns", "activeAt", "highVoltage", "tripAt",
    "fillFrom", "fillTo", "liquidColor", "cutaway", "strokeHz", "valveOpenAt", "kind", "label",
    "glb", "motion", "clip", "targetHeight",
  ]) {
    assert.ok(mechSchema.properties[field], `Missing mechanisms.items.properties.${field}`);
  }
  assert.deepEqual(mechSchema.properties.motion.enum, [
    "none", "chop", "spin", "bob", "press", "open_lid", "tilt_pour",
  ]);
});

test("validateStoryboard accepts valid look, titleStamp, meters, and callouts", () => {
  const sb = makeBaseStoryboard({
    look: "toon-explainer",
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "แรงดันเปรียบเสมือนความสูงของน้ำ",
        scene: "pedestal",
        titleStamp: {
          text: "แรงดัน vs กระแส",
          prefix: "EP.01",
          at: 0.05,
          duration: 0.9,
          color: "#ffd23f",
          y: 210,
        },
        meters: [
          { label: "แรงดัน (V)", value: 0.2, to: 0.9, segments: 10, color: "#38d9a9", at: 0.1 },
          { label: "กระแส (A)", value: 0.8, to: 0.4, segments: 8, color: "#ff7a3f", at: 0.2 },
        ],
        callouts: [
          { text: "ขั้วบวก +", worldPos: [0.4, 1.2, 0.1], color: "#ffd23f", at: 0.15, duration: 0.7 },
          { text: "โหลดต้านทาน", screenPos: [0.65, 0.48], color: "#4dabf7", at: 0.2, duration: 0.6 },
        ],
      },
    ],
  });

  const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, true, `Expected valid storyboard, got errors: ${res.errors.join("; ")}`);
  assert.deepEqual(res.errors, []);

  // Backward compatibility when optional fields are omitted
  const legacyRes = validateStoryboard(makeBaseStoryboard(), { engineRoot: ENGINE_ROOT });
  assert.equal(legacyRes.ok, true);
});

test("validateStoryboard rejects invalid look, titleStamp, meters, and callouts", () => {
  const badSb = makeBaseStoryboard({
    look: "hyper-realistic",
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบ error",
        scene: "pedestal",
        titleStamp: { text: "", at: 1.5, duration: -0.2, y: "top" },
        meters: [
          { label: "", value: 1.4, to: -0.1, segments: 3, at: 2 },
          { label: "Decimal segs", value: 0.5, segments: 8.5 },
        ],
        callouts: [
          { text: "", worldPos: [1, 2], screenPos: [1.5, -0.2], at: -0.1, duration: 1.4 },
        ],
      },
    ],
  });

  const res = validateStoryboard(badSb, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, false);
  const errText = res.errors.join("\n");
  assert.match(errText, /look: invalid/i);
  assert.match(errText, /titleStamp\.text/i);
  assert.match(errText, /titleStamp\.at/i);
  assert.match(errText, /titleStamp\.duration/i);
  assert.match(errText, /titleStamp\.y/i);
  assert.match(errText, /meters\[0\]\.label/i);
  assert.match(errText, /meters\[0\]\.value/i);
  assert.match(errText, /meters\[0\]\.to/i);
  assert.match(errText, /meters\[0\]\.segments/i);
  assert.match(errText, /meters\[1\]\.segments/i);
  assert.match(errText, /callouts\[0\]\.text/i);
  assert.match(errText, /callouts\[0\]\.worldPos/i);
  assert.match(errText, /callouts\[0\]\.screenPos/i);
  assert.match(errText, /callouts\[0\]\.at/i);
  assert.match(errText, /callouts\[0\]\.duration/i);

  const sanitized = sanitizeStoryboard(makeBaseStoryboard({ look: "toon_explainer" }), {
    engineRoot: ENGINE_ROOT,
  });
  assert.equal(sanitized.storyboard.look, "toon-explainer");
});

test("evaluateExplainerOverlayState is deterministic with spring overshoot, meter interpolation, and worldPos projection", () => {
  const shot = {
    id: "s1",
    key: "k1",
    t: "ทดสอบ",
    scene: "pedestal",
    titleStamp: { text: "หัวข้อใหญ่", prefix: "01", at: 0.1, duration: 0.6 },
    meters: [
      { label: "พลังงาน", value: 0.1, to: 0.9, segments: 10, at: 0.2 },
    ],
    callouts: [
      { text: "แกนหมุน", worldPos: [1, 2, 3], at: 0.1, duration: 0.8 },
      { text: "มุมจอ", screenPos: [0.3, 0.45], at: 0.1, duration: 0.8 },
    ],
  };

  const mockProject = (x, y, z) => ({
    x: 500 + x * 40,
    y: 650 - y * 20 + z * 5,
    visible: true,
  });

  // Before titleStamp.at -> hidden
  const pre = evaluateExplainerOverlayState(shot, 0.05, { projectWorldPoint: mockProject });
  assert.equal(pre.titleStamp.visible, false);
  assert.equal(pre.meters[0].visible, false);
  assert.equal(pre.callouts[0].visible, false);

  // During pop-in -> spring overshoot scale > 1.0
  const pop = evaluateExplainerOverlayState(shot, 0.19, { projectWorldPoint: mockProject });
  assert.equal(pop.titleStamp.visible, true);
  assert.ok(pop.titleStamp.scale > 1.0, `Expected spring overshoot scale > 1.0, got ${pop.titleStamp.scale}`);

  // Settled & mid-meter interpolation
  const mid = evaluateExplainerOverlayState(shot, 0.6, { projectWorldPoint: mockProject });
  assert.equal(mid.titleStamp.visible, true);
  assert.equal(mid.titleStamp.scale, 1);
  assert.equal(mid.meters[0].visible, true);
  assert.equal(mid.meters[0].value, 0.5);
  assert.equal(mid.meters[0].filledSegments, 5);

  // End of meter interpolation
  const end = evaluateExplainerOverlayState(shot, 1.0, { projectWorldPoint: mockProject });
  assert.equal(end.titleStamp.visible, false); // 0.1 + 0.6 = 0.7 ended
  assert.equal(end.meters[0].value, 0.9);
  assert.equal(end.meters[0].filledSegments, 9);

  // WorldPos projection vs screenPos
  assert.equal(mid.callouts[0].source, "worldPos");
  assert.equal(mid.callouts[0].anchor.x, 540);
  assert.equal(mid.callouts[0].anchor.y, 625);
  assert.equal(mid.callouts[1].source, "screenPos");
  assert.equal(mid.callouts[1].anchor.x, 324);
  assert.equal(mid.callouts[1].anchor.y, 864);

  // Culled worldPos hides callout when visible: false and no screenPos fallback
  const culled = evaluateExplainerOverlayState(shot, 0.5, {
    projectWorldPoint: () => ({ x: -100, y: -100, visible: false }),
  });
  assert.equal(culled.callouts[0].visible, false);
  assert.equal(culled.callouts[1].visible, true);

  // Determinism: seeking back produces exact identical output
  const midReplay = evaluateExplainerOverlayState(shot, 0.6, { projectWorldPoint: mockProject });
  assert.deepEqual(midReplay, mid);
});

test("titleStamp, meters, and callouts strictly obey 9:16 safe-area bounds even with extreme y/positions", () => {
  const extremeShot = {
    id: "s-extreme",
    key: "k-extreme",
    t: "ข้อความทดสอบ",
    scene: "pedestal",
    titleStamp: { text: "ทดสอบขอบเขตบนสุด", y: 10 },
    meters: [
      { label: "M1", value: 0.2, to: 1.0, segments: 12 },
      { label: "M2", value: 0.4, to: 0.8, segments: 10 },
      { label: "M3", value: 0.5, to: 0.9, segments: 6 },
    ],
    callouts: [
      { text: "TopEdge", screenPos: [0.99, 0.02] },
      { text: "BottomEdge", screenPos: [0.98, 0.95] },
    ],
  };

  for (const progress of [0, 0.1, 0.5, 1.0]) {
    const state = evaluateExplainerOverlayState(extremeShot, progress);
    const rects = [
      state.titleStamp.bounds,
      ...(state.metersCard ? [state.metersCard.bounds] : []),
      ...state.meters.map((m) => m.bounds),
      ...state.callouts.map((c) => c.bounds),
    ];

    for (const r of rects) {
      assert.ok(r.x >= SAFE_OVERLAY_BOUNDS.xMin, `x=${r.x} < ${SAFE_OVERLAY_BOUNDS.xMin}`);
      assert.ok(r.x + r.w <= SAFE_OVERLAY_BOUNDS.xMax, `right=${r.x + r.w} > ${SAFE_OVERLAY_BOUNDS.xMax}`);
      assert.ok(r.y >= SAFE_OVERLAY_BOUNDS.yMin, `y=${r.y} < ${SAFE_OVERLAY_BOUNDS.yMin}`);
      assert.ok(r.y + r.h <= SAFE_OVERLAY_BOUNDS.yMax, `bottom=${r.y + r.h} > ${SAFE_OVERLAY_BOUNDS.yMax}`);
      assert.ok(r.y + r.h <= DEAD_ZONES_9_16.subtitleLane.y, `overlaps subtitleLane y=${DEAD_ZONES_9_16.subtitleLane.y}`);
    }

    assert.equal(state.titleStamp.tiltDeg, -2);
    assert.equal(state.metersCard.bounds.w, 600);
    assert.equal(state.metersCard.bounds.x, 198);

    const safeCheck = evaluateFrameSafeArea({
      t: progress,
      textRects: rects.map((r, i) => ({ id: `overlay-${i}`, ...r })),
      subjectRects: [],
    });
    assert.deepEqual(safeCheck, []);
  }

  // Also test low titleStamp.y clamping
  const lowTitleState = evaluateExplainerOverlayState(
    { titleStamp: { text: "ล่างสุด", y: 1850 } },
    0.5
  );
  assert.ok(
    lowTitleState.titleStamp.bounds.y + lowTitleState.titleStamp.bounds.h <= SAFE_OVERLAY_BOUNDS.yMax
  );

  // Safe no-op when containerEl is null
  const noopOverlay = createExplainerOverlay(null, makeBaseStoryboard());
  noopOverlay.seek(0, extremeShot, { progress: 0.5 });
  assert.deepEqual(noopOverlay.getVisibleBounds(), []);
});

test("validateStoryboard accepts all 6 mechanisms[] types and optional fields", () => {
  const sb = makeBaseStoryboard({
    look: "toon-explainer",
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "กลไกเครื่องกำเนิดไฟฟ้า",
        scene: "science_lab",
        mechanisms: [
          {
            id: "rot1",
            type: "rotator",
            pos: [-0.8, 0.9, 0.2],
            rot: [0, 0.2, 0],
            scale: 1.1,
            popIn: [0.05, 0.25],
            color: "#e64980",
            rpm: 20,
            rpmTo: 90,
            spokes: 6,
            attachments: ["magnet", "coil"],
            stand: true,
          },
          {
            id: "wire1",
            type: "energy_wire",
            points: [[-0.5, 0.9, 0.2], [0, 1.1, 0.2], [0.6, 1.0, 0.1]],
            radius: 0.04,
            speed: 1.8,
            pulseCount: 5,
            mode: "high_voltage",
            glowColor: "#4dabf7",
            cutGap: 0.12,
            activeAt: 0.1,
            highVoltage: true,
          },
          {
            id: "bulb1",
            type: "bulb",
            pos: [0.7, 1.9, 0.1],
            state: "blink",
            blinkHz: 3.5,
            cordLength: 0.65,
            popIn: 0.15,
          },
          {
            id: "sw1",
            type: "switch_cutaway",
            pos: [0, 1.0, -0.3],
            closedAt: 0.25,
            openAt: 0.85,
            popIn: true,
          },
          {
            id: "tx1",
            type: "transformer_core",
            pos: [0.2, 0.6, 0.3],
            primaryTurns: 6,
            secondaryTurns: 14,
            highVoltage: true,
          },
          {
            id: "brk1",
            type: "breaker_box",
            pos: [-0.9, 1.1, -0.4],
            tripAt: 0.75,
          },
        ],
      },
    ],
  });

  const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, true, `Expected mechanisms storyboard valid, got: ${res.errors.join("; ")}`);
  assert.deepEqual(res.errors, []);
});

test("validateStoryboard rejects invalid mechanisms[] fields cleanly", () => {
  const badSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบ mechanism error",
        scene: "science_lab",
        mechanisms: [
          {
            type: "flux_capacitor",
            pos: [1, 2],
            scale: -1,
            popIn: [0.2, 1.5],
            points: [[0, 0, 0]],
            radius: 0,
            pulseCount: 1.5,
            mode: "plasma",
            state: "exploded",
            closedAt: 1.2,
            tripAt: -0.1,
            primaryTurns: 0,
          },
        ],
      },
    ],
  });

  const res = validateStoryboard(badSb, { engineRoot: ENGINE_ROOT });
  assert.equal(res.ok, false);
  const err = res.errors.join("\n");
  assert.match(err, /mechanisms\[0\]\.type/i);
  assert.match(err, /mechanisms\[0\]\.pos/i);
  assert.match(err, /mechanisms\[0\]\.scale/i);
  assert.match(err, /mechanisms\[0\]\.popIn/i);
  assert.match(err, /mechanisms\[0\]\.points/i);
  assert.match(err, /mechanisms\[0\]\.radius/i);
  assert.match(err, /mechanisms\[0\]\.pulseCount/i);
  assert.match(err, /mechanisms\[0\]\.mode/i);
  assert.match(err, /mechanisms\[0\]\.state/i);
  assert.match(err, /mechanisms\[0\]\.closedAt/i);
  assert.match(err, /mechanisms\[0\]\.tripAt/i);
  assert.match(err, /mechanisms\[0\]\.primaryTurns/i);
});

test("validateStoryboard accepts camera: explainer-hero for both 3d-diorama and 2din3dland", () => {
  for (const style of ["3d-diorama", "2din3dland"]) {
    const sb = makeBaseStoryboard({
      style,
      look: "toon-explainer",
      shots: [
        {
          id: "s1",
          key: "k1",
          t: "มุมกล้อง explainer-hero",
          scene: "science_lab",
          camera: "explainer-hero",
        },
      ],
    });
    const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
    assert.equal(res.ok, true, `Expected camera explainer-hero valid for ${style}, got: ${res.errors.join("; ")}`);
    assert.deepEqual(res.errors, []);
  }
});

test("validateStoryboard warns on actor-mechanism-overlap and sanitizeStoryboard nudges actors clear", () => {
  const crowded = makeBaseStoryboard({
    look: "toon-explainer",
    cast: {
      boy: { character: "char_ton" },
      girl: { character: "char_ploy" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบระยะห่าง",
        scene: "science_lab",
        actors: [
          { id: "boy", cast: "boy", x: -0.7, z: 0.1 },
          { id: "girl", cast: "girl", x: 1.25, z: 0.1 },
        ],
        mechanisms: [
          { id: "tx1", type: "transformer_core", pos: [0, 0, 0] },
        ],
      },
    ],
  });

  const warnRes = validateStoryboard(crowded, { engineRoot: ENGINE_ROOT });
  assert.equal(warnRes.ok, true);
  assert.match(warnRes.warnings.join("\n"), /actor-mechanism-overlap.*boy.*transformer_core/i);
  assert.doesNotMatch(warnRes.warnings.join("\n"), /girl/i);

  const { storyboard: fixed, fixes } = sanitizeStoryboard(crowded, { engineRoot: ENGINE_ROOT });
  assert.ok(fixes.some((f) => /actors\[0\]\.x/i.test(f)), `Expected actor nudge fix, got: ${fixes.join("; ")}`);
  assert.ok(fixed.shots[0].actors[0].x <= -1.08, `Expected boy nudged <= -1.08, got ${fixed.shots[0].actors[0].x}`);

  const cleanRes = validateStoryboard(fixed, { engineRoot: ENGINE_ROOT });
  assert.equal(cleanRes.ok, true);
  assert.doesNotMatch(cleanRes.warnings.join("\n"), /actor-mechanism-overlap/i);
});

test("validateStoryboard flags bulb-face-overlap when bulb glass overlaps actor head band", () => {
  const lowBulbSb = makeBaseStoryboard({
    look: "toon-explainer",
    cast: {
      boy: { character: "char_ton" },
      girl: { character: "char_ploy" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "หลอดไฟระดับหน้า",
        scene: "science_lab",
        actors: [{ id: "girl", cast: "girl", x: 0.8, z: 0.1 }],
        mechanisms: [{ id: "b1", type: "bulb", pos: [0.6, 2.25, 0.1], cordLength: 0.65 }], // glassY = 1.60
      },
    ],
  });

  const warnRes = validateStoryboard(lowBulbSb, { engineRoot: ENGINE_ROOT });
  assert.equal(warnRes.ok, true);
  assert.match(warnRes.warnings.join("\n"), /bulb-face-overlap.*b1.*girl/i);

  // Safe placement: high bulb above center transformer between wide actors
  const safeBulbSb = makeBaseStoryboard({
    look: "toon-explainer",
    cast: {
      boy: { character: "char_ton" },
      girl: { character: "char_ploy" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "หลอดไฟเหนือหม้อแปลง",
        scene: "science_lab",
        actors: [
          { id: "boy", cast: "boy", x: -1.18, z: 0.1 },
          { id: "girl", cast: "girl", x: 1.18, z: 0.1 },
        ],
        mechanisms: [
          { id: "tx1", type: "transformer_core", pos: [0, 0, 0] },
          { id: "b1", type: "bulb", pos: [0, 2.75, 0], cordLength: 0.45 }, // glassY = 2.30
        ],
      },
    ],
  });

  const safeRes = validateStoryboard(safeBulbSb, { engineRoot: ENGINE_ROOT });
  assert.equal(safeRes.ok, true);
  assert.doesNotMatch(safeRes.warnings.join("\n"), /bulb-face-overlap|actor-mechanism-overlap/i);
});

test("evaluateExplainerOverlayState nudges callouts clear of character upper-40% head/face zone inside safe area", () => {
  const shot = {
    id: "s1",
    key: "k1",
    t: "ทดสอบหลบหน้า",
    scene: "science_lab",
    callouts: [
      { text: "ขั้วไฟฟ้า", screenPos: [0.68, 0.42], at: 0, duration: 1 },
    ],
  };

  // Girl character rect at right side: x=620..840, y=680..1400 -> upper 40% head zone y=680..968
  const avoidRects = [
    { id: "actor-girl", x: 620, y: 680, w: 220, h: 720 },
    { id: "mechanism-tx1", x: 360, y: 720, w: 280, h: 320 },
  ];

  const state = evaluateExplainerOverlayState(shot, 0.5, { avoidRects });
  const cb = state.callouts[0].bounds;
  assert.equal(state.callouts[0].nudged, true);

  // Verify zero overlap with girl's upper-40% head zone (y=680..968, x=620..840)
  const headZone = { x: 620, y: 680, w: 220, h: 720 * 0.4 };
  const ox = Math.max(0, Math.min(cb.x + cb.w, headZone.x + headZone.w) - Math.max(cb.x, headZone.x));
  const oy = Math.max(0, Math.min(cb.y + cb.h, headZone.y + headZone.h) - Math.max(cb.y, headZone.y));
  assert.equal(ox * oy, 0, `Callout still overlaps head zone: ${JSON.stringify(cb)} vs ${JSON.stringify(headZone)}`);

  // Still strictly inside SAFE_OVERLAY_BOUNDS
  assert.ok(cb.x >= SAFE_OVERLAY_BOUNDS.xMin && cb.x + cb.w <= SAFE_OVERLAY_BOUNDS.xMax);
  assert.ok(cb.y >= SAFE_OVERLAY_BOUNDS.yMin && cb.y + cb.h <= SAFE_OVERLAY_BOUNDS.yMax);

  // Mechanism rect should NOT push away callout targeting the mechanism
  const mechCalloutShot = {
    id: "s2",
    key: "k2",
    t: "ชี้กลไก",
    scene: "science_lab",
    callouts: [{ text: "แกนเหล็ก", screenPos: [0.46, 0.44], at: 0, duration: 1 }],
  };
  const mechOnly = evaluateExplainerOverlayState(mechCalloutShot, 0.5, {
    avoidRects: [{ id: "mechanism-tx1", x: 360, y: 720, w: 280, h: 320 }],
  });
  assert.equal(mechOnly.callouts[0].nudged, false);
});

test("Zero-Math explainerLayout presets & universal 6 mechanisms validate with 0 overlap warnings and resolve from/to conduits", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  const shotSchema = schema.properties.shots.items;
  assert.deepEqual(shotSchema.properties.explainerLayout.enum, [
    "host-left-mech-right",
    "two-hosts-mech-center",
    "mech-closeup-solo",
    "flow-left-to-right",
  ]);
  for (const t of ["flow_conduit", "rotor_unit", "vessel_tank", "piston_pump", "process_box", "emitter_indicator"]) {
    assert.ok(shotSchema.properties.mechanisms.items.properties.type.enum.includes(t), `Missing type ${t}`);
  }

  // Zero-Math storyboard: NO actor x/z, NO mechanism pos, NO flow_conduit points[]
  const zeroMathSb = makeBaseStoryboard({
    style: "2din3dland",
    look: "toon-explainer",
    cast: {
      boy: { character: "char_ton" },
      girl: { character: "char_ploy" },
    },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ปั๊มน้ำเริ่มสูบน้ำเข้าถัง",
        scene: "science_lab",
        camera: "explainer-hero",
        explainerLayout: "host-left-mech-right",
        actors: [{ id: "boy", cast: "boy", pose: "pointing" }],
        mechanisms: [
          { id: "pump1", type: "piston_pump", strokeHz: 1.8, valveOpenAt: 0.35, label: "ปั๊มลูกสูบ" },
          { id: "ind1", type: "emitter_indicator", kind: "signal", state: "steady" },
          { id: "pipe1", type: "flow_conduit", medium: "water", from: "pump1.out", to: "ind1.in", speed: 1.5, pulseCount: 4 },
        ],
      },
      {
        id: "s2",
        key: "k2",
        t: "น้ำไหลผ่านกังหันและถังกรอง",
        scene: "science_lab",
        camera: "explainer-hero",
        explainerLayout: "flow-left-to-right",
        actors: [{ id: "boy", cast: "boy", pose: "thinking" }],
        mechanisms: [
          { id: "tank1", type: "vessel_tank", fillFrom: 0.2, fillTo: 0.9, liquidColor: "#38bdf8", cutaway: true },
          { id: "turb1", type: "rotor_unit", rpm: 40, rpmTo: 120, attachments: [{ type: "blade" }], stand: true },
          { id: "proc1", type: "process_box", state: "active", label: "กรองน้ำ" },
          { id: "pipe_a", type: "flow_conduit", medium: "water", from: "tank1", to: "turb1" },
          { id: "pipe_b", type: "flow_conduit", medium: "water", from: "turb1", to: "proc1" },
        ],
      },
      {
        id: "s3",
        key: "k3",
        t: "น้ำสะอาดพร้อมใช้งาน",
        scene: "science_lab",
        camera: "explainer-hero",
        explainerLayout: "two-hosts-mech-center",
        actors: [
          { id: "boy", cast: "boy", pose: "cheering" },
          { id: "girl", cast: "girl", pose: "waving" },
        ],
        mechanisms: [
          { id: "tank2", type: "vessel_tank", fillFrom: 0.5, fillTo: 1.0, cutaway: true },
          { id: "sig2", type: "emitter_indicator", kind: "bulb", state: "steady", cordLength: 0.45 },
          { id: "pipe_c", type: "energy_wire", medium: "electricity", from: "tank2", to: "sig2", mode: "flow" },
        ],
      },
      {
        id: "s4",
        key: "k4",
        t: "ซูมดูกลไกคู่",
        scene: "science_lab",
        camera: "explainer-hero",
        explainerLayout: "mech-closeup-solo",
        mechanisms: [
          { id: "p_solo", type: "piston_pump", strokeHz: 2.0 },
          { id: "v_solo", type: "vessel_tank", fillFrom: 0.1, fillTo: 0.8 },
          { id: "e_solo", type: "emitter_indicator", kind: "flame", state: "active" },
        ],
      },
    ],
  });

  const valRes = validateStoryboard(zeroMathSb, { engineRoot: ENGINE_ROOT });
  assert.equal(valRes.ok, true, `Expected Zero-Math storyboard valid, got: ${valRes.errors.join("; ")}`);
  assert.deepEqual(valRes.errors, []);
  assert.doesNotMatch(valRes.warnings.join("\n"), /actor-mechanism-overlap|bulb-face-overlap/i);

  // Check applyExplainerLayout directly on each preset without mutating source
  const laidOut1 = applyExplainerLayout(zeroMathSb.shots[0], { style: "2din3dland" });
  assert.equal(zeroMathSb.shots[0].actors[0].x, undefined); // non-mutating
  assert.equal(laidOut1.actors[0].x, -0.85);
  assert.deepEqual(laidOut1.mechanisms[0].pos, [0.55, 0, 0.2]);
  assert.deepEqual(laidOut1.mechanisms[1].pos, [0.55, 2.75, 0.2]);
  assert.ok(Array.isArray(laidOut1.mechanisms[2].points) && laidOut1.mechanisms[2].points.length >= 2);

  const laidOut2 = applyExplainerLayout(zeroMathSb.shots[1], { style: "2din3dland" });
  assert.ok(laidOut2.mechanisms[0].pos[0] < laidOut2.mechanisms[1].pos[0]);
  assert.ok(laidOut2.mechanisms[1].pos[0] < laidOut2.mechanisms[2].pos[0]);
  assert.ok(laidOut2.actors[0].x <= laidOut2.mechanisms[0].pos[0] - 0.55);
  assert.ok(Array.isArray(laidOut2.mechanisms[3].points) && laidOut2.mechanisms[3].points.length >= 2);
  assert.ok(Array.isArray(laidOut2.mechanisms[4].points) && laidOut2.mechanisms[4].points.length >= 2);

  const laidOut3 = applyExplainerLayout(zeroMathSb.shots[2], { style: "2din3dland" });
  assert.equal(laidOut3.actors[0].x, -1.18);
  assert.equal(laidOut3.actors[1].x, 1.18);
  assert.deepEqual(laidOut3.mechanisms[0].pos, [0, 0, 0.2]);
  assert.deepEqual(laidOut3.mechanisms[1].pos, [0, 2.75, 0.2]);
  assert.ok(Array.isArray(laidOut3.mechanisms[2].points) && laidOut3.mechanisms[2].points.length >= 2);

  const laidOut4 = applyExplainerLayout(zeroMathSb.shots[3], { style: "3d-diorama" });
  assert.equal(laidOut4.mechanisms[0].pos[0], -0.65);
  assert.equal(laidOut4.mechanisms[1].pos[0], 0.65);
  assert.equal(laidOut4.mechanisms[2].pos[1], 2.75);

  // Only fill missing pos unless force: true
  const manualShot = {
    id: "m1",
    key: "km",
    t: "manual",
    scene: "science_lab",
    explainerLayout: "host-left-mech-right",
    actors: [{ id: "boy", cast: "boy", x: -1.4, z: 0.4 }],
    mechanisms: [{ id: "tx", type: "vessel_tank", pos: [0.9, 0, 0.3] }],
  };
  const preserved = applyExplainerLayout(manualShot);
  assert.equal(preserved.actors[0].x, -1.4);
  assert.deepEqual(preserved.mechanisms[0].pos, [0.9, 0, 0.3]);
  const forced = applyExplainerLayout(manualShot, { force: true });
  assert.equal(forced.actors[0].x, -0.85);
  assert.deepEqual(forced.mechanisms[0].pos, [0.55, 0, 0.2]);

  // Reject invalid explainerLayout, medium, kind, fillFrom
  const badUniversal = makeBaseStoryboard({
    shots: [
      {
        id: "bad",
        key: "kbad",
        t: "bad",
        scene: "science_lab",
        explainerLayout: "floating-circle",
        mechanisms: [
          { type: "flow_conduit", medium: "lava", from: "", to: 123 },
          { type: "emitter_indicator", kind: "laser", state: "broken" },
          { type: "vessel_tank", fillFrom: 1.5, fillTo: -0.2 },
        ],
      },
    ],
  });
  const badRes = validateStoryboard(badUniversal, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  const badErr = badRes.errors.join("\n");
  assert.match(badErr, /explainerLayout/i);
  assert.match(badErr, /medium/i);
  assert.match(badErr, /kind/i);
  assert.match(badErr, /state/i);
  assert.match(badErr, /fillFrom/i);
  assert.match(badErr, /fillTo/i);
  assert.equal(VALID_EXPLAINER_LAYOUTS.length, 4);
});

test("Phase 3: valley_cutaway, macro cameras, cameraContinuity glide/cut, and radial Thai title outline validate cleanly", () => {
  const macroCameras = [
    "cutaway-interior",
    "cutaway-pullout",
    "macro-midground",
    "macro-landmark",
    "macro-overview",
  ];

  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  assert.deepEqual(schema.properties.shots.items.properties.cameraContinuity.enum, ["cut", "glide"]);

  for (const style of ["3d-diorama", "2din3dland"]) {
    const sb = makeBaseStoryboard({
      style,
      look: "toon-explainer",
      shots: macroCameras.map((cam, idx) => ({
        id: `m${idx + 1}`,
        key: `km${idx + 1}`,
        t: "จากห้องนอนสู่น้ำเขื่อน",
        scene: "valley_cutaway",
        camera: cam,
        cameraContinuity: idx === 0 ? "cut" : "glide",
        titleStamp: { prefix: "JOURNEY", text: "น้ำ สูบ ปั่น เขื่อน", color: "#38d9a9" },
      })),
    });

    const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
    assert.equal(res.ok, true, `Expected valley_cutaway + macro cameras valid for ${style}, got: ${res.errors.join("; ")}`);
    assert.deepEqual(res.errors, []);
  }

  // Invalid cameraContinuity rejected
  const badCont = makeBaseStoryboard({
    shots: [
      { id: "s1", key: "k1", t: "test", scene: "valley_cutaway", camera: "cutaway-interior", cameraContinuity: "teleport" },
    ],
  });
  const badRes = validateStoryboard(badCont, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  assert.match(badRes.errors.join("\n"), /cameraContinuity/i);

  // Verify .le-title-outline uses 16-angle radial text-shadow instead of raw mitered -webkit-text-stroke: 16px
  const overlaySrc = fs.readFileSync(path.join(ENGINE_ROOT, "core/render/explainer-overlay.mjs"), "utf8");
  assert.ok(overlaySrc.includes("buildRadialOutlineShadow"), "Expected radial text-shadow helper");
  assert.ok(!overlaySrc.includes("-webkit-text-stroke: 16px"), "Must not use raw 16px -webkit-text-stroke on .le-title-outline");
});

test("Phase 4: loop: true and IK actions (point_at, grab_hold, crank_target) with mechanism targets validate cleanly", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  assert.equal(schema.properties.loop.type, "boolean");
  assert.equal(schema.properties.loop.default, false);

  for (const style of ["3d-diorama", "2din3dland"]) {
    const sb = makeBaseStoryboard({
      style,
      look: "toon-explainer",
      loop: true,
      cast: {
        boy: { character: "char_ton" },
        girl: { character: "char_ploy" },
      },
      shots: [
        {
          id: "s1",
          key: "k1",
          t: "หมุนกังหันปั่นไฟ",
          scene: "valley_cutaway",
          camera: "cutaway-interior",
          explainerLayout: "host-left-mech-right",
          actors: [{ id: "boy", cast: "boy", action: "crank_target", target: "gen1" }],
          mechanisms: [{ id: "gen1", type: "rotor_unit", rpm: 30, rpmTo: 90 }],
        },
        {
          id: "s2",
          key: "k2",
          t: "ชี้ไปที่ขั้วไฟและจับท่อ",
          scene: "valley_cutaway",
          camera: "cutaway-pullout",
          cameraContinuity: "glide",
          explainerLayout: "two-hosts-mech-center",
          actors: [
            { id: "boy", cast: "boy", action: "point_at", target: "tx1.top" },
            { id: "girl", cast: "girl", action: "grab_hold", target: [0.3, 1.0, 0.2] },
          ],
          mechanisms: [{ id: "tx1", type: "transformer_core" }],
        },
      ],
    });

    const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
    assert.equal(res.ok, true, `Expected Phase 4 loop+IK valid for ${style}, got: ${res.errors.join("; ")}`);
    assert.deepEqual(res.errors, []);
    assert.deepEqual(res.warnings, []);
  }

  // Invalid loop & missing mechanism target rejected
  const badSb = makeBaseStoryboard({
    loop: "yes",
    cast: { boy: { character: "char_ton" } },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "test",
        scene: "valley_cutaway",
        actors: [{ id: "boy", cast: "boy", action: "point_at", target: "missing_mech" }],
      },
    ],
  });
  const badRes = validateStoryboard(badSb, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  assert.match(badRes.errors.join("\n"), /loop: must be a boolean/i);
  assert.match(badRes.errors.join("\n"), /target "missing_mech" does not exist/i);

  // Verify player.html passes loop in ctx and wraps t >= totalDuration
  const playerHtml = fs.readFileSync(path.join(ENGINE_ROOT, "core/render/player.html"), "utf8");
  assert.match(playerHtml, /loop:\s*isLoop/);
  assert.match(playerHtml, /rawT\s*>=\s*totalDuration/);
});

test("macroTheme accepts all 4 causal-chain themes, snaps typos, and rejects invalid values", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  assert.deepEqual(schema.properties.macroTheme.enum, [
    "power_grid",
    "water_supply",
    "internet_network",
    "generic_town",
  ]);
  assert.equal(schema.properties.macroTheme.default, "generic_town");

  for (const macroTheme of ["power_grid", "water_supply", "internet_network", "generic_town"]) {
    const sb = makeBaseStoryboard({
      style: "2din3dland",
      macroTheme,
      shots: [{ id: "s1", key: "k1", t: "ทดสอบธีม", scene: "valley_cutaway", camera: "macro-midground" }],
    });
    const res = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
    assert.equal(res.ok, true, `Expected macroTheme "${macroTheme}" valid, got: ${res.errors.join("; ")}`);
    assert.deepEqual(res.errors, []);
  }

  const badRes = validateStoryboard(makeBaseStoryboard({ macroTheme: "alien_planet" }), { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  assert.match(badRes.errors.join("\n"), /macroTheme: invalid/i);

  const snapped = sanitizeStoryboard(makeBaseStoryboard({ macroTheme: "water-supply" }), { engineRoot: ENGINE_ROOT });
  assert.equal(snapped.storyboard.macroTheme, "water_supply");
});

test("5 universal visual explanation widgets validate cleanly and reject invalid fields", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  const shotProps = schema.properties.shots.items.properties;

  for (const w of ["eraBadge", "failureMark", "crossOutTag", "magnifierBubble", "compareCard"]) {
    assert.ok(shotProps[w], `Missing ${w} in schema`);
    assert.equal(shotProps[w].additionalProperties, false);
  }
  assert.deepEqual(shotProps.eraBadge.properties.icon.enum, ["flame", "clock", "wave", "home", "flask", "leaf", "heart", "gear"]);
  assert.deepEqual(shotProps.failureMark.properties.kind.enum, ["cross", "check"]);
  assert.deepEqual(shotProps.magnifierBubble.properties.kind.enum, ["molecules", "waves_filter", "cells", "gears", "layers", "particles"]);

  const validSb = makeBaseStoryboard({
    style: "2din3dland",
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "เตาแก๊สให้ความร้อนจากด้านนอก",
        scene: "valley_cutaway",
        eraBadge: { text: "การนำความร้อน", icon: "flame", color: "#ff6b35" },
        titleStamp: { text: "ข้างนอกร้อน ข้างในดิบ", prefix: "PROBLEM" },
        failureMark: { kind: "cross", at: 0.2, duration: 0.7, screenPos: [0.5, 0.52], label: "ไหม้ก่อนสุก" },
      },
      {
        id: "s2",
        key: "k2",
        t: "ไม่ใช่อุณหภูมิ แต่คือความถี่คลื่น",
        scene: "valley_cutaway",
        eraBadge: { text: "สมมติฐาน", icon: "flask" },
        crossOutTag: { wrong: "ยิ่งร้อนยิ่งสุกไว", right: "คลื่นสั่นโมเลกุลน้ำตรงจุด", crossAt: 0.35 },
        compareCard: { leftLabel: "เตาอบ", leftValue: "20 นาที", rightLabel: "ไมโครเวฟ", rightValue: "2 นาที", ratio: 0.9, color: "#38d9a9" },
      },
      {
        id: "s3",
        key: "k3",
        t: "โมเลกุลน้ำสั่นสองพันสี่ร้อยห้าสิบล้านครั้งต่อวินาที",
        scene: "valley_cutaway",
        eraBadge: { text: "ระดับโมเลกุล", icon: "wave" },
        magnifierBubble: {
          label: "การสั่นโมเลกุลน้ำ",
          sublabel: "H2O Dipole",
          kind: "molecules",
          counterFrom: 0,
          counterTo: 2450000000,
          counterUnit: "ครั้ง/วิ",
          worldPos: [0, 1.2, 0.2],
        },
      },
      {
        id: "s4",
        key: "k4",
        t: "ตะแกรงโลหะกันคลื่นรั่ว",
        scene: "valley_cutaway",
        eraBadge: { text: "ในครัวทุกวัน", icon: "home" },
        magnifierBubble: { label: "ตาข่ายกันคลื่น", kind: "waves_filter", screenPos: [0.5, 0.48] },
        failureMark: { kind: "check", at: 0.4, screenPos: [0.7, 0.56], label: "ปลอดภัย 100%" },
      },
    ],
  });

  const okRes = validateStoryboard(validSb, { engineRoot: ENGINE_ROOT });
  assert.equal(okRes.ok, true, `Expected 5 widgets valid, got: ${okRes.errors.join("; ")}`);
  assert.deepEqual(okRes.errors, []);

  const badSb = makeBaseStoryboard({
    shots: [
      {
        id: "bad",
        key: "kbad",
        t: "test",
        scene: "pedestal",
        eraBadge: { text: "", icon: "rocket" },
        failureMark: { kind: "explode", screenPos: [1.4, 0.5], at: -0.2 },
        crossOutTag: { wrong: "", right: "", crossAt: 1.5 },
        magnifierBubble: { label: "", kind: "atoms", counterFrom: "zero", screenPos: [-0.1, 0.5] },
        compareCard: { leftLabel: "", leftValue: "1", rightLabel: "B", rightValue: "", ratio: 0.02 },
      },
    ],
  });
  const badRes = validateStoryboard(badSb, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  const errText = badRes.errors.join("\n");
  assert.match(errText, /eraBadge\.text/i);
  assert.match(errText, /eraBadge\.icon/i);
  assert.match(errText, /failureMark\.kind/i);
  assert.match(errText, /failureMark\.screenPos/i);
  assert.match(errText, /crossOutTag\.wrong/i);
  assert.match(errText, /crossOutTag\.crossAt/i);
  assert.match(errText, /magnifierBubble\.label/i);
  assert.match(errText, /magnifierBubble\.kind/i);
  assert.match(errText, /compareCard\.ratio/i);
});

test("evaluateExplainerOverlayState renders all 5 universal widgets deterministically inside SAFE_OVERLAY_BOUNDS", () => {
  // 1. eraBadge shifts default titleStamp y >= 252
  const s1 = {
    eraBadge: { text: "จุดเริ่มต้น", icon: "flame" },
    titleStamp: { text: "ทดสอบไม่ชนกัน", prefix: "EP.1" },
    failureMark: { kind: "cross", at: 0.1, duration: 0.8 },
  };
  const st1 = evaluateExplainerOverlayState(s1, 0.45);
  assert.equal(st1.eraBadge.visible, true);
  assert.equal(st1.eraBadge.bounds.x, 96);
  assert.equal(st1.eraBadge.bounds.y, 186);
  assert.ok(st1.titleStamp.bounds.y >= 252, `titleStamp y=${st1.titleStamp.bounds.y} must be >= 252 when eraBadge is present`);
  assert.ok(st1.eraBadge.bounds.y + st1.eraBadge.bounds.h <= st1.titleStamp.bounds.y);
  assert.equal(st1.failureMark.visible, true);
  assert.equal(st1.failureMark.kind, "cross");

  // 2. crossOutTag + compareCard stacking & crossAt strike-through
  const s2 = {
    eraBadge: { text: "เปรียบเทียบ", icon: "flask" },
    crossOutTag: { wrong: "ความเชื่อเดิม", right: "ความจริงใหม่", crossAt: 0.35 },
    compareCard: { leftLabel: "แบบเก่า", leftValue: "10x", rightLabel: "แบบใหม่", rightValue: "100x", ratio: 0.85 },
  };
  const st2Before = evaluateExplainerOverlayState(s2, 0.2);
  const st2After = evaluateExplainerOverlayState(s2, 0.7);
  assert.equal(st2Before.crossOutTag.crossProgress, 0);
  assert.equal(st2After.crossOutTag.crossProgress, 1);
  assert.ok(st2After.compareCard.bounds.y >= st2After.crossOutTag.bounds.y + st2After.crossOutTag.bounds.h);
  assert.equal(st2After.compareCard.ratio, 0.85);

  // 3. magnifierBubble counter formatting, all 6 kinds, and head avoidance
  for (const kind of ["molecules", "waves_filter", "cells", "gears", "layers", "particles"]) {
    const sMag = {
      eraBadge: { text: "ซูมลึก", icon: "wave" },
      magnifierBubble: {
        label: "ตัวอย่าง",
        kind,
        counterFrom: 0,
        counterTo: 2450000000,
        counterUnit: "ครั้ง/วิ",
        screenPos: [0.68, 0.42],
      },
    };
    const stMag = evaluateExplainerOverlayState(sMag, 1.0, {
      t: 2.5,
      avoidRects: [{ id: "actor-girl", x: 540, y: 620, w: 240, h: 720 }],
    });
    assert.equal(stMag.magnifierBubble.kind, kind);
    assert.equal(stMag.magnifierBubble.counterValue, 2450000000);
    assert.equal(stMag.magnifierBubble.counterFormatted, "2,450,000,000 ครั้ง/วิ");
    assert.deepEqual(evaluateExplainerOverlayState(sMag, 1.0, { t: 2.5, avoidRects: [{ id: "actor-girl", x: 540, y: 620, w: 240, h: 720 }] }), stMag);

    const rects = [stMag.eraBadge.bounds, stMag.magnifierBubble.bounds];
    for (const r of rects) {
      assert.ok(r.x >= SAFE_OVERLAY_BOUNDS.xMin && r.x + r.w <= SAFE_OVERLAY_BOUNDS.xMax, `X out of bounds: ${JSON.stringify(r)}`);
      assert.ok(r.y >= SAFE_OVERLAY_BOUNDS.yMin && r.y + r.h <= SAFE_OVERLAY_BOUNDS.yMax, `Y out of bounds: ${JSON.stringify(r)}`);
    }
    assert.deepEqual(evaluateFrameSafeArea({ t: 1, textRects: rects.map((r, i) => ({ id: `w-${i}`, ...r })), subjectRects: [] }), []);
  }
});

test("glb_hero mechanism schema and validator accept valid glb/motion/clip/targetHeight and reject invalid values", () => {
  const validSb = makeBaseStoryboard({
    look: "toon-explainer",
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "หั่นด้วยมีดเชฟ",
        scene: "valley_cutaway",
        mechanisms: [
          {
            id: "knife1",
            type: "glb_hero",
            glb: "assets/glb/props/chef_knife.glb",
            motion: "chop",
            clip: "ChopAction",
            targetHeight: 0.45,
            pos: [0.5, 0, 0.2],
          },
        ],
      },
    ],
  });
  const okRes = validateStoryboard(validSb, { engineRoot: ENGINE_ROOT });
  assert.equal(okRes.ok, true, `Expected valid glb_hero storyboard, got: ${okRes.errors.join("; ")}`);

  const badSb = makeBaseStoryboard({
    look: "toon-explainer",
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบ error",
        scene: "valley_cutaway",
        mechanisms: [
          {
            id: "bad1",
            type: "glb_hero",
            glb: "",
            motion: "explode",
            clip: "",
            targetHeight: -0.5,
          },
        ],
      },
    ],
  });
  const badRes = validateStoryboard(badSb, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  const errStr = badRes.errors.join("\n");
  assert.match(errStr, /mechanisms\[0\]\.glb/i);
  assert.match(errStr, /mechanisms\[0\]\.motion/i);
  assert.match(errStr, /mechanisms\[0\]\.clip/i);
  assert.match(errStr, /mechanisms\[0\]\.targetHeight/i);
});
