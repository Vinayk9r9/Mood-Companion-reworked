"""Mock launch model preparation and local voice; no real sensors or models."""
import json
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    preparations, sockets, messages = [], [], []
    page.add_init_script("""
        if (!localStorage.getItem('mc.preferences'))
          localStorage.setItem('mc.preferences', JSON.stringify({ready:true, online:false,
            wake:true, launchVoice:false, prepareOnLaunch:true, chatMode:'local',
            speak:true, ttsEngine:'kokoro'}));
    """)
    def prepare(route):
        preparations.append(route.request.url.split("/")[-2])
        route.fulfill(json={"elapsed_ms": 10})
    def socket(ws):
        sockets.append(ws)
        def incoming(message):
            messages.append(message)
            ws.send(json.dumps({"state":"Standby · waiting for wake phrase"}))
        ws.on_message(incoming)
    page.route("**/api/*/prepare", prepare)
    page.route("**/api/tts", lambda route: route.fulfill(status=503))
    page.route_web_socket("**/api/voice", socket)
    page.goto(os.getenv("MC_TEST_URL", "http://127.0.0.1:8000"))
    page.get_by_text("Model preparation results").wait_for()
    assert preparations == ["expression", "whisper", "tts", "chat"]
    assert not sockets
    page.get_by_role("button", name="Open assistant chat").click()
    popup = page.get_by_role("region", name="Assistant popup")
    expect(popup).to_be_visible()
    popup.get_by_label("Message").fill("hello")
    popup.get_by_role("button", name="Send", exact=True).click()
    popup.get_by_text("You · hello", exact=True).wait_for()
    popup.get_by_text("Companion · Hello!", exact=False).wait_for()
    popup.get_by_role("button", name="Close assistant popup").click()
    page.locator("nav").get_by_role("button", name="Assistant", exact=True).click()
    expect(page.get_by_role("log", name="Conversation")).to_contain_text("You · hello")
    assert page.get_by_label("Message").evaluate("(el) => Boolean(document.querySelector('[role=log]').compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)")
    page.locator("nav").get_by_role("button", name="Settings", exact=True).click()
    page.get_by_role("button", name="Voice & AI", exact=True).click()
    page.get_by_label("Start local voice assistant when the app opens").check()
    assert not sockets
    preparations.clear()
    page.reload()
    page.get_by_role("button", name="Stop voice · Standby · waiting for wake phrase").wait_for()
    assert len(sockets) == 1
    assert preparations == ["expression", "whisper", "tts", "chat"]
    assert json.loads(messages[0])["enable"] is True
    page.get_by_role("button", name="Stop voice · Standby · waiting for wake phrase").click()
    page.wait_for_timeout(300)
    assert len(sockets) == 1
    browser.close()
    print("Startup preparation, explicit auto-listen, stop and shared popup conversation PASS")
