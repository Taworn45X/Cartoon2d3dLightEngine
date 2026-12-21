---
name: lightengine-3d-diorama
description: Use when building 3D cartoon/story/explainer diorama shorts with compound 3D presets, characters, architecture, or Forma-Pipe models (`style: "3d-diorama"`).
---

# LightEngine Style: `3d-diorama` *(DEPRECATED as standalone style)*

> **DEPRECATED (2026-12-21):** Do not select `style: "3d-diorama"` for new projects. Use:
> - **`2din3dland`** (`skills/lightengine-2din3dland/SKILL.md`) for Docker 2D-in-3D toon worlds & cinematic storytelling (`campfire-moon`, `back-3q`, `viral-pop`, `compile-beats`, `backdropSvg`).
> - **`roblox`** (`skills/lightengine-roblox/SKILL.md`) for real **Roblox Studio (Luau)** exports (`export-roblox` CLI, following `nonlooped/roblox-suite@dd9a1daa/roblox-animation`).
>
> Internal modules under `styles/3d-diorama/` remain on disk because `styles/2din3dland/` imports shared stage, sky dome, foliage, and IK helpers from them.

Pre-tuned 9:16 Three.js stages with `PCFSoftShadowMap`, compound 3D props (furniture, houses, buildings, vehicles), articulated 3D characters, and `forma-3d` `.glb` support. Follow `lightengine-core` for `init -> validate -> make`.

## Allowed Enums (`styles/3d-diorama/manifest.json`)
- **moods**: `dread`, `hollow`, `calm`, `playful`, `warm`, `clinical`, `tense`, `horror`, `urgent`
- **scenes (37 stages, with built-in 9:16 landmarks on core indoor rooms)**:
  - *Home/Rooms*: `room`, `living_room` (sofa+lamp+art), `bedroom`, `bathroom`, `kitchen` (counter+cabinets+fridge), `attic`, `basement`, `corridor`, `haunted_corridor`, `elevator_lobby`, `elevator_interior`
  - *Buildings/Public*: `classroom` (chalkboard+clock+desk), `cafe_shop` (counter+espresso+pastry+lamps+menu), `hospital_room` (bed+monitor+cross), `detective_office` (evidence board+desk), `office`, `library`, `convenience_store`, `police_station`, `rmuti_campus`
  - *Thai/Outdoor & Macro-World*: `isaan_rice_field`, `isaan_road`, `isaan_welcome_sign`, `haunted_house_isaan`, `mor_lam_stage`, `city_skyline`, `city_welcome_sign`, `forest`, `forest_camp`, `park`, `beach`, `street`, `alley`, `rooftop`, `town_square`, `pedestal`, `studio_stage`, `valley_cutaway` (continuous 3-zone cutaway house -> valley/towers -> hydro dam + mountains)
