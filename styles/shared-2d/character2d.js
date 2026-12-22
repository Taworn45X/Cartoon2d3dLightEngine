/**
 * Shared 2D Cel-Shaded Cartoon Character Renderer for `2d-sketch` and `2d-atmos`.
 * Consumes the exact same resolved `look` object from `core/assets/catalog-resolver.mjs`
 * as 3D (`body`, `face`, `hair`, `outfit`, `accessories`) plus poses, actions, and hand items.
 *
 * Origin: (x, y) = bottom-center between the feet in canvas coordinates.
 * Base height at scale=1.0, body.height=1.0 is ~430px (ideal for 1080x1920 9:16 framing).
 */

import { getRunMotion, getRunStep, getShockStretch, isRunAction } from "../shared-motion.js";
import { constrainArmTarget } from "../2din3dland/interaction-contact.js";

const BUILD_PROFILES = Object.freeze({
  slim: { torsoW: 92, limbW: 26, legW: 30 },
  regular: { torsoW: 108, limbW: 30, legW: 34 },
  broad: { torsoW: 136, limbW: 36, legW: 40 },
  stout: { torsoW: 132, limbW: 34, legW: 38 },
  kid: { torsoW: 88, limbW: 24, legW: 28 },
});

const LONG_SLEEVE_TOPS = new Set(["hoodie", "jacket", "lab_coat", "chef_coat", "cardigan", "trench"]);
const COAT_FLAP_TOPS = new Set(["jacket", "trench", "lab_coat", "cardigan"]);

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
}

function drawPill(ctx, x1, y1, x2, y2, width, fill, stroke = "#1c1917", lw = 5) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width + lw * 2;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function resolveRimColor(styleMode, rimColor, mood) {
  if (rimColor) return rimColor;
  if (styleMode === "2d-atmos") {
    if (mood === "horror" || mood === "dread") return "#ef4444";
    if (mood === "neon") return "#e879f9";
    if (mood === "warm" || mood === "candle") return "#fbbf24";
    return "#7dd3fc";
  }
  if (mood === "warm" || mood === "sunset") return "rgba(255, 248, 225, 0.72)";
  if (mood === "horror" || mood === "dread") return "rgba(226, 232, 240, 0.62)";
  return "rgba(255, 255, 255, 0.68)";
}

