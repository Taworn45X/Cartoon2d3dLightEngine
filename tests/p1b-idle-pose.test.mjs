import test from "node:test";
import assert from "node:assert/strict";

import {
  computeActingLocalOffsets,
  computeCharacterRigMetrics,
  computeElbow2D,
  computeStandingIdleArms,
  drawCharacter2D,
  resolveSingleHandHoldFreeArm,
} from "../styles/shared-2d/character2d.js";
import { planActionActing } from "../styles/shared-animation/acting-planner.js";

const BUILDS = ["slim", "regular", "broad", "stout", "kid"];
const STYLES = ["deadpan", "natural", "expressive"];

function makeRigInputs(build = "regular", acting = null, facingDir = 1) {
  const m = computeCharacterRigMetrics({ body: { build, height: 1, headScale: 1 } });
  const off = computeActingLocalOffsets(acting, {
    facingDir,
    torsoW: m.local.torsoW,
    allowContrapposto: true,
  });
  const lShY = m.local.shoulderY + 11 - off.shoulderLiftPx - off.shoulderTiltPx;
  const rShY = m.local.shoulderY + 11 - off.shoulderLiftPx + off.shoulderTiltPx;
  return {
    shL: m.local.shL,
    shR: m.local.shR,
    shoulderY: m.local.shoulderY,
    hipY: m.local.hipY,
    torsoW: m.local.torsoW,
    lShY,
    rShY,
    upperLen: m.local.upperLen,
    lowerLen: m.local.lowerLen,
    armReach: m.local.armReach,
    off,
  };
}

function measureArm(shX, shY, hand, bendDir, upperLen, lowerLen, sideSign) {
  const elbow = computeElbow2D(shX, shY, hand[0], hand[1], bendDir, upperLen, lowerLen);
  const bowOut = (elbow[0] - shX) * sideSign;
  const forearmInwardDeg = Math.atan2((elbow[0] - hand[0]) * sideSign, hand[1] - elbow[1]) * (180 / Math.PI);
  const dist = Math.hypot(hand[0] - shX, hand[1] - shY);
  return { elbow, bowOut, forearmInwardDeg, dist };
}

function createNoopCtx() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const target = {
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    fillRect: noop,
    strokeRect: noop,
    setLineDash: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return noop;
    },
    set(obj, prop, value) {
      obj[prop] = value;
      return true;
    },
  });
}

test("legacy mode preserves prior standing resting arm coordinates bit-identically (COMPAT)", () => {
  const r = makeRigInputs("regular", null, 1);
  for (const t of [0, 0.75, 2.3]) {
    const ph = 1.37;
    const out = computeStandingIdleArms({
      pose: "idle",
      shL: r.shL,
      shR: r.shR,
      shoulderY: r.shoulderY,
      lShY: r.lShY,
      rShY: r.rShY,
      armReach: r.armReach,
      t,
      ph,
      facingDir: 1,
      acting: null,
    });
    assert.equal(out.mode, "legacy");
    assert.equal(out.lBend, 1);
    assert.equal(out.rBend, -1);
    assert.deepEqual(out.lHand, [r.shL - 10, r.shoulderY + 93 + Math.sin(t * 1.8 + ph) * 2.5]);
    assert.deepEqual(out.rHand, [r.shR + 14, r.shoulderY + 91 + Math.cos(t * 1.6 + ph) * 2.5]);
  }
});

