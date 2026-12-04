import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFfmpeg } from "./synth.mjs";

const SAMPLE_RATE = 24000;
const LEAD_SEC = 0.3;
const GAP_SHOT_SEC = 0.22;
const TAIL_SEC = 1.4;

function decodePcm(ffmpeg, file) {
  const buf = execFileSync(
    ffmpeg,
    ["-loglevel", "error", "-i", file, "-f", "s16le", "-ac", "1", "-ar", String(SAMPLE_RATE), "pipe:1"],
    { maxBuffer: 1 << 28 }
  );
  return new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength >> 1).slice();
}

function trimSilence(pcm, threshold = 350, padSec = 0.03) {
  let a = 0;
  let b = pcm.length - 1;
  while (a < b && Math.abs(pcm[a]) < threshold) a++;
  while (b > a && Math.abs(pcm[b]) < threshold) b--;
  const pad = Math.round(padSec * SAMPLE_RATE);
  const startIdx = Math.max(0, a - pad);
  const endIdx = Math.min(pcm.length, b + pad + 1);
  return {
    pcm: pcm.subarray(startIdx, endIdx),
    skipSec: startIdx / SAMPLE_RATE,
  };
}

function applyTempo(ffmpeg, pcm, tempo) {
  const buf = execFileSync(
    ffmpeg,
    [
      "-loglevel", "error",
      "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", "1", "-i", "pipe:0",
      "-af", `atempo=${tempo}`,
      "-f", "s16le", "-ac", "1", "-ar", String(SAMPLE_RATE), "pipe:1",
    ],
    {
      input: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength),
      maxBuffer: 1 << 28,
    }
  );
  return new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength >> 1).slice();
}

function makeWavHeader(dataBytes) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SAMPLE_RATE, 24);
  h.writeUInt32LE(SAMPLE_RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

/**
 * LCS character alignment between display text and edge-tts WordBoundary events.
 */
function alignCharacters(displayText, wordEvents, chunkStart, chunkSaid, skipSec, tempo) {
  const plain = [...displayText];
  if (plain.length === 0) return [];

  const toAbs = (sec) => chunkStart + Math.max(0, sec - skipSec) / tempo;
  const spoken = [];
  for (const w of wordEvents) {
    const ch = [...(w.text || "")];
    ch.forEach((x, k) => {
      spoken.push({ x, t: toAbs(w.t + (w.d * k) / Math.max(1, ch.length)) });
    });
  }

  const disp = plain.map((x, k) => ({ x, k })).filter((o) => o.x.trim());
  const n = disp.length;
  const m = spoken.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));

  for (let a = n - 1; a >= 0; a--) {
    for (let b = m - 1; b >= 0; b--) {
      dp[a][b] = disp[a].x === spoken[b].x
        ? dp[a + 1][b + 1] + 1
        : Math.max(dp[a + 1][b], dp[a][b + 1]);
    }
  }

  const times = new Array(plain.length).fill(null);
  for (let a = 0, b = 0; a < n && b < m;) {
    if (disp[a].x === spoken[b].x) {
      times[disp[a].k] = spoken[b].t;
      a++;
      b++;
    } else if (dp[a + 1][b] >= dp[a][b + 1]) {
      a++;
    } else {
      b++;
    }
  }

  const matched = times.filter((v) => v != null).length;
  const frac = n > 0 ? matched / n : 0;

  if (frac < 0.5) {
    return plain.map((_, k) => +(chunkStart + (k / plain.length) * Math.max(0.05, chunkSaid - chunkStart - 0.05)).toFixed(3));
  }

  const knownIdx = times.map((v, k) => (v != null ? k : -1)).filter((k) => k >= 0);
  for (let k = 0; k < plain.length; k++) {
    if (times[k] == null) {
      const prev = knownIdx.filter((j) => j < k).pop();
      const next = knownIdx.find((j) => j > k);
      if (prev == null) times[k] = chunkStart;
      else if (next == null) times[k] = times[prev] + 0.04 * (k - prev);
      else times[k] = times[prev] + ((times[next] - times[prev]) * (k - prev)) / (next - prev);
    }
  }
  for (let k = 1; k < times.length; k++) {
    times[k] = Math.max(times[k], times[k - 1]);
  }
  return times.map((v) => +Math.min(v, chunkSaid).toFixed(3));
}

/**
 * Group per-character timestamps into segmented words using Intl.Segmenter("th").
 */
function buildWordTimings(displayText, charTimes, chunkEnd) {
  const seg = new Intl.Segmenter("th", { granularity: "word" });
  const words = [];
  let charOffset = 0;
  for (const part of seg.segment(displayText)) {
    const len = [...part.segment].length;
    if (part.segment.trim().length > 0 && len > 0) {
      const s = charTimes[charOffset] ?? 0;
      const nextStart = charTimes[charOffset + len];
      const e = nextStart != null ? Math.max(s + 0.04, nextStart) : Math.max(s + 0.04, chunkEnd);
      words.push({
        w: part.segment,
        s: +s.toFixed(3),
        e: +Math.min(e, chunkEnd).toFixed(3),
      });
    }
    charOffset += len;
  }
  return words;
}