- **cameras**: `static`, `slow-push`, `pull-back`, `jolt`, `orbit`, `helicopter-flyover`, `city-pan-in`, `wide-establish` (full place), `explainer-hero` (medium-close 3/4 framing for actors + mechanisms), `cutaway-interior`, `cutaway-pullout`, `macro-midground`, `macro-landmark`, `macro-overview`, `close-up`, `close-left` / `close-right` (face/reveal close-up), `over-shoulder-left` / `over-shoulder-right` (3/4 depth). `sword_clash` & `cast_spell` auto-apply subtle camera impact punch in `0.40..0.72`. Use `cameraContinuity: "glide"` across same-scene shots for smooth continuous flight.
- **lighting** (`shots[].lighting`): `studio-key`, `moonlight`, `flicker`, `candle`, `neon-rim`, `sunset`, `overcast`, `studio_soft`, `noir_rim`, `warm_desk`, `cold_corridor`, `dim-backlit`
- **poses** (`shots[].pose` / `actors[].pose`): `idle`, `pointing`, `thinking`, `shocked`, `walking`, `running`, `sitting`, `waving`, `cheering`, `sad`, `scared`, `shrug`, `arms_crossed`, `facepalm`, `hide_behind`, `punch_flurry`, `mor_lam_dance`, `fon_dance`, `zombie_walk`, `sneak`, `knockback`, `fall_down`, `ride_moto`, `drive_car`
- **expressions** (`actors[].expression`): `neutral`, `happy`, `sad`, `angry`, `surprised`, `scared`, `curious`, `serious`, `smug`, `tired`, `shock`, `pop`, `whistle`, `side`, `cry`, `cool`, `sleepy`
- **actions** (`actors[].action` / `sequence[].action`): `walk`, `run`, `walk_in`, `approach_walk`, `approach_run`, `pick_up`, `hold`, `hand_over`, `put_down`, `open_door`, `sit_talk`, `stand_up`, `turn_to`, `look_at`, `point_at`, `grab_hold`, `crank_target` *(2-bone IK targeting `mechanism.id`, `id.socket`, or `[x,y,z]`)*, `punch_flurry`, `mor_lam_dance`, `fon_dance`, `shocked`, `scared`, `drop_spill`, `throw_at`, `sword_clash`, `cast_spell`, `zombie_walk`, `sneak`, `knockback`, `fall_down`, `ride_moto`, `drive_car` *(mounts actor onto `dek_waen_moto`/`civic_car`/`racing_pickup` and moves vehicle+rider along `from`/`to`/`waypoints`)*
- **handItems** (`actors[].hold` / `items[].type`): `magnifier`, `coffee_cup`, `clipboard`, `phone`, `briefcase`, `flashlight`, `book`, `frying_pan`, `gift_box`, `key`, `bottle_beer`, `bottle_liquor`, `microphone`, `thai_sword`, `wooden_staff` *(plus optional `actors[].holdGlb` `.glb` override)*
- **indicators** (`actors[].indicator`): `glow_nose` (localized nose bulb), `question` (`?`), `exclamation` (`!`), `sweat`, `heart`
- **effects** (`shots[].effects[]`): `warm-dust`, `rain`, `sparkles`, `snow`, `fog-heavy`, `disco-lights`, `fireflies`, `ghost-orbs`, `lightning`, `smoke-exhaust`, `confetti`, `embers`, `speed-lines`, `spotlight`, `vignette-pulse`
- **catalog** (`assets/catalog/`):
  - *Characters (`cast.*.character`)*: `char_mint@1.0.0`, `char_ton@1.0.0`, `char_ploy@1.0.0`
  - *Outfits (`outfit`)*: `outfit_casual_hoodie@1.0.0`, `outfit_detective_coat@1.0.0`, `outfit_street_jacket@1.0.0`, `outfit_school_uniform@1.0.0`, `outfit_cafe_dress@1.0.0`, `outfit_sport_tee@1.0.0`
  - *Hair (`hair.style` + optional `hair.glb`)*: `short`, `bob`, `long`, `ponytail`, `bun`, `spiky`, `bald`, `wolf_cut`, `curtain`, `messy_curl`, `twin_tails` · `hair.glb` loads a cached `.glb` normalized to the R15 head with immediate procedural fallback · *Accessories*: `glasses`, `cap`, `backpack`, `scarf`, `stethoscope`, `chef_hat`, `police_cap`, `fedora`, `nurse_cap`, `mustache`, `badge`, `headband`
- **props**:
  - *Characters:* `character`, `person`
  - *Furniture/Objects:* `desk`, `school_desk`, `chair`, `bed`, `hospital_bed`, `sofa`, `table`, `beer_table`, `counter`, `lamp`, `monitor`, `laptop`, `bookshelf`, `cabinet`, `filing_cabinet`, `clock`, `crate`, `barrel`, `pedestal_object`, `pillar`, `blackboard`, `cash_register`, `coffee_machine`, `iv_stand`, `medical_cart`, `evidence_board`, `speaker_stack`, `vending_machine`, `bench`
  - *Buildings/Outdoor/Vehicles/Animals:* `house`, `building`, `apartment`, `shopfront`, `doorframe`, `interactive_door`, `window_frame`, `streetlamp`, `tree`, `car`, `dek_waen_moto`, `civic_car`, `racing_pickup`, `buffalo`, `bird`, `dog`, `cat`, `forma_custom`

## Zero-Math Universal Explainer Recipe (`look: "toon-explainer"`)
Build 3D toon/NPR + HDR bloom explainers for **any domain** (water, biology, mechanics, data, finance, energy) without hand-calculating `[x, y, z]` coordinates:
- **Enable Mode:** Set root `"look": "toon-explainer"` and shot `"camera": "explainer-hero"` (prefer dim/contrast lighting such as `noir_rim` or `warm_desk` so HDR Bloom pops).
- **`explainerLayout` Presets (omit manual `pos`/`x`/`y`/`z` on actors & mechanisms):**
  - `host-left-mech-right`: host left (`-0.85`), mechanism(s) right (`+0.55+`), emitter above.
  - `two-hosts-mech-center`: mechanism center (`0`), 2 hosts flanking (`±1.18`), emitter centered above (`y: 2.75`).
  - `mech-closeup-solo`: 1–2 mechanisms centered (`0` or `±0.65`) + emitter above.
  - `flow-left-to-right`: 2–3 mechanisms arranged left-to-right by footprint + clear actor offset.
- **6 Universal Mechanisms (`mechanisms[]`, plus legacy `rotator`, `energy_wire`, `bulb`, `transformer_core`, `switch_cutaway`, `breaker_box`):**
  - `flow_conduit`: `medium` (`"electricity"|"water"|"blood"|"air"|"data"|"heat"`), `from` / `to` (`"id"` or `"id.in|out|top|center"`) — auto-routes curved 3D conduit without `points[]`.
  - `rotor_unit`: `attachments.type` (`"magnet"|"coil"|"blade"|"gear_tooth"`), `stand`, `rpm`, `rpmTo`.
  - `vessel_tank`: `fillFrom`, `fillTo`, `liquidColor`, `cutaway`.
  - `piston_pump`: `strokeHz`, `valveOpenAt`, `color`.
  - `process_box`: `state` (`"idle"|"active"|"overload"`), `label`.
  - `emitter_indicator`: `kind` (`"bulb"|"flame"|"signal"|"sound"`), `state` (`"off"|"blink"|"steady"|"blow"`).
