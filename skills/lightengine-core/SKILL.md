---
name: lightengine-core
description: Use when authoring storyboard.json, running validate, synthesizing Thai TTS, mixing SFX/music, or running render and QA in Cartoon2d3dLightEngine.
---

# LightEngine Core

## Pipeline (`init` -> `validate` -> `make`)
1. Run `<cli> init <proj> --style <2d-sketch|2d-atmos|3d-diorama|2din3dland>` to generate a valid starter `projects/<proj>/storyboard.json` + print allowed enums.
2. Edit `storyboard.json` using **one** style skill's exact enums.
3. Run `<cli> make <storyboard.json|dir>` (runs `validate` -> `voice` -> `forma-build` if 3D -> `render` -> `luma-check` + `540x960` `sheet.jpg`).
4. Or run steps individually: `validate` (`<50ms` + closest-match hints) -> `voice` (`edge-tts` + Thai LCS + `mix.wav` + `.srt`) -> `render` (`1080x1920` single-pass + QA) -> `frames` (`sheet.jpg`).
5. **QA**: Verify 9:16 safe zones (top `<160`, bottom `>1580`, right `x>920,y>880`, subtitle lane `x:80..1000,y:1210..1520`), luma/freeze, and `540x960` contact sheet.

## CLI: Local vs Docker
- **Local** (`cwd: Projectindeveloper/Cartoon2d3dLightEngine`): `node core/cli.mjs <cmd>` (or `npm run <cmd> -- ...`)
- **Docker** (`docker-compose.yml`: service `lightengine`, mounts `./projects:/workspace/projects`, `ENTRYPOINT ["node","/workspace/core/cli.mjs"]`): `docker compose run --rm lightengine <cmd>`

| Step | Command & Verified Flags |
| :--- | :--- |
| Doctor | `<cli> doctor` |
| Init Starter | `<cli> init <slug> [--style 2d-sketch\|2d-atmos\|3d-diorama\|2din3dland] [--template comedy\|horror\|action\|explainer\|street_race] [--force]` *(beat blueprint — always replace plot/scenes/outfits/dialogue for each new story)* |
| Validate | `<cli> validate <storyboard.json\|dir> [--fix]` *(`--fix` auto-snaps enum typos, strips forbidden architecture props on prebuilt stages, upgrades static `running`/`walking` poses, fills missing `id`/`key`, and spreads overlapping `at` slots)* |
| Lock Assets | `<cli> lock <storyboard.json\|dir> [--seed <int>]` |
| Voice | `<cli> voice <storyboard.json\|dir> [--force] [--tempo <n>]` |
| One-Cmd Make | `<cli> make <storyboard.json\|dir> [--draft] [--force] [--max-duration <sec>]` *(use `--draft` for fast 540×960 @ 15fps QA)* |
| Render / Frames | `<cli> render <storyboard.json\|dir> [--draft] [--out <mp4>] [--max-duration <sec>]` / `<cli> frames <storyboard.json\|dir>` |
| 2D Rust Binary | `engine-2d --storyboard <path> --timing <path> --out <out.mp4\|.svg> [--frame <n>]` *(Docker: `--entrypoint engine-2d lightengine ...`)* |
| Safe-Area QA | `node core/qa/safe-area.mjs --storyboard <path> [--timing <path>] [--style <name>]` |
| Luma / Video QA | `node core/qa/luma-check.mjs --video <final.mp4> [--samples 8]` · `node core/qa/video-qa.mjs --video <final.mp4> [--timing <timing.json>]` · `node core/qa/sheet.mjs --video <final.mp4> [--out <sheet.jpg>] [--cols 4] [--rows 4]` |

