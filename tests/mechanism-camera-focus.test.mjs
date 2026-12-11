import test from "node:test";
import assert from "node:assert/strict";
import { resolveMechanismCameraFocus, evaluate2d3dCamera, computeActorCentroid } from "../styles/2din3dland/camera2d3d.js";
import { validateStoryboard } from "../core/qa/validate.mjs";

test("focus tracks a moving potato in the stage coordinate system", () => {
  const shot = { mechanisms: [{ id: "food", type: "cut_potato", pos: [0, 1, 0], posTo: [2, 1, 0], scale: 0.4 }] };
  const focus = resolveMechanismCameraFocus(shot, "food", 0.5, [3, 0, 0]);
  assert.ok(Math.abs(focus.point[0] - 4) < 1e-6);
  assert.ok(focus.halfWidth > 0);
});

test("focus resolves a socket on a different mechanism and rejects unknown references", () => {
  const shot = { mechanisms: [{ id: "pump", type: "piston_pump", pos: [1, 0, 0] }] };
  const center = resolveMechanismCameraFocus(shot, "pump", 0);
  const top = resolveMechanismCameraFocus(shot, "pump.top", 0);
  assert.ok(top.point[1] > center.point[1]);
  assert.equal(resolveMechanismCameraFocus(shot, "pump.missing", 0), null);
  assert.equal(resolveMechanismCameraFocus(shot, "missing", 0), null);
});

test("focus follows the moving knife grip and rejects an absent knife", () => {
  const shot = { mechanisms: [{ id: "food", type: "cut_potato", pos: [0, 1, 0], showKnife: true }] };
  const start = resolveMechanismCameraFocus(shot, "food.knife", 0);
  const end = resolveMechanismCameraFocus(shot, "food.knife", 1);
  assert.ok(start && end);
  assert.ok(Math.abs(start.point[1] - end.point[1] - 0.48) < 1e-6);
  shot.mechanisms[0].showKnife = false;
  assert.equal(resolveMechanismCameraFocus(shot, "food.knife", 0), null);
});

test("insert camera sizes distance to the focus object's projected bounds", () => {
  const bounds = computeActorCentroid([{ x: 0, y: 0, z: 0, halfW: 1, height: 2, halfD: 0.5 }]);
  const rail = { basePos: [0, 1.6, 7], baseTarget: [0, 1, 0], fov: 54 };
  const options = { insertPoint: [0, 1, 0], aspect: 9 / 16, fovDeg: 54 };
  const small = evaluate2d3dCamera("insert", rail, 0.5, 1, bounds, null, { ...options, insertHalfWidth: 0.25, insertHalfHeight: 0.25 });
  const large = evaluate2d3dCamera("insert", rail, 0.5, 1, bounds, null, { ...options, insertHalfWidth: 1.2, insertHalfHeight: 1.0 });
  assert.ok(large.position[2] > small.position[2]);
});

test("validation rejects missing focus references and nonexistent sockets", () => {
  const sb = {
    meta: { title: "Focus test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland", mood: "warm", voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0" } },
    shots: [{ id: "s1", key: "b1", t: "ดูปั๊ม", scene: "science_lab", camera: "insert",
      actors: [{ id: "mint", cast: "mint" }], mechanisms: [{ id: "pump", type: "piston_pump" }] }],
  };
  for (const valid of ["mint", "pump", "pump.top", "face"]) {
    sb.shots[0].focusTarget = valid;
    assert.ok(validateStoryboard(sb).ok, valid);
  }
  for (const invalid of ["absent", "pump.missing", "pump.knife"]) {
    sb.shots[0].focusTarget = invalid;
    assert.ok(validateStoryboard(sb).errors.some((e) => e.includes("focusTarget")), invalid);
  }
});
