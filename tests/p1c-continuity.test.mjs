import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CONTINUITY_RELEASE_ACTIONS,
  buildShotWindows,
  buildFallbackTiming,
  resolveShotAtTime,
  buildShotContinuityMap,
  resolveShotContinuityState,
  resolveActorContinuity,
  getActorContinuityFromShotState,
} from "../core/render/shot-timeline.mjs";
import {
  evaluateMontageState,
  createMontage2dRenderer,
} from "../core/render/montage-2d.mjs";
import { resolveActingMode } from "../styles/shared-animation/acting-planner.js";
import { resolveRenderProfile, buildPlayerUrl } from "../core/render/browser-pipe.mjs";

const ENGINE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeSceneMontageSceneStoryboard() {
  return {
    version: 2,
    seed: 19,
    style: "2din3dland",
    assets: {
      bg_night: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='#111'/></svg>",
      hero: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='30' fill='#fff'/></svg>",
    },
    cast: {
      hero_cast: { character: "char_a", actingStyle: "expressive" },
    },
    shots: [
      {
        id: "sh_open",
        key: "sh_open",
        sec: 2.0,
        scene: "room",
        actors: [
          {
            id: "a1",
            cast: "hero_cast",
            action: "point_at",
            hold: "lantern",
            target: "door_handle",
            lookAt: "left",
            expression: "worried",
            facing: "three-quarter-left",
            actingStyle: "expressive",
          },
        ],
      },
      {
        id: "sh_insert",
        key: "sh_insert",
        sec: 1.5,
        insertSvg: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'></svg>",
      },
      {
        id: "sh_montage",
        key: "sh_montage",
        sec: 2.5,
        montage: { bg: "bg_night", behind: "STOP", grade: "bw", radial: 0.5 },
        actor: "hero_cast",
      },
      {
        id: "sh_return",
        key: "sh_return",
        sec: 2.0,
        scene: "street",
        actors: [
          {
            id: "a1",
            cast: "hero_cast",
            action: "point_at",
          },
        ],
      },
    ],
  };
}

test("scene -> insertSvg -> montage -> scene carries heldItem, target, gaze, emotion, facingDir, actingStyle, and prevAction/nextAction", () => {
  const sb = makeSceneMontageSceneStoryboard();
  const snapshotBefore = JSON.stringify(sb);
  const map = buildShotContinuityMap(sb);

  assert.equal(map.version, 1);
  assert.equal(map.shotCount, 4);
  assert.equal(Object.isFrozen(map), true);
  assert.equal(JSON.stringify(sb), snapshotBefore, "storyboard must never be mutated");

  // Shot 0: establishing scene
  const s0 = resolveShotContinuityState(map, 0);
  const a0 = getActorContinuityFromShotState(s0, "a1");
  assert.equal(s0.kind, "scene");
  assert.equal(a0.carryoverActive, false);
  assert.equal(a0.prevAction, null);
  assert.equal(a0.nextAction, "point_at");
  assert.equal(a0.effective.heldItem, "lantern");
  assert.equal(a0.effective.target, "door_handle");
  assert.equal(a0.effective.lookAt, "left");
  assert.equal(a0.effective.emotion, "worried");
  assert.equal(a0.effective.facingDir, -1);
  assert.equal(a0.effective.actingStyle, "expressive");

  // Shot 1: insertSvg cutaway has no actor; does not lose state
  const s1 = resolveShotContinuityState(map, 1);
  assert.equal(s1.kind, "insertSvg");
  assert.equal(s1.carryoverActive, false);

  // Shot 2: montage matches actor by cast alias (`hero_cast`) and inherits everything
  const s2 = resolveShotContinuityState(map, 2);
  const a2 = resolveActorContinuity(sb.shots[2], "hero_cast", map);
  assert.equal(s2.kind, "montage");
  assert.equal(s2.carryoverActive, true);
  assert.equal(a2.carryoverActive, true);
  assert.equal(a2.sourceShotId, "sh_open");
  assert.equal(a2.sourceShotKind, "scene");
  assert.equal(a2.heldItem, "lantern");
  assert.equal(a2.activeAction, "point_at");
  assert.equal(a2.prevAction, "point_at");
  assert.equal(a2.nextAction, "point_at");
  assert.equal(a2.target, "door_handle");
  assert.equal(a2.lookAt, "left");
  assert.equal(a2.emotion, "worried");
  assert.equal(a2.facingDir, -1);
  assert.equal(a2.actingStyle, "expressive");

  // Shot 3: returning scene gets full carryover from montage (different scene name still works)
  const s3 = resolveShotContinuityState(map, 3);
  const a3 = resolveActorContinuity(sb.shots[3], "a1", map);
  assert.equal(s3.kind, "scene");
  assert.equal(s3.carryoverActive, true);
  assert.equal(a3.carryoverActive, true);
  assert.equal(a3.sourceShotId, "sh_montage");
  assert.equal(a3.sourceShotKind, "montage");
  assert.equal(a3.heldItem, "lantern");
  assert.equal(a3.target, "door_handle");
  assert.equal(a3.lookAt, "left");
  assert.equal(a3.emotion, "worried");
  assert.equal(a3.facingDir, -1);
  assert.equal(a3.actingStyle, "expressive");
  assert.equal(a3.prevAction, "point_at");
  assert.equal(a3.nextAction, null);
});

