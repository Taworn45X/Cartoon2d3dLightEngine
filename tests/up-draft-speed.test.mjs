import test from "node:test";
import assert from "node:assert/strict";
import { resolveRenderProfile, buildPlayerUrl } from "../core/render/browser-pipe.mjs";

test("draft 9:16 profile draws WebGL directly at 540x960 @ 15fps and emits draft raster URL params", () => {
  const profile = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    draft: true,
    proxy: false,
  });

  assert.equal(profile.logicalWidth, 1080);
  assert.equal(profile.logicalHeight, 1920);
  assert.equal(profile.rasterWidth, 540);
  assert.equal(profile.rasterHeight, 960);
  assert.equal(profile.outputWidth, 540);
  assert.equal(profile.outputHeight, 960);
  assert.equal(profile.fps, 15);
  assert.equal(profile.draft, true);
  assert.equal(profile.proxy, false);
  assert.equal(profile.is2k, false);
  assert.equal(profile.pixelRatio, 1);

  const url = new URL(buildPlayerUrl({
    baseUrl: "http://127.0.0.1:4321",
    style: "2din3dland",
    subtitles: true,
    profile,
  }));
  assert.equal(url.searchParams.get("style"), "2din3dland");
  assert.equal(url.searchParams.get("subtitles"), "true");
  assert.equal(url.searchParams.get("draft"), "1");
  assert.equal(url.searchParams.get("proxy"), null);
  assert.equal(url.searchParams.get("rasterWidth"), "540");
  assert.equal(url.searchParams.get("rasterHeight"), "960");
});

test("draft 16:9 profile draws WebGL directly at 960x540 @ 15fps and emits draft raster URL params", () => {
  const profile = resolveRenderProfile({
    width: 1920,
    height: 1080,
    fps: 30,
    draft: true,
    proxy: false,
  });

  assert.equal(profile.logicalWidth, 1920);
  assert.equal(profile.logicalHeight, 1080);
  assert.equal(profile.rasterWidth, 960);
  assert.equal(profile.rasterHeight, 540);
  assert.equal(profile.outputWidth, 960);
  assert.equal(profile.outputHeight, 540);
  assert.equal(profile.fps, 15);
  assert.equal(profile.draft, true);
  assert.equal(profile.proxy, false);

  const url = new URL(buildPlayerUrl({
    baseUrl: "http://127.0.0.1:4321",
    style: "2din3dland",
    subtitles: false,
    profile,
  }));
  assert.equal(url.searchParams.get("subtitles"), "false");
  assert.equal(url.searchParams.get("draft"), "1");
  assert.equal(url.searchParams.get("proxy"), null);
  assert.equal(url.searchParams.get("rasterWidth"), "960");
  assert.equal(url.searchParams.get("rasterHeight"), "540");
});

test("proxy profile stays 270x480 (9:16) / 480x270 (16:9) @ 8fps with skipPostFx and proxy URL params", () => {
  const p9x16 = resolveRenderProfile({
    width: 1080,
    height: 1920,
    fps: 30,
    proxy: true,
    draft: true,
  });
  assert.equal(p9x16.rasterWidth, 270);
  assert.equal(p9x16.rasterHeight, 480);
  assert.equal(p9x16.outputWidth, 270);
  assert.equal(p9x16.outputHeight, 480);
  assert.equal(p9x16.fps, 8);
  assert.equal(p9x16.proxy, true);
  assert.equal(p9x16.draft, false);
  assert.equal(p9x16.skipPostFx, true);

  const url9x16 = new URL(buildPlayerUrl({
    baseUrl: "http://127.0.0.1:4321",
    style: "2din3dland",
    profile: p9x16,
  }));
  assert.equal(url9x16.searchParams.get("proxy"), "1");
  assert.equal(url9x16.searchParams.get("draft"), null);
  assert.equal(url9x16.searchParams.get("rasterWidth"), "270");
  assert.equal(url9x16.searchParams.get("rasterHeight"), "480");

  const p16x9 = resolveRenderProfile({
    width: 1920,
    height: 1080,
    fps: 30,
    proxy: true,
  });
  assert.equal(p16x9.rasterWidth, 480);
  assert.equal(p16x9.rasterHeight, 270);
  assert.equal(p16x9.fps, 8);

  const url16x9 = new URL(buildPlayerUrl({
    baseUrl: "http://127.0.0.1:4321",
    style: "2din3dland",
    profile: p16x9,
  }));
  assert.equal(url16x9.searchParams.get("proxy"), "1");
  assert.equal(url16x9.searchParams.get("rasterWidth"), "480");
  assert.equal(url16x9.searchParams.get("rasterHeight"), "270");
});

test("full render retains 1080x1920 @ 30fps parity with no draft/proxy query overrides", () => {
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

  const url = new URL(buildPlayerUrl({
    baseUrl: "http://127.0.0.1:4321",
    style: "2din3dland",
    profile: full,
  }));
  assert.equal(url.searchParams.get("proxy"), null);
  assert.equal(url.searchParams.get("draft"), null);
  assert.equal(url.searchParams.get("rasterWidth"), null);
  assert.equal(url.searchParams.get("rasterHeight"), null);
});
