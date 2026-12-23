import unittest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi.testclient import TestClient
from server import app, ChatTurn
from local_chat import chat_answer, URL, MODEL, LEGACY_MODEL, ChatResult, final_text, IncompleteAnswer


class ChatTests(unittest.IsolatedAsyncioTestCase):
    async def test_read_only_loopback_model_and_bounded_history(self):
        client = AsyncMock()
        response = MagicMock()
        response.status_code = 200
        response.json.return_value = {"message": {"content": "Jazz is a music genre."}, "load_duration": 12000000}
        client.post.return_value = response
        manager = AsyncMock()
        manager.__aenter__.return_value = client
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": MODEL}), patch("local_chat.httpx.AsyncClient", return_value=manager) as factory:
            answer = await chat_answer("What is jazz?", [ChatTurn(role="user", content="Earlier") for _ in range(9)])
        self.assertEqual(answer.answer, "Jazz is a music genre.")
        self.assertEqual(answer.model, MODEL)
        self.assertEqual(answer.timing, {"load_ms": 12})
        self.assertFalse(factory.call_args.kwargs["trust_env"])
        self.assertEqual(client.post.call_args.args[0], URL)
        body = client.post.call_args.kwargs["json"]
        self.assertEqual(body["model"], MODEL)
        self.assertFalse(body["stream"])
        self.assertNotIn("think", body)
        self.assertEqual(len(body["messages"]), 6)
        self.assertNotIn("tools", body)
        self.assertEqual(body["messages"][-1]["content"], "What is jazz?")
        self.assertEqual(body["options"]["num_predict"], 160)
        self.assertEqual(body["keep_alive"], "15m")

    async def test_missing_compact_model_does_not_run_legacy(self):
        import httpx
        client = AsyncMock()
        request = httpx.Request("POST", URL)
        missing = httpx.Response(404, request=request)
        client.post.return_value = missing
        manager = AsyncMock()
        manager.__aenter__.return_value = client
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": LEGACY_MODEL}), patch("local_chat.httpx.AsyncClient", return_value=manager):
            with self.assertRaises(httpx.HTTPStatusError):
                await chat_answer("Hello", [])
        self.assertEqual(client.post.await_count, 1)
        self.assertEqual(client.post.call_args.kwargs["json"]["model"], MODEL)

    async def test_no_fallback_on_timeout_or_unapproved_model(self):
        manager = AsyncMock()
        client = AsyncMock()
        manager.__aenter__.return_value = client
        client.post.side_effect = TimeoutError()
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": MODEL}), patch("local_chat.httpx.AsyncClient", return_value=manager):
            with self.assertRaises(TimeoutError):
                await chat_answer("Hello", [])
        self.assertEqual(client.post.await_count, 1)
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": "unapproved"}), patch("local_chat.httpx.AsyncClient") as factory:
            with self.assertRaises(ValueError):
                await chat_answer("Hello", [])
            factory.assert_not_called()


