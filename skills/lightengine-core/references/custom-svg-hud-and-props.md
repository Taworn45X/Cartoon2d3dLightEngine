# Custom SVG HUD & 3D Billboard Props Reference

Use custom SVGs whenever a beat needs story-specific UI or signage (live phone screen, chat thread, itemized receipt, chart card, wall poster, or shop sign) without waiting for hardcoded widgets.

## Storage & Authoring Rules
- **Standalone Files Only:** Save SVGs under `projects/<slug>/assets/svg/<name>.svg` and reference by relative path (`"assets/svg/<name>.svg"`). **Never** inline raw `<svg>...</svg>` XML in `storyboard.json`.
- **Security & Complexity Budget (`validate --strict`):**
  - Explicit `viewBox` on root `<svg>` (e.g. `viewBox="0 0 360 640"` for `phone-screen`).
  - `<= 64 KB` file size and `<= 180` shape/DOM nodes per SVG.
  - Forbidden: `<script>`, `on*` event attributes, `<foreignObject>`, external `http(s)://` URLs, `..` path traversal.
  - **Thai Typography:** Every SVG with `<text>` must include `"Noto Sans Thai"` (e.g. `font-family="Noto Sans Thai, Kanit, sans-serif"`).
  - **Visual Cohesion:** Prefer `#241726` cartoon outline strokes (`stroke="#241726" stroke-width="3"`) to match engine characters and props.

---

## Mode A — `shots[].svgOverlays[]` (Safe-Zone 2D HUD)
Engine clamps placement inside the 9:16 safe-zone (`x: 96..900, y: 180..1200`), keeping `y <= 1200` clear of the subtitle lane (`y >= 1210`).

```json
"svgOverlays": [
  {
    "id": "phone-ui",
    "svg": "assets/svg/phone-feed.svg",
    "slot": "phone-screen",
    "motion": "slide-up",
    "at": 0.1,
    "duration": 0.85,
    "scale": 1.0,
    "dimBg": true
  }
]
```

| Field | Values / Default | Notes |
| :--- | :--- | :--- |
| `svg` *(req)* | `"assets/svg/<name>.svg"` | Project-relative `.svg` path |
| `slot` | `"phone-screen"` \| `"center-insert"` \| `"top-card"` \| `"pip-top-right"` | `"phone-screen"` wraps `360x640` SVG inside a rounded phone bezel with notch/status bar & drop shadow |
| `motion` | `"pop"` \| `"slide-up"` \| `"zoom-in"` \| `"float"` \| `"none"` | Default `"pop"` |
| `at` / `duration` | `0..1` (default `0` / `1`) | Normalized shot progress window |
| `scale` | `> 0` (default `1`) | Clamped/fit-scaled inside `96..900 x 180..1200` |
| `dimBg` | `boolean` (default `false`) | Dims 3D background behind `"center-insert"` / overlay |

---

## Mode B — `shots[].props[].svg` (3D World Billboard / Framed Sign)
Renders validated `.svg` onto a `THREE.CanvasTexture` mapped to a 2D billboard or framed sign mesh in `3d-diorama` and `2din3dland`, respecting `showAt`/`hideAt` and scene lighting.

```json
"props": [
  {
    "id": "shop_sign",
    "svg": "assets/svg/shop-sign.svg",
    "x": 0.0,
    "y": 1.6,
    "z": -2.2,
    "scale": 1.0,
    "facing": "front",
    "framed": true,
    "showAt": 0.0,
    "hideAt": 1.0
  }
]
```

- Omit `facing` (or set `billboard: true`) to yaw-billboard toward the camera; set `facing: "front" | "left" | "right" | "back"` for wall posters/signs.

### Free Motion & Actor Attachment (`props[]`)
Animate any SVG prop across the shot or attach it directly to a moving actor (`styles/2din3dland/svgPropBillboard.js` + `engine.js`):

| Field | Values / Default | Notes |
| :--- | :--- | :--- |
| `from` / `to` | `[x, y, z]` | World-space start and end coordinates for moving props |
| `moveStart` / `moveEnd` | `0..1` | Normalized shot progress window for `from` → `to` travel |
| `arcHeight` / `arc` | `number` (m) / `true` | Adds a parabolic throw arc over the `from` → `to` path |
| `tumble` | `number` | Number of full spins during flight |
| `motion` | `"none"` \| `"bob"` \| `"float"` \| `"spin"` \| `"wobble"` \| `"pulse"` \| `"bounce"` | Idle/continuous procedural motion curve |
| `motionSpeed` / `motionAmp` | `number` | Speed multiplier and amplitude of `motion` |
| `attachTo` | `"<actorId>"` | Locks prop position to the named actor |
| `attachPart` | `"head"` \| `"right_hand"` \| `"left_hand"` \| `"center"` | Body anchor point on the attached actor |
| `attachOffset` | `[ox, oy, oz]` | Local offset (meters) from `attachPart` |
| `attachStart` / `attachEnd` | `0..1` | Normalized shot progress window while attached |

**Example — Thrown plush toy arcing onto an actor's head:**
```json
"props": [
  {
    "id": "plush_toy",
    "svg": "assets/svg/plush-bear.svg",
    "scale": 0.55,
    "from": [-2.2, 1.1, 0.2],
    "to": [0.8, 1.95, 0.0],
    "moveStart": 0.15,
    "moveEnd": 0.65,
    "arcHeight": 1.6,
    "tumble": 2,
    "motion": "wobble",
    "motionSpeed": 3.0,
    "motionAmp": 0.08,
    "attachTo": "somchai",
    "attachPart": "head",
    "attachOffset": [0.0, 0.18, 0.0],
    "attachStart": 0.65,
    "attachEnd": 1.0
  }
]
```

---

