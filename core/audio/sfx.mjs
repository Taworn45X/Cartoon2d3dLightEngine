import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFfmpeg } from "../tts/synth.mjs";
import { buildShotWindows } from "../render/shot-timeline.mjs";
import { normalizeActorSteps } from "../../styles/3d-diorama/interactions.js";
import { getRunMotion, isRunAction, RUN_STEP_SECONDS } from "../../styles/shared-motion.js";

const sine = (f) => `sin(2*PI*(${f})*t)`;
const slide = (f0, f1, d) => `sin(2*PI*(${f0}*t+(${f1 - f0})*t*t/(2*${d})))`;
const slideAt = (f0, f1, d, t0 = 0) =>
  t0 === 0
    ? slide(f0, f1, d)
    : `sin(2*PI*(${f0}*(t-${t0})+(${f1 - f0})*(t-${t0})*(t-${t0})/(2*${d})))`;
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
  footstep: { d: 0.13, e: `(0.7*${slide(132, 55, 0.13)}+0.48*${noise})*${decay(40)}`, af: "highpass=f=45,lowpass=f=1300", gain: 0.20, use: "running shoe contact" },
  coin:   { d: 0.34, e: `(${sine(steps([988, 1319], 0.08))}+0.3*${sine(steps([1976, 2637], 0.08))})*${decay(9)}`, gain: 0.22, use: "money / cost / coin clink" },
  sparkle: { d: 0.48, e: `(${sine(steps([1568, 2093, 2637, 3136], 0.08))}+0.25*${sine(steps([3136, 4186, 5274, 6272], 0.08))})*${decay(6)}`, gain: 0.19, use: "magic / insight shimmer" },
  stamp:  { d: 0.18, e: `(0.75*${slide(190, 62, 0.14)}+0.45*${noise}*${decay(45)})*${decay(24)}`, af: "lowpass=f=1800", gain: 0.34, use: "stamp slam / approval mark" },
  reveal: { d: 0.55, e: `(${slide(440, 880, 0.32)}+0.35*${sine(1319)}+0.2*${sine(1760)})*sin(PI*t/0.55)*${decay(3.5)}`, gain: 0.21, use: "stat card / fact reveal" },
  heart:  {
    d: 0.65,
    e: `(${slide(68, 36, 0.16)}*${decay(18)}+if(gte(t,0.24),0.78*${slideAt(58, 34, 0.16, 0.24)}*exp(-20*(t-0.24)),0))`,
    af: "lowpass=f=240",
    gain: 0.36,
    use: "heartbeat lub-dub pulse",
  },
  creak:  {
    d: 0.85,
    e: `(0.65*sin(2*PI*((380-150*t/0.85)*t+0.025*sin(2*PI*17*t)))+0.35*sin(2*PI*(760*t+0.04*sin(2*PI*23*t))))*sin(PI*t/0.85)*${decay(1.6)}`,
    af: "highpass=f=180,lowpass=f=2400",
    gain: 0.24,
    use: "eerie door or floorboard creak",
  },
  sting:  {
    d: 1.10,
    e: `(0.45*${sine(587.33)}+0.42*${sine(622.25)}+0.35*${sine(830.61)}+0.22*${sine(1661.22)})*${decay(3.2)}`,
    af: "highpass=f=260,lowpass=f=5200",
    gain: 0.28,
    use: "horror / twist shock sting",
  },
  boom:   {
    d: 1.20,
    e: `(0.80*${slide(110, 32, 0.45)}*${decay(2.8)}+0.55*${sine(42)}*${decay(2.2)}+0.45*${noise}*${decay(18)})`,
    af: "lowpass=f=320",
    gain: 0.40,
    use: "cinematic sub-bass impact / twist boom",
  },
};

export const VALID_SFX = Object.keys(SOUNDS);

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

/** Place procedural footsteps on the same global gait beats as 2D and 3D foot contacts. */
function resolveFootstepCues(storyboard, windows) {
  const is3D = storyboard.style === "3d-diorama" || storyboard.style === "2din3dland";
  const footsteps = new Map();
  for (const { shot, windowStart, windowEnd } of windows) {
    const shotDuration = windowEnd - windowStart;
    if (shotDuration <= 0) continue;
    for (const actor of shot.actors || []) {
      const steps = is3D
        ? normalizeActorSteps(actor, { x: 0, z: 0 })
        : [{
            type: actor.action,
            start: Number(actor.actionStart ?? 0),
            end: Number(actor.actionEnd ?? (actor.action === "run" ? 0.65 : 1)),
          }];
      for (const step of steps) {
        if (!isRunAction(step.type)) continue;
        const span = Math.max(0.001, step.end - step.start);
        const start = Math.max(windowStart, windowStart + step.start * shotDuration);
        const end = Math.min(windowEnd, windowStart + (step.start + span * (is3D ? 0.98 : 1)) * shotDuration);
        const firstBeat = Math.ceil(start / RUN_STEP_SECONDS - 1e-9);
        for (let beat = firstBeat; beat * RUN_STEP_SECONDS < end; beat++) {
          const beatTime = beat * RUN_STEP_SECONDS;
          const progress = ((beatTime - windowStart) / shotDuration - step.start) / span;
          const { effort } = getRunMotion(progress);
          if (effort < 0.05) continue;
          const gain = SOUNDS.footstep.gain * effort * (beat % 2 === 0 ? 1 : 0.84);
          const t = Number(beatTime.toFixed(3));
          if (gain <= (footsteps.get(t)?.gain ?? 0)) continue;
          const pan = actor.at === "left" ? -0.25 : actor.at === "right" ? 0.25 : 0;
          footsteps.set(t, { t, name: "footstep", pan, gain, why: `${shot.key} (${step.type})` });
        }
      }
    }
  }
  return [...footsteps.values()];
}

