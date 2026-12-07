import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateStoryboard, sanitizeStoryboard } from "../core/qa/validate.mjs";
import { checkComposition } from "../core/qa/composition.mjs";
import { buildTemplateStoryboard } from "../core/templates.mjs";
import { loadAssetCatalog } from "../core/assets/catalog-node.mjs";
import { resolvePlacement, WIDE_2DIN3D_ANCHORS } from "../core/assets/catalog-resolver.mjs";
import {
  BILLBOARD_CARD_HEIGHT_M,
  computeActorCentroid,
  trackActiveSubjectBounds,
  computeMinSafeDistance,
  evaluate2d3dCamera,
  smootherstep,
} from "../styles/2din3dland/camera2d3d.js";
import {
  classifyWorldTheme,
  isInCameraOrPlayCorridor,
  WORLD_ZONES,
  FootprintGuard,
  configureTextureQuality as configureWorldQuality,
  getArchTexture,
  disposeWorldCaches,
} from "../styles/2din3dland/world2d3d.js";
import {
  configureTextureQuality as configurePaintQuality,
  getWideGroundTexture,
  disposePaintCache,
} from "../styles/2din3dland/paint2d3d.js";
import {
  configureTextureQuality as configureTextures3dQuality,
  getProceduralSurfaceTexture,
  disposeTextures3dCache,
} from "../styles/3d-diorama/textures3d.js";
import { NOINK_LAYER, CUTOUT_INK_LAYER, getMoodPostGrade } from "../styles/3d-diorama/stages.js";
import { createPostPipeline, resolveGradeConfig } from "../styles/2din3dland/postPipeline.js";
import { drawCharacter2D, resolveInkStyle } from "../styles/shared-2d/character2d.js";
import {
  BILLBOARD_TIERS,
  BillboardCanvasPool,
  resolveBillboardTier,
  createBillboardActor,
  disposeBillboardSharedResources,
} from "../styles/2din3dland/billboard2d.js";
import engine2din3d from "../styles/2din3dland/engine.js";
import {
  getStageNavMap,
  evaluateLaneAlignment,
  findObstacleFreePath,
  clampToWalkable,
  snapPolylineToLaneSpline,
  isInsideJunctionClearZone,
} from "../core/spatial/navmap.mjs";
import { evaluateShotInteractions } from "../styles/3d-diorama/interactions.js";
import {
  resolvePropGlbUrl,
  preloadPropGlb,
  buildPropWithGlbFallback,
  clearPropGlbCache,
} from "../styles/2din3dland/glbProps.js";

const ENGINE_ROOT = path.resolve(import.meta.dirname, "..");

test("2din3dland manifest exists and is valid", () => {
  const manifestPath = path.join(ENGINE_ROOT, "styles/2din3dland/manifest.json");
  assert.ok(fs.existsSync(manifestPath), "styles/2din3dland/manifest.json must exist");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.style, "2din3dland");
  assert.ok(manifest.scenes.includes("isaan_village"));
  assert.ok(manifest.scenes.includes("provincial_town"));
  assert.ok(manifest.cameras.includes("wide-establish"));
  assert.ok(manifest.cameras.includes("aerial-swoop"));
  assert.ok(manifest.actions.includes("drop_spill"));
  assert.ok(manifest.actions.includes("splash_throw"));
  assert.ok(manifest.actions.includes("drive_car"));
});

test("2din3dland storyboard passes validateStoryboard and checkComposition", () => {
  const sb = {
    meta: { title: "2din3dland test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "playful",
    voice: { provider: "edge", id: "th-TH-NiwatNeural", rateCharsPerSec: 14.4, pitch: "+0Hz" },
    music: { mood: "calm", level: 0.14, hushPauseSec: 1.5 },
    cast: {
      mint: { character: "char_mint@1.0.0" },
      ton: { character: "char_ton@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "ถนนหมู่บ้านอีสานกว้างขวาง [ชัดเจน]",
        pause: 0.3,
        scene: "isaan_village",
        camera: "aerial-swoop",
        lighting: "sunset",
        effects: ["warm-dust"],
        actors: [
          {
            id: "mint",
            cast: "mint",
            at: "left",
            hold: "coffee_cup",
            sequence: [
              { action: "walk", to: [-0.4, 0.2], start: 0, end: 0.45 },
              { action: "drop_spill", start: 0.5, end: 0.9 },
            ],
          },
          {
            id: "ton",
            cast: "ton",
            at: "right",
            pose: "shocked",
            expression: "surprised",
          },
        ],
      },
    ],
  };

  const val = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(val.ok, true, `Expected valid 2din3dland storyboard, got errors: ${val.errors.join("; ")}`);

  const comp = checkComposition(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(comp.ok, true, `Expected composition OK, got: ${JSON.stringify(comp.violations)}`);
  assert.equal(comp.checkedShots, 1);
});

test("buildTemplateStoryboard supports 2din3dland", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ENGINE_ROOT, "styles/2din3dland/manifest.json"), "utf8")
  );
  const sb = buildTemplateStoryboard({ slug: "test-2din3d", style: "2din3dland", manifest });
  assert.equal(sb.style, "2din3dland");
  const val = validateStoryboard(sb, { engineRoot: ENGINE_ROOT });
  assert.equal(val.ok, true, `Template failed validation: ${val.errors.join("; ")}`);
});


