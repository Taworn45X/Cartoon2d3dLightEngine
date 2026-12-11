#!/usr/bin/env python3
"""OmniVoice (k2-fsa/OmniVoice & compatible fine-tunes) GPU/CPU batch synthesis.

stdin: {"jobs": [{"voice": "narrator_male", "instruct": "...", "modelId": "k2-fsa/OmniVoice",
                  "text": "...", "rate": "+0%", "refAudio": "...", "refText": "...",
                  "mp3": "/path/line.mp3", "json": "/path/line.json"}], "ffmpeg": "ffmpeg"}
Each job writes the MP3 and an empty WordBoundary JSON `[]` so `align.mjs`
uses proportional Thai word timing.
"""
import contextlib
import inspect
import json
import os
import re
import subprocess
import sys

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

try:
    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio
except ImportError as exc:
    sys.stderr.write(f"OmniVoice base dependencies missing ({exc}). Check .venv-tts.\n")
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

try:
    from omnivoice import OmniVoice
except ImportError as exc:
    sys.stderr.write(
        f"OmniVoice package missing ({exc}). Install into .venv-tts with: pip install omnivoice\n"
    )
    sys.exit(3)

DEFAULT_MODEL_ID = "k2-fsa/OmniVoice"
DEFAULT_VOICE_ID = "narrator_male"
THAI_RE = re.compile(r"[\u0E00-\u0E7F]")
ENGINE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_NARRATOR_REF_AUDIO = os.path.join(ENGINE_ROOT, "assets", "voice_refs", "narrator_thai_clean.wav")
DEFAULT_NARRATOR_REF_TEXT = "จำแค่ สี่ข้อนี้ คุณจะใช้บัตรเครดิตได้แบบ ไม่เป็นทาสหนี้"

VOICE_PRESETS = {
    "narrator_male": "male, young adult, moderate pitch",
    "m_narrator": "male, young adult, moderate pitch",
    "m_warm": "male, young adult, moderate pitch",
    "m_deep": "male, middle-aged, low pitch",
    "m_mature": "male, middle-aged, low pitch",
    "narrator_female": "female, middle-aged, moderate pitch",
    "f_narrator": "female, middle-aged, moderate pitch",
    "f_warm": "female, middle-aged, moderate pitch",
    "m_young": "male, young adult, moderate pitch",
    "f_young": "female, young adult, high pitch",
    "m_elder": "male, elderly, very low pitch",
    "f_elder": "female, elderly, low pitch",
}

VALID_EN_TAGS = {
    "male", "female",
    "child", "teenager", "young adult", "middle-aged", "elderly",
    "very low pitch", "low pitch", "moderate pitch", "high pitch", "very high pitch",
    "whisper",
    "american accent", "british accent", "australian accent", "chinese accent",
    "canadian accent", "indian accent", "korean accent", "portuguese accent",
    "russian accent", "japanese accent",
}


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


def parse_pitch_factor(pitch_str):
    """Parse '+NHz'/'-NHz' or '+N%'/'-N%' into a clamped [0.82, 1.25] pitch factor."""
    if pitch_str is None:
        return 1.0
    s = str(pitch_str).strip()
    if not s:
        return 1.0
    low = s.lower()
    if low.endswith("hz"):
        try:
            hz = float(s[:-2].strip())
            return max(0.82, min(1.25, 1.0 + hz / 150.0))
        except ValueError:
            return 1.0
    if s.endswith("%"):
        try:
            pct = float(s[:-1].strip())
            return max(0.82, min(1.25, 1.0 + pct / 100.0))
        except ValueError:
            return 1.0
    return 1.0


def sanitize_instruct(raw):
    parts = [p.strip().lower() for p in str(raw or "").split(",") if p.strip()]
    if any(re.search(r"[\u4e00-\u9fff]", p) for p in parts):
        return raw.strip()
    mapped = []
    for p in parts:
        if p in VALID_EN_TAGS:
            mapped.append(p)
        elif p == "adult":
            mapped.append("middle-aged")
        elif p in ("medium pitch", "mid pitch", "normal pitch"):
            mapped.append("moderate pitch")
    return ", ".join(dict.fromkeys(mapped))


def resolve_instruct(job):
    explicit = str(job.get("instruct") or "").strip()
    if explicit:
        cleaned = sanitize_instruct(explicit)
        if cleaned:
            return cleaned
    voice = str(job.get("voice") or "").strip()
    if not voice:
        return VOICE_PRESETS[DEFAULT_VOICE_ID]
    low = voice.lower()
    if low in VOICE_PRESETS:
        return VOICE_PRESETS[low]
    if "," in voice:
        cleaned = sanitize_instruct(voice)
        if cleaned:
            return cleaned
    if "female" in low and "elder" in low:
        return VOICE_PRESETS["f_elder"]
    if "male" in low and "elder" in low:
        return VOICE_PRESETS["m_elder"]
    if "female" in low or "premwadee" in low or "achara" in low or low.startswith("f_"):
        return VOICE_PRESETS["f_young"] if "young" in low else VOICE_PRESETS["narrator_female"]
    if "male" in low or "niwat" in low or low.startswith("m_"):
        return VOICE_PRESETS["m_young"] if "young" in low else VOICE_PRESETS["narrator_male"]
    return VOICE_PRESETS[DEFAULT_VOICE_ID]


