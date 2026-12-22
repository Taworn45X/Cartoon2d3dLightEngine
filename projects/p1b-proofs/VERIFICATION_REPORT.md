# P1-B Verification Report

**Status (Pre-Final-Swarm P1-B Run):** **PASS WITH MINOR NOTES** (zero blocking defects, zero P0 regressions; `blendExpressionParams`, blended `handNorm`/`fingertipNorm`, `CONTACT` item-ownership guard, and all 4/4 proof groups rendered)

> **Scope note:** This report documents the completed P1-B run (up through Docker image `sha256:422ff0a6...` and the `2026-12-22T00:58:52Z` 4-group render pass). Items that were still pending before the final release swarm (`idle` akimbo fix, P1-C continuity, default flip, final visual QA, and P2 benchmark) are listed explicitly at the end of this document. The final swarm verdict will be written separately to `projects/p1b-proofs/FINAL_VERIFICATION_REPORT.md`.

- **Repo:** `D:\AgentWorkSpace\Projectindeveloper\Cartoon2d3dLightEngine`
- **Git HEAD:** `e77e16d4463ac740bc7418114b72057e57372ae7`
- **Latest P1-B Docker image:** `cartoon2d3d-lightengine:latest` (`sha256:422ff0a6bc48d1f500a950979adb078395253d6f2f6dfb6cf2afeacc52686fe1`, created `2026-12-22T00:50:05.906783594Z`)
  - Supersedes earlier P1-B Round 1 image `sha256:9e543fc16461178fdefd52b76db8285dbdb54a94fb07981da6c621af6a19c773`
- **Baseline archive:** `projects/p1b-baseline/BASELINE_MANIFEST.json` (`394/394` unit tests, baseline image `sha256:af7106ce05d074aea801c7cbeadb082c232120c474e4fa4091db6fcaae31fec1`)

---

## Contract Summary

| Contract | Status | Evidence Summary |
| :--- | :--- | :--- |
| `COMPAT` | **PASS** | Default `actingMode="legacy"` strictly preserved (`cli.mjs`, `browser-pipe.mjs`, `player.html`, `engine.js`, `billboard2d.js`, `acting-planner.js`). `actingState: null` in legacy; `409/409` unit tests pass; `e2e-p0-repro.mjs --strict` `10/10` pass. |
| `TIME` | **PASS** | Duration-adaptive `point_at` / reaction windows (`0.4s`/`1.2s`/`2.5s`/`5.0s`), marker snap, safe `end <= start` instant fallback (zero NaN). Visual frame `0.00s` in `interaction` confirms `preview` rests (`ikWeight=0`) instead of snapping. |
| `AIM` | **PASS** | Shared `computeActingLocalOffsets` keeps `engine.js` shoulder IK & `character2d.js` transform math sign-for-sign aligned. `AIM-hold-left-ray` `missDist=0.0056`, `AIM-hold-right-ray` `missDist=0` (`intersected: true`). **Round 2 update:** `getDebugAnchors()` (`styles/2din3dland/engine.js:2665-2692`) now blends `handNorm`/`fingertipNorm` from rest toward the target by `ikBlend` when `actingState.ikWeight < 1 && !gripLocked`. |
| `CONTACT` | **PASS (fixed; pending final frame re-check)** | Round 1 noted `cup1` sitting on the table adjacent to the hand at `6.60s`. **Round 2 update:** `styles/2din3dland/engine.js:2035-2040` maps `itState.owner` into `actorHeldItem`, `styles/2din3dland/itemCards2d.js:274` skips rendering unheld tabletop duplicates when `itState.owner` is set, and `timing_compare.json` (`2026-12-22T00:58:52Z`) confirms `cup1` is in `hold` phase at `6.60s` (`debugTag: "pick_up:natural:hold:p0.60:ik1.00"`, `ikWeight: 1`), `drink` at `8.20s` (`ikWeight: 1`), and `put_down` lower at `10.20s` (`ikWeight: 1`). Final visual frame confirmation of the re-rendered `interaction-compare-sheet.png` is deferred to `@verifier-final`. |
| `FOOT` | **PASS** | `hipShiftX=0` when sitting/running; feet-anchored squash/stretch (`y=0`). `FOOT-expression-planted` (`feetY=0`) and `FOOT-body-motion-grounded` (all 8 samples `feetPos[1]=0`). `interaction` preview keeps `feetPos[1]=0` across `5.20s..10.20s`. |
| `FACE` | **PASS (blend wired; visual proof added)** | `neutral` mouth bug fixed (flat line vs smiling arc in baseline `mp4_s7_8p50s.png`). `FACE-expression-in-frame` `visibleRatio ≈ 1.0`. `deadpan` vs `expressive` delta: `browLift Δ0.702`, `mouthCorner Δ0.065`, `hipShiftX Δ0.0367`, `13,302` changed px (`2.57%`). **Round 2 update:** `blendExpressionParams` is now imported and wired in `styles/2din3dland/engine.js:93,2435-2441` for `expressionBeats` mid-shot interpolation (`exprBlend`, blended `browLift`/`mouthCorner`). Dedicated close-up proof added at `projects/p1b-proofs/expression_beats/storyboard.json`. |
| `SEEK` | **PASS** | Stateless deterministic planner. `SEEK-determinism-preview` `0` mismatches across `[0, 1.2, 3.3, 7.8, 11.4]` (forward/jump/backward). |
| `NEG` | **PASS** | Zero story/character/shot-id hardcoding; zero duplicate priority system (`animator.js` constants referenced read-only, `tween-manager.js` `EASING_FNS` reused); zero NaN / unguarded divisions; clean ownership diff vs baseline `git_status.txt` (`billboard2d.js`, `acting-planner.js`, `p1b-acting-planner.test.mjs`, `e2e-p1b-proofs.mjs`, `projects/p1b-proofs/`). |
| **Perf** | **PASS** | All 4/4 groups benchmarked at `540×960 @ 15fps` with 0 console errors. Median frame delta ranges from `+3.52ms` (`1.009x`) to `+10.85ms` (`1.030x`); seek median delta ranges from `+0.10ms` to `+0.39ms`. |