test("preview standing idle drops arms relaxed at sides instead of symmetrical akimbo across all builds", () => {
  for (const build of BUILDS) {
    const acting = planActionActing({
      mode: "preview",
      action: "idle",
      start: 0,
      end: 3.0,
      t: 0.6,
      actingStyle: "natural",
      facingDir: 1,
    });
    const legR = makeRigInputs(build, null, 1);
    const preR = makeRigInputs(build, acting, 1);

    const legacyArms = computeStandingIdleArms({
      pose: "idle",
      ...legR,
      t: 0.6,
      ph: 0,
      facingDir: 1,
      acting: null,
    });
    const previewArms = computeStandingIdleArms({
      pose: "idle",
      ...preR,
      t: 0.6,
      ph: 0,
      facingDir: 1,
      acting,
    });

    assert.equal(previewArms.mode, "relaxed_idle");

    const legL = measureArm(legR.shL, legR.lShY, legacyArms.lHand, legacyArms.lBend, legR.upperLen, legR.lowerLen, -1);
    const legRight = measureArm(legR.shR, legR.rShY, legacyArms.rHand, legacyArms.rBend, legR.upperLen, legR.lowerLen, 1);
    const preL = measureArm(preR.shL, preR.lShY, previewArms.lHand, previewArms.lBend, preR.upperLen, preR.lowerLen, -1);
    const preRight = measureArm(preR.shR, preR.rShY, previewArms.rHand, previewArms.rBend, preR.upperLen, preR.lowerLen, 1);

    // Hands drop noticeably lower than legacy hip-pinch idle (smaller builds drop less due to shorter armReach).
    assert.ok(previewArms.lHand[1] > legacyArms.lHand[1] + 4.5, `${build}: left hand should hang lower`);
    assert.ok(previewArms.rHand[1] > legacyArms.rHand[1] + 6, `${build}: right hand should hang lower`);

    // Outward elbow flare is sharply reduced on both arms (no chicken-wing akimbo).
    assert.ok(preL.bowOut < legL.bowOut - 6, `${build}: left elbow bow should drop (${preL.bowOut} vs ${legL.bowOut})`);
    assert.ok(preRight.bowOut < legRight.bowOut - 10, `${build}: right elbow bow should drop (${preRight.bowOut} vs ${legRight.bowOut})`);

    // Forearms hang nearly vertically instead of pinching back inward ~25° into the hips.
    assert.ok(Math.abs(preL.forearmInwardDeg) < 8, `${build}: left forearm too angled inward (${preL.forearmInwardDeg})`);
    assert.ok(Math.abs(preRight.forearmInwardDeg) < 8, `${build}: right forearm too angled inward (${preRight.forearmInwardDeg})`);

    // Clear asymmetry between left and right arms (neither mirrored heights nor mirrored flare).
    const lFlare = Math.abs(previewArms.lHand[0] - preR.shL);
    const rFlare = Math.abs(previewArms.rHand[0] - preR.shR);
    assert.ok(Math.abs(lFlare - rFlare) > 2.5, `${build}: arms should have asymmetric flare`);
    assert.ok(Math.abs(preL.bowOut - preRight.bowOut) > 3.0, `${build}: elbows should not bow symmetrically`);
  }
});

test("explicit hands_on_hips, akimbo, and proud poses stay on hips even in preview", () => {
  const acting = planActionActing({
    mode: "preview",
    action: "idle",
    start: 0,
    end: 3.0,
    t: 1.0,
    actingStyle: "expressive",
    facingDir: 1,
  });
  const r = makeRigInputs("regular", acting, 1);

  for (const pose of ["hands_on_hips", "akimbo", "proud"]) {
    const out = computeStandingIdleArms({
      pose,
      ...r,
      t: 1.0,
      ph: 0.5,
      facingDir: 1,
      acting,
    });
    assert.equal(out.mode, "hands_on_hips");
    assert.deepEqual(out.lHand, [r.shL - 8, r.shoulderY + 94]);
    assert.deepEqual(out.rHand, [r.shR + 8, r.shoulderY + 94]);
    assert.equal(out.lBend, 1);
    assert.equal(out.rBend, -1);

    const lArm = measureArm(r.shL, r.lShY, out.lHand, out.lBend, r.upperLen, r.lowerLen, -1);
    const rArm = measureArm(r.shR, r.rShY, out.rHand, out.rBend, r.upperLen, r.lowerLen, 1);
    assert.ok(lArm.bowOut > 25, `${pose}: left elbow should flare out on hips`);
    assert.ok(rArm.bowOut > 25, `${pose}: right elbow should flare out on hips`);
  }
});

