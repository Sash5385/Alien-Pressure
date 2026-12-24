// Цілі будинки села: біла хата, зруб і цегляний дім. Одна геометрія й один матеріал на всіх (один виклик на будинок);
// вигляд поверхні задає атрибут kind: 0 — гладке, 1 — тиньк, 2 — черепиця, 3 — дошки, 4 — камінь, 5 — скло, 6 — скло зі світлом, 7 — колоди, 8 — цегла, 9 — квіти (узимку їх немає).
import * as THREE from 'three';
import { falling } from './collapse';
import { fireLit, snowTop, SNOW } from './wind';

/** 0 — день, 1 — ніч: у частині вікон жевріє світло. */
export const WINDOW_GLOW = { value: 0 };
const h1 = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

function material() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.customProgramCacheKey = () => 'cottage';
  m.onBeforeCompile = sh => {
    sh.uniforms.uGlow = WINDOW_GLOW; sh.uniforms.uSnowTop = SNOW;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf; uniform float uSnowTop; varying vec3 vS; varying float vHy; varying vec2 vHo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = surf; vHy = position.y; vHo = modelMatrix[3].xz; if (surf.z > 8.5 && uSnowTop > 0.5) transformed = vec3(0.0, -9.0, 0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vS; varying float vHy; varying vec2 vHo; uniform float uGlow; float cH = 0.0, cGlass = 0.0, cLit = 0.0;
float ch(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
vec3 bricks(vec2 q, vec3 a, vec3 b2, out float mo) {
  vec2 b = q / vec2(0.2, 0.085); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 id = floor(b), f = fract(b); float px = fwidth(q.y) / 0.085;
  mo = max(smoothstep(0.12 + px, 0.05, min(f.y, 1.0 - f.y)), smoothstep(0.06 + px * 0.5, 0.02, min(f.x, 1.0 - f.x))) * clamp(1.5 - px * 2.0, 0.0, 1.0);
  return mix(mix(a, b2, ch(id)), vec3(0.34, 0.31, 0.27), mo * 0.8); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 q = vS.xy, s = q + vHo * 3.7; float k = floor(vS.z + 0.5), px = max(fwidth(q.x), fwidth(q.y)), near = clamp(1.6 - px * 22.0, 0.0, 1.0); vec3 c = diffuseColor.rgb;
  if (k == 1.0) { // тиньк: плями, тріщини, подекуди облупився до цегли
    float mo, pl = cn(s * 1.7) * 0.6 + cn(s * 5.0) * 0.3 + cn(s * 15.0) * 0.1, bare = smoothstep(0.735, 0.75, pl + 0.12 * smoothstep(0.7, 0.2, vHy)), lip = smoothstep(0.69, 0.735, pl + 0.12 * smoothstep(0.7, 0.2, vHy)) * (1.0 - bare);
    vec3 br = bricks(q, vec3(0.26, 0.1, 0.06), vec3(0.4, 0.18, 0.11), mo);
    c *= 0.86 + 0.2 * cn(s * 2.6) + 0.05 * (cn(s * 40.0) - 0.5) * near; c *= 1.0 - 0.25 * lip;
    c *= 1.0 - 0.45 * near * smoothstep(0.012, 0.003, abs(cn(s * 2.2 + 40.0) - 0.5)) * smoothstep(0.5, 0.7, cn(s * 0.9 + 11.0));
    c = mix(c, br, bare); cH = -bare * 0.018 - bare * mo * 0.008;
  } else if (k == 2.0) { // черепиця: опуклі ряди, кожна трохи свого кольору, мох
    float w = q.x / 0.13 + 0.5 * mod(floor(q.y), 2.0), id = floor(w), f = fract(w) - 0.5, t = ch(vec2(id, floor(q.y)) + vHo);
    c *= 0.72 + 0.5 * t; c = mix(c, c.grb * 0.8, step(0.95, t) * 0.4); cH = 0.022 * sqrt(max(0.0, 1.0 - f * f * 3.6)) * near;
    c *= mix(0.88, 1.0 - 0.5 * smoothstep(0.36, 0.5, abs(f)), near);
    float ms = smoothstep(0.62, 0.8, cn(s * vec2(2.2, 0.4)) * 0.7 + cn(s * vec2(9.0, 1.6)) * 0.35); c = mix(c, vec3(0.1, 0.115, 0.05), ms * 0.6);
  } else if (k == 3.0 || k == 7.0) { // дошки вздовж u; колоди — круглі
    float P = k == 7.0 ? 0.155 : 0.1, v = q.y / P, id = floor(v), f = fract(v) - 0.5, g = cn(vec2(q.x * 3.0 + id * 9.0, q.y * 70.0)) * 0.6 + cn(vec2(q.x * 9.0 + id * 5.0, q.y * 190.0)) * 0.4;
    c *= (0.78 + 0.34 * ch(vec2(id, 3.0) + vHo)) * mix(1.0, 0.72 + 0.5 * g, 0.3 + 0.7 * near); c = mix(c, vec3(dot(c, vec3(0.33))) * 1.1, 0.35 * cn(s * 1.4)); // вицвіле дерево сіріє
    if (k == 7.0) { c *= 1.0 - 0.72 * smoothstep(0.34, 0.5, abs(f)); cH = 0.05 * sqrt(max(0.0, 1.0 - f * f * 3.4)); }
    else { c *= 1.0 - 0.6 * near * smoothstep(0.42, 0.48, abs(f)); }
  } else if (k == 4.0) { // бутовий камінь
    vec2 b = q / vec2(0.21, 0.12); b += 0.22 * vec2(cn(s * 6.0), cn(s * 6.0 + 9.0)); b.x += 0.43 * floor(b.y); vec2 f = fract(b), id = floor(b); float e = min(min(f.x, 1.0 - f.x) * 1.7, min(f.y, 1.0 - f.y)), mo = smoothstep(0.13, 0.04, e);
    c *= 0.65 + 0.6 * ch(id); c *= 0.85 + 0.3 * cn(s * 22.0); c = mix(c, vec3(0.12, 0.11, 0.095), mo * 0.75); cH = 0.02 * smoothstep(0.0, 0.3, e);
  } else if (k == 8.0) { float mo; vec3 br = bricks(q, c * 0.68, c * 1.18, mo); c = br * (0.8 + 0.35 * cn(s * 1.6)); c = mix(c, vec3(0.4, 0.37, 0.32), 0.35 * smoothstep(0.66, 0.85, cn(s * 1.3 + 5.0))); cH = -0.01 * mo; }
  else if (k >= 5.0 && k < 7.0) { cGlass = 1.0; cLit = k - 5.0; c = mix(vec3(0.02, 0.03, 0.04), vec3(0.09, 0.13, 0.17), smoothstep(0.3, 0.7, cn(q * 5.0 + vHo) + q.y - q.x)); }
  if (k != 2.0 && cGlass < 0.5) c *= mix(0.5, 1.0, smoothstep(0.0, 0.5, vHy + 0.22 * (cn(s * 4.0) - 0.4))); // бруд від землі
  diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, cGlass);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1); normal = normalize(abs(dt) * normal - sign(dt) * (dFdx(cH) * r1 + dFdy(cH) * r2) * 0.8); }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.4, 0.09) * cLit * uGlow * (0.55 + 0.35 * smoothstep(0.35, 0.0, length(vS.xy)));');
  };
  return fireLit(snowTop(falling(m), 0.7));
}

