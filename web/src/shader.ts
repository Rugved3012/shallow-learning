/** Everything is measured in metres: x to the right, y away from you, z up, still water at z = 0. One cell of the water is 2 cm. */
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
const vec2 HALF = vec2(1.28, 1.6), CELLS = vec2(128.0, 160.0);
const float DEPTH = 0.15, RELIEF = 0.088, BRIM = 0.036, WAVE = 0.020; // the tank, how high its hills are shown, the edge, how high a wave is shown
const vec3 FIRE = vec3(1.0, 0.47, 0.13);
uniform sampler2D uAround; uniform float uAroundMost;
vec2 onTank(vec2 p) { return vec2(p.x + HALF.x, HALF.y - p.y) / (2.0 * HALF); }
vec3 around(vec3 d, float blur) { // the sky and the steps, as the water sees them
  vec3 e = textureLod(uAround, vec2(0.5 + atan(d.x, d.y) / 6.2831853, min((1.5707963 - asin(clamp(d.z, -1.0, 1.0))) / 3.1415927 * 512.0 / 288.0, 0.99)), blur).rgb;
  e *= e; return e * e * uAroundMost;
}
vec4 smoothly(sampler2D t, vec2 uv) { // four samples placed so that they add up to a smooth curve through the cells
  vec2 p = uv * CELLS - 0.5, f = fract(p); p -= f;
  vec2 a = f * f, b = a * f, w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * a + 3.0 * b) / 6.0, w3 = b / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (p - 0.5 + w1 / g0) / CELLS, h1 = (p + 1.5 + w3 / g1) / CELLS;
  return g0.y * (g0.x * texture(t, h0) + g1.x * texture(t, vec2(h1.x, h0.y))) + g1.y * (g0.x * texture(t, vec2(h0.x, h1.y)) + g1.x * texture(t, h1));
}
`;

export const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;

/** The light on the dry floor, worked out once whenever the floor changes: from every place, how much of the evening sky can be seen
 *  past the hills around it? Colour: the light, as a square root. Alpha: the height of the floor. */
export const LIT = `${HEAD}
uniform sampler2D uGround, uFloor; uniform vec2 uLitSize; out vec4 color;
float grain(vec2 p) { return dot(texture(uFloor, p * 0.72).rgb, vec3(0.33)); }
vec2 wander(vec2 p) { return vec2(grain(p * 0.31 + 0.13) - grain(p * 0.31 + 0.61), grain(p.yx * 0.31 + 0.37) - grain(p.yx * 0.31 + 0.83)) * 0.03 + vec2(grain(p * 1.3) - grain(p * 1.3 + 0.5), grain(p.yx * 1.3) - grain(p.yx * 1.3 + 0.5)) * 0.012; } // water-worn rock has no clean outlines. At most one cell
float high(vec2 q) { return clamp(1.0 - smoothly(uGround, q).x, 0.0, 1.0); }
float quick(vec2 p) { vec2 q = onTank(p); return any(greaterThan(abs(q - 0.5), vec2(0.5))) ? DEPTH + 0.05 : (1.0 - texture(uGround, q).x) * RELIEF; }
void main() {
  vec2 q = gl_FragCoord.xy / uLitSize, p = vec2(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0) * HALF, e = vec2(0.006, 0.0), o = wander(p); p += o; q = onTank(p);
  float bed = high(q), z = bed * RELIEF; vec2 step1 = e.xx / (2.0 * HALF);
  vec2 slope = vec2(high(q + vec2(step1.x, 0.0)) - high(q - vec2(step1.x, 0.0)), high(q - vec2(0.0, step1.y)) - high(q + vec2(0.0, step1.y))) * RELIEF / (2.0 * e.x);
  slope += vec2(grain(p + e.xy * 0.5) - grain(p - e.xy * 0.5), grain(p + e.yx * 0.5) - grain(p - e.yx * 0.5)) * 2.4;
  vec3 n = normalize(vec3(-slope, 1.0)), sum = vec3(0.0); float open = 0.0;
  for (int i = 0; i < 20; i++) {
    float a = (float(i) + 0.5) * 0.31415927, top = 0.0, d = 0.012; vec2 way = vec2(cos(a), sin(a));
    for (int s = 0; s < 9; s++) { top = max(top, (quick(p + way * d) - z) / d); d *= 1.46; }
    float up = atan(top);
    for (int k = 0; k < 4; k++) {
      float el = 0.16 + 0.37 * float(k); vec3 w = vec3(way * cos(el), sin(el)); float seen = smoothstep(up - 0.10, up + 0.13, el), much = seen * max(0.0, dot(n, w)) * cos(el);
      sum += around(w, 4.0) * much; open += seen * cos(el);
    }
  }
  sum *= 0.31415927 * 0.37 / 3.1415927; open /= 20.0 * 2.75;
  sum += vec3(0.5, 0.36, 0.22) * dot(sum, vec3(0.33)) * (1.0 - open) * 0.8; // light that goes from hill to hill turns warm
  color = vec4(sqrt(clamp(sum / 1.6, 0.0, 1.0)), bed);
}`;

/** Waves are lenses. Every cell of the surface carries its share of light down to the floor and moves it aside by its slope. */
export const BEND_VERTEX = `${HEAD}
uniform sampler2D uWater; uniform float uGain; out vec2 vFrom;
void main() {
  vec2 q = vec2(float(gl_VertexID % 129), float(gl_VertexID / 129)) / CELLS; vec2 slope = smoothly(uWater, q).yz * uGain * WAVE / 0.02;
  vFrom = q; vec2 to = q + slope * 0.09 / (2.0 * HALF); gl_Position = vec4(to * 2.0 - 1.0, 0.0, 1.0);
}`;
export const BEND = `${HEAD}
uniform vec2 uBendSize; in vec2 vFrom; out vec4 color;
void main() { vec2 a = dFdx(vFrom) * uBendSize, b = dFdy(vFrom) * uBendSize; color = vec4(min(abs(a.x * b.y - a.y * b.x), 6.0) * 0.2); }`;

/** The picture. Stone and lamps were rendered in Blender; the floor, the water, the flames and their light are worked out here. */
export const FRAGMENT = `${HEAD}
uniform vec2 uSize; uniform vec3 uView; uniform vec4 uEye, uPlateMap, uLampBox, uMarkBox; uniform vec4 uMost; uniform float uTime, uFill, uGain, uExposure, uSky;
uniform float uShare[10], uLit[10], uGone[10]; uniform vec3 uBob[10], uWick[10];
uniform sampler2D uWater, uGround, uLight, uBend, uPlate, uLamps, uOwn, uFlames, uMarks, uFloor, uWall, uAbove, uFire;
out vec4 color;

