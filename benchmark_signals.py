"""Time local models on fixed phrases and an optional local mono PCM WAV clip."""
import argparse
from pathlib import Path
from statistics import median
from time import perf_counter
import wave

from local_signals import text_signal, voice_signal


def measure(name, run, repetitions):
    times = []
    for _ in range(repetitions + 1):
        start = perf_counter()
        result = run()
        if result["status"] not in ("ok", "uncertain"):
            print(f"{name}: {result['status']}. Check model installation or input.")
            return False
        times.append((perf_counter() - start) * 1000)
    print(f"{name}: first {times[0]:.1f} ms, warm median {median(times[1:]):.1f} ms "
          f"({repetitions} runs). Last estimate: {result['label']}")
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wav", type=Path, help="Optional, consented mono 16-bit PCM clip, 1-8 seconds")
    parser.add_argument("--runs",type=int,default=5)
    args = parser.parse_args()
    if not 1 <= args.runs <= 30:
        parser.error("Choose 1 to 30 warm runs.")
    ok = measure("English text",lambda:text_signal("I had a rough day"),args.runs)
    if args.wav:
        try:
            with wave.open(str(args.wav),"rb") as f:
                rate = f.getframerate()
                if (f.getnchannels()!=1 or f.getsampwidth()!=2 or not 8000 <= rate <= 192000
                        or not rate <= f.getnframes() <= 8*rate):
                    parser.error("Use a 1–8 second 16-bit mono PCM WAV.")
                pcm = f.readframes(f.getnframes())
        except (wave.Error,OSError,EOFError):
            parser.error("Unable to read WAV.")
        ok = measure("Voice",lambda:voice_signal(pcm,rate),args.runs) and ok
    print("Local inference timings only. This is not an accuracy measurement.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
