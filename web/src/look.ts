import { BEND, BEND_VERTEX, FRAGMENT, LIT, VERTEX } from "./shader";
import scene from "./scene.json";
import { DEEP, H, W } from "./water";

/** Where the camera's picture lies on the screen: the middle of the lens in pixels, and how many pixels one unit of the picture has. */
export type View = { x: number; y: number; s: number };
type Program = { p: WebGLProgram; at: (n: string) => WebGLUniformLocation | null };
const COS = Math.cos(scene.pitch), SIN = Math.sin(scene.pitch), EYE = [-scene.dist * COS, scene.dist * SIN] as const, CELL = 0.02, DEPTH = 0.15, RELIEF = 0.088; // the same numbers as in shader.ts
const PICTURES = ["plate", "light", "marks", "lamps", "lamps-lit", "rock", "sandstone-dark", "around", "above", "flames"] as const;

/** Where a place in the tank is in the camera's picture. x to the right, y away, z up, in metres. */
export function film(x: number, y: number, z: number) { const a = y - EYE[0], b = z - EYE[1], far = a * COS - b * SIN; return { x: x / far, y: (a * SIN + b * COS) / far }; }
const cell = (x: number, y: number, z: number) => film((x - W / 2) * CELL, (H / 2 - y) * CELL, z);
export const NEAR = cell(W, H, 0), FAR = cell(W, 0, 0), REACH = { side: scene.wide / 2, up: scene.shift + scene.wide / 2 / scene.aspect, down: scene.wide / 2 / scene.aspect - scene.shift };

export class Look {
  fill = 1; gain = 1; view: View = { x: 0, y: 0, s: 1 }; share = new Float32Array(10); bob = new Float32Array(30); lit = new Float32Array(10); gone = new Float32Array(10);
  private gl: WebGL2RenderingContext; private main: Program; private light: Program; private bend: Program; private grid: WebGLVertexArrayObject; private none: WebGLVertexArrayObject; private stale = true;
  private water = new Float32Array(H * W * 4); private calm = new Float32Array(H * W); private half = new Float32Array(H * W); private ground = new Float32Array(H * W * 4); private tex: Record<string, WebGLTexture> = {}; private into: Record<string, { f: WebGLFramebuffer; w: number; h: number }> = {};