test("explicit release actions and overrides clear carryover cleanly (put_down, drop, hold:null, lookAt, target, reset)", () => {
  assert.ok(CONTINUITY_RELEASE_ACTIONS.includes("put_down"));
  assert.ok(CONTINUITY_RELEASE_ACTIONS.includes("drop"));

  const sb = {
    version: 2,
    shots: [
      {
        id: "r0",
        sec: 2,
        scene: "room",
        actors: [
          {
            id: "u1",
            hold: "mug",
            action: "hold",
            target: [1, 0.8, 2],
            lookAt: "right",
            expression: "happy",
            facingDir: 1,
            actingStyle: "natural",
          },
        ],
      },
      {
        id: "r1",
        sec: 2,
        scene: "room",
        actors: [
          {
            id: "u1",
            action: "put_down",
            lookAt: "left",
          },
        ],
      },
      {
        id: "r2",
        sec: 2,
        montage: { bg: "bg" },
        actor: "u1",
        target: null,
        lookAt: null,
        emotion: "neutral",
      },
      {
        id: "r3",
        sec: 2,
        scene: "yard",
        actors: [
          {
            id: "u1",
            action: "pick_up",
            sequence: [{ type: "pick_up", object: "key", start: 0, end: 0.4 }, { type: "drop", start: 0.5, end: 1.0 }],
          },
        ],
      },
      {
        id: "r4",
        sec: 2,
        scene: "yard",
        actors: [{ id: "u1", action: "idle" }],
      },
      {
        id: "r5",
        sec: 2,
        scene: "yard",
        continuity: "reset",
        actors: [{ id: "u1", action: "idle" }],
      },
    ],
  };

  const map = buildShotContinuityMap(sb);

  // r1 receives mug for start of put_down, marks released, clears effective heldItem, overrides lookAt
  const a1 = resolveActorContinuity(sb.shots[1], "u1", map);
  assert.equal(a1.heldItem, "mug");
  assert.equal(a1.releasedHeldItem, true);
  assert.equal(a1.effective.heldItem, null);
  assert.equal(a1.lookAt, "right");
  assert.equal(a1.effective.lookAt, "left");
  assert.deepEqual(a1.target, [1, 0.8, 2]);

  // r2 receives cleared heldItem (null) and new lookAt (left), then explicitly clears target & lookAt
  const a2 = resolveActorContinuity(sb.shots[2], "u1", map);
  assert.equal(a2.heldItem, null);
  assert.equal(a2.lookAt, "left");
  assert.equal(a2.effective.lookAt, null);
  assert.equal(a2.effective.target, null);
  assert.equal(a2.effective.emotion, "neutral");

  // r3 picks up key then drops it mid-shot -> effective heldItem is null
  const a3 = resolveActorContinuity(sb.shots[3], "u1", map);
  assert.equal(a3.releasedHeldItem, true);
  assert.equal(a3.effective.heldItem, null);

  // r4 receives null heldItem, null target, null lookAt, neutral emotion, and sees NO lookahead past r5 reset
  const a4 = resolveActorContinuity(sb.shots[4], "u1", map);
  assert.equal(a4.heldItem, null);
  assert.equal(a4.target, null);
  assert.equal(a4.lookAt, null);
  assert.equal(a4.emotion, "neutral");
  assert.equal(a4.nextAction, null);

  // r5 explicit continuity: "reset" wipes carryover completely
  const s5 = resolveShotContinuityState(map, 5);
  const a5 = resolveActorContinuity(sb.shots[5], "u1", map);
  assert.equal(s5.reset, true);
  assert.equal(s5.carryoverActive, false);
  assert.equal(a5.carryoverActive, false);
  assert.equal(a5.heldItem, null);
  assert.equal(a5.emotion, null);
  assert.equal(a5.facingDir, null);
  assert.equal(a5.actingStyle, null);
  assert.equal(a5.prevAction, null);

  // Explicit hold: null / hold: "none" clears immediately on entry
  const clearSb = {
    shots: [
      { id: "c0", sec: 1, scene: "room", actors: [{ id: "p", hold: "book" }] },
      { id: "c1", sec: 1, scene: "room", actors: [{ id: "p", hold: "none" }] },
      { id: "c2", sec: 1, scene: "room", actors: [{ id: "p" }] },
    ],
  };
  const clearMap = buildShotContinuityMap(clearSb);
  assert.equal(resolveActorContinuity(clearSb.shots[1], "p", clearMap).heldItem, null);
  assert.equal(resolveActorContinuity(clearSb.shots[1], "p", clearMap).effective.heldItem, null);
  assert.equal(resolveActorContinuity(clearSb.shots[2], "p", clearMap).heldItem, null);
});

