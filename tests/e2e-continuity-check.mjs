/**
 * Playwright + Three.js E2E test for P0-P4 cross-shot continuity & preconditions
 * on `projects/demo-continuity-3d`.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer, launchSwiftShaderBrowser, ENGINE_ROOT } from "../core/render/browser-pipe.mjs";

const projectDir = path.join(ENGINE_ROOT, "projects", "demo-continuity-3d");
const sb = JSON.parse(fs.readFileSync(path.join(projectDir, "storyboard.json"), "utf8"));
const tm = JSON.parse(fs.readFileSync(path.join(projectDir, "timing.json"), "utf8"));

const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
const browser = await launchSwiftShaderBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.addInitScript(({ s, t }) => {
    window.__LIGHTENGINE_DATA__ = { storyboard: s, timing: t };
  }, { s: sb, t: tm });

  await page.goto(`${baseUrl}/core/render/player.html?style=3d-diorama`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__), null, { timeout: 30000 });
  const err = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
  assert.equal(err, null, `Player error: ${err}`);

  const seekState = (t) =>
    page.evaluate((sec) => {
      window.__LIGHTENGINE__.seek(sec);
      return window.__LIGHTENGINE__.getActiveState();
    }, t);

  const cutT = tm.chunks[0].end;
  const endT = tm.duration;

  const s1Start = await seekState(0.05);
  const s1End = await seekState(cutT - 0.01);
  const s2Start = await seekState(cutT + 0.01);
  const s2Seated = await seekState(cutT + (endT - cutT) * 0.58);
  const s2End = await seekState(cutT + (endT - cutT) * 0.94);

  // Zero precondition errors
  for (const st of [s1Start, s1End, s2Start, s2Seated, s2End]) {
    assert.equal(st.preconditionErrors.length, 0, JSON.stringify(st.preconditionErrors));
  }

  // Shot 1 start -> end: gift1 starts on table1, ends in ton's hand; door_left open, door_right closed
  assert.equal(s1Start.items.gift1.owner, null);
  assert.equal(s1End.items.gift1.owner, "ton");
  assert.equal(s1End.doors.door_left, 1.35);
  assert.equal(s1End.doors.door_right, 0);

  // Cross-shot cut continuity (s1End -> s2Start): zero warp, same owner, same doors!
  assert.equal(s2Start.shotId, "s2");
  assert.equal(s2Start.items.gift1.owner, "ton", "gift1 must remain in ton's hand across shot cut");
  assert.equal(s2Start.doors.door_left, 1.35, "door_left must remain open across shot cut");
  assert.equal(s2Start.doors.door_right, 0, "door_right must remain closed across shot cut");
  const mintJump = Math.hypot(s2Start.actors.mint.x - s1End.actors.mint.x, s2Start.actors.mint.z - s1End.actors.mint.z);
  const tonJump = Math.hypot(s2Start.actors.ton.x - s1End.actors.ton.x, s2Start.actors.ton.z - s1End.actors.ton.z);
  assert.ok(mintJump < 0.06, `Mint jumped ${mintJump.toFixed(3)}u across cut`);
  assert.ok(tonJump < 0.06, `Ton jumped ${tonJump.toFixed(3)}u across cut`);

  // Shot 2 seated holding gift1 -> end stays seated after put_down onto table1
  assert.equal(s2Seated.actors.ton.sitBlend, 1);
  assert.equal(s2Seated.items.gift1.owner, "ton");
  assert.equal(s2End.actors.ton.sitBlend, 1, "Ton must stay seated after sit_talk ends");
  assert.equal(s2End.actors.ton.seatedOn, "sofa1");
  assert.equal(s2End.items.gift1.owner, null, "gift1 must be placed on table1 after put_down");

  // Backward seek determinism
  const replayS1Start = await seekState(0.05);
  const replayS2Start = await seekState(cutT + 0.01);
  assert.deepEqual(replayS1Start.items.gift1, s1Start.items.gift1);
  assert.deepEqual(replayS2Start.items.gift1, s2Start.items.gift1);

  console.log(
    JSON.stringify(
      {
        ok: true,
        cutContinuity: {
          mintJump: +mintJump.toFixed(4),
          tonJump: +tonJump.toFixed(4),
          s1EndOwner: s1End.items.gift1.owner,
          s2StartOwner: s2Start.items.gift1.owner,
          doorsAcrossCut: s2Start.doors,
        },
        s2End: {
          tonSitBlend: s2End.actors.ton.sitBlend,
          tonSeatedOn: s2End.actors.ton.seatedOn,
          gift1: s2End.items.gift1,
        },
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
  server.close();
}
