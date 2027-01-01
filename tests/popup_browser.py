"""Verify pointer dragging, real keyboard input, and viewport-clamped popup."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width":1280, "height":720})
    page.add_init_script("""localStorage.setItem('mc.preferences', JSON.stringify({
      ready:true, online:false, wake:false, speak:false, prepareOnLaunch:false, chatMode:'basic'
    }));""")
    page.goto(os.getenv("MC_TEST_URL", "http://127.0.0.1:8000"))
    page.get_by_role("button", name="Open assistant chat").click()
    popup = page.get_by_role("region", name="Assistant popup")
    text = popup.get_by_label("Message")
    expect(text).to_be_focused()
    before = popup.bounding_box()
    assert before["width"] <= 361 and before["height"] <= 401, before
    # Test actual input, not JS-based fill, so overlay/focus regressions are caught.
    text.click()
    text.press_sequentially("hello")
    expect(text).to_have_value("hello")
    text.press("Enter")
    popup.get_by_text("You · hello", exact=True).wait_for()
    popup.get_by_text("Companion · Hello!", exact=False).wait_for()
    expect(text).to_have_value("")
    handle = popup.get_by_role("button", name="Move assistant popup")
    rect = handle.bounding_box()
    x, y = rect["x"]+rect["width"]/2, rect["y"]+rect["height"]/2
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x-210,y-80,steps=12)
    page.mouse.up()
    moved = popup.bounding_box()
    assert moved["x"] < before["x"]-150 and moved["y"] < before["y"]-40, moved
    text.click()
    text.press_sequentially("draft")
    text.press("Shift+Enter")
    text.press_sequentially("line")
    expect(text).to_have_value("draft\nline")
    popup.get_by_role("button", name="Close assistant popup").click()
    page.get_by_role("button", name="Open assistant chat").click()
    expect(popup.get_by_label("Message")).to_have_value("draft\nline")
    reopened = popup.bounding_box()
    assert abs(reopened["x"]-moved["x"]) < 2
    page.set_viewport_size({"width":360, "height":450})
    page.wait_for_timeout(200)
    box = popup.bounding_box()
    assert box["x"] >= 0 and box["y"] >= 0 and box["x"]+box["width"] <= 361 and box["y"]+box["height"] <= 451, box
    expect(text).to_be_visible()
    browser.close()
    print("Compact popup, real typing, Enter/newline, drag, persistence and resize PASS")
