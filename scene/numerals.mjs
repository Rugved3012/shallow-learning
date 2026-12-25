/** The numbers for the edge of the tank as a picture, so that Blender can cut them into the stone. node scene/numerals.mjs */
import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { open, OUT, wait } from "../web/tests/edge.mjs";
const root = join(import.meta.dirname, ".."), PX = 1600, LEFT = -1.45, FAR = 2.05, NEAR = 1.6; // metres: the slab behind the far edge of the water
const font = readFileSync(join(root, "web/node_modules/@fontsource-variable/eczar/files/eczar-latin-wght-normal.woff2")).toString("base64"), w = Math.round(-2 * LEFT * PX), h = Math.round((FAR - NEAR) * PX), e = await open("about:blank", { width: w, height: h });
const signs = Array.from({ length: 10 }, (_, k) => `<span style="left:${((17.5 + 11 * k - 64) * 0.02 - LEFT) * PX}px">${k}</span>`).join("");
await e.js(`document.head.innerHTML='<style>@font-face{font-family:E;src:url(data:font/woff2;base64,${font});font-weight:400 800}body{margin:0;overflow:hidden;background:#000;color:#fff}span{position:absolute;top:${(FAR - 1.80) * PX}px;transform:translate(-50%,-46%);font:640 ${0.31 * PX}px/1 E;font-variant-numeric:lining-nums}</style>';document.body.innerHTML=${JSON.stringify(signs)};await document.fonts.load("640 100px E")`);
await wait(500); await e.shot("numerals"); await e.close(); copyFileSync(join(OUT, "numerals.png"), join(root, "data/render/numerals.png")); console.log(w, h);
