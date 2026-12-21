/**
 * Deterministic Full-Screen Illustrated SVG Insert Overlay (`shot.insertSvg`).
 *
 * Allows any shot to cut cleanly to a full-frame custom SVG illustration
 * (freezer handprint, footprints trail, phone call screen, rule card, EP title card)
 * with smoothstep Ken Burns slow motion and Thai comic SFX text popups
 * (e.g. `ก๊อก ก๊อก`, `ติ๊ดดด`).
 *
 * Pure state evaluation (`evaluateInsertSvgState`) has zero DOM dependencies
 * so it can be unit-tested and inspected directly in Node.
 */

export const VALID_INSERT_MOTIONS = Object.freeze([
  "zoom-in",
  "zoom-out",
  "pan-left",
  "pan-right",
  "static",
]);

const OUTLINE_COLOR = "#1a1220";
const DEFAULT_MOTION = "zoom-in";
const DEFAULT_SFX_COLOR = "#ffd23f";
const DEFAULT_SFX_X_PCT = 50;
const DEFAULT_SFX_Y_PCT = 35;
const FADE_IN_DURATION = 0.08;
const SFX_POP_DURATION = 0.12;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v) {
  return clamp(Number.isFinite(Number(v)) ? Number(v) : 0, 0, 1);
}

