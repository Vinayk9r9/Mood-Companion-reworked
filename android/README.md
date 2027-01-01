# Mood Companion Android · v0.2-beta

Native Android app based on the finalized desktop visual direction, independent
of the PC, development tunnel, Python, or Ollama. Android 12 (API 31) or newer;
arm64-v8a and x86_64 builds. Camera images are processed only in memory on
the phone while the user enables the front camera. Camera estimates are uncertain
clues, not a reliable measure of feelings. Camera and mic stop when the app
leaves the foreground; navigation away from Live Monitor also stops the camera.

## What is included

- Nine reachable pages: Home, Live Monitor, Movies & TV, Music, Activities,
  Assistant, Journal, Saved, Settings. Horizontal navigation and permanent
  Chat shortcut, dark/light appearance and mood-adaptive gradients.
- On-device YuNet / MobileFaceNet, manual mood override, explicit capture and
  held recommendation snapshots (up to ten minutes after camera stops).
- Online Apple catalogue plus optional session-only TMDB token and regional
  provider information. Family classification filters, provider artwork when
  available, loading indicators, rotated results, clearly labelled offline
  fallback. Enable online discovery in Settings. No credentials packaged.
- Assistant transcript with editable typing and dictation, mood statements,
  recommendation commands, refresh requests, number choices, navigation
  requests, and saving titles. On-device Android speech recognition and offline
  Android TTS when the device supports them, custom wake phrase and audio cue,
  explicit foreground listening sessions with optional bounded follow-up.
- Activity ideas, saved titles, explicit local journal check-ins, optional
  recommendation-snapshot history, seven-day category distribution and
  source filters. Camera estimates are distinguished from self-reports.
- Stored appearance and voice preferences; no auto-start camera or mic.
  Device-local data with erase control; app backup disabled.

## Build an installable tester APK

On feature/android-v2, pushing changes triggers **Android beta APK** in
GitHub Actions. The job executes Android unit tests, builds a debug-signed APK,
and uploads a ZIP artifact named Mood-Companion-Android-Beta containing
the APK and its SHA-256 checksum. Extract the ZIP before installing the APK.
Only install packages you trust; do not disable device-wide protections.
This is a test APK, not a Google Play release. Debug signatures may differ
from previous builds, so Android may reject an upgrade. Back up any journal
notes you want to keep before uninstalling an older test version.

For local builds use JDK 17, Gradle 8.10.2, Android SDK Platform 35 / Build
Tools 35.0.0. From the repo root run:

    gradle -p android :app:testDebugUnitTest :app:assembleDebug

APK: android/app/build/outputs/apk/debug/app-debug.apk.
The Gradle build copies the bundled project models and licence notices; no
extra model download on launch. OpenCV Maven, CameraX and AndroidX are build
dependencies.

## Device acceptance checklist

1. Launch without granting any permission. Check that all nine pages appear
   (scroll the top tab strip horizontally), the chat shortcut opens Assistant,
   and no permission prompt or sensor starts automatically.
2. Light/dark and adaptive gradient controls in Settings, then reopen app.
3. Live Monitor: grant camera, verify estimate and uncertainty, stop camera,
   deny camera, ensure camera stops on navigating away or minimizing.
4. Select manual mood; get recommendations for movies/TV, music, activities.
   Enable online discovery and test successful, offline and error states.
   Refresh and check the result variety. Test Save and Provider details.
5. Assistant: type "I feel sad", "recommend music", "more picks", "number 2",
   "save 2", "open journal". Check transcript and manual mood changes.
   Grant mic only if wanted; test device support, denial, dictation, wake cue,
   spoken output, follow-up, Stop voice and background lifecycle.
6. Journal: save mood check-in, opt in to snapshot logging, check seven-day
   bars and source filters; uncertain values are not logged. Test deleting
   saved titles and data. Rotate or resize device and check layout.
7. Test on slow/low-memory phones, check camera model latency, online provider
   availability and view accessibility.

## Differences from desktop

This is a standalone native beta, not full desktop feature parity. It does
not include the desktop EmotiEffLib package, voice emotion analysis, Vosk,
Faster Whisper, Kokoro, Ollama/general hosted Q&A, background sensing,
floating draggable chat window, meal popups or Fun Mode. The shared mobile
assistant shortcut replaces the popup. General questions outside built-in
commands display an explicit unsupported message. No backend is deployed or
bundled, and no personal API key is included. Streaming availability varies by
region and device; no guarantee of subscription or playback. Android build
and physical-device performance must be tested separately from pure Java logic.
