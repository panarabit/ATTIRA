"""Bake two adult fitting bodies from the pinned MakeHuman CC0 graphics assets."""

from collections import defaultdict
import json
from pathlib import Path
import struct
from urllib.request import urlopen

import numpy as np

COMMIT = "a8bc2d54ff0ac92e78ff71431b1023eda42bf482"
SOURCE = f"https://raw.githubusercontent.com/makehumancommunity/makehuman/{COMMIT}/makehuman/data/"
OUTPUT = Path(__file__).resolve().parents[1] / "src/features/fitting/mannequin-cc0.bin"
PARTS = ("body", "helper-tights", "helper-l-eye", "helper-r-eye")


def download(relative):
    with urlopen(SOURCE + relative, timeout=45) as response:
        return response.read().decode("utf-8")


def parse_mesh():
    vertices, faces, group = [], defaultdict(list), ""
    for line in download("3dobjs/base.obj").splitlines():
        if line.startswith("v "):
            vertices.append([float(value) for value in line.split()[1:]])
        elif line.startswith("g "):
            group = line[2:]
        elif line.startswith("f ") and group in PARTS:
            face = [int(value.split("/")[0]) - 1 for value in line.split()[1:]]
            for i in range(1, len(face) - 1):
                faces[group].extend((face[0], face[i], face[i + 1]))
    return np.array(vertices), faces


def rotation(axis, radians):
    c, s = np.cos(radians), np.sin(radians)
    if axis == "z":
        return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def bake(base, rig, weights, gender, body_ids, forearm_mix=1):
    vertices = base.copy()
    for ancestry in ("african", "asian", "caucasian"):
        target = download(f"targets/macrodetails/{ancestry}-{gender}-young.target")
        for line in target.splitlines():
            if line and not line.startswith("#"):
                index, *offset = line.split()
                vertices[int(index)] += np.array(offset, dtype=float) / 3

    def joint(bone):
        return vertices[rig["joints"][rig["bones"][bone]["head"]]].mean(axis=0)

    posed, total, arm = np.zeros_like(vertices), np.zeros(len(vertices)), np.zeros(len(vertices))
    pose = {}
    for side, sign in (("L", 1), ("R", -1)):
        shoulder, elbow = (joint(name + "." + side) for name in ("upperarm01", "lowerarm01"))
        upper = rotation("z", -sign * 0.47)
        lower = rotation("x", 0.87 * forearm_mix) @ rotation("z", -sign * 0.09)
        pose[side] = (shoulder, elbow, upper, lower)

    for name, entries in weights.items():
        if not entries:
            continue
        ids, amounts = np.array(entries).T
        ids = ids.astype(int)
        points = vertices[ids]
        name_part, _, side = name.partition(".")
        if name_part.startswith(("upperarm", "lowerarm", "wrist", "metacarpal", "finger")):
            shoulder, elbow, upper, lower = pose[side]
            if not name_part.startswith("upperarm"):
                points = (points - elbow) @ lower.T + elbow
            points = (points - shoulder) @ upper.T + shoulder
            arm[ids] += amounts
        posed[ids] += points * amounts[:, None]
        total[ids] += amounts

    # Some internal accessory vertices have no skin weights.
    present = total > 0.001
    posed[present] /= total[present, None]
    posed[~present] = vertices[~present]
    arm[present] /= total[present]

    floor, ceiling = posed[body_ids, 1].min(), posed[body_ids, 1].max()
    height = 166 if gender == "female" else 178
    scale = height / (ceiling - floor)
    posed[:, 1] -= floor
    posed[:, 2] -= 0.35
    posed *= scale
    # Bring the ankles closer together in the fitting stance.
    stance = np.clip((height * 0.48 - posed[:, 1]) / (height * 0.48), 0, 1)
    posed[:, 0] *= 1 - stance * 0.36 * (1 - arm)
    return posed, arm


def main():
    base, faces = parse_mesh()
    rig = json.loads(download("rigs/default.mhskel"))
    weights = json.loads(download("rigs/default_weights.mhw"))["weights"]
    used = sorted(set().union(*faces.values()))
    index = {original: compact for compact, original in enumerate(used)}
    bodies, masks = zip(*(bake(base, rig, weights, gender, list(set(faces["body"]))) for gender in ("female", "male")))
    payload = bytearray(struct.pack("<5I", len(used), *(len(faces[name]) for name in PARTS)))
    for body in bodies:
        payload.extend(np.asarray(body[used], dtype="<f4").tobytes())
    payload.extend(np.asarray(masks[0][used], dtype="<f4").tobytes())
    for part in PARTS:
        payload.extend(np.asarray([index[i] for i in faces[part]], dtype="<u2").tobytes())
    OUTPUT.write_bytes(payload)
    print(f"{OUTPUT.name}: {len(used)} vertices, {len(payload)} bytes")


if __name__ == "__main__":
    main()
