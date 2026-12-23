import asyncio
import time
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from music_discovery import discover_music, apple_match, video_matches, recording_candidate, MusicBrainzRateLimiter, MUSICBRAINZ, MB_HEADERS, APPLE, YOUTUBE
from server import app


def candidate(title="Quiet Piano", artist="Example Artist"):
    return {"id": "12345678-1234-1234-1234-123456789abc", "title": title, "artist-credit": [{"name": artist}]}


def catalogue(title="Quiet Piano", artist="Example Artist", classification="notExplicit"):
    return {"trackName": title, "artistName": artist, "trackExplicitness": classification,
            "trackTimeMillis": 120000, "trackViewUrl": "https://music.apple.com/in/album/example"}


def video():
    return {"id": "abcdefghijk", "snippet": {"title": "Quiet Piano", "channelTitle": "Example Artist - Topic",
            "categoryId": "10"}, "status": {"privacyStatus": "public"},
            "contentDetails": {"licensedContent": True}}


class MusicTests(unittest.IsolatedAsyncioTestCase):
    async def test_mood_regional_verification_and_youtube(self):
        async def fetch(url, params, headers=None):
            if url == MUSICBRAINZ:
                self.assertEqual(params["query"], 'tag:"piano" AND status:official')
                self.assertEqual(params["fmt"], "json")
                self.assertEqual(headers, MB_HEADERS)
                return {"recordings": [candidate(), candidate("Other")]}
            if url == APPLE:
                self.assertEqual(params["country"], "IN")
                self.assertEqual(params["explicit"], "No")
                return {"results": [catalogue()]}
            if url == YOUTUBE + "search":
                self.assertEqual(params["safeSearch"], "strict")
                self.assertEqual(params["videoCategoryId"], "10")
                self.assertEqual(params["regionCode"], "IN")
                return {"items": [{"id": {"videoId": "abcdefghijk"}}]}
            self.assertEqual(url, YOUTUBE + "videos")
            return {"items": [video()]}
        result = await discover_music(fetch, "yt", "Sad", "Match", "IN", "", 3)
        self.assertEqual(len(result["items"]), 1)
        self.assertEqual(result["items"][0]["youtube"], "https://www.youtube.com/watch?v=abcdefghijk")
        self.assertEqual(result["items"][0]["musicbrainz"], "https://musicbrainz.org/recording/12345678-1234-1234-1234-123456789abc")
        self.assertEqual(result["items"][0]["seconds"], 120)

    async def test_youtube_optional_and_failure_does_not_discard_tracks(self):
        async def fetch(url, params, headers=None):
            if url == MUSICBRAINZ:
                self.assertEqual(params["query"], 'tag:"instrumental" AND status:official')
                return {"recordings": [candidate()]}
            if url == APPLE:
                return {"results": [catalogue()]}
            raise RuntimeError("quota")
        for key in ("", "test"):
            result = await discover_music(fetch, key, "Happy", "Surprise", "IN", "", 0)
            self.assertEqual(len(result["items"]), 1)
            self.assertIsNone(result["items"][0]["youtube"])
            self.assertIn("YouTube", result["reason"])

    async def test_no_unverified_catalogue_candidates(self):
        async def fetch(url, params, headers=None):
            if url == MUSICBRAINZ:
                self.assertEqual(params["query"], 'tag:"jazz" AND status:official')
                return {"recordings": [candidate()]}
            return {"results": [catalogue(classification="explicit"), catalogue(artist="Different")]}
        result = await discover_music(fetch, "", "Neutral", "Change", "IN", "Jazz", 0)
        self.assertEqual(result["items"], [])

    async def test_new_page_uses_musicbrainz_offset_and_rotates_apple_matches(self):
        async def fetch(url, params, headers=None):
            if url == MUSICBRAINZ:
                self.assertEqual(params["offset"], 20)
                return {"recordings": []}
            return {"results": [catalogue(f"Piano Track {i}") for i in range(15)]}
        result = await discover_music(fetch, "", "Sad", "Match", "IN", "Piano", 0, page=2)
        self.assertEqual([x["title"] for x in result["items"]], [f"Piano Track {i}" for i in range(5,10)])

    async def test_variety_preserves_an_explicit_style_and_surprise_ignores_mood(self):
        queries = []
        async def fetch(url, params, headers=None):
            if url == MUSICBRAINZ:
                queries.append(params["query"])
            return {}
        for mode, style in [("Match", ""), ("Change", "Jazz"), ("Surprise", "")]:
            for page in range(1,4):
                await discover_music(fetch, "", "Sad", mode, "IN", style, 0, page=page)
        self.assertEqual(len(set(queries[:3])), 3)
        self.assertEqual(len(set(queries[3:6])), 1)
        self.assertIn('tag:"jazz"', queries[3])
        self.assertIn('tag:"instrumental"', queries[6])

    def test_filters(self):
        track = {"title": "Quiet Piano", "artist": "Example Artist"}
        self.assertIsNone(apple_match(track, [catalogue()], 1))
        self.assertIsNone(apple_match(track, [catalogue(classification="cleaned")], 0))
        for restrictions in ({"contentRating": {"ytRating": "ytAgeRestricted"}},
                             {"regionRestriction": {"blocked": ["IN"]}},
                             {"regionRestriction": {"allowed": ["US"]}},
                             {"licensedContent": False}):
            v = video()
            v["contentDetails"].update(restrictions)
            self.assertFalse(video_matches(track, v, "IN"))
        v = video()
        v["snippet"]["title"] += " 18+"
        self.assertFalse(video_matches(track, v, "IN"))

    async def test_musicbrainz_unavailable_uses_online_apple_first(self):
        async def fetch(url, params, headers=None):
            if url == MUSICBRAINZ:
                raise RuntimeError("Service unavailable")
            self.assertEqual(url, APPLE)
            self.assertEqual(params["term"], "piano")
            row = catalogue()
            row["primaryGenreName"] = "Classical"
            return {"results": [row, catalogue("Unrelated")]}
        result = await discover_music(fetch, "", "Sad", "Match", "IN", "", 0)
        self.assertEqual(len(result["items"]), 1)
        self.assertIsNone(result["items"][0]["musicbrainz"])
        self.assertIn("Apple catalogue search", result["reason"])

    async def test_both_services_unavailable(self):
        result = await discover_music(AsyncMock(side_effect=RuntimeError("offline")), "",
                                      "Happy", "Match", "IN", "", 0)
        self.assertEqual(result["items"], [])
        self.assertIn("MusicBrainz unavailable", result["reason"])
        self.assertIn("Apple catalogue search unavailable", result["reason"])

    def test_recording_credit_and_trusted_link(self):
        row = candidate()
        row["artist-credit"] = [{"name": "One", "joinphrase": " & "}, {"name": "Two"}]
        self.assertEqual(recording_candidate(row)["artist"], "One & Two")
        self.assertTrue(recording_candidate(row)["musicbrainz"].startswith("https://musicbrainz.org/recording/"))
        row["id"] = "../unsafe"
        self.assertIsNone(recording_candidate(row))

    async def test_rate_limiter_serializes_provider_calls(self):
        limiter = MusicBrainzRateLimiter()
        starts = []
        async def fetch(*args):
            starts.append(time.monotonic())
            return {}
        await asyncio.gather(*(limiter.fetch(fetch, MUSICBRAINZ, {"query": str(i)}, MB_HEADERS) for i in range(2)))
        self.assertGreaterEqual(starts[1] - starts[0], 1.0)


class MusicEndpointTests(unittest.TestCase):
    def test_key_free_discovery_and_validated_inputs(self):
        with TestClient(app) as client, patch.dict("os.environ", {"LASTFM_API_KEY": "", "YOUTUBE_API_KEY": ""}), patch("server.discover_music", new=AsyncMock(return_value={"items": [], "reason": "", "tag": "piano"})) as f:
            self.assertEqual(client.get("/api/discover/music?style=bad").status_code, 422)
            response = client.get("/api/discover/music?region=IN&mood=Sad&style=Piano&minutes=3")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(f.call_args.args[1:], ("", "Sad", "Match", "IN", "Piano", 3, 1))
            self.assertEqual(client.get("/api/discover/music?page=6").status_code, 422)
            self.assertEqual(client.get("/api/discover/music?page=3").status_code, 200)
            self.assertEqual(f.call_args.args[-1], 3)
