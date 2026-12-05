"""Calibration and evaluation helpers (numpy + scikit-learn)."""
from __future__ import annotations

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, f1_score, precision_score, recall_score


def platt_fit(logits: np.ndarray, y: np.ndarray) -> tuple[float, float] | None:
    """Fit P(y=1) = sigmoid(a*logit + b). None if the label has no positives/negatives."""
    if y.min() == y.max():
        return None
    lr = LogisticRegression(C=10.0, class_weight="balanced").fit(logits.reshape(-1, 1), y)
    return float(lr.coef_[0, 0]), float(lr.intercept_[0])


def best_f1_threshold(p: np.ndarray, y: np.ndarray, default: float = 0.5) -> float:
    if y.sum() == 0:
        return default
    grid = np.linspace(0.05, 0.95, 91)
    f1s = [f1_score(y, p >= t, zero_division=0) for t in grid]
    return float(grid[int(np.argmax(f1s))])


def per_label_report(P: np.ndarray, Y: np.ndarray, th: np.ndarray, names: list[str]) -> dict:
    """Multi-label metrics; labels with no positives in Y are reported as n/a."""
    rows = {}
    for j, n in enumerate(names):
        y, p = Y[:, j], P[:, j]
        if y.sum() == 0:
            rows[n] = {"support": 0}
            continue
        pred = p >= th[j]
        rows[n] = {
            "support": int(y.sum()),
            "AP": round(float(average_precision_score(y, p)), 4),
            "precision": round(float(precision_score(y, pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y, pred, zero_division=0)), 4),
            "F1": round(float(f1_score(y, pred, zero_division=0)), 4),
        }
    scored = [r for r in rows.values() if r.get("support")]
    summary = {k: round(float(np.mean([r[k] for r in scored])), 4) for k in ("AP", "precision", "recall", "F1")} if scored else {}
    return {"per_label": rows, "macro": summary}


def top1_accuracy(P: np.ndarray, Y: np.ndarray) -> float | None:
    """For single-label images: is the highest-scoring material the labelled one?"""
    mask = Y.sum(axis=1) == 1
    if not mask.any():
        return None
    return round(float((P[mask].argmax(axis=1) == Y[mask].argmax(axis=1)).mean()), 4)
