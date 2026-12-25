"""Builds the stone tank and renders everything about it that does not move. Blender 4.5, in the background:

    blender -b --factory-startup --python-exit-code 1 -P scene/tank.py -- [plate|light|lamps|around|marks|all] [--draft]

One cell of the water is 2 cm. x to the right, y away from the camera, z up; the water is level with z = 0. Row 0 is the far side.
Results are linear light as .npy in data/render; scene/pack.py turns them into the pictures of the page.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]; OUT = ROOT / "data" / "render"; REAL = ROOT / "art" / "out" / "real"; OUT.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["all"]; DRAFT = "--draft" in args; WHAT = [a for a in args if not a.startswith("--")] or ["all"]
A, B, STEP, RISE, BRIM, RINGS = 1.28, 1.6, 0.42, 0.2, 0.05, 9                      # half width and half length of the water, steps
PITCH, DIST, WIDE, SHIFT, PLATE = math.radians(52), 6.0, 1.3, -0.11, (2800, 2628)     # the camera; how much it sees, and how far the picture reaches down
LAMPS = [((17.5 + 11 * k - 64) * 0.02, 1.6 - 23.5 * 0.02) for k in range(10)]
rng = np.random.default_rng(12); random.seed(12)



# ---------- noise and stones ----------
def hash3(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) & 0xFFFFFFFF; n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 0xFFFFFF


def noise(p, scale, seed=0):
    q = p * scale; f = np.floor(q); i, j, k = (f.astype(np.int64) + 4096).T; u, v, w = ((q - f) ** 2 * (3 - 2 * (q - f))).T; r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                r = r + hash3(i + a, j + b, k + c, seed) * np.abs(1 - a - u) * np.abs(1 - b - v) * np.abs(1 - c - w)
    return r * 2 - 1


def fbm(p, scale, octaves=4, seed=0):
    return sum(noise(p, scale * 2 ** n, seed + n) * 0.55 ** n for n in range(octaves))


def line(a, b, r, gap):
    """Places along one side of a block: close together at the edges, where the rounding is."""
    return np.concatenate([[a, a + 0.3 * r, a + 0.62 * r], np.linspace(a + r, b - r, max(2, int((b - a) / gap))), [b - 0.62 * r, b - 0.3 * r, b]])


def block(lo, hi, gap=0.022, r=0.011, tilt=0.004, carve=None):
    lo, hi = np.array(lo, float), np.array(hi, float); X, Y, Z = (line(lo[k], hi[k], r, gap if not (carve and k < 2) else 0.0028) for k in range(3)); pts, quads, n = [], [], 0
    def face(u, v, make):
        nonlocal n
        U, V = np.meshgrid(u, v, indexing="ij"); pts.append(make(U, V).reshape(-1, 3)); a, b = U.shape; q = np.arange(a * b).reshape(a, b) + n
        quads.append(np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)); n += a * b
    full = lambda c, U: np.full_like(U, c)
    face(X, Y, lambda U, V: np.stack([U, V, full(hi[2], U)], -1)); face(X, Z, lambda U, V: np.stack([U, full(lo[1], U), V], -1)); face(Z, X, lambda U, V: np.stack([V, full(hi[1], U), U], -1))
    face(Z, Y, lambda U, V: np.stack([full(lo[0], U), V, U], -1)); face(Y, Z, lambda U, V: np.stack([full(hi[0], U), U, V], -1))
    p, q = np.concatenate(pts), np.concatenate(quads); key, back = np.unique(np.round(p * 1e5).astype(np.int64), axis=0, return_inverse=True); p, q = key / 1e5, back.reshape(-1)[q]
    side = np.sort(np.minimum(np.abs(p - lo), np.abs(hi - p)), 1); near = side[:, 1]                       # how far from the nearest edge of the stone
    c = np.clip(p, lo + r, hi - r); d = p - c; normal = d / np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]; p = c + normal * r
    own = p + rng.uniform(-40, 40, 3)                                                                       # every stone is worn in its own way
    chips = np.maximum(0, fbm(own, 13, 3, 5) - 0.12) * np.exp(-(near / 0.022) ** 2) * 0.045 + np.maximum(0, fbm(own, 5, 2, 9) - 0.42) * np.exp(-(near / 0.05) ** 2) * 0.09
    top = normal[:, 2] > 0.7; rough = fbm(own, 4, 5, 1) * 0.0045 + fbm(own, 34, 3, 3) * 0.0011
    mid = (p - (lo + hi) / 2) / ((hi - lo) / 2); worn = np.maximum(0, 1 - mid[:, 0] ** 2) * np.maximum(0, 1 - mid[:, 1] ** 2) * 0.006 * rng.uniform(0.3, 1.4) * top
    p = p + normal * (rough - chips)[:, None]; p[:, 2] -= worn; paint = np.zeros(len(p))
    if carve:
        image, left, far, near_y, px = carve; u, v = (p[:, 0] - left) * px, (far - p[:, 1]) * px; h, w = image.shape; ok = top & (u > 1) & (u < w - 2) & (v > 1) & (v < h - 2)
        i, j = v[ok].astype(int), u[ok].astype(int); paint[ok] = image[i, j]; p[:, 2] -= paint * 0.019
    lean = rng.normal(0, tilt, 2); p[:, 2] += (p[:, 0] - (lo[0] + hi[0]) / 2) * lean[0] + (p[:, 1] - (lo[1] + hi[1]) / 2) * lean[1] + rng.normal(0, 0.0025)
    return p, q, paint


def stones(name, blocks, material):
    P, Q, R, T, n = [], [], [], [], 0
    for p, q, paint in blocks:
        P.append(p); Q.append(q + n); n += len(p); R.append(np.tile(np.append(rng.random(3), 1), (len(p), 1))); T.append(paint)
    P, Q, R, T = map(np.concatenate, (P, Q, R, T)); me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set("co", P.astype(np.float32).ravel())
    me.loops.add(Q.size); me.loops.foreach_set("vertex_index", Q.astype(np.int32).ravel()); me.polygons.add(len(Q)); me.polygons.foreach_set("loop_start", np.arange(0, Q.size, 4, dtype=np.int32))
    me.update(calc_edges=True); me.validate(); me.shade_smooth()
    for key, v in (("own", R), ("paint", np.stack([T, T, T, T * 0 + 1], 1))):
        me.attributes.new(key, "FLOAT_COLOR", "POINT").data.foreach_set("color", v.astype(np.float32).ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.materials.append(material); print(name, len(P), "points"); return ob


# ---------- materials ----------
class Nodes:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True; self.t = self.m.node_tree; self.out = self.t.nodes["Material Output"]; self.b = self.t.nodes["Principled BSDF"]
    def add(self, kind, inputs=(), **props):
        n = self.t.nodes.new("ShaderNode" + kind)
        for k, v in props.items(): setattr(n, k, v)
        for k, v in dict(inputs).items(): self.put(n.inputs[k], v)
        return n
    def put(self, socket, v):
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, socket)
        else: socket.default_value = v
    def math(self, op, a, b=0.0, clamp=False): return self.add("Math", {0: a, 1: b}, operation=op, use_clamp=clamp).outputs[0]
    def mix(self, f, a, b, how="MIX"):
        n = self.add("Mix", data_type="RGBA", blend_type=how); self.put(n.inputs[0], f); self.put(n.inputs[6], a); self.put(n.inputs[7], b); return n.outputs[2]
    def ramp(self, v, a, b): return self.add("MapRange", {"Value": v, "From Min": a, "From Max": b}, interpolation_type="SMOOTHSTEP").outputs[0]
    def picture(self, path, uv, blend=0.25, raw=False):
        im = bpy.data.images.load(str(path), check_existing=True)
        if raw: im.colorspace_settings.name = "Non-Color"
        return self.add("TexImage", {"Vector": uv}, image=im, projection="BOX", projection_blend=blend)


def grey(v): return (v, v, v, 1)


def stone():
    n = Nodes("stone"); own = n.add("Attribute", attribute_name="own"); parts = n.add("SeparateColor", {0: own.outputs["Color"]}); geo = n.add("NewGeometry"); at = geo.outputs["Position"]
    xyz = n.add("SeparateXYZ", {0: at}); shift = n.add("VectorMath", {0: own.outputs["Color"], 1: (17, 23, 31)}, operation="MULTIPLY").outputs[0]
    uv = n.add("VectorMath", {0: n.add("VectorMath", {0: at, 1: shift}).outputs[0], 1: (0.85,) * 3}, operation="MULTIPLY").outputs[0]
    dry, wet = n.picture(REAL / "sandstone.png", uv), n.picture(REAL / "sandstone-dark.png", uv); near = n.picture(REAL / "sandstone.png", n.add("VectorMath", {0: uv, 1: (3.1,) * 3}, operation="MULTIPLY").outputs[0])
    blot = n.add("TexNoise", {"Vector": at, "Scale": 1.7, "Detail": 5.0}).outputs[0]; fine = n.add("TexNoise", {"Vector": at, "Scale": 9.0, "Detail": 6.0}).outputs[0]
    c = n.mix(0.5, dry.outputs[0], n.mix(1.0, dry.outputs[0], near.outputs[0], "OVERLAY")); tint = n.add("HueSaturation", {"Hue": n.math("ADD", 0.488, n.math("MULTIPLY", parts.outputs[1], 0.024)), "Saturation": n.math("ADD", 0.62, n.math("MULTIPLY", parts.outputs[2], 0.4)), "Value": n.math("ADD", 0.5, n.math("MULTIPLY", parts.outputs[0], 0.34)), "Color": c}).outputs[0]; tint = n.mix(1.0, tint, (0.98, 0.83, 0.65, 1), "MULTIPLY")
    # rain and hands: dark runs under the edges, green where it stays wet
    ao = n.add("AmbientOcclusion", {"Distance": 0.16}, samples=8).outputs["AO"]; dirt = n.ramp(ao, 0.95, 0.35); dirt = n.math("MULTIPLY", dirt, n.math("ADD", fine, 0.35), True)
    c = n.mix(n.math("MULTIPLY", n.ramp(blot, 0.46, 0.7), 0.6), tint, n.mix(1.0, tint, (0.42, 0.37, 0.32, 1), "MULTIPLY")); c = n.mix(n.math("MULTIPLY", dirt, 0.85), c, (0.035, 0.034, 0.02, 1))
    up = n.add("SeparateXYZ", {0: geo.outputs["Normal"]}).outputs[2]; run = n.add("TexNoise", {"Vector": n.add("VectorMath", {0: at, 1: (6, 6, 1.1)}, operation="MULTIPLY").outputs[0], "Scale": 1.0, "Detail": 7.0, "Roughness": 0.62}).outputs[0]
    grime = n.math("MULTIPLY", n.ramp(up, 0.6, 0.15), n.ramp(run, 0.34, 0.56)); c = n.mix(n.math("MULTIPLY", grime, 0.88), c, n.mix(1.0, c, (0.2, 0.17, 0.14, 1), "MULTIPLY"))
    spill = n.math("MULTIPLY", n.ramp(up, 0.6, 0.9), n.ramp(n.add("TexNoise", {"Vector": at, "Scale": 1.15, "Detail": 6.0, "Roughness": 0.6}).outputs[0], 0.56, 0.62)); c = n.mix(n.math("MULTIPLY", spill, 0.75), c, n.mix(1.0, c, (0.4, 0.34, 0.28, 1), "MULTIPLY"))
    low = n.math("ADD", xyz.outputs[2], n.math("MULTIPLY", n.math("SUBTRACT", fine, 0.5), 0.16)); damp = n.ramp(low, 0.17, 0.06); edge = n.math("SUBTRACT", n.math("MAXIMUM", n.math("SUBTRACT", n.math("ABSOLUTE", xyz.outputs[0]), A), n.math("SUBTRACT", n.math("ABSOLUTE", xyz.outputs[1]), B)), n.math("MULTIPLY", fine, 0.3))
    damp = n.math("MULTIPLY", damp, n.ramp(edge, 0.09, -0.06)); moss = n.math("MULTIPLY", n.ramp(blot, 0.5, 0.66), n.math("MULTIPLY", dirt, n.ramp(xyz.outputs[2], 1.3, 0.2)))
    c = n.mix(n.math("MULTIPLY", moss, 0.7), c, (0.045, 0.06, 0.018, 1)); c = n.mix(n.math("MULTIPLY", damp, 0.86), c, n.mix(1.0, wet.outputs[0], (0.5, 0.45, 0.38, 1), "MULTIPLY"))
    paint = n.math("MULTIPLY", n.add("Attribute", attribute_name="paint").outputs["Fac"], n.ramp(fine, 0.22, 0.56)); c = n.mix(n.math("MULTIPLY", paint, 0.86), c, (0.56, 0.5, 0.39, 1))
    n.put(n.b.inputs["Base Color"], c); n.put(n.b.inputs["Roughness"], n.math("SUBTRACT", 0.88, n.math("MAXIMUM", n.math("MULTIPLY", damp, 0.4), n.math("MULTIPLY", spill, 0.35)))); n.put(n.b.inputs["Specular IOR Level"], n.math("SUBTRACT", 0.36, n.math("MULTIPLY", damp, 0.2)))
    bw = n.add("RGBToBW", {0: near.outputs[0]}).outputs[0]; bw2 = n.add("RGBToBW", {0: dry.outputs[0]}).outputs[0]
    b1 = n.add("Bump", {"Strength": 0.55, "Distance": 0.006, "Height": bw2}); b2 = n.add("Bump", {"Strength": 0.4, "Distance": 0.003, "Height": bw, "Normal": b1.outputs[0]}); n.put(n.b.inputs["Normal"], b2.outputs[0]); return n.m


def plain(name, color, rough=0.9, **more):
    n = Nodes(name); n.b.inputs["Base Color"].default_value = (*color, 1); n.b.inputs["Roughness"].default_value = rough
    for k, v in more.items(): n.b.inputs[k.replace("_", " ")].default_value = v
    return n


def earth():
    n = plain("earth", (0.03, 0.028, 0.017), 1.0); t = n.add("TexNoise", {"Vector": n.add("NewGeometry").outputs["Position"], "Scale": 30.0, "Detail": 6.0}).outputs[0]
    n.put(n.b.inputs["Base Color"], n.mix(n.ramp(t, 0.42, 0.62), (0.03, 0.026, 0.018, 1), (0.045, 0.06, 0.016, 1))); n.put(n.b.inputs["Normal"], n.add("Bump", {"Strength": 1.0, "Distance": 0.01, "Height": t}).outputs[0]); return n.m


# ---------- the place ----------
def mesh(name, verts, faces, material, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.materials.append(material)
    if smooth: me.shade_smooth()
    return ob


def place():
    im = bpy.data.images.load(str(OUT / "numerals.png")); w, h = im.size; image = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, 0]
    for _ in range(3): image = (image + np.roll(image, 1, 0) + np.roll(image, -1, 0) + np.roll(image, 1, 1) + np.roll(image, -1, 1)) / 5
    carve = (image, -1.45, 2.05, 1.6, 1600); m, soil, all_, cut = stone(), earth(), [], []
    def row(lo, hi, axis, a, b, z, far0=False):
        x = lo
        if far0: cuts = [lo, LAMPS[0][0] - 0.11] + [LAMPS[k][0] + 0.11 for k in (1, 3, 5, 7, 9)] + [hi]
        else:
            cuts = [lo]
            while cuts[-1] < hi - 0.5: cuts.append(min(hi, cuts[-1] + rng.uniform(0.55, 1.6)))
            if hi - cuts[-1] < 0.42: cuts[-1] = hi
            else: cuts.append(hi)
        for p, q in zip(cuts, cuts[1:]):
            g = rng.uniform(0.0015, 0.004); s, e = (p + g, a), (q - g, b); s, e = (s, e) if axis == 0 else (s[::-1], e[::-1])
            carved = far0 and 0 < cuts.index(p) < 6; (cut if carved else all_).append(block((*s, z - RISE - 0.06), (*e, z), carve=carve if carved else None, tilt=0.0015 if far0 else 0.004, gap=0.022 if abs(p) < 3 else 0.03))
    for k in range(RINGS):
        a, b, z = A + k * STEP, B + k * STEP, BRIM + k * RISE; long = k % 2 == 0
        row(-a - STEP * long, a + STEP * long, 0, b + 0.002, b + STEP + 0.03, z, k == 0); row(-a - STEP * long, a + STEP * long, 0, -b - STEP - 0.03, -b - 0.002, z)
        for s in (-1, 1): row(-b - STEP * (not long), b + STEP * (not long), 1, *((a + 0.002, a + STEP + 0.03) if s > 0 else (-a - STEP - 0.03, -a - 0.002)), z)
        o, i, t = (a + STEP, b + STEP), (a, b), z - 0.034  # earth in the joints
        v = [(-o[0], -o[1], t), (o[0], -o[1], t), (o[0], o[1], t), (-o[0], o[1], t), (-i[0] - .02, -i[1] - .02, t), (i[0] + .02, -i[1] - .02, t), (i[0] + .02, i[1] + .02, t), (-i[0] - .02, i[1] + .02, t)]
        mesh(f"earth{k}", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], soil, False)
    stones("stones", all_, m); stones("numbers", cut, m)
    mesh("bed", [(-A, -B, -0.16), (A, -B, -0.16), (A, B, -0.16), (-A, B, -0.16)], [(0, 1, 2, 3)], plain("bed", (0.16, 0.15, 0.11)).m, False)
    litter()


def leaf_material():
    n = Nodes("leaf"); uv = n.add("TexCoord").outputs["UV"]; im = n.add("TexImage", {0: uv}, image=bpy.data.images.load(str(REAL / "leaf.png"), check_existing=True)); own = n.add("ObjectInfo").outputs["Random"]
    n.put(n.b.inputs["Base Color"], n.add("HueSaturation", {"Hue": n.math("ADD", 0.47, n.math("MULTIPLY", own, 0.05)), "Value": n.math("ADD", 0.5, n.math("MULTIPLY", own, 0.7)), "Color": im.outputs[0]}).outputs[0]); n.put(n.b.inputs["Alpha"], im.outputs[1]); n.b.inputs["Roughness"].default_value = 0.6; return n.m


def leaf(where, size, turn, curl, material, collection=None):
    N = 12; v, f, uv = [], [], []
    for i in range(N + 1):
        for j in range(N + 1):
            a, b = i / N - 0.5, j / N - 0.5; v.append((a * size, b * size, size * (curl * (1.6 * a * a + 2.2 * b * b) + 0.03 * math.sin(9 * a + 5 * b)))); uv.append((i / N, j / N))
    for i in range(N):
        for j in range(N): f.append((i * (N + 1) + j, (i + 1) * (N + 1) + j, (i + 1) * (N + 1) + j + 1, i * (N + 1) + j + 1))
    ob = mesh("leaf", v, f, material); layer = ob.data.uv_layers.new()
    for l in ob.data.loops: layer.data[l.index].uv = uv[l.vertex_index]
    ob.matrix_world = Matrix.Translation(where) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(rng.uniform(-0.12, 0.12), 4, "X"); return ob


def petal(where, size, turn, material):
    v = [(math.cos(t) * size * (0.5 + 0.12 * math.sin(3 * t)), math.sin(t) * size * 0.34, size * 0.22 * math.cos(t) ** 2) for t in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
    ob = mesh("petal", [(0, 0, 0)] + v, [(0, i + 1, (i + 1) % 14 + 1) for i in range(14)], material); ob.matrix_world = Matrix.Translation(where) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(rng.uniform(-0.3, 0.3), 4, "Y"); return ob


def top(x, y): return BRIM + RISE * max(0, math.floor(max((abs(x) - A) / STEP, (abs(y) - B) / STEP)))


def litter():
    lm, pm = leaf_material(), [plain("marigold", c, 0.7).m for c in ((0.75, 0.2, 0.01), (0.85, 0.36, 0.015), (0.55, 0.1, 0.008))]
    for _ in range(34):
        x, y = rng.uniform(-3.9, 3.9), rng.uniform(-3.4, 4.4); d = max(abs(x) - A, abs(y) - B)
        if d < 0.05 or (y > 1.55 and abs(x) < 1.35 and d < 0.5): continue
        leaf((x, y, top(x, y) + 0.012), rng.uniform(0.07, 0.15), rng.uniform(0, 6.3), rng.uniform(0.1, 0.55), lm)
    for cx, cy in ((-1.52, -1.1), (1.5, 0.85), (1.66, -1.8), (-1.8, 1.95)):
        for _ in range(int(rng.integers(5, 13))):
            x, y = cx + rng.normal(0, 0.12), cy + rng.normal(0, 0.12)
            if max(abs(x) - A, abs(y) - B) > 0.03: petal((x, y, top(x, y) + 0.006), rng.uniform(0.016, 0.03), rng.uniform(0, 6.3), pm[int(rng.integers(3))])


def lamp(k, place_z=0.0):
    """A small clay lamp on a dry leaf, with oil and a cotton wick. Returns where the flame sits."""
    x, y = LAMPS[k]; turn = math.pi / 2 + (((k * 7) % 10) / 9 - 0.5) * 2.0; R, H = 0.047 * (1 + 0.05 * math.sin(k * 5.1)), 0.026
    n = Nodes("clay"); at = n.add("TexCoord").outputs["Object"]; t = n.add("TexNoise", {"Vector": n.add("VectorMath", {0: at, 1: (k * 3.0, k, 0)}).outputs[0], "Scale": 38.0, "Detail": 7.0}).outputs[0]
    n.put(n.b.inputs["Base Color"], n.mix(n.ramp(t, 0.36, 0.66), (0.30, 0.088, 0.036, 1), (0.47, 0.165, 0.07, 1))); n.b.inputs["Roughness"].default_value = 0.86; n.put(n.b.inputs["Normal"], n.add("Bump", {"Strength": 0.5, "Distance": 0.002, "Height": t}).outputs[0])
    S, prof = 72, [(0.0, 0.002), (0.55, 0.0), (0.8, 0.12), (0.95, 0.55), (1.0, 0.94), (0.985, 1.0), (0.95, 1.0), (0.915, 0.93), (0.86, 0.6), (0.7, 0.3), (0.4, 0.2), (0.0, 0.18)]; v, f = [], []
    pinch = lambda a: math.exp(-((((a + math.pi) % (2 * math.pi)) - math.pi) / 0.36) ** 2)
    for r, h in prof:
        for s in range(S):
            a = 2 * math.pi * s / S; q = pinch(a) * r ** 3; w = r * R * (1 + 0.42 * q + 0.012 * math.sin(3 * a + k)); side = 1 - 0.42 * q
            v.append((w * math.cos(a), w * math.sin(a) * side, h * H * (1 + 0.12 * q)))
    for i in range(len(prof) - 1):
        for s in range(S): f.append((i * S + s, i * S + (s + 1) % S, (i + 1) * S + (s + 1) % S, (i + 1) * S + s))
    turned = Matrix.Translation((x, y, place_z + 0.007)) @ Matrix.Rotation(turn, 4, "Z"); parts = [mesh("bowl", v, f, n.m)]
    oil = plain("oil", (0.21, 0.1, 0.012), 0.03, IOR=1.47); a = [2 * math.pi * s / 40 for s in range(40)]; parts.append(mesh("oil", [(0.86 * R * (1 + 0.25 * pinch(t)) * math.cos(t), 0.86 * R * math.sin(t), H * 0.66) for t in a], [tuple(range(40))], oil.m, False))
    wick = [(R * t, 0.004 * math.sin(t * 5 + k), H * (0.7 + 0.45 * max(0, t - 0.55))) for t in np.linspace(-0.15, 1.3, 16)]; v, f = [], []
    for i, c in enumerate(wick):
        for s in range(8): v.append((c[0], c[1] + 0.0032 * math.cos(s * math.pi / 4), c[2] + 0.0032 * math.sin(s * math.pi / 4)))
    for i in range(15):
        for s in range(8): f.append((i * 8 + s, (i + 1) * 8 + s, (i + 1) * 8 + (s + 1) % 8, i * 8 + (s + 1) % 8))
    parts.append(mesh("wick", v, f, plain("cotton", (0.62, 0.55, 0.42)).m)); tip = [(R * 1.3, 0.004 * math.sin(6.5 + k), H * 1.04)]; parts.append(mesh("burnt", [(tip[0][0] + 0.0045 * math.cos(i * 0.9), tip[0][1] + 0.0045 * math.sin(i * 0.9), tip[0][2] + (0.012 if i % 2 else 0)) for i in range(7)], [(0, 1, 2, 3), (3, 4, 5, 6), (0, 2, 4, 6)], plain("soot", (0.012, 0.01, 0.009)).m))
    for ob in parts: ob.matrix_world = turned
    lm = bpy.data.materials.get("leaf") or leaf_material(); parts.append(leaf((x, y, place_z + 0.003), 0.172, turn + 0.5 + 0.6 * math.sin(k * 3.3), 0.12, lm)); parts.append(leaf((x, y, place_z + 0.0015), 0.16, turn + 2.1 + 0.5 * math.sin(k * 1.7), 0.1, lm))
    pm = plain("marigold", (0.8, 0.27, 0.012), 0.7).m
    for i in range(k * 7 % 4): parts.append(petal((x + 0.055 * math.cos(i * 2.2 + k), y + 0.05 * math.sin(i * 2.2 + k), place_z + 0.012), 0.022, i + k, pm))
    return parts, turned @ Vector((tip[0][0], tip[0][1], tip[0][2] + 0.008))


# ---------- light, camera, pictures ----------
def sky():
    w = bpy.data.worlds.new("sky"); bpy.context.scene.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes["Background"]; new = lambda kind, **p: [n := t.nodes.new("ShaderNode" + kind), [setattr(n, k, v) for k, v in p.items()]][0]
    co, m, env = new("TexCoord"), new("Mapping"), new("TexEnvironment", image=bpy.data.images.load(str(OUT / "sky-full.png")))
    m.inputs["Rotation"].default_value = (0, 0, math.radians(SKY_TURN)); hot = new("Math", operation="POWER"); bw = new("RGBToBW"); gain = new("Math", operation="MULTIPLY_ADD"); hot.inputs[1].default_value = 3.2; gain.inputs[1].default_value = 40.0 * GLOW; gain.inputs[2].default_value = 1.0; soft = new("HueSaturation"); soft.inputs["Saturation"].default_value = 0.5
    mul = new("VectorMath", operation="SCALE"); link = t.links.new; link(co.outputs["Generated"], m.inputs[0]); link(m.outputs[0], env.inputs[0]); link(env.outputs[0], bw.inputs[0]); link(bw.outputs[0], hot.inputs[0]); link(hot.outputs[0], gain.inputs[0]); link(env.outputs[0], soft.inputs["Color"]); link(soft.outputs[0], mul.inputs[0]); link(gain.outputs[0], mul.inputs[3]); link(mul.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = LIGHT


SKY_TURN, GLOW, LIGHT = 0.0, 1.6, 6.0


def camera():
    c = bpy.data.cameras.new("eye"); c.sensor_fit = 'HORIZONTAL'; c.sensor_width = 36; c.lens = 36 / WIDE; c.shift_y = SHIFT / WIDE; c.dof.use_dof = True; c.dof.focus_distance = DIST; c.dof.aperture_fstop = 0.8; ob = bpy.data.objects.new("eye", c); bpy.context.collection.objects.link(ob)
    ob.matrix_world = Matrix.Translation((0, -DIST * math.cos(PITCH), DIST * math.sin(PITCH))) @ Matrix.Rotation(math.pi / 2 - PITCH, 4, "X"); bpy.context.scene.camera = ob; return ob


def settings(samples):
    s = bpy.context.scene; s.render.engine = "CYCLES"; p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "OPTIX"; p.get_devices()
    for d in p.devices: d.use = d.type == "OPTIX"
    s.cycles.device = "GPU"; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.denoiser = "OPENIMAGEDENOISE"; s.cycles.max_bounces = 6; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = 0.01
    s.view_settings.view_transform = "Raw"; s.render.image_settings.file_format = "OPEN_EXR"; s.render.image_settings.color_depth = "32"; s.render.film_transparent = True; s.render.use_persistent_data = True


def shoot(name, size, border=None):
    s = bpy.context.scene; s.render.resolution_x, s.render.resolution_y = size; s.render.resolution_percentage = 100; s.render.use_border = s.render.use_crop_to_border = bool(border)
    if border: s.render.border_min_x, s.render.border_max_x, s.render.border_min_y, s.render.border_max_y = border
    path = OUT / f"{name}.exr"; s.render.filepath = str(path); bpy.ops.render.render(write_still=True); im = bpy.data.images.load(str(path)); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    np.save(OUT / f"{name}.npy", a.reshape(h, w, 4)[::-1]); bpy.data.images.remove(im); path.unlink(); print("done", name, w, h, flush=True)


def seen(p):
    """Where a point is in the picture: 0 to 1 from the left and from the top."""
    c = Vector((0, -DIST * math.cos(PITCH), DIST * math.sin(PITCH))); d = Vector(p) - c; z = d.y * math.cos(PITCH) - d.z * math.sin(PITCH); u = d.y * math.sin(PITCH) + d.z * math.cos(PITCH); return 0.5 + d.x / z / WIDE, 0.5 - (u / z - SHIFT) / WIDE * PLATE[0] / PLATE[1]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.preferences.addons.get("cycles") or __import__("addon_utils").enable("cycles"); part = lambda *n: "all" in WHAT or any(k in WHAT for k in n); k = 0.4 if DRAFT else 1.0; size = tuple(round(v * k) for v in PLATE)
    settings(48 if DRAFT else 400); place(); camera(); sky(); hole = plain("hole", (0, 0, 0)); h = hole.t.nodes.new("ShaderNodeHoldout"); hole.t.links.new(h.outputs[0], hole.out.inputs[0]); z = 0.036
    lid = mesh("lid", [(-A, -B, z), (A, -B, z), (A, B, z), (-A, B, z)], [(0, 1, 2, 3)], hole.m, False); wicks = []
    if part("plate"): shoot("plate", size)
    if part("around"):  # what the water sees when it looks up
        eye = bpy.context.scene.camera; lid.hide_render = True; c = bpy.data.cameras.new("round"); c.type = "PANO"; c.panorama_type = "EQUIRECTANGULAR"; ob = bpy.data.objects.new("round", c); bpy.context.collection.objects.link(ob); ob.matrix_world = Matrix.Translation((0, 0.2, 0.03)) @ Matrix.Rotation(math.pi / 2, 4, "X"); bpy.context.scene.camera = ob
        bpy.context.scene.render.film_transparent = False; shoot("around", (1024, 512)); bpy.context.scene.render.film_transparent = True; bpy.context.scene.camera = eye; lid.hide_render = False
    if part("light"):  # one lamp at a time, without the sky
        bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0; bpy.context.scene.cycles.samples = 64 if DRAFT else 256
        L = bpy.data.lights.new("flame", "POINT"); L.energy = 10; L.shadow_soft_size = 0.02; ob = bpy.data.objects.new("flame", L); bpy.context.collection.objects.link(ob)
        for n, (x, y) in enumerate(LAMPS): ob.location = (x, y, 0.09); shoot(f"light{n}", (PLATE[0] // 4, PLATE[1] // 4))
        L.energy = 0; bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = LIGHT
    if part("marks"):  # only the paint in the numbers
        n = Nodes("marks"); e = n.add("Emission", {0: n.add("Attribute", attribute_name="paint").outputs["Color"]}); n.t.links.new(e.outputs[0], n.out.inputs[0]); black = plain("black", (0, 0, 0)); d = black.add("Emission", {0: (0, 0, 0, 1)}); black.t.links.new(d.outputs[0], black.out.inputs[0])
        old = {o.name: o.data.materials[0] for o in bpy.data.objects if o.type == "MESH"}
        for o in bpy.data.objects:
            if o.type == "MESH" and o.name != "lid": o.data.materials[0] = n.m if o.name == "numbers" else black.m
        bpy.context.scene.cycles.samples = 32; shoot("marks", size)
        for o in bpy.data.objects:
            if o.name in old: o.data.materials[0] = old[o.name]
    if part("lamps"):
        for o in list(bpy.data.objects):
            if o.type == "MESH": o.hide_render = True
        bpy.context.scene.cycles.samples = 64 if DRAFT else 512; bpy.context.scene.camera.data.dof.use_dof = False
        for n in range(10): wicks.append(lamp(n)[1])
        (l, t), (r, b) = seen((LAMPS[0][0] - 0.13, 1.13 + 0.13, 0.03)), seen((LAMPS[9][0] + 0.13, 1.13 - 0.12, 0.0)); l, r = min(l, seen((LAMPS[0][0] - 0.13, 1.0, 0))[0]), max(r, seen((LAMPS[9][0] + 0.13, 1.0, 0))[0]); border = (l, r, 1 - b, 1 - t); twice = (PLATE[0] * 2, PLATE[1] * 2)
        shoot("lamps", twice, border); bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0
        for w in wicks:
            L = bpy.data.lights.new("own", "POINT"); L.energy = 0.12; L.shadow_soft_size = 0.006; ob = bpy.data.objects.new("own", L); bpy.context.collection.objects.link(ob); ob.location = w + Vector((0, 0, 0.022))
        shoot("lamps-lit", twice, border)
        (OUT / "scene.json").write_text(json.dumps(dict(pitch=PITCH, dist=DIST, wide=WIDE, shift=SHIFT, aspect=PLATE[0] / PLATE[1], lamps=[l, t, r, b], wicks=[[round(c, 5) for c in w] for w in wicks]), indent=1))


main()
