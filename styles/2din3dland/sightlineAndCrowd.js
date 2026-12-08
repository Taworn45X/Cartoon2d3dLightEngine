/**
 * Sight-Line Culling, 3D Foreground Framing & Background Crowd for `2din3dland`.
 *
 * Mirrors `claude-animated-shorts` (`world.ts` sight-line culling, `story.ts` FOREGROUND,
 * and background crowd extras) while keeping pure-JS helpers unit-testable without WebGL.
 */

import { NOINK_LAYER } from "../3d-diorama/stages.js";

/**
 * Pure-JS 3D ray-segment vs AABB slab intersection test.
 * Returns `true` if segment `[p0, p1]` intersects `[boxMin, boxMax]` strictly between `t in [0.06, 0.92]`.
 */
export function segmentIntersectsBox3(p0, p1, boxMin, boxMax) {
  let tMin = 0.06;
  let tMax = 0.92;
  for (let axis = 0; axis < 3; axis++) {
    const start = p0[axis];
    const dir = p1[axis] - start;
    const minB = boxMin[axis];
    const maxB = boxMax[axis];
    if (Math.abs(dir) < 1e-8) {
      if (start < minB || start > maxB) return false;
    } else {
      let t1 = (minB - start) / dir;
      let t2 = (maxB - start) / dir;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return tMax >= tMin;
}

const SKIP_CULL_NAME_RE = /ground|floor|road|asphalt|sky|water|river|skirt|paddy|sidewalk|lane|crosswalk|wall/i;

function computeMeshWorldBox(obj) {
  if (obj?.userData?._cullBox) return obj.userData._cullBox;
  if (!obj?.geometry) return null;
  if (!obj.geometry.boundingBox && typeof obj.geometry.computeBoundingBox === "function") {
    obj.geometry.computeBoundingBox();
  }
  const bb = obj.geometry.boundingBox;
  if (!bb) return null;
  obj.updateWorldMatrix?.(true, false);
  const m = obj.matrixWorld?.elements;
  if (!m) {
    const pos = obj.position || { x: 0, y: 0, z: 0 };
    return {
      min: [bb.min.x + pos.x, bb.min.y + pos.y, bb.min.z + pos.z],
      max: [bb.max.x + pos.x, bb.max.y + pos.y, bb.max.z + pos.z],
    };
  }
  const corners = [
    [bb.min.x, bb.min.y, bb.min.z],
    [bb.max.x, bb.min.y, bb.min.z],
    [bb.min.x, bb.max.y, bb.min.z],
    [bb.max.x, bb.max.y, bb.min.z],
    [bb.min.x, bb.min.y, bb.max.z],
    [bb.max.x, bb.min.y, bb.max.z],
    [bb.min.x, bb.max.y, bb.max.z],
    [bb.max.x, bb.max.y, bb.max.z],
  ];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const [x, y, z] of corners) {
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
    if (wx < min[0]) min[0] = wx;
    if (wy < min[1]) min[1] = wy;
    if (wz < min[2]) min[2] = wz;
    if (wx > max[0]) max[0] = wx;
    if (wy > max[1]) max[1] = wy;
    if (wz > max[2]) max[2] = wz;
  }
  return { min, max };
}

/**
 * Hide macro-world meshes/trees/poles that directly block the camera-to-subject sight line,
 * restoring previously hidden objects first so camera moves never leave holes.
 */
export function cullSightLineBlockers(stageGroup, camPos, targetPos, hiddenSet) {
  if (hiddenSet) {
    for (const prev of hiddenSet) {
      prev.visible = true;
    }
    hiddenSet.clear();
  }
  if (!stageGroup || !camPos || !targetPos) return 0;

  const dx = targetPos[0] - camPos[0];
  const dy = targetPos[1] - camPos[1];
  const dz = targetPos[2] - camPos[2];
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq < 1e-4) return 0;

  let hiddenCount = 0;
  const visit = (node, inCullZone) => {
    if (!node) return;
    const name = String(node.name || "");
    const nextZone = inCullZone || name.startsWith("macro-world") || Boolean(node.userData?.sightLineCullable);
    if (nextZone && node.isMesh && node.visible !== false && !SKIP_CULL_NAME_RE.test(name)) {
      const box = computeMeshWorldBox(node);
      if (box) {
        const cx = (box.min[0] + box.max[0]) * 0.5;
        const cy = (box.min[1] + box.max[1]) * 0.5;
        const cz = (box.min[2] + box.max[2]) * 0.5;
        const tProj = ((cx - camPos[0]) * dx + (cy - camPos[1]) * dy + (cz - camPos[2]) * dz) / lenSq;
        if (tProj > 0.08 && tProj < 0.88 && segmentIntersectsBox3(camPos, targetPos, box.min, box.max)) {
          node.visible = false;
          hiddenSet?.add(node);
          hiddenCount++;
        }
      }
    }
    if (Array.isArray(node.children)) {
      for (const ch of node.children) visit(ch, nextZone);
    }
  };
  visit(stageGroup, false);
  return hiddenCount;
}

/**
 * Create/update a 3D foreground framing prop (`bush`, `leaves`, `cart`, `railing`)
 * tucked into the bottom-right corner at ~0.36x focus distance for shallow-DOF depth.
 */
