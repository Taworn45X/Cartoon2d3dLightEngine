import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAssetCatalog, buildAssetLock, verifyAssetLock } from "../core/assets/catalog-node.mjs";
import { resolveCharacterLook, resolvePlacement } from "../core/assets/catalog-resolver.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = loadAssetCatalog(ROOT);

test("same character identity can wear different outfits, hair, and accessories", () => {
  const cast = {
    mint: { character: "char_mint@1.0.0", outfit: "outfit_casual_hoodie@1.0.0" },
  };
  const lookA = resolveCharacterLook(catalog, { cast: "mint" }, cast);
  const lookB = resolveCharacterLook(
    catalog,
    { cast: "mint", outfit: "outfit_detective_coat@1.0.0", hair: { style: "bob", color: "#1e293b" } },
    cast
  );

  assert.equal(lookA.errors.length, 0);
  assert.equal(lookB.errors.length, 0);
  // Same body & face identity
  assert.deepEqual(lookA.look.body, lookB.look.body);
  assert.deepEqual(lookA.look.face, lookB.look.face);
  // Different outfit & hair
  assert.equal(lookA.look.outfit.top.style, "hoodie");
  assert.equal(lookB.look.outfit.top.style, "jacket");
  assert.equal(lookB.look.hair.style, "bob");
  assert.equal(lookB.look.accessories[0]?.type, "scarf");
});

test("depth-aware placement puts houses behind characters so characters are never occluded", () => {
  const housePos = resolvePlacement(catalog, "street", { type: "house", at: "center" }, false);
  const lampPos = resolvePlacement(catalog, "street", { type: "streetlamp", at: "right" }, false);
  const charPos = resolvePlacement(catalog, "street", { type: "character", at: "left" }, true);

  assert.equal(housePos.layer, "background");
  assert.equal(lampPos.layer, "midground");
  assert.equal(charPos.layer, "foreground");
  assert.ok(charPos.z > lampPos.z && lampPos.z > housePos.z, `Expected char.z(${charPos.z}) > lamp.z(${lampPos.z}) > house.z(${housePos.z})`);
});

test("assetLock pins exact versions and catches tampering", () => {
  const sb = {
    meta: { title: "Lock Test", fps: 30, width: 1080, height: 1920 },
    style: "3d-diorama",
    mood: "warm",
    seed: 42,
    voice: { provider: "edge", id: "th-TH-NiwatNeural" },
    cast: {
      mint: { character: "char_mint@1.0.0", outfit: "outfit_casual_hoodie@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "ทดสอบล็อกแอสเซ็ต",
        scene: "street",
        actors: [{ cast: "mint", at: "center", pose: "waving" }],
        props: [{ asset: "prop_house@1.0.0", at: "center" }],
      },
    ],
  };

  sb.assetLock = buildAssetLock(sb, catalog);
  assert.equal(verifyAssetLock(sb, catalog).length, 0);
  const vOk = validateStoryboard(sb, { engineRoot: ROOT });
  assert.equal(vOk.ok, true, vOk.errors.join("; "));

  // Tamper with a pinned hash -> validator rejects it
  sb.assetLock.assets.char_mint = "1.0.0#deadbeef00000000";
  const vBad = validateStoryboard(sb, { engineRoot: ROOT });
  assert.equal(vBad.ok, false);
  assert.ok(vBad.errors.some((e) => e.includes("char_mint")));
});

test("legacy smoke-3d and demo-smoke storyboards remain 100% valid", () => {
  const v3d = validateStoryboard(path.join(ROOT, "projects/smoke-3d/storyboard.json"), { engineRoot: ROOT });
  const v2d = validateStoryboard(path.join(ROOT, "projects/demo-smoke/storyboard.json"), { engineRoot: ROOT });
  assert.equal(v3d.ok, true, v3d.errors.join("; "));
  assert.equal(v2d.ok, true, v2d.errors.join("; "));
});
