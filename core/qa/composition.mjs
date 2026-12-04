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
import { evaluateShotInteractions, buildShotEndSnapshot, resolveShotInputs } from "../../styles/3d-diorama/interactions.js";

const SAMPLE_PROGRESS = [0.0, 0.25, 0.5, 0.75, 1.0];
const SOLID_PROP_TYPES = new Set(["table", "desk", "counter", "sofa", "chair", "bed", "hospital_bed", "crate", "barrel", "school_desk"]);

export function checkComposition(storyboard, options = {}) {
  const engineRoot = options.engineRoot || DEFAULT_ENGINE_ROOT;
  const catalog = options.catalog || loadAssetCatalog(engineRoot);
  const violations = [];
  const warnings = [];

  if (!storyboard || storyboard.style !== "3d-diorama") {
    return { ok: true, violations, warnings, checkedShots: 0, sampledProgress: [] };
  }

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
    const resolved = resolveShotInputs(shot, prevResolved);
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
      const pl = resolvePlacement(catalog, sceneName, p, false);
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
      propMetaMap.set(pid, {
        id: pid,
        rendererType: pl.rendererType,
        w: b.w * pl.scale,
        h: b.h * pl.scale,
        d: b.d * pl.scale,
      });
    });

    effectiveActors.forEach((a, i) => {
      const lookRes = resolveCharacterLook(catalog, a, castMap);
      const pl = resolvePlacement(catalog, sceneName, a, true);
      const aid = a.id || a.cast || `actor-${i}`;
      const b = lookRes.character?.bounds || { w: 0.65, h: 1.62, d: 0.45 };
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

    const maxSafeX = actorBasePlacements.size >= 3 ? 1.05 : 0.98;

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
      for (let i = 0; i < actorBoxes.length; i++) {
        for (let j = i + 1; j < actorBoxes.length; j++) {
          const A = actorBoxes[i];
          const B = actorBoxes[j];
          const dz = Math.abs(A.z - B.z);
          const dx = Math.abs(A.x - B.x);
          const minSep = (A.w + B.w) * 0.42;
          if (dz < 0.45 && dx < minSep) {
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
        for (const [pid, pl] of propPlacements.entries()) {
          const pm = propMetaMap.get(pid);
          const inFront = pl.z > A.z - 0.12;
          const dx = Math.abs(pl.x - A.x);
          const overlapX = dx < (pm.w + A.w) * 0.4;
          const tallEnough = pm.h > A.h * 0.52;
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
