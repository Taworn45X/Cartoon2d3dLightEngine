/**
 * Signature Visual Craft Overlays for `2d-sketch` (genhaha-stickman2 style)
 * and `2d-atmos` (genhaha-horror-story style):
 *  - Word-level cue timing (`resolveWordTime` / `atWord`)
 *  - Deterministic 6fps hand-drawn paper grain & marker wobble helper
 *  - Deterministic 24fps horror film grain overlay
 *  - Top Explainer Chips (`y 250-620`, Kanit 700, 5px black stroke, `[red]` accent)
 *  - Big Green Count-Up Numbers (`#3fae4d` + thick `#161616` outline)
 *  - 0.45s Dip-to-Black cut transitions (`#cut`)
 */

const CANVAS_W = 1080;
const CANVAS_H = 1920;

let grainCanvas = null;
let grainCtx = null;
let lastGrainSeed = -1;

function seededRand(seed) {
  let s = (Number(seed) || 1) >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Resolve exact start time (seconds) of a spoken word inside the current chunk,
 * falling back to shot window start + offset if word timing is unavailable.
 */
export function resolveCueProgress(t, seekCtx = {}, cue = {}) {
  const winStart = Number(seekCtx.windowStart ?? 0);
  const winEnd = Number(seekCtx.windowEnd ?? winStart + 3);
  const winDur = Math.max(0.05, winEnd - winStart);
  let startT = winStart + Number(cue.delay ?? 0);

  if (cue.atWord && Array.isArray(seekCtx.chunk?.words) && seekCtx.chunk.words.length > 0) {
    const needle = String(cue.atWord).trim();
    const hit = seekCtx.chunk.words.find((w) => String(w.text || w.word || "").includes(needle));
    if (hit && Number.isFinite(Number(hit.start))) {
      startT = Number(hit.start);
    }
  } else if (Number.isFinite(Number(cue.atProgress))) {
    startT = winStart + winDur * Number(cue.atProgress);
  }

  const dur = Math.max(0.15, Number(cue.dur ?? Math.min(1.4, winDur * 0.65)));
  const raw = (t - startT) / dur;
  return {
    started: t >= startT,
    raw,
    p: Math.max(0, Math.min(1, raw)),
  };
}

/**
 * Deterministic 6fps hand-drawn jitter transform for `2d-sketch`.
 * Subtle micro-offset (<= 1.6px) + rotation (<= 0.002 rad) stepping at 6fps
 * gives authentic pen-doodle boil without camera shake.
 */
export function getSketchWobble(t, seed = 1) {
  const step = Math.floor(Math.max(0, Number(t) || 0) * 6);
  const rand = seededRand(step * 997 + Number(seed) * 31 + 17);
  return {
    step,
    dx: (rand() - 0.5) * 3.0,
    dy: (rand() - 0.5) * 3.0,
    rot: (rand() - 0.5) * 0.0032,
  };
}

/**
 * Draw deterministic tiled grain at target FPS (6fps light paper grain for 2d-sketch,
 * 24fps cinema film grain for 2d-atmos).
 * Uses a compact 128x128 tile + source-over alpha so SwiftShader CPU rendering stays fast.
 */
export function drawDeterministicGrain(ctx, t, styleMode = "2d-sketch", seed = 1) {
  if (typeof document === "undefined") return;
  const fps = styleMode === "2d-atmos" ? 24 : 6;
  const frameIdx = Math.floor(Math.max(0, Number(t) || 0) * fps);
  const grainSeed = (frameIdx % 12) * 131 + Number(seed) * 17 + (styleMode === "2d-atmos" ? 7001 : 1009);

  if (!grainCanvas) {
    grainCanvas = document.createElement("canvas");
    grainCanvas.width = 128;
    grainCanvas.height = 128;
    grainCtx = grainCanvas.getContext("2d");
  }

  if (lastGrainSeed !== grainSeed && grainCtx) {
    lastGrainSeed = grainSeed;
    const img = grainCtx.createImageData(128, 128);
    const data = img.data;
    const rand = seededRand(grainSeed);
    const alpha = styleMode === "2d-atmos" ? 20 : 10;
    for (let i = 0; i < data.length; i += 4) {
      const v = rand() > 0.5 ? 245 : 15;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = alpha;
    }
    grainCtx.putImageData(img, 0, 0);
  }

  ctx.save();
  const pat = ctx.createPattern(grainCanvas, "repeat");
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }
  ctx.restore();
}

/**
 * Draw `genhaha-stickman2` style top explainer chips (y 250-620).
 * Supports `[accent]` red word highlight and `small: true` neutral note chips.
 */
