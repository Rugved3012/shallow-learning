import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { bump, Pond } from "../src/water";
import same from "./same.json";

const read = (name: string) => { const b = readFileSync(new URL(`../public/pond/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const floor = new Float32Array(read("floor.bin")), digits = new Uint8Array(read("digits.bin"));
const digit = (k: number) => Float32Array.from(digits.subarray(k * 784, (k + 1) * 784), (v) => v / 255);

test("a drawing lies on the water the same way as in Python", () => {
  const u = bump(digit(same.some[1]!));
  same.bump.forEach((v, j) => expect(u[118 * 128 + 40 + j]).toBeCloseTo(v, 4));
});

test("the lamps are shaken as much as in Python", () => {
  const pond = new Pond(floor);
  same.some.forEach((k, n) => {
    pond.read(bump(digit(k)));
    same.shaken[n]!.forEach((v, lamp) => expect(Math.abs(pond.shaken[lamp]! / v - 1)).toBeLessThan(0.01));
  });
});

test("it says the same to the 200 strangers' digits as in Python", () => {
  const pond = new Pond(floor), said = new Uint8Array(read("said.bin")); let other = 0;
  for (let k = 0; k < 200; k++) if (pond.read(bump(digit(k))) !== said[k]) other++;
  expect(other).toBeLessThanOrEqual(1); // a dead heat may fall the other way, because the two add up in a different precision
}, 60000);
