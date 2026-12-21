import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SVG_MAX_BYTES,
  SVG_MAX_NODES,
  resolveProjectSvgPath,
  parseViewBox,
  validateSvgXml,
  validateSvgFile,
} from "../core/qa/svg-guard.mjs";
import { validateStoryboard, sanitizeStoryboard } from "../core/qa/validate.mjs";
import {
  SAFE_SVG_OVERLAY_BOUNDS,
  VALID_SVG_OVERLAY_SLOTS,
  VALID_SVG_OVERLAY_MOTIONS,
  evaluateStoryHudState,
  mountStoryHud,
  seekStoryHud,
  collectStoryHudBounds,
} from "../core/render/story-hud.mjs";
import {
  evaluateExplainerOverlayState,
  createExplainerOverlay,
} from "../core/render/explainer-overlay.mjs";
import {
  resolveSvgPropUrl,
  parseSvgMetrics,
  computeSvgWorldDimensions,
  resolveSvgBillboardMode,
  buildSvgPropBillboard,
  updateSvgBillboardFacing,
  preloadSvgPropResolved,
  clearSvgPropCache,
} from "../styles/2din3dland/svgPropBillboard.js";
import { evaluatePropWindowScale as evalWindow2d3d } from "../styles/2din3dland/engine.js";
import { evaluatePropWindowScale as evalWindow3d } from "../styles/3d-diorama/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function makeSafeSvg(inner = `<rect x="10" y="10" width="340" height="620" rx="16" fill="#1e293b" stroke="#241726" stroke-width="4"/><text x="180" y="320" font-family="Noto Sans Thai, Kanit, sans-serif" font-size="24" fill="#ffffff">สวัสดี</text>`, viewBox = "0 0 360 640") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${inner}</svg>`;
}

function makeBaseStoryboard(overrides = {}) {
  return {
    meta: { title: "SVG HUD & Props Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบ SVG",
        scene: "living_room",
      },
    ],
    ...overrides,
  };
}

function assertInsideSvgSafeBounds(bounds, label) {
  assert.ok(bounds, `${label}: expected bounds`);
  assert.ok(bounds.x >= SAFE_SVG_OVERLAY_BOUNDS.xMin, `${label}: x (${bounds.x}) < ${SAFE_SVG_OVERLAY_BOUNDS.xMin}`);
  assert.ok(bounds.x + bounds.w <= SAFE_SVG_OVERLAY_BOUNDS.xMax, `${label}: x+w (${bounds.x + bounds.w}) > ${SAFE_SVG_OVERLAY_BOUNDS.xMax}`);
  assert.ok(bounds.y >= SAFE_SVG_OVERLAY_BOUNDS.yMin, `${label}: y (${bounds.y}) < ${SAFE_SVG_OVERLAY_BOUNDS.yMin}`);
  assert.ok(bounds.y + bounds.h <= SAFE_SVG_OVERLAY_BOUNDS.yMax, `${label}: y+h (${bounds.y + bounds.h}) > ${SAFE_SVG_OVERLAY_BOUNDS.yMax}`);
}

function makeMockDocument() {
  const createEl = (tag) => {
    const attrs = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      id: "",
      className: "",
      textContent: "",
      innerHTML: "",
      style: {},
      dataset: {},
      children,
      firstChild: null,
      ownerDocument: null,
      classList: {
        add(...cls) {
          const cur = new Set(el.className.split(/\s+/).filter(Boolean));
          cls.forEach((c) => cur.add(c));
          el.className = [...cur].join(" ");
        },
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === "id") el.id = String(v);
        if (k === "class") el.className = String(v);
      },
      getAttribute(k) {
        return attrs.get(k) ?? null;
      },
      appendChild(child) {
        children.push(child);
        el.firstChild = children[0] || null;
        return child;
      },
      append(...nodes) {
        nodes.forEach((n) => el.appendChild(n));
      },
      insertBefore(child, ref) {
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, child);
        else children.unshift(child);
        el.firstChild = children[0] || null;
        return child;
      },
      getBoundingClientRect() {
        if (el.style.display === "none") return { left: 0, top: 0, width: 0, height: 0 };
        const x = parseFloat(el.style.left) || 0;
        const y = parseFloat(el.style.top) || 0;
        const w = parseFloat(el.style.width) || el.offsetWidth || 100;
        const h = parseFloat(el.style.height) || el.offsetHeight || 100;
        return { left: x, top: y, width: w, height: h };
      },
      querySelectorAll(sel) {
        const res = [];
        const walk = (n) => {
          for (const c of n.children || []) {
            if (sel.startsWith(".") && (c.className || "").split(/\s+/).includes(sel.slice(1))) {
              res.push(c);
            }
            walk(c);
          }
        };
        walk(el);
        return res;
      },
    };
    return el;
  };
  const head = createEl("head");
  const body = createEl("body");
  const doc = {
    head,
    body,
    defaultView: { location: { search: "" } },
    createElement(tag) {
      const el = createEl(tag);
      el.ownerDocument = doc;
      return el;
    },
    createElementNS(_ns, tag) {
      const el = createEl(tag);
      el.ownerDocument = doc;
      return el;
    },
    getElementById(id) {
      const search = (node) => {
        if (node.id === id) return node;
        for (const c of node.children || []) {
          const hit = search(c);
          if (hit) return hit;
        }
        return null;
      };
      return search(head) || search(body);
    },
  };
  return doc;
}

