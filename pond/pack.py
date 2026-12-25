"""Pack a trained floor for the page: `python -m pond.pack models/floor.npz`.

web/public/pond/floor.bin    the depth of the floor, 160 x 128 little-endian floats
web/public/pond/digits.bin   200 digits by strangers, 20 of each number, 28 x 28 bytes each, sorted by number. From the check digits,
                             never from the exam: the page and its tests must not use up the exam
web/public/pond/said.bin     what this floor says to each of the 200, so that the page knows it before anybody touches the floor
web/tests/same.json          a few sums of this water, so that the page can prove it runs the same water
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch

from . import digits, water

WEB = Path(__file__).parent.parent / "web"


def main(path):
    h = np.load(path)["h"].astype("<f4"); x, y = digits.load("check")
    out = WEB / "public" / "pond"; out.mkdir(parents=True, exist_ok=True); (WEB / "tests").mkdir(exist_ok=True)
    pick = np.concatenate([np.flatnonzero(y == d)[:20] for d in range(10)])  # the first 20 of each, not chosen by who was right
    small = (x[pick] * 255).round().astype(np.uint8); (out / "floor.bin").write_bytes(h.tobytes()); (out / "digits.bin").write_bytes(small.tobytes())
    some = [0, 45, 87, 130, 199]; u = water.lay(small[some] / np.float32(255)); e = water.shake(u, torch.tensor(h))
    every = torch.cat([water.shake(water.lay(small[k:k + 50] / np.float32(255)), torch.tensor(h)) for k in range(0, 200, 50)]).argmax(1)
    (out / "said.bin").write_bytes(every.numpy().astype(np.uint8).tobytes()); every = every.reshape(10, 20)
    right = [int((every[d] == d).sum()) for d in range(10)]
    (WEB / "tests" / "same.json").write_text(json.dumps(dict(some=some, bump=[round(float(v), 6) for v in u[1, 118, 40:90]], shaken=[[float(f"{v:.6g}") for v in r] for r in e.tolist()])))
    print("right out of 20 for each number:", right)


if __name__ == "__main__":
    main(sys.argv[1])
