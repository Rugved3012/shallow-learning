"""Draws the result chart of the README from models/results.json. Run: python scripts/chart.py"""
import json
from pathlib import Path

r = json.loads(Path("models/results.json").read_text())
STONE, GRID, TEXT, SOFT, FLAME, WATER = "#2E3436", "#4b5254", "#E6DFCF", "#b9b2a2", "#FFB648", "#6FA79A"
mean = lambda v: sum(v) / len(v)
share = lambda v: f"{int(v * 1000 + 0.5) / 10:.1f}%"  # halves go up, as in the README
ROWS = [("The pond, floor trained", r["trained"][0], FLAME), ("The same pond, floor not trained", mean([v["alone"] for v in r["random"]]), WATER),
        ("Floor not trained + a trained program", mean([v["digital_reader"] for v in r["random"]]), WATER),
        (f"Program, one layer ({r['linear']['numbers']:,} numbers)", r["linear"]["right"], WATER), (f"Small neural network ({r['small_network']['numbers']:,} numbers)", r["small_network"]["right"], WATER)]
W, X0, X1, TOP, STEP, BAR = 860, 322, 780, 104, 42, 18
H = TOP + STEP * len(ROWS) + 42; x = lambda v: X0 + (X1 - X0) * v; low = TOP + STEP * len(ROWS) - 6
out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="Segoe UI, Helvetica, Arial, sans-serif" role="img" aria-label="' + "; ".join(f"{t}: {share(v)}" for t, v, _ in ROWS) + '">',
       f'<rect width="{W}" height="{H}" rx="6" fill="{STONE}"/>', f'<text x="32" y="42" font-size="22" font-weight="700" fill="{TEXT}">How many of 10,000 new digits are read right?</text>',
       f'<text x="32" y="66" font-size="14.5" fill="{SOFT}">Nothing in this chart was trained on these digits.</text>']
for v in (0, 0.25, 0.5, 0.75, 1):
    out += [f'<line x1="{x(v):.1f}" y1="{TOP - 12}" x2="{x(v):.1f}" y2="{low}" stroke="{GRID}"/>', f'<text x="{x(v):.1f}" y="{low + 20}" font-size="13" text-anchor="middle" fill="{SOFT}">{v:.0%}</text>']
for k, (title, v, colour) in enumerate(ROWS):
    y = TOP + k * STEP; bold = ' font-weight="700"' if not k else ""; e = x(v)
    out += [f'<text x="{X0 - 16}" y="{y + BAR / 2 + 5}" font-size="14.5" text-anchor="end"{bold} fill="{TEXT}">{title}</text>',
            f'<path d="M{X0} {y}H{e - 4:.1f}a4 4 0 0 1 4 4V{y + BAR - 4}a4 4 0 0 1 -4 4H{X0}Z" fill="{colour}"/>', f'<text x="{e + 8:.1f}" y="{y + BAR / 2 + 5}" font-size="14.5"{bold} fill="{TEXT}">{share(v)}</text>']
Path("docs").mkdir(exist_ok=True); Path("docs/result.svg").write_text("\n".join(out + ["</svg>"]), encoding="utf8")
