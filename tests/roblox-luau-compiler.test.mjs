import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compileStoryboardToRoblox, exportRobloxBundle } from "../styles/roblox/luau-compiler.mjs";
import { validateStoryboard } from "../core/qa/validate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function makeSampleRobloxStoryboard() {
  return {
    meta: { title: "Roblox Campfire Test", fps: 30, width: 1080, height: 1920 },
    style: "roblox",
    mood: "dread",
    subtitleStyle: "viral-pop",
    voice: { provider: "kokoro", id: "m_mid_warm", rateCharsPerSec: 13.8, pitch: "+0Hz" },
    cast: {
      kaen: { character: "char_ton", outfit: "outfit_street_jacket" },
      mint: { character: "char_mint", outfit: "outfit_casual_hoodie" },
    },
    shots: [
      {
        id: "s1",
        key: "s1",
        scene: "forest_camp",
        camera: "ots-foreground-left",
        lighting: "campfire-moon",
        t: "คืนนี้เรามาตั้งแคมป์กันแค่สองคนนะ",
        actors: [
          { id: "mint", cast: "mint", x: -0.9, z: 1.4, pose: "scared", lookAt: "right" },
          { id: "kaen", cast: "kaen", x: 0.5, z: -0.4, action: "point_at", target: "mint" },
        ],
        sfx: ["tick"],
      },
      {
        id: "s2",
        key: "s2",
        scene: "forest_camp",
        camera: "dutch-left",
        lighting: "campfire-moon",
        t: "แต่ทำไมชามข้าวมีสามใบ!",
        actors: [
          { id: "kaen", cast: "kaen", x: 0, z: 0, pose: "shocked" },
        ],
      },
    ],
  };
}

test("compileStoryboardToRoblox follows nonlooped/roblox-animation invariants", () => {
  const sb = makeSampleRobloxStoryboard();
  const out = compileStoryboardToRoblox(sb);

  // Animator:LoadAnimation only (never deprecated Humanoid:LoadAnimation)
  assert.ok(out.directorServer.includes("animator:LoadAnimation("));
  assert.ok(!out.directorServer.includes("Humanoid:LoadAnimation"));
  assert.ok(!out.directorServer.includes("AnimationController:LoadAnimation"));

  // Explicit priorities, blending, markers, IKControl, tween cancel & responsive UI
  assert.ok(out.directorServer.includes("Enum.AnimationPriority.Action2"));
  assert.ok(out.directorServer.includes("track:Play("));
  assert.ok(out.directorServer.includes('GetMarkerReachedSignal("Hit")'));
  assert.ok(out.directorServer.includes('Instance.new("IKControl")'));
  assert.ok(out.directorServer.includes("activeCameraTween:Cancel()"));
  assert.ok(out.directorServer.includes("rig.Destroying:Connect"));

  // Responsive ScreenGui subtitles (UDim2.fromScale + CanvasGroup.GroupTransparency)
  assert.ok(out.subtitleClient.includes("UDim2.fromScale("));
  assert.ok(out.subtitleClient.includes("GroupTransparency"));
  assert.ok(out.subtitleClient.includes("activeTween:Cancel()"));

  assert.equal(out.manifestExport.style, "roblox");
  assert.equal(out.manifestExport.shotCount, 2);
  assert.ok(out.manifestExport.animationKeys.includes("point_at"));
  assert.ok(out.manifestExport.animationKeys.includes("scared"));
  assert.ok(out.manifestExport.animationKeys.includes("shocked"));
});

test("validateStoryboard accepts style roblox cleanly", () => {
  const rb = validateStoryboard(makeSampleRobloxStoryboard(), { engineRoot: ENGINE_ROOT });
  assert.equal(rb.ok, true, rb.errors.join("; "));
});

test("CLI export-roblox writes all 4 Roblox Studio bundle files", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "le-roblox-"));
  const sbPath = path.join(tmpDir, "storyboard.json");
  const outDir = path.join(tmpDir, "roblox_export");
  try {
    fs.writeFileSync(sbPath, JSON.stringify(makeSampleRobloxStoryboard(), null, 2), "utf8");
    const stdout = execFileSync(
      process.execPath,
      [path.join(ENGINE_ROOT, "core/cli.mjs"), "export-roblox", sbPath, "--out", outDir],
      { encoding: "utf8" }
    );
    assert.ok(stdout.includes("Exported Roblox Luau bundle:"));
    for (const fname of ["StoryboardData.luau", "Director.server.luau", "SubtitleGui.client.luau", "manifest.export.json"]) {
      assert.ok(fs.existsSync(path.join(outDir, fname)), `Missing ${fname}`);
    }
    const meta = exportRobloxBundle(makeSampleRobloxStoryboard(), outDir);
    assert.equal(meta.shotCount, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
