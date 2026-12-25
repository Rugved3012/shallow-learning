import { RING } from "./water";

export type Point = { x: number; y: number };
export type Drawing = Point[][];
/** Half the width of the line, in pixels of a 28 x 28 digit. */
export const PEN = 1.25;

/** Strokes on a 28 x 28 sheet become grey values from 0 to 1. */
export function ink(strokes: Drawing) {
  const out = new Float32Array(784);
  for (const s of strokes) for (let k = 0; k < Math.max(1, s.length - 1); k++) {
    const a = s[k]!, b = s[k + 1] ?? a, dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1;
    for (let i = Math.max(0, Math.floor(Math.min(a.y, b.y) - 3)); i < Math.min(28, Math.max(a.y, b.y) + 3); i++)
      for (let j = Math.max(0, Math.floor(Math.min(a.x, b.x) - 3)); j < Math.min(28, Math.max(a.x, b.x) + 3); j++) {
        const px = j + 0.5, py = i + 0.5, t = Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / l));
        const v = Math.min(1, Math.max(0, PEN + 0.5 - Math.hypot(px - a.x - t * dx, py - a.y - t * dy))); const c = i * 28 + j; if (v > out[c]!) out[c] = v;
      }
  }
  return out;
}

/** The way the digits it learned from were prepared: 20 pixels for the longer side, centre of weight in the middle of 28 x 28.
 *  Gives the size and the shift that take a drawing there. */
export function settle(strokes: Drawing) {
  const p = strokes.flat(), x0 = Math.min(...p.map((v) => v.x)), x1 = Math.max(...p.map((v) => v.x)), y0 = Math.min(...p.map((v) => v.y)), y1 = Math.max(...p.map((v) => v.y));
  const size = Math.min(60, (20 - 2 * PEN) / Math.max(x1 - x0, y1 - y0, 1e-6)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const to = (dx: number, dy: number) => strokes.map((s) => s.map((v) => ({ x: (v.x - mx) * size + 14 + dx, y: (v.y - my) * size + 14 + dy })));
  const first = ink(to(0, 0)); let sum = 0, cx = 0, cy = 0;
  first.forEach((v, c) => { sum += v; cx += v * ((c % 28) + 0.5); cy += v * (Math.floor(c / 28) + 0.5); });
  return to(sum ? 14 - cx / sum : 0, sum ? 14 - cy / sum : 0);
}

/** From cells of the pond to pixels of the 28 x 28 sheet, and back. */
export const toSheet = (p: Point): Point => ({ x: (p.x - RING.left) * 28 / RING.size, y: (p.y - RING.top) * 28 / RING.size });
export const toPond = (p: Point): Point => ({ x: p.x * RING.size / 28 + RING.left, y: p.y * RING.size / 28 + RING.top });
