"""Optional local EfficientNet-B0 expression inference (no runtime downloads)."""
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

MODEL = Path(__file__).parent / "models" / "emotiefflib" / "enet_b0_8_best_vgaf.onnx"
# The 8-class AffectNet model includes contempt, not one of our seven moods.
# Keep that probability mass as Uncertain rather than inflating other scores.
LABELS = ("Angry", "Uncertain", "Disgusted", "Fearful", "Happy", "Neutral", "Sad", "Surprised")


def probabilities(logits, names):
    values = np.asarray(logits, dtype=np.float64).reshape(-1)
    if len(values) != len(names) or not np.isfinite(values).all():
        raise ValueError("Unexpected expression model output.")
    weights = np.exp(values - values.max())
    return dict(zip(names, (weights / weights.sum()).tolist()))


@lru_cache(maxsize=1)
def load_efficientnet():
    if not MODEL.is_file():
        raise ValueError("EmotiEffLib model missing. Follow the optional model setup in README.md.")
    try:
        import onnxruntime as ort
    except ImportError as exc:
        raise ValueError("Install requirements-expression.txt to use EmotiEffLib.") from exc
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    try:
        return ort.InferenceSession(str(MODEL), sess_options=options, providers=["CPUExecutionProvider"])
    except Exception as exc:
        raise ValueError("Cannot load the local EmotiEffLib ONNX model. Check the model file.") from exc


def efficientnet_scores(face_bgr):
    # EfficientNet expects an RGB face crop, 224 square, ImageNet normalization.
    rgb = cv2.cvtColor(cv2.resize(face_bgr, (224, 224)), cv2.COLOR_BGR2RGB)
    values = rgb.astype(np.float32) / 255.0
    values = (values - np.array([.485, .456, .406], np.float32)) / np.array([.229, .224, .225], np.float32)
    blob = np.ascontiguousarray(values.transpose(2, 0, 1)[None])
    session = load_efficientnet()
    output = session.run(None, {session.get_inputs()[0].name: blob})[0]
    return probabilities(output, LABELS)
