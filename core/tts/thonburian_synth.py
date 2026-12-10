#!/usr/bin/env python3
"""ThonburianTTS (F5-TTS Thai on CUDA/CPU) batch synthesis for Cartoon2d3dLightEngine.

stdin: {"jobs": [{"voice": "default_female", "text": "...", "rate": "+0%",
                  "refAudio": "...", "refText": "...",
                  "mp3": "/path/line.mp3", "json": "/path/line.json"}], "ffmpeg": "ffmpeg"}
Each job writes the MP3 (24 kHz mono) and an empty WordBoundary JSON `[]` so `align.mjs`
uses proportional Thai word timing.
"""
import contextlib
import json
import os
import subprocess
import sys

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

try:
    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio
    from huggingface_hub import hf_hub_download
except ImportError as exc:
    sys.stderr.write(f"ThonburianTTS dependencies missing ({exc}). Check .venv-tts.\n")
    sys.exit(3)


def _sf_torchaudio_load(uri, *args, **kwargs):
    data, sr = sf.read(uri, dtype="float32")
    if data.ndim == 1:
        tensor = torch.from_numpy(data[None, :])
    else:
        tensor = torch.from_numpy(data.T)
    return tensor.float(), int(sr)


# Bypass torchaudio 2.11 torchcodec requirement on Windows when FFmpeg shared DLLs are absent.
torchaudio.load = _sf_torchaudio_load

from f5_tts.api import F5TTS  # noqa: E402

REPO_ID = "biodatlab/ThonburianTTS"
DEFAULT_REF_TEXT = "ใครเป็นผู้รับ"
ENGINE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_REF_AUDIO = os.path.join(ENGINE_ROOT, "assets", "voice_refs", "default_female.wav")


def parse_speed(rate_str):
    if rate_str is None:
        return 1.0
    s = str(rate_str).strip()
    if not s:
        return 1.0
    if s.endswith("%"):
        try:
            return max(0.5, min(2.0, 1.0 + float(s[:-1]) / 100.0))
        except ValueError:
            return 1.0
    try:
        return max(0.5, min(2.0, float(s)))
    except ValueError:
        return 1.0


def write_mp3(ffmpeg_bin, pcm_f32, sr, mp3_path):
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
            str(sr),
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
    if not jobs:
        return

    device = "cuda" if torch.cuda.is_available() else "cpu"
    with contextlib.redirect_stdout(sys.stderr):
        ckpt = hf_hub_download(REPO_ID, "megaF5/mega_f5_last.safetensors")
        vocab = hf_hub_download(REPO_ID, "megaF5/mega_vocab.txt")
        tts = F5TTS(model="F5TTS_v1_Base", ckpt_file=ckpt, vocab_file=vocab, device=device)

    for job in jobs:
        ref_audio = job.get("refAudio") or DEFAULT_REF_AUDIO
        if not os.path.exists(ref_audio):
            raise FileNotFoundError(f"ThonburianTTS reference audio not found: {ref_audio}")
        ref_text = job.get("refText") or DEFAULT_REF_TEXT
        speed = parse_speed(job.get("rate"))

        with contextlib.redirect_stdout(sys.stderr):
            wav, sr, _ = tts.infer(
                ref_file=ref_audio,
                ref_text=ref_text,
                gen_text=job.get("text", ""),
                cfg_strength=2.5,
                nfe_step=32,
                speed=speed,
                show_info=lambda *a, **kw: None,
            )

        pcm = np.clip(np.asarray(wav, dtype=np.float32).reshape(-1), -1.0, 1.0)
        if pcm.size == 0:
            raise RuntimeError(f"ThonburianTTS produced empty audio for {job.get('mp3')}")
        write_mp3(ffmpeg_bin, pcm, int(sr), job["mp3"])
        with open(job["json"], "w", encoding="utf-8") as f:
            json.dump([], f)
        print(json.dumps({"ok": job["mp3"], "words": 0}), flush=True)


if __name__ == "__main__":
    main()
