import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSubtitleRenderer, resolveSpeakerLabel } from "../core/render/subtitles.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function createMockDom() {
  const byId = new Map();
  class MockClassList {
    constructor(el) {
      this._el = el;
    }
    add(...names) {
      const cur = new Set(String(this._el.className || "").split(/\s+/).filter(Boolean));
      for (const n of names) cur.add(n);
      this._el.className = [...cur].join(" ");
    }
    contains(name) {
      return String(this._el.className || "").split(/\s+/).includes(name);
    }
  }
  class MockElement {
    constructor(tagName, ownerDocument) {
      this.tagName = tagName.toUpperCase();
      this.ownerDocument = ownerDocument;
      this._id = "";
      this.className = "";
      this.classList = new MockClassList(this);
      this.style = {};
      this.children = [];
      this.textContent = "";
      this.clientWidth = 808;
      this.offsetWidth = 300;
    }
    set id(v) {
      if (this._id) byId.delete(this._id);
      this._id = String(v);
      if (this._id) byId.set(this._id, this);
    }
    get id() {
      return this._id;
    }
    set innerHTML(v) {
      if (v === "") this.children = [];
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    getBoundingClientRect() {
      return { left: 100, top: 1360, width: 300, height: 80 };
    }
  }
  const doc = {
    documentElement: { lang: "th" },
    head: null,
    createElement(tag) {
      return new MockElement(tag, doc);
    },
    createTextNode(text) {
      return { nodeType: 3, textContent: String(text) };
    },
    getElementById(id) {
      return byId.get(id) ?? null;
    },
  };
  doc.head = new MockElement("head", doc);
  const container = new MockElement("div", doc);
  container.id = "captions";
  return { doc, container };
}

test("resolveSpeakerLabel and subtitle renderer never render raw speaker IDs and render explicit Thai speakerLabel", () => {
  assert.equal(resolveSpeakerLabel({ speaker: "hero" }), "");
  assert.equal(resolveSpeakerLabel({ speaker: "ton", speakerLabel: "" }), "");
  assert.equal(resolveSpeakerLabel({ speaker: "hero", speakerLabel: "   " }), "");
  assert.equal(resolveSpeakerLabel({ speaker: "hero", speakerLabel: "เค" }), "เค");

  const { container } = createMockDom();
  const storyboard = {
    shots: [
      { id: "s1", key: "k1", speaker: "hero", t: "ลองดูตรงนี้" },
      { id: "s2", key: "k2", speaker: "hero", speakerLabel: "เค", t: "เข้าใจแล้ว" },
    ],
  };
  const timing = {
    chunks: [
      { key: "k1", shotId: "s1", start: 0, end: 2.0, words: [] },
      { key: "k2", shotId: "s2", start: 2.0, end: 4.0, words: [] },
    ],
  };

  const renderer = createSubtitleRenderer(container, storyboard, timing);
  const speakerEl = container.children.find((el) => el.classList.contains("le-speaker-pill"));
  assert.ok(speakerEl, "speaker pill element should exist");

  renderer.seek(0.5);
  assert.equal(speakerEl.style.display, "none");
  assert.notEqual(speakerEl.textContent, "hero");

  renderer.seek(2.5);
  assert.equal(speakerEl.style.display, "inline-flex");
  assert.equal(speakerEl.textContent, "เค");
});

