/**
 * Real-browser Playwright verification suite for P1-B actingMode (`legacy` vs `preview`).
 *
 * Verifies:
 * - COMPAT: explicit `legacy` mode leaves `actingState` null/inactive; omitted default activates `preview`
 * - SEEK:   forward vs jump vs backward seek produce identical `actingState` & debug anchors
 * - AIM:    `point_at` ramps `ikWeight` (NOT 1.0 on frame 0 in `preview`), hits target ray during hold (u in 0.55..0.80)
 * - FOOT:   feet y stays planted near 0 across stationary & walk/stop/turn sequences
 * - FACE:   face/eyes stay inside frame AND `deadpan` vs `expressive` produce measurable numeric & pixel delta
 *
 * Usage:
 *   node tests/e2e-p1b-proofs.mjs [--json-out projects/p1b-proofs/e2e_report.json] [--strict]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ENGINE_ROOT,
  startStaticServer,
  launchSwiftShaderBrowser,
  resolveRenderProfile,
  buildPlayerUrl,
} from "../core/render/browser-pipe.mjs";
import { buildFallbackTiming } from "../core/render/shot-timeline.mjs";
import {
  checkFaceVisibleRatio,
  checkPointingRay2D,
} from "../core/qa/v2-visual-qa.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROOFS_ROOT = path.resolve(ENGINE_ROOT, "projects/p1b-proofs");

function parseArgs(argv) {
  const args = { jsonOut: null, strict: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json-out" && argv[i + 1]) args.jsonOut = argv[++i];
    else if (a === "--strict") args.strict = true;
  }
  return args;
}

function appendActingModeParam(url, mode) {
  if (!mode) return url;
  if (/[?&]actingMode=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}actingMode=${encodeURIComponent(mode)}`;
}

async function openProofPlayer(browser, baseUrl, storyboard, timing, actingMode) {
  const width = 540;
  const height = 960;
  const profileArgs = {
    width: storyboard.meta?.width || 1080,
    height: storyboard.meta?.height || 1920,
    fps: storyboard.meta?.fps || 30,
    fpsOverride: 15,
    draft: true,
    outputWidth: width,
    outputHeight: height,
    rasterWidth: width,
    rasterHeight: height,
  };
  if (actingMode !== undefined) profileArgs.actingMode = actingMode;
  const baseProfile = resolveRenderProfile(profileArgs);
  const profile = actingMode !== undefined ? { ...baseProfile, actingMode } : baseProfile;

  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  await page.addInitScript(
    ({ sb, tm, rp, am }) => {
      const renderProfile = am !== undefined ? { ...rp, actingMode: am } : { ...rp };
      if (am === undefined) delete renderProfile.actingMode;
      const data = {
        storyboard: sb,
        timing: tm,
        renderProfile,
        proxy: Boolean(rp?.proxy),
        draft: Boolean(rp?.draft),
      };
      if (am !== undefined) data.actingMode = am;
      window.__LIGHTENGINE_DATA__ = data;
    },
    { sb: storyboard, tm: timing, rp: profile, am: actingMode }
  );

  const url = appendActingModeParam(
    buildPlayerUrl({
      baseUrl,
      style: storyboard.style || "2din3dland",
      subtitles: false,
      profile,
    }),
    actingMode
  );
  await page.goto(url, { waitUntil: "networkidle" });
  const sx = width / profile.logicalWidth;
  const sy = height / profile.logicalHeight;
  await page.addStyleTag({
    content: `html, body { width: ${width}px !important; height: ${height}px !important; } #root, #stage { width: ${profile.logicalWidth}px !important; height: ${profile.logicalHeight}px !important; } #root { transform: scale(${sx}, ${sy}); transform-origin: top left; }`,
  });
  await page.waitForFunction(
    () => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__),
    null,
    { timeout: 30000 }
  );
  const bootErr = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
  if (bootErr) throw new Error(`Player boot error (${actingMode ?? "default"}): ${bootErr}`);
  return page;
}

async function seekAndRead(page, t) {
  return page.evaluate(async (timeSec) => {
    const api = window.__LIGHTENGINE__;
    if (typeof api.seekAndWait === "function") await api.seekAndWait(timeSec);
    else api.seek(timeSec);
    const raw = api.getDebugAnchors?.() || [];
    const list = Array.isArray(raw) ? raw : raw?.actors || [];
    const anchor = list.find((a) => a.id === "actor") || list[0] || null;
    return {
      t: timeSec,
      anchor,
      state: api.getActiveState?.() || null,
    };
  }, t);
}

function projectWorldPointToNorm(pt, cameraTrace, aspect = 9 / 16) {
  if (!Array.isArray(pt) || pt.length < 3) return null;
  // Default matches 2din3dland evaluate2d3dCamera("static") on studio_stage (fov >= 54, aimY >= 0.84)
  const pos = Array.isArray(cameraTrace?.pos) ? cameraTrace.pos : [0, 1.55, 6.7];
  const tgt = Array.isArray(cameraTrace?.target) ? cameraTrace.target : [0, 0.95, 0];
  const fovDeg = Number(cameraTrace?.fov) > 0 ? Number(cameraTrace.fov) : 54;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const fwd = norm(sub(tgt, pos));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const rel = sub(pt, pos);
  const zCam = dot(rel, fwd);
  if (!(zCam > 0.01)) return null;
  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const ndcX = dot(rel, right) / (zCam * tanHalfV * aspect);
  const ndcY = dot(rel, up) / (zCam * tanHalfV);
  return { x: +(ndcX * 0.5 + 0.5).toFixed(5), y: +(-ndcY * 0.5 + 0.5).toFixed(5) };
}

function getEffectiveTargetRect(anchor) {
  if (anchor?.targetRectNorm) return anchor.targetRectNorm;
  if (!Array.isArray(anchor?.targetPos)) return null;
  const c = projectWorldPointToNorm(anchor.targetPos, anchor.cameraTrace, 9 / 16);
  if (!c) return null;
  // Tight 6% x 4% screen box centered on projected 3D prop targetPos
  return {
    x: +(c.x - 0.03).toFixed(5),
    y: +(c.y - 0.02).toFixed(5),
    w: 0.06,
    h: 0.04,
    source: anchor.cameraTrace ? "cameraTrace+targetPos" : "studioStage+targetPos",
  };
}

function getActingState(anchor) {
  return anchor?.actingState ?? null;
}

function approxEqual(a, b, tol = 1e-4) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") {
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => approxEqual(v, b[i], tol));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.length !== kb.length) return false;
    return ka.every((k, i) => k === kb[i] && approxEqual(a[k], b[k], tol));
  }
  return false;
}

function collectNumericDiffs(a, b, prefix = "") {
  const diffs = {};
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return diffs;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const va = a[k];
    const vb = b[k];
    const pathKey = prefix ? `${prefix}.${k}` : k;
    if (typeof va === "number" && typeof vb === "number") {
      const d = Math.abs(vb - va);
      if (d > 1e-6) diffs[pathKey] = { deadpan: va, expressive: vb, delta: +d.toFixed(6) };
    } else if (va && vb && typeof va === "object" && typeof vb === "object" && !Array.isArray(va)) {
      Object.assign(diffs, collectNumericDiffs(va, vb, pathKey));
    }
  }
  return diffs;
}

async function computeMeanAbsPixelDiff(pageA, pageB) {
  const grab = async (page) => {
    const dataUrl = await page.screenshot({ type: "png" });
    return dataUrl.toString("base64");
  };
  const [b64A, b64B] = await Promise.all([grab(pageA), grab(pageB)]);
  // Compare PNG pixel values using an offscreen 2D canvas inside pageA
  return pageA.evaluate(
    async ({ sA, sB }) => {
      const decode = (b64) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = img.width;
            c.height = img.height;
            const g = c.getContext("2d");
            g.drawImage(img, 0, 0);
            resolve(g.getImageData(0, 0, c.width, c.height));
          };
          img.onerror = reject;
          img.src = `data:image/png;base64,${b64}`;
        });
      const [imA, imB] = await Promise.all([decode(sA), decode(sB)]);
      const len = Math.min(imA.data.length, imB.data.length);
      let sumAbs = 0;
      let changedPx = 0;
      const totalPx = len / 4;
      for (let i = 0; i < len; i += 4) {
        const d =
          Math.abs(imA.data[i] - imB.data[i]) +
          Math.abs(imA.data[i + 1] - imB.data[i + 1]) +
          Math.abs(imA.data[i + 2] - imB.data[i + 2]);
        sumAbs += d / 3;
        if (d > 6) changedPx++;
      }
      return {
        meanAbsDiff: +(sumAbs / Math.max(1, totalPx)).toFixed(4),
        changedPixels: changedPx,
        changedRatio: +(changedPx / Math.max(1, totalPx)).toFixed(5),
      };
    },
    { sA: b64A, sB: b64B }
  );
}

function loadProof(group) {
  const dir = path.join(PROOFS_ROOT, group);
  const sb = JSON.parse(fs.readFileSync(path.join(dir, "storyboard.json"), "utf8"));
  const tm = buildFallbackTiming(sb);
  return { dir, sb, tm };
}

function extractSnapshot(read) {
  const a = read.anchor;
  return {
    actingState: getActingState(a),
    feetPos: a?.feetPos ?? null,
    shoulderNorm: a?.shoulderNorm ?? null,
    handNorm: a?.handNorm ?? null,
    fingertipNorm: a?.fingertipNorm ?? null,
    aimAngle2D: a?.aimAngle2D ?? null,
    faceRectNorm: a?.faceRectNorm ?? null,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const report = {
    generatedAt: new Date().toISOString(),
    checks: [],
    summary: { pass: 0, fail: 0 },
  };
  const record = (name, ok, details = {}) => {
    report.checks.push({ name, ok: Boolean(ok), details });
    if (ok) report.summary.pass++;
    else report.summary.fail++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  };

  const expr = loadProof("expression");
  const inter = loadProof("interaction");
  const motion = loadProof("body-motion");

  const browser = await launchSwiftShaderBrowser();
  try {
    // --- 1. COMPAT (legacy mode on expression) ---
    {
      const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, expr.dir);
      try {
        const page = await openProofPlayer(browser, baseUrl, expr.sb, expr.tm, "legacy");
        const times = [0.8, 3.5, 6.2, 8.8];
        const rows = [];
        for (const t of times) {
          const r = await seekAndRead(page, t);
          const as = getActingState(r.anchor);
          rows.push({ t, actingState: as });
        }
        const ok = rows.every((x) => x.actingState === null || x.actingState === undefined || x.actingState.active === false);
        record("COMPAT-legacy-actingState-inactive", ok, { samples: rows });
        await page.close();

        // Default (omitted actingMode) must resolve to active "preview" mode
        const defPage = await openProofPlayer(browser, baseUrl, expr.sb, expr.tm, undefined);
        const defRead = await seekAndRead(defPage, 1.0);
        const defAs = getActingState(defRead.anchor);
        const defOk = defAs?.active === true && defAs?.mode === "preview";
        record("DEFAULT-mode-is-preview", defOk, { t: 1.0, actingState: defAs });
        await defPage.close();
      } finally {
        await new Promise((res) => server.close(res));
      }
    }

    // --- 2. AIM + SEEK (interaction proof) ---
    {
      const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, inter.dir);
      try {
        const legPage = await openProofPlayer(browser, baseUrl, inter.sb, inter.tm, "legacy");
        const prePage = await openProofPlayer(browser, baseUrl, inter.sb, inter.tm, "preview");

        // SEEK determinism in preview: forward, jump, backward
        const seekTimes = [0.0, 1.2, 3.3, 7.8, 11.4];
        const jumpOrder = [11.4, 1.2, 7.8, 0.0, 3.3];
        const backOrder = [...seekTimes].reverse();

        const readOrder = async (order) => {
          const map = {};
          for (const t of order) map[t] = extractSnapshot(await seekAndRead(prePage, t));
          return map;
        };
        const fwd = await readOrder(seekTimes);
        const jmp = await readOrder(jumpOrder);
        const bck = await readOrder(backOrder);

        const mismatches = [];
        for (const t of seekTimes) {
          if (!approxEqual(fwd[t], jmp[t], 1e-4)) mismatches.push({ t, pair: "forward-vs-jump" });
          if (!approxEqual(fwd[t], bck[t], 1e-4)) mismatches.push({ t, pair: "forward-vs-backward" });
        }
        record("SEEK-determinism-preview", mismatches.length === 0, {
          times: seekTimes,
          mismatches,
          sampleT12: fwd[1.2],
        });

        // AIM ramp on frame 0 (point_at sign-left: 0.0 .. 2.0s)
        const legF0 = await seekAndRead(legPage, 0.0);
        const preF0 = await seekAndRead(prePage, 0.0);
        const preF0Weight = getActingState(preF0.anchor)?.ikWeight;
        const rampOk = typeof preF0Weight === "number" && preF0Weight >= 0 && preF0Weight < 0.9;
        record("AIM-frame0-ramps-not-snapped", rampOk, {
          previewFrame0IkWeight: preF0Weight ?? null,
          previewFrame0ActingState: getActingState(preF0.anchor),
          legacyFrame0ActingState: getActingState(legF0.anchor),
        });

        // AIM hold ray hit (sign-left u=0.65 -> t=1.30s; sign-right window 2.5..4.0s u=0.65 -> t=3.475s)
        const leftHold = await seekAndRead(prePage, 1.3);
        const rightHold = await seekAndRead(prePage, 3.475);
        const checkAimHold = (r, label) => {
          const a = r.anchor;
          const as = getActingState(a);
          const wOk = typeof as?.ikWeight === "number" && as.ikWeight >= 0.75;
          const targetRectNorm = getEffectiveTargetRect(a);
          const ray =
            a?.shoulderNorm && (a?.fingertipNorm || a?.handNorm) && targetRectNorm
              ? checkPointingRay2D({
                  shoulder: a.shoulderNorm,
                  hand: a.fingertipNorm || a.handNorm,
                  targetRect: targetRectNorm,
                  tolerancePct: 0.05,
                })
              : { ok: false, reason: "Missing shoulder/hand/targetRectNorm" };
          return {
            label,
            ok: wOk && ray.ok,
            ikWeight: as?.ikWeight ?? null,
            phase: as?.phase ?? null,
            shoulderNorm: a?.shoulderNorm ?? null,
            fingertipNorm: a?.fingertipNorm ?? null,
            targetPos: a?.targetPos ?? null,
            targetRectNorm,
            aimAngle2D: a?.aimAngle2D ?? null,
            ray2D: ray,
          };
        };
        const leftRes = checkAimHold(leftHold, "sign-left");
        const rightRes = checkAimHold(rightHold, "sign-right");
        record("AIM-hold-left-ray", leftRes.ok, leftRes);
        record("AIM-hold-right-ray", rightRes.ok, rightRes);

        await legPage.close();
        await prePage.close();
      } finally {
        await new Promise((res) => server.close(res));
      }
    }

    // --- 3. FOOT & FACE (expression + body-motion) ---
    {
      const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, expr.dir);
      try {
        const page = await openProofPlayer(browser, baseUrl, expr.sb, expr.tm, "preview");
        const sampleTimes = [1.0, 3.5, 6.2, 8.8];
        const footChecks = [];
        const faceChecks = [];
        for (const t of sampleTimes) {
          const r = await seekAndRead(page, t);
          const fy = r.anchor?.feetPos?.[1];
          footChecks.push({ t, feetY: fy ?? null, ok: typeof fy === "number" && Math.abs(fy) <= 0.05 });
          const face = r.anchor?.faceRectNorm;
          const eyes = r.anchor?.eyesRectNorm;
          const faceVis = face ? checkFaceVisibleRatio(face, { x: 0, y: 0, w: 1, h: 1 }, 0.95) : { ok: false, visibleRatio: 0 };
          const eyesVis = eyes ? checkFaceVisibleRatio(eyes, { x: 0, y: 0, w: 1, h: 1 }, 0.95) : { ok: false, visibleRatio: 0 };
          faceChecks.push({ t, face, eyes, faceVis, eyesVis, ok: faceVis.ok && eyesVis.ok });
        }
        record("FOOT-expression-planted", footChecks.every((c) => c.ok), { samples: footChecks });
        record("FACE-expression-in-frame", faceChecks.every((c) => c.ok), { samples: faceChecks });
        await page.close();

        // Deadpan vs expressive comparison on IDENTICAL shot & timestamp (s3_surprised, t=6.0s)
        const cloneWithStyle = (style) => {
          const c = structuredClone(expr.sb);
          c.cast.actor.actingStyle = style;
          for (const s of c.shots) {
            for (const a of s.actors || []) a.actingStyle = style;
          }
          return c;
        };
        const dpSb = cloneWithStyle("deadpan");
        const exSb = cloneWithStyle("expressive");
        const dpPage = await openProofPlayer(browser, baseUrl, dpSb, expr.tm, "preview");
        const exPage = await openProofPlayer(browser, baseUrl, exSb, expr.tm, "preview");
        const tCmp = 6.625;
        const dpRead = await seekAndRead(dpPage, tCmp);
        const exRead = await seekAndRead(exPage, tCmp);
        const numericDiffs = collectNumericDiffs(getActingState(dpRead.anchor), getActingState(exRead.anchor));
        const pxDiff = await computeMeanAbsPixelDiff(dpPage, exPage);
        const deltaOk = Object.keys(numericDiffs).length > 0 && pxDiff.changedPixels > 0;
        record("FACE-deadpan-vs-expressive-delta", deltaOk, {
          t: tCmp,
          deadpanActingState: getActingState(dpRead.anchor),
          expressiveActingState: getActingState(exRead.anchor),
          numericDiffs,
          pixelDiff: pxDiff,
        });
        await dpPage.close();
        await exPage.close();
      } finally {
        await new Promise((res) => server.close(res));
      }
    }

    // --- 4. FOOT stability during body-motion walk/stop/turn ---
    {
      const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, motion.dir);
      try {
        const page = await openProofPlayer(browser, baseUrl, motion.sb, motion.tm, "preview");
        const times = [0.5, 1.5, 3.0, 4.5, 5.8, 6.6, 8.2, 9.4];
        const rows = [];
        for (const t of times) {
          const r = await seekAndRead(page, t);
          const fp = r.anchor?.feetPos || null;
          rows.push({
            t,
            feetPos: fp,
            ok: Array.isArray(fp) && Number.isFinite(fp[1]) && Math.abs(fp[1]) <= 0.08,
          });
        }
        record("FOOT-body-motion-grounded", rows.every((c) => c.ok), { samples: rows });
        await page.close();
      } finally {
        await new Promise((res) => server.close(res));
      }
    }

    if (args.jsonOut) {
      const outPath = path.resolve(ENGINE_ROOT, args.jsonOut);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");
      console.log(`Report written: ${path.relative(ENGINE_ROOT, outPath).replace(/\\/g, "/")}`);
    }
    console.log(`\nSUMMARY: ${report.summary.pass} passed, ${report.summary.fail} failed`);
    if (args.strict && report.summary.fail > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
