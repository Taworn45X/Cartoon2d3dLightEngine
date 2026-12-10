/**
 * Story-Pack 3D Stage Library (9 stages) for two short-form genres:
 *
 * Pack A — "กฎเมืองนี้ห้าม..." rule-horror / thriller:
 *   checkpoint_gate, hotel_lobby, night_bus_stop, security_room
 * Pack B — "รู้รึเปล่าข้างในของกิน/ของใช้มีอะไร..." explainer:
 *   food_factory, science_lab, supermarket_aisle, street_food_cart, microscope_view
 *
 * Every stage ships its own architecture (walls, built-in doors, fixtures) and practical
 * lights so storyboards never need to spawn `door` / `doorframe` / `interactive_door` /
 * `window_frame` props. Built-in doors are tagged `userData.builtinDoor = true`.
 * Center acting lane (x = -2.2..2.2, z = -0.6..1.6) is kept free of tall geometry.
 * Imported by stages.js; signage textures live in stage-details-storypacks.js.
 */

const INDOOR_ANCHORS = Object.freeze({
  background: { z: -2.2, xSpread: 1.45 },
  midground: { z: -0.6, xSpread: 1.15 },
  foreground: { z: 0.95, xSpread: 0.66 },
});

const OUTDOOR_ANCHORS = Object.freeze({
  background: { z: -2.5, xSpread: 1.6 },
  midground: { z: -0.7, xSpread: 1.25 },
  foreground: { z: 1.05, xSpread: 0.7 },
});

export const STORYPACK_STAGE_CONFIGS = Object.freeze({
  // Pack A — rule-horror / thriller
  checkpoint_gate: {
    fov: 42, basePos: [0, 1.72, 7.6], baseTarget: [0, 0.62, -0.6], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: true, pack: "rules",
    builtinDoors: [{ id: "booth_door", x: -3.25, z: -1.05 }],
    anchors: { background: { z: -2.6, xSpread: 1.6 }, midground: { z: -0.7, xSpread: 1.25 }, foreground: { z: 1.05, xSpread: 0.7 } },
  },
  hotel_lobby: {
    fov: 39, basePos: [0, 1.58, 7.1], baseTarget: [0, 0.52, 0.0], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: false, pack: "rules",
    builtinDoors: [{ id: "lobby_door_left", x: -4.3, z: -3.66 }, { id: "lobby_door_right", x: 4.3, z: -3.66 }],
    anchors: INDOOR_ANCHORS,
  },
  night_bus_stop: {
    fov: 41, basePos: [0, 1.66, 7.4], baseTarget: [0, 0.55, -0.4], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: true, pack: "rules",
    builtinDoors: [],
    anchors: OUTDOOR_ANCHORS,
  },
  security_room: {
    fov: 39, basePos: [0, 1.58, 7.0], baseTarget: [0, 0.55, 0.0], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: false, pack: "rules",
    builtinDoors: [{ id: "security_door", x: 4.35, z: -3.66 }],
    anchors: INDOOR_ANCHORS,
  },

  // Pack B — "what's inside?" explainers
  food_factory: {
    fov: 41, basePos: [0, 1.7, 7.4], baseTarget: [0, 0.6, -0.3], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: false, pack: "inside",
    builtinDoors: [{ id: "factory_door", x: -2.6, z: -3.66 }],
    anchors: { background: { z: -2.4, xSpread: 1.5 }, midground: { z: -0.65, xSpread: 1.2 }, foreground: { z: 1.0, xSpread: 0.68 } },
  },
  science_lab: {
    fov: 39, basePos: [0, 1.58, 7.0], baseTarget: [0, 0.52, 0.0], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: false, pack: "inside",
    builtinDoors: [{ id: "lab_door", x: 4.3, z: -3.66 }],
    anchors: INDOOR_ANCHORS,
  },
  supermarket_aisle: {
    fov: 40, basePos: [0, 1.6, 6.9], baseTarget: [0, 0.55, -0.8], widePullback: 5.6,
    subjectOrigin: [0, 0, -0.2], grounded: true, outdoor: false, pack: "inside",
    builtinDoors: [{ id: "staff_door", x: 0, z: -18.6 }],
    anchors: { background: { z: -2.8, xSpread: 1.05 }, midground: { z: -0.8, xSpread: 0.95 }, foreground: { z: 0.9, xSpread: 0.6 } },
  },
  street_food_cart: {
    fov: 41, basePos: [0, 1.64, 7.3], baseTarget: [0, 0.55, -0.4], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: true, pack: "inside",
    builtinDoors: [],
    anchors: OUTDOOR_ANCHORS,
  },
  microscope_view: {
    fov: 42, basePos: [0, 1.62, 7.2], baseTarget: [0, 0.75, -0.6], widePullback: 5.6,
    subjectOrigin: [0, 0, 0], grounded: true, outdoor: false, pack: "inside",
    builtinDoors: [],
    anchors: { background: { z: -2.0, xSpread: 1.3 }, midground: { z: -0.5, xSpread: 1.1 }, foreground: { z: 0.95, xSpread: 0.62 } },
  },
});

export const STORYPACK_STAGE_NAMES = Object.freeze(Object.keys(STORYPACK_STAGE_CONFIGS));

function box(THREE, g, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

function cyl(THREE, g, rTop, rBot, h, mat, x, y, z, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.position.set(x, y, z);
  g.add(m);
  return m;
}

function std(THREE, color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
}

function glow(THREE, color, emissive, intensity = 0.8) {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.35 });
}

function addPractical(THREE, g, name, color, intensity, distance, x, y, z, decay = 1.5) {
  const pl = new THREE.PointLight(color, intensity, distance, decay);
  pl.position.set(x, y, z);
  pl.name = `practical-light-${name}`;
  g.add(pl);
  return pl;
}

function addSpot(THREE, g, name, color, intensity, x, y, z, tx, ty, tz, angle = 0.5) {
  if (!THREE.SpotLight) return addPractical(THREE, g, name, color, intensity, 9, x, y, z);
  const sp = new THREE.SpotLight(color, intensity, 14, angle, 0.45, 1.4);
  sp.position.set(x, y, z);
  sp.name = `practical-spot-${name}`;
  if (sp.target) {
    sp.target.position.set(tx, ty, tz);
    g.add(sp.target);
  }
  g.add(sp);
  return sp;
}

/** Standard room shell: floor (deep enough for widePullback), back + side walls. */
function addRoomShell(THREE, g, floorMat, wallMat, { back = -3.9, side = 6.1, height = 8 } = {}) {
  box(THREE, g, 15, 0.4, 23, floorMat, 0, -0.2, 0);
  box(THREE, g, 15, height, 0.4, wallMat, 0, height / 2 - 0.2, back);
  box(THREE, g, 0.4, height, 21, wallMat, -side, height / 2 - 0.2, 0);
  box(THREE, g, 0.4, height, 21, wallMat, side, height / 2 - 0.2, 0);
}

/**
 * Recessed door built INTO a wall plane (frame + slab + handle + threshold).
 * Facing +z by default; pass ry to rotate for side walls.
 */
