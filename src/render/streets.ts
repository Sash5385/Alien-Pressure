// Вулиці міста: асфальт із розміткою, тротуари, бордюри, дрібні речі вздовж них і моделі авто.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hh, roadMaterial } from './buildings';
import { Bld, finish } from './cottage';
import { SNOW } from './wind';

export const ROAD_Y = 0.035, WALK = 0.24; // підйом асфальту над землею; ширина тротуару
/** 0/1 — дощ: калюжі на асфальті. */
export const ROAD_WET = { value: 0 }, ROAD_SKY = { value: new THREE.Color(0.35, 0.42, 0.5) };

let ready = false;
export function streetMaterial(): THREE.Material {
  const m = roadMaterial(); if (ready) return m; ready = true;
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uRWet = ROAD_WET; sh.uniforms.uRSnow = SNOW; sh.uniforms.uRSky = ROAD_SKY;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 rd; varying vec4 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = rd;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vR; uniform float uRWet, uRSnow; uniform vec3 uRSky; float rPud = 0.0, rWalk = 0.0;
float rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ // vR: x — уздовж вулиці (світ), y — упоперек 0..W, z — W, w — z вулиці (для випадковості)
  float x = vR.x, a = vR.y, W = floor(vR.z + 0.5), sd = floor(vR.w + 0.5), px = max(fwidth(x), fwidth(a)), near = clamp(1.5 - px * 14.0, 0.0, 1.0); vec2 p = vec2(x, a + sd); vec3 c = diffuseColor.rgb;
  float e = min(a, W - a); rWalk = smoothstep(${WALK.toFixed(2)} + px, ${WALK.toFixed(2)} - px, e);
  c *= 0.72 + 0.4 * rn(p * 0.8) + 0.12 * (rn(p * 9.0) - 0.5);
  { vec2 q = vec2(floor(x / 2.7), floor(a)); float r = rh(q + sd); vec2 f = vec2(fract(x / 2.7) * 2.7, fract(a)); // латки асфальту
    if (r > 0.72) { vec2 h = vec2(0.45 + r * 0.5, 0.3); vec2 d2 = abs(f - vec2(1.35, 0.5)) - h; float d = max(d2.x, d2.y); c *= mix(1.0, 0.68, smoothstep(px, -px, d)); c *= 1.0 - 0.45 * near * smoothstep(0.03, 0.008, abs(d)); } }
  c *= 1.0 - 0.65 * near * smoothstep(0.016, 0.004, abs(rn(p * 1.3 + 7.0) - 0.5)) * smoothstep(0.45, 0.62, rn(p * 0.6 + 3.0)); // тріщини
  c *= 1.0 - 0.5 * smoothstep(0.7, 0.82, rn(p * 1.7 + 21.0)); // масляні плями
  { float gut = smoothstep(${WALK.toFixed(2)} + 0.32, ${WALK.toFixed(2)} + 0.02, e) * (1.0 - rWalk); c = mix(c, c * vec3(0.62, 0.58, 0.5), gut * (0.55 + 0.45 * rn(p * 2.3 + 31.0))); // бруд і пісок у стоку біля бордюру
    float lane = abs(abs(a - W * 0.5) - W * 0.25), tyre = smoothstep(0.38, 0.12, abs(lane - 0.0)) * (1.0 - rWalk); c *= 1.0 - 0.14 * tyre * (0.6 + 0.4 * rn(vec2(x * 0.3, a * 4.0))); } // накатані колії темніші
  float worn = smoothstep(0.28, 0.5, rn(p * 5.0) * 0.55 + rn(p * 17.0) * 0.45), blk = floor(x / 13.0), xc = blk * 13.0 + 3.0 + rh(vec2(blk, sd)) * 7.0, zebra = step(abs(x - xc), 0.62) * step(0.45, rh(vec2(blk + 9.0, sd)));
  float mark = smoothstep(0.032 + px, 0.032, abs(a - W * 0.5)) * step(fract(x / 1.5), 0.52) * (1.0 - step(abs(x - xc), 0.95) * step(0.45, rh(vec2(blk + 9.0, sd)))); // осьова
  mark = max(mark, zebra * smoothstep(0.30, 0.25, abs(fract((a - ${WALK.toFixed(2)}) / 0.254) - 0.5)) ); // перехід
  c = mix(c, vec3(0.62, 0.61, 0.56), mark * worn * 0.8 * (1.0 - rWalk));
  { float b = floor(x / 9.0), mx = b * 9.0 + 1.5 + rh(vec2(b, sd + 4.0)) * 6.0, my = rh(vec2(b, sd + 5.0)) < 0.5 ? 0.62 : W - 0.62, d = length(vec2(x - mx, a - my)); // люк
    float on = smoothstep(0.17 + px, 0.17, d); vec2 g = abs(fract(vec2(x - mx, a - my) * 16.0) - 0.5); c = mix(c, vec3(0.055, 0.055, 0.06) * (1.0 + 0.9 * near * step(0.32, max(g.x, g.y))), on); c *= 1.0 - 0.6 * smoothstep(0.02, 0.0, abs(d - 0.165)); }
  { vec2 s = vec2(x / 0.24, e / 0.12); s.x += 0.5 * mod(floor(s.y), 2.0); vec2 f = fract(s); float gap = max(smoothstep(0.05 + px * 4.0, 0.02, min(f.x, 1.0 - f.x)), smoothstep(0.1 + px * 8.0, 0.04, min(f.y, 1.0 - f.y))) * near; // плитка тротуару
    vec3 t = vec3(0.30, 0.285, 0.26) * (0.75 + 0.45 * rh(floor(s) + sd)) * (0.8 + 0.35 * rn(p * 3.0)); t = mix(t, vec3(0.08, 0.085, 0.05), gap * 0.8); c = mix(c, t, rWalk); }
  rPud = uRWet * smoothstep(0.56, 0.62, rn(p * vec2(0.55, 1.1) + 13.0) * 0.8 + rn(p * 3.0) * 0.2 + 0.1 * smoothstep(0.5, 0.26, e)) * (1.0 - rWalk);
  c = mix(c, c * 0.35 + uRSky * 0.4, rPud * 0.75);
  if (uRSnow > 0.0) { float trk = smoothstep(0.16, 0.05, abs(abs(a - W * 0.5) - 0.42 + 0.04 * (rn(vec2(x * 0.5, sd)) - 0.5))); // колії в снігу
    c = mix(c, vec3(0.6, 0.64, 0.7) * (0.9 + 0.15 * rn(p * 2.0)), uRSnow * (1.0 - trk * 0.75 * smoothstep(0.25, 0.5, rn(p * 0.7 + 5.0)))); }
  diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(max(roughnessFactor, rWalk * 0.6), 0.04, rPud);'); };
  m.customProgramCacheKey = () => pk() + '|street'; m.needsUpdate = true; return m;
}