## Mode C — `shots[].backdropSvg` (Custom World Backdrop)
Mounts a validated relative `.svg` backdrop behind the 3D action for non-preset locations (e.g. a running track, stadium, or Christmas plaza) instead of forcing an unrelated stage preset.

```json
{
  "scene": "open_field",
  "backdropSvg": "assets/svg/christmas-plaza.svg",
  "backdropHeight": 10.0,
  "backdropY": 4.2,
  "backdropZ": -9.5
}
```

| Field | Values / Default | Notes |
| :--- | :--- | :--- |
| `backdropSvg` *(req)* | `"assets/svg/<name>.svg"` | Project-relative `.svg` path (same `64 KB / 180 nodes` & security rules) |
| `backdropHeight` | `number` (m) | Optional world height of the backdrop plane |
| `backdropY` | `number` (m) | Optional vertical center offset |
| `backdropZ` | `number` (m) | Optional depth placement behind the 3D action |

---

## 4 Starter SVG Templates (Copy & Adapt)

### 1. Phone Video Feed UI (`slot: "phone-screen"`, `viewBox="0 0 360 640"`)
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640">
  <rect x="0" y="0" width="360" height="640" fill="#0f172a"/>
  <rect x="20" y="64" width="320" height="360" rx="22" fill="#1e293b" stroke="#241726" stroke-width="4"/>
  <circle cx="180" cy="210" r="56" fill="#ffd23f" stroke="#241726" stroke-width="4"/>
  <polygon points="164,184 164,236 212,210" fill="#241726"/>
  <rect x="20" y="446" width="230" height="24" rx="10" fill="#334155"/>
  <rect x="20" y="482" width="170" height="18" rx="9" fill="#475569"/>
  <circle cx="308" cy="360" r="24" fill="#ef4444" stroke="#241726" stroke-width="3"/>
  <text x="308" y="367" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="16" font-weight="800" fill="#ffffff">99+</text>
  <text x="180" y="544" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="22" font-weight="800" fill="#f8fafc">คลิปแมวสุดฮา 00:42</text>
  <rect x="28" y="574" width="304" height="8" rx="4" fill="#334155"/>
  <rect x="28" y="574" width="196" height="8" rx="4" fill="#ffd23f"/>
</svg>
```

### 2. Chat / Notification Screen (`slot: "phone-screen"` or `"pip-top-right"`, `viewBox="0 0 360 640"`)
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640">
  <rect x="0" y="0" width="360" height="640" fill="#f1f5f9"/>
  <rect x="0" y="0" width="360" height="84" fill="#1e293b"/>
  <circle cx="48" cy="46" r="20" fill="#38bdf8" stroke="#241726" stroke-width="3"/>
  <text x="82" y="53" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="22" font-weight="800" fill="#ffffff">แจ้งเตือนด่วน</text>
  <rect x="24" y="116" width="248" height="72" rx="18" fill="#ffffff" stroke="#241726" stroke-width="3"/>
  <text x="44" y="158" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="20" font-weight="700" fill="#0f172a">ยอดเงินเข้า +4,500 บ.</text>
  <rect x="88" y="212" width="248" height="72" rx="18" fill="#dcfce7" stroke="#241726" stroke-width="3"/>
  <text x="108" y="254" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="20" font-weight="700" fill="#064e3b">ยืนยันรายการแล้ว ✓</text>
  <rect x="24" y="316" width="312" height="92" rx="20" fill="#fee2e2" stroke="#dc2626" stroke-width="3"/>
  <text x="46" y="368" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="21" font-weight="800" fill="#991b1b">ระวัง! ค่าธรรมเนียมแฝง 18%</text>
</svg>
```

### 3. Receipt / Chart Card (`slot: "center-insert"` or `"top-card"`, `viewBox="0 0 560 420"`)
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 420">
  <rect x="12" y="12" width="536" height="396" rx="24" fill="#fffdf5" stroke="#241726" stroke-width="4"/>
  <text x="40" y="64" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="28" font-weight="800" fill="#0f172a">สรุปบิลรายเดือน</text>
  <line x1="40" y1="84" x2="520" y2="84" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="8 6"/>
  <rect x="40" y="114" width="120" height="190" rx="12" fill="#94a3b8" stroke="#241726" stroke-width="3"/>
  <rect x="210" y="164" width="120" height="140" rx="12" fill="#38bdf8" stroke="#241726" stroke-width="3"/>
  <rect x="380" y="224" width="120" height="80" rx="12" fill="#10b981" stroke="#241726" stroke-width="3"/>
  <text x="100" y="344" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="20" font-weight="700" fill="#334155">เดือน 1</text>
  <text x="270" y="344" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="20" font-weight="700" fill="#334155">เดือน 2</text>
  <text x="440" y="344" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="20" font-weight="700" fill="#047857">เดือน 3</text>
</svg>
```

### 4. Wall Poster / Sign Prop (`props[].svg`, `viewBox="0 0 480 320"`)
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
  <rect x="10" y="10" width="460" height="300" rx="22" fill="#ffd23f" stroke="#241726" stroke-width="6"/>
  <rect x="28" y="28" width="424" height="264" rx="14" fill="#fffbeb" stroke="#241726" stroke-width="3"/>
  <rect x="90" y="54" width="300" height="52" rx="26" fill="#dc2626" stroke="#241726" stroke-width="3"/>
  <text x="240" y="88" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="26" font-weight="800" fill="#ffffff">โปรแรงวันนี้</text>
  <text x="240" y="176" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="54" font-weight="800" fill="#241726">ลด 50%</text>
  <text x="240" y="238" text-anchor="middle" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="24" font-weight="700" fill="#475569">เฉพาะหน้าร้านเท่านั้น</text>
</svg>
```