- **Overlays (`x: 96..900, y: 180..1300`):** `titleStamp` (`{ text, prefix?, color? }`), `meters[]` (`[{ label, value, to?, segments?, color? }]`), `callouts[]` (`[{ text, worldPos? | screenPos?, color? }]`, auto-nudged clear of faces).
- **Cutaway Glide, `macroTheme`, IK & Loop:** Pair `scene: "valley_cutaway"` with root `"macroTheme": "power_grid" | "water_supply" | "internet_network" | "generic_town"` (never mix cross-theme landmarks or leave wires/pipes poking blank walls; preserve complete `Source -> Transform -> Transport -> LocalNode -> Home` chain & full cutaway house/yard detail). Glide across `cutaway-interior` -> `cutaway-pullout` -> `macro-midground` -> `macro-landmark` / `macro-overview` with `cameraContinuity: "glide"`. Drive presenter hands with `action: "point_at" | "grab_hold" | "crank_target"` (`target: "<mechId>" | "<mechId>.<socket>" | [x,y,z]`). Set root `"loop": true` for seamless loop wrap-back.

```json
{
  "explainerLayout": "flow-left-to-right",
  "camera": "explainer-hero",
  "titleStamp": { "prefix": "HOW IT WORKS", "text": "ปั๊มน้ำกรองสะอาด" },
  "meters": [{ "label": "แรงดันน้ำ", "value": 0.2, "to": 0.9, "segments": 10 }],
  "mechanisms": [
    { "id": "pump", "type": "piston_pump", "strokeHz": 1.6 },
    { "id": "filter", "type": "process_box", "state": "active", "label": "FILTER" },
    { "id": "tank", "type": "vessel_tank", "fillFrom": 0.2, "fillTo": 0.85, "cutaway": true },
    { "type": "flow_conduit", "medium": "water", "from": "pump.out", "to": "filter.in" },
    { "type": "flow_conduit", "medium": "water", "from": "filter.out", "to": "tank.in" }
  ]
}
```

## Custom 3D Models via `forma_parts[]`
- Use `Forma-Pipe` (`box`, `cyl`, `sphere`, `cone`, `torus` + `| cut(...)`, `| mat("name", color=(r,g,b), metallic=0.8, roughness=0.3)`, `| on(base)`).
- Inspect `4view` PNG via `node styles/3d-diorama/forma-build.mjs` or `cli.mjs make`.

- **voice (primary offline Thai TTS recommended)**: Wayu Kokoro Thai v1 (`provider: "kokoro"`, verified speakers: `m_young_clear` for male `ครับ`, `f_young_bright` / `f_young_clear` for female `ค่ะ/คะ`, `m_mid_warm` for documentary), with `edge` (`th-TH-NiwatNeural` / `th-TH-PremwadeeNeural`) as optional online fallback.

## Minimal Valid Example
```json
{
  "meta": { "title": "ตัวอย่าง 3D Diorama", "fps": 30, "width": 1080, "height": 1920 },
  "style": "3d-diorama",
  "mood": "warm",
  "voice": { "provider": "kokoro", "id": "m_young_clear", "rateCharsPerSec": 14.4, "pitch": "+0Hz" },
  "music": { "mood": "calm", "level": 0.16, "hushPauseSec": 1.5 },
  "cast": {
    "mint": { "character": "char_mint@1.0.0", "outfit": "outfit_casual_hoodie@1.0.0" },
    "ton": { "character": "char_ton@1.0.0", "outfit": "outfit_street_jacket@1.0.0" }
  },
  "shots": [
    {
      "id": "s1",
      "key": "b1",
      "t": "หน้าบ้านหลังนี้มี [ความลับ] ซ่อนอยู่",
      "pause": 0.3,
      "scene": "street",
      "staging": "confront",
      "camera": "slow-push",
      "lighting": "sunset",
      "actors": [
        { "id": "mint", "cast": "mint", "talking": true },
        { "id": "ton", "cast": "ton" }
      ]
    }
  ]
}
```
> **Spatial Rule:** Never spawn `house`, `building`, `apartment`, `shopfront`, `tree`, or `streetlamp` inside `props[]` on prebuilt stages (`street`, `isaan_village`, `thai_market`, `living_room`, etc.)—those worlds already include buildings, roads, and trees. Use `shot.staging` (`dialogue`, `argue`, `chase`, `walk_together`, `confront`, `sit_talk`, `hand_over`, `spill`, `pass_by`) for multi-actor movement and interaction.
