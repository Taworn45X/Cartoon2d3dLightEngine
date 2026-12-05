---
name: lightengine-2d-sketch
description: Use when building 2D cel-shaded cartoon or hand-drawn explainer shorts in Cartoon2d3dLightEngine (`style: "2d-sketch"`).
---

# LightEngine Style: `2d-sketch`

Unified 9:16 HTML5 Canvas 2D Cel-Shaded Cartoon & Explainer Engine sharing the full Asset Catalog (`cast`/`actors[]`, 14+ career outfits, 37+ scenes, actions, hand items) with 6fps hand-drawn wobble, paper grain, comic title `chips[]`, and big green count-up `counter` numbers (`atWord` word-sync). Follow `lightengine-core` for `init -> validate -> make`.

## Key Features (`styles/2d-sketch/manifest.json`)
- **Shared Catalog (`cast` + `shots[].actors[]`)**: Reuse the exact same characters (`char_mint@1.0.0`, `char_ton@1.0.0`, `char_ploy@1.0.0`), outfits, `expression` (`neutral`, `happy`, `sad`, `angry`, `surprised`, `scared`, `curious`, `serious`, `smug`, `tired`), `pose`, `action`, and `hold` items (`thai_sword`, `wooden_staff`, `coffee_cup`, `frying_pan`, etc.) as `3d-diorama`.
- **Combat, VFX & Vehicles**: Supports `drop_spill`, `throw_at`, `sword_clash` (with camera impact punch), `cast_spell` (Thai Yant circle + beam + camera punch), `knockback` / `fall_down`, `zombie_walk`, `sneak`, and `ride_moto` / `drive_car` synced with `dek_waen_moto`, `civic_car`, `racing_pickup`, plus real voice lip-sync (`timing.speechEnvelope`) and multi-effects (`embers`, `speed-lines`, `spotlight`, `vignette-pulse`, `rain`, `confetti`, etc.).
- **Explainer Overlays**:
  - `shots[].chips`: Array of `{ "text": "กาแฟวันละ [65 บาท]", "atWord": "กาแฟ", "small": false }` — comic shadow card with red left accent ribbon in the safe top lane.
  - `shots[].counter`: `{ "from": 0, "to": 23725, "prefix": "฿", "suffix": " / ปี", "atProgress": 0.2, "dur": 1.4, "y": 530 }` — animated green count-up number.
- **Built-in Wall Doors**: Indoor scenes (`room`, `corridor`, `living_room`, `bedroom`, `elevator_*`, etc.) animate their own architectural wall door on `action: "open_door"` — never spawn floating duplicate doors.
- **Scenes**: Legacy (`blank`, `desk`, `whiteboard`, `split`, `stage`) + all 37 shared scenes (`cafe_shop`, `classroom`, `isaan_rice_field`, `mor_lam_stage`, `city_skyline`, `street`, `room`, etc.).
- **Legacy Rust Backend**: Pass `--backend rust` to `cli render` only if explicitly needed.

## Minimal Valid Example
```json
{
  "meta": { "title": "ตัวอย่าง 2D Sketch", "fps": 30, "width": 1080, "height": 1920 },
  "style": "2d-sketch",
  "mood": "warm",
  "voice": { "provider": "edge", "id": "th-TH-PremwadeeNeural", "rateCharsPerSec": 14.4, "pitch": "+0Hz" },
  "cast": {
    "mint": { "character": "char_mint@1.0.0", "outfit": "outfit_barista@1.0.0" }
  },
  "shots": [
    {
      "id": "s1", "key": "b1", "t": "กาแฟวันละ [65 บาท] ครบปีเสียเท่าไหร่",
      "scene": "cafe_shop", "camera": "slow-push",
      "chips": [{ "text": "กาแฟวันละ [65 บาท]", "atProgress": 0.05 }, { "text": "ตัวเลขเป็นตัวอย่างคำนวณ", "small": true, "atProgress": 0.25 }],
      "counter": { "from": 0, "to": 23725, "prefix": "฿", "suffix": " / ปี", "atProgress": 0.2, "dur": 1.5, "y": 530 },
      "actors": [{ "cast": "mint", "pose": "waving", "hold": "coffee_cup", "at": "center" }]
    }
  ]
}
```
