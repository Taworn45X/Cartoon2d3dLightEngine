import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkComposition } from "../core/qa/composition.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("composition checker detects overlapping foreground actors", () => {
  const sb = {
    style: "3d-diorama",
    cast: {
      a: { character: "char_mint@1.0.0" },
      b: { character: "char_boss@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "test",
        scene: "street",
        actors: [
          { cast: "a", at: "center" },
          { cast: "b", at: "center" },
        ],
      },
    ],
  };
  const res = checkComposition(sb, { engineRoot: ROOT });
  assert.equal(res.ok, false);
  assert.ok(res.violations.some((v) => v.type === "actor-overlap"));
});

test("composition checker detects tall prop placed in front of actor", () => {
  const sb = {
    style: "3d-diorama",
    cast: { a: { character: "char_mint@1.0.0" } },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "test",
        scene: "street",
        actors: [{ cast: "a", at: "center", z: 0.2 }],
        props: [{ asset: "prop_house@1.0.0", at: "center", z: 0.8 }],
      },
    ],
  };
  const res = checkComposition(sb, { engineRoot: ROOT });
  assert.equal(res.ok, false);
  assert.ok(res.violations.some((v) => v.type === "prop-occludes-actor"));
});

test("composition checker passes well-spaced 3-character shot with distinct poses/actions", () => {
  const sb = {
    style: "3d-diorama",
    cast: {
      mint: { character: "char_mint@1.0.0" },
      ton: { character: "char_ton@1.0.0" },
      nong: { character: "char_nong@1.0.0" },
    },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "test",
        scene: "town_square",
        actors: [
          { cast: "mint", x: -0.78, pose: "waving" },
          { cast: "nong", x: 0.0, action: "hand_over", hold: "gift_box" },
          { cast: "ton", x: 0.78, pose: "cheering" },
        ],
        props: [{ asset: "prop_shopfront@1.0.0", at: "center" }],
      },
    ],
  };
  const res = checkComposition(sb, { engineRoot: ROOT });
  assert.equal(res.ok, true, JSON.stringify(res.violations));
  assert.equal(res.warnings.length, 0);
});
