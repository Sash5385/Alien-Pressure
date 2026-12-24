// Стіни руїн: суцільний мур із рваним верхом, проломами й віконними отворами; тиньк обсипався до цегли, низ у кіптяві й бруді.
import * as THREE from 'three';
import { falling } from './collapse';
import { fireLit, snowTop } from './wind';

const h1 = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const n1 = (x: number, s: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i + s) * (1 - u) + h1(i + 1 + s) * u; };

function wallMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.customProgramCacheKey = () => 'ruin';
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW; varying vec3 vRN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRW = position + vec3(modelMatrix[3].x, 0.0, modelMatrix[3].z); vRN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRW; varying vec3 vRN; float rBr = 0.0, rMo = 0.0;
float rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 an = abs(vRN); vec2 q = an.y > 0.6 ? vRW.xz : vec2(an.x > an.z ? vRW.z : vRW.x, vRW.y);
  vec2 b = q / vec2(0.2, 0.085); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 id = floor(b), f = fract(b);
  float px = fwidth(b.y), mo = max(smoothstep(0.12 + px, 0.05, min(f.y, 1.0 - f.y) * 1.0), smoothstep(0.06 + px * 0.5, 0.02, min(f.x, 1.0 - f.x))) * clamp(1.5 - px * 2.0, 0.0, 1.0);
  vec3 br = mix(vec3(0.24, 0.085, 0.05), vec3(0.4, 0.17, 0.1), rh(id)); br = mix(br, vec3(0.3, 0.27, 0.23), mo * 0.8);
  float pl = rn(q * 1.9 + 3.0) * 0.6 + rn(q * 5.5) * 0.3 + rn(q * 17.0) * 0.1, bare = smoothstep(0.47, 0.5, pl + (an.y > 0.6 ? 1.0 : 0.0)), lip = smoothstep(0.43, 0.47, pl) * (1.0 - bare);
  vec3 ps = diffuseColor.rgb * (0.82 + 0.3 * rn(q * 3.0 + 9.0)) * (1.0 - 0.3 * lip);
  ps *= 1.0 - 0.35 * smoothstep(0.62, 0.75, rn(vec2(q.x * 7.0, q.y * 0.9))) ; // патьоки
  diffuseColor.rgb = mix(ps, br, bare); rBr = bare; rMo = mo;
  diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.0, 0.45, vRW.y + 0.2 * rn(q * 4.0))); // бруд знизу
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.028, 0.026), smoothstep(0.6, 0.85, rn(q * 0.8 + 20.0)) * 0.7); } // кіптява`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float hgt = -rMo * rBr * 0.012 - rBr * 0.02; vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1); normal = normalize(abs(dt) * normal - sign(dt) * (dFdx(hgt) * r1 + dFdy(hgt) * r2) * 0.6); }');
  };
  return fireLit(snowTop(falling(m), 0.7));
}

export function ruinWalls(w: number, d: number, color: number, seed: number): THREE.Mesh {
  const T = 0.16, S = 0.12, R = 0.085, pos: number[] = [], nor: number[] = [], pc: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[], n: number[]) => { pos.push(...a, ...b, ...c, ...a, ...c, ...e); for (let i = 0; i < 6; i++) nor.push(...n); };
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => { if (y1 <= y0) return;
    const n0 = pos.length / 3, rn = h1(n0 * 0.37 + seed);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]); if (y0 > 0.01) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    for (let i = n0; i < pos.length / 3; i++) pc.push((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, rn); };
  const cut = 0.42; // мур ділиться на шматки по висоті — вони й розлітаються
  const side = (len: number, along: boolean, off: number, s: number) => {
    const n = Math.max(4, Math.round(len / S)), st = len / n, gap = 0.25 + h1(s) * 0.5;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, end = Math.min(u, 1 - u) * len, x0 = -len / 2 + i * st, x1 = x0 + st;
      let top = 0.5 + 1.25 * n1(u * len * 0.85, s) + 0.3 * (n1(u * len * 4, s + 40) - 0.5) + (end < 0.35 ? 0.45 * (1 - end / 0.35) : 0); // кути вціліли краще
      top *= 1 - 0.85 * Math.max(0, 1 - Math.abs(u - gap) * len / 0.42); // пролом
      top = Math.max(0.1, Math.min(1.75, Math.round(top / R) * R + (h1(i + s * 3) - 0.5) * 0.03));
      const wu = ((u * len + h1(s + 7) * 0.4) % 1.15) / 1.15, win = wu > 0.32 && wu < 0.7 && end > 0.3 && top > 0.75; // вікно
      const put = (y0: number, y1: number): void => { if (y1 - y0 > cut * 1.4) { put(y0, y0 + cut); put(y0 + cut, y1); return; } if (along) box(x0, y0, off - T / 2, x1, y1, off + T / 2); else box(off - T / 2, y0, x0, off + T / 2, y1, x1); };
      if (win) { put(0, 0.6); if (top > 1.3) put(1.2, top); } else put(0, top);
    }
  };
  side(w, true, d / 2, seed); side(w, true, -d / 2, seed + 101); side(d - T, false, w / 2, seed + 202); side(d - T, false, -w / 2, seed + 303);
  const c = new THREE.Color(color), col = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) c.toArray(col, i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('pc', new THREE.Float32BufferAttribute(pc, 4));
  const m = new THREE.Mesh(g, wallMat()); m.castShadow = m.receiveShadow = true; return m;
}
