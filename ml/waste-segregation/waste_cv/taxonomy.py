"""Label taxonomy for waste segregation.

Two levels:

* MATERIALS - fine-grained, visually learnable labels. Public datasets map onto these.
* STREAMS   - the segregation streams a municipality acts on. Each material rolls up to
              exactly one stream. Streams follow India's Solid Waste Management Rules
              (wet / dry / sanitary / special-care) plus construction & demolition (C&D)
              debris, which BMC handles through a separate cell.

Prediction is MULTI-LABEL: a street pile photo usually contains several materials, so each
label gets an independent probability; they do not sum to 1.
"""
from __future__ import annotations

# ---------------------------------------------------------------------------
# Materials (fine labels). Order is the model's output order - do not reorder
# without retraining heads.
# ---------------------------------------------------------------------------
MATERIALS: list[str] = [
    "food_organic",        # food scraps, vegetable/fruit peels, cooked food
    "garden_green",        # leaves, branches, grass, flowers
    "plastic",             # bags, bottles, wrappers, containers
    "paper_cardboard",     # paper, newspaper, cartons, boxes
    "metal",               # cans, tins, foil, scrap
    "glass",               # bottles, jars, broken glass
    "textile",             # clothes, shoes, fabric
    "residual_dry",        # mixed non-recyclable dry trash (styrofoam, multilayer packs, dust)
    "sanitary",            # diapers, sanitary pads, tissues, masks
    "battery_ewaste",      # batteries, electronics, cables, bulbs
    "medical_hazardous",   # syringes, medicine strips, paint/chemical containers
    "construction_debris", # rubble, bricks, concrete, tiles, sand
]

STREAMS: list[str] = ["wet", "dry", "sanitary", "special_care", "construction_debris"]

MATERIAL_TO_STREAM: dict[str, str] = {
    "food_organic": "wet",
    "garden_green": "wet",
    "plastic": "dry",
    "paper_cardboard": "dry",
    "metal": "dry",
    "glass": "dry",
    "textile": "dry",
    "residual_dry": "dry",
    "sanitary": "sanitary",
    "battery_ewaste": "special_care",
    "medical_hazardous": "special_care",
    "construction_debris": "construction_debris",
}

STREAM_INFO: dict[str, dict[str, str]] = {
    "wet": {"bin": "Green bin", "advice": "Biodegradable - compost or wet-waste collection."},
    "dry": {"bin": "Blue bin", "advice": "Recyclable/dry - keep clean and dry for the dry-waste collector."},
    "sanitary": {"bin": "Wrapped, marked bag", "advice": "Wrap in paper, mark with a red cross, hand over separately."},
    "special_care": {"bin": "Special-care / hazardous drop-off", "advice": "Never mix: batteries, e-waste, medicines, chemicals."},
    "construction_debris": {"bin": "C&D debris collection", "advice": "Report to the ward C&D cell; not collected with household waste."},
}

# ---------------------------------------------------------------------------
# Zero-shot prompts. Several phrasings per label (prompt ensembling) reduce
# sensitivity to wording. Phrased for street/pile scenes, not studio shots.
# ---------------------------------------------------------------------------
MATERIAL_PROMPTS: dict[str, list[str]] = {
    "food_organic": [
        "a photo of rotting food waste and vegetable peels",
        "a photo of garbage with leftover food scraps",
        "a photo of organic kitchen waste dumped on the street",
    ],
    "garden_green": [
        "a photo of a pile of dry leaves and cut branches",
        "a photo of garden waste with grass and tree trimmings",
    ],
    "plastic": [
        "a photo of plastic bags and plastic bottles in garbage",
        "a photo of plastic wrappers and plastic waste",
        "a photo of a heap of plastic trash",
    ],
    "paper_cardboard": [
        "a photo of cardboard boxes and paper waste",
        "a photo of discarded newspapers and cartons",
    ],
    "metal": [
        "a photo of metal cans and scrap metal waste",
        "a photo of discarded tin cans and aluminium",
    ],
    "glass": [
        "a photo of glass bottles and broken glass in garbage",
        "a photo of discarded glass jars and bottles",
    ],
    "textile": [
        "a photo of discarded old clothes and shoes",
        "a photo of fabric and textile waste",
    ],
    "residual_dry": [
        "a photo of mixed dry trash and litter",
        "a photo of thermocol, styrofoam and packaging litter",
    ],
    "sanitary": [
        "a photo of used diapers and sanitary pads in garbage",
        "a photo of used tissues and face masks thrown away",
    ],
    "battery_ewaste": [
        "a photo of discarded batteries",
        "a photo of electronic waste, old circuit boards and cables",
        "a photo of broken electronics and appliances dumped as waste",
    ],
    "medical_hazardous": [
        "a photo of medical waste with syringes and medicine strips",
        "a photo of discarded paint cans and chemical containers",
    ],
    "construction_debris": [
        "a photo of construction debris, broken bricks and concrete rubble",
        "a photo of a pile of building rubble, sand and broken tiles",
        "a photo of demolition waste dumped on the roadside",
    ],
}

