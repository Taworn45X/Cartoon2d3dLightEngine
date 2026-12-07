/**
 * 3D Stage Spatial NavMap, Road-Lane Alignment & Deterministic 2D A* Pathfinder.
 *
 * Gives both the runtime solver (`interactions.js`) and QA checkers (`composition.mjs`)
 * real spatial awareness of each stage:
 * - Walkable zones (road, sidewalk, crosswalk, plaza, dirt)
 * - Road lanes (axis, lane center, width, valid travel span, direction)
 * - Static stage obstacles (buildings, stalls, poles, clocktowers)
 * - Automatic obstacle-avoiding A* pathfinding + line-of-sight smoothing
 */

const STAGE_NAVMAPS = Object.freeze({
  isaan_road: {
    walkableZones: [
      { id: "highway_surface", kind: "road", minX: -4.6, maxX: 4.6, minZ: -44, maxZ: 22 },
      { id: "left_shoulder", kind: "sidewalk", minX: -7.2, maxX: -4.6, minZ: -44, maxZ: 22 },
      { id: "right_shoulder", kind: "sidewalk", minX: 4.6, maxX: 7.2, minZ: -44, maxZ: 22 },
    ],
    roadLanes: [
      { id: "left_lane", axis: "z", center: -2.15, width: 4.1, minSpan: -42, maxSpan: 20, direction: 1 },
      { id: "right_lane", axis: "z", center: 2.15, width: 4.1, minSpan: -42, maxSpan: 20, direction: -1 },
    ],
    clearZones: [
      { id: "t_junction", x: 0, z: -44, radius: 3.0 },
    ],
    staticObstacles: [
      { id: "sign_left", x: -6.2, z: -5.8, w: 1.9, d: 0.8 },
      { id: "sala_left", x: -7.8, z: -7.8, w: 2.4, d: 2.2 },
      { id: "pole_right_1", x: 6.2, z: -8.8, w: 0.6, d: 0.6 },
    ],
  },
  isaan_village: {
    walkableZones: [
      { id: "village_dirt_road", kind: "dirt", minX: -4.8, maxX: 4.8, minZ: -42, maxZ: 20 },
      { id: "village_yard_left", kind: "plaza", minX: -7.8, maxX: -4.8, minZ: -14, maxZ: 8 },
      { id: "village_yard_right", kind: "plaza", minX: 4.8, maxX: 7.8, minZ: -14, maxZ: 8 },
    ],
    roadLanes: [
      { id: "village_lane", axis: "z", center: 0, width: 6.4, minSpan: -40, maxSpan: 18, direction: 1 },
    ],
    clearZones: [
      { id: "t_junction", x: 0, z: -44, radius: 3.0 },
    ],
    staticObstacles: [
      { id: "noodle_stall", x: 3.1, z: -2.4, w: 2.2, d: 1.4 },
      { id: "sala_pillar_l", x: -2.8, z: -5.2, w: 1.4, d: 1.4 },
      { id: "sala_pillar_r", x: 2.8, z: -5.2, w: 1.4, d: 1.4 },
    ],
  },
  provincial_town: {
    walkableZones: [
      { id: "town_avenue", kind: "road", minX: -4.6, maxX: 4.6, minZ: -44, maxZ: 20 },
      { id: "crosswalk", kind: "crosswalk", minX: -5.6, maxX: 5.6, minZ: -0.6, maxZ: 2.4 },
      { id: "sidewalk_left", kind: "sidewalk", minX: -7.4, maxX: -4.6, minZ: -44, maxZ: 20 },
      { id: "sidewalk_right", kind: "sidewalk", minX: 4.6, maxX: 7.4, minZ: -44, maxZ: 20 },
    ],
    roadLanes: [
      { id: "left_lane", axis: "z", center: -2.15, width: 4.1, minSpan: -42, maxSpan: 18, direction: 1 },
      { id: "right_lane", axis: "z", center: 2.15, width: 4.1, minSpan: -42, maxSpan: 18, direction: -1 },
    ],
    clearZones: [
      { id: "crosswalk_center", x: 0, z: 0.9, radius: 3.0 },
      { id: "t_junction", x: 0, z: -44, radius: 3.0 },
    ],
    staticObstacles: [
      { id: "clocktower_base", x: 0, z: -12.5, w: 2.6, d: 2.6 },
      { id: "shophouse_row_l", x: -9.6, z: -6.0, w: 3.2, d: 22.0 },
      { id: "shophouse_row_r", x: 9.6, z: -6.0, w: 3.2, d: 22.0 },
    ],
  },
  street: {
    walkableZones: [
      { id: "street_road", kind: "road", minX: -4.6, maxX: 4.6, minZ: -42, maxZ: 20 },
      { id: "sidewalk_left", kind: "sidewalk", minX: -7.2, maxX: -4.6, minZ: -42, maxZ: 20 },
      { id: "sidewalk_right", kind: "sidewalk", minX: 4.6, maxX: 7.2, minZ: -42, maxZ: 20 },
    ],
    roadLanes: [
      { id: "left_lane", axis: "z", center: -2.15, width: 4.1, minSpan: -40, maxSpan: 18, direction: 1 },
      { id: "right_lane", axis: "z", center: 2.15, width: 4.1, minSpan: -40, maxSpan: 18, direction: -1 },
    ],
    clearZones: [
      { id: "t_junction", x: 0, z: -44, radius: 3.0 },
    ],
    staticObstacles: [],
  },
  convenience_store: {
    walkableZones: [
      { id: "store_floor", kind: "tile", minX: -5.85, maxX: 5.85, minZ: -3.1, maxZ: 6.0 },
      { id: "left_doorway_portal", kind: "portal", minX: -6.5, maxX: -5.6, minZ: -0.45, maxZ: 1.65 },
      { id: "exterior_sidewalk", kind: "sidewalk", minX: -9.8, maxX: -6.25, minZ: -6.0, maxZ: 6.0 },
    ],
    portals: [
      {
        id: "left_doorway",
        kind: "doorway",
        side: "left",
        x: -6.1,
        z: 0.6,
        minZ: -0.6,
        maxZ: 1.8,
        width: 2.4,
        height: 2.5,
        outside: [-7.4, 0.6],
        inside: [-4.8, 0.6],
      },
    ],
    roadLanes: [],
    clearZones: [
      { id: "left_doorway_clear", x: -6.1, z: 0.6, radius: 1.4 },
    ],
    staticObstacles: [
      { id: "left_wall_back", x: -6.1, z: -5.55, w: 0.45, d: 9.9 },
      { id: "left_wall_front", x: -6.1, z: 6.15, w: 0.45, d: 8.7 },
      { id: "checkout_counter", x: -1.88, z: -2.05, w: 1.4, d: 0.85 },
      { id: "snack_rack_1", x: 1.84, z: -2.05, w: 1.3, d: 0.7 },
      { id: "snack_rack_2", x: 3.25, z: -2.65, w: 1.3, d: 0.7 },
    ],
  },
  thai_market: {
    walkableZones: [
      { id: "market_pedestrian_lane", kind: "plaza", minX: -2.4, maxX: 2.4, minZ: -44, maxZ: 18 },
      { id: "market_apron_front", kind: "plaza", minX: -3.2, maxX: 3.2, minZ: -1.2, maxZ: 12 },
    ],
    roadLanes: [],
    clearZones: [
      { id: "market_center_lane", x: 0, z: 0.6, radius: 2.2 },
      { id: "t_junction", x: 0, z: -44, radius: 3.0 },
    ],
    staticObstacles: [
      { id: "market_row_left", x: -3.75, z: -9.0, w: 1.8, d: 15.2 },
      { id: "market_row_right", x: 3.75, z: -9.0, w: 1.8, d: 15.2 },
      { id: "market_arch_l", x: -2.75, z: -4.2, w: 0.45, d: 0.45 },
      { id: "market_arch_r", x: 2.75, z: -4.2, w: 0.45, d: 0.45 },
      { id: "market_bin_l", x: -2.65, z: -0.8, w: 0.55, d: 0.55 },
    ],
  },
});

