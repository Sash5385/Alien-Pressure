import * as THREE from 'three';

/** Ветер: лёгкое покачивание растений и мощный толчок от взрывов (волна расходится от центра). */
export const WIND = {
  uTime: { value: 0 },
  uGust: { value: 1 }, // сила вітру: у дощ дерева й трава хитаються сильніше
  uBlast: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -99, 0)) },
  i: 0,
  /** Хто приминає траву: x, z, сила (бійці поруч із камерою й свіжий слід за ними). */
  uPush: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 0, 0)) },
};
export const tickWind = (t: number) => { WIND.uTime.value = t; };
export function windBlast(x: number, z: number, power: number) {
  WIND.uBlast.value[WIND.i++ % 4].set(x, z, WIND.uTime.value, power);
}

/** Качание материала. rel — висота початку координат меша над землею (матеріал спільний для багатьох рослин, рахуємо від основи кожної). ground — высота земли у основания (для деревьев и кустов: качается верх, считая по миру);
 * без неё высота берётся по локальной y вершины от -0.15 до 0.15 (трава). */
export function sway(mat: THREE.Material, o: { amp: number; h: number; ground?: number; base?: number; oh?: number; rel?: number; push?: boolean }) {
  const relMode = o.rel !== undefined, worldMode = o.ground !== undefined || relMode;
  mat.customProgramCacheKey = () => (relMode ? 'swayR' : worldMode ? 'swayW' : 'swayO') + (o.push ? 'P' : '');
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = WIND.uTime; sh.uniforms.uGust = WIND.uGust; sh.uniforms.uBlast = WIND.uBlast; if (o.push) sh.uniforms.uPush = WIND.uPush;
    sh.uniforms.uAmp = { value: o.amp }; sh.uniforms.uH = { value: worldMode ? o.h : (o.oh ?? 0.3) }; sh.uniforms.uGround = { value: relMode ? o.rel! : worldMode ? o.ground ?? 0 : (o.base ?? 0.15) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uGust; uniform vec4 uBlast[4]; uniform float uAmp, uH, uGround;' + (o.push ? ' uniform vec4 uPush[12]; varying float vFootSh;' : ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  mat4 sm = modelMatrix;
  #ifdef USE_INSTANCING
  sm = modelMatrix * instanceMatrix;
  #endif
  vec3 bw = sm[3].xyz;
  ${relMode ? 'float hh = clamp(((sm * vec4(transformed, 1.0)).y - bw.y + uGround) / uH, 0.0, 1.0);' : worldMode ? 'float hh = clamp(((sm * vec4(transformed, 1.0)).y - uGround) / uH, 0.0, 1.0);' : 'float hh = clamp((position.y + uGround) / uH, 0.0, 1.0);'}
  hh *= hh;
  float ph = bw.x * 0.7 + bw.z * 0.5;
  float w = sin(uTime * 1.3 + ph) * 0.5 + sin(uTime * 2.3 + ph * 1.7) * 0.25 + 0.35 * sin(uTime * 0.45 + bw.x * 0.12 + bw.z * 0.1);
  vec2 d2 = vec2(w + (uGust - 1.0) * (0.45 + 0.35 * sin(uTime * 0.8 + ph * 0.3)), w * 0.6 + 0.25 * sin(uTime * 1.7 + ph * 0.8)) * uAmp * uGust; // у вітер — ще й нахил за вітром
  for (int i = 0; i < 4; i++) {
    vec4 b = uBlast[i]; float age = uTime - b.z;
    if (age > 0.0 && age < 4.0) {
      vec2 dv = bw.xz - b.xy; float d = length(dv) + 0.001;
      float front = exp(-pow((d - age * 11.0) * 0.28, 2.0));
      float shake = exp(-age * 1.1) * sin(age * 15.0 + d * 0.8);
      d2 += dv / d * b.w * exp(-d * 0.12) * (front * 1.6 + shake * 0.5) * uAmp * 5.0;
    }
  }
  ${o.push ? `for (int i = 0; i < 12; i++) { vec4 p = uPush[i]; if (p.z > 0.0) { vec2 dv = bw.xz - p.xy; float d = length(dv) + 0.001; d2 += dv / d * p.z * (1.0 - smoothstep(0.15, 0.85, d)) * 0.28; } } // прим'ята трава: стебла відхиляються від ніг
  vFootSh = 0.0; for (int i = 0; i < 6; i++) { vec4 p = uPush[i]; if (p.w > 0.0) vFootSh = max(vFootSh, (1.0 - smoothstep(0.12, 0.6, length(bw.xz - p.xy))) * (1.0 - 0.6 * hh)); } // тінь від бійця на стеблах біля ніг` : ''}
  mat3 m3 = mat3(sm); float sc = max(length(m3[0]), 0.0001);
  transformed += (transpose(m3) * vec3(d2.x, 0.0, d2.y)) / (sc * sc) * hh;
}`);
  };
  mat.needsUpdate = true;
  if (o.push) { const pb = mat.onBeforeCompile; mat.onBeforeCompile = (sh, r) => { pb.call(mat, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFootSh;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.55 * vFootSh;'); }; }
  if (mat.userData.snowTop) { mat.userData.snowTop = false; snowTop(mat, mat.userData.snowK); } // sway замінює шейдер — сніг поверх наново
  if (mat.userData.fireLit) { mat.userData.fireLit = false; fireLit(mat); }
}

/** Ветер на стороне CPU (для дыма, огня, частиц): общее направление и порывы, в том же ритме, что в шейдере. */
export function windVec(t: number): { x: number; z: number } {
  const w = Math.sin(t * 1.3) * 0.5 + Math.sin(t * 2.3) * 0.25 + 0.35 * Math.sin(t * 0.45);
  return { x: 0.45 + w * 0.5, z: 0.15 + (w * 0.6 + 0.25 * Math.sin(t * 1.7)) * 0.5 };
}

/** Сніг на верхніх гранях (крони, дахи, укриття, каміння): 1 — зима. Ланцюжком поверх наявного onBeforeCompile. */
export const SNOW = { value: 0 };
export function snowTop<M extends THREE.Material>(m: M, k = 1): M {
  if (m.userData.snowTop) return m; m.userData.snowTop = true; m.userData.snowK = k;
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uSnowTop = SNOW;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnowTop;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (uSnowTop > 0.0) { float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  float sn = smoothstep(${(0.35 + (1 - k) * 0.3).toFixed(2)}, ${(0.7 + (1 - k) * 0.2).toFixed(2)}, up) * uSnowTop; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.72), sn);
#ifdef STANDARD
  metalnessFactor *= 1.0 - sn; roughnessFactor = mix(roughnessFactor, 1.0, sn); // сніг матовий і на металі
#endif
}`); };
  m.customProgramCacheKey = () => pk() + '|snow';
  return m;
}

