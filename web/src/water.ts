/** The same water as pond/water.py, cell for cell. The page draws these numbers and nothing else decides the answer. */
export const H = 160, W = 128, STEPS = 420, SHALLOW = 0.03, DEEP = 0.46, SHORE = 10;
export const LAMP_ROW = 20, LAMP_SIZE = 7, LAMPS = Array.from({ length: 10 }, (_, k) => 14 + 11 * k);
export const RING = { top: 98, left: 43, size: 42 };
const BLUR = 1.2;

const swallow = new Float32Array(H * W);
for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
  const edge = Math.min(i, H - 1 - i, j, W - 1 - j);
  swallow[i * W + j] = 0.25 * (Math.max(0, SHORE - edge) / SHORE) ** 2;
}

export class Pond {
  now = new Float32Array(H * W);
  /** How much each lamp has been shaken so far. */
  shaken = new Float64Array(10);
  steps = 0;
  private old = new Float32Array(H * W);
  private right = new Float32Array(H * W); // depth between a cell and the next one to the right
  private below = new Float32Array(H * W);
  private keep = new Float32Array(H * W);
  private share = new Float32Array(H * W);

  constructor(floor: Float32Array) {
    for (let c = 0; c < H * W; c++) { this.keep[c] = 1 - swallow[c]!; this.share[c] = 1 / (1 + swallow[c]!); }
    this.carve(floor);
  }

  carve(floor: Float32Array) {
    for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
      const c = i * W + j;
      this.right[c] = j + 1 < W ? (floor[c]! + floor[c + 1]!) / 2 : 0;
      this.below[c] = i + 1 < H ? (floor[c]! + floor[c + W]!) / 2 : 0;
    }
  }

  /** Lay a bump on still water. */
  lay(bump: Float32Array) { this.now.set(bump); this.old.set(bump); this.shaken.fill(0); this.steps = 0; }

  step() {
    const { now, old, right, below, keep, share } = this, last = (H - 1) * W;
    // The first and the last row have no neighbour above or below. At the left and right edge the depth between cells is 0.
    for (let c = 0; c < W; c++) {
      const u = now[c]!, v = now[last + c]!;
      old[c] = (2 * u - keep[c]! * old[c]! + right[c]! * (now[c + 1]! - u) + (c ? right[c - 1]! * (now[c - 1]! - u) : 0) + below[c]! * (now[c + W]! - u)) * share[c]!;
      const q = last + c;
      old[q] = (2 * v - keep[q]! * old[q]! + (c + 1 < W ? right[q]! * (now[q + 1]! - v) : 0) + right[q - 1]! * (now[q - 1]! - v) + below[q - W]! * (now[q - W]! - v)) * share[q]!;
    }
    let left = 0, u = now[W]!, before = now[W - 1]!;
    for (let c = W; c < last; c++) {
      const next = now[c + 1]!, r = right[c]!;
      old[c] = (2 * u - keep[c]! * old[c]! + r * (next - u) + left * (before - u) + below[c]! * (now[c + W]! - u) + below[c - W]! * (now[c - W]! - u)) * share[c]!;
      before = u; u = next; left = r;
    }
    this.now = old; this.old = now; this.steps++;
    for (let k = 0; k < 10; k++) {
      let e = 0;
      for (let i = LAMP_ROW; i < LAMP_ROW + LAMP_SIZE; i++) for (let j = LAMPS[k]!; j < LAMPS[k]! + LAMP_SIZE; j++) { const v = old[i * W + j]!; e += v * v; }
      this.shaken[k]! += e / LAMP_SIZE ** 2;
    }
  }

  /** The lamp that was shaken the most. */
  answer() { let best = 0; for (let k = 1; k < 10; k++) if (this.shaken[k]! > this.shaken[best]!) best = k; return best; }

  read(bump: Float32Array) { this.lay(bump); while (this.steps < STEPS) this.step(); return this.answer(); }
}

/** Lay a 28 x 28 drawing (0 to 1) on the water inside the ring, a little blurred, because water has no sharp edges. */
export function bump(drawing: ArrayLike<number>, out = new Float32Array(H * W)) {
  const s = RING.size, r = 4, a = new Float32Array(H * W), b = new Float32Array(H * W); out.fill(0);
  for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) {
    const y = Math.max(0, (i + 0.5) * 28 / s - 0.5), x = Math.max(0, (j + 0.5) * 28 / s - 0.5);
    const y0 = Math.min(27, Math.floor(y)), x0 = Math.min(27, Math.floor(x)), y1 = Math.min(27, y0 + 1), x1 = Math.min(27, x0 + 1), v = y - y0, u = x - x0;
    a[(RING.top + i) * W + RING.left + j] = (drawing[y0 * 28 + x0]! * (1 - u) + drawing[y0 * 28 + x1]! * u) * (1 - v) + (drawing[y1 * 28 + x0]! * (1 - u) + drawing[y1 * 28 + x1]! * u) * v;
  }
  const g = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-(((k - r) / BLUR) ** 2) / 2)), sum = g.reduce((p, q) => p + q);
  const i0 = RING.top - r, i1 = RING.top + s + r, j0 = RING.left - r, j1 = RING.left + s + r;
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) { let v = 0; for (let k = -r; k <= r; k++) v += a[i * W + j + k]! * g[k + r]!; b[i * W + j] = v / sum; }
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) { let v = 0; for (let k = -r; k <= r; k++) v += b[(i + k) * W + j]! * g[k + r]!; out[i * W + j] = v / sum; }
  return out;
}
