# Mood Companion Android beta

A separate native Android prototype using the existing project's bundled
YuNet and MobileFaceNet ONNX models, without Python or PC connectivity.
Requires Android 12 (API 31) or newer; APK includes arm64-v8a and x86_64.
No API credentials, cloud model, camera recordings or microphone recordings
are packaged. Camera analysis runs in memory on the phone; expression
predictions are uncertain estimates, not a measure of someone's feelings.

## Build
Use JDK 17, Gradle 8.10.2, Android SDK Platform 35 / Build Tools 35.0.0.
Open the android folder in Android Studio, sync and build an APK, or from
the repository root:
```powershell
gradle -p android :app:testDebugUnitTest :app:assembleDebug
```
APK: android/app/build/outputs/apk/debug/app-debug.apk.
The Gradle build copies the two projects' original bundled models and
licence notices. OpenCV Maven, CameraX, and AndroidX are build dependencies.
The GitHub Actions workflow builds and uploads a debug APK on feature/android-app
or build/android-beta. It does not publish to Google Play.

## Test sequence
1. Open the app. No camera or microphone should activate. All online and voice features start off.
2. Enable front camera and grant permission; wait for three readings.
   Check expression estimate, uncertainty, timing and stop camera. When the
   app goes into the background the camera and mic are released. Test permission denial.
3. Choose a manual mood, choose Match or Change, then Movies, TV or Music.
   Snapshot is captured per request and is separate from continuous analysis.
4. Enable online catalogue. Apple iTunes search is used without a token.
   Optionally enter an existing TMDB read token for the TMDB/JustWatch screen
   path: token stays in memory for this session. Never include keys in source
   or the APK. Results require known family classifications, so coverage may
   be limited. Failed, empty or unavailable results show clearly labelled offline
   suggestions. TMDB/JustWatch regional links are not guarantees of availability.
5. Tap Start voice session and grant microphone permission. Android's on-device
   recognizer must exist on the device. No remote recognition fallback. Try
   "find music"; enable local speech output if an offline English system voice
   is installed. For hands-free in-app testing enable wake phrase, say it after
   starting a voice session, hear the cue, then speak a command. Follow-up
   replies are optional and bounded; stop voice or leave the app to end.
6. Try dictation, result number, saving titles, local journal and erase data.

## Limitations
This is not the completed cross-platform release. Recognition is bounded
foreground-only (not continuous/background wake detection); Android native
speech and local system TTS substitute for Windows Whisper/Vosk and Kokoro.
No general-purpose AI service is configured. No recommendation accounts,
background camera, playback automation, or nearby events. Apple catalogue
results are regional search results, not verified subscription availability.
The UI is a separate native beta rather than a copy of the React UI.
The existing desktop app on the development branch is unchanged.
Physical device performance and compatibility, camera framing, microphone
recognition, and live provider calls must be verified on a device.
