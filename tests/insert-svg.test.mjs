import test from "node:test";
import assert from "node:assert/strict";
import {
  VALID_INSERT_MOTIONS,
  evaluateInsertSvgState,
  createInsertSvgOverlay,
} from "../core/render/insert-svg.mjs";

test("VALID_INSERT_MOTIONS is frozen and lists all 5 motions", () => {
  assert.equal(Object.isFrozen(VALID_INSERT_MOTIONS), true);
  assert.deepEqual(VALID_INSERT_MOTIONS, [
    "zoom-in",
    "zoom-out",
    "pan-left",
    "pan-right",
    "static",
  ]);
});

test("evaluateInsertSvgState returns inactive when shot.insertSvg is missing or blank", () => {
  for (const shot of [undefined, null, {}, { insertSvg: "" }, { insertSvg: "   " }]) {
    const state = evaluateInsertSvgState(shot, 0.5, 1.2);
    assert.equal(state.active, false);
    assert.equal(state.opacity, 0);
    assert.equal(state.scale, 1);
    assert.equal(state.txPct, 0);
    assert.equal(state.tyPct, 0);
    assert.deepEqual(state.sfx, []);
  }
});

test("evaluateInsertSvgState handles all 5 Ken Burns motions with smoothstep endpoints", () => {
  const src = "assets/inserts/freezer-handprint.svg";

  // zoom-in: 1.0 -> 1.09
  const ziStart = evaluateInsertSvgState({ insertSvg: src, insertMotion: "zoom-in" }, 0, 0);
  const ziMid = evaluateInsertSvgState({ insertSvg: src, insertMotion: "zoom-in" }, 0.5, 1);
  const ziEnd = evaluateInsertSvgState({ insertSvg: src, insertMotion: "zoom-in" }, 1, 2);
  assert.equal(ziStart.active, true);
  assert.equal(ziStart.motion, "zoom-in");
  assert.equal(ziStart.scale, 1);
  assert.equal(ziMid.scale, 1.045);
  assert.equal(ziEnd.scale, 1.09);
  assert.equal(ziEnd.txPct, 0);
  assert.equal(ziEnd.tyPct, 0);

  // zoom-out: 1.09 -> 1.0
  const zoStart = evaluateInsertSvgState({ insertSvg: src, insertMotion: "zoom-out" }, 0, 0);
  const zoMid = evaluateInsertSvgState({ insertSvg: src, insertMotion: "zoom-out" }, 0.5, 1);
  const zoEnd = evaluateInsertSvgState({ insertSvg: src, insertMotion: "zoom-out" }, 1, 2);
  assert.equal(zoStart.scale, 1.09);
  assert.equal(zoMid.scale, 1.045);
  assert.equal(zoEnd.scale, 1);

  // pan-left: txPct +3 -> -3 at scale 1.08
  const plStart = evaluateInsertSvgState({ insertSvg: src, insertMotion: "pan-left" }, 0, 0);
  const plMid = evaluateInsertSvgState({ insertSvg: src, insertMotion: "pan-left" }, 0.5, 1);
  const plEnd = evaluateInsertSvgState({ insertSvg: src, insertMotion: "pan-left" }, 1, 2);
  assert.equal(plStart.scale, 1.08);
  assert.equal(plStart.txPct, 3);
  assert.equal(plMid.txPct, 0);
  assert.equal(plEnd.txPct, -3);
  assert.equal(plEnd.scale, 1.08);

  // pan-right: txPct -3 -> +3 at scale 1.08
  const prStart = evaluateInsertSvgState({ insertSvg: src, insertMotion: "pan-right" }, 0, 0);
  const prMid = evaluateInsertSvgState({ insertSvg: src, insertMotion: "pan-right" }, 0.5, 1);
  const prEnd = evaluateInsertSvgState({ insertSvg: src, insertMotion: "pan-right" }, 1, 2);
  assert.equal(prStart.scale, 1.08);
  assert.equal(prStart.txPct, -3);
  assert.equal(prMid.txPct, 0);
  assert.equal(prEnd.txPct, 3);
  assert.equal(prEnd.scale, 1.08);

  // static: scale 1.0, tx/ty 0
  const stStart = evaluateInsertSvgState({ insertSvg: src, insertMotion: "static" }, 0, 0);
  const stEnd = evaluateInsertSvgState({ insertSvg: src, insertMotion: "static" }, 1, 2);
  assert.equal(stStart.scale, 1);
  assert.equal(stEnd.scale, 1);
  assert.equal(stStart.txPct, 0);
  assert.equal(stEnd.txPct, 0);
  assert.equal(stStart.tyPct, 0);
  assert.equal(stEnd.tyPct, 0);

  // unknown motion defaults safely to zoom-in
  const unk = evaluateInsertSvgState({ insertSvg: src, insertMotion: "spin-wildly" }, 1, 2);
  assert.equal(unk.motion, "zoom-in");
  assert.equal(unk.scale, 1.09);
});

