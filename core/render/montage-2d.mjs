/**
 * Deterministic Canvas2D Hybrid Montage Renderer (`shot.montage`).
 *
 * Zero Three.js dependency. Renders shots in the exact layer order:
 *   bg -> crowdBack -> textBehind -> fxBack -> subject -> fxFront -> foreground -> grade
 *
 * Pure helpers (`createSeededRng`, `buildCrowdLayout`, `evaluateMontageState`)
 * have zero DOM dependencies so they can be unit-tested directly in Node.
 */

export const MONTAGE_LAYER_ORDER = Object.freeze([
  "bg",
  "crowdBack",
  "textBehind",
  "fxBack",
  "subject",
  "fxFront",
  "foreground",
  "grade",
]);

export const VALID_VFX_TYPES = Object.freeze([
  "ring",
  "lightning",
  "speedlines",
  "confetti",
  "fire",
  "debris",
]);

export const VALID_CROWD_ACTS = Object.freeze(["stare", "wave", "idle"]);

const VFX_TYPE_SET = new Set(VALID_VFX_TYPES);
const CROWD_ACT_SET = new Set(VALID_CROWD_ACTS);
const CONFETTI_PALETTE = Object.freeze([
  "#ffd23f",
  "#ff5c8a",
  "#38bdf8",
  "#4ade80",
  "#f97316",
  "#e879f9",
]);

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v) {
  const n = Number(v);
  return clamp(Number.isFinite(n) ? n : 0, 0, 1);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function hashString(str) {
  let h = 2166136261;
  const s = String(str ?? "");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function combineSeed(baseSeed, salt) {
  const base = (Number(baseSeed) >>> 0) || 0;
  const s = typeof salt === "number" ? (salt >>> 0) : hashString(salt);
  return (Math.imul(base ^ 0x9e3779b9, 1664525) + s + 1013904223) >>> 0;
}

/**
 * Deterministic mulberry32 PRNG.
 * Same seed always produces the exact same sequence, guaranteeing identical
 * output when seeking forward or backwards.
 *
 * @param {number|string} [seed=1]
 * @returns {() => number} Function returning deterministic float in [0, 1).
 */
export function createSeededRng(seed = 1) {
  let a = typeof seed === "string" ? hashString(seed) : (Number(seed) >>> 0);
  if (!Number.isFinite(a)) a = 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toInlineSvgDataUrl(markup) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup.trim())}`;
}

function resolveAssetSource(keyOrPath, assetsMap, resolveUrlFn) {
  if (!keyOrPath || typeof keyOrPath !== "string") return "";
  const raw = keyOrPath.trim();
  if (!raw) return "";
  if (raw.startsWith("<svg")) return toInlineSvgDataUrl(raw);
  const mapped =
    assetsMap && typeof assetsMap === "object" && typeof assetsMap[raw] === "string"
      ? assetsMap[raw].trim()
      : raw;
  if (mapped.startsWith("<svg")) return toInlineSvgDataUrl(mapped);
  if (/^(?:data:|blob:|https?:|\/)/i.test(mapped)) return mapped;
  return typeof resolveUrlFn === "function" ? resolveUrlFn(mapped) : mapped;
}

function evaluateHitPulse(hits, progress) {
  if (!Array.isArray(hits) || hits.length === 0) return 0;
  let pulse = 0;
  for (let i = 0; i < hits.length; i += 1) {
    const at = Number(hits[i]);
    if (!Number.isFinite(at)) continue;
    const d = progress - at;
    if (d >= 0 && d <= 0.14) {
      const local = 1 - d / 0.14;
      pulse = Math.max(pulse, local * local);
    }
  }
  return +pulse.toFixed(4);
}

/**
 * Deterministic 2D silhouette crowd layout generator.
 * Produces `n` clamped to `[10, 300]` sorted back-to-front by row depth.
 *
 * @param {{ n?: number, act?: string }|null|undefined} crowd
 * @param {number|string} [seed=73]
 * @param {number} [width=1080]
 * @param {number} [height=1920]
 */
export function buildCrowdLayout(crowd, seed = 73, width = 1080, height = 1920) {
  if (!crowd || typeof crowd !== "object") {
    return { active: false, n: 0, act: "idle", instances: [] };
  }
  const rawN = Math.round(Number(crowd.n));
  const n = clamp(Number.isFinite(rawN) ? rawN : 24, 10, 300);
  const rawAct = typeof crowd.act === "string" ? crowd.act.trim().toLowerCase() : "idle";
  const act = CROWD_ACT_SET.has(rawAct) ? rawAct : "idle";

  const rng = createSeededRng(combineSeed(seed, `crowd:${n}:${act}`));
  const horizonY = height * 0.48;
  const frontY = height * 0.94;
  const rows = Math.max(3, Math.ceil(Math.sqrt(n * 0.6)));
  const instances = [];

  for (let i = 0; i < n; i += 1) {
    const rowIdx = Math.floor((i / n) * rows);
    const depth = rows > 1 ? rowIdx / (rows - 1) : 0.5;
    const depthJitter = (rng() - 0.5) * (0.6 / rows);
    const z = clamp01(depth + depthJitter);
    const marginX = width * lerp(0.04, 0.01, z);
    const x = +(lerp(marginX, width - marginX, rng())).toFixed(2);
    const y = +(lerp(horizonY, frontY, Math.pow(z, 1.15))).toFixed(2);
    const scale = +(lerp(0.28, 0.96, z) * lerp(0.9, 1.1, rng())).toFixed(4);
    const shade = +(lerp(0.18, 0.05, z)).toFixed(3);
    const phase = +(rng() * Math.PI * 2).toFixed(4);
    const headTilt = +((rng() - 0.5) * 0.14).toFixed(4);
    const armBias = rng() > 0.5 ? 1 : -1;

    instances.push({ id: i, x, y, z: +z.toFixed(4), scale, shade, phase, headTilt, armBias });
  }

  instances.sort((a, b) => a.y - b.y || a.id - b.id);
  return { active: true, n, act, instances };
}

function getAnchorPoint(anchor, width, height) {
  const key = String(anchor || "frame").trim().toLowerCase();
  if (key === "moon" || key === "top" || key === "sky") {
    return { x: width * 0.5, y: height * 0.24 };
  }
  if (key === "hero" || key === "actor" || key === "subject" || key === "center") {
    return { x: width * 0.5, y: height * 0.58 };
  }
  if (key === "pa" || key === "horn" || key === "left") {
    return { x: width * 0.28, y: height * 0.52 };
  }
  if (key === "right") {
    return { x: width * 0.72, y: height * 0.52 };
  }
  if (key === "ground" || key === "bottom") {
    return { x: width * 0.5, y: height * 0.82 };
  }
  return { x: width * 0.5, y: height * 0.5 };
}

function evaluateVfxItem(item, index, progress, seed, width, height) {
  if (!item || typeof item !== "object") return null;
  const type = typeof item.type === "string" ? item.type.trim().toLowerCase() : "";
  if (!VFX_TYPE_SET.has(type)) return null;

  const at = clamp01(item.at ?? 0);
  const anchor = typeof item.anchor === "string" && item.anchor.trim() ? item.anchor.trim() : "frame";
  const center = getAnchorPoint(anchor, width, height);
  const active = progress >= at;
  const dur = clamp(Number(item.dur) || 0.55, 0.08, 1);
  const localP = active ? clamp01((progress - at) / dur) : 0;
  const rng = createSeededRng(combineSeed(seed, `vfx:${index}:${type}:${anchor}`));
  const baseScale = Math.min(width, height) / 1080;

  if (type === "ring") {
    const radius = +(lerp(24, 340, smoothstep(localP)) * baseScale).toFixed(2);
    const alpha = active ? +((1 - localP) * 0.92).toFixed(4) : 0;
    return { type, anchor, at, active, localP: +localP.toFixed(4), layer: "front", center, radius, alpha };
  }

  if (type === "lightning") {
    const points = [];
    const segments = 9;
    const startY = Math.max(0, center.y - height * 0.34);
    const endY = Math.min(height, center.y + height * 0.14);
    for (let s = 0; s <= segments; s += 1) {
      const f = s / segments;
      const jitter = s === 0 || s === segments ? 0 : (rng() - 0.5) * 140 * baseScale;
      points.push({
        x: +(center.x + jitter).toFixed(2),
        y: +(lerp(startY, endY, f)).toFixed(2),
      });
    }
    const flicker = active ? (localP < 0.18 ? 1 : Math.max(0, 1 - (localP - 0.18) / 0.55)) : 0;
    return {
      type,
      anchor,
      at,
      active,
      localP: +localP.toFixed(4),
      layer: "back",
      center,
      alpha: +flicker.toFixed(4),
      points,
    };
  }

  if (type === "speedlines") {
    const count = 42;
    const rays = [];
    const maxR = Math.hypot(width, height) * 0.65;
    for (let r = 0; r < count; r += 1) {
      const angle = (r / count) * Math.PI * 2 + (rng() - 0.5) * 0.08;
      const innerR = lerp(190, 310, rng()) * baseScale;
      const lineWidth = lerp(2.5, 9, rng()) * baseScale;
      const alpha = +lerp(0.25, 0.72, rng()).toFixed(3);
      rays.push({
        angle: +angle.toFixed(4),
        innerR: +innerR.toFixed(2),
        outerR: +maxR.toFixed(2),
        lineWidth: +lineWidth.toFixed(2),
        alpha,
      });
    }
    const fade = active ? Math.min(1, localP / 0.12) : 0;
    return {
      type,
      anchor,
      at,
      active,
      localP: +localP.toFixed(4),
      layer: "back",
      center,
      alpha: +(fade * 0.9).toFixed(4),
      rays,
    };
  }

  if (type === "confetti") {
    const count = 56;
    const particles = [];
    for (let c = 0; c < count; c += 1) {
      const x0 = rng() * width;
      const y0 = -rng() * height * 0.28;
      const vx = (rng() - 0.5) * 260 * baseScale;
      const vy = lerp(520, 1180, rng()) * baseScale;
      const size = lerp(10, 22, rng()) * baseScale;
      const rot0 = rng() * Math.PI * 2;
      const rotSpeed = (rng() - 0.5) * 14;
      const color = CONFETTI_PALETTE[Math.floor(rng() * CONFETTI_PALETTE.length)];
      const x = x0 + vx * localP + Math.sin(localP * 10 + rot0) * 18 * baseScale;
      const y = y0 + vy * localP;
      particles.push({
        x: +x.toFixed(2),
        y: +y.toFixed(2),
        size: +size.toFixed(2),
        rot: +(rot0 + rotSpeed * localP).toFixed(4),
        color,
      });
    }
    return {
      type,
      anchor,
      at,
      active,
      localP: +localP.toFixed(4),
      layer: "front",
      center,
      alpha: active ? 1 : 0,
      particles,
    };
  }

  if (type === "fire") {
    const count = 34;
    const particles = [];
    for (let f = 0; f < count; f += 1) {
      const spreadX = (rng() - 0.5) * 260 * baseScale;
      const rise = lerp(120, 420, rng()) * baseScale;
      const life = ((localP * 1.4 + rng()) % 1);
      const radius = lerp(10, 38, 1 - life) * baseScale;
      const x = center.x + spreadX * (0.4 + 0.6 * life) + Math.sin(life * 8 + f) * 14 * baseScale;
      const y = center.y + 80 * baseScale - rise * life;
      particles.push({
        x: +x.toFixed(2),
        y: +y.toFixed(2),
        radius: +radius.toFixed(2),
        heat: +(1 - life).toFixed(3),
      });
    }
    return {
      type,
      anchor,
      at,
      active,
      localP: +localP.toFixed(4),
      layer: "front",
      center,
      alpha: active ? 0.92 : 0,
      particles,
    };
  }

  // debris
  const count = 26;
  const particles = [];
  for (let d = 0; d < count; d += 1) {
    const angle = rng() * Math.PI * 2;
    const speed = lerp(180, 620, rng()) * baseScale;
    const size = lerp(8, 22, rng()) * baseScale;
    const rot = rng() * Math.PI * 2 + (rng() - 0.5) * 12 * localP;
    const x = center.x + Math.cos(angle) * speed * localP;
    const y = center.y + Math.sin(angle) * speed * localP + 460 * localP * localP * baseScale;
    particles.push({
      x: +x.toFixed(2),
      y: +y.toFixed(2),
      size: +size.toFixed(2),
      rot: +rot.toFixed(4),
    });
  }
  return {
    type,
    anchor,
    at,
    active,
    localP: +localP.toFixed(4),
    layer: "front",
    center,
    alpha: active ? +Math.max(0, 1 - localP * 0.65).toFixed(4) : 0,
    particles,
  };
}

function normalizeMontageContinuity(continuityState, actorKey) {
  const neutral = {
    carryoverActive: false,
    actorId: actorKey || null,
    heldItem: null,
    activeAction: null,
    prevAction: null,
    nextAction: null,
    target: null,
    lookAt: null,
    emotion: null,
    facingDir: null,
    actingStyle: null,
    sourceShotId: null,
    sourceShotIndex: null,
    sourceShotKind: null,
    releasedHeldItem: false,
  };
  if (!continuityState || typeof continuityState !== "object") return neutral;
  const actors = continuityState.actors && typeof continuityState.actors === "object" ? continuityState.actors : {};
  const byCast = continuityState.byCast && typeof continuityState.byCast === "object" ? continuityState.byCast : {};
  let rec = null;
  if (actorKey && Object.prototype.hasOwnProperty.call(actors, actorKey)) {
    rec = actors[actorKey];
  } else if (actorKey && Object.prototype.hasOwnProperty.call(byCast, actorKey)) {
    rec = actors[byCast[actorKey]] || null;
  } else if (continuityState.actorId || continuityState.effective || continuityState.carryoverActive !== undefined) {
    rec = continuityState;
  }
  if (!rec || typeof rec !== "object") return neutral;
  const eff = rec.effective && typeof rec.effective === "object" ? rec.effective : rec;
  const rawFacing = eff.facingDir ?? rec.facingDir ?? null;
  const facingDir = Number.isFinite(Number(rawFacing)) && Number(rawFacing) !== 0
    ? (Number(rawFacing) < 0 ? -1 : 1)
    : null;
  return {
    carryoverActive: Boolean(rec.carryoverActive),
    actorId: rec.actorId ?? (actorKey || null),
    heldItem: eff.heldItem ?? null,
    activeAction: eff.activeAction ?? rec.activeAction ?? null,
    prevAction: rec.prevAction ?? null,
    nextAction: rec.nextAction ?? null,
    target: Array.isArray(eff.target) ? [...eff.target] : (eff.target ?? null),
    lookAt: eff.lookAt ?? null,
    emotion: eff.emotion ?? null,
    facingDir,
    actingStyle: eff.actingStyle ?? null,
    sourceShotId: rec.sourceShotId ?? null,
    sourceShotIndex: Number.isFinite(Number(rec.sourceShotIndex)) ? Number(rec.sourceShotIndex) : null,
    sourceShotKind: rec.sourceShotKind ?? null,
    releasedHeldItem: Boolean(rec.releasedHeldItem),
  };
}

/**
 * Pure zero-DOM evaluator for a montage shot state at `(progress, t)`.
 *
 * @param {object|null|undefined} shot
 * @param {number} [progress=0] - Normalized shot progress in [0, 1].
 * @param {number} [t=0] - Global elapsed time in seconds.
 * @param {{ width?: number, height?: number, seed?: number, assets?: object, continuityState?: object }} [meta={}]
 */
export function evaluateMontageState(shot, progress = 0, t = 0, meta = {}) {
  const montage = shot && typeof shot === "object" && shot.montage && typeof shot.montage === "object"
    ? shot.montage
    : null;

  const width = Math.max(1, Number(meta?.width) || 1080);
  const height = Math.max(1, Number(meta?.height) || 1920);
  const seed = Number.isFinite(Number(meta?.seed)) ? Number(meta.seed) >>> 0 : 73;
  const p = clamp01(progress);
  const timeSec = Number.isFinite(Number(t)) ? Number(t) : 0;

  if (!montage) {
    return {
      active: false,
      layerOrder: MONTAGE_LAYER_ORDER,
      width,
      height,
      seed,
      progress: p,
      t: timeSec,
      bg: { key: "", src: "" },
      crowd: { active: false, n: 0, act: "idle", instances: [] },
      textBehind: { text: "", visible: false, fontSize: 0, yPct: 42, scale: 1, opacity: 0 },
      subject: { key: "", visible: false, action: "", xPct: 50, yPct: 68, scale: 1, bobY: 0 },
      foreground: { key: "", visible: false, xPct: 50, yPct: 86, scale: 1 },
      vfx: [],
      grade: { mode: "color", grayscale: false, contrast: 1 },
      radial: { amount: 0, active: false, vignetteAlpha: 0, blurLines: 0 },
      hitPulse: 0,
      continuity: normalizeMontageContinuity(meta?.continuityState, ""),
    };
  }

  const assets = meta?.assets || {};
  const bgKey = typeof montage.bg === "string" ? montage.bg.trim() : "";
  const bgSrc = resolveAssetSource(bgKey, assets, meta?.resolveUrl);
  const hitPulse = evaluateHitPulse(shot?.hits, p);

  const behindText = typeof montage.behind === "string" ? montage.behind.trim() : "";
  const baseFont = Math.min(width, height) * (behindText.length <= 4 ? 0.34 : behindText.length <= 8 ? 0.22 : 0.14);
  const textBehind = {
    text: behindText,
    visible: behindText.length > 0,
    fontSize: +baseFont.toFixed(2),
    yPct: 44,
    scale: +(lerp(0.96, 1.06, smoothstep(p)) + hitPulse * 0.05).toFixed(4),
    opacity: behindText.length > 0 ? 1 : 0,
    color: montage.grade === "bw" ? "#f8fafc" : "#fff7d6",
    strokeColor: "#090b10",
  };

  const crowd = buildCrowdLayout(shot?.crowd, combineSeed(seed, shot?.id || "shot"), width, height);

  const actorKey = typeof shot?.actor === "string" ? shot.actor.trim() : "";
  const continuity = normalizeMontageContinuity(meta?.continuityState, actorKey);
  const actorSrc = resolveAssetSource(actorKey, assets, meta?.resolveUrl);
  const rawAction = typeof shot?.action === "string" ? shot.action.trim() : "";
  const subject = {
    key: actorKey,
    src: actorSrc,
    visible: actorKey.length > 0,
    action: rawAction || continuity.activeAction || "",
    heldItem: continuity.heldItem,
    lookAt: continuity.lookAt,
    emotion: continuity.emotion,
    facingDir: continuity.facingDir ?? 1,
    actingStyle: continuity.actingStyle,
    target: continuity.target,
    xPct: 50,
    yPct: 68,
    scale: +(1 + hitPulse * 0.03).toFixed(4),
    bobY: +(Math.sin(p * Math.PI * 4) * 6 * (Math.min(width, height) / 1080)).toFixed(2),
  };

  const fgKey = typeof shot?.foreground === "string" ? shot.foreground.trim() : "";
  const fgSrc = resolveAssetSource(fgKey, assets, meta?.resolveUrl);
  const foreground = {
    key: fgKey,
    src: fgSrc,
    visible: fgKey.length > 0,
    xPct: 50,
    yPct: 86,
    scale: 1,
  };

  const rawVfx = Array.isArray(shot?.vfxOverlay) ? shot.vfxOverlay : [];
  const vfx = [];
  for (let i = 0; i < rawVfx.length; i += 1) {
    const evaluated = evaluateVfxItem(rawVfx[i], i, p, combineSeed(seed, shot?.id || "shot"), width, height);
    if (evaluated) vfx.push(evaluated);
  }

  const gradeMode = montage.grade === "bw" ? "bw" : "color";
  const grade = {
    mode: gradeMode,
    grayscale: gradeMode === "bw",
    contrast: gradeMode === "bw" ? 1.38 : 1,
  };

  const radialAmount = clamp01(montage.radial ?? 0);
  const radial = {
    amount: +radialAmount.toFixed(4),
    active: radialAmount > 0,
    vignetteAlpha: +(radialAmount * 0.72).toFixed(4),
    blurLines: Math.round(radialAmount * 28),
  };

  return {
    active: true,
    layerOrder: MONTAGE_LAYER_ORDER,
    width,
    height,
    seed,
    progress: p,
    t: timeSec,
    bg: { key: bgKey, src: bgSrc },
    crowd,
    textBehind,
    subject,
    foreground,
    vfx,
    grade,
    radial,
    hitPulse,
    continuity,
  };
}

function drawCoverImage(ctx, img, width, height) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.max(width / iw, height / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, (width - dw) * 0.5, (height - dh) * 0.5, dw, dh);
}

function drawBackgroundFallback(ctx, state) {
  const { width, height, bg, progress } = state;
  const isMoon = /moon|night|sky/i.test(bg.key);
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * (isMoon ? 0.28 : 0.42),
    width * 0.05,
    width * 0.5,
    height * 0.5,
    Math.hypot(width, height) * 0.65,
  );
  if (isMoon) {
    grad.addColorStop(0, "#334155");
    grad.addColorStop(0.45, "#111827");
    grad.addColorStop(1, "#05070c");
  } else {
    grad.addColorStop(0, "#1e293b");
    grad.addColorStop(0.55, "#0f172a");
    grad.addColorStop(1, "#06080f");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (isMoon) {
    const moonR = Math.min(width, height) * 0.17;
    const moonX = width * 0.5;
    const moonY = height * 0.24;
    ctx.save();
    const glow = ctx.createRadialGradient(moonX, moonY, moonR * 0.6, moonX, moonY, moonR * 2.1);
    glow.addColorStop(0, "rgba(226, 232, 240, 0.32)");
    glow.addColorStop(1, "rgba(226, 232, 240, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle open mouth cue on the moon for dramatic storytelling
    const mouthOpen = 0.25 + 0.75 * smoothstep(progress);
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.ellipse(moonX, moonY + moonR * 0.28, moonR * 0.28, moonR * 0.18 * mouthOpen, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Horizon floor band
    const floorGrad = ctx.createLinearGradient(0, height * 0.52, 0, height);
    floorGrad.addColorStop(0, "rgba(15, 23, 42, 0)");
    floorGrad.addColorStop(0.25, "rgba(15, 23, 42, 0.75)");
    floorGrad.addColorStop(1, "rgba(2, 6, 23, 0.96)");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, height * 0.48, width, height * 0.52);
  }
}

function drawCrowdBack(ctx, state) {
  const { crowd, progress, hitPulse, width, height } = state;
  if (!crowd.active || crowd.instances.length === 0) return;
  const unit = Math.min(width, height) / 1080;

  ctx.save();
  for (let i = 0; i < crowd.instances.length; i += 1) {
    const p = crowd.instances[i];
    const s = p.scale * unit;
    const bodyW = 46 * s;
    const bodyH = 112 * s;
    const headR = 24 * s;
    const sway = crowd.act === "wave"
      ? Math.sin(progress * Math.PI * 8 + p.phase) * 5 * s
      : crowd.act === "idle"
        ? Math.sin(progress * Math.PI * 3 + p.phase) * 2.5 * s
        : 0;
    const bob = crowd.act === "wave" ? -hitPulse * 14 * s : Math.sin(progress * Math.PI * 2 + p.phase) * 1.8 * s;

    const shadeVal = Math.round(p.shade * 255);
    const fill = `rgb(${shadeVal}, ${Math.min(255, shadeVal + 6)}, ${Math.min(255, shadeVal + 18)})`;

    ctx.save();
    ctx.translate(p.x + sway, p.y + bob);

    // Torso silhouette
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(-bodyW * 0.5, -bodyH, bodyW, bodyH, bodyW * 0.42);
    ctx.fill();

    // Raised waving arm for wave act
    if (crowd.act === "wave") {
      const waveAngle = -Math.PI * 0.68 + Math.sin(progress * Math.PI * 10 + p.phase) * 0.35;
      ctx.save();
      ctx.translate(p.armBias * bodyW * 0.4, -bodyH * 0.82);
      ctx.rotate(waveAngle * p.armBias);
      ctx.fillRect(-5 * s, -54 * s, 10 * s, 56 * s);
      ctx.restore();
    }

    // Head silhouette
    ctx.save();
    ctx.translate(0, -bodyH - headR * 0.72);
    ctx.rotate(p.headTilt);
    ctx.beginPath();
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
    ctx.fill();

    // Intense staring eyes for "stare" act
    if (crowd.act === "stare" && p.z > 0.25) {
      ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
      const eyeR = Math.max(1.4, 3.2 * s);
      ctx.beginPath();
      ctx.arc(-headR * 0.3, -headR * 0.08, eyeR, 0, Math.PI * 2);
      ctx.arc(headR * 0.3, -headR * 0.08, eyeR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }
  ctx.restore();
}

function drawTextBehind(ctx, state) {
  const { textBehind, width, height } = state;
  if (!textBehind.visible) return;

  ctx.save();
  ctx.translate(width * 0.5, height * (textBehind.yPct / 100));
  ctx.scale(textBehind.scale, textBehind.scale);
  ctx.globalAlpha = textBehind.opacity;
  ctx.font = `900 ${textBehind.fontSize}px "Kanit", "Noto Sans Thai", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(8, textBehind.fontSize * 0.11);
  ctx.strokeStyle = textBehind.strokeColor;
  ctx.strokeText(textBehind.text, 0, 0);
  ctx.fillStyle = textBehind.color;
  ctx.fillText(textBehind.text, 0, 0);
  ctx.restore();
}

