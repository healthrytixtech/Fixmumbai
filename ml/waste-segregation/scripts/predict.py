"""Run the predictor on images or folders; print JSON or write an HTML review sheet.

Usage:
  python scripts/predict.py photo.jpg
  python scripts/predict.py data/images/street --html artifacts/street_review.html --limit 60
  python scripts/predict.py photo.jpg --mode zeroshot      # no trained head needed
"""
from __future__ import annotations

import argparse
import base64
import html
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from waste_cv.backbone import load_image  # noqa: E402
from waste_cv.pipeline import WastePredictor  # noqa: E402

EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def collect(paths: list[str]) -> list[Path]:
    out = []
    for p in map(Path, paths):
        out += sorted(f for f in p.rglob("*") if f.suffix.lower() in EXTS) if p.is_dir() else [p]
    return out


def thumb_b64(path: Path) -> str:
    img = load_image(path)
    img.thumbnail((320, 320))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=80)
    return base64.b64encode(buf.getvalue()).decode()


def html_sheet(rows: list[tuple[Path, dict]]) -> str:
    cards = []
    for path, r in rows:
        bars = "".join(
            f'<div class="bar"><span>{html.escape(m)}</span><i style="width:{p*100:.0f}%" '
            f'class="{"on" if m in r["materials_present"] else "maybe" if m in r["materials_possible"] else ""}"></i><b>{p:.2f}</b></div>'
            for m, p in sorted(r["materials"].items(), key=lambda kv: -kv[1])[:6])
        streams = ", ".join(r["streams_present"]) or "-"
        flag = f'<p class="warn">{html.escape(r["needs_review"])}</p>' if r.get("needs_review") else ""
        attrs = " ".join(f"{k} {v:.2f}" for k, v in r["attributes"].items())
        cards.append(f"""<div class="card"><img src="data:image/jpeg;base64,{thumb_b64(path)}">
<p class="name">{html.escape(path.name)}</p>
<p><b>waste</b> {r['waste_probability']:.2f} · <b>streams</b> {html.escape(streams)}</p>
<p><b>category</b> {html.escape(str(r['suggested_category']))}</p>{bars}<p class="attr">{attrs}</p>{flag}</div>""")
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><title>Waste segregation review</title><style>
body{{font:13px system-ui;background:#f4f5f7;margin:20px}} .grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}}
.card{{background:#fff;border-radius:10px;padding:10px;box-shadow:0 1px 3px #0002}} img{{width:100%;height:190px;object-fit:cover;border-radius:6px}}
.bar{{display:grid;grid-template-columns:120px 1fr 34px;align-items:center;gap:6px;margin:2px 0}} .bar i{{height:8px;background:#cbd5e1;border-radius:4px}}
.bar i.on{{background:#16a34a}} .bar i.maybe{{background:#f59e0b}} .name{{color:#666;font-size:11px;word-break:break-all}} .warn{{color:#b45309}} .attr{{color:#666;font-size:11px}}
</style></head><body><h2>Waste segregation review ({len(rows)} images)</h2><p>Model: <code>{html.escape(rows[0][1]['model_version']) if rows else ''}</code>.
Green = present, amber = possible.</p><div class="grid">{''.join(cards)}</div></body></html>"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("inputs", nargs="+")
    ap.add_argument("--artifacts", default=str(ROOT / "artifacts"))
    ap.add_argument("--mode", default="ensemble", choices=["zeroshot", "head", "ensemble"])
    ap.add_argument("--crops", type=int, default=2, help="grid size for multi-crop (1 = full image only)")
    ap.add_argument("--html", help="write an HTML review sheet here instead of printing JSON")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    pred = WastePredictor.load(args.artifacts, mode=args.mode, crops=args.crops)
    files = collect(args.inputs)[: args.limit or None]
    rows = [(f, pred.predict(f)) for f in files]
    if args.html:
        Path(args.html).parent.mkdir(parents=True, exist_ok=True)
        Path(args.html).write_text(html_sheet(rows))
        print(f"wrote {args.html} ({len(rows)} images)")
    else:
        print(json.dumps([{"file": str(f), **r} for f, r in rows], indent=2))


if __name__ == "__main__":
    main()
