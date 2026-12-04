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
    ctx.fillStyle = backpack.color || "#d97706";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    roundRect(ctx, -prof.torsoW * 0.62, shoulderY + 4, prof.torsoW * 1.24, torsoH * 0.72, 18);
    ctx.fill();
    ctx.stroke();
  }

  // 2. Back hair layer for long / bob / ponytail
  const hairStyle = hair.style || "short";
  const hairColor = hair.color || "#261914";
  if (hairStyle === "long" || hairStyle === "bob" || hairStyle === "ponytail") {
    ctx.fillStyle = hairColor;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    if (hairStyle === "long") {
      roundRect(ctx, -headR * 1.12, headY - headR * 0.3, headR * 2.24, headR * 2.35, 28);
      ctx.fill();
      ctx.stroke();
    } else if (hairStyle === "bob") {
      roundRect(ctx, -headR * 1.12, headY - headR * 0.25, headR * 2.24, headR * 1.48, 28);
      ctx.fill();
      ctx.stroke();
    } else if (hairStyle === "ponytail") {
      ctx.beginPath();
      ctx.ellipse(-headR * 1.05, headY + 28, 22, 52, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 3. Legs & Shoes
  const legSpread = prof.torsoW * 0.28;
  const legSwing = walkPhase * 34;
  const legColor = isDress || bottom.style === "skirt" ? outfit.socks || skin : bottom.color || "#1e293b";
  if (isSitting) {
    // Seated bent legs
    drawPill(ctx, -legSpread, hipY, -legSpread - 18, hipY + 48, prof.legW, legColor, stroke);
    drawPill(ctx, -legSpread - 18, hipY + 48, -legSpread - 12, -12, prof.legW * 0.92, legColor, stroke);
    drawPill(ctx, legSpread, hipY, legSpread + 18, hipY + 48, prof.legW, legColor, stroke);
    drawPill(ctx, legSpread + 18, hipY + 48, legSpread + 12, -12, prof.legW * 0.92, legColor, stroke);
  } else {
    drawPill(ctx, -legSpread, hipY, -legSpread - legSwing, -14, prof.legW, legColor, stroke);
    drawPill(ctx, legSpread, hipY, legSpread + legSwing, -14, prof.legW, legColor, stroke);
  }
  // Shoes with crisp sole & toe highlight
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  const leftFootX = isSitting ? -legSpread - 12 : -legSpread - legSwing;
  const rightFootX = isSitting ? legSpread + 12 : legSpread + legSwing;
  for (const fx of [leftFootX, rightFootX]) {
    ctx.fillStyle = shoesColor;
    roundRect(ctx, fx - 25, -24, 50, 24, 11);
    ctx.fill();
    ctx.stroke();
    // White rubber sole strip
    ctx.fillStyle = "#f8fafc";
    roundRect(ctx, fx - 22, -7, 44, 6, 3);
    ctx.fill();
    // Subtle toe highlight
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.ellipse(fx - 8, -16, 10, 4, -0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Torso + Career Outfit Details (true solid back when pose === "back-view" or silhouette)
  const isBackView = pose === "back-view" || Boolean(opts.silhouette);
  ctx.save();
  ctx.rotate(torsoLean);
  ctx.fillStyle = isBackView && styleMode === "2d-atmos" ? "#0f172a" : (top.color || "#3b82f6");
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  roundRect(ctx, -prof.torsoW / 2, shoulderY - 6, prof.torsoW, torsoH, 22);
  ctx.fill();
  ctx.stroke();

  if (isBackView && rimColor) {
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-prof.torsoW / 2 + 12, shoulderY - 4);
    ctx.lineTo(prof.torsoW / 2 - 12, shoulderY - 4);
    ctx.stroke();
  }

  // 2-tone cel shading on torso (left highlight + right shadow + neck cast shadow)
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  roundRect(ctx, -prof.torsoW / 2 + 8, shoulderY + 4, prof.torsoW * 0.24, torsoH - 20, 10);
  ctx.fill();
  ctx.fillStyle = "rgba(15, 23, 42, 0.16)";
  roundRect(ctx, prof.torsoW * 0.18, shoulderY + 4, prof.torsoW * 0.28, torsoH - 14, 10);
  ctx.fill();
  // Neck cast shadow under chin
  if (!isBackView) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
    ctx.beginPath();
    ctx.ellipse(0, shoulderY + 2, 24, 11, 0, 0, Math.PI);
    ctx.fill();
  }

  const accent = top.accent || "#f8fafc";
  if (!isBackView) {
  if (top.style === "hoodie") {
    ctx.fillStyle = accent;
    roundRect(ctx, -prof.torsoW * 0.3, hipY - 46, prof.torsoW * 0.6, 30, 8);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-12, shoulderY + 6);
    ctx.lineTo(-12, shoulderY + 42);
    ctx.moveTo(12, shoulderY + 6);
    ctx.lineTo(12, shoulderY + 42);
    ctx.stroke();
  } else if (top.style === "jacket" || top.style === "trench" || top.style === "lab_coat" || top.style === "cardigan") {
    ctx.fillStyle = accent;
    ctx.fillRect(-prof.torsoW * 0.18, shoulderY - 2, prof.torsoW * 0.36, torsoH - 8);
    // Crisp jacket notched lapels & buttons
    ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
    ctx.beginPath();
    ctx.moveTo(-prof.torsoW * 0.18, shoulderY);
    ctx.lineTo(-prof.torsoW * 0.38, shoulderY + 28);
    ctx.lineTo(-prof.torsoW * 0.18, shoulderY + 48);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(prof.torsoW * 0.18, shoulderY);
    ctx.lineTo(prof.torsoW * 0.38, shoulderY + 28);
    ctx.lineTo(prof.torsoW * 0.18, shoulderY + 48);
    ctx.closePath();
    ctx.fill();
    // Shirt buttons
    ctx.fillStyle = "#334155";
    for (const by of [shoulderY + 34, shoulderY + 64, shoulderY + 94]) {
      ctx.beginPath(); ctx.arc(0, by, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    if (top.style === "cardigan") {
      ctx.fillStyle = "#b91c1c";
      ctx.fillRect(-7, shoulderY + 8, 14, 68);
    }
    if (top.style === "trench") {
      ctx.fillStyle = "#451a03";
      ctx.fillRect(-prof.torsoW / 2 + 3, hipY - 36, prof.torsoW - 6, 14);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-10, hipY - 38, 20, 18);
    }
  } else if (top.style === "uniform") {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-7, shoulderY + 4, 14, 72);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(prof.torsoW * 0.24, shoulderY + 34, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111827";
    ctx.fillRect(-prof.torsoW / 2 + 3, hipY - 24, prof.torsoW - 6, 14);
  } else if (top.style === "chef_coat") {
    ctx.fillStyle = accent;
    roundRect(ctx, -28, shoulderY - 4, 56, 20, 8);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    for (const bx of [-16, 16]) {
      for (const by of [shoulderY + 34, shoulderY + 62, shoulderY + 90]) {
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (top.style === "apron") {
    // Apron straps + bib + front pocket
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.fillStyle = accent;
    ctx.fillRect(-prof.torsoW * 0.3, shoulderY - 6, 12, 24);
    ctx.fillRect(prof.torsoW * 0.3 - 12, shoulderY - 6, 12, 24);
    roundRect(ctx, -prof.torsoW * 0.38, shoulderY + 14, prof.torsoW * 0.76, torsoH - 18, 10);
    ctx.fill();
    ctx.stroke();
    // Front pocket + stitch highlight
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    roundRect(ctx, -prof.torsoW * 0.24, hipY - 56, prof.torsoW * 0.48, 34, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (top.style === "blouse") {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-26, shoulderY - 4);
    ctx.lineTo(0, shoulderY + 26);
    ctx.lineTo(26, shoulderY - 4);
    ctx.closePath();
    ctx.fill();
  }

  // Waistband / belt detail for pants outfits
  if (!isDress && bottom.style !== "skirt") {
    ctx.fillStyle = "#1c1917";
    ctx.fillRect(-prof.torsoW / 2 + 4, hipY - 16, prof.torsoW - 8, 11);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-8, hipY - 17, 16, 13);
  }
  } // end if (!isBackView) torso front details

  // Skirt / Dress hem
  if (bottom.style === "skirt" || isDress) {
    ctx.fillStyle = isDress ? top.color : bottom.color;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-prof.torsoW * 0.48, hipY - 12);
    ctx.lineTo(prof.torsoW * 0.48, hipY - 12);
    ctx.lineTo(prof.torsoW * 0.68, hipY + 46);
    ctx.lineTo(-prof.torsoW * 0.68, hipY + 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Torso accessories: scarf, stethoscope, badge (front-only; back-view shows clean coat back)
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

  // 5. Arms (pose + action aware)
  const shL = -prof.torsoW / 2 - 4;
  const shR = prof.torsoW / 2 + 4;
  const armFill = longSleeve ? top.color : skin;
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
  }

  drawPill(ctx, shL, shoulderY + 10, lHand[0], lHand[1], prof.limbW, armFill, stroke);
  drawPill(ctx, shR, shoulderY + 10, rHand[0], rHand[1], prof.limbW, armFill, stroke);
  // Hands
  ctx.fillStyle = skin;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(lHand[0], lHand[1], prof.limbW * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(rHand[0], rHand[1], prof.limbW * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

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
    ctx.fillStyle = "rgba(180, 83, 9, 0.13)";
    ctx.beginPath();
    ctx.arc(headR * 0.35, headY + headR * 0.25, headR * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (rimColor) {
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = isBackView ? 6 : 5;
    ctx.beginPath();
    ctx.arc(0, headY, headR - 3, isBackView ? -Math.PI * 0.92 : -Math.PI * 0.85, isBackView ? -Math.PI * 0.08 : -Math.PI * 0.25);
    ctx.stroke();
  }

  // Blink + Eyes + Blush + Mouth (omitted in faceless back-view / silhouette horror mode)
  const eyeY = headY - 4;
  const mouthX = lookShift * 0.7;
  const mouthY = headY + 24;
  if (!isBackView) {
  const blink = (t + seed * 0.77) % 3.4 < 0.12;
  for (const sx of [-1, 1]) {
    const ex = sx * 22 + lookShift;
    if (blink) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ex - 9, eyeY);
      ctx.lineTo(ex + 9, eyeY);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 10, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = face.eyeColor || "#111827";
      ctx.beginPath();
      ctx.arc(ex + lookShift * 0.15, eyeY + 1, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - 2.5, eyeY - 3, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 3.2, eyeY + 3.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      // Upper eyelash arc
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(ex, eyeY - 1, 10.5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    // Brows
    ctx.strokeStyle = hairColor;
    ctx.lineWidth = face.brows === "bold" ? 6 : 4;
    ctx.beginPath();
    const browTilt = pose === "sad" ? sx * -4 : pose === "shocked" ? -6 : 0;
    ctx.moveTo(ex - 11, eyeY - 19 + browTilt);
    ctx.lineTo(ex + 11, eyeY - 19 - browTilt);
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

  // Mouth (talking / shocked / sad / smile)
  ctx.fillStyle = "#7a2323";
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3.5;
  if (talking) {
    const openH = 5 + Math.abs(Math.sin(t * 14 + ph)) * 12;
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, 12, openH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pose === "shocked") {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 2, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pose === "sad") {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY + 12, 12, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY - 4, 13, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  }

  // Front hair bangs
  if (hairStyle !== "bald") {
    ctx.fillStyle = hairColor;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, headY - 6, headR + 4, Math.PI * 1.05, Math.PI * 1.95);
    ctx.quadraticCurveTo(0, headY - headR * 0.25, -(headR + 4), headY - 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Glossy crescent hair highlight
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, headY - 6, headR - 14, Math.PI * 1.18, Math.PI * 1.52);
    ctx.stroke();
    if (hairStyle === "spiky") {
      ctx.beginPath();
      ctx.moveTo(-40, headY - headR + 8);
      ctx.lineTo(-22, headY - headR - 28);
      ctx.lineTo(-4, headY - headR + 4);
      ctx.lineTo(14, headY - headR - 30);
      ctx.lineTo(34, headY - headR + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (hairStyle === "bun") {
      ctx.beginPath();
      ctx.arc(0, headY - headR - 14, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Head accessories: glasses, mustache, hats
  for (const acc of accessories) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    if (acc.type === "glasses") {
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
    } else if (acc.type === "mustache") {
      ctx.fillStyle = acc.color || "#9ca3af";
      roundRect(ctx, -22 + mouthX, mouthY - 14, 44, 12, 6);
      ctx.fill();
      ctx.stroke();
    } else if (acc.type === "cap" || acc.type === "police_cap") {
      ctx.fillStyle = acc.color || "#1e3a8a";
      roundRect(ctx, -headR * 1.05, headY - headR - 14, headR * 2.1, 34, 14);
      ctx.fill();
      ctx.stroke();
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
    } else if (acc.type === "chef_hat") {
      ctx.fillStyle = "#ffffff";
      roundRect(ctx, -headR * 0.9, headY - headR - 18, headR * 1.8, 30, 8);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-26, headY - headR - 26, 26, 0, Math.PI * 2);
      ctx.arc(0, headY - headR - 34, 30, 0, Math.PI * 2);
      ctx.arc(26, headY - headR - 26, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (acc.type === "fedora") {
      ctx.fillStyle = acc.color || "#926c44";
      roundRect(ctx, -headR * 1.35, headY - headR + 6, headR * 2.7, 14, 7);
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, -headR * 0.88, headY - headR - 30, headR * 1.76, 40, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-headR * 0.86, headY - headR - 2, headR * 1.72, 10);
    } else if (acc.type === "nurse_cap") {
      ctx.fillStyle = "#ffffff";
      roundRect(ctx, -46, headY - headR - 28, 92, 34, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-12, headY - headR - 15, 24, 8);
      ctx.fillRect(-4, headY - headR - 23, 8, 24);
    }
  }

  // Visual storytelling indicator (glow_nose, question, exclamation, sweat, heart)
  if (opts.indicator) {
    const bob = Math.sin(t * 6 + ph) * 5;
    if (opts.indicator === "glow_nose" && !isBackView) {
      const nx = lookShift * 0.7;
      const ny = headY + 10;
      const g = ctx.createRadialGradient(nx, ny, 4, nx, ny, 44);
      g.addColorStop(0, "rgba(255, 59, 48, 0.95)");
      g.addColorStop(0.45, "rgba(255, 107, 90, 0.55)");
      g.addColorStop(1, "rgba(255, 59, 48, 0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(nx, ny, 44, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ff3b30"; ctx.strokeStyle = stroke; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(nx, ny, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (opts.indicator === "question" || opts.indicator === "exclamation") {
      const sym = opts.indicator === "question" ? "?" : "!";
      const col = opts.indicator === "question" ? "#facc15" : "#ef4444";
      ctx.font = "800 56px Kanit, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 8;
      ctx.strokeStyle = stroke;
      ctx.strokeText(sym, 0, headY - headR - 36 + bob);
      ctx.fillStyle = col;
      ctx.fillText(sym, 0, headY - headR - 36 + bob);
    } else if (opts.indicator === "sweat") {
      ctx.fillStyle = "#38bdf8"; ctx.strokeStyle = stroke; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(headR - 8, headY - 26 + bob * 0.5);
      ctx.quadraticCurveTo(headR + 8, headY - 4 + bob * 0.5, headR - 8, headY + 2 + bob * 0.5);
      ctx.quadraticCurveTo(headR - 20, headY - 4 + bob * 0.5, headR - 8, headY - 26 + bob * 0.5);
      ctx.fill(); ctx.stroke();
    } else if (opts.indicator === "heart") {
      ctx.fillStyle = "#fb7185"; ctx.strokeStyle = stroke; ctx.lineWidth = 4;
      const hy = headY - headR - 52 + bob;
      ctx.beginPath();
      ctx.arc(-10, hy, 12, 0, Math.PI * 2);
      ctx.arc(10, hy, 12, 0, Math.PI * 2);
      ctx.fill();
    }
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