test("preview idle remains asymmetric, bounded, and NaN-free across deadpan/natural/expressive and facingDir", () => {
  for (const actingStyle of STYLES) {
    for (const facingDir of [1, -1]) {
      for (const t of [0, 0.5, 1.4, 2.8]) {
        const acting = planActionActing({
          mode: "preview",
          action: "idle",
          start: 0,
          end: 3.0,
          t,
          actingStyle,
          facingDir,
        });
        const r = makeRigInputs("regular", acting, facingDir);
        const out = computeStandingIdleArms({
          pose: "idle",
          ...r,
          t,
          ph: 0.4,
          facingDir,
          acting,
        });

        assert.equal(out.mode, "relaxed_idle");
        for (const n of [...out.lHand, ...out.rHand, out.lBend, out.rBend]) {
          assert.ok(Number.isFinite(n), `${actingStyle} dir=${facingDir} t=${t}: non-finite value`);
        }

        const lArm = measureArm(r.shL, r.lShY, out.lHand, out.lBend, r.upperLen, r.lowerLen, -1);
        const rArm = measureArm(r.shR, r.rShY, out.rHand, out.rBend, r.upperLen, r.lowerLen, 1);
        assert.ok(lArm.dist <= r.armReach * 1.005, `${actingStyle}: left arm over-extended`);
        assert.ok(rArm.dist <= r.armReach * 1.005, `${actingStyle}: right arm over-extended`);

        const lFlare = Math.abs(out.lHand[0] - r.shL);
        const rFlare = Math.abs(out.rHand[0] - r.shR);
        assert.ok(Math.abs(lFlare - rFlare) > 2.0, `${actingStyle} dir=${facingDir} t=${t}: must remain asymmetric`);
      }
    }
  }

  // Adversarial NaN inputs must stay finite.
  const safe = computeStandingIdleArms({
    pose: "idle",
    shL: NaN,
    shR: undefined,
    shoulderY: NaN,
    lShY: Infinity,
    rShY: NaN,
    armReach: -5,
    t: NaN,
    ph: NaN,
    facingDir: NaN,
    acting: { active: true, hipShiftX: NaN, shoulderTilt: NaN, freeArmDrop: NaN, freeArmSway: NaN },
  });
  for (const n of [...safe.lHand, ...safe.rHand, safe.lBend, safe.rBend]) {
    assert.ok(Number.isFinite(n), "adversarial inputs must produce finite coordinates");
  }
});

test("facingDir flips which arm hangs looser vs straighter", () => {
  const actingR = planActionActing({ mode: "preview", action: "idle", start: 0, end: 3, t: 0, actingStyle: "natural", facingDir: 1 });
  const actingL = planActionActing({ mode: "preview", action: "idle", start: 0, end: 3, t: 0, actingStyle: "natural", facingDir: -1 });
  const rR = makeRigInputs("regular", actingR, 1);
  const rL = makeRigInputs("regular", actingL, -1);

  const armsR = computeStandingIdleArms({ pose: "idle", ...rR, t: 0, ph: 0, facingDir: 1, acting: actingR });
  const armsL = computeStandingIdleArms({ pose: "idle", ...rL, t: 0, ph: 0, facingDir: -1, acting: actingL });

  const flareLR = Math.abs(armsR.lHand[0] - rR.shL);
  const flareRR = Math.abs(armsR.rHand[0] - rR.shR);
  const flareLL = Math.abs(armsL.lHand[0] - rL.shL);
  const flareRL = Math.abs(armsL.rHand[0] - rL.shR);

  assert.ok(flareLR > flareRR, "facing right: left (trailing) arm flares softer");
  assert.ok(flareRL > flareLL, "facing left: right arm flares softer");
});

