"""Carve the floor. Shows the pond a batch of digits, looks how much each lamp was shaken, and moves the floor a little so that the
right lamp is more likely to win next time. One more number is trained along the way (`sharp`): it sets how strictly a narrow win is
judged during training, cannot change which lamp wins, and is thrown away afterwards.

    python -m pond.train --out models/floor.npz
"""
import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

from . import digits, water


def depth(theta):
    """Any numbers in, a smooth floor between SHALLOW and DEEP out."""
    t = theta if theta.shape == (water.H, water.W) else F.interpolate(theta[None, None], size=(water.H, water.W), mode="bilinear", align_corners=False)[0, 0]
    return water.SHALLOW + (water.DEEP - water.SHALLOW) * torch.sigmoid(t)


@torch.no_grad()
def read(x, h, batch=250):
    """How much each lamp is shaken, for many drawings."""
    dev = h.device; run = (lambda u: water.Shake.apply(u, h, water.STEPS)) if dev.type == "cuda" else (lambda u: water.shake(u, h))
    return torch.cat([run(water.lay(x[k:k + batch], dev)) for k in range(0, len(x), batch)])


def score(x, y, h):
    return (read(x, h).argmax(1).cpu() == torch.as_tensor(y)).float().mean().item()


def train(a):
    torch.manual_seed(a.seed); dev = "cuda"
    x, y = digits.load("learn"); cx, cy = digits.load("check"); cx, cy = cx[:a.check], cy[:a.check]
    pick = torch.randperm(len(x))[:a.count].numpy(); x, y = torch.tensor(x[pick], device=dev), torch.tensor(y[pick], device=dev)
    theta = (a.rough * torch.randn(water.H // a.coarse, water.W // a.coarse, device=dev)).requires_grad_()
    sharp = torch.tensor(float(np.log(a.sharp)), device=dev, requires_grad=True)  # only for the training signal, never part of the pond
    opt = torch.optim.Adam([{"params": [theta], "lr": a.lr}, {"params": [sharp], "lr": 0.01}], betas=(0.9, 0.99))
    steps = int(a.epochs * (len(x) // a.batch)); plan = torch.optim.lr_scheduler.OneCycleLR(opt, [a.lr, 0.01], total_steps=steps, pct_start=0.15)
    t0, n, log, mean = time.time(), 0, [], 0.0
    while n < steps:
        order = torch.randperm(len(x), device=dev)
        for k in range(0, len(x) - a.batch + 1, a.batch):
            if n >= steps:
                break
            q = order[k:k + a.batch]; m = len(q); r = lambda s: s * (2 * torch.rand(m, device=dev) - 1)
            u = water.lay(x[q], dev, shift=(r(a.move), r(a.move), r(a.turn), 1 + r(a.size)))
            e = water.Shake.apply(u, depth(theta), water.STEPS)
            loss = F.cross_entropy(sharp.exp() * (e + 1e-12).log(), y[q], label_smoothing=a.smooth)
            opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_([theta], 1.0); opt.step(); plan.step(); n += 1
            mean = loss.item() if n == 1 else 0.98 * mean + 0.02 * loss.item()
            if n % a.every == 0 or n == steps:
                h = depth(theta).detach(); s = score(cx, cy, h); log.append((n, round(mean, 4), round(s, 4)))
                print(f"{n:6}/{steps} loss {mean:.3f} | unseen digits read right {s:.4f} | sharp {sharp.exp().item():.1f} | {time.time() - t0:.0f} s", flush=True)
                Path(a.out).parent.mkdir(parents=True, exist_ok=True)
                np.savez(a.out, h=h.cpu().numpy(), theta=theta.detach().cpu().numpy(), log=np.array(log), how=json.dumps(vars(a)))
    return log


def options():
    p = argparse.ArgumentParser(); add = p.add_argument
    add("--out", default="models/floor.npz"); add("--epochs", type=float, default=8); add("--count", type=int, default=55000); add("--check", type=int, default=5000)
    add("--batch", type=int, default=96); add("--lr", type=float, default=0.06); add("--coarse", type=int, default=2); add("--rough", type=float, default=0.1)
    add("--sharp", type=float, default=4.0); add("--smooth", type=float, default=0.0); add("--seed", type=int, default=0); add("--every", type=int, default=500)
    add("--move", type=float, default=0.05); add("--turn", type=float, default=0.12); add("--size", type=float, default=0.06)
    return p


if __name__ == "__main__":
    train(options().parse_args())