function addBuiltInDoor(THREE, g, id, x, z, { w = 1.05, h = 2.2, frameHex = 0x334155, slabHex = 0x7c5a3a, windowed = false, ry = 0 } = {}) {
  const door = new THREE.Group();
  door.name = `builtin-door-${id}`;
  door.userData.builtinDoor = true;
  door.userData.doorId = id;
  const frame = std(THREE, frameHex, { roughness: 0.5, metalness: 0.25 });
  const slab = std(THREE, slabHex, { roughness: 0.62 });
  const brass = std(THREE, 0xd4a017, { roughness: 0.3, metalness: 0.8 });
  // Dark recess so the door reads as cut into the wall, not floating in front of it
  box(THREE, door, w + 0.1, h + 0.06, 0.06, std(THREE, 0x0b1120, { roughness: 1 }), 0, h / 2, -0.04);
  box(THREE, door, 0.1, h + 0.1, 0.16, frame, -(w / 2 + 0.05), (h + 0.1) / 2, 0.02);
  box(THREE, door, 0.1, h + 0.1, 0.16, frame, w / 2 + 0.05, (h + 0.1) / 2, 0.02);
  box(THREE, door, w + 0.2, 0.1, 0.16, frame, 0, h + 0.05, 0.02);
  const leaf = box(THREE, door, w, h, 0.06, slab, 0, h / 2, 0.0);
  leaf.name = `builtin-door-leaf-${id}`;
  if (windowed) {
    box(THREE, door, w * 0.42, h * 0.2, 0.07, glow(THREE, 0xbfdbfe, 0x60a5fa, 0.35), 0, h * 0.74, 0.012);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), brass);
  knob.position.set(w * 0.36, h * 0.47, 0.06);
  door.add(knob);
  box(THREE, door, w + 0.2, 0.025, 0.24, frame, 0, 0.012, 0.06);
  door.position.set(x, 0, z);
  door.rotation.y = ry;
  g.add(door);
  return door;
}

function addBackdropBuildings(THREE, g, z, seedOffset = 0) {
  const shell = std(THREE, 0x111827, { roughness: 0.95 });
  const winMat = glow(THREE, 0xfde68a, 0xf59e0b, 0.55);
  const dimMat = std(THREE, 0x1f2937, { roughness: 0.9 });
  const specs = [[-9, 5.2, 3.6], [-4.8, 7.4, 3.2], [-0.6, 4.6, 3.4], [3.8, 8.2, 3.0], [8.4, 6.0, 3.8]];
  specs.forEach(([bx, bh, bw], i) => {
    box(THREE, g, bw, bh, 2.2, shell, bx, bh / 2, z);
    for (let r = 0; r < Math.floor(bh / 1.1); r++) {
      for (let c = 0; c < 3; c++) {
        const lit = ((i + r * 3 + c + seedOffset) * 7) % 5 < 2;
        box(THREE, g, 0.42, 0.5, 0.05, lit ? winMat : dimMat, bx - bw / 3 + c * (bw / 3), 0.9 + r * 1.1, z + 1.12);
      }
    }
  });
}

function buildCheckpointGate(THREE, g) {
  const ground = std(THREE, 0x3f3f46, { roughness: 0.95 });
  ground.userData.surfaceKind = "asphalt";
  const road = std(THREE, 0x27272a, { roughness: 0.9 });
  road.userData.surfaceKind = "asphalt";
  const paint = std(THREE, 0xf8fafc, { roughness: 0.8 });
  const yellow = std(THREE, 0xfacc15, { roughness: 0.7 });
  const concrete = std(THREE, 0x9ca3af, { roughness: 0.9 });
  const boothWall = std(THREE, 0xe5e7eb, { roughness: 0.8 });
  const boothRoof = std(THREE, 0x1e3a8a, { roughness: 0.6 });
  const red = std(THREE, 0xdc2626, { roughness: 0.55 });
  const white = std(THREE, 0xf8fafc, { roughness: 0.55 });
  const steel = std(THREE, 0x6b7280, { roughness: 0.4, metalness: 0.7 });
  const lamp = glow(THREE, 0xfffbeb, 0xfde68a, 1.4);

  box(THREE, g, 60, 0.4, 60, ground, 0, -0.2, -6);
  box(THREE, g, 6.4, 0.02, 60, road, 0, 0.005, -6);
  for (let z = 10; z >= -30; z -= 3) box(THREE, g, 0.14, 0.012, 1.4, paint, 0, 0.02, z);
  // Stop line + rumble strip before the barrier
  box(THREE, g, 6.2, 0.014, 0.3, paint, 0, 0.02, -1.9);
  for (let x = -2.8; x <= 2.8; x += 0.7) box(THREE, g, 0.35, 0.05, 0.22, yellow, x, 0.03, -1.45);

  // Guard booth (left) with built-in door facing the road
  box(THREE, g, 1.9, 2.5, 1.7, boothWall, -3.95, 1.25, -1.9);
  box(THREE, g, 2.3, 0.18, 2.1, boothRoof, -3.95, 2.6, -1.9);
  box(THREE, g, 0.05, 0.85, 1.1, glow(THREE, 0xdbeafe, 0x93c5fd, 0.55), -2.99, 1.55, -2.15);
  box(THREE, g, 1.9, 0.12, 0.05, yellow, -3.95, 0.25, -1.04);
  addBuiltInDoor(THREE, g, "booth_door", -3.25, -1.03, { w: 0.62, h: 1.95, slabHex: 0x1e3a8a, windowed: true });

  // Barrier arm (pivot on the right post, red/white striped) BEHIND the acting lane
  box(THREE, g, 0.42, 1.05, 0.42, concrete, 3.05, 0.52, -2.35);
  box(THREE, g, 0.36, 0.42, 0.36, steel, 3.05, 1.2, -2.35);
  for (let i = 0; i < 9; i++) {
    box(THREE, g, 0.62, 0.12, 0.1, i % 2 === 0 ? red : white, 2.55 - i * 0.62, 1.2, -2.35);
  }
  box(THREE, g, 0.12, 0.95, 0.12, steel, -3.0 + 0.35, 0.47, -2.35);

  // Giant iron-rule billboard on twin posts (texture added by stage-details-storypacks)
  for (const sx of [-2.1, 2.1]) box(THREE, g, 0.16, 4.2, 0.16, steel, sx, 2.1, -6.2);
  const board = box(THREE, g, 4.8, 2.3, 0.14, std(THREE, 0x7f1d1d, { roughness: 0.6 }), 0, 4.15, -6.15);
  board.name = "storypack-rules-billboard";
  box(THREE, g, 5.0, 0.12, 0.2, steel, 0, 5.36, -6.1);

  // Perimeter fence segments + floodlight towers
  for (const sx of [-1, 1]) {
    for (let z = -0.5; z >= -10.5; z -= 2) {
      box(THREE, g, 0.08, 1.6, 0.08, steel, sx * 5.6, 0.8, z);
      box(THREE, g, 0.04, 0.04, 2.0, steel, sx * 5.6, 1.5, z - 1);
      box(THREE, g, 0.04, 0.04, 2.0, steel, sx * 5.6, 0.75, z - 1);
    }
    box(THREE, g, 0.18, 5.4, 0.18, steel, sx * 4.8, 2.7, -3.6);
    const head = box(THREE, g, 0.62, 0.36, 0.3, steel, sx * 4.6, 5.35, -3.45, 0.35, 0, 0);
    head.name = "storypack-floodlight-head";
    box(THREE, g, 0.52, 0.26, 0.04, lamp, sx * 4.6, 5.3, -3.29, 0.35, 0, 0);
    addSpot(THREE, g, `checkpoint-flood-${sx}`, 0xfff1c1, 5.0, sx * 4.6, 5.3, -3.3, 0, 0, 0.2, 0.62);
  }
  // Booth warning beacon
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), glow(THREE, 0xf97316, 0xf97316, 1.6));
  beacon.position.set(-3.95, 2.82, -1.9);
  beacon.userData.blink = true;
  g.add(beacon);
  addPractical(THREE, g, "checkpoint-beacon", 0xf97316, 1.4, 4.5, -3.95, 2.9, -1.6);
  addBackdropBuildings(THREE, g, -16, 2);
}

