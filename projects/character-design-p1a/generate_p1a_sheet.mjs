/**
 * P1-A: 4-Style Character Design Comparison Sheet Generator.
 * Renders the EXACT SAME character (char_uncle + outfit_detective_trench),
 * camera framing, lighting, and poses (neutral + surprised/pointing) across 4 styles:
 *   A. Original Proportion (current standard)
 *   B. Big-Head Slim-Arms (expressive bean cartoon)
 *   C. Hand-Inked Weighted Line (bold variable outline contrast)
 *   D. Minimalist Expression-First (simplified silhouette, punchy facial readability)
 * Outputs BOTH color and grayscale comparison PNG sheets for mobile-size visual review.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer, launchSwiftShaderBrowser } from "../../core/render/browser-pipe.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "../..");
const OUT_DIR = path.resolve(__dirname);

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, baseUrl } = await startStaticServer(ENGINE_ROOT, OUT_DIR);
  const browser = await launchSwiftShaderBrowser({});

  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 1 });
    await page.setContent(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  html, body { margin: 0; padding: 0; background: #1e2433; font-family: sans-serif; }
  canvas { display: block; }
</style>
</head>
<body>
<canvas id="sheet" width="1200" height="1400"></canvas>
</body>
</html>`);

    const renderResult = await page.evaluate(async (serverBase) => {
      const { drawCharacter2D } = await import(`${serverBase}/styles/shared-2d/character2d.js`);
      const { indexCatalog, resolveCharacterLook } = await import(`${serverBase}/core/assets/catalog-resolver.mjs`);
      const catalogRes = await fetch(`${serverBase}/assets/catalog/characters.json`);
      const outfitsRes = await fetch(`${serverBase}/assets/catalog/outfits.json`);
      const catalogChars = await catalogRes.json();
      const catalogOutfits = await outfitsRes.json();
      const charDef = (catalogChars.items || catalogChars).find((c) => c.id === "char_uncle");
      const outfitDef = (catalogOutfits.items || catalogOutfits).find((o) => o.id === "outfit_detective_trench");
      const baseLook = {
        body: { ...(charDef?.body || { height: 1.02, build: "stout", skin: "#e6ba95", headScale: 1.0 }) },
        face: { ...(charDef?.face || { eyeColor: "#1f2937", brows: "bold", blush: false, mouth: "smile" }) },
        hair: { ...(charDef?.defaultHair || { style: "short", color: "#9ca3af" }) },
        outfit: outfitDef?.outfit || {
          top: { style: "trench", color: "#9c7c54", accent: "#f8fafc" },
          bottom: { style: "pants", color: "#3d2f20" },
          shoes: { color: "#1c1917" },
        },
        accessories: charDef?.defaultAccessories || [
          { type: "mustache", color: "#9ca3af" },
          { type: "glasses", color: "#78350f" },
        ],
      };

      const variants = [
        {
          id: "A",
          title: "A · Original Proportion",
          sub: "stout · head 1.0 · standard ink",
          look: structuredClone(baseLook),
          opts: { faceStyle: "standard", inkScale: 1.0 },
        },
        {
          id: "B",
          title: "B · Big-Head Slim-Arms",
          sub: "slim · head 1.26 · bean oval",
          look: {
            ...structuredClone(baseLook),
            body: { ...baseLook.body, build: "slim", headScale: 1.26 },
          },
          opts: { faceStyle: "bean", inkScale: 1.05 },
        },
        {
          id: "C",
          title: "C · Hand-Inked Weighted",
          sub: "regular · head 1.12 · ink 1.45×",
          look: {
            ...structuredClone(baseLook),
            body: { ...baseLook.body, build: "regular", headScale: 1.12 },
          },
          opts: { faceStyle: "bean", inkScale: 1.45 },
        },
        {
          id: "D",
          title: "D · Expression-First Minimal",
          sub: "kid/slim · head 1.32 · clean jacket",
          look: {
            ...structuredClone(baseLook),
            body: { ...baseLook.body, build: "kid", headScale: 1.32 },
            outfit: {
              top: { style: "tshirt", color: "#9c7c54", accent: "#f8fafc" },
              bottom: { style: "pants", color: "#3d2f20" },
              shoes: { color: "#1c1917" },
            },
          },
          opts: { faceStyle: "bean", inkScale: 1.15 },
        },
      ];

      const canvas = document.getElementById("sheet");
      const ctx = canvas.getContext("2d");

      // Header
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, 1200, 1400);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText("P1-A Character Design Comparison — Same Actor, Outfit, Camera & Lighting", 36, 48);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "18px sans-serif";
      ctx.fillText("Top row: Neutral Idle   |   Bottom row: Surprised + Pointing   |   Compare readability at mobile size", 36, 80);

      const colW = 282;
      const gap = 16;
      const startX = 12;
      const bgGrad = (x, y, w, h) => {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, "#334155");
        g.addColorStop(0.65, "#475569");
        g.addColorStop(1, "#1e293b");
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        // Subtle floor line
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 12, y + h - 52);
        ctx.lineTo(x + w - 12, y + h - 52);
        ctx.stroke();
      };

      const drawCard = (variant, idx, row, poseOpts, label) => {
        const x = startX + idx * (colW + gap);
        const y = row === 0 ? 110 : 755;
        const h = 620;
        bgGrad(x, y, colW, h);
        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, colW, h);

        // Mobile thumbnail hint box
        ctx.fillStyle = "rgba(15,23,42,0.72)";
        ctx.fillRect(x, y, colW, 74);
        ctx.fillStyle = "#facc15";
        ctx.font = "bold 20px sans-serif";
        ctx.fillText(variant.title, x + 12, y + 30);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "13px sans-serif";
        ctx.fillText(`${variant.sub}  (${label})`, x + 12, y + 56);

        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2, y + 76, colW - 4, h - 78);
        ctx.clip();
        drawCharacter2D(ctx, variant.look, {
          x: x + colW * 0.5,
          y: y + h - 52,
          scale: 0.92,
          t: 0.5,
          seed: 73,
          mood: "calm",
          in3D: true,
          lightAngle: -0.7,
          ...variant.opts,
          ...poseOpts,
        });
        ctx.restore();
      };

      variants.forEach((v, i) => {
        drawCard(v, i, 0, { pose: "idle", expression: "neutral", talking: false }, "neutral");
        drawCard(
          v,
          i,
          1,
          {
            pose: "pointing",
            action: "point_at",
            expression: "surprised",
            talking: false,
            ik: { active: true, mode: "point_at", side: "right", aimAngle2D: 0.45 },
          },
          "surprised/point"
        );
      });

      return { ok: true, variants: variants.length };
    }, baseUrl);

    const colorOut = path.join(OUT_DIR, "p1a_comparison_color.png");
    await page.screenshot({ path: colorOut, type: "png" });

    // Grayscale contrast check sheet
    await page.evaluate(() => {
      document.body.style.filter = "grayscale(100%) contrast(1.05)";
    });
    const grayOut = path.join(OUT_DIR, "p1a_comparison_grayscale.png");
    await page.screenshot({ path: grayOut, type: "png" });

    console.log("Saved P1-A sheets:", renderResult, colorOut, grayOut);
  } finally {
    await browser.close();
    await new Promise((res) => server.close(res));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
