"""Opt-in loopback microphone session. Nothing is recorded or uploaded."""
import asyncio
import json
import os
import re
import time
from pathlib import Path
from queue import Queue, Empty, Full

from fastapi import WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

MODEL = Path(__file__).parent / "models" / "vosk-model-small-en-us-0.15"
session_lock = asyncio.Lock()


def normalize(text):
    return " ".join(re.findall(r"[a-z]+", text.lower()))


class WakePhrase:
    def __init__(self, phrase):
        self.phrase = normalize(phrase)
        if (not 2 <= len(self.phrase.split()) <= 8 or len(phrase) > 80
                or not re.fullmatch(r"[a-zA-Z]+(?: +[a-zA-Z]+){1,7}", phrase.strip())):
            raise ValueError("Use a wake phrase of 2–8 English words.")
        self.until = 0

    def accept(self, text, now):
        text = normalize(text)
        if not text:
            return None
        if text == self.phrase:
            self.until = now + 8
            return None
        if text.startswith(self.phrase + " "):
            self.until = 0
            return text[len(self.phrase) + 1:]
        if self.until > now:
            self.until = 0
            return text
        self.until = 0
        return None


def open_recognizer():
    import sounddevice as sd
    from vosk import Model, KaldiRecognizer, SetLogLevel

    path = Path(os.environ.get("VOSK_MODEL_PATH", str(MODEL)))
    if not (path / "am").is_dir():
        raise ValueError("Vosk model missing. Follow the voice setup in README.md.")
    SetLogLevel(-1)
    rate = int(sd.query_devices(kind="input")["default_samplerate"])
    model = Model(str(path))
    return sd, KaldiRecognizer(model, rate), rate


async def voice_socket(ws: WebSocket):
    # Browser WebSockets do not pass through HTTP origin middleware.
    host = ws.headers.get("host", "")
    if (
        host.split(":")[0] not in ("localhost", "127.0.0.1", "testserver")
        or ws.headers.get("origin") != "http://" + host
    ):
        await ws.close(code=1008)
        return
    await ws.accept()
    if session_lock.locked():
        await ws.send_json({"error": "Another local voice session is active."})
        await ws.close()
        return
    async with session_lock:
        receiver = None
        try:
            config = await asyncio.wait_for(ws.receive_json(), 5)
            if not isinstance(config, dict) or config.get("enable") is not True:
                raise ValueError("Enable local listening explicitly.")
            phrase = config.get("phrase")
            if not isinstance(phrase, str):
                raise ValueError("Enter a wake phrase.")
            wake = WakePhrase(phrase)
            await ws.send_json({"state": "Loading offline voice model"})
            # Detect tab closure even while the model is loading or audio is quiet.
            receiver = asyncio.create_task(ws.receive_text())
            sd, rec, rate = await run_in_threadpool(open_recognizer)
            if receiver.done():
                return
            audio = Queue(maxsize=12)

            def callback(data, frames, timing, status):
                try:
                    audio.put_nowait(bytes(data))
                except Full:
                    pass

            while not receiver.done():
                with sd.RawInputStream(
                    samplerate=rate, blocksize=4000, dtype="int16",
                    channels=1, callback=callback,
                ) as stream:
                    await ws.send_json({"state": "Standby · waiting for wake phrase"})
                    command = None
                    while not receiver.done():
                        now = time.monotonic()
                        if wake.until and now >= wake.until:
                            wake.until = 0
                            rec.Reset()
                            await ws.send_json({"state": "Standby · waiting for wake phrase"})
                        if not stream.active:
                            raise RuntimeError("Microphone disconnected")
                        try:
                            chunk = audio.get_nowait()
                        except Empty:
                            await asyncio.sleep(0.03)
                            continue
                        if await run_in_threadpool(rec.AcceptWaveform, chunk):
                            was_awake = bool(wake.until)
                            command = wake.accept(json.loads(rec.Result()).get("text", ""), time.monotonic())
                            if command:
                                break
                            if wake.until and not was_awake:
                                await ws.send_json({"state": "Awake · say your command"})
                        await asyncio.sleep(0)
                if receiver.done():
                    return
                # Release the mic while executing the command / speaking.
                await ws.send_json({"command": command})
                if await asyncio.wait_for(receiver, 60) != "resume":
                    return
                receiver = asyncio.create_task(ws.receive_text())
                while not audio.empty():
                    audio.get_nowait()
                rec.Reset()
                wake.until = 0
        except WebSocketDisconnect:
            pass
        except (ValueError, ImportError, TimeoutError) as exc:
            message = (
                str(exc) if isinstance(exc, ValueError)
                else "Install requirements-voice.txt for offline voice."
                if isinstance(exc, ImportError)
                else "Voice session timed out. Start again."
            )
            try:
                await ws.send_json({"error": message})
            except (WebSocketDisconnect, RuntimeError, OSError):
                pass
        except Exception:
            try:
                await ws.send_json({"error": "Local microphone or model unavailable. Check Windows microphone permissions and setup."})
            except (WebSocketDisconnect, RuntimeError, OSError):
                pass
        finally:
            if receiver:
                if not receiver.done():
                    receiver.cancel()
                await asyncio.gather(receiver, return_exceptions=True)
            try:
                await ws.close()
            except (WebSocketDisconnect, RuntimeError, OSError):
                pass
