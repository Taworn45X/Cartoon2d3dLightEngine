---
name: lightengine-roblox
description: Export Cartoon2d3dLightEngine storyboards to Roblox Studio Luau scripts using nonlooped/roblox-suite roblox-animation best practices (Animator, AnimationPriority, IKControl, markers, TweenService).
---

# LightEngine Roblox Studio Pipeline (`styles/roblox`)

Use this style when producing real **Roblox Studio (R15/R6)** short-form animations instead of `2din3dland`. (The legacy standalone `3d-diorama` style is deprecated — use **`2din3dland`** for Docker 2D-in-3D renders or **`roblox`** for Roblox Studio!)

## Hard Rules (from `nonlooped/roblox-suite@dd9a1daa/roblox-animation`)
- Always load tracks via **`Animator:LoadAnimation(animation)`** — never deprecated `Humanoid:LoadAnimation` or `AnimationController:LoadAnimation`.
- Cache loaded `AnimationTrack`s per `Animator`; under `Workspace.AuthorityMode = Server`, look up live tracks with `Animator:GetTrackByAnimationId()`.
- Always assign explicit **`Enum.AnimationPriority`** (`Core` < `Idle` < `Movement` < `Action` < `Action2` < `Action3` < `Action4`) and blend via `:Play(fadeTime, weight, speed)` / `:Stop(fadeTime)`.
- Sync footsteps/SFX/VFX/hit windows with **`track:GetMarkerReachedSignal("MarkerName")`** and disconnect connections on rig destroy.
- Configure procedural posing with **`IKControl`** (`Transform`, `Position`, `Rotation`, `LookAt`) + `ChainRoot`, `EndEffector`, `Target`, `Pole`, `SmoothTime`, `Weight` + joint constraints.
- Tween UI with **`UDim2.fromScale` + `AnchorPoint`** and `CanvasGroup.GroupTransparency`; always **`:Cancel()`** conflicting active tweens before starting a new one.

## CLI Workflow

```powershell
# Export ready-to-import Roblox Studio Luau bundle
node core/cli.mjs export-roblox projects/<slug>/storyboard.json --out projects/<slug>/roblox_export
```

## Progressive References (Vendored from `nonlooped/roblox-suite`)
- `references/3d-animations.md`: Author/load rig animations, blend tracks, configure `IKControl`.
- `references/integration-and-events.md`: Sync animation markers with SFX/VFX/gameplay/UI.
- `references/ui-tweens-and-sequences.md`: Tween UI properties safely with `TweenService`.
