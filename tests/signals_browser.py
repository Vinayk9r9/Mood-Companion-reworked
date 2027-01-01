"""Browser acceptance check. Use a running local app. No hardware or API keys required."""
import json
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    page.set_default_timeout(9000)
    errors, clauses, sockets, configs = [], [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""
      navigator.mediaDevices.getUserMedia = async () => {
        const c=document.createElement('canvas'); c.width=480; c.height=360;
        const ctx=c.getContext('2d');
        setInterval(()=>ctx.fillRect(0,0,480,360),100);
        return c.captureStream(10);
      };
    """)
    scores = {"Happy":.95,"Sad":.05}
    page.route("**/api/frame*", lambda route: route.fulfill(json={
        "scores":scores, "box":[.2,.2,.5,.5], "ms":12,
        "comparison":{"mobilefacenet":{"scores":scores,"ms":8},
                      "emotiefflib":{"scores":{"Happy":.05,"Sad":.95},"ms":42}}}))
    def classify(route):
        clauses.append(route.request.post_data_json["text"])
        route.fulfill(json={"label":"Sad","score":.96,"status":"ok","ms":12})
    def websocket(ws):
        sockets.append(ws)
        def incoming(message):
            if message.startswith("{"):
                configs.append(json.loads(message))
                ws.send(json.dumps({"state":"Standby"}))
        ws.on_message(incoming)
    page.route_web_socket("**/api/voice", websocket)
    page.route("**/api/signals/text",classify)
    page.route("**/api/chat",lambda r: r.abort())
    page.goto("http://127.0.0.1:8000")
    def nav(name):
        page.locator("nav").get_by_role("button", name=name,exact=True).click()
    def click(name):
        page.get_by_role("button",name=name,exact=True).click()
    def ask(text):
        nav("Assistant")
        page.get_by_label("Message").fill(text)
        click("Send")
    click("Explore offline")
    ask("I had a rough day. Can you suggest something funny?")
    expect(page.get_by_role("heading",name="Movies & TV",exact=True)).to_be_visible()
    assert not clauses
    nav("Settings")
    page.get_by_role("button", name="Features", exact=True).click()
    page.get_by_label("Check wording in personal messages locally").check()
    page.get_by_label("Check tone in local Whisper commands").check()
    page.get_by_role("button", name="Voice & AI", exact=True).click()
    page.get_by_label("Use offline continuous wake-phrase mode").check()
    assert not sockets
    ask("I had a rough day. Can you suggest something funny?")
    mood = page.get_by_role("combobox",name="Mood",exact=True)
    expect(mood).to_have_value("")
    expect(page.get_by_role("button",name="Use Sad",exact=True)).to_be_visible()
    assert clauses == ["i had a rough day"], clauses
    click("Use Sad")
    expect(mood).to_have_value("Sad")
    ask("I'm happy, but I want something funny")
    expect(mood).to_have_value("Happy")
    assert len(clauses)==1
    mood.select_option("")
    nav("Settings")
    page.get_by_role("button", name="Expression models", exact=True).click()
    page.get_by_label("Compare both models on the same camera frame").check()
    nav("Live monitor")
    click("Enable camera")
    expect(mood.locator("option").first).to_have_text("Auto · Happy",timeout=12000)
    click("Count frame")
    expect(page.get_by_text("1 paired samples",exact=False)).to_be_visible()
    click("Undo last")
    expect(page.get_by_text("Waiting for the first sample.")).to_be_visible()
    nav("Assistant")
    click("Start local listening")
    expect(page.get_by_text("Standby",exact=True)).to_be_visible()
    assert configs[0]["voiceSignal"] is True
    sockets[0].send(json.dumps({"command":"I had a rough day. Suggest a movie",
        "voiceSignal":{"label":"Sad","status":"ok","score":.92}}))
    expect(page.get_by_text("These signals disagree",exact=False)).to_be_visible()
    expect(mood).to_have_value("")
    expect(page.get_by_role("button",name="Use Sad")).to_have_count(0)
    assert not errors,errors
    browser.close()
    print("Opt-in, text confirmation, benchmark, camera, and three-signal conflict PASS")