function buildHotelLobby(THREE, g) {
  const marble = std(THREE, 0xe7e1d6, { roughness: 0.25, metalness: 0.05 });
  marble.userData.surfaceKind = "tile";
  const wall = std(THREE, 0x8b6b4a, { roughness: 0.82 });
  const wainscot = std(THREE, 0x4a2f1c, { roughness: 0.6 });
  const gold = std(THREE, 0xc9a227, { roughness: 0.3, metalness: 0.85 });
  const counterTop = std(THREE, 0x1f2937, { roughness: 0.2, metalness: 0.2 });
  const carpet = std(THREE, 0x7f1d1d, { roughness: 0.95 });
  const keyRackWood = std(THREE, 0x3b2414, { roughness: 0.6 });

  addRoomShell(THREE, g, marble, wall);
  box(THREE, g, 12.2, 1.2, 0.08, wainscot, 0, 0.6, -3.66);
  box(THREE, g, 12.2, 0.06, 0.1, gold, 0, 1.22, -3.64);
  box(THREE, g, 3.6, 0.02, 2.6, carpet, 0, 0.012, 0.4);

  // Check-in counter (behind the acting lane) + brass bell
  box(THREE, g, 3.6, 1.05, 0.7, wainscot, 0, 0.52, -2.55);
  box(THREE, g, 3.8, 0.08, 0.86, counterTop, 0, 1.08, -2.55);
  box(THREE, g, 3.6, 0.06, 0.04, gold, 0, 0.82, -2.19);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold);
  bell.position.set(0.95, 1.12, -2.35);
  g.add(bell);
  box(THREE, g, 0.5, 0.36, 0.05, glow(THREE, 0x0f172a, 0x38bdf8, 0.25), -1.1, 1.3, -2.6, -0.2, 0, 0);

  // Key rack: 4x6 pigeon holes with brass tags on the back wall
  const rack = box(THREE, g, 2.6, 1.5, 0.12, keyRackWood, 0, 2.3, -3.62);
  rack.name = "storypack-key-rack";
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      box(THREE, g, 0.34, 0.28, 0.04, std(THREE, 0x1c1108, { roughness: 0.9 }), -1.05 + c * 0.42, 1.78 + r * 0.34, -3.55);
      if ((r * 6 + c) % 4 !== 3) {
        box(THREE, g, 0.05, 0.14, 0.02, gold, -1.05 + c * 0.42, 1.74 + r * 0.34, -3.52);
      }
    }
  }

  // Built-in room/elevator doors on both sides of the back wall
  addBuiltInDoor(THREE, g, "lobby_door_left", -4.3, -3.66, { w: 1.15, h: 2.35, frameHex: 0xc9a227, slabHex: 0x5b3a22 });
  addBuiltInDoor(THREE, g, "lobby_door_right", 4.3, -3.66, { w: 1.15, h: 2.35, frameHex: 0xc9a227, slabHex: 0x5b3a22 });
  // Room numbers above doors
  for (const sx of [-4.3, 4.3]) box(THREE, g, 0.42, 0.16, 0.03, gold, sx, 2.62, -3.6);

  // Framed house-rules sign (texture from stage-details-storypacks)
  const signFrame = box(THREE, g, 1.25, 1.55, 0.06, gold, -2.6, 2.25, -3.63);
  signFrame.name = "storypack-hotel-rules-frame";

  // Pendant chandelier + wall sconces
  cyl(THREE, g, 0.02, 0.02, 1.6, gold, 0, 4.4, -0.6, 6);
  const shade = cyl(THREE, g, 0.25, 0.55, 0.4, glow(THREE, 0xfef3c7, 0xfbbf24, 0.9), 0, 3.5, -0.6, 20);
  shade.name = "storypack-chandelier";
  for (const sx of [-3.3, 3.3]) {
    box(THREE, g, 0.18, 0.32, 0.12, glow(THREE, 0xfef3c7, 0xf59e0b, 1.0), sx, 2.55, -3.6);
  }
  // Potted palms at the wall edges
  for (const sx of [-5.3, 5.3]) {
    cyl(THREE, g, 0.28, 0.22, 0.6, std(THREE, 0x1f2937), sx, 0.3, -2.9, 14);
    for (let i = 0; i < 5; i++) {
      const leaf = box(THREE, g, 0.12, 0.04, 0.9, std(THREE, 0x166534), sx, 0.9, -2.9, 0.6, (i / 5) * Math.PI * 2, 0);
      leaf.position.y = 0.95;
    }
  }
  addPractical(THREE, g, "hotel-chandelier", 0xffc97a, 3.6, 8.5, 0, 3.2, -0.6);
  addPractical(THREE, g, "hotel-sconce-l", 0xffb35c, 1.4, 4.0, -3.3, 2.5, -3.2);
  addPractical(THREE, g, "hotel-sconce-r", 0xffb35c, 1.4, 4.0, 3.3, 2.5, -3.2);
}

