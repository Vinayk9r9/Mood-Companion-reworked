"""Measure local Q&A and optional Kokoro with fixed, non-personal prompts."""
import argparse
import statistics
import time
import httpx

QUESTIONS = ("Why is the sky blue?", "What is jazz?", "How does a solar panel work?")
SPEECH = (
    "Here are a few options for tonight. Which one would you like to explore?",
    "Jazz uses improvisation and rhythm. You can try a relaxed playlist or discover a new artist.",
    "A solar panel converts sunlight into electricity. Its output depends on sunlight, temperature and the panel's efficiency.",
)
URL = "http://127.0.0.1:8000/api/chat"
TTS_URL = "http://127.0.0.1:8000/api/tts"


def milliseconds(start):
    return round((time.perf_counter() - start) * 1000)


def benchmark_chat(client):
    times = []
    for question in QUESTIONS:
        start = time.perf_counter()
        response = client.post(URL, json={"question": question, "mode": "local"})
        response.raise_for_status()
        data = response.json()
        elapsed = milliseconds(start)
        times.append(elapsed)
        print(f"{data.get('model', 'local')} | {elapsed} ms | {data.get('timing', {})}")
        print(data["answer"])
    print(f"Chat median: {statistics.median(times):.0f} ms (includes backend/HTTP; excludes voice)")


def benchmark_tts(client, settings):
    first_times, factors = [], []
    for text in SPEECH:
        start = time.perf_counter()
        first_ms, size = None, 0
        with client.stream("POST", TTS_URL, json={**settings, "text": text}) as response:
            response.raise_for_status()
            if response.headers.get("X-PCM-Sample-Rate") != "24000":
                raise ValueError("Unexpected PCM sample rate")
            for chunk in response.iter_bytes():
                if chunk:
                    if first_ms is None:
                        first_ms = milliseconds(start)
                    size += len(chunk)
        elapsed = milliseconds(start)
        if not size or size % 2 or first_ms is None:
            raise ValueError("Invalid speech stream")
        seconds = size / 48000
        factor = elapsed / (1000 * seconds)
        first_times.append(first_ms)
        factors.append(factor)
        print(f"Kokoro | first PCM {first_ms} ms | total {elapsed} ms | audio {seconds:.2f} s | real-time factor {factor:.2f}")
    print(f"Kokoro median first PCM: {statistics.median(first_times):.0f} ms, real-time factor: {statistics.median(factors):.2f}")
    print("A real-time factor below 1 means audio was generated faster than its duration. Browser buffering and audio output are excluded.")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--engine", choices=("chat", "tts", "both"), default="chat")
    cli.add_argument("--prepare", action="store_true", help="Explicitly warm each selected installed model before measuring")
    cli.add_argument("--voice", default="af_heart", choices=("af_heart", "af_sarah", "am_michael", "bf_emma", "bm_george"))
    cli.add_argument("--speed", default=1.0, type=float)
    args = cli.parse_args()
    if not 0.7 <= args.speed <= 1.3:
        cli.error("speed must be 0.7–1.3")
    settings = {"voice": args.voice, "speed": args.speed}
    failed = False
    with httpx.Client(timeout=100, trust_env=False, follow_redirects=False) as client:
        for engine, url in (("chat", URL), ("tts", TTS_URL)):
            if args.engine not in (engine, "both"):
                continue
            try:
                if args.prepare:
                    result = client.post(url + "/prepare", json=settings if engine == "tts" else None)
                    result.raise_for_status()
                    print(f"{engine} preparation: {result.json()['elapsed_ms']} ms")
                if engine == "chat":
                    benchmark_chat(client)
                else:
                    benchmark_tts(client, settings)
            except (httpx.HTTPError, ValueError, KeyError) as exc:
                print(engine, "benchmark unavailable:", str(exc)[:200])
                failed = True
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
