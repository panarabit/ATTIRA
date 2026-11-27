"""Bake high-density multi-LOD adult fitting bodies from MakeHuman CC0 graphics assets.

Runs inside Blender (`blender --background --python scripts/build-mannequin-asset.py`)
for native BMesh joint fairing, or standalone with Python + NumPy.
"""

from collections import defaultdict
import json
from pathlib import Path
import struct
from urllib.request import urlopen

import numpy as np

try:
    import bmesh  # type: ignore
    import bpy  # type: ignore

    HAS_BLENDER = True
except ImportError:
    HAS_BLENDER = False

COMMIT = "a8bc2d54ff0ac92e78ff71431b1023eda42bf482"
SOURCE = f"https://raw.githubusercontent.com/makehumancommunity/makehuman/{COMMIT}/makehuman/data/"
OUTPUT = Path(__file__).resolve().parents[1] / "src/features/fitting/mannequin-cc0.bin"
PARTS = ("body", "helper-tights", "helper-l-eye", "helper-r-eye")
MAGIC = b"AT32"


def download(relative):
    with urlopen(SOURCE + relative, timeout=60) as response:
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
    return np.array(vertices, dtype=np.float64), faces


def rotation(axis, radians):
    c, s = np.cos(radians), np.sin(radians)
    if axis == "z":
        return np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]])
    if axis == "y":
        return np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]])
    return np.array([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]])


def taubin_fair_joints(vertices, faces, joint_mask, iterations=4, lam=0.42, mu=-0.442):
    """Volume-preserving Taubin smoothing on joint transition rings (via Blender BMesh if available)."""
    weights = np.clip(joint_mask, 0.0, 1.0)
    active_ids = np.flatnonzero(weights > 0.02)
    if not len(active_ids):
        return vertices

    if HAS_BLENDER:
        bm = bmesh.new()
        used = sorted({v for face in faces for v in face})
        to_bm = {}
        for vid in used:
            to_bm[vid] = bm.verts.new(vertices[vid])
        bm.verts.ensure_lookup_table()
        for face in faces:
            try:
                bm.faces.new([to_bm[v] for v in face])
            except ValueError:
                pass
        bm.verts.ensure_lookup_table()
        for _ in range(iterations):
            for factor in (lam, mu):
                deltas = {}
                for vid in active_ids:
                    bv = to_bm.get(int(vid))
                    if bv is None or bv.is_boundary or not bv.link_edges:
                        continue
                    nbr_mean = np.mean([e.other_vert(bv).co[:] for e in bv.link_edges], axis=0)
                    deltas[bv] = (nbr_mean - np.array(bv.co[:])) * (factor * weights[vid])
                for bv, delta in deltas.items():
                    bv.co.x += float(delta[0])
                    bv.co.y += float(delta[1])
                    bv.co.z += float(delta[2])
        result = vertices.copy()
        for vid, bv in to_bm.items():
            result[vid] = [bv.co.x, bv.co.y, bv.co.z]
        bm.free()
        return result

    neighbors = defaultdict(set)
    boundary_edges = defaultdict(int)
    for face in faces:
        for a, b in zip(face, face[1:] + face[:1]):
            neighbors[a].add(b)
            neighbors[b].add(a)
            boundary_edges[tuple(sorted((a, b)))] += 1
    boundary_verts = {v for (a, b), c in boundary_edges.items() if c == 1 for v in (a, b)}
    result = vertices.copy()
    for _ in range(iterations):
        for factor in (lam, mu):
            nxt = result.copy()
            for vid in active_ids:
                vid = int(vid)
                if vid in boundary_verts or not neighbors[vid]:
                    continue
                nbrs = list(neighbors[vid])
                nxt[vid] += (result[nbrs].mean(axis=0) - result[vid]) * (factor * weights[vid])
            result = nxt
    return result