test("single-hand hold relaxes only the unoccupied opposite arm in preview (left & right hold, zero NaN, legacy unchanged)", () => {
  for (const actingStyle of STYLES) {
    for (const facingDir of [1, -1]) {
      for (const holdSide of ["right", "left"]) {
        const acting = planActionActing({
          mode: "preview",
          action: "hold",
          hasHold: true,
          start: 0,
          end: 3.0,
          t: 0.8,
          actingStyle,
          facingDir,
        });
        const legR = makeRigInputs("regular", null, facingDir);
        const preR = makeRigInputs("regular", acting, facingDir);

        const leg = computeStandingIdleArms({
          pose: "idle",
          ...legR,
          t: 0.8,
          ph: 0.2,
          facingDir,
          holdSide,
          acting: null,
        });
        assert.equal(leg.mode, "legacy");
        assert.equal(leg.freeSide, holdSide === "right" ? "left" : "right");
        assert.deepEqual(leg.lHand, [legR.shL - 10, legR.shoulderY + 93 + Math.sin(0.8 * 1.8 + 0.2) * 2.5]);
        assert.deepEqual(leg.rHand, [legR.shR + 14, legR.shoulderY + 91 + Math.cos(0.8 * 1.6 + 0.2) * 2.5]);

        const pre = computeStandingIdleArms({
          pose: "idle",
          ...preR,
          t: 0.8,
          ph: 0.2,
          facingDir,
          holdSide,
          acting,
        });
        assert.equal(pre.mode, "relaxed_idle");
        assert.equal(pre.freeSide, holdSide === "right" ? "left" : "right");

        for (const n of [...pre.lHand, ...pre.rHand, pre.lBend, pre.rBend]) {
          assert.ok(Number.isFinite(n), `${actingStyle} hold=${holdSide}: non-finite value`);
        }

        const freeIsLeft = holdSide === "right";
        const freeHandLeg = freeIsLeft ? leg.lHand : leg.rHand;
        const freeHandPre = freeIsLeft ? pre.lHand : pre.rHand;
        const freeArmLeg = freeIsLeft
          ? measureArm(legR.shL, legR.lShY, leg.lHand, leg.lBend, legR.upperLen, legR.lowerLen, -1)
          : measureArm(legR.shR, legR.rShY, leg.rHand, leg.rBend, legR.upperLen, legR.lowerLen, 1);
        const freeArmPre = freeIsLeft
          ? measureArm(preR.shL, preR.lShY, pre.lHand, pre.lBend, preR.upperLen, preR.lowerLen, -1)
          : measureArm(preR.shR, preR.rShY, pre.rHand, pre.rBend, preR.upperLen, preR.lowerLen, 1);

        assert.ok(freeHandPre[1] > freeHandLeg[1] + 5, `${actingStyle} hold=${holdSide}: free hand should hang lower`);
        assert.ok(freeArmPre.bowOut < freeArmLeg.bowOut - 6, `${actingStyle} hold=${holdSide}: free elbow bow should drop (${freeArmPre.bowOut} vs ${freeArmLeg.bowOut})`);
        assert.ok(Math.abs(freeArmPre.forearmInwardDeg) < 8, `${actingStyle} hold=${holdSide}: free forearm too angled inward (${freeArmPre.forearmInwardDeg})`);
        assert.ok(freeArmPre.dist <= preR.armReach * 1.005, `${actingStyle} hold=${holdSide}: free arm over-extended`);
      }
    }
  }
});

