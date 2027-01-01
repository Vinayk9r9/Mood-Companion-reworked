# Mood Companion

Local semester project for Windows. The downloadable ZIP includes the compiled React app and both OpenCV models. No accounts or keys are required to demonstrate the local catalogue, camera, journal or typed commands.

## First run

1. Install 64-bit Python 3.12 with the Windows Python launcher. Extract the ZIP under D:\Project so the folder containing this guide is D:\Project\Mood-Companion. Keep this separate from any older project.
2. Double-click Start.cmd. The first launch needs internet access to install packages into .venv. Leave the window open.
3. Open [Mood Companion](http://127.0.0.1:8000) in current desktop Chrome or Edge. Use the same browser profile and URL to find your saves later. Stop with Ctrl+C.
4. For a source checkout without dist, install Node.js 24 and npm first. Start.cmd builds once when dist is absent. Rebuild after editing the frontend.

For manual setup, open PowerShell in **D:\Project\Mood-Companion** and run

```powershell
Set-Location 'D:\Project\Mood-Companion'
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000 --no-access-log
```

For rebuilding and testing, open another PowerShell in **D:\Project\Mood-Companion** and run

```powershell
Set-Location 'D:\Project\Mood-Companion'
npm.cmd ci
npm.cmd run build
npm.cmd test
.\.venv\Scripts\python.exe -m unittest discover tests
```

Optional browser checks use a clean, temporary profile with a local server already running. In **D:\Project\Mood-Companion** run

```powershell
Set-Location 'D:\Project\Mood-Companion'
.\.venv\Scripts\python.exe -m pip install playwright
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe tests\browser.py
```

## User manual

- Explore offline, then choose a mood. Auto displays the latest stable camera expression estimate (or Uncertain). Browsing recommendations hold a separate snapshot for the configured interval; Refresh and each new Assistant recommendation request capture the latest available estimate. Manual mood selection overrides camera context until you choose Auto again. Change mode still uses your chosen target. If the camera is off or uncertain, new Auto requests use general recommendations rather than a stale estimate. Select Change to choose a different goal. Surprise varies discovery. Minutes caps estimated duration. Refresh changes ordering within the ranked results.
- Live monitor requests video only after you enable it. Use it alone and face soft light. Check the outline and seven scores. Relax your face for a few readings and optionally calibrate. Pause releases the camera. Turning it off resets calibration. An existing snapshot can remain until its timer expires. Set a manual mood to override it.
- Use Details & links to open a provider. The four icons save, like, dislike and hide. Restore hidden items under Saved. On small screens swipe the navigation bar sideways.
- Assistant accepts text or browser dictation. Try “Find something funny to watch”, then “Where can I watch this movie?” or “Show my mood history”. Enable speech output in Settings if desired. For always-listening offline mode, follow the optional setup below. Browser dictation is still available with wake mode off.
- Journal is opt-in. Enable before a check-in, then select a mood, add notes and export JSON. A calendar field selects a date. Clear entries deletes journal data. Erase all local data clears this app's settings and feedback too. Exported files are separate.
- Preferences accepts comma-separated genres, languages and subscription names. Use a two-letter region such as IN. Offline artwork is illustrative. Music and TV durations are approximate.

## Optional offline continuous voice (Windows)

For Faster Whisper (the default), follow the model setup in the next section. To use Vosk instead, stop the local server and install its additional dependencies from PowerShell in **D:\Project\Mood-Companion**:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-voice.txt
```

Download `vosk-model-small-en-us-0.15` from the [official Vosk models page](https://alphacephei.com/vosk/models). Extract its folder into `models` so `models/vosk-model-small-en-us-0.15/am` exists. The model is not committed to Git. An alternative installed English model can be selected with the `VOSK_MODEL_PATH` environment variable.

Rebuild with `npm.cmd ci` and `npm.cmd run build`, then start the server normally. Use the loopback URL; do not expose the service to other computers.

1. Open Privacy, choose **Use offline continuous wake-phrase mode**, and enter a distinctive 2–8-word English phrase such as "Hello Blue Sky". Enable **Read answers aloud** if desired.
2. Go to Assistant and click **Start local listening**. This explicitly activates the Windows default input device for that session only. Make sure nearby people consent.
3. Wait for standby, then say "Hello Blue Sky, recommend a movie", or say the wake phrase alone, wait for the short activation chime, and follow it with a command within eight seconds. The original two-note cue plays locally and capture pauses briefly during the sound to avoid feedback. Disable **Play a chime when the assistant wakes** in Settings if desired. A combined wake phrase and command still runs directly without a chime.
4. The existing command handler executes the request. Microphone capture pauses while the assistant processes and speaks, and then returns to standby.
5. Minimize the browser or navigate within the app; listening continues while the tab and local server remain running. Use **Stop voice** in the header or **Stop listening** on Assistant (or say the wake phrase followed by "stop listening"). Changing the phrase, closing/reloading the tab, or stopping the server ends the session. There is no auto-start.

Select Faster Whisper (default) in Settings for improved wake and command transcription, or Vosk as a lightweight fallback. Install the selected engine using the instructions below. Both match the wake phrase at the beginning of a finalized utterance. For English wake and command recognition, Whisper uses local voice activity detection and decodes after about one second of silence (or after 15 seconds of speech). It is not a dedicated keyword detector or a live word-by-word transcript. In Settings, Exact sensitivity requires an exact transcript; Balanced (default) allows a single small spelling difference in one word of at least four letters and requires all other words to match. This can increase accidental activation. Click **Test wake phrase** to hear one utterance during a 12-second, local-only calibration session; no command runs and the result is not saved. If an unusual name is consistently transcribed differently, review the result and explicitly choose **Use heard phrase as pronunciation**. This adds an exact alternative wake phrase without changing the displayed phrase. Use distinctive words, not generic phrases. Background speech is processed in memory, not recorded, uploaded or added to the transcript. Only commands after the phrase reach the UI. Recognition depends on the vocabulary, accent, room noise and Windows microphone permissions. The existing English command grammar is unchanged. Local mode uses a browser voice marked local for speech output; if no such voice is available, it still shows the text response. For cloud/browser dictation, turn off wake mode.

Automated checks: `npm.cmd test` and `.\.venv\Scripts\python.exe -m unittest discover tests`. Check actual microphone recognition, minimized-window operation, repeated commands, and release on stop on your Windows device.

## Optional offline dictation (Faster Whisper)

Faster Whisper supports both continuous wake-phrase mode and editable dictation. On Windows, stop the server and run these commands from **D:\Project\Mood-Companion**:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dictation.txt
.\.venv\Scripts\python.exe -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-base', local_dir='models/faster-whisper-base', allow_patterns=['config.json','model.bin','tokenizer.json','vocabulary.txt'])"
npm.cmd run build
```

The first setup requires internet access; after the download, the app loads the local multilingual base model on CPU using INT8. It does not upload audio or silently download a replacement model during dictation. To benchmark a different locally installed compatible model, set `WHISPER_MODEL_PATH` to its directory before starting the server. Downloaded models are ignored by Git.

On Assistant, stop any wake-listening session, then choose **Dictate message (offline)**. Wait for the recording indicator, speak, and pause for about 1.5 seconds to finish automatically (enabled by default in Settings), or click **Finish dictation**. Capture ends automatically after 30 seconds. The displayed last transcription time measures decoding, not model loading or the silence interval. The microphone is released before inference. The resulting text is appended to your editable message box; review it and press Send to use the existing command handler. **Cancel dictation**, closing the application tab or stopping the server ends capture. Audio is processed in bounded memory and discarded; no recordings are saved. To return to hands-free mode, start local listening again. Browser one-command mode is unchanged. Recognition depends on the model and device; review the transcript before sending.

## Optional expression-model comparison (Windows)

EmotiEffLib is the default selection in the PC web UI. MobileFaceNet remains available as the bundled fallback. The separately installed EmotiEffLib EfficientNet-B0 model runs directly through ONNX Runtime on CPU, without installing PyTorch or changing the voice dependencies. The upstream [EmotiEffLib project](https://github.com/sb-ai-lab/EmotiEffLib) is the model source; model preprocessing follows its published implementation. Download explicitly from its v1.1.1 release (not at runtime).

From **D:\Project\Mood-Companion**, with the server stopped:

```powershell
python -m pip install -r requirements-expression.txt
New-Item -ItemType Directory -Force models/emotiefflib | Out-Null
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/sb-ai-lab/EmotiEffLib/v1.1.1/models/affectnet_emotions/onnx/enet_b0_8_best_vgaf.onnx" -OutFile "models/emotiefflib/enet_b0_8_best_vgaf.onnx"
Get-FileHash models/emotiefflib/enet_b0_8_best_vgaf.onnx -Algorithm SHA256
npm.cmd run build
```

Expected SHA256: `fa07e841fd06c7a67ee651ea4e6e4a3a2bb5695f47b37a7da50492526f59c898`. Do not use unexpected model bytes. The model directory is ignored by Git.

With the camera off, open Settings → Expression models, select either engine and optionally check **Compare both models on the same camera frame**. Then enable the camera. Only the selected engine changes the stabilized Auto estimate; comparison shows both raw distributions and inference durations. The extra contempt class in the eight-class model is represented as Uncertain, not redistributed among the seven existing classes. Comparison mode increases CPU usage; turn it off after testing. The selection and comparison preference persist in this browser. If EmotiEffLib is unavailable, install it using the steps above or switch to MobileFaceNet in Settings before starting the camera.

For a repeatable labeled comparison, place locally authorized test images in folders named Angry, Disgusted, Fearful, Happy, Neutral, Sad and Surprised under a dataset directory outside the repository. Run `python benchmark_expressions.py "D:\path\to\dataset" --limit 30`. It prints correct counts per class, coverage, overall top-1 accuracy and median model inference time. Neither camera frames nor images are saved by the benchmark. Do not treat class confidence as accuracy or expression estimates as reliable measures of internal mood.

## Optional providers

Copy .env.example to .env beside server.py. Set TMDB_TOKEN to a TMDB API read access token and TICKETMASTER_KEY to a Discovery API consumer key. Restart and enable online listings in Settings. Only configure providers you use. Online mode is opt-in (Explore online at onboarding, or enable online listings in Settings). Home and Movies & TV automatically load TMDB discovery for the current held mood and show skeleton placeholders while waiting. They show offline movie/TV picks only when online mode is disabled, offline, missing credentials, a provider fails, or no suitable titles are returned. Reconnection or Refresh retries online. Select a type and genre, or ask the Assistant for a movie or TV recommendation; the latest mood snapshot maps to genre queries, with regional age classification checks and watch listings from TMDB/JustWatch. Only conservatively classified titles for IN, US and GB currently appear; missing availability is explicitly unknown. Offline demo picks remain separate. The API key stays on the server; no camera/audio data is sent to TMDB. Apple track lookup uses public search. Select Look up track, then Search. Events require a city search. Check final prices, distance, age rules and availability with providers. Missing results do not prove unavailability.

### Online music discovery

MusicBrainz replaces Last.fm as the primary discovery provider. Its public API requires no key for non-commercial use (see [MusicBrainz API rules](https://musicbrainz.org/doc/MusicBrainz_API)); remove the unused `LASTFM_API_KEY` entry if present. Optionally set `YOUTUBE_API_KEY` in the ignored `.env` for matching videos via YouTube Data API v3, and restart the backend after editing it. No new Python or npm packages are needed.

Home and Music load MusicBrainz recording tags for the held recommendation mood or chosen style and display skeletons while loading. The local single-worker server identifies itself with an application User-Agent, spaces MusicBrainz calls at least one second apart, and uses the existing 15-minute response cache. Match and Change use the selected recommendation context; Surprise uses an instrumental tag. Catalogue verification requires the same artist/title and a non-explicit Apple catalogue classification, so some tracks will be omitted. If MusicBrainz is unavailable or provides no verified tracks, try Apple's online catalogue using the style term, keeping only non-explicit results whose genre, title or album mentions that style. These tracks are credited to Apple, not MusicBrainz. Offline music is shown only when online mode is disabled or no suitable online results are available. Metadata filters are not a guarantee of suitability, and tags/genres are approximate mood associations, not measures of mood.

YouTube uses strict search and additional video checks, with at most three searches per discovery; no autoplay or downloading. If YouTube is unavailable or unconfigured, catalogue links remain available independently. No camera or microphone recordings are sent to these services. Only the backend reads API keys. Existing manual Apple music search remains available. Check provider terms and links before public or commercial deployment.

Try Music → Get online picks, or ask the Assistant for “Recommend relaxing music.” To test offline fallback, disconnect networking and refresh the local app; reconnect to retry. Test YouTube independently by temporarily removing its optional key and restarting. Do not commit or share secrets.

Keep .env, personal test images, exported journal data and .venv out of source control. The ZIP contains no repository metadata. Keep the server bound to loopback. This single-user build is unsuitable for public hosting. A remote server would receive camera frames. Review provider terms and branding before any public launch.

## Troubleshooting

If the port is occupied, stop the other local server. If camera access fails, check the site's browser permissions and close other camera apps. If speech is unavailable, type commands. If a provider fails, turn off online listings. If a dependency changes, rerun the manual install. On Windows N editions, OpenCV may need the Media Feature Pack. Open /docs on the running server for interactive API documentation.

See [the semester report](docs/REPORT.md) for architecture, evidence, limitations and the demonstration outline.

## Pending acceptance test
After the recommendation API phase, retest EmotiEffLib with Faster Whisper simultaneously on Windows: verify live mood updates, wake phrase, fresh snapshot in Assistant recommendations, audio cue and automatic standby. This combined test was deferred by the user.

## Follow-up recommendation choices

Ask for music or a movie and the Assistant proposes up to three numbered results. Respond with the number, ordinal or exact title (in hands-free mode, say your wake phrase again first), or click a choice. A selected online recommendation displays its provider links; click to open the provider. The app does not autoplay media or claim a subscription grants playback. Offline choices are marked as unverified. Typed commands and choice buttons stop active local wake listening, as in the existing typed-command behavior; a spoken choice returns to standby.

## Optional Kokoro-82M neural speech (Windows)

Keep Faster Whisper for speech recognition. Kokoro is a separate, optional English text-to-speech engine running on CPU. With the server stopped, run from **D:\Project\Mood-Companion**:

```powershell
python -m pip install -r requirements-tts.txt
New-Item -ItemType Directory -Force models/kokoro | Out-Null
Invoke-WebRequest -Uri "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.int8.onnx" -OutFile "models/kokoro/kokoro-v1.0.int8.onnx"
Invoke-WebRequest -Uri "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/voices-v1.0.bin" -OutFile "models/kokoro/voices-v1.0.bin"
npm.cmd run build
python -m uvicorn server:app --host 127.0.0.1 --port 8000
```

Source: [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx), model files v1.1. The optional model files are ignored by Git. The app never downloads a model automatically. In Settings, enable Read answers aloud, choose Kokoro, select a voice and set speaking speed. First try a typed command, then try hands-free listening. The backend generates short English text segments in a worker thread and streams mono 24 kHz PCM to browser playback. The UI displays first audio queued time (includes local HTTP, initial model load and synthesis, not hardware playback latency). The camera and local recognizer remain unchanged; the recognizer's microphone closes during command execution and speech, and standby resumes after a short output tail. Interrupt response stops queued audio and returns a paused local session to standby; Stop voice ends the listening session. Voice recognition cannot hear an interrupt while playback is underway; use the visible button. Browser fallback in Kokoro mode is limited to a voice marked local by the browser, otherwise text remains available. Mid-stream failures may restart the answer once using an installed offline system voice. An in-progress ONNX segment may finish in the worker even after interruption; no new segments are requested. No audio files are saved.

Acceptance test: compare first audio queued time on the first and second command; enable camera and local Whisper (with explicit permissions), then repeat the same commands. Record camera inference and Whisper transcription latencies before and during speech, and check automatic standby, interrupt, rate/voice selection, and no self-trigger. Real model inference, Windows audio output, and combined performance require local testing.

## Conversation mode and smooth voice

Enable **Allow hands-free follow-up replies** in Settings, then start local listening. Say the wake phrase once to initiate a command. When the assistant finishes responding, the visible Follow-up status indicates that a reply can be spoken without another wake phrase. Each window is 15 seconds and at most five follow-up turns are allowed before standby; say "end conversation" or "that's all" to return to standby, or Stop voice to turn the microphone off. Enable it only when nearby people agree. No audio is saved, and the mic stays closed during synthesis and playback.

Smooth speech is on by default for Kokoro: it buffers the complete bounded response before playback to avoid pauses caused by generation or network-chunk timing. This may increase first-audio latency. Turn off Smooth speech to use lower-latency streamed playback. If speech still cuts out in smooth mode, compare the pure local synthesis and browser audio output; actual audio quality and latency require testing on the target device.

Choose a recommendation, then say "save this" to store it locally in Saved. "Add this" asks for confirmation; respond "yes" or "no". Saved online items retain only their catalogue metadata and provider link. Erase all local data clears them.

## Optional local general Q&A (Windows prototype)

Basic app commands are handled by the existing deterministic router even without a language model. The optional Q&A adapter uses a read-only local Ollama instance at 127.0.0.1:11434 and compact Qwen2.5 1.5B (roughly 986 MB model download, plus runtime memory). Install Ollama using its [official Windows installer](https://ollama.com/download/windows). Keep Ollama in local-only mode (disable cloud features; see [Ollama local FAQ](https://docs.ollama.com/faq)) and keep the server bound to loopback. In PowerShell, download the model explicitly:

```powershell
ollama pull qwen2.5:1.5b
```

Start the local Ollama service, then start Mood Companion normally. Select **Local AI · Ollama** under General Q&A engine in Settings. Ask "What is jazz?" or a simple follow-up question. Short session context (up to four recent messages, capped at 350 characters each) goes only to the loopback model, not to a cloud endpoint; no journal, microphone recordings, camera frames or API keys are passed to Ollama. The model can make mistakes and is not a source for verified movie or music recommendations. It has no tool access: recommendation selection, saving, and opening provider links remain explicit app actions. If Ollama is not installed or unavailable, built-in actions still work. Use Clear Q&A context to remove the context sent with future requests; reload to clear transient voice transcripts.

## Hybrid Q&A modes (desktop prototype)

In Settings → Voice & AI → General Q&A engine, select **Basic** (default; no language model), **Local** (Ollama, optional), **Hosted** (no local language model), or **Automatic** (local first, then hosted only if explicitly authorized). Hosted and Automatic require a separate hosted-text-sharing checkbox before any external request. Changing the engine resets permission and both temporary chat histories. Turning off permission stops the active request and clears context; it cannot retract information already received by a remote service.

The operator must configure an authorized, age-appropriate HTTPS chat-completions service and its data-retention policy before enabling live hosted Q&A. The optional server-only variables are:

```env
HOSTED_CHAT_URL=
HOSTED_CHAT_MODEL=
HOSTED_CHAT_TOKEN=
```

These must be provided by a configured deployment; blanks are intentional. Hosted sends only the current typed/transcribed general question and up to four previous hosted Q&A messages (350 characters each). Never include raw microphone recordings, camera frames, journal entries, prior local-only history, API keys or device identifiers. The bearer credential is read only by the server and never returned to the browser. The service must accept JSON messages/model and return choices[0].message.content; no model-generated tool calls are executed. The development server restricts requests to loopback. AI output may be wrong, while recommendation actions remain deterministic and use the existing verified catalogues.

If no eligible hosted service is configured or it fails, the built-in app commands remain available. First-run model downloads, hosted deployment/account authentication, Android packaging and production rate limiting/cost controls remain future work. Do not expose this development backend or Ollama directly to the Internet.

## Fast assistant beta and response timing

For the larger non-thinking Qwen3 Instruct model, download
`ollama pull qwen3:4b-instruct-2507-q4_K_M` explicitly and set
`LOCAL_CHAT_MODEL=qwen3:4b-instruct-2507-q4_K_M` in the local `.env` file
(or the server process environment). Restart the backend and choose Local AI.
The default remains Qwen2.5 1.5B for existing installations; neither model is
downloaded automatically. Both use the same bounded context and warm-up.

The local assistant uses Qwen2.5 1.5B, a compact instruction model without
a dedicated deliberation mode. Install it explicitly with
`ollama pull qwen2.5:1.5b`. If it is missing, the app reports that instead
of falling back to Qwen3 4B. An old `LOCAL_CHAT_MODEL=qwen3:4b` setting is
migrated to the compact model automatically. Truncated answers and recognizable
unmarked deliberation are rejected before display or speech. The guard is not
a guarantee that a language model will never produce inaccurate text.
No downloads or model loading happen until explicitly requested.
For optional prewarming, choose **Prepare local AI** in Assistant, or run `ollama run qwen2.5:1.5b ""` yourself. The in-app preparation uses a fixed empty local prompt, never sends question text or history, never falls back to hosted AI, and does not open the microphone. Choose **Prepare Kokoro voice** when neural speech is enabled to load and synthesize a short fixed phrase without playing it. Preparation is optional and uses RAM/VRAM. Cancel preparation or start a command to stop waiting; in-progress local CPU work may still finish.
The model remains loaded for up to 15 minutes after a request; that uses RAM/VRAM.

Short greetings and thanks bypass the model entirely. A smaller history and
160-token local answer cap reduce generation work. The app shows total Q&A request
time, the actual local model, and model-load time when Ollama provides it.
Automatic mode gives the local request up to 12 seconds before falling back
only when hosted sharing is separately authorized AND configured; Local mode
has a 35-second total deadline, including loading. Hosted mode skips local inference altogether.

With the server running, benchmark the local engine from
**D:\Project\Mood-Companion**:

```powershell
python benchmark_chat.py
```

Use `python benchmark_chat.py --engine both --prepare` to prepare both engines and measure fixed prompts with each. Use `--engine tts` to measure Kokoro separately. First PCM arrival, total synthesis time, audio duration and real-time factor are reported. These do not include audible playback or microphone recognition. A factor below 1 means generation was faster than the resulting audio duration. Run without `--prepare` after restarting the server and unloading Ollama to measure cold behaviour. Run twice to compare cold/warm behaviour. The printed latency excludes speech
recognition and text-to-speech; compare the existing transcription latency and
Kokoro first-audio timing separately. The smaller model trades answer quality
for size and speed. No measured speedup is claimed until real-device inference
is tested. Streaming final text is deliberately deferred: the existing
complete-answer check prevents leaking model deliberation into text or audio.
Kokoro's smooth playback setting still buffers the full bounded response. With it off, streamed playback starts after roughly half a second of audio is available (or the short response ends), coalesces small PCM fragments and reports playback gaps. Slow inference may still cause audible pauses. The optional **Use local system voice if Kokoro takes over 4 seconds to start** setting applies a first-audio deadline to either playback mode. It falls back only to a system voice marked local, or leaves text visible if none is available. It is off by default; enable it when response speed matters more than neural voice quality. The four seconds exclude Q&A generation and transcription. Interrupting Q&A cancels the upstream HTTP request when the backend detects disconnection. All existing wake, microphone and privacy controls remain available. Hosted AI still requires an authorized service and
consent; no provider keys are included.

## Conversational mood, journal graph and activities

When the assistant offers picks, say “my mood is happy now” or “I feel sad”.
The app updates the manual mood immediately, discards stale picks, and refreshes
the same recommendation category based on the new context. It also accepts
“I'm happy, recommend a movie” and “How about [offered title]?”.
When there are no pending picks, a standalone self-report offers activities.
“Recommend activities” or “What should I do?” offers up to three existing
catalogue activities, prioritizing the selected mood in Match mode. Choose a
number or title to see its description. Change mode still uses the chosen target;
Surprise remains general discovery. This is not medical or mental-health advice.

Enable the local Journal to record self-reports and camera estimates. The mood
history graph groups all check-ins in the selected local calendar period by
day (or four-hour intervals for a single date). Hollow markers identify camera
estimates and filled markers identify user-reported or corrected entries.
Counts, source filters, and individual editable entries are shown separately.
Uncertain estimates are not logged. Repeated identical camera estimates within
five minutes are deduplicated, and new entries are bounded to 1000. Journal
storage, correction, deletion and export remain on the device. No raw audio or
camera frames are saved. Turn journaling off to stop recording new entries.

Fun mode provides original offline meme-style captions matched to a held mood
snapshot, plus an eight-button soundboard and optional generated card sound effects. Use latest mood to refresh
the snapshot. Audio only starts on request and stops listening before playback.
It does not fetch popular copyrighted memes, video clips or original meme audio.
Online reviewed, appropriately licensed clip integration is a separate feature.

If Kokoro fails mid-playback, the response can restart once using an installed
offline system voice; if no local voice is available, text remains visible.
Real-device speech quality and compact inference latency still require testing.

## More varied picks, animated Fun mode and meal ideas

Refresh / New picks and repeated recommendation requests advance through up to
five online provider pages for each distinct filter combination during a
session. MusicBrainz uses offsets; Apple fallback rotates verified tracks.
Offline suggestions rotate within the same category and mood-fit groups.
Navigation still reuses loaded results. Ask “more picks” after an assistant
recommendation to request another set. Results can still overlap when the
provider catalogue is small, and existing age/region checks remain enforced.

Fun mode includes eight original small looping GIFs and static alternatives
for reduced-motion settings. Soundboard buttons also show a matching cartoon
while playing; audio remains user-initiated. Assets work offline (roughly 156
KB on disk, no additional runtime model). Regenerate with Pillow using
`python tools/generate_fun_gifs.py`.

In Settings, enable Optional meal idea popups. When a selected mood or a
tentative camera estimate exists, an in-app popup offers an ordinary meal idea
based on the time of day and mood for variety. Automatic prompts are limited
to once every three hours in the browser tab; dismiss or turn off at any time.
You can also request a meal idea manually. With online listings enabled, the
popup offers generic delivery websites for supported country codes. These links
do not check food availability, pass mood/location, or place orders. All food
ideas are optional, not mood treatments or dietary recommendations.

## PC mood checks and expression benchmark

Android development is paused. This update targets the React + FastAPI PC application.
Existing camera, explicit mood reports, online listings, local commands and voice controls
work without downloading either new model. Both experimental checks are **off by default**.

### Test the camera first

In Settings → Expression models, with the camera off, turn on **Compare both models on the same camera frame**
and then **Enable camera**. This needs both models from the expression setup above.
Select the expression you intend to show before the trial. Hold it briefly and click
**Count frame** once, regardless of which model looks more accurate. The last valid
pair is used. Relax between trials. Check Sad, Angry and Disgusted alongside Neutral,
Happy, Surprised and Fearful, ideally with equal numbers of independent attempts in
different lighting. Use Undo for an accidental double count. Export aggregate JSON
before reloading. Turn comparison off for daily use.

The table measures top-1 agreement with your intended expression on valid paired
frames, before tracking/calibration. Rows are targets, columns predictions, including
Uncertain. Per-class precision divides correct predictions by all predictions of the
class. Recall divides correct predictions by the number of trials for that class.
Macro F1 averages F1 across tested classes. A dash means no denominator. Median and
p95 refer to each classifier, excluding shared detection, network and display time.
No raw frames are kept. **A few posed trials cannot establish emotion accuracy.**
Do not switch the default on the basis of one trial. The separate folder benchmark
also measures face detection coverage. Neither mode trains a model.

### Optional text and voice models

Stop the local server. In PowerShell in the project directory, use the existing Python
3.11 environment. For voice checks, the existing local Faster Whisper setup is required.
Run one of `python setup_signals.py text`, `python setup_signals.py voice` or the
combined command below. Initial downloads need internet access. The installer verifies
size and SHA-256 before replacing a file. Weights are ignored by Git.

```powershell
Set-Location "D:\Project\Mood-Companion"
.\.venv\Scripts\python.exe -m pip install -r requirements-signals.txt
.\.venv\Scripts\python.exe setup_signals.py both
npm.cmd run build
.\.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000
```

- English text (~84.9 MB including tokenizer): [quantized DistilRoBERTa](https://huggingface.co/onnx-community/emotion-english-distilroberta-base-ONNX), from [j-hartmann](https://huggingface.co/j-hartmann/emotion-english-distilroberta-base).
- Voice (~95.4 MB): [quantized Wav2Vec2](https://huggingface.co/smkrv/speech-emotion-classification-onnx), from [prithivMLmods](https://huggingface.co/prithivMLmods/Speech-Emotion-Classification). Calm maps to Neutral after classification.
- The models are optional external dependencies. Review their model cards and terms before redistribution. No weights are bundled with the patch.

At http://127.0.0.1:8000 open **Settings → Features → Optional mood checks**. The installation
indicator checks dependencies and file sizes. Checksums are verified on first load.
Use **Auto** for suggestions. Enable either check independently.

1. In Assistant try “I had a rough day. Can you suggest something funny?”
   Only an eligible first-person clause goes to the local text classifier. It can
   abstain. The requested style still takes priority. Try “I'm sad, but I want
   something funny” to set a mood explicitly and request comedy.
2. For voice, choose offline wake mode with Faster Whisper and start local
   listening explicitly. After the chime say “Check my tone” or “Recommend a
   movie for this evening”. Use a few seconds of clear speech. Voice checks
   apply only to eligible accepted commands, never test sessions, standby-only
   speech, Vosk, browser speech or unsent dictation. If the wake phrase is in
   the same utterance, the clip may include it. In-memory PCM is resampled to
   16 kHz, quality checked and cropped to at most four seconds. No recording
   goes to a hosted service. Hosted general Q&A is a separate opt-in feature.
3. The latest stable camera label at request time and eligible same-turn signals
   are compared. A model must reach a score of 0.65 and a margin of 0.20.
   These are conservative heuristics, not calibrated probabilities. A conflict
   produces no combined suggestion. A single usable text or voice signal can
   offer a tentative suggestion. Accept with **Use [mood]** or say “Use Sad”
   when Sad was suggested. Dismiss to keep current settings. A new command
   replaces the previous check. Only confirmation modifies the manual selection.
   Camera Auto, existing held snapshots and opt-in camera journaling still operate
   independently. Disable journaling if you do not want camera estimates recorded.
4. Repeated “more picks” requests retain search terms such as genre, style and
   minutes. Mood-based music searches rotate among three styles. A named style stays
   fixed, and existing age and region filters still apply. Providers can return repeats.

Time the local classifiers with `python benchmark_signals.py` or add
`--wav "D:\path\to\consented-clip.wav"` for local 1–8 second, mono, 16-bit PCM input.
The script does not open the microphone or upload files. Timings include first
load and warm median, excluding speech recognition, camera and playback.
Scores are tentative expressions, not measurements of a person's real feelings.
There is no claim of matching a published accuracy figure. Optional model calls
can add latency. Each check waits up to 2.4 seconds before continuing without a
result. A timed-out CPU operation may finish in the background.