test("subtitle seek keeps all words in active cue visible at opacity 1 while highlighting active word window", () => {
  const { container } = createMockDom();
  const storyboard = {
    shots: [
      { id: "s1", key: "k1", t: "คน ร้อน มาก" },
      { id: "s2", key: "k2", t: "ลอง [ทอง] [!สำคัญ!]" },
    ],
  };
  const timing = {
    chunks: [
      {
        key: "k1",
        shotId: "s1",
        start: 0,
        end: 2.4,
        words: [
          { w: "คน", s: 0.0, e: 0.4 },
          { w: "ร้อน", s: 0.7, e: 1.2 },
          { w: "มาก", s: 1.7, e: 2.3 },
        ],
      },
      {
        key: "k2",
        shotId: "s2",
        start: 2.4,
        end: 4.5,
        words: [
          { w: "ลอง", s: 2.4, e: 2.9 },
          { w: "ทอง", s: 3.0, e: 3.6 },
          { w: "สำคัญ", s: 3.7, e: 4.4 },
        ],
      },
    ],
  };

  const renderer = createSubtitleRenderer(container, storyboard, timing, {
    accentColor: "#ffd23f",
    baseColor: "#ffffff",
  });

  // Early in cue 1: before later words' t0, all words stay visible at opacity "1"
  renderer.seek(0.1);
  const caps = container.children.filter((el) => el.classList.contains("cap"));
  assert.equal(caps.length, 2, "expected 2 caption cue elements");
  const wordSpans = caps[0].children[0].children.filter((node) => node.classList && node.classList.contains("w"));
  assert.equal(wordSpans.length, 3, `expected 3 word spans in cue 1, got ${wordSpans.length}`);

  for (const span of wordSpans) {
    assert.equal(span.style.opacity, "1", `word "${span.textContent}" should stay visible at opacity 1`);
  }

  // First word is active at t=0.1 -> accentColor + subtle pop scale > 1
  const [firstWord, , lastWord] = wordSpans;
  assert.equal(firstWord.style.color, "#ffd23f");
  const scaleMatch = /scale\(([\d.]+)\)/.exec(firstWord.style.transform);
  assert.ok(scaleMatch && Number(scaleMatch[1]) > 1, `expected active word pop scale > 1, got ${firstWord.style.transform}`);

  // Upcoming plain word ("มาก", t0 ~ 1.66) is visible in baseColor at resting scale
  assert.equal(lastWord.style.opacity, "1");
  assert.equal(lastWord.style.color, "#ffffff");
  assert.equal(lastWord.style.transform, "translateY(0.00px) scale(1.000)");

  // Later in cue 1 at t=1.8: first word has settled back to baseColor, last word is active
  renderer.seek(1.8);
  assert.equal(firstWord.style.opacity, "1");
  assert.equal(firstWord.style.color, "#ffffff");
  assert.equal(lastWord.style.color, "#ffd23f");

  // Cue 2 at t=2.5: Tier 1 gold and Tier 2 red-pill styling remain intact while visible at opacity 1
  renderer.seek(2.5);
  const cue2Words = caps[1].children[0].children.filter((node) => node.classList && node.classList.contains("w"));
  const goldWord = cue2Words.find((s) => s.textContent.includes("ทอง"));
  const redWord = cue2Words.find((s) => s.classList.contains("red-pill"));
  assert.ok(goldWord);
  assert.equal(goldWord.style.opacity, "1");
  assert.equal(goldWord.style.color, "#ffd23f");
  assert.ok(redWord);
  assert.equal(redWord.style.opacity, "1");
  assert.equal(redWord.style.color, "#ffffff");
});

