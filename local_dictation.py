"""Bounded, opt-in offline dictation. Audio stays in memory."""
import asyncio
import os
import time
from functools import lru_cache
from pathlib import Path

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


def transcribe(model, pcm, rate):
    if len(pcm) < rate:  # Less than half a second of int16 mono audio.
        return ""
    import av
    import numpy as np

    # Resample directly in memory; avoid container decoding/version differences.
    frame = av.AudioFrame.from_ndarray(
        np.frombuffer(pcm, dtype=np.int16).reshape(1, -1),
        format="s16", layout="mono",
    )
    frame.sample_rate = rate
    resampler = av.AudioResampler(format="fltp", layout="mono", rate=16000)
    frames = resampler.resample(frame) + resampler.resample(None)
    source = np.concatenate([f.to_ndarray().reshape(-1) for f in frames])
    segments, _ = model.transcribe(
        source, beam_size=3, vad_filter=True,
        condition_on_previous_text=False,
    )
    return " ".join(s.text.strip() for s in segments).strip()


async def dictate(ws):
    await ws.send_json({"state": "Loading offline dictation model"})
    receiver = asyncio.create_task(ws.receive_text())
    try:
        sd, model, rate = await run_in_threadpool(open_dictation)
        if receiver.done():
            return
        audio = bytearray()
        limit = MAX_SECONDS * rate * 2

        def callback(data, frames, timing, status):
            # Stop accumulating at 30 seconds even if the browser is suspended.
            remaining = limit - len(audio)
            if remaining > 0:
                audio.extend(bytes(data)[:remaining])

        with sd.RawInputStream(samplerate=rate, blocksize=0, dtype="int16",
                               channels=1, callback=callback) as stream:
            await ws.send_json({"state": "Dictating · microphone on", "recording": True})
            deadline = time.monotonic() + MAX_SECONDS
            while not receiver.done() and time.monotonic() < deadline and len(audio) < limit:
                if not stream.active:
                    raise RuntimeError("Microphone disconnected")
                await asyncio.sleep(0.05)
        # Stream is closed before any inference. Disconnect/cancel discards audio.
        if receiver.done() and receiver.result() != "finish":
            return
        if receiver.done():
            receiver = asyncio.create_task(ws.receive_text())
        await ws.send_json({"state": "Transcribing locally · microphone off", "recording": False})
        text = await run_in_threadpool(transcribe, model, bytes(audio), rate)
        if not receiver.done():
            await ws.send_json({"dictation": text})
    finally:
        if not receiver.done():
            receiver.cancel()
        await asyncio.gather(receiver, return_exceptions=True)
