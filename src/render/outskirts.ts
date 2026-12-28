// Околиці: пагорби й далекий ліс (або силуети зруйнованого міста) навколо карти — щоб за краєм поля не було порожньої площини.
import * as THREE from 'three';
import { farTreeGeo } from './foliage';
import { snowTop } from './wind';

const h2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h2(i, j) * (1 - a) + h2(i + 1, j) * a) * (1 - b) + (h2(i, j + 1) * (1 - a) + h2(i + 1, j + 1) * a) * b; };
/** Рівень луків за полем. */
export const OUT_Y = -0.12;
/** Напрям погляду: дерева між камерою та полем стискаються, щоб не заступати бій. */
export const VIEW = { uFrom: { value: new THREE.Vector2(1e6, 0) }, uTo: { value: new THREE.Vector2(1e6, 1) } };

/** У густій димці далекі речі не світлішають плямами, а тануть у небі. */
const MELT = `#include <fog_fragment>
#ifdef USE_FOG
gl_FragColor.a *= 1.0 - smoothstep(0.55, 0.97, fogFactor);
#endif`;
function thin(m: THREE.Material) {
  m.transparent = true;
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uFrom = VIEW.uFrom; sh.uniforms.uTo = VIEW.uTo;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uFrom, uTo;').replace('#include <begin_vertex>', `#include <begin_vertex>
{ vec2 o = instanceMatrix[3].xz, d = uTo - uFrom; float L = max(length(d), 0.01), a = dot(o - uFrom, d / L), s = abs(dot(o - uFrom, vec2(-d.y, d.x) / L));
  float hide = smoothstep(-9.0, -5.0, a) * smoothstep(7.0 + max(a, 0.0) * 0.9, 4.0 + max(a, 0.0) * 0.7, s) * step(a, L); transformed *= 1.0 - hide; }`); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', MELT); };
  m.customProgramCacheKey = () => pk() + '|thin'; return m;
}

export function buildOutskirts(n: number, biome: string, color: THREE.Color, grass: THREE.Texture, dirt: THREE.Texture, sand: number[], low: boolean): THREE.Group {
  const g = new THREE.Group(), S = 300, seg = 75, mid = n / 2;
  const away = (x: number, z: number) => Math.hypot(Math.max(-x, 0, x - n), Math.max(-z, 0, z - n));
  const height = (x: number, z: number) => { const d = away(x, z), k = Math.max(0, d - 9); return OUT_Y - (d < 2.6 ? 4 : 0.05) + Math.min(1, k / 14) * (vn(x * 0.09, z * 0.09) - 0.35) * 1.5 + Math.min(1, Math.max(0, (d - 24) / 45)) ** 1.4 * (1 + 7 * vn(x * 0.022 + 5, z * 0.022 + 9)); };
  const geo = new THREE.PlaneGeometry(S, S, seg, seg).rotateX(-Math.PI / 2).translate(mid, 0, mid), p = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(p.count * 3), c = new THREE.Color(), dry = new THREE.Color(biome === 'ruins' ? 0x6a6250 : 0x7a7c40);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); p.setY(i, height(x, z)); uv.setXY(i, x / 3.5, z / 3.5);
    { const f = Math.min(1, Math.max(0, away(x, z) - 7) / 12); c.copy(color).lerp(dry, Math.max(0, vn(x * 0.07 + 3, z * 0.07) - 0.45) * 0.9 * f).multiplyScalar(0.88 + (vn(x * 0.03, z * 0.03 + 7) - 0.5) * 0.4 * f); } c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const lm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true }); lm.customProgramCacheKey = () => 'land'; // той самий рецепт кольору, що й у землі поля, — стику не видно
  lm.onBeforeCompile = sh => { sh.uniforms.tGrass = { value: grass }; sh.uniforms.tDirt = { value: dirt }; sh.uniforms.uSand = { value: new THREE.Vector3(...sand as [number, number, number]) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLW = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLW; uniform sampler2D tGrass; uniform sampler2D tDirt; uniform vec3 uSand;').replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= mix(vec3(1.0), texture2D(tGrass, vLW * 0.4).rgb * 1.9, 0.85); float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(vec3(gl), diffuseColor.rgb, 0.8);
{ float dry = smoothstep(0.4, 0.7, texture2D(tDirt, vLW * 0.017 + 0.53).r); diffuseColor.rgb *= mix(vec3(1.0), vec3(1.1, 1.03, 0.8), dry * 0.45); }
{ vec2 o = max(abs(vLW - ${mid.toFixed(1)}) - ${mid.toFixed(1)}, 0.0); diffuseColor.a = 1.0 - smoothstep(34.0, 72.0, length(o)); } // удалині розчиняється в небі`).replace('#include <fog_fragment>', MELT); };
  const land = new THREE.Mesh(geo, snowTop(lm)); land.renderOrder = -5;
  g.add(land);
  const town = biome === 'ruins'; const { m4, qt, v, s } = farTrees(g, n, biome, low, height, away);
  if (town) { // силуети зруйнованих кварталів
    const boxes: { x: number; z: number; w: number; d: number; h: number }[] = [];
    for (let i = 0; i < 70; i++) { const a = i / 70 * 6.283 + h2(i, 11) * 0.1, r = 15 + h2(i, 12) * 42, q = n / 2 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), w = 3 + h2(i, 13) * 4, hh = 2 + h2(i, 14) ** 2 * 9 * Math.min(1, r / 30 + 0.3), x = mid + Math.cos(a) * (q + r), z = mid + Math.sin(a) * (q + r);
      boxes.push({ x, z, w, d: w * (0.6 + h2(i, 15) * 0.5), h: hh }, { x: x + w * 0.3, z: z + 0.4, w: w * 0.4, d: w * 0.45, h: hh * (1.1 + h2(i, 16) * 0.35) }); }
    const bm = thin(snowTop(new THREE.MeshStandardMaterial({ roughness: 1 }), 0.8)), pb = bm.onBeforeCompile, pk = bm.customProgramCacheKey.bind(bm);
    bm.onBeforeCompile = (sh, r) => { pb.call(bm, sh, r); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; varying vec3 vBN;').replace('#include <project_vertex>', '#include <project_vertex>\nvBW = (instanceMatrix * vec4(position, 1.0)).xyz; vBN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; varying vec3 vBN;').replace('#include <color_fragment>', `#include <color_fragment>
if (abs(vBN.y) < 0.5) { vec2 w = vec2(vBW.x + vBW.z, vBW.y) / vec2(1.1, 1.25), f = fract(w); float hole = step(0.28, f.x) * step(f.x, 0.72) * step(0.25, f.y) * step(f.y, 0.75); diffuseColor.rgb *= 1.0 - 0.72 * hole; diffuseColor.rgb *= 0.75 + 0.3 * smoothstep(-1.0, 4.0, vBW.y); }`); };
    bm.customProgramCacheKey = () => pk() + '|town';
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), bm, boxes.length);
    boxes.forEach((b, i) => { im.setMatrixAt(i, m4.compose(v.set(b.x, height(b.x, b.z) - 0.4, b.z), qt.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, 0), s.set(b.w, b.h, b.d))); im.setColorAt(i, c.setHex([0x7a7468, 0x6a665e, 0x86786a, 0x5e5c58][Math.floor(i / 2) % 4])); });
    im.frustumCulled = false; im.renderOrder = -4; g.add(im);
  }
  return g;
}

/** Гаї далеких дерев навколо поля (instanced, секторами). */
function farTrees(g: THREE.Group, n: number, biome: string, low: boolean, height: (x: number, z: number) => number, away: (x: number, z: number) => number) {
  const mid = n / 2, c = new THREE.Color();
  const spots: [number, number][] = [], town = biome === 'ruins', want = low ? 260 : 620;
  for (let i = 0; spots.length < want && i < want * 8; i++) { // гаї, а не рівномірна посадка; далі — густіше
    const a = h2(i, 1) * 6.283, r = 11 + h2(i, 2) ** 0.8 * 46, q = n / 2 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = mid + Math.cos(a) * (q + r), z = mid + Math.sin(a) * (q + r);
    if (away(x, z) < 10 || vn(x * 0.075 + 20, z * 0.075) < (town ? 0.62 : 0.42 - r * 0.002)) continue; spots.push([x, z]);
  }
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), mat = thin(snowTop(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.8));
  for (const pine of [false, true]) {
    const list = spots.filter((_, i) => (h2(i, 9) < (biome === 'forest' ? 0.55 : 0.25)) === pine); if (!list.length) continue;
    const fg = farTreeGeo(pine), parts = new Map<number, [number, number][]>(); // секторами: камера відсікає невидиме
    for (const q of list) { const k = Math.floor((Math.atan2(q[1] - mid, q[0] - mid) / 6.2832 + 0.5) * 7.99); let a = parts.get(k); if (!a) parts.set(k, a = []); a.push(q); }
    for (const list of parts.values()) {
    const im = new THREE.InstancedMesh(fg, mat, list.length);
    list.forEach(([x, z], i) => { const k = 0.95 + h2(i, 4) * 0.9; im.setMatrixAt(i, m4.compose(v.set(x, height(x, z) - 0.1, z), qt.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, h2(i, 5) * 6.28), s.set(k, k * (0.9 + h2(i, 6) * 0.35), k))); im.setColorAt(i, c.setRGB(0.62 + h2(i, 7) * 0.3, 0.68 + h2(i, 8) * 0.22, 0.6 + h2(i, 3) * 0.2)); });
    im.computeBoundingSphere(); im.renderOrder = -4; g.add(im); }
  }
  return { m4, qt, v, s };
}

/** Лише кільце дерев за межею поля — для «великого» режиму, де замість околиць рівна площина на висоті y. */
export function buildFarTrees(n: number, biome: string, low: boolean, y: number): THREE.Group {
  const g = new THREE.Group(), away = (x: number, z: number) => Math.hypot(Math.max(-x, 0, x - n), Math.max(-z, 0, z - n));
  farTrees(g, n, biome, low, () => y, away);
  const m = (g.children[0] as THREE.Mesh | undefined)?.material as THREE.Material | undefined; // далечінь у серпанку, а не чіткими вирізками на небі
  if (m) { const pb = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m); m.onBeforeCompile = (sh, r) => { pb.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.35 + 0.4 * fogFactor);\n#endif'); }; m.customProgramCacheKey = () => pk() + '|haze'; }
  return g;
}