# Baseline for zero-shot material scores. A material's zero-shot logit is measured
# *relative to* the best of these, so a label only fires when the photo looks more like
# that material than like ordinary mixed garbage. Without this, any messy pile scored
# high for sanitary / medical / C&D (26-45% of street photos in testing).
GENERIC_WASTE_PROMPTS: list[str] = [
    "a photo of a pile of mixed household garbage",
    "a photo of garbage bags dumped on the street",
    "a photo of litter scattered on the ground",
    "a photo of an overflowing garbage bin",
]

# Validity gate: is there waste in the photo at all?
WASTE_PROMPTS: list[str] = [
    "a photo of a garbage dump",
    "a photo of trash and litter on the street",
    "a photo of an overflowing garbage bin",
    "a photo of waste items",
    "a photo of a pile of rubbish",
]
NOT_WASTE_PROMPTS: list[str] = [
    "a selfie of a person",
    "a photo of a clean street",
    "a photo of a building",
    "a photo of a landscape",
    "a photo of an animal",
    "a screenshot of a phone screen",
    "a photo of a vehicle",
    "a photo of food on a plate",
    "a photo of a room interior",
    "a blank dark photo",
]

# Scene attributes (useful later for severity scoring).
ATTRIBUTE_PROMPTS: dict[str, tuple[list[str], list[str]]] = {
    # attribute: (positive prompts, negative prompts)
    "burning": (
        ["a photo of garbage burning with smoke and fire"],
        ["a photo of garbage without fire or smoke"],
    ),
    "overflowing_bin": (
        ["a photo of an overflowing garbage bin with waste spilling around it"],
        ["a photo of garbage with no bin", "a photo of a tidy closed garbage bin"],
    ),
    "large_pile": (
        ["a photo of a huge garbage dump covering a large area"],
        ["a photo of a few pieces of litter"],
    ),
}

# ---------------------------------------------------------------------------
# Mapping to the existing PRI_SEHAT Pulse report categories (prisma/seed.ts).
# Used only to *suggest* a category; the citizen confirms.
# ---------------------------------------------------------------------------
def suggest_report_category(streams: dict[str, float], attributes: dict[str, float]) -> str:
    if streams.get("construction_debris", 0) >= 0.5:
        return "Construction waste"
    if attributes.get("overflowing_bin", 0) >= 0.75:  # uncalibrated zero-shot attribute; 0.5 fired on bin-less piles
        return "Overflowing garbage bin"
    if attributes.get("large_pile", 0) >= 0.6:
        return "Open dumping"
    return "Garbage pile"


# ---------------------------------------------------------------------------
# Source dataset label -> material mappings. A source label mapping to None is dropped.
# ---------------------------------------------------------------------------
SOURCE_LABEL_MAP: dict[str, dict[str, str | None]] = {
    # omasteam/waste-garbage-management-dataset (MIT) - mirror of the 10-class "Garbage Dataset"
    "garbage10": {
        "battery": "battery_ewaste",
        "biological": "food_organic",
        "cardboard": "paper_cardboard",
        "clothes": "textile",
        "glass": "glass",
        "metal": "metal",
        "paper": "paper_cardboard",
        "plastic": "plastic",
        "shoes": "textile",
        "trash": "residual_dry",
    },
    # RealWaste (CC BY 4.0) - labels come from the file-name prefix
    "realwaste": {
        "Cardboard": "paper_cardboard",
        "Food Organics": "food_organic",
        "Glass": "glass",
        "Metal": "metal",
        "Miscellaneous Trash": "residual_dry",
        "Paper": "paper_cardboard",
        "Plastic": "plastic",
        "Textile Trash": "textile",
        "Vegetation": "garden_green",
    },
    # GIZ/E-Waste-Database (CC BY 4.0) - every image is e-waste
    "giz_ewaste": {"*": "battery_ewaste"},
}


def streams_from_materials(material_probs: dict[str, float]) -> dict[str, float]:
    """Noisy-OR roll-up: P(stream present) = 1 - prod(1 - P(material present))."""
    out = {s: 0.0 for s in STREAMS}
    keep = {s: 1.0 for s in STREAMS}
    for m, p in material_probs.items():
        s = MATERIAL_TO_STREAM[m]
        keep[s] *= 1.0 - float(p)
    for s in STREAMS:
        out[s] = 1.0 - keep[s]
    return out
