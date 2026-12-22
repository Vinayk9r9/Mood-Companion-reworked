import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from hosted_chat import hosted_answer, hosted_config
from server import ChatTurn


class HostedChatTests(unittest.IsolatedAsyncioTestCase):
    async def test_server_config_and_hosted_text_only_request(self):
        settings = {"HOSTED_CHAT_URL": "https://service.example/v1/chat/completions",
                    "HOSTED_CHAT_MODEL": "configured-model", "HOSTED_CHAT_TOKEN": "test-token"}
        client = AsyncMock()
        response = MagicMock()
        response.json.return_value = {"choices": [{"message": {"content": "Jazz is a music genre."}}]}
        client.post.return_value = response
        manager = AsyncMock()
        manager.__aenter__.return_value = client
        with patch.dict("os.environ", settings), patch("hosted_chat.httpx.AsyncClient", return_value=manager) as factory:
            result = await hosted_answer("What is jazz?", [ChatTurn(role="user", content="Earlier") for _ in range(9)])
        self.assertEqual(result, "Jazz is a music genre.")
        self.assertFalse(factory.call_args.kwargs["trust_env"])
        self.assertFalse(factory.call_args.kwargs["follow_redirects"])
        self.assertEqual(client.post.call_args.args[0], settings["HOSTED_CHAT_URL"])
        self.assertEqual(client.post.call_args.kwargs["headers"]["Authorization"], "Bearer test-token")
        body = client.post.call_args.kwargs["json"]
        self.assertEqual(body["model"], settings["HOSTED_CHAT_MODEL"])
        self.assertEqual(len(body["messages"]), 6)
        self.assertEqual(body["max_tokens"], 128)
        for key in ("tools", "region", "camera", "microphone", "journal", "token"):
            self.assertNotIn(key, body)

    def test_unconfigured_or_non_https_rejected(self):
        with patch.dict("os.environ", {"HOSTED_CHAT_TOKEN": "", "HOSTED_CHAT_MODEL": "x", "HOSTED_CHAT_URL": "https://service.example/v1/chat/completions"}):
            self.assertIsNone(hosted_config())
        for url in ("http://service.example/x", "https://127.0.0.1/x", "https://localhost./x", "https://foo.local/x", "https://user:password@service.example/x", "https://service.example/x?token=secret"):
            with patch.dict("os.environ", {"HOSTED_CHAT_URL": url, "HOSTED_CHAT_TOKEN": "test", "HOSTED_CHAT_MODEL": "test"}):
                self.assertIsNone(hosted_config())
