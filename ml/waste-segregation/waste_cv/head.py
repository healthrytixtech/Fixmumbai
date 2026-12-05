"""Small trained head on frozen SigLIP embeddings.

Outputs len(MATERIALS) + 1 logits: one per material (multi-label, BCE) and a final
`is_waste` logit for the validity gate. Training uses torch; inference is plain numpy
so the serving process does not need torch for the head.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from . import taxonomy as T

N_OUT = len(T.MATERIALS) + 1


def build_torch_head(in_dim: int, hidden: int = 512, dropout: float = 0.2):
    import torch.nn as nn

    if hidden <= 0:
        return nn.Linear(in_dim, N_OUT)
    return nn.Sequential(nn.Linear(in_dim, hidden), nn.GELU(approximate="tanh"), nn.Dropout(dropout), nn.Linear(hidden, N_OUT))


def save_head(torch_head, path: Path, meta: dict):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    params = {k: v.detach().float().cpu().numpy() for k, v in torch_head.state_dict().items()}
    np.savez(path.with_suffix(".npz"), **params)
    path.with_suffix(".json").write_text(json.dumps(meta, indent=2))


class NumpyHead:
    def __init__(self, path: Path):
        path = Path(path)
        self.params = dict(np.load(path.with_suffix(".npz")))
        self.meta = json.loads(path.with_suffix(".json").read_text())
        if self.meta.get("materials") != T.MATERIALS:
            raise ValueError("Head was trained with a different material list; retrain it.")

    def logits(self, x: np.ndarray) -> np.ndarray:
        p = self.params
        if "weight" in p:  # linear
            return x @ p["weight"].T + p["bias"]
        h = x @ p["0.weight"].T + p["0.bias"]
        h = 0.5 * h * (1.0 + np.tanh(np.sqrt(2 / np.pi) * (h + 0.044715 * h ** 3)))  # GELU (tanh approx)
        return h @ p["3.weight"].T + p["3.bias"]

    def probs(self, x: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        z = self.logits(x)
        s = 1.0 / (1.0 + np.exp(-z))
        return s[:, :-1], s[:, -1]  # materials, is_waste