/**
 * Resolve SFX cues from storyboard shots + timing.json.
 * Supports: "knock@w:คำเน้น|L*0.8", "tick@0.4", or arrays.
 * @param {object} storyboard
 * @param {object} timing
 * @returns {Array<{ t: number, name: string, pan: number, gain: number, why: string }>}
 */
export function resolveSfxCues(storyboard, timing, windows = buildShotWindows(storyboard, timing)) {
  const chunkByKey = new Map(timing.chunks.map((c) => [c.key, c]));
  const cues = resolveFootstepCues(storyboard, windows);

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

  const windowByKey = new Map(windows.map((w) => [w.shot.key, w]));
  const seenCueKeys = new Set();
  const pushDedupedCue = (cue) => {
    const key = `${cue.name}@${Number(cue.t).toFixed(3)}`;
    if (seenCueKeys.has(key)) return;
    seenCueKeys.add(key);
    cues.push(cue);
  };

  const parseSfxSpec = (rawSpec) => {
    const [head, panSpec = ""] = String(rawSpec).split("|");
    const [name, off = ""] = head.split("@");
    const [panStr, gainStr] = panSpec.split("*");
    const pan = !panStr
      ? 0
      : panStr === "L"
        ? -0.7
        : panStr === "R"
          ? 0.7
          : Math.max(-1, Math.min(1, Number(panStr) || 0));
    const gainMul = gainStr !== undefined ? Number(gainStr) || 1 : 1;
    return { name, off, pan, gainMul };
  };

  storyboard.shots.forEach((shot, idx) => {
    const win = windowByKey.get(shot.key) || windows[idx] || null;
    const chunk = chunkByKey.get(shot.key) || win?.chunk || null;
    const explicitNames = new Set();

    if (shot.sfx) {
      const specs = Array.isArray(shot.sfx) ? shot.sfx : [shot.sfx];
      for (const rawSpec of specs) {
        const { name, off, pan, gainMul } = parseSfxSpec(rawSpec);
        if (!SOUNDS[name]) {
          throw new Error(`Shot "${shot.key}": unknown sfx "${name}". Allowed: ${Object.keys(SOUNDS).join(", ")}`);
        }
        explicitNames.add(name);
        if (!chunk) continue;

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

        pushDedupedCue({
          t: +Math.max(0, t).toFixed(3),
          name,
          pan,
          gain: +(SOUNDS[name].gain * gainMul).toFixed(3),
          why: `${shot.key} (${rawSpec})`,
        });
      }
    }

    // Semantic auto-cue hooks (deduplicated against explicit shot.sfx)
    const windowStart = win ? win.windowStart : (chunk ? chunk.start : 0);
    const windowEnd = win ? win.windowEnd : (chunk ? chunk.end : windowStart + 3);
    const shotDuration = Math.max(0.05, windowEnd - windowStart);
    const clampCueTime = (val) => +Math.max(0, Math.min(windowEnd, val)).toFixed(3);

    // Bridge v2 shot.events[].sfx into mixer cues at start + at * (end - start)
    if (Array.isArray(shot.events)) {
      for (const ev of shot.events) {
        if (!ev || typeof ev.sfx !== "string" || !ev.sfx.trim()) continue;
        const { name, pan, gainMul } = parseSfxSpec(ev.sfx.trim());
        if (!SOUNDS[name]) {
          throw new Error(`Shot "${shot.key}": unknown event sfx "${name}". Allowed: ${Object.keys(SOUNDS).join(", ")}`);
        }
        const atNorm = Math.max(0, Math.min(1, Number(ev.at ?? 0) || 0));
        const t = clampCueTime(windowStart + atNorm * (windowEnd - windowStart));
        explicitNames.add(name);
        pushDedupedCue({
          t,
          name,
          pan,
          gain: +(SOUNDS[name].gain * gainMul).toFixed(3),
          why: `${shot.key} (event:${ev.type || "event"}:${ev.sfx.trim()})`,
        });
      }
    }

    const hudCards = [shot.statCard, shot.rankCard, shot.factToast].filter(
      (c) => c && typeof c === "object" && !Array.isArray(c)
    );
    if (hudCards.length > 0 && !explicitNames.has("reveal") && !explicitNames.has("pop")) {
      const cardAt = Math.min(...hudCards.map((c) => Math.max(0, Math.min(1, Number(c.at ?? 0) || 0))));
      cues.push({
        t: clampCueTime(windowStart + cardAt * shotDuration),
        name: "reveal",
        pan: 0,
        gain: +(SOUNDS.reveal.gain * 0.9).toFixed(3),
        why: `${shot.key} (auto:hud-card)`,
      });
    }

    if (shot.contextHud && typeof shot.contextHud.time === "string" && shot.contextHud.time.trim().length > 0) {
      if (!explicitNames.has("tick")) {
        cues.push({
          t: clampCueTime(windowStart),
          name: "tick",
          pan: 0,
          gain: +(SOUNDS.tick.gain * 0.85).toFixed(3),
          why: `${shot.key} (auto:contextHud.time)`,
        });
      }
    }

    if (shot.twist === true) {
      const twistBase = chunk ? chunk.start : windowStart;
      if (!explicitNames.has("boom")) {
        cues.push({
          t: clampCueTime(twistBase),
          name: "boom",
          pan: 0,
          gain: SOUNDS.boom.gain,
          why: `${shot.key} (auto:twist)`,
        });
      }
      if (!explicitNames.has("sting")) {
        cues.push({
          t: clampCueTime(twistBase + 0.06),
          name: "sting",
          pan: 0,
          gain: SOUNDS.sting.gain,
          why: `${shot.key} (auto:twist)`,
        });
      }
    }
  });

  return cues.sort((a, b) => a.t - b.t);
}