## `storyboard.json` Schema (`additionalProperties: false`)
- **Root (req)**: `meta`, `style` (`"2d-sketch"|"2d-atmos"|"3d-diorama"|"2din3dland"`), `mood` (in style manifest), `voice`, `shots` (>=1). Optional: `music`, `seed` (int), `cast` (reusable character map, shared across 2D & 3D), `assetLock` (pinned catalog hashes via `cli lock`).
- **`meta`**: `{ title (str), fps (1..120), width (120..4096), height (120..4096) }`.
- **`voice`**: `{ provider ("edge"|"elevenlabs"|"piper"|"sapi"; "edge" & "elevenlabs" active), id ("th-TH-PremwadeeNeural"|"th-TH-NiwatNeural"|ElevenLabs voice_id), rateCharsPerSec? (0..40, 14.4), pitch? ("+0Hz"), edgeRate? ("+0%"), modelId?, stability?, similarityBoost?, style? }`. Configure `.env` (`ELEVENLABS_ENABLED=true|false`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_OVERRIDE_ALL=true|false`) to toggle or override without editing storyboards.
- **`music`**: `{ mood? ("dread"|"hollow"|"calm"|"playful"|"none"), level? (0..1, 0.18), hushPauseSec? (0..30, 1.5) }`.
- **`shots[]`**: `{ id (unique), key (unique), t (str), scene (manifest), staging? ("dialogue"|"argue"|"chase"|"walk_together"|"confront"|"sit_talk"|"hand_over"|"spill"|"pass_by"), mood?, say?, pause? (0..30), sfx?, camera? (manifest, "static"), cameraBeats? ([{ at, camera, dur?, cut? }]), slowPush? (bool, default true), whipPan? ({ dir, at?, durFrames?, strength? }), reactionLeadFrames? (0..3, default 2), pose? (manifest), lighting? (manifest), effects? (manifest), fxCards? ([{ type, at?, dur?, target?, x?, y?, z?, scale? }]), foreground? ("none"|"bush"|"leaves"|"cart"|"railing"|"auto"), crowd? ("none"|"sparse"|"market"|"street"), chips? ([str|{ text, small?, atWord?, atProgress? }]), counter? ({ from?, to, prefix?, suffix?, atWord?, atProgress?, dur?, y?, color? }), transition? ("dip-to-black"|"flash"|"crossfade"|"none"), actors? ([{ id?, cast, outfit?, hair? ({ style?, color?, glb?, scale?, offset? }), accessories?, pose?, expression?, faceStyle? ("3d"|"decal"|"bean"), action?, hold?, holdGlb?, target?, object?, seatOn?, seatSlot?, from?, to?, waypoints?, actionStart?, actionEnd?, sequence?, indicator?, silhouette?, talking?, at?, layer?, facing?, x?, y?, z?, scale? }]), props? ([{ id?, type? (manifest), asset? (catalog id@ver), at?, layer?, facing?, scale?, x?, y?, z?, rotationY? }]), items? ([{ id, type, x?, y?, z?, onProp?, owner?, scale? }]), forma_parts? ([{ id, pipe }], 3d-diorama) }`.
- **Automatic Audio-Driven & Scene-Alive Polish**: `voice`/`render` automatically master audio to `-14 LUFS` (`loudnorm=I=-14:TP=-1.5:LRA=7`), extract `timing.speechEnvelope` for real voice lip-sync (both 2D & 3D, with sine-wave fallback), add scene-matched ambience/footsteps, apply dynamic camera impact punch during `sword_clash` & `cast_spell` (`0.40..0.72`), enable subtle auto look-at between co-starring actors (opt out with `lookAt: "camera"`), add 3D practical stage lights, and render Thai comic SFX impact pop-ups in 2D (`shots[].comicSfx: false` to disable).

## Medium-Model Quality Rules & Progressive References
Load ONLY the reference needed for the current step (each <700 tokens):
- **Directing Plan:** `skills/lightengine-core/references/directing-plan.md` (World Rule -> Per-Beat Table -> Living Places -> 4-Question Actor Check -> Opening Proof Gate)
- **Story & Hook:** `skills/lightengine-core/references/script-and-hook.md` (3s hook, <=55 Thai chars/shot, `t`/`say`/gender match, natural closing)
- **Genre Craft:** `skills/lightengine-core/references/genre-craft.md` (`2d-sketch` explainer arc, `2d-atmos` horror "tell don't show" + safeguards, `3d-diorama` landmarks & continuity)
- **QA & Fixes:** `skills/lightengine-core/references/qa-and-troubleshooting.md` (mandatory 6-point `sheet.jpg` gate + fast error table)
- **Full Brain SOP:** `LightEngineBrain/05_Procedural_Memory/SOP_Medium_Model_Short_Video_Playbook.md`

## Thai `[accent]` / `say` / `sfx` / `pause` Rules
- Plan each shot around one visible story beat. For a 30–40 second short, start with roughly 8–10 distinct beats and adjust to the actual story and speech; avoid long static paragraphs. Make the first beat clear, vary framing and reactions, and show the payoff.
- Write short speech chunks, preferably under 55 Thai characters; validator warns about especially long shots. The caption renderer splits speech into short, timed cues: inspect the rendered Thai text and listen to the voice, rather than treating passing validation as an editorial review.
- Preserve natural speech speed by default; only set an explicit tempo when it improves the actual recording. Place sound cues at visible actions and check continuity across cuts.
- Editing reference: https://github.com/yuzhang-zhong/roblox-style-video/blob/a4e7721502775ba9df13668b89f8bb5b8ec6643c/references/short-video-beats-and-audio.md (adapt the storytelling guidance to this engine's own assets).
- **`[accent]`**: Wrap keyword in `[...]` inside `t` (no spaces for single-word highlight); stripped before TTS.
- **`say`**: Spoken Thai phonetic override for digits/English/abbreviations; LCS maps timings back to `t`.
- **`pause`**: Pre-speech silence (`0..30`s). `pause >= music.hushPauseSec` (default `1.5`) creates `hushWindows` ducking music to `0.12`.
- **`sfx`**: String or string[] from `tick, pop, blip, ding, chime, whoosh, knock, thud`. Syntax: `"<name>[@w:<word>|<offsetSec>][|<pan>*<gain>]"` (`pan`: `L`, `R`, or `-1..1`). Scene cuts auto-add `whoosh`.
