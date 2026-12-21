# SVG Craft & Anti-Repetition Guide (Mid-Tier Models)

Use this guide whenever authoring `assets/svg/*.svg` for `shots[].insertSvg`, `shots[].props[].svg`, `shots[].backdropSvg`, or `shots[].svgOverlays[]`.

> Goal: **Look hand-illustrated, readable in 0.5s, and never repetitive across shots or episodes.**

---

## 1. The 5-Layer Construction Recipe (NO Flat Box Stickers!)

Every hero SVG (`viewBox` explicit, `<= 64 KB`, `<= 180` nodes) should be built in **5 ordered layers**:

1. **Silhouette Base:** Clean outer shape with rounded corners (`rx`) or curved `<path>` + thick ink stroke (`#0f172a` or `#241726`, `stroke-width="4–6"`).
2. **Inner Shadow / Depth Band:** Offset darker fill or translucent `#000000` (`opacity="0.18–0.28"`) on bottom/right edges so the object has weight.
3. **Story Details & Texture:** Shelves, cracks, wood grain lines, condensation dots, tape strips, folded corners, labels — **minimum 4–6 meaningful detail shapes**.
4. **Highlight / Reflection Streak:** Translucent diagonal white `<polygon opacity="0.22–0.32">` across glass/metal/plastic + tiny specular dots.
5. **Thai Typography (if any):** Always `font-family="Noto Sans Thai, Kanit, sans-serif"`, high contrast (`>= 4.5:1`), short `1–4` words (never paragraphs!).

**Quick Self-Test:** Hide the `<text>` in your head — can a viewer still tell *what* the object is from the silhouette + details alone? If no, add Layer 2–4 details.

---

## 2. Anti-Boredom Variety Menu (8 Insert Archetypes)

**Rule:** Never use the same archetype in two consecutive `insertSvg` shots, and never repeat the same `insertMotion` twice in a row.

| Archetype | Perspective / Framing | Best Motion |
| :--- | :--- | :--- |
| `glass-handprint` | Frosted door glass, pale hand/shadow + frost rim | `zoom-in` |
| `floor-footprints` | Top-down tile perspective + muddy/wet shoe prints | `pan-left` / `pan-right` |
| `pov-phone-call` | Stylized hand holding angled phone with live screen | `zoom-in` |
| `door-peephole` | Circular dark fisheye vignette peeking into hallway | `zoom-out` |
| `digital-gauge` | Clock (`03:30`), thermometer (`-18°C`), meter dial | `static` / `zoom-in` |
| `object-macro` | Close-up parcel box, bowl, key, soda can, ID card | `pan-right` |
| `rule-placard` | Taped/torn paper rule note (NOT a clean white SaaS box!) | `zoom-in` |
| `chapter-cover` | Dark moody poster for `EP.x` title + subtle icon | `zoom-out` |

---

## 3. Rotate Mood Palettes (60 / 25 / 10 / 5 Rule)

**60%** dominant base · **25%** darker shade · **10%** story accent · **5%** hot highlight. Rotate palettes across episodes so clips don't look copy-pasted:

| Mood | Base (60%) | Shade (25%) | Accent (10%) | Highlight (5%) |
| :--- | :--- | :--- | :--- | :--- |
| **24h Night Horror** | `#1e293b` | `#0f172a` | `#ef4444` | `#bae6fd` |
| **Cold Freezer** | `#cbd5e1` | `#475569` | `#38bdf8` | `#f0f9ff` |
| **Campfire Dread** | `#1f2937` | `#0b1220` | `#f97316` | `#fde047` |
| **Thai Folk Warm** | `#78350f` | `#451a03` | `#fbbf24` | `#fef3c7` |
| **Comedy Neon** | `#312e81` | `#1e1b4b` | `#f43f5e` | `#fde047` |
| **Clinical Mystery** | `#e2e8f0` | `#64748b` | `#0ea5e9` | `#dc2626` |

---

## 4. Pair Inserts with Atmosphere & SFX Popups
- Use `shot.screenMode` (`"cctv"`, `"frost"`, `"flashlight"`) to sell *how* the viewer is seeing the SVG (camera feed vs frozen glass vs beam in darkness).
- Add **1 short Thai comic SFX popup** via `shot.insertSfxText` when tension peaks (e.g. `ก๊อก ก๊อก`, `ติ๊ดดด`, `แกร๊ก!`) — keep it **max 1–2 popups per insert** so it never clutters the frame.

## 5. Hard Safety & Quality Rules
- Save under `projects/<slug>/assets/svg/<name>.svg` (never inline XML in JSON).
- Explicit `viewBox` (`16:9` e.g. `0 0 1280 720`, `9:16` e.g. `0 0 720 1280`, props square/tall).
- `<= 64 KB`, `<= 180` DOM/shape nodes.
- Zero `<script>`, `on*`, `<foreignObject>`, `http(s)://`, or `..` paths.