test("2din3dland dynamic camera tracks moving subjects and enforces 9:16 margin guard", () => {
  const railCfg = { fov: 46, basePos: [0, 1.8, 7.8], baseTarget: [0, 0.8, -2.2], grounded: true };
  const propPlacements = new Map([
    ["car1", { x: -2.2, y: 0, z: 0.35, rotationY: Math.PI / 2, scale: 1, rendererType: "civic_car" }],
  ]);
  const actorBasePlacements = new Map([
    ["mint", { x: -2.2, y: 0, z: 0.35, scale: 1 }],
  ]);

  for (const cameraType of ["aerial-swoop", "helicopter-flyover", "wide-establish", "slow-push"]) {
    for (const progress of [0, 0.25, 0.5, 0.75, 1.0]) {
      const liveX = -2.2 + progress * 4.4;
      const solved = {
        actorStates: new Map([["mint", { x: liveX, y: 0, z: 0.35, rotationY: Math.PI / 2 }]]),
        propStates: new Map([["car1", { x: liveX, y: 0, z: 0.35, rotationY: Math.PI / 2 }]]),
      };
      const bounds = trackActiveSubjectBounds(solved, { actorBasePlacements, propPlacements });
      assert.ok(Math.abs(bounds.centroid[0] - liveX) < 0.05, `centroid should follow liveX=${liveX}`);
      assert.ok(bounds.spanY >= BILLBOARD_CARD_HEIGHT_M, "spanY must include full 2D billboard height");

      const minDist = computeMinSafeDistance(bounds, { fovDeg: 46, aspect: 1080 / 1920, cameraType });
      const cam = evaluate2d3dCamera(cameraType, railCfg, progress, progress * 3, bounds, null, {
        fovDeg: 46,
        aspect: 1080 / 1920,
      });

      const dist = Math.hypot(
        cam.position[0] - cam.target[0],
        cam.position[1] - cam.target[1],
        cam.position[2] - cam.target[2]
      );
      assert.ok(
        dist >= minDist - 0.05,
        `${cameraType} p=${progress}: camera dist ${dist.toFixed(2)} < minSafe ${minDist.toFixed(2)}`
      );
      assert.ok(
        cam.position[2] > bounds.maxZ + 2.5,
        `${cameraType} p=${progress}: camera z=${cam.position[2].toFixed(2)} flew too close/past maxZ=${bounds.maxZ.toFixed(2)}`
      );
      assert.ok(
        Math.abs(cam.target[0] - liveX) < 0.6,
        `${cameraType} p=${progress}: target.x=${cam.target[0].toFixed(2)} drifted from subject x=${liveX.toFixed(2)}`
      );
    }
  }

  const fallbackBounds = computeActorCentroid([], [0, 1.1, 0]);
  assert.equal(fallbackBounds.count, 0);
  assert.equal(fallbackBounds.spanY, BILLBOARD_CARD_HEIGHT_M);
});

test("2din3dland wide-map placement widens actor/prop spacing and composition QA checks billboard bounds", () => {
  const catalog = loadAssetCatalog(ENGINE_ROOT);

  const left3d = resolvePlacement(catalog, "isaan_village", { at: "left" }, true, { style: "3d-diorama" });
  const right3d = resolvePlacement(catalog, "isaan_village", { at: "right" }, true, { style: "3d-diorama" });
  const left2d3d = resolvePlacement(catalog, "isaan_village", { at: "left" }, true, { style: "2din3dland" });
  const right2d3d = resolvePlacement(catalog, "isaan_village", { at: "right" }, true, { style: "2din3dland" });
  const center2d3d = resolvePlacement(catalog, "isaan_village", { at: "center" }, true, { style: "2din3dland" });

  const sep3d = right3d.x - left3d.x;
  const sep2d3d = right2d3d.x - left2d3d.x;
  assert.ok(sep2d3d >= WIDE_2DIN3D_ANCHORS.foreground.xSpread * 1.9, "2din3dland left/right spacing should be wide");
  assert.ok(sep2d3d > sep3d + 0.8, `2din3dland sep (${sep2d3d}) must exceed 3d-diorama sep (${sep3d})`);
  assert.ok(center2d3d.z < left2d3d.z, "center 2D billboard actor should V-stagger behind left/right");

  const prop2d3d = resolvePlacement(catalog, "isaan_village", { type: "house", at: "left" }, false, { style: "2din3dland" });
  assert.ok(prop2d3d.z <= -3.0, "background house in 2din3dland should sit deep in the wide map");

  // Showcase storyboard passes validate + composition cleanly
  const showcasePath = path.join(ENGINE_ROOT, "projects/showcase-2din3dland/storyboard.json");
  if (fs.existsSync(showcasePath)) {
    const showcase = JSON.parse(fs.readFileSync(showcasePath, "utf8"));
    const comp = checkComposition(showcase, { engineRoot: ENGINE_ROOT, catalog });
    assert.equal(comp.ok, true, `showcase composition failed: ${JSON.stringify(comp.violations)}`);
  }

  // Tightly crowded 2D billboard actors trigger actor-overlap in 2din3dland
  const crowded = {
    meta: { title: "crowded", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    cast: { mint: { character: "char_mint@1.0.0" }, ton: { character: "char_ton@1.0.0" } },
    shots: [
      {
        id: "s1",
        scene: "isaan_village",
        actors: [
          { id: "mint", cast: "mint", x: -0.35, z: 1.05 },
          { id: "ton", cast: "ton", x: 0.35, z: 1.05 },
        ],
      },
    ],
  };
  const crowdedRes = checkComposition(crowded, { engineRoot: ENGINE_ROOT, catalog });
  assert.equal(crowdedRes.ok, false, "crowded 2D billboard actors (dx=0.7m) must fail composition check");
  assert.ok(crowdedRes.violations.some((v) => v.type === "actor-overlap"));
});

test("2din3dland macro world classifies themes and protects active play zone and camera corridor", () => {
  assert.equal(classifyWorldTheme("isaan_village", { outdoor: true }), "rural_isaan");
  assert.equal(classifyWorldTheme("isaan_road", { outdoor: true }), "highway_road");
  assert.equal(classifyWorldTheme("provincial_town", { outdoor: true }), "urban_town");
  assert.equal(classifyWorldTheme("forest", { outdoor: true }), "nature");
  assert.equal(classifyWorldTheme("room", { outdoor: false }), "indoor");

  assert.equal(isInCameraOrPlayCorridor(0, 0), true, "origin must be protected");
  assert.equal(isInCameraOrPlayCorridor(2, 10), true, "camera corridor must be protected");
  assert.equal(isInCameraOrPlayCorridor(-14, -18), false, "midground outside corridor must allow landmarks");
  assert.equal(isInCameraOrPlayCorridor(16, -24), false, "far midground must allow landmarks");
});

function makeMockTHREE() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  }
  class Object3D {
    constructor() {
      this.name = "";
      this.children = [];
      this.position = new Vector3();
      this.scale = new Vector3(1, 1, 1);
      this.castShadow = false;
      this.receiveShadow = false;
      this.userData = {};
    }
    add(...objs) { this.children.push(...objs); return this; }
    traverse(fn) { fn(this); for (const c of this.children) c.traverse?.(fn); }
    updateMatrixWorld() {}
    clone(recursive = true) {
      const copy = new this.constructor();
      copy.name = this.name;
      copy.position.copy(this.position);
      copy.scale.copy(this.scale);
      copy.castShadow = this.castShadow;
      copy.receiveShadow = this.receiveShadow;
      copy.isMesh = this.isMesh;
      copy.geometry = this.geometry;
      copy.material = this.material;
      copy.userData = { ...this.userData };
      if (recursive) for (const c of this.children) copy.add(c.clone(true));
      return copy;
    }
  }
  class Group extends Object3D {}
  class Mesh extends Object3D {
    constructor(geometry = null, material = null) {
      super();
      this.isMesh = true;
      this.geometry = geometry;
      this.material = material;
    }
  }
  class BoxGeometry {
    constructor(w = 1, h = 1, d = 1) {
      this.boundingBox = { min: new Vector3(-w / 2, -h / 2, -d / 2), max: new Vector3(w / 2, h / 2, d / 2) };
    }
    computeBoundingBox() {}
    dispose() {}
  }
  class CylinderGeometry extends BoxGeometry {
    constructor(rt = 0.5, rb = 0.5, h = 1) { super(Math.max(rt, rb) * 2, h, Math.max(rt, rb) * 2); }
  }
  class MeshStandardMaterial { dispose() {} }
  class LineBasicMaterial { dispose() {} }
  class EdgesGeometry { dispose() {} }
  class LineSegments extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class Box3 {
    constructor() {
      this.min = new Vector3(Infinity, Infinity, Infinity);
      this.max = new Vector3(-Infinity, -Infinity, -Infinity);
    }
    isEmpty() { return this.min.x > this.max.x; }
    setFromObject(obj) {
      const visit = (node, ox, oy, oz, sx, sy, sz) => {
        const nx = ox + node.position.x * sx;
        const ny = oy + node.position.y * sy;
        const nz = oz + node.position.z * sz;
        const nsx = sx * node.scale.x;
        const nsy = sy * node.scale.y;
        const nsz = sz * node.scale.z;
        if (node.isMesh && node.geometry?.boundingBox) {
          const bb = node.geometry.boundingBox;
          this.min.x = Math.min(this.min.x, nx + bb.min.x * nsx);
          this.min.y = Math.min(this.min.y, ny + bb.min.y * nsy);
          this.min.z = Math.min(this.min.z, nz + bb.min.z * nsz);
          this.max.x = Math.max(this.max.x, nx + bb.max.x * nsx);
          this.max.y = Math.max(this.max.y, ny + bb.max.y * nsy);
          this.max.z = Math.max(this.max.z, nz + bb.max.z * nsz);
        }
        for (const c of node.children || []) visit(c, nx, ny, nz, nsx, nsy, nsz);
      };
      visit(obj, 0, 0, 0, 1, 1, 1);
      return this;
    }
    getSize(out) { return out.set(this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z); }
    getCenter(out) { return out.set((this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, (this.min.z + this.max.z) / 2); }
  }
  return { Vector3, Object3D, Group, Mesh, BoxGeometry, CylinderGeometry, MeshStandardMaterial, LineBasicMaterial, EdgesGeometry, LineSegments, Box3 };
}

