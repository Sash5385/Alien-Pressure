import * as THREE from 'three';
import { mergeStatic } from './merge';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
/** Заокруглений брусок: м'якші, «пошиті» форми спорядження. */
const rbox = (w: number, h: number, d: number, k = 0.22) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * k);
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { findArm, reachArm, type ArmRig } from './ik';

/** Очі прибульців: туман їх не ховає, уночі світяться яскравіше (GameView змінює яскравість). */
export const EYE_MATS = new Set<THREE.MeshStandardMaterial>();
const eyeMat = (m: THREE.MeshStandardMaterial) => { m.fog = false; EYE_MATS.add(m); return m; };

export type ModelName = 'Soldier' | 'Enemy' | 'Hazmat';
const NAMES: ModelName[] = ['Soldier', 'Enemy']; // модель у захисному костюмі більше не потрібна: прибульці — «сірі»

interface Loaded { scene: THREE.Object3D; clips: THREE.AnimationClip[]; height: number }
const cache = new Map<ModelName, Loaded>();
export { weaponIcon, gunForWeapon, rawGun as gunModel } from './guns';
import { applyHold, makeHold, type Hold, type HoldPose } from './hold';
import { buildGun, gunForWeapon, loadGunFile, type Att as GunAtt } from './guns';
import { ARMORS, isAlienWeapon } from '../game/weapons';
import { alienGunOf } from './alienGuns';
import { catOf } from '../game/catalog';
import { HELMETS } from '../game/gear';
import { uniformOf } from '../game/uniform';
import { fireLit, snowTop, wetLit, WIND } from './wind';
export type Att = GunAtt;
const loadGuns = loadGunFile;

/** Грузит glTF из public/models/. Не найденные файлы просто пропускаются — сцена использует примитивы. */
/** Завантажити модель під назвою вже відомого типу (для перегляду нових прибульців). */
export async function loadModelAs(name: ModelName, url: string): Promise<boolean> {
  try {
    const g = await new GLTFLoader().loadAsync(url);
    const box = new THREE.Box3().setFromObject(g.scene);
    cache.set(name, { scene: g.scene, clips: g.animations, height: Math.max(0.1, box.max.y - box.min.y) });
    return true;
  } catch { return false; }
}
export async function loadModels(covers = true): Promise<void> {
  const loader = new GLTFLoader();
  await Promise.all([loadGuns(), covers ? loadCovers() : Promise.resolve(), ...NAMES.map(async n => {
    if (cache.has(n)) return;
    try {
      const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/Character_${n}.glb`);
      const box = new THREE.Box3().setFromObject(g.scene);
      cache.set(n, { scene: g.scene, clips: g.animations, height: Math.max(0.1, box.max.y - box.min.y) });
    } catch { /* нет модели — запасной примитив */ }
  })]);
}

const COVER_FILES = { half: ['Crate'], full: ['Container_Small'] } as const;
const coverCache = new Map<string, THREE.Object3D>();

async function loadCovers() {
  const loader = new FBXLoader();
  const names = [...COVER_FILES.half, ...COVER_FILES.full];
  await Promise.all(names.map(async n => {
    try { const o = await loader.loadAsync(`${import.meta.env.BASE_URL}models/cover/${n}.fbx`); weather(o, n === 'Crate' ? 0 : 1); coverCache.set(n, o); } catch { /* примитив */ }
  }));
}

/** Потертості укриттів: іржа й патьоки, бруд знизу, вм'ятини, стерта фарба; контейнери різних кольорів, ящики з маркуванням.
 *  Висота в межах моделі (aH 0..1) запікається в геометрію; варіація — від позиції екземпляра, тож працює і в InstancedMesh. */
function weather(root: THREE.Object3D, kind: 0 | 1) {
  root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(root), v = new THREE.Vector3(), h = Math.max(bb.max.y - bb.min.y, 1e-4);
  const mats = new Map<string, THREE.Material>();
  root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return;
    const p = m.geometry.attributes.position, a = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); a[i] = (v.y - bb.min.y) / h; }
    m.geometry.setAttribute('aH', new THREE.BufferAttribute(a, 1));
    const fix = (x: THREE.Material) => { let r = mats.get(x.uuid); if (r) return r; // глянцевий Phong із FBX → матовий фарбований метал / дерево
      const body = kind === 1 && /blue/i.test(x.name) ? 1 : 0, src = x as THREE.MeshPhongMaterial;
      r = new THREE.MeshStandardMaterial({ color: src.color ?? 0x888888, roughness: kind === 1 ? 0.62 : 0.88, metalness: kind === 1 ? 0.35 : 0, name: x.name }); mats.set(x.uuid, r);
      r.customProgramCacheKey = () => 'weather' + kind + body;
      r.onBeforeCompile = sh => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aH; varying float vH; varying vec3 vWP; varying float vSeed;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
vH = aH; vec4 wq = vec4(transformed, 1.0); vec3 org = vec3(0.0);
#ifdef USE_INSTANCING
wq = instanceMatrix * wq; org = instanceMatrix[3].xyz;
#endif
wq = modelMatrix * wq; org = (modelMatrix * vec4(org, 1.0)).xyz; vWP = wq.xyz; vSeed = fract(sin(dot(floor(org.xz), vec2(12.9898, 78.233))) * 43758.5453);`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vH; varying vec3 vWP; varying float vSeed;
float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
float wf(vec2 p) { return wn(p) * .55 + wn(p * 2.3) * .3 + wn(p * 5.1) * .15; }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 c = diffuseColor.rgb; float along = vWP.x + vWP.z;
  ${kind === 1 ? `if (${body}.0 > .5) { // фарбована частина контейнера: колір за екземпляром
    float l = 1.0;
    vec3 pal = (vSeed < .3 ? vec3(.16, .26, .55) : vSeed < .5 ? vec3(.55, .16, .12) : vSeed < .7 ? vec3(.2, .4, .22) : vSeed < .85 ? vec3(.75, .42, .1) : vec3(.6, .6, .58)) * .8;
    c = pal * l;
    float band = step(.7, vH) * step(vH, .76) * step(.55, wf(vec2(along * 3.0, vH * 10.0) + vSeed * 9.0)); // світла смуга маркування, облізла
    c = mix(c, vec3(.85, .82, .72), band * .8); }` : `float st = step(.38, vH) * step(vH, .62) * step(.4, fract(along * .9 + vSeed)) * step(fract(along * .9 + vSeed), .7); // штамп на ящику
    c = mix(c, c * .35, st * step(.45, wf(vec2(along * 14.0, vH * 30.0))) * .85);`}
  float rust = smoothstep(.64, .84, wf(vWP.xz * 2.2 + vH * 1.5 + vSeed * 7.0)); // плями іржі / гнилі
  float streak = smoothstep(.55, .9, wn(vec2(along * 9.0 + vSeed * 13.0, vH * 1.2))) * smoothstep(.95, .4, vH) * ${kind === 1 ? '.5' : '.3'}; // патьоки донизу
  c = mix(c, ${kind === 1 ? 'vec3(.36, .18, .08)' : 'vec3(.22, .17, .11)'}, max(rust, streak) * .6);
  c *= mix(.62, 1.0, smoothstep(.0, .22, vH + wn(vWP.xz * 6.0) * .08)); // бруд і пил знизу
  c *= .9 + .2 * wn(vWP.xz * 11.0 + vH * 9.0); // нерівна фарба
  diffuseColor.rgb = c; }`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float e = .02; vec2 q = vec2(vWP.x + vWP.z, vH * 2.0) * 3.0 + vSeed * 5.0; // вм'ятини
  float d0 = wn(q), dx = wn(q + vec2(e, 0)) - d0, dy = wn(q + vec2(0, e)) - d0;
  normal = normalize(normal + vec3(dx, dy, 0.0) * ${kind === 1 ? '6.0' : '3.0'}); }`);
      }; return fireLit(snowTop(r)); };
    m.material = Array.isArray(m.material) ? m.material.map(fix) : fix(m.material);
  });
}

/** Модель укрытия по виду (ящик/контейнер), вписанная в клетку; null — нет файла (рисуется примитив). */
export function spawnCover(kind: 'crate' | 'container', variant: number): THREE.Object3D | null {
  const names = kind === 'crate' ? COVER_FILES.half : COVER_FILES.full;
  const list = names.filter(n => coverCache.has(n));
  if (!list.length) return null;
  const src = coverCache.get(list[variant % list.length])!;
  const inner = clone(src);
  inner.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
  });
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const k = 0.95 / Math.max(size.x, size.z, 0.001);
  const targetH = kind === 'crate' ? 0.7 : 1.5;
  const ky = Math.min(1.8, Math.max(0.6, targetH / Math.max(size.y * k, 0.001))) * k;
  inner.scale.set(k, ky, k);
  const b2 = new THREE.Box3().setFromObject(inner);
  const c = b2.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -b2.min.y, -c.z);
  const g = new THREE.Group();
  g.add(inner);
  return g;
}

export interface Spawned { obj: THREE.Group; inner: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Map<string, THREE.AnimationAction>; arms: THREE.Object3D[]; mod: THREE.Object3D[]; modBase?: THREE.Quaternion[]; neck?: THREE.Object3D; torso?: THREE.Object3D; look: number; body: number; rigL?: ArmRig; rigR?: ArmRig; hold?: Hold; pose: HoldPose; aims?: boolean; ags?: { hl: THREE.Object3D; hr: THREE.Object3D }; baseScale: number; armed: boolean }