type Piece = { x: number; y: number; w: number; h: number };
/** Полотно вулиці за рельєфом. */
export function streetGeo(r: Piece, y: (x: number, z: number) => number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(r.w, r.h, r.w * 2, r.h * 2).rotateX(-Math.PI / 2).translate(r.x + r.w / 2, 0, r.y + r.h / 2), p = g.attributes.position, uv = g.attributes.uv, rd = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, y(x, z) + ROAD_Y); uv.setXY(i, x / 2.5, z / 2.5); rd.set([x, z - r.y, r.h, (r.y * 7) % 97], i * 4); }
  g.setAttribute('rd', new THREE.BufferAttribute(rd, 4)); g.computeVertexNormals(); return g;
}
/** Бордюри й дрібниці: гідрант, урна, знак, поштова скринька, мішки сміття, конус. free(x, y) — клітинка вулиці без авто; door(x, y) — двері поруч. */
export function streetProps(pieces: Piece[], y: (x: number, z: number) => number, free: (x: number, y: number) => boolean, door: (x: number, y: number) => boolean, mat: THREE.Material, lite: boolean): THREE.Mesh | null {
  const b = new Bld();
  for (const r of pieces) for (let x = r.x; x < r.x + r.w; x++) for (const s of [0, 1]) {
    const cy = s ? r.y + r.h - 1 : r.y, R = (k: number) => hh(x, cy * 3 + s, 60 + k), ez = s ? r.y + r.h - WALK : r.y + WALK, X = x + 0.5;
    if (y(X, ez) < -0.2) continue; // під водою
    for (let k = 0; k < 2; k++) { if (R(k) < 0.04) continue; const cx = x + 0.25 + k * 0.5; b.box(0.485, 0.07, 0.06, cx, y(cx, ez) + ROAD_Y + 0.02, ez, R(k + 3) < 0.5 ? 0x9c9a92 : 0x8a8880, 0, { rz: Math.atan2(y(cx - 0.25, ez) - y(cx + 0.25, ez), -0.5) + Math.PI, rx: (R(k + 5) - 0.5) * 0.06 }); }
    if (lite || !free(x, cy) || door(x, s ? cy + 1 : cy - 1) || R(9) > 0.2) continue;
    const z = s ? r.y + r.h - 0.11 : r.y + 0.11, g = y(X, z) + ROAD_Y, t = R(10), o = s ? -1 : 1; // o — у бік дороги
    if (t < 0.2) { b.box(0.1, 0.2, 0.1, X, g + 0.1, z, 0xb03426); b.box(0.13, 0.03, 0.13, X, g + 0.2, z, 0xc84432); b.box(0.07, 0.06, 0.07, X, g + 0.24, z, 0xb03426); b.box(0.17, 0.05, 0.05, X, g + 0.14, z, 0xd8c8a0); }
    else if (t < 0.42) { b.box(0.17, 0.27, 0.15, X, g + 0.15, z, 0x4a5a4c); b.box(0.19, 0.03, 0.17, X, g + 0.29, z, 0x2e3830); b.box(0.09, 0.02, 0.07, X + 0.02, g + 0.31, z, 0xd8d0bc, 0, { rz: 0.4 }); }
    else if (t < 0.62) { const c = R(11); b.box(0.025, 1.15, 0.025, X, g + 0.57, z, 0x8a8e90, 0, { rz: (R(12) - 0.5) * 0.18 }); const sx = X - (R(12) - 0.5) * 0.18, face = c < 0.4 ? 0xc03a2c : c < 0.7 ? 0x2f5f9a : 0xe0b23a; b.box(0.22, 0.22, 0.015, sx, g + 1.1, z + 0.02 * o, face, 0, { rz: c < 0.4 || c > 0.7 ? Math.PI / 4 : 0 }); b.box(0.13, 0.035, 0.02, sx, g + 1.1, z + 0.022 * o, 0xf0ece0); }
    else if (t < 0.75) { b.box(0.16, 0.22, 0.12, X, g + 0.3, z, 0x2f5588); b.box(0.17, 0.03, 0.13, X, g + 0.42, z, 0x3a689c); b.box(0.09, 0.015, 0.01, X, g + 0.36, z + 0.062 * o, 0x101820); for (const k of [-1, 1]) b.box(0.02, 0.2, 0.08, X + k * 0.06, g + 0.1, z, 0x2a2e34); }
    else if (t < 0.9) for (let k = 0; k < 3; k++) { const q = 0.11 + R(14 + k) * 0.05; b.box(q, q * 0.75, q * 0.9, X - 0.14 + k * 0.13, g + q * 0.36, z, k % 2 ? 0x22262a : 0x2e3430, 0, { ry: R(17 + k) * 3, rz: 0.15 }); b.box(0.03, 0.05, 0.03, X - 0.14 + k * 0.13, g + q * 0.8, z, 0x3a4046); }
    else { b.box(0.14, 0.02, 0.14, X, g + 0.01, z + 0.18 * o, 0x2a2622); for (let k = 0; k < 4; k++) b.box(0.1 - k * 0.022, 0.06, 0.1 - k * 0.022, X, g + 0.05 + k * 0.06, z + 0.18 * o, k % 2 ? 0xf0ece4 : 0xe0662a); }
  }
  if (!b.pos.length) return null; const m = finish(b, mat, false); m.castShadow = false; return m;
}

