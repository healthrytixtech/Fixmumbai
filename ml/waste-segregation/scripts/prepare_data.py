"""Download public waste datasets, map labels to our taxonomy, write data/manifest.jsonl.

Sources (all openly licensed - see README for details):
  garbage10  omasteam/waste-garbage-management-dataset (MIT)        10 classes, single objects
  realwaste  shahzaibvohra/realwaste (CC BY 4.0)                     9 classes, landfill photos
  giz_ewaste GIZ/E-Waste-Database (CC BY 4.0)                        e-waste photos
  imagenette fast.ai Imagenette-320 (ImageNet subset)                NOT-waste negatives
  street     Shynuaa/Street-garbage test split (MIT)                 street garbage scenes, no material labels

Usage:  python scripts/prepare_data.py [--max-per-class 1000] [--sources garbage10,realwaste,...]
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import random
import sys
import tarfile
from collections import Counter, defaultdict
from pathlib import Path

import requests
from PIL import Image, ImageOps
from tqdm import tqdm

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from waste_cv import taxonomy as T  # noqa: E402

DATA = ROOT / "data"
IMG = DATA / "images"
RAW = DATA / "raw"
MAX_SIDE = 448  # stored size; the backbone uses 224/384 so this keeps detail for crops
HF = "https://huggingface.co"


def split_for(key: str, val=0.1, test=0.1) -> str:
    h = int(hashlib.md5(key.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    return "test" if h < test else "val" if h < test + val else "train"


def save_img(img: Image.Image, out: Path) -> bool:
    try:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((MAX_SIDE, MAX_SIDE))
        out.parent.mkdir(parents=True, exist_ok=True)
        img.save(out, "JPEG", quality=90)
        return True
    except Exception as e:  # corrupt files exist in every public dataset
        print(f"  skip {out.name}: {e}")
        return False


def rec(path: Path, source: str, materials: list[str], is_waste: int, split: str, known=True) -> dict:
    return {"path": str(path.relative_to(DATA)), "source": source, "materials": materials,
            "is_waste": is_waste, "split": split, "materials_known": known}


def download(url: str, dest: Path) -> Path:
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    with requests.get(url, stream=True, timeout=60) as r:
        r.raise_for_status()
        total = int(r.headers.get("content-length", 0))
        tmp = dest.with_suffix(dest.suffix + ".part")
        with open(tmp, "wb") as f, tqdm(total=total, unit="B", unit_scale=True, desc=dest.name) as bar:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
                bar.update(len(chunk))
        tmp.rename(dest)
    return dest


def iter_parquet_images(urls: list[str], cache: Path):
    import pyarrow.parquet as pq

    for i, url in enumerate(urls):
        pf = pq.ParquetFile(download(url, cache / f"{i}.parquet"))
        for batch in pf.iter_batches(batch_size=256):
            yield from batch.to_pylist()


def parquet_urls(repo: str, split: str) -> list[str]:
    j = requests.get(f"{HF}/api/datasets/{repo}/parquet", timeout=30).json()
    return j["default"][split]


# ---------------------------------------------------------------------------
def prep_garbage10(max_per_class: int) -> list[dict]:
    repo = "omasteam/waste-garbage-management-dataset"
    names = ["battery", "biological", "cardboard", "clothes", "glass", "metal", "paper", "plastic", "shoes", "trash"]
    mapping = T.SOURCE_LABEL_MAP["garbage10"]
    counts, out = Counter(), []
    for i, row in enumerate(tqdm(iter_parquet_images(parquet_urls(repo, "train"), RAW / "garbage10"), desc="garbage10")):
        name = names[row["label"]]
        if counts[name] >= max_per_class or mapping.get(name) is None:
            continue
        p = IMG / "garbage10" / f"{name}_{i}.jpg"
        if p.exists() or save_img(Image.open(io.BytesIO(row["image"]["bytes"])), p):
            counts[name] += 1
            out.append(rec(p, "garbage10", [mapping[name]], 1, split_for(p.name)))
    return out


def prep_realwaste(max_per_class: int) -> list[dict]:
    from huggingface_hub import snapshot_download

    raw = Path(snapshot_download("shahzaibvohra/realwaste", repo_type="dataset", local_dir=RAW / "realwaste"))
    mapping = T.SOURCE_LABEL_MAP["realwaste"]
    counts, out = Counter(), []
    for f in tqdm(sorted(raw.glob("*.jpg")), desc="realwaste"):
        name = f.stem.rsplit("_", 1)[0]
        if mapping.get(name) is None or counts[name] >= max_per_class:
            continue
        p = IMG / "realwaste" / f.name.replace(" ", "_")
        if p.exists() or save_img(Image.open(f), p):
            counts[name] += 1
            out.append(rec(p, "realwaste", [mapping[name]], 1, split_for(p.name)))
    return out


def prep_giz_ewaste(n: int) -> list[dict]:
    from huggingface_hub import HfApi, hf_hub_download

    repo = "GIZ/E-Waste-Database"
    files = [f for f in HfApi().list_repo_files(repo, repo_type="dataset") if f.lower().endswith((".jpg", ".jpeg", ".png"))]
    random.Random(0).shuffle(files)
    out = []
    for f in tqdm(files[:n], desc="giz_ewaste"):
        p = IMG / "giz_ewaste" / (Path(f).stem + ".jpg")
        if not p.exists():
            local = hf_hub_download(repo, f, repo_type="dataset", cache_dir=RAW / "hf_cache")
            if not save_img(Image.open(local), p):
                continue
        out.append(rec(p, "giz_ewaste", ["battery_ewaste"], 1, split_for(p.name)))
    return out


def prep_imagenette(n: int) -> list[dict]:
    tgz = download("https://s3.amazonaws.com/fast-ai-imageclas/imagenette2-320.tgz", RAW / "imagenette2-320.tgz")
    exclude = {"n03417042"}  # garbage truck - not a clean negative
    per_class = defaultdict(list)
    with tarfile.open(tgz) as tf:
        members = [m for m in tf.getmembers() if m.isfile() and m.name.endswith(".JPEG")]
        for m in members:
            cls = m.name.split("/")[-2]
            if cls not in exclude:
                per_class[cls].append(m)
        rng = random.Random(0)
        chosen = []
        for cls, ms in per_class.items():
            rng.shuffle(ms)
            chosen += ms[: n // len(per_class)]
        out = []
        for m in tqdm(chosen, desc="imagenette"):
            p = IMG / "imagenette" / Path(m.name).name.replace(".JPEG", ".jpg")
            if p.exists() or save_img(Image.open(tf.extractfile(m)), p):
                out.append(rec(p, "imagenette", [], 0, split_for(p.name)))
    return out


def prep_street() -> list[dict]:
    out = []
    for i, row in enumerate(tqdm(iter_parquet_images(parquet_urls("Shynuaa/Street-garbage", "test"), RAW / "street"), desc="street")):
        p = IMG / "street" / f"street_{i}.jpg"
        if p.exists() or save_img(Image.open(io.BytesIO(row["image"]["bytes"])), p):
            out.append(rec(p, "street", [], 1, "test", known=False))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sources", default="garbage10,realwaste,giz_ewaste,imagenette,street")
    ap.add_argument("--max-per-class", type=int, default=1000)
    ap.add_argument("--ewaste", type=int, default=600)
    ap.add_argument("--negatives", type=int, default=2700)
    args = ap.parse_args()

    fns = {
        "garbage10": lambda: prep_garbage10(args.max_per_class),
        "realwaste": lambda: prep_realwaste(args.max_per_class),
        "giz_ewaste": lambda: prep_giz_ewaste(args.ewaste),
        "imagenette": lambda: prep_imagenette(args.negatives),
        "street": prep_street,
    }
    manifest = DATA / "manifest.jsonl"
    existing = [json.loads(l) for l in manifest.read_text().splitlines()] if manifest.exists() else []
    wanted = args.sources.split(",")
    records = [r for r in existing if r["source"] not in wanted]
    for s in wanted:
        records += fns[s]()
    manifest.write_text("\n".join(json.dumps(r) for r in records) + "\n")

    print(f"\nWrote {len(records)} records to {manifest}")
    by = Counter((r["source"], r["split"]) for r in records)
    for k in sorted(by):
        print(f"  {k[0]:<11} {k[1]:<5} {by[k]}")
    mats = Counter(m for r in records for m in r["materials"])
    print("Material counts:", dict(mats))
    missing = [m for m in T.MATERIALS if m not in mats]
    print("No public training data for:", missing, "-> zero-shot only")


if __name__ == "__main__":
    main()
