import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFfmpeg } from "../tts/synth.mjs";
import { buildShotWindows } from "../render/shot-timeline.mjs";
import { ambienceTrack, resolveAmbienceSpans } from "./ambience.mjs";
import { buildSounds, resolveSfxCues } from "./sfx.mjs";

export const MUSIC_MOOD_EXPR = {
  dread:
    "(0.22*sin(2*PI*46*t)+0.20*sin(2*PI*47.2*t)+0.11*sin(2*PI*92.5*t)+0.08*sin(2*PI*130.81*t))*(0.62+0.38*sin(2*PI*0.28*t+0.4*sin(2*PI*0.09*t)))+0.06*(random(0)*2-1)*(0.55+0.45*sin(2*PI*0.35*t))",
  hollow:
    "(0.20*sin(2*PI*110*t)+0.14*sin(2*PI*164.81*t)+0.10*sin(2*PI*220*t))*(0.75+0.25*sin(2*PI*0.75*t))",
  calm:
    "(0.16*sin(2*PI*110*t)+0.12*sin(2*PI*110.4*t)+0.12*sin(2*PI*164.81*t)+0.09*sin(2*PI*220*t)+0.07*sin(2*PI*246.94*t)+0.06*sin(2*PI*277.18*t))*(0.72+0.28*sin(2*PI*0.18*t))+0.07*sin(2*PI*(329.63+110*eq(mod(floor(t/2),2),1))*t)*exp(-2.2*mod(t,2))*(1-exp(-18*mod(t,2)))",
  playful:
    "(0.15*sin(2*PI*(261.63*(1+0.122*eq(mod(floor(t*2),4),1)+0.25*eq(mod(floor(t*2),4),2)))*t)+0.11*sin(2*PI*329.63*t)+0.08*sin(2*PI*392*t))*(0.55+0.45*abs(sin(2*PI*t)))",
};

export const MUSIC_MOOD_FILTER = {
  dread: "highpass=f=28,lowpass=f=520",
  hollow: "lowpass=f=1800",
  calm: "highpass=f=60,lowpass=f=1400",
  playful: "lowpass=f=1800",
};

/**
 * Mix voiceover, ducked music and scene audio, and authored pan/gain SFX into mix.wav.
 * @param {object} storyboard
 * @param {object} timing
 * @param {string} projectDir
 * @param {string} voiceoverPath
 * @returns {{ mixPath: string, cues: Array }}
 */