---

## 1. Automated Test Execution (Completed P1-B Run)

| Suite | Result | Notes |
| :--- | :--- | :--- |
| Full Docker unit tests (`node --test tests/*.test.mjs`, `--network none`) | **409/409 pass, 0 fail** | +15 new `tests/p1b-acting-planner.test.mjs` vs `394/394` baseline |
| P0 regression gate (`node tests/e2e-p0-repro.mjs --strict`) | **10/10 pass, 0 fail** | `IK-HUSS-S2`, `SUB-01-HUSS-S2`, `CAM-01-9x16`, `CAM-03-STABLE`, `IK-03-SEEK-ISOLATION`, `CAM-01-16x9`, `IK-01-*` all pass |
| P1-B Docker Chromium E2E (`node tests/e2e-p1b-proofs.mjs`) | **9/9 pass, 0 fail** | Recorded in `projects/p1b-proofs/e2e_report.json` (`2026-12-21T16:38:59.194Z` — to be re-run against latest image in final verification) |

---

## 2. P1-B Proof Artifacts (All 4/4 Groups Rendered)

All 4 groups have `legacy` & `preview` draft MP4s (`540×960 @ 15fps`) plus side-by-side `*-compare-sheet.png` generated in `projects/p1b-proofs/<group>/renders/`:

1. `expression`: `expression-legacy-draft.mp4`, `expression-preview-draft.mp4`, `expression-compare-sheet.png`
2. `interaction`: `interaction-legacy-draft.mp4`, `interaction-preview-draft.mp4`, `interaction-compare-sheet.png`
3. `body-motion`: `body-motion-legacy-draft.mp4`, `body-motion-preview-draft.mp4`, `body-motion-compare-sheet.png`
4. `emotion`: `emotion-legacy-draft.mp4`, `emotion-preview-draft.mp4`, `emotion-compare-sheet.png`

**New proof storyboard added for final verification (not yet rendered in this P1-B run):**
- `projects/p1b-proofs/expression_beats/storyboard.json` — `close-up` (`neutral -> curious -> surprised -> smug`) and `extreme-close-up` (`smug -> serious -> neutral`) exercising mid-shot `expressionBeats` so `blendExpressionParams` is visually testable.

---

## 3. Round 1 Visual Inspection Summary

Inspected in Round 1 (before `sha256:422ff0a6...` rebuild; `body-motion`, `emotion`, and updated `interaction` sheets remain to be visually inspected by `@verifier-final`):

