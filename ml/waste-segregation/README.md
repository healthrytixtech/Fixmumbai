# Waste segregation from photos: CV/ML prototype

A standalone prototype for PRI_SEHAT Pulse. Given a citizen's photo of a waste problem, it answers four questions:

1. **Is this a usable photo of waste at all?** (validity gate plus image-quality checks)
2. **Which materials are visible?** (multi-label: plastic, food, C&D debris, …)
3. **Which segregation streams are involved?** (wet / dry / sanitary / special-care / C&D)
4. **Which report category should be suggested?** (maps to the categories in `prisma/seed.ts`)

It is **not integrated** with the Next.js app yet. Integration and deployment come later (see the end of this file).

---

## 1. Approach

```
photo ──► quality check (blur / dark / size; numpy, no ML)
      ──► full image + 2×2 overlapping crops
      ──► SigLIP 2 image encoder (frozen) ──► 768-d embedding per view
                 │
                 ├─► zero-shot head: cos(material prompts) − cos(generic garbage prompts) ─► Platt-calibrated
                 ├─► trained head: small MLP on embeddings (multi-label BCE)
                 │        (materials with no training data fall back to zero-shot)
                 └─► ensemble = w·head + (1-w)·zero-shot   (w tuned on validation)
      ──► per material: max over views ─► per-material thresholds (F1-optimal on val)
                                         → materials_present  +  materials_possible (0.5…threshold)
      ──► noisy-OR roll-up materials → streams ─► category suggestion + bin advice
validity gate = mean(zero-shot "waste vs not-waste" prompts, head's is_waste output)
```

**Why this design:**

- **One frozen backbone, cheap heads.** A forward pass of SigLIP 2 gives one embedding that serves zero-shot labels, the trained head and the validity gate. The head trains in seconds on cached embeddings. Adding a label is a prompt edit (zero-shot) or a retrain that takes about 1 minute. You never re-train a CNN.
- **Zero-shot covers the gaps in public data.** No open dataset has labelled sanitary waste or Indian C&D debris. Text prompts give those labels some signal on day one.
- **Multi-label, not single-class.** Street piles are mixed. Every public classification dataset has one object per image, so the trained head learns *what a material looks like*. Multi-crop max-pooling then lets it find several materials in one pile photo.
- **Relative, calibrated zero-shot scores.** A material's zero-shot score is measured against generic "mixed garbage" prompts, so it fires only when the photo looks *more* like that material than like ordinary garbage. Absolute scores made sanitary, medical and C&D fire on 26–45% of street photos. Per-label Platt scaling plus per-label thresholds make the trained labels comparable. Labels without data are set to a false-positive rate of about 2%.
- **Ensemble weight capped at 0.8 for the head.** In-domain validation always prefers the head, but out of domain, keeping some zero-shot weight improved top-1 accuracy.
- **Everything ships as numpy at inference** except the image encoder, which can later be exported to ONNX for a CPU-only VPS.

### Taxonomy

| Stream (acted on by BMC) | Materials (what the model sees) |
|---|---|
| **wet** | `food_organic`, `garden_green` |
| **dry** | `plastic`, `paper_cardboard`, `metal`, `glass`, `textile`, `residual_dry` |
| **sanitary** | `sanitary` |
| **special_care** | `battery_ewaste`, `medical_hazardous` |
| **construction_debris** | `construction_debris` |

The streams follow India's Solid Waste Management Rules (wet / dry / sanitary / special-care), with C&D handled separately. Check the final taxonomy against BMC's SWM categories before going to production. Scene attributes (`burning`, `overflowing_bin`, `large_pile`) are scored zero-shot to feed severity later.

---

## 2. Datasets surveyed

