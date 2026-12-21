import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  SVG_MAX_BYTES,
  SVG_MAX_NODES,
  validateSvgXml,
} from "../core/qa/svg-guard.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";
import {
  VALID_SVG_PROP_MOTIONS,
  VALID_SVG_ATTACH_PARTS,
  evaluateSvgPropMotion,
} from "../styles/2din3dland/svgPropBillboard.js";

function makeSvgWithNodes(count, extra = "") {
  const rects = Array.from(
    { length: count },
    (_, i) => `<rect x="${(i % 10) * 10}" y="${Math.floor(i / 10) * 10}" width="8" height="8" fill="#38bdf8"/>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${rects}${extra}</svg>`;
}

function makeBaseStoryboard(shotOverrides = {}) {
  return {
    meta: { title: "SVG Free Motion Test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบโมชัน",
        scene: "living_room",
        ...shotOverrides,
      },
    ],
  };
}

function withTempSvgProject(fn) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lightengine-svg-motion-"));
  const svgDir = path.join(tmpDir, "assets", "svg");
  fs.mkdirSync(svgDir, { recursive: true });
  const backdropFile = path.join(svgDir, "backdrop.svg");
  const propFile = path.join(svgDir, "plush.svg");
  fs.writeFileSync(backdropFile, makeSvgWithNodes(2), "utf8");
  fs.writeFileSync(propFile, makeSvgWithNodes(2), "utf8");
  try {
    return fn(tmpDir);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test("svg-guard limits are upgraded to 64 KB and 180 nodes", () => {
  assert.equal(SVG_MAX_BYTES, 64 * 1024);
  assert.equal(SVG_MAX_NODES, 180);
});

test("validateSvgXml accepts 120-node SVG and still enforces security rules and 180-node cap", () => {
  // 1 root <svg> + 119 <rect> = 120 nodes
  const ok120 = validateSvgXml(makeSvgWithNodes(119), { label: "nodes-120.svg" });
  assert.equal(ok120.ok, true, `expected 120-node SVG to pass, got: ${ok120.errors?.join("; ")}`);

  // Security rules remain active
  const scriptRes = validateSvgXml(
    makeSvgWithNodes(1, "<script>alert(1)</script>"),
    { label: "script.svg" },
  );
  assert.equal(scriptRes.ok, false);

  const onloadRes = validateSvgXml(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)"><rect width="10" height="10"/></svg>`,
    { label: "onload.svg" },
  );
  assert.equal(onloadRes.ok, false);

  const foreignObjRes = validateSvgXml(
    makeSvgWithNodes(1, "<foreignObject width='10' height='10'></foreignObject>"),
    { label: "foreign.svg" },
  );
  assert.equal(foreignObjRes.ok, false);

  const httpRes = validateSvgXml(
    makeSvgWithNodes(1, `<image href="http://example.com/a.png" width="10" height="10"/>`),
    { label: "http.svg" },
  );
  assert.equal(httpRes.ok, false);

  const httpsRes = validateSvgXml(
    makeSvgWithNodes(1, `<image href="https://example.com/a.png" width="10" height="10"/>`),
    { label: "https.svg" },
  );
  assert.equal(httpsRes.ok, false);

  // 181 <rect> nodes (> 180 cap)
  const overLimit = validateSvgXml(makeSvgWithNodes(181), { label: "nodes-181.svg" });
  assert.equal(overLimit.ok, false, "expected 181-node SVG to fail");
});

test("evaluateSvgPropMotion exports expected enums and static default", () => {
  assert.deepEqual(VALID_SVG_PROP_MOTIONS, ["none", "bob", "float", "spin", "wobble", "pulse", "bounce"]);
  assert.deepEqual(VALID_SVG_ATTACH_PARTS, ["head", "right_hand", "left_hand", "center"]);

  const res = evaluateSvgPropMotion({}, { x: 1.5, y: 0.4, z: -2.0, rotationY: 0.3 }, 0.5, 1.2);
  assert.equal(res.x, 1.5);
  assert.equal(res.y, 0.4);
  assert.equal(res.z, -2.0);
  assert.equal(res.rotationY, 0.3);
  assert.equal(res.rotationZ, 0);
  assert.equal(res.scaleMul, 1);
  assert.equal(res.attached, false);
});

