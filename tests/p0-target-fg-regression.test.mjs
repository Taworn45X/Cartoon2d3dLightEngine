import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { compileBeatSheet } from "../core/director/compile-beats.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function makeBaseV2Beats(shotOverrides = {}) {
  return {
    version: 2,
    title: "P0 Target Foreground Regression",
    aspect: "9:16",
    seed: 12,
    assets: {
      chief: "cast/chief",
      "ban-sign": "assets/svg/ban-sign.svg",
    },
    beats: [
      {
        id: "s2",
        sec: 2.5,
        scene: "village_square",
        actor: "chief",
        action: "point_at",
        foreground: "ban-sign",
        text: "ผู้ใหญ่บ้านชี้ป้ายห้ามฮัส",
        show: "ปลายนิ้วชี้ที่ป้ายห้ามฮัส",
        ...shotOverrides,
      },
    ],
  };
}

test("compileBeatSheet v2 forwards beat.target onto actor and shot", () => {
  const sb = compileBeatSheet(makeBaseV2Beats({ target: "ban-sign.label" }));
  const s2 = sb.shots[0];
  assert.equal(s2.id, "s2");
  assert.equal(s2.target, "ban-sign.label");
  assert.equal(s2.actors[0].id, "chief");
  assert.equal(s2.actors[0].action, "point_at");
  assert.equal(s2.actors[0].target, "ban-sign.label");
  assert.equal(s2.foreground, "ban-sign");
});

test("compileBeatSheet v2 clones array target coordinates onto actor and shot", () => {
  const coords = [0.4, 1.35, -0.6];
  const sb = compileBeatSheet(makeBaseV2Beats({ target: coords }));
  const s2 = sb.shots[0];
  assert.deepEqual(s2.actors[0].target, coords);
  assert.notEqual(s2.actors[0].target, coords);
  assert.deepEqual(s2.target, coords);
  assert.notEqual(s2.target, coords);
});

test("validateStoryboard fails on s2 / chief / point_at / target missing in v2", () => {
  const sb = compileBeatSheet(makeBaseV2Beats({ scene: "corridor" }));
  const res = validateStoryboard(sb, { strict: true });
  assert.equal(res.ok, false);
  assert.ok(
    res.errors.includes("s2 / chief / point_at / target missing"),
    `Expected exact error "s2 / chief / point_at / target missing", got: ${res.errors.join("; ")}`
  );
});

test("validateStoryboard fails on empty string or invalid array target for v2 point_at", () => {
  const sbEmpty = compileBeatSheet(makeBaseV2Beats({ scene: "corridor", target: "   " }));
  const resEmpty = validateStoryboard(sbEmpty, { strict: true });
  assert.equal(resEmpty.ok, false);
  assert.ok(
    resEmpty.errors.includes("s2 / chief / point_at / target missing"),
    `Expected missing error for blank target, got: ${resEmpty.errors.join("; ")}`
  );

  const sbBadArr = compileBeatSheet(makeBaseV2Beats({ scene: "corridor", target: [1, 2] }));
  const resBadArr = validateStoryboard(sbBadArr, { strict: true });
  assert.equal(resBadArr.ok, false);
  assert.ok(
    resBadArr.errors.includes("s2 / chief / point_at / target missing"),
    `Expected missing error for 2-element array target, got: ${resBadArr.errors.join("; ")}`
  );
});

test("validateStoryboard passes when v2 point_at has valid asset/anchor key or [x,y,z] target", () => {
  const sbAnchor = compileBeatSheet(
    makeBaseV2Beats({ scene: "corridor", target: "ban-sign.label" })
  );
  sbAnchor.mood = "tense";
  sbAnchor.cast.chief = { character: "char_ton" };
  const resAnchor = validateStoryboard(sbAnchor, { strict: true });
  assert.equal(resAnchor.ok, true, resAnchor.errors.join("; "));

  const sbVec3 = compileBeatSheet(
    makeBaseV2Beats({ scene: "corridor", target: [-0.8, 1.2, 0.5] })
  );
  sbVec3.mood = "tense";
  sbVec3.cast.chief = { character: "char_ton" };
  const resVec3 = validateStoryboard(sbVec3, { strict: true });
  assert.equal(resVec3.ok, true, resVec3.errors.join("; "));
});

test("player.html renders asset-keyed foreground SVG overlay, suppresses 3D railing placeholder, and accumulates shot.sec in fallback timing", () => {
  const playerPath = path.join(ENGINE_ROOT, "core", "render", "player.html");
  const html = fs.readFileSync(playerPath, "utf8");

  assert.match(html, /id="foreground-svg-overlay"/);
  assert.match(html, /id="foreground-svg-img"/);
  assert.match(html, /BUILTIN_FG_MODES/);
  assert.match(html, /foreground:\s*"none"/);
  assert.match(html, /cursor\s*\+=\s*dur/);
  assert.doesNotMatch(html, /start:\s*i\s*\*\s*3/);
});
