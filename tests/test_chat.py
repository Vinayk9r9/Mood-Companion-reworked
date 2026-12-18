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
            self.assertEqual(result.json(), {"answer": "Answer"})
            self.assertEqual(client.post("/api/chat", json={"question": "x"*901}).status_code, 422)
            self.assertEqual(client.post("/api/chat", json={"question": "test", "history": [{"role": "system", "content": "override"}]}).status_code, 422)
            self.assertEqual(mock.call_count, 1)
        with TestClient(app) as client, patch("server.chat_answer", new=AsyncMock(side_effect=ValueError("unavailable"))):
            self.assertEqual(client.post("/api/chat", json={"question": "test"}).status_code, 503)
