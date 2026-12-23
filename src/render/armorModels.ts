/** Окремі 3D-моделі броні (без бійця) — для значків у вікні екіпірування.
 *  Тулуб умовний: ширина ~0.62, висота ~0.72, глибина ~0.4; перед — до +z. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { camo } from './models';

const rb = (w: number, h: number, d: number, k = 0.22) => new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * k);
const std = (c: number, r = 0.8, m = 0, e?: number) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: e ?? 0x000000, emissiveIntensity: e ? 1.6 : 0 });
const cloth = (c: number) => { const m = std(c, 0.92); camo(m); return m; };

type Put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rot?: [number, number, number]) => THREE.Mesh;

/** Тканинна основа з плечовими ременями (є майже в усіх). */
function harness(put: Put, c: THREE.Material, web: THREE.Material, front = 0.19) {
  for (const sx of [-1, 1]) put(rb(0.12, 0.05, 0.4), web, sx * 0.16, 0.315, 0); // плечові ремені
  for (const sx of [-1, 1]) put(rb(0.06, 0.24, 0.3), web, sx * 0.29, 0.02, 0); // бічні стяжки
  void c; void front;
}
function molle(put: Put, web: THREE.Material, z: number, w = 0.42, y0 = -0.1, rows = 4) {
  for (let i = 0; i < rows; i++) put(new THREE.BoxGeometry(w, 0.016, 0.012), web, 0, y0 + i * 0.065, z);
}
function magPouches(put: Put, pouch: THREE.Material, flap: THREE.Material, tip: THREE.Material, z: number, y = -0.15, n = 3) {
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.14; put(rb(0.12, 0.2, 0.09), pouch, x, y, z); put(rb(0.13, 0.06, 0.1), flap, x, y + 0.09, z + 0.005); put(rb(0.08, 0.03, 0.06), tip, x, y + 0.13, z - 0.005); }
}

