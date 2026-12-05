---
name: lightengine-2d-atmos
description: Use when building dark atmospheric, horror, mystery, or 2.5D sci-fi/space shorts in Cartoon2d3dLightEngine (`style: "2d-atmos"`).
---

# LightEngine Style: `2d-atmos`

Dark atmospheric 2.5D Cartoon Engine with rim-lit faceless silhouettes (`pose: "back-view"`), 24fps deterministic film grain, 0.45s `#cut` dip-to-black transitions, soft radial `ghost-orbs`, fog, and built-in swinging corridor/room doors. Follow `lightengine-core` for `init -> validate -> make`.

## Key Features (`styles/2d-atmos/manifest.json`)
- **Tell, Don't Show Silhouettes**: Use `pose: "back-view"` (or `silhouette: true`) on `actors[]` to render a true faceless dark silhouette from behind with rim-light — no face, no cartoon front buttons.
- **Built-in Wall Doors**: Indoor scenes (`corridor`, `haunted_corridor`, `elevator_*`, `room`, `bedroom`, `office`, `detective_office`, `hospital_room`) swing/slide their built-in wall door on `action: "open_door"` — never spawn floating doors.
- **Transitions & Pacing**: `transition: "dip-to-black"` (default on `2d-atmos`) fades cleanly at shot cuts; use `pause >= 1.5` (`music.hushPauseSec`) before reveals for 85% music ducking (`hushWindows`) + panned SFX (`knock@0.2|L*0.9`).
- **Lighting**: `moonlight`, `flicker`, `candle`, `neon-rim`, `emergency-red`, `streetlight`, `cold_corridor`, `noir_rim`, `dim-backlit`, `sunset`, `warm_desk`, `studio-key`.
- **Effects**: `fog-heavy`, `ghost-orbs` (soft radial glow), `rain`, `lightning`, `snow`, `fireflies`, `embers`, `speed-lines`, `spotlight`, `vignette-pulse`, `warm-dust`, `sparkles`, `smoke-exhaust`.
- **Actions, VFX & Vehicles**: Supports `drop_spill`, `throw_at`, `sword_clash`, `cast_spell` (with camera impact punch in `0.40..0.72`), `knockback` / `fall_down`, `zombie_walk`, `sneak`, `ride_moto` / `drive_car` (synced with `dek_waen_moto`, `civic_car`, `racing_pickup`), decoupled `expression`, and real voice lip-sync (`timing.speechEnvelope`).
- **Scenes**: All 37+ shared scenes (`haunted_corridor`, `haunted_house_isaan`, `elevator_interior`, `corridor`, `forest`, `alley`, `space`, `void`, etc.).

## Minimal Valid Example
```json
{
  "meta": { "title": "ตัวอย่าง 2D Atmos", "fps": 30, "width": 1080, "height": 1920 },
  "style": "2d-atmos",
  "mood": "horror",
  "voice": { "provider": "edge", "id": "th-TH-NiwatNeural", "rateCharsPerSec": 14.4, "pitch": "-6Hz" },
  "music": { "mood": "dread", "level": 0.18, "hushPauseSec": 1.5 },
  "cast": {
    "ton": { "character": "char_ton@1.0.0", "outfit": "outfit_detective_coat@1.0.0" }
  },
  "shots": [
    {
      "id": "s1", "key": "b1", "t": "ตีสามแล้ว แต่ไฟหน้าห้องยัง [กะพริบ] อยู่", "pause": 0.4,
      "scene": "haunted_corridor", "camera": "slow-push", "lighting": "emergency-red", "transition": "dip-to-black",
      "effects": ["fog-heavy", "ghost-orbs"],
      "actors": [{ "cast": "ton", "pose": "back-view", "hold": "flashlight", "action": "open_door", "target": "door_main", "at": "left" }],
      "props": [{ "id": "door_main", "type": "interactive_door", "at": "right", "layer": "midground" }]
    }
  ]
}
```
