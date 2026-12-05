"""Fast tests - no model download. A stub embedder stands in for SigLIP."""
from __future__ import annotations

import hashlib
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from waste_cv import taxonomy as T  # noqa: E402
from waste_cv.head import N_OUT, NumpyHead, save_head  # noqa: E402
from waste_cv.pipeline import WastePredictor  # noqa: E402
from waste_cv.quality import assess  # noqa: E402

DIM = 32


class StubEmbedder:
    model_name = "stub"
    logit_scale = 10.0
    logit_bias = -5.0

    def _vec(self, key: str) -> np.ndarray:
        rng = np.random.default_rng(int(hashlib.md5(key.encode()).hexdigest()[:8], 16))
        v = rng.normal(size=DIM)
        return v / np.linalg.norm(v)

    def embed_texts(self, texts):
        return np.stack([self._vec(t) for t in texts])

    def prompt_set_embedding(self, prompts):
        e = self.embed_texts(prompts).mean(0)
        return e / np.linalg.norm(e)

    def embed_images(self, images, batch_size=32):
        return np.stack([self._vec(str(np.asarray(im.resize((8, 8))).sum())) for im in images])


def textured_image(size=(400, 300), seed=0) -> Image.Image:
    rng = np.random.default_rng(seed)
    return Image.fromarray(rng.integers(0, 255, (size[1], size[0], 3), dtype=np.uint8))


# --- taxonomy ------------------------------------------------------------------
def test_every_material_has_stream_and_prompts():
    assert set(T.MATERIAL_TO_STREAM) == set(T.MATERIALS)
    assert set(T.MATERIAL_TO_STREAM.values()) <= set(T.STREAMS)
    assert set(T.MATERIAL_PROMPTS) == set(T.MATERIALS)
    assert all(T.MATERIAL_PROMPTS[m] for m in T.MATERIALS)


def test_source_maps_target_known_materials():
    for src, mapping in T.SOURCE_LABEL_MAP.items():
        for v in mapping.values():
            assert v is None or v in T.MATERIALS, (src, v)


def test_stream_rollup_is_noisy_or():
    probs = {m: 0.0 for m in T.MATERIALS}
    probs.update(plastic=0.5, paper_cardboard=0.5)
    s = T.streams_from_materials(probs)
    assert s["dry"] == pytest.approx(0.75)
    assert s["wet"] == 0.0


def test_category_suggestion():
    assert T.suggest_report_category({"construction_debris": 0.9}, {}) == "Construction waste"
    assert T.suggest_report_category({"wet": 1.0}, {"overflowing_bin": 0.8}) == "Overflowing garbage bin"
    assert T.suggest_report_category({"dry": 1.0}, {}) == "Garbage pile"


# --- quality ---------------------------------------------------------------------
def test_quality_flags_blank_dark_small():
    q = assess(Image.new("RGB", (100, 100), (5, 5, 5)))
    assert {"too_small", "too_dark", "blurry"} <= set(q.issues)
    assert assess(textured_image()).ok


# --- head ------------------------------------------------------------------------
def test_numpy_head_matches_torch(tmp_path):
    torch = pytest.importorskip("torch")
    from waste_cv.head import build_torch_head

    for hidden in (0, 16):
        net = build_torch_head(DIM, hidden).eval()
        meta = {"materials": T.MATERIALS, "trained_materials": [True] * len(T.MATERIALS)}
        save_head(net, tmp_path / f"h{hidden}", meta)
        x = np.random.default_rng(0).normal(size=(5, DIM)).astype(np.float32)
        ref = net(torch.tensor(x)).detach().numpy()
        got = NumpyHead(tmp_path / f"h{hidden}").logits(x)
        assert got.shape == (5, N_OUT)
        np.testing.assert_allclose(got, ref, atol=1e-4)


# --- pipeline --------------------------------------------------------------------
def test_pipeline_zeroshot_output_contract():
    pred = WastePredictor(StubEmbedder(), mode="zeroshot", crops=2)
    r = pred.predict(textured_image())
    assert set(r["materials"]) == set(T.MATERIALS)
    assert set(r["streams"]) == set(T.STREAMS)
    assert 0.0 <= r["waste_probability"] <= 1.0
    assert all(0.0 <= p <= 1.0 for p in r["materials"].values())
    assert set(r["materials_present"]) <= set(T.MATERIALS)
    assert not set(r["materials_present"]) & set(r["materials_possible"])
    assert set(r["streams_possible"]) <= set(T.STREAMS)
    assert set(r["attributes"]) == set(T.ATTRIBUTE_PROMPTS)
    if not r["is_waste"]:
        assert r["materials_present"] == [] and r["suggested_category"] is None


def test_untrained_materials_fall_back_to_zeroshot(tmp_path):
    torch = pytest.importorskip("torch")
    from waste_cv.head import build_torch_head

    trained = [m not in ("sanitary", "construction_debris") for m in T.MATERIALS]
    save_head(build_torch_head(DIM, 0).eval(), tmp_path / "head",
              {"materials": T.MATERIALS, "trained_materials": trained})
    pred = WastePredictor(StubEmbedder(), NumpyHead(tmp_path / "head"), {}, mode="head")
    emb = StubEmbedder().embed_images([textured_image()])
    zs = pred.zs.material_probs(emb)
    out = pred.material_scores(emb)
    for j, t in enumerate(trained):
        if not t:
            assert out[0, j] == pytest.approx(zs[0, j])


def test_head_mode_without_head_degrades_to_zeroshot():
    assert WastePredictor(StubEmbedder(), None, mode="ensemble").mode == "zeroshot"
