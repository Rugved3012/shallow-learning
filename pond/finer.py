"""Is it the water, or a trick of the grid? Runs the same floor with cells and time steps half as big and reads the same digits."""
import sys

import numpy as np
import torch
import torch.nn.functional as F

from . import digits, water


@torch.no_grad()
def compare(path, part="check", count=1000, batch=50):
    h = torch.tensor(np.load(path)["h"], device="cuda"); x, y = digits.load(part); x, y = x[:count], torch.tensor(y[:count])
    fine = F.interpolate(h[None, None], scale_factor=2, mode="bilinear", align_corners=False)[0, 0]; out = []
    for scale, floor in ((1, h), (2, fine)):
        out.append(torch.cat([water.shake(water.lay(x[k:k + batch], "cuda", scale=scale), floor, water.STEPS * scale, scale).argmax(1).cpu() for k in range(0, count, batch)]))
    return dict(normal=(out[0] == y).float().mean().item(), finer=(out[1] == y).float().mean().item(), same_answer=(out[0] == out[1]).float().mean().item())


if __name__ == "__main__":
    print(compare(sys.argv[1], count=int(sys.argv[2]) if len(sys.argv) > 2 else 1000))