// ——— авто: білий кузов фарбує instanceColor, решта — темна чи нейтральна ———
const col = (g: THREE.BufferGeometry, c: number) => { const n = g.index ? g.toNonIndexed() : g, k = new THREE.Color(c), a = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([k.r, k.g, k.b], i); n.setAttribute('color', new THREE.BufferAttribute(a, 3)); n.deleteAttribute('uv'); return n; };
const slab = (pts: [number, number][], w: number, c: number) => col(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2), c);
const bx = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, rz = 0) => col(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), c);
export const CAR_KINDS = ['sedan', 'van', 'wreck'] as const;
export function carGeo(kind: typeof CAR_KINDS[number]): THREE.BufferGeometry {
  const van = kind === 'van', wreck = kind === 'wreck', G = 0x141a20, P: THREE.BufferGeometry[] = [], W = van ? 0.6 : 0.56, Y = wreck ? -0.05 : 0;
  const arch = (x: number): [number, number][] => [[x + 0.145, 0.15], [x + 0.11, 0.25], [x, 0.29], [x - 0.11, 0.25], [x - 0.145, 0.15]];
  const low: [number, number][] = [[0.6, 0.15], ...arch(0.36), ...arch(-0.36), [-0.6, 0.15]];
  if (van) {
    P.push(slab([[-0.6, 0.15], [-0.61, 0.72], [-0.57, 0.8], [0.18, 0.8], [0.24, 0.77], [0.4, 0.5], [0.57, 0.45], [0.61, 0.38], ...low.slice(0, -1)], W, 0xffffff));
    P.push(bx(0.02, 0.3, W - 0.1, 0.335, 0.635, 0, G, 0.52)); for (const s of [-1, 1]) { P.push(slab([[0.05, 0.5], [0.05, 0.72], [0.2, 0.72], [0.31, 0.5]], 0.012, G).translate(0, 0, s * W / 2)); P.push(bx(0.012, 0.52, 0.012, -0.02, 0.48, s * W / 2, 0x8a8a8a), bx(0.5, 0.02, 0.02, -0.3, 0.5, s * W / 2, 0xb0b0b0)); }
    for (const s of [-1, 1]) P.push(bx(0.012, 0.18, 0.2, -0.612, 0.6, s * 0.13, G)); P.push(bx(0.014, 0.6, 0.012, -0.612, 0.46, 0, 0x707070));
  } else {
    P.push(slab([[-0.6, 0.15], [-0.61, 0.33], [-0.57, 0.385], [-0.4, 0.4], [0.24, 0.4], [0.5, 0.365], [0.59, 0.33], [0.61, 0.26], ...low.slice(0, -1)], W, 0xffffff));
    const C = W - 0.08; if (!wreck) P.push(slab([[-0.43, 0.39], [-0.31, 0.585], [0.06, 0.585], [0.26, 0.39]], C - 0.02, G)); else P.push(bx(0.6, 0.02, C - 0.04, -0.08, 0.39, 0, 0x181412), bx(0.12, 0.16, 0.16, 0.0, 0.44, 0.12, 0x201c1a), bx(0.12, 0.16, 0.16, -0.04, 0.42, -0.12, 0x201c1a, 0.3));
    P.push(slab([[-0.33, 0.58], [-0.29, 0.62], [0.04, 0.62], [0.09, 0.58]], C, 0xffffff));
    for (const s of [-1, 1]) for (const [x, y, l, a] of [[0.17, 0.485, 0.27, 2.34], [-0.37, 0.485, 0.23, 1.02], [-0.12, 0.485, 0.2, 1.57]]) P.push(bx(l, 0.032, 0.03, x, y, s * (C / 2 - 0.015), 0xffffff, a));
    for (const s of [-1, 1]) P.push(bx(0.008, 0.2, 0.008, -0.12, 0.27, s * W / 2, 0x606060), bx(0.05, 0.014, 0.014, -0.18, 0.35, s * W / 2, 0xb8b8b8));
  }
  for (const x of [-0.36, 0.36]) for (const s of [-1, 1]) { if (wreck && x > 0 && s > 0) continue;
    P.push(col(new THREE.CylinderGeometry(0.115, 0.115, 0.09, 14).rotateX(Math.PI / 2).translate(x, 0.115 - Y, s * (W / 2 - 0.035)), wreck ? 0x2a2624 : 0x16171a), col(new THREE.CylinderGeometry(0.06, 0.06, 0.096, 8).rotateX(Math.PI / 2).translate(x, 0.115 - Y, s * (W / 2 - 0.035)), wreck ? 0x4a4038 : 0x9a9ea2)); }
  P.push(bx(1.0, 0.1, W - 0.16, 0, 0.17, 0, 0x101214));
  for (const x of [-1, 1]) P.push(bx(0.05, 0.07, W + 0.02, x * 0.605, 0.19, 0, wreck ? 0x3a3430 : 0x4a4e52));
  if (!wreck) { for (const s of [-1, 1]) { P.push(bx(0.03, 0.07, 0.12, 0.6, 0.31, s * (W / 2 - 0.09), 0xf4ecd0), bx(0.03, 0.07, 0.09, -0.605, 0.32, s * (W / 2 - 0.07), 0xc02818), bx(0.05, 0.05, 0.05, van ? 0.33 : 0.2, van ? 0.55 : 0.43, s * (W / 2 + 0.02), 0x202428)); }
    P.push(bx(0.02, 0.05, 0.2, 0.612, 0.29, 0, 0x1c2024), bx(0.012, 0.045, 0.14, -0.625, 0.25, 0, 0xe8e4d8), bx(0.012, 0.045, 0.14, 0.632, 0.2, 0, 0xe8e4d8)); }
  else P.push(bx(0.3, 0.02, W - 0.06, 0.4, 0.47, 0, 0xffffff, 0.75), bx(0.24, 0.12, 0.3, 0.4, 0.34, 0, 0x2a2422)); // піднятий капот
  const g = mergeGeometries(P)!; if (Y) g.translate(0, Y, 0); return g;
}
export const carMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 });