export function drawChips2D(ctx, chips, t, seekCtx = {}) {
  if (!Array.isArray(chips) || chips.length === 0) return [];
  const bounds = [];
  let cursorY = 265;

  ctx.save();
  for (let i = 0; i < chips.length; i++) {
    const rawChip = chips[i];
    const chip = typeof rawChip === "string" ? { text: rawChip } : rawChip;
    if (!chip?.text) continue;

    const cue = resolveCueProgress(t, seekCtx, {
      atWord: chip.atWord,
      atProgress: chip.atProgress ?? i * 0.14,
      dur: 0.28,
    });
    if (!cue.started) continue;

    // Pop-in easeOutBack
    const s = cue.p >= 1 ? 1 : 1 + 1.7 * Math.pow(cue.p - 1, 3) + 0.7 * Math.pow(cue.p - 1, 2);
    const isSmall = Boolean(chip.small);
    const fontSize = isSmall ? 34 : 56;
    const padX = isSmall ? 30 : 48;
    const padY = isSmall ? 14 : 22;
    const ribbonW = isSmall ? 10 : 16;

    ctx.font = `${isSmall ? 600 : 700} ${fontSize}px Kanit, "Noto Sans Thai", sans-serif`;

    // Parse [accent] segments
    const tokens = String(chip.text).split(/(\[[^\]]+\])/g).filter(Boolean).map((seg) => {
      if (seg.startsWith("[") && seg.endsWith("]")) {
        return { text: seg.slice(1, -1), accent: true };
      }
      return { text: seg, accent: false };
    });

    const totalTextW = tokens.reduce((acc, tok) => acc + ctx.measureText(tok.text).width, 0);
    const boxW = Math.min(940, totalTextW + padX * 2 + ribbonW + 12);
    const boxH = fontSize + padY * 2;
    const cx = Number(chip.x ?? CANVAS_W / 2);
    const cy = Number(chip.y ?? cursorY + boxH / 2);
    cursorY += boxH + 24;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);

    const rad = isSmall ? 14 : 22;
    // Hard comic offset shadow
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.beginPath();
    ctx.roundRect(-boxW / 2 + (isSmall ? 5 : 8), -boxH / 2 + (isSmall ? 6 : 9), boxW, boxH, rad);
    ctx.fill();

    // Main crisp card body
    ctx.fillStyle = isSmall ? "#f1f5f9" : "#fffef9";
    ctx.strokeStyle = "#161616";
    ctx.lineWidth = isSmall ? 4 : 5.5;
    ctx.beginPath();
    ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, rad);
    ctx.fill();
    ctx.stroke();

    // Left colored accent ribbon (clipped cleanly inside rounded card)
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-boxW / 2 + 2, -boxH / 2 + 2, boxW - 4, boxH - 4, Math.max(4, rad - 2));
    ctx.clip();
    ctx.fillStyle = chip.accentColor || (isSmall ? "#64748b" : "#ef4444");
    ctx.fillRect(-boxW / 2, -boxH / 2, ribbonW + 6, boxH);
    // Subtle top sheen
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.fillRect(-boxW / 2 + ribbonW + 6, -boxH / 2, boxW, 10);
    ctx.restore();

    // Draw text segments centered in remaining area
    let drawX = -totalTextW / 2 + (ribbonW + 6) / 2;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const tok of tokens) {
      ctx.fillStyle = tok.accent ? "#dc2626" : (isSmall ? "#334155" : "#161616");
      ctx.fillText(tok.text, drawX, 2);
      drawX += ctx.measureText(tok.text).width;
    }
    ctx.restore();

    bounds.push({
      id: `chip-${i}`,
      x: Math.round(cx - boxW / 2),
      y: Math.round(cy - boxH / 2),
      w: Math.round(boxW),
      h: Math.round(boxH),
    });
  }
  ctx.restore();
  return bounds;
}

/**
 * Draw big green count-up number (`genhaha-stickman2` K.num style).
 */
export function drawCountUp2D(ctx, counter, t, seekCtx = {}) {
  if (!counter || typeof counter !== "object") return null;
  const cue = resolveCueProgress(t, seekCtx, {
    atWord: counter.atWord,
    atProgress: counter.atProgress ?? 0.1,
    dur: counter.dur ?? 1.2,
  });
  if (!cue.started) return null;

  const ease = 1 - Math.pow(1 - cue.p, 3);
  const from = Number(counter.from ?? 0);
  const to = Number(counter.to ?? 100);
  const val = Math.round(from + (to - from) * ease);
  const formatted = `${counter.prefix || ""}${val.toLocaleString("en-US")}${counter.suffix || ""}`;

  const x = Number(counter.x ?? CANVAS_W / 2);
  const y = Number(counter.y ?? 540);
  const size = Number(counter.size ?? 124);

  ctx.save();
  ctx.font = `800 ${size}px Kanit, "Noto Sans Thai", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  // Comic hard drop shadow
  ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
  ctx.fillText(formatted, x + 7, y + 9);
  // Outer thick black ink outline
  ctx.lineWidth = Math.max(14, Math.round(size * 0.14));
  ctx.strokeStyle = "#161616";
  ctx.strokeText(formatted, x, y);
  // Crisp inner white rim for separation over busy backgrounds
  ctx.lineWidth = Math.max(5, Math.round(size * 0.05));
  ctx.strokeStyle = "#ffffff";
  ctx.strokeText(formatted, x, y);
  // Vibrant fill
  ctx.fillStyle = counter.color || "#22c55e";
  ctx.fillText(formatted, x, y);
  const w = ctx.measureText(formatted).width;
  ctx.restore();

  return {
    id: "counter",
    x: Math.round(x - w / 2),
    y: Math.round(y - size / 2),
    w: Math.round(w),
    h: Math.round(size),
  };
}

/**
 * Draw 0.45s Dip-to-Black cut envelope at shot boundaries (genhaha-horror-story `#cut`).
 */
export function drawDipToBlack(ctx, t, seekCtx = {}, transition = null, styleMode = "2d-sketch") {
  const useDip = transition === "dip-to-black" || (transition !== "none" && styleMode === "2d-atmos");
  if (!useDip) return;
  const winStart = Number(seekCtx.windowStart ?? 0);
  const winEnd = Number(seekCtx.windowEnd ?? winStart + 3);
  const halfCut = 0.225;
  let alpha = 0;

  if (t - winStart < halfCut && Number(seekCtx.shotIndex ?? 0) > 0) {
    alpha = 1 - Math.max(0, (t - winStart) / halfCut);
  } else if (winEnd - t < halfCut) {
    alpha = 1 - Math.max(0, (winEnd - t) / halfCut);
  }

  if (alpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(3, 5, 10, ${Math.min(1, alpha).toFixed(3)})`;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.restore();
  }
}