test("evaluateSvgPropMotion handles from->to smoothstep interpolation, arcHeight peak, and tumble", () => {
  const spec = {
    from: [0, 0, 0],
    to: [4, 2, -2],
    moveStart: 0,
    moveEnd: 1,
    arcHeight: 1.5,
    tumble: 2,
  };

  const at0 = evaluateSvgPropMotion(spec, {}, 0, 0);
  assert.equal(at0.x, 0);
  assert.equal(at0.y, 0);
  assert.equal(at0.z, 0);
  assert.equal(at0.rotationZ, 0);
  assert.equal(at0.attached, false);

  // Smoothstep at u = 0.25 => 0.25^2 * (3 - 0.5) = 0.15625
  const at25 = evaluateSvgPropMotion(spec, {}, 0.25, 0);
  assert.ok(Math.abs(at25.x - 4 * 0.15625) < 1e-6);
  assert.ok(Math.abs(at25.z - (-2) * 0.15625) < 1e-6);
  assert.ok(Math.abs(at25.y - (2 * 0.15625 + Math.sin(0.25 * Math.PI) * 1.5)) < 1e-6);

  // Midpoint u = 0.5 => smoothstep = 0.5, sin(pi/2) = 1.0 (peak arcHeight)
  const at50 = evaluateSvgPropMotion(spec, {}, 0.5, 0);
  assert.ok(Math.abs(at50.x - 2) < 1e-6);
  assert.ok(Math.abs(at50.z - (-1)) < 1e-6);
  assert.ok(Math.abs(at50.y - (1 + 1.5)) < 1e-6);
  assert.ok(Math.abs(at50.rotationZ - (0.5 * Math.PI * 2 * 2)) < 1e-6);

  const at100 = evaluateSvgPropMotion(spec, {}, 1, 0);
  assert.ok(Math.abs(at100.x - 4) < 1e-6);
  assert.ok(Math.abs(at100.y - 2) < 1e-6);
  assert.ok(Math.abs(at100.z - (-2)) < 1e-6);
  assert.ok(Math.abs(at100.rotationZ - (Math.PI * 4)) < 1e-6);
});

test("evaluateSvgPropMotion handles attachTo + attachPart with custom attachOffset", () => {
  const actorStates = new Map([
    ["hero", { x: 1.0, y: 0.2, z: -1.0, scale: 1.0 }],
  ]);

  const head = evaluateSvgPropMotion(
    { attachTo: "hero", attachPart: "head", attachOffset: [0.1, 0.2, 0.05] },
    {},
    0.5,
    0,
    actorStates,
  );
  assert.equal(head.attached, true);
  assert.ok(Math.abs(head.x - 1.1) < 1e-6);
  assert.ok(Math.abs(head.y - (0.2 + 1.62 + 0.2)) < 1e-6);
  assert.ok(Math.abs(head.z - (-1.0 + 0.06 + 0.05)) < 1e-6);

  const rHand = evaluateSvgPropMotion(
    { attachTo: "hero", attachPart: "right_hand" },
    {},
    0.5,
    0,
    actorStates,
  );
  assert.equal(rHand.attached, true);
  assert.ok(Math.abs(rHand.x - 1.42) < 1e-6);
  assert.ok(Math.abs(rHand.y - 1.18) < 1e-6);
  assert.ok(Math.abs(rHand.z - (-0.88)) < 1e-6);

  const lHand = evaluateSvgPropMotion(
    { attachTo: "hero", attachPart: "left_hand" },
    {},
    0.5,
    0,
    actorStates,
  );
  assert.equal(lHand.attached, true);
  assert.ok(Math.abs(lHand.x - 0.58) < 1e-6);
  assert.ok(Math.abs(lHand.y - 1.18) < 1e-6);
  assert.ok(Math.abs(lHand.z - (-0.88)) < 1e-6);

  const center = evaluateSvgPropMotion(
    { attachTo: "hero", attachPart: "center" },
    {},
    0.5,
    0,
    actorStates,
  );
  assert.equal(center.attached, true);
  assert.ok(Math.abs(center.x - 1.0) < 1e-6);
  assert.ok(Math.abs(center.y - 1.1) < 1e-6);
  assert.ok(Math.abs(center.z - (-0.92)) < 1e-6);
});

test("evaluateSvgPropMotion handles combined flight-then-attach transition", () => {
  const actorStates = new Map([
    ["somchai", { x: 2.0, y: 0.0, z: 0.0, scale: 1.0 }],
  ]);
  const spec = {
    from: [-2, 0.5, 0],
    to: [2, 1.62, 0.06],
    moveStart: 0,
    moveEnd: 0.65,
    arcHeight: 1.2,
    tumble: 1,
    attachTo: "somchai",
    attachPart: "head",
    attachStart: 0.65,
  };

  // During flight (before attachStart)
  const flying = evaluateSvgPropMotion(spec, {}, 0.325, 0.5, actorStates);
  assert.equal(flying.attached, false);
  assert.ok(Math.abs(flying.x - 0) < 1e-6); // smoothstep(0.5) between -2 and 2
  assert.ok(flying.y > 1.8, `expected arc lift during flight, got y=${flying.y}`);
  assert.ok(Math.abs(flying.rotationZ - Math.PI) < 1e-6);

  // At and after attachStart
  const landed = evaluateSvgPropMotion(spec, {}, 0.65, 1.0, actorStates);
  assert.equal(landed.attached, true);
  assert.ok(Math.abs(landed.x - 2.0) < 1e-6);
  assert.ok(Math.abs(landed.y - 1.62) < 1e-6);
  assert.ok(Math.abs(landed.z - 0.06) < 1e-6);

  // Actor moves later -> prop follows
  actorStates.set("somchai", { x: 3.5, y: 0.0, z: 0.4, scale: 1.0 });
  const following = evaluateSvgPropMotion(spec, {}, 0.9, 1.4, actorStates);
  assert.equal(following.attached, true);
  assert.ok(Math.abs(following.x - 3.5) < 1e-6);
  assert.ok(Math.abs(following.z - 0.46) < 1e-6);
});

