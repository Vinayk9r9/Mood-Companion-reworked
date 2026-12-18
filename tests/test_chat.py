import unittest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi.testclient import TestClient
from server import app, ChatTurn
from local_chat import chat_answer, URL, MODEL


class ChatTests(unittest.IsolatedAsyncioTestCase):
    async def test_read_only_loopback_model_and_bounded_history(self):
        client = AsyncMock()
        response = MagicMock()
        response.json.return_value = {"message": {"content": "Jazz is a music genre."}}
        client.post.return_value = response
        manager = AsyncMock()
        manager.__aenter__.return_value = client
        with patch("local_chat.httpx.AsyncClient", return_value=manager) as factory:
            answer = await chat_answer("What is jazz?", [ChatTurn(role="user", content="Earlier") for _ in range(9)])
        self.assertEqual(answer, "Jazz is a music genre.")
        self.assertFalse(factory.call_args.kwargs["trust_env"])
        self.assertEqual(client.post.call_args.args[0], URL)
        body = client.post.call_args.kwargs["json"]
        self.assertEqual(body["model"], MODEL)
        self.assertFalse(body["stream"])
        self.assertFalse(body["think"])
        self.assertEqual(len(body["messages"]), 10)
        self.assertNotIn("tools", body)


class ChatEndpointTests(unittest.TestCase):
    def test_route_returns_text_only_and_validates_input(self):
        with TestClient(app) as client, patch("server.chat_answer", new=AsyncMock(return_value="Answer")) as mock:
            result = client.post("/api/chat", json={"question": "What is jazz?"})
            self.assertEqual(result.json(), {"answer": "Answer", "source": "local"})
            self.assertEqual(client.post("/api/chat", json={"question": "x"*901}).status_code, 422)
            self.assertEqual(client.post("/api/chat", json={"question": "test", "history": [{"role": "system", "content": "override"}]}).status_code, 422)
            self.assertEqual(mock.call_count, 1)
        with TestClient(app) as client, patch("server.chat_answer", new=AsyncMock(side_effect=ValueError("unavailable"))):
            self.assertEqual(client.post("/api/chat", json={"question": "test"}).status_code, 503)


class HybridChatTests(unittest.TestCase):
    def test_hosted_needs_consent_and_configuration(self):
        with TestClient(app) as client, patch("server.hosted_answer", new=AsyncMock()) as f, patch("server.hosted_config", return_value=None):
            self.assertEqual(client.post("/api/chat", json={"question": "What is jazz?", "mode": "basic"}).status_code, 400)
            self.assertEqual(client.post("/api/chat", json={"question": "What is jazz?", "mode": "hosted"}).status_code, 403)
            self.assertEqual(client.post("/api/chat", json={"question": "What is jazz?", "mode": "hosted", "hosted_consent": True}).status_code, 503)
            self.assertEqual(client.get("/api/chat/status").json(), {"hosted_configured": False})
            f.assert_not_awaited()

    def test_auto_never_sends_local_history_to_hosted(self):
        local_history = [{"role": "user", "content": "Private local conversation"}]
        hosted_history = [{"role": "user", "content": "Earlier hosted question"}]
        request = {"question": "What is jazz?", "mode": "auto", "hosted_consent": True,
                   "history": local_history, "hosted_history": hosted_history}
        with TestClient(app) as client, patch("server.hosted_config", return_value=("url", "model", "secret")), patch("server.chat_answer", new=AsyncMock(side_effect=ValueError("offline"))) as local, patch("server.hosted_answer", new=AsyncMock(return_value="Hosted answer")) as hosted:
            self.assertEqual(client.get("/api/chat/status").json(), {"hosted_configured": True})
            self.assertEqual(client.post("/api/chat", json=request).json(), {"answer": "Hosted answer", "source": "hosted"})
            self.assertEqual(local.call_args.args[1][0].content, local_history[0]["content"])
            self.assertEqual(hosted.call_args.args[1][0].content, hosted_history[0]["content"])
            hosted.reset_mock()
            request["hosted_consent"] = False
            self.assertEqual(client.post("/api/chat", json=request).status_code, 503)
            hosted.assert_not_awaited()

    def test_local_success_and_hosted_only_routing(self):
        with TestClient(app) as client, patch("server.hosted_config", return_value=("url", "model", "secret")), patch("server.chat_answer", new=AsyncMock(return_value="Local answer")) as local, patch("server.hosted_answer", new=AsyncMock(return_value="Hosted answer")) as hosted:
            request = {"question": "What is jazz?", "mode": "auto", "hosted_consent": True}
            self.assertEqual(client.post("/api/chat", json=request).json(), {"answer": "Local answer", "source": "local"})
            hosted.assert_not_awaited()
            local.reset_mock()
            request["mode"] = "hosted"
            self.assertEqual(client.post("/api/chat", json=request).json(), {"answer": "Hosted answer", "source": "hosted"})
            local.assert_not_awaited()
