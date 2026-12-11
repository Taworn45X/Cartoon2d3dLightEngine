# Directing Plan Workflow (Before Writing `storyboard.json`)

Load this reference BEFORE designing shots for story-driven 2D or 3D shorts (adapted from `roblox-in-this-town` directing craft for `Cartoon2d3dLightEngine`).

## Full Pipeline
```text
Story Idea
 -> World Rule + Protagonist + Problem + Twist
 -> Per-Beat Directing Table (what viewers MUST understand with sound OFF)
 -> Living Places & Background Cast (plus Location Callback)
 -> 4-Question Actor Directing (Goal -> Action -> Reaction -> Post-State)
 -> Map ONLY to verified Engine features in storyboard.json
 -> Opening Proof (--max-duration 7) -> Inspect sheet.jpg -> Fix -> Full Make
```

## 1. World Rule -> Visible Proof -> Payoff (Optional for Rule-of-the-Town Stories)
- Open with an instantly clear rule AND **prove it visually**, not just in narration (e.g. actor lies while holding evidence -> `indicator: "glow_nose"` lights up).
- Advance the story through **consequences of the rule**, not random scene hopping:
  1. Show the rule working.
  2. Show how townspeople live with it.
  3. Protagonist faces a dilemma they cannot avoid.
  4. Attempted workaround makes things worse.
  5. Twist/payoff circles back to the opening rule.

## 2. Per-Beat Directing Table (Sound-Off Test)
Before authoring `storyboard.json`, draft a compact table:
`| Beat | Spoken Line | What Must Be Visible | Meaning Viewer Gets |`
Every beat must pass the **Sound-Off Test**: if muted, the viewer can still read who wants what and what just changed.

## 3. Living Places & Location Callback
- Treat every stage as a lived-in place, not empty wallpaper:
  - `cafe_shop`: barista (`outfit_barista`) behind/beside counter, customer reacting.
  - `classroom`: teacher (`outfit_teacher`) at board, students seated/reacting.
  - `street` / `town_square`: passersby with distinct roles.
- **Varied Reactions:** When the protagonist triggers an event, bystanders react according to role (e.g., barista freezes with `indicator: "question"`, customer turns with `lookAt: "left"` — never all identical, never stealing focus).
- **Location Callback:** Return to an earlier location near the finale with changed state/reactions so the world feels continuous.

## 4. 4-Question Actor Check (Every Beat)
1. **What do they want?** (Goal)
2. **What are they doing right now?** (`action` / `pose` / `hold` / `indicator`)
3. **How do others react?** (`lookAt` / `pose` / `indicator`)
4. **What state persists afterward?** (Use `continuity: "continue"` in 3D to preserve positions, held items, and open doors across same-scene cuts; never assume unsupported animations — check `styles/<style>/manifest.json`).

## 5. Camera by Intent (Tell Viewers What to Look At)
Choose `camera` by **storytelling purpose**, not random movement:

| Intent | Recommended Camera Preset | Why |
| :--- | :--- | :--- |
| Introduce place or group relationship | `static` / `pull-back` / `helicopter-flyover` | Keep stage + people visible together |
| Character walking, picking up, handing over | `static` / `pan-right` / `pan-left` | Full body + action stays readable |
| Normal dialogue or tension buildup | `slow-push` / `orbit` | Preserves context while drawing focus |
| Shock, reveal, decision, or twist | `slow-push` / `jolt` | Accentuates reaction without losing where they are |

*Do not zoom tight on every line — keep the lived-in place visible so viewers never lose spatial orientation.*

## 6. Word-Sync Boundaries (Honest Engine Capabilities)
- **Supported word-level sync (`atWord` / `@w:word`):** Thai subtitles (automatic karaoke), SFX cues (`pop@w:คำ`), 2D `chips[]`, and 2D `counter`.
- **Shot-level sync (currently):** 3D/2D actor `action` and `camera` rails follow shot `progress (0..1)` (or explicit `sequence[].start/end` in 3D).
- **Directing workaround when word-exact actor timing is needed:** Split the line into 2 short consecutive shots with `continuity: "continue"` so the cut aligns cleanly with the key spoken word!

## 7. Story Comprehension QA (7-Question Sound-Off Review + Opening Proof Gate)
1. Validate full storyboard (`node core/cli.mjs validate projects/<slug>/storyboard.json`).
2. Render ONLY the opening beats first:
   `cli make projects/<slug>/storyboard.json --max-duration 7 --force`
3. Open `projects/<slug>/renders/sheet.jpg` and answer **all 7 comprehension questions** (imagine sound is MUTED):
   1. Can you guess who is doing what with sound OFF?
   2. Are protagonist and key object/indicator clearly readable on a phone screen?
   3. Can you see what changed from the previous shot?
   4. Is the actor showing clear intent, or just standing while narration talks?
   5. When returning to an earlier place (callback), is it instantly recognizable?
   6. Do props, actor positions, and door states stay continuous across cuts?
   7. Does the twist work visually, or only through voiceover?
4. Fix any directing/visual gaps, then run full `cli make` without `--max-duration`.

## 8. Shorts Shot Grammar & Silhouette Presets
- **3-Beat Short Shot Grammar** (fast comedy/reaction Shorts):
  `Setup/Action (0.8-1.0s) -> Macro/Object Result (0.5-1.0s) -> Payoff Close-up (1.3-2.0s + boom SFX)`
  - Pair payoff close-ups with `faceStyle: "decal"` (`smug`, `shock`, `pop`, `whistle`, `side`, `cry`, `cool`, `sleepy`).
  - **Camera rule:** use `close-up` for a single centered actor (`at: "center"`); use `close-left`/`close-right` only for 2-actor left/right framing.
- **Distant Silhouette Approach Preset** (figures emerging from darkness):
  - `action: "approach_walk" | "approach_run"` + `silhouette: true` + `lighting: "dim-backlit"` + `effects: ["fog-heavy"]`.

## 9. Anti-Slop Causal Chain & Scene Detail Gate (Macro-World Explainers)
- **Complete Causal Chain (`Source -> Transform -> Transport -> LocalNode -> Home`):** Never skip intermediate infrastructure or poke wires/pipes into blank walls. Every `flow_conduit` or macro utility line must connect visibly from source to home intake through real intermediate nodes.
- **Modular `macroTheme` (Never Hardcode One Theme on `valley_cutaway`):** Set root `"macroTheme"` to match the domain:
  - `power_grid`: Concrete hydro dam + open powerhouse generator -> Step-Up Booster -> 3 lattice transmission towers -> pole Step-Down transformer -> overhead drop into house.
  - `water_supply`: Reservoir/dam -> water treatment & filtration plant -> elevated water tower + blue pipeline -> street water meter -> downstairs utility intake (zero power towers).
  - `internet_network`: Glass-front Data Center -> fiber conduit -> telecom cabinet + relay mast -> home fiber terminal & Wi-Fi router (zero dam/power towers).
  - `generic_town`: Clean valley, river + bridge, cottages, pine trees, wildflowers, mountains (zero utility infrastructure).
- **Scene Detail Gate:** Cutaway rooms must look lived-in (patterned walls, furniture, readable clock with hands, framed art, kitchen shelves/utensils, exterior yard/fence) while keeping the center acting lane (`x: -1.65..1.65, z: -0.5..1.35, y: 0..2.6`) unobstructed for actors and `mechanisms[]`. Reject any render showing bare empty boxes, handless clocks, or disconnected cables.
