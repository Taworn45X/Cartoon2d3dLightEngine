/**
 * High-Detail 3D Set-Dressing & CanvasTexture Signage Library for `3d-diorama`.
 * Transforms bare room shells into rich, instantly recognizable lived-in 9:16 spaces
 * (readable menu/chalkboards, evidence boards with red string, windows with curtains,
 * potted plants, shelves with jars/books/cups, range hoods, shop awnings, traffic lights).
 * Safely degrades to solid colors in headless Node tests where `document` is undefined.
 */

import { decorateHomeStages3D } from "./stage-details-home.js";
import { decoratePublicStages3D } from "./stage-details-public.js";
import { decorateOutdoorStages3D } from "./stage-details-outdoor.js";

const signTexCache = new Map();

function makeSignTexture(THREE, key, w, h, drawFn) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  if (signTexCache.has(key)) return signTexCache.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  signTexCache.set(key, tex);
  return tex;
}

function addPottedPlant(THREE, parent, x, y, z, scale = 1.0) {
  const g = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55 });
  const leafLight = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.34, 12), potMat);
  pot.position.y = 0.17;
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12), soilMat);
  soil.position.y = 0.33;
  g.add(pot, soil);

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), i % 2 === 0 ? leafMat : leafLight);
    leaf.scale.set(0.65, 1.35, 0.35);
    leaf.position.set(Math.cos(ang) * 0.13, 0.52 + (i % 2) * 0.1, Math.sin(ang) * 0.13);
    leaf.rotation.z = -Math.cos(ang) * 0.45;
    leaf.rotation.x = Math.sin(ang) * 0.45;
    g.add(leaf);
  }
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);
}

function addWindowWithCurtains(THREE, parent, x, y, z, w = 1.7, h = 1.4, curtainColor = 0xfef3c7) {
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const skyMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.2 });
  const curtMat = new THREE.MeshStandardMaterial({ color: curtainColor, roughness: 0.85 });

  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.08), frameMat));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), skyMat);
  glass.position.z = 0.01;
  g.add(glass);
  // Mullions
  const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.11), frameMat);
  const hBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.11), frameMat);
  g.add(vBar, hBar);
  // Curtain rod + twin side curtains
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, w + 0.75, 10), new THREE.MeshStandardMaterial({ color: 0x451a03, metalness: 0.4 }));
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, h / 2 + 0.14, 0.08);
  g.add(rod);
  for (const sx of [-1, 1]) {
    const curt = new THREE.Mesh(new THREE.BoxGeometry(0.32, h + 0.42, 0.1), curtMat);
    curt.position.set(sx * (w / 2 + 0.12), -0.06, 0.08);
    g.add(curt);
  }
  g.position.set(x, y, z);
  parent.add(g);
}

function addBookshelf(THREE, parent, x, y, z) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.68 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.95, 0.36), wood);
  body.position.y = 0.975;
  g.add(body);
  const bookColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xf8fafc];
  for (let row = 0; row < 4; row++) {
    const sy = 0.32 + row * 0.42;
    for (let b = 0; b < 5; b++) {
      const bh = 0.24 + ((row + b) % 3) * 0.04;
      const bm = new THREE.MeshStandardMaterial({ color: bookColors[(row * 3 + b) % bookColors.length], roughness: 0.6 });
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.14, bh, 0.26), bm);
      book.position.set(-0.38 + b * 0.19, sy + bh / 2, 0.07);
      g.add(book);
    }
  }
  g.position.set(x, y, z);
  parent.add(g);
}

/**
 * Decorate a built 3D stage group with rich signage, clutter, plants, windows, and lighting props.
 */
