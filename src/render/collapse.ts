// Руйнування будівель на відеокарті: кожен брус геометрії має центр і випадкове число (pc) — шейдер сам розкидає уламки по балістиці.
import * as THREE from 'three';

/** x — частка, що відпала раніше; y — частка, що відпадає зараз; z — секунд від пошкодження; w — секунд від обвалу (−1 — стоїть). uFrom — місце вибуху відносно будинку. */
export interface Fall { uFall: { value: THREE.Vector4 }; uFrom: { value: THREE.Vector3 }; uFrom2: { value: THREE.Vector3 } }
export const COLLAPSE_SECS = 4;

export function falling<M extends THREE.Material>(m: M): M {
  const f: Fall = { uFall: { value: new THREE.Vector4(0, 0, 99, -1) }, uFrom: { value: new THREE.Vector3(0, 0.5, 3) }, uFrom2: { value: new THREE.Vector3(0, 0.5, 3) } };
  m.userData.fall = f;
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uFall = f.uFall; sh.uniforms.uFrom = f.uFrom; sh.uniforms.uFrom2 = f.uFrom2;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 pc; uniform vec4 uFall; uniform vec3 uFrom, uFrom2; mat3 fR = mat3(1.0); vec3 fP = vec3(0.0); float fS = 1.0;
void fallen() {
  float r = pc.w, q = 0.5 * r + 0.5 * min(distance(pc.xyz, uFrom) / 3.0, 1.0), t = -1.0; vec3 src = uFrom;
  if (q < uFall.x) { fS = 0.0; return; }
  if (q < uFall.y) t = uFall.z; else if (uFall.w >= 0.0) { src = uFrom2; t = uFall.w - 0.05 * distance(pc.xz, uFrom2.xz) - 0.16 * r; }
  if (t <= 0.0) return;
  float a = fract(r * 7.13), b = fract(r * 23.7), c = fract(r * 61.3), roof = smoothstep(1.45, 1.6, pc.y);
  vec2 dir = normalize(pc.xz - src.xz + 0.001) * mix(1.7, 0.35, roof) * (0.3 + a) + normalize(pc.xz + 0.001) * mix(0.55, 0.2, roof) * (0.4 + b);
  float vy = mix(0.4 + 2.6 * c * c, 0.25 * c, roof), fl = 0.03 + 0.22 * b, tl = (vy + sqrt(vy * vy + 19.6 * max(pc.y - fl, 0.0))) / 9.8, tt = min(t, tl);
  fP = vec3(dir.x * tt, vy * tt - 4.9 * tt * tt, dir.y * tt);
  float g = tt * (2.0 + 6.0 * c) * (a > 0.5 ? 1.0 : -1.0) * mix(1.0, 0.45, roof), s = sin(g), o = 1.0 - cos(g); vec3 k = normalize(vec3(a - 0.5, 0.35 * (b - 0.5), c - 0.5) + 0.01);
  fR = mat3(1.0) * cos(g) + o * mat3(k * k.x, k * k.y, k * k.z) + s * mat3(0.0, k.z, -k.y, -k.z, 0.0, k.x, k.y, -k.x, 0.0);
  float e = smoothstep(2.4 + r, 3.0 + r, t); fP.y -= 0.25 * e; fS = 1.0 - e; // уламок осідає й зникає — лишається купа
}`).replace('#include <beginnormal_vertex>', 'fallen();\n#include <beginnormal_vertex>\nobjectNormal = fR * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (fS < 1.0 || fP != vec3(0.0)) transformed = fR * (transformed - pc.xyz) * fS + pc.xyz + fP;'); };
  m.customProgramCacheKey = () => pk() + '|fall';
  return m;
}