1. **`expression-compare-sheet.png` (Round 1):** `neutral` confirmed flat horizontal mouth (vs upward smiling arc in `projects/p1b-baseline/mp4_s7_8p50s.png`). `curious`, `surprised`, `smug` read accurately with subtle head tilt/lean in `preview`.
2. **`interaction-compare-sheet.png` (Round 1):** `0.00s` `preview` rests (`ikWeight=0`) while `legacy` snaps straight out; `1.30s`/`3.48s` contrapposto lean and pointing ray align; `8.20s` `drink` tilts head/torso back toward lips. Round 1 flagged `cup1` still visible on table at `6.60s` (`pick_up`) — subsequently addressed in code/proof before `sha256:422ff0a6...` rebuild (needs final frame inspection).

---

## 4. Performance Comparison — All 4 Groups (`projects/p1b-proofs/timing_compare.json`)

Generated: `2026-12-22T00:58:52.745Z` · Config: `540×960 @ 15fps` · Console errors: `0` across all 8 renders.

| Group | Frames | Metric | Legacy | Preview | Delta | Ratio |
| :--- | ---: | :--- | ---: | ---: | ---: | ---: |
| `expression` | 150 | Frame median | `388.69 ms` | `393.12 ms` | `+4.43 ms` | `1.011x` |
| `expression` | 150 | Frame p95 | `470.88 ms` | `473.41 ms` | `+2.53 ms` | `1.005x` |
| `expression` | 150 | Seek median | `5.28 ms` | `5.47 ms` | `+0.19 ms` | `1.036x` |
| `interaction` | 180 | Frame median | `405.13 ms` | `410.99 ms` | `+5.86 ms` | `1.014x` |
| `interaction` | 180 | Frame p95 | `442.81 ms` | `469.42 ms` | `+26.61 ms` | `1.060x` |
| `interaction` | 180 | Seek median | `6.39 ms` | `6.49 ms` | `+0.10 ms` | `1.016x` |
| `body-motion` | 150 | Frame median | `377.03 ms` | `380.55 ms` | `+3.52 ms` | `1.009x` |
| `body-motion` | 150 | Frame p95 | `440.00 ms` | `463.94 ms` | `+23.94 ms` | `1.054x` |
| `body-motion` | 150 | Seek median | `4.93 ms` | `5.15 ms` | `+0.22 ms` | `1.045x` |
| `emotion` | 150 | Frame median | `367.66 ms` | `378.51 ms` | `+10.85 ms` | `1.030x` |
| `emotion` | 150 | Frame p95 | `428.65 ms` | `442.43 ms` | `+13.78 ms` | `1.032x` |
| `emotion` | 150 | Seek median | `4.89 ms` | `5.28 ms` | `+0.39 ms` | `1.080x` |

Note: One-time cold-start spikes appear on frame 0 (`maxMs` `4180–6425ms` across Chromium/WebGL warm-up, except `interaction/legacy` `506.26ms` after warm cache) and do not reflect steady-state per-frame cost.

---

## 5. Pending Before Final Verification / Production Lock

The following items remained **pending** after this P1-B run and are tracked in the final swarm & `projects/p2-readiness/ENGINE_LOCK_CHECKLIST.md`:

1. **`idle` akimbo fix (`@idle-fixer`):** Replace symmetrical hands-on-hips resting idle fallback in `actingMode="preview"` (`styles/shared-2d/character2d.js`) with relaxed asymmetric resting arms while preserving `legacy` and explicit `hands_on_hips` poses.
2. **P1-C continuity (`@continuity-p1c`):** Cross-cut `scene -> montage -> scene` state continuity (held item, gaze direction, pointing/carryover). Proof storyboard staged at `projects/p1c-proofs/continuity/storyboard.json`.
3. **Final visual verification (`@verifier-final`):** Re-build Docker after `@idle-fixer` + `@continuity-p1c`, re-run unit + P0 + P1-B E2E suites (refreshing `e2e_report.json`), render and visually inspect `body-motion`, `emotion`, `expression_beats`, `p1c-proofs/continuity`, and `huss-p0-proof` final QA frames (including `cup1` at `6.60s`).
4. **Default flip decision:** Flipping `actingMode` default from `"legacy"` to `"preview"` awaits explicit GO verdict from `FINAL_VERIFICATION_REPORT.md` and human approval.
5. **P2 benchmark & engine lock:** Commit/tag locked engine (excluding unrelated untracked directories) and run `glm5.3flash` vs `deepseekv4.1flash` across 5 named + 3 secret stories.