test("direct mid-story seek and reverse seek yield bit-identical continuity state (stateless determinism)", () => {
  const sb = makeSceneMontageSceneStoryboard();
  const timing = buildFallbackTiming(sb);
  const windows = buildShotWindows(sb, timing);
  const map = buildShotContinuityMap(sb);

  const sampleAt = (t) => {
    const active = resolveShotAtTime(t, sb, timing, windows);
    const cont = resolveShotContinuityState(map, active.index);
    return { shotId: active.shot?.id ?? null, shotIndex: active.index, cont };
  };

  // Forward pass
  const fwd = [0.2, 2.5, 4.2, 6.8].map(sampleAt);
  // Direct jump to end, then mid-montage, then start (reverse seek)
  const jumpOrder = [6.8, 4.2, 0.2, 2.5, 6.8, 0.2];
  const rev = jumpOrder.map(sampleAt);

  assert.deepEqual(rev[0], fwd[3]);
  assert.deepEqual(rev[1], fwd[2]);
  assert.deepEqual(rev[2], fwd[0]);
  assert.deepEqual(rev[3], fwd[1]);
  assert.deepEqual(rev[4], fwd[3]);
  assert.deepEqual(rev[5], fwd[0]);

  // Also test resolving directly from storyboard or windows array gives exact same JSON
  const viaMap = resolveActorContinuity(sb.shots[3], "a1", map);
  const viaSb = resolveActorContinuity(sb.shots[3], "a1", sb);
  const viaWin = resolveActorContinuity(sb.shots[3], "a1", windows);
  assert.equal(JSON.stringify(viaMap), JSON.stringify(viaSb));
  assert.equal(JSON.stringify(viaMap), JSON.stringify(viaWin));
});

test("expressionBeats last beat propagates emotion to next shot", () => {
  const sb = {
    shots: [
      {
        id: "e0",
        sec: 2,
        scene: "room",
        actors: [
          {
            id: "a1",
            expression: "neutral",
            expressionBeats: [
              { at: 0.2, expression: "surprised" },
              { at: 0.7, expression: "angry" },
            ],
          },
        ],
      },
      {
        id: "e1",
        sec: 2,
        scene: "hall",
        actors: [{ id: "a1", action: "walk" }],
      },
    ],
  };
  const map = buildShotContinuityMap(sb);
  const a1 = resolveActorContinuity(sb.shots[1], "a1", map);
  assert.equal(a1.emotion, "angry");
  assert.equal(a1.carryoverActive, true);
});

