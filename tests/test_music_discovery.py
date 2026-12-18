import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from music_discovery import discover_music, apple_match, video_matches, LASTFM, APPLE, YOUTUBE
from server import app


def candidate(title="Quiet Piano", artist="Example Artist"):
    return {"name": title, "artist": {"name": artist}, "url": "https://www.last.fm/music/Example"}


def catalogue(title="Quiet Piano", artist="Example Artist", classification="notExplicit"):
    return {"trackName": title, "artistName": artist, "trackExplicitness": classification,
            "trackTimeMillis": 120000, "trackViewUrl": "https://music.apple.com/in/album/example"}


def video():
    return {"id": "abcdefghijk", "snippet": {"title": "Quiet Piano", "channelTitle": "Example Artist - Topic",
            "categoryId": "10"}, "status": {"privacyStatus": "public"},
            "contentDetails": {"licensedContent": True}}


class MusicTests(unittest.IsolatedAsyncioTestCase):
    async def test_mood_regional_verification_and_youtube(self):
        async def fetch(url, params):
            if url == LASTFM:
                self.assertEqual(params["tag"], "piano")
                self.assertEqual(params["method"], "tag.gettoptracks")
                return {"tracks": {"track": [candidate(), candidate("Other") ]}}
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
        result = await discover_music(fetch, "test", "yt", "Sad", "Match", "IN", "", 3)
        self.assertEqual(len(result["items"]), 1)
        self.assertEqual(result["items"][0]["youtube"], "https://www.youtube.com/watch?v=abcdefghijk")
        self.assertEqual(result["items"][0]["seconds"], 120)

    async def test_youtube_optional_and_failure_does_not_discard_tracks(self):
        async def fetch(url, params):
            if url == LASTFM:
                self.assertEqual(params["tag"], "instrumental")
                return {"tracks": {"track": [candidate()]}}
            if url == APPLE:
                return {"results": [catalogue()]}
            raise RuntimeError("quota")
        for key in ("", "test"):
            result = await discover_music(fetch, "test", key, "Happy", "Surprise", "IN", "", 0)
            self.assertEqual(len(result["items"]), 1)
            self.assertIsNone(result["items"][0]["youtube"])
            self.assertIn("YouTube", result["reason"])

    async def test_no_unverified_catalogue_candidates(self):
        async def fetch(url, params):
            if url == LASTFM:
                self.assertEqual(params["tag"], "jazz")
                return {"tracks": {"track": [candidate()]}}
            return {"results": [catalogue(classification="explicit"), catalogue(artist="Different")]}
        result = await discover_music(fetch, "test", "", "Neutral", "Change", "IN", "Jazz", 0)
        self.assertEqual(result["items"], [])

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

    async def test_lastfm_error(self):
        with self.assertRaises(ValueError):
            await discover_music(AsyncMock(return_value={"error": 10}), "bad", "", "Happy", "Match", "IN", "", 0)


class MusicEndpointTests(unittest.TestCase):
    def test_missing_key_and_validated_inputs(self):
        with TestClient(app) as client, patch.dict("os.environ", {"LASTFM_API_KEY": ""}):
            self.assertEqual(client.get("/api/discover/music").status_code, 503)
            self.assertEqual(client.get("/api/discover/music?style=bad").status_code, 422)
        with TestClient(app) as client, patch.dict("os.environ", {"LASTFM_API_KEY": "test", "YOUTUBE_API_KEY": ""}), patch("server.discover_music", new=AsyncMock(return_value={"items": [], "reason": "", "tag": "piano"})) as f:
            response = client.get("/api/discover/music?region=IN&mood=Sad&style=Piano&minutes=3")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(f.call_args.args[1:], ("test", "", "Sad", "Match", "IN", "Piano", 3))