/**
 * Fetch spatial navigation map for a stage (or null if stage has no explicit navmap).
 */
export function getStageNavMap(stageName = "") {
  return STAGE_NAVMAPS[stageName] || null;
}

/**
 * Check if a point (x, z) is inside any walkable zone of `navMap`.
 */
export function isPointWalkable(x, z, navMap) {
  if (!navMap || !Array.isArray(navMap.walkableZones) || navMap.walkableZones.length === 0) {
    return true;
  }
  for (const zone of navMap.walkableZones) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return true;
    }
  }
  return false;
}

/**
 * Clamp (x, z) to the nearest point inside `navMap.walkableZones`.
 */
export function clampToWalkable(x, z, navMap) {
  if (!navMap || !Array.isArray(navMap.walkableZones) || navMap.walkableZones.length === 0) {
    return [x, z];
  }
  if (isPointWalkable(x, z, navMap)) return [x, z];

  let bestX = x;
  let bestZ = z;
  let bestDistSq = Infinity;
  for (const zone of navMap.walkableZones) {
    const cx = Math.max(zone.minX, Math.min(zone.maxX, x));
    const cz = Math.max(zone.minZ, Math.min(zone.maxZ, z));
    const d2 = (cx - x) ** 2 + (cz - z) ** 2;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestX = cx;
      bestZ = cz;
    }
  }
  return [bestX, bestZ];
}