function darkenHexColor(color, amount = 0.2) {
  if (typeof color !== "string" || !color.startsWith("#")) return color;
  let hex = color.slice(1);
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  if (hex.length !== 6) return color;
  const num = Number.parseInt(hex, 16);
  if (!Number.isFinite(num)) return color;
  const f = Math.max(0, Math.min(1, 1 - amount));
  const r = Math.round(((num >> 16) & 0xff) * f);
  const g = Math.round(((num >> 8) & 0xff) * f);
  const b = Math.round((num & 0xff) * f);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

const DARK_INK_MOODS = new Set(["horror", "dread", "tense", "hollow", "neon", "night", "noir", "noir_rim", "moonlight"]);

function isDarkHexSurface(color) {
  if (typeof color !== "string" || !color.startsWith("#")) return false;
  let hex = color.slice(1);
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  if (hex.length !== 6) return false;
  const num = Number.parseInt(hex, 16);
  if (!Number.isFinite(num)) return false;
  const r = ((num >> 16) & 0xff) / 255;
  const g = ((num >> 8) & 0xff) / 255;
  const b = (num & 0xff) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.16;
}

/**
 * Resolve warm deep-plum ink palette, optional outer `inkRing` contrast halo,
 * and 3-tier variable-width line hierarchy scaled by `clamp(inkScale ?? 1, 0.75, 1.35)`.
 */
export function resolveInkStyle({ styleMode = "2d-sketch", faceStyle = null, mood = "calm", inkScale = 1 } = {}) {
  const rawScale = inkScale === null || inkScale === undefined ? 1 : Number(inkScale);
  const inkW = Number.isFinite(rawScale) ? Math.max(0.75, Math.min(1.35, rawScale)) : 1;
  const isDarkMood = styleMode === "2d-atmos" || DARK_INK_MOODS.has(mood);
  const stroke = isDarkMood ? "#140d1c" : "#24142b";
  const inkRing = isDarkMood ? "rgba(20, 13, 28, 0.28)" : "rgba(36, 20, 43, 0.28)";
  const darkRim = isDarkMood ? "rgba(180, 152, 224, 0.26)" : "rgba(196, 168, 224, 0.34)";
  const isBeanFace = faceStyle === "bean";
  return {
    stroke,
    inkRing,
    darkRim,
    inkW,
    isDarkMood,
    isBean: isBeanFace,
    outerW: (isBeanFace ? 7.0 : 5.8) * inkW,
    secondaryW: 3.8 * inkW,
    detailW: (isBeanFace ? 2.9 : 3.0) * inkW,
    foldW: 2.4 * inkW,
    noseW: 3.2 * inkW,
    browW: 3.0 * inkW,
    lashW: 3.6 * inkW,
    ringW: (isBeanFace ? 7.0 : 5.8) * inkW + 2.6 * inkW,
  };
}

function drawInkRingHalo(ctx, inkRing, lineWidth) {
  if (!inkRing) return;
  ctx.save();
  ctx.strokeStyle = inkRing;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function resolveExpression(pose, action, opts, face) {
  if (opts.expression) return opts.expression;
  if (face?.expression) return face.expression;
  if (pose === "cheering" || pose === "waving" || pose === "hold_hands" || action === "hold_hands") return "happy";
  if (pose === "sad") return "sad";
  if (
    pose === "angry" ||
    pose === "punch_flurry" ||
    action === "punch_flurry" ||
    action === "throw_at" ||
    action === "splash_throw" ||
    action === "sword_clash" ||
    action === "staff_strike" ||
    action === "shove"
  ) {
    return "angry";
  }
  if (
    pose === "shocked" ||
    action === "shocked" ||
    action === "drop_spill" ||
    pose === "knockback" ||
    action === "knockback" ||
    pose === "fall_down" ||
    action === "fall_down" ||
    pose === "pushed" ||
    action === "pushed" ||
    pose === "hit_launch" ||
    action === "hit_launch" ||
    (!opts.expression && opts.hitReact?.amount > 0.08)
  ) {
    return "surprised";
  }
  if (pose === "ride_moto" || action === "ride_moto" || pose === "drive_car" || action === "drive_car") return "smug";
  if (pose === "scared" || action === "scared" || pose === "dragged" || action === "dragged") return "scared";
  if (pose === "thinking" || action === "look_at") return "curious";
  if (
    pose === "serious" ||
    pose === "sneak" ||
    action === "sneak" ||
    action === "open_door" ||
    action === "cast_spell" ||
    pose === "lift_heavy" ||
    action === "lift_heavy" ||
    action === "drag_actor"
  ) {
    return "serious";
  }
  if (pose === "smug") return "smug";
  if (pose === "tired" || pose === "zombie_walk" || action === "zombie_walk") return "tired";
  if (face?.mouth === "open") return "surprised";
  return "neutral";
}

/**
 * Four-phase cartoon impact curve:
 * anticipation (0..0.28) -> held wind-up (0.28..0.46) -> fast snap strike (0.46..0.58) -> settle (0.58..1.0).
 */
function computeSnapStrikeCurve(ap) {
  const u = Math.max(0, Math.min(1, Number(ap) || 0));
  if (u < 0.28) {
    const t = u / 0.28;
    return { wind: 1 - (1 - t) * (1 - t), strike: 0, settle: 0 };
  }
  if (u < 0.46) {
    return { wind: 1, strike: 0, settle: 0 };
  }
  if (u < 0.58) {
    const t = (u - 0.46) / 0.12;
    return { wind: 1, strike: 1 - Math.pow(1 - t, 2.5), settle: 0 };
  }
  const t = (u - 0.58) / 0.42;
  return { wind: 1, strike: 1, settle: t * t * (3 - 2 * t) };
}

/**
 * Solve 2-bone 2D IK for an elbow or knee joint between root (shX, shY) and target (handX, handY).
 * `bendDir` (+1 or -1) selects which perpendicular side of the root->target chord the joint bends toward.
 */
export function computeElbow2D(shX, shY, handX, handY, bendDir = 1, upperLen = 54, lowerLen = 52) {
  const dx = handX - shX;
  const dy = handY - shY;
  const rawDist = Math.hypot(dx, dy);
  const dir = bendDir < 0 ? -1 : 1;
  const minDist = Math.max(8, Math.abs(upperLen - lowerLen) + 1);
  const maxDist = Math.max(minDist + 0.5, upperLen + lowerLen - 0.5);

  if (rawDist < 1e-4) {
    return [shX + dir * upperLen * 0.5, shY + upperLen * 0.866];
  }

  const ux = dx / rawDist;
  const uy = dy / rawDist;
  const px = -uy * dir;
  const py = ux * dir;

  const d = Math.max(minDist, Math.min(maxDist, rawDist));
  const cosA = Math.max(-1, Math.min(1, (upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  return [
    shX + ux * (upperLen * cosA) + px * (upperLen * sinA),
    shY + uy * (upperLen * cosA) + py * (upperLen * sinA),
  ];
}

function drawPolylineLimbCel(ctx, points, width, fill, stroke, rim, shadowAlpha = 0.18, opts = {}) {
  if (!points || points.length < 2) return;
  const lw = opts.lw ?? 5;
  const strokePass = opts.strokePass !== false;
  const fillPass = opts.fillPass !== false;
  const startCap = opts.startCap || "round";
  const inkRing = opts.inkRing || null;
  const ringPad = opts.ringPad ?? 2.6;
  const foldW = opts.foldW ?? 2.6;
  const darkRim = opts.darkRim || null;

  ctx.save();
  ctx.lineJoin = "round";

  const tracePath = () => {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i][0], points[i][1]);
    }
  };

  if (strokePass) {
    if (inkRing) {
      ctx.lineCap = startCap;
      tracePath();
      ctx.strokeStyle = inkRing;
      ctx.lineWidth = width + lw * 2 + ringPad;
      ctx.stroke();
      if (startCap === "butt") {
        const end = points[points.length - 1];
        ctx.fillStyle = inkRing;
        ctx.beginPath();
        ctx.arc(end[0], end[1], width / 2 + lw + ringPad * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.lineCap = startCap;
    tracePath();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width + lw * 2;
    ctx.stroke();
    if (startCap === "butt") {
      const end = points[points.length - 1];
      ctx.fillStyle = stroke;
      ctx.beginPath();
      ctx.arc(end[0], end[1], width / 2 + lw, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (fillPass) {
    ctx.lineCap = "round";
    tracePath();
    ctx.strokeStyle = fill;
    ctx.lineWidth = width;
    ctx.stroke();

    const segNormals = [];
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i + 1][0] - points[i][0];
      const dy = points[i + 1][1] - points[i][1];
      const len = Math.hypot(dx, dy) || 1;
      let nx = -dy / len;
      let ny = dx / len;
      let flip = nx + ny < 0 ? -1 : 1;
      if (i > 0 && Math.abs(nx + ny) < 0.25) {
        const prev = segNormals[i - 1];
        if (nx * flip * prev[0] + ny * flip * prev[1] < 0) flip *= -1;
      }
      segNormals.push([nx * flip, ny * flip]);
    }

    const vertNormals = [];
    for (let i = 0; i < points.length; i++) {
      if (i === 0) {
        vertNormals.push(segNormals[0]);
      } else if (i === points.length - 1) {
        vertNormals.push(segNormals[segNormals.length - 1]);
      } else {
        const a = segNormals[i - 1];
        const b = segNormals[i];
        const mx = a[0] + b[0];
        const my = a[1] + b[1];
        const mlen = Math.hypot(mx, my);
        vertNormals.push(mlen > 0.25 ? [mx / mlen, my / mlen] : a);
      }
    }

    const off = width * 0.22;
    ctx.beginPath();
    ctx.moveTo(points[0][0] + vertNormals[0][0] * off, points[0][1] + vertNormals[0][1] * off);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i][0] + vertNormals[i][0] * off, points[i][1] + vertNormals[i][1] * off);
    }
    ctx.strokeStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
    ctx.lineWidth = width * 0.34;
    ctx.stroke();

    const activeRim = rim || (darkRim && isDarkHexSurface(fill) ? darkRim : null);
    if (activeRim) {
      const roff = width * 0.36;
      ctx.beginPath();
      ctx.moveTo(points[0][0] - vertNormals[0][0] * roff, points[0][1] - vertNormals[0][1] * roff);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i][0] - vertNormals[i][0] * roff, points[i][1] - vertNormals[i][1] * roff);
      }
      ctx.strokeStyle = activeRim;
      ctx.lineWidth = foldW;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawLimbCel(ctx, x1, y1, x2, y2, width, fill, stroke, rim, shadowAlpha = 0.18) {
  drawPolylineLimbCel(ctx, [[x1, y1], [x2, y2]], width, fill, stroke, rim, shadowAlpha);
}

function drawArmSleeveAndCuff(ctx, shX, shY, elX, elY, handX, handY, limbW, torsoW, shoulderY, top, longSleeve, isBackView, styleMode, stroke, rim, shadowAlpha = 0.18, armFill = null, darkenAmount = 0, isSilhouette = isBackView && styleMode === "2d-atmos", isSideView = false, styleOpts = {}) {
  const { ink = null, isBean = false } = styleOpts;
  const inkRing = ink?.useInkRing ? ink.inkRing : null;
  const ringPad = 2.4 * (ink?.inkW ?? 1);
  const darkRim = !isSilhouette ? ink?.darkRim : null;
  const foldW = ink ? ink.foldW : 2.4;
  const secW = ink ? ink.secondaryW : 4.5;
  const outerShoulderW = ink ? ink.outerW : 4.5;
  const sideSign = shX < 0 ? -1 : 1;
  const baseTopColor = isSilhouette ? "#0f172a" : (top.color || "#3b82f6");
  const baseAccentColor = isSilhouette ? "#1e293b" : (top.accent || "#f8fafc");
  const topColor = darkenAmount > 0 ? darkenHexColor(baseTopColor, darkenAmount) : baseTopColor;
  const accentColor = darkenAmount > 0 ? darkenHexColor(baseAccentColor, darkenAmount) : baseAccentColor;

  const udx = elX - shX;
  const udy = elY - shY;
  const upperLen = Math.hypot(udx, udy) || 1;
  const ux = udx / upperLen;
  const uy = udy / upperLen;

  // Pick outer-top vs inner-armpit normal so shoulder contour connects without twisting
  let topDir = sideSign < 0 ? [-uy, ux] : [uy, -ux];
  if (ux * sideSign < -0.5) {
    topDir = ux > 0 ? [uy, -ux] : [-uy, ux];
  }
  const pitDir = [-topDir[0], -topDir[1]];

  const topAnchor = [sideSign * (torsoW / 2 - 13), shoulderY - 6];
  const pitAnchor = [sideSign * (torsoW / 2 - 3), shoulderY + 25];

  const computeBridgeGeometry = (endPt, halfW) => {
    const outPt = [endPt[0] + topDir[0] * halfW, endPt[1] + topDir[1] * halfW];
    const pitPt = [endPt[0] + pitDir[0] * halfW, endPt[1] + pitDir[1] * halfW];
    // Swap shoulder anchors if the bridge edges cross in an X (e.g. steep upward/inward reach)
    let tAnchor = topAnchor;
    let pAnchor = pitAnchor;
    const cross2 = (ax, ay, bx, by) => ax * by - ay * bx;
    const opx = outPt[0] - tAnchor[0];
    const opy = outPt[1] - tAnchor[1];
    const ppx = pitPt[0] - pAnchor[0];
    const ppy = pitPt[1] - pAnchor[1];
    const d1 = cross2(opx, opy, pAnchor[0] - tAnchor[0], pAnchor[1] - tAnchor[1]);
    const d2 = cross2(opx, opy, pitPt[0] - tAnchor[0], pitPt[1] - tAnchor[1]);
    const d3 = cross2(ppx, ppy, tAnchor[0] - pAnchor[0], tAnchor[1] - pAnchor[1]);
    const d4 = cross2(ppx, ppy, outPt[0] - pAnchor[0], outPt[1] - pAnchor[1]);
    if (d1 * d2 < 0 && d3 * d4 < 0) {
      [tAnchor, pAnchor] = [pAnchor, tAnchor];
    }
    const tx = outPt[0] - tAnchor[0];
    const ty = outPt[1] - tAnchor[1];
    const tlen = Math.hypot(tx, ty) || 1;
    let nx = -ty / tlen;
    let ny = tx / tlen;
    if (nx * topDir[0] + ny * topDir[1] < 0) {
      nx = -nx;
      ny = -ny;
    }
    const bulge = Math.min(12, tlen * 0.24);
    const ctrlTop = [
      (tAnchor[0] + outPt[0]) / 2 + nx * bulge,
      (tAnchor[1] + outPt[1]) / 2 + ny * bulge,
    ];
    return { outPt, pitPt, ctrlTop, topAnchor: tAnchor, pitAnchor: pAnchor };
  };

  const traceBridgeClosed = ({ outPt, pitPt, ctrlTop, topAnchor: tAnchor, pitAnchor: pAnchor }) => {
    ctx.beginPath();
    ctx.moveTo(tAnchor[0], tAnchor[1]);
    ctx.quadraticCurveTo(ctrlTop[0], ctrlTop[1], outPt[0], outPt[1]);
    ctx.lineTo(pitPt[0], pitPt[1]);
    ctx.lineTo(pAnchor[0], pAnchor[1]);
    ctx.closePath();
  };

  const shadeShoulderBridge = (geo) => {
    ctx.save();
    traceBridgeClosed(geo);
    ctx.clip();
    if (sideSign < 0) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(geo.topAnchor[0], geo.topAnchor[1]);
      ctx.quadraticCurveTo(geo.ctrlTop[0], geo.ctrlTop[1], geo.outPt[0], geo.outPt[1]);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
      ctx.fillRect(torsoW * 0.16, shoulderY - 30, torsoW, 90);
    }
    ctx.strokeStyle = `rgba(15, 23, 42, ${shadowAlpha * 0.7})`;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(geo.pitAnchor[0], geo.pitAnchor[1]);
    ctx.lineTo(geo.pitPt[0], geo.pitPt[1]);
    ctx.stroke();
    ctx.restore();
  };

  const drawArmpitCrease = () => {
    if (isBean) return;
    ctx.save();
    ctx.strokeStyle = "rgba(15, 23, 42, 0.34)";
    ctx.lineWidth = foldW;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pitAnchor[0], pitAnchor[1]);
    ctx.lineTo(pitAnchor[0] - sideSign * 6, pitAnchor[1] - 5);
    ctx.stroke();
    ctx.restore();
  };

  if (longSleeve) {
    const fdx = handX - elX;
    const fdy = handY - elY;
    const fLen = Math.hypot(fdx, fdy) || 1;
    const wristDist = Math.max(8, fLen - limbW * 0.48);
    const wrist = [elX + (fdx / fLen) * wristDist, elY + (fdy / fLen) * wristDist];
    const sleeveW = limbW * 1.08;
    const lw = secW;

    if (isSideView) {
      drawPolylineLimbCel(ctx, [[shX, shY], [elX, elY], wrist], sleeveW, topColor, stroke, rim, shadowAlpha, {
        lw,
        inkRing,
        ringPad,
        foldW,
        darkRim,
      });
    } else {
      const bridgeDist = Math.min(uy < -0.35 ? 20 : 14, upperLen * (uy < -0.35 ? 0.4 : 0.28));
      const bridgeEnd = [shX + ux * bridgeDist, shY + uy * bridgeDist];
      const geo = computeBridgeGeometry(bridgeEnd, sleeveW * 0.5);

      // 1. Seamless bent sleeve outer stroke (butt start at bridgeEnd avoids an inner shoulder seam)
      drawPolylineLimbCel(ctx, [bridgeEnd, [elX, elY], wrist], sleeveW, topColor, stroke, rim, shadowAlpha, {
        lw,
        startCap: "butt",
        strokePass: true,
        fillPass: false,
        inkRing,
        ringPad,
      });

      // 2. Open-back shoulder bridge outer contour (top shoulder curve + armpit line only)
      ctx.save();
      if (inkRing) {
        ctx.strokeStyle = inkRing;
        ctx.lineWidth = outerShoulderW * 2 + ringPad;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(geo.topAnchor[0], geo.topAnchor[1]);
        ctx.quadraticCurveTo(geo.ctrlTop[0], geo.ctrlTop[1], geo.outPt[0], geo.outPt[1]);
        ctx.stroke();
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = outerShoulderW * 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(geo.topAnchor[0], geo.topAnchor[1]);
      ctx.quadraticCurveTo(geo.ctrlTop[0], geo.ctrlTop[1], geo.outPt[0], geo.outPt[1]);
      ctx.stroke();
      ctx.lineWidth = lw * 2;
      ctx.beginPath();
      ctx.moveTo(geo.pitAnchor[0], geo.pitAnchor[1]);
      ctx.lineTo(geo.pitPt[0], geo.pitPt[1]);
      ctx.stroke();

      // 3. Bridge fill covers inner stroke halves, then continuous bent sleeve fill + cel-shading
      ctx.fillStyle = topColor;
      traceBridgeClosed(geo);
      ctx.fill();
      ctx.restore();

      drawPolylineLimbCel(ctx, [bridgeEnd, [elX, elY], wrist], sleeveW, topColor, stroke, rim, shadowAlpha, {
        lw,
        strokePass: false,
        fillPass: true,
        foldW,
        darkRim,
      });
      shadeShoulderBridge(geo);

      const bridgeRim = rim || (darkRim && isDarkHexSurface(topColor) ? darkRim : null);
      if (bridgeRim) {
        ctx.save();
        ctx.strokeStyle = bridgeRim;
        ctx.lineWidth = foldW;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(geo.topAnchor[0], geo.topAnchor[1]);
        ctx.quadraticCurveTo(geo.ctrlTop[0], geo.ctrlTop[1], geo.outPt[0], geo.outPt[1]);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Subtle elbow fabric fold on the inner bend when bent (suppressed in clean bean mode)
    const bendDot = ux * (fdx / fLen) + uy * (fdy / fLen);
    if (!isBean && bendDot < 0.92) {
      const ix = (shX + handX) * 0.5 - elX;
      const iy = (shY + handY) * 0.5 - elY;
      const ilen = Math.hypot(ix, iy) || 1;
      const fx = elX + (ix / ilen) * (sleeveW * 0.14);
      const fy = elY + (iy / ilen) * (sleeveW * 0.14);
      const tx = -iy / ilen;
      const ty = ix / ilen;
      ctx.save();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.26)";
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fx - tx * 6, fy - ty * 6);
      ctx.quadraticCurveTo(elX + (ix / ilen) * (sleeveW * 0.04), elY + (iy / ilen) * (sleeveW * 0.04), fx + tx * 6, fy + ty * 6);
      ctx.stroke();
      ctx.restore();
    }

    if (!isSideView) drawArmpitCrease();

    // Wrist cuff oriented along forearm angle
    const foreAng = Math.atan2(fdy, fdx);
    ctx.save();
    ctx.translate(wrist[0], wrist[1]);
    ctx.rotate(foreAng);
    ctx.fillStyle = accentColor === topColor ? "rgba(15, 23, 42, 0.28)" : accentColor;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = ink ? ink.secondaryW : 3.5;
    roundRect(ctx, -7, -limbW * 0.58, 14, limbW * 1.16, isBean ? 5.5 : 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else {
    const sleeveLen = Math.min(34, upperLen * 0.6);
    const skinStartDist = Math.max(8, sleeveLen - 8);
    const skinStart = [shX + ux * skinStartDist, shY + uy * skinStartDist];
    if (armFill) {
      drawPolylineLimbCel(ctx, [skinStart, [elX, elY], [handX, handY]], limbW, armFill, stroke, rim, shadowAlpha, {
        lw: ink ? ink.secondaryW : 5,
        inkRing,
        ringPad,
        foldW,
        darkRim,
      });
    }

    const endPt = [shX + ux * sleeveLen, shY + uy * sleeveLen];
    if (isSideView) {
      const sleeveW = limbW * 1.18;
      drawPolylineLimbCel(ctx, [[shX, shY], endPt], sleeveW, topColor, stroke, rim, shadowAlpha, {
        lw: ink ? ink.secondaryW : 4.2,
        inkRing,
        ringPad,
        foldW,
        darkRim,
      });
      ctx.save();
      ctx.translate(endPt[0], endPt[1]);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.fillStyle = accentColor === topColor ? "rgba(15, 23, 42, 0.2)" : accentColor;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = ink ? ink.detailW : 3;
      roundRect(ctx, -6, -sleeveW * 0.54, 8, sleeveW * 1.08, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    const geo = computeBridgeGeometry(endPt, limbW * 0.62);
    const lw = ink ? ink.secondaryW : 4.2;

    // Open-back outer stroke (leaves inner shoulder-to-torso join seamless)
    ctx.save();
    if (inkRing) {
      ctx.strokeStyle = inkRing;
      ctx.lineWidth = outerShoulderW * 2 + ringPad;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(geo.topAnchor[0], geo.topAnchor[1]);
      ctx.quadraticCurveTo(geo.ctrlTop[0], geo.ctrlTop[1], geo.outPt[0], geo.outPt[1]);
      ctx.stroke();
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = ink ? outerShoulderW * 2 : lw * 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(geo.topAnchor[0], geo.topAnchor[1]);
    ctx.quadraticCurveTo(geo.ctrlTop[0], geo.ctrlTop[1], geo.outPt[0], geo.outPt[1]);
    ctx.stroke();
    ctx.lineWidth = lw * 2;
    ctx.beginPath();
    ctx.moveTo(geo.outPt[0], geo.outPt[1]);
    ctx.lineTo(geo.pitPt[0], geo.pitPt[1]);
    ctx.lineTo(geo.pitAnchor[0], geo.pitAnchor[1]);
    ctx.stroke();

    ctx.fillStyle = topColor;
    traceBridgeClosed(geo);
    ctx.fill();
    ctx.restore();

    shadeShoulderBridge(geo);

    // Sleeve hem trim inside the cuff clip
    ctx.save();
    traceBridgeClosed(geo);
    ctx.clip();
    ctx.strokeStyle = accentColor === topColor ? "rgba(15, 23, 42, 0.2)" : accentColor;
    ctx.lineWidth = 5;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(geo.outPt[0] - ux * 4, geo.outPt[1] - uy * 4);
    ctx.lineTo(geo.pitPt[0] - ux * 4, geo.pitPt[1] - uy * 4);
    ctx.stroke();
    ctx.restore();

    const shortRim = rim || (darkRim && isDarkHexSurface(topColor) ? darkRim : null);
    if (shortRim) {
      ctx.save();
      ctx.strokeStyle = shortRim;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(geo.topAnchor[0], geo.topAnchor[1]);
      ctx.quadraticCurveTo(geo.ctrlTop[0], geo.ctrlTop[1], geo.outPt[0], geo.outPt[1]);
      ctx.stroke();
      ctx.restore();
    }

    drawArmpitCrease();
  }
}

function drawShoe(ctx, fx, shoesColor, stroke, rim, fy = 0, tilt = 0, shoeScale = 1, sideView = false, styleOpts = {}) {
  const { ink = null, isBean = false } = styleOpts;
  const shoeW = ink ? ink.secondaryW : 4.5;
  const soleW = ink ? ink.foldW : 2.5;
  ctx.save();
  ctx.translate(fx, fy);
  if (shoeScale !== 1) {
    ctx.translate(0, -10);
    ctx.scale(shoeScale, shoeScale);
    ctx.translate(0, 10);
  }
  if (tilt) {
    ctx.translate(0, -12);
    ctx.rotate(tilt);
    ctx.translate(0, 12);
  }
  if (sideView) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = shoeW;
    ctx.lineJoin = "round";
    ctx.fillStyle = shoesColor;
    ctx.beginPath();
    ctx.moveTo(-10, -25);
    ctx.lineTo(5, -25);
    ctx.quadraticCurveTo(11, -24, 15, -17);
    ctx.quadraticCurveTo(28, -16, 28, -6);
    ctx.quadraticCurveTo(28, -1, 22, -1);
    ctx.lineTo(-8, -1);
    ctx.quadraticCurveTo(-12, -1, -12, -6);
    ctx.lineTo(-12, -19);
    ctx.quadraticCurveTo(-12, -25, -10, -25);
    ctx.closePath();
    if (ink?.useInkRing) drawInkRingHalo(ctx, ink.inkRing, shoeW + 2.2 * ink.inkW);
    ctx.fill();
    ctx.stroke();

    // Ankle collar cuff
    if (!isBean) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
      roundRect(ctx, -10, -24, 15, 6, 3);
      ctx.fill();
    }

    // Side lace detail along instep
    ctx.strokeStyle = isBean ? "rgba(248, 250, 252, 0.45)" : "rgba(248, 250, 252, 0.72)";
    ctx.lineWidth = Math.max(1.8, soleW * 0.9);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(8, -20);
    ctx.lineTo(13, -19);
    if (!isBean) {
      ctx.moveTo(10, -16);
      ctx.lineTo(15, -15);
    }
    ctx.stroke();

    // Forward toe cap highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
    ctx.beginPath();
    ctx.ellipse(20, -11, 6, 3, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Crisp midsole rubber strip + dark outsole tread
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = soleW;
    roundRect(ctx, -11, -7, 38, 6, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    roundRect(ctx, -10, -3, 36, 3, 1.5);
    ctx.fill();

    if (rim) {
      ctx.strokeStyle = rim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, -22);
      ctx.quadraticCurveTo(20, -18, 25, -10);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = shoeW;
  ctx.fillStyle = shoesColor;
  roundRect(ctx, -26, -26, 52, 25, isBean ? 12.5 : 11);
  if (ink?.useInkRing) drawInkRingHalo(ctx, ink.inkRing, shoeW + 2.2 * ink.inkW);
  ctx.fill();
  ctx.stroke();

  // Ankle collar cuff
  if (!isBean) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
    roundRect(ctx, -14, -25, 28, 7, 3);
    ctx.fill();
  }

  // Subtle lace / strap detail
  ctx.strokeStyle = isBean ? "rgba(248, 250, 252, 0.45)" : "rgba(248, 250, 252, 0.72)";
  ctx.lineWidth = Math.max(1.8, soleW * 0.9);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-7, -18);
  ctx.lineTo(2, -18);
  if (!isBean) {
    ctx.moveTo(-5, -14);
    ctx.lineTo(4, -14);
  }
  ctx.stroke();

  // Toe cap highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
  ctx.beginPath();
  ctx.ellipse(-10, -17, 10, 4, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Crisp midsole rubber strip + dark outsole tread
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = soleW;
  roundRect(ctx, -24, -8, 48, 7, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  roundRect(ctx, -23, -3, 46, 3, 1.5);
  ctx.fill();

  if (rim) {
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-21, -24);
    ctx.lineTo(-4, -24);
    ctx.stroke();
  }
  ctx.restore();
}

function getHeadTopClearance(headR, hairStyle, accessories) {
  let clearance = 14;
  if (hairStyle === "spiky") clearance = Math.max(clearance, 34);
  if (hairStyle === "bun") clearance = Math.max(clearance, 42);
  for (const acc of accessories) {
    if (acc.type === "chef_hat") clearance = Math.max(clearance, 68);
    else if (acc.type === "fedora") clearance = Math.max(clearance, 36);
    else if (acc.type === "nurse_cap") clearance = Math.max(clearance, 32);
    else if (acc.type === "cap" || acc.type === "police_cap") clearance = Math.max(clearance, 24);
  }
  return headR + clearance;
}

function traceTorsoPath(ctx, tw, shoulderY, torsoH, r, clothSway = 0, clothFlare = 0, isSideView = false, isBean = false) {
  const effectiveR = isBean ? Math.min(tw * 0.4, torsoH * 0.34, 34) : r;
  if (isSideView) {
    const xL = -tw / 2;
    const xR = tw / 2;
    const yT = shoulderY - 6;
    const yB = yT + torsoH;
    const hemShift = clothSway * 0.22;
    const hemOut = clothFlare * 0.26;
    const bL = xL - hemOut + hemShift;
    const bR = xR + hemOut + hemShift;
    const rad = Math.min(effectiveR, tw / 2, torsoH / 2);
    const chestOut = isBean ? Math.max(2.5, tw * 0.055) : Math.max(4, tw * 0.09);
    const backCurve = isBean ? Math.max(1.5, tw * 0.025) : Math.max(1.5, tw * 0.03);
    const chestY = yT + torsoH * 0.34;
    const bellyY = yT + torsoH * 0.72;

    ctx.beginPath();
    ctx.moveTo(xL + rad, yT);
    ctx.lineTo(xR - rad, yT);
    ctx.quadraticCurveTo(xR, yT, xR, yT + rad);
    ctx.bezierCurveTo(
      xR + chestOut,
      chestY,
      xR + chestOut * 0.65 + hemShift * 0.35,
      bellyY,
      bR,
      yB - rad
    );
    ctx.quadraticCurveTo(bR, yB, bR - rad, yB);
    ctx.quadraticCurveTo(hemShift, yB + 2, bL + rad, yB);
    ctx.quadraticCurveTo(bL, yB, bL, yB - rad);
    ctx.bezierCurveTo(
      xL + backCurve * 0.6 + hemShift * 0.3,
      bellyY,
      xL - backCurve * 0.5,
      chestY,
      xL,
      yT + rad
    );
    ctx.quadraticCurveTo(xL, yT, xL + rad, yT);
    ctx.closePath();
    return;
  }
  if (Math.abs(clothSway) < 0.05 && clothFlare < 0.05) {
    roundRect(ctx, -tw / 2, shoulderY - 6, tw, torsoH, effectiveR);
    return;
  }
  const xL = -tw / 2;
  const xR = tw / 2;
  const yT = shoulderY - 6;
  const yB = yT + torsoH;
  const hemShift = clothSway * 0.26;
  const hemOut = clothFlare * 0.32;
  const bL = xL - hemOut + hemShift;
  const bR = xR + hemOut + hemShift;
  const rad = Math.min(effectiveR, tw / 2, torsoH / 2);

  ctx.beginPath();
  ctx.moveTo(xL + rad, yT);
  ctx.lineTo(xR - rad, yT);
  ctx.quadraticCurveTo(xR, yT, xR, yT + rad);
  ctx.quadraticCurveTo(xR + hemShift * 0.35, (yT + yB) * 0.55, bR, yB - rad);
  ctx.quadraticCurveTo(bR, yB, bR - rad, yB);
  ctx.quadraticCurveTo(hemShift, yB + 2, bL + rad, yB);
  ctx.quadraticCurveTo(bL, yB, bL, yB - rad);
  ctx.quadraticCurveTo(xL + hemShift * 0.35, (yT + yB) * 0.55, xL, yT + rad);
  ctx.quadraticCurveTo(xL, yT, xL + rad, yT);
  ctx.closePath();
}

function drawCoatFlaps(ctx, { prof, hipY, top, isSitting, isBackView, isSideView = false, styleMode, isSilhouette = isBackView && styleMode === "2d-atmos", stroke, shadowAlpha, clothSway, clothFlare, clothFlutter, ink = null, isBean = false }) {
  if (!COAT_FLAP_TOPS.has(top.style)) return;
  const tw = prof.torsoW;
  const fill = isSilhouette ? "#0f172a" : (top.color || "#3b82f6");
  const isLongCoat = top.style === "trench" || top.style === "lab_coat";
  const flapDrop = isSitting ? 10 : isLongCoat ? 30 : 14;
  const topY = hipY - 10;
  const botY = hipY + flapDrop;
  const sway = clothSway * 0.9;
  const flare = clothFlare * 0.65;
  const outerW = ink ? ink.outerW : 4.5;
  const foldW = ink ? ink.foldW : 4.5;
  const inkRing = ink?.useInkRing ? ink.inkRing : null;
  const ringW = outerW + 2.6 * (ink?.inkW ?? 1);

  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = outerW;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (isSideView && !isBackView) {
    const blX = -tw * 0.54 - flare + sway;
    const brX = tw * 0.48 + flare * 0.7 + sway;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.48, topY);
    ctx.lineTo(tw * 0.44, topY);
    ctx.quadraticCurveTo(tw * 0.5 + sway * 0.35, (topY + botY) * 0.55, brX, botY);
    ctx.quadraticCurveTo(sway, botY + 3 + clothFlutter, blX, botY);
    ctx.quadraticCurveTo(-tw * 0.52 + sway * 0.35, (topY + botY) * 0.55, -tw * 0.48, topY);
    ctx.closePath();
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha * 0.65})`;
    ctx.fillRect(-tw, botY - 8, tw * 2, 16);
    ctx.restore();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = outerW;
    ctx.stroke();

    // Subtle front coat edge line
    if (!isBean) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = foldW;
      ctx.beginPath();
      ctx.moveTo(tw * 0.24, topY + 4);
      ctx.lineTo(tw * 0.26 + sway * 0.6, botY);
      ctx.stroke();
    }
  } else if (isBackView) {
    const blX = -tw * 0.54 - flare + sway;
    const brX = tw * 0.54 + flare + sway;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.46, topY);
    ctx.lineTo(tw * 0.46, topY);
    ctx.quadraticCurveTo(tw * 0.52 + sway * 0.35, (topY + botY) * 0.5, brX, botY);
    ctx.quadraticCurveTo(sway, botY + 4 + clothFlutter, blX, botY);
    ctx.quadraticCurveTo(-tw * 0.52 + sway * 0.35, (topY + botY) * 0.5, -tw * 0.46, topY);
    ctx.closePath();
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
    ctx.fillRect(tw * 0.14, topY, tw * 0.6, flapDrop + 24);
    ctx.restore();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = outerW;
    ctx.stroke();

    // Center coat vent slit
    ctx.lineWidth = foldW;
    ctx.beginPath();
    ctx.moveTo(sway * 0.5, hipY + 4);
    ctx.lineTo(sway, botY + 2);
    ctx.stroke();
  } else {
    for (const sx of [-1, 1]) {
      const outerTopX = sx * tw * 0.46;
      const innerTopX = sx * tw * 0.14;
      const outerBotX = sx * (tw * 0.55 + flare) + sway;
      const innerBotX = sx * (tw * 0.17 + flare * 0.2) + sway * 0.82;
      const dropAdjust = sx < 0 ? Math.max(0, sway) * 0.18 : Math.max(0, -sway) * 0.18;
      const yEnd = botY - dropAdjust;

      ctx.beginPath();
      ctx.moveTo(innerTopX, topY);
      ctx.lineTo(outerTopX, topY);
      ctx.quadraticCurveTo(sx * tw * 0.5 + sway * 0.35, (topY + yEnd) * 0.55, outerBotX, yEnd);
      ctx.quadraticCurveTo((outerBotX + innerBotX) * 0.5, yEnd + 3 + clothFlutter * sx, innerBotX, yEnd);
      ctx.closePath();
      if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.fillStyle = `rgba(15, 23, 42, ${sx > 0 ? shadowAlpha : shadowAlpha * 0.45})`;
      ctx.fillRect(-tw, yEnd - 8, tw * 2, 16);
      if (sx > 0) {
        ctx.fillRect(innerTopX - 4, topY, tw, flapDrop + 24);
      }
      ctx.restore();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = outerW;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawTorsoOutfitFront(ctx, { prof, shoulderY, hipY, torsoH, top, bottom, isDress, stroke, clothSway = 0, isSideView = false, isBean = false, ink = null }) {
  const accent = top.accent || "#f8fafc";
  const tw = prof.torsoW;
  const secW = ink ? ink.secondaryW : 3.8;
  const detW = ink ? ink.detailW : 3;
  const foldW = ink ? ink.foldW : 2.4;

  if (isSideView) {
    if (top.style === "hoodie") {
      // Back-draped hood cowl (-X) + snug side collar + front drawstring + front kangaroo pocket
      ctx.fillStyle = top.color || "#3b82f6";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = secW;
      roundRect(ctx, -tw * 0.56, shoulderY - 14, 22, 24, 9);
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, -tw * 0.42, shoulderY - 12, tw * 0.88, 20, 10);
      ctx.fill();
      ctx.stroke();

      const dx = tw * 0.28;
      ctx.strokeStyle = accent;
      ctx.lineWidth = detW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(dx, shoulderY + 5);
      ctx.lineTo(dx + 2, shoulderY + 39);
      ctx.stroke();
      ctx.fillStyle = "#334155";
      roundRect(ctx, dx - 0.5, shoulderY + 36, 5, 6, 2);
      ctx.fill();

      ctx.fillStyle = accent === (top.color || "#3b82f6") ? "rgba(15, 23, 42, 0.16)" : accent;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = isBean ? foldW : detW;
      ctx.beginPath();
      ctx.moveTo(tw * 0.04, hipY - 46);
      ctx.lineTo(tw * 0.42, hipY - 46);
      ctx.lineTo(tw * 0.47, hipY - 18);
      ctx.lineTo(tw * 0.02, hipY - 18);
      ctx.closePath();
      ctx.fill();
      if (!isBean) ctx.stroke();
    } else if (top.style === "jacket" || top.style === "trench" || top.style === "lab_coat" || top.style === "cardigan") {
      ctx.fillStyle = accent;
      ctx.fillRect(tw * 0.14, shoulderY - 3, tw * 0.34, torsoH - 8);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.beginPath();
      ctx.moveTo(tw * 0.14, shoulderY - 2);
      ctx.lineTo(tw * 0.34, shoulderY + 20);
      ctx.lineTo(tw * 0.48, shoulderY - 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
      ctx.lineWidth = isBean ? foldW : detW;
      ctx.beginPath();
      ctx.moveTo(tw * 0.14, shoulderY - 1);
      ctx.lineTo(tw * 0.38, shoulderY + 24);
      ctx.lineTo(tw * 0.26, shoulderY + 34);
      ctx.lineTo(tw * 0.32, shoulderY + 42);
      ctx.lineTo(tw * 0.14, shoulderY + 50);
      ctx.closePath();
      ctx.fill();
      if (!isBean) ctx.stroke();

      if (top.style === "trench") {
        ctx.fillStyle = "rgba(15, 23, 42, 0.16)";
        roundRect(ctx, -tw * 0.18, shoulderY - 4, tw * 0.36, 10, 4);
        ctx.fill();
        if (!isBean) ctx.stroke();
        ctx.fillStyle = "#451a03";
        ctx.fillRect(-tw / 2 + 3, hipY - 38, tw - 6, 14);
        if (!isBean) ctx.strokeRect(-tw / 2 + 3, hipY - 38, tw - 6, 14);
        ctx.fillStyle = "#facc15";
        roundRect(ctx, tw * 0.22, hipY - 40, 14, 18, 3);
        ctx.fill();
        ctx.stroke();
      } else {
        for (const by of [shoulderY + 36, shoulderY + 66, shoulderY + 96]) {
          ctx.fillStyle = "#334155";
          ctx.beginPath();
          ctx.arc(tw * 0.32, by, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (top.style === "cardigan") {
        ctx.fillStyle = "#b91c1c";
        ctx.fillRect(tw * 0.26, shoulderY + 12, 10, 58);
        if (!isBean) ctx.strokeRect(tw * 0.26, shoulderY + 12, 10, 58);
      }

      if (!isBean) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
        roundRect(ctx, -tw * 0.08, hipY - 52, tw * 0.34, 22, 4);
        ctx.fill();
        ctx.stroke();
        if (top.style === "lab_coat") {
          roundRect(ctx, tw * 0.14, shoulderY + 26, 16, 20, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#0ea5e9";
          ctx.fillRect(tw * 0.18, shoulderY + 20, 4, 8);
        }
      }
    } else if (top.style === "uniform") {
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = foldW;
      ctx.beginPath();
      ctx.moveTo(tw * 0.04, shoulderY - 4);
      ctx.lineTo(tw * 0.28, shoulderY + 14);
      ctx.lineTo(tw * 0.44, shoulderY - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.moveTo(tw * 0.24, shoulderY + 8);
      ctx.lineTo(tw * 0.36, shoulderY + 8);
      ctx.lineTo(tw * 0.39, shoulderY + 64);
      ctx.lineTo(tw * 0.30, shoulderY + 76);
      ctx.lineTo(tw * 0.22, shoulderY + 64);
      ctx.closePath();
      ctx.fill();
      if (!isBean) ctx.stroke();

      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(tw * 0.16, shoulderY + 34, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#111827";
      ctx.fillRect(-tw / 2 + 3, hipY - 26, tw - 6, 14);
      ctx.fillStyle = "#cbd5e1";
      roundRect(ctx, tw * 0.2, hipY - 28, 14, 18, 3);
      ctx.fill();
      ctx.stroke();
    } else if (top.style === "chef_coat") {
      ctx.fillStyle = accent;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      roundRect(ctx, -tw * 0.4, shoulderY - 5, tw * 0.84, 16, 6);
      ctx.fill();
      ctx.stroke();
      for (const by of [shoulderY + 34, shoulderY + 62, shoulderY + 90]) {
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(tw * 0.26, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (top.style === "apron") {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = secW;
      ctx.fillStyle = accent;
      ctx.fillRect(tw * 0.14, shoulderY - 6, 10, 22);
      ctx.fillRect(-tw * 0.5 + 2, hipY - 40, tw - 4, 8);
      const apronSway = clothSway * 0.45;
      roundRect(ctx, -tw * 0.08 + apronSway * 0.4, shoulderY + 14, tw * 0.56, torsoH - 18, 8);
      ctx.fill();
      ctx.stroke();
      if (!isBean) {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        roundRect(ctx, tw * 0.04 + apronSway * 0.4, hipY - 56, tw * 0.34, 30, 6);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.4)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else if (top.style === "blouse" || isDress) {
      ctx.fillStyle = accent;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.beginPath();
      ctx.moveTo(0, shoulderY - 4);
      ctx.lineTo(tw * 0.28, shoulderY + 24);
      ctx.lineTo(tw * 0.46, shoulderY - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isDress ? "#f43f5e" : accent;
      roundRect(ctx, tw * 0.18, shoulderY + 14, 16, 9, 4);
      ctx.fill();
      ctx.stroke();
      if (isDress) {
        ctx.fillStyle = accent;
        ctx.fillRect(-tw / 2 + 4, hipY - 22, tw - 8, 10);
      }
    } else if (top.style === "chut_thai" || top.style === "isaan_mor_lam") {
      ctx.fillStyle = accent;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.beginPath();
      ctx.moveTo(-tw * 0.34, shoulderY - 4);
      ctx.lineTo(-tw * 0.04, shoulderY - 4);
      ctx.lineTo(tw * 0.44, hipY - 12);
      ctx.lineTo(tw * 0.16, hipY - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (top.style === "chut_thai") {
        ctx.fillRect(-tw / 2 + 4, hipY - 20, tw - 8, 10);
      }
    } else {
      ctx.fillStyle = accent;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.beginPath();
      ctx.ellipse(tw * 0.14, shoulderY - 2, 16, 10, 0, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
      if (!isBean) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
        roundRect(ctx, tw * 0.14, shoulderY + 26, 16, 18, 4);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    if (!isDress && bottom.style !== "skirt") {
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(-tw / 2 + 4, hipY - 17, tw - 8, 12);
      if (!isBean) {
        ctx.fillStyle = "#334155";
        ctx.fillRect(-tw * 0.2, hipY - 18, 5, 14);
      }
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = foldW;
      roundRect(ctx, tw * 0.22, hipY - 19, 14, 15, 3);
      ctx.fill();
      if (!isBean) ctx.stroke();
    }
    return;
  }

  if (top.style === "hoodie") {
    // Hood collar wrap + drawstring eyelets + aglets
    ctx.fillStyle = top.color || "#3b82f6";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    roundRect(ctx, -32, shoulderY - 12, 64, 22, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
    ctx.beginPath();
    ctx.arc(0, shoulderY - 2, 16, 0, Math.PI);
    ctx.fill();

    // Drawstrings with shadow + aglet tips
    for (const sx of [-11, 11]) {
      ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(sx + 2, shoulderY + 6);
      ctx.lineTo(sx + 2, shoulderY + 42);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx, shoulderY + 5);
      ctx.lineTo(sx, shoulderY + 41);
      ctx.stroke();

      ctx.fillStyle = "#334155";
      roundRect(ctx, sx - 2.5, shoulderY + 38, 5, 7, 2);
      ctx.fill();
    }

    // Kangaroo pocket with slanted openings & stitched hem
    ctx.fillStyle = accent === (top.color || "#3b82f6") ? "rgba(15, 23, 42, 0.16)" : accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = isBean ? foldW : detW;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.24, hipY - 48);
    ctx.lineTo(tw * 0.24, hipY - 48);
    ctx.lineTo(tw * 0.34, hipY - 18);
    ctx.lineTo(-tw * 0.34, hipY - 18);
    ctx.closePath();
    ctx.fill();
    if (!isBean) ctx.stroke();

    if (!isBean) {
      ctx.strokeStyle = "rgba(15, 23, 42, 0.2)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-tw * 0.21, hipY - 43);
      ctx.lineTo(tw * 0.21, hipY - 43);
      ctx.stroke();
    }
  } else if (top.style === "jacket" || top.style === "trench" || top.style === "lab_coat" || top.style === "cardigan") {
    // Inner shirt panel + pointed collar V-neck
    ctx.fillStyle = accent;
    ctx.fillRect(-tw * 0.18, shoulderY - 3, tw * 0.36, torsoH - 8);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.18, shoulderY - 2);
    ctx.lineTo(0, shoulderY + 22);
    ctx.lineTo(tw * 0.18, shoulderY - 2);
    ctx.stroke();

    // Crisp notched lapels with outline fold
    ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = isBean ? foldW : detW;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * tw * 0.18, shoulderY - 1);
      ctx.lineTo(sx * tw * 0.4, shoulderY + 26);
      ctx.lineTo(sx * tw * 0.28, shoulderY + 34);
      ctx.lineTo(sx * tw * 0.34, shoulderY + 42);
      ctx.lineTo(sx * tw * 0.18, shoulderY + 52);
      ctx.closePath();
      ctx.fill();
      if (!isBean) ctx.stroke();
    }

    if (top.style === "trench") {
      // Shoulder storm-flaps (epaulets)
      ctx.fillStyle = "rgba(15, 23, 42, 0.16)";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = foldW;
      for (const sx of [-1, 1]) {
        roundRect(ctx, sx < 0 ? -tw * 0.39 : tw * 0.19, shoulderY - 4, tw * 0.2, 11, 4);
        ctx.fill();
        if (!isBean) ctx.stroke();
      }
      // Double-breasted buttons
      ctx.fillStyle = "#334155";
      for (const bx of [-12, 12]) {
        for (const by of [shoulderY + 36, shoulderY + 62]) {
          ctx.beginPath();
          ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Trench belt + metallic buckle + tail
      ctx.fillStyle = "#451a03";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.fillRect(-tw / 2 + 3, hipY - 38, tw - 6, 14);
      if (!isBean) ctx.strokeRect(-tw / 2 + 3, hipY - 38, tw - 6, 14);
      ctx.fillStyle = "#facc15";
      roundRect(ctx, -10, hipY - 40, 20, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#291406";
      ctx.fillRect(-5, hipY - 36, 10, 10);
    } else {
      // Center buttons with specular dot
      for (const by of [shoulderY + 36, shoulderY + 66, shoulderY + 96]) {
        ctx.fillStyle = "#334155";
        ctx.beginPath();
        ctx.arc(0, by, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.beginPath();
        ctx.arc(-1, by - 1, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (top.style === "cardigan") {
      ctx.fillStyle = "#b91c1c";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = foldW;
      ctx.fillRect(-7, shoulderY + 12, 14, 62);
      if (!isBean) ctx.strokeRect(-7, shoulderY + 12, 14, 62);
    }

    // Side welt pockets (and chest pocket on lab_coat)
    if (!isBean) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = foldW;
      for (const sx of [-1, 1]) {
        const px = sx < 0 ? -tw * 0.41 : tw * 0.19;
        roundRect(ctx, px, hipY - 52, tw * 0.22, 22, 4);
        ctx.fill();
        ctx.stroke();
      }
      if (top.style === "lab_coat") {
        roundRect(ctx, tw * 0.18, shoulderY + 26, 20, 22, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#0ea5e9";
        ctx.fillRect(tw * 0.18 + 5, shoulderY + 20, 4, 9);
      }
    }
  } else if (top.style === "uniform") {
    // Shirt collar + necktie + gold shield badge + chest pocket + duty belt
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = foldW;
    ctx.beginPath();
    ctx.moveTo(-22, shoulderY - 4);
    ctx.lineTo(0, shoulderY + 14);
    ctx.lineTo(22, shoulderY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(-6, shoulderY + 8);
    ctx.lineTo(6, shoulderY + 8);
    ctx.lineTo(8, shoulderY + 64);
    ctx.lineTo(0, shoulderY + 76);
    ctx.lineTo(-8, shoulderY + 64);
    ctx.closePath();
    ctx.fill();
    if (!isBean) ctx.stroke();

    // Metallic shield badge
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(tw * 0.24 - 10, shoulderY + 24);
    ctx.lineTo(tw * 0.24 + 10, shoulderY + 24);
    ctx.lineTo(tw * 0.24 + 9, shoulderY + 38);
    ctx.lineTo(tw * 0.24, shoulderY + 46);
    ctx.lineTo(tw * 0.24 - 9, shoulderY + 38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Left pocket flap
    if (!isBean) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
      roundRect(ctx, -tw * 0.36, shoulderY + 28, 24, 18, 3);
      ctx.fill();
      ctx.stroke();
    }

    // Duty belt
    ctx.fillStyle = "#111827";
    ctx.fillRect(-tw / 2 + 3, hipY - 26, tw - 6, 15);
    ctx.fillStyle = "#cbd5e1";
    roundRect(ctx, -10, hipY - 28, 20, 18, 3);
    ctx.fill();
    ctx.stroke();
  } else if (top.style === "chef_coat") {
    // Mandarin collar + double-breasted seam + dual button rows
    ctx.fillStyle = accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    roundRect(ctx, -28, shoulderY - 5, 56, 18, 7);
    ctx.fill();
    ctx.stroke();

    if (!isBean) {
      ctx.beginPath();
      ctx.moveTo(14, shoulderY + 13);
      ctx.lineTo(14, hipY - 18);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.25)";
      ctx.lineWidth = foldW;
      ctx.stroke();
    }

    for (const bx of [-16, 16]) {
      for (const by of [shoulderY + 34, shoulderY + 62, shoulderY + 90]) {
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath();
        ctx.arc(bx - 1.5, by - 1.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (top.style === "apron") {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    ctx.fillStyle = accent;
    ctx.fillRect(-tw * 0.3, shoulderY - 6, 12, 24);
    ctx.fillRect(tw * 0.3 - 12, shoulderY - 6, 12, 24);
    // Waist ties + swaying apron skirt
    ctx.fillRect(-tw * 0.5 + 2, hipY - 40, tw - 4, 8);
    const apronSway = clothSway * 0.5;
    if (Math.abs(apronSway) < 0.05) {
      roundRect(ctx, -tw * 0.38, shoulderY + 14, tw * 0.76, torsoH - 18, 10);
    } else {
      const aL = -tw * 0.38;
      const aR = tw * 0.38;
      const aTop = shoulderY + 14;
      const aBot = aTop + torsoH - 18;
      ctx.beginPath();
      ctx.moveTo(aL + 8, aTop);
      ctx.lineTo(aR - 8, aTop);
      ctx.quadraticCurveTo(aR, aTop, aR, aTop + 8);
      ctx.lineTo(aR + apronSway, aBot - 8);
      ctx.quadraticCurveTo(aR + apronSway, aBot, aR - 8 + apronSway, aBot);
      ctx.quadraticCurveTo(apronSway * 0.6, aBot + 2, aL + 8 + apronSway, aBot);
      ctx.quadraticCurveTo(aL + apronSway, aBot, aL + apronSway, aBot - 8);
      ctx.lineTo(aL, aTop + 8);
      ctx.quadraticCurveTo(aL, aTop, aL + 8, aTop);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    // Front divided pocket + pen detail
    if (!isBean) {
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      roundRect(ctx, -tw * 0.25, hipY - 58, tw * 0.5, 34, 8);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = foldW;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, hipY - 56);
      ctx.lineTo(0, hipY - 26);
      ctx.stroke();
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(tw * 0.11, hipY - 66, 5, 12);
    }
  } else if (top.style === "blouse" || isDress) {
    // Crisp sailor / V-collar + ribbon bow
    ctx.fillStyle = accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    ctx.beginPath();
    ctx.moveTo(-28, shoulderY - 4);
    ctx.lineTo(0, shoulderY + 26);
    ctx.lineTo(28, shoulderY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isDress ? "#f43f5e" : accent;
    roundRect(ctx, -11, shoulderY + 14, 22, 10, 4);
    ctx.fill();
    ctx.stroke();
    if (isDress) {
      ctx.fillStyle = accent;
      ctx.fillRect(-tw / 2 + 4, hipY - 22, tw - 8, 10);
    }
  } else if (top.style === "chut_thai") {
    // Diagonal Sabai wrap + gold waist trim
    ctx.fillStyle = accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.38, shoulderY - 4);
    ctx.lineTo(-tw * 0.08, shoulderY - 4);
    ctx.lineTo(tw * 0.44, hipY - 12);
    ctx.lineTo(tw * 0.14, hipY - 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-tw / 2 + 4, hipY - 20, tw - 8, 10);
  } else if (top.style === "isaan_mor_lam") {
    // Pha Khao Ma diagonal sash + Mandarin button strip
    ctx.fillStyle = accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    ctx.beginPath();
    ctx.moveTo(tw * 0.38, shoulderY - 4);
    ctx.lineTo(tw * 0.14, shoulderY - 4);
    ctx.lineTo(-tw * 0.42, hipY - 12);
    ctx.lineTo(-tw * 0.18, hipY - 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Default T-shirt: ribbed crew-neck collar + subtle chest pocket (omitted in clean bean mode)
    ctx.fillStyle = accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    ctx.beginPath();
    ctx.ellipse(0, shoulderY - 2, 23, 12, 0, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    if (!isBean) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
      roundRect(ctx, tw * 0.12, shoulderY + 26, 20, 22, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Waistband / belt + buckle + pocket slant detail for pants outfits
  if (!isDress && bottom.style !== "skirt") {
    ctx.fillStyle = "#1c1917";
    ctx.fillRect(-tw / 2 + 4, hipY - 17, tw - 8, 12);
    if (!isBean) {
      // Belt loops
      ctx.fillStyle = "#334155";
      ctx.fillRect(-tw * 0.28, hipY - 18, 6, 14);
      ctx.fillRect(tw * 0.28 - 6, hipY - 18, 6, 14);
    }
    // Metallic belt buckle frame
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = foldW;
    roundRect(ctx, -10, hipY - 19, 20, 15, isBean ? 4 : 3);
    ctx.fill();
    if (!isBean) {
      ctx.stroke();
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(-4, hipY - 15, 8, 7);
    }
  }
}

function drawBackpackShoulderStraps(ctx, { prof, shoulderY, torsoH, packColor, stroke, isBackView, isSideView = false, styleMode, isSilhouette = isBackView && styleMode === "2d-atmos", ink = null }) {
  const strapColor = isSilhouette ? "#0b101b" : darkenHexColor(packColor, 0.14);
  const strapW = Math.max(10, Math.round(prof.torsoW * (isSideView ? 0.18 : 0.11)));
  const strapH = Math.round(torsoH * 0.56);
  const xOff = prof.torsoW * 0.27;
  ctx.save();
  ctx.lineWidth = ink ? ink.detailW : 3;
  ctx.strokeStyle = stroke;
  const strapXs = isSideView ? [prof.torsoW * 0.08] : [-xOff, xOff];
  for (const cx of strapXs) {
    ctx.fillStyle = strapColor;
    roundRect(ctx, cx - strapW / 2, shoulderY - 3, strapW, strapH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#334155";
    roundRect(ctx, cx - strapW * 0.55, shoulderY + strapH * 0.62, strapW * 1.1, 8, 2.5);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawBackCollar(ctx, { prof, shoulderY, top, accessories, styleMode, isSilhouette = styleMode === "2d-atmos", stroke, rim, ink = null }) {
  const isAtmos = isSilhouette;
  const secW = ink ? ink.secondaryW : 4;
  const detW = ink ? ink.detailW : 3.5;
  const scarf = accessories.find((a) => a.type === "scarf");
  if (scarf) {
    ctx.fillStyle = isAtmos ? "#0f172a" : (scarf.color || "#dc2626");
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    roundRect(ctx, -38, shoulderY - 16, 76, 24, 10);
    ctx.fill();
    ctx.stroke();
  } else if (top.style === "hoodie") {
    ctx.fillStyle = isAtmos ? "#0f172a" : (top.color || "#3b82f6");
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    roundRect(ctx, -34, shoulderY - 22, 68, 32, 14);
    ctx.fill();
    ctx.stroke();
  } else if (top.style === "jacket" || top.style === "trench" || top.style === "lab_coat" || top.style === "uniform" || top.style === "blouse") {
    ctx.fillStyle = isAtmos ? "#0f172a" : (top.accent || "#f8fafc");
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    roundRect(ctx, -28, shoulderY - 14, 56, 18, 6);
    ctx.fill();
    ctx.stroke();
  }
  if (rim) {
    ctx.strokeStyle = rim;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-prof.torsoW / 2 + 12, shoulderY - 4);
    ctx.lineTo(prof.torsoW / 2 - 12, shoulderY - 4);
    ctx.stroke();
  }
}

const BLINK_DUR_SEC = 4 / 30;
const BLINK_ENVELOPE = [0.5, 1, 1, 0.5];

function blinkHash01(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Deterministic seeded blink envelope: varied 0.5-2.3s intervals with a
 * 4-frame half -> closed -> closed -> half lid coverage sequence.
 */
function computeBlinkLidCover(t, seed) {
  if (!Number.isFinite(t) || t < 0) return 0;
  const safeT = t > 600 ? t % 600 : t;
  const s = Number.isFinite(seed) ? seed : 1;
  let cursor = 0;
  for (let cycle = 0; cycle < 1200; cycle++) {
    const interval = 0.5 + blinkHash01(s * 97.13 + cycle * 31.71) * 1.8;
    const blinkStart = cursor + interval;
    if (safeT < blinkStart) return 0;
    const localT = safeT - blinkStart;
    if (localT < BLINK_DUR_SEC) {
      const frameIdx = Math.min(3, Math.floor((localT / BLINK_DUR_SEC) * 4));
      return BLINK_ENVELOPE[frameIdx];
    }
    cursor = blinkStart + BLINK_DUR_SEC;
  }
  return 0;
}

/**
 * Render a talking mouth that preserves each expression's emotional corner curvature while stepping
 * cleanly across discrete phoneme shapes (`closed-line`, `teeth-rect`, `open-tongue`, `wide-O`)
 * driven by `amp` and quantized speech cadence (`Math.floor(t * 18)`).
 */
function drawTalkingMouth(ctx, { mouthX, mouthY, expr, amp, hasAmp, t = 0, seed = 1, isSideView = false, isBean = false }) {
  const speechStep = Math.floor((Number.isFinite(t) ? t : 0) * 18);
  const mwScale = isSideView ? 0.84 : 1;
  let phoneme;
  if (expr === "whistle") {
    phoneme = amp < 0.22 ? "closed-line" : "wide-O";
  } else if (amp < 0.22) {
    phoneme = "closed-line";
  } else if (amp < 0.48) {
    const m = ((speechStep % 4) + 4) % 4;
    phoneme = m === 0 ? "closed-line" : m === 2 ? "open-tongue" : "teeth-rect";
  } else if (amp < 0.76) {
    const m = ((speechStep % 4) + 4) % 4;
    phoneme = m === 1 ? "teeth-rect" : m === 3 ? "wide-O" : "open-tongue";
  } else {
    const m = ((speechStep % 3) + 3) % 3;
    phoneme = m === 0 ? "wide-O" : "open-tongue";
  }

  const isHappy = expr === "happy";
  const isSmug = expr === "smug" || expr === "cool";
  const isDownMood = expr === "angry" || expr === "sad" || expr === "cry" || expr === "scared" || expr === "tired";
  const isAngry = expr === "angry";
  const isTired = expr === "tired";

  if (phoneme === "closed-line") {
    ctx.beginPath();
    if (isHappy) {
      ctx.moveTo(mouthX - 12 * mwScale, mouthY - 2);
      ctx.quadraticCurveTo(mouthX, mouthY + 5, mouthX + 12 * mwScale, mouthY - 2);
    } else if (isSmug) {
      ctx.moveTo(mouthX - 10 * mwScale, mouthY + 2);
      ctx.quadraticCurveTo(mouthX + 1, mouthY + 3, mouthX + 12 * mwScale, mouthY - 4);
    } else if (isDownMood) {
      const cy = mouthY + (isAngry ? 5 : 6);
      ctx.moveTo(mouthX - 10 * mwScale, cy);
      ctx.quadraticCurveTo(mouthX, mouthY - (isAngry ? 2 : 0), mouthX + 10 * mwScale, cy);
    } else {
      ctx.moveTo(mouthX - 9 * mwScale, mouthY + 1);
      ctx.quadraticCurveTo(mouthX, mouthY + 2.5, mouthX + 9 * mwScale, mouthY + 0.5);
    }
    ctx.stroke();
    return;
  }

  if (phoneme === "teeth-rect") {
    const w = ((isTired ? 9 : isHappy ? 12.5 : 10.5) + amp * 3.5) * mwScale;
    const h = 6 + amp * 4.5;
    if (isBean) {
      ctx.save();
      ctx.fillStyle = "#fff9f7";
      ctx.beginPath();
      if (isHappy) {
        const topY = mouthY - 2.5;
        const botY = mouthY + h * 0.72;
        ctx.moveTo(mouthX - w, topY);
        ctx.quadraticCurveTo(mouthX, mouthY + 1.5, mouthX + w, topY);
        ctx.quadraticCurveTo(mouthX + w * 0.85, botY, mouthX, botY + 1.5);
        ctx.quadraticCurveTo(mouthX - w * 0.85, botY, mouthX - w, topY);
        ctx.closePath();
      } else if (isDownMood) {
        const cornerY = mouthY + (isAngry ? 4 : 5);
        const topY = mouthY - (isAngry ? 3 : 1);
        ctx.moveTo(mouthX - w, cornerY);
        ctx.quadraticCurveTo(mouthX, topY, mouthX + w, cornerY);
        ctx.quadraticCurveTo(mouthX, cornerY + h * 0.58, mouthX - w, cornerY);
        ctx.closePath();
      } else {
        const rad = Math.min(5, h * 0.5);
        ctx.roundRect(mouthX - w * 0.92, mouthY - h * 0.42, w * 1.84, h * 0.92, rad);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    if (isHappy) {
      const topY = mouthY - 3;
      const botY = mouthY + h * 0.75;
      ctx.moveTo(mouthX - w, topY);
      ctx.quadraticCurveTo(mouthX, mouthY + 1.5, mouthX + w, topY);
      ctx.quadraticCurveTo(mouthX + w * 0.85, botY, mouthX, botY + 2);
      ctx.quadraticCurveTo(mouthX - w * 0.85, botY, mouthX - w, topY);
      ctx.closePath();
    } else if (isSmug) {
      ctx.moveTo(mouthX - w, mouthY);
      ctx.quadraticCurveTo(mouthX + 1, mouthY + 1, mouthX + w + 2, mouthY - 4);
      ctx.lineTo(mouthX + w, mouthY + h * 0.65);
      ctx.quadraticCurveTo(mouthX, mouthY + h * 0.9, mouthX - w, mouthY + h * 0.65);
      ctx.closePath();
    } else if (isDownMood) {
      const cornerY = mouthY + (isAngry ? 4.5 : 5.5);
      const topY = mouthY - (isAngry ? 3.5 : 1.5);
      ctx.moveTo(mouthX - w, cornerY);
      ctx.quadraticCurveTo(mouthX, topY, mouthX + w, cornerY);
      ctx.quadraticCurveTo(mouthX, cornerY + h * 0.65, mouthX - w, cornerY);
      ctx.closePath();
    } else {
      const rad = Math.min(3.5, h * 0.4);
      ctx.roundRect(mouthX - w, mouthY - h * 0.45, w * 2, h, rad);
    }
    ctx.fill();
    ctx.stroke();

    // Subtle dental bite/tooth separator line inside teeth block
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "rgba(15, 23, 42, 0.26)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mouthX - w * 0.8, mouthY + (isDownMood ? 2.5 : 1));
    ctx.lineTo(mouthX + w * 0.8, mouthY + (isDownMood ? 2.5 : 0.5));
    for (const tx of [-w * 0.38, 0, w * 0.38]) {
      ctx.moveTo(mouthX + tx, mouthY - h);
      ctx.lineTo(mouthX + tx, mouthY + h);
    }
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    return;
  }

  if (phoneme === "wide-O") {
    const openH = expr === "shock"
      ? 7 + amp * 11
      : expr === "pop"
        ? 5.5 + amp * 9
        : expr === "whistle"
          ? 4 + amp * 5.5
          : (hasAmp ? 5.5 + amp * 10.5 : 6 + amp * 9.5);
    const openW = (expr === "pop"
      ? 6 + amp * 2.5
      : expr === "whistle"
        ? 4.5 + amp * 2
        : (isHappy ? 11 : isDownMood ? 9.5 : 9.5) + amp * 3) * mwScale;
    const cy = mouthY + (isDownMood ? 2.5 : isHappy ? 1 : 0.5);
    const tilt = isSmug ? -0.18 : 0;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(mouthX, cy, openW, openH, tilt, 0, Math.PI * 2);
    ctx.fill();
    if (openH > 6.5) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.ellipse(mouthX, cy + openH * 0.48, Math.min(7.5, openW * 0.62), openH * 0.34, tilt, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // `open-tongue`: mood-preserving cavity with upper teeth bar (clean bean curve in bean mode) and tongue ellipse
  if (isHappy) {
    const w = (12 + amp * 4) * mwScale;
    const drop = 5 + amp * 15;
    ctx.beginPath();
    ctx.moveTo(mouthX - w, mouthY - 3);
    ctx.quadraticCurveTo(mouthX, mouthY + 1, mouthX + w, mouthY - 3);
    ctx.quadraticCurveTo(mouthX, mouthY + drop * 1.35, mouthX - w, mouthY - 3);
    ctx.closePath();
    ctx.save();
    ctx.fill();
    ctx.clip();
    if (!isBean) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(mouthX - w * 0.72, mouthY - 5, w * 1.44, 5);
    }
    ctx.fillStyle = "#fb7185";
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + drop * 0.62, w * 0.48, Math.max(3, drop * 0.28), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
    return;
  }

  if (isSmug) {
    const w = (10 + amp * 3) * mwScale;
    const openH = 4.5 + amp * 10;
    ctx.beginPath();
    ctx.moveTo(mouthX - w, mouthY + 2);
    ctx.quadraticCurveTo(mouthX + 1, mouthY + 2, mouthX + w + 2, mouthY - 4);
    ctx.quadraticCurveTo(mouthX + 1, mouthY + openH * 1.45, mouthX - w, mouthY + 2);
    ctx.closePath();
    ctx.save();
    ctx.fill();
    ctx.clip();
    if (!isBean) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(mouthX - w * 0.65, mouthY - 4, w * 1.4, 4.5);
    }
    ctx.fillStyle = "#fb7185";
    ctx.beginPath();
    ctx.ellipse(mouthX + 1, mouthY + openH * 0.54, w * 0.46, Math.max(2.8, openH * 0.28), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
    return;
  }

  if (isDownMood) {
    const w = ((isTired ? 9 : isAngry ? 11.5 : 10) + amp * 3) * mwScale;
    const openH = (isTired ? 4 : 5) + amp * (isAngry ? 12 : 10.5);
    const cornerY = mouthY + (isAngry ? 5.5 : 6.5);
    const topArchY = mouthY - (isAngry ? 4 + amp * 2 : 1.5);
    ctx.beginPath();
    ctx.moveTo(mouthX - w, cornerY);
    ctx.quadraticCurveTo(mouthX, topArchY, mouthX + w, cornerY);
    ctx.quadraticCurveTo(mouthX, cornerY + openH * 1.25, mouthX - w, cornerY);
    ctx.closePath();
    ctx.save();
    ctx.fill();
    ctx.clip();
    if (!isBean && isAngry && openH > 6.5) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(mouthX - w * 0.65, topArchY, w * 1.3, 4.5);
    }
    ctx.fillStyle = "#fb7185";
    ctx.beginPath();
    ctx.ellipse(mouthX, cornerY + openH * 0.34, w * 0.46, Math.max(2.6, openH * 0.26), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
    return;
  }

  const w = (hasAmp ? 10 + amp * 3.5 : 11.5) * mwScale;
  const drop = (expr === "shock" ? 7 : 4.5) + amp * 12;
  ctx.beginPath();
  ctx.moveTo(mouthX - w, mouthY - 2);
  ctx.quadraticCurveTo(mouthX, mouthY - 3.5, mouthX + w, mouthY - 2);
  ctx.quadraticCurveTo(mouthX, mouthY + drop * 1.45, mouthX - w, mouthY - 2);
  ctx.closePath();
  ctx.save();
  ctx.fill();
  ctx.clip();
  if (!isBean) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(mouthX - w * 0.72, mouthY - 4.5, w * 1.44, 4.5);
  }
  ctx.fillStyle = "#fb7185";
  ctx.beginPath();
  ctx.ellipse(mouthX, mouthY + drop * 0.64, Math.min(7.5, w * 0.52), Math.max(2.8, drop * 0.3), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.stroke();
}

function drawBeanTaperedBrow(ctx, x0, y0, cx, cy, x1, y1, color, baseW = 3.2) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const rInner = Math.max(1.2, baseW * 0.58);
  const rMid = Math.max(1.0, baseW * 0.46);
  const rOuter = Math.max(0.65, baseW * 0.24);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x0 + nx * rInner, y0 + ny * rInner);
  ctx.quadraticCurveTo(cx + nx * rMid, cy + ny * rMid, x1 + nx * rOuter, y1 + ny * rOuter);
  ctx.quadraticCurveTo(x1 + (dx / len) * rOuter * 1.2, y1 + (dy / len) * rOuter * 1.2, x1 - nx * rOuter, y1 - ny * rOuter);
  ctx.quadraticCurveTo(cx - nx * rMid, cy - ny * rMid, x0 - nx * rInner, y0 - ny * rInner);
  ctx.quadraticCurveTo(x0 - (dx / len) * rInner * 0.9, y0 - (dy / len) * rInner * 0.9, x0 + nx * rInner, y0 + ny * rInner);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFaceExpression(ctx, { headY, headR, eyeY, mouthX, mouthY, lookShift, isSideView = false, expr, face, skin = "#f5cfb0", hairColor, stroke, talking, speechAmp, t, ph, seed, isBean = false, ink = null, forceBlinkCover = 0, acting = null }) {
  const actOn = Boolean(acting?.active);
  const actBrowLiftPx = actOn && Number.isFinite(Number(acting.browLift))
    ? Math.max(-1, Math.min(1, Number(acting.browLift))) * 7
    : 0;
  const actMouthCornerPx = actOn && Number.isFinite(Number(acting.mouthCorner))
    ? Math.max(-1, Math.min(1, Number(acting.mouthCorner))) * 5
    : 0;
  const actGazeX = actOn && Number.isFinite(Number(acting.gazeBiasX))
    ? Math.max(-1, Math.min(1, Number(acting.gazeBiasX))) * 3.2
    : 0;
  const actGazeY = actOn && Number.isFinite(Number(acting.gazeBiasY))
    ? Math.max(-1, Math.min(1, Number(acting.gazeBiasY))) * 2.2
    : 0;
  const baseLidCover = !["shock", "pop", "surprised", "cool", "sleepy"].includes(expr)
    ? computeBlinkLidCover(t, seed)
    : 0;
  const lidCover = Math.max(Number(forceBlinkCover) || 0, baseLidCover);
  const fullBlink = lidCover >= 1;
  const halfBlink = lidCover > 0 && lidCover < 1;
  const eyeColor = face.eyeColor || "#111827";
  const boldBrows = face.brows === "bold";
  const turnDir = isSideView ? 1 : (lookShift > 0 ? 1 : lookShift < 0 ? -1 : 0);
  const turnAbs = isSideView ? 1 : Math.min(1, Math.abs(lookShift) / 12);
  const eyeSpread = isBean ? 23 : 22;
  const sR = headR / 64;
  const detW = ink ? ink.detailW : 3;
  const noseW = ink ? ink.noseW : 3.6;
  const lashW = ink ? (isBean ? Math.min(3.2 * ink.inkW, detW * 1.08) : ink.lashW) : 4.5;
  const browBaseW = ink ? (boldBrows ? 4.4 * ink.inkW : ink.browW) : (boldBrows ? 5.6 : 3.8);

  for (const sx of [-1, 1]) {
    const isFarSideEye = isSideView && sx > 0;
    const ex = isSideView ? (sx < 0 ? 20 * sR : 38 * sR) : sx * eyeSpread + lookShift;
    if (fullBlink) {
      const blinkR = isSideView ? (isFarSideEye ? 6.5 : 9) : 10;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(ex, eyeY - 2, blinkR, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    } else if (expr === "sleepy") {
      const blinkR = isSideView ? (isFarSideEye ? 6.5 : 9) : 10;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(ex, eyeY + 1, blinkR, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
    } else if (expr === "cool") {
      const lensW = isSideView ? (isFarSideEye ? 13 : 20) : 30;
      const lensHalf = lensW * 0.5;
      ctx.save();
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      roundRect(ctx, ex - lensHalf, eyeY - 9, lensW, 19, isBean ? 8 : 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
      ctx.beginPath();
      ctx.moveTo(ex - lensHalf + 4, eyeY - 6);
      ctx.lineTo(ex - lensHalf + Math.min(11, lensW - 4), eyeY - 6);
      ctx.lineTo(ex - lensHalf + Math.min(6, lensW - 6), eyeY + 5);
      ctx.lineTo(ex - lensHalf + 2, eyeY + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      const baseRx = expr === "pop" ? 12.5 : expr === "shock" || expr === "surprised" || expr === "scared" ? 11 : (isBean ? 9.5 : 10);
      const rx = isSideView
        ? baseRx * (isFarSideEye ? 0.56 : 0.84)
        : baseRx * (turnDir !== 0 ? (sx * turnDir > 0 ? 1 - 0.1 * turnAbs : 1) : 1);
      const eyeScaleX = rx / baseRx;
      const ry = expr === "pop"
        ? 15
        : expr === "shock" || expr === "surprised" || expr === "scared"
          ? 13.5
          : expr === "tired"
            ? (isBean ? 9.2 : 8.5)
            : expr === "angry" || expr === "serious" || expr === "smug" || expr === "side" || expr === "cry"
              ? (isBean ? 11 : 10.5)
              : (isBean ? 12.6 : 12);

      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.clip();

      // Upper eyelid tint shadow inside sclera (omitted in crisp bean eyes)
      if (!isBean) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
        ctx.fillRect(
          ex - rx - 2,
          eyeY - ry - 2,
          rx * 2 + 4,
          expr === "tired"
            ? ry * 0.95
            : expr === "serious" || expr === "angry" || expr === "smug" || expr === "side"
              ? ry * 0.72
              : expr === "pop" || expr === "shock"
                ? ry * 0.25
                : ry * 0.45
        );
      }

      // Iris + crisp pupil + dual catchlights
      const rawGazeX = isSideView
        ? (expr === "curious" ? 2.4 : expr === "side" ? 3.2 : expr === "whistle" ? 2.0 : 1.8)
        : (expr === "curious"
            ? 2.5
            : expr === "side"
              ? (lookShift < 0 ? -4.4 : 4.4)
              : expr === "whistle"
                ? 2.2
                : Math.max(-4.8, Math.min(4.8, lookShift * 0.42)));
      const gazeX = Math.max(-5.5, Math.min(5.5, (isSideView ? rawGazeX * eyeScaleX : rawGazeX) + actGazeX));
      const gazeY = Math.max(-3.5, Math.min(3.5, (expr === "whistle" || expr === "side" ? -1.5 : 1) + actGazeY));
      const irisR = expr === "pop"
        ? 3.5
        : expr === "shock"
          ? 4.0
          : expr === "scared"
            ? 4.4
            : expr === "surprised"
              ? 5.2
              : 6.6;
      const irisRx = isSideView ? irisR * eyeScaleX : irisR;
      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.ellipse(ex + gazeX, eyeY + gazeY, irisRx, irisR, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#09090b";
      ctx.beginPath();
      ctx.ellipse(ex + gazeX, eyeY + gazeY, irisRx * 0.54, irisR * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();

      if (!isBean) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(ex + gazeX - irisRx * 0.38, eyeY + gazeY - 1 - irisR * 0.42, Math.max(1.5, irisRx * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + gazeX + irisRx * 0.42, eyeY + gazeY - 1 + irisR * 0.42, Math.max(0.9, irisRx * 0.2), 0, Math.PI * 2);
        ctx.fill();
      }

      if (expr === "cry") {
        ctx.fillStyle = "rgba(56, 189, 248, 0.55)";
        ctx.beginPath();
        ctx.ellipse(ex, eyeY + ry * 0.72, rx * 0.9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Angry / serious / tired / smug / side upper lid mask (clean skin lid in bean mode, no heavy dark rectangles)
      if (isBean) {
        if (expr === "angry") {
          ctx.fillStyle = skin;
          ctx.beginPath();
          ctx.moveTo(ex - rx - 2, eyeY - ry - 2);
          ctx.lineTo(ex + rx + 2, eyeY - ry - 2);
          ctx.lineTo(ex + rx + 2, eyeY - (sx > 0 ? 4 : 0));
          ctx.lineTo(ex - rx - 2, eyeY - (sx > 0 ? 0 : 4));
          ctx.closePath();
          ctx.fill();
        } else if (expr === "tired") {
          ctx.fillStyle = skin;
          ctx.beginPath();
          ctx.moveTo(ex - rx - 2, eyeY - ry - 2);
          ctx.lineTo(ex + rx + 2, eyeY - ry - 2);
          ctx.lineTo(ex + rx + 2, eyeY - 1);
          ctx.quadraticCurveTo(ex, eyeY + 1.5, ex - rx - 2, eyeY - 1);
          ctx.closePath();
          ctx.fill();
        } else if (expr === "smug" || expr === "side") {
          ctx.fillStyle = skin;
          ctx.beginPath();
          ctx.moveTo(ex - rx - 2, eyeY - ry - 2);
          ctx.lineTo(ex + rx + 2, eyeY - ry - 2);
          ctx.lineTo(ex + rx + 2, eyeY - 4);
          ctx.quadraticCurveTo(ex, eyeY - 2.5, ex - rx - 2, eyeY - 4);
          ctx.closePath();
          ctx.fill();
        } else if (expr === "serious") {
          // Focused subtle upper lid (leave "neutral" alert and fully open!)
          const lidY = eyeY - ry * 0.32;
          ctx.fillStyle = skin;
          ctx.fillRect(ex - rx - 2, eyeY - ry - 2, rx * 2 + 4, Math.max(0, lidY - (eyeY - ry - 2)));
          ctx.strokeStyle = stroke;
          ctx.lineWidth = Math.max(2.0, detW * 0.85);
          ctx.beginPath();
          ctx.moveTo(ex - rx - 1, lidY);
          ctx.lineTo(ex + rx + 1, lidY);
          ctx.stroke();
        }
      } else if (expr === "angry") {
        ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
        ctx.beginPath();
        ctx.moveTo(ex - rx - 2, eyeY - ry - 2);
        ctx.lineTo(ex + rx + 2, eyeY - ry - 2);
        ctx.lineTo(ex + rx + 2, eyeY - (sx > 0 ? 4 : 0));
        ctx.lineTo(ex - rx - 2, eyeY - (sx > 0 ? 0 : 4));
        ctx.closePath();
        ctx.fill();
      } else if (expr === "tired") {
        ctx.fillStyle = "rgba(15, 23, 42, 0.24)";
        ctx.fillRect(ex - rx - 2, eyeY - ry - 2, rx * 2 + 4, ry * 0.95);
      } else if (expr === "smug" || expr === "side") {
        ctx.fillStyle = "rgba(15, 23, 42, 0.18)";
        ctx.fillRect(ex - rx - 2, eyeY - ry - 2, rx * 2 + 4, ry * 0.65);
      }

      if (halfBlink) {
        const lidY = eyeY - ry + ry * 2 * lidCover;
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.moveTo(ex - rx - 2, eyeY - ry - 2);
        ctx.lineTo(ex + rx + 2, eyeY - ry - 2);
        ctx.lineTo(ex + rx + 2, lidY);
        ctx.quadraticCurveTo(ex, lidY + 3.5, ex - rx - 2, lidY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Outer eye stroke + crisp upper eyelash
      ctx.strokeStyle = stroke;
      ctx.lineWidth = detW;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (halfBlink) {
        const lidY = eyeY - ry + ry * 2 * lidCover;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lashW;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(ex - rx, lidY);
        ctx.quadraticCurveTo(ex, lidY + 3.5, ex + rx, lidY);
        ctx.stroke();
      } else {
        const lashHalf = isSideView ? rx : (isBean ? rx : 10);
        ctx.lineWidth = lashW;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (expr === "angry") {
          ctx.moveTo(ex - sx * lashHalf, eyeY - 2);
          ctx.lineTo(ex + sx * (lashHalf + 1), eyeY - 7);
        } else if (expr === "serious") {
          ctx.moveTo(ex - lashHalf, eyeY - 5);
          ctx.lineTo(ex + lashHalf, eyeY - 5);
        } else if (expr === "tired") {
          ctx.moveTo(ex - lashHalf, eyeY - 1);
          ctx.lineTo(ex + lashHalf, eyeY - 1);
        } else if (expr === "smug" || expr === "side") {
          ctx.moveTo(ex - lashHalf, eyeY - 4);
          ctx.lineTo(ex + lashHalf, eyeY - 4);
        } else if (isSideView) {
          ctx.moveTo(ex - rx, eyeY - ry * 0.45);
          ctx.quadraticCurveTo(ex, eyeY - ry - 1.5, ex + rx, eyeY - ry * 0.45);
        } else {
          ctx.arc(ex, eyeY - 1, rx + 0.5, Math.PI * 1.1, Math.PI * 1.9);
        }
        ctx.stroke();
      }
    }

    // Expression-aware Eyebrows (tapered smooth curved brows in bean mode)
    const browHalfW = isSideView ? (isFarSideEye ? 6.5 : 9) : 11;
    const bEyeY = eyeY - actBrowLiftPx;
    if (isBean) {
      const innerSign = isSideView ? (sx < 0 ? 1 : -1) : -sx;
      const outerSign = -innerSign;
      const xIn = ex + innerSign * browHalfW;
      const xOut = ex + outerSign * browHalfW;
      if (expr === "happy" || expr === "whistle") {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 19, ex, bEyeY - 26, xOut, bEyeY - 20, hairColor, browBaseW);
      } else if (expr === "sad" || expr === "cry") {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 21.5, ex, bEyeY - 20.5, xOut, bEyeY - 15.5, hairColor, browBaseW);
      } else if (expr === "angry") {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 15.5, ex, bEyeY - 19.5, xOut, bEyeY - 23.5, hairColor, browBaseW);
      } else if (expr === "surprised" || expr === "shock" || expr === "pop") {
        const liftY = expr === "pop" ? 25 : 23;
        drawBeanTaperedBrow(ctx, xIn, bEyeY - liftY, ex, bEyeY - (liftY + 7), xOut, bEyeY - liftY, hairColor, browBaseW);
      } else if (expr === "scared") {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 24.5, ex, bEyeY - 25, xOut, bEyeY - 18, hairColor, browBaseW);
      } else if (expr === "curious") {
        const lift = sx > 0 ? -5 : 1;
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 19 + lift, ex, bEyeY - 23 + lift * 1.3, xOut, bEyeY - 19 + lift, hairColor, browBaseW);
      } else if (expr === "serious") {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 15, ex, bEyeY - 17, xOut, bEyeY - 16, hairColor, browBaseW);
      } else if (expr === "smug" || expr === "side") {
        if (sx > 0) {
          drawBeanTaperedBrow(ctx, xIn, bEyeY - 22, ex, bEyeY - 27, xOut, bEyeY - 21, hairColor, browBaseW);
        } else {
          drawBeanTaperedBrow(ctx, xIn, bEyeY - 16, ex, bEyeY - 18.5, xOut, bEyeY - 15.5, hairColor, browBaseW);
        }
      } else if (expr === "cool") {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 17.5, ex, bEyeY - 21, xOut, bEyeY - 17.5, hairColor, browBaseW);
      } else if (expr === "tired" || expr === "sleepy") {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 18, ex, bEyeY - 17.5, xOut, bEyeY - 13, hairColor, browBaseW);
      } else {
        drawBeanTaperedBrow(ctx, xIn, bEyeY - 19, ex, bEyeY - 23, xOut, bEyeY - 19.5, hairColor, browBaseW);
      }
    } else {
      ctx.strokeStyle = hairColor;
      ctx.lineWidth = browBaseW;
      ctx.lineCap = "round";
      ctx.beginPath();
      if (expr === "happy" || expr === "whistle") {
        ctx.moveTo(ex - browHalfW, bEyeY - 19);
        ctx.quadraticCurveTo(ex, bEyeY - 25, ex + browHalfW, bEyeY - 19);
      } else if (expr === "sad" || expr === "cry") {
        ctx.moveTo(ex - browHalfW, bEyeY - 18 - sx * 3.5);
        ctx.lineTo(ex + browHalfW, bEyeY - 18 + sx * 3.5);
      } else if (expr === "angry") {
        ctx.moveTo(ex - browHalfW, bEyeY - 19 + sx * 4.5);
        ctx.lineTo(ex + browHalfW, bEyeY - 19 - sx * 4.5);
      } else if (expr === "surprised" || expr === "shock" || expr === "pop") {
        const liftY = expr === "pop" ? 25 : 23;
        ctx.moveTo(ex - browHalfW, bEyeY - liftY);
        ctx.quadraticCurveTo(ex, bEyeY - (liftY + 7), ex + browHalfW, bEyeY - liftY);
      } else if (expr === "scared") {
        ctx.moveTo(ex - browHalfW, bEyeY - 21 - sx * 4);
        ctx.quadraticCurveTo(ex, bEyeY - 25, ex + browHalfW, bEyeY - 21 + sx * 4);
      } else if (expr === "curious") {
        const lift = sx > 0 ? -5 : 1;
        ctx.moveTo(ex - browHalfW, bEyeY - 19 + lift);
        ctx.quadraticCurveTo(ex, bEyeY - 22 + lift * 1.3, ex + browHalfW, bEyeY - 19 + lift);
      } else if (expr === "serious") {
        ctx.moveTo(ex - browHalfW, bEyeY - 14);
        ctx.lineTo(ex + browHalfW, bEyeY - 14);
      } else if (expr === "smug" || expr === "side") {
        if (sx > 0) {
          ctx.moveTo(ex - browHalfW, bEyeY - 22);
          ctx.quadraticCurveTo(ex, bEyeY - 27, ex + browHalfW, bEyeY - 21);
        } else {
          ctx.moveTo(ex - browHalfW, bEyeY - 16);
          ctx.lineTo(ex + browHalfW, bEyeY - 15);
        }
      } else if (expr === "cool") {
        ctx.moveTo(ex - browHalfW, bEyeY - 17);
        ctx.quadraticCurveTo(ex, bEyeY - 20, ex + browHalfW, bEyeY - 17);
      } else if (expr === "tired" || expr === "sleepy") {
        ctx.moveTo(ex - browHalfW, bEyeY - 15 - sx * 3);
        ctx.lineTo(ex + browHalfW, bEyeY - 15 + sx * 3);
      } else {
        ctx.moveTo(ex - browHalfW, bEyeY - 19);
        ctx.lineTo(ex + browHalfW, bEyeY - 19);
      }
      ctx.stroke();
    }
  }

  if (expr === "cool") {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = ink ? ink.secondaryW : 4.5;
    ctx.beginPath();
    if (isSideView) {
      ctx.moveTo(20 * sR - 10, eyeY - 2);
      ctx.lineTo(-20 * sR, eyeY - 2);
      ctx.moveTo(20 * sR + 10, eyeY - 2);
      ctx.lineTo(38 * sR - 6.5, eyeY - 2);
    } else {
      ctx.moveTo(-6 + lookShift, eyeY - 2);
      ctx.lineTo(6 + lookShift, eyeY - 2);
    }
    ctx.stroke();
  }

  if (expr === "cry") {
    for (const sx of [-1, 1]) {
      const tx = isSideView ? (sx < 0 ? 20 * sR : 38 * sR) : sx * eyeSpread + lookShift - sx * 3;
      const tw = isSideView && sx > 0 ? 0.68 : 1;
      ctx.save();
      ctx.fillStyle = "rgba(56, 189, 248, 0.78)";
      ctx.beginPath();
      ctx.moveTo(tx - 4.5 * tw, eyeY + 9);
      ctx.quadraticCurveTo(tx - 6.5 * tw, eyeY + 26, tx - 3 * tw, eyeY + 34);
      ctx.quadraticCurveTo(tx, eyeY + 37, tx + 3 * tw, eyeY + 34);
      ctx.quadraticCurveTo(tx + 6.5 * tw, eyeY + 26, tx + 4.5 * tw, eyeY + 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(224, 242, 254, 0.85)";
      ctx.beginPath();
      ctx.arc(tx - 1, eyeY + 22, 1.8 * tw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Blush suppressed in clean bean mode (per reference characters.md: 0 blush)
  if (!isBean && face.blush) {
    ctx.fillStyle = "rgba(244, 114, 182, 0.35)";
    if (isSideView) {
      ctx.beginPath();
      ctx.ellipse(16 * sR, headY + 14, 10, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (const sx of [-1, 1]) {
        const bx = sx * 36 + lookShift * 0.6;
        ctx.beginPath();
        ctx.ellipse(bx, headY + 14, 11, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Minimal nose: omitted in front/3-4 view and bean sideView (keeps clean round bean silhouette)
  if (isSideView && !isBean) {
      const nx = headR * 0.80;
      const ny = eyeY + 5;
      const tipX = Math.max(nx + 12, headR + 7);
      ctx.save();
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.moveTo(nx - 4, ny - 1);
      ctx.quadraticCurveTo(nx + 6, ny + 1, tipX, ny + 4);
      ctx.quadraticCurveTo(tipX + 2, ny + 8, nx + 2, ny + 10);
      ctx.lineTo(nx - 4, ny + 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = noseW;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.quadraticCurveTo(nx + 6, ny + 1, tipX, ny + 4);
      ctx.quadraticCurveTo(tipX + 1.5, ny + 8, nx + 2, ny + 9.5);
      ctx.stroke();
      ctx.restore();
  }

  // Mouth (talking vs expressions)
  ctx.fillStyle = "#7a2323";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = ink ? ink.detailW : 3.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const hasAmp = typeof speechAmp === "number" && Number.isFinite(speechAmp);
  const amp = talking ? (hasAmp ? Math.max(0, Math.min(1, speechAmp)) : Math.abs(Math.sin(t * 14 + ph))) : 0;

  if (talking && amp >= 0.08) {
    drawTalkingMouth(ctx, { mouthX, mouthY, expr, amp, hasAmp, t, seed, isSideView, isBean });
  } else if (expr === "happy") {
    if (isBean) {
      ctx.beginPath();
      ctx.arc(mouthX, mouthY - 5, 13.5, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(mouthX, mouthY - 4, 14, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(mouthX - 8, mouthY - 3, 16, 4);
    }
  } else if (expr === "surprised" || expr === "shock") {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 2, expr === "shock" ? 11.5 : 10, expr === "shock" ? 15 : 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === "pop") {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 3, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === "scared") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 13, mouthY + 3);
    ctx.bezierCurveTo(mouthX - 6, mouthY - 4, mouthX + 6, mouthY + 10, mouthX + 13, mouthY + 3);
    ctx.bezierCurveTo(mouthX + 6, mouthY + 13, mouthX - 6, mouthY + 6, mouthX - 13, mouthY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expr === "cry") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 12, mouthY + 9);
    ctx.quadraticCurveTo(mouthX, mouthY - 3, mouthX + 12, mouthY + 9);
    ctx.quadraticCurveTo(mouthX, mouthY + 4, mouthX - 12, mouthY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expr === "sad") {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY + 12, 12, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  } else if (expr === "angry") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 13, mouthY + 5);
    ctx.quadraticCurveTo(mouthX, mouthY - 4, mouthX + 13, mouthY + 5);
    ctx.stroke();
  } else if (expr === "curious") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 8, mouthY + 2);
    ctx.quadraticCurveTo(mouthX + 2, mouthY + 4 + actMouthCornerPx * 0.2, mouthX + 10, mouthY - 2 - actMouthCornerPx * 0.5);
    ctx.stroke();
  } else if (expr === "side") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 10, mouthY + 3);
    ctx.quadraticCurveTo(mouthX - 1, mouthY - 1, mouthX + 10, mouthY + 2);
    ctx.stroke();
  } else if (expr === "whistle") {
    ctx.beginPath();
    ctx.ellipse(mouthX + 4, mouthY + 2, 4.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === "serious") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 11, mouthY + 2);
    ctx.lineTo(mouthX + 11, mouthY + 2);
    ctx.stroke();
  } else if (expr === "smug" || expr === "cool") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 10, mouthY + 2);
    ctx.quadraticCurveTo(mouthX + 2, mouthY + 4, mouthX + 13, mouthY - 5 - actMouthCornerPx * 0.5);
    ctx.stroke();
  } else if (expr === "tired") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 8, mouthY + 3);
    ctx.quadraticCurveTo(mouthX, mouthY + 1, mouthX + 8, mouthY + 4);
    ctx.stroke();
  } else if (expr === "sleepy") {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 3, 6.5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Genuinely neutral/deadpan closed mouth (flat line, no unintended smiling arc).
    ctx.beginPath();
    ctx.moveTo(mouthX - 10, mouthY + 2 - actMouthCornerPx * 0.45);
    ctx.quadraticCurveTo(mouthX, mouthY + 2 + actMouthCornerPx * 0.45, mouthX + 10, mouthY + 2 - actMouthCornerPx * 0.45);
    ctx.stroke();
  }
}

function drawIndicator(ctx, { indicator, headY, headR, lookShift, hatClearance, isBackView, isSideView = false, stroke, t, ph, facingSign = 1, ink = null }) {
  if (!indicator) return;
  const bob = Math.sin(t * 6 + ph) * 5;
  const topY = headY - hatClearance;
  const detW = ink ? ink.detailW : 3;
  const secW = ink ? ink.secondaryW : 4;

  if (indicator === "glow_nose" && !isBackView) {
    const nx = isSideView ? headR * 0.92 : lookShift * 0.7;
    const ny = isSideView ? headY + 4 : headY + 8;
    const g = ctx.createRadialGradient(nx, ny, 3, nx, ny, 36);
    g.addColorStop(0, "rgba(255, 59, 48, 0.95)");
    g.addColorStop(0.45, "rgba(255, 107, 90, 0.5)");
    g.addColorStop(1, "rgba(255, 59, 48, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(nx, ny, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff3b30";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    ctx.beginPath();
    ctx.arc(nx, ny, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    ctx.beginPath();
    ctx.arc(nx - 3, ny - 3, 2.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (indicator === "question" || indicator === "exclamation") {
    const sym = indicator === "question" ? "?" : "!";
    const col = indicator === "question" ? "#facc15" : "#ef4444";
    const iy = topY - 22 + bob;
    ctx.save();
    ctx.translate(0, iy);
    if (facingSign < 0) ctx.scale(-1, 1);
    ctx.font = "800 54px Kanit, sans-serif";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#ffffff";
    ctx.strokeText(sym, 0, 0);
    ctx.lineWidth = 6;
    ctx.strokeStyle = stroke;
    ctx.strokeText(sym, 0, 0);
    ctx.fillStyle = col;
    ctx.fillText(sym, 0, 0);
    ctx.restore();
  } else if (indicator === "sweat") {
    const sx = headR + 18;
    const sy = headY - headR * 0.44 + bob * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx, sy - 22);
    ctx.quadraticCurveTo(sx + 16, sy + 2, sx, sy + 11);
    ctx.quadraticCurveTo(sx - 16, sy + 2, sx, sy - 22);
    ctx.closePath();
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 7.5;
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = detW;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.arc(sx - 3.5, sy - 2, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (indicator === "heart") {
    const hy = topY - 34 + bob;
    ctx.save();
    ctx.fillStyle = "#fb7185";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    ctx.beginPath();
    ctx.moveTo(0, hy - 4);
    ctx.bezierCurveTo(6, hy - 18, 24, hy - 12, 20, hy + 2);
    ctx.bezierCurveTo(17, hy + 10, 6, hy + 14, 0, hy + 19);
    ctx.bezierCurveTo(-6, hy + 14, -17, hy + 10, -20, hy + 2);
    ctx.bezierCurveTo(-24, hy - 12, -6, hy - 18, 0, hy - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
    ctx.beginPath();
    ctx.arc(-9, hy - 6, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (indicator === "anger_vein") {
    const vx = (facingSign < 0 ? -1 : 1) * headR * 0.56;
    const vy = headY - headR * 0.58;
    const pulse = 1 + 0.12 * Math.sin(t * 14);
    const arm = 16;
    const curve = 4.5;
    const traceVein = () => {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + Math.PI / 4;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const px = -sin;
        const py = cos;
        const x0 = cos * curve;
        const y0 = sin * curve;
        const x1 = cos * arm + px * curve * 0.8;
        const y1 = sin * arm + py * curve * 0.8;
        const cx = cos * (arm * 0.5) - px * curve * 0.7;
        const cy = sin * (arm * 0.5) - py * curve * 0.7;
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
      }
    };
    ctx.save();
    ctx.translate(vx, vy);
    ctx.scale(pulse, pulse);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // White outer outline for crisp contrast against hair/background
    traceVein();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = detW + 6;
    ctx.stroke();
    // Red popping 4-arc vein
    traceVein();
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = detW + 1.5;
    ctx.stroke();
    ctx.restore();
  } else if (indicator === "sweat_drops") {
    const side = facingSign < 0 ? -1 : 1;
    const originX = side * headR * 0.68;
    const originY = headY - headR * 0.48;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const phase = ((t * 2.4 + ph * 0.2 + i * 0.33) % 1 + 1) % 1;
      const dist = 12 + phase * 34;
      const angle = (i - 1) * 0.42 - 0.35;
      const dx = side * Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist + phase * phase * 18;
      const sz = (1 - 0.35 * phase) * (i === 1 ? 1.15 : 0.9);
      const alpha = phase > 0.75 ? (1 - phase) / 0.25 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0.15, alpha);
      ctx.translate(originX + dx, originY + dy);
      ctx.rotate(side * (0.45 + angle * 0.5));
      ctx.scale(sz, sz);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(10, 2, 0, 8);
      ctx.quadraticCurveTo(-10, 2, 0, -14);
      ctx.closePath();
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1.8, detW * 0.75);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-2, -1, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  } else if (indicator === "shock_lines") {
    const jitter = 1 + 0.06 * Math.sin(t * 22 + ph);
    const angles = [-Math.PI * 0.86, -Math.PI * 0.68, -Math.PI * 0.5, -Math.PI * 0.32, -Math.PI * 0.14];
    const lengths = [34, 46, 54, 46, 34];
    ctx.save();
    ctx.translate(0, headY - headR * 0.05);
    ctx.lineJoin = "round";
    for (let i = 0; i < 5; i++) {
      const ang = angles[i];
      const r0 = headR + 10;
      const r1 = r0 + lengths[i] * jitter;
      const spread = 0.085;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang - spread) * r0, Math.sin(ang - spread) * r0);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.lineTo(Math.cos(ang + spread) * r0, Math.sin(ang + spread) * r0);
      ctx.closePath();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = Math.max(2.5, detW * 0.9);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else if (indicator === "gloom_lines") {
    const topForehead = headY - headR * 0.72;
    const wave = Math.sin(t * 3.5 + ph) * 3;
    ctx.save();
    // Subtle dark-blue gloom wash across forehead
    const grad = ctx.createLinearGradient(0, topForehead - 6, 0, topForehead + 38);
    grad.addColorStop(0, "rgba(30, 58, 138, 0.36)");
    grad.addColorStop(1, "rgba(30, 58, 138, 0)");
    ctx.fillStyle = grad;
    roundRect(ctx, -headR * 0.62, topForehead - 4, headR * 1.24, 42, 12);
    ctx.fill();
    // 4 dark-blue vertical gloom shadow lines
    const xs = [-headR * 0.36, -headR * 0.12, headR * 0.12, headR * 0.36];
    ctx.strokeStyle = "#1e3a8a";
    ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      const lx = xs[i];
      const len = (i === 1 || i === 2 ? 36 : 28) + (i % 2 === 0 ? wave : -wave * 0.6);
      ctx.lineWidth = i === 1 || i === 2 ? 4.2 : 3.2;
      ctx.beginPath();
      ctx.moveTo(lx, topForehead + 2);
      ctx.lineTo(lx, topForehead + len);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawHandItem(ctx, item, x, y, stroke, itemOpts = {}) {
  if (!item) return;
  ctx.save();
  ctx.translate(x, y);
  const angle = Number(itemOpts.angle ?? 0);
  ctx.lineWidth = Number(itemOpts.lineWidth) || 4;
  ctx.strokeStyle = stroke;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (item === "magnifier") {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, -26);
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#451a03";
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.fillStyle = "rgba(186, 230, 253, 0.8)";
    ctx.strokeStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(24, -44, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (item === "coffee_cup") {
    if (angle) ctx.rotate(angle);
    ctx.fillStyle = "#f8fafc";
    roundRect(ctx, -16, -34, 32, 36, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#b45309";
    ctx.fillRect(-14, -22, 28, 14);
    ctx.fillStyle = "#451a03";
    roundRect(ctx, -19, -42, 38, 10, 4);
    ctx.fill();
    ctx.stroke();
  } else if (item === "bottle_beer") {
    if (angle) ctx.rotate(angle);
    ctx.fillStyle = "#15803d";
    roundRect(ctx, -11, -30, 22, 36, 5);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, -5, -48, 10, 20, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-10, -20, 20, 14);
    ctx.fillStyle = "#d97706";
    roundRect(ctx, -6, -52, 12, 6, 2);
    ctx.fill();
    ctx.stroke();
  } else if (item === "bottle_liquor") {
    if (angle) ctx.rotate(angle);
    ctx.fillStyle = "#78350f";
    roundRect(ctx, -14, -30, 28, 36, 5);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, -5, -46, 10, 18, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(-11, -22, 22, 16);
    ctx.fillStyle = "#d97706";
    roundRect(ctx, -6, -50, 12, 6, 2);
    ctx.fill();
    ctx.stroke();
  } else if (item === "clipboard") {
    ctx.fillStyle = "#92400e";
    roundRect(ctx, -26, -54, 52, 66, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-20, -44, 40, 48);
    ctx.fillStyle = "#94a3b8";
    roundRect(ctx, -12, -60, 24, 12, 3);
    ctx.fill();
    ctx.stroke();
  } else if (item === "phone") {
    ctx.fillStyle = "#1e293b";
    roundRect(ctx, -14, -36, 28, 44, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(-10, -30, 20, 32);
  } else if (item === "briefcase") {
    ctx.fillStyle = "#5c3a21";
    roundRect(ctx, -36, 0, 72, 50, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-8, 16, 16, 10);
  } else if (item === "flashlight") {
    ctx.fillStyle = "#334155";
    roundRect(ctx, -10, -14, 48, 20, 5);
    ctx.fill();
    ctx.stroke();
    // Glowing beam cone
    const grad = ctx.createLinearGradient(36, -4, 190, -4);
    grad.addColorStop(0, "rgba(254, 240, 138, 0.55)");
    grad.addColorStop(1, "rgba(254, 240, 138, 0.0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(36, -14);
    ctx.lineTo(190, -68);
    ctx.lineTo(190, 60);
    ctx.lineTo(36, 6);
    ctx.closePath();
    ctx.fill();
  } else if (item === "book") {
    ctx.fillStyle = "#2563eb";
    roundRect(ctx, -24, -46, 48, 56, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fefce8";
    ctx.fillRect(14, -42, 6, 48);
  } else if (item === "frying_pan") {
    ctx.fillStyle = "#1e293b";
    roundRect(ctx, -8, -10, 44, 14, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.ellipse(54, -4, 34, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (item === "gift_box") {
    ctx.fillStyle = "#ef4444";
    roundRect(ctx, -28, -48, 56, 54, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-6, -48, 12, 54);
    ctx.fillRect(-28, -26, 56, 12);
  } else if (item === "key") {
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, -10, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12, -10);
    ctx.lineTo(44, -10);
    ctx.moveTo(34, -10);
    ctx.lineTo(34, 2);
    ctx.moveTo(42, -10);
    ctx.lineTo(42, 2);
    ctx.stroke();
  } else if (item === "thai_sword") {
    const tNow = Number(itemOpts.t ?? 0);
    ctx.rotate(0.32 + angle);

    // Dark wrapped hilt
    ctx.fillStyle = "#1c1917";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.5;
    roundRect(ctx, -5.5, -6, 11, 34, 4);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#57534e";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let wy = 0; wy <= 20; wy += 6) {
      ctx.moveTo(-4, wy);
      ctx.lineTo(4, wy + 4);
    }
    ctx.stroke();

    // Brass pommel cap
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    roundRect(ctx, -7, 24, 14, 9, 4);
    ctx.fill();
    ctx.stroke();

    // Brass guard & collar ferrule
    ctx.fillStyle = "#f59e0b";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.5;
    roundRect(ctx, -15, -13, 30, 9, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(-10, -11.5, 16, 2.5);
    ctx.fillStyle = "#d97706";
    roundRect(ctx, -7, -20, 14, 8, 2.5);
    ctx.fill();
    ctx.stroke();

    // Curved single-edged Thai blade
    const traceBlade = () => {
      ctx.beginPath();
      ctx.moveTo(-4, -19);
      ctx.quadraticCurveTo(-2, -68, 14, -116);
      ctx.lineTo(26, -126);
      ctx.quadraticCurveTo(11, -72, 6, -19);
      ctx.closePath();
    };
    ctx.fillStyle = "#e2e8f0";
    traceBlade();
    ctx.fill();

    ctx.save();
    traceBlade();
    ctx.clip();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-4, -19);
    ctx.quadraticCurveTo(-2, -68, 14, -116);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(6, -19);
    ctx.quadraticCurveTo(11, -72, 26, -126);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.6;
    traceBlade();
    ctx.stroke();

    if (tNow >= 0) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(3, -54);
      ctx.lineTo(10, -82);
      ctx.stroke();
    }
  } else if (item === "wooden_staff") {
    const tNow = Number(itemOpts.t ?? 0);
    const pulse = 0.85 + 0.15 * Math.sin(tNow * 4.5);
    ctx.rotate(0.2 + angle);

    // Long wooden shaft
    ctx.fillStyle = "#78350f";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.6;
    roundRect(ctx, -5.5, -112, 11, 222, 5);
    ctx.fill();
    ctx.stroke();

    // Wood grain highlight + knots
    ctx.fillStyle = "#b45309";
    ctx.fillRect(-2.5, -108, 3.5, 214);
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-2, 42);
    ctx.quadraticCurveTo(2, 48, -1, 56);
    ctx.moveTo(-1, -56);
    ctx.quadraticCurveTo(2, -48, -2, -42);
    ctx.stroke();

    // Dark grip wrap
    ctx.fillStyle = "#292524";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    roundRect(ctx, -6.5, -16, 13, 32, 3);
    ctx.fill();
    ctx.stroke();

    // Bottom brass ferrule & upper brass collar
    ctx.fillStyle = "#d97706";
    roundRect(ctx, -6.5, 98, 13, 14, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f59e0b";
    roundRect(ctx, -8.5, -118, 17, 11, 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(-5, -116, 8, 3);

    // Radiant glow halo + glowing finial orb
    const tipY = -132;
    const glowR = 32 * pulse;
    const glow = ctx.createRadialGradient(0, tipY, 2, 0, tipY, glowR);
    glow.addColorStop(0, "rgba(254, 249, 195, 0.92)");
    glow.addColorStop(0.45, "rgba(250, 204, 21, 0.5)");
    glow.addColorStop(0.75, "rgba(56, 189, 248, 0.2)");
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, tipY, glowR, 0, Math.PI * 2);
    ctx.fill();

    const orbGrad = ctx.createRadialGradient(-3, tipY - 3, 1, 0, tipY, 11);
    orbGrad.addColorStop(0, "#ffffff");
    orbGrad.addColorStop(0.5, "#fef08a");
    orbGrad.addColorStop(1, "#f59e0b");
    ctx.fillStyle = orbGrad;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, tipY, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Brass prongs cradling the orb
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 7, -116);
      ctx.quadraticCurveTo(sx * 15, -125, sx * 10, -135);
      ctx.stroke();
    }
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2.6;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 7, -116);
      ctx.quadraticCurveTo(sx * 15, -125, sx * 10, -135);
      ctx.stroke();
    }
  } else if (item === "credit_card") {
    if (angle) ctx.rotate(angle);
    ctx.rotate(-0.14);
    ctx.fillStyle = "#2563eb";
    roundRect(ctx, -22, -28, 46, 30, 6);
    ctx.fill();
    ctx.stroke();
    // Dark magnetic strip & gold EMV chip
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-19, -22, 40, 6);
    ctx.fillStyle = "#facc15";
    roundRect(ctx, -16, -12, 12, 9, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-16, -1, 28, 3.5);
  } else if (item === "banknote_stack") {
    if (angle) ctx.rotate(angle);
    for (let i = 2; i >= 0; i--) {
      const ox = (i - 1) * 3;
      const oy = (i - 1) * 4;
      ctx.fillStyle = i === 0 ? "#22c55e" : "#16a34a";
      roundRect(ctx, -24 + ox, -26 + oy, 48, 26, 4);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#fef9c3";
    ctx.fillRect(-7, -28, 14, 28);
    ctx.strokeRect(-7, -28, 14, 28);
  } else if (item === "coin_pile") {
    if (angle) ctx.rotate(angle);
    const drawCoin = (cx, cy) => {
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.ellipse(cx, cy, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.ellipse(cx, cy - 3.5, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    for (let i = 0; i < 4; i++) drawCoin(-8, -2 - i * 6.5);
    for (let i = 0; i < 3; i++) drawCoin(10, 0 - i * 6.5);
  } else if (item === "receipt_bill") {
    if (angle) ctx.rotate(angle);
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(-16, -44);
    ctx.lineTo(18, -44);
    ctx.lineTo(18, 4);
    ctx.lineTo(11, -1);
    ctx.lineTo(4, 5);
    ctx.lineTo(-3, -1);
    ctx.lineTo(-10, 5);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#475569";
    ctx.fillRect(-10, -36, 22, 4.5);
    ctx.fillRect(-10, -26, 17, 4);
    ctx.fillRect(-10, -17, 20, 4);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(-10, -8, 22, 5);
  } else if (item === "piggy_bank") {
    if (angle) ctx.rotate(angle);
    ctx.fillStyle = "#f472b6";
    ctx.fillRect(-14, -6, 8, 11);
    ctx.strokeRect(-14, -6, 8, 11);
    ctx.fillRect(6, -6, 8, 11);
    ctx.strokeRect(6, -6, 8, 11);
    ctx.beginPath();
    ctx.ellipse(0, -16, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f9a8d4";
    ctx.beginPath();
    ctx.ellipse(21, -14, 6, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(0, -33, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = stroke;
    ctx.beginPath();
    ctx.arc(10, -20, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (item === "calculator") {
    if (angle) ctx.rotate(angle);
    ctx.fillStyle = "#334155";
    roundRect(ctx, -18, -42, 36, 48, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#bbf7d0";
    ctx.fillRect(-12, -36, 24, 11);
    ctx.strokeRect(-12, -36, 24, 11);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = r === 2 && c === 2 ? "#f97316" : "#e2e8f0";
        ctx.fillRect(-11 + c * 8.5, -20 + r * 8, 6, 5.5);
      }
    }
  } else if (item === "document_contract") {
    if (angle) ctx.rotate(angle);
    ctx.fillStyle = "#fffdf5";
    roundRect(ctx, -20, -48, 40, 54, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#475569";
    ctx.fillRect(-14, -40, 28, 4.5);
    ctx.fillRect(-14, -30, 22, 4);
    ctx.fillRect(-14, -21, 25, 4);
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(8, -6, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawScrunchy(ctx, cx, cy, angle, stroke, isAtmosBack, styleOpts = {}) {
  const { ink = null } = styleOpts;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = isAtmosBack ? "#7f1d1d" : "#ef4444";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = ink ? ink.secondaryW : 3.5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-14, -3);
  ctx.quadraticCurveTo(-15, -10, -6, -8);
  ctx.quadraticCurveTo(0, -11, 6, -8);
  ctx.quadraticCurveTo(15, -10, 14, -3);
  ctx.quadraticCurveTo(16, 5, 6, 6);
  ctx.quadraticCurveTo(0, 9, -6, 6);
  ctx.quadraticCurveTo(-16, 5, -14, -3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = isAtmosBack ? "rgba(255, 255, 255, 0.16)" : "rgba(127, 29, 29, 0.48)";
  ctx.lineWidth = ink ? ink.foldW : 2;
  ctx.beginPath();
  ctx.moveTo(-9, -1);
  ctx.quadraticCurveTo(0, 2, 9, -1);
  ctx.stroke();
  ctx.restore();
}

function drawPonytailTail(ctx, px, py, headR, mode, backHairFill, stroke, isAtmosBack, styleOpts = {}) {
  const { ink = null, isBean = false } = styleOpts;
  const outerW = ink ? ink.outerW : 5;
  const foldW = ink ? ink.foldW : 2.2;
  const inkRing = ink?.useInkRing ? ink.inkRing : null;
  const ringW = outerW + 2.6 * (ink?.inkW ?? 1);
  const strandStroke = isAtmosBack
    ? "rgba(255, 255, 255, 0.12)"
    : isBean
      ? "rgba(36, 20, 43, 0.16)"
      : "rgba(15, 23, 42, 0.28)";
  const glossStroke = isAtmosBack
    ? "rgba(255, 255, 255, 0.14)"
    : (ink?.darkRim && isDarkHexSurface(backHairFill) ? ink.darkRim : "rgba(255, 255, 255, 0.28)");
  ctx.save();
  ctx.fillStyle = backHairFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = outerW;
  ctx.lineJoin = "round";

  if (mode === "side") {
    // High/side-swept ponytail peeking cleanly behind head in front view
    ctx.beginPath();
    ctx.moveTo(px + 6, py);
    ctx.bezierCurveTo(px - 36, py - 8, px - 58, py + 34, px - 38, py + 94);
    ctx.quadraticCurveTo(px - 26, py + 114, px - 14, py + 122);
    ctx.quadraticCurveTo(px - 10, py + 102, px - 4, py + 96);
    ctx.quadraticCurveTo(px + 4, py + 106, px + 10, py + 114);
    ctx.bezierCurveTo(px + 20, py + 76, px + 18, py + 32, px + 10, py + 6);
    ctx.closePath();
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.stroke();

    // Flowing strand contour lines
    ctx.strokeStyle = strandStroke;
    ctx.lineWidth = foldW;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px - 6, py + 10);
    ctx.bezierCurveTo(px - 32, py + 24, px - 34, py + 68, px - 14, py + 104);
    if (!isBean) {
      ctx.moveTo(px + 2, py + 16);
      ctx.bezierCurveTo(px - 10, py + 44, px - 8, py + 74, px + 2, py + 96);
    }
    ctx.stroke();

    // Glossy curve highlight
    ctx.strokeStyle = glossStroke;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(px - 12, py + 10);
    ctx.quadraticCurveTo(px - 34, py + 24, px - 34, py + 52);
    ctx.stroke();

    drawScrunchy(ctx, px + 4, py + 3, -0.55, stroke, isAtmosBack, { ink });
  } else {
    // Centered back-view ponytail draping smoothly down over neck & upper back
    ctx.beginPath();
    ctx.moveTo(px - 8, py + 4);
    ctx.bezierCurveTo(px - 32, py + 24, px - 34, py + 68, px - 20, py + 106);
    ctx.quadraticCurveTo(px - 11, py + 94, px - 5, py + 114);
    ctx.quadraticCurveTo(px + 2, py + 96, px + 8, py + 112);
    ctx.quadraticCurveTo(px + 14, py + 92, px + 22, py + 104);
    ctx.bezierCurveTo(px + 34, py + 66, px + 32, py + 24, px + 8, py + 4);
    ctx.closePath();
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = strandStroke;
    ctx.lineWidth = foldW;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px - 6, py + 16);
    ctx.quadraticCurveTo(px - 18, py + 52, px - 10, py + 92);
    ctx.moveTo(px + 6, py + 16);
    ctx.quadraticCurveTo(px + 18, py + 52, px + 10, py + 90);
    ctx.stroke();

    ctx.strokeStyle = glossStroke;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(px - 12, py + 26);
    ctx.quadraticCurveTo(px - 20, py + 44, px - 14, py + 64);
    ctx.stroke();

    drawScrunchy(ctx, px, py + 2, 0, stroke, isAtmosBack, { ink });
  }
  ctx.restore();
}

function drawTopBun(ctx, headY, headR, backHairFill, stroke, isAtmosBack, effectiveRim, styleOpts = {}) {
  const { ink = null, isBean = false } = styleOpts;
  const outerW = ink ? ink.outerW : 5;
  const secW = ink ? ink.secondaryW : 4.5;
  const detW = ink ? ink.detailW : 2.8;
  const foldW = ink ? ink.foldW : 2.4;
  const inkRing = ink?.useInkRing ? ink.inkRing : null;
  const ringW = outerW + 2.6 * (ink?.inkW ?? 1);
  const bunY = headY - headR - 15;
  const strandStroke = isAtmosBack
    ? "rgba(255, 255, 255, 0.14)"
    : isBean
      ? "rgba(36, 20, 43, 0.16)"
      : "rgba(15, 23, 42, 0.3)";
  ctx.save();
  // Base wrap collar at crown root
  ctx.fillStyle = backHairFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = secW;
  ctx.beginPath();
  ctx.ellipse(0, headY - headR + 1, 17, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sculpted top-knot bun
  ctx.lineWidth = outerW;
  ctx.beginPath();
  ctx.ellipse(0, bunY, 26, 21, 0, 0, Math.PI * 2);
  if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
  ctx.fill();
  ctx.stroke();

  // Braided wrap contour lines
  ctx.strokeStyle = strandStroke;
  ctx.lineWidth = foldW;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-18, bunY + 6);
  ctx.quadraticCurveTo(-2, bunY - 4, 18, bunY - 8);
  if (!isBean) {
    ctx.moveTo(-14, bunY - 9);
    ctx.quadraticCurveTo(4, bunY - 14, 16, bunY + 4);
    ctx.moveTo(-10, bunY + 13);
    ctx.quadraticCurveTo(6, bunY + 6, 20, bunY + 9);
  }
  ctx.stroke();

  // Glossy bun highlight
  ctx.strokeStyle = isAtmosBack
    ? (effectiveRim || "rgba(255, 255, 255, 0.18)")
    : (ink?.darkRim && isDarkHexSurface(backHairFill) ? ink.darkRim : "rgba(255, 255, 255, 0.28)");
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, bunY, 17, Math.PI * 1.15, Math.PI * 1.55);
  ctx.stroke();

  // Gold/wooden ornamental hairpin with dark outline and bead finial
  ctx.lineCap = "round";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-32, bunY - 8);
  ctx.lineTo(32, bunY + 8);
  ctx.stroke();

  ctx.strokeStyle = isAtmosBack ? "#b45309" : "#d97706";
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(-32, bunY - 8);
  ctx.lineTo(32, bunY + 8);
  ctx.stroke();

  ctx.strokeStyle = isAtmosBack ? "#d97706" : "#fbbf24";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-26, bunY - 7.5);
  ctx.lineTo(24, bunY + 5);
  ctx.stroke();

  ctx.fillStyle = isAtmosBack ? "#d97706" : "#fde68a";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = detW;
  ctx.beginPath();
  ctx.arc(-32, bunY - 8, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function traceFrontBangsPath(ctx, hairStyle, headY, headR, offsetY = 0, bangShift = 0) {
  const y = headY + offsetY;
  ctx.beginPath();
  if (hairStyle === "bob") {
    ctx.arc(0, y - 4, headR + 6, Math.PI * 0.96, Math.PI * 2.04);
    ctx.quadraticCurveTo(headR + 4, y + 10, headR - 2, y + 22);
    ctx.quadraticCurveTo(headR - 11 + bangShift * 0.3, y + 4, headR * 0.72 + bangShift * 0.5, y - 16);
    ctx.quadraticCurveTo(headR * 0.56 + bangShift * 0.7, y - 12, headR * 0.44 + bangShift * 0.8, y - 20);
    ctx.quadraticCurveTo(headR * 0.28 + bangShift * 0.9, y - 12, headR * 0.16 + bangShift, y - 15);
    ctx.lineTo(headR * 0.04 + bangShift, y - 23);
    ctx.lineTo(-headR * 0.08 + bangShift, y - 14);
    ctx.quadraticCurveTo(-headR * 0.24 + bangShift * 0.9, y - 12, -headR * 0.42 + bangShift * 0.8, y - 20);
    ctx.quadraticCurveTo(-headR * 0.56 + bangShift * 0.7, y - 12, -headR * 0.72 + bangShift * 0.5, y - 16);
    ctx.quadraticCurveTo(-(headR - 11) + bangShift * 0.3, y + 4, -(headR - 2), y + 22);
    ctx.quadraticCurveTo(-(headR + 4), y + 10, -(headR + 6), y - 4);
  } else if (hairStyle === "long") {
    ctx.arc(0, y - 4, headR + 6, Math.PI * 0.96, Math.PI * 2.04);
    ctx.quadraticCurveTo(headR * 0.7 + bangShift * 0.6, y - 12, headR * 0.46 + bangShift * 0.8, y - 17);
    ctx.quadraticCurveTo(headR * 0.22 + bangShift * 0.9, y - 21, bangShift, y - 38);
    ctx.quadraticCurveTo(-headR * 0.22 + bangShift * 0.9, y - 21, -headR * 0.46 + bangShift * 0.8, y - 17);
    ctx.quadraticCurveTo(-headR * 0.7 + bangShift * 0.6, y - 12, -(headR + 6), y - 2);
  } else if (hairStyle === "ponytail" || hairStyle === "bun") {
    ctx.arc(0, y - 4, headR + 5.5, Math.PI * 0.96, Math.PI * 2.04);
    ctx.quadraticCurveTo(headR + 2, y + 10, headR - 7, y + 24);
    ctx.quadraticCurveTo(headR - 11 + bangShift * 0.3, y + 8, headR * 0.8 + bangShift * 0.5, y - 14);
    ctx.quadraticCurveTo(headR * 0.42 + bangShift * 0.8, y - 34, bangShift, y - 27);
    ctx.quadraticCurveTo(-headR * 0.42 + bangShift * 0.8, y - 34, -headR * 0.8 + bangShift * 0.5, y - 14);
    ctx.quadraticCurveTo(-(headR - 11) + bangShift * 0.3, y + 8, -(headR - 7), y + 24);
    ctx.quadraticCurveTo(-(headR + 2), y + 10, -(headR + 5.5), y - 4);
  } else if (hairStyle === "spiky") {
    ctx.moveTo(-(headR + 6), y - 2);
    ctx.lineTo(-headR - 14, y - 18);
    ctx.lineTo(-headR - 1, y - 24);
    ctx.lineTo(-headR - 12, y - 40);
    ctx.lineTo(-headR * 0.72, y - headR * 0.62);
    ctx.lineTo(-headR * 0.68, y - headR - 16);
    ctx.lineTo(-headR * 0.3, y - headR - 4);
    ctx.lineTo(-headR * 0.02 + bangShift * 0.5, y - headR - 30);
    ctx.lineTo(headR * 0.3, y - headR - 4);
    ctx.lineTo(headR * 0.68, y - headR - 18);
    ctx.lineTo(headR * 0.72, y - headR * 0.62);
    ctx.lineTo(headR + 12, y - 38);
    ctx.lineTo(headR + 1, y - 22);
    ctx.lineTo(headR + 14, y - 16);
    ctx.lineTo(headR + 6, y - 2);
    ctx.lineTo(headR * 0.84 + bangShift * 0.4, y - 25);
    ctx.lineTo(headR * 0.56 + bangShift * 0.6, y - 35);
    ctx.lineTo(headR * 0.34 + bangShift * 0.7, y - 31);
    ctx.lineTo(headR * 0.22 + bangShift * 0.8, y - 44);
    ctx.lineTo(bangShift, y - 32);
    ctx.lineTo(-headR * 0.22 + bangShift * 0.8, y - 44);
    ctx.lineTo(-headR * 0.36 + bangShift * 0.7, y - 31);
    ctx.lineTo(-headR * 0.58 + bangShift * 0.6, y - 35);
    ctx.lineTo(-headR * 0.84 + bangShift * 0.4, y - 25);
  } else {
    // short: clean asymmetric swept bangs + ear-sideburns + subtle crown tuft
    ctx.moveTo(-(headR + 5.5), y - 4);
    ctx.bezierCurveTo(-(headR + 7), y - headR * 0.72, -headR * 0.64, y - headR - 6, -headR * 0.08 + bangShift * 0.4, y - headR - 5);
    ctx.quadraticCurveTo(headR * 0.05 + bangShift * 0.4, y - headR - 17, headR * 0.22 + bangShift * 0.4, y - headR - 6);
    ctx.bezierCurveTo(headR * 0.68, y - headR - 3, headR + 7, y - headR * 0.68, headR + 5.5, y - 4);
    ctx.lineTo(headR - 1, y + 12);
    ctx.quadraticCurveTo(headR - 10 + bangShift * 0.3, y + 2, headR * 0.78 + bangShift * 0.5, y - 14);
    ctx.quadraticCurveTo(headR * 0.56 + bangShift * 0.7, y - 6, headR * 0.42 + bangShift * 0.8, y - 12);
    ctx.quadraticCurveTo(headR * 0.46 + bangShift * 0.8, y - 20, headR * 0.26 + bangShift * 0.9, y - 23);
    ctx.quadraticCurveTo(headR * 0.12 + bangShift, y - 8, -headR * 0.02 + bangShift, y - 6);
    ctx.quadraticCurveTo(-headR * 0.06 + bangShift, y - 18, -headR * 0.18 + bangShift * 0.9, y - 24);
    ctx.quadraticCurveTo(-headR * 0.36 + bangShift * 0.8, y - 8, -headR * 0.52 + bangShift * 0.7, y - 11);
    ctx.quadraticCurveTo(-headR * 0.64 + bangShift * 0.6, y - 18, -headR * 0.78 + bangShift * 0.5, y - 14);
    ctx.quadraticCurveTo(-(headR - 10) + bangShift * 0.3, y + 2, -(headR - 1), y + 10);
  }
  ctx.closePath();
}

function drawBackHairLayer(ctx, { headY, headR, hairStyle, backHairFill, stroke, isSideView = false, ink = null, isBean = false }) {
  if (hairStyle !== "long" && hairStyle !== "bob" && hairStyle !== "ponytail") return;
  const outerW = ink ? ink.outerW : 5;
  const foldW = ink ? ink.foldW : 2.4;
  const inkRing = ink?.useInkRing ? ink.inkRing : null;
  const ringW = outerW + 2.6 * (ink?.inkW ?? 1);
  const strandCol = isBean ? "rgba(36, 20, 43, 0.16)" : "rgba(15, 23, 42, 0.26)";
  ctx.save();
  ctx.fillStyle = backHairFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = outerW;
  ctx.lineJoin = "round";

  if (isSideView) {
    if (hairStyle === "long") {
      ctx.beginPath();
      ctx.moveTo(-headR * 0.92, headY - headR * 0.25);
      ctx.bezierCurveTo(-headR * 1.32, headY + headR * 0.45, -headR * 1.24, headY + headR * 1.15, -headR * 1.3, headY + headR * 1.82);
      ctx.quadraticCurveTo(-headR * 1.22, headY + headR * 2.15, -headR * 0.98, headY + headR * 2.24);
      ctx.quadraticCurveTo(-headR * 0.76, headY + headR * 2.02, -headR * 0.56, headY + headR * 2.18);
      ctx.quadraticCurveTo(-headR * 0.3, headY + headR * 1.98, -headR * 0.14, headY + headR * 1.84);
      ctx.quadraticCurveTo(-headR * 0.22, headY + headR * 1.12, -headR * 0.16, headY + headR * 0.52);
      ctx.closePath();
      if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = strandCol;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-headR * 0.96, headY + headR * 0.66);
      ctx.bezierCurveTo(-headR * 1.12, headY + headR * 1.26, -headR * 1.0, headY + headR * 1.72, -headR * 0.92, headY + headR * 2.08);
      if (!isBean) {
        ctx.moveTo(-headR * 0.58, headY + headR * 1.08);
        ctx.quadraticCurveTo(-headR * 0.62, headY + headR * 1.64, -headR * 0.5, headY + headR * 2.04);
      }
      ctx.stroke();
    } else if (hairStyle === "bob") {
      ctx.beginPath();
      ctx.moveTo(-headR * 0.94, headY - headR * 0.24);
      ctx.bezierCurveTo(-headR * 1.32, headY + headR * 0.34, -headR * 1.26, headY + headR * 0.98, -headR * 0.66, headY + headR * 1.2);
      ctx.quadraticCurveTo(-headR * 0.36, headY + headR * 1.1, -headR * 0.16, headY + headR * 1.08);
      ctx.quadraticCurveTo(-headR * 0.28, headY + headR * 0.72, -headR * 0.26, headY + headR * 0.34);
      ctx.closePath();
      if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
      ctx.fill();
      ctx.stroke();

      if (!isBean) {
        ctx.strokeStyle = strandCol;
        ctx.lineWidth = foldW;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-headR * 1.04, headY + headR * 0.28);
        ctx.quadraticCurveTo(-headR * 1.1, headY + headR * 0.76, -headR * 0.72, headY + headR * 1.08);
        ctx.stroke();
      }
    } else if (hairStyle === "ponytail") {
      drawPonytailTail(ctx, -headR * 0.86, headY - headR * 0.34, headR, "side", backHairFill, stroke, false, { ink, isBean });
    }
    ctx.restore();
    return;
  }

  if (hairStyle === "long") {
    ctx.beginPath();
    ctx.moveTo(-headR * 1.05, headY - headR * 0.2);
    ctx.bezierCurveTo(-headR * 1.32, headY + headR * 0.48, -headR * 1.18, headY + headR * 1.08, -headR * 1.24, headY + headR * 1.56);
    ctx.bezierCurveTo(-headR * 1.28, headY + headR * 1.88, -headR * 1.16, headY + headR * 2.08, -headR * 1.02, headY + headR * 2.2);
    ctx.quadraticCurveTo(-headR * 0.84, headY + headR * 2.02, -headR * 0.64, headY + headR * 2.08);
    ctx.quadraticCurveTo(-headR * 0.48, headY + headR * 2.24, -headR * 0.3, headY + headR * 2.26);
    ctx.quadraticCurveTo(-headR * 0.15, headY + headR * 2.05, 0, headY + headR * 2.06);
    ctx.quadraticCurveTo(headR * 0.15, headY + headR * 2.05, headR * 0.3, headY + headR * 2.26);
    ctx.quadraticCurveTo(headR * 0.48, headY + headR * 2.24, headR * 0.64, headY + headR * 2.08);
    ctx.quadraticCurveTo(headR * 0.84, headY + headR * 2.02, headR * 1.02, headY + headR * 2.2);
    ctx.bezierCurveTo(headR * 1.16, headY + headR * 2.08, headR * 1.28, headY + headR * 1.88, headR * 1.24, headY + headR * 1.56);
    ctx.bezierCurveTo(headR * 1.18, headY + headR * 1.08, headR * 1.32, headY + headR * 0.48, headR * 1.05, headY - headR * 0.2);
    ctx.closePath();
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.stroke();

    // Soft neck shadow & wavy inner strand tips
    ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, headY + headR * 1.18, headR * 0.88, headR * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = strandCol;
    ctx.lineWidth = foldW;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const sx of [-1, 1]) {
      ctx.moveTo(sx * headR * 0.96, headY + headR * 0.72);
      ctx.bezierCurveTo(sx * headR * 1.1, headY + headR * 1.28, sx * headR * 0.94, headY + headR * 1.66, sx * headR * 0.86, headY + headR * 2.04);
      if (!isBean) {
        ctx.moveTo(sx * headR * 0.56, headY + headR * 1.38);
        ctx.quadraticCurveTo(sx * headR * 0.5, headY + headR * 1.78, sx * headR * 0.38, headY + headR * 2.12);
      }
    }
    ctx.stroke();
  } else if (hairStyle === "bob") {
    ctx.beginPath();
    ctx.moveTo(-headR * 1.03, headY - headR * 0.24);
    ctx.bezierCurveTo(-headR * 1.34, headY + headR * 0.34, -headR * 1.28, headY + headR * 0.98, -headR * 0.62, headY + headR * 1.2);
    ctx.quadraticCurveTo(0, headY + headR * 1.05, headR * 0.62, headY + headR * 1.2);
    ctx.bezierCurveTo(headR * 1.28, headY + headR * 0.98, headR * 1.34, headY + headR * 0.34, headR * 1.03, headY - headR * 0.24);
    ctx.closePath();
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.stroke();

    if (!isBean) {
      ctx.strokeStyle = strandCol;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 1.06, headY + headR * 0.26);
        ctx.quadraticCurveTo(sx * headR * 1.12, headY + headR * 0.78, sx * headR * 0.72, headY + headR * 1.1);
      }
      ctx.stroke();
    }
  } else if (hairStyle === "ponytail") {
    drawPonytailTail(ctx, -headR * 0.84, headY - headR * 0.42, headR, "side", backHairFill, stroke, false, { ink, isBean });
  }
  ctx.restore();
}

function drawHeadHair(ctx, { headY, headR, hairStyle, backHairFill, stroke, effectiveRim, isBackView, styleMode, isSilhouette = isBackView && styleMode === "2d-atmos", lookShift = 0, isSideView = false, ink = null, isBean = false }) {
  if (hairStyle === "bald") return;
  const isAtmosBack = isSilhouette;
  const bangShift = Math.max(isSideView ? -9 : -6, Math.min(isSideView ? 9 : 6, lookShift * (isSideView ? 0.5 : 0.45)));
  const turnDir = lookShift < 0 ? -1 : 1;
  const outerW = ink ? ink.outerW : 5;
  const foldW = ink ? ink.foldW : 2.2;
  const inkRing = ink?.useInkRing ? ink.inkRing : null;
  const ringW = outerW + 2.6 * (ink?.inkW ?? 1);
  const darkSurfaceRim = !isSilhouette && ink?.darkRim && isDarkHexSurface(backHairFill) ? ink.darkRim : null;
  const strandStroke = isAtmosBack
    ? "rgba(255, 255, 255, 0.12)"
    : isBean
      ? "rgba(36, 20, 43, 0.16)"
      : "rgba(15, 23, 42, 0.28)";
  const glossStroke = isAtmosBack
    ? (effectiveRim || "rgba(255, 255, 255, 0.16)")
    : (darkSurfaceRim || "rgba(255, 255, 255, 0.28)");

  ctx.save();
  if (!isBackView && isSideView) {
    // True side-profile hair: covers back of head (-X) to nape while keeping rear ear (-20), eyes (+20/+38), and nose (+headR*0.8) unobstructed
    const sR = headR / 64;
    const capR = headR + 5.5;
    const traceSideHairShape = (yOff = 0) => {
      const y = headY + yOff;
      ctx.beginPath();
      if (hairStyle === "spiky") {
        ctx.moveTo(headR * 0.66, y - headR * 0.72);
        ctx.lineTo(headR * 0.44, y - headR - 14);
        ctx.lineTo(headR * 0.14, y - headR - 4);
        ctx.lineTo(-headR * 0.06, y - headR - 28);
        ctx.lineTo(-headR * 0.34, y - headR - 5);
        ctx.lineTo(-headR * 0.72, y - headR - 16);
        ctx.lineTo(-headR * 0.78, y - headR * 0.58);
        ctx.lineTo(-headR - 15, y - 36 * sR);
        ctx.lineTo(-headR - 2, y - 16 * sR);
        ctx.lineTo(-headR - 14, y + 4 * sR);
        ctx.lineTo(-headR - 1, y + 22 * sR);
        ctx.lineTo(-headR * 0.78, y + 44 * sR);
        ctx.lineTo(-headR * 0.5, y + 59 * sR);
        ctx.lineTo(-34 * sR, y + 18 * sR);
        ctx.lineTo(-30 * sR, y - 10 * sR);
        ctx.quadraticCurveTo(-20 * sR, y - 18 * sR, -10 * sR, y - 24 * sR);
        ctx.lineTo(14 * sR, y - 30 * sR);
        ctx.lineTo(28 * sR, y - 40 * sR);
        ctx.lineTo(44 * sR, y - 32 * sR);
        ctx.lineTo(54 * sR, y - 39 * sR);
      } else {
        const napeAng = hairStyle === "long" ? Math.PI * 0.72 : hairStyle === "bob" ? Math.PI * 0.7 : Math.PI * 0.66;
        ctx.arc(0, y - 2, capR, Math.PI * 1.74, napeAng, true);
        if (hairStyle === "long") {
          ctx.lineTo(-42 * sR, y + 58 * sR);
          ctx.lineTo(-34 * sR, y + 20 * sR);
        } else if (hairStyle === "bob") {
          ctx.quadraticCurveTo(-44 * sR, y + 42 * sR, -34 * sR, y + 16 * sR);
        } else {
          ctx.quadraticCurveTo(-38 * sR, y + 36 * sR, -33 * sR, y + 14 * sR);
        }
        ctx.lineTo(-31 * sR, y - 8 * sR);
        ctx.quadraticCurveTo(-22 * sR, y - 16 * sR, -13 * sR, y - 14 * sR);
        ctx.quadraticCurveTo(-11 * sR, y - 28 * sR, 2 * sR, y - 33 * sR);
        if (hairStyle === "short") {
          ctx.quadraticCurveTo(28 * sR, y - 32 * sR, 48 * sR, y - 32 * sR);
          ctx.quadraticCurveTo(54 * sR, y - 38 * sR, headR * 0.68, y - headR * 0.72);
        } else if (hairStyle === "bob") {
          ctx.quadraticCurveTo(26 * sR, y - 30 * sR, 44 * sR, y - 32 * sR);
          ctx.quadraticCurveTo(52 * sR, y - 40 * sR, headR * 0.68, y - headR * 0.72);
        } else if (hairStyle === "long") {
          ctx.quadraticCurveTo(24 * sR, y - 32 * sR, 42 * sR, y - 34 * sR);
          ctx.quadraticCurveTo(50 * sR, y - 42 * sR, headR * 0.68, y - headR * 0.72);
        } else {
          ctx.quadraticCurveTo(22 * sR, y - 36 * sR, 42 * sR, y - 38 * sR);
          ctx.quadraticCurveTo(48 * sR, y - 46 * sR, headR * 0.68, y - headR * 0.72);
        }
      }
      ctx.closePath();
    };

    // Subtle under-bang forehead shadow clipped inside head outline
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headY, headR - 2.5, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
    traceSideHairShape(6);
    ctx.fill();
    ctx.restore();

    // Main side-profile hair cap
    ctx.fillStyle = backHairFill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = outerW;
    ctx.lineJoin = "round";
    traceSideHairShape(0);
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.stroke();

    if (hairStyle === "short") {
      // Subtle crown tuft
      ctx.beginPath();
      ctx.moveTo(-6 * sR, headY - capR + 3);
      ctx.quadraticCurveTo(8 * sR, headY - capR - 14, 18 * sR, headY - capR + 5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6 * sR, headY - capR + 2);
      ctx.quadraticCurveTo(8 * sR, headY - capR - 14, 18 * sR, headY - capR + 4);
      ctx.stroke();
    }

    // Side strand contour lines
    ctx.strokeStyle = strandStroke;
    ctx.lineWidth = foldW;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-headR * 0.48, headY - headR * 0.64);
    ctx.quadraticCurveTo(-headR * 0.56, headY - 12 * sR, -headR * 0.44, headY + 26 * sR);
    if (!isBean) {
      ctx.moveTo(-headR * 0.16, headY - headR * 0.78);
      ctx.quadraticCurveTo(4 * sR, headY - 46 * sR, 18 * sR, headY - 34 * sR);
    }
    ctx.stroke();

    // Crown gloss highlight
    ctx.strokeStyle = glossStroke;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, headY - 6, headR - 14, Math.PI * 1.15, Math.PI * 1.54);
    ctx.stroke();
  } else if (!isBackView) {
    // 1. Under-bangs forehead shadow clipped cleanly inside head outline
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headY, headR - 2.5, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
    traceFrontBangsPath(ctx, hairStyle, headY, headR, 9, bangShift);
    ctx.fill();
    if (hairStyle === "long") {
      for (const sx of [-1, 1]) {
        if (isSideView && sx * turnDir > 0) continue;
        ctx.beginPath();
        ctx.moveTo(sx * (headR - 4), headY - 8);
        ctx.quadraticCurveTo(sx * (headR + 6), headY + 28, sx * (headR - 10), headY + 62);
        ctx.quadraticCurveTo(sx * (headR - 22), headY + 26, sx * (headR - 18), headY - 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // 2. Snug base scalp cap covering crown & upper temples (well above eyes/brows)
    ctx.fillStyle = backHairFill;
    ctx.beginPath();
    ctx.arc(0, headY - 2, headR + 4.5, Math.PI * 1.12, Math.PI * 1.88);
    const capEdgeX = Math.cos(Math.PI * 1.88) * (headR + 4.5);
    const capEdgeY = headY - 2 + Math.sin(Math.PI * 1.88) * (headR + 4.5);
    ctx.quadraticCurveTo(bangShift * 0.5, headY - 34, -capEdgeX, capEdgeY);
    ctx.closePath();
    if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = outerW;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.arc(0, headY - 2, headR + 4.5, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // Front bangs silhouette
    traceFrontBangsPath(ctx, hairStyle, headY, headR, 0, bangShift);
    ctx.fill();
    ctx.stroke();

    // Face-framing cheek locks for long hair (tuck/omit facing-side lock in sideView so profile nose stays clear)
    if (hairStyle === "long") {
      for (const sx of [-1, 1]) {
        if (isSideView && sx * turnDir > 0) continue;
        ctx.beginPath();
        ctx.moveTo(sx * (headR - 6), headY - 12);
        ctx.quadraticCurveTo(sx * (headR + 11), headY + 26, sx * (headR - 6), headY + 62);
        ctx.quadraticCurveTo(sx * (headR - 16), headY + 26, sx * (headR - 14), headY - 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // 3. Subtle inner strand contour lines per style
    ctx.strokeStyle = strandStroke;
    ctx.lineWidth = foldW;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (hairStyle === "bob") {
      ctx.moveTo(-headR * 0.42, headY - headR * 0.72);
      ctx.quadraticCurveTo(-headR * 0.44, headY - 32, -headR * 0.42, headY - 21);
      ctx.moveTo(headR * 0.44, headY - headR * 0.72);
      ctx.quadraticCurveTo(headR * 0.46, headY - 32, headR * 0.44, headY - 21);
      ctx.moveTo(headR * 0.04, headY - headR * 0.8);
      ctx.quadraticCurveTo(headR * 0.06, headY - 36, headR * 0.04, headY - 24);
    } else if (hairStyle === "long") {
      ctx.moveTo(0, headY - headR - 1);
      ctx.lineTo(0, headY - 38);
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.42, headY - headR * 0.78);
        ctx.quadraticCurveTo(sx * headR * 0.56, headY - 38, sx * headR * 0.68, headY - 16);
        ctx.moveTo(sx * (headR - 8), headY + 4);
        ctx.quadraticCurveTo(sx * headR, headY + 28, sx * (headR - 8), headY + 50);
      }
    } else if (hairStyle === "ponytail" || hairStyle === "bun") {
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.52, headY - 32);
        ctx.quadraticCurveTo(sx * headR * 0.36, headY - headR * 0.76, sx * headR * 0.16, headY - headR);
        ctx.moveTo(sx * headR * 0.82, headY - 18);
        ctx.quadraticCurveTo(sx * headR * 0.66, headY - headR * 0.64, sx * headR * 0.44, headY - headR * 0.86);
      }
    } else if (hairStyle === "spiky") {
      ctx.moveTo(-headR * 0.56, headY - headR - 10);
      ctx.lineTo(-headR * 0.36, headY - headR * 0.48);
      ctx.moveTo(headR * 0.56, headY - headR - 12);
      ctx.lineTo(headR * 0.36, headY - headR * 0.48);
      ctx.moveTo(-headR * 0.02, headY - headR - 22);
      ctx.lineTo(-headR * 0.06, headY - headR * 0.46);
      ctx.moveTo(-headR * 0.22, headY - 46);
      ctx.lineTo(-headR * 0.12, headY - 57);
      ctx.moveTo(headR * 0.22, headY - 46);
      ctx.lineTo(headR * 0.12, headY - 57);
    } else {
      // short
      ctx.moveTo(-headR * 0.18, headY - headR * 0.82);
      ctx.quadraticCurveTo(-headR * 0.22, headY - 40, -headR * 0.18, headY - 24);
      ctx.moveTo(headR * 0.16, headY - headR * 0.82);
      ctx.quadraticCurveTo(headR * 0.24, headY - 40, headR * 0.26, headY - 23);
      ctx.moveTo(headR * 0.52, headY - headR * 0.66);
      ctx.quadraticCurveTo(headR * 0.6, headY - 34, headR * 0.56, headY - 16);
    }
    ctx.stroke();

    // 4. Style-specific glossy highlights
    ctx.strokeStyle = glossStroke;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (hairStyle === "bob") {
      ctx.lineWidth = 6.5;
      ctx.arc(0, headY - 6, headR - 14, Math.PI * 1.14, Math.PI * 1.48);
      ctx.stroke();
      ctx.beginPath();
      ctx.lineWidth = 5;
      ctx.arc(0, headY - 6, headR - 14, Math.PI * 1.56, Math.PI * 1.66);
    } else if (hairStyle === "long") {
      ctx.lineWidth = 5.5;
      ctx.arc(0, headY - 6, headR - 15, Math.PI * 1.14, Math.PI * 1.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, headY - 6, headR - 15, Math.PI * 1.6, Math.PI * 1.82);
    } else if (hairStyle === "ponytail" || hairStyle === "bun") {
      ctx.lineWidth = 5.5;
      ctx.arc(0, headY - 6, headR - 13, Math.PI * 1.18, Math.PI * 1.52);
      ctx.stroke();
      ctx.beginPath();
      ctx.lineWidth = 3.5;
      ctx.arc(0, headY - 6, headR - 22, Math.PI * 1.24, Math.PI * 1.44);
    } else if (hairStyle === "spiky") {
      ctx.lineWidth = 4.5;
      ctx.moveTo(-headR * 0.54, headY - headR + 4);
      ctx.lineTo(-headR * 0.42, headY - headR - 6);
      ctx.moveTo(-headR * 0.14, headY - headR + 2);
      ctx.lineTo(-headR * 0.04, headY - headR - 16);
      ctx.moveTo(headR * 0.42, headY - headR + 2);
      ctx.lineTo(headR * 0.54, headY - headR - 6);
    } else {
      // short
      ctx.lineWidth = 5.5;
      ctx.moveTo(-headR * 0.48, headY - headR * 0.56);
      ctx.quadraticCurveTo(-headR * 0.24, headY - headR * 0.84, headR * 0.04, headY - headR * 0.8);
      ctx.moveTo(headR * 0.18, headY - headR * 0.78);
      ctx.lineTo(headR * 0.28, headY - headR * 0.76);
    }
    ctx.stroke();
  } else {
    // Back-view clean silhouettes, nape & strand details, and accessories
    ctx.fillStyle = backHairFill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = outerW;
    ctx.lineJoin = "round";

    if (hairStyle === "long") {
      ctx.beginPath();
      ctx.arc(0, headY, headR + 5, Math.PI * 1.02, Math.PI * 1.98);
      ctx.bezierCurveTo(headR * 1.28, headY + headR * 0.52, headR * 1.18, headY + headR * 1.08, headR * 1.24, headY + headR * 1.56);
      ctx.bezierCurveTo(headR * 1.28, headY + headR * 1.88, headR * 1.16, headY + headR * 2.08, headR * 1.02, headY + headR * 2.22);
      ctx.quadraticCurveTo(headR * 0.84, headY + headR * 2.02, headR * 0.64, headY + headR * 2.1);
      ctx.quadraticCurveTo(headR * 0.48, headY + headR * 2.26, headR * 0.3, headY + headR * 2.28);
      ctx.quadraticCurveTo(headR * 0.14, headY + headR * 2.06, 0, headY + headR * 2.08);
      ctx.quadraticCurveTo(-headR * 0.14, headY + headR * 2.06, -headR * 0.3, headY + headR * 2.28);
      ctx.quadraticCurveTo(-headR * 0.48, headY + headR * 2.26, -headR * 0.64, headY + headR * 2.1);
      ctx.quadraticCurveTo(-headR * 0.84, headY + headR * 2.02, -headR * 1.02, headY + headR * 2.22);
      ctx.bezierCurveTo(-headR * 1.16, headY + headR * 2.08, -headR * 1.28, headY + headR * 1.88, -headR * 1.24, headY + headR * 1.56);
      ctx.bezierCurveTo(-headR * 1.18, headY + headR * 1.08, -headR * 1.28, headY + headR * 0.52, -(headR + 5), headY);
      ctx.closePath();
      if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.34, headY - headR * 0.36);
        ctx.bezierCurveTo(sx * headR * 0.42, headY + headR * 0.55, sx * headR * 0.28, headY + headR * 1.32, sx * headR * 0.32, headY + headR * 2.1);
        if (!isBean) {
          ctx.moveTo(sx * headR * 0.72, headY - headR * 0.12);
          ctx.bezierCurveTo(sx * headR * 0.88, headY + headR * 0.72, sx * headR * 0.76, headY + headR * 1.46, sx * headR * 0.86, headY + headR * 2.0);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-headR * 0.68, headY + headR * 0.44);
      ctx.quadraticCurveTo(0, headY + headR * 0.26, headR * 0.68, headY + headR * 0.44);
      ctx.stroke();
    } else if (hairStyle === "bob") {
      ctx.beginPath();
      ctx.arc(0, headY, headR + 4, Math.PI * 1.02, Math.PI * 1.98);
      ctx.bezierCurveTo(headR * 1.3, headY + headR * 0.46, headR * 1.24, headY + headR * 1.02, headR * 0.64, headY + headR * 1.2);
      ctx.quadraticCurveTo(0, headY + headR * 1.1, -headR * 0.64, headY + headR * 1.2);
      ctx.bezierCurveTo(-headR * 1.24, headY + headR * 1.02, -headR * 1.3, headY + headR * 0.46, -(headR + 4), headY);
      ctx.closePath();
      if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, headY - headR * 0.5);
      ctx.lineTo(0, headY + headR * 0.96);
      if (!isBean) {
        for (const sx of [-1, 1]) {
          ctx.moveTo(sx * headR * 0.56, headY - headR * 0.24);
          ctx.quadraticCurveTo(sx * headR * 0.76, headY + headR * 0.54, sx * headR * 0.54, headY + headR * 1.06);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, headY, headR - 14, Math.PI * 1.18, Math.PI * 1.56);
      ctx.stroke();
    } else if (hairStyle === "spiky") {
      ctx.beginPath();
      ctx.moveTo(-headR + 4, headY + headR * 0.36);
      ctx.lineTo(-headR - 12, headY - 8);
      ctx.lineTo(-headR + 2, headY - 22);
      ctx.lineTo(-headR - 12, headY - 40);
      ctx.lineTo(-headR * 0.66, headY - 34);
      ctx.lineTo(-headR * 0.66, headY - headR - 16);
      ctx.lineTo(-headR * 0.28, headY - headR + 2);
      ctx.lineTo(-headR * 0.02, headY - headR - 30);
      ctx.lineTo(headR * 0.28, headY - headR);
      ctx.lineTo(headR * 0.66, headY - headR - 18);
      ctx.lineTo(headR * 0.68, headY - 34);
      ctx.lineTo(headR + 12, headY - 38);
      ctx.lineTo(headR - 2, headY - 20);
      ctx.lineTo(headR + 12, headY - 8);
      ctx.lineTo(headR - 4, headY + headR * 0.36);
      // Spiked nape hairline
      ctx.quadraticCurveTo(headR * 0.72, headY + headR * 0.76, headR * 0.42, headY + headR * 1.02);
      ctx.lineTo(headR * 0.22, headY + headR * 0.86);
      ctx.lineTo(0, headY + headR * 1.06);
      ctx.lineTo(-headR * 0.22, headY + headR * 0.86);
      ctx.lineTo(-headR * 0.42, headY + headR * 1.02);
      ctx.quadraticCurveTo(-headR * 0.72, headY + headR * 0.76, -headR + 4, headY + headR * 0.36);
      ctx.closePath();
      if (inkRing) drawInkRingHalo(ctx, inkRing, ringW);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-headR * 0.48, headY - headR * 0.76);
      ctx.lineTo(-headR * 0.26, headY - headR * 0.18);
      ctx.moveTo(headR * 0.48, headY - headR * 0.76);
      ctx.lineTo(headR * 0.26, headY - headR * 0.18);
      ctx.moveTo(0, headY - headR * 0.92);
      ctx.lineTo(0, headY - headR * 0.22);
      if (!isBean) {
        ctx.moveTo(-headR * 0.36, headY + headR * 0.36);
        ctx.lineTo(-headR * 0.22, headY + headR * 0.76);
        ctx.moveTo(headR * 0.36, headY + headR * 0.36);
        ctx.lineTo(headR * 0.22, headY + headR * 0.76);
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-headR * 0.46, headY - headR + 4);
      ctx.lineTo(-headR * 0.34, headY - headR - 6);
      ctx.moveTo(-headR * 0.08, headY - headR - 4);
      ctx.lineTo(headR * 0.02, headY - headR - 18);
      ctx.stroke();
    } else if (hairStyle === "ponytail") {
      // Nape hairline taper (fill closed, stroke outer bottom contour only)
      ctx.beginPath();
      ctx.moveTo(-headR * 0.56, headY + headR * 0.82);
      ctx.quadraticCurveTo(-headR * 0.32, headY + headR * 0.98, -headR * 0.16, headY + headR * 0.92);
      ctx.lineTo(0, headY + headR * 1.02);
      ctx.lineTo(headR * 0.16, headY + headR * 0.92);
      ctx.quadraticCurveTo(headR * 0.32, headY + headR * 0.98, headR * 0.56, headY + headR * 0.82);
      ctx.quadraticCurveTo(0, headY + headR * 0.66, -headR * 0.56, headY + headR * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-headR * 0.56, headY + headR * 0.82);
      ctx.quadraticCurveTo(-headR * 0.32, headY + headR * 0.98, -headR * 0.16, headY + headR * 0.92);
      ctx.lineTo(0, headY + headR * 1.02);
      ctx.lineTo(headR * 0.16, headY + headR * 0.92);
      ctx.quadraticCurveTo(headR * 0.32, headY + headR * 0.98, headR * 0.56, headY + headR * 0.82);
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.54, headY - headR * 0.68);
        ctx.quadraticCurveTo(sx * headR * 0.28, headY - headR * 0.24, sx * 6, headY + 2);
        if (!isBean) {
          ctx.moveTo(sx * headR * 0.78, headY + headR * 0.16);
          ctx.quadraticCurveTo(sx * headR * 0.42, headY + headR * 0.12, sx * 8, headY + 6);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, headY, headR - 14, Math.PI * 1.2, Math.PI * 1.54);
      ctx.stroke();

      drawPonytailTail(ctx, 0, headY + 4, headR, "center", backHairFill, stroke, isAtmosBack, { ink, isBean });
    } else if (hairStyle === "bun") {
      // Nape wisps (fill closed, stroke outer bottom contour only)
      ctx.beginPath();
      ctx.moveTo(-headR * 0.54, headY + headR * 0.82);
      ctx.quadraticCurveTo(-headR * 0.28, headY + headR * 0.98, -headR * 0.14, headY + headR * 0.9);
      ctx.lineTo(0, headY + headR * 1.0);
      ctx.lineTo(headR * 0.14, headY + headR * 0.9);
      ctx.quadraticCurveTo(headR * 0.28, headY + headR * 0.98, headR * 0.54, headY + headR * 0.82);
      ctx.quadraticCurveTo(0, headY + headR * 0.66, -headR * 0.54, headY + headR * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-headR * 0.54, headY + headR * 0.82);
      ctx.quadraticCurveTo(-headR * 0.28, headY + headR * 0.98, -headR * 0.14, headY + headR * 0.9);
      ctx.lineTo(0, headY + headR * 1.0);
      ctx.lineTo(headR * 0.14, headY + headR * 0.9);
      ctx.quadraticCurveTo(headR * 0.28, headY + headR * 0.98, headR * 0.54, headY + headR * 0.82);
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.56, headY + headR * 0.54);
        ctx.quadraticCurveTo(sx * headR * 0.38, headY - headR * 0.12, sx * 10, headY - headR + 4);
        if (!isBean) {
          ctx.moveTo(sx * headR * 0.22, headY + headR * 0.7);
          ctx.quadraticCurveTo(sx * headR * 0.16, headY, sx * 4, headY - headR + 4);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, headY, headR - 14, Math.PI * 1.2, Math.PI * 1.54);
      ctx.stroke();
    } else {
      // short back-view: seamless crown tuft + tapered nape hairline + strand contours
      ctx.beginPath();
      ctx.moveTo(-headR * 0.08, headY - headR + 3);
      ctx.quadraticCurveTo(headR * 0.06, headY - headR - 15, headR * 0.22, headY - headR + 4);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-headR * 0.08, headY - headR + 1);
      ctx.quadraticCurveTo(headR * 0.06, headY - headR - 15, headR * 0.22, headY - headR + 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-headR * 0.62, headY + headR * 0.78);
      ctx.quadraticCurveTo(-headR * 0.36, headY + headR * 0.98, -headR * 0.18, headY + headR * 0.9);
      ctx.lineTo(0, headY + headR * 1.03);
      ctx.lineTo(headR * 0.18, headY + headR * 0.9);
      ctx.quadraticCurveTo(headR * 0.36, headY + headR * 0.98, headR * 0.62, headY + headR * 0.78);
      ctx.quadraticCurveTo(0, headY + headR * 0.64, -headR * 0.62, headY + headR * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-headR * 0.62, headY + headR * 0.78);
      ctx.quadraticCurveTo(-headR * 0.36, headY + headR * 0.98, -headR * 0.18, headY + headR * 0.9);
      ctx.lineTo(0, headY + headR * 1.03);
      ctx.lineTo(headR * 0.18, headY + headR * 0.9);
      ctx.quadraticCurveTo(headR * 0.36, headY + headR * 0.98, headR * 0.62, headY + headR * 0.78);
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, headY - headR * 0.72);
      ctx.quadraticCurveTo(-4, headY + headR * 0.08, 0, headY + headR * 0.78);
      if (!isBean) {
        for (const sx of [-1, 1]) {
          ctx.moveTo(sx * headR * 0.44, headY - headR * 0.54);
          ctx.quadraticCurveTo(sx * headR * 0.56, headY + headR * 0.16, sx * headR * 0.36, headY + headR * 0.76);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, headY, headR - 14, Math.PI * 1.2, Math.PI * 1.54);
      ctx.stroke();
    }

    const backHairRim = effectiveRim || darkSurfaceRim;
    if (backHairRim) {
      ctx.strokeStyle = backHairRim;
      ctx.lineWidth = 4.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, headY, headR + 1, -Math.PI * 0.9, -Math.PI * 0.1);
      ctx.stroke();
    }
  }

  // Top-knot bun & hairpin (visible in both front and back views)
  if (hairStyle === "bun") {
    drawTopBun(ctx, headY, headR, backHairFill, stroke, isAtmosBack, effectiveRim, { ink, isBean });
  }
  ctx.restore();
}

function traceHeadOutlinePath(ctx, headY, headR, isSideView = false, isBean = false) {
  if (!isBean) {
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
    return;
  }
  ctx.beginPath();
  ctx.arc(0, headY, headR, Math.PI, 0, false);
  if (isSideView) {
    ctx.bezierCurveTo(headR * 1.03, headY + headR * 0.54, headR * 0.68, headY + headR * 0.96, 0, headY + headR * 0.96);
    ctx.bezierCurveTo(-headR * 0.66, headY + headR * 0.96, -headR * 1.03, headY + headR * 0.54, -headR, headY);
  } else {
    ctx.bezierCurveTo(headR * 1.06, headY + headR * 0.56, headR * 0.68, headY + headR * 0.98, 0, headY + headR * 0.98);
    ctx.bezierCurveTo(-headR * 0.68, headY + headR * 0.98, -headR * 1.06, headY + headR * 0.56, -headR, headY);
  }
  ctx.closePath();
}

function drawHeadAndBeanFace(ctx, {
  headY,
  headR,
  headTurnAmt,
  headTurnAbs,
  lookShift,
  isSideView,
  isBackView,
  isBack3Q = false,
  isSilhouette,
  in3D,
  skin,
  hairStyle,
  hairColor,
  backHairFill,
  expr,
  face,
  stroke,
  effectiveRim,
  styleMode,
  talking,
  speechAmp,
  t,
  ph,
  seed,
  isBean,
  ink,
  lightAngle = 0.6,
  forceBlinkCover = 0,
  acting = null,
}) {
  const outerW = ink.outerW;
  const secW = ink.secondaryW;
  const foldW = ink.foldW;
  const ringW = outerW + 2.6 * ink.inkW;

  // Rear 3/4 OTS head: back hair covers ~75% while exposing partial cheek/jaw/ear toward partner
  if (isBack3Q && !isSilhouette) {
    const partnerDir = lookShift < 0 ? -1 : 1;
    // Partial ear peeking on the partner-facing side
    ctx.fillStyle = skin;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    ctx.beginPath();
    ctx.ellipse(partnerDir * (headR - 3), headY + 6, isBean ? 10.5 : 11.5, isBean ? 14 : 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Base head contour filled with skin (cheek/jaw slice shows on partnerDir side)
    ctx.fillStyle = skin;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = outerW;
    ctx.lineJoin = "round";
    traceHeadOutlinePath(ctx, headY, headR, false, isBean);
    if (ink.useInkRing) drawInkRingHalo(ctx, ink.inkRing, ringW);
    ctx.fill();

    // Clipped subtle cheek/jaw shadow + ~75% back-hair mass covering the far rear quadrant
    ctx.save();
    traceHeadOutlinePath(ctx, headY, headR - 1, false, isBean);
    ctx.clip();

    // Warm cel-shade along the exposed cheek/jaw edge
    ctx.fillStyle = "rgba(180, 83, 9, 0.14)";
    ctx.beginPath();
    ctx.arc(partnerDir * headR * 0.56, headY + headR * 0.34, headR * 0.52, 0, Math.PI * 2);
    ctx.fill();

    if (hairStyle !== "bald") {
      // Back hair sweeps across ~75% of the head, leaving ~25% cheek/jaw/temple facing partner
      const edgeX = partnerDir * headR * 0.44;
      ctx.fillStyle = hairColor;
      ctx.beginPath();
      ctx.moveTo(-partnerDir * (headR + 12), headY - headR - 12);
      ctx.lineTo(partnerDir * (headR * 0.36), headY - headR - 12);
      ctx.quadraticCurveTo(partnerDir * (headR * 0.72), headY - headR * 0.18, edgeX, headY + headR * 0.24);
      ctx.quadraticCurveTo(partnerDir * (headR * 0.24), headY + headR * 0.78, -partnerDir * (headR * 0.22), headY + headR + 12);
      ctx.lineTo(-partnerDir * (headR + 12), headY + headR + 12);
      ctx.closePath();
      ctx.fill();

      // Hair partition/edge stroke
      ctx.strokeStyle = stroke;
      ctx.lineWidth = secW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(partnerDir * (headR * 0.34), headY - headR * 0.94);
      ctx.quadraticCurveTo(partnerDir * (headR * 0.70), headY - headR * 0.18, edgeX, headY + headR * 0.24);
      ctx.quadraticCurveTo(partnerDir * (headR * 0.24), headY + headR * 0.76, -partnerDir * (headR * 0.18), headY + headR * 0.96);
      ctx.stroke();

      // Subtle rear hair gloss highlight arc
      const gloss = isDarkHexSurface(hairColor) ? ink.darkRim : "rgba(255, 255, 255, 0.24)";
      ctx.strokeStyle = gloss;
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.arc(-partnerDir * headR * 0.16, headY - 4, headR - 16, Math.PI * 1.15, Math.PI * 1.62);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle rim light along back crown
    const headRim = effectiveRim || (isDarkHexSurface(hairColor) ? ink.darkRim : null);
    if (headRim) {
      ctx.strokeStyle = headRim;
      ctx.lineWidth = 5.0;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, headY, headR - 3, partnerDir > 0 ? Math.PI * 1.05 : -Math.PI * 0.92, partnerDir > 0 ? Math.PI * 1.62 : -Math.PI * 0.12);
      ctx.stroke();
    }

    // Crisp outer head silhouette stroke
    ctx.strokeStyle = stroke;
    ctx.lineWidth = outerW;
    traceHeadOutlinePath(ctx, headY, headR, false, isBean);
    ctx.stroke();

    // Minimal jaw crease hint on the exposed partner-facing cheek
    ctx.strokeStyle = "rgba(15, 23, 42, 0.22)";
    ctx.lineWidth = foldW;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(partnerDir * headR * 0.42, headY + headR * 0.16, headR * 0.26, partnerDir > 0 ? 0.1 : Math.PI - 0.9, partnerDir > 0 ? 0.9 : Math.PI - 0.1);
    ctx.stroke();

    const headScaleRatio = headR / 64;
    return { eyeY: headY - (isBean ? 2 : 4), mouthX: partnerDir * headR * 0.48, mouthY: headY + 22, headScaleRatio };
  }

  // Ears (front/3-4 ears draw behind head outline; true sideView draws ONLY ONE rear ear at x=-20 after head contour)
  if (!isSideView) {
    ctx.fillStyle = isSilhouette ? "#0b101b" : skin;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    for (const sx of [-1, 1]) {
      const isFarEar = headTurnAmt !== 0 && sx * headTurnAmt > 0;
      const earScaleX = isFarEar ? 1 - 0.28 * headTurnAbs : 1;
      const earScaleY = isFarEar ? 1 - 0.1 * headTurnAbs : 1;
      const earTuck = isFarEar ? 3.5 * headTurnAbs : 0;
      ctx.beginPath();
      ctx.ellipse(sx * (headR - 2 - earTuck), headY + 4, (isBean ? 11 : 12) * earScaleX, (isBean ? 14.5 : 16) * earScaleY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  const headFill = isSilhouette ? "#0b101b" : (isBackView ? (hairStyle === "bald" ? skin : hairColor) : skin);
  ctx.fillStyle = headFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = outerW;
  ctx.lineJoin = "round";
  traceHeadOutlinePath(ctx, headY, headR, isSideView, isBean);
  if (ink.useInkRing) drawInkRingHalo(ctx, ink.inkRing, ringW);
  ctx.fill();

  // Soft crescent shading on face away from light (enabled in bean mode even in 3D; 0.88x soft ramp)
  if (!isBackView && (isBean || !in3D)) {
    ctx.save();
    traceHeadOutlinePath(ctx, headY, headR - 2, isSideView, isBean);
    ctx.clip();
    if (isBean) {
      const lx = Math.cos(lightAngle) * headR * 0.45;
      const ly = Math.sin(lightAngle) * headR * 0.35;
      const gr = ctx.createRadialGradient(lx, headY + ly, headR * 0.58, lx, headY + ly, headR * 1.25);
      gr.addColorStop(0, "rgba(110, 75, 125, 0)");
      gr.addColorStop(0.65, "rgba(110, 75, 125, 0)");
      gr.addColorStop(1, "rgba(110, 75, 125, 0.14)");
      ctx.fillStyle = gr;
      ctx.fillRect(-headR * 1.5, headY - headR * 1.5, headR * 3, headR * 3);
    } else {
      ctx.fillStyle = "rgba(180, 83, 9, 0.14)";
      ctx.beginPath();
      ctx.arc(headR * 0.35 + lookShift * 0.3, headY + headR * 0.25, headR * 0.92, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const headRim = effectiveRim || (!isSilhouette && isBackView && isDarkHexSurface(headFill) ? ink.darkRim : null);
  if (headRim) {
    ctx.strokeStyle = headRim;
    ctx.lineWidth = isBackView ? 5.5 : 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, headY, headR - 3, isBackView ? -Math.PI * 0.92 : -Math.PI * 0.85, isBackView ? -Math.PI * 0.08 : -Math.PI * 0.25);
    ctx.stroke();
  }

  ctx.strokeStyle = stroke;
  ctx.lineWidth = outerW;
  traceHeadOutlinePath(ctx, headY, headR, isSideView, isBean);
  ctx.stroke();

  // Blink + Eyes + Blush + Nose + Mouth (omitted in faceless back-view / silhouette horror mode)
  const headScaleRatio = headR / 64;
  const eyeY = headY - (isBean ? 2 : 4);
  const beanShift = isBean && !isSideView && lookShift !== 0 ? Math.sign(lookShift) * headR * 0.08 : 0;
  const effLookShift = lookShift + beanShift;
  const mouthX = isSideView ? 26 * headScaleRatio : effLookShift * 0.72;
  const mouthY = headY + (isBean ? 22 : 24);
  if (!isBackView) {
    drawFaceExpression(ctx, {
      headY,
      headR,
      eyeY,
      mouthX,
      mouthY,
      lookShift: effLookShift,
      isSideView,
      expr,
      face,
      skin,
      hairColor,
      stroke,
      talking,
      speechAmp,
      t,
      ph,
      seed,
      isBean,
      ink,
      forceBlinkCover,
      acting,
    });
  }

  // Single rear ear (x = -20) drawn on head side in true side profile (no front-edge ear)
  if (isSideView && !isBackView) {
    const earX = -20 * headScaleRatio;
    const earY = headY + 4;
    ctx.fillStyle = isSilhouette ? "#0b101b" : skin;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = secW;
    ctx.beginPath();
    ctx.ellipse(earX, earY, isBean ? 9.5 : 10, isBean ? 13 : 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!isBean) {
      ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
      ctx.lineWidth = foldW;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(earX + 1, earY, 5.5, Math.PI * 0.65, Math.PI * 1.45);
      ctx.stroke();
    }
  }

  // Front hair bangs + strands + highlights (or back-view / side-profile hair silhouettes & accessories)
  drawHeadHair(ctx, {
    headY,
    headR,
    hairStyle,
    backHairFill,
    stroke,
    effectiveRim,
    isBackView,
    styleMode,
    isSilhouette,
    lookShift,
    isSideView,
    ink,
    isBean,
  });

  return { eyeY, mouthX, mouthY, headScaleRatio };
}

function computeApproachArmPose({ shX, shY, shoulderY, sideSign, armZ, isApproachRun, upperLen, lowerLen }) {
  const bendDir = -sideSign;
  if (armZ < 0) {
    const backAmt = -armZ;
    const handX = shX + sideSign * (isApproachRun ? 2 + 6 * backAmt : 4 + 4 * backAmt);
    const handY = shoulderY + (isApproachRun ? 66 - 10 * backAmt : 94 - 22 * backAmt);
    const lenScale = isApproachRun ? 0.88 - 0.36 * backAmt : 0.94 - 0.24 * backAmt;
    const elbow = computeElbow2D(shX, shY, handX, handY, bendDir, upperLen * lenScale, lowerLen * lenScale);
    return { hand: [handX, handY], elbow };
  }
  const fwdAmt = armZ;
  const handX = shX + sideSign * (isApproachRun ? 2 - 14 * fwdAmt : 4 - 10 * fwdAmt);
  const handY = shoulderY + (isApproachRun ? 66 - 24 * fwdAmt : 94 - 24 * fwdAmt);
  const lenScale = isApproachRun ? 0.88 - 0.36 * fwdAmt : 0.94 - 0.22 * fwdAmt;
  const elbow = computeElbow2D(shX, shY, handX, handY, bendDir, upperLen * lenScale, lowerLen * lenScale);
  return { hand: [handX, handY], elbow };
}

function computeApproachLegPose({ side, legSpread, hipY, legZ, isApproachRun, runLift }) {
  const hipX = side * legSpread * (isApproachRun ? 0.80 : 0.90);
  const footX = hipX - side * (isApproachRun ? 3 : 2) * Math.abs(legZ);
  if (legZ >= 0) {
    const footLift = runLift ?? legZ * 10;
    const ankleY = -14 - footLift;
    const kneeX = hipX + side * (isApproachRun ? 4 : 2) * legZ;
    const kneeY = (hipY + ankleY) * 0.5 - legZ * (isApproachRun ? 20 : 12);
    return {
      hipX,
      footX,
      ankleY,
      footLift,
      tilt: -0.09 * legZ,
      shoeScale: 1.0 + 0.12 * legZ,
      knee: [kneeX, kneeY],
      legZ,
      order: legZ,
    };
  }
  const backAmt = -legZ;
  const footLift = runLift !== null && runLift !== undefined
    ? (isApproachRun ? Math.max(runLift, backAmt * 10) : runLift)
    : backAmt * 16;
  const ankleY = -14 - footLift;
  const kneeX = hipX + side * (isApproachRun ? 7 : 3) * backAmt;
  const kneeY = (hipY + ankleY) * 0.5 + backAmt * (isApproachRun ? 8 : 5);
  return {
    hipX,
    footX,
    ankleY,
    footLift,
    tilt: (isApproachRun ? 0.22 : 0.12) * backAmt,
    shoeScale: 1.0 + 0.10 * legZ,
    knee: [kneeX, kneeY],
    legZ,
    order: legZ,
  };
}

/**
 * Draw a 2D cartoon character on ctx.
 * Returns projected bounding box { x, y, w, h } in canvas pixels.
 */
export function drawCharacter2D(ctx, look, opts = {}) {
  const {
    x = 540,
    y = 1150,
    scale = 1.0,
    pose = "idle",
    action = null,
    hold = null,
    lookAt = null,
    enterFrom = null,
    talking = false,
    speechAmp = null,
    t = 0,
    progress = 0,
    seed = 1,
    styleMode = "2d-sketch",
    rimColor = null,
    lightAngle = 0.6,
    forceBlinkCover = 0,
    submerge = 0,
  } = opts;

  const body = look?.body || { height: 1.0, build: "regular", skin: "#f5cfb0", headScale: 1.0 };
  const face = look?.face || { eyeColor: "#1f2937", brows: "soft", blush: true };
  const hair = look?.hair || { style: "short", color: "#261914" };
  const outfit = look?.outfit || {
    top: { style: "tshirt", color: "#3b82f6", accent: "#f8fafc" },
    bottom: { style: "pants", color: "#1e293b" },
    shoes: { color: "#111827" },
  };
  const accessories = look?.accessories || [];
  const prof = BUILD_PROFILES[body.build] || BUILD_PROFILES.regular;
  const hScale = Number(body.height ?? 1.0) * Number(scale ?? 1.0);
  const ph = seed * 1.37;
  const p = Math.max(0, Math.min(1, Number(progress ?? 0)));
  const ap = Math.max(0, Math.min(1, Number(opts.actionProgress ?? p)));

  // Action-driven root displacement & facing
  let dx = 0;
  let dy = 0;
  let flipX = 1;
  let torsoLean = 0;
  let headTilt = 0;
  const isKnockback = pose === "knockback" || action === "knockback" || pose === "fall_down" || action === "fall_down";
  const isHitLaunch = pose === "hit_launch" || action === "hit_launch";
  const isFallOrLaunch = isKnockback || isHitLaunch;
  const isBack3Q = Boolean(opts.back3q || pose === "back-3q") && !Boolean(opts.silhouette);
  const isBackView = pose === "back-view" || isBack3Q || Boolean(opts.silhouette);
  const isSideView = Boolean(opts.sideView) && !isBackView && !isFallOrLaunch && !opts.frontView;
  const back3qSide = isBack3Q ? (lookAt === "left" ? -1 : 1) : 1;
  const leanDeg = Math.max(-18, Math.min(18, Number(opts.leanDeg) || 0));
  const shoulderShrug = Math.max(0, Math.min(1, Number(opts.shoulderShrug) || 0));
  const drawProf = isSideView
    ? { ...prof, torsoW: Math.round(prof.torsoW * 0.56) }
    : isBack3Q
      ? { ...prof, torsoW: Math.round(prof.torsoW * 0.96) }
      : prof;
  const isRideMoto = pose === "ride_moto" || action === "ride_moto";
  const isDriveCar = pose === "drive_car" || action === "drive_car";
  let isSitting = pose === "sitting" || action === "sit_talk" || isRideMoto || isDriveCar;

  const skipWalkInSlide = Boolean(opts.noSlide || opts.in3D);
  if (action === "walk_in" && !skipWalkInSlide) {
    const enterDir = enterFrom === "right" ? 1 : -1;
    const arrive = Math.min(1, p / 0.45);
    const ease = arrive * arrive * (3 - 2 * arrive);
    dx = enterDir * (1 - ease) * 460;
    if (arrive < 0.96) flipX = enterDir > 0 ? -1 : 1;
  } else if (action === "pick_up") {
    const bend = Math.sin(Math.min(1, p * 1.35) * Math.PI);
    dy = bend * 38;
    torsoLean = bend * 0.28;
  }

  const isApproachRun = !isSitting && !isFallOrLaunch && (action === "approach_run" || pose === "approach_run");
  const isApproachWalk = !isSitting && !isFallOrLaunch && !isApproachRun && (action === "approach_walk" || pose === "approach_walk");
  const isApproach = isApproachRun || isApproachWalk;
  const isZombieWalk = !isSitting && !isFallOrLaunch && (pose === "zombie_walk" || action === "zombie_walk");
  const isSneak = !isSitting && !isFallOrLaunch && (pose === "sneak" || action === "sneak");
  const isDropSpill = !isSitting && !isFallOrLaunch && action === "drop_spill";
  const isThrowAt = !isSitting && !isFallOrLaunch && action === "throw_at";
  const isSplashThrow = !isSitting && !isFallOrLaunch && action === "splash_throw";
  const isSwordClash = !isSitting && !isFallOrLaunch && action === "sword_clash";
  const isStaffStrike = !isSitting && !isFallOrLaunch && action === "staff_strike";
  const isCastSpell = !isSitting && !isFallOrLaunch && action === "cast_spell";
  const isCarryBackpack = !isSitting && !isFallOrLaunch && (pose === "carry_backpack" || action === "carry_backpack");
  const isLiftHeavy = !isSitting && !isFallOrLaunch && (pose === "lift_heavy" || action === "lift_heavy");
  const isHoldHands = !isSitting && !isFallOrLaunch && (pose === "hold_hands" || action === "hold_hands");
  const isDragActor = !isSitting && !isFallOrLaunch && action === "drag_actor";
  const isDragged = !isSitting && !isFallOrLaunch && (pose === "dragged" || action === "dragged");
  const isShove = !isSitting && !isFallOrLaunch && action === "shove";
  const isPushed = !isSitting && !isFallOrLaunch && (pose === "pushed" || action === "pushed");
  const isPunchFlurry = !isSitting && !isFallOrLaunch && (action === "punch_flurry" || (!action && pose === "punch_flurry"));
  const isDrinking =
    !isFallOrLaunch &&
    !isRideMoto &&
    !isDriveCar &&
    (action === "drink" || action === "drinking" || pose === "drinking" || pose === "drink");
  const isRunning =
    !isSitting &&
    !isFallOrLaunch &&
    !isZombieWalk &&
    !isSneak &&
    !isDragged &&
    !isPushed &&
    !isLiftHeavy &&
    (pose === "running" || action === "running" || action === "run" || isApproachRun);
  const isWalking =
    !isSitting &&
    !isFallOrLaunch &&
    !isRunning &&
    !isZombieWalk &&
    !isSneak &&
    !isLiftHeavy &&
    (pose === "walking" ||
      action === "walk" ||
      (action === "walk_in" && (skipWalkInSlide || p < 0.45)) ||
      isApproachWalk ||
      ((isCarryBackpack || isHoldHands || isDragActor || isDragged) && Boolean(opts.isMoving)));

  const useDepthArmSwing =
    !isCarryBackpack &&
    !isLiftHeavy &&
    !isHoldHands &&
    !isDragActor &&
    !isDragged &&
    !isShove &&
    !isPushed &&
    isApproach;
  const isStandingPose =
    !pose ||
    pose === "idle" ||
    pose === "back-view" ||
    pose === "back-3q" ||
    pose === "pointing" ||
    pose === "thinking" ||
    pose === "sad" ||
    pose === "shrug" ||
    pose === "arms_crossed" ||
    pose === "facepalm" ||
    pose === "hide_behind" ||
    pose === "happy" ||
    pose === "angry" ||
    pose === "serious" ||
    pose === "smug" ||
    pose === "tired" ||
    pose === "cool" ||
    pose === "sleepy";
  const isStaticAction = !action || action === "idle" || action === "stand" || action === "look_at";
  const isActionActive = !isStandingPose || !isStaticAction;
  const isIdleHoldIn3D = Boolean(
    opts.in3D &&
      !isWalking &&
      !isRunning &&
      !isApproach &&
      !isSneak &&
      !isZombieWalk &&
      !isActionActive &&
      !talking
  );
  const breath = isIdleHoldIn3D ? Math.sin(t * 2.0 + ph) * 1.8 : Math.sin(t * 2.2 + ph) * 3.5;
  const cheerBob = pose === "cheering" ? -Math.abs(Math.sin(t * 5.2 + ph)) * 22 : 0;
  const runningAction = !isSitting && isRunAction(action);
  const runMotion = runningAction ? getRunMotion(opts.actionProgress ?? p) : { effort: 1, stretch: 0 };
  const hasDistanceStride = Number.isFinite(opts.strideDist) && opts.strideDist > 0 && (isWalking || isRunning) && !isApproach;
  let runStep = null;
  if (isRunning) {
    if (hasDistanceStride) {
      const stepCount = opts.strideDist / 1.05;
      const stepIndex = Math.floor(stepCount + 1e-9);
      runStep = {
        angle: stepCount * Math.PI,
        side: stepIndex % 2 === 0 ? -1 : 1,
        dustAge: Math.max(0, Math.min(1, (stepCount - stepIndex) / 0.58)),
      };
    } else {
      runStep = getRunStep(t);
    }
  }
  const runAngle = (runStep?.angle ?? 0) + Math.PI / 2;
  const swing = useDepthArmSwing
    ? isRunning ? Math.sin(runStep.angle) * runMotion.effort : Math.sin(t * 6.8 + ph)
    : 0;
  const lArmZ = swing;
  const rArmZ = -swing;
  const lLegZ = -swing;
  const rLegZ = swing;
  const walkAngle = hasDistanceStride
    ? (opts.strideDist / 0.68) * Math.PI + ph
    : t * (isApproachWalk ? 6.8 : isZombieWalk || isSneak ? 4.2 : isDragActor ? 5.6 : 9.0) + ph;
  const strideAngle = isRunning ? runAngle : walkAngle;
  const walkPhase = isWalking || isZombieWalk || isSneak ? Math.sin(walkAngle) : 0;
  const runPhase = isRunning ? Math.sin(runAngle) * runMotion.effort : 0;
  const strideWave = isApproach ? swing : (isRunning ? runPhase : walkPhase);
  // Bouncy 4% height bob for walking: lowest at contact (walkHipDrop keeps stance foot planted on y=0)
  const walkHipDrop = isWalking ? (1 - Math.abs(Math.cos(walkAngle))) * 17.2 : 0;
  const walkBob = isRunning
    ? -Math.abs(Math.sin(runStep.angle)) * 10 * runMotion.effort
    : isZombieWalk
      ? Math.pow(Math.max(0, walkPhase), 2) * 10 - Math.abs(Math.cos(walkAngle)) * 7
      : isSneak
        ? -Math.abs(Math.cos(walkAngle)) * 4
        : 0;
  const shocked = pose === "shocked" || action === "shocked";
  const shockShake = shocked ? Math.sin(t * 32) * 5 : 0;
  const stretch = runMotion.stretch + (shocked ? getShockStretch(p) : 0);

  const dirFlip = opts.facingDir !== undefined ? (opts.facingDir < 0 ? -1 : 1) : (opts.runDirection ?? 1);
  let bodyFallRot = 0;
  let fallT = 0;
  let liftCrouch = 0;
  let launchAirU = 1;
  let groundShadowDy = 0;

  if (isHitLaunch) {
    const isActiveLaunch = action === "hit_launch";
    const airU = isActiveLaunch ? Math.max(0, Math.min(1, ap / 0.68)) : 1;
    launchAirU = airU;
    const rotT = isActiveLaunch ? 1 - Math.pow(1 - airU, 1.55) : 1;
    fallT = rotT;
    const arcLift = isActiveLaunch && airU < 1 ? -4 * 220 * hScale * airU * (1 - airU) : 0;
    const bounceU = isActiveLaunch && ap >= 0.68 && ap < 0.88 ? (ap - 0.68) / 0.2 : 1;
    const bounceY = bounceU < 1 ? -Math.sin(bounceU * Math.PI) * 28 * hScale : 0;
    const totalLift = arcLift + bounceY - 10 * rotT * hScale;
    dy += totalLift;
    groundShadowDy = totalLift;
    bodyFallRot = -1.54 * rotT + (bounceU < 1 ? Math.sin(bounceU * Math.PI) * 0.08 : 0);
    headTilt = -0.24 * (1 - 0.35 * rotT);
  } else if (isKnockback) {
    const isActiveFall = action === "knockback" || action === "fall_down";
    const isLaunch = action === "knockback" || pose === "knockback";
    const fallRaw = isActiveFall ? Math.max(0, Math.min(1, ap / 0.56)) : 1;
    fallT = fallRaw * fallRaw * (3 - 2 * fallRaw);
    const arcU = isActiveFall ? Math.max(0, Math.min(1, ap / 0.44)) : 1;
    const arcY = isActiveFall && arcU < 1 ? -Math.sin(arcU * Math.PI) * (isLaunch ? 64 : 20) : 0;
    const bounceU = isActiveFall && ap >= 0.56 && ap < 0.78 ? (ap - 0.56) / 0.22 : 1;
    const bounceY = bounceU < 1 ? -Math.sin(bounceU * Math.PI) * (isLaunch ? 18 : 7) : 0;
    dy += arcY + bounceY;
    bodyFallRot = -1.36 * fallT;
    headTilt = -0.22 * (1 - 0.4 * fallT);
  } else if (isRideMoto) {
    dy += Math.sin(t * 28 + ph) * 2.5;
    if (opts.frontView) {
      torsoLean = 0;
      headTilt = 0;
    } else {
      torsoLean = 0.24;
      headTilt = -0.14;
    }
  } else if (isDriveCar) {
    dy += Math.sin(t * 22 + ph) * 1.5;
    torsoLean = 0.06;
    headTilt = -0.04;
  } else if (isDropSpill) {
    const slip = Math.max(0, Math.min(1, (ap - 0.15) / 0.18));
    const hop = ap >= 0.15 && ap < 0.48 ? Math.sin(((ap - 0.15) / 0.33) * Math.PI) : 0;
    dy -= hop * 14;
    torsoLean = -0.1 * slip;
    headTilt = -0.1 * slip;
  } else if (isThrowAt) {
    const { wind, strike, settle } = computeSnapStrikeCurve(ap);
    const throwEnv = strike * (1 - settle * 0.45);
    torsoLean = -0.18 * wind + 0.44 * throwEnv;
    headTilt = 0.07 * wind * (1 - strike) - 0.08 * throwEnv;
  } else if (isSplashThrow) {
    const wind = Math.min(1, ap / 0.24);
    const sweep = Math.max(0, Math.min(1, (ap - 0.22) / 0.22));
    const easeSweep = sweep * sweep * (3 - 2 * sweep);
    const recover = Math.max(0, (ap - 0.65) / 0.35);
    dx += dirFlip * 18 * easeSweep * (1 - 0.5 * recover) * hScale;
    torsoLean = ap < 0.24 ? -0.14 * wind : (-0.14 + 0.36 * easeSweep) * (1 - 0.45 * recover);
    headTilt = ap < 0.24 ? 0.05 * wind : -0.06 * easeSweep * (1 - 0.5 * recover);
  } else if (isSwordClash) {
    const { wind, strike, settle } = computeSnapStrikeCurve(ap);
    const slashEnv = strike * (1 - settle * 0.35);
    dx += dirFlip * 38 * slashEnv * hScale;
    torsoLean = -0.14 * wind + 0.34 * slashEnv;
    headTilt = 0.05 * wind * (1 - strike) - 0.06 * slashEnv;
  } else if (isStaffStrike) {
    const { wind, strike, settle } = computeSnapStrikeCurve(ap);
    const slamEnv = strike * (1 - settle * 0.6);
    dx += dirFlip * 44 * slamEnv * hScale;
    liftCrouch = 24 * slamEnv;
    torsoLean = -0.22 * wind + 0.54 * slamEnv;
    headTilt = 0.08 * wind * (1 - strike) - 0.12 * slamEnv;
  } else if (isPunchFlurry) {
    if (action === "punch_flurry") {
      const { wind, strike, settle } = computeSnapStrikeCurve(ap);
      const snapEnv = strike * (1 - settle * 0.45);
      dx += dirFlip * 28 * snapEnv * hScale;
      liftCrouch = 18 * Math.max(wind * 0.6, snapEnv);
      torsoLean = -0.14 * wind + 0.36 * snapEnv;
      headTilt = 0.05 * wind * (1 - strike) - 0.08 * snapEnv;
    } else {
      liftCrouch = 16;
      torsoLean = 0.16;
      headTilt = -0.06;
    }
  } else if (isCastSpell) {
    dy -= Math.sin(Math.min(1, ap * 1.25) * Math.PI) * 8;
    torsoLean = 0.08 * Math.sin(Math.min(1, ap * 1.2) * Math.PI);
    headTilt = -0.04;
  } else if (isLiftHeavy) {
    if (action === "lift_heavy") {
      const crouchPhase = Math.min(1, ap / 0.28);
      const heavePhase = Math.max(0, Math.min(1, (ap - 0.28) / 0.42));
      const easeHeave = heavePhase * heavePhase * (3 - 2 * heavePhase);
      liftCrouch = ap < 0.28 ? 46 * crouchPhase : 46 - 28 * easeHeave;
      const strain = ap >= 0.28 && ap <= 0.85 ? Math.sin(t * 36 + ph) * 2.2 : 0;
      dx += strain * hScale;
      torsoLean = ap < 0.28 ? 0.36 * crouchPhase : 0.36 - 0.42 * easeHeave;
      headTilt = ap < 0.28 ? -0.1 * crouchPhase : -0.1 + 0.14 * easeHeave;
    } else {
      liftCrouch = 34;
      dx += Math.sin(t * 28 + ph) * 1.4 * hScale;
      torsoLean = 0.24;
      headTilt = -0.06;
    }
  } else if (isShove) {
    const { wind, strike, settle } = computeSnapStrikeCurve(ap);
    const pushEnv = strike * (1 - settle * 0.65);
    dx += dirFlip * 36 * pushEnv * hScale;
    liftCrouch = 14 * pushEnv;
    torsoLean = -0.14 * wind + 0.44 * pushEnv;
    headTilt = 0.04 * wind * (1 - strike) - 0.08 * pushEnv;
  } else if (isPushed) {
    if (action === "pushed") {
      const recoil = Math.min(1, ap / 0.26);
      const stumbleWave = ap >= 0.18 && ap < 0.88 ? Math.sin(((ap - 0.18) / 0.7) * Math.PI * 3.5) * (1 - (ap - 0.18) / 0.7) : 0;
      const settle = Math.max(0, (ap - 0.78) / 0.22);
      torsoLean = (-0.34 * recoil + stumbleWave * 0.07) * (1 - settle);
      headTilt = -0.16 * recoil * (1 - settle);
      dy -= Math.abs(stumbleWave) * 10 * hScale;
    } else {
      torsoLean = -0.28 + Math.sin(t * 7 + ph) * 0.04;
      headTilt = -0.14;
    }
  } else if (isDragged) {
    const struggle = Math.sin(t * 11 + ph);
    dx += struggle * 3 * hScale;
    if (opts.dragPullSide === "back") {
      torsoLean = 0.28 + struggle * 0.04;
      headTilt = -0.14;
    } else {
      torsoLean = -0.34 + struggle * 0.04;
      headTilt = 0.16;
    }
  } else if (isDragActor) {
    const tug = Math.sin(t * 5.2 + ph) * 0.03;
    if (opts.dragPullSide === "front") {
      torsoLean = -0.22 - tug;
      headTilt = 0.08;
    } else {
      torsoLean = 0.22 + tug;
      headTilt = -0.08;
    }
  } else if (isHoldHands) {
    const holdSide = opts.holdHandsSide === "left" ? -1 : 1;
    torsoLean = isWalking ? 0.04 : 0.02;
    headTilt = holdSide * 0.05;
  } else if (isCarryBackpack) {
    torsoLean = isWalking ? 0.09 : 0.06;
  } else if (!isSitting && action !== "pick_up") {
    if (isApproach) {
      torsoLean = isApproachRun ? swing * 0.035 : swing * 0.018;
    } else if (isRunning) {
      torsoLean = (0.14 + Math.abs(runPhase) * 0.03) * runMotion.effort;
    } else if (isZombieWalk) {
      torsoLean = 0.16 + walkPhase * 0.08;
      headTilt = 0.28 + Math.sin(t * 2.1 + ph) * 0.07;
    } else if (isSneak) {
      torsoLean = 0.26 + walkPhase * 0.025;
      headTilt = -0.09;
    } else if (isWalking) {
      torsoLean = 0.02 + 0.075 * Math.abs(Math.sin(walkAngle));
    } else if (!isSitting && !isFallOrLaunch && !isRunning && !isApproach && !isZombieWalk && !isSneak) {
      const lookBias = lookAt === "left" ? -1 : lookAt === "right" ? 1 : 0;
      if (pose === "angry" || action === "angry" || opts.expression === "angry") {
        torsoLean = 0.11 + Math.sin(t * 6.5 + ph) * 0.025;
        headTilt = -0.06 + Math.sin(t * 8.0 + ph) * 0.02;
      } else if (talking) {
        const amp = Math.max(0.18, Number(speechAmp ?? 0.45));
        torsoLean = 0.055 + Math.sin(t * 5.2 + ph) * 0.03 * amp;
        headTilt = lookBias * 0.04 + Math.sin(t * 7.5 + ph) * 0.045 * amp;
      } else {
        torsoLean = (seed % 2 === 0 ? 1 : -1) * 0.028 + Math.sin(t * 1.6 + ph) * 0.012;
        headTilt = lookBias * 0.055 + Math.sin(t * 1.8 + ph) * 0.02;
      }
    }
  }

  const drinkSip = isDrinking
    ? (action === "drink" || action === "drinking"
        ? Math.sin(Math.min(1, ap) * Math.PI)
        : 0.85 + 0.15 * Math.sin(t * 2.8 + ph))
    : 0;
  if (isDrinking) {
    headTilt += -0.14 * drinkSip;
  }

  const hitAmt = !isSitting && !isFallOrLaunch && opts.hitReact
    ? Math.max(0, Math.min(1, Number(opts.hitReact.amount) || 0))
    : 0;
  if (hitAmt > 0.001) {
    const worldDirX = Number(opts.hitReact.dirX ?? -dirFlip);
    const localSign = worldDirX * dirFlip >= 0 ? 1 : -1;
    dx += worldDirX * 16 * hitAmt * hScale;
    torsoLean += localSign * 0.28 * hitAmt;
    headTilt += localSign * 0.16 * hitAmt;
  }

  const isBean = opts.faceStyle === "bean" || face?.style === "bean";
  const effectiveFaceStyle = isBean ? "bean" : (opts.faceStyle || face?.style || null);
  const resolvedInk = resolveInkStyle({
    styleMode,
    faceStyle: effectiveFaceStyle,
    mood: opts.mood || "calm",
    inkScale: opts.inkScale,
  });
  const useHierarchy = Boolean(opts.in3D || isBean || (opts.inkScale !== undefined && opts.inkScale !== null));
  const ink = useHierarchy
    ? { ...resolvedInk, useInkRing: true }
    : {
        ...resolvedInk,
        outerW: 5.0,
        secondaryW: 4.5,
        detailW: 3.5,
        foldW: 2.4,
        noseW: 3.6,
        browW: 3.8,
        lashW: 4.5,
        useInkRing: false,
      };
  const stroke = ink.stroke;
  const skin = body.skin || "#f5cfb0";
  const top = outfit.top || { style: "tshirt", color: "#3b82f6", accent: "#f8fafc" };
  const bottom = outfit.bottom || { style: "pants", color: "#1e293b" };
  const shoesColor = outfit.shoes?.color || "#111827";
  const longSleeve = LONG_SLEEVE_TOPS.has(top.style);
  const isDress = top.style === "dress";
  const isSilhouette = opts.silhouette === true || (isBackView && styleMode === "2d-atmos" && !opts.in3D);
  const effectiveRim = resolveRimColor(styleMode, rimColor, opts.mood);
  const expr = resolveExpression(pose, action, opts, face);
  const shadowAlpha = opts.in3D ? 0.04 : (styleMode === "2d-atmos" ? 0.28 : 0.17);
  const facingSign = flipX * dirFlip;

  ctx.save();
  ctx.translate(x + dx + shockShake, y + dy + cheerBob + (isRunning ? 0 : walkBob));
  ctx.scale(hScale * facingSign, hScale);
  const actOffsets = computeActingLocalOffsets(opts.acting, {
    facingDir: facingSign,
    torsoW: drawProf.torsoW,
    allowContrapposto: !isSitting && !isRunning && !isWalking && !opts.inVehicle && bodyFallRot === 0,
  });
  if (actOffsets.active) {
    // Squash/stretch anchored at feet (y = 0) so feet stay firmly planted.
    ctx.scale(actOffsets.stretchX, actOffsets.squashY);
  }

  // Soft ground shadow (subtly shrinks when bouncing upward during stride or airborne launch; hidden in 3D billboard & car/moto mount)
  if (!opts.in3D && opts.inVehicle !== "car" && opts.inVehicle !== "moto") {
    const shadowPulse = groundShadowDy < -20
      ? Math.max(0.42, 1 + groundShadowDy / (440 * hScale))
      : 1 + (isWalking ? -Math.abs(Math.cos(walkAngle)) * 17.2 : walkBob) / 160;
    const shadowY = groundShadowDy !== 0 ? -groundShadowDy / hScale + 4 : 4;
    ctx.fillStyle = styleMode === "2d-atmos" ? "rgba(0, 0, 0, 0.48)" : "rgba(15, 23, 42, 0.2)";
    ctx.beginPath();
    ctx.ellipse(bodyFallRot !== 0 ? -110 * fallT : 0, shadowY, drawProf.torsoW * (bodyFallRot !== 0 ? 1.45 : 0.68) * shadowPulse, 16 * shadowPulse, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (opts.inVehicle === "car") {
    // Clip below car door sill so driver torso, arms on steering wheel, and head sit cleanly inside the cabin window
    ctx.beginPath();
    ctx.rect(-240, -560, 480, 485);
    ctx.clip();
  } else if (submerge > 0) {
    const subH = Math.max(0, Math.min(0.75, submerge)) * 260;
    ctx.beginPath();
    ctx.rect(-320, -600, 640, 600 - subH);
    ctx.clip();
  }

  if (bodyFallRot !== 0) {
    const fallPivotY = isKnockback ? -40 + 28 * fallT : -40;
    ctx.translate(0, fallPivotY);
    ctx.rotate(bodyFallRot);
    ctx.translate(0, -fallPivotY);
  }

  if (runningAction && runStep.dustAge < 1 && runMotion.effort > 0) {
    const { side, dustAge } = runStep;
    const spread = prof.torsoW * 0.28;
    const contactX = isApproachRun ? side * spread * 0.8 : side * spread * 0.72 + 36 * runMotion.effort;
    const direction = isApproachRun ? side * 0.45 : -1;
    for (let i = 0; i < 4; i++) {
      const radius = 5 + dustAge * (8 + i);
      const px = contactX + direction * (8 * i + dustAge * 31);
      const py = -2 - dustAge * (5 + i * 2);
      const opacity = 0.32 * (1 - dustAge) ** 2 * runMotion.effort;
      const dust = ctx.createRadialGradient(px, py, 0, px, py, radius);
      dust.addColorStop(0, `rgba(165, 148, 123, ${opacity})`);
      dust.addColorStop(1, "rgba(165, 148, 123, 0)");
      ctx.fillStyle = dust;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }
  }

  if (isRunning) ctx.translate(0, walkBob / hScale);

  const crouchDrop = (isSneak
    ? 18
    : isSwordClash
      ? 14
      : isZombieWalk
        ? 10
        : isCastSpell
          ? 6
          : isDragged
            ? 16
            : isDragActor
              ? 12
              : liftCrouch) + walkHipDrop;
  const hipY = isSitting ? -105 : -158 + crouchDrop;
  const torsoH = 136;
  const shoulderY = hipY - torsoH + 18 + breath;
  const shrugLift = shoulderShrug * 14;
  const shrugHeadDrop = shoulderShrug * 8;
  const headR = 64 * Number(body.headScale ?? 1.0) * (isBean ? 1.05 : 1.0);
  const headY = shoulderY - 22 - headR + shrugHeadDrop;
  const hairStyle = hair.style || "short";
  const hairColor = hair.color || "#261914";
  const backHairFill = isSilhouette ? "#0b101b" : hairColor;

  // 1. Legs & Shoes with 2-bone knee IK, foot lift, and shoe tilt
  const legSpread = drawProf.torsoW * 0.28;
  const legBase = isDress || bottom.style === "skirt" ? outfit.socks || skin : bottom.color || "#1e293b";
  const legColor = isSilhouette ? "#0f172a" : legBase;
  const shoeFill = isSilhouette ? "#0b0f19" : shoesColor;

  if (isRideMoto) {
    // Straddling tucked moto legs: symmetric front straddle when facing camera, else side-view footpeg tuck
    const motoLegs = opts.frontView
      ? [
          {
            hip: [-legSpread * 0.65, hipY],
            knee: [-(legSpread + 10), hipY + 10],
            ankle: [-(legSpread + 6), -12],
            legFill: legColor,
            bootFill: shoeFill,
            shadow: shadowAlpha,
            rim: effectiveRim,
            bootY: 0,
            bootTilt: 0,
          },
          {
            hip: [legSpread * 0.65, hipY],
            knee: [legSpread + 10, hipY + 10],
            ankle: [legSpread + 6, -12],
            legFill: legColor,
            bootFill: shoeFill,
            shadow: shadowAlpha,
            rim: effectiveRim,
            bootY: 0,
            bootTilt: 0,
          },
        ]
      : [
          {
            hip: [isSideView ? -2 : -legSpread * 0.38, hipY],
            knee: [isSideView ? 36 : legSpread * 0.78 + 20, hipY + (isSideView ? 36 : 34)],
            ankle: [-10, isSideView ? -22 : -20],
            legFill: isSilhouette ? legColor : darkenHexColor(legColor, isSideView ? 0.22 : 0.18),
            bootFill: isSilhouette ? shoeFill : darkenHexColor(shoeFill, isSideView ? 0.22 : 0.18),
            shadow: shadowAlpha + 0.12,
            rim: isBackView ? effectiveRim : null,
            bootY: isSideView ? -8 : -6,
            bootTilt: 0.24,
          },
          {
            hip: [isSideView ? 2 : legSpread * 0.25, hipY],
            knee: [isSideView ? 44 : legSpread * 0.92 + 26, hipY + (isSideView ? 42 : 40)],
            ankle: [-2, -16],
            legFill: legColor,
            bootFill: shoeFill,
            shadow: shadowAlpha,
            rim: effectiveRim,
            bootY: -2,
            bootTilt: 0.24,
          },
        ];
    for (const ml of motoLegs) {
      drawPolylineLimbCel(
        ctx,
        [ml.hip, ml.knee, ml.ankle],
        prof.legW,
        ml.legFill,
        stroke,
        ml.rim,
        ml.shadow,
        {
          lw: ink.outerW,
          inkRing: ink.useInkRing ? ink.inkRing : null,
          ringPad: 2.6 * ink.inkW,
          foldW: ink.foldW,
          darkRim: isSilhouette ? null : ink.darkRim,
        }
      );
      if (!isBean) {
        ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
        ctx.lineWidth = ink.foldW;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(ml.knee[0], ml.knee[1], prof.legW * 0.34, -0.5, 0.7);
        ctx.stroke();
      }
      drawShoe(ctx, ml.ankle[0], ml.bootFill, stroke, ml.rim, ml.bootY, ml.bootTilt, 1, isSideView, { ink, isBean });
    }
  } else if (isSitting) {
    if (isSideView) {
      const sitLegs = [
        { hx: -2, kx: 38, ky: hipY + 44, ax: 34, fill: darkenHexColor(legColor, 0.22), boot: darkenHexColor(shoeFill, 0.22), rim: null, shadow: shadowAlpha + 0.14 },
        { hx: 2, kx: 46, ky: hipY + 48, ax: 42, fill: legColor, boot: shoeFill, rim: effectiveRim, shadow: shadowAlpha },
      ];
      for (const sl of sitLegs) {
        drawPolylineLimbCel(
          ctx,
          [[sl.hx, hipY], [sl.kx, sl.ky], [sl.ax, -14]],
          prof.legW,
          sl.fill,
          stroke,
          sl.rim,
          sl.shadow,
          {
            lw: ink.outerW,
            inkRing: ink.useInkRing ? ink.inkRing : null,
            ringPad: 2.6 * ink.inkW,
            foldW: ink.foldW,
            darkRim: isSilhouette ? null : ink.darkRim,
          }
        );
        if (!isBean) {
          ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
          ctx.lineWidth = ink.foldW;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(sl.kx, sl.ky, prof.legW * 0.36, -0.4, 0.8);
          ctx.stroke();
        }
        drawShoe(ctx, sl.ax, sl.boot, stroke, sl.rim, 0, 0, 1, true, { ink, isBean });
      }
    } else {
      const sitLegOpts = {
        lw: ink.outerW,
        inkRing: ink.useInkRing ? ink.inkRing : null,
        ringPad: 2.6 * ink.inkW,
        foldW: ink.foldW,
        darkRim: isSilhouette ? null : ink.darkRim,
      };
      drawPolylineLimbCel(
        ctx,
        [[-legSpread, hipY], [-legSpread - 18, hipY + 48], [-legSpread - 12, -12]],
        prof.legW,
        legColor,
        stroke,
        effectiveRim,
        shadowAlpha,
        sitLegOpts
      );
      drawPolylineLimbCel(
        ctx,
        [[legSpread, hipY], [legSpread + 18, hipY + 48], [legSpread + 12, -12]],
        prof.legW,
        legColor,
        stroke,
        effectiveRim,
        shadowAlpha,
        sitLegOpts
      );
      // Seated knee crease shading (suppressed in clean bean mode)
      if (!isBean) {
        ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
        ctx.lineWidth = ink.foldW;
        ctx.lineCap = "round";
        for (const kx of [-legSpread - 18, legSpread + 18]) {
          ctx.beginPath();
          ctx.arc(kx, hipY + 48, prof.legW * 0.36, -0.4, 0.8);
          ctx.stroke();
        }
      }
      drawShoe(ctx, -legSpread - 12, shoeFill, stroke, effectiveRim, 0, 0, 1, false, { ink, isBean });
      drawShoe(ctx, legSpread + 12, shoeFill, stroke, effectiveRim, 0, 0, 1, false, { ink, isBean });
    }
  } else {
    const thighLen = 76;
    const calfLen = 74;
    const legs = [-1, 1].map((side) => {
      if (isApproach) {
        return computeApproachLegPose({
          side,
          legSpread,
          hipY,
          legZ: side < 0 ? lLegZ : rLegZ,
          isApproachRun,
          runLift: isApproachRun ? (1 + side * Math.sin(runStep.angle)) * 17 * runMotion.effort : null,
        });
      }
      if (isSneak && !isSideView) {
        const theta = side < 0 ? strideAngle : strideAngle + Math.PI;
        const s = Math.sin(theta);
        const c = Math.cos(theta);
        const hipX = side * legSpread * 0.92;
        const footLift = c > 0 ? Math.pow(c, 0.85) * 14 : 0;
        const footX = hipX + s * 30;
        const ankleY = -16 - footLift;
        const knee = computeElbow2D(hipX, hipY, footX, ankleY, -1, thighLen, calfLen);
        return {
          hipX,
          footX,
          ankleY,
          footLift: footLift + 2,
          tilt: 0.16 - (footLift / 14) * 0.12,
          shoeScale: 1,
          knee,
          legZ: 0,
          order: footLift + s * 2,
        };
      }
      if (isZombieWalk) {
        const theta = side < 0 ? strideAngle : strideAngle + Math.PI;
        const s = Math.sin(theta);
        const c = Math.cos(theta);
        const hipX = isSideView ? side * 2 : side * legSpread * 0.92;
        const liftMax = side < 0 ? 18 : 7;
        const footLift = c > 0 ? Math.pow(c, 0.85) * liftMax : 0;
        const footX = hipX + s * (side < 0 ? 24 : 18);
        const ankleY = -14 - footLift;
        const knee = computeElbow2D(hipX, hipY, footX, ankleY, -1, thighLen, calfLen);
        return {
          hipX,
          footX,
          ankleY,
          footLift,
          tilt: side > 0 ? 0.16 : -0.14 * (footLift / liftMax),
          shoeScale: 1,
          knee,
          legZ: isSideView && side < 0 ? -0.9 : 0,
          order: isSideView ? (side < 0 ? -1 : 1) + footLift * 0.01 : footLift + s * 2,
        };
      }
      if (isHitLaunch) {
        const hx = side * legSpread;
        if (launchAirU < 1) {
          const kick = Math.sin(launchAirU * Math.PI);
          const fx = hx + side * (16 + 10 * kick);
          const ankleY = -14 - (side > 0 ? 22 : 10) * kick;
          const knee = computeElbow2D(hx, hipY, fx, ankleY, -1, thighLen, calfLen);
          return {
            hipX: hx,
            footX: fx,
            ankleY,
            footLift: (side > 0 ? 22 : 10) * kick,
            tilt: side > 0 ? -0.35 * kick : 0.25 * kick,
            shoeScale: 1,
            knee,
            legZ: 0,
            order: side,
          };
        }
        return {
          hipX: hx,
          footX: hx,
          ankleY: -14,
          footLift: 0,
          tilt: 0,
          shoeScale: 1,
          knee: [hx, (hipY - 14) / 2],
          legZ: 0,
          order: side,
        };
      }
      if (isKnockback) {
        const hx = side * legSpread * (side < 0 ? 0.82 : 1.04);
        const footLift = (side > 0 ? 30 : 12) * fallT;
        const fx = hx + (side > 0 ? -30 : 12) * fallT;
        const ankleY = -14 - footLift;
        const knee = computeElbow2D(hx, hipY, fx, ankleY, -1, thighLen, calfLen);
        return {
          hipX: hx,
          footX: fx,
          ankleY,
          footLift,
          tilt: (side > 0 ? 0.28 : -0.18) * fallT,
          shoeScale: 1,
          knee,
          legZ: 0,
          order: side,
        };
      }
      if (isLiftHeavy || isShove || isStaffStrike || (isDragActor && !isWalking)) {
        const spreadMult = isStaffStrike ? 1.45 : isLiftHeavy ? 1.44 : isShove ? 1.38 : 1.32;
        const hx = isSideView ? side * 2 : side * legSpread * 0.96;
        const fx = isSideView ? (side < 0 ? -24 : 26) : side * legSpread * spreadMult;
        const ankleY = -14;
        const knee = computeElbow2D(hx, hipY, fx, ankleY, -1, thighLen, calfLen);
        return {
          hipX: hx,
          footX: fx,
          ankleY,
          footLift: 0,
          tilt: side > 0 && (isStaffStrike || isShove) ? 0.08 : 0,
          shoeScale: 1,
          knee,
          legZ: isSideView && side < 0 ? -0.9 : 0,
          order: side,
        };
      }
      if (isPushed) {
        if (action === "pushed") {
          const settle = Math.max(0, (ap - 0.78) / 0.22);
          const amp = 1 - settle;
          const theta = (side < 0 ? 0 : Math.PI) - ap * Math.PI * 3.8 + ph;
          const s = Math.sin(theta) * amp;
          const c = Math.cos(theta) * amp;
          const hx = isSideView ? side * 2 : side * legSpread * 0.95;
          const footLift = c > 0 ? Math.pow(c, 0.8) * 16 : 0;
          const fx = hx + s * 26 - 10 * amp;
          const ankleY = -14 - footLift;
          const knee = computeElbow2D(hx, hipY, fx, ankleY, -1, thighLen, calfLen);
          return {
            hipX: hx,
            footX: fx,
            ankleY,
            footLift,
            tilt: 0.18 * amp,
            shoeScale: 1,
            knee,
            legZ: isSideView && side < 0 ? -0.9 : 0,
            order: isSideView ? (side < 0 ? -1 : 1) + footLift * 0.01 : footLift + s * 2,
          };
        }
        const hx = isSideView ? side * 2 : side * legSpread;
        const fx = isSideView ? (side < 0 ? -16 : 14) : (side < 0 ? hx - legSpread * 0.35 : hx + legSpread * 0.35);
        const footLift = side > 0 ? 10 : 0;
        const ankleY = -14 - footLift;
        const knee = computeElbow2D(hx, hipY, fx, ankleY, -1, thighLen, calfLen);
        return {
          hipX: hx,
          footX: fx,
          ankleY,
          footLift,
          tilt: side > 0 ? -0.22 : 0.08,
          shoeScale: 1,
          knee,
          legZ: isSideView && side < 0 ? -0.9 : 0,
          order: side,
        };
      }
      if (isDragged && !isWalking) {
        const dragMove = action === "dragged" ? Math.sin(t * 7.5 + ph + (side < 0 ? 0 : Math.PI)) : 0;
        const hx = isSideView ? side * 2 : side * legSpread * 0.92;
        const footLift = action === "dragged" && dragMove > 0 ? dragMove * 13 : 0;
        const fx = hx + (opts.dragPullSide === "back" ? -18 : 22) + dragMove * 14;
        const ankleY = -14 - footLift;
        const knee = computeElbow2D(hx, hipY, fx, ankleY, -1, thighLen, calfLen);
        return {
          hipX: hx,
          footX: fx,
          ankleY,
          footLift,
          tilt: opts.dragPullSide === "back" ? 0.22 : -0.24,
          shoeScale: 1,
          knee,
          legZ: isSideView && side < 0 ? -0.9 : 0,
          order: isSideView ? (side < 0 ? -1 : 1) + footLift * 0.01 : footLift + side,
        };
      }
      if (isSwordClash || isCastSpell || isPunchFlurry) {
        const spreadMult = isSwordClash || isPunchFlurry ? 1.42 : 1.18;
        const hx = isSideView ? side * 2 : side * legSpread * 0.95;
        const fx = isSideView ? (side < 0 ? -24 : 26) : side * legSpread * spreadMult;
        const ankleY = -14;
        const knee = computeElbow2D(hx, hipY, fx, ankleY, -1, thighLen, calfLen);
        return {
          hipX: hx,
          footX: fx,
          ankleY,
          footLift: 0,
          tilt: (isSwordClash || isPunchFlurry) && side > 0 ? 0.08 : 0,
          shoeScale: 1,
          knee,
          legZ: isSideView && side < 0 ? -0.9 : 0,
          order: side,
        };
      }
      if (!isWalking && !isRunning && !(isSneak && isSideView)) {
        const hx = (isSideView ? side * 2 : side * legSpread) + actOffsets.hipShiftLocalX;
        const fx = isSideView ? (side < 0 ? -8 : 6) : side * legSpread + side * 6;
        return {
          hipX: hx,
          footX: fx,
          ankleY: -14,
          footLift: 0,
          tilt: isSideView ? 0 : side * 0.05,
          shoeScale: 1,
          knee: computeElbow2D(hx, hipY, fx, -14, -1, 73, 72),
          legZ: isSideView && side < 0 ? -0.9 : 0,
          order: side,
        };
      }
      const theta = side < 0 ? strideAngle : strideAngle + Math.PI;
      if (isBackView && (isWalking || isRunning)) {
        const hipX = side * legSpread * 0.85;
        const footX = hipX + side * 3;
        const liftPhase = Math.max(0, Math.sin(theta));
        const maxLift = isRunning ? 34 : 20;
        const footLift = liftPhase * maxLift;
        const ankleY = -14 - footLift;
        const knee = [hipX + side * 4, hipY + (ankleY - hipY) * 0.54 - footLift * 0.3];
        const shoeScale = 1 - 0.14 * liftPhase;
        return {
          hipX,
          footX,
          ankleY,
          footLift,
          tilt: 0,
          shoeScale,
          knee,
          legZ: 0,
          order: -liftPhase + side * 0.01,
        };
      }
      if ((isWalking && !isRunning) || (isSneak && isSideView)) {
        const hipX = isSideView ? side * 2 : side * legSpread * 0.85;
        const strideX = isSneak ? 32 : (isSideView ? 34 : 28);
        const liftMax = isSneak ? 18 : 22;
        const baseAnkleY = isSneak ? -16 : -14;
        // Phase-align cyclePos=0 with theta=PI/2 (contact), 0.25 passing, 0.5 toe-off, 0.75 swing peak
        const cyclePos = ((((theta - Math.PI / 2) / (Math.PI * 2)) % 1) + 1) % 1;
        let strideOffsetX;
        let footLift;
        let tilt;
        if (cyclePos < 0.5) {
          // Linear planted stance: foot moves steadily backward relative to hip so sole sticks without skating
          const u = cyclePos / 0.5;
          strideOffsetX = (1 - 2 * u) * strideX;
          footLift = 0;
          tilt = isSneak ? 0.12 : 0;
        } else {
          // Cycloid swing: zero ground speed at liftoff and touchdown
          const u = (cyclePos - 0.5) / 0.5;
          strideOffsetX = (-1 + 2 * u - Math.sin(Math.PI * 2 * u) / Math.PI) * strideX;
          footLift = Math.sin(Math.PI * u) * liftMax;
          tilt = (isSneak ? 0.08 : 0) + 0.24 * Math.sin(Math.PI * u) * (1 - 1.6 * u);
        }
        const footX = hipX + strideOffsetX;
        const ankleY = baseAnkleY - footLift;
        const knee = computeElbow2D(hipX, hipY, footX, ankleY, -1, thighLen, calfLen);
        return {
          hipX,
          footX,
          ankleY,
          footLift: isSneak ? footLift + 2 : footLift,
          tilt,
          shoeScale: 1,
          knee,
          legZ: isSideView && side < 0 ? -0.9 : 0,
          order: isSideView ? (side < 0 ? -1 : 1) + footLift * 0.01 : footLift + (strideOffsetX / strideX) * 2,
        };
      }
      const s = Math.sin(theta) * runMotion.effort;
      const c = Math.cos(theta) * runMotion.effort;
      const hipX = isSideView ? side * 2 : side * legSpread * (isRunning ? 1 - 0.28 * runMotion.effort : 0.85);
      const strideX = isSideView ? 34 : (isRunning ? 36 : 26);
      const liftMax = isRunning ? 40 : 18;
      const forwardLift = c > 0 ? Math.pow(c, 0.85) * liftMax : 0;
      const backKick =
        isRunning && c <= 0 && s < -0.2
          ? Math.pow(Math.min(1, (-s - 0.2) / 0.8), 1.15) * 16
          : 0;
      const footLift = Math.max(forwardLift, backKick);
      const footX = hipX + s * strideX;
      const ankleY = -14 - footLift;
      const knee = computeElbow2D(hipX, hipY, footX, ankleY, -1, thighLen, calfLen);
      const tilt =
        backKick > forwardLift
          ? 0.32 * (backKick / 16)
          : -0.22 * (forwardLift / liftMax);
      return {
        hipX,
        footX,
        ankleY,
        footLift,
        tilt,
        shoeScale: 1,
        knee,
        legZ: isSideView && side < 0 ? -0.9 : 0,
        order: isSideView ? (side < 0 ? -1 : 1) + footLift * 0.01 : footLift + s * 2,
      };
    });

    legs.sort((a, b) => a.order - b.order);
    for (const leg of legs) {
      const legBackAmt = (isApproach || isSideView) && leg.legZ < 0 ? -leg.legZ : 0;
      const legFwdAmt = isApproach && leg.legZ >= 0 ? leg.legZ : 0;
      const curLegW = isApproach
        ? prof.legW * (legBackAmt > 0 ? 1 - 0.08 * legBackAmt : 1 + 0.06 * legFwdAmt)
        : prof.legW;
      const curLegColor = legBackAmt > 0 ? darkenHexColor(legColor, 0.2 * legBackAmt) : legColor;
      const curShoeFill = legBackAmt > 0 ? darkenHexColor(shoeFill, 0.2 * legBackAmt) : shoeFill;
      const curLegShadow = legBackAmt > 0 ? shadowAlpha + 0.14 * legBackAmt : shadowAlpha;
      const curLegRim = legBackAmt > 0.25 && !isBackView ? null : effectiveRim;

      drawPolylineLimbCel(
        ctx,
        [[leg.hipX, hipY], leg.knee, [leg.footX, leg.ankleY]],
        curLegW,
        curLegColor,
        stroke,
        curLegRim,
        curLegShadow,
        {
          lw: ink.outerW,
          inkRing: ink.useInkRing ? ink.inkRing : null,
          ringPad: 2.6 * ink.inkW,
          foldW: ink.foldW,
          darkRim: isSilhouette ? null : ink.darkRim,
        }
      );
      if (!isBean) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
        ctx.beginPath();
        ctx.ellipse(leg.hipX, hipY + 12, curLegW * 0.48, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
        ctx.beginPath();
        ctx.ellipse(leg.knee[0] + 3, leg.knee[1] + 4, curLegW * 0.32, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
        ctx.lineWidth = ink.foldW;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(leg.knee[0] - 7, leg.knee[1] - 1);
        ctx.quadraticCurveTo(leg.knee[0], leg.knee[1] + 3, leg.knee[0] + 7, leg.knee[1] - 1);
        ctx.stroke();
      }

      drawShoe(ctx, leg.footX, curShoeFill, stroke, curLegRim, -leg.footLift, leg.tilt, leg.shoeScale, isSideView, { ink, isBean });
    }
  }

  // 2. Upper body (pivots cleanly at hipY so waist/backpack/hair stay attached during lean)
  if (leanDeg !== 0) {
    torsoLean += (leanDeg * Math.PI) / 180;
  }
  if (actOffsets.active) {
    torsoLean += actOffsets.torsoLeanRad;
    headTilt += actOffsets.headTiltRad;
  }
  ctx.save();
  ctx.translate(actOffsets.hipShiftLocalX, hipY);
  ctx.rotate(torsoLean);
  ctx.scale(1 - stretch * 0.48, 1 + stretch);
  ctx.translate(0, -hipY);

  const clothLag = -torsoLean * 26;
  const clothSway = clothLag + strideWave * (isRunning ? 10 : isWalking ? 5.5 : 0);
  const clothFlare = isRunning
    ? 6 + Math.abs(runPhase) * 6
    : isWalking
      ? 2.5 + Math.abs(walkPhase) * 2.5
      : 0;
  const clothFlutter = isRunning
    ? Math.sin(runAngle + 0.9) * 3.5
    : isWalking
      ? Math.sin(walkAngle + 0.9) * 1.8
      : 0;

  // Backpack behind torso
  const backpack = accessories.find((a) => a.type === "backpack");
  const packColor = backpack?.color || "#d97706";
  if (backpack || isCarryBackpack) {
    ctx.fillStyle = isSilhouette ? "#0b101b" : packColor;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = ink.outerW;
    roundRect(
      ctx,
      -drawProf.torsoW * 0.62 - (isSideView ? 10 : 0),
      shoulderY + 4,
      drawProf.torsoW * (isSideView ? 0.92 : 1.24),
      torsoH * 0.72,
      18
    );
    if (ink.useInkRing) drawInkRingHalo(ctx, ink.inkRing, ink.outerW + 2.6 * ink.inkW);
    ctx.fill();
    ctx.stroke();
    if (isBackView) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
      roundRect(ctx, -drawProf.torsoW * 0.42, shoulderY + 20, drawProf.torsoW * 0.84, torsoH * 0.34, 10);
      ctx.fill();
    }
  }

  // Resolve arms before torso so backward-swinging approach arms (armZ < 0) render behind the body
  const back3qOffset = isBack3Q ? back3qSide * 4 : 0;
  const shL = (isSideView ? -4 : -drawProf.torsoW / 2 + 3) + back3qOffset;
  const shR = (isSideView ? 4 : drawProf.torsoW / 2 - 3) + back3qOffset;
  let lShY = shoulderY + 11 - shrugLift - actOffsets.shoulderLiftPx - actOffsets.shoulderTiltPx;
  let rShY = shoulderY + 11 - shrugLift - actOffsets.shoulderLiftPx + actOffsets.shoulderTiltPx;
  const upperLen = 50 + (prof.torsoW - 108) * 0.1;
  const lowerLen = 48 + (prof.torsoW - 108) * 0.1;
  const armReach = upperLen + lowerLen;
  const armFill = isSilhouette
    ? "#0f172a"
    : (longSleeve ? top.color : skin);
  const handFillBase = isSilhouette ? "#0b101b" : skin;

  let armSpecs;
  if (useDepthArmSwing) {
    const buildApproachArm = (sideSign, shX, shY, armZ, hasHold) => {
      const poseRes = computeApproachArmPose({
        shX,
        shY,
        shoulderY,
        sideSign,
        armZ,
        isApproachRun: isRunning,
        upperLen,
        lowerLen,
      });
      const isBackArm = isSideView ? sideSign < 0 : armZ < 0;
      const backAmt = isBackArm ? Math.max(isSideView ? 0.8 : 0, -armZ) : 0;
      const fwdAmt = isBackArm ? 0 : Math.max(0, armZ);
      const darkenAmount = isBackArm ? 0.22 * backAmt : 0;
      return {
        shX,
        shY,
        elbow: poseRes.elbow,
        hand: poseRes.hand,
        limbW: isBackArm ? drawProf.limbW * (1 - 0.12 * backAmt) : drawProf.limbW * (1 + 0.08 * fwdAmt),
        handRadius: drawProf.limbW * 0.52 * (isBackArm ? 1 - 0.12 * backAmt : 1.0 + 0.16 * fwdAmt),
        darkenAmount,
        shadow: isBackArm ? shadowAlpha + 0.16 * backAmt : shadowAlpha,
        rim: isBackArm && !isBackView && backAmt > 0.25 ? null : effectiveRim,
        layer: isBackArm ? "before_torso" : "after_torso",
        hasHold,
      };
    };
    armSpecs = [
      buildApproachArm(-1, shL, lShY, lArmZ, false),
      buildApproachArm(1, shR, rShY, rArmZ, Boolean(hold)),
    ];
  } else {
    const walkArmSwing = isWalking ? walkPhase * 12 : 0;
    const walkArmX = isWalking ? walkPhase * (isSideView ? 38 : 18) : 0;
    const walkArmLift = isWalking ? Math.abs(walkPhase) * (isSideView ? 14 : 8) : 0;
    let lHand = [shL - (isSideView ? 2 : 8) - walkArmX, shoulderY + 94 - walkArmLift];
    let rHand = [shR + (isSideView ? 2 : 8) + walkArmX, shoulderY + 94 - walkArmLift];
    let lBend = 1;
    let rBend = isSideView ? 1 : -1;
    let lElbowOverride = null;
    let rElbowOverride = null;
    let deferRightArm = false;
    let holdAngle = 0;
    let backDepthArmPump = null;
    let isRelaxedIdle = false;

    const dirFlip = opts.facingDir !== undefined ? (opts.facingDir < 0 ? -1 : 1) : (opts.runDirection ?? 1);

    if (isHitLaunch) {
      lShY = shoulderY + 6;
      rShY = shoulderY + 6;
      lHand = [shL - 56 * fallT - 14, shoulderY - 46 * fallT + 22];
      rHand = [shR + 54 * fallT + 16, shoulderY - 38 * fallT + 20];
      lBend = -1;
      rBend = 1;
    } else if (isKnockback) {
      lShY = shoulderY + 6;
      rShY = shoulderY + 6;
      lHand = [shL - 14 - 4 * fallT, shoulderY + 32 - 36 * fallT];
      rHand = [shR + 14 - 84 * fallT, shoulderY + 30 + 44 * fallT];
      lBend = 1;
      rBend = -1;
    } else if (isRideMoto) {
      const steer = Math.sin(t * 3.2 + ph) * 4;
      if (opts.frontView) {
        lHand = [Math.min(-18, shL + 22), shoulderY + 48 + steer];
        rHand = [Math.max(18, shR - 22), shoulderY + 48 - steer];
        lElbowOverride = [-(drawProf.torsoW / 2 + 6), shoulderY + 34];
        rElbowOverride = [drawProf.torsoW / 2 + 6, shoulderY + 34];
        lBend = -1;
        rBend = 1;
      } else {
        lHand = [isSideView ? 54 : Math.max(drawProf.torsoW / 2 + 18, shR + 28), shoulderY + (isSideView ? 18 : 20) + steer];
        rHand = [isSideView ? 74 : shR + 70, shoulderY + 22 - steer];
        lBend = 1;
        rBend = 1;
      }
    } else if (isDriveCar) {
      const steer = Math.sin(t * 2.4 + ph) * 6;
      lHand = [Math.max(drawProf.torsoW / 2 + 16, shR + 20), shoulderY + 26 + steer];
      rHand = [shR + 58, shoulderY + 30 - steer];
      lBend = 1;
      rBend = 1;
    } else if (isDropSpill) {
      const slip = Math.max(0, Math.min(1, (ap - 0.15) / 0.18));
      const tremble = ap < 0.18 ? Math.sin(t * 28 + ph) * 3 : 0;
      if (slip < 0.12) {
        lHand = [shL - 22, shoulderY + 88];
        lBend = 1;
      } else {
        lHand = [shL - 50 - slip * 14, shoulderY + 28 - slip * 46];
        lBend = -1;
      }
      rHand = [shR + 42 + slip * 18 + tremble, shoulderY + 28 - slip * 34];
      rBend = 1;
      holdAngle = ap < 0.18 ? (ap / 0.18) * 0.65 : 0;
    } else if (isThrowAt) {
      const { wind, strike, settle } = computeSnapStrikeCurve(ap);
      const throwEnv = strike * (1 - settle * 0.45);
      const lAimX = shL + 46 * wind - 12;
      const lAimY = shoulderY + 56 - 24 * wind;
      const rWindX = shR + 18 - 30 * wind;
      const rWindY = shoulderY + 34 - 68 * wind;
      const lThrowX = shL - 20 - 30 * throwEnv;
      const lThrowY = shoulderY + 86 + 4 * throwEnv;
      const rThrowX = shR - 12 + 86 * throwEnv;
      const rThrowY = shoulderY - 34 + 44 * throwEnv;
      lHand = [lAimX + (lThrowX - lAimX) * strike, lAimY + (lThrowY - lAimY) * strike];
      rHand = [rWindX + (rThrowX - rWindX) * strike, rWindY + (rThrowY - rWindY) * strike];
      lBend = 1;
      rBend = 1;
      holdAngle = -0.38 * wind * (1 - strike) + 0.45 * throwEnv;
    } else if (isSplashThrow) {
      const wind = Math.min(1, ap / 0.24);
      const sweep = Math.max(0, Math.min(1, (ap - 0.22) / 0.22));
      const easeSweep = sweep * sweep * (3 - 2 * sweep);
      const recover = Math.max(0, (ap - 0.65) / 0.35);
      if (ap < 0.24) {
        lHand = [shL + 40 * wind - 10, shoulderY + 56 - 20 * wind];
        rHand = [shR + 18 - 28 * wind, shoulderY + 34 - 44 * wind];
        lBend = 1;
        rBend = 1;
        holdAngle = -0.35 * wind;
      } else {
        lHand = [shL - 18 - 26 * easeSweep * (1 - 0.4 * recover), shoulderY + 84];
        rHand = [shR - 10 + 84 * easeSweep * (1 - 0.35 * recover), shoulderY - 10 + 30 * easeSweep];
        lBend = 1;
        rBend = 1;
        holdAngle = (-0.35 + 1.15 * easeSweep) * (1 - 0.55 * recover);
      }
    } else if (isSwordClash) {
      const { wind, strike, settle } = computeSnapStrikeCurve(ap);
      const slashEnv = strike * (1 - settle * 0.35);
      const vib = ap >= 0.46 && ap <= 0.88 ? Math.sin(t * 42 + ph) * 3 * (1 - settle * 0.7) : 0;
      lHand = [shL - 44 - 20 * slashEnv, shoulderY + 34 - 10 * slashEnv];
      lBend = -1;
      rBend = 1;
      const rWindX = shR + 24 - 10 * wind;
      const rWindY = shoulderY + 20 - 58 * wind;
      const rTargetX = shR + 74;
      const rTargetY = shoulderY + 18;
      rHand = [
        rWindX + (rTargetX - rWindX) * slashEnv + vib,
        rWindY + (rTargetY - rWindY) * slashEnv - vib * 0.5,
      ];
      holdAngle = -0.52 * wind + 1.24 * slashEnv + vib * 0.015;
    } else if (isStaffStrike) {
      const { wind, strike, settle } = computeSnapStrikeCurve(ap);
      const slamEnv = strike * (1 - settle * 0.6);
      const panOffset = hold === "frying_pan" ? -Math.PI * 0.45 : 0;
      const twoHandStaff = hold === "wooden_staff";
      lBend = twoHandStaff ? 1 : -1;
      rBend = 1;
      const rWindX = shR + 20 - 34 * wind;
      const rWindY = shoulderY + 20 - 82 * wind;
      const lWindX = twoHandStaff ? shL + (shR - 14 - shL) * wind : shL - 38 * wind;
      const lWindY = twoHandStaff ? shoulderY + 32 - 70 * wind : shoulderY + 32;
      rHand = [rWindX + 84 * slamEnv, rWindY + 110 * slamEnv];
      lHand = twoHandStaff
        ? [lWindX + 56 * slamEnv, lWindY + 86 * slamEnv]
        : [lWindX - 18 * slamEnv, lWindY + 30 * slamEnv];
      holdAngle = panOffset - 1.25 * wind + 2.55 * slamEnv;
    } else if (isPunchFlurry) {
      if (action === "punch_flurry") {
        const { wind, strike, settle } = computeSnapStrikeCurve(ap);
        const snapEnv = strike * (1 - settle * 0.45);
        const jabWave = strike > 0 ? Math.sin((ap - 0.46) * Math.PI * 6) * (1 - settle) : 0;
        const rExt = snapEnv * (0.78 + 0.22 * Math.max(0, jabWave));
        const lExt = strike > 0 ? snapEnv * Math.max(0, -jabWave) * 0.85 : 0;
        const rGuardX = shR - 14 * wind;
        const rGuardY = shoulderY + 38 - 10 * wind;
        const lGuardX = shL + 28 * wind;
        const lGuardY = shoulderY + 34 - 12 * wind;
        rHand = [rGuardX + 86 * rExt, rGuardY + 4 * rExt];
        lHand = [lGuardX + 64 * lExt, lGuardY + 8 * lExt];
      } else {
        const punch = Math.sin(t * 16.5 + ph);
        const rExt = Math.max(0, punch);
        const lExt = Math.max(0, -punch);
        rHand = [shR + 12 + 64 * rExt, shoulderY + 28];
        lHand = [shL + 24 + 58 * lExt, shoulderY + 22];
      }
      lBend = 1;
      rBend = 1;
    } else if (isCastSpell) {
      const hover = Math.sin(t * 5 + ph) * 4;
      const charge = Math.min(1, ap / 0.32);
      lHand = [shL - 44 - 12 * charge, shoulderY + 6 - 22 * charge + hover];
      rHand = [shR + 40 + 26 * charge, shoulderY + 10 - 18 * charge - hover * 0.6];
      lBend = -1;
      rBend = 1;
      holdAngle = 0.22 * charge + Math.sin(t * 4 + ph) * 0.04;
    } else if (isCarryBackpack) {
      const strapBounce = isWalking ? Math.sin(walkAngle) * 3 : Math.sin(t * 2.2 + ph) * 1.5;
      lHand = [-drawProf.torsoW * 0.27, shoulderY + 38 + strapBounce];
      rHand = hold
        ? [shR + 36, shoulderY + 38 + strapBounce]
        : [drawProf.torsoW * 0.27, shoulderY + 38 - strapBounce];
      lBend = 1;
      rBend = hold ? 1 : -1;
    } else if (isLiftHeavy) {
      let liftY;
      if (action === "lift_heavy") {
        const crouchPhase = Math.min(1, ap / 0.28);
        const heavePhase = Math.max(0, Math.min(1, (ap - 0.28) / 0.42));
        const easeHeave = heavePhase * heavePhase * (3 - 2 * heavePhase);
        liftY = ap < 0.28 ? shoulderY + 62 + 34 * crouchPhase : shoulderY + 96 - 44 * easeHeave;
      } else {
        liftY = shoulderY + 72 + Math.sin(t * 28 + ph) * 1.2;
      }
      lHand = [Math.max(drawProf.torsoW / 2 + 16, shR + 18), liftY - 6];
      rHand = [Math.max(drawProf.torsoW / 2 + 24, shR + 28), liftY];
      lBend = 1;
      rBend = 1;
    } else if (isHoldHands) {
      const holdSide = opts.holdHandsSide === "left" ? -1 : 1;
      const gentleBob = isWalking ? walkArmSwing * 0.35 : Math.sin(t * 2.4 + ph) * 3;
      if (holdSide > 0) {
        rHand = [shR + 54, shoulderY + 58 + gentleBob];
        lHand = [shL - 10 - walkArmX, shoulderY + 102 + walkArmSwing];
        lBend = 1;
        rBend = 1;
      } else {
        lHand = [shL - 54, shoulderY + 58 + gentleBob];
        rHand = [shR + 10 + walkArmX, shoulderY + 102 - walkArmSwing];
        lBend = -1;
        rBend = -1;
      }
    } else if (isDragActor) {
      const tug = Math.sin(t * 5.5 + ph) * 8;
      if (opts.dragPullSide === "front") {
        lHand = [Math.max(drawProf.torsoW / 2 + 18, shR + 24) - tug * 0.6, shoulderY + 36];
        rHand = [shR + 52 - tug * 0.6, shoulderY + 42];
        lBend = 1;
        rBend = 1;
      } else {
        lHand = [shL - 56 - tug * 0.5, shoulderY + 50];
        rHand = [shR + 26 + walkArmX * 0.5, shoulderY + 62 - walkArmSwing * 0.5];
        lBend = -1;
        rBend = 1;
      }
    } else if (isDragged) {
      const flail = Math.sin(t * 11 + ph) * 8;
      if (opts.dragPullSide === "back") {
        lHand = [shL - 58, shoulderY + 24];
        rHand = [shR + 44 + flail, shoulderY + 34 - flail];
        lBend = -1;
        rBend = 1;
      } else {
        rHand = [shR + 62, shoulderY + 20];
        lHand = [shL - 44 - flail, shoulderY + 32 + flail];
        lBend = -1;
        rBend = 1;
      }
    } else if (isShove) {
      const { wind, strike, settle } = computeSnapStrikeCurve(ap);
      const pushEnv = strike * (1 - settle * 0.65);
      if (isSideView) {
        lHand = [shL + 8 * wind * (1 - pushEnv) + 68 * pushEnv, shoulderY + 34 - 10 * wind - 2 * pushEnv];
        rHand = [shR + 2 * wind * (1 - pushEnv) + 72 * pushEnv, shoulderY + 40 - 10 * wind - 2 * pushEnv];
      } else {
        const thrustTargetX = Math.max(drawProf.torsoW / 2 + 20, shR + 24);
        const lBaseX = shL + 18 * wind;
        const lBaseY = shoulderY + 42 - 12 * wind;
        const rBaseX = shR + 6 * wind;
        const rBaseY = shoulderY + 44 - 12 * wind;
        lHand = [lBaseX + (thrustTargetX - lBaseX) * pushEnv, lBaseY - 4 * pushEnv];
        rHand = [rBaseX + 66 * pushEnv, rBaseY - 4 * pushEnv];
      }
      lBend = 1;
      rBend = 1;
    } else if (isPushed) {
      const settle = action === "pushed" ? Math.max(0, (ap - 0.78) / 0.22) : 0;
      const flail = action === "pushed" ? Math.sin(ap * Math.PI * 4) * 14 * (1 - settle) : Math.sin(t * 7 + ph) * 8;
      const recoil = action === "pushed" ? Math.min(1, ap / 0.26) * (1 - settle) : 1;
      lHand = [shL - 10 - 34 * recoil, shoulderY + 105 - 83 * recoil + flail];
      rHand = [shR + 10 + 38 * recoil, shoulderY + 105 - 87 * recoil - flail];
      lBend = -1;
      rBend = 1;
    } else if (isZombieWalk) {
      const zSway = Math.sin(t * 4.2 + ph) * 5;
      lShY = shoulderY + 8;
      rShY = shoulderY + 13;
      lHand = [Math.max(drawProf.torsoW / 2 + 22, shR + 30), shoulderY + 6 + zSway];
      rHand = [shR + 68, shoulderY + 22 - zSway];
      lBend = 1;
      rBend = 1;
    } else if (isSneak) {
      if (isSideView) {
        const swingArm = walkPhase * 18;
        const liftArm = Math.abs(walkPhase) * 6;
        lHand = [shL + 36 - swingArm, shoulderY + 44 - liftArm];
        rHand = [shR + 38 + swingArm, shoulderY + 48 - liftArm];
      } else {
        const creep = walkPhase * 10;
        // Both arms reach stealthily forward (+X) past torso front edge with elbows tucked naturally
        lHand = [Math.max(drawProf.torsoW / 2 + 18, shR + 24) + creep * 0.6, shoulderY + 30 + creep * 0.5];
        rHand = [shR + 48 - creep * 0.6, shoulderY + 40 - creep * 0.5];
      }
      lBend = 1;
      rBend = 1;
    } else if (action === "hand_over") {
      const ret = ap > 0.82 ? Math.max(0, 1 - (ap - 0.82) / 0.18) : 1;
      const ext = Math.min(1, ap / 0.38) * ret;
      const restX = shR + 14;
      const restY = shoulderY + 91;
      if (isSideView) {
        lHand = [shL + 38 * ext, shoulderY + 38 - ext * 16];
        rHand = [restX + (shR + 74 - restX) * ext, restY + (shoulderY + 24 - restY) * ext];
        lBend = 1;
      } else {
        rHand = [restX + (shR + 74 - restX) * ext, restY + (shoulderY + 24 - restY) * ext];
        lHand = [shL - 10, shoulderY + 92];
        lBend = 1;
      }
      rBend = ext > 0.25 ? 1 : -1;
    } else if (action === "receive") {
      const ext = Math.min(1, ap / 0.35);
      rHand = [shR + 34 + ext * 22, shoulderY + 46 - ext * 10];
      rBend = 1;
      lHand = [shL - 10, shoulderY + 92];
      lBend = 1;
    } else if (action === "open_door") {
      const ext = Math.min(1, p / 0.5);
      rHand = [shR + 40 + ext * 36, shoulderY + 20];
      rBend = 1;
    } else if (isDrinking) {
      rHand = isSideView
        ? [shR + 38 - 12 * drinkSip, shoulderY + 36 - 64 * drinkSip]
        : [shR + 26 - 48 * drinkSip, shoulderY + 36 - 64 * drinkSip];
      rElbowOverride = [shR + (isSideView ? 12 : 10) - 2 * drinkSip, rShY + 22 - 10 * drinkSip];
      rBend = 1;
      holdAngle = -0.32 - 0.16 * drinkSip;
      deferRightArm = true;
    } else if (action === "hold" || (hold && !action && pose === "idle")) {
      const holdBob = Math.sin(t * 2.2 + ph) * 3.5;
      rHand = [shR + 34, shoulderY + 42 + holdBob];
      rBend = 1;
      lHand = [shL - 10, shoulderY + 92 + Math.sin(t * 1.8 + ph) * 2];
      lBend = 1;
    } else if (action === "pick_up") {
      const bend = Math.sin(Math.min(1, p * 1.35) * Math.PI);
      rHand = [shR + 30, shoulderY + 55 + bend * 38];
      rBend = 1;
    } else if (action === "sit_talk") {
      const g = Math.sin(t * 4.5 + ph) * 16;
      lHand = [shL - 16, shoulderY + 54 - g * 0.6];
      rHand = [shR + 28, shoulderY + 44 + g];
      lBend = 1;
      rBend = 1;
    } else if (isRunning) {
      const lPump = -runPhase;
      const rPump = runPhase;
      if (isBackView) {
        lHand = [shL - 5 + lPump * 4, shoulderY + 62 - Math.max(0, lPump) * 16 - Math.max(0, -lPump) * 12];
        lBend = 1;
        if (hold) {
          rHand = [shR + 18, shoulderY + 48 - rPump * 6];
          rBend = -1;
        } else {
          rHand = [shR + 5 - rPump * 4, shoulderY + 62 - Math.max(0, rPump) * 16 - Math.max(0, -rPump) * 12];
          rBend = -1;
        }
        backDepthArmPump = { l: lPump, r: hold ? null : rPump, running: true };
      } else if (isSideView) {
        lHand = [shL + 2 + lPump * 38, shoulderY + 56 - Math.max(0, lPump) * 14 + Math.max(0, -lPump) * 4];
        lBend = 1;
        if (hold) {
          rHand = [shR + 36, shoulderY + 40 - rPump * 8];
          rBend = 1;
        } else {
          rHand = [shR + 4 + rPump * 36, shoulderY + 56 - Math.max(0, rPump) * 14 + Math.max(0, -rPump) * 4];
          rBend = 1;
        }
      } else {
        lHand = [shL - 3 + lPump * 20, shoulderY + 59 - lPump * 11];
        lBend = 1;
        if (hold) {
          rHand = [shR + 34, shoulderY + 40 - rPump * 8];
          rBend = 1;
        } else {
          rHand = [shR + 3 + rPump * 20, shoulderY + 59 - rPump * 11];
          rBend = rHand[0] >= shR ? 1 : -1;
        }
      }
    } else if (isBackView && isWalking) {
      const lPump = -walkPhase;
      const rPump = walkPhase;
      lHand = [shL - 5 + lPump * 3, shoulderY + 90 - Math.max(0, lPump) * 14 - Math.max(0, -lPump) * 10];
      lBend = 1;
      if (hold) {
        rHand = [shR + 18, shoulderY + 52 - rPump * 4];
        rBend = -1;
      } else {
        rHand = [shR + 5 - rPump * 3, shoulderY + 90 - Math.max(0, rPump) * 14 - Math.max(0, -rPump) * 10];
        rBend = -1;
      }
      backDepthArmPump = { l: lPump, r: hold ? null : rPump, running: false };
    } else if (pose === "waving") {
      const w = Math.sin(t * 7.5 + ph) * 22;
      rShY = shoulderY + 5;
      rHand = [shR + 41 + w, shoulderY - 49];
      rBend = 1;
    } else if (pose === "cheering") {
      lShY = shoulderY + 5;
      rShY = shoulderY + 5;
      lHand = [shL - 32, shoulderY - 54];
      rHand = [shR + 32, shoulderY - 54];
      lBend = -1;
      rBend = 1;
    } else if (pose === "pointing") {
      rHand = [shR + 78, shoulderY + 12];
      rBend = 1;
    } else if (pose === "thinking") {
      rHand = [isSideView ? 24 : 18, headY + headR + 4];
      rElbowOverride = [shR + 10, rShY + 14];
      lHand = [shL + 15, shoulderY + 66];
      lBend = 1;
      rBend = 1;
      deferRightArm = true;
    } else if (pose === "shocked") {
      lShY = shoulderY + 6;
      rShY = shoulderY + 6;
      lHand = [shL - 28, headY + 16];
      rHand = [shR + 28, headY + 16];
      lBend = -1;
      rBend = 1;
    } else if (pose === "scared" || action === "scared") {
      const tr = Math.sin(t * 24 + ph) * 2.5;
      lShY = shoulderY + 7;
      rShY = shoulderY + 7;
      lHand = [shL - 14 + tr, shoulderY - 38];
      rHand = [shR + 14 - tr, shoulderY - 38];
      lBend = -1;
      rBend = 1;
    } else if (pose === "shrug") {
      lHand = [shL - 56, shoulderY + 18];
      rHand = [shR + 56, shoulderY + 18];
      lBend = -1;
      rBend = 1;
    } else if (pose === "arms_crossed") {
      if (isSideView) {
        lElbowOverride = [-2, shoulderY + 44];
        rElbowOverride = [-4, shoulderY + 46];
        lHand = [26, shoulderY + 42];
        rHand = [14, shoulderY + 46];
        lBend = 1;
        rBend = 1;
      } else {
        lElbowOverride = [-(drawProf.torsoW / 2 + 10), shoulderY + 46];
        rElbowOverride = [drawProf.torsoW / 2 + 10, shoulderY + 46];
        lHand = [drawProf.torsoW * 0.24, shoulderY + 44];
        rHand = [-drawProf.torsoW * 0.24, shoulderY + 48];
        lBend = 1;
        rBend = -1;
      }
    } else if (pose === "facepalm") {
      rShY = shoulderY + 5;
      lHand = [shL - 10, shoulderY + 104];
      rHand = [isSideView ? 28 : 14, headY + 14];
      lBend = 1;
      rBend = 1;
      deferRightArm = true;
    } else if (expr === "angry" || pose === "angry") {
      const jab = Math.sin(t * 9.5 + ph) * 10;
      lHand = [shL - 16, shoulderY + 88];
      lBend = 1;
      rHand = [shR + 68, shoulderY + 24 + jab];
      rBend = 1;
    } else if (talking && !hold && isStandingPose) {
      const amp = Math.max(0.25, Number(speechAmp ?? 0.5));
      const gest = Math.sin(t * 6.8 + ph) * 14 * amp;
      const gest2 = Math.cos(t * 4.4 + ph) * 4 * amp;
      rHand = [shR + 54, shoulderY + 38 + gest];
      rBend = 1;
      lHand = [shL - 12, shoulderY + 92 + gest2];
      lBend = 1;
    } else if (isStandingPose && !hold && !isSideView && !isWalking) {
      const idleArms = computeStandingIdleArms({
        pose,
        shL,
        shR,
        shoulderY,
        lShY,
        rShY,
        armReach,
        t,
        ph,
        facingDir: facingSign,
        acting: opts.acting,
      });
      lHand = idleArms.lHand;
      lBend = idleArms.lBend;
      rHand = idleArms.rHand;
      rBend = idleArms.rBend;
      isRelaxedIdle = idleArms.mode === "relaxed_idle";
    }

    let ikArmSide = null;
    let ikHandMode = null;
    let ikAimLocalAngle = 0;
    if (opts.ik?.active) {
      const aimWorld = Number(opts.ik.aimAngle2D ?? 0);
      const dirX = Math.cos(aimWorld) * facingSign;
      const dirY = -Math.sin(aimWorld);
      const ikMode = opts.ik.mode || "point_at";
      const crankPhase = Number(opts.ik.crankPhase ?? 0);
      const useFrontArm = dirX >= -0.25;
      ikArmSide = useFrontArm ? "right" : "left";
      ikHandMode = ikMode;

      const baseReach =
        ikMode === "point_at"
          ? armReach * 0.92
          : ikMode === "grab_hold"
            ? armReach * 0.8
            : armReach * 0.82;

      const activeShX = useFrontArm ? shR : shL;
      const activeShY = useFrontArm ? rShY : lShY;
      let hx = activeShX + dirX * baseReach;
      let hy = activeShY + dirY * baseReach;
      if (Array.isArray(opts.ik.handCardPosition)) {
        const pixelsPerMeter = 760 / 2.45;
        let cardLx = opts.ik.handCardPosition[0] * pixelsPerMeter / (hScale * facingSign);
        let cardLy = -opts.ik.handCardPosition[1] * pixelsPerMeter / hScale;
        if (actOffsets.active) {
          cardLx /= Math.max(0.001, actOffsets.stretchX);
          cardLy /= Math.max(0.001, actOffsets.squashY);
          const dxH = cardLx - actOffsets.hipShiftLocalX;
          const dyH = cardLy - hipY;
          const cT = Math.cos(-torsoLean);
          const sT = Math.sin(-torsoLean);
          cardLx = dxH * cT - dyH * sT;
          cardLy = dyH * cT + dxH * sT + hipY;
        }
        hx = cardLx;
        hy = cardLy;
        [hx, hy] = constrainArmTarget([activeShX, activeShY], [hx, hy], armReach * 0.96).hand;
      }

      if (ikMode === "crank_target") {
        const orbitR = 14;
        hx += Math.sin(crankPhase) * orbitR * facingSign;
        hy += -Math.cos(crankPhase) * orbitR;
        const odx = hx - activeShX;
        const ody = hy - activeShY;
        const dist = Math.hypot(odx, ody);
        const maxR = armReach * 0.96;
        if (dist > maxR && dist > 1e-4) {
          hx = activeShX + (odx / dist) * maxR;
          hy = activeShY + (ody / dist) * maxR;
        }
      }

      const ikBlend = actOffsets.active && !opts.acting.gripLocked && Number.isFinite(Number(opts.acting.ikWeight))
        ? Math.max(0, Math.min(1, Number(opts.acting.ikWeight)))
        : 1;
      const restHand = useFrontArm ? rHand : lHand;
      if (ikBlend < 0.999) {
        hx = restHand[0] + (hx - restHand[0]) * ikBlend;
        hy = restHand[1] + (hy - restHand[1]) * ikBlend;
        if (ikBlend < 0.08 && ikMode === "point_at") {
          ikHandMode = null;
        }
      }

      ikAimLocalAngle = Math.atan2(hy - activeShY, hx - activeShX);
      const bend = dirX >= 0 ? 1 : -1;
      if (useFrontArm) {
        rHand = [hx, hy];
        rElbowOverride = null;
        rBend = bend;
        deferRightArm = false;
        if (backDepthArmPump) backDepthArmPump.r = null;
      } else {
        lHand = [hx, hy];
        lElbowOverride = null;
        lBend = bend;
        if (backDepthArmPump) backDepthArmPump.l = null;
      }
    }

    if (actOffsets.active && !hold && !isWalking && !isRunning && !EXPLICIT_HIP_POSES.has(pose)) {
      const swayX = actOffsets.freeArmSwayPx;
      const dropY = actOffsets.freeArmDropPx;
      const maxFreeReach = isRelaxedIdle ? armReach * 0.986 : armReach * 0.96;
      if (ikArmSide !== "left") {
        lHand = constrainArmTarget([shL, lShY], [lHand[0] + swayX, lHand[1] + dropY], maxFreeReach).hand;
      }
      if (ikArmSide !== "right") {
        rHand = constrainArmTarget([shR, rShY], [rHand[0] - swayX * 0.65, rHand[1] + dropY], maxFreeReach).hand;
      }
    }

    const singleHandHold = resolveSingleHandHoldFreeArm({
      acting: opts.acting,
      isStandingPose,
      hold,
      pose,
      action,
      ikArmSide,
      isSideView,
      isWalking,
      isRunning,
      isTwoHanded:
        isCarryBackpack ||
        isLiftHeavy ||
        isHoldHands ||
        isDragActor ||
        isDragged ||
        isShove ||
        isPushed ||
        isDropSpill ||
        isThrowAt ||
        isSplashThrow ||
        isSwordClash ||
        isStaffStrike ||
        isPunchFlurry ||
        isCastSpell ||
        isZombieWalk ||
        isSneak,
    });
    if (singleHandHold.active) {
      const idleHoldArms = computeStandingIdleArms({
        pose,
        shL,
        shR,
        shoulderY,
        lShY,
        rShY,
        armReach,
        t,
        ph,
        facingDir: facingSign,
        acting: opts.acting,
        holdSide: singleHandHold.holdSide,
      });
      const swayX = actOffsets.freeArmSwayPx;
      const dropY = actOffsets.freeArmDropPx;
      const maxFreeReach = armReach * 0.986;
      if (singleHandHold.freeSide === "left") {
        lHand = constrainArmTarget([shL, lShY], [idleHoldArms.lHand[0] + swayX, idleHoldArms.lHand[1] + dropY], maxFreeReach).hand;
        lBend = idleHoldArms.lBend;
      } else if (singleHandHold.freeSide === "right") {
        rHand = constrainArmTarget([shR, rShY], [idleHoldArms.rHand[0] - swayX * 0.65, idleHoldArms.rHand[1] + dropY], maxFreeReach).hand;
        rBend = idleHoldArms.rBend;
      }
    }

    const showHeldItem = Boolean(hold) && !(isDropSpill && ap >= 0.18) && !(isThrowAt && ap >= 0.5);
    const lArmScale = backDepthArmPump && backDepthArmPump.l !== null
      ? (backDepthArmPump.running ? 0.60 - 0.16 * Math.abs(backDepthArmPump.l) : 0.84 - 0.14 * Math.abs(backDepthArmPump.l))
      : 1;
    const rArmScale = backDepthArmPump && backDepthArmPump.r !== null
      ? (backDepthArmPump.running ? 0.60 - 0.16 * Math.abs(backDepthArmPump.r) : 0.84 - 0.14 * Math.abs(backDepthArmPump.r))
      : 1;
    const lElbow = lElbowOverride || computeElbow2D(shL, lShY, lHand[0], lHand[1], lBend, upperLen * lArmScale, lowerLen * lArmScale);
    const rElbow = rElbowOverride || computeElbow2D(shR, rShY, rHand[0], rHand[1], rBend, upperLen * rArmScale, lowerLen * rArmScale);
    const sideBackArm = isSideView && !(isHoldHands && opts.holdHandsSide === "left");
    const leftInFrontChestBackView = Boolean(backDepthArmPump && backDepthArmPump.l !== null && backDepthArmPump.l > 0.15);
    const rightInFrontChestBackView = Boolean(backDepthArmPump && backDepthArmPump.r !== null && backDepthArmPump.r > 0.15);
    const leftBehindTorso =
      sideBackArm ||
      leftInFrontChestBackView ||
      isSneak ||
      isZombieWalk ||
      (isRideMoto && !opts.frontView) ||
      isDriveCar ||
      isLiftHeavy ||
      (isDragActor && opts.dragPullSide === "front") ||
      (isSplashThrow && ap < 0.24) ||
      (isThrowAt && ap < 0.46);
    armSpecs = [
      {
        shX: shL,
        shY: lShY,
        elbow: lElbow,
        hand: lHand,
        limbW: drawProf.limbW,
        handRadius: drawProf.limbW * 0.52,
        darkenAmount: leftBehindTorso ? (isSideView ? 0.2 : 0.14) : 0,
        shadow: leftBehindTorso ? shadowAlpha + 0.12 : shadowAlpha,
        rim: leftBehindTorso ? null : effectiveRim,
        layer: leftBehindTorso ? "before_torso" : "after_torso",
        hasHold: false,
        holdAngle: 0,
        ikHandMode: ikArmSide === "left" ? ikHandMode : null,
        ikAimLocalAngle: ikArmSide === "left" ? ikAimLocalAngle : 0,
      },
      {
        shX: shR,
        shY: rShY,
        elbow: rElbow,
        hand: rHand,
        limbW: drawProf.limbW,
        handRadius: drawProf.limbW * 0.52,
        darkenAmount: rightInFrontChestBackView ? 0.14 : 0,
        shadow: rightInFrontChestBackView ? shadowAlpha + 0.12 : shadowAlpha,
        rim: rightInFrontChestBackView ? null : effectiveRim,
        layer: deferRightArm ? "after_head" : (rightInFrontChestBackView ? "before_torso" : "after_torso"),
        hasHold: showHeldItem,
        holdAngle,
        ikHandMode: ikArmSide === "right" ? ikHandMode : null,
        ikAimLocalAngle: ikArmSide === "right" ? ikAimLocalAngle : 0,
      },
    ];
  }

  const renderArm = (arm) => {
    const curArmFill = arm.darkenAmount > 0 && armFill ? darkenHexColor(armFill, arm.darkenAmount) : armFill;
    const curHandFill = arm.darkenAmount > 0 ? darkenHexColor(handFillBase, arm.darkenAmount) : handFillBase;
    drawArmSleeveAndCuff(
      ctx,
      arm.shX,
      arm.shY,
      arm.elbow[0],
      arm.elbow[1],
      arm.hand[0],
      arm.hand[1],
      arm.limbW,
      drawProf.torsoW,
      shoulderY,
      top,
      longSleeve,
      isBackView,
      styleMode,
      stroke,
      arm.rim,
      arm.shadow,
      curArmFill,
      arm.darkenAmount,
      isSilhouette,
      isSideView,
      { ink, isBean }
    );
    ctx.fillStyle = curHandFill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = ink.secondaryW;
    if (arm.ikHandMode === "point_at") {
      const ang = arm.ikAimLocalAngle || 0;
      const fx = arm.hand[0] + Math.cos(ang) * (arm.handRadius * 1.65);
      const fy = arm.hand[1] + Math.sin(ang) * (arm.handRadius * 1.65);
      ctx.beginPath();
      ctx.arc(arm.hand[0], arm.hand[1], arm.handRadius * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = arm.handRadius * 0.72 + ink.secondaryW * 1.4;
      ctx.beginPath();
      ctx.moveTo(arm.hand[0], arm.hand[1]);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.strokeStyle = curHandFill;
      ctx.lineWidth = arm.handRadius * 0.72;
      ctx.beginPath();
      ctx.moveTo(arm.hand[0], arm.hand[1]);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.restore();
    } else if (arm.ikHandMode === "grab_hold" || arm.ikHandMode === "crank_target") {
      ctx.save();
      ctx.translate(arm.hand[0], arm.hand[1]);
      ctx.rotate(arm.ikAimLocalAngle || 0);
      ctx.beginPath();
      ctx.ellipse(0, 0, arm.handRadius * 1.12, arm.handRadius * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(arm.handRadius * 0.25, -arm.handRadius * 0.2, arm.handRadius * 0.42, -0.4, 2.2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(arm.hand[0], arm.hand[1], arm.handRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (arm.hasHold && hold) {
      drawHandItem(ctx, hold, arm.hand[0] + 6, arm.hand[1] - 4, stroke, {
        angle: arm.holdAngle || 0,
        t,
        lineWidth: ink.secondaryW,
      });
    }
  };

  // Back hair layer for front/side view (long / bob / side-swept ponytail)
  if (!isBackView) {
    drawBackHairLayer(ctx, { headY, headR, hairStyle, backHairFill, stroke, isSideView, ink, isBean });
  }

  for (const arm of armSpecs) {
    if (arm.layer === "before_torso") renderArm(arm);
  }

  // Neck column with crisp chin cast shadow
  const neckFill = isSilhouette ? "#0b101b" : skin;
  ctx.fillStyle = neckFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = ink.secondaryW;
  roundRect(ctx, -14, headY + headR - 10, 28, 30, 8);
  ctx.fill();
  ctx.stroke();

  if (!isBackView) {
    ctx.fillStyle = opts.in3D ? "rgba(15, 23, 42, 0.14)" : "rgba(15, 23, 42, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, headY + headR + 2, 13, 8, 0, 0, Math.PI);
    ctx.fill();
  }

  const torsoFill = isSilhouette ? "#0f172a" : (top.color || "#3b82f6");
  ctx.fillStyle = torsoFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = ink.outerW;
  traceTorsoPath(ctx, drawProf.torsoW, shoulderY, torsoH, 22, clothSway, clothFlare, isSideView, isBean);
  if (ink.useInkRing) drawInkRingHalo(ctx, ink.inkRing, ink.outerW + 2.6 * ink.inkW);
  ctx.fill();

  // Clipped torso cel-shading (skip heavy baked directional strips in 3D; bean keeps clean subtle 2-tone cel lift)
  ctx.save();
  traceTorsoPath(ctx, drawProf.torsoW, shoulderY, torsoH, 22, clothSway, clothFlare, isSideView, isBean);
  ctx.clip();
  if (!opts.in3D || isBean) {
    ctx.fillStyle = opts.in3D ? "rgba(255, 255, 255, 0.10)" : "rgba(255, 255, 255, 0.16)";
    roundRect(ctx, -drawProf.torsoW / 2 + 4, shoulderY - 2, drawProf.torsoW * 0.26, torsoH - 12, 12);
    ctx.fill();
    ctx.fillStyle = opts.in3D ? "rgba(20, 13, 28, 0.08)" : `rgba(15, 23, 42, ${shadowAlpha})`;
    roundRect(ctx, drawProf.torsoW * 0.16, shoulderY - 2, drawProf.torsoW * 0.42, torsoH + 8, 12);
    ctx.fill();
    if (!opts.in3D) {
      ctx.fillRect(-drawProf.torsoW, hipY - 12, drawProf.torsoW * 2, 24);
    }
  }

  if (!isBackView) {
    ctx.fillStyle = opts.in3D ? "rgba(15, 23, 42, 0.12)" : "rgba(15, 23, 42, 0.24)";
    ctx.beginPath();
    ctx.ellipse(isSideView ? 6 : 0, shoulderY, isSideView ? 18 : 26, 12, 0, 0, Math.PI);
    ctx.fill();
  }
  ctx.restore();

  // Torso outline + rim highlight (with subtle plum rim separation on dark outfits)
  ctx.strokeStyle = stroke;
  ctx.lineWidth = ink.outerW;
  traceTorsoPath(ctx, drawProf.torsoW, shoulderY, torsoH, 22, clothSway, clothFlare, isSideView, isBean);
  ctx.stroke();

  const torsoRim = effectiveRim || (!isSilhouette && isDarkHexSurface(torsoFill) ? ink.darkRim : null);
  if (torsoRim && !isBackView) {
    ctx.strokeStyle = torsoRim;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-drawProf.torsoW / 2 + 12, shoulderY - 2);
    ctx.quadraticCurveTo(-drawProf.torsoW / 2 + 4, shoulderY + 4, -drawProf.torsoW / 2 + 4, shoulderY + torsoH * 0.48);
    ctx.stroke();
  }

  if (!isBackView) {
    drawTorsoOutfitFront(ctx, { prof: drawProf, shoulderY, hipY, torsoH, top, bottom, isDress, stroke, clothSway, isSideView, isBean, ink });
    if (isCarryBackpack) {
      drawBackpackShoulderStraps(ctx, { prof: drawProf, shoulderY, torsoH, packColor, stroke, isBackView, isSideView, styleMode, isSilhouette, ink });
    }
  } else {
    drawBackCollar(ctx, { prof: drawProf, shoulderY, top, accessories, styleMode, isSilhouette, stroke, rim: effectiveRim, ink });
  }

  // Skirt / Dress hem with pleats, hem shading, and stride/lean follow-through
  if (bottom.style === "skirt" || isDress) {
    const skirtFill = isSilhouette ? "#0f172a" : (isDress ? top.color : bottom.color);
    const skirtDrop = isSitting ? 34 : 46;
    const skSway = clothSway;
    const skFlare = clothFlare;
    const skBL = -drawProf.torsoW * 0.68 - skFlare + skSway;
    const skBR = drawProf.torsoW * 0.68 + skFlare + skSway;
    const skYL = hipY + skirtDrop - Math.max(0, skSway) * 0.16;
    const skYR = hipY + skirtDrop - Math.max(0, -skSway) * 0.16;

    const traceSkirt = () => {
      ctx.beginPath();
      ctx.moveTo(-drawProf.torsoW * 0.48, hipY - 12);
      ctx.lineTo(drawProf.torsoW * 0.48, hipY - 12);
      ctx.quadraticCurveTo(drawProf.torsoW * 0.6 + skSway * 0.35, hipY + skirtDrop * 0.45, skBR, skYR);
      ctx.quadraticCurveTo(skSway, hipY + skirtDrop + 4 + clothFlutter, skBL, skYL);
      ctx.quadraticCurveTo(-drawProf.torsoW * 0.6 + skSway * 0.35, hipY + skirtDrop * 0.45, -drawProf.torsoW * 0.48, hipY - 12);
      ctx.closePath();
    };

    ctx.fillStyle = skirtFill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = ink.outerW;
    traceSkirt();
    if (ink.useInkRing) drawInkRingHalo(ctx, ink.inkRing, ink.outerW + 2.6 * ink.inkW);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
    ctx.fillRect(-drawProf.torsoW, hipY - 12, drawProf.torsoW * 2, 12);
    ctx.fillRect(-drawProf.torsoW, hipY + skirtDrop - 12, drawProf.torsoW * 2, 22);
    ctx.fillRect(drawProf.torsoW * 0.16 + skSway * 0.3, hipY - 12, drawProf.torsoW * 0.9, skirtDrop + 24);
    ctx.strokeStyle = isBean ? "rgba(36, 20, 43, 0.14)" : "rgba(15, 23, 42, 0.24)";
    ctx.lineWidth = ink.foldW;
    for (const px of [-drawProf.torsoW * 0.24, 0, drawProf.torsoW * 0.24]) {
      ctx.beginPath();
      ctx.moveTo(px * 0.75, hipY - 8);
      ctx.quadraticCurveTo(px * 0.95 + skSway * 0.4, hipY + skirtDrop * 0.45, px * 1.15 + skSway * 0.85, hipY + skirtDrop - 2);
      ctx.stroke();
    }
    ctx.restore();

    traceSkirt();
    ctx.stroke();
  }

  // Open coat / jacket / cardigan flaps swaying over hips or skirt
  drawCoatFlaps(ctx, { prof: drawProf, hipY, top, isSitting, isBackView, isSideView, styleMode, isSilhouette, stroke, shadowAlpha, clothSway, clothFlare, clothFlutter, ink, isBean });

  // Torso accessories: scarf, stethoscope (front-only; back-view shows clean coat back)
  if (!isBackView) {
    for (const acc of accessories) {
      if (acc.type === "scarf") {
        const scarfHalfW = Math.min(38, drawProf.torsoW * 0.46);
        ctx.fillStyle = acc.color || "#dc2626";
        ctx.strokeStyle = stroke;
        ctx.lineWidth = ink.secondaryW;
        roundRect(ctx, -scarfHalfW, shoulderY - 14, scarfHalfW * 2, 24, 10);
        ctx.fill();
        ctx.stroke();
        const tailSway = clothSway * 0.7;
        const tailX = isSideView ? 4 : 8;
        const tailW = isSideView ? 18 : 22;
        if (Math.abs(tailSway) < 0.1) {
          roundRect(ctx, tailX, shoulderY + 6, tailW, 54, 8);
        } else {
          ctx.beginPath();
          ctx.moveTo(tailX + 6, shoulderY + 6);
          ctx.lineTo(tailX + tailW - 6, shoulderY + 6);
          ctx.quadraticCurveTo(tailX + tailW, shoulderY + 6, tailX + tailW, shoulderY + 12);
          ctx.quadraticCurveTo(tailX + tailW + tailSway * 0.4, shoulderY + 34, tailX + tailW + tailSway, shoulderY + 52);
          ctx.quadraticCurveTo(tailX + tailW + tailSway, shoulderY + 60, tailX + tailW - 8 + tailSway, shoulderY + 60);
          ctx.lineTo(tailX + 8 + tailSway, shoulderY + 60);
          ctx.quadraticCurveTo(tailX + tailSway, shoulderY + 60, tailX + tailSway, shoulderY + 52);
          ctx.quadraticCurveTo(tailX + tailSway * 0.4, shoulderY + 34, tailX, shoulderY + 12);
          ctx.quadraticCurveTo(tailX, shoulderY + 6, tailX + 6, shoulderY + 6);
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
      } else if (acc.type === "stethoscope") {
        const stethR = isSideView ? 20 : 28;
        ctx.strokeStyle = acc.color || "#0f172a";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, shoulderY + 18, stethR, 0.1, Math.PI - 0.1);
        ctx.stroke();
        ctx.fillStyle = "#cbd5e1";
        ctx.strokeStyle = stroke;
        ctx.lineWidth = ink.detailW;
        ctx.beginPath();
        ctx.arc(isSideView ? -14 : -26, shoulderY + 46, isSideView ? 8.5 : 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // 3. Forward / resting arms with 2-bone elbow IK & seamless sleeves/cuffs
  for (const arm of armSpecs) {
    if (arm.layer === "after_torso") renderArm(arm);
  }

  // 6. Head + Ears + Expressive Face + Hair + Hats
  const isDirectionalTurn =
    !isFallOrLaunch &&
    (isWalking ||
      isRunning ||
      isApproach ||
      isSneak ||
      isShove ||
      (isRideMoto && !opts.frontView) ||
      isDriveCar ||
      isZombieWalk ||
      isDragActor ||
      isLiftHeavy ||
      action === "hand_over" ||
      action === "open_door" ||
      action === "receive" ||
      action === "throw_at" ||
      action === "splash_throw" ||
      action === "sword_clash" ||
      action === "staff_strike" ||
      isPunchFlurry ||
      pose === "pointing");
  let lookShift = 0;
  if (lookAt === "left") {
    lookShift = -12;
  } else if (lookAt === "right" || action === "look_at") {
    lookShift = 12;
  } else if (typeof lookAt === "number" && Number.isFinite(lookAt)) {
    lookShift = Math.max(-14, Math.min(14, lookAt * 12));
  } else if (lookAt !== "camera") {
    if (isSideView) {
      lookShift = 14;
    } else if (isDirectionalTurn) {
      lookShift = 9;
    } else if (opts.facingDir !== undefined && opts.facingDir < 0 && !isFallOrLaunch) {
      lookShift = 8;
    }
  }
  if (isSideView) {
    lookShift = 14;
  }
  const headTurnAmt = Math.max(-1, Math.min(1, lookShift / 12));
  const headTurnAbs = Math.abs(headTurnAmt);

  ctx.save();
  if (headTilt !== 0) {
    const neckPivotY = headY + headR - 4;
    ctx.translate(0, neckPivotY);
    ctx.rotate(headTilt);
    ctx.translate(0, -neckPivotY);
  }
  const { eyeY, mouthX, mouthY, headScaleRatio } = drawHeadAndBeanFace(ctx, {
    headY,
    headR,
    headTurnAmt,
    headTurnAbs,
    lookShift,
    isSideView,
    isBackView,
    isBack3Q,
    isSilhouette,
    in3D: Boolean(opts.in3D),
    skin,
    hairStyle,
    hairColor,
    backHairFill,
    expr,
    face,
    stroke,
    effectiveRim,
    styleMode,
    talking,
    speechAmp,
    t,
    ph,
    seed,
    isBean,
    ink,
    acting: opts.acting?.active ? opts.acting : null,
  });

  // Face accessories (glasses, mustache) draw before after_head arms so facepalm/drink sit on top
  if (!isBackView) {
    for (const acc of accessories) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = ink.secondaryW;
      if (acc.type === "glasses") {
        ctx.strokeStyle = acc.color || "#1e293b";
        ctx.lineWidth = ink.secondaryW;
        if (isSideView) {
          const nx = 20 * headScaleRatio;
          const fx = 38 * headScaleRatio;
          ctx.beginPath();
          ctx.ellipse(nx, eyeY, 11, 13, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(fx, eyeY, 7.5, 13, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(nx - 11, eyeY);
          ctx.lineTo(-20 * headScaleRatio, eyeY);
          ctx.moveTo(nx + 11, eyeY);
          ctx.lineTo(fx - 7.5, eyeY);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(-22 + lookShift, eyeY, 16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(22 + lookShift, eyeY, 16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-6 + lookShift, eyeY);
          ctx.lineTo(6 + lookShift, eyeY);
          ctx.stroke();
        }
      } else if (acc.type === "mustache") {
        ctx.fillStyle = acc.color || "#9ca3af";
        if (isSideView) {
          roundRect(ctx, mouthX - 11, mouthY - 13, 28, 11, 5);
        } else {
          roundRect(ctx, -22 + mouthX, mouthY - 14, 44, 12, 6);
        }
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  for (const arm of armSpecs) {
    if (arm.layer === "after_head") renderArm(arm);
  }

  // Headwear (hats) remain on top of after_head arms
  for (const acc of accessories) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = ink.secondaryW;
    if (acc.type === "cap" || acc.type === "police_cap") {
      ctx.fillStyle = isSilhouette ? "#0f172a" : (acc.color || "#1e3a8a");
      roundRect(ctx, -headR * 1.05, headY - headR - 14, headR * 2.1, 34, 14);
      ctx.fill();
      ctx.stroke();
      if (!isBackView) {
        ctx.fillStyle = acc.type === "police_cap" ? "#0f172a" : acc.color || "#2563eb";
        if (isSideView) {
          roundRect(ctx, -headR * 0.2, headY - headR + 12, headR * 1.45, 12, 6);
        } else {
          roundRect(ctx, -headR * 0.9, headY - headR + 12, headR * 2.15, 12, 6);
        }
        ctx.fill();
        ctx.stroke();
        if (acc.type === "police_cap") {
          ctx.fillStyle = "#facc15";
          ctx.beginPath();
          ctx.arc(isSideView ? headR * 0.56 : 0, headY - headR + 2, isSideView ? 8 : 10, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (acc.type === "chef_hat") {
      ctx.fillStyle = isSilhouette ? "#0f172a" : "#ffffff";
      roundRect(ctx, -headR * 0.9, headY - headR - 18, headR * 1.8, 30, 8);
      ctx.fill();
      ctx.stroke();
      for (const [cx, cy, cr] of [[-26, headY - headR - 26, 26], [26, headY - headR - 26, 26], [0, headY - headR - 34, 30]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (acc.type === "fedora") {
      ctx.fillStyle = isSilhouette ? "#0f172a" : (acc.color || "#926c44");
      roundRect(ctx, -headR * 1.35, headY - headR + 6, headR * 2.7, 14, 7);
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, -headR * 0.88, headY - headR - 30, headR * 1.76, 40, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-headR * 0.86, headY - headR - 2, headR * 1.72, 10);
    } else if (acc.type === "nurse_cap") {
      ctx.fillStyle = isSilhouette ? "#0f172a" : "#ffffff";
      roundRect(ctx, -46, headY - headR - 28, 92, 34, 8);
      ctx.fill();
      ctx.stroke();
      if (!isBackView) {
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(-12, headY - headR - 15, 24, 8);
        ctx.fillRect(-4, headY - headR - 23, 8, 24);
      }
    }
  }

  // Visual storytelling indicator (glow_nose, question, exclamation, sweat, heart)
  if (opts.indicator) {
    const hatClearance = getHeadTopClearance(headR, hairStyle, accessories);
    drawIndicator(ctx, { indicator: opts.indicator, headY, headR, lookShift, hatClearance, isBackView, isSideView, stroke, t, ph, facingSign, ink });
  }

  ctx.restore();
  ctx.restore();
  ctx.restore();

  const bw = Math.round(prof.torsoW * 1.6 * hScale);
  const bh = Math.round((430 + Math.max(0, stretch) * 272) * hScale);
  return {
    x: Math.round(x + dx - bw / 2),
    y: Math.round(y + dy - bh),
    w: bw,
    h: bh,
  };
}

/**
 * Compute exact character rig geometry from the same formulas used by `drawCharacter2D`,
 * in both local canvas units and 2D-in-3D billboard world meters (feet at y=0).
 * Excludes hats, hair overhang, and transparent card padding so cameras and QA measure the true face.
 */
export const BILLBOARD_CARD_REF_HEIGHT_M = 2.45;
export const BILLBOARD_CARD_REF_PX_H = 760;
export const BILLBOARD_BASE_DRAW_SCALE = 1.25;
export const POINT_FINGER_LEN_MULT = 1.65;

export const ACTING_HIP_SHIFT_LOCAL_SCALE = 160;
export const ACTING_SHOULDER_LIFT_LOCAL_SCALE = 120;

/**
 * Shared local-space offsets derived from `acting-planner.js` output.
 * Reused identically by `drawCharacter2D` and `engine.js` shoulder IK so ray & grip never detach.
 */
export function computeActingLocalOffsets(acting, opts = {}) {
  if (!acting || !acting.active) {
    return {
      active: false,
      hipShiftLocalX: 0,
      torsoLeanRad: 0,
      headTiltRad: 0,
      shoulderLiftPx: 0,
      shoulderTiltPx: 0,
      freeArmSwayPx: 0,
      freeArmDropPx: 0,
      squashY: 1,
      stretchX: 1,
    };
  }
  const f = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const facingSign = opts.facingDir !== undefined && Number(opts.facingDir) < 0 ? -1 : 1;
  const allowContrapposto = opts.allowContrapposto !== false;
  const torsoW = f(opts.torsoW, 108);

  const hipShiftLocalX = allowContrapposto
    ? clampN(f(acting.hipShiftX, 0) * ACTING_HIP_SHIFT_LOCAL_SCALE * facingSign, -16, 16)
    : 0;
  const torsoLeanRad = clampN(f(acting.torsoLeanOffset, 0) * facingSign, -0.35, 0.35);
  const headTiltRad = clampN(f(acting.headTiltOffset, 0) * facingSign, -0.4, 0.4);
  const shoulderLiftPx = clampN(f(acting.shoulderLift, 0) * ACTING_SHOULDER_LIFT_LOCAL_SCALE, -14, 14);
  const shoulderTiltPx = clampN(Math.sin(f(acting.shoulderTilt, 0)) * (torsoW * 0.42), -10, 10);
  const freeArmSwayPx = clampN(f(acting.freeArmSway, 0) * 26 * facingSign, -20, 20);
  const freeArmDropPx = clampN(f(acting.freeArmDrop, 0) * 12, -10, 16);
  const squashY = clampN(f(acting.squashY, 1), 0.85, 1.15);
  const stretchX = clampN(f(acting.stretchX, 1), 0.85, 1.15);

  return {
    active: true,
    hipShiftLocalX,
    torsoLeanRad,
    headTiltRad,
    shoulderLiftPx,
    shoulderTiltPx,
    freeArmSwayPx,
    freeArmDropPx,
    squashY,
    stretchX,
  };
}

const EXPLICIT_HIP_POSES = new Set(["hands_on_hips", "akimbo", "proud"]);
const TWO_ARM_HOLD_EXCLUDED_POSES = new Set(["arms_crossed", "thinking", "facepalm", "shrug", "angry", "pointing"]);
const SINGLE_HAND_HOLD_ACTIONS = new Set([
  "",
  "idle",
  "stand",
  "look_at",
  "hold",
  "drink",
  "drinking",
  "pick_up",
  "point_at",
  "open_door",
  "receive",
  "hand_over",
]);

/**
 * Determine whether the unoccupied opposite arm should relax at the character's side
 * during a single-hand `hold` in preview mode.
 * In `drawCharacter2D`, single-hand `hold` renders on the right arm (`armSpecs[1]`), so
 * when `ikArmSide` is `null` or `"right"`, the left arm is free (`holdSide: "right"`).
 */
export function resolveSingleHandHoldFreeArm(params = {}) {
  const inactive = { active: false, holdSide: null, freeSide: "none" };
  if (!params.acting?.active || !params.hold) return inactive;
  if (params.isStandingPose === false) return inactive;
  if (params.isSideView || params.isWalking || params.isRunning || params.isTwoHanded) return inactive;
  const pose = typeof params.pose === "string" ? params.pose : "idle";
  if (EXPLICIT_HIP_POSES.has(pose) || TWO_ARM_HOLD_EXCLUDED_POSES.has(pose)) return inactive;
  const action = typeof params.action === "string" ? params.action : "";
  const ikArmSide = params.ikArmSide === "left" || params.ikArmSide === "right" ? params.ikArmSide : null;
  if (!SINGLE_HAND_HOLD_ACTIONS.has(action) && ikArmSide === null) return inactive;
  const holdSide = ikArmSide === "left" ? "left" : "right";
  return {
    active: true,
    holdSide,
    freeSide: holdSide === "right" ? "left" : "right",
  };
}

/**
 * Compute resting standing arm targets for front/3/4/back views.
 * - Explicit hip poses (`hands_on_hips`, `akimbo`, `proud`): preserves akimbo hands-on-hips pose.
 * - Legacy (`!acting?.active`): preserves prior arm coordinates bit-identically.
 * - Preview (`acting?.active`): hangs arms relaxed and asymmetric at the sides.
 */
export function computeStandingIdleArms(params = {}) {
  const f = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pose = typeof params.pose === "string" ? params.pose : "idle";
  const shL = f(params.shL, -51);
  const shR = f(params.shR, 51);
  const shoulderY = f(params.shoulderY, -276);
  const lShY = f(params.lShY, shoulderY + 11);
  const rShY = f(params.rShY, shoulderY + 11);
  const armReach = Math.max(12, f(params.armReach, 98));
  const t = f(params.t, 0);
  const ph = f(params.ph, 0);
  const holdSide = params.holdSide === "left" || params.holdSide === "right" ? params.holdSide : null;
  const acting = params.acting && typeof params.acting === "object" ? params.acting : null;

  if (EXPLICIT_HIP_POSES.has(pose)) {
    return {
      mode: "hands_on_hips",
      lHand: [shL - 8, shoulderY + 94],
      rHand: [shR + 8, shoulderY + 94],
      lBend: 1,
      rBend: -1,
      freeSide: "none",
    };
  }

  if (!acting?.active) {
    return {
      mode: "legacy",
      lHand: [shL - 10, shoulderY + 93 + Math.sin(t * 1.8 + ph) * 2.5],
      rHand: [shR + 14, shoulderY + 91 + Math.cos(t * 1.6 + ph) * 2.5],
      lBend: 1,
      rBend: -1,
      freeSide: holdSide === "right" ? "left" : holdSide === "left" ? "right" : "both",
    };
  }

  const facingSign = params.facingDir !== undefined && f(params.facingDir, 1) < 0 ? -1 : 1;
  const styleBias = clampN(
    Math.abs(f(acting.hipShiftX, 0)) * 12 + Math.abs(f(acting.freeArmDrop, 0)) * 3,
    0,
    1.2
  );
  const shoulderBias = clampN(f(acting.shoulderTilt, 0) * 1.5, -0.35, 0.35);
  const breathScale = 0.35 + 0.65 * Math.min(1, styleBias);
  const lBreath = Math.sin(t * 1.55 + ph) * 2.0 * breathScale;
  const rBreath = Math.cos(t * 1.25 + ph + 0.9) * 1.8 * breathScale;

  const leftIsRelaxed = facingSign >= 0;
  const relaxRatioBase = 0.968 - styleBias * 0.008;
  const plumbRatioBase = 0.982;
  const lRatio = clampN(
    (leftIsRelaxed ? relaxRatioBase : plumbRatioBase) + shoulderBias * 0.012,
    0.958,
    0.986
  );
  const rRatio = clampN(
    (leftIsRelaxed ? plumbRatioBase : relaxRatioBase) - shoulderBias * 0.012,
    0.958,
    0.986
  );

  const relaxFlareBase = 0.145 + styleBias * 0.02;
  const plumbFlareBase = 0.095 + styleBias * 0.01;
  const lFlare = clampN(
    (leftIsRelaxed ? relaxFlareBase : plumbFlareBase) * armReach,
    7,
    armReach * 0.22
  );
  const rFlare = clampN(
    (leftIsRelaxed ? plumbFlareBase : relaxFlareBase) * armReach,
    7,
    armReach * 0.22
  );

  const lDist = armReach * lRatio;
  const rDist = armReach * rRatio;
  const lMinDy = Math.sqrt(Math.max(1, (armReach * 0.956) ** 2 - lFlare * lFlare));
  const rMinDy = Math.sqrt(Math.max(1, (armReach * 0.956) ** 2 - rFlare * rFlare));
  const lDy = Math.max(lMinDy, Math.sqrt(Math.max(1, lDist * lDist - lFlare * lFlare)) + lBreath);
  const rDy = Math.max(rMinDy, Math.sqrt(Math.max(1, rDist * rDist - rFlare * rFlare)) + rBreath);

  return {
    mode: "relaxed_idle",
    lHand: [shL - lFlare, lShY + lDy],
    rHand: [shR + rFlare, rShY + rDy],
    lBend: 1,
    rBend: -1,
    freeSide: holdSide === "right" ? "left" : holdSide === "left" ? "right" : "both",
  };
}

export function computeCharacterRigMetrics(look, opts = {}) {
  const body = look?.body || { height: 1.0, build: "regular", headScale: 1.0 };
  const prof = BUILD_PROFILES[body.build] || BUILD_PROFILES.regular;
  const effectiveFaceStyle = opts.faceStyle || look?.face?.style || null;
  const isBean = effectiveFaceStyle === "bean";
  const isSitting = opts.pose === "sitting" || opts.action === "sit_talk";
  const isSideView = Boolean(opts.sideView);
  const bodyHeight = Number.isFinite(Number(body.height)) && Number(body.height) > 0 ? Number(body.height) : 1.0;
  const actorScale = Number.isFinite(Number(opts.actorScale)) && Number(opts.actorScale) > 0 ? Number(opts.actorScale) : 1.0;
  const drawScale = Number.isFinite(Number(opts.drawScale)) && Number(opts.drawScale) > 0
    ? Number(opts.drawScale)
    : BILLBOARD_BASE_DRAW_SCALE;
  const cardHeightM = Number.isFinite(Number(opts.cardHeightM)) && Number(opts.cardHeightM) > 0
    ? Number(opts.cardHeightM)
    : BILLBOARD_CARD_REF_HEIGHT_M;
  const cardPxH = Number.isFinite(Number(opts.cardPxH)) && Number(opts.cardPxH) > 0
    ? Number(opts.cardPxH)
    : BILLBOARD_CARD_REF_PX_H;

  const torsoW = isSideView ? Math.round(prof.torsoW * 0.56) : prof.torsoW;
  const hipY = isSitting ? -105 : -158;
  const torsoH = 136;
  const shoulderY = hipY - torsoH + 18;
  const armShoulderY = shoulderY + 11;
  const shL = isSideView ? -4 : -torsoW / 2 + 3;
  const shR = isSideView ? 4 : torsoW / 2 - 3;
  const headScale = Number.isFinite(Number(body.headScale)) && Number(body.headScale) > 0 ? Number(body.headScale) : 1.0;
  const headR = 64 * headScale * (isBean ? 1.05 : 1.0);
  const headY = shoulderY - 22 - headR;
  const eyeY = headY - (isBean ? 2 : 4);
  const mouthY = headY + (isBean ? 22 : 24);
  const upperLen = 50 + (prof.torsoW - 108) * 0.1;
  const lowerLen = 48 + (prof.torsoW - 108) * 0.1;
  const armReach = upperLen + lowerLen;
  const handRadius = prof.limbW * 0.52;
  const pointFingerLen = handRadius * POINT_FINGER_LEN_MULT;

  // Convert local draw units -> world meters (origin at bottom-center feet)
  const pxToM = bodyHeight * drawScale * actorScale * (cardHeightM / cardPxH);
  const faceCenterY = -headY * pxToM;
  // Face oval (strictly chin-to-forehead skin contour, excluding hat/hair)
  const faceHeight = headR * (isBean ? 1.92 : 1.96) * pxToM;
  const faceWidth = headR * (isBean ? 2.04 : 1.96) * pxToM;
  const eyesCenterY = -eyeY * pxToM;
  const eyesHalfH = headR * 0.24 * pxToM;
  const eyesHalfW = headR * (isSideView ? 0.34 : 0.62) * pxToM;
  const mouthCenterY = -mouthY * pxToM;
  const mouthHalfH = headR * 0.14 * pxToM;
  const mouthHalfW = headR * 0.30 * pxToM;

  return {
    isBean,
    isSitting,
    bodyHeight,
    actorScale,
    pxToM,
    local: {
      torsoW,
      hipY,
      torsoH,
      shoulderY,
      armShoulderY,
      shL,
      shR,
      headR,
      headY,
      eyeY,
      mouthY,
      upperLen,
      lowerLen,
      armReach,
      handRadius,
      pointFingerLen,
    },
    world: {
      faceCenterY,
      faceHeight,
      faceWidth,
      eyesCenterY,
      eyesHalfH,
      eyesHalfW,
      mouthCenterY,
      mouthHalfH,
      mouthHalfW,
      shoulderY: -armShoulderY * pxToM,
      leftShoulderX: shL * pxToM,
      rightShoulderX: shR * pxToM,
      upperLen: upperLen * pxToM,
      lowerLen: lowerLen * pxToM,
      armReach: armReach * pxToM,
      handRadius: handRadius * pxToM,
      pointFingerLen: pointFingerLen * pxToM,
    },
  };
}
