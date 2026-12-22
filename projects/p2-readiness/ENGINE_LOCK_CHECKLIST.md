# P2 Readiness & Engine-Lock Checklist

- **Repo:** `D:\AgentWorkSpace\Projectindeveloper\Cartoon2d3dLightEngine`
- **Current Git HEAD:** `e77e16d4463ac740bc7418114b72057e57372ae7` (`feat(storytelling): add screenMode (cctv/frost/flashlight)...`)
- **Snapshot before final swarm edits:** `48` git status entries (`18` modified tracked, `30` untracked status entries) vs `43` entries in `projects/p1b-baseline/git_status.txt`
- **Last completed Round 1 QA Docker image:** `sha256:ebfbbd8de15a80d024372cb2abedfa3df37b6be56e94e167fb0935ceda638062` (`2026-12-22T01:29:27.130628728Z`, **PASS**)
  - Unit tests: **`422/422 PASS`** (requires `skills/`, `tests/`, `projects/` mounted read-only)
  - P0 E2E strict: **`10/10 PASS`**
  - P1-B E2E: **`9/9 PASS`**
  - Visual QA: `9` MP4s / `1,134` frames / `0` console errors across `body-motion`, `emotion`, `expression_beats`, `continuity`, and `huss-p0-proof-SYSFIX` (`projects/p1b-proofs/FINAL_VERIFICATION_REPORT.md`)
  - Supersedes pre-swarm P1-B image `sha256:422ff0a6bc48d1f500a950979adb078395253d6f2f6dfb6cf2afeacc52686fe1`
- **Round 2 changes in flight (pre-lock polish + default flip):**
  1. **ECU lateral `hipShiftX` clamp/attenuation (`@continuity-p1c`)** — fixes minor right-eye/glasses clip seen in `expression_beats` `s2` 9:16 `extreme-close-up` (`preview`).
  2. **Single-hand `hold` unoccupied free arm relaxation (`@idle-fixer`)** — fixes minor opposite-arm hip-bend seen in `continuity` `s3` (`preview`).
  3. **Default `actingMode` flip `"legacy" -> "preview"` (`@continuity-p1c`)** across `acting-planner.js`, `cli.mjs`, `browser-pipe.mjs`, `player.html`, `engine.js`, keeping explicit `"legacy"` bypass intact (`COMPAT` preserved).
  4. **Default-mode test alignment (`@release-docs`)** — `tests/p1b-acting-planner.test.mjs` and `tests/e2e-p1b-proofs.mjs` (`DEFAULT-mode-is-preview` + explicit `COMPAT-legacy-actingState-inactive`).
- **Status:** Round 2 in flight — **DO NOT commit, tag, or push until Round 2 `FINAL_VERIFICATION_REPORT.md` reports GO and the user approves.**

---

## 1. Exact Git Commit Scope

### A. Tracked Engine / Core / Styles Modifications (INCLUDE — 15 files)
- `Dockerfile`
- `core/audio/sfx.mjs`
- `core/cli.mjs`
- `core/director/compile-beats.mjs`
- `core/qa/validate.mjs`
- `core/render/browser-pipe.mjs`
- `core/render/insert-svg.mjs`
- `core/render/player.html`
- `core/render/shot-timeline.mjs`
- `core/render/subtitles.mjs`
- `styles/2din3dland/billboard2d.js`
- `styles/2din3dland/camera2d3d.js`
- `styles/2din3dland/engine.js`
- `styles/3d-diorama/character-ik.js`
- `styles/shared-2d/character2d.js` *(includes pending `@idle-fixer` update)*

### B. New Untracked Engine / Core / Styles Files (INCLUDE)
- `core/qa/v2-visual-qa.mjs`
- `core/qa/verify-p0-mp4.mjs`
- `core/render/montage-2d.mjs`
- `core/render/shot-events.mjs`
- `core/schemas/`
- `styles/shared-animation/acting-planner.js`
- *(plus any new module added by `@continuity-p1c`, e.g., continuity helper if created)*

