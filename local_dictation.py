"""Bounded, opt-in offline dictation. Audio stays in memory."""
import asyncio
import os
import time
from functools import lru_cache
from pathlib import Path
from collections import deque
from queue import Queue, Empty, Full

from starlette.concurrency import run_in_threadpool

MODEL_PATH = Path(__file__).parent / "models" / "faster-whisper-base"
MAX_SECONDS = 30


@lru_cache(maxsize=1)
def load_model(path):
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise ValueError("Install requirements-dictation.txt to use local dictation.") from exc
    if not all((Path(path) / name).is_file() for name in ("model.bin", "config.json", "tokenizer.json", "vocabulary.txt")):
        raise ValueError("Whisper model missing. Follow the dictation setup in README.md.")
    return WhisperModel(path, device="cpu", compute_type="int8", local_files_only=True)


def open_dictation():
    import sounddevice as sd
    model = load_model(os.environ.get("WHISPER_MODEL_PATH", str(MODEL_PATH)))
    rate = int(sd.query_devices(kind="input")["default_samplerate"])
    return sd, model, rate


def resample_pcm(pcm, rate):
    import av
    import numpy as np

    frame = av.AudioFrame.from_ndarray(
        np.frombuffer(pcm, dtype=np.int16).reshape(1, -1),
        format="s16", layout="mono",
    )
    frame.sample_rate = rate
    resampler = av.AudioResampler(format="fltp", layout="mono", rate=16000)
    frames = resampler.resample(frame) + resampler.resample(None)
    return np.concatenate([f.to_ndarray().reshape(-1) for f in frames])


def transcribe(model, pcm, rate, language=None):
    if len(pcm) < rate:  # Less than half a second of int16 mono audio.
        return ""
    source = resample_pcm(pcm, rate)
    segments, _ = model.transcribe(
        source, beam_size=3, vad_filter=True,
        condition_on_previous_text=False, language=language,
    )
    return " ".join(s.text.strip() for s in segments).strip()


class SpeechBoundary:
    """Silero VAD on a rolling one-second window; 250 ms device blocks."""
    def __init__(self, rate, silence_seconds=1.0, max_seconds=15):
        self.rate = rate
        self.silence_seconds = silence_seconds
        self.max_seconds = max_seconds
        self.reset()

    def reset(self):
        self.window = deque(maxlen=4)
        self.pre_roll = deque(maxlen=3)
        self.audio = bytearray()
        self.silence = 0.0

    def is_speech(self, chunk):
        from faster_whisper.vad import get_speech_timestamps
        self.window.append(chunk)
        samples = resample_pcm(b"".join(self.window), self.rate)
        spans = get_speech_timestamps(
            samples, threshold=0.5, min_speech_duration_ms=80,
            min_silence_duration_ms=100, speech_pad_ms=0,
        )
        # Only classify the newest chunk, not intervening earlier speech.
        cutoff = len(samples) - round(len(chunk) / (2 * self.rate) * 16000)
        return any(span["end"] > cutoff for span in spans)

    def feed(self, chunk):
        speech = self.is_speech(chunk)
        duration = len(chunk) / (2 * self.rate)
        if not self.audio:
            if not speech:
                self.pre_roll.append(chunk)
                return None
            self.audio.extend(b"".join(self.pre_roll))
            self.pre_roll.clear()
        self.audio.extend(chunk)
        self.silence = 0.0 if speech else self.silence + duration
        if (self.silence >= self.silence_seconds
                or len(self.audio) >= self.max_seconds * self.rate * 2):
            completed = bytes(self.audio)
            self.reset()
            return completed
        return None


class WhisperRecognizer:
    """Same finalized-utterance interface as the existing Vosk loop."""
    def __init__(self, model, rate):
        self.model, self.rate = model, rate
        self.boundary = SpeechBoundary(rate)
        self.keep_for_signal = False
        self._completed = None
        self.text = ""
        self.elapsed_ms = None
        self.started_at = None

    def AcceptWaveform(self, chunk):
        was_speaking = bool(self.boundary.audio)
        pcm = self.boundary.feed(chunk)
        if not was_speaking and (self.boundary.audio or pcm is not None):
            self.started_at = time.monotonic()
        if pcm is None:
            return False
        start = time.monotonic()
        self.text = transcribe(self.model, pcm, self.rate, language="en")
        if self.keep_for_signal:
            self._completed = pcm
        self.elapsed_ms = round((time.monotonic() - start) * 1000)
        return True

    def take_audio(self):
        pcm, self._completed = self._completed, None
        return pcm

    def Result(self):
        import json
        return json.dumps({"text": self.text, "elapsed_ms": self.elapsed_ms, "started_at": self.started_at})

    def Reset(self):
        self._completed = None
        self.boundary.reset()
        self.text = ""
        self.started_at = None


def open_whisper_recognizer():
    sd, model, rate = open_dictation()
    return sd, WhisperRecognizer(model, rate), rate


async def dictate(ws, auto_finish=False):
    await ws.send_json({"state": "Loading offline dictation model"})
    receiver = asyncio.create_task(ws.receive_text())
    try:
        sd, model, rate = await run_in_threadpool(open_dictation)
        if receiver.done():
            return
        audio = bytearray()
        limit = MAX_SECONDS * rate * 2
        boundary = SpeechBoundary(rate, silence_seconds=1.5, max_seconds=MAX_SECONDS) if auto_finish else None
        chunks = Queue(maxsize=8)

        def callback(data, frames, timing, status):
            # Stop accumulating at 30 seconds even if the browser is suspended.
            remaining = limit - len(audio)
            if remaining > 0:
                audio.extend(bytes(data)[:remaining])
            if auto_finish:
                try:
                    chunks.put_nowait(bytes(data))
                except Full:
                    pass

        with sd.RawInputStream(samplerate=rate, blocksize=rate // 4 if auto_finish else 0, dtype="int16",
                               channels=1, callback=callback) as stream:
            await ws.send_json({"state": "Dictating · microphone on", "recording": True})
            deadline = time.monotonic() + MAX_SECONDS
            while not receiver.done() and time.monotonic() < deadline and len(audio) < limit:
                if not stream.active:
                    raise RuntimeError("Microphone disconnected")
                if boundary is not None:
                    try:
                        chunk = chunks.get_nowait()
                    except Empty:
                        await asyncio.sleep(0.03)
                        continue
                    if await run_in_threadpool(boundary.feed, chunk) is not None:
                        break
                await asyncio.sleep(0.01)
        # Stream is closed before any inference. Disconnect/cancel discards audio.
        if receiver.done() and receiver.result() != "finish":
            return
        if receiver.done():
            receiver = asyncio.create_task(ws.receive_text())
        await ws.send_json({"state": "Transcribing locally · microphone off", "recording": False})
        start = time.monotonic()
        text = await run_in_threadpool(transcribe, model, bytes(audio), rate)
        elapsed_ms = round((time.monotonic() - start) * 1000)
        if not receiver.done():
            await ws.send_json({"dictation": text, "elapsed_ms": elapsed_ms})
    finally:
        if not receiver.done():
            receiver.cancel()
        await asyncio.gather(receiver, return_exceptions=True)
