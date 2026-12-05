/**
 * Shared 2D Cartoon Host Engine (`2d-sketch` & `2d-atmos`).
 * Implements the Host Contract expected by `core/render/player.html`:
 *   - init(root, storyboard, timing, opts)
 *   - seek(t, shot, ctx)       [pure function of t]
 *   - getSubjectBounds()       [returns [{ id, x, y, w, h }] in 1080x1920]
 *   - getActiveState()         [diagnostic snapshot for QA/tests]
 */

import { indexCatalog, resolveCharacterLook } from "../../core/assets/catalog-resolver.mjs";
import { drawCharacter2D } from "./character2d.js";
import {
  CANVAS_W,
  CANVAS_H,
  FLOOR_Y,
  SCENES_WITH_BUILTIN_DOOR,
  drawScene2D,
  drawProp2D,
  drawAtmosphere2D,
  getRimColor,
} from "./scenes2d.js";
import {
  getSketchWobble,
  drawDeterministicGrain,
  drawChips2D,
  drawCountUp2D,
  drawDipToBlack,
} from "./craft2d.js";

const CHARACTER_PROP_TYPES = new Set(["character", "person", "stickman"]);

const LAYER_ORDER = Object.freeze({
  background: 0,
  midground: 1,
  foreground: 2,
});

const LAYER_Y = Object.freeze({
  background: FLOOR_Y - 125,
  midground: FLOOR_Y - 35,
  foreground: FLOOR_Y + 10,
});

const LAYER_SCALE = Object.freeze({
  background: 0.85,
  midground: 1.08,
  foreground: 1.32,
});

