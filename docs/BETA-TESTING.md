# Remote beta testing (Windows + VS Code)

This is a limited, temporary tester server, **not a production deployment**.
The usual `server:app` on port 8000 stays local-only and unchanged.
Do not forward 8000, Ollama (11434), the VS Code editor, or any other local service.
Only forward port 8001 after configuring and testing the authenticated beta server.

## Build and verify

From PowerShell:

```powershell
cd "D:\Project\Mood-Companion"
python -m pip install -r requirements-beta.txt
npm.cmd run build
python -m unittest discover -s tests -p test_beta.py -v
```

In VS Code, open the Ports view (Ctrl+Shift+P, **Ports: Focus on Ports View**).
Forward port **8001**, leave its visibility **Private**, and copy the HTTPS Forwarded Address.
If the URL changes when a tunnel is restarted, stop the beta and regenerate its configuration.
Do not forward the normal server.

Generate individual temporary tester credentials (replace the example address with the exact
VS Code Forwarded Address; names can be changed):

```powershell
python beta_setup.py --origin "https://YOUR-FORWARDED-ADDRESS.devtunnels.ms" --tester friend1 --tester friend2
python -m uvicorn beta_server:create_app --factory --host 127.0.0.1 --port 8001 --no-access-log --limit-concurrency 32 --timeout-keep-alive 5
```

The setup command displays each unique random password once; it stores only password hashes
in ignored `beta-config.json`. Never commit the config or paste passwords into chat or GitHub.
Localhost requests without credentials must return 401:

```powershell
curl.exe -I http://127.0.0.1:8001/
```

Keep the tunnel private until this local test works. Open the private forwarded HTTPS link
in your own browser; verify the app also requests the beta credentials. Ensure the beta
notice is visible after signing in, then try typed chat, music and camera with permission.
Do not enter real private journal information during testing.

## External verification before inviting anyone

Only when all local checks pass, use VS Code Ports to set **only 8001** to Public.
This makes the tunnel reachable, not the beta app anonymous: the beta server still requires
its individual temporary credentials. Immediately open the link in a fresh private/incognito
window with no VS Code login. It must prompt for beta sign-in, incorrect passwords must
not return the app, and the correct beta password should work. An unauthenticated
GET to /api/chat/status or /assets/... must not return app data.
If any of these checks fail, stop forwarding immediately and do not share the link.
Actual VS Code tunnel behavior must be verified on the host machine.

Share the HTTPS URL and each tester's own temporary username/password privately.
Testers should use separate browser profiles (browser storage is namespaced, not a secure
multi-user data vault). Browser audio may be processed online by their speech provider.
Camera frames and local chat messages are sent to the host for processing; never use them
without explicit tester consent or for private conversations. Camera emotion estimates
are not reliable evidence of actual mood.

## Scope and limits

- Online movie and music discovery uses the host API configuration and quotas, with rate limits.
- Typed local Ollama chat works when the configured local model is running. No hosted AI or
  model-proposed actions. Browser spoken responses and push-to-talk speech recognition are
  available where supported; no offline Faster Whisper wake/dictation or Kokoro playback.
- Camera inference allows small JPEGs with one selected model, with rate and concurrency limits.
- Basic app commands, activities, saved content and browser-local journals remain available.
- Model startup, server microphone WebSocket, hosted AI, events and unrelated routes are not exposed.
- The normal local PC app and existing features are unaffected. Beta credentials are not GitHub credentials.
- Limits reset on server restart; a single host is shared and may become slow. Do not use as a permanent public service.

To end the test, stop port forwarding and Ctrl+C the beta server. To revoke all credentials,
stop the server, remove `beta-config.json`, and run setup with a new tester list.
Do not share your personal PC account or API credentials.