test("2din3dland GLB prop loader normalizes height, caches by URL, and falls back to procedural prop", async () => {
  const THREE = makeMockTHREE();
  clearPropGlbCache();

  // Auto-mapping for vehicles, trees, and buildings
  assert.equal(resolvePropGlbUrl({}, "civic_car"), "/assets/glb/props/civic_car.glb");
  assert.equal(resolvePropGlbUrl({}, "dek_waen_moto"), "/assets/glb/props/dek_waen_moto.glb");
  assert.equal(resolvePropGlbUrl({}, "racing_pickup"), "/assets/glb/props/racing_pickup.glb");
  assert.equal(resolvePropGlbUrl({}, "tree"), "/assets/glb/props/tree.glb");
  assert.equal(resolvePropGlbUrl({}, "house"), "/assets/glb/props/house.glb");
  assert.equal(resolvePropGlbUrl({}, "shopfront"), "/assets/glb/props/shopfront.glb");
  assert.equal(
    resolvePropGlbUrl({ glb: "assets/glb/props/custom_car.glb" }, "civic_car"),
    "/assets/glb/props/custom_car.glb"
  );

  // Mock GLTFLoader that succeeds for civic_car.glb and throws 404 for missing.glb
  let loadCalls = 0;
  class MockGLTFLoader {
    async loadAsync(url) {
      loadCalls++;
      if (url.includes("civic_car.glb")) {
        const root = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(4, 2.3, 8), new THREE.MeshStandardMaterial());
        body.position.set(1, 2.15, -0.5);
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 8), new THREE.MeshStandardMaterial());
        wheel.name = "wheel_fl";
        wheel.position.set(0, 1.5, 0);
        root.add(body, wheel);
        return { scene: root };
      }
      throw new Error("404 Not Found");
    }
  }

  const carUrl = resolvePropGlbUrl({}, "civic_car");
  const loaded = await preloadPropGlb(THREE, MockGLTFLoader, carUrl, { rendererType: "civic_car", targetHeight: 1.15 });
  assert.ok(loaded, "civic_car GLB should load and normalize");
  assert.equal(loaded.userData.isGlbProp, true);
  assert.equal(loaded.userData.wheels?.length, 1, "wheel mesh should be auto-discovered");

  // Verify auto-scale height normalization (~1.15m grounded at y=0)
  loaded.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(loaded);
  const size = box.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.y - 1.15) < 0.08, `expected normalized height ~1.15, got ${size.y.toFixed(3)}`);
  assert.ok(Math.abs(box.min.y) < 0.05, `expected grounded min.y ~0, got ${box.min.y.toFixed(3)}`);

  // Second preload hits cache without calling loader again
  await preloadPropGlb(THREE, MockGLTFLoader, carUrl, { rendererType: "civic_car" });
  assert.equal(loadCalls, 1, "GLB cache must prevent duplicate loads");

  // buildPropWithGlbFallback uses GLB when available
  const builtGlb = buildPropWithGlbFallback(THREE, "civic_car", {}, {
    fallbackBuilder: () => new THREE.Group(),
  });
  assert.equal(builtGlb.source, "glb");
  assert.equal(builtGlb.object.userData.wheels?.length, 1);

  // Missing GLB caches null and falls back cleanly to procedural builder
  const missingUrl = resolvePropGlbUrl({}, "tree");
  const missingRes = await preloadPropGlb(THREE, MockGLTFLoader, missingUrl, { rendererType: "tree" });
  assert.equal(missingRes, null);
  let fallbackCalled = false;
  const builtFallback = buildPropWithGlbFallback(THREE, "tree", {}, {
    fallbackBuilder: () => {
      fallbackCalled = true;
      const g = new THREE.Group();
      g.name = "procedural-tree";
      return g;
    },
  });
  assert.equal(builtFallback.source, "procedural");
  assert.equal(fallbackCalled, true);
  assert.equal(builtFallback.object.name, "procedural-tree");

  clearPropGlbCache();
});


