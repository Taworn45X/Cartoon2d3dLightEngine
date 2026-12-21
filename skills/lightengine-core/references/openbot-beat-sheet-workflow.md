# OpenBot 5-Agent Beat-Sheet Workflow (`@konbanhouw` / Mid-Tier Models)

Use this workflow whenever **glm5.3flash**, **deepseekv4.1flash**, or other mid-tier models generate shorts inside `Cartoon2d3dLightEngine`.

## Why Beat Sheets Instead of Raw `storyboard.json`?
Mid-tier models drop into flat front-facing rows, repeat one camera for 35s, invent missing props, and spam white HUD cards when asked to write raw `storyboard.json` coordinates.

The engine's **2-step pipeline** fixes all 4 failure modes automatically:

```powershell
# Step 1: Compile simple beats -> cinematic 2din3dland storyboard
node core/cli.mjs compile-beats projects/<slug>/beats.json --out projects/<slug>/storyboard.json

# Step 2: Strict anti-slop gate (must pass with 0 errors)
node core/cli.mjs validate projects/<slug>/storyboard.json --strict

# Step 3: Draft render in Docker (1080x1920 @ 30fps on final; NEVER leave at 576x1024 for release!)
docker run --rm --entrypoint sh -v "${PWD}\projects:/workspace/projects" cartoon2d3d-lightengine:latest -c "node core/cli.mjs make projects/<slug>/storyboard.json --draft --force"
```

## Team Role Contract (5 Agents)

| Role | Deliverable | Hard Rule |
| :--- | :--- | :--- |
| **Director** | Brief + tone (`setting`, `mood`, `lighting`, `cast`) | Pick `"narrativeMode": "story"` for drama/comedy/horror (no white HUD cards). |
| **Researcher** | Verified plot + key physical objects | Every named object must either exist in `manifest.json` OR be planned as a custom `.svg` (`assets/svg/*.svg`, `<= 64 KB`, `<= 180 nodes`). |
| **Producer** | `projects/<slug>/beats.json` + custom SVGs -> runs `compile-beats` + `validate --strict` + `make` | Never hand-author flat `x/z` rows or replace a missing location with an unrelated preset stage; use `shots[].backdropSvg` for custom locations. |
| **QA Inspector** | Checks `sheet.jpg` + `validate --strict` output | **Auto-reject** if: (1) narrated object missing on screen, (2) `>= 3` consecutive same cameras, (3) white HUD cards appear in story mode, (4) abrupt day/night lighting jump, (5) final output resolution `< 1080x1920`. |
| **Uploader** | Final MP4 + thumbnail + caption/hashtags | Only upload after QA pass + human approval. |

## Beat Sheet Rules (`beats.json`)
- Keep each beat `text` short (`<= ~55` Thai chars, 1 clear beat per cut).
- Use `emotion`: `neutral` | `angry` (`anger_vein` + lean) | `nervous`/`scared` (`sweat_drops` + shrug) | `shock` (`shock_lines`) | `dread` (`gloom_lines`).
- Use `staging`: `campfire_circle`, `ots_dialogue`, `foreground_stalk`, `dialogue`, `argue`, `confront`, `chase`, `sit_talk`, `inspect`, `hand_over`, `spill`.
- For non-preset objects or thrown arcs, pass `propSvg: "assets/svg/<name>.svg"` and (after compile) animate with `from`/`to`/`arcHeight`/`tumble`/`attachTo` (see `references/custom-svg-hud-and-props.md`).
- Default lighting for night/drama stories: `"campfire-moon"` (warm fire key vs cool moon rim + atmospheric fog).
- Default voiceover: **`kokoro`** (`m_mid_warm`, primary) with **`omnivoice`** (`narrator_male`, secondary / GPU). Note: stock Docker image only bundles `edge-tts`; run TTS on host Python/venv with Kokoro/OmniVoice when producing finals.