/**
 * Evaluate whether a vehicle trajectory `from -> to` aligns with a real road lane in `navMap`.
 * Catches sideways cross-lane driving (e.g. driving along X across a Z-axis highway) or off-road drift.
 */
export function evaluateLaneAlignment(fromPt, toPt, navMap) {
  if (!navMap || !Array.isArray(navMap.roadLanes) || navMap.roadLanes.length === 0) {
    return { ok: true, alignedLane: null, reason: null };
  }
  const dx = Number(toPt[0]) - Number(fromPt[0]);
  const dz = Number(toPt[1]) - Number(fromPt[1]);
  const dist = Math.hypot(dx, dz);
  if (dist < 0.25) {
    return { ok: true, alignedLane: navMap.roadLanes[0], reason: null };
  }

  let bestLane = null;
  let bestLateralErr = Infinity;
  let bestAngleDeg = 90;

  for (const lane of navMap.roadLanes) {
    const isZ = lane.axis === "z";
    const along = Math.abs(isZ ? dz : dx);
    const cross = Math.abs(isZ ? dx : dz);
    const angleDeg = (Math.atan2(cross, Math.max(1e-5, along)) * 180) / Math.PI;
    const midLateral = isZ ? (fromPt[0] + toPt[0]) * 0.5 : (fromPt[1] + toPt[1]) * 0.5;
    const lateralErr = Math.abs(midLateral - lane.center);
    if (angleDeg < bestAngleDeg || (Math.abs(angleDeg - bestAngleDeg) < 2 && lateralErr < bestLateralErr)) {
      bestAngleDeg = angleDeg;
      bestLateralErr = lateralErr;
      bestLane = lane;
    }
  }

  // Reject trajectories angled > 35 deg off the road lane axis (e.g. driving sideways across a highway)
  if (bestAngleDeg > 35) {
    return {
      ok: false,
      alignedLane: bestLane,
      angleDeg: bestAngleDeg,
      reason: `Vehicle trajectory angle is ${bestAngleDeg.toFixed(1)} deg off road lane "${bestLane.id}" (axis=${bestLane.axis}); vehicles should travel along the road lane instead of crossing sideways.`,
    };
  }

  // Reject trajectories whose midpoint sits far outside the road lane width
  const maxLateral = (bestLane.width * 0.5) + 1.25;
  if (bestLateralErr > maxLateral) {
    return {
      ok: false,
      alignedLane: bestLane,
      angleDeg: bestAngleDeg,
      reason: `Vehicle trajectory midpoint deviates ${bestLateralErr.toFixed(2)}m from lane "${bestLane.id}" (center=${bestLane.center}).`,
    };
  }

  return { ok: true, alignedLane: bestLane, angleDeg: bestAngleDeg, reason: null };
}

/**
 * Lock a vehicle polyline strictly onto its aligned road-lane spline (fixed lane center)
 * to eliminate unconstrained lateral drift.
 */
export function snapPolylineToLaneSpline(polyline, navMap) {
  if (!Array.isArray(polyline) || polyline.length < 2 || !navMap?.roadLanes?.length) {
    return polyline;
  }
  const start = polyline[0];
  const end = polyline[polyline.length - 1];
  const check = evaluateLaneAlignment(start, end, navMap);
  if (!check.ok || !check.alignedLane) return polyline;

  const lane = check.alignedLane;
  return polyline.map(([px, pz]) => {
    if (lane.axis === "z") {
      const clampedZ = Math.max(lane.minSpan, Math.min(lane.maxSpan, pz));
      return [lane.center, clampedZ];
    }
    const clampedX = Math.max(lane.minSpan, Math.min(lane.maxSpan, px));
    return [clampedX, lane.center];
  });
}

/**
 * Check if a static prop/parked vehicle violates a 3.0m crosswalk/junction clear zone.
 */
export function isInsideJunctionClearZone(x, z, navMap, pad = 0) {
  if (!navMap || !Array.isArray(navMap.clearZones)) return false;
  for (const cz of navMap.clearZones) {
    if (Math.hypot(x - cz.x, z - cz.z) < (cz.radius ?? 3.0) + pad) return true;
  }
  return false;
}

function pointHitsObstacle(x, z, obstacles, pad = 0.48) {
  for (const o of obstacles) {
    const hw = (o.w ?? 1.0) * 0.5 + pad;
    const hd = (o.d ?? 1.0) * 0.5 + pad;
    if (Math.abs(x - o.x) < hw && Math.abs(z - o.z) < hd) {
      return true;
    }
  }
  return false;
}

