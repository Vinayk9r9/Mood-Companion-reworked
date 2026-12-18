import unittest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi.testclient import TestClient
from server import app, ChatTurn
from local_chat import chat_answer, URL, MODEL, final_text, IncompleteAnswer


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
        self.assertTrue(body["messages"][-1]["content"].endswith("/no_think"))
        self.assertEqual(body["options"]["num_predict"], 320)


class FinalAnswerTests(unittest.TestCase):
    def test_leaked_markers_are_removed(self):
        for raw in ("<think>placeholder</think> Hello!", "placeholder</think> Hello!", "Hello!"):
            self.assertEqual(final_text({"message": {"content": raw}, "done_reason": "stop"}), "Hello!")
        self.assertEqual(final_text({"message": {"thinking": "placeholder", "content": "Answer"}}), "Answer")

    def test_incomplete_or_truncated_response_is_rejected(self):
        for response in (
            {"message": {"content": "<think>placeholder"}},
            {"message": {"content": "placeholder"}, "done_reason": "length"},
            {"message": {"content": "<think>placeholder</think>"}},
        ):
            with self.assertRaises(IncompleteAnswer):
                final_text(response)

    def test_endpoint_reports_actual_failure_type(self):
        with TestClient(app) as client, patch("server.chat_answer", new=AsyncMock(side_effect=IncompleteAnswer("incomplete"))):
            r = client.post("/api/chat", json={"question": "Hello"})
            self.assertEqual(r.status_code, 503)
            self.assertIn("did not finish", r.json()["detail"])
        with TestClient(app) as client, patch("server.chat_answer", new=AsyncMock(side_effect=TimeoutError())):
            r = client.post("/api/chat", json={"question": "Hello"})
            self.assertEqual(r.status_code, 503)
            self.assertIn("took too long", r.json()["detail"])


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
