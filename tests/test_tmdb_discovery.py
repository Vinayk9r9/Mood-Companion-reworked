import unittest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from tmdb_discovery import card, discover
from server import app

def detail(i, rating="U", region="IN", kind="movie", adult=False):
    return {"id": i, "adult": adult, "title": f"Test Film {i}", "name": f"Test Show {i}",
            "runtime": 90, "episode_run_time": [25], "release_date": "2024-01-01",
            "content_ratings": {"results": [{"iso_3166_1": region, "rating": rating}]} if kind == "tv" else {},
            "release_dates": {"results": [{"iso_3166_1": region, "release_dates": [{"certification": rating}]}]} if kind == "movie" else {},
            "watch/providers": {"results": {region: {"link": "https://www.themoviedb.org/movie/1/watch", "flatrate": [{"provider_name": "Example"}]}}}}

class TMDBTests(unittest.IsolatedAsyncioTestCase):
    async def test_discover_uses_mood_region_and_excludes_unknown_or_adult(self):
        async def fetch(url, params, headers):
            self.assertEqual(headers["Authorization"], "Bearer test")
            if "/discover/" in url:
                self.assertEqual(params["with_genres"], "18|10751")
                self.assertEqual(params["include_adult"], "false")
                self.assertEqual(params["region"], "IN")
                return {"results": [{"id": i, "adult": i == 4} for i in range(1, 5)]}
            i = int(url.rsplit("/", 1)[1])
            return detail(i, {1:"U", 2:"A", 3:""}[i])
        result = await discover(fetch, "test", "Sad", "Match", "IN", "movie", "", 0)
        self.assertEqual([x["id"] for x in result["items"]], [1])
        self.assertEqual(result["items"][0]["providers"], ["Example · subscription"])
        self.assertIsNone(card(detail(1, region="US"), "movie", "IN", 0))
        self.assertIsNone(card(detail(1), "movie", "IN", 30))

    async def test_mixed_results_and_general_discovery(self):
        async def fetch(url, params, headers):
            if "/discover/" in url:
                self.assertEqual(params["with_genres"], "35|16|10751|18")
                return {"results": [{"id": 1, "adult": False}]}
            kind = url.split("/")[-2]
            return detail(1, kind=kind)
        result = await discover(fetch, "test", "Sad", "Surprise", "IN", "all", "", 0)
        self.assertEqual([x["kind"] for x in result["items"]], ["movie", "tv"])
        self.assertEqual(result["items"][1]["runtime"], 25)

    async def test_refresh_uses_later_provider_page(self):
        async def fetch(url, params, headers):
            if "/discover/" in url:
                self.assertEqual(params["page"], 3)
                return {"results": [{"id": 60, "adult": False}]}
            return detail(60)
        result = await discover(fetch, "test", "Sad", "Match", "IN", "movie", "", 0, page=3)
        self.assertEqual([item["id"] for item in result["items"]], [60])

    async def test_unsupported_region_returns_no_titles(self):
        mock = AsyncMock()
        result = await discover(mock, "test", "Happy", "Match", "XX", "all", "", 0)
        self.assertFalse(result["items"])
        mock.assert_not_called()

class TMDBEndpointTests(unittest.TestCase):
    def test_endpoint_requires_token_and_valid_params(self):
        with TestClient(app) as client, patch.dict("os.environ", {"TMDB_TOKEN": ""}):
            self.assertEqual(client.get("/api/discover/screen").status_code, 503)
            self.assertEqual(client.get("/api/discover/screen?mood=invalid").status_code, 422)
        with TestClient(app) as client, patch.dict("os.environ", {"TMDB_TOKEN": "test"}), patch("server.discover_tmdb", new=AsyncMock(return_value={"items": [], "reason": ""})) as f:
            result = client.get("/api/discover/screen?region=IN&mood=Happy&mode=Change&kind=movie")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(f.call_args.args[2:6], ("Happy", "Change", "IN", "movie"))