test("carried single-hand hold with action point_at and ikArmSide=null relaxes free left arm while keeping right grip untouched", () => {
  const acting = planActionActing({
    mode: "preview",
    action: "point_at",
    hasHold: true,
    start: 0,
    end: 2.5,
    t: 0.9,
    actingStyle: "natural",
    facingDir: 1,
  });

  // Preview + hold + point_at + no active IK override -> right holds prop, left hangs relaxed.
  const activeRes = resolveSingleHandHoldFreeArm({
    acting,
    isStandingPose: true,
    hold: "coffee_cup",
    pose: "idle",
    action: "point_at",
    ikArmSide: null,
    isSideView: false,
    isWalking: false,
    isRunning: false,
    isTwoHanded: false,
  });
  assert.deepEqual(activeRes, { active: true, holdSide: "right", freeSide: "left" });

  // Verify the relaxed left arm coordinates are finite, dropped lower than legacy, and non-akimbo.
  const legR = makeRigInputs("regular", null, 1);
  const preR = makeRigInputs("regular", acting, 1);
  const leg = computeStandingIdleArms({ pose: "idle", ...legR, t: 0.9, ph: 0, facingDir: 1, holdSide: activeRes.holdSide, acting: null });
  const pre = computeStandingIdleArms({ pose: "idle", ...preR, t: 0.9, ph: 0, facingDir: 1, holdSide: activeRes.holdSide, acting });
  assert.equal(pre.mode, "relaxed_idle");
  assert.equal(pre.freeSide, "left");
  for (const n of [...pre.lHand, ...pre.rHand, pre.lBend, pre.rBend]) {
    assert.ok(Number.isFinite(n), "point_at carried-hold coordinates must be finite");
  }
  const legL = measureArm(legR.shL, legR.lShY, leg.lHand, leg.lBend, legR.upperLen, legR.lowerLen, -1);
  const preL = measureArm(preR.shL, preR.lShY, pre.lHand, pre.lBend, preR.upperLen, preR.lowerLen, -1);
  assert.ok(pre.lHand[1] > leg.lHand[1] + 5, "free left hand should drop below legacy hip-bend");
  assert.ok(preL.bowOut < legL.bowOut - 6, `free left elbow bow should drop (${preL.bowOut} vs ${legL.bowOut})`);
  assert.ok(Math.abs(preL.forearmInwardDeg) < 8, `free left forearm too angled inward (${preL.forearmInwardDeg})`);

  // Legacy mode stays inactive (COMPAT).
  assert.deepEqual(
    resolveSingleHandHoldFreeArm({
      acting: null,
      isStandingPose: true,
      hold: "coffee_cup",
      pose: "idle",
      action: "point_at",
      ikArmSide: null,
    }),
    { active: false, holdSide: null, freeSide: "none" }
  );

  // Explicit hip poses and excluded poses stay untouched even with carried hold.
  for (const pose of ["hands_on_hips", "akimbo", "proud", "arms_crossed", "thinking", "facepalm", "shrug"]) {
    assert.deepEqual(
      resolveSingleHandHoldFreeArm({
        acting,
        isStandingPose: true,
        hold: "coffee_cup",
        pose,
        action: "point_at",
        ikArmSide: null,
      }),
      { active: false, holdSide: null, freeSide: "none" },
      `${pose} must remain excluded`
    );
  }

  // Smoke-render carried hold + point_at without IK override (mirrors continuity s3).
  const ctx = createNoopCtx();
  assert.doesNotThrow(() => {
    drawCharacter2D(ctx, null, {
      x: 200,
      y: 600,
      pose: "idle",
      action: "point_at",
      hold: "coffee_cup",
      t: 0.9,
      acting,
    });
    drawCharacter2D(ctx, null, {
      x: 200,
      y: 600,
      pose: "idle",
      action: "point_at",
      hold: "coffee_cup",
      t: 0.9,
      acting: null,
    });
  });
});

test("drawCharacter2D renders idle, preview idle, single-hand hold, and explicit hands_on_hips without throwing", () => {
  const ctx = createNoopCtx();
  const acting = planActionActing({
    mode: "preview",
    action: "idle",
    start: 0,
    end: 3,
    t: 0.7,
    actingStyle: "natural",
    facingDir: 1,
  });
  const holdActing = planActionActing({
    mode: "preview",
    action: "hold",
    hasHold: true,
    start: 0,
    end: 3,
    t: 0.7,
    actingStyle: "natural",
    facingDir: 1,
  });

  assert.doesNotThrow(() => {
    drawCharacter2D(ctx, null, { x: 200, y: 600, pose: "idle", action: "idle", t: 0.7, acting: null });
    drawCharacter2D(ctx, null, { x: 200, y: 600, pose: "idle", action: "idle", t: 0.7, acting });
    drawCharacter2D(ctx, null, { x: 200, y: 600, pose: "idle", action: "hold", hold: "coffee_cup", t: 0.7, acting: null });
    drawCharacter2D(ctx, null, { x: 200, y: 600, pose: "idle", action: "hold", hold: "coffee_cup", t: 0.7, acting: holdActing });
    drawCharacter2D(ctx, null, {
      x: 200,
      y: 600,
      pose: "idle",
      action: "point_at",
      hold: "coffee_cup",
      t: 0.7,
      acting: holdActing,
      ik: { active: true, mode: "point_at", aimAngle2D: 0.1 },
    });
    drawCharacter2D(ctx, null, {
      x: 200,
      y: 600,
      pose: "idle",
      action: "point_at",
      hold: "coffee_cup",
      t: 0.7,
      acting: holdActing,
      ik: { active: true, mode: "point_at", aimAngle2D: Math.PI - 0.1 },
    });
    drawCharacter2D(ctx, null, { x: 200, y: 600, pose: "hands_on_hips", action: "idle", t: 0.7, acting });
    drawCharacter2D(ctx, null, { x: 200, y: 600, pose: "akimbo", action: "idle", t: 0.7, acting });
  });
});
