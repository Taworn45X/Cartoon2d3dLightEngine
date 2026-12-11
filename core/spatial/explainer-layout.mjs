/**
 * Zero-Math Explainer Spatial Layout Engine.
 * Resolves `shot.explainerLayout` presets into collision-free 3D coordinates for
 * actors, floor mechanisms, and hanging emitters, then resolves `from`/`to`
 * conduit endpoints via `resolveShotMechanisms`.
 */

import {
  getMechanismFootprint,
  resolveShotMechanisms,
} from "../../styles/3d-diorama/explainer-props.js";

export const VALID_EXPLAINER_LAYOUTS = Object.freeze([
  "host-left-mech-right",
  "two-hosts-mech-center",
  "mech-closeup-solo",
  "flow-left-to-right",
]);

const CONDUIT_TYPES = new Set(["energy_wire", "flow_conduit"]);
const HANGING_TYPES = new Set(["bulb", "emitter_indicator"]);

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function hasExplicitActorPos(actor, force) {
  if (force) return false;
  return isFiniteNum(actor?.x) || (Array.isArray(actor?.pos) && actor.pos.length >= 2 && isFiniteNum(actor.pos[0]));
}

function hasExplicitMechPos(mech, force) {
  if (force) return false;
  return Array.isArray(mech?.pos) && mech.pos.length >= 3 && mech.pos.every((n) => isFiniteNum(Number(n)));
}

function setActorPos(actor, x, y, z, force) {
  if (!actor || typeof actor !== "object") return;
  if (hasExplicitActorPos(actor, force)) return;
  actor.x = +x.toFixed(2);
  if (actor.y === undefined || force) actor.y = +y.toFixed(2);
  if (actor.z === undefined || force) actor.z = +z.toFixed(2);
}

function setMechPos(mech, pos, force) {
  if (!mech || typeof mech !== "object") return;
  if (hasExplicitMechPos(mech, force)) return;
  mech.pos = [+pos[0].toFixed(2), +pos[1].toFixed(2), +pos[2].toFixed(2)];
}

function spreadByFootprint(mechs, centerX, z = 0.2, minGap = 0.16, minStep = 0) {
  if (!mechs.length) return [];
  const halfWidths = mechs.map((m) => getMechanismFootprint(m).halfW);
  const xs = [0];
  for (let i = 1; i < mechs.length; i++) {
    const step = Math.max(minStep, halfWidths[i - 1] + halfWidths[i] + minGap);
    xs.push(xs[i - 1] + step);
  }
  const mid = (xs[0] + xs[xs.length - 1]) * 0.5;
  return xs.map((px) => [+(centerX + (px - mid)).toFixed(2), 0, z]);
}

function placeHangingEmitters(hangingMechs, centerX, z = 0.2, force = false) {
  if (!hangingMechs.length) return;
  if (hangingMechs.length === 1) {
    setMechPos(hangingMechs[0], [centerX, 2.75, z], force);
    return;
  }
  const step = 0.65;
  const startX = centerX - ((hangingMechs.length - 1) * step) * 0.5;
  hangingMechs.forEach((m, idx) => {
    setMechPos(m, [startX + idx * step, 2.75, z], force);
  });
}

/**
 * Purely apply `shot.explainerLayout` and `from`/`to` conduit resolution onto a cloned shot object.
 *
 * @param {object} shot
 * @param {{ force?: boolean, style?: string }} [opts]
 * @returns {object}
 */