  constructor(private canvas: HTMLCanvasElement, private small: boolean) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("This browser cannot draw the water (WebGL 2 is missing).");
    this.gl = gl; this.main = this.program(VERTEX, FRAGMENT); this.light = this.program(VERTEX, LIT); this.bend = this.program(BEND_VERTEX, BEND); this.none = gl.createVertexArray()!; this.grid = gl.createVertexArray()!;
    gl.bindVertexArray(this.grid); const list = new Uint16Array(H * W * 6), n = W + 1;
    for (let i = 0, k = 0; i < H; i++) for (let j = 0; j < W; j++) { const a = i * n + j; for (const v of [a, a + 1, a + n, a + 1, a + n + 1, a + n]) list[k++] = v; }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, list, gl.STATIC_DRAW);
    this.tex.uWater = this.numbers(gl.RGBA16F, W, H); this.tex.uGround = this.numbers(gl.RGBA16F, W, H); const k = small ? 3 : 4; this.target("uLight", W * k, H * k); this.target("uBend", W * 2, H * 2);
  }

  private program(vertex: string, fragment: string): Program {
    const gl = this.gl, p = gl.createProgram()!, at: Record<string, WebGLUniformLocation | null> = {};
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader"); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link"); return { p, at: (n) => (n in at ? at[n]! : (at[n] = gl.getUniformLocation(p, n))) };
  }
  private numbers(kind: number, w: number, h: number) {
    const gl = this.gl, t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  private target(name: string, w: number, h: number) { const gl = this.gl, t = (this.tex[name] = this.numbers(gl.RGBA8, w, h)), f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); this.into[name] = { f, w, h }; }
  private use(p: Program, ...names: string[]) { const gl = this.gl; gl.useProgram(p.p); names.forEach((n, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, this.tex[n]!); gl.uniform1i(p.at(n), k); }); }

  async pictures(base: string) {
    const gl = this.gl, as: Record<(typeof PICTURES)[number], string> = { plate: "uPlate", light: "uFlames", marks: "uMarks", lamps: "uLamps", "lamps-lit": "uOwn", rock: "uFloor", "sandstone-dark": "uWall", around: "uAround", above: "uAbove", flames: "uFire" };
    await Promise.all(PICTURES.map(async (name) => {
      const r = await fetch(`${base}${name === "plate" && this.small ? "plate-small" : name}.webp`); if (!r.ok) throw new Error(`${name} is missing`);
      const im = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }); // Image.decode() never ends in a window that is covered
      const t = (this.tex[as[name]] = gl.createTexture()!); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); im.close();
      const wrap = name === "plate" || name === "above" ? gl.MIRRORED_REPEAT : name === "rock" || name === "sandstone-dark" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, name === "around" ? gl.REPEAT : wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const more = gl.getExtension("EXT_texture_filter_anisotropic"); if (more && wrap === gl.REPEAT) gl.texParameteri(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }));
  }

  /** The floor: how high it is and how steep. The light on it is worked out before the next picture. */
  floor(depth: Float32Array) {
    const g = this.ground, up = (i: number, j: number) => 1 - depth[Math.min(H - 1, Math.max(0, i)) * W + Math.min(W - 1, Math.max(0, j))]! / DEEP;
    for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) { const c = (i * W + j) * 4; g[c] = depth[i * W + j]! / DEEP; g[c + 1] = (up(i, j + 1) - up(i, j - 1)) / 2; g[c + 2] = (up(i + 1, j) - up(i - 1, j)) / 2; g[c + 3] = 1; }
    this.send("uGround", g); this.stale = true;
  }
  /** The surface for the picture: every cell a little mixed with its neighbours, so that the grid does not show. The pond itself is not touched. */
  surface(from: Float32Array) {
    const t = this.water, u = this.calm, m = this.half;
    for (let i = 0, c = 0; i < H; i++) for (let j = 0; j < W; j++, c++) m[c] = ((j ? from[c - 1]! : from[c]!) + 2 * from[c]! + (j < W - 1 ? from[c + 1]! : from[c]!)) / 4;
    for (let i = 0, c = 0; i < H; i++) for (let j = 0; j < W; j++, c++) u[c] = ((i ? m[c - W]! : m[c]!) + 2 * m[c]! + (i < H - 1 ? m[c + W]! : m[c]!)) / 4;
    for (let i = 0, c = 0; i < H; i++) for (let j = 0; j < W; j++, c++) { const v = u[c]!, q = c * 4; t[q] = v; t[q + 1] = ((j < W - 1 ? u[c + 1]! : v) - (j ? u[c - 1]! : v)) / 2; t[q + 2] = ((i < H - 1 ? u[c + W]! : v) - (i ? u[c - W]! : v)) / 2; t[q + 3] = 1; }
    this.send("uWater", t);
  }
  private send(name: string, data: Float32Array) { const gl = this.gl; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, this.tex[name]!); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.FLOAT, data); }

  /** How high the floor stands at a cell, in metres. Still water is at 0. */
  bed(x: number, y: number) { const c = Math.min(H - 1, Math.max(0, Math.floor(y))) * W + Math.min(W - 1, Math.max(0, Math.floor(x))); return (1 - this.ground[c * 4]!) * RELIEF - DEPTH; }
  /** From a cell to the screen, on the water or on the dry floor. */
  at(x: number, y: number, dry = false) { const f = cell(x, y, dry ? this.bed(x, y) : 0), v = this.view; return { x: v.x + f.x * v.s, y: v.y - f.y * v.s }; }
  /** From the screen to a cell. */
  pick(px: number, py: number, dry = false) {
    const v = this.view, a = (px - v.x) / v.s, b = (v.y - py) / v.s, down = SIN - b * COS; let z = 0, x = 0, y = 0;
    for (let k = 0; k < (dry ? 6 : 1); k++) { const t = (EYE[1] - z) / down; x = (a * t) / CELL + W / 2; y = H / 2 - (EYE[0] + (COS + b * SIN) * t) / CELL; if (dry) z = k ? (z + this.bed(x, y)) / 2 : -0.1; }
    return { x: Math.min(W, Math.max(0, x)), y: Math.min(H, Math.max(0, y)) };
  }

  draw(time: number, sharpness: number) {
    const gl = this.gl, c = this.canvas, w = Math.round(c.clientWidth * sharpness), h = Math.round(c.clientHeight * sharpness), v = this.view;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (this.stale) { const t = this.into.uLight!; this.use(this.light, "uGround", "uFloor", "uAround"); gl.bindVertexArray(this.none); gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.w, t.h); gl.uniform2f(this.light.at("uLitSize"), t.w, t.h); gl.uniform1f(this.light.at("uAroundMost"), scene.aroundMost); gl.drawArrays(gl.TRIANGLES, 0, 3); this.stale = false; }
    if (this.fill > 0) {
      const t = this.into.uBend!; this.use(this.bend, "uWater"); gl.bindVertexArray(this.grid); gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.w, t.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(this.bend.at("uBendSize"), t.w, t.h); gl.uniform1f(this.bend.at("uGain"), this.gain); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawElements(gl.TRIANGLES, H * W * 6, gl.UNSIGNED_SHORT, 0); gl.disable(gl.BLEND);
    }
    const p = this.main, u = p.at; this.use(p, "uAround", "uWater", "uGround", "uLight", "uBend", "uPlate", "uLamps", "uOwn", "uFlames", "uMarks", "uFloor", "uWall", "uAbove", "uFire"); gl.bindVertexArray(this.none); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.uniform2f(u("uSize"), w, h); gl.uniform3f(u("uView"), v.x * sharpness, v.y * sharpness, v.s * sharpness); gl.uniform4f(u("uEye"), EYE[0], EYE[1], COS, SIN); gl.uniform4f(u("uPlateMap"), scene.wide, scene.shift, scene.aspect, 0);
    gl.uniform4fv(u("uLampBox"), scene.lamps); gl.uniform4fv(u("uMarkBox"), scene.marks); gl.uniform4f(u("uMost"), scene.plateMost, scene.lightMost, scene.lampsMost, scene.ownMost); gl.uniform1f(u("uAroundMost"), scene.aroundMost); gl.uniform1f(u("uExposure"), 0.8); gl.uniform1f(u("uSky"), 11);
    gl.uniform1f(u("uTime"), time % 600); gl.uniform1f(u("uFill"), this.fill); gl.uniform1f(u("uGain"), this.gain); gl.uniform1fv(u("uShare"), this.share); gl.uniform1fv(u("uLit"), this.lit); gl.uniform1fv(u("uGone"), this.gone); gl.uniform3fv(u("uBob"), this.bob); gl.uniform3fv(u("uWick"), scene.wicks.flat()); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
