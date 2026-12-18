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
            if message == "resume":
                ws.send(json.dumps({"state": "Standby · waiting for wake phrase"}))
            else:
                ws.send(json.dumps({"state": "Standby · waiting for wake phrase"}))
        ws.on_message(incoming)

    page.route_web_socket("**/api/voice", route)
    page.goto("http://127.0.0.1:8000")
    page.get_by_role("button", name="Explore offline").click()
    page.get_by_role("button", name="Privacy", exact=True).click()
    page.get_by_label("Use offline continuous wake-phrase mode").check()
    page.get_by_label("Wake phrase (2–8 English words)").fill("Hello Blue Sky")
    page.get_by_role("button", name="Assistant", exact=True).click()
    assert not messages
    page.get_by_role("button", name="Start local listening").click()
    page.get_by_text("Standby · waiting for wake phrase", exact=True).wait_for()
    assert json.loads(messages[0]) == {"enable": True, "phrase": "Hello Blue Sky", "sensitivity": "balanced", "alias": "", "test": False}
    sockets[0].send(json.dumps({"command": "recommend a movie"}))
    page.get_by_role("heading", name="Movies & TV").wait_for()
    page.get_by_role("button", name="Stop voice · Standby · waiting for wake phrase").wait_for()
    assert messages[-1] == "resume"
    page.get_by_role("button", name="Stop voice · Standby · waiting for wake phrase").click()
    page.get_by_role("button", name="Assistant", exact=True).click()
    page.get_by_role("button", name="Start local listening").wait_for()
    page.reload()
    page.get_by_role("button", name="Assistant", exact=True).click()
    page.get_by_role("button", name="Start local listening").wait_for()
    assert len(sockets) == 1
    assert not errors, errors
    browser.close()
    print("Local voice frontend lifecycle PASS")