function makeMockThree() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x; this.y = y; this.z = z;
    }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Group {
    constructor() {
      this.name = "";
      this.children = [];
      this.parent = null;
      this.visible = true;
      this.position = new Vector3();
      this.rotation = new Vector3();
      this.scale = new Vector3(1, 1, 1);
      this.userData = {};
    }
    add(...items) {
      for (const it of items) {
        it.parent = this;
        this.children.push(it);
      }
    }
    getWorldPosition(target) {
      const px = this.parent?.position?.x || 0;
      const py = this.parent?.position?.y || 0;
      const pz = this.parent?.position?.z || 0;
      return target.set(this.position.x + px, this.position.y + py, this.position.z + pz);
    }
  }
  class Mesh extends Group {
    constructor(geometry, material) {
      super();
      this.isMesh = true;
      this.geometry = geometry;
      this.material = material;
      this.layers = { mask: 0, set(l) { this.mask = 1 << l; } };
    }
  }
  class PlaneGeometry {
    constructor(w, h) { this.w = w; this.h = h; this.translated = [0, 0, 0]; }
    translate(x, y, z) { this.translated = [x, y, z]; }
  }
  class BoxGeometry {
    constructor(w, h, d) { this.w = w; this.h = h; this.d = d; }
  }
  class CanvasTexture {
    constructor(image) { this.image = image; this.needsUpdate = false; }
  }
  class MeshStandardMaterial {
    constructor(opts) { Object.assign(this, opts); }
  }
  return {
    Vector3,
    Group,
    Mesh,
    PlaneGeometry,
    BoxGeometry,
    CanvasTexture,
    MeshStandardMaterial,
    SRGBColorSpace: "srgb",
    LinearFilter: 1006,
    DoubleSide: 2,
  };
}

// ---------------------------------------------------------------------------
// 1. SVG Guardrails & Sanitizer
// ---------------------------------------------------------------------------

test("resolveProjectSvgPath enforces relative project-scoped .svg paths", () => {
  const root = path.join(os.tmpdir(), "proj-svg-test");
  assert.equal(resolveProjectSvgPath("assets/svg/phone.svg", root).ok, true);
  assert.equal(resolveProjectSvgPath("../secret.svg", root).ok, false);
  assert.equal(resolveProjectSvgPath("assets/../../secret.svg", root).ok, false);
  assert.equal(resolveProjectSvgPath("/etc/passwd.svg", root).ok, false);
  assert.equal(resolveProjectSvgPath("C:\\temp\\a.svg", root).ok, false);
  assert.equal(resolveProjectSvgPath("https://evil.com/a.svg", root).ok, false);
  assert.equal(resolveProjectSvgPath("assets/svg/pic.png", root).ok, false);
});

