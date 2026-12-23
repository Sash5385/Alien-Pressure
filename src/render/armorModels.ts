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
