"""Makes the whole sky out of Codex's upper half: python scene/prepare.py. Needs Pillow and numpy."""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).parents[1]; real, out = ROOT / "art/out/real/sky.png", ROOT / "data/render/sky-full.png"; W, H = 2048, 512
up = np.asarray(Image.open(real).convert("RGB").resize((W, H), Image.LANCZOS), np.float32) / 255
n = W // 24; fade = np.linspace(0.5, 0, n)[None, :, None]; left, right = up[:, :n].copy(), up[:, -n:].copy()  # close the join
up[:, :n] = left * (1 - fade) + right[:, ::-1] * fade; up[:, -n:] = right * (1 - fade[:, ::-1]) + left[:, ::-1] * fade[:, ::-1]
ground = np.repeat(up[-1:].mean(1, keepdims=True) * 0.25, W, 1).repeat(H, 0); Image.fromarray((np.concatenate([up, ground]) * 255).round().astype(np.uint8)).save(out)
