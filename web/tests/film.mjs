/** Films the page for the README: draw a 7, drain the tank, press one hill flat, let go of the same 7 again. Needs `npm run dev` and ffmpeg.
 *  The page gets a clock that only moves when a picture has been taken, so the waves in the film are as fast as on the page. */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { open, OUT, place } from "./edge.mjs";

const FPS = 30, W = 1280, H = 720, dir = join(OUT, "film"), hill = [44, 52]; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const e = await open("about:blank", { width: W, height: H }); let n = 0;
await e.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{let now=0,id=1,jobs=[],next=[];performance.now=()=>now;
window.setTimeout=(f,ms=0,...a)=>{jobs.push({id,at:now+ms,f:()=>f(...a)});return id++};window.clearTimeout=(k)=>{jobs=jobs.filter((j)=>j.id!==k)};window.requestAnimationFrame=(f)=>{next.push(f);return id++};
window.go=(ms)=>{now+=ms;const due=jobs.filter((j)=>j.at<=now);jobs=jobs.filter((j)=>j.at>now);due.forEach((j)=>j.f());const l=next;next=[];l.forEach((f)=>f(now))};
addEventListener("DOMContentLoaded",()=>{const d=document.createElement("div");d.style.cssText="position:fixed;z-index:9;width:30px;height:30px;margin:-15px;border-radius:50%;pointer-events:none;background:rgb(230 223 207/.28);border:2px solid rgb(230 223 207/.85);left:-50px;top:0";document.body.append(d);
for(const t of ["pointermove","pointerdown","pointerup"])addEventListener(t,(e)=>{d.style.left=e.clientX+"px";d.style.top=e.clientY+"px";d.style.transform=e.buttons?"scale(.78)":""},true)})})()` });
await e.cdp("Page.navigate", { url: "http://localhost:5199/" }); await e.until(`!document.getElementById("stranger")?.disabled`, 30); await e.js("await document.fonts.ready");
await e.cdp("Animation.enable"); await e.cdp("Animation.setPlaybackRate", { playbackRate: 0.35 }); // fades follow the real clock, and a picture takes about three times as long as it is shown
const mouse = (type, x, y, down) => e.cdp("Input.dispatchMouseEvent", { type, x, y, button: down || type !== "mouseMoved" ? "left" : "none", buttons: down ? 1 : 0, clickCount: 1 });
const shot = async () => { await e.js(`go(${500 / FPS});go(${500 / FPS})`); writeFileSync(join(dir, `${String(n++).padStart(5, "0")}.jpg`), Buffer.from((await e.cdp("Page.captureScreenshot", { format: "jpeg", quality: 94 })).data, "base64")); };
const hold = async (s) => { for (let k = 0; k < s * FPS; k++) await shot(); };
const text = () => e.js(`return document.getElementById("status").textContent`), till = async (r, most = 12) => { for (let k = 0; k < most * FPS && !r.test(await text()); k++) await shot(); if (!r.test(await text())) throw new Error(`never said ${r}: ${await text()}`); console.log((n / FPS).toFixed(1), "s", await text()); };
const spot = async (x, y, z = 0) => place(await e.js(`const r=document.getElementById("water").getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]`), x, y, z), middle = (q) => e.js(`const r=document.querySelector(${JSON.stringify(q)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`);
let at = [700, 640]; const go = async (to, s, down = false) => { const from = at, m = Math.max(1, Math.round(s * FPS)); for (let k = 1; k <= m; k++) { const t = k / m, q = down ? t : t * t * (3 - 2 * t); at = [from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q]; await mouse("mouseMoved", ...at, down); await shot(); } };
const click = async (q, s) => { await go(await middle(q), s); await mouse("mousePressed", ...at, true); await shot(); await shot(); await mouse("mouseReleased", ...at); };

await hold(0.3); await go(await spot(51, 105), 0.6); await mouse("mousePressed", ...at, true); await go(await spot(76, 104), 0.5, true); await go(await spot(70, 116), 0.35, true); await go(await spot(61, 135), 0.45, true); await mouse("mouseReleased", ...at);
await till(/^It says/); if (!(await text()).startsWith("It says 7")) throw new Error("not read as a 7"); await hold(1.5);
await click("#drain", 0.7); await hold(1.1); await go(await spot(...hill, -0.1), 0.7); await mouse("mousePressed", ...at, true); await hold(0.5); await mouse("mouseReleased", ...at); await till(/of 200 numbers now/); await hold(2.4);
await click("#drain", 0.8); await hold(0.9); await click("#again", 0.5); await till(/^Now it says/); await hold(2.6); await e.close();

const from = ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(dir, "%05d.jpg")], to = (f) => join(import.meta.dirname, "../../docs", f); mkdirSync(to(""), { recursive: true });
execFileSync("ffmpeg", [...from, "-vf", "fps=15,scale=800:-1:flags=lanczos", "-c:v", "libwebp_anim", "-quality", "52", "-compression_level", "5", "-loop", "0", to("pond.webp")]);
execFileSync("ffmpeg", [...from, "-c:v", "libx264", "-crf", "21", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", to("pond.mp4")]); console.log(`${n} pictures, ${(n / FPS).toFixed(1)} s`);