const UNIT = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); // одна заготовка на всі бруси — будинок збирається за лічені мілісекунди
export class Bld {
  pos: number[] = []; nor: number[] = []; col: number[] = []; surf: number[] = []; pc: number[] = []; private k = 0;
  private v = new THREE.Vector3(); private n = new THREE.Vector3(); private c = new THREE.Color();
  /** Брус w×h×d з центром у (x,y,z). turn — малюнок поперек; v0 — номер ряду черепиці (тоді v рахується рядами). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, kind = 0, o: { rx?: number; ry?: number; rz?: number; turn?: boolean; row?: number; du?: number } = {}) {
    const p = UNIT.attributes.position, q = UNIT.attributes.normal, m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)).setPosition(x, y, z);
    this.c.set(color); const rn = h1(++this.k * 0.731);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i) * w, py = p.getY(i) * h, pz = p.getZ(i) * d, nx = Math.abs(q.getX(i)), ny = Math.abs(q.getY(i));
      let u = nx > 0.5 ? pz : px, v = ny > 0.5 ? pz : py; if (kind === 1 || kind === 4 || kind === 7 || kind === 8) { v += y; u += nx > 0.5 ? z + 7.3 : x; }
      if (o.du) u += o.du;
      if (o.turn) [u, v] = [v, u]; if (o.row !== undefined) v = o.row + 0.5;
      this.v.set(px, py, pz).applyMatrix4(m); this.n.fromBufferAttribute(q, i).transformDirection(m);
      this.pos.push(this.v.x, this.v.y, this.v.z); this.nor.push(this.n.x, this.n.y, this.n.z); this.col.push(this.c.r, this.c.g, this.c.b); this.surf.push(u, v, kind); this.pc.push(x, y, z, rn);
    }
  }
  /** Трикутник фронтону в площині x = const. */
  gable(x: number, y0: number, half: number, rise: number, color: number, kind: number) {
    this.c.set(color); const s = Math.sign(x), t: [number, number][] = s > 0 ? [[half, y0], [-half, y0], [0, y0 + rise]] : [[-half, y0], [half, y0], [0, y0 + rise]];
    const rn = h1(++this.k * 0.731);
    for (const [z, y] of t) { this.pc.push(x, y0 + rise / 3, 0, rn); this.pos.push(x, y, z); this.nor.push(s, 0, 0); this.col.push(this.c.r, this.c.g, this.c.b); this.surf.push(kind === 3 ? y : z + 7.3, kind === 3 ? z : y, kind); }
  }
}

