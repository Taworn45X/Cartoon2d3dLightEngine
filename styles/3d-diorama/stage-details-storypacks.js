/**
 * Story-Pack CanvasTexture signage & dense 3D set-dressing for all 9 story-pack stages.
 * Keeps center acting lane (x = -1.6..1.6, z = -0.5..1.6) unobstructed while enriching
 * flanking walls, ceilings, floors, and backgrounds with grounded props & signage.
 */

function stdMat(THREE, color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.65,
    metalness: opts.metalness ?? 0.08,
    ...(opts.emissive !== undefined
      ? { emissive: opts.emissive, emissiveIntensity: opts.emissiveIntensity ?? 0.75 }
      : {}),
  });
}

function addBox(THREE, g, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

function addCyl(THREE, g, rt, rb, h, mat, x, y, z, seg = 14, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

function addCone(THREE, g, x, z) {
  const orange = stdMat(THREE, 0xf97316, { roughness: 0.45 });
  const base = stdMat(THREE, 0x1f2937, { roughness: 0.8 });
  const stripe = stdMat(THREE, 0xf8fafc, { roughness: 0.4 });
  addBox(THREE, g, 0.34, 0.04, 0.34, base, x, 0.02, z);
  addCyl(THREE, g, 0.04, 0.14, 0.48, orange, x, 0.26, z, 12);
  addCyl(THREE, g, 0.085, 0.105, 0.1, stripe, x, 0.24, z, 12);
}

function addSignPlane(THREE, g, tex, w, h, x, y, z, { ry = 0, rz = 0, emissive = false, name = null } = {}) {
  if (!tex) return null;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.55,
    ...(emissive ? { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.65 } : {}),
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  plane.position.set(x, y, z);
  plane.rotation.y = ry;
  plane.rotation.z = rz;
  if (name) plane.name = name;
  g.add(plane);
  return plane;
}

function frameText(ctx, w, h, bg, border, lw = 10) {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = lw;
  ctx.strokeRect(lw, lw, w - lw * 2, h - lw * 2);
}

function drawLines(ctx, lines, x, y0, step, font, color, align = "left") {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  lines.forEach((line, i) => ctx.fillText(line, x, y0 + i * step));
}

function decorateCheckpoint(THREE, g, { makeSignTexture }) {
  const tex = makeSignTexture(THREE, "sp-checkpoint-rules", 768, 368, (ctx, w, h) => {
    frameText(ctx, w, h, "#7f1d1d", "#fde047", 12);
    drawLines(ctx, ["กฎเหล็กของเมืองนี้"], w / 2, 70, 0, "bold 54px sans-serif", "#fde047", "center");
    drawLines(ctx, [
      "1. ห้ามเข้าเมืองหลังเที่ยงคืน",
      "2. ห้ามตอบ ถ้ามีคนเรียกชื่อจากด้านหลัง",
      "3. ห้ามถ่ายรูปป้อมยาม",
      "4. ถ้าไม้กั้นยกเอง... ห้ามขับผ่าน",
    ], 48, 140, 54, "bold 34px sans-serif", "#fef2f2");
  });
  addSignPlane(THREE, g, tex, 4.6, 2.2, 0, 4.15, -6.07, { name: "storypack-rules-billboard-face" });
  const booth = makeSignTexture(THREE, "sp-checkpoint-booth", 256, 96, (ctx, w, h) => {
    frameText(ctx, w, h, "#1e3a8a", "#f8fafc", 6);
    drawLines(ctx, ["ด่านตรวจ CHECKPOINT"], w / 2, 60, 0, "bold 26px sans-serif", "#f8fafc", "center");
  });
  addSignPlane(THREE, g, booth, 1.6, 0.6, -3.95, 2.25, -1.03);
  const stop = makeSignTexture(THREE, "sp-checkpoint-stop", 192, 192, (ctx, w, h) => {
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
    ctx.fill();
    drawLines(ctx, ["หยุด"], w / 2, h / 2 + 22, 0, "bold 64px sans-serif", "#ffffff", "center");
  });
  addSignPlane(THREE, g, stop, 0.6, 0.6, 3.05, 1.8, -2.13);

  // Set-dressing: traffic cones, concrete jersey barriers, floodlight mast, security cam, crates
  for (const [cx, cz] of [[-2.05, -0.75], [-1.35, -1.4], [1.45, -1.4], [2.15, -0.75]]) {
    addCone(THREE, g, cx, cz);
  }
  const concrete = stdMat(THREE, 0x94a3b8, { roughness: 0.9 });
  const yellow = stdMat(THREE, 0xfacc15, { roughness: 0.5 });
  const darkMetal = stdMat(THREE, 0x334155, { roughness: 0.45, metalness: 0.6 });
  for (const bx of [-2.45, 2.45]) {
    addBox(THREE, g, 1.15, 0.62, 0.42, concrete, bx, 0.31, -2.55, 0, bx < 0 ? 0.18 : -0.18, 0);
    addBox(THREE, g, 1.16, 0.1, 0.44, yellow, bx, 0.54, -2.55, 0, bx < 0 ? 0.18 : -0.18, 0);
  }
  // Security camera pole & crate stack beside booth
  addCyl(THREE, g, 0.05, 0.06, 3.1, darkMetal, -2.4, 1.55, -2.9);
  addBox(THREE, g, 0.18, 0.14, 0.34, stdMat(THREE, 0xf8fafc), -2.35, 3.05, -2.8, 0.25, 0.35, 0);
  addBox(THREE, g, 0.52, 0.46, 0.52, stdMat(THREE, 0x78350f), -2.4, 0.23, -1.8);
  addBox(THREE, g, 0.42, 0.38, 0.42, stdMat(THREE, 0x92400e), -2.35, 0.65, -1.82, 0, 0.22, 0);
  // Road center reflective studs
  for (const rz of [-3.2, -1.8, 1.8]) {
    addBox(THREE, g, 0.14, 0.03, 0.14, stdMat(THREE, 0xfef08a, { emissive: 0xfacc15, emissiveIntensity: 0.6 }), 0, 0.015, rz);
  }
}

function decorateHotel(THREE, g, { makeSignTexture, addPottedPlant }) {
  const rules = makeSignTexture(THREE, "sp-hotel-rules", 384, 480, (ctx, w, h) => {
    frameText(ctx, w, h, "#fef3c7", "#78350f", 10);
    drawLines(ctx, ["ระเบียบการเข้าพัก"], w / 2, 62, 0, "bold 34px serif", "#78350f", "center");
    drawLines(ctx, [
      "• ห้ามเปิดประตูหลังตี 2",
      "• ห้องหมายเลข 4 ไม่มีอยู่จริง",
      "• ได้ยินเสียงเคาะ 3 ครั้ง",
      "   ให้ปิดไฟทันที",
      "• ห้ามคืนกุญแจกับพนักงาน",
      "   ที่ไม่มีป้ายชื่อ",
    ], 28, 130, 52, "24px serif", "#292524");
  });
  addSignPlane(THREE, g, rules, 1.12, 1.42, -2.6, 2.25, -3.59, { name: "storypack-hotel-rules-face" });
  const logo = makeSignTexture(THREE, "sp-hotel-logo", 512, 128, (ctx, w, h) => {
    ctx.fillStyle = "#1c1108";
    ctx.fillRect(0, 0, w, h);
    drawLines(ctx, ["HOTEL MIDNIGHT"], w / 2, 84, 0, "bold 58px serif", "#e8c547", "center");
  });
  addSignPlane(THREE, g, logo, 2.4, 0.6, 0, 3.4, -3.6, { emissive: true });
  for (const sx of [-4.3, 4.3]) {
    const num = makeSignTexture(THREE, `sp-hotel-room-${sx}`, 128, 48, (ctx, w, h) => {
      ctx.fillStyle = "#c9a227";
      ctx.fillRect(0, 0, w, h);
      drawLines(ctx, [sx < 0 ? "103" : "104"], w / 2, 38, 0, "bold 34px serif", "#1c1108", "center");
    });
    addSignPlane(THREE, g, num, 0.4, 0.15, sx, 2.62, -3.58);
  }
  if (addPottedPlant) {
    addPottedPlant(THREE, g, 2.2, 0, -2.6, 1.2);
    addPottedPlant(THREE, g, -2.2, 0, -2.6, 1.15);
  }

  // Set-dressing: brass service bell + ledger on reception counter, luggage cart + suitcases, stanchions, wall sconces
  const brass = stdMat(THREE, 0xd4af37, { roughness: 0.25, metalness: 0.85 });
  const leather = stdMat(THREE, 0x7c2d12, { roughness: 0.5 });
  const velvet = stdMat(THREE, 0x991b1b, { roughness: 0.85 });
  // Service bell & guestbook on counter
  addCyl(THREE, g, 0.07, 0.09, 0.08, brass, 0.45, 1.14, -1.85, 14);
  addBox(THREE, g, 0.36, 0.05, 0.26, stdMat(THREE, 0x1e293b), -0.35, 1.13, -1.85, 0, 0.15, 0);
  // Brass luggage trolley + suitcases on right flank
  addBox(THREE, g, 0.95, 0.08, 0.58, brass, 2.25, 0.14, -1.55);
  addCyl(THREE, g, 0.025, 0.025, 1.4, brass, 1.82, 0.84, -1.55);
  addCyl(THREE, g, 0.025, 0.025, 1.4, brass, 2.68, 0.84, -1.55);
  addBox(THREE, g, 0.9, 0.05, 0.05, brass, 2.25, 1.54, -1.55);
  addBox(THREE, g, 0.56, 0.42, 0.34, leather, 2.15, 0.39, -1.55, 0, 0.12, 0);
  addBox(THREE, g, 0.46, 0.34, 0.3, stdMat(THREE, 0x1e3a8a), 2.38, 0.76, -1.58, 0, -0.15, 0);
  // Velvet stanchion posts on left flank
  for (const sz of [-1.4, -0.2]) {
    addCyl(THREE, g, 0.14, 0.16, 0.05, brass, -2.05, 0.025, sz, 14);
    addCyl(THREE, g, 0.03, 0.03, 0.86, brass, -2.05, 0.45, sz, 10);
  }
  addCyl(THREE, g, 0.02, 0.02, 1.2, velvet, -2.05, 0.78, -0.8, 8, Math.PI / 2, 0, 0);
  // Wall sconces flanking logo
  for (const wx of [-1.6, 1.6]) {
    addBox(THREE, g, 0.14, 0.28, 0.12, brass, wx, 2.55, -3.56);
    addBox(THREE, g, 0.16, 0.2, 0.14, stdMat(THREE, 0xfef3c7, { emissive: 0xfbbf24, emissiveIntensity: 0.9 }), wx, 2.74, -3.53);
  }
}

function decorateBusStop(THREE, g, { makeSignTexture }) {
  const tt = makeSignTexture(THREE, "sp-bus-timetable", 256, 360, (ctx, w, h) => {
    frameText(ctx, w, h, "#0f172a", "#38bdf8", 6);
    drawLines(ctx, ["ตารางเดินรถ"], w / 2, 46, 0, "bold 28px sans-serif", "#7dd3fc", "center");
    drawLines(ctx, ["สาย 13   22:10", "สาย 13   23:40", "สาย 13   00:00 ?", "สาย ??   03:33"], 24, 104, 52, "24px monospace", "#e2e8f0");
    drawLines(ctx, ["ห้ามขึ้นรถที่ไม่มีคนขับ"], w / 2, 330, 0, "bold 18px sans-serif", "#f87171", "center");
  });
  addSignPlane(THREE, g, tt, 0.8, 1.13, 3.75, 1.45, -2.79, { emissive: true, name: "storypack-bus-timetable-face" });
  const disc = makeSignTexture(THREE, "sp-bus-disc", 160, 160, (ctx, w, h) => {
    ctx.fillStyle = "#1d4ed8";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    drawLines(ctx, ["BUS", "ป้ายรถเมล์"], w / 2, 70, 34, "bold 28px sans-serif", "#ffffff", "center");
  });
  addSignPlane(THREE, g, disc, 0.6, 0.6, -1.95, 2.85, -3.15);

  // Set-dressing: green street trash bin, tactile yellow curb tiles, traffic bollard, poster inside shelter, utility box
  const steel = stdMat(THREE, 0x475569, { roughness: 0.45, metalness: 0.55 });
  const binGreen = stdMat(THREE, 0x15803d, { roughness: 0.6 });
  addCyl(THREE, g, 0.24, 0.2, 0.72, binGreen, -2.35, 0.36, -2.15, 14);
  addCyl(THREE, g, 0.26, 0.25, 0.08, stdMat(THREE, 0x166534), -2.35, 0.74, -2.15, 14);
  // Roadside yellow-black bollards & tactile strips
  for (const bx of [-2.4, -1.5, 1.5, 2.4]) {
    addCyl(THREE, g, 0.06, 0.06, 0.76, stdMat(THREE, 0xfacc15), bx, 0.38, -0.65, 12);
    addCyl(THREE, g, 0.064, 0.064, 0.14, stdMat(THREE, 0x111827), bx, 0.55, -0.65, 12);
  }
  const poster = makeSignTexture(THREE, "sp-bus-poster", 192, 256, (ctx, w, h) => {
    frameText(ctx, w, h, "#1e293b", "#f87171", 8);
    drawLines(ctx, ["ประกาศคนหาย", "พบเห็นครั้งสุดท้าย", "ที่ป้ายรถเมล์นี้"], w / 2, 68, 42, "bold 22px sans-serif", "#fef2f2", "center");
    drawLines(ctx, ["00:00 น."], w / 2, 215, 0, "bold 28px monospace", "#facc15", "center");
  });
  addSignPlane(THREE, g, poster, 0.65, 0.88, 1.9, 1.45, -2.85, { emissive: true });
  // Transformer utility box + conduit on left flank
  addBox(THREE, g, 0.55, 1.05, 0.42, steel, -2.6, 0.525, -2.95);
  addBox(THREE, g, 0.12, 0.12, 0.04, stdMat(THREE, 0xef4444, { emissive: 0xef4444, emissiveIntensity: 1.0 }), -2.45, 0.82, -2.72);
}

function decorateSecurity(THREE, g, { makeSignTexture }) {
  const feeds = ["CAM 01 ล็อบบี้", "CAM 02 ลานจอด", "CAM 03 ลิฟต์", "CAM 04 ชั้น 4", "CAM 05 บันได", "CAM 06 ประตูหลัง", "CAM 07 ทางเดิน", "CAM 08 ห้องเก็บของ", "CAM 09 ดาดฟ้า", "CAM 10 ???", "CAM 11 ห้องนี้", "CAM 12 NO SIGNAL"];
  feeds.forEach((label, i) => {
    const r = Math.floor(i / 4);
    const c = i % 4;
    const tex = makeSignTexture(THREE, `sp-cctv-${i}`, 256, 180, (ctx, w, h) => {
      const noSignal = label.includes("NO SIGNAL");
      ctx.fillStyle = noSignal ? "#1e293b" : "#0b1f17";
      ctx.fillRect(0, 0, w, h);
      if (!noSignal) {
        ctx.strokeStyle = "rgba(134, 239, 172, 0.35)";
        ctx.lineWidth = 2;
        ctx.strokeRect(40, 50, w - 80, h - 80);
        ctx.beginPath();
        ctx.moveTo(40, h - 30);
        ctx.lineTo(w / 2, 70);
        ctx.lineTo(w - 40, h - 30);
        ctx.stroke();
        if (i === 9 || i === 10) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
          ctx.beginPath();
          ctx.ellipse(w / 2, h / 2 + 10, 14, 36, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        for (let y = 0; y < h; y += 6) {
          ctx.fillStyle = `rgba(226,232,240,${0.05 + ((y * 7) % 11) / 60})`;
          ctx.fillRect(0, y, w, 3);
        }
      }
      drawLines(ctx, [label], 10, 24, 0, "bold 18px monospace", "#86efac");
      drawLines(ctx, ["● REC 03:1" + (i % 10)], w - 10, h - 10, 0, "16px monospace", "#f87171", "right");
    });
    addSignPlane(THREE, g, tex, 0.96, 0.66, -1.62 + c * 1.08, 1.72 + (2 - r) * 0.8, -3.47, { emissive: true });
  });
  const duty = makeSignTexture(THREE, "sp-duty-rules", 384, 288, (ctx, w, h) => {
    frameText(ctx, w, h, "#fef9c3", "#854d0e", 8);
    drawLines(ctx, ["กฎเวรยามกะดึก"], w / 2, 50, 0, "bold 32px sans-serif", "#991b1b", "center");
    drawLines(ctx, ["1. เดินตรวจทุก 1 ชม.", "2. ห้ามมองจอ CAM 10 เกิน 5 วิ", "3. ถ้าเห็นตัวเองในจอ ห้ามหันหลัง", "4. ห้ามเปิดประตูให้ รปภ. กะเช้า"], 24, 100, 44, "22px sans-serif", "#1c1917");
  });
  addSignPlane(THREE, g, duty, 1.4, 1.02, -4.0, 2.05, -3.6, { name: "storypack-duty-rules-face" });

  // Set-dressing: DVR server rack with LEDs on left, metal filing cabinet on right, desk mug/radio, overhead cable tray
  const rackMat = stdMat(THREE, 0x0f172a, { roughness: 0.4, metalness: 0.5 });
  const cabMat = stdMat(THREE, 0x475569, { roughness: 0.45, metalness: 0.4 });
  addBox(THREE, g, 0.72, 2.05, 0.62, rackMat, -2.45, 1.025, -2.55);
  for (let u = 0; u < 5; u++) {
    addBox(THREE, g, 0.62, 0.14, 0.04, stdMat(THREE, 0x1e293b), -2.45, 0.45 + u * 0.34, -2.23);
    addBox(THREE, g, 0.05, 0.04, 0.05, stdMat(THREE, u % 2 === 0 ? 0x22c55e : 0xef4444, { emissive: u % 2 === 0 ? 0x22c55e : 0xef4444, emissiveIntensity: 1.2 }), -2.65, 0.45 + u * 0.34, -2.21);
  }
  addBox(THREE, g, 0.65, 1.45, 0.56, cabMat, 2.45, 0.725, -2.6);
  for (let d = 0; d < 3; d++) {
    addBox(THREE, g, 0.54, 0.34, 0.04, stdMat(THREE, 0x64748b), 2.45, 0.32 + d * 0.42, -2.31);
  }
  // Coffee mug + walkie-talkie on security desk + ceiling conduit
  addCyl(THREE, g, 0.05, 0.045, 0.11, stdMat(THREE, 0xfef3c7), 1.05, 0.85, -2.1, 10);
  addBox(THREE, g, 0.07, 0.16, 0.05, stdMat(THREE, 0x111827), -1.05, 0.87, -2.15);
  addBox(THREE, g, 5.8, 0.1, 0.28, cabMat, 0, 3.8, -3.25);
}

function decorateFactory(THREE, g, { makeSignTexture }) {
  const sign = makeSignTexture(THREE, "sp-factory-sign", 640, 150, (ctx, w, h) => {
    frameText(ctx, w, h, "#0f172a", "#22c55e", 6);
    drawLines(ctx, ["LINE 3 • บรรจุเครื่องดื่ม"], w / 2, 64, 0, "bold 40px sans-serif", "#f8fafc", "center");
    drawLines(ctx, ["ผลิตวันนี้: 48,250 ขวด   |   QC: ผ่าน"], w / 2, 118, 0, "26px monospace", "#86efac", "center");
  });
  addSignPlane(THREE, g, sign, 2.9, 0.66, 1.6, 3.6, -3.6, { emissive: true, name: "storypack-factory-sign-face" });
  const safety = makeSignTexture(THREE, "sp-factory-safety", 256, 256, (ctx, w, h) => {
    frameText(ctx, w, h, "#facc15", "#111827", 10);
    drawLines(ctx, ["สวมหมวก", "คลุมผม", "ล้างมือ"], w / 2, 82, 60, "bold 40px sans-serif", "#111827", "center");
  });
  addSignPlane(THREE, g, safety, 0.8, 0.8, -4.2, 2.6, -3.62);

  // Set-dressing: industrial overhead pipes with valves, pallet + blue ingredient crates on right, safety yellow floor strips, E-stop pedestal
  const pipeSteel = stdMat(THREE, 0x94a3b8, { roughness: 0.3, metalness: 0.75 });
  const pipeYellow = stdMat(THREE, 0xeab308, { roughness: 0.4, metalness: 0.35 });
  const crateBlue = stdMat(THREE, 0x2563eb, { roughness: 0.55 });
  const wood = stdMat(THREE, 0xa16207, { roughness: 0.85 });
  addCyl(THREE, g, 0.09, 0.09, 8.6, pipeSteel, 0, 3.15, -3.48, 12, 0, 0, Math.PI / 2);
  addCyl(THREE, g, 0.065, 0.065, 8.6, pipeYellow, 0, 2.88, -3.5, 12, 0, 0, Math.PI / 2);
  // Valve wheels along pipe
  for (const vx of [-2.0, 0.4, 2.2]) {
    addCyl(THREE, g, 0.14, 0.14, 0.04, stdMat(THREE, 0xdc2626), vx, 2.88, -3.4, 12, Math.PI / 2, 0, 0);
  }
  // Wooden pallet + stacked blue crates on right flank
  addBox(THREE, g, 1.15, 0.12, 0.95, wood, 2.35, 0.06, -1.9);
  addBox(THREE, g, 0.5, 0.36, 0.42, crateBlue, 2.1, 0.3, -1.9);
  addBox(THREE, g, 0.5, 0.36, 0.42, crateBlue, 2.62, 0.3, -1.9);
  addBox(THREE, g, 0.5, 0.36, 0.42, stdMat(THREE, 0x0284c7), 2.35, 0.66, -1.92, 0, 0.1, 0);
  // Yellow safety floor warning strips & E-stop bollard
  addBox(THREE, g, 7.6, 0.015, 0.12, pipeYellow, 0, 0.008, -1.25);
  addCyl(THREE, g, 0.05, 0.06, 1.05, pipeYellow, -2.1, 0.525, -1.35, 10);
  addBox(THREE, g, 0.18, 0.18, 0.16, stdMat(THREE, 0xdc2626), -2.1, 1.08, -1.35);
}

function decorateLab(THREE, g, { makeSignTexture }) {
  const mon = makeSignTexture(THREE, "sp-lab-analysis", 384, 240, (ctx, w, h) => {
    ctx.fillStyle = "#082f49";
    ctx.fillRect(0, 0, w, h);
    drawLines(ctx, ["ผลวิเคราะห์ตัวอย่าง #A-17"], 16, 32, 0, "bold 22px sans-serif", "#67e8f9");
    const bars = [["น้ำตาล", 0.82, "#f472b6"], ["โซเดียม", 0.55, "#facc15"], ["ไขมัน", 0.38, "#fb923c"], ["สารกันบูด", 0.22, "#a3e635"]];
    bars.forEach(([label, v, color], i) => {
      const y = 62 + i * 42;
      drawLines(ctx, [label], 16, y + 20, 0, "18px sans-serif", "#e0f2fe");
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(130, y + 4, 220, 22);
      ctx.fillStyle = color;
      ctx.fillRect(130, y + 4, 220 * v, 22);
    });
  });
  addSignPlane(THREE, g, mon, 1.04, 0.64, 2.1, 1.75, -2.75, { emissive: true, name: "storypack-analysis-monitor-face" });
  const hazard = makeSignTexture(THREE, "sp-lab-hazard", 192, 192, (ctx, w, h) => {
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 4);
    drawLines(ctx, ["!"], 0, 40, 0, "bold 120px sans-serif", "#111827", "center");
    ctx.restore();
  });
  addSignPlane(THREE, g, hazard, 0.44, 0.44, 3.0, 2.0, -3.6, { ry: 0, rz: Math.PI / 4 });
  const door = makeSignTexture(THREE, "sp-lab-door", 256, 80, (ctx, w, h) => {
    frameText(ctx, w, h, "#0e7490", "#e0f2fe", 4);
    drawLines(ctx, ["LAB • ห้องปฏิบัติการ"], w / 2, 52, 0, "bold 24px sans-serif", "#ffffff", "center");
  });
  addSignPlane(THREE, g, door, 1.0, 0.3, 4.3, 2.6, -3.6);

  // Set-dressing: chemical safety wall chart, biohazard drum, rolling steel instrument cart, ceiling ventilation duct, floor safety mat
  const chart = makeSignTexture(THREE, "sp-lab-chart", 320, 220, (ctx, w, h) => {
    frameText(ctx, w, h, "#f8fafc", "#0284c7", 8);
    drawLines(ctx, ["ตารางธาตุ & สารเจือปน"], w / 2, 42, 0, "bold 22px sans-serif", "#0f172a", "center");
    const cols = ["#38bdf8", "#34d399", "#fbbf24", "#f472b6", "#a78bfa", "#fb7185"];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        ctx.fillStyle = cols[(r + c) % cols.length];
        ctx.fillRect(28 + c * 44, 68 + r * 42, 36, 32);
      }
    }
  });
  addSignPlane(THREE, g, chart, 1.35, 0.92, -2.55, 2.05, -3.59);
  const steel = stdMat(THREE, 0xcbd5e1, { roughness: 0.3, metalness: 0.7 });
  // Overhead cleanroom duct
  addBox(THREE, g, 7.2, 0.34, 0.48, steel, 0, 4.1, -3.1);
  // Biohazard yellow waste drum on left
  addCyl(THREE, g, 0.24, 0.22, 0.72, stdMat(THREE, 0xfacc15), -2.35, 0.36, -1.75, 14);
  addCyl(THREE, g, 0.25, 0.25, 0.08, stdMat(THREE, 0xdc2626), -2.35, 0.74, -1.75, 14);
  // Rolling metal lab cart on right
  addBox(THREE, g, 0.78, 0.05, 0.52, steel, 2.25, 0.84, -1.55);
  addBox(THREE, g, 0.78, 0.04, 0.52, steel, 2.25, 0.34, -1.55);
  for (const [lx, lz] of [[-0.34, -0.22], [0.34, -0.22], [-0.34, 0.22], [0.34, 0.22]]) {
    addCyl(THREE, g, 0.025, 0.025, 0.84, steel, 2.25 + lx, 0.42, -1.55 + lz, 8);
  }
  addCyl(THREE, g, 0.06, 0.06, 0.2, stdMat(THREE, 0x22d3ee, { emissive: 0x06b6d4, emissiveIntensity: 0.5 }), 2.15, 0.96, -1.55, 10);
  addCyl(THREE, g, 0.05, 0.05, 0.16, stdMat(THREE, 0xf472b6, { emissive: 0xec4899, emissiveIntensity: 0.5 }), 2.38, 0.94, -1.52, 10);
}

