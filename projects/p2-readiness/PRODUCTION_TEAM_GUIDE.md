# คู่มือปฏิบัติการทีมผลิตคลิปสั้น (Full Playbook) — Cartoon2d3dLightEngine

> **เวอร์ชันเอนจินที่ล็อก:** commit `43faf6c` · tag **`engine-lock-p1c-v1`** (pushed ขึ้น `origin/main` และ tag แล้ว)  
> **Docker Image:** `cartoon2d3d-lightengine:latest`  
> **Image Digest:** `sha256:9403b263a51c5be0a1c4a01a6ec5b5522ef815544e69738a7edd2eba4c0c27ef`  
> **อัปเดต:** 2026-12-22  
> **กลุ่มผู้ใช้:** `@konbanhouw` / ทีม OpenBot 5 บทบาท / โมเดล `glm5.3flash`, `deepseekv4.1flash`

---

## 0. สถานะความพร้อมจริง (อ่านก่อนเริ่มงาน)

| หมวด | สถานะ | หลักฐานจริง |
| :--- | :--- | :--- |
| P0 พิกัดจริง, IK, กล้อง, ซับ, MP4 QA | **PASS** | `e2e-p0-repro.mjs --strict`: **`10/10 PASS`** (ทั้ง `s2` `side-right` dodge, `s7` ECU `0.73`, 4 quadrants `missDist=0`) |
| P1-A Character Design + Style C + เปิดตา `neutral` | **PASS** | ล็อกน้ำหนักเส้น `bean` + ถอดเปลือกตาครึ่งบนออกจาก `neutral` |
| P1-B Acting (`preview` default, `neutral` ไม่ยิ้ม, `idle` ไม่เท้าเอว, `expressionBeats`, single-hand `hold` free arm) | **PASS** | Unit **`427/427 PASS`**, `e2e-p1b-proofs.mjs`: **`10/10 PASS`** (`DEFAULT-mode-is-preview` + `COMPAT-legacy-actingState-inactive`) |
| P1-C Cross-cut Continuity (`scene ↔ montage ↔ scene`) | **PASS** | ทดสอบจริงทั้ง unit และ MP4 (`continuity`: คง `coffee_cup`, `curious`, สายตาขวาข้าม `s2_montage_bridge`) |
| 9:16 ECU Framing (ตา+กรอบแว่นไม่คลิป) | **PASS** | `expression_beats` `s2` และ `huss` `s7` ตา+กรอบแว่นอยู่กลางเฟรมสมดุล |
| P2 Cross-Story Benchmark (`glm5.3flash` & `deepseekv4.1flash`) | **ยังไม่สอบ** | ทีมผลิต/สอบใช้แท็ก `engine-lock-p1c-v1` นี้รัน 5 เรื่องหลัก + 3 โจทย์ลับ (16 รอบ) |

**2 หมายเหตุ polish เล็ก (ไม่บล็อกการใช้งาน):**
1. ช็อต `continuity` ที่ `pose: "pointing"` คู่กับ `hold` มือเดียว แขนอีกข้างที่ว่างยังโค้งออกเล็กน้อย (`character2d.js:6932`)
2. Debug anchor `eyesRectNorm` ยังไม่บวก `eyesOffsetX` (พิกเซลภาพจริงจัดกึ่งกลางแล้ว แต่ตัวเลขดิบอาจต่ำกว่า `1.0` เล็กน้อย)

---

## 1. กฎเหล็ก (ห้ามละเมิด)

1. **ล็อกเอนจิน:** ทำงานเฉพาะใต้ `projects/<slug>/` ของเรื่องนั้นๆ **ห้ามแก้** `core/`, `styles/`, `tests/`, `Dockerfile` ระหว่างผลิตหรือสอบ P2
2. **ห้ามเดาพิกัดหน้าจอหรือองศาแขน:** ให้เขียนแค่เจตนา (`actor`, `action`, `target`, `lookAt`, `hold`, `expression`) เอนจินคำนวณ layout unprojection, IK, กล้อง, และซับ auto-dodge ให้เอง
3. **ห้ามแต่งของที่ไม่มีจริง:** ทุกวัตถุที่พูดถึงในบทต้องมีอยู่ใน `styles/2din3dland/manifest.json` หรือสร้างเป็น `.svg` ใต้ `projects/<slug>/assets/svg/` เท่านั้น
4. **ห้ามใช้การขยับ asset เพื่อกลบบั๊กเอนจิน:** หากเอนจินจัดท่า/กล้อง/ซับพลาด ให้แจ้งทีมเอนจินพร้อม **Bug Report Template** ท้ายเอกสารนี้
5. **ห้ามส่งมอบจาก `validate` หรือ `sheet.jpg` อย่างเดียว:** ต้องเปิดดูไฟล์ **MP4 จริง** และ **ฟังเสียงจริง** จนจบคลิปก่อนอนุมัติ
6. **ห้ามปล่อยไฟล์ final ค้างที่ draft resolution:** งานส่งมอบจริงต้อง `1080×1920 @ 30fps` เท่านั้น (`--draft` `540×960 @ 15fps` ใช้เฉพาะตอนตรวจงาน)
7. **Git Hygiene:** ไม่ commit ไฟล์หนัก (`renders/*.mp4`, `*.png`, `*.wav`, `*.mp3`) เข้า repo

---

## 2. การตั้งค่าและ Pipeline ผลิต 1 คลิป (ทีละขั้น)

### ดึงเวอร์ชันที่ล็อก
```powershell
git fetch origin --tags
git checkout engine-lock-p1c-v1
# หรือใช้ Docker image ที่ผูก digest:
docker images cartoon2d3d-lightengine:latest --digests
```

