---
name: lightengine-3d-diorama
description: Use when building 3D cartoon/story/explainer diorama shorts with compound 3D presets, characters, architecture, or Forma-Pipe models (`style: "3d-diorama"`).
---

# LightEngine Style: `3d-diorama`

Pre-tuned 9:16 Three.js stages with `PCFSoftShadowMap`, compound 3D props (furniture, houses, buildings, vehicles), articulated 3D characters, and `forma-3d` `.glb` support. Follow `lightengine-core` for `init -> validate -> make`.

## Allowed Enums (`styles/3d-diorama/manifest.json`)
- **moods**: `dread`, `hollow`, `calm`, `playful`, `warm`, `clinical`
- **scenes (27 stages)**:
  - *Home/Rooms*: `room`, `living_room`, `bedroom`, `bathroom`, `kitchen`, `attic`, `basement`, `corridor`
  - *Buildings/Public*: `classroom`, `cafe_shop`, `hospital_room`, `detective_office`, `office`, `elevator_lobby`, `library`, `convenience_store`, `police_station`
  - *Forest/Nature/Outdoor*: `forest`, `forest_camp`, `park`, `beach`, `street`, `alley`, `rooftop`, `town_square`, `pedestal`, `studio_stage`
- **cameras**: `static`, `slow-push`, `pull-back`, `jolt`, `orbit`
- **lighting** (`shots[].lighting`): `studio-key`, `moonlight`, `flicker`, `candle`, `neon-rim`, `sunset`, `overcast`, `studio_soft`, `noir_rim`, `warm_desk`, `cold_corridor`
- **poses** (`shots[].pose` / `actors[].pose`): `idle`, `pointing`, `thinking`, `shocked`, `walking`, `sitting`, `waving`, `cheering`, `sad`
- **effects** (`shots[].effects[]`): `warm-dust`, `rain`, `sparkles`, `snow`, `fog-heavy`
- **catalog** (`assets/catalog/`):
  - *Characters (`cast.*.character`)*: `char_mint@1.0.0`, `char_ton@1.0.0`, `char_ploy@1.0.0`
  - *Outfits (`outfit`)*: `outfit_casual_hoodie@1.0.0`, `outfit_detective_coat@1.0.0`, `outfit_street_jacket@1.0.0`, `outfit_school_uniform@1.0.0`, `outfit_cafe_dress@1.0.0`, `outfit_sport_tee@1.0.0`
  - *Hair styles*: `short`, `bob`, `long`, `ponytail`, `bun`, `spiky` · *Accessories*: `glasses`, `cap`, `backpack`, `scarf`
- **props**:
  - *Characters:* `character`, `person`
  - *Furniture/Objects:* `desk`, `chair`, `bed`, `sofa`, `table`, `lamp`, `monitor`, `laptop`, `bookshelf`, `cabinet`, `clock`, `crate`, `barrel`, `pedestal_object`, `pillar`
  - *Buildings/Outdoor:* `house`, `building`, `apartment`, `shopfront`, `doorframe`, `window_frame`, `streetlamp`, `tree`, `car`, `forma_custom`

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
  "shots": [
    {
      "id": "s1",
      "key": "b1",
      "t": "หน้าบ้านหลังนี้มี [ความลับ] ซ่อนอยู่",
      "pause": 0.3,
      "scene": "street",
      "camera": "slow-push",
      "lighting": "sunset",
      "pose": "pointing",
      "props": [
        { "type": "house", "at": "center", "scale": 1.0 },
        { "type": "character", "at": "left", "scale": 1.0 },
        { "type": "streetlamp", "at": "right", "scale": 1.0 }
      ]
    }
  ]
}
```