### C. Tests (INCLUDE)
**Modified tracked (3):**
- `tests/cinematic-camera-dof.test.mjs`
- `tests/compile-beats.test.mjs`
- `tests/story-genre-validate.test.mjs`

**New untracked (17 existing + final-swarm additions):**
- `tests/compile-beats-v2.test.mjs`
- `tests/e2e-p0-repro.mjs`
- `tests/e2e-p1b-proofs.mjs`
- `tests/insert-svg-anim.test.mjs`
- `tests/montage-2d.test.mjs`
- `tests/p0-ik-pointing.test.mjs`
- `tests/p0-target-fg-regression.test.mjs`
- `tests/p0-timeline-regression.test.mjs`
- `tests/p1b-acting-planner.test.mjs`
- `tests/proxy-profile.test.mjs`
- `tests/shot-events.test.mjs`
- `tests/thai-viral-chunking.test.mjs`
- `tests/up-camera-framing.test.mjs`
- `tests/up-coords-ik.test.mjs`
- `tests/up-draft-speed.test.mjs`
- `tests/up-fg-layout.test.mjs`
- `tests/v2-qa.test.mjs`
- *(Round 1 added)* `tests/p1b-idle-pose.test.mjs` (`@idle-fixer` — extended in Round 2 for single-hand `hold` free arm)
- *(Round 1 added)* `tests/p1c-continuity.test.mjs` (`@continuity-p1c` — extended in Round 2 for ECU `hipShiftX` clamp & default `preview` / explicit `legacy`)

### D. Proof Specs & Verification Docs (INCLUDE selectively — exclude heavy MP4s unless tracked)
- `projects/p1b-proofs/VERIFICATION_REPORT.md`
- `projects/p1b-proofs/FINAL_VERIFICATION_REPORT.md` *(created by `@verifier-final`)*
- `projects/p1b-proofs/e2e_report.json`
- `projects/p1b-proofs/timing_compare.json`
- `projects/p1b-proofs/render_proofs.mjs`
- `projects/p1b-proofs/*/storyboard.json` *(including `expression_beats/`)*
- `projects/p1b-proofs/interaction/assets/svg/*.svg`
- `projects/p1c-proofs/continuity/storyboard.json`
- `projects/p2-readiness/ENGINE_LOCK_CHECKLIST.md`
- `projects/character-design-p1a/` *(P1-A design comparison sheets & generator)*
- `projects/huss-p0-proof/` *(specs/QA JSONs; keep `baseline_*` untouched and verify whether MP4s are gitignored)*

### E. Excluded Paths (DO NOT STAGE / DO NOT COMMIT)
- `projects/test-guardrails-v41/` *(pre-existing untracked scratch/test directory — leave untouched)*
- `projects/night-shift-shadow/` *(story project — keep separate from engine lock)*
- `projects/vending-2am-short/` *(story project — keep separate from engine lock)*
- Heavy generated media under `projects/*/renders/*.mp4` or `projects/p1b-proofs/final_qa/` if not intended for git history (inspect `.gitignore` before staging)

### F. Preserved Baselines (READ-ONLY — NEVER OVERWRITE OR DELETE)
- `projects/p1b-baseline/` (`BASELINE_MANIFEST.json`, `baseline_tests.txt` `394/394`, `git_head.txt`, `git_status.txt`, `git_diff.patch`, `untracked_files.txt`, `image_digest.txt` `sha256:af7106ce...`, `huss-p0-proof-SYSFIX-draft.mp4`, `mp4_s2_1p25s.png`, `mp4_s7_8p50s.png`, `beats.json`, `storyboard.json`, `repro_sys_v2.json`, `mp4_qa_report.json`)
- `projects/huss-p0-proof/baseline_*` *(any pre-fix baseline captures — final QA writes only to `projects/huss-p0-proof/after_sys/final_qa/`)*

