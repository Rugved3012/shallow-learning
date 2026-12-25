/** Draws the 200 strangers' digits on the real page with a real mouse, upright on the screen, and counts what the pond reads: node tests/draw.mjs [how many of each] */
import { readFileSync } from "node:fs";
import { open, place, wait } from "./edge.mjs";
const each = Number(process.argv[2] ?? 3), all = readFileSync(new URL("../public/pond/digits.bin", import.meta.url)), e = await open("http://localhost:5199/", { width: 1440, height: 900 }); await e.until("!!window.tank?.run", 30);
const b = await e.js(`const r=document.getElementById("water").getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]`), [cx, cy] = place(b, 64, 115), mouse = (type, x, y, down) => e.cdp("Input.dispatchMouseEvent", { type, x, y, button: down || type !== "mouseMoved" ? "left" : "none", buttons: down ? 1 : 0, clickCount: 1 });
/** Pen strokes along the middle of the ink: thin it, then walk along what is left. */
function strokes(d) {
  const n = 28, a = Uint8Array.from(d, (v) => +(v > 100)), at = (i, j) => (i < 0 || j < 0 || i >= n || j >= n ? 0 : a[i * n + j]);
  for (let more = true; more; ) { more = false; for (const t of [0, 1]) { const out = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (at(i, j)) { const p = [at(i - 1, j), at(i - 1, j + 1), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i + 1, j - 1), at(i, j - 1), at(i - 1, j - 1)], s = p.reduce((x, y) => x + y, 0), c = p.filter((v, k) => !v && p[(k + 1) % 8]).length; if (s >= 2 && s <= 6 && c === 1 && (t ? !(p[0] && p[2] && p[6]) && !(p[0] && p[4] && p[6]) : !(p[0] && p[2] && p[4]) && !(p[2] && p[4] && p[6]))) out.push(i * n + j); } out.forEach((c) => (a[c] = 0)); more ||= out.length > 0; } }
  const left = new Set([...a.keys()].filter((c) => a[c])), list = [], near = (c) => [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1].map((v) => c + v).filter((v) => left.has(v));
  while (left.size) { const start = [...left].sort((p, q) => near(p).length - near(q).length)[0], s = [start]; left.delete(start); for (let c = start, m; (m = near(c)).length; ) { c = m.sort((p, q) => Math.abs((p % n) - (c % n)) + Math.abs(Math.floor(p / n) - Math.floor(c / n)) - Math.abs((q % n) - (c % n)) - Math.abs(Math.floor(q / n) - Math.floor(c / n)))[0]; left.delete(c); s.push(c); } if (s.length > 1 || !list.length) list.push(s.map((c) => [(c % n) - 13.5, Math.floor(c / n) - 13.5])); }
  return list;
}
let right = 0, count = 0; const wrong = [];
for (let d = 0; d < 10; d++) for (let k = 0; k < each; k++) {
  const id = d * 20 + k; for (const s of strokes(all.subarray(id * 784, (id + 1) * 784))) { const p = s.map(([x, y]) => [cx + x * 7, cy + y * 7]); await mouse("mouseMoved", ...p[0]); await mouse("mousePressed", ...p[0], true); for (const q of p.slice(1)) await mouse("mouseMoved", ...q, true); await mouse("mouseReleased", ...p.at(-1)); }
  await e.until(`tank.mode()==="waves"`, 6); await e.js("tank.run(5)"); const said = Number((await e.js(`return document.getElementById("status").textContent`)).match(/It says (\d)/)?.[1] ?? -1); count++; if (said === d) right++; else wrong.push(`${d} read as ${said}`);
}
console.log(`${right} of ${count} right.`, wrong.join(", "), e.problems.join("\n")); await e.close();
