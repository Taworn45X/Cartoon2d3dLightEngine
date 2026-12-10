/**
 * Story-Pack 2D Scene Renderers (9 scenes) for `2d-sketch` and `2d-atmos`.
 * Canvas: 1080 x 1920 (9:16), FLOOR_Y = 1330.
 *
 * Pack A ("กฎเมืองนี้ห้าม..."):
 *   checkpoint_gate, hotel_lobby, night_bus_stop, security_room
 * Pack B ("รู้รึเปล่าข้างในของกิน/ของใช้มีอะไร..."):
 *   food_factory, science_lab, supermarket_aisle, street_food_cart, microscope_view
 */

import {
  CANVAS_W,
  CANVAS_H,
  FLOOR_Y,
  getPalette,
  getRimColor,
} from "./scenes2d.js";

function seededRand(seed) {
  let s = (Number(seed) || 1) >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function isDarkContext(styleMode, mood) {
  return (
    styleMode === "2d-atmos" ||
    ["dread", "horror", "hollow", "cold", "neon", "ominous"].includes(mood)
  );
}

function buildTheme(opts = {}) {
  const {
    styleMode = "2d-sketch",
    mood = "calm",
    lighting = null,
    t = 0,
    seed = 1,
    doorOpen = 0,
  } = opts;
  const pal = getPalette(mood, styleMode);
  const dark = isDarkContext(styleMode, mood);
  const sketch = styleMode === "2d-sketch";
  const stroke = dark ? "#070a12" : "#1c1917";
  const rim = getRimColor(styleMode, lighting, mood) || (dark ? "#7dd3fc" : null);
  return {
    styleMode,
    mood,
    lighting,
    t: Number(t || 0),
    seed: Number(seed || 1),
    doorOpen: Math.max(0, Math.min(1, Number(doorOpen || 0))),
    pal,
    dark,
    sketch,
    stroke,
    rim,
  };
}

function fillStrokeRect(ctx, x, y, w, h, fill, stroke, lw = 4, r = 0) {
  if (r > 0) {
    const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, rad);
    if (fill && fill !== "transparent") {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke && lw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  } else {
    if (fill && fill !== "transparent") {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
    }
    if (stroke && lw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.strokeRect(x, y, w, h);
    }
  }
}

function drawSkyAndGround(ctx, th, groundColor, skyTop, skyBot) {
  const sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  sky.addColorStop(0, skyTop || th.pal.skyTop);
  sky.addColorStop(1, skyBot || th.pal.skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CANVAS_W, FLOOR_Y);

  ctx.fillStyle = groundColor || th.pal.floor;
  ctx.fillRect(0, FLOOR_Y, CANVAS_W, CANVAS_H - FLOOR_Y);
  ctx.strokeStyle = th.stroke;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  ctx.lineTo(CANVAS_W, FLOOR_Y);
  ctx.stroke();
}

function drawIndoorRoomBase(ctx, th, wallTop, wallBot, floorColor) {
  const wg = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  wg.addColorStop(0, wallTop || th.pal.wallTop);
  wg.addColorStop(1, wallBot || th.pal.wallBot);
  ctx.fillStyle = wg;
  ctx.fillRect(0, 0, CANVAS_W, FLOOR_Y);

  ctx.fillStyle = floorColor || th.pal.floor;
  ctx.fillRect(0, FLOOR_Y, CANVAS_W, CANVAS_H - FLOOR_Y);

  // Baseboard & floor horizon line
  fillStrokeRect(ctx, 0, FLOOR_Y - 26, CANVAS_W, 26, th.dark ? "#1e293b" : "#cbd5e1", th.stroke, 4);
  ctx.strokeStyle = th.stroke;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  ctx.lineTo(CANVAS_W, FLOOR_Y);
  ctx.stroke();
}

function drawBuiltinDoor(ctx, th, x, y, w, h, doorColor, opts = {}) {
  const { porthole = false, handleSide = "right" } = opts;
  // Door jamb & dark interior opening
  fillStrokeRect(ctx, x - 10, y - 10, w + 20, h + 10, th.dark ? "#1e293b" : "#94a3b8", th.stroke, 4, 4);
  fillStrokeRect(ctx, x, y, w, h, "#05070d", th.stroke, 3);

  // Swinging leaf
  const leafW = Math.max(18, w * (1 - th.doorOpen * 0.68));
  fillStrokeRect(ctx, x, y, leafW, h, doorColor, th.stroke, 4);

  if (porthole && leafW > 45) {
    const pw = Math.min(leafW * 0.48, 70);
    fillStrokeRect(ctx, x + (leafW - pw) / 2, y + 60, pw, 90, th.dark ? "#0f172a" : "#bae6fd", th.stroke, 3, 6);
  }
  const hx = handleSide === "left" ? x + 16 : x + leafW - 20;
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath();
  ctx.arc(hx, y + h * 0.54, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = th.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawRuleSignBoard(ctx, th, x, y, w, h, title, lines) {
  fillStrokeRect(ctx, x, y, w, h, th.dark ? "#1e293b" : "#fefce8", th.stroke, 5, 10);
  fillStrokeRect(ctx, x + 10, y + 10, w - 20, 56, "#b91c1c", th.stroke, 3, 6);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 26px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, x + w / 2, y + 48);

  ctx.textAlign = "left";
  ctx.fillStyle = th.dark ? "#e2e8f0" : "#1c1917";
  ctx.font = "600 20px Kanit, sans-serif";
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, x + 22, y + 104 + idx * 42);
  });
}

