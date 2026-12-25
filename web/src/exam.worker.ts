import { bump, Pond } from "./water";

/** Reads digits on a given floor in the background. A newer floor makes it drop the older one. */
let pond: Pond | undefined, digits: Uint8Array | undefined, turn = 0;
self.onmessage = async (e: MessageEvent<{ digits?: Uint8Array; floor?: Float32Array; ids?: number[]; turn?: number }>) => {
  const m = e.data; if (m.digits) { digits = m.digits; return; }
  const mine = (turn = m.turn!); if (pond) pond.carve(m.floor!); else pond = new Pond(m.floor!);
  for (const id of m.ids!) {
    const said = pond.read(bump(Float32Array.from(digits!.subarray(id * 784, (id + 1) * 784), (v) => v / 255)));
    self.postMessage({ turn: mine, id, said }); await new Promise((r) => setTimeout(r)); if (turn !== mine) return;
  }
};