function drawSubjectFallback(ctx, state) {
  const { subject, width, height } = state;
  if (!subject.visible) return;
  const unit = Math.min(width, height) / 1080;
  const cx = width * (subject.xPct / 100);
  const cy = height * (subject.yPct / 100) + subject.bobY;
  const s = subject.scale * unit;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  // Crisp silhouette figure positioned to occlude lower portion of textBehind
  ctx.fillStyle = "#0b0f19";
  ctx.strokeStyle = "rgba(226, 232, 240, 0.32)";
  ctx.lineWidth = 5;

  // Shoulders / torso
  ctx.beginPath();
  ctx.roundRect(-145, -180, 290, 440, 120);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(0, -295, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawVfxLayer(ctx, vfxList, layerName, state) {
  const { width, height, grade } = state;
  const unit = Math.min(width, height) / 1080;

  for (let i = 0; i < vfxList.length; i += 1) {
    const fx = vfxList[i];
    if (!fx.active || fx.layer !== layerName || fx.alpha <= 0) continue;

    ctx.save();
    ctx.globalAlpha = fx.alpha;

    if (fx.type === "ring") {
      ctx.strokeStyle = grade.grayscale ? "#f8fafc" : "#ffd23f";
      ctx.lineWidth = Math.max(4, 14 * (1 - fx.localP * 0.7) * unit);
      ctx.beginPath();
      ctx.arc(fx.center.x, fx.center.y, fx.radius, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.type === "lightning" && fx.points.length > 1) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = grade.grayscale ? "rgba(255,255,255,0.65)" : "rgba(186,230,253,0.75)";
      ctx.lineWidth = 24 * unit;
      ctx.beginPath();
      ctx.moveTo(fx.points[0].x, fx.points[0].y);
      for (let p = 1; p < fx.points.length; p += 1) {
        ctx.lineTo(fx.points[p].x, fx.points[p].y);
      }
      ctx.stroke();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 8 * unit;
      ctx.stroke();
    } else if (fx.type === "speedlines") {
      ctx.strokeStyle = grade.grayscale ? "#ffffff" : "#f8fafc";
      for (let r = 0; r < fx.rays.length; r += 1) {
        const ray = fx.rays[r];
        ctx.globalAlpha = fx.alpha * ray.alpha;
        ctx.lineWidth = ray.lineWidth;
        ctx.beginPath();
        ctx.moveTo(
          fx.center.x + Math.cos(ray.angle) * ray.innerR,
          fx.center.y + Math.sin(ray.angle) * ray.innerR,
        );
        ctx.lineTo(
          fx.center.x + Math.cos(ray.angle) * ray.outerR,
          fx.center.y + Math.sin(ray.angle) * ray.outerR,
        );
        ctx.stroke();
      }
    } else if (fx.type === "confetti") {
      for (let c = 0; c < fx.particles.length; c += 1) {
        const pt = fx.particles[c];
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = grade.grayscale ? "#e2e8f0" : pt.color;
        ctx.fillRect(-pt.size * 0.5, -pt.size * 0.25, pt.size, pt.size * 0.5);
        ctx.restore();
      }
    } else if (fx.type === "fire") {
      for (let f = 0; f < fx.particles.length; f += 1) {
        const pt = fx.particles[f];
        ctx.fillStyle = grade.grayscale
          ? `rgba(241,245,249,${pt.heat * 0.75})`
          : pt.heat > 0.6
            ? "#fef08a"
            : pt.heat > 0.3
              ? "#f97316"
              : "#dc2626";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.type === "debris") {
      ctx.fillStyle = grade.grayscale ? "#94a3b8" : "#64748b";
      for (let d = 0; d < fx.particles.length; d += 1) {
        const pt = fx.particles[d];
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillRect(-pt.size * 0.5, -pt.size * 0.5, pt.size, pt.size * 0.72);
        ctx.restore();
      }
    }

    ctx.restore();
  }
}

function drawGradeAndRadial(ctx, state) {
  const { width, height, grade, radial } = state;

  if (radial.active) {
    ctx.save();
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * (0.48 - radial.amount * 0.2),
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.62,
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, `rgba(0,0,0,${radial.vignetteAlpha})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Subtle radial focus streaks for high-energy motion feel
    const rng = createSeededRng(combineSeed(state.seed, "radial-blur"));
    ctx.strokeStyle = `rgba(255,255,255,${(radial.amount * 0.14).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.5, 3 * (Math.min(width, height) / 1080));
    const maxR = Math.hypot(width, height) * 0.62;
    for (let i = 0; i < radial.blurLines; i += 1) {
      const a = (i / Math.max(1, radial.blurLines)) * Math.PI * 2 + (rng() - 0.5) * 0.1;
      const r0 = Math.min(width, height) * lerp(0.32, 0.44, rng());
      ctx.beginPath();
      ctx.moveTo(width * 0.5 + Math.cos(a) * r0, height * 0.48 + Math.sin(a) * r0);
      ctx.lineTo(width * 0.5 + Math.cos(a) * maxR, height * 0.48 + Math.sin(a) * maxR);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (grade.grayscale) {
    // High-contrast monochrome composite fallback works even when CSS filter is unavailable
    ctx.save();
    ctx.globalCompositeOperation = "saturation";
    ctx.fillStyle = "hsl(0, 0%, 50%)";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

/**
 * Create a Canvas2D hybrid montage renderer attached to `containerEl`.
 * Safe no-op in non-DOM environments (Node unit tests).
 *
 * @param {HTMLElement|null|undefined} containerEl
 * @param {object} storyboard
 * @param {{ resolveUrl?: (p: string) => string, width?: number, height?: number, rasterWidth?: number, rasterHeight?: number }} [opts={}]
 */
export function createMontage2dRenderer(containerEl, storyboard = {}, opts = {}) {
  const logicalWidth = Math.max(1, Number(opts.width) || Number(storyboard?.meta?.width) || 1080);
  const logicalHeight = Math.max(1, Number(opts.height) || Number(storyboard?.meta?.height) || 1920);
  const rasterWidth = Math.max(1, Number(opts.rasterWidth) || logicalWidth);
  const rasterHeight = Math.max(1, Number(opts.rasterHeight) || logicalHeight);
  const seed = Number.isFinite(Number(storyboard?.seed)) ? Number(storyboard.seed) >>> 0 : 73;
  const assets = storyboard?.assets || {};
  const resolveUrl = typeof opts.resolveUrl === "function" ? opts.resolveUrl : (p) => p;

  if (typeof document === "undefined" || !containerEl || typeof containerEl.appendChild !== "function") {
    let lastState = evaluateMontageState(null, 0, 0, { width: logicalWidth, height: logicalHeight, seed, assets, resolveUrl });
    return {
      render(shot, progress = 0, t = 0, renderOpts = {}) {
        lastState = evaluateMontageState(shot, progress, t, {
          width: logicalWidth,
          height: logicalHeight,
          seed,
          assets,
          resolveUrl,
          continuityState: renderOpts?.continuityState ?? null,
        });
        return lastState;
      },
      seek(t, shot, ctx = {}) {
        lastState = evaluateMontageState(shot, ctx.progress ?? 0, t, {
          width: logicalWidth,
          height: logicalHeight,
          seed,
          assets,
          resolveUrl,
          continuityState: ctx.continuityState ?? null,
        });
        return lastState;
      },
      show() {},
      hide() {},
      getLayerOrder: () => MONTAGE_LAYER_ORDER,
      getState: () => lastState,
      destroy() {},
    };
  }

  const canvas = document.createElement("canvas");
  canvas.className = "montage-2d-canvas";
  canvas.width = rasterWidth;
  canvas.height = rasterHeight;
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    display: "block",
  });
  containerEl.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const imageCache = new Map();
  let lastState = null;
  let lastShot = null;
  let lastProgress = 0;
  let lastT = 0;
  let lastContinuityState = null;
  let destroyed = false;

  function getImage(src) {
    if (!src) return null;
    const cached = imageCache.get(src);
    if (cached) return cached.ready ? cached.img : null;
    if (typeof Image === "undefined") return null;

    const entry = { img: new Image(), ready: false, failed: false };
    entry.img.crossOrigin = "anonymous";
    entry.img.onload = () => {
      entry.ready = true;
      if (!destroyed && lastShot) {
        render(lastShot, lastProgress, lastT, { continuityState: lastContinuityState });
      }
    };
    entry.img.onerror = () => {
      entry.failed = true;
    };
    entry.img.src = src;
    imageCache.set(src, entry);
    return entry.ready ? entry.img : null;
  }

  function render(shot, progress = 0, t = 0, renderOpts = {}) {
    lastShot = shot;
    lastProgress = progress;
    lastT = t;
    lastContinuityState = renderOpts?.continuityState ?? null;
    const state = evaluateMontageState(shot, progress, t, {
      width: logicalWidth,
      height: logicalHeight,
      seed,
      assets,
      resolveUrl,
      continuityState: lastContinuityState,
    });
    lastState = state;
    if (!ctx) return state;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, rasterWidth, rasterHeight);
    if (!state.active) {
      ctx.restore();
      return state;
    }

    const sx = rasterWidth / logicalWidth;
    const sy = rasterHeight / logicalHeight;
    ctx.scale(sx, sy);

    if (state.grade.grayscale && "filter" in ctx) {
      ctx.filter = `grayscale(1) contrast(${state.grade.contrast})`;
    }

    // 1. bg
    const bgImg = getImage(state.bg.src);
    if (bgImg) {
      drawCoverImage(ctx, bgImg, logicalWidth, logicalHeight);
    } else {
      drawBackgroundFallback(ctx, state);
    }

    // 2. crowdBack
    drawCrowdBack(ctx, state);

    // 3. textBehind
    drawTextBehind(ctx, state);

    // 4. fxBack
    drawVfxLayer(ctx, state.vfx, "back", state);

    // 5. subject
    if (state.subject.visible) {
      const subjectImg = getImage(state.subject.src);
      if (subjectImg) {
        const w = Math.min(logicalWidth * 0.72, subjectImg.naturalWidth || logicalWidth * 0.5);
        const h = w * ((subjectImg.naturalHeight || 1) / Math.max(1, subjectImg.naturalWidth || 1));
        const cx = logicalWidth * (state.subject.xPct / 100);
        const y = logicalHeight * (state.subject.yPct / 100) - h * 0.55 + state.subject.bobY;
        const flipX = state.subject.facingDir === -1 ? -1 : 1;
        if (flipX < 0) {
          ctx.save();
          ctx.translate(cx, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(subjectImg, -w * 0.5, y, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(subjectImg, cx - w * 0.5, y, w, h);
        }
      } else {
        drawSubjectFallback(ctx, state);
      }
    }

    // 6. fxFront
    drawVfxLayer(ctx, state.vfx, "front", state);

    // 7. foreground
    if (state.foreground.visible) {
      const fgImg = getImage(state.foreground.src);
      if (fgImg) {
        const fw = Math.min(logicalWidth * 0.55, fgImg.naturalWidth || logicalWidth * 0.4);
        const fh = fw * ((fgImg.naturalHeight || 1) / Math.max(1, fgImg.naturalWidth || 1));
        const fx = logicalWidth * (state.foreground.xPct / 100) - fw * 0.5;
        const fy = logicalHeight * (state.foreground.yPct / 100) - fh * 0.5;
        ctx.drawImage(fgImg, fx, fy, fw, fh);
      }
    }

    // 8. grade / radial blur
    if ("filter" in ctx) ctx.filter = "none";
    drawGradeAndRadial(ctx, state);

    ctx.restore();
    return state;
  }

  function show() {
    containerEl.style.display = "block";
    containerEl.style.visibility = "visible";
  }

  function hide() {
    containerEl.style.display = "none";
    containerEl.style.visibility = "hidden";
    containerEl.style.transform = "";
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    imageCache.clear();
    if (canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }
  }

  return {
    render,
    seek(t, shot, ctxObj = {}) {
      return render(shot, ctxObj.progress ?? 0, t, { continuityState: ctxObj.continuityState ?? null });
    },
    show,
    hide,
    getLayerOrder: () => MONTAGE_LAYER_ORDER,
    getState: () => lastState,
    destroy,
  };
}