// =========================================================================
// PACK A — "กฎเมืองนี้ห้าม..." (Rule-horror / thriller)
// =========================================================================

function drawCheckpointGate(ctx, th) {
  drawSkyAndGround(
    ctx,
    th,
    th.dark ? "#111827" : "#475569",
    th.dark ? "#050811" : "#1e293b",
    th.dark ? "#1e293b" : "#475569"
  );

  // Overhead steel gantry
  fillStrokeRect(ctx, 110, 340, 28, FLOOR_Y - 340, "#475569", th.stroke, 4);
  fillStrokeRect(ctx, 942, 340, 28, FLOOR_Y - 340, "#475569", th.stroke, 4);
  fillStrokeRect(ctx, 90, 310, 900, 62, "#334155", th.stroke, 5, 6);

  // Warning amber beacons + floodlight cones
  const pulse = 0.65 + 0.35 * Math.sin(th.t * 4.5);
  for (const lx of [220, 540, 860]) {
    ctx.save();
    ctx.fillStyle = `rgba(253, 224, 71, ${th.dark ? 0.14 * pulse : 0.08})`;
    ctx.beginPath();
    ctx.moveTo(lx - 18, 372);
    ctx.lineTo(lx - 150, FLOOR_Y);
    ctx.lineTo(lx + 150, FLOOR_Y);
    ctx.lineTo(lx + 18, 372);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    fillStrokeRect(ctx, lx - 22, 358, 44, 18, "#f59e0b", th.stroke, 3, 4);
  }

  // Guard booth on left (keeps x=340..740 clear)
  fillStrokeRect(ctx, 30, FLOOR_Y - 460, 260, 460, th.dark ? "#1e293b" : "#cbd5e1", th.stroke, 5, 6);
  fillStrokeRect(ctx, 16, FLOOR_Y - 486, 288, 36, "#dc2626", th.stroke, 4, 6);
  fillStrokeRect(ctx, 64, FLOOR_Y - 380, 190, 150, th.dark ? "#0f172a" : "#bae6fd", th.stroke, 4, 4);

  // Boom barrier post + red/white striped arm
  fillStrokeRect(ctx, 278, FLOOR_Y - 170, 44, 170, "#eab308", th.stroke, 4, 4);
  ctx.save();
  ctx.translate(300, FLOOR_Y - 140);
  ctx.rotate(-0.14);
  fillStrokeRect(ctx, 0, -14, 520, 28, "#f8fafc", th.stroke, 4, 4);
  for (let sx = 40; sx < 490; sx += 90) {
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(sx, -12, 42, 24);
  }
  ctx.restore();

  // Giant Rule Sign on right
  fillStrokeRect(ctx, 780, FLOOR_Y - 560, 22, 560, "#475569", th.stroke, 4);
  fillStrokeRect(ctx, 998, FLOOR_Y - 560, 22, 560, "#475569", th.stroke, 4);
  drawRuleSignBoard(ctx, th, 735, FLOOR_Y - 560, 315, 290, "กฎด่านตรวจเมือง", [
    "1. ห้ามลงจากรถหลัง 00:00",
    "2. ห้ามสบตาคนเฝ้าป้อม",
    "3. ปิดไฟหน้ารถก่อนผ่าน",
    "4. อย่าขานรับเสียงเรียก",
  ]);

  // Road lane dashes
  ctx.fillStyle = th.dark ? "#64748b" : "#facc15";
  for (let rx = 80; rx < CANVAS_W; rx += 180) {
    ctx.fillRect(rx, FLOOR_Y + 120, 95, 16);
  }
}

