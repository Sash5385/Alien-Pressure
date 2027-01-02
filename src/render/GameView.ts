import { GLASS_SKY } from './wind';
import { uniformOf } from '../game/uniform';
import { catOf, SPEC } from '../game/catalog';
import { weatherNow, weatherOf, type Weather } from '../game/weather';
export { weatherOf, type Weather };
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { STEP, carRoll, isWreck, houseType, type GameState, type Unit } from '../game/types';
import { sillKey, isBraced, bracedAt, unbrace, craterAt, CRATER_MAX, hurtN, launchDrone, buildBags, canBuildBags, alienReactions, barrelAt, BLAST, canLaunch, launch, LAUNCH, type GrenadeResult, canThrow, selfBlast, slowMul, checkEnd, coverSource, faceToward, hitChance, isFlanked, peekTile, isVisible, los, moveRange, throwGrenade, updateVision, type ShotResult } from '../game/combat';
import { roofRain, sfx, setAmbient, setLife, setReverb, type Sfx } from '../audio';
import { Particles, collapseDust, explosionFx, fireEmit } from './fx';
import { DROP_AT, endReload, RELOAD_SECS } from './hold';
import { Litter } from './litter';
import { applyTwoHands, EYE_MATS, gunForWeapon, setWinter, WEATHER_FX, spawnCover, spawnModel, type Spawned } from './models';
import { buildShip } from './ship';
import { FIRE, fireLit, SNOW, snowTop, sway, tickWind, WIND, windBlast, windVec, WET, CLOUD, CLOUD_TEX } from './wind';
import { Leaves } from './leaves';
import { containerGeo, crateGeo, deadGeo, flowerGeo, grassClumpGeo } from './props';
import { lodMeshes, lowGeo, shrubGeo, smoothNormals, stoneGeo, treeGeo, updateLod } from './foliage';
import { ruinWalls } from './ruins';
import { cottage, cottageMaterial, rubbleGeo, WINDOW_GLOW } from './cottage';
import { CAR_KINDS, carGeo, carMaterial, ROAD_WET, ROAD_Y, streetGeo, streetMaterial, streetProps } from './streets';
import { addFacade, facadeOn } from './facade';
import { bareMaterial, clods, craterGeo, craterMaterial, groundLitter, pathStones, wellGeo, yard } from './yard';
import { buildInterior } from './interior';
import { shorePlants, waterMaterial } from './lake';
import { COLLAPSE_SECS, type Fall } from './collapse';
import { buildFarTrees, buildOutskirts, OUT_Y, VIEW } from './outskirts';
import { compactGroups, mergeStatic } from './merge';
import { buildBuilding, lampParts, setWeatherVisuals, showFloors, STOREY, type BuildingObj } from './buildings';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { reachable, findPath } from '../game/pathfinding';
import { CD_PER_AP, orderAttack, orderMove, quickAct, tapSoldier } from '../game/rt';
import { bldgAt, coverAt, flOf } from '../game/floors';
import { encumbrance } from '../game/inventory';
import { SMOKE, throwSmokeKind, type SmokeId } from '../game/smoke';
import { lootModel } from './lootModels';
import { alienGunOf } from './alienGuns';
import { isAlienWeapon } from '../game/weapons';
/** Деталі дерев у шейдері: на бурій корі — вертикальні борозни й лишайник, у зеленій кроні — купки листя зі світлішими краями й тінню всередині. */
function treeDetail(mat: THREE.MeshStandardMaterial) {
  const prev = mat.onBeforeCompile, pk = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => { prev.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTD = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTD; float tdh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}\nfloat tdn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(tdh(i),tdh(i+vec3(1,0,0)),f.x),mix(tdh(i+vec3(0,1,0)),tdh(i+vec3(1,1,0)),f.x),f.y),mix(mix(tdh(i+vec3(0,0,1)),tdh(i+vec3(1,0,1)),f.x),mix(tdh(i+vec3(0,1,1)),tdh(i+vec3(1,1,1)),f.x),f.y),f.z);}')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 c = diffuseColor.rgb; float bark = smoothstep(.0, .06, c.r - c.g), leaf = smoothstep(.0, .06, c.g - c.r - .02);
  float an = atan(vTD.z, vTD.x), gr = tdn(vec3(an * 5., vTD.y * 1.2, 0.)) * .6 + tdn(vec3(an * 14., vTD.y * 3., 2.)) * .4; // борозни кори
  float lich = smoothstep(.62, .75, tdn(vTD * 6.)) * step(vTD.y, 1.2);
  c = mix(c, c * (.62 + .55 * gr) + vec3(.05, .08, .02) * lich, bark);
  float cl = tdn(vTD * 4.2), fine = tdn(vTD * 17.); // купки листя і дрібні листки
  c = mix(c, c * (.6 + .75 * cl) * (.85 + .3 * fine) + vec3(.03, .05, -.01) * smoothstep(.65, .8, cl), leaf);
  diffuseColor.rgb = c; }`);
  };
  mat.customProgramCacheKey = () => pk + '|tdet';
}
const ALIEN_GLOW: Record<string, number> = { blaster: 0x6cf0ff, pulse: 0x5ff6d8, laser: 0xff4f6e, plasma: 0xb07bff };
import { nodeOf } from '../game/catalog';

let TS = 1; // масштаб времени (реальный режим: ×0.5 / ×1)
export const setTimeScale = (x: number) => { TS = x; };
const PRONE_AXIS = 1, PRONE_ANG = -1.45; // руки лёжа: ось (в системе модели) и угол

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms / TS));
const SPEED = 3.6; // клеток в секунду (было 6,5 — медленнее по просьбе)
const BULLET_SPEED = 18; // клеток/с: пулю видно в полёте (было 60)
const BURST_GAP = 190; // мс между патронами очереди (было 75)
const ALIEN_SPEED = 2.2; // пришельцы идут медленнее, чтобы их ход было видно
const craterR = (r: number) => 1.55 * Math.max(0.7, Math.min(1.5, r / BLAST));
const nhash = (a: number, b: number) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const vnoise = (x: number, y: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (nhash(xi, yi) * (1 - sx) + nhash(xi + 1, yi) * sx) * (1 - sy) + (nhash(xi, yi + 1) * (1 - sx) + nhash(xi + 1, yi + 1) * sx) * sy;
};
const CRAWL = 1.1; // ползком лёжа
const ROLLING = new Set<number>(); // бойцы в перекате: движутся быстро
const speedOf = (u?: Unit) => (u && ROLLING.has(u.id) ? 7.5 : u?.team === 'alien' ? ALIEN_SPEED : u?.stance === 'prone' ? CRAWL : u?.stance === 'kneel' ? 1.9 : SPEED * (1 - 0.3 * (u ? encumbrance(u) : 0)));

interface Float { sprite: THREE.Sprite; t: number }
/** Площина туману війни: над полем — за даними, за краєм темрява розчиняється за 16 клітинок (без прямокутного обрізу). */
function fogGeo(n: number) {
  const g = new THREE.PlaneGeometry(1, 1, 3, 3), p = g.attributes.position, uv = g.attributes.uv, c = new Float32Array(64), at = [-16, 0, n, n + 16];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = j * 4 + i, x = at[i], y = at[j]; p.setXYZ(k, x - n / 2, n / 2 - y, 0); uv.setXY(k, Math.max(0, Math.min(1, x / n)), Math.max(0, Math.min(1, 1 - y / n))); c.set([1, 1, 1, i % 3 && j % 3 ? 1 : 0], k * 4); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g;
}
/** Площина димки: повна сила над полем, сходить нанівець за його краєм (без прямокутного обрізу). */
function mistGeo(w: number, h: number, n: number) {
  const g = new THREE.PlaneGeometry(w, h, 24, 24), p = g.attributes.position, c = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { const d = Math.hypot(Math.max(0, Math.abs(p.getX(i)) - n / 2), Math.max(0, Math.abs(p.getY(i)) - n / 2)); c.set([1, 1, 1, Math.max(0, 1 - d / 26)], i * 4); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g;
}
export const WEATHER_NAME: Record<Weather, string> = { clear: 'ясно', rain: '☔ дощ', fog: '🌫 туман', dusk: '🌆 сутінки', dawn: '🌅 світанок', night: '🌙 ніч', snow: '❄ сніг' };
/** Погода миссии: чисто визуальная, зависит от номера миссии и локации. */

const SKY: Record<string, { top: number; mid: number; hor: number; sun: number; cc: number; cloud: number; stars: number; dir: [number, number, number] }> = {
  clear: { top: 0x2f6fc4, mid: 0x6fa8e0, hor: 0xbcd8ee, sun: 0xfff0c0, cc: 0xffffff, cloud: 0.55, stars: 0, dir: [0.5, 0.55, 0.3] },
  dawn: { top: 0x3c5a98, mid: 0xd89a9a, hor: 0xffc08a, sun: 0xffa060, cc: 0xffd0b0, cloud: 0.5, stars: 0, dir: [0.9, 0.12, 0.1] },
  dusk: { top: 0x24244e, mid: 0xa85c70, hor: 0xf08c50, sun: 0xff7040, cc: 0xe0a090, cloud: 0.5, stars: 0, dir: [-0.9, 0.1, 0.2] },
  night: { top: 0x040818, mid: 0x0a1430, hor: 0x16223a, sun: 0x8aa6ff, cc: 0x1a2540, cloud: 0.25, stars: 1, dir: [-0.4, 0.55, -0.3] },
  rain: { top: 0x545d69, mid: 0x76808a, hor: 0x939ca5, sun: 0x000000, cc: 0x6a727c, cloud: 1, stars: 0, dir: [0.5, 0.55, 0.3] },
  snow: { top: 0x8e98a6, mid: 0xaab2bc, hor: 0xc4ccd6, sun: 0x302c28, cc: 0xb8c0ca, cloud: 0.95, stars: 0, dir: [0.5, 0.45, 0.3] },
  fog: { top: 0xa0aaa7, mid: 0xa5afac, hor: 0xaab4b1, sun: 0x000000, cc: 0xb4bcb9, cloud: 0.1, stars: 0, dir: [0.5, 0.55, 0.3] },
};

/** Освещение по времени суток: ключевые кадры (параметры солнца, неба, дымки, ночи). */
const LIGHT: Record<string, { exp: number; sun: number; sunI: number; hemi: number; fogTo: number | null; fogAmt: number; near: number | null; far: number | null; off: [number, number, number]; night: number }> = {
  clear: { exp: 3.5, sun: 0xfff0d0, sunI: 2.0, hemi: 1.3, fogTo: null, fogAmt: 0, near: null, far: null, off: [14, 30, 8], night: 0 },
  dawn: { exp: 3.0, sun: 0xffb070, sunI: 1.8, hemi: 1.0, fogTo: 0xd9a07a, fogAmt: 0.45, near: null, far: null, off: [34, 11, 6], night: 0.25 },
  dusk: { exp: 3.05, sun: 0xff9a60, sunI: 1.85, hemi: 1.2, fogTo: 0x4a3a50, fogAmt: 0.5, near: null, far: null, off: [-30, 12.5, 9], night: 0.3 },
  night: { exp: 2.2, sun: 0x8aa6ff, sunI: 0.7, hemi: 0.68, fogTo: 0x0c1424, fogAmt: 0.8, near: 10, far: 60, off: [-12, 26, -10], night: 1 },
};
const TOD_KEYS: [number, string][] = [[0, 'night'], [0.2, 'night'], [0.27, 'dawn'], [0.37, 'clear'], [0.63, 'clear'], [0.73, 'dusk'], [0.81, 'night'], [1, 'night']];

/** Кольорокорекція без окремого проходу (для телефонів): Neutral + насиченість і м'яка S-крива прямо в шейдері матеріалу; рахуємо в sRGB (як прохід на «високій»), плюс легка повітряна димка — замість світіння (bloom) високої. */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { vec3 c = pow( clamp( NeutralToneMapping( color ), 0.0, 1.0 ), vec3( 1.0 / 2.2 ) ); float l = dot( c, vec3( 0.299, 0.587, 0.114 ) ); c = clamp( mix( vec3( l ), c, 1.12 ), 0.0, 1.0 ); c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.22 ); { float gr = smoothstep( 0.04, 0.28, c.g - max( c.r, c.b ) ); c = mix( c, mix( vec3( l ), c, 0.8 ) * vec3( 1.05, 1.0, 0.9 ), gr * 0.65 ); } c += vec3( 0.1, 0.07, 0.17 ) * ( 1.0 - c ); float pk = max( color.r, max( color.g, color.b ) ); if ( pk > 0.9 ) { vec3 hue = pow( color / pk, vec3( 1.0 / 2.2 ) ); c = mix( c, mix( hue, vec3( 1.0 ), 0.25 ), smoothstep( 0.9, 2.4, pk ) * 0.7 ); } return pow( c, vec3( 2.2 ) ); }'); // яскраве (пересвічене) — насиченим кольором, а не білим: світіння без bloom
type Quality = 'high' | 'mid' | 'low';
const RIM = { value: 0.3 }; // сила обвідки бійців
const SHROUD = { value: 0 }; // 0..1: наскільки темрява/туман ховає тіла прибульців здалеку
const SUN_RIM = { dir: { value: new THREE.Vector3(0, 1, 0) }, col: { value: new THREE.Color() }, amt: { value: 0 } }; // контрове світло: краї фігур сяють, коли сонце позаду
const GROUND_CLOUD = { value: 0 }; // скільки хмар (0–1): по землі пливуть їхні тіні
const FROST = { value: 0 }; // 0…1 — іній на землі (світанок)
const DEW = { value: 0 }; // 0…1 — роса на траві (світанок)
const GROUND_SKY = { value: new THREE.Color(0x9fb6c8) }; // колір неба для відбиття в калюжах
const GROUND_SNOW = { value: 0 }; // 1 — сніг: земля біла плямами
const GROUND_WET = { value: 0 }; // 1 — дощ: земля блищить, у калюжах кола від крапель

/** Точка на ламаній за довжиною дуги p, усереднена у вікні ±L (на кінцях вікно звужується, тож старт і фініш точні). */
function smoothPath(P: { x: number; z: number }[], cum: number[], p: number, L: number): [number, number] {
  const end = cum[cum.length - 1]; p = Math.min(end, Math.max(0, p)); const l = Math.min(L, p, end - p);
  let sx = 0, sz = 0, j = 0; const N = 9;
  for (let i = 0; i < N; i++) { const a = p - l + (2 * l * i) / (N - 1); while (j < cum.length - 2 && cum[j + 1] < a) j++; while (j > 0 && cum[j] > a) j--; const seg = cum[j + 1] - cum[j], k = seg > 1e-6 ? (a - cum[j]) / seg : 0; sx += P[j].x + (P[j + 1].x - P[j].x) * k; sz += P[j].z + (P[j + 1].z - P[j].z) * k; }
  return P.length < 2 ? [P[0].x, P[0].z] : [sx / N, sz / N];
}
export class GameView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private ray = new THREE.Raycaster();
  private ground: THREE.Mesh;
  private coverMeshes = new Map<string, THREE.Object3D>();
  private coverBatches: THREE.InstancedMesh[] = []; private batchDirty = false; private frameNo = 0; // однакові укриття малюються одним викликом
  private shared = new Map<string, THREE.Material | THREE.BufferGeometry>();
  private sharedMat(k: string, make: () => THREE.Material) { let m = this.shared.get('m' + k) as THREE.Material | undefined; if (!m) { m = fireLit(snowTop(make())); this.shared.set('m' + k, m); } return m; }
  private sharedGeo(k: string, make: () => THREE.BufferGeometry) { let g = this.shared.get('g' + k) as THREE.BufferGeometry | undefined; if (!g) { g = make(); this.shared.set('g' + k, g); } return g; }
  private fogData!: Uint8Array;
  private fogTex!: THREE.DataTexture; private fogPlane!: THREE.Mesh;
  private unitMeshes = new Map<number, THREE.Object3D>();
  private rigs = new Map<number, Spawned>();
  private breathK = new Map<number, number>(); private puffs: THREE.Sprite[] = []; private puffTex?: THREE.Texture;
  /** Видих на морозі: біла хмаринка перед обличчям росте, пливе вперед-угору й тане. Меші з пулу (до 14). */
  private breath(sp: Spawned, m: THREE.Object3D) {
    let o = this.puffs.find(q => !q.visible);
    if (!o) { if (this.puffs.length >= 14) return;
      if (!this.puffTex) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); this.puffTex = new THREE.CanvasTexture(cv); }
      o = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffTex, color: 0xeef3f8, transparent: true, opacity: 0, depthWrite: false })); o.renderOrder = 7; o.userData.keep = true; this.scene.add(o); this.puffs.push(o); }
    const p = sp.neck!.getWorldPosition(new THREE.Vector3()), f = m.rotation.y + sp.look * 0.8, fx = Math.sin(f), fz = Math.cos(f), mesh = o, mat = o.material as THREE.SpriteMaterial;
    p.x += fx * 0.14; p.z += fz * 0.14; p.y += 0.04; mesh.position.copy(p); mesh.visible = true;
    void this.tween(1300, k => { mesh.position.set(p.x + fx * k * 0.22, p.y + k * 0.12, p.z + fz * k * 0.22); mesh.scale.setScalar(0.04 + k * 0.12); mat.opacity = 0.6 * Math.sin(Math.min(1, k * 1.3) * Math.PI) * (1 - k * 0.5); }).then(() => { mesh.visible = false; });
  }
  private dirt = new Map<number, THREE.Vector3>(); // бруд на формі кожного бійця за цю місію
  private leaves: Leaves | null = null;
  private mistTex: THREE.CanvasTexture | null = null;
  private skyMesh: THREE.Mesh | null = null;
  private sunOff = new THREE.Vector3(14, 30, 8); // смещение солнца от центра камеры: длина и направление теней
  private skyU: { top: { value: THREE.Color }; mid: { value: THREE.Color }; hor: { value: THREE.Color }; sunDir: { value: THREE.Vector3 }; sunCol: { value: THREE.Color }; cloudCol: { value: THREE.Color }; cloud: { value: number }; stars: { value: number }; uTime: { value: number } } | null = null;
  private fogInit = false;
  private middle = false;
  /** Колесо зажато / отпущено: в реальном времени пока зажато — время стоит. */
  onMiddle?: (down: boolean) => void;
  private recoil = new Map<number, number>();
  private rolls = new Map<number, { t0: number; dur: number }>();
  private emerges = new Map<number, number>(); // пришелец вылезает из ямы: время начала
  private prints: { m: THREE.Mesh; t0: number }[] = [];
  private printSide = 0;
  private printGeo = new THREE.CircleGeometry(0.07, 8);
  /** Відбиток підошви для показу шляху: носок, підбор, протектор. */
  private pathGeo = (() => { const g = new THREE.PlaneGeometry(0.095, 0.2); g.rotateX(-Math.PI / 2); return g; })(); // сліди-підказка шляху: дрібніші за справжні
  private bootGeo = (() => { const g = new THREE.PlaneGeometry(0.14, 0.29); g.rotateX(-Math.PI / 2); return g; })();
  private bootTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d')!;
    x.fillStyle = '#fff';
    x.beginPath(); x.ellipse(32, 40, 26, 38, 0, 0, Math.PI * 2); x.fill(); // носок
    x.beginPath(); x.ellipse(32, 104, 19, 21, 0, 0, Math.PI * 2); x.fill(); // підбор
    x.globalCompositeOperation = 'destination-out'; x.lineWidth = 5;
    for (const y of [16, 30, 44, 58, 98, 110]) { x.beginPath(); x.moveTo(4, y); x.lineTo(60, y); x.stroke(); } // протектор
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
  })();
  private bootMat = new Map<number, THREE.MeshBasicMaterial>();
  /** Шлях відбитками чобіт (по черзі ліва/права) замість лінії. */
  private bootPath(pts0: THREE.Vector3[], color: number, opacity: number) {
    const cum = [0]; for (let i = 1; i < pts0.length; i++) cum.push(cum[i - 1] + pts0[i].distanceTo(pts0[i - 1]));
    const pts: THREE.Vector3[] = [], L = cum[cum.length - 1], n = Math.max(1, Math.ceil(L / 0.2)); // слід ляже тією ж згладженою лінією, якою піде боєць
    for (let i = 0; i <= n; i++) { const p = L * i / n, q = smoothPath(pts0, cum, p, 0.9), j = Math.min(pts0.length - 1, Math.round(p)); pts.push(new THREE.Vector3(q[0], pts0[j].y, q[1])); }
    let mat = this.bootMat.get(color);
    if (!mat) { mat = new THREE.MeshBasicMaterial({ map: this.bootTex, color, transparent: true, opacity: opacity * 0.8, depthWrite: false, depthTest: false }); /* поверх трави: шлях видно навіть у густій траві */ this.bootMat.set(color, mat); }
    const steps: { x: number; y: number; z: number; a: number }[] = [];
    const STEP = 0.34; let carry = STEP * 0.6;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1], p1 = pts[i], dx = p1.x - p0.x, dz = p1.z - p0.z, len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const a = Math.atan2(dx, dz);
      for (let d = carry; d <= len; d += STEP) { const k = d / len; steps.push({ x: p0.x + dx * k, y: p0.y + (p1.y - p0.y) * k, z: p0.z + dz * k, a }); carry = d + STEP - len; }
      if (carry > len) carry -= len;
    }
    const m = new THREE.InstancedMesh(this.pathGeo, mat, Math.max(1, steps.length));
    m.count = steps.length;
    const o = new THREE.Object3D();
    steps.forEach((st, i) => {
      const side = i % 2 ? 1 : -1, nx = Math.cos(st.a) * 0.06 * side, nz = -Math.sin(st.a) * 0.06 * side; // зсув уліво/вправо від осі руху
      o.position.set(st.x + nx, st.y, st.z + nz); o.rotation.set(0, st.a + Math.PI, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    });
    m.frustumCulled = false; m.renderOrder = 2;
    return m;
  }
  /** Звільняє ресурси підсвітки перед перебудовою: кільця й матеріали створюються щоразу, спільні геометрії/матеріали лишаємо. */
  private dropBoots(g: THREE.Object3D) {
    const sharedGeo = new Set<THREE.BufferGeometry>([this.bootGeo, this.pathGeo, this.barGeo, ...this.tileGeos.values()]);
    const sharedMat = new Set<THREE.Material>([this.barFull, this.barHalf, this.barTrench, ...this.bootMat.values()]);
    for (const c of g.children) {
      const m = c as THREE.Mesh;
      if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose();
      if (m.geometry && !sharedGeo.has(m.geometry)) m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const q of mats) if (!sharedMat.has(q)) q.dispose();
    }
  }
  /** Цели, по которым уже посчитан урон, но снаряд ещё в полёте: гибель и падение показываем только при попадании. */
  private held = new Map<number, number>();
  private heldT = new Map<number, number>(); // коли ціль «притримали» до влучання
  private hold(ids: number[]) { for (const i of ids) { this.held.set(i, (this.held.get(i) ?? 0) + 1); this.heldT.set(i, performance.now()); } setTimeout(() => { if (!this.disposed && ids.some(i => this.held.has(i))) this.syncUnits(); }, 3700); }
  private release(ids: number[]) { for (const i of ids) { const n = (this.held.get(i) ?? 1) - 1; if (n <= 0) this.held.delete(i); else this.held.set(i, n); } }
  private hitIds(r: GrenadeResult): number[] { return [...r.hits.map(h => h.id), ...r.chain.flatMap(c => this.hitIds(c))]; }
  private gaze = new Map<number, { tid: number; until: number }>();
  private treeSpots: { x: number; z: number; y: number; k: string }[] = [];
  private anim = new Map<number, string>();
  private dying = new Set<number>();
  private corpses = new Map<number, THREE.Object3D>(); // трупы остаются на карте
  private clock = new THREE.Clock();
  private goals = new Map<number, THREE.Vector3>();
  /** Рух навпростець: пройдені клітинки, поточна й наступні — фігура йде згладженою лінією, а гра рахує клітинки як і раніше. */
  private trails = new Map<number, { past: THREE.Vector3[]; goal: THREE.Vector3; gk: string; fk: string; fut: THREE.Vector3[]; P: THREE.Vector3[]; cum: number[]; p: number; yaw?: number }>();
  private walkTrail(id: number, u: Unit, g: THREE.Vector3, m: THREE.Object3D) {
    const s = this.state, fl = flOf(u), gk = `${g.x.toFixed(2)},${g.z.toFixed(2)},${fl}`;
    let t = this.trails.get(id), dirty = false;
    if (!t || t.gk !== gk) {
      if (t && Math.hypot(g.x - t.goal.x, g.z - t.goal.z) < 1.5 && t.gk.endsWith(',' + fl)) t.past.push(t.goal);
      else t = { past: [new THREE.Vector3(m.position.x, 0, m.position.z)], goal: g, gk, fk: '', fut: [], P: [], cum: [], p: 0 };
      t.goal = g.clone(); t.gk = gk; dirty = true; this.trails.set(id, t);
      while (t.past.length > 3) { t.p -= Math.hypot(t.past[1].x - t.past[0].x, t.past[1].z - t.past[0].z); t.past.shift(); }
      t.p = Math.max(0, t.p);
    }
    const d = u.dest, onCell = Math.abs(g.x - u.x - 0.5) < 0.01 && Math.abs(g.z - u.y - 0.5) < 0.01;
    const fk = d && onCell && (d.fl ?? 0) === fl ? `${u.x},${u.y},${d.x},${d.y}` : '';
    if (fk !== t.fk) {
      t.fk = fk; dirty = true;
      const path = !fk ? [] : s.huge && fl === 0 ? (u.route ?? []).slice(0, 4) : findPath(s, u.x, u.y, d!.x, d!.y, 40, fl).slice(0, 4);
      t.fut = path.map(([x, y]) => new THREE.Vector3(x + 0.5, 0, y + 0.5));
    }
    if (dirty) { t.P = [...t.past, t.goal, ...t.fut]; t.cum = [0]; for (let i = 1; i < t.P.length; i++) t.cum.push(t.cum[i - 1] + Math.hypot(t.P[i].x - t.P[i - 1].x, t.P[i].z - t.P[i - 1].z)); }
    return t;
  }
  private highlight = new THREE.Group();
  private floats: Float[] = [];
  private tweens: { t: number; dur: number; fn: (k: number) => void; done: () => void }[] = [];
  private lastPos = new Map<number, string>();
  private blast!: THREE.Mesh;
  private sun!: THREE.DirectionalLight;
  private composer: EffectComposer | null = null;
  private heat: ShaderPass | null = null;
  private quality: Quality = 'high';
  private autoCam = true;
  private focus: THREE.Vector3 | null = null;
  private vel = new Map<number, number>();
  private dpr = 1;
  private ft = 0.016;
  private frames = 0;
  private beaconMeshes = new Map<string, THREE.Object3D>();
  private mineMeshes = new Map<string, THREE.Object3D>();
  private trenchMeshes = new Map<string, THREE.Object3D>();
  private trenchSig = '';
  private bridgeMeshes = new Map<string, THREE.Object3D>();
  private houseMeshes = new Map<number, { g: THREE.Object3D; hs: { x: number; y: number; w: number; h: number }; hp: number; m: THREE.Mesh; split?: () => THREE.Mesh }>();
  private boom = new THREE.Vector3(); // останній вибух: звідти летять уламки будинків
  private waterMat?: THREE.MeshStandardMaterial;
  // состояние для звуков: по изменениям определяем перезарядку, лечение, стойку и т.д. (в т.ч. у ИИ)
  private sndReady = false;
  private lastAmmo = new Map<number, number>();
  private lastHp = new Map<number, number>();
  private lastBleed = new Map<number, boolean>();
  private lastStance = new Map<number, string>();
  private lastOw = new Map<number, boolean>();
  private crumbleAt = 0;
  private barrelMeshes = new Map<string, THREE.Object3D>();
  private fireMeshes = new Map<string, THREE.Group>();
  private dustLight = new THREE.Color(1, 1, 1);
  private fxA = new Particles(2400, true); private fxN = new Particles(1600, false); // вогонь/іскри (світяться) і дим/пил
  private scorchMeshes = new Map<string, THREE.Object3D>();
  private lilies: THREE.Object3D[] = [];
  private cityT = 15;
  private raf = 0;
  private down = { x: 0, y: 0 };

  constructor(private host: HTMLElement, private state: GameState, private onChange: () => void) {
    const n = state.size;
    setWinter(weatherNow(state) === 'snow'); // зимовий камуфляж — до появи бійців
    this.renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true }); // трафарет — для силуетів бійців за стінами
    this.dpr = this.maxDpr();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false; // тіні оновлюємо самі: на телефонній графіці, коли камера стоїть, — через кадр
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping; // сохраняет цвета и светлее, чем ACES
    this.renderer.toneMappingExposure = 3.5;
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x0b0e0c);
    this.scene.fog = new THREE.Fog(0x0b0e0c, 36, Math.max(90, n * 2.4));

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 300);
    this.camera.position.set(n / 2, 10, n - 3); // спочатку дивимось на точку висадки (південь карти), ближче — щоб бійців було видно на телефоні
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    { // старт: камера на загоні (центр бійців), трохи позаду й зверху — загін видно одразу на будь-якому екрані
      const hs = state.units.filter(u => u.team === 'human' && u.hp > 0), k = hs.length || 1;
      const cx = hs.length ? hs.reduce((a, u) => a + u.x, 0) / k + 0.5 : n / 2, cz = hs.length ? hs.reduce((a, u) => a + u.y, 0) / k + 0.5 : n - 6;
      const tz = cz - 5; // ціль трохи попереду загону: видно і бійців, і куди йти
      const tall = host.clientHeight > host.clientWidth * 1.2 ? 1.45 : 1; // телефон портретно: камера далі, щоб увесь загін влазив по ширині
      this.controls.target.set(cx, 0, tz); this.camera.position.set(cx, 11 * tall, tz + 10 * tall);
    }
    this.controls.maxPolarAngle = Math.PI / 2.2;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 64;
    // мышь: ЛКМ с зажимом — сдвиг карты, ПКМ с зажимом — вращение, колесо — масштаб; обычные клики остаются действиями
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: null as unknown as THREE.MOUSE, RIGHT: THREE.MOUSE.ROTATE };
    // тач: один палец двигает карту, два — поворот и масштаб щипком; сдвиг по земле, а не по экрану
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: null as unknown as THREE.TOUCH }; // два пальці — власний жест (twoFingers)
    this.twoFingers();
    this.controls.screenSpacePanning = false;
    this.controls.enableDamping = true;
    this.setCamSens(this.camSens);
    this.controls.dampingFactor = matchMedia('(pointer: coarse)').matches ? 0.06 : 0.08; // на телефоні карта довше «ковзає» після свайпу
    this.host.addEventListener('wheel', e => { // плавний зум колесом: ціль відстані, камера доїжджає до неї (OrbitControls зумить ривками)
      e.preventDefault(); e.stopPropagation();
      const d = this.camera.position.distanceTo(this.controls.target);
      this.zoomGoal = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, (this.zoomGoal ?? d) * Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0022 * this.camSens)));
    }, { capture: true, passive: false });
    this.controls.addEventListener('start', () => { this.focus = null; this.dragging = true; });
    this.controls.addEventListener('end', () => { this.dragging = false; });

    this.hemi = new THREE.HemisphereLight(0xc2d0e0, 0x5a5040, 1.3);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.0);
    this.sun = sun;
    sun.position.set(n, 20, n * 0.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
    const c = sun.shadow.camera;
    c.left = -30; c.right = 30; c.top = 30; c.bottom = -30; c.far = 140; // тень только вокруг камеры
    sun.target.position.set(n / 2, 0, n - 13);
    this.scene.add(sun, sun.target);

    // земля — ступенчатый рельеф (геометрия строится в buildTerrain)
    this.ground = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, side: THREE.DoubleSide }));
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    this.fogData = new Uint8Array(n * n * 4);
    this.fogTex = new THREE.DataTexture(this.fogData, n, n, THREE.RGBAFormat);
    this.fogTex.minFilter = this.fogTex.magFilter = THREE.LinearFilter;
    const fog = new THREE.Mesh(
      fogGeo(n),
      new THREE.MeshBasicMaterial({ vertexColors: true, map: this.fogTex, transparent: true, depthWrite: false }),
    );
    fog.rotation.x = -Math.PI / 2;
    fog.position.set(n / 2, 4.2, n / 2);
    this.setQuality((() => { try { const q = localStorage.getItem('alien-pressure:gfx'); if (q === 'high' || q === 'mid' || q === 'low') return q; } catch { /* ignore */ } return matchMedia('(pointer: coarse)').matches ? 'mid' : 'high'; })(), false);
    try { this.autoCam = localStorage.getItem('alien-pressure:cam') !== 'manual'; } catch { /* ignore */ }
    fog.renderOrder = 5; this.fogPlane = fog;
    this.scene.add(fog);

    this.blast = new THREE.Mesh(
      new THREE.RingGeometry(BLAST - 0.08, BLAST, 40),
      new THREE.MeshBasicMaterial({ color: 0xff4422, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    this.blast.rotation.x = -Math.PI / 2;
    this.blast.position.y = 0.03;
    this.blast.visible = false;
    this.scene.add(this.blast);

    this.buildTerrain();
    this.applyWeather();
    this.buildCover();
    this.leaves = new Leaves(this.scene, (x, z) => this.hs(x, z));
    this.buildHouses();
    for (const c of this.state.craters ?? []) this.crater(c.x + 0.5, c.y + 0.5, craterR(c.r)); // збережений бій
    this.craterBorn = true;
    this.buildZone();
    this.buildBeacons();
    this.buildBarrels();
    this.buildBridges();
    this.scene.add(this.highlight);
    this.syncUnits(true);

    const el = this.renderer.domElement;
    // долгое нажатие на тач-экране = ПКМ (поворот бойца / отмена гранаты)
    let lp: number | undefined;
    let longFired = false;
    const cancelLp = () => { if (lp) { clearTimeout(lp); lp = undefined; } };
    el.addEventListener('pointerdown', e => {
      if (e.button === 1) { e.preventDefault(); this.middle = true; this.onMiddle?.(true); }
      this.down = { x: e.clientX, y: e.clientY };
      longFired = false;
      cancelLp();
      if (e.pointerType === 'touch' && e.isPrimary) lp = window.setTimeout(() => { longFired = true; lp = undefined; this.rightClick(e); }, 550);
    });
    el.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) >= 8) cancelLp(); });
    el.addEventListener('pointercancel', cancelLp);
    const midUp = () => { if (this.middle) { this.middle = false; this.onMiddle?.(false); } };
    addEventListener('blur', midUp); this.offs.push(() => removeEventListener('blur', midUp));
    el.addEventListener('pointerup', e => {
      if (e.button === 1) midUp();
      cancelLp();
      if (longFired) { longFired = false; return; }
      if (performance.now() - this.twoAt < 350) return; // палець-опора під час оберту — не тап по карті
      if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) >= 5) return;
      if (e.button === 2) this.rightClick(e);
      else if (e.button === 0) void this.click(e);
    });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.style.userSelect = 'none'; el.style.setProperty('-webkit-touch-callout', 'none'); el.style.setProperty('-webkit-user-select', 'none'); // довге натискання без системного меню й виділення
    el.addEventListener('pointermove', e => this.onHover(e));
    { const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.offs.push(() => ro.disconnect()); }
    this.resize();
    this.flashLight(new THREE.Vector3(), 0xffffff, 1); // лампи спалахів одразу в сцені — перший постріл без перекомпіляції
    this.litter = new Litter(this.scene, this.quality === 'low', (x, z) => { // міст рівний; вода без моста — предмет тоне
      const cx = Math.floor(x), cy = Math.floor(z), wet = this.state.terrain[cy]?.[cx] === 'water';
      return wet ? (this.state.bridges.some(b => b.x === cx && b.y === cy) ? this.hy(cx, cy) + 0.05 : null) : this.hs(x, z);
    });
    void this.renderer.compileAsync(this.scene, this.camera).catch(() => { /* */ }); // шейдери компілюються у фоні (KHR_parallel_shader_compile) — без ривка на першому кадрі
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      const rawDt = this.clock.getDelta();
      if (document.hidden || this.halt) return; // вкладка схована або відкрито повтор — не малюємо
      const dt = Math.min(0.05, rawDt);
      this.perfGovernor(rawDt);
      this.stepRain(dt); this.litter.step(dt * TS); this.fadeFog(dt);
      if (this.skyU) this.skyU.uTime.value = this.clock.elapsedTime;
      this.todT += rawDt; if (this.todT > 0.4) { this.todT = 0; GROUND_SKY.value.copy((this.scene.fog as THREE.Fog).color).lerp(this.hemi.color, 0.4); if (this.skyU) { GLASS_SKY.top.value.copy(this.skyU.top.value).lerp(this.skyU.mid.value, 0.3); GLASS_SKY.hor.value.copy(this.skyU.hor.value); } if (this.state.todOn) this.applyTod(this.state.tod ?? 0.5); if (this.lampLights.length) this.updateLampLights(); this.updateSoundScape(); }
      tickWind(this.clock.elapsedTime); this.updateGrassPush();
      for (const c of this.highlight.children) if (c.userData.pulse) { const k = 0.5 + 0.5 * Math.sin(this.clock.elapsedTime * 4); c.scale.setScalar(1 + 0.12 * k); ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.24 * (1 - k); }
      { const tg = this.controls.target, R = Math.max(24, this.camera.position.distanceTo(tg) * 1.1) + 9; for (const g of this.grassChunks) g.visible = !GROUND_SNOW.value && (g.userData.gc.x - tg.x) ** 2 + (g.userData.gc.y - tg.z) ** 2 < R * R; } // далека трава дрібна — не малюємо
      if (this.state.biome === 'ruins') for (let i = 0; i < this.lampLights.length; i += 2) { const L = this.lampLights[i], b = L.userData.b ?? 0; if (b) L.intensity = b * (Math.random() < 0.025 ? 0.2 : 0.88 + 0.12 * Math.sin(this.clock.elapsedTime * 17 + i * 3)); } // лампи в руїнах мерехтять
      if (this.flashA > 0.005) { this.flashA *= Math.exp(-rawDt * 7); this.flashEl.style.opacity = String(this.flashA); } else if (this.flashA) { this.flashA = 0; this.flashEl.style.opacity = '0'; }
      this.updateFlies();
      if (this.frameNo % 8 === 0) { const cp = this.camera.position, s = this.state; // силует вмикаємо, лише коли між бійцем і камерою висока перешкода (без самоперекриття)
        for (const v of s.units) { if (v.team !== 'human') continue; const r = this.rigs.get(v.id); if (!r) continue;
          let occ = false; if (v.hp > 0 && !this.dying.has(v.id)) { const dx = cp.x - (v.x + 0.5), dz = cp.z - (v.y + 0.5), L = Math.hypot(dx, dz) || 1; for (let k = 0.7; k <= 3.2 && !occ; k += 0.5) { const tx = Math.floor(v.x + 0.5 + dx / L * k), tz = Math.floor(v.y + 0.5 + dz / L * k); if (tx === v.x && tz === v.y) continue; occ = s.cover[tz]?.[tx] === 'full' && s.look[tz]?.[tx] !== 'bush'; } }
          if (r.obj.userData.silOn !== occ) { r.obj.userData.silOn = occ; r.obj.traverse(c => { if (c.userData.sil) c.visible = occ; }); } } }
      FROST.value += ((this.quality === 'low' ? 0 : Math.max(0, this.mistAmt - 0.6) / 0.4) - FROST.value) * Math.min(1, rawDt);
      DEW.value += ((this.quality === 'low' ? 0 : this.mistAmt) - DEW.value) * Math.min(1, rawDt);
      if (this.hoverSq.visible) { const k = 0.5 + 0.5 * Math.sin(this.clock.elapsedTime * 5); this.hoverSq.scale.setScalar(1 + k * 0.05); (this.hoverSq.material as THREE.MeshBasicMaterial).opacity = 0.45 + k * 0.4; }
      WIND.uGust.value += ((this.weatherOn && this.getWeather() === 'rain' ? 1.7 : 1) - WIND.uGust.value) * Math.min(1, rawDt * 0.5);
      if (this.quality !== 'low' && this.weatherOn) { // світлячки вночі над травою; на світанку й заході — пилинки в променях
        const w = this.getWeather(), night = this.nightAmt > 0.55 && w !== 'rain', gold = (w === 'dusk' || w === 'dawn') && this.nightAmt < 0.5;
        if (night || gold) { this.motesT -= dt; if (this.motesT <= 0) { this.motesT = night ? 0.05 : 0.07;
          const tg = this.controls.target, a = Math.random() * 6.283, r = 2 + Math.random() * 11, x = tg.x + Math.cos(a) * r, z = tg.z + Math.sin(a) * r, n = this.state.size;
          if (x > 0 && z > 0 && x < n && z < n) this.fxA.spawn(night
            ? { x, y: this.hs(x, z) + 0.3 + Math.random() * 0.9, z, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.3) * 0.12, vz: (Math.random() - 0.5) * 0.3, size: 0.14, grow: 0, life: 2.6 + Math.random() * 2, c0: 0xd8ff6a, c1: 0x9adf3a, a: 0.9, drag: 0, buoy: 0.02 }
            : { x, y: this.hs(x, z) + 0.4 + Math.random() * 2.2, z, vx: 0.05, vy: 0.02, vz: 0.03, size: 0.05, grow: 0, life: 4, c0: 0xffe0a0, c1: 0xffc070, a: 0.35, drag: 0, buoy: 0, wind: 0.6 }); } }
      }
      if (GROUND_SNOW.value && this.quality !== 'low') { // пара з дихання на морозі: легкий клубок перед обличчям раз на 2–3 с
        this.breathT -= dt;
        if (this.breathT <= 0) { this.breathT = 0.35;
          for (const u of this.state.units) { if (u.hp <= 0 || u.team !== 'human' || Math.random() > 0.18) continue; const m = this.unitMeshes.get(u.id); if (!m || m.position.distanceTo(this.controls.target) > 22) continue;
            const hy = u.stance === 'prone' ? 0.3 : u.stance === 'kneel' ? 1.0 : 1.5, yaw = m.rotation.y;
            this.fxN.spawn({ x: m.position.x + Math.sin(yaw) * 0.22, y: m.position.y + hy, z: m.position.z + Math.cos(yaw) * 0.22, vx: Math.sin(yaw) * 0.3, vy: 0.12, vz: Math.cos(yaw) * 0.3, size: 0.12, grow: 0.5, life: 1.3, c0: 0xe8eef5, c1: 0xffffff, a: 0.35, drag: 1.2, buoy: 0.05, wind: 0.6 }); } }
      }
      if (this.ship) { // корабель: шви мерехтять, з пролому й носа йде дим
        const sh = this.ship, tt = this.clock.elapsedTime; sh.t -= dt;
        for (const m of sh.glows) m.emissiveIntensity = 1.6 + Math.sin(tt * 2.1) * 0.5 + (Math.sin(tt * 17.3) > 0.93 ? 1.2 : 0);
        if (sh.t <= 0) { sh.t = this.quality === 'low' ? 0.5 : 0.18; for (const p of sh.smoke) this.fxN.spawn({ x: p.x + (Math.random() - 0.5) * 0.2, y: p.y, z: p.z + (Math.random() - 0.5) * 0.2, vx: 0, vy: 0.5, vz: 0, size: 0.35, grow: 0.9, life: 4.5, c0: 0x3a3a3a, c1: 0x6a6a6a, a: 0.45, drag: 0.3, buoy: 0.25, wind: 1 }); }
      }
      // гроза під час дощу: подвійний спалах неба й світла, грім із затримкою (наче блискавка за кілька км)
      if (this.weatherOn && this.getWeather() === 'rain') {
        this.boltT -= rawDt;
        if (this.boltT <= 0) { this.boltT = 9 + Math.random() * 16; this.boltAge = 0; const d = 0.6 + Math.random() * 2.2; setTimeout(() => sfx('thunder', { vol: 1.1 - d * 0.25 }), d * 1000); }
      }
      if (this.boltAge < 1) {
        this.boltAge += rawDt; const a = this.boltAge;
        const k = a < 0.07 ? 1 : a < 0.14 ? 0.15 : a < 0.24 ? 0.75 : Math.max(0, 0.75 - (a - 0.24) * 1.6); // спалах, згасання, другий спалах, хвіст
        this.boltLight.intensity = k * (1.6 + this.nightAmt * 1.4);
        if (!this.boltLight.parent) this.scene.add(this.boltLight);
        if (this.boltAge >= 1) this.boltLight.intensity = 0;
      }
      if (!this.state.rt?.paused && this.state.status === 'playing' && (this.creepT -= rawDt) < 0) { // моторошні звуки, коли прибулець підкрався близько
        this.creepT = 5 + Math.random() * 6; const hs = this.state.units.filter(h => h.team === 'human' && h.hp > 0 && !h.down); let best: Unit | null = null, bd = 1e9;
        for (const a of this.state.units) { if (a.team !== 'alien' || a.hp <= 0 || a.down) continue; for (const h of hs) { const d = Math.hypot(a.x - h.x, a.y - h.y); if (d < bd) { bd = d; best = a; } } }
        if (best && bd <= 9) { const m = this.unitMeshes.get(best.id), seen = !!m?.visible; let pan = (Math.random() - 0.5) * 0.8;
          if (seen && m) { const v = m.position.clone().project(this.camera); pan = Math.max(-1, Math.min(1, v.x)); }
          sfx('creep', { vol: 0.35 + 0.65 * (1 - bd / 9), pan, pitch: 0.9 + Math.random() * 0.25 }); } }
      if (this.state.huge && !this.state.rt?.paused && (this.cityT -= rawDt) < 0) { this.cityT = 22 + Math.random() * 30; sfx('cityFar', { pan: Math.random() * 1.6 - 0.8 }); } // порожнє місто зрідка озивається
      if (this.frameNo % 30 === 15 && this.weatherOn && weatherNow(this.state) === 'rain') { // дощ по дахах: гучніше біля будинків
        const s = this.state, tx = Math.floor(this.controls.target.x), tz = Math.floor(this.controls.target.z); let best = 99;
        for (let y = Math.max(0, tz - 8); y <= Math.min(s.size - 1, tz + 8); y += 2) for (let x = Math.max(0, tx - 8); x <= Math.min(s.size - 1, tx + 8); x += 2) { const lk = s.look[y][x]; if (lk === 'house' || lk === 'wall' || lk === 'window') best = Math.min(best, Math.hypot(x - tx, y - tz)); }
        roofRain(Math.max(0, 1 - best / 9));
      }
      if (this.frameNo % 30 === 0) { const k = 2 + 3 * this.nightAmt; for (const em of EYE_MATS) em.emissiveIntensity = k; } // очі прибульців яскравіші вночі
      if (this.state.status === 'won' && !this.cheered) { this.cheered = true; let i = 0; for (const v of this.state.units) if (v.team === 'human' && v.hp > 0 && !v.down) this.play(v.id, i++ % 2 ? 'Yes' : 'Wave'); } // перемога: загін радіє
      if (this.frameNo % 30 === 0) for (const v of this.state.units) if (v.team === 'alien' && v.hp > 0 && !v.alert && this.anim.get(v.id) === 'Idle' && Math.random() < 0.06 && this.unitMeshes.get(v.id)?.visible) this.play(v.id, 'No', true); // прибулець у спокої крутить головою — принюхується
      for (const v of this.state.units) { if (v.team !== 'alien' || v.kind !== 'commander' || v.hp <= 0) continue; if (v.alert && !this.waved.has(v.id) && isVisible(this.state, v)) { this.waved.add(v.id); this.play(v.id, 'Wave', true); } } // командир прибульців махає — підганяє своїх
      this.eyeGlints();
      RIM.value = 0.22 + 0.6 * this.nightAmt; SHROUD.value = Math.max(Math.min(1, Math.max(0, this.nightAmt - 0.45) * 2) * 0.92, this.getWeather() === 'fog' ? 0.8 : 0);
      { const d = SUN_RIM.dir.value.copy(this.sun.position).sub(this.sun.target.position).normalize(), low = 1 - Math.min(1, Math.max(0, (d.y - 0.25) / 0.45)); // що нижче сонце, то яскравіший контур
        SUN_RIM.amt.value = this.quality === 'low' ? 0 : this.sun.intensity * 0.6 * low * (1 - this.nightAmt * 0.9) * (this.getWeather() === 'fog' || this.getWeather() === 'rain' ? 0.3 : 1);
        d.transformDirection(this.camera.matrixWorldInverse); SUN_RIM.col.value.copy(this.sun.color); } if (!this.state.huge) this.updateMist();
      CLOUD.value = GROUND_CLOUD.value = (this.skyU?.cloud.value ?? 0) * (1 - this.nightAmt) * (this.getWeather() === 'rain' || this.getWeather() === 'fog' ? 0.3 : 1);
      this.dustLight.set(0xffffff).lerp(this.sun.color, 0.35).multiplyScalar(1 - 0.62 * this.nightAmt); this.fxN.light.copy(this.dustLight); // дим і пил: темніші вночі, теплі на заході
      if (this.state.huge) { if (this.skyMesh) this.skyMesh.position.set(this.controls.target.x, 0, this.controls.target.z); this.hugeT += rawDt; if (this.hugeT > 0.15) { this.hugeT = 0; this.updateHuge(); this.updateFacades(); } }
      if (this.prints.length) { const now = this.clock.elapsedTime; this.prints = this.prints.filter(p => { const k = (now - p.t0) / (GROUND_SNOW.value ? 130 : 40); if (k >= 1) { this.scene.remove(p.m); (p.m.material as THREE.Material).dispose(); return false; } (p.m.material as THREE.MeshLambertMaterial).opacity = (GROUND_SNOW.value ? 0.55 : 0.38) * (1 - k); return true; }); }
      if (this.leaves) { const tr = this.treeSpots.filter(t => this.coverMeshes.has(t.k)); this.leaves.ambient(dt, this.controls.target.x, this.controls.target.z, tr); this.leaves.update(dt); }
      const byId = new Map<number, Unit>(); for (const v of this.state.units) byId.set(v.id, v); // один прохід замість пошуку для кожного юніта
      const camT = this.controls.target, farR2 = this.state.huge ? 40 * 40 : 1e9;
      this.camera.updateMatrixWorld(); this.frus.setFromProjectionMatrix(this.frusM.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
      this.frameNo = (this.frameNo + 1) % 1024;
      for (const [id, m] of this.unitMeshes) {
        const g = this.goals.get(id);
        const u = byId.get(id);
        if (g && !this.dying.has(id)) {
          // постоянная скорость к цели (без рывков); при большом отставании догоняем быстрее
          const tr = u && u.hp > 0 ? this.walkTrail(id, u, g, m) : null, gi = tr ? tr.past.length : 0;
          const dx = g.x - m.position.x, dz = g.z - m.position.z, dist = tr ? Math.max(0, tr.cum[gi] - tr.p) : Math.hypot(dx, dz);
          // разгон и торможение; бег ускоряется вместе со скоростью
          const vel = this.vel.get(id) ?? 0;
          const want = (dist > 1.6 ? dist * 5 : dist > 0.04 ? speedOf(u) : 0) * TS;
          const nv = vel + (want - vel) * (1 - Math.exp(-(want > vel ? 14 : 22) * dt));
          this.vel.set(id, nv);
          if (dist > 0.001) {
            const fy = tr?.yaw ?? u?.facing ?? 0, turn = u ? Math.abs(Math.atan2(Math.sin(fy - m.rotation.y), Math.cos(fy - m.rotation.y))) : 0; // спершу розвертається, потім іде (без ковзання боком)
            const step = Math.min(dist, nv * dt) * (dist > 1.6 ? 1 : Math.max(0.3, Math.min(1, 1 - (turn - 1.1) / 1.6)));
            if (tr) { // згладжена лінія: середнє точок шляху навколо поточної позиції
              tr.p += step; const q = smoothPath(tr.P, tr.cum, tr.p, 1.35), k = 1 - Math.exp(-30 * dt), ex = q[0] - m.position.x, ez = q[1] - m.position.z;
              if (Math.hypot(ex, ez) > 0.003) tr.yaw = Math.atan2(ex, ez);
              m.position.x += ex * k; m.position.z += ez * k;
            } else { m.position.x += (dx / dist) * step; m.position.z += (dz / dist) * step; }
          }
          m.position.y += (g.y - m.position.y) * (1 - Math.exp(-14 * dt)); // плавный подъём/спуск по рельефу
          const rg = this.rigs.get(id), slow = !!rg?.actions.has('Walk') && u?.stance !== 'prone' && speedOf(u) < 2.5 && dist <= 1.6; // повільно — крок, а не сповільнений біг
          const cur = this.anim.get(id), runA = rg?.actions.get(cur === 'Run_Gun' || cur === 'Walk' ? cur : 'Run');
          if (runA) runA.timeScale = cur === 'Walk' ? Math.max(0.5, nv / 1.5) / slowMul(u!) : (0.6 + nv * 0.18) / slowMul(u!);
          const rn = slow ? 'Walk' : rg?.actions.has('Run_Gun') && rg?.armed ? 'Run_Gun' : 'Run';
          if (dist > 0.12 && rg) this.play(id, rn);
          else if (cur === 'Run' || cur === 'Run_Gun' || cur === 'Walk') this.play(id, 'Idle');
        }
        { // вылезание из ямы: поднимается снизу
          const et = this.emerges.get(id);
          if (et !== undefined) {
            const k = (this.clock.elapsedTime - et) / 0.8;
            if (k >= 1) this.emerges.delete(id); else m.position.y -= (1 - k) * (1 - k) * 0.9;
          }
        }
        { // перекат: кувырок вперёд с небольшим прыжком
          const rl = this.rolls.get(id);
          if (rl) {
            const k = (this.clock.elapsedTime - rl.t0) / rl.dur;
            if (k >= 1) { this.rolls.delete(id); ROLLING.delete(id); m.rotation.x = 0; }
            else { m.rotation.x = Math.PI * 2 * k; m.position.y += Math.sin(Math.PI * k) * 0.35 * dt * 30; }
          }
        }
        const sp = this.rigs.get(id);
        if (sp && u && !this.dying.has(id)) {
          // стойка: колено — клип Duck, лёжа — модель ложится на живот (плавно)
          const wantIdle = u.stance === 'kneel' && sp.actions.has('Kneel') ? 'Kneel' : u.stance === 'kneel' ? 'Duck' : 'Idle';
          const cur = this.anim.get(id);
          if ((cur === 'Idle' || cur === 'Duck' || cur === 'Kneel') && cur !== wantIdle && sp.actions.has(wantIdle)) this.play(id, wantIdle, wantIdle === 'Duck');
          const mv = this.vel.get(id) ?? 0;
          const rl0 = this.reloadAt.get(id), rk = rl0 !== undefined ? rl0 + dt * TS / RELOAD_SECS : 1; if (rl0 !== undefined) { this.dropMag(sp, u, rl0, rk); if (rk >= 1) this.reloadAt.delete(id); else this.reloadAt.set(id, rk); } // перезаряджання: схиляється до магазину
          const tp = (u.stance === 'prone' ? 1.45 : Math.min(0.1, mv * 0.022)) + (rk < 1 && u.stance !== 'prone' ? Math.sin(Math.PI * rk) * 0.1 : 0); // бегущий боец слегка наклоняется вперёд
          sp.inner.rotation.x += (tp - sp.inner.rotation.x) * (1 - Math.exp(-9 * dt));
          const k = Math.max(0, sp.inner.rotation.x - 0.1) / 1.35;
          const tt0 = this.clock.elapsedTime, idle = mv < 0.05;
          const br = idle ? Math.sin(tt0 * 1.9 + id * 1.7) : 0; // дыхание и перенос веса в покое
          sp.inner.scale.setScalar(sp.baseScale * (1 + br * 0.006));
          const limp = u.stance === 'stand' && hurtN(u, 'leg') > 0 ? (idle ? 0.07 : 0.05 + 0.06 * Math.sin(tt0 * 9 + id)) : 0; // поранена нога: накульгує й хилиться набік
          sp.inner.rotation.z += ((idle ? Math.sin(tt0 * 0.9 + id) * 0.02 : 0) + limp - sp.inner.rotation.z) * (1 - Math.exp(-(limp ? 8 : 4) * dt));
          sp.inner.position.z = -0.5 * k;
          { // сошки на упорі: боєць підсувається так, щоб зброя лежала на ящику чи камені
            const q = sp.pose, b = u.brace, on = !!b && idle && rk >= 1 && isBraced(this.state, u) && bracedAt(this.state, u, u.x + Math.sin(u.facing), u.y + Math.cos(u.facing));
            q.rest = (q.rest ?? 0) + (+on - (q.rest ?? 0)) * (1 - Math.exp(-7 * dt)); if (q.rest < 0.004) q.rest = 0;
            const sill = on && !!sillKey(this.state, u, b!.tx, b!.ty), inside = sill && this.state.bidx![u.y * this.state.size + u.x] === this.state.bidx![b!.ty * this.state.size + b!.tx], ah = !sill ? 0.76 : inside ? 1.2 : 0.62; // стіна біля зовнішнього краю клітинки
            if (on) q.top = sill ? this.sillTop(b!.tx, b!.ty, u.fl ?? 0) : this.restTop(b!.tx, b!.ty, b!.tx - u.x, b!.ty - u.y);
            const o = (sp.obj.userData.restOff ??= new THREE.Vector2()) as THREE.Vector2;
            if (on) { const a = q.ahead ?? 0.8, yw = m.rotation.y, wx = (b!.tx - u.x) * ah - Math.sin(yw) * a, wz = (b!.ty - u.y) * ah - Math.cos(yw) * a, l = Math.min(1, (sill ? 0.8 : 0.45) / Math.max(0.01, Math.hypot(wx, wz))); o.set((wx * Math.cos(yw) - wz * Math.sin(yw)) * l, (wx * Math.sin(yw) + wz * Math.cos(yw)) * l); }
            sp.inner.position.x = o.x * q.rest; sp.inner.position.z += o.y * q.rest;
          }
          sp.inner.position.y = 0.16 * k;
          const rc = this.recoil.get(id) ?? 0; // отдача при выстреле
          if (rc > 0) { sp.inner.position.z -= rc * 0.05; sp.inner.position.y += rc * 0.012; this.recoil.set(id, Math.max(0, rc - dt * 9)); }
        }
        if (u) { // плавный поворот по кратчайшей дуге; на ходу — за напрямком руху
          const tr = this.trails.get(id), fy = tr?.yaw !== undefined && (this.vel.get(id) ?? 0) > 0.3 ? tr.yaw : u.facing; if (tr && (this.vel.get(id) ?? 0) <= 0.3) tr.yaw = undefined;
          const d = Math.atan2(Math.sin(fy - m.rotation.y), Math.cos(fy - m.rotation.y));
          m.rotation.y += d * (1 - Math.exp(-10 * dt));
        }
        if (sp?.modBase) { sp.mod.forEach((b, i) => b.quaternion.copy(sp.modBase![i])); sp.modBase = undefined; } // микшер пишет кости только при смене позы
        this.frusS.center.set(m.position.x, m.position.y + 0.8, m.position.z);
        const far = (m.position.x - camT.x) ** 2 + (m.position.z - camT.z) ** 2 > farR2 || !this.frus.intersectsSphere(this.frusS); // далекі й поза кадром — анімуються вчетверо рідше
        if (m.visible && (!far || (this.frameNo + id) % 4 === 0)) this.rigs.get(id)?.mixer.update(dt * TS * (far ? 4 : 1));
        if (sp && u && u.team === 'human' && !far) { // моргання раз на 2–6 с; поранений мружиться, непритомний і загиблий — очі заплющені
          const bl = sp.inner.userData.blink as { value: number } | undefined;
          if (WEATHER_FX.snow.value > 0 && u.hp > 0 && sp.neck && m.visible) { const k2 = Math.floor((this.clock.elapsedTime + id * 0.9) / (2.4 + (id % 7) * 0.2)); if (this.breathK.get(id) !== k2) { this.breathK.set(id, k2); this.breath(sp, m); } } // пара з рота на морозі
          if (bl) { const t = this.clock.elapsedTime + id * 1.7, per = 2 + (id * 37 % 40) / 10, ph = t % per; bl.value = u.hp <= 0 || u.down ? 1 : ph < 0.16 ? Math.sin(ph / 0.16 * Math.PI) : u.hp < u.maxHp * 0.4 ? 0.35 : 0; }
        }
        if (sp && u && u.team === 'human') { // поранення видно на формі: кров і подерта тканина ростуть із втратою здоров'я
          const W = (sp.obj.userData.wounds ??= (() => { const r: { value: number }[] = []; sp.obj.traverse(o => { const mm = (o as THREE.Mesh).material; for (const q of ([] as THREE.Material[]).concat(mm ?? [])) if (q.userData.wound) r.push(q.userData.wound); }); return r; })()) as { value: number }[];
          const want = u.hp <= 0 ? 1 : Math.min(1, Math.max(0, 1 - u.hp / Math.max(1, u.maxHp)) * 1.3);
          for (const w of W) w.value += (want - w.value) * Math.min(1, dt * 3);
          const D = (sp.obj.userData.dirts ??= (() => { const r: THREE.Vector3[] = []; sp.obj.traverse(o => { const mm = (o as THREE.Mesh).material; for (const q of ([] as THREE.Material[]).concat(mm ?? [])) if (q.userData.dirt?.value?.isVector3) r.push(q.userData.dirt.value); }); return r; })()) as THREE.Vector3[];
          if (D.length) { const d = this.dirt.get(id) ?? new THREE.Vector3(), mv = Math.min(1, this.vel.get(id) ?? 0), k = dt * TS; // бруд набирається за місію: з коліна — коліна, лежачи й повзком — живіт, на ходу — гомілки
            if (u.stance === 'kneel') d.x = Math.min(1, d.x + k * 0.05); if (u.stance === 'prone' || u.down) d.y = Math.min(1, d.y + k * (0.04 + mv * 0.1)); d.z = Math.min(0.8, d.z + k * mv * 0.012); if (u.stance === 'prone') d.x = Math.min(1, d.x + k * 0.02);
            this.dirt.set(id, d); for (const v of D) v.copy(d); const B = (sp.obj.userData.dbase ??= (() => { const r: { value: number }[] = []; sp.obj.traverse(o => { const mm = (o as THREE.Mesh).material; for (const q of ([] as THREE.Material[]).concat(mm ?? [])) if (q.userData.dirtBase && typeof q.userData.dirtBase.value === 'number') r.push(q.userData.dirtBase); }); return r; })()) as { value: number }[]; for (const b of B) b.value = m.position.y; }
        }
        if (sp && u && !this.dying.has(id)) { sp.modBase = sp.mod.map(b => b.quaternion.clone()); const pk = Math.max(0, sp.inner.rotation.x - 0.1) / 1.35; if (!sp.hold) this.proneArms(sp, pk); this.lookAtTarget(sp, m, u, id, dt, pk);
          if (sp.hold) { // зброя: піднята до плеча, коли є ціль, засідка або постріл; інакше ствол опущено
            const cur2 = this.anim.get(id), busy = cur2 === 'Punch' || cur2 === 'Wave' || cur2 === 'Yes' || !!u.down, shot = cur2 === 'Idle_Shoot' || cur2 === 'KneelShoot';
            const run = (this.vel.get(id) ?? 0) > 0.4, aim = shot || !run && (sp.aims || u.stance === 'kneel' || !!u.overwatch), q = sp.pose;
            q.raise += (+aim - q.raise) * (1 - Math.exp(-(shot ? 22 : 7) * dt)); q.free += (+busy - q.free) * (1 - Math.exp(-14 * dt));
            q.yaw = Math.max(-0.55, Math.min(0.55, sp.body * 0.75)); q.kick = this.recoil.get(id) ?? 0; q.prone = Math.min(1, pk); q.reload = this.reloadAt.get(id) ?? 0;
          }
          if (m.visible) applyTwoHands(sp); }
        else if (sp?.hold) { endReload(sp.hold); this.reloadAt.delete(id); }
      }
      const tt = this.clock.elapsedTime;
      for (const g of this.fireMeshes.values()) { // полум'я частинками (без окремих ламп: зміна кількості світла гальмує телефон)
        fireEmit(this.fxA, this.fxN, g.position.x, g.position.y, g.position.z, this.quality === 'low' ? dt * 0.45 : this.quality === 'mid' ? dt * 0.75 : dt);
        const at = g.userData.at as number | undefined; if (at !== undefined && !this.state.rt?.paused && tt - (g.userData.alarm ?? -9) > 1.5) { g.userData.alarm = tt; const l = Math.hypot(g.position.x - this.controls.target.x, g.position.z - this.controls.target.z); if (l < 26) sfx('carAlarm', { vol: 1 - l / 28, pan: this.panOf(g.position.x, g.position.z) }); }
        if (at !== undefined) { const left = this.state.rt ? Math.max(0, at - this.state.rt.clock) : 3, k = 0.5 + 0.5 * Math.sin(tt * (left < 2 ? 22 : left < 4 ? 12 : 6)); ((g.children[1] as THREE.Mesh).material as THREE.Material).opacity = 0.35 + 0.6 * k; ((g.children[0] as THREE.Mesh).material as THREE.Material).opacity = 0.08 + 0.16 * k; } // що ближче вибух, то частіше блимає
        // на слабкій графіці — менше частинок
      }
      if (this.embers.length) { const now = this.clock.elapsedTime; this.embers = this.embers.filter(e => { const k = (now - e.t0) / e.life; if (k >= 1) return false; fireEmit(this.fxA, this.fxN, e.x, e.y, e.z, dt * 0.22 * (1 - k) * (this.quality === 'low' ? 0.5 : 1)); return true; }); } // трава тліє після вибуху
      if (!this.fxA.points.parent) this.scene.add(this.fxA.points, this.fxN.points);
      { const h = this.renderer.domElement.height, sc = h * 0.5 / Math.tan((this.camera.fov * Math.PI) / 360), w = windVec(tt); this.fxA.update(dt, w, sc); this.fxN.update(dt, w, sc); }
      { // ветер: пламя наклоняется по ветру, дым сносит и «дышит»
        const w = windVec(tt);
        for (const [k, o] of this.smokeMeshes) {
          const ph = k.length * 1.7, b = o.userData as { bx: number; bz: number };
          o.position.x = b.bx + w.x * 0.22 + Math.sin(tt * 0.7 + ph) * 0.1; o.position.z = b.bz + w.z * 0.22 + Math.cos(tt * 0.6 + ph) * 0.1;
          o.scale.set(1 + Math.sin(tt * 0.9 + ph) * 0.06, 1.1 + Math.sin(tt * 1.1 + ph) * 0.05, 1 + Math.cos(tt * 0.8 + ph) * 0.06);
          if (this.quality !== 'low' && Math.random() < dt * 7) { // завихрення: клуби кружляють навколо хмари й піднімаються
            const an = Math.random() * 6.28, r = 0.55 + Math.random() * 0.35, col = (o.material as THREE.MeshBasicMaterial).color.getHex();
            this.fxN.spawn({ x: o.position.x + Math.cos(an) * r, y: o.position.y - 0.4 + Math.random() * 0.6, z: o.position.z + Math.sin(an) * r, vx: -Math.sin(an) * 0.6, vy: 0.25 + Math.random() * 0.2, vz: Math.cos(an) * 0.6, size: 0.6 + Math.random() * 0.4, grow: 0.5, life: 2.2 + Math.random(), c0: col, a: 0.32, drag: 0.6, wind: 0.5 });
          }
        }
      }
      for (const tw of this.tweens) { tw.t += rawDt * TS; const k = Math.min(1, tw.t / tw.dur); tw.fn(k); if (k >= 1) tw.done(); }
      this.tweens = this.tweens.filter(tw => tw.t < tw.dur);
      for (const f of this.floats) {
        f.t += 0.016; f.sprite.position.y += 0.012;
        (f.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - f.t / 1.1);
      }
      this.floats = this.floats.filter(f => { if (f.t < 1.1) return true; this.scene.remove(f.sprite); const sm = f.sprite.material as THREE.SpriteMaterial; sm.map?.dispose(); sm.dispose(); return false; }); // текстура напису щоразу нова — звільняємо
      if (this.waveMarks) this.waveMarks.children.forEach((c, i) => { const t = this.clock.elapsedTime * 3 + i; if (i % 2) c.position.y += Math.sin(t) * 0.004; else c.scale.setScalar(1 + 0.18 * Math.sin(t)); });
      for (const g of this.lootMeshes.values()) if (!g.userData.still) g.rotation.y += 0.01; else { const b = g.children[0]?.children.find(c => c.userData.badge); if (b) b.position.y = 0.55 + Math.sin(tt * 2.4 + g.position.x) * 0.04; } // речі лежать, значок легенько гойдається
      if (this.mistTex) { this.mistTex.offset.x += rawDt * 0.004; this.mistTex.offset.y += rawDt * 0.0015; }
      this.stepCamera(dt);
      if (!this.twoOn && Math.abs(this.spin) > 0.02) { this.orbit(this.spin * rawDt, 0, 1); this.spin *= Math.exp(-rawDt * 5); }
      this.controls.update(); this.camGuard(); this.fogPlane.position.y = Math.min(4.2, Math.max(this.controls.target.y + 0.4, this.camera.position.y - 1.2)); // туман завжди нижче камери
      VIEW.uFrom.value.set(this.camera.position.x, this.camera.position.z); VIEW.uTo.value.set(this.controls.target.x, this.controls.target.z);
      { // камера и тень не выходят за карту; тень следует за камерой
        const t = this.controls.target, cx = Math.max(0, Math.min(n, t.x)), cz = Math.max(0, Math.min(n, t.z));
        if (cx !== t.x || cz !== t.z) { this.camera.position.x += cx - t.x; this.camera.position.z += cz - t.z; t.x = cx; t.z = cz; }
        // тень: размер охвата следует за высотой камеры, центр привязан к сетке текселей (без мерцания при движении)
        const dist = this.camera.position.distanceTo(t), half = Math.max(22, Math.min(84, dist * 1.15)), sc = this.sun.shadow.camera;
        if (Math.abs(sc.right - half) > half * 0.12) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix(); }
        const q = (2 * sc.right) / this.sun.shadow.mapSize.x, sx = Math.round(t.x / q) * q, sz = Math.round(t.z / q) * q;
        this.sun.position.set(sx + this.sunOff.x, this.sunOff.y, sz + this.sunOff.z);
        this.sun.target.position.set(sx, 0, sz);
        this.sun.target.updateMatrixWorld();
      }
      this.adaptDpr(rawDt);
      const so = this.shake > 0.01 ? this.shakeV.set((Math.random() - 0.5), (Math.random() - 0.5) * 0.6, (Math.random() - 0.5)).multiplyScalar(this.shake * 0.22) : null; // трус камери після вибуху
      if (so) this.camera.position.add(so);
      { const tg = this.controls.target, moved = Math.abs(tg.x - this.shT.x) + Math.abs(tg.z - this.shT.y) > 0.002; this.shT.set(tg.x, tg.z);
        this.renderer.shadowMap.needsUpdate = this.quality === 'high' || moved || this.frameNo % 2 === 0; }
      { // відсвіт вогню: пожежі й свіжі вибухи найближче до камери (до 8); на низькій графіці вимкнено
        const F = FIRE.value, now = this.clock.elapsedTime, tg = this.controls.target, src: [number, number, number, number][] = [];
        if (this.quality !== 'low') { for (const g of this.fireMeshes.values()) src.push([g.position.x, g.position.y + 0.4, g.position.z, 1]);
          for (const e of this.embers) src.push([e.x, e.y + 0.3, e.z, 1.6 * Math.max(0, 1 - (now - e.t0) / e.life)]); }
        src.sort((a, b) => (a[0] - tg.x) ** 2 + (a[2] - tg.z) ** 2 - (b[0] - tg.x) ** 2 - (b[2] - tg.z) ** 2);
        for (let i = 0; i < 8; i++) { const q = src[i]; if (q) F[i].set(q[0], q[1], q[2], q[3] * (0.6 + this.nightAmt * 0.9)); else F[i].w = 0; }
      }
      if (this.composer && this.heat) { // джерела марева: вогонь і свіжі вибухи, у межах екрана
        const u = this.heat.uniforms, H = u.uH.value as THREE.Vector4[], now = this.clock.elapsedTime, v = new THREE.Vector3(); let n = 0;
        u.uT.value = now;
        const add = (x: number, y: number, z: number, s: number) => { if (n >= 6) return; v.set(x, y + 0.6, z).project(this.camera); if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) return;
          const r = Math.min(0.25, 0.9 / Math.max(2, this.camera.position.distanceTo(new THREE.Vector3(x, y, z)))); H[n++].set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, r, s); };
        for (const g of this.fireMeshes.values()) add(g.position.x, g.position.y, g.position.z, 1);
        for (const e of this.embers) add(e.x, e.y, e.z, 1 - (now - e.t0) / e.life);
        for (let i = n; i < 6; i++) H[i].w = 0;
      }
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
      if (so) this.camera.position.sub(so);
      this.shake = Math.max(0, this.shake - rawDt * 2.6);
    };
    loop();
  }

  /** Высота клетки в мире. */
  private bridgeSet: Set<number> | null = null; private bridgeRef: unknown = null; // міст упав → масив новий → перебудувати
  /** Висота землі під предметом розміром r: найвища з кількох точок згладженого рельєфу — на схилі не провалюється. */
  private groundTop(wx: number, wz: number, r = 0.32) {
    let h = this.hs(wx, wz); for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, -r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, r * 0.7]]) h = Math.max(h, this.hs(wx + dx, wz + dz)); return h;
  }
  private hy(x: number, y: number) {
    const n = this.state.size, sg = this.sg;
    const cx = Math.max(0, Math.min(n - 1, Math.floor(x))), cy = Math.max(0, Math.min(n - 1, Math.floor(y)));
    if (this.state.bridges.length) { // міст: рівний настил над водою (інакше «сходи» й дошки під водою) — і для бійців на ньому
      if (!this.bridgeSet || this.bridgeRef !== this.state.bridges) this.bridgeRef = this.state.bridges, this.bridgeSet = new Set(this.state.bridges.map(b => b.y * n + b.x));
      if (this.bridgeSet.has(cy * n + cx)) { const h0 = sg ? sg[(cy + GameView.RIM) * this.sgN + cx + GameView.RIM] : (this.state.height[cy]?.[cx] ?? 0) * STEP; return Math.min(0.12, Math.max(-0.18, h0)); }
    }
    if (sg) return sg[(cy + GameView.RIM) * this.sgN + cx + GameView.RIM];
    return (this.state.height[cy]?.[cx] ?? 0) * STEP;
  }

  /** Висота підвіконня (світова Y). */
  private sillTop(x: number, y: number, f: number): number { const sp = this.state.bldgs![this.state.bidx![y * this.state.size + x] - 1]; return this.hy(sp.x! + (sp.w >> 1), sp.y! + (sp.d >> 1)) + f * STOREY + 0.56; }
  private restTops = new Map<string, number>();
  /** Висота верху ящика чи каменя там, де стоятимуть сошки. */
  private restTop(x: number, y: number, dx: number, dy: number): number {
    const k = `${x},${y}`, id = `${k},${dx},${dy}`, have = this.restTops.get(id); if (have !== undefined) return have;
    const o = this.coverMeshes.get(k), g = this.hy(x, y); let top = g + 0.7;
    if (o) { // найвища точка від ближнього краю до сошок: зброя не провалюється в бортик ящика
      o.updateMatrixWorld(true); const rc = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0); let m = -Infinity;
      for (const a of [0.42, 0.32, 0.22]) { rc.set(new THREE.Vector3(x + 0.5 - dx * a, g + 4, y + 0.5 - dy * a), dn); const ht = rc.intersectObject(o, true)[0]; if (ht) m = Math.max(m, ht.point.y); }
      if (m > -Infinity) top = Math.min(g + 1.1, Math.max(g + 0.3, m));
    }
    this.restTops.set(id, top); return top;
  }
  /** Камень: полное — крупная глыба, половинное — валун. */
  private makeRock(t: 'half' | 'full', x: number, y: number, hash: number): THREE.Object3D {
    const g = new THREE.Group();
    g.position.set(x + 0.5, this.hy(x, y), y + 0.5);
    g.rotation.y = hash;
    const v = hash % 3, moss = this.state.biome !== 'ruins';
    const rock = new THREE.Mesh(this.sharedGeo('rock' + v, () => stoneGeo(41 + v * 17, moss)), this.sharedMat('rock', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })));
    if (t === 'full') rock.scale.set(1.12, 1.95, 1.08); else rock.scale.set(0.9, 0.8 + (hash % 5) * 0.05, 0.9);
    rock.castShadow = rock.receiveShadow = true;
    g.add(rock);
    return g;
  }

  /** Дома: целые (деревня в лесу и у реки) или разрушенные (руины). Полное укрытие, не разрушаются. */
  private buildHouses() {
    const ruined = this.state.biome === 'ruins' || !!this.state.huge;
    const walls = [0xcfc3a8, 0xb8a58a, 0xd9cdb4, 0xa79883];
    const stone = new THREE.MeshStandardMaterial({ color: 0x6a645a, roughness: 1, flatShading: true }), brick = new THREE.MeshStandardMaterial({ color: 0x7a4636, roughness: 1, flatShading: true });
    const beam = new THREE.MeshStandardMaterial({ color: 0x2e2218, roughness: 1, flatShading: true });
    for (const q of [stone, brick, beam]) fireLit(snowTop(q, 0.7)); // однакові позначки — усе склеюється, як і раніше
    this.state.houses.forEach((hs, i) => {
      const g = new THREE.Group();
      const w = hs.w * 0.94, d = hs.h * 0.94;
      g.position.set(hs.x + hs.w / 2, this.hy(hs.x, hs.y), hs.y + hs.h / 2);
      const wallAlt = new THREE.MeshStandardMaterial({ color: new THREE.Color(walls[i % 4]).multiplyScalar(0.82), roughness: 1, flatShading: true });
      const dark = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 1 });
      for (const q of [wallAlt, dark]) fireLit(snowTop(q, 0.7));
      const add = (m: THREE.Mesh, px: number, py: number, pz: number) => { m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; g.add(m); };
      const seed = hs.id + hs.x * 3 + hs.y, type = houseType(this.state, hs.id), mat = cottageMaterial(); let body: THREE.Mesh, split: (() => THREE.Mesh) | undefined;
      if (!ruined) { g.add(body = cottage(w, d, seed, type, mat)); const parts = cottage(w, d, seed, type, mat, true); split = () => parts; } // розбірна копія готується разом із мапою, щоб вибух не смикав кадр
      else {
        // разрушенные стены разной высоты и обломки внутри
        const rw = ruinWalls(w, d, walls[i % 4], hs.x * 31 + hs.y * 17 + 1);
        rw.userData.keep = true; g.add(body = rw);
        for (let k = 0; k < 9; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16 + Math.random() * 0.34, 0.1 + Math.random() * 0.25, 0.16 + Math.random() * 0.34), [dark, stone, brick, wallAlt][k % 4]); m.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * 3, (Math.random() - 0.5) * 0.6); add(m, (Math.random() - 0.5) * (w - 0.4), 0.08, (Math.random() - 0.5) * (d - 0.4)); } // уламки: цегла, камінь, тиньк
        for (let k = 0; k < 2; k++) { const bm = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w, d) * 0.8, 0.09, 0.09), beam); bm.rotation.set(0, Math.random() * 3, 0.25 + Math.random() * 0.35); add(bm, (Math.random() - 0.5) * w * 0.4, 0.3, (Math.random() - 0.5) * d * 0.4); } // обгорілі балки перекриття
      }
      mergeStatic(g); // десятки стін/уламків → кілька мешів
      this.scene.add(g);
      if (!ruined) this.buildYard(hs, g, w, d, seed, mat);
      const h = { g, hs: { ...hs }, hp: 6, m: body, split }; this.houseMeshes.set(hs.id, h);
      if (hs.hp < 6) this.hurtHouse(h, hs.hp, false); // збережений бій: будинок уже побитий
    });
  }

  /** Двір: декор попід стінами (падає разом із будинком) і стежка від дверей. */
  private buildYard(hs: { x: number; y: number; w: number; h: number }, g: THREE.Object3D, w: number, d: number, seed: number, mat: THREE.Material) {
    const s = this.state, o = g.position, open = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z); return s.cover[j]?.[i] === 'none' && s.terrain[j][i] !== 'water' && !s.barrels.some(b => b.x === i && b.y === j); };
    if (this.quality !== 'low') { const m = yard(w, d, seed, mat, (x, z) => open(o.x + x, o.z + z), (x, z) => this.hs(o.x + x, o.z + z) - o.y); if (m) g.add(m); }
    const pts: [number, number, number][] = [], turn = d > w, n = 14 + seed % 6, sand = this.ground.geometry.attributes.sand as THREE.BufferAttribute | undefined, gp = this.ground.geometry.attributes.position;
    for (let i = 0; i < n; i++) { const t = (turn ? hs.w : hs.h) / 2 + 0.36 + i * 0.24, c = Math.sin(i * 0.33 + seed) * 0.3 - Math.sin(seed) * 0.3, x = o.x + (turn ? t : c), z = o.z + (turn ? -c : t); if (!open(x, z)) break; pts.push([x, this.hs(x, z), z]); }
    if (pts.length < 3) return;
    for (const [x, , z] of pts) this.clearPlants(x, z, 0.32);
    if (sand) { for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i); if (Math.abs(x - o.x) > 7 || Math.abs(z - o.z) > 7) continue; let q = 9; for (const p of pts) q = Math.min(q, Math.hypot(p[0] - x, p[2] - z)); if (q < 0.75) sand.setX(i, Math.max(sand.getX(i), 0.85 * (1 - Math.max(0, q - 0.25) / 0.5))); } sand.needsUpdate = true; } // витоптана земля
    const m = pathStones(pts, this.sharedMat('bare', bareMaterial), seed); m.receiveShadow = true; this.scene.add(m);
  }

  /** Прибрати траву й кущики в колі (вирва, стежка). */
  private clearPlants(x: number, z: number, r: number) {
    const m4 = new THREE.Matrix4(), list: THREE.Object3D[] = [...this.grassChunks, ...this.shrubMeshes];
    for (const ch of this.chunks.values()) if (ch.grass) list.push(...ch.grass.children);
    for (const o of list) { const im = o as THREE.InstancedMesh; if (!im.isInstancedMesh) continue; const bs = im.boundingSphere; if (bs && Math.hypot(bs.center.x - x, bs.center.z - z) > bs.radius + r) continue;
      const a = im.instanceMatrix.array; let hit = false; for (let i = 0; i < im.count; i++) if (Math.hypot(a[i * 16 + 12] - x, a[i * 16 + 14] - z) < r) { im.getMatrixAt(i, m4); m4.scale(new THREE.Vector3(0.0001, 0.0001, 0.0001)); im.setMatrixAt(i, m4); hit = true; }
      if (hit) im.instanceMatrix.needsUpdate = true; }
  }
  private shrubMeshes: THREE.Object3D[] = [];
  private craters: THREE.Mesh[] = [];
  /** Вирва від вибуху: чаша з валом землі, кіптява променями; старі поступаються новим. */
  private craterBorn = false; // нові вирви наповнюються дощем поступово, збережені — вже з водою
  private crater(x: number, z: number, r: number) {
    const s = this.state, i = Math.floor(x), j = Math.floor(z); if (s.terrain[j]?.[i] === 'water' || s.bridges.some(b => b.x === i && b.y === j)) return;
    const hard = !!s.roadm?.[j * s.size + i] || !!s.bidx?.[j * s.size + i]; // асфальт і підлога — лише кіптява
    const up = !hard ? 0 : s.bidx?.[j * s.size + i] ? 0.11 : ROAD_Y, seed = i * 7 + j * 13 + this.craters.length, y = (a: number, b: number) => this.hs(a, b) + up, m = new THREE.Mesh(craterGeo(x, z, r, y, seed, hard, this.craterBorn ? WIND.uTime.value : -999), this.sharedMat('crater', () => craterMaterial({ uTime: WIND.uTime, uWet: GROUND_WET, uSkyRef: GROUND_SKY }))); m.position.set(x, 0, z); m.receiveShadow = true; m.renderOrder = -1;
    if (this.quality !== 'low' && !hard) { const c = clods(x, z, r, y, seed, this.sharedMat('bare', bareMaterial)); c.castShadow = false; m.add(c); }
    const drop = (k: number) => { if (k < 0) return; const o = this.craters.splice(k, 1)[0]; this.scene.remove(o); o.traverse(q => (q as THREE.Mesh).geometry?.dispose()); }, cell = (o: THREE.Object3D) => craterAt(s, Math.floor(o.position.x), Math.floor(o.position.z));
    drop(this.craters.findIndex(o => o.position.distanceTo(m.position) < 0.1));
    this.scene.add(m); this.craters.push(m); this.clearPlants(x, z, r * 0.62);
    if (this.craters.length > CRATER_MAX) { const k = this.craters.findIndex(o => !cell(o)); drop(k < 0 ? 0 : k); } // зникає та, що вже не укриття
  }

  /** Купа уламків у клітинці зруйнованого будинку. */
  private makeRubble(x: number, y: number): THREE.Object3D | null {
    const r = this.state.rubble?.find(q => q.x === x && q.y === y); if (!r) return null;
    const v = (x * 3 + y * 5) % 3, m = new THREE.Mesh(this.sharedGeo(`rubble${r.t}_${v}`, () => rubbleGeo(r.t, v)), this.sharedMat('rubble', cottageMaterial)), g = new THREE.Group();
    m.castShadow = m.receiveShadow = true; m.scale.set(1.12, 1.1, 1.12); g.add(m); g.position.set(x + 0.5, this.hy(x, y), y + 0.5); g.rotation.y = nhash(x, y * 3) * 6.28; return g;
  }

  /** Будинок пошкоджено: біля вибуху відлітають шматки стін і черепиця, усередині видно порожнечу. */
  private hurtHouse(h: { g: THREE.Object3D; m: THREE.Mesh; hp: number; split?: () => THREE.Mesh }, hp: number, live: boolean) {
    const f = (h.m.material as THREE.Material).userData.fall as Fall, u = f.uFall.value;
    if (h.split) { const old = h.m; h.m = h.split(); h.split = undefined; h.g.remove(old); old.geometry.dispose(); h.g.add(h.m); }
    if (u.y === 0) { if (live) f.uFrom.value.copy(this.boom).sub(h.g.position).setY(0.9); else f.uFrom.value.set(0, 0.9, 1.5); }
    h.hp = hp; u.x = u.y; u.y = hp <= 2 ? 0.46 : 0.36; u.z = live ? 0 : 99;
    if (live) void this.tween(COLLAPSE_SECS * 1000, k => { u.z = Math.max(u.z, k * COLLAPSE_SECS); });
  }

  /** Обвал: будинок розсипається на бруси, цеглу й черепицю (рахує відеокарта), хмара пилу, лишаються купи. */
  private collapseHouse(h: { g: THREE.Object3D; m: THREE.Mesh; hs: { x: number; y: number; w: number; h: number }; split?: () => THREE.Mesh }) {
    const { x, y, w, h: d } = h.hs, c = h.g.position, f = (h.m.material as THREE.Material).userData.fall as Fall;
    if (h.split) { h.g.remove(h.m); h.m.geometry.dispose(); h.g.add(h.m = h.split()); }
    f.uFrom2.value.copy(this.boom).sub(c).setY(0.3); f.uFall.value.w = 0; h.m.frustumCulled = false;
    const cells = new Set<string>(); for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) cells.add(`${i},${j}`);
    this.decals = this.decals.filter(q => { if (!cells.has(q.userData.tile)) return true; this.scene.remove(q); q.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); return false; });
    sfx('collapse'); { const l = Math.hypot(c.x - this.controls.target.x, c.z - this.controls.target.z); this.shake = Math.max(this.shake, 0.9 * (1 - l / 26)); }
    if (!this.fxN.points.parent) this.scene.add(this.fxA.points, this.fxN.points);
    collapseDust(this.fxN, c.x, c.y, c.z, w, d, this.quality === 'low');
    void this.tween(COLLAPSE_SECS * 1000, k => { const t = f.uFall.value.w = k * COLLAPSE_SECS; if (t > 0.12) h.m.castShadow = false; }).then(() => { this.scene.remove(h.g); h.g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); });
  }

  /** Окопы: траншея. Соседние клетки сливаются в одну линию; вдоль закрытых сторон лежат мешки с песком в два ряда
   * и земляной бруствер, внутри тёмное дно с настилом. Боец стоит в траншее ниже бруствера. */
  private syncTrenches() {
    const keys = this.state.trenches.map(t => `${t.x},${t.y}`).sort();
    const sig = keys.join(';');
    if (sig === this.trenchSig) return;
    this.trenchSig = sig;
    const fresh = keys.some(k => !this.trenchMeshes.has(k));
    for (const g of this.trenchMeshes.values()) this.scene.remove(g);
    this.trenchMeshes.clear();
    const earth = new THREE.MeshStandardMaterial({ color: 0x3f3120, roughness: 1, flatShading: true });
    const clod = new THREE.MeshStandardMaterial({ color: 0x35291a, roughness: 1, flatShading: true });
    for (const q of [earth, clod]) fireLit(snowTop(q));
    const hole = new THREE.MeshBasicMaterial({ color: 0x1a120a });
    const wall = new THREE.MeshBasicMaterial({ color: 0x20170e, side: THREE.BackSide });
    for (const t of this.state.trenches) { // окоп — маленька ямка на одного бійця: темне дно, стінка й насип викопаної землі довкола
      const k = `${t.x},${t.y}`;
      const g = new THREE.Group();
      g.position.set(t.x + 0.5, this.hy(t.x, t.y), t.y + 0.5);
      const h = (t.x * 7 + t.y * 13) | 0, rnd = (i: number) => ((Math.sin(h * 12.9898 + i * 78.233) * 43758.5453) % 1 + 1) % 1;
      const f = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), hole); f.rotation.x = -Math.PI / 2; f.position.y = 0.04; f.renderOrder = 1; g.add(f);
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.08, 20, 1, true), wall); w.position.y = 0.035; g.add(w);
      const mound = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.085, 5, 20), earth); mound.rotation.x = -Math.PI / 2; mound.scale.set(1, 1, 0.75); mound.position.y = 0.045; mound.castShadow = true; mound.receiveShadow = true; g.add(mound);
      for (let i = 0; i < 5; i++) { const a = rnd(i) * Math.PI * 2, r = 0.47 + rnd(i + 9) * 0.08;
        const cm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.035 + rnd(i + 3) * 0.03, 0), clod); cm.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r); cm.rotation.set(rnd(i + 1) * 3, rnd(i + 2) * 3, 0); cm.castShadow = true; g.add(cm); }
      this.scene.add(g);
      this.trenchMeshes.set(k, g);
    }
    if (fresh && this.sndReady) sfx('dig');
  }

  /** Запасной вид: куст (половинное укрытие) или дерево из примитивов. */
  private makePlant(t: 'half' | 'full', x: number, y: number, hash: number): THREE.Object3D {
    const g = new THREE.Group();
    g.position.set(x + 0.5, this.hy(x, y), y + 0.5);
    g.rotation.y = hash;
    const dens = this.quality === 'low' ? 0.55 : 1, r = nhash(x * 3 + 1, y * 5 + 2), k = nhash(y * 7, x * 3);
    const mat = this.sharedMat(t === 'half' ? 'bush' : 'tree', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    let m: THREE.Mesh;
    if (t === 'half') { const v = r < 0.6 ? 0 : 1; m = new THREE.Mesh(this.sharedGeo('bush' + v, () => shrubGeo(v, dens)), mat); m.scale.setScalar(1.02 + k * 0.2); }
    else { // ліс — більше сосон, біля річки — беріз
      const forest = this.state.biome === 'forest', v = r < (forest ? 0.42 : 0.4) ? 0 : r < (forest ? 0.62 : 0.8) ? 1 : 2;
      m = new THREE.Mesh(this.sharedGeo('tree' + v, () => treeGeo(v, dens)), mat); m.scale.set(0.95 + k * 0.2, 0.92 + nhash(x, y * 11) * 0.3, 0.95 + k * 0.2);
    }
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return g;
  }

  private unitWpn = new Map<number, string>();
  private lootMeshes = new Map<string, THREE.Object3D>(); // ключ — сам объект трофея
  private waveMarks: THREE.Group | null = null;
  private waveSig = '';
  private droneRing: THREE.Mesh | null = null;

  /** Мешки с песком, трофеи и метки следующей волны. */
  private capMeshes = new Map<string, THREE.Object3D>();
  /** Полонённые: оранжевая фигурка с кольцом; исчезает, когда освобождён. */
  private syncCaptives() {
    const cs = this.state.captives; if (!cs) return;
    for (const c of cs) {
      const k = `${c.x},${c.y}`, m = this.capMeshes.get(k);
      if (c.saved) { if (m) { this.scene.remove(m); this.capMeshes.delete(k); } continue; }
      if (m) continue;
      const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0xffa23a, roughness: 0.8 });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 4, 8), mat); body.position.y = 0.5;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd9b48f })); head.position.y = 1.05;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 20), new THREE.MeshBasicMaterial({ color: 0xffd34d, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
      g.add(body, head, ring); g.position.set(c.x + 0.5, this.hy(c.x, c.y) + (c.fl ? c.fl * STOREY + 0.1 : 0), c.y + 0.5); this.scene.add(g); this.capMeshes.set(k, g);
    }
  }

  private syncTactics() {
    const s = this.state;
    // мешки, выложенные бойцами
    for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) {
      if (s.look[y][x] !== 'bags' || s.cover[y][x] === 'none' || this.coverMeshes.has(`${x},${y}`)) continue;
      const g = new THREE.Group();
      g.position.set(x + 0.5, this.hy(x, y), y + 0.5);
      g.rotation.y = ((x * 7 + y * 13) % 5) * 0.12 - 0.2;
      const bagG = new THREE.BoxGeometry(0.34, 0.15, 0.2);
      const mats = [0x9a8a62, 0x8c7d57, 0xa5956b].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
      for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(bagG, mats[(x + i) % 3]); b.position.set(-0.34 + i * 0.34, 0.09, -0.12); b.castShadow = true; g.add(b); const c = new THREE.Mesh(bagG, mats[(y + i) % 3]); c.position.set(-0.34 + i * 0.34, 0.09, 0.12); c.castShadow = true; g.add(c); }
      for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(bagG, mats[(x + y + i) % 3]); b.position.set(-0.17 + i * 0.34, 0.25, 0); b.castShadow = true; g.add(b); }
      this.scene.add(g); this.coverMeshes.set(`${x},${y}`, g); sfx('dig');
    }
    // трофеи: ящичек с цветной крышкой; аптечка — белая с крестом; оружие — тёмный силуэт; покачиваются
    const liveL = new Set<object>(s.loot ?? []);
    s.loot ??= [];
    s.loot.forEach((l, i) => {
      if (this.lootMeshes.has(l as unknown as string)) return;
      const g = new THREE.Group(), off = (i % 3) * 0.12 - 0.1;
      { const wx = l.x + 0.5 + off, wz = l.y + 0.5 - off, onB = !!s.bidx?.[l.y * s.size + l.x] || s.bridges.some(b => b.x === l.x && b.y === l.y); g.position.set(wx, (onB ? this.hy(l.x, l.y) : Math.max(this.hy(l.x, l.y), this.groundTop(wx, wz))) + 0.12, wz); } // на схилі — по найвищій точці під предметом
      const lg = l.kind === 'wpn' && l.w ? gunForWeapon(l.w) : null;
      if (lg) { // реальная модель оружия на земле
        const sz = lg.userData.size as number[]; lg.scale.setScalar(0.78 / sz[0]); lg.position.y = 0.02; lg.rotation.y = ((l.x * 7 + l.y * 3) % 6); lg.rotation.z = 0;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.46, 20), new THREE.MeshBasicMaterial({ color: 0xff9f43, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = -0.1;
        g.add(lg, ring);
      } else if (l.kind === 'wpn') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.5, metalness: 0.5 }));
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.08), new THREE.MeshStandardMaterial({ color: 0x5a3f25, roughness: 0.8 })); stock.position.x = -0.38;
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.07), new THREE.MeshStandardMaterial({ color: 0x1a1c1f })); mag.position.set(0.02, -0.09, 0);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.4, 20), new THREE.MeshBasicMaterial({ color: 0xff9f43, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = -0.1;
        body.castShadow = true; g.add(body, stock, mag, ring); g.rotation.y = (l.x * 7 + l.y * 3) % 6;
      } else { // магазини, гранати, димові, аптечка, матеріали, спорядження — впізнавані моделі зі значком
        const lm = lootModel(l.kind, l.n ?? 1, l.kind === 'smoke' ? SMOKE[(l.sm ?? 'white') as SmokeId]?.color : undefined);
        lm.position.y = -0.11; lm.rotation.y = (l.x * 5 + l.y * 11 + i) % 6; g.add(lm); g.userData.still = true;
      }
      this.scene.add(g); this.lootMeshes.set(l as unknown as string, g);
    });
    for (const [k, g] of this.lootMeshes) if (!liveL.has(k as unknown as object)) { this.scene.remove(g); this.lootMeshes.delete(k); }
    // разведдрон: кольцо зоны обзора
    const dr = s.drone && (s.rt?.clock ?? 0) < s.drone.until ? s.drone : null;
    if (dr && !this.droneRing) {
      this.droneRing = new THREE.Mesh(new THREE.RingGeometry(23.6, 24, 64), new THREE.MeshBasicMaterial({ color: 0x7ee0ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
      this.droneRing.rotation.x = -Math.PI / 2; this.droneRing.position.set(dr.x + 0.5, this.hs(dr.x, dr.y) + 0.5, dr.y + 0.5);
      this.scene.add(this.droneRing);
    } else if (!dr && this.droneRing) { this.scene.remove(this.droneRing); this.droneRing = null; }
    // метки следующей волны: красные кольца с шевронами на клетках появления
    const plan = (s.objective === 'defend' || s.objective === 'hold') ? s.wavePlan ?? [] : [];
    const sig = plan.map(p => `${p.x},${p.y},${p.kind}`).join(';');
    if (sig !== this.waveSig) {
      this.waveSig = sig;
      if (this.waveMarks) { this.scene.remove(this.waveMarks); this.waveMarks = null; }
      if (plan.length) {
        const g = new THREE.Group();
        for (const p of plan) {
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 24), new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
          ring.rotation.x = -Math.PI / 2; ring.position.set(p.x + 0.5, this.hy(p.x, p.y) + 0.08, p.y + 0.5);
          const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 4), new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.8 }));
          arrow.rotation.x = Math.PI; arrow.position.set(p.x + 0.5, this.hy(p.x, p.y) + 1.5, p.y + 0.5);
          g.add(ring, arrow);
        }
        this.scene.add(g); this.waveMarks = g;
      }
    }
  }

  /** Мягкий рельеф как в природе: высоты клеток (и русла рек) дважды размываются, между центрами клеток плавная интерполяция,
   * вокруг карты кольцо из 7 клеток спадает неровным берегом. Высота в центре клетки одна на всё (бойцы, укрытия, трава). */
  private sg: Float32Array | null = null;
  private sgN = 0;
  private static readonly RIM = 7;

  private buildGround() {
    this.computeSg();
    if (this.state.huge) { this.setupHuge(); return; }
    const B = GameView.RIM, N = this.state.size + 2 * B, n = this.state.size;
    const geo = this.groundGeo(-B, -B, n + B, n + B, n > 50 ? 2 : 3);
    this.ground.geometry.dispose();
    this.ground.geometry = geo;
    this.tileGeos.clear();
    void N;
  }

  /** Геометрия земли для прямоугольника мира [x0,x1]×[z0,z1]: вершины с мягкой высотой, цветом и маской грунта/песка. */
  private groundGeo(x0: number, z0: number, x1: number, z1: number, sub: number) {
    const n = this.state.size;
    const VX = Math.round((x1 - x0) * sub) + 1, VZ = Math.round((z1 - z0) * sub) + 1;
    const pos: number[] = [], uvs: number[] = [], cols: number[] = [], idx: number[] = [], sand: number[] = [], nrm: number[] = [];
    const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let vj = 0; vj < VZ; vj++) for (let vi = 0; vi < VX; vi++) {
      const wx = x0 + vi / sub, wz = z0 + vj / sub;
      const h = this.hs(wx, wz);
      pos.push(wx, h, wz); uvs.push(wx / 4, wz / 4);
      const e = 0.35, dhx = (this.hs(wx + e, wz) - this.hs(wx - e, wz)) / (2 * e), dhz = (this.hs(wx, wz + e) - this.hs(wx, wz - e)) / (2 * e), gx = dhx / STEP, gz = dhz / STEP;
      const nl = Math.hypot(dhx, 1, dhz); nrm.push(-dhx / nl, 1 / nl, -dhz / nl);
      const slope = Math.hypot(gx, gz);
      const dx = Math.max(0.5 - wx, 0, wx - (n - 0.5)), dz = Math.max(0.5 - wz, 0, wz - (n - 0.5)), d = Math.hypot(dx, dz);
      let occ = 0; // затінення землі біля укриттів і будинків (запечене, дешево)
      for (let ty = Math.floor(wz) - 1; ty <= Math.floor(wz) + 1; ty++) for (let tx = Math.floor(wx) - 1; tx <= Math.floor(wx) + 1; tx++) {
        const cv = this.state.cover[ty]?.[tx]; if (!cv || cv === 'none') continue;
        const dd = Math.hypot(wx - tx - 0.5, wz - ty - 0.5); occ += Math.max(0, 1 - dd / 1.15) * (cv === 'full' ? 0.32 : 0.18);
      }
      const tone = (0.88 + (vnoise(wx * 0.6, wz * 0.6) - 0.5) * 0.18 + (vnoise(wx * 2.7 + 31, wz * 2.7 + 17) - 0.5) * 0.08 + Math.max(-0.1, Math.min(0.14, h / STEP * 0.05))) * (1 - Math.min(0.38, occ));
      const f = Math.min(1, slope * 0.9);
      cols.push(tone * (1 + 0.22 * f), tone * (1 - 0.08 * f), tone * (1 - 0.28 * f));
      const dry = sstep(0.58, 0.84, vnoise(wx * 0.16 + 9, wz * 0.16 + 4)) * 0.4 + sstep(0.5, 1.4, slope) * 0.3;
      const shore = sstep(-0.62, -0.4, h) * (1 - sstep(-0.22, -0.05, h));
      sand.push(Math.min(0.92, Math.max(dry, shore * 0.95)) * (1 - Math.min(1, d / 2.5))); // за краєм поля берега немає — трава сходить у луки
    }
    for (let vj = 0; vj < VZ - 1; vj++) for (let vi = 0; vi < VX - 1; vi++) {
      const a = vj * VX + vi, b = a + 1, c = a + VX, d = c + 1;
      if ((vi + vj) % 2 === 0) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setAttribute('sand', new THREE.Float32BufferAttribute(sand, 1));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setIndex(idx);
    return geo;
  }

  // ---------- огромная карта: земля, лес и трава кусками вокруг камеры ----------
  private static readonly CH = 32;
  private groundGroup = new THREE.Group();
  private chunks = new Map<string, { terrain: THREE.Mesh; objs: THREE.Object3D[]; grass: THREE.Object3D | null; sig: number; roads: THREE.Mesh[]; blds: { b: BuildingObj; x: number; y: number; w: number; d: number; sp: NonNullable<GameState['bldgs']>[number]; rev: number; fac?: Generator<void> }[] }>();
  private bldgByChunk = new Map<string, NonNullable<GameState['bldgs']>>();
  private roadByChunk = new Map<string, { x: number; y: number; w: number; h: number }[]>();
  private hugeT = 0; private hugeSigT = 0; private creepT = 8;
  private treeGeo!: THREE.BufferGeometry; private treeMat!: THREE.Material;
  private bushGeo!: THREE.BufferGeometry; private rockGeo!: THREE.BufferGeometry;
  private oakGeo!: THREE.BufferGeometry; private deadGeo!: THREE.BufferGeometry; private crateGeo!: THREE.BufferGeometry; private containerGeo!: THREE.BufferGeometry; private crateMat!: THREE.Material; private contMat!: THREE.Material; private flowerGeo!: THREE.BufferGeometry;
  private bushMat!: THREE.Material; private rockMat!: THREE.Material; private grassMat!: THREE.Material; private grassGeo!: THREE.BufferGeometry;

  private setupHuge() {
    this.ground.visible = false;
    this.scene.add(this.groundGroup);
    this.treeGeo = treeGeo(2, 0.55); this.oakGeo = treeGeo(0, 0.5); this.deadGeo = deadGeo();
    this.treeMat = fireLit(snowTop(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
    sway(this.treeMat, { amp: 0.05, h: 2.1, base: 0, oh: 2.1 });
    if (this.quality !== 'low') treeDetail(this.treeMat as THREE.MeshStandardMaterial); // кора з борознами, крона з купками листя
    this.bushGeo = shrubGeo(0, 0.6);
    this.bushMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); sway(this.bushMat, { amp: 0.025, h: 0.7, base: 0, oh: 0.7 }); fireLit(snowTop(this.bushMat));
    this.rockGeo = stoneGeo(41, true);
    this.rockMat = fireLit(snowTop(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })));
    const tbs = (import.meta as any).env?.BASE_URL ?? '/', tlo = new THREE.TextureLoader();
    const wtex = tlo.load(`${tbs}tex/crate.jpg`); wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping; wtex.colorSpace = THREE.SRGBColorSpace;
    const stex = tlo.load(`${tbs}tex/steel.jpg`); stex.wrapS = stex.wrapT = THREE.RepeatWrapping; stex.colorSpace = THREE.SRGBColorSpace;
    this.crateGeo = crateGeo(); this.containerGeo = containerGeo(); this.flowerGeo = flowerGeo();
    this.crateMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: wtex, roughness: 0.85 });
    this.contMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }); void stex;
    this.grassGeo = grassClumpGeo(true);
    this.grassMat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, side: THREE.DoubleSide }); sway(this.grassMat, { amp: 0.09, h: 0.4, base: 0.02, oh: 0.4, push: true });
    const fog = this.scene.fog as THREE.Fog; fog.near = 45; fog.far = 135;
    // ямы: тёмный круг и земляной вал
    const pits = this.state.pits ?? [];
    if (pits.length) {
      const disc = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x14100a }), pits.length);
      const ring = new THREE.InstancedMesh(new THREE.RingGeometry(0.5, 0.8, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5d4a30, roughness: 1 }), pits.length);
      const m4 = new THREE.Matrix4();
      pits.forEach((p, i) => { m4.setPosition(p.x + 0.5, this.hy(p.x, p.y) + 0.04, p.y + 0.5); disc.setMatrixAt(i, m4); m4.setPosition(p.x + 0.5, this.hy(p.x, p.y) + 0.06, p.y + 0.5); ring.setMatrixAt(i, m4); });
      disc.frustumCulled = ring.frustumCulled = false;
      this.scene.add(disc, ring);
    }
    for (const b of this.state.bldgs ?? []) { const k = this.chunkKey(Math.floor(b.x! / GameView.CH), Math.floor(b.y! / GameView.CH)); (this.bldgByChunk.get(k) ?? this.bldgByChunk.set(k, []).get(k)!).push(b); }
    const CH = GameView.CH;
    for (const r of this.state.roads ?? []) for (let cz = Math.floor(r.y / CH); cz <= Math.floor((r.y + r.h - 1) / CH); cz++) for (let cx = Math.floor(r.x / CH); cx <= Math.floor((r.x + r.w - 1) / CH); cx++) {
      const x0 = Math.max(r.x, cx * CH), x1 = Math.min(r.x + r.w, (cx + 1) * CH), y0 = Math.max(r.y, cz * CH), y1 = Math.min(r.y + r.h, (cz + 1) * CH);
      const k = this.chunkKey(cx, cz); (this.roadByChunk.get(k) ?? this.roadByChunk.set(k, []).get(k)!).push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    if ((this.state.roads?.length ?? 0) > 0) { // пул ламповых источников: свет вблизи камеры
      for (let i = 0; i < (this.quality === 'high' ? 4 : 2); i++) {
        const L = new THREE.PointLight(0xffd39a, 0, 11, 1.5); L.castShadow = this.quality === 'high' && i === 0;
        if (L.castShadow) { L.shadow.mapSize.set(384, 384); L.shadow.bias = -0.003; L.shadow.normalBias = 0.04; L.shadow.radius = 3; L.shadow.camera.near = 0.15; L.shadow.camera.far = 12; }
        this.scene.add(L); this.lampLights.push(L);
      }
    }
    this.updateHuge(true);
    for (let i = 0; i < 90; i++) this.updateFacades(); // перший кадр — уже з деталями
  }

  private chunkKey = (cx: number, cz: number) => `${cx},${cz}`;

  /** Кусок земли и объекты (деревья, кусты, камни, ящики) в клетках [x0,x1)×[z0,z1). */
  private buildChunkObjects(cx: number, cz: number) {
    const s = this.state, n = s.size, CH = GameView.CH;
    const x0 = Math.max(0, cx * CH), x1 = Math.min(n, (cx + 1) * CH), z0 = Math.max(0, cz * CH), z1 = Math.min(n, (cz + 1) * CH);
    const lists: Record<string, { x: number; y: number }[]> = { tree: [], bush: [], rock: [], crate: [], container: [], car: [], oak: [], dead: [] };
    let sig = 0;
    for (let y = z0; y < z1; y++) for (let x = x0; x < x1; x++) {
      if (s.cover[y][x] === 'none') continue;
      const l = s.look[y][x];
      if (lists[l]) { const sp = l === 'tree' ? (nhash(x * 3 + 1, y * 5 + 2) < 0.5 ? 'tree' : nhash(x * 3 + 1, y * 5 + 2) < 0.9 ? 'oak' : 'dead') : l; lists[sp].push({ x, y }); sig += l === 'car' && isWreck(s, x, y) ? 1001 : 1; }
    }
    const objs: THREE.Object3D[] = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y: number }[], f: (t: { x: number; y: number }, i: number) => { sx: number; sy: number; color?: number; yaw?: number }, shadow = false, low?: 'pine' | 'oak' | 'bush' | 'rock') => {
      if (!list.length) return;
      if (low) { // рослини й каміння: далеко від камери — спрощені
        const items = list.map((t, i) => { const r = f(t, i); q.setFromEuler(e.set(0, r.yaw ?? nhash(t.x * 7 + 1, t.y * 13 + 5) * 6.28, 0)); return { m: new THREE.Matrix4().compose(v.set(t.x + 0.5, this.hy(t.x, t.y), t.y + 0.5), q, sc.set(r.sx, r.sy, r.sx)), c: new THREE.Color(r.color ?? 0xffffff) }; });
        for (const im of lodMeshes(geo, this.sharedGeo('low' + low, () => lowGeo(low)), mat, items, shadow)) { this.scene.add(im); objs.push(im); }
        return;
      }
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => {
        const r = f(t, i), yaw = r.yaw ?? nhash(t.x * 7 + 1, t.y * 13 + 5) * 6.28;
        q.setFromEuler(e.set(0, yaw, 0)); v.set(t.x + 0.5, this.hy(t.x, t.y), t.y + 0.5); sc.set(r.sx, r.sy, r.sx);
        im.setMatrixAt(i, m4.compose(v, q, sc));
        if (r.color !== undefined) im.setColorAt(i, c.set(r.color));
      });
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      this.scene.add(im); objs.push(im);
    };
    const greens = [0xe0f0d8, 0xffffff, 0xeaf4dc, 0xd0e4c0];
    const treeF = (t: { x: number; y: number }) => { const k = 0.85 + nhash(t.x, t.y * 3) * 0.5; return { sx: k, sy: k * (0.9 + nhash(t.y, t.x) * 0.3), color: greens[(t.x + t.y) % 4] }; };
    make(this.treeGeo, this.treeMat, lists.tree, treeF, true, 'pine');
    make(this.oakGeo, this.treeMat, lists.oak, t => { const r = treeF(t); return { ...r, sx: r.sx * 0.95, sy: r.sy * 0.9 }; }, true, 'oak');
    make(this.deadGeo, this.treeMat, lists.dead, t => ({ sx: 0.9 + nhash(t.x, t.y) * 0.4, sy: 0.9 + nhash(t.y, t.x) * 0.4 }), true);
    make(this.bushGeo, this.bushMat, lists.bush, t => ({ sx: 1.25 + nhash(t.x, t.y) * 0.5, sy: 1.1 + nhash(t.y, t.x) * 0.3 }), false, 'bush');
    make(this.rockGeo, this.rockMat, lists.rock, (t) => { const full = s.cover[t.y][t.x] === 'full'; return { sx: full ? 1.1 : 0.85, sy: full ? 1.9 : 1 }; }, true, 'rock');
    make(this.crateGeo, this.crateMat, lists.crate, t => { const k = 0.9 + nhash(t.x, t.y) * 0.15; return { sx: k, sy: k }; }, true);
    const contCols = [0x4a5a78, 0x8a3a30, 0x3a6a4a, 0x8a7a3a, 0x5a5a62];
    make(this.containerGeo, this.contMat, lists.container, t => ({ sx: 1, sy: 1, color: contCols[(t.x * 5 + t.y * 3) % 5] }), true);
    const carCols = [0xa83232, 0x2f5f9a, 0x6a6e72, 0xd8d4c8, 0x3a6a3a, 0x8a6a2a];
    const kindOf = (t: { x: number; y: number }) => { const r = carRoll(t.x, t.y); return isWreck(s, t.x, t.y) ? 'wreck' : r < 0.5 ? 'sedan' : 'van'; };
    for (const kd of CAR_KINDS) make(this.sharedGeo('car' + kd, () => carGeo(kd)), this.sharedMat('car', carMaterial), lists.car.filter(t => kindOf(t) === kd), t => { // авто стоїть у своїй смузі, згоріле — навскоси
      const j = nhash(t.x, t.y) - 0.5, lane = s.roadm?.[(t.y - 1) * n + t.x] ? 0 : Math.PI; return { sx: 1, sy: 1, color: s.wrecks?.some(w => w.x === t.x && w.y === t.y) ? 0x2a2422 : kd === 'wreck' ? [0x5a4438, 0x4a4440, 0x6a4a34][(t.x + t.y) % 3] : carCols[(t.x * 7 + t.y * 3) % 6], yaw: lane + j * (kd === 'wreck' ? 0.9 : 0.12) }; }, true);
    return { objs, sig };
  }

  private buildGrass(cx: number, cz: number) {
    const s = this.state, n = s.size, CH = GameView.CH;
    const x0 = Math.max(0, cx * CH), x1 = Math.min(n, (cx + 1) * CH), z0 = Math.max(0, cz * CH), z1 = Math.min(n, (cz + 1) * CH);
    const spots: [number, number][] = [];
    for (let y = z0; y < z1; y++) for (let x = x0; x < x1; x++) {
      if (s.cover[y][x] !== 'none' || s.terrain[y][x] === 'water' || s.roadm?.[y * n + x] || s.bidx?.[y * n + x]) continue; // на асфальті й підлозі трави немає
      const bare = Math.max(0, Math.min(1, (vnoise((x + 0.5) * 0.16 + 9, (y + 0.5) * 0.16 + 4) - 0.58) / 0.26)); // на плямах ґрунту трава рідшає (та сама маска, що й у землі)
      for (let i = 0; i < 3; i++) if (nhash(x * 3 + i, y * 5 + 11) < 0.7 * (1 - bare * 0.85)) spots.push([x + nhash(x + i * 31, y), y + nhash(y + i * 17, x)]);
    }
    if (!spots.length) return null;
    const im = new THREE.InstancedMesh(this.grassGeo, this.grassMat, spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    const cols = [0xffffff, 0xe6f0d4, 0xf0f4c8, 0xd4e4b8];
    spots.forEach(([px, pz], i) => {
      const k = 0.7 + nhash(i, x0 + z0) * 0.9;
      q.setFromEuler(e.set((nhash(i, 3) - 0.5) * 0.3, nhash(i, 9) * 6, (nhash(i, 5) - 0.5) * 0.3)); v.set(px, this.hs(px, pz), pz); sc.set(k, 0.9 * k, k);
      im.setMatrixAt(i, m4.compose(v, q, sc)); im.setColorAt(i, c.set(cols[i % 4]));
    });
    im.receiveShadow = true;
    im.computeBoundingSphere();
    const grp = new THREE.Group(); grp.add(im);
    const fl = spots.filter((_, i) => nhash(i * 7 + 3, x0 + z0 * 3) < 0.05); // полевые цветы
    if (fl.length) {
      const fm = new THREE.InstancedMesh(this.flowerGeo, new THREE.MeshStandardMaterial({ roughness: 0.8, vertexColors: true }), fl.length), fc = [0xf6f6ee, 0xf2d44a, 0xc686e6, 0xe86a6a, 0x8ab6f0];
      fl.forEach(([px, pz], i) => { fm.setMatrixAt(i, m4.compose(v.set(px, this.hs(px, pz), pz), q.identity(), sc.set(1, 0.8 + nhash(i, 5) * 0.6, 1))); fm.setColorAt(i, c.set(fc[i % 5])); });
      fm.computeBoundingSphere(); grp.add(fm);
    }
    if (this.quality !== 'low') for (const o of this.clutter(x0, x1, z0, z1)) grp.add(o); // камінці, гілки, опале листя
    for (const o of this.shrubs(x0, x1, z0, z1)) grp.add(o);
    this.scene.add(grp);
    return grp;
  }

  private clutterG: THREE.BufferGeometry[] | null = null; private clutterM: THREE.Material[] | null = null;
  /** Дрібниці на землі: камінці (більше на голому ґрунті), гілочки й опале листя (у лісі й біля дерев). Інстанси на шматок карти. */
  private clutter(x0: number, x1: number, z0: number, z1: number): THREE.InstancedMesh[] {
    const s = this.state, n = s.size;
    this.clutterG ??= [smoothNormals(new THREE.IcosahedronGeometry(0.045, 0), 1), new THREE.CylinderGeometry(0.007, 0.012, 0.36, 6).rotateZ(Math.PI / 2), new THREE.PlaneGeometry(0.075, 0.05).rotateX(-Math.PI / 2)];
    this.clutterM ??= [snowTop(new THREE.MeshStandardMaterial({ roughness: 0.95 })), new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 1 }), new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide })];
    if (this.treeN !== this.treeSpots.length) { this.treeN = this.treeSpots.length; this.treeK = new Set(this.treeSpots.map(q => q.k)); }
    const P: [number, number, number][][] = [[], [], []];
    for (let y = z0; y < z1; y++) for (let x = x0; x < x1; x++) {
      if (s.terrain[y][x] === 'water' || s.roadm?.[y * n + x] || s.bidx?.[y * n + x]) continue;
      const c = s.cover[y][x], tree = c !== 'none' && this.treeK.has(`${x},${y}`) || s.look[y]?.[x] === 'tree';
      if (c !== 'none' && !tree) continue;
      const bare = Math.max(0, Math.min(1, (vnoise((x + 0.5) * 0.16 + 9, (y + 0.5) * 0.16 + 4) - 0.58) / 0.26)), h = (k: number) => nhash(x * 13 + k, y * 7 + k * 3);
      for (let i = 0; i < 3; i++) if (h(i) < 0.12 + bare * 0.4 + (s.biome === 'ruins' ? 0.25 : 0)) P[0].push([x + h(i + 10), y + h(i + 20), i]);
      if (h(40) < (tree ? 0.5 : 0.05)) P[1].push([x + h(41), y + h(42), 0]);
      for (let i = 0; i < (tree ? 5 : 1); i++) if (h(50 + i) < (tree ? 0.8 : 0.06)) P[2].push([x + h(60 + i), y + h(70 + i), i]);
    }
    const out: THREE.InstancedMesh[] = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    const PC = [0x8a8780, 0x6f6b62, 0x9c9486, 0x5e5a52], LC = [0x8a5a2a, 0xa8742e, 0x6b4a22, 0xb8903a, 0x5f6a2e];
    P.forEach((list, k) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(this.clutterG![k], this.clutterM![k], list.length);
      list.forEach(([px, pz, j], i) => {
        const r = nhash(i * 3 + k, px * 100 | 0);
        if (k === 0) { e.set(r * 6, r * 9, r * 4); const sz = 0.6 + r * 1.3; sc.set(sz, sz * (0.5 + r * 0.4), sz * (0.8 + r * 0.4)); }
        else if (k === 1) { e.set(0, r * 6.28, (r - 0.5) * 0.2); const sz = 0.6 + r * 0.8; sc.set(sz, 1, 1); }
        else { e.set((r - 0.5) * 0.5, r * 6.28, (nhash(j, i) - 0.5) * 0.5); const sz = 0.8 + r * 0.6; sc.set(sz, 1, sz); }
        q.setFromEuler(e); v.set(px, this.hs(px, pz) + (k === 0 ? 0.01 : 0.015), pz); im.setMatrixAt(i, m4.compose(v, q, sc));
        if (k !== 1) im.setColorAt(i, col.set(k === 0 ? PC[i % 4] : LC[i % 5]));
      });
      im.receiveShadow = true; im.castShadow = false; im.computeBoundingSphere(); out.push(im);
    });
    return out;
  }

  /** Декоративні низенькі кущі (не укриття): біля дерев, каменів і стін, по берегах — на краю клітинки, ближче до перешкоди; не на дорогах і в будинках. */
  private shrubs(x0: number, x1: number, z0: number, z1: number): THREE.InstancedMesh[] {
    const s = this.state, n = s.size;
    if (this.quality === 'low') return []; // слабкі телефони — без декоративних кущів
    this.shrubGeo ??= shrubGeo(1, 0.6); this.shrubMat ??= snowTop(this.bushMat ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    const bush: [number, number, number][] = [];
    const dry = s.biome === 'ruins';
    for (let y = z0; y < z1; y++) for (let x = x0; x < x1; x++) {
      if (s.cover[y][x] !== 'none' || s.terrain[y][x] === 'water' || s.roadm?.[y * n + x] || s.bidx?.[y * n + x]) continue;
      let ax = 0, az = 0, near = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cv = s.cover[y + dy]?.[x + dx], tr = s.terrain[y + dy]?.[x + dx]; if ((cv && cv !== 'none') || tr === 'water') { ax += dx; az += dy; near++; } }
      const p = near ? (dry ? 0.12 : 0.3) : (dry ? 0.01 : 0.035);
      if (nhash(x * 13 + 5, y * 7 + 3) >= p) continue;
      const len = Math.hypot(ax, az) || 1, off = near ? 0.32 : 0;
      bush.push([x + 0.5 + (ax / len) * off + (nhash(x, y * 3) - 0.5) * 0.3, y + 0.5 + (az / len) * off + (nhash(y, x * 3) - 0.5) * 0.3, 0.42 + nhash(x * 5, y) * 0.3]);
    }
    if (!bush.length) return [];
    {
      const bm = new THREE.InstancedMesh(this.shrubGeo, this.shrubMat, bush.length); // та сама модель, що й кущ-укриття, але низенька й декоративна
      const bc = dry ? [0xd8d0a0, 0xe0c8a0, 0xc8c090] : [0xffffff, 0xe2f0d0, 0xf0f6c8, 0xd0e4c0];
      bush.forEach(([px, pz, k], i) => { q.setFromEuler(e.set(0, nhash(i, x0 * 7 + z0) * 6.28, 0)); bm.setMatrixAt(i, m4.compose(v.set(px, this.hs(px, pz) - 0.03, pz), q, sc.set(k, k * (0.8 + nhash(i, 4) * 0.4), k))); bm.setColorAt(i, c.set(bc[i % bc.length])); });
      if (s.huge) return lodMeshes(this.shrubGeo, this.sharedGeo('lowbush', () => lowGeo('bush')), this.shrubMat, bush.map((_, i) => { const it = { m: new THREE.Matrix4(), c: new THREE.Color() }; bm.getMatrixAt(i, it.m); bm.getColorAt(i, it.c); return it; }), false);
      bm.castShadow = true; bm.receiveShadow = true; bm.computeBoundingSphere(); return [bm];
    }
  }
  private shrubGeo?: THREE.BufferGeometry; private shrubMat?: THREE.Material;

  private disposeChunk(k: string) {
    const ch = this.chunks.get(k);
    if (!ch) return;
    this.groundGroup.remove(ch.terrain); ch.terrain.geometry.dispose();
    for (const o of ch.objs) { this.scene.remove(o); (o as THREE.InstancedMesh).dispose?.(); }
    if (ch.grass) { this.scene.remove(ch.grass); ch.grass.traverse(o => (o as THREE.InstancedMesh).dispose?.()); }
    this.lampPos.delete(k);
    for (const m of ch.roads) { this.scene.remove(m); if (!(m as THREE.InstancedMesh).isInstancedMesh) m.geometry.dispose(); }
    for (const { b } of ch.blds) { this.scene.remove(b); b.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
    this.chunks.delete(k);
  }

  /** Крыша и верхние этажи скрываются, когда внутри есть бойцы или видимые пришельцы. */
  private updateBuildingVis() {
    const s = this.state, who = s.units.filter(u => u.hp > 0 && (u.team === 'human' || isVisible(s, u)));
    const sel = s.units.find(u => u.id === s.selectedId && u.hp > 0);
    for (const ch of this.chunks.values()) for (const e of ch.blds) {
      if ((e.sp.rev ?? 0) !== e.rev && ((e.sp.open?.length ?? 0) !== (e.b.userData.open ?? 0) || performance.now() - this.boomT < 2500 || performance.now() - (this.revT.get(e.sp) ?? (this.revT.set(e.sp, performance.now()), Infinity)) > 2500)) { // стену пробили: перестраиваем модель (коли снаряд уже долетів)
        this.revT.delete(e.sp); if (e.sp.floors < e.b.userData.floors.length) this.sinkFloor(e.b, e.w, e.d);
        this.scene.remove(e.b); e.b.traverse(o => (o as THREE.Mesh).geometry?.dispose());
        if (this.drips) { this.scene.remove(this.drips); this.drips.geometry.dispose(); (this.drips.material as THREE.Material).dispose(); this.drips = null; this.buildDrips(); } // будинок змінився (обвал) — струмені заново
        const nb = buildBuilding(e.sp); nb.position.copy(e.b.position); nb.userData.open = e.sp.open?.length ?? 0; this.scene.add(nb); e.b = nb; e.rev = e.sp.rev ?? 0; if (e.fac) { for (const _ of e.fac = this.facade(e)) void _; nb.userData.on = true; }
      }
      const inb = (u: Unit) => u.x >= e.x && u.x < e.x + e.w && u.y >= e.y && u.y < e.y + e.d;
      const occ = who.filter(inb);
      if (!occ.length) { showFloors(e.b, 99, true); if (e.b.userData.inner) for (const m of e.b.userData.inner) if (m) m.visible = false; continue; }
      const lvl = sel && inb(sel) ? flOf(sel) : Math.max(...occ.map(flOf));
      showFloors(e.b, lvl, lvl >= e.b.userData.floors.length);
      if (this.quality !== 'low') { const L = (e.b.userData.inner ??= []); if (lvl < e.b.userData.floors.length && !L[lvl]) { L[lvl] = buildInterior(e.sp, lvl, this.sharedMat('rubble', cottageMaterial)); e.b.add(L[lvl]); } L.forEach((m, i) => { if (m) m.visible = i === lvl; }); } // оздоблення лише відкритого поверху
    }
  }

  private boomT = -1e9;
  private revT = new Map<object, number>();
  /** Верхній поверх із дахом осідає: стіни зминаються, дах провалюється слідом, валить пил. */
  private sinkFloor(b: BuildingObj, w: number, d: number) {
    const H = STOREY, n = b.userData.floors.length, top = b.userData.floors[n - 1], roof = b.userData.roof, g = new THREE.Group(), p = b.position, y0 = (n - 1) * H, tilt = p.x % 2 ? 0.035 : -0.035;
    g.position.copy(p); g.add(top); if (roof) g.add(roof); this.scene.add(g);
    if (!this.fxN.points.parent) this.scene.add(this.fxA.points, this.fxN.points);
    const low = this.quality === 'low', cx = p.x + w / 2, cz = p.z + d / 2; sfx('sink', { pan: this.panOf(cx, cz) }); this.shake = Math.max(this.shake, 0.8 * (1 - Math.hypot(cx - this.controls.target.x, cz - this.controls.target.z) / 26));
    collapseDust(this.fxN, cx, p.y + y0, cz, w, d, low); this.debris(new THREE.Vector3(cx, p.y + y0 + 0.6, p.z + d + 0.2), 0x7a6a5a, low ? 6 : 14, 4);
    void this.tween(1000, k => { const q = k * k, r = 1 - 0.85 * Math.max(0, k - 0.45) / 0.55, s = 1 - 0.93 * q; top.scale.y = s; top.position.y = y0 * (1 - s); if (roof) { roof.scale.y = r; roof.position.y = (y0 + H) * (1 - r) - H * 0.93 * q; roof.rotation.z = tilt * q; } })
      .then(() => { this.scene.remove(g); g.traverse(o => (o as THREE.Mesh).geometry?.dispose()); collapseDust(this.fxN, cx, p.y + y0, cz, w, d, true); });
    for (const m of this.capMeshes.values()) this.scene.remove(m); this.capMeshes.clear(); this.syncCaptives(); // полонені й маяки могли опуститися
    for (const m of this.beaconMeshes.values()) this.scene.remove(m); this.beaconMeshes.clear(); this.buildBeacons();
  }

  /** Деталі фасадів: лише ближчі будинки, по одному за раз — найближчий першим. */
  private facade(e: { b: BuildingObj; sp: NonNullable<GameState['bldgs']>[number] }) { return addFacade(e.b, e.sp, this.sharedMat('rubble', cottageMaterial)); }
  private updateFacades() {
    const ct = this.controls.target, near = (e: { x: number; y: number; w: number; d: number }) => Math.hypot(e.x + e.w / 2 - ct.x, e.y + e.d / 2 - ct.z), FD = this.quality === 'low' ? 18 : this.quality === 'mid' ? 30 : 42;
    const list = [...this.chunks.values()].flatMap(c => c.blds); let todo: (typeof list)[number] | undefined, td = FD;
    for (const e of list) if (e.fac && !e.b.userData.done) { if (e.fac.next().done) e.b.userData.done = true; return; }
    for (const e of list) { const nd = near(e); if (e.fac) { const on = nd < FD + 3; if (on !== e.b.userData.on) { e.b.userData.on = on; facadeOn(e.b, on); } } else if (nd < td) { td = nd; todo = e; } }
    if (todo) { todo.fac = this.facade(todo); todo.b.userData.on = true; }
  }

  /** Подгрузка и выгрузка кусков вокруг камеры; перестройка кусков, где разрушили укрытия. */
  private updateHuge(first = false) {
    const CH = GameView.CH, n = this.state.size, B = GameView.RIM, t = this.controls.target;
    const ccx = Math.floor(t.x / CH), ccz = Math.floor(t.z / CH), R = this.hugeR, RG = 2;
    const need: [number, number, number][] = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const cx = ccx + dx, cz = ccz + dz;
      if ((cx + 1) * CH <= -B || cx * CH >= n + B || (cz + 1) * CH <= -B || cz * CH >= n + B) continue;
      need.push([cx, cz, dx * dx + dz * dz]);
    }
    need.sort((a, b) => a[2] - b[2]);
    let budget = first ? 40 : 3;
    const keep = new Set<string>();
    for (const [cx, cz, d2] of need) {
      const k = this.chunkKey(cx, cz); keep.add(k);
      let ch = this.chunks.get(k);
      if (!ch) {
        if (budget <= 0) continue;
        budget--;
        const x0 = Math.max(-B, cx * CH), x1 = Math.min(n + B, (cx + 1) * CH), z0 = Math.max(-B, cz * CH), z1 = Math.min(n + B, (cz + 1) * CH);
        const mesh = new THREE.Mesh(this.groundGeo(x0, z0, x1, z1, 2), this.ground.material);
        mesh.receiveShadow = true; this.groundGroup.add(mesh);
        const ob = this.buildChunkObjects(cx, cz);
        const blds = (this.bldgByChunk.get(k) ?? []).map(sp => {
          const b = buildBuilding(sp); b.userData.open = sp.open?.length ?? 0; b.position.set(sp.x!, this.hy(sp.x! + (sp.w >> 1), sp.y! + (sp.d >> 1)), sp.y!); this.scene.add(b);
          return { b, x: sp.x!, y: sp.y!, w: sp.w, d: sp.d, sp, rev: sp.rev ?? 0 };
        });
        const roads: THREE.Mesh[] = (this.roadByChunk.get(k) ?? []).map(r => {
          const m = new THREE.Mesh(streetGeo(r, (x, z) => this.hs(x, z)), streetMaterial()); m.receiveShadow = true; this.scene.add(m);
          return m;
        });
        if (roads.length) {
          const ps = this.roadByChunk.get(k)!, s = this.state, hs = (x: number, z: number) => this.hs(x, z), onRoad = (x: number, y: number) => s.cover[y]?.[x] === 'none' && !!s.roadm?.[y * n + x], low = this.quality === 'low';
          const pr = streetProps(ps, hs, onRoad, (x, y) => [-1, 0, 1].some(i => s.look[y]?.[x + i] === 'door' || (s.bidx?.[y * n + x + i] && s.cover[y][x + i] === 'none')), this.sharedMat('rubble', cottageMaterial), low); if (pr) { this.scene.add(pr); roads.push(pr); }
          const cells: [number, number, number][] = []; for (const r of ps) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (onRoad(x, y) && nhash(x * 3 + 1, y * 7 + 2) < 0.2) cells.push([x, y, low ? 0.25 : 0.5]);
          for (const m of groundLitter(cells, (x, z) => this.hs(x, z) + ROAD_Y, this.sharedMat('litter', () => new THREE.MeshStandardMaterial({ roughness: 0.95 })))) { this.scene.add(m); roads.push(m); }
        }
        const pieces = this.roadByChunk.get(k) ?? [], lamps: [number, number][] = [];
        for (const r of pieces) for (let lx = r.x + 1 + ((r.x * 7 + r.y) % 4); lx < r.x + r.w - 1; lx += 8) lamps.push([lx + 0.5, r.y + (lx % 16 < 8 ? 0.12 : r.h - 0.12)]);
        if (lamps.length) {
          const lp = lampParts(), mp = new THREE.InstancedMesh(lp.pole, lp.poleMat, lamps.length), mh = new THREE.InstancedMesh(lp.head, lp.headMat, lamps.length), m4 = new THREE.Matrix4();
          lamps.forEach(([lx, lz], i) => { m4.makeTranslation(lx, this.hs(lx, lz), lz); mp.setMatrixAt(i, m4); mh.setMatrixAt(i, m4); });
          mp.castShadow = true; mp.frustumCulled = mh.frustumCulled = false; this.scene.add(mp, mh); roads.push(mp, mh);
          this.lampPos.set(k, lamps.map(([lx, lz]) => [lx, this.hs(lx, lz), lz]));
        }
        ch = { terrain: mesh, objs: ob?.objs ?? [], grass: null, sig: ob?.sig ?? 0, roads, blds };
        this.chunks.set(k, ch);
      }
      if (d2 <= RG * RG * 2 && !ch.grass && cx >= 0 && cz >= 0 && budget >= 0) { ch.grass = this.buildGrass(cx, cz); budget--; }
      else if (d2 > RG * RG * 2 + 4 && ch.grass) { this.scene.remove(ch.grass); ch.grass.traverse(o => (o as THREE.InstancedMesh).dispose?.()); ch.grass = null; }
    }
    for (const k of [...this.chunks.keys()]) if (!keep.has(k)) this.disposeChunk(k);
    for (const ch of this.chunks.values()) { updateLod(ch.objs, this.camera.position); if (ch.grass) updateLod(ch.grass.children, this.camera.position); }
    // разрушенное укрытие: перестраиваем объекты куска
    if (this.clock.elapsedTime - this.hugeSigT > 1) {
      this.hugeSigT = this.clock.elapsedTime;
      for (const [k, ch] of this.chunks) {
        const [cx, cz] = k.split(',').map(Number);
        if (cx < 0 || cz < 0) continue;
        let sig = 0;
        const x0 = cx * CH, x1 = Math.min(n, x0 + CH), z0 = cz * CH, z1 = Math.min(n, z0 + CH);
        for (let y = z0; y < z1; y++) for (let x = x0; x < x1; x++) if (this.state.cover[y][x] !== 'none' && ['tree', 'bush', 'rock', 'crate', 'container', 'car'].includes(this.state.look[y][x])) sig += this.state.look[y][x] === 'car' && isWreck(this.state, x, y) ? 1001 : 1;
        if (sig !== ch.sig) { for (const o of ch.objs) { this.scene.remove(o); (o as THREE.InstancedMesh).dispose?.(); } const ob = this.buildChunkObjects(cx, cz); ch.objs = ob?.objs ?? []; ch.sig = ob?.sig ?? 0; }
      }
    }
  }

  /** Размытая сетка высот (центры клеток + кольцо вокруг карты). */
  private computeSg() {
    const { size: n, height, terrain } = this.state;
    const B = GameView.RIM, N = n + 2 * B;
    let H = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const gi = i - B, gj = j - B, ci = Math.max(0, Math.min(n - 1, gi)), cj = Math.max(0, Math.min(n - 1, gj));
      const d = Math.hypot(gi - ci, gj - cj);
      let h = height[cj][ci] * STEP;
      if (d > 0) {
        const wt = terrain[cj][ci] === 'water', r = Math.min(1, d / (wt ? 2.2 : 6)), k = r * r * (3 - 2 * r); // за краєм поля рельєф плавно сходить до рівня луків; озеро має берег
        h = (h - (wt ? 1.4 : 0)) * (1 - k) + (OUT_Y + (vnoise(gi * 0.32, gj * 0.32) - 0.5) * 0.35 * (1 - d / B)) * k;
      } else {
        h += (vnoise(gi * 0.5, gj * 0.5) - 0.5) * 0.12 + (vnoise(gi * 1.3, gj * 1.3) - 0.5) * 0.03;
        if (terrain[cj][ci] === 'water') h -= 1.4 + (vnoise(gi * 0.7, gj * 0.7) - 0.5) * 0.3;
      }
      H[j * N + i] = h;
    }
    for (let pass = 0; pass < 2; pass++) {
      const T = new Float32Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const l = H[j * N + Math.max(0, i - 1)], c = H[j * N + i], r = H[j * N + Math.min(N - 1, i + 1)]; T[j * N + i] = (l + 2 * c + r) / 4; }
      const U = new Float32Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = T[Math.max(0, j - 1) * N + i], c = T[j * N + i], dn = T[Math.min(N - 1, j + 1) * N + i]; U[j * N + i] = (u + 2 * c + dn) / 4; }
      H = U;
    }
    this.sg = H; this.sgN = N;
  }

  /** Высота рельефа в точке мира: плавная (smoothstep) интерполяция между центрами клеток размытой сетки. */
  private hs(wx: number, wz: number) {
    const sg = this.sg, N = this.sgN, B = GameView.RIM;
    if (!sg) { const n = this.state.size; return (this.state.height[Math.max(0, Math.min(n - 1, Math.floor(wz)))]?.[Math.max(0, Math.min(n - 1, Math.floor(wx)))] ?? 0) * STEP; }
    const u = Math.max(0, Math.min(N - 1.001, wx + B - 0.5)), v = Math.max(0, Math.min(N - 1.001, wz + B - 0.5));
    const i0 = Math.floor(u), j0 = Math.floor(v), tx = u - i0, tz = v - j0, sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
    const a = sg[j0 * N + i0], b = sg[j0 * N + i0 + 1], c = sg[(j0 + 1) * N + i0], d = sg[(j0 + 1) * N + i0 + 1];
    return (a * (1 - sx) + b * sx) * (1 - sz) + (c * (1 - sx) + d * sx) * sz;
  }

  private tileGeos = new Map<string, THREE.BufferGeometry>();
  /** Плитка подсветки, повторяющая рельеф (чтобы не уходила в склон): мировые координаты, высота из мягкого рельефа. */
  private tileGeo(x: number, y: number, size = 0.92, lift = 0.035) {
    const key = `${x},${y},${size}`;
    let g = this.tileGeos.get(key);
    if (g) return g;
    const D = 4, pos: number[] = [], idx: number[] = [], o = (1 - size) / 2;
    for (let j = 0; j <= D; j++) for (let i = 0; i <= D; i++) { const wx = x + o + (i / D) * size, wz = y + o + (j / D) * size; pos.push(wx, this.hs(wx, wz) + lift, wz); }
    for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { const a = j * (D + 1) + i; idx.push(a, a + D + 1, a + 1, a + 1, a + D + 1, a + D + 2); }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    this.tileGeos.set(key, g);
    return g;
  }

  /** Земля по локации: цвет, трава (инстансы) и анимированная вода. */
  private buildTerrain() {
    const { size: n, biome, terrain, cover } = this.state;
    const ground = this.ground.material as THREE.MeshStandardMaterial;
    const pal = {
      ruins: { g: '#5a6050', alt: ['#666c58', '#4a4f40', '#6a6450'], hor: 0x50627a, top: 0x2a3a50, outer: 0x2c3128 },
      forest: { g: '#437a35', alt: ['#508c40', '#386a2c', '#609040'], hor: 0x3c6448, top: 0x1c3c2a, outer: 0x244a22 },
      lake: { g: '#4a8038', alt: ['#569244', '#3c6e2e', '#68984a'], hor: 0x4474a0, top: 0x203c5a, outer: 0x28522c },
    }[biome];
    // текстура земли: пятна травы/грунта
    const gcv = document.createElement('canvas');
    gcv.width = gcv.height = 256;
    const gcx = gcv.getContext('2d')!;
    gcx.fillStyle = pal.g; gcx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      gcx.fillStyle = pal.alt[i % 3]; gcx.globalAlpha = 0.18 + Math.random() * 0.22;
      gcx.beginPath(); gcx.arc(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 9, 0, 6.3); gcx.fill();
    }
    gcx.globalAlpha = 0.22; gcx.strokeStyle = '#000'; gcx.lineWidth = 1; // сетка клеток: 4 клетки на текстуру
    for (let i = 0; i <= 4; i++) { const q = i * 64 + 0.5; gcx.beginPath(); gcx.moveTo(q, 0); gcx.lineTo(q, 256); gcx.moveTo(0, q); gcx.lineTo(256, q); gcx.stroke(); }
    const gt = new THREE.CanvasTexture(gcv);
    gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
    gt.repeat.set(n / 4, n / 4);
    gt.colorSpace = THREE.SRGBColorSpace;
    gt.anisotropy = this.aniso();
    ground.map = gt;
    ground.color.set(0xffffff);
    const tb = (import.meta as any).env?.BASE_URL ?? '/', tl = new THREE.TextureLoader();
    const dt = (nm: string, srgb: boolean) => { const t = tl.load(`${tb}tex/${nm}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.aniso(); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const tGrass = dt('grass', true), tDirt = dt('dirt', true);
    const gn = dt('grass_n', false); gn.repeat.set(n / 2.5, n / 2.5); ground.normalMap = gn; ground.normalScale.set(0.55, 0.55); // мелкий рельеф травы
    const sandCol = { ruins: [0.5, 0.45, 0.38], forest: [0.42, 0.32, 0.18], lake: [0.72, 0.64, 0.42] }[biome];
    ground.customProgramCacheKey = () => 'ground-soft';
    ground.onBeforeCompile = sh => { // грунт и песок вместо зелени по маске вершин; у воды бегущая пена по уровню воды
      sh.uniforms.uTime = WIND.uTime; sh.uniforms.uWet = GROUND_WET; sh.uniforms.uSnow = GROUND_SNOW; sh.uniforms.uFrost = FROST; sh.uniforms.uSkyRef = GROUND_SKY; sh.uniforms.uCloud = GROUND_CLOUD; sh.uniforms.tGrass = { value: tGrass }; sh.uniforms.tDirt = { value: tDirt }; CLOUD_TEX.value = tDirt; sh.uniforms.uSand = { value: new THREE.Vector3(...sandCol) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float sand; varying float vSand; varying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = sand; vW = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSand; varying vec3 vW; uniform float uTime; uniform float uWet; uniform float uSnow; uniform float uFrost; uniform vec3 uSkyRef; uniform float uCloud; uniform vec3 uSand; uniform sampler2D tGrass; uniform sampler2D tDirt;')
        .replace('#include <color_fragment>', `#include <color_fragment>
vec3 gdet = texture2D(tGrass, vW.xz * 0.4).rgb, ddet = texture2D(tDirt, vW.xz * 0.4).rgb;
diffuseColor.rgb *= mix(vec3(1.0), gdet * 1.9, 0.85);
float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(vec3(gl), diffuseColor.rgb, 0.8); // естественнее: меньше насыщенность
float sandM = vSand <= 0.001 ? 0.0 : vSand >= 0.999 ? 1.0 : smoothstep(0.12, 0.36, vSand + (ddet.r - 0.5) * 0.26 + (texture2D(tDirt, vW.xz * 0.11 + 0.3).r - 0.5) * 0.24 + (texture2D(tDirt, vW.xz * 0.037 + 0.61).r - 0.5) * 0.3); // рвана межа піску й трави: три масштаби шуму — не овальні латки
{ float lush = 1.0 - smoothstep(0.32, 0.48, texture2D(tDirt, vW.xz * 0.013 + 0.17).r); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.68, 0.84, 0.66), lush * 0.75 * (1.0 - sandM)); } // соковитіші темні куртини трави
{ float hv = smoothstep(0.3, 0.72, texture2D(tDirt, vW.xz * 0.0065 + 0.71).r); // великі плями відтінку: холодніша й тепліша трава
  diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.84, 1.02, 0.9), vec3(1.14, 1.04, 0.76), hv), 1.0 - sandM);
  float clo = step(0.86, texture2D(tGrass, vW.xz * 2.7 + 0.4).g * texture2D(tDirt, vW.xz * 0.05).r * 1.9) * (1.0 - sandM) * (1.0 - smoothstep(18.0, 34.0, distance(cameraPosition, vW)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.9, 0.72), clo * 0.35); } // дрібні світлі цятки конюшини/квітів зблизька
float sEdge = sandM * (1.0 - sandM) * 4.0; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.74, 0.62), sEdge * 0.55); // вологий темніший ґрунт на межі трави й піску
diffuseColor.rgb = mix(diffuseColor.rgb, uSand * (0.85 + 0.3 * diffuseColor.g) * (0.45 + ddet * 1.3), sandM);
{ float dry = smoothstep(0.4, 0.7, texture2D(tDirt, vW.xz * 0.017 + 0.53).r) * (1.0 - sandM); // суха трава плямами
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.16, 1.06, 0.74), dry * 0.6); }
if (uSnow > 0.0) { float sn = smoothstep(0.3, 0.55, texture2D(tDirt, vW.xz * 0.07 + 0.21).r * 0.9 + 0.25 + texture2D(tDirt, vW.xz * 0.5).r * 0.15) * max(smoothstep(-0.36, -0.22, vW.y), step(min(min(vW.x, vW.z), min(${n.toFixed(1)} - vW.x, ${n.toFixed(1)} - vW.z)), 0.0)); // сніг: майже суцільно, проталини плямами, не на воді
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.64, 0.7) * (0.88 + 0.12 * ddet.r), sn * uSnow); }
if (uFrost > 0.0) { float fz = smoothstep(0.24, 0.46, texture2D(tDirt, vW.xz * 0.045 + 0.7).r * 0.8 + gdet.g * 0.35) * smoothstep(-0.2, 0.0, vW.y); // іній плямами на світанку
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.66, 0.72), fz * uFrost * 0.42); }
{ float gz = max(uSnow, uFrost * 0.7); if (gz > 0.0) { // іскри: рідкі кристалики спалахують залежно від кута погляду
  vec2 gc = floor(vW.xz * 16.0), gf = fract(vW.xz * 16.0) - 0.5; float gh = fract(sin(dot(gc, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 vd = normalize(cameraPosition - vW); float tw = pow(0.5 + 0.5 * sin(gh * 628.0 + uTime * 1.4 + (vd.x + vd.z) * 30.0), 14.0);
  float near = 1.0 - smoothstep(14.0, 30.0, distance(cameraPosition, vW));
  diffuseColor.rgb += vec3(1.0, 1.05, 1.15) * step(0.93, gh) * smoothstep(0.32, 0.05, length(gf)) * tw * near * gz * 1.4 * smoothstep(-0.2, 0.0, vW.y); } }
float lvl = -0.3 + 0.045 * sin(uTime * 1.3 + vW.x * 2.1 + vW.z * 1.6) + 0.02 * sin(uTime * 2.1 + vW.x * 4.3 - vW.z * 3.1);
float dw = vW.y - lvl, wet = (1.0 - smoothstep(0.0, 0.14, dw)) * smoothstep(-0.6, -0.3, vW.y);
diffuseColor.rgb *= 1.0 - 0.28 * wet; // мокрий пісок темніший біля води
float brk = smoothstep(0.35, 0.75, texture2D(tDirt, vW.xz * 1.3 + vec2(uTime * 0.03, 0.0)).r * 1.6); // піна рвана, не суцільна смуга
float inMap = step(0.0, min(min(vW.x, vW.z), min(${n.toFixed(1)} - vW.x, ${n.toFixed(1)} - vW.z)));
float foam = inMap * (1.0 - uSnow) * (1.0 - smoothstep(0.0, 0.025, abs(dw - 0.01))) * smoothstep(-0.6, -0.3, vW.y) * brk;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.94, 0.96), foam * 0.45);
{ vec2 bc = abs(vW.xz - ${(n/2).toFixed(1)}); float bd = abs(max(bc.x, bc.y) - ${(n/2).toFixed(1)}), al = bc.x > bc.y ? vW.z : vW.x; // межа поля: тонкий пунктир
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.72, 0.5), (1.0 - smoothstep(0.03, 0.06, bd)) * step(fract(al), 0.55) * 0.5); }
float pud = 0.0;
if (uCloud > 0.0) { vec2 cu = vW.xz * 0.022 + vec2(uTime * 0.0055, uTime * 0.0028); float cs = smoothstep(0.45, 0.7, texture2D(tDirt, cu).r * 0.6 + texture2D(tDirt, cu * 2.3 + 0.37).r * 0.5); diffuseColor.rgb *= 1.0 - 0.22 * cs * uCloud; } // тіні хмар пливуть за вітром
if (uWet > 0.0) { // дощ: усе темніше й глянцевіше, у западинах калюжі з колами від крапель
  pud = smoothstep(0.52, 0.62, texture2D(tDirt, vW.xz * 0.07).r * 1.15) * uWet;
  diffuseColor.rgb *= 1.0 - 0.18 * uWet - 0.3 * pud;
  vec2 cell = floor(vW.xz * 2.2), f = fract(vW.xz * 2.2) - 0.5; float ph = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  float r = fract(uTime * 0.9 + ph), ring = (1.0 - smoothstep(0.0, 0.05, abs(length(f) - r * 0.45))) * (1.0 - r);
  diffuseColor.rgb += vec3(0.5, 0.55, 0.6) * ring * pud * 0.35;
}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.55, uWet * 0.6); roughnessFactor = mix(roughnessFactor, 0.08, pud);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (pud > 0.0) { float fr = 0.25 + 0.75 * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0); totalEmissiveRadiance += uSkyRef * pud * fr * 0.3; } // калюжі відбивають небо');
    };
    ground.userData.fireLit = false; fireLit(ground); // відсвіт вогню на землі
    ground.needsUpdate = true;
    this.buildGround();
    // дальний план и небо, туман в цвет горизонта
    if (this.state.huge) {
      const outer = new THREE.Mesh(new THREE.PlaneGeometry(this.state.huge ? n + 600 : 260, this.state.huge ? n + 600 : 260), new THREE.MeshStandardMaterial({ color: pal.outer, roughness: 1 }));
      outer.rotation.x = -Math.PI / 2;
      outer.position.set(n / 2, -0.75, n / 2);
      outer.receiveShadow = true;
      { const om = outer.material as THREE.MeshStandardMaterial; om.customProgramCacheKey = () => 'outer-tex'; om.onBeforeCompile = sh => { // за межею поля — та сама трава з плямами, а не гладка заливка
        sh.uniforms.tGrass = { value: tGrass }; sh.uniforms.tDirt = { value: tDirt };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOW = (modelMatrix * vec4(position, 1.0)).xz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vOW; uniform sampler2D tGrass; uniform sampler2D tDirt;').replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= mix(vec3(1.0), texture2D(tGrass, vOW * 0.4).rgb * 1.9, 0.7);
{ float dry = smoothstep(0.4, 0.7, texture2D(tDirt, vOW * 0.017 + 0.53).r), lush = 1.0 - smoothstep(0.32, 0.48, texture2D(tDirt, vOW * 0.013 + 0.17).r);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.16, 1.06, 0.74), dry * 0.6) * mix(vec3(1.0), vec3(0.68, 0.84, 0.66), lush * 0.75); }`).replace('#include <fog_fragment>', `#include <fog_fragment>
#ifdef USE_FOG
{ vec2 o = max(abs(vOW - ${(n / 2).toFixed(1)}) - ${(n / 2).toFixed(1)}, 0.0); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(4.0, 70.0, length(o)) * 0.75); } // повітряна перспектива: далечінь тане в небі
#endif`); }; }
      snowTop(outer.material);
      this.scene.add(outer);
      this.scene.add(buildFarTrees(n, biome, this.quality === 'low', -0.75)); // гаї на горизонті, як і на звичайних картах
    } else this.scene.add(buildOutskirts(n, biome, new THREE.Color(pal.g), tGrass, tDirt, sandCol, this.quality === 'low'));
    const skyU = {
      top: { value: new THREE.Color(pal.top) }, mid: { value: new THREE.Color(pal.top) }, hor: { value: new THREE.Color(pal.hor) },
      sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3) }, sunCol: { value: new THREE.Color(0xfff0c0) }, cloudCol: { value: new THREE.Color(0xffffff) },
      cloud: { value: 0.5 }, stars: { value: 0 }, uTime: { value: 0 },
    };
    this.skyU = skyU;
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(120, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: skyU,
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 cloudCol; uniform float cloud; uniform float stars; uniform float uTime; varying vec3 vD;
float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hsh(i), hsh(i + vec2(1,0)), f.x), mix(hsh(i + vec2(0,1)), hsh(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, r = 0.0; for (int i = 0; i < 4; i++) { r += a * nz(p); p *= 2.03; a *= 0.5; } return r; }
void main(){
  vec3 d = normalize(vD); float h = d.y;
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h)); col = mix(col, top, smoothstep(0.18, 0.75, h));
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  col += sunCol * (pow(sd, 220.0) * 1.4 + pow(sd, 18.0) * 0.28 + pow(sd, 4.0) * 0.12);
  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.3) * 1.7 + vec2(uTime * 0.012, uTime * 0.006);
    float c = smoothstep(0.42, 0.8, fbm(uv * 1.4)) * cloud * smoothstep(0.0, 0.2, h);
    vec3 cc = cloudCol * (0.78 + 0.35 * pow(sd, 3.0));
    col = mix(col, cc, c * 0.9);
    if (stars > 0.0) { vec2 su = d.xz / (h + 0.25) * 90.0; vec2 fu = fract(su) - 0.5; float st = step(0.985, hsh(floor(su))) * smoothstep(0.14, 0.0, length(fu)); col += vec3(st) * stars * (1.0 - c) * smoothstep(0.08, 0.35, h);
      vec3 md = normalize(sunDir); float sm = dot(d, md); // місяць: диск із «морями», ореол
      if (sm > 0.998) { vec3 tu = normalize(cross(md, vec3(0.0, 1.0, 0.0))), tv = cross(tu, md); vec2 mp = vec2(dot(d, tu), dot(d, tv)) / 0.03;
        float disc = smoothstep(1.0, 0.92, length(mp)), mare = 0.62 + 0.38 * smoothstep(0.35, 0.65, nz(mp * 2.3 + 4.0));
        col = mix(col, vec3(0.36, 0.37, 0.34) * mare, disc * stars * (1.0 - c * 0.7)); }
      col += vec3(0.5, 0.6, 0.8) * pow(max(sm, 0.0), 400.0) * 0.12 * stars;
      float k = floor(uTime / 6.0), ph = fract(uTime / 6.0); // падаюча зірка раз на кілька секунд (не щоразу)
      if (ph < 0.14 && hsh(vec2(k, 3.1)) > 0.45) { vec2 p = d.xz / (h + 0.25); vec2 s0 = (vec2(hsh(vec2(k, 1.0)), hsh(vec2(k, 2.0))) - 0.5) * 2.2;
        vec2 dv = normalize(vec2(hsh(vec2(k, 5.0)) - 0.5, -0.7)); vec2 hd = s0 + dv * ph * 9.0; vec2 q = p - hd; float al = dot(q, -dv);
        float tr = smoothstep(0.012, 0.0, length(q + dv * al)) * step(0.0, al) * smoothstep(0.55, 0.0, al) * sin(ph / 0.14 * 3.1416);
        col += vec3(1.0, 0.95, 0.85) * tr * stars * (1.0 - c) * smoothstep(0.1, 0.3, h); } }
  }
  gl_FragColor = vec4(col, 1.0);
}`,
      }),
    );
    sky.position.set(n / 2, 0, n / 2);
    sky.renderOrder = -10;
    this.skyMesh = sky;
    this.scene.add(sky);
    this.scene.background = new THREE.Color(pal.hor);
    (this.scene.fog as THREE.Fog).color.set(pal.hor);
    { // дымка в низинах: тонкий слой тумана на небольшой высоте, холмы торчат над ним
      const mc = document.createElement('canvas'); mc.width = mc.height = 256;
      const g2 = mc.getContext('2d')!;
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * 256, y = Math.random() * 256, r = 18 + Math.random() * 40;
        for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
          const gr = g2.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g2.fillStyle = gr; g2.fillRect(0, 0, 256, 256);
        }
      }
      this.mistTex = new THREE.CanvasTexture(mc);
      this.mistTex.wrapS = this.mistTex.wrapT = THREE.RepeatWrapping;
      this.mistTex.repeat.set((n + 60) / 22, (n + 60) / 22);
      const mist = new THREE.Mesh(mistGeo(n + 60, n + 60, n), new THREE.MeshBasicMaterial({ vertexColors: true, map: this.mistTex, color: new THREE.Color(pal.hor).lerp(new THREE.Color(0xffffff), 0.55), transparent: true, opacity: 0.06, depthWrite: false, fog: false }));
      mist.rotation.x = -Math.PI / 2; mist.position.set(n / 2, 0.2, n / 2); mist.renderOrder = 1;
      this.scene.add(mist);
    }

    // трава: небольшие конусы на свободных клетках (в руинах — редкая и сухая)
    const dense = biome !== 'ruins';
    const spots: [number, number][] = [];
    if (this.state.huge) spots.length = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (this.state.huge || cover[y][x] !== 'none' || terrain[y][x] === 'water' || this.state.bridges.some(b => b.x === x && b.y === y)) continue; // не крізь дошки мосту
      const k = dense ? 4 : 1;
      for (let i = 0; i < k; i++) if (Math.random() < (dense ? 0.8 : 0.35)) { const gx = x + Math.random(), gz = y + Math.random(); if (this.hs(gx, gz) > -0.26) spots.push([gx, gz]); } // не над водою біля берега
    }
    if (spots.length) {
      const bladeMat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, side: THREE.DoubleSide }); sway(bladeMat, { amp: 0.09, h: 0.4, base: 0.02, oh: 0.4, push: true });
      { const prev = bladeMat.onBeforeCompile, pk = bladeMat.customProgramCacheKey(); // роса на світанку: дрібні іскри на кінчиках стебел
        bladeMat.onBeforeCompile = (sh, r) => { prev.call(bladeMat, sh, r); sh.uniforms.uDew = DEW; sh.uniforms.uDewT = WIND.uTime;
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDew, uDewT;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uDew > 0.01) { vec2 q = floor(gl_FragCoord.xy / 2.0); float h = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); float tw = 0.5 + 0.5 * sin(uDewT * 3.0 + h * 40.0); totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * step(0.985, h) * tw * uDew * 2.2; }'); };
        bladeMat.customProgramCacheKey = () => pk + '|dew'; }
      fireLit(bladeMat);
      const geo = grassClumpGeo(), m4 = new THREE.Matrix4(), col = new THREE.Color(), byChunk = new Map<string, [number, number][]>(); // шматками 12×12: відсікаються поза кадром і далеко від камери
      for (const sp of spots) { const k = `${Math.floor(sp[0] / 12)},${Math.floor(sp[1] / 12)}`; let a = byChunk.get(k); if (!a) byChunk.set(k, a = []); a.push(sp); }
      let gi = 0;
      for (const list of byChunk.values()) {
        const blades = new THREE.InstancedMesh(geo, bladeMat, list.length); // м'які пучки стебел (темні біля землі, світлі на кінчиках)
        let cx = 0, cz = 0;
        list.forEach(([px, pz], i) => {
          const s = 0.7 + Math.random() * 0.9; cx += px; cz += pz;
          m4.compose(new THREE.Vector3(px, this.hs(px, pz) - 0.01, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.2, Math.random() * 6, (Math.random() - 0.5) * 0.2)), new THREE.Vector3(s, s * (0.75 + Math.random() * 0.5), s));
          blades.setMatrixAt(i, m4);
          blades.setColorAt(i, col.set(dense ? [0xd6f0b8, 0xe6f7c4, 0xc4e2a2, 0xf0ffd0][gi++ % 4] : [0xd8cf9a, 0xe6d8a4][gi++ % 2])); // відтінок поверх градієнта стебел
        });
        blades.computeBoundingSphere(); blades.userData.gc = new THREE.Vector2(cx / list.length, cz / list.length);
        this.scene.add(blades); this.grassChunks.push(blades);
      }
    }
    for (const o of this.shrubs(0, n, 0, n)) { this.scene.add(o); this.shrubMeshes.push(o); } // декоративні кущі
    if (biome === 'ruins' && !this.state.huge) { // сміття: густо біля стін і укриттів, рідко на відкритому
      const cells: [number, number, number][] = [], k = this.quality === 'low' ? 0.5 : 1;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (cover[y][x] !== 'none' || terrain[y][x] === 'water') continue; let wall = 0, near = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (this.state.look[y + j]?.[x + i] === 'house') wall++; else if ((cover[y + j]?.[x + i] ?? 'none') !== 'none') near++; }
        const r = nhash(x * 7 + 3, y * 11 + 5); if (wall ? r < 0.95 : near ? r < 0.35 : r < 0.16) cells.push([x, y, (wall ? 1.3 : near ? 0.7 : 0.5) * k]); }
      for (const m of groundLitter(cells, (x, z) => this.hs(x, z), this.sharedMat('litter', () => new THREE.MeshStandardMaterial({ roughness: 0.95 })))) this.scene.add(m);
    }

    // вода
    const tiles: [number, number][] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (terrain[y][x] === 'water') tiles.push([x, y]);
    if (!tiles.length) return;
    let x0 = n, x1 = 0, y0 = n, y1 = 0;
    for (const [x, y] of tiles) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    x0 -= 2; y0 -= 2; x1 += 2; y1 += 2; // вода шире русла: берег там, где рельеф уходит под воду (кромка плавная и неровная)
    // вода шматками 32×32: видимі лише ті, що в кадрі (одна суцільна площина на величезній карті — мільйони трикутників щокадру)
    const WB = 32, seg = this.state.huge ? 2 : 3, wet = new Set(tiles.map(([x, y]) => `${Math.floor(x / WB)},${Math.floor(y / WB)}`));
    this.waterMat = waterMaterial({ wet: GROUND_WET, snow: GROUND_SNOW, sky: GROUND_SKY, sky2: () => this.skyU ? { top: this.skyU.top, hor: this.skyU.hor } : null });
    for (let by = Math.floor(y0 / WB) * WB; by < y1; by += WB) for (let bx = Math.floor(x0 / WB) * WB; bx < x1; bx += WB) {
      const bx0 = Math.max(x0, bx), bx1 = Math.min(x1, bx + WB), by0 = Math.max(y0, by), by1 = Math.min(y1, by + WB);
      if (bx1 <= bx0 || by1 <= by0) continue;
      if (![-1, 0, 1].some(j => [-1, 0, 1].some(i => wet.has(`${bx / WB + i},${by / WB + j}`)))) continue; // поруч немає води
      if (!wet.has(`${bx / WB},${by / WB}`)) { let any = false; for (const [x, y] of tiles) if (x >= bx0 - 2 && x < bx1 + 2 && y >= by0 - 2 && y < by1 + 2) { any = true; break; } if (!any) continue; }
      const wg = new THREE.PlaneGeometry(bx1 - bx0, by1 - by0, (bx1 - bx0) * seg, (by1 - by0) * seg), wp = wg.attributes.position, wc = new Float32Array(wp.count * 3), wcx = (bx0 + bx1) / 2, wcz = (by0 + by1) / 2;
      for (let i = 0; i < wp.count; i++) { // мілкість: від неї колір і прозорість
        const sh = Math.exp(-Math.max(0, -0.3 - this.hs(wcx + wp.getX(i), wcz - wp.getY(i))) * 2.2);
        wc.set([sh, sh, sh], i * 3);
      }
      wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
      const water = new THREE.Mesh(wg, this.waterMat);
      water.rotation.x = -Math.PI / 2; water.position.set(wcx, -0.3, wcz);
      water.receiveShadow = true;
      this.scene.add(water);
    }
    { const near = tiles.flatMap(([x, y]) => [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][]), seen = new Set<string>(), cells = near.filter(([x, y]) => { const k = `${x},${y}`; return !seen.has(k) && !!seen.add(k); });
      const br = this.state.bridges; for (const o of shorePlants(cells, (x, z) => -0.3 - this.hs(x, z), (x, z) => x < 0.3 || z < 0.3 || x > n - 0.3 || z > n - 0.3 || br.some(b => Math.abs(b.x + 0.5 - x) < 0.85 && Math.abs(b.y + 0.5 - z) < 0.85), -0.3, this.quality === 'low')) { this.scene.add(o); if (o.userData.lily) this.lilies.push(o); } }
  }

  private buildCover() {
    if (this.state.huge) return; // огромная карта: объекты строятся кусками вместе с землёй
    const { cover, size, look } = this.state;
    const mat = { half: new THREE.MeshStandardMaterial({ color: 0x6b6254 }), full: new THREE.MeshStandardMaterial({ color: 0x4a4f57 }) };
    const boxOf = (t: 'half' | 'full', x: number, y: number) => {
      const h = t === 'half' ? 0.6 : 1.4;
      const box = new THREE.Mesh(this.sharedGeo('box' + t, () => new THREE.BoxGeometry(0.9, h, 0.9)), mat[t]);
      box.position.set(x + 0.5, this.hy(x, y) + h / 2, y + 0.5);
      box.castShadow = box.receiveShadow = true;
      return box as THREE.Object3D;
    };
    const shipCells: [number, number][] = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const t = cover[y][x];
      const l = look[y][x];
      if (l === 'ship') { shipCells.push([x, y]); continue; } // корабель — одна модель на всі клітинки
      if (t === 'none' || l === 'house' || this.state.beacons.some(b => b.x === x && b.y === y && !b.done) || this.state.barrels.some(b => b.x === x && b.y === y)) continue;
      const hash = Math.abs((x * 7 + y * 13 + x * y) | 0);
      const placed = (o: THREE.Object3D | null) => { if (o) { o.position.set(x + 0.5, this.hy(x, y), y + 0.5); o.rotation.y = (hash % 4) * (Math.PI / 2); } return o; };
      let m: THREE.Object3D;
      if (l === 'tree') m = this.makePlant('full', x, y, hash);
      else if (l === 'bush') m = this.makePlant('half', x, y, hash);
      else if (l === 'rock') m = (t === 'half' && this.makeRubble(x, y)) || this.makeRock(t, x, y, hash);
      else if (l === 'well') { m = new THREE.Mesh(this.sharedGeo('well', wellGeo), this.sharedMat('rubble', cottageMaterial)); m.castShadow = m.receiveShadow = true; m.position.set(x + 0.5, this.hy(x, y), y + 0.5); m.rotation.y = nhash(x, y) * 6.28; this.clearPlants(x + 0.5, y + 0.5, 0.75); }
      else if (l === 'crate') m = placed(spawnCover('crate', hash)) ?? boxOf('half', x, y);
      else if (l === 'container') m = placed(spawnCover('container', hash)) ?? boxOf('full', x, y);
      else m = boxOf(t, x, y);
      if (l === 'tree' || l === 'bush') { // качается верх; деревья — источник листвы
        const gy = this.hy(x, y), tall = l === 'tree';
        m.updateMatrixWorld(true); m.traverse(o => { const mm = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (!mm) return; const rel = o.getWorldPosition(new THREE.Vector3()).y - gy; for (const q of Array.isArray(mm) ? mm : [mm]) if (!q.userData.swayed) { q.userData.swayed = true; sway(q, { amp: tall ? 0.05 : 0.025, h: tall ? 2.0 : 0.7, rel }); } }); // матеріал спільний → дерева інстансуються
        if (tall) this.treeSpots.push({ x: x + 0.5, z: y + 0.5, y: gy, k: `${x},${y}` });
      }
      this.scene.add(m);
      this.coverMeshes.set(`${x},${y}`, m);
    }
    if (shipCells.length) {
      const xs = shipCells.map(c => c[0]), ys = shipCells.map(c => c[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1, cx = (x0 + x1) / 2, cz = (y0 + y1) / 2;
      const sh = buildShip(x1 - x0, y1 - y0, this.quality);
      sh.g.position.set(cx, Math.min(...shipCells.map(([x, y]) => this.hy(x, y))), cz);
      this.scene.add(sh.g); this.ship = { smoke: sh.smoke.map(v => v.add(sh.g.position)), glows: sh.glows, t: 0 };
    }
    this.batchCover();
  }
  private motesT = 0; private breathT = 0;
  private ship: { smoke: THREE.Vector3[]; glows: THREE.MeshStandardMaterial[]; t: number } | null = null;

  /** Пакетування: однакові меші укриттів (геометрія + матеріал) — один InstancedMesh замість сотень викликів. */
  private batchCover() {
    for (const b of this.coverBatches) { this.scene.remove(b); b.dispose(); }
    this.coverBatches = [];
    const groups = new Map<string, THREE.Mesh[]>();
    for (const o of this.coverMeshes.values()) {
      o.updateMatrixWorld(true);
      o.traverse(c => {
        const m = c as THREE.Mesh;
        if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
        if (m.userData.batched) m.visible = true;
        if (Array.isArray(m.material)) compactGroups(m.geometry);
        const mk = Array.isArray(m.material) ? m.material.map(q => q.uuid).join(',') : m.material.uuid;
        const k = m.geometry.uuid + '|' + mk;
        let a = groups.get(k); if (!a) groups.set(k, a = []); a.push(m);
      });
    }
    const parts: THREE.Mesh[][] = [];
    for (const list of groups.values()) { // великі групи (дерева) — шматками 16×16: камера й тінь відсікають невидимі; малі — однією
      if (list.length < 40) { parts.push(list); continue; }
      const by = new Map<string, THREE.Mesh[]>();
      for (const m of list) { const k = Math.floor(m.matrixWorld.elements[12] / 16) + ',' + Math.floor(m.matrixWorld.elements[14] / 16); let a = by.get(k); if (!a) by.set(k, a = []); a.push(m); }
      for (const a of by.values()) parts.push(a);
    }
    for (const list of parts) {
      if (list.length < 3) continue;
      const f = list[0], im = new THREE.InstancedMesh(f.geometry, f.material, list.length);
      list.forEach((m, i) => { im.setMatrixAt(i, m.matrixWorld); m.visible = false; m.userData.batched = true; });
      if ((groups.get(f.geometry.uuid + '|' + (Array.isArray(f.material) ? f.material.map(q => q.uuid).join(',') : f.material.uuid))?.length ?? 0) >= 40 || f.geometry.userData.plant) { // рослинність: кожне дерево трохи свого відтінку
        const c = new THREE.Color();
        for (let i = 0; i < list.length; i++) { const e = list[i].matrixWorld.elements, h = Math.sin(e[12] * 12.9898 + e[14] * 78.233) * 43758.5453, r = h - Math.floor(h); im.setColorAt(i, c.setRGB(0.86 + r * 0.2, 0.9 + (1 - r) * 0.14, 0.82 + r * 0.12)); }
      }
      im.castShadow = f.castShadow; im.receiveShadow = f.receiveShadow;
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      this.scene.add(im); this.coverBatches.push(im);
    }
  }

  /** Бочки: красные, с жёлтой полосой; убираются при взрыве. */
  private buildBarrels() {
    for (const b of this.state.barrels) {
      const g = new THREE.Group();
      g.position.set(b.x + 0.5, this.hy(b.x, b.y), b.y + 0.5);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.75, 14), new THREE.MeshStandardMaterial({ color: 0xb03030, roughness: 0.6 }));
      body.position.y = 0.375; body.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.12, 14), new THREE.MeshStandardMaterial({ color: 0xe8c02a, roughness: 0.6 }));
      band.position.y = 0.4; band.castShadow = true;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 14), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.6 }));
      lid.position.y = 0.76; lid.castShadow = true;
      for (const q of [body, band, lid]) fireLit(snowTop(q.material));
      g.add(body, band, lid);
      mergeStatic(g); // 3 → 1 виклик відмальовки
      this.scene.add(g);
      this.barrelMeshes.set(`${b.x},${b.y}`, g);
    }
  }

  /** Мосты на бродах: доски и бортики поверх воды. */
  private buildBridges() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x5a4328, roughness: 1 });
    fireLit(snowTop(wood)); fireLit(snowTop(dark));
    for (const b of this.state.bridges) {
      const g = new THREE.Group();
      g.position.set(b.x + 0.5, 0.07 + this.hy(b.x, b.y), b.y + 0.5);
      for (let i = 0; i < 4; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.2), i % 2 ? wood : dark);
        plank.position.z = -0.36 + i * 0.24; plank.receiveShadow = plank.castShadow = true;
        g.add(plank);
      }
      mergeStatic(g); // 4 дошки → 1
      this.scene.add(g);
      this.bridgeMeshes.set(`${b.x},${b.y}`, g);
    }
  }

  /** Огонь и выжженная земля. */
  private syncFire() {
    const cars = this.state.carFires ?? [], all = [...this.state.fires, ...cars], live = new Set(all.map(f => `${f.x},${f.y}`));
    for (const f of all) {
      const k = `${f.x},${f.y}`, car = cars.includes(f as never);
      if (this.fireMeshes.has(k)) continue;
      const g = new THREE.Group();
      g.position.set(f.x + 0.5, this.hy(f.x, f.y) + (car ? 0.3 : 0), f.y + 0.5);
      if (car) { // зона вибуху на землі
        const m = new THREE.Mesh(this.sharedGeo('carRing', () => new THREE.RingGeometry(BLAST - 0.1, BLAST, 40).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
        const d = new THREE.Mesh(this.sharedGeo('carDisc', () => new THREE.CircleGeometry(BLAST - 0.1, 40).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.16, depthWrite: false }));
        m.position.y = d.position.y = -0.2; g.add(d, m); g.userData.at = (f as unknown as { at: number }).at;
      }
      g.userData.phase = Math.random() * 6;
      this.scene.add(g);
      this.fireMeshes.set(k, g);
    }
    for (const [k, g] of this.fireMeshes) if (!live.has(k)) { this.scene.remove(g); for (const c of g.children) ((c as THREE.Mesh).material as THREE.Material).dispose(); this.fireMeshes.delete(k); }
    const { scorched, size } = this.state;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const k = `${x},${y}`;
      if (!scorched[y][x] || this.scorchMeshes.has(k)) continue;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.55, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x + 0.5, 0.022 + this.hy(x, y), y + 0.5);
      this.scene.add(m);
      this.scorchMeshes.set(k, m);
    }
  }

  /** Маяки диверсии: высокие светящиеся столбы (выше слоя тумана, видны всегда). */
  private buildBeacons() {
    for (const b of this.state.beacons) {
      if (b.done) continue;
      const g = new THREE.Group();
      g.position.set(b.x + 0.5, this.hy(b.x, b.y) + (b.fl ? b.fl * STOREY + 0.1 : 0), b.y + 0.5);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x3a3f46 }));
      base.position.y = 0.25; base.castShadow = true;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.4, 8), new THREE.MeshBasicMaterial({ color: 0xff3347, transparent: true, opacity: 0.85 }));
      pillar.position.y = 1.9;
      const light = new THREE.PointLight(0xff3347, 4, 5);
      light.position.y = 1.2;
      g.add(base, pillar, light);
      this.scene.add(g);
      this.beaconMeshes.set(`${b.x},${b.y}`, g);
    }
  }

  /** Зона эвакуации. */
  private zoneBuilt = false;
  private buildZone() {
    const z = this.state.zone;
    if (!z || this.zoneBuilt) return;
    this.zoneBuilt = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(z.w, z.h), new THREE.MeshBasicMaterial({ color: 0x35e07a, transparent: true, opacity: 0.3 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(z.x + z.w / 2, 0.015, z.y + z.h / 2);
    this.scene.add(m);
  }

  /** Куда смотрит боец: цель выстрела, цель приказа, иначе ближайший заметный враг. */
  private gazePoint(u: Unit, m: THREE.Object3D): THREE.Vector3 | null {
    const s = this.state, now = this.clock.elapsedTime;
    const g = this.gaze.get(u.id);
    let t: Unit | undefined;
    if (g && g.until > now) t = s.units.find(v => v.id === g.tid && v.hp > 0);
    if (!t && u.team === 'human' && u.atk !== undefined) t = s.units.find(v => v.id === u.atk && v.hp > 0);
    if (!t) {
      let best = u.team === 'human' ? 100 : 81;
      for (const v of s.units) {
        if (v.hp <= 0 || v.team === u.team) continue;
        if (u.team === 'human' && !isVisible(s, v)) continue;
        const d = (v.x - u.x) ** 2 + (v.y - u.y) ** 2;
        if (d < best) { best = d; t = v; }
      }
    }
    const tm = t && this.unitMeshes.get(t.id);
    return tm ? tm.position : null;
  }

  /** Поворот головы и корпуса к цели: голова идёт первой, корпус за ней, ствол следом. */
  private lookAtTarget(sp: Spawned, m: THREE.Object3D, u: Unit, id: number, dt: number, pk: number) {
    if (!sp.neck || !sp.torso) return;
    const tp = pk < 0.05 && !u.down ? this.gazePoint(u, m) : null;
    let want = 0; sp.aims = !!tp;
    if (tp) {
      const d = Math.atan2(tp.x - m.position.x, tp.z - m.position.z) - m.rotation.y;
      const dl = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(dl) < 2.4) want = dl;
    }
    const tt = this.clock.elapsedTime, alien = u.team === 'alien' && !u.down;
    if (!tp && alien) { const ph = tt * 0.37 + id * 1.7, s = Math.sin(ph); want = Math.sign(s) * Math.pow(Math.abs(s), 0.4) * 0.65; } // без цілі прибулець озирається: різкий поворот голови, пауза
    const idle = !tp && !alien && u.team === 'human' && !u.down && pk < 0.05 && (this.vel.get(id) ?? 0) < 0.15;
    if (idle) { // боєць без цілі оглядає місцевість: кожні 3–7 с новий напрям, інколи дивиться прямо
      const per = 3 + (id * 13 % 40) / 10, seg = Math.floor((tt + id * 2.3) / per), r = Math.sin(seg * 12.9898 + id * 78.233) * 43758.5453, h = r - Math.floor(r);
      want = h < 0.3 ? 0 : (h - 0.65) * 1.6; }
    const kq = 1 - Math.exp(-9 * dt);
    sp.look += (want - sp.look) * kq;
    sp.body += (want - sp.body) * (1 - Math.exp(-5 * dt));
    const iq = sp.inner.getWorldQuaternion(new THREE.Quaternion());
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(iq);
    const yaw = (b: THREE.Object3D, ang: number) => {
      const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.premultiply(pq).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, ang)).premultiply(pq.clone().invert());
      b.updateMatrixWorld(true);
    };
    yaw(sp.torso, Math.max(-0.45, Math.min(0.45, sp.body * 0.4)));
    yaw(sp.neck, Math.max(-0.9, Math.min(0.9, sp.look * 0.8 - sp.body * 0.3)));
    if (alien || idle) { // дихання: груди й голова ледь гойдаються, у кожного свій ритм; боєць ще й переносить вагу з ноги на ногу
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(iq), br = Math.sin(tt * (1.5 + (id % 5) * 0.12) + id);
      const tilt = (b: THREE.Object3D, ang: number) => { const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.premultiply(pq).premultiply(new THREE.Quaternion().setFromAxisAngle(right, ang)).premultiply(pq.clone().invert()); b.updateMatrixWorld(true); };
      tilt(sp.torso, br * (alien ? 0.035 : 0.022)); tilt(sp.neck, -br * (alien ? 0.05 : 0.03) + Math.sin(tt * 0.8 + id) * (alien ? 0.04 : 0.02));
      if (idle) { const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(iq), roll = (b: THREE.Object3D, ang: number) => { const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.premultiply(pq).premultiply(new THREE.Quaternion().setFromAxisAngle(fw, ang)).premultiply(pq.clone().invert()); b.updateMatrixWorld(true); };
        roll(sp.torso, Math.sin(tt * 0.33 + id * 2.1) * 0.045); }
      if (alien) { // моторошна звичка: раз на 5–9 с різко схиляє голову набік і так завмирає, ніби прислухається
        const per = 5 + (id * 7 % 40) / 10, q = (tt + id * 3.1) / per, seg = Math.floor(q), t = (q - seg) * per, r = Math.sin(seg * 91.7 + id * 12.3) * 43758.5453, h = r - Math.floor(r);
        const a = THREE.MathUtils.smoothstep(t, 0, 0.12) * (1 - THREE.MathUtils.smoothstep(t, 1.3, 1.7)) * (h < 0.5 ? -1 : 1) * (0.3 + 0.15 * h);
        if (a) { const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(iq), pq = sp.neck.parent!.getWorldQuaternion(new THREE.Quaternion()); sp.neck.quaternion.premultiply(pq).premultiply(new THREE.Quaternion().setFromAxisAngle(fw, a)).premultiply(pq.invert()); sp.neck.updateMatrixWorld(true); } }
    }
  }

  /** Лёжа: руки вытянуты вперёд вдоль тела, ствол смотрит по направлению взгляда. */
  private proneArms(sp: Spawned, k: number) {
    if (k < 0.02 || !sp.arms.length) return;
    sp.inner.updateWorldMatrix(true, false);
    const iq = sp.inner.getWorldQuaternion(new THREE.Quaternion());
    for (const b of sp.arms) {
      const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion());
      const axis = new THREE.Vector3(PRONE_AXIS, 0, 0).applyQuaternion(iq);
      const dq = new THREE.Quaternion().setFromAxisAngle(axis, PRONE_ANG * k);
      b.quaternion.premultiply(pq).premultiply(dq).premultiply(pq.clone().invert()); // локально: pq⁻¹·dq·pq·q
      b.updateMatrixWorld(true);
    }
  }

  private play(id: number, name: string, once = false) {
    const r = this.rigs.get(id);
    if (this.dying.has(id) || this.corpses.has(id)) { if (name !== 'Death') return; } // загиблий: жодна інша анімація не перебиває падіння
    if (name === 'Idle_Shoot' && r?.actions.has('KneelShoot') && this.state.units.find(v => v.id === id)?.stance === 'kneel') name = 'KneelShoot';
    const next = r?.actions.get(name);
    if (!r || !next) return;
    const prevName = this.anim.get(id);
    if (prevName === name && !once) return;
    const prev = prevName ? r.actions.get(prevName) : undefined;
    next.reset().setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = true;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.22, false);
    this.anim.set(id, name);
    if (once && name !== 'Death' && name !== 'Duck') setTimeout(() => { if (this.anim.get(id) === name) this.play(id, 'Idle'); }, next.getClip().duration * 1000);
  }

  /** glTF-модель из public/models/, а если её нет — примитив. */
  private makeUnit(u: Unit): THREE.Object3D {
    const height = { soldier: 1.05, trooper: 1.05, sniper: 1.15, psi: 1.05, heavy: 1.45, commander: 1.6 }[u.kind];
    const tint = { soldier: undefined, trooper: 0x7fd24a, sniper: 0x3f8f6a, psi: 0xb36bff, heavy: 0x6f8a2c, commander: 0xc0392b }[u.kind];
    const gun = u.team === 'human'
      ? nodeOf(u.weapon)
      : { soldier: '', trooper: 'AK', sniper: 'Sniper_2', psi: '', heavy: 'ShortCannon', commander: 'Revolver' }[u.kind];
    const sp = spawnModel(u.team === 'human' ? 'Soldier' : 'Enemy', height, tint, gun, u.armor, u.team === 'human' ? { optic: u.optic, supp: u.supp, mag: u.extMag } : undefined, { id: u.id, cls: u.cls, kind: u.kind, weapon: u.weapon, helmet: u.helmet, gear: u.gear, sec: u.sec, grenades: u.grenades, mags: u.mags });
    if (!sp) { const p = this.makePrimitive(u); this.addBlob(p); return p; }
    if (u.team === 'alien' && u.kind === ('none' as string)) { // «сірі» світяться лише власними акцентами (очі, смуги), без загального світіння
      const glow = { trooper: 0x39ff7a, sniper: 0x35e0c0, psi: 0xb36bff, heavy: 0xc8ff3a, commander: 0xff3a3a, soldier: 0x39ff7a }[u.kind] ?? 0x39ff7a;
      sp.obj.traverse(o => { const mm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mm && 'emissive' in mm) { mm.emissive = new THREE.Color(glow); mm.emissiveIntensity = u.kind === 'commander' ? 0.14 : 0.07; } });
    }
    this.rigs.set(u.id, sp);
    this.play(u.id, 'Idle');
    if (u.team === 'alien') this.addRim(sp.obj, 0xa8ffb0, true); // бійці без підсвітки контуру — на вигляд природніші
    const UNI = uniformOf();
    if (u.team === 'human') { // силует крізь стіни: малюється лише там, де бійця щось закриває
      const sil: THREE.SkinnedMesh[] = [];
      sp.obj.traverse(c => { const sm = c as THREE.SkinnedMesh; if (!(sm as THREE.Mesh).isMesh) return; if (sm.isSkinnedMesh) sil.push(sm);
        for (const mm of ([] as THREE.Material[]).concat(sm.material)) { mm.stencilWrite = true; mm.stencilRef = 1; mm.stencilZPass = THREE.ReplaceStencilOp;
          const sc = mm as THREE.MeshStandardMaterial; if (sc.color && (mm.name === 'Character_Main' || mm.name === 'Pants')) sc.color.setHex(mm.name === 'Pants' ? UNI.pants : UNI.shirt); } }); // видимий боєць позначає свої пікселі; колір форми
      for (const sm of sil) { const s2 = new THREE.SkinnedMesh(sm.geometry, this.silMat); s2.bind(sm.skeleton, sm.bindMatrix); s2.renderOrder = 5; s2.frustumCulled = false; s2.castShadow = false; s2.userData.sil = true; s2.visible = false; sm.parent!.add(s2); s2.position.copy(sm.position); s2.quaternion.copy(sm.quaternion); s2.scale.copy(sm.scale); }
    }
    this.addBlob(sp.obj);
    if (u.team === 'alien') this.addBadge(sp.obj, u.kind, height);
    return sp.obj;
  }

  /** Значок типу над пришельцем: видно з будь-якої камери, кого бити першим. */
  private badgeTex = new Map<string, THREE.Texture>();
  private addBadge(o: THREE.Object3D, kind: string, h: number) {
    let t = this.badgeTex.get(kind);
    if (!t) {
      const [g, col] = ({ trooper: ['⚔', '#2f8f3a'], sniper: ['◎', '#0f7f74'], heavy: ['▣', '#6a6a10'], psi: ['✦', '#7a3fd0'], commander: ['★', '#c0392b'] } as Record<string, [string, string]>)[kind] ?? ['?', '#333'];
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d')!;
      c.beginPath(); c.arc(32, 32, 27, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 6; c.strokeStyle = '#16213a'; c.stroke();
      c.fillStyle = col; c.font = 'bold 34px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(g, 32, 34);
      t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; this.badgeTex.set(kind, t);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
    sp.scale.setScalar(0.34); sp.position.y = h + 0.32; sp.renderOrder = 5; o.add(sp);
  }

  /** Мягкая тень-пятно под юнитом — «привязывает» его к земле. */
  /** Обвідка світлом по контуру (френель): фігури не зливаються з темною землею й уночі. Сила — RIM (вночі більша). */
  private glintTex?: THREE.Texture; private glints = new Map<number, THREE.Sprite>();
  /** Уночі й у тумані здалеку видно лише пару світних очей прибульця (тіло ховає SHROUD). */
  private eyeGlints() {
    const on = SHROUD.value > 0.05 && this.quality !== 'low';
    for (const [id, g] of this.glints) if (!on || !this.unitMeshes.has(id)) { g.visible = false; if (!this.unitMeshes.has(id)) { this.scene.remove(g); g.material.dispose(); this.glints.delete(id); } }
    if (!on) return;
    const cam = this.camera.position, V = new THREE.Vector3(), F = new THREE.Vector3();
    for (const u of this.state.units) {
      if (u.team !== 'alien') continue; const m = this.unitMeshes.get(u.id); let g = this.glints.get(u.id);
      if (!m || !m.visible || u.hp <= 0 || u.down) { if (g) g.visible = false; continue; }
      const eye = (m.userData.eyeM ??= (() => { let r: THREE.Mesh | null = null; m.traverse(o => { const q = o as THREE.Mesh, mm = q.material as THREE.MeshStandardMaterial; if (!r && q.isMesh && !Array.isArray(mm) && mm.fog === false && mm.isMeshStandardMaterial && mm.emissiveIntensity > 2) r = q; }); return r ?? false; })()) as THREE.Mesh | false;
      if (!eye) continue;
      if (!eye.geometry.boundingBox) eye.geometry.computeBoundingBox(); eye.geometry.boundingBox!.getCenter(V); eye.localToWorld(V);
      const d = V.distanceTo(cam), face = F.set(Math.sin(m.rotation.y), 0, Math.cos(m.rotation.y)).dot(new THREE.Vector3(cam.x - V.x, 0, cam.z - V.z).normalize());
      const a = SHROUD.value * THREE.MathUtils.smoothstep(d, 6, 11) * THREE.MathUtils.smoothstep(face, -0.1, 0.4);
      if (a < 0.02) { if (g) g.visible = false; continue; }
      if (!g) {
        if (!this.glintTex) { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32; const x = cv.getContext('2d')!; for (const cx of [17, 47]) { const gr = x.createRadialGradient(cx, 16, 0, cx, 16, 12); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(cx - 14, 0, 28, 32); } this.glintTex = new THREE.CanvasTexture(cv); }
        g = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glintTex, color: (eye.material as THREE.MeshStandardMaterial).emissive.clone().multiplyScalar(2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        g.renderOrder = 6; g.userData.keep = true; this.glints.set(u.id, g); this.scene.add(g); }
      const w = 0.42 + d * 0.022; g.visible = true; g.position.copy(V); g.scale.set(w, w * 0.5, 1); g.material.opacity = a; g.material.rotation = 0;
    }
  }
  private addRim(o: THREE.Object3D, color: number, shroud = false) {
    o.traverse(c => {
      const mm = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mm || Array.isArray(mm) || !(mm as THREE.MeshStandardMaterial).isMeshStandardMaterial || mm.userData.rim) return;
      mm.userData.rim = true; const col = new THREE.Color(color), prev = mm.onBeforeCompile, prevKey = mm.customProgramCacheKey(); // поверх наявного шейдера (камуфляж тощо)
      mm.onBeforeCompile = (sh, r) => {
        prev.call(mm, sh, r);
        sh.uniforms.uRim = RIM; sh.uniforms.uRimCol = { value: col }; sh.uniforms.uSunV = SUN_RIM.dir; sh.uniforms.uSunC = SUN_RIM.col; sh.uniforms.uSunR = SUN_RIM.amt;
        if (shroud && mm.fog !== false) { sh.uniforms.uShroud = SHROUD; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uShroud;').replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 0.7, uShroud * smoothstep(6.5, 13.0, length(vViewPosition)));\n#endif'); } // уночі й у тумані здалеку видно лише світні очі
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim, uSunR; uniform vec3 uRimCol, uSunV, uSunC;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uSunR > 0.0) { vec3 vd = normalize(vViewPosition); float ed = pow(1.0 - clamp(abs(dot(normal, vd)), 0.0, 1.0), 4.0); totalEmissiveRadiance += uSunC * ed * max(0.0, -dot(uSunV, vd)) * (0.4 + 0.6 * max(0.0, dot(normal, uSunV))) * uSunR; }\ntotalEmissiveRadiance += uRimCol * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0) * uRim;');
      };
      mm.customProgramCacheKey = () => prevKey + (shroud ? '|rimS' : '|rim'); mm.needsUpdate = true;
    });
  }
  /** Контактна тінь під ногами: м'яка радіальна пляма (спільні геометрія й матеріал) — бійці «стоять» на землі навіть без тіней від сонця. */
  private blobGeo = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2);
  private contactMat = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  })();
  private blobMat = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  })();
  private addBlob(o: THREE.Object3D) {
    const b = new THREE.Mesh(this.blobGeo, this.blobMat);
    b.position.y = 0.025; b.renderOrder = 1; b.userData.blob = true;
    o.add(b);
    const c = new THREE.Mesh(this.blobGeo, this.contactMat); c.scale.set(0.58, 1, 0.48); c.position.y = 0.03; c.renderOrder = 1; c.userData.blob = true; o.add(c); // щільна контактна тінь просто під ногами
  }

  private makePrimitive(u: Unit): THREE.Object3D {
    const g = new THREE.Group();
    const look: Record<Unit['kind'], { color: number; scale: number; glow?: number }> = {
      soldier: { color: 0x4f7fb5, scale: 1 },
      trooper: { color: 0x7fd24a, scale: 1 },
      sniper: { color: 0x3f8f6a, scale: 1.1 },
      psi: { color: 0xb36bff, scale: 1, glow: 0x401a70 },
      heavy: { color: 0x6f8a2c, scale: 1.4 },
      commander: { color: 0xc0392b, scale: 1.55 },
    };
    const l = look[u.kind];
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.6, 4, 8), new THREE.MeshStandardMaterial({ color: l.color, emissive: l.glow ?? 0 }));
    body.position.y = 0.55;
    body.castShadow = true;
    g.add(body);
    if (u.team === 'alien') {
      const psi = u.kind === 'psi';
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshStandardMaterial({ color: psi ? 0xe0c0ff : 0x9be86a, emissive: psi ? 0x6a3aa8 : 0x1d3a0c }));
      head.position.y = psi ? 1.3 : 1.15; head.castShadow = true; g.add(head);
    }
    g.scale.setScalar(l.scale);
    return g;
  }

  private woundSig = new Map<number, string>();
  /** Красные повязки на раненых частях тела. */
  private markWounds(u: Unit) {
    const sig = (u.hurt ?? []).slice().sort().join(',');
    if (this.woundSig.get(u.id) === sig) return;
    const sp = this.rigs.get(u.id); if (!sp) return;
    this.woundSig.set(u.id, sig);
    sp.inner.traverse(o => { for (const c of [...o.children]) if (c.userData.wound) { o.remove(c); (c as THREE.Mesh).geometry?.dispose(); } });
    const names: Record<string, string> = { armL: 'UpperArm.L', armR: 'UpperArm.R', legL: 'UpperLeg.L', legR: 'UpperLeg.R', torso: 'Torso' };
    sp.obj.updateMatrixWorld(true);
    for (const part of u.hurt ?? []) {
      const b = sp.inner.getObjectByName(names[part]); if (!b) continue;
      const wp = b.getWorldPosition(new THREE.Vector3()), ws = b.getWorldScale(new THREE.Vector3()).x || 1;
      const kid = b.children.find(c => (c as THREE.Bone).isBone);
      if (kid) wp.lerp(kid.getWorldPosition(new THREE.Vector3()), 0.5);
      if (part === 'torso') { wp.y += 0.1; wp.add(new THREE.Vector3(0, 0, 0.15).applyQuaternion(sp.obj.getWorldQuaternion(new THREE.Quaternion()))); }
      const sz = (part === 'torso' ? 0.11 : 0.11) / ws;
      const m = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * (part === 'torso' ? 1 : 0.8), sz * (part === 'torso' ? 0.4 : 1)), new THREE.MeshStandardMaterial({ color: 0xb01818, roughness: 0.7, emissive: 0x440000 }));
      m.position.copy(b.worldToLocal(wp)); m.userData.wound = true; b.add(m);
    }
  }

  private courageSeen?: Set<number>;
  syncUnits(instant = false) {
    updateVision(this.state);
    { // кураж: третє вбивство за бій — золотий спалах, напис і звук (один раз на бійця)
      const cs = this.courageSeen ??= new Set(this.state.units.filter(u => u.courage).map(u => u.id));
      for (const u of this.state.units) if (u.courage && u.hp > 0 && !cs.has(u.id)) {
        cs.add(u.id); const x = u.x + 0.5, z = u.y + 0.5;
        this.floatText(x, z, 'КУРАЖ! +10', '#ffd34d', 0.7, true);
        this.burst(new THREE.Vector3(x, 1.2, z), 0xffd34d, 26, 3.2, 700);
        sfx('courage');
      }
    }
    const tg = this.state.units.find(u => u.id === this.state.targetId);
    if (tg && !isVisible(this.state, tg)) this.state.targetId = null;
    if (this.state.targetBarrel && !barrelAt(this.state, this.state.targetBarrel.x, this.state.targetBarrel.y)) this.state.targetBarrel = null;
    const alive = new Set<number>();
    for (const u of this.state.units) {
      if (u.hp <= 0 && this.held.has(u.id) && performance.now() - (this.heldT.get(u.id) ?? 0) > 3500) { this.held.delete(u.id); this.heldT.delete(u.id); } // запобіжник: якщо анімація пострілу зависла, загиблий однаково падає
      if (u.hp <= 0 && !this.held.has(u.id)) continue;
      alive.add(u.id);
      this.markWounds(u);
      { const pw = this.unitWpn.get(u.id), old0 = this.unitMeshes.get(u.id); if (pw && pw !== u.weapon && old0) { this.scene.remove(old0); this.unitMeshes.delete(u.id); this.rigs.delete(u.id); } this.unitWpn.set(u.id, u.weapon); } // сменили оружие — пересоздаём модель
      let m = this.unitMeshes.get(u.id);
      if (!m && u.team === 'alien' && !isVisible(this.state, u)) continue;
      const fromPit = !m && u.team === 'alien' && !!this.state.pits?.some(p => p.x === u.x && p.y === u.y); // пришельцев без видимости не создаём (огромные карты: сотни спящих)
      const inTrench = this.state.trenches.some(t => t.x === u.x && t.y === u.y);
      const inWater = this.state.terrain[u.y]?.[u.x] === 'water';
      const goal = new THREE.Vector3(u.x + 0.5, this.uy(u) - (inTrench && u.hp > 0 ? 0.2 : 0) - (inWater ? 0.3 : 0), u.y + 0.5); // в траншее боец стоит ниже бруствера
      const key = `${u.x},${u.y}`, prev = this.lastPos.get(u.id);
      if (prev && prev !== key) { const [px, py] = prev.split(',').map(Number); u.facing = Math.atan2(u.x - px, u.y - py); }
      this.lastPos.set(u.id, key);
      const q: Sfx[] = [];
      const pa = this.lastAmmo.get(u.id), ph = this.lastHp.get(u.id), ps = this.lastStance.get(u.id);
      if (pa !== undefined && u.ammo > pa) { q.push('reload'); this.reloadAt.set(u.id, 0); this.say(u, ['Перезаряджаю!', 'Прикрийте, міняю магазин!', 'Магазин!'], 0.5); }
      if (this.lastBleed.get(u.id) && !u.bleeding) q.push('bandage');
      if (ph !== undefined && u.hp > ph) { q.push('heal'); const md = this.state.units.find(v => v.team === 'human' && v.cls === 'medic' && v.hp > 0 && v.id !== u.id && Math.max(Math.abs(v.x - u.x), Math.abs(v.y - u.y)) <= 1); if (md) { this.reloadAt.set(md.id, this.clock.elapsedTime); } } // той, хто лікує, схиляється до пораненого
      if (ps !== undefined && ps !== u.stance) q.push(u.stance === 'prone' ? 'stanceProne' : 'stance');
      if (this.lastOw.get(u.id) === false && u.overwatch) q.push('overwatch');
      this.lastAmmo.set(u.id, u.ammo); this.lastHp.set(u.id, u.hp); this.lastBleed.set(u.id, u.bleeding);
      this.lastStance.set(u.id, u.stance); this.lastOw.set(u.id, u.overwatch);
      if (this.sndReady && q.length && isVisible(this.state, u)) { const pan = this.panOf(u.x + 0.5, u.y + 0.5); q.forEach((k, i) => setTimeout(() => sfx(k, { pan, variant: k === 'reload' ? catOf(u.weapon) ?? undefined : undefined, slow: 1 / TS }), i * 170)); }
      if (!m) { m = this.makeUnit(u); m.rotation.order = 'YXZ'; m.position.copy(goal); m.rotation.y = u.facing; this.unitMeshes.set(u.id, m); this.scene.add(m); if (fromPit) { this.emerges.set(u.id, this.clock.elapsedTime); sfx('emerge'); this.burst(new THREE.Vector3(u.x + 0.5, this.uy(u) + 0.1, u.y + 0.5), 0x7a6a4a, 18, 2.2, 700); } }
      this.goals.set(u.id, goal);
      m.visible = isVisible(this.state, u);
      if (instant) m.position.copy(goal);
    }
    for (const [id, m] of this.unitMeshes) {
      if (alive.has(id) || this.dying.has(id)) continue;
      const sp0 = this.rigs.get(id); if (sp0?.hold) endReload(sp0.hold); this.reloadAt.delete(id);
      if (sp0?.inner && sp0.inner.rotation.x > 0.6) { // загинув лежачи: лишається лежати як є (кліп падіння поверх пози «лежачи» ставив тіло сторч)
        for (const a of sp0.actions.values()) a.paused = true; this.anim.set(id, 'Death'); // не stop: зупинка повертає кістки в позу прив’язки (T-поза)
        this.corpses.set(id, m); this.unitMeshes.delete(id); this.goals.delete(id);
      } else if (sp0?.actions.has('Death')) {
        if (sp0.inner) { sp0.inner.rotation.set(0, 0, 0); sp0.inner.position.z = 0; sp0.inner.position.y = 0; } // падіння з пози стоячи, без нахилу бігу й віддачі
        this.dying.add(id);
        const isAl = this.state.units.find(v => v.id === id)?.team === 'alien', react = isAl && sp0.actions.has('HitReact') ? 260 : 0;
        if (react) { // прибулець: здригається від удару, хитається — і лише тоді падає; з рани бризкає зелене
          this.play(id, 'HitReact', true); this.burst(m.position.clone().setY(m.position.y + 0.9), 0x7dff4a, 14, 1.1, 700);
          setTimeout(() => { if (this.dying.has(id)) this.play(id, 'Death', true); }, react);
        } else this.play(id, 'Death', true);
        setTimeout(() => { // фіксуємо останній кадр падіння: труп лежить, а не стоїть у позі прив’язки
          const r = this.rigs.get(id), a = r?.actions.get('Death');
          if (r && a) { r.mixer.stopAllAction(); a.reset().play(); a.time = a.getClip().duration; a.paused = true; r.mixer.update(0); }
          this.corpses.set(id, m); this.unitMeshes.delete(id); this.goals.delete(id); this.dying.delete(id);
          if (isAl) { this.burst(m.position.clone().setY(m.position.y + 0.2), 0x5fd13a, 10, 0.5, 900); setTimeout(() => this.dissolve(id, m), 1400); } // калюжка слизу при падінні
        }, 1300 + react);
      } else { m.rotation.z = Math.PI / 2; m.position.y += 0.15; this.corpses.set(id, m); this.unitMeshes.delete(id); this.goals.delete(id); }
    }
    for (const m of this.corpses.values()) { const cx = Math.floor(m.position.x), cy = Math.floor(m.position.z); m.visible = !!this.state.seen[cy]?.[cx]; }
    if (this.worldHold) return; // граната ще летить: дим, вогонь, руйнування — лише після вибуху
    this.syncSmoke();
    this.syncCaptives();
    if (this.state.zone && !this.zoneBuilt) this.buildZone();
    for (const [k, m] of this.coverMeshes) {
      const [cx, cy] = k.split(',').map(Number);
      if (this.state.cover[cy][cx] === 'none') {
        this.scene.remove(m); this.coverMeshes.delete(k); this.batchDirty = true;
        if (this.sndReady && performance.now() - this.crumbleAt > 400) { this.crumbleAt = performance.now(); sfx('crumble'); }
      }
    }
    if (this.batchDirty) { this.batchDirty = false; this.batchCover(); }
    if (this.holes.length) this.pruneHoles();
    this.syncTactics();
    for (const b of this.state.beacons) {
      const m = this.beaconMeshes.get(`${b.x},${b.y}`);
      if (b.done && m) {
        this.beaconMeshes.delete(`${b.x},${b.y}`);
        this.scene.remove(m);
        const p = new THREE.Vector3(b.x + 0.5, 0.5 + this.hy(b.x, b.y), b.y + 0.5);
        this.burst(p, 0xffb050, 30, 5, 650);
        this.burst(p, 0x555555, 16, 3, 800);
        sfx('grenade');
      }
    }
    // разрушенные дома (обломки) и мосты (вода)
    for (const hs of this.state.houses) { const h = this.houseMeshes.get(hs.id); if (h && hs.hp < h.hp && hs.hp < 6) this.hurtHouse(h, hs.hp, true); }
    for (const [id, h] of this.houseMeshes) {
      if (this.state.houses.some(x => x.id === id)) continue;
      this.houseMeshes.delete(id);
      this.collapseHouse(h);
      for (let yy = h.hs.y; yy < h.hs.y + h.hs.h; yy++) for (let xx = h.hs.x; xx < h.hs.x + h.hs.w; xx++) {
        const rk = this.makeRubble(xx, yy) ?? this.makeRock('half', xx, yy, xx * 3 + yy);
        this.scene.add(rk);
        this.coverMeshes.set(`${xx},${yy}`, rk); this.batchDirty = true;
      }
    }
    for (const [k, g] of this.bridgeMeshes) {
      const [bx, by] = k.split(',').map(Number);
      if (this.state.bridges.some(b => b.x === bx && b.y === by)) continue;
      this.scene.remove(g);
      this.bridgeMeshes.delete(k);
      sfx('splash');
      if (this.waterMat) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.waterMat);
        pl.rotation.x = -Math.PI / 2; pl.position.set(bx + 0.5, 0.03, by + 0.5);
        this.scene.add(pl);
      }
    }
    this.syncFire();
    this.syncTrenches();
    for (const [k, o] of this.barrelMeshes) {
      const [bx, by] = k.split(',').map(Number);
      if (!this.state.barrels.some(b => b.x === bx && b.y === by)) { this.scene.remove(o); this.barrelMeshes.delete(k); }
    }
    // мины сапёра
    const live = new Set(this.state.mines.map(m => `${m.x},${m.y}`));
    for (const m of this.state.mines) {
      const k = `${m.x},${m.y}`;
      if (this.mineMeshes.has(k) || (m.alien && !m.seen)) { if (m.alien && !m.seen) live.delete(k); continue; } // непомічена пастка невидима
      const g = new THREE.Group();
      g.position.set(m.x + 0.5, this.hy(m.x, m.y), m.y + 0.5);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0x2a2f2a }));
      disc.position.y = 0.04;
      if (m.alien) { (disc.material as THREE.MeshStandardMaterial).color.setHex(0x2c3a2a); (disc.material as THREE.MeshStandardMaterial).emissive.setHex(0x1f5a18); } // пастка прибульців — зеленувата
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), new THREE.MeshBasicMaterial({ color: m.alien ? 0x7dff4a : 0xff3030 }));
      dot.rotation.x = -Math.PI / 2; dot.position.y = 0.075;
      g.add(disc, dot);
      this.scene.add(g);
      this.mineMeshes.set(k, g);
      if (this.sndReady) sfx('mine');
    }
    for (const [k, o] of this.mineMeshes) if (!live.has(k)) { this.scene.remove(o); this.mineMeshes.delete(k); }
    this.sndReady = true;
    this.updateFog();
    if (this.state.huge) this.updateBuildingVis();
    this.drawHighlight();
  }

  /** Перемещение с короткой паузой на анимацию. */
  /** Знак «!» над заметившими бойцов пришельцами. */
  alertFx(ids: number[]) {
    let any = false;
    for (const id of ids) {
      const u = this.state.units.find(v => v.id === id);
      if (u && isVisible(this.state, u)) { this.floatText(u.x + 0.5, u.y + 0.5, '!', '#ffd34d', 0.4); any = true; }
    }
    if (any) { sfx('alert'); setTimeout(() => sfx('radio'), 380);
      const al = this.state.units.find(v => v.id === ids[0]), hs = this.state.units.filter(v => v.team === 'human' && v.hp > 0);
      if (al && hs.length) { const h = hs.reduce((b, v) => Math.hypot(v.x - al.x, v.y - al.y) < Math.hypot(b.x - al.x, b.y - al.y) ? v : b); setTimeout(() => this.say(h, ['Контакт!', 'Нас помітили!', 'Ворог попереду!'], 0.8), 700); } }
  }

  /** Шаги: два за клетку, тише вдали от камеры; пришельцы тяжелее (ниже тоном). */
  private stepFx(u: Unit) {
    const t = this.controls.target;
    const d = Math.hypot(u.x + 0.5 - t.x, u.y + 0.5 - t.z);
    const vol = Math.max(0.2, 1 - d / 28);
    const heavy = u.kind === 'heavy' || u.kind === 'commander';
    const pitch = u.team === 'alien' ? (heavy ? 0.7 : 0.85) : 1;
    const sv = this.state.terrain[u.y]?.[u.x] === 'water' ? 'water' : this.state.bidx && this.state.bidx[u.y * this.state.size + u.x] > 0 ? 'floor' : this.state.roadm?.[u.y * this.state.size + u.x] ? 'road' : 'grass', pan = this.panOf(u.x + 0.5, u.y + 0.5);
    sfx('step', { vol, pitch, variant: sv, pan });
    if (u.team === 'alien' && heavy && sv !== 'water' && sv !== 'floor' && isVisible(this.state, u)) this.decal(u.x + 0.5 + (Math.random() - 0.5) * 0.3, u.y + 0.5 + (Math.random() - 0.5) * 0.3, 0x2a241c, 0.16 + Math.random() * 0.08, 0.32); // важкий прибулець лишає вм'ятини
    setTimeout(() => sfx('step', { vol: vol * 0.8, pitch: pitch * 0.92, variant: sv, pan }), 1000 / speedOf(u) / 2);
    this.footprint(u);
  }

  /** Бред по воде: маленькие круги и брызги из-под ног. */
  private wade(u: Unit) {
    const x = u.x + 0.5, z = u.y + 0.5;
    this.burst(new THREE.Vector3(x, 0.08, z), 0xd8ecff, 7, 1.6, 420);
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24), new THREE.MeshBasicMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, -0.25, z);
    this.scene.add(m);
    void this.tween(900, k => { m.scale.setScalar(0.15 + k * 0.6); (m.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k); }).then(() => { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
    if (this.sndReady) sfx('splash', { vol: 0.35 });
  }

  /** Следы: чередуются левая и правая нога, тёмные пятна, на песке и руинах светлее; медленно исчезают. Ползком — борозда. */
  private footprint(u: Unit) {
    if (u.team === 'alien' && !isVisible(this.state, u)) return;
    if (this.state.terrain[u.y]?.[u.x] === 'water') { this.wade(u); return; }
    const um = this.unitMeshes.get(u.id), tr = this.trails.get(u.id), crawl = u.stance === 'prone', f = um && tr?.yaw !== undefined ? um.rotation.y : u.facing; // слід там, де фігура йде зараз
    const cx = um && tr?.yaw !== undefined ? um.position.x : u.x + 0.5, cz = um && tr?.yaw !== undefined ? um.position.z : u.y + 0.5;
    const sx = Math.cos(f), sz = -Math.sin(f); // вбок от направления взгляда
    this.printSide = -this.printSide || 1;
    const off = crawl ? 0 : 0.11 * this.printSide;
    const snow = GROUND_SNOW.value > 0, col = snow ? 0x56637a : this.state.biome === 'ruins' ? 0x4a4234 : 0x1d2a14; // на снігу — сині вдавлені сліди, тримаються довше
    const m = new THREE.Mesh(crawl ? this.printGeo : this.bootGeo, new THREE.MeshLambertMaterial({ color: col, map: crawl ? null : this.bootTex, transparent: true, opacity: snow ? 0.55 : 0.38, depthWrite: false })); // с освещением: ночью след не светится; стоячи — відбиток чобота
    if (crawl) { m.rotation.x = -Math.PI / 2; m.rotation.z = f; m.scale.set(2.4, 1.2, 1); } else m.rotation.y = f + Math.PI;
    m.position.set(cx + sx * off - Math.sin(f) * 0.12, this.uy(u) + 0.025, cz + sz * off - Math.cos(f) * 0.12);
    this.scene.add(m);
    this.prints.push({ m, t0: this.clock.elapsedTime });
    if (this.prints.length > (snow ? 520 : 260)) { const o = this.prints.shift()!; this.scene.remove(o.m); (o.m.material as THREE.Material).dispose(); }
    if (!crawl && u.stance !== 'kneel') this.burst(new THREE.Vector3(u.x + 0.5, this.uy(u) + 0.05, u.y + 0.5), 0xb9a984, 3, 0.7, 380); // пыль из-под ног
  }

  /** Высота ствола/груди над землёй по стойке. */
  private eye(u: Unit) { return u.stance === 'prone' ? 0.3 : u.stance === 'kneel' ? 0.62 : 0.9; }

  async moved(u?: Unit) {
    this.syncUnits();
    if (u && u.team === 'alien' && !isVisible(this.state, u)) return; // в тумане не ждём: игрок этого не видит
    if (u) this.stepFx(u);
    if (u && isVisible(this.state, u)) this.focusOn(u.x, u.y);
    await sleep(Math.round((this.state.rt ? 800 : 1000) / speedOf(u))); // в реальном времени следующий шаг выдаётся до прихода в клетку
  }

  /** Экранные координаты клетки (для отладки и тестов). */
  screenOf(x: number, y: number) {
    const v = new THREE.Vector3(x + 0.5, 0.3 + this.hy(x, y), y + 0.5).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * r.width + r.left, y: (-v.y * 0.5 + 0.5) * r.height + r.top };
  }

  // --- камера и графика ---
  /** Переместить камеру в клетку (миникарта), независимо от режима «Камера: авто». */
  /** Откатить последний ход бойца (если он больше ничего не делал). */
  undoMove(): boolean {
    const s = this.state, k = s.undo;
    if (!k || s.busy || s.turn !== 'human') return false;
    const u = s.units.find(v => v.id === k.id && v.hp > 0);
    if (!u || `${u.x},${u.y},${u.ap},${u.ammo},${u.stance},${u.overwatch},${s.log.length}` !== k.fp) { s.undo = undefined; return false; }
    u.x = k.x; u.y = k.y; u.ap = k.ap; u.stance = k.stance; u.overwatch = k.overwatch; u.facing = k.facing;
    s.undo = undefined;
    this.syncUnits(true);
    return true;
  }
  panTo(x: number, y: number, unit = false) { this.focus = new THREE.Vector3(x + 0.5, 0, y + 0.5); if (unit) this.ahead(this.focus); }
  /** Зсув цілі камери вперед по погляду — боєць опиняється в нижній частині екрана, видно більше попереду */
  private ahead(v: THREE.Vector3) { const c = this.camera.position, t = this.controls.target, fx = t.x - c.x, fz = t.z - c.z, l = Math.hypot(fx, fz); if (l < 0.5) return v; const k = Math.min(9, c.distanceTo(t) * 0.24) / l; v.x += fx * k; v.z += fz * k; return v; }
  focusOn(x: number, y: number) { if (this.autoCam && !this.state.rt) this.focus = new THREE.Vector3(x + 0.5, 0, y + 0.5); }
  unfocus() { this.focus = null; }
  /* ---------- погода, следы, подсказки ---------- */
  private hemi!: THREE.HemisphereLight;
  private boltT = 6; private boltAge = 9;
  private boltLight = new THREE.HemisphereLight(0xdfe8ff, 0x7a8090, 0);
  private weatherOn = (() => { try { return localStorage.getItem('alien-pressure:weather') !== 'off'; } catch { return true; } })();
  private rain: THREE.LineSegments | null = null;
  private torch: THREE.SpotLight | null = null;
  private beam: THREE.Mesh | null = null;
  private pools: THREE.Mesh[] = []; private poolTex?: THREE.Texture;
  private beams: THREE.Mesh[] = []; // промені ліхтарів інших бійців (без справжнього світла — лише видимий конус)
  private mistAmt = 0; private mist: THREE.Mesh[] = [];
  private grassChunks: THREE.InstancedMesh[] = [];
  private followV = new THREE.Vector3(); private dragging = false;
  private shake = 0; private shakeV = new THREE.Vector3();
  private reloadAt = new Map<number, number>(); private shT = new THREE.Vector2(1e9, 0);
  private silMat = new THREE.MeshBasicMaterial({ color: 0x5fd0ff, transparent: true, opacity: 0.38, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc }); // лише там, де самого бійця не видно
  private cheered = false; private waved = new Set<number>();
  private hoverSq = (() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.465, 4, 1, Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.6, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2; return m; })();
  private embers: { x: number; y: number; z: number; t0: number; life: number }[] = [];
  private flashA = 0; private flashEl = Object.assign(document.createElement('div'), { style: 'position:absolute;inset:0;background:#fff3d6;opacity:0;pointer-events:none' });
  private frus = new THREE.Frustum(); private frusM = new THREE.Matrix4(); private frusS = new THREE.Sphere(new THREE.Vector3(), 1.3);
  /** Ранковий туман: два низькі шари з рухомим шумом, густіші в низинах (за висотою рельєфу). */
  private updateMist() {
    if (!this.mist.length && this.mistAmt > 0.01) {
      const n = this.state.size;
      for (const [y, a] of [[0.22, 0.58], [0.62, 0.36]] as const) {
        const g = new THREE.PlaneGeometry(n + 24, n + 24, Math.min(96, n + 24), Math.min(96, n + 24)).rotateX(-Math.PI / 2), pp = g.attributes.position, lo = new Float32Array(pp.count);
        for (let i = 0; i < pp.count; i++) lo[i] = Math.max(0, Math.min(1, (0.25 - this.hs(n / 2 + pp.getX(i), n / 2 + pp.getZ(i))) / 0.7)); // нижче рельєф — густіше
        g.setAttribute('lo', new THREE.BufferAttribute(lo, 1));
        const mat = new THREE.ShaderMaterial({
          uniforms: { uTime: WIND.uTime, uA: { value: 0 }, uMax: { value: a }, uCol: { value: new THREE.Color(0xf0e2d4) } }, transparent: true, depthWrite: false, fog: false,
          vertexShader: 'attribute float lo; varying float vLo; varying vec2 vP; void main(){ vLo = lo; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: `uniform float uTime, uA, uMax; uniform vec3 uCol; varying float vLo; varying vec2 vP;
float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1,0)), f.x), mix(hs(i + vec2(0,1)), hs(i + vec2(1,1)), f.x), f.y); }
void main(){ vec2 q = vP * 0.11 + vec2(uTime * 0.035, uTime * 0.015); float k = nz(q) * 0.6 + nz(q * 2.3 + 7.1) * 0.4; float a = smoothstep(0.3, 0.8, k) * (0.35 + 0.65 * vLo) * uA * uMax; gl_FragColor = vec4(uCol, a); }`,
        });
        const m = new THREE.Mesh(g, mat); m.position.set(n / 2, y, n / 2); m.renderOrder = 6; m.frustumCulled = false; m.userData.keep = true;
        this.scene.add(m); this.mist.push(m);
      }
    }
    for (const m of this.mist) { (m.material as THREE.ShaderMaterial).uniforms.uA.value = this.mistAmt; m.visible = this.mistAmt > 0.01; }
  }
  private trail: { x: number; z: number; t: number }[] = []; private trailT = 0; private trailLast = new Map<number, string>();
  /** Трава приминається під бійцями (6 найближчих до камери) і повільно випрямляється слідом (6 свіжих точок, ~3 с). */
  private updateGrassPush() {
    const P = WIND.uPush.value, now = this.clock.elapsedTime, tg = this.controls.target;
    const near: [number, THREE.Object3D][] = [];
    for (const u of this.state.units) { if (u.hp <= 0 || (u.fl ?? 0) > 0) continue; const m = this.unitMeshes.get(u.id); if (m && m.visible) near.push([(m.position.x - tg.x) ** 2 + (m.position.z - tg.z) ** 2, m]); }
    near.sort((a, b) => a[0] - b[0]);
    if (now - this.trailT > 0.3) {
      this.trailT = now;
      for (const [, m] of near.slice(0, 6)) { const id = m.id, k = `${Math.round(m.position.x * 2)},${Math.round(m.position.z * 2)}`; if (this.trailLast.get(id) !== k) { this.trailLast.set(id, k); this.trail.push({ x: m.position.x, z: m.position.z, t: now }); } }
      this.trail = this.trail.filter(p => now - p.t < 3).slice(-6);
    }
    for (let i = 0; i < 6; i++) { const m = near[i]?.[1]; if (m) P[i].set(m.position.x, m.position.z, 1, 1); else P[i].set(0, 0, 0, 0); } // w=1 — живий юніт: трава біля ніг ще й у тіні
    for (let i = 0; i < 6; i++) { const p = this.trail[this.trail.length - 1 - i]; if (p) P[6 + i].set(p.x, p.z, 0.8 * (1 - (now - p.t) / 3), 0); else P[6 + i].z = 0; }
  }
  /** Видимий промінь ліхтаря (несправжнє об'ємне світло): адитивний конус, яскравіший біля бійця й м'який по краях. */
  private flies?: THREE.Points;
  /** Світлячки вночі в лісі й біля озера: 48 цяток кружляють біля камери, блимають. */
  private updateFlies() {
    const on = this.nightAmt > 0.5 && (this.state.biome === 'forest' || this.state.biome === 'lake') && this.quality !== 'low';
    if (!on) { if (this.flies) this.flies.visible = false; return; }
    if (!this.flies) {
      const n = 48, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), r = new Float32Array(n);
      for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 30; p[i * 3 + 1] = 0.4 + Math.random() * 1.6; p[i * 3 + 2] = (Math.random() - 0.5) * 30; r[i] = Math.random() * 100; }
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() } },
        vertexShader: `uniform float uT; uniform vec3 uC; attribute float aR; varying float vA;
          void main(){ vec3 p = position; p.xz = uC.xz + mod(p.xz - uC.xz + 15.0, 30.0) - 15.0; p.x += sin(uT*0.7+aR)*0.6; p.z += cos(uT*0.5+aR*1.3)*0.6; p.y += sin(uT*1.1+aR*2.0)*0.25 + uC.y;
            vA = 0.15 + 0.85 * pow(max(0.0, sin(uT*1.7+aR*5.0)), 2.0); vec4 mv = modelViewMatrix*vec4(p,1.0); gl_PointSize = 150.0/(-mv.z); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); gl_FragColor = vec4(vec3(0.85,1.0,0.4)*vA*1.6, 1.0)*pow(smoothstep(0.5,0.0,d), 1.5); }` });
      this.flies = new THREE.Points(g, mat); this.flies.frustumCulled = false; this.scene.add(this.flies);
    }
    this.flies.visible = true;
    const u = (this.flies.material as THREE.ShaderMaterial).uniforms; u.uT.value = this.clock.elapsedTime; const t = this.controls.target; u.uC.value.set(t.x, this.hs(t.x, t.z), t.z);
  }

  private makeBeam() {
    const H = 7, g = new THREE.ConeGeometry(1.7, H, 24, 1, true); g.translate(0, -H / 2, 0); g.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 }, uCol: { value: new THREE.Color(0xffe2b0) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ vZ = position.z / 7.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uI; uniform vec3 uCol; varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ float a = pow(1.0 - clamp(vZ, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.08, vZ) * pow(abs(dot(vN, vV)), 1.5) * uI; gl_FragColor = vec4(uCol * a, a); }',
    });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; m.userData.keep = true;
    return m;
  }
  private smokeMeshes = new Map<string, THREE.Mesh>();
  private worldHold = 0;
  /** Камера не пірнає під землю й не залазить у будинки: тримаємо її над рельєфом і над дахом, якщо вона над будинком. */
  private camGuard() {
    const p = this.camera.position, n = this.state.size;
    let floor = this.hs(Math.max(0, Math.min(n, p.x)), Math.max(0, Math.min(n, p.z))) + 0.7;
    for (const b of this.state.bldgs ?? []) { if (b.x === undefined || b.y === undefined) continue; const m = 0.6;
      if (p.x > b.x - m && p.x < b.x + b.w + m && p.z > b.y - m && p.z < b.y + b.d + m) floor = Math.max(floor, this.hy(b.x + (b.w >> 1), b.y + (b.d >> 1)) + b.floors * STOREY + (b.roof === 'gable' ? 1.6 : 0.6)); }
    if (p.y < floor) { p.y = floor; this.camera.lookAt(this.controls.target); }
  }
  /** Кидок: замах, граната вилітає з руки на звуці кидка й летить дугою; повертається, коли впала. */
  private async lob(u: Unit, x: number, y: number, color: number) {
    this.play(u.id, 'Punch', true);
    sfx('pin'); await sleep(200); sfx('throw');
    const am = this.unitMeshes.get(u.id), yaw = Math.atan2(x - u.x, y - u.y);
    const from = new THREE.Vector3(am?.position.x ?? u.x + 0.5, 1.15 + this.uy(u), am?.position.z ?? u.y + 0.5).add(new THREE.Vector3(Math.sin(yaw) * 0.3, 0, Math.cos(yaw) * 0.3)); // з руки, трохи попереду
    const to = new THREE.Vector3(x + 0.5, 0.1 + this.hy(x, y), y + 0.5), dist = from.distanceTo(to);
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), new THREE.MeshStandardMaterial({ color }));
    this.scene.add(g);
    await this.tween(350 + dist * 60, k => { g.position.lerpVectors(from, to, k); g.position.y += Math.sin(k * Math.PI) * (1.2 + dist * 0.15); g.rotation.x += 0.3; });
    this.scene.remove(g); g.geometry.dispose(); (g.material as THREE.Material).dispose();
    return to;
  }
  private decals: THREE.Mesh[] = [];
  private pathLine: THREE.InstancedMesh | null = null;
  /** Екранні координати (px відносно полотна) точки над юнітом або клітинкою: для інтерфейсу прямо на карті. */
  screenOfUnit(id: number, h = 1.7): { x: number; y: number; ok: boolean } | null {
    const m = this.unitMeshes.get(id) ?? this.corpses.get(id); if (!m) return null;
    return this.projectPt(m.position.x, m.position.y + h, m.position.z);
  }
  private projectPt(x: number, y: number, z: number) {
    const v = new THREE.Vector3(x, y, z).project(this.camera), r = this.renderer.domElement.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * r.width + r.left, y: (-v.y * 0.5 + 0.5) * r.height + r.top, ok: v.z > -1 && v.z < 1 };
  }
  hover: { sx: number; sy: number; text: string } | null = null;
  getWeather(): Weather { if (this.state.todOn) return 'clear'; return (this.state.weather as Weather | undefined) ?? weatherOf(this.state.missionNo, this.state.biome); }
  private viewSq = (() => { try { return localStorage.getItem('alien-pressure:viewsq') === 'on'; } catch { return false; } })();
  isViewSq() { return this.viewSq; }
  setViewSq(on: boolean) {
    this.viewSq = on;
    try { localStorage.setItem('alien-pressure:viewsq', on ? 'on' : 'off'); } catch { /* ignore */ }
    this.drawHighlight();
  }
  isWeatherOn() { return this.weatherOn; }
  setWeatherOn(on: boolean) {
    this.weatherOn = on;
    try { localStorage.setItem('alien-pressure:weather', on ? 'on' : 'off'); } catch { /* ignore */ }
    this.applyWeather();
  }
  private baseFog: { color: number; near: number; far: number } | null = null;
  private nightAmt = 0; private todT = 0;
  private lampPos = new Map<string, number[][]>();
  private lampLights: THREE.PointLight[] = [];
  /** Плавная смена дня и ночи: интерполяция ключевых кадров освещения и неба. */
  private applyTod(tod: number) {
    if (!this.baseFog) return;
    let i = 0; while (i < TOD_KEYS.length - 2 && tod >= TOD_KEYS[i + 1][0]) i++;
    const [t0, k0] = TOD_KEYS[i], [t1, k1] = TOD_KEYS[i + 1], f0 = Math.min(1, Math.max(0, (tod - t0) / (t1 - t0 || 1))), f = f0 * f0 * (3 - 2 * f0);
    const A = LIGHT[k0], B = LIGHT[k1], fog = this.scene.fog as THREE.Fog, mix = (a: number, b: number) => a + (b - a) * f;
    this.mistAmt = (k0 === 'dawn' ? 1 - f : 0) + (k1 === 'dawn' ? f : 0); // ранковий туман у низинах
    this.renderer.toneMappingExposure = mix(A.exp, B.exp);
    this.sun.color.copy(new THREE.Color(A.sun).lerp(new THREE.Color(B.sun), f)); this.sun.intensity = mix(A.sunI, B.sunI); this.hemi.intensity = mix(A.hemi, B.hemi);
    this.sunOff.set(mix(A.off[0], B.off[0]), mix(A.off[1], B.off[1]), mix(A.off[2], B.off[2]));
    const base = new THREE.Color(this.baseFog.color), fc = (L: typeof A) => L.fogTo === null ? base.clone() : base.clone().lerp(new THREE.Color(L.fogTo), L.fogAmt);
    const sa = SKY[k0] ?? SKY.clear, sb = SKY[k1] ?? SKY.clear, hor = new THREE.Color(sa.hor).lerp(new THREE.Color(sb.hor), f);
    fog.color.copy(fc(A).lerp(fc(B), f)).lerp(hor, 0.55 * (1 - mix(A.night, B.night))); // дымка в цвет горизонта днём
    fog.near = mix(A.near ?? this.baseFog.near, B.near ?? this.baseFog.near); fog.far = mix(A.far ?? this.baseFog.far, B.far ?? this.baseFog.far);
    const u = this.skyU;
    if (u) {
      u.top.value.copy(new THREE.Color(sa.top).lerp(new THREE.Color(sb.top), f)); u.mid.value.copy(new THREE.Color(sa.mid).lerp(new THREE.Color(sb.mid), f)); u.hor.value.copy(hor);
      u.sunCol.value.copy(new THREE.Color(sa.sun).lerp(new THREE.Color(sb.sun), f)); u.cloudCol.value.copy(new THREE.Color(sa.cc).lerp(new THREE.Color(sb.cc), f));
      u.cloud.value = mix(sa.cloud, sb.cloud); u.stars.value = mix(sa.stars, sb.stars);
      u.sunDir.value.set(mix(sa.dir[0], sb.dir[0]), mix(sa.dir[1], sb.dir[1]), mix(sa.dir[2], sb.dir[2]));
    }
    { // заповнююче світло в кольорі неба: на світанку рожеве, на заході теплий бузок, уночі синє; знизу — відбите від сонця
      const sky = new THREE.Color(sa.mid).lerp(new THREE.Color(sb.mid), f), sc = new THREE.Color(sa.sun).lerp(new THREE.Color(sb.sun), f);
      const gw = (k0 === 'dusk' || k0 === 'dawn' ? 1 - f : 0) + (k1 === 'dusk' || k1 === 'dawn' ? f : 0); // на заході/світанку все бере колір неба сильніше
      this.hemi.color.set(0xc2d0e0).lerp(sky, 0.25 + 0.2 * gw); this.hemi.groundColor.set(0x5a5040).lerp(sc, 0.12 + 0.13 * gw);
    }
    this.nightAmt = mix(A.night, B.night);
    this.sun.shadow.intensity = 1 - 0.3 * this.nightAmt;
    WINDOW_GLOW.value = this.nightAmt; setWeatherVisuals(this.nightAmt, false);
    if (this.torch) this.torch.intensity = 75 * Math.min(1, this.nightAmt * 1.3);
  }
  /** Звуковая сцена: гулкость от плотности застройки вокруг камеры и фон дня/ночи. */
  private updateSoundScape() {
    const s = this.state, t = this.controls.target;
    if (s.bidx) { let b = 0, n = 0; for (let y = Math.max(0, Math.floor(t.z) - 14); y < Math.min(s.size, Math.floor(t.z) + 14); y += 2) for (let x = Math.max(0, Math.floor(t.x) - 14); x < Math.min(s.size, Math.floor(t.x) + 14); x += 2) { n++; if (s.bidx[y * s.size + x] > 0) b++; } setReverb(n ? Math.min(1, (b / n) * 3.5) : 0); } else setReverb(0.1);
    setLife(this.nightAmt, this.weatherOn && this.getWeather() !== 'rain');
  }
  /** Реальный свет фонарей: несколько ближайших к камере зажигаются по ночам, у ближайшего — тень. */
  private updateLampLights() {
    const all: number[][] = []; for (const l of this.lampPos.values()) for (const p of l) all.push(p);
    const t = this.controls.target, n = this.lampLights.length;
    all.sort((a, b) => ((a[0] - t.x) ** 2 + (a[2] - t.z) ** 2) - ((b[0] - t.x) ** 2 + (b[2] - t.z) ** 2));
    for (let i = 0; i < n; i++) { const p = all[i], L = this.lampLights[i]; if (p) { L.position.set(p[0] + 0.36, p[1] + 1.78, p[2]); L.intensity = L.userData.b = 20 * this.nightAmt; } else L.intensity = L.userData.b = 0; }
  }

  private applyWeather() {
    const fog = this.scene.fog as THREE.Fog;
    if (!this.baseFog) this.baseFog = { color: fog.color.getHex(), near: fog.near, far: fog.far };
    const w = this.weatherOn ? this.getWeather() : 'clear';
    this.nightAmt = w === 'night' ? 1 : w === 'dusk' ? 0.3 : 0;
    WINDOW_GLOW.value = this.nightAmt; setWeatherVisuals(this.nightAmt, w === 'rain');
    GROUND_WET.value = ROAD_WET.value = WET.value = w === 'rain' ? 1 : 0;
    GROUND_SNOW.value = SNOW.value = w === 'snow' ? 1 : 0; WEATHER_FX.rain.value = w === 'rain' ? 1 : 0; WEATHER_FX.snow.value = w === 'snow' ? 1 : 0; for (const o of this.lilies) o.visible = w !== 'snow';
    if (this.grassMat) this.grassMat.visible = w !== 'snow'; // трава під снігом
    for (const b of this.grassChunks) b.visible = w !== 'snow';
    this.mistAmt = w === 'dawn' ? 1 : w === 'fog' ? 0.6 : 0;
    if (this.skyU) { // небо по погоде: цвета, облака, звёзды, солнце или луна
      const k = SKY[w] ?? SKY.clear, u = this.skyU;
      u.top.value.set(k.top); u.mid.value.set(k.mid); u.hor.value.set(k.hor); u.sunCol.value.set(k.sun); u.cloudCol.value.set(k.cc);
      u.cloud.value = k.cloud; u.stars.value = k.stars; u.sunDir.value.set(...k.dir);
    }
    this.hemi.color.set(0xc2d0e0); this.hemi.groundColor.set(0x5a5040);
    if (w !== 'clear') { const k = SKY[w] ?? SKY.clear; const gw = w === 'dusk' || w === 'dawn' ? 1 : 0; this.hemi.color.lerp(new THREE.Color(k.mid), 0.25 + 0.2 * gw); this.hemi.groundColor.lerp(new THREE.Color(k.sun), 0.12 + 0.13 * gw); } // заповнююче світло в кольорі неба
    fog.color.set(this.baseFog.color); fog.near = this.baseFog.near; fog.far = this.baseFog.far;
    this.renderer.toneMappingExposure = 3.5; this.sun.color.set(0xfff0d0); this.sun.intensity = 2.0; this.hemi.intensity = 1.3;
    if (this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); this.rain = null; }
    if (this.drips) { this.scene.remove(this.drips); this.drips.geometry.dispose(); (this.drips.material as THREE.Material).dispose(); this.drips = null; }
    if (this.splash) { this.scene.remove(this.splash); this.splash.geometry.dispose(); (this.splash.material as THREE.Material).dispose(); this.splash = null; }
    if (this.snow) { this.scene.remove(this.snow); this.snow.geometry.dispose(); this.snow = null; }
    if (this.torch) { this.scene.remove(this.torch, this.torch.target); this.torch = null; }
    if (this.beam) this.scene.remove(this.beam);
    for (const b of this.beams) b.visible = false; for (const b of this.pools) b.visible = false;
    this.sun.position.set(this.state.size, 20, this.state.size * 0.2);
    this.sunOff.set(14, 30, 8); this.sun.shadow.intensity = 1;
    setAmbient(this.weatherOn ? (w === 'rain' ? 'rain' : this.state.biome === 'forest' ? 'wind' : this.state.biome === 'lake' ? 'water' : 'drone') : null);
    if (this.state.todOn) { // смена суток: фонарик есть всегда, яркость задаёт applyTod
      this.torch = new THREE.SpotLight(0xffe2b0, 0, 22, 0.55, 0.6, 1.2);
      if (this.quality === 'high') { this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -0.0006; this.torch.shadow.normalBias = 0.03; this.torch.shadow.radius = 4; }
      this.scene.add(this.torch, this.torch.target);
      this.scene.add(this.beam ??= this.makeBeam());
      this.applyTod(this.state.tod ?? 0.5);
    }
    if (w === 'dawn') { this.sunOff.set(34, 11, 6); this.renderer.toneMappingExposure = 3.0; this.sun.color.set(0xffb070); this.sun.intensity = 1.8; this.sun.position.set(this.state.size, 6, this.state.size * 0.1); this.hemi.intensity = 1.0; fog.color.lerp(new THREE.Color(0xd9a07a), 0.45); }
    if (w === 'night') {
      this.sunOff.set(-12, 26, -10); this.sun.shadow.intensity = 0.7;
      this.renderer.toneMappingExposure = 2.2; this.sun.color.set(0x8aa6ff); this.sun.intensity = 0.7; this.hemi.intensity = 0.68; fog.color.lerp(new THREE.Color(0x0c1424), 0.8); fog.near = 10; fog.far = 60;
      this.torch = new THREE.SpotLight(0xffe2b0, 75, 22, 0.55, 0.6, 1.2);
      if (this.quality === 'high') { this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -0.0006; this.torch.shadow.normalBias = 0.03; this.torch.shadow.radius = 4; } // тени от фонарика
      this.scene.add(this.torch, this.torch.target);
      this.scene.add(this.beam ??= this.makeBeam());
    }
    if (w === 'fog') { this.sun.shadow.intensity = 0.4; fog.color.lerp(new THREE.Color(0x9aa6a2), 0.7); fog.near = 6; fog.far = 46; }
    if (w === 'dusk') { this.sunOff.set(-30, 12.5, 9); this.renderer.toneMappingExposure = 3.05; this.sun.color.set(0xff9a60); this.sun.intensity = 1.85; this.hemi.intensity = 1.2; fog.color.lerp(new THREE.Color(0x4a3a50), 0.5); }
    if (this.skyU && (w === 'dawn' || w === 'dusk' || w === 'clear')) fog.color.lerp(this.skyU.hor.value, 0.75); // дымка в цвет горизонта
    if (w === 'snow') { // сніг: м'яке холодне світло, світла димка, пластівці падають і кружляють (рух — у шейдері)
      this.sun.shadow.intensity = 0.55; this.renderer.toneMappingExposure = 2.0; this.sun.color.set(0xe8f0ff); this.hemi.intensity = 0.85; fog.color.lerp(new THREE.Color(0xc4ccd6), 0.7); fog.near = 12; fog.far = 62;
      const n = this.quality === 'low' ? 900 : 2200, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 50, Math.random() * 22, (Math.random() - 0.5) * 50], i * 3);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.snow = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: WIND.uTime, uPx: { value: this.dpr } },
        vertexShader: `uniform float uT, uPx; varying float vA; void main(){ vec3 p = position; float s = fract(p.x * 13.1 + p.z * 7.7);
  p.y = mod(p.y - uT * (0.9 + s * 0.6), 22.0); p.x += sin(uT * (0.6 + s) + p.y * 0.7) * 0.5 + uT * 0.25; p.z += cos(uT * (0.5 + s) + p.y * 0.5) * 0.4;
  p.x = mod(p.x + 25.0, 50.0) - 25.0; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = min(9.0 * uPx, (1.5 + s * 2.0) * uPx * 32.0 / max(1.0, -mv.z)); vA = smoothstep(0.0, 2.0, p.y) * smoothstep(22.0, 18.0, p.y); }`,
        fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, (1.0 - d * 2.0) * 0.85 * vA); }' }));
      this.snow.frustumCulled = false;
      this.scene.add(this.snow);
    }
    if (w === 'rain') {
      this.sun.shadow.intensity = 0.45;
      this.renderer.toneMappingExposure = 3.0; this.hemi.intensity = 1.0; this.sun.intensity = 1.3; fog.color.lerp(new THREE.Color(0x6a7480), 0.6); fog.near = 14; fog.far = 70;
      const n = 1600, pos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() - 0.5) * 60, y = Math.random() * 26, z = (Math.random() - 0.5) * 60;
        pos.set([x, y, z, x - 0.05, y - 0.7, z], i * 6);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbcd0ff, transparent: true, opacity: 0.35 }));
      this.rain.frustumCulled = false;
      this.scene.add(this.rain);
      if (this.quality !== 'low') { // бризки: крапля розбивається об землю — короткий світлий вінчик
        const SN = 480, sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SN * 3).fill(-999), 3));
        sg.setAttribute('aT0', new THREE.BufferAttribute(new Float32Array(SN).fill(-9), 1));
        this.splash = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uPx: { value: this.renderer.domElement.height / (2 * Math.tan(this.camera.fov * Math.PI / 360)) } },
          vertexShader: 'attribute float aT0; uniform float uT, uPx; varying float vA; void main(){ float a = clamp((uT - aT0) / 0.32, 0.0, 1.0); vA = (1.0 - a) * step(uT - aT0, 0.32); vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, a * 0.06, 0.0), 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(uPx * (0.07 + a * 0.18) / -mv.z, 22.0); }',
          fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float ring = smoothstep(0.55, 0.8, d) * (1.0 - smoothstep(0.85, 1.0, d)) + (1.0 - smoothstep(0.0, 0.35, d)) * 0.6; if (vA * ring < 0.02) discard; gl_FragColor = vec4(0.88, 0.92, 1.0, vA * ring * 0.65); }' }));
        this.splash.frustumCulled = false; this.scene.add(this.splash);
        this.buildDrips();
      }
    }
  }
  private stepRain(dt: number) {
    if (this.torch) {
      const u = this.state.units.find(v => v.id === this.state.selectedId && v.hp > 0) ?? this.state.units.find(v => v.team === 'human' && v.hp > 0);
      const m = u && this.unitMeshes.get(u.id);
      if (u && m) {
        this.torch.position.set(m.position.x, m.position.y + 1.6, m.position.z);
        this.torch.target.position.set(m.position.x + Math.sin(m.rotation.y) * 6, m.position.y, m.position.z + Math.cos(m.rotation.y) * 6);
        if (this.beam) { // промінь від ствола, трохи вниз
          const yaw = m.rotation.y, by = m.position.y + (u.stance === 'prone' ? 0.25 : u.stance === 'kneel' ? 0.8 : 1.25);
          this.beam.position.set(m.position.x + Math.sin(yaw) * 0.35, by, m.position.z + Math.cos(yaw) * 0.35);
          this.beam.lookAt(m.position.x + Math.sin(yaw) * 6, m.position.y + 0.1, m.position.z + Math.cos(yaw) * 6);
          (this.beam.material as THREE.ShaderMaterial).uniforms.uI.value = 0.07 * Math.min(1, Math.max(0, this.nightAmt * 1.4 - 0.2));
        }
      }
      // ще до чотирьох найближчих до камери бійців світять ліхтарями: лише видимий конус, без справжнього світла (швидкодія)
      const on = this.nightAmt > 0.3 && this.quality !== 'low', tg = this.controls.target, near: [number, Unit, THREE.Object3D][] = [];
      if (on) for (const v of this.state.units) { if (v.team !== 'human' || v.hp <= 0 || v.down || v === u) continue; const mm = this.unitMeshes.get(v.id); if (!mm || !mm.visible) continue; near.push([(mm.position.x - tg.x) ** 2 + (mm.position.z - tg.z) ** 2, v, mm]); }
      near.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < 4; i++) {
        const e = near[i]; let b = this.beams[i];
        let pl = this.pools[i];
        if (!e || e[0] > 400) { if (b) b.visible = false; if (pl) pl.visible = false; continue; }
        if (!pl) { // пляма світла на землі перед бійцем (адитивна текстура замість справжнього світла)
          if (!this.poolTex) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,205,130,1)'); gr.addColorStop(0.4, 'rgba(255,200,120,.5)'); gr.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); this.poolTex = new THREE.CanvasTexture(cv); }
          pl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 })); pl.renderOrder = 4; pl.userData.keep = true; this.pools.push(pl); this.scene.add(pl); }
        if (!b) { b = this.makeBeam(); b.scale.setScalar(0.85); this.beams.push(b); this.scene.add(b); }
        const [, v, mm] = e, yaw = mm.rotation.y, by = mm.position.y + (v.stance === 'prone' ? 0.25 : v.stance === 'kneel' ? 0.8 : 1.25);
        b.visible = true; b.position.set(mm.position.x + Math.sin(yaw) * 0.35, by, mm.position.z + Math.cos(yaw) * 0.35);
        { const d = v.stance === 'prone' ? 1.4 : 2.1, px = mm.position.x + Math.sin(yaw) * d, pz = mm.position.z + Math.cos(yaw) * d; pl.visible = true; pl.position.set(px, this.hs(px, pz) + 0.04, pz); pl.rotation.y = yaw; pl.scale.set(1.7, 1, 3.4); (pl.material as THREE.MeshBasicMaterial).opacity = 0.3 * Math.min(1, Math.max(0, this.nightAmt * 1.4 - 0.2)); }
        b.lookAt(mm.position.x + Math.sin(yaw) * 6, mm.position.y + 0.1, mm.position.z + Math.cos(yaw) * 6);
        (b.material as THREE.ShaderMaterial).uniforms.uI.value = 0.07 * Math.min(1, Math.max(0, this.nightAmt * 1.4 - 0.2));
      }
    }
    this.snow?.position.set(this.controls.target.x, 0, this.controls.target.z);
    const r = this.rain; if (!r) return;
    const sp = this.splash; this.splT += dt;
    const a = (r.geometry.getAttribute('position') as THREE.BufferAttribute), arr = a.array as Float32Array;
    for (let i = 0; i < arr.length; i += 6) {
      const fall = 26 * dt;
      arr[i + 1] -= fall; arr[i + 4] -= fall;
      if (arr[i + 4] < 0) { arr[i + 1] += 26; arr[i + 4] += 26; if (sp && Math.random() < 0.6 && Math.abs(arr[i]) < 16 && Math.abs(arr[i + 2]) < 16) this.addSplash(arr[i] + this.controls.target.x, arr[i + 2] + this.controls.target.z); }
    }
    if (sp) { const u = (sp.material as THREE.ShaderMaterial).uniforms; u.uT.value = this.splT; u.uPx.value = this.renderer.domElement.height / (2 * Math.tan(this.camera.fov * Math.PI / 360)); }
    a.needsUpdate = true;
    r.position.set(this.controls.target.x, 0, this.controls.target.z);
  }
  private snow: THREE.Points | null = null;
  private drips: THREE.LineSegments | null = null;
  /** Дощ: вода стікає з дахів — струмені з кутів (ринви) і рідші з карниза, рвані, біжать донизу. */
  private buildDrips() {
    const bs = this.state.bldgs ?? []; if (!bs.length) return;
    const pos: number[] = [], ph: number[] = [];
    const add = (x: number, z: number, top: number, bot: number, k: number) => { pos.push(x, top, z, x, bot, z); ph.push(k, top - bot, k, 0); };
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const sp of bs) { if (sp.x === undefined || sp.y === undefined) continue; const b = { x: sp.x, y: sp.y, w: sp.w, d: sp.d };
      const base = this.hy(sp.x + (sp.w >> 1), sp.y + (sp.d >> 1)), top = base + sp.floors * STOREY - 0.05, bot = base + 0.02, o = 0.08;
      for (const [cx, cz] of [[b.x - o, b.y - o], [b.x + b.w + o, b.y - o], [b.x - o, b.y + b.d + o], [b.x + b.w + o, b.y + b.d + o]]) add(cx, cz, top, bot, rnd() * 10);
      for (let i = 0; i < Math.round((b.w + b.d) * 0.5); i++) { const side = rnd() < 0.5, t = rnd(); // карниз: кілька тонших
        const x = side ? b.x + t * b.w : (rnd() < 0.5 ? b.x - o : b.x + b.w + o), z = side ? (rnd() < 0.5 ? b.y - o : b.y + b.d + o) : b.y + t * b.d;
        add(x, z, top, bot, rnd() * 10 + 20); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.Float32BufferAttribute(ph, 2));
    this.drips = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { uT: WIND.uTime, ...THREE.UniformsLib.fog },
      vertexShader: 'attribute vec2 aPh; varying vec2 vP; \n#include <fog_pars_vertex>\nvoid main(){ vP = aPh; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; \n#include <fog_vertex>\n}',
      fragmentShader: 'uniform float uT; varying vec2 vP; \n#include <fog_pars_fragment>\nvoid main(){ float thin = step(20.0, vP.x); float f = fract(vP.y * (thin > 0.5 ? 1.6 : 2.4) + uT * (thin > 0.5 ? 2.2 : 3.0) + vP.x); float a = smoothstep(0.0, 0.15, f) * (1.0 - smoothstep(0.55 - thin * 0.25, 0.8 - thin * 0.25, f)); if (a < 0.02) discard; gl_FragColor = vec4(0.78, 0.86, 0.95, a * (thin > 0.5 ? 0.35 : 0.6)); \n#include <fog_fragment>\n}' }));
    this.drips.frustumCulled = false; this.scene.add(this.drips);
  }
  private splash: THREE.Points | null = null; private splT = 0; private splI = 0;
  private addSplash(x: number, z: number) {
    const sp = this.splash; if (!sp) return; const cx = Math.floor(x), cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= this.state.size || cz >= this.state.size) return;
    const y = this.state.terrain[cz]?.[cx] === 'water' ? -0.3 : this.hy(cx, cz) + 0.03;
    const pa = sp.geometry.getAttribute('position') as THREE.BufferAttribute, ta = sp.geometry.getAttribute('aT0') as THREE.BufferAttribute, i = this.splI++ % pa.count;
    pa.setXYZ(i, x, y, z); ta.setX(i, this.splT); pa.needsUpdate = ta.needsUpdate = true;
  }
  private syncSmoke() {
    const live = new Set<string>();
    for (const m of this.state.smokes ?? []) {
      const k = `${m.x},${m.y}`; live.add(k);
      if (!this.smokeMeshes.has(k)) {
        const o = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), new THREE.MeshBasicMaterial({ color: SMOKE[(m.kind ?? 'white') as SmokeId]?.color ?? 0xbfc4c8, transparent: true, opacity: 0.62, depthWrite: false }));
        o.position.set(m.x + 0.5, this.hy(m.x, m.y) + 0.8, m.y + 0.5);
        o.scale.set(1, 1.1, 1); o.userData = { bx: o.position.x, bz: o.position.z };
        this.scene.add(o); this.smokeMeshes.set(k, o);
      }
      (this.smokeMeshes.get(k)!.material as THREE.MeshBasicMaterial).opacity = m.ttl >= 2 ? 0.62 : 0.4;
    }
    for (const [k, o] of this.smokeMeshes) if (!live.has(k)) { this.scene.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); this.smokeMeshes.delete(k); }
  }

  /** Обломки: куски летят по дуге и остаются лежать. */
  private debris(pos: THREE.Vector3, color: number, count: number, power = 3) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08 + Math.random() * 0.1, 0.06 + Math.random() * 0.06, 0.08 + Math.random() * 0.1), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
      m.position.copy(pos); m.castShadow = true;
      this.scene.add(m);
      const v = new THREE.Vector3((Math.random() - 0.5) * power, 2 + Math.random() * power, (Math.random() - 0.5) * power);
      const spin = new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8);
      const gy = this.hs(pos.x, pos.z) + 0.05;
      let last = 0;
      void this.tween(900, k => {
        const d = ((k - last) * 900) / 1000; last = k;
        v.y -= 14 * d;
        m.position.addScaledVector(v, d); m.position.y = Math.max(gy, m.position.y);
        if (m.position.y > gy) m.rotation.x += spin.x * d, m.rotation.y += spin.y * d;
      }).then(() => { setTimeout(() => { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }, 12000); });
    }
  }

  private litter!: Litter;
  /** Підлога під бійцем на поверсі; на землі — undefined (висоту дає рельєф у точці падіння). */
  private floorY(u: Unit) { return u.fl ? this.uy(u) : undefined; }
  /** Гільза після пострілу: з вікна зброї праворуч; у револьвера гільзи лишаються в барабані до перезаряджання. */
  private casing(a: Unit, from: THREE.Vector3, to: THREE.Vector3) {
    const body = SPEC[a.weapon]?.body ?? ''; if (body.startsWith('Revolver')) return;
    const f = Math.atan2(to.x - from.x, to.z - from.z), p = from.clone().add(new THREE.Vector3(-Math.sin(f) * 0.25, -0.05, -Math.cos(f) * 0.25));
    this.litter.casing(p, f, a.weapon === 'shotgun' ? 'shotgun' : a.weapon === 'smg' || /^(Pistol|Submachine)/.test(body) ? 'pistol' : 'rifle', this.floorY(a));
  }
  /** Перезаряджання: порожній магазин падає з руки, з револьвера висипаються гільзи. */
  private dropMag(sp: Spawned, u: Unit, k0: number, k1: number) {
    const m = sp.hold?.mag, w = sp.rigL?.wrist; if (!m || !w || !sp.obj.visible) return;
    const at = (t: number) => k0 < t && k1 >= t;
    if (at(DROP_AT) && !m.shells && !isAlienWeapon(u.weapon)) this.litter.magazine(w.getWorldPosition(new THREE.Vector3()), catOf(u.weapon) !== 'pistol' && u.weapon !== 'smg', this.floorY(u));
    if (at(0.15) && SPEC[u.weapon]?.body.startsWith('Revolver')) this.litter.dump(sp.rigR!.wrist.getWorldPosition(new THREE.Vector3()), 6, this.floorY(u));
  }

  /** Брызги крови в сторону от стрелка. */
  private spray(pos: THREE.Vector3, from: THREE.Vector3, color = 0x8a1212) {
    const dir = pos.clone().sub(from).setY(0).normalize(), mat = new THREE.MeshBasicMaterial({ color }); let left = 7; // одна геометрія й один матеріал на всі краплі
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(this.dropGeo, mat);
      m.position.copy(pos); this.scene.add(m);
      const v = new THREE.Vector3(dir.x * (1.5 + Math.random() * 2) + (Math.random() - 0.5), 1 + Math.random() * 1.5, dir.z * (1.5 + Math.random() * 2) + (Math.random() - 0.5));
      let last = 0;
      void this.tween(420, k => { const d = ((k - last) * 420) / 1000; last = k; v.y -= 11 * d; m.position.addScaledVector(v, d); }).then(() => { this.scene.remove(m); if (--left === 0) mat.dispose(); });
    }
  }

  /** Отброс цели от стрелка (мягко возвращается на клетку). */
  private knockback(t: Unit, a: Unit, amount = 0.18) {
    const m = this.unitMeshes.get(t.id); if (!m) return;
    const dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy) || 1;
    m.position.x += (dx / d) * amount; m.position.z += (dy / d) * amount;
  }

  /** Тёмное пятно на земле: след от пули (промах), кровь (попадание, труп). */
  /** Загиблий прибулець розчиняється: тіло спалахує зеленим, тане й іскрами здіймається вгору. */
  private dissolve(id: number, m: THREE.Object3D) {
    if (this.disposed || this.corpses.get(id) !== m) return;
    const mats: THREE.MeshStandardMaterial[] = [];
    m.traverse(o => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const src = mesh.material as THREE.MeshStandardMaterial; if (Array.isArray(src) || !('emissive' in src)) return; const c = src.clone(); c.transparent = true; c.depthWrite = false; mesh.material = c; mats.push(c); });
    const p = m.position, glow = new THREE.Color(0x7dff9a);
    void this.tween(1400, k => {
      for (const c of mats) { c.opacity = 1 - k * k; c.emissive.copy(glow); c.emissiveIntensity = 2.2 * Math.sin(Math.min(1, k * 1.6) * Math.PI) + 0.2; }
      if (m.visible && Math.random() < 0.6) this.fxA.spawn({ x: p.x + (Math.random() - 0.5) * 0.7, y: p.y + 0.1 + Math.random() * 0.3, z: p.z + (Math.random() - 0.5) * 0.7, vy: 0.6 + Math.random() * 0.8, c0: 0x9dffb0, c1: 0x1a6a3a, life: 0.9, size: 0.09, grow: -0.5, a: 0.9, drag: 1.5, buoy: 0.4, wind: 0.3 });
    }).then(() => { this.scene.remove(m); this.corpses.delete(id); for (const c of mats) c.dispose(); });
  }
  /** Сліди куль на стінах і укриттях: спільна геометрія й текстура, не більше HOLES_MAX. */
  private holes: { m: THREE.Mesh; owner: THREE.Object3D }[] = [];
  private holeGeo = new THREE.PlaneGeometry(1, 1);
  private holeMat = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    const rg = g.createRadialGradient(32, 32, 2, 32, 32, 30); // відкол: світліший обідок, що тане назовні
    rg.addColorStop(0, 'rgba(20,18,16,1)'); rg.addColorStop(0.22, 'rgba(30,27,24,1)'); rg.addColorStop(0.3, 'rgba(120,112,100,.75)'); rg.addColorStop(0.62, 'rgba(150,142,128,.35)'); rg.addColorStop(1, 'rgba(150,142,128,0)');
    g.fillStyle = rg; g.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, rr = 18 + Math.random() * 12; g.lineTo(32 + Math.cos(a) * rr, 32 + Math.sin(a) * rr); } g.fill();
    g.strokeStyle = 'rgba(25,22,20,.7)'; g.lineWidth = 1.2; for (let i = 0; i < 4; i++) { const a = Math.random() * Math.PI * 2; g.beginPath(); g.moveTo(32 + Math.cos(a) * 6, 32 + Math.sin(a) * 6); g.lineTo(32 + Math.cos(a + 0.2) * 20, 32 + Math.sin(a + 0.2) * 20); g.stroke(); } // тріщинки
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  })();
  private sootMat = (() => { // кіптява від вибуху: нерівна темна пляма, що тане до країв
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, d = Math.random() * 34, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rr = 18 + Math.random() * 26;
      const rg = g.createRadialGradient(x, y, 0, x, y, rr); rg.addColorStop(0, 'rgba(14,12,10,.5)'); rg.addColorStop(1, 'rgba(14,12,10,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128); }
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  })();
  private rayHit = new THREE.Raycaster(); private treeK = new Set<string>(); private treeN = -1;
  /** Куди насправді влучить куля, що пролетіла повз ціль: стіна будинку чи укриття на лінії (з нормаллю), або null. */
  private impact(from: THREE.Vector3, to: THREE.Vector3, extra = 2.5): { p: THREE.Vector3; n: THREE.Vector3; o: THREE.Object3D; cover: THREE.Object3D | null } | null {
    if (this.treeN !== this.treeSpots.length) { this.treeN = this.treeSpots.length; this.treeK = new Set(this.treeSpots.map(q => q.k)); }
    const dir = to.clone().sub(from), len = dir.length() + extra; dir.normalize();
    const cand: THREE.Object3D[] = [], seen = new Set<string>(), owner = new Map<THREE.Object3D, THREE.Object3D>();
    for (let d = 0.6; d <= len; d += 0.5) { // клітинки вздовж лінії польоту
      const cx = Math.floor(from.x + dir.x * d), cz = Math.floor(from.z + dir.z * d);
      for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${cx + ox},${cz + oz}`; if (seen.has(k)) continue; seen.add(k);
        const o = this.coverMeshes.get(k); if (!o || this.treeK.has(k)) continue;
        cand.push(o); o.traverse(c => owner.set(c, o));
      }
    }
    const x0 = Math.min(from.x, from.x + dir.x * len) - 1, x1 = Math.max(from.x, from.x + dir.x * len) + 1, z0 = Math.min(from.z, from.z + dir.z * len) - 1, z1 = Math.max(from.z, from.z + dir.z * len) + 1;
    for (const ch of this.chunks.values()) for (const e of ch.blds) if (e.x < x1 && e.x + e.w > x0 && e.y < z1 && e.y + e.d > z0 && e.b.parent) cand.push(e.b);
    if (!cand.length) return null;
    this.rayHit.set(from, dir); this.rayHit.far = len; this.rayHit.near = 0.3;
    const vis = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    for (const h of this.rayHit.intersectObjects(cand, true)) {
      const m = h.object as THREE.Mesh, mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
      if (!m.isMesh || !h.face || (mat && (mat.transparent || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial))) continue; // скло, світіння — повз
      const cov = owner.get(m) ?? null;
      if (!cov && !vis(m)) continue; // прихований поверх будинку
      const n = h.face.normal.clone().transformDirection(m.matrixWorld); if (n.dot(dir) > 0) n.negate();
      return { p: h.point, n, o: m, cover: cov };
    }
    return null;
  }
  private bulletHole(p: THREE.Vector3, n: THREE.Vector3, o: THREE.Object3D, cover: THREE.Object3D | null, s = 0.07 + Math.random() * 0.05, mat: THREE.Material = this.holeMat) {
    const m = new THREE.Mesh(this.holeGeo, mat);
    m.position.copy(p).addScaledVector(n, mat === this.sootMat ? 0.003 : 0.005); m.lookAt(p.clone().add(n)); m.rotateZ(Math.random() * 6.28); m.scale.setScalar(s);
    m.renderOrder = mat === this.sootMat ? 1 : 2; // дірки поверх кіптяви
    if (cover) this.scene.add(m); else o.attach(m); // укриття малюються пачками — дірку тримаємо окремо; у будинку вона ховається разом зі стіною
    this.holes.push({ m, owner: cover ?? o });
    if (this.holes.length > 200) this.holes.shift()!.m.removeFromParent();
  }
  /** Найбільший розмір плями (≤ s), щоб її кути лежали на тій самій поверхні, а не висіли за рогом. */
  private fitOnWall(p: THREE.Vector3, n: THREE.Vector3, o: THREE.Object3D, s: number) {
    const u = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), t1 = u.clone().cross(n).normalize(), t2 = n.clone().cross(t1), q = new THREE.Vector3(), back = n.clone().negate();
    for (let k = 0; k < 3; k++, s *= 0.65) {
      let ok = true;
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        q.copy(p).addScaledVector(t1, a * s * 0.4).addScaledVector(t2, b * s * 0.4).addScaledVector(n, 0.2);
        this.rayHit.set(q, back); this.rayHit.near = 0; this.rayHit.far = 0.35;
        if (!this.rayHit.intersectObject(o, false).length) { ok = false; break; }
      }
      if (ok) return s;
    }
    return 0;
  }
  /** Вибух лишає на стінах і укриттях поруч кіптяву й посічки від осколків. */
  private scorch(c: THREE.Vector3, r: number) {
    const o = c.clone(); o.y += 0.45; const tgt = new THREE.Vector3(); let soot = 0;
    for (let i = 0, N = 30; i < N; i++) {
      const a = i / N * Math.PI * 2 + Math.random() * 0.2, el = (Math.random() - 0.25) * 0.8;
      tgt.set(o.x + Math.cos(a) * Math.cos(el), o.y + Math.sin(el), o.z + Math.sin(a) * Math.cos(el));
      const h = this.impact(o, tgt, r + 0.5); if (!h) continue;
      const dist = h.p.distanceTo(o);
      if (soot < 3 && dist < r) { const s = this.fitOnWall(h.p, h.n, h.o, (1.3 - dist / r * 0.6) * 1.3); if (s > 0.3) { soot++; this.bulletHole(h.p, h.n, h.o, h.cover, s, this.sootMat); } } // кіптява ближче до центру
      if (Math.random() < 0.8) this.bulletHole(h.p, h.n, h.o, h.cover, 0.035 + Math.random() * 0.04); // посічки від осколків
    }
  }
  /** Прибрати сліди з укриттів і стін, яких уже немає. */
  private pruneHoles() {
    const live = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q === this.scene) return true; return false; };
    this.holes = this.holes.filter(h => { if (live(h.owner)) return true; h.m.removeFromParent(); return false; });
  }
  private decal(x: number, z: number, color: number, r: number, opacity = 0.6) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 10), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, this.hs(x, z) + (this.state.roadm?.[Math.floor(z) * this.state.size + Math.floor(x)] ? 0.05 : 0.03), z); // на асфальті — над полотном
    this.scene.add(m);
    this.decals.push(m);
    if (this.decals.length > 80) { const o = this.decals.shift()!; this.scene.remove(o); o.traverse(c => { const cm = c as THREE.Mesh; cm.geometry?.dispose(); (cm.material as THREE.Material | undefined)?.dispose(); }); }
  }
  private clearPath() { if (this.pathLine) { this.scene.remove(this.pathLine); this.pathLine.dispose(); this.pathLine = null; } } // геометрія відбитка спільна — не звільняємо
  private setHover(h: { sx: number; sy: number; text: string } | null) {
    const o = this.hover;
    const same = (!o && !h) || (o && h && o.text === h.text && Math.hypot(o.sx - h.sx, o.sy - h.sy) < 14);
    if (same) return;
    this.hover = h; this.onChange();
  }

  getQuality() { return this.quality; }
  getAutoCam() { return this.autoCam; }
  private twoAt = -1e9; private twoOn = false; private spin = 0;
  /** Повернути камеру навколо точки огляду (кути в радіанах) і змінити відстань у zoom разів — одразу, без запізнення. */
  private orbit(yaw: number, tilt: number, zoom: number) {
    const c = this.controls, s = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(c.target));
    s.theta += yaw; s.phi = Math.max(0.12, Math.min(c.maxPolarAngle, s.phi + tilt)); s.radius = Math.max(c.minDistance, Math.min(c.maxDistance, s.radius * zoom));
    this.camera.position.setFromSpherical(s).add(c.target);
  }
  /** Жести двома пальцями: провести — оберт і нахил, прокрутити — карта крутиться за пальцями, звести чи розвести — масштаб. */
  private twoFingers() {
    const el = this.renderer.domElement;
    let g: { x: number; y: number; a: number; d: number; mode: '' | 'swipe' | 'twist' } | null = null, last = 0;
    const read = (e: TouchEvent) => { const [p, q] = [e.touches[0], e.touches[1]], dx = q.clientX - p.clientX, dy = q.clientY - p.clientY; return { x: (p.clientX + q.clientX) / 2, y: (p.clientY + q.clientY) / 2, a: Math.atan2(dy, dx), d: Math.max(20, Math.hypot(dx, dy)) }; };
    const start = (e: TouchEvent) => { this.spin = 0; if (e.touches.length !== 2) { g = null; this.twoOn = false; return; } g = { ...read(e), mode: '' }; this.twoOn = true; this.twoAt = last = performance.now(); this.focus = null; this.zoomGoal = null; };
    const move = (e: TouchEvent) => {
      if (!g || e.touches.length !== 2) return;
      const n = read(e), da = Math.atan2(Math.sin(n.a - g.a), Math.cos(n.a - g.a)), now = performance.now(); this.twoAt = now;
      if (!g.mode) { // що саме робить гравець, вирішуємо за першим помітним рухом
        if (Math.abs(da) > 0.1 || Math.abs(Math.log(n.d / g.d)) > 0.09) g.mode = 'twist';
        else if (Math.hypot(n.x - g.x, n.y - g.y) > 12) g.mode = 'swipe';
        else return;
        g = { ...n, mode: g.mode }; last = now; return;
      }
      const turn = g.mode === 'twist' ? da : -2 * Math.PI * (n.x - g.x) / Math.min(el.clientWidth, el.clientHeight) * this.camSens; // провести на всю ширину екрана — повний оберт
      if (g.mode === 'twist') this.orbit(turn, 0, g.d / n.d); else this.orbit(turn, -Math.PI * (n.y - g.y) / el.clientHeight * this.camSens, 1);
      const dt = Math.max(0.004, (now - last) / 1000); this.spin += (Math.max(-6, Math.min(6, turn / dt)) - this.spin) * 0.35; last = now;
      g = { ...n, mode: g.mode };
    };
    const end = (e: TouchEvent) => { if (!this.twoOn) return; this.twoAt = performance.now(); if (performance.now() - last > 80) this.spin = 0; g = null; this.twoOn = false; if (e.touches.length === 2) start(e); };
    el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: true }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }
  camSens = (() => { try { return Number(localStorage.getItem('alien-pressure:sens')) || 1; } catch { return 1; } })();
  setCamSens(v: number) { this.camSens = v; this.controls.rotateSpeed = v; this.controls.panSpeed = v; this.controls.zoomSpeed = v; try { localStorage.setItem('alien-pressure:sens', String(v)); } catch { /* ignore */ } } // чутливість камери
  follow = (() => { try { return localStorage.getItem('alien-pressure:follow') === '1'; } catch { return false; } })();
  voice = (() => { try { return localStorage.getItem('alien-pressure:voice') !== '0'; } catch { return true; } })(); // репліки бійців
  setVoice(on: boolean) { this.voice = on; try { localStorage.setItem('alien-pressure:voice', on ? '1' : '0'); } catch { /* ignore */ } }
  halt = false; // не малювати (поверх відкрито повтор бою)
  private sayT = new Map<number, number>(); private sayAll = -9;
  /** Коротка репліка бійця над головою + клацання рації; не частіше ніж раз на 7 с у бійця й 2,5 с загалом. */
  private say(u: Unit, lines: string[], p = 0.6) {
    if (!this.voice || u.team !== 'human' || u.hp <= 0 || !this.sndReady) return;
    const now = this.clock.elapsedTime;
    if (now - this.sayAll < 2.5 || now - (this.sayT.get(u.id) ?? -99) < 7 || Math.random() > p) return;
    this.sayAll = now; this.sayT.set(u.id, now);
    this.floatText(u.x + 0.5, u.y + 0.5, lines[Math.floor(Math.random() * lines.length)], '#e8f4ff', 0.55, true);
    sfx('radio', { pan: this.panOf(u.x + 0.5, u.y + 0.5) });
  }
  setFollow(on: boolean) { this.follow = on; try { localStorage.setItem('alien-pressure:follow', on ? '1' : '0'); } catch { /* ignore */ } }
  setAutoCam(on: boolean) {
    this.autoCam = on;
    if (!on) this.focus = null;
    try { localStorage.setItem('alien-pressure:cam', on ? 'auto' : 'manual'); } catch { /* ignore */ }
  }

  private zoomGoal: number | null = null;
  private stepCamera(dt: number) {
    if (this.zoomGoal !== null) {
      const t = this.controls.target, off = this.camera.position.clone().sub(t), d = off.length();
      const nd = d + (this.zoomGoal - d) * (1 - Math.exp(-11 * dt));
      this.camera.position.copy(t).addScaledVector(off, nd / Math.max(d, 1e-4));
      if (Math.abs(this.zoomGoal - nd) < 0.02) this.zoomGoal = null;
    }
    if (this.follow && !this.dragging) { const id = this.state.selectedId, m = id != null ? this.unitMeshes.get(id) : undefined; if (m && (this.vel.get(id!) ?? 0) > 0.3) this.focus = this.ahead(this.followV.set(m.position.x, 0, m.position.z)); } // камера за бійцем, поки той іде
    if (!this.focus) return;
    const t = this.controls.target, k = 1 - Math.exp(-3 * dt);
    const dx = (this.focus.x - t.x) * k, dz = (this.focus.z - t.z) * k;
    t.x += dx; t.z += dz;
    this.camera.position.x += dx; this.camera.position.z += dz;
    if (Math.hypot(this.focus.x - t.x, this.focus.z - t.z) < 0.05) this.focus = null;
  }

  /** Высокое: свечение (bloom), сглаживание, тени 2048. Обычное: прямой рендер, тени 1024. */
  /** Автоподстройка под слабое устройство: если FPS < 40 — сначала низкое качество, затем меньший радиус подгрузки карты. */
  private hugeR = 4; private perfT = 0; private perfN = 0; private perfWarm = 0; private perfStage = 0;
  perfNote: string | null = null;
  private perfGovernor(dt: number) {
    if (dt <= 0 || dt > 0.5) return;
    this.perfWarm += dt;
    if (this.perfWarm < 6) return; // прогрев: загрузка кусков и шейдеров
    this.perfT += dt; this.perfN++;
    if (this.perfT < 4) return;
    const fps = this.perfN / this.perfT; this.perfT = 0; this.perfN = 0;
    if (fps >= 40 || this.perfStage >= 3) return;
    this.perfStage++;
    if (this.quality !== 'low') { this.setQuality(this.quality === 'high' ? 'mid' : 'low', false); this.perfNote = 'Низький FPS: графіку знижено'; }
    else if (this.state.huge && this.hugeR > 2) { this.hugeR--; this.perfNote = 'Низький FPS: зменшено дальність промальовки'; }
    this.perfWarm = 3;
  }

  /** Composer.dispose не звільняє render target-и проходів (GTAO, Bloom): без цього кожне ввімкнення «високої» додавало ~17 текстур. */
  private disposeComposer() {
    const c = this.composer; this.heat = null; if (!c) return;
    for (const p of c.passes) (p as unknown as { dispose?: () => void }).dispose?.();
    c.renderTarget1.dispose(); c.renderTarget2.dispose(); c.dispose();
    this.composer = null;
  }
  setQuality(q: Quality, save = true) {
    this.quality = q;
    this.renderer.toneMapping = q === 'high' ? THREE.NeutralToneMapping : THREE.CustomToneMapping; // на високій кольорокорекцію робить окремий прохід
    this.lampLights.forEach((L, i) => { L.castShadow = q === 'high' && i === 0; }); if (this.torch) this.torch.castShadow = q === 'high'; // дорогие тени от света — только на высоком
    { const ss = q === 'low' ? 1024 : 2048; this.sun.shadow.mapSize.set(ss, ss); } // середня: чіткі тіні, як на високій
    this.sun.shadow.map?.dispose();
    (this.sun.shadow as THREE.DirectionalLightShadow).map = null;
    this.disposeComposer();
    if (q === 'high') {
      const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
      const rt = new THREE.WebGLRenderTarget(w * this.dpr, h * this.dpr, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true });
      const c = new EffectComposer(this.renderer, rt);
      c.setPixelRatio(this.dpr);
      c.setSize(w, h);
      c.addPass(new RenderPass(this.scene, this.camera));
      if (!this.state.huge) try { // мягкие тени в углах и под карнизами (на величезній карті — ні: другий повний прохід сцени)
        const ao = new GTAOPass(this.scene, this.camera, w, h);
        ao.blendIntensity = 1.0;
        ao.updateGtaoMaterial({ radius: 0.95, distanceExponent: 1.6, thickness: 1.6, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false }); // ширше й глибше: кути кімнат, біля стін, під бійцями
        c.addPass(ao);
      } catch { /* без AO */ }
      c.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.5, 1.0));
      this.heat = new ShaderPass({ // марево над вогнем і після вибухів: повітря тремтить
        uniforms: { tDiffuse: { value: null }, uH: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uT: { value: 0 }, uA: { value: w / h } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D tDiffuse; uniform vec4 uH[6]; uniform float uT, uA; varying vec2 vUv;
void main(){ vec2 off = vec2(0.0);
  for (int i = 0; i < 6; i++) { vec4 h = uH[i]; if (h.w <= 0.0) continue;
    vec2 d = (vUv - h.xy) * vec2(uA, 1.0); d.y -= h.z * 0.9; // зона над джерелом
    float k = h.w * exp(-dot(d / vec2(h.z * 0.6, h.z * 1.3), d / vec2(h.z * 0.6, h.z * 1.3)));
    off += k * vec2(sin(vUv.y * 90.0 - uT * 7.0 + float(i)), cos(vUv.x * 70.0 + uT * 5.0)) * 0.0028; }
  gl_FragColor = texture2D(tDiffuse, vUv + off); }`,
      });
      c.addPass(this.heat);
      c.addPass(new OutputPass());
      c.addPass(new ShaderPass({ // цветокоррекция: лёгкая S-кривая, насыщенность и виньетка
        uniforms: { tDiffuse: { value: null } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float d = distance(vUv, vec2(0.5)); c.rgb *= 1.0 - smoothstep(0.45, 0.95, d) * 0.3; float l = dot(c.rgb, vec3(0.299, 0.587, 0.114)); c.rgb = mix(vec3(l), c.rgb, 1.12); c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.22); { float gr = smoothstep(0.04, 0.28, c.g - max(c.r, c.b)); c.rgb = mix(c.rgb, mix(vec3(l), c.rgb, 0.8) * vec3(1.05, 1.0, 0.9), gr * 0.65); } gl_FragColor = c; }' // кислотну зелень — м'якшою й теплішою,
      }));
      this.composer = c;
    }
    if (save) { try { localStorage.setItem('alien-pressure:gfx', q); } catch { /* ignore */ } }
  }

  /** Межа щільності пікселів: на великих Retina-екранах не більше ~3.6 Мп кадру (MacBook 1440×900 → ~1.6 замість 2) */
  /** Анізотропія текстур землі/доріг: чітко під кутом (до 8, якщо відеокарта вміє) */
  private aniso() { return this.quality === 'low' ? 4 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); }
  private maxDpr() { const a = Math.max(1, this.host.clientWidth * this.host.clientHeight); return Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(3.6e6 / a))); }
  /** Адаптивное разрешение: если кадры медленные — снижаем, если быстрые — возвращаем. */
  private adaptDpr(rawDt: number) {
    this.ft = this.ft * 0.95 + Math.min(rawDt, 0.2) * 0.05;
    if (this.res || ++this.frames < 90) return; // роздільність обрано вручну — не чіпаємо
    this.frames = 0;
    const max = this.maxDpr();
    let d = this.dpr;
    if (this.ft > 0.034 && d > 0.75) d = Math.max(0.75, d - 0.25);
    else if (this.ft < 0.018 && d < max) d = Math.min(max, d + 0.25);
    if (d === this.dpr) return;
    this.dpr = d;
    this.renderer.setPixelRatio(d);
    this.composer?.setPixelRatio(d);
    this.resize();
  }

  /** Туман войны: неисследованное тёмное, исследованное притемнено, видимое чистое. */
  private updateFog() {
    const { size: n, vis, seen } = this.state;
    if (this.state.huge) { // огромная карта: пересчитываем туман только в окнах вокруг бойцов
      if (!this.fogInit) { this.fogInit = true; for (let i = 3; i < this.fogData.length; i += 4) this.fogData[i] = 115; }
      for (const u of this.state.units) {
        if (u.team !== 'human' || u.hp <= 0) continue;
        for (let y = Math.max(0, u.y - 18); y <= Math.min(n - 1, u.y + 18); y++) for (let x = Math.max(0, u.x - 18); x <= Math.min(n - 1, u.x + 18); x++) {
          this.fogData[((n - 1 - y) * n + x) * 4 + 3] = vis[y][x] ? 0 : seen[y][x] ? 40 : 115;
        }
      }
      this.fogTex.needsUpdate = true;
      return;
    }
    const T = (this.fogT ??= new Uint8Array(n * n).fill(115)), first = !this.fogInit; this.fogInit = true;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const j = (n - 1 - y) * n + x; T[j] = vis[y][x] ? 0 : seen[y][x] ? 40 : 115;
      if (first) this.fogData[j * 4 + 3] = T[j];
    }
    this.fogTex.needsUpdate = true;
  }
  private fogT: Uint8Array | null = null;
  /** Туман розсіюється й густішає плавно (не клітинками), зокрема під променем ліхтаря. */
  private fadeFog(dt: number) {
    const T = this.fogT; if (!T || this.state.huge) return;
    const D = this.fogData, k = Math.max(1, Math.round(dt * 420)); let ch = false;
    for (let j = 0; j < T.length; j++) { const a = D[j * 4 + 3], b = T[j]; if (a !== b) { D[j * 4 + 3] = a < b ? Math.min(b, a + k) : Math.max(b, a - k); ch = true; } }
    if (ch) this.fogTex.needsUpdate = true;
  }

  private uy(u: { x: number; y: number; fl?: number }) { return this.hy(u.x, u.y) + (u.fl ? u.fl * STOREY + 0.1 : 0); }
  private ring(x: number, y: number, color: number, r0 = 0.3, r1 = 0.42, fl = 0) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x + 0.5, this.hy(x, y) + 0.07 + fl * STOREY, y + 0.5);
    this.highlight.add(ring);
  }

  /** Полоски на краях клетки со стороны укрытия: зелёная — полное (−40%), жовта — половинное (−20%); оранжевая рамка — окоп. */
  private coverBars(x: number, y: number) {
    const s = this.state;
    const y0 = this.hy(x, y) + 0.06;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      const c = s.cover[ny]?.[nx];
      if (!c || c === 'none') continue;
      const bar = new THREE.Mesh(this.barGeo, c === 'full' ? this.barFull : this.barHalf);
      bar.position.set(x + 0.5 + dx * 0.44, y0, y + 0.5 + dy * 0.44);
      bar.rotation.y = dx ? Math.PI / 2 : 0;
      bar.scale.z = c === 'full' ? 1.6 : 1;
      this.highlight.add(bar);
    }
    if (s.trenches.some(t => t.x === x && t.y === y) || craterAt(s, x, y)) {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.49, 32), this.barTrench);
      r.rotation.x = -Math.PI / 2; r.position.set(x + 0.5, y0, y + 0.5); this.highlight.add(r);
    }
  }
  private barGeo = new THREE.BoxGeometry(0.86, 0.05, 0.12);
  private barFull = new THREE.MeshBasicMaterial({ color: 0x3cff7a });
  private barHalf = new THREE.MeshBasicMaterial({ color: 0xffd34d });
  private barTrench = new THREE.MeshBasicMaterial({ color: 0xffb066, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false });

  private drawHighlight() {
    this.dropBoots(this.highlight); this.highlight.clear();
    this.blast.visible = false;
    const s = this.state;
    for (const o of s.units) if (o.hp > 0 && o.overwatch && (o.team === 'human' || isVisible(s, o))) this.ring(o.x, o.y, o.team === 'human' ? 0x35e0e0 : 0xff6a3a, 0.46, 0.52);
    for (const o of s.units) if (o.hp > 0 && o.down) this.ring(o.x, o.y, 0xffffff, 0.3, 0.36);
    for (const o of s.units) if (o.hp > 0 && o.team === 'human' && o.dest) {
      this.ring(o.dest.x, o.dest.y, 0x4fd7ff, 0.18, 0.28, o.dest.fl ?? 0);
      for (const q of o.queue ?? []) this.ring(q.x, q.y, 0x7ea8ff, 0.14, 0.22, q.fl ?? 0);
      if (s.rt) { // линия пути до цілі приказа
        const path = s.huge ? (o.route?.length ? o.route : Math.hypot(o.dest.x - o.x, o.dest.y - o.y) <= 34 ? findPath(s, o.x, o.y, o.dest.x, o.dest.y, 40) : []) : findPath(s, o.x, o.y, o.dest.x, o.dest.y, 80); // на величезній карті — маршрут або короткий пошук (вікно BFS обмежене)
        if (path.length) {
          const pts = [new THREE.Vector3(o.x + 0.5, this.uy(o) + 0.1, o.y + 0.5), ...path.map(([x, y]) => new THREE.Vector3(x + 0.5, this.hy(x, y) + 0.1, y + 0.5))];
          this.highlight.add(this.bootPath(pts, 0x4fd7ff, 0.75));
        }
      }
    }
    for (const o of s.units) if (o.hp > 0 && o.team === 'human' && o.atk !== undefined) { const t = s.units.find(v => v.id === o.atk && v.hp > 0); if (t && isVisible(s, t)) this.ring(t.x, t.y, 0xff4a2a, 0.56, 0.62); }
    for (const o of s.units) if (o.hp > 0 && o.team === 'alien' && isVisible(s, o) && !o.overwatch && o.alert) this.ring(o.x, o.y, 0xb03030, 0.5, 0.53);
    // конусы огня пришельцев на overwatch
    const cone = new THREE.MeshBasicMaterial({ color: 0xff4a2a, transparent: true, opacity: 0.16, depthWrite: false });
    for (const o of s.units) {
      if (o.hp <= 0 || o.team !== 'alien' || !o.overwatch || !isVisible(s, o)) continue;
      const R = Math.min(o.range, 11);
      for (let y = Math.max(0, o.y - R); y <= Math.min(s.size - 1, o.y + R); y++) for (let x = Math.max(0, o.x - R); x <= Math.min(s.size - 1, o.x + R); x++) {
        if (Math.hypot(x - o.x, y - o.y) > R || s.cover[y][x] !== 'none' || !los(s, o, { x, y })) continue;
        this.highlight.add(new THREE.Mesh(this.tileGeo(x, y, 0.92, 0.03), cone));
      }
    }
    for (const o of s.units) if (o.hp > 0 && o.bleeding) this.ring(o.x, o.y, 0xb01818, 0.54, 0.6);
    for (const o of s.units) if (o.hp > 0 && o.team === 'alien' && !o.alert && isVisible(s, o)) this.ring(o.x, o.y, 0xe8e8a0, 0.5, 0.54);
    if (s.targetBarrel) this.ring(s.targetBarrel.x, s.targetBarrel.y, 0xff3b3b, 0.42, 0.52);
    for (const o of s.units) if (o.hp > 0 && isVisible(s, o)) this.coverBars(o.x, o.y);
    const mk = s.units.find(v => v.id === s.markId && v.hp > 0);
    if (mk) this.ring(mk.x, mk.y, 0xff2222, 0.72, 0.82);
    const t = s.units.find(v => v.id === s.targetId && v.hp > 0);
    if (t) this.ring(t.x, t.y, 0xff3b3b);
    const u = s.units.find(v => v.id === s.selectedId && v.hp > 0);
    if (!u) return;
    if (!u.dest) { // в движении кружок скрыт
      this.ring(u.x, u.y, 0xffd34d, 0.262, 0.285, u.fl ?? 0);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.285, 0.33, 48), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      halo.rotation.x = -Math.PI / 2; halo.position.set(u.x + 0.5, this.hy(u.x, u.y) + 0.068 + (u.fl ?? 0) * STOREY, u.y + 0.5); halo.userData.pulse = true; // м'яке пульсування навколо вибраного
      this.highlight.add(halo);
    }
    if (!s.busy && s.aiming !== 'grenade' && (this.viewSq || s.lookMode)) { // обзор выбранного бойца
      const vm = new THREE.MeshBasicMaterial({ color: s.lookMode ? 0x7ee0ff : 0xffffff, transparent: true, opacity: s.lookMode ? 0.2 : 0.045, depthWrite: false }), R = s.lookMode ? Math.min(u.range, 14) : 9;
      for (let y = Math.max(0, u.y - R); y <= Math.min(s.size - 1, u.y + R); y++) for (let x = Math.max(0, u.x - R); x <= Math.min(s.size - 1, u.x + R); x++) {
        if (Math.hypot(x - u.x, y - u.y) > R || s.cover[y][x] !== 'none' || !los(s, u, { x, y })) continue;
        this.highlight.add(new THREE.Mesh(this.tileGeo(x, y, 1, 0.025), vm));
      }
    }
    if (s.aiming === 'bags' && !s.busy) {
      const bm = new THREE.MeshBasicMaterial({ color: 0x7ee0ff, transparent: true, opacity: 0.3 });
      for (let by = Math.max(1, u.y - 2); by <= Math.min(s.size - 2, u.y + 2); by++) for (let bx = Math.max(1, u.x - 2); bx <= Math.min(s.size - 2, u.x + 2); bx++) {
        if (canBuildBags(s, u, bx, by)) this.highlight.add(new THREE.Mesh(this.tileGeo(bx, by), bm));
      }
      return;
    }
    if (s.aiming === 'roll' && !s.busy) {
      const rm = new THREE.MeshBasicMaterial({ color: 0x7ee0ff, transparent: true, opacity: 0.28 });
      for (const k of reachable(s, u.x, u.y, 2).keys()) {
        const [rx, ry] = k.split(',').map(Number);
        if ((rx === u.x && ry === u.y) || s.units.some(v => v.hp > 0 && v.x === rx && v.y === ry)) continue;
        this.highlight.add(new THREE.Mesh(this.tileGeo(rx, ry), rm));
      }
      return;
    }
    if (s.aiming === 'grenade' && (!s.busy || s.rt)) {
      const am = new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.22 });
      for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) {
        if (!this.canAim(u, x, y)) continue;
        this.highlight.add(new THREE.Mesh(this.tileGeo(x, y), am));
      }
      return;
    }
    if (u.ap <= 0 || s.busy || s.rt) return;
    const mat = new THREE.MeshBasicMaterial({ color: 0x4fa3ff, transparent: true, opacity: 0.35 });
    const matCover = new THREE.MeshBasicMaterial({ color: 0x4fe08a, transparent: true, opacity: 0.4 });
    for (const k of reachable(s, u.x, u.y, moveRange(u)).keys()) {
      const [x, y] = k.split(',').map(Number);
      if (x === u.x && y === u.y) continue;
      const covered = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (s.cover[y + dy]?.[x + dx] ?? 'none') !== 'none') || s.trenches.some(t => t.x === x && t.y === y) || craterAt(s, x, y);
      if (covered) this.coverBars(x, y);
      this.highlight.add(new THREE.Mesh(this.tileGeo(x, y), covered ? matCover : mat));
    }
  }

  private birdGeo?: THREE.BufferGeometry; private birdMat?: THREE.MeshBasicMaterial;
  private birds(x: number, z: number) {
    if (!this.birdGeo) { this.birdGeo = new THREE.BufferGeometry(); this.birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.06, -0.22, 0.05, -0.04, 0, 0, -0.06, 0, 0, 0.06, 0.22, 0.05, -0.04, 0, 0, -0.06], 3)); this.birdMat = new THREE.MeshBasicMaterial({ color: 0x1c1e22, side: THREE.DoubleSide }); }
    const y0 = this.hs(x, z) + 2.4, dir = Math.random() * 6.28, n = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const b = new THREE.Mesh(this.birdGeo, this.birdMat), d = dir + (Math.random() - 0.5) * 0.8, sp = 5 + Math.random() * 2.5, ph = Math.random() * 6;
      b.position.set(x + (Math.random() - 0.5), y0 + Math.random() * 0.6, z + (Math.random() - 0.5)); b.rotation.y = -d + Math.PI / 2; this.scene.add(b);
      const p0 = b.position.clone();
      void this.tween(3200, k => { const s = k * 3.2; b.position.set(p0.x + Math.cos(d) * sp * s, p0.y + s * 1.6 + Math.sin(s * 3) * 0.15, p0.z + Math.sin(d) * sp * s); b.scale.set(1, 0.3 + Math.abs(Math.sin(s * 22 + ph)) * 1.2, 1); }).then(() => this.scene.remove(b));
    }
  }

  private tween(ms: number, fn: (k: number) => void): Promise<void> {
    return new Promise(res => this.tweens.push({ t: 0, dur: ms / 1000, fn, done: res }));
  }

  /** Облако искр: разлёт с гравитацией и затуханием. */
  private burst(pos: THREE.Vector3, color: number, count = 12, speed = 2.2, ms = 320) {
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      p.set([pos.x, pos.y, pos.z], i * 3);
      v.push(new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed));
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const c = new THREE.Color(color), hsl = c.getHSL({ h: 0, s: 0, l: 0 }); if (hsl.s < 0.45 && hsl.l < 0.85) c.multiply(this.dustLight); // пил і уламки (не іскри) — під освітлення
    const mat = new THREE.PointsMaterial({ color: c, size: 0.07, transparent: true, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    const wv = windVec(this.clock.elapsedTime);
    let last = 0;
    void this.tween(ms, k => {
      const d = ((k - last) * ms) / 1000;
      last = k;
      for (let i = 0; i < count; i++) {
        v[i].y -= 7 * d;
        p[i * 3] += (v[i].x + wv.x) * d; p[i * 3 + 1] = Math.max(0.02, p[i * 3 + 1] + v[i].y * d); p[i * 3 + 2] += (v[i].z + wv.z) * d;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 1 - k;
    }).then(() => { this.scene.remove(pts); geo.dispose(); mat.dispose(); });
  }

  /** Круги на воде и столб брызг. */
  private ripples(x: number, z: number, r: number) {
    this.burst(new THREE.Vector3(x, 0.15, z), 0xcfe8ff, 46, 4.2, 900);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, -0.25, z);
      this.scene.add(m);
      void sleep(i * 220).then(() => this.tween(1300, k => { m.scale.setScalar(0.3 + k * r * 1.4); (m.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k); })).then(() => { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
    }
    sfx('splash');
  }

  /** Пул постійних ламп для спалахів (постріли, вибухи): кількість світел у сцені не змінюється → шейдери не перекомпілюються (інакше фриз на кожному вибуху). */
  private flashPool: THREE.PointLight[] = [];
  private flashI = 0;
  private flashLight(pos: THREE.Vector3, color: number, distance: number): THREE.PointLight {
    if (!this.flashPool.length) for (let i = 0; i < 2; i++) { const L = new THREE.PointLight(0xffffff, 0, 6, 2); L.userData.keep = true; this.flashPool.push(L); this.scene.add(L); }
    const L = this.flashPool[this.flashI++ % this.flashPool.length];
    L.color.set(color); L.distance = distance; L.position.copy(pos); L.intensity = 0;
    return L;
  }
  /** Влучання: короткий червоний спалах на бійці (адитивна сфера, без світла). */
  private hitFlash(pos: THREE.Vector3) {
    const m = new THREE.Mesh(this.fxSphere, new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(pos); this.scene.add(m);
    void this.tween(200, k => { m.scale.setScalar(0.25 + k * 0.45); (m.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k); }).then(() => { this.scene.remove(m); (m.material as THREE.Material).dispose(); });
  }
  /** Промах у ціль за укриттям: іскри й пил від краю укриття з боку стрільця. */
  private coverSparks(t: Unit, a: Unit) {
    const s = this.state, dx = Math.sign(a.x - t.x), dy = Math.sign(a.y - t.y);
    for (const [ox, oy] of [[dx, 0], [0, dy], [dx, dy]] as [number, number][]) {
      if (!ox && !oy) continue;
      const cv = s.cover[t.y + oy]?.[t.x + ox];
      if (!cv || cv === 'none') continue;
      const p = new THREE.Vector3(t.x + 0.5 + ox * 0.55, this.hy(t.x + ox, t.y + oy) + (cv === 'full' ? 0.6 + Math.random() * 0.5 : 0.35 + Math.random() * 0.2), t.y + 0.5 + oy * 0.55);
      const lk = s.look?.[t.y + oy]?.[t.x + ox] ?? ''; // матеріал укриття: метал — іскри, дерево — тріски, мішки — пісок, камінь — крихта
      const metal = lk === 'container' || lk === 'car' || lk === 'ship', wood = lk === 'crate' || lk === 'tree' || lk === 'door', sand = lk === 'bags';
      this.burst(p, metal ? 0xfff2b0 : 0xffe08a, metal ? 16 : wood || sand ? 3 : 9, metal ? 4.2 : 3.4, 260);
      this.burst(p, wood ? 0x8a6238 : sand ? 0xc8b48a : 0x9a8e78, wood ? 9 : sand ? 18 : 12, wood ? 2.4 : 1.2, wood ? 600 : 750);
      if (wood) this.debris(p, 0x7a5532, 4, 2.2);
      { // пробоїна з кіптявою на укритті: лишається до кінця бою (або поки укриття ціле)
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.045 + Math.random() * 0.03, 8), new THREE.MeshBasicMaterial({ color: 0x15110d, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
        const rim = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.13, 10), new THREE.MeshBasicMaterial({ color: 0x2a2520, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
        m.add(rim); m.position.copy(p).add(new THREE.Vector3(-ox * 0.14, 0, -oy * 0.14)); m.lookAt(a.x + 0.5, p.y, a.y + 0.5); m.userData.tile = `${t.x + ox},${t.y + oy}`;
        this.scene.add(m); this.decals.push(m);
        if (this.decals.length > 80) { const o = this.decals.shift()!; this.scene.remove(o); o.traverse(c => { const cm = c as THREE.Mesh; cm.geometry?.dispose(); (cm.material as THREE.Material | undefined)?.dispose(); }); }
      }
      return;
    }
  }
  private fxSphere = new THREE.SphereGeometry(1, 10, 8);
  private dropGeo = new THREE.SphereGeometry(0.03, 6, 6);
  /** Зірка спалаху пострілу: яскраве ядро й 6 променів різної довжини. */
  private starTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 14); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(1, 'rgba(255,200,90,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + (i % 2) * 0.2, L = i % 2 ? 20 : 31; g.save(); g.translate(32, 32); g.rotate(a); const lg = g.createLinearGradient(0, 0, L, 0); lg.addColorStop(0, 'rgba(255,240,200,0.95)'); lg.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = lg; g.beginPath(); g.moveTo(0, -3); g.lineTo(L, 0); g.lineTo(0, 3); g.fill(); g.restore(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  private muzzleFlash(pos: THREE.Vector3) {
    const light = this.flashLight(pos, 0xffc060, 6);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.starTex, color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, rotation: Math.random() * Math.PI }));
    core.position.copy(pos); core.scale.setScalar(0.55);
    this.scene.add(core);
    for (let i = 0, n = this.quality === 'low' ? 1 : 3; i < n; i++) this.fxN.spawn({ x: pos.x + (Math.random() - 0.5) * 0.08, y: pos.y, z: pos.z + (Math.random() - 0.5) * 0.08, vx: (Math.random() - 0.5) * 0.3, vy: 0.35 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.3, size: 0.16, grow: 1.6, life: 0.8 + Math.random() * 0.5, c0: 0x9a9a96, c1: 0xc8c6c0, a: 0.32, drag: 1.5 }); // дим з дула
    void this.tween(120, k => { core.scale.setScalar(0.55 + k * 0.35); core.material.opacity = 1 - k * k; light.intensity = 10 * (1 - k); }).then(() => {
      light.intensity = 0; this.scene.remove(core); core.material.dispose();
    });
  }

  private fromHereK = ''; private fromHereV = '';
  /** «Видно звідси»: кого боєць вцілить із клітинки призначення і скільки видимих ворогів зможуть стріляти по ньому там. */
  private fromHere(u: Unit, x: number, y: number): string {
    const s = this.state, al = s.units.filter(a => a.team === 'alien' && a.hp > 0 && isVisible(s, a));
    const key = `${u.id}:${x},${y}:${al.map(a => `${a.id}@${a.x},${a.y}`).join(';')}:${u.stance}:${s.log.length}:${u.ammo}`;
    if (key === this.fromHereK) return this.fromHereV; // кеш: рахуємо лише коли змінилась клітинка чи вороги
    this.fromHereK = key;
    if (!al.length) return (this.fromHereV = '');
    const g: Unit = { ...u, x, y, ap: Math.max(1, u.ap), ammo: Math.max(1, u.ammo) };
    const shots = al.map(a => [a, hitChance(s, g, a)] as const).filter(([, c]) => c !== null).sort((p, q) => q[1]! - p[1]!);
    const threat = al.filter(a => hitChance(s, a, g) !== null).length;
    const best = shots.slice(0, 2).map(([a, c]) => `${a.name} ${c}%`).join(', ');
    return (this.fromHereV = `\nзвідси: ${best || 'нікого не вцілити'}${threat ? ` · під вогнем ${threat}` : ' · ворог не дістане'}`);
  }

  private panV = new THREE.Vector3();
  /** Стерео: де звук на екрані (−0.75 ліворуч … 0.75 праворуч). */
  private panOf(x: number, z: number) { const v = this.panV.set(x, 0, z).project(this.camera); return Math.max(-0.75, Math.min(0.75, v.x * 0.75)); }

  /** Один патрон: вспышка, летящая пуля и попадание/рикошет. */
  private async fireRound(from: THREE.Vector3, to: THREE.Vector3, delayMs: number, hit: boolean, last: boolean, human: boolean, variant?: string, by?: Unit) {
    if (delayMs) await sleep(delayMs);
    const aw = human && by && isAlienWeapon(by.weapon) ? ALIEN_GLOW[by.weapon] : 0, ag = !human && by ? ALIEN_GLOW[alienGunOf(by.kind)] : 0; // прибулець — промінь кольору його зброї // боєць стріляє трофейною зброєю прибульців: енергетичний промінь
    { const pan = this.panOf(from.x, from.z); if (variant && !aw) sfx('shot', { variant, pan }); else sfx(human && !aw ? 'shot' : 'alienShot', { pan }); } // постріл чути з його боку
    this.muzzleFlash(from);
    if (human && by && !aw) this.casing(by, from, to);
    const imp = hit ? null : this.impact(from, to); // промах летить далі — у стіну чи укриття
    if (imp) to = imp.p;
    const bullet = new THREE.Mesh(new THREE.BoxGeometry(aw ? 0.04 : 0.025, aw ? 0.04 : 0.025, aw ? 0.9 : 0.6), new THREE.MeshBasicMaterial({ color: aw || ag || (human ? 0xffe9a8 : 0x9dff7a) })); // трофейна зброя — колір її енергії // трасер: люди — жовтий, прибульці — зелений
    bullet.position.copy(from);
    bullet.lookAt(to);
    this.scene.add(bullet);
    await this.tween(Math.max(260, (from.distanceTo(to) / BULLET_SPEED) * 1000), k => bullet.position.lerpVectors(from, to, k));
    this.scene.remove(bullet);
    bullet.geometry.dispose(); (bullet.material as THREE.Material).dispose();
    if (imp) { this.burst(to, 0xffd27a, 4, 1.6, 200); this.burst(to.clone().addScaledVector(imp.n, 0.05), 0xb8ae9a, 12, 1.2, 650); } // у стіну: коротка іскра й пил із крихтами
    else this.burst(to, hit ? 0xff5533 : 0xffd27a, hit ? 14 : 8, hit ? 2.6 : 1.8);
    if (hit) this.decal(to.x + (Math.random() - 0.5) * 0.3, to.z + (Math.random() - 0.5) * 0.3, human ? 0x1f4a12 : 0x5a0e0e, 0.14 + Math.random() * 0.1, 0.55); // влучили люди — у прибульця (зелена пляма)
    else if (imp) this.bulletHole(imp.p, imp.n, imp.o, imp.cover);
    else this.decal(to.x + (Math.random() - 0.5) * 0.5, to.z + (Math.random() - 0.5) * 0.5, 0x1a1a14, 0.07 + Math.random() * 0.05, 0.7);
    if (last && !hit) sfx('miss');
  }

  /** Выстрел: очередь (боец и важкий — 3 патрона, пехотинец — 2, снайпер — 1), последний патрон решает исход. */
  async shotFx(r: ShotResult) {
    this.hold([r.targetId]);
    try { await this.shotFx2(r); } finally {
      const id = r.targetId, t = this.state.units.find(u => u.id === id);
      if (t && t.hp <= 0 && !r.killed) this.owed.set(id, (this.owed.get(id) ?? 0) + 1); // ціль уже вбита наступним пострілом черги (засідки): падає лише після нього
      else { this.release([id]); if (r.killed) { for (let i = this.owed.get(id) ?? 0; i > 0; i--) this.release([id]); this.owed.delete(id); } }
      this.syncUnits();
    }
  }
  private owed = new Map<number, number>();

  private async shotFx2(r: ShotResult) {
    const a = this.state.units.find(u => u.id === r.attackerId)!;
    const t = this.state.units.find(u => u.id === r.targetId)!;
    if (isVisible(this.state, a) || isVisible(this.state, t)) this.focusOn((a.x + t.x) / 2, (a.y + t.y) / 2);
    const home = { x: a.x, y: a.y, face: a.facing };
    if (this.state.biome !== 'ruins' && Math.random() < 0.3) { const tr = this.treeSpots.find(q => this.coverMeshes.has(q.k) && Math.abs(q.x - a.x - 0.5) + Math.abs(q.z - a.y - 0.5) < 7); if (tr) this.birds(tr.x, tr.z); } // птахи злітають з дерева від пострілу
    if (r.peek) { // стрейф: шаг из-за укрытия, выстрел, возврат
      this.goals.set(a.id, new THREE.Vector3(r.peek.x + 0.5, this.hy(r.peek.x, r.peek.y), r.peek.y + 0.5));
      a.x = r.peek.x; a.y = r.peek.y; a.facing = Math.atan2(t.x - a.x, t.y - a.y);
      this.play(a.id, 'Run');
      await sleep(Math.round(700 / speedOf(a)));
    }
    const am = this.unitMeshes.get(a.id);
    const chest = new THREE.Vector3(t.x + 0.5, this.eye(t) - 0.05 + this.uy(t), t.y + 0.5);
    const f = a.facing;
    const muzzle = new THREE.Vector3(a.x + 0.5 + Math.sin(f) * 0.5, this.eye(a) + this.uy(a), a.y + 0.5 + Math.cos(f) * 0.5);
    if (r.psi) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([muzzle, chest]), new THREE.LineBasicMaterial({ color: 0xc58bff }));
      const flash = this.flashLight(muzzle, 0xb36bff, 5); flash.intensity = 6;
      this.scene.add(line);
      sfx('psi');
      this.floatText(t.x + 0.5, t.y + 0.5, r.hit ? 'тиск' : 'встояв', r.hit ? '#ff6b6b' : '#c9ced3');
      await sleep(800);
      flash.intensity = 0; this.scene.remove(line);
      line.geometry.dispose(); (line.material as THREE.Material).dispose();
      return;
    }
    // стрелок сначала доворачивается к цели (до 0,9 с), потом идёт выстрел: пуля не вылетает раньше, чем ствол наведён
    for (let i = 0; i < 30 && am; i++) {
      const d = Math.abs(Math.atan2(Math.sin(f - am.rotation.y), Math.cos(f - am.rotation.y)));
      if (d < 0.1 && (am.position.distanceTo(this.goals.get(a.id) ?? am.position) < 0.15)) break;
      await sleep(30);
    }
    if (am) { const yaw = am.rotation.y; muzzle.set(am.position.x + Math.sin(yaw) * 0.5, this.eye(a) + this.uy(a), am.position.z + Math.cos(yaw) * 0.5); }
    if (!r.reaction) await sleep(a.team === 'alien' ? 250 : 100); // короткая пауза на прицеливание
    // звук выстрела по оружию: автомат/ПП/дробовик/снайперка; у пришельцев — по типу
    const variant = a.team === 'human' ? a.weapon + (a.supp ? '+s' : '') : a.kind === 'sniper' ? 'sniper' : a.kind === 'heavy' || a.kind === 'commander' ? 'shotgun' : undefined;
    this.gaze.set(a.id, { tid: t.id, until: this.clock.elapsedTime + 2 });
    this.play(a.id, 'Idle_Shoot', true);
    const rounds = a.burst;
    const shots: Promise<void>[] = [];
    for (let i = 0; i < rounds; i++) {
      const last = i === rounds - 1;
      this.recoil.set(a.id, a.team !== 'human' ? 1 : ({ pistol: 0.6, auto: 0.9, rifle: 1.7, mg: 1.3 } as Record<string, number>)[catOf(a.weapon) ?? ''] ?? 1); // віддача за типом зброї: гвинтівка б'є найсильніше
      const to = chest.clone();
      if (!(last && r.hit)) {
        to.x += (Math.random() - 0.5) * (last ? 1.6 : 1.1);
        to.z += (Math.random() - 0.5) * (last ? 1.6 : 1.1);
        to.y = 0.15 + Math.random() * 0.9;
      }
      shots.push(this.fireRound(muzzle, to, 80 + i * BURST_GAP, last && r.hit, last, a.team === 'human', variant, a));
    }
    if (am) { am.position.x -= Math.sin(f) * 0.07; am.position.z -= Math.cos(f) * 0.07; } // отдача
    await Promise.all(shots);
    if (r.killed || t.hp > 0) { this.release([r.targetId]); this.syncUnits(); this.hold([r.targetId]); } // пуля долетела: гибель и падение показываем сейчас (лише якщо вбила саме ця)
    if (r.hit) {
      sfx('hit');
      if (t.team === 'human') try { navigator.vibrate?.(r.killed ? [60, 40, 90] : 35); } catch { /* */ } // телефон вібрує, коли влучили по бійцю
      this.floatText(t.x + 0.5, t.y + 0.5, `−${r.dmg}`, '#ff6b6b');
      if (r.hit) { this.spray(new THREE.Vector3(t.x + 0.5, this.eye(t) + this.uy(t) - 0.2, t.y + 0.5), new THREE.Vector3(a.x + 0.5, 0, a.y + 0.5), t.team === 'alien' ? 0x4fbf2a : 0x8a1212); this.knockback(t, a, r.killed ? 0.3 : 0.16); } // у прибульців кров зелена
      if (!r.killed) { this.play(t.id, 'HitReact', true); this.say(t, ['Мене зачепило!', 'Ай! Зачепило!', 'Я поранений!'], 0.7); }
      if (r.killed && a.team === 'human') this.say(a, ['Готовий!', 'Мінус один.', 'Ліквідовано!', 'Є!'], 0.55);
      this.hitFlash(new THREE.Vector3(t.x + 0.5, this.eye(t) + this.uy(t) - 0.25, t.y + 0.5));
    } else this.coverSparks(t, a);
    if (!r.hit) this.floatText(t.x + 0.5, t.y + 0.5, r.suppress ? 'придушений' : 'повз', r.suppress ? '#ffd34d' : '#c9ced3');
    if (!r.hit && r.why && !r.suppress) this.floatText(t.x + 0.5, t.y + 0.5, `${r.chance}% · ${r.why}`, '#ffe9a8', -0.45, true); // чому промах
    if (r.alerted?.length) this.alertFx(r.alerted);
    if (r.broken) this.floatText(t.x + 0.5, t.y + 0.5, 'укриття', '#ffd34d', 0.5);
    if (r.wound) sfx('wound');
    if (r.wound) this.floatText(t.x + 0.5, t.y + 0.5, r.wound === 'bleed' ? 'кров' : 'перелом', '#ff9f43', 0.5);
    if (r.killed) { setTimeout(() => sfx('death'), 120); this.decal(t.x + 0.5, t.y + 0.5, 0x4a0808, 0.42, 0.65); }
    await sleep(r.reaction ? 300 : 550);
    if (r.peek) { // назад за укрытие
      a.x = home.x; a.y = home.y; a.facing = home.face;
      this.goals.set(a.id, new THREE.Vector3(a.x + 0.5, this.uy(a), a.y + 0.5));
      this.play(a.id, 'Run');
      await sleep(Math.round(700 / speedOf(a)));
    }
  }

  /** Бросок гранаты: дуга, взрыв, урон по площади. */
  async throwAt(u: Unit, x: number, y: number) {
    const s = this.state;
    s.busy = true;
    const res = quickAct(s, u, () => throwGrenade(s, u, x, y)); // реальний час: кидок і на бігу
    const hids = this.hitIds(res); this.hold(hids);
    this.focusOn(x, y);
    this.blast.visible = false;
    this.worldHold++;
    try { await this.lob(u, x, y, 0x3c4a2a); } finally { this.worldHold--; }
    await this.explode(res);
    s.busy = false;
    this.syncUnits();
    this.onChange();
  }

  /** Взрыв: вспышка, огненный шар, искры, урон над целями. */
  private async explode(res: GrenadeResult) {
    const s = this.state;
    const to = new THREE.Vector3(res.x + 0.5, 0.1 + this.hy(res.x, res.y), res.y + 0.5);
    { const pan = this.panOf(to.x, to.z), wreck = !!s.wrecks?.some(w => w.x === res.x && w.y === res.y) && s.look[res.y]?.[res.x] === 'car'; sfx(wreck ? 'carBoom' : 'grenade', wreck ? { pan } : {}); if (res.broken.some(b => bldgAt(s, b.x, b.y) >= 0)) setTimeout(() => sfx('glass', { pan }), 90); }
    this.boom.copy(to); this.boomT = performance.now();
    this.scorch(to, res.r ?? BLAST);
    { const pw = Math.min(2, 0.7 + (res.r ?? 1.5) * 0.4); windBlast(to.x, to.z, pw); this.leaves?.burst(to.x, to.z, this.treeSpots.filter(t => this.coverMeshes.has(t.k)), pw); }
    if (s.terrain[res.y]?.[res.x] === 'water') this.ripples(to.x, to.z, (res.r ?? BLAST) + 1); // взрыв в воде: брызги и круги
    const light = this.flashLight(new THREE.Vector3(to.x, to.y + 0.9, to.z), 0xffc070, 16); light.intensity = 70;
    { const d = Math.hypot(to.x - this.controls.target.x, to.z - this.controls.target.z), k = Math.min(1, ((res.r ?? BLAST) / BLAST) * (1 - d / 26)); this.shake = Math.max(this.shake, k);
      if (k > 0.55) { this.flashA = Math.max(this.flashA, 0.32 * k); if (!this.flashEl.parentElement) this.host.appendChild(this.flashEl); } // спалах на екрані, коли вибух поруч з камерою
      let near = false;
      for (const v of s.units) { if (v.hp <= 0) continue; const dd = Math.hypot(v.x + 0.5 - to.x, v.y + 0.5 - to.z); if (dd < (res.r ?? BLAST) + 3) { this.recoil.set(v.id, 1.4); if (v.team === 'human' && dd < (res.r ?? BLAST) + 1.5) near = true; } } // здригаються від вибуху поруч
      if (near) sfx('ring');
      { const R = Math.ceil((res.r ?? BLAST) + 1); let dust = 0; // кіптява на стінах поруч із вибухом
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          const x = res.x + dx, y = res.y + dy, lk = s.look[y]?.[x];
          if (!lk || !['house', 'wall', 'container', 'window', 'door'].includes(lk) || s.cover[y]?.[x] === 'none' || Math.hypot(dx, dy) > R) continue;
          const d = new THREE.Vector3(to.x - (x + 0.5), 0, to.z - (y + 0.5)); if (d.lengthSq() < 0.01) continue; d.normalize();
          const m = new THREE.Mesh(new THREE.CircleGeometry(0.32 + Math.random() * 0.15, 12), new THREE.MeshBasicMaterial({ color: 0x14110e, transparent: true, opacity: 0.5 * (1 - Math.hypot(dx, dy) / (R + 1)), depthWrite: false }));
          m.position.set(x + 0.5 + d.x * 0.52, this.hy(x, y) + 0.45 + Math.random() * 0.3, y + 0.5 + d.z * 0.52); m.lookAt(to.x, m.position.y, to.z); m.userData.tile = `${x},${y}`;
          this.scene.add(m); this.decals.push(m);
          if (lk === 'house' && dust++ < 3) this.burst(new THREE.Vector3(x + 0.5, this.hy(x, y) + 2.2, y + 0.5), 0xa89c86, 14, 0.9, 1100); // з даху сиплеться пил
        }
        while (this.decals.length > 80) { const o = this.decals.shift()!; this.scene.remove(o); o.traverse(c => { const cm = c as THREE.Mesh; cm.geometry?.dispose(); (cm.material as THREE.Material | undefined)?.dispose?.(); }); } }
      if (s.terrain[res.y]?.[res.x] !== 'water' && this.state.biome !== 'ruins') for (let i = 0; i < 4; i++) { // кілька вогників у траві на 3–6 с
        const a = Math.random() * 6.28, rr = Math.random() * (res.r ?? BLAST) * 0.8, x = to.x + Math.cos(a) * rr, z = to.z + Math.sin(a) * rr, tx = Math.floor(x), tz = Math.floor(z);
        if (s.terrain[tz]?.[tx] === 'ground') this.embers.push({ x, y: this.hs(x, z), z, t0: this.clock.elapsedTime, life: 3 + Math.random() * 3 });
      } }
    if (!this.fxA.points.parent) this.scene.add(this.fxA.points, this.fxN.points);
    explosionFx(this.fxA, this.fxN, to.x, to.y, to.z, Math.max(0.8, (res.r ?? BLAST) / BLAST), this.quality === 'low');
    { const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(to.x, to.y + 0.06, to.z); this.scene.add(ring); // ударна хвиля по землі
      void this.tween(420, k => { ring.scale.setScalar(0.3 + k * (res.r ?? BLAST) * 1.6); (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k) * (1 - k); }).then(() => { this.scene.remove(ring); ring.geometry.dispose(); }); }
    for (const b of res.broken) { this.decals = this.decals.filter(d => { if (d.userData.tile !== `${b.x},${b.y}`) return true; this.scene.remove(d); d.traverse(c => { const cm = c as THREE.Mesh; cm.geometry?.dispose(); (cm.material as THREE.Material | undefined)?.dispose(); }); return false; }); const bp = new THREE.Vector3(b.x + 0.5, 0.3 + this.hy(b.x, b.y), b.y + 0.5); this.burst(bp, 0x8a7a62, 10, 2.5, 600); this.debris(bp, 0x8a7a62, 8, 3); this.burst(bp.clone().setY(bp.y + 0.4), 0xcfe8ff, 8, 3, 700); this.burst(bp, 0x666055, 14, 1.2, 1400); }
    this.hugeSigT = -9; // підірване авто одразу стає остовом
    this.debris(new THREE.Vector3(to.x, to.y + 0.3, to.z), 0x5a4a38, 14, 5);
    this.crater(to.x, to.z, craterR(res.r ?? BLAST));
    if (res.ignited.length) setTimeout(() => sfx('fire'), 250);
    if (res.alerted.length) this.alertFx(res.alerted);
    this.release(res.hits.map(h => h.id)); { const wh = this.worldHold; this.worldHold = 0; this.syncUnits(); this.worldHold = wh; } // снаряд упал: теперь показываем гибель
    for (const h of res.hits) {
      const tu = s.units.find(v => v.id === h.id)!;
      this.floatText(tu.x + 0.5, tu.y + 0.5, `−${h.dmg}`, '#ff6b6b');
      if (!h.killed) this.play(h.id, 'HitReact', true);
      else setTimeout(() => sfx('death'), 150);
    }
    await this.tween(650, k => { // світло спалаху гасне плавно, теплішаючи
      light.intensity = 70 * Math.pow(1 - k, 2.2) * (0.85 + Math.random() * 0.3);
      light.color.setRGB(1, 0.75 - 0.35 * k, 0.45 - 0.35 * k);
    });
    light.intensity = 0;
    for (const c of res.chain) { await sleep(160); await this.explode(c); }
  }

  /** Выстрел гранатой из подствольника, гранатомёта, миномёта или АГС. */
  async launchAt(u: Unit, x: number, y: number) {
    const s = this.state, kind = s.launch!;
    s.busy = true;
    const results = launch(s, u, x, y, kind);
    for (const r of results) this.hold(this.hitIds(r));
    this.focusOn(x, y);
    this.blast.visible = false;
    this.play(u.id, 'Idle_Shoot', true);
    this.worldHold++; // вибухи по черзі: руйнування — коли падає відповідний снаряд
    try { for (let i = 0; i < results.length; i++) {
      const res = results[i];
      const from = new THREE.Vector3(u.x + 0.5 + Math.sin(u.facing) * 0.5, this.eye(u) + this.uy(u), u.y + 0.5 + Math.cos(u.facing) * 0.5);
      const to = new THREE.Vector3(res.x + 0.5, 0.2 + this.hy(res.x, res.y), res.y + 0.5);
      sfx(kind === 'mortar' ? 'mortar' : 'launcher');
      this.muzzleFlash(from);
      this.burst(from, 0xcccccc, 10, 1.4, 500);
      const shell = new THREE.Mesh(new THREE.SphereGeometry(kind === 'mortar' ? 0.12 : 0.09, 8, 8), new THREE.MeshStandardMaterial({ color: 0x3a4030 }));
      this.scene.add(shell);
      const dist = from.distanceTo(to), peak = kind === 'mortar' ? 9 + dist * 0.3 : kind === 'ugl' ? 1.2 + dist * 0.12 : 0.6 + dist * 0.04;
      await this.tween(kind === 'mortar' ? 900 + dist * 25 : 380 + dist * 45, k => {
        shell.position.lerpVectors(from, to, k);
        shell.position.y += Math.sin(k * Math.PI) * peak;
      });
      this.scene.remove(shell); shell.geometry.dispose();
      await this.explode(res);
      if (i < results.length - 1) await sleep(180);
    } } finally { this.worldHold--; }
    s.busy = false;
    this.syncUnits();
    this.onChange();
  }

  /** Бросок дымовой гранаты. */
  async smokeAt(u: Unit, x: number, y: number) {
    const s = this.state;
    s.busy = true;
    const sk = (s.smokeKind ?? 'white') as SmokeId;
    if (!quickAct(s, u, () => throwSmokeKind(s, u, x, y, sk))) { s.busy = false; return; }
    this.focusOn(x, y);
    this.blast.visible = false;
    this.worldHold++;
    let to: THREE.Vector3; try { to = await this.lob(u, x, y, 0x9aa0a4); } finally { this.worldHold--; }
    this.burst(to.clone().setY(to.y + 0.3), SMOKE[sk].color, 24, 1.6, 900);
    if (sk === 'violet') { this.burst(to.clone().setY(to.y + 0.4), 0xffffff, 40, 5, 300); sfx('grenade'); } else if (sk === 'wp') this.burst(to.clone().setY(to.y + 0.3), 0xffa040, 30, 3, 700);
    sfx('splash');
    this.syncUnits();
    s.busy = false;
    this.onChange();
  }

  /** Удар в ближнем бою: рывок к цели, брызги. */
  async meleeFx(r: ShotResult) {
    const a = this.state.units.find(u => u.id === r.attackerId)!, t = this.state.units.find(u => u.id === r.targetId)!;
    this.focusOn((a.x + t.x) / 2, (a.y + t.y) / 2);
    const m = this.unitMeshes.get(a.id);
    this.play(a.id, 'Punch', true);
    if (m) { const k0 = m.position.clone(); m.position.x += (t.x - a.x) * 0.35; m.position.z += (t.y - a.y) * 0.35; setTimeout(() => m.position.copy(k0), 160); }
    await sleep(260);
    const chest = new THREE.Vector3(t.x + 0.5, this.eye(t) + this.uy(t) - 0.2, t.y + 0.5);
    if (r.hit) {
      sfx('hit');
      this.burst(chest, 0xff5533, 10, 2, 300);
      this.spray(chest, new THREE.Vector3(a.x + 0.5, 0, a.y + 0.5));
      this.knockback(t, a, r.killed ? 0.3 : 0.14);
      this.floatText(t.x + 0.5, t.y + 0.5, `−${r.dmg}`, '#ff6b6b');
      if (!r.killed) this.play(t.id, 'HitReact', true);
      else { setTimeout(() => sfx('death'), 100); this.decal(t.x + 0.5, t.y + 0.5, 0x4a0808, 0.42, 0.65); }
    } else { sfx('miss'); this.floatText(t.x + 0.5, t.y + 0.5, 'повз', '#cfd8dc'); }
    await sleep(300);
    this.syncUnits();
  }

  /** Выстрел по бочке: пуля и взрыв. */
  async barrelShotFx(a: Unit, res: GrenadeResult) {
    this.focusOn(res.x, res.y);
    const f = a.facing;
    const muzzle = new THREE.Vector3(a.x + 0.5 + Math.sin(f) * 0.5, this.eye(a) + this.uy(a), a.y + 0.5 + Math.cos(f) * 0.5);
    this.play(a.id, 'Idle_Shoot', true);
    this.hold(this.hitIds(res)); this.worldHold++; // бочка стоїть, доки куля не долетіла
    try { await this.fireRound(muzzle, new THREE.Vector3(res.x + 0.5, 0.4 + this.hy(res.x, res.y), res.y + 0.5), 0, true, true, a.team === 'human', undefined, a); } finally { this.worldHold--; }
    await this.explode(res);
    this.syncUnits();
  }

  /** Боец с двумя ранеными руками подрывает себя гранатой. */
  async selfBlastAt(u: Unit) {
    const s = this.state;
    s.busy = true;
    const res = selfBlast(s, u);
    this.hold(this.hitIds(res));
    this.focusOn(u.x, u.y);
    sfx('pin');
    await this.explode(res);
    s.busy = false;
    this.syncUnits();
    this.onChange();
  }

  /** Взрыв, начатый ИИ (мина). */
  async blastFx(res: GrenadeResult) {
    this.focusOn(res.x, res.y);
    const th = res.thrown ? this.state.units.find(v => v.id === res.thrower) : undefined;
    if (th) { this.hold(this.hitIds(res)); this.worldHold++; try { await this.lob(th, res.x, res.y, 0x5a6a3a); } finally { this.worldHold--; } } // прибулець кидає: спершу політ
    await this.explode(res);
    this.syncUnits();
  }

  private tileAt(e: PointerEvent): { x: number; y: number } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    // тап/клік по фігурі бійця чи прибульця (не лише по клітинці під ногами): найближча видима фігура в радіусі від її середини
    const s = this.state, px = e.clientX - r.left, py = e.clientY - r.top, v = new THREE.Vector3();
    const touch = e.pointerType === 'touch';
    let best: Unit | null = null, bd = 1;
    for (const u of s.units) {
      if (u.hp <= 0 || !isVisible(s, u)) continue;
      const rad = u.team === 'alien' ? (touch ? 34 : 26) : (touch ? 24 : 18); // своїх — менший радіус, щоб не заважати тапам руху поруч
      const m = this.unitMeshes.get(u.id); if (!m || !m.visible) continue;
      for (const hy of [0.45, 0.95]) { // пояс і груди
        v.set(m.position.x, m.position.y + hy, m.position.z).project(this.camera);
        if (v.z > 1) continue;
        const d = ((v.x + 1) / 2 * r.width - px) ** 2 + ((1 - v.y) / 2 * r.height - py) ** 2;
        if (d < rad * rad && d / (rad * rad) < bd) { bd = d / (rad * rad); best = u; }
      }
    }
    if (best) return { x: best.x, y: best.y };
    const hit = this.ray.intersectObject(this.state.huge ? this.groundGroup : this.ground, true)[0];
    return hit ? { x: Math.floor(hit.point.x), y: Math.floor(hit.point.z) } : null;
  }

  private canAim(u: Unit, x: number, y: number) {
    const s = this.state;
    return s.launch ? canLaunch(s, u, x, y, s.launch) : canThrow(s, u, x, y);
  }

  /** Наведение: радиус гранаты; иначе путь до клетки и шанс попадания по пришельцу. */
  private onHover(e: PointerEvent, force = false) {
    if (e.pointerType === 'touch' && !force) return; // палець: підказку показує лише довге натискання (і ховає таймер)
    const s = this.state;
    this.hoverSq.visible = false;
    const u = s.units.find(v => v.id === s.selectedId && v.hp > 0);
    this.clearPath();
    if ((e.pointerType === 'touch' && !force) || !u || (s.busy && !s.rt) || s.turn !== 'human' || s.status !== 'playing' || s.turning) { this.blast.visible = false; this.setHover(null); return; }
    const t = this.tileAt(e);
    if (s.aiming === 'grenade') {
      this.setHover(null);
      if (!t || !this.canAim(u, t.x, t.y)) { this.blast.visible = false; return; }
      this.blast.position.set(t.x + 0.5, this.hy(t.x, t.y) + 0.05, t.y + 0.5);
      this.blast.scale.setScalar(s.launch ? LAUNCH[s.launch].r / BLAST : 1);
      this.blast.visible = !s.smokeMode;
      if (!s.smokeMode) { const r = s.launch ? LAUNCH[s.launch].r : BLAST, near = s.units.filter(v => v.hp > 0 && Math.hypot(v.x - t.x, v.y - t.y) <= r && (v.team === 'human' || isVisible(s, v))), al = near.filter(v => v.team === 'alien').length, hu = near.length - al;
        this.setHover({ sx: e.clientX, sy: e.clientY, text: `зачепить: прибульців ${al}${hu ? ` · ⚠ своїх ${hu}` : ''}` }); } // попередній перегляд вибуху
      return;
    }
    this.blast.visible = false;
    if (!t) { this.setHover(null); return; }
    const sx = e.clientX, sy = force ? e.clientY - 96 : e.clientY; // на телефоні підказка над пальцем
    const at = s.units.find(v => v.hp > 0 && v.x === t.x && v.y === t.y && isVisible(s, v));
    if (at?.team === 'alien') {
      const ch = hitChance(s, u, at);
      const pk = ch === null ? peekTile(s, u, at) : null;
      if (pk) { this.setHover({ sx, sy, text: `${at.name} · стрейф ${pk.chance}%` }); return; }
      const cs = ch !== null ? coverSource(s, u, at) : null;
      this.setHover({ sx, sy, text: ch === null ? `${at.name} · немає лінії вогню` : `${at.name} · шанс ${ch}%${cs ? ` · укриття −${cs.bonus}%` : ch !== null && isFlanked(s, u, at) ? ' · фланг +10%' : ''}` });
      return;
    }
    if (s.huge && s.rt && !at && Math.hypot(t.x - u.x, t.y - u.y) <= 34) { const path = findPath(s, u.x, u.y, t.x, t.y, 40); if (path.length) { this.pathLine = this.bootPath([new THREE.Vector3(u.x + 0.5, this.uy(u) + 0.12, u.y + 0.5), ...path.map(([x, y]) => new THREE.Vector3(x + 0.5, this.hy(x, y) + 0.12, y + 0.5))], 0xffd34d, 0.9); this.scene.add(this.pathLine); } }
    if (s.huge && s.rt && !at) { this.setHover({ sx, sy, text: s.cover[t.y]?.[t.x] === 'none' ? `до цілі ${Math.round(Math.hypot(t.x - u.x, t.y - u.y))} кл.` : 'зайнято' }); return; }
    if (!at && (s.rt || u.ap > 0) && reachable(s, u.x, u.y, s.rt ? 80 : moveRange(u)).has(`${t.x},${t.y}`)) {
      const path = findPath(s, u.x, u.y, t.x, t.y, s.rt ? 80 : moveRange(u));
      if (path.length) {
        const pts = [new THREE.Vector3(u.x + 0.5, this.uy(u) + 0.12, u.y + 0.5), ...path.map(([x, y]) => new THREE.Vector3(x + 0.5, this.hy(x, y) + 0.12, y + 0.5))];
        this.pathLine = this.bootPath(pts, 0xffd34d, 0.9);
        this.scene.add(this.pathLine);
        this.hoverSq.position.set(t.x + 0.5, this.hy(t.x, t.y) + 0.04, t.y + 0.5); this.hoverSq.visible = true; if (!this.hoverSq.parent) this.scene.add(this.hoverSq); // клітинка призначення м'яко пульсує
        const cov = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (s.cover[t.y + dy]?.[t.x + dx] ?? 'none') !== 'none');
        const view = this.fromHere(u, t.x, t.y);
        this.setHover({ sx, sy, text: (s.rt ? `${path.length} кл. · ~${(path.length * CD_PER_AP / Math.max(1, moveRange(u))).toFixed(1)} с${cov ? ' · є укриття' : ''}` : `${path.length} кл. · −1 AP${cov ? ' · є укриття' : ''}`) + view });
        return;
      }
    }
    this.setHover(null);
  }

  /** ПКМ: повернуть выбранного бойца к клетке (бесплатно); в режиме гранаты — отмена. */
  private rightClick(e: PointerEvent) {
    const s = this.state;
    if (s.turn !== 'human' || (s.busy && !s.rt) || s.status !== 'playing') return;
    if (s.aiming || s.turning) { s.aiming = null; s.turning = false; this.syncUnits(); this.onChange(); return; }
    const u = s.units.find(v => v.id === s.selectedId && v.hp > 0);
    const t = this.tileAt(e);
    if (u && t && s.rt && t.x === u.x && t.y === u.y && (u.dest || u.queue?.length || u.atk)) { u.dest = undefined; u.queue = undefined; u.route = undefined; u.atk = undefined; this.syncUnits(); this.onChange(); return; } // ПКМ по самому бійцю — скасувати наказ
    if (u && t) faceToward(u, t.x, t.y);
    if (e.pointerType === 'touch') { // телефон: довге натискання ще й показує шлях і «видно звідси»
      this.onHover(e, true); const tok = ++this.lpTok;
      setTimeout(() => { if (tok === this.lpTok) { this.clearPath(); this.hoverSq.visible = false; this.setHover(null); } }, 3000);
    }
  }
  private lpTok = 0;

  private floatText(x: number, z: number, text: string, color: string, dy = 0, wide = false) {
    const cv = document.createElement('canvas');
    cv.width = wide ? 512 : 128; cv.height = 64;
    const g = cv.getContext('2d')!;
    g.font = wide ? 'italic 600 30px system-ui' : 'bold 40px system-ui'; g.textAlign = 'center'; g.fillStyle = color;
    g.strokeStyle = '#000'; g.lineWidth = 5;
    g.strokeText(text, cv.width / 2, 44); g.fillText(text, cv.width / 2, 44);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false }));
    sprite.scale.set(wide ? 4.4 : 1.6, wide ? 0.55 : 0.8, 1);
    sprite.position.set(x, 1.6 + dy + this.hy(Math.floor(x), Math.floor(z)), z);
    this.scene.add(sprite);
    this.floats.push({ sprite, t: 0 });
  }

  /** Перекат: до 2 клеток за 1 AP (в реальном времени — за один цикл ожидания), кувырок, боец остаётся лёжа. */
  async rollTo(u: Unit, x: number, y: number) {
    const s = this.state;
    const free = !s.units.some(v => v.hp > 0 && v.x === x && v.y === y);
    if (!free || u.down || !reachable(s, u.x, u.y, 2).has(`${x},${y}`)) { s.aiming = null; this.onChange(); return; }
    const path = findPath(s, u.x, u.y, x, y, 2);
    if (!path.length) return;
    s.aiming = null; s.targetId = null;
    if (s.rt) { if ((u.cd ?? 0) > 0 || u.busyRt) return; u.cd = CD_PER_AP; u.ap = 0; u.atk = undefined; u.dest = undefined; }
    else { if (u.ap < 1) return; s.busy = true; u.ap -= 1; }
    u.overwatch = false; u.facing = Math.atan2(x - u.x, y - u.y);
    const dur = Math.max(0.45, path.length * 0.26);
    ROLLING.add(u.id); this.rolls.set(u.id, { t0: this.clock.elapsedTime, dur });
    sfx('roll');
    for (const [px, py] of path) { u.x = px; u.y = py; this.stepFx(u); this.syncUnits(); await sleep(260); }
    u.stance = 'prone';
    if (!s.rt) {
      for (const r of alienReactions(s, u)) { await this.shotFx(r); }
      s.busy = false;
    }
    updateVision(s); checkEnd(s);
    this.syncUnits(); this.onChange();
  }

  private async click(e: PointerEvent) {
    const s = this.state;
    if (s.turn !== 'human' || (s.busy && !s.rt) || s.status !== 'playing') return;
    const hit = this.tileAt(e); // з урахуванням тапу по фігурі
    if (!hit) return;
    this.clearPath(); this.setHover(null); // жовтий шлях-прев'ю і підказка не лишаються після наказу
    const { x, y } = hit;
    if (s.turning) {
      const tu = s.units.find(v => v.id === s.selectedId && v.hp > 0);
      if (tu) faceToward(tu, x, y);
      s.turning = false;
      this.onChange();
      return;
    }
    if (s.aiming === 'drone') {
      if (launchDrone(s, x, y)) { sfx('select'); this.syncUnits(); }
      s.aiming = null; this.onChange();
      return;
    }
    if (s.aiming === 'bags') {
      const bu = s.units.find(v => v.id === s.selectedId && v.hp > 0);
      if (bu && canBuildBags(s, bu, x, y)) { buildBags(s, bu, x, y); sfx('dig'); this.syncUnits(); }
      s.aiming = null; this.onChange();
      return;
    }
    if (s.aiming === 'roll') {
      const ru = s.units.find(v => v.id === s.selectedId && v.hp > 0);
      if (ru) await this.rollTo(ru, x, y);
      return;
    }
    if (s.aiming === 'grenade') {
      const th = s.units.find(v => v.id === s.selectedId && v.hp > 0);
      if (th && this.canAim(th, x, y)) { if (s.launch) await this.launchAt(th, x, y); else if (s.smokeMode) await this.smokeAt(th, x, y); else await this.throwAt(th, x, y); }
      return;
    }
    const at = s.units.find(v => v.hp > 0 && v.x === x && v.y === y && isVisible(s, v));
    const sel = s.units.find(v => v.id === s.selectedId && v.hp > 0);
    if (at?.team === 'human') { if (tapSoldier(s, at.id) && this.autoCam && !s.rt) this.panTo(at.x, at.y, true); sfx('select'); } // тап — вибір/зняти вибір, подвійний — коло дій
    else if (at?.team === 'alien') { if (sel) { s.targetId = at.id; s.targetBarrel = null; if (s.rt && !sel.down) { orderAttack(sel, at); sfx('click'); } } }
    else if (barrelAt(s, x, y)) { if (sel) { s.targetBarrel = { x, y }; s.targetId = null; } }
    else if (s.rt) { // реальное время: приказ идти
      const bi = bldgAt(s, x, y), tfl = bi >= 0 && bi === bldgAt(s, sel?.x ?? -1, sel?.y ?? -1) ? flOf(sel!) : 0; // внутри своего здания — на том же этаже
      if (sel && !sel.down && (s.huge ? (tfl > 0 ? coverAt(s, x, y, tfl) === 'none' : s.cover[y]?.[x] === 'none' && s.terrain[y]?.[x] === 'ground') : reachable(s, sel.x, sel.y, 80).has(`${x},${y}`))) { orderMove(sel, x, y, tfl, e.shiftKey); s.targetId = null; sfx('click'); }
    }
    else if (sel && sel.ap > 0 && reachable(s, sel.x, sel.y, moveRange(sel)).has(`${x},${y}`)) {
      const before = { id: sel.id, x: sel.x, y: sel.y, ap: sel.ap, stance: sel.stance, overwatch: sel.overwatch, facing: sel.facing };
      const visBefore = s.units.filter(v => v.team === 'alien' && v.hp > 0 && isVisible(s, v)).length;
      s.busy = true; s.targetId = null; sel.ap -= 1; sel.overwatch = false; unbrace(sel); if (sel.stance !== 'prone') sel.stance = 'stand'; // лёжа боец ползёт и не встаёт
      let shotAt = false;
      for (const [px, py] of findPath(s, sel.x, sel.y, x, y, moveRange(sel))) {
        sel.x = px; sel.y = py; this.stepFx(sel); await this.moved();
        const rs = alienReactions(s, sel); // overwatch пришельцев
        for (const r of rs) { shotAt = true; await this.shotFx(r); this.syncUnits(); }
        if (sel.hp <= 0 || sel.down || s.status !== 'playing') break;
      }
      s.busy = false;
      updateVision(s);
      const visAfter = s.units.filter(v => v.team === 'alien' && v.hp > 0 && isVisible(s, v)).length;
      // отмена доступна, пока боец не сделал ничего другого и ход не открыл новых пришельцев
      s.undo = s.difficulty !== 'easy' || visAfter > visBefore || shotAt ? undefined : { ...before, fp: `${sel.x},${sel.y},${sel.ap},${sel.ammo},${sel.stance},${sel.overwatch},${s.log.length}`, vis: visAfter };
      checkEnd(s);
    }
    this.syncUnits();
    this.onChange();
  }

  /** Роздільність картинки: 0 — авто (підлаштовується під швидкість), інакше висота кадру в пікселях. */
  private res = (() => { try { const r = Number(localStorage.getItem('ap_res')); return [720, 900, 1080, 1440, 2160].includes(r) ? r : 0; } catch { return 0; } })();
  getRes() { return this.res; }
  /** Доступні варіанти для цього екрана: [висота, підпис]; більше за екран — немає сенсу. */
  resOptions(): [number, string][] {
    const w = this.host.clientWidth, h = Math.max(1, this.host.clientHeight), max = h * devicePixelRatio;
    return [720, 900, 1080, 1440, 2160].filter(r => r < max * 1.02 || r === this.res).map(r => [r, `${Math.round(w / h * r)}×${r}`]);
  }
  setRes(r: number) {
    this.res = r; try { localStorage.setItem('ap_res', String(r)); } catch { /* ignore */ }
    if (!r) { this.dpr = this.maxDpr(); this.frames = 0; this.ft = 0.02; this.renderer.setPixelRatio(this.dpr); this.composer?.setPixelRatio(this.dpr); }
    this.resize();
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (this.res && h > 0) { const d = Math.min(this.res / h, devicePixelRatio); if (Math.abs(d - this.dpr) > 0.001) { this.dpr = d; this.renderer.setPixelRatio(d); this.composer?.setPixelRatio(d); } }
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private offs: (() => void)[] = []; // що зняти при dispose (слухачі вікна, ResizeObserver)
  private disposed = false;
  /** Повне звільнення: інакше кожна місія лишала в пам'яті сцену й WebGL-контекст (~3,7 МБ, після ~16 місій браузер скидає контексти). */
  dispose() {
    setWinter(false);
    this.flashEl.remove(); EYE_MATS.clear(); this.silMat.dispose(); this.hoverSq.geometry.dispose(); (this.hoverSq.material as THREE.Material).dispose();
    this.litter.dispose(); this.dropGeo.dispose(); this.birdGeo?.dispose(); this.birdMat?.dispose();
    if (this.flies) { this.flies.geometry.dispose(); (this.flies.material as THREE.Material).dispose(); }
    this.disposed = true;
    setAmbient(null);
    cancelAnimationFrame(this.raf);
    this.offs.forEach(f => f()); this.offs = [];
    this.controls.dispose();
    this.disposeComposer();
    const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>(), texs = new Set<THREE.Texture>();
    this.scene.traverse(o => {
      const m = o as THREE.Mesh; if (m.geometry) geos.add(m.geometry);
      for (const q of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) { mats.add(q); for (const v of Object.values(q)) if ((v as THREE.Texture)?.isTexture) texs.add(v as THREE.Texture); }
      if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose();
    });
    geos.forEach(g => g.dispose()); mats.forEach(q => q.dispose()); texs.forEach(x => x.dispose());
    this.scene.clear();
    this.fxSphere.dispose(); this.starTex.dispose(); this.blobGeo.dispose(); (this.blobMat.map as THREE.Texture | null)?.dispose(); this.blobMat.dispose(); if (this.beam) { this.beam.geometry.dispose(); (this.beam.material as THREE.Material).dispose(); }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
