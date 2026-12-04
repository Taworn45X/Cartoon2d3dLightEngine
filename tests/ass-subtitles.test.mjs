import test from "node:test";
import assert from "node:assert/strict";
import { buildAssSubtitles, formatAssAccentLine } from "../core/render/ass-subtitles.mjs";

test("formatAssAccentLine highlights [accent] words in gold ASS tags", () => {
  const out = formatAssAccentLine("สวัสดี [ทดสอบ] ภาษาไทย");
  assert.ok(out.includes("{\\c&H003FD2FF&\\b1}ทดสอบ{\\c&H00FFFFFF&\\b1}"));
  assert.ok(!out.includes("["));
});

test("buildAssSubtitles emits Kanit style in 9:16 safe lane and Dialogue lines", () => {
  const sb = {
    meta: { title: "Demo", fps: 30, width: 1080, height: 1920 },
    shots: [
      { id: "s1", key: "b1", t: "ประโยค [แรก]" },
      { id: "s2", key: "b2", t: "ประโยคที่สอง" },
    ],
  };
  const tm = {
    duration: 6.0,
    chunks: [
      { key: "b1", shotId: "s1", start: 0.4, end: 2.5 },
      { key: "b2", shotId: "s2", start: 3.1, end: 5.2 },
    ],
  };
  const ass = buildAssSubtitles(sb, tm);
  assert.ok(ass.includes("PlayResX: 1080"));
  assert.ok(ass.includes("PlayResY: 1920"));
  assert.ok(ass.includes("Style: Default,Kanit,"));
  assert.ok(ass.includes("Dialogue: 0,0:00:00.40,0:00:02.50,Default,,0,0,0,,ประโยค {\\c&H003FD2FF&\\b1}แรก{\\c&H00FFFFFF&\\b1}"));
  assert.ok(ass.includes("Dialogue: 0,0:00:03.10,0:00:05.20,Default,,0,0,0,,ประโยคที่สอง"));
});

test("2D ASS captions split long Thai narration at timed word boundaries", () => {
  const storyboard = { shots: [{ id: "s1", key: "b1", t: "[มินท์]เห็นกล่องของขวัญวางอยู่บนโต๊ะ แล้วเดินมาหยิบไปให้เพื่อน" }] };
  const timing = { chunks: [{ key: "b1", start: 1, end: 6, words: [
    { w: "มินท์", s: 1, e: 1.2 }, { w: "เห็น", s: 1.2, e: 1.4 },
    { w: "กล่อง", s: 1.4, e: 1.6 }, { w: "ของขวัญ", s: 1.8, e: 2.2 },
  ] }] };
  const events = buildAssSubtitles(storyboard, timing).split("\n").filter((line) => line.startsWith("Dialogue:"));
  assert.ok(events.length >= 4);
  assert.match(events[0], /0:00:01\.00,0:00:01\.80/);
  assert.match(events[0], /\{\\c&H003FD2FF&\\b1\}มินท์\{\\c&H00FFFFFF&\\b1\}เห็นกล่อง$/);
});
