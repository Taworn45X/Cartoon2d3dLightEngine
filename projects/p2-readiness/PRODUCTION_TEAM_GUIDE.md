# คู่มือทีมผลิตคลิปสั้น — Cartoon2d3dLightEngine (`engine-lock-p1c-v1`)

> **เวอร์ชันเอนจินที่ล็อก:** commit `43faf6c` · tag `engine-lock-p1c-v1`  
> **Docker image:** `cartoon2d3d-lightengine:latest` (`sha256:9403b263a51c5be0a1c4a01a6ec5b5522ef815544e69738a7edd2eba4c0c27ef`)  
> **อัปเดต:** 2026-12-22

---

## 1. สถานะความพร้อมจริง (ตรงไปตรงมา)

- **พร้อมใช้ผลิต/เริ่มสอบ P2 แล้ว:**
  - `actingMode` default = **`"preview"`** แล้ว (ไม่ต้องใส่ flag เพิ่ม; explicit `"legacy"` ยังใช้ได้)
  - แก้เชิงระบบครบแล้ว: พิกัดจริงจาก layout (`layoutTargets`), IK/ray ชี้เป้าตรงทั้ง 9:16 และ 16:9, กล้อง ECU วัดหน้าจริง + จัดกึ่งกลางตา/แว่นใน 9:16, ซับ auto-dodge หลบป้ายและมือชี้ (`side-right`/`side-left`), `neutral` ไม่ยิ้มค้าง/ไม่หลับ, `idle` ไม่ยืนเท้าเอวแบบ NPC, `expressionBeats` ไล่อารมณ์ต่อเนื่อง, และ P1-C continuity ข้าม `scene ↔ montage ↔ scene`
  - ผลตรวจล่าสุด (Docker `--network none`): Unit **`427/427 PASS`**, P0 E2E strict **`10/10 PASS`**, P1-B E2E **`10/10 PASS`**, Draft MP4s `5/5` (571 เฟรม, 0 console/page error)
- **ยังไม่ถือว่าผ่าน Production เต็ม 100% จนกว่าจะจบ P2:**
  - ยังไม่ได้รัน **P2 cross-story benchmark** บน `glm5.3flash` และ `deepseekv4.1flash` (5 เรื่องหลัก + 3 โจทย์ลับ = 16 รอบ)
  - หมายเหตุ polish เล็ก 2 จุด (ไม่บล็อก):
    1. ช็อต `continuity` ที่ `pose: "pointing"` คู่กับ `hold` มือเดียว แขนอีกข้างที่ว่างยังโค้งออกเล็กน้อย
    2. Debug anchor `eyesRectNorm` ยังไม่รวม `eyesOffsetX` (ภาพพิกเซลจริงจัดกึ่งกลางแล้ว แต่ตัวเลขดิบอาจต่ำกว่า `1.0` เล็กน้อย)

---

## 2. กฎเหล็กสำหรับทีมผลิต

1. **ห้ามแก้โค้ดเอนจิน (`core/`, `styles/`, `tests/`)** ระหว่างผลิตหรือสอบ P2 — ทำงานเฉพาะใต้ `projects/<slug>/` ของเรื่องนั้นๆ
2. **ถ้าเจอบั๊กเอนจินให้แจ้งกลับทีมเอนจิน** พร้อมชื่อช็อต, เวลา (วินาที), `storyboard.json`, และภาพเฟรมที่ผิด — ห้ามแก้เอนจินเองกลางรอบสอบ และห้ามใช้การขยับ asset หลบปัญหาเงียบๆ
3. **ห้ามเขียนพิกัดหน้าจอหรือองศาแขนเอง** — ระบุแค่เจตนา (`actor`, `action`, `target`, `lookAt`, `hold`, `expression`) ให้เอนจินคำนวณเอง
4. **ห้ามข้ามการดูไฟล์ MP4 และฟังเสียงจริง** — `validate` ผ่านหรือ `sheet.jpg` สวยอย่างเดียวไม่พอ ต้องเปิดดูคลิปและตรวจเสียงก่อนส่งมอบ
5. **แยก Git history:** ไม่ commit ของเสีย/ไฟล์เรนเดอร์หนัก (`renders/*.mp4`, `*.png`) เข้า repo

---

## 3. Pipeline ผลิต 1 คลิป

รันจากราก repo (`Projectindeveloper/Cartoon2d3dLightEngine`) หรือผ่าน Docker (`docker compose run --rm lightengine <cmd>`):