vec2 film(vec3 p) { vec3 d = p - vec3(0.0, uEye.xy); float z = d.y * uEye.z - d.z * uEye.w; return vec2(d.x, d.y * uEye.w + d.z * uEye.z) / z; } // a place in the picture, in units of the distance
float bed(vec2 p) { return textureLod(uLight, onTank(p), 0.0).a * RELIEF - DEPTH; }
vec2 walls(vec2 p, vec2 d) { return (HALF - vec2(d.x < 0.0 ? -p.x : p.x, d.y < 0.0 ? -p.y : p.y)) / max(abs(d), vec2(1e-5)); } // how far to the wall on either axis. sign() is 0 for a line straight ahead, and drew a bright stripe there
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(float x) { float i = floor(x), f = fract(x); f *= f * (3.0 - 2.0 * f); return mix(hash(vec2(i, 3.7)), hash(vec2(i + 1.0, 3.7)), f) * 2.0 - 1.0; }
vec3 lampAt(int k) { return vec3((17.5 + 11.0 * float(k) - 64.0) * 0.02, 1.13, uBob[k].z); }

vec3 above(vec3 r) { // what is overhead, as a photograph on a plane high above the tank
  vec3 c = texture(uAbove, vec2(0.5, 0.5) + (r.xy / max(r.z, 0.25) - vec2(0.0, 0.62)) * vec2(0.62, -0.62)).rgb; c *= c; float l = dot(c, vec3(0.3, 0.5, 0.2)); return mix(vec3(l), c, 0.62) * vec3(1.04, 1.0, 0.86) * (0.35 + 3.4 * l) * exp(1.7 * (clamp((r.y - 0.55 * r.x) / max(r.z, 0.25), -0.8, 1.9) - 0.85)) + vec3(1.0, 0.66, 0.42) * 0.075 * pow(max(dot(r, normalize(vec3(-0.34, 0.76, 0.50))), 0.0), 22.0); // brighter towards the last light: this is what draws the waves
}
vec3 lampLight(vec3 p, vec3 n) { // what the ten flames give to a place under the water or on a wall
  vec3 e = vec3(0.0);
  for (int k = 0; k < 10; k++) { if (uShare[k] < 0.02) continue; vec3 l = uWick[k] + vec3(0.0, 0.0, 0.03 + 0.05 * uShare[k] + uBob[k].z) - p; float r2 = dot(l, l); e += uShare[k] * max(0.0, dot(n, l) + 0.02) / (sqrt(r2) * (r2 + 0.012)); }
  return e * FIRE * 0.16;
}