async function fetchCatalogBrowser(basePrefix = "../../assets/catalog") {
  try {
    const names = ["index", "characters", "outfits", "props", "scenes"];
    const entries = await Promise.all(
      names.map(async (n) => {
        const res = await fetch(`${basePrefix}/${n}.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return [n, await res.json()];
      })
    );
    return indexCatalog(Object.fromEntries(entries));
  } catch {
    return indexCatalog({});
  }
}

function slotToX(at, index = 0, total = 1) {
  if (at === "left") return 290;
  if (at === "right") return 790;
  if (at === "center") return 540;
  if (at === "top") return 540;
  if (at === "bottom") return 540;
  if (total <= 1) return 540;
  if (total === 2) return index === 0 ? 330 : 750;
  const span = Math.min(680, (total - 1) * 240);
  const start = 540 - span / 2;
  return start + (span * index) / (total - 1);
}

function resolveCanvasCoords(spec, index, total, isActor) {
  const layer = spec.layer || (isActor ? "foreground" : "midground");
  const baseY = LAYER_Y[layer] ?? FLOOR_Y;
  const baseScale = LAYER_SCALE[layer] ?? 1.0;

  let x = slotToX(spec.at, index, total);
  let y = baseY;

  if (Array.isArray(spec.pos)) {
    // Support both normalized 3D-like coords (-3..3) and pixel coords (0..1080)
    const px = Number(spec.pos[0] ?? 0);
    const py = Number(spec.pos[1] ?? 0);
    if (Math.abs(px) <= 6) {
      x = 540 + px * 175;
    } else {
      x = px;
    }
    if (spec.pos.length === 2 && py > 20) {
      y = py;
    } else if (spec.pos.length >= 3) {
      const pz = Number(spec.pos[2] ?? 0);
      y = FLOOR_Y + pz * 32 - py * 60;
    }
  } else if (spec.at === "top") {
    y = 460;
  }

  const userScale = Number(spec.scale ?? 1.0);
  const autoMultiScale = isActor && total >= 3 ? Math.max(0.76, 1 - (total - 2) * 0.1) : 1.0;
  return {
    x: Math.max(120, Math.min(CANVAS_W - 120, x)),
    y,
    scale: baseScale * userScale * autoMultiScale,
    layer,
    layerRank: LAYER_ORDER[layer] ?? 1,
  };
}

function evaluateCameraTransform(cameraName, progress, t) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  let scale = 1.0;
  let tx = 0;
  let ty = 0;

  switch (cameraName) {
    case "slow-push":
      scale = 1.0 + p * 0.08;
      break;
    case "pull-back":
      scale = 1.08 - p * 0.08;
      break;
    case "pan-left":
      scale = 1.06;
      tx = 32 - p * 64;
      break;
    case "pan-right":
      scale = 1.06;
      tx = -32 + p * 64;
      break;
    case "jolt": {
      const decay = Math.exp(-p * 6);
      scale = 1.03;
      tx = Math.sin(t * 48) * 14 * decay;
      ty = Math.cos(t * 53) * 10 * decay;
      break;
    }
    case "orbit":
      scale = 1.05;
      tx = Math.sin(p * Math.PI * 2) * 24;
      ty = Math.cos(p * Math.PI * 2) * 8;
      break;
    case "helicopter-flyover":
    case "city-pan-in":
      scale = 1.12 - p * 0.1;
      ty = -28 + p * 36;
      break;
    case "static":
    default:
      break;
  }
  return { scale, tx, ty };
}

function transformBox(box, cam) {
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;
  const x = cx + (box.x - cx) * cam.scale + cam.tx;
  const y = cy + (box.y - cy) * cam.scale + cam.ty;
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(box.w * cam.scale),
    h: Math.round(box.h * cam.scale),
  };
}

export function create2DEngine(defaultStyleMode = "2d-sketch") {
  let canvas = null;
  let ctx = null;
  let catalog = null;
  let storyboardRef = null;
  let styleMode = defaultStyleMode;
  let lastBounds = [];
  let lastState = null;

  async function init(root, storyboard, _timing, _opts = {}) {
    storyboardRef = storyboard || {};
    styleMode = defaultStyleMode || storyboardRef.style || "2d-sketch";
    catalog = await fetchCatalogBrowser();

    root.innerHTML = "";
    canvas = document.createElement("canvas");
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    canvas.style.width = "1080px";
    canvas.style.height = "1920px";
    canvas.style.display = "block";
    root.appendChild(canvas);

    ctx = canvas.getContext("2d");
    lastBounds = [];
    lastState = null;
  }

  function seek(t, shot, seekCtx = {}) {
    if (!ctx || !shot) return;
    const sb = storyboardRef || {};
    const seed = Number(sb.seed ?? 1);
    const sceneName = shot.scene || (styleMode === "2d-atmos" ? "corridor" : "room");
    const mood = shot.mood || sb.mood || (styleMode === "2d-atmos" ? "dread" : "calm");
    const lighting = shot.lighting || sb.lighting || null;
    const camera = shot.camera || "static";
    const effects = Array.isArray(shot.effects) ? shot.effects : [];
    const progress = Number(seekCtx.progress ?? 0);
    const talking = seekCtx.phase === "speech";
    const cam = evaluateCameraTransform(camera, progress, t);
    const rimColor = getRimColor(styleMode, lighting, mood);

    ctx.save();
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Apply camera rail + subtle 6fps hand-drawn wobble for 2d-sketch
    const wob = styleMode === "2d-sketch" ? getSketchWobble(t, seed) : { dx: 0, dy: 0, rot: 0 };
    ctx.translate(CANVAS_W / 2 + cam.tx + wob.dx, CANVAS_H / 2 + cam.ty + wob.dy);
    ctx.rotate(wob.rot);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-CANVAS_W / 2, -CANVAS_H / 2);

    // Check if any actor is opening a door in this shot
    const rawProps = Array.isArray(shot.props) ? shot.props : [];
    const rawActors = Array.isArray(shot.actors) ? shot.actors : [];
    const castMap = sb.cast || {};
    const openingDoor = rawActors.some((a) => a.action === "open_door");
    const doorOpenProgress = openingDoor ? Math.min(1, progress * 1.4) : 0;

    // 1. Multi-layer 2D background scene (built-in wall doors animate with doorOpen)
    drawScene2D(ctx, sceneName, { styleMode, mood, t, seed, doorOpen: doorOpenProgress });

    // 2. Collect renderables (props + actors) for depth-sorted painter's order
    const drawList = [];
    const sceneHasBuiltinDoor = SCENES_WITH_BUILTIN_DOOR.has(sceneName);

    // Separate non-character props from legacy character props; suppress duplicate floating doors
    const envProps = [];
    const legacyCharProps = [];
    for (const p of rawProps) {
      if (CHARACTER_PROP_TYPES.has(p.type)) {
        legacyCharProps.push(p);
      } else if (
        sceneHasBuiltinDoor &&
        (p.type === "interactive_door" || p.type === "door" || p.type === "doorframe") &&
        !Array.isArray(p.pos)
      ) {
        // Bound to the scene's built-in architectural wall door — do not spawn a floating duplicate
        continue;
      } else {
        envProps.push(p);
      }
    }

    envProps.forEach((prop, idx) => {
      const resolvedProp = prop.asset && catalog?.propsById?.get(prop.asset.split("@")[0]);
      const propObj = resolvedProp ? { ...prop, rendererType: resolvedProp.rendererType } : prop;
      const placement = resolveCanvasCoords(propObj, idx, envProps.length, false);
      drawList.push({
        kind: "prop",
        id: prop.id || `prop-${idx}`,
        layerRank: placement.layerRank,
        y: placement.y,
        draw: () =>
          drawProp2D(ctx, propObj, {
            x: placement.x,
            y: placement.y,
            scale: placement.scale,
            styleMode,
            doorOpen: doorOpenProgress,
            t,
          }),
      });
    });

    // Build actor list (catalog actors[] first; fallback to legacy character props or shot.pose)
    const actorSpecs = [...rawActors];
    if (actorSpecs.length === 0 && legacyCharProps.length > 0) {
      legacyCharProps.forEach((cp, idx) => {
        actorSpecs.push({
          cast: cp.cast || null,
          pose: cp.pose || shot.pose || "idle",
          action: cp.action || null,
          hold: cp.hold || null,
          at: cp.at || (legacyCharProps.length === 1 ? "center" : undefined),
          pos: cp.pos,
          scale: cp.scale,
          layer: cp.layer || "foreground",
          _id: cp.id || `char-${idx}`,
        });
      });
    } else if (actorSpecs.length === 0 && shot.pose) {
      actorSpecs.push({
        cast: null,
        pose: shot.pose,
        at: "center",
        layer: "foreground",
        _id: "presenter",
      });
    }

    actorSpecs.forEach((actor, idx) => {
      const lookRes = catalog && (actor.cast || actor.character)
        ? resolveCharacterLook(catalog, actor, castMap)
        : { look: null };
      const placement = resolveCanvasCoords(actor, idx, actorSpecs.length, true);
      const actorId = actor.id || actor._id || actor.cast || `actor-${idx}`;

      let drawY = placement.y;
      let drawScale = placement.scale;
      let drawPose = actor.pose || shot.pose || "idle";

      if (actor.action === "approach_walk" || actor.action === "approach_run") {
        const start = Number(actor.actionStart ?? 0);
        const end = Math.max(start + 0.001, Number(actor.actionEnd ?? 1));
        const u = Math.max(0, Math.min(1, (progress - start) / (end - start)));
        const ease = u * u * (3 - 2 * u);
        drawScale = 0.24 + (placement.scale - 0.24) * ease;
        drawY = placement.y - 190 * (1 - ease);
        if (progress >= start && progress < end) {
          drawPose = actor.action === "approach_run" ? "running" : "walking";
        }
      }

      drawList.push({
        kind: "actor",
        id: actorId,
        layerRank: placement.layerRank,
        y: drawY,
        draw: () =>
          drawCharacter2D(ctx, lookRes.look, {
            x: placement.x,
            y: drawY,
            scale: drawScale,
            pose: drawPose,
            expression: actor.expression || null,
            action: actor.action || null,
            hold: actor.hold || null,
            lookAt: actor.lookAt || null,
            enterFrom: actor.enterFrom || null,
            talking: talking && (idx === 0 || actorSpecs.length === 1),
            t,
            progress,
            seed: seed + idx * 7,
            styleMode,
            rimColor,
            silhouette: Boolean(actor.silhouette),
            indicator: actor.indicator || null,
          }),
      });
    });

    // Painter's algorithm: background -> midground -> foreground, then y ascending
    drawList.sort((a, b) => a.layerRank - b.layerRank || a.y - b.y);

    const bounds = [];
    for (const item of drawList) {
      const rawBox = item.draw();
      if (rawBox) {
        bounds.push({ id: item.id, ...transformBox(rawBox, cam) });
      }
    }

    ctx.restore();

    // 3. Screen-space lighting, particles, grain, explainer chips/counter & dip-to-black
    drawAtmosphere2D(ctx, { styleMode, mood, lighting, effects, t, seed });
    drawDeterministicGrain(ctx, t, styleMode, seed);

    const chipBounds = drawChips2D(ctx, shot.chips, t, seekCtx);
    const counterBound = drawCountUp2D(ctx, shot.counter, t, seekCtx);
    drawDipToBlack(ctx, t, seekCtx, shot.transition, styleMode);

    lastBounds = [...bounds, ...chipBounds, ...(counterBound ? [counterBound] : [])];
    lastState = {
      style: styleMode,
      shotId: shot.id || null,
      scene: sceneName,
      mood,
      lighting,
      camera,
      actorsCount: actorSpecs.length,
      propsCount: envProps.length,
      phase: seekCtx.phase || "speech",
      progress,
    };
  }

  return {
    init,
    seek,
    getSubjectBounds: () => lastBounds,
    getActiveState: () => lastState,
  };
}
