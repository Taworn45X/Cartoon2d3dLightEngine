import test from "node:test";
import assert from "node:assert/strict";

import {
  COMB,
  tokenizeLine,
  buildCaptionCues,
  createSubtitleRenderer,
} from "../core/render/subtitles.mjs";
import { buildAssSubtitles } from "../core/render/ass-subtitles.mjs";

const THAI_ORPHAN_LEADING_VOWEL_RE = /^[เแโใไ]+$/;
const THAI_REPEAT_START_RE = /^[ๆฯ]/;

const NIGHT_SHIFT_LINES = [
  "กฎกะดึกมีข้อเดียว… ถ้าไฟตู้แช่กะพริบ 3 ครั้ง ห้ามเงยหน้า",
  "ตอนแรกผมนึกว่ารุ่นพี่เขียนขู่เด็กใหม่",
  "คืนแรก… ไฟมันดับติดๆ ครบสามทีเป๊ะ",
  "ลมเย็นพุ่งใส่หลังคอ ผมเลยก้มมองแค่พื้น",
  "แต่เครื่องใบเสร็จ… ปริ้นต์เองทั้งที่ร้านไม่มีคน",
  "ผมไม่ได้เงยหน้าครับ… แต่เงาผมเงย",
];

test("tokenizeLine keeps Thai loanword tails (ปริ้นต์) and repetition marks (ติดๆ) intact", () => {
  const loanTokens = tokenizeLine("ปริ้นต์เองทั้งที่ร้านไม่มีคน", { lang: "th" });
  assert.ok(loanTokens.includes("ปริ้นต์"), `Expected 'ปริ้นต์' intact, got: ${JSON.stringify(loanTokens)}`);

  const repeatTokens = tokenizeLine("ไฟมันดับติดๆ ครบสามทีเป๊ะ", { lang: "th" });
  assert.ok(repeatTokens.includes("ติดๆ"), `Expected 'ติดๆ' intact, got: ${JSON.stringify(repeatTokens)}`);
});

test("buildCaptionCues viral-pop chunks Thai phrases cleanly on word & clause boundaries (1-3 words, <=16 chars)", () => {
  for (const line of NIGHT_SHIFT_LINES) {
    const cues = buildCaptionCues(line, { start: 0, end: 4, words: [] }, {
      lang: "th",
      subtitleStyle: "viral-pop",
    });
    assert.ok(cues.length >= 2, `Expected multiple cues for: ${line}`);
    for (const cue of cues) {
      assert.ok(cue.words.length >= 1 && cue.words.length <= 3, `Expected 1-3 words, got ${cue.words.length}: "${cue.text}"`);
      assert.ok([...cue.text].length <= 16, `Expected <= 16 chars, got ${[...cue.text].length}: "${cue.text}"`);
      for (const word of cue.words) {
        const trimmed = word.text.trim();
        assert.equal(THAI_ORPHAN_LEADING_VOWEL_RE.test(trimmed), false, `Orphan leading vowel token: "${trimmed}"`);
        assert.equal(COMB.test(trimmed[0] || ""), false, `Token starts with combining mark: "${trimmed}"`);
        assert.equal(THAI_REPEAT_START_RE.test(trimmed), false, `Token starts with repetition mark: "${trimmed}"`);
      }
    }
  }

  // Verify specific clause-break & anti-orphan regressions from rendered clip.
  const line1Cues = buildCaptionCues(NIGHT_SHIFT_LINES[0], { start: 0, end: 5, words: [] }, {
    lang: "th",
    subtitleStyle: "viral-pop",
  }).map((c) => c.text);
  assert.ok(line1Cues.includes("3 ครั้ง"), `Expected '3 ครั้ง' cue, got: ${JSON.stringify(line1Cues)}`);
  assert.ok(line1Cues.includes("ห้ามเงยหน้า"), `Expected 'ห้ามเงยหน้า' cue, got: ${JSON.stringify(line1Cues)}`);
  assert.ok(!line1Cues.some((c) => c.includes("ครั้ง ห้าม")), `Should not merge across clause break: ${JSON.stringify(line1Cues)}`);

  const line2Cues = buildCaptionCues(NIGHT_SHIFT_LINES[1], { start: 0, end: 4, words: [] }, {
    lang: "th",
    subtitleStyle: "viral-pop",
  }).map((c) => c.text);
  assert.ok(line2Cues.includes("ขู่เด็กใหม่"), `Expected orphan 'ใหม่' merged into 'ขู่เด็กใหม่', got: ${JSON.stringify(line2Cues)}`);
});

