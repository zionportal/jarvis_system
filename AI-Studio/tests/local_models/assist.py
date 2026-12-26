"""Offline developer experiment. No app imports, live data, or action execution."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile

import numpy as np

HERE = Path(__file__).resolve().parent
CACHE = Path(os.environ["LOCALAPPDATA"]) / "AI-Studio" / "local-models"
SPLITS = ("train", "development", "evaluation")


def cases(model):
    path = HERE / ("suite_cases.json" if model == "bge" else "command_cases.json")
    raw = json.loads(path.read_text(encoding="utf-8"))
    labels = list(raw["train"])
    examples, expected, ends = [], [], [0]
    for part in SPLITS:
        if set(raw[part]) != set(labels):
            raise ValueError("Inconsistent labels")
        for i, label in enumerate(labels):
            rows = raw[part][label]
            if not rows or any(not text.strip() or len(text) > 180 for text in rows):
                raise ValueError("Use small, nonempty synthetic samples")
            examples.extend(rows)
            expected.extend([i] * len(rows))
        ends.append(len(examples))
    keys = {re.sub(r"[^a-z0-9]+", " ", s.lower()).strip() for s in examples}
    if len(keys) != len(examples):
        raise ValueError("Duplicate example across fixtures")
    revision = hashlib.sha256(json.dumps(raw["train"]).encode()).hexdigest()[:16]
    return labels, examples, np.asarray(expected), ends, CACHE / f"{model}-{revision}.npz"


def features(model, home, samples):
    if model == "words":
        return np.empty((len(samples), 0))
    if home is None:
        raise ValueError("Set DOT_OS to the trusted local DOT/OS directory")
    if model == "qwen":
        import qwen_features
        return qwen_features.encode(Path(home), samples)
    sys.path.insert(0, str(Path(home).resolve(strict=True) / "local_embeddings"))
    import bge
    return np.vstack([
        bge.encode([bge.PREFIX + s for s in samples[n:n+100]])
        for n in range(0, len(samples), 100)
    ])


def words(s):
    return re.findall(r"[a-z]+", s.lower())


def augment(vec, samples, vocab):
    if not vocab:
        return vec
    # Short command verbs complement the contextual features, especially Save and Cancel.
    counts = np.array([[float(w in tokens) for w in vocab] for tokens in map(words, samples)])
    counts /= np.maximum(1, np.linalg.norm(counts, axis=1, keepdims=True))
    return np.column_stack((vec, counts))


def fit(x, targets):
    """Multiclass linear readout with a regularized least-squares fit on frozen vectors."""
    x = x.astype(np.float64)
    x_mean = x.mean(0)
    y_mean = targets.mean(0)
    dx = x - x_mean
    coeff = np.linalg.solve(dx @ dx.T + 0.10 * np.eye(len(dx)), targets - y_mean)
    weights = dx.T @ coeff
    return weights, y_mean - x_mean @ weights


def accuracy(scores, expected):
    order = np.argsort(-scores, axis=1)
    return dict(first=int((order[:, 0] == expected).sum()),
                top_two=int((order[:, :2] == expected[:, None]).any(axis=1).sum()),
                total=len(expected))


def train(model, home):
    labels, texts, expected, ends, dest = cases(model)
    n = ends[1]
    vocab = [] if model == "bge" else sorted({w for line in texts[:n] for w in words(line)})
    encoded = features(model, home, texts)
    x = augment(encoded, texts, vocab)
    y = np.eye(len(labels))[expected[:n]]
    weights, bias = fit(x[:n], y)
    baseline = x[:n].T @ (y / y.sum(axis=0))
    if not np.isfinite(weights).all() or not np.isfinite(bias).all():
        raise ValueError("Invalid weights")
    report = {"model": model, "training_examples": n}
    for name, start, stop in zip(SPLITS[1:], ends[1:-1], ends[2:]):
        block = x[start:stop]
        truth = expected[start:stop]
        report[name] = dict(mean=accuracy(block @ baseline, truth),
                            fitted=accuracy(block @ weights + bias, truth))
    CACHE.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=CACHE, suffix=".npz", delete=False) as fh:
            temporary = Path(fh.name)
            np.savez_compressed(fh, weights=weights, bias=bias, labels=labels, vocab=vocab)
        temporary.replace(dest)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return report


def suggest(model, home, text):
    labels, _, _, _, dest = cases(model)
    if not text.strip() or len(text) > 180:
        raise ValueError("Expected one short, non-private example")
    with np.load(dest, allow_pickle=False) as data:
        if labels != data["labels"].tolist():
            raise ValueError("Mismatched labels")
        vocab = data["vocab"].tolist()
        if vocab and not set(vocab).intersection(words(text)):
            return {"review_only": []}
        x = augment(features(model, home, [text]), [text], vocab)
        scores = (x @ data["weights"] + data["bias"])[0]
        if not np.isfinite(scores).all():
            raise ValueError("Invalid scores")
        order = np.argsort(-scores)
        if model == "bge":
            return {"review_only": [labels[i] for i in order[:2]]}
        # Never suggest a runner-up command. Explicit review is still necessary.
        return {"review_only": [labels[order[0]]] if scores[order[0]] > 0 else []}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["train", "suggest"])
    parser.add_argument("model", choices=["bge", "qwen", "words"])
    args = parser.parse_args()
    root = os.environ.get("DOT_OS")
    if args.action == "train":
        output = train(args.model, root)
    else:
        output = suggest(args.model, root, sys.stdin.readline(182).strip())
    print(json.dumps(output))