function buildNightBusStop(THREE, g) {
  const sidewalk = std(THREE, 0x6b7280, { roughness: 0.92 });
  sidewalk.userData.surfaceKind = "tile";
  const asphalt = std(THREE, 0x1f2328, { roughness: 0.9 });
  asphalt.userData.surfaceKind = "asphalt";
  const curb = std(THREE, 0x9ca3af, { roughness: 0.85 });
  const paint = std(THREE, 0xf8fafc, { roughness: 0.8 });
  const yellowPaint = std(THREE, 0xeab308, { roughness: 0.8 });
  const shelterFrame = std(THREE, 0x334155, { roughness: 0.45, metalness: 0.6 });
  const roof = std(THREE, 0x0f766e, { roughness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.2 });
  const benchWood = std(THREE, 0x7c4a21, { roughness: 0.7 });
  const lampMat = glow(THREE, 0xfff7d6, 0xfde047, 1.3);

  box(THREE, g, 40, 0.4, 16, sidewalk, 0, -0.2, 4.2);
  box(THREE, g, 40, 0.4, 7, asphalt, 0, -0.24, -6.6);
  box(THREE, g, 40, 0.18, 0.3, curb, 0, 0.0, -3.7);
  for (let x = -18; x <= 18; x += 3) box(THREE, g, 1.5, 0.012, 0.14, paint, x, -0.03, -6.6);
  box(THREE, g, 40, 0.012, 0.1, yellowPaint, 0, -0.03, -4.1);
  // Sidewalk paving seams
  for (let x = -12; x <= 12; x += 1.2) box(THREE, g, 0.025, 0.006, 16, std(THREE, 0x4b5563), x, 0.003, 4.2);

  // Bus shelter on the right of the lane (back wall glass + roof + bench)
  const sx0 = 2.55;
  for (const px of [sx0 - 1.65, sx0 + 1.65]) {
    box(THREE, g, 0.1, 2.6, 0.1, shelterFrame, px, 1.3, -2.85);
    box(THREE, g, 0.1, 2.6, 0.1, shelterFrame, px, 1.3, -1.5);
  }
  const roofMesh = box(THREE, g, 3.6, 0.12, 1.75, roof, sx0, 2.66, -2.15, 0.06, 0, 0);
  roofMesh.name = "storypack-bus-shelter-roof";
  box(THREE, g, 3.3, 2.1, 0.03, glass, sx0, 1.3, -2.85);
  box(THREE, g, 2.6, 0.08, 0.42, benchWood, sx0, 0.46, -2.55);
  box(THREE, g, 2.6, 0.36, 0.06, benchWood, sx0, 0.7, -2.78);
  for (const lx of [sx0 - 1.1, sx0 + 1.1]) box(THREE, g, 0.06, 0.44, 0.36, shelterFrame, lx, 0.22, -2.55);
  // Timetable panel (texture from stage-details-storypacks) + roof light strip
  const tt = box(THREE, g, 0.85, 1.2, 0.05, std(THREE, 0x0f172a), sx0 + 1.2, 1.45, -2.82);
  tt.name = "storypack-bus-timetable";
  box(THREE, g, 3.2, 0.04, 0.12, glow(THREE, 0xe0f2fe, 0x7dd3fc, 1.0), sx0, 2.58, -2.1);
  // Bus-stop pole sign
  box(THREE, g, 0.07, 2.9, 0.07, shelterFrame, -1.95, 1.45, -3.2);
  const stopDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 24), std(THREE, 0x1d4ed8));
  stopDisc.rotation.x = Math.PI / 2;
  stopDisc.position.set(-1.95, 2.85, -3.18);
  stopDisc.name = "storypack-bus-stop-disc";
  g.add(stopDisc);

  // Flickering street lamp (left) — userData.flicker lets engines animate the head
  box(THREE, g, 0.12, 4.6, 0.12, shelterFrame, -3.6, 2.3, -3.1);
  box(THREE, g, 0.9, 0.08, 0.1, shelterFrame, -3.2, 4.58, -3.1);
  const head = box(THREE, g, 0.42, 0.12, 0.28, lampMat, -2.85, 4.5, -3.1);
  head.userData.flicker = true;
  head.name = "storypack-flicker-lamp";
  const lampLight = addPractical(THREE, g, "bus-stop-lamp", 0xfde68a, 3.4, 9.5, -2.85, 4.3, -2.9);
  lampLight.userData.flicker = true;
  addPractical(THREE, g, "bus-shelter-strip", 0x7dd3fc, 1.6, 5.0, sx0, 2.4, -2.0);
  // Trash bin + distant buildings across the road
  cyl(THREE, g, 0.24, 0.2, 0.75, std(THREE, 0x166534), -4.6, 0.38, -2.7, 14);
  addBackdropBuildings(THREE, g, -12.5, 5);
}

function buildSecurityRoom(THREE, g) {
  const floor = std(THREE, 0x374151, { roughness: 0.85 });
  floor.userData.surfaceKind = "tile";
  const wall = std(THREE, 0x4b5563, { roughness: 0.9 });
  const desk = std(THREE, 0x1f2937, { roughness: 0.5, metalness: 0.35 });
  const deskTop = std(THREE, 0x111827, { roughness: 0.35, metalness: 0.2 });
  const bezel = std(THREE, 0x0b0f17, { roughness: 0.4, metalness: 0.4 });
  const steel = std(THREE, 0x6b7280, { roughness: 0.4, metalness: 0.75 });
  const cork = std(THREE, 0x9a6b3f, { roughness: 0.95 });

  addRoomShell(THREE, g, floor, wall);
  box(THREE, g, 12.2, 0.18, 0.1, std(THREE, 0x1f2937), 0, 0.09, -3.66);

  // Monitor wall: 3 rows x 4 screens (CCTV textures applied in stage-details-storypacks)
  box(THREE, g, 4.6, 2.5, 0.2, bezel, 0, 2.55, -3.62);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const scr = box(THREE, g, 1.0, 0.7, 0.04, glow(THREE, 0x0f172a, 0x1e3a5f, 0.9), -1.62 + c * 1.08, 1.72 + r * 0.8, -3.5);
      scr.name = `storypack-cctv-screen-${r * 4 + c}`;
      scr.userData.cctvIndex = r * 4 + c;
    }
  }
  // Control desk with sloped console (behind the acting lane)
  box(THREE, g, 4.4, 0.85, 0.9, desk, 0, 0.42, -2.55);
  box(THREE, g, 4.6, 0.08, 1.05, deskTop, 0, 0.88, -2.55);
  const console = box(THREE, g, 4.2, 0.08, 0.5, std(THREE, 0x0f172a), 0, 0.98, -2.82, 0.42, 0, 0);
  console.name = "storypack-control-console";
  for (let i = 0; i < 14; i++) {
    const hue = [0x22c55e, 0xef4444, 0xfacc15, 0x38bdf8][i % 4];
    box(THREE, g, 0.07, 0.03, 0.07, glow(THREE, hue, hue, 1.2), -1.8 + i * 0.28, 1.03, -2.78, 0.42, 0, 0);
  }
  // Keyboard + phone + mug
  box(THREE, g, 0.7, 0.03, 0.22, std(THREE, 0x0b0f17), -0.4, 0.94, -2.3);
  box(THREE, g, 0.28, 0.1, 0.2, std(THREE, 0x7f1d1d), 1.2, 0.97, -2.3);
  cyl(THREE, g, 0.05, 0.045, 0.12, std(THREE, 0xf8fafc), 1.7, 0.98, -2.25, 12);
  // Office chair parked at the left of the desk
  cyl(THREE, g, 0.04, 0.04, 0.42, steel, -2.6, 0.21, -1.8, 8);
  box(THREE, g, 0.55, 0.1, 0.55, std(THREE, 0x111827), -2.6, 0.47, -1.8);
  box(THREE, g, 0.55, 0.65, 0.08, std(THREE, 0x111827), -2.6, 0.85, -2.06);

  // Built-in steel door with wired-glass window
  addBuiltInDoor(THREE, g, "security_door", 4.35, -3.66, { w: 1.05, h: 2.2, frameHex: 0x374151, slabHex: 0x6b7280, windowed: true });
  // Duty-rules cork board (texture from stage-details-storypacks)
  const board = box(THREE, g, 1.5, 1.1, 0.06, cork, -4.0, 2.05, -3.64);
  board.name = "storypack-duty-rules-board";
  // Key safe + wall clock
  box(THREE, g, 0.5, 0.65, 0.18, steel, -2.75, 1.55, -3.6);
  const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 24), std(THREE, 0xf8fafc));
  clockFace.rotation.x = Math.PI / 2;
  clockFace.position.set(2.85, 3.0, -3.62);
  clockFace.name = "storypack-wall-clock";
  g.add(clockFace);
  // Caged ceiling fluorescent
  box(THREE, g, 2.2, 0.08, 0.3, glow(THREE, 0xe0f2fe, 0xbae6fd, 0.9), 0, 4.2, -0.8);
  addPractical(THREE, g, "security-monitors", 0x60a5fa, 3.4, 6.5, 0, 2.4, -2.6);
  addPractical(THREE, g, "security-fluoro", 0xdbeafe, 1.8, 8.0, 0, 4.0, -0.8);
}

