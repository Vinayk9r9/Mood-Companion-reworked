import json
import unittest
from unittest.mock import patch, Mock
from importlib.util import find_spec

import numpy as np
from fastapi.testclient import TestClient

from server import app
from local_dictation import WhisperRecognizer
from local_voice import check_tone_for
from local_signals import TEXT_LABELS, VOICE_LABELS, decision, speech_samples, text_signal
from setup_signals import valid
from pathlib import Path


class SignalTests(unittest.TestCase):
    def test_label_order_and_abstention(self):
        for names in (TEXT_LABELS, VOICE_LABELS):
            for i, name in enumerate(names):
                result = decision(np.eye(len(names))[i]*10, names)
                self.assertEqual(result["label"], "Neutral" if name == "Calm" else name)
            self.assertEqual(decision(np.zeros(len(names)), names)["label"], "Uncertain")
        self.assertFalse(valid(Path(__file__), "voice.onnx"))

    def test_missing_or_bad_model_and_bounded_endpoint(self):
        with TestClient(app) as client, patch("local_signals.installed",return_value=False):
            self.assertEqual(client.post("/api/signals/text",json={"text":"I had a rough day"}).json(), {"status":"missing"})
            self.assertEqual(client.post("/api/signals/text",json={"text":"x"*481}).status_code,422)
            self.assertEqual(client.post("/api/signals/text",json={"text":"hi"},headers={"origin":"https://other.test"}).status_code,403)
        with patch("local_signals.installed",return_value=True),patch("local_signals.load",side_effect=ValueError("bad model")):
            self.assertEqual(text_signal("example"), {"status":"unavailable"})

    @unittest.skipUnless(find_spec("av"), "Optional Whisper dependencies")
    def test_audio_bounds_normalization_and_quality(self):
        rate = 16000
        self.assertIsNone(speech_samples(bytes(rate*3),rate))
        self.assertIsNone(speech_samples(bytes(20),rate))
        t = np.arange(rate*6)/rate
        x = np.sin(2*np.pi*t*220)*9000
        self.assertIsNone(speech_samples(x.astype("int16").tobytes(),rate))
        clip = speech_samples((x*(1+np.sin(5*t))).astype("int16").tobytes(),rate)
        self.assertEqual(clip.shape, (1,rate*4))
        self.assertAlmostEqual(float(clip.std()),1,places=4)
        self.assertAlmostEqual(float(clip.mean()),0,places=5)

    def test_skip_tone_for_controls_and_general_questions(self):
        for prompt in ("number two","stop listening","explain photosynthesis","no thanks","thank you","save it"):
            self.assertFalse(check_tone_for(prompt))
        for prompt in ("I'm feeling okay", "I had a rough day", "Check my tone", "Suggest music"):
            self.assertTrue(check_tone_for(prompt))

    def test_whisper_signal_audio_is_single_use_and_disabled_by_default(self):
        rec = WhisperRecognizer(None,16000)
        with patch.object(rec.boundary,"feed",return_value=b"audio"),patch("local_dictation.transcribe",return_value="test"):
            rec.AcceptWaveform(b"test")
            self.assertIsNone(rec.take_audio())
            rec.keep_for_signal=True
            rec.AcceptWaveform(b"test")
            self.assertEqual(rec.take_audio(),b"audio")
            self.assertIsNone(rec.take_audio())
            rec.AcceptWaveform(b"test")
            rec.Reset()
            self.assertIsNone(rec.take_audio())

    def test_only_accepted_commands_reach_classifier_after_mic_closes(self):
        active = []
        class Stream:
            def __init__(self, callback, **kwargs):
                self.callback = callback
            def __enter__(self):
                self.active = True
                active.append(True)
                for _ in range(3):
                    self.callback(b"chunk",0,None,None)
                return self
            def __exit__(self,*args):
                active.clear()
        rec = Mock()
        rec.AcceptWaveform.return_value = True
        rec.Result.side_effect = [json.dumps({"text":s}) for s in ("background", "hello sky","recommend a film")]
        rec.take_audio.side_effect = [b"background", b"wake", b"command"]
        def classify(pcm, rate):
            self.assertFalse(active)
            return {"label":"Happy","score":.8,"status":"ok"}
        with TestClient(app) as client, patch("local_voice.open_whisper_recognizer",return_value=(Mock(RawInputStream=Stream),rec,16000)), patch("local_voice.voice_signal",side_effect=classify) as model:
            with client.websocket_connect("/api/voice",headers={"origin":"http://testserver"}) as ws:
                ws.send_json({"enable":True,"engine":"whisper","phrase":"hello sky","voiceSignal":True})
                for _ in range(3):
                    self.assertIn("state",ws.receive_json())
                result = ws.receive_json()
                self.assertEqual(result["voiceSignal"]["label"],"Happy")
                self.assertEqual(result["command"],"recommend a film")
                model.assert_called_once_with(b"command",16000)
                self.assertNotIn("audio",result)
