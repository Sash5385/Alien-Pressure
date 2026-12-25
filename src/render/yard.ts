// Дрібний декор без впливу на гру: двір біля хати (усе притулене до стін або пласке), сміття в руїнах, вирви від вибухів.
import * as THREE from 'three';
import { Bld, finish } from './cottage';
import { fireLit } from './wind';

const h1 = (n: number) => { const s = Math.sin(n * 91.7 + 47.3) * 43758.5453; return s - Math.floor(s); };

/** Двір: лава, квітник із мальвами, дрова, драбина, колесо. free(x, z) — чи вільна земля в точці, y(x, z) — її висота (координати відносно будинку). */
export function yard(w: number, d: number, seed: number, mat: THREE.Material, free: (x: number, z: number) => boolean, y: (x: number, z: number) => number): THREE.Mesh | null {
  const turn = d > w, L = (turn ? d : w) - 0.08, P = (turn ? w : d) - 0.08, b = new Bld(); let k = seed * 7;
  const R = () => h1(++k);
  // стіна: f = [x, z] кутка огляду, бруси задаються вздовж стіни (a), угору (h) і назовні (o)
  for (let side = 0; side < 4; side++) {
    const gable = side > 1, s = side % 2 ? -1 : 1, off = (gable ? L : P) / 2, wx = (a: number, o: number): [number, number] => gable ? [s * (off + o), a] : [a, s * (off + o)];
    const real = (x: number, z: number): [number, number] => turn ? [z, -x] : [x, z];
    const ok = (a: number) => free(...real(...wx(a, 0.3))) && Math.abs(y(...real(...wx(a, 0.15)))) < 0.22, gy = (a: number) => y(...real(...wx(a, 0.15)));
    const put = (la: number, h: number, t: number, a: number, yy: number, o: number, c: number, kind = 0, r: { rx?: number; rz?: number } = {}) => { const [x, z] = wx(a, o); b.box(la, h, t, x, yy, z, c, kind, { ry: gable ? Math.PI / 2 : 0, rx: r.rx, rz: r.rz }); };
    const flowers = (a: number, len: number) => { if (!ok(a)) return; const g = gy(a); put(len, 0.1, 0.19, a, g, 0.1, 0x4a3622);
      for (let i = 0, n = Math.round(len / 0.07); i <= n; i++) put(0.02, 0.13 + R() * 0.05, 0.02, a - len / 2 + i * len / n, g + 0.07, 0.205, 0x8a6a44); // низенький тин
      put(len, 0.018, 0.022, a, g + 0.07, 0.212, 0x7a5a38); put(len, 0.018, 0.022, a, g + 0.11, 0.2, 0x7a5a38);
      const pal = [0xd8486a, 0xe8e0e8, 0xb02848, 0xe8a83a, 0xd87aa8];
      for (let i = 0; i < len / 0.085; i++) { const x = a - len / 2 + 0.05 + i * 0.085, o = 0.06 + R() * 0.09, h = 0.22 + R() * 0.42, c = pal[Math.floor(R() * 5)]; put(0.012, h, 0.012, x, g + 0.05 + h / 2, o, 0x4c7a2e, 9);
        for (let j = 0; j < 3; j++) put(0.075, 0.012, 0.05, x + (R() - 0.5) * 0.06, g + 0.08 + j * 0.05, o, 0x3f6c28, 9, { rx: (R() - 0.5) * 1.2, rz: (R() - 0.5) * 1.2 });
        for (let j = 0; j < 3; j++) put(0.055 - j * 0.01, 0.05 - j * 0.008, 0.035, x + (R() - 0.5) * 0.02, g + 0.05 + h - j * 0.065, o + 0.015, c, 9, { rz: R() * 3 }); } };
    const wood = (a: number, len: number) => { if (!ok(a)) return; const g = gy(a), n = Math.floor(len / 0.095); for (const e of [-1, 1]) put(0.035, 0.52, 0.05, a + e * (len / 2 + 0.03), g + 0.24, 0.12, 0x5a4128);
      for (let r = 0; r < 5; r++) for (let i = 0; i < n - (r % 2); i++) put(0.082, 0.078, 0.19 + R() * 0.03, a - len / 2 + (i + 0.5 + (r % 2) * 0.5) * 0.095, g + 0.04 + r * 0.082, 0.12, [0xb48a5a, 0x9c7448, 0xc49c6c, 0x80603e][Math.floor(R() * 4)], 0, { rz: (R() - 0.5) * 0.7 }); };
    const bench = (a: number) => { if (!ok(a)) return; const g = gy(a); put(0.62, 0.035, 0.17, a, g + 0.25, 0.13, 0x9a7650, 3); for (const e of [-1, 1]) put(0.05, 0.25, 0.14, a + e * 0.23, g + 0.12, 0.13, 0x6a4c30); };
    const ladder = (a: number) => { if (!ok(a)) return; const g = gy(a), A = 0.15 * s; for (const e of [-1, 1]) put(0.035, 1.4, 0.035, a + e * 0.13, g + 0.68, 0.13, 0x8a6a46, 0, { rx: -A }); for (let i = 0; i < 6; i++) put(0.26, 0.025, 0.025, a, g + 0.16 + i * 0.21, 0.13 - (i * 0.21 - 0.52) * 0.15, 0x9c7a52); };
    const wheel = (a: number) => { if (!ok(a)) return; const g = gy(a) + 0.27; for (let i = 0; i < 12; i++) { const t = i / 12 * 6.283; put(0.14, 0.04, 0.045, a + Math.cos(t) * 0.24, g + Math.sin(t) * 0.24, 0.07, 0x6a4c30, 0, { rz: (gable ? -1 : 1) * (t + Math.PI / 2) }); } for (let i = 0; i < 4; i++) put(0.46, 0.022, 0.025, a, g, 0.07, 0x7c5c3a, 0, { rz: i * Math.PI / 4 }); put(0.09, 0.09, 0.08, a, g, 0.07, 0x4a3826); };
    const q = (gable ? P : L) * 0.31, pick = (seed + side) % 3;
    if (side === 0) { flowers(q, 0.62); if (R() < 0.7) bench(-q); else flowers(-q, 0.62); }
    else if (pick === 0) { wood(-q * 0.7, Math.min(0.85, q * 1.3)); wheel(q); } else if (pick === 1) { flowers(0, Math.min(1.5, q * 2.2)); } else { ladder(q * 0.95); wood(-q * 0.55, 0.6); }
  }
  return b.pos.length ? finish(b, mat, turn) : null;
}