### คำสั่ง Local vs Docker
- **Local (Host — มี Node + `kokoro`/`omnivoice`):** `node core/cli.mjs <cmd>`
- **Docker (มี Playwright/Chromium + `three` + `ffmpeg` + `edge-tts` ครบ — แนะนำสำหรับ render/QA):**
  ```powershell
  docker run --rm --entrypoint sh -v "${PWD}\projects:/workspace/projects" cartoon2d3d-lightengine:latest -c "node core/cli.mjs <cmd>"
  ```
  *(หมายเหตุ: Docker stock image มี `edge-tts`; หากผลิต final ด้วยเสียง `kokoro`/`omnivoice` ให้รัน step `voice` บน host Python/venv ก่อน แล้วค่อย `render` ใน Docker)*

### ขั้นตอนผลิตเต็มรูปแบบ (8 ขั้น)

```text
[1] Story Brief & World Rule
 -> [2] Per-Beat Sound-Off Table + Math/Clock Audit
 -> [3] beats.json (หรือ init starter) + custom SVG assets
 -> [4] compile-beats -> storyboard.json
 -> [5] validate --strict (ต้อง 0 errors / 0 warnings)
 -> [6] Opening Proof (--max-duration 7 --draft) -> ตรวจ 7 คำถามแบบปิดเสียง
 -> [7] Full Draft Render (--draft) -> Review Pack + ตรวจภาพ/เสียงจริงทั้งคลิป
 -> [8] Final Render (1080x1920 @ 30fps) -> Final MP4 Watch/Listen -> Upload
```

```powershell
# Step 1: เริ่มโปรเจกต์ใหม่ (เลือกอย่างใดอย่างหนึ่ง)
node core/cli.mjs init <slug> --style 2din3dland --template comedy
# (templates: comedy | horror | action | explainer | street_race | cinematic_story)
# หรือใช้ 2-step Beat Sheet (แนะนำสำหรับ glm5.3flash / deepseekv4.1flash):
node core/cli.mjs compile-beats projects/<slug>/beats.json --out projects/<slug>/storyboard.json

# Step 2: ตรวจ Schema + Anti-Slop (บังคับ 0 errors)
node core/cli.mjs validate projects/<slug>/storyboard.json --strict
# ช่วยแก้ typo enum / id ซ้ำ / จัด slot ทับซ้อนอัตโนมัติ:
node core/cli.mjs validate projects/<slug>/storyboard.json --fix --strict

# Step 3: ล็อก asset hashes (ถ้าต้องทำซ้ำตรงกัน 100%)
node core/cli.mjs lock projects/<slug>/storyboard.json --seed 42

# Step 4: Opening Proof 7 วินาทีแรก (เช็ค Hook + ดีไซน์ + แสงก่อนเรนเดอร์ทั้งคลิป)
docker run --rm --entrypoint sh -v "${PWD}\projects:/workspace/projects" cartoon2d3d-lightengine:latest -c "node core/cli.mjs make projects/<slug>/storyboard.json --draft --max-duration 7 --force"

# Step 5: Draft ทั้งคลิป (540x960 @ 15fps)
docker run --rm --entrypoint sh -v "${PWD}\projects:/workspace/projects" cartoon2d3d-lightengine:latest -c "node core/cli.mjs make projects/<slug>/storyboard.json --draft --strict --force"

# Step 6: สร้างชุดตรวจ Review Pack & Contact Sheet (แยกโฟลเดอร์ใหม่ทุกครั้ง ห้ามทับของเก่า)
node core/qa/review-pack.mjs --video projects/<slug>/renders/<slug>-draft.mp4 --out projects/<slug>/renders/review-pack-v1 --interval 2
node core/qa/safe-area.mjs --storyboard projects/<slug>/storyboard.json
node core/qa/luma-check.mjs --video projects/<slug>/renders/<slug>-draft.mp4 --samples 8
node core/qa/video-qa.mjs --video projects/<slug>/renders/<slug>-draft.mp4 --timing projects/<slug>/timing.json

# Step 7: ผ่าน QA แล้ว -> Final Render (1080x1920 @ 30fps)
docker run --rm --entrypoint sh -v "${PWD}\projects:/workspace/projects" cartoon2d3d-lightengine:latest -c "node core/cli.mjs make projects/<slug>/storyboard.json --strict --force"
```

> **สวิตช์ `actingMode`:** ค่าเริ่มต้นตอนนี้คือ **`"preview"`** แล้ว (ไม่ต้องใส่ flag) หากต้องการเทียบกับระบบเก่าใส่ `--acting-mode legacy`

---

## 3. วิธีวางบท & กำกับก่อนเขียน JSON

### A. โครงเรื่อง 5 จังหวะ (Story / Rule-of-the-Town)
1. **เปิดกฎ/สถานการณ์ใน 2–3 วินาทีแรก:** แสดงภาพให้เห็นจริง ไม่ใช่แค่เล่า (เช่น ตัวละครพูดโกหกแล้ว `indicator: "glow_nose"` ติด)
2. **แสดงวิธีที่คนรอบข้างรับมือ:** ฉากต้องมีชีวิต (`living places`) ตัวประกอบแสดงปฏิกิริยาต่างกันตามบทบาท
3. **ปัญหาที่หนีไม่พ้น:** ตัวเอกเจอทางเลือกที่หลีกไม่ได้
4. **ความพยายามแก้ที่ทำให้แย่ลง:** ยกระดับความตึง/ความฮา
5. **จุดหักมุม/เฉลย (Payoff):** วนกลับไปยังกฎหรือสถานที่เปิดเรื่อง (`location callback`)