function makeBaseThaiStory(shots) {
  return {
    meta: { title: "Rule 30s Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "omnivoice", id: "narrator_male" },
    shots,
  };
}

test("validateStoryboard emits all 4 anti-slop warnings on sloppy storyboard and none on well-crafted storyboard", () => {
  const sloppy = makeBaseThaiStory([
    { id: "s1", key: "k1", scene: "living_room", camera: "static", pause: 0.6, contextHud: { badge: "LIVE" }, t: "ถ้าคุณตากแดดนานจะเกิดอะไร" },
    { id: "s2", key: "k2", scene: "living_room", camera: "static", pause: 0.8, t: "อุณหภูมิร่างกายพุ่ง 40 องศา" },
    { id: "s3", key: "k3", scene: "living_room", camera: "static", pause: 0.5, t: "ประสิทธิภาพลดลง 30% ทันที" },
    { id: "s4", key: "k4", scene: "bedroom", camera: "wide-establish", t: "เสี่ยงเสียค่าใช้จ่ายเพิ่ม 500 บาท" },
    { id: "s5", key: "k5", scene: "living_room", camera: "slow-push", t: "ร่างกายต้องทำงานหนักขึ้น" },
    { id: "s6", key: "k6", scene: "bedroom", camera: "close-up", t: "ดังนั้นควรพักในที่ร่มทันที" },
  ]);

  const sloppyRes = validateStoryboard(sloppy, { engineRoot: ENGINE_ROOT });
  assert.equal(sloppyRes.ok, true, `Anti-slop checks must be non-breaking warnings; errors: ${sloppyRes.errors.join("; ")}`);
  const joined = sloppyRes.warnings.join("\n");
  assert.match(joined, /\[repetitive-framing\]/);
  assert.match(joined, /\[excessive-pauses\]/);
  assert.match(joined, /\[missing-visual-proof\]/);
  assert.match(joined, /\[missing-caption-emphasis\]/);

  const crafted = makeBaseThaiStory([
    {
      id: "s1",
      key: "k1",
      scene: "living_room",
      camera: "wide-establish",
      pause: 0.2,
      contextHud: { badge: "สรุปไว" },
      t: "ถ้าตากแดด [40 องศา] จะเกิดอะไร?",
    },
    {
      id: "s2",
      key: "k2",
      scene: "living_room",
      camera: "slow-push",
      pause: 0.6,
      statCard: { title: "อุณหภูมิแกนกลาง", valueTo: 40, suffix: "°C" },
      t: "อุณหภูมิ [!พุ่ง 40 องศา!] ในสิบนาที",
    },
    {
      id: "s3",
      key: "k3",
      scene: "living_room",
      camera: "close-up",
      pause: 0.2,
      t: "สมาธิลดลง [30%] อย่างรวดเร็ว",
    },
    {
      id: "s4",
      key: "k4",
      scene: "bedroom",
      camera: "wide-establish",
      pause: 0.5,
      t: "ประหยัดค่ารักษาได้ 500 บาท",
    },
    {
      id: "s5",
      key: "k5",
      scene: "living_room",
      camera: "slow-push",
      pause: 0.1,
      t: "รีบจิบน้ำและพักในที่ร่ม",
    },
    {
      id: "s6",
      key: "k6",
      scene: "bedroom",
      camera: "close-up",
      pause: 0.2,
      t: "ทำตามนี้ [!ปลอดภัย!] กว่าเดิม",
    },
  ]);

  const craftedRes = validateStoryboard(crafted, { engineRoot: ENGINE_ROOT });
  assert.equal(craftedRes.ok, true, `Expected valid crafted storyboard; errors: ${craftedRes.errors.join("; ")}`);
  const craftedJoined = craftedRes.warnings.join("\n");
  assert.doesNotMatch(craftedJoined, /\[repetitive-framing\]/);
  assert.doesNotMatch(craftedJoined, /\[excessive-pauses\]/);
  assert.doesNotMatch(craftedJoined, /\[missing-visual-proof\]/);
  assert.doesNotMatch(craftedJoined, /\[missing-caption-emphasis\]/);
});

test("thai-vernacular3d.js addFishTrap does not use wireframe: true", () => {
  const filePath = path.join(ENGINE_ROOT, "styles/3d-diorama/thai-vernacular3d.js");
  const src = fs.readFileSync(filePath, "utf8");
  const start = src.indexOf("export function addFishTrap");
  assert.ok(start >= 0, "addFishTrap function not found");
  const nextExport = src.indexOf("\nexport function ", start + 1);
  const fnBody = nextExport > start ? src.slice(start, nextExport) : src.slice(start);
  assert.doesNotMatch(fnBody, /wireframe\s*:\s*true/, "addFishTrap must not use wireframe: true");
});
