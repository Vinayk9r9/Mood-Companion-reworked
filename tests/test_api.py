from fastapi.testclient import TestClient
from unittest.mock import patch, AsyncMock
import unittest, cv2, numpy as np
from server import app, cache

client = TestClient(app)


class TestAPI(unittest.TestCase):
    def test_frame(self):
        data = cv2.imencode(".jpg", np.zeros((320, 480, 3), np.uint8))[1].tobytes()
        r = client.post(
            "/api/frame", content=data, headers={"content-type": "image/jpeg"}
        )
        self.assertIn("No face", r.json()["message"])
        self.assertEqual(client.post("/api/frame", content=b"bad").status_code, 400)

    def test_provider(self):
        with patch.dict("os.environ", {"TMDB_TOKEN": ""}):
            self.assertEqual(client.get("/api/screen/movie/105").status_code, 503)
        with patch.dict("os.environ", {"TMDB_TOKEN": "test"}), patch(
            "server.fetch",
            new=AsyncMock(
                return_value={
                    "watch/providers": {
                        "results": {"IN": {"rent": [{"provider_name": "Test"}]}}
                    }
                }
            ),
        ):
            self.assertEqual(
                client.get("/api/screen/movie/105").json()["providers"],
                ["Test · rental"],
            )
            self.assertFalse(
                client.get("/api/screen/movie/105?region=US").json()["providers"]
            )

    def test_limit(self):
        cache.clear()
        with patch("httpx.AsyncClient.get", new=AsyncMock()) as m:
            m.return_value.status_code = 429
            self.assertEqual(client.get("/api/music?term=test").status_code, 429)