function segmentClear(a, b, obstacles, pad = 0.45) {
  const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(2, Math.ceil(dist / 0.35));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = a[0] + (b[0] - a[0]) * t;
    const z = a[1] + (b[1] - a[1]) * t;
    if (pointHitsObstacle(x, z, obstacles, pad)) return false;
  }
  return true;
}

/**
 * Deterministic 2D Grid A* pathfinder with line-of-sight smoothing.
 * Returns intermediate waypoints `[[x, z], ...]` (excluding start and end),
 * or `[]` if the direct straight line is already clear.
 *
 * @param {[number, number]} start
 * @param {[number, number]} end
 * @param {Array<{x:number,z:number,w:number,d:number}>} obstacles
 * @param {object} [opts]
 */
export function findObstacleFreePath(start, end, obstacles = [], opts = {}) {
  if (!Array.isArray(obstacles) || obstacles.length === 0) return [];
  const pad = Number(opts.pad ?? 0.46);
  if (segmentClear(start, end, obstacles, pad)) return [];

  const cellSize = Number(opts.cellSize ?? 0.5);
  const margin = 4.0;
  const minX = Math.min(start[0], end[0]) - margin;
  const maxX = Math.max(start[0], end[0]) + margin;
  const minZ = Math.min(start[1], end[1]) - margin;
  const maxZ = Math.max(start[1], end[1]) + margin;

  const cols = Math.min(64, Math.max(8, Math.ceil((maxX - minX) / cellSize) + 1));
  const rows = Math.min(64, Math.max(8, Math.ceil((maxZ - minZ) / cellSize) + 1));

  const toGrid = (pt) => [
    Math.max(0, Math.min(cols - 1, Math.round((pt[0] - minX) / cellSize))),
    Math.max(0, Math.min(rows - 1, Math.round((pt[1] - minZ) / cellSize))),
  ];
  const toWorld = (gx, gz) => [minX + gx * cellSize, minZ + gz * cellSize];
  const keyOf = (gx, gz) => gz * cols + gx;

  const [sx, sz] = toGrid(start);
  const [ex, ez] = toGrid(end);
  const startKey = keyOf(sx, sz);
  const endKey = keyOf(ex, ez);
  if (startKey === endKey) return [];

  const gScore = new Map([[startKey, 0]]);
  const fScore = new Map([[startKey, Math.hypot(ex - sx, ez - sz)]]);
  const cameFrom = new Map();
  const openSet = new Set([startKey]);
  const closedSet = new Set();

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
  ];

  let found = false;
  let iters = 0;
  const maxIters = cols * rows * 2;

  while (openSet.size > 0 && iters++ < maxIters) {
    let curKey = -1;
    let bestF = Infinity;
    for (const k of openSet) {
      const f = fScore.get(k) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        curKey = k;
      }
    }
    if (curKey === endKey) {
      found = true;
      break;
    }
    openSet.delete(curKey);
    closedSet.add(curKey);

    const cx = curKey % cols;
    const cz = Math.floor(curKey / cols);
    const curG = gScore.get(curKey) ?? Infinity;

    for (const [dx, dz, cost] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const nKey = keyOf(nx, nz);
      if (closedSet.has(nKey)) continue;

      if (nKey !== endKey) {
        const [wx, wz] = toWorld(nx, nz);
        if (pointHitsObstacle(wx, wz, obstacles, pad)) continue;
        if (opts.navMap && !isPointWalkable(wx, wz, opts.navMap)) continue;
      }

      const tentativeG = curG + cost;
      if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
        cameFrom.set(nKey, curKey);
        gScore.set(nKey, tentativeG);
        fScore.set(nKey, tentativeG + Math.hypot(ex - nx, ez - nz));
        openSet.add(nKey);
      }
    }
  }

  if (!found) return [];

  // Reconstruct raw path
  const raw = [];
  let k = endKey;
  while (k !== undefined && k !== startKey) {
    const gx = k % cols;
    const gz = Math.floor(k / cols);
    raw.push(toWorld(gx, gz));
    k = cameFrom.get(k);
  }
  raw.reverse();
  const full = [start, ...raw.slice(0, -1), end];

  // Greedy line-of-sight smoothing to keep minimal clean waypoints
  const smoothed = [full[0]];
  let idx = 0;
  while (idx < full.length - 1) {
    let farthest = full.length - 1;
    while (farthest > idx + 1 && !segmentClear(full[idx], full[farthest], obstacles, pad * 0.92)) {
      farthest--;
    }
    smoothed.push(full[farthest]);
    idx = farthest;
  }

  return smoothed.slice(1, -1);
}
