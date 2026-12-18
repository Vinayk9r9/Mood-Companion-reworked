"""Compare optional expression engines on consented/labeled local image folders.

Use labels Angry, Disgusted, Fearful, Happy, Neutral, Sad, Surprised.
No images or individual predictions are saved or uploaded.
"""
import argparse
from pathlib import Path
from statistics import median

import cv2
from vision import labels, predict


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path, help="Directory of expression-labeled image folders")
    parser.add_argument("--limit", type=int, default=30, help="Maximum images per class")
    args = parser.parse_args()
    if args.limit < 1 or not args.dataset.is_dir():
        parser.error("Use an existing dataset directory and a positive limit.")
    engines = ("mobilefacenet", "emotiefflib")
    total = {engine: 0 for engine in engines}
    timings = {engine: [] for engine in engines}
    seen = 0
    detected = 0
    print("Class          Samples   Valid face   Mobile correct   EfficientNet correct")
    for label in labels:
        paths = sorted(p for p in (args.dataset / label).glob("*")
                       if p.suffix.lower() in (".jpg", ".jpeg", ".png"))[:args.limit]
        correct = dict.fromkeys(engines, 0)
        valid = 0
        for path in paths:
            frame = cv2.imread(str(path))
            if frame is None:
                continue
            if max(frame.shape[:2]) > 1024:
                scale = 1024 / max(frame.shape[:2])
                frame = cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
            result = predict(frame, compare=True)
            if result.get("comparison_error"):
                raise SystemExit(result["comparison_error"])
            if "comparison" not in result:
                continue
            valid += 1
            for engine in engines:
                output = result["comparison"][engine]
                correct[engine] += max(output["scores"], key=output["scores"].get) == label
                timings[engine].append(output["ms"])
        seen += len(paths)
        detected += valid
        for engine in engines:
            total[engine] += correct[engine]
        print(f"{label:12s} {len(paths):7d} {valid:12d} {correct[engines[0]]:16d} {correct[engines[1]]:21d}")
    if not seen:
        raise SystemExit("No images found. Use the seven named class folders.")
    if not detected:
        raise SystemExit("No valid single-face images. Check dataset and detector coverage.")
    print(f"Valid face coverage: {detected}/{seen}")
    for engine in engines:
        print(f"{engine}: top-1 accuracy on valid faces {total[engine]/detected:.1%}; "
              f"end-to-end {total[engine]/seen:.1%}; median inference {median(timings[engine]):.1f} ms")
    print("Scores describe expression labels only, not actual internal emotions.")


if __name__ == "__main__":
    main()