function drawHotelLobby(ctx, th) {
  drawIndoorRoomBase(
    ctx,
    th,
    th.dark ? "#1f1614" : "#f5e6d3",
    th.dark ? "#130d0c" : "#e7d2b8",
    th.dark ? "#2c1b18" : "#8b5a2b"
  );

  // Wood wainscoting panels
  fillStrokeRect(ctx, 0, FLOOR_Y - 260, CANVAS_W, 234, th.dark ? "#2b1d19" : "#a67c52", th.stroke, 4);

  // Warm/eerie chandelier top center
  fillStrokeRect(ctx, 526, 0, 28, 175, "#78350f", th.stroke, 4);
  fillStrokeRect(ctx, 410, 170, 260, 36, "#b45309", th.stroke, 4, 10);
  for (const cx of [430, 540, 650]) {
    ctx.fillStyle = th.dark ? "rgba(251, 191, 36, 0.25)" : "rgba(253, 224, 71, 0.4)";
    ctx.beginPath();
    ctx.arc(cx, 160, 42, 0, Math.PI * 2);
    ctx.fill();
    fillStrokeRect(ctx, cx - 10, 145, 20, 26, "#fef08a", th.stroke, 3, 6);
  }

  // Reception counter on left + key rack above
  fillStrokeRect(ctx, 36, FLOOR_Y - 580, 240, 250, th.dark ? "#1c1917" : "#78350f", th.stroke, 4, 6);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const kx = 58 + col * 52;
      const ky = FLOOR_Y - 552 + row * 68;
      fillStrokeRect(ctx, kx, ky, 34, 42, "#fbbf24", th.stroke, 2, 4);
    }
  }
  fillStrokeRect(ctx, 20, FLOOR_Y - 240, 300, 240, th.dark ? "#3f261b" : "#92400e", th.stroke, 5, 6);
  fillStrokeRect(ctx, 10, FLOOR_Y - 260, 320, 28, th.dark ? "#57534e" : "#fef3c7", th.stroke, 4, 4);

  // Built-in lobby door on right wall (never floating)
  drawBuiltinDoor(ctx, th, 790, FLOOR_Y - 510, 200, 510, th.dark ? "#3b1f16" : "#78350f");

  // Framed hotel rule notice next to door
  drawRuleSignBoard(ctx, th, 405, 420, 270, 265, "กฎเข้าพักโรงแรม", [
    "1. คืนกุญแจก่อน 23:59",
    "2. ห้ามเปิดประตูเมื่อเคาะ 3 ครั้ง",
    "3. ชั้น 4 ปิดปรับปรุงถาวร",
  ]);
}

