/**
 * Playwright + Three.js E2E test for 3-shot continuity, ground put_down world-pos invariance,
 * door persistence across Shot 2 -> Shot 3 (without re-declaring props/actors),
 * and out-of-order/backward seek determinism.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer, launchSwiftShaderBrowser, ENGINE_ROOT } from "../core/render/browser-pipe.mjs";

const projectDir = path.join(ENGINE_ROOT, "projects", "demo-continuity-3shot");
const sb = JSON.parse(fs.readFileSync(path.join(projectDir, "storyboard.json"), "utf8"));
const timingPath = path.join(projectDir, "timing.json");
const tm = fs.existsSync(timingPath)
  ? JSON.parse(fs.readFileSync(timingPath, "utf8"))
  : {
      duration: 12.0,
      chunks: [
        { key: "b1", shotId: "s1", start: 0.2, end: 3.8 },
        { key: "b2", shotId: "s2", start: 4.0, end: 8.2 },
        { key: "b3", shotId: "s3", start: 8.4, end: 11.6 },
      ],
    };

const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
const browser = await launchSwiftShaderBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.addInitScript(
    ({ s, t }) => {
      window.__LIGHTENGINE_DATA__ = { storyboard: s, timing: t };
    },
    { s: sb, t: tm }
  );

  await page.goto(`${baseUrl}/core/render/player.html?style=3d-diorama`, { waitUntil: "networkidle" });
  await page.waitForFunction(
    () => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__),
    null,
    { timeout: 30000 }
  );
  const err = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
  assert.equal(err, null, `Player error: ${err}`);

  const seekState = (t) =>
    page.evaluate((sec) => {
      window.__LIGHTENGINE__.seek(sec);
      return window.__LIGHTENGINE__.getActiveState();
    }, t);

  const cut12 = tm.chunks[0].end;
  const cut23 = tm.chunks[1].end;
  const endT = tm.duration;

  // 1. Shot 1 end -> Shot 2 start (exact cut continuity)
  const s1End = await seekState(cut12 - 0.01);
  const s2Start = await seekState(cut12 + 0.01);
  assert.equal(s1End.shotId, "s1");
  assert.equal(s2Start.shotId, "s2");
  assert.equal(s1End.items.gift1.owner, "ton", "Ton must own gift1 at Shot 1 end");
  assert.equal(s2Start.items.gift1.owner, "ton", "Ton must still own gift1 at Shot 2 start");
  const tonCut12 = Math.hypot(s1End.actors.ton.x - s2Start.actors.ton.x, s1End.actors.ton.z - s2Start.actors.ton.z);
  assert.ok(tonCut12 < 0.06, `Ton cut 1->2 jump too large: ${tonCut12}`);

  // 2. Shot 2: right after ground put_down (p~0.76) vs end after Ton walks away (p~0.98)
  const s2AfterPut = await seekState(cut12 + (cut23 - cut12) * 0.76);
  const s2End = await seekState(cut23 - 0.01);
  assert.equal(s2AfterPut.shotId, "s2");
  assert.equal(s2AfterPut.items.gift1.owner, null, "gift1 must be on floor after put_down");
  assert.equal(s2End.items.gift1.owner, null, "gift1 must remain on floor after Ton walks away");
  const giftDrift = Math.hypot(
    s2AfterPut.items.gift1.worldPos[0] - s2End.items.gift1.worldPos[0],
    s2AfterPut.items.gift1.worldPos[2] - s2End.items.gift1.worldPos[2]
  );
  assert.ok(giftDrift < 0.001, `gift1 drifted on floor while Ton walked away: ${giftDrift}`);
  const tonDistFromGift = Math.hypot(
    s2End.actors.ton.x - s2End.items.gift1.worldPos[0],
    s2End.actors.ton.z - s2End.items.gift1.worldPos[2]
  );
  assert.ok(tonDistFromGift > 1.0, `Ton must have walked away from gift1, dist=${tonDistFromGift}`);

  // 3. Shot 3 (omits BOTH props and actors!): door_left MUST still be open, door_right closed, gift1 on floor!
  const s3Start = await seekState(cut23 + 0.01);
  const s3Mid = await seekState(cut23 + (endT - cut23) * 0.5);
  assert.equal(s3Start.shotId, "s3");
  assert.equal(s3Mid.shotId, "s3");
  assert.ok(Math.abs(s3Start.doors.door_left - 1.35) < 0.01, `door_left lost open state in Shot 3: ${s3Start.doors.door_left}`);
  assert.equal(s3Start.doors.door_right, 0, `door_right must stay closed in Shot 3: ${s3Start.doors.door_right}`);
  assert.equal(s3Mid.items.gift1.owner, null, "gift1 must stay on floor in Shot 3");
  const giftCut23 = Math.hypot(
    s2End.items.gift1.worldPos[0] - s3Mid.items.gift1.worldPos[0],
    s2End.items.gift1.worldPos[2] - s3Mid.items.gift1.worldPos[2]
  );
  assert.ok(giftCut23 < 0.001, `gift1 moved across Shot 2->3 cut: ${giftCut23}`);
  const tonCut23 = Math.hypot(s2End.actors.ton.x - s3Start.actors.ton.x, s2End.actors.ton.z - s3Start.actors.ton.z);
  assert.ok(tonCut23 < 0.06, `Ton cut 2->3 jump too large: ${tonCut23}`);

  // 4. Out-of-order / backward seek determinism (Shot 3 -> Shot 1 -> Shot 3)
  const s1Again = await seekState(0.05);
  assert.equal(s1Again.shotId, "s1");
  assert.equal(s1Again.items.gift1.owner, null);
  assert.equal(s1Again.doors.door_left, 0);

  const s3Again = await seekState(cut23 + (endT - cut23) * 0.5);
  assert.deepEqual(s3Again.doors, s3Mid.doors, "Backward/forward seek must produce identical Shot 3 doors");
  assert.deepEqual(s3Again.items.gift1.worldPos, s3Mid.items.gift1.worldPos, "Backward/forward seek must produce identical Shot 3 gift1 pos");
  assert.equal((s3Again.preconditionErrors || []).length, 0);

  console.log(
    JSON.stringify(
      {
        ok: true,
        tonCut12: +tonCut12.toFixed(4),
        tonCut23: +tonCut23.toFixed(4),
        giftDrift: +giftDrift.toFixed(4),
        tonDistFromGift: +tonDistFromGift.toFixed(4),
        s3Doors: s3Mid.doors,
        s3Gift1: s3Mid.items.gift1,
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
  server.close();
}
