from pathlib import Path
from threading import Lock
from time import perf_counter
import numpy as np
import cv2

models = Path(__file__).parent / "models"
detector = cv2.FaceDetectorYN.create(
    str(next(models.glob("face*.onnx"))), "", (320, 320), 0.75
)
net = cv2.dnn.readNet(str(next(models.glob("facial*.onnx"))))
lock = Lock()
labels = ["Angry", "Disgusted", "Fearful", "Happy", "Neutral", "Sad", "Surprised"]
target = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    np.float32,
)


def predict(frame):
    start = perf_counter()
    h, w = frame.shape[:2]
    with lock:
        detector.setInputSize((w, h))
        _, faces = detector.detect(frame)
        if faces is None or not len(faces):
            return dict(message="No face found. Try facing a window.")
        if len(faces) != 1:
            return dict(message="Multiple faces. Continue alone.")
        x, y, width, height = faces[0, :4]
        if min(width, height) < 54 or min(x, y, w - x - width, h - y - height) < -3:
            return dict(message="Move closer and centre your whole face.")
        points = faces[0, 4:14].reshape(5, 2)
        transform, _ = cv2.estimateAffinePartial2D(points, target, method=cv2.LMEDS)
        if transform is None or abs(points[2, 0] - points[:2, 0].mean()) > width * 0.22:
            return dict(message="Look straight ahead.")
        crop = cv2.warpAffine(frame, transform, (112, 112))
        if not 32 < crop.mean() < 235:
            return dict(message="Try more even lighting.")
        net.setInput(
            cv2.dnn.blobFromImage(
                crop, 1 / 127.5, (112, 112), (127.5,) * 3, swapRB=True
            )
        )
        logits = net.forward().flatten()
        scores = np.exp(logits - logits.max())
        return dict(
            scores=dict(zip(labels, (scores / scores.sum()).tolist())),
            box=[float(x / w), float(y / h), float(width / w), float(height / h)],
            ms=round((perf_counter() - start) * 1000, 1),
        )