function decorateSupermarket(THREE, g, { makeSignTexture }) {
  const priceTex = makeSignTexture(THREE, "sp-price-strip", 1024, 64, (ctx, w, h) => {
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(0, 0, w, h);
    const prices = ["฿19", "฿25", "฿12", "฿39", "฿59", "฿7", "฿45", "฿29"];
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 3 === 0 ? "#dc2626" : "#111827";
      ctx.font = "bold 40px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(prices[i], 64 + i * 128, 46);
    }
  });
  if (priceTex) {
    if (priceTex.wrapS !== undefined && THREE.RepeatWrapping !== undefined) {
      priceTex.wrapS = THREE.RepeatWrapping;
      priceTex.repeat.set(6, 1);
    }
    for (const side of [-1, 1]) {
      for (const sy of [0.62, 1.12, 1.62]) {
        addSignPlane(THREE, g, priceTex, 22, 0.07, side * (3.05 - 0.5), sy - 0.02, -6.5, { ry: side < 0 ? Math.PI / 2 : -Math.PI / 2 });
      }
    }
  }
  [-2.0, -10.0].forEach((z, i) => {
    const aisle = makeSignTexture(THREE, `sp-aisle-${i}`, 320, 120, (ctx, w, h) => {
      frameText(ctx, w, h, "#1d4ed8", "#ffffff", 6);
      drawLines(ctx, [i === 0 ? "ช่อง 5 ขนม • เครื่องดื่ม" : "ช่อง 6 อาหารแห้ง"], w / 2, 72, 0, "bold 26px sans-serif", "#ffffff", "center");
    });
    addSignPlane(THREE, g, aisle, 1.55, 0.56, 0, 4.9, z + 0.03);
  });
  const staff = makeSignTexture(THREE, "sp-staff-only", 320, 96, (ctx, w, h) => {
    frameText(ctx, w, h, "#991b1b", "#ffffff", 6);
    drawLines(ctx, ["STAFF ONLY • เฉพาะพนักงาน"], w / 2, 60, 0, "bold 24px sans-serif", "#ffffff", "center");
  });
  addSignPlane(THREE, g, staff, 1.4, 0.42, 0, 2.75, -18.9);

  // Set-dressing: promo end-cap snack display stacks on flanks, yellow wet-floor A-frame sign, overhead promo tag
  const redBox = stdMat(THREE, 0xdc2626);
  const goldBox = stdMat(THREE, 0xfacc15);
  const blueBox = stdMat(THREE, 0x2563eb);
  addBox(THREE, g, 0.68, 0.45, 0.54, redBox, -1.78, 0.225, -2.5);
  addBox(THREE, g, 0.58, 0.42, 0.46, goldBox, -1.78, 0.66, -2.5, 0, 0.08, 0);
  addBox(THREE, g, 0.48, 0.36, 0.4, blueBox, -1.78, 1.05, -2.5, 0, -0.1, 0);
  // Wet-floor yellow A-frame caution sign on left foreground flank
  addBox(THREE, g, 0.34, 0.58, 0.05, goldBox, -1.45, 0.28, -0.95, -0.22, 0.35, 0);
  addBox(THREE, g, 0.34, 0.58, 0.05, goldBox, -1.53, 0.28, -1.13, 0.22, 0.35, 0);
  const promo = makeSignTexture(THREE, "sp-mart-promo", 256, 128, (ctx, w, h) => {
    frameText(ctx, w, h, "#dc2626", "#fef08a", 8);
    drawLines(ctx, ["SALE 1 แถม 1"], w / 2, 80, 0, "bold 36px sans-serif", "#fef08a", "center");
  });
  addSignPlane(THREE, g, promo, 1.15, 0.54, 0, 3.85, -3.5);
}