export function updateForegroundFraming(THREE, scene, camera, rigRef, mode, bounds, t = 0) {
  if (!THREE || !scene || !camera) return null;
  const activeMode = mode === "auto" ? "bush" : mode;
  if (!activeMode || activeMode === "none") {
    if (rigRef?.group) rigRef.group.visible = false;
    return rigRef;
  }

  let rig = rigRef;
  if (!rig || rig.mode !== activeMode) {
    if (rig?.group && rig.group.parent) {
      rig.group.parent.remove(rig.group);
    }
    const g = new THREE.Group();
    g.name = `foreground-framing-${activeMode}`;
    const matDark = new THREE.MeshLambertMaterial({ color: activeMode === "cart" || activeMode === "railing" ? 0x6b4c35 : 0x2f6b3d });
    const matLit = new THREE.MeshLambertMaterial({ color: activeMode === "cart" || activeMode === "railing" ? 0x8c6244 : 0x458b4e });
    if (activeMode === "bush" || activeMode === "leaves") {
      const spheres = [
        [0, 0, 0, 0.32, matDark],
        [-0.22, -0.06, 0.08, 0.24, matLit],
        [0.18, 0.08, -0.06, 0.22, matLit],
      ];
      for (const [x, y, z, r, m] of spheres) {
        const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m);
        mesh.position.set(x, y, z);
        mesh.layers?.set?.(NOINK_LAYER);
        g.add(mesh);
      }
    } else if (activeMode === "cart") {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 0.45), matLit);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), matDark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(-0.28, -0.18, 0);
      box.layers?.set?.(NOINK_LAYER);
      wheel.layers?.set?.(NOINK_LAYER);
      g.add(box, wheel);
    } else {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), matDark);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.08), matLit);
      post.position.set(0.25, -0.25, 0);
      rail.layers?.set?.(NOINK_LAYER);
      post.layers?.set?.(NOINK_LAYER);
      g.add(rail, post);
    }
    scene.add(g);
    rig = { group: g, mode: activeMode };
  }

  const [cx, cy, cz] = bounds?.centroid || [0, 1.1, 0];
  const focusDist = Math.hypot(camera.position.x - cx, camera.position.y - cy, camera.position.z - cz);
  const fgDist = Math.max(1.8, Math.min(3.4, focusDist * 0.36));
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

  const sway = Math.sin(t * 1.4) * 0.025;
  rig.group.visible = true;
  rig.group.position
    .copy(camera.position)
    .addScaledVector(forward, fgDist)
    .addScaledVector(right, 0.52 + sway)
    .addScaledVector(up, -0.68);
  rig.group.quaternion.copy(camera.quaternion);
  return rig;
}

/**
 * Pure-JS deterministic background crowd layout outside the active play zone (`z in [-8.5, -5.0]`).
 */
export function buildCrowdSpecs(stageName, crowdMode, seed = 1) {
  if (!crowdMode || crowdMode === "none") return [];
  const count = crowdMode === "market" ? 4 : crowdMode === "street" ? 3 : 2;
  const roadLike = /street|road|provincial|isaan_village|thai_market/i.test(String(stageName || ""));
  const palette = ["#4c6ef5", "#f06595", "#20c997", "#fcc419", "#ff922b"];
  const specs = [];
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const baseX = roadLike ? side * (3.35 + (i % 2) * 0.85) : side * (2.6 + i * 0.75);
    const z = -5.4 - Math.floor(i / 2) * 1.6;
    const walkSpan = crowdMode === "market" || crowdMode === "street" ? 1.1 : 0.45;
    specs.push({
      id: `crowd-${i}`,
      x: +baseX.toFixed(2),
      z: +z.toFixed(2),
      walkSpan,
      phase: ((seed * 0.37 + i * 0.29) % 1),
      shirt: palette[(seed + i) % palette.length],
    });
  }
  return specs;
}

/**
 * Create a lightweight Three.js background crowd group on `NOINK_LAYER` with gentle walking bob.
 */
export function createBackgroundCrowd(THREE, stageName, crowdMode, seed = 1) {
  const specs = buildCrowdSpecs(stageName, crowdMode, seed);
  if (specs.length === 0) return null;

  const group = new THREE.Group();
  group.name = `crowd-${crowdMode}`;
  const actors = [];

  for (const sp of specs) {
    const cv = document.createElement("canvas");
    cv.width = 160;
    cv.height = 280;
    const g = cv.getContext("2d");
    // Stylized distant silhouette/bean extra with #241726 plum ink
    g.strokeStyle = "#241726";
    g.lineWidth = 5;
    // Legs
    g.beginPath();
    g.moveTo(68, 175);
    g.lineTo(64, 265);
    g.moveTo(92, 175);
    g.lineTo(96, 265);
    g.stroke();
    // Torso
    g.fillStyle = sp.shirt;
    g.beginPath();
    g.roundRect(54, 102, 52, 82, 14);
    g.fill();
    g.stroke();
    // Bean head
    g.fillStyle = "#f7d6b8";
    g.beginPath();
    g.ellipse(80, 72, 26, 24, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(0.95, 1.65);
    geo.translate(0, 0.825, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(sp.x, 0, sp.z);
    mesh.layers?.set?.(NOINK_LAYER);
    mesh.userData.noInk = true;
    group.add(mesh);
    actors.push({ mesh, spec: sp, tex, mat, geo });
  }

  return {
    group,
    update(t, camera) {
      for (const a of actors) {
        const u = t * 1.1 + a.spec.phase * Math.PI * 2;
        a.mesh.position.z = a.spec.z + Math.sin(u) * a.spec.walkSpan;
        a.mesh.position.y = Math.abs(Math.sin(u * 2.2)) * 0.04;
        if (camera) {
          a.mesh.rotation.y = Math.atan2(camera.position.x - a.mesh.position.x, camera.position.z - a.mesh.position.z);
        }
      }
    },
    dispose() {
      for (const a of actors) {
        a.geo.dispose();
        a.mat.dispose();
        a.tex.dispose();
      }
    },
  };
}
