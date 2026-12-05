"""Embed every manifest image once with the frozen backbone; cache to data/emb_<model>.npz.

Usage: python scripts/embed.py [--model google/siglip2-base-patch16-224] [--batch 64]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from tqdm import tqdm

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from waste_cv.backbone import DEFAULT_MODEL, Embedder, load_image  # noqa: E402

DATA = ROOT / "data"


def emb_path(model: str) -> Path:
    return DATA / f"emb_{model.replace('/', '__')}.npz"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--batch", type=int, default=64)
    args = ap.parse_args()

    records = [json.loads(l) for l in (DATA / "manifest.jsonl").read_text().splitlines()]
    out = emb_path(args.model)
    cache = {}
    if out.exists():
        z = np.load(out, allow_pickle=False)
        cache = dict(zip(z["paths"].tolist(), z["emb"]))
    todo = [r["path"] for r in records if r["path"] not in cache]
    print(f"{len(records)} images, {len(todo)} to embed with {args.model}")

    if todo:
        emb = Embedder(args.model)
        for i in tqdm(range(0, len(todo), args.batch), desc="embedding"):
            chunk = todo[i:i + args.batch]
            vecs = emb.embed_images([load_image(DATA / p) for p in chunk], batch_size=args.batch)
            cache.update(zip(chunk, vecs))

    paths = [r["path"] for r in records]
    np.savez(out, paths=np.array(paths), emb=np.stack([cache[p] for p in paths]).astype(np.float32))
    print(f"saved {out}")


if __name__ == "__main__":
    main()
