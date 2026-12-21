# Roblox Studio Export Pipeline (`styles/roblox`)

Exports any `storyboard.json` into a clean, modern Roblox Studio Luau script bundle following `nonlooped/roblox-suite@dd9a1daa/roblox-animation` best practices:

- **`Animator:LoadAnimation()`** (never deprecated `Humanoid:LoadAnimation`)
- Per-`Animator` `AnimationTrack` caching (and live lookup helper for `Server` authority)
- Explicit `Enum.AnimationPriority` layering (`Core` < `Idle` < `Movement` < `Action` < `Action2..4`) with `fadeTime`, `weight`, and `speed` blending
- **`GetMarkerReachedSignal`** event hooks (SFX/VFX/footsteps) with clean disconnect on rig destroy
- **`IKControl`** setup (`Position`, `LookAt`, `Transform`, `Rotation`) with `SmoothTime`, `Weight`, and `Pole`
- **`TweenService`** camera cuts & UI transitions with **cancel-before-start** and **`UDim2.fromScale` + `AnchorPoint` + `CanvasGroup.GroupTransparency`**

## Quick Start

```powershell
# 1. Scaffold or validate a Roblox storyboard
node core/cli.mjs validate projects/<slug>/storyboard.json

# 2. Export Roblox Studio Luau bundle
node core/cli.mjs export-roblox projects/<slug>/storyboard.json --out projects/<slug>/roblox_export
```

Generated files inside `projects/<slug>/roblox_export/`:
- `Director.server.luau` -> place in `ServerScriptService`
- `SubtitleGui.client.luau` -> place in `StarterPlayerScripts`
- `StoryboardData.luau` -> place in `ReplicatedStorage` (ModuleScript)
- `manifest.export.json` -> metadata, Animation ID slots to fill, and lighting preset

## In Roblox Studio (Windows)
1. Create a folder/place with R15 rigs named matching your `cast` IDs inside `Workspace.Actors` (each having `Humanoid` + `Animator`).
2. Paste your published `rbxassetid://...` IDs into `ANIMATION_IDS` inside `StoryboardData.luau`.
3. Drop `StoryboardData` (`ModuleScript`) into `ReplicatedStorage`, `Director.server` into `ServerScriptService`, and `SubtitleGui.client` into `StarterPlayerScripts`.
4. Press **Play** and capture at `1080×1920` (OBS / Roblox Recorder), then mux with your Kokoro/OmniVoice Thai audio track!
