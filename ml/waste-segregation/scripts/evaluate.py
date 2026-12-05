"""Evaluate zero-shot vs head vs ensemble on the test split, per source.

Reports (artifacts/eval_report.{json,md}):
  * per-material AP / precision / recall / F1 and macro averages
  * top-1 material accuracy on single-label images
  * validity-gate accuracy (waste vs not-waste) and recall on real street scenes
  * stream-level (wet/dry/special-care) F1

Usage: python scripts/evaluate.py [--artifacts artifacts]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.metrics import f1_score

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.train_head import load_xy  # noqa: E402
from waste_cv import taxonomy as T  # noqa: E402
from waste_cv.metrics import per_label_report, top1_accuracy  # noqa: E402
from waste_cv.pipeline import MODES, WastePredictor  # noqa: E402


def to_streams(M: np.ndarray) -> np.ndarray:
    S = np.zeros((len(M), len(T.STREAMS)), np.float32)
    for j, m in enumerate(T.MATERIALS):
        k = T.STREAMS.index(T.MATERIAL_TO_STREAM[m])
        S[:, k] = 1 - (1 - S[:, k]) * (1 - M[:, j])
    return S


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--artifacts", default=str(ROOT / "artifacts"))
    args = ap.parse_args()
    art = Path(args.artifacts)

    pred = WastePredictor.load(art)
    records, X, Y, W = load_xy(pred.embedder.model_name)
    holdout = set(pred.head.meta.get("holdout", [])) if pred.head else set()
    src = np.array([r["source"] for r in records])
    split = np.array([r["split"] for r in records])
    known = np.array([r["materials_known"] for r in records])

    # test sets: in-domain test split per source; held-out sources are evaluated in full
    sets = {}
    for s in sorted(set(src)):
        mask = (src == s) & ((split == "test") | (s in holdout))
        if mask.any():
            sets[f"{s}{' (held out, cross-domain)' if s in holdout else ''}"] = mask
    labelled_waste = known & (W == 1) & ~np.isin(src, list(holdout))
    sets["ALL in-domain labelled waste (test)"] = labelled_waste & (split == "test")

    report = {"model_version": pred.version, "holdout": sorted(holdout), "sets": {}}
    for name, mask in sets.items():
        entry = {"n": int(mask.sum())}
        for mode in MODES:
            if mode != "zeroshot" and pred.head is None:
                continue
            pred.mode = mode
            P = pred.material_scores(X[mask])
            ws = pred.waste_scores(X[mask])
            gate = ws >= pred.calib.get("waste_threshold", 0.5)
            e = {"gate_accuracy": round(float((gate == (W[mask] == 1)).mean()), 4)}
            if known[mask].all() and W[mask].any():
                Yw = Y[mask]
                e["top1_material_acc"] = top1_accuracy(P, Yw)
                e.update(per_label_report(P, Yw, pred.thresholds(), T.MATERIALS))
                # same rule as the pipeline: a stream is present if any of its materials passes its threshold
                S_true, S_pred = to_streams(Yw), to_streams((P >= pred.thresholds()).astype(np.float32))
                e["stream_F1"] = {s: round(float(f1_score(S_true[:, k], S_pred[:, k] >= 0.5, zero_division=0)), 4)
                                  for k, s in enumerate(T.STREAMS) if S_true[:, k].sum() > 0}
            entry[mode] = e
        report["sets"][name] = entry
    pred.mode = "ensemble" if pred.head else "zeroshot"

    (art / "eval_report.json").write_text(json.dumps(report, indent=2))
    (art / "eval_report.md").write_text(to_markdown(report))
    print(to_markdown(report))


def to_markdown(rep: dict) -> str:
    L = [f"# Evaluation report\n\nModel: `{rep['model_version']}`  \nHeld-out sources: {rep['holdout'] or 'none'}\n"]
    L.append("| Test set | n | mode | gate acc | top-1 material | macro AP | macro F1 |")
    L.append("|---|---|---|---|---|---|---|")
    for name, e in rep["sets"].items():
        for mode in MODES:
            if mode in e:
                m = e[mode]
                L.append(f"| {name} | {e['n']} | {mode} | {m['gate_accuracy']:.3f} | "
                         f"{m.get('top1_material_acc', '-')} | {m.get('macro', {}).get('AP', '-')} | {m.get('macro', {}).get('F1', '-')} |")
    for name, e in rep["sets"].items():
        best = e.get("ensemble") or e.get("zeroshot")
        if best and best.get("per_label"):
            L.append(f"\n## {name} - per material ({'ensemble' if 'ensemble' in e else 'zeroshot'})\n")
            L.append("| material | support | AP | precision | recall | F1 |\n|---|---|---|---|---|---|")
            for m, r in best["per_label"].items():
                if r.get("support"):
                    L.append(f"| {m} | {r['support']} | {r['AP']} | {r['precision']} | {r['recall']} | {r['F1']} |")
            if best.get("stream_F1"):
                L.append("\nStream F1: " + ", ".join(f"{k} {v}" for k, v in best["stream_F1"].items()))
    return "\n".join(L) + "\n"


if __name__ == "__main__":
    main()
