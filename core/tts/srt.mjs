import fs from "node:fs";
import { buildCaptionCues } from "../render/subtitles.mjs";
import { resolveSubtitleLang } from "../render/ass-subtitles.mjs";

function formatSrtTime(seconds) {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(msTotal / 3600000);
  const mins = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return (
    String(hrs).padStart(2, "0") + ":" +
    String(mins).padStart(2, "0") + ":" +
    String(secs).padStart(2, "0") + "," +
    String(ms).padStart(3, "0")
  );
}

/**
 * Generate a .th_TH.srt subtitle file from storyboard + timing.json.
 * @param {object} storyboard
 * @param {object} timing
 * @param {string} outPath
 * @returns {string}
 */
export function writeSrt(storyboard, timing, outPath) {
  const shotByKey = new Map(storyboard.shots.map((s) => [s.key, s]));
  const shotById = new Map(storyboard.shots.map((s) => [s.id, s]));
  const cues = timing.chunks.flatMap((chunk) => {
    const shot = shotByKey.get(chunk.key) || shotById.get(chunk.shotId);
    const lang = resolveSubtitleLang(storyboard, shot?.t);
    return buildCaptionCues(shot?.t, chunk, { lang });
  });
  const blocks = cues.map((cue, idx) => (
    `${idx + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${cue.text}\n`
  ));
  const content = blocks.join("\n");
  fs.writeFileSync(outPath, content, "utf8");
  return outPath;
}
