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
            faces[group].append(face)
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


def subdivide(faces, source):
    """One Catmull–Clark pass on the original quads, including the arm weights."""
    used = sorted({vertex for face in faces for vertex in face})
    vertices = source[used]
    local = {vertex: index for index, vertex in enumerate(used)}
    polygons = [[local[vertex] for vertex in face] for face in faces]
    centers = np.array([vertices[face].mean(axis=0) for face in polygons])
    edges, nearby_faces, neighbors = defaultdict(list), defaultdict(list), defaultdict(set)
    for face_index, face in enumerate(polygons):
        for a, b in zip(face, face[1:] + face[:1]):
            edges[tuple(sorted((a, b)))].append(face_index)
            nearby_faces[a].append(face_index)
            neighbors[a].add(b)
            neighbors[b].add(a)
    boundary = defaultdict(list)
    edge_points, edge_indices = [], {}
    for (a, b), memberships in edges.items():
        mean = (vertices[a] + vertices[b]) / 2
        if len(memberships) == 2:
            mean = (vertices[a] + vertices[b] + centers[memberships].sum(axis=0)) / 4
        else:
            boundary[a].append(b)
            boundary[b].append(a)
        edge_indices[(a, b)] = len(vertices) + len(edge_points)
        edge_points.append(mean)
    smoothed = vertices.copy()
    for index, point in enumerate(vertices):
        if len(boundary[index]) == 2:
            smoothed[index] = (6 * point + vertices[boundary[index]].sum(axis=0)) / 8
        elif not boundary[index]:
            count = len(neighbors[index])
            faces_mean = centers[nearby_faces[index]].mean(axis=0)
            edges_mean = (point + vertices[sorted(neighbors[index])].mean(axis=0)) / 2
            smoothed[index] = (faces_mean + 2 * edges_mean + (count - 3) * point) / count
    triangles = []
    for face_index, face in enumerate(polygons):
        center = len(vertices) + len(edge_points) + face_index
        for index, vertex in enumerate(face):
            forward = edge_indices[tuple(sorted((vertex, face[(index + 1) % len(face)])))]
            backward = edge_indices[tuple(sorted((vertex, face[index - 1])))]
            triangles.extend((vertex, forward, center, vertex, center, backward))
    return np.vstack((smoothed, edge_points, centers)), np.array(triangles, dtype=np.uint32)


def main():
    base, faces = parse_mesh()
    rig = json.loads(download("rigs/default.mhskel"))
    weights = json.loads(download("rigs/default_weights.mhw"))["weights"]
    body_ids = sorted({vertex for face in faces["body"] for vertex in face})
    bodies, masks = zip(*(bake(base, rig, weights, gender, body_ids) for gender in ("female", "male")))
    source = np.column_stack((bodies[0], bodies[1], masks[0]))
    parts, indices, offset = [], [], 0
    for part in PARTS:
        refined, triangles = subdivide(faces[part], source)
        parts.append(refined)
        indices.append(triangles + offset)
        offset += len(refined)
    data = np.vstack(parts)
    for column, height in ((1, 166), (4, 178)):
        floor = parts[0][:, column].min()
        ceiling = parts[0][:, column].max()
        data[:, column] = (data[:, column] - floor) * (height / (ceiling - floor))
    payload = bytearray(struct.pack("<5I", len(data), *(len(part) for part in indices)))
    for start, end in ((0, 3), (3, 6), (6, 7)):
        payload.extend(np.asarray(data[:, start:end], dtype="<f4").tobytes())
    index_dtype = "<u2" if len(data) <= 65536 else "<u4"
    for part in indices:
        payload.extend(np.asarray(part, dtype=index_dtype).tobytes())
    OUTPUT.write_bytes(payload)
    print(f"{OUTPUT.name}: {len(data)} vertices, {sum(len(part) for part in indices) // 3} triangles, {len(payload)} bytes")


if __name__ == "__main__":
    main()
