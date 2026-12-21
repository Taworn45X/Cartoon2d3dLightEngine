/**
 * Deterministic Roblox Studio Luau Compiler (`styles/roblox`).
 *
 * Translates a Cartoon2d3dLightEngine `storyboard.json` into ready-to-import Luau scripts
 * strictly following `nonlooped/roblox-suite@dd9a1daa/roblox-animation` invariants:
 * - `Animator:LoadAnimation()` (never deprecated `Humanoid:LoadAnimation`)
 * - Per-Animator track caching + `GetTrackByAnimationId` fallback note for Server Authority
 * - Explicit `Enum.AnimationPriority` layering & `Play(fadeTime, weight, speed)` blending
 * - `GetMarkerReachedSignal()` event sync + cleanup on `Destroying`
 * - `IKControl` (`LookAt`/`Position`/`Transform`/`Rotation`) with `SmoothTime`, `Weight`, `Pole`
 * - `TweenService` camera & UI tweens with `:Cancel()` before conflicting tweens
 * - Responsive `UDim2.fromScale` + `AnchorPoint` + `CanvasGroup.GroupTransparency` Thai subtitles
 */

import fs from "node:fs";
import path from "node:path";

const POSE_TO_PRIORITY = Object.freeze({
  idle: "Idle",
  sitting: "Idle",
  walking: "Movement",
  running: "Movement",
  pointing: "Action",
  thinking: "Action",
  waving: "Action",
  cheering: "Action",
  sad: "Action",
  shrug: "Action",
  arms_crossed: "Action",
  facepalm: "Action",
  shocked: "Action2",
  scared: "Action2",
});

const ACTION_TO_PRIORITY = Object.freeze({
  walk: "Movement",
  run: "Movement",
  sit_talk: "Idle",
  stand_up: "Action",
  pick_up: "Action2",
  hold: "Action",
  hand_over: "Action2",
  put_down: "Action2",
  open_door: "Action2",
  look_at: "Action",
  point_at: "Action2",
  grab_hold: "Action3",
});

const LIGHTING_TO_ROBLOX = Object.freeze({
  "campfire-moon": { ClockTime: 22.5, Brightness: 1.4, Ambient: [36, 52, 84], OutdoorAmbient: [42, 62, 102], FogEnd: 95, FogColor: [15, 26, 48] },
  moonlight: { ClockTime: 23.0, Brightness: 1.2, Ambient: [30, 44, 72], OutdoorAmbient: [38, 56, 92], FogEnd: 110, FogColor: [14, 22, 42] },
  sunset: { ClockTime: 18.2, Brightness: 2.2, Ambient: [110, 74, 62], OutdoorAmbient: [130, 82, 68], FogEnd: 150, FogColor: [184, 112, 84] },
  candle: { ClockTime: 21.0, Brightness: 1.0, Ambient: [88, 56, 32], OutdoorAmbient: [64, 42, 28], FogEnd: 70, FogColor: [38, 24, 18] },
  overcast: { ClockTime: 14.0, Brightness: 1.8, Ambient: [120, 128, 138], OutdoorAmbient: [135, 144, 154], FogEnd: 180, FogColor: [165, 174, 184] },
  "studio-key": { ClockTime: 13.0, Brightness: 2.5, Ambient: [140, 140, 148], OutdoorAmbient: [150, 150, 158], FogEnd: 260, FogColor: [200, 208, 220] },
  "neon-rim": { ClockTime: 22.0, Brightness: 1.3, Ambient: [48, 32, 86], OutdoorAmbient: [52, 38, 96], FogEnd: 100, FogColor: [24, 18, 48] },
  "dim-backlit": { ClockTime: 21.5, Brightness: 0.9, Ambient: [28, 34, 52], OutdoorAmbient: [34, 42, 64], FogEnd: 85, FogColor: [16, 20, 32] },
});

function luauString(str) {
  return JSON.stringify(String(str ?? ""));
}

function estimateDurationSec(shot) {
  if (Number.isFinite(Number(shot?.duration)) && Number(shot.duration) > 0) {
    return Number(shot.duration);
  }
  const clean = String(shot?.t || "").replace(/\[|\]|!/g, "").replace(/\s+/g, "");
  return Math.max(1.8, Number((clean.length / 13.8 + Number(shot?.pause || 0)).toFixed(2)));
}