function drawNightBusStop(ctx, th) {
  drawSkyAndGround(
    ctx,
    th,
    th.dark ? "#0f172a" : "#334155",
    "#040711",
    "#131d33"
  );

  // Distant dark cityscape silhouettes
  const rand = seededRand(th.seed + 77);
  ctx.fillStyle = "#0a1120";
  for (let bx = 0; bx < CANVAS_W; bx += 96) {
    const bh = 240 + rand() * 320;
    ctx.fillRect(bx, FLOOR_Y - bh, 88, bh);
  }

  // Bus shelter on left (x=40..360)
  fillStrokeRect(ctx, 40, FLOOR_Y - 470, 24, 470, "#475569", th.stroke, 4);
  fillStrokeRect(ctx, 340, FLOOR_Y - 470, 24, 470, "#475569", th.stroke, 4);
  fillStrokeRect(ctx, 24, FLOOR_Y - 500, 360, 38, "#1e293b", th.stroke, 5, 8);
  fillStrokeRect(ctx, 64, FLOOR_Y - 462, 276, 360, "rgba(148, 163, 184, 0.22)", th.stroke, 3);
  // Shelter bench
  fillStrokeRect(ctx, 84, FLOOR_Y - 125, 236, 26, "#b45309", th.stroke, 4, 4);
  fillStrokeRect(ctx, 102, FLOOR_Y - 99, 18, 99, "#334155", th.stroke, 3);
  fillStrokeRect(ctx, 282, FLOOR_Y - 99, 18, 99, "#334155", th.stroke, 3);

  // Flickering streetlamp + bus timetable post on right
  const flicker = Math.sin(th.t * 17) > -0.6 ? 1 : 0.2;
  fillStrokeRect(ctx, 890, FLOOR_Y - 680, 22, 680, "#334155", th.stroke, 4);
  fillStrokeRect(ctx, 800, FLOOR_Y - 680, 112, 22, "#334155", th.stroke, 4, 4);
  ctx.save();
  ctx.fillStyle = `rgba(254, 240, 138, ${0.24 * flicker})`;
  ctx.beginPath();
  ctx.moveTo(815, FLOOR_Y - 658);
  ctx.lineTo(670, FLOOR_Y);
  ctx.lineTo(960, FLOOR_Y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  fillStrokeRect(ctx, 795, FLOOR_Y - 662, 46, 22, `rgba(254, 240, 138, ${flicker})`, th.stroke, 3, 6);

  // Bus Stop sign + timetable
  fillStrokeRect(ctx, 745, FLOOR_Y - 460, 130, 90, "#1d4ed8", th.stroke, 4, 8);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 24px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("BUS STOP", 810, FLOOR_Y - 418);
  ctx.font = "600 18px Kanit, sans-serif";
  ctx.fillStyle = "#fde047";
  ctx.fillText("สายสุดท้าย 23:45", 810, FLOOR_Y - 388);
  ctx.textAlign = "left";
}

function drawSecurityRoom(ctx, th) {
  drawIndoorRoomBase(
    ctx,
    th,
    "#0f172a",
    "#1e293b",
    th.dark ? "#090d16" : "#334155"
  );

  // CCTV Monitor Wall (upper center-left, 4 screens)
  fillStrokeRect(ctx, 45, 320, 620, 400, "#111827", th.stroke, 5, 10);
  const cams = ["CAM-01 GATE", "CAM-02 LOBBY", "CAM-03 HALL", "CAM-04 LIFT"];
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const sx = 68 + col * 295;
    const sy = 344 + row * 184;
    fillStrokeRect(ctx, sx, sy, 275, 162, "#062c22", "#334155", 4, 6);
    // Scanlines
    ctx.strokeStyle = "rgba(52, 211, 153, 0.18)";
    ctx.lineWidth = 2;
    for (let ly = sy + 14; ly < sy + 154; ly += 16) {
      ctx.beginPath();
      ctx.moveTo(sx + 8, ly);
      ctx.lineTo(sx + 267, ly);
      ctx.stroke();
    }
    ctx.fillStyle = "#34d399";
    ctx.font = "700 18px monospace";
    ctx.fillText(cams[i], sx + 16, sy + 32);
    ctx.fillStyle = Math.sin(th.t * 4 + i) > 0 ? "#ef4444" : "#991b1b";
    ctx.beginPath();
    ctx.arc(sx + 248, sy + 26, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Control console on left (keeps center lane open)
  fillStrokeRect(ctx, 25, FLOOR_Y - 220, 300, 220, "#1e293b", th.stroke, 5, 6);
  fillStrokeRect(ctx, 45, FLOOR_Y - 245, 260, 32, "#475569", th.stroke, 4, 4);

  // Red emergency beacon on top wall
  const alarmGlow = 0.5 + 0.5 * Math.sin(th.t * 6);
  ctx.fillStyle = `rgba(239, 68, 68, ${0.22 * alarmGlow})`;
  ctx.beginPath();
  ctx.arc(870, 260, 75, 0, Math.PI * 2);
  ctx.fill();
  fillStrokeRect(ctx, 845, 236, 50, 44, "#dc2626", th.stroke, 4, 12);

  // Built-in security door on right
  drawBuiltinDoor(ctx, th, 770, FLOOR_Y - 510, 220, 510, "#475569", { porthole: true, handleSide: "left" });
}

// =========================================================================
// PACK B — "รู้รึเปล่าข้างในของกิน/ของใช้มีอะไร..." (Explainer)
// =========================================================================

function drawFoodFactory(ctx, th) {
  drawIndoorRoomBase(
    ctx,
    th,
    th.dark ? "#172536" : "#e2e8f0",
    th.dark ? "#0f172a" : "#cbd5e1",
    th.dark ? "#1e293b" : "#94a3b8"
  );

  // Tile grid lines on back wall
  ctx.strokeStyle = th.dark ? "rgba(148,163,184,0.12)" : "rgba(100,116,139,0.22)";
  ctx.lineWidth = 2;
  for (let gx = 0; gx <= CANVAS_W; gx += 135) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, FLOOR_Y);
    ctx.stroke();
  }

  // Overhead industrial lights
  for (const lx of [220, 540, 860]) {
    fillStrokeRect(ctx, lx - 80, 140, 160, 26, "#f8fafc", th.stroke, 4, 8);
  }

  // Stainless steel mixing vat on left
  fillStrokeRect(ctx, 34, FLOOR_Y - 540, 240, 420, "#94a3b8", th.stroke, 5, 24);
  fillStrokeRect(ctx, 20, FLOOR_Y - 565, 268, 42, "#64748b", th.stroke, 4, 10);
  fillStrokeRect(ctx, 74, FLOOR_Y - 120, 32, 120, "#475569", th.stroke, 4);
  fillStrokeRect(ctx, 202, FLOOR_Y - 120, 32, 120, "#475569", th.stroke, 4);

  // Conveyor belt across background (behind character standing lane)
  fillStrokeRect(ctx, 0, FLOOR_Y - 230, 740, 70, "#334155", th.stroke, 5);
  fillStrokeRect(ctx, 0, FLOOR_Y - 242, 740, 18, "#0f172a", th.stroke, 3);

  // Animated bottles/boxes moving smoothly on belt
  const shift = (th.t * 95) % 180;
  for (let bx = -90 + shift; bx < 700; bx += 180) {
    fillStrokeRect(ctx, bx, FLOOR_Y - 315, 44, 72, "#38bdf8", th.stroke, 3, 8);
    fillStrokeRect(ctx, bx + 10, FLOOR_Y - 332, 24, 18, "#ef4444", th.stroke, 3, 3);
  }

  // Built-in factory door on right
  drawBuiltinDoor(ctx, th, 780, FLOOR_Y - 500, 210, 500, "#64748b", { porthole: true, handleSide: "left" });
}

