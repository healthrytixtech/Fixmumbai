"""Zero-shot scoring from SigLIP text prompts. Needs no training data."""
from __future__ import annotations

import numpy as np

from . import taxonomy as T


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def _softmax(x, axis=-1):
    x = x - x.max(axis=axis, keepdims=True)
    e = np.exp(x)
    return e / e.sum(axis=axis, keepdims=True)


class ZeroShotScorer:
    """Holds precomputed prompt embeddings; scoring is pure numpy on image embeddings."""

    def __init__(self, embedder):
        self.scale = embedder.logit_scale
        self.bias = embedder.logit_bias
        self.material_text = np.stack([embedder.prompt_set_embedding(T.MATERIAL_PROMPTS[m]) for m in T.MATERIALS])
        self.generic_text = embedder.embed_texts(T.GENERIC_WASTE_PROMPTS)
        self.waste_text = embedder.embed_texts(T.WASTE_PROMPTS)
        self.not_waste_text = embedder.embed_texts(T.NOT_WASTE_PROMPTS)
        self.attr_names = list(T.ATTRIBUTE_PROMPTS)
        self.attr_pos = np.stack([embedder.prompt_set_embedding(T.ATTRIBUTE_PROMPTS[a][0]) for a in self.attr_names])
        self.attr_neg = np.stack([embedder.prompt_set_embedding(T.ATTRIBUTE_PROMPTS[a][1]) for a in self.attr_names])

    # -- materials ----------------------------------------------------------
    def material_logits(self, img_emb: np.ndarray) -> np.ndarray:
        """Relative logits, shape (N, n_materials): scale * (cos(material) - max cos(generic garbage)).

        > 0 means the image matches the material description better than any generic
        garbage description. Calibrate (Platt) before thresholding where labels exist.
        """
        mat = img_emb @ self.material_text.T
        base = (img_emb @ self.generic_text.T).max(axis=1, keepdims=True)
        return self.scale * (mat - base)

    def material_probs(self, img_emb: np.ndarray, calib: dict | None = None) -> np.ndarray:
        logits = self.material_logits(img_emb)
        if calib:  # per-label Platt scaling fitted on labelled validation data
            a = np.asarray(calib["a"]); b = np.asarray(calib["b"])
            return _sigmoid(a * logits + b)
        return _sigmoid(logits)

    # -- validity gate ------------------------------------------------------
    def waste_prob(self, img_emb: np.ndarray) -> np.ndarray:
        """P(photo shows waste) via softmax over waste vs. not-waste prompts."""
        texts = np.concatenate([self.waste_text, self.not_waste_text])
        p = _softmax(self.scale * img_emb @ texts.T, axis=1)
        return p[:, : len(self.waste_text)].sum(axis=1)

    # -- scene attributes ---------------------------------------------------
    def attribute_probs(self, img_emb: np.ndarray) -> np.ndarray:
        pos = img_emb @ self.attr_pos.T
        neg = img_emb @ self.attr_neg.T
        both = np.stack([pos, neg], axis=-1) * self.scale
        return _softmax(both, axis=-1)[..., 0]