vec3 floorColor(vec3 p, float wet, float light) {
  vec2 q = onTank(p.xy); vec4 lit = texture(uLight, q); vec4 g = smoothly(uGround, q); vec3 e = lit.rgb * lit.rgb * 1.6;
  vec3 n = normalize(vec3(-g.y, g.z, 0.02 / RELIEF)), w = n * n * n * n; w /= w.x + w.y + w.z; // rock seen from the side on the sides of a hill
  vec3 a = texture(uFloor, p.xy * 0.72).rgb * w.z + texture(uFloor, p.yz * 0.72).rgb * w.x + texture(uFloor, p.xz * 0.72 + 0.3).rgb * w.y, b = texture(uFloor, p.yx * 0.23 + 0.37).rgb, stone = a * a * (0.45 + 1.5 * dot(b, vec3(0.33))); // two sizes of the same rock, so that it does not repeat
  float top = smoothstep(0.12, 0.8, lit.a); stone = mix(stone * vec3(0.62, 0.60, 0.44), stone * vec3(2.3, 1.85, 1.30), top); // mud in the channels, bare stone on the hills
  stone = mix(stone, stone * vec3(0.64, 0.60, 0.52), wet);
  for (int k = 0; k < 10; k++) { vec2 d = p.xy - lampAt(k).xy; e *= 1.0 - 0.45 * uFill * exp(-dot(d, d) / 0.006); }
  return stone * (e * light + lampLight(p, n) * light);
}

vec3 wallColor(vec3 p, vec3 n) {
  vec2 a = n.x != 0.0 ? p.yz : p.xz; vec3 c = texture(uWall, a * 0.9).rgb; c *= c * vec3(0.85, 0.8, 0.7); float down = (BRIM - p.z) / (DEPTH + BRIM);
  c *= 1.0 - 0.35 * smoothstep(0.0, 0.2, p.z + 0.02 * soft(a.x * 9.0) - (uFill - 1.0) * DEPTH); // wet up to where the water was
  return c * vec3(0.95, 0.86, 0.78) * (around(normalize(n + vec3(0.0, 0.0, 1.1)), 5.0) * mix(0.25, 0.14, down) + lampLight(p, n));
}

/** Follows a line until it meets the floor or a wall. Below the water the line has been bent already. */
vec3 meet(vec3 p, vec3 d, out vec3 wall) {
  wall = vec3(0.0); float far = (p.z + DEPTH) / max(-d.z, 0.05); vec2 room = walls(p.xy, d.xy); float side = min(room.x, room.y), start = max(0.0, (p.z - (RELIEF - DEPTH)) / max(-d.z, 0.05)), end = min(far, side);
  float t = start, old = start; bool hit = false;
  for (int i = 0; i < 16; i++) { old = t; t = mix(start, end, float(i + 1) / 16.0); vec3 c = p + d * t; if (c.z < bed(c.xy)) { hit = true; break; } }
  if (hit) { for (int i = 0; i < 4; i++) { float m = 0.5 * (old + t); vec3 c = p + d * m; if (c.z < bed(c.xy)) t = m; else old = m; } }
  else if (side < far) wall = room.x < room.y ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, -sign(d.y), 0.0);
  return p + d * t;
}

