"""Exercise persisted model selection and the camera UI with synthetic frames only."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    page.add_init_script("""
      if (!localStorage.getItem('mc.preferences')) {
        localStorage.setItem('mc.preferences',JSON.stringify({ready:true,online:false,prepareOnLaunch:false}));
      }
      navigator.mediaDevices.getUserMedia = async () => {
        const c = document.createElement('canvas'); c.width=640; c.height=480;
        const ctx=c.getContext('2d'); setInterval(()=>ctx.fillRect(0,0,640,480),80);
        return c.captureStream(12);
      };
    """)
    requests = []
    def frame(route):
        requests.append(route.request.url)
        route.fulfill(json={"scores":{"Happy":.96,"Sad":.04},"box":[.2,.2,.6,.6],"ms":60})
    page.route("**/api/frame?*", frame)
    page.goto(os.getenv("MC_TEST_URL","http://127.0.0.1:8000"))
    def nav(name): page.locator("nav").get_by_role("button",name=name,exact=True).click()
    def models():
        nav("Settings")
        page.get_by_role("button",name="Expression models",exact=True).click()
    models()
    expect(page.get_by_label("Expression model",exact=True)).to_have_value("emotiefflib")
    expect(page.get_by_label("Compare both models on the same camera frame")).not_to_be_checked()
    assert not requests
    nav("Live monitor")
    expect(page.get_by_label("Expression model",exact=True)).to_have_count(0)
    page.get_by_role("button",name="Enable camera").click()
    expect(page.locator(".current-expression h3")).to_have_text("Happy",timeout=12000)
    assert requests and "engine=emotiefflib" in requests[-1]
    page.get_by_role("button",name="Model settings").click()
    expect(page.get_by_label("Expression model",exact=True)).to_be_disabled()
    page.get_by_role("button",name="Stop camera",exact=True).click()
    page.get_by_label("Expression model",exact=True).select_option("mobilefacenet")
    page.reload()
    models()
    expect(page.get_by_label("Expression model",exact=True)).to_have_value("mobilefacenet")
    page.get_by_role("button",name="Features",exact=True).click()
    expect(page.get_by_label("Optional meal idea popups")).to_be_visible()
    expect(page.get_by_label("Check wording in personal messages locally")).to_be_visible()
    nav("Privacy")
    expect(page.get_by_role("button",name="Manage journaling, online listings and optional mood checks")).to_be_visible()
    expect(page.get_by_label("Optional meal idea popups")).to_have_count(0)
    browser.close()
    print("Saved expression engine, explicit camera session, live context, features and privacy PASS")
