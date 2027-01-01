"""Exercise manual preparation and cancellation without requiring local models."""
import json
import os
from playwright.sync_api import Error, sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    requests, errors = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def prep(route):
        kind = "chat" if "/chat/" in route.request.url else "tts"
        requests.append((kind, route.request.post_data))
        route.fulfill(json={"elapsed_ms": 851, "model": "qwen2.5:1.5b"} if kind == "chat" else {"elapsed_ms": 327})

    page.route("**/api/*/prepare", prep)
    page.goto("http://127.0.0.1:8000")
    page.get_by_role("button", name="Explore offline").click()
    page.get_by_role("button", name="Assistant", exact=True).click()
    assert not page.get_by_role("button", name="Prepare local AI").count()
    assert not page.get_by_role("button", name="Prepare Kokoro voice").count()
    assert not requests
    page.get_by_role("button", name="Settings", exact=True).click()
    page.get_by_role("button", name="Voice & AI", exact=True).click()
    page.get_by_label("General Q&A engine").select_option("local")
    page.get_by_label("Read answers aloud").check()
    page.get_by_label("Speech output engine").select_option("kokoro")
    page.get_by_role("button", name="Assistant", exact=True).click()
    assert not requests
    page.get_by_role("button", name="Prepare local AI").click()
    page.get_by_text("Local AI prepared in 0.85 s.", exact=False).wait_for()
    assert requests[0] == ("chat", None)
    page.get_by_role("button", name="Prepare Kokoro voice").click()
    page.get_by_text("Kokoro prepared in 0.33 s.", exact=False).wait_for()
    assert json.loads(requests[1][1]) == {"voice": "af_heart", "speed": 1}
    page.unroute("**/api/*/prepare")
    held = []
    page.route("**/api/chat/prepare", lambda route: held.append(route))
    page.get_by_role("button", name="Prepare local AI").click()
    page.get_by_role("button", name="Cancel preparation").click()
    page.get_by_text("Preparation cancelled.", exact=False).wait_for()
    assert page.get_by_role("button", name="Prepare local AI").is_enabled()
    page.get_by_role("button", name="Settings", exact=True).click()
    page.get_by_role("button", name="Voice & AI", exact=True).click()
    page.get_by_label("General Q&A engine").select_option("hosted")
    page.get_by_role("button", name="Assistant", exact=True).click()
    assert not page.get_by_role("button", name="Prepare local AI").count()
    assert not errors, errors
    for route in held:
        try:
            route.abort()
        except Error:
            pass
    browser.close()
    print("Manual local-only preparation, optional controls and cancellation PASS")