export function buildArmor(id: string): THREE.Group {
  const g = new THREE.Group();
  const put: Put = (geo, m, x, y, z, rot) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rot) o.rotation.set(...rot); g.add(o); return o; };
  const web = std(0x1e2218, 0.95), buckle = std(0x15171a, 0.5, 0.2), tip = std(0xb0a27a, 0.6);
  const olive = cloth(0x4a5538), pouch = cloth(0x343b28), flap = cloth(0x3e4630);
  const steel = std(0x6e7680, 0.4, 0.6), dark = std(0x2c3036, 0.6, 0.2);
  const plateBag = (m: THREE.Material, h = 0.5, d = 0.1, w = 0.5) => { put(rb(w, h, d, 0.3), m, 0, 0.06, 0.17); put(rb(w, h - 0.06, d, 0.3), m, 0, 0.06, -0.17); };

  switch (id) {
    case 'jacket': { // куртка: корпус, комір, рукави-обрубки, нагрудні кишені, блискавка
      const j = cloth(0x5a6a40);
      put(rb(0.6, 0.72, 0.36, 0.35), j, 0, 0, 0);
      put(rb(0.42, 0.1, 0.32, 0.4), cloth(0x4a5634), 0, 0.38, -0.01);
      for (const sx of [-1, 1]) put(new THREE.CylinderGeometry(0.12, 0.13, 0.26, 16), j, sx * 0.36, 0.22, 0, [0, 0, sx * 0.9]);
      for (const sx of [-1, 1]) { put(rb(0.16, 0.16, 0.04), cloth(0x4a5634), sx * 0.14, 0.12, 0.19); put(rb(0.17, 0.05, 0.05), cloth(0x3e4830), sx * 0.14, 0.2, 0.195); }
      put(new THREE.BoxGeometry(0.014, 0.66, 0.01), buckle, 0, 0, 0.185);
      put(rb(0.62, 0.06, 0.38), web, 0, -0.33, 0);
      break;
    }
    case 'vest': { // м'який бронежилет: передня й задня панелі, ремені, липучка під нашивку
      const v = std(0x3b3f45, 0.85);
      put(rb(0.5, 0.6, 0.08, 0.4), v, 0, 0.02, 0.17); put(rb(0.5, 0.56, 0.08, 0.4), v, 0, 0.02, -0.17);
      put(rb(0.32, 0.36, 0.03, 0.4), std(0x4a4f56, 0.8), 0, 0.06, 0.215);
      harness(put, v, web);
      put(rb(0.2, 0.06, 0.02), std(0x8a8f78, 0.9), 0, 0.2, 0.235);
      break;
    }
    case 'carrier': { // плитоноска: плити в чохлах, камербанд, магазинні підсумки, MOLLE, ручка евакуації
      plateBag(olive); harness(put, olive, web);
      put(rb(0.64, 0.2, 0.42, 0.3), olive, 0, -0.18, 0);
      molle(put, web, 0.225, 0.42, -0.02, 3);
      magPouches(put, pouch, flap, tip, 0.25, -0.12);
      put(rb(0.16, 0.12, 0.07), pouch, 0, 0.18, 0.24);
      put(new THREE.TorusGeometry(0.06, 0.015, 8, 16, Math.PI), web, 0, 0.33, -0.2);
      break;
    }
    case 'stealth': case 'ghillie': { // маскхалат: основа + клапті «листя»
      const base = cloth(id === 'stealth' ? 0x3d5a3a : 0x5a5a30);
      put(rb(0.6, 0.7, 0.36, 0.35), base, 0, 0, 0);
      put(rb(0.46, 0.14, 0.34, 0.4), base, 0, 0.38, -0.02);
      const cols = id === 'stealth' ? [0x3d5a3a, 0x2f4a2a, 0x55703a, 0x4a4a2a] : [0x6a8a3a, 0x8a7a3a, 0x35502a, 0x5a6a2a];
      const n = id === 'ghillie' ? 90 : 46;
      for (let i = 0; i < n; i++) {
        const u = ((i * 0.618) % 1), v = ((i * 0.381 + 0.17) % 1), side = i % 5 === 4; // більшість спереду, частина з боків
        const len = id === 'ghillie' ? 0.14 + (i % 4) * 0.05 : 0.09 + (i % 3) * 0.02, y = 0.3 - v * 0.62;
        const x = side ? (i % 2 ? 1 : -1) * 0.305 : (u - 0.5) * 0.54, z = side ? (u - 0.5) * 0.3 : 0.185;
        put(new THREE.BoxGeometry(side ? 0.012 : 0.035, len, side ? 0.035 : 0.012), std(cols[i % cols.length], 0.95), x, y - len / 3, z, [side ? 0 : 0.18, 0, 0.35 * Math.sin(i * 1.7)]);
      }
      break;
    }
    case 'plate': { // бронепластини: сталь у чохлі, наплічники, комір
      plateBag(dark, 0.54, 0.12); harness(put, dark, web);
      put(rb(0.4, 0.46, 0.04, 0.3), steel, 0, 0.08, 0.235);
      for (const sx of [-1, 1]) put(rb(0.2, 0.08, 0.3, 0.4), dark, sx * 0.32, 0.29, 0, [0, 0, sx * -0.4]);
      put(new THREE.TorusGeometry(0.17, 0.045, 10, 24, Math.PI), dark, 0, 0.36, 0.02, [-Math.PI / 2 + 0.25, 0, 0]);
      put(rb(0.62, 0.14, 0.4, 0.3), dark, 0, -0.24, 0);
      break;
    }
    case 'assault': { // штурмова: плитоноска + сталеві вставки, наплічники, паховий щиток
      const c = std(0x33373d, 0.75, 0.1);
      plateBag(c, 0.54, 0.12); harness(put, c, web);
      put(rb(0.42, 0.46, 0.04, 0.3), steel, 0, 0.08, 0.235);
      for (const sx of [-1, 1]) put(rb(0.22, 0.09, 0.32, 0.4), c, sx * 0.33, 0.28, 0, [0, 0, sx * -0.45]);
      put(rb(0.66, 0.2, 0.42, 0.3), c, 0, -0.2, 0);
      magPouches(put, std(0x23262a, 0.85), std(0x2c3036, 0.85), tip, 0.265, -0.2);
      put(rb(0.28, 0.2, 0.05, 0.3), c, 0, -0.42, 0.18, [0.15, 0, 0]);
      break;
    }
    case 'exo': { // екзоскелет: хребет, ребра, суглоби, світні лінії
      const frame = std(0x5a6068, 0.35, 0.7), joint = std(0x9aa4ae, 0.3, 0.8), glow = std(0x19d3ff, 0.3, 0, 0x19d3ff);
      put(rb(0.44, 0.5, 0.05, 0.3), std(0x2a2f36, 0.5, 0.4), 0, 0.06, 0.19);
      put(rb(0.08, 0.8, 0.08), frame, 0, 0, -0.2);
      for (const y of [0.24, 0.08, -0.08, -0.24]) put(new THREE.TorusGeometry(0.27, 0.018, 6, 28, Math.PI * 1.3), frame, 0, y, 0, [Math.PI / 2, 0, Math.PI * 0.85]);
      for (const sx of [-1, 1]) { put(new THREE.SphereGeometry(0.08, 16, 12), joint, sx * 0.34, 0.33, 0); put(rb(0.06, 0.5, 0.06), frame, sx * 0.22, -0.1, 0.2); }
      put(new THREE.BoxGeometry(0.012, 0.44, 0.01), glow, 0, 0.06, 0.22); put(new THREE.BoxGeometry(0.34, 0.012, 0.01), glow, 0, 0.14, 0.22);
      put(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), glow, 0, -0.06, 0.215, [Math.PI / 2, 0, 0]);
      break;
    }
    case 'heavy': case 'sapper': case 'riot': { // важкі: товсті плити, наплічники-купола, комір, пах
      const col = id === 'sapper' ? 0x6a4a2a : id === 'riot' ? 0x2b2e33 : 0x2f3338, c = std(col, 0.6, 0.25), c2 = std(id === 'sapper' ? 0x5a3e22 : 0x40454c, 0.55, 0.3);
      put(rb(0.6, 0.62, 0.42, 0.25), c, 0, 0.02, 0);
      put(rb(0.5, 0.5, 0.06, 0.3), c2, 0, 0.06, 0.22);
      for (const sx of [-1, 1]) { const p = put(new THREE.SphereGeometry(0.17, 20, 14), c2, sx * 0.34, 0.27, 0); p.scale.set(1, 0.55, 1.15); p.rotation.z = sx * -0.45; } // наплічники
      put(new THREE.CylinderGeometry(0.17, 0.22, id === 'sapper' ? 0.18 : 0.08, 24), c, 0, 0.35 + (id === 'sapper' ? 0.04 : 0), 0); // комір
      put(rb(0.3, 0.22, 0.08, 0.3), c2, 0, -0.38, 0.17, [0.15, 0, 0]);
      if (id === 'riot') for (let i = 0; i < 4; i++) put(rb(0.52, 0.06, 0.05, 0.4), c2, 0, -0.08 - i * 0.07, 0.25 + i * 0.004); // сегменти живота
      if (id === 'sapper') { put(rb(0.54, 0.08, 0.07), std(0xd8742a, 0.7), 0, -0.24, 0.255); put(rb(0.44, 0.3, 0.1, 0.3), c2, 0, 0.12, 0.27); }
      if (id === 'heavy') magPouches(put, std(0x23262a, 0.85), std(0x2c3036, 0.85), tip, 0.29, -0.16);
      break;
    }
    default: break;
  }
  return g;
}