### B. ตาราง Per-Beat Sound-Off Table (เขียนก่อนแตะ JSON)
| Beat | บทพูด (`t`) | สิ่งที่ **ต้องเห็นบนจอ** | ความหมายที่คนดูเข้าใจแม้ **ปิดเสียง** |
| :--- | :--- | :--- | :--- |
| `s1` | ... | ... | ... |
| `s2` | ... | ... | ... |

### C. 4-Question Actor Check (ทุก Beat)
1. **ตัวละครต้องการอะไร?** (Goal)
2. **กำลังทำอะไรอยู่ตอนนี้?** (`action` / `pose` / `hold` / `indicator`)
3. **คนอื่นในฉากตอบสนองยังไง?** (`lookAt` / `pose` / `indicator` — ห้ามยืนนิ่งเหมือนกันหมด)
4. **สถานะไหนต้องค้างไปช็อตถัดไป?** (ของที่ถือ, ทิศมอง, อารมณ์, ประตูที่เปิด)

### D. Grammar ช็อตสั้น & กล้องตามเจตนา
- **สูตร 3-Beat Shorts (ตลก/รีแอคชัน):**  
  `Setup/Action (0.8–1.0s) → Macro/Object Result (0.5–1.0s) → Payoff Close-up (1.3–2.0s + boom SFX)`
- **เลือก `camera` ตามเจตนา (ห้ามซ้ำ `scene`+`camera` เกิน 2 ช็อตติด):**

| เจตนา | `camera` ที่แนะนำ | เหตุผล |
| :--- | :--- | :--- |
| แนะนำสถานที่ / ความสัมพันธ์หมู่ | `static`, `wide-establish`, `pull-back`, `helicopter-flyover` | เห็นฉากกับคนพร้อมกัน |
| ตัวละครเดิน / หยิบ / ส่งของ | `static`, `pan-right`, `pan-left` | เห็นทั้งตัวและการกระทำครบ |
| บทสนทนา / ไต่ระดับความตึง | `slow-push`, `orbit`, `over-shoulder-left/right` | ดึงโฟกัสโดยไม่หลุดตำแหน่ง |
| ตกใจ / เฉลย / Punchline | `close-up` (1 คนกลาง), `extreme-close-up`, `jolt`, `dutch-left/right` | อ่านสีหน้าและตาเต็มจอ |
| เน้นวัตถุ/หลักฐาน | `insert` | เห็นรายละเอียดของที่เกิดเรื่อง |
| 2 ตัวละครซ้าย-ขวา | `close-left` / `close-right` / `ots-foreground-left/right` | แยกฝั่งมองชัดเจน |

### E. Math & Clock Continuity Audit
ตรวจตาราง 3 ช่องก่อน `validate --strict`:
- `contextHud.time` (`HH:MM`) ต้องเดินหน้าต่อเนื่อง (ข้ามเที่ยงคืน `23:xx → 00:xx` ได้) หรือนับถอยหลังต่อเนื่อง — **ห้ามย้อนเวลากลับ** (เช่น `08:00 → 00:47`)
- ตัวเลขสะสม (`จำนวนคืน × ชั่วโมง`, เปอร์เซ็นต์, ค่าปรับ) ต้องตรงกันทุกช็อตและการ์ด HUD

---

## 4. คู่มือฟีเจอร์ใหม่ P1-B & P1-C (พร้อมตัวอย่าง JSON ที่ผ่าน Validation 100%)

### A. บุคลิก (`actingStyle`), ท่าพัก (`idle`), และ `neutral`
- **ท่าพัก (`idle`):** ปล่อยแขนลงข้างลำตัวไม่สมมาตรอัตโนมัติ (ไม่ยืนเท้าเอวแบบ NPC แล้ว) — ถ้าต้องการเท้าเอวจริงๆ ระบุ `pose: "hands_on_hips"` / `"akimbo"` / `"proud"`
- **`actingStyle` (ระดับ `cast` หรือ `actor`):**
  - `"deadpan"` — นิ่ง ขยับน้อย เล่นด้วยตา คิ้ว และจังหวะหยุด
  - `"natural"` — ค่าเริ่มต้น เป็นธรรมชาติ (ตา → หัว → ไหล่/น้ำหนัก → แขน)
  - `"expressive"` — ขยับชัด แอคชันแรงขึ้น (เหมาะกับตลก/ตกใจ)
- **`neutral`:** ตอนนี้เปิดตาปกติและปากเป็นเส้นตรง (ไม่ยิ้มค้าง/ไม่หลับตา)
- **ชี้เป้า (`point_at`):** ใส่ `target: "<id>"` หรือ `"<id>.<anchor>"` (เช่น `ban-sign.label` กรณีป้ายมีเสายาว) — เอนจินแก้ unprojection, มุมแขนตามสัดส่วนภาพ (9:16 & 16:9), และ **auto-dodge ซับหลบป้าย+มือ** (`side-right`/`side-left`) ให้อัตโนมัติ
- **ถือของมือเดียว (`hold`):** เอนจินปล่อยแขนอีกข้างที่ว่างลงพักธรรมชาติให้เอง *(ยกเว้นกรณี `pose: "pointing"` ที่ยังโค้งนิดหน่อย — ดูข้อ 0)*
- **`extreme-close-up` (9:16):** เอนจินวัดขนาดหน้าจริง (`heightRatio >= 0.70`), ลดการโยกข้าง (`hipShiftX`, `torsoLeanOffset`, `headTiltOffset`, `gazeBiasX`), และจัดกึ่งกลางตา/กรอบแว่นให้อัตโนมัติ

