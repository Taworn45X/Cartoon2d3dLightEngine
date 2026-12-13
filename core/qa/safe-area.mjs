/**
 * 9:16 Safe-Area QA Checker.
 * Inspects DOM text bounds (subtitles / HUD) and engine getSubjectBounds()
 * against 1080x1920 dead zones (top UI, bottom caption/nav, right action rail).
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ENGINE_ROOT,
  startStaticServer,
  launchSwiftShaderBrowser,
} from "../render/browser-pipe.mjs";
import { buildShotWindows } from "../render/shot-timeline.mjs";
import { buildCaptionCues, SAFE_SUBTITLE_LANE } from "../render/subtitles.mjs";
import { resolveSubtitleLang } from "../render/ass-subtitles.mjs";

export const DEAD_ZONES_9_16 = Object.freeze({
  frame: { width: 1080, height: 1920 },
  topUi: { id: "top-ui", x: 0, y: 0, w: 1080, h: 160 },
  bottomUi: { id: "bottom-ui", x: 0, y: 1580, w: 1080, h: 340 },
  rightRail: { id: "right-rail", x: 920, y: 880, w: 160, h: 700 },
  subtitleLane: {
    id: "subtitle-lane",
    x: SAFE_SUBTITLE_LANE.xMin,
    y: SAFE_SUBTITLE_LANE.yMin,
    w: SAFE_SUBTITLE_LANE.xMax - SAFE_SUBTITLE_LANE.xMin,
    h: SAFE_SUBTITLE_LANE.yMax - SAFE_SUBTITLE_LANE.yMin,
  },
});

function intersects(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function overlapArea(a, b) {
  const xOverlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return xOverlap * yOverlap;
}

/**
 * Evaluate a single frame's text & subject rects against 9:16 dead zones.
 * @param {{ textRects: Array, subjectRects: Array, t: number }} frameData
 */
export function evaluateFrameSafeArea({ textRects = [], subjectRects = [], t = 0 }) {
  const violations = [];
  const { frame, topUi, bottomUi, rightRail, subtitleLane } = DEAD_ZONES_9_16;

  for (const r of textRects) {
    if (r.overflow || r.x < 0 || r.y < 0 || r.x + r.w > frame.width || r.y + r.h > frame.height) {
      violations.push({ type: "text-clipped", t, id: r.id, rect: r });
    }
    for (const dz of [topUi, bottomUi, rightRail]) {
      if (intersects(r, dz)) {
        violations.push({ type: "text-in-dead-zone", t, zone: dz.id, id: r.id, rect: r });
      }
    }
  }

  for (const s of subjectRects) {
    const area = Math.max(1, s.w * s.h);
    for (const dz of [topUi, bottomUi, rightRail]) {
      const ov = overlapArea(s, dz);
      if (ov / area > 0.35) {
        violations.push({
          type: "subject-in-dead-zone",
          t,
          zone: dz.id,
          id: s.id,
          overlapRatio: Number((ov / area).toFixed(3)),
          rect: s,
        });
      }
    }
    const subOv = overlapArea(s, subtitleLane);
    if (subOv / area > 0.5) {
      violations.push({
        type: "subject-blocks-subtitles",
        t,
        zone: subtitleLane.id,
        id: s.id,
        overlapRatio: Number((subOv / area).toFixed(3)),
        rect: s,
      });
    }
  }

  return violations;
}

/** Sample each shot and each visible caption cue, including late words in the cue. */
export function buildSafeAreaSampleTimes(storyboard, timing) {
  const frameSec = 1 / (Number(storyboard.meta?.fps) || 30);
  const candidates = new Set();
  for (const { shot, chunk } of buildShotWindows(storyboard, timing)) {
    const lang = resolveSubtitleLang(storyboard, shot.t);
    candidates.add((Number(chunk.start) + Number(chunk.end)) / 2);
    for (const cue of buildCaptionCues(shot.t, chunk, { lang })) {
      const margin = Math.min(frameSec / 2, (cue.end - cue.start) / 2);
      candidates.add((cue.start + cue.end) / 2);
      candidates.add(cue.end - margin);
    }
  }
  return [...candidates].sort((a, b) => a - b);
}

