---
name: lightengine-core
description: Use when authoring storyboard.json, running validate, synthesizing Thai TTS, mixing SFX/music, or running render and QA in Cartoon2d3dLightEngine.
---

# LightEngine Core

## Pipeline (`init` -> `validate` -> `make`)
1. Run `<cli> init <proj> --style <2din3dland|roblox|2d-sketch|2d-atmos>` *(legacy standalone `3d-diorama` is deprecated — use `2din3dland` for Docker 2D-in-3D or `roblox` for Roblox Studio Luau export)* — OR for mid-tier models use the **2-step Beat Sheet pipeline**: `<cli> compile-beats projects/<proj>/beats.json --out projects/<proj>/storyboard.json`.
2. Edit `storyboard.json` using **one** style skill's exact enums.
3. Run `<cli> make <storyboard.json|dir>` (runs `validate` -> `voice` -> `forma-build` if 3D -> `render` -> `luma-check` + `540x960` `sheet.jpg`).
4. Or run steps individually: `validate` (`<50ms` + closest-match hints) -> `voice` (offline `kokoro` Wayu Thai v1 or `edge` + Thai LCS + `mix.wav` + `.srt`) -> `render` (`1080x1920` single-pass + QA) -> `frames` (`sheet.jpg`).
5. **QA**: Verify 9:16 safe zones (top `<160`, bottom `>1580`, right `x>920,y>880`, subtitle lane `x:80..1000,y:1210..1520`), luma/freeze, and `540x960` contact sheet.

## CLI: Local vs Docker
- **Local** (`cwd: Projectindeveloper/Cartoon2d3dLightEngine`): `node core/cli.mjs <cmd>` (or `npm run <cmd> -- ...`)
- **Docker** (`docker-compose.yml`: service `lightengine`, mounts `./projects:/workspace/projects`, `ENTRYPOINT ["node","/workspace/core/cli.mjs"]`): `docker compose run --rm lightengine <cmd>`

| Step | Command & Verified Flags |
| :--- | :--- |
| Doctor | `<cli> doctor` |
| Init Starter | `<cli> init <slug> [--style 2din3dland\|roblox\|2d-sketch\|2d-atmos] [--template comedy\|horror\|action\|explainer\|street_race\|cinematic_story] [--force]` *(beat blueprint — always replace plot/scenes/outfits/dialogue for each new story)* |
| Compile Beats | `<cli> compile-beats <beats.json> [--out <storyboard.json>]` *(2-step cinematic director compiler: `2din3dland`, `narrativeMode: "story"`, `subtitleStyle: "viral-pop"`, auto `embers`/`shadow_bg`, camera rhythm, default `kokoro` Thai voice with `omnivoice` secondary)* |
| Export Roblox | `<cli> export-roblox <storyboard.json> [--out <dir>]` *(exports `StoryboardData.luau`, `Director.server.luau`, `SubtitleGui.client.luau`, `manifest.export.json` following `nonlooped/roblox-suite@dd9a1daa/roblox-animation`)* |
| Validate | `<cli> validate <storyboard.json\|dir> [--fix] [--strict]` *(`--fix` auto-snaps enum typos, strips forbidden architecture props on prebuilt stages, upgrades static `running`/`walking` poses, fills missing `id`/`key`, and spreads overlapping `at` slots; `--strict` fails on any anti-slop warning)* |
| Lock Assets | `<cli> lock <storyboard.json\|dir> [--seed <int>]` |
| Voice | `<cli> voice <storyboard.json\|dir> [--force] [--tempo <n>] [--strict]` |
| One-Cmd Make | `<cli> make <storyboard.json\|dir> [--draft] [--force] [--strict] [--max-duration <sec>]` *(use `--draft` for fast 540×960 @ 15fps QA)* |
| Render / Frames | `<cli> render <storyboard.json\|dir> [--draft] [--out <mp4>] [--max-duration <sec>]` / `<cli> frames <storyboard.json\|dir>` |
| 2D Rust Binary | `engine-2d --storyboard <path> --timing <path> --out <out.mp4\|.svg> [--frame <n>]` *(Docker: `--entrypoint engine-2d lightengine ...`)* |
| Safe-Area QA | `node core/qa/safe-area.mjs --storyboard <path> [--timing <path>] [--style <name>]` |
| Luma / Video QA | `node core/qa/luma-check.mjs --video <final.mp4> [--samples 8]` · `node core/qa/video-qa.mjs --video <final.mp4> [--timing <timing.json>]` · `node core/qa/sheet.mjs --video <final.mp4> [--out <sheet.jpg>] [--cols 4] [--rows 4]` |

