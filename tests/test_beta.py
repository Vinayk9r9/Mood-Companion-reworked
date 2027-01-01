import hashlib
import io
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import BaseModel
from starlette.websockets import WebSocketDisconnect

from beta_server import build_app

ORIGIN = "https://test-8001.devtunnels.ms"


class ChatBody(BaseModel):
    question: str
    mode: str = "local"
    hosted_consent: bool = False
    allow_actions: bool = False


class BetaTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        dist = Path(self.directory.name)
        (dist / "index.html").write_text("<html><head></head><body>App</body></html>")
        (dist / "assets").mkdir()
        (dist / "assets" / "main.js").write_text("test")
        backend = FastAPI()
        self.calls = []

        @backend.get("/api/discover/music")
        async def discover():
            self.calls.append("music")
            return {"results": []}

        @backend.get("/api/events")
        async def events():
            raise AssertionError("disallowed route called")

        async def chat(request, body):
            self.calls.append("chat")
            return {"answer": "hello"}

        async def frame(request, engine, compare):
            self.calls.append("frame")
            return {"scores": {}}

        config = {"origin": ORIGIN, "testers": {
            name: hashlib.sha256(password.encode()).hexdigest()
            for name, password in [("alice", "test-password"), ("bob", "another-password")]
        }}
        self.client = TestClient(build_app(
            config, SimpleNamespace(app=backend, ChatRequest=ChatBody, local_chat=chat, frame=frame), dist
        ), base_url=ORIGIN)
        self.auth = ("alice", "test-password")
        self.headers = {"origin": ORIGIN, "sec-fetch-site": "same-origin"}

    def test_pages_assets_and_api_all_require_credentials(self):
        for path in ("/", "/assets/main.js", "/api/discover/music", "/api/chat/status"):
            reply = self.client.get(path)
            self.assertEqual(reply.status_code, 401)
            self.assertIn("Basic", reply.headers["www-authenticate"])
        self.assertEqual(self.client.get("/", auth=("alice", "wrong")).status_code, 401)
        self.assertEqual(self.calls, [])

    def test_tester_namespaces_and_no_cache(self):
        a = self.client.get("/", auth=self.auth)
        b = self.client.get("/", auth=("bob", "another-password"))
        self.assertIn('content="alice"', a.text)
        self.assertIn('content="bob"', b.text)
        self.assertEqual(a.headers["cache-control"], "no-store")
        self.assertEqual(self.client.get("/assets/main.js", auth=self.auth).status_code, 200)

    def test_only_explicit_routes_are_mounted(self):
        for path in ("/docs", "/openapi.json", "/api/events", "/api/tts",
                     "/api/whisper/prepare", "/api/voice", "/beta-config.json", "/.env"):
            self.assertEqual(self.client.get(path, auth=self.auth).status_code, 404, path)
        self.assertEqual(self.client.get("/api/discover/music", auth=self.auth).status_code, 200)
        with self.assertRaises(WebSocketDisconnect):
            with self.client.websocket_connect("/api/voice"):
                pass
        self.assertEqual(self.calls, ["music"])

    def test_origin_host_and_method_restrictions(self):
        self.assertEqual(self.client.get("/", auth=self.auth,
                         headers={"host": "wrong.example"}).status_code, 403)
        for headers in ({}, {"origin": "https://wrong.example"},
                        {"origin": ORIGIN, "sec-fetch-site": "cross-site"}):
            self.assertEqual(self.client.post("/api/chat", auth=self.auth,
                             headers=headers, json={"question": "hello"}).status_code, 403)
        self.assertEqual(self.client.get("/api/discover/music", auth=self.auth,
                         headers={"sec-fetch-site": "same-site"}).status_code, 403)
        self.assertEqual(self.calls, [])

    def test_local_chat_only(self):
        for extra in ({"mode": "hosted"}, {"mode": "auto"}, {"hosted_consent": True},
                      {"allow_actions": True}):
            reply = self.client.post("/api/chat", auth=self.auth, headers=self.headers,
                                     json={"question": "hello", **extra})
            self.assertEqual(reply.status_code, 403)
        self.assertEqual(self.client.post("/api/chat", auth=self.auth, headers=self.headers,
                         json={"question": "hello"}).status_code, 200)
        self.assertEqual(self.calls, ["chat"])

    def test_rate_limit(self):
        for _ in range(10):
            self.assertEqual(self.client.post("/api/chat", auth=self.auth, headers=self.headers,
                             json={"question": "hello"}).status_code, 200)
        self.assertEqual(self.client.post("/api/chat", auth=self.auth, headers=self.headers,
                         json={"question": "hello"}).status_code, 429)
        self.assertEqual(self.calls.count("chat"), 10)

    def test_camera_requires_small_valid_jpeg_and_one_model(self):
        def jpeg(size):
            data = io.BytesIO()
            Image.new("RGB", size).save(data, format="JPEG")
            return data.getvalue()
        headers = {**self.headers, "content-type": "image/jpeg"}
        for data in (b"not an image", jpeg((1100, 100))):
            self.assertEqual(self.client.post("/api/frame", auth=self.auth,
                             headers=headers, content=data).status_code, 400)
        self.assertEqual(self.client.post("/api/frame?compare=true", auth=self.auth,
                         headers=headers, content=jpeg((200, 200))).status_code, 400)
        self.assertEqual(self.client.post("/api/frame", auth=self.auth,
                         headers=headers, content=jpeg((200, 200))).status_code, 200)
        self.assertEqual(self.calls, ["frame"])


if __name__ == "__main__":
    unittest.main()
