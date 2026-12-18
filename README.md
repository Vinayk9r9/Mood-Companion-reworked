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

- Explore offline, then choose a mood. Auto uses a stable camera snapshot. Any manual choice overrides it until you choose Auto again. Select Change to choose a different goal. Surprise varies discovery. Minutes caps estimated duration. Refresh changes ordering within the ranked results.
- Live monitor requests video only after you enable it. Use it alone and face soft light. Check the outline and seven scores. Relax your face for a few readings and optionally calibrate. Pause releases the camera. Turning it off resets calibration. An existing snapshot can remain until its timer expires. Set a manual mood to override it.
- Use Details & links to open a provider. The four icons save, like, dislike and hide. Restore hidden items under Saved. On small screens swipe the navigation bar sideways.
- Assistant accepts text or browser dictation. Try “Find something funny to watch”, then “Where can I watch this movie?” or “Show my mood history”. Enable speech output or wake mode in Privacy before listening. In wake mode use one utterance such as “Hey Mood Companion, recommend a movie”. A browser may end a listening session. Tap Listen again. To interrupt use the stop control.
- Journal is opt-in. Enable before a check-in, then select a mood, add notes and export JSON. A calendar field selects a date. Clear entries deletes journal data. Erase all local data clears this app's settings and feedback too. Exported files are separate.
- Preferences accepts comma-separated genres, languages and subscription names. Use a two-letter region such as IN. Offline artwork is illustrative. Music and TV durations are approximate.

## Optional providers

Copy .env.example to .env beside server.py. Set TMDB_TOKEN to a TMDB API read access token and TICKETMASTER_KEY to a Discovery API consumer key. Restart and enable online listings in Privacy. Only configure providers you use. Apple track lookup uses public search. Select Look up track, then Search. Events require a city search. Check final prices, distance, age rules and availability with providers. Missing results do not prove unavailability.

Keep .env, personal test images, exported journal data and .venv out of source control. The ZIP contains no repository metadata. Keep the server bound to loopback. This single-user build is unsuitable for public hosting. A remote server would receive camera frames. Review provider terms and branding before any public launch.

## Troubleshooting

If the port is occupied, stop the other local server. If camera access fails, check the site's browser permissions and close other camera apps. If speech is unavailable, type commands. If a provider fails, turn off online listings. If a dependency changes, rerun the manual install. On Windows N editions, OpenCV may need the Media Feature Pack. Open /docs on the running server for interactive API documentation.

See [the semester report](docs/REPORT.md) for architecture, evidence, limitations and the demonstration outline.