## `storyboard.json` Schema (`additionalProperties: false`)
- **Root (req)**: `meta`, `style` (`"2din3dland"|"roblox"|"2d-sketch"|"2d-atmos"`, legacy `"3d-diorama"` deprecated), `mood` (in style manifest), `voice`, `shots` (>=1). Optional: `subtitleStyle` (`"default"|"viral-pop"`), `narrativeMode` (`"explainer"|"story"`), `hudMode` (`"default"|"clean"`), `look` (`"standard"|"toon-explainer"`, default `"standard"`), `macroTheme` (`"power_grid"|"water_supply"|"internet_network"|"generic_town"`, default `"generic_town"`), `loop` (`bool`, default `false`), `music`, `seed` (int), `cast` (reusable character map, shared across 2D & 3D), `assetLock` (pinned catalog hashes via `cli lock`).
- **`meta`**: `{ title (str), fps (1..120), width (120..4096), height (120..4096) }`.
- **`voice`**: `{ provider ("kokoro"|"omnivoice"|"edge"|"elevenlabs"|"makham"|"thonburian"|"piper"|"sapi"), id, refAudio?, refText?, instruct?, cast? ({ [speaker]: voiceId | { id, provider?, pitch?, edgeRate?, refAudio?, refText?, instruct?, modelId? } }), rateCharsPerSec? (0..40, 14.4), pitch? ("+0Hz"), edgeRate? ("+0%"), modelId?, stability?, similarityBoost?, style? }`. **Primary Thai TTS:** `provider: "kokoro"` (`m_mid_warm`, `m_young_clear`, `f_young_bright`); **Secondary / GPU:** `provider: "omnivoice"` (`narrator_male` auto-clones locked narrator `assets/voice_refs/narrator_thai_clean.wav`; character presets: `m_young`, `f_young`, `narrator_female`, `m_elder`, `f_elder`); **Docker-only fallback:** `edge` (`th-TH-NiwatNeural` / `th-TH-PremwadeeNeural`). Configure `.env` (`OMNIVOICE_OVERRIDE_ALL`, `KOKORO_OVERRIDE_ALL`, `ELEVENLABS_ENABLED`, `ELEVENLABS_API_KEY`) to toggle or override without editing storyboards.
- **`music`**: `{ mood? ("dread"|"hollow"|"calm"|"playful"|"none"), level? (0..1, 0.18), hushPauseSec? (0..30, 1.5) }`.
- **`shots[]`**: `{ id (unique), key (unique), t (str), speaker?, speakerLabel?, voice?, scene (manifest), staging? ("dialogue"|"argue"|"chase"|"walk_together"|"confront"|"sit_talk"|"hand_over"|"spill"|"pass_by"), explainerLayout? ("host-left-mech-right"|"two-hosts-mech-center"|"mech-closeup-solo"|"flow-left-to-right"), mood?, say?, pause? (0..30), twist? (bool), sfx?, camera? (manifest, "static"), cameraContinuity? ("cut"|"glide"), cameraBeats? ([{ at, camera, dur?, cut? }]), slowPush? (bool, default true), whipPan? ({ dir, at?, durFrames?, strength? }), reactionLeadFrames? (0..3, default 2), pose? (manifest), lighting? (manifest), effects? (manifest), fxCards? ([{ type, at?, dur?, target?, x?, y?, z?, scale? }]), foreground? ("none"|"bush"|"leaves"|"cart"|"railing"|"auto"), crowd? ("none"|"sparse"|"market"|"street"), chips? ([str|{ text, small?, atWord?, atProgress? }]), counter? ({ from?, to, prefix?, suffix?, atWord?, atProgress?, dur?, y?, color? }), titleStamp? ({ text, prefix?, at?, duration?, color?, y? }), meters? ([{ label, value, to?, segments?, color?, at? }]), callouts? ([{ text, worldPos?, screenPos?, color?, at?, duration? }]), eraBadge? ({ text, icon?, color? }), failureMark? ({ kind?, at?, duration?, worldPos?, screenPos?, label? }), crossOutTag? ({ wrong, right, at?, duration?, crossAt?, y? }), magnifierBubble? ({ label, sublabel?, kind?, counterFrom?, counterTo?, counterUnit?, at?, duration?, screenPos?, worldPos? }), compareCard? ({ leftLabel, leftValue, rightLabel, rightValue, ratio?, at?, duration?, color? }), contextHud? ({ badge?, badgeColor?, time?, location? }), factToast? ({ tag, tagColor?, headline, source?, at?, duration? }), statCard? ({ title, valueFrom?, valueTo?, prefix?, suffix?, valueText?, subtitle?, source?, accentColor?, at?, duration? }), rankCard? ({ title, subtitle?, rows, at?, duration? }), stampGrid? ({ title, stamps, columns?, at?, duration? }), svgOverlays? ([{ id?, svg, slot? ("phone-screen"|"center-insert"|"top-card"|"pip-top-right"), motion? ("pop"|"slide-up"|"zoom-in"|"float"|"none"), at?, duration?, scale?, dimBg?, y? }]), povFrame? ("window_home"|"window_train"|"window_plane"), mechanisms? ([{ id?, type, ... }]), transition? ("dip-to-black"|"flash"|"crossfade"|"none"), actors? ([{ id?, cast, outfit?, hair? ({ style?, color?, glb?, scale?, offset? }), accessories?, pose?, expression?, faceStyle? ("3d"|"decal"|"bean"), action?, hold?, holdGlb?, target?, object?, seatOn?, seatSlot?, from?, to?, waypoints?, actionStart?, actionEnd?, sequence?, indicator?, silhouette?, talking?, at?, layer?, facing?, x?, y?, z?, scale? }]), props? ([{ id?, type? (manifest), asset? (catalog id@ver), svg? ("assets/svg/<name>.svg"), framed?, billboard?, width?, height?, at?, layer?, facing?, scale?, x?, y?, z?, rotationY?, showAt?, hideAt? }]), items? ([{ id, type, x?, y?, z?, onProp?, owner?, scale? }]), forma_parts? ([{ id, pipe }], 3d-diorama) }`.
- **Automatic Audio-Driven & Scene-Alive Polish**: `voice`/`render` automatically master audio to `-14 LUFS` (`loudnorm=I=-14:TP=-1.5:LRA=7`), balance procedural room-tone ambience to `-32 LUFS` (`TP=-9`), extract `timing.speechEnvelope` for real voice lip-sync (both 2D & 3D with alive idle breathing, talking beat gestures, grounded `fall_down`, and subtle `static` drift), add scene-matched footsteps, apply dynamic camera impact punch during `sword_clash` & `cast_spell` (`0.40..0.72`), enable subtle auto look-at between co-starring actors (opt out with `lookAt: "camera"`), add 3D practical stage lights, drive distance-synced 2D-in-3D locomotion (`strideDist` + vertical back-view depth gait), frame outdoor `wide-establish` shots at `>=60°` FOV (`~8–11m` span), render real 3D `lightning` bolts + storm sky/sharp `rain`, and render Thai comic SFX impact pop-ups in 2D (`shots[].comicSfx: false` to disable).

