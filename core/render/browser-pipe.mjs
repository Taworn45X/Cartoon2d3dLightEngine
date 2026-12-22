/**
 * Playwright Chromium -> FFmpeg single-pass frame pipe.
 * Steps deterministic frames at t = f / fps using SwiftShader WebGL and pipes PNG frames
 * into ffmpeg stdin alongside mix.wav to produce final.mp4.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildFallbackTiming } from "./shot-timeline.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ENGINE_ROOT = path.resolve(__dirname, "../..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
};

/**
 * Start a lightweight static HTTP server rooted at Cartoon2d3dLightEngine (and optional project dir).
 * @param {string} rootDir
 * @param {string} [projectDir]
 * @returns {Promise<{ server: http.Server, baseUrl: string }>}
 */
export function startStaticServer(rootDir, projectDir) {
  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const safeRel = reqPath.replace(/^\/+/, "");

    let filePath = path.resolve(rootDir, safeRel);
    if (!filePath.startsWith(path.resolve(rootDir))) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    if (!fs.existsSync(filePath) && projectDir && safeRel.startsWith("project/")) {
      const projRel = safeRel.slice("project/".length);
      const candidate = path.resolve(projectDir, projRel);
      if (candidate.startsWith(path.resolve(projectDir)) && fs.existsSync(candidate)) {
        filePath = candidate;
      }
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Access-Control-Allow-Origin": "*",
    });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

let nvencCached = null;

export function hasNvencEncoder(ffmpegBin = "ffmpeg") {
  if (nvencCached !== null) return nvencCached;
  try {
    const out = execFileSync(ffmpegBin, ["-hide_banner", "-encoders"], { encoding: "utf8", timeout: 5000 });
    nvencCached = out.includes("h264_nvenc");
  } catch {
    nvencCached = false;
  }
  return nvencCached;
}

export async function launchSwiftShaderBrowser(opts = {}) {
  const { chromium } = await import("playwright");
  const useGpu = Boolean(opts.gpu || process.env.LIGHTENGINE_GPU === "1");
  const gpuArgs = useGpu
    ? [
        "--use-gl=angle",
        ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
        "--enable-webgl",
        "--enable-gpu-rasterization",
        "--ignore-gpu-blocklist",
        "--no-sandbox",
        "--disable-dev-shm-usage",
      ]
    : [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-webgl",
        "--ignore-gpu-blocklist",
        "--no-sandbox",
        "--disable-dev-shm-usage",
      ];
  return chromium.launch({
    headless: true,
    args: gpuArgs,
  });
}

function writeFrameWithBackpressure(stream, buffer) {
  return new Promise((resolve, reject) => {
    if (stream.write(buffer)) {
      resolve();
      return;
    }
    const onDrain = () => {
      stream.off("error", onError);
      resolve();
    };
    const onError = (err) => {
      stream.off("drain", onDrain);
      reject(err);
    };
    stream.once("drain", onDrain);
    stream.once("error", onError);
  });
}

/**
 * Resolve separated logical, raster/drawingBuffer, and output video dimensions + fps.
 * Keeps existing draft and full-resolution paths intact when proxy is false.
 */