const LEGS = /^(Hips|Body|UpperLeg|LowerLeg|Foot|Root|PoleTarget)/;
const DUCK_T = 0.4; // кадр клипа Duck с согнутыми ногами
const nodeOf = (t: THREE.KeyframeTrack) => t.name.slice(0, t.name.lastIndexOf('.'));
/** Один кадр клипа (в момент time) как статичные треки. */
function frozen(clip: THREE.AnimationClip, time: number, keep: (node: string) => boolean): THREE.KeyframeTrack[] {
  return clip.tracks.filter(t => keep(nodeOf(t))).map(t => {
    const v = Array.from((t as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant().evaluate(time));
    return new (t.constructor as new (n: string, ti: ArrayLike<number>, v: ArrayLike<number>) => THREE.KeyframeTrack)(t.name, [0], v);
  });
}
/** Позы «оружие вперёд»: стоя (Idle), на колене (Kneel, KneelShoot с ногами из Duck). */
function aimClips(clips: THREE.AnimationClip[]): THREE.AnimationClip[] {
  const shoot = clips.find(c => c.name === 'Idle_Shoot'), duck = clips.find(c => c.name === 'Duck');
  if (!shoot) return [];
  const out = [new THREE.AnimationClip('IdleAim', 1, frozen(shoot, 0, () => true))];
  if (duck) {
    const legs = frozen(duck, DUCK_T, n => LEGS.test(n));
    out.push(new THREE.AnimationClip('Kneel', 1, [...frozen(shoot, 0, n => !LEGS.test(n)), ...legs]));
    out.push(new THREE.AnimationClip('KneelShoot', shoot.duration, [...shoot.tracks.filter(t => !LEGS.test(nodeOf(t))), ...legs]));
  }
  return out;
}

/** Клонирует модель, подгоняет высоту (в клетках) и красит (tint — смешивается с исходным цветом). */
// Все оружия лежат в модели узлами в руке; показываем только выбранное (пустая строка — без оружия)
const WEAPON_NODES = ['AK', 'GrenadeLauncher', 'Knife_1', 'Knife_2', 'Pistol', 'Revolver', 'Revolver_Small', 'RocketLauncher', 'ShortCannon', 'Shotgun', 'Shovel', 'SMG', 'Sniper', 'Sniper_2'];

/** Пятнистый камуфляж: пятна по координатам вершины в позе привязки, поэтому не «плывут» при анимации. */
const NOISE_GLSL = `
float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
/* камуфляж із базового кольору: плями темнішого, бурого й світлішого відтінку; дрібне плетіння тканини */
vec3 fabric(vec3 base, vec3 p, float camo, float sc){
  vec3 q=p*sc;
  float ca=vn(q*3.2)*.7+vn(q*7.1)*.3, cb=vn(q*3.6+vec3(7.3,1.1,4.2))*.75+vn(q*9.+3.)*.25;
  vec3 c=base;
  c=mix(c, base*.62, smoothstep(.36,.31,ca));
  c=mix(c, mix(base, vec3(.36,.28,.17), .55)*.85, smoothstep(.6,.65,cb));
  c=mix(c, min(base*1.28+.02, vec3(1.)), smoothstep(.64,.69,ca));
  c=mix(c, base*.42, smoothstep(.22,.18,ca));
  c=mix(base, c, camo);
  float w=.955+.045*sin(q.x*260.+q.z*260.)*sin(q.y*260.); // плетіння
  return c*w;
}`;
/** Шкіра «сірих»: вологий блиск, темні прожилки й світні цятки, що повільно пульсують. Діє лише на світло-сірі (шкіряні) ділянки —
 *  костюм і очі не чіпає, тож годиться й для злитих деталей голови. */
/** Тактичні рукавиці на «рукавицях» базової моделі: вершини, що прив’язані до кісток пальців, фарбуються в колір рукавиці;
 *  на межі з передпліччям — манжета, на тильному боці — темніші накладки на кісточках, між пальцями — шви. */
function gloves(mesh: THREE.SkinnedMesh, mat: THREE.MeshStandardMaterial, col: number, fingerless = false) {
  const g = mesh.geometry;
  if (!g.getAttribute('aGlove')) {
    const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), bones = mesh.skeleton.bones;
    const fin = new Set(bones.map((b, i) => /^(Pinky|Middle|Index|Thumb)/.test(b.name) ? i : -1).filter(i => i >= 0));
    const tip = new Set(bones.map((b, i) => /^(Pinky|Middle|Index)[23]/.test(b.name) ? i : -1).filter(i => i >= 0));
    const a = new Float32Array(si.count * 2);
    for (let v = 0; v < si.count; v++) for (let k = 0; k < 4; k++) { const bi = si.getComponent(v, k), w = sw.getComponent(v, k); if (fin.has(bi)) a[v * 2] += w; if (tip.has(bi)) a[v * 2 + 1] += w; }
    g.setAttribute('aGlove', new THREE.BufferAttribute(a, 2));
  }
  const gc = new THREE.Color(col);
  mat.customProgramCacheKey = () => 'glove';
  mat.onBeforeCompile = sh => { sh.uniforms.uGlove = { value: gc }; sh.uniforms.uFl = { value: fingerless ? 1 : 0 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGlove; varying vec2 vGl; varying vec3 vGP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = aGlove; vGP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlove; uniform float uFl; varying vec2 vGl; varying vec3 vGP;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float gl = smoothstep(.3, .55, vGl.x) * (1. - uFl * smoothstep(.35, .6, vGl.y)), cuff = smoothstep(.3, .42, vGl.x) * (1. - smoothstep(.5, .62, vGl.x));
  float seam = smoothstep(.42, .5, vGl.y) * (1. - smoothstep(.5, .58, vGl.y)); // шов там, де пальці відходять від долоні
  vec3 gcol = uGlove * (1. - .35 * seam) * (.92 + .08 * sin(vGP.x * 160.) * sin(vGP.y * 160.));
  gcol = mix(gcol, uGlove * .55, smoothstep(.85, .95, vGl.y) * .6); // темніші кінчики пальців
  diffuseColor.rgb = mix(diffuseColor.rgb, gcol, gl);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.08, .085, .08), cuff * .85); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .88, smoothstep(.3, .55, vGl.x));'); };
}

/** Моргання: чорні вершини очей у злитій геометрії шолома (|x| 0.17–0.45, y 2.95–3.22, спереду) по сигналу стискаються до лінії.
 *  inner.userData.blink.value: 0 — розплющені, 1 — заплющені. */
function blinkEyes(inner: THREE.Object3D) {
  let hm: THREE.Mesh | undefined;
  inner.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.parent?.name.startsWith('Head') && m.geometry.attributes.color && !m.userData.gearMerged && !hm) hm = m; });
  if (!hm) return;
  const g = hm.geometry, P = g.attributes.position, C = g.attributes.color, e = new Float32Array(P.count); let n = 0;
  for (let i = 0; i < P.count; i++) { const x = Math.abs(P.getX(i)), y = P.getY(i); if (C.getX(i) + C.getY(i) + C.getZ(i) < 0.1 && x > 0.17 && x < 0.45 && y > 2.95 && y < 3.22 && P.getZ(i) > 0.4) { e[i] = 1; n++; } }
  if (!n) return;
  g.setAttribute('aEye', new THREE.BufferAttribute(e, 1));
  const u = { value: 0 }, mat = (hm.material as THREE.Material).clone(), prev = mat.onBeforeCompile.bind(mat), pk = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => pk + '|blink';
  mat.onBeforeCompile = (sh, r) => { prev(sh, r); sh.uniforms.uBlink = u;
    sh.uniforms.uRainW = WEATHER_FX.rain; sh.uniforms.uSnowW = WEATHER_FX.snow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEye; uniform float uBlink; varying vec3 vHP;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y = mix(transformed.y, 3.1, aEye * uBlink * .88); vHP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRainW; uniform float uSnowW; varying vec3 vHP;\nfloat hh(vec3 p){return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5);}')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 fnV = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), upV = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float top = smoothstep(.45, .75, dot(fnV, upV));
  if (uSnowW > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .89, .93), top * uSnowW * (.55 + .45 * hh(vHP * 9.0)) * .9); // сніг на шоломі
  if (uRainW > 0.0) diffuseColor.rgb *= 1. - .18 * uRainW; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .3, uRainW * .7);'); };
  hm.material = mat; inner.userData.blink = u;
}

export function alienSkin(mat: THREE.MeshStandardMaterial) {
  if (mat.userData.askin) return; mat.userData.askin = true; // матеріал буває спільним для кількох деталей
  const prev = mat.onBeforeCompile, pk = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, rr) => { prev.call(mat, sh, rr); sh.uniforms.uAT = WIND.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAS = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAS; uniform float uAT; float ash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}\nfloat avn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(ash(i),ash(i+vec3(1,0,0)),f.x),mix(ash(i+vec3(0,1,0)),ash(i+vec3(1,1,0)),f.x),f.y),mix(mix(ash(i+vec3(0,0,1)),ash(i+vec3(1,0,1)),f.x),mix(ash(i+vec3(0,1,1)),ash(i+vec3(1,1,1)),f.x),f.y),f.z);}\nfloat aSkin;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  aSkin = smoothstep(.28, .42, mx) * (1. - smoothstep(.08, .18, mx - mn)); // світло-сіре й ненасичене — шкіра
  float vein = 1. - smoothstep(.0, .035, abs(avn(vAS * 7.) - .5)); // тонкі прожилки
  float mott = avn(vAS * 2.5) * .5 + avn(vAS * 13.) * .5; // плямистість
  diffuseColor.rgb = mix(c, c * (.88 + .24 * mott) * vec3(.93, 1.03, 1.0) * mix(vec3(1.), vec3(.38, .3, .42), vein * .75), aSkin); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .42, aSkin);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float sp = smoothstep(.86, .93, avn(vAS * 19. + 4.)) * aSkin * (.55 + .45 * sin(uAT * 1.8 + vAS.y * 6.));
  totalEmissiveRadiance += vec3(.25, .95, .75) * sp * .8; }`);
  };
  mat.customProgramCacheKey = () => pk + '|askin';
}

/** Форма бійця: камуфляж із кольору однострою (міняється з вибором форми в таборі). */
export function camo(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'camo5';
  const wound = mat.userData.wound = { value: 0 }; // 0..1 — наскільки поранений: плями крові й подерта тканина
  const dirt = mat.userData.dirt = { value: new THREE.Vector3() }; // бруд за місію: x — коліна (з колiна), y — живіт і груди (лежачи), z — гомілки (ходьба)
  mat.onBeforeCompile = sh => { sh.uniforms.uWound = wound; sh.uniforms.uDirt = dirt; sh.uniforms.uRainW = WEATHER_FX.rain; sh.uniforms.uSnowW = WEATHER_FX.snow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCP; uniform float uWound; uniform vec3 uDirt; uniform float uRainW; uniform float uSnowW;' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb=fabric(diffuseColor.rgb, vCP, 1., 2.2);
if (uDirt.x + uDirt.y + uDirt.z > 0.0) { float fr = smoothstep(-.02, .08, vCP.z), nz = vn(vCP * 5.0 + 1.3) * .65 + vn(vCP * 17.0) * .35;
  float knee = (1. - smoothstep(.07, .16, abs(vCP.y - .47))) * fr * uDirt.x, belly = smoothstep(.55, .7, vCP.y) * (1. - smoothstep(1.45, 1.6, vCP.y)) * fr * uDirt.y, shin = (1. - smoothstep(.28, .42, vCP.y)) * uDirt.z;
  float mud = (1. - smoothstep(.5, .62, nz)) * clamp(max(max(knee, belly), shin) * 1.6, 0., 1.);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21, .165, .1) * (.8 + .4 * vn(vCP * 30.0)), mud * .95); }
if (uWound > 0.0) { float b = vn(vCP * 4.5 + 3.7) * .65 + vn(vCP * 11.0) * .35, th = .74 - uWound * .26;
  float blood = smoothstep(th, th + .05, b), rip = smoothstep(th + .1, th + .13, vn(vCP * 11.0 + 9.1)) * step(.4, uWound);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.28, .03, .03) * (.7 + .3 * vn(vCP * 20.0)), blood * .85);
  diffuseColor.rgb *= 1.0 - rip * .55; }
{ vec3 fnV = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), upV = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float top = smoothstep(.5, .8, dot(fnV, upV)); // верх поверхні
  if (uRainW > 0.0) diffuseColor.rgb *= 1. - .3 * uRainW;
  if (uSnowW > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .89, .93), top * uSnowW * smoothstep(.35, .55, vn(vCP * 12.0)) * .9); }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .4, uRainW * .8);');
  };
}
/** Злите спорядження: атрибут aFab — 1 камуфльована тканина, .5 гладка тканина, 0 тверде (пластини, метал). */
/** Зимовий режим (місія в сніг): форма — «Сніг», чохли й ремені спорядження — білі/світло-сірі. */
export const WINTER = { value: 0 };
/** Погода на бійцях: rain — мокра темна тканина з полиском, snow — сніг на верхніх поверхнях (шолом, плечі, рюкзак). */
export const WEATHER_FX = { rain: { value: 0 }, snow: { value: 0 } };
export const setWinter = (on: boolean) => { WINTER.value = on ? 1 : 0; };
function fabricMat(m: THREE.MeshStandardMaterial) {
  m.customProgramCacheKey = () => 'fab2' + (m.flatShading ? 'f' : 's');
  const dirt = m.userData.dirt = { value: new THREE.Vector3() }, base = m.userData.dirtBase = { value: 0 }; // бруд на спорядженні: ті самі x/y/z, що й на формі; base — висота ніг бійця у світі
  m.onBeforeCompile = sh => { sh.uniforms.uWinter = WINTER; sh.uniforms.uDirt = dirt; sh.uniforms.uDBase = base; sh.uniforms.uRainW = WEATHER_FX.rain; sh.uniforms.uSnowW = WEATHER_FX.snow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFab;\nvarying float vFab;\nvarying vec3 vFP;\nvarying float vWY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFab = aFab; vFP = position;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFab;\nvarying vec3 vFP;\nvarying float vWY;\nuniform float uWinter; uniform vec3 uDirt; uniform float uDBase; uniform float uRainW; uniform float uSnowW;' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (uWinter > 0.0 && vFab > .2 && vFab < 1.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74, .77, .8) * (vFab > .75 ? 1.0 : .7), uWinter * (vFab > .75 ? .9 : .6)); // зимові чохли
if (vFab > 1.5) { // хітиново-металевий панцир прибульців: шестикутні пластини з темними швами
  vec2 hp = vFP.xy * 14.0 + vec2(vFP.z * 9.0, 0.0); vec2 r = vec2(1.0, 1.732); vec2 h = r * .5;
  vec2 a = mod(hp, r) - h, b = mod(hp - h, r) - h; vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float edge = smoothstep(.36, .46, max(abs(gv.x) * .866 + abs(gv.y) * .5, abs(gv.y)));
  diffuseColor.rgb *= (1.0 - .45 * edge) * (.92 + .16 * vn(vFP * 9.0));
} else if (vFab > .2) diffuseColor.rgb = fabric(diffuseColor.rgb, vFP, step(.75, vFab), 1.6);
if (vFab < 1.5 && uDirt.x + uDirt.y + uDirt.z > 0.0) { float h = vWY - uDBase; // бруд знизу вгору: гомілки, коліна, живіт (лежачи — усе низько)
  float amt = max(max(uDirt.z * (1. - smoothstep(.12, .22, h)), uDirt.x * (1. - smoothstep(.25, .4, h))), uDirt.y * .7 * (1. - smoothstep(.3, .45, h)));
  float nz = vn(vFP * 9.0 + 2.1) * .65 + vn(vFP * 23.0) * .35, mud = (1. - smoothstep(.5, .62, nz)) * clamp(amt * 1.5, 0., 1.) * (vFab > .2 ? 1. : .6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21, .165, .1) * (.8 + .4 * vn(vFP * 40.0)), mud * .9); }
if (vFab < 1.5)
{ vec3 fnV = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), upV = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float top = smoothstep(.5, .8, dot(fnV, upV)); // верх поверхні
  if (uRainW > 0.0) diffuseColor.rgb *= 1. - .3 * uRainW;
  if (uSnowW > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .89, .93), top * uSnowW * smoothstep(.35, .55, vn(vFP * 12.0)) * .9); }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .4, uRainW * .8);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vFab > 1.5) { float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5); // переливи по краях: бірюза → фіолет
  totalEmissiveRadiance += mix(vec3(.05, .55, .6), vec3(.5, .15, .7), .5 + .5 * sin(vFP.y * 7.0 + fr * 4.0)) * fr * .55; }`);
  };
  return m;
}