## Zero-Math Universal Explainer Recipe (`3d-diorama` `look: "toon-explainer"` & `2din3dland`)
Author explainers for **any topic** (water, biology, mechanics, data, finance, energy) without guessing `[x, y, z]` coordinates:
1. **Look & Camera:** Set root `"look": "toon-explainer"` (on `3d-diorama`; `2din3dland` uses toon+ink+bloom by default) and shot `"camera": "explainer-hero"` (medium-close 3/4 framing).
2. **`shots[].explainerLayout` Presets (auto-places actors, mechanisms, and hanging emitters with safe clearances):**
   - `host-left-mech-right`: presenter on left (`x: -0.85`), mechanism(s) on right (`x: +0.55+`), emitter centered above.
   - `two-hosts-mech-center`: mechanism centered (`x: 0`), 2 actors flanking (`x: ±1.18`), emitter centered above (`y: 2.75`).
   - `mech-closeup-solo`: 1–2 mechanisms centered (`x: 0` or `[-0.65, +0.65]`) with emitter above.
   - `flow-left-to-right`: 2–3 mechanisms spaced left-to-right by footprint; optional actor neatly offset.
3. **6 Universal Mechanisms (`shots[].mechanisms[]` — legacy 6 `rotator`, `energy_wire`, `bulb`, `transformer_core`, `switch_cutaway`, `breaker_box` also supported):**
   - `flow_conduit`: `{ type: "flow_conduit", medium: "electricity"|"water"|"blood"|"air"|"data"|"heat", from: "srcId", to: "dstId", speed?, pulseCount? }` *(auto-routes 3D curved conduit between `id.in|out|top|center` sockets — omit manual `points[]`)*
   - `rotor_unit`: `{ id, type: "rotor_unit", attachments: { type: "magnet"|"coil"|"blade"|"gear_tooth" }, stand?, rpm?, rpmTo? }`
   - `vessel_tank`: `{ id, type: "vessel_tank", fillFrom, fillTo, liquidColor?, cutaway? }`
   - `piston_pump`: `{ id, type: "piston_pump", strokeHz?, valveOpenAt?, color? }`
   - `process_box`: `{ id, type: "process_box", state: "idle"|"active"|"overload", label? }`
   - `emitter_indicator`: `{ id, type: "emitter_indicator", kind: "bulb"|"flame"|"signal"|"sound", state: "off"|"blink"|"steady"|"blow", blinkHz? }`
