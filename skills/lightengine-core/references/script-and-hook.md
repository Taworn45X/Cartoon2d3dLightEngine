# Script & Hook Craft (9:16 Thai Shorts)

Load this reference before writing `shots[]` in `storyboard.json`.

## 1. The 3-Second Hook Rule (Shot 1)
- **No greetings** ("สวัสดีครับ", "วันนี้เราจะมา...") — start mid-event with **1 concrete odd fact or number**.
- **Shot 1 <= 40 Thai chars** (~2.5–3s) so the first cut happens before viewers swipe away.
- **Visual movement on Frame 0:** Pair Shot 1 with `slow-push`, a visible `chip` (explainer) or active `lighting` + `effects` (horror).

## 2. Beat Rhythm (6–10 Shots for 20–40s)
- **1 Shot = 1 Visual Change + 1 Idea:** Never hold one static scene for a paragraph.
- **Keep `t` <= 55 Thai chars** per shot (~3.5–4s at `14.4 chars/s`). Split longer sentences into two beats with a scene or camera cut.
- **Vary camera rails:** Alternate `slow-push` -> `pan-right` / `pan-left` -> `static` (for math/whiteboard) -> `pull-back` (closing).

## 3. Thai TTS & Subtitle Precision
- **`[accent]`**: Wrap 1–2 punch words per shot in `[brackets]` (gold highlight on subtitles, red highlight on `chips[]`).
- **Phonetic `say`**: Always provide `say` when `t` contains digits, currency, or English words:
  - `t`: `"ค่าส่ง [35 บาท] คูณ [365 วัน]"`
  - `say`: `"ค่าส่งสามสิบห้าบาท คูณสามร้อยหกสิบห้าวัน"`
- **Voice Gender Match**:
  - `th-TH-PremwadeeNeural` (female) -> end with `คะ` / `ค่ะ`
  - `th-TH-NiwatNeural` (male) -> end with `ครับ`

## 4. Natural, Different Closing (Final Shot)
- Never reuse stock endings ("คอมเมนต์มาเลย", "กดติดตามด้วยนะ").
- End with a specific question or quiet twist tied directly to the story's concrete detail (e.g. `"แล้วคุณสั่งเดลิเวอรีกี่รอบต่ออาทิตย์คะ"`).
