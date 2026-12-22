"""Server-configured hosted text Q&A. No client-supplied URLs or credentials."""
import ipaddress
import os
from urllib.parse import urlsplit

import httpx

from local_chat import SYSTEM, final_text


def hosted_config():
    url = os.getenv("HOSTED_CHAT_URL", "").strip()
    model = os.getenv("HOSTED_CHAT_MODEL", "").strip()
    token = os.getenv("HOSTED_CHAT_TOKEN", "").strip()
    if not all((url, model, token)):
        return None
    try:
        parsed = urlsplit(url)
        host = parsed.hostname.rstrip(".") if parsed.hostname else None
        if (parsed.scheme != "https" or not host or parsed.username or parsed.password
                or parsed.query or parsed.fragment or "." not in host
                or host.endswith((".local", ".localhost", ".internal", ".lan", ".home"))
                or parsed.port not in (None, 443)):
            return None
        try:
            # Require an operator-provided DNS name rather than an IP address.
            ipaddress.ip_address(host)
            return None
        except ValueError:
            pass
    except ValueError:
        return None
    return url, model, token


async def hosted_answer(question, history):
    config = hosted_config()
    if config is None:
        raise ValueError("Hosted Q&A not configured")
    url, model, token = config
    messages = [{"role": "system", "content": SYSTEM}]
    messages.extend({"role": turn.role, "content": turn.content[:350]} for turn in history[-4:])
    messages.append({"role": "user", "content": question})
    body = {"model": model, "messages": messages, "stream": False,
            "max_tokens": 128, "temperature": 0.3}
    # Only server configuration controls the destination. No redirects or
    # system proxy, tools, user identifiers, journal, raw camera or mic data.
    async with httpx.AsyncClient(timeout=25, trust_env=False, follow_redirects=False) as client:
        result = await client.post(url, json=body, headers={"Authorization": "Bearer " + token})
        result.raise_for_status()
        data = result.json()
        choices = data.get("choices", []) if isinstance(data, dict) else []
        if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
            raise ValueError("Invalid hosted response")
        message = choices[0].get("message")
        output = message.get("content") if isinstance(message, dict) else None
        if not isinstance(output, str) or not output.strip():
            raise ValueError("No hosted model answer")
        return final_text({"message": {"content": output}, "done_reason": choices[0].get("finish_reason")})
