"""End-to-end predictor: quality check -> embedding -> validity gate -> materials -> streams.

    predictor = WastePredictor.load("artifacts")
    result = predictor.predict("photo.jpg")
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np

from . import taxonomy as T
from .backbone import DEFAULT_MODEL, Embedder, load_image, multi_crops
from .head import NumpyHead
from .quality import assess
from .zeroshot import ZeroShotScorer

MODES = ("zeroshot", "head", "ensemble")
POSSIBLE_FLOOR = 0.5


class WastePredictor:
    def __init__(self, embedder: Embedder, head: NumpyHead | None = None, calibration: dict | None = None,
                 mode: str = "ensemble", crops: int = 2):
        if mode not in MODES:
            raise ValueError(f"mode must be one of {MODES}")
        if mode != "zeroshot" and head is None:
            mode = "zeroshot"
        self.embedder = embedder
        self.zs = ZeroShotScorer(embedder)
        self.head = head
        self.calib = calibration or {}
        self.mode = mode
        self.crops = crops

    @classmethod
    def load(cls, artifacts_dir: str | Path = "artifacts", mode: str = "ensemble", crops: int = 2,
             model_name: str | None = None, device: str | None = None) -> "WastePredictor":
        art = Path(artifacts_dir)
        head = NumpyHead(art / "head") if (art / "head.npz").exists() else None
        calib = json.loads((art / "calibration.json").read_text()) if (art / "calibration.json").exists() else {}
        name = model_name or (head.meta.get("backbone") if head else None) or DEFAULT_MODEL
        return cls(Embedder(name, device=device), head, calib, mode, crops)

    @property
    def version(self) -> str:
        h = self.head.meta.get("version", "untrained") if self.head else "none"
        return f"{self.embedder.model_name}|head:{h}|mode:{self.mode}|crops:{self.crops}"

    # ---------------------------------------------------------------------
    def material_scores(self, emb: np.ndarray) -> np.ndarray:
        """Per-view material probabilities, shape (n_views, n_materials)."""
        zs = self.zs.material_probs(emb, self.calib.get("zeroshot_platt"))
        if self.mode == "zeroshot":
            return zs
        hd, _ = self.head.probs(emb)
        # Materials with no public training data (e.g. sanitary, C&D) fall back to zero-shot.
        trained = np.asarray(self.head.meta.get("trained_materials", [True] * len(T.MATERIALS)), bool)
        if self.mode == "head":
            return np.where(trained, hd, zs)
        w = float(self.calib.get("ensemble_weight", 0.6))
        return np.where(trained, w * hd + (1 - w) * zs, zs)

    def waste_scores(self, emb: np.ndarray) -> np.ndarray:
        """P(waste) per image (batch). Zero-shot gate, averaged with the head's gate if trained."""
        zs = self.zs.waste_prob(emb)
        if self.head is None or self.mode == "zeroshot":
            return zs
        _, hd = self.head.probs(emb)
        return 0.5 * zs + 0.5 * hd

    def thresholds(self) -> np.ndarray:
        th = self.calib.get("thresholds", {}).get(self.mode)
        return np.asarray(th) if th else np.full(len(T.MATERIALS), 0.5)

    # ---------------------------------------------------------------------
    def predict(self, image, top_k: int = 5) -> dict:
        t0 = time.perf_counter()
        img = load_image(image)
        quality = assess(img)
        views = multi_crops(img, grid=self.crops)
        emb = self.embedder.embed_images(views)

        waste_p = float(self.waste_scores(emb[:1])[0])
        per_view = self.material_scores(emb)
        # full image counts as-is; crops vote via max (a material visible anywhere is present)
        mat = np.maximum(per_view[0], per_view[1:].max(axis=0)) if len(per_view) > 1 else per_view[0]
        th = self.thresholds()
        materials = {m: round(float(p), 4) for m, p in zip(T.MATERIALS, mat)}
        present = [m for m, p, t in zip(T.MATERIALS, mat, th) if p >= t]
        # Thresholds were tuned on clean single-object images; on real street scenes the
        # model is less confident, so surface 0.5..threshold as "possible" for the UI.
        possible = [m for m, p, t in zip(T.MATERIALS, mat, th) if POSSIBLE_FLOOR <= p < t]

        streams = T.streams_from_materials({m: float(p) for m, p in zip(T.MATERIALS, mat)})
        stream_present = sorted({T.MATERIAL_TO_STREAM[m] for m in present})
        attrs = dict(zip(self.zs.attr_names, (round(float(x), 4) for x in self.zs.attribute_probs(emb[:1])[0])))

        is_waste = waste_p >= float(self.calib.get("waste_threshold", 0.5))
        out = {
            "model_version": self.version,
            "quality": quality.to_dict(),
            "is_waste": bool(is_waste),
            "waste_probability": round(waste_p, 4),
            "materials": materials,
            "materials_present": present if is_waste else [],
            "materials_possible": possible if is_waste else [],
            "top_materials": sorted(materials, key=materials.get, reverse=True)[:top_k],
            "streams": {k: round(v, 4) for k, v in streams.items()},
            "streams_present": stream_present if is_waste else [],
            "streams_possible": sorted({T.MATERIAL_TO_STREAM[m] for m in possible} - set(stream_present)) if is_waste else [],
            "attributes": attrs,
            "suggested_category": T.suggest_report_category(
                {s: (1.0 if s in stream_present else 0.0) for s in T.STREAMS}, attrs) if is_waste else None,
            "segregation_advice": {s: T.STREAM_INFO[s] for s in stream_present} if is_waste else {},
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        }
        if not is_waste:
            out["needs_review"] = "No waste detected - possible invalid photo."
        elif not quality.ok:
            out["needs_review"] = f"Low image quality: {', '.join(quality.issues)}"
        return out
