/** Opens the page in a hidden Edge window with a real mouse and keyboard. No extra packages needed. Used by play.mjs and film.mjs. */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const EDGE = process.env.EDGE ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", PORT = 9378;
export const OUT = resolve(import.meta.dirname, "out");
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Where a cell of the water is on the screen, worked out from the box around the water and the camera of scene.json. z in metres: 0 is the water, the dry floor is about 0.1 lower. */
export function place([left, , right, bottom], x, y, z = 0) {
  const { pitch, dist } = JSON.parse(readFileSync(resolve(import.meta.dirname, "../src/scene.json"), "utf8")), c = Math.cos(pitch), s = Math.sin(pitch), film = (x, y, z) => { const a = (80 - y) * 0.02 + dist * c, b = z - dist * s, far = a * c - b * s; return [(x - 64) * 0.02 / far, (a * s + b * c) / far]; };
  const near = film(128, 160, 0), much = (right - left) / 2 / near[0], at = film(x, y, z); return [(left + right) / 2 + at[0] * much, bottom + (near[1] - at[1]) * much];
}

export async function open(url, { width = 1600, height = 900, flags = [] } = {}) {
  mkdirSync(OUT, { recursive: true });
  const home = mkdtempSync(join(tmpdir(), "pond-")), edge = spawn(EDGE, [`--user-data-dir=${home}`, "--headless=new", `--remote-debugging-port=${PORT}`, "--mute-audio", "--no-first-run", "--disable-sync", `--window-size=${width},${height}`, ...flags, "about:blank"], { stdio: "ignore" });
  let tab;
  for (let i = 0; i < 80 && !tab; i++) { await wait(250); try { tab = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page"); } catch { /* still starting */ } }
  const ws = new WebSocket(tab.webSocketDebuggerUrl), open = new Map(), problems = [], seen = new Map();
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { open.get(m.id)?.(m); open.delete(m.id); }
    else if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) problems.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
    else for (const f of seen.get(m.method) ?? []) f(m.params);
  };
  const cdp = (method, params = {}) => new Promise((ok, no) => { const id = ++n; open.set(id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (code) => { const r = await cdp("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  await cdp("Runtime.enable"); await cdp("Page.enable");
  const size = (w, h) => cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await size(width, height);
  await cdp("Page.navigate", { url });
  const press = async (key) => { const o = { key, code: key === " " ? "Space" : `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) }; await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...o }); await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...o }); };
  const click = async (selector) => { const [x, y] = await js(`const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`); for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 }); };
  const shot = async (name, format = "png") => writeFileSync(join(OUT, `${name}.${format}`), Buffer.from((await cdp("Page.captureScreenshot", { format, ...(format === "png" ? {} : { quality: 92 }) })).data, "base64"));
  const until = async (code, seconds = 60) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(120)) { const v = await js(`return ${code}`); if (v) return v; } throw new Error(`waited ${seconds} s for: ${code}`); };
  const close = async () => { await Promise.race([cdp("Browser.close").catch(() => 0), wait(1500)]); edge.kill(); for (let k = 0; k < 40; k++) { try { await fetch(`http://127.0.0.1:${PORT}/json`); await wait(150); } catch { break; } } await wait(300); try { rmSync(home, { recursive: true, force: true, maxRetries: 5 }); } catch { /* still closing */ } };
  return { cdp, js, press, click, shot, until, size, problems, close, on: (what, f) => seen.set(what, [...(seen.get(what) ?? []), f]) };
}