export const finish = (b: Bld, mat: THREE.Material, turn: boolean) => {
  const g = new THREE.BufferGeometry(); if (turn) for (let i = 0; i < b.pc.length; i += 4) { const x = b.pc[i]; b.pc[i] = b.pc[i + 2]; b.pc[i + 2] = -x; }
  for (const [n, a, k] of [['position', b.pos, 3], ['normal', b.nor, 3], ['color', b.col, 3], ['surf', b.surf, 3], ['pc', b.pc, 4]] as [string, number[], number][]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  if (turn) for (const n of ['position', 'normal']) { const a = g.attributes[n]; for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getZ(i), a.getY(i), -a.getX(i)); }
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.userData.keep = true; return m;
};

/** Купа на місці будинку (одна клітинка, пів-укриття): цегла чи колоди, шматки стін, балки, черепиця. type 3 — стара цегляна руїна. */
export function rubbleGeo(type: number, v: number): THREE.BufferGeometry {
  const b = new Bld(), T = type === 3 ? { wall: 8, col: 0x8a4a36, roof: 0x5e4a3e, trim: 0x4a3826 } : TYPES[type % 3], R = (i: number) => h1(i * 1.37 + v * 71 + type * 13), log = T.wall === 7;
  for (let i = 0; i < 7; i++) b.box(0.62 - i * 0.055, 0.1, 0.62 - i * 0.05, (R(i) - 0.5) * 0.14, 0.03 + i * 0.045, (R(i + 9) - 0.5) * 0.14, log ? 0x4e4032 : 0x7d7060, 4, { ry: R(i + 20) * 6, rx: (R(i + 30) - 0.5) * 0.25, rz: (R(i + 40) - 0.5) * 0.25 }); // щебінь
  for (let i = 0; i < 30; i++) { const a = R(i + 50) * 6.283, r = Math.sqrt(R(i + 90)) * 0.5, y = 0.05 + (0.5 - r) * 0.72 * (0.7 + 0.3 * R(i + 130)), o = { ry: R(i + 170) * 6, rx: (R(i + 210) - 0.5) * 1.2, rz: (R(i + 250) - 0.5) * 1.2 };
    if (i % 4 === 3) b.box(0.13, 0.025, 0.18, Math.cos(a) * r, y, Math.sin(a) * r, new THREE.Color(T.roof).multiplyScalar(0.7 + R(i) * 0.5).getHex()); else b.box(0.17, 0.075, 0.09, Math.cos(a) * r, y, Math.sin(a) * r, new THREE.Color(log ? 0x7a5636 : 0x8a4632).multiplyScalar(0.7 + R(i + 7) * 0.6).getHex(), 0, o); }
  for (let i = 0; i < 2; i++) { const a = R(i + 300) * 6.283; if (log) b.box(0.75, 0.13, 0.13, Math.cos(a) * 0.12, 0.3 + i * 0.12, Math.sin(a) * 0.12, T.col, 7, { ry: a, rz: (R(i + 310) - 0.5) * 0.7 }); else b.box(0.34, 0.3, 0.1, Math.cos(a) * 0.17, 0.32, Math.sin(a) * 0.17, T.col, T.wall, { ry: a, rx: 0.5 + R(i + 320) * 0.5 }); }
  for (let i = 0; i < 2; i++) b.box(0.95, 0.06, 0.06, (R(i + 330) - 0.5) * 0.2, 0.36 + i * 0.08, (R(i + 340) - 0.5) * 0.2, T.trim, 3, { ry: R(i + 350) * 6, rz: 0.25 + R(i + 360) * 0.35 });
  const m = finish(b, null as unknown as THREE.Material, false); return m.geometry;
}

