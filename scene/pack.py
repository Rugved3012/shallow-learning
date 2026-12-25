"""Turns the renders into the pictures of the page: python scene/pack.py. Needs Pillow and numpy.

Light has no upper end, a picture has: every picture is stored as (light / most) ** (1 / power), and web/src/scene.json says what `most` is.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).parents[1]; IN, OUT, REAL = ROOT / "data/render", ROOT / "web/public/pictures", ROOT / "art/out/real"; OUT.mkdir(parents=True, exist_ok=True)
scene = json.loads((IN / "scene.json").read_text()); load = lambda n: np.load(IN / f"{n}.npy"); WHITE = np.array([1.0, 1.09, 0.93])  # the last glow is pink, a camera would balance that
grey = lambda a: a[..., :3] @ np.array([0.2126, 0.7152, 0.0722])


def save(name, a, most, power, quality, size=None):
    im = Image.fromarray((np.clip(a, 0, None)[..., :3] / most).clip(0, 1).__pow__(1 / power).__mul__(255).round().astype(np.uint8))
    if a.shape[-1] == 4: im.putalpha(Image.fromarray((a[..., 3].clip(0, 1) * 255).round().astype(np.uint8)))
    if size: im = im.resize(size, Image.LANCZOS)
    path = OUT / f"{name}.webp"; im.save(path, quality=quality, method=6, exact=True); print(f"{name:12} {im.size} {path.stat().st_size // 1024} KB"); return round(float(most), 5)


def open_edge(a):
    """The hole for the water is transparent. Give its edge the colour of the stone next to it, or it would get a dark line."""
    c = a[..., :3] / np.maximum(a[..., 3:], 1e-4); known = (a[..., 3] > 0.5).astype(np.float32)[..., None]; c = c * known
    for _ in range(24):
        n = sum(np.roll(known, s, x) for x in (0, 1) for s in (1, -1)); m = sum(np.roll(c * known, s, x) for x in (0, 1) for s in (1, -1)); new = (known == 0) & (n > 0); c = np.where(new, m / np.maximum(n, 1), c); known = np.where(new, 1, known)
    return np.concatenate([c, a[..., 3:]], -1)


plate = open_edge(load("plate")); plate[..., :3] *= WHITE; h, w = plate.shape[:2]; most = np.percentile(plate[..., :3], 99.95); scene["plateMost"] = save("plate", plate, most, 2.2, 84); save("plate-small", plate, most, 2.2, 82, (w // 2, h // 2))
low = np.asarray(Image.fromarray(grey(plate).astype(np.float32)).resize((load("light0").shape[1], load("light0").shape[0]), Image.BOX)); T = (560, 526); sheet = np.zeros((T[1] * 2, T[0] * 5), np.float32)
for k in range(10):
    r = grey(load(f"light{k}")) / np.maximum(low, 0.004); r = np.where(load(f"light{k}")[..., 3] > 0.5, r, 0); sheet[k // 5 * T[1]:(k // 5 + 1) * T[1], k % 5 * T[0]:(k % 5 + 1) * T[0]] = np.asarray(Image.fromarray(r.astype(np.float32)).resize(T, Image.BOX))
scene["lightMost"] = save("light", np.repeat(sheet[..., None], 3, -1), np.percentile(sheet, 99.9), 2.2, 78)
around = load("around")[:288, :, :3] * WHITE; scene["aroundMost"] = save("around", around, around.max(), 4, 90)
marks = grey(load("marks")); ys, xs = np.nonzero(marks > 0.2); b = [xs.min() - 6, ys.min() - 6, xs.max() + 7, ys.max() + 7]; save("marks", np.repeat(marks[b[1]:b[3], b[0]:b[2], None], 3, -1), 1, 1, 80); scene["marks"] = [b[0] / w, b[1] / h, b[2] / w, b[3] / h]
lamps = load("lamps"); lamps[..., :3] *= WHITE / np.maximum(lamps[..., 3:], 1e-3); scene["lampsMost"] = save("lamps", lamps, most, 2.2, 88); own = load("lamps-lit"); own = own[..., :3] / np.maximum(own[..., 3:], 1e-3); scene["ownMost"] = save("lamps-lit", own, np.percentile(own, 99.3), 2.2, 84)
for name, to, size, quality in (("rock", "rock", (1024, 1024), 80), ("sandstone-dark", "sandstone-dark", (512, 512), 80), ("sky-above", "above", (1024, 1024), 84), ("flames", "flames", (1024, 512), 86)):
    if (REAL / f"{name}.png").exists(): Image.open(REAL / f"{name}.png").convert("RGB").resize(size, Image.LANCZOS).save(OUT / f"{to}.webp", quality=quality, method=6)
scene["marks"] = [round(float(v), 6) for v in scene["marks"]]; scene["lamps"] = [round(float(v), 6) for v in scene["lamps"]]
(ROOT / "web/src/scene.json").write_text(json.dumps(scene)); print(json.dumps(scene)[:600]); print("all pictures", sum(p.stat().st_size for p in OUT.glob("*.webp")) // 1024, "KB")
