// Procedural room tones colored to keep the dialogue range clear.
const fanNoise = "(random(0)*2-1)";
const OFFICE = {
  signal: `0.27*${fanNoise}+0.023*sin(2*PI*50*t)+0.01*sin(2*PI*100*t)`,
  filter: "highpass=f=45,lowpass=f=480",
};
const AMBIENCE = new Map([
  ["alley", {
    signal: `0.5*${fanNoise}*(0.68+0.18*sin(2*PI*0.47*t)+0.14*sin(2*PI*2.33*t))`,
    filter: "highpass=f=500,lowpass=f=4400",
  }],
  ["office", OFFICE],
  ["detective_office", OFFICE],
  ["convenience_store", {
    signal: `0.20*${fanNoise}+(0.056*sin(2*PI*50*t)+0.031*sin(2*PI*150*t)+0.013*sin(2*PI*200*t))*(0.86+0.14*sin(2*PI*0.68*t))`,
    filter: "highpass=f=45,lowpass=f=720",
  }],
  ["thai_market", {
    signal: `0.36*${fanNoise}*(0.62+0.20*sin(2*PI*0.61*t)+0.18*sin(2*PI*1.73*t))+0.018*sin(2*PI*100*t)`,
    filter: "highpass=f=180,lowpass=f=2200",
  }],
]);

/** Gather uninterrupted spans of the same room tone from the video shot windows. */
export function resolveAmbienceSpans(windows) {
  const spans = [];
  for (const { shot, windowStart: start, windowEnd: end } of windows) {
    const profile = AMBIENCE.get(shot.scene);
    if (!profile || end <= start) continue;
    const previous = spans.at(-1);
    if (previous?.profile === profile && previous.end === start) {
      previous.end = end;
    } else {
      spans.push({ start, end, profile });
    }
  }
  return spans;
}

/** Prepare a delayed -20 LUFS ambience source with short fades at scene boundaries. */
export function ambienceTrack({ start, end, profile }, index, inputIndex) {
  const duration = end - start;
  const fade = Math.min(0.12, duration / 3);
  const delay = Math.round(start * 1000);
  const label = `[ambience_${index}]`;
  // Loudness measurement requires 400 ms blocks. Always normalize at least three seconds before trimming.
  const source = `aevalsrc='${profile.signal}':s=44100:d=${Math.max(3, duration)}`;
  const filters = [
    profile.filter,
    "aformat=channel_layouts=stereo",
    "loudnorm=I=-20:TP=-7:LRA=7",
    "aresample=44100",
    `atrim=duration=${duration}`,
    `afade=t=in:d=${fade}`,
    `afade=t=out:st=${duration - fade}:d=${fade}`,
    `adelay=${delay}:all=1`,
  ];
  return { source, label, filter: `[${inputIndex}:a]${filters.join(",")}${label}` };
}
