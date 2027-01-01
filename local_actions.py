"""Local model action proposals — data only; no side effects or execution."""
VALUES = {
    "navigate": ("home", "movies", "music", "activities", "journal", "saved", "fun_mode"),
    "recommend": ("movie", "tv", "music", "activities"),
    "set_mood": ("Happy", "Sad", "Angry", "Fearful", "Surprised", "Disgusted", "Neutral"),
    "select": ("1", "2", "3"),
}

TOOL = {
    "type": "function",
    "function": {
        "name": "propose_app_action",
        "description": (
            "Propose exactly one app action only for a clear current user request. "
            "navigate: home, movies, music, activities, journal, saved, fun_mode. "
            "recommend: movie, tv, music, activities. "
            "set_mood: explicit user's own chosen mood only, never guesses. "
            "select: 1, 2, or 3 for an explicitly requested existing pick number. "
            "Never call for general questions, hypotheticals or quoted requests. "
            "The user must confirm; no action has happened yet."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "kind": {"type": "string", "enum": list(VALUES)},
                "value": {"type": "string", "enum": sorted({v for vs in VALUES.values() for v in vs})},
            },
            "required": ["kind", "value"],
            "additionalProperties": False,
        },
    },
}


def parse_action(data):
    """Validate exactly one tool call, including the kind/value combination."""
    message = data.get("message") if isinstance(data, dict) else None
    if not isinstance(message, dict):
        raise ValueError("Invalid action response")
    calls = message.get("tool_calls")
    if calls is None or calls == []:
        return None
    if data.get("done_reason") == "length" or type(calls) is not list or len(calls) != 1:
        raise ValueError("Invalid or incomplete tool call")
    call = calls[0]
    function = call.get("function") if isinstance(call, dict) else None
    if not isinstance(function, dict) or function.get("name") != "propose_app_action":
        raise ValueError("Unknown tool")
    args = function.get("arguments")
    if type(args) is not dict or set(args) != {"kind", "value"}:
        raise ValueError("Invalid tool arguments")
    kind, value = args["kind"], args["value"]
    if not isinstance(kind, str) or not isinstance(value, str) or value not in VALUES.get(kind, ()):
        raise ValueError("Unsupported action")
    return {"kind": kind, "value": value}