def bake(base, rig, weights, gender, body_ids, body_faces):
    vertices = base.copy()
    for ancestry in ("african", "asian", "caucasian"):
        target = download(f"targets/macrodetails/{ancestry}-{gender}-young.target")
        for line in target.splitlines():
            if line and not line.startswith("#"):
                index, *offset = line.split()
                vertices[int(index)] += np.array(offset, dtype=np.float64) / 3.0

    def joint(bone):
        return vertices[rig["joints"][rig["bones"][bone]["head"]]].mean(axis=0)

    posed = np.zeros_like(vertices)
    total = np.zeros(len(vertices), dtype=np.float64)
    arm = np.zeros(len(vertices), dtype=np.float64)
    hand = np.zeros(len(vertices), dtype=np.float64)
    pose = {}
    for side, sign in (("L", 1.0), ("R", -1.0)):
        shoulder, elbow, wrist = (
            joint(name + "." + side) for name in ("upperarm01", "lowerarm01", "wrist")
        )
        # Balanced atelier A-stance: rounded shoulders, gentle elbow poise, hands clear of hips.
        upper = rotation("x", 0.045) @ rotation("z", -sign * 0.435)
        lower = rotation("x", 0.66) @ rotation("z", -sign * 0.035)
        wrist_rot = rotation("z", -sign * 0.06) @ rotation("x", 0.05)
        finger_curl = rotation("z", -sign * 0.14) @ rotation("x", 0.08)
        pose[side] = (shoulder, elbow, wrist, upper, lower, wrist_rot, finger_curl)

    for name, entries in weights.items():
        if not entries:
            continue
        ids, amounts = np.array(entries).T
        ids = ids.astype(int)
        points = vertices[ids]
        name_part, _, side = name.partition(".")
        if name_part.startswith(("upperarm", "lowerarm", "wrist", "metacarpal", "finger")):
            shoulder, elbow, wrist, upper, lower, wrist_rot, finger_curl = pose[side]
            if name_part.startswith("finger") and not name_part.startswith("finger1"):
                points = (points - wrist) @ finger_curl.T + wrist
            if name_part.startswith(("wrist", "metacarpal", "finger")):
                points = (points - wrist) @ wrist_rot.T + wrist
                hand[ids] += amounts
            if not name_part.startswith("upperarm"):
                points = (points - elbow) @ lower.T + elbow
            points = (points - shoulder) @ upper.T + shoulder
            arm[ids] += amounts
        posed[ids] += points * amounts[:, None]
        total[ids] += amounts

    present = total > 0.001
    posed[present] /= total[present, None]
    posed[~present] = vertices[~present]
    arm[present] /= total[present]
    hand[present] /= total[present]

    # Smooth shoulder, armpit, elbow, and wrist transition rings in Blender BMesh / Taubin fairing.
    joint_transition = 4.0 * arm * (1.0 - arm) + 2.2 * hand * (1.0 - np.clip(hand, 0.0, 1.0))
    all_faces = body_faces["body"] + body_faces["helper-tights"]
    posed = taubin_fair_joints(posed, all_faces, np.clip(joint_transition, 0.0, 1.0), iterations=5)

    floor, ceiling = posed[body_ids, 1].min(), posed[body_ids, 1].max()
    height = 166.0 if gender == "female" else 178.0
    scale = height / (ceiling - floor)
    posed[:, 1] -= floor
    posed[:, 2] -= 0.35
    posed *= scale
    stance = np.clip((height * 0.48 - posed[:, 1]) / (height * 0.48), 0.0, 1.0)
    posed[:, 0] *= 1.0 - stance * 0.36 * (1.0 - arm)
    return posed, arm