/** Плаский кам'яний хід: точки в координатах світу. */
export function pathStones(pts: [number, number, number][], mat: THREE.Material, seed: number): THREE.Mesh {
  const b = new Bld(); let k = seed; const R = () => h1(++k);
  for (const [x, y, z] of pts) for (let i = 0; i < 2; i++) b.box(0.15 + R() * 0.09, 0.05, 0.12 + R() * 0.07, x + (i ? 0.12 : -0.12) + (R() - 0.5) * 0.08, y + 0.004, z + (R() - 0.5) * 0.12, [0x8e877a, 0x7a7468, 0x9a9282][Math.floor(R() * 3)], 0, { ry: R() * 6, rx: (R() - 0.5) * 0.1 });
  const m = finish(b, mat, false); m.castShadow = false; return m;
}

/** Сміття руїн: бита цегла, дошки, бетон, папір, бляха — усе нижче 8 см, щоб не сплутати з укриттям. cells: [x, z, густота 0..1]. */
const box = new THREE.BoxGeometry(1, 1, 1);
export function groundLitter(cells: [number, number, number][], y: (x: number, z: number) => number, mat: THREE.Material): THREE.InstancedMesh[] {
  const by = new Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>(), e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (const [cx, cz, dens] of cells) {
    let k = cx * 131 + cz * 17; const R = () => h1(++k), n = Math.round(dens * (4 + R() * 8)); if (!n) continue;
    const key = `${cx >> 4},${cz >> 4}`; let a = by.get(key); if (!a) by.set(key, a = []);
    const ox = 0.25 + R() * 0.5, oz = 0.25 + R() * 0.5; // жменя навколо однієї точки
    for (let i = 0; i < n; i++) {
      const t = R(), c = new THREE.Color(), rr = Math.sqrt(R()) * 0.48, an = R() * 6.283, x = cx + ox + Math.cos(an) * rr, z = cz + oz + Math.sin(an) * rr; let tilt = 0.25;
      if (t < 0.5) { s.set(0.07 + R() * 0.08, 0.045 + R() * 0.02, 0.06 + R() * 0.03); c.setHex([0x70392a, 0x5e3024, 0x80503e, 0x4c2a20][Math.floor(R() * 4)]); }
      else if (t < 0.72) { s.set(0.05 + R() * 0.16, 0.03 + R() * 0.03, 0.05 + R() * 0.12); c.setHex([0x8d887c, 0x767268, 0xa59c8a][Math.floor(R() * 3)]); }
      else if (t < 0.83) { s.set(0.35 + R() * 0.4, 0.022, 0.06 + R() * 0.03); c.setHex([0x5c4630, 0x3a2c20, 0x6e583e][Math.floor(R() * 3)]); tilt = 0.05; }
      else if (t < 0.94) { s.set(0.12, 0.004, 0.085); c.setHex(R() < 0.7 ? 0xcfc8b4 : 0xa8a48e); tilt = 0.12; }
      else { s.set(0.2 + R() * 0.15, 0.008, 0.14 + R() * 0.1); c.setHex(R() < 0.5 ? 0x5e4a3c : 0x6a7074); tilt = 0.12; }
      c.multiplyScalar(0.8 + R() * 0.4); e.set((R() - 0.5) * tilt, R() * 6.283, (R() - 0.5) * tilt);
      a.push({ m: new THREE.Matrix4().compose(p.set(x, y(x, z) + s.y * 0.4, z), q.setFromEuler(e), s), c });
    }
  }
  const out: THREE.InstancedMesh[] = [];
  for (const list of by.values()) { const im = new THREE.InstancedMesh(box, mat, list.length); list.forEach((o, i) => { im.setMatrixAt(i, o.m); im.setColorAt(i, o.c); }); im.receiveShadow = true; im.computeBoundingSphere(); out.push(im); }
  return out;
}