vec3 tank(vec3 eye, vec3 d) {
  float level = (uFill - 1.0) * DEPTH * 1.06; vec3 wall, p = eye + d * ((BRIM - eye.z) / d.z); p.xy = clamp(p.xy, -HALF + 0.002, HALF - 0.002);
  vec2 room = walls(p.xy, d.xy); float side = min(room.x, room.y), t = (level - p.z) / d.z; vec4 s = vec4(0.0);
  float shore = smoothstep(0.0, 0.05, uFill);
  for (int i = 0; i < 3; i++) { s = i < 2 ? texture(uWater, onTank(p.xy + d.xy * t)) : smoothly(uWater, onTank(p.xy + d.xy * t)); t = (level + s.x * uGain * WAVE * shore - p.z) / d.z; }
  vec3 on = p + d * t, dry = vec3(1e3);
  if (uFill < 0.985) { dry = meet(p, d, wall); if (dry.z > level + s.x * uGain * WAVE * shore + 0.0005 || uFill < 0.01) return wall != vec3(0.0) ? wallColor(dry, wall) : floorColor(dry, smoothstep(0.0, 0.5, uFill) , 1.0); }
  else if (t > side) { vec3 c = p + d * side; return wallColor(c, room.x < room.y ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, -sign(d.y), 0.0)); }

  vec2 slope = vec2(s.y, -s.z) * uGain * WAVE / 0.02 * shore; slope /= sqrt(1.0 + 1.6 * dot(slope, slope)); vec3 n = normalize(vec3(-slope, 1.0));
  // down into the water
  vec3 in_ = refract(d, n, 0.752), low = meet(on, in_, wall); float way = distance(on, low); vec2 q = onTank(low.xy);
  float bend = texture(uBend, q).r * 5.0; bend = mix(1.0, bend, 0.62 * shore); vec3 seen = wall != vec3(0.0) ? wallColor(low, wall) * 0.6 : floorColor(low, 1.0, bend) * 0.8;
  vec3 through = exp(-way * vec3(7.5, 3.1, 3.4)), sky = around(vec3(0.1, 0.35, 0.93), 5.0); seen = seen * through + sky * vec3(0.005, 0.016, 0.011) * (1.0 - through);
  // up from the water
  vec3 r = reflect(d, n); r.z = abs(r.z) + 0.02; r = normalize(r); float c = clamp(dot(-d, n), 0.0, 1.0), mirror = 0.03 + 0.97 * pow(1.0 - c, 5.0); vec2 wayOut = walls(on.xy, r.xy); vec3 up = above(r) * uSky;
  up = mix(vec3(0.035, 0.028, 0.02), up, smoothstep(0.02, 0.085, min(wayOut.x, wayOut.y) * r.z)); // close to the edge the water mirrors the stone
  for (int k = 0; k < 10; k++) {
    vec3 l = lampAt(k); vec2 b = on.xy + r.xy / r.z * 0.016 - l.xy; up *= 1.0 - 0.86 * smoothstep(0.082, 0.06, length(b)); // the leaf and the bowl hide the sky
    float tall = 0.020 + 0.10 * uShare[k]; vec3 f = uWick[k] + vec3(0.0, 0.0, tall * 0.55 + uBob[k].z) - on; float along = dot(f, r); if (along < 0.0) continue;
    vec3 o = f - r * along; float w2 = tall * tall * 0.055 + 0.00001; up += FIRE * vec3(1.0, 1.2, 1.5) * uShare[k] * (46.0 * exp(-dot(o.xy, o.xy) / w2 - o.z * o.z / (tall * tall * 0.2)) + 1.1 * exp(-dot(o, o) / (0.004 + 0.02 * uShare[k])));
  }
  return seen * (1.0 - mirror) + up * mirror;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), f = vec2(px.x - uView.x, uView.y - px.y) / uView.z, at = vec2(0.5 + f.x / uPlateMap.x, 0.5 - (f.y - uPlateMap.y) / uPlateMap.x * uPlateMap.z);
  vec3 eye = vec3(0.0, uEye.xy), d = normalize(vec3(f.x, uEye.z + f.y * uEye.w, -uEye.w + f.y * uEye.z));

  // the stone, by the light of the sky and of every flame
  vec4 plate = texture(uPlate, at); vec3 stone = pow(plate.rgb, vec3(2.2)) * uMost.x; float warm = 0.0;
  for (int k = 0; k < 10; k++) { if (uShare[k] < 0.02) continue; vec2 tile = clamp(at, 0.002, 0.998); float v = textureLod(uFlames, (tile + vec2(k % 5, k / 5)) / vec2(5.0, 2.0), 0.0).r; warm += uShare[k] * pow(v, 2.2); }
  vec3 c = stone + stone * FIRE * warm * uMost.y * 5.5;
  vec2 mk = (at - uMarkBox.xy) / (uMarkBox.zw - uMarkBox.xy);
  if (all(greaterThan(mk, vec2(0.0))) && all(lessThan(mk, vec2(1.0)))) {
    float x = eye.x + d.x * ((0.045 - eye.z) / d.z); int k = clamp(int(floor((x / 0.02 + 46.5) / 11.0 + 0.5)), 0, 9); float m = texture(uMarks, mk).r;
    c = mix(c, c * vec3(1.08, 0.98, 0.76), m); c = mix(c, c * vec3(0.22, 0.2, 0.18), m * uGone[k]); c += m * uLit[k] * FIRE * vec3(1.0, 1.05, 0.9) * 0.85;
  }
  if (plate.a < 0.999) c = mix(tank(eye, d), c, plate.a);

  // the lamps
  vec3 glow = vec3(0.0); float x = d.x * ((0.01 - eye.z) / d.z); int n = clamp(int(floor((x / 0.02 + 46.5) / 11.0 + 0.5)), 0, 9);
  { vec3 l = vec3((17.5 + 11.0 * float(n) - 64.0) * 0.02, 1.13, 0.008); vec2 base = film(l), o = f - film(l + vec3(0.0, 0.0, uBob[n].z)); float a = uBob[n].x; o = mat2(cos(a), -sin(a), sin(a), cos(a)) * o; o.y /= 1.0 + 0.7 * uBob[n].y; o += base;
    vec2 s = (vec2(0.5 + o.x / uPlateMap.x, 0.5 - (o.y - uPlateMap.y) / uPlateMap.x * uPlateMap.z) - uLampBox.xy) / (uLampBox.zw - uLampBox.xy);
    if (all(greaterThan(s, vec2(0.0))) && all(lessThan(s, vec2(1.0)))) { vec4 t = texture(uLamps, s); vec3 own = pow(texture(uOwn, s).rgb, vec3(2.2)) * uMost.w; vec3 clay = pow(t.rgb, vec3(2.2)) * uMost.z; float l = dot(clay, vec3(0.33)); clay *= vec3(0.86, 0.68, 0.5) * (0.35 + 2.6 * l); c = mix(c, clay + own * vec3(1.0, 0.55, 0.22) * (uShare[n] * 7.0 + 0.12), t.a); } }
  for (int k = 0; k < 10; k++) {
    float share = uShare[k], id = float(k); if (share < 0.004) continue; vec3 w = uWick[k] + vec3(0.0, 0.0, uBob[k].z); vec2 b = film(w), o = f - b;
    float flick = 1.0 + 0.09 * soft(uTime * 4.3 + id * 17.0) + 0.05 * soft(uTime * 11.0 + id * 5.0), tall = (0.052 + 0.20 * pow(share, 0.85)) * 0.158 * flick;
    glow += FIRE * share * flick * (0.34 * exp(-dot(o, o) / (0.00012 + 0.0011 * share)) + 0.10 * exp(-dot(o, o) / (0.0015 + 0.02 * share)));
    vec2 q = o / tall; if (abs(q.x) > 0.55 || q.y < -0.12 || q.y > 1.12) continue;
    float y = clamp(q.y, 0.0, 1.0); q.x -= (0.17 * soft(uTime * 1.3 + id * 9.0 - y * 1.0) + 0.06 * soft(uTime * 3.7 + id * 3.0 - y * 2.6)) * y * y * (0.35 + 0.65 * share);
    vec3 fire = texture(uFire, vec2(clamp(0.5 + q.x * mix(0.34, 0.44, share), 0.03, 0.97) / 4.0, clamp(0.905 - q.y * 0.52, 0.01, 0.99))).rgb; fire *= fire; float body = max(fire.r, max(fire.g, fire.b)); c = c * (1.0 - 0.8 * body * smoothstep(0.0, 0.05, share)) + fire * vec3(5.2, 4.2, 3.2) * smoothstep(0.0, 0.05, share);
  }
  c += glow * 0.55;

  // the camera: a little darker to the edges, a film that bends bright light softly, a trace of grain
  vec2 v = (px / uSize - 0.5) * vec2(1.0, 0.9); c *= uExposure * (1.0 - 0.55 * dot(v, v)); c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  color = vec4(c + (hash(px + fract(uTime) * 91.7) - 0.5) * 0.018, 1.0);
}`;