/** Відсвіт вогню без справжніх ламп: до 8 джерел (x, y, z, сила), тепле мерехтливе світло на поверхнях поруч. */
export const FIRE = { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -99, 0, 0)) };
/** Дощ: 0..1 — поверхні темнішають і блищать, верхні грані (дахи, плечі, шолом) — найбільше. */
export const WET = { value: 0 };
/** Тіні хмар (0..1) і текстура шуму, що й на землі: тінь пливе і по будинках, деревах, бійцях. */
export const CLOUD = { value: 0 }, CLOUD_TEX: { value: THREE.Texture | null } = { value: null };
export function wetLit<M extends THREE.Material>(m: M): M {
  if (m.userData.wetLit || !(m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m; m.userData.wetLit = true;
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uWetS = WET;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWetS;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (uWetS > 0.0) { float upF = clamp(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0, 1.0);
  float wk = uWetS * (0.45 + 0.55 * upF); diffuseColor.rgb *= 1.0 - 0.16 * wk; roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.32), wk * 0.8); }`); };
  m.customProgramCacheKey = () => pk() + '|wet';
  return m;
}
export function fireLit<M extends THREE.Material>(m: M): M {
  if (m.userData.fireLit) return m; m.userData.fireLit = true; wetLit(m);
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uFire = FIRE; sh.uniforms.uFT = WIND.uTime; sh.uniforms.uCloudS = CLOUD; sh.uniforms.tCloudS = CLOUD_TEX;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFW;').replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 fw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
fw = instanceMatrix * fw;
#endif
vFW = (modelMatrix * fw).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFW; uniform vec4 uFire[8]; uniform float uFT; uniform float uCloudS; uniform sampler2D tCloudS;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uCloudS > 0.0) { vec2 cu = (vFW.xz + vec2(vFW.y * 0.6, vFW.y * 0.3)) * 0.022 + vec2(uFT * 0.0055, uFT * 0.0028); float cs = smoothstep(0.45, 0.7, texture2D(tCloudS, cu).r * 0.6 + texture2D(tCloudS, cu * 2.3 + 0.37).r * 0.5); diffuseColor.rgb *= 1.0 - 0.22 * cs * uCloudS; }
for (int i = 0; i < 8; i++) { vec4 f = uFire[i]; if (f.w <= 0.0) continue; vec3 d = vFW - f.xyz; float q = dot(d, d);
  if (q > 16.0) continue; float fl = .8 + .2 * sin(uFT * 13.0 + float(i) * 2.1) * sin(uFT * 7.3 + float(i));
  totalEmissiveRadiance += vec3(1.0, .42, .12) * (diffuseColor.rgb * .55 + .03) * f.w * fl * 2.2 / (1.0 + q * 1.1) * smoothstep(16.0, 5.0, q); }`); };
  m.customProgramCacheKey = () => pk() + '|fire';
  return m;
}

/** Кольори неба для відбиття у шибках (оновлює GameView). */
export const GLASS_SKY = { top: { value: new THREE.Color(0x5a86c0) }, hor: { value: new THREE.Color(0xb8cad8) } };
/** Шибка відбиває небо: зверху колір зеніту, внизу — горизонту, сильніше під гострим кутом. */
export function glassSky<M extends THREE.MeshStandardMaterial>(m: M): M {
  m.onBeforeCompile = sh => { sh.uniforms.uGTop = GLASS_SKY.top; sh.uniforms.uGHor = GLASS_SKY.hor;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGTop, uGHor;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 vd = normalize(vViewPosition), n = normalize(normal); n *= sign(dot(n, vd)); vec3 r = (vec4(reflect(-vd, n), 0.0) * viewMatrix).xyz; // у світі
  float fr = 0.12 + 0.88 * pow(1.0 - clamp(dot(vd, n), 0.0, 1.0), 3.0), up = clamp(r.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sk = mix(uGHor * 0.55, mix(uGHor, uGTop, smoothstep(0.5, 0.95, up)), smoothstep(0.38, 0.52, up)); // нижче горизонту — темніша земля
  totalEmissiveRadiance += sk * fr * 0.7; diffuseColor.a = mix(diffuseColor.a, 0.92, fr * 0.6); }`); };
  m.customProgramCacheKey = () => 'glass-sky'; return m;
}
