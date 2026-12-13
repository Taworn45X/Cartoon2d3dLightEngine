# Anti-Slop & Scope Control Reference (Medium / Fast Models)

Read this before authoring any `storyboard.json`. Every rule below keeps medium/fast models inside proven engine capabilities and is enforced by `node core/cli.mjs validate <storyboard.json> --strict`.

---

## 1. Scope Lock (คุมขอบเขตไม่ให้เขียนบทที่ Engine ทำไม่ได้)

- **Only narrate what actually exists in the chosen scene & manifest:** Before writing a beat, verify the scene (`styles/<style>/manifest.json`) and props/handItems actually exist.
  - Never write *"เดินไปเปิดตู้เย็นกินของเย็น"* if the shot has no refrigerator prop and no `walk` action — adapt the beat to what the scene actually shows (e.g., sitting in `kitchen` holding a cup/snack or walking to the counter).
  - Never write *"รถพยาบาลมาถึง"* in a `street` shot with no vehicle prop (`civic_car` / `racing_pickup`) and no victim.
- **Beat & Length Budget:**
  - Target **6–10 distinct beats** (`25–50s`) for a tight short; never pad with 3 consecutive beats repeating the exact same explanation in the same room.
  - Keep every shot `<= 55` Thai characters (1 clear visual idea per shot).
  - Set `pause: 0` on normal shots; allow `pause > 0.4` on **at most 1–2 intentional silent beats** (e.g., before a twist).
- **Custom SVG Assets (`assets/svg/*.svg`):** Save standalone `.svg` files under `projects/<slug>/assets/svg/<name>.svg` (never inline `<svg>` in `storyboard.json`). Keep each file `<= 32 KB`, `<= 60` DOM/shape nodes, explicit `viewBox`, `Noto Sans Thai` on any `<text>`, and zero `<script>` / `on*` / `<foreignObject>` / `http(s)://` URLs (see `references/custom-svg-hud-and-props.md`).

---

## 2. Verb-to-Visual Binding Table (พูดอะไร ต้องมีภาพ/ท่าจริงบนจอ)

Whenever `shot.t` contains an action verb, bind the matching JSON field in that same shot:

| Thai Verb / Situation in `shot.t` | Required Visual Binding in `storyboard.json` |
| :--- | :--- |
| `เลื่อนจอ`, `ไถจอ`, `ดูมือถือ`, `โทร 1669` | `actors[].hold: "phone"`, a `phone` prop, or `svgOverlays: [{ slot: "phone-screen", ... }]` |
| `นอนหลับ`, `นอนไป`, `เข้านอน`, `นอนชด`, `นอนอยู่` | `pose: "sitting"` + `seatOn` (bed/chair) OR `pose: "fall_down"` — **NEVER stand upright on a rug (`idle`/`tired`)!** |
| `วิ่ง`, `พุ่งเข้า`, `เดินไป`, `เดินชน`, `เดินเข้า` | `action: "walk"` / `"run"` / `"walk_in"` + `from` / `to` / `waypoints` (or `sequence`) |
| `เปิดประตู`, `ประตูเปิด` | `action: "open_door"` (in built-in door scenes — never spawn floating door props) |
| `กดปุ่ม`, `ชี้`, `ยื่นของ`, `หยิบ` | `action: "point_at"` / `"hand_over"` / `"pick_up"` |
| ตัวเลข / สถิติ / กฎ (`30-30`, `30,000°C`, `2-3 เท่า`, `8 ชม.`) | `statCard`, `compareCard`, `rankCard`, `factToast`, or `mechanisms[]` |

---

## 3. Speaker, Mouth Discipline & OmniVoice Casting

| Role | `shot.speaker` | `shot.speakerLabel` | Allowed `expression` (when silent) |
| :--- | :--- | :--- | :--- |
| **Narrator (คนพากย์)** | `"narrator"` **(MANDATORY)** | **OMIT** (do not set) | Closed/subtle mouth: `"serious"`, `"scared"`, `"tired"`, `"sad"`, `"surprised"`, `"neutral"` (**NEVER `"shock"` or `"sleepy"`** — they draw an open `O` mouth!) |
| **Character (ตัวละครพูด)** | `"<actorId>"` (e.g. `"kaen"`, `"mint"`) | Real Thai name (`"แก่น"`, `"มิ้นท์"`, `"ต้น"`) — **NEVER `"เธอ"`, `"เขา"`, `"ฉัน"`, `"hero"`** | Any matching emotion; mouth & gestures auto-sync to `speechAmp` |

