/**
 * World-Space 2D Cartoon FX Cards for `2din3dland` (`NOINK_LAYER`).
 *
 * Inspired by `claude-animated-shorts` (`cast.ts` + `toon.ts`):
 * - Unlit 2D Canvas cards with `#241726` plum ink outlines placed directly at
 *   impact/action coordinates in 3D world space (never outlined by world InkPass).
 * - Auto-triggers from live `solved.actorStates` plus explicit `shot.fxCards[]`.
 */

import { NOINK_LAYER } from "../3d-diorama/stages.js";

export const VALID_FX_CARD_TYPES = Object.freeze(["burst", "stars", "splash", "notes", "dust"]);

const PLUM_INK = "#241726";

/**
 * Collect active 2D FX card events for the current frame (pure-JS, zero Three.js dependency).
 *
 * @param {object|null} shot
 * @param {object|null} solved - Output of `evaluateShotInteractions`
 * @param {number} progress - Normalized shot progress [0..1]
 * @param {Map|null} [actorBasePlacements]
 * @returns {Array<{id:string,type:string,x:number,y:number,z:number,phase:number,scale:number}>}
 */
export function collectActiveFxCards(shot, solved, progress, actorBasePlacements = null) {
  const p = Math.max(0, Math.min(1, Number(progress ?? 0)));
  const events = [];

  if (solved?.actorStates) {
    for (const [aid, st] of solved.actorStates.entries()) {
      const act = st.activeAction;
      const ap = Number(st.actionProgress ?? 0);
      const base = actorBasePlacements?.get?.(aid);
      const expr = st.expression || base?.actor?.expression || null;

      if ((act === "shove" || act === "sword_clash" || act === "punch_flurry") && ap >= 0.30 && ap <= 0.72) {
        events.push({
          id: `auto:burst:${aid}`,
          type: "burst",
          x: st.x + Math.sin(st.rotationY || 0) * 0.45,
          y: st.y + 1.25,
          z: st.z + Math.cos(st.rotationY || 0) * 0.45,
          phase: (ap - 0.30) / 0.42,
          scale: 1.05,
        });
      } else if ((st.hitReact?.amount ?? 0) > 0.15) {
        events.push({
          id: `auto:hit:${aid}`,
          type: "burst",
          x: st.x,
          y: st.y + 1.32,
          z: st.z + 0.15,
          phase: Math.min(1, st.hitReact.amount),
          scale: 0.9,
        });
      }

      if (((act === "knockback" || act === "fall_down") && ap >= 0.35) || expr === "shock") {
        events.push({
          id: `auto:stars:${aid}`,
          type: "stars",
          x: st.x,
          y: st.y + 2.05,
          z: st.z + 0.1,
          phase: (p * 2.5) % 1,
          scale: 0.85,
        });
      }

      if (act === "drop_spill" && ap >= 0.40 && ap <= 0.85) {
        events.push({
          id: `auto:splash:${aid}`,
          type: "splash",
          x: st.x + Math.sin(st.rotationY || 0) * 0.35,
          y: st.y + 0.38,
          z: st.z + Math.cos(st.rotationY || 0) * 0.35,
          phase: (ap - 0.40) / 0.45,
          scale: 1.0,
        });
      }

      if (act === "mor_lam_dance" || act === "fon_dance" || st.pose === "cheering") {
        events.push({
          id: `auto:notes:${aid}`,
          type: "notes",
          x: st.x + 0.35,
          y: st.y + 1.95,
          z: st.z + 0.08,
          phase: (p * 2.0) % 1,
          scale: 0.85,
        });
      }

      if (st.isWalking && (act === "run" || st.pose === "running")) {
        events.push({
          id: `auto:dust:${aid}`,
          type: "dust",
          x: st.x - Math.sin(st.rotationY || 0) * 0.35,
          y: st.y + 0.25,
          z: st.z - Math.cos(st.rotationY || 0) * 0.35,
          phase: (p * 4.0) % 1,
          scale: 0.8,
        });
      }
    }
  }

  const explicit = Array.isArray(shot?.fxCards) ? shot.fxCards : [];
  explicit.forEach((fx, idx) => {
    if (!fx || !VALID_FX_CARD_TYPES.includes(fx.type)) return;
    const at = Number(fx.at ?? 0);
    const dur = Math.max(0.05, Number(fx.dur ?? 0.45));
    if (p < at || p > at + dur) return;
    const phase = Math.max(0, Math.min(1, (p - at) / dur));
    let x = Number(fx.x ?? 0);
    let y = Number(fx.y ?? 1.35);
    let z = Number(fx.z ?? 0.2);
    if (fx.target && solved?.actorStates?.has(fx.target)) {
      const tgt = solved.actorStates.get(fx.target);
      if (fx.x === undefined) x = tgt.x;
      if (fx.y === undefined) y = tgt.y + (fx.type === "dust" || fx.type === "splash" ? 0.32 : 1.75);
      if (fx.z === undefined) z = tgt.z + 0.12;
    }
    events.push({
      id: `explicit:${idx}:${fx.type}`,
      type: fx.type,
      x,
      y,
      z,
      phase,
      scale: Number(fx.scale ?? 1.0),
    });
  });

  return events;
}

