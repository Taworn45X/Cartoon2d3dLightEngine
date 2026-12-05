/**
 * Shared 2D Cel-Shaded Cartoon Character Renderer for `2d-sketch` and `2d-atmos`.
 * Consumes the exact same resolved `look` object from `core/assets/catalog-resolver.mjs`
 * as 3D (`body`, `face`, `hair`, `outfit`, `accessories`) plus poses, actions, and hand items.
 *
 * Origin: (x, y) = bottom-center between the feet in canvas coordinates.
 * Base height at scale=1.0, body.height=1.0 is ~430px (ideal for 1080x1920 9:16 framing).
 */

const BUILD_PROFILES = Object.freeze({
  slim: { torsoW: 92, limbW: 26, legW: 30 },
  regular: { torsoW: 108, limbW: 30, legW: 34 },
  broad: { torsoW: 136, limbW: 36, legW: 40 },
  stout: { torsoW: 132, limbW: 34, legW: 38 },
  kid: { torsoW: 88, limbW: 24, legW: 28 },
});

const LONG_SLEEVE_TOPS = new Set(["hoodie", "jacket", "lab_coat", "chef_coat", "cardigan", "trench"]);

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

function resolveExpression(pose, action, opts, face) {
  if (opts.expression) return opts.expression;
  if (face?.expression) return face.expression;
  if (pose === "cheering" || pose === "waving") return "happy";
  if (pose === "sad") return "sad";
  if (pose === "angry" || pose === "punch_flurry" || action === "punch_flurry") return "angry";
  if (pose === "shocked" || action === "shocked") return "surprised";
  if (pose === "scared" || action === "scared") return "scared";
  if (pose === "thinking" || action === "look_at") return "curious";
  if (pose === "serious" || action === "open_door") return "serious";
  if (face?.mouth === "open") return "surprised";
  return "neutral";
}

function drawLimbCel(ctx, x1, y1, x2, y2, width, fill, stroke, rim, shadowAlpha = 0.18) {
  drawPill(ctx, x1, y1, x2, y2, width, fill, stroke);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  // Ensure shadow always sits toward lower/right side
  const flip = nx + ny < 0 ? -1 : 1;
  const sx = nx * flip;
  const sy = ny * flip;
  const off = width * 0.22;

  ctx.save();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1 + sx * off, y1 + sy * off);
  ctx.lineTo(x2 + sx * off, y2 + sy * off);
  ctx.strokeStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
  ctx.lineWidth = width * 0.34;
  ctx.stroke();

  if (rim) {
    const rx = -sx * width * 0.36;
    const ry = -sy * width * 0.36;
    ctx.beginPath();
    ctx.moveTo(x1 + rx, y1 + ry);
    ctx.lineTo(x2 + rx, y2 + ry);
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  ctx.restore();
}

