# Genre Craft Playbooks (`2d-sketch` · `2d-atmos` · `3d-diorama`)

Load ONLY the section matching your chosen `style`.

## A. `2d-sketch` — Explainer / Money / Habit Shorts
- **Arc:** Hook (concrete cost/habit) -> Daily Routine (2nd scene + 2nd character) -> **Whiteboard Math Payoff** (`scene: "whiteboard"` + `chips[]` with `small: true` note `"ตัวเลขเป็นตัวอย่างคำนวณ"` + green `counter`) -> Hidden Extra Cost (red `counter` `#ef4444`) -> Simple Fix (`kitchen`/`park` + cheering) -> Specific Question.
- **Fact Discipline:** Only verifiable arithmetic (e.g. `35 x 2 x 365 = 25,550`). No invented studies, fake statistics, or financial/product advice.
- **Card Placement:** Put `counter` at `y: 510..550` (fits cleanly inside `whiteboard` frame). Max 2 chips per shot.

## B. `2d-atmos` — Horror / Mystery Shorts ("Tell, Don't Show")
- **Arc:** Hook (1 concrete wrong detail) -> Setup (`corridor`/`room`, slow push) -> Escalation (`flicker`/`emergency-red`, `action: "open_door"` swings the built-in wall door) -> **Held Breath (`pause: 1.6`, `hushWindows` ducks music 85%)** -> Quiet Turn (changes a fact the viewer already assumed) -> Short Closing (`"เรื่องแต่งเพื่อความบันเทิง"` or `"อิงจากเรื่องจริง"`).
- **Visual Rules:** Always use `pose: "back-view"` (faceless dark silhouette with rim-light). Never show gore, blood, or jump-scare faces. Use `transition: "dip-to-black"` and sparse `ghost-orbs` / `fog-heavy` / `rain`.
- **Sound Rules:** 2–3 panned SFX total (`knock@0.25|L*0.9`, `thud@0.2|R*0.8`), placed in silence — never under speech.
- **Safeguards:** No real private victims' names, faces, addresses, or accusations.

## C. `3d-diorama` — Character Action & Continuity Shorts
- **Spatial Fit:** Rely on built-in `STAGE_CHARACTER_LANDMARKS` (`at: "left"|"center"|"right"`) so characters align naturally with `cafe_shop` counter, `classroom` board, `haunted_corridor` doorway, etc.
- **No Floating Doors:** Never pass manual mid-room `pos` for `interactive_door` inside indoor stages; omit `pos` so the engine snaps it flush to the back wall.
- **Continuity:** Set `"continuity": "continue"` on follow-up shots in the same scene to carry actor positions, held items, and open door angles smoothly across cuts.
- **Right-Side Holding:** Characters on the right edge automatically use `leftHandSocket` so held props stay inside the 9:16 safe frame.