export function applyExplainerLayout(shot, opts = {}) {
  if (!shot || typeof shot !== "object") return shot;
  const layout = shot.explainerLayout;
  const hasMechs = Array.isArray(shot.mechanisms) && shot.mechanisms.length > 0;
  if (!layout && !hasMechs) return shot;

  const force = Boolean(opts?.force);
  const cloned = {
    ...shot,
    ...(Array.isArray(shot.actors) ? { actors: shot.actors.map((a) => (a && typeof a === "object" ? { ...a } : a)) } : {}),
    ...(Array.isArray(shot.mechanisms)
      ? {
          mechanisms: shot.mechanisms.map((m) =>
            m && typeof m === "object"
              ? {
                  ...m,
                  ...(Array.isArray(m.pos) ? { pos: [...m.pos] } : {}),
                  ...(Array.isArray(m.points) ? { points: m.points.map((pt) => (Array.isArray(pt) ? [...pt] : pt)) } : {}),
                }
              : m
          ),
        }
      : {}),
  };

  const actors = Array.isArray(cloned.actors) ? cloned.actors : [];
  const mechs = Array.isArray(cloned.mechanisms) ? cloned.mechanisms : [];
  const floorMechs = [];
  const hangingMechs = [];
  for (const m of mechs) {
    if (!m || typeof m !== "object") continue;
    const t = String(m.type || "").toLowerCase();
    if (CONDUIT_TYPES.has(t)) continue;
    if (HANGING_TYPES.has(t)) hangingMechs.push(m);
    else floorMechs.push(m);
  }

  if (layout === "host-left-mech-right") {
    if (actors[0]) setActorPos(actors[0], -0.85, 0, 0.2, force);
    if (actors[1]) setActorPos(actors[1], -1.55, 0, 0.28, force);

    if (floorMechs.length === 1) {
      setMechPos(floorMechs[0], [0.55, 0, 0.2], force);
    } else if (floorMechs.length > 1) {
      const positions = spreadByFootprint(floorMechs, 0.55, 0.2, 0.14, 0.78);
      // Ensure leftmost mechanism still clears actor 0 at x=-0.85
      const firstHalfW = getMechanismFootprint(floorMechs[0]).halfW;
      const minFirstX = -0.85 + 0.38 + firstHalfW + 0.14;
      const shiftX = positions[0][0] < minFirstX ? minFirstX - positions[0][0] : 0;
      floorMechs.forEach((m, i) => setMechPos(m, [positions[i][0] + shiftX, 0, 0.2], force));
    }

    const mechCenterX =
      floorMechs.length > 0
        ? floorMechs.reduce((acc, m) => acc + (Number(m.pos?.[0]) || 0), 0) / floorMechs.length
        : 0.55;
    placeHangingEmitters(hangingMechs, mechCenterX, 0.2, force);
  } else if (layout === "two-hosts-mech-center") {
    if (floorMechs.length === 1) {
      setMechPos(floorMechs[0], [0, 0, 0.2], force);
    } else if (floorMechs.length > 1) {
      const positions = spreadByFootprint(floorMechs, 0, 0.2, 0.2, 0.95);
      floorMechs.forEach((m, i) => setMechPos(m, positions[i], force));
    }

    let maxExtent = 0.62;
    for (const m of floorMechs) {
      const fp = getMechanismFootprint(m);
      maxExtent = Math.max(maxExtent, Math.abs(fp.x) + fp.halfW);
    }
    const hostX = Math.max(1.18, +(maxExtent + 0.38 + 0.18).toFixed(2));
    if (actors[0]) setActorPos(actors[0], -hostX, 0, 0.2, force);
    if (actors[1]) setActorPos(actors[1], hostX, 0, 0.2, force);
    for (let i = 2; i < actors.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      setActorPos(actors[i], side * (hostX + 0.75), 0, 0.35, force);
    }

    placeHangingEmitters(hangingMechs, 0, 0.2, force);
  } else if (layout === "mech-closeup-solo") {
    if (floorMechs.length === 1) {
      setMechPos(floorMechs[0], [0, 0, 0.2], force);
    } else if (floorMechs.length === 2) {
      const positions = spreadByFootprint(floorMechs, 0, 0.2, 0.2, 1.3);
      floorMechs.forEach((m, i) => setMechPos(m, positions[i], force));
    } else if (floorMechs.length >= 3) {
      const positions = spreadByFootprint(floorMechs, 0, 0.2, 0.2, 0.95);
      floorMechs.forEach((m, i) => setMechPos(m, positions[i], force));
    }

    const mechCenterX =
      floorMechs.length > 0
        ? floorMechs.reduce((acc, m) => acc + (Number(m.pos?.[0]) || 0), 0) / floorMechs.length
        : 0;
    placeHangingEmitters(hangingMechs, mechCenterX, 0.2, force);

    if (actors.length > 0) {
      let minLeft = 0;
      for (const m of floorMechs) {
        const fp = getMechanismFootprint(m);
        minLeft = Math.min(minLeft, fp.x - fp.halfW);
      }
      actors.forEach((a, i) => {
        setActorPos(a, minLeft - 0.58 - i * 0.75, 0, 0.25, force);
      });
    }
  } else if (layout === "flow-left-to-right") {
    if (floorMechs.length === 1) {
      setMechPos(floorMechs[0], [0, 0, 0.2], force);
    } else if (floorMechs.length > 1) {
      const minStep = floorMechs.length === 2 ? 1.3 : 0.85;
      const positions = spreadByFootprint(floorMechs, 0, 0.2, 0.14, minStep);
      floorMechs.forEach((m, i) => setMechPos(m, positions[i], force));
    }

    const hangX =
      floorMechs.length > 0
        ? Number(floorMechs[floorMechs.length - 1].pos?.[0] ?? 0)
        : 0;
    placeHangingEmitters(hangingMechs, hangX, 0.2, force);

    if (actors.length > 0) {
      let minLeft = 0;
      for (const m of floorMechs) {
        const fp = getMechanismFootprint(m);
        minLeft = Math.min(minLeft, fp.x - fp.halfW);
      }
      const sideX = +(minLeft - 0.58).toFixed(2);
      const is2dIn3d = opts?.style === "2din3dland";
      actors.forEach((a, i) => {
        if (is2dIn3d || sideX >= -0.98) {
          setActorPos(a, sideX - i * 0.78, 0, 0.2, force);
        } else {
          // Depth-offset behind the left end so 3d-diorama stays inside 9:16 framing with >= 0.55m clearance
          setActorPos(a, Math.max(-0.95, +(minLeft + 0.15 - i * 0.6).toFixed(2)), 0, -0.82, force);
        }
      });
    }
  }

  if (mechs.length > 0) {
    cloned.mechanisms = resolveShotMechanisms(mechs);
  }

  return cloned;
}
