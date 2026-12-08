/**
 * 3D Composition & Occlusion QA Checker (<10ms, zero-dependency).
 *
 * Samples each 3d-diorama shot at keyframe progress points [0.0, 0.5, 1.0] using
 * the real locomotion & interaction solver (`evaluateShotInteractions`):
 *  1. actor-overlap: foreground actors colliding horizontally in the same depth band
 *  2. prop-occludes-actor: tall prop/architecture in front of an actor blocking torso/face
 *  3. frame-edge-risk: actor outside safe 9:16 horizontal bounds (auto-widened for 3+ actors)
 *  4. door-distance-risk: actor performing open_door too far from the targeted door
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadAssetCatalog, DEFAULT_ENGINE_ROOT } from "../assets/catalog-node.mjs";
import { resolveCharacterLook, resolvePlacement } from "../assets/catalog-resolver.mjs";
import { getStageNavMap, evaluateLaneAlignment } from "../spatial/navmap.mjs";
import { isArchitecturePropForbiddenOnStage, isPropOnRoad } from "../spatial/staging.mjs";
import { evaluateShotInteractions, buildShotEndSnapshot, resolveShotInputs } from "../../styles/3d-diorama/interactions.js";

const SAMPLE_PROGRESS = [0.0, 0.25, 0.5, 0.75, 1.0];
const SOLID_PROP_TYPES = new Set(["table", "desk", "counter", "sofa", "chair", "bed", "hospital_bed", "crate", "barrel", "school_desk"]);
const CONTACT_ACTIONS = new Set([
  "shove",
  "pushed",
  "hold_hands",
  "drag_actor",
  "dragged",
  "hand_over",
  "punch_flurry",
  "sword_clash",
  "drive_car",
  "ride_moto",
]);
const BILLBOARD_2DIN3D_BOUNDS = Object.freeze({ w: 1.15, h: 2.45, d: 0.45 });

export function checkComposition(storyboard, options = {}) {
  const engineRoot = options.engineRoot || DEFAULT_ENGINE_ROOT;
  const catalog = options.catalog || loadAssetCatalog(engineRoot);
  const violations = [];
  const warnings = [];

  if (!storyboard || (storyboard.style !== "3d-diorama" && storyboard.style !== "2din3dland")) {
    return { ok: true, violations, warnings, checkedShots: 0, sampledProgress: [] };
  }

  const is2dIn3d = storyboard.style === "2din3dland";
  const placementOpts = { style: storyboard.style };
  const castMap = storyboard.cast || {};
  const shots = Array.isArray(storyboard.shots) ? storyboard.shots : [];
  const seenKeys = new Set();

  const pushUnique = (arr, entry) => {
    const k = `${entry.shotId}|${entry.type}|${entry.message}`;
    if (seenKeys.has(k)) return;
    seenKeys.add(k);
    arr.push(entry);
  };

  let prevResolved = null;
  for (const shot of shots) {
    const sceneName = shot.scene || "pedestal";
    const resolved = resolveShotInputs(shot, prevResolved, { style: storyboard.style, stageName: sceneName });
    const carryOver = resolved.carryOver;
    const effectiveProps = resolved.props;
    const effectiveActors = resolved.actors;

    const propPlacements = new Map();
    const propMetaMap = new Map();
    const actorBasePlacements = new Map();
    const actorBoundsMap = new Map();

    effectiveProps.forEach((p, i) => {
      const isChar = p.type === "character" || p.type === "person" || Boolean(p.cast || p.character);
      if (isChar) return;
      const pl = resolvePlacement(catalog, sceneName, p, false, placementOpts);
      const pid = p.id || `${pl.rendererType || "prop"}-${i}`;
      propPlacements.set(pid, {
        x: pl.x,
        y: pl.y,
        z: pl.z,
        rotationY: pl.rotationY,
        scale: pl.scale,
        rendererType: pl.rendererType,
      });
      const b = pl.propMeta?.bounds || { w: 1.0, h: 1.2, d: 1.0 };
      const pw = b.w * pl.scale;
      const pd = b.d * pl.scale;
      propMetaMap.set(pid, {
        id: pid,
        rendererType: pl.rendererType,
        w: pw,
        h: b.h * pl.scale,
        d: pd,
      });

      if (isArchitecturePropForbiddenOnStage(sceneName, pl.rendererType)) {
        pushUnique(violations, {
          shotId: shot.id,
          progress: 0,
          type: "architecture-on-prebuilt-stage",
          message: `Shot "${shot.id}": Prop "${pid}" (type="${pl.rendererType}") cannot be placed on prebuilt stage "${sceneName}" which already has built-in world/road geometry.`,
        });
      }

      const roadCheck = isPropOnRoad(sceneName, pl.rendererType, pl.x, pl.z, pw * 0.5, pd * 0.5);
      if (roadCheck.onRoad) {
        pushUnique(violations, {
          shotId: shot.id,
          progress: 0,
          type: "prop-on-road",
          message: `Shot "${shot.id}": ${roadCheck.reason}`,
        });
      }
    });

    // 0b. Prop-to-prop overlap check
    const propEntries = [...propPlacements.entries()];
    for (let i = 0; i < propEntries.length; i++) {
      const [idA, pA] = propEntries[i];
      const mA = propMetaMap.get(idA);
      for (let j = i + 1; j < propEntries.length; j++) {
        const [idB, pB] = propEntries[j];
        const mB = propMetaMap.get(idB);
        if (!mA || !mB) continue;
        const overlapX = Math.abs(pA.x - pB.x) < (mA.w + mB.w) * 0.38;
        const overlapZ = Math.abs(pA.z - pB.z) < (mA.d + mB.d) * 0.38;
        if (overlapX && overlapZ) {
          pushUnique(violations, {
            shotId: shot.id,
            progress: 0,
            type: "prop-overlap",
            message: `Shot "${shot.id}": Props "${idA}" and "${idB}" overlap at (${pA.x.toFixed(2)}, ${pA.z.toFixed(2)}) vs (${pB.x.toFixed(2)}, ${pB.z.toFixed(2)}).`,
          });
        }
      }
    }

    effectiveActors.forEach((a, i) => {
      const lookRes = resolveCharacterLook(catalog, a, castMap);
      const pl = resolvePlacement(catalog, sceneName, a, true, placementOpts);
      const aid = a.id || a.cast || `actor-${i}`;
      const b = is2dIn3d
        ? BILLBOARD_2DIN3D_BOUNDS
        : (lookRes.character?.bounds || { w: 0.65, h: 1.62, d: 0.45 });
      const sc = lookRes.scale || 1;
      actorBasePlacements.set(aid, {
        x: pl.x,
        y: pl.y,
        z: pl.z,
        rotationY: pl.rotationY,
        scale: sc,
        height: Number(lookRes.look?.body?.height ?? 1.0),
        actor: a,
      });
      actorBoundsMap.set(aid, { w: b.w * sc, h: b.h * sc, d: b.d * sc });
    });

    const maxSafeX = is2dIn3d ? 2.85 : (actorBasePlacements.size >= 3 ? 1.05 : 0.98);
    const navMap = getStageNavMap(sceneName);

    // 0. Road-lane alignment check for vehicles on stages with a Spatial NavMap
    if (navMap?.roadLanes?.length) {
      for (const a of effectiveActors) {
        const steps = Array.isArray(a.sequence) ? a.sequence : [];
        for (const st of steps) {
          if ((st.action === "drive_car" || st.action === "ride_moto") && Array.isArray(st.from) && Array.isArray(st.to)) {
            const laneCheck = evaluateLaneAlignment(st.from, st.to, navMap);
            if (!laneCheck.ok) {
              pushUnique(is2dIn3d ? violations : warnings, {
                shotId: shot.id,
                progress: st.start ?? 0,
                type: "vehicle-off-lane",
                message: `Shot "${shot.id}" (${sceneName}): ${laneCheck.reason}`,
              });
            }
          }
        }
      }
    }

    let endSolved = null;
    for (const p of SAMPLE_PROGRESS) {
      const solved = evaluateShotInteractions(shot, propPlacements, actorBasePlacements, p, carryOver);
      if (p === 1.0) endSolved = solved;
      const actorBoxes = [];
      for (const [aid, st] of solved.actorStates.entries()) {
        const b = actorBoundsMap.get(aid);
        actorBoxes.push({ id: aid, ...st, ...b });
      }

      // 1. Character-to-character horizontal overlap
      const zBand = is2dIn3d ? 0.55 : 0.45;
      const overlapFactor = is2dIn3d ? 0.52 : 0.42;
      for (let i = 0; i < actorBoxes.length; i++) {
        for (let j = i + 1; j < actorBoxes.length; j++) {
          const A = actorBoxes[i];
          const B = actorBoxes[j];
          if (CONTACT_ACTIONS.has(A.activeAction) || CONTACT_ACTIONS.has(B.activeAction)) continue;
          if (A.seatedOn && B.seatedOn && A.seatedOn === B.seatedOn && A.seatSlot !== B.seatSlot) continue;
          const dz = Math.abs(A.z - B.z);
          const dx = Math.abs(A.x - B.x);
          const minSep = (A.w + B.w) * overlapFactor;
          if (dz < zBand && dx < minSep) {
            pushUnique(violations, {
              shotId: shot.id,
              progress: p,
              type: "actor-overlap",
              message: `At progress=${p}: ${A.id} (x=${A.x.toFixed(2)}) and ${B.id} (x=${B.x.toFixed(2)}) overlap horizontally (dx=${dx.toFixed(2)} < ${minSep.toFixed(2)}).`,
            });
          }
        }
      }

      // 2. Prop occluding actor + 9:16 edge guard + door proximity
      for (const A of actorBoxes) {
        for (const [pid, basePl] of propPlacements.entries()) {
          const pl = solved.propStates?.get(pid) || basePl;
          const pm = propMetaMap.get(pid);
          if ((A.activeAction === "drive_car" || A.activeAction === "ride_moto") && A.activeTarget === pid) {
            continue;
          }
          if (A.seatedOn === pid || A.ridingVehicle === pid || (A.activeAction === "sit_talk" && A.activeTarget === pid)) {
            continue;
          }
          const isCounterBehind = (pm.rendererType === "counter" || pm.rendererType === "market_stall") && A.z < pl.z - 0.15;
          if (isCounterBehind) {
            continue;
          }
          const inFront = pl.z > A.z - 0.12;
          const dx = Math.abs(pl.x - A.x);
          const dz = Math.abs(pl.z - A.z);
          const overlapX = dx < (pm.w + A.w) * 0.4;
          const tallEnough = pm.h > A.h * 0.52;
          if (dz < (pm.d + A.d) * 0.42 && dx < (pm.w + A.w) * 0.38 && pm.h > A.h * 0.45) {
            pushUnique(violations, {
              shotId: shot.id,
              progress: p,
              type: "prop-intersects-actor",
              message: `At progress=${p}: Prop "${pid}" (${pl.x.toFixed(2)}, ${pl.z.toFixed(2)}) directly intersects actor "${A.id}" (${A.x.toFixed(2)}, ${A.z.toFixed(2)}).`,
            });
          }
          if (inFront && overlapX && tallEnough) {
            pushUnique(violations, {
              shotId: shot.id,
              progress: p,
              type: "prop-occludes-actor",
              message: `At progress=${p}: Prop "${pid}" (z=${pl.z.toFixed(2)}, h=${pm.h.toFixed(2)}) is in front of actor "${A.id}" (z=${A.z.toFixed(2)}).`,
            });
          }
          // 2D ground footprint collision check while walking (detects walking through tables/sofas)
          if (A.isWalking && SOLID_PROP_TYPES.has(pm.rendererType)) {
            const insideX = Math.abs(A.x - pl.x) < pm.w * 0.42;
            const insideZ = Math.abs(A.z - pl.z) < pm.d * 0.42;
            if (insideX && insideZ) {
              pushUnique(violations, {
                shotId: shot.id,
                progress: p,
                type: "walk-prop-collision",
                message: `At progress=${p}: Walking actor "${A.id}" (${A.x.toFixed(2)}, ${A.z.toFixed(2)}) collides with solid prop "${pid}" (${pl.x.toFixed(2)}, ${pl.z.toFixed(2)}).`,
              });
            }
          }
        }

        // Ignore off-screen start of walk_in at p=0
        if (!(A.activeAction === "walk_in" && p === 0) && Math.abs(A.x) > maxSafeX) {
          pushUnique(warnings, {
            shotId: shot.id,
            progress: p,
            type: "frame-edge-risk",
            message: `At progress=${p}: Actor "${A.id}" at x=${A.x.toFixed(2)} may clip near 9:16 frame edge.`,
          });
        }

        if (A.activeAction === "open_door" && A.activeTarget && propPlacements.has(A.activeTarget)) {
          const dp = propPlacements.get(A.activeTarget);
          const dist = Math.hypot(dp.x - A.x, dp.z - A.z);
          if (dist > 1.85) {
            pushUnique(warnings, {
              shotId: shot.id,
              progress: p,
              type: "door-distance-risk",
              message: `At progress=${p}: Actor "${A.id}" is ${dist.toFixed(2)}u away from door "${A.activeTarget}" during open_door.`,
            });
          }
        }
      }
    }
    prevResolved = {
      scene: shot.scene,
      props: effectiveProps,
      actors: effectiveActors,
      snapshot: endSolved ? buildShotEndSnapshot(endSolved) : null,
    };
  }

  return {
    ok: violations.length === 0,
    checkedShots: shots.length,
    sampledProgress: SAMPLE_PROGRESS,
    violations,
    warnings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const sbPath = process.argv[2];
  if (!sbPath) {
    console.error("Usage: node core/qa/composition.mjs <storyboard.json>");
    process.exit(1);
  }
  const sb = JSON.parse(fs.readFileSync(path.resolve(sbPath), "utf8"));
  const res = checkComposition(sb);
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
}