function buildFoodFactory(THREE, g) {
  const epoxy = std(THREE, 0x94a3b8, { roughness: 0.3, metalness: 0.1 });
  epoxy.userData.surfaceKind = "tile";
  const wall = std(THREE, 0xe2e8f0, { roughness: 0.75 });
  const stainless = std(THREE, 0xcbd5e1, { roughness: 0.22, metalness: 0.9 });
  const darkSteel = std(THREE, 0x475569, { roughness: 0.35, metalness: 0.7 });
  const belt = std(THREE, 0x1f2937, { roughness: 0.75 });
  const yellow = std(THREE, 0xfacc15, { roughness: 0.6 });
  const bottleMats = [
    new THREE.MeshStandardMaterial({ color: 0xf97316, transparent: true, opacity: 0.85, roughness: 0.15 }),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, transparent: true, opacity: 0.85, roughness: 0.15 }),
    new THREE.MeshStandardMaterial({ color: 0xef4444, transparent: true, opacity: 0.85, roughness: 0.15 }),
  ];
  const cartonMat = std(THREE, 0xfef3c7, { roughness: 0.8 });

  addRoomShell(THREE, g, epoxy, wall, { height: 9 });
  box(THREE, g, 12.2, 1.4, 0.06, std(THREE, 0x0ea5e9, { roughness: 0.5 }), 0, 0.7, -3.66);
  // Floor safety lanes
  for (const sx of [-2.4, 2.4]) box(THREE, g, 0.12, 0.012, 12, yellow, sx, 0.008, 1.5);

  // Conveyor belt across the back (z = -2.0): legs, side rails, rollers, belt surface
  const beltLen = 8.4;
  box(THREE, g, beltLen, 0.06, 0.7, belt, 0, 0.95, -2.0).name = "storypack-conveyor-belt";
  for (const zr of [-2.38, -1.62]) box(THREE, g, beltLen, 0.12, 0.05, stainless, 0, 0.98, zr);
  for (let x = -4.0; x <= 4.01; x += 0.8) {
    box(THREE, g, 0.07, 0.92, 0.07, darkSteel, x, 0.46, -2.33);
    box(THREE, g, 0.07, 0.92, 0.07, darkSteel, x, 0.46, -1.67);
  }
  for (let x = -4.1; x <= 4.11; x += 0.35) {
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8), stainless);
    roller.rotation.x = Math.PI / 2;
    roller.position.set(x, 0.9, -2.0);
    g.add(roller);
  }
  // Bottles + cartons riding the belt (userData.conveyor lets engines scroll them)
  for (let i = 0; i < 11; i++) {
    const x = -3.8 + i * 0.75;
    if (i % 3 === 2) {
      const carton = box(THREE, g, 0.24, 0.32, 0.2, cartonMat, x, 1.14, -2.0);
      carton.userData.conveyor = true;
    } else {
      const bottle = cyl(THREE, g, 0.06, 0.09, 0.36, bottleMats[i % 3], x, 1.16, -2.0, 12);
      bottle.userData.conveyor = true;
      cyl(THREE, g, 0.035, 0.035, 0.06, std(THREE, 0xf8fafc), x, 1.37, -2.0, 8);
    }
  }
  // Filling station arch over the belt (right)
  box(THREE, g, 0.12, 1.6, 0.12, darkSteel, 1.6, 1.75, -2.45);
  box(THREE, g, 0.12, 1.6, 0.12, darkSteel, 2.6, 1.75, -2.45);
  box(THREE, g, 1.2, 0.4, 0.6, stainless, 2.1, 2.5, -2.1);
  for (let n = 0; n < 3; n++) cyl(THREE, g, 0.03, 0.02, 0.3, darkSteel, 1.8 + n * 0.3, 2.15, -2.0, 8);

  // Stainless mixing tanks (back corners) with domed tops + pipes
  for (const sx of [-4.6, 4.6]) {
    cyl(THREE, g, 0.85, 0.85, 3.0, stainless, sx, 1.9, -2.9, 28).name = "storypack-steel-tank";
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), stainless);
    dome.position.set(sx, 3.4, -2.9);
    g.add(dome);
    for (const lx of [-0.55, 0.55]) box(THREE, g, 0.1, 0.4, 0.1, darkSteel, sx + lx, 0.2, -2.9);
    box(THREE, g, 0.5, 0.3, 0.05, glow(THREE, 0x052e16, 0x22c55e, 0.9), sx, 1.6, -2.03);
  }
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 9.2, 12), darkSteel);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(0, 4.2, -3.4);
  g.add(pipe);

  // Built-in hygienic swing door with window strip (back wall, left of center)
  addBuiltInDoor(THREE, g, "factory_door", -2.6, -3.66, { w: 1.25, h: 2.3, frameHex: 0x64748b, slabHex: 0xcbd5e1, windowed: true });
  // Overhead high-bay factory lamps
  for (const lx of [-3, 0, 3]) {
    cyl(THREE, g, 0.015, 0.015, 1.2, darkSteel, lx, 5.4, -1.0, 6);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.4, 18, 1, true), darkSteel);
    shade.position.set(lx, 4.65, -1.0);
    g.add(shade);
    box(THREE, g, 0.5, 0.03, 0.5, glow(THREE, 0xffffff, 0xf8fafc, 1.2), lx, 4.46, -1.0);
    addPractical(THREE, g, `factory-highbay-${lx}`, 0xf1f5f9, 2.2, 7.5, lx, 4.3, -1.0);
  }
  // Production sign panel (texture from stage-details-storypacks)
  box(THREE, g, 3.0, 0.7, 0.06, std(THREE, 0x0f172a), 1.6, 3.6, -3.64).name = "storypack-factory-sign";
}

