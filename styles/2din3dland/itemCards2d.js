/**
 * 2D World-Space Item Cards & Smooth Hand-Over Interpolation for `2din3dland`.
 *
 * Keeps unowned tabletop/ground items and mid-transfer `hand_over` props in the
 * exact same `#241726` plum-ink 2D cartoon style as `character2d.js` (`NOINK_LAYER`),
 * eliminating jarring 3D-to-2D style pops and mid-air teleports.
 */

import { NOINK_LAYER } from "../3d-diorama/stages.js";

const PLUM_INK = "#241726";

/**
 * Pure-JS interpolation between giver's hand and receiver's hand during `hand_over`
 * (`u in [0.35..0.65]`). Returns `{ active, pos: [x, y, z] }`.
 */
export function computeHandOverBridgePos(giverState, receiverState, actionProgress) {
  if (!giverState || !receiverState) return { active: false, pos: [0, 1.0, 0] };
  const u = Math.max(0, Math.min(1, Number(actionProgress ?? 0)));
  if (u < 0.35 || u > 0.65) return { active: false, pos: [0, 1.0, 0] };
  const k = (u - 0.35) / 0.30;
  const smooth = k * k * (3 - 2 * k);
  const gx = giverState.x + (giverState.x <= receiverState.x ? 0.34 : -0.34);
  const rx = receiverState.x + (receiverState.x >= giverState.x ? -0.34 : 0.34);
  const x = gx + (rx - gx) * smooth;
  const y = 1.06 + Math.sin(smooth * Math.PI) * 0.08;
  const z = giverState.z + (receiverState.z - giverState.z) * smooth + 0.05;
  return { active: true, pos: [x, y, z] };
}

/**
 * Draw a 2D plum-ink cartoon item sprite on Canvas2D.
 */
export function drawItemCardCanvas(itemType, size = 192) {
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const g = cv.getContext("2d");
  const cx = size * 0.5;
  const cy = size * 0.5;

  g.clearRect(0, 0, size, size);
  g.lineWidth = 5;
  g.lineJoin = "round";
  g.lineCap = "round";
  g.strokeStyle = PLUM_INK;

  const t = String(itemType || "gift_box");
  if (t === "coffee_cup") {
    g.fillStyle = "#f4a261";
    g.beginPath();
    g.moveTo(cx - 26, cy - 22);
    g.lineTo(cx + 26, cy - 22);
    g.lineTo(cx + 20, cy + 36);
    g.lineTo(cx - 20, cy + 36);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#fff8ee";
    g.fillRect(cx - 28, cy - 30, 56, 10);
    g.strokeRect(cx - 28, cy - 30, 56, 10);
    g.beginPath();
    g.moveTo(cx + 4, cy - 30);
    g.lineTo(cx + 12, cy - 54);
    g.stroke();
  } else if (t === "phone") {
    g.fillStyle = "#334155";
    g.beginPath();
    g.roundRect(cx - 22, cy - 38, 44, 76, 8);
    g.fill();
    g.stroke();
    g.fillStyle = "#74c0fc";
    g.fillRect(cx - 16, cy - 28, 32, 52);
  } else if (t === "book") {
    g.fillStyle = "#4dabf7";
    g.beginPath();
    g.roundRect(cx - 30, cy - 24, 60, 48, 5);
    g.fill();
    g.stroke();
    g.fillStyle = "#fff9db";
    g.fillRect(cx - 24, cy - 18, 48, 8);
  } else if (t === "bottle_beer" || t === "bottle_liquor") {
    g.fillStyle = t === "bottle_beer" ? "#74b816" : "#a0522d";
    g.beginPath();
    g.roundRect(cx - 15, cy - 12, 30, 50, 6);
    g.fill();
    g.stroke();
    g.fillRect(cx - 7, cy - 38, 14, 28);
    g.strokeRect(cx - 7, cy - 38, 14, 28);
  } else if (t === "key") {
    g.fillStyle = "#ffd43b";
    g.beginPath();
    g.arc(cx - 20, cy, 14, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(cx - 6, cy);
    g.lineTo(cx + 32, cy);
    g.lineTo(cx + 32, cy + 12);
    g.moveTo(cx + 20, cy);
    g.lineTo(cx + 20, cy + 10);
    g.stroke();
  } else {
    // Default gift_box / package
    g.fillStyle = "#ff8787";
    g.beginPath();
    g.roundRect(cx - 28, cy - 24, 56, 52, 6);
    g.fill();
    g.stroke();
    g.fillStyle = "#ffd43b";
    g.fillRect(cx - 6, cy - 24, 12, 52);
    g.fillRect(cx - 28, cy - 6, 56, 12);
    g.strokeRect(cx - 28, cy - 24, 56, 52);
  }
  return cv;
}

/**
 * Update 2D world-space item cards (both resting items and mid-hand_over bridges).
 */
export function updateWorldItemCards2D(THREE, group, pool, itemStates, itemTypes, solved, camera) {
  if (!THREE || !group || !pool) return;
  for (const m of pool.values()) m.visible = false;

  const ensureCard = (key, itemType) => {
    let mesh = pool.get(key);
    if (!mesh) {
      const geo = new THREE.PlaneGeometry(0.55, 0.55);
      const cv = drawItemCardCanvas(itemType, 192);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.1,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      mesh = new THREE.Mesh(geo, mat);
      mesh.userData.noInk = true;
      mesh.layers?.set?.(NOINK_LAYER);
      mesh.renderOrder = 1.5;
      group.add(mesh);
      pool.set(key, mesh);
    }
    return mesh;
  };

  if (itemStates) {
    for (const [itemId, itState] of itemStates.entries()) {
      if (itState.owner) continue;
      const rType = itemTypes?.get?.(itemId) || itState.type || "gift_box";
      const mesh = ensureCard(`rest:${itemId}`, rType);
      mesh.visible = true;
      mesh.position.set(itState.restPos[0], itState.restPos[1] + 0.18, itState.restPos[2]);
      if (camera) mesh.quaternion.copy(camera.quaternion);
    }
  }

  if (solved?.actorStates) {
    for (const [aid, st] of solved.actorStates.entries()) {
      if (st.activeAction !== "hand_over" || !st.activeTarget) continue;
      const recv = solved.actorStates.get(st.activeTarget);
      const bridge = computeHandOverBridgePos(st, recv, st.actionProgress);
      if (!bridge.active) continue;
      const rType = st.activeObject ? (itemTypes?.get?.(st.activeObject) || "gift_box") : "gift_box";
      const mesh = ensureCard(`bridge:${aid}`, rType);
      mesh.visible = true;
      mesh.position.set(...bridge.pos);
      if (camera) mesh.quaternion.copy(camera.quaternion);
    }
  }
}
