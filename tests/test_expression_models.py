import unittest
from unittest.mock import Mock, patch
import cv2
import numpy as np
from fastapi.testclient import TestClient
from expression_models import LABELS, efficientnet_scores, probabilities
from vision import predict
from server import app


class ExpressionTests(unittest.TestCase):
    def test_efficientnet_rgb_and_label_order(self):
        session = Mock()
        session.get_inputs.return_value = [Mock(name="input")]
        session.get_inputs.return_value[0].name = "input"
        logits = np.array([[2, 0, 0, 0, 0, 0, 5, 0]], dtype=np.float32)
        def inference(_, feeds):
            blob = feeds["input"]
            self.assertEqual(blob.shape, (1, 3, 224, 224))
            self.assertEqual(blob.dtype, np.float32)
            # A pure red BGR input becomes the first RGB channel.
            self.assertGreater(blob[0, 0, 0, 0], 2)
            self.assertLess(blob[0, 2, 0, 0], 0)
            return [logits]
        session.run.side_effect = inference
        red = np.zeros((100, 80, 3), np.uint8)
        red[:, :, 2] = 255
        with patch("expression_models.load_efficientnet", return_value=session):
            scores = efficientnet_scores(red)
        self.assertEqual(tuple(scores), LABELS)
        self.assertEqual(max(scores, key=scores.get), "Sad")
        self.assertAlmostEqual(sum(scores.values()), 1.0)
        self.assertGreater(scores["Uncertain"], 0)
        with self.assertRaises(ValueError):
            probabilities([1, 2], LABELS)

    def test_compare_keeps_selected_scores_and_fallback(self):
        frame = np.full((160, 160, 3), 128, np.uint8)
        detector = Mock()
        detector.detect.return_value = (1, np.array([[20, 20, 112, 112, 58,72,94,72,76,91,62,112,91,112, .99]], np.float32))
        net = Mock()
        net.forward.return_value = np.array([[0, 0, 0, 0, 8, 0, 0]], np.float32)
        alternative = {"Sad": .9, "Neutral": .1}
        with patch("vision.detector", detector), patch("vision.net", net), patch("vision.efficientnet_scores", return_value=alternative) as alt:
            original = predict(frame, "mobilefacenet", True)
            self.assertEqual(max(original["scores"], key=original["scores"].get), "Neutral")
            self.assertEqual(original["comparison"]["emotiefflib"]["scores"], alternative)
            self.assertEqual(predict(frame, "emotiefflib", True)["scores"], alternative)
            alt.side_effect = ValueError("Optional model missing")
            fallback = predict(frame, "mobilefacenet", True)
            self.assertEqual(fallback["comparison_error"], "Optional model missing")
            self.assertIn("scores", fallback)
            self.assertEqual(predict(frame, "emotiefflib")["message"], "Optional model missing")

    def test_invalid_engine_rejected(self):
        image = cv2.imencode(".jpg", np.zeros((160,160,3), np.uint8))[1].tobytes()
        with TestClient(app) as client:
            result = client.post("/api/frame?engine=unknown", content=image, headers={"content-type": "image/jpeg"})
        self.assertEqual(result.status_code, 422)