/**
 * Run Safe-Area QA across sample timestamps of a storyboard.
 * @param {object} options
 * @param {string} options.storyboardPath
 * @param {string} [options.timingPath]
 * @param {number[]} [options.sampleTimes]
 * @param {string} [options.style]
 */
export async function checkSafeArea(options) {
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

  const sampleTimes = Array.isArray(options.sampleTimes) && options.sampleTimes.length
    ? options.sampleTimes
    : buildSafeAreaSampleTimes(storyboard, timing);

  const width = Number(storyboard.meta?.width || 1080);
  const height = Number(storyboard.meta?.height || 1920);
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
    const playerUrl = `${baseUrl}/core/render/player.html?style=${encodeURIComponent(style)}&projectDir=${encodeURIComponent(`${baseUrl}/project`)}`;
    await page.goto(playerUrl, { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__),
      null,
      { timeout: 30000 }
    );

    const bootErr = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
    if (bootErr) throw new Error(`Safe-area player boot failed: ${bootErr}`);

    const allViolations = [];
    for (const t of sampleTimes) {
      const frameData = await page.evaluate((timeSec) => {
        window.__LIGHTENGINE__.seek(timeSec);
        const captions = document.getElementById("captions");
        const layout = getComputedStyle(captions);
        const clipsX = ["hidden", "clip"].includes(layout.overflowX);
        const clipsY = ["hidden", "clip"].includes(layout.overflowY);
        const clip = captions.getBoundingClientRect();
        const subRects = (window.__LIGHTENGINE__.getSubtitleBounds() || []).map((rect) => {
          const wordBounds = [...(document.getElementById(rect.id)?.querySelectorAll(".w") || [])]
            .filter((word) => Number(word.style.opacity) > 0)
            .map((word) => word.getBoundingClientRect());
          // Inline words can be larger than the caption box during the pop animation.
          const x = Math.min(rect.x, ...wordBounds.map((word) => word.left));
          const y = Math.min(rect.y, ...wordBounds.map((word) => word.top));
          const right = Math.max(rect.x + rect.w, ...wordBounds.map((word) => word.right));
          const bottom = Math.max(rect.y + rect.h, ...wordBounds.map((word) => word.bottom));
          const overflow = (clipsX && (x < clip.left - 1 || right > clip.right + 1 || captions.scrollWidth > captions.clientWidth + 1)) ||
            (clipsY && (y < clip.top - 1 || bottom > clip.bottom + 1 || captions.scrollHeight > captions.clientHeight + 1));
          return { id: rect.id, x, y, w: right - x, h: bottom - y, overflow };
        });
        const hudEls = Array.from(document.querySelectorAll(".hud-text, [data-safe-check]"));
        const hudRects = hudEls
          .map((el, idx) => {
            const r = el.getBoundingClientRect();
            return { id: el.id || `hud-${idx}`, x: r.left, y: r.top, w: r.width, h: r.height };
          })
          .filter((r) => r.w > 0 && r.h > 0);
        const subjectRects = window.__LIGHTENGINE__.getSubjectBounds() || [];
        return {
          t: timeSec,
          textRects: [...subRects, ...hudRects],
          subjectRects,
        };
      }, t);

      allViolations.push(...evaluateFrameSafeArea(frameData));
    }

    return {
      ok: allViolations.length === 0,
      checkedFrames: sampleTimes.length,
      violations: allViolations,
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
  if (!storyboardPath) {
    console.error("Usage: node safe-area.mjs --storyboard <path> [--timing <path>] [--style 3d-diorama]");
    process.exit(1);
  }
  checkSafeArea({
    storyboardPath,
    timingPath: getArg("--timing"),
    style: getArg("--style"),
  })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(2);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
