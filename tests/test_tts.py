import unittest
from unittest.mock import patch
import numpy as np
from fastapi.testclient import TestClient
from local_tts import speech_chunks, synthesize, SpeedCompatibleSession
from server import app


class TtsTests(unittest.TestCase):
    def test_chunking_preserves_words_and_bounds(self):
        text = "A gentle voice speaks. " + "word " * 70 + "done."
        parts = list(speech_chunks(text))
        self.assertEqual(" ".join(parts), " ".join(text.split()))
        self.assertTrue(all(0 < len(p) <= 160 for p in parts))
        self.assertEqual(list(speech_chunks("   ")), [])

    def test_onnx_speed_compatibility_keeps_fractional_speed(self):
        from types import SimpleNamespace

        class Session:
            def __init__(self, dtype):
                self.dtype = dtype

            def get_inputs(self):
                return [SimpleNamespace(name="speed", type=self.dtype)]

            def run(self, output_names, input_feed, *args, **kwargs):
                return input_feed

        raw = Session("tensor(float)")
        adapter = SpeedCompatibleSession(raw)
        adapter.speed = 0.85
        feed = {"speed": np.array([0], dtype=np.int32), "input_ids": [[1, 2]]}
        result = adapter.run(None, feed)
        self.assertEqual(result["speed"].dtype, np.float32)
        self.assertAlmostEqual(float(result["speed"][0]), 0.85)
        self.assertIs(result["input_ids"], feed["input_ids"])
        self.assertEqual(feed["speed"].dtype, np.int32)

        integer_adapter = SpeedCompatibleSession(Session("tensor(int32)"))
        self.assertIs(integer_adapter.run(None, feed), feed)

    def test_synthesis_passes_requested_speed_to_session(self):
        from types import SimpleNamespace

        class Session:
            def get_inputs(self):
                return [SimpleNamespace(name="speed", type="tensor(float)")]

            def run(self, names, feed):
                self.received = feed["speed"]
                return [np.array([0.2])]

        class Fake:
            def __init__(self):
                self.sess = SpeedCompatibleSession(Session())

            def create(self, text, voice, speed, lang):
                return self.sess.run(None, {"speed": np.array([speed], dtype=np.int32)})[0], 24000

        fake = Fake()
        with patch("local_tts._model", fake):
            synthesize("Hello", "af_heart", 1.25)
        self.assertAlmostEqual(float(fake.sess.session.received[0]), 1.25)

    def test_pcm_conversion(self):
        class Fake:
            def create(self, text, voice, speed, lang):
                self.args = (text, voice, speed, lang)
                return np.array([-2, 0, 2]), 24000
        fake = Fake()
        with patch("local_tts._model", fake):
            result = synthesize("Hello", "bf_emma", 1.05)
        self.assertEqual(fake.args, ("Hello", "bf_emma", 1.05, "en-gb"))
        self.assertEqual(np.frombuffer(result, dtype="<i2").tolist(), [-32767, 0, 32767])

    def test_optional_engine_failure_and_validation(self):
        with TestClient(app) as client, patch("server.synthesize", side_effect=RuntimeError("missing")):
            self.assertEqual(client.post("/api/tts", json={"text": "Hello"}).status_code, 503)
            self.assertEqual(client.post("/api/tts", json={"text": "Hello", "voice": "bad"}).status_code, 422)
            self.assertEqual(client.post("/api/tts", json={"text": "Hello", "speed": 3}).status_code, 422)
            self.assertEqual(client.post("/api/tts", json={"text": " "}).status_code, 422)
            self.assertEqual(client.post("/api/tts", json={"text": "x"*901}).status_code, 422)

    def test_stream_synthesizes_each_chunk(self):
        text = "First sentence, a full sentence. Another sentence, a full sentence."
        with TestClient(app) as client, patch("server.synthesize", return_value=b"\x00\x01") as mock:
            r = client.post("/api/tts", json={"text": text, "voice": "am_michael", "speed": 1.1})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.headers["X-PCM-Sample-Rate"], "24000")
            self.assertEqual(r.content, b"\x00\x01"*2)
            self.assertEqual(mock.call_count, 2)

    def test_prepare_does_not_play_audio_or_use_user_text(self):
        with TestClient(app) as client, patch("server.synthesize", return_value=b"\x00\x01") as synth:
            result = client.post("/api/tts/prepare", json={"voice": "bf_emma", "speed": 0.85})
            self.assertEqual(result.status_code, 200)
            self.assertGreaterEqual(result.json()["elapsed_ms"], 0)
            synth.assert_called_once_with("Ready.", "bf_emma", 0.85)
            self.assertEqual(client.post("/api/tts/prepare", json={"speed": 12}).status_code, 422)
        with TestClient(app) as client, patch("server.synthesize", side_effect=RuntimeError("missing")):
            self.assertEqual(client.post("/api/tts/prepare", json={}).status_code, 503)
