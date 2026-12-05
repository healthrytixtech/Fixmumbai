"""SigLIP 2 image/text embedder.

One frozen vision-language backbone serves three purposes:
  1. zero-shot labels (image embedding vs. text-prompt embeddings),
  2. features for the small trained head (linear probe / MLP),
  3. a validity gate (waste vs. not-waste).
Freezing it keeps training cheap (seconds on a laptop GPU) and lets us swap heads
without re-running the image model.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence

import numpy as np
import torch
from PIL import Image, ImageOps

DEFAULT_MODEL = "google/siglip2-base-patch16-224"


def _as_tensor(out) -> torch.Tensor:
    # transformers has returned both raw tensors and ModelOutput objects from
    # get_*_features across versions.
    if isinstance(out, torch.Tensor):
        return out
    for attr in ("pooler_output", "image_embeds", "text_embeds"):
        v = getattr(out, attr, None)
        if isinstance(v, torch.Tensor):
            return v
    raise TypeError(f"Unexpected feature output type: {type(out)}")


def load_image(path_or_img) -> Image.Image:
    img = path_or_img if isinstance(path_or_img, Image.Image) else Image.open(path_or_img)
    img = ImageOps.exif_transpose(img)  # phone photos carry rotation in EXIF
    return img.convert("RGB")


def multi_crops(img: Image.Image, grid: int = 2, overlap: float = 0.25) -> list[Image.Image]:
    """Full image + an overlapping grid of crops.

    Single-object training data means the head recognises one material per view; looking at
    sub-regions of a mixed pile lets it pick up several materials (max-pooled later).
    """
    w, h = img.size
    crops = [img]
    if grid <= 1:
        return crops
    cw, ch = int(w / grid * (1 + overlap)), int(h / grid * (1 + overlap))
    xs = np.linspace(0, w - cw, grid).astype(int)
    ys = np.linspace(0, h - ch, grid).astype(int)
    for y in ys:
        for x in xs:
            crops.append(img.crop((x, y, x + cw, y + ch)))
    return crops


@dataclass
class Embedder:
    model_name: str = DEFAULT_MODEL
    device: str | None = None
    dtype: torch.dtype | None = None

    def __post_init__(self):
        from transformers import AutoModel, AutoProcessor

        self.device = self.device or ("cuda" if torch.cuda.is_available() else "cpu")
        self.dtype = self.dtype or (torch.float16 if self.device == "cuda" else torch.float32)
        self.model = AutoModel.from_pretrained(self.model_name, dtype=self.dtype).to(self.device).eval()
        self.processor = AutoProcessor.from_pretrained(self.model_name)
        # SigLIP pairwise probability: sigmoid(scale * cos + bias)
        self.logit_scale = float(self.model.logit_scale.exp().item())
        self.logit_bias = float(self.model.logit_bias.item())

    @torch.inference_mode()
    def embed_images(self, images: Sequence[Image.Image], batch_size: int = 32) -> np.ndarray:
        outs = []
        for i in range(0, len(images), batch_size):
            batch = self.processor(images=list(images[i:i + batch_size]), return_tensors="pt")
            pv = batch["pixel_values"].to(self.device, self.dtype)
            kwargs = {k: v.to(self.device) for k, v in batch.items() if k != "pixel_values"}
            feats = _as_tensor(self.model.get_image_features(pixel_values=pv, **kwargs))
            feats = torch.nn.functional.normalize(feats.float(), dim=-1)
            outs.append(feats.cpu().numpy())
        return np.concatenate(outs, axis=0) if outs else np.zeros((0, 0), np.float32)

    @torch.inference_mode()
    def embed_texts(self, texts: Iterable[str]) -> np.ndarray:
        texts = list(texts)
        batch = self.processor(text=texts, padding="max_length", max_length=64, truncation=True, return_tensors="pt")
        batch = {k: v.to(self.device) for k, v in batch.items()}
        feats = _as_tensor(self.model.get_text_features(**batch))
        return torch.nn.functional.normalize(feats.float(), dim=-1).cpu().numpy()

    def prompt_set_embedding(self, prompts: list[str]) -> np.ndarray:
        """Prompt ensembling: average normalised prompt embeddings, re-normalise."""
        e = self.embed_texts(prompts).mean(axis=0)
        return e / np.linalg.norm(e)
