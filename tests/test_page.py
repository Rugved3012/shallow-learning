import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).parent.parent
FLOOR, RESULTS = ROOT / "models" / "floor0.npz", ROOT / "models" / "results.json"


@pytest.mark.skipif(not RESULTS.exists(), reason="the exam has not been taken yet")
def test_the_page_the_exam_and_the_training_have_the_same_floor():
    page = (ROOT / "web" / "public" / "pond" / "floor.bin").read_bytes()
    assert page == np.load(FLOOR)["h"].astype("<f4").tobytes()
    assert json.loads(RESULTS.read_text())["floor"] == hashlib.sha256(page).hexdigest()
