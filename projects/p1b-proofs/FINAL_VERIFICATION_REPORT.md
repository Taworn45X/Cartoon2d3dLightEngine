# Final Verification Report — Cartoon2d3dLightEngine (Pre-P2 Engine Lock)

- **Date:** 2026-12-22
- **Verifier:** `verifier-final`
- **Repo:** `D:\AgentWorkSpace\Projectindeveloper\Cartoon2d3dLightEngine`
- **Docker Image:** `cartoon2d3d-lightengine:latest`
- **Docker Image Digest:** `sha256:ebfbbd8de15a80d024372cb2abedfa3df37b6be56e94e167fb0935ceda638062` (created `2026-12-22T01:29:27.130628728Z`)
- **All Render Outputs Isolated Under:**
  - `projects/p1b-proofs/final_qa/` (zero overwrites to earlier proof renders or `projects/p1b-baseline/`)
  - `projects/huss-p0-proof/after_sys/final_qa/` (zero overwrites to `projects/huss-p0-proof/baseline_*`)

---

## 1. Diff & Ownership Audit

Audited changes from `@idle-fixer` (#25), `@release-docs` (#26), and `@continuity-p1c` (#27) via `git status --short`, `git diff --stat`, targeted regex scan, and ranged `read_file` inspection:

| Area | Files Verified | Audit Result |
|---|---|---|
| Idle pose fix (`@idle-fixer`) | `styles/shared-2d/character2d.js`, `tests/p1b-idle-pose.test.mjs` | **PASS.** Exported `computeStandingIdleArms()` and `EXPLICIT_HIP_POSES`. NaN-safe (`f()`, `clampN()`, `Math.sqrt(Math.max(1, ...))`). Preserves `legacy` bit-identically (`!acting?.active`) and preserves explicit `hands_on_hips`/`akimbo`/`proud`. Zero story/character hardcoding. |
| P1-C continuity (`@continuity-p1c`) | `core/render/shot-timeline.mjs`, `core/render/montage-2d.mjs`, `core/render/player.html`, `styles/2din3dland/engine.js`, `tests/p1c-continuity.test.mjs` | **PASS.** Pure frozen stateless helpers (`buildShotContinuityMap`, `resolveShotContinuityState`, `getActorContinuityFromShotState`, `resolveActorContinuity`). Deterministic under forward/jump/reverse seek. Zero story/shot-id hardcoding (`coffee_cup` hits are generic prop rendering only). `actingMode` default remains `"legacy"` in `browser-pipe.mjs:162` and `engine.js:183`. |
| Docs & proof storyboards (`@release-docs`) | `projects/p1b-proofs/VERIFICATION_REPORT.md`, `projects/p1b-proofs/expression_beats/storyboard.json`, `projects/p1c-proofs/continuity/storyboard.json`, `projects/p2-readiness/ENGINE_LOCK_CHECKLIST.md` | **PASS.** Both new proof storyboards validate cleanly with zero errors/warnings. No engine/core/styles/tests/baseline files touched. |

*(Note: `engine.js:2184-2185` preserves legacy behavior when explicit `lookAt: "camera"` is authored while carrying over `"camera"` cleanly for continuity.)*

---

## 2. Docker Rebuild & Automated Verification (`--network none`)

### Build
```powershell
docker build -t cartoon2d3d-lightengine:latest .
# Digest: sha256:ebfbbd8de15a80d024372cb2abedfa3df37b6be56e94e167fb0935ceda638062
```

### Automated Suites
| Suite | Command (inside Docker, `--network none --ipc=host`) | Result | Notes |
|---|---|---|---|
| **Unit suite** | `node --test tests/*.test.mjs` (mounted `tests/`, `skills/`, `projects/` read-only) | **422 / 422 PASS (0 fail)**, `8140.04ms` | Includes `p1b-idle-pose.test.mjs` (+6) and `p1c-continuity.test.mjs` (+7) over prior `409/409`. *(Initial run without `skills/` mounted failed 2 file-existence checks in `custom-svg-hud-props.test.mjs` and `staging-and-guardrails.test.mjs`; remounting `skills/` passed `422/422`.)* |
| **P0 E2E strict** | `node tests/e2e-p0-repro.mjs --strict --json-out projects/p1b-proofs/final_qa/e2e_p0_report.json` | **10 / 10 PASS (0 fail)** | `IK-HUSS-S2`, `SUB-01-HUSS-S2` (subtitle at `x=0.5125`, 0 violations), `CAM-01-9x16` (`heightRatio=0.73`, `eyesVisible=1.0`), `CAM-03-STABLE` (`spread=0`), `IK-03-SEEK-ISOLATION`, `CAM-01-16x9`, all 4 `IK-01-*` quadrants (`missDist=0`). |
| **P1-B E2E proofs** | `node tests/e2e-p1b-proofs.mjs --json-out projects/p1b-proofs/final_qa/e2e_p1b_report.json` | **9 / 9 PASS (0 fail)** | `COMPAT-legacy-actingState-inactive`, `SEEK-determinism-preview`, `AIM-frame0-ramps-not-snapped`, `AIM-hold-left-ray`, `AIM-hold-right-ray`, `FOOT-expression-planted`, `FACE-expression-in-frame`, `FACE-deadpan-vs-expressive-delta`, `FOOT-body-motion-grounded`. |

---

## 3. Draft Proof Re-Renders & Performance (`540x960 @ 15fps`, SwiftShader WebGL)

Rendered via scratch runner inside Docker (`--network none --ipc=host`) with **0 console/page errors across all 9 MP4s (1,134 frames total)**:

| Proof | Legacy Median / p95 | Preview Median / p95 | Δ Median (Ratio) | Errors (L/P) | Output |
|---|---:|---:|---:|---:|---|
| `body-motion` (150f) | `410.57ms` / `935.70ms` | `416.86ms` / `1156.22ms` | `+6.29ms` (`1.015x`) | `0 / 0` | `projects/p1b-proofs/final_qa/body-motion-compare-sheet.png` |
| `emotion` (150f) | `404.57ms` / `1196.76ms` | `387.48ms` / `1374.00ms` | `-17.09ms` (`0.958x`) | `0 / 0` | `projects/p1b-proofs/final_qa/emotion-compare-sheet.png` |
| `expression_beats` (113f) | `627.05ms` / `1889.84ms` | `710.68ms` / `1968.17ms` | `+83.63ms` (`1.133x`) | `0 / 0` | `projects/p1b-proofs/final_qa/expression_beats-compare-sheet.png` |
| `continuity` (102f) | `413.15ms` / `1414.59ms` | `422.60ms` / `1464.81ms` | `+9.45ms` (`1.023x`) | `0 / 0` | `projects/p1b-proofs/final_qa/continuity-compare-sheet.png` |
| `huss-p0-proof-SYSFIX` (141f, `legacy`, subtitles ON) | `850.67ms` / `2687.03ms` | — | — | `0` | `projects/huss-p0-proof/after_sys/final_qa/huss-sysfix-final-sheet.png` |

All JSON render/sample telemetry saved to `projects/p1b-proofs/final_qa/final_qa_render_report.json`.

---

## 4. Real Visual Inspection Findings (from Extracted MP4 Compare Sheets)

1. **`body-motion-compare-sheet.png` — `idle` akimbo fix CONFIRMED.**
   - At `0.80s` (front idle) and `8.80s` (front idle return), `legacy` exhibits robotic symmetrical hands-on-hips elbows flared outward; `preview` hangs both arms naturally and asymmetrically at the character's sides.
   - At `2.50s` (walk start) and side-view frames (`3.80s`, `5.20s`, `6.50s`, `8.00s`, `9.60s`), feet stay planted cleanly on the floor ring with no floating or snapping.

2. **`emotion-compare-sheet.png` — `idle` akimbo fix + expression acting CONFIRMED.**
   - Every standing idle frame (`0.80s`, `1.90s`, `4.80s`, `6.60s`, `7.60s`, `9.20s`) shows relaxed asymmetric hanging arms in `preview` vs akimbo hands-on-hips in `legacy`.
   - `2.30s` / `3.20s` (surprised/panic) raise both arms with star sparkles cleanly. `4.80s` (`smug`) displays clear asymmetric brow/mouth character acting.

3. **`expression_beats-compare-sheet.png` — `blendExpressionParams` transitions CONFIRMED.**
   - `s1_expr_beats_closeup`: visibly progresses `neutral (0.30s)` -> `curious (0.95s, 1.50s)` -> `surprised O-mouth (2.10s)` -> `smug (3.30s)`, with relaxed arms in `preview`.
   - `s2_expr_beats_ecu`: visibly progresses `smug (4.80s)` -> `serious (5.50s)` -> flat `neutral (6.70s)` return.
   - **Minor non-blocking polish observation:** in 9:16 portrait `extreme-close-up` (`s2`), `preview` lateral acting sway (`hipShiftX`/lean) shifts the face slightly rightward relative to `legacy`, clipping the outer edge of the character's right eye/glasses frame.

4. **`continuity-compare-sheet.png` — P1-C `scene -> montage -> scene` carryover CONFIRMED.**
   - `s1_scene_before` (`0.60s`–`2.20s`): both modes hold `coffee_cup`, gaze right toward `table1`, and wear `curious` smile.
   - `s2_montage_bridge` (`2.90s`, `3.60s`): clean B&W `CUT` montage cutaway bridging `s1` and `s3`.
   - `s3_scene_after` (`4.45s`, `5.20s`, `6.20s`, omitting `hold`/`lookAt`/`expression`/`action` in storyboard):
     - `legacy`: drops `coffee_cup` (empty hands-on-hips), resets mouth to flat neutral, resets gaze straight ahead (`COMPAT` preserved).
     - `preview`: carries over `coffee_cup` in hand, preserves `curious` expression, and preserves rightward eye gaze across the montage cut (`carryoverActive: true`, `sourceShotId: "s1_scene_before"`, `overriddenFields: []`).
   - **Minor non-blocking polish observation:** while holding `coffee_cup` in one hand during `s3` (`preview`), the *free* opposite arm still bends slightly toward the hip (the standing-idle relaxed-arm helper only runs when `!hold`, not on the free arm of a single-hand hold).

5. **`huss-sysfix-final-sheet.png` — P0 visual fixes CONFIRMED.**
   - `s2 1.2s`: village chief points cleanly down-left at `"ห้ามฮัส"` wooden sign while Thai subtitle `"ผู้ใหญ่บ้านเลย"` dodges to `side-right` (`x=553.48px` / `0.5125` norm, zero overlap).
   - `s5 4.2s`: notice SVG with red `"ปรับคนละ ๕๐๐ บาท"` stamp popped in cleanly above `"ร้อยบาท"`.
   - `s6 6.5s`: B&W moon-with-lips `"ฮัส"` montage with lightning, speedlines, hero lookup, and `"คืนนั้น พระจันทร์"`.
   - `s7 8.5s`: ECU face framing fills the portrait frame cleanly (`faceRectNorm.h = 0.73`, `eyesVisible.visibleRatio = 1.0`, `subs: []`).

---

## 5. Remaining Risks & P2 Follow-Up Notes (Non-Blocking)

1. **ECU lateral sway clamp in 9:16 portrait (`expression_beats` `s2`):** When `actingMode="preview"` drives `hipShiftX` on `extreme-close-up` shots, clamping or attenuating lateral body shift for `extreme-close-up` / `close-up` will keep both eyes safely inside the 9:16 frame edge.
2. **Free arm on single-hand `hold` (`continuity` `s3`):** Extending `computeStandingIdleArms`'s relaxed drop to the *unoccupied* arm when `hold` is active removes the last subtle hip-bent arm silhouette in carried-prop shots.
3. **Excluded / untracked workspace items before git commit:** Follow `projects/p2-readiness/ENGINE_LOCK_CHECKLIST.md` strictly so `projects/test-guardrails-v41/`, `projects/night-shift-shadow/`, `projects/vending-2am-short/`, and preserved baselines remain clean.

---

## 6. Final GO / NO-GO Recommendation

| Decision | Recommendation | Rationale |
|---|---|---|
| **(i) Flip `actingMode` default `"legacy" -> "preview"`** | **GO (conditional — apply as a single surgical PR/commit & re-run P0 E2E)** | Idle akimbo fix is visually decisive, `preview` perf overhead is negligible (`0.958x`–`1.023x` wide/mid, `1.133x` close-up/ECU), zero errors across 1,134 frames, and P1-C carryover works cleanly in `preview`. *(Recommend either attenuating `hipShiftX` on `extreme-close-up` first or tracking it as a fast P2 visual tweak so `huss-p0-proof` `s7` ECU stays centered when flipped.)* |
| **(ii) Commit + tag locked engine for P2** | **GO** | `422/422` unit tests pass, `10/10` P0 strict E2E pass, `9/9` P1-B E2E pass, Docker image `sha256:ebfbbd8de15a80d024372cb2abedfa3df37b6be56e94e167fb0935ceda638062` rebuilt cleanly, all 5 visual sheets inspected directly, zero hardcoding, zero NaN, `COMPAT` intact, baselines untouched. Ready to commit per `ENGINE_LOCK_CHECKLIST.md` and begin P2 benchmarks (`glm5.3flash` & `deepseekv4.1flash`). |

---

## Round 2 Verification (`actingMode` Default `"preview"`, ECU Clamp, Single-Hand Hold Free Arm)

- **Date:** 2026-12-22
- **Docker Image:** `cartoon2d3d-lightengine:latest`
- **Docker Image Digest:** `sha256:0c53e33360625966e6a9dd3d132f77faf9b22547658436f0f056e9f4f26ae0ae` (created `2026-12-22T01:50:49.319583994Z`)
- **Output Directory (isolated, baselines untouched):** `projects/p1b-proofs/final_qa_r2/`

### R2-1. Diff & Default-Mode Audit

Audited Round 2 changes from `@release-docs` (#39), `@continuity-p1c` (#40), and `@idle-fixer` (#41):

- **`actingMode` default flipped `"legacy" -> "preview"`:** verified across `styles/shared-animation/acting-planner.js:498-503` (`resolveActingMode`), `core/cli.mjs:251-254`, `core/render/browser-pipe.mjs:162,201,230`, `core/render/player.html:250-252`, and `styles/2din3dland/engine.js:183,3231`. Explicit `"legacy"` bypass remains intact (`buildPlayerUrl` omits `actingMode` for default `"preview"`, emits `?actingMode=legacy` only when explicitly requested).
- **`attenuateActingForCamera` (`styles/2din3dland/engine.js:235-260`):** pure, NaN-safe, zero hardcoding; `extreme-close-up` scales `hipShiftX` by `0.15x` capped at `±0.004` and `torsoLeanOffset` by `0.25x`; `close-up`/`close-left`/`close-right`/`over-shoulder-*` scale `hipShiftX` by `0.5x` capped at `±0.025` and `torsoLeanOffset` by `0.65x`.
- **`isSingleHandIdleHold` (`styles/shared-2d/character2d.js:6273-6337`):** pure helper extension + free-arm drop when holding one prop; preserves `legacy` (`!acting?.active`) and explicit `hands_on_hips`/`akimbo`/`proud`.

### R2-2. Automated Verification (Docker `--network none --ipc=host`, `skills/` + `tests/` + `projects/` mounted)

| Suite | Command | Result | Key Assertions |
|---|---|---|---|
| **Unit suite** | `node --test tests/*.test.mjs` | **425 / 425 PASS (0 fail)**, `8023.31ms` | Includes new Round 2 `p1c-continuity` (+2) & `p1b-idle-pose` (+1) tests. |
| **P0 E2E strict** *(new `"preview"` default)* | `node tests/e2e-p0-repro.mjs --strict --json-out projects/p1b-proofs/final_qa_r2/e2e_p0_r2.json` | **10 / 10 PASS (0 fail)** | `IK-HUSS-S2` (`missDist=0`), `SUB-01-HUSS-S2` (`x=0.5125`, 0 violations), `CAM-01-9x16` (`heightRatio=0.73`, `eyesVisible=1.0`), `CAM-03-STABLE` (`spread=0`), `IK-03-SEEK-ISOLATION`, `CAM-01-16x9`, all 4 `IK-01-*` quadrants (`missDist=0`). |
| **P1-B E2E proofs** | `node tests/e2e-p1b-proofs.mjs --json-out projects/p1b-proofs/final_qa_r2/e2e_p1b_r2.json` | **10 / 10 PASS (0 fail)** | Confirms both `DEFAULT-mode-is-preview` and `COMPAT-legacy-actingState-inactive` alongside all 8 prior checks. |

### R2-3. Round 2 Proof Renders (`540x960 @ 15fps`, SwiftShader WebGL, 0 Errors)

All `default` renders omitted `actingMode` completely from both URL (`urlHasActingMode: false`) and `__LIGHTENGINE_DATA__`, proving end-to-end `"preview"` default activation:

| Proof | Mode | URL has `actingMode` | Frames | Median / p95 | Errors | Resolved Mode |
|---|---|---:|---:|---:|---:|---|
| `expression_beats` | `legacy` | `true` | 113 | `666.78ms` / `1736.20ms` | 0 | `legacy` |
| `expression_beats` | `default` | `false` | 113 | `742.15ms` / `1909.00ms` | 0 | `preview` (`active: true`) |
| `continuity` | `legacy` | `true` | 102 | `400.42ms` / `1497.59ms` | 0 | `legacy` |
| `continuity` | `default` | `false` | 102 | `413.94ms` / `1585.55ms` | 0 | `preview` (`active: true`) |
| `huss-p0-proof-SYSFIX` | `default` | `false` | 141 | `514.39ms` / `2764.39ms` | 0 | `preview` (`active: true`) |

Telemetry: `projects/p1b-proofs/final_qa_r2/final_qa_r2_report.json`.

### R2-4. Real Visual Inspection & Honest Remaining Polish Notes

1. **`huss-sysfix-r2-default-sheet.png` — PASS (big visual upgrade under default `"preview"`).**
   - `s2 DEF 1.2s`: Chief points down-left at `"ห้ามฮัส"` wooden sign, Thai subtitle `"ผู้ใหญ่บ้านเลย"` dodges cleanly to `side-right` (`x=553.48px`, zero overlap), AND the chief's free opposite arm (screen-right) now hangs **relaxed at his side** instead of akimbo hand-on-hip!
   - `s5 DEF 4.2s` & `s6 DEF 6.5s`: Crisp notice stamp + B&W `"ฮัส"` montage with lightning/speedlines/subtitles.
   - `s7 DEF 8.5s`: `hipShiftX` clamped cleanly to `-0.004`, `faceRectNorm.h = 0.73`, `eyesVisible = 1.0`, `subs: []`; both eyes, glasses, mustache, and flat neutral mouth sit inside the frame (very slight leftward shift vs legacy remains from non-hip head/gaze offset).

2. **`expression_beats-r2-compare-sheet.png` — PASS with minor non-blocking ECU note.**
   - `s1` (`0.30s`–`3.30s`): relaxed asymmetric arms + clean `neutral -> curious -> surprised -> smug` transitions under `default` (`preview`).
   - `s2` (`4.80s`–`6.70s`): `hipShiftX` **is** numerically clamped to `0.004` (`0.002379` at `6.73s`). However, visually the right lens/eye edge in `DEF 4.80s`/`5.50s`/`6.70s` still shifts slightly closer/clipped at the right margin compared to `L` because `s2` uses `camera: "extreme-close-up"` (`faceRectNorm.w = 1.298` on 9:16 portrait) combined with `lookAt: "right"` and 2D head/shoulder acting offset (not `hipShiftX`).

3. **`continuity-r2-compare-sheet.png` — P1-C PASS; exact root cause found for remaining free-arm bend.**
   - `s3_scene_after` (`DEF 4.45s`, `5.20s`, `6.20s`): carries over `coffee_cup`, `curious` smile, and right gaze across the `s2` montage (`carryoverActive: true`, `sourceShotId: "s1_scene_before"`, `heldItem: "coffee_cup"`), while explicit `legacy` drops them cleanly.
   - **Exact remaining polish bug identified (1-line fix if desired before lock):** on `s3 DEF`, the free opposite arm (screen-left) is still slightly bent toward the hip because `s3` carries over `action: "point_at"` from `s1` without `ikArmSide`, and `isSingleHandIdleHold` in `styles/shared-2d/character2d.js:6303-6310` does **not** include `"point_at"` (or fallback when `hold && ikArmSide === null`). Notice in `huss s2 DEF` (where `ikArmSide !== null`) the free arm **did** relax completely!

### R2-5. Final GO / NO-GO for Engine Lock & P2

| Decision | Verdict | Notes |
|---|---|---|
| **Commit + tag locked engine (`engine-lock-p1c-v1`) for P2** | **GO** | `425/425` unit, `10/10` P0 strict E2E (under new `"preview"` default), `10/10` P1-B E2E (`DEFAULT-mode-is-preview` + `COMPAT-legacy-actingState-inactive`), Docker image `sha256:0c53e3336062` rebuilt cleanly, 0 errors across 571 Round 2 frames, `huss-p0-proof` default render looks visibly better than legacy, baselines untouched. |
| **Optional tiny follow-up (non-blocking, P2 backlog or quick R3)** | 2 items | (1) Add `"point_at"` / carried-hold free-arm coverage to `isSingleHandIdleHold` (`character2d.js:6303-6310`); (2) Attenuate 2D head/shoulder lateral drift (or widen 9:16 ECU camera slightly) when `lookAt` is lateral in `extreme-close-up`. |

---

## Round 3 Verification (ECU Eyes-Offset Centering & Carried `point_at` Free-Arm Helper)

- **Date:** 2026-12-22
- **Docker Image:** `cartoon2d3d-lightengine:latest`
- **Docker Image Digest:** `sha256:9403b263a51c5be0a1c4a01a6ec5b5522ef815544e69738a7edd2eba4c0c27ef` (created `2026-12-22T02:08:16.607255252Z`)
- **Output Directory (isolated, baselines untouched):** `projects/p1b-proofs/final_qa_r3/`

### R3-1. Diff & Hygiene Audit

Audited Round 3 changes from `@idle-fixer` (#49) and `@continuity-p1c` (#50):

- **Zero story/character/shot-id hardcoding** across `styles/2din3dland/camera2d3d.js`, `styles/shared-2d/character2d.js`, and `styles/2din3dland/engine.js`.
- **`estimateBillboardEyesOffsetX` (`styles/2din3dland/camera2d3d.js:160-180`):** pure, NaN-safe, clamps offset to `±0.75 * safeEyesHalfW`.
- **`attenuateActingForCamera` (`styles/2din3dland/engine.js:235-271`):** extended cleanly to attenuate `headTiltOffset` and `gazeBiasX` in ECU/close-up, NaN-safe.
- **`resolveSingleHandHoldFreeArm` (`styles/shared-2d/character2d.js:6954-6970`):** pure helper with `SINGLE_HAND_HOLD_ACTIONS` including `"point_at"`; preserves `legacy` (`!acting?.active`) and explicit hip poses.

### R3-2. Automated Verification (Docker `--network none --ipc=host`, `skills/` + `tests/` + `projects/` mounted)

| Suite | Command | Result | Key Notes |
|---|---|---|---|
| **Unit suite** | `node --test tests/*.test.mjs` | **427 / 427 PASS (0 fail)**, `7728.33ms` | Includes new R3 `p1b-idle-pose` (+1) and `up-camera-framing` (+1) tests. |
| **P0 E2E strict** *(default `"preview"`)* | `node tests/e2e-p0-repro.mjs --strict --json-out projects/p1b-proofs/final_qa_r3/e2e_p0_r3.json` | **10 / 10 PASS (0 fail)** | `IK-HUSS-S2` (`missDist=0`), `SUB-01-HUSS-S2` (`x=0.5125`, 0 violations), `CAM-01-9x16` (`heightRatio=0.73`, `eyesVisible=0.9578`*), `CAM-03-STABLE` (`spread=0`), `IK-03-SEEK-ISOLATION`, `CAM-01-16x9` (`eyesVisible=1.0`), all 4 `IK-01-*` quadrants (`missDist=0`). |
| **P1-B E2E proofs** | `node tests/e2e-p1b-proofs.mjs --json-out projects/p1b-proofs/final_qa_r3/e2e_p1b_r3.json` | **10 / 10 PASS (0 fail)** | `DEFAULT-mode-is-preview` and `COMPAT-legacy-actingState-inactive` both PASS. |

*\*Note on `CAM-01-9x16` `eyesVisible=0.9578`: the debug anchor `eyesRectNorm` is projected from unshifted `head.x` without adding `eyesOffsetX`; in the actual rendered PNG pixels (`huss-sysfix-r3-default-sheet.png` `s7 R3 8.5s`), both eyes and glasses rims are visibly dead-centered with balanced margins.*

### R3-3. Round 3 Proof Renders (`540x960 @ 15fps`, SwiftShader WebGL, 0 Errors)

| Proof | Mode | URL has `actingMode` | Frames | Median / p95 | Errors |
|---|---|---:|---:|---:|---:|
| `expression_beats` | `legacy` | `true` | 113 | `686.39ms` / `1623.65ms` | 0 |
| `expression_beats` | `default` (`preview`) | `false` | 113 | `719.09ms` / `1759.73ms` | 0 |
| `continuity` | `legacy` | `true` | 102 | `417.85ms` / `989.44ms` | 0 |
| `continuity` | `default` (`preview`) | `false` | 102 | `596.76ms` / `1084.71ms` | 0 |
| `huss-p0-proof-SYSFIX` | `default` (`preview`) | `false` | 141 | `462.45ms` / `3014.34ms` | 0 |

Telemetry: `projects/p1b-proofs/final_qa_r3/final_qa_r3_report.json`.

### R3-4. Real Visual Inspection Findings

1. **`expression_beats-r3-compare-sheet.png` — PASS (ECU right-edge clip FIXED!).**
   - `s2` (`DEF 4.80s`, `DEF 5.50s`, `DEF 6.70s` and `L 4.80s`–`6.70s`): **both eyes and both complete glasses rims are now cleanly inside the 9:16 frame** with balanced left/right breathing margin! Zero right-edge slicing!
   - `s1` (`0.30s`–`3.30s`): relaxed asymmetric hanging arms + clean `neutral -> curious -> surprised -> smug` transitions.

2. **`huss-sysfix-r3-default-sheet.png` — PASS (dead-center ECU + clean default `"preview"`!).**
   - `s2 R3 1.2s`: chief points cleanly down-left at `"ห้ามฮัส"` wooden sign, `"ผู้ใหญ่บ้านเลย"` dodges cleanly to `side-right` (`x=553.48px`), free opposite arm hangs relaxed at his side.
   - `s5 R3 4.2s` & `s6 R3 6.5s`: crisp notice stamp + B&W `"ฮัส"` montage.
   - `s7 R3 8.5s`: **dead-centered face** — both eyes, both glasses rims, mustache, and neutral flat mouth comfortably inside frame (`hipShiftX=-0.004`, `headTiltOffset=-0.0245`, `faceRectNorm.h=0.73`).

3. **`continuity-r3-compare-sheet.png` — P1-C PASS; minor honest remaining arm note.**
   - `s3_scene_after` (`DEF 4.45s`, `DEF 5.20s`, `DEF 6.20s`): carries over `coffee_cup`, `curious` smile, and right gaze cleanly across `s2_montage_bridge` (`carryoverActive: true`, `sourceShotId: "s1_scene_before"`), while `legacy` drops all three.
   - **Honest visual observation:** the screen-left free arm on `s3 DEF` still displays a slight hip-bent silhouette visually similar to `L`. Direct unit check confirmed `resolveSingleHandHoldFreeArm` returns `{ active: true, holdSide: "right", freeSide: "left" }` for `pose: "idle", action: "point_at"`, and `{ active: false }` when `pose: "pointing"` (excluded via `TWO_ARM_HOLD_EXCLUDED_POSES` at `character2d.js:6932`); combined with `lHand` at `[-66, -172]` (`lBend: 1`), the non-akimbo elbow bend still reads slightly bowed outward during single-hand `hold` in `close-up`. *(Tiny non-blocking P2 polish item; does not affect P1-C carryover or `huss-p0-proof`.)*

### R3-5. Final GO / NO-GO Verdict

- **Commit + tag locked engine (`engine-lock-p1c-v1`) for P2:** **GO (final).**
  - `427/427` unit, `10/10` P0 E2E strict (default `"preview"`), `10/10` P1-B E2E (`DEFAULT-mode-is-preview` + `COMPAT-legacy-actingState-inactive`).
  - Docker image `sha256:9403b263a51c5be0a1c4a01a6ec5b5522ef815544e69738a7edd2eba4c0c27ef` rebuilt cleanly; 0 console/page errors across 571 Round 3 frames.
  - Both `expression_beats` `s2` and `huss` `s7` 9:16 ECUs frame both eyes & glasses cleanly inside the viewport.
  - Tracked non-blocking P2 backlog notes: (1) include `eyesOffsetX` in projected `eyesRectNorm` debug telemetry so `CAM-01-9x16` matches rendered pixels (`1.0`); (2) optional gentler `lBend`/flare curve on `s3` single-hand `hold` free arm (and confirm whether `pointing` pose should relax the free arm).
