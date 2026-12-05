"""Prototype HTTP API (FastAPI) - local testing only, not hardened for production.

Run:   python scripts/serve.py            (http://127.0.0.1:8000/docs)
Call:  curl -F file=@photo.jpg http://127.0.0.1:8000/predict
"""
from __future__ import annotations

import io
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi import FastAPI, File, HTTPException, UploadFile  # noqa: E402
from PIL import Image  # noqa: E402

from waste_cv.pipeline import WastePredictor  # noqa: E402

MAX_BYTES = 10 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 40_000_000  # decompression-bomb guard

app = FastAPI(title="PRI_SEHAT waste segregation (prototype)")
predictor = WastePredictor.load(os.environ.get("WASTE_ARTIFACTS", ROOT / "artifacts"),
                                mode=os.environ.get("WASTE_MODE", "ensemble"))


@app.get("/health")
def health():
    return {"status": "ok", "model_version": predictor.version}


@app.post("/predict")
async def predict(file: UploadFile = File(...)):
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image larger than 10 MB")
    try:
        img = Image.open(io.BytesIO(data))
        img.verify()
        img = Image.open(io.BytesIO(data))
    except Exception:
        raise HTTPException(400, "Not a valid image")
    return predictor.predict(img)


if __name__ == "__main__":
    import uvicorn

    # HOST=0.0.0.0 inside a container; keep 127.0.0.1 on a dev machine.
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", 8000)))