function decorateStreetFood(THREE, g, { makeSignTexture }) {
  const neon = makeSignTexture(THREE, "sp-streetfood-neon", 640, 160, (ctx, w, h) => {
    ctx.fillStyle = "#1e1b4b";
    ctx.fillRect(0, 0, w, h);
    ctx.shadowColor = "#f472b6";
    ctx.shadowBlur = 24;
    drawLines(ctx, ["ก๋วยเตี๋ยวเจ๊หมวย"], w / 2, 96, 0, "bold 64px sans-serif", "#f9a8d4", "center");
    ctx.shadowBlur = 0;
    drawLines(ctx, ["เปิด 18:00 - ตี 2"], w / 2, 145, 0, "26px sans-serif", "#67e8f9", "center");
  });
  addSignPlane(THREE, g, neon, 2.75, 0.72, -0.65, 3.15, -3.87, { emissive: true, name: "storypack-neon-sign-face" });
  const menu = makeSignTexture(THREE, "sp-streetfood-menu", 300, 200, (ctx, w, h) => {
    frameText(ctx, w, h, "#fef3c7", "#b91c1c", 6);
    drawLines(ctx, ["เมนู"], w / 2, 40, 0, "bold 30px sans-serif", "#b91c1c", "center");
    drawLines(ctx, ["เส้นเล็กน้ำใส   50", "เย็นตาโฟ        55", "ต้มยำ           60", "พิเศษ +10"], 22, 80, 32, "22px sans-serif", "#1c1917");
  });
  addSignPlane(THREE, g, menu, 0.86, 0.57, -0.56, 2.0, -2.67, { name: "storypack-menu-board-face" });

  // Set-dressing: red/blue plastic ice cooler, Thai roadside trash bin, condiment rack on folding table, utility pole + curb
  addBox(THREE, g, 0.54, 0.44, 0.4, stdMat(THREE, 0xdc2626), -2.25, 0.22, -1.75, 0, 0.2, 0);
  addBox(THREE, g, 0.56, 0.08, 0.42, stdMat(THREE, 0xf8fafc), -2.25, 0.46, -1.75, 0, 0.2, 0);
  // Condiment jars + red tissue box on folding table (tx=1.65, y=0.75, z=-1.85)
  addBox(THREE, g, 0.22, 0.09, 0.14, stdMat(THREE, 0xef4444), 1.32, 0.79, -1.85);
  addCyl(THREE, g, 0.035, 0.035, 0.12, stdMat(THREE, 0xf59e0b), 1.95, 0.81, -1.9);
  addCyl(THREE, g, 0.035, 0.035, 0.12, stdMat(THREE, 0xdc2626), 2.04, 0.81, -1.82);
  // Roadside blue bin & concrete power pole on right
  addCyl(THREE, g, 0.24, 0.2, 0.72, stdMat(THREE, 0x1d4ed8), 2.55, 0.36, -2.95, 12);
  addBox(THREE, g, 0.22, 4.6, 0.22, stdMat(THREE, 0x9ca3af), 2.85, 2.3, -3.55);
  // Yellow-black painted sidewalk curb strip
  for (let i = -3; i <= 3; i++) {
    addBox(THREE, g, 0.7, 0.06, 0.24, stdMat(THREE, i % 2 === 0 ? 0xfacc15 : 0x18181b), i * 0.72, 0.03, 1.75);
  }
}

