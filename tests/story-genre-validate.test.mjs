import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { validateStoryboard } from "../core/qa/validate.mjs";

function makeSafeSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920"><rect width="1080" height="1920" fill="#101828"/><circle cx="540" cy="960" r="180" fill="#38bdf8"/></svg>`;
}

function makeBaseStoryboard(shotOverrides = {}, metaOverrides = {}) {
  return {
    meta: { title: "Story Genre Test", fps: 30, width: 1080, height: 1920, ...metaOverrides },
    style: "2din3dland",
    mood: "tense",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "กล้องวงจรปิดจับภาพหน้าประตูร้าน",
        scene: "corridor",
        ...shotOverrides,
      },
    ],
  };
}

function withTempSvgProject(fn) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lightengine-story-genre-"));
  const svgDir = path.join(tmpDir, "assets", "svg");
  fs.mkdirSync(svgDir, { recursive: true });
  fs.writeFileSync(path.join(svgDir, "handprint.svg"), makeSafeSvg(), "utf8");
  fs.writeFileSync(
    path.join(svgDir, "bad.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script></svg>`,
    "utf8",
  );
  try {
    return fn(tmpDir);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test("validateStoryboard accepts valid screenMode strings and objects", () => {
  for (const mode of ["none", "cctv", "frost", "flashlight"]) {
    const res = validateStoryboard(makeBaseStoryboard({ screenMode: mode }));
    assert.equal(res.errors.length, 0, `screenMode "${mode}" errors: ${res.errors.join("; ")}`);
  }

  const objCctv = validateStoryboard(
    makeBaseStoryboard({
      screenMode: {
        mode: "cctv",
        camLabel: "CAM 3 - ประตูหน้าร้าน",
        timestamp: "02:14:09",
        peopleCount: 1,
      },
    }),
  );
  assert.equal(objCctv.errors.length, 0, `cctv object errors: ${objCctv.errors.join("; ")}`);

  const objFrost = validateStoryboard(
    makeBaseStoryboard({
      screenMode: { mode: "frost", tempLabel: "-18°C" },
    }),
  );
  assert.equal(objFrost.errors.length, 0, `frost object errors: ${objFrost.errors.join("; ")}`);

  const objFlashlight = validateStoryboard(
    makeBaseStoryboard({
      screenMode: { mode: "flashlight", beamTarget: [0.42, 0.58] },
    }),
  );
  assert.equal(objFlashlight.errors.length, 0, `flashlight object errors: ${objFlashlight.errors.join("; ")}`);
});

test("validateStoryboard rejects invalid screenMode specs", () => {
  const badStr = validateStoryboard(makeBaseStoryboard({ screenMode: "cctvv" }));
  assert.ok(badStr.errors.some((e) => e.includes("screenMode") && e.includes("cctv")));

  const badType = validateStoryboard(makeBaseStoryboard({ screenMode: 42 }));
  assert.ok(badType.errors.some((e) => e.includes("screenMode")));

  const badObjMode = validateStoryboard(makeBaseStoryboard({ screenMode: { mode: "thermal" } }));
  assert.ok(badObjMode.errors.some((e) => e.includes("screenMode.mode")));

  const badObjFields = validateStoryboard(
    makeBaseStoryboard({
      screenMode: {
        mode: "cctv",
        camLabel: "",
        timestamp: 123,
        tempLabel: "   ",
        peopleCount: -1,
        beamTarget: [0.5],
      },
    }),
  );
  assert.ok(badObjFields.errors.some((e) => e.includes("screenMode.camLabel")));
  assert.ok(badObjFields.errors.some((e) => e.includes("screenMode.timestamp")));
  assert.ok(badObjFields.errors.some((e) => e.includes("screenMode.tempLabel")));
  assert.ok(badObjFields.errors.some((e) => e.includes("screenMode.peopleCount")));
  assert.ok(badObjFields.errors.some((e) => e.includes("screenMode.beamTarget")));
});

test("validateStoryboard accepts valid insertSvg, insertMotion, and insertSfxText", () => {
  withTempSvgProject((projectDir) => {
    for (const motion of ["zoom-in", "zoom-out", "pan-left", "pan-right", "static"]) {
      const res = validateStoryboard(
        makeBaseStoryboard({
          insertSvg: "assets/svg/handprint.svg",
          insertMotion: motion,
          insertSfxText: [
            { text: "ก๊อก ก๊อก", x: 60, y: 30, at: 0.25, color: "#ffd23f" },
            { text: "ติ๊ดดด" },
          ],
        }),
        { projectDir },
      );
      assert.equal(res.errors.length, 0, `motion "${motion}" errors: ${res.errors.join("; ")}`);
    }
  });
});

test("validateStoryboard rejects invalid insertSvg, insertMotion, and insertSfxText", () => {
  withTempSvgProject((projectDir) => {
    const badPath = validateStoryboard(
      makeBaseStoryboard({ insertSvg: "../outside.svg" }),
      { projectDir },
    );
    assert.ok(badPath.errors.some((e) => e.includes("insertSvg")));

    const badSvgFile = validateStoryboard(
      makeBaseStoryboard({ insertSvg: "assets/svg/bad.svg" }),
      { projectDir },
    );
    assert.ok(badSvgFile.errors.some((e) => e.includes("insertSvg")));

    const badMotion = validateStoryboard(
      makeBaseStoryboard({
        insertSvg: "assets/svg/handprint.svg",
        insertMotion: "zoom-inn",
      }),
      { projectDir },
    );
    assert.ok(badMotion.errors.some((e) => e.includes("insertMotion") && e.includes("zoom-in")));

    const badSfxType = validateStoryboard(
      makeBaseStoryboard({ insertSfxText: "ก๊อก" }),
      { projectDir },
    );
    assert.ok(badSfxType.errors.some((e) => e.includes("insertSfxText")));

    const badSfxItems = validateStoryboard(
      makeBaseStoryboard({
        insertSfxText: [
          "not-an-object",
          { text: "", x: 120, y: -5, at: 1.5, color: "" },
        ],
      }),
      { projectDir },
    );
    assert.ok(badSfxItems.errors.some((e) => e.includes("insertSfxText[0]")));
    assert.ok(badSfxItems.errors.some((e) => e.includes("insertSfxText[1].text")));
    assert.ok(badSfxItems.errors.some((e) => e.includes("insertSfxText[1].x")));
    assert.ok(badSfxItems.errors.some((e) => e.includes("insertSfxText[1].y")));
    assert.ok(badSfxItems.errors.some((e) => e.includes("insertSfxText[1].at")));
    assert.ok(badSfxItems.errors.some((e) => e.includes("insertSfxText[1].color")));
  });
});