test("validateSvgXml enforces viewBox, XML integrity, security sandbox, size/node budgets, and Thai font warning", () => {
  const valid = validateSvgXml(makeSafeSvg(), "test.svg");
  assert.equal(valid.ok, true, valid.errors.join("; "));
  assert.equal(valid.warnings.length, 0);
  assert.deepEqual(valid.viewBox, { x: 0, y: 0, width: 360, height: 640 });
  assert.equal(valid.nodeCount, 2);

  // Missing viewBox
  const noVb = validateSvgXml(`<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>`, "no-vb.svg");
  assert.equal(noVb.ok, false);
  assert.ok(noVb.errors.some((e) => e.includes("viewBox")));

  // Non-svg root & malformed XML
  assert.equal(validateSvgXml(`<html><body></body></html>`, "html").ok, false);
  assert.equal(validateSvgXml(`<svg viewBox="0 0 10 10"><rect></svg>`, "mismatch").ok, false);
  assert.equal(validateSvgXml(`<!DOCTYPE svg><svg viewBox="0 0 10 10"></svg>`, "doctype").ok, false);

  // Forbidden script, on*, foreignObject, http(s)://
  const withScript = validateSvgXml(makeSafeSvg(`<script>alert(1)</script>`), "script.svg");
  assert.equal(withScript.ok, false);
  assert.ok(withScript.errors.some((e) => e.includes("<script>")));

  const withOnload = validateSvgXml(makeSafeSvg(`<rect onload="alert(1)" width="10" height="10"/>`), "onload.svg");
  assert.equal(withOnload.ok, false);
  assert.ok(withOnload.errors.some((e) => e.includes("onload")));

  const withForeign = validateSvgXml(makeSafeSvg(`<foreignObject width="10" height="10"/>`), "fo.svg");
  assert.equal(withForeign.ok, false);
  assert.ok(withForeign.errors.some((e) => e.includes("foreignObject")));

  const withHttp = validateSvgXml(makeSafeSvg(`<image href="https://example.com/a.png" width="10" height="10"/>`), "http.svg");
  assert.equal(withHttp.ok, false);
  assert.ok(withHttp.errors.some((e) => e.includes("http(s)://")));

  const withStyleHttp = validateSvgXml(makeSafeSvg(`<style>.a{background:url(http://evil.com/x.png)}</style>`), "css.svg");
  assert.equal(withStyleHttp.ok, false);
  assert.ok(withStyleHttp.errors.some((e) => e.includes("http(s)://")));

  // Size > 64 KB
  const bigComment = "a".repeat(SVG_MAX_BYTES + 100);
  const tooBig = validateSvgXml(makeSafeSvg(`<!--${bigComment}--><rect width="10" height="10"/>`), "big.svg");
  assert.equal(tooBig.ok, false);
  assert.ok(tooBig.errors.some((e) => e.includes("64 KB")));

  // Node count budget: SVG_MAX_NODES ok, SVG_MAX_NODES + 1 rejected
  const rectsMax = Array.from({ length: SVG_MAX_NODES }, (_, i) => `<rect x="${i}" y="0" width="1" height="1"/>`).join("");
  assert.equal(validateSvgXml(makeSafeSvg(rectsMax), "max.svg").ok, true);
  const rectsOver = rectsMax + `<rect x="${SVG_MAX_NODES}" y="0" width="1" height="1"/>`;
  const overMax = validateSvgXml(makeSafeSvg(rectsOver), "over.svg");
  assert.equal(overMax.ok, false);
  assert.ok(overMax.errors.some((e) => e.includes(String(SVG_MAX_NODES + 1))));

  // Missing Noto Sans Thai warning when <text> is present
  const noThaiFont = validateSvgXml(makeSafeSvg(`<text x="10" y="20" font-family="Arial">สวัสดี</text>`), "font.svg");
  assert.equal(noThaiFont.ok, true);
  assert.ok(noThaiFont.warnings.some((w) => w.includes("[svg-thai-font]")));
});

test("All 4 starter SVG templates in custom-svg-hud-and-props.md pass svg-guard with 0 errors and 0 warnings", () => {
  const docPath = path.join(ENGINE_ROOT, "skills/lightengine-core/references/custom-svg-hud-and-props.md");
  const md = fs.readFileSync(docPath, "utf8");
  const blocks = [...md.matchAll(/```xml\r?\n([\s\S]*?)```/g)].map((m) => m[1]);
  assert.equal(blocks.length, 4, "Expected 4 starter XML SVG blocks in reference doc");
  blocks.forEach((svg, idx) => {
    const res = validateSvgXml(svg, `template-${idx + 1}`);
    assert.equal(res.ok, true, `Template ${idx + 1} errors: ${res.errors.join("; ")}`);
    assert.equal(res.warnings.length, 0, `Template ${idx + 1} warnings: ${res.warnings.join("; ")}`);
  });
});