/** Снаряжение: разгрузка с магазинами и гранатами на груди, сапёрная лопатка на бедре. Крепится к костям. */
function addGear(inner: THREE.Object3D, mixer: THREE.AnimationMixer, aim?: THREE.AnimationAction, armor = 'none') {
  if (aim) { aim.play(); mixer.update(0); }
  const bone = (n: string) => inner.getObjectByName(n);
  const torso = bone('Torso'), hips = bone('Hips');
  if (!torso || !hips) return;
  const mat = (c: number, r = 0.9, fab?: number) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: false }); if (fab !== undefined) m.userData.fab = fab; return m; };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, host: THREE.Object3D) => {
    const o = new THREE.Mesh(rbox(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; inner.add(o); return { o, host };
  };
  const items: { o: THREE.Object3D; host: THREE.Object3D }[] = [];
  const vest = mat(0x4a5538, 0.9, 1), pouch = mat(0x343b28, 0.9, 1), flap = mat(0x3e4630, 0.9, 1), tip = mat(0xb0a27a, 0.6, 0), grn = mat(0x2f4a23, 0.6), met = mat(0x55595d, 0.5), wood = mat(0x6b4a2a, 0.8), web = mat(0x1e2218, 0.95, 0.5), buckle = mat(0x15171a, 0.5, 0);
  const look0 = ARMORS[armor]?.look ?? 'none', plated = ['vest', 'carrier', 'plate', 'heavy', 'exo', 'sapper', 'riot'].includes(look0);
  items.push(box(0.62, 0.4, 0.42, vest, 0, 0.97, 0.0, torso));
  for (const x of [-0.17, 0.17]) items.push(box(0.12, 0.05, 0.46, web, x, 1.18, 0.0, torso)); // плечові ремені
  items.push(box(0.66, 0.07, 0.45, web, 0, 0.79, 0.0, torso), box(0.09, 0.06, 0.03, buckle, 0, 0.79, 0.235, torso)); // пояс із пряжкою
  const fz = plated ? 0.31 : 0.215; // смуги для кріплення (MOLLE) на зовнішньому шарі
  for (const y of [0.93, 1.0, 1.07]) items.push(box(0.44, 0.016, 0.012, web, 0, y + (plated ? 0.04 : 0), fz, torso));
  for (const x of [-0.2, 0, 0.2]) { // подсумки с магазинами: клапан, кінчик магазину, липучка
    items.push(box(0.15, 0.22, 0.1, pouch, x, 0.88, 0.25 + (plated ? 0.06 : 0), torso));
    items.push(box(0.16, 0.06, 0.11, flap, x, 0.975, 0.25 + (plated ? 0.06 : 0), torso));
    items.push(box(0.1, 0.04, 0.07, tip, x, 1.015, 0.24 + (plated ? 0.06 : 0), torso));
  }
  for (const x of [-0.24, 0.24]) { // гранаты
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), grn); g.scale.set(1, 1.25, 1); g.position.set(x, 1.1, 0.23); g.castShadow = true; inner.add(g); items.push({ o: g, host: torso });
    items.push(box(0.03, 0.05, 0.03, met, x, 1.25, 0.24, torso));
  }
  // броня: бронежилет — накладка на грудь, пластины — ещё наплечники и поясница, экзоскелет — каркас на ногах
  const plate = mat(armor === 'exo' ? 0x5b6470 : 0x363b33, 0.65, 0), steel = mat(0x7d8794, 0.4, 0), cover = mat(0x4a5538, 0.9, 1);
  const look = ARMORS[armor]?.look ?? 'none', platey = ['vest', 'carrier', 'plate', 'heavy', 'exo', 'sapper', 'riot'].includes(look);
  if (platey) { // плити в тканинному чохлі (камуфляж) для жилетів, гола сталь — для важких
    const pm = ['vest', 'carrier'].includes(look) ? cover : plate;
    items.push(box(0.5, 0.38, 0.07, pm, 0, 1.02, 0.27, torso));
    items.push(box(0.5, 0.3, 0.07, pm, 0, 1.0, -0.27, torso));
    for (const sx of [-1, 1]) items.push(box(0.05, 0.2, 0.42, web, sx * 0.3, 0.98, 0, torso)); // бічні стяжки
    if (look !== 'vest') items.push(box(0.2, 0.06, 0.05, mat(0x9aa18a, 0.8, 0.5), 0.12, 1.15, 0.31, torso)); // нашивка-ідентифікатор
  }
  if (look === 'jacket') items.push(box(0.64, 0.14, 0.44, mat(0x3a4630, 0.9), 0, 1.22, 0, torso), box(0.4, 0.08, 0.3, mat(0x2d3626, 0.9), 0, 1.3, 0, torso)); // куртка: плечи и воротник
  if (look === 'carrier') for (const x of [-0.18, 0.18]) items.push(box(0.14, 0.2, 0.08, pouch, x, 0.78, 0.27, torso)); // подсумки на поясе плитоноски
  if (look === 'ghillie') { const gh = [0x4a5a2a, 0x6a5a32, 0x3a4a22]; for (let i = 0; i < 18; i++) items.push(box(0.04, 0.22, 0.04, mat(gh[i % 3], 0.95), -0.3 + (i % 6) * 0.12, 1.02 - Math.floor(i / 6) * 0.14, 0.2 + ((i * 7) % 5) * 0.02 - 0.26, torso)); }
  if (look === 'heavy' || look === 'sapper' || look === 'riot') { // тяжёлые: шея, бёдра, плечи
    items.push(box(0.34, 0.14, 0.3, plate, 0, 1.34, 0, torso));
    for (const x of [-0.2, 0.2]) items.push(box(0.2, 0.34, 0.14, plate, x, 0.45, 0.12, hips));
    if (look === 'sapper') { for (const x of [-0.42, 0.42]) items.push(box(0.2, 0.5, 0.26, plate, x, 1.02, 0, torso)); items.push(box(0.56, 0.2, 0.12, mat(0xb0602a, 0.7), 0, 1.1, 0.3, torso)); }
    if (look === 'riot') { items.push(box(0.56, 0.22, 0.12, plate, 0, 0.62, 0.28, hips)); for (const x of [-0.19, 0.19]) items.push(box(0.16, 0.3, 0.14, plate, x, 0.18, 0.12, hips)); }
  }
  if (['plate', 'exo', 'heavy', 'sapper', 'riot'].includes(look)) {
    for (const x of [-0.36, 0.36]) items.push(box(0.2, 0.12, 0.3, plate, x, 1.28, 0, torso));
    items.push(box(0.56, 0.14, 0.4, plate, 0, 0.72, 0, hips));
  }
  if (look === 'exo') {
    for (const x of [-0.19, 0.19]) { items.push(box(0.1, 0.5, 0.1, steel, x, 0.45, 0.14, hips)); items.push(box(0.18, 0.12, 0.14, plate, x, 0.2, 0.12, hips)); }
  }
  // лопатка на левом бедре: черенок и штык
  items.push(box(0.05, 0.5, 0.05, wood, 0.37, 0.7, -0.02, hips));
  items.push(box(0.17, 0.2, 0.025, met, 0.37, 0.4, -0.02, hips));
  inner.updateMatrixWorld(true);
  for (const it of items) it.host.attach(it.o);
  mergeOnBones(items);
  if (aim) aim.stop();
}


