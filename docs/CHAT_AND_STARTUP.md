# Chat and launch settings (PC)

The full Assistant and the floating Assistant chat below other tabs share
one session, transcript, draft, voice control and pending recommendations.
The transcript shows recognized commands before a response arrives. Scroll
up to read older turns; the composer stays below the conversation. Closing
the popup does not stop voice listening. The global Stop voice and fixed
Stop mic buttons release the microphone.

On the next app opening, **Prepare installed models automatically on launch**
(Settings → Model preparation, on by default) runs a sequential local preparation queue for
existing configured installations: EmotiEffLib, Faster Whisper if local
Whisper wake is enabled, Kokoro if selected as spoken output, and Ollama if
local or automatic Q&A is selected. No downloads, camera frames, microphone
capture or hosted requests are used to prepare models. Missing optional
models report a non-blocking error. The first onboarding screen does not
prepare models until a later opening. Manual preparation remains available.
Cancel preparation or start a camera or conversation to give active use
priority. An already-running CPU model load can finish in the background.

**Start local voice assistant when the app opens** (Settings → Voice & AI) is off by default
and requires offline continuous wake mode and explicit user opt-in. It
takes effect on the next opening (not immediately when checked). A visible,
valid session starts once after automatic preparation finishes or immediately
if preparation is disabled. It does not reconnect if manually stopped or
if the launch is cancelled. Browser autoplay may require a user click before
speech or the wake cue is audible. Camera capture is never started by
preparation or by the voice-launch setting. This is app-opening startup,
not Windows login startup or microphone capture after the page closes.

Tests:
- `npm.cmd test` and `npm.cmd run build`
- `python -m unittest discover -s tests -p "test_startup_api.py" -v`
- Optional mocked browser check: `python tests/startup_browser.py` with the
  PC backend running and Playwright/Chromium installed.
