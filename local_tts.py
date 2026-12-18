"""Optional offline Kokoro speech; one bounded segment at a time."""
import os
import re
import threading
from pathlib import Path
import numpy as np

VOICES = {"af_heart": "en-us", "af_sarah": "en-us", "am_michael": "en-us",
          "bf_emma": "en-gb", "bm_george": "en-gb"}
SAMPLE_RATE = 24000
ROOT = Path(__file__).resolve().parent
_lock = threading.Lock()
_model = None


def model_paths():
    folder = Path(os.getenv("KOKORO_MODEL_DIR", str(ROOT / "models" / "kokoro")))
    return folder / "kokoro-v1.0.int8.onnx", folder / "voices-v1.0.bin"


def speech_chunks(text, limit=160):
    words = text.split()
    part = ""
    for word in words:
        while len(word) > limit:
            if part:
                yield part
                part = ""
            yield word[:limit]
            word = word[limit:]
        if not word:
            continue
        if part and len(part) + 1 + len(word) > limit:
            yield part
            part = ""
        part = (part + " " + word).strip()
        if re.search(r"[.!?]$", word) and len(part) >= 18:
            yield part
            part = ""
    if part:
        yield part


class SpeedCompatibleSession:
    """Adapt Kokoro's speed input to the type declared by the ONNX model.

    Some kokoro-onnx versions cast speed to int32 for input_ids models,
    even when the model requires float32. Restore the original requested
    speed (not the truncated integer) for that specific input.
    """
    def __init__(self, session):
        self.session = session
        self.speed = 1.0
        self.speed_type = next((i.type for i in session.get_inputs() if i.name == "speed"), None)

    def __getattr__(self, name):
        return getattr(self.session, name)

    def run(self, output_names, input_feed, *args, **kwargs):
        if self.speed_type == "tensor(float)" and "speed" in input_feed:
            input_feed = dict(input_feed)
            input_feed["speed"] = np.full(np.shape(input_feed["speed"]), self.speed, dtype=np.float32)
        return self.session.run(output_names, input_feed, *args, **kwargs)


def synthesize(text, voice, speed):
    global _model
    with _lock:
        if _model is None:
            model, voices = model_paths()
            if not model.is_file() or not voices.is_file():
                raise RuntimeError("Kokoro model files not installed. Follow the README.")
            try:
                from kokoro_onnx import Kokoro
            except ImportError as exc:
                raise RuntimeError("Install requirements-tts.txt.") from exc
            # Opt into CPU only; no remote model retrieval.
            os.environ.setdefault("ONNX_PROVIDER", "CPUExecutionProvider")
            loaded = Kokoro(str(model), str(voices))
            loaded.sess = SpeedCompatibleSession(loaded.sess)
            _model = loaded
        if isinstance(getattr(_model, "sess", None), SpeedCompatibleSession):
            _model.sess.speed = float(speed)
        samples, rate = _model.create(text, voice=voice, speed=speed, lang=VOICES[voice])
        if rate != SAMPLE_RATE:
            raise RuntimeError("Unexpected Kokoro sample rate.")
        samples = np.asarray(samples, dtype=np.float32).reshape(-1)
        if not samples.size or samples.size > SAMPLE_RATE * 60 or not np.isfinite(samples).all():
            raise RuntimeError("Invalid speech audio.")
        return (np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes()
