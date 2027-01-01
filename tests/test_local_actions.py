import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from local_actions import parse_action
from local_chat import chat_answer, request_body, MODEL, INSTRUCT_MODEL, IncompleteAnswer


def response(args, name="propose_app_action", **extras):
    return {"message": {"content": "I already did it", "tool_calls": [
        {"function": {"name": name, "arguments": args}}
    ]}, "done_reason": "stop"} | extras


class ActionTests(unittest.IsolatedAsyncioTestCase):
    def test_only_explicit_instruct_route_gets_tools(self):
        self.assertNotIn("tools", request_body(MODEL, "hi", [], True))
        self.assertNotIn("tools", request_body(INSTRUCT_MODEL, "hi", []))
        self.assertEqual(request_body(INSTRUCT_MODEL, "hi", [], True)["tools"][0]["function"]["name"],
                         "propose_app_action")

    def test_validated_action_pairs(self):
        for kind, value in [("navigate", "saved"), ("recommend", "tv"),
                            ("set_mood", "Happy"), ("select", "2")]:
            args = {"kind": kind, "value": value}
            self.assertEqual(parse_action(response(args)), args)
        self.assertIsNone(parse_action({"message": {"content": "Answer"}}))

    def test_invalid_call_never_parsed(self):
        invalid = [
            response({"kind": "navigate", "value": "camera"}),
            response({"kind": "navigate", "value": "Happy"}),
            response({"kind": "select", "value": 2}),
            response({"kind": "set_mood", "value": "Uncertain"}),
            response({"kind": "navigate", "value": "saved", "extra": "anything"}),
            response({"kind": "navigate", "value": "saved"}, name="shell"),
            response({"kind": "navigate", "value": "saved"}, done_reason="length"),
        ]
        multi = response({"kind": "navigate", "value": "saved"})
        multi["message"]["tool_calls"] *= 2
        for data in invalid + [multi]:
            with self.assertRaises(ValueError):
                parse_action(data)

    async def test_model_claims_not_returned_as_action_result(self):
        client, manager = AsyncMock(), AsyncMock()
        manager.__aenter__.return_value = client
        result = MagicMock()
        result.json.return_value = response({"kind": "navigate", "value": "saved"})
        client.post.return_value = result
        with patch.dict("os.environ", {"LOCAL_CHAT_MODEL": INSTRUCT_MODEL}), patch(
            "local_chat.httpx.AsyncClient", return_value=manager
        ):
            proposed = await chat_answer("Take me to my collection", [], True)
            self.assertEqual(proposed.action, {"kind": "navigate", "value": "saved"})
            self.assertNotIn("already did", proposed.answer)
            with self.assertRaises(IncompleteAnswer):
                await chat_answer("General question", [])