// ---------------------------------------------------------------------------
// 2. validate.mjs Integration (svgOverlays[], props[].svg, P0 SFX, twist)
// ---------------------------------------------------------------------------

test("validateStoryboard validates svgOverlays[], props[].svg, new P0 SFX, twist, and emits collision/subtitle/font warnings", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-svg-val-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "assets", "svg"), { recursive: true });
  fs.writeFileSync(path.join(dir, "assets", "svg", "phone.svg"), makeSafeSvg(), "utf8");
  fs.writeFileSync(path.join(dir, "assets", "svg", "sign.svg"), makeSafeSvg(`<rect width="480" height="320" fill="#ffd23f" stroke="#241726" stroke-width="4"/><text x="240" y="160" font-family="Noto Sans Thai">ร้าน</text>`, "0 0 480 320"), "utf8");
  fs.writeFileSync(path.join(dir, "assets", "svg", "nofont.svg"), makeSafeSvg(`<text x="20" y="40">Hello</text>`), "utf8");
  fs.writeFileSync(path.join(dir, "assets", "svg", "bad.svg"), makeSafeSvg(`<script>alert(1)</script>`), "utf8");

  const validSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ลองเลื่อนจอดูคลิปนี้",
        scene: "living_room",
        twist: true,
        sfx: ["heart", "creak", "sting", "boom"],
        svgOverlays: [
          { id: "ph", svg: "assets/svg/phone.svg", slot: "phone-screen", motion: "slide-up", at: 0.1, duration: 0.85, scale: 1 },
        ],
        props: [
          { id: "shop_sign", svg: "assets/svg/sign.svg", x: 0, y: 1.5, z: -2.0, facing: "front", framed: true, showAt: 0.1, hideAt: 0.9 },
        ],
      },
    ],
  });
  const sbPath = path.join(dir, "storyboard.json");
  fs.writeFileSync(sbPath, JSON.stringify(validSb), "utf8");

  const okRes = validateStoryboard(sbPath, { engineRoot: ENGINE_ROOT });
  assert.equal(okRes.ok, true, `Errors: ${okRes.errors.join("; ")}`);
  assert.equal(okRes.warnings.length, 0, `Unexpected warnings: ${okRes.warnings.join("; ")}`);

  // Warnings: statCard collision, subtitle lane invasion, missing Thai font
  const warnSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "เตือนชน",
        scene: "living_room",
        statCard: { title: "ยอด", valueTo: 100, at: 0.1, duration: 0.8 },
        svgOverlays: [
          { svg: "assets/svg/nofont.svg", slot: "top-card", at: 0.2, duration: 0.6, y: 1220 },
        ],
      },
    ],
  });
  const warnRes = validateStoryboard(warnSb, { engineRoot: ENGINE_ROOT, projectDir: dir });
  assert.equal(warnRes.ok, true, `Errors: ${warnRes.errors.join("; ")}`);
  assert.ok(warnRes.warnings.some((w) => w.includes("[svg-hud-collision]")));
  assert.ok(warnRes.warnings.some((w) => w.includes("[svg-subtitle-overlap]")));
  assert.ok(warnRes.warnings.some((w) => w.includes("[svg-thai-font]")));

  // Errors: bad SVG, traversal, invalid slot/motion, non-boolean twist
  const badSb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ผิดพลาด",
        scene: "living_room",
        twist: "yes",
        svgOverlays: [
          { svg: "assets/svg/bad.svg", slot: "bad-slot", motion: "spin-wildly", at: 2 },
          { svg: "../outside.svg", slot: "center-insert" },
        ],
        props: [
          { id: "missing", svg: "assets/svg/missing.svg" },
        ],
      },
    ],
  });
  const badRes = validateStoryboard(badSb, { engineRoot: ENGINE_ROOT, projectDir: dir });
  assert.equal(badRes.ok, false);
  const joined = badRes.errors.join("\n");
  assert.ok(joined.includes("twist"));
  assert.ok(joined.includes("<script>"));
  assert.ok(joined.includes("slot"));
  assert.ok(joined.includes("motion"));
  assert.ok(joined.includes("path traversal"));
  assert.ok(joined.includes("not found"));

  // sanitizeStoryboard preserves props[].svg
  const { storyboard: sanitized } = sanitizeStoryboard(validSb, { engineRoot: ENGINE_ROOT });
  assert.equal(sanitized.shots[0].props[0].svg, "assets/svg/sign.svg");
});

