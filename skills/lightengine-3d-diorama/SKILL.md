---
name: lightengine-3d-diorama
description: Use when building 3D cartoon/story/explainer diorama shorts with compound 3D presets, characters, architecture, or Forma-Pipe models (`style: "3d-diorama"`).
---

# LightEngine Style: `3d-diorama`

Pre-tuned 9:16 Three.js stages with `PCFSoftShadowMap`, compound 3D props (furniture, houses, buildings, vehicles), articulated 3D characters, and `forma-3d` `.glb` support. Follow `lightengine-core` for `init -> validate -> make`.

## Allowed Enums (`styles/3d-diorama/manifest.json`)
- **moods**: `dread`, `hollow`, `calm`, `playful`, `warm`, `clinical`, `tense`, `horror`, `urgent`
- **scenes (37 stages, with built-in 9:16 landmarks on core indoor rooms)**:
  - *Home/Rooms*: `room`, `living_room` (sofa+lamp+art), `bedroom`, `bathroom`, `kitchen` (counter+cabinets+fridge), `attic`, `basement`, `corridor`, `haunted_corridor`, `elevator_lobby`, `elevator_interior`
  - *Buildings/Public*: `classroom` (chalkboard+clock+desk), `cafe_shop` (counter+espresso+pastry+lamps+menu), `hospital_room` (bed+monitor+cross), `detective_office` (evidence board+desk), `office`, `library`, `convenience_store`, `police_station`, `rmuti_campus`
  - *Thai/Outdoor*: `isaan_rice_field`, `isaan_road`, `isaan_welcome_sign`, `haunted_house_isaan`, `mor_lam_stage`, `city_skyline`, `city_welcome_sign`, `forest`, `forest_camp`, `park`, `beach`, `street`, `alley`, `rooftop`, `town_square`, `pedestal`, `studio_stage`
- **cameras**: `static`, `slow-push`, `pull-back`, `jolt`, `orbit`, `helicopter-flyover`, `city-pan-in`, `wide-establish` (full place), `close-up`, `close-left` / `close-right` (face/reveal close-up), `over-shoulder-left` / `over-shoulder-right` (3/4 depth). `sword_clash` & `cast_spell` auto-apply subtle camera impact punch in `0.40..0.72`.
- **lighting** (`shots[].lighting`): `studio-key`, `moonlight`, `flicker`, `candle`, `neon-rim`, `sunset`, `overcast`, `studio_soft`, `noir_rim`, `warm_desk`, `cold_corridor`, `dim-backlit`
- **poses** (`shots[].pose` / `actors[].pose`): `idle`, `pointing`, `thinking`, `shocked`, `walking`, `running`, `sitting`, `waving`, `cheering`, `sad`, `scared`, `shrug`, `arms_crossed`, `facepalm`, `hide_behind`, `punch_flurry`, `mor_lam_dance`, `fon_dance`, `zombie_walk`, `sneak`, `knockback`, `fall_down`, `ride_moto`, `drive_car`
- **expressions** (`actors[].expression`): `neutral`, `happy`, `sad`, `angry`, `surprised`, `scared`, `curious`, `serious`, `smug`, `tired`, `shock`, `pop`, `whistle`, `side`, `cry`, `cool`, `sleepy`
- **actions** (`actors[].action` / `sequence[].action`): `walk`, `run`, `walk_in`, `approach_walk`, `approach_run`, `pick_up`, `hold`, `hand_over`, `put_down`, `open_door`, `sit_talk`, `stand_up`, `turn_to`, `look_at`, `punch_flurry`, `mor_lam_dance`, `fon_dance`, `shocked`, `scared`, `drop_spill`, `throw_at`, `sword_clash`, `cast_spell`, `zombie_walk`, `sneak`, `knockback`, `fall_down`, `ride_moto`, `drive_car` *(mounts actor onto `dek_waen_moto`/`civic_car`/`racing_pickup` and moves vehicle+rider along `from`/`to`/`waypoints`)*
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

## Custom 3D Models via `forma_parts[]`
- Use `Forma-Pipe` (`box`, `cyl`, `sphere`, `cone`, `torus` + `| cut(...)`, `| mat("name", color=(r,g,b), metallic=0.8, roughness=0.3)`, `| on(base)`).
- Inspect `4view` PNG via `node styles/3d-diorama/forma-build.mjs` or `cli.mjs make`.

## Minimal Valid Example
```json
{
  "meta": { "title": "ตัวอย่าง 3D Diorama", "fps": 30, "width": 1080, "height": 1920 },
  "style": "3d-diorama",
  "mood": "warm",
  "voice": { "provider": "edge", "id": "th-TH-NiwatNeural", "rateCharsPerSec": 14.4, "pitch": "+0Hz" },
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