def catmull_clark_quads(faces, vertices):
    """One Catmull–Clark pass returning refined vertices and pure quad faces."""
    used = sorted({vertex for face in faces for vertex in face})
    verts = vertices[used]
    local = {vertex: index for index, vertex in enumerate(used)}
    polygons = [[local[vertex] for vertex in face] for face in faces]
    centers = np.array([verts[face].mean(axis=0) for face in polygons])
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
        mean = (verts[a] + verts[b]) / 2.0
        if len(memberships) == 2:
            mean = (verts[a] + verts[b] + centers[memberships].sum(axis=0)) / 4.0
        else:
            boundary[a].append(b)
            boundary[b].append(a)
        edge_indices[(a, b)] = len(verts) + len(edge_points)
        edge_points.append(mean)
    smoothed = verts.copy()
    for index, point in enumerate(verts):
        if len(boundary[index]) == 2:
            smoothed[index] = (6.0 * point + verts[boundary[index]].sum(axis=0)) / 8.0
        elif not boundary[index]:
            count = len(neighbors[index])
            faces_mean = centers[nearby_faces[index]].mean(axis=0)
            edges_mean = (point + verts[sorted(neighbors[index])].mean(axis=0)) / 2.0
            smoothed[index] = (faces_mean + 2.0 * edges_mean + (count - 3.0) * point) / count
    quads = []
    center_offset = len(verts) + len(edge_points)
    for face_index, face in enumerate(polygons):
        center = center_offset + face_index
        n = len(face)
        for i, vertex in enumerate(face):
            fwd = edge_indices[tuple(sorted((vertex, face[(i + 1) % n])))]
            bwd = edge_indices[tuple(sorted((vertex, face[i - 1])))]
            quads.append([vertex, fwd, center, bwd])
    return np.vstack((smoothed, edge_points, centers)), quads


def quads_to_triangles(quads, vertices):
    """Split each quad along the shorter 3D diagonal for minimal facet distortion."""
    tris = []
    for a, b, c, d in quads:
        d1 = np.sum((vertices[a, :3] - vertices[c, :3]) ** 2)
        d2 = np.sum((vertices[b, :3] - vertices[d, :3]) ** 2)
        if d1 <= d2:
            tris.extend((a, b, c, a, c, d))
        else:
            tris.extend((b, c, d, b, d, a))
    return np.array(tris, dtype=np.uint32)


def adaptive_catmull_clark(quads, verts, refine_mask):
    """Watertight conformal Catmull–Clark subdivision on priority quads.

    Vertex indices 0..len(verts)-1 remain in exact correspondence with `quads`
    so LOD 1 and LOD 0 share the exact same vertex buffer without duplication!
    """
    n_orig = len(verts)
    centers = np.array([verts[q].mean(axis=0) for q in quads])
    edges, nearby_faces, neighbors = defaultdict(list), defaultdict(list), defaultdict(set)
    for qi, q in enumerate(quads):
        for a, b in zip(q, q[1:] + q[:1]):
            edges[tuple(sorted((a, b)))].append(qi)
            nearby_faces[a].append(qi)
            neighbors[a].add(b)
            neighbors[b].add(a)

    # Smooth original vertices where adjacent to refined quads (Catmull–Clark rule).
    boundary = defaultdict(list)
    for (a, b), memberships in edges.items():
        if len(memberships) != 2:
            boundary[a].append(b)
            boundary[b].append(a)

    refined_vert = np.zeros(n_orig, dtype=bool)
    for qi, q in enumerate(quads):
        if refine_mask[qi]:
            for v in q:
                refined_vert[v] = True

    smoothed = verts.copy()
    for index in np.flatnonzero(refined_vert):
        point = verts[index]
        if len(boundary[index]) == 2:
            smoothed[index] = (6.0 * point + verts[boundary[index]].sum(axis=0)) / 8.0
        elif not boundary[index]:
            count = len(neighbors[index])
            faces_mean = centers[nearby_faces[index]].mean(axis=0)
            edges_mean = (point + verts[sorted(neighbors[index])].mean(axis=0)) / 2.0
            smoothed[index] = (faces_mean + 2.0 * edges_mean + (count - 3.0) * point) / count

    # Create edge points ONLY on edges touched by at least one refined quad.
    edge_points, edge_indices = [], {}
    for (a, b), memberships in edges.items():
        if not any(refine_mask[m] for m in memberships):
            continue
        if len(memberships) == 2:
            ep = (verts[a] + verts[b] + centers[memberships].sum(axis=0)) / 4.0
        else:
            ep = (verts[a] + verts[b]) / 2.0
        edge_indices[(a, b)] = n_orig + len(edge_points)
        edge_points.append(ep)

    center_points = []
    tris = []
    center_base = n_orig + len(edge_points)

    for qi, q in enumerate(quads):
        v0, v1, v2, v3 = q
        e0 = edge_indices.get(tuple(sorted((v0, v1))))
        e1 = edge_indices.get(tuple(sorted((v1, v2))))
        e2 = edge_indices.get(tuple(sorted((v2, v3))))
        e3 = edge_indices.get(tuple(sorted((v3, v0))))
        if refine_mask[qi]:
            c_idx = center_base + len(center_points)
            center_points.append(centers[qi])
            # 4 Catmull-Clark sub-quads -> 8 triangles
            for va, ea, eb in ((v0, e0, e3), (v1, e1, e0), (v2, e2, e1), (v3, e3, e2)):
                tris.extend((va, ea, c_idx, va, c_idx, eb))
        elif e0 is None and e1 is None and e2 is None and e3 is None:
            d1 = np.sum((smoothed[v0, :3] - smoothed[v2, :3]) ** 2)
            d2 = np.sum((smoothed[v1, :3] - smoothed[v3, :3]) ** 2)
            if d1 <= d2:
                tris.extend((v0, v1, v2, v0, v2, v3))
            else:
                tris.extend((v1, v2, v3, v1, v3, v0))
        else:
            # Conformal watertight fan from quad center through all perimeter vertices + split edges
            c_idx = center_base + len(center_points)
            center_points.append(centers[qi])
            loop = []
            for va, emid in ((v0, e0), (v1, e1), (v2, e2), (v3, e3)):
                loop.append(va)
                if emid is not None:
                    loop.append(emid)
            for k in range(len(loop)):
                tris.extend((c_idx, loop[k], loop[(k + 1) % len(loop)]))

    extra = []
    if edge_points:
        extra.append(np.array(edge_points))
    if center_points:
        extra.append(np.array(center_points))
    all_verts = np.vstack([smoothed, *extra]) if extra else smoothed
    return all_verts, np.array(tris, dtype=np.uint32)