---

## 2. Pre-Lock Verification Gates

- [x] Round 1 `@idle-fixer` `[done]` — asymmetrical relaxed `preview` idle + `tests/p1b-idle-pose.test.mjs` (+6 tests)
- [x] Round 1 `@continuity-p1c` `[done]` — `scene -> montage -> scene` continuity + `tests/p1c-continuity.test.mjs` (+7 tests)
- [x] Round 1 Docker QA (`sha256:ebfbbd8de15a`) — **`422/422` unit**, **`10/10` P0 E2E**, **`9/9` P1-B E2E**, **9 MP4s / 0 errors** (`projects/p1b-proofs/FINAL_VERIFICATION_REPORT.md`)
- [ ] Round 2 `@idle-fixer` `[done]` — single-hand `hold` unoccupied free arm drops naturally + unit tests
- [ ] Round 2 `@continuity-p1c` `[done]` — ECU `hipShiftX` clamp + default `actingMode` flip `"legacy" -> "preview"` (explicit `"legacy"` bypass preserved) + unit tests
- [ ] Round 2 `@release-docs` `[done]` — default-mode test assertions aligned (`p1b-acting-planner.test.mjs`, `e2e-p1b-proofs.mjs`)
- [ ] Round 2 Docker rebuild: `docker build -t cartoon2d3d-lightengine:latest .` (record new `sha256:...` digest)
- [ ] Inside Docker (`--network none --ipc=host`, with `skills/`, `tests/`, `projects/` mounted read-only):
  - [ ] `node --test tests/*.test.mjs` — **0 failures** (422+ tests)
  - [ ] `node tests/e2e-p0-repro.mjs --strict` — **10/10 pass**
  - [ ] `node tests/e2e-p1b-proofs.mjs` — **10/10 pass** (includes `DEFAULT-mode-is-preview` + `COMPAT-legacy-actingState-inactive`)
- [ ] Round 2 visual inspection (`projects/p1b-proofs/final_qa_r2/`):
  - [ ] `expression_beats` — `s2` 9:16 ECU keeps BOTH eyes/glasses cleanly inside frame + smooth `blendExpressionParams` transition + flat `neutral` mouth
  - [ ] `continuity` — `s3` single-hand `hold` drops free opposite arm naturally + carries `coffee_cup`/`curious`/gaze across montage
  - [ ] `huss-p0-proof-SYSFIX` in **default mode** (no `--acting-mode` flag) — confirms `"preview"` default end-to-end, `s2` `side-right` subtitle dodge + `s7` ECU face framing intact
- [ ] Secret scan / git pre-commit hook enabled & passing (never commit tokens/keys)
- [ ] **Suggested tag & commit (ONLY after Round 2 GO + user approval; never push unless requested):**
  - Tag suggestion: `engine-lock-p1c-v1` (pinned to Round 2 Docker digest for P2)
  - Commit message suggestion: `feat(engine): lock P1-B/P1-C acting, continuity, idle pose & default preview mode`

---

## 3. P2 Benchmark Protocol (`glm5.3flash` & `deepseekv4.1flash`)

**Goal:** Measure how reliably mid-tier models produce watchable, schema-valid, acting-rich 9:16 Thai shorts using the **locked** engine tag and identical skill/prompt instructions (no engine edits during P2!).

### Test Set (8 Stories Total)
- **5 Named Stories** (shared prompt bank, reproducible):
  1. Domestic / Slice-of-life dialogue (2 actors, hand-item transfer + reaction)
  2. Mystery / Horror tension (`screenMode` or dark mood, `knock`/`sting` audio cue, eye dart + freeze)
  3. Explainer / Rule sign (`point_at` target on SVG prop, `insertSvg` graphic callout, narrator closed mouth)
  4. Comedy / Snappy timing (rapid `expressionBeats`: `deadpan -> surprised -> smug`, contrasting `actingStyle`)
  5. Hybrid `scene -> montage -> scene` (held item + gaze + pointing continuity across cutaway)
