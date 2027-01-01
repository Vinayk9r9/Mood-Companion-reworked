"""Optional browser acceptance check with a mocked Ollama response."""
import json
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    requests, errors = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def answer(route):
        body = json.loads(route.request.post_data)
        requests.append(body)
        text = body["question"]
        data = {"answer": "A plain factual response.", "source": "local",
                "model": "qwen3:4b-instruct-2507-q4_K_M"}
        if body.get("allow_actions"):
            kind, value = ("navigate", "saved") if "collection" in text else ("set_mood", "Sad")
            data["action"] = {"kind": kind, "value": value}
        route.fulfill(json=data)

    page.route("**/api/chat", answer)
    page.goto(os.getenv("MC_TEST_URL", "http://127.0.0.1:8000"))
    page.get_by_role("button", name="Explore offline").click()

    def nav(name):
        page.locator("nav").get_by_role("button", name=name, exact=True).click()

    def ask(text):
        page.get_by_label("Message").fill(text)
        page.get_by_role("button", name="Send", exact=True).click()

    nav("Settings")
    page.get_by_role("button", name="Voice & AI", exact=True).click()
    page.get_by_label("General Q&A engine").select_option("local")
    nav("Assistant")
    ask("Take me to my collection")
    proposed = page.get_by_role("region", name="Suggested app action")
    expect(proposed).to_be_visible()
    expect(page.locator("nav").get_by_role("button", name="Assistant", exact=True)).to_have_attribute("aria-current", "page")
    proposed.get_by_role("button", name="Cancel action").click()
    expect(proposed).not_to_be_visible()
    ask("Take me to my collection")
    proposed.get_by_role("button", name="Confirm action").click()
    expect(page.locator("nav").get_by_role("button", name="Saved", exact=True)).to_have_attribute("aria-current", "page")
    nav("Assistant")
    ask("Please switch to sad")
    expect(proposed).to_be_visible()
    proposed.get_by_role("button", name="Confirm action").click()
    page.get_by_text("Selected mood: Sad. New recommendations use your selection.", exact=False).first.wait_for()
    ask("What is a black hole?")
    page.get_by_text("Companion · A plain factual response.", exact=True).wait_for()
    assert requests[-1]["allow_actions"] is False
    assert sum(bool(r["allow_actions"]) for r in requests) == 3
    assert not errors, errors
    browser.close()
    print("Action proposal, cancellation, confirmation, mood update and read-only question PASS")