/** Земля й каміння, з яких сніг зметено. */
export const bareMaterial = () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); m.userData.snowTop = true; return m; };
export function craterMaterial(env: Record<'uTime' | 'uWet' | 'uSkyRef', THREE.IUniform>) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.userData.snowTop = true; // свіжа земля — без снігового шару
  m.customProgramCacheKey = () => 'crater';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, env);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = vec3(uv, position.x + position.z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vC; uniform float uTime, uWet; uniform vec3 uSkyRef; float pud = 0.0; vec2 rip = vec2(0.0); float kh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(kh(i), kh(i + vec2(1, 0)), f.x), mix(kh(i + vec2(0, 1)), kh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 q = vC.xy; float r = length(q), a = atan(q.y, q.x), sd = floor(vColor.g * 100.0 + 0.5);
  float ray = kn(vec2(a * 5.0 + sd, r * 1.5 + sd)) * 0.6 + kn(vec2(a * 14.0 - sd, r * 3.0)) * 0.4, g = kn(q * 9.0 + sd) * 0.6 + kn(q * 24.0 + sd) * 0.4;
  vec3 soot = vec3(0.012, 0.011, 0.01), dirt = mix(vec3(0.075, 0.05, 0.03), vec3(0.17, 0.12, 0.075), g);
  diffuseColor.rgb = mix(mix(soot, dirt * 0.55, smoothstep(0.08, 0.4, r + (g - 0.5) * 0.12)), dirt, smoothstep(0.34, 0.46, r)); // дно закіптюжене, вал — свіжа земля
  diffuseColor.rgb = mix(diffuseColor.rgb, soot * 2.0, smoothstep(0.5, 0.62, r) * 0.75);
  diffuseColor.a = max(1.0 - smoothstep(0.5, 0.62, r + (g - 0.5) * 0.16), smoothstep(1.0, 0.45, r + (1.0 - ray) * 0.42) * 0.85) * smoothstep(1.0, 0.9, r);
  if (uWet > 0.0 && vColor.b < 0.5) { // дощ: вода збирається на дні й за пів хвилини піднімається до валу
    float lv = 0.36 * sqrt(clamp((uTime - vColor.r) / 30.0, 0.0, 1.0)) * uWet, e = r + (kn(q * 5.0 + sd) - 0.5) * 0.07; pud = smoothstep(lv, lv - 0.035, e) * step(0.02, lv);
    diffuseColor.rgb *= 1.0 - 0.35 * uWet; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.055, 0.034), pud * 0.92); diffuseColor.a = max(diffuseColor.a, pud);
    for (int i = 0; i < 2; i++) { vec2 c = q * (5.0 + float(i) * 2.3) + float(i) * 3.7, f = fract(c) - 0.5; float ph = kh(floor(c) + sd), t = fract(uTime * 0.9 + ph), l = length(f), w = (1.0 - smoothstep(0.0, 0.07, abs(l - t * 0.45))) * (1.0 - t); rip += f / max(l, 0.01) * w; diffuseColor.rgb += vec3(0.5, 0.55, 0.6) * w * pud * 0.14; }
  }
  if (vColor.b > 0.5) { diffuseColor.rgb = soot * (1.0 + g); diffuseColor.a = smoothstep(0.95, 0.15, r + (1.0 - ray) * 0.42) * (0.75 + 0.25 * g) * 0.88; } }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.06, pud);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (pud > 0.0) normal = normalize(mix(normal, normalize((viewMatrix * vec4(rip.x * 0.35, 1.0, rip.y * 0.35, 0.0)).xyz), pud));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (pud > 0.0) totalEmissiveRadiance += uSkyRef * pud * 0.6 * (0.05 + 0.95 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0));');
  };
  return fireLit(m);
}
/** Вирва радіуса r: диск за рельєфом із піднятим валом; нормалі чаші — глибину видно без ями в землі. */
export function craterGeo(cx: number, cz: number, r: number, y: (x: number, z: number) => number, seed: number, flat = false, born = -999): THREE.BufferGeometry { // flat — лише кіптява на твердому
  const RN = 12, SN = 30, pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], n = new THREE.Vector3();
  const lip = (t: number, a: number) => flat ? 0 : 0.085 * r * Math.exp(-(((t - 0.46) / 0.075) ** 2)) * (0.75 + 0.45 * Math.sin(a * 3 + seed) * Math.sin(a * 5 + seed * 2));
  for (let i = 0; i <= RN; i++) for (let j = 0; j <= SN; j++) {
    const t = i / RN, a = j / SN * Math.PI * 2, wob = 1 + 0.08 * Math.sin(a * 2 + seed) + 0.05 * Math.sin(a * 5 + seed * 3), x = Math.cos(a) * t * r * wob, z = Math.sin(a) * t * r * wob;
    pos.push(x, y(cx + x, cz + z) + 0.018 + lip(t, a), z); uv.push(Math.cos(a) * t, Math.sin(a) * t); col.push(born, (seed % 97) / 100, flat ? 1 : 0);
    const sl = flat ? 0 : t < 0.44 ? -1.25 * Math.sin(t / 0.44 * Math.PI) : 1.0 * Math.max(0, 1 - Math.abs(t - 0.53) / 0.1); // нахил: усередину чаші, далі — назовні валу
    n.set(Math.cos(a) * sl, 1, Math.sin(a) * sl).normalize(); nor.push(n.x, n.y, n.z);
    if (i < RN && j < SN) { const p = i * (SN + 1) + j, q = p + SN + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  const g = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]] as [string, number[], number][]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s));
  g.setIndex(idx); return g;
}
/** Грудки землі на валу вирви. */
export function clods(cx: number, cz: number, r: number, y: (x: number, z: number) => number, seed: number, mat: THREE.Material): THREE.Mesh {
  const b = new Bld(); let k = seed; const R = () => h1(++k);
  for (let i = 0; i < 22; i++) { const a = R() * 6.283, t = i < 14 ? 0.42 + R() * 0.14 : 0.6 + R() * 0.35, s = (i < 14 ? 0.05 + R() * 0.07 : 0.03 + R() * 0.04) * Math.min(1.3, r), x = Math.cos(a) * t * r, z = Math.sin(a) * t * r; b.box(s * 1.3, s * 0.8, s, x, y(cx + x, cz + z) + (i < 14 ? 0.05 : 0.01), z, [0x4a3624, 0x5e4630, 0x38291c][i % 3], 0, { ry: R() * 6, rx: R(), rz: R() }); }
  return finish(b, mat, false);
}