test("evaluateSvgPropMotion applies bob, float, bounce, spin, wobble, and pulse modes", () => {
  const base = { x: 0, y: 1, z: 0 };
  const t = 0.5;

  const bob = evaluateSvgPropMotion({ motion: "bob", motionSpeed: 1, motionAmp: 1 }, base, 0.5, t);
  assert.ok(Math.abs(bob.y - (1 + Math.sin(t * 3.2) * 0.09)) < 1e-6);

  const flt = evaluateSvgPropMotion({ motion: "float", motionSpeed: 1, motionAmp: 1 }, base, 0.5, t);
  assert.ok(Math.abs(flt.y - (1 + Math.sin(t * 2.0) * 0.14)) < 1e-6);
  assert.ok(Math.abs(flt.rotationZ - Math.sin(t * 1.4) * 0.06) < 1e-6);

  const bounce = evaluateSvgPropMotion({ motion: "bounce", motionSpeed: 1, motionAmp: 1 }, base, 0.5, t);
  assert.ok(Math.abs(bounce.y - (1 + Math.abs(Math.sin(t * 4.5)) * 0.18)) < 1e-6);

  const spin = evaluateSvgPropMotion({ motion: "spin", motionSpeed: 1, motionAmp: 1 }, base, 0.5, t);
  assert.ok(Math.abs(spin.rotationZ - (t * Math.PI * 1.2)) < 1e-6);

  const wobble = evaluateSvgPropMotion({ motion: "wobble", motionSpeed: 1, motionAmp: 1 }, base, 0.5, t);
  assert.ok(Math.abs(wobble.rotationZ - Math.sin(t * 5.0) * 0.14) < 1e-6);

  const pulse = evaluateSvgPropMotion({ motion: "pulse", motionSpeed: 1, motionAmp: 1 }, base, 0.5, t);
  assert.ok(Math.abs(pulse.scaleMul - (1 + Math.sin(t * 4.0) * 0.1)) < 1e-6);
});

test("validateStoryboard validates shot.backdropSvg and prop motion/attach fields", () => {
  withTempSvgProject((projectDir) => {
    const validSb = makeBaseStoryboard({
      backdropSvg: "assets/svg/backdrop.svg",
      backdropHeight: 12,
      backdropY: -0.2,
      backdropZ: -5.5,
      props: [
        {
          svg: "assets/svg/plush.svg",
          at: "center",
          from: [-2, 0.5, 0],
          to: [1, 1.6, 0.1],
          moveStart: 0,
          moveEnd: 0.65,
          arcHeight: 1.2,
          tumble: 2,
          motion: "bob",
          motionSpeed: 1.2,
          motionAmp: 0.8,
          attachTo: "hero",
          attachPart: "head",
          attachOffset: [0, 0.1, 0],
          attachStart: 0.65,
          attachEnd: 1,
        },
      ],
    });
    const validRes = validateStoryboard(validSb, { projectDir });
    assert.equal(
      validRes.ok,
      true,
      `expected valid storyboard to pass, got: ${validRes.errors?.join(" | ")}`,
    );

    const badMotion = makeBaseStoryboard({
      props: [{ svg: "assets/svg/plush.svg", motion: "teleport" }],
    });
    const badMotionRes = validateStoryboard(badMotion, { projectDir });
    assert.equal(badMotionRes.ok, false, "expected invalid motion to fail");

    const badAttachPart = makeBaseStoryboard({
      props: [{ svg: "assets/svg/plush.svg", attachTo: "hero", attachPart: "elbow" }],
    });
    const badAttachPartRes = validateStoryboard(badAttachPart, { projectDir });
    assert.equal(badAttachPartRes.ok, false, "expected invalid attachPart to fail");

    const badFromLen = makeBaseStoryboard({
      props: [{ svg: "assets/svg/plush.svg", from: [0, 1], to: [1, 2, 3] }],
    });
    const badFromLenRes = validateStoryboard(badFromLen, { projectDir });
    assert.equal(badFromLenRes.ok, false, "expected from with length 2 to fail");
  });
});
