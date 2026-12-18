"""Run with the local server; mock success, loading and error without an API token."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page()
    pending = []
    page.route("**/api/discover/screen?*", lambda route: pending.append(route))
    page.route("**/api/screen/**", lambda route: route.fulfill(json={"providers":[]}))
    page.goto("http://127.0.0.1:8000")
    page.get_by_role("button", name="Explore online").click()
    expect(page.get_by_test_id("tmdb-skeleton")).to_be_visible()
    expect(page.get_by_role("heading", name="Movies & TV · offline fallback")).to_have_count(0)
    page.wait_for_timeout(100)
    assert pending
    pending.pop().fulfill(json={"items": [{"id": 1, "title": "Mock online film", "kind": "movie", "year":"2024", "genres":["Comedy"], "runtime":90, "cert":"U", "rating":8, "poster":"", "tmdb":"https://www.themoviedb.org/movie/1", "providers":[], "watch":None}], "reason":""})
    expect(page.get_by_role("heading", name="Mock online film")).to_be_visible()
    expect(page.get_by_test_id("tmdb-skeleton")).to_have_count(0)
    page.locator("nav").get_by_role("button", name="Movies & TV", exact=True).click()
    expect(page.get_by_role("heading", name="Mock online film")).to_be_visible()
    expect(page.get_by_role("heading", name="Offline fallback catalogue")).to_have_count(0)
    page.get_by_role("button", name="Get online picks").click()
    expect(page.get_by_test_id("tmdb-skeleton")).to_be_visible()
    page.wait_for_timeout(100)
    assert pending
    pending.pop().fulfill(status=503, json={"detail":"Provider unavailable"})
    expect(page.get_by_role("heading", name="Offline fallback catalogue")).to_be_visible()
    expect(page.get_by_test_id("tmdb-skeleton")).to_have_count(0)
    browser.close()
    print("Online-first skeleton, success, navigation and fallback PASS")
