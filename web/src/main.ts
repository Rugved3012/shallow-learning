import "@fontsource-variable/eczar";
import "@fontsource/mukta/latin-400.css";
import "@fontsource/mukta/latin-600.css";
import "./style.css";
import { FAR, Look, NEAR, REACH } from "./look";
import { ink, PEN, settle, toPond, toSheet, type Drawing, type Point } from "./pen";
import { bump, H, LAMPS, Pond, RING, STEPS, W } from "./water";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const water = $("water"), status = $("status"), numbers = $("numbers"), about = $<HTMLDialogElement>("about"), thumb = $("thumb"), words = document.querySelector("main")!;
const drain = $<HTMLButtonElement>("drain"), again = $<HTMLButtonElement>("again"), restore = $<HTMLButtonElement>("restore"), stranger = $<HTMLButtonElement>("stranger");
const say = (text: string, strong = "") => { status.replaceChildren(...(strong ? [Object.assign(document.createElement("b"), { textContent: strong })] : []), text); };
const load = async (name: string) => { const r = await fetch(`${import.meta.env.BASE_URL}pond/${name}`); if (!r.ok) throw new Error(`${name} is missing`); return r.arrayBuffer(); };

async function start() {
  type Mode = "still" | "drawing" | "gathering" | "waves" | "pebble" | "answered" | "dry";
  let mode: Mode = "still";
  let finger: number | undefined, strokes: Drawing = [], from: Drawing = [], to: Drawing = [], began = 0, wait = 0; // one finger at a time
  let current: Float32Array | undefined, done: { bump: Float32Array; said: number } | undefined, before: number | undefined; // the running drawing, the last finished one, and its answer before the floor changed
  let level = 1, due = 0, thumbAt: Point | undefined, held = 0, untouched = true;

  const [learned, digits, once] = await Promise.all([load("floor.bin").then((b) => new Float32Array(b)), load("digits.bin").then((b) => new Uint8Array(b)), load("said.bin").then((b) => new Uint8Array(b))]);
  const floor = learned.slice(), pushed = new Float32Array(H * W), pond = new Pond(floor), surface = new Float32Array(H * W);
  let flat = 0; for (let i = 8; i < H - 8; i++) for (let j = 8; j < W - 8; j++) flat += learned[i * W + j]! / ((H - 16) * (W - 16));
  const look = new Look($<HTMLCanvasElement>("tank"), Math.min(screen.width, screen.height) < 600); await look.pictures(`${import.meta.env.BASE_URL}pictures/`);
  for (let k = 0; k < 10; k++) numbers.append(Object.assign(document.createElement("span"), { textContent: String(k) }));
  const signs = [...numbers.children] as HTMLElement[], changed = () => pushed.some((v) => v > 0);

  function place() {
    const w = innerWidth, h = innerHeight, wide = w >= 560 && w > h * 1.12, short = h < (wide ? 520 : 760), low = short ? 168 : 192, top = short ? 78 : 150; // most phones are short: the browser's own bars take a part
    const high = NEAR.y - FAR.y, broad = 2 * NEAR.x, tall = -high + 0.045; // the tank in the camera's picture, and with its numbers
    document.body.className = `${wide ? "wide" : "tall"}${short ? " short" : ""}`; words.removeAttribute("style"); let s = 0;
    if (wide) {
      s = Math.max(Math.min(h * (short ? 0.77 : 0.74) / -high, w * 0.54 / broad), w / 2 / REACH.side, h / (REACH.up + REACH.down)); const edge = Math.max(20, w * 0.045), x = w - broad * s / 2 - Math.min(h * 0.12, w * 0.05);
      document.body.style.setProperty("--fold", `${Math.max(0, x - REACH.side * s)}px`); // further left the picture of the stone is only mirrored
      look.view = { x, y: Math.min(REACH.up * s, h * 0.53 + (FAR.y + NEAR.y) / 2 * s), s };
      Object.assign(words.style, { left: `${edge}px`, top: "0", bottom: "0", width: `${Math.max(180, x - (short ? NEAR.x : (FAR.x + NEAR.x) / 2) * s - h * 0.05 - edge)}px` });
    } else {
      s = Math.max(Math.min(w * 0.96 / broad, (h - top - low) / tall), h / (REACH.up + REACH.down)); const room = Math.max(0, h - top - low - tall * s);
      look.view = { x: w / 2, y: Math.max(h - REACH.down * s, Math.min(REACH.up * s, top + (FAR.y + 0.045) * s + room * 0.4)), s };
    }
    const a = look.at(0, 0), b = look.at(W, H), left = look.at(0, H).x;
    document.body.style.setProperty("--top", `${a.y - 0.05 * s}px`); document.body.style.setProperty("--low", `${b.y + 12}px`);
    Object.assign(water.style, { left: `${left}px`, top: `${a.y}px`, width: `${b.x - left}px`, height: `${b.y - a.y}px` });
    signs.forEach((n, k) => { const p = look.at(LAMPS[k]! + 3.5, -10); Object.assign(n.style, { left: `${p.x}px`, top: `${p.y}px` }); }); showThumb();
  }
  const cell = (e: PointerEvent): Point => look.pick(e.clientX, e.clientY, mode === "dry");

  /** Water lifted by a finger, straight on the grid. Only for the picture while you draw. */
  function lift(d: Drawing, pen: number) {
    surface.fill(0);
    for (const s of d) for (let k = 0; k < Math.max(1, s.length - 1); k++) {
      const a = s[k]!, b = s[k + 1] ?? a, dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, r = pen + 4;
      for (let i = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)); i < Math.min(H, Math.max(a.y, b.y) + r); i++)
        for (let j = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)); j < Math.min(W, Math.max(a.x, b.x) + r); j++) {
          const x = j + 0.5, y = i + 0.5, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / l)), q = Math.hypot(x - a.x - t * dx, y - a.y - t * dy) / pen;
          const v = Math.exp(-q * q * 0.55), c = i * W + j; if (v > surface[c]!) surface[c] = v;
        }
    }
  }

  const light = (k: number) => signs.forEach((n, i) => n.classList.toggle("lit", i === k));
  /** Whatever a finger was doing is over. Called before every change of what is going on. */
  function drop() { clearTimeout(wait); finger = undefined; thumbAt = undefined; held = 0; strokes = []; }
  function letGo(u: Float32Array, next: "waves" | "pebble") {
    drop(); pond.lay(u); mode = next; due = 0; look.share.fill(0.07); light(-1); current = next === "waves" ? u : undefined; again.hidden = true;
    if (next === "waves") say("The waves are on their way to the lamps.");
  }
  function finish() {
    mode = "answered"; const said = pond.answer(), order = [...pond.shaken].sort((a, b) => b - a), times = order[0]! / order[1]!; light(said);
    if (before !== undefined) say(said === before ? "The same answer as before you changed the floor." : `Before you changed the floor it said ${before}.`, `Now it says ${said}.`);
    else say(times < 1.2 ? "It was a close call." : `That lamp was shaken ${times.toFixed(1)} times as much as the next one.`, `It says ${said}.`);
    if (current) done = { bump: current, said }; before = undefined;
  }
  function settleDown() {
    const p = strokes.flat(), size = Math.max(Math.max(...p.map((v) => v.x)) - Math.min(...p.map((v) => v.x)), Math.max(...p.map((v) => v.y)) - Math.min(...p.map((v) => v.y)));
    if (size < 7) { lift([[p[0]!]], 2.4); letGo(surface.slice(), "pebble"); say("That was a pebble. Draw a number on the water."); return; }
    from = strokes; // the camera sees the water at an angle, so the pond is given the drawing the way it looked on the screen
    to = settle(strokes.map((s) => s.map((p) => look.at(p.x, p.y)))).map((s) => s.map(toPond)); drop(); began = performance.now(); mode = "gathering";
  }
  function someone(d = Math.floor(Math.random() * 10)) {
    const id = d * 20 + Math.floor(Math.random() * 20); before = undefined; letGo(bump(Float32Array.from(digits.subarray(id * 784, (id + 1) * 784), (v) => v / 255)), "waves");
    say("The waves are on their way to the lamps.", `A stranger wrote this ${d}.`);
  }

  water.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || finger !== undefined || mode === "gathering" || (mode === "dry") !== (level < 0.5)) return;
    finger = e.pointerId; water.setPointerCapture(finger); untouched = false;
    if (mode === "dry") { thumbAt = cell(e); held = 0; return; }
    if (mode !== "drawing") { strokes = []; mode = "drawing"; look.share.fill(0.07); light(-1); before = undefined; again.hidden = true; say("Lift your finger when you are done."); }
    clearTimeout(wait); strokes.push([cell(e)]);
  });
  water.addEventListener("pointermove", (e) => {
    if (e.pointerId !== finger) return;
    if (mode === "dry") { const p = cell(e); if (thumbAt && Math.hypot(p.x - thumbAt.x, p.y - thumbAt.y) > 1) { push(thumbAt, Math.min(1, held / 0.35)); thumbAt = p; } return; }
    if (mode !== "drawing") return;
    const all = e.getCoalescedEvents?.() ?? []; // every place the finger has been since the last picture; some browsers give none
    for (const p of all.length ? all : [e]) { const q = cell(p), s = strokes.at(-1)!, l = s.at(-1)!; if (Math.hypot(q.x - l.x, q.y - l.y) > 0.8) s.push(q); }
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== finger) return; finger = undefined;
    if (mode === "dry") { if (thumbAt) { push(thumbAt, 1); thumbAt = undefined; exam(); } } // however short the press was, it ends as a whole one
    else if (mode === "drawing") { clearTimeout(wait); wait = window.setTimeout(settleDown, 750); }
  };
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) water.addEventListener(n, up);
  water.addEventListener("contextmenu", (e) => e.preventDefault());

  // The floor. A press moves it towards flat, once: pressing the same place again changes nothing more. The same thumb as in pond/exam.py
  function push(p: Point, much: number) {
    const r = 9;
    for (let i = Math.max(0, Math.floor(p.y - r)); i < Math.min(H, p.y + r); i++) for (let j = Math.max(0, Math.floor(p.x - r)); j < Math.min(W, p.x + r); j++) {
      const v = Math.min(1, Math.max(0, (1 - Math.hypot(j + 0.5 - p.x, i + 0.5 - p.y) / r) * 3)) * much, c = i * W + j;
      if (v > pushed[c]!) { pushed[c] = v; floor[c] = learned[c]! + (flat - learned[c]!) * v; }
    }
    look.floor(floor); pond.carve(floor);
  }
  const labels = () => water.setAttribute("aria-label", mode === "dry" ? "The dry floor. Press a hill with a finger or the mouse. With the keyboard: arrow keys move the thumb, Enter presses." : "The water. Draw a number with a finger or the mouse, or press a number key to use a stranger’s handwriting.");
  drain.addEventListener("click", () => {
    untouched = false; const dry = mode !== "dry"; drop(); before = undefined; mode = dry ? "dry" : "still"; light(-1);
    drain.textContent = dry ? "Fill it again" : "Drain the tank"; water.classList.toggle("dry", dry); words.classList.toggle("dry", dry); stranger.hidden = dry; restore.hidden = !changed(); again.hidden = dry || !done || !changed();
    if (dry) say(changed() ? "Press another hill, or put the floor back." : "Press a hill flat with your finger and see what the pond forgets.", "This floor is all it learned.");
    else { pond.lay(new Float32Array(H * W)); say(changed() ? (done ? "The floor has changed. Draw a number, or let go of the same drawing again." : "The floor has changed. Draw a number on the water.") : "Draw a number on the water."); }
    labels(); showThumb();
  });
  again.addEventListener("click", () => { if (!done) return; const old = done; letGo(old.bump, "waves"); before = old.said; });
  restore.addEventListener("click", () => {
    drop(); if (mode === "drawing" || mode === "waves") mode = "still"; pushed.fill(0); floor.set(learned); pond.carve(floor); look.floor(floor); restore.hidden = again.hidden = true; round++; signs.forEach((s) => s.classList.remove("gone"));
    say("The floor is as it was when the pond learned to read."); });
  stranger.addEventListener("click", () => { untouched = false; if (mode !== "gathering" && mode !== "dry") someone(); });
  $("how").addEventListener("click", () => about.showModal());

  // Keyboard: number keys on the water, arrows and Enter on the dry floor
  const spot = { x: 64, y: 100 }; let keys = false; // the ring is only for people who use the keyboard
  function showThumb() { thumb.hidden = !(mode === "dry" && keys && document.activeElement === water); const p = look.at(spot.x, spot.y, true), r = look.at(spot.x + 9, spot.y, true), n = look.at(spot.x, spot.y + 9, false), m = look.at(spot.x, spot.y - 9, false); Object.assign(thumb.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${Math.abs(r.x - p.x) * 2}px`, height: `${n.y - m.y}px` }); }
  addEventListener("pointerdown", () => { keys = false; showThumb(); }, true); water.addEventListener("focus", showThumb); water.addEventListener("blur", showThumb);
  document.addEventListener("keydown", (e) => {
    if (/^(Tab|Arrow|Enter)/.test(e.key)) { keys = true; showThumb(); }
    if (about.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key) && mode !== "dry" && mode !== "gathering") { untouched = false; someone(Number(e.key)); }
    if (document.activeElement !== water || mode !== "dry") return;
    const go = ({ ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] } as Record<string, [number, number]>)[e.key];
    if (go) { spot.x = Math.min(W - 6, Math.max(6, spot.x + go[0])); spot.y = Math.min(H - 6, Math.max(6, spot.y + go[1])); showThumb(); e.preventDefault(); }
    if ((e.key === "Enter" || e.key === " ") && level < 0.5) { push(spot, 1); exam(); e.preventDefault(); }
  });

  // What does it still know? The same 200 digits again, in the background. What the untouched floor says to them came with the page.
  const crew = Array.from({ length: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1)) }, () => new Worker(new URL("./exam.worker.ts", import.meta.url), { type: "module" }));
  const know = new Int8Array(200).fill(-1), was = Array.from({ length: 10 }, (_, d) => once.subarray(d * 20, d * 20 + 20).filter((v) => v === d).length); let round = 0;
  for (const w of crew) {
    w.postMessage({ digits });
    w.onmessage = (e: MessageEvent<{ turn: number; id: number; said: number }>) => { if (e.data.turn === round) { know[e.data.id] = e.data.said; tally(); } };
    w.onerror = () => { round++; if (mode === "dry") say("The floor has changed, but this browser could not test what the pond still knows. Fill it again and try it yourself."); };
  }
  function exam() {
    round++; know.fill(-1); restore.hidden = !changed(); say("Reading 200 numbers by strangers on the new floor…", "What does it still know?");
    const order = Array.from({ length: 200 }, (_, k) => (k % 10) * 20 + Math.floor(k / 10)); // some of every number first
    crew.forEach((w, k) => w.postMessage({ turn: round, floor, ids: order.filter((_, n) => n % crew.length === k) }));
  }
  function tally() {
    const all = was.map((w, d) => { const mine = know.subarray(d * 20, d * 20 + 20), of = mine.filter((v) => v >= 0).length; return { d, w, of, n: mine.filter((v) => v === d).length }; });
    signs.forEach((s, d) => { const a = all[d]!; if (a.of >= 6) s.classList.toggle("gone", a.n / a.of < 0.5 * a.w / 20); });
    if (mode !== "dry" || know.some((v) => v < 0)) return;
    const sum = all.reduce((s, v) => s + v.n, 0), old = was.reduce((a, b) => a + b, 0), gone = all.filter((v) => v.n < v.w / 2), worst = all.reduce((a, b) => (b.w - b.n > a.w - a.n ? b : a));
    const list = (l: number[]) => (l.length < 2 ? `${l[0]}` : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`), score = `It reads ${sum} of 200 numbers now. It was ${old}.`;
    if (gone.length) say(`${score}${gone.length === 1 ? ` It gets ${gone[0]!.n} of the twenty ${gone[0]!.d}s, and it was ${gone[0]!.w}.` : ""}`, gone.length > 8 ? "It has forgotten how to read." : `It has forgotten the ${list(gone.map((v) => v.d))}.`);
    else if (old - sum > 5) say(`${score} The ${worst.d} suffered the most.`, "That hurt a little.");
    else say(`${score} Try another hill.`, "It hardly noticed.");
  }

  let time = performance.now(), slow = 0, sharp = Math.min(devicePixelRatio, 2);
  function tick(t: number) {
    const dt = Math.max(0, Math.min(0.12, (t - time) / 1000)); slow = 0.95 * slow + 0.05 * Math.min(100, t - time); time = t;
    if (slow > 26 && sharp > 1) { sharp = Math.max(1, sharp * 0.8); slow = 16; } // a slow phone gets a coarser picture, not slower water
    if (mode === "drawing") { lift(strokes, PEN * RING.size / 28 * 1.15); look.surface(surface); look.gain = 1.6; }
    else if (mode === "gathering") {
      const k = Math.min(1, (t - began) / 480), e = k * k * (3 - 2 * k);
      lift(from.map((s, a) => s.map((p, b) => ({ x: p.x + (to[a]![b]!.x - p.x) * e, y: p.y + (to[a]![b]!.y - p.y) * e }))), PEN * RING.size / 28 * 1.15); look.surface(surface);
      if (k === 1) letGo(bump(ink(to.map((s) => s.map(toSheet)))), "waves");
    } else if (mode !== "dry" || level > 0.02) {
      due += dt * (mode === "waves" ? 100 : 80);
      while (due >= 1) { due--; if (mode === "waves" && pond.steps >= STEPS) finish(); pond.step(); }
      look.surface(pond.now); let sum = 0; for (let c = 0; c < H * W; c += 3) sum += pond.now[c]! ** 2;
      const usual = Math.sqrt(sum / (H * W / 3)), rest = mode !== "waves"; // the picture shows the waves taller while they fade
      const want = Math.min(rest ? 14 : 24, 0.17 / Math.max(usual, 0.001)) * (rest ? Math.min(1, usual / 0.012) : 1);
      look.gain += (want - look.gain) * Math.min(1, dt * 5);
    }
    if (mode === "waves") { // the flames show who is ahead: half as much shaking makes a much smaller flame
      const top = Math.max(...pond.shaken, 1e-9), far = Math.max(0, Math.min(1, (pond.steps - 110) / 250));
      for (let k = 0; k < 10; k++) look.share[k]! += (0.07 + 0.68 * far * (pond.shaken[k]! / top) ** 6 - look.share[k]!) * Math.min(1, dt * 6);
    } else { const said = mode === "answered" ? pondSaid() : -1; for (let k = 0; k < 10; k++) { const want = mode === "dry" ? 0 : k === said ? 1 : said >= 0 ? 0.03 : 0.1; look.share[k]! += (want - look.share[k]!) * Math.min(1, dt * 4); } }
    for (let k = 0; k < 10; k++) { // in the picture each lamp floats on the water under it, and stands on the floor when the water is gone
      const x0 = LAMPS[k]! + 3, c = 23 * W + x0, g = look.gain * 0.6, lim = (v: number) => Math.max(-0.2, Math.min(0.2, v)) * level;
      const want = [lim((pond.now[c + 3]! - pond.now[c - 3]!) * g), lim((pond.now[c - 3 * W]! - pond.now[c + 3 * W]!) * g), Math.max((level - 1) * 0.159 + Math.max(-0.02, Math.min(0.02, pond.now[c]! * look.gain * 0.012)) * level, look.bed(x0, 23))];
      want.forEach((v, n) => { look.bob[k * 3 + n]! += (v - look.bob[k * 3 + n]!) * 0.3; });
      const lit = signs[k]!.classList.contains("lit") ? 1 : 0, gone = signs[k]!.classList.contains("gone") ? 1 : 0; look.lit[k]! += (lit - look.lit[k]!) * Math.min(1, dt * 5); look.gone[k]! += (gone - look.gone[k]!) * Math.min(1, dt * 5);
    }
    const goal = mode === "dry" ? 0 : 1; level += (goal - level) * Math.min(1, dt * 2.6); if (Math.abs(level - goal) < 0.004) level = goal; look.fill = level;
    if (thumbAt && mode === "dry") { held += dt; push(thumbAt, Math.min(1, held / 0.35)); }
    look.draw(t / 1000, sharp);
  }
  const pondSaid = () => done?.said ?? -1;

  place(); addEventListener("resize", () => { if (mode === "drawing") { drop(); mode = "still"; pond.lay(new Float32Array(H * W)); say("Draw a number on the water."); } drop(); place(); });
  look.floor(floor); look.surface(pond.now); labels(); drain.disabled = stranger.disabled = false; say("Draw a number on the water.", document.body.className === "tall short" ? "This pond can read." : "");
  const frame = (t: number) => { tick(t); requestAnimationFrame(frame); }; requestAnimationFrame((t) => { time = t; frame(t); });
  setTimeout(() => { if (untouched && !about.open) someone(); }, 2200); // nobody has done anything yet: show what the pond can do

  // Only while building: play time by hand, for a window that is not on the screen.
  if (import.meta.env.DEV) Object.assign(window, { tank: { run(seconds: number) { for (let k = 0; k < seconds * 60; k++) tick(time + 1000 / 60); }, someone, pond, floor, learned, look, know, mode: () => mode, at: (x: number, y: number, dry = false) => look.at(x, y, dry) } });
}

function sorry(why: string) {
  document.body.className ||= innerWidth > innerHeight ? "wide plain" : "tall plain"; drain.textContent = "Try again"; drain.disabled = false; drain.onclick = () => location.reload(); stranger.hidden = true;
  say(why, "The pond cannot be filled.");
}
$<HTMLCanvasElement>("tank").addEventListener("webglcontextlost", () => sorry("The picture of the water was lost. That can happen when a device is short of memory."));
start().catch((e: unknown) => { console.error(e); sorry(e instanceof Error && /WebGL/.test(e.message) ? e.message : "Something did not load. Check your connection and try again."); });
