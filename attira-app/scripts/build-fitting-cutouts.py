"""Extract transparent photo-fitting layers from the existing catalog photographs."""

import os
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

os.environ["HF_HUB_OFFLINE"] = "1"
from fashn_human_parser import FashnHumanParser

ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / "public/images"
OUTPUT = IMAGES / "fitting"
MODELS = [
    ("vestido-amatista", "full"), ("vestido-esmeralda", "full"), ("vestido-nocturno", "full"),
    ("midi-perla", "full"), ("midi-rosa", "full"), ("vestido-iris", "full"),
    ("sastre-marfil", "suit"), ("vestido-alba", "full"), ("midi-azul", "full"),
    ("vestido-ciruela", "full"), ("mono-cacao", "full"), ("vestido-olivo", "full"),
    ("esmoquin-medianoche", "suit"), ("traje-arena", "suit"), ("traje-atlantico", "suit"),
    ("traje-grafito", "suit"), ("blazer-borgona", "outer"), ("camisa-nacar", "upper"),
    ("pantalon-pizarra", "lower"), ("traje-olivo", "suit"),
]
# Product silhouettes on the square source photographs, in catalog order.
ACCESSORIES = [
    ("clutch-luz", ((28, 97), (333, 97), (336, 247), (319, 251), (39, 251), (25, 242))),
    ("aretes-gota", ((114, 51), (150, 51), (150, 94), (139, 112), (150, 217), (153, 243),
                   (142, 262), (120, 262), (110, 245), (111, 219), (124, 110), (117, 95))),
    ("pajarita-noche", ((13, 149), (47, 147), (63, 94), (123, 115), (161, 143), (194, 145),
                       (235, 117), (294, 94), (312, 146), (344, 151), (347, 201), (314, 202),
                       (301, 264), (243, 242), (198, 214), (160, 213), (111, 243), (53, 266),
                       (43, 205), (13, 201))),
    ("gemelos-plata", ((46, 144), (89, 136), (94, 127), (111, 129), (120, 135), (154, 133),
                      (160, 147), (175, 157), (181, 229), (63, 240), (63, 169), (47, 161))),
]
LABELS = {"upper": (3,), "outer": (3,), "full": (3, 4, 5, 6)}


def load(index):
    with Image.open(IMAGES / f"model-{index:02}.jpg") as image:
        return image.convert("RGB")


def save(image, mask, key, area):
    bounds = mask.getbbox()
    if not bounds:
        raise ValueError(f"Empty photo layer: {key}/{area}")
    image.putalpha(mask)
    image.crop(bounds).save(OUTPUT / f"{key}-{area}.webp", quality=88, method=6)


def main():
    OUTPUT.mkdir(exist_ok=True)
    parser = FashnHumanParser(model_id=str(ROOT / ".tryon/weights/parser"), device="cpu")
    for index, (key, area) in enumerate(MODELS, 1):
        if area == "lower":
            continue
        image = load(index)
        labels = parser.predict(np.asarray(image))
        for layer in (("outer",) if area == "suit" else (area,)):
            binary = np.isin(labels, LABELS[layer]).astype(np.uint8)
            count, components, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
            if count <= 1:
                raise ValueError(f"Unrecognized section: {key}/{layer}")
            largest = stats[1:, cv2.CC_STAT_AREA].max()
            selected = np.flatnonzero(stats[:, cv2.CC_STAT_AREA] >= max(12, largest * 0.075))
            alpha = np.isin(components, selected[selected != 0]).astype(np.uint8) * 255
            alpha = cv2.GaussianBlur(alpha, (3, 3), 0.48)
            save(image.copy(), Image.fromarray(alpha), key, layer)
        print(key, flush=True)
    for index, (key, outline) in enumerate(ACCESSORIES, 21):
        image = load(index).resize((358, 358), Image.Resampling.LANCZOS)
        mask = Image.new("L", image.size)
        ImageDraw.Draw(mask).polygon(outline, fill=255)
        save(image, mask, key, "accessory")


if __name__ == "__main__":
    main()
