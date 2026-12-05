import fs from "node:fs";

/**
 * Extract a per-frame normalized RMS amplitude envelope from a 16-bit PCM WAV file.
 * Returns an array of rounded floats in [0, 1] (one per video frame at `fps`),
 * or [] if the file is missing, unreadable, or not a valid 16-bit PCM WAV.
 *
 * @param {string} wavPath
 * @param {number} [fps=30]
 * @returns {number[]}
 */
export function extractWavEnvelope(wavPath, fps = 30) {
  if (!wavPath || !fs.existsSync(wavPath)) return [];
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;

  let buf;
  try {
    buf = fs.readFileSync(wavPath);
  } catch {
    return [];
  }

  if (buf.length < 44) return [];
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return [];
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let pcmOffset = -1;
  let pcmLength = 0;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;

    if (chunkId === "fmt " && chunkSize >= 16 && dataStart + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(dataStart);
      numChannels = buf.readUInt16LE(dataStart + 2);
      sampleRate = buf.readUInt32LE(dataStart + 4);
      bitsPerSample = buf.readUInt16LE(dataStart + 14);
    } else if (chunkId === "data") {
      pcmOffset = dataStart;
      pcmLength = Math.min(chunkSize, Math.max(0, buf.length - dataStart));
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize === 0 && chunkSize === 0) {
      offset = dataStart;
    } else {
      offset = dataStart + paddedSize;
    }
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || numChannels < 1 || sampleRate <= 0 || pcmOffset < 0 || pcmLength < 2) {
    return [];
  }

  const bytesPerFrame = 2 * numChannels;
  const totalSamples = Math.floor(pcmLength / bytesPerFrame);
  if (totalSamples <= 0) return [];

  const samplesPerVideoFrame = sampleRate / safeFps;
  const totalVideoFrames = Math.ceil(totalSamples / samplesPerVideoFrame);
  const rawRms = new Array(totalVideoFrames);
  let maxRms = 0;

  for (let f = 0; f < totalVideoFrames; f++) {
    const startSample = Math.floor(f * samplesPerVideoFrame);
    const endSample = Math.min(totalSamples, Math.floor((f + 1) * samplesPerVideoFrame));
    if (endSample <= startSample) {
      rawRms[f] = 0;
      continue;
    }

    let sumSq = 0;
    let count = 0;
    for (let s = startSample; s < endSample; s++) {
      const sampleBase = pcmOffset + s * bytesPerFrame;
      for (let ch = 0; ch < numChannels; ch++) {
        const val = buf.readInt16LE(sampleBase + ch * 2) / 32768;
        sumSq += val * val;
        count++;
      }
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawRms[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  if (maxRms <= 1e-6) {
    return rawRms.map(() => 0);
  }

  // Light peak normalization: avoid boosting near-silence floor to 1.0
  const norm = Math.max(maxRms, 0.05);
  return rawRms.map((r) => Math.round(Math.min(1, Math.max(0, r / norm)) * 100) / 100);
}