class FinalAnswerTests(unittest.TestCase):
    def test_leaked_markers_are_removed(self):
        for raw in ("<think>placeholder</think> Hello!", "placeholder</think> Hello!", "Hello!"):
            self.assertEqual(final_text({"message": {"content": raw}, "done_reason": "stop"}), "Hello!")
        self.assertEqual(final_text({"message": {"thinking": "placeholder", "content": "Answer"}}), "Answer")

    def test_no_partial_sentence_salvage_or_unmarked_deliberation(self):
        for text, reason in (
            ("A complete sentence. It also", "length"),
            ("Okay, the user wants an answer. I need to respond.", "length"),
            ("Okay, the user wants an answer. I need to respond.", "stop"),
            ("Let me check the conversation history.", "stop"),
        ):
            with self.assertRaises(IncompleteAnswer):
                final_text({"message": {"content": text}, "done_reason": reason})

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
        with TestClient(app) as client, patch("server.chat_answer", new=AsyncMock(return_value=ChatResult("Answer", MODEL, {}))) as mock:
            result = client.post("/api/chat", json={"question": "What is jazz?"})
            self.assertEqual(result.json()["answer"], "Answer")
            self.assertEqual(result.json()["source"], "local")
            self.assertEqual(result.json()["model"], MODEL)
            self.assertGreaterEqual(result.json()["elapsed_ms"], 0)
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
            result = client.post("/api/chat", json=request).json()
            self.assertEqual((result["answer"], result["source"]), ("Hosted answer", "hosted"))
            self.assertEqual(local.call_args.args[1][0].content, local_history[0]["content"])
            self.assertEqual(hosted.call_args.args[1][0].content, hosted_history[0]["content"])
            hosted.reset_mock()
            request["hosted_consent"] = False
            self.assertEqual(client.post("/api/chat", json=request).status_code, 503)
            hosted.assert_not_awaited()

    def test_local_success_and_hosted_only_routing(self):
        with TestClient(app) as client, patch("server.hosted_config", return_value=("url", "model", "secret")), patch("server.chat_answer", new=AsyncMock(return_value=ChatResult("Local answer", MODEL, {}))) as local, patch("server.hosted_answer", new=AsyncMock(return_value="Hosted answer")) as hosted:
            request = {"question": "What is jazz?", "mode": "auto", "hosted_consent": True}
            result = client.post("/api/chat", json=request).json()
            self.assertEqual((result["answer"], result["source"]), ("Local answer", "local"))
            hosted.assert_not_awaited()
            local.reset_mock()
            request["mode"] = "hosted"
            result = client.post("/api/chat", json=request).json()
            self.assertEqual((result["answer"], result["source"]), ("Hosted answer", "hosted"))
            local.assert_not_awaited()


class PreparationTests(unittest.IsolatedAsyncioTestCase):
    async def test_chat_warmup_is_fixed_loopback_and_sends_no_history(self):
        from local_chat import warm_chat, WARM_URL
        manager, client = AsyncMock(), AsyncMock()
        manager.__aenter__.return_value = client
        response = MagicMock()
        response.json.return_value = {"done": True, "load_duration": 250000000}
        client.post.return_value = response
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": MODEL}), patch("local_chat.httpx.AsyncClient", return_value=manager) as factory:
            result = await warm_chat()
        self.assertEqual(result, {"model": MODEL, "timing": {"load_ms": 250}})
        self.assertEqual(client.post.call_args.args[0], WARM_URL)
        self.assertEqual(client.post.call_args.kwargs["json"], {
            "model": MODEL, "prompt": "", "stream": False,
            "options": {"num_ctx": 2048}, "keep_alive": "15m"})
        self.assertFalse(factory.call_args.kwargs["trust_env"])

    async def test_disconnected_request_cancels_upstream(self):
        import asyncio
        from fastapi import HTTPException
        from server import while_connected
        cancelled = asyncio.Event()
        async def remote():
            try:
                await asyncio.sleep(10)
            finally:
                cancelled.set()
        request = MagicMock()
        request.is_disconnected = AsyncMock(return_value=True)
        with self.assertRaises(HTTPException) as failure:
            await asyncio.wait_for(while_connected(request, remote()), 2)
        self.assertEqual(failure.exception.status_code, 499)
        self.assertTrue(cancelled.is_set())

    def test_prepare_route_never_contacts_hosted(self):
        with TestClient(app) as client, patch("server.warm_chat", new=AsyncMock(return_value={"model": MODEL, "timing": {}})) as warm, patch("server.hosted_answer", new=AsyncMock()) as hosted:
            result = client.post("/api/chat/prepare")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["model"], MODEL)
            self.assertGreaterEqual(result.json()["elapsed_ms"], 0)
            warm.assert_awaited_once()
            hosted.assert_not_awaited()
        with TestClient(app) as client, patch("server.warm_chat", new=AsyncMock(side_effect=TimeoutError())):
            self.assertEqual(client.post("/api/chat/prepare").status_code, 503)
