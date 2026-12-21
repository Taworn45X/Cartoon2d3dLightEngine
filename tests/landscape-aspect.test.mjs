import test from "node:test";
import assert from "node:assert/strict";

import { buildAssSubtitles } from "../core/render/ass-subtitles.mjs";
import { buildCaptionCues, createSubtitleRenderer } from "../core/render/subtitles.mjs";

function parseAssStyle(assText) {
  const line = assText.split("\n").find((l) => l.startsWith("Style: Default,"));
  assert.ok(line, "ASS should contain Style: Default line");
  const fields = line.split(",");
  return {
    fontSize: Number(fields[2]),
    outline: Number(fields[16]),
    marginL: Number(fields[19]),
    marginR: Number(fields[20]),
    marginV: Number(fields[21]),
  };
}

function createMockDom({ withClassList = true } = {}) {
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
    remove(...names) {
      const drop = new Set(names);
      const cur = String(this._el.className || "").split(/\s+/).filter((n) => n && !drop.has(n));
      this._el.className = cur.join(" ");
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
      if (withClassList) {
        this.classList = new MockClassList(this);
      }
      this.style = {};
      this.children = [];
      this.textContent = "";
      this.clientWidth = 1200;
      this.offsetWidth = 400;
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
      return { left: 200, top: 940, width: 400, height: 70 };
    }
  }
  const doc = {
    documentElement: { lang: "en" },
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

test("buildAssSubtitles 1920x1080 landscape scales fontSize and marginV from height", () => {
  const timing = { chunks: [{ key: "s1", shotId: "s1", start: 0, end: 3, words: [] }] };
  const baseSb = {
    meta: { width: 1920, height: 1080, title: "Landscape Test" },
    shots: [{ id: "s1", key: "s1", t: "Hello world this is a wide cinematic frame" }],
  };
  const viralSb = { ...baseSb, subtitleStyle: "viral-pop" };

  const baseAss = buildAssSubtitles(baseSb, timing);
  const viralAss = buildAssSubtitles(viralSb, timing);

  assert.ok(baseAss.includes("PlayResX: 1920"));
  assert.ok(baseAss.includes("PlayResY: 1080"));
  assert.ok(viralAss.includes("PlayResX: 1920"));
  assert.ok(viralAss.includes("PlayResY: 1080"));

  const baseStyle = parseAssStyle(baseAss);
  const viralStyle = parseAssStyle(viralAss);

  assert.equal(baseStyle.fontSize, Math.round(1080 * 0.056));
  assert.equal(viralStyle.fontSize, Math.round(1080 * 0.072));
  assert.ok(baseStyle.fontSize <= 85, `Expected default fontSize <= 85, got ${baseStyle.fontSize}`);
  assert.ok(viralStyle.fontSize <= 85, `Expected viral-pop fontSize <= 85, got ${viralStyle.fontSize}`);
  assert.equal(baseStyle.marginV, Math.round(1080 * 0.065));
  assert.equal(viralStyle.marginV, Math.round(1080 * 0.065));
  assert.equal(baseStyle.marginL, baseStyle.marginR);
  assert.equal(viralStyle.outline, 8);
});

test("buildAssSubtitles 1280x720 landscape scales proportionally", () => {
  const timing = { chunks: [{ key: "s1", shotId: "s1", start: 0, end: 3, words: [] }] };
  const sb = {
    meta: { width: 1280, height: 720, title: "HD Test" },
    subtitleStyle: "viral-pop",
    shots: [{ id: "s1", key: "s1", t: "Compact HD landscape caption" }],
  };

  const ass = buildAssSubtitles(sb, timing);
  assert.ok(ass.includes("PlayResX: 1280"));
  assert.ok(ass.includes("PlayResY: 720"));

  const style = parseAssStyle(ass);
  assert.equal(style.fontSize, Math.round(720 * 0.072));
  assert.ok(style.fontSize <= 85);
  assert.equal(style.marginV, Math.round(720 * 0.065));
});

test("buildAssSubtitles portrait 1080x1920 remains identical", () => {
  const timing = { chunks: [{ key: "s1", shotId: "s1", start: 0, end: 3, words: [] }] };
  const baseSb = {
    meta: { width: 1080, height: 1920, title: "Portrait Test" },
    shots: [{ id: "s1", key: "s1", t: "Hello portrait world" }],
  };
  const viralSb = { ...baseSb, subtitleStyle: "viral-pop" };

  const baseStyle = parseAssStyle(buildAssSubtitles(baseSb, timing));
  const viralStyle = parseAssStyle(buildAssSubtitles(viralSb, timing));

  assert.equal(baseStyle.fontSize, Math.round(1080 * 0.066));
  assert.equal(baseStyle.outline, 6);
  assert.equal(baseStyle.marginL, 96);
  assert.equal(baseStyle.marginR, 176);
  assert.equal(baseStyle.marginV, Math.round(1920 * 0.235));

  assert.equal(viralStyle.fontSize, Math.round(1080 * 0.08));
  assert.equal(viralStyle.outline, 8);
  assert.equal(viralStyle.marginL, 96);
  assert.equal(viralStyle.marginR, 176);
  assert.equal(viralStyle.marginV, Math.round(1920 * 0.235));
});

test("buildCaptionCues viral-pop supports wider maxChars=24 in landscape only", () => {
  const chunk = { start: 0, end: 3, words: [] };
  // Two words totaling 21 chars: fits in 24 (landscape), splits in 16 (portrait).
  const text = "extraordinary journey";

  const portraitCues = buildCaptionCues(text, chunk, {
    lang: "en",
    subtitleStyle: "viral-pop",
    maxWords: 2,
    maxChars: 24,
  });
  const landscapeCues = buildCaptionCues(text, chunk, {
    lang: "en",
    subtitleStyle: "viral-pop",
    maxWords: 2,
    maxChars: 24,
    isLandscape: true,
  });

  assert.equal(portraitCues.length, 2);
  assert.equal(landscapeCues.length, 1);
  assert.equal(landscapeCues[0].text, text);
});

test("createSubtitleRenderer toggles le-landscape safely on mock DOM and injects CSS", () => {
  const timing = { chunks: [{ key: "s1", shotId: "s1", start: 0, end: 2, words: [] }] };
  const baseSb = { shots: [{ id: "s1", key: "s1", t: "Test caption" }] };

  const { doc, container } = createMockDom();
  createSubtitleRenderer(container, baseSb, timing, { width: 1920, height: 1080 });
  assert.equal(container.classList.contains("le-captions"), true);
  assert.equal(container.classList.contains("le-landscape"), true);

  const styleEl = doc.getElementById("lightengine-subtitles-style");
  assert.ok(styleEl, "subtitle style tag should be injected");
  assert.ok(styleEl.textContent.includes(".le-landscape .le-captions"));
  assert.ok(styleEl.textContent.includes(".le-landscape .le-captions.viral-pop"));
  assert.ok(styleEl.textContent.includes("bottom: 6.5%"));
  assert.ok(styleEl.textContent.includes("max-width: 82%"));
  assert.ok(styleEl.textContent.includes("font-size: 62px"));
  assert.ok(styleEl.textContent.includes("font-size: 72px"));

  // Portrait removes le-landscape class.
  createSubtitleRenderer(container, baseSb, timing, { width: 1080, height: 1920 });
  assert.equal(container.classList.contains("le-landscape"), false);

  // Storyboard meta dimensions also trigger landscape mode.
  createSubtitleRenderer(container, { ...baseSb, meta: { width: 1280, height: 720 } }, timing);
  assert.equal(container.classList.contains("le-landscape"), true);

  // Container without classList does not throw.
  const noClassList = createMockDom({ withClassList: false });
  assert.doesNotThrow(() => {
    createSubtitleRenderer(noClassList.container, baseSb, timing, { width: 1920, height: 1080 });
  });
});