function buildScienceLab(THREE, g) {
  const tile = std(THREE, 0xf1f5f9, { roughness: 0.4 });
  tile.userData.surfaceKind = "tile";
  const wall = std(THREE, 0xe0f2fe, { roughness: 0.75 });
  const benchBody = std(THREE, 0xf8fafc, { roughness: 0.5 });
  const benchTop = std(THREE, 0x111827, { roughness: 0.25, metalness: 0.1 });
  const steel = std(THREE, 0x94a3b8, { roughness: 0.3, metalness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.35, roughness: 0.05 });
  const liquids = [0x22d3ee, 0xa3e635, 0xf472b6, 0xfacc15, 0x818cf8];

  addRoomShell(THREE, g, tile, wall);
  box(THREE, g, 12.2, 0.1, 0.06, std(THREE, 0x0ea5e9), 0, 1.3, -3.66);

  // Lab bench (behind lane) with black epoxy top + drawers
  box(THREE, g, 4.8, 0.88, 0.85, benchBody, 0, 0.44, -2.55);
  box(THREE, g, 5.0, 0.07, 0.95, benchTop, 0, 0.91, -2.55);
  for (let d = 0; d < 6; d++) box(THREE, g, 0.04, 0.04, 0.03, steel, -2.0 + d * 0.8, 0.7, -2.11);
  // Microscope
  const mic = new THREE.Group();
  mic.name = "storypack-microscope";
  box(THREE, mic, 0.34, 0.06, 0.4, std(THREE, 0x1e293b), 0, 0.03, 0);
  box(THREE, mic, 0.08, 0.42, 0.08, std(THREE, 0xf8fafc), 0, 0.27, -0.12);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.36, 12), std(THREE, 0xf8fafc));
  tube.position.set(0, 0.48, -0.02);
  tube.rotation.x = -0.45;
  mic.add(tube);
  box(THREE, mic, 0.24, 0.03, 0.22, std(THREE, 0x0f172a), 0, 0.2, 0.04);
  mic.position.set(-1.5, 0.95, -2.5);
  g.add(mic);
  // Beakers, flasks and a test-tube rack with glowing liquids
  for (let i = 0; i < 5; i++) {
    const bx = -0.6 + i * 0.32;
    cyl(THREE, g, 0.1, 0.1, 0.26, glassMat, bx, 1.08, -2.45, 14);
    cyl(THREE, g, 0.09, 0.09, 0.14, glow(THREE, liquids[i], liquids[i], 0.45), bx, 1.02, -2.45, 14);
  }
  box(THREE, g, 0.8, 0.05, 0.16, steel, 1.4, 1.15, -2.55);
  for (let i = 0; i < 6; i++) {
    cyl(THREE, g, 0.025, 0.025, 0.28, glassMat, 1.1 + i * 0.12, 1.12, -2.55, 8);
    cyl(THREE, g, 0.022, 0.022, 0.14, glow(THREE, liquids[i % 5], liquids[i % 5], 0.6), 1.1 + i * 0.12, 1.05, -2.55, 8);
  }
  // Analysis result monitor on an arm (texture from stage-details-storypacks)
  box(THREE, g, 0.06, 0.5, 0.06, steel, 2.1, 1.2, -2.8);
  const mon = box(THREE, g, 1.1, 0.7, 0.05, glow(THREE, 0x0f172a, 0x0e7490, 0.6), 2.1, 1.75, -2.78);
  mon.name = "storypack-analysis-monitor";

  // Fume hood (left wall bay)
  box(THREE, g, 1.6, 2.5, 0.9, benchBody, -4.6, 1.25, -3.2);
  box(THREE, g, 1.4, 0.9, 0.04, glassMat, -4.6, 1.6, -2.74);
  box(THREE, g, 1.5, 0.12, 0.9, std(THREE, 0xf59e0b), -4.6, 2.45, -3.2);
  // Reagent shelves on the back wall
  for (const sy of [2.2, 2.85]) {
    box(THREE, g, 2.6, 0.05, 0.3, steel, -1.0, sy, -3.55);
    for (let b = 0; b < 7; b++) {
      cyl(THREE, g, 0.07, 0.07, 0.22, std(THREE, [0x92400e, 0x1e40af, 0xf8fafc][b % 3], { roughness: 0.3 }), -2.1 + b * 0.36, sy + 0.14, -3.55, 10);
    }
  }
  // Built-in lab door with vision panel + hazard placard frame
  addBuiltInDoor(THREE, g, "lab_door", 4.3, -3.66, { w: 1.1, h: 2.25, frameHex: 0x64748b, slabHex: 0xe2e8f0, windowed: true });
  box(THREE, g, 0.5, 0.5, 0.03, std(THREE, 0xfacc15), 3.0, 2.0, -3.62, 0, 0, Math.PI / 4).name = "storypack-hazard-placard";
  // Ceiling light panels
  for (const lx of [-2.2, 2.2]) box(THREE, g, 1.6, 0.05, 0.8, glow(THREE, 0xffffff, 0xe0f2fe, 1.0), lx, 4.3, -0.8);
  addPractical(THREE, g, "lab-panels", 0xe0f2fe, 2.8, 9.0, 0, 4.0, -0.8);
  addPractical(THREE, g, "lab-liquids", 0x22d3ee, 1.2, 3.5, 0.2, 1.4, -2.2);
}

function buildSupermarketAisle(THREE, g) {
  const floor = std(THREE, 0xf1f5f9, { roughness: 0.28 });
  floor.userData.surfaceKind = "tile";
  const wall = std(THREE, 0xe2e8f0, { roughness: 0.8 });
  const shelfMetal = std(THREE, 0xf8fafc, { roughness: 0.4, metalness: 0.3 });
  const shelfBack = std(THREE, 0xcbd5e1, { roughness: 0.6 });
  const productHues = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x0ea5e9, 0x8b5cf6, 0xec4899, 0xf8fafc];

  box(THREE, g, 9, 0.4, 36, floor, 0, -0.2, -4);
  box(THREE, g, 9, 7, 0.4, wall, 0, 3.3, -19.2);
  box(THREE, g, 0.4, 7, 36, wall, -4.4, 3.3, -4);
  box(THREE, g, 0.4, 7, 36, wall, 4.4, 3.3, -4);
  box(THREE, g, 9, 0.3, 36, std(THREE, 0xf8fafc, { roughness: 0.9 }), 0, 6.4, -4);
  // Floor tile seams
  for (let z = 6; z >= -18; z -= 1.2) box(THREE, g, 8.6, 0.006, 0.03, std(THREE, 0xcbd5e1), 0, 0.003, z);

  // Shelving gondolas both sides (x = ±3.0) with rows of product boxes
  for (const side of [-1, 1]) {
    const sx = side * 3.05;
    box(THREE, g, 0.9, 2.3, 22, shelfBack, sx + side * 0.25, 1.15, -6.5);
    for (const sy of [0.12, 0.62, 1.12, 1.62, 2.12]) {
      box(THREE, g, 0.95, 0.04, 22, shelfMetal, sx, sy, -6.5);
      // Price-strip edge (CanvasTexture labels added in stage-details-storypacks)
      const strip = box(THREE, g, 0.02, 0.07, 22, std(THREE, 0xfef08a), sx - side * 0.48, sy - 0.02, -6.5);
      strip.name = `storypack-price-strip-${side < 0 ? "L" : "R"}`;
    }
    let k = 0;
    for (let z = 4.0; z >= -17.0; z -= 0.42) {
      for (const sy of [0.14, 0.64, 1.14, 1.64]) {
        k++;
        const hue = productHues[(k * 5 + (side > 0 ? 3 : 0)) % productHues.length];
        const tall = 0.24 + (k % 3) * 0.05;
        box(THREE, g, 0.42, tall, 0.34, std(THREE, hue, { roughness: 0.55 }), sx - side * 0.12, sy + tall / 2 + 0.02, z);
      }
    }
  }
  // End-cap aisle number signs hanging from ceiling
  for (const z of [-2.0, -10.0]) {
    box(THREE, g, 0.02, 0.9, 0.02, std(THREE, 0x475569), 0, 5.6, z);
    box(THREE, g, 1.6, 0.6, 0.05, std(THREE, 0x1d4ed8), 0, 4.9, z).name = "storypack-aisle-sign";
  }
  // Long ceiling light strips
  for (const lx of [-1.3, 1.3]) {
    box(THREE, g, 0.22, 0.05, 30, glow(THREE, 0xffffff, 0xf8fafc, 1.25), lx, 6.2, -5);
  }
  for (let z = 2; z >= -16; z -= 6) addPractical(THREE, g, `aisle-strip-${z}`, 0xf8fafc, 2.0, 9.0, 0, 5.6, z);

  // Shopping cart parked near the right shelf (behind the acting lane)
  const cart = new THREE.Group();
  cart.name = "storypack-shopping-cart";
  const wire = std(THREE, 0x9ca3af, { roughness: 0.3, metalness: 0.85 });
  box(THREE, cart, 0.62, 0.04, 0.9, wire, 0, 0.42, 0);
  box(THREE, cart, 0.62, 0.42, 0.03, wire, 0, 0.63, 0.45);
  box(THREE, cart, 0.62, 0.42, 0.03, wire, 0, 0.63, -0.45);
  box(THREE, cart, 0.03, 0.42, 0.9, wire, -0.31, 0.63, 0);
  box(THREE, cart, 0.03, 0.42, 0.9, wire, 0.31, 0.63, 0);
  box(THREE, cart, 0.66, 0.04, 0.04, std(THREE, 0xdc2626), 0, 1.0, 0.55);
  for (const [wx, wz] of [[-0.26, -0.38], [0.26, -0.38], [-0.26, 0.38], [0.26, 0.38]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), std(THREE, 0x111827));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.06, wz);
    cart.add(wheel);
    box(THREE, cart, 0.03, 0.34, 0.03, wire, wx, 0.24, wz);
  }
  cart.position.set(1.9, 0, -1.6);
  cart.rotation.y = -0.35;
  g.add(cart);

  // Built-in STAFF ONLY door at the far end of the aisle
  addBuiltInDoor(THREE, g, "staff_door", 0, -18.98, { w: 1.4, h: 2.4, frameHex: 0x475569, slabHex: 0x94a3b8, windowed: true });
}