// ---------------------------------------------------------------------------
// 3. Mode A — story-hud.mjs & explainer-overlay.mjs
// ---------------------------------------------------------------------------

test("evaluateStoryHudState and DOM mounting render all 4 svgOverlays slots and 5 motions inside 9:16 safe zone", () => {
  for (const slot of VALID_SVG_OVERLAY_SLOTS) {
    for (const motion of VALID_SVG_OVERLAY_MOTIONS) {
      const shot = {
        id: `s-${slot}-${motion}`,
        key: `k-${slot}-${motion}`,
        t: "ทดสอบ",
        svgOverlays: [
          { id: "ov1", svg: "assets/svg/sample.svg", slot, motion, at: 0.1, duration: 0.8, scale: 1.0, dimBg: slot === "center-insert" },
        ],
      };
      const before = evaluateStoryHudState(shot, 0.05);
      assert.equal(before.svgOverlays[0].visible, false);

      const mid = evaluateStoryHudState(shot, 0.5);
      assert.equal(mid.svgOverlays[0].visible, true);
      assert.equal(mid.svgOverlays[0].slot, slot);
      assert.equal(mid.svgOverlays[0].motion, motion);
      assertInsideSvgSafeBounds(mid.svgOverlays[0].bounds, `${slot}/${motion}`);

      const overlayState = evaluateExplainerOverlayState(shot, 0.5);
      assert.equal(overlayState.svgOverlays.length, 1);
      assertInsideSvgSafeBounds(overlayState.svgOverlays[0].bounds, `overlay:${slot}/${motion}`);
    }
  }

  // Float motion produces deterministic non-zero vertical offset
  const floatA = evaluateStoryHudState(
    { svgOverlays: [{ svg: "assets/svg/a.svg", slot: "pip-top-right", motion: "float" }] },
    0.125
  ).svgOverlays[0];
  assert.ok(Math.abs(floatA.translateY) > 1);

  // DOM mounting: phone-screen bezel + center-insert dimBg + seek + bounds collection
  const doc = makeMockDocument();
  const container = doc.createElement("div");
  container.id = "explainer-overlay";
  doc.body.appendChild(container);

  const sb = makeBaseStoryboard({
    shots: [
      {
        id: "s1",
        key: "k1",
        t: "ทดสอบ",
        scene: "living_room",
        svgOverlays: [
          { id: "ph", svg: "assets/svg/phone.svg", slot: "phone-screen", motion: "slide-up", at: 0.1, duration: 0.8 },
          { id: "ins", svg: "assets/svg/chart.svg", slot: "center-insert", motion: "zoom-in", dimBg: true, at: 0.2, duration: 0.7 },
        ],
      },
    ],
  });

  const overlay = createExplainerOverlay(container, sb, { projectDir: "http://127.0.0.1:9999/project" });
  overlay.seek(0.5, sb.shots[0], { progress: 0.5 });

  const phoneEl = doc.getElementById("overlay-svg-s1-0");
  assert.ok(phoneEl);
  assert.equal(phoneEl.style.display, "flex");
  assert.ok(phoneEl.querySelectorAll(".le-phone-notch").length === 1);
  assert.ok(phoneEl.querySelectorAll(".le-phone-status").length === 1);
  assert.ok(phoneEl.querySelectorAll(".le-phone-home-bar").length === 1);
  const img = phoneEl.querySelectorAll(".le-svg-img")[0];
  assert.equal(img.src, "http://127.0.0.1:9999/project/assets/svg/phone.svg");

  const dimEl = doc.getElementById("overlay-svg-dim-s1-1");
  assert.ok(dimEl);
  assert.equal(dimEl.style.display, "block");
  assert.equal(dimEl.getAttribute("data-safe-check"), null);

  const bounds = overlay.getVisibleBounds();
  assert.equal(bounds.length, 2);
  bounds.forEach((b) => assertInsideSvgSafeBounds(b, b.id));

  // Outside window hides both overlay and dimBg
  overlay.seek(0.0, sb.shots[0], { progress: 0.0 });
  assert.equal(phoneEl.style.display, "none");
  assert.equal(dimEl.style.display, "none");
  assert.equal(overlay.getVisibleBounds().length, 0);
});