const TYPES = [
  { wall: 1, col: 0xe2dccb, roof: 0xa8482e, trim: 0x7a5c3c, shut: 0x35617e, base: 4, gable: 1 },  // біла хата, черепиця, сині віконниці
  { wall: 7, col: 0x8a5f38, roof: 0x665c50, trim: 0x5c4128, shut: 0x4a6340, base: 4, gable: 3 },  // зруб
  { wall: 8, col: 0x934a34, roof: 0x5b6068, trim: 0xd2c8b2, shut: 0x5c3a28, base: 4, gable: 8 },  // цегляний дім, сіра черепиця
];

/** Будинок w×d (по осях x, z) з двосхилим дахом; type — хата/зруб/цегла; центр на землі. */
export function cottage(w: number, d: number, seed: number, type: number, mat: THREE.Material, split = false): THREE.Mesh {
  const b = new Bld(), T = TYPES[type % 3], turn = d > w, L = turn ? d : w, P = turn ? w : d, H = 1.5, tan = Math.min(0.85, 1.15 / (P / 2)), A = Math.atan(tan), rise = P / 2 * tan;
  const wl = L - 0.08, wp = P - 0.08, frame = type % 3 === 1 ? 0xb39a74 : 0xe6dfcd;
  if (!split) b.box(wl, H, wp, 0, H / 2, 0, T.col, T.wall);
  else { // пошкоджений: порожнисті стіни зі шматків, підлога
    const ny = T.wall === 7 ? 9 : 6, hy = H / ny, t = 0.1;
    for (const [len, al, off] of [[wl, true, wp / 2 - t / 2], [wl, true, t / 2 - wp / 2], [wp - 2 * t, false, wl / 2 - t / 2], [wp - 2 * t, false, t / 2 - wl / 2]] as [number, boolean, number][]) { const n = Math.round(len / 0.3), s = len / n; for (let j = 0; j < ny; j++) for (let i = 0; i < n; i++) { const a = -len / 2 + (i + 0.5) * s, y = (j + 0.5) * hy; if (al) b.box(s, hy, t, a, y, off, T.col, T.wall); else b.box(t, hy, s, off, y, a, T.col, T.wall); } }
    b.box(wl - 0.1, 0.02, wp - 0.1, 0, 0.26, 0, 0x3a2c20, 3);
  }
  b.box(wl + 0.08, 0.84, wp + 0.08, 0, -0.18, 0, 0x7a7368, T.base);
  for (const s of [-1, 1]) b.gable(s * wl / 2, H, wp / 2, wp / 2 * tan, T.wall === 7 ? 0x7a5636 : T.col, T.gable);
  if (T.wall === 7) { // кінці колод на кутах
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 9; i++) { const y = 0.31 + i * 0.147; if (i % 2) b.box(0.11, 0.115, 0.11, sx * (wl / 2 + 0.03), y, sz * (wp / 2 - 0.05), 0xa67c4e); else b.box(0.11, 0.115, 0.11, sx * (wl / 2 - 0.05), y, sz * (wp / 2 + 0.03), 0xa67c4e); }
  } else if (T.wall === 8) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) b.box(i % 2 ? 0.2 : 0.13, 0.17, i % 2 ? 0.13 : 0.2, sx * (wl / 2 - (i % 2 ? 0.08 : 0.045)), 0.34 + i * 0.21, sz * (wp / 2 - (i % 2 ? 0.045 : 0.08)), 0xc4baa4); } // білі наріжні камені
  else b.box(wl + 0.02, 0.1, wp + 0.02, 0, 0.3, 0, 0x35617e, 1); // синя підводка
  // дах: ряди черепиці напустом, під ними дошки, вітрові дошки, гребінь
  const ov = 0.15, run = P / 2 + ov, sl = run / Math.cos(A), rows = Math.max(6, Math.round(sl / 0.165)), rl = sl / rows, RL = L + 0.2, top = H + P / 2 * tan + 0.05;
  for (const s of [-1, 1]) {
    const at = (t: number, up: number): [number, number] => [top - Math.sin(A) * t + Math.cos(A) * up, s * (Math.cos(A) * t + Math.sin(A) * up)];
    for (let i = 0; i < rows; i++) { const [y, z] = at((i + 0.5) * rl, 0.012); const W = RL + (h1(i + seed) - 0.5) * 0.025, n = split ? 6 : 1; for (let k = 0; k < n; k++) { const x = (k + 0.5) / n * W - W / 2; b.box(W / n, 0.036, rl * 1.22, x, y, z, T.roof, 2, { rx: s * (A - 0.1), row: i + (s > 0 ? 40 : 0), du: x }); } }
    { const [y, z] = at(sl / 2, -0.035); const W = RL - 0.04, n = split ? 9 : 1; for (let k = 0; k < n; k++) { const x = (k + 0.5) / n * W - W / 2; b.box(W / n, 0.03, sl - 0.04, x, y, z, T.trim, 3, { rx: s * A, turn: true, du: x }); } }
    for (const e of [-1, 1]) { const [y, z] = at(sl / 2, -0.015); b.box(0.035, 0.12, sl + 0.02, e * (RL / 2 - 0.015), y, z, T.trim, 3, { rx: s * A, turn: true }); }
    for (let x = -wl / 2 + 0.12; x < wl / 2; x += 0.34) { const [y, z] = at(sl - 0.1, -0.085); b.box(0.05, 0.06, 0.26, x, y, z, T.trim, 0, { rx: s * A }); } // кінці крокв
  }
  for (let x = -RL / 2 + 0.1, i = 0; x < RL / 2; x += 0.2, i++) b.box(0.215, 0.06, 0.15, x, top + 0.035 + (i % 2) * 0.008, 0, new THREE.Color(T.roof).multiplyScalar(0.8 + h1(i + seed * 3) * 0.3).getHex());
  // вікно на стіні: n — напрям назовні, along — зсув уздовж стіни
  const window_ = (gableSide: boolean, s: number, along: number, y: number, ww: number, wh: number, shutters: boolean, id: number) => {
    const off = (gableSide ? wl : wp) / 2, put = (a: number, h: number, t: number, da: number, dy: number, out: number, c: number, k: number, ang = 0) => { // брус у системі стіни
      const la = along + da, dd = s * (off + out); if (gableSide) b.box(a, h, t, dd, y + dy, la, c, k, { ry: Math.PI / 2 + ang * s }); else b.box(a, h, t, la, y + dy, dd, c, k, { ry: ang * s }); };
    const lit = h1(seed * 13 + id) < 0.4; put(ww, wh, 0.02, 0, 0, 0.004, 0x223040, lit ? 6 : 5);
    for (const e of [-1, 1]) { put(0.04, wh + 0.08, 0.06, e * (ww / 2 + 0.02), 0, 0.02, frame, 0); put(ww + 0.08, 0.04, 0.06, 0, e * (wh / 2 + 0.02), 0.02, frame, 0); }
    put(0.022, wh, 0.03, 0, 0, 0.015, frame, 0); put(ww, 0.022, 0.03, 0, wh * 0.12, 0.015, frame, 0);
    put(ww + 0.16, 0.035, 0.12, 0, -wh / 2 - 0.055, 0.045, frame, 0); if (shutters) put(ww + 0.14, 0.05, 0.08, 0, wh / 2 + 0.065, 0.03, T.shut, 0);
    if (shutters) for (const e of [-1, 1]) { const ang = h1(id * 7 + e + seed) < 0.2 ? e * 0.7 : e * 0.12, da = e * (ww / 2 + 0.115); put(0.14, wh + 0.04, 0.022, da, 0, 0.03 + Math.abs(ang) * 0.06, T.shut, 3, ang); for (const f of [-0.3, 0.3]) put(0.14, 0.03, 0.034, da, f * wh, 0.032 + Math.abs(ang) * 0.06, new THREE.Color(T.shut).multiplyScalar(0.75).getHex(), 0, ang); }
  };
  const cy = 0.92, xs = wl > 2.6 ? [-wl * 0.34, wl * 0.34] : [-wl * 0.31, wl * 0.31]; let id = 0;
  for (const x of xs) { window_(false, 1, x, cy, 0.3, 0.42, wl > 2.6, id++); window_(false, -1, x, cy, 0.32, 0.42, true, id++); }
  for (const s of [-1, 1]) { for (const z of wp > 2.4 ? [-wp * 0.24, wp * 0.24] : [0]) window_(true, s, z, cy, 0.32, 0.42, true, id++); if (rise > 0.6) window_(true, s, 0, H + rise * 0.36, 0.2, 0.2, false, id++); }
  // двері: дошки, одвірок, ручка, сходинки, дашок на підкосах
  const zf = wp / 2; b.box(0.4, 0.86, 0.04, 0, 0.62, zf + 0.012, T.shut, 3, { turn: true });
  for (const e of [-1, 1]) { b.box(0.06, 0.95, 0.08, e * 0.23, 0.62, zf + 0.02, frame); b.box(0.035, 0.035, 0.26, e * 0.24, 1.09, zf + 0.12, T.trim, 0, { rx: -0.75 }); }
  b.box(0.52, 0.06, 0.08, 0, 1.08, zf + 0.02, frame); for (const y of [0.38, 0.84]) b.box(0.4, 0.05, 0.02, 0, y, zf + 0.04, T.trim); b.box(0.025, 0.09, 0.03, 0.14, 0.62, zf + 0.05, 0x2a2724);
  b.box(0.58, 0.2, 0.2, 0, 0.1, zf + 0.1, 0x837b6e, 4); b.box(0.66, 0.1, 0.12, 0, 0.05, zf + 0.22, 0x837b6e, 4);
  for (let i = 0; i < 2; i++) b.box(0.7, 0.03, 0.19, 0, 1.275 - i * 0.075, zf + 0.07 + i * 0.14, T.roof, 2, { rx: 0.45, row: 80 + i });
  // димар: цегла, вінець, труба
  const cx = L * (h1(seed + 5) < 0.5 ? -0.24 : 0.24), cz = -P * 0.14, ty = top + 0.3, by = H + 0.2;
  b.box(0.26, ty - by, 0.26, cx, (ty + by) / 2, cz, 0x8a4632, 8); b.box(0.34, 0.06, 0.34, cx, ty, cz, 0x8d857a); b.box(0.29, 0.05, 0.29, cx, ty - 0.08, cz, 0x8a4632, 8); b.box(0.15, 0.1, 0.15, cx, ty + 0.07, cz, 0x2a2522);
  return finish(b, mat, turn);
}
export const cottageMaterial = material;
