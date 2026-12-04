/**
 * End-to-end Playwright + Three.js runtime check for P0/P1/P2/P3 invariants:
 * - Zero shot-2 flash at t=0.0333
 * - Real 3D stage switching between shots (street <-> pedestal, street -> living_room -> street -> rooftop)
 * - Deterministic seek(t) (seeking away and back reproduces exact bounds)
 * - Geometry/material cache reuse across multiple character instances
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer, launchSwiftShaderBrowser, ENGINE_ROOT } from "../core/render/browser-pipe.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function inspectProject(browser, relProj, checks) {
  const projectDir = path.join(ENGINE_ROOT, relProj);
  const sb = JSON.parse(fs.readFileSync(path.join(projectDir, "storyboard.json"), "utf8"));
  const tmPath = path.join(projectDir, "timing.json");
  const tm = fs.existsSync(tmPath)
    ? JSON.parse(fs.readFileSync(tmPath, "utf8"))
    : {
        duration: sb.shots.length * 3,
        chunks: sb.shots.map((s, i) => ({ key: s.key, shotId: s.id, start: i * 3 + 0.3, end: (i + 1) * 3 - 0.2, words: [] })),
      };

  const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    await page.addInitScript(({ s, t }) => {
      window.__LIGHTENGINE_DATA__ = { storyboard: s, timing: t };
    }, { s: sb, t: tm });

    await page.goto(`${baseUrl}/core/render/player.html?style=3d-diorama&projectDir=${encodeURIComponent(`${baseUrl}/project`)}`, {
      waitUntil: "networkidle",
    });
    await page.waitForFunction(() => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__), null, {
      timeout: 30000,
    });
    const err = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
    assert.equal(err, null, `Player error: ${err}`);

    const results = [];
    for (const c of checks) {
      const state = await page.evaluate((t) => {
        window.__LIGHTENGINE__.seek(t);
        return {
          t,
          resolved: window.__LIGHTENGINE__.resolveShot(t),
          active: window.__LIGHTENGINE__.getActiveState(),
          bounds: window.__LIGHTENGINE__.getSubjectBounds(),
        };
      }, c.t);
      assert.equal(state.active.shotId, c.shotId, `${relProj} @ t=${c.t}: expected shot ${c.shotId}, got ${state.active.shotId}`);
      assert.equal(state.active.stageName, c.stageName, `${relProj} @ t=${c.t}: expected stage ${c.stageName}, got ${state.active.stageName}`);
      results.push(state);
    }

    // Determinism check: seek back to checks[0].t and compare bounds
    const replay = await page.evaluate((t) => {
      window.__LIGHTENGINE__.seek(t);
      return window.__LIGHTENGINE__.getSubjectBounds();
    }, checks[0].t);
    assert.deepEqual(replay, results[0].bounds, `${relProj}: non-deterministic seek bounds`);

    return results;
  } finally {
    await page.close();
    server.close();
  }
}

const browser = await launchSwiftShaderBrowser();
try {
  const smokeRes = await inspectProject(browser, "projects/smoke-3d", [
    { t: 0, shotId: "s1", stageName: "street" },
    { t: 1 / 30, shotId: "s1", stageName: "street" },
    { t: 0.49, shotId: "s1", stageName: "street" },
    { t: 0.5, shotId: "s1", stageName: "street" },
    { t: 3.7, shotId: "s2", stageName: "pedestal" },
    { t: 4.5, shotId: "s2", stageName: "pedestal" },
    { t: 7.9, shotId: "s2", stageName: "pedestal" },
  ]);

  const showTm = JSON.parse(fs.readFileSync(path.join(ENGINE_ROOT, "projects/showcase-reusable/timing.json"), "utf8"));
  const mid = (idx) => +(((showTm.chunks[idx].start + showTm.chunks[idx].end) / 2).toFixed(3));
  const showRes = await inspectProject(browser, "projects/showcase-reusable", [
    { t: 0.05, shotId: "s1", stageName: "street" },
    { t: mid(1), shotId: "s2", stageName: "living_room" },
    { t: mid(2), shotId: "s3", stageName: "street" },
    { t: mid(3), shotId: "s4", stageName: "rooftop" },
  ]);

  const cache = showRes[showRes.length - 1].active.cacheStats;
  assert.ok(cache.geometries > 0 && cache.geometries < 50, `Unexpected geometry cache count: ${cache.geometries}`);
  assert.ok(cache.materials > 0 && cache.materials < 50, `Unexpected material cache count: ${cache.materials}`);

  console.log(
    JSON.stringify(
      {
        ok: true,
        smokeStagesChecked: smokeRes.map((r) => `${r.t.toFixed(3)}:${r.active.shotId}/${r.active.stageName}`),
        showcaseStagesChecked: showRes.map((r) => `${r.t.toFixed(3)}:${r.active.shotId}/${r.active.stageName}`),
        characterCacheStats: cache,
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
}
