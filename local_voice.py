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
from local_dictation import dictate, open_whisper_recognizer
from local_signals import voice_signal

MODEL = Path(__file__).parent / "models" / "vosk-model-small-en-us-0.15"
session_lock = asyncio.Lock()


def normalize(text):
    return " ".join(re.findall(r"[a-z]+", text.lower()))


def valid_phrase(phrase):
    return isinstance(phrase, str) and len(phrase) <= 80 and bool(
        re.fullmatch(r"[a-zA-Z]+(?: +[a-zA-Z]+){1,7}", phrase.strip())
    )


def check_tone_for(command):
    # Control commands, title/number choices and general Q&A bypass the model.
    return bool(re.match(
        r"^(?:i|my|recommend|suggest|find|give me|show me|play|check my tone)\b",
        command.strip(), re.I,
    ))


def one_edit(a, b):
    """A single substitution, insertion, deletion, or adjacent transposition."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        differences = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
        return len(differences) <= 1 or (
            len(differences) == 2 and differences[1] == differences[0] + 1
            and a[differences[0]] == b[differences[1]]
            and a[differences[1]] == b[differences[0]]
        )
    if len(a) > len(b):
        a, b = b, a
    return any(b[:i] + b[i+1:] == a for i in range(len(b)))


class WakePhrase:
    def __init__(self, phrase, sensitivity="exact", alias=""):
        if not valid_phrase(phrase) or not isinstance(alias, str) or (alias and not valid_phrase(alias)):
            raise ValueError("Use a wake phrase and optional alias of 2–8 English words.")
        if sensitivity not in ("exact", "balanced"):
            raise ValueError("Invalid wake phrase sensitivity.")
        self.phrase = normalize(phrase)
        self.alias = normalize(alias)
        self.sensitivity = sensitivity
        self.until = 0

    def prefix_length(self, text):
        words = normalize(text).split()
        for candidate in sorted((self.phrase, self.alias), key=lambda p: len(p.split()), reverse=True):
            if not candidate:
                continue
            expected = candidate.split()
            if words[:len(expected)] == expected:
                return len(expected)
        if self.sensitivity == "balanced":
            expected = self.phrase.split()
            heard = words[:len(expected)]
            if len(heard) == len(expected):
                mismatches = [(a, b) for a, b in zip(expected, heard) if a != b]
                # Keep at least one word exact; avoid fuzzy matching short words.
                if len(mismatches) == 1:
                    a, b = mismatches[0]
                    if min(len(a), len(b)) >= 4 and one_edit(a, b):
                        return len(expected)
        return 0

    def accept(self, text, now):
        if not text.strip():
            return None
        prefix = self.prefix_length(text)
        if prefix:
            words = list(re.finditer(r"[a-z]+", text, re.IGNORECASE))
            command = text[words[prefix - 1].end():].strip(" \t\r\n,.:;!?-")
            self.until = 0 if command else now + 8
            return command or None
        if self.until > now:
            self.until = 0
            return text.strip()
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
            if config.get("mode") == "dictation":
                await dictate(ws, auto_finish=config.get("autoFinish") is True)
                return
            phrase = config.get("phrase")
            if not isinstance(phrase, str):
                raise ValueError("Enter a wake phrase.")
            wake = WakePhrase(phrase, config.get("sensitivity", "exact"), config.get("alias", ""))
            testing = config.get("test") is True
            wake_chime = config.get("wakeChime") is True and not testing
            followup_enabled = config.get("followup") is True and not testing
            followup_active = False
            followup_remaining = 0
            engine = config.get("engine", "vosk")
            if engine not in ("vosk", "whisper"):
                raise ValueError("Invalid recognizer.")
            await ws.send_json({"state": "Loading offline voice model"})
            # Detect tab closure even while the model is loading or audio is quiet.
            receiver = asyncio.create_task(ws.receive_text())
            sd, rec, rate = await run_in_threadpool(open_whisper_recognizer if engine == "whisper" else open_recognizer)
            if receiver.done():
                return
            analyze_voice = engine == "whisper" and not testing and config.get("voiceSignal") is True
            if analyze_voice:
                rec.keep_for_signal = True
            audio = Queue(maxsize=12)

            def callback(data, frames, timing, status):
                try:
                    audio.put_nowait(bytes(data))
                except Full:
                    pass

            while not receiver.done():
                with sd.RawInputStream(
                    samplerate=rate, blocksize=rate // 4 if engine == "whisper" else 4000, dtype="int16",
                    channels=1, callback=callback,
                ) as stream:
                    await ws.send_json({"state": "Testing · say your wake phrase" if testing else
                                        "Follow-up · reply within 15 seconds" if followup_active else
                                        "Standby · waiting for wake phrase"})
                    deadline = time.monotonic() + 12
                    result = None
                    command = None
                    command_audio = None
                    elapsed_ms = None
                    while not receiver.done():
                        now = time.monotonic()
                        if testing and now >= deadline:
                            result = {"heard": "", "matched": False}
                            break
                        if wake.until and now >= wake.until and not (
                            engine == "whisper" and rec.boundary.audio
                        ):
                            wake.until = 0
                            followup_active = False
                            followup_remaining = 0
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
                            recognition = json.loads(rec.Result())
                            heard = recognition.get("text", "")
                            elapsed_ms = recognition.get("elapsed_ms")
                            if testing and normalize(heard):
                                result = {"heard": heard, "matched": wake.prefix_length(heard) == len(normalize(heard).split())}
                                break
                            if testing:
                                continue
                            at = time.monotonic()
                            # A command may finish decoding after the wake window.
                            if wake.until and not wake.prefix_length(heard):
                                at = recognition.get("started_at") or at
                            if wake.prefix_length(heard):
                                followup_active = False
                                followup_remaining = 5
                            command = wake.accept(heard, at)
                            if analyze_voice:
                                # Drain every final utterance, including ignored standby speech.
                                if command:
                                    command_audio = rec.take_audio()
                                else:
                                    rec.take_audio()
                            if command:
                                if followup_active:
                                    followup_remaining = max(0, followup_remaining - 1)
                                break
                            if followup_active and not wake.until:
                                followup_active = False
                                followup_remaining = 0
                                await ws.send_json({"state": "Standby · waiting for wake phrase"})
                            if wake.until and not was_awake:
                                if wake_chime:
                                    # Pause capture so the speaker cannot feed the chime
                                    # back into the recognizer as a command.
                                    await run_in_threadpool(stream.stop)
                                    while not audio.empty():
                                        audio.get_nowait()
                                    await ws.send_json({"state": "Wake recognized · microphone paused for chime", "cue": "wake", "elapsed_ms": elapsed_ms})
                                    if await asyncio.wait_for(receiver, 4) != "cue-done":
                                        return
                                    receiver = asyncio.create_task(ws.receive_text())
                                    # Allow the output device's short tail to decay.
                                    await asyncio.sleep(0.08)
                                    if receiver.done():
                                        return
                                    rec.Reset()
                                    await run_in_threadpool(stream.start)
                                    wake.until = time.monotonic() + 8
                                await ws.send_json({"state": "Awake · say your command", "elapsed_ms": elapsed_ms})
                        await asyncio.sleep(0)
                if receiver.done():
                    return
                if testing:
                    await ws.send_json({"testResult": result, "elapsed_ms": elapsed_ms} if engine == "whisper" else {"testResult": result})
                    return
                # Release the mic while executing the command / speaking.
                payload = {"command": command}
                if engine == "whisper":
                    payload["elapsed_ms"] = elapsed_ms
                if command_audio and check_tone_for(command):
                    try:
                        payload["voiceSignal"] = await asyncio.wait_for(
                            asyncio.to_thread(voice_signal, command_audio, rate), timeout=2.4)
                    except TimeoutError:
                        payload["voiceSignal"] = {"status": "busy"}
                    finally:
                        command_audio = None
                    if receiver.done():
                        return
                command_audio = None
                await ws.send_json(payload)
                action = await asyncio.wait_for(receiver, 200)
                if action not in ("resume", "resume-followup"):
                    return
                receiver = asyncio.create_task(ws.receive_text())
                while not audio.empty():
                    audio.get_nowait()
                rec.Reset()
                followup_active = bool(followup_enabled and action == "resume-followup" and followup_remaining > 0)
                wake.until = time.monotonic() + 15 if followup_active else 0
                if not followup_active:
                    followup_remaining = 0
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