function buildStreetFoodCart(THREE, g) {
  const pavement = std(THREE, 0x78716c, { roughness: 0.92 });
  pavement.userData.surfaceKind = "tile";
  const road = std(THREE, 0x292524, { roughness: 0.9 });
  road.userData.surfaceKind = "asphalt";
  const facade = std(THREE, 0xd6c6a8, { roughness: 0.9 });
  const shutter = std(THREE, 0x6b7280, { roughness: 0.6, metalness: 0.4 });
  const cartBody = std(THREE, 0xb91c1c, { roughness: 0.55 });
  const steel = std(THREE, 0xd1d5db, { roughness: 0.25, metalness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.3, roughness: 0.05 });
  const tableTop = std(THREE, 0xf1f5f9, { roughness: 0.6 });
  const stoolRed = std(THREE, 0xdc2626, { roughness: 0.6 });
  const stoolBlue = std(THREE, 0x2563eb, { roughness: 0.6 });

  box(THREE, g, 40, 0.4, 14, pavement, 0, -0.2, 2.0);
  box(THREE, g, 40, 0.4, 10, road, 0, -0.24, 14);
  // Shophouse facade (back) with roller shutters + upper windows
  box(THREE, g, 16, 7.5, 0.4, facade, 0, 3.55, -4.2);
  for (const sx of [-4.8, 0, 4.8]) {
    box(THREE, g, 3.6, 2.6, 0.08, shutter, sx, 1.3, -3.96);
    for (let r = 0; r < 10; r++) box(THREE, g, 3.6, 0.02, 0.1, std(THREE, 0x4b5563), sx, 0.2 + r * 0.25, -3.9);
    box(THREE, g, 1.4, 1.0, 0.06, glow(THREE, 0xfef3c7, 0xf59e0b, 0.45), sx, 4.4, -3.97);
  }
  // Neon sign panel above the cart (texture/emissive in stage-details-storypacks)
  box(THREE, g, 2.8, 0.74, 0.08, std(THREE, 0x1e1b4b), -0.65, 3.15, -3.92).name = "storypack-neon-sign";

  // Thai push-cart (shifted inward so full cart + pot + canopy stay inside 9:16 portrait frame)
  const cx = -1.1;
  const cz = -2.25;
  box(THREE, g, 2.0, 0.85, 0.92, cartBody, cx, 0.62, cz);
  box(THREE, g, 2.1, 0.06, 1.0, steel, cx, 1.07, cz);
  box(THREE, g, 1.2, 0.62, 0.68, glassMat, cx + 0.32, 1.42, cz - 0.05).name = "storypack-glass-cabinet";
  for (let i = 0; i < 3; i++) box(THREE, g, 0.26, 0.12, 0.22, std(THREE, [0xf59e0b, 0x84cc16, 0xf43f5e][i]), cx - 0.02 + i * 0.34, 1.2, cz - 0.05);
  box(THREE, g, 1.2, 0.03, 0.68, steel, cx + 0.32, 1.74, cz - 0.05);
  for (const wx of [cx - 0.72, cx + 0.72]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 18), std(THREE, 0x1f2937));
    wheel.position.set(wx, 0.24, cz + 0.48);
    g.add(wheel);
  }
  // Boiling pot + wok on burner (left end of the cart)
  cyl(THREE, g, 0.19, 0.17, 0.32, steel, cx - 0.68, 1.26, cz - 0.18, 18).name = "storypack-boiling-pot";
  const wok = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std(THREE, 0x27272a, { metalness: 0.6, roughness: 0.4 }));
  wok.position.set(cx - 0.68, 1.36, cz + 0.24);
  wok.name = "storypack-wok";
  g.add(wok);
  // Steam puffs over the pot
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.1 + i * 0.03, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.35 - i * 0.08 }));
    puff.position.set(cx - 0.68 + i * 0.05, 1.55 + i * 0.22, cz - 0.18);
    puff.userData.steam = true;
    g.add(puff);
  }
  // Gas tank tucked beside the cart
  cyl(THREE, g, 0.16, 0.16, 0.48, std(THREE, 0x1d4ed8), cx - 1.18, 0.24, cz + 0.15, 14);
  // Canopy umbrella poles + striped awning
  for (const px of [cx - 0.96, cx + 0.96]) box(THREE, g, 0.05, 1.3, 0.05, steel, px, 1.75, cz - 0.4);
  for (let s = 0; s < 5; s++) {
    box(THREE, g, 0.42, 0.05, 1.2, s % 2 === 0 ? std(THREE, 0xf8fafc) : std(THREE, 0x16a34a), cx - 0.84 + s * 0.42, 2.42, cz - 0.08, 0.12, 0, 0);
  }
  // Menu board on the cart side (texture in stage-details-storypacks)
  box(THREE, g, 0.9, 0.6, 0.04, std(THREE, 0xfef3c7), cx + 0.54, 2.0, cz - 0.44).name = "storypack-menu-board";

  // Folding table + plastic stools (right, brought inward into 9:16 portrait frame)
  const tx = 1.65;
  box(THREE, g, 1.15, 0.05, 0.72, tableTop, tx, 0.72, -1.85);
  for (const [lx, lz] of [[-0.5, -0.28], [0.5, -0.28], [-0.5, 0.28], [0.5, 0.28]]) box(THREE, g, 0.04, 0.7, 0.04, steel, tx + lx, 0.35, -1.85 + lz);
  for (const [sx, mat] of [[tx - 0.7, stoolRed], [tx + 0.7, stoolBlue]]) cyl(THREE, g, 0.19, 0.16, 0.45, mat, sx, 0.23, -1.85, 14);
  cyl(THREE, g, 0.06, 0.05, 0.14, std(THREE, 0xfef3c7), tx - 0.15, 0.82, -1.9, 12);
  cyl(THREE, g, 0.04, 0.04, 0.2, new THREE.MeshStandardMaterial({ color: 0xbbf7d0, transparent: true, opacity: 0.6 }), tx + 0.2, 0.85, -1.8, 10);

  // String bulbs across the front of the facade
  for (let i = 0; i < 14; i++) {
    const bx = -5.2 + i * 0.8;
    const by = 3.0 - Math.sin((i / 13) * Math.PI) * 0.35;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), glow(THREE, 0xfff7d6, 0xfbbf24, 1.4));
    bulb.position.set(bx, by, -3.4);
    g.add(bulb);
  }
  addPractical(THREE, g, "cart-bulb", 0xffc46b, 3.4, 7.0, cx, 2.25, cz + 0.2);
  addPractical(THREE, g, "cart-neon-pink", 0xf472b6, 2.2, 6.0, -0.65, 3.0, -3.4);
  addPractical(THREE, g, "cart-neon-cyan", 0x22d3ee, 1.6, 6.0, 2.4, 3.0, -3.4);
}

