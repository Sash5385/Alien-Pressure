// Природна вода: колір залежить від глибини (мілина прозора, глибина темна й зеленувата), поверхня відбиває небо й смугу лісу,
// брижі дрібні, місцями гладь; біля берегів — очерет, рогіз і латаття.
import * as THREE from 'three';
import { WIND, SNOW, sway } from './wind';

const NOISE = `
float ih(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float in2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ih(i), ih(i + vec2(1, 0)), f.x), mix(ih(i + vec2(0, 1)), ih(i + vec2(1, 1)), f.x), f.y); }
vec2 ngr(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f); float a = ih(i), b = ih(i + vec2(1, 0)), c = ih(i + vec2(0, 1)), d = ih(i + vec2(1, 1)); return du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx); }`;

export type WaterEnv = { wet: THREE.IUniform; snow: THREE.IUniform; sky: THREE.IUniform; sky2: () => { top: THREE.IUniform; hor: THREE.IUniform } | null };
/** color.r — «мілкість» 0..1 (exp від глибини); без атрибута кольору вода вважається глибокою. */
export function waterMaterial(env: WaterEnv) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.09, metalness: 0 });
  m.customProgramCacheKey = () => 'lake';
  m.onBeforeCompile = sh => {
    const s2 = env.sky2(); Object.assign(sh.uniforms, { uTime: WIND.uTime, uGust: WIND.uGust, uWet: env.wet, uSnow: env.snow, uTop: s2?.top ?? env.sky, uHor: s2?.hor ?? env.sky });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uGust, uWet, uSnow; uniform vec3 uTop, uHor; varying vec3 vIP; float ice = 0.0, foam = 0.0, wAl = 1.0; vec3 wN = vec3(0.0, 1.0, 0.0); float slope = 0.0;${NOISE}`)
      .replace('#include <color_fragment>', `{ vec2 w = vIP.xz; float sh = clamp(vColor.r, 0.0, 1.0), dep = -log(max(sh, 0.02)) / 2.2;
  float n1 = in2(w * 1.3), n4 = in2(w * 4.0);
  float weed = smoothstep(0.52, 0.75, in2(w * 0.9 + 5.0) * 0.7 + n4 * 0.3); // темні плями водоростей на дні
  vec3 c = mix(vec3(0.115, 0.115, 0.055), vec3(0.022, 0.05, 0.036), smoothstep(0.02, 0.5, dep)); c = mix(c, vec3(0.03, 0.05, 0.018), weed * 0.5 * smoothstep(0.05, 0.25, dep));
  float ca = 1.0 - smoothstep(0.0, 0.13, abs(in2(w * 2.6 + vec2(uTime * 0.2, -uTime * 0.16)) - in2(w * 2.9 - vec2(uTime * 0.18, uTime * 0.13) + 7.0))); // сонячна сітка на дні мілини
  c += vec3(0.1, 0.1, 0.055) * ca * smoothstep(0.42, 0.75, sh) * (1.0 - 0.8 * uWet);
  wAl = 1.0 - exp(-dep * 5.5) * 0.92; // крізь мілину видно пісок
  float lap = sh + (n4 - 0.5) * 0.05 + 0.03 * sin(uTime * 0.9 + n1 * 6.0); foam = smoothstep(0.955, 0.975, lap) * smoothstep(1.0, 0.985, lap) * smoothstep(0.45, 0.65, n4) * 0.35; // ледь помітна облямівка прибою
  if (uSnow > 0.0) { // зима: темна холодна вода, від берегів — нерухома крига з тріщинами
    float e = sh + (n1 - 0.5) * 0.45 + (n4 - 0.5) * 0.15, cr = 1.0 - smoothstep(0.0, 0.035, abs(in2(w * 1.7 + 9.0) - 0.5)); ice = smoothstep(0.42, 0.47, e);
    vec3 ic = mix(vec3(0.34, 0.44, 0.52), vec3(0.56, 0.61, 0.67), smoothstep(0.35, 0.7, in2(w * 2.2 + 4.0))) * (1.0 - 0.3 * cr) + ice * (1.0 - smoothstep(0.47, 0.56, e)) * 0.12;
    c = mix(c * vec3(0.5, 0.6, 0.75), ic, ice); wAl = mix(wAl, 0.97, ice); foam = 0.0; }
  diffuseColor.rgb = mix(c, vec3(0.5, 0.52, 0.48), foam); diffuseColor.a = max(wAl, foam); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.6, max(ice, foam));')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec2 w = vIP.xz; float far = 1.0 / (1.0 + 0.05 * distance(cameraPosition, vIP)), calm = smoothstep(0.3, 0.7, in2(w * 0.33 + vec2(uTime * 0.05, uTime * 0.03))), am = (0.25 + 0.75 * calm) * (0.6 + 0.4 * uGust) * far; // смуги брижів і гладі
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * w, g = ngr(w * vec2(1.6, 2.6) + vec2(uTime * 0.3, uTime * 0.42)) * 0.045 + ngr(q * vec2(4.6, 7.0) + vec2(-uTime * 0.5, uTime * 0.75)) * 0.055 + ngr(q * 13.0 + uTime * vec2(0.9, 1.2)) * 0.035 * far; g *= am * 1.5;
  if (uWet > 0.0) for (int i = 0; i < 2; i++) { vec2 c = w * (2.6 + float(i) * 1.1) + float(i) * 3.7, f = fract(c) - 0.5; float t = fract(uTime * 0.9 + ih(floor(c))), l = length(f), k = (1.0 - smoothstep(0.0, 0.07, abs(l - t * 0.45))) * (1.0 - t); g += f / max(l, 0.01) * k * 0.35 * uWet; } // кола від крапель
  slope = (g.x * 0.6 - g.y) * (1.0 - ice); wN = normalize(vec3(-g.x, 1.0, -g.y)); wN = normalize(mix(wN, vec3(0.0, 1.0, 0.0), ice)); normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 vd = normalize(cameraPosition - vIP), r = reflect(-vd, wN); r.y = abs(r.y); float fr = 0.03 + 0.97 * pow(1.0 - clamp(dot(vd, wN), 0.0, 1.0), 4.0);
  float az = atan(r.z, r.x), tr = 0.16 + 0.12 * in2(vec2(az * 7.0, 1.0)) + 0.07 * in2(vec2(az * 23.0, 4.0)); // відбиток лісу над берегом
  vec3 sk = mix(uHor, uTop, smoothstep(0.1, 0.75, r.y)); sk = mix(uHor * vec3(0.1, 0.15, 0.07), sk, smoothstep(tr - 0.03, tr + 0.03, r.y));
  fr *= 1.0 - 0.85 * max(ice, foam); totalEmissiveRadiance += sk * fr * 0.55 + uHor * max(slope, 0.0) * 0.3 * wAl * (1.0 - foam); diffuseColor.a = mix(diffuseColor.a, 1.0, min(1.0, fr * 1.4)); }`);
  };
  return m;
}

/** Очерет, рогіз і латаття вздовж берегів. deep(x,z) — глибина води (від'ємна на суші). */
export function shorePlants(cells: [number, number][], deep: (x: number, z: number) => number, blocked: (x: number, z: number) => boolean, level: number, low: boolean): THREE.Object3D[] {
  const out: THREE.Object3D[] = []; let k = 7; const R = () => { const s = Math.sin(++k * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const pos: number[] = [], col: number[] = [], lp: number[] = [], lc: number[] = [], C = new THREE.Color();
  let back = false; const tri = (P: number[], K: number[], v: number[][], c: number, sh: number[]) => { C.set(c); v.forEach((q, i) => { P.push(q[0], q[1], q[2]); K.push(C.r * sh[i], C.g * sh[i], C.b * sh[i]); }); if (!back) { back = true; tri(P, K, [v[0], v[2], v[1]], c, [sh[0], sh[2], sh[1]]); back = false; } }; // обидва боки освітлені однаково
  let reeds = 0, pads = 0; const mr = low ? 260 : 900, mp = low ? 25 : 70;
  for (const [cx, cz] of cells) {
    if (R() < 0.42) { // куртина очерету: на межі води
      const px = cx + R(), pz = cz + R(), n = 10 + Math.floor(R() * 14);
      for (let i = 0; i < n * 2 && reeds < mr; i++) {
        const a = R() * 6.283, rr = Math.sqrt(R()) * 0.75, x = px + Math.cos(a) * rr, z = pz + Math.sin(a) * rr, d = deep(x, z); if (d < -0.05 || d > 0.32 || blocked(x, z)) continue; reeds++;
        const h = 0.5 + R() * 0.55, y0 = level - d - 0.02, t = R() * 6.283, w = 0.018 + R() * 0.012, bx = (R() - 0.5) * 0.3, bz = (R() - 0.5) * 0.3, dx = Math.cos(t) * w, dz = Math.sin(t) * w, g = [0x5f7a34, 0x74863a, 0x4c6a30, 0x968a4c][Math.floor(R() * 4)];
        const mx = x + bx * 0.3, mz = z + bz * 0.3, my = y0 + d + h * 0.55, top = [x + bx, y0 + d + h, z + bz];
        tri(pos, col, [[x - dx, y0, z - dz], [x + dx, y0, z + dz], [mx + dx, my, mz + dz]], g, [0.45, 0.45, 0.9]); tri(pos, col, [[x - dx, y0, z - dz], [mx + dx, my, mz + dz], [mx - dx, my, mz - dz]], g, [0.45, 0.9, 0.9]); tri(pos, col, [[mx - dx, my, mz - dz], [mx + dx, my, mz + dz], top], g, [0.9, 0.9, 1.15]);
        if (i % 5 === 0) for (let j = 0; j < 4; j++) { const p = (q: number, y: number) => [x + bx * 0.6 + Math.cos(q * 1.5708) * 0.026, y, z + bz * 0.6 + Math.sin(q * 1.5708) * 0.026], y1 = y0 + d + h * 0.78, y2 = y1 + 0.17; tri(pos, col, [p(j, y1), p(j + 1, y1), p(j + 1, y2)], 0x5a3a20, [0.8, 1, 1]); tri(pos, col, [p(j, y1), p(j + 1, y2), p(j, y2)], 0x5a3a20, [0.8, 1, 1]); } // качалка рогозу
      }
    }
    if (R() < 0.3) for (let i = 0, px = cx + R(), pz = cz + R(); i < 6 && pads < mp; i++) { // латаття
      const x = px + (R() - 0.5) * 1.1, z = pz + (R() - 0.5) * 1.1, d = deep(x, z), r = 0.08 + R() * 0.08; if (d < 0.14 || deep(x + r, z) < 0.05 || deep(x, z + r) < 0.05 || deep(x - r, z) < 0.05 || deep(x, z - r) < 0.05 || blocked(x, z)) continue; pads++;
      const a0 = R() * 6.283, y = level + 0.012 + R() * 0.006, g = [0x3f6a2c, 0x527a34, 0x35592a][Math.floor(R() * 3)];
      for (let j = 0; j < 9; j++) { const p = (q: number) => [x + Math.cos(a0 + q * 0.64) * r, y, z + Math.sin(a0 + q * 0.64) * r]; tri(lp, lc, [[x, y, z], p(j + 1), p(j)], g, [0.75, 1.05, 1.05]); }
      if (R() < 0.3) for (let j = 0; j < 7; j++) { const q = j * 0.898, c = Math.cos(q), s = Math.sin(q), e = 0.055; tri(lp, lc, [[x - s * 0.018, y + 0.012, z + c * 0.018], [x + s * 0.018, y + 0.012, z - c * 0.018], [x + c * e, y + 0.05, z + s * e]], j % 2 ? 0xf4eef0 : 0xe8c4d0, [1, 1, 1]); }
    }
  }
  const mk = (P: number[], K: number[], m: THREE.Material) => { if (!P.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); const N = new Float32Array(P.length); for (let i = 1; i < N.length; i += 3) N[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.userData.keep = true; out.push(o); return o; };
  const rm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, }); sway(rm, { amp: 0.09, h: 1.1, ground: level }); mk(pos, col, rm);
  const pm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }); const l = mk(lp, lc, pm); if (l) { l.renderOrder = 1; l.visible = !SNOW.value; l.userData.lily = true; }
  return out;
}
