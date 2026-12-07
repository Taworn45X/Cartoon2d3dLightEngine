---
name: lightengine-2din3dland
description: Use when building hybrid 2D-characters-in-a-wide-3D-world story shorts or explainers (`style: "2din3dland"`) with wide game-map terrain, macro landmarks, dynamic subject-tracking cameras, GLB props, PostPipeline (InkPass/HDR Bloom/DOF/Grade), True Side-Profile/Bean characters, and grounded 3D interactions/vehicles.
---

# LightEngine Style: `2din3dland`

Hybrid style inspired by `claude-animated-shorts`: crisp 2D cel/bean-shaded cartoon characters rendered onto `cardShade` billboards inside an expansive wide-map Three.js 3D toon world (`applyTwoToneWorldShader`, `NeutralToneMapping`, 4-stop elevation sky + 3-tone clouds, HD `1024²–2048²` textures with sub-ink seams, `PostPipeline` with `InkPass` + 6-level HDR Bloom + Thin-Lens DOF + GLSL `GradePass`, and deterministic 3D interactions/vehicles).

Follow `lightengine-core` for `init -> validate -> make`.

## When to Use `2din3dland`
- **Explainer / Viral Story Shorts**: Wide game-map establishing views (`wide-establish`, `aerial-swoop`, `helicopter-flyover`, `city-pan-in`, `whip-pan`) across continuous roads, markets (`thai_market`), villages (`isaan_village`, `provincial_town`, `isaan_road`), and indoor rooms (`cafe_shop`, `convenience_store`).
- **2D Expressiveness + 3D Depth & Vehicles**: Combines 2D Canvas expressions, warm plum `inkRing` line-weight hierarchy, True Side-Profile (`bodySide`), optional `faceStyle: "bean"`, and 4-frame organic blinks with physical 3D terrain, `dek_waen_moto`/`civic_car`/`racing_pickup`, and world-locked `drop_spill` VFX.

## Key Engine Systems (`styles/2din3dland/`)
- **Shading & Post-Processing (`toonShade.js` + `postPipeline.js`)**:
  - `cardShade`: Normal-independent `MeshLambertMaterial` shader with bright shadow floor (`0.86` day), luminance-normalized scene tint, and multiply ground contact blob (`BillboardCanvasPool` across `hero 1200×760`, `mid 768×486`, `far 480×304` tiers with lazy `releaseCanvas()`).
  - `twoTone` + `PostPipeline`: Stylized two-tone world shading + `NeutralToneMapping` + 6-level mipmap HDR Bloom (`threshold 1.55`, calibrated hero bulbs/neon `2.2–3.4`) + screen-space `InkPass` (`NOINK_LAYER = 1`, `CUTOUT_INK_LAYER = 2`) + shot-aware Thin-Lens DOF + GLSL 3-way `GradePass` + stateless 9-tap `whip-pan` directional blur.
- **2D Rig & Motion Craft (`character2d.js` + `billboard2d.js`)**:
  - Automatic view switching (`front`, `frontView` moto, `bodySide` true side-profile with stacked shoulders/hips & forward shoes, `back-view` preserving outfit colors unless `silhouette: true`), zero idle breathing in 3D holds, bouncy planted walk, `computeSnapStrikeCurve` (`shove`, `throw_at`, `sword_clash`, `staff_strike`, `punch_flurry`), discrete phoneme mouths, and primary-speaker selection.
  - Supports `faceStyle: "bean"` for cleaner bean-head proportions and reduced interior strokes.
- **Dynamic Camera & Reaction Lead (`camera2d3d.js` + `shot-timeline.mjs`)**:
  - Perlin `smootherstep` camera rails, `0.15%/f` continuous slow-push creep (re-clamped to 9:16 safe bounds), 7-frame alternating `kickAt` impact shakes, stateless `whip-pan` / `shot.whipPan`, and `1–3f` expression/gaze anticipation (`reactionLeadFrames`, default `2`) before speech, impacts, or `nextShot`.
- **Macro World & HD Textures (`world2d3d.js` + `paint2d3d.js` + `glbProps.js`)**:
  - 3-zone outdoor worlds (`1024²–2048²` HD textures, `anisotropy: 16`, sub-ink seams, depression-angle water shader, `FootprintGuard`), indoor skirt exclusion, `convenience_store` left glass entrance (`z ∈ [-0.6, 1.8]`) + NavMap portal, and `assets/glb/props/<type>.glb` auto-loader.

## Allowed Enums (`styles/2din3dland/manifest.json`)
- **moods**: `dread`, `hollow`, `calm`, `playful`, `warm`, `clinical`, `tense`, `horror`, `urgent`
- **scenes (40 stages)**: All 39 core stages plus **`thai_market`** (pedestrian market lane with tents, stalls, umbrellas, string lights).
- **cameras**: `wide-establish`, `aerial-swoop`, `helicopter-flyover`, `city-pan-in`, `whip-pan` *(plus optional `shot.whipPan: { dir, at, durFrames, strength }`)*, `static`, `slow-push`, `pull-back`, `jolt`, `orbit`, `close-up`, `close-left`, `close-right`, `over-shoulder-left`, `over-shoulder-right`. *(Use `shot.slowPush: false` to disable continuous push.)*
- **actions & poses**: Includes `drink` / `drinking`, `back-view`, `punch_flurry`, `sneak`, `shove`, `pushed`, `drop_spill`, `hand_over`, `walk_in`, `ride_moto`, `drive_car`, etc.
- **props**: All 3D props plus **`market_stall`**.
- **actors[].faceStyle**: `"3d"`, `"decal"`, or **`"bean"`**.
- **lighting & effects**: All 12 lighting presets + 15 atmospheric/post effects (`warm-dust`, `rain`, `sparkles`, `fog-heavy`, `speed-lines`, `smoke-exhaust`, etc.).