| Dataset | Content | Size | Licence | Fit for us | Used here |
|---|---|---|---|---|---|
| **Garbage Dataset / "garbage-classification-v2"** ([paper](https://arxiv.org/html/2602.10500v1), HF mirror `omasteam/waste-garbage-management-dataset`) | single objects, 10 classes incl. battery, biological, clothes | ~19.7k | MIT (mirror) | good for materials, wrong domain | ✅ train |
| **RealWaste** ([UCI](https://archive.ics.uci.edu/dataset/908), HF `shahzaibvohra/realwaste`) | landfill items, 9 classes incl. food organics, vegetation | 4.75k | CC BY 4.0 | messier and closer to real; good cross-domain test | ✅ train / held-out test |
| **GIZ E-Waste Database** (HF `GIZ/E-Waste-Database`) | e-waste photos | 4.3k | CC BY 4.0 | special-care class | ✅ (600 sampled) |
| **Street-garbage** (HF `Shynuaa/Street-garbage`) | street garbage scenes, boxes | 1.56k | MIT (as stated; web-sourced images) | closest to citizen photos | ✅ gate test only |
| **Imagenette** (fast.ai ImageNet subset) | everyday non-waste images | 13k | ImageNet terms (research) | negatives for the validity gate | ✅ (garbage-truck class removed) |
| **TrashNet** (HF `garythung/trashnet`) | 6 classes on a white background | 2.5k | MIT | studio images; largely covered by GD | ❌ |
| **TACO** ([paper](https://arxiv.org/pdf/2003.06975)) | litter in the wild, segmentation, 60 classes | 1.5k imgs / 4.8k ann. | CC BY 4.0 | in-the-wild items, needs crop extraction | later |
| **DWSD**: Dense Waste Segmentation ([ScienceDirect](https://www.sciencedirect.com/science/article/pii/S2352340925000721)) | **Indian** dense garbage scenes (West Bengal), 14 classes | 784 imgs / 2.35k inst. | check | **most relevant domain**: use for Indian test/fine-tune | later |
| **Indian Waste Image Dataset** ([IEEE DataPort](https://ieee-dataport.org/documents/indian-waste-image-dataset-multi-class-object-detection-and-instance-segmentation)) | Indian waste, detection + segmentation | ? | CC BY 4.0 | Indian domain | later (needs IEEE account) |
| **GIGO** ([paper](https://www.dare.uva.nl/id/192879c8-f485-4fb4-86d4-17afd83ce4f9), [figshare](https://figshare.com/articles/media/GIGO_Garbage_in_Garbage_out_An_Urban_Garbage_Classification_Dataset/20750044)) | Amsterdam street-level, multi-label (garbage, bags, bulky, cardboard) | 25k | check | street-level multi-label, European | later |
| **StreetView-Waste** ([WACV 2026](https://streetview-waste.di.ubi.pt/)) | vehicle fisheye; containers + overflow segmentation | 36k | check | overflowing-bin signal | later |
| **MDWD** ([arXiv](https://arxiv.org/pdf/2608.00257)) | Malta street-level bagged waste, 5 classes | 3.7k | check | street detection | later |
| **ZeroWaste** ([arXiv](https://arxiv.org/pdf/2106.02740)) / **WaRP** | recycling-plant conveyor belts | 12k / 10k | CC BY-NC (ZeroWaste) | industrial, wrong domain | ❌ |
| **UAVVaste**, drone dumpsite sets | aerial | — | various | wrong viewpoint | ❌ |

Curated list for more: [AgaMiko/waste-datasets-review](https://github.com/AgaMiko/waste-datasets-review).

**Key gap:** there is **no public dataset of labelled sanitary waste, Indian C&D debris, or Indian street piles with material composition.** Your own citizen uploads, labelled by citizens or moderators, are the dataset that matters most.

## 3. Models surveyed

| Model | Type | Licence | Notes |
|---|---|---|---|
| **SigLIP 2** (`google/siglip2-base-patch16-224`, `-so400m-patch14-384`) | vision-language encoder | Apache-2.0 | **chosen backbone**: strong zero-shot, good linear-probe features, sigmoid loss suits multi-label |
| OpenCLIP ViT-L/14 | vision-language | MIT | one zero-shot municipal-waste study reports **76.3%** ([MDPI J. Imaging](https://www.mdpi.com/2313-4321/10/4/144)); prompt-sensitive |
| DINOv2 / DINOv3 | self-supervised encoder | Apache-2.0 / custom | excellent linear-probe features, but no text → no zero-shot (HF `galihkjaya/DINOv2-Garbage-Classification`) |
| Fine-tuned ViT classifiers on HF (`watersplash/waste-classification`, `yangy50/garbage-classification`, `tribber93/my-trash-classification`, `hlopez/ViT_waste_classifier`) | single-label classifiers | mostly unstated | the 94–98% they report is measured on **in-distribution studio images**; single-label; not usable for piles as-is |
| ConvNeXt-Tiny / EfficientNetV2 (timm) | CNN, full fine-tune | Apache-2.0 | phase-3 option once ≥3k local labels exist; ~50–150 ms on CPU |
| YOLOv8/YOLO11 (Ultralytics) | detector | **AGPL-3.0** ⚠ | licence problem for a hosted product |
| RT-DETR, YOLOX, Co-DETR | detector | Apache-2.0 | needs box labels; on ZeroWaste fine-tuned DETR-family models reach ~52 mAP ([robust-waste-detection](https://arxiv.org/pdf/2508.18799)) |
| OWLv2, Grounding DINO, YOLO-World | open-vocabulary detectors | Apache-2.0 | zero-shot waste detection is **weak** (7–14 mAP on ZeroWaste per the same paper); useful as label-assist only |

Published numbers that set expectations:

- Zero-shot vision-language models reach about 90% on TrashNet. Tip-Adapter with 10 labelled shots per class adds about 8 points macro-F1 ([Fraunhofer 2026](https://publica.fraunhofer.de/handle/publica/504222)).
- Models trained on one waste dataset transfer poorly to new settings (campus-bin study, [arXiv 2607.19535](https://arxiv.org/pdf/2607.19535)). Object-disjoint evaluation drops accuracy sharply ([arXiv 2611.30911](https://arxiv.org/pdf/2611.30911)).

**Measure on your own photos; don't trust leaderboard numbers.**

---

## 4. Results

Backbone `google/siglip2-base-patch16-224` (frozen), MLP head (512 hidden) on 14.4k training images, RTX 4050. Full reports: `artifacts/eval_report.md` (final model) and `artifacts/holdout/eval_report.md` (cross-domain run).

### 4a. Honest number: cross-domain (head trained without RealWaste, tested on all 4,752 RealWaste images)

This is the closest proxy for "new photos from a place the model hasn't seen."

| Mode | Top-1 material | Macro AP | Macro F1 | Stream F1 (wet / dry) |
|---|---|---|---|---|
| Zero-shot only | 0.56 | 0.66 | 0.49 | — |
| Trained head | 0.64 | 0.78 | 0.67 | — |
| **Ensemble (default)** | 0.64 | **0.79** | 0.65 | **0.83 / 0.86** |

Weak spots: `residual_dry` ("miscellaneous trash" is an ill-defined class; AP ≈ 0.2), `food_organic` (precision ≈ 0.5), and `textile` (recall ≈ 0.56).

### 4b. In-domain test split (final model, all sources): an upper bound, not what you'll see in Mumbai

| Test set | n | Top-1 | Macro AP | Macro F1 |
|---|---|---|---|---|
| Garbage Dataset | 1012 | 0.93 | 0.99 | 0.97 |
| RealWaste | 448 | 0.89 | 0.94 | 0.89 |
| GIZ e-waste | 68 | 0.97 | 1.00 | 1.00 |
| **All labelled waste** | 1528 | **0.92** | **0.98** | **0.94** |

Stream F1: wet 0.98 · dry 0.98 · special-care 0.95.

### 4c. Validity gate (waste vs. not-waste)

| Set | Accuracy |
|---|---|
| Imagenette (non-waste) | 0.99 correctly rejected |
| Street-garbage scenes (all waste) | 0.98 correctly accepted |
| Labelled waste test | 0.999 |

Zero-shot alone rejects single-object studio photos as "not waste" (34% accuracy on Garbage Dataset), so the trained gate is needed.

### 4d. Real street photos (288 Street-garbage images, no material labels)

How often each label fires. This is the false-positive check for labels that have no training data.

| Label | Absolute zero-shot (first version) | Relative-to-generic-garbage (current) |
|---|---|---|
| sanitary | 26% | 0% |
| medical_hazardous | 33% | 0% |
| construction_debris | 45% | 2.8% |
| residual_dry (trained) | 42% | 27% (expected: mixed street garbage) |
| plastic (trained) | 9% | 3.5% (**under-detects** on scenes) |

**What this means:**

- Trained materials are **under-detected on real street scenes**, because their thresholds come from clean studio images. The output therefore has a `materials_possible` tier (0.5 ≤ p < threshold), which the UI should show as "possibly contains…".
- The zero-shot-only labels are now conservative. They will miss some real sanitary, medical and C&D cases, and nothing can measure their recall until local labels exist.

### 4e. Speed and memory

| Setup | Full image only | + 2×2 crops (5 views) |
|---|---|---|
| RTX 4050 (fp16), warm | ~120 ms | ~180 ms |
| CPU, 4 threads, PyTorch fp32 (VPS-like) | ~550 ms | ~2.2 s |

Times include decoding, the quality check and preprocessing; the first call after load is slower (warm-up).

The process uses about 1.2–1.5 GB of RAM with the model loaded. For the VPS, use the full image only, or export to ONNX int8, which typically gives a 2–3× CPU speed-up.

### 4f. Spot checks (wizard sample photos plus street images; reviewed by eye)

| Photo | Prediction | Verdict |
|---|---|---|
| Beach: plastic and glass bottles | present: plastic · streams: dry | ✅ (glass missed at threshold) |
| Overflowing bin of cups and packaging | possible: plastic, food · category: Overflowing garbage bin | ✅ category · materials only "possible" |
| Heap of bottles and cans | present: plastic, metal · possible: glass | ✅ |
| Night: bagged garbage plus bulky items | present: construction_debris | ❌ should be mixed / dry |
| A few items of litter on mulch | present: residual_dry | ✅ (missed leaves) |

Review 48 street images visually: `artifacts/street_review.html`.

---

## 5. How to run

```bash
cd ml/waste-segregation
python3 -m venv .venv && source .venv/bin/activate
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128   # or /whl/cpu
pip install -r requirements.txt

python scripts/prepare_data.py            # downloads ~2 GB, writes data/manifest.jsonl
python scripts/embed.py                   # caches SigLIP embeddings (~3 min on RTX 4050)
python scripts/train_head.py --holdout realwaste   # honest cross-domain run
python scripts/evaluate.py                # → artifacts/eval_report.md
python scripts/train_head.py              # final head on all sources
python scripts/predict.py some_photo.jpg  # JSON
python scripts/predict.py data/images/street --limit 60 --html artifacts/street_review.html
python scripts/serve.py                   # FastAPI on :8000, POST /predict
pytest -q                                 # unit tests (no model download)
```

Zero-shot only (no data or training needed): `python scripts/predict.py photo.jpg --mode zeroshot`.

## 6. Limitations

- **Only the visible surface.** Buried items can't be seen. Treat the output as an *estimate of visible composition*, never as an audit.
- **Domain gap.** Training images are mostly single objects on clean or landfill backgrounds, while Mumbai street piles are wet, mixed, occluded and shot on cheap phones, often at night or in monsoon light. Expect lower accuracy than the test numbers below until local data is added.
- **`sanitary`, `medical_hazardous`, `construction_debris` and `garden_green` (partly)** have no or little public training data. They are zero-shot only, so treat them as "possible."
- **No counting, volume or weight.** `large_pile` is a coarse zero-shot attribute.
- **The validity gate** is trained against generic ImageNet negatives. Clean-street photos, selfies taken at a dump site and screenshots need local negatives.
- **Licences:** the Street-garbage images are web-sourced, so use them for evaluation only. Check DWSD, GIGO and the other "check" datasets before training a production model on them.

## 7. Path to production (later)

1. Label about 500 real citizen photos from `UPLOADS_DIR/waste` as a **frozen Mumbai test set**, plus 2–3k more for training. Pre-label them with this model in Label Studio.
2. Retrain the head with local data (it takes minutes). If the head plateaus, fine-tune the last blocks of SigLIP or a ConvNeXt-Tiny.
3. Export the SigLIP vision tower to ONNX (int8) so it runs CPU-only. Serve it from a small Python sidecar container; the Next.js app calls it with a 3 s timeout and a feature flag. The report flow must never depend on it.
4. Store `{model_version, probabilities, citizen accepted?, moderator correction}` for every prediction. This becomes the training data for the next model.
