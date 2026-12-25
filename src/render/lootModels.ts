import * as THREE from 'three';

/** Моделі трофеїв на землі: магазини, гранати, димові шашки, аптечка, матеріали, спорядження + значок над ними. */
const M = (color: number, rough = 0.7, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const mats = {
  steel: M(0x2a2d31, 0.45, 0.6), brass: M(0xc9a043, 0.35, 0.8), olive: M(0x4f5a34, 0.8), dark: M(0x1c1e20, 0.6, 0.4),
  white: M(0xf0f0ea, 0.7), red: new THREE.MeshBasicMaterial({ color: 0xe03a3a }), wood: M(0x6b4a2c, 0.9), rope: M(0x8f7f5e, 0.95),
  pouch: M(0x5d6440, 0.9), strap: M(0x2e3324, 0.9), tag: new THREE.MeshBasicMaterial({ color: 0x7ee0ff }),
};
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const G = {
  mag: box(0.08, 0.2, 0.045), magTop: box(0.05, 0.02, 0.03), gBody: new THREE.SphereGeometry(0.055, 10, 8), gTop: new THREE.CylinderGeometry(0.02, 0.025, 0.04, 8),
  spoon: box(0.015, 0.07, 0.008), ring: new THREE.TorusGeometry(0.022, 0.005, 6, 12), can: new THREE.CylinderGeometry(0.045, 0.045, 0.16, 12), band: new THREE.CylinderGeometry(0.047, 0.047, 0.05, 12),
  cap: new THREE.CylinderGeometry(0.03, 0.04, 0.03, 10), kit: box(0.32, 0.16, 0.22), crossA: box(0.18, 0.02, 0.05), crossB: box(0.05, 0.02, 0.16),
  plank: box(0.42, 0.04, 0.1), tie: box(0.02, 0.1, 0.12), pouch: box(0.26, 0.18, 0.12), flap: box(0.27, 0.05, 0.13), tagB: box(0.07, 0.04, 0.005),
};
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };

/** Значок над трофеєм: білий кружок із символом (текстура одна на вид). */
const badges = new Map<string, THREE.SpriteMaterial>();
function badge(key: string, sym: string, col: string) {
  let m = badges.get(key);
  if (!m) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = '#16213a'; g.stroke();
    g.fillStyle = col; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sym, 32, 35);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    badges.set(key, m = new THREE.SpriteMaterial({ map: t, depthWrite: false }));
  }
  const s = new THREE.Sprite(m); s.scale.setScalar(0.26); s.position.y = 0.55; s.userData.badge = true; return s;
}

export function lootModel(kind: string, n: number, smokeColor?: number): THREE.Group {
  const g = new THREE.Group(), k = Math.max(1, Math.min(3, n));
  if (kind === 'mag') { // магазини лежать на боці, з патроном зверху
    for (let i = 0; i < k; i++) { const m = new THREE.Group(); m.add(mesh(G.mag, mats.steel), mesh(G.magTop, mats.brass, 0, 0.105, 0)); m.rotation.set(Math.PI / 2, 0, 0.15 + i * 0.5); m.position.set(i * 0.1 - 0.1, 0.03, i * 0.03); g.add(m); }
    g.add(badge('mag', '▮', '#d9a400'));
  } else if (kind === 'gren') { // осколкові: оливкові яйця з запалом, чекою й кільцем
    for (let i = 0; i < k; i++) { const q = new THREE.Group(); q.add(mesh(G.gBody, mats.olive), mesh(G.gTop, mats.dark, 0, 0.06, 0), mesh(G.spoon, mats.dark, 0.03, 0.03, 0), mesh(G.ring, mats.steel, -0.025, 0.075, 0)); q.scale.y = 1.2; q.rotation.z = 1.2 + i * 0.4; q.position.set(i * 0.12 - 0.12, 0.05, (i % 2) * 0.06); g.add(q); }
    g.add(badge('gren', '✹', '#3e8a2e'));
  } else if (kind === 'smoke') { // димова шашка: банка з кольоровою смугою
    const band = new THREE.MeshStandardMaterial({ color: smokeColor ?? 0xcccccc, roughness: 0.6 });
    const q = new THREE.Group(); q.add(mesh(G.can, mats.olive), mesh(G.band, band, 0, 0.02, 0), mesh(G.cap, mats.dark, 0, 0.095, 0)); q.rotation.z = Math.PI / 2; q.position.y = 0.045; g.add(q);
    const hex = '#' + (smokeColor ?? 0xcccccc).toString(16).padStart(6, '0'); g.add(badge('smoke' + hex, '☁', hex === '#ffffff' || hex === '#cccccc' ? '#7a8496' : hex));
  } else if (kind === 'kit') {
    g.add(mesh(G.kit, mats.white, 0, 0.08, 0), mesh(G.crossA, mats.red, 0, 0.165, 0), mesh(G.crossB, mats.red, 0, 0.165, 0));
    g.add(badge('kit', '✚', '#e03a3a'));
  } else if (kind === 'mat') { // матеріали: зв'язка дощок
    for (let i = 0; i < 3; i++) g.add(mesh(G.plank, mats.wood, 0, 0.02 + i * 0.042, (i - 1) * 0.02));
    g.add(mesh(G.tie, mats.rope, -0.12, 0.07, 0), mesh(G.tie, mats.rope, 0.12, 0.07, 0));
    g.add(badge('mat', '▤', '#9a6a3c'));
  } else { // спорядження: підсумок із клапаном і биркою
    g.add(mesh(G.pouch, mats.pouch, 0, 0.09, 0), mesh(G.flap, mats.strap, 0, 0.17, 0.005), mesh(G.tagB, mats.tag, 0, 0.11, 0.063));
    g.add(badge('gear', '✦', '#1d9bd1'));
  }
  return g;
}
