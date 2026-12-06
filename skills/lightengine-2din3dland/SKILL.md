---
name: lightengine-2din3dland
description: Use when building hybrid 2D-characters-in-a-wide-3D-world story shorts or explainers (`style: "2din3dland"`) with wide game-map terrain, macro landmarks, dynamic subject-tracking cameras, GLB props, ink outlines, lit 2D billboard characters, and grounded 3D interactions/vehicles.
---

# LightEngine Style: `2din3dland`

Hybrid style inspired by `claude-animated-shorts`: crisp 2D cel-shaded cartoon characters rendered onto lit `THREE.MeshStandardMaterial` billboard cards inside an expansive wide-map Three.js 3D world with hand-painted procedural ground textures, layered macro world landmarks (`-45m .. +45m`), subtle cartoon ink outlines (`EdgesGeometry`), soft contact shadows, dynamic subject-tracking cameras, GLB prop support, and deterministic 3D interactions/vehicles.

Follow `lightengine-core` for `init -> validate -> make`.

## When to Use `2din3dland`
- **Explainer / Viral Story Shorts**: Wide game-map establishing views (`wide-establish`, `aerial-swoop`, `helicopter-flyover`, `city-pan-in`) showing continuous roads, villages (`isaan_village`, `provincial_town`, `isaan_road`), towns, hills, and environments stretching to the horizon.
- **2D Expressiveness + 3D Depth & Vehicles**: Keeps 2D Canvas line-art expressions, outfits, IK limbs, and held props while placing actors physically on 3D terrain, driving `dek_waen_moto`/`civic_car`/`racing_pickup`, picking up/handing over/spilling world items, and casting 3D shadows.

## Key Engine Systems (`styles/2din3dland/`)
- **Dynamic Subject-Tracking Camera (`camera2d3d.js`)**: Automatically computes the live centroid and bounding box of active actors and vehicles at every `progress` step (`trackActiveSubjectBounds` / `computeActorCentroid`) and enforces a 9:16 portrait margin guard (accounting for the `2.45m` 2D billboard height, FOV, and bottom subtitle lane) so `aerial-swoop`, `helicopter-flyover`, and other rails never fly past or clip characters/vehicles.
- **Macro World Landmarks (`world2d3d.js`)**: Automatically extends grounded outdoor stages across `-45m .. +45m` with depth-separated layers (**Active Play Zone**, **Midground Town/Roadside** with long roads, utility poles, houses/shophouses, road signs, trees, rice paddies & ponds, and **Horizon Backdrop** with rolling hills/skyline), keeping the play zone and camera corridor completely unobstructed.
- **Wide Billboard Placement Profile (`catalog-resolver.mjs` + `composition.mjs`)**: Uses wide `2din3dland` anchors (`left/right` foreground `±1.45m`, midground `±2.35m`, background `±3.4m`, with V-staggered center actor) so `2.06m`-wide 2D billboard cards never crowd or overlap.
- **GLB Prop Loader & Cache (`glbProps.js`)**:
  - Supports **per-prop** `prop.glb` (e.g. `"glb": "assets/glb/props/civic_car.glb"` or project-relative path) and **automatic type mapping** from `assets/glb/props/<type>.glb` for:
    - Vehicles: `civic_car`, `dek_waen_moto`, `racing_pickup`, `car` (auto-detects `wheel|tire|rim` meshes for wheel spin)
    - Foliage: `tree`
    - Buildings: `house`, `shopfront`, `building`, `apartment`
  - Auto-scales height to catalog/preset dimensions grounded at `y = 0`, enables `castShadow`/`receiveShadow`, applies `applyToonInkOutlines`, caches per URL, and falls back seamlessly to procedural `buildPresetProp` if no `.glb` file is present.

## Allowed Enums (`styles/2din3dland/manifest.json`)
- **moods**: `dread`, `hollow`, `calm`, `playful`, `warm`, `clinical`, `tense`, `horror`, `urgent`
- **scenes**: All 39 stages from `3d-diorama` (including `isaan_village`, `provincial_town`, `isaan_road`, `isaan_rice_field`, `city_skyline`, `street`, `town_square`, `forest`, `park`, `beach`, plus indoor stages).
- **cameras**: `wide-establish` (default), `aerial-swoop` (subject-tracking crane swoop), `helicopter-flyover` (subject-tracking aerial sweep), `city-pan-in`, `static`, `slow-push`, `pull-back`, `jolt`, `orbit`, `close-up`, `close-left`, `close-right`, `over-shoulder-left`, `over-shoulder-right`.
- **actions & poses**: Full deterministic 3D interaction & locomotion set (`walk`, `run`, `approach_walk`, `pick_up`, `hand_over`, `put_down`, `open_door`, `sit_talk`, `drop_spill`, `splash_throw`, `staff_strike`, `carry_backpack`, `lift_heavy`, `hold_hands`, `drag_actor`, `dragged`, `shove`, `pushed`, `hit_launch`, `ride_moto`, `drive_car`, etc.).
- **lighting & effects**: All 12 lighting presets + 15 atmospheric/post effects (`warm-dust`, `rain`, `sparkles`, `fog-heavy`, `sunset`, `overcast`, etc.).
