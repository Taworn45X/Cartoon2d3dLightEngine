/** Browser regression probe: measure rendered item positions around ownership transfers. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer, launchSwiftShaderBrowser, ENGINE_ROOT } from "../core/render/browser-pipe.mjs";

const projectDir = path.join(ENGINE_ROOT, "projects", "demo-interactions-3d");
const template = JSON.parse(fs.readFileSync(path.join(projectDir, "storyboard.json"), "utf8"));
const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
let browser;
try {
  browser = await launchSwiftShaderBrowser();
  const measurements = [];
  for (const itemType of ["gift_box", "coffee_cup"]) {
    const storyboard = structuredClone(template);
    const shot = storyboard.shots[0];
    storyboard.shots = [shot];
    shot.items = [{ id: "object1", type: itemType, onProp: "table1" }];
    shot.actors = [shot.actors[0]];
    shot.actors[0].x = -0.35;
    shot.actors[0].z = 0.52;
    shot.actors[0].sequence = [
      { action: "pick_up", object: "object1", start: 0.05, end: 0.45, transferAt: 0.25 },
      { action: "put_down", object: "object1", onProp: "table1", start: 0.55, end: 0.95, transferAt: 0.75 },
    ];
    const timing = { duration: 4, chunks: [{ key: shot.key, shotId: shot.id, start: 0, end: 4, words: [] }] };
    const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
    try {
      await page.addInitScript(({ s, t }) => { window.__LIGHTENGINE_DATA__ = { storyboard: s, timing: t }; }, { s: storyboard, t: timing });
      await page.goto(`${baseUrl}/core/render/player.html?style=3d-diorama`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__), null, { timeout: 30000 });
      const error = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
      assert.equal(error, null);
      for (const [kind, transferTime] of [["pick_up", 1], ["put_down", 3]]) {
        const sample = (time) => page.evaluate((t) => {
          window.__LIGHTENGINE__.seek(t);
          const state = window.__LIGHTENGINE__.getActiveState();
          return { item: state.items.object1, hands: state.hands.mint };
        }, time);
        const before = await sample(transferTime - 0.001);
        const after = await sample(transferTime + 0.001);
        assert.ok(before.item && after.item, `${itemType}: item state missing`);
        assert.ok(before.hands?.right && after.hands?.right, `${itemType}: hand socket missing`);
        const distance = Math.hypot(...before.item.worldPos.map((n, i) => n - after.item.worldPos[i]));
        const handGapBefore = Math.hypot(...before.item.worldPos.map((n, i) => n - before.hands.right[i]));
        measurements.push({ itemType, kind, before, after, distance, handGapBefore });
      }
    } finally {
      await page.close();
    }
  }
  console.log(JSON.stringify(measurements, null, 2));
  const gaps = measurements.filter((m) => m.distance > 0.05);
  assert.equal(gaps.length, 0, `Visible position jumps at ${gaps.length} transfer(s)`);
} finally {
  await browser?.close();
  server.close();
}
