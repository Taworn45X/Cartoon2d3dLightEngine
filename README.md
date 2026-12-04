# Cartoon2d3dLightEngine

**Deterministic 9:16 (1080×1920) 2D & 3D Short-Form Video Engine for AI Coding Agents (Medium-Model Friendly · $0 Local Default · Thai & English Ready).**

Write **one declarative `storyboard.json`** and switch seamlessly across 3 visual engines — **Cel-Shaded 2D Explainer (`2d-sketch`)**, **Dark Atmospheric 2.5D Horror (`2d-atmos`)**, and **3D Diorama (`3d-diorama`)** — sharing the same Asset Catalog (`cast`, 14+ career outfits, 37+ scenes, actions, hand items), Thai Edge TTS word-boundary karaoke subtitles, procedural SFX/music ducking, and automated Visual QA contact sheets.

---

## Key Features

- **Single `storyboard.json` -> 3 Isolated Style Engines**
  - `2d-sketch`: Cel-shaded cartoon & whiteboard explainer with 6fps hand-drawn wobble, comic shadow `chips[]` title cards, animated green/red `counter` numbers (`atWord` word-sync), and paper grain.
  - `2d-atmos`: Dark atmospheric 2.5D horror/mystery with faceless rim-lit `back-view` silhouettes, 24fps deterministic film grain, 0.45s `dip-to-black` transitions, soft radial `ghost-orbs`, and built-in swinging wall doors.
  - `3d-diorama`: 9:16 Three.js stages with procedural PBR textures (`textures3d.js`), Roblox-style articulated characters (`character3d.js`), real physical interactions (`walk`, `pick_up`, `hand_over`, `open_door`, `sit_talk`, `put_down`), cross-shot `continuity: "continue"`, `STAGE_CHARACTER_LANDMARKS`, and `Forma-Pipe` `.glb` support.
- **$0 Local Audio Pipeline:** Microsoft `edge-tts` (`th-TH-PremwadeeNeural` / `th-TH-NiwatNeural` / English voices) + Thai LCS word-boundary alignment + procedural `ffmpeg aevalsrc` SFX + automatic 85% music ducking (`hushWindows` on `pause >= 1.5s`).
- **GPU Acceleration Mode (`--gpu` / `LIGHTENGINE_GPU=1`):** Unlock hardware GPU WebGL (`d3d11`/Vulkan) + **NVIDIA NVENC (`h264_nvenc`)** on high-end workstations (e.g., **i7-14700K + RTX 5070**) with automatic `libx264` fallback.
- **Built-in QA Gates:** `<50ms` schema + catalog validator (`cli validate`), `safe-area` checker, `luma-check` (catches frozen/black frames), and 4×4 `sheet.jpg` contact sheet generator.
- **Cross-Agent AI Skills Ready:** Drop-in `skills/` + progressive-disclosure craft references (`script-and-hook.md`, `genre-craft.md`, `qa-and-troubleshooting.md`) designed for Claude Code, Codex, Antigravity, and Cursor.

---

## Quick Start

### Option 1: Docker (Zero Local Setup, Works Everywhere)

```bash
git clone https://github.com/<your-username>/Cartoon2d3dLightEngine.git
cd Cartoon2d3dLightEngine
docker compose build

# Full end-to-end build (validate -> Edge TTS -> SFX/music -> 30fps MP4 -> SRT -> sheet.jpg)
docker compose run --rm lightengine make projects/delivery-habit-2d/storyboard.json --force
```

### Option 2: Native Workstation with GPU (Recommended for i7-14700K + RTX 5070)

Requires **Node.js 22+**, **Python 3.10+** (`pip install edge-tts`), and **FFmpeg** (with NVENC support for NVIDIA GPUs).

```bash
git clone https://github.com/<your-username>/Cartoon2d3dLightEngine.git
cd Cartoon2d3dLightEngine
npm install
npx playwright install chromium

# Validate storyboard (<50ms)
node core/cli.mjs validate projects/delivery-habit-2d/storyboard.json

# Render with Hardware GPU WebGL + RTX NVENC (5-10x faster than CPU SwiftShader)
node core/cli.mjs make projects/delivery-habit-2d/storyboard.json --gpu --force
```