- **3 Secret (Held-Out) Stories** (sealed until run time; never referenced during engine tuning or prompt authoring):
  - Secret A, Secret B, Secret C covering mixed aspect/props/multi-character pacing and unseen Thai scripts to guard against overfitting.

### Execution Rules
- Pin exact Docker image digest + git tag for all 16 runs (`2 models × 8 stories`).
- Run the exact same system prompt, skill version, retry budget, and render profile (`draft 540×960 @ 15fps` for QA, `1080×1920 @ 30fps` for shortlisted winners).
- Zero manual edits to generated `storyboard.json` during first-pass scoring (track any manual fix separately as Pass-2).
- Never hardcode story/actor/shot IDs to pass a benchmark story.

### Scoring Rubric (Per Run)
| Dimension | Metric | Pass Bar |
| :--- | :--- | :--- |
| Schema & CLI | `node core/cli.mjs validate` errors / retries to 0 errors | `0` errors within retry budget |
| Automated QA | `e2e-p0` / `v2-visual-qa` / NaN / console errors | `0` blocking defects, `0` console errors |
| Acting Craft | Anticipation, weight shift, non-akimbo idle, `expressionBeats`, eye-head-hand lead | Blind human/rubric pass (no "NPC stand") |
| Continuity | `scene -> montage -> scene` held item, gaze, facing, pointing carryover | No unexplained teleport/drop |
| Thai Voice & Subs | Chunk legibility, zero hand/face/subtitle overlap, narrator mouth closed | Pass |
| Cost & Latency | Token count, retries, render frame median/p95 | Recorded side-by-side (`glm5.3flash` vs `deepseekv4.1flash`) |

---

## 4. Stale MyAgentBrain / LightEngineBrain Sessions Cleanup

Run `python brain_tools/brain.py handoff Projectindeveloper/Cartoon2d3dLightEngine` confirmed **4 open/unfinished sessions** in `LightEngineBrain`:

| Session ID | Started | Task | Action Required |
| :--- | :--- | :--- | :--- |
| `679aae0e` | `2026-12-05T13:07` | Verify cartoon 2D and 3D lighting, camera, motion and audio renders | Prune/close as stale (superseded) |
| `10e3ac05` | `2026-12-08T07:56` | Continue Cartoon2d3dLightEngine work | Prune/close as stale (superseded) |
| `8347afa0` | `2026-12-10T02:44` | ต่องาน Cartoon2d3dLightEngine | Prune/close as stale (superseded) |
| `a0779a61` | `2026-12-21T15:52` | ทำงานการ์ตูนสั้น 2D/3D Cartoon2d3dLightEngine | Close cleanly with `brain.py session end --strict` once final verification record is written |

*(Do not prune or alter brain session files from inside this engine-lock task without user/coordinator sign-off.)*

---

## 5. Pending Feedback Item Requiring Human Review

Source: `MyAgentBrain/03_Error_Resolution_Matrix/_FEEDBACK_INBOX.md` (lines 17–24)

- **ID:** `fb_568d1e3b`
- **Type / Status:** `CRITICISM` / `pending` (`2026-12-21`, project `Cartoon2d3dLightEngine`)
- **Context:** Assessing character readiness after P0 fixes.
- **What Failed / Criticism:** Characters still looked like stiff, symmetrical NPCs with no acting (timing, weight shift, anticipation).
- **Proposed Rule:** Never declare the system ready based only on math/IK/camera/QA passing; it must pass real acting visual inspection (P1-B: weight shift, anticipation, follow-through, eye-head-hand lead, expression arc).
- **Exit Action:** After reviewing `FINAL_VERIFICATION_REPORT.md` and final proof videos, ask the user whether to **promote** `fb_568d1e3b` into a permanent workspace rule and mark it resolved (AI must not self-promote feedback items).
