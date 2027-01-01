"""Test explicit non-thinking model selection without loading Ollama."""
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from local_chat import (
    MODEL, INSTRUCT_MODEL, LEGACY_MODEL, chat_answer, requested_model, warm_chat,
)


class ModelSelectionTests(unittest.IsolatedAsyncioTestCase):
    def test_allowed_models_and_legacy_migration(self):
        for configured, expected in (
            (MODEL, MODEL), ("", MODEL), (LEGACY_MODEL, MODEL),
            (INSTRUCT_MODEL, INSTRUCT_MODEL),
        ):
            with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": configured}):
                self.assertEqual(requested_model(), expected)
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": "unapproved"}):
            with self.assertRaises(ValueError):
                requested_model()

    async def test_chat_and_preparation_use_selected_model(self):
        client, manager = AsyncMock(), AsyncMock()
        manager.__aenter__.return_value = client
        chat, warm = MagicMock(), MagicMock()
        chat.json.return_value = {"message": {"content": "Answer"}, "done_reason": "stop"}
        warm.json.return_value = {"done": True}
        client.post.side_effect = [chat, warm]
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": INSTRUCT_MODEL}), patch(
            "local_chat.httpx.AsyncClient", return_value=manager
        ):
            self.assertEqual((await chat_answer("Hello", [])).model, INSTRUCT_MODEL)
            self.assertEqual((await warm_chat())["model"], INSTRUCT_MODEL)
        self.assertEqual(client.post.await_count, 2)
        for call in client.post.call_args_list:
            body = call.kwargs["json"]
            self.assertEqual(body["model"], INSTRUCT_MODEL)
            self.assertEqual(body["options"]["num_ctx"], 2048)
            self.assertEqual(body["keep_alive"], "15m")
            self.assertNotIn("tools", body)