function buildMicroscopeView(THREE, g) {
  const platform = std(THREE, 0x0b1a2e, { roughness: 0.3, metalness: 0.4 });
  platform.userData.surfaceKind = "tile";
  const voidMat = new THREE.MeshStandardMaterial({ color: 0x041022, roughness: 1, side: THREE.BackSide ?? 1 });
  const ringMat = glow(THREE, 0x38bdf8, 0x0ea5e9, 1.1);

  // Dark immersive sphere (no visible walls) + glossy acting disc
  const dome = new THREE.Mesh(new THREE.SphereGeometry(24, 32, 16), voidMat);
  dome.position.set(0, 2, -4);
  dome.name = "storypack-micro-void";
  g.add(dome);
  cyl(THREE, g, 6.5, 6.5, 0.3, platform, 0, -0.15, 0.4, 48);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.05, 8, 64), ringMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 0.01, 0.4);
  g.add(rim);

  // Giant lens ring framing the background (eyepiece / zoom circle)
  const lens = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.12, 12, 72), ringMat);
  lens.position.set(0, 3.0, -6.5);
  lens.name = "storypack-lens-ring";
  g.add(lens);
  const lensFill = new THREE.Mesh(new THREE.CircleGeometry(4.1, 64), new THREE.MeshStandardMaterial({ color: 0x0c4a6e, emissive: 0x075985, emissiveIntensity: 0.35, transparent: true, opacity: 0.55 }));
  lensFill.position.set(0, 3.0, -6.6);
  g.add(lensFill);
  // Reticle cross-hair
  box(THREE, g, 8.0, 0.025, 0.02, ringMat, 0, 3.0, -6.45);
  box(THREE, g, 0.025, 8.0, 0.02, ringMat, 0, 3.0, -6.45);

  // Floating cells / particles (all behind the acting lane: z <= -2.2)
  const cellColors = [0x34d399, 0xf472b6, 0xfacc15, 0x60a5fa, 0xa78bfa];
  let s = 17;
  const rnd = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 22; i++) {
    const hue = cellColors[i % cellColors.length];
    const r = 0.18 + rnd() * 0.45;
    const cell = new THREE.Mesh(
      new THREE.SphereGeometry(r, 16, 12),
      new THREE.MeshStandardMaterial({ color: hue, emissive: hue, emissiveIntensity: 0.55, transparent: true, opacity: 0.55, roughness: 0.2 })
    );
    cell.position.set(-5.5 + rnd() * 11, 0.9 + rnd() * 4.6, -2.4 - rnd() * 6);
    cell.userData.floatCell = true;
    g.add(cell);
    const nucleus = new THREE.Mesh(new THREE.SphereGeometry(r * 0.35, 10, 8), std(THREE, 0x0f172a));
    nucleus.position.copy(cell.position);
    g.add(nucleus);
  }

  // Cut-away ingredient layer stack (left): glowing slabs like a cross-section
  const layerHues = [0xfef3c7, 0xf59e0b, 0xb45309, 0x84cc16, 0xef4444];
  layerHues.forEach((hue, i) => {
    const slab = box(THREE, g, 1.7, 0.36, 1.2, glow(THREE, hue, hue, 0.35), -3.9, 0.3 + i * 0.4, -2.6);
    slab.name = `storypack-layer-${i}`;
  });
  // Callout panel frame (right) — texture plates come from stage-details-storypacks
  const callout = box(THREE, g, 2.1, 2.5, 0.06, new THREE.MeshStandardMaterial({ color: 0x0f172a, transparent: true, opacity: 0.75 }), 3.8, 2.0, -2.7);
  callout.name = "storypack-callout-panel";
  const calloutEdge = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 12), ringMat);
  calloutEdge.position.set(2.75, 3.2, -2.66);
  g.add(calloutEdge);
  box(THREE, g, 2.16, 0.04, 0.07, ringMat, 3.8, 3.26, -2.66);
  box(THREE, g, 2.16, 0.04, 0.07, ringMat, 3.8, 0.74, -2.66);

  addPractical(THREE, g, "micro-lens", 0x38bdf8, 3.2, 12.0, 0, 3.0, -4.8);
  addPractical(THREE, g, "micro-cells", 0xa78bfa, 1.8, 8.0, -3.0, 2.0, -3.0);
  addPractical(THREE, g, "micro-callout", 0x34d399, 1.4, 5.0, 3.6, 2.2, -2.0);
}

const BUILDERS = {
  checkpoint_gate: buildCheckpointGate,
  hotel_lobby: buildHotelLobby,
  night_bus_stop: buildNightBusStop,
  security_room: buildSecurityRoom,
  food_factory: buildFoodFactory,
  science_lab: buildScienceLab,
  supermarket_aisle: buildSupermarketAisle,
  street_food_cart: buildStreetFoodCart,
  microscope_view: buildMicroscopeView,
};

/**
 * Build geometry + practical lights for one of the 9 story-pack stages. Returns true if matched.
 */
export function buildStorypackStageGeometry(THREE, stageGroup, name) {
  const builder = BUILDERS[name];
  if (!builder) return false;
  builder(THREE, stageGroup);
  stageGroup.userData.storyPack = STORYPACK_STAGE_CONFIGS[name].pack;
  stageGroup.userData.builtinDoors = STORYPACK_STAGE_CONFIGS[name].builtinDoors.map((d) => d.id);
  return true;
}