test("Spatial NavMap enforces road lane alignment, A* obstacle avoidance, and pre-start vehicle heading", () => {
  const roadNav = getStageNavMap("isaan_road");
  assert.ok(roadNav, "isaan_road must have a spatial NavMap");
  assert.equal(WORLD_ZONES.tJunctionZ, -44, "3-zone wide map should place T-junction at -44m");
  assert.ok(WORLD_ZONES.roadWidthM >= 8.5, "2-lane road width should be 8.5-10m");
  assert.ok(WORLD_ZONES.horizonMinR >= 60, "Zone 3 horizon should be pushed 2x-3x back");

  // Spline-locking snaps slightly drifting lateral vehicle path onto exact lane center (-2.15)
  const snapped = snapPolylineToLaneSpline([[-1.85, -8.0], [-2.45, 2.5]], roadNav);
  assert.equal(snapped[0][0], -2.15);
  assert.equal(snapped[1][0], -2.15);

  // 3.0m crosswalk & junction clear zones
  const townNav = getStageNavMap("provincial_town");
  assert.equal(isInsideJunctionClearZone(0.5, 1.0, townNav), true, "inside crosswalk 3m clear radius");
  assert.equal(isInsideJunctionClearZone(6.5, -10.0, townNav), false, "outside clear radius");

  // FootprintGuard enforces 1.65m buffer, road clearance, and junction clear radius
  const guard = new FootprintGuard({
    minPadding: 1.65,
    roadHalfW: 4.6,
    clearCircles: [{ x: 0, z: 0.9, radius: 3.0 }],
  });
  assert.equal(guard.tryReserve("on-road", 2.0, -15, 0.5, 0.5), false, "must reject prop inside road volume");
  assert.equal(guard.tryReserve("pole-1", 10.5, -15, 0.5, 0.5), true, "valid roadside setback succeeds");
  assert.equal(guard.tryReserve("pole-too-close", 11.4, -15, 0.5, 0.5), false, "must reject <1.65m clearance");
  assert.equal(guard.tryReserve("pole-ok", 13.5, -15, 0.5, 0.5), true, "far enough (>1.65m buffer) succeeds");

  // Lane-aligned Z-axis driving passes
  const goodLane = evaluateLaneAlignment([-1.75, -8.0], [-1.75, 2.5], roadNav);
  assert.equal(goodLane.ok, true, "Z-axis left lane driving must pass lane alignment");

  // Sideways cross-lane driving fails
  const badLane = evaluateLaneAlignment([-2.2, 0.35], [2.2, 0.35], roadNav);
  assert.equal(badLane.ok, false, "Sideways cross-lane driving must fail lane alignment");
  assert.ok(badLane.angleDeg > 80);

  // Composition QA flags vehicle-off-lane on 2din3dland
  const catalog = loadAssetCatalog(ENGINE_ROOT);
  const badCarSb = {
    meta: { title: "bad-car", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    cast: { mint: { character: "char_mint@1.0.0" } },
    shots: [
      {
        id: "s1",
        scene: "isaan_road",
        props: [{ id: "car1", type: "civic_car", pos: [-2.2, 0, 0.35] }],
        actors: [
          {
            id: "mint",
            cast: "mint",
            pos: [-2.2, 0, 0.35],
            sequence: [{ action: "drive_car", target: "car1", from: [-2.2, 0.35], to: [2.2, 0.35], start: 0.05, end: 0.95 }],
          },
        ],
      },
    ],
  };
  const badCarQa = checkComposition(badCarSb, { engineRoot: ENGINE_ROOT, catalog });
  assert.equal(badCarQa.ok, false);
  assert.ok(badCarQa.violations.some((v) => v.type === "vehicle-off-lane"));

  // A* pathfinder routes around blocking obstacle
  const obstacles = [{ id: "stall", x: 0, z: 0, w: 2.0, d: 1.6 }];
  const waypoints = findObstacleFreePath([0, -3.5], [0, 3.5], obstacles);
  assert.ok(waypoints.length >= 1, "A* must generate detour waypoint(s) around blocking obstacle");
  for (const [wx, wz] of waypoints) {
    assert.ok(Math.abs(wx) > 1.0 || Math.abs(wz) > 0.9, `waypoint (${wx},${wz}) must clear obstacle`);
  }

  // Walkable clamping pulls out-of-bounds target back onto road/shoulder
  const [cx, cz] = clampToWalkable(14.0, 0.0, roadNav);
  assert.ok(cx <= 7.2 + 1e-6, `clamped x=${cx} should sit inside road/shoulder bounds`);
  assert.equal(cz, 0);

  // Pre-start vehicle heading aligns car along travel path at progress=0 (before st.start=0.05)
  const shot = {
    id: "s3",
    scene: "isaan_road",
    actors: [
      {
        id: "mint",
        sequence: [{ action: "drive_car", target: "car1", from: [-1.75, -8.0], to: [-1.75, 2.5], start: 0.05, end: 0.95 }],
      },
    ],
  };
  const propPlacements = new Map([
    ["car1", { x: -1.75, y: 0, z: -8.0, rotationY: 1.2, scale: 1, rendererType: "civic_car" }],
  ]);
  const actorBasePlacements = new Map([
    ["mint", { x: -1.75, y: 0, z: -8.0, rotationY: 0, scale: 1, height: 1, actor: shot.actors[0] }],
  ]);
  const atZero = evaluateShotInteractions(shot, propPlacements, actorBasePlacements, 0.0, null);
  const atMid = evaluateShotInteractions(shot, propPlacements, actorBasePlacements, 0.5, null);
  const carAtZero = atZero.propStates.get("car1");
  const carAtMid = atMid.propStates.get("car1");
  assert.ok(carAtZero && carAtMid);
  assert.ok(
    Math.abs(carAtZero.rotationY - carAtMid.rotationY) < 0.01,
    `Pre-start car yaw (${carAtZero.rotationY}) must match moving lane yaw (${carAtMid.rotationY}) with no snap`
  );
});

function makeMockCanvas2D(width = 256, height = 256) {
  const counts = { fill: 0, stroke: 0, roundRect: 0, ellipse: 0, arc: 0, clearRect: 0, fillText: 0 };
  const makeGrad = () => ({ addColorStop() {} });
  const ctx = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: "12px sans-serif",
    textAlign: "left",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    clearRect() { counts.clearRect++; },
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    rect() {},
    clip() {},
    arc() { counts.arc++; },
    ellipse() { counts.ellipse++; },
    roundRect() { counts.roundRect++; },
    fill() { counts.fill++; },
    stroke() { counts.stroke++; },
    fillText() { counts.fillText++; },
    strokeText() {},
    measureText(text) { return { width: String(text || "").length * 8 }; },
    setLineDash() {},
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    createPattern() { return {}; },
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {},
  };
  return {
    width,
    height,
    _ctx: ctx,
    _counts: counts,
    getContext(kind) {
      return kind === "2d" ? ctx : null;
    },
  };
}

