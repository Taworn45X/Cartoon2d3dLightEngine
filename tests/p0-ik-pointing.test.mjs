import test from "node:test";
import assert from "node:assert/strict";

import {
  isAssetForegroundKey,
  resolveForegroundMode,
  resolveNamedIkTargetPos,
} from "../styles/2din3dland/engine.js";
import { resolveActorIkTarget } from "../styles/3d-diorama/character-ik.js";

test("custom asset foreground suppresses built-in 3D placeholder prop", () => {
  const assets = { "ban-sign": "assets/svg/ban-sign.svg" };

  assert.equal(isAssetForegroundKey("ban-sign", assets), true);
  assert.equal(resolveForegroundMode("ban-sign", assets), "none");

  assert.equal(isAssetForegroundKey("railing", assets), false);
  assert.equal(resolveForegroundMode("railing", assets), "railing");
  assert.equal(resolveForegroundMode("bush", assets), "bush");
  assert.equal(resolveForegroundMode("auto", assets), "auto");
  assert.equal(resolveForegroundMode("none", assets), "none");
  assert.equal(resolveForegroundMode(undefined, assets), "none");
});

test("old actor without target produces inactive IK", () => {
  const shot = {
    id: "s2",
    scene: "isaan_village",
    foreground: "ban-sign",
    durationSec: 2.5,
  };
  const oldActor = {
    id: "chief",
    x: 0.4,
    y: 0,
    z: 0,
    rotationY: 0,
    activeAction: "point_at",
  };

  const ik = resolveActorIkTarget(oldActor, shot, 0.5, 1.25);
  assert.equal(ik.active, false);
  assert.equal(ik.targetPos, null);
});

test("named target 'ban-sign.label' resolves to finite left-side coordinate and activates IK", () => {
  const assets = { "ban-sign": "assets/svg/ban-sign.svg" };
  const shot = {
    id: "s2",
    scene: "isaan_village",
    foreground: "ban-sign",
    durationSec: 2.5,
  };
  const chief = {
    id: "chief",
    x: 0.4,
    y: 0,
    z: 0,
    rotationY: 0,
    activeAction: "point_at",
    target: "ban-sign.label",
  };

  const resolvedTarget = resolveNamedIkTargetPos(chief.target, chief, shot, {
    assets,
    camRight: { x: 1, z: 0 },
    bodyHeight: 1.0,
  });

  assert.ok(Array.isArray(resolvedTarget) && resolvedTarget.length === 3);
  for (const n of resolvedTarget) {
    assert.equal(typeof n, "number");
    assert.ok(Number.isFinite(n), `expected finite coordinate, got ${n}`);
  }
  assert.ok(resolvedTarget[0] < chief.x, `expected left-side X < ${chief.x}, got ${resolvedTarget[0]}`);

  const ik = resolveActorIkTarget(
    { ...chief, target: resolvedTarget, activeTarget: resolvedTarget },
    shot,
    0.5,
    1.25,
    { durationSec: 2.5, bodyHeight: 1.0 }
  );

  assert.equal(ik.active, true);
  assert.equal(ik.mode, "point_at");
  assert.equal(ik.side, "left");
  assert.deepEqual(ik.targetPos, resolvedTarget);
  assert.ok(Number.isFinite(ik.aimAngle2D));
});

test("named target 'ban-sign' and dotted registered propPlacement resolve cleanly", () => {
  const assets = { "ban-sign": "assets/svg/ban-sign.svg" };
  const shot = { id: "s2", scene: "isaan_village", foreground: "ban-sign" };
  const chief = { id: "chief", x: 0.2, y: 0, z: 0.1, activeAction: "point_at" };

  const signTarget = resolveNamedIkTargetPos("ban-sign", chief, shot, {
    assets,
    camRight: { x: 1, z: 0 },
  });
  assert.ok(Array.isArray(signTarget));
  assert.ok(signTarget[0] < chief.x);

  const ikSign = resolveActorIkTarget(
    { ...chief, target: signTarget, activeTarget: signTarget },
    shot,
    0.3,
    0.75
  );
  assert.equal(ikSign.active, true);

  const propPlacements = new Map([["village-sign", { x: -1.5, y: 0.1, z: 0.2 }]]);
  const propTarget = resolveNamedIkTargetPos("village-sign.label", chief, shot, {
    propPlacements,
  });
  assert.deepEqual(propTarget, [-1.5, 1.05, 0.2]);
});
