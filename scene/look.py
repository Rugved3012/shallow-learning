"""Shows a .npy from Blender as a picture: python scene/look.py plate [exposure]"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
OUT = Path(__file__).parents[1] / "data/render"; a = np.load(OUT / f"{sys.argv[1]}.npy")[..., :3] * float(sys.argv[2] if len(sys.argv) > 2 else 1); a = np.maximum(a, 0)
a = (a * (2.51 * a + 0.03)) / (a * (2.43 * a + 0.59) + 0.14); im = Image.fromarray((np.clip(a, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)); im.save(OUT / f"{sys.argv[1]}.png"); print(im.size, "mean", np.load(OUT / f"{sys.argv[1]}.npy")[..., :3].mean())
