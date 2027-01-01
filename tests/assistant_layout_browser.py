"""Verify compact and full conversation share drafts/history, with a reachable composer."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width":1440,"height":900})
    page.add_init_script("""localStorage.setItem('mc.preferences', JSON.stringify({
      ready:true, online:false, wake:false, speak:false, prepareOnLaunch:false, chatMode:'basic'
    }));""")
    page.goto(os.getenv("MC_TEST_URL","http://127.0.0.1:8000"))
    page.locator("nav").get_by_role("button",name="Assistant",exact=True).click()
    full = page.get_by_role("region",name="Assistant conversation")
    full.get_by_role("button",name="Recommend some music",exact=True).click()
    expect(full.get_by_label("Message")).to_have_value("Recommend some music")
    expect(full.get_by_label("Message")).to_be_focused()
    full.get_by_label("Message").fill("hello")
    full.get_by_label("Message").press("Enter")
    expect(full.get_by_role("log")).to_contain_text("You · hello")
    expect(full.get_by_role("log")).to_contain_text("Companion · Hello!")
    transcript = full.locator(".chat-transcript")
    composer = full.get_by_label("Message")
    assert composer.bounding_box()["y"] >= transcript.bounding_box()["y"] + transcript.bounding_box()["height"]
    composer.fill("Unsent draft")
    page.locator("nav").get_by_role("button",name="Home",exact=True).click()
    page.get_by_role("button",name="Open assistant chat").click()
    popup = page.get_by_role("region",name="Assistant popup")
    expect(popup.get_by_label("Message")).to_have_value("Unsent draft")
    expect(popup.get_by_role("log")).to_contain_text("You · hello")
    popup.get_by_role("button",name="Full assistant",exact=True).click()
    expect(full.get_by_label("Message")).to_have_value("Unsent draft")
    expect(full.get_by_role("log")).to_contain_text("You · hello")
    expect(popup).to_have_count(0)
    page.set_viewport_size({"width":390,"height":780})
    expect(full.get_by_label("Message")).to_be_visible()
    expect(full.get_by_role("button",name="Dictate message (offline)")).to_be_visible()
    browser.close()
    print("Full chat, prompt drafts, shared popup history, expansion and narrow composer PASS")