export function resolveRenderProfile({
  width,
  height,
  fps,
  fpsOverride,
  proxy = false,
  draft = false,
  is2k = false,
  rasterWidth,
  rasterHeight,
  outputWidth,
  outputHeight,
  pixelRatio = 1,
  actingMode = "preview",
} = {}) {
  const logicalWidth = Number(width) > 0 ? Math.round(Number(width)) : 1080;
  const logicalHeight = Number(height) > 0 ? Math.round(Number(height)) : 1920;
  const baseFps = Number(fps) > 0 ? Number(fps) : 30;
  const isLandscape = logicalWidth > logicalHeight;
  const isProxy = Boolean(proxy);
  const isDraft = Boolean(draft) && !isProxy;
  const use2k = Boolean(is2k) && !isDraft && !isProxy;

  const defaultOutW = isProxy
    ? (isLandscape ? 480 : 270)
    : isDraft
      ? (isLandscape ? 960 : 540)
      : use2k
        ? (isLandscape ? 2560 : 1440)
        : logicalWidth;
  const defaultOutH = isProxy
    ? (isLandscape ? 270 : 480)
    : isDraft
      ? (isLandscape ? 540 : 960)
      : use2k
        ? (isLandscape ? 1440 : 2560)
        : logicalHeight;

  const finalOutW = Number(outputWidth) > 0 ? Math.round(Number(outputWidth)) : defaultOutW;
  const finalOutH = Number(outputHeight) > 0 ? Math.round(Number(outputHeight)) : defaultOutH;
  const finalRasterW = Number(rasterWidth) > 0 ? Math.round(Number(rasterWidth)) : finalOutW;
  const finalRasterH = Number(rasterHeight) > 0 ? Math.round(Number(rasterHeight)) : finalOutH;

  const resolvedFps = Number(fpsOverride) > 0
    ? Number(fpsOverride)
    : isProxy
      ? 8
      : isDraft
        ? 15
        : baseFps;

  const safePixelRatio = Number(pixelRatio) > 0 ? Number(pixelRatio) : 1;
  const resolvedActingMode = actingMode === "legacy" ? "legacy" : "preview";

  return {
    logicalWidth,
    logicalHeight,
    rasterWidth: finalRasterW,
    rasterHeight: finalRasterH,
    outputWidth: finalOutW,
    outputHeight: finalOutH,
    fps: resolvedFps,
    proxy: isProxy,
    draft: isDraft,
    is2k: use2k,
    pixelRatio: safePixelRatio,
    skipPostFx: isProxy,
    actingMode: resolvedActingMode,
  };
}

/**
 * Build player.html URL with deterministic style, subtitle, and profile raster query params.
 */
export function buildPlayerUrl({ baseUrl, style, subtitles = true, profile }) {
  const subsFlag = subtitles === false ? "false" : "true";
  const profileParams = profile?.proxy
    ? `&proxy=1&rasterWidth=${profile.rasterWidth}&rasterHeight=${profile.rasterHeight}`
    : profile?.draft
      ? `&draft=1&rasterWidth=${profile.rasterWidth}&rasterHeight=${profile.rasterHeight}`
      : "";
  const actingParam = profile?.actingMode === "legacy" ? "&actingMode=legacy" : "";
  return `${baseUrl}/core/render/player.html?style=${encodeURIComponent(style)}&projectDir=${encodeURIComponent(`${baseUrl}/project`)}&subtitles=${subsFlag}${profileParams}${actingParam}`;
}

/**
 * Render storyboard + timing + optional mix.wav into final.mp4 via single-pass ffmpeg pipe.
 * @param {object} options
 * @param {string} options.storyboardPath
 * @param {string} [options.timingPath]
 * @param {string} [options.audioPath]
 * @param {string} options.outPath
 * @param {number} [options.width]
 * @param {number} [options.height]
 * @param {number} [options.fps]
 * @param {boolean} [options.proxy]
 * @param {boolean} [options.draft]
 * @param {boolean} [options.is2k]
 * @param {number} [options.rasterWidth]
 * @param {number} [options.rasterHeight]
 * @param {number} [options.maxDuration]
 * @param {string} [options.style]
 * @param {boolean} [options.subtitles=true]
 * @param {string} [options.actingMode="preview"]
 * @param {number[]} [options.speechEnvelope]
 */