function computeCameraTransform(cameraName, idx) {
  const cam = String(cameraName || "wide-establish");
  if (cam === "extreme-close-up") return { pos: [0, 5.2, 7.5], lookAt: [0, 4.8, 0], fov: 38, rollDeg: 0 };
  if (cam === "close-left") return { pos: [-2.8, 4.9, 10.5], lookAt: [0, 4.4, 0], fov: 44, rollDeg: 0 };
  if (cam === "close-right") return { pos: [2.8, 4.9, 10.5], lookAt: [0, 4.4, 0], fov: 44, rollDeg: 0 };
  if (cam === "close-up") return { pos: [0, 4.9, 9.8], lookAt: [0, 4.5, 0], fov: 44, rollDeg: 0 };
  if (cam === "ots-foreground-left" || cam === "over-shoulder-left") return { pos: [-4.2, 5.2, 13.5], lookAt: [1.5, 4.5, -2.0], fov: 48, rollDeg: 0 };
  if (cam === "ots-foreground-right" || cam === "over-shoulder-right") return { pos: [4.2, 5.2, 13.5], lookAt: [-1.5, 4.5, -2.0], fov: 48, rollDeg: 0 };
  if (cam === "dutch-left") return { pos: [-3.2, 4.8, 12.2], lookAt: [0, 4.2, 0], fov: 48, rollDeg: -7 };
  if (cam === "dutch-right") return { pos: [3.2, 4.8, 12.2], lookAt: [0, 4.2, 0], fov: 48, rollDeg: 7 };
  if (cam === "low-angle-hero") return { pos: [0.6, 2.2, 11.5], lookAt: [0, 5.6, 0], fov: 52, rollDeg: 0 };
  if (cam === "high-angle-dread") return { pos: [0.4, 13.0, 14.0], lookAt: [0, 3.0, 0], fov: 52, rollDeg: 0 };
  const side = idx % 2 === 0 ? -1 : 1;
  return { pos: [side * 2.4, 6.2, 19.0], lookAt: [0, 3.8, 0], fov: 54, rollDeg: 0 };
}

function resolveAnimKey(actor) {
  if (actor?.action) return String(actor.action);
  if (actor?.pose) return String(actor.pose);
  return "idle";
}

function resolvePriority(actor) {
  if (actor?.priority) return String(actor.priority);
  if (actor?.action && ACTION_TO_PRIORITY[actor.action]) return ACTION_TO_PRIORITY[actor.action];
  if (actor?.pose && POSE_TO_PRIORITY[actor.pose]) return POSE_TO_PRIORITY[actor.pose];
  return "Idle";
}

/**
 * Compile a storyboard JSON into a Roblox Studio Luau export object.
 * @param {object} storyboard
 * @returns {{ storyboardData: string, directorServer: string, subtitleClient: string, manifestExport: object }}
 */