def write_mp3(ffmpeg_bin, pcm_f32, sr, mp3_path, pitch_str="+0Hz"):
    os.makedirs(os.path.dirname(os.path.abspath(mp3_path)), exist_ok=True)
    cmd = [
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
    ]
    filters = []
    factor = parse_pitch_factor(pitch_str)
    if abs(factor - 1.0) > 0.005:
        shifted_sr = int(round(sr * factor))
        tempo = 1.0 / factor
        filters.append(f"asetrate={shifted_sr},aresample={sr},atempo={tempo:.5f}")
    # Broadcast vocal clarity EQ: trim low-end mud/boxiness and boost presence & air
    filters.append(
        "highpass=f=95,equalizer=f=240:t=q:w=1.2:g=-3.5,equalizer=f=3400:t=q:w=1.0:g=+4.0,highshelf=f=6500:g=+3.0"
    )
    cmd.extend(["-af", ",".join(filters)])
    cmd.extend([
        "-c:a",
        "libmp3lame",
        "-q:a",
        "2",
        mp3_path,
    ])
    proc = subprocess.run(
        cmd,
        input=pcm_f32.tobytes(),
        capture_output=True,
    )
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"ffmpeg encode failed ({proc.returncode}): {err}")


def to_mono_float32(wav):
    if isinstance(wav, list):
        wav = wav[0] if wav else np.zeros(0, dtype=np.float32)
    if torch.is_tensor(wav):
        arr = wav.detach().cpu().float().numpy()
    else:
        arr = np.asarray(wav, dtype=np.float32)
    if arr.ndim > 1:
        arr = np.mean(arr, axis=0) if arr.shape[0] <= 4 else np.mean(arr, axis=-1)
    return np.clip(arr.reshape(-1), -1.0, 1.0)


def main():
    req = json.load(sys.stdin.buffer)
    ffmpeg_bin = req.get("ffmpeg") or "ffmpeg"
    jobs = req.get("jobs") or []
    if not jobs:
        return

    use_cuda = torch.cuda.is_available()
    device_map = "cuda:0" if use_cuda else "cpu"
    dtype = torch.float16 if use_cuda else torch.float32
    models = {}

    for job in jobs:
        model_id = str(os.environ.get("OMNIVOICE_MODEL_ID") or job.get("modelId") or DEFAULT_MODEL_ID).strip()
        if model_id not in models:
            with contextlib.redirect_stdout(sys.stderr):
                models[model_id] = OmniVoice.from_pretrained(
                    model_id,
                    device_map=device_map,
                    dtype=dtype,
                )
        model = models[model_id]
        sr = int(getattr(model, "sampling_rate", None) or getattr(model, "sample_rate", None) or 24000)

        text = str(job.get("text") or "").strip()
        speed = parse_speed(job.get("rate"))
        ref_audio = str(job.get("refAudio") or "").strip()
        ref_text = str(job.get("refText") or "").strip()

        if (
            not ref_audio
            and not str(job.get("instruct") or "").strip()
            and str(job.get("voice") or "").strip().lower() in {"narrator_male", "m_narrator", "m_warm"}
            and os.path.exists(DEFAULT_NARRATOR_REF_AUDIO)
        ):
            ref_audio = DEFAULT_NARRATOR_REF_AUDIO
            ref_text = DEFAULT_NARRATOR_REF_TEXT

        gen_params = inspect.signature(model.generate).parameters
        kwargs = {}
        if "language" in gen_params and THAI_RE.search(text):
            kwargs["language"] = "th"
        if "speed" in gen_params and abs(speed - 1.0) > 1e-3:
            kwargs["speed"] = speed

        if ref_audio and os.path.exists(ref_audio):
            if "ref_audio" in gen_params:
                kwargs["ref_audio"] = ref_audio
            if ref_text and "ref_text" in gen_params:
                kwargs["ref_text"] = ref_text
        else:
            if "instruct" in gen_params:
                kwargs["instruct"] = resolve_instruct(job)

        with contextlib.redirect_stdout(sys.stderr):
            wavs = model.generate(text=text, **kwargs)

        pcm = to_mono_float32(wavs)
        if pcm.size == 0:
            raise RuntimeError(f"OmniVoice produced empty audio for {job.get('mp3')}")
        write_mp3(ffmpeg_bin, pcm, sr, job["mp3"], job.get("pitch", "+0Hz"))
        with open(job["json"], "w", encoding="utf-8") as f:
            json.dump([], f)
        print(json.dumps({"ok": job["mp3"], "words": 0}), flush=True)


if __name__ == "__main__":
    main()
