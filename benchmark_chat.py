"""Measure local Mood Companion Q&A latency with fixed, non-personal prompts."""
import statistics
import time
import httpx

QUESTIONS = ("Why is the sky blue?", "What is jazz?", "How does a solar panel work?")
URL = "http://127.0.0.1:8000/api/chat"


def main():
    times = []
    with httpx.Client(timeout=85, trust_env=False, follow_redirects=False) as client:
        for question in QUESTIONS:
            start = time.perf_counter()
            response = client.post(URL, json={"question": question, "mode": "local"})
            if not response.is_success:
                print("Request failed:", response.status_code, response.text[:200])
                return 1
            data = response.json()
            elapsed = round((time.perf_counter() - start) * 1000)
            times.append(elapsed)
            print(f"{data.get('model', 'local')} | {elapsed} ms | {data.get('timing', {})}")
            print(data["answer"])
    print(f"Median: {statistics.median(times):.0f} ms (includes backend and HTTP; excludes voice)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
