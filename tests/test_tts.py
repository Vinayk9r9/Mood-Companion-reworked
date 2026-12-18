import unittest
from unittest.mock import patch
import numpy as np
from fastapi.testclient import TestClient
from local_tts import speech_chunks, synthesize
from server import app


class TtsTests(unittest.TestCase):
    def test_chunking_preserves_words_and_bounds(self):
        text = "A gentle voice speaks. " + "word " * 70 + "done."
        parts = list(speech_chunks(text))
        self.assertEqual(" ".join(parts), " ".join(text.split()))
        self.assertTrue(all(0 < len(p) <= 160 for p in parts))
        self.assertEqual(list(speech_chunks("   ")), [])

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
