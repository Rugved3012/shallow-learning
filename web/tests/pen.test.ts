import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { ink, settle, type Drawing } from "../src/pen";
import { bump, Pond } from "../src/water";

const read = (name: string) => { const b = readFileSync(new URL(`../public/pond/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const floor = new Float32Array(read("floor.bin")), digits = new Uint8Array(read("digits.bin"));

/** The middle line of a digit (Zhang and Suen's thinning), as short pen strokes. */
function retrace(d: Uint8Array): Drawing {
  const n = 84, a = new Uint8Array(n * n), at = (i: number, j: number) => (i < 0 || j < 0 || i >= n || j >= n ? 0 : a[i * n + j]!);
  const g = (i: number, j: number) => (i < 0 || j < 0 || i > 27 || j > 27 ? 0 : d[i * 28 + j]!);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const y = (i + 0.5) / 3 - 0.5, x = (j + 0.5) / 3 - 0.5, y0 = Math.floor(y), x0 = Math.floor(x), v = y - y0, u = x - x0; a[i * n + j] = +((g(y0, x0) * (1 - u) + g(y0, x0 + 1) * u) * (1 - v) + (g(y0 + 1, x0) * (1 - u) + g(y0 + 1, x0 + 1) * u) * v > 110); }
  for (let more = true; more; ) { more = false;
    for (const turn of [0, 1]) { const out: number[] = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (at(i, j)) {
        const p = [at(i - 1, j), at(i - 1, j + 1), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i + 1, j - 1), at(i, j - 1), at(i - 1, j - 1)], b = p.reduce((s, v) => s + v, 0), c = p.filter((v, k) => !v && p[(k + 1) % 8]).length;
        if (b >= 2 && b <= 6 && c === 1 && (turn ? !(p[0]! && p[2]! && p[6]!) && !(p[0]! && p[4]! && p[6]!) : !(p[0]! && p[2]! && p[4]!) && !(p[2]! && p[4]! && p[6]!))) out.push(i * n + j);
      }
      out.forEach((c) => (a[c] = 0)); more ||= out.length > 0;
    } }
  const s: Drawing = [], P = (i: number, j: number) => ({ x: (j + 0.5) * 4, y: (i + 0.5) * 4 }); // four times as large, like a finger on a screen
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (at(i, j)) for (const [y, x] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) if (at(i + y, j + x)) s.push([P(i, j), P(i + y, j + x)]);
  return s;
}

test("numbers drawn again with the page's own pen are still read", () => {
  const pond = new Pond(floor); let right = 0, ours = 0, theirs = 0;
  for (let k = 0; k < 200; k++) {
    const d = digits.subarray(k * 784, (k + 1) * 784), again = ink(settle(retrace(d))); ours += again.reduce((a, b) => a + b, 0); theirs += d.reduce((a, b) => a + b, 0) / 255;
    if (pond.read(bump(again)) === Math.floor(k / 20)) right++;
  }
  console.log("read right with our pen:", right, "of 200; ink per digit, ours", (ours / 200).toFixed(0), "theirs", (theirs / 200).toFixed(0));
  expect(right).toBeGreaterThan(170);
}, 90000);

test("size and place of a drawing make no difference", () => {
  const seven = (z: number, x: number): Drawing => [[{ x, y: 0 }, { x: x + 10 * z, y: 0 }, { x: x + 4 * z, y: 18 * z }]];
  const a = ink(settle(seven(1, 0))), b = ink(settle(seven(5, 70))); a.forEach((v, c) => expect(b[c]).toBeCloseTo(v, 3));
});

test("a straight 1 and a single dot do not break the pen", () => {
  for (const d of [[[{ x: 5, y: 1 }, { x: 5, y: 60 }]], [[{ x: 5, y: 5 }]]]) expect(ink(settle(d)).every((v) => v >= 0 && v <= 1)).toBe(true);
});