function withMockDocument(fn) {
  const prevDoc = globalThis.document;
  const createdCanvases = [];
  globalThis.document = {
    createElement(tag) {
      if (tag === "canvas") {
        const cv = makeMockCanvas2D(0, 0);
        createdCanvases.push(cv);
        return cv;
      }
      return {};
    },
  };
  try {
    return fn(createdCanvases);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
}

test("WP1 configureTextureQuality clamps maxAnisotropy [1, 16], merges partial opts, and isolates texture caches", () => {
  assert.equal(typeof engine2din3d.init, "function");
  assert.equal(typeof engine2din3d.seek, "function");
  assert.equal(typeof engine2din3d.dispose, "function");

  for (const cfgFn of [configurePaintQuality, configureWorldQuality, configureTextures3dQuality]) {
    assert.deepEqual(cfgFn({ maxAnisotropy: 64, draft: true }), { maxAnisotropy: 16, draft: true });
    assert.deepEqual(cfgFn({ maxAnisotropy: 0 }), { maxAnisotropy: 1, draft: true });
    assert.deepEqual(cfgFn({ maxAnisotropy: -12, draft: false }), { maxAnisotropy: 1, draft: false });
    assert.deepEqual(cfgFn({ maxAnisotropy: Number.NaN }), { maxAnisotropy: 1, draft: false });
    assert.deepEqual(cfgFn({ maxAnisotropy: 8 }), { maxAnisotropy: 8, draft: false });
    assert.deepEqual(cfgFn({ draft: true }), { maxAnisotropy: 8, draft: true });
  }

  class MockCanvasTexture {
    constructor(image) {
      this.image = image;
      this.anisotropy = 1;
      this.wrapS = 0;
      this.wrapT = 0;
      this.repeat = { set() {} };
      this.disposed = false;
    }
    dispose() { this.disposed = true; }
  }
  const MockTHREE = {
    CanvasTexture: MockCanvasTexture,
    RepeatWrapping: 1000,
    SRGBColorSpace: "srgb",
    LinearMipmapLinearFilter: 1008,
  };

  withMockDocument(() => {
    try {
      disposePaintCache();
      disposeWorldCaches();
      disposeTextures3dCache();

      configurePaintQuality({ maxAnisotropy: 16, draft: false });
      const groundHi = getWideGroundTexture(MockTHREE, "grass", "#5c914a");
      const groundHiAgain = getWideGroundTexture(MockTHREE, "grass", "#5c914a");
      assert.equal(groundHi, groundHiAgain, "identical quality must hit paint cache");
      assert.equal(groundHi.image.width, 2048);
      assert.equal(groundHi.anisotropy, 16);

      configurePaintQuality({ maxAnisotropy: 4, draft: true });
      const groundDraft = getWideGroundTexture(MockTHREE, "grass", "#5c914a");
      assert.notEqual(groundDraft, groundHi, "draft/anisotropy change must isolate paint cache");
      assert.equal(groundDraft.image.width, 1024);
      assert.equal(groundDraft.anisotropy, 4);

      configureTextures3dQuality({ maxAnisotropy: 16, draft: false });
      const bumpHi = getProceduralSurfaceTexture(MockTHREE, "plaster", 2, 2);
      assert.equal(bumpHi.image.width, 1024);
      assert.equal(bumpHi.anisotropy, 16);

      configureTextures3dQuality({ maxAnisotropy: 2, draft: true });
      const bumpDraft = getProceduralSurfaceTexture(MockTHREE, "plaster", 2, 2);
      assert.notEqual(bumpDraft, bumpHi, "draft/anisotropy change must isolate textures3d cache");
      assert.equal(bumpDraft.image.width, 512);
      assert.equal(bumpDraft.anisotropy, 2);

      const archCache = new Map();
      configureWorldQuality({ maxAnisotropy: 12, draft: false });
      const archHi = getArchTexture(MockTHREE, archCache, "wood_planks", 0x996633);
      assert.equal(archHi.image.width, 1024);
      assert.equal(archHi.anisotropy, 12);

      configureWorldQuality({ maxAnisotropy: 3, draft: true });
      const archDraft = getArchTexture(MockTHREE, archCache, "wood_planks", 0x996633);
      assert.notEqual(archDraft, archHi, "draft/anisotropy change must isolate world2d3d cache");
      assert.equal(archDraft.image.width, 512);
      assert.equal(archDraft.anisotropy, 3);

      disposePaintCache();
      disposeWorldCaches();
      disposeTextures3dCache();
      assert.equal(groundHi.disposed, true);
      assert.equal(groundHi.image.width, 0);
      assert.equal(bumpHi.disposed, true);
      assert.equal(bumpHi.image.width, 0);
      assert.equal(archHi.disposed, true);
      assert.equal(archHi.image.width, 0);
    } finally {
      disposePaintCache();
      disposeWorldCaches();
      disposeTextures3dCache();
      configurePaintQuality({ maxAnisotropy: 16, draft: false });
      configureWorldQuality({ maxAnisotropy: 16, draft: false });
      configureTextures3dQuality({ maxAnisotropy: 16, draft: false });
    }
  });
});

test("WP2 exposes CUTOUT_INK_LAYER, mood bloom presets, and clean createPostPipeline fallbacks", () => {
  assert.equal(NOINK_LAYER, 1);
  assert.equal(CUTOUT_INK_LAYER, 2);
  assert.notEqual(CUTOUT_INK_LAYER, NOINK_LAYER);

  const calmGrade = getMoodPostGrade("calm", null, []);
  assert.equal(calmGrade.bloomStrength, 0.16);
  assert.equal(calmGrade.bloomThreshold, 1.58);
  assert.equal(calmGrade.bloomRadius, 0.85);

  const nightGrade = getMoodPostGrade("dread", "moonlight", []);
  assert.equal(nightGrade.bloomStrength, 0.36);
  assert.equal(nightGrade.bloomThreshold, 1.45);

  const sunsetGrade = getMoodPostGrade("calm", "sunset", []);
  assert.equal(sunsetGrade.bloomStrength, 0.26);
  assert.equal(sunsetGrade.bloomThreshold, 1.5);

  const disabledBloomCfg = resolveGradeConfig({ mood: "horror", lighting: "neon-rim", enableBloom: false });
  assert.equal(disabledBloomCfg.bloomStrength, 0);
  const draftBloomCfg = resolveGradeConfig({ mood: "horror", lighting: "neon-rim", draft: true });
  assert.equal(draftBloomCfg.bloomStrength, 0);

  let directRenders = 0;
  const mockRenderer = {
    setRenderTarget() {},
    getRenderTarget() { return null; },
    getContext() { return null; },
    render() { directRenders++; },
  };
  const fallbackNoCtx = createPostPipeline({ THREE: null, renderer: mockRenderer, width: 540, height: 960 });
  assert.equal(fallbackNoCtx.active, false);
  assert.equal(fallbackNoCtx.bloomActive, false);
  fallbackNoCtx.render({}, {});
  assert.equal(directRenders, 1, "fallback pipeline render must forward directly to renderer.render");

  // WebGL2 incomplete FBO fallback
  let incompleteRenders = 0;
  const incompleteRenderer = {
    capabilities: { isWebGL2: true },
    extensions: { get() {}, has() { return true; } },
    setRenderTarget() {},
    getRenderTarget() { return null; },
    getContext() {
      return {
        FRAMEBUFFER: 1,
        FRAMEBUFFER_COMPLETE: 36053,
        getExtension() { return {}; },
        checkFramebufferStatus() { return 0; },
      };
    },
    render() { incompleteRenders++; },
  };
  const stubTHREE = {
    WebGLRenderTarget: class { dispose() {} },
    DepthTexture: class { dispose() {} },
    ShaderMaterial: class {},
    MeshNormalMaterial: class {},
    OrthographicCamera: class {},
    PlaneGeometry: class {},
    DepthFormat: 1,
    UnsignedIntType: 1,
    NearestFilter: 1,
    LinearFilter: 1,
    HalfFloatType: 1,
    UnsignedByteType: 1,
    RGBAFormat: 1,
  };
  const fallbackFbo = createPostPipeline({ THREE: stubTHREE, renderer: incompleteRenderer, width: 540, height: 960 });
  assert.equal(fallbackFbo.active, false);
  assert.equal(fallbackFbo.bloomActive, false);
  fallbackFbo.render({}, {});
  assert.equal(incompleteRenders, 1);
  fallbackFbo.dispose();
});

test("WP3 supports faceStyle bean schema/validation, drawCharacter2D, and BillboardCanvasPool lifecycle", () => {
  const schemaPath = path.join(ENGINE_ROOT, "core/schema/storyboard.schema.json");
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  const actorFaceEnum = schema.properties?.shots?.items?.properties?.actors?.items?.properties?.faceStyle?.enum || [];
  assert.ok(actorFaceEnum.includes("bean"), "storyboard schema must allow faceStyle 'bean'");

  const sbBean = {
    meta: { title: "bean-test", fps: 30, width: 1080, height: 1920 },
    style: "2din3dland",
    mood: "calm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: { mint: { character: "char_mint@1.0.0" } },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "สวัสดีครับ",
        scene: "isaan_village",
        whipPan: { dir: "right", durFrames: 7, strength: 1.0 },
        reactionLeadFrames: 2,
        actors: [{ id: "mint", cast: "mint", faceStyle: "bean" }],
      },
    ],
  };
  const valBean = validateStoryboard(sbBean, { engineRoot: ENGINE_ROOT });
  assert.equal(valBean.ok, true, `bean storyboard failed validation: ${valBean.errors.join("; ")}`);
  const { storyboard: sanitized } = sanitizeStoryboard(sbBean, { engineRoot: ENGINE_ROOT });
  assert.equal(sanitized.shots[0].actors[0].faceStyle, "bean");

  const sbBadFace = structuredClone(sbBean);
  sbBadFace.shots[0].actors[0].faceStyle = "voxel";
  const badRes = validateStoryboard(sbBadFace, { engineRoot: ENGINE_ROOT });
  assert.equal(badRes.ok, false);
  assert.ok(badRes.errors.some((e) => e.includes("faceStyle")));

  const beanInk = resolveInkStyle({ faceStyle: "bean", mood: "calm", inkScale: 1.1 });
  assert.equal(beanInk.isBean, true);
  assert.equal(resolveInkStyle({ inkScale: 0.2 }).inkW, 0.75);
  assert.equal(resolveInkStyle({ inkScale: 5.0 }).inkW, 1.35);

  const mockCv = makeMockCanvas2D(1200, 760);
  const look = {
    body: { height: 1.0, build: "regular", skin: "#f5cfb0", headScale: 1.0 },
    face: { eyeColor: "#1f2937", brows: "soft", blush: true },
    hair: { style: "short", color: "#261914" },
    outfit: { top: { style: "tshirt", color: "#3b82f6" }, bottom: { style: "pants", color: "#1e293b" } },
    accessories: [],
  };
  drawCharacter2D(mockCv._ctx, look, {
    x: 600,
    y: 710,
    faceStyle: "bean",
    expression: "happy",
    talking: true,
    speechAmp: 0.65,
    in3D: true,
  });
  drawCharacter2D(mockCv._ctx, look, {
    x: 600,
    y: 710,
    faceStyle: "bean",
    sideView: true,
    in3D: true,
  });
  assert.ok(mockCv._counts.stroke > 10 && mockCv._counts.fill > 5);

  // resolveBillboardTier hysteresis + close camera override
  assert.equal(resolveBillboardTier(20, null, true), "hero");
  assert.equal(resolveBillboardTier(5, null, false), "hero");
  assert.equal(resolveBillboardTier(7.4, "hero", false), "hero");
  assert.equal(resolveBillboardTier(7.5, "hero", false), "mid");
  assert.equal(resolveBillboardTier(6.4, "mid", false), "mid");
  assert.equal(resolveBillboardTier(6.2, "mid", false), "hero");
  assert.equal(resolveBillboardTier(16.1, "mid", false), "far");
  assert.equal(resolveBillboardTier(15.0, "far", false), "far");
  assert.equal(resolveBillboardTier(14.7, "far", false), "mid");

  // BillboardCanvasPool acquire, reuse, cap overflow, and clear
  const pool = new BillboardCanvasPool({
    maxPerTier: 2,
    createCanvas: (w, h) => makeMockCanvas2D(w, h),
  });
  const h1 = pool.acquire("hero");
  assert.equal(h1.canvas.width, BILLBOARD_TIERS.hero.width);
  assert.equal(h1.canvas.height, BILLBOARD_TIERS.hero.height);
  const m1 = pool.acquire("mid");
  assert.equal(m1.canvas.width, BILLBOARD_TIERS.mid.width);
  const f1 = pool.acquire("far");
  assert.equal(f1.canvas.width, BILLBOARD_TIERS.far.width);

  assert.equal(pool.release("mid", m1.canvas), true);
  assert.equal(pool.stats().mid, 1);
  const mReused = pool.acquire("mid");
  assert.equal(mReused.canvas, m1.canvas, "pool must recycle released canvas");
  assert.equal(pool.stats().mid, 0);

  const extra1 = makeMockCanvas2D(768, 486);
  const extra2 = makeMockCanvas2D(768, 486);
  const extra3 = makeMockCanvas2D(768, 486);
  assert.equal(pool.release("mid", extra1), true);
  assert.equal(pool.release("mid", extra2), true);
  assert.equal(pool.release("mid", extra3), false, "overflow beyond maxPerTier must drop and zero canvas");
  assert.equal(extra3.width, 0);
  assert.equal(extra3.height, 0);

  // createBillboardActor tier-switch + releaseCanvas with custom canvasPool
  const BaseTHREE = makeMockTHREE();
  class MockBillboardTHREE extends BaseTHREE.Object3D.constructor {
    static Layers = class {
      constructor() { this.mask = 1; }
      set(l) { this.mask = 1 << l; }
    };
  }
  const BTHREE = {
    ...BaseTHREE,
    Vector3: BaseTHREE.Vector3,
    Object3D: class extends BaseTHREE.Object3D {
      constructor() {
        super();
        this.layers = new MockBillboardTHREE.Layers();
        this.rotation = { x: 0, y: 0, z: 0 };
      }
      getWorldPosition(out) { return out.copy(this.position); }
      getWorldQuaternion() { return {}; }
    },
    Group: class extends BaseTHREE.Group {
      constructor() {
        super();
        this.layers = new MockBillboardTHREE.Layers();
        this.rotation = { x: 0, y: 0, z: 0 };
      }
      getWorldPosition(out) { return out.copy(this.position); }
      getWorldQuaternion() { return {}; }
    },
    Mesh: class extends BaseTHREE.Mesh {
      constructor(g, m) {
        super(g, m);
        this.layers = new MockBillboardTHREE.Layers();
        this.rotation = { x: 0, y: 0, z: 0 };
      }
    },
    PlaneGeometry: class extends BaseTHREE.BoxGeometry {
      constructor(w, h) { super(w, h, 0.01); }
      translate() { return this; }
      rotateX() { return this; }
    },
    CanvasTexture: class {
      constructor(img) { this.image = img; this.needsUpdate = false; }
      dispose() {}
    },
    MeshBasicMaterial: class {
      constructor() { this.map = { dispose() {} }; }
      dispose() {}
    },
    MeshLambertMaterial: class {
      constructor(p) { Object.assign(this, p); this.userData = {}; }
      dispose() {}
    },
    MeshDepthMaterial: class {
      constructor(p) { Object.assign(this, p); }
      dispose() {}
    },
    Quaternion: class {},
    Euler: class { setFromQuaternion() { return { y: 0 }; } },
    Color: class { constructor(v) { this.v = v; } },
    DoubleSide: 2,
    LinearFilter: 1006,
    MultiplyBlending: 2,
    RGBADepthPacking: 3201,
    SRGBColorSpace: "srgb",
  };

  withMockDocument(() => {
    try {
      const actorPool = new BillboardCanvasPool({
        maxPerTier: 4,
        createCanvas: (w, h) => makeMockCanvas2D(w, h),
      });
      const rig = createBillboardActor(BTHREE, "mint", look, 1, { canvasPool: actorPool });
      rig.update({ camDist: 4.5, isCloseCamera: false, faceStyle: "bean" });
      assert.equal(rig.getTier(), "hero");
      const heroCanvas = rig.getCanvas();
      assert.equal(heroCanvas.width, 1200);

      rig.update({ camDist: 10.0, isCloseCamera: false, faceStyle: "bean" });
      assert.equal(rig.getTier(), "mid");
      assert.equal(rig.getCanvas().width, 768);
      assert.equal(actorPool.stats().hero, 1, "switching tier must release prior tier canvas back to pool");

      rig.update({ camDist: 18.0, isCloseCamera: false, faceStyle: "bean" });
      assert.equal(rig.getTier(), "far");
      assert.equal(rig.getCanvas().width, 480);
      assert.equal(actorPool.stats().mid, 1);

      rig.releaseCanvas();
      assert.equal(rig.getCanvas(), null);
      assert.equal(rig.getTier(), null);
      assert.equal(rig.texture.image, null);
      assert.equal(actorPool.stats().far, 1);

      rig.dispose();
      actorPool.clear();
      assert.equal(actorPool.stats().total, 0);
    } finally {
      disposeBillboardSharedResources();
    }
  });
});

