#!/usr/bin/env python3
"""Wayu Kokoro Thai v1 (12-speaker tuned Thai Kokoro ONNX) batch synthesis.

stdin: {"jobs": [{"voice": "f_young_clear", "text": "...", "rate": "+0%",
                  "mp3": "/path/line.mp3", "json": "/path/line.json"}], "ffmpeg": "ffmpeg"}
Each job writes the MP3 (24 kHz mono) and an empty WordBoundary JSON `[]` so `align.mjs`
uses proportional Thai word timing.
"""
import contextlib
import json
import os
import re
import subprocess
import sys
import warnings

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
warnings.filterwarnings("ignore", category=SyntaxWarning)

try:
    import numpy as np
    import onnxruntime  # noqa: F401
    import tltk  # noqa: F401
    from huggingface_hub import snapshot_download
except ImportError as exc:
    sys.stderr.write(
        f"Wayu Kokoro TTS dependencies missing ({exc}). "
        "Install with: pip install onnxruntime huggingface_hub numpy tltk sklearn-crfsuite nltk gensim\n"
    )
    sys.exit(3)

REPO_ID = "kunato/wayu-kokoro-thai-v1"
SAMPLE_RATE = 24000
DEFAULT_SPEAKER = "f_young_clear"
MAX_CHUNK_CHARS = 180

SPEAKER_ALIASES = {
    "female": "f_young_clear",
    "premwadee": "f_young_clear",
    "th-th-premwadeeneural": "f_young_clear",
    "th-th-achara": "f_mid_clear",
    "default_female": "f_young_clear",
    "paradee": "f_young_clear",
    "kokoro_female": "f_young_clear",
    "male": "m_young_clear",
    "niwat": "m_young_clear",
    "th-th-niwatneural": "m_young_clear",
    "kokoro_male": "m_young_clear",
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


def resolve_speaker(voice_id, available_names):
    raw = str(voice_id or "").strip()
    if not raw:
        return DEFAULT_SPEAKER
    if raw in available_names:
        return raw
    stripped = re.sub(r"^spk\d+_", "", raw, flags=re.IGNORECASE)
    if stripped in available_names:
        return stripped
    low = raw.lower()
    if low in SPEAKER_ALIASES and SPEAKER_ALIASES[low] in available_names:
        return SPEAKER_ALIASES[low]
    if "male" in low and "female" not in low:
        return "m_young_clear"
    return DEFAULT_SPEAKER


def chunk_thai_text(text):
    parts = [p.strip() for p in re.split(r"[\r\n]+", str(text or "")) if p.strip()]
    if not parts:
        return [" "]
    out = []
    for p in parts:
        if len(p) <= MAX_CHUNK_CHARS:
            out.append(p)
            continue
        words = p.split(" ")
        cur = ""
        for w in words:
            cand = f"{cur} {w}".strip() if cur else w
            if len(cand) > MAX_CHUNK_CHARS and cur:
                out.append(cur)
                cur = w
            else:
                cur = cand
        if cur:
            out.append(cur)
    return out or [" "]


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
    if not jobs:
        return

    with contextlib.redirect_stdout(sys.stderr):
        try:
            root = snapshot_download(
                REPO_ID,
                allow_patterns=["onnx/*", "kokoro_thai/*", "assets/*", "data/seeds/roster.json"],
                local_files_only=True,
            )
        except Exception:
            root = snapshot_download(
                REPO_ID,
                allow_patterns=["onnx/*", "kokoro_thai/*", "assets/*", "data/seeds/roster.json"],
            )

        if root not in sys.path:
            sys.path.insert(0, root)
        from kokoro_thai.onnx_infer import count_tokens, load_onnx, load_styles, synth_phonemes

        student = load_onnx(os.path.join(root, "onnx"), precision="fp32", intra_threads=4)
        styles = load_styles(os.path.join(root, "onnx"))
        vp_path = os.path.join(root, "onnx", "voicepacks.npz")
        voicepacks = np.load(vp_path) if os.path.exists(vp_path) else None
        roster_path = os.path.join(root, "data", "seeds", "roster.json")
        if os.path.exists(roster_path):
            with open(roster_path, encoding="utf-8") as rf:
                roster = json.load(rf)
        else:
            roster = []
        name_to_id = {r["name"]: int(r["id"]) for r in roster}
        name_to_speed = {r["name"]: float(r.get("speed", 1.0)) for r in roster}
        available = set(voicepacks.files) if voicepacks is not None else set(name_to_id.keys())

    for job in jobs:
        spk = resolve_speaker(job.get("voice"), available)
        base_speed = name_to_speed.get(spk, 1.0)
        speed = max(0.6, min(1.8, parse_speed(job.get("rate")) * base_speed))
        chunks = chunk_thai_text(job.get("text", ""))
        segments = []

        for ch in chunks:
            try:
                phonemes = student.g2p.phonemize(ch)
            except ModuleNotFoundError:
                # If misaki is not installed and stray Latin letters appear, strip Latin tokens cleanly.
                cleaned = re.sub(r"[A-Za-z]+", " ", ch).strip() or " "
                phonemes = student.g2p.phonemize(cleaned)

            n_tok = count_tokens(student, phonemes)
            if voicepacks is not None and spk in voicepacks.files:
                pack = voicepacks[spk]
                idx = min(n_tok, pack.shape[0] - 1)
                ref_s = pack[idx].astype(np.float32).reshape(1, 256)
            else:
                ref_s = styles[name_to_id.get(spk, 2)]

            audio = synth_phonemes(student, phonemes, ref_s, speed=speed)
            if audio.size > 0:
                segments.append(np.asarray(audio, dtype=np.float32).reshape(-1))

        if not segments:
            raise RuntimeError(f"Wayu Kokoro produced empty audio for {job.get('mp3')}")
        pcm = np.concatenate(segments) if len(segments) > 1 else segments[0]
        pcm = pcm.astype(np.float32)
        peak = float(np.max(np.abs(pcm))) if pcm.size > 0 else 0.0
        if peak > 1e-4:
            pcm = pcm * (0.89 / peak)
        pcm = np.clip(pcm, -1.0, 1.0).astype(np.float32)
        write_mp3(ffmpeg_bin, pcm, job["mp3"])
        with open(job["json"], "w", encoding="utf-8") as f:
            json.dump([], f)
        print(json.dumps({"ok": job["mp3"], "words": 0}), flush=True)


if __name__ == "__main__":
    main()