test("tokenizeLine falls back gracefully without throwing when Intl.Segmenter is unavailable", () => {
  const originalSegmenter = Intl.Segmenter;
  try {
    Object.defineProperty(Intl, "Segmenter", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const tokens = tokenizeLine("ถ้าไฟตู้แช่กะพริบ 3 ครั้ง ห้ามเงยหน้า", { lang: "th" });
    assert.deepEqual(tokens, ["ถ้าไฟตู้แช่กะพริบ", " ", "3", " ", "ครั้ง", " ", "ห้ามเงยหน้า"]);
  } finally {
    Object.defineProperty(Intl, "Segmenter", {
      value: originalSegmenter,
      configurable: true,
      writable: true,
    });
  }
});

test("buildAssSubtitles viral-pop inherits clean Thai clause boundaries", () => {
  const sb = {
    meta: { width: 1080, height: 1920, title: "Thai Viral" },
    subtitleStyle: "viral-pop",
    shots: [{ id: "s1", key: "s1", t: NIGHT_SHIFT_LINES[0] }],
  };
  const timing = { chunks: [{ key: "s1", shotId: "s1", start: 0, end: 5, words: [] }] };
  const ass = buildAssSubtitles(sb, timing);
  assert.ok(ass.includes(",,3 ครั้ง\n") || ass.includes(",,3 ครั้ง"), "ASS should contain '3 ครั้ง'");
  assert.ok(ass.includes(",,ห้ามเงยหน้า"), "ASS should contain 'ห้ามเงยหน้า'");
  assert.ok(!ass.includes("ครั้ง ห้าม"), "ASS should not jam 'ครั้ง ห้าม' together");
});

test("createSubtitleRenderer viral-pop CSS adds word padding and stroke safety to prevent overlap", () => {
  const byId = new Map();
  const makeEl = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      ownerDocument: doc,
      _id: "",
      className: "",
      style: {},
      children: [],
      textContent: "",
      clientWidth: 808,
      offsetWidth: 320,
      classList: {
        add(...names) {
          const cur = new Set(String(el.className || "").split(/\s+/).filter(Boolean));
          for (const n of names) cur.add(n);
          el.className = [...cur].join(" ");
        },
        remove(...names) {
          const drop = new Set(names);
          el.className = String(el.className || "").split(/\s+/).filter((n) => n && !drop.has(n)).join(" ");
        },
      },
      appendChild(child) {
        el.children.push(child);
        return child;
      },
      getBoundingClientRect: () => ({ left: 100, top: 1400, width: 320, height: 90 }),
      set id(v) {
        if (el._id) byId.delete(el._id);
        el._id = String(v);
        if (el._id) byId.set(el._id, el);
      },
      get id() {
        return el._id;
      },
      set innerHTML(v) {
        if (v === "") el.children = [];
      },
    };
    return el;
  };
  const doc = {
    documentElement: { lang: "th" },
    head: null,
    createElement: makeEl,
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    getElementById: (id) => byId.get(id) ?? null,
  };
  doc.head = makeEl("head");
  const container = makeEl("div");
  container.id = "captions";

  const renderer = createSubtitleRenderer(
    container,
    { subtitleStyle: "viral-pop", shots: [{ id: "s1", key: "s1", t: "ไฟมันดับติดๆ" }] },
    { chunks: [{ key: "s1", shotId: "s1", start: 0, end: 2, words: [] }] },
  );
  renderer.seek(0.1);

  const styleEl = doc.getElementById("lightengine-subtitles-style");
  assert.ok(styleEl.textContent.includes("-webkit-text-stroke: 12px #0d0f14"));
  assert.ok(styleEl.textContent.includes("#captions.le-captions.viral-pop .cap .w"));
  assert.ok(styleEl.textContent.includes("padding: 0 3px"));
  assert.ok(styleEl.textContent.includes("position: relative"));
});