// ---------------------------------------------------------------------------
// 4. Mode B — 3D Billboard Props (`props[].svg`)
// ---------------------------------------------------------------------------

test("svgPropBillboard builds CanvasTexture billboard / framed sign meshes, preserves aspect ratio, and tracks camera when yaw mode", async () => {
  clearSvgPropCache();
  assert.equal(resolveSvgPropUrl("assets/svg/sign.svg", { baseDir: "http://127.0.0.1:8000/project" }), "http://127.0.0.1:8000/project/assets/svg/sign.svg");
  assert.equal(resolveSvgPropUrl("../bad.svg", { baseDir: "http://127.0.0.1:8000/project" }), null);

  const metrics = parseSvgMetrics(makeSafeSvg("", "0 0 480 320"));
  assert.equal(metrics.width, 480);
  assert.equal(metrics.height, 320);
  assert.ok(Math.abs(metrics.aspect - 1.5) < 1e-6);

  const dimsLandscape = computeSvgWorldDimensions(1.5, {});
  assert.ok(Math.abs(dimsLandscape.w / dimsLandscape.h - 1.5) < 1e-6);
  const dimsPortrait = computeSvgWorldDimensions(360 / 640, {});
  assert.ok(Math.abs(dimsPortrait.w / dimsPortrait.h - 360 / 640) < 1e-6);

  assert.equal(resolveSvgBillboardMode({ svg: "assets/svg/a.svg" }), "yaw");
  assert.equal(resolveSvgBillboardMode({ svg: "assets/svg/a.svg", facing: "front" }), "fixed");
  assert.equal(resolveSvgBillboardMode({ svg: "assets/svg/a.svg", facing: "front", billboard: true }), "yaw");

  await preloadSvgPropResolved("assets/svg/sign.svg", {
    baseDir: "/test-proj",
    svgText: makeSafeSvg("", "0 0 480 320"),
  });

  const THREE = makeMockThree();
  const framedProp = buildSvgPropBillboard(
    THREE,
    { id: "shop_sign", svg: "assets/svg/sign.svg", facing: "front", framed: true },
    { baseDir: "/test-proj" }
  );
  assert.equal(framedProp.userData.isSvgBillboard, true);
  assert.equal(framedProp.userData.billboardMode, "fixed");
  // 1 backing + 4 frame bars + 1 card plane = 6 meshes
  assert.equal(framedProp.children.length, 6);
  const plane = framedProp.children.find((c) => c.name === "shop_sign-plane");
  assert.ok(plane.material.map instanceof THREE.CanvasTexture);
  assert.ok(Math.abs(plane.geometry.w / plane.geometry.h - 1.5) < 1e-6);

  const yawProp = buildSvgPropBillboard(
    THREE,
    { id: "floating_sign", svg: "assets/svg/sign.svg" },
    { baseDir: "/test-proj" }
  );
  assert.equal(yawProp.userData.billboardMode, "yaw");
  yawProp.position.set(0, 0, 0);
  const cam = { position: new THREE.Vector3(3, 1.5, 4) };
  updateSvgBillboardFacing(yawProp, cam, THREE);
  assert.ok(Math.abs(yawProp.rotation.y - Math.atan2(3, 4)) < 1e-6);

  // Fixed facing ignores yaw billboarding
  framedProp.rotation.y = 0.38;
  updateSvgBillboardFacing(framedProp, cam, THREE);
  assert.equal(framedProp.rotation.y, 0.38);

  // Both 2din3dland and 3d-diorama showAt/hideAt window evaluators stay synchronized
  assert.equal(evalWindow2d3d(0.2, 0.8, 0.1).visible, false);
  assert.equal(evalWindow2d3d(0.2, 0.8, 0.5).visible, true);
  assert.equal(evalWindow3d(0.2, 0.8, 0.1).visible, false);
  assert.equal(evalWindow3d(0.2, 0.8, 0.5).visible, true);

  clearSvgPropCache();
});
