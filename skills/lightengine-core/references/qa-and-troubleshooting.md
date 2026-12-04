# Visual QA Gate & Troubleshooting

## 1. Mandatory 6-Point Visual QA (Open `renders/sheet.jpg` Every Time)
Passing `cli validate` and `luma-check: OK` is **necessary but not sufficient**. Always open `projects/<slug>/renders/sheet.jpg` and verify:
1. **Safe Area:** Characters stay inside frame, shoes sit above the bottom subtitle lane, `chips` stay below top margin (`y >= 240`).
2. **Door & Prop Grounding:** Zero floating duplicate doors; no prop blocking a character's face.
3. **Action & Prop Match:** `pose`, `action`, and `hold` match what the narrator is saying in that shot.
4. **Card Contrast:** `chips[]` and `counter` remain crisp and readable over the background.
5. **Thai Subtitles:** No clipped vowels/tone marks, no overflowing multi-line blocks.
6. **Voice Audit Note:** In your final reply, list exact Thai numbers/English words (`say` overrides) for the user to listen-check.

## 2. Fast Troubleshooting

| Symptom | Root Cause & Fix |
| :--- | :--- |
| `Cannot find package 'playwright'` on Windows host | Run `render`/`make` inside Docker: `docker run --rm --entrypoint sh -v "${PWD}\projects:/workspace/projects" cartoon2d3d-lightengine:latest -c "node core/cli.mjs make projects/<slug>/storyboard.json --force"` |
| `WARN luma-check: frozen-sequence` | Static shot with zero motion. Use `slow-push` / `pan-right` / `effects` or `2d-sketch` 6fps wobble. |
| `Unknown outfit` / `invalid scene` in `validate` | Check `closestMatch` hint printed by `validate` or inspect `styles/<style>/manifest.json` and `assets/catalog/outfits.json`. |
| `open_door requires a non-empty door prop "target"` | Add matching `{ "id": "door_main", "type": "interactive_door" }` in `props[]` and `"target": "door_main"` on the actor (2D binds it to the scene's built-in wall door without floating). |
| `edge-tts` missing lines / throttled | Wait 30–60s and re-run `voice` once (cached lines are skipped); never retry in an infinite loop. |
| `assetLock` hash mismatch | Re-run `node core/cli.mjs lock projects/<slug>/storyboard.json` after intentional catalog/cast changes. |
