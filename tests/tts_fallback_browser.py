"""Simulated playback checks: timeout falls back locally, then resumes listening."""
import json
import os
from playwright.sync_api import Error, sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    page.add_init_script("""
      window.AudioContext = class {
        state = "running";
        close() { this.state = "closed"; return Promise.resolve(); }
      };
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text; }
      };
      Object.defineProperty(window, "speechSynthesis", { value: {
        getVoices: () => [{localService: true, lang: "en-IN", name: "Test local voice"}],
        cancel: () => { window.pendingUtterance = null; },
        speak: u => { window.pendingUtterance = u; window.spoken = (window.spoken || 0) + 1; }
      }});
    """)
    messages, sockets, requests, errors = [], [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def socket_route(ws):
        sockets.append(ws)
        def incoming(text):
            messages.append(text)
            ws.send(json.dumps({"state": "Standby · waiting for wake phrase"}))
        ws.on_message(incoming)

    page.route_web_socket("**/api/voice", socket_route)
    page.route("**/api/tts", lambda route: requests.append(route))
    page.goto("http://127.0.0.1:8000")
    page.get_by_role("button", name="Explore offline").click()
    page.get_by_role("button", name="Settings", exact=True).click()
    page.get_by_role("button", name="Voice & AI", exact=True).click()
    page.get_by_label("Use offline continuous wake-phrase mode").check()
    page.get_by_label("Allow hands-free follow-up replies").check()
    page.get_by_label("Play a chime when the assistant wakes").uncheck()
    page.get_by_label("Read answers aloud").check()
    page.get_by_label("Speech output engine").select_option("kokoro")
    page.get_by_label("Use local system voice if Kokoro takes over 4 seconds to start").check()
    page.get_by_role("button", name="Assistant", exact=True).click()
    page.get_by_role("button", name="Start local listening").click()
    page.get_by_text("Standby · waiting for wake phrase", exact=True).wait_for()
    sockets[0].send(json.dumps({"command": "Hello"}))
    page.get_by_text("Kokoro took over 4 seconds to start", exact=False).wait_for(timeout=10000)
    assert page.evaluate("window.spoken") == 1
    assert page.evaluate("window.pendingUtterance.voice.localService")
    assert "resume-followup" not in messages
    page.evaluate("window.pendingUtterance.onend()")
    page.get_by_text("Standby · waiting for wake phrase", exact=True).wait_for()
    assert "resume-followup" in messages

    # Stop listening before the deadline. No fallback and no further resume.
    sockets[0].send(json.dumps({"command": "thanks"}))
    page.get_by_text("Speaking · preparing smooth audio", exact=True).wait_for()
    page.get_by_role("button", name="Stop voice", exact=False).click()
    count = messages.count("resume-followup")
    page.wait_for_timeout(4500)
    assert page.evaluate("window.spoken") == 1
    assert messages.count("resume-followup") == count
    assert not errors, errors
    # Complete intercepted HTTP routes after the app's own abort assertions.
    for route in requests:
        try:
            route.abort()
        except Error:
            pass
    browser.close()
    print("Slow neural audio fallback, follow-up after playback and explicit stop PASS")