### Default Local GPU Voice Setup (`omnivoice`)
```json
"voice": {
  "provider": "omnivoice",
  "id": "narrator_male",
  "cast": {
    "kaen": { "id": "m_young", "instruct": "male, young adult, moderate pitch", "pitch": "+6Hz" },
    "mint": { "id": "f_young" }
  }
}
```
- **Thai Phonetic `say` Cheatsheet** (always add `say` when `t` has numbers, English, or loanwords):
  - `30 ก้าว` → `"สามสิบ ก้าวเท้า"` (avoids sounding like `39`)
  - `เบลอๆ` → `"เบลอ เบลอ"` (avoids English mispronunciation)
  - `1669` → `"หนึ่ง หก หก เก้า"` · `30-30` → `"สามสิบ สามสิบ"` · `5-6 ซม.` → `"ห้า ถึง หก เซนติเมตร"`

---

## 4. Math & Clock Continuity Audit (ตรวจตารางก่อน `validate --strict`)

Before running `make`, check a quick 3-column audit across all shots:

| Shot | `contextHud.time` | Numbers in `t` & HUD Cards |
| :--- | :--- | :--- |
| `s1` | `23:30` | `นอนไม่ถึง 7 ชม.` |
| `s2` | `00:15` | `คืนที่ 3 ติดกัน` · `ขาดคืนละ 2 ชม.` |
| `s3` | `07:30` | `หนี้สะสม 6 ชม.` (`3 × 2 = 6`) |

- Wall-clock `contextHud.time` (`HH:MM`) must progress forward (allowing midnight rollover `23:xx -> 00:xx`), OR strictly count down (`04:00 -> 03:50 -> 00:00`). Never warp backward from morning (`08:00`) to night (`00:47`).
- Cumulative numbers (`nights × hours`, percentages, countdowns) must match across every shot and every `statCard`/`compareCard`.

---

## 5. Bad vs Good Copy-Paste Shot Examples

### A. Sleeping / Resting (NEVER "Stand-Sleeping" on a Rug)
```json
// BAD: standing upright while narrating sleeping + open-mouth sleepy
{ "t": "คืนนี้คุณนอนไป 5 ชั่วโมง", "actors": [{ "id": "mint", "pose": "tired", "expression": "sleepy" }] }

// GOOD: seated on actual chair/bed + closed-mouth tired + narrator explicitly set + red pill
{ "speaker": "narrator", "t": "คืนนี้คุณนอนไปแค่ [!5 ชั่วโมง!]", "say": "คืนนี้คุณนอนไปแค่ ห้าชั่วโมง",
  "props": [{ "id": "chair1", "type": "chair", "x": 0.9, "z": -0.6 }],
  "actors": [{ "id": "mint", "cast": "mint", "pose": "sitting", "seatOn": "chair1", "expression": "tired", "x": 0.9, "z": -0.6 }] }
```

### B. Phone Scrolling / Calling (NEVER Empty-Handed)
```json
// BAD: mentions scrolling screen with empty hands
{ "speaker": "narrator", "t": "คุณยังเลื่อนจออยู่คนเดียว", "actors": [{ "id": "mint", "pose": "idle" }] }

// GOOD: holds phone + clear emotion + red pill
{ "speaker": "narrator", "t": "เที่ยงคืนแล้ว คุณยัง [!เลื่อนจอ!] อยู่คนเดียว",
  "actors": [{ "id": "mint", "cast": "mint", "action": "hold", "hold": "phone", "expression": "tired" }] }
```

### C. Named Thai Character Pill (NEVER Generic Pronouns `"เธอ"` / `"เขา"`)
```json
// BAD: generic pronoun "เธอ"
{ "speaker": "mint", "speakerLabel": "เธอ", "t": "เดี๋ยวสิ ฉันนอนตั้ง 5 ชั่วโมง" }

// GOOD: real Thai name + Tier-2 emphasis
{ "speaker": "mint", "speakerLabel": "มิ้นท์", "t": "เดี๋ยวสิ เมื่อคืนฉันนอนตั้ง [5 ชั่วโมง] [!ยังไม่พอเหรอ!]",
  "say": "เดี๋ยวสิ เมื่อคืนฉันนอนตั้ง ห้าชั่วโมง ยังไม่พอเหรอ" }
```