export function compileStoryboardToRoblox(storyboard = {}) {
  const title = String(storyboard?.meta?.title || storyboard?.title || "Roblox Short");
  const shots = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const cast = storyboard?.cast && typeof storyboard.cast === "object" ? storyboard.cast : {};
  const animKeys = new Set(["idle"]);
  const lightingName = String(shots[0]?.lighting || storyboard?.lighting || "studio-key");
  const lightingPreset = LIGHTING_TO_ROBLOX[lightingName] || LIGHTING_TO_ROBLOX["studio-key"];

  const compiledShots = shots.map((shot, idx) => {
    const duration = estimateDurationSec(shot);
    const camCfg = computeCameraTransform(shot?.camera, idx);
    const rollDeg = Number.isFinite(Number(shot?.rollDeg)) ? Number(shot.rollDeg) : camCfg.rollDeg;
    const actors = (Array.isArray(shot?.actors) ? shot.actors : []).map((actor, ai) => {
      const id = String(actor?.id || actor?.cast || `actor_${ai}`);
      const animKey = resolveAnimKey(actor);
      animKeys.add(animKey);
      const priority = resolvePriority(actor);
      const x = Number.isFinite(Number(actor?.x)) ? Number(actor.x) * 3.5 : (ai - 0.5) * 6;
      const z = Number.isFinite(Number(actor?.z)) ? Number(actor.z) * 3.5 : 0;
      const ikTarget = actor?.lookAt || (actor?.action === "point_at" || actor?.action === "pick_up" ? actor?.target : null);
      const ikType = actor?.action === "pick_up" || actor?.action === "grab_hold" ? "Position" : ikTarget ? "LookAt" : null;
      return {
        id,
        animKey,
        priority,
        pos: [Number(x.toFixed(2)), 3.0, Number(z.toFixed(2))],
        facing: String(actor?.facing || "front"),
        fadeTime: animKey === "idle" ? 0.25 : 0.14,
        weight: 1.0,
        speed: 1.0,
        ikType,
        ikTarget: ikTarget ? String(ikTarget) : null,
      };
    });

    const markers = (Array.isArray(shot?.sfx) ? shot.sfx : []).map((s) => String(s));
    return {
      index: idx + 1,
      id: String(shot?.id || `s${idx + 1}`),
      text: String(shot?.t || "").replace(/\[!|!\]|\[|\]/g, ""),
      speaker: String(shot?.speaker || "narrator"),
      duration,
      camera: {
        name: String(shot?.camera || "wide-establish"),
        pos: camCfg.pos,
        lookAt: camCfg.lookAt,
        fov: camCfg.fov,
        rollDeg,
      },
      actors,
      markers,
    };
  });

  const animList = [...animKeys].sort();
  const animIdLines = animList.map((k) => `\t${k} = "rbxassetid://0", -- Replace with published ${k} AnimationId`).join("\n");
  const shotLines = compiledShots
    .map((s) => {
      const actorLines = s.actors
        .map((a) => {
          const ikPart = a.ikType
            ? `, ik = { type = ${luauString(a.ikType)}, target = ${luauString(a.ikTarget || "")}, smoothTime = 0.14, weight = 0.85 }`
            : "";
          return `\t\t\t{ id = ${luauString(a.id)}, anim = ${luauString(a.animKey)}, priority = ${luauString(a.priority)}, pos = Vector3.new(${a.pos.join(", ")}), fade = ${a.fadeTime}, weight = ${a.weight}, speed = ${a.speed}${ikPart} },`;
        })
        .join("\n");
      const markerList = s.markers.map(luauString).join(", ");
      return [
        `\t{`,
        `\t\tid = ${luauString(s.id)},`,
        `\t\ttext = ${luauString(s.text)},`,
        `\t\tspeaker = ${luauString(s.speaker)},`,
        `\t\tduration = ${s.duration},`,
        `\t\tcamera = { name = ${luauString(s.camera.name)}, pos = Vector3.new(${s.camera.pos.join(", ")}), lookAt = Vector3.new(${s.camera.lookAt.join(", ")}), fov = ${s.camera.fov}, rollDeg = ${s.camera.rollDeg} },`,
        `\t\tmarkers = { ${markerList} },`,
        `\t\tactors = {`,
        actorLines || "\t\t\t-- no actors",
        `\t\t},`,
        `\t},`,
      ].join("\n");
    })
    .join("\n");

  const storyboardData = `--!strict
-- Generated by Cartoon2d3dLightEngine (styles/roblox/luau-compiler.mjs)
-- Source rules: nonlooped/roblox-suite@dd9a1daa/roblox-animation
-- Place in ReplicatedStorage as ModuleScript named "StoryboardData"

local StoryboardData = {}

StoryboardData.Title = ${luauString(title)}
StoryboardData.SubtitleStyle = ${luauString(storyboard?.subtitleStyle || "viral-pop")}
StoryboardData.Lighting = {
\tName = ${luauString(lightingName)},
\tClockTime = ${lightingPreset.ClockTime},
\tBrightness = ${lightingPreset.Brightness},
\tAmbient = Color3.fromRGB(${lightingPreset.Ambient.join(", ")}),
\tOutdoorAmbient = Color3.fromRGB(${lightingPreset.OutdoorAmbient.join(", ")}),
\tFogEnd = ${lightingPreset.FogEnd},
\tFogColor = Color3.fromRGB(${lightingPreset.FogColor.join(", ")}),
}

-- Paste published Roblox Animation IDs here before pressing Play.
StoryboardData.ANIMATION_IDS = {
${animIdLines}
}

StoryboardData.Cast = {
${Object.keys(cast).map((k) => `\t${luauString(k)} = true,`).join("\n")}
}

StoryboardData.Shots = {
${shotLines}
}

return StoryboardData
`;

  const directorServer = `--!strict
-- Generated by Cartoon2d3dLightEngine (styles/roblox/luau-compiler.mjs)
-- Follows nonlooped/roblox-suite@dd9a1daa/roblox-animation best practices:
--  1. Animator:LoadAnimation (never legacy deprecated LoadAnimation calls)
--  2. Cached AnimationTracks per Animator + cleanup on Destroying
--  3. Explicit Enum.AnimationPriority + fadeTime/weight/speed blending
--  4. GetMarkerReachedSignal hooks for SFX/VFX/footsteps
--  5. IKControl procedural posing with SmoothTime, Weight & Pole
--  6. TweenService camera transitions with :Cancel() before new tween
-- Place in ServerScriptService as Script named "Director"

local Lighting = game:GetService("Lighting")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local StoryboardData = require(ReplicatedStorage:WaitForChild("StoryboardData"))

local PRIORITY_MAP = {
\tCore = Enum.AnimationPriority.Core,
\tIdle = Enum.AnimationPriority.Idle,
\tMovement = Enum.AnimationPriority.Movement,
\tAction = Enum.AnimationPriority.Action,
\tAction2 = Enum.AnimationPriority.Action2,
\tAction3 = Enum.AnimationPriority.Action3,
\tAction4 = Enum.AnimationPriority.Action4,
}

local trackCache: { [Animator]: { [string]: AnimationTrack } } = {}
local markerConns: { [Instance]: { RBXScriptConnection } } = {}
local activeCameraTween: Tween? = nil

local function cleanupRig(rig: Instance)
\tlocal conns = markerConns[rig]
\tif conns then
\t\tfor _, c in conns do
\t\t\tc:Disconnect()
\t\tend
\t\tmarkerConns[rig] = nil
\tend
\tlocal humanoid = rig:FindFirstChildOfClass("Humanoid")
\tif humanoid then
\t\tlocal animator = humanoid:FindFirstChildOfClass("Animator")
\t\tif animator then
\t\t\ttrackCache[animator] = nil
\t\tend
\tend
end

local function getOrLoadTrack(rig: Model, animKey: string, priorityName: string): AnimationTrack?
\tlocal animId = StoryboardData.ANIMATION_IDS[animKey]
\tif not animId or animId == "rbxassetid://0" then
\t\treturn nil
\tend
\tlocal humanoid = rig:FindFirstChildOfClass("Humanoid")
\tif not humanoid then
\t\treturn nil
\tend
\tlocal animator = humanoid:FindFirstChildOfClass("Animator")
\tif not animator then
\t\tanimator = Instance.new("Animator")
\t\tanimator.Parent = humanoid
\tend
\tlocal perAnim = trackCache[animator]
\tif not perAnim then
\t\tperAnim = {}
\t\ttrackCache[animator] = perAnim
\t\tmarkerConns[rig] = markerConns[rig] or {}
\t\ttable.insert(markerConns[rig], rig.Destroying:Connect(function()
\t\t\tcleanupRig(rig)
\t\tend))
\tend
\tlocal cached = perAnim[animKey]
\tif cached then
\t\tcached.Priority = PRIORITY_MAP[priorityName] or Enum.AnimationPriority.Action
\t\treturn cached
\tend
\tlocal anim = Instance.new("Animation")
\tanim.Name = animKey
\tanim.AnimationId = animId
\tlocal track = animator:LoadAnimation(anim)
\ttrack.Priority = PRIORITY_MAP[priorityName] or Enum.AnimationPriority.Action
\tperAnim[animKey] = track

\t-- Marker hook example (sync SFX/VFX/footsteps to animation keyframes)
\tlocal conn = track:GetMarkerReachedSignal("Hit"):Connect(function(param)
\t\tprint(("[Director] Marker Hit on %s (%s): %s"):format(rig.Name, animKey, tostring(param)))
\tend)
\ttable.insert(markerConns[rig], conn)
\treturn track
end

local function configureIK(rig: Model, ikSpec: any, targetInstance: Instance?)
\tlocal humanoid = rig:FindFirstChildOfClass("Humanoid")
\tif not humanoid then return end
\tlocal existing = humanoid:FindFirstChild("LightEngineIK") :: IKControl?
\tif not ikSpec or not targetInstance then
\t\tif existing then existing:Destroy() end
\t\treturn
\tend
\tlocal ik = existing or Instance.new("IKControl")
\tik.Name = "LightEngineIK"
\tik.Type = Enum.IKControlType[ikSpec.type] or Enum.IKControlType.LookAt
\tif ik.Type == Enum.IKControlType.LookAt then
\t\tik.ChainRoot = rig:FindFirstChild("Head") :: BasePart?
\t\tik.EndEffector = rig:FindFirstChild("Head") :: BasePart?
\telse
\t\tik.ChainRoot = rig:FindFirstChild("RightUpperArm") :: BasePart?
\t\tik.EndEffector = rig:FindFirstChild("RightHand") :: BasePart?
\tend
\tik.Target = targetInstance
\tik.SmoothTime = ikSpec.smoothTime or 0.14
\tik.Weight = ikSpec.weight or 0.85
\tik.Parent = humanoid
end

local function applyLighting()
\tlocal l = StoryboardData.Lighting
\tLighting.ClockTime = l.ClockTime
\tLighting.Brightness = l.Brightness
\tLighting.Ambient = l.Ambient
\tLighting.OutdoorAmbient = l.OutdoorAmbient
\tLighting.FogEnd = l.FogEnd
\tLighting.FogColor = l.FogColor
end

local function tweenCamera(camSpec: any, duration: number)
\tlocal camera = Workspace.CurrentCamera
\tif not camera then return end
\tcamera.CameraType = Enum.CameraType.Scriptable
\tif activeCameraTween then
\t\tactiveCameraTween:Cancel()
\t\tactiveCameraTween = nil
\tend
\tlocal cf = CFrame.lookAt(camSpec.pos, camSpec.lookAt) * CFrame.Angles(0, 0, math.rad(camSpec.rollDeg or 0))
\tlocal info = TweenInfo.new(math.min(0.45, duration * 0.25), Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
\tactiveCameraTween = TweenService:Create(camera, info, { CFrame = cf, FieldOfView = camSpec.fov or 50 })
\tactiveCameraTween:Play()
end

local function playStoryboard()
\tapplyLighting()
\tlocal actorsFolder = Workspace:FindFirstChild("Actors")
\tlocal subEvent = ReplicatedStorage:FindFirstChild("LightEngineSubtitle") :: RemoteEvent?
\tif not subEvent then
\t\tsubEvent = Instance.new("RemoteEvent")
\t\tsubEvent.Name = "LightEngineSubtitle"
\t\tsubEvent.Parent = ReplicatedStorage
\tend

\tfor _, shot in StoryboardData.Shots do
\t\ttweenCamera(shot.camera, shot.duration)
\t\tsubEvent:FireAllClients(shot.text, shot.duration)
\t\tif actorsFolder then
\t\t\tfor _, a in shot.actors do
\t\t\t\tlocal rig = actorsFolder:FindFirstChild(a.id) :: Model?
\t\t\t\tif rig and rig.PrimaryPart then
\t\t\t\t\trig:PivotTo(CFrame.new(a.pos))
\t\t\t\t\tlocal track = getOrLoadTrack(rig, a.anim, a.priority)
\t\t\t\t\tif track then
\t\t\t\t\t\ttrack:Play(a.fade or 0.15, a.weight or 1.0, a.speed or 1.0)
\t\t\t\t\tend
\t\t\t\t\tlocal targetInst = (a.ik and a.ik.target ~= "") and actorsFolder:FindFirstChild(a.ik.target) or nil
\t\t\t\t\tconfigureIK(rig, a.ik, targetInst)
\t\t\t\tend
\t\t\tend
\t\tend
\t\ttask.wait(shot.duration)
\tend
end

task.defer(playStoryboard)
`;

  const subtitleClient = `--!strict
-- Generated by Cartoon2d3dLightEngine (styles/roblox/luau-compiler.mjs)
-- Uses UDim2 Scale + AnchorPoint + CanvasGroup.GroupTransparency + Tween cancel-before-start.
-- Place in StarterPlayerScripts as LocalScript named "SubtitleGui"

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local player = Players.LocalPlayer
local playerGui = player:WaitForChild("PlayerGui")

local gui = Instance.new("ScreenGui")
gui.Name = "LightEngineSubtitles"
gui.IgnoreGuiInset = true
gui.ResetOnSpawn = false
gui.Parent = playerGui

local group = Instance.new("CanvasGroup")
group.Name = "CaptionGroup"
group.AnchorPoint = Vector2.new(0.5, 0.5)
group.Position = UDim2.fromScale(0.5, 0.78)
group.Size = UDim2.fromScale(0.88, 0.12)
group.BackgroundTransparency = 1
group.GroupTransparency = 1
group.Parent = gui

local label = Instance.new("TextLabel")
label.AnchorPoint = Vector2.new(0.5, 0.5)
label.Position = UDim2.fromScale(0.5, 0.5)
label.Size = UDim2.fromScale(1, 1)
label.BackgroundTransparency = 1
label.Font = Enum.Font.GothamBlack
label.TextScaled = true
label.TextColor3 = Color3.fromRGB(255, 226, 74)
label.TextStrokeColor3 = Color3.fromRGB(13, 15, 20)
label.TextStrokeTransparency = 0
label.TextWrapped = true
label.Text = ""
label.Parent = group

local activeTween: Tween? = nil
local function fadeGroup(targetTransparency: number, dur: number)
\tif activeTween then
\t\tactiveTween:Cancel()
\t\tactiveTween = nil
\tend
\tactiveTween = TweenService:Create(
\t\tgroup,
\t\tTweenInfo.new(dur, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
\t\t{ GroupTransparency = targetTransparency }
\t)
\tactiveTween:Play()
end

local subEvent = ReplicatedStorage:WaitForChild("LightEngineSubtitle") :: RemoteEvent
subEvent.OnClientEvent:Connect(function(text: string, duration: number)
\tlabel.Text = text or ""
\tif text == nil or text == "" then
\t\tfadeGroup(1, 0.12)
\t\treturn
\tend
\tfadeGroup(0, 0.12)
\ttask.delay(math.max(0.25, (duration or 2) - 0.15), function()
\t\tif label.Text == text then
\t\t\tfadeGroup(1, 0.12)
\t\tend
\tend)
end)
`;

  const manifestExport = {
    title,
    style: "roblox",
    sourceSkill: "nonlooped/roblox-suite@dd9a1daa/roblox-animation",
    lighting: lightingName,
    shotCount: compiledShots.length,
    animationKeys: animList,
    castIds: Object.keys(cast),
  };

  return { storyboardData, directorServer, subtitleClient, manifestExport };
}

/**
 * Write the compiled Roblox Studio Luau bundle into `outDir`.
 * @param {object} storyboard
 * @param {string} outDir
 */
export function exportRobloxBundle(storyboard, outDir) {
  const targetDir = path.resolve(outDir);
  fs.mkdirSync(targetDir, { recursive: true });
  const compiled = compileStoryboardToRoblox(storyboard);
  fs.writeFileSync(path.join(targetDir, "StoryboardData.luau"), compiled.storyboardData, "utf8");
  fs.writeFileSync(path.join(targetDir, "Director.server.luau"), compiled.directorServer, "utf8");
  fs.writeFileSync(path.join(targetDir, "SubtitleGui.client.luau"), compiled.subtitleClient, "utf8");
  fs.writeFileSync(path.join(targetDir, "manifest.export.json"), `${JSON.stringify(compiled.manifestExport, null, 2)}\n`, "utf8");
  return { outDir: targetDir, ...compiled.manifestExport };
}