4. **Safe-Area Motion Overlays & 5 Universal Explanation Widgets (clamped inside `x: 96..900, y: 180..1300`, clear of faces & subtitles):**
   - `titleStamp` / `meters[]` / `callouts[]`: `{ text, prefix?, color?, y? }` · `[{ label, value, to?, segments?, color?, at? }]` · `[{ text, worldPos?|screenPos?, color?, at?, duration? }]`
   - `eraBadge`: `{ text, icon? ("flame"|"clock"|"wave"|"home"|"flask"|"leaf"|"heart"|"gear"), color? }` *(top-left context pill; shifts `titleStamp` to `y >= 252`)*
   - `failureMark`: `{ kind? ("cross"|"check"), at?, duration?, worldPos?|[x,y,z], screenPos?|[nx,ny], label? }`
   - `crossOutTag`: `{ wrong, right, at?, duration?, crossAt?, y? }` *(animated strike-through over misconception + correct answer below)*
   - `magnifierBubble`: `{ label, sublabel?, kind? ("molecules"|"waves_filter"|"cells"|"gears"|"layers"|"particles"), counterFrom?, counterTo?, counterUnit?, at?, duration?, worldPos?|screenPos? }`
   - `compareCard`: `{ leftLabel, leftValue, rightLabel, rightValue, ratio? (0.1..1), at?, duration?, color? }`
5. **Storytelling Causal Ladder, Cutaway Macro-World, `macroTheme`, Target IK & Seamless Loop:**
   - **Causal Ladder & AV Table (`SOP_Universal_Explainer_Storytelling.md`):** Plan explainers with a 2s relatable hook -> `Problem -> Fix -> New Problem` (`"But... -> So you... -> That's the [Name]"`) -> real-world payoff, drafting the 4-column `Beat | Voiceover | Exact Visual Action | What It Explains` table before writing `storyboard.json`.
   - **Macro-World, `macroTheme` & Anti-Slop Gate:** Pair `scene: "valley_cutaway"` with root `"macroTheme"` (`"power_grid"` | `"water_supply"` | `"internet_network"` | `"generic_town"`) so Zone 2–3 landmarks match the domain without leaking cross-theme props. Follow the Causal Chain (`Source -> Transform -> Transport -> LocalNode -> Home` — never poke wires/pipes into blank walls) and verify full cutaway interior/yard detail before approving `sheet.jpg`. Use cameras `cutaway-interior`, `cutaway-pullout`, `macro-midground`, `macro-landmark`, `macro-overview` with `cameraContinuity: "glide"` on consecutive same-scene shots for smooth zero-jump flight.
   - **Character IK Actions (`actors[].action`):** `point_at`, `grab_hold`, `crank_target` with `target: "<mechId>" | "<mechId>.<socket>" | [x,y,z]` (`crank_target` syncs hand orbit to `rotator`/`rotor_unit` spin in both `3d-diorama` and `2din3dland`).
   - **Seamless Loop:** Set root `"loop": true` to wrap playback cleanly (`t >= duration -> 0` in `player.html`) and glide the final 15% of the last shot back to shot 0 when sharing the same scene.