export function mixAudio(storyboard, timing, projectDir, voiceoverPath, options = {}) {
  const ffmpeg = resolveFfmpeg();
  const sfxDir = path.join(projectDir, "assets", "sfx");
  const windows = buildShotWindows(storyboard, timing);
  const cues = resolveSfxCues(storyboard, timing, windows);
  const ambience = resolveAmbienceSpans(windows);
  const hasSceneAudio = ambience.length > 0 || cues.some(({ name }) => name === "footstep");
  const neededSounds = [...new Set(cues.map((c) => c.name))];
  if (neededSounds.length > 0) {
    buildSounds(sfxDir, neededSounds);
  }

  const duration = Math.max(0.5, Number(timing.duration) || 3);
  const musicMood = storyboard.music?.mood || "none";
  const musicLevel = Number(storyboard.music?.level ?? 0.18);
  const hasMusic = musicMood !== "none" && musicLevel > 0 && Boolean(MUSIC_MOOD_EXPR[musicMood]);
  const mixPath = path.join(projectDir, "mix.wav");

  const inputs = ["-i", voiceoverPath];
  const filterParts = [];

  // Voice stays on the main bus and also controls music and scene audio ducking.
  const voiceFilter = `[0:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${duration}`;
  const voiceLabels = ["[vo_mix]"];
  if (hasMusic) voiceLabels.push("[vo_sc]");
  if (hasSceneAudio) voiceLabels.push("[vo_scene]");
  const split = voiceLabels.length > 1 ? `,asplit=${voiceLabels.length}` : "";
  filterParts.push(`${voiceFilter}${split}${voiceLabels.join("")}`);

  const mixLabels = ["[vo_mix]"];
  const sceneLabels = [];
  let nextInputIdx = 1;

  // Optional procedural music bed with hushWindows + sidechaincompress
  if (hasMusic) {
    const expr = MUSIC_MOOD_EXPR[musicMood];
    inputs.push("-f", "lavfi", "-i", `aevalsrc='${expr}':s=44100:d=${duration}`);
    const mIdx = nextInputIdx++;
    const hushExprs = (timing.hushWindows || []).map(
      (w) => `volume=enable='between(t,${w.start},${w.end})':volume=0.12`
    );
    const hushChain = hushExprs.length ? `,${hushExprs.join(",")}` : "";
    const fadeOutSt = Math.max(0, duration - 0.8).toFixed(3);
    const moodFilter = MUSIC_MOOD_FILTER[musicMood] || "lowpass=f=1800";
    filterParts.push(
      `[${mIdx}:a]${moodFilter},volume=${musicLevel}${hushChain},afade=t=in:d=0.4,afade=t=out:st=${fadeOutSt}:d=0.8[bed_raw]`
    );
    filterParts.push(
      "[bed_raw][vo_sc]sidechaincompress=threshold=0.02:ratio=6:attack=25:release=280[bed_ducked]"
    );
    mixLabels.push("[bed_ducked]");
  }

  // Split each sample once and delay the copies onto their cue times.
  for (const name of neededSounds) {
    const matches = cues.filter((cue) => cue.name === name);
    inputs.push("-i", path.join(sfxDir, `${name}.wav`));
    const inputIndex = nextInputIdx++;
    const sourceLabels = matches.map((_, i) => `[src_${inputIndex}_${i}]`);
    if (matches.length > 1) {
      filterParts.push(`[${inputIndex}:a]asplit=${matches.length}${sourceLabels.join("")}`);
    } else {
      sourceLabels[0] = `[${inputIndex}:a]`;
    }
    matches.forEach((cue, i) => {
      const delayMs = Math.max(0, Math.round(cue.t * 1000));
      const leftGain = +(cue.gain * (1 - Math.max(0, cue.pan))).toFixed(3);
      const rightGain = +(cue.gain * (1 + Math.min(0, cue.pan))).toFixed(3);
      const label = `[sfx_${inputIndex}_${i}]`;
      filterParts.push(
        `${sourceLabels[i]}aresample=44100,pan=stereo|c0=${leftGain}*c0|c1=${rightGain}*c1,adelay=${delayMs}|${delayMs}${label}`
      );
      if (name === "footstep") sceneLabels.push(label);
      else mixLabels.push(label);
    });
  }

  ambience.forEach((span, i) => {
    const track = ambienceTrack(span, i, nextInputIdx++);
    inputs.push("-f", "lavfi", "-i", track.source);
    filterParts.push(track.filter);
    sceneLabels.push(track.label);
  });

  if (hasSceneAudio) {
    let sceneBus = sceneLabels[0];
    if (sceneLabels.length > 1) {
      sceneBus = "[scene_raw]";
      filterParts.push(`${sceneLabels.join("")}amix=inputs=${sceneLabels.length}:normalize=0${sceneBus}`);
    }
    filterParts.push(
      `${sceneBus}[vo_scene]sidechaincompress=threshold=0.02:ratio=8:attack=10:release=180[scene_ducked]`
    );
    mixLabels.push("[scene_ducked]");
  }

  const loudnormFilter = options.loudnorm === false ? "" : "loudnorm=I=-14:TP=-1.5:LRA=7,";
  filterParts.push(
    `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:normalize=0,${loudnormFilter}alimiter=limit=0.95[out]`
  );

  // A filter script keeps long runs of timed cues within the Windows process argument limit.
  const tempDir = fs.mkdtempSync(path.join(projectDir, ".mix-"));
  try {
    const tempMix = path.join(tempDir, "mix.wav");
    const filterGraph = filterParts.join(";");
    let filterArgs = ["-filter_complex", filterGraph];
    if (process.platform === "win32" && filterGraph.length > 16000) {
      const filterPath = path.join(tempDir, "filters.txt");
      fs.writeFileSync(filterPath, filterGraph, "utf8");
      const help = execFileSync(ffmpeg, ["-hide_banner", "-h", "full"], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
      const fileOption = help.includes("-filter_complex_script") ? "-filter_complex_script" : "-/filter_complex";
      filterArgs = [fileOption, filterPath];
    }
    execFileSync(ffmpeg, [
      "-y", "-loglevel", "error",
      ...inputs,
      ...filterArgs,
      "-map", "[out]",
      "-ar", "44100", "-ac", "2",
      "-t", String(duration),
      tempMix,
    ]);
    fs.renameSync(tempMix, mixPath);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  return { mixPath, cues };
}