> Tip: Set `LIGHTENGINE_GPU=1` in your shell environment to enable hardware GPU + NVENC by default on every `render` / `make` call.

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `node core/cli.mjs init <slug> --style <2d-sketch\|2d-atmos\|3d-diorama>` | Scaffold a valid starter `projects/<slug>/storyboard.json` |
| `node core/cli.mjs validate <storyboard.json>` | `<50ms` schema, enum, catalog, and action precondition validator |
| `node core/cli.mjs lock <storyboard.json>` | Pin deterministic `assetLock` catalog hashes |
| `node core/cli.mjs voice <storyboard.json> [--force]` | Synthesize Thai/EN Edge TTS, LCS timing, SFX/music `mix.wav`, and `.srt` |
| `node core/cli.mjs render <storyboard.json> [--gpu] [--fps 30]` | Render 1080×1920 MP4 + `luma-check` + `sheet.jpg` |
| `node core/cli.mjs make <storyboard.json> [--gpu] [--force]` | Full 1-command pipeline (`validate` -> `voice` -> `render` -> QA) |
| `node core/cli.mjs doctor` | Verify Node, FFmpeg, Python, `edge-tts`, and engine paths |

---

## Using with AI Coding Agents (Skills)

Point your AI agent (Antigravity, Claude Code, Codex, Cursor) to `skills/lightengine-core/SKILL.md` + one style skill:

- `skills/lightengine-core/SKILL.md` — CLI, schema, Thai `[accent]` / `say` rules
  - `references/script-and-hook.md` — 3-second hook & beat rhythm
  - `references/genre-craft.md` — `2d-sketch`, `2d-atmos` (horror safeguards), `3d-diorama` playbooks
  - `references/qa-and-troubleshooting.md` — Mandatory 6-point `sheet.jpg` Visual QA gate
- `skills/lightengine-2d-sketch/SKILL.md`
- `skills/lightengine-2d-atmos/SKILL.md`
- `skills/lightengine-3d-diorama/SKILL.md`

---

## Project Structure

```text
Cartoon2d3dLightEngine/
├── assets/
│   ├── catalog/        # Shared characters, 14+ outfits, props, 37+ scenes JSON
│   └── fonts/          # Bundled Kanit Thai fonts
├── core/
│   ├── cli.mjs         # Unified CLI (init, validate, lock, voice, render, make, doctor)
│   ├── assets/         # Catalog resolver, STAGE_CHARACTER_LANDMARKS, assetLock
│   ├── audio/          # Procedural aevalsrc SFX + sidechain hushWindows mixer
│   ├── qa/             # validate.mjs, safe-area.mjs, luma-check.mjs, composition.mjs, sheet.mjs
│   ├── render/         # player.html, karaoke subtitles, browser-pipe.mjs (CPU & GPU/NVENC)
│   └── tts/            # edge-tts synthesizer + Thai LCS alignment + SRT/ASS
├── styles/
│   ├── shared-2d/      # character2d.js, scenes2d.js, craft2d.js, engine2d.js
│   ├── 2d-sketch/      # Cel-shaded explainer wrapper & manifest
│   ├── 2d-atmos/       # Dark 2.5D horror wrapper & manifest
│   └── 3d-diorama/     # Three.js stages, character3d, props3d, textures3d, interactions, forma-build
├── engine-2d/          # Optional Rust fframes SVG renderer binary (--backend rust)
├── skills/             # Cross-agent AI skills + progressive-disclosure craft references
├── projects/           # Example storyboards (demo-smoke, demo-2d-gallery, demo-2d-atmos, delivery-habit-2d, smoke-3d)
└── tests/              # 39 unit & contract tests (`node --test tests/`)
```

## Running Tests

```bash
node --test tests/
```

## License

MIT — see [LICENSE](LICENSE).
