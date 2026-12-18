import unittest
import importlib.util
from unittest.mock import patch, Mock
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from local_dictation import transcribe
from server import app


class DictationTests(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("av"), "Optional dictation dependencies not installed")
    def test_pcm_transcribes_in_memory(self):
        model = Mock()
        def transcribe_array(source, **kwargs):
            self.assertTrue(kwargs["vad_filter"])
            self.assertEqual(source.shape, (16000,))
            self.assertEqual(str(source.dtype), "float32")
            return [Mock(text="Hello Miku."), Mock(text="Recommend a movie.")], None
        model.transcribe.side_effect = transcribe_array
        self.assertEqual(transcribe(model, b"\0" * 96000, 48000), "Hello Miku. Recommend a movie.")
        self.assertEqual(transcribe(model, bytes(10), 48000), "")

    def test_finish_and_cancel(self):
        active = []
        class Stream:
            active = True
            def __init__(self, callback, **kwargs):
                self.callback = callback
            def __enter__(self):
                active.append(True)
                self.callback(bytes(32000), 16000, None, None)
                return self
            def __exit__(self, *args):
                active.pop()
        class Device:
            RawInputStream = Stream

        def fake_transcribe(model, pcm, rate):
            self.assertFalse(active)
            self.assertEqual(len(pcm), 32000)
            return "Recommend a movie."

        with TestClient(app) as client, patch("local_dictation.open_dictation", return_value=(Device, object(), 16000)), patch("local_dictation.transcribe", side_effect=fake_transcribe) as decode:
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "mode": "dictation"})
                self.assertIn("Loading", ws.receive_json()["state"])
                self.assertTrue(ws.receive_json()["recording"])
                ws.send_text("finish")
                self.assertFalse(ws.receive_json()["recording"])
                self.assertEqual(ws.receive_json(), {"dictation": "Recommend a movie."})
                with self.assertRaises(WebSocketDisconnect):
                    ws.receive_json()
            self.assertFalse(active)
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "mode": "dictation"})
                ws.receive_json()
                ws.receive_json()
                ws.send_text("cancel")
                with self.assertRaises(WebSocketDisconnect):
                    ws.receive_json()
            self.assertEqual(decode.call_count, 1)
            self.assertFalse(active)

    def test_missing_model(self):
        with TestClient(app) as client, patch("local_dictation.open_dictation", side_effect=ValueError("Whisper model missing")):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "mode": "dictation"})
                ws.receive_json()
                self.assertIn("Whisper model missing", ws.receive_json()["error"])
