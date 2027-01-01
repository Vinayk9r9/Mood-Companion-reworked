"""Run against the local server; simulate the offline WebSocket, not real audio."""
import os
import json
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    messages = []
    sockets = []

    def route(ws):
        sockets.append(ws)
        def incoming(message):
            messages.append(message)
            if message == "finish":
                ws.send(json.dumps({"state": "Transcribing locally · microphone off", "recording": False}))
                ws.send(json.dumps({"dictation": "Find a relaxing movie for tonight."}))
            elif message == "cue-done":
                ws.send(json.dumps({"state": "Awake · say your command"}))
            elif message not in ("resume", "resume-followup") and json.loads(message).get("mode") == "dictation":
                ws.send(json.dumps({"state": "Dictating · microphone on", "recording": True}))
            elif message in ("resume", "resume-followup"):
                ws.send(json.dumps({"state": "Standby · waiting for wake phrase"}))
            else:
                ws.send(json.dumps({"state": "Standby · waiting for wake phrase"}))
        ws.on_message(incoming)

    page.route_web_socket("**/api/voice", route)
    page.goto("http://127.0.0.1:8000")
    page.get_by_role("button", name="Explore offline").click()
    page.get_by_role("button", name="Settings", exact=True).click()
    page.get_by_role("button", name="Voice & AI", exact=True).click()
    page.get_by_label("Use offline continuous wake-phrase mode").check()
    page.get_by_label("Wake phrase (2–8 English words)").fill("Hello Blue Sky")
    page.get_by_role("button", name="Assistant", exact=True).click()
    assert not messages
    page.get_by_role("button", name="Start local listening").click()
    page.get_by_text("Standby · waiting for wake phrase", exact=True).wait_for()
    assert json.loads(messages[0]) == {"enable": True, "phrase": "Hello Blue Sky", "sensitivity": "balanced", "alias": "", "engine": "whisper", "wakeChime": True, "followup": False, "test": False}
    sockets[0].send(json.dumps({"state": "Wake recognized · microphone paused for chime", "cue": "wake"}))
    page.get_by_text("Awake · say your command", exact=True).wait_for()
    assert messages[-1] == "cue-done"
    sockets[0].send(json.dumps({"command": "recommend a movie"}))
    page.get_by_role("heading", name="Movies & TV").wait_for()
    page.get_by_role("button", name="Stop voice · Standby · waiting for wake phrase").wait_for()
    for _ in range(40):
        if messages[-1] == "resume":
            break
        page.wait_for_timeout(50)
    assert messages[-1] == "resume", messages
    page.get_by_role("button", name="Stop voice · Standby · waiting for wake phrase").click()
    page.get_by_role("button", name="Assistant", exact=True).click()
    page.get_by_role("button", name="Start local listening").wait_for()
    page.reload()
    page.get_by_role("button", name="Assistant", exact=True).click()
    page.get_by_role("button", name="Start local listening").wait_for()
    assert len(sockets) == 1
    page.get_by_role("button", name="Dictate message (offline)").click()
    page.get_by_role("button", name="Finish dictation").click()
    page.get_by_text("Dictation ready · review and send", exact=True).wait_for()
    assert page.get_by_label("Message").input_value() == "Find a relaxing movie for tonight."
    assert page.get_by_role("heading", name="Assistant").count() == 1
    assert len(sockets) == 2
    assert not errors, errors
    browser.close()
    print("Local voice frontend lifecycle PASS")