### D. Action + Framing Alternation (NEVER Static Statue)
```json
// GOOD: real walk action + alternating camera
{ "speaker": "narrator", "scene": "thai_market", "camera": "over-shoulder-right",
  "t": "รีบเดินเข้าไปเช็กสติ [!ไม่เกิน 10 วินาที!]", "say": "รีบเดินเข้าไปเช็กสติ ไม่เกิน สิบวินาที",
  "actors": [{ "id": "kaen", "cast": "kaen", "action": "walk", "from": [-1.2, 0.8], "to": [-0.38, 0.54], "expression": "serious" }] }
```

---

## 6. All 11 `validate --strict` Guardrail Tags & 1-Line Fixes

Run `node core/cli.mjs validate projects/<slug>/storyboard.json --strict` — it exits non-zero if ANY tag fires:

| Guardrail Tag | Cause | 1-Line Fix |
| :--- | :--- | :--- |
| `[weak-opening-hook]` | `s1` lacks stakes/what-if/question hook | Open with `"ถ้าคุณ... [!ผลลัพธ์!]"` or `"[!4 นาที!] ถ้า..."` |
| `[repetitive-framing]` | 3+ consecutive shots reuse same `scene` + `camera` | Alternate `wide-establish` ↔ `close-left` / `over-shoulder-right` / `insert` |
| `[excessive-pauses]` | >2 shots have `pause > 0.4` | Set `pause: 0` on normal shots; keep long pause only on 1–2 silent beats |
| `[missing-visual-proof]` | >=3 numeric shots with 0 HUD cards / mechanisms | Add `statCard`, `compareCard`, `rankCard`, `factToast`, or `mechanisms[]` |
| `[missing-caption-emphasis]` | >=6-shot Thai Story HUD lacks `[gold]` or `[!red pill!]` | Wrap key terms in `[...]` and peak punchlines in `[!...!]` |
| `[missing-speaker]` | Some shots omit `speaker` while `voice.cast`/speakers exist | Explicitly set `"speaker": "narrator"` on every narration shot |
| `[static-actors-all-shots]` | >=6 shots with zero `action`/`sequence` or `<=1` pose | Add `walk`/`run`/`sit_talk`/`hold`/`point_at` and varied poses |
| `[verb-visual-mismatch]` | `shot.t` mentions phone/walk/door/sleep without matching JSON | Bind `hold: "phone"`, `action: "walk"|"open_door"`, or `pose: "sitting"|"fall_down"` |
| `[generic-speaker-label]` | `speakerLabel` is `"เธอ"`, `"เขา"`, `"hero"`, etc. | Replace with a real Thai character name (`"แก่น"`, `"มิ้นท์"`, `"ต้น"`) |
| `[narrator-open-mouth-expression]` | Narrator shot uses open-mouth `"shock"` or `"sleepy"` | Switch to `"serious"`, `"scared"`, `"tired"`, `"sad"`, or `"surprised"` |
| `[hud-time-regression]` | Wall-clock `contextHud.time` jumps backward >1h (not midnight) | Fix clock progression so timestamps step monotonically |
| `[svg-thai-font]` | SVG `<text>` lacks `"Noto Sans Thai"` font-family | Add `font-family="Noto Sans Thai, Kanit, sans-serif"` to `<svg>` or `<text>` |
| `[svg-hud-collision]` | `svgOverlays[]` overlaps `statCard`/`rankCard` or same `slot` window | Stagger `at`/`duration` windows or move one widget to another shot/slot |
| `[svg-subtitle-overlap]` | `svgOverlays[]` `y` or bottom invades subtitle lane (`y > 1210`) | Keep `svgOverlays[]` inside `x: 96..900, y: 180..1200` |

---

## 7. Mandatory 3-Step Pre-Delivery QA Gate

1. `node core/cli.mjs validate projects/<slug>/storyboard.json --strict` → **0 errors, 0 warnings**
2. Inspect `projects/<slug>/renders/sheet.jpg` AND listen to synthesized MP3s in `assets/voice/` via `read_file`
3. **Watch and listen to the FULL `projects/<slug>/renders/<slug>-final.mp4` via `read_file`** — verify zero stand-sleeping, zero narrator mouth-flapping, accurate Thai pronunciation, and clean HUD/caption alignment before delivering.