function drawScienceLab(ctx, th) {
  drawIndoorRoomBase(
    ctx,
    th,
    th.dark ? "#0b2230" : "#ecfeff",
    th.dark ? "#091822" : "#cffafe",
    th.dark ? "#132938" : "#cbd5e1"
  );

  // Overhead cleanroom light bar
  fillStrokeRect(ctx, 180, 120, 720, 30, "#ffffff", th.stroke, 4, 10);

  // Left lab bench with glassware & microscope
  fillStrokeRect(ctx, 24, FLOOR_Y - 250, 300, 250, th.dark ? "#1e293b" : "#e2e8f0", th.stroke, 5, 6);
  fillStrokeRect(ctx, 14, FLOOR_Y - 270, 320, 28, "#0f172a", th.stroke, 4, 4);
  // Beakers + glowing liquids
  fillStrokeRect(ctx, 56, FLOOR_Y - 365, 58, 95, "rgba(186, 230, 253, 0.55)", th.stroke, 3, 6);
  fillStrokeRect(ctx, 60, FLOOR_Y - 325, 50, 52, "#10b981", null, 0, 4);
  fillStrokeRect(ctx, 134, FLOOR_Y - 395, 48, 125, "rgba(186, 230, 253, 0.55)", th.stroke, 3, 6);
  fillStrokeRect(ctx, 138, FLOOR_Y - 340, 40, 67, "#f59e0b", null, 0, 4);
  // Microscope
  fillStrokeRect(ctx, 218, FLOOR_Y - 310, 72, 40, "#475569", th.stroke, 3, 4);
  fillStrokeRect(ctx, 246, FLOOR_Y - 420, 26, 115, "#64748b", th.stroke, 3, 6);

  // Wall analysis monitor (top right)
  fillStrokeRect(ctx, 410, 360, 290, 200, "#0f172a", th.stroke, 5, 10);
  ctx.strokeStyle = "#22d3ee";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let wx = 435; wx <= 675; wx += 20) {
    const wy = 460 + Math.sin((wx - 435) * 0.05 + th.t * 3) * 42;
    if (wx === 435) ctx.moveTo(wx, wy);
    else ctx.lineTo(wx, wy);
  }
  ctx.stroke();

  // Built-in lab door on right
  drawBuiltinDoor(ctx, th, 780, FLOOR_Y - 510, 200, 510, "#e2e8f0", { porthole: true, handleSide: "left" });
}