## Medium-Model Quality Rules & Progressive References
Load ONLY the reference needed for the current step (each <700 tokens):
- **Directing Plan:** `skills/lightengine-core/references/directing-plan.md` (World Rule -> Per-Beat Table -> Living Places -> 4-Question Actor Check -> Opening Proof Gate)
- **Story & Hook:** `skills/lightengine-core/references/script-and-hook.md` (3s hook, <=55 Thai chars/shot, `t`/`say`/gender match, natural closing)
- **Genre Craft:** `skills/lightengine-core/references/genre-craft.md` (`2d-sketch` explainer arc, `2d-atmos` horror "tell don't show" + safeguards, `3d-diorama` landmarks & continuity)
- **Anti-Slop & Scope Control:** `skills/lightengine-core/references/anti-slop-and-scope-control.md` *(READ BEFORE AUTHORING: Verb-to-Visual Binding, Scope Lock, Named Thai Speakers, Math/Clock Audit & all `validate --strict` guardrails)*
- **Custom SVG HUD, Backdrops & Animated Props (`64 KB / 180 nodes`):** `skills/lightengine-core/references/custom-svg-hud-and-props.md` *(Mode A `svgOverlays[]` + Mode B `props[].svg` with `from`/`to`/`arcHeight`/`tumble`/`attachTo`/`motion` + Mode C `shots[].backdropSvg`)*
- **OpenBot 5-Agent Beat-Sheet Workflow:** `skills/lightengine-core/references/openbot-beat-sheet-workflow.md` *(`beats.json` -> `compile-beats` -> `validate --strict` -> `make`, hard QA reject rules)*
- **Roblox Studio Luau Export:** `skills/lightengine-roblox/SKILL.md` *(`nonlooped/roblox-suite@dd9a1daa/roblox-animation`)*
- **QA & Fixes:** `skills/lightengine-core/references/qa-and-troubleshooting.md` (mandatory 6-point `sheet.jpg` gate + fast error table)
- **Full Brain SOP:** `LightEngineBrain/05_Procedural_Memory/SOP_Medium_Model_Short_Video_Playbook.md`

## Story HUD, Multi-Voice Cast & P0 Story-Illustration Primitives
- **Shot 1 Premise & Stakes Hook (`[weak-opening-hook]`):** Story HUD explainers must open `s1` within 3s with clear stakes/what-if (`"ถ้าคุณ [ทำ/โดน X] ... [!ผลลัพธ์!] จะเป็นยังไง?"`). Omit `speakerLabel` on `narrator` shots; explicitly provide `speakerLabel` in Thai to render a character pill (never falls back to raw `speaker` ID).
- **Multi-Voice Cast & Speaker Lip-Sync:** Declare `voice.cast` and set `shot.speaker` (always explicitly set `"speaker": "narrator"` on narration shots; when `voice.cast` or any `shot.speaker` is declared, shots omitting `speaker` default to narrator-silent in both 2D & 3D). Duplicating narrator `(id, pitch)` warns `speaker-same-voice-as-narrator`. On `narrator` shots, actors keep mouths closed unless `talking: true`; on character shots, only the matching `actor.id` animates mouth + gestures during speech.
- **Dual-Channel Story HUD (`x: 96..900, y: 180..1300`):** `contextHud`, `factToast`, `statCard`, `rankCard`, `stampGrid`, `povFrame` (`"window_home"|"window_train"|"window_plane"`), and **Custom SVG Overlays (`x: 96..900, y: 180..1200`)** via `svgOverlays[]` (`"phone-screen"|"center-insert"|"top-card"|"pip-top-right"` referencing `assets/svg/<name>.svg`).
- **Custom 3D SVG Props (`props[].svg`):** `{ id, svg: "assets/svg/<name>.svg", x, y, z, scale, facing, framed?, showAt, hideAt }` renders validated SVG onto `CanvasTexture` in `3d-diorama` & `2din3dland`.
- **P0 3D Story-Illustration Primitives (show story beats even on mute):**
  - 4 Story `mechanisms[]`: `sign_board`, `counter_board`, `bar_compare_3d`, `debt_stack_3d`
  - 7 Everyday/Finance `props` & `handItems`: `credit_card`, `banknote_stack`, `coin_pile`, `receipt_bill`, `piggy_bank`, `calculator`, `document_contract`
  - 3 Story Particle `effects[]`: `coins_rain`, `bills_drain`, `coins_rise`
  - Before→After Prop Swap (`props[]`): `showAt` (`0..1`), `hideAt` (`0..1`) with `showAt < hideAt`