export async function renderWithBrowserPipe(options) {
  const renderStartMs = performance.now();
  const storyboardPath = path.resolve(options.storyboardPath);
  const projectDir = path.dirname(storyboardPath);
  const storyboard = JSON.parse(fs.readFileSync(storyboardPath, "utf8"));
  const loadedTiming = options.timingPath && fs.existsSync(options.timingPath)
    ? JSON.parse(fs.readFileSync(path.resolve(options.timingPath), "utf8"))
    : null;
  const timing = loadedTiming && Array.isArray(loadedTiming.chunks) && loadedTiming.chunks.length > 0
    ? loadedTiming
    : buildFallbackTiming(storyboard);

  const profile = resolveRenderProfile({
    width: storyboard.meta?.width || 1080,
    height: storyboard.meta?.height || 1920,
    fps: storyboard.meta?.fps || 30,
    fpsOverride: options.fps,
    proxy: options.proxy,
    draft: options.draft,
    is2k: options.is2k,
    rasterWidth: options.rasterWidth,
    rasterHeight: options.rasterHeight,
    outputWidth: options.outputWidth ?? options.width,
    outputHeight: options.outputHeight ?? options.height,
    pixelRatio: options.pixelRatio,
    actingMode: options.actingMode,
  });
  const width = profile.outputWidth;
  const height = profile.outputHeight;
  const fps = profile.fps;

  if (Array.isArray(options.speechEnvelope) && options.speechEnvelope.length > 0) {
    timing.speechEnvelope = options.speechEnvelope;
    timing.speechEnvelopeFps = fps;
  }
  const duration = options.maxDuration
    ? Math.min(Number(options.maxDuration), Number(timing.duration || 1))
    : Number(timing.duration || 1);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const outPath = path.resolve(options.outPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const useGpu = Boolean(options.gpu || process.env.LIGHTENGINE_GPU === "1");
  const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
  const browserInitStartMs = performance.now();
  const browser = await launchSwiftShaderBrowser({ gpu: useGpu });

  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: profile.pixelRatio,
    });

    page.on("console", (msg) => {
      const type = msg.type();
      if (type !== "log" && type !== "warning") return;
      const text = msg.text();
      if (text.includes("[engine]") || text.includes("drawingBuffer")) {
        if (type === "warning") console.warn(`[browser] ${text}`);
        else console.log(`[browser] ${text}`);
      }
    });

    await page.addInitScript(
      ({ sb, tm, rp }) => {
        window.__LIGHTENGINE_DATA__ = {
          storyboard: sb,
          timing: tm,
          renderProfile: rp,
          proxy: Boolean(rp?.proxy),
          draft: Boolean(rp?.draft),
        };
      },
      { sb: storyboard, tm: timing, rp: profile }
    );

    const style = options.style || storyboard.style || "3d-diorama";
    const playerUrl = buildPlayerUrl({
      baseUrl,
      style,
      subtitles: options.subtitles,
      profile,
    });

    await page.goto(playerUrl, { waitUntil: "networkidle" });
    if (
      width !== profile.logicalWidth ||
      height !== profile.logicalHeight ||
      profile.logicalWidth !== 1080 ||
      profile.logicalHeight !== 1920
    ) {
      const sx = width / profile.logicalWidth;
      const sy = height / profile.logicalHeight;
      await page.addStyleTag({
        content: `html, body { width: ${width}px !important; height: ${height}px !important; } #root, #stage { width: ${profile.logicalWidth}px !important; height: ${profile.logicalHeight}px !important; } #root { transform: scale(${sx}, ${sy}); transform-origin: top left; }`,
      });
    }
    await page.waitForFunction(
      () => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__),
      null,
      { timeout: 30000 }
    );

    const bootErr = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
    if (bootErr) {
      throw new Error(`Player boot failed: ${bootErr}`);
    }
    const browserInitMs = Math.round(performance.now() - browserInitStartMs);

    const ffArgs = [
      "-y",
      "-f", "image2pipe",
      "-vcodec", "png",
      "-r", String(fps),
      "-i", "pipe:0",
    ];

    const hasAudio = Boolean(options.audioPath && fs.existsSync(options.audioPath));
    if (hasAudio) {
      ffArgs.push("-i", path.resolve(options.audioPath));
    }

    const useNvenc = useGpu && hasNvencEncoder("ffmpeg");
    if (useNvenc) {
      ffArgs.push("-c:v", "h264_nvenc", "-preset", "p4", "-cq", "19", "-pix_fmt", "yuv420p");
    } else {
      ffArgs.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", useGpu ? "fast" : "medium", "-crf", "18");
    }

    if (hasAudio) {
      ffArgs.push("-c:a", "aac", "-b:a", "192k", "-shortest");
    } else {
      ffArgs.push("-an");
    }
    ffArgs.push("-movflags", "+faststart", outPath);

    const ffStartMs = performance.now();
    const ff = spawn("ffmpeg", ffArgs, { stdio: ["pipe", "pipe", "pipe"] });
    let ffStderr = "";
    ff.stderr.on("data", (d) => {
      ffStderr += d.toString();
    });

    const ffDone = new Promise((resolve, reject) => {
      ff.on("error", reject);
      ff.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited with code ${code}:\n${ffStderr.slice(-1500)}`));
      });
    });

    const captureStartMs = performance.now();
    for (let f = 0; f < totalFrames; f++) {
      const t = f / fps;
      await page.evaluate(async (timeSec) => {
        const api = window.__LIGHTENGINE__;
        if (typeof api.seekAndWait === "function") await api.seekAndWait(timeSec);
        else api.seek(timeSec);
      }, t);
      const pngBuffer = await page.screenshot({ type: "png" });
      await writeFrameWithBackpressure(ff.stdin, pngBuffer);
    }
    const captureTotalMs = Math.round(performance.now() - captureStartMs);
    const captureAvgMs = Number((captureTotalMs / totalFrames).toFixed(1));

    const ffFinalizeStartMs = performance.now();
    ff.stdin.end();
    await ffDone;
    const ffmpegEncodeMs = Math.round(performance.now() - ffStartMs);
    const ffmpegFinalizeMs = Math.round(performance.now() - ffFinalizeStartMs);
    const totalMs = Math.round(performance.now() - renderStartMs);

    console.log(
      `[browser-pipe] profile=${profile.proxy ? "proxy" : profile.draft ? "draft" : "full"} ` +
      `logical=${profile.logicalWidth}x${profile.logicalHeight} raster=${profile.rasterWidth}x${profile.rasterHeight} ` +
      `output=${width}x${height} fps=${fps} | ` +
      `init=${browserInitMs}ms capture=${captureTotalMs}ms (${captureAvgMs}ms/frame) ` +
      `ffmpeg=${ffmpegEncodeMs}ms (finalize=${ffmpegFinalizeMs}ms) total=${totalMs}ms`
    );

    return {
      ok: true,
      outPath,
      frames: totalFrames,
      fps,
      duration,
      hasAudio,
      profile,
      timings: {
        browserInitMs,
        captureTotalMs,
        captureAvgMs,
        ffmpegEncodeMs,
        ffmpegFinalizeMs,
        totalMs,
      },
    };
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
  const outPath = getArg("--out") || "final.mp4";
  if (!storyboardPath) {
    console.error("Usage: node browser-pipe.mjs --storyboard <path> [--timing <path>] [--audio <mix.wav>] [--out <final.mp4>] [--fps 30] [--proxy] [--draft]");
    process.exit(1);
  }
  renderWithBrowserPipe({
    storyboardPath,
    timingPath: getArg("--timing"),
    audioPath: getArg("--audio"),
    outPath,
    width: getArg("--width") ? Number(getArg("--width")) : undefined,
    height: getArg("--height") ? Number(getArg("--height")) : undefined,
    fps: getArg("--fps") ? Number(getArg("--fps")) : undefined,
    proxy: args.includes("--proxy"),
    draft: args.includes("--draft"),
    maxDuration: getArg("--max-duration") ? Number(getArg("--max-duration")) : undefined,
    style: getArg("--style"),
  })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