/** Криниця-зруб із дашком: пів-укриття на одну клітинку. */
export function wellGeo(): THREE.BufferGeometry {
  const b = new Bld(), N = 10;
  for (let i = 0; i < N; i++) { const a = i / N * 6.283; b.box(0.25, 0.46, 0.12, Math.sin(a) * 0.34, 0.23, Math.cos(a) * 0.34, i % 2 ? 0x9a9284 : 0x867e72, 4, { ry: a }); b.box(0.28, 0.05, 0.17, Math.sin(a) * 0.345, 0.485, Math.cos(a) * 0.345, 0xa8a090, 0, { ry: a }); }
  b.box(0.52, 0.02, 0.52, 0, 0.3, 0, 0x0c1418);
  for (const s of [-1, 1]) { b.box(0.07, 1.05, 0.07, s * 0.36, 0.55, 0, 0x6e5236); b.box(0.98, 0.03, 0.46, 0, 1.16, s * 0.19, 0x8a4a34, 2, { rx: s * 0.62, row: s }); b.box(0.98, 0.03, 0.2, 0, 1.03, s * 0.36, 0x94523a, 2, { rx: s * 0.56, row: s + 4 }); }
  b.box(0.98, 0.05, 0.07, 0, 1.3, 0, 0x7a4230); b.box(0.66, 0.1, 0.1, 0, 0.84, 0, 0x8a6a46, 0, { rx: 0.4 }); b.box(0.12, 0.115, 0.115, 0.02, 0.84, 0, 0xb8a27c, 0, { rx: 0.2 });
  b.box(0.12, 0.025, 0.025, 0.45, 0.84, 0, 0x3a3a3a); b.box(0.025, 0.17, 0.025, 0.5, 0.77, 0, 0x3a3a3a); b.box(0.012, 0.3, 0.012, 0.02, 0.65, 0.05, 0xc0ac86); b.box(0.13, 0.13, 0.13, -0.18, 0.575, 0.33, 0x7a5c3c, 3); b.box(0.14, 0.02, 0.14, -0.18, 0.6, 0.33, 0x3c3c3c);
  return finish(b, new THREE.Material(), false).geometry;
}
