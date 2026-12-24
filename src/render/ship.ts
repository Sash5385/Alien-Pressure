/** Розбитий корабель-«крапля»: корпус під нахилом, носом у землю, тріщини світяться, уламки й опалена воронка довкола.
 *  Займає клітинки з look 'ship' (повне укриття, не руйнується). */
import * as THREE from 'three';
import { fireLit, snowTop, WIND } from './wind';

const HULL_GLSL = (sh: THREE.WebGLProgramParametersWithUniforms) => {
  sh.uniforms.uT = WIND.uTime;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSP = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSP; uniform float uT;')
    .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 hp = vec2(atan(vSP.z, vSP.x) * 3.0, vSP.y * 5.0); vec2 r = vec2(1.0, 1.732), h = r * .5; // шестикутні пластини корпусу
  vec2 a = mod(hp, r) - h, b = mod(hp - h, r) - h; vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float e = smoothstep(.38, .47, max(abs(gv.x) * .866 + abs(gv.y) * .5, abs(gv.y)));
  float soot = smoothstep(.2, -.6, vSP.y) * .55; // кіптява знизу
  diffuseColor.rgb *= (1.0 - .4 * e) * (1.0 - soot); }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
  totalEmissiveRadiance += vec3(.1, .6, .55) * fr * .35; }`);
};

export function buildShip(len: number, wid: number, quality: 'low' | 'mid' | 'high') {
  const g = new THREE.Group(), smoke: THREE.Vector3[] = [], glows: THREE.MeshStandardMaterial[] = [];
  // профіль краплі: тупий кормовий край, гострий ніс
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24, y = -0.5 + t; const r = Math.sin(Math.PI * Math.pow(t, 0.75)) * (0.55 - 0.25 * t) + 0.01; prof.push(new THREE.Vector2(r, y)); }
  const hullGeo = new THREE.LatheGeometry(prof, quality === 'low' ? 18 : 32);
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x6a7280, roughness: 0.35, metalness: 0.75 });
  hullMat.onBeforeCompile = HULL_GLSL; hullMat.customProgramCacheKey = () => 'shiphull'; fireLit(snowTop(hullMat, 0.6)); // похилий гладкий борт — сніг лише зверху
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.scale.set(wid * 0.95, len * 1.05, wid * 0.62); // лежить на боці: довга вісь — уздовж карти
  hull.rotation.set(0, 0, -Math.PI / 2 + 0.22); // ніс униз, у землю
  hull.position.y = wid * 0.12;
  hull.castShadow = hull.receiveShadow = true; g.add(hull);
  // ребро-кіль і плавники
  const finMat = new THREE.MeshStandardMaterial({ color: 0x66707e, roughness: 0.35, metalness: 0.75 });
  const fin = new THREE.Mesh(new THREE.BoxGeometry(len * 0.22, wid * 0.3, 0.06), finMat); fin.position.set(-len * 0.3, wid * 0.4, 0); fin.rotation.z = 0.5; fin.castShadow = true; g.add(fin);
  for (const sz of [-1, 1]) { const f2 = new THREE.Mesh(new THREE.BoxGeometry(len * 0.16, 0.05, wid * 0.18), finMat); f2.position.set(-len * 0.34, wid * 0.22, sz * wid * 0.3); f2.rotation.set(sz * 0.35, 0, 0.25); f2.castShadow = true; g.add(f2); }
  // світні тріщини-шви, що мерехтять
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x39ff9a, emissive: 0x39ff9a, emissiveIntensity: 2.2, roughness: 0.3 }); glows.push(glowMat);
  for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 6, 40, Math.PI * (0.7 + i * 0.15)), glowMat);
    const x = -len * 0.18 + i * len * 0.17, r = wid * (0.3 - i * 0.03); ring.scale.set(r * 0.62, r, 1); ring.position.set(x, wid * 0.22 - i * 0.05, 0); ring.rotation.set(0, Math.PI / 2, 0.2 + i * 0.4); g.add(ring); }
  // пролом у борту: темна діра з сяйвом зсередини
  const hole = new THREE.Mesh(new THREE.CircleGeometry(wid * 0.16, 16), new THREE.MeshBasicMaterial({ color: 0x0a120e }));
  hole.position.set(len * 0.02, wid * 0.32, wid * 0.33); hole.rotation.y = 0.2; hole.scale.y = 0.6; g.add(hole);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(wid * 0.1, 12), glowMat); inner.position.copy(hole.position).add(new THREE.Vector3(0, 0, -0.01)); inner.rotation.copy(hole.rotation); g.add(inner);
  smoke.push(new THREE.Vector3(len * 0.02, wid * 0.4, wid * 0.36), new THREE.Vector3(len * 0.38, 0.2, 0));
  // вал викинутої землі біля носа й уламки довкола
  const dirt = new THREE.MeshStandardMaterial({ color: 0x5a4a36, roughness: 1, flatShading: true });
  for (let i = 0; i < 9; i++) { const a = -0.9 + i * 0.22, m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + (i % 3) * 0.12, 0), dirt);
    m.position.set(len * 0.5 + Math.cos(a) * 0.5, 0.05, Math.sin(a) * wid * 0.55); m.scale.y = 0.45; m.rotation.y = i; m.castShadow = m.receiveShadow = true; g.add(m); }
  const scrap = new THREE.MeshStandardMaterial({ color: 0x5a616c, roughness: 0.4, metalness: 0.7, flatShading: true });
  for (let i = 0; i < 14; i++) { const a = i * 2.4, rr = 0.55 + (i % 4) * 0.12;
    const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.12 + (i % 3) * 0.06, 0), scrap);
    m.position.set(Math.cos(a) * len * rr * 0.75, 0.05, Math.sin(a) * wid * rr * 1.05); m.rotation.set(i, i * 2, i * 3); m.castShadow = true; g.add(m); }
  for (const q of [finMat, dirt, scrap]) fireLit(snowTop(q));
  // опалена воронка: темна пляма з м'яким краєм
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c2 = cv.getContext('2d')!;
  const grd = c2.createRadialGradient(64, 64, 8, 64, 64, 64); grd.addColorStop(0, 'rgba(20,14,10,.85)'); grd.addColorStop(0.6, 'rgba(30,22,14,.55)'); grd.addColorStop(1, 'rgba(30,22,14,0)');
  c2.fillStyle = grd; c2.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const scorch = new THREE.Mesh(new THREE.PlaneGeometry(len * 1.7, wid * 2.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  scorch.rotation.x = -Math.PI / 2; scorch.position.y = 0.03; scorch.renderOrder = 1; g.add(scorch);
  return { g, smoke, glows };
}
