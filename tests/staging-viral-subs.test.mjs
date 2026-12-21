import test from "node:test";
import assert from "node:assert/strict";

import {
  VALID_STAGING_PRESETS,
  expandShotStaging,
} from "../core/spatial/staging.mjs";
import { buildCaptionCues } from "../core/render/subtitles.mjs";
import { buildAssSubtitles } from "../core/render/ass-subtitles.mjs";
import { evaluateExplainerOverlayState } from "../core/render/explainer-overlay.mjs";

test("VALID_STAGING_PRESETS includes campfire_circle, ots_dialogue, foreground_stalk", () => {
  assert.ok(VALID_STAGING_PRESETS.includes("campfire_circle"));
  assert.ok(VALID_STAGING_PRESETS.includes("ots_dialogue"));
  assert.ok(VALID_STAGING_PRESETS.includes("foreground_stalk"));
});

test("ots_dialogue creates deep Z separation >= 1.2m with auto OTS camera and beat flip", () => {
  const res = expandShotStaging({
    staging: "ots_dialogue",
    actors: [{ id: "a0" }, { id: "a1" }],
  });
  assert.equal(res.applied, true);
  assert.ok(Math.abs(res.actors[0].z - res.actors[1].z) >= 1.2);
  assert.equal(res.actors[0].facing, "back-3q");
  assert.equal(res.actors[1].facing, "three-quarter-left");
  assert.equal(res.camera, "ots-foreground-left");
  assert.ok(Array.isArray(res.cameraBeats));
  assert.ok(res.cameraBeats.some((b) => Math.abs(b.at - 0.55) < 1e-6));
});

test("campfire_circle places semicircle with deep Z separation >= 1.2m and inward facing", () => {
  const res = expandShotStaging({
    staging: "campfire_circle",
    actors: [{ id: "a0" }, { id: "a1" }, { id: "a2" }],
  });
  assert.equal(res.applied, true);
  assert.equal(res.actors[0].x, -1.15);
  assert.equal(res.actors[0].z, 1.55);
  assert.equal(res.actors[1].x, 1.15);
  assert.equal(res.actors[1].z, 0.25);
  assert.equal(res.actors[2].x, 0);
  assert.equal(res.actors[2].z, -0.95);
  assert.ok(Math.abs(res.actors[0].z - res.actors[1].z) >= 1.2);
  assert.equal(res.actors[0].facing, "three-quarter-right");
  assert.equal(res.actors[1].facing, "three-quarter-left");
  assert.equal(res.actors[2].facing, "front");
});

test("foreground_stalk places actor 0 foreground and actor 1 background with low-angle-hero", () => {
  const res = expandShotStaging({
    staging: "foreground_stalk",
    actors: [{ id: "a0" }, { id: "a1" }],
  });
  assert.equal(res.applied, true);
  assert.equal(res.actors[0].z, 2.05);
  assert.equal(res.actors[0].facing, "back-3q");
  assert.equal(res.actors[1].z, -1.1);
  assert.equal(res.camera, "low-angle-hero");
});

test("dialogue, argue, confront in 2din3dland enforce Z separation >= 0.65m", () => {
  for (const staging of ["dialogue", "argue", "confront"]) {
    const res = expandShotStaging(
      { staging, actors: [{ id: "a0" }, { id: "a1" }] },
      { style: "2din3dland" }
    );
    const zSep = Math.abs(res.actors[0].z - res.actors[1].z);
    assert.ok(zSep >= 0.65, `${staging} expected Z sep >= 0.65, got ${zSep}`);
  }
});

test("buildCaptionCues viral-pop enforces <= 3 words and <= 16 chars per cue", () => {
  const chunk = { start: 0, end: 4, words: [] };
  const text = "Wait a second [stop!] right now because this story is getting really wild tonight";
  const cues = buildCaptionCues(text, chunk, { lang: "en", subtitleStyle: "viral-pop" });
  assert.ok(cues.length >= 4);
  for (const cue of cues) {
    assert.ok(cue.words.length <= 3, `Expected <= 3 words, got ${cue.words.length}: "${cue.text}"`);
    assert.ok([...cue.text].length <= 16, `Expected <= 16 chars, got ${[...cue.text].length}: "${cue.text}"`);
  }
});