export function decorateStage3D(THREE, stageGroup, name) {
  if (name === "cafe_shop") {
    // Readable CAFE MENU CanvasTexture board
    const menuTex = makeSignTexture(THREE, "cafe-menu-board", 512, 256, (ctx, w, h) => {
      ctx.fillStyle = "#143d28";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 6;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = "#fde68a";
      ctx.font = "bold 44px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CAFE MENU", w / 2, 68);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "28px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("• Espresso          65฿", 44, 122);
      ctx.fillText("• Iced Thai Tea     55฿", 44, 166);
      ctx.fillText("• Butter Croissant  70฿", 44, 210);
    });
    if (menuTex) {
      const menuSign = new THREE.Mesh(
        new THREE.PlaneGeometry(3.05, 0.82),
        new THREE.MeshStandardMaterial({ map: menuTex, roughness: 0.6 })
      );
      menuSign.position.set(0, 2.35, -3.17);
      stageGroup.add(menuSign);
    }
    // Wood slat vertical accent strips on back wall + floating coffee jar shelf
    const slatMat = new THREE.MeshStandardMaterial({ color: 0x9a6b43, roughness: 0.65 });
    for (let sx = -2.8; sx <= 2.8; sx += 0.35) {
      if (Math.abs(sx) < 1.8) continue;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 0.06), slatMat);
      slat.position.set(sx, 1.8, -3.26);
      stageGroup.add(slat);
    }
    // Wall shelf with syrup bottles & coffee bean jars
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.07, 0.28), slatMat);
    shelf.position.set(0, 1.62, -3.14);
    stageGroup.add(shelf);
    const jarColors = [0x92400e, 0xd97706, 0x15803d, 0x7c2d12, 0xf59e0b, 0x451a03];
    for (let i = 0; i < 6; i++) {
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.22 + (i % 2) * 0.06, 10),
        new THREE.MeshStandardMaterial({ color: jarColors[i], roughness: 0.35 })
      );
      jar.position.set(-1.0 + i * 0.4, 1.76, -3.12);
      stageGroup.add(jar);
    }
    // Potted plants flanking counter + wooden stools
    addPottedPlant(THREE, stageGroup, -2.15, 0, -1.65, 1.2);
    addPottedPlant(THREE, stageGroup, 2.15, 0, -1.65, 1.15);
    const stoolMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.65 });
    for (const sx of [-1.25, 1.25]) {
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 14), slatMat);
      seat.position.set(sx, 0.62, -0.82);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.62, 10), stoolMat);
      leg.position.set(sx, 0.31, -0.82);
      stageGroup.add(seat, leg);
    }
  } else if (name === "living_room" || name === "room") {
    addWindowWithCurtains(THREE, stageGroup, -1.55, 2.15, -3.26, 1.45, 1.25, 0xfef3c7);
    addBookshelf(THREE, stageGroup, 1.85, 0, -3.05);
    addPottedPlant(THREE, stageGroup, -2.15, 0, -2.3, 1.25);
    // Throw pillows on sofa (living_room)
    if (name === "living_room") {
      const pil1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.14), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8 }));
      pil1.position.set(-0.85, 0.68, -1.85);
      pil1.rotation.z = 0.15;
      const pil2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.14), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.8 }));
      pil2.position.set(0.85, 0.68, -1.85);
      pil2.rotation.z = -0.15;
      // Low coffee table in front of sofa
      const tblMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 });
      const tbl = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.62), tblMat);
      tbl.position.set(0, 0.42, -0.88);
      stageGroup.add(pil1, pil2, tbl);
    }
  } else if (name === "classroom") {
    const chalkTex = makeSignTexture(THREE, "classroom-chalkboard", 512, 256, (ctx, w, h) => {
      ctx.fillStyle = "#14532d";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.font = "bold 42px sans-serif";
      ctx.fillText("1 + 1 = 2", 42, 82);
      ctx.font = "30px sans-serif";
      ctx.fillText("A² + B² = C²", 42, 146);
      ctx.fillStyle = "#fde047";
      ctx.fillText("TODAY'S LESSON", 260, 210);
    });
    if (chalkTex) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.1), new THREE.MeshStandardMaterial({ map: chalkTex, roughness: 0.8 }));
      sign.position.set(0, 2.05, -3.17);
      stageGroup.add(sign);
    }
    addWindowWithCurtains(THREE, stageGroup, 2.4, 2.05, -3.26, 1.2, 1.3, 0xe2e8f0);
    addBookshelf(THREE, stageGroup, -2.25, 0, -3.05);
  } else if (name === "detective_office") {
    const evTex = makeSignTexture(THREE, "detective-evboard", 512, 256, (ctx, w, h) => {
      ctx.fillStyle = "#92400e";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fef9c3"; ctx.fillRect(45, 40, 110, 82);
      ctx.fillStyle = "#f8fafc"; ctx.fillRect(210, 35, 115, 90);
      ctx.fillStyle = "#fee2e2"; ctx.fillRect(355, 110, 110, 86);
      ctx.fillStyle = "#e0f2fe"; ctx.fillRect(110, 145, 100, 75);
      ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(100, 80); ctx.lineTo(265, 78); ctx.lineTo(410, 152); ctx.lineTo(160, 180); ctx.closePath();
      ctx.stroke();
    });
    if (evTex) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.22), new THREE.MeshStandardMaterial({ map: evTex, roughness: 0.85 }));
      sign.position.set(0, 2.2, -3.17);
      stageGroup.add(sign);
    }
    // Green banker desk lamp + stack of case files on desk
    const lampShade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.18), new THREE.MeshStandardMaterial({ color: 0x15803d, emissive: 0x22c55e, emissiveIntensity: 0.45 }));
    lampShade.position.set(-0.75, 1.15, -1.65);
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.28, 10), new THREE.MeshStandardMaterial({ color: 0xca8a04, metalness: 0.7 }));
    lampBase.position.set(-0.75, 0.96, -1.65);
    const files = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.28), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 }));
    files.position.set(0.65, 0.89, -1.62);
    addBookshelf(THREE, stageGroup, 2.1, 0, -3.05);
    stageGroup.add(lampShade, lampBase, files);
  } else if (name === "kitchen") {
    // Range hood + stove burners + fruit bowl + potted herb
    const metal = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.7 });
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.48, 4), metal);
    hood.rotation.y = Math.PI / 4;
    hood.position.set(-0.3, 2.35, -1.85);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
    bowl.position.set(0.75, 1.03, -1.65);
    addPottedPlant(THREE, stageGroup, -1.55, 0.98, -1.65, 0.55);
    stageGroup.add(hood, bowl);
  } else if (name === "street") {
    // Richer street: shopfront awning, warm lit shop windows, crosswalk stripes, street trees
    const awningMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 });
    const shopWall = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 });
    const winGlow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.55 });
    const shop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 1.4), shopWall);
    shop.position.set(-2.3, 1.6, -2.9);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.28, 0.75), awningMat);
    awning.position.set(-2.3, 2.25, -2.0);
    awning.rotation.x = 0.28;
    const shopWin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.15, 0.08), winGlow);
    shopWin.position.set(-2.3, 1.35, -2.18);
    // Crosswalk stripes on road
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
    for (let cx = -1.5; cx <= 1.5; cx += 0.6) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 1.4), whiteMat);
      stripe.position.set(cx, 0.015, 1.55);
      stageGroup.add(stripe);
    }
    addPottedPlant(THREE, stageGroup, 2.2, 0, -1.8, 1.8);
    stageGroup.add(shop, awning, shopWin);
  } else {
    const helpers = { makeSignTexture, addPottedPlant, addWindowWithCurtains, addBookshelf };
    if (decorateHomeStages3D(THREE, stageGroup, name, helpers)) return;
    if (decoratePublicStages3D(THREE, stageGroup, name, helpers)) return;
    decorateOutdoorStages3D(THREE, stageGroup, name, helpers);
  }
}