### B. ไล่อารมณ์กลางช็อตด้วย `expressionBeats` (`blendExpressionParams`)
คัดลอกจาก [projects/p1b-proofs/expression_beats/storyboard.json](file:///d:/AgentWorkSpace/Projectindeveloper/Cartoon2d3dLightEngine/projects/p1b-proofs/expression_beats/storyboard.json) (ผ่าน `validate` 0 errors):

```json
{
  "id": "s1_expr_beats_closeup",
  "key": "s1",
  "t": "",
  "sec": 4.5,
  "silent": true,
  "talking": false,
  "show": "Close-up blending neutral -> curious (0.20) -> surprised (0.45) -> smug (0.72)",
  "scene": "studio_stage",
  "mood": "calm",
  "lighting": "studio-key",
  "camera": "close-up",
  "foregroundEdge": false,
  "actors": [
    {
      "id": "actor",
      "cast": "actor",
      "x": 0,
      "z": 0.15,
      "pose": "idle",
      "expression": "neutral",
      "lookAt": "camera",
      "actingStyle": "expressive",
      "talking": false,
      "mouth": "closed",
      "expressionBeats": [
        { "at": 0.2, "expression": "curious" },
        { "at": 0.45, "expression": "surprised" },
        { "at": 0.72, "expression": "smug" }
      ]
    }
  ]
}
```

### C. ต่อเนื่องข้ามคัต `scene ↔ montage ↔ scene` (P1-C)
- **ต้องการ carry over:** ในช็อตหลัง (`s3`) **แค่ไม่ใส่** `hold` / `lookAt` / `expression` / `action` ซ้ำ — เอนจินจะดึงค่าจาก `s1` ข้าม `s2_montage_bridge` มาให้เอง (seek ตรงไปกลางเรื่องหรือย้อนกลับได้ผลเดิม 100%)
- **ต้องการล้าง/เปลี่ยน:**
  - สั่ง action ปล่อยของ: `put_down`, `drop`, `drop_spill`, `throw_at`, `splash_throw`, `hand_over`, `release`, `discard`
  - ระบุค่าใหม่ทับตรงๆ (`hold: null`, `lookAt: "camera"`, ฯลฯ)
  - หรือใส่ `"continuity": "reset"` บนช็อตนั้น

คัดลอกจาก [projects/p1c-proofs/continuity/storyboard.json](file:///d:/AgentWorkSpace/Projectindeveloper/Cartoon2d3dLightEngine/projects/p1c-proofs/continuity/storyboard.json) (ผ่าน `validate` 0 errors):

```json
{
  "id": "s1_scene_before",
  "key": "s1",
  "t": "",
  "sec": 2.5,
  "silent": true,
  "scene": "studio_stage",
  "lighting": "studio-key",
  "camera": "static",
  "props": [{ "id": "table1", "asset": "prop_table@1.0.0", "x": 0.62, "z": 0.08, "scale": 0.62 }],
  "actors": [
    {
      "id": "actor", "cast": "actor", "x": -0.22, "z": 0.22,
      "pose": "idle", "action": "point_at", "target": "table1",
      "expression": "curious", "lookAt": "right", "hold": "coffee_cup",
      "actingStyle": "natural", "talking": false, "mouth": "closed",
      "sequence": [{ "action": "point_at", "target": "table1", "start": 0.2, "end": 0.92 }]
    }
  ]
},
{
  "id": "s2_montage_bridge",
  "key": "s2",
  "t": "",
  "sec": 1.8,
  "silent": true,
  "montage": { "bg": "bridge-bg", "behind": "CUT", "grade": "bw", "radial": 0.45 },
  "actor": "hero-silhouette"
},
{
  "id": "s3_scene_after",
  "key": "s3",
  "t": "",
  "sec": 2.5,
  "silent": true,
  "scene": "studio_stage",
  "lighting": "studio-key",
  "camera": "close-up",
  "props": [{ "id": "table1", "asset": "prop_table@1.0.0", "x": 0.62, "z": 0.08, "scale": 0.62 }],
  "actors": [
    { "id": "actor", "cast": "actor", "x": -0.22, "z": 0.22, "pose": "idle", "talking": false, "mouth": "closed" }
  ]
}
```

### D. Word-Sync Boundaries (ข้อจำกัดจริงที่ควรรู้)
- **รองรับระดับคำ (`atWord` / `@w:word`):** ซับไตเติลคาราโอเกะ, SFX (`pop@w:คำ`), 2D `chips[]`, 2D `counter`
- **ระดับช็อต:** actor `action` และ camera rail อิง `progress (0..1)` หรือ `sequence[].start/end`
- **ทริกเมื่อต้องการจังหวะเป๊ะตรงคำ:** แยกเป็น 2 ช็อตสั้นติดกันแล้วใช้ continuity (ไม่คัตหลุดท่า!)

---

## 5. Reference Enum จริง (`styles/2din3dland/manifest.json` + `beats-v2.schema.json`)

> ห้ามแต่งชื่อใหม่นอกตารางนี้ — ถ้าไม่แน่ใจให้รัน `validate` ดูคำแนะนำ `closestMatch`

- **`moods` (9):** `dread`, `hollow`, `calm`, `playful`, `warm`, `clinical`, `tense`, `horror`, `urgent`
- **`lighting` (13):** `studio-key`, `moonlight`, `flicker`, `candle`, `neon-rim`, `sunset`, `overcast`, `studio_soft`, `noir_rim`, `warm_desk`, `cold_corridor`, `dim-backlit`, `campfire-moon` *(แนะนำ `campfire-moon` สำหรับฉากกลางคืน/ดราม่า)*
- **`scenes` (50):**
  - *ภายใน:* `room`, `bedroom`, `bathroom`, `attic`, `basement`, `living_room`, `kitchen`, `corridor`, `classroom`, `cafe_shop`, `hospital_room`, `detective_office`, `office`, `elevator_lobby`, `library`, `convenience_store`, `police_station`, `haunted_corridor`, `elevator_interior`, `hotel_lobby`, `security_room`, `food_factory`, `science_lab`, `supermarket_aisle`, `microscope_view`
  - *ภายนอก/ไทย/อีสาน:* `street`, `alley`, `rooftop`, `town_square`, `forest`, `forest_camp`, `park`, `beach`, `haunted_house_isaan`, `isaan_rice_field`, `isaan_road`, `isaan_welcome_sign`, `isaan_village`, `provincial_town`, `city_skyline`, `city_welcome_sign`, `mor_lam_stage`, `rmuti_campus`, `thai_market`, `checkpoint_gate`, `night_bus_stop`, `street_food_cart`
  - *สตูดิโอ/Explainer:* `pedestal`, `studio_stage`, `valley_cutaway`
- **`cameras` (29):** `static`, `slow-push`, `pull-back`, `jolt`, `orbit`, `helicopter-flyover`, `city-pan-in`, `wide-establish`, `close-up`, `close-left`, `close-right`, `over-shoulder-left`, `over-shoulder-right`, `aerial-swoop`, `whip-pan`, `insert`, `explainer-hero`, `cutaway-interior`, `cutaway-pullout`, `macro-midground`, `macro-landmark`, `macro-overview`, `ots-foreground-left`, `ots-foreground-right`, `extreme-close-up`, `dutch-left`, `dutch-right`, `low-angle-hero`, `high-angle-dread`
- **`poses` (34):** `idle`, `pointing`, `thinking`, `shocked`, `walking`, `running`, `sitting`, `waving`, `cheering`, `sad`, `scared`, `shrug`, `arms_crossed`, `facepalm`, `hide_behind`, `punch_flurry`, `mor_lam_dance`, `fon_dance`, `zombie_walk`, `sneak`, `knockback`, `fall_down`, `ride_moto`, `drive_car`, `carry_backpack`, `lift_heavy`, `hold_hands`, `dragged`, `pushed`, `hit_launch`, `drinking`, `back-view`, `back-3q` *(+ `hands_on_hips`, `akimbo`, `proud` สำหรับสั่งยืนเท้าเอวตรงๆ)*
- **`expressions` (17):** `neutral`, `happy`, `sad`, `angry`, `surprised`, `scared`, `curious`, `serious`, `smug`, `tired`, `shock`, `pop`, `whistle`, `side`, `cry`, `cool`, `sleepy`
- **`actions` (43):** `walk`, `run`, `walk_in`, `approach_walk`, `approach_run`, `pick_up`, `hold`, `hand_over`, `put_down`, `open_door`, `sit_talk`, `stand_up`, `turn_to`, `look_at`, `punch_flurry`, `mor_lam_dance`, `fon_dance`, `shocked`, `scared`, `drop_spill`, `throw_at`, `sword_clash`, `cast_spell`, `zombie_walk`, `sneak`, `knockback`, `fall_down`, `ride_moto`, `drive_car`, `splash_throw`, `staff_strike`, `carry_backpack`, `lift_heavy`, `hold_hands`, `drag_actor`, `dragged`, `shove`, `pushed`, `hit_launch`, `drink`, `point_at`, `grab_hold`, `crank_target`
- **`handItems` (22):** `magnifier`, `coffee_cup`, `clipboard`, `phone`, `briefcase`, `flashlight`, `book`, `frying_pan`, `gift_box`, `key`, `bottle_beer`, `bottle_liquor`, `microphone`, `thai_sword`, `wooden_staff`, `credit_card`, `banknote_stack`, `coin_pile`, `receipt_bill`, `piggy_bank`, `calculator`, `document_contract`
- **`effects` (18):** `warm-dust`, `rain`, `sparkles`, `snow`, `fog-heavy`, `disco-lights`, `fireflies`, `ghost-orbs`, `lightning`, `smoke-exhaust`, `confetti`, `embers`, `speed-lines`, `spotlight`, `vignette-pulse`, `coins_rain`, `bills_drain`, `coins_rise`
- **`stagingPresets` (13):** `dialogue`, `argue`, `chase`, `walk_together`, `confront`, `sit_talk`, `inspect`, `hand_over`, `spill`, `pass_by`, `campfire_circle`, `ots_dialogue`, `foreground_stalk`
- **`sfx` (17):** `tick`, `pop`, `blip`, `ding`, `chime`, `whoosh`, `knock`, `thud`, `footstep`, `coin`, `sparkle`, `stamp`, `reveal`, `heart`, `creak`, `sting`, `boom`  
  *(รูปแบบ: `"<name>[@w:<word>|<offsetSec>][|<pan>*<gain>]"` โดย `pan` = `L`, `R`, หรือ `-1..1`)*
- **`beats-v2` Events / VFX Overlays:**
  - `events[].type`: `light-dip`, `blackout`, `flash`, `spot-pulse`, `shake`, `zoom-punch`, `glitch`, `vignette-hit`
  - `vfxOverlay[].type`: `fire`, `lightning`, `confetti`, `speedlines`, `ring`, `debris`
  - `svgAnim[].prop`: `opacity`, `scale`, `x`, `y`, `rotate`, `fill` (`easing`: `step` | `linear` | `smooth`)
- **Custom SVG Limits:**
  - บันทึกเป็นไฟล์ `.svg` ใต้ `projects/<slug>/assets/svg/` (ห้าม `<script>`, `on*`, `<foreignObject>`, `http(s)://`)
  - ระบุ `viewBox` ชัดเจน และใส่ `font-family="Noto Sans Thai, Kanit, sans-serif"` ทุก `<text>`
  - มาตรฐาน anti-slop สำหรับ prop/HUD ทั่วไป: `<= 32 KB`, `<= 60` DOM nodes (สูงสุดของ `insertSvg` v2: `<= 64 KB`, `<= 180` nodes)
  - สำหรับป้ายที่มีเสายาว ให้กำหนด anchor แยก (เช่น `.label`) เพื่อไม่ให้นิ้วชี้ไปที่เสา

---

## 6. เสียงพากย์ไทย, บทพูด และซับไตเติล

### Provider & Casting
- **Primary:** `"kokoro"` (`m_mid_warm`, `m_young_clear`, `f_young_bright`)
- **Secondary (Local GPU):** `"omnivoice"` (`narrator_male` auto-clone เสียงอ้างอิง; ตัวละคร: `m_young`, `f_young`, `narrator_female`, `m_elder`, `f_elder`)
- **Docker Fallback:** `"edge"` (`th-TH-NiwatNeural` / `th-TH-PremwadeeNeural`)
- ตัวอย่างการตั้งค่า:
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

### กฎปากตัวละคร & ชื่อผู้พูด (สำคัญ!)
| บทบาท | `shot.speaker` | `shot.speakerLabel` | `expression` ที่อนุญาต (เมื่อไม่ได้พูด) |
| :--- | :--- | :--- | :--- |
| **ผู้บรรยาย** | `"narrator"` **(บังคับ)** | **ห้ามใส่** | ปากปิด: `neutral`, `serious`, `scared`, `tired`, `sad`, `surprised` (**ห้าม `"shock"` หรือ `"sleepy"`** — วาดปากตัว O ค้าง!) |
| **ตัวละครพูด** | `"<actorId>"` | ชื่อจริงภาษาไทย (`"แก่น"`, `"มิ้นท์"`) — **ห้าม `"เธอ"`, `"เขา"`, `"ฉัน"`, `"hero"`** | อารมณ์อะไรก็ได้ ปากขยับตามเสียงจริงอัตโนมัติ |

### กฎเขียนบท & `say` Cheatsheet
- **6–10 beats / 25–50 วินาที**, ช็อตละ **`<= 55` ตัวอักษรไทย** (1 จังหวะภาพต่อ 1 ช็อต)
- **`[คำสีทอง]`** (Tier 1 `#ffd23f`) และ **`[!คำป้ายแดง!]`** (Tier 2 `#dc2626`) — ระบบตัด marker ออกก่อนส่ง TTS
- **`pause: 0`** บนช็อตปกติ (อนุญาต `pause > 0.4` ไม่เกิน **1–2 ช็อตเงียบที่ตั้งใจ**)
- ตัวอย่าง `say` Override (ใส่ทุกครั้งที่มีตัวเลข/อังกฤษ/คำย่อ):
  - `30 ก้าว` → `"สามสิบ ก้าวเท้า"` (กันออกเสียงคล้าย 39)
  - `เบลอๆ` → `"เบลอ เบลอ"`
  - `1669` → `"หนึ่ง หก หก เก้า"`
  - `30-30` → `"สามสิบ สามสิบ"`
  - `5-6 ซม.` → `"ห้า ถึง หก เซนติเมตร"`

### Safe Zones (9:16 • `1080×1920`)
- บน: ระวัง `< 160 px` (`chips` >= `240 px`)
- ล่าง: ระวัง `> 1580 px`
- ขวา: ระวัง `x > 920, y > 880` (ปุ่ม UI TikTok/Reels/Shorts)
- เลนซับไตเติล: `x: 80..1000, y: 1210..1520`
- `svgOverlays[]` / Story HUD: `x: 96..900, y: 180..1200` (อย่าล้ำ `y > 1210`)

---

## 7. Verb-to-Visual Binding & 14 Guardrail Tags (`validate --strict`)

### พูดคำนี้ในบท → ต้องใส่ field นี้ในช็อตเดียวกัน
| คำกริยา/สถานการณ์ใน `shot.t` | Field บังคับใน `storyboard.json` |
| :--- | :--- |
| `เลื่อนจอ`, `ไถจอ`, `ดูมือถือ`, `โทร 1669` | `actors[].hold: "phone"`, prop `phone`, หรือ `svgOverlays: [{ slot: "phone-screen", ... }]` |
| `นอนหลับ`, `นอนไป`, `เข้านอน`, `นอนอยู่` | `pose: "sitting"` + `seatOn` หรือ `pose: "fall_down"` (**ห้ามยืนหลับ!**) |
| `วิ่ง`, `พุ่งเข้า`, `เดินไป`, `เดินเข้า` | `action: "walk"` / `"run"` / `"walk_in"` + `from` / `to` / `waypoints` |
| `เปิดประตู`, `ประตูเปิด` | `action: "open_door"` + `{ id: "door_main", type: "interactive_door" }` + `target: "door_main"` |
| `กดปุ่ม`, `ชี้`, `ยื่นของ`, `หยิบ` | `action: "point_at"` / `"hand_over"` / `"pick_up"` (+ `target`) |
| ตัวเลข / สถิติ / กฎ (`30-30`, `8 ชม.`, `2-3 เท่า`) | `statCard`, `compareCard`, `rankCard`, `factToast`, หรือ `mechanisms[]` |

### ตารางแก้ `validate --strict` ทั้ง 14 Tags
| Guardrail Tag | สาเหตุ | วิธีแก้ 1 บรรทัด |
| :--- | :--- | :--- |
| `[weak-opening-hook]` | `s1` ขาดเดิมพัน/คำถามเปิด | เปิดด้วย `"ถ้าคุณ... [!ผลลัพธ์!]"` หรือ `"[!4 นาที!] ถ้า..."` |
| `[repetitive-framing]` | ซ้ำ `scene`+`camera` >= 3 ช็อตติด | สลับ `wide-establish` ↔ `close-left` / `over-shoulder-right` / `insert` |
| `[excessive-pauses]` | ช็อตที่ `pause > 0.4` เกิน 2 ช็อต | ตั้ง `pause: 0` บนช็อตปกติ เหลือเฉพาะ beat เงียบ 1–2 จุด |
| `[missing-visual-proof]` | >= 3 ช็อตมีตัวเลขแต่ไร้การ์ด | เพิ่ม `statCard`, `compareCard`, `rankCard`, `factToast`, หรือ `mechanisms[]` |
| `[missing-caption-emphasis]` | Story HUD ไทยขาด `[gold]`/`[!red!]` | ครอบคำสำคัญ `[...]` และจุดพีค `[!...!]` |
| `[missing-speaker]` | บางช็อตไม่ระบุ `speaker` | ใส่ `"speaker": "narrator"` ทุกช็อตบรรยาย |
| `[static-actors-all-shots]` | >= 6 ช็อตไร้ `action`/`sequence` หรือ pose ซ้ำ | ใส่ `walk`/`run`/`sit_talk`/`hold`/`point_at` และสลับ pose |
| `[verb-visual-mismatch]` | บทพูดกริยาแต่ภาพไม่ตรง | Bind field ตามตารางข้างบน |
| `[generic-speaker-label]` | ใช้ `"เธอ"`, `"เขา"`, `"hero"` | เปลี่ยนเป็นชื่อไทยจริง (`"แก่น"`, `"มิ้นท์"`, `"ต้น"`) |
| `[narrator-open-mouth-expression]` | ช็อตบรรยายใช้ `"shock"`/`"sleepy"` | เปลี่ยนเป็น `"serious"`, `"scared"`, `"tired"`, `"sad"`, `"surprised"` |
| `[hud-time-regression]` | เวลา `contextHud.time` ย้อนหลัง >1 ชม. | จัดลำดับเวลาเดินหน้าหรือนับถอยหลังให้ตรง |
| `[svg-thai-font]` | `<text>` ไม่มี `Noto Sans Thai` | ใส่ `font-family="Noto Sans Thai, Kanit, sans-serif"` |
| `[svg-hud-collision]` | `svgOverlays[]` ทับการ์ด/slot เดียวกัน | เลื่อน `at`/`duration` หรือย้ายไปช็อต/slot อื่น |
| `[svg-subtitle-overlap]` | `svgOverlays[]` ลงมาทับซับ (`y > 1210`) | คุมให้อยู่ใน `x: 96..900, y: 180..1200` |

---

## 8. แบ่งงานทีม OpenBot (5 บทบาท) & กฎตีกลับอัตโนมัติ (Auto-Reject)

| บทบาท | งานที่รับผิดชอบ | สิ่งที่ส่งต่อ | กฎสำคัญ |
| :--- | :--- | :--- | :--- |
| **1. Director / นักเขียน** | กฎโลก, โทน (`mood`, `lighting`, `cast`), จังหวะ, จุดหักมุม | Brief + Per-Beat Table | ใช้ `"narrativeMode": "story"` สำหรับดราม่า/ตลก/สยอง (ห้ามการ์ดขาว HUD โผล่!) |
| **2. Researcher / ฝ่ายข้อมูล** | ตรวจข้อเท็จจริง, ตัวเลข, ค้นรายชื่อวัตถุที่ต้องใช้ | รายการวัตถุ + Math/Clock Audit | ทุกวัตถุต้องมีใน `manifest.json` หรือสั่งทำ `.svg` |
| **3. Producer / ฝ่ายภาพ+แอนิเมชัน** | ทำ SVG, เขียน `beats.json`, รัน `compile-beats` → `validate --strict` → `make` | `storyboard.json`, SVGs, MP4, `sheet.jpg`, `review-pack` | ห้ามเขียนแถว `x/z` แบนๆ เอง ห้ามแทนฉากที่ขาดด้วยฉากไม่เกี่ยว (`backdropSvg` แทน) |
| **4. QA Inspector (ผู้ตรวจอิสระ)** | **ปิดเสียงดูก่อน** ค่อยเทียบกับ `show` และฟังเสียงจริง | ผลผ่าน/ตก + Timestamp + ภาพหลักฐาน | ดู Auto-Reject 5 ข้อ + 7 คำถามข้างล่าง |
| **5. Uploader** | Final MP4 + Thumbnail + Caption/Hashtags | งานพร้อมเผยแพร่ | อัปโหลดหลัง QA ผ่าน + มนุษย์อนุมัติเท่านั้น |

### Auto-Reject 5 ข้อ (ตกทันที ไม่ต้องรอ)
1. วัตถุที่บทพูดถึง **ไม่ปรากฏบนจอ**
2. มุมกล้องซ้ำเดิม **`>= 3` ช็อตติด**
3. มี **การ์ดขาว HUD** โผล่ใน `"narrativeMode": "story"`
4. แสง **กระโดดกลางวัน ↔ กลางคืน** โดยไม่มีเหตุผลในเรื่อง
5. ไฟล์ส่งมอบสุดท้ายความละเอียด **`< 1080×1920`**

### 7 คำถาม Sound-Off Review (ตรวจตอน Opening Proof 7s และคลิปเต็ม)
1. ปิดเสียงดูแล้วเดาออกไหมว่าใครกำลังทำอะไร?
2. ตัวเอกและวัตถุสำคัญ/indicator อ่านออกบนจอมือถือไหม?
3. เห็นชัดไหมว่าเกิดอะไรเปลี่ยนไปจากช็อตก่อนหน้า?
4. ตัวละครมีเจตนาชัดไหม หรือแค่ยืนพูดตามบท?
5. เมื่อกลับมาที่ฉากเดิม (`callback`) จำได้ทันทีไหม?
6. ของที่ถือ ตำแหน่งตัวละคร และสถานะประตูต่อเนื่องข้ามคัตไหม?
7. จุดหักมุมทำงานด้วย **ภาพ** หรือพึ่งเสียงพากย์อย่างเดียว?

### 6-Point Visual & Audio QA Checklist
- [ ] **Safe Area:** รองเท้าอยู่เหนือเลนซับ, `chips` ไม่ชิดขอบบน (`y >= 240`), ไม่ชนปุ่มขวา
- [ ] **Grounding:** ไม่มีประตูลอยซ้ำ, ไม่มี prop บังหน้าตัวละคร
- [ ] **Action & Prop Match:** ท่าทาง/ของในมือตรงกับคำบรรยาย (ไม่มี `stand-sleeping`, ไม่มี `narrator` อ้าปาก)
- [ ] **Card Contrast:** ข้อความในการ์ด/ป้ายอ่านง่ายตัดกับพื้นหลัง
- [ ] **Thai Subtitles:** สระ/วรรณยุกต์ไม่โดนตัด, ไม่ทับมือชี้/ป้าย/หน้า
- [ ] **Voice Audit:** ระบุคำอ่าน `say` (ตัวเลข/อังกฤษ) ทั้งหมดให้ผู้ใช้ฟังเช็กซ้ำในรายงานส่งมอบ

---

## 9. Troubleshooting (อาการพบบ่อย → วิธีแก้เร็ว)

| อาการ | สาเหตุ / วิธีแก้ |
| :--- | :--- |
| `Cannot find package 'playwright'` บน Windows | รัน `render`/`make` ใน Docker (`cartoon2d3d-lightengine:latest`) |
| `WARN luma-check: frozen-sequence` | ช็อตนิ่งเกินไป → เปลี่ยนเป็น `slow-push` / `pan-right` / ใส่ `effects` |
| `Unknown outfit` / `invalid scene` | ดูคำใบ้ `closestMatch` หรือเช็ค `styles/2din3dland/manifest.json` |
| `open_door requires a non-empty door prop "target"` | เพิ่ม `{ "id": "door_main", "type": "interactive_door" }` ใน `props[]` และ `"target": "door_main"` บน actor |
| `edge-tts` ขาดประโยค / โดน throttle | รอ 30–60 วินาทีแล้วรัน `voice` ซ้ำ 1 ครั้ง (ข้ามไฟล์ที่ cache แล้ว) ห้ามลูป retry |
| `assetLock` hash mismatch | รัน `node core/cli.mjs lock projects/<slug>/storyboard.json` หลังตั้งใจเปลี่ยน cast/catalog |
| ต้องการเทียบระบบเก่ากับใหม่ | เติม `--acting-mode legacy` (default ปัจจุบันคือ `"preview"`) |

---

## 10. เกณฑ์สอบ P2 ข้ามเรื่อง (`glm5.3flash` vs `deepseekv4.1flash`)

- **ล็อกเอนจิน:** tag `engine-lock-p1c-v1` + Docker `sha256:9403b263a51c...` (ห้ามแก้เอนจินกลางรอบสอบ)
- **ชุดโจทย์ (16 รอบ = 2 โมเดล × 8 เรื่อง):**
  - **5 เรื่องหลัก:** (1) ดราม่า/ชีวิตประจำวัน 2 ตัวละครส่งของ+รีแอคชัน, (2) ลึกลับ/สยอง (`knock`/`sting` + ตาเหลือบ/ชะงัก), (3) อธิบาย/ป้ายกฎ (`point_at` + SVG + narrator ปิดปาก), (4) ตลก/จังหวะไว (`expressionBeats` + สลับ `actingStyle`), (5) ไฮบริด `scene → montage → scene` (P1-C continuity)
  - **3 โจทย์ลับ:** เก็บปิดไว้จนเริ่มรัน (กัน overfit)
- **การนับคะแนน:**
  - **Pass-1:** ห้ามแก้ `storyboard.json` ด้วยมือหลังโมเดลสร้าง
  - **Pass-2:** แยกบันทึกหลังซ่อมได้ไม่เกิน 2 รอบ
- **มิติให้คะแนน (ต่อรอบ):** Schema/CLI (`validate --strict` 0 errors), Automated QA (`0` console errors / `0` NaN), Acting Craft (ไม่ยืน NPC), Continuity (ไม่วาร์ป/ไม่ทำของหาย), Thai Voice & Subs (ไม่บังมือ/ไม่ตัดสระ), Cost & Latency (tokens, retries, frame median/p95)
- รายละเอียดเพิ่ม: [ENGINE_LOCK_CHECKLIST.md](file:///d:/AgentWorkSpace/Projectindeveloper/Cartoon2d3dLightEngine/projects/p2-readiness/ENGINE_LOCK_CHECKLIST.md)

---

## 11. Template แจ้งบั๊กเอนจินกลับทีม Dev (เมื่อพบบั๊กจริง)

```markdown
### Bug Report — Cartoon2d3dLightEngine (`engine-lock-p1c-v1`)
- **Project / Model:** `<slug>` / `<glm5.3flash | deepseekv4.1flash | manual>`
- **Acting Mode:** `<preview (default) | legacy>`
- **Shot & Timestamp:** `<shotId>` @ `<sec>s` (จาก MP4)
- **Expected:** <สิ่งที่ควรเกิดตามบท/show>
- **Actual:** <สิ่งที่เห็นจริงในเฟรม>
- **Command:** `<คำสั่ง CLI/Docker ที่ใช้ทำซ้ำ>`
- **Evidence:** แนบ `storyboard.json`, `beats.json`, และเฟรม PNG ที่ถอดจาก MP4
- **Severity:** `<Blocking | Major | Minor Polish>`
```