test("buildCaptionCues viral-pop hard-caps explicit maxWords at 3", () => {
  const chunk = { start: 0, end: 4, words: [] };
  const cues = buildCaptionCues("one two three four five six", chunk, {
    lang: "en",
    subtitleStyle: "viral-pop",
    maxWords: 6,
  });
  for (const cue of cues) {
    assert.ok(cue.words.length <= 3);
  }
});

test("buildAssSubtitles uses larger font size and outline=8 in viral-pop mode", () => {
  const timing = { chunks: [{ key: "s1", shotId: "s1", start: 0, end: 3, words: [] }] };
  const baseSb = {
    meta: { width: 1080, height: 1920, title: "Test" },
    shots: [{ id: "s1", key: "s1", t: "Hello world this is a test line" }],
  };
  const viralSb = { ...baseSb, subtitleStyle: "viral-pop" };

  const baseAss = buildAssSubtitles(baseSb, timing);
  const viralAss = buildAssSubtitles(viralSb, timing);

  const baseStyle = baseAss.split("\n").find((l) => l.startsWith("Style: Default,"));
  const viralStyle = viralAss.split("\n").find((l) => l.startsWith("Style: Default,"));
  const baseFont = Number(baseStyle.split(",")[2]);
  const viralFont = Number(viralStyle.split(",")[2]);
  const viralOutline = Number(viralStyle.split(",")[16]);

  assert.ok(viralFont > baseFont, `Expected viral font (${viralFont}) > base font (${baseFont})`);
  assert.equal(viralFont, Math.round(1080 * 0.08));
  assert.equal(viralOutline, 8);
});

test("narrativeMode: story and hudMode: clean suppress white/cream HUD cards unless forceShow", () => {
  const shot = {
    id: "s1",
    statCard: { title: "Stats", value: "99%", label: "Test" },
    rankCard: { title: "Top", rank: "#1", label: "Top" },
    stampGrid: { items: [{ label: "A" }] },
    compareCard: { leftLabel: "A", rightLabel: "B", ratio: 0.5 },
    meters: [{ label: "HP", value: 0.8 }],
    factToast: { text: "Fun fact" },
    contextHud: { title: "Day 1", time: "08:00" },
    povFrame: "window_home",
    svgOverlays: [{ id: "ov1", svg: "test.svg" }],
  };

  const baselineState = evaluateExplainerOverlayState(shot, 0.5, {});
  assert.ok(baselineState.statCard !== null);
  assert.ok(baselineState.compareCard !== null);
  assert.ok(baselineState.metersCard !== null);

  const storyState = evaluateExplainerOverlayState(shot, 0.5, { narrativeMode: "story" });
  assert.equal(storyState.statCard, null);
  assert.equal(storyState.rankCard, null);
  assert.equal(storyState.stampGrid, null);
  assert.equal(storyState.compareCard, null);
  assert.equal(storyState.metersCard, null);
  assert.equal(storyState.meters.length, 0);
  assert.equal(storyState.factToast, null);
  assert.equal(storyState.contextHud, null);
  assert.ok(storyState.povFrame !== null);
  assert.ok(storyState.svgOverlays.length === 1);

  const forcedShot = {
    ...shot,
    statCard: { title: "Forced", value: "100%", label: "Forced", forceShow: true },
  };
  const cleanState = evaluateExplainerOverlayState(forcedShot, 0.5, { hudMode: "clean" });
  assert.ok(cleanState.statCard !== null);
  assert.equal(cleanState.rankCard, null);
  assert.equal(cleanState.compareCard, null);
  assert.equal(cleanState.metersCard, null);
});
