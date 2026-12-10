#!/usr/bin/env python3
"""MakHamTTS (Kokoro-82M Thai ONNX) batch synthesis for Cartoon2d3dLightEngine.

stdin: {"jobs": [{"voice": "paradee", "text": "...", "rate": "+0%", "mp3": "/path/line.mp3", "json": "/path/line.json"}], "ffmpeg": "ffmpeg"}
Each job writes the MP3 (24 kHz mono) and an empty WordBoundary JSON `[]` so `align.mjs` uses proportional Thai word timing.
"""
import json
import os
import re
import subprocess
import sys

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

try:
    import numpy as np
    import onnxruntime as ort
    from huggingface_hub import hf_hub_download
    from fastthaig2p import G2P, ipa_to_kokoro
except ImportError as exc:
    sys.stderr.write(
        f"MakHamTTS dependencies missing ({exc}). Install with: "
        "pip install onnxruntime huggingface_hub numpy && "
        "pip install https://github.com/awslabs/FastThaiG2P/archive/refs/heads/main.zip\n"
    )
    sys.exit(3)

REPO_ID = "pythainlp/MakHamTTS"
SAMPLE_RATE = 24000
MAX_TOKENS = 508


def parse_speed(rate_str):
    """Convert edge-style rate ('+10%', '-5%') or float string to speed multiplier."""
    if rate_str is None:
        return 1.0
    s = str(rate_str).strip()
    if not s:
        return 1.0
    if s.endswith("%"):
        try:
            pct = float(s[:-1])
            return max(0.5, min(2.0, 1.0 + pct / 100.0))
        except ValueError:
            return 1.0
    try:
        return max(0.5, min(2.0, float(s)))
    except ValueError:
        return 1.0


def resolve_voice_mode(voice_id):
    """Map voice ID to ('kokoro_female' | 'kokoro_male' | 'paradee').

    Defaults to the full 82M `kokoro_female` model for accurate 5-tone Thai
    (especially short glottal particles like ค่ะ/คะ). Pass 'paradee' or
    'paradee_int8' explicitly for the compact 8MB CPU model.
    """
    v = str(voice_id or "").strip().lower()
    if v in ("paradee", "paradee_int8", "fast"):
        return "paradee"
    if any(k in v for k in ("male", "niwat", "man")) and "female" not in v:
        return "kokoro_male"
    return "kokoro_female"


class MakHamEngine:
    def __init__(self):
        self.g2p = G2P()
        self._models = {}

    def _load_paradee(self):
        if "paradee" in self._models:
            return self._models["paradee"]
        onnx_path = hf_hub_download(REPO_ID, "paradee_thai/paradee_thai_int8.onnx")
        cfg_path = hf_hub_download(REPO_ID, "paradee_thai/config.json")
        with open(cfg_path, "r", encoding="utf-8") as f:
            vocab = json.load(f)["vocab"]
        sess = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
        self._models["paradee"] = (sess, vocab)
        return self._models["paradee"]

    def _load_kokoro(self):
        if "kokoro" in self._models:
            return self._models["kokoro"]
        onnx_path = hf_hub_download(REPO_ID, "fastthaig2p_model/kokoro_thai.onnx")
        cfg_path = hf_hub_download(REPO_ID, "fastthaig2p_model/config.json")
        male_path = hf_hub_download(REPO_ID, "fastthaig2p_model/newvoice_male.npy")
        female_path = hf_hub_download(REPO_ID, "fastthaig2p_model/newvoice_female.npy")
        with open(cfg_path, "r", encoding="utf-8") as f:
            vocab = json.load(f)["vocab"]
        sess = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
        voices = {
            "kokoro_male": np.load(male_path),
            "kokoro_female": np.load(female_path),
        }
        self._models["kokoro"] = (sess, vocab, voices)
        return self._models["kokoro"]

    def _text_to_chunks(self, text, vocab):
        raw_parts = [p.strip() for p in re.split(r"[\r\n]+", str(text)) if p.strip()]
        if not raw_parts:
            raw_parts = [" "]
        chunks = []
        for part in raw_parts:
            phonemes = ipa_to_kokoro(self.g2p.convert(part))
            ids = [vocab[c] for c in phonemes if c in vocab]
            if not ids:
                continue
            for i in range(0, len(ids), MAX_TOKENS):
                chunks.append(ids[i : i + MAX_TOKENS])
        return chunks or [[0]]

    def synthesize(self, text, voice_id, speed=1.0):
        mode = resolve_voice_mode(voice_id)
        spd = np.array([speed], dtype=np.float32)
        segments = []
        if mode == "paradee":
            sess, vocab = self._load_paradee()
            for ids in self._text_to_chunks(text, vocab):
                inp = np.array([[0] + ids + [0]], dtype=np.int64)
                audio = sess.run(None, {"input_ids": inp, "speed": spd})[0]
                segments.append(np.asarray(audio, dtype=np.float32).reshape(-1))
        else:
            sess, vocab, voices = self._load_kokoro()
            pack = voices[mode]
            for ids in self._text_to_chunks(text, vocab):
                idx = min(len(ids), pack.shape[0] - 1)
                ref_s = pack[idx].reshape(1, 256).astype(np.float32)
                inp = np.array([[0] + ids + [0]], dtype=np.int64)
                audio = sess.run(None, {"input_ids": inp, "ref_s": ref_s, "speed": spd})[0]
                segments.append(np.asarray(audio, dtype=np.float32).reshape(-1))
        pcm = np.concatenate(segments) if len(segments) > 1 else segments[0]
        return np.clip(pcm, -1.0, 1.0).astype(np.float32)


def write_mp3(ffmpeg_bin, pcm_f32, mp3_path):
    os.makedirs(os.path.dirname(os.path.abspath(mp3_path)), exist_ok=True)
    proc = subprocess.run(
        [
            ffmpeg_bin,
            "-loglevel",
            "error",
            "-y",
            "-f",
            "f32le",
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "1",
            "-i",
            "pipe:0",
            "-c:a",
            "libmp3lame",
            "-q:a",
            "2",
            mp3_path,
        ],
        input=pcm_f32.tobytes(),
        capture_output=True,
    )
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"ffmpeg encode failed ({proc.returncode}): {err}")


def main():
    req = json.load(sys.stdin.buffer)
    ffmpeg_bin = req.get("ffmpeg") or "ffmpeg"
    jobs = req.get("jobs") or []
    engine = MakHamEngine()
    for job in jobs:
        speed = parse_speed(job.get("rate"))
        pcm = engine.synthesize(job.get("text", ""), job.get("voice"), speed=speed)
        if pcm.size == 0:
            raise RuntimeError(f"MakHamTTS produced empty audio for {job.get('mp3')}")
        write_mp3(ffmpeg_bin, pcm, job["mp3"])
        with open(job["json"], "w", encoding="utf-8") as f:
            json.dump([], f)
        print(json.dumps({"ok": job["mp3"], "words": 0}), flush=True)


if __name__ == "__main__":
    main()