```powershell
# 1) เริ่มโปรเจกต์ใหม่ หรือคอมไพล์จาก beats.json
node core/cli.mjs init <slug> --style 2din3dland
# หรือ (แนะนำสำหรับโมเดลระดับกลาง):
node core/cli.mjs compile-beats projects/<slug>/beats.json --out projects/<slug>/storyboard.json

# 2) ตรวจ Schema + Anti-Slop (ต้องได้ 0 errors)
node core/cli.mjs validate projects/<slug>/storyboard.json --strict
# ช่วยแก้ typo enum / id ซ้ำอัตโนมัติ:
node core/cli.mjs validate projects/<slug>/storyboard.json --fix --strict

# 3) เรนเดอร์ Draft ไว (540x960 @ 15fps) เพื่อตรวจท่า กล้อง ซับ และเสียง
node core/cli.mjs make projects/<slug>/storyboard.json --draft --strict

# 4) (จำเป็น) ตรวจภาพเฟรม + ฟังเสียง + ตรวจซับทับมือ/หน้า
node core/qa/safe-area.mjs --storyboard projects/<slug>/storyboard.json
node core/qa/sheet.mjs --video projects/<slug>/renders/<slug>-draft.mp4 --out projects/<slug>/renders/sheet.jpg --cols 4 --rows 4

# 5) ผ่าน QA แล้วค่อยเรนเดอร์จริง (1080x1920 @ 30fps)
node core/cli.mjs make projects/<slug>/storyboard.json --strict
```

> **กรณีพิเศษ:** ต้องการเทียบผลกับระบบเก่าให้เติม `--acting-mode legacy` (ค่าเริ่มต้นตอนนี้คือ `"preview"` แล้ว ไม่ต้องใส่ flag)

---

## 4. วิธีสั่งการแสดงและฟีเจอร์ใหม่ (ฉบับใช้งานจริง)

### A. การแสดงและอารมณ์
- **ไม่ต้องเขียนจังหวะย่อยเอง:** เมื่อสั่ง `action: "point_at"` หรือ `"look_at"` เอนจินจัดจังหวะ ตา → หัว → ไหล่/น้ำหนักตัว → ยกแขน → ค้าง → คืนท่า ให้อัตโนมัติตามความยาวช็อต
- **ท่าพัก (`idle`):** ค่าเริ่มต้นปล่อยแขนพักธรรมชาติไม่สมมาตรแล้ว (ไม่ยืนเท้าเอว) — ถ้าอยากให้ยืนเท้าเอวจริงๆ ค่อยระบุ `pose: "hands_on_hips"` / `"akimbo"` / `"proud"`
- **บุคลิกตัวละคร (`actingStyle`):** เลือกใช้ 3 แบบหลักที่ทดสอบแล้ว
  - `"deadpan"` — นิ่ง ขยับน้อย เล่นด้วยตาและคิ้ว
  - `"natural"` — ค่าเริ่มต้น พอดีเป็นธรรมชาติ
  - `"expressive"` — ท่าทางและสีหน้าชัดขึ้น (เหมาะกับมุกตลก/ตกใจ)