- **Mandatory Audio & Visual QA:** Always inspect `renders/sheet.jpg`, listen to synthesized MP3s in `assets/voice/`, AND watch/listen to the full rendered `renders/*-final.mp4` via `read_file` (do not rely solely on static contact sheets) before delivering.

## Thai `[accent]` / `[!red pill!]` / `say` / `sfx` / `pause` Rules
- Plan each shot around one visible story beat. For a 30–40 second short, start with roughly 8–10 distinct beats and adjust to the actual story and speech; avoid long static paragraphs. Make the first beat clear, vary framing and reactions, and show the payoff.
- Write short speech chunks, preferably under 55 Thai characters; validator warns about especially long shots. The caption renderer splits speech into short, timed cues: inspect the rendered Thai text and listen to the voice, rather than treating passing validation as an editorial review.
- Preserve natural speech speed by default; only set an explicit tempo when it improves the actual recording. Place sound cues at visible actions and check continuity across cuts.
- Editing reference: https://github.com/yuzhang-zhong/roblox-style-video/blob/a4e7721502775ba9df13668b89f8bb5b8ec6643c/references/short-video-beats-and-audio.md (adapt the storytelling guidance to this engine's own assets).
- **`[accent]` / `[!red pill!]`**: Wrap keyword in `[...]` for gold `#ffd23f` (Tier 1), or `[!...!]` for white bold inside `#dc2626` red pill (Tier 2); both markers are stripped before TTS & length checks.
- **`say`**: Spoken Thai phonetic override for digits/English/abbreviations; LCS maps timings back to `t`.
- **`pause`**: Pre-speech silence (`0..30`s). `pause >= music.hushPauseSec` (default `1.5`) creates `hushWindows` ducking music to `0.12`.
- **Anti-Slop Guardrails (`validate --strict`):** Always run `validate <path> --strict` before rendering (read `references/anti-slop-and-scope-control.md`). Enforces: `"speaker": "narrator"` on narration shots (`[missing-speaker]`), closed-mouth expressions on narrator shots (`[narrator-open-mouth-expression]`), real Thai `speakerLabel` names not `"เธอ"/"เขา"/"hero"` (`[generic-speaker-label]`), real `action`/`pose` variety (`[static-actors-all-shots]`), Verb-to-Visual binding for phone/walk/door/sleep (`[verb-visual-mismatch]`), monotonic HUD clocks (`[hud-time-regression]`), both `[gold]` and `[!red pill!]` emphasis (`[missing-caption-emphasis]`), `pause <= 0.4` on normal beats (`[excessive-pauses]`), alternating `camera`/`scene` (`[repetitive-framing]`), numeric visual proof (`[missing-visual-proof]`), and default locally to `provider: "omnivoice"`.
- **`sfx`**: String or string[] from `tick, pop, blip, ding, chime, whoosh, knock, thud, footstep, coin, sparkle, stamp, reveal, heart, creak, sting, boom`. Syntax: `"<name>[@w:<word>|<offsetSec>][|<pan>*<gain>]"` (`pan`: `L`, `R`, or `-1..1`). Scene cuts auto-add `whoosh`; `twist: true` auto-cues `boom` + `sting`.
