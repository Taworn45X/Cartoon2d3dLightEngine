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

export const VALID_SVG_ANIM_PROPS = Object.freeze([
  "opacity",
  "x",
  "y",
  "scale",
  "rotate",
  "fill",
]);

export const VALID_SVG_ANIM_EASINGS = Object.freeze([
  "linear",
  "smooth",
  "step",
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

function normalizeAnimEasing(raw) {
  if (typeof raw === "string") {
    const key = raw.trim().toLowerCase();
    if (VALID_SVG_ANIM_EASINGS.includes(key)) return key;
  }
  return "linear";
}

function normalizeAnimKeyframes(rawKeyframes, prop) {
  if (!Array.isArray(rawKeyframes) || rawKeyframes.length === 0) return [];
  const isStringProp = prop === "fill";
  const result = [];
  for (let i = 0; i < rawKeyframes.length; i++) {
    const kf = rawKeyframes[i];
    if (!kf || typeof kf !== "object") continue;
    const atNum = Number(kf.at);
    if (!Number.isFinite(atNum)) continue;
    const at = clamp01(atNum);
    if (isStringProp) {
      if (typeof kf.value !== "string" || !kf.value.trim()) continue;
      result.push({ at, value: kf.value.trim() });
    } else {
      const val = Number(kf.value);
      if (!Number.isFinite(val)) continue;
      result.push({ at, value: val });
    }
  }
  result.sort((a, b) => a.at - b.at);
  return result;
}

function interpolateKeyframeValue(prev, next, p, easing, isStringProp) {
  if (isStringProp || easing === "step" || next.at <= prev.at) {
    return p >= next.at ? next.value : prev.value;
  }
  const localT = clamp01((p - prev.at) / (next.at - prev.at));
  const eased = easing === "smooth" ? smoothstep(localT) : localT;
  return round4(lerp(prev.value, next.value, eased));
}

/**
 * Evaluate declarative SVG layer keyframe animations deterministically.
 *
 * Each track has `{ target: "#id", prop, easing?, keyframes: [{ at: 0..1, value }] }`.
 * Numeric props (`opacity`, `x`, `y`, `scale`, `rotate`) support `linear`, `smooth`
 * (smoothstep), and `step`. String props (`fill`) always use step transitions.
 *
 * @param {Array<object>|null|undefined} svgAnim
 * @param {number} [progress=0] - Normalized shot progress in [0, 1].
 * @returns {Array<{ target: string, prop: string, value: number|string }>}
 */
export function evaluateSvgAnim(svgAnim, progress = 0) {
  if (!Array.isArray(svgAnim) || svgAnim.length === 0) return [];
  const p = clamp01(progress);
  const out = [];

  for (let i = 0; i < svgAnim.length; i++) {
    const track = svgAnim[i];
    if (!track || typeof track !== "object") continue;

    const target = typeof track.target === "string" ? track.target.trim() : "";
    if (!target.startsWith("#") || target.length < 2) continue;

    const prop = typeof track.prop === "string" ? track.prop.trim().toLowerCase() : "";
    if (!VALID_SVG_ANIM_PROPS.includes(prop)) continue;

    const easing = normalizeAnimEasing(track.easing);
    const keyframes = normalizeAnimKeyframes(track.keyframes, prop);
    if (keyframes.length === 0) continue;

    const isStringProp = prop === "fill";
    let value;
    if (p <= keyframes[0].at) {
      value = keyframes[0].value;
    } else if (p >= keyframes[keyframes.length - 1].at) {
      value = keyframes[keyframes.length - 1].value;
    } else {
      value = keyframes[keyframes.length - 1].value;
      for (let j = 0; j < keyframes.length - 1; j++) {
        const prev = keyframes[j];
        const next = keyframes[j + 1];
        if (p >= prev.at && p <= next.at) {
          value = interpolateKeyframeValue(prev, next, p, easing, isStringProp);
          break;
        }
      }
    }

    if (prop === "opacity" && typeof value === "number") {
      value = round4(clamp01(value));
    } else if (typeof value === "number") {
      value = round4(value);
    }

    out.push({ target, prop, value });
  }

  return out;
}

function sanitizeSvgNode(svgEl) {
  const forbiddenTags = new Set(["script", "foreignobject"]);
  const toRemove = [];
  const all = svgEl.querySelectorAll("*");
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (forbiddenTags.has(el.tagName.toLowerCase())) {
      toRemove.push(el);
    }
  }
  for (let i = 0; i < toRemove.length; i++) {
    toRemove[i].parentNode?.removeChild(toRemove[i]);
  }

  const cleanAttrs = (el) => {
    const attrs = el.attributes;
    if (!attrs) return;
    const removeNames = [];
    for (let i = 0; i < attrs.length; i++) {
      const attr = attrs[i];
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) {
        removeNames.push(attr.name);
        continue;
      }
      if (name === "href" || name === "xlink:href") {
        const compactVal = String(attr.value || "").replace(/[\s\u0000-\u001f]+/g, "").toLowerCase();
        if (compactVal.startsWith("javascript:") || compactVal.startsWith("data:text/html")) {
          removeNames.push(attr.name);
        }
      }
    }
    for (let i = 0; i < removeNames.length; i++) {
      el.removeAttribute(removeNames[i]);
    }
  };

  cleanAttrs(svgEl);
  const remaining = svgEl.querySelectorAll("*");
  for (let i = 0; i < remaining.length; i++) {
    cleanAttrs(remaining[i]);
  }
}