function decorateMicroscope(THREE, g, { makeSignTexture }) {
  const callout = makeSignTexture(THREE, "sp-micro-callout", 320, 384, (ctx, w, h) => {
    ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    drawLines(ctx, ["ซูม x1000"], w / 2, 50, 0, "bold 32px sans-serif", "#34d399", "center");
    const items = [["#34d399", "เซลล์ยีสต์"], ["#f472b6", "ผลึกน้ำตาล"], ["#facc15", "หยดไขมัน"], ["#60a5fa", "ฟองอากาศ"], ["#a78bfa", "สารแต่งสี"]];
    items.forEach(([color, label], i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(40, 110 + i * 54, 14, 0, Math.PI * 2);
      ctx.fill();
      drawLines(ctx, [label], 70, 119 + i * 54, 0, "24px sans-serif", "#e2e8f0");
    });
  });
  addSignPlane(THREE, g, callout, 2.0, 2.4, 3.8, 2.0, -2.66, { emissive: true, name: "storypack-callout-face" });
  const layers = makeSignTexture(THREE, "sp-micro-layers", 256, 96, (ctx, w, h) => {
    frameText(ctx, w, h, "#0f172a", "#38bdf8", 4);
    drawLines(ctx, ["ภาพตัดขวาง"], w / 2, 60, 0, "bold 30px sans-serif", "#7dd3fc", "center");
  });
  addSignPlane(THREE, g, layers, 1.4, 0.52, -3.9, 2.55, -2.58);

  // Set-dressing: floating crystalline/lipid/micro-fiber orbs & scale bar inside the field of view
  const scaleTex = makeSignTexture(THREE, "sp-micro-scale", 256, 80, (ctx, w, h) => {
    frameText(ctx, w, h, "rgba(15,23,42,0.88)", "#22d3ee", 4);
    drawLines(ctx, ["SCALE: 10 µm"], w / 2, 50, 0, "bold 26px monospace", "#67e8f9", "center");
  });
  addSignPlane(THREE, g, scaleTex, 1.35, 0.42, -1.75, 3.4, -2.35, { emissive: true });
  const cyanMat = stdMat(THREE, 0x22d3ee, { emissive: 0x06b6d4, emissiveIntensity: 0.7 });
  const pinkMat = stdMat(THREE, 0xf472b6, { emissive: 0xec4899, emissiveIntensity: 0.6 });
  const limeMat = stdMat(THREE, 0x4ade80, { emissive: 0x22c55e, emissiveIntensity: 0.6 });
  // Micro-crystal rods & polymer chains on flanks
  addCyl(THREE, g, 0.08, 0.08, 1.4, cyanMat, -2.25, 1.8, -2.2, 10, 0.3, 0.2, 0.65);
  addCyl(THREE, g, 0.06, 0.06, 1.2, pinkMat, 2.25, 2.2, -2.1, 10, -0.4, 0.1, -0.55);
  for (let k = 0; k < 5; k++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), k % 2 === 0 ? limeMat : cyanMat);
    s.position.set(-1.95 + k * 0.22, 0.9 + Math.sin(k * 1.1) * 0.35, -2.1);
    g.add(s);
  }
}

const DECORATORS = {
  checkpoint_gate: decorateCheckpoint,
  hotel_lobby: decorateHotel,
  night_bus_stop: decorateBusStop,
  security_room: decorateSecurity,
  food_factory: decorateFactory,
  science_lab: decorateLab,
  supermarket_aisle: decorateSupermarket,
  street_food_cart: decorateStreetFood,
  microscope_view: decorateMicroscope,
};

/**
 * Decorate one of the 9 story-pack stages. Returns true if `name` was handled.
 */
export function decorateStorypackStages3D(THREE, stageGroup, name, helpers = {}) {
  const fn = DECORATORS[name];
  if (!fn) return false;
  const safeHelpers = {
    makeSignTexture: helpers.makeSignTexture || (() => null),
    addPottedPlant: helpers.addPottedPlant || null,
  };
  fn(THREE, stageGroup, safeHelpers);
  return true;
}
