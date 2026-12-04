import fs from "node:fs";
import { buildAssSubtitles } from "../../core/render/ass-subtitles.mjs";
import { buildShotWindows } from "../../core/render/shot-timeline.mjs";

const storyboard = JSON.parse(fs.readFileSync(new URL("storyboard.json", import.meta.url)));
const timing = JSON.parse(fs.readFileSync(new URL("timing.json", import.meta.url)));
const [drop, search, reveal, smile] = buildShotWindows(storyboard, timing);
const events = [];

function clock(time) {
  // ASS stores centiseconds. Start on the first video frame at or after each edit.
  const fps = storyboard.meta.fps;
  const frame = Math.ceil(time * fps - 1e-8);
  const centiseconds = Math.floor((frame * 100) / fps);
  const wholeSeconds = Math.floor(centiseconds / 100);
  const seconds = String(wholeSeconds % 60).padStart(2, "0");
  const minutes = String(Math.floor(wholeSeconds / 60) % 60).padStart(2, "0");
  const fraction = String(centiseconds % 100).padStart(2, "0");
  return Math.floor(wholeSeconds / 3600) + ":" + minutes + ":" + seconds + "." + fraction;
}

function color(rgb) {
  return "&H" + rgb.match(/../g).reverse().join("") + "&";
}

function draw(path, fill, start, end, location, layer, scale = 100, outline = 0) {
  const overrides = [
    "\\an7",
    location,
    "\\p1",
    "\\shad0",
    "\\c" + color(fill),
    "\\3c" + color("1e2430"),
    "\\fscx" + scale,
    "\\fscy" + scale,
    "\\bord" + outline,
  ].join("");
  events.push(["Dialogue: " + layer, clock(start), clock(end), "Default", "", 0, 0, 0, "", "{" + overrides + "}" + path].join(","));
}

const eraser = [
  ["m 0 8 l 62 0 l 77 19 l 15 27", "df747a", 4],
  ["m 24 5 l 43 2 l 57 22 l 39 24", "faeee4", 0],
  ["m 0 8 l 15 27 l 15 36 l 0 18", "bf565d", 2],
  ["m 15 27 l 77 19 l 77 28 l 15 36", "c96368", 2],
];

function drawEraser(start, end, location) {
  eraser.forEach(([path, fill, outline], index) => {
    draw(path, fill, start, end, location, 8 + index, 100, outline);
  });
}

const impact = drop.windowStart + 0.72;
drawEraser(drop.windowStart, impact - 0.35, "\\pos(836,940)");
drawEraser(impact - 0.35, impact, "\\move(836,940,853,1080)");
drawEraser(impact, impact + 0.13, "\\move(853,1080,839,1064)");
drawEraser(impact + 0.13, impact + 0.27, "\\move(839,1064,826,1081)");
drawEraser(impact + 0.27, search.windowEnd, "\\pos(826,1081)");
drawEraser(smile.windowStart, smile.windowEnd, "\\pos(826,1081)");

draw("m 0 10 l 11 13 l 0 14 m 95 2 l 89 15 l 87 14 m 115 25 l 100 28 l 103 31", "d9534f", impact, impact + 0.22, "\\pos(814,1074)", 13, 100, 3);

const pencil = [
  ["m 0 162 l 32 27 l 50 31 l 17 166", "efb548", 4],
  ["m 7 163 l 39 29 l 43 30 l 11 164", "fff0a6", 0],
  ["m 0 162 l 17 166 l 3 184", "f2d3a7", 3],
  ["m 2 176 l 8 177 l 3 184", "1e2430", 1],
  ["m 32 27 l 35 15 l 53 19 l 50 31", "e5e6e1", 3],
  ["m 35 15 l 37 6 b 40 0 51 2 56 6 l 53 19", "df747a", 3],
];

function drawPencil(shot, x, y, scale, earX, earY) {
  pencil.forEach(([path, fill, outline], index) => {
    draw(path, fill, shot.windowStart, shot.windowEnd, "\\pos(" + x + "," + y + ")", 10 + index, scale, outline);
  });
  const ear = "\\pos(" + earX + "," + earY + ")";
  draw("m 0 7 b 4 0 16 0 19 13 b 22 27 14 36 4 33", "faf6ee", shot.windowStart, shot.windowEnd, ear, 17, scale, 4);
  draw("m 8 11 b 12 9 14 13 13 20 l 10 24 b 12 20 13 12 8 11", "1e2430", shot.windowStart, shot.windowEnd, ear, 18, scale, 0);
}

drawPencil(reveal, 621, 449, 100, 637, 531);
drawPencil(smile, 350, 651, 60, 360, 705);

const revealFlash = reveal.windowStart + 0.14;
draw("m 0 3 l 13 16 l 11 19 m 43 0 l 45 15 l 41 16 m 72 25 l 58 29 l 58 25", "d9534f", revealFlash, revealFlash + 0.62, "\\pos(681,428)", 19, 100, 3);

const captions = buildAssSubtitles(storyboard, timing);
fs.writeFileSync(new URL("sol-pencil-sketch-composite.ass", import.meta.url), captions + events.join("\n") + "\n");
