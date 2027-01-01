"""Preparation endpoints must not acquire camera/mic or transmit user input."""
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from server import app
from vision import warm_expression


class StartupApiTests(unittest.TestCase):
    def test_warm_expression_uses_synthetic_pixels(self):
        with patch("vision.efficientnet_scores") as model, patch("vision.detector") as detector:
            warm_expression()
            image = model.call_args.args[0]
            self.assertEqual(image.shape, (112, 112, 3))
            self.assertTrue((image == 128).all())
            detector.detect.assert_not_called()

    def test_endpoints_prepare_only_local_models(self):
        with TestClient(app) as client, patch("server.warm_expression") as face, patch("server.load_model") as whisper:
            for kind in ("expression", "whisper"):
                response = client.post("/api/" + kind + "/prepare")
                self.assertEqual(response.status_code, 200)
                self.assertGreaterEqual(response.json()["elapsed_ms"], 0)
            face.assert_called_once_with()
            whisper.assert_called_once()
            face.side_effect = ValueError("Missing")
            self.assertEqual(client.post("/api/expression/prepare").status_code, 503)
