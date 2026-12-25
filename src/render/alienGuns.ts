import * as THREE from 'three';

/** Зброя прибульців: власні процедурні моделі (не з пакета) — масивний бірюзовий корпус, помаранчеві деталі,
 *  хромована рукоятка, барабан з енергокомірками, розтруб на дулі. Ствол уздовж +X, центр корпусу в початку.
 *  Хват (де руки) береться від схожого корпусу з пакета — тому розміри підганяються під нього. */
export const ALIEN_LOOK: Record<string, { proxy: string; glow: number; L: number; H: number }> = {
  blaster: { proxy: 'Pistol_5', glow: 0x6cf0ff, L: 1.3, H: 0.62 },
  pulse: { proxy: 'Bullpup_3', glow: 0x5ff6d8, L: 4.6, H: 1.1 },
  laser: { proxy: 'SniperRifle_5', glow: 0xff4f6e, L: 7, H: 1.05 },
  plasma: { proxy: 'AssaultRifle2_2', glow: 0xb07bff, L: 5.4, H: 1.3 },
};

const std = (color: number, rough = 0.45, metal = 0.1) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const cache = new Map<string, THREE.Group>();

export function alienGun(id: string, size?: number[]): THREE.Group | null {
  const lk = ALIEN_LOOK[id]; if (!lk) return null;
  const have = cache.get(id); if (have) { const c = have.clone(true); c.userData = { ...have.userData }; return c; }
  const L = size?.[0] ?? lk.L, g = new THREE.Group();
  const teal = std(0x2fc2ae), tealD = std(0x1b7d72, 0.5), orange = std(0xff7a1a, 0.4), chrome = std(0xdfe5ec, 0.22, 0.45);
  const glow = new THREE.MeshBasicMaterial({ color: lk.glow });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x * L, y * L, z * L); o.rotation.z = rz; o.castShadow = true; g.add(o); return o; };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w * L, h * L, d * L);
  const cylX = (r1: number, r2: number, len: number, seg = 14) => new THREE.CylinderGeometry(r1 * L, r2 * L, len * L, seg).rotateZ(-Math.PI / 2); // уздовж +X: r1 — спереду
  const cylZ = (r: number, len: number, seg = 20) => new THREE.CylinderGeometry(r * L, r * L, len * L, seg).rotateX(Math.PI / 2);
  const capX = (r: number, len: number) => new THREE.CapsuleGeometry(r * L, len * L, 4, 12).rotateZ(Math.PI / 2);
  const muzzle = (x: number, y: number, r: number) => { // помаранчевий розтруб із ребрами і світлом усередині
    add(cylX(r * 1.5, r, r * 1.6), orange, x, y);
    for (let i = 0; i < 4; i++) { const f = add(box(r * 1.4, r * 0.25, r * 0.25), orange, x - r * 0.2, y); f.rotation.x = i * Math.PI / 4; f.position.y += Math.cos(i * Math.PI / 2) * r * 1.1 * L; f.position.z += Math.sin(i * Math.PI / 2) * r * 1.1 * L; }
    add(new THREE.SphereGeometry(r * 0.75 * L, 10, 8), glow, x + r * 0.6, y);
  };
  const ridges = (x0: number, x1: number, y: number, n: number) => { for (let i = 0; i < n; i++) add(box(0.012, 0.02, 0.05), orange, x0 + (x1 - x0) * i / (n - 1), y); };
  const drum = (x: number, y: number, r: number, t: number) => { // барабан: бірюзовий обід, помаранчеве ядро, світні комірки по колу
    add(cylZ(r, t), teal, x, y); add(cylZ(r * 0.55, t * 1.25), orange, x, y); add(cylZ(r * 0.25, t * 1.4), chrome, x, y);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; add(cylZ(r * 0.11, t * 1.12, 8), glow, x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78); }
  };
  if (id === 'blaster') { // короткий масивний пістолет з енергокоміркою збоку
    add(capX(0.13, 0.46), teal, 0.02, 0.04); add(box(0.56, 0.06, 0.16), tealD, 0.02, 0.17); ridges(-0.18, 0.2, 0.205, 6);
    add(box(0.13, 0.36, 0.11), chrome, -0.3, -0.18, 0, -0.32); add(box(0.15, 0.06, 0.12), tealD, -0.26, -0.02);
    add(cylX(0.06, 0.06, 0.22), glow, -0.02, 0.04, 0.11); muzzle(0.4, 0.04, 0.08);
  } else if (id === 'pulse') { // компактна гвинтівка з барабаном попереду рукоятки
    add(capX(0.105, 0.56), teal, 0.02, 0.03); add(box(0.62, 0.05, 0.13), tealD, 0, 0.14); ridges(-0.25, 0.25, 0.175, 9);
    add(box(0.32, 0.22, 0.13), teal, -0.38, -0.03); add(box(0.1, 0.15, 0.135), chrome, -0.42, -0.03);
    add(box(0.08, 0.22, 0.07), chrome, -0.15, -0.14, 0, -0.3); drum(0.08, -0.1, 0.18, 0.11);
    add(box(0.07, 0.03, 0.06), orange, 0.26, 0.1); muzzle(0.45, 0.03, 0.065);
  } else if (id === 'laser') { // довга тонка: хромований ствол із кільцями, помаранчевий приціл
    add(capX(0.075, 0.4), teal, -0.08, 0.02); add(box(0.24, 0.15, 0.09), teal, -0.4, -0.01); add(box(0.08, 0.08, 0.075), chrome, -0.46, -0.01);
    add(cylX(0.022, 0.022, 0.5), chrome, 0.28, 0.02); for (let i = 0; i < 4; i++) add(cylX(0.034, 0.034, 0.02), glow, 0.12 + i * 0.09, 0.02);
    add(cylX(0.04, 0.04, 0.22), orange, -0.05, 0.135); add(box(0.05, 0.06, 0.04), tealD, -0.05, 0.095);
    add(box(0.05, 0.15, 0.05), chrome, -0.27, -0.1, 0, -0.3); muzzle(0.5, 0.02, 0.03);
  } else { // плазмовий кулемет: великий барабан, подвійний ствол, вертикальна рукоятка
    add(capX(0.12, 0.52), teal, 0, 0.04); add(box(0.6, 0.06, 0.16), tealD, 0, 0.17); ridges(-0.22, 0.25, 0.21, 9);
    add(box(0.3, 0.24, 0.14), teal, -0.4, 0); add(box(0.12, 0.16, 0.145), chrome, -0.44, 0);
    add(box(0.08, 0.24, 0.07), chrome, -0.19, -0.14, 0, -0.3); add(box(0.05, 0.18, 0.05), chrome, 0.16, -0.08);
    drum(-0.02, -0.08, 0.23, 0.15);
    add(cylX(0.03, 0.03, 0.26), chrome, 0.38, 0.07); add(cylX(0.03, 0.03, 0.26), chrome, 0.38, 0.0); muzzle(0.52, 0.035, 0.07);
  }
  const bb = new THREE.Box3().setFromObject(g);
  g.userData.size = [L, (size?.[1] ?? bb.max.y - bb.min.y), bb.max.z - bb.min.z]; g.userData.body = lk.proxy; g.userData.glow = lk.glow; g.userData.alien = true;
  cache.set(id, g);
  const c = g.clone(true); c.userData = { ...g.userData }; return c;
}

/** Чим озброєний прибулець (і що з нього випадає): за видом, а без виду — за вузлом зброї в моделі. */
export const alienGunOf = (kind?: string, node?: string): string =>
  kind === 'sniper' ? 'laser' : kind === 'heavy' ? 'plasma' : kind === 'commander' || kind === 'psi' ? 'blaster' : kind ? 'pulse'
  : node === 'Sniper_2' ? 'laser' : /Revolver/.test(node ?? '') ? 'blaster' : 'pulse';
