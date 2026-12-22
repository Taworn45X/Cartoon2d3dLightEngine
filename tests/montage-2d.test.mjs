import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENGINE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

import {
  MONTAGE_LAYER_ORDER,
  VALID_VFX_TYPES,
  VALID_CROWD_ACTS,
  createSeededRng,
  buildCrowdLayout,
  evaluateMontageState,
  createMontage2dRenderer,
} from "../core/render/montage-2d.mjs";

test("montage-2d has zero Three.js dependency", () => {
  const src = fs.readFileSync(
    path.join(ENGINE_ROOT, "core/render/montage-2d.mjs"),
    "utf8",
  );
  assert.doesNotMatch(src, /from\s+["']three["']/);
  assert.doesNotMatch(src, /import\s*\(\s*["']three["']/);
});

test("MONTAGE_LAYER_ORDER matches exact required render order", () => {
  assert.deepEqual(MONTAGE_LAYER_ORDER, [
    "bg",
    "crowdBack",
    "textBehind",
    "fxBack",
    "subject",
    "fxFront",
    "foreground",
    "grade",
  ]);
  assert.equal(Object.isFrozen(MONTAGE_LAYER_ORDER), true);
  assert.deepEqual(VALID_VFX_TYPES, ["ring", "lightning", "speedlines", "confetti", "fire", "debris"]);
  assert.deepEqual(VALID_CROWD_ACTS, ["stare", "wave", "idle"]);
});

test("createSeededRng (mulberry32) is strictly deterministic for same seed", () => {
  const a = createSeededRng(73);
  const b = createSeededRng(73);
  const c = createSeededRng(74);

  const seqA = Array.from({ length: 12 }, () => a());
  const seqB = Array.from({ length: 12 }, () => b());
  const seqC = Array.from({ length: 12 }, () => c());

  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  for (const v of seqA) {
    assert.ok(v >= 0 && v < 1, `expected RNG value in [0, 1), got ${v}`);
  }
});

test("evaluateMontageState returns inactive neutral state when shot lacks montage", () => {
  for (const shot of [null, undefined, {}, { scene: "square" }, { insertSvg: "<svg></svg>" }]) {
    const state = evaluateMontageState(shot, 0.5, 1.2, { width: 1080, height: 1920, seed: 73 });
    assert.equal(state.active, false);
    assert.deepEqual(state.layerOrder, MONTAGE_LAYER_ORDER);
    assert.equal(state.textBehind.visible, false);
    assert.equal(state.crowd.active, false);
    assert.equal(state.vfx.length, 0);
    assert.equal(state.grade.grayscale, false);
    assert.equal(state.radial.active, false);
  }
});

test("evaluateMontageState evaluates B&W grade, radial blur/vignette, textBehind, and subject/foreground", () => {
  const shot = {
    id: "s6",
    montage: { bg: "moon", behind: "ฮัส", grade: "bw", radial: 0.65 },
    actor: "hero",
    foreground: "mic",
    hits: [0.42],
  };
  const state = evaluateMontageState(shot, 0.44, 1.01, {
    width: 1080,
    height: 1920,
    seed: 73,
    assets: {
      moon: "art/moon-with-lips.svg",
      hero: "cast/ton.svg",
      mic: "prop/microphone.svg",
    },
  });

  assert.equal(state.active, true);
  assert.equal(state.bg.key, "moon");
  assert.equal(state.bg.src, "art/moon-with-lips.svg");
  assert.equal(state.textBehind.visible, true);
  assert.equal(state.textBehind.text, "ฮัส");
  assert.ok(state.textBehind.fontSize >= 250, "behind text should be huge typography");
  assert.equal(state.subject.visible, true);
  assert.equal(state.subject.src, "cast/ton.svg");
  assert.equal(state.foreground.visible, true);
  assert.equal(state.foreground.src, "prop/microphone.svg");
  assert.equal(state.grade.mode, "bw");
  assert.equal(state.grade.grayscale, true);
  assert.ok(state.grade.contrast > 1.2);
  assert.equal(state.radial.active, true);
  assert.equal(state.radial.amount, 0.65);
  assert.ok(state.radial.vignetteAlpha > 0.4);
  assert.ok(state.radial.blurLines > 10);
  assert.ok(state.hitPulse > 0.5, "hitPulse should fire right after hit at 0.42");
});

test("evaluateMontageState handles vfxOverlay ring, lightning, speedlines, confetti, fire, debris deterministically", () => {
  const shot = {
    id: "s-vfx",
    montage: { bg: "square" },
    vfxOverlay: [
      { type: "ring", anchor: "pa", at: 0.2 },
      { type: "lightning", anchor: "moon", at: 0.4 },
      { type: "speedlines", anchor: "hero", at: 0.4 },
      { type: "confetti", anchor: "frame", at: 0.55 },
      { type: "fire", anchor: "ground", at: 0.3 },
      { type: "debris", anchor: "hero", at: 0.5 },
    ],
  };

  const before = evaluateMontageState(shot, 0.1, 0.2, { seed: 73 });
  assert.equal(before.vfx.length, 6);
  for (const fx of before.vfx) {
    assert.equal(fx.active, false, `${fx.type} should be inactive before at`);
  }

  const afterA = evaluateMontageState(shot, 0.62, 1.8, { seed: 73 });
  const afterB = evaluateMontageState(shot, 0.62, 1.8, { seed: 73 });
  assert.deepEqual(afterA.vfx, afterB.vfx, "vfxOverlay must be identical across repeated seeks");

  const byType = Object.fromEntries(afterA.vfx.map((v) => [v.type, v]));
  assert.equal(byType.ring.active, true);
  assert.equal(byType.ring.layer, "front");
  assert.ok(byType.ring.radius > 50);

  assert.equal(byType.lightning.active, true);
  assert.equal(byType.lightning.layer, "back");
  assert.ok(byType.lightning.points.length >= 6);

  assert.equal(byType.speedlines.active, true);
  assert.equal(byType.speedlines.layer, "back");
  assert.ok(byType.speedlines.rays.length >= 20);

  assert.equal(byType.confetti.active, true);
  assert.equal(byType.confetti.layer, "front");
  assert.ok(byType.confetti.particles.length >= 30);

  assert.equal(byType.fire.active, true);
  assert.ok(byType.fire.particles.length >= 20);

  assert.equal(byType.debris.active, true);
  assert.ok(byType.debris.particles.length >= 15);
});

test("crowd layout supports n=10..300 and stare/wave/idle deterministically across seek", () => {
  const low = buildCrowdLayout({ n: 2, act: "stare" }, 73, 1080, 1920);
  const high = buildCrowdLayout({ n: 999, act: "wave" }, 73, 1080, 1920);
  assert.equal(low.n, 10);
  assert.equal(low.instances.length, 10);
  assert.equal(low.act, "stare");
  assert.equal(high.n, 300);
  assert.equal(high.instances.length, 300);
  assert.equal(high.act, "wave");

  const shot = { id: "s4", montage: { bg: "square" }, crowd: { n: 300, act: "stare" } };
  const renderer = createMontage2dRenderer(null, { seed: 73, meta: { width: 1080, height: 1920 } });

  const s0 = renderer.seek(0.2, shot, { progress: 0.1 });
  const s1 = renderer.seek(1.8, shot, { progress: 0.9 });
  const s0Back = renderer.seek(0.2, shot, { progress: 0.1 });

  assert.deepEqual(s0.crowd.instances, s1.crowd.instances, "crowd base positions stay stable across shot");
  assert.deepEqual(s0, s0Back, "seeking backwards produces byte-identical state");
  assert.deepEqual(renderer.getLayerOrder(), MONTAGE_LAYER_ORDER);
  renderer.destroy();
});

test("player.html skips Three.js for 2D-only storyboards and handles proxy/montage/silent beats", () => {
  const html = fs.readFileSync(
    path.join(ENGINE_ROOT, "core/render/player.html"),
    "utf8",
  );
  assert.match(html, /has3dShots\s*=\s*shots\.some\(\(s\)\s*=>\s*s\s*&&\s*!s\.montage\s*&&\s*!s\.insertSvg\)/);
  assert.match(html, /if\s*\(has3dShots\)\s*\{/);
  assert.match(html, /createMontage2dRenderer/);
  assert.match(html, /proxyParam/);
  assert.match(html, /startsWith\("<svg"\)/);
  assert.match(html, /isSilentShot/);
});