function parseSanitizedSvgElement(rawSvgText) {
  if (typeof rawSvgText !== "string" || !rawSvgText.trim() || typeof DOMParser === "undefined") {
    return null;
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) return null;
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") return null;
  sanitizeSvgNode(root);
  return document.importNode(root, true);
}

function findSvgTargetElement(svgEl, targetSelector) {
  if (!svgEl || typeof targetSelector !== "string" || !targetSelector.startsWith("#")) return null;
  const id = targetSelector.slice(1);
  if (!id) return null;
  if (typeof svgEl.getElementById === "function") {
    const byId = svgEl.getElementById(id);
    if (byId) return byId;
  }
  const escaped = id.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return svgEl.querySelector(`[id="${escaped}"]`);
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

  const inlineHost = document.createElement("div");
  inlineHost.className = "insert-svg-inline-host";
  Object.assign(inlineHost.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    display: "none",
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
  root.appendChild(inlineHost);
  root.appendChild(sfxLayer);
  container.appendChild(root);

  let currentSrc = "";
  let sfxNodes = [];
  let destroyed = false;
  let activeInlineSrc = "";
  let activeSvgEl = null;
  let originalStyles = new Map();
  const svgTextCache = new Map();
  const svgFetchInFlight = new Map();

  function clearInlineSvg() {
    activeInlineSrc = "";
    activeSvgEl = null;
    originalStyles = new Map();
    inlineHost.style.display = "none";
    while (inlineHost.firstChild) {
      inlineHost.removeChild(inlineHost.firstChild);
    }
  }

  function mountInlineSvg(src, rawText) {
    const svgEl = parseSanitizedSvgElement(rawText);
    if (!svgEl) return false;
    clearInlineSvg();
    svgEl.style.width = "100%";
    svgEl.style.height = "100%";
    svgEl.style.display = "block";
    if (!svgEl.getAttribute("preserveAspectRatio")) {
      svgEl.setAttribute("preserveAspectRatio", "xMidYMid slice");
    }
    inlineHost.appendChild(svgEl);
    activeSvgEl = svgEl;
    activeInlineSrc = src;
    return true;
  }

  function ensureInlineSvgLoaded(src) {
    if (activeInlineSrc === src && activeSvgEl) return true;
    if (svgTextCache.has(src)) {
      return mountInlineSvg(src, svgTextCache.get(src));
    }
    if (!svgFetchInFlight.has(src) && typeof fetch === "function") {
      const promise = fetch(src)
        .then((res) => (res.ok ? res.text() : null))
        .then((text) => {
          svgFetchInFlight.delete(src);
          if (typeof text !== "string" || !text.trim()) return;
          svgTextCache.set(src, text);
          if (destroyed || currentSrc !== src) return;
          mountInlineSvg(src, text);
        })
        .catch(() => {
          svgFetchInFlight.delete(src);
        });
      svgFetchInFlight.set(src, promise);
    }
    return false;
  }

  function resetTouchedElements() {
    for (const [el, saved] of originalStyles.entries()) {
      el.style.opacity = saved.opacity;
      el.style.transform = saved.transform;
      el.style.transformBox = saved.transformBox;
      el.style.transformOrigin = saved.transformOrigin;
      el.style.fill = saved.fill;
      if (saved.fillAttr === null) {
        el.removeAttribute("fill");
      } else {
        el.setAttribute("fill", saved.fillAttr);
      }
    }
  }

  function applySvgAnim(svgAnim, progress) {
    if (!activeSvgEl) return;
    resetTouchedElements();
    const evaluated = evaluateSvgAnim(svgAnim, progress);
    if (evaluated.length === 0) return;

    const grouped = new Map();
    for (let i = 0; i < evaluated.length; i++) {
      const { target, prop, value } = evaluated[i];
      let bucket = grouped.get(target);
      if (!bucket) {
        bucket = { hasTransform: false, x: 0, y: 0, scale: 1, rotate: 0 };
        grouped.set(target, bucket);
      }
      if (prop === "x" || prop === "y" || prop === "scale" || prop === "rotate") {
        bucket.hasTransform = true;
        bucket[prop] = value;
      } else {
        bucket[prop] = value;
      }
    }

    for (const [target, props] of grouped.entries()) {
      const el = findSvgTargetElement(activeSvgEl, target);
      if (!el) continue;
      if (!originalStyles.has(el)) {
        originalStyles.set(el, {
          opacity: el.style.opacity,
          transform: el.style.transform,
          transformBox: el.style.transformBox,
          transformOrigin: el.style.transformOrigin,
          fill: el.style.fill,
          fillAttr: el.getAttribute("fill"),
        });
      }
      if (props.opacity !== undefined) {
        el.style.opacity = String(props.opacity);
      }
      if (props.fill !== undefined) {
        el.style.fill = String(props.fill);
        el.setAttribute("fill", String(props.fill));
      }
      if (props.hasTransform) {
        const parts = [];
        if (props.x !== 0 || props.y !== 0) {
          parts.push(`translate(${props.x}px, ${props.y}px)`);
        }
        if (props.scale !== 1) {
          parts.push(`scale(${props.scale})`);
        }
        if (props.rotate !== 0) {
          parts.push(`rotate(${props.rotate}deg)`);
        }
        el.style.transformBox = "fill-box";
        el.style.transformOrigin = "center";
        el.style.transform = parts.join(" ");
      }
    }
  }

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

    const transformStr = `translate(${state.txPct}%, ${state.tyPct}%) scale(${state.scale})`;
    const hasSvgAnim = Array.isArray(shot?.svgAnim) && shot.svgAnim.length > 0;
    const inlineReady = hasSvgAnim && ensureInlineSvgLoaded(resolvedSrc);

    root.style.display = "block";
    root.style.opacity = String(state.opacity);
    if (inlineReady) {
      img.style.display = "none";
      inlineHost.style.display = "block";
      inlineHost.style.transform = transformStr;
      applySvgAnim(shot.svgAnim, progress);
    } else {
      inlineHost.style.display = "none";
      img.style.display = "block";
      img.style.transform = transformStr;
    }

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
    clearInlineSvg();
    svgTextCache.clear();
    svgFetchInFlight.clear();
    if (root.parentNode) {
      root.parentNode.removeChild(root);
    }
  }

  return { update, destroy };
}