test("WP4 smootherstep C2 boundaries, 0.15%/f push FOV + 9:16 bounds, and deterministic whip-pan sweep", () => {
  assert.equal(smootherstep(-0.5), 0);
  assert.equal(smootherstep(0), 0);
  assert.equal(smootherstep(0.5), 0.5);
  assert.equal(smootherstep(1), 1);
  assert.equal(smootherstep(1.5), 1);

  const eps = 1e-5;
  const d1Start = smootherstep(eps) / eps;
  const d1End = (1 - smootherstep(1 - eps)) / eps;
  const d2Start = (smootherstep(2 * eps) - 2 * smootherstep(eps) + smootherstep(0)) / (eps * eps);
  const d2End = (smootherstep(1) - 2 * smootherstep(1 - eps) + smootherstep(1 - 2 * eps)) / (eps * eps);
  assert.ok(Math.abs(d1Start) < 1e-6, `expected zero first derivative at p=0, got ${d1Start}`);
  assert.ok(Math.abs(d1End) < 1e-6, `expected zero first derivative at p=1, got ${d1End}`);
  assert.ok(Math.abs(d2Start) < 1e-3, `expected zero second derivative at p=0, got ${d2Start}`);
  assert.ok(Math.abs(d2End) < 1e-3, `expected zero second derivative at p=1, got ${d2End}`);

  const railCfg = { fov: 54, basePos: [0, 1.8, 7.8], baseTarget: [0, 0.8, -2.2], grounded: true };
  const bounds = computeActorCentroid([
    { x: -1.2, y: 0, z: 0.4 },
    { x: 1.2, y: 0, z: 0.4 },
  ]);

  const pushStart = evaluate2d3dCamera("slow-push", railCfg, 0, 0, bounds, null, {
    fovDeg: 54,
    aspect: 1080 / 1920,
    shotDuration: 3.0,
  });
  const pushEnd = evaluate2d3dCamera("slow-push", railCfg, 1, 3.0, bounds, null, {
    fovDeg: 54,
    aspect: 1080 / 1920,
    shotDuration: 3.0,
  });
  const expectedEndPushFactor = 1 + 90 * 0.0015;
  const expectedEndFov = 54 / (1 + (expectedEndPushFactor - 1) * 0.55);
  assert.equal(pushStart.fov, 54);
  assert.ok(Math.abs(pushEnd.fov - expectedEndFov) < 1e-6, `expected FOV ~${expectedEndFov}, got ${pushEnd.fov}`);
  assert.ok(pushEnd.fov < pushStart.fov, "continuous slow-push must gently tighten FOV");

  const minSafeAtEnd = computeMinSafeDistance(bounds, {
    fovDeg: pushEnd.fov,
    aspect: 1080 / 1920,
    cameraType: "slow-push",
  });
  const pushEndDist = Math.hypot(
    pushEnd.position[0] - pushEnd.target[0],
    pushEnd.position[1] - pushEnd.target[1],
    pushEnd.position[2] - pushEnd.target[2]
  );
  assert.ok(pushEndDist >= minSafeAtEnd - 0.05, "push FOV must still honor 9:16 safe distance");

  const noPush = evaluate2d3dCamera("slow-push", railCfg, 1, 3.0, bounds, null, {
    fovDeg: 54,
    aspect: 1080 / 1920,
    shotDuration: 3.0,
    slowPush: false,
  });
  assert.equal(noPush.fov, 54);

  // Deterministic stateless whip-pan sweep
  const whipOpts = {
    fovDeg: 54,
    aspect: 1080 / 1920,
    shotDuration: 3.0,
    shot: { whipPan: { dir: "right", durFrames: 7, strength: 1.0 } },
  };
  const whipA = evaluate2d3dCamera("whip-pan", railCfg, 0.04, 0.12, bounds, null, whipOpts);
  const whipB = evaluate2d3dCamera("whip-pan", railCfg, 0.04, 0.12, bounds, null, whipOpts);
  assert.deepEqual(whipA, whipB, "whip-pan must be strictly stateless and deterministic");

  const whipSettled = evaluate2d3dCamera("whip-pan", railCfg, 0.5, 1.5, bounds, null, whipOpts);
  const staticAtHalf = evaluate2d3dCamera("static", railCfg, 0.5, 1.5, bounds, null, {
    fovDeg: 54,
    aspect: 1080 / 1920,
    shotDuration: 3.0,
    slowPush: false,
  });
  assert.notEqual(whipA.position[0], whipSettled.position[0], "whip-pan must sweep laterally during onset frames");
  assert.deepEqual(whipSettled.position, staticAtHalf.position, "whip-pan must settle cleanly to static framing");
  assert.deepEqual(whipSettled.target, staticAtHalf.target);
});