test("legacy storyboard compatibility (no new fields required, zero errors, zero NaN, legacy default preserved)", () => {
  const hussPath = path.join(ENGINE_ROOT, "projects/huss-p0-proof/storyboard.json");
  const huss = JSON.parse(fs.readFileSync(hussPath, "utf8"));
  const map = buildShotContinuityMap(huss);

  assert.equal(map.shotCount, huss.shots.length);
  for (let i = 0; i < map.shotCount; i++) {
    const s = resolveShotContinuityState(map, i);
    assert.ok(s);
    for (const rec of Object.values(s.actors)) {
      assert.ok(rec.facingDir === null || rec.facingDir === -1 || rec.facingDir === 1);
      assert.ok(!Number.isNaN(rec.sourceShotIndex));
    }
  }

  // Empty & malformed inputs never throw or return NaN
  for (const bad of [null, undefined, {}, { shots: [] }]) {
    const m = buildShotContinuityMap(bad);
    assert.equal(m.shotCount, 0);
    assert.equal(resolveShotContinuityState(m, 0), null);
    assert.equal(resolveActorContinuity(null, "x", m).carryoverActive, false);
  }
  const nanSb = {
    shots: [
      { id: "n0", sec: 1, scene: "room", actors: [{ id: "x", facingDir: NaN, target: [NaN, 1, 2] }] },
    ],
  };
  const nx = resolveActorContinuity(nanSb.shots[0], "x", nanSb);
  assert.equal(nx.effective.facingDir, null);
  assert.equal(nx.effective.target, null);

  // Confirm engine.js defaults `actingMode` to "preview" while preserving explicit "legacy" bypass and P1-C gating
  const engineSrc = fs.readFileSync(path.join(ENGINE_ROOT, "styles/2din3dland/engine.js"), "utf8");
  assert.match(engineSrc, /let activeActingMode = "preview";/);
  assert.match(engineSrc, /export function attenuateActingForCamera\(/);
  assert.match(engineSrc, /attenuateActingForCamera\(actingState,/);
  assert.match(engineSrc, /effectiveActingMode === "preview" \|\| activeShotObj\?\.continuity === "continue" \|\| shotContinuity\.explicitContinue/);

  // Confirm player.html wires buildShotContinuityMap -> ctx.continuityState and defaults to "preview"
  const playerSrc = fs.readFileSync(path.join(ENGINE_ROOT, "core/render/player.html"), "utf8");
  assert.match(playerSrc, /buildShotContinuityMap/);
  assert.match(playerSrc, /resolveShotContinuityState/);
  assert.match(playerSrc, /continuityState,/);
  assert.match(playerSrc, /actingModeParam === "legacy" \|\| actingModeParam === "preview"/);
});

test("montage-2d preserves continuity metadata across shot segments deterministically", () => {
  const sb = makeSceneMontageSceneStoryboard();
  const map = buildShotContinuityMap(sb);
  const montageShot = sb.shots[2];
  const montageCont = resolveShotContinuityState(map, 2);

  // Direct evaluator with continuityState
  const evalState = evaluateMontageState(montageShot, 0.5, 4.5, {
    width: 1080,
    height: 1920,
    seed: sb.seed,
    assets: sb.assets,
    continuityState: montageCont,
  });
  assert.equal(evalState.active, true);
  assert.equal(evalState.continuity.carryoverActive, true);
  assert.equal(evalState.continuity.heldItem, "lantern");
  assert.equal(evalState.continuity.lookAt, "left");
  assert.equal(evalState.continuity.emotion, "worried");
  assert.equal(evalState.continuity.facingDir, -1);
  assert.equal(evalState.continuity.actingStyle, "expressive");
  assert.equal(evalState.continuity.target, "door_handle");
  assert.equal(evalState.continuity.sourceShotId, "sh_open");
  assert.equal(evalState.subject.heldItem, "lantern");
  assert.equal(evalState.subject.lookAt, "left");
  assert.equal(evalState.subject.emotion, "worried");
  assert.equal(evalState.subject.facingDir, -1);
  assert.equal(evalState.subject.actingStyle, "expressive");
  assert.equal(evalState.subject.action, "point_at");

  // Renderer seek() preserves continuity and is bit-identical on reverse seek
  const renderer = createMontage2dRenderer(null, sb);
  const rA = renderer.seek(4.2, montageShot, { progress: 0.3, continuityState: montageCont });
  const rMid = renderer.seek(5.1, montageShot, { progress: 0.8, continuityState: null });
  const rB = renderer.seek(4.2, montageShot, { progress: 0.3, continuityState: montageCont });

  assert.equal(rMid.continuity.carryoverActive, false);
  assert.equal(rMid.continuity.heldItem, null);
  assert.equal(rMid.subject.facingDir, 1);
  assert.deepEqual(rA, rB, "reverse seek with continuityState must produce bit-identical montage state");
  renderer.destroy();
});

test("montage override via cast alias supersedes earlier scene id state", () => {
  const sb = {
    shots: [
      { id: "s0", sec: 2, scene: "room", actors: [{ id: "a1", cast: "hero", lookAt: "left", emotion: "calm", hold: "cup" }] },
      { id: "s1", sec: 2, montage: { bg: "bg" }, actor: "hero", lookAt: "camera", emotion: "shocked", action: "put_down" },
      { id: "s2", sec: 2, scene: "street", actors: [{ id: "a1", cast: "hero", action: "idle" }] },
    ],
  };
  const map = buildShotContinuityMap(sb);
  const a0 = resolveActorContinuity(sb.shots[0], "a1", map);
  const a2 = resolveActorContinuity(sb.shots[2], "a1", map);
  assert.equal(a0.nextAction, "put_down");
  assert.equal(a2.sourceShotId, "s1");
  assert.equal(a2.lookAt, "camera");
  assert.equal(a2.emotion, "shocked");
  assert.equal(a2.heldItem, null);
});

test("Round 2: actingMode defaults to preview across resolvers/URLs while explicit legacy bypass remains intact", () => {
  assert.equal(resolveActingMode(), "preview");
  assert.equal(resolveActingMode(undefined), "preview");
  assert.equal(resolveActingMode(null), "preview");
  assert.equal(resolveActingMode(""), "preview");
  assert.equal(resolveActingMode("preview"), "preview");
  assert.equal(resolveActingMode("legacy"), "legacy");
  assert.equal(resolveActingMode({ actingMode: "legacy" }), "legacy");
  assert.equal(resolveActingMode({ mode: "legacy" }), "legacy");

  const defaultProfile = resolveRenderProfile({});
  assert.equal(defaultProfile.actingMode, "preview");
  const defaultUrl = buildPlayerUrl({ baseUrl: "http://127.0.0.1:9", style: "2din3dland", profile: defaultProfile });
  assert.doesNotMatch(defaultUrl, /actingMode=legacy/);

  const legacyProfile = resolveRenderProfile({ actingMode: "legacy" });
  assert.equal(legacyProfile.actingMode, "legacy");
  const legacyUrl = buildPlayerUrl({ baseUrl: "http://127.0.0.1:9", style: "2din3dland", profile: legacyProfile });
  assert.match(legacyUrl, /[?&]actingMode=legacy(?:&|$)/);

  const cliSrc = fs.readFileSync(path.join(ENGINE_ROOT, "core/cli.mjs"), "utf8");
  assert.match(cliSrc, /const actingMode = rawActingMode === "legacy" \? "legacy" : "preview";/);
});

test("Round 2: ECU/close-up hipShiftX and torsoLeanOffset attenuation clamps tight framing cleanly with zero NaN", () => {
  const engineSrc = fs.readFileSync(path.join(ENGINE_ROOT, "styles/2din3dland/engine.js"), "utf8");
  const fnMatch = engineSrc.match(/export function attenuateActingForCamera\(actingState, camName\) \{[\s\S]*?\n\}/);
  assert.ok(fnMatch, "attenuateActingForCamera must exist in engine.js");
  // Evaluate pure helper body in isolation (engine.js imports Three.js which is absent on host).
  const body = fnMatch[0].replace(/^export\s+/, "");
  const attenuate = new Function(`${body}; return attenuateActingForCamera;`)();

  const sample = { active: true, hipShiftX: 0.08, torsoLeanOffset: 0.12, headTiltOffset: 0.2, gazeBiasX: 0.9 };
  const ecu = attenuate(sample, "extreme-close-up");
  assert.ok(Math.abs(ecu.hipShiftX) <= 0.004, `ECU hipShiftX ${ecu.hipShiftX} must be <= 0.004`);
  assert.equal(ecu.torsoLeanOffset, 0.03);
  assert.ok(Math.abs(ecu.headTiltOffset) <= 0.035, `ECU headTiltOffset ${ecu.headTiltOffset} must be <= 0.035`);
  assert.equal(ecu.gazeBiasX, 0.36);

  const close = attenuate(sample, "close-up");
  assert.equal(close.hipShiftX, 0.025);
  assert.equal(close.torsoLeanOffset, 0.078);
  assert.equal(close.headTiltOffset, 0.12);
  assert.equal(close.gazeBiasX, 0.765);

  const medium = attenuate(sample, "medium");
  assert.equal(medium, sample, "medium/full shots must stay untouched");

  const nanSafe = attenuate({ active: true, hipShiftX: NaN, torsoLeanOffset: Infinity, headTiltOffset: NaN, gazeBiasX: Infinity }, "extreme-close-up");
  assert.equal(nanSafe.hipShiftX, 0);
  assert.equal(nanSafe.torsoLeanOffset, 0);
  assert.equal(nanSafe.headTiltOffset, 0);
  assert.equal(nanSafe.gazeBiasX, 0);

  const inactive = { active: false, hipShiftX: 0.1, torsoLeanOffset: 0.2 };
  assert.equal(attenuate(inactive, "extreme-close-up"), inactive);
});
