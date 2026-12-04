/**
 * Cover frame generator (1080x1920) using Playwright + player.html.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ENGINE_ROOT,
  startStaticServer,
  launchSwiftShaderBrowser,
} from "./browser-pipe.mjs";

/**
 * Render a single 1080x1920 cover image at timestamp `t`.
 * @param {object} options
 * @param {string} options.storyboardPath
 * @param {string} [options.timingPath]
 * @param {string} options.outPath
 * @param {number} [options.t]
 * @param {string} [options.style]
 * @param {boolean} [options.subtitles=true]
 */
export async function generateCover(options) {
  const storyboardPath = path.resolve(options.storyboardPath);
  const projectDir = path.dirname(storyboardPath);
  const storyboard = JSON.parse(fs.readFileSync(storyboardPath, "utf8"));
  const timing = options.timingPath && fs.existsSync(options.timingPath)
    ? JSON.parse(fs.readFileSync(path.resolve(options.timingPath), "utf8"))
    : {
        duration: Math.max(1, (storyboard.shots?.length || 1) * 3),
        chunks: (storyboard.shots || []).map((s, i) => ({
          key: s.key,
          shotId: s.id,
          start: i * 3,
          end: (i + 1) * 3,
          words: [],
        })),
      };

  const width = Number(storyboard.meta?.width || 1080);
  const height = Number(storyboard.meta?.height || 1920);
  const firstChunk = timing.chunks?.[0];
  const heroTime =
    options.t !== undefined
      ? Number(options.t)
      : firstChunk
        ? (firstChunk.start + firstChunk.end) * 0.5
        : 0.5;

  const outPath = path.resolve(options.outPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });

    await page.addInitScript(
      ({ sb, tm }) => {
        window.__LIGHTENGINE_DATA__ = { storyboard: sb, timing: tm };
      },
      { sb: storyboard, tm: timing }
    );

    const style = options.style || storyboard.style || "3d-diorama";
    const subsFlag = options.subtitles === false ? "false" : "true";
    const playerUrl = `${baseUrl}/core/render/player.html?style=${encodeURIComponent(style)}&projectDir=${encodeURIComponent(`${baseUrl}/project`)}&subtitles=${subsFlag}`;

    await page.goto(playerUrl, { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__),
      null,
      { timeout: 30000 }
    );

    const bootErr = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
    if (bootErr) throw new Error(`Cover boot failed: ${bootErr}`);

    await page.evaluate((timeSec) => window.__LIGHTENGINE__.seek(timeSec), heroTime);
    const type = outPath.toLowerCase().endsWith(".jpg") || outPath.toLowerCase().endsWith(".jpeg")
      ? "jpeg"
      : "png";
    await page.screenshot({ path: outPath, type, quality: type === "jpeg" ? 92 : undefined });

    return { ok: true, outPath, t: heroTime, width, height };
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const storyboardPath = getArg("--storyboard");
  const outPath = getArg("--out") || "cover.png";
  if (!storyboardPath) {
    console.error("Usage: node cover.mjs --storyboard <path> [--timing <path>] [--out <cover.png>] [--t 0.5]");
    process.exit(1);
  }
  generateCover({
    storyboardPath,
    timingPath: getArg("--timing"),
    outPath,
    t: getArg("--t") !== undefined ? Number(getArg("--t")) : undefined,
    style: getArg("--style"),
  })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
