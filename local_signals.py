"""Optional CPU classifiers. No network, recordings, input logs or saved user state."""
from functools import lru_cache
from importlib.util import find_spec
from threading import Lock
from time import perf_counter

import numpy as np
from expression_models import probabilities
from setup_signals import DIRECTORY, FILES, valid

TEXT_LABELS = ("Angry", "Disgusted", "Fearful", "Happy", "Neutral", "Sad", "Surprised")
VOICE_LABELS = ("Angry", "Calm", "Disgusted", "Fearful", "Happy", "Neutral", "Sad", "Surprised")
_locks = {"text": Lock(), "voice": Lock()}


def installed(kind):
    names = ["text.onnx", "tokenizer.json"] if kind == "text" else ["voice.onnx"]
    try:
        return bool(find_spec("onnxruntime") and (kind != "text" or find_spec("tokenizers"))
                    and all((DIRECTORY/n).stat().st_size == FILES[n][1] for n in names))
    except OSError:
        return False


@lru_cache(maxsize=2)
def load(kind):
    import onnxruntime as ort
    name = kind + ".onnx"
    if not valid(DIRECTORY/name, name):
        raise ValueError("Invalid model")
    tokenizer = None
    if kind == "text":
        from tokenizers import Tokenizer
        if not valid(DIRECTORY/"tokenizer.json", "tokenizer.json"):
            raise ValueError("Invalid tokenizer")
        tokenizer = Tokenizer.from_file(str(DIRECTORY/"tokenizer.json"))
        tokenizer.enable_truncation(max_length=96)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(DIRECTORY/name), options, providers=["CPUExecutionProvider"])
    return session, tokenizer


def decision(logits, names):
    scores = probabilities(logits, names)
    top, second = sorted(scores, key=scores.get, reverse=True)[:2]
    # Scores are uncalibrated. Abstain before merging calm into the app's neutral class.
    confident = scores[top] >= .65 and scores[top] - scores[second] >= .20
    label = "Neutral" if top == "Calm" else top
    return {"label": label if confident else "Uncertain", "score": round(float(scores[top]), 3),
            "status": "ok" if confident else "uncertain"}


def classify(kind, value):
    start = perf_counter()
    if not installed(kind):
        return {"status": "missing"}
    if not _locks[kind].acquire(blocking=False):
        return {"status": "busy"}
    try:
        session, tokenizer = load(kind)
        if kind == "text":
            encoded = tokenizer.encode(value)
            inputs = {"input_ids": np.array([encoded.ids], dtype=np.int64),
                      "attention_mask": np.array([encoded.attention_mask], dtype=np.int64)}
            labels = TEXT_LABELS
        else:
            inputs = {"input_values": value}
            labels = VOICE_LABELS
        result = decision(session.run(["logits"], inputs)[0], labels)
        return {**result, "ms": round((perf_counter()-start)*1000, 1)}
    except Exception:
        # A broken optional model must never break microphone or command handling.
        return {"status": "unavailable"}
    finally:
        _locks[kind].release()


def text_signal(text):
    return classify("text", text.strip()) if text.strip() else {"status": "uncertain"}


def speech_samples(pcm, rate):
    """Prepare a bounded, non-silent, 16 kHz mono clip for Wav2Vec2."""
    from local_dictation import resample_pcm
    if not 8000 <= rate <= 192000 or len(pcm) < rate*2 or len(pcm) % 2:
        return None
    # Whisper already detected speech. Trim quiet edges and cap the attention window.
    x = resample_pcm(pcm[-rate*2*8:], rate)
    if not np.isfinite(x).all():
        return None
    x = x - x.mean()
    windows = x[:len(x)//320*320].reshape(-1, 320)
    energy = np.sqrt(np.mean(windows**2, axis=1))
    active = np.flatnonzero(energy > max(.004, float(energy.max())*.08))
    if len(active) < 40 or np.mean(np.abs(x) >= .99) > .03:
        return None
    clip = x[max(0,active[0]-3)*320:(active[-1]+4)*320][:16000*4]
    # Reject near-constant energy (e.g. a sustained electronic tone).
    if np.std(energy[active]) < .04*np.mean(energy[active]):
        return None
    if len(clip) < 16000:
        return None
    return ((clip-clip.mean())/np.sqrt(clip.var()+1e-7)).astype(np.float32)[None, :]


def voice_signal(pcm, rate):
    try:
        if not installed("voice"):
            return {"status": "missing"}
        clip = speech_samples(pcm, rate)
        return classify("voice", clip) if clip is not None else {"status": "insufficient"}
    except Exception:
        return {"status": "unavailable"}