/**
 * Align synthesized lines and speed up slow takes before building the voiceover and timing files.
 * @param {object} storyboard
 * @param {Array} synthLines
 * @param {string} projectDir
 * @param {{ tempo?: number }} [options]
 */
export function alignVoiceover(storyboard, synthLines, projectDir, options = {}) {
  const ffmpeg = resolveFfmpeg();
  const rateTarget = Number(storyboard.voice?.rateCharsPerSec ?? 14.4);
  const hushPauseSec = Number(storyboard.music?.hushPauseSec ?? 1.5);

  const clips = synthLines.map((l) => {
    const { pcm, skipSec } = trimSilence(decodePcm(ffmpeg, l.mp3));
    const words = JSON.parse(fs.readFileSync(l.json, "utf8"));
    return { ...l, pcm, skipSec, words };
  });

  const spokenLen = (cl) => [...cl.spokenText.replace(/\s/g, "")].length;
  const totalPcmSec = clips.reduce((acc, cl) => acc + cl.pcm.length / SAMPLE_RATE, 0);
  const totalChars = clips.reduce((acc, cl) => acc + spokenLen(cl), 0);
  const gapBudget = Math.max(0, clips.length - 1) * GAP_SHOT_SEC;

  const tempo = options.tempo
    ? Number(options.tempo)
    : rateTarget > 0
      ? +Math.min(1.5, Math.max(1, totalPcmSec / Math.max(0.5, totalChars / rateTarget - gapBudget))).toFixed(3)
      : 1;

  if (tempo !== 1) {
    for (const cl of clips) {
      cl.pcm = applyTempo(ffmpeg, cl.pcm, tempo);
    }
  }

  let cursor = LEAD_SEC;
  const hushWindows = [];
  const rawChunks = clips.map((cl, i) => {
    if (i > 0) cursor += GAP_SHOT_SEC;
    const pause = Number(cl.shot.pause) || 0;
    if (pause > 0) {
      const pStart = cursor;
      cursor += pause;
      if (pause >= hushPauseSec) {
        hushWindows.push({ start: +pStart.toFixed(3), end: +cursor.toFixed(3) });
      }
    }
    const start = cursor;
    cursor += cl.pcm.length / SAMPLE_RATE;
    return {
      key: cl.shot.key,
      shotId: cl.shot.id,
      start: +start.toFixed(3),
      said: +cursor.toFixed(3),
      end: +(cursor + 0.25).toFixed(3),
      clip: cl,
    };
  });

  const duration = +(cursor + TAIL_SEC).toFixed(2);

  const chunks = rawChunks.map((rc, index) => {
    const charTimes = alignCharacters(
      rc.clip.displayText,
      rc.clip.words,
      rc.start,
      rc.said,
      rc.clip.skipSec,
      tempo
    );
    const words = buildWordTimings(rc.clip.displayText, charTimes, rc.said);
    return {
      key: rc.key,
      shotId: rc.shotId,
      start: rc.start,
      end: Math.min(rc.end, rawChunks[index + 1]?.start ?? rc.end),
      words,
    };
  });

  // Mixdown PCM -> loudnorm voiceover.wav
  const totalSamples = new Int16Array(Math.ceil(duration * SAMPLE_RATE));
  rawChunks.forEach((rc) => {
    const offset = Math.round(rc.start * SAMPLE_RATE);
    const slice = rc.clip.pcm.subarray(0, Math.max(0, totalSamples.length - offset));
    totalSamples.set(slice, offset);
  });

  const voiceDir = path.join(projectDir, "assets", "voice");
  fs.mkdirSync(voiceDir, { recursive: true });
  const rawWav = path.join(os.tmpdir(), `le-vo-${process.pid}.wav`);
  const voiceoverPath = path.join(voiceDir, "voiceover.wav");

  fs.writeFileSync(rawWav, Buffer.concat([makeWavHeader(totalSamples.byteLength), Buffer.from(totalSamples.buffer)]));
  try {
    execFileSync(ffmpeg, [
      "-y", "-loglevel", "error",
      "-i", rawWav,
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
      "-ar", String(SAMPLE_RATE), "-ac", "1",
      voiceoverPath,
    ]);
  } finally {
    fs.rmSync(rawWav, { force: true });
  }

  const timing = { duration, tempo, chunks, hushWindows };
  const timingPath = path.join(projectDir, "timing.json");
  fs.writeFileSync(timingPath, JSON.stringify(timing, null, 2) + "\n", "utf8");

  return { timing, timingPath, voiceoverPath, tempo };
}