/**
 * Draw a 2D cartoon FX sprite onto an HTMLCanvasElement (`size x size`).
 */
export function drawFxCardCanvas(type, phase, size = 256) {
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const g = cv.getContext("2d");
  const cx = size * 0.5;
  const cy = size * 0.5;
  const u = Math.max(0, Math.min(1, Number(phase ?? 0.5)));

  g.clearRect(0, 0, size, size);
  g.lineJoin = "round";
  g.lineCap = "round";

  if (type === "burst") {
    const rays = 9;
    const outerR = size * (0.34 + 0.12 * Math.sin(u * Math.PI));
    const innerR = size * 0.16;
    g.beginPath();
    for (let i = 0; i < rays * 2; i++) {
      const ang = (i * Math.PI) / rays + u * 0.35;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fillStyle = "#ffe066";
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = PLUM_INK;
    g.stroke();
  } else if (type === "stars") {
    const pts = [
      { x: cx - 54, y: cy - 16 + Math.sin(u * Math.PI * 2) * 12, r: 24, c: "#ffd43b" },
      { x: cx + 48, y: cy - 28 - Math.sin(u * Math.PI * 2) * 12, r: 20, c: "#ffec99" },
      { x: cx + 4, y: cy + 36 + Math.cos(u * Math.PI * 2) * 10, r: 16, c: "#ffe066" },
    ];
    for (const s of pts) {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + u * 1.4;
        const rad = i % 2 === 0 ? s.r : s.r * 0.38;
        const px = s.x + Math.cos(ang) * rad;
        const py = s.y + Math.sin(ang) * rad;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = s.c;
      g.fill();
      g.lineWidth = 4.5;
      g.strokeStyle = PLUM_INK;
      g.stroke();
    }
  } else if (type === "splash") {
    const spread = 0.55 + u * 0.45;
    const drops = [
      [-55, -24, 14],
      [-26, -54, 16],
      [24, -52, 15],
      [56, -20, 13],
      [0, -34, 20],
    ];
    for (const [dx, dy, r] of drops) {
      g.beginPath();
      g.arc(cx + dx * spread, cy + dy * spread, r, 0, Math.PI * 2);
      g.fillStyle = "#f2b880";
      g.fill();
      g.lineWidth = 4.5;
      g.strokeStyle = PLUM_INK;
      g.stroke();
    }
  } else if (type === "notes") {
    const lift = u * 26;
    const drawNote = (nx, ny, col) => {
      g.beginPath();
      g.ellipse(nx, ny, 15, 11, -0.35, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.lineWidth = 4.5;
      g.strokeStyle = PLUM_INK;
      g.stroke();
      g.beginPath();
      g.moveTo(nx + 12, ny - 2);
      g.lineTo(nx + 12, ny - 48);
      g.lineTo(nx + 34, ny - 40);
      g.stroke();
    };
    drawNote(cx - 34, cy + 24 - lift, "#74c0fc");
    drawNote(cx + 26, cy + 8 - lift * 0.7, "#ff8787");
  } else if (type === "dust") {
    const spread = 0.4 + u * 0.6;
    const puffs = [
      [-36 * spread, 12 - u * 16, 26 * (1 - u * 0.25)],
      [0, 6 - u * 22, 32 * (1 - u * 0.25)],
      [34 * spread, 14 - u * 14, 22 * (1 - u * 0.25)],
    ];
    for (const [px, py, r] of puffs) {
      if (r <= 2) continue;
      g.beginPath();
      g.arc(cx + px, cy + py, r, 0, Math.PI * 2);
      g.fillStyle = "rgba(244, 238, 225, 0.9)";
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = PLUM_INK;
      g.stroke();
    }
  }

  return cv;
}

/**
 * Sync active FX card meshes in `group` for the current frame.
 */
export function updateFxCardMeshes(THREE, group, pool, events, camera) {
  if (!THREE || !group || !pool) return;
  for (const mesh of pool.values()) {
    mesh.visible = false;
  }
  if (!Array.isArray(events) || events.length === 0) return;

  for (const ev of events) {
    let mesh = pool.get(ev.id);
    if (!mesh) {
      const geo = new THREE.PlaneGeometry(0.95, 0.95);
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        alphaTest: 0.08,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      mesh = new THREE.Mesh(geo, mat);
      mesh.name = `fx-card-${ev.id}`;
      mesh.userData.noInk = true;
      mesh.layers?.set?.(NOINK_LAYER);
      mesh.renderOrder = 2;
      group.add(mesh);
      pool.set(ev.id, mesh);
    }
    const qPhase = Math.round(ev.phase * 6) / 6;
    if (mesh.userData.lastQPhase !== qPhase || !mesh.material.map) {
      const cv = drawFxCardCanvas(ev.type, qPhase, 256);
      if (mesh.material.map) mesh.material.map.dispose();
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      mesh.material.map = tex;
      mesh.material.needsUpdate = true;
      mesh.userData.lastQPhase = qPhase;
    }
    mesh.visible = true;
    mesh.position.set(ev.x, ev.y, ev.z);
    mesh.scale.setScalar(ev.scale || 1.0);
    if (camera) {
      mesh.quaternion.copy(camera.quaternion);
    }
  }
}