function drawSupermarketAisle(ctx, th) {
  drawIndoorRoomBase(
    ctx,
    th,
    th.dark ? "#111827" : "#f8fafc",
    th.dark ? "#1e293b" : "#e2e8f0",
    th.dark ? "#1e293b" : "#e2e8f0"
  );

  // Polished tile floor lines
  ctx.strokeStyle = th.dark ? "rgba(148,163,184,0.16)" : "rgba(100,116,139,0.2)";
  ctx.lineWidth = 3;
  for (let fx = 120; fx < CANVAS_W; fx += 180) {
    ctx.beginPath();
    ctx.moveTo(fx, FLOOR_Y);
    ctx.lineTo(fx, CANVAS_H);
    ctx.stroke();
  }

  // Hanging aisle sign (upper center)
  fillStrokeRect(ctx, 355, 0, 14, 190, "#475569", th.stroke, 3);
  fillStrokeRect(ctx, 711, 0, 14, 190, "#475569", th.stroke, 3);
  fillStrokeRect(ctx, 310, 180, 460, 110, "#1d4ed8", th.stroke, 5, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 32px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("AISLE 04 · SNACKS", 540, 248);
  ctx.textAlign = "left";

  // Built-in rear stockroom door (centered far back, out of foreground lane)
  drawBuiltinDoor(ctx, th, 440, FLOOR_Y - 470, 200, 470, "#475569", { porthole: true });

  // Stocked shelves on left & right edges (keep center x=340..740 open)
  const shelfColors = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#ec4899"];
  for (const sx of [20, 800]) {
    fillStrokeRect(ctx, sx, FLOOR_Y - 680, 260, 680, th.dark ? "#1e293b" : "#cbd5e1", th.stroke, 5, 6);
    for (let row = 0; row < 4; row++) {
      const sy = FLOOR_Y - 610 + row * 155;
      fillStrokeRect(ctx, sx + 8, sy + 95, 244, 18, "#475569", th.stroke, 3);
      for (let col = 0; col < 4; col++) {
        const colColor = shelfColors[(row + col) % shelfColors.length];
        fillStrokeRect(ctx, sx + 20 + col * 58, sy + 20, 44, 75, colColor, th.stroke, 3, 6);
      }
      // Yellow price tag strip
      ctx.fillStyle = "#facc15";
      ctx.fillRect(sx + 16, sy + 98, 228, 10);
    }
  }
}

function drawStreetFoodCart(ctx, th) {
  drawSkyAndGround(
    ctx,
    th,
    th.dark ? "#1c1917" : "#64748b",
    th.dark ? "#090d16" : "#f97316",
    th.dark ? "#1e293b" : "#fde68a"
  );

  // Distant shophouses silhouette
  ctx.fillStyle = th.dark ? "#111827" : "#475569";
  ctx.fillRect(0, FLOOR_Y - 460, 1080, 460);
  ctx.fillStyle = th.dark ? "#090d16" : "#334155";
  ctx.fillRect(0, FLOOR_Y - 300, 1080, 300);

  // Thai street food cart on left (x=30..360)
  fillStrokeRect(ctx, 40, FLOOR_Y - 640, 310, 65, "#dc2626", th.stroke, 5, 8);
  ctx.fillStyle = "#fef08a";
  ctx.font = "700 28px Kanit, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ก๋วยเตี๋ยว · ลูกชิ้น", 195, FLOOR_Y - 597);
  ctx.textAlign = "left";

  // Cart poles & glass cabinet
  fillStrokeRect(ctx, 48, FLOOR_Y - 575, 16, 305, "#94a3b8", th.stroke, 3);
  fillStrokeRect(ctx, 326, FLOOR_Y - 575, 16, 305, "#94a3b8", th.stroke, 3);
  fillStrokeRect(ctx, 64, FLOOR_Y - 455, 262, 185, "rgba(224, 242, 254, 0.52)", th.stroke, 4, 6);
  // Stainless cart base + wheels
  fillStrokeRect(ctx, 32, FLOOR_Y - 270, 326, 210, "#cbd5e1", th.stroke, 5, 6);
  for (const wx of [90, 298]) {
    ctx.fillStyle = "#1c1917";
    ctx.beginPath();
    ctx.arc(wx, FLOOR_Y - 35, 35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = th.stroke;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Rising broth steam wisps
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  for (let s = 0; s < 3; s++) {
    const sx = 120 + s * 60;
    const bob = Math.sin(th.t * 3 + s) * 14;
    ctx.beginPath();
    ctx.moveTo(sx, FLOOR_Y - 460);
    ctx.quadraticCurveTo(sx + bob, FLOOR_Y - 510, sx - bob * 0.5, FLOOR_Y - 555);
    ctx.stroke();
  }

  // Folding metal table & stools on right
  fillStrokeRect(ctx, 770, FLOOR_Y - 190, 250, 24, "#cbd5e1", th.stroke, 4, 4);
  fillStrokeRect(ctx, 792, FLOOR_Y - 166, 16, 166, "#64748b", th.stroke, 3);
  fillStrokeRect(ctx, 982, FLOOR_Y - 166, 16, 166, "#64748b", th.stroke, 3);
  fillStrokeRect(ctx, 845, FLOOR_Y - 240, 36, 50, "#ef4444", th.stroke, 3, 4);
}

function drawMicroscopeView(ctx, th) {
  // Radial microscopic field across full 9:16 canvas
  const bg = ctx.createRadialGradient(540, 820, 80, 540, 820, 960);
  if (th.dark) {
    bg.addColorStop(0, "#0f3d4c");
    bg.addColorStop(0.65, "#071e2b");
    bg.addColorStop(1, "#02060d");
  } else {
    bg.addColorStop(0, "#cffafe");
    bg.addColorStop(0.65, "#67e8f9");
    bg.addColorStop(1, "#0e7490");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Floating translucent cells & micro-particles (avoid heavy clutter in subtitle lane y > 1580)
  const rand = seededRand(th.seed + 303);
  for (let i = 0; i < 22; i++) {
    const bx = 90 + rand() * 900;
    const by = 140 + rand() * 1260;
    const rad = 22 + rand() * 68;
    const driftX = Math.sin(th.t * 1.1 + i) * 14;
    const driftY = Math.cos(th.t * 0.9 + i * 0.7) * 14;
    const cx = bx + driftX;
    const cy = by + driftY;

    ctx.save();
    ctx.fillStyle = i % 3 === 0
      ? "rgba(250, 204, 21, 0.22)"
      : i % 2 === 0
        ? "rgba(52, 211, 153, 0.22)"
        : "rgba(56, 189, 248, 0.24)";
    ctx.strokeStyle = th.dark ? "rgba(165, 243, 252, 0.5)" : "rgba(14, 116, 144, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cell nucleus
    ctx.fillStyle = th.dark ? "rgba(255,255,255,0.28)" : "rgba(15, 23, 42, 0.2)";
    ctx.beginPath();
    ctx.arc(cx + rad * 0.18, cy - rad * 0.14, rad * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Microscope optical reticle ring & 10 um scale bar
  ctx.strokeStyle = th.dark ? "rgba(103, 232, 249, 0.35)" : "rgba(15, 23, 42, 0.28)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(540, 820, 440, 0, Math.PI * 2);
  ctx.stroke();

  // Scale bar top-right
  fillStrokeRect(ctx, 810, 130, 180, 10, "#ffffff", th.stroke, 2);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 24px monospace";
  ctx.textAlign = "right";
  ctx.fillText("10 µm · 400x", 990, 115);
  ctx.textAlign = "left";
}

const STORYPACK_HANDLERS = Object.freeze({
  checkpoint_gate: drawCheckpointGate,
  hotel_lobby: drawHotelLobby,
  night_bus_stop: drawNightBusStop,
  security_room: drawSecurityRoom,
  food_factory: drawFoodFactory,
  science_lab: drawScienceLab,
  supermarket_aisle: drawSupermarketAisle,
  street_food_cart: drawStreetFoodCart,
  microscope_view: drawMicroscopeView,
});

export function drawStoryPackScene2D(ctx, sceneName, opts = {}) {
  const fn = STORYPACK_HANDLERS[sceneName];
  if (!fn) return false;
  const th = buildTheme(opts);
  ctx.save();
  try {
    fn(ctx, th);
  } finally {
    ctx.restore();
  }
  return true;
}