function drawArmSleeveAndCuff(ctx, shX, shY, handX, handY, limbW, top, longSleeve, isBackView, styleMode, stroke, rim) {
  const dx = handX - shX;
  const dy = handY - shY;
  const len = Math.hypot(dx, dy) || 1;
  const ang = Math.atan2(dy, dx);
  const topColor = isBackView && styleMode === "2d-atmos" ? "#0f172a" : (top.color || "#3b82f6");
  const accentColor = isBackView && styleMode === "2d-atmos" ? "#1e293b" : (top.accent || "#f8fafc");

  if (longSleeve) {
    // Wrist cuff band positioned just behind the hand
    const cuffDist = Math.max(12, len - limbW * 0.62);
    const cx = shX + (dx / len) * cuffDist;
    const cy = shY + (dy / len) * cuffDist;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = accentColor === topColor ? "rgba(15, 23, 42, 0.28)" : accentColor;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.5;
    roundRect(ctx, -7, -limbW * 0.58, 14, limbW * 1.16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else {
    // Short-sleeve cap extending from shoulder
    const sleeveLen = Math.min(34, len * 0.38);
    ctx.save();
    ctx.translate(shX, shY);
    ctx.rotate(ang);
    ctx.fillStyle = topColor;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    roundRect(ctx, -4, -limbW * 0.6, sleeveLen, limbW * 1.2, 8);
    ctx.fill();
    ctx.stroke();
    // Sleeve hem trim
    ctx.fillStyle = accentColor;
    ctx.fillRect(sleeveLen - 9, -limbW * 0.52, 5, limbW * 1.04);
    if (rim) {
      ctx.strokeStyle = rim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(2, -limbW * 0.5);
      ctx.lineTo(sleeveLen - 4, -limbW * 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawShoe(ctx, fx, shoesColor, stroke, rim) {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4.5;
  ctx.fillStyle = shoesColor;
  roundRect(ctx, fx - 26, -26, 52, 25, 11);
  ctx.fill();
  ctx.stroke();

  // Ankle collar cuff
  ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
  roundRect(ctx, fx - 14, -25, 28, 7, 3);
  ctx.fill();

  // Subtle lace / strap detail
  ctx.strokeStyle = "rgba(248, 250, 252, 0.72)";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(fx - 7, -18);
  ctx.lineTo(fx + 2, -18);
  ctx.moveTo(fx - 5, -14);
  ctx.lineTo(fx + 4, -14);
  ctx.stroke();

  // Toe cap highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
  ctx.beginPath();
  ctx.ellipse(fx - 10, -17, 10, 4, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Crisp midsole rubber strip + dark outsole tread
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.5;
  roundRect(ctx, fx - 24, -8, 48, 7, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  roundRect(ctx, fx - 23, -3, 46, 3, 1.5);
  ctx.fill();

  if (rim) {
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx - 21, -24);
    ctx.lineTo(fx - 4, -24);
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

function drawTorsoOutfitFront(ctx, { prof, shoulderY, hipY, torsoH, top, bottom, isDress, stroke }) {
  const accent = top.accent || "#f8fafc";
  const tw = prof.torsoW;

  if (top.style === "hoodie") {
    // Hood collar wrap + drawstring eyelets + aglets
    ctx.fillStyle = top.color || "#3b82f6";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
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
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.24, hipY - 48);
    ctx.lineTo(tw * 0.24, hipY - 48);
    ctx.lineTo(tw * 0.34, hipY - 18);
    ctx.lineTo(-tw * 0.34, hipY - 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(15, 23, 42, 0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.21, hipY - 43);
    ctx.lineTo(tw * 0.21, hipY - 43);
    ctx.stroke();
  } else if (top.style === "jacket" || top.style === "trench" || top.style === "lab_coat" || top.style === "cardigan") {
    // Inner shirt panel + pointed collar V-neck
    ctx.fillStyle = accent;
    ctx.fillRect(-tw * 0.18, shoulderY - 3, tw * 0.36, torsoH - 8);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.18, shoulderY - 2);
    ctx.lineTo(0, shoulderY + 22);
    ctx.lineTo(tw * 0.18, shoulderY - 2);
    ctx.stroke();

    // Crisp notched lapels with outline fold
    ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * tw * 0.18, shoulderY - 1);
      ctx.lineTo(sx * tw * 0.4, shoulderY + 26);
      ctx.lineTo(sx * tw * 0.28, shoulderY + 34);
      ctx.lineTo(sx * tw * 0.34, shoulderY + 42);
      ctx.lineTo(sx * tw * 0.18, shoulderY + 52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (top.style === "trench") {
      // Shoulder storm-flaps (epaulets)
      ctx.fillStyle = "rgba(15, 23, 42, 0.16)";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      for (const sx of [-1, 1]) {
        roundRect(ctx, sx < 0 ? -tw * 0.46 : tw * 0.24, shoulderY - 4, tw * 0.22, 11, 4);
        ctx.fill();
        ctx.stroke();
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
      ctx.lineWidth = 3;
      ctx.fillRect(-tw / 2 + 3, hipY - 38, tw - 6, 14);
      ctx.strokeRect(-tw / 2 + 3, hipY - 38, tw - 6, 14);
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
      ctx.lineWidth = 2.5;
      ctx.fillRect(-7, shoulderY + 12, 14, 62);
      ctx.strokeRect(-7, shoulderY + 12, 14, 62);
    }

    // Side welt pockets (and chest pocket on lab_coat)
    ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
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
  } else if (top.style === "uniform") {
    // Shirt collar + necktie + gold shield badge + chest pocket + duty belt
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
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
    ctx.stroke();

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
    ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
    roundRect(ctx, -tw * 0.36, shoulderY + 28, 24, 18, 3);
    ctx.fill();
    ctx.stroke();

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
    ctx.lineWidth = 3;
    roundRect(ctx, -28, shoulderY - 5, 56, 18, 7);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(14, shoulderY + 13);
    ctx.lineTo(14, hipY - 18);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.25)";
    ctx.lineWidth = 3;
    ctx.stroke();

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
    ctx.lineWidth = 4;
    ctx.fillStyle = accent;
    ctx.fillRect(-tw * 0.3, shoulderY - 6, 12, 24);
    ctx.fillRect(tw * 0.3 - 12, shoulderY - 6, 12, 24);
    // Waist ties
    ctx.fillRect(-tw * 0.5 + 2, hipY - 40, tw - 4, 8);
    roundRect(ctx, -tw * 0.38, shoulderY + 14, tw * 0.76, torsoH - 18, 10);
    ctx.fill();
    ctx.stroke();
    // Front divided pocket + pen detail
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    roundRect(ctx, -tw * 0.25, hipY - 58, tw * 0.5, 34, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, hipY - 56);
    ctx.lineTo(0, hipY - 26);
    ctx.stroke();
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(tw * 0.11, hipY - 66, 5, 12);
  } else if (top.style === "blouse" || isDress) {
    // Crisp sailor / V-collar + ribbon bow
    ctx.fillStyle = accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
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
    ctx.lineWidth = 3;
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
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tw * 0.38, shoulderY - 4);
    ctx.lineTo(tw * 0.14, shoulderY - 4);
    ctx.lineTo(-tw * 0.42, hipY - 12);
    ctx.lineTo(-tw * 0.18, hipY - 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Default T-shirt: ribbed crew-neck collar + hem stitch + subtle chest pocket
    ctx.fillStyle = accent;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, shoulderY - 2, 23, 12, 0, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
    roundRect(ctx, tw * 0.12, shoulderY + 26, 20, 22, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Waistband / belt + buckle + pocket slant detail for pants outfits
  if (!isDress && bottom.style !== "skirt") {
    ctx.fillStyle = "#1c1917";
    ctx.fillRect(-tw / 2 + 4, hipY - 17, tw - 8, 12);
    // Belt loops
    ctx.fillStyle = "#334155";
    ctx.fillRect(-tw * 0.28, hipY - 18, 6, 14);
    ctx.fillRect(tw * 0.28 - 6, hipY - 18, 6, 14);
    // Metallic belt buckle frame
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -10, hipY - 19, 20, 15, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1c1917";
    ctx.fillRect(-4, hipY - 15, 8, 7);
  }
}

function drawBackCollar(ctx, { prof, shoulderY, top, accessories, styleMode, stroke, rim }) {
  const isAtmos = styleMode === "2d-atmos";
  const scarf = accessories.find((a) => a.type === "scarf");
  if (scarf) {
    ctx.fillStyle = isAtmos ? "#0f172a" : (scarf.color || "#dc2626");
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    roundRect(ctx, -38, shoulderY - 16, 76, 24, 10);
    ctx.fill();
    ctx.stroke();
  } else if (top.style === "hoodie") {
    ctx.fillStyle = isAtmos ? "#0f172a" : (top.color || "#3b82f6");
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4.5;
    roundRect(ctx, -34, shoulderY - 22, 68, 32, 14);
    ctx.fill();
    ctx.stroke();
  } else if (top.style === "jacket" || top.style === "trench" || top.style === "lab_coat" || top.style === "uniform" || top.style === "blouse") {
    ctx.fillStyle = isAtmos ? "#0f172a" : (top.accent || "#f8fafc");
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.5;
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

function drawFaceExpression(ctx, { headY, headR, eyeY, mouthX, mouthY, lookShift, expr, face, hairColor, stroke, talking, t, ph, seed }) {
  const blink = (t + seed * 0.77) % 3.4 < 0.12;
  const eyeColor = face.eyeColor || "#111827";
  const boldBrows = face.brows === "bold";

  for (const sx of [-1, 1]) {
    const ex = sx * 22 + lookShift;
    if (blink) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(ex, eyeY - 2, 10, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    } else {
      const rx = expr === "surprised" || expr === "scared" ? 11 : 10;
      const ry = expr === "surprised" || expr === "scared" ? 13.5 : expr === "angry" || expr === "serious" ? 10.5 : 12;

      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.clip();

      // Upper eyelid tint shadow inside sclera
      ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
      ctx.fillRect(ex - rx - 2, eyeY - ry - 2, rx * 2 + 4, expr === "serious" || expr === "angry" ? ry * 0.72 : ry * 0.45);

      // Iris + crisp pupil + dual catchlights
      const gazeX = expr === "curious" ? 2.5 : lookShift * 0.16;
      const irisR = expr === "scared" ? 4.4 : expr === "surprised" ? 5.2 : 6.6;
      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.arc(ex + gazeX, eyeY + 1, irisR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#09090b";
      ctx.beginPath();
      ctx.arc(ex + gazeX, eyeY + 1, irisR * 0.54, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + gazeX - irisR * 0.38, eyeY - irisR * 0.42, Math.max(1.8, irisR * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + gazeX + irisR * 0.42, eyeY + irisR * 0.42, Math.max(1.0, irisR * 0.2), 0, Math.PI * 2);
      ctx.fill();

      // Angry / serious upper lid clip mask
      if (expr === "angry") {
        ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
        ctx.beginPath();
        ctx.moveTo(ex - rx - 2, eyeY - ry - 2);
        ctx.lineTo(ex + rx + 2, eyeY - ry - 2);
        ctx.lineTo(ex + rx + 2, eyeY - (sx > 0 ? 4 : 0));
        ctx.lineTo(ex - rx - 2, eyeY - (sx > 0 ? 0 : 4));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Outer eye stroke + thick upper eyelash + subtle outer flick
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      if (expr === "angry") {
        ctx.moveTo(ex - sx * 10, eyeY - 2);
        ctx.lineTo(ex + sx * 11, eyeY - 7);
      } else if (expr === "serious") {
        ctx.moveTo(ex - 10, eyeY - 5);
        ctx.lineTo(ex + 10, eyeY - 5);
      } else {
        ctx.arc(ex, eyeY - 1, rx + 0.5, Math.PI * 1.1, Math.PI * 1.9);
      }
      ctx.stroke();
    }

    // Expression-aware Eyebrows
    ctx.strokeStyle = hairColor;
    ctx.lineWidth = boldBrows ? 5.6 : 3.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (expr === "happy") {
      ctx.moveTo(ex - 11, eyeY - 19);
      ctx.quadraticCurveTo(ex, eyeY - 25, ex + 11, eyeY - 19);
    } else if (expr === "sad") {
      ctx.moveTo(ex - 11, eyeY - 18 - sx * 3.5);
      ctx.lineTo(ex + 11, eyeY - 18 + sx * 3.5);
    } else if (expr === "angry") {
      ctx.moveTo(ex - 11, eyeY - 19 + sx * 4.5);
      ctx.lineTo(ex + 11, eyeY - 19 - sx * 4.5);
    } else if (expr === "surprised") {
      ctx.moveTo(ex - 11, eyeY - 23);
      ctx.quadraticCurveTo(ex, eyeY - 30, ex + 11, eyeY - 23);
    } else if (expr === "scared") {
      ctx.moveTo(ex - 11, eyeY - 21 - sx * 4);
      ctx.quadraticCurveTo(ex, eyeY - 25, ex + 11, eyeY - 21 + sx * 4);
    } else if (expr === "curious") {
      const lift = sx > 0 ? -5 : 1;
      ctx.moveTo(ex - 11, eyeY - 19 + lift);
      ctx.quadraticCurveTo(ex, eyeY - 22 + lift * 1.3, ex + 11, eyeY - 19 + lift);
    } else if (expr === "serious") {
      ctx.moveTo(ex - 11, eyeY - 14);
      ctx.lineTo(ex + 11, eyeY - 14);
    } else {
      ctx.moveTo(ex - 11, eyeY - 19);
      ctx.lineTo(ex + 11, eyeY - 19);
    }
    ctx.stroke();
  }

  // Blush
  if (face.blush) {
    ctx.fillStyle = "rgba(244, 114, 182, 0.35)";
    ctx.beginPath();
    ctx.ellipse(-36 + lookShift * 0.6, headY + 14, 11, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(36 + lookShift * 0.6, headY + 14, 11, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth (talking vs expressions)
  ctx.fillStyle = "#7a2323";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (talking) {
    const openH = 5 + Math.abs(Math.sin(t * 14 + ph)) * 11;
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, 12, openH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (openH > 7) {
      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.ellipse(mouthX, mouthY + openH * 0.45, 7, openH * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (expr === "happy") {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY - 4, 14, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(mouthX - 8, mouthY - 3, 16, 4);
  } else if (expr === "surprised") {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 2, 10, 14, 0, 0, Math.PI * 2);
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
    ctx.quadraticCurveTo(mouthX + 2, mouthY + 4, mouthX + 10, mouthY - 2);
    ctx.stroke();
  } else if (expr === "serious") {
    ctx.beginPath();
    ctx.moveTo(mouthX - 11, mouthY + 2);
    ctx.lineTo(mouthX + 11, mouthY + 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY - 4, 13, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
}

function drawIndicator(ctx, { indicator, headY, headR, lookShift, hatClearance, isBackView, stroke, t, ph }) {
  if (!indicator) return;
  const bob = Math.sin(t * 6 + ph) * 5;
  const topY = headY - hatClearance;

  if (indicator === "glow_nose" && !isBackView) {
    const nx = lookShift * 0.7;
    const ny = headY + 8;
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
    ctx.lineWidth = 3;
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
    ctx.font = "800 54px Kanit, sans-serif";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#ffffff";
    ctx.strokeText(sym, 0, iy);
    ctx.lineWidth = 6;
    ctx.strokeStyle = stroke;
    ctx.strokeText(sym, 0, iy);
    ctx.fillStyle = col;
    ctx.fillText(sym, 0, iy);
    ctx.restore();
  } else if (indicator === "sweat") {
    const sx = headR + 10;
    const sy = headY - headR * 0.42 + bob * 0.5;
    ctx.save();
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 20);
    ctx.quadraticCurveTo(sx + 15, sy + 2, sx, sy + 10);
    ctx.quadraticCurveTo(sx - 15, sy + 2, sx, sy - 20);
    ctx.closePath();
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
    ctx.lineWidth = 4;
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
  }
}

function drawHandItem(ctx, item, x, y, stroke) {
  if (!item) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 4;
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
  }
  ctx.restore();
}

function drawScrunchy(ctx, cx, cy, angle, stroke, isAtmosBack) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = isAtmosBack ? "#7f1d1d" : "#ef4444";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3.5;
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
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-9, -1);
  ctx.quadraticCurveTo(0, 2, 9, -1);
  ctx.stroke();
  ctx.restore();
}

function drawPonytailTail(ctx, px, py, headR, mode, backHairFill, stroke, isAtmosBack) {
  const strandStroke = isAtmosBack ? "rgba(255, 255, 255, 0.12)" : "rgba(15, 23, 42, 0.28)";
  const glossStroke = isAtmosBack ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 255, 255, 0.28)";
  ctx.save();
  ctx.fillStyle = backHairFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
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
    ctx.fill();
    ctx.stroke();

    // Flowing strand contour lines
    ctx.strokeStyle = strandStroke;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px - 6, py + 10);
    ctx.bezierCurveTo(px - 32, py + 24, px - 34, py + 68, px - 14, py + 104);
    ctx.moveTo(px + 2, py + 16);
    ctx.bezierCurveTo(px - 10, py + 44, px - 8, py + 74, px + 2, py + 96);
    ctx.stroke();

    // Glossy curve highlight
    ctx.strokeStyle = glossStroke;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(px - 12, py + 10);
    ctx.quadraticCurveTo(px - 34, py + 24, px - 34, py + 52);
    ctx.stroke();

    drawScrunchy(ctx, px + 4, py + 3, -0.55, stroke, isAtmosBack);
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
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = strandStroke;
    ctx.lineWidth = 2.2;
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

    drawScrunchy(ctx, px, py + 2, 0, stroke, isAtmosBack);
  }
  ctx.restore();
}

function drawTopBun(ctx, headY, headR, backHairFill, stroke, isAtmosBack, effectiveRim) {
  const bunY = headY - headR - 15;
  const strandStroke = isAtmosBack ? "rgba(255, 255, 255, 0.14)" : "rgba(15, 23, 42, 0.3)";
  ctx.save();
  // Base wrap collar at crown root
  ctx.fillStyle = backHairFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(0, headY - headR + 1, 17, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sculpted top-knot bun
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, bunY, 26, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Braided wrap contour lines
  ctx.strokeStyle = strandStroke;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-18, bunY + 6);
  ctx.quadraticCurveTo(-2, bunY - 4, 18, bunY - 8);
  ctx.moveTo(-14, bunY - 9);
  ctx.quadraticCurveTo(4, bunY - 14, 16, bunY + 4);
  ctx.moveTo(-10, bunY + 13);
  ctx.quadraticCurveTo(6, bunY + 6, 20, bunY + 9);
  ctx.stroke();

  // Glossy bun highlight
  ctx.strokeStyle = isAtmosBack ? (effectiveRim || "rgba(255, 255, 255, 0.18)") : "rgba(255, 255, 255, 0.28)";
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
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(-32, bunY - 8, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function traceFrontBangsPath(ctx, hairStyle, headY, headR, offsetY = 0) {
  const y = headY + offsetY;
  ctx.beginPath();
  if (hairStyle === "bob") {
    ctx.arc(0, y - 6, headR + 5, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(headR + 3, y + 8, headR - 3, y + 20);
    ctx.quadraticCurveTo(headR - 11, y + 4, headR * 0.72, y - 16);
    ctx.quadraticCurveTo(headR * 0.56, y - 12, headR * 0.44, y - 20);
    ctx.quadraticCurveTo(headR * 0.28, y - 12, headR * 0.16, y - 15);
    ctx.lineTo(headR * 0.04, y - 23);
    ctx.lineTo(-headR * 0.08, y - 14);
    ctx.quadraticCurveTo(-headR * 0.24, y - 12, -headR * 0.42, y - 20);
    ctx.quadraticCurveTo(-headR * 0.56, y - 12, -headR * 0.72, y - 16);
    ctx.quadraticCurveTo(-(headR - 11), y + 4, -(headR - 3), y + 20);
    ctx.quadraticCurveTo(-(headR + 3), y + 8, -(headR + 5), y - 6);
  } else if (hairStyle === "long") {
    ctx.arc(0, y - 6, headR + 5, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(headR * 0.7, y - 12, headR * 0.46, y - 17);
    ctx.quadraticCurveTo(headR * 0.22, y - 21, 0, y - 38);
    ctx.quadraticCurveTo(-headR * 0.22, y - 21, -headR * 0.46, y - 17);
    ctx.quadraticCurveTo(-headR * 0.7, y - 12, -(headR + 5), y - 4);
  } else if (hairStyle === "ponytail" || hairStyle === "bun") {
    ctx.arc(0, y - 6, headR + 4, Math.PI * 1.04, Math.PI * 1.96);
    ctx.quadraticCurveTo(headR + 1, y + 10, headR - 8, y + 24);
    ctx.quadraticCurveTo(headR - 11, y + 8, headR * 0.8, y - 14);
    ctx.quadraticCurveTo(headR * 0.42, y - 34, 0, y - 27);
    ctx.quadraticCurveTo(-headR * 0.42, y - 34, -headR * 0.8, y - 14);
    ctx.quadraticCurveTo(-(headR - 11), y + 8, -(headR - 8), y + 24);
    ctx.quadraticCurveTo(-(headR + 1), y + 10, -(headR + 4), y - 8);
  } else if (hairStyle === "spiky") {
    ctx.moveTo(-(headR + 6), y - 4);
    ctx.lineTo(-headR - 14, y - 18);
    ctx.lineTo(-headR + 2, y - 22);
    ctx.lineTo(-headR - 12, y - 38);
    ctx.lineTo(-headR * 0.68, y - 30);
    ctx.lineTo(-headR * 0.68, y - headR - 16);
    ctx.lineTo(-headR * 0.28, y - headR + 2);
    ctx.lineTo(-headR * 0.02, y - headR - 30);
    ctx.lineTo(headR * 0.28, y - headR);
    ctx.lineTo(headR * 0.68, y - headR - 18);
    ctx.lineTo(headR * 0.7, y - 30);
    ctx.lineTo(headR + 12, y - 36);
    ctx.lineTo(headR - 2, y - 20);
    ctx.lineTo(headR + 14, y - 16);
    ctx.lineTo(headR + 6, y - 4);
    ctx.lineTo(headR * 0.56, y - 17);
    ctx.lineTo(headR * 0.34, y - 4);
    ctx.lineTo(headR * 0.22, y - 18);
    ctx.lineTo(0, y + 2);
    ctx.lineTo(-headR * 0.22, y - 18);
    ctx.lineTo(-headR * 0.36, y - 4);
    ctx.lineTo(-headR * 0.58, y - 17);
  } else {
    // short: clean asymmetric swept bangs + ear-sideburns + subtle crown tuft
    ctx.moveTo(-(headR + 4), y - 6);
    ctx.bezierCurveTo(-(headR + 6), y - headR * 0.68, -headR * 0.62, y - headR - 5, -headR * 0.08, y - headR - 4);
    ctx.quadraticCurveTo(headR * 0.05, y - headR - 17, headR * 0.22, y - headR - 5);
    ctx.bezierCurveTo(headR * 0.68, y - headR - 2, headR + 6, y - headR * 0.65, headR + 4, y - 6);
    ctx.lineTo(headR - 2, y + 12);
    ctx.quadraticCurveTo(headR - 10, y + 2, headR * 0.78, y - 14);
    ctx.quadraticCurveTo(headR * 0.56, y - 6, headR * 0.42, y - 12);
    ctx.quadraticCurveTo(headR * 0.46, y - 20, headR * 0.26, y - 23);
    ctx.quadraticCurveTo(headR * 0.12, y - 8, -headR * 0.02, y - 6);
    ctx.quadraticCurveTo(-headR * 0.06, y - 18, -headR * 0.18, y - 24);
    ctx.quadraticCurveTo(-headR * 0.36, y - 8, -headR * 0.52, y - 11);
    ctx.quadraticCurveTo(-headR * 0.64, y - 18, -headR * 0.78, y - 14);
    ctx.quadraticCurveTo(-(headR - 10), y + 2, -(headR - 2), y + 10);
  }
  ctx.closePath();
}

function drawBackHairLayer(ctx, { headY, headR, hairStyle, backHairFill, stroke }) {
  if (hairStyle !== "long" && hairStyle !== "bob" && hairStyle !== "ponytail") return;
  ctx.save();
  ctx.fillStyle = backHairFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";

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
    ctx.fill();
    ctx.stroke();

    // Soft neck shadow & wavy inner strand tips
    ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, headY + headR * 1.18, headR * 0.88, headR * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(15, 23, 42, 0.26)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const sx of [-1, 1]) {
      ctx.moveTo(sx * headR * 0.96, headY + headR * 0.72);
      ctx.bezierCurveTo(sx * headR * 1.1, headY + headR * 1.28, sx * headR * 0.94, headY + headR * 1.66, sx * headR * 0.86, headY + headR * 2.04);
      ctx.moveTo(sx * headR * 0.56, headY + headR * 1.38);
      ctx.quadraticCurveTo(sx * headR * 0.5, headY + headR * 1.78, sx * headR * 0.38, headY + headR * 2.12);
    }
    ctx.stroke();
  } else if (hairStyle === "bob") {
    ctx.beginPath();
    ctx.moveTo(-headR * 1.03, headY - headR * 0.24);
    ctx.bezierCurveTo(-headR * 1.34, headY + headR * 0.34, -headR * 1.28, headY + headR * 0.98, -headR * 0.62, headY + headR * 1.2);
    ctx.quadraticCurveTo(0, headY + headR * 1.05, headR * 0.62, headY + headR * 1.2);
    ctx.bezierCurveTo(headR * 1.28, headY + headR * 0.98, headR * 1.34, headY + headR * 0.34, headR * 1.03, headY - headR * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(15, 23, 42, 0.26)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const sx of [-1, 1]) {
      ctx.moveTo(sx * headR * 1.06, headY + headR * 0.26);
      ctx.quadraticCurveTo(sx * headR * 1.12, headY + headR * 0.78, sx * headR * 0.72, headY + headR * 1.1);
    }
    ctx.stroke();
  } else if (hairStyle === "ponytail") {
    drawPonytailTail(ctx, -headR * 0.84, headY - headR * 0.42, headR, "side", backHairFill, stroke, false);
  }
  ctx.restore();
}

function drawHeadHair(ctx, { headY, headR, hairStyle, backHairFill, stroke, effectiveRim, isBackView, styleMode }) {
  if (hairStyle === "bald") return;
  const isAtmosBack = isBackView && styleMode === "2d-atmos";
  const strandStroke = isAtmosBack ? "rgba(255, 255, 255, 0.12)" : "rgba(15, 23, 42, 0.28)";
  const glossStroke = isAtmosBack ? (effectiveRim || "rgba(255, 255, 255, 0.16)") : "rgba(255, 255, 255, 0.28)";

  ctx.save();
  if (!isBackView) {
    // 1. Under-bangs forehead shadow clipped cleanly inside head outline
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headY, headR - 2.5, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
    traceFrontBangsPath(ctx, hairStyle, headY, headR, 9);
    ctx.fill();
    if (hairStyle === "long") {
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * (headR - 4), headY - 8);
        ctx.quadraticCurveTo(sx * (headR + 6), headY + 28, sx * (headR - 10), headY + 62);
        ctx.quadraticCurveTo(sx * (headR - 22), headY + 26, sx * (headR - 18), headY - 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // 2. Front bangs silhouette
    ctx.fillStyle = backHairFill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    traceFrontBangsPath(ctx, hairStyle, headY, headR, 0);
    ctx.fill();
    ctx.stroke();

    // Face-framing cheek locks for long hair
    if (hairStyle === "long") {
      for (const sx of [-1, 1]) {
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
    ctx.lineWidth = 2.2;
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
      ctx.moveTo(-headR * 0.22, headY - 20);
      ctx.lineTo(-headR * 0.12, headY - 38);
      ctx.moveTo(headR * 0.22, headY - 20);
      ctx.lineTo(headR * 0.12, headY - 38);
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
    ctx.lineWidth = 5;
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
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.34, headY - headR * 0.36);
        ctx.bezierCurveTo(sx * headR * 0.42, headY + headR * 0.55, sx * headR * 0.28, headY + headR * 1.32, sx * headR * 0.32, headY + headR * 2.1);
        ctx.moveTo(sx * headR * 0.72, headY - headR * 0.12);
        ctx.bezierCurveTo(sx * headR * 0.88, headY + headR * 0.72, sx * headR * 0.76, headY + headR * 1.46, sx * headR * 0.86, headY + headR * 2.0);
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
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, headY - headR * 0.5);
      ctx.lineTo(0, headY + headR * 0.96);
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.56, headY - headR * 0.24);
        ctx.quadraticCurveTo(sx * headR * 0.76, headY + headR * 0.54, sx * headR * 0.54, headY + headR * 1.06);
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
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = strandStroke;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-headR * 0.48, headY - headR * 0.76);
      ctx.lineTo(-headR * 0.26, headY - headR * 0.18);
      ctx.moveTo(headR * 0.48, headY - headR * 0.76);
      ctx.lineTo(headR * 0.26, headY - headR * 0.18);
      ctx.moveTo(0, headY - headR * 0.92);
      ctx.lineTo(0, headY - headR * 0.22);
      ctx.moveTo(-headR * 0.36, headY + headR * 0.36);
      ctx.lineTo(-headR * 0.22, headY + headR * 0.76);
      ctx.moveTo(headR * 0.36, headY + headR * 0.36);
      ctx.lineTo(headR * 0.22, headY + headR * 0.76);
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
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.54, headY - headR * 0.68);
        ctx.quadraticCurveTo(sx * headR * 0.28, headY - headR * 0.24, sx * 6, headY + 2);
        ctx.moveTo(sx * headR * 0.78, headY + headR * 0.16);
        ctx.quadraticCurveTo(sx * headR * 0.42, headY + headR * 0.12, sx * 8, headY + 6);
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, headY, headR - 14, Math.PI * 1.2, Math.PI * 1.54);
      ctx.stroke();

      drawPonytailTail(ctx, 0, headY + 4, headR, "center", backHairFill, stroke, isAtmosBack);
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
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.56, headY + headR * 0.54);
        ctx.quadraticCurveTo(sx * headR * 0.38, headY - headR * 0.12, sx * 10, headY - headR + 4);
        ctx.moveTo(sx * headR * 0.22, headY + headR * 0.7);
        ctx.quadraticCurveTo(sx * headR * 0.16, headY, sx * 4, headY - headR + 4);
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
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, headY - headR * 0.72);
      ctx.quadraticCurveTo(-4, headY + headR * 0.08, 0, headY + headR * 0.78);
      for (const sx of [-1, 1]) {
        ctx.moveTo(sx * headR * 0.44, headY - headR * 0.54);
        ctx.quadraticCurveTo(sx * headR * 0.56, headY + headR * 0.16, sx * headR * 0.36, headY + headR * 0.76);
      }
      ctx.stroke();

      ctx.strokeStyle = glossStroke;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, headY, headR - 14, Math.PI * 1.2, Math.PI * 1.54);
      ctx.stroke();
    }

    if (effectiveRim) {
      ctx.strokeStyle = effectiveRim;
      ctx.lineWidth = 4.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, headY, headR + 1, -Math.PI * 0.9, -Math.PI * 0.1);
      ctx.stroke();
    }
  }

  // Top-knot bun & hairpin (visible in both front and back views)
  if (hairStyle === "bun") {
    drawTopBun(ctx, headY, headR, backHairFill, stroke, isAtmosBack, effectiveRim);
  }
  ctx.restore();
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
    t = 0,
    progress = 0,
    seed = 1,
    styleMode = "2d-sketch",
    rimColor = null,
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

  // Action-driven root displacement & facing
  let dx = 0;
  let dy = 0;
  let flipX = 1;
  let torsoLean = 0;
  let isSitting = pose === "sitting" || action === "sit_talk";

  if (action === "walk_in") {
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

  const breath = Math.sin(t * 2.2 + ph) * 3.5;
  const cheerBob = pose === "cheering" ? -Math.abs(Math.sin(t * 5.2 + ph)) * 22 : 0;
  const walkPhase = pose === "walking" || (action === "walk_in" && p < 0.45) ? Math.sin(t * 7.5 + ph) : 0;
  const walkBob = walkPhase ? -Math.abs(Math.cos(t * 7.5 + ph)) * 10 : 0;
  const shockShake = pose === "shocked" ? Math.sin(t * 32) * 5 : 0;

  const stroke = styleMode === "2d-atmos" ? "#0b0f19" : "#1c1917";
  const skin = body.skin || "#f5cfb0";
  const top = outfit.top || { style: "tshirt", color: "#3b82f6", accent: "#f8fafc" };
  const bottom = outfit.bottom || { style: "pants", color: "#1e293b" };
  const shoesColor = outfit.shoes?.color || "#111827";
  const longSleeve = LONG_SLEEVE_TOPS.has(top.style);
  const isDress = top.style === "dress";
  const isBackView = pose === "back-view" || Boolean(opts.silhouette);
  const effectiveRim = resolveRimColor(styleMode, rimColor, opts.mood);
  const expr = resolveExpression(pose, action, opts, face);
  const shadowAlpha = styleMode === "2d-atmos" ? 0.28 : 0.17;

  ctx.save();
  ctx.translate(x + dx + shockShake, y + dy + cheerBob + walkBob);
  ctx.scale(hScale * flipX, hScale);

  // Soft ground shadow
  ctx.fillStyle = styleMode === "2d-atmos" ? "rgba(0, 0, 0, 0.48)" : "rgba(15, 23, 42, 0.2)";
  ctx.beginPath();
  ctx.ellipse(0, 4, prof.torsoW * 0.68, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  const hipY = isSitting ? -105 : -158;
  const torsoH = 136;
  const shoulderY = hipY - torsoH + 18 + breath;
  const headR = 64 * Number(body.headScale ?? 1.0);
  const headY = shoulderY - 22 - headR;

  // 1. Backpack behind torso
  const backpack = accessories.find((a) => a.type === "backpack");
  if (backpack) {
    ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0b101b" : (backpack.color || "#d97706");
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    roundRect(ctx, -prof.torsoW * 0.62, shoulderY + 4, prof.torsoW * 1.24, torsoH * 0.72, 18);
    ctx.fill();
    ctx.stroke();
    if (isBackView) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
      roundRect(ctx, -prof.torsoW * 0.42, shoulderY + 20, prof.torsoW * 0.84, torsoH * 0.34, 10);
      ctx.fill();
    }
  }

  // 2. Back hair layer for front view (long / bob / side-swept ponytail)
  const hairStyle = hair.style || "short";
  const hairColor = hair.color || "#261914";
  const backHairFill = isBackView && styleMode === "2d-atmos" ? "#0b101b" : hairColor;
  if (!isBackView) {
    drawBackHairLayer(ctx, { headY, headR, hairStyle, backHairFill, stroke });
  }

  // 3. Legs & Shoes with knee & hem cel shading
  const legSpread = prof.torsoW * 0.28;
  const legSwing = walkPhase * 34;
  const legBase = isDress || bottom.style === "skirt" ? outfit.socks || skin : bottom.color || "#1e293b";
  const legColor = isBackView && styleMode === "2d-atmos" ? "#0f172a" : legBase;
  if (isSitting) {
    drawLimbCel(ctx, -legSpread, hipY, -legSpread - 18, hipY + 48, prof.legW, legColor, stroke, effectiveRim, shadowAlpha);
    drawLimbCel(ctx, -legSpread - 18, hipY + 48, -legSpread - 12, -12, prof.legW * 0.92, legColor, stroke, effectiveRim, shadowAlpha);
    drawLimbCel(ctx, legSpread, hipY, legSpread + 18, hipY + 48, prof.legW, legColor, stroke, effectiveRim, shadowAlpha);
    drawLimbCel(ctx, legSpread + 18, hipY + 48, legSpread + 12, -12, prof.legW * 0.92, legColor, stroke, effectiveRim, shadowAlpha);
    // Seated knee crease shading
    ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const kx of [-legSpread - 18, legSpread + 18]) {
      ctx.beginPath();
      ctx.arc(kx, hipY + 48, prof.legW * 0.36, -0.4, 0.8);
      ctx.stroke();
    }
  } else {
    drawLimbCel(ctx, -legSpread, hipY, -legSpread - legSwing, -14, prof.legW, legColor, stroke, effectiveRim, shadowAlpha);
    drawLimbCel(ctx, legSpread, hipY, legSpread + legSwing, -14, prof.legW, legColor, stroke, effectiveRim, shadowAlpha);
    // Standing thigh hem cast shadow & knee cel shading/crease
    const kneeY = (hipY - 14) / 2;
    for (const [lx, fx] of [[-legSpread, -legSpread - legSwing], [legSpread, legSpread + legSwing]]) {
      const kx = (lx + fx) / 2;
      ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
      ctx.beginPath();
      ctx.ellipse(lx, hipY + 12, prof.legW * 0.48, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
      ctx.beginPath();
      ctx.ellipse(kx + 3, kneeY + 4, prof.legW * 0.32, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(kx - 7, kneeY - 1);
      ctx.quadraticCurveTo(kx, kneeY + 3, kx + 7, kneeY - 1);
      ctx.stroke();
    }
  }

  const leftFootX = isSitting ? -legSpread - 12 : -legSpread - legSwing;
  const rightFootX = isSitting ? legSpread + 12 : legSpread + legSwing;
  const shoeFill = isBackView && styleMode === "2d-atmos" ? "#0b0f19" : shoesColor;
  for (const fx of [leftFootX, rightFootX]) {
    drawShoe(ctx, fx, shoeFill, stroke, effectiveRim);
  }

  // 4. Neck + Torso + Career Outfit Details
  ctx.save();
  ctx.rotate(torsoLean);

  // Neck column with crisp chin cast shadow
  const neckFill = isBackView ? (styleMode === "2d-atmos" ? "#0b101b" : skin) : skin;
  ctx.fillStyle = neckFill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4.5;
  roundRect(ctx, -14, headY + headR - 10, 28, 30, 8);
  ctx.fill();
  ctx.stroke();

  if (!isBackView) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, headY + headR + 2, 13, 8, 0, 0, Math.PI);
    ctx.fill();
  }

  ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0f172a" : (top.color || "#3b82f6");
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  roundRect(ctx, -prof.torsoW / 2, shoulderY - 6, prof.torsoW, torsoH, 22);
  ctx.fill();

  // Clipped torso cel-shading (key highlight, right/bottom shadow band, chin/collar cast shadow)
  ctx.save();
  roundRect(ctx, -prof.torsoW / 2 + 2, shoulderY - 4, prof.torsoW - 4, torsoH - 4, 20);
  ctx.clip();
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  roundRect(ctx, -prof.torsoW / 2 + 4, shoulderY - 2, prof.torsoW * 0.26, torsoH - 12, 12);
  ctx.fill();
  ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
  roundRect(ctx, prof.torsoW * 0.16, shoulderY - 2, prof.torsoW * 0.36, torsoH + 4, 12);
  ctx.fill();
  ctx.fillRect(-prof.torsoW / 2, hipY - 12, prof.torsoW, 18);

  if (!isBackView) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.24)";
    ctx.beginPath();
    ctx.ellipse(0, shoulderY, 26, 13, 0, 0, Math.PI);
    ctx.fill();
  }
  ctx.restore();

  // Torso outline + rim highlight
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  roundRect(ctx, -prof.torsoW / 2, shoulderY - 6, prof.torsoW, torsoH, 22);
  ctx.stroke();

  if (effectiveRim && !isBackView) {
    ctx.strokeStyle = effectiveRim;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-prof.torsoW / 2 + 12, shoulderY - 2);
    ctx.quadraticCurveTo(-prof.torsoW / 2 + 4, shoulderY + 4, -prof.torsoW / 2 + 4, shoulderY + torsoH * 0.48);
    ctx.stroke();
  }

  if (!isBackView) {
    drawTorsoOutfitFront(ctx, { prof, shoulderY, hipY, torsoH, top, bottom, isDress, stroke });
  } else {
    drawBackCollar(ctx, { prof, shoulderY, top, accessories, styleMode, stroke, rim: effectiveRim });
  }

  // Skirt / Dress hem with pleats & hem shading
  if (bottom.style === "skirt" || isDress) {
    const skirtFill = isBackView && styleMode === "2d-atmos" ? "#0f172a" : (isDress ? top.color : bottom.color);
    ctx.fillStyle = skirtFill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-prof.torsoW * 0.48, hipY - 12);
    ctx.lineTo(prof.torsoW * 0.48, hipY - 12);
    ctx.lineTo(prof.torsoW * 0.68, hipY + 46);
    ctx.lineTo(-prof.torsoW * 0.68, hipY + 46);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
    ctx.fillRect(-prof.torsoW * 0.7, hipY - 12, prof.torsoW * 1.4, 12);
    ctx.fillRect(-prof.torsoW * 0.7, hipY + 34, prof.torsoW * 1.4, 14);
    ctx.fillRect(prof.torsoW * 0.16, hipY - 12, prof.torsoW * 0.56, 62);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.24)";
    ctx.lineWidth = 2.5;
    for (const px of [-prof.torsoW * 0.24, 0, prof.torsoW * 0.24]) {
      ctx.beginPath();
      ctx.moveTo(px * 0.75, hipY - 8);
      ctx.lineTo(px * 1.15, hipY + 44);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(-prof.torsoW * 0.48, hipY - 12);
    ctx.lineTo(prof.torsoW * 0.48, hipY - 12);
    ctx.lineTo(prof.torsoW * 0.68, hipY + 46);
    ctx.lineTo(-prof.torsoW * 0.68, hipY + 46);
    ctx.closePath();
    ctx.stroke();
  }

  // Torso accessories: scarf, stethoscope (front-only; back-view shows clean coat back)
  if (!isBackView) {
    for (const acc of accessories) {
      if (acc.type === "scarf") {
        ctx.fillStyle = acc.color || "#dc2626";
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 4;
        roundRect(ctx, -38, shoulderY - 14, 76, 24, 10);
        ctx.fill();
        ctx.stroke();
        roundRect(ctx, 8, shoulderY + 6, 22, 54, 8);
        ctx.fill();
        ctx.stroke();
      } else if (acc.type === "stethoscope") {
        ctx.strokeStyle = acc.color || "#0f172a";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, shoulderY + 18, 28, 0.1, Math.PI - 0.1);
        ctx.stroke();
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(-26, shoulderY + 46, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // 5. Arms (pose + action aware) + sleeves & cuffs
  const shL = -prof.torsoW / 2 - 4;
  const shR = prof.torsoW / 2 + 4;
  const armFill = isBackView && styleMode === "2d-atmos"
    ? "#0f172a"
    : (longSleeve ? top.color : skin);
  let lHand = [shL - 18, shoulderY + 95 + walkPhase * 18];
  let rHand = [shR + 18, shoulderY + 95 - walkPhase * 18];

  if (action === "hand_over") {
    const ext = Math.min(1, p / 0.4);
    rHand = [shR + 55 + ext * 48, shoulderY + 40 - ext * 16];
  } else if (action === "open_door") {
    const ext = Math.min(1, p / 0.5);
    rHand = [shR + 48 + ext * 44, shoulderY + 22];
  } else if (action === "hold" || (hold && !action && pose === "idle")) {
    rHand = [shR + 46, shoulderY + 38 + Math.sin(t * 2.6 + ph) * 6];
  } else if (action === "pick_up") {
    const bend = Math.sin(Math.min(1, p * 1.35) * Math.PI);
    rHand = [shR + 36, shoulderY + 55 + bend * 52];
  } else if (action === "sit_talk") {
    const g = Math.sin(t * 4.5 + ph) * 18;
    lHand = [shL - 16, shoulderY + 54 - g * 0.6];
    rHand = [shR + 28, shoulderY + 44 + g];
  } else if (pose === "waving") {
    const w = Math.sin(t * 7.5 + ph) * 24;
    rHand = [shR + 48 + w, shoulderY - 54];
  } else if (pose === "cheering") {
    lHand = [shL - 36, shoulderY - 62];
    rHand = [shR + 36, shoulderY - 62];
  } else if (pose === "pointing") {
    rHand = [shR + 88, shoulderY + 12];
  } else if (pose === "thinking") {
    rHand = [18, headY + headR * 0.72];
    lHand = [shL + 10, shoulderY + 62];
  } else if (pose === "shocked") {
    lHand = [shL - 32, headY + 12];
    rHand = [shR + 32, headY + 12];
  } else if (pose === "scared" || action === "scared") {
    const tr = Math.sin(t * 24 + ph) * 2.5;
    lHand = [shL - 12 + tr, shoulderY + 26];
    rHand = [shR + 12 - tr, shoulderY + 26];
  } else if (pose === "shrug") {
    lHand = [shL - 38, shoulderY + 36];
    rHand = [shR + 38, shoulderY + 36];
  }

  drawLimbCel(ctx, shL, shoulderY + 10, lHand[0], lHand[1], prof.limbW, armFill, stroke, effectiveRim, shadowAlpha);
  drawLimbCel(ctx, shR, shoulderY + 10, rHand[0], rHand[1], prof.limbW, armFill, stroke, effectiveRim, shadowAlpha);
  drawArmSleeveAndCuff(ctx, shL, shoulderY + 10, lHand[0], lHand[1], prof.limbW, top, longSleeve, isBackView, styleMode, stroke, effectiveRim);
  drawArmSleeveAndCuff(ctx, shR, shoulderY + 10, rHand[0], rHand[1], prof.limbW, top, longSleeve, isBackView, styleMode, stroke, effectiveRim);

  // Hands
  ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0b101b" : skin;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  for (const hPt of [lHand, rHand]) {
    ctx.beginPath();
    ctx.arc(hPt[0], hPt[1], prof.limbW * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (hold) {
    drawHandItem(ctx, hold, rHand[0] + 6, rHand[1] - 4, stroke);
  }

  // 6. Head + Ears + Expressive Face + Hair + Hats
  const lookShift = lookAt === "left" ? -12 : lookAt === "right" ? 12 : action === "look_at" ? 12 : 0;
  // Ears
  ctx.fillStyle = isBackView ? (styleMode === "2d-atmos" ? "#0b101b" : skin) : skin;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4.5;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sx * (headR - 2), headY + 4, 12, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = isBackView ? (styleMode === "2d-atmos" ? "#0b101b" : hairColor) : skin;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cheek cel-shading crescent on lower-right of face
  if (!isBackView) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headY, headR - 3, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(180, 83, 9, 0.14)";
    ctx.beginPath();
    ctx.arc(headR * 0.35, headY + headR * 0.25, headR * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (effectiveRim) {
    ctx.strokeStyle = effectiveRim;
    ctx.lineWidth = isBackView ? 5.5 : 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, headY, headR - 3, isBackView ? -Math.PI * 0.92 : -Math.PI * 0.85, isBackView ? -Math.PI * 0.08 : -Math.PI * 0.25);
    ctx.stroke();
  }

  // Blink + Eyes + Blush + Mouth (omitted in faceless back-view / silhouette horror mode)
  const eyeY = headY - 4;
  const mouthX = lookShift * 0.7;
  const mouthY = headY + 24;
  if (!isBackView) {
    drawFaceExpression(ctx, { headY, headR, eyeY, mouthX, mouthY, lookShift, expr, face, hairColor, stroke, talking, t, ph, seed });
  }

  // Front hair bangs + strands + highlights (or back-view hair silhouettes & accessories)
  drawHeadHair(ctx, { headY, headR, hairStyle, backHairFill, stroke, effectiveRim, isBackView, styleMode });

  // Head accessories: glasses, mustache (front only), hats
  for (const acc of accessories) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    if (acc.type === "glasses" && !isBackView) {
      ctx.strokeStyle = acc.color || "#1e293b";
      ctx.lineWidth = 4.5;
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
    } else if (acc.type === "mustache" && !isBackView) {
      ctx.fillStyle = acc.color || "#9ca3af";
      roundRect(ctx, -22 + mouthX, mouthY - 14, 44, 12, 6);
      ctx.fill();
      ctx.stroke();
    } else if (acc.type === "cap" || acc.type === "police_cap") {
      ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0f172a" : (acc.color || "#1e3a8a");
      roundRect(ctx, -headR * 1.05, headY - headR - 14, headR * 2.1, 34, 14);
      ctx.fill();
      ctx.stroke();
      if (!isBackView) {
        ctx.fillStyle = acc.type === "police_cap" ? "#0f172a" : acc.color || "#2563eb";
        roundRect(ctx, -headR * 0.9, headY - headR + 12, headR * 2.15, 12, 6);
        ctx.fill();
        ctx.stroke();
        if (acc.type === "police_cap") {
          ctx.fillStyle = "#facc15";
          ctx.beginPath();
          ctx.arc(0, headY - headR + 2, 10, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (acc.type === "chef_hat") {
      ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0f172a" : "#ffffff";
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
      ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0f172a" : (acc.color || "#926c44");
      roundRect(ctx, -headR * 1.35, headY - headR + 6, headR * 2.7, 14, 7);
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, -headR * 0.88, headY - headR - 30, headR * 1.76, 40, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-headR * 0.86, headY - headR - 2, headR * 1.72, 10);
    } else if (acc.type === "nurse_cap") {
      ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0f172a" : "#ffffff";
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
    drawIndicator(ctx, { indicator: opts.indicator, headY, headR, lookShift, hatClearance, isBackView, stroke, t, ph });
  }

  ctx.restore();
  ctx.restore();

  const bw = Math.round(prof.torsoW * 1.6 * hScale);
  const bh = Math.round(430 * hScale);
  return {
    x: Math.round(x + dx - bw / 2),
    y: Math.round(y + dy - bh),
    w: bw,
    h: bh,
  };
}
