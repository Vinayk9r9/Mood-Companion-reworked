import json
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from local_voice import WakePhrase
from server import app


class VoiceTests(unittest.TestCase):
    def test_custom_phrase(self):
        wake = WakePhrase("Hey Blue Sky")
        self.assertIsNone(wake.accept("recommend a movie", 1))
        self.assertIsNone(wake.accept("hey blue skyline", 2))
        self.assertEqual(wake.accept("HEY BLUE SKY, recommend a movie", 3), "recommend a movie")
        self.assertIsNone(wake.accept("hey blue sky", 4))
        self.assertEqual(wake.accept("play music", 5), "play music")
        self.assertIsNone(wake.accept("play music", 6))
        wake.accept("hey blue sky", 7)
        self.assertIsNone(wake.accept("play music", 16))
        self.assertEqual(wake.accept("Hey Blue Sky, Find a 15 minute activity.", 20), "Find a 15 minute activity")

    def test_sensitivity_alias_and_invalid_phrase(self):
        with self.assertRaises(ValueError):
            WakePhrase("Miku")
        with self.assertRaises(ValueError):
            WakePhrase("Hello Sky", alias="Sky")
        exact = WakePhrase("Hello Computer")
        self.assertIsNone(exact.accept("hello commuter play music", 1))
        balanced = WakePhrase("Hello Computer", "balanced")
        self.assertEqual(balanced.accept("hello commuter play music", 1), "play music")
        self.assertIsNone(balanced.accept("a hello computer play music", 2))
        self.assertIsNone(balanced.accept("hey radio play music", 3))
        alias = WakePhrase("Hello Miku", alias="hello me co")
        self.assertEqual(alias.accept("hello me co recommend a movie", 4), "recommend a movie")
        self.assertIsNone(alias.accept("hello me co", 5))
        self.assertEqual(alias.accept("play music", 6), "play music")

    def test_calibration_does_not_dispatch_commands(self):
        opened = []
        class Stream:
            active = True
            def __init__(self, callback, **kwargs):
                self.callback = callback
            def __enter__(self):
                opened.append(True)
                self.callback(b"dummy", 0, None, None)
                return self
            def __exit__(self, *args):
                opened.pop()
        class Rec:
            def AcceptWaveform(self, data):
                return True
            def Result(self):
                return json.dumps({"text": "hello me co"})
        class Device:
            RawInputStream = Stream
        with TestClient(app) as client, patch("local_voice.open_recognizer", return_value=(Device, Rec(), 16000)):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "phrase": "hello miku", "test": True})
                self.assertIn("Loading", ws.receive_json()["state"])
                self.assertIn("Testing", ws.receive_json()["state"])
                self.assertEqual(ws.receive_json(), {"testResult": {"heard": "hello me co", "matched": False}})
                self.assertFalse(opened)
                with self.assertRaises(WebSocketDisconnect):
                    ws.receive_json()

    def test_origin_and_opt_in(self):
        with TestClient(app) as client, patch("local_voice.open_recognizer") as mic:
            with self.assertRaises(WebSocketDisconnect):
                with client.websocket_connect("/api/voice", headers={"origin": "https://other.test"}):
                    pass
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"phrase": "hey sky"})
                self.assertIn("error", ws.receive_json())
            mic.assert_not_called()

    def test_session_releases_microphone_and_resumes(self):
        transcripts = iter(["background words", "hello sky", "recommend a movie", "hello sky play music"])
        opened, closed = [], []

        class Stream:
            active = True
            def __init__(self, callback, **kwargs):
                self.callback = callback
            def __enter__(self):
                opened.append(1)
                for _ in range(3 if len(opened) == 1 else 1):
                    self.callback(b"dummy", 0, None, None)
                return self
            def __exit__(self, *args):
                closed.append(1)

        class Rec:
            def AcceptWaveform(self, data):
                return True
            def Result(self):
                return json.dumps({"text": next(transcripts)})
            def Reset(self):
                pass

        class Device:
            RawInputStream = Stream

        with TestClient(app) as client, patch("local_voice.open_recognizer", return_value=(Device, Rec(), 16000)):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "phrase": "hello sky"})
                self.assertIn("Loading", ws.receive_json()["state"])
                self.assertIn("Standby", ws.receive_json()["state"])
                self.assertIn("Awake", ws.receive_json()["state"])
                self.assertEqual(ws.receive_json()["command"], "recommend a movie")
                self.assertEqual(len(closed), 1)
                ws.send_text("resume")
                self.assertIn("Standby", ws.receive_json()["state"])
                self.assertEqual(ws.receive_json()["command"], "play music")
                self.assertEqual(len(closed), 2)
        self.assertEqual(opened, closed)

    def test_opted_in_followups_are_bounded_and_mic_released(self):
        messages = iter(["hello sky recommend music", "number two", "save this",
                         "another question", "what is jazz", "end conversation",
                         "hello sky test"])
        opened, closed = [], []

        class Stream:
            active = True
            def __init__(self, callback, **kwargs):
                self.callback = callback
            def __enter__(self):
                opened.append(1)
                self.callback(b"dummy", 0, None, None)
                return self
            def __exit__(self, *args):
                closed.append(1)

        class Rec:
            def AcceptWaveform(self, data):
                return True
            def Result(self):
                return json.dumps({"text": next(messages)})
            def Reset(self):
                pass

        class Device:
            RawInputStream = Stream

        with TestClient(app) as client, patch("local_voice.open_recognizer", return_value=(Device, Rec(), 16000)):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "phrase": "hello sky", "followup": True})
                self.assertIn("Loading", ws.receive_json()["state"])
                self.assertIn("Standby", ws.receive_json()["state"])
                self.assertEqual(ws.receive_json()["command"], "recommend music")
                for expected in ["number two", "save this", "another question", "what is jazz", "end conversation"]:
                    self.assertEqual(len(opened), len(closed))
                    ws.send_text("resume-followup")
                    self.assertIn("Follow-up", ws.receive_json()["state"])
                    self.assertEqual(ws.receive_json()["command"], expected)
                ws.send_text("resume-followup")
                self.assertIn("Standby", ws.receive_json()["state"])
                self.assertEqual(ws.receive_json()["command"], "test")
        self.assertEqual(opened, closed)

    def test_missing_model(self):
        with TestClient(app) as client, patch("local_voice.open_recognizer", side_effect=ValueError("Vosk model missing")):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "phrase": "hello sky"})
                ws.receive_json()
                self.assertIn("model missing", ws.receive_json()["error"])

    def test_whisper_dispatches_only_after_wake_phrase(self):
        transcripts = iter(["unrelated background speech", "Hey Miku, Find a 15 minute activity."])
        class Stream:
            active = True
            def __init__(self, callback, **kwargs):
                self.callback = callback
                self.assert_block = kwargs["blocksize"]
            def __enter__(self):
                assert self.assert_block == 4000
                self.callback(b"dummy", 0, None, None)
                self.callback(b"dummy", 0, None, None)
                return self
            def __exit__(self, *args):
                pass
        class Device:
            RawInputStream = Stream
        class Rec:
            def AcceptWaveform(self, data):
                return True
            def Result(self):
                return json.dumps({"text": next(transcripts), "elapsed_ms": 123})
        with TestClient(app) as client, patch("local_voice.open_whisper_recognizer", return_value=(Device, Rec(), 16000)):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "phrase": "Hey Miku", "engine": "whisper"})
                ws.receive_json()
                ws.receive_json()
                self.assertEqual(ws.receive_json(), {"command": "Find a 15 minute activity", "elapsed_ms": 123})

    def test_wake_chime_pauses_and_flushes_microphone(self):
        transcripts = iter(["hey miku", "recommend music"])
        events = []

        class Stream:
            active = True
            def __init__(self, callback, **kwargs):
                self.callback = callback
            def __enter__(self):
                self.callback(b"wake", 0, None, None)
                self.callback(b"stale", 0, None, None)
                return self
            def __exit__(self, *args):
                events.append("closed")
            def stop(self):
                self.active = False
                events.append("paused")
            def start(self):
                self.active = True
                events.append("resumed")
                self.callback(b"command", 0, None, None)

        class Rec:
            def AcceptWaveform(self, data):
                events.append(data)
                return True
            def Result(self):
                return json.dumps({"text": next(transcripts)})
            def Reset(self):
                events.append("reset")

        class Device:
            RawInputStream = Stream

        with TestClient(app) as client, patch("local_voice.open_recognizer", return_value=(Device, Rec(), 16000)):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "phrase": "hey miku", "wakeChime": True})
                ws.receive_json()
                ws.receive_json()
                cue = ws.receive_json()
                self.assertEqual(cue["cue"], "wake")
                self.assertEqual(events, [b"wake", "paused"])
                ws.send_text("cue-done")
                self.assertIn("Awake", ws.receive_json()["state"])
                self.assertEqual(ws.receive_json()["command"], "recommend music")
                self.assertEqual(events, [b"wake", "paused", "reset", "resumed", b"command", "closed"])

    def test_disconnect_during_chime_does_not_resume_capture(self):
        events = []

        class Stream:
            active = True
            def __init__(self, callback, **kwargs):
                self.callback = callback
            def __enter__(self):
                self.callback(b"wake", 0, None, None)
                return self
            def __exit__(self, *args):
                events.append("closed")
            def stop(self):
                events.append("paused")
            def start(self):
                events.append("resumed")

        class Rec:
            def AcceptWaveform(self, data):
                return True
            def Result(self):
                return json.dumps({"text": "hey miku"})

        class Device:
            RawInputStream = Stream

        with TestClient(app) as client, patch("local_voice.open_recognizer", return_value=(Device, Rec(), 16000)):
            with client.websocket_connect("/api/voice", headers={"origin": "http://testserver"}) as ws:
                ws.send_json({"enable": True, "phrase": "hey miku", "wakeChime": True})
                ws.receive_json()
                ws.receive_json()
                self.assertEqual(ws.receive_json()["cue"], "wake")
            self.assertEqual(events, ["paused", "closed"])
