import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFfmpeg } from "../tts/synth.mjs";
import { buildSounds, resolveSfxCues } from "./sfx.mjs";

const MUSIC_MOOD_EXPR = {
  dread:   "0.25*sin(2*PI*55*t)+0.18*sin(2*PI*82.4*t)+0.08*(random(0)*2-1)",
  hollow:  "0.22*sin(2*PI*110*t)+0.15*sin(2*PI*164.8*t)",
  calm:    "0.20*sin(2*PI*220*t)+0.12*sin(2*PI*277.18*t)+0.08*sin(2*PI*329.63*t)",
  playful: "0.18*sin(2*PI*261.63*t)+0.12*sin(2*PI*329.63*t)+0.08*sin(2*PI*392*t)",
};

/**
 * Mix voiceover.wav + procedural music bed (with hushWindows + sidechaincompress) + pan/gain SFX -> mix.wav.
 * @param {object} storyboard
 * @param {object} timing
 * @param {string} projectDir
 * @param {string} voiceoverPath
 * @returns {{ mixPath: string, cues: Array }}
 */
export function mixAudio(storyboard, timing, projectDir, voiceoverPath) {
  const ffmpeg = resolveFfmpeg();
  const sfxDir = path.join(projectDir, "assets", "sfx");
  const cues = resolveSfxCues(storyboard, timing);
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

  // Input 0: voiceover mono -> stereo 44.1kHz, split for sidechain + final mix
  filterParts.push("[0:a]aresample=44100,aformat=channel_layouts=stereo,asplit=2[vo_mix][vo_sc]");

  const mixLabels = ["[vo_mix]"];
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
    filterParts.push(
      `[${mIdx}:a]lowpass=f=1800,volume=${musicLevel}${hushChain},afade=t=in:d=0.4,afade=t=out:st=${fadeOutSt}:d=0.8[bed_raw]`
    );
    filterParts.push(
      `[bed_raw][vo_sc]sidechaincompress=threshold=0.02:ratio=6:attack=25:release=280[bed_ducked]`
    );
    mixLabels.push("[bed_ducked]");
  } else {
    // Keep [vo_sc] consumed cleanly if no music bed
    filterParts.push("[vo_sc]anullsink");
  }

  // SFX cues with adelay + stereo pan + gain
  cues.forEach((cue, i) => {
    const wavPath = path.join(sfxDir, `${cue.name}.wav`);
    inputs.push("-i", wavPath);
    const idx = nextInputIdx++;
    const delayMs = Math.max(0, Math.round(cue.t * 1000));
    const leftGain = +(cue.gain * (1 - Math.max(0, cue.pan))).toFixed(3);
    const rightGain = +(cue.gain * (1 + Math.min(0, cue.pan))).toFixed(3);
    const label = `[sfx_${i}]`;
    filterParts.push(
      `[${idx}:a]aresample=44100,pan=stereo|c0=${leftGain}*c0|c1=${rightGain}*c1,adelay=${delayMs}|${delayMs}${label}`
    );
    mixLabels.push(label);
  });

  filterParts.push(
    `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:normalize=0,alimiter=limit=0.95[out]`
  );

  execFileSync(ffmpeg, [
    "-y", "-loglevel", "error",
    ...inputs,
    "-filter_complex", filterParts.join(";"),
    "-map", "[out]",
    "-ar", "44100", "-ac", "2",
    "-t", String(duration),
    mixPath,
  ]);

  return { mixPath, cues };
}
