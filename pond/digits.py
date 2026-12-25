"""MNIST: 70,000 handwritten digits. `python -m pond.digits` downloads them once into data/mnist and checks every file."""
import gzip
import hashlib
import urllib.request
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent.parent / "data" / "mnist"
FROM = "https://ossci-datasets.s3.amazonaws.com/mnist/"
FILES = {
    "train-images-idx3-ubyte.gz": "f68b3c2dcbeaaa9fbdd348bbdeb94873",
    "train-labels-idx1-ubyte.gz": "d53e105ee54ea40749a09fcbcd1e9432",
    "t10k-images-idx3-ubyte.gz": "9fb629c4189551a2d022fa330f9573f3",
    "t10k-labels-idx1-ubyte.gz": "ec29112dd5afa0611ce80d1b7f02629c",
}


def download():
    HERE.mkdir(parents=True, exist_ok=True)
    for name, md5 in FILES.items():
        if not (HERE / name).exists():
            body = urllib.request.urlopen(FROM + name, timeout=60).read()
            if hashlib.md5(body).hexdigest() != md5:
                raise SystemExit(f"{name} is not the file it should be. Nothing was saved.")
            (HERE / name).write_bytes(body)
        print(name, (HERE / name).stat().st_size, "bytes, checked")


def _read(name, skip):
    path = HERE / name
    if not path.exists():
        raise SystemExit("The digits are missing. Run: python -m pond.digits")
    return np.frombuffer(gzip.decompress(path.read_bytes()), np.uint8, offset=skip)


def load(part):
    """Images from 0 to 1 and their labels. `learn` and `check` are used while training, `exam` only for the final numbers."""
    side = "t10k" if part == "exam" else "train"
    x, y = _read(f"{side}-images-idx3-ubyte.gz", 16).reshape(-1, 28, 28) / np.float32(255), _read(f"{side}-labels-idx1-ubyte.gz", 8).astype(np.int64)
    return {"learn": (x[:55000], y[:55000]), "check": (x[55000:], y[55000:]), "exam": (x, y)}[part]


if __name__ == "__main__":
    download()
