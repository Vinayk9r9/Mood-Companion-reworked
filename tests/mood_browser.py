"""Run against local server; mock camera frames and scores without personal images."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    page.add_init_script("""
      navigator.mediaDevices.getUserMedia = async () => {
        const c = document.createElement('canvas');
        c.width = 640; c.height = 480;
        const ctx = c.getContext('2d');
        setInterval(() => ctx.fillRect(0, 0, 640, 480), 80);
        return c.captureStream(12);
      };
    """)
    scores = {"Happy": 0.95, "Sad": 0.05}
    page.route("**/api/frame*", lambda route: route.fulfill(json={
        "scores": scores, "box": [0.2, 0.2, 0.6, 0.6], "ms": 10
    }))
    page.goto("http://127.0.0.1:8000")
    page.get_by_role("button", name="Explore offline").click()

    def nav(name):
        page.locator("nav").get_by_role("button", name=name, exact=True).click()

    def ask(text):
        nav("Assistant")
        page.get_by_label("Message").fill(text)
        page.get_by_role("button", name="Send", exact=True).click()

    nav("Live monitor")
    page.get_by_role("button", name="Enable camera").click()
    mood = page.get_by_label("Mood", exact=True)
    expect(mood.locator("option").first).to_have_text("Auto · Happy", timeout=12000)
    expect(page.get_by_text("Recommendations held at Happy", exact=False)).to_be_visible()
    scores.update(Happy=0.05, Sad=0.95)
    expect(mood.locator("option").first).to_have_text("Auto · Sad", timeout=12000)
    expect(page.get_by_text("Recommendations held at Happy", exact=False)).to_be_visible()
    ask("Recommend a movie based on my current mood")
    expect(page.get_by_role("heading", name="Movies & TV")).to_be_visible()
    expect(page.get_by_role("status").filter(has_text="Current camera estimate: Sad. Offline picks.")).to_be_visible()
    expect(page.get_by_text("Recommendations held at Sad", exact=False)).to_be_visible()
    mood.select_option("Neutral")
    ask("Recommend music")
    expect(page.get_by_role("status").filter(has_text="Selected mood: Neutral. Offline picks.")).to_be_visible()
    nav("Live monitor")
    mood.select_option("")
    page.get_by_role("button", name="Turn off", exact=True).click()
    expect(mood.locator("option").first).to_have_text("Auto · Uncertain")
    ask("Recommend a movie")
    expect(page.get_by_role("status").filter(has_text="No confident current mood estimate. Offline picks.")).to_be_visible()
    browser.close()
    print("Live estimate, frozen snapshot, fresh assistant context, manual and unavailable camera PASS")
