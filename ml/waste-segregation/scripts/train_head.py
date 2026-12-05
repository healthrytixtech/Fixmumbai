"""Train the multi-label head on cached embeddings, then calibrate everything on the val split.

Writes artifacts/head.{npz,json} and artifacts/calibration.json:
  * zero-shot Platt scaling per material
  * ensemble weight (head vs zero-shot)
  * per-material F1-optimal thresholds for each mode
  * validity-gate threshold

Usage:
  python scripts/train_head.py                       # train on every labelled source
  python scripts/train_head.py --holdout realwaste   # keep RealWaste unseen for a cross-domain test
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import average_precision_score, balanced_accuracy_score

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.embed import emb_path  # noqa: E402
from waste_cv import taxonomy as T  # noqa: E402
from waste_cv.backbone import DEFAULT_MODEL, Embedder  # noqa: E402
from waste_cv.head import NumpyHead, build_torch_head, save_head  # noqa: E402
from waste_cv.metrics import best_f1_threshold, platt_fit  # noqa: E402
from waste_cv.pipeline import WastePredictor  # noqa: E402

DATA = ROOT / "data"


def load_xy(model: str):
    records = [json.loads(l) for l in (DATA / "manifest.jsonl").read_text().splitlines()]
    z = np.load(emb_path(model))
    assert z["paths"].tolist() == [r["path"] for r in records], "embeddings stale - rerun scripts/embed.py"
    X = z["emb"]
    Y = np.zeros((len(records), len(T.MATERIALS)), np.float32)
    for i, r in enumerate(records):
        for m in r["materials"]:
            Y[i, T.MATERIALS.index(m)] = 1
    W = np.array([r["is_waste"] for r in records], np.float32)
    return records, X, Y, W


def mean_ap(P, Y, cols):
    aps = [average_precision_score(Y[:, j], P[:, j]) for j in cols if 0 < Y[:, j].sum() < len(Y)]
    return float(np.mean(aps)) if aps else 0.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--holdout", default="", help="comma list of sources excluded from train/val")
    ap.add_argument("--hidden", type=int, default=512, help="0 = linear probe")
    ap.add_argument("--epochs", type=int, default=60)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--wd", type=float, default=1e-4)
    ap.add_argument("--max-head-weight", type=float, default=0.8)
    ap.add_argument("--zs-fpr", type=float, default=0.02,
                    help="target false-positive rate for labels with no labelled positives (zero-shot only)")
    ap.add_argument("--out", default=str(ROOT / "artifacts"))
    args = ap.parse_args()
    torch.manual_seed(0)

    records, X, Y, W = load_xy(args.model)
    holdout = set(filter(None, args.holdout.split(",")))
    usable = np.array([r["materials_known"] and r["source"] not in holdout for r in records])
    split = np.array([r["split"] for r in records])
    tr, va = usable & (split == "train"), usable & (split == "val")
    print(f"train {tr.sum()}  val {va.sum()}  (holdout: {sorted(holdout) or 'none'})")

    trained_mask = Y[tr].sum(axis=0) > 0
    print("materials with training data:", [m for m, t in zip(T.MATERIALS, trained_mask) if t])

    # ---- train --------------------------------------------------------------
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    Xt, Yt = torch.tensor(X[tr]), torch.tensor(np.c_[Y[tr], W[tr]])
    Xv, Yv = torch.tensor(X[va]).to(dev), np.c_[Y[va], W[va]]
    pos = Yt.sum(0).clamp(min=1)
    pos_weight = ((len(Yt) - pos) / pos).clamp(max=20).to(dev)
    net = build_torch_head(X.shape[1], args.hidden).to(dev)
    opt = torch.optim.AdamW(net.parameters(), lr=args.lr, weight_decay=args.wd)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs)
    lossf = torch.nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    cols = list(np.where(trained_mask)[0]) + [len(T.MATERIALS)]
    best, best_state = -1, None
    for ep in range(args.epochs):
        net.train()
        perm = torch.randperm(len(Xt))
        for i in range(0, len(perm), 256):
            idx = perm[i:i + 256]
            xb = Xt[idx].to(dev)
            xb = torch.nn.functional.normalize(xb + 0.02 * torch.randn_like(xb), dim=-1)  # feature-noise aug
            loss = lossf(net(xb), Yt[idx].to(dev))
            opt.zero_grad(); loss.backward(); opt.step()
        sched.step()
        net.eval()
        with torch.no_grad():
            pv = torch.sigmoid(net(Xv)).cpu().numpy()
        m = mean_ap(pv, Yv, cols)
        if m > best:
            best, best_state = m, {k: v.clone() for k, v in net.state_dict().items()}
        if ep % 10 == 0 or ep == args.epochs - 1:
            print(f"epoch {ep:3d}  loss {loss.item():.4f}  val mAP {m:.4f}")
    net.load_state_dict(best_state)
    print(f"best val mAP {best:.4f}")

    out = Path(args.out)
    version = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
    save_head(net, out / "head", {
        "version": version, "backbone": args.model, "materials": T.MATERIALS,
        "trained_materials": trained_mask.tolist(), "hidden": args.hidden,
        "train_sources": sorted({r["source"] for r, t in zip(records, tr) if t}),
        "holdout": sorted(holdout), "val_mAP": round(best, 4), "n_train": int(tr.sum()),
    })

    # ---- calibrate on val ------------------------------------------------------
    pred = WastePredictor(Embedder(args.model), NumpyHead(out / "head"), {}, mode="zeroshot")
    Xva, Yva, Wva = X[va], Y[va], W[va]
    zs_logits = pred.zs.material_logits(Xva)
    fits = [platt_fit(zs_logits[:, j], Yva[:, j]) for j in range(len(T.MATERIALS))]
    ok = [f for f in fits if f]
    # Unlabelled materials: identity calibration, so p > 0.5 means "matches this material
    # better than generic garbage" (logits are relative - see ZeroShotScorer.material_logits).
    fallback = (1.0, 0.0)
    calib = {"zeroshot_platt": {"a": [(f or fallback)[0] for f in fits], "b": [(f or fallback)[1] for f in fits],
                                "fitted": [f is not None for f in fits]}}
    pred.calib = calib

    tcols = list(np.where(trained_mask)[0])
    # Capped at 0.8: in-domain val always prefers the head, but on a held-out domain
    # (RealWaste) keeping >=20% zero-shot raised top-1 accuracy by ~2.5 points.
    best_w, best_m = 0.6, -1
    for w in np.linspace(0, args.max_head_weight, int(round(args.max_head_weight * 10)) + 1):
        pred.calib["ensemble_weight"] = float(w); pred.mode = "ensemble"
        m = mean_ap(pred.material_scores(Xva), Yva, tcols)
        if m > best_m:
            best_w, best_m = float(w), m
    calib["ensemble_weight"] = best_w
    print(f"ensemble weight (head share) {best_w:.1f}  val mAP {best_m:.4f}")

    calib["thresholds"] = {}
    for mode in ("zeroshot", "head", "ensemble"):
        pred.mode = mode
        P = pred.material_scores(Xva)
        th = []
        for j in range(len(T.MATERIALS)):
            if Yva[:, j].sum() > 0:
                th.append(best_f1_threshold(P[:, j], Yva[:, j]))
            else:
                # No labelled positives to tune on: every val image is a negative for this
                # label, so pick the threshold that fires on only `zs_fpr` of them.
                th.append(float(max(0.5, np.quantile(P[:, j], 1 - args.zs_fpr))))
        calib["thresholds"][mode] = th

    pred.mode = "ensemble"
    ws = pred.waste_scores(Xva)
    grid = np.linspace(0.05, 0.95, 91)
    calib["waste_threshold"] = float(grid[np.argmax([balanced_accuracy_score(Wva, ws >= t) for t in grid])])
    calib["created"] = version
    (out / "calibration.json").write_text(json.dumps(calib, indent=2))
    print(f"waste gate threshold {calib['waste_threshold']:.2f}\nartifacts written to {out}")


if __name__ == "__main__":
    main()