def body_priority_mask(quads, verts):
    """Select priority quads strictly on visible hands/fingers, shoulders, neck, and joints (excluding dense face/scalp/torso interior)."""
    q_arr = np.array(quads)
    pts = verts[q_arr]
    center = pts.mean(axis=1)
    y_norm = center[:, 1] / 166.0
    arm_w = center[:, 6]

    e1 = pts[:, 2, :3] - pts[:, 0, :3]
    e2 = pts[:, 3, :3] - pts[:, 1, :3]
    normals = np.cross(e1, e2)
    norms = np.linalg.norm(normals, axis=1) + 1e-9
    nx_abs = np.abs(normals[:, 0] / norms)

    hands_and_wrists = arm_w >= 0.55
    shoulders_and_elbows = (arm_w >= 0.16) & (arm_w < 0.55) & (nx_abs > 0.35)
    clavicle_and_neck = (y_norm >= 0.785) & (y_norm <= 0.875)
    knees_and_ankles = ((y_norm >= 0.225) & (y_norm <= 0.285)) | ((y_norm >= 0.035) & (y_norm <= 0.075))
    body_silhouette = (y_norm >= 0.32) & (y_norm <= 0.84) & (nx_abs > 0.78)

    return (
        hands_and_wrists
        | shoulders_and_elbows
        | clavicle_and_neck
        | knees_and_ankles
        | body_silhouette
    )


def encode_index_stream(indices):
    """Compact high-water-mark + ZigZag LEB128 varint encoding for uint32 index arrays."""
    out = bytearray()
    watermark = 0
    for idx in indices:
        idx = int(idx)
        delta = watermark - idx
        if idx >= watermark:
            watermark = idx + 1
        zigzag = (delta << 1) ^ (delta >> 31)
        while zigzag >= 0x80:
            out.append((zigzag & 0x7F) | 0x80)
            zigzag >>= 7
        out.append(zigzag & 0x7F)
    return bytes(out)