export interface Who { id: number; cls?: string; kind?: string; weapon?: string; helmet?: string; gear?: string[]; sec?: string; grenades?: number; mags?: number }
const TONES = [0xf0c4a2, 0xd8a47e, 0xa8714e, 0x7a4e34, 0xe6b48e]; // природні відтінки шкіри (замість помаранчевої базової)
/** Детали внешности и экипировки: лицо, шлем, знаки класса; у пришельцев — светящиеся глаза, шипы, пластины. Позиции в системе модели, привязка к костям. */

/** Одна спільна матеріал-«фарба» для злитого спорядження: колір у вершинах. */
const MERGED_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.08, flatShading: true });
/** Злити дрібні деталі на кожній кістці в один меш: десятки викликів відмальовки → один на кістку. Світні й прозорі лишаються окремо. */
/** Плащ: сітка, що звисає від плечей; низ майорить назад хвилею, у вітер сильніше. Окремий меш (у шейдері), решта спорядження злита. */
function capeOf(w: number, h: number, color: number): [THREE.BufferGeometry, THREE.MeshStandardMaterial] {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'cape';
  m.onBeforeCompile = sh => { sh.uniforms.uT = WIND.uTime; sh.uniforms.uG = WIND.uGust; sh.uniforms.uCH = { value: h };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform float uT, uG, uCH;
float capeZ(vec2 p) { float k = clamp(.5 - p.y / uCH, 0.0, 1.0), ph = modelMatrix[3].x * 1.7 + modelMatrix[3].z * 1.3; // k: 0 — плечі, 1 — низ; зсув лише назад, щоб не різати тіло
  return -k * k * uG * (.13 + .07 * sin(uT * 2.6 + p.y * 7.0 + ph) + .035 * sin(uT * 4.1 + p.x * 9.0 + ph)) - .018 * k * (1.0 + sin(p.x * 26.0)); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
{ float e = .01, z0 = capeZ(position.xy); objectNormal = normalize(vec3(z0 - capeZ(position.xy + vec2(e, 0.0)), z0 - capeZ(position.xy + vec2(0.0, e)), e)); }`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += capeZ(position.xy); transformed.x *= 1.0 + .16 * clamp(.5 - position.y / uCH, 0.0, 1.0);'); };
  return [new THREE.PlaneGeometry(w, h, 12, 12), m];
}
function mergeOnBones(items: { o: THREE.Object3D; host: THREE.Object3D }[]) {
  const byHost = new Map<THREE.Object3D, THREE.Mesh[]>();
  for (const { o, host } of items) {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || m.userData.keep || Array.isArray(m.material) || !mat?.color || mat.transparent || (mat.emissiveIntensity > 0 && mat.emissive && mat.emissive.getHex() !== 0) || m.children.length) continue;
    let a = byHost.get(host); if (!a) byHost.set(host, a = []); a.push(m);
  }
  const mat = fabricMat(MERGED_MAT.clone()); // своя копія на персонажа: GameView міняє матеріали юніта (світіння прибульців)
  const smooth = MERGED_MAT.clone(); smooth.flatShading = false; fabricMat(smooth); // гладкі деталі (голова «сірого») — окремо, щоб не стали гранчастими
  for (const [host, all] of byHost) for (const flat of [true, false]) {
    const list = all.filter(m => !!(m.material as THREE.MeshStandardMaterial).flatShading === flat);
    if (list.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of list) {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      const c = (m.material as THREE.MeshStandardMaterial).color, n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mt = m.material as THREE.MeshStandardMaterial, fab = mt.userData.fab ?? (mt.roughness >= 0.85 ? 0.5 : 0); // груба поверхня = тканина
      g.setAttribute('aFab', new THREE.BufferAttribute(new Float32Array(n).fill(fab), 1));
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false); geos.forEach(g => g.dispose());
    if (!merged) continue;
    for (const m of list) { host.remove(m); m.geometry.dispose(); }
    const mm = new THREE.Mesh(merged, flat ? mat : smooth); mm.castShadow = true; mm.userData.gearMerged = true; host.add(mm);
  }
}

function dressCharacter(inner: THREE.Object3D, mixer: THREE.AnimationMixer, pose: THREE.AnimationAction | undefined, name: ModelName, who: Who) {
  if (pose) { pose.play(); mixer.update(0); }
  inner.updateMatrixWorld(true);
  const bone = (n: string) => inner.getObjectByName(n);
  const head = bone('Head'), torso = bone('Torso'), hips = bone('Hips');
  if (!head || !torso || !hips) { pose?.stop(); return; }
  const hw = head.getWorldPosition(new THREE.Vector3()), hc = inner.worldToLocal(hw.clone()).add(new THREE.Vector3(0, 0.17, 0)); // центр головы в системе модели
  const items: { o: THREE.Object3D; host: THREE.Object3D }[] = [];
  const std = (c: number, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, flatShading: true });
  const glow = (c: number, k = 1.4) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k, roughness: 0.4 });
  /** світні лінії прибульців: хвиля яскравості біжить угору по тілу */
  const pulse = (c: number, k = 1.5) => { const m = glow(c, k); m.customProgramCacheKey = () => 'pulse'; m.onBeforeCompile = sh => { sh.uniforms.uT = WIND.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vPY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPY = (modelMatrix * vec4(position, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vPY;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= .55 + .75 * pow(.5 + .5 * sin(uT * 3.2 - vPY * 5.0), 2.0);'); }; return m; };
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, host: THREE.Object3D, rot?: [number, number, number]) => {
    const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); if (rot) o.rotation.set(...rot); o.castShadow = true; inner.add(o); items.push({ o, host }); return o;
  };
  const box = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.28), sph = (r: number) => new THREE.SphereGeometry(r, 18, 14), cyl = (r: number, h: number, n = 14) => new THREE.CylinderGeometry(r, r, h, n); // заокруглене спорядження
  /** м'яка тканинна річ: заокруглена, гладке світло, камуфляж (fab=1) чи просто тканина (.5) */
  const soft = (c: number, fab = 1, r = 0.9) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: false }); m.userData.fab = fab; return m; };
  const F = hc.z + 0.26; // передняя плоскость лица
  if (name === 'Soldier') {
    const dk = std(0x15110e, 0.9), white = std(0xf0f0ea, 0.8), red = std(0xc42a2a, 0.7);
    put(box(0.58, 0.05, 0.05), std(0x1b1d1a, 0.8), hc.x, hc.y + 0.17, F - 0.04, head); // ремешок подшлемника/очков
    const gl = glow(0x6fd0ff, 0.5); for (const x of [-0.12, 0.12]) put(cyl(0.065, 0.07, 10), std(0x20262b, 0.4, 0.4), hc.x + x, hc.y + 0.2, F + 0.02, head, [Math.PI / 2, 0, 0]), put(cyl(0.048, 0.02, 10), gl, hc.x + x, hc.y + 0.2, F + 0.065, head, [Math.PI / 2, 0, 0]); // очки на шлеме
    for (const x of [-0.3, 0.3]) put(box(0.07, 0.15, 0.13), std(0x23272b, 0.5, 0.3), hc.x + x, hc.y - 0.02, hc.z, head); // наушники гарнитуры
    put(box(0.02, 0.2, 0.02), std(0x23272b), hc.x + 0.3, hc.y - 0.1, F - 0.14, head, [0.4, 0, 0]); // микрофон
    const cls = who.cls;
    if (cls === 'medic') { put(box(0.2, 0.2, 0.03), white, hc.x, hc.y + 0.3, F - 0.07, head, [-0.5, 0, 0]); put(box(0.14, 0.04, 0.035), red, hc.x, hc.y + 0.3, F - 0.065, head, [-0.5, 0, 0]); put(box(0.04, 0.14, 0.035), red, hc.x, hc.y + 0.3, F - 0.065, head, [-0.5, 0, 0]);
      const ua = bone('UpperArm.L'); if (ua) { put(new THREE.CylinderGeometry(0.108, 0.108, 0.1, 14, 1, true), white, 0.62, hc.y - 0.3, 0.0, ua, [0, 0, Math.PI / 2]); for (const [w2, h2] of [[0.08, 0.025], [0.025, 0.08]]) put(box(w2, 0.012, h2), red, 0.62, hc.y - 0.3 + 0.105, 0.0, ua); } } // пов’язка-кільце з хрестом зверху
    else if (cls === 'sniper') { const gh = [0x4a5a2a, 0x6a5a32, 0x3a4a22, 0x5c6a34]; // маскхалат: смуги мішковини звисають із шолома й плечей, листяні пучки зверху
      for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283 + 0.2, r = 0.37; if (Math.sin(a) > -0.15) continue; // лише позаду й з боків, щоб не закривало обличчя
        put(box(0.035 + (i % 3) * 0.01, 0.12 + ((i * 7) % 5) * 0.03, 0.01), std(gh[(i * 3) % 4], 0.98), hc.x + Math.cos(a) * r, hc.y - 0.02 - (i % 2) * 0.05, hc.z + Math.sin(a) * r, head, [Math.sin(a) * -0.35 + ((i * 5) % 3 - 1) * 0.2, -a + Math.PI / 2, Math.cos(a) * 0.35 + ((i * 3) % 3 - 1) * 0.25]); }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, r = i % 2 ? 0.24 : 0.12; const t = put(sph(0.075), std(gh[(i + 2) % 4], 0.95), hc.x + Math.cos(a) * r, hc.y + 0.04 + Math.sqrt(0.36 * 0.36 - r * r), hc.z + Math.sin(a) * r, head, [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]); t.scale.set(1.1, 0.4, 1.1); } // листяні пучки на шоломі
      for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const t = put(sph(0.09), std(gh[(i + 1) % 4], 0.95), sx * 0.34, hc.y - 0.36, -0.12 + i * 0.12, torso); t.scale.set(0.8, 0.5, 1); } } // і на плечах
    else if (cls === 'engineer') { put(box(0.62, 0.06, 0.34), std(0xe0b020, 0.7), hc.x, hc.y + 0.37, hc.z, head); put(box(0.1, 0.4, 0.1), std(0xe0b020, 0.7), 0.0, hc.y - 0.55, 0.3, torso); /* жёлтые акценты */ put(cyl(0.05, 0.5, 6), std(0x7a7f85, 0.4, 0.6), -0.28, hc.y - 0.62, -0.28, torso, [0.2, 0, 0.3]); }
    else { put(box(0.5, 0.2, 0.46), dk, hc.x, hc.y - 0.15, hc.z + 0.01, head); } // штурмовик: балаклава на нижней части лица
    // каска: форма и цвет по виду; обвес — подсумки, рюкзак, пояса
    const hd = HELMETS[who.helmet ?? 'none'], hlook = hd?.look ?? 'none', hcol = hd?.color ?? 0x4a5a34, gset = who.gear ?? [];
    const shell = (r: number, dy: number, col: number, rough = 0.7) => { const sm = new THREE.MeshStandardMaterial({ color: col, roughness: rough, flatShading: false }); sm.userData.fab = ['kevlar', 'boonie', 'hood', 'cap'].includes(hlook) ? 1 : 0; const m = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), sm); /* гладкий купол; тканинний чохол — камуфляж */
      if (hlook !== 'boonie' && hlook !== 'hood' && hlook !== 'cap') for (const sx of [-1, 1]) put(box(0.03, 0.26, 0.03), std(0x1b1d1a, 0.9), hc.x + sx * r * 0.86, hc.y - 0.1, hc.z + 0.04, head, [0, 0, sx * 0.08]); /* підборідний ремінець */ m.position.set(hc.x, hc.y + dy, hc.z); m.castShadow = true; inner.add(m); items.push({ o: m, host: head }); return m; };
    if (hlook === 'steel') { shell(0.36, 0.05, hcol); put(cyl(0.38, 0.03, 16), std(hcol, 0.6), hc.x, hc.y + 0.06, hc.z, head); }
    else if (hlook === 'kevlar') { shell(0.365, 0.05, hcol); put(box(0.5, 0.12, 0.08), std(hcol, 0.8), hc.x, hc.y - 0.02, hc.z - 0.3, head); for (const x of [-0.16, 0, 0.16]) put(box(0.04, 0.02, 0.5), std(0x2a2a20, 0.9), hc.x + x, hc.y + 0.4, hc.z, head); }
    else if (hlook === 'ach') { shell(0.37, 0.06, hcol, 0.5); for (const x of [-0.33, 0.33]) put(box(0.04, 0.06, 0.28), std(0x55595f, 0.4, 0.5), hc.x + x, hc.y + 0.1, hc.z, head); put(box(0.2, 0.1, 0.06), std(0x33373d, 0.5, 0.4), hc.x, hc.y + 0.34, F - 0.02, head); }
    else if (hlook === 'boonie') { put(cyl(0.52, 0.025, 20), std(hcol, 0.95), hc.x, hc.y + 0.14, hc.z, head); shell(0.32, 0.14, hcol, 0.95); }
    else if (hlook === 'nvg') { shell(0.37, 0.06, hcol, 0.5); put(box(0.14, 0.08, 0.1), std(0x22262a, 0.5, 0.4), hc.x, hc.y + 0.3, F - 0.02, head); for (const x of [-0.07, 0.07]) { put(cyl(0.05, 0.16, 10), std(0x1d2024, 0.4, 0.5), hc.x + x, hc.y + 0.26, F + 0.06, head, [Math.PI / 2, 0, 0]); put(cyl(0.035, 0.02, 10), glow(0x6aff6a, 1.6), hc.x + x, hc.y + 0.26, F + 0.15, head, [Math.PI / 2, 0, 0]); } }
    else if (hlook === 'visor') { shell(0.375, 0.07, hcol, 0.5); const vm = new THREE.Mesh(box(0.5, 0.34, 0.03), new THREE.MeshStandardMaterial({ color: 0x4a9ad0, transparent: true, opacity: 0.38, roughness: 0.1, metalness: 0.4 })); vm.position.set(hc.x, hc.y + 0.0, F + 0.04); inner.add(vm); items.push({ o: vm, host: head }); put(box(0.5, 0.05, 0.06), std(hcol, 0.6), hc.x, hc.y + 0.19, F + 0.05, head); }
    else if (hlook === 'command') { shell(0.365, 0.05, hcol); put(box(0.4, 0.05, 0.05), std(0xc42a2a, 0.7), hc.x, hc.y + 0.12, F - 0.03, head); put(cyl(0.012, 0.5, 4), std(0x15171a), hc.x - 0.3, hc.y + 0.4, hc.z - 0.1, head); }
    else if (hlook === 'hood') { shell(0.4, 0.02, hcol, 0.95); put(box(0.5, 0.2, 0.12), std(hcol, 0.95), hc.x, hc.y - 0.16, hc.z - 0.22, head); for (let i = 0; i < 8; i++) put(box(0.03, 0.14, 0.03), std(i % 2 ? 0x6a5a32 : 0x3a4a22, 0.95), hc.x - 0.28 + i * 0.08, hc.y + 0.26, hc.z + 0.05, head, [0.5, 0, 0]); }
    else if (hlook === 'heavy') { shell(0.39, 0.07, hcol, 0.45); put(box(0.52, 0.34, 0.07), std(hcol, 0.45, 0.5), hc.x, hc.y - 0.04, F + 0.05, head); for (let i = -2; i <= 2; i++) put(box(0.02, 0.3, 0.02), std(0x15171a), hc.x + i * 0.1, hc.y - 0.04, F + 0.1, head); for (const x of [-0.37, 0.37]) put(box(0.05, 0.24, 0.22), std(hcol, 0.45, 0.5), hc.x + x, hc.y - 0.04, hc.z, head); }
    if (gset.includes('goggles')) { // балістичні окуляри на шоломі над обличчям: ремінь, рамка, дві лінзи
      const gy = hc.y + (hlook === 'none' ? 0.2 : 0.24), lens = new THREE.MeshStandardMaterial({ color: 0x3a8fd0, roughness: 0.05, metalness: 0.5, emissive: 0x0a2a44 });
      { const st = put(new THREE.TorusGeometry(hlook === 'none' ? 0.33 : 0.38, 0.022, 6, 28), std(0x15171a, 0.85), hc.x, gy, hc.z, head); st.rotation.x = Math.PI / 2; } // ремінь довкола голови/шолома
      put(rbox(0.5, 0.15, 0.08, 0.4), std(0x1b1d1a, 0.6), hc.x, gy, F + 0.03, head);
      for (const sx of [-1, 1]) put(rbox(0.21, 0.12, 0.03, 0.45), lens, hc.x + sx * 0.12, gy, F + 0.08, head); }
    if (gset.includes('pouches')) for (const x of [-0.3, -0.12, 0.12, 0.3]) { put(rbox(0.12, 0.16, 0.1), soft(0x343b28), x, hc.y - 0.78, 0.3, torso); put(rbox(0.13, 0.05, 0.11), soft(0x3e4630), x, hc.y - 0.71, 0.3, torso); }
    if (gset.includes('backpack')) { // великий рюкзак: корпус, клапан, бічні кишені, стяжки, каремат
      put(rbox(0.62, 0.8, 0.34, 0.3), soft(0x4a5538), 0, hc.y - 0.55, -0.45, torso); put(rbox(0.6, 0.2, 0.36, 0.3), soft(0x3e4630), 0, hc.y - 0.16, -0.46, torso);
      for (const x of [-0.36, 0.36]) put(rbox(0.1, 0.4, 0.22, 0.35), soft(0x3a4430), x, hc.y - 0.62, -0.42, torso);
      for (const y of [-0.45, -0.7]) put(box(0.64, 0.03, 0.36), std(0x1e2218, 0.95), 0, hc.y + y, -0.45, torso);
      put(cyl(0.1, 0.6, 12), soft(0x5a6a7a, 0.5), 0, hc.y - 1.0, -0.45, torso, [0, 0, Math.PI / 2]); }
    if (gset.includes('grenrig')) for (const x of [-0.22, -0.07, 0.08, 0.23]) { const g = put(sph(0.065), std(0x2f4a23, 0.6), x, hc.y - 0.8, 0.3, torso); g.scale.y = 1.25; }
    if (gset.includes('smokerig')) for (let i = 0; i < 3; i++) put(cyl(0.045, 0.2, 8), std([0xcfd3d6, 0xcfd3d6, 0xe03a3a][i], 0.6), -0.36 + i * 0.07, hc.y - 0.5, 0.26, torso);
    if (gset.includes('ifak')) { put(rbox(0.17, 0.2, 0.1), soft(0x343b28), -0.37, 0.5, 0.0, hips); put(box(0.1, 0.03, 0.105), std(0xc42a2a, 0.7), -0.37, 0.52, 0.0, hips); put(box(0.03, 0.1, 0.105), std(0xc42a2a, 0.7), -0.37, 0.52, 0.0, hips); } // аптечка з хрестом
    // снаряжение на теле: запасное оружие (кобура на бедре или за спиной), магазины на поясе, гранаты на разгрузке
    if (who.sec) {
      if (catOf(who.sec) === 'pistol' || /pistol|revolver/i.test(who.sec)) { put(box(0.13, 0.3, 0.2), std(0x1b1d1a, 0.8), 0.37, 0.1, 0.0, hips); put(box(0.06, 0.12, 0.14), std(0x3a3d42, 0.5, 0.5), 0.37, 0.3, 0.0, hips); }
      else { put(box(0.1, 0.12, 0.9), std(0x25282a, 0.6, 0.4), -0.14, hc.y - 0.7, -0.4, torso, [0.0, 0.0, 0.5]); put(box(0.07, 0.07, 0.3), std(0x15171a, 0.5), -0.14, hc.y - 0.7, -0.95, torso, [0, 0, 0.5]); }
    }
    { // підсумки на поясі: тканина, клапан із застібкою, з-під клапана видно край магазина (у трофейної енергозброї — світна комірка)
      const cell = isAlienWeapon(who.weapon), pch = soft(0x343b28), flp = soft(0x3e4630), magTop = cell ? new THREE.MeshBasicMaterial({ color: 0x6cf0ff }) : std(0x1d2024, 0.5, 0.5), clip = std(0x15171a, 0.6);
      for (let i = 0; i < Math.min(3, who.mags ?? 2); i++) { const x = -0.2 + i * 0.13;
        put(rbox(0.11, 0.16, 0.085), pch, x, 0.49, 0.3, hips); put(rbox(0.12, 0.045, 0.095), flp, x, 0.575, 0.3, hips); put(box(0.08, 0.03, 0.05), magTop, x, 0.615, 0.29, hips); put(box(0.03, 0.03, 0.01), clip, x, 0.555, 0.35, hips); }
    }
    for (let i = 0; i < Math.min(3, who.grenades ?? 0); i++) { // гранати на розвантаженні: корпус, запал, чека й кільце
      const x = 0.1 + i * 0.12, y = hc.y - 0.78, g2 = put(sph(0.062), std(0x3d4f2a, 0.55), x, y, 0.31, torso); g2.scale.y = 1.25;
      put(cyl(0.022, 0.04, 8), std(0x2a2d30, 0.5, 0.5), x, y + 0.085, 0.31, torso); put(box(0.014, 0.07, 0.012), std(0x8c8f93, 0.4, 0.7), x + 0.035, y + 0.05, 0.33, torso);
      const ring = put(new THREE.TorusGeometry(0.02, 0.005, 5, 10), std(0xb8bcc2, 0.3, 0.8), x - 0.03, y + 0.1, 0.32, torso); ring.rotation.y = Math.PI / 2; }
    if (gset.includes('flask')) put(cyl(0.06, 0.2, 10), std(0x5a6a3a, 0.7), 0.3, 0.42, -0.25, hips);
    if (gset.includes('sling')) put(box(0.06, 0.8, 0.04), std(0x1b1d1a, 0.8), 0.06, hc.y - 0.55, 0.28, torso, [0, 0, 0.7]);
    if (gset.includes('headset')) { const hm = std(0x2a2e33, 0.6, 0.2); // активна гарнітура: навушники з боків, мікрофон біля рота
      for (const sx of [-1, 1]) { put(cyl(0.12, 0.09, 14), hm, hc.x + sx * 0.37, hc.y - 0.02, hc.z - 0.02, head, [0, 0, Math.PI / 2]); put(cyl(0.085, 0.02, 12), std(0x15171a, 0.8), hc.x + sx * 0.42, hc.y - 0.02, hc.z - 0.02, head, [0, 0, Math.PI / 2]); }
      put(cyl(0.014, 0.26, 6), std(0x15171a), hc.x + 0.3, hc.y - 0.16, hc.z + 0.16, head, [1.1, 0.5, 0]); put(sph(0.03), std(0x15171a, 0.8), hc.x + 0.16, hc.y - 0.22, F - 0.02, head);
      put(cyl(0.011, 0.35, 4), std(0x15171a), hc.x + 0.37, hc.y + 0.24, hc.z - 0.1, head); }
    if (gset.includes('tourniquet')) { const ua = bone('UpperArm.R'); if (ua) put(box(0.14, 0.08, 0.14), std(0xc42a2a, 0.7), -0.62, hc.y - 0.3, 0.0, ua); }
    // колени и ботинки
    for (const n of ['L', 'R']) { const ul = bone('UpperLeg.' + n), ll = bone('LowerLeg.' + n), ft = bone('Foot.' + n); const kp = std(gset.includes('kneepads') ? 0x23282a : 0x1d211a, 0.8);
      if (ll && (gset.includes('kneepads') || who.gear === undefined)) { const kw = ll.getWorldPosition(new THREE.Vector3()); const kl = inner.worldToLocal(kw); put(box(0.18, 0.18, 0.14), kp, kl.x, kl.y + 0.02, kl.z + 0.12, ll); void ul; }
      if (ft) { const fw = inner.worldToLocal(ft.getWorldPosition(new THREE.Vector3())); put(rbox(0.2, 0.15, 0.36, 0.35), std(0x2a211a, 0.8), fw.x, fw.y + 0.035, fw.z + 0.1, ft); put(rbox(0.22, 0.05, 0.39, 0.3), std(0x111111, 0.9), fw.x, fw.y - 0.045, fw.z + 0.11, ft); put(rbox(0.19, 0.09, 0.15, 0.4), std(0x2a211a, 0.8), fw.x, fw.y + 0.13, fw.z + 0.0, ft); for (let i = 0; i < 3; i++) put(box(0.1, 0.012, 0.012), std(0x6a5a42, 0.9), fw.x, fw.y + 0.07 + i * 0.035, fw.z + 0.185 - i * 0.04, ft); } } // черевики: підошва, халява, шнурівка
    // рюкзак с скаткой и рацией (антенна у каждого третьего)
    put(rbox(0.5, 0.55, 0.24, 0.3), soft(0x4a5538), 0, hc.y - 0.62, -0.38, torso); put(rbox(0.48, 0.14, 0.26, 0.3), soft(0x3e4630), 0, hc.y - 0.38, -0.39, torso); put(cyl(0.1, 0.55, 12), soft(0x5a5a44, 0.5), 0, hc.y - 0.27, -0.38, torso, [0, 0, Math.PI / 2]);
    if (who.id % 3 === 0) put(cyl(0.012, 0.9, 4), std(0x15171a), 0.16, hc.y - 0.1, -0.4, torso);
  } else { // прибульці — класичні «сірі»: великий череп, мигдалеподібні чорні очі, сіра шкіра; типи різняться бронею й акцентами
    const k = who.kind ?? 'trooper';
    const eye = { trooper: 0x39ff7a, sniper: 0x35e0ff, psi: 0xc06bff, heavy: 0xffd23a, commander: 0xff3a3a }[k] ?? 0x39ff7a;
    const skin = new THREE.MeshStandardMaterial({ color: 0x68746f, roughness: 0.58, metalness: 0.02, emissive: 0x1c2826, emissiveIntensity: 1 }); // власне м'яке світіння: вночі й у тіні «сірий» не зливається з землею
    const blackEye = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.08, metalness: 0.35 });
    const dkS = std(0x23262c, 0.9), armor = new THREE.MeshStandardMaterial({ color: 0x3e4558, roughness: 0.35, metalness: 0.55, flatShading: false }), acc = pulse(eye, 1.5); armor.userData.fab = 2; // панцир: шестикутники, переливи
    const ab = rbox; // заокруглені пластини панцира
    const ball = (r: number, sx: number, sy: number, sz: number, mat: THREE.Material, x: number, y: number, z: number, host: THREE.Object3D, rot?: [number, number, number]) => { const m = put(new THREE.SphereGeometry(r, 28, 20), mat, x, y, z, host, rot); m.scale.set(sx, sy, sz); return m; };
    const big = k === 'psi' ? 1.12 : 1;
    ball(0.36 * big, 1.0, 1.2, 1.08, skin, hc.x, hc.y + 0.16, hc.z - 0.04, head); // великий череп
    ball(0.2, 0.82, 1.0, 0.85, skin, hc.x, hc.y - 0.14, hc.z + 0.08, head); // вузьке видовжене підборіддя
    put(cyl(0.07, 0.22, 10), skin, hc.x, hc.y - 0.3, hc.z, head); // тонка шия
    const sock = new THREE.MeshStandardMaterial({ color: 0x3c4644, roughness: 0.7, emissive: 0x0a1010 }), zf = (big - 1) * 0.35;
    for (const sx of [-1, 1]) { // впалі очниці, великі розкосі чорні очі, вертикальна світна зіниця — погляд хижака
      ball(0.125, 1.6, 0.85, 0.42, sock, hc.x + sx * 0.14, hc.y + 0.035, hc.z + 0.285 + zf, head, [0.15, sx * 0.35, sx * 0.55]);
      ball(0.115, 1.7, 0.7, 0.5, blackEye, hc.x + sx * 0.145, hc.y + 0.035, hc.z + 0.305 + zf, head, [0.15, sx * 0.35, sx * 0.55]);
      put(sph(0.016), eyeMat(glow(eye, 2.6)), hc.x + sx * 0.16, hc.y + 0.045, hc.z + 0.36 + zf, head).scale.set(0.45, 2.4, 0.6); // зіниця-щілина
      put(sph(0.03), new THREE.MeshBasicMaterial({ color: eye, transparent: true, opacity: 0.22, depthWrite: false, fog: false }), hc.x + sx * 0.16, hc.y + 0.045, hc.z + 0.355 + zf, head).scale.set(1.3, 1.6, 0.4); // ореол світла в оці
      ball(0.05, 2.6, 0.5, 0.6, skin, hc.x + sx * 0.15, hc.y + 0.14, hc.z + 0.27 + zf, head, [0.3, sx * 0.3, sx * 0.5]); // насуплена надбрівна дуга
    }
    for (let i = -1; i <= 1; i++) ball(0.03, 0.7, 1, 6.5, sock, hc.x + i * 0.1, hc.y + 0.4 * big, hc.z - 0.05, head, [0.25 + Math.abs(i) * 0.1, 0, i * 0.1]); // гребені на черепі
    for (const sx of [-1, 1]) put(box(0.008, 0.03, 0.012), dkS, hc.x + sx * 0.022, hc.y - 0.1, hc.z + 0.245, head, [0, 0, sx * 0.4]); // ніздрі-щілини
    for (const sx of [-1, 1]) put(box(0.065, 0.01, 0.02), dkS, hc.x + sx * 0.05, hc.y - 0.205 - 0.008, hc.z + 0.215, head, [0, sx * 0.25, sx * 0.2]); // рот: довга щілина з опущеними кутиками
    // спорядження за типом
    const chest = () => { // нагрудник із двох шарів, ребро посередині, світне ядро; хребет-гребінь на спині
      put(ab(0.54, 0.44, 0.1, 0.3), armor, 0, hc.y - 0.62, 0.27, torso); put(ab(0.4, 0.2, 0.06, 0.35), armor, 0, hc.y - 0.52, 0.33, torso);
      put(ab(0.05, 0.36, 0.05, 0.4), armor, 0, hc.y - 0.66, 0.35, torso); put(box(0.36, 0.03, 0.02), acc, 0, hc.y - 0.45, 0.365, torso);
      put(new THREE.OctahedronGeometry(0.05, 0), acc, 0, hc.y - 0.7, 0.37, torso);
      for (let i = 0; i < 4; i++) put(ab(0.06, 0.1, 0.12, 0.35), armor, 0, hc.y - 0.42 - i * 0.13, -0.3, torso, [-0.4, 0, 0]); };
    if (k === 'trooper') { chest(); for (const sx of [-1, 1]) { put(ab(0.24, 0.12, 0.32, 0.4), armor, sx * 0.4, hc.y - 0.33, 0, torso, [0, 0, sx * -0.25]); put(box(0.03, 0.03, 0.28), acc, sx * 0.47, hc.y - 0.3, 0, torso); } put(cyl(0.08, 0.36, 12), armor, 0, hc.y - 0.62, -0.36, torso); put(cyl(0.05, 0.28, 12), pulse(eye, 1.2), 0, hc.y - 0.62, -0.4, torso); } // наплічники; енергоелемент на спині
    else if (k === 'sniper') { chest(); put(box(0.5, 0.07, 0.06), acc, hc.x, hc.y + 0.05, hc.z + 0.36, head); put(box(0.14, 0.12, 0.14), armor, hc.x + 0.27, hc.y + 0.05, hc.z + 0.22, head); put(cyl(0.012, 0.6, 4), dkS, hc.x - 0.22, hc.y + 0.45, hc.z - 0.1, head); put(sph(0.03), acc, hc.x - 0.22, hc.y + 0.76, hc.z - 0.1, head); put(box(0.4, 0.5, 0.18), dkS, 0, hc.y - 0.6, -0.32, torso); }
    else if (k === 'heavy') { chest(); ball(0.39, 1.05, 0.72, 1.1, armor, hc.x, hc.y + 0.36, hc.z - 0.05, head); for (const sx of [-1, 1]) { put(ab(0.34, 0.24, 0.48, 0.35), armor, sx * 0.47, hc.y - 0.35, 0, torso, [0, 0, sx * -0.2]); put(box(0.04, 0.16, 0.42), acc, sx * 0.65, hc.y - 0.35, 0, torso); for (const z of [-0.12, 0.12]) put(new THREE.ConeGeometry(0.05, 0.18, 6), armor, sx * 0.52, hc.y - 0.18, z, torso, [0, 0, sx * -0.5]); } put(ab(0.62, 0.2, 0.36, 0.3), armor, 0, hc.y - 0.95, 0.05, torso); } // наплічники з шипами
    else if (k === 'psi') { for (let i = -2; i <= 2; i++) put(box(0.02, 0.34, 0.02), glow(eye, 1.8), hc.x + i * 0.09, hc.y + 0.4, hc.z + 0.2 - Math.abs(i) * 0.05, head, [0.6, 0, i * 0.12]); put(new THREE.TorusGeometry(0.22, 0.03, 8, 20), acc, 0, hc.y - 0.38, 0, torso, [Math.PI / 2, 0, 0]); put(...capeOf(0.6, 0.9, 0x3a2a5a), 0, hc.y - 0.75, -0.3, torso, [0.1, 0, 0]).userData.keep = true; }
    else if (k === 'commander') { chest(); for (let i = -2; i <= 2; i++) put(box(0.05, 0.3 - Math.abs(i) * 0.05, 0.05), std(0xc8a030, 0.4, 0.7), hc.x + i * 0.1, hc.y + 0.6, hc.z - 0.1, head, [0, 0, i * 0.18]); put(...capeOf(0.7, 0.95, 0x7a1418), 0, hc.y - 0.72, -0.43, torso, [0.12, 0, 0]).userData.keep = true; for (const sx of [-1, 1]) put(ab(0.28, 0.12, 0.36, 0.4), std(0xc8a030, 0.4, 0.7), sx * 0.42, hc.y - 0.32, 0, torso, [0, 0, sx * -0.25]); put(new THREE.TorusGeometry(0.1, 0.02, 8, 20), pulse(0xff3a3a, 1.6), 0, hc.y - 0.62, 0.34, torso); }
    for (const n of ['L', 'R']) { const la = bone('LowerArm.' + n); if (la) { const lw = inner.worldToLocal(la.getWorldPosition(new THREE.Vector3())); put(ab(0.11, 0.18, 0.11, 0.35), armor, lw.x, lw.y - 0.08, lw.z, la); put(box(0.02, 0.12, 0.02), acc, lw.x, lw.y - 0.08, lw.z + 0.06, la); } } // наручі зі світною смугою
  }
  inner.updateMatrixWorld(true);
  for (const it of items) it.host.attach(it.o);
  mergeOnBones(items);
  pose?.stop();
}

const AXES = ['x', 'y', 'z'] as const;
/** Разбор оружия: длинная ось, куда смотрит дуло (от руки к дальнему концу), где верх. Длины в локальных единицах узла. */
function weaponFrame(node: THREE.Object3D, hand: THREE.Vector3) {
  // точки всех вершин оружия в локальных осях узла (узел — Mesh или группа мешей)
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert(), pts: THREE.Vector3[] = [];
  node.updateMatrixWorld(true);
  node.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry || m.userData.attached) return;
    const p = m.geometry.attributes.position, mat = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < p.count; i += 2) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mat));
  });
  if (!pts.length) return null;
  const bb = new THREE.Box3().setFromPoints(pts), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
  const order = [0, 1, 2].sort((i, j) => size[AXES[j]] - size[AXES[i]]);
  const la = AXES[order[0]], ha = AXES[order[1]];
  const hl = node.worldToLocal(hand.clone());
  const mz = (hl[la] - ctr[la]) > 0 ? -1 : 1; // дуло — на дальнем от руки конце
  let sum = 0; for (const q of pts) sum += q[ha];
  const up = (sum / pts.length - ctr[ha]) >= 0 ? 1 : -1; // верх — где центр масс выше центра габарита (магазин свисает вниз)
  return { bb, size, ctr, la, ha, mz, up, len: size[la], hl };
}

/** Детали оружия, которых нет в модели: прицелы, глушитель, цевьё. */
function addWeaponParts(node: THREE.Object3D, kind: string, f: NonNullable<ReturnType<typeof weaponFrame>>, att?: Att) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.5, metalness: 0.4, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: 0x4aa8ff, roughness: 0.1, metalness: 0.6, emissive: 0x0b3a6b });
  const at = (t: number, up: number) => { // t: 0 — приклад, 1 — дуло; up — над верхней гранью
    const v = f.ctr.clone();
    v[f.la] = f.ctr[f.la] + f.mz * (t - 0.5) * f.len;
    v[f.ha] = f.ctr[f.ha] + f.up * (f.size[f.ha] * 0.5 + up);
    return v;
  };
  const place = (geo: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Vector3, alongLong = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.castShadow = true;
    if (alongLong) { if (f.la === 'x') m.rotation.z = Math.PI / 2; else if (f.la === 'z') m.rotation.x = Math.PI / 2; }
    node.add(m); return m;
  };
  const L = f.len, up = f.size[f.ha];
  if (att?.supp) place(new THREE.CylinderGeometry(L * 0.035, L * 0.035, L * 0.26, 10), dark, at(1.12, -up * 0.45)); // глушитель
  if (att?.optic && kind !== 'Sniper') { // оптический прицел: труба и линзы
    place(new THREE.CylinderGeometry(L * 0.03, L * 0.03, L * 0.2, 10), dark, at(0.5, L * 0.05));
    place(new THREE.CylinderGeometry(L * 0.036, L * 0.036, L * 0.012, 10), glass, at(0.6, L * 0.05));
    place(new THREE.CylinderGeometry(L * 0.036, L * 0.036, L * 0.012, 10), glass, at(0.4, L * 0.05));
  }
  if (att?.mag) place(new THREE.BoxGeometry(...(f.la === 'x' ? [L * 0.06, L * 0.12, L * 0.035] : f.la === 'z' ? [L * 0.035, L * 0.12, L * 0.06] : [L * 0.035, L * 0.06, L * 0.035]) as [number, number, number]), dark, at(0.52, -up * 1.35), false); // длинный магазин
  if (kind === 'sniper') {
    place(new THREE.CylinderGeometry(L * 0.035, L * 0.035, L * 0.3, 10), dark, at(0.46, L * 0.04));
    place(new THREE.CylinderGeometry(L * 0.04, L * 0.04, L * 0.012, 10), glass, at(0.62, L * 0.04));
    place(new THREE.BoxGeometry(...(f.la === 'x' ? [L * 0.03, L * 0.04, L * 0.025] : f.la === 'z' ? [L * 0.025, L * 0.04, L * 0.03] : [L * 0.025, L * 0.03, L * 0.025]) as [number, number, number]), dark, at(0.4, L * 0.0), false);
  } else if (kind === 'AK') {
    place(new THREE.BoxGeometry(...(f.la === 'x' ? [L * 0.08, L * 0.045, L * 0.035] : f.la === 'z' ? [L * 0.035, L * 0.045, L * 0.08] : [L * 0.035, L * 0.08, L * 0.035]) as [number, number, number]), dark, at(0.42, L * 0.03), false);
    place(new THREE.CylinderGeometry(L * 0.018, L * 0.018, L * 0.1, 8), glass, at(0.45, L * 0.065));
  } else if (kind === 'SMG') {
    place(new THREE.CylinderGeometry(L * 0.04, L * 0.04, L * 0.24, 10), dark, at(1.1, -up * 0.45)); // глушитель на дуле
  } else if (kind === 'RocketLauncher') {
    place(new THREE.ConeGeometry(L * 0.07, L * 0.16, 12), dark, at(-0.06, -up * 0.5)).rotation.set(0, 0, 0); // раструб сзади
    place(new THREE.ConeGeometry(L * 0.075, L * 0.18, 12), new THREE.MeshStandardMaterial({ color: 0x5a6a3a, roughness: 0.7 }), at(1.08, -up * 0.5)); // боевая часть спереди
    place(new THREE.BoxGeometry(...(f.la === 'x' ? [L * 0.1, L * 0.05, L * 0.04] : f.la === 'z' ? [L * 0.04, L * 0.05, L * 0.1] : [L * 0.04, L * 0.1, L * 0.04]) as [number, number, number]), dark, at(0.4, L * 0.03), false); // прицел
  } else if (kind === 'Shotgun') {
    place(new THREE.CylinderGeometry(L * 0.04, L * 0.04, L * 0.22, 10), new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.9 }), at(0.6, -up * 0.6)); // цевьё
  }
}

/** Ставит модель оружия из пакета вместо родной: по длинной оси, направлению ствола и «верху» исходного узла. */
function mountGun(node: THREE.Object3D, weapon: string, f: NonNullable<ReturnType<typeof weaponFrame>>, att?: Att, enemy = false, wid?: string): boolean {
  const gun = enemy && wid ? gunForWeapon(wid) : enemy
    ? buildGun({ body: ({ AK: 'AssaultRifle2_1', Sniper_2: 'SniperRifle_3', Revolver: 'Revolver_1', Revolver_Small: 'Pistol_1' } as Record<string, string>)[weapon] ?? '', finish: 'black', len: 1 })
    : wid ? gunForWeapon(wid, att) : null;
  if (!gun) return false;
  const size = gun.userData.size as number[];
  node.children.forEach(c => { c.visible = false; }); // родная модель скрыта
  const e = (a: 'x' | 'y' | 'z') => new THREE.Vector3(a === 'x' ? 1 : 0, a === 'y' ? 1 : 0, a === 'z' ? 1 : 0);
  const ex = e(f.la).multiplyScalar(f.mz), ey = e(f.ha).multiplyScalar(f.up), ez = new THREE.Vector3().crossVectors(ex, ey);
  const holder = new THREE.Group(); holder.name = 'gun';
  holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, ez));
  holder.position.copy(f.ctr); holder.scale.setScalar(f.len / size[0]);
  holder.add(gun);
  node.add(holder);
  return true;
}

/** Станковый АГС: сошки-треножник, короб с барабаном-лентой, ствол с пламегасителем, рукоятки. Розміры для роста 1,8. */
function makeAgs(): { g: THREE.Group; hl: THREE.Object3D; hr: THREE.Object3D } {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.55, metalness: 0.5, flatShading: true });
  const olive = new THREE.MeshStandardMaterial({ color: 0x4a5a33, roughness: 0.8, flatShading: true });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.4, metalness: 0.7 });
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const leg = (tx: number, tz: number) => { // ножка треножника от шарнира к земле
    const a = new THREE.Vector3(0, 0.62, 0.55), b = new THREE.Vector3(tx, 0, tz), d = b.clone().sub(a), len = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, len, 6), steel);
    m.position.copy(a.clone().add(b).multiplyScalar(0.5)); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; g.add(m);
  };
  leg(-0.42, 0.95); leg(0.42, 0.95); leg(0, 0.1);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), steel), 0, 0.62, 0.55); // шарнир
  add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.17, 0.62), steel), 0, 0.78, 0.48); // короб
  add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.3), steel), 0, 0.89, 0.46); // верхняя крышка
  const bar = add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.62, 10), steel), 0, 0.8, 1.12); bar.rotation.x = Math.PI / 2; // ствол
  const fh = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 10), steel), 0, 0.8, 1.5); fh.rotation.x = Math.PI / 2; // пламегаситель
  for (let i = 0; i < 4; i++) { const r = add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.2), steel), Math.cos(i * 1.57) * 0.045, 0.8 + Math.sin(i * 1.57) * 0.045, 1.2); r.rotation.z = 0; } // рёбра охлаждения
  const drum = add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 20), olive), 0.2, 0.74, 0.38); drum.rotation.z = Math.PI / 2; // барабан на 29 гранат
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const r = add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), brass), 0.2, 0.74 + Math.cos(a) * 0.125, 0.38 + Math.sin(a) * 0.125); r.rotation.z = Math.PI / 2; } // выглядывающие гильзы
  add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), steel), -0.1, 0.78, 0.2); // левая рукоять
  const hl = new THREE.Object3D(); hl.position.set(-0.1, 0.86, 0.19); g.add(hl);
  const hr = new THREE.Object3D(); hr.position.set(0.1, 0.86, 0.19); g.add(hr);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), steel), 0.1, 0.78, 0.2); // правая рукоять
  add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.05), steel), 0, 0.88, 0.17); // спусковая планка между ручками
  add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.12), steel), -0.06, 0.93, 0.5); // прицел
  return { g, hl, hr };
}

/** Станковый миномёт: опорная плита, труба под углом, сошки, прицел; руки на верхней части трубы. */
function makeMortar(): { g: THREE.Group; hl: THREE.Object3D; hr: THREE.Object3D } {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.55, metalness: 0.5, flatShading: true });
  const green = new THREE.MeshStandardMaterial({ color: 0x4a5a33, roughness: 0.8, flatShading: true });
  const add = (m: THREE.Mesh, v: THREE.Vector3) => { m.position.copy(v); m.castShadow = true; g.add(m); return m; };
  const dir = new THREE.Vector3(0, Math.sin(1.26), Math.cos(1.26)); // труба ~72° к земле
  const base = new THREE.Vector3(0, 0.05, 0.3);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.05, 20), steel), new THREE.Vector3(0, 0.025, 0.3)); // плита
  const tube = add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.95, 14), green), base.clone().addScaledVector(dir, 0.475));
  tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 16), steel), base.clone().addScaledVector(dir, 0.95)); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const cap = add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), steel), base.clone().addScaledVector(dir, 0.02)); cap.scale.y = 0.6;
  const leg = (sx: number) => { // сошка
    const a = base.clone().addScaledVector(dir, 0.6), b = new THREE.Vector3(sx * 0.34, 0, 0.62), d = b.clone().sub(a);
    const m = add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, d.length(), 6), steel), a.clone().add(b).multiplyScalar(0.5));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  leg(-1); leg(1);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.09), steel), base.clone().addScaledVector(dir, 0.5).add(new THREE.Vector3(0.08, 0, 0))); // прицел
  const top = base.clone().addScaledVector(dir, 0.84);
  const hl = new THREE.Object3D(); hl.position.copy(top).add(new THREE.Vector3(-0.07, 0, 0)); g.add(hl);
  const hr = new THREE.Object3D(); hr.position.copy(top).add(new THREE.Vector3(0.07, 0, 0.0)); g.add(hr);
  return { g, hl, hr };
}

/** Обе руки на оружии (см. hold.ts), у АГС и миномёта — за рукоятки. Вызывать после анимации кадра. */
export function applyTwoHands(sp: Spawned) {
  if (sp.ags && sp.rigL && sp.rigR) {
    sp.obj.updateMatrixWorld(true);
    reachArm(sp.inner, sp.rigL, sp.ags.hl.getWorldPosition(new THREE.Vector3()));
    reachArm(sp.inner, sp.rigR, sp.ags.hr.getWorldPosition(new THREE.Vector3()));
  } else if (sp.hold && sp.rigL && sp.rigR) {
    if (sp.neck && sp.pose.prone > 0.02) { // лежачи голова піднята: дивиться вперед, а не в землю
      sp.obj.updateMatrixWorld(true);
      const pq = sp.neck.parent!.getWorldQuaternion(new THREE.Quaternion()), ax = new THREE.Vector3(1, 0, 0).applyQuaternion(sp.obj.getWorldQuaternion(new THREE.Quaternion()));
      sp.neck.quaternion.premultiply(pq).premultiply(new THREE.Quaternion().setFromAxisAngle(ax, -1.05 * sp.pose.prone)).premultiply(pq.clone().invert());
    }
    applyHold(sp.obj, sp.inner, sp.rigL, sp.rigR, sp.hold, sp.pose);
  }
}

export function spawnModel(name: ModelName, height: number, tint?: number, weapon = 'AK', armor = 'none', att?: Att, who?: Who): Spawned | null {
  const m = cache.get(name);
  if (!m) return null;
  const obj = new THREE.Group();
  const inner = clone(m.scene);
  inner.scale.setScalar(height / m.height);
  inner.traverse(o => {
    if (WEAPON_NODES.includes(o.name)) o.visible = o.name === weapon;
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
    if (tint !== undefined && mat.color && name !== 'Enemy') mat.color.lerp(new THREE.Color(tint), name === 'Soldier' ? 0.5 : 0.32);
    if (name === 'Soldier' && (mat.name === 'Pants' || mat.name === 'Character_Main')) { const un = uniformOf(WINTER.value ? 'snow' : undefined); mat.color.setHex(mat.name === 'Pants' ? un.pants : un.shirt); camo(mat); } // форма загону з табору
    if (name === 'Enemy' && mat.color) { // «сірі»: сіра шкіра, темний костюм
      const map: Record<string, number> = { Skin: 0x9aa3a6, Enemy_Red: 0x2a2e36, Grey: 0x353a44, DarkGrey: 0x22252b };
      if (map[mat.name] !== undefined) { mat.color.setHex(map[mat.name]); if (mat.name === 'Skin') mat.emissive.setHex(0x3a4646); else mat.emissive.setHex(0x161a24); mat.emissiveIntensity = 1; }
    } else if (name !== 'Soldier' && mat.color) { const hsl = { h: 0, s: 0, l: 0 }; mat.color.getHSL(hsl); mat.color.setHSL(hsl.h, hsl.s * 0.72, hsl.l * 0.78); mat.roughness = 0.65; } // пришельцы: темнее и приглушённее
    if (name === 'Soldier' && mat.name === 'Grey') { const pn = mesh.name + '|' + (mesh.parent?.name ?? ''); if (pn.includes('ShoulderPad')) { mat.color.setHex(0x434d34); mat.roughness = 0.9; } else if (pn.includes('Head')) { mat.color.setHex(0x2c312a); mat.roughness = 0.8; } } // наплічники й смуга на шоломі — не сяють білим
    if (name === 'Soldier' && mat.name === 'Skin') { mat.color.setHex(TONES[(who?.id ?? 0) % TONES.length]); mat.roughness = 0.62; if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) { const tg = (who?.gear ?? []).includes('gloves'); gloves(mesh as THREE.SkinnedMesh, mat, tg ? 0x17191b : 0x4a5236, !tg); } } // тактичні рукавички — чорні на всю кисть; без них — оливкові рукавиці без пальців
    mesh.material = mat;
  });
  if (name === 'Enemy') inner.traverse(o => { if (/Enemy_Head/.test(o.name)) o.visible = false; });
  // (злиті деталі спорядження прибульця світяться трохи, як і решта костюма — додається після dressCharacter) // свою голову замінюємо на голову «сірого»
  obj.add(inner);
  const mixer = new THREE.AnimationMixer(inner);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const c of m.clips) actions.set(c.name, mixer.clipAction(c));
  if (weapon) { // с оружием: стоя и на колене ствол направлен вперёд
    for (const c of aimClips(m.clips)) { const a = mixer.clipAction(c); a.timeScale = c.name === 'KneelShoot' ? 1 : 0; actions.set(c.name === 'IdleAim' ? 'Idle' : c.name, a); }
  }
  if (name === 'Soldier') inner.traverse(o => { if ((o as THREE.Bone).isBone && o.name === 'Head') o.scale.setScalar(0.8); }); // пропорции ближе к реальным: голова меньше
  if (name === 'Soldier') addGear(inner, mixer, actions.get('Idle'), armor);
  if (who) dressCharacter(inner, mixer, actions.get('Idle'), name, who);
  inner.traverse(o => { const mm = (o as THREE.Mesh).material; if (mm && !Array.isArray(mm)) wetLit(mm); }); // під дощем бійці й прибульці мокро блищать
  if (name === 'Enemy') inner.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return; const mm = m.material as THREE.MeshStandardMaterial;
    if (m.userData?.gearMerged) mm.emissive?.setHex(0x161a24);
    if ((m.userData?.gearMerged && !mm.flatShading) || mm.name === 'Skin') alienSkin(mm); }); // голова й руки «сірого»: живий блиск, прожилки, цятки
  // оружие в руках: детали, хват второй рукой; АГС — отдельная станковая модель
  const rigL = findArm(inner, 'L') ?? undefined, rigR = findArm(inner, 'R') ?? undefined;
  let hold: Hold | undefined, agsRig: Spawned['ags'];
  if (name === 'Soldier' && (weapon === 'AGS' || weapon === 'MORTAR')) {
    const a = weapon === 'AGS' ? makeAgs() : makeMortar(); a.g.scale.setScalar(height / 1.8); a.g.position.z = (weapon === 'AGS' ? 0.35 : 0.2) * height / 1.8; obj.add(a.g);
    agsRig = { hl: a.hl, hr: a.hr };
  } else if (name === 'Enemy' && weapon && rigR) { // у пришельцев — тоже настоящие модели оружия
    const node = inner.getObjectByName(weapon);
    if (node) {
      const act = actions.get('Idle'); if (act) { act.play(); mixer.update(0); }
      inner.updateMatrixWorld(true);
      const f = weaponFrame(node, rigR.wrist.getWorldPosition(new THREE.Vector3()));
      if (f) { mountGun(node, weapon, f, undefined, true, alienGunOf(who?.kind, weapon)); /* прибульці тримають свою зброю — ту саму, що з них випадає */ const g = node.getObjectByName('gun')?.children[0]; if (rigL) hold = makeHold(node, f, g?.userData.body ?? weapon, g?.userData.size as number[] | undefined, height, [rigL, rigR]); }
      if (act) act.stop();
    }
  } else if (name === 'Soldier' && weapon && rigR) {
    const node = inner.getObjectByName(weapon);
    if (node) {
      const act = actions.get('Idle'); if (act) { act.play(); mixer.update(0); }
      inner.updateMatrixWorld(true);
      const f = weaponFrame(node, rigR.wrist.getWorldPosition(new THREE.Vector3()));
      if (f) {
        const lz = !!who?.gear?.includes('laser'); // лазерний цілевказівник — на боковій планці зброї
        const mounted = mountGun(node, weapon, f, { ...att, laser: lz }, false, who?.weapon);
        addWeaponParts(node, mounted ? 'mounted' : weapon, f, mounted ? { mag: att?.mag } : att);
        const g = node.getObjectByName('gun')?.children[0];
        if (rigL) hold = makeHold(node, f, g?.userData.body ?? weapon, g?.userData.size as number[] | undefined, height, [rigL, rigR]);
        if (hold) hold.foot = g?.userData.foot as number | undefined;
      }
      if (act) act.stop();
    }
  }
  { // дрібні статичні меші на одній кістці/вузлі зброї — в один (менше викликів відмальовки)
    inner.updateMatrixWorld(true);
    const parents = new Set<THREE.Object3D>();
    inner.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !m.children.length && m.parent) parents.add(m.parent); });
    for (const p of parents) mergeStatic(p, 2, true);
  }
  if (name === 'Soldier') blinkEyes(inner);
  const arms: THREE.Object3D[] = [];
  inner.traverse(o => { if (/^UpperArm[._]?[LR]$/.test(o.name)) arms.push(o); });
  const neck = inner.getObjectByName('Neck') ?? undefined, torso = inner.getObjectByName('Torso') ?? undefined;
  return { obj, inner, mixer, actions, arms, mod: [...arms, ...(rigL ? [rigL.lower] : []), ...(rigR && (agsRig || hold) ? [rigR.lower] : []), ...(neck ? [neck] : []), ...(torso ? [torso] : [])], neck, torso, look: 0, body: 0, rigL, rigR, hold, pose: { raise: 1, yaw: 0, kick: 0, free: 0, prone: 0, reload: 0 }, ags: agsRig, baseScale: inner.scale.x, armed: !!weapon };
}
