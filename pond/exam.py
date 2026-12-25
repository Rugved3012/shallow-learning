"""The final numbers, on 10,000 digits that were never used before. `python -m pond.exam models/floor0.npz models/floor1.npz models/floor2.npz`

Written before any result was seen. The first floor is the one on the page, whatever its score.
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from . import digits, water
from .finer import compare
from .train import depth, read

OUT = Path(__file__).parent.parent / "models" / "results.json"
DEV = "cuda"


def right(e, y):
    return round((e.argmax(1).cpu() == y).float().mean().item(), 4)


def spread(p, n):
    """95% range of a share p out of n (Wilson)."""
    z, m = 1.96, 1 + 1.96 ** 2 / n
    c, r = (p + z * z / 2 / n) / m, z * ((p * (1 - p) + z * z / 4 / n) / n) ** 0.5 / m
    return [round(c - r, 4), round(c + r, 4)]


def like(h, seed):
    """An untrained floor: random hills with exactly the same depths as the trained one, in other places."""
    torch.manual_seed(seed); noise = depth(torch.randn(water.H // 2, water.W // 2, device=DEV)).flatten(); out = torch.empty_like(noise)
    out[noise.argsort()] = h.flatten().sort().values
    return out.view(water.H, water.W)


class Two(nn.Module):
    """The smallest quadratic reader: every digit has one pattern, its answer is the square of the match. Closest to what one wave could do."""
    def __init__(self):
        super().__init__(); self.w = nn.Linear(784, 10, bias=False); self.s = nn.Parameter(torch.tensor(1.0))

    def forward(self, x):
        return self.s * (self.w(x.flatten(1)) ** 2 + 1e-6).log()


def digital(make, x, y, cx, cy, epochs=30):
    """An ordinary program. Digits are moved, turned and resized as for the pond if they are pictures. The best of three learning rates on
    the check digits."""
    best = (0, None)
    for lr in (3e-3, 1e-2, 3e-2):
        torch.manual_seed(0); net = make().to(DEV); o = torch.optim.Adam(net.parameters(), lr); steps = epochs * (len(x) // 256); plan = torch.optim.lr_scheduler.OneCycleLR(o, lr, total_steps=steps)
        for n in range(steps):
            q = torch.randint(0, len(x), (256,), device=DEV); u = x[q]
            if u.dim() == 3:
                r = lambda s: s * (2 * torch.rand(256, device=DEV) - 1); a, z = r(0.12), 1 + r(0.06); c, t = torch.cos(a) / z, torch.sin(a) / z
                grid = F.affine_grid(torch.stack([torch.stack([c, -t, r(0.05)], -1), torch.stack([t, c, r(0.05)], -1)], 1), (256, 1, 28, 28), align_corners=False)
                u = F.grid_sample(u[:, None], grid, align_corners=False)[:, 0]
            loss = F.cross_entropy(net(u), y[q]); o.zero_grad(); loss.backward(); o.step(); plan.step()
        with torch.no_grad():
            s = right(net(cx), cy)
        if s > best[0]:
            best = (s, net)
    return best[1]


def press(h, row, col, flat, r=9):
    """The same thumb as on the page."""
    i, j = torch.meshgrid(torch.arange(water.H, device=DEV) + 0.5, torch.arange(water.W, device=DEV) + 0.5, indexing="ij")
    q = torch.hypot(j - col, i - row) / r
    return h + (flat - h) * ((1 - q) * 3).clamp(0, 1)


def main(paths, n=10000, part="exam"):
    floors = [torch.tensor(np.load(p)["h"], device=DEV) for p in paths]; x, y = digits.load(part); x, y = x[:n], torch.tensor(y[:n]); out = {}
    lx, ly = digits.load("learn"); lx, ly = lx[:n * 6], torch.tensor(ly[:n * 6]); cx, cy = digits.load("check"); cx, cy = cx[:n], torch.tensor(cy[:n])
    say = lambda k, v: (out.__setitem__(k, v), print(k, v, flush=True))

    e = [read(x, h) for h in floors]; s = [right(v, y) for v in e]
    say("trained", s); say("trained_range", spread(s[0], n)); say("per_digit", [right(e[0][y == d], y[y == d]) for d in range(10)])
    top = e[0].sort(1, descending=True).values; say("lead", dict(middle=round((top[:, 0] / top[:, 1]).median().item(), 3)))

    flat = torch.full_like(floors[0], floors[0][8:-8, 8:-8].mean().item()); some = slice(0, 8000); kinds = {"flat": [flat], "random": [like(floors[0], k) for k in range(5)]}
    for name, hs in kinds.items():
        rows = []
        for h in hs:
            a, b = read(lx[some], h), read(x, h); m, d = a.log().mean(0), a.log().std(0)
            net = digital(lambda: nn.Linear(10, 10), (a.log() - m) / d, ly[some].to(DEV), (read(cx, h).log() - m) / d, cy, 60)
            with torch.no_grad():
                rows.append(dict(alone=right(b, y), digital_reader=right(net((b.log() - m) / d), y)))
        say(name, rows)
    a = read(lx[some], floors[0]); m, d = a.log().mean(0), a.log().std(0); net = digital(lambda: nn.Linear(10, 10), (a.log() - m) / d, ly[some].to(DEV), (read(cx, floors[0]).log() - m) / d, cy, 60)
    with torch.no_grad():
        say("trained_with_digital_reader", right(net((e[0].log() - m) / d), y))

    gx, gy, gc, ge = torch.tensor(lx, device=DEV), ly.to(DEV), torch.tensor(cx, device=DEV), torch.tensor(x, device=DEV)
    small = lambda: nn.Sequential(nn.Unflatten(1, (1, 28)), nn.AvgPool2d(2), nn.Flatten(), nn.Linear(196, 24), nn.ReLU(), nn.Linear(24, 10))
    for name, make in dict(linear=lambda: nn.Sequential(nn.Flatten(), nn.Linear(784, 10)), quadratic=Two, small_network=small).items():
        net = digital(make, gx, gy, gc, cy)
        with torch.no_grad():
            say(name, dict(numbers=sum(p.numel() for p in net.parameters()), right=right(net(ge), y)))
    say("floor_numbers", int(np.load(paths[0])["theta"].size))

    say("finer_grid", compare(paths[0], part, min(n, 2000)))
    say("built_with_errors", {f"{k}%": [right(read(x[:3000], (floors[0] + k / 100 * (water.DEEP - water.SHALLOW) * F.interpolate(torch.randn(1, 1, 40, 32, device=DEV), size=(water.H, water.W), mode="bilinear")[0, 0]).clamp(water.SHALLOW, water.DEEP)), y[:3000]) for _ in range(3)] for k in (2, 5, 10, 20)})

    # Which part of the floor matters? Take away a strip of 10 rows at a time, from side to side, never touching the shore.
    h, mid = floors[0], floors[0][8:-8, 8:-8].mean(); rows = []
    for r in range(10, 150, 10):
        no = h.clone(); no[r:r + 10, 10:-10] = mid; v = read(x, no); rows.append(dict(rows=[r, r + 10], right=right(v, y), shaking=round((v.sum() / e[0].sum()).item(), 3)))
    say("without_strip", rows)

    # One press with a thumb, everywhere, on the check digits
    base = read(cx[:1000], h).argmax(1).cpu(); per = lambda p: [right(F.one_hot(p[cy[:1000] == d], 10).float(), cy[:1000][cy[:1000] == d]) for d in range(10)]; was = per(base); rows = []
    for r in range(12, water.H - 8, 8):
        for c in range(12, water.W - 8, 8):
            p = read(cx[:1000], press(h, r, c, mid)).argmax(1).cpu(); rows.append(dict(row=r, col=c, right=round((p == cy[:1000]).float().mean().item(), 3), per=per(p)))
    say("presses_before", dict(right=round((base == cy[:1000]).float().mean().item(), 3), per=was)); out["presses"] = rows
    rows.sort(key=lambda v: v["right"])
    for v in rows[:6]:
        print("  press", v["row"], v["col"], v["right"], v["per"])
    print("  middle press", rows[len(rows) // 2]["right"])
    out["floor"] = hashlib.sha256(np.load(paths[0])["h"].astype("<f4").tobytes()).hexdigest()  # the page must carry exactly this floor
    OUT.write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    count = [int(a) for a in sys.argv[1:] if a.isdigit()]
    if count:
        OUT = Path("data/trial.json")
    main([a for a in sys.argv[1:] if not a.isdigit()], *((count[0], "check") if count else (10000,)))  # a trial run never looks at the exam
