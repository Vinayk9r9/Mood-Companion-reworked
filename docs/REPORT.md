# Mood Companion · Semester report

## Abstract and problem

Deciding how to spend a short break can require separate searches for a film, a song or an activity. A facial expression also changes much faster than a person can choose a film. Mood Companion combines explicit check-ins, optional local expression analysis and a time-limited recommendation context. A user can correct an estimate, explore a different mood, and keep a private journal. This prototype evaluates the engineering workflow. It makes no clinical inference.

## Objectives, scope and requirements

The system must work with both sensors disabled, reject ambiguous input, rank a local catalogue with visible reasons, preserve choices and avoid claiming unsupported availability. A single user controls their browser profile. The core system needs Python, a modern browser, loopback networking and the supplied weights. Node is a build dependency. External listings need connectivity. Usability targets include keyboard-operable native controls, a reduced-motion preference and layouts from phone to desktop. No accounts, identification, payments or raw-media archive are included.

## Literature and existing systems

[Barrett et al. (2019)](https://doi.org/10.1177/1529100619832930) discuss the limitations of inferring emotion from facial movements. This motivates manual correction, uncertainty and independent recommendation goals. [Yu et al. on YuNet](https://doi.org/10.1007/s11633-023-1423-y) describe compact face detection. The classifier follows [OpenCV Zoo's expression example](https://github.com/opencv/opencv_zoo/tree/main/models/facial_expression_recognition). For this cold-start problem explicit content features can explain a recommendation without requiring a population of users. A future study could compare ranking against popularity and a mood-free baseline.

| Public design reference | Decision in this project |
|---|---|
| [Spotify daylist](https://newsroom.spotify.com/2023-09-12/ever-changing-playlist-daylist-music-for-all-day/) | Time-of-day scoring and a stable window between changes |
| [How We Feel](https://howwefeel.org/get) | Mood colour coupled with a text label and correction |
| [JustWatch](https://support.justwatch.com/article/understanding-provider-filters-in-the-justwatch-app) | Regional provider filters and separate transaction types |
| [Finch](https://help.finchcare.com/hc/en-us/articles/37779940291213-Creating-and-Completing-Goals) | Small actions with a duration and materials |
| [Netflix](https://help.netflix.com/en/node/47765) | Featured choice followed by grouped discovery |
| [Google Assistant](https://support.google.com/assistant/answer/7394306) and [Siri with Apple Music](https://support.apple.com/en-in/105053) | Opt-in wake phrase, short commands, status and interruption |
| [Apple Music](https://music.apple.com/) | Track, artist and album together with a provider handoff |

## Proposed system and architecture

```mermaid
flowchart TD
 U[User] --> UI[React browser app]
 UI --> C[Camera session]
 C -->|JPEG on loopback| F[FastAPI]
 F --> V[YuNet and expression model]
 V -->|Scores| S[Browser smoothing]
 S --> R[Snapshot and ranking]
 UI -->|Manual choice| R
 R --> UI
 UI <--> L[Browser storage]
 UI --> A[Browser speech service]
 A -->|Transcript| UI
 F -->|Optional lookups| P[External providers]
 P --> F
```

### Data flow

```mermaid
flowchart TD
 A[Frame] --> B{One usable face}
 B -->|No| C[Clear live scores]
 B -->|Yes| D[Align and classify]
 D --> E{Stable reading}
 E -->|No| F[Show uncertainty]
 E -->|Yes| G{Manual override or held snapshot}
 G -->|Yes| H[Keep context]
 G -->|No| I[Update snapshot]
 I --> J[Rank candidates]
 H --> J
 K[Filters and feedback] --> J
 J --> L[Show reasons]
 L --> K
```

### UML use cases

```mermaid
flowchart TD
 U[User] --- M([Select mood])
 U --- D([Enable detection])
 U --- B([Browse picks])
 U --- A([Issue command])
 U --- H([Review journal])
 D -. includes .-> P([Grant permission])
 A -. voice only .-> P
 B -. extends .-> W([Look up availability])
 W --- S[Provider]
 H -. extends .-> X([Export or erase])
```

## Storage schema

The prototype uses browser localStorage instead of a shared SQLite file. There is no server user table. Keys are scoped to one browser origin. The user can remove all three through Privacy.

| Key | Structure | Lifetime |
|---|---|---|
| mc.preferences | Name, genre and language strings, services, region, city, hold duration, voice locale and switches | Until reset |
| mc.feedback | Catalogue ID mapped to save and hide flags and vote of −1, 0 or 1 | Until reset |
| mc.journal | Array of timestamp, mood, source and note | Optional, editable and deletable |

The transcript, calibrated baseline and current snapshot are in memory. Provider responses are cached in server memory with a 15-minute freshness check and a 100-key capacity. The cache can include city and search text until eviction or restart. Browser speech can use an external speech service. See [MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). Avoid sensitive dictation on shared devices.

## AI and ranking

YuNet runs at a detector threshold of 0.75. The app checks detected face count, size, boundary, approximate pose and brightness. Five landmarks align an RGB crop to 112 × 112 pixels. Inputs use the range −1 to 1. MobileFaceNet outputs seven logits, converted to softmax scores. The browser mixes 40% new evidence with the previous distribution. Neutral calibration downweights recurring non-neutral scores and boosts neutral. These are heuristic adjustments. Scores are not calibrated probabilities of an internal feeling. The strongest class needs at least 0.55, a margin over 0.15 and four successive qualifying observations. Single-frame redetection can miss small faces. Use the app alone.

Manual input takes priority. The camera snapshot lasts ten minutes by default. At expiry a stable reading can replace it. Filters remove hidden, over-duration and mismatched items and suppress selected mature certification codes. The curated list provides a second content boundary. This is not universal age verification. Music search excludes explicit results and event searches request family listings.

Mood alignment adds six points, a favourite genre three, language two, matching services four, a time match two and genre affinity up to two. Votes contribute plus or minus five. A duration fraction rewards fitting the available time. Surprise reduces mood weighting and boosts unrated items. A deterministic tie-break varies with refresh. Only ranking uses this variation. Reasons display the leading matched features. Mood tags are editorial choices, so a user study is needed to measure relevance.

## HTTP interface

| Route | Input and output |
|---|---|
| POST /api/frame | JPEG up to 500000 bytes and 1024 pixels per side. Returns scores, normalized box and compute milliseconds or a guidance message. |
| GET /api/screen/{kind}/{number} | movie or tv, numeric TMDB ID and region. Returns poster, synopsis, score, certification, languages, provider options and links where supplied. |
| GET /api/music | term and region. Returns clean track matches with artwork and official store URLs. |
| GET /api/events | city, region and km from 1 to 200. Returns listed on-sale family events with local date, venue and URL. |

Invalid requests can return 400 or 422. Provider throttling returns 429 and missing credentials or upstream failure returns 503. See [TMDB authentication](https://developer.themoviedb.org/docs/authentication-application), [Apple Search](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/) and [Ticketmaster Discovery](https://developer.ticketmaster.com/products-and-docs/apis/discovery/v2/). Watch providers are sourced through TMDB and JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.

## Testing report

| Check | Observed result |
|---|---|
| TypeScript and Vite production build | Passed. Bundler warned about Lucide client directives. |
| Two Node tests | Passed. Checked weak scores, rapidly alternating labels, four-frame stability, filters, feedback and ranking. Mean ranking time about 0.03–0.05 ms across 1,000 small-catalogue calls. |
| Three Python tests | Passed. Blank and malformed frames, missing credentials, mocked regional rentals and mocked rate limiting. |
| Chromium at 390 × 850 and 1366 × 850 | Passed navigation and width checks, journal input, saved-item reload, simulated microphone denial and typed comedy command. Mobile simulated camera denial. Desktop used a blank canvas stream for no-face, pause, ended track, resume and stop. |
| Model smoke test | One scikit-image astronaut sample returned Happy at baseline, half brightness, increased brightness and 15° rotation. A duplicated image triggered multiple-face rejection. Median model pipeline time was 4.15 ms over 30 warm repeats on this Linux host. Camera capture, HTTP and the 400 ms delay are excluded. |
| Live provider | Apple search for A Walk by Tycho returned the album Dive and a provider link in IN. No authenticated TMDB or Ticketmaster run. |
| Windows | Python 3.12 x64 packages resolved and downloaded. Launcher execution on Windows remains untested. |

### Reproducible evaluation

No representative labelled dataset was supplied. Accuracy, precision, recall, F1 and a confusion matrix cannot be inferred from the smoke test. Use held-out, consented single-person JPEG or PNG images in separate Angry, Disgusted, Fearful, Happy, Neutral, Sad and Surprised folders under D:\ExpressionTest. Keep faces outside the project. In **D:\Project\Mood-Companion** run

```powershell
Set-Location 'D:\Project\Mood-Companion'
.\.venv\Scripts\python.exe evaluate.py 'D:\ExpressionTest'
```

Rows are reference classes. The eighth output column counts abstentions as misses. The script reports per-class precision, recall and F1, macro F1 across all seven labels, top-class accuracy and median successful inference latency. Empty classes score zero. It evaluates single images before temporal smoothing. For a separate live study, record only aggregate counts with permission across lighting, glasses, head motion, occlusion and expressions. Check that stopping releases the device. Test speech accents and failure recovery with a real microphone. Compare top-three relevance ratings for mood-aware and mood-free rankings on identical candidate sets.

## Limitations and next work

- Small fixed catalogue. Online movie data enriches known titles. No cinema inventory, verified upcoming film schedule, ticket prices, embedded playback or music previews. Genre playlists are local groups. External music and event results have provider links but cannot be saved directly.
- Provider availability and radius depend on coverage. City-based radius is a request, not measured distance. Original-language filters differ from local audio-track availability.
- Voice interpretation uses English patterns and limited context. Wake mode lasts only while the browser allows listening. No persistent background listener. Real camera, microphone, offline network loss, glasses and field accuracy require device testing.
- Journal summaries are rolling windows with a date picker. Feedback shows current choices rather than a chronological audit. No encrypted account sync or multi-user deployment.
- Future work includes licensed showtimes, provider-specific certification mappings, personalized validation, on-device speech, a larger catalogue, accessible user studies and a migration to encrypted per-user storage if sync becomes necessary.

## Presentation and demonstration outline

1. Introduce the problem with a student who has 20 minutes before class.
2. Show manual selection, a duration filter and why the top pick fits.
3. Explain face alignment and uncertainty. Start a solo camera session, hold still, pause, then show how a snapshot keeps choices stable.
4. Ask for a comedy, follow up about availability and identify unverified data.
5. Save a result and reload. Enable journaling, correct a check-in, export and delete it.
6. Present measured latency, explain the evidence limits and propose a labelled evaluation.
