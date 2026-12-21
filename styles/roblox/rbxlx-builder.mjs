/**
 * Minimal deterministic Roblox XML Place (`.rbxlx`) builder for `styles/roblox`.
 * Packages StoryboardData, Director.server, SubtitleGui.client, moody corridor/stage parts,
 * and ready-to-animate Actor models (`Humanoid` + `Animator` + `PrimaryPart`) so users can
 * double-click the `.rbxlx` directly in Roblox Studio and press Play.
 */

import fs from "node:fs";
import path from "node:path";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function xmlPart(ref, name, [sx, sy, sz], [x, y, z], [r, g, b], anchored = true) {
  return `<Item class="Part" referent="${ref}">
  <Properties>
    <string name="Name">${esc(name)}</string>
    <bool name="Anchored">${anchored}</bool>
    <Vector3 name="size"><X>${sx}</X><Y>${sy}</Y><Z>${sz}</Z></Vector3>
    <CoordinateFrame name="CFrame"><X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>
    <Color3 name="Color"><R>${r}</R><G>${g}</G><B>${b}</B></Color3>
  </Properties>
</Item>`;
}

function xmlActor(id, refBase, x, z, shirtRgb, skinRgb = [0.98, 0.84, 0.68]) {
  return `<Item class="Model" referent="${refBase}_m">
  <Properties>
    <string name="Name">${esc(id)}</string>
    <Ref name="PrimaryPart">${refBase}_hrp</Ref>
  </Properties>
  ${xmlPart(`${refBase}_hrp`, "HumanoidRootPart", [2, 2, 1], [x, 3, z], shirtRgb)}
  ${xmlPart(`${refBase}_hd`, "Head", [1.4, 1.4, 1.4], [x, 4.8, z], skinRgb)}
  ${xmlPart(`${refBase}_la`, "LeftUpperArm", [0.8, 1.9, 0.8], [x - 1.45, 3.05, z], shirtRgb)}
  ${xmlPart(`${refBase}_ra`, "RightUpperArm", [0.8, 1.9, 0.8], [x + 1.45, 3.05, z], shirtRgb)}
  ${xmlPart(`${refBase}_ll`, "LeftLeg", [0.9, 2, 0.9], [x - 0.5, 1, z], [0.12, 0.15, 0.22])}
  ${xmlPart(`${refBase}_rl`, "RightLeg", [0.9, 2, 0.9], [x + 0.5, 1, z], [0.12, 0.15, 0.22])}
  <Item class="Humanoid" referent="${refBase}_hum">
    <Properties><string name="Name">Humanoid</string></Properties>
    <Item class="Animator" referent="${refBase}_ani"><Properties><string name="Name">Animator</string></Properties></Item>
  </Item>
</Item>`;
}

const PALETTE = [
  [0.12, 0.58, 0.62],
  [0.92, 0.42, 0.36],
  [0.96, 0.72, 0.22],
  [0.42, 0.52, 0.92],
];

export function buildRbxlxFromExport(exportDir, outFile) {
  const dir = path.resolve(exportDir);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "manifest.export.json"), "utf8"));
  const sbLuau = esc(fs.readFileSync(path.join(dir, "StoryboardData.luau"), "utf8"));
  const dirLuau = esc(fs.readFileSync(path.join(dir, "Director.server.luau"), "utf8"));
  const subLuau = esc(fs.readFileSync(path.join(dir, "SubtitleGui.client.luau"), "utf8"));

  const castIds = Array.isArray(meta.castIds) && meta.castIds.length ? meta.castIds : ["actor_0", "actor_1"];
  const actorXml = castIds
    .map((id, i) => xmlActor(id, `a_${i}`, (i - (castIds.length - 1) / 2) * 5.5, -i * 1.2, PALETTE[i % PALETTE.length]))
    .concat(xmlActor("shadow_bg", "a_shadow", 0, -18, [0.04, 0.05, 0.08], [0.04, 0.05, 0.08]))
    .join("\n");

  const xml = `<roblox version="4">
  <Item class="Workspace" referent="RBX_WS">
    <Properties><string name="Name">Workspace</string></Properties>
    ${xmlPart("p_floor", "CorridorFloor", [28, 1, 52], [0, -0.5, -6], [0.16, 0.18, 0.22])}
    ${xmlPart("p_wl", "WallLeft", [1, 12, 52], [-13, 6, -6], [0.24, 0.27, 0.34])}
    ${xmlPart("p_wr", "WallRight", [1, 12, 52], [13, 6, -6], [0.24, 0.27, 0.34])}
    ${xmlPart("p_wb", "WallBack", [28, 12, 1], [0, 6, -31], [0.2, 0.22, 0.28])}
    ${xmlPart("p_door", "Door404", [5, 8.5, 0.6], [0, 4.25, -30.2], [0.42, 0.24, 0.14])}
    ${xmlPart("p_box", "ParcelBox", [2.4, 1.8, 2.4], [-2.5, 0.9, -12], [0.68, 0.52, 0.32])}
    <Item class="Folder" referent="RBX_ACT">
      <Properties><string name="Name">Actors</string></Properties>
      ${actorXml}
    </Item>
  </Item>
  <Item class="Lighting" referent="RBX_LGT">
    <Properties>
      <string name="Name">Lighting</string>
      <float name="ClockTime">21.5</float>
      <float name="Brightness">1.1</float>
    </Properties>
  </Item>
  <Item class="ReplicatedStorage" referent="RBX_RS">
    <Properties><string name="Name">ReplicatedStorage</string></Properties>
    <Item class="ModuleScript" referent="RBX_SBD">
      <Properties>
        <string name="Name">StoryboardData</string>
        <ProtectedString name="Source">${sbLuau}</ProtectedString>
      </Properties>
    </Item>
  </Item>
  <Item class="ServerScriptService" referent="RBX_SSS">
    <Properties><string name="Name">ServerScriptService</string></Properties>
    <Item class="Script" referent="RBX_DIR">
      <Properties>
        <string name="Name">Director</string>
        <ProtectedString name="Source">${dirLuau}</ProtectedString>
      </Properties>
    </Item>
  </Item>
  <Item class="StarterPlayer" referent="RBX_SP">
    <Properties><string name="Name">StarterPlayer</string></Properties>
    <Item class="StarterPlayerScripts" referent="RBX_SPS">
      <Properties><string name="Name">StarterPlayerScripts</string></Properties>
      <Item class="LocalScript" referent="RBX_SUB">
        <Properties>
          <string name="Name">SubtitleGui</string>
          <ProtectedString name="Source">${subLuau}</ProtectedString>
        </Properties>
      </Item>
    </Item>
  </Item>
</roblox>
`;
  const target = path.resolve(outFile);
  fs.writeFileSync(target, xml, "utf8");
  return { outFile: target, bytes: Buffer.byteLength(xml, "utf8"), actors: [...castIds, "shadow_bg"] };
}
