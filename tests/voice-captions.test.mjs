import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { alignVoiceover } from "../core/tts/align.mjs";
import { resolveFfmpeg } from "../core/tts/synth.mjs";
import { writeSrt } from "../core/tts/srt.mjs";

const thaiLine = "[มินท์]เห็นกล่องของขวัญวางอยู่บนโต๊ะ เธอจึงเดินไปหยิบกล่องแล้วส่งให้เพื่อน";

test("long Thai lines produce short SRT cues anchored to speech", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-caption-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storyboard = { shots: [{ key: "b1", id: "s1", t: thaiLine }] };
  const timing = { chunks: [{ key: "b1", start: 1, end: 6, words: [
    { w: "มินท์", s: 1, e: 1.2 }, { w: "เห็น", s: 1.2, e: 1.4 },
    { w: "กล่อง", s: 1.4, e: 1.6 }, { w: "ของขวัญ", s: 1.8, e: 2.2 },
  ] }] };
  const out = path.join(dir, "test.srt");
  writeSrt(storyboard, timing, out);
  const cues = fs.readFileSync(out, "utf8").trim().split("\n\n");
  assert.ok(cues.length >= 4);
  assert.match(cues[0], /00:00:01,000 --> 00:00:01,800\nมินท์เห็นกล่อง$/);
  assert.ok(cues.every((cue) => cue.split("\n")[2].length <= 26));
  const combined = cues.map((cue) => cue.split("\n")[2]).join("").replace(/\s/g, "");
  assert.equal(combined, thaiLine.replace(/[\s\[\]]/g, ""));
});

test("automatic voice alignment preserves a take faster than the requested rate", (t) => {
  let ffmpeg;
  try {
    ffmpeg = resolveFfmpeg();
  } catch {
    return t.skip("ffmpeg unavailable");
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-voice-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, "take.wav");
  const words = path.join(dir, "words.json");
  execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.25", source]);
  fs.writeFileSync(words, "[]");
  const shots = [{ shot: { key: "line", id: "s1" }, mp3: source, json: words, displayText: thaiLine, spokenText: thaiLine }];
  const storyboard = { voice: { rateCharsPerSec: 14.4 } };
  assert.equal(alignVoiceover(storyboard, shots, dir).tempo, 1);
  assert.equal(alignVoiceover(storyboard, shots, dir, { tempo: 0.9 }).tempo, 0.9);
});

test("Thai Edge TTS jobs reach the synthesizer intact with a non-UTF-8 Python console", (t) => {
  const python = ["python", "python3"].find((cmd) => spawnSync(cmd, ["--version"]).status === 0);
  if (!python) return t.skip("Python unavailable");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-edge-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("../core/tts/edge_synth.py", import.meta.url));
  const bootstrap = `
import asyncio, runpy, sys, types
class Communicate:
    def __init__(self, text, *args, **kwargs):
        assert text == "\\u0e2b\\u0e19\\u0e32\\u0e27\\u0e21\\u0e32\\u0e01"
    async def stream(self):
        yield {"type": "audio", "data": b"mock audio"}
async def no_delay(*args):
    pass
asyncio.sleep = no_delay
sys.modules["edge_tts"] = types.SimpleNamespace(Communicate=Communicate)
runpy.run_path(sys.argv[1], run_name="__main__")
`;
  const job = { text: "หนาวมาก", voice: "th-TH-NiwatNeural", mp3: "take.mp3", json: "take.json" };
  const result = spawnSync(python, ["-c", bootstrap, script], {
    cwd: dir,
    encoding: "utf8",
    input: JSON.stringify({ jobs: [job] }),
    env: { ...process.env, PYTHONIOENCODING: "ascii:surrogateescape" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(dir, job.mp3), "utf8"), "mock audio");
});
