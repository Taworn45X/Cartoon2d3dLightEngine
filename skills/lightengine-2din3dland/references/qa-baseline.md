# `2din3dland` Visual & Story QA Baseline

Derived from `claude-animated-shorts` STYLE_BIBLE & readability traps, tuned for mid-tier models (`Mistral 4`, `DeepSeek V4`, etc.).

## 1. 6-Step Story Formula (30–45s Thai Short)
1. **Paradox Hook (Shot 1):** State the surprising cost/irony immediately in sentence 1 (`<= 55` Thai chars, no "สวัสดีครับวันนี้..." intro).
2. **Concrete Setting (Shot 2):** Put the cast in motion (`chase`, `walk_together`, `pass_by`) inside a fitting world stage.
3. **Escalation (Shots 3–4):** Raise tension with `argue`, `confront`, or `spill` + `whipPan` / `jolt`.
4. **Pivot / Mystery:** Short question or reaction (`indicator: "question"` / `"exclamation"`).
5. **Analogy / Explanation:** Compare to an everyday habit in a grounded room (`cafe_shop`, `living_room`, `sit_talk`).
6. **Ironic Payoff (Last Shot):** Land the twist with `hand_over` or `confront`; end cleanly on the last spoken word.

## 2. 6 Hard Visual QA Gates (`renders/sheet.jpg`)
Reject and fix before delivering if ANY item fails:
1. **No Architecture on Prebuilt Worlds / Roads:** Zero `house`, `building`, `apartment`, `shopfront`, `tree`, or `streetlamp` in `props[]` on prebuilt stages (`isaan_village`, `street`, `thai_market`, `living_room`, etc.), and zero static props on road lanes.
2. **Social Facing (`bodySide`):** Multi-actor shots must face inward (`staging` or `facing: "right"` / `"left"`) — never line characters up staring straight at the camera.
3. **Real Locomotion:** Every `walk` / `run` beat must move across the stage (`staging` or explicit `from`/`to`) — never run in place.
4. **Indoor Room Enclosure:** `living_room`, `cafe_shop`, `convenience_store`, `bedroom`, etc. must show full room walls/floor with zero white void below.
5. **Camera & Rhythm Variety:** Mix `wide-establish`, `slow-push`, `close-left`/`close-right`, `pull-back`, `jolt`, and `whipPan` — never 3+ identical static shots in a row.
6. **Safe Area & Readability:** No prop clipping the 9:16 edge; clear Kanit subtitles; voice gender matches (`Niwat` -> `ครับ`, `Premwadee` -> `ค่ะ/คะ`); phonetic `say` for numbers/English.