def main():
    print(f"Building ATTIRA 3D mannequin asset (Blender active: {HAS_BLENDER})...")
    base, faces = parse_mesh()
    rig = json.loads(download("rigs/default.mhskel"))
    weights = json.loads(download("rigs/default_weights.mhw"))["weights"]
    body_ids = sorted({vertex for face in faces["body"] for vertex in face})
    bodies, masks = zip(
        *(bake(base, rig, weights, gender, body_ids, faces) for gender in ("female", "male"))
    )
    source = np.column_stack((bodies[0], bodies[1], masks[0]))

    parts_verts = []
    lod0_indices = []
    lod1_indices = []
    offset = 0

    for part in PARTS:
        verts_lvl1, quads_lvl1 = catmull_clark_quads(faces[part], source)
        tris_lod1 = quads_to_triangles(quads_lvl1, verts_lvl1)

        if part == "body":
            mask = body_priority_mask(quads_lvl1, verts_lvl1)
        else:
            # Full 2nd Catmull–Clark pass on helper-tights (fabric) & eyes for 4x smoother garments!
            mask = np.ones(len(quads_lvl1), dtype=bool)

        verts_lvl2, tris_lod0 = adaptive_catmull_clark(quads_lvl1, verts_lvl1, mask)
        parts_verts.append(verts_lvl2)
        lod0_indices.append(tris_lod0 + offset)
        lod1_indices.append(tris_lod1 + offset)
        print(
            f"  Part {part:14s}: {len(verts_lvl2):6d} verts | "
            f"LOD0 {len(tris_lod0)//3:6d} tris | LOD1 {len(tris_lod1)//3:6d} tris"
        )
        offset += len(verts_lvl2)

    data = np.vstack(parts_verts)
    # Normalize exact floor-to-crown heights for female (166 cm) and male (178 cm)
    body_vert_count = len(parts_verts[0])
    for column, height in ((1, 166.0), (4, 178.0)):
        floor = data[:body_vert_count, column].min()
        ceiling = data[:body_vert_count, column].max()
        data[:, column] = (data[:, column] - floor) * (height / (ceiling - floor))

    # Quantize female xyz (cols 0..3) and male xyz (cols 3..6) to uint16, arm mask (col 6) to uint16
    mins = data[:, :6].min(axis=0).astype(np.float32)
    maxs = data[:, :6].max(axis=0).astype(np.float32)
    spans = np.maximum(maxs - mins, 1e-6)
    quant_xyz = np.clip(np.round(((data[:, :6] - mins) / spans) * 65535.0), 0, 65535).astype("<u2")
    quant_arm = np.clip(np.round(np.clip(data[:, 6], 0.0, 1.0) * 65535.0), 0, 65535).astype("<u2")

    encoded_streams = [encode_index_stream(arr) for arr in (*lod0_indices, *lod1_indices)]
    tri_counts_lod0 = [len(arr) for arr in lod0_indices]
    tri_counts_lod1 = [len(arr) for arr in lod1_indices]
    byte_lengths = [len(stream) for stream in encoded_streams]

    header = bytearray()
    header.extend(MAGIC)
    header.extend(struct.pack("<I", len(data)))
    header.extend(struct.pack("<8I", *tri_counts_lod0, *tri_counts_lod1))
    header.extend(struct.pack("<8I", *byte_lengths))
    header.extend(mins.astype("<f4").tobytes())
    header.extend(maxs.astype("<f4").tobytes())

    payload = bytearray(header)
    payload.extend(quant_xyz.tobytes())
    payload.extend(quant_arm.tobytes())
    for stream in encoded_streams:
        payload.extend(stream)

    OUTPUT.write_bytes(payload)
    total_lod0 = sum(tri_counts_lod0) // 3
    total_lod1 = sum(tri_counts_lod1) // 3
    print(
        f"{OUTPUT.name}: {len(data)} vertices | "
        f"LOD0 {total_lod0} triangles | LOD1 {total_lod1} triangles | "
        f"{len(payload)} bytes ({len(payload) / (1024 * 1024):.2f} MB)"
    )


if __name__ == "__main__":
    main()
