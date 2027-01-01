# Local assistant action beta

Prerequisite: installed `qwen3:4b-instruct-2507-q4_K_M`, configured as
`LOCAL_CHAT_MODEL` in the server environment or local .env. Choose **Local AI**
under Settings → Voice & AI. This beta does not use hosted AI or Automatic mode for actions.

Direct built-in commands are unchanged. When a natural-language request does
not match an existing command or recognized general question, the adapter
can ask Ollama for one native tool-call proposal. The tool never executes on
the server; the browser validates it again and presents a confirmation.
Click Confirm action or say "confirm action" to execute it. Any intervening
command, navigation, change of AI settings, or expiry after one minute
invalidates the proposal. No commands, URLs, shell access, sensor permission
changes or journal contents are provided to the model as tools.

Examples for testing (the actual model may ask for clarification instead):

- "Take me to my collection" — propose opening Saved. Cancel and verify no navigation.
- "Please switch to sad" — confirm the exact proposed mood and check the shared mood.
- "I'd like some upbeat tunes" — confirm proposed music recommendations, if offered.
- "I'd prefer the second one" — if picks exist, check the title before confirming.
- "What is a black hole?" — verify ordinary read-only answer, no action prompt.
- "Recommend a movie" — existing fast deterministic route, no proposal necessary.

The proposal is not a claim of success. Existing app code fetches recommendations
from the existing catalogues and selects only current picks. External listening
links still require the user's action. The beta does not send tool results back
to the model or perform multi-action chains. No model downloading is automatic.

Tests:

```powershell
python -m unittest discover -s tests -p "test_local_actions.py" -v
python -m unittest discover -s tests -p "test_chat_model_selection.py" -v
npm.cmd test
npm.cmd run build
```

Optional mocked browser test with a running local server:
`python tests/actions_browser.py` (requires Playwright and Chromium; CHROME
may be set to a compatible executable). Actual Ollama tool selection,
voice latency, and simultaneous camera processing need live device testing.
