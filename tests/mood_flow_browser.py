"""Optional browser acceptance check; no real microphone, camera or hosted AI."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    calls = []
    def reject_chat(route):
        calls.append(route.request.url)
        route.fulfill(status=503, json={"detail": "Unexpected AI request"})
    page.route("**/api/chat", reject_chat)
    page.goto("http://127.0.0.1:8000")
    page.get_by_role("button", name="Explore offline").click()
    def nav(name):
        page.locator("nav").get_by_role("button", name=name, exact=True).click()
    def ask(text):
        nav("Assistant")
        page.get_by_label("Message").fill(text)
        page.get_by_role("button", name="Send", exact=True).click()
    nav("Journal")
    page.get_by_role("button", name="Enable journal").click()
    ask("Recommend a movie")
    expect(page.get_by_role("heading", name="Choose a recommendation")).to_be_visible()
    ask("My mood is happy now")
    expect(page.get_by_label("Mood", exact=True)).to_have_value("Happy")
    expect(page.get_by_role("heading", name="Choose a recommendation")).to_be_visible()
    expect(page.get_by_role("status").filter(has_text="Selected mood: Happy")).to_be_visible()
    choice = page.get_by_role("heading", name="Choose a recommendation").locator("..").get_by_role("button").first
    title = choice.inner_text().split(". ",1)[1]
    ask("How about " + title + "?")
    expect(page.get_by_role("status").filter(has_text="You chose " + title)).to_be_visible()
    ask("I feel sad")
    expect(page.get_by_label("Mood", exact=True)).to_have_value("Sad")
    expect(page.get_by_role("status").filter(has_text="Here are activities")).to_be_visible()
    ask("number one")
    expect(page.get_by_role("status").filter(has_text="minutes")).to_be_visible()
    nav("Journal")
    expect(page.get_by_role("region", name="Mood history graph")).to_be_visible()
    expect(page.get_by_role("img", name="Happy, Self-report", exact=False)).to_be_visible()
    expect(page.get_by_role("img", name="Sad, Self-report", exact=False)).to_be_visible()
    assert not calls, calls
    browser.close()
    print("Mood change during selection, title selection, activity recommendation and mood graph PASS")
