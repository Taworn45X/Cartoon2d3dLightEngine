import test from "node:test";
import assert from "node:assert/strict";
import { resolveRenderProfile } from "../core/render/browser-pipe.mjs";

test("resolveRenderProfile: 9:16 proxy profile separates logical, raster, and output sizes at 8 fps", () => {
  const p = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    proxy: true,
  });

  assert.equal(p.logicalWidth, 1080);
  assert.equal(p.logicalHeight, 1920);
  assert.equal(p.rasterWidth, 270);
  assert.equal(p.rasterHeight, 480);
  assert.equal(p.outputWidth, 270);
  assert.equal(p.outputHeight, 480);
  assert.equal(p.fps, 8);
  assert.equal(p.proxy, true);
  assert.equal(p.draft, false);
  assert.equal(p.is2k, false);
  assert.equal(p.skipPostFx, true);
  assert.equal(p.pixelRatio, 1);
});

test("resolveRenderProfile: 16:9 proxy profile uses 480x270 at 8 fps", () => {
  const p = resolveRenderProfile({
    width: 1920,
    height: 1080,
    fps: 60,
    proxy: true,
  });

  assert.equal(p.logicalWidth, 1920);
  assert.equal(p.logicalHeight, 1080);
  assert.equal(p.rasterWidth, 480);
  assert.equal(p.rasterHeight, 270);
  assert.equal(p.outputWidth, 480);
  assert.equal(p.outputHeight, 270);
  assert.equal(p.fps, 8);
  assert.equal(p.proxy, true);
  assert.equal(p.skipPostFx, true);
});

test("resolveRenderProfile: allows independent logical, raster, and output overrides", () => {
  const p = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    fpsOverride: 12,
    proxy: true,
    rasterWidth: 360,
    rasterHeight: 640,
    outputWidth: 540,
    outputHeight: 960,
  });

  assert.equal(p.logicalWidth, 1080);
  assert.equal(p.logicalHeight, 1920);
  assert.equal(p.rasterWidth, 360);
  assert.equal(p.rasterHeight, 640);
  assert.equal(p.outputWidth, 540);
  assert.equal(p.outputHeight, 960);
  assert.equal(p.fps, 12);
  assert.equal(p.proxy, true);
});

test("resolveRenderProfile: non-proxy draft and full paths retain parity", () => {
  const draft9x16 = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    draft: true,
    proxy: false,
  });
  assert.equal(draft9x16.logicalWidth, 1080);
  assert.equal(draft9x16.logicalHeight, 1920);
  assert.equal(draft9x16.rasterWidth, 540);
  assert.equal(draft9x16.rasterHeight, 960);
  assert.equal(draft9x16.outputWidth, 540);
  assert.equal(draft9x16.outputHeight, 960);
  assert.equal(draft9x16.fps, 15);
  assert.equal(draft9x16.draft, true);
  assert.equal(draft9x16.proxy, false);
  assert.equal(draft9x16.skipPostFx, false);

  const draft16x9 = resolveRenderProfile({
    width: 1920,
    height: 1080,
    fps: 30,
    draft: true,
  });
  assert.equal(draft16x9.outputWidth, 960);
  assert.equal(draft16x9.outputHeight, 540);
  assert.equal(draft16x9.fps, 15);

  const full = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    proxy: false,
    draft: false,
  });
  assert.equal(full.logicalWidth, 1080);
  assert.equal(full.logicalHeight, 1920);
  assert.equal(full.rasterWidth, 1080);
  assert.equal(full.rasterHeight, 1920);
  assert.equal(full.outputWidth, 1080);
  assert.equal(full.outputHeight, 1920);
  assert.equal(full.fps, 30);
  assert.equal(full.proxy, false);
  assert.equal(full.draft, false);
  assert.equal(full.skipPostFx, false);

  const full2k = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    is2k: true,
  });
  assert.equal(full2k.outputWidth, 1440);
  assert.equal(full2k.outputHeight, 2560);
  assert.equal(full2k.is2k, true);
  assert.equal(full2k.skipPostFx, false);

  const proxyOverridesDraft = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    proxy: true,
    draft: true,
    is2k: true,
  });
  assert.equal(proxyOverridesDraft.proxy, true);
  assert.equal(proxyOverridesDraft.draft, false);
  assert.equal(proxyOverridesDraft.is2k, false);
  assert.equal(proxyOverridesDraft.outputWidth, 270);
  assert.equal(proxyOverridesDraft.outputHeight, 480);
  assert.equal(proxyOverridesDraft.fps, 8);
});