- **เปลี่ยนอารมณ์กลางช็อต (`expressionBeats`):** ใช้แทนการคัตช็อตถี่ๆ เมื่อต้องการไล่อารมณ์ลื่น เช่น `neutral → curious → surprised → smug`
  - ตัวอย่าง: ดู [expression_beats/storyboard.json](file:///d:/AgentWorkSpace/Projectindeveloper/Cartoon2d3dLightEngine/projects/p1b-proofs/expression_beats/storyboard.json)
- **สีหน้า `neutral`:** ตอนนี้เป็นเส้นปากตรงเปิดตาตื่นปกติแล้ว (ไม่ยิ้ม/ไม่หลับตา)
- **ปากผู้บรรยาย:** ใส่ `"speaker": "narrator"` ทุกช็อตบรรยาย เพื่อให้ตัวละครหุบปากนิ่ง (ยกเว้นสั่ง `talking: true`)

### B. ชี้เป้า หยิบจับ และมุมกล้อง
- **ชี้ป้าย/วัตถุ:** ใส่ `action: "point_at"` และ `target: "<id>"` หรือ `"<id>.<anchor>"` (เช่น `ban-sign.label` สำหรับป้ายที่มีเสายาว)
- **ถือของมือเดียว:** ใส่ `hold: "<prop>"` เอนจินจะปล่อยแขนอีกข้างที่ว่างลงพักธรรมชาติให้เอง (ดูหมายเหตุ `pose: "pointing"` ข้อ 1)
- **มุมกล้อง `extreme-close-up` (9:16):** เอนจินวัดขนาดใบหน้าจริง, จัดกึ่งกลางตา/แว่น (`lookShift` + `beanShift` + `facingDir`), และลดการโยกข้าง (`hipShiftX` / `torsoLeanOffset`) ให้อัตโนมัติ

### C. ต่อเนื่องข้ามคัต (`scene ↔ montage ↔ scene` — P1-C)
- หากช็อตหลัง (`s3`) อยากให้ตัวละคร **ถือของเดิม มองทิศเดิม อารมณ์เดิม** ข้าม `montage` (`s2`):
  - **แค่ไม่ต้องใส่** `hold` / `lookAt` / `expression` / `action` ซ้ำใน `s3` เอนจินจะ carry over จาก `s1` ให้อัตโนมัติ
- หากต้องการ **ปล่อยของ/เปลี่ยนอารมณ์/ล้างสถานะ**:
  - สั่ง action ปล่อยของ (`put_down`, `drop`, `release`, `discard`, `hand_over`, `throw_at`)
  - หรือระบุค่าใหม่ทับตรงๆ (`hold: null`, `lookAt: "camera"`, ฯลฯ)
  - หรือใส่ `continuity: "reset"` บนช็อตนั้น
- ตัวอย่าง: ดู [continuity/storyboard.json](file:///d:/AgentWorkSpace/Projectindeveloper/Cartoon2d3dLightEngine/projects/p1c-proofs/continuity/storyboard.json)

### D. บทและเสียงภาษาไทย
- 1 ช็อต = 1 จังหวะเรื่องชัดๆ (ความยาวแนะนำไม่เกิน ~55 ตัวอักษรไทย/ช็อต)
- เน้นคำสำคัญด้วย `[คำสีทอง]` และ `[!คำป้ายแดง!]`
- ใช้ `say` สำหรับอ่านตัวเลข/คำอังกฤษ/ตัวย่อให้ TTS พูดถูก
- SFX ที่รองรับ: `tick, pop, blip, ding, chime, whoosh, knock, thud, footstep, coin, sparkle, stamp, reveal, heart, creak, sting, boom`
- รายละเอียดกฎเขียนบททั้งหมด: `skills/lightengine-core/SKILL.md` และ `skills/lightengine-core/references/anti-slop-and-scope-control.md`

---

## 5. แบ่งงานทีม OpenBot (5 บทบาท)

| บทบาท | หน้าที่หลัก | ของที่ส่งต่อ |
| :--- | :--- | :--- |
| **1. นักเขียน** | กำหนดกฎโลก เป้าหมายตัวละคร จุดพลิก และเหตุผลที่เรื่องเปลี่ยน | บท + เหตุการณ์สำคัญที่ห้ามหาย |
| **2. ผู้กำกับ** | วางลำดับช็อต จุดที่ต้องมอง ระยะภาพ จังหวะเงียบ และ `actingStyle` | `beats.json` / shot list พร้อม `show` และจุดสำคัญที่ห้ามครอป |
| **3. ฝ่ายภาพ** | จัดฉาก ตัวละคร เสื้อผ้า asset SVG และ anchor (`.label` ฯลฯ) | asset manifest + ไฟล์ SVG ที่ผ่านกฎ |
| **4. แอนิเมชันและเสียง** | รัน `compile-beats` → `validate --strict` → `make --draft` → `make` | คลิป MP4, `sheet.jpg`, คำสั่งทำซ้ำ, log |
| **5. ผู้ตรวจอิสระ (QA)** | **ดูภาพแบบปิดเสียงก่อน** ค่อยเทียบกับ `show` และฟังเสียงจริง | ผลผ่าน/ตก + เวลา (วินาที) + ภาพหลักฐาน + ระบุผู้แก้ |

---

## 6. Checklist ก่อนส่งคลิป (6 ข้อบังคับ)

- [ ] `node core/cli.mjs validate <storyboard.json> --strict` = **0 errors / 0 warnings**
- [ ] **ปิดเสียงดูยังเข้าใจเรื่อง:** ชี้ตรงเป้า ของไม่หลุดมือ อารมณ์เปลี่ยนตามเหตุการณ์ (ไม่ยืนเป็น NPC)
- [ ] **ตา/ปาก/แว่นไม่ถูกครอป:** โดยเฉพาะช็อต `close-up` / `extreme-close-up` แนวตั้ง 9:16
- [ ] **ซับไม่บังมือชี้/ป้าย/หน้า** และตัวละครเงียบในช็อต `narrator`
- [ ] **ข้ามคัต `scene ↔ montage ↔ scene`:** ของที่ถือและทิศมองต่อเนื่อง ไม่หาย/ไม่วาร์ป
- [ ] **ฟังเสียงครบทั้งคลิป:** ไม่มีเสียงตัด/เพี้ยน SFX ตรงจังหวะภาพ และระดับเสียงพอดี

---

## 7. ขั้นตอนสอบ P2 (วัดผลจริงข้ามเรื่อง)

1. ล็อกที่ tag `engine-lock-p1c-v1` + Docker digest `sha256:9403b263a51c...`
2. สอบเทียบ **`glm5.3flash`** vs **`deepseekv4.1flash`** ด้วยชุดคำสั่งและ skill เดียวกัน
3. โจทย์: **5 เรื่องหลัก + 3 โจทย์ลับ** (รวม 16 รอบ) — ห้ามแก้เอนจินและห้ามแก้ `storyboard.json` ด้วยมือในการนับคะแนน Pass-1 (แยกเก็บผล Pass-2 หลังซ่อมไม่เกิน 2 รอบ)
4. รายงานคะแนนแยกตามเรื่องและโมเดล ตามเกณฑ์ใน [ENGINE_LOCK_CHECKLIST.md](file:///d:/AgentWorkSpace/Projectindeveloper/Cartoon2d3dLightEngine/projects/p2-readiness/ENGINE_LOCK_CHECKLIST.md)
