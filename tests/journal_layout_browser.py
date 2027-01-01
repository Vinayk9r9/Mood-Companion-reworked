"""Synthetic journal entries: date/source filters, graph and saved edits."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width":1440,"height":900})
    page.add_init_script("""
      if (!localStorage.getItem('mc.preferences')) {
        localStorage.setItem('mc.preferences',JSON.stringify({ready:true,online:false,history:false,prepareOnLaunch:false}));
        const today = new Date(); today.setHours(1,0,0,0);
        const previous = new Date(today); previous.setDate(previous.getDate()-1);
        localStorage.setItem('mc.journal',JSON.stringify([
          {date:+today,mood:'Happy',source:'Self-report',note:'Example note'},
          {date:+previous,mood:'Sad',source:'Estimated',note:''}
        ]));
      }
    """)
    page.goto(os.getenv("MC_TEST_URL","http://127.0.0.1:8000"))
    def journal():
        page.locator("nav").get_by_role("button",name="Journal",exact=True).click()
    journal()
    expect(page.get_by_role("button",name="Enable journal")).to_be_visible()
    expect(page.get_by_role("img",name="Happy, Self-report",exact=False)).to_be_visible()
    expect(page.get_by_role("img",name="Sad, Estimated",exact=False)).to_be_visible()
    expect(page.get_by_label("Correct mood")).to_have_count(2)
    page.get_by_label("Source filter").select_option("estimated")
    expect(page.get_by_label("Correct mood")).to_have_count(1)
    expect(page.get_by_label("Correct mood")).to_have_value("Sad")
    page.get_by_label("Source filter").select_option("all")
    page.get_by_label("Period").select_option("1")
    expect(page.get_by_label("Correct mood")).to_have_count(1)
    page.get_by_label("Correct mood").select_option("Neutral")
    page.get_by_label("Personal note").fill("Revised example")
    expect(page.get_by_role("img",name="Neutral, Corrected",exact=False)).to_be_visible()
    page.reload()
    journal()
    page.get_by_label("Period").select_option("1")
    expect(page.get_by_label("Personal note")).to_have_value("Revised example")
    expect(page.get_by_label("Correct mood")).to_have_value("Neutral")
    page.set_viewport_size({"width":390,"height":780})
    expect(page.get_by_role("link",name="Export JSON")).to_be_visible()
    expect(page.get_by_label("Personal note")).to_be_visible()
    page.get_by_role("button",name="Delete",exact=True).click()
    expect(page.get_by_text("No matching entries.")).to_be_visible()
    browser.close()
    print("Journal date/source filters, persisted edits, narrow layout and deletion PASS")
