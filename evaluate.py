"""Evaluate on a local, consented test directory with one subfolder per expression."""

import sys, json
from vision import labels, Path, np, cv2, predict


def evaluate(root):
    matrix = np.zeros((7, 8), int)
    times = []
    for y, name in enumerate(labels):
        for file in (root / name).glob("*"):
            if file.suffix.lower() not in (".png", ".jpg", ".jpeg"):
                continue
            image = cv2.imread(str(file))
            if image is None:
                raise ValueError(file)
            result = predict(image)
            scores = result.get("scores", {})
            col = 7
            if scores:
                times.append(result["ms"])
                first, second = sorted(scores, key=scores.get, reverse=True)[:2]
                if scores[first] >= 0.55 and scores[first] - scores[second] > 0.15:
                    col = labels.index(first)
            matrix[y, col] += 1
    if not matrix.sum():
        raise SystemExit("No labelled images found. See docs/REPORT.md.")
    tp = matrix.diagonal()
    precision = tp / np.maximum(1, matrix.sum(0)[:7])
    recall = tp / np.maximum(1, matrix.sum(1))
    f1 = 2 * precision * recall / np.maximum(precision + recall, 1e-10)
    print(
        json.dumps(
            dict(
                labels=labels,
                columns=labels + ["Abstain"],
                confusion=matrix.tolist(),
                accuracy=tp.sum() / matrix.sum(),
                precision=precision.tolist(),
                recall=recall.tolist(),
                f1=f1.tolist(),
                macro_f1=f1.mean(),
                median_ms=float(np.median(times)) if times else None,
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    evaluate(Path(sys.argv[1]))
