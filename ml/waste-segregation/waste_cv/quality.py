"""Cheap image-quality checks run before any model (no ML, numpy only)."""
from __future__ import annotations

from dataclasses import dataclass, asdict

import numpy as np
from PIL import Image

MIN_SIDE = 224
BLUR_THRESHOLD = 60.0        # variance of Laplacian on a 512px grayscale; lower = blurrier
DARK_THRESHOLD = 35.0        # mean luminance 0-255
BRIGHT_THRESHOLD = 235.0


@dataclass
class QualityReport:
    width: int
    height: int
    sharpness: float
    brightness: float
    issues: list[str]

    @property
    def ok(self) -> bool:
        return not self.issues

    def to_dict(self) -> dict:
        d = asdict(self)
        d["ok"] = self.ok
        return d


def _laplacian_var(gray: np.ndarray) -> float:
    g = gray.astype(np.float32)
    lap = (-4 * g[1:-1, 1:-1] + g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:])
    return float(lap.var())


def assess(img: Image.Image) -> QualityReport:
    w, h = img.size
    small = img.copy()
    small.thumbnail((512, 512))
    gray = np.asarray(small.convert("L"))
    sharp = _laplacian_var(gray)
    bright = float(gray.mean())
    issues = []
    if min(w, h) < MIN_SIDE:
        issues.append("too_small")
    if sharp < BLUR_THRESHOLD:
        issues.append("blurry")
    if bright < DARK_THRESHOLD:
        issues.append("too_dark")
    if bright > BRIGHT_THRESHOLD:
        issues.append("overexposed")
    return QualityReport(w, h, round(sharp, 1), round(bright, 1), issues)
