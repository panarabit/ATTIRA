"""Local ATTIRA try-on worker with JSON-line progress and one result per request."""
from base64 import b64decode, b64encode
from contextlib import redirect_stdout
from io import BytesIO
from importlib import import_module
import json
import os
from pathlib import Path
import sys
import traceback
from unittest.mock import patch

from PIL import Image, ImageChops, ImageDraw, ImageFilter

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
    "skirt": ("bottoms",),
}
pipeline = None


def model():
    global pipeline
    if pipeline is None:
        import torch
        from fashn_vton import TryOnPipeline
        from fashn_vton.pipeline import DWposeDetector, FashnHumanParser
        engine = import_module("fashn_vton.pipeline")

        if not torch.cuda.is_available():
            raise RuntimeError("CUDA is unavailable")

        class DesktopPipeline(TryOnPipeline):
            progress = None

            def _setup_pose_model(self):
                self.pose_model = DWposeDetector(checkpoints_dir=str(WEIGHTS / "dwpose"), device="cpu")

            def _setup_hp_model(self):
                self.hp_model = FashnHumanParser(model_id=str(WEIGHTS / "parser"), device="cpu")

            def _sample(self, **kwargs):
                def observed_steps(steps, total, **_):
                    for index, step in enumerate(steps, 1):
                        yield step
                        if self.progress:
                            self.progress(index, total)

                # The desktop worker handles one request at a time.
                with patch.object(engine, "tqdm", observed_steps):
                    return super()._sample(**kwargs)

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


def load_garment(asset):
    with Image.open(ROOT / "public" / asset.lstrip("/")) as source:
        if asset.startswith("/images/catalog/"):
            cutout = source.convert("RGBA")
            image = Image.new("RGB", cutout.size, "#eeeeee")
            image.paste(cutout, (0, 0), cutout)
            return image, "flat-lay"
        return source.convert("RGB"), "model"


def load_layered_top(shirt, jacket):
    def cutout(item, part):
        asset = item["asset"]
        if not asset.startswith("/images/catalog/"):
            asset = f"/images/fitting/{item['id']}-{part}.webp"
        with Image.open(ROOT / "public" / asset.lstrip("/")) as image:
            return image.convert("RGBA")

    outer = cutout(jacket, "outer")
    inner = cutout(shirt, "upper")
    width, height = outer.size
    inner_width = round(width * 0.73)
    inner_height = round(inner.height * inner_width / inner.width)
    inner = inner.resize((inner_width, inner_height), Image.Resampling.LANCZOS)
    shirt_layer = Image.new("RGBA", outer.size)
    shirt_layer.paste(inner, ((width - inner_width) // 2, -round(0.025 * height)))

    # Condition the model on both garments at once. Keep the shirt between the jacket lapels.
    opening = Image.new("L", outer.size)
    outline = [(0.34, 0), (0.66, 0), (0.59, 0.30), (0.51, 0.54), (0.42, 0.30)]
    ImageDraw.Draw(opening).polygon([(x * width, y * height) for x, y in outline], fill=255)
    opening = opening.filter(ImageFilter.GaussianBlur(max(1, width * 0.006)))
    shirt_layer.putalpha(ImageChops.multiply(shirt_layer.getchannel("A"), opening))
    reference = Image.new("RGB", outer.size, "#eeeeee")
    reference.paste(outer, (0, 0), outer)
    reference.paste(shirt_layer, (0, 0), shirt_layer)
    return reference, "flat-lay"


def keep_companion(original, dressed, waist, category):
    fitted = dressed.resize(original.size, Image.Resampling.LANCZOS)
    height = original.height
    edge = height * (waist if category == "bottoms" else waist + 0.07)
    transition = max(4, round(height * 0.019))
    sign = 1 if category == "bottoms" else -1
    mask = Image.new("L", (1, height))
    mask.putdata([max(0, min(255, round(128 + sign * (y - edge) * 255 / transition)))
                  for y in range(height)])
    return Image.composite(fitted, original, mask.resize(original.size))


def render(job, report):
    with Image.open(BytesIO(b64decode(job["photo"], validate=True)), formats=["JPEG"]) as source:
        person = source.convert("RGB")
    items = job.get("items") or [job]
    if len(items) == 1 and items[0]["cut"] in ACCESSORIES:
        item = items[0]
        garment, _ = load_garment(item["asset"])
        output = apply_accessory(person, garment, item["cut"], job["marks"])
    else:
        report(4, "Preparando el generador local…")
        generator = model()
        steps = min(50, max(12, int(os.getenv("ATTIRA_TRYON_STEPS", "22"))))
        shirt = next((item for item in items if item["cut"] == "shirt"), None)
        jacket = next((item for item in items if item["cut"] in ("blazer", "suit")), None)
        tasks = [
            (item, category)
            for item in items
            if item is not shirt or jacket is None
            for category in CATEGORIES[item["cut"]]
        ]
        tasks.sort(key=lambda task: task[1] != "bottoms")
        waist = job["marks"].get("frame", {}).get("waist", {}).get("y", 0.49)
        mixed = len({category for _, category in tasks}) > 1
        output = person
        for index, (item, category) in enumerate(tasks):
            name = item.get("name") or "prenda"
            if item is jacket and shirt is not None and category == "tops":
                garment, photo_type = load_layered_top(shirt, jacket)
                name += f" con {shirt['name']}"
            else:
                garment, photo_type = load_garment(item["asset"])
            label = f"Generando {name}"
            report(round(7 + index * 87 / len(tasks)), label + "…")
            generator.progress = lambda step, total: report(
                round(7 + 87 * (index + step / max(1, total)) / len(tasks)),
                label + f" · paso {step} de {total}",
            )
            try:
                dressed = generator(output, garment, category=category, garment_photo_type=photo_type,
                                    num_timesteps=steps).images[0]
            finally:
                generator.progress = None
            output = keep_companion(output, dressed, waist, category) if mixed else dressed
        report(97, "Conservando el rostro y preparando la imagen…")
        output = keep_face(person, output, job["marks"]["preserveAbove"])
    buffer = BytesIO()
    output.save(buffer, format="PNG")
    return b64encode(buffer.getvalue()).decode("ascii")


transport = sys.stdout


def report(value, message):
    print(json.dumps({"progress": {"value": value, "message": message}}), file=transport, flush=True)


for line in sys.stdin:
    try:
        with redirect_stdout(sys.stderr):
            result = {"image": render(json.loads(line), report)}
    except ValueError as error:
        if str(error) == "missing_anchor":
            result = {"error": "missing_anchor"}
        else:
            traceback.print_exc(file=sys.stderr)
            result = {"error": "generation_failed"}
    except Exception:
        traceback.print_exc(file=sys.stderr)
        result = {"error": "generation_failed"}
    print(json.dumps(result), file=transport, flush=True)
    del line, result