/** Окремі 3D-моделі обвісу для значків. */
export function buildGear(id: string): THREE.Group {
  const g = new THREE.Group();
  const put: Put = (geo, m, x, y, z, rot) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rot) o.rotation.set(...rot); g.add(o); return o; };
  const web = std(0x1e2218, 0.95), buckle = std(0x15171a, 0.5, 0.2), metal = std(0x9aa4ae, 0.35, 0.7), black = std(0x1d2024, 0.6, 0.2);
  const pouch = cloth(0x3a4430), flap = cloth(0x46503a), red = std(0xc42a2a, 0.7);
  const cyl = (r: number, h: number, n = 20) => new THREE.CylinderGeometry(r, r, h, n);
  switch (id) {
    case 'kneepads': for (const sx of [-1, 1]) { // пара: тверда чашка, м'яка основа, ремінці
      put(rb(0.16, 0.24, 0.08, 0.4), web, sx * 0.13, 0, 0);
      const cup = put(new THREE.SphereGeometry(0.1, 20, 14), black, sx * 0.13, 0.01, 0.04); cup.scale.set(0.9, 1.1, 0.55);
      for (const y of [-0.08, 0.08]) put(rb(0.2, 0.025, 0.1), buckle, sx * 0.13, y, -0.01);
    } break;
    case 'pouches': for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.15; // три магазинні підсумки на смузі
      put(rb(0.13, 0.22, 0.1), pouch, x, 0, 0); put(rb(0.14, 0.07, 0.11), flap, x, 0.1, 0.005); put(rb(0.08, 0.03, 0.07), std(0xb0a27a, 0.6), x, 0.145, -0.01);
      put(rb(0.04, 0.03, 0.02), black, x, 0.08, 0.06);
    } put(rb(0.5, 0.04, 0.03), web, 0, -0.05, -0.06); break;
    case 'backpack': { const c = cloth(0x4a5538), c2 = cloth(0x3e4630); // рюкзак 3/4 спереду: корпус, клапан, кишені, стяжки, каремат
      put(rb(0.4, 0.5, 0.26, 0.3), c, 0, 0, 0); put(rb(0.38, 0.14, 0.28, 0.35), c2, 0, 0.22, 0.01);
      put(rb(0.28, 0.2, 0.08, 0.35), c2, 0, -0.08, 0.16); for (const sx of [-1, 1]) put(rb(0.08, 0.26, 0.16, 0.35), c2, sx * 0.23, -0.06, 0);
      for (const y of [0.05, -0.15]) put(new THREE.BoxGeometry(0.42, 0.02, 0.28), web, 0, y, 0);
      put(cyl(0.07, 0.42), std(0x5a6a7a, 0.5), 0, 0.33, 0, [0, 0, Math.PI / 2]); break; }
    case 'grenrig': { put(rb(0.5, 0.06, 0.06), web, 0, -0.1, -0.02); // пояс із чотирма гранатами
      for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.12, gm = std(0x2f4a23, 0.55);
        const b2 = put(new THREE.SphereGeometry(0.05, 16, 12), gm, x, 0, 0.02); b2.scale.y = 1.25;
        put(cyl(0.02, 0.04, 10), metal, x, 0.07, 0.02); put(new THREE.TorusGeometry(0.018, 0.005, 6, 12), metal, x + 0.025, 0.085, 0.02);
        put(new THREE.BoxGeometry(0.015, 0.07, 0.012), metal, x + 0.02, 0.04, 0.05); } break; }
    case 'smokerig': for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.11; // три димові шашки з кольоровими кришками
      put(cyl(0.045, 0.26), std(0xcfd3d6, 0.5, 0.3), x, 0, 0); put(cyl(0.047, 0.05), std(i === 2 ? 0xe03a3a : i === 1 ? 0xe0c03a : 0x8a929a, 0.6), x, 0.15, 0);
      put(new THREE.TorusGeometry(0.014, 0.004, 6, 12), metal, x, 0.185, 0); put(new THREE.BoxGeometry(0.06, 0.12, 0.012), std(0x3a3d42, 0.8), x, -0.02, 0.047);
    } put(rb(0.36, 0.05, 0.04), web, 0, -0.06, -0.05); break;
    case 'ifak': { put(rb(0.3, 0.22, 0.12, 0.35), cloth(0x3a4430), 0, 0, 0); // аптечка: сумка з хрестом і застібкою
      put(rb(0.3, 0.06, 0.13, 0.4), cloth(0x46503a), 0, 0.09, 0.002);
      put(new THREE.BoxGeometry(0.12, 0.035, 0.01), red, 0, -0.02, 0.062); put(new THREE.BoxGeometry(0.035, 0.12, 0.01), red, 0, -0.02, 0.062);
      put(rb(0.06, 0.04, 0.02), black, 0, 0.085, 0.07); break; }
    case 'tourniquet': { const band = std(0x2a2e32, 0.85); // турнікет: петля стрічки, червоний закрут, фіксатор
      const loop = put(new THREE.TorusGeometry(0.13, 0.03, 10, 32), band, 0, 0, 0); loop.scale.set(1, 0.7, 1.6);
      put(cyl(0.012, 0.24, 10), red, 0, 0.1, 0.06, [0, 0, Math.PI / 2]); put(rb(0.1, 0.05, 0.04), red, 0, 0.09, 0.03);
      put(rb(0.08, 0.04, 0.03), black, 0.1, 0.06, 0.04, [0, 0, 0.4]); break; }
    case 'gloves': for (const sx of [-1, 1]) { const gm = std(0x1b1d1a, 0.85), pad = std(0x3a3d42, 0.7); // пара рукавичок: долоня, пальці, захист кісточок
      const gx = sx * 0.12, rz = sx * -0.15;
      put(rb(0.14, 0.15, 0.05, 0.4), gm, gx, 0, 0, [0, 0, rz]);
      for (let f = 0; f < 4; f++) put(rb(0.03, 0.09, 0.035, 0.45), gm, gx + (f - 1.5) * 0.034 + sx * 0.012, 0.11, 0, [0, 0, rz]);
      put(rb(0.03, 0.08, 0.035, 0.45), gm, gx - sx * 0.085, 0.02, 0.01, [0, 0, sx * 0.9]);
      put(rb(0.13, 0.035, 0.02, 0.4), pad, gx, 0.055, 0.03, [0, 0, rz]); put(rb(0.15, 0.05, 0.055, 0.3), std(0x2f3338, 0.8), gx + sx * 0.01, -0.09, 0, [0, 0, rz]);
    } break;
    case 'goggles': { const lens = new THREE.MeshStandardMaterial({ color: 0x4a9ad0, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.75 });
      for (const sx of [-1, 1]) { const f = put(rb(0.14, 0.1, 0.05, 0.45), black, sx * 0.08, 0, 0); f.rotation.y = sx * -0.2; const l = put(rb(0.12, 0.08, 0.02, 0.45), lens, sx * 0.08, 0, 0.022); l.rotation.y = sx * -0.2; }
      put(new THREE.BoxGeometry(0.03, 0.03, 0.03), black, 0, 0.01, 0.01);
      const strap = put(new THREE.TorusGeometry(0.19, 0.012, 6, 32, Math.PI), web, 0, 0, -0.03, [-Math.PI / 2, 0, 0]); strap.scale.set(1.05, 1, 1); break; }
    case 'laser': { put(rb(0.28, 0.08, 0.1, 0.3), std(0x2a2e32, 0.5, 0.3), 0, 0, 0); // ЛЦВ: корпус, лінза, кнопки, кріплення на планку
      put(cyl(0.03, 0.03), std(0xff3b3b, 0.2, 0, 0xff3b3b), 0.15, 0.01, 0, [0, 0, Math.PI / 2]);
      put(new THREE.BoxGeometry(0.14, 0.008, 0.008), std(0xff3b3b, 0.2, 0, 0xff3b3b), 0.23, 0.01, 0);
      for (const x of [-0.06, 0.0]) put(rb(0.035, 0.02, 0.035), std(0x5a6068, 0.5), x, 0.05, 0);
      put(rb(0.18, 0.04, 0.06), black, -0.02, -0.06, 0); break; }
    case 'headset': { const ear = std(0x33373d, 0.6, 0.2); // гарнітура: дужка, амбушури, мікрофон
      put(new THREE.TorusGeometry(0.16, 0.022, 8, 32, Math.PI), black, 0, 0.02, 0);
      for (const sx of [-1, 1]) { put(cyl(0.065, 0.06), ear, sx * 0.16, -0.02, 0, [0, 0, Math.PI / 2]); put(cyl(0.055, 0.02), std(0x1b1d1a, 0.9), sx * 0.125, -0.02, 0, [0, 0, Math.PI / 2]); }
      const p0 = new THREE.Vector3(0.18, -0.05, 0.02), p1 = new THREE.Vector3(0.07, -0.16, 0.15), dir = p1.clone().sub(p0); // мікрофон від правої чашки до рота
      const boom = put(cyl(0.009, dir.length(), 8), black, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2); boom.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      put(new THREE.SphereGeometry(0.022, 10, 8), std(0x5a6068, 0.6), p1.x, p1.y, p1.z); break; }
    case 'flask': { put(rb(0.14, 0.24, 0.1, 0.45), std(0x5a6a3a, 0.6), 0, 0, 0); put(cyl(0.03, 0.05), black, 0, 0.14, 0); // фляга в чохлі + пайок
      put(rb(0.15, 0.12, 0.11, 0.4), cloth(0x3a4430), 0, -0.05, 0.002);
      put(rb(0.16, 0.1, 0.05, 0.3), std(0xa88f5a, 0.85), 0.17, -0.07, 0.03, [0, -0.3, 0.1]); break; }
    case 'sling': { // ремінь: стрічка дугою, пряжка-регулятор, швидкознімна антабка
      for (let i = 0; i < 14; i++) { const a = -0.9 + i * 0.14; put(new THREE.BoxGeometry(0.06, 0.05, 0.012), web, Math.sin(a) * 0.22, Math.cos(a) * 0.22 - 0.1, 0, [0, 0, -a]); }
      put(rb(0.06, 0.05, 0.03), metal, 0.05, 0.12, 0.01); put(cyl(0.022, 0.03, 14), metal, -0.17, -0.08, 0, [Math.PI / 2, 0, 0]); put(new THREE.TorusGeometry(0.025, 0.008, 6, 14), metal, -0.17, -0.12, 0); break; }
    default: break;
  }
  return g;
}
