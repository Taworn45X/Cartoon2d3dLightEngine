/**
 * Playwright + Three.js E2E verification of real 3D interactions in `demo-interactions-3d`:
 * - Walk -> Pick up -> Hand over (actual Three.js reparenting + world-space position movement)
 * - Targeted open_door (door_left opens, door_right stays 0) -> walk -> sit_talk on sofa1
 * - Dual actors with different actions + world-space lookAt
 * - Deterministic out-of-order seek
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer, launchSwiftShaderBrowser, ENGINE_ROOT } from "../core/render/browser-pipe.mjs";

const projectDir = path.join(ENGINE_ROOT, "projects", "demo-interactions-3d");
const sb = JSON.parse(fs.readFileSync(path.join(projectDir, "storyboard.json"), "utf8"));
const tm = fs.existsSync(path.join(projectDir, "timing.json"))
  ? JSON.parse(fs.readFileSync(path.join(projectDir, "timing.json"), "utf8"))
  : {
      duration: 12,
      chunks: [
        { key: "b1", shotId: "s1", start: 0.25, end: 4.0, words: [] },
        { key: "b2", shotId: "s2", start: 4.25, end: 8.0, words: [] },
        { key: "b3", shotId: "s3", start: 8.25, end: 11.75, words: [] },
      ],
    };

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

  const w0End = tm.chunks[0].end;
  const w1End = tm.chunks[1].end;
  const w2End = Math.max(tm.duration, tm.chunks[2].end);

  // Shot 1: before pick_up (p=0.1), after pick_up (p=0.52), after hand_over (p=0.92)
  const s1Before = await seekState(w0End * 0.1);
  const s1Picked = await seekState(w0End * 0.52);
  const s1Handed = await seekState(w0End * 0.92);

  assert.equal(s1Before.items.gift1.owner, null, "gift1 must start on table, not in hand");
  assert.equal(s1Picked.items.gift1.owner, "mint", "gift1 must transfer to mint after pick_up");
  assert.equal(s1Handed.items.gift1.owner, "ton", "gift1 must transfer to ton after hand_over");
  assert.ok(s1Handed.items.gift1.worldPos[0] > s1Before.items.gift1.worldPos[0] + 0.4, "gift1 world X must move right into ton's hand");

  // Shot 2: targeted open_door (p=0.45) + seated on sofa1 (p=0.85)
  const s2Door = await seekState(w0End + (w1End - w0End) * 0.45);
  const s2Seated = await seekState(w0End + (w1End - w0End) * 0.85);
  assert.ok(s2Door.doors.door_left > 1.3, `door_left must open, got ${s2Door.doors.door_left}`);
  assert.equal(s2Door.doors.door_right, 0, "door_right must remain completely closed");
  assert.ok(s2Seated.actors.ton.seatHeight > 0.44, "ton must be anchored to sofa1 seat");
  assert.ok(s2Seated.actors.mint.seatHeight > 0.44, "mint must be anchored to sofa1 seat");

  // Shot 3: dual actors + world-space lookAt + held cup
  const s3Mid = await seekState(w1End + (w2End - w1End) * 0.5);
  assert.equal(s3Mid.items.cup1.owner, "ton");
  assert.ok(s3Mid.actors.mint.lookAtYaw > 0.3, `mint must look right at ton, got ${s3Mid.actors.mint.lookAtYaw}`);
  assert.ok(s3Mid.actors.ton.lookAtYaw < -0.3, `ton must look left at mint, got ${s3Mid.actors.ton.lookAtYaw}`);

  // Deterministic backward seek from s3 -> s1Before -> s1Handed
  const replayBefore = await seekState(w0End * 0.1);
  const replayHanded = await seekState(w0End * 0.92);
  assert.deepEqual(replayBefore.items.gift1, s1Before.items.gift1, "Backward seek must restore gift1 onto table");
  assert.deepEqual(replayHanded.items.gift1, s1Handed.items.gift1, "Forward replay must restore gift1 into ton's hand");

  console.log(
    JSON.stringify(
      {
        ok: true,
        s1_gift1: {
          before: s1Before.items.gift1,
          picked: s1Picked.items.gift1,
          handed: s1Handed.items.gift1,
        },
        s2_doors: s2Door.doors,
        s2_seats: { ton: s2Seated.actors.ton.seatHeight, mint: s2Seated.actors.mint.seatHeight },
        s3_lookAt: { mint: s3Mid.actors.mint.lookAtYaw, ton: s3Mid.actors.ton.lookAtYaw, cup1: s3Mid.items.cup1.owner },
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
  server.close();
}
