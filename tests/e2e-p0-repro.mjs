/**
 * Real-browser Playwright P0-A/B/C/D verification suite.
 * Runs inside Docker (or any host with Playwright + Chromium) against live `core/render/player.html`.
 *
 * Usage:
 *   node tests/e2e-p0-repro.mjs [--json-out path] [--save-overlays dir] [--project projects/huss-p0-proof/storyboard.json] [--strict]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  startStaticServer,
  launchSwiftShaderBrowser,
  resolveRenderProfile,
  buildPlayerUrl,
} from "../core/render/browser-pipe.mjs";
import { buildFallbackTiming } from "../core/render/shot-timeline.mjs";
import {
  checkFaceFramingSize,
  checkFaceVisibleRatio,
  checkPointingRay2D,
  checkSubtitleCollision,
} from "../core/qa/v2-visual-qa.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const args = {
    project: "projects/huss-p0-proof/storyboard.json",
    jsonOut: null,
    saveOverlays: null,
    strict: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--project" && argv[i + 1]) args.project = argv[++i];
    else if (a === "--json-out" && argv[i + 1]) args.jsonOut = argv[++i];
    else if (a === "--save-overlays" && argv[i + 1]) args.saveOverlays = argv[++i];
    else if (a === "--strict") args.strict = true;
  }
  return args;
}

async function openPlayer(browser, baseUrl, storyboard, timing, opts = {}) {
  const width = opts.width ?? storyboard.meta?.width ?? 1080;
  const height = opts.height ?? storyboard.meta?.height ?? 1920;
  const profile = resolveRenderProfile({
    width,
    height,
    fps: storyboard.meta?.fps || 30,
    draft: opts.draft !== false,
  });
  const page = await browser.newPage({
    viewport: { width: profile.outputWidth, height: profile.outputHeight },
    deviceScaleFactor: 1,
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
  const url = buildPlayerUrl({
    baseUrl,
    style: storyboard.style || "2din3dland",
    subtitles: opts.subtitles !== false,
    profile,
  });
  await page.goto(url, { waitUntil: "networkidle" });
  const sx = profile.outputWidth / profile.logicalWidth;
  const sy = profile.outputHeight / profile.logicalHeight;
  await page.addStyleTag({
    content: `html, body { width: ${profile.outputWidth}px !important; height: ${profile.outputHeight}px !important; } #root, #stage { width: ${profile.logicalWidth}px !important; height: ${profile.logicalHeight}px !important; } #root { transform: scale(${sx}, ${sy}); transform-origin: top left; }`,
  });
  await page.waitForFunction(
    () => window.__LIGHTENGINE_READY__ === true || Boolean(window.__LIGHTENGINE_ERROR__),
    null,
    { timeout: 30000 }
  );
  const err = await page.evaluate(() => window.__LIGHTENGINE_ERROR__ || null);
  if (err) throw new Error(`Player boot error: ${err}`);
  return { page, profile };
}

async function seekAndRead(page, t) {
  return page.evaluate(async (timeSec) => {
    const api = window.__LIGHTENGINE__;
    if (typeof api.seekAndWait === "function") {
      await api.seekAndWait(timeSec);
    } else {
      api.seek(timeSec);
      const img = document.getElementById("foreground-svg-img");
      if (img && img.getAttribute("src") && !img.complete) {
        await new Promise((res) => {
          img.addEventListener("load", res, { once: true });
          img.addEventListener("error", res, { once: true });
        });
      }
      api.seek(timeSec);
    }
    const rootEl = document.getElementById("root") || document.documentElement;
    const rootRect = rootEl.getBoundingClientRect();
    const rw = rootRect.width || 1;
    const rh = rootRect.height || 1;

    // Independent DOM measurement of foreground img (for P0-B cross-check)
    const fgEl = document.getElementById("foreground-svg-overlay");
    const fgImg = document.getElementById("foreground-svg-img");
    let independentFg = null;
    if (fgEl && fgImg && fgEl.style.display !== "none" && fgImg.getAttribute("src")) {
      const ir = fgImg.getBoundingClientRect();
      independentFg = {
        x: +((ir.left - rootRect.left) / rw).toFixed(4),
        y: +((ir.top - rootRect.top) / rh).toFixed(4),
        w: +(ir.width / rw).toFixed(4),
        h: +(ir.height / rh).toFixed(4),
        naturalWidth: fgImg.naturalWidth,
        naturalHeight: fgImg.naturalHeight,
        side: fgImg.dataset.side || "left",
      };
    }

    const anchors = api.getDebugAnchors();
    const subs = api.getSubtitleBounds ? api.getSubtitleBounds() : [];
    const normSubs = (Array.isArray(subs) ? subs : []).map((s) => ({
      x: s.x / (api.getMeta().width || 1080),
      y: s.y / (api.getMeta().height || 1920),
      w: s.w / (api.getMeta().width || 1080),
      h: s.h / (api.getMeta().height || 1920),
      text: s.text || "",
    }));
    return {
      shot: api.resolveShot(timeSec),
      meta: api.getMeta(),
      state: api.getActiveState(),
      anchors,
      independentFg,
      subtitles: normSubs,
    };
  }, t);
}

function projectToNormFallback(anchorObj, state) {
  // For baseline before engine exports normalized screen points, keep whatever is available
  return {
    shoulder: anchorObj?.shoulderNorm || null,
    hand: anchorObj?.handNorm || null,
    fingertip: anchorObj?.fingertipNorm || null,
    faceRect: anchorObj?.faceRectNorm || anchorObj?.faceRect || null,
    eyesRect: anchorObj?.eyesRectNorm || anchorObj?.eyesRect || null,
    mouthRect: anchorObj?.mouthRectNorm || null,
    targetRect: anchorObj?.targetRectNorm || null,
  };
}

function normalizeAnyFaceRect(faceRect, meta) {
  if (!faceRect) return null;
  if (faceRect.x <= 2 && faceRect.y <= 2 && faceRect.w <= 2 && faceRect.h <= 2) return faceRect;
  return {
    x: faceRect.x / meta.width,
    y: faceRect.y / meta.height,
    w: faceRect.w / meta.width,
    h: faceRect.h / meta.height,
  };
}

async function runDebugOverlay(page, outPath, data) {
  await page.evaluate((payload) => {
    const existing = document.getElementById("__p0_debug_overlay__");
    if (existing) existing.remove();
    const root = document.getElementById("root") || document.body;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "__p0_debug_overlay__";
    svg.setAttribute("viewBox", "0 0 1000 1000");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:999;";

    const addRect = (r, color, label) => {
      if (!r) return;
      const el = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      el.setAttribute("x", String(r.x * 1000));
      el.setAttribute("y", String(r.y * 1000));
      el.setAttribute("width", String(r.w * 1000));
      el.setAttribute("height", String(r.h * 1000));
      el.setAttribute("fill", "none");
      el.setAttribute("stroke", color);
      el.setAttribute("stroke-width", "4");
      svg.appendChild(el);
      if (label) {
        const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
        t.setAttribute("x", String(Math.max(8, r.x * 1000 + 6)));
        t.setAttribute("y", String(Math.max(24, r.y * 1000 - 6)));
        t.setAttribute("fill", color);
        t.setAttribute("font-size", "22");
        t.setAttribute("font-weight", "bold");
        t.setAttribute("font-family", "sans-serif");
        t.textContent = label;
        svg.appendChild(t);
      }
    };
    const addDot = (p, color, r = 9) => {
      if (!p) return;
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", String(p.x * 1000));
      c.setAttribute("cy", String(p.y * 1000));
      c.setAttribute("r", String(r));
      c.setAttribute("fill", color);
      c.setAttribute("stroke", "#000");
      c.setAttribute("stroke-width", "2");
      svg.appendChild(c);
    };
    const addLine = (a, b, color, dash = "") => {
      if (!a || !b) return;
      const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
      l.setAttribute("x1", String(a.x * 1000));
      l.setAttribute("y1", String(a.y * 1000));
      l.setAttribute("x2", String(b.x * 1000));
      l.setAttribute("y2", String(b.y * 1000));
      l.setAttribute("stroke", color);
      l.setAttribute("stroke-width", "5");
      if (dash) l.setAttribute("stroke-dasharray", dash);
      svg.appendChild(l);
    };

    addRect(payload.fgRect, "#facc15", "FG");
    addRect(payload.targetRect, "#22d3ee", "TARGET");
    addRect(payload.faceRect, "#4ade80", payload.faceLabel || "FACE");
    addRect(payload.eyesRect, "#a78bfa", "EYES");
    addRect(payload.mouthRect, "#fb7185", "MOUTH");
    for (const s of payload.subtitles || []) addRect(s, "#f97316", "SUB");
    if (payload.shoulder && payload.hand) {
      addLine(payload.shoulder, payload.hand, "#ef4444");
      const dx = payload.hand.x - payload.shoulder.x;
      const dy = payload.hand.y - payload.shoulder.y;
      const len = Math.hypot(dx, dy) || 1;
      const tip = payload.fingertip || payload.hand;
      addLine(tip, { x: tip.x + (dx / len) * 0.65, y: tip.y + (dy / len) * 0.65 }, "#22c55e", "10,8");
    }
    addDot(payload.shoulder, "#ef4444", 8);
    addDot(payload.hand, "#3b82f6", 8);
    addDot(payload.fingertip, "#22c55e", 7);

    root.appendChild(svg);
  }, data);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath, type: "png" });
  await page.evaluate(() => {
    const existing = document.getElementById("__p0_debug_overlay__");
    if (existing) existing.remove();
  });
}

function getActorAnchor(anchors, id) {
  if (!anchors) return null;
  if (Array.isArray(anchors)) return anchors.find((a) => a?.id === id) || anchors[0] || null;
  const values = Object.values(anchors).filter((v) => v && typeof v === "object" && "faceRect" in v);
  return values.find((a) => a.id === id) || values[0] || null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sbPath = path.resolve(ENGINE_ROOT, args.project);
  const projectDir = path.dirname(sbPath);
  const storyboard = JSON.parse(fs.readFileSync(sbPath, "utf8"));
  const timing = buildFallbackTiming(storyboard);

  const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, projectDir);
  const browser = await launchSwiftShaderBrowser({});
  const report = {
    project: args.project,
    timestamp: new Date().toISOString(),
    checks: [],
    summary: { pass: 0, fail: 0 },
  };
  const record = (code, ok, detail) => {
    report.checks.push({ code, ok: Boolean(ok), detail });
    if (ok) report.summary.pass++;
    else report.summary.fail++;
    console.log(`${ok ? "PASS" : "FAIL"} [${code}] ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  };

  try {
    // 1. Default 9:16 Huss s2 (pointing) + s7 (ECU)
    const { page } = await openPlayer(browser, baseUrl, storyboard, timing, { draft: true });

    const s2Data = await seekAndRead(page, 1.25);
    const s2Actor = getActorAnchor(s2Data.anchors, "chief");
    const s2Norm = projectToNormFallback(s2Actor, s2Data.state);
    const s2Fg = s2Data.anchors?.foregroundOverlay || null;
    const s2LayoutTargets = s2Data.anchors?.layoutTargets?.targets || null;
    const s2LabelTarget = s2Norm.targetRect || s2LayoutTargets?.["ban-sign.label"]?.rect || null;
    const hasNormalizedPoint = Boolean(s2Norm.shoulder && s2Norm.hand);
    const ray2D = hasNormalizedPoint && (s2LabelTarget || s2Fg)
      ? checkPointingRay2D({
          shoulder: s2Norm.shoulder,
          hand: s2Norm.fingertip || s2Norm.hand,
          targetRect: s2LabelTarget || s2Fg,
          tolerancePct: 0.04,
        })
      : { ok: false, missDist: Infinity, intersected: false, reason: "Missing normalized shoulder/hand or targetRect" };
    record("IK-HUSS-S2", ray2D.ok, {
      shot: s2Data.shot.id,
      hasLayoutTargets: Boolean(s2LayoutTargets),
      targetSource: s2LayoutTargets?.["ban-sign.label"]?.source || "none",
      fgOverlay: s2Fg,
      targetRect: s2LabelTarget,
      shoulderNorm: s2Norm.shoulder,
      handNorm: s2Norm.hand,
      fingertipNorm: s2Norm.fingertip,
      aimAngle2D: s2Actor?.aimAngle2D ?? null,
      ray2D,
    });

    const subHit = s2Data.subtitles.length > 0 && (s2LabelTarget || s2Fg)
      ? checkSubtitleCollision(
          s2Data.subtitles[0],
          [{ id: "ban-sign", label: "ban-sign", ...(s2LabelTarget || s2Fg) }],
          0.05
        )
      : { ok: true, violations: [] };
    record("SUB-01-HUSS-S2", subHit.ok, {
      subtitles: s2Data.subtitles,
      target: s2LabelTarget || s2Fg,
      violations: subHit.violations,
    });

    if (args.saveOverlays) {
      await page.screenshot({ path: path.resolve(ENGINE_ROOT, args.saveOverlays, "s2_clean.png"), type: "png" });
      await runDebugOverlay(page, path.resolve(ENGINE_ROOT, args.saveOverlays, "s2_debug.png"), {
        fgRect: s2Fg,
        targetRect: s2LabelTarget,
        faceRect: normalizeAnyFaceRect(s2Norm.faceRect, s2Data.meta),
        eyesRect: normalizeAnyFaceRect(s2Norm.eyesRect, s2Data.meta),
        mouthRect: s2Norm.mouthRect,
        shoulder: s2Norm.shoulder,
        hand: s2Norm.hand,
        fingertip: s2Norm.fingertip,
        subtitles: s2Data.subtitles,
      });
    }

    // s7 ECU (9:16)
    const s7Start = (timing.chunks.find((c) => c.shotId === "s7")?.start ?? 7.6) + 0.9;
    const s7Data = await seekAndRead(page, s7Start);
    const s7Actor = getActorAnchor(s7Data.anchors, "chief");
    const s7Face = normalizeAnyFaceRect(projectToNormFallback(s7Actor, s7Data.state).faceRect, s7Data.meta);
    const s7Eyes = normalizeAnyFaceRect(projectToNormFallback(s7Actor, s7Data.state).eyesRect, s7Data.meta);
    const s7Frame = { x: 0, y: 0, w: 1, h: 1 };
    const s7Framing = s7Face
      ? checkFaceFramingSize(s7Face, s7Frame, "extreme-close-up")
      : { ok: false, heightRatio: 0, reason: "Missing faceRect" };
    const s7EyesVis = s7Eyes
      ? checkFaceVisibleRatio(s7Eyes, s7Frame, 0.95)
      : { ok: false, visibleRatio: 0 };
    record("CAM-01-9x16", s7Framing.ok && s7EyesVis.ok, {
      shot: s7Data.shot.id,
      faceRect: s7Face,
      eyesRect: s7Eyes,
      framing: s7Framing,
      eyesVisible: s7EyesVis,
    });

    if (args.saveOverlays) {
      await page.screenshot({ path: path.resolve(ENGINE_ROOT, args.saveOverlays, "s7_9x16_clean.png"), type: "png" });
      await runDebugOverlay(page, path.resolve(ENGINE_ROOT, args.saveOverlays, "s7_9x16_debug.png"), {
        faceRect: s7Face,
        faceLabel: `FACE ${((s7Framing.heightRatio || 0) * 100).toFixed(1)}%`,
        eyesRect: s7Eyes,
        mouthRect: s7Actor?.mouthRectNorm || null,
      });
    }

    // CAM-03: 1.8s hold stability (no pumping)
    const s7Base = timing.chunks.find((c) => c.shotId === "s7")?.start ?? 7.6;
    const ratios = [];
    for (const off of [0.1, 0.5, 0.9, 1.3, 1.7]) {
      const d = await seekAndRead(page, s7Base + off);
      const a = getActorAnchor(d.anchors, "chief");
      const f = normalizeAnyFaceRect(projectToNormFallback(a, d.state).faceRect, d.meta);
      ratios.push(f ? +f.h.toFixed(4) : 0);
    }
    const spread = Math.max(...ratios) - Math.min(...ratios);
    record("CAM-03-STABLE", spread <= 0.06, { ratios, spread: +spread.toFixed(4) });

    // IK-03: Cross-shot seek backward/forward (no stale foreground bleed)
    const s7AfterS2 = await seekAndRead(page, s7Base + 0.5);
    const s2Again = await seekAndRead(page, 1.25);
    const noStaleOnS7 = s7AfterS2.anchors?.foregroundOverlay === null;
    const s2AgainHasFg = Boolean(s2Again.anchors?.foregroundOverlay);
    record("IK-03-SEEK-ISOLATION", noStaleOnS7 && s2AgainHasFg, {
      s7FgAfterS2: s7AfterS2.anchors?.foregroundOverlay,
      s2FgAfterS7: s2Again.anchors?.foregroundOverlay,
    });

    await page.close();

    // 2. 16:9 ECU test (CAM-01-16x9)
    const sb16x9 = {
      ...storyboard,
      aspect: "16:9",
      meta: { ...storyboard.meta, width: 1920, height: 1080 },
    };
    const { page: page16 } = await openPlayer(browser, baseUrl, sb16x9, timing, { draft: true });
    const s7_16 = await seekAndRead(page16, s7Start);
    const a16 = getActorAnchor(s7_16.anchors, "chief");
    const face16 = normalizeAnyFaceRect(projectToNormFallback(a16, s7_16.state).faceRect, s7_16.meta);
    const eyes16 = normalizeAnyFaceRect(projectToNormFallback(a16, s7_16.state).eyesRect, s7_16.meta);
    const framing16 = face16
      ? checkFaceFramingSize(face16, { x: 0, y: 0, w: 1, h: 1 }, "extreme-close-up")
      : { ok: false, heightRatio: 0, reason: "Missing faceRect" };
    const eyes16Vis = eyes16 ? checkFaceVisibleRatio(eyes16, { x: 0, y: 0, w: 1, h: 1 }, 0.95) : { ok: false, visibleRatio: 0 };
    record("CAM-01-16x9", framing16.ok && eyes16Vis.ok, {
      faceRect: face16,
      eyesRect: eyes16,
      framing: framing16,
      eyesVisible: eyes16Vis,
    });
    if (args.saveOverlays) {
      await runDebugOverlay(page16, path.resolve(ENGINE_ROOT, args.saveOverlays, "s7_16x9_debug.png"), {
        faceRect: face16,
        faceLabel: `FACE ${((framing16.heightRatio || 0) * 100).toFixed(1)}%`,
        eyesRect: eyes16,
        mouthRect: a16?.mouthRectNorm || null,
      });
    }
    await page16.close();

    // 3. IK-01: 4-corner moving target test with renamed actor ("teacher") and asset ("notice-board")
    const makeCornerSb = (side, posMode) => ({
      version: 2,
      meta: { title: "IK 4-Corner Generic", fps: 30, width: 1080, height: 1920 },
      aspect: "9:16",
      seed: 19,
      style: "2din3dland",
      mood: "calm",
      assets: { "notice-board": storyboard.assets["ban-sign"] },
      cast: { teacher: { character: "char_ton", outfit: "outfit_teacher", faceStyle: "bean" } },
      shots: [
        {
          id: "c1",
          key: "c1",
          t: "ดูที่ป้ายนี้",
          sec: 2.0,
          speaker: "narrator",
          talking: false,
          scene: "street",
          camera: "static",
          foreground: "notice-board",
          foregroundSide: side,
          foregroundVAlign: posMode,
          target: "notice-board.label",
          actors: [
            {
              id: "teacher",
              cast: "teacher",
              at: side === "left" ? "right" : "left",
              action: "point_at",
              target: "notice-board.label",
              talking: false,
            },
          ],
        },
      ],
    });
    const corners = [
      { label: "top-left", side: "left", v: "top" },
      { label: "top-right", side: "right", v: "top" },
      { label: "bottom-left", side: "left", v: "bottom" },
      { label: "bottom-right", side: "right", v: "bottom" },
    ];
    for (const c of corners) {
      const csb = makeCornerSb(c.side, c.v);
      const ctm = buildFallbackTiming(csb);
      const { page: cpage } = await openPlayer(browser, baseUrl, csb, ctm, { draft: true });
      const cd = await seekAndRead(cpage, 1.0);
      const ca = getActorAnchor(cd.anchors, "teacher");
      const cn = projectToNormFallback(ca, cd.state);
      const tRect = cn.targetRect || cd.anchors?.layoutTargets?.targets?.["notice-board.label"]?.rect || cd.anchors?.foregroundOverlay;
      const cr = cn.shoulder && cn.hand && tRect
        ? checkPointingRay2D({
            shoulder: cn.shoulder,
            hand: cn.fingertip || cn.hand,
            targetRect: tRect,
            tolerancePct: 0.04,
          })
        : { ok: false, missDist: Infinity, intersected: false, reason: "Missing normalized points" };
      record(`IK-01-${c.label}`, cr.ok, {
        side: c.side,
        vAlign: c.v,
        targetRect: tRect,
        shoulder: cn.shoulder,
        hand: cn.hand,
        fingertip: cn.fingertip,
        aimAngle2D: ca?.aimAngle2D ?? null,
        ray2D: cr,
      });
      if (args.saveOverlays) {
        await runDebugOverlay(cpage, path.resolve(ENGINE_ROOT, args.saveOverlays, `ik01_${c.label}.png`), {
          fgRect: cd.anchors?.foregroundOverlay,
          targetRect: tRect,
          shoulder: cn.shoulder,
          hand: cn.hand,
          fingertip: cn.fingertip,
          faceRect: normalizeAnyFaceRect(cn.faceRect, cd.meta),
          eyesRect: normalizeAnyFaceRect(cn.eyesRect, cd.meta),
        });
      }
      await cpage.close();
    }

    if (args.jsonOut) {
      const outJson = path.resolve(ENGINE_ROOT, args.jsonOut);
      fs.mkdirSync(path.dirname(outJson), { recursive: true });
      fs.writeFileSync(outJson, JSON.stringify(report, null, 2));
    }
    console.log(`\nSUMMARY: ${report.summary.pass} passed, ${report.summary.fail} failed`);
    if (args.strict && report.summary.fail > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await new Promise((res) => server.close(res));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
