# Mood Companion development roadmap

Continue on `feature/voice-assistant`. Do not merge into main. Build and validate one feature at a time; preserve the existing working app and the offline demonstration mode.

## Current milestone — PC evaluation

Android development is paused until the PC app is complete. Keep the existing Android
beta branch unchanged. The PC feature branch now includes a paired expression benchmark,
optional local English text and Whisper tone checks, confirmation-based fusion and
more varied music discovery. The assistant also has optional local AI/Kokoro preparation, buffered streaming PCM with playback-gap counts, request cancellation and a combined latency benchmark. See README for setup and metrics. No mandatory model downloads were added.

Next: run balanced camera trials, verify real speech across different microphones and
evaluate English wording, negation and mixed feelings. Compare camera alone, text alone,
voice alone and combined checks on the same consented trials. Track abstentions and
conflicts separately from errors. Measure warm and cold latency, CPU and peak memory
with the camera and speech stack active on Windows. Do not claim the reference paper's
reported accuracy or change the default camera model before evaluation.

## 1. Live mood synchronization

The existing camera pipeline uses YuNet and MobileFaceNet ONNX expression estimates. The live-mood fix separates the latest stable camera estimate from the held recommendation snapshot. Manual selection takes priority. Each new Assistant recommendation captures fresh context; no confident current estimate means general discovery rather than a stale mood assumption. Expression estimates are not proof of someone's actual mood.

Status: fix implemented in the development branch; unit tests and production build pass. Acceptance on the user's Windows installation is pending:
- Apply the corrected live-mood patch and build successfully.
- Verify Auto follows stable camera estimates, including uncertain/no-face results.
- Verify predictions synchronize across Live Monitor, Home and Assistant while the camera is enabled.
- Verify results remain stable during the configured snapshot hold; Refresh or a new Assistant recommendation captures fresh context.
- Verify manual override, return to Auto, camera off, and Change mode.
- Verify the existing custom wake phrase, local dictation, activation chime and stop controls still work.

Keep these checks as release regressions.

## 2. Real recommendation providers

Implemented in stages and covered by mocked-provider tests. Repeat live smoke tests with the local credentials before release:
1. TMDB discovery for movies and TV, rather than only enriching the fixed demo catalogue.
2. Regional TMDB Watch Providers; label availability types and distinguish unknown from unavailable. Use provider-supplied sources and attribution.
3. MusicBrainz and Apple catalogue discovery, with optional YouTube matches.

Map the recommendation mood snapshot and user-selected Match, Change or Surprise/general discovery mode to provider queries. Honor explicit user requests and content suitability; use conservative age-appropriate defaults. Keep a clearly identified offline demo fallback when online mode is off, credentials are absent, or a provider fails. Never present invented results or availability as verified.

Keep keys server-side in the existing ignored `.env` setup; do not commit credentials. Preserve explicit online opt-in. Use bounded requests, caching and error/rate-limit handling. Send only the derived search context needed by the provider, never raw camera frames or microphone recordings. Check current API terms, quotas, attribution requirements and credentials before integration; prefer free or open-source solutions where practical.

## 3. Natural offline voice

Kokoro-82M ONNX is integrated as an optional engine. Evaluate real-device first-audio latency, continuity and Windows CPU compatibility. Keep browser speech synthesis as a fallback and preserve Faster Whisper speech recognition, customizable wake phrase, activation chime, editable dictation, and visible microphone controls.

Implemented optional offline neural TTS with voice selection, speaking speed, incremental audio playback and interruption. Pause microphone capture during playback and resume only after playback finishes (or is interrupted while hands-free mode remains enabled). Explicit stop must end the session and must not trigger auto-resume. No silent model downloads; document model setup and local processing.

Benchmark time-to-first-audio, real-time factor, resource use and responsiveness while both camera detection and Faster Whisper operate on the user's device.

## 4. Scope exclusions

No new nearby-activities or upcoming-events development. No new personalized ranking, feedback or learning systems. Existing working tabs, catalogue, feedback and event lookup are preserved for backward compatibility; they are not development priorities.

## 5. Release workflow

Inspect the repository and confirm the local feature branch before modifying files. Use separate, focused commits and test each milestone. No merge into main without explicit approval. Validate on the user's device before advancing.
