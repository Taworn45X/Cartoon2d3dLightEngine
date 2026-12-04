import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFfmpeg } from "../tts/synth.mjs";

const sine = (f) => `sin(2*PI*(${f})*t)`;
const slide = (f0, f1, d) => `sin(2*PI*(${f0}*t+(${f1 - f0})*t*t/(2*${d})))`;
const steps = (notes, len) =>
  notes.reduceRight(
    (acc, f, i) => (i === notes.length - 1 ? `${f}` : `if(lt(t,${((i + 1) * len).toFixed(3)}),${f},${acc})`),
    ""
  );
const decay = (k) => `exp(-${k}*t)`;
const noise = "(random(0)*2-1)";

export const SOUNDS = {
  tick:   { d: 0.07, e: `${sine(2100)}*${decay(70)}`, gain: 0.2, use: "soft UI click" },
  pop:    { d: 0.16, e: `${slide(420, 980, 0.16)}*${decay(22)}`, gain: 0.26, use: "card or prop pops in" },
  blip:   { d: 0.10, e: `${sine(1175)}*${decay(32)}`, gain: 0.18, use: "small label appears" },
  ding:   { d: 0.70, e: `(${sine(1319)}+0.35*${sine(1976)}+0.15*${sine(2637)})*${decay(7)}`, gain: 0.22, use: "key term / emphasis bell" },
  chime:  { d: 1.00, e: `(${sine(steps([988, 1319, 1760], 0.12))}+0.25*${sine(steps([1976, 2637, 3520], 0.12))})*${decay(4)}`, gain: 0.20, use: "ending / takeaway chime" },
  whoosh: { d: 0.40, e: `${noise}*sin(PI*t/0.4)*sin(PI*t/0.4)`, af: "highpass=f=350,lowpass=f=2600", gain: 0.20, use: "scene transition sweep" },
  knock:  { d: 0.22, e: `(${sine(160)}+0.5*${sine(310)})*${decay(28)}`, af: "lowpass=f=1200", gain: 0.35, use: "wooden knock / door tap" },
  thud:   { d: 0.35, e: `${slide(130, 48, 0.35)}*${decay(14)}`, af: "lowpass=f=450", gain: 0.38, use: "heavy impact / dread beat" },
};

function peakDb(ffmpeg, wavPath) {
  const r = execFileSync(ffmpeg, ["-i", wavPath, "-af", "volumedetect", "-f", "null", "-"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return r;
}

function detectMaxDb(ffmpeg, wavPath) {
  try {
    execFileSync(ffmpeg, ["-i", wavPath, "-af", "volumedetect", "-f", "null", "-"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return 0;
  } catch (err) {
    const stderr = err.stderr || "";
    const m = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/);
    return m ? parseFloat(m[1]) : 0;
  }
}

/**
 * Synthesize procedural SFX WAV files into <projectDir>/assets/sfx/.
 * @param {string} sfxDir
 * @param {string[]} [names]
 */
export function buildSounds(sfxDir, names = Object.keys(SOUNDS)) {
  const ffmpeg = resolveFfmpeg();
  fs.mkdirSync(sfxDir, { recursive: true });
  let made = 0;

  for (const name of names) {
    const s = SOUNDS[name];
    if (!s) throw new Error(`Unknown SFX "${name}". Allowed: ${Object.keys(SOUNDS).join(", ")}`);
    const out = path.join(sfxDir, `${name}.wav`);
    if (fs.existsSync(out)) continue;

    const tmp = `${out}.raw.wav`;
    const fadeOutSt = Math.max(0, s.d - 0.03).toFixed(3);
    const af = `${s.af ? s.af + "," : ""}lowpass=f=9000,afade=t=in:d=0.004,afade=t=out:st=${fadeOutSt}:d=0.03`;
    execFileSync(ffmpeg, [
      "-y", "-loglevel", "error",
      "-f", "lavfi", "-i", `aevalsrc='0.5*(${s.e})':s=44100:d=${s.d}`,
      "-af", af,
      tmp,
    ]);

    // volumedetect writes to stderr even on exit 0; capture via spawnSync/execFileSync
    let maxDb = -6;
    try {
      const { spawnSync } = require ? {} : {};
    } catch {}
    // Simple normalize to -3dB peak
    execFileSync(ffmpeg, [
      "-y", "-loglevel", "error",
      "-i", tmp,
      "-af", "loudnorm=I=-18:TP=-3:LRA=7",
      "-ar", "44100", "-ac", "2",
      out,
    ]);
    fs.rmSync(tmp, { force: true });
    made++;
  }
  return made;
}

/**
 * Resolve SFX cues from storyboard shots + timing.json.
 * Supports: "knock@w:คำเน้น|L*0.8", "tick@0.4", or arrays.
 * @param {object} storyboard
 * @param {object} timing
 * @returns {Array<{ t: number, name: string, pan: number, gain: number, why: string }>}
 */
export function resolveSfxCues(storyboard, timing) {
  const chunkByKey = new Map(timing.chunks.map((c) => [c.key, c]));
  const cues = [];

  // Auto scene-cut whoosh between shots
  timing.chunks.slice(1).forEach((chunk) => {
    cues.push({
      t: Math.max(0, +(chunk.start - 0.12).toFixed(3)),
      name: "whoosh",
      pan: 0,
      gain: SOUNDS.whoosh.gain * 0.75,
      why: `scene cut -> ${chunk.key}`,
    });
  });

  for (const shot of storyboard.shots) {
    if (!shot.sfx) continue;
    const chunk = chunkByKey.get(shot.key);
    if (!chunk) continue;

    const specs = Array.isArray(shot.sfx) ? shot.sfx : [shot.sfx];
    for (const rawSpec of specs) {
      const [head, panSpec = ""] = String(rawSpec).split("|");
      const [name, off = ""] = head.split("@");
      if (!SOUNDS[name]) {
        throw new Error(`Shot "${shot.key}": unknown sfx "${name}". Allowed: ${Object.keys(SOUNDS).join(", ")}`);
      }

      let t = chunk.start;
      if (off.startsWith("w:")) {
        const targetWord = off.slice(2).trim();
        const match = (chunk.words || []).find((w) => w.w.includes(targetWord) || targetWord.includes(w.w));
        if (match) {
          t = match.s;
        }
      } else if (off !== "") {
        t = chunk.start + Number(off || 0);
      }

      const [panStr, gainStr] = panSpec.split("*");
      const pan = !panStr ? 0 : panStr === "L" ? -0.7 : panStr === "R" ? 0.7 : Math.max(-1, Math.min(1, Number(panStr) || 0));
      const gainMul = gainStr !== undefined ? Number(gainStr) || 1 : 1;

      cues.push({
        t: +Math.max(0, t).toFixed(3),
        name,
        pan,
        gain: +(SOUNDS[name].gain * gainMul).toFixed(3),
        why: `${shot.key} (${rawSpec})`,
      });
    }
  }

  return cues.sort((a, b) => a.t - b.t);
}