function smoothstep(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function easeOutBack(x, c1 = 2.4) {
  const t = clamp01(x);
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function round4(v) {
  return +v.toFixed(4);
}

function normalizeMotion(raw) {
  if (typeof raw === "string") {
    const key = raw.trim().toLowerCase();
    if (VALID_INSERT_MOTIONS.includes(key)) return key;
  }
  return DEFAULT_MOTION;
}

function buildComicOutlineShadow(radius = 5, color = OUTLINE_COLOR) {
  const shadows = [];
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    shadows.push(
      `${+(Math.cos(angle) * radius).toFixed(2)}px ${+(Math.sin(angle) * radius).toFixed(2)}px 0 ${color}`,
    );
  }
  shadows.push(`0 6px 0 ${color}`, `0 10px 18px rgba(0, 0, 0, 0.45)`);
  return shadows.join(", ");
}

/**
 * Evaluate the full-screen SVG insert transform, opacity, and comic SFX popups
 * deterministically from `(shot, progress, t)`.
 *
 * @param {object|null|undefined} shot
 * @param {number} [progress=0] - Normalized shot progress in [0, 1].
 * @param {number} [t=0] - Elapsed time in seconds (reserved for deterministic parity).
 */
export function evaluateInsertSvgState(shot, progress = 0, t = 0) {
  const rawSrc = typeof shot?.insertSvg === "string" ? shot.insertSvg.trim() : "";
  if (!rawSrc) {
    return {
      active: false,
      insertSvg: "",
      motion: DEFAULT_MOTION,
      opacity: 0,
      scale: 1,
      txPct: 0,
      tyPct: 0,
      sfx: [],
    };
  }

  const p = clamp01(progress);
  const eased = smoothstep(p);
  const motion = normalizeMotion(shot?.insertMotion);
  const _time = Number.isFinite(Number(t)) ? Number(t) : 0;

  let scale = 1;
  let txPct = 0;
  let tyPct = 0;

  switch (motion) {
    case "zoom-in":
      scale = lerp(1.0, 1.09, eased);
      break;
    case "zoom-out":
      scale = lerp(1.09, 1.0, eased);
      break;
    case "pan-left":
      scale = 1.08;
      txPct = lerp(3, -3, eased);
      break;
    case "pan-right":
      scale = 1.08;
      txPct = lerp(-3, 3, eased);
      break;
    case "static":
    default:
      scale = 1;
      txPct = 0;
      tyPct = 0;
      break;
  }

  const opacity = p >= FADE_IN_DURATION ? 1 : smoothstep(p / FADE_IN_DURATION);

  const rawSfxList = Array.isArray(shot?.insertSfxText) ? shot.insertSfxText : [];
  const sfx = [];
  for (let i = 0; i < rawSfxList.length; i++) {
    const item = rawSfxList[i];
    if (!item || typeof item !== "object") continue;
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (!text) continue;

    const xRaw = Number(item.x);
    const yRaw = Number(item.y);
    const xPct = round4(Number.isFinite(xRaw) ? clamp(xRaw, 0, 100) : DEFAULT_SFX_X_PCT);
    const yPct = round4(Number.isFinite(yRaw) ? clamp(yRaw, 0, 100) : DEFAULT_SFX_Y_PCT);
    const at = clamp01(item.at ?? 0);
    const color =
      typeof item.color === "string" && item.color.trim()
        ? item.color.trim()
        : DEFAULT_SFX_COLOR;

    const visible = p >= at;
    let sfxScale = 0;
    if (visible) {
      const popP = clamp01((p - at) / SFX_POP_DURATION);
      sfxScale = popP >= 1 ? 1 : round4(Math.max(0, easeOutBack(popP, 2.6)));
    }

    sfx.push({
      visible,
      text,
      xPct,
      yPct,
      at: round4(at),
      color,
      scale: sfxScale,
    });
  }

  return {
    active: true,
    insertSvg: rawSrc,
    motion,
    opacity: round4(opacity),
    scale: round4(scale),
    txPct: round4(txPct),
    tyPct: round4(tyPct),
    t: _time,
    sfx,
  };
}

/**
 * Create a DOM overlay controller for full-screen SVG inserts with Ken Burns motion
 * and floating Thai comic SFX labels. Safe no-op in non-DOM environments.
 *
 * @param {HTMLElement|null|undefined} container
 * @param {{ zIndex?: number, fontSizePx?: number, bgColor?: string }} [opts={}]
 * @returns {{ update: (shot: any, progress: number, t: number, resolveUrlFn?: (path: string) => string) => void, destroy: () => void }}
 */
export function createInsertSvgOverlay(container, opts = {}) {
  if (typeof document === "undefined" || !container || typeof container.appendChild !== "function") {
    return {
      update() {},
      destroy() {},
    };
  }

  const zIndex = Number.isFinite(Number(opts.zIndex)) ? Number(opts.zIndex) : 45;
  const fontSizePx = Number.isFinite(Number(opts.fontSizePx)) ? Number(opts.fontSizePx) : 78;
  const bgColor = typeof opts.bgColor === "string" && opts.bgColor.trim() ? opts.bgColor.trim() : "#090b10";
  const outlineShadow = buildComicOutlineShadow(5, OUTLINE_COLOR);

  const root = document.createElement("div");
  root.className = "insert-svg-overlay";
  Object.assign(root.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    overflow: "hidden",
    pointerEvents: "none",
    display: "none",
    zIndex: String(zIndex),
    backgroundColor: bgColor,
    opacity: "0",
  });

  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  Object.assign(img.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
    transformOrigin: "50% 50%",
    willChange: "transform",
    userSelect: "none",
  });

  const sfxLayer = document.createElement("div");
  sfxLayer.className = "insert-svg-sfx-layer";
  Object.assign(sfxLayer.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    overflow: "hidden",
  });

  root.appendChild(img);
  root.appendChild(sfxLayer);
  container.appendChild(root);

  let currentSrc = "";
  let sfxNodes = [];
  let destroyed = false;

  function ensureSfxPool(count) {
    while (sfxNodes.length < count) {
      const el = document.createElement("div");
      el.className = "insert-svg-sfx-label";
      Object.assign(el.style, {
        position: "absolute",
        transformOrigin: "50% 50%",
        whiteSpace: "nowrap",
        fontFamily: 'Kanit, "Noto Sans Thai", sans-serif',
        fontWeight: "900",
        fontSize: `${fontSizePx}px`,
        lineHeight: "1.05",
        letterSpacing: "0.02em",
        WebkitTextStroke: `4px ${OUTLINE_COLOR}`,
        paintOrder: "stroke fill",
        textShadow: outlineShadow,
        willChange: "transform",
        display: "none",
      });
      sfxLayer.appendChild(el);
      sfxNodes.push(el);
    }
  }

  function update(shot, progress = 0, t = 0, resolveUrlFn) {
    if (destroyed) return;
    const state = evaluateInsertSvgState(shot, progress, t);
    if (!state.active) {
      root.style.display = "none";
      root.style.opacity = "0";
      return;
    }

    const resolvedSrc =
      typeof resolveUrlFn === "function" ? resolveUrlFn(state.insertSvg) : state.insertSvg;
    if (resolvedSrc !== currentSrc) {
      currentSrc = resolvedSrc;
      img.src = resolvedSrc;
    }

    root.style.display = "block";
    root.style.opacity = String(state.opacity);
    img.style.transform = `translate(${state.txPct}%, ${state.tyPct}%) scale(${state.scale})`;

    ensureSfxPool(state.sfx.length);
    for (let i = 0; i < sfxNodes.length; i++) {
      const node = sfxNodes[i];
      const item = state.sfx[i];
      if (!item || !item.visible) {
        node.style.display = "none";
        continue;
      }
      node.style.display = "block";
      node.textContent = item.text;
      node.style.left = `${item.xPct}%`;
      node.style.top = `${item.yPct}%`;
      node.style.color = item.color;
      node.style.transform = `translate(-50%, -50%) scale(${item.scale})`;
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    sfxNodes = [];
    currentSrc = "";
    if (root.parentNode) {
      root.parentNode.removeChild(root);
    }
  }

  return { update, destroy };
}
