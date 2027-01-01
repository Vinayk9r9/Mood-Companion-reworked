"""Run against a built local app; mock recommendation APIs without real keys."""
import os
from playwright.sync_api import sync_playwright, expect

BASE = os.getenv("MOOD_TEST_URL", "http://127.0.0.1:8000")
poster = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='300'%3E%3Crect width='200' height='300' fill='%236766a8'/%3E%3C/svg%3E"
film = dict(kind="movie", year="2024", genres=["Comedy"], runtime=92,
            cert="U", rating=8, tmdb="https://www.themoviedb.org/movie/1",
            providers=[], watch=None)
items = [
    dict(film, id=1, title="Example movie with artwork", poster=poster),
    dict(film, id=2, title="Example movie without artwork", poster=""),
    dict(film, id=3, title="Example movie with unavailable artwork", poster="/missing-poster.png"),
]

tracks = [
    dict(title="Example song", artist="Example artist", seconds=185, art=poster,
         musicbrainz=None, apple="https://music.apple.com/in/song/example/1", youtube=None),
    dict(title="Example song without artwork", artist="Example artist", seconds=180, art=None,
         musicbrainz=None, apple="https://music.apple.com/in/song/example/2", youtube=None),
]

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    for width in (1440, 390):
        page = browser.new_page(viewport={"width": width, "height": 860})
        page.add_init_script("""localStorage.setItem("mc.preferences", JSON.stringify({
            ready:true, online:true, foodSuggestions:true, prepareOnLaunch:false
        }))""")
        page.route("**/api/discover/music?*", lambda route: route.fulfill(json={"items":tracks,"reason":"","tag":"test"}))
        page.route("**/api/discover/screen?*", lambda route: route.fulfill(json={"items":items,"reason":""}))
        page.route("**/missing-poster.png", lambda route: route.fulfill(status=404))
        page.goto(BASE)
        expect(page.locator(".screen-card")).to_have_count(3)
        page.locator(".screen-card").last.scroll_into_view_if_needed()
        expect(page.locator(".screen-card .poster-placeholder")).to_have_count(2)
        page.evaluate("window.scrollTo(0,0)")
        header = page.locator(".app-header").bounding_box()
        viewport_width = page.evaluate("document.documentElement.clientWidth")
        assert header and abs(header["y"]) <= 1
        assert abs(header["x"] + header["width"] - viewport_width) <= 1
        expect(page.locator(".app-header .meal-trigger")).to_be_visible()
        page.locator(".app-header .meal-trigger").click()
        expect(page.locator(".app > .meal-popup")).to_be_visible()
        popup = page.locator(".meal-popup").bounding_box()
        assert popup and popup["height"] <= 420 and popup["x"] >= 0
        page.get_by_role("button", name="Dismiss meal idea").click()
        expect(page.locator(".meal-popup")).to_have_count(0)
        for card in page.locator(".screen-card").all():
            bounds = card.bounding_box()
            media = card.locator(".screen-poster").bounding_box()
            assert bounds and media
            assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= width + 1
            assert abs(media["width"] / media["height"] - 2 / 3) < .03
        page.locator("nav").get_by_role("button", name="Music", exact=True).click()
        expect(page.locator(".music-card")).to_have_count(2)
        expect(page.locator(".music-card .poster-placeholder")).to_have_count(1)
        for art in page.locator(".music-card .square-art").all():
            bounds = art.bounding_box()
            assert bounds and abs(bounds["width"] / bounds["height"] - 1) < .03
        page.locator("nav").get_by_role("button", name="Activities", exact=True).click()
        expect(page.locator(".catalogue-card").first).to_be_visible()
        expect(page.locator(".catalogue-card .square-art").first).to_be_visible()
        page.close()
    browser.close()
    print("Desktop and narrow layout: full-width header, popup, portrait and square artwork, activities PASS")
