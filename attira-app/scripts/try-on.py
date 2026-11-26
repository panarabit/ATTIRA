"""Local ATTIRA try-on worker. One JSON request and one JSON response per line."""
from base64 import b64decode, b64encode
from contextlib import redirect_stdout
from io import BytesIO
import json
import os
from pathlib import Path
import sys
import traceback

from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = 2_000_000
ROOT = Path(__file__).resolve().parent.parent
WEIGHTS = ROOT / ".tryon" / "weights"
CATEGORIES = {
    "dress": ("one-pieces",),
    "jumpsuit": ("one-pieces",),
    "suit": ("bottoms", "tops"),
    "blazer": ("tops",),
    "shirt": ("tops",),
    "trousers": ("bottoms",),
}
pipeline = None


def model():
    global pipeline
    if pipeline is None:
        import torch
        from fashn_vton import TryOnPipeline
        from fashn_vton.pipeline import DWposeDetector, FashnHumanParser

        if not torch.cuda.is_available():
            raise RuntimeError("CUDA is unavailable")

        class DesktopPipeline(TryOnPipeline):
            def _setup_pose_model(self):
                self.pose_model = DWposeDetector(checkpoints_dir=str(WEIGHTS / "dwpose"), device="cpu")

            def _setup_hp_model(self):
                self.hp_model = FashnHumanParser(model_id=str(WEIGHTS / "parser"), device="cpu")

        pipeline = DesktopPipeline(weights_dir=str(WEIGHTS), device="cuda")
        torch.cuda.empty_cache()
    return pipeline


def keep_face(person, dressed, preserve_above):
    # FASHN removes its letterbox. Align the output to the source aspect ratio first.
    fitted = dressed.resize(person.size, Image.Resampling.LANCZOS)
    height = person.height
    transition = max(2, round(height * 0.01))
    edge = round(height * preserve_above)
    mask = Image.new("L", (1, height))
    # Finish the blend above the shoulders so the old neckline does not show through.
    mask.putdata([max(0, min(255, round((edge - y) * 255 / transition))) for y in range(height)])
    return Image.composite(person, fitted, mask.resize(person.size))


# The demo catalog has these four product shots. Retain their real material and color.
ACCESSORIES = {
    "bag": ((28, 97), (333, 97), (336, 247), (319, 251), (39, 251), (25, 242)),
    "jewelry": ((114, 51), (150, 51), (150, 94), (139, 112), (150, 217), (153, 243), (142, 262),
                (120, 262), (110, 245), (111, 219), (124, 110), (117, 95)),
    "tie": ((13, 149), (47, 147), (63, 94), (123, 115), (161, 143), (194, 145),
            (235, 117), (294, 94), (312, 146), (344, 151), (347, 201), (314, 202),
            (301, 264), (243, 242), (198, 214), (160, 213), (111, 243), (53, 266),
            (43, 205), (13, 201)),
    "cufflinks": ((46, 144), (89, 136), (94, 127), (111, 129), (120, 135), (154, 133),
                  (160, 147), (175, 157), (181, 229), (63, 240), (63, 169), (47, 161)),
}


def apply_accessory(person, garment, cut, marks):
    points = {"bag": marks["wrists"][:1], "jewelry": marks["ears"], "tie": [marks["neck"]],
              "cufflinks": marks["wrists"]}[cut]
    if not points:
        raise ValueError("missing_anchor")
    rgb = garment.resize((358, 358))
    mask = Image.new("L", rgb.size)
    ImageDraw.Draw(mask).polygon(ACCESSORIES[cut], fill=255)
    rgb.putalpha(mask)
    patch = rgb.crop(mask.getbbox())
    relative_width = {"bag": 0.52, "jewelry": 0.065, "tie": 0.33, "cufflinks": 0.085}[cut]
    width = max(2, round(marks["shoulderWidth"] * person.width * relative_width))
    patch = patch.resize((width, max(2, round(width * patch.height / patch.width))), Image.Resampling.LANCZOS)
    output = person.copy()
    for point in points:
        x = round(point["x"] * person.width - patch.width / 2)
        y = round(point["y"] * person.height - patch.height / 2)
        if cut in ("jewelry", "bag"):
            y += patch.height // 2
        output.paste(patch, (x, y), patch)
    return output


def render(job):
    with Image.open(BytesIO(b64decode(job["photo"], validate=True)), formats=["JPEG"]) as source:
        person = source.convert("RGB")
    with Image.open(ROOT / "public" / job["asset"].lstrip("/")) as source:
        garment = source.convert("RGB")
    cut = job["cut"]
    if cut in ACCESSORIES:
        output = apply_accessory(person, garment, cut, job["marks"])
    else:
        output = person
        for category in CATEGORIES[cut]:
            output = model()(
                output, garment, category=category, garment_photo_type="model",
                num_timesteps=int(os.getenv("ATTIRA_TRYON_STEPS", "22")),
            ).images[0]
        output = keep_face(person, output, job["marks"]["preserveAbove"])
    buffer = BytesIO()
    output.save(buffer, format="PNG")
    return b64encode(buffer.getvalue()).decode("ascii")


for line in sys.stdin:
    try:
        with redirect_stdout(sys.stderr):
            result = {"image": render(json.loads(line))}
    except ValueError as error:
        if str(error) == "missing_anchor":
            result = {"error": "missing_anchor"}
        else:
            traceback.print_exc(file=sys.stderr)
            result = {"error": "generation_failed"}
    except Exception:
        traceback.print_exc(file=sys.stderr)
        result = {"error": "generation_failed"}
    print(json.dumps(result), flush=True)
    del line, result
