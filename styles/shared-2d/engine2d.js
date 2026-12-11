/**
 * Shared 2D Cartoon Host Engine (`2d-sketch` & `2d-atmos`).
 * Implements the Host Contract expected by `core/render/player.html`:
 *   - init(root, storyboard, timing, opts)
 *   - seek(t, shot, ctx)       [pure function of t]
 *   - getSubjectBounds()       [returns [{ id, x, y, w, h }] in 1080x1920]
 *   - getActiveState()         [diagnostic snapshot for QA/tests]
 */

import { indexCatalog, resolveCharacterLook } from "../../core/assets/catalog-resolver.mjs";
import { drawCharacter2D, drawHandItem } from "./character2d.js";
import { handheldShake, evaluateCameraImpactPunch } from "../camera-effects.js";
import { isRunAction } from "../shared-motion.js";
import {
  CANVAS_W,
  CANVAS_H,
  FLOOR_Y,
  SCENES_WITH_BUILTIN_DOOR,
  drawScene2D,
  drawProp2D,
  drawAtmosphere2D,
  drawForegroundEdge2D,
  getRimColor,
} from "./scenes2d.js";
import {
  getSketchWobble,
  drawDeterministicGrain,
  drawChips2D,
  drawCountUp2D,
  drawDipToBlack,
} from "./craft2d.js";

const CHARACTER_PROP_TYPES = new Set(["character", "person", "stickman"]);
const KEEP_AFTER_POSE_ACTIONS = new Set([
  "drop_spill",
  "knockback",
  "fall_down",
  "hit_launch",
  "ride_moto",
  "drive_car",
]);
const KEEP_AFTER_VFX_ACTIONS = new Set(["drop_spill"]);
const VFX_ACTIONS = new Set([
  "drop_spill",
  "throw_at",
  "splash_throw",
  "sword_clash",
  "staff_strike",
  "cast_spell",
  "shove",
]);
const DIRECTIONAL_TARGET_ACTIONS = new Set([
  "throw_at",
  "splash_throw",
  "sword_clash",
  "staff_strike",
  "cast_spell",
  "hand_over",
  "open_door",
  "shove",
]);
const TARGET_FACING_REACTIONS = new Set([
  "knockback",
  "fall_down",
  "pushed",
  "hit_launch",
  "dragged",
]);
const LOCOMOTION_MOVE_ACTIONS = new Set([
  "walk",
  "zombie_walk",
  "sneak",
  "carry_backpack",
  "hold_hands",
  "drag_actor",
  "dragged",
]);
const KNOWN_HAND_ITEMS = new Set([
  "magnifier",
  "coffee_cup",
  "clipboard",
  "phone",
  "briefcase",
  "flashlight",
  "book",
  "frying_pan",
  "gift_box",
  "key",
  "thai_sword",
  "wooden_staff",
]);

function seededUnit(seed) {
  let s = (Math.imul(Number(seed) || 1, 1664525) + 1013904223) >>> 0;
  s ^= s >>> 15;
  s = Math.imul(s, 0x85ebca6b) >>> 0;
  s ^= s >>> 13;
  return (s >>> 0) / 4294967296;
}

function resolveSpillPalette(itemType, spillColor) {
  const hint = `${itemType || ""} ${spillColor || ""}`.toLowerCase();
  if (hint.includes("water") || hint.includes("blue")) {
    return {
      fill: "#38bdf8",
      dark: "#0284c7",
      shine: "rgba(224, 242, 254, 0.85)",
    };
  }
  if (hint.includes("beer") || hint.includes("amber")) {
    return {
      fill: "#f59e0b",
      dark: "#b45309",
      shine: "rgba(254, 243, 199, 0.78)",
    };
  }
  return {
    fill: "#6b3a1e",
    dark: "#451a03",
    shine: "rgba(253, 230, 138, 0.45)",
  };
}

function resolveActorTimeline(actor, shotPose, progress) {
  const basePose = actor.pose || shotPose || "idle";
  if (actor.action) {
    const start = Number(actor.actionStart ?? 0);
    const defaultEnd = actor.action === "run" ? 0.65 : 1;
    const end = Math.max(start + 0.001, Number(actor.actionEnd ?? defaultEnd));
    const u = Math.max(0, Math.min(1, (progress - start) / (end - start)));
    const inWin = progress >= start && progress <= end;
    const keepPoseAfter = KEEP_AFTER_POSE_ACTIONS.has(actor.action) && progress > end;
    const keepVfxAfter = KEEP_AFTER_VFX_ACTIONS.has(actor.action) && progress > end;
    const active = inWin || keepPoseAfter;
    return {
      pose: basePose,
      action: active ? actor.action : null,
      actionProgress: keepPoseAfter ? 1 : u,
      target: actor.target || null,
      seatOn: actor.seatOn || null,
      object: actor.object || null,
      from: actor.from || null,
      to: actor.to || null,
      start,
      end,
      vfxSteps:
        VFX_ACTIONS.has(actor.action) && (inWin || keepVfxAfter)
          ? [
              {
                action: actor.action,
                u: keepVfxAfter ? 1 : u,
                start,
                end,
                target: actor.target || null,
                object: actor.object || null,
                hold: actor.hold || null,
                from: actor.from || null,
                to: actor.to || null,
                placePos: actor.placePos || null,
                spillColor: actor.spillColor || null,
              },
            ]
          : [],
    };
  }

  if (Array.isArray(actor.sequence) && actor.sequence.length > 0) {
    let inWinStep = null;
    let lastCompletedStep = null;
    const vfxSteps = [];
    for (const st of actor.sequence) {
      if (!st || !st.action) continue;
      const start = Number(st.start ?? 0);
      const end = Math.max(start + 0.001, Number(st.end ?? 1));
      const u = Math.max(0, Math.min(1, (progress - start) / (end - start)));
      const inWin = progress >= start && progress <= end;
      const keepPoseAfter = KEEP_AFTER_POSE_ACTIONS.has(st.action) && progress > end;
      const keepVfxAfter = KEEP_AFTER_VFX_ACTIONS.has(st.action) && progress > end;
      if (inWin) {
        inWinStep = { ...st, start, end, u };
      } else if (progress > end) {
        lastCompletedStep = { ...st, start, end, u: 1, keepPoseAfter };
      }
      if (VFX_ACTIONS.has(st.action) && (inWin || keepVfxAfter)) {
        vfxSteps.push({
          action: st.action,
          u: keepVfxAfter ? 1 : u,
          start,
          end,
          target: st.target || actor.target || null,
          object: st.object || actor.object || null,
          hold: st.hold || actor.hold || null,
          from: st.from || actor.from || null,
          to: st.to || actor.to || null,
          placePos: st.placePos || actor.placePos || null,
          spillColor: st.spillColor || actor.spillColor || null,
        });
      }
    }
    const activeStep = inWinStep || (lastCompletedStep?.keepPoseAfter ? lastCompletedStep : null);
    if (activeStep) {
      return {
        pose: activeStep.pose || basePose,
        action: activeStep.action,
        actionProgress: activeStep.u,
        target: activeStep.target || actor.target || null,
        seatOn: activeStep.seatOn || actor.seatOn || null,
        object: activeStep.object || actor.object || null,
        from: activeStep.from || actor.from || null,
        to: activeStep.to || actor.to || null,
        start: activeStep.start,
        end: activeStep.end,
        vfxSteps,
      };
    }
    return {
      pose: basePose,
      action: null,
      actionProgress: progress,
      target: actor.target || null,
      seatOn: actor.seatOn || null,
      object: actor.object || null,
      from: actor.from || null,
      to: actor.to || null,
      start: 0,
      end: 1,
      vfxSteps,
    };
  }

  return {
    pose: basePose,
    action: null,
    actionProgress: progress,
    target: actor.target || null,
    seatOn: actor.seatOn || null,
    object: actor.object || null,
    from: actor.from || null,
    to: actor.to || null,
    start: 0,
    end: 1,
    vfxSteps: [],
  };
}