test("evaluateInsertSvgState fades in over first 8% and holds at 1", () => {
  const shot = { insertSvg: "assets/inserts/rule-card.svg", insertMotion: "static" };
  const s0 = evaluateInsertSvgState(shot, 0, 0);
  const s4 = evaluateInsertSvgState(shot, 0.04, 0.1);
  const s8 = evaluateInsertSvgState(shot, 0.08, 0.2);
  const s50 = evaluateInsertSvgState(shot, 0.5, 1.0);
  const s100 = evaluateInsertSvgState(shot, 1.0, 2.0);

  assert.equal(s0.opacity, 0);
  assert.ok(s4.opacity > 0 && s4.opacity < 1, `expected midpoint fade opacity, got ${s4.opacity}`);
  assert.equal(s8.opacity, 1);
  assert.equal(s50.opacity, 1);
  assert.equal(s100.opacity, 1);
});

test("evaluateInsertSvgState evaluates insertSfxText timing and pop-in overshoot", () => {
  const shot = {
    insertSvg: "assets/inserts/phone-call.svg",
    insertMotion: "zoom-in",
    insertSfxText: [
      { text: "ก๊อก ก๊อก", x: 28, y: 24, at: 0.2, color: "#ff5c5c" },
      { text: "ติ๊ดดด", at: 0.6 },
      { text: "   " }, // ignored blank
    ],
  };

  const before = evaluateInsertSvgState(shot, 0.15, 0.3);
  assert.equal(before.sfx.length, 2);
  assert.equal(before.sfx[0].visible, false);
  assert.equal(before.sfx[0].scale, 0);
  assert.equal(before.sfx[0].text, "ก๊อก ก๊อก");
  assert.equal(before.sfx[0].xPct, 28);
  assert.equal(before.sfx[0].yPct, 24);
  assert.equal(before.sfx[0].color, "#ff5c5c");
  assert.equal(before.sfx[1].visible, false);
  assert.equal(before.sfx[1].text, "ติ๊ดดด");

  // During pop window: overshoot > 1
  const popMid = evaluateInsertSvgState(shot, 0.26, 0.52);
  assert.equal(popMid.sfx[0].visible, true);
  assert.ok(popMid.sfx[0].scale > 1, `expected overshoot scale > 1, got ${popMid.sfx[0].scale}`);
  assert.equal(popMid.sfx[1].visible, false);

  // After pop window settles: scale === 1
  const settled = evaluateInsertSvgState(shot, 0.85, 1.7);
  assert.equal(settled.sfx[0].visible, true);
  assert.equal(settled.sfx[0].scale, 1);
  assert.equal(settled.sfx[1].visible, true);
  assert.equal(settled.sfx[1].scale, 1);
  assert.equal(settled.sfx[1].xPct, 50);
  assert.equal(settled.sfx[1].yPct, 35);
  assert.equal(settled.sfx[1].color, "#ffd23f");
});

test("evaluateInsertSvgState is pure and deterministic", () => {
  const shot = {
    insertSvg: "assets/inserts/footprints.svg",
    insertMotion: "pan-right",
    insertSfxText: [{ text: "ตึก ตัก", x: 70, y: 40, at: 0.3, color: "#ffd23f" }],
  };
  const a = evaluateInsertSvgState(shot, 0.34, 0.85);
  const b = evaluateInsertSvgState(shot, 0.34, 0.85);
  assert.deepEqual(a, b);
});

test("createInsertSvgOverlay is a safe no-op without document", () => {
  assert.equal(typeof document, "undefined");
  const overlay = createInsertSvgOverlay(null);
  assert.equal(typeof overlay.update, "function");
  assert.equal(typeof overlay.destroy, "function");
  assert.doesNotThrow(() => {
    overlay.update({ insertSvg: "assets/inserts/title.svg" }, 0.5, 1.0, (p) => `/${p}`);
    overlay.destroy();
  });
});
