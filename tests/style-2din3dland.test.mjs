import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateStoryboard } from "../core/qa/validate.mjs";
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
} from "../styles/2din3dland/camera2d3d.js";
import { classifyWorldTheme, isInCameraOrPlayCorridor, WORLD_ZONES, FootprintGuard } from "../styles/2din3dland/world2d3d.js";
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
