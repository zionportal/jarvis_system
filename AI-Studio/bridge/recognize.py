"""One short English question from stdin. Never download a model or write audio."""
import os
import sys
from pathlib import Path


def main():
    raw = sys.stdin.buffer.read(96001)
    if not 4800 <= len(raw) <= 96000:
        return 1
    os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", OMP_NUM_THREADS="2")
    from faster_whisper import WhisperModel
    import numpy as np

    # Use the existing Jupiter cache explicitly. Only load a complete local snapshot.
    cache = Path.home() / ".cache/huggingface/hub/models--Systran--faster-whisper-tiny.en"
    version = (cache / "refs/main").read_text().strip()
    if len(version) != 40 or any(c not in "0123456789abcdef" for c in version):
        return 1
    model_dir = cache / "snapshots" / version
    if not all((model_dir / name).is_file() for name in ("model.bin", "config.json", "tokenizer.json")):
        return 1
    model = WhisperModel(str(model_dir), device="cpu", compute_type="int8", cpu_threads=2,
                         local_files_only=True)
    samples = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128) / 128
    if np.max(np.abs(samples)) < 0.02:
        return 0
    vocabulary = ("My calendar, meetings, schedule and appointments for today, tomorrow or this week. "
                  "My emails, new messages, unread mail and inbox. "
                  "Open Audio Library, Narration, Podcast or Story. "
                  "Set the guest voice to Zira. Use David for the host. Add a scene. "
                  "Show SEO baseline. Review headings. Show reported or missing keywords. Close baseline. "
                  "Research keywords. Show rankings. Inspect keyword fourteen. Compare site one. "
                  "Show opportunities. Go back. Show sources. Work on this keyword. Add an angle.")
    segments, _ = model.transcribe(np.pad(samples, (2400, 3200)), language="en", beam_size=2,
                                   temperature=0, condition_on_previous_text=False,
                                   initial_prompt=vocabulary, max_new_tokens=48)
    text = " ".join(s.text.strip() for s in segments if s.no_speech_prob < 0.65 and s.avg_logprob > -1.2)
    sys.stdout.buffer.write(text[:240].encode("utf-8"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