function drawDropSpillFloorVfx(ctx, vfx) {
  const { landX, landY, scale, u, stroke, pal } = vfx;
  if (u < 0.42) return;
  const raw = Math.max(0, Math.min(1, (u - 0.42) / 0.46));
  const ease = 1 - Math.pow(1 - raw, 3);
  const rx = (22 + 82 * ease) * scale;
  const ry = (7 + 22 * ease) * scale;

  ctx.save();
  ctx.translate(landX, landY);
  ctx.fillStyle = pal.fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(2, 3.5 * scale);

  // Main puddle + organic side lobes
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(-rx * 0.56, ry * 0.28, rx * 0.38, ry * 0.55, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(rx * 0.62, -ry * 0.18, rx * 0.32, ry * 0.48, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner darker liquid pool + glossy rim crescent
  ctx.fillStyle = pal.dark;
  ctx.beginPath();
  ctx.ellipse(rx * 0.04, ry * 0.08, rx * 0.72, ry * 0.64, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = pal.shine;
  ctx.lineWidth = Math.max(1.8, 3 * scale);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(0, -ry * 0.14, rx * 0.68, ry * 0.56, 0, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Satellite floor droplets
  for (let i = 0; i < 3; i++) {
    const ang = -0.5 + i * 1.35;
    const dx = Math.cos(ang) * rx * 1.16;
    const dy = Math.sin(ang) * ry * 1.18;
    ctx.fillStyle = pal.fill;
    ctx.beginPath();
    ctx.ellipse(dx, dy, (6 + i * 2) * scale * ease, (3 + i) * scale * ease, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawDropSpillAirVfx(ctx, vfx) {
  const { startX, startY, landX, landY, scale, dir, u, t, item, stroke, pal, seed } = vfx;
  ctx.save();

  // 1. Falling or resting tilted cup
  if (u >= 0.16) {
    let cupX;
    let cupY;
    let cupRot;
    if (u < 0.55) {
      const fallU = (u - 0.16) / (0.55 - 0.16);
      cupX = startX + (landX + dir * 24 * scale - startX) * fallU;
      cupY = startY + (landY - 12 * scale - startY) * (fallU * fallU);
      cupRot = dir * (0.45 + fallU * 1.15);
    } else {
      const settleU = Math.min(1, (u - 0.55) / 0.16);
      const settleEase = 1 - Math.pow(1 - settleU, 2);
      const bounce = u < 0.71 ? Math.sin(settleU * Math.PI) * 14 * scale : 0;
      cupX = landX + dir * (24 + 92 * settleEase) * scale;
      cupY = landY - 12 * scale - bounce;
      cupRot = dir * (1.6 + 0.08 * settleEase);
    }

    ctx.save();
    ctx.translate(cupX, cupY);
    ctx.rotate(cupRot);
    ctx.scale(scale, scale);
    drawHandItem(ctx, item, 0, 18, stroke, { t });
    ctx.restore();

    // Popped coffee lid fluttering free
    if (item === "coffee_cup" && u >= 0.2 && u < 0.85) {
      const lidU = Math.min(1, (u - 0.2) / 0.42);
      const lx = landX - dir * (20 + 36 * lidU) * scale;
      const ly = u < 0.62 ? cupY - Math.sin(lidU * Math.PI) * 44 * scale : landY - 6 * scale;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(-dir * (0.4 + lidU * 2.2));
      ctx.scale(scale, scale);
      ctx.fillStyle = "#451a03";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-19, -5, 38, 10, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Streaming liquid droplets during fall
  if (u >= 0.12 && u < 0.72) {
    const dropSpan = (u - 0.12) / (0.72 - 0.12);
    ctx.fillStyle = pal.fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.5, 2.5 * scale);
    for (let i = 0; i < 7; i++) {
      const localU = Math.max(0, Math.min(1, dropSpan * 1.35 - i * 0.08));
      if (localU <= 0 || localU >= 1) continue;
      const jx = (seededUnit(seed + i * 19) - 0.5) * 44 * scale;
      const dx = startX + (landX - startX) * localU + jx * localU;
      const dy = startY + (landY - startY) * (localU * localU);
      const r = (5 + seededUnit(seed + i * 31) * 4) * scale;
      ctx.beginPath();
      ctx.ellipse(dx, dy, r * 0.75, r * 1.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 3. Comic liquid splash arcs upon floor impact
  if (u >= 0.46 && u <= 0.88) {
    const spU = (u - 0.46) / 0.42;
    const fade = 1 - Math.pow(spU, 1.8);
    ctx.globalAlpha *= fade;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (0.35 + (i >> 1) * 0.38) * side;
      const reachX = spread * (78 + 42 * spU) * scale;
      const apexY = -(48 + (i % 3) * 28) * Math.sin(Math.min(1, spU * 1.15) * Math.PI * 0.68) * scale;
      const endX = landX + reachX;
      const endY = landY - 4 * scale + apexY * (1 - spU * 0.55);
      const ctrlX = landX + reachX * 0.48;
      const ctrlY = landY + apexY * 1.45;

      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(3, (9 - spU * 4) * scale);
      ctx.beginPath();
      ctx.moveTo(landX + spread * 14 * scale, landY - 4 * scale);
      ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
      ctx.stroke();

      ctx.strokeStyle = pal.fill;
      ctx.lineWidth = Math.max(1.8, (5.5 - spU * 2.5) * scale);
      ctx.stroke();

      // Leading splash bead
      ctx.fillStyle = pal.fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1.5, 2.2 * scale);
      ctx.beginPath();
      ctx.arc(endX, endY, Math.max(2.5, (6.5 - spU * 2.5) * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawThrowAtVfx(ctx, vfx) {
  const { startX, startY, endX, endY, scale, dir, u, t, item, stroke } = vfx;
  if (u < 0.32 || u > 0.98) return;

  const arcH = Math.max(115 * scale, Math.abs(endX - startX) * 0.42);
  const evalArc = (k) => ({
    x: startX + (endX - startX) * k,
    y: startY + (endY - startY) * k - 4 * arcH * k * (1 - k),
  });

  ctx.save();
  if (u <= 0.85) {
    const flyU = Math.max(0, Math.min(1, (u - 0.32) / (0.85 - 0.32)));
    const cur = evalArc(flyU);

    // Tapered motion-blur ribbon trail behind the thrown object
    const trailStart = Math.max(0, flyU - 0.28);
    if (flyU > trailStart + 0.01) {
      const segs = 14;
      const pts = [];
      for (let s = 0; s <= segs; s++) {
        const k = trailStart + ((flyU - trailStart) * s) / segs;
        pts.push(evalArc(k));
      }
      const leftEdge = [];
      const rightEdge = [];
      for (let s = 0; s <= segs; s++) {
        const f = s / segs;
        const pPrev = pts[Math.max(0, s - 1)];
        const pNext = pts[Math.min(segs, s + 1)];
        const tx = pNext.x - pPrev.x;
        const ty = pNext.y - pPrev.y;
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        const halfW = 11 * scale * Math.pow(f, 1.35);
        leftEdge.push({ x: pts[s].x + nx * halfW, y: pts[s].y + ny * halfW });
        rightEdge.push({ x: pts[s].x - nx * halfW, y: pts[s].y - ny * halfW });
      }
      const tailPt = pts[0];
      const ribbonGrad = ctx.createLinearGradient(tailPt.x, tailPt.y, cur.x, cur.y);
      ribbonGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
      ribbonGrad.addColorStop(0.55, "rgba(254, 240, 138, 0.52)");
      ribbonGrad.addColorStop(1, "rgba(255, 255, 255, 0.92)");

      ctx.fillStyle = ribbonGrad;
      ctx.beginPath();
      ctx.moveTo(leftEdge[0].x, leftEdge[0].y);
      for (let s = 1; s <= segs; s++) ctx.lineTo(leftEdge[s].x, leftEdge[s].y);
      for (let s = segs; s >= 0; s--) ctx.lineTo(rightEdge[s].x, rightEdge[s].y);
      ctx.closePath();
      ctx.fill();
    }

    // Spinning thrown object at 1.25x flight scale
    const spinRot = flyU * Math.PI * 5 * dir;
    const flightScale = scale * 1.25;
    ctx.save();
    ctx.translate(cur.x, cur.y);
    ctx.rotate(spinRot);
    ctx.scale(flightScale, flightScale);
    if (item && KNOWN_HAND_ITEMS.has(item)) {
      drawHandItem(ctx, item, 0, 18, stroke, { t });
    } else {
      // Cel-shaded fallback thrown sphere/parcel
      ctx.fillStyle = "#f97316";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fed7aa";
      ctx.beginPath();
      ctx.arc(-6, -6, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Crisp impact starburst & flash on target at u >= 0.82
  if (u >= 0.82) {
    const impU = Math.max(0, Math.min(1, (u - 0.82) / (0.98 - 0.82)));
    const fade = 1 - Math.pow(impU, 1.5);
    const rOuter = (36 + 58 * impU) * scale;
    const rInner = rOuter * 0.42;
    ctx.save();
    ctx.globalAlpha *= fade;
    ctx.translate(endX, endY);

    // Radial impact flash wash
    const flashR = rOuter * 1.45;
    const flashGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, Math.max(4, flashR));
    flashGrad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    flashGrad.addColorStop(0.45, "rgba(254, 240, 138, 0.68)");
    flashGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
    ctx.fillStyle = flashGrad;
    ctx.beginPath();
    ctx.arc(0, 0, flashR, 0, Math.PI * 2);
    ctx.fill();

    // Expanding shockwave ring
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = Math.max(1.8, (4.5 - 2.5 * impU) * scale);
    ctx.beginPath();
    ctx.arc(0, 0, (24 + 62 * impU) * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp comic starburst
    ctx.fillStyle = "#fef08a";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(2, 3.2 * scale);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner bright white star core
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.15;
      const r = (i % 2 === 0 ? rOuter * 0.58 : rInner * 0.45);
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawSlashCrescent(ctx, cx, cy, radius, angle, sweep, thickness, rimColor) {
  if (sweep <= 0.02 || thickness <= 0.5) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const startA = -sweep * 0.5;
  const endA = sweep * 0.5;
  const steps = 24;
  const halfChord = Math.max(4, radius * Math.sin(Math.min(Math.PI * 0.48, sweep * 0.5)));

  const traceTaperedArc = (width, outBias = 0.22) => {
    const outer = [];
    const inner = [];
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const a = startA + (endA - startA) * f;
      const env = Math.pow(Math.sin(f * Math.PI), 0.78);
      const rOut = radius + width * outBias * env;
      const rIn = radius - width * (1 - outBias) * env;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      outer.push([ca * rOut, sa * rOut]);
      inner.push([ca * rIn, sa * rIn]);
    }
    ctx.beginPath();
    ctx.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i <= steps; i++) ctx.lineTo(outer[i][0], outer[i][1]);
    for (let i = steps; i >= 0; i--) ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.closePath();
  };

  // Outer motion-blur glow fading smoothly to translucent tips
  const outerGrad = ctx.createLinearGradient(0, -halfChord, 0, halfChord);
  outerGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
  outerGrad.addColorStop(0.22, rimColor);
  outerGrad.addColorStop(0.5, "rgba(254, 240, 138, 0.82)");
  outerGrad.addColorStop(0.78, rimColor);
  outerGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = outerGrad;
  traceTaperedArc(thickness * 1.45, 0.3);
  ctx.fill();

  // Sleek white-gold inner core fading to translucent tips
  const coreGrad = ctx.createLinearGradient(0, -halfChord, 0, halfChord);
  coreGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
  coreGrad.addColorStop(0.25, "rgba(254, 240, 138, 0.55)");
  coreGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.96)");
  coreGrad.addColorStop(0.75, "rgba(254, 240, 138, 0.55)");
  coreGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = coreGrad;
  traceTaperedArc(thickness * 0.72, 0.18);
  ctx.fill();

  ctx.restore();
}

function drawSwordClashVfx(ctx, vfx) {
  const { cx, cy, scale, u, stroke, seed } = vfx;
  if (u < 0.18 || u > 0.98) return;

  const fade = u > 0.86 ? Math.max(0, 1 - (u - 0.86) / 0.12) : 1;
  ctx.save();
  ctx.globalAlpha *= fade;

  // 1. Sleek tapered gradient motion-blur slash arcs
  if (u >= 0.22) {
    const slashU = Math.min(1, (u - 0.22) / 0.24);
    const arcPulse = 0.78 + 0.22 * Math.sin(u * Math.PI * 6);
    const rad = (92 + 34 * slashU) * scale;
    drawSlashCrescent(ctx, cx - 12 * scale, cy + 6 * scale, rad, -0.58, 1.95 * slashU, 20 * scale * arcPulse, "rgba(253, 224, 71, 0.52)");
    drawSlashCrescent(ctx, cx + 12 * scale, cy - 6 * scale, rad * 0.94, Math.PI - 0.54, 1.85 * slashU, 18 * scale * arcPulse, "rgba(56, 189, 248, 0.48)");
  }

  // 2. Yellow/orange spark bursts at clash point
  if (u >= 0.26) {
    const burstCycle = ((u - 0.26) / 0.34) % 1;
    const starScale = (0.75 + 0.45 * Math.sin(burstCycle * Math.PI)) * scale;

    // Central comic impact starburst
    ctx.save();
    ctx.translate(cx, cy);
    for (const [points, rOut, rIn, col, doStroke] of [
      [8, 52 * starScale, 17 * starScale, "#f97316", true],
      [8, 38 * starScale, 13 * starScale, "#facc15", false],
      [6, 22 * starScale, 8 * starScale, "#fef9c3", false],
    ]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const a = (i / (points * 2)) * Math.PI * 2 + burstCycle * 0.4;
        const r = i % 2 === 0 ? rOut : rIn;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      if (doStroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(1.5, 2.5 * scale);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Radial flying yellow/orange sparks
    ctx.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + (seededUnit(seed + i * 13) - 0.5) * 0.35;
      const spd = 85 + seededUnit(seed + i * 29) * 95;
      const life = (burstCycle + i * 0.09) % 1;
      const d0 = (12 + life * spd) * scale;
      const d1 = d0 + (22 - life * 10) * scale;
      const grav = 28 * life * life * scale;
      const x0 = cx + Math.cos(ang) * d0;
      const y0 = cy + Math.sin(ang) * d0 + grav;
      const x1 = cx + Math.cos(ang) * d1;
      const y1 = cy + Math.sin(ang) * d1 + grav * 1.15;

      ctx.strokeStyle = i % 2 === 0 ? "#fde047" : "#fb923c";
      ctx.lineWidth = Math.max(2, (5.2 - life * 3.2) * scale);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x1, y1, Math.max(1.2, (2.6 - life * 1.4) * scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawThaiYantCircle(ctx, cx, cy, R, rotOuter, rotInner, scale) {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer radiant golden aura
  const aura = ctx.createRadialGradient(0, 0, Math.max(0.1, R * 0.15), 0, 0, Math.max(0.5, R * 1.5));
  aura.addColorStop(0, "rgba(254, 240, 138, 0.5)");
  aura.addColorStop(0.5, "rgba(245, 158, 11, 0.25)");
  aura.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.5, 0, Math.PI * 2);
  ctx.fill();

  const strokeGlow = (width, color) => {
    ctx.strokeStyle = "rgba(217, 119, 6, 0.72)";
    ctx.lineWidth = width + 4.5 * scale;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };

  // Rotating outer Yant ring + 8 Unalom (อุณาโลม) sacred flourishes
  ctx.save();
  ctx.rotate(rotOuter);
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  strokeGlow(3 * scale, "#fef08a");

  ctx.beginPath();
  ctx.arc(0, 0, R * 0.8, 0, Math.PI * 2);
  strokeGlow(2.4 * scale, "#fde047");

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    // Sacred Yant spire + spiral Unalom tick on ring rim
    ctx.beginPath();
    ctx.arc(0, -R * 0.9, R * 0.055, 0, Math.PI * 1.85);
    ctx.quadraticCurveTo(-R * 0.04, -R * 1.04, 0, -R * 1.12);
    strokeGlow(2 * scale, "#fef9c3");

    // Khom rune dots between spires
    ctx.rotate(Math.PI / 8);
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(0, -R * 0.9, Math.max(1.5, 3 * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Counter-rotating 8-point sacred Yant diamond-square star
  ctx.save();
  ctx.rotate(rotInner);
  const sq = R * 0.56;
  for (const ang of [0, Math.PI / 4]) {
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.rect(-sq, -sq, sq * 2, sq * 2);
    strokeGlow(2.4 * scale, "#fef08a");
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.36, 0, Math.PI * 2);
  strokeGlow(2.2 * scale, "#ffffff");
  ctx.restore();

  ctx.restore();
}

function drawCastSpellVfx(ctx, vfx) {
  const { cx, cy, targetX, targetY, scale, u, t, seed } = vfx;
  if (u < 0.02 || u > 0.99) return;

  const popRaw = Math.min(1, u / 0.18);
  const pop = 1 - Math.pow(1 - popRaw, 3);
  const fade = u > 0.86 ? Math.max(0, 1 - (u - 0.86) / 0.13) : 1;

  ctx.save();
  ctx.globalAlpha *= fade;

  // 1. Rotating glowing Thai Yant magic rune circle
  const R = 82 * scale * pop;
  const rotOuter = u * Math.PI * 2.4 + t * 1.2;
  const rotInner = -u * Math.PI * 1.8 - t * 0.9;
  drawThaiYantCircle(ctx, cx, cy, R, rotOuter, rotInner, scale);

  // 2. Charging core orb & shooting beam toward target
  const dx = targetX - cx;
  const dy = targetY - cy;
  const dist = Math.hypot(dx, dy) || 1;
  const beamAngle = Math.atan2(dy, dx);

  if (u < 0.36) {
    const chU = Math.min(1, u / 0.34);
    const orbR = (10 + 18 * chU) * scale;
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, Math.max(2, orbR * 2.1));
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, "rgba(254, 240, 138, 0.95)");
    g.addColorStop(0.8, "rgba(249, 115, 22, 0.45)");
    g.addColorStop(1, "rgba(249, 115, 22, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, orbR * 2.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const shootU = Math.max(0, Math.min(1, (u - 0.36) / 0.52));
    const headFrac = Math.min(1, shootU * 1.45);
    const headX = cx + dx * headFrac;
    const headY = cy + dy * headFrac;
    const beamLen = dist * headFrac;
    const widthPulse = 0.85 + 0.15 * Math.sin(t * 28);

    // Glowing outer aura + bright white-gold inner core
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(headX, headY);
    ctx.strokeStyle = "rgba(249, 115, 22, 0.22)";
    ctx.lineWidth = 46 * scale * widthPulse;
    ctx.stroke();

    ctx.strokeStyle = "rgba(245, 158, 11, 0.46)";
    ctx.lineWidth = 28 * scale * widthPulse;
    ctx.stroke();

    ctx.strokeStyle = "rgba(253, 224, 71, 0.92)";
    ctx.lineWidth = 15 * scale * widthPulse;
    ctx.stroke();

    ctx.strokeStyle = "#fef9c3";
    ctx.lineWidth = 8.5 * scale * widthPulse;
    ctx.stroke();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4.2 * scale * widthPulse;
    ctx.stroke();

    // Spiraling mystical energy ribbons along the beam
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(beamAngle);
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      const segs = 14;
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const bx = beamLen * f;
        const env = Math.sin(f * Math.PI);
        const by = sign * Math.sin(f * Math.PI * 4 - t * 18) * 18 * scale * env;
        if (i === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.strokeStyle = sign > 0 ? "rgba(254, 240, 138, 0.85)" : "rgba(56, 189, 248, 0.72)";
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();

    // Leading glowing energy orb
    const orbR = 24 * scale;
    const orbGrad = ctx.createRadialGradient(headX, headY, 2, headX, headY, Math.max(3, orbR * 2.1));
    orbGrad.addColorStop(0, "#ffffff");
    orbGrad.addColorStop(0.35, "rgba(254, 240, 138, 0.96)");
    orbGrad.addColorStop(0.7, "rgba(249, 115, 22, 0.55)");
    orbGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(headX, headY, orbR * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Impact glow wash, ring & sparks when orb reaches target
    if (headFrac >= 0.88) {
      const impU = Math.max(0, Math.min(1, (shootU - 0.6) / 0.4));
      const washAlpha = 1 - impU * 0.45;
      const washR = (76 + 52 * Math.sin(impU * Math.PI * 0.7)) * scale;
      const washGrad = ctx.createRadialGradient(targetX, targetY, 4, targetX, targetY, Math.max(6, washR));
      washGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.58 * washAlpha).toFixed(3)})`);
      washGrad.addColorStop(0.4, `rgba(253, 224, 71, ${(0.42 * washAlpha).toFixed(3)})`);
      washGrad.addColorStop(0.75, `rgba(249, 115, 22, ${(0.18 * washAlpha).toFixed(3)})`);
      washGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
      ctx.fillStyle = washGrad;
      ctx.beginPath();
      ctx.arc(targetX, targetY, washR, 0, Math.PI * 2);
      ctx.fill();

      const ringR = (28 + 64 * impU) * scale;
      ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - impU * 0.7).toFixed(3)})`;
      ctx.lineWidth = Math.max(2, 5 * scale * (1 - impU * 0.5));
      ctx.beginPath();
      ctx.arc(targetX, targetY, ringR, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + seededUnit(seed + i * 7) * 0.4;
        const r = ringR * 0.85;
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(targetX + Math.cos(a) * r, targetY + Math.sin(a) * r, Math.max(2, 4.5 * scale * (1 - impU * 0.5)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

function drawSplashThrowVfx(ctx, vfx) {
  const { startX, startY, endX, endY, scale, u, pal, stroke, seed } = vfx;
  if (u < 0.16 || u > 0.96) return;

  const dx = endX - startX;
  const dy = endY - startY;
  const dist = Math.max(40 * scale, Math.hypot(dx, dy));
  const baseAngle = Math.atan2(dy, dx);

  ctx.save();

  // 1. Sweeping fan sheet of liquid arcing out of the cup
  if (u >= 0.18 && u <= 0.56) {
    const sweepU = (u - 0.18) / 0.38;
    const fade = 1 - Math.pow(sweepU, 1.6);
    const reach = dist * Math.min(0.82, 0.25 + sweepU * 0.9);
    const spread = 0.28 + sweepU * 0.12;
    ctx.save();
    ctx.globalAlpha *= fade * 0.72;
    ctx.fillStyle = pal.fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.5, 2.5 * scale);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(
      startX + Math.cos(baseAngle - spread * 0.65) * reach * 0.6,
      startY + Math.sin(baseAngle - spread * 0.65) * reach * 0.6,
      startX + Math.cos(baseAngle - spread) * reach,
      startY + Math.sin(baseAngle - spread) * reach + 18 * scale * sweepU
    );
    ctx.quadraticCurveTo(
      startX + Math.cos(baseAngle) * reach * 1.12,
      startY + Math.sin(baseAngle) * reach * 1.12 + 22 * scale * sweepU,
      startX + Math.cos(baseAngle + spread) * reach,
      startY + Math.sin(baseAngle + spread) * reach + 24 * scale * sweepU
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = pal.shine;
    ctx.lineWidth = Math.max(1.5, 3.2 * scale);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(startX + Math.cos(baseAngle) * 14 * scale, startY + Math.sin(baseAngle) * 14 * scale);
    ctx.quadraticCurveTo(
      startX + Math.cos(baseAngle - 0.08) * reach * 0.55,
      startY + Math.sin(baseAngle - 0.08) * reach * 0.55,
      startX + Math.cos(baseAngle - spread * 0.45) * reach * 0.88,
      startY + Math.sin(baseAngle - spread * 0.45) * reach * 0.88 + 14 * scale * sweepU
    );
    ctx.stroke();
    ctx.restore();
  }

  // 2. Fan of cel-shaded liquid droplets spraying toward target
  if (u >= 0.2 && u <= 0.92) {
    const spraySpan = (u - 0.2) / 0.72;
    for (let i = 0; i < 16; i++) {
      const localU = Math.max(0, Math.min(1, spraySpan * 1.38 - (i % 4) * 0.07));
      if (localU <= 0 || localU >= 1) continue;
      const spread = (i / 15 - 0.5) * 0.74 + (seededUnit(seed + i * 17) - 0.5) * 0.08;
      const spdMult = 0.72 + seededUnit(seed + i * 29) * 0.46;
      const ang = baseAngle + spread;
      const d = dist * localU * spdMult;
      const grav = 46 * scale * localU * localU;
      const px = startX + Math.cos(ang) * d;
      const py = startY + Math.sin(ang) * d + grav;
      const rx = (6.5 + seededUnit(seed + i * 41) * 4.5) * scale * (1 - localU * 0.22);
      const ry = rx * 0.52;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = pal.fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1.4, 2.2 * scale);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.shine;
      ctx.beginPath();
      ctx.ellipse(-rx * 0.2, -ry * 0.2, Math.max(1, rx * 0.38), Math.max(0.8, ry * 0.34), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 3. Target impact splash beads & ring
  if (u >= 0.52) {
    const impU = Math.max(0, Math.min(1, (u - 0.52) / 0.44));
    const fade = 1 - Math.pow(impU, 1.5);
    ctx.save();
    ctx.globalAlpha *= fade;
    ctx.strokeStyle = pal.shine;
    ctx.lineWidth = Math.max(1.8, (4.2 - 2.2 * impU) * scale);
    ctx.beginPath();
    ctx.arc(endX, endY, (18 + 52 * impU) * scale, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + seededUnit(seed + i * 19) * 0.35;
      const r = (14 + 62 * impU) * scale;
      const bx = endX + Math.cos(ang) * r;
      const by = endY + Math.sin(ang) * r + 24 * impU * impU * scale;
      ctx.fillStyle = pal.fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1.4, 2 * scale);
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(2, (5.5 - impU * 2.5) * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawStaffStrikeVfx(ctx, vfx) {
  const { cx, cy, targetX, targetY, groundY, scale, dir, u, item, stroke, seed } = vfx;
  if (u < 0.28 || u > 0.96) return;

  ctx.save();
  const isSteel = item === "thai_sword";
  const rimCol = isSteel ? "rgba(56, 189, 248, 0.62)" : "rgba(251, 191, 36, 0.72)";

  // 1. Heavy overhead-to-diagonal downward strike crescent
  if (u >= 0.28 && u <= 0.66) {
    const slashU = Math.min(1, (u - 0.28) / 0.18);
    const fadeSlash = u > 0.48 ? Math.max(0, 1 - (u - 0.48) / 0.18) : 1;
    const rad = (112 + 24 * slashU) * scale;
    const arcCx = cx + dir * 24 * scale;
    const arcCy = cy - 28 * scale;
    const angle = dir > 0 ? -0.22 : Math.PI + 0.22;
    ctx.save();
    ctx.globalAlpha *= fadeSlash;
    drawSlashCrescent(ctx, arcCx, arcCy, rad, angle, 2.1 * slashU, 26 * scale, rimCol);
    ctx.restore();
  }

  // 2. Shockwave burst on target upon heavy impact
  if (u >= 0.42) {
    const impU = Math.max(0, Math.min(1, (u - 0.42) / 0.54));
    const ease = 1 - Math.pow(1 - impU, 2.2);
    const fade = 1 - Math.pow(impU, 1.45);
    ctx.save();
    ctx.globalAlpha *= fade;

    // Ground elliptical shockwave ring
    const gx = targetX;
    const gy = groundY ?? targetY + 180 * scale;
    const gRx = (28 + 118 * ease) * scale;
    const gRy = gRx * 0.3;
    ctx.strokeStyle = "rgba(254, 240, 138, 0.85)";
    ctx.lineWidth = Math.max(2, (6.5 - 3.5 * impU) * scale);
    ctx.beginPath();
    ctx.ellipse(gx, gy, gRx, gRy, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.translate(targetX, targetY);

    // Impact flash wash
    const flashR = Math.max(4, (54 + 66 * ease) * scale);
    const flashGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, flashR);
    flashGrad.addColorStop(0, "rgba(255, 255, 255, 0.96)");
    flashGrad.addColorStop(0.4, "rgba(254, 240, 138, 0.72)");
    flashGrad.addColorStop(0.75, "rgba(249, 115, 22, 0.28)");
    flashGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
    ctx.fillStyle = flashGrad;
    ctx.beginPath();
    ctx.arc(0, 0, flashR, 0, Math.PI * 2);
    ctx.fill();

    // Dual expanding circular shockwave rings
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = Math.max(2, (7 - 4.2 * impU) * scale);
    ctx.beginPath();
    ctx.arc(0, 0, (24 + 108 * ease) * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = isSteel ? "rgba(56, 189, 248, 0.85)" : "rgba(251, 146, 60, 0.85)";
    ctx.lineWidth = Math.max(1.8, (4.5 - 2.5 * impU) * scale);
    ctx.beginPath();
    ctx.arc(0, 0, (14 + 72 * ease) * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp cel-shaded starburst
    const rOuter = (36 + 56 * ease) * scale * (1 - impU * 0.35);
    const rInner = rOuter * 0.38;
    ctx.fillStyle = "#fde047";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Radial flying impact sparks
    ctx.lineCap = "round";
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + (seededUnit(seed + i * 11) - 0.5) * 0.3;
      const d0 = (26 + 76 * ease) * scale;
      const d1 = d0 + (22 - 10 * impU) * scale;
      ctx.strokeStyle = i % 2 === 0 ? "#fef08a" : "#fb923c";
      ctx.lineWidth = Math.max(2, (5 - 2.6 * impU) * scale);
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * d0, Math.sin(ang) * d0);
      ctx.lineTo(Math.cos(ang) * d1, Math.sin(ang) * d1);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawShoveVfx(ctx, vfx) {
  const { cx, cy, scale, dir, u, stroke } = vfx;
  if (u < 0.28 || u > 0.78) return;
  const impU = (u - 0.28) / 0.5;
  const fade = 1 - Math.pow(impU, 1.5);
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.translate(cx, cy);

  // Expanding air-wave shock arcs radiating forward
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const r = (22 + i * 16 + 44 * impU) * scale;
    ctx.strokeStyle = i === 0 ? "#ffffff" : "rgba(226, 232, 240, 0.75)";
    ctx.lineWidth = Math.max(1.8, (4.5 - i * 0.8 - 2 * impU) * scale);
    ctx.beginPath();
    const arcStart = dir > 0 ? -0.65 : Math.PI - 0.65;
    ctx.arc(0, 0, r, arcStart, arcStart + 1.3);
    ctx.stroke();
  }

  // Crisp comic force lines
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1.8, 3 * scale);
  for (const vy of [-24, 0, 24]) {
    const x0 = dir * (12 + 24 * impU) * scale;
    const x1 = x0 + dir * (28 - 10 * impU) * scale;
    ctx.beginPath();
    ctx.moveTo(x0, vy * scale);
    ctx.lineTo(x1, vy * 1.15 * scale);
    ctx.stroke();
  }
  ctx.restore();
}

const LAYER_ORDER = Object.freeze({
  background: 0,
  midground: 1,
  foreground: 2,
});

const LAYER_Y = Object.freeze({
  background: FLOOR_Y - 125,
  midground: FLOOR_Y - 35,
  foreground: FLOOR_Y + 10,
});

const LAYER_SCALE = Object.freeze({
  background: 0.85,
  midground: 1.08,
  foreground: 1.32,
});

async function fetchCatalogBrowser(basePrefix = "../../assets/catalog") {
  try {
    const names = ["index", "characters", "outfits", "props", "scenes"];
    const entries = await Promise.all(
      names.map(async (n) => {
        const res = await fetch(`${basePrefix}/${n}.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return [n, await res.json()];
      })
    );
    return indexCatalog(Object.fromEntries(entries));
  } catch {
    return indexCatalog({});
  }
}

function slotToX(at, index = 0, total = 1) {
  if (at === "left") return 290;
  if (at === "right") return 790;
  if (at === "center") return 540;
  if (at === "top") return 540;
  if (at === "bottom") return 540;
  if (total <= 1) return 540;
  if (total === 2) return index === 0 ? 330 : 750;
  const span = Math.min(680, (total - 1) * 240);
  const start = 540 - span / 2;
  return start + (span * index) / (total - 1);
}

function resolveCanvasCoords(spec, index, total, isActor) {
  const layer = spec.layer || (isActor ? "foreground" : "midground");
  const baseY = LAYER_Y[layer] ?? FLOOR_Y;
  const baseScale = LAYER_SCALE[layer] ?? 1.0;

  let x = slotToX(spec.at, index, total);
  let y = baseY;

  if (Array.isArray(spec.pos)) {
    // Support both normalized 3D-like coords (-3..3) and pixel coords (0..1080)
    const px = Number(spec.pos[0] ?? 0);
    const py = Number(spec.pos[1] ?? 0);
    if (Math.abs(px) <= 6) {
      x = 540 + px * 175;
    } else {
      x = px;
    }
    if (spec.pos.length === 2 && py > 20) {
      y = py;
    } else if (spec.pos.length >= 3) {
      const pz = Number(spec.pos[2] ?? 0);
      y = FLOOR_Y + pz * 32 - py * 60;
    }
  } else if (spec.at === "top") {
    y = 460;
  }

  const userScale = Number(spec.scale ?? 1.0);
  const autoMultiScale = isActor && total >= 3 ? Math.max(0.76, 1 - (total - 2) * 0.1) : 1.0;
  return {
    x: Math.max(120, Math.min(CANVAS_W - 120, x)),
    y,
    scale: baseScale * userScale * autoMultiScale,
    layer,
    layerRank: LAYER_ORDER[layer] ?? 1,
  };
}

function drawComicSfx2D(ctx, { text, x, y, u, startU, endU, fill = "#fde047", accent = "#ef4444", tilt = -0.14 }) {
  if (u < startU || u > endU) return;
  const local = (u - startU) / Math.max(0.001, endU - startU);
  const popIn = Math.min(1, local / 0.16);
  const fadeOut = local > 0.78 ? Math.max(0, 1 - (local - 0.78) / 0.22) : 1;
  const spring = popIn < 1 ? 0.55 + 0.62 * Math.sin(popIn * Math.PI * 0.68) : 1.0;
  const clampedY = Math.max(210, Math.min(920, y));
  const clampedX = Math.max(190, Math.min(CANVAS_W - 190, x));

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fadeOut));
  ctx.translate(clampedX, clampedY - local * 18);
  ctx.rotate(tilt);
  ctx.scale(spring, spring);

  // Subtle jagged comic starburst backdrop
  ctx.fillStyle = accent;
  ctx.globalAlpha = Math.max(0, Math.min(1, fadeOut * 0.28));
  ctx.beginPath();
  const spikes = 10;
  for (let i = 0; i < spikes * 2; i++) {
    const ang = (i / (spikes * 2)) * Math.PI * 2;
    const rad = i % 2 === 0 ? 96 : 56;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad * 0.62;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = Math.max(0, Math.min(1, fadeOut));
  ctx.font = '800 54px "Kanit", "Noto Sans Thai", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 11;
  ctx.strokeStyle = "#090d16";
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

export function evaluateCameraTransform(cameraName, progress, t, opts = {}) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  let scale = 1.0;
  let tx = 0;
  let ty = 0;

  switch (cameraName) {
    case "slow-push": {
      const [shakeX, shakeY] = handheldShake(t, 0.002);
      tx = shakeX * CANVAS_W;
      ty = shakeY * CANVAS_H;
      // Keep the frame covered even when the push starts at unit scale.
      scale = 1 + Math.max(p * 0.08, 2 * Math.max(Math.abs(shakeX), Math.abs(shakeY)));
      break;
    }
    case "close-up": {
      const [shakeX, shakeY] = handheldShake(t, 0.004);
      scale = 1.42 + p * 0.05;
      tx = shakeX * CANVAS_W;
      ty = -180 + shakeY * CANVAS_H;
      break;
    }
    case "pull-back":
      scale = 1.08 - p * 0.08;
      break;
    case "pan-left":
      scale = 1.06;
      tx = 32 - p * 64;
      break;
    case "pan-right":
      scale = 1.06;
      tx = -32 + p * 64;
      break;
    case "jolt": {
      const decay = Math.exp(-p * 6);
      scale = 1.03;
      tx = Math.sin(t * 48) * 14 * decay;
      ty = Math.cos(t * 53) * 10 * decay;
      break;
    }
    case "orbit":
      scale = 1.05;
      tx = Math.sin(p * Math.PI * 2) * 24;
      ty = Math.cos(p * Math.PI * 2) * 8;
      break;
    case "helicopter-flyover":
    case "city-pan-in":
      scale = 1.12 - p * 0.1;
      ty = -28 + p * 36;
      break;
    case "static":
    default:
      break;
  }

  const punch = evaluateCameraImpactPunch(opts?.impactActions, t);
  if (punch.active) {
    const punchTx = punch.x * 16;
    const punchTy = punch.y * 12;
    const minCover = 2 * Math.max(Math.abs(punchTx) / CANVAS_W, Math.abs(punchTy) / CANVAS_H);
    tx += punchTx;
    ty += punchTy;
    scale += Math.max(punch.zoom * 0.032, minCover);
  }

  return { scale, tx, ty };
}

function transformBox(box, cam) {
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;
  const x = cx + (box.x - cx) * cam.scale + cam.tx;
  const y = cy + (box.y - cy) * cam.scale + cam.ty;
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(box.w * cam.scale),
    h: Math.round(box.h * cam.scale),
  };
}

export function create2DEngine(defaultStyleMode = "2d-sketch") {
  let canvas = null;
  let ctx = null;
  let catalog = null;
  let storyboardRef = null;
  let speechEnvelope = null;
  let speechEnvelopeFps = 30;
  let styleMode = defaultStyleMode;
  let lastBounds = [];
  let lastState = null;

  async function init(root, storyboard, timing, _opts = {}) {
    storyboardRef = storyboard || {};
    speechEnvelope = Array.isArray(timing?.speechEnvelope) && timing.speechEnvelope.length > 0
      ? timing.speechEnvelope
      : null;
    speechEnvelopeFps = Number(timing?.speechEnvelopeFps || storyboardRef.meta?.fps || 30);
    styleMode = defaultStyleMode || storyboardRef.style || "2d-sketch";
    catalog = await fetchCatalogBrowser();

    root.innerHTML = "";
    canvas = document.createElement("canvas");
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    canvas.style.width = "1080px";
    canvas.style.height = "1920px";
    canvas.style.display = "block";
    root.appendChild(canvas);

    ctx = canvas.getContext("2d");
    lastBounds = [];
    lastState = null;
  }

  function seek(t, shot, seekCtx = {}) {
    if (!ctx || !shot) return;
    const sb = storyboardRef || {};
    const seed = Number(sb.seed ?? 1);
    const sceneName = shot.scene || (styleMode === "2d-atmos" ? "corridor" : "room");
    const mood = shot.mood || sb.mood || (styleMode === "2d-atmos" ? "dread" : "calm");
    const lighting = shot.lighting || sb.lighting || null;
    const camera = shot.camera || "static";
    const effects = Array.isArray(shot.effects) ? shot.effects : [];
    const progress = Number(seekCtx.progress ?? 0);
    const talking = seekCtx.phase === "speech";
    let speechAmp = null;
    if (speechEnvelope && speechEnvelope.length > 0) {
      const frameIdx = Math.floor(t * speechEnvelopeFps);
      const rawAmp = frameIdx >= 0 && frameIdx < speechEnvelope.length ? Number(speechEnvelope[frameIdx]) : 0;
      speechAmp = Number.isFinite(rawAmp) ? Math.max(0, Math.min(1, rawAmp)) : 0;
    }
    const rawProps = Array.isArray(shot.props) ? shot.props : [];
    const rawActors = Array.isArray(shot.actors) ? shot.actors : [];
    const impactActions = [];
    for (const a of rawActors) {
      const tl = resolveActorTimeline(a, shot.pose, progress);
      if (tl.action === "sword_clash" || tl.action === "cast_spell") {
        impactActions.push({ action: tl.action, u: tl.actionProgress });
      } else if (tl.action === "staff_strike") {
        impactActions.push({ action: "sword_clash", u: tl.actionProgress });
      }
    }
    const cam = evaluateCameraTransform(camera, progress, t, { impactActions });
    const rimColor = getRimColor(styleMode, lighting, mood);

    ctx.save();
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Apply camera rail + subtle 6fps hand-drawn wobble for 2d-sketch
    const wob = styleMode === "2d-sketch" ? getSketchWobble(t, seed) : { dx: 0, dy: 0, rot: 0 };
    ctx.translate(CANVAS_W / 2 + cam.tx + wob.dx, CANVAS_H / 2 + cam.ty + wob.dy);
    ctx.rotate(wob.rot);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-CANVAS_W / 2, -CANVAS_H / 2);

    // Check if any actor is opening a door in this shot
    const castMap = sb.cast || {};
    const openingDoor = rawActors.some((a) => a.action === "open_door");
    const doorOpenProgress = openingDoor ? Math.min(1, progress * 1.4) : 0;

    // 1. Multi-layer 2D background scene (built-in wall doors animate with doorOpen)
    drawScene2D(ctx, sceneName, { styleMode, mood, t, seed, doorOpen: doorOpenProgress });

    // 2. Collect renderables (props + actors) for depth-sorted painter's order
    const drawList = [];
    const sceneHasBuiltinDoor = SCENES_WITH_BUILTIN_DOOR.has(sceneName);

    // Separate non-character props from legacy character props; suppress duplicate floating doors
    const envProps = [];
    const legacyCharProps = [];
    for (const p of rawProps) {
      if (CHARACTER_PROP_TYPES.has(p.type)) {
        legacyCharProps.push(p);
      } else if (
        sceneHasBuiltinDoor &&
        (p.type === "interactive_door" || p.type === "door" || p.type === "doorframe") &&
        !Array.isArray(p.pos)
      ) {
        // Bound to the scene's built-in architectural wall door — do not spawn a floating duplicate
        continue;
      } else {
        envProps.push(p);
      }
    }

    const stroke = styleMode === "2d-atmos" ? "#0b0f19" : "#1c1917";
    const rawItems = Array.isArray(shot.items) ? shot.items : [];
    const itemsById = new Map();
    for (const it of rawItems) {
      if (it?.id) itemsById.set(it.id, it);
    }
    const targetPositions = new Map();

    const envPropEntries = [];
    const envPropsById = new Map();
    envProps.forEach((prop, idx) => {
      const resolvedProp = prop.asset && catalog?.propsById?.get(prop.asset.split("@")[0]);
      const propObj = resolvedProp ? { ...prop, rendererType: resolvedProp.rendererType } : prop;
      const placement = resolveCanvasCoords(propObj, idx, envProps.length, false);
      const propId = prop.id || `prop-${idx}`;
      const propType = propObj.type || propObj.rendererType || "crate";
      const entry = {
        propId,
        propObj,
        propType,
        placement,
        x: placement.x,
        y: placement.y,
        scale: placement.scale,
        facingDir: prop.facing === "left" || prop.facing === "three-quarter-left" ? -1 : 1,
      };
      envPropEntries.push(entry);
      envPropsById.set(propId, entry);
      targetPositions.set(propId, {
        canonicalId: propId,
        x: entry.x,
        y: entry.y,
        scale: entry.scale,
        layerRank: placement.layerRank,
        isActor: false,
      });
    });

    // Build actor list (catalog actors[] first; fallback to legacy character props or shot.pose)
    const actorSpecs = [...rawActors];
    if (actorSpecs.length === 0 && legacyCharProps.length > 0) {
      legacyCharProps.forEach((cp, idx) => {
        actorSpecs.push({
          cast: cp.cast || null,
          pose: cp.pose || shot.pose || "idle",
          action: cp.action || null,
          hold: cp.hold || null,
          at: cp.at || (legacyCharProps.length === 1 ? "center" : undefined),
          pos: cp.pos,
          scale: cp.scale,
          layer: cp.layer || "foreground",
          _id: cp.id || `char-${idx}`,
        });
      });
    } else if (actorSpecs.length === 0 && shot.pose) {
      actorSpecs.push({
        cast: null,
        pose: shot.pose,
        at: "center",
        layer: "foreground",
        _id: "presenter",
      });
    }

    const baseActors = actorSpecs.map((actor, idx) => {
      const lookRes = catalog && (actor.cast || actor.character)
        ? resolveCharacterLook(catalog, actor, castMap)
        : { look: null };
      const placement = resolveCanvasCoords(actor, idx, actorSpecs.length, true);
      const actorId = actor.id || actor._id || actor.cast || `actor-${idx}`;
      return { actor, idx, actorId, lookRes, placement };
    });

    const clampCanvasX = (vx) => Math.max(120, Math.min(CANVAS_W - 120, vx));
    const smooth01 = (v) => {
      const c = Math.max(0, Math.min(1, v));
      return c * c * (3 - 2 * c);
    };

    const resolveActorFacing = (actor, drawAction, drawX, runDirection, inVehicle, targetInfo) => {
      if (inVehicle) return runDirection;
      if (drawAction === "run") return runDirection;
      if (LOCOMOTION_MOVE_ACTIONS.has(drawAction) && (actor.from || actor.to) && !TARGET_FACING_REACTIONS.has(drawAction)) {
        return runDirection;
      }
      if (actor.facing === "left" || actor.facing === "three-quarter-left") return -1;
      if (actor.facing === "right" || actor.facing === "three-quarter-right") return 1;
      if (
        targetInfo &&
        (DIRECTIONAL_TARGET_ACTIONS.has(drawAction) || TARGET_FACING_REACTIONS.has(drawAction)) &&
        Math.abs(targetInfo.x - drawX) > 20
      ) {
        return targetInfo.x < drawX ? -1 : 1;
      }
      return runDirection || 1;
    };

    const solveActorTransformsAt = (evalProgress, mutateVehicles = false) => {
      const snapTargets = new Map();
      for (const [k, v] of targetPositions.entries()) {
        snapTargets.set(k, { ...v });
      }

      const list = baseActors.map((base) => {
        const { actor, idx, actorId, lookRes, placement } = base;
        const timeline = resolveActorTimeline(actor, shot.pose, evalProgress);
        let drawX = placement.x;
        let drawY = placement.y;
        let drawScale = placement.scale;
        let drawPose = timeline.pose;
        let drawAction = timeline.action;
        let actionProgress = timeline.actionProgress;
        let runDirection = 1;
        let inVehicle = null;
        let isMoving = false;
        let overrideLayerRank = placement.layerRank;
        let sortY = null;

        const rawSteps = actor.action
          ? [
              {
                action: actor.action,
                start: timeline.start,
                end: timeline.end,
                target: actor.target || null,
                seatOn: actor.seatOn || null,
                from: actor.from || null,
                to: actor.to || null,
                pose: actor.pose || null,
              },
            ]
          : Array.isArray(actor.sequence)
            ? actor.sequence
                .filter((st) => st && st.action)
                .map((st) => {
                  const start = Number(st.start ?? 0);
                  const end = Math.max(start + 0.001, Number(st.end ?? 1));
                  return { ...st, start, end };
                })
            : [];

        const displacementSteps = [];
        let handledVehicle = false;
        let itemReleased = false;

        for (const st of rawSteps) {
          if (evalProgress < st.start) continue;
          const stepU = Math.max(0, Math.min(1, (evalProgress - st.start) / (st.end - st.start)));
          const ease = smooth01(stepU);
          const stepInWin = evalProgress >= st.start && evalProgress < st.end;

          if (st.action === "drop_spill" && stepU >= 0.18) {
            itemReleased = true;
          } else if (st.action === "throw_at" && stepU >= 0.33) {
            itemReleased = true;
          } else if (st.action === "pick_up" && stepU >= 0.5) {
            itemReleased = false;
          }

          if (st.action === "ride_moto" || st.action === "drive_car") {
            handledVehicle = true;
            const isMoto = st.action === "ride_moto";
            const vehTargetId = st.target || st.seatOn || actor.target || actor.seatOn || null;
            let vehEntry = vehTargetId ? envPropsById.get(vehTargetId) || null : null;
            if (!vehEntry) {
              vehEntry = envPropEntries.find((e) =>
                isMoto
                  ? e.propType === "dek_waen_moto"
                  : e.propType === "civic_car" || e.propType === "racing_pickup" || e.propType === "car"
              ) || null;
            }
            if (vehEntry) {
              let vx = vehEntry.placement.x;
              let vDir = vehEntry.facingDir;
              const fromArr = st.from || actor.from;
              const toArr = st.to || actor.to;
              if (Array.isArray(fromArr) || Array.isArray(toArr)) {
                const startX = Array.isArray(fromArr) ? 540 + Number(fromArr[0] ?? 0) * 175 : vx;
                const endX = Array.isArray(toArr) ? 540 + Number(toArr[0] ?? 0) * 175 : vx;
                vx = Math.max(100, Math.min(CANVAS_W - 100, startX + (endX - startX) * ease));
                if (Math.abs(endX - startX) > 2) vDir = Math.sign(endX - startX);
              }
              if (mutateVehicles) {
                vehEntry.x = vx;
                vehEntry.facingDir = vDir;
                const tp = snapTargets.get(vehEntry.propId);
                if (tp) tp.x = vx;
              }
              runDirection = vDir;
              overrideLayerRank = vehEntry.placement.layerRank;
              sortY = vehEntry.y + 1;
              if (vehEntry.propType === "dek_waen_moto") {
                drawX = vx - vDir * 10 * vehEntry.scale;
                drawY = vehEntry.y - 42 * vehEntry.scale;
                drawScale = Math.min(drawScale, vehEntry.scale * 0.76);
                inVehicle = "moto";
              } else {
                const seatXOff = vehEntry.propType === "racing_pickup" ? 36 : 8;
                drawX = vx + vDir * seatXOff * vehEntry.scale;
                drawY = vehEntry.y - 44 * vehEntry.scale;
                drawScale = Math.min(drawScale, vehEntry.scale * 0.56);
                inVehicle = "car";
              }
            }
          } else if (st.action === "run") {
            const fromArr = st.from || actor.from;
            const toArr = st.to || actor.to;
            const startX = Array.isArray(fromArr)
              ? placement.x + Number(fromArr[0] ?? 0) * 180
              : actor.enterFrom === "right"
                ? 1240
                : -160;
            const endX = Array.isArray(toArr) ? placement.x + Number(toArr[0] ?? 0) * 180 : placement.x;
            drawX = startX + (endX - startX) * ease;
            if (Math.abs(endX - startX) > 1e-3) runDirection = Math.sign(endX - startX);
            if (stepInWin && endX !== startX) {
              drawPose = "running";
              actionProgress = stepU;
              isMoving = true;
            } else if (drawAction === "run" && !stepInWin) {
              drawAction = null;
            }
          } else if (LOCOMOTION_MOVE_ACTIONS.has(st.action) && (Array.isArray(st.from || actor.from) || Array.isArray(st.to || actor.to))) {
            const fromArr = st.from || actor.from;
            const toArr = st.to || actor.to;
            const startX = Array.isArray(fromArr) ? 540 + Number(fromArr[0] ?? 0) * 175 : drawX;
            const endX = Array.isArray(toArr) ? 540 + Number(toArr[0] ?? 0) * 175 : drawX;
            drawX = clampCanvasX(startX + (endX - startX) * ease);
            if (Math.abs(endX - startX) > 1e-3) runDirection = Math.sign(endX - startX);
            if (stepInWin && Math.abs(endX - startX) > 1) isMoving = true;
          } else if (st.action === "approach_walk" || st.action === "approach_run") {
            drawScale = 0.24 + (placement.scale - 0.24) * ease;
            drawY = placement.y - 190 * (1 - ease);
            if (stepInWin) {
              drawPose = st.action === "approach_run" ? "running" : "walking";
              actionProgress = stepU;
              isMoving = true;
            } else if (drawAction === st.action && isRunAction(drawAction)) {
              drawAction = null;
            }
          } else if (st.action === "knockback" || st.action === "fall_down" || st.action === "pushed" || st.action === "hit_launch") {
            displacementSteps.push({ st, stepU });
          }
        }

        if (!handledVehicle && !drawAction && (drawPose === "ride_moto" || drawPose === "drive_car")) {
          const isMoto = drawPose === "ride_moto";
          const vehTargetId = timeline.target || timeline.seatOn || null;
          let vehEntry = vehTargetId ? envPropsById.get(vehTargetId) || null : null;
          if (!vehEntry) {
            vehEntry = envPropEntries.find((e) =>
              isMoto
                ? e.propType === "dek_waen_moto"
                : e.propType === "civic_car" || e.propType === "racing_pickup" || e.propType === "car"
            ) || null;
          }
          if (vehEntry) {
            const vDir = vehEntry.facingDir;
            runDirection = vDir;
            overrideLayerRank = vehEntry.placement.layerRank;
            sortY = vehEntry.y + 1;
            if (vehEntry.propType === "dek_waen_moto") {
              drawX = vehEntry.x - vDir * 10 * vehEntry.scale;
              drawY = vehEntry.y - 42 * vehEntry.scale;
              drawScale = Math.min(drawScale, vehEntry.scale * 0.76);
              inVehicle = "moto";
            } else {
              const seatXOff = vehEntry.propType === "racing_pickup" ? 36 : 8;
              drawX = vehEntry.x + vDir * seatXOff * vehEntry.scale;
              drawY = vehEntry.y - 44 * vehEntry.scale;
              drawScale = Math.min(drawScale, vehEntry.scale * 0.56);
              inVehicle = "car";
            }
          }
        }

        const info = {
          actor,
          idx,
          actorId,
          lookRes,
          placement: { ...placement, layerRank: overrideLayerRank },
          timeline,
          drawX,
          drawY,
          sortY: sortY ?? drawY,
          drawScale,
          drawPose,
          drawAction,
          actionProgress,
          runDirection,
          facingDir: runDirection,
          inVehicle,
          isMoving,
          effectiveHold: itemReleased ? null : (actor.hold || null),
          displacementSteps,
        };
        const posEntry = {
          canonicalId: actorId,
          x: drawX,
          y: drawY,
          scale: drawScale,
          layerRank: placement.layerRank,
          isActor: true,
        };
        snapTargets.set(actorId, posEntry);
        if (actor.cast && !snapTargets.has(actor.cast)) {
          snapTargets.set(actor.cast, posEntry);
        }
        return info;
      });

      const byId = new Map();
      for (const info of list) {
        const targetInfo = info.timeline.target ? snapTargets.get(info.timeline.target) || null : null;
        const facingDir = resolveActorFacing(info.actor, info.drawAction, info.drawX, info.runDirection, info.inVehicle, targetInfo);
        for (const { st, stepU } of info.displacementSteps) {
          const stTargetId = st.target || info.actor.target || null;
          const stTarget = stTargetId ? snapTargets.get(stTargetId) || null : null;
          const stFacing = resolveActorFacing(info.actor, st.action, info.drawX, info.runDirection, info.inVehicle, stTarget);
          if (Array.isArray(st.to)) {
            const startX = Array.isArray(st.from) ? 540 + Number(st.from[0] ?? 0) * 175 : info.drawX;
            const endX = 540 + Number(st.to[0] ?? 0) * 175;
            const slideRaw = Math.max(0, Math.min(1, stepU / 0.78));
            const slideT = st.action === "hit_launch" ? 1 - Math.pow(1 - slideRaw, 1.4) : smooth01(slideRaw);
            info.drawX = clampCanvasX(startX + (endX - startX) * slideT);
          } else {
            const knockDir = stTarget && Math.abs(stTarget.x - info.drawX) > 10 ? (info.drawX >= stTarget.x ? 1 : -1) : -stFacing;
            const durFrac = st.action === "hit_launch" ? 0.78 : st.action === "pushed" ? 0.72 : 0.62;
            const slideRaw = Math.max(0, Math.min(1, stepU / durFrac));
            const slideT = st.action === "hit_launch" ? 1 - Math.pow(1 - slideRaw, 1.4) : smooth01(slideRaw);
            const knockPx = (st.action === "hit_launch" ? 210 : st.action === "knockback" ? 135 : st.action === "pushed" ? 95 : 65) * info.drawScale;
            info.drawX = clampCanvasX(info.drawX + knockDir * knockPx * slideT);
          }
        }
        info.facingDir = facingDir;
        if (!info.inVehicle) info.sortY = info.drawY;
        const updated = {
          canonicalId: info.actorId,
          x: info.drawX,
          y: info.drawY,
          scale: info.drawScale,
          layerRank: info.placement.layerRank,
          isActor: true,
        };
        snapTargets.set(info.actorId, updated);
        if (info.actor.cast) snapTargets.set(info.actor.cast, updated);
        byId.set(info.actorId, info);
      }

      return { list, byId, targets: snapTargets };
    };

    const currentSnap = solveActorTransformsAt(progress, true);
    const preparedActors = currentSnap.list;
    for (const [k, v] of currentSnap.targets.entries()) {
      targetPositions.set(k, v);
    }

    const snapCache = new Map([[progress, currentSnap]]);
    const getSnapAt = (evalP) => {
      const key = Number(evalP.toFixed(6));
      for (const [k, snap] of snapCache.entries()) {
        if (Math.abs(k - evalP) < 1e-6) return snap;
      }
      const snap = solveActorTransformsAt(evalP, false);
      snapCache.set(key, snap);
      return snap;
    };

    for (const entry of envPropEntries) {
      drawList.push({
        kind: "prop",
        id: entry.propId,
        layerRank: entry.placement.layerRank,
        y: entry.y,
        draw: () =>
          drawProp2D(ctx, entry.propObj, {
            x: entry.x,
            y: entry.y,
            scale: entry.scale,
            styleMode,
            doorOpen: doorOpenProgress,
            facingDir: entry.facingDir,
            t,
          }),
      });
    }

    const renderedClashPairs = new Set();

    for (const info of preparedActors) {
      const {
        actor,
        idx,
        actorId,
        lookRes,
        placement,
        timeline,
        drawX,
        drawY,
        sortY,
        drawScale,
        drawPose,
        drawAction,
        actionProgress,
        runDirection,
        facingDir,
        inVehicle,
        isMoving,
        effectiveHold,
      } = info;

      const targetInfo = timeline.target ? targetPositions.get(timeline.target) || null : null;

      let effectiveLookAt = actor.lookAt || null;
      if (!effectiveLookAt && !inVehicle && preparedActors.length >= 2 && !["knockback", "fall_down", "hit_launch", "pushed"].includes(drawAction || drawPose)) {
        let bestPeer = null;
        let bestScore = Infinity;
        for (const peer of preparedActors) {
          if (peer.actorId === actorId) continue;
          const dist = Math.abs(peer.drawX - drawX);
          const score = dist + (peer.drawAction ? -220 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestPeer = peer;
          }
        }
        if (bestPeer && Math.abs(bestPeer.drawX - drawX) > 40) {
          const relDir = (bestPeer.drawX - drawX) * facingDir;
          effectiveLookAt = relDir > 0 ? "right" : "left";
        }
      }

      let holdHandsSide = "right";
      let dragPullSide = drawAction === "dragged" ? "front" : "back";
      if (drawAction === "hold_hands" || drawPose === "hold_hands" || drawAction === "drag_actor" || drawAction === "dragged" || drawPose === "dragged") {
        let partnerPos = targetInfo;
        if (!partnerPos && preparedActors.length >= 2) {
          let bestDist = Infinity;
          for (const peer of preparedActors) {
            if (peer.actorId === actorId) continue;
            const d = Math.abs(peer.drawX - drawX);
            if (d < bestDist) {
              bestDist = d;
              partnerPos = { x: peer.drawX };
            }
          }
        }
        if (partnerPos) {
          const partnerLocalX = (partnerPos.x - drawX) * facingDir;
          holdHandsSide = partnerLocalX < 0 ? "left" : "right";
          dragPullSide = partnerLocalX < 0 ? "back" : "front";
        }
      }

      drawList.push({
        kind: "actor",
        id: actorId,
        layerRank: placement.layerRank,
        y: sortY,
        draw: () =>
          drawCharacter2D(ctx, lookRes.look, {
            x: drawX,
            y: drawY,
            scale: drawScale,
            pose: drawPose,
            expression: actor.expression || null,
            action: drawAction,
            actionProgress,
            runDirection,
            facingDir,
            inVehicle,
            isMoving,
            holdHandsSide,
            dragPullSide,
            hold: effectiveHold,
            lookAt: effectiveLookAt,
            enterFrom: actor.enterFrom || null,
            talking: resolveActorTalking2D({
              shot,
              actorId,
              actor,
              index: idx,
              actorCount: actorSpecs.length,
              isSpeech: talking,
            }),
            speechAmp,
            t,
            progress,
            seed: seed + idx * 7,
            styleMode,
            rimColor,
            silhouette: Boolean(actor.silhouette),
            indicator: actor.indicator || null,
          }),
      });

      const showComicSfx = shot.comicSfx !== false;
      if (showComicSfx && (drawAction === "knockback" || drawAction === "fall_down")) {
        drawList.push({
          kind: "vfx",
          id: `${actorId}-comic-kb`,
          layerRank: placement.layerRank + 1,
          y: drawY + 20,
          draw: () => {
            drawComicSfx2D(ctx, {
              text: "โครม!",
              x: drawX,
              y: drawY - 340 * drawScale,
              u: actionProgress,
              startU: 0.14,
              endU: 0.62,
              fill: "#fde047",
              accent: "#ef4444",
              tilt: -0.15,
            });
            return null;
          },
        });
      } else if (showComicSfx && drawAction === "hit_launch") {
        drawList.push({
          kind: "vfx",
          id: `${actorId}-comic-launch`,
          layerRank: placement.layerRank + 1,
          y: drawY + 20,
          draw: () => {
            drawComicSfx2D(ctx, {
              text: "ตูม!",
              x: drawX,
              y: drawY - 370 * drawScale,
              u: actionProgress,
              startU: 0.06,
              endU: 0.56,
              fill: "#fde047",
              accent: "#ef4444",
              tilt: -0.16,
            });
            return null;
          },
        });
      }

      // Deterministic 2D action VFX pass around actors
      for (const vstep of timeline.vfxSteps) {
        const vTarget = vstep.target ? targetPositions.get(vstep.target) || null : null;
        const vDir = vTarget && Math.abs(vTarget.x - drawX) > 20 ? (vTarget.x < drawX ? -1 : 1) : facingDir;
        const itemFromCatalog = vstep.object ? itemsById.get(vstep.object)?.type || vstep.object : null;
        const vItem = vstep.hold || itemFromCatalog || null;
        const vSeed = seed + idx * 37;

        if (vstep.action === "drop_spill") {
          const spillItem = vItem || "coffee_cup";
          const pal = resolveSpillPalette(spillItem, vstep.spillColor || actor.spillColor);
          const dur = Math.max(0.001, vstep.end - vstep.start);
          const impactP = vstep.start + dur * 0.44;
          const releaseP = vstep.start + dur * 0.16;
          const impactSnap = getSnapAt(impactP);
          const releaseSnap = getSnapAt(releaseP);
          const impactActor = impactSnap.byId.get(actorId) || info;
          const releaseActor = releaseSnap.byId.get(actorId) || impactActor;
          const impactTarget = vstep.target ? impactSnap.targets.get(vstep.target) || null : null;
          const releaseTarget = vstep.target ? releaseSnap.targets.get(vstep.target) || null : null;
          const impactDir = impactTarget && Math.abs(impactTarget.x - impactActor.drawX) > 20
            ? (impactTarget.x < impactActor.drawX ? -1 : 1)
            : impactActor.facingDir;
          const releaseDir = releaseTarget && Math.abs(releaseTarget.x - releaseActor.drawX) > 20
            ? (releaseTarget.x < releaseActor.drawX ? -1 : 1)
            : releaseActor.facingDir;

          const vfxData = {
            startX: releaseActor.drawX + releaseDir * 68 * releaseActor.drawScale,
            startY: releaseActor.drawY - 246 * releaseActor.drawScale,
            landX: impactActor.drawX + impactDir * 88 * impactActor.drawScale,
            landY: impactActor.drawY + 6 * impactActor.drawScale,
            scale: impactActor.drawScale,
            dir: impactDir,
            u: vstep.u,
            t,
            item: spillItem,
            stroke,
            pal,
            seed: vSeed,
          };
          drawList.push({
            kind: "vfx",
            id: `${actorId}-spill-floor`,
            layerRank: impactActor.placement.layerRank,
            y: impactActor.drawY - 0.5,
            draw: () => {
              drawDropSpillFloorVfx(ctx, vfxData);
              return null;
            },
          });
          drawList.push({
            kind: "vfx",
            id: `${actorId}-spill-air`,
            layerRank: impactActor.placement.layerRank,
            y: impactActor.drawY + 0.5,
            draw: () => {
              drawDropSpillAirVfx(ctx, vfxData);
              if (showComicSfx) {
                drawComicSfx2D(ctx, {
                  text: "เพล้ง!",
                  x: vfxData.landX + impactDir * 24,
                  y: impactActor.drawY - 350 * impactActor.drawScale,
                  u: vstep.u,
                  startU: 0.42,
                  endU: 0.88,
                  fill: "#fde047",
                  accent: "#f97316",
                  tilt: -0.12,
                });
              }
              return null;
            },
          });
        } else if (vstep.action === "splash_throw") {
          const spillItem = vItem || "coffee_cup";
          const pal = resolveSpillPalette(spillItem, vstep.spillColor || actor.spillColor);
          const destArr = vstep.placePos || vstep.to;
          const fallbackTarget = !vTarget && Array.isArray(destArr)
            ? resolveCanvasCoords({ pos: destArr, layer: actor.layer }, idx, actorSpecs.length, false)
            : null;
          const endX = vTarget ? vTarget.x : fallbackTarget ? fallbackTarget.x : drawX + vDir * 360 * drawScale;
          const endY = vTarget ? vTarget.y - 185 * vTarget.scale : fallbackTarget ? fallbackTarget.y - 55 * drawScale : drawY - 185 * drawScale;
          const topRank = Math.max(placement.layerRank, vTarget?.layerRank ?? placement.layerRank);
          const topY = Math.max(drawY, vTarget?.y ?? drawY) + 1;
          const vfxData = {
            startX: drawX + vDir * 72 * drawScale,
            startY: drawY - 254 * drawScale,
            endX,
            endY,
            scale: drawScale,
            dir: vDir,
            u: vstep.u,
            t,
            pal,
            stroke,
            seed: vSeed,
          };
          drawList.push({
            kind: "vfx",
            id: `${actorId}-splash`,
            layerRank: topRank,
            y: topY,
            draw: () => {
              drawSplashThrowVfx(ctx, vfxData);
              if (showComicSfx) {
                drawComicSfx2D(ctx, {
                  text: "ซ่า!",
                  x: (vfxData.startX + vfxData.endX) * 0.5,
                  y: Math.min(vfxData.startY, vfxData.endY) - 95 * drawScale,
                  u: vstep.u,
                  startU: 0.3,
                  endU: 0.78,
                  fill: pal.fill === "#38bdf8" ? "#e0f2fe" : "#fde047",
                  accent: pal.dark,
                  tilt: 0.1,
                });
              }
              return null;
            },
          });
        } else if (vstep.action === "throw_at") {
          const destArr = vstep.placePos || vstep.to;
          const fallbackTarget = !vTarget && Array.isArray(destArr)
            ? resolveCanvasCoords({ pos: destArr, layer: actor.layer }, idx, actorSpecs.length, false)
            : null;
          const endX = vTarget ? vTarget.x : fallbackTarget ? fallbackTarget.x : drawX + vDir * 380 * drawScale;
          const endY = vTarget ? vTarget.y - 230 * vTarget.scale : fallbackTarget ? fallbackTarget.y - 60 * drawScale : drawY - 210 * drawScale;
          const topRank = Math.max(placement.layerRank, vTarget?.layerRank ?? placement.layerRank);
          const topY = Math.max(drawY, vTarget?.y ?? drawY) + 1;
          const vfxData = {
            startX: drawX + vDir * 75 * drawScale,
            startY: drawY - 265 * drawScale,
            endX,
            endY,
            scale: drawScale,
            dir: vDir,
            u: vstep.u,
            t,
            item: vItem,
            stroke,
            seed: vSeed,
          };
          drawList.push({
            kind: "vfx",
            id: `${actorId}-throw`,
            layerRank: topRank,
            y: topY,
            draw: () => {
              drawThrowAtVfx(ctx, vfxData);
              if (showComicSfx) {
                drawComicSfx2D(ctx, {
                  text: "ป๊อก!",
                  x: vfxData.endX,
                  y: vfxData.endY - 120 * drawScale,
                  u: vstep.u,
                  startU: 0.78,
                  endU: 0.99,
                  fill: "#fb923c",
                  accent: "#facc15",
                  tilt: 0.14,
                });
              }
              return null;
            },
          });
        } else if (vstep.action === "sword_clash") {
          if (vTarget) {
            const pairKey = [actorId, vTarget.canonicalId].sort().join("::");
            if (renderedClashPairs.has(pairKey)) continue;
            renderedClashPairs.add(pairKey);
          }
          const cx = vTarget ? (drawX + vTarget.x) * 0.5 : drawX + vDir * 135 * drawScale;
          const cy = vTarget
            ? Math.min(drawY, vTarget.y) - 255 * Math.min(drawScale, vTarget.scale)
            : drawY - 260 * drawScale;
          const topRank = Math.max(placement.layerRank, vTarget?.layerRank ?? placement.layerRank);
          const topY = Math.max(drawY, vTarget?.y ?? drawY) + 1;
          const vfxData = {
            cx,
            cy,
            scale: drawScale,
            dir: vDir,
            u: vstep.u,
            t,
            styleMode,
            stroke,
            seed: vSeed,
          };
          drawList.push({
            kind: "vfx",
            id: `${actorId}-clash`,
            layerRank: topRank,
            y: topY,
            draw: () => {
              drawSwordClashVfx(ctx, vfxData);
              if (showComicSfx) {
                drawComicSfx2D(ctx, {
                  text: "เคร้ง!",
                  x: vfxData.cx,
                  y: vfxData.cy - 140 * drawScale,
                  u: vstep.u,
                  startU: 0.38,
                  endU: 0.78,
                  fill: "#fef08a",
                  accent: "#ef4444",
                  tilt: -0.1,
                });
              }
              return null;
            },
          });
        } else if (vstep.action === "staff_strike") {
          const destArr = vstep.placePos || vstep.to;
          const fallbackTarget = !vTarget && Array.isArray(destArr)
            ? resolveCanvasCoords({ pos: destArr, layer: actor.layer }, idx, actorSpecs.length, false)
            : null;
          const targetX = vTarget ? vTarget.x : fallbackTarget ? fallbackTarget.x : drawX + vDir * 175 * drawScale;
          const targetY = vTarget ? vTarget.y - 210 * vTarget.scale : fallbackTarget ? fallbackTarget.y - 90 * drawScale : drawY - 195 * drawScale;
          const groundY = vTarget ? vTarget.y + 4 * vTarget.scale : fallbackTarget ? fallbackTarget.y : drawY + 4 * drawScale;
          const topRank = Math.max(placement.layerRank, vTarget?.layerRank ?? placement.layerRank);
          const topY = Math.max(drawY, vTarget?.y ?? drawY) + 1;
          const vfxData = {
            cx: drawX + vDir * 56 * drawScale,
            cy: drawY - 260 * drawScale,
            targetX,
            targetY,
            groundY,
            scale: drawScale,
            dir: vDir,
            u: vstep.u,
            t,
            item: vItem,
            stroke,
            seed: vSeed,
          };
          drawList.push({
            kind: "vfx",
            id: `${actorId}-staff-strike`,
            layerRank: topRank,
            y: topY,
            draw: () => {
              drawStaffStrikeVfx(ctx, vfxData);
              if (showComicSfx) {
                drawComicSfx2D(ctx, {
                  text: "เปรี้ยง!",
                  x: vfxData.targetX,
                  y: vfxData.targetY - 145 * drawScale,
                  u: vstep.u,
                  startU: 0.42,
                  endU: 0.86,
                  fill: "#fef08a",
                  accent: "#ef4444",
                  tilt: -0.14,
                });
              }
              return null;
            },
          });
        } else if (vstep.action === "shove") {
          const cx = vTarget ? (drawX + vTarget.x) * 0.5 : drawX + vDir * 110 * drawScale;
          const cy = vTarget ? (drawY + vTarget.y) * 0.5 - 235 * drawScale : drawY - 235 * drawScale;
          const topRank = Math.max(placement.layerRank, vTarget?.layerRank ?? placement.layerRank);
          const topY = Math.max(drawY, vTarget?.y ?? drawY) + 1;
          const vfxData = {
            cx,
            cy,
            scale: drawScale,
            dir: vDir,
            u: vstep.u,
            stroke,
          };
          drawList.push({
            kind: "vfx",
            id: `${actorId}-shove`,
            layerRank: topRank,
            y: topY,
            draw: () => {
              drawShoveVfx(ctx, vfxData);
              if (showComicSfx) {
                drawComicSfx2D(ctx, {
                  text: "ปึก!",
                  x: vfxData.cx,
                  y: vfxData.cy - 110 * drawScale,
                  u: vstep.u,
                  startU: 0.32,
                  endU: 0.68,
                  fill: "#f8fafc",
                  accent: "#f97316",
                  tilt: -0.08,
                });
              }
              return null;
            },
          });
        } else if (vstep.action === "cast_spell") {
          const cx = drawX + vDir * 116 * drawScale;
          const cy = drawY - 280 * drawScale;
          const destArr = vstep.placePos || vstep.to;
          const fallbackTarget = !vTarget && Array.isArray(destArr)
            ? resolveCanvasCoords({ pos: destArr, layer: actor.layer }, idx, actorSpecs.length, false)
            : null;
          const targetX = vTarget ? vTarget.x : fallbackTarget ? fallbackTarget.x : cx + vDir * 440 * drawScale;
          const targetY = vTarget ? vTarget.y - 245 * vTarget.scale : fallbackTarget ? fallbackTarget.y - 120 * drawScale : cy - 20 * drawScale;
          const topRank = Math.max(placement.layerRank, vTarget?.layerRank ?? placement.layerRank);
          const topY = Math.max(drawY, vTarget?.y ?? drawY) + 1;
          const vfxData = {
            cx,
            cy,
            targetX,
            targetY,
            scale: drawScale,
            dir: vDir,
            u: vstep.u,
            t,
            styleMode,
            mood,
            stroke,
            seed: vSeed,
          };
          drawList.push({
            kind: "vfx",
            id: `${actorId}-spell`,
            layerRank: topRank,
            y: topY,
            draw: () => {
              drawCastSpellVfx(ctx, vfxData);
              if (showComicSfx) {
                drawComicSfx2D(ctx, {
                  text: "เปรี๊ยะ!",
                  x: (vfxData.cx + vfxData.targetX) * 0.5,
                  y: Math.min(vfxData.cy, vfxData.targetY) - 135 * drawScale,
                  u: vstep.u,
                  startU: 0.44,
                  endU: 0.84,
                  fill: "#facc15",
                  accent: "#38bdf8",
                  tilt: 0.1,
                });
              }
              return null;
            },
          });
        }
      }
    }

    // Painter's algorithm: background -> midground -> foreground, then y ascending
    drawList.sort((a, b) => a.layerRank - b.layerRank || a.y - b.y);

    const bounds = [];
    for (const item of drawList) {
      const rawBox = item.draw();
      if (rawBox) {
        bounds.push({ id: item.id, ...transformBox(rawBox, cam) });
      }
    }

    ctx.restore();

    // 3. Screen-space lighting, particles, grain, explainer chips/counter & dip-to-black
    if (camera === "close-up" && shot.foregroundEdge !== false) {
      drawForegroundEdge2D(ctx, shot.foregroundEdge, bounds);
    }
    drawAtmosphere2D(ctx, { styleMode, mood, lighting, effects, t, seed });
    drawDeterministicGrain(ctx, t, styleMode, seed);

    const chipBounds = drawChips2D(ctx, shot.chips, t, seekCtx);
    const counterBound = drawCountUp2D(ctx, shot.counter, t, seekCtx);
    drawDipToBlack(ctx, t, seekCtx, shot.transition, styleMode);

    lastBounds = [...bounds, ...chipBounds, ...(counterBound ? [counterBound] : [])];
    lastState = {
      style: styleMode,
      shotId: shot.id || null,
      scene: sceneName,
      mood,
      lighting,
      camera,
      actorsCount: actorSpecs.length,
      propsCount: envProps.length,
      phase: seekCtx.phase || "speech",
      progress,
    };
  }

  return {
    init,
    seek,
    getSubjectBounds: () => lastBounds,
    getActiveState: () => lastState,
  };
}

export function resolveActorTalking2D({ shot, actorId, actor, index = 0, actorCount = 1, isSpeech = false }) {
  if (!isSpeech) return false;
  const rawSpeaker = typeof shot?.speaker === "string" ? shot.speaker.trim() : "";
  if (rawSpeaker) {
    if (rawSpeaker === "narrator") {
      return actor?.talking === true;
    }
    const matchesActor = actorId === rawSpeaker || actor?.id === rawSpeaker;
    return matchesActor || actor?.talking === true;
  }
  return index === 0 || actorCount === 1;
}
