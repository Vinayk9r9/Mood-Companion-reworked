# PC acceptance checklist

Development stays on `feature/voice-assistant`. Android is paused until the
PC app has been validated. All optional models are installed separately from
the code. Keep `.env`, model downloads and any private recordings out of Git.

Run from `D:\Project\Mood-Companion` with Python 3.11 in the existing virtual
environment. Stop the old server before installing dependencies or rebuilding.

```powershell
Set-Location "D:\Project\Mood-Companion"
npm.cmd run build
npm.cmd test
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'test_*.py'
.\.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000
```

The optional English text and speech-tone classifiers need their separate
requirements and the explicit `setup_signals.py` download described in README.
Existing basic commands, recommendations, manual mood, speech recognition and
browser voice still work without them.

## 1. Camera and mood

- Open Live Monitor. Verify Auto tracks stable expressions, and a missing face
  becomes uncertain. Verify that disabling the camera stops capture.
- Choose a manual mood and confirm the camera cannot overwrite it. Return to
  Auto. Verify that the recommendation snapshot stays held while the camera
  changes, and Refresh gets a new snapshot.
- With both facial models installed, enable Compare both models on the same
  camera frame. Choose the intended expression, hold it, count one frame, and
  vary lighting and pose between samples.
- Start with Sad, Angry and Neutral, then cover all seven expressions. Collect
  a comparable number per expression and export the results. The report contains
  predicted labels, aggregate metrics and confusion matrices, not camera images.
  Report the number of valid frames and abstentions. A posed expression is not
  a verified internal mood. Do not select the default model on a few frames.

## 2. Assistant conversation and sound

- Under Settings → Voice & AI choose Local AI and the optional Kokoro voice, then visit
  Assistant. Prepare each installed model before a first conversation; compare
  with cold operation when not prepared.
- Start local listening explicitly. Try the wake phrase, listen for the chime,
  and ask for movies or music. The assistant should name choices and allow a
  follow-up while enabled. Say "I'm sad, but I want something funny" during the
  choice prompt. Confirm the selected mood updates and the picks reflect the
  requested style.
- Ask a short general question. Record the response time and model-load time,
  and check that only the final answer appears and is spoken.
- Compare Smooth speech on/off. If streaming has gaps, note the reported gaps.
  Turn on the optional four-second first-audio fallback and confirm that a slow
  Kokoro request can use an installed local system voice. Check that the mic
  stays closed through playback and resumes only after completion when enabled.
  Stop voice should end the session and prevent any automatic resume.
- Optional text and tone checks need separate opt-in. Try a first-person
  statement with a recommendation request. The app should never override a
  manually selected mood from model estimates, and conflicts should ask for
  clarification. A direct mood statement or explicit confirmation may update
  the selection.

## 3. Recommendation regression

With existing TMDB and music configuration, navigate to Movies & TV and Music.
Check that loading skeletons precede online results. Confirm availability and
regional filters against provider data. Ask for more picks on the same mood;
explicitly requested genre/style and time should stay fixed. Repeated titles
are possible when a provider has a small catalogue. Disconnect the internet
briefly to check the labeled offline fallback, then reconnect and refresh.

Check Saved, mood journal and graph, optional meal suggestion popups, and Fun
Mode. Confirm the popup is opt-in and its external site link needs a user click.
Confirm that GIFs and local audio still render and sound.

## 4. Timing

In a second terminal, run:

```powershell
Set-Location "D:\Project\Mood-Companion"
.\.venv\Scripts\python.exe benchmark_chat.py --engine both --prepare
.\.venv\Scripts\python.exe benchmark_signals.py
```

If only one optional engine is installed, use `--engine chat` or `--engine tts`.
Run with camera off, then with camera enabled in Live Monitor or while local wake
listening is active. Use Task Manager to note CPU/GPU/RAM. The benchmark uses
fixed test prompts and reports backend/HTTP timing, not actual speaker playback
or speech recognition. Compare this to the in-app transcription and first-audio
timing and note the actual device, installed model and settings. Do not interpret
CPU timings as emotion accuracy.

Remaining release decisions depend on these device results. The optional
classifiers are evaluation aids, and the compact Q&A model can make mistakes.
```powershell
git status -sb
git push -u origin feature/voice-assistant
```

## Development-environment benchmark

The final Linux CPU smoke run used Python 3.12.16 and actual model files.
With three fixed Kokoro prompts, preparation took 2.86 seconds. The median
first PCM arrival was 2.70 seconds, and median real-time factor was 1.01.
The English text and voice classifiers had warm median inference times of
288 ms and 265 ms, respectively (three runs, synthetic audio for voice).
An earlier loaded test environment was considerably slower. These examples do
not predict Windows performance, audible latency, or emotion accuracy.
Local Ollama inference on the target PC, actual microphone speech, camera
accuracy and combined hardware usage still need validation.
