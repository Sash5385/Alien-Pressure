// Процедурные модели природы и ящиков для огромных карт (инстансинг): сухие деревья, ящики, контейнеры, трава, цветы.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const hash = (a: number, b: number) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** Цвет вершин: фиксированный или градиент по высоте (низ → верх). */
const paint = (g: THREE.BufferGeometry, lo: number, hi = lo, y0 = 0, y1 = 1) => {
  const a = new THREE.Color(lo), b = new THREE.Color(hi), p = g.attributes.position, out: number[] = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0 || 1))); c.copy(a).lerp(b, t); out.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
  return g;
};
const ensureUv = (g: THREE.BufferGeometry) => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };
const fin = (parts: THREE.BufferGeometry[]) => { const ps = parts.map(g => { const n = g.index ? g.toNonIndexed() : g; ensureUv(n); if (n.attributes.normal === undefined) n.computeVertexNormals(); return n; }); return mergeGeometries(ps)!; };

/** Сухое дерево: голый ствол и ветви. */
export function deadGeo() {
  const parts = [paint(new THREE.CylinderGeometry(0.04, 0.1, 1.7, 5).translate(0, 0.85, 0), 0x5e5446, 0x7a6e5e, 0, 1.7)];
  ([[0.9, 0.5, 0.0], [1.2, -0.55, 0.9], [1.45, 0.35, 2.2], [0.7, -0.6, 3.6]] as [number, number, number][]).forEach(([y, tilt, yaw]) => {
    const b = new THREE.CylinderGeometry(0.012, 0.035, 0.7, 4).translate(0, 0.35, 0).rotateZ(tilt * 1.6).rotateY(yaw).translate(0, y, 0);
    parts.push(paint(b, 0x6a5e4e, 0x7a6e5e, y, y + 0.6));
  });
  return fin(parts);
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
/** Деревянный ящик: каркас из досок, угловые стойки, перекладины. */
export function crateGeo() {
  const parts = [box(0.82, 0.72, 0.82, 0, 0.4, 0, 0xb98a52)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.1, 0.8, 0.1, sx * 0.4, 0.4, sz * 0.4, 0x7a5430));
  parts.push(box(0.9, 0.07, 0.9, 0, 0.78, 0, 0x8a6238), box(0.9, 0.07, 0.9, 0, 0.04, 0, 0x8a6238));
  for (const s of [-1, 1]) { parts.push(box(0.84, 0.08, 0.03, 0, 0.4, s * 0.42, 0x946a3e), box(0.03, 0.08, 0.84, s * 0.42, 0.4, 0, 0x946a3e)); }
  return fin(parts);
}
/** Контейнер: рифлёные стенки, угловые стойки, дверные штанги. Цвет — через instanceColor. */
export function containerGeo() {
  const W = 0.94, H = 1.4, parts = [box(W - 0.06, H - 0.08, W - 0.06, 0, H / 2, 0, 0xe0e0e0)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.08, H, 0.08, sx * (W / 2 - 0.02), H / 2, sz * (W / 2 - 0.02), 0xa0a0a0));
  parts.push(box(W, 0.06, W, 0, H - 0.01, 0, 0xb8b8b8), box(W, 0.06, W, 0, 0.03, 0, 0x909090));
  for (let i = 0; i < 7; i++) { const t = -0.38 + i * 0.127; for (const s of [-1, 1]) { parts.push(box(0.045, H - 0.16, 0.025, t, H / 2, s * (W / 2 - 0.015), 0xc8c8c8)); parts.push(box(0.025, H - 0.16, 0.045, s * (W / 2 - 0.015), H / 2, t, 0xc8c8c8)); } }
  for (const x of [-0.1, 0.1]) parts.push(box(0.03, H - 0.25, 0.03, x, H / 2, W / 2 + 0.01, 0x6a6a6a));
  return fin(parts);
}
/** Пучок травы: пять тонких вигнутих стебел разной высоты, тёмный низ и светлые кончики; нормали скруглены поперёк стебля. */
export function grassClumpGeo(lite = false) {
  const blades: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 5; b++) {
    const ang = b * 1.9 + hash(b, 2) * 0.8, h = 0.24 + hash(b, 4) * 0.26, w = 0.017 + hash(b, 6) * 0.007, pos: number[] = [], nor: number[] = [], idx: number[] = [];
    const bend = (0.05 + hash(b, 8) * 0.1);
    for (const t of lite ? [0, 0.5] : [0, 0.38, 0.72]) { const ww = w * (1 - 0.55 * t * t), z = bend * t * t, sl = 2 * bend * t / h; for (const sd of [-1, 1]) { pos.push(sd * ww, h * t, z); const nx = sd * 0.45, nz = 1, ny = -sl; const L = Math.hypot(nx, ny, nz); nor.push(nx / L, ny / L, nz / L); } }
    pos.push(0, h, bend); { const L = Math.hypot(0, 2 * bend / h, 1); nor.push(0, -2 * bend / h / L, 1 / L); }
    idx.push(...(lite ? [0, 1, 2, 1, 3, 2, 2, 3, 4] : [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6])); // lite — на величезних картах, 3 трикутники на стебло
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    g.rotateY(ang).translate(Math.cos(ang) * 0.05, 0, Math.sin(ang) * 0.05);
    blades.push(paint(g, 0x243c14, 0x9ac05a, 0, h));
  }
  return fin(blades);
}
export function flowerGeo() { return fin([paint(new THREE.IcosahedronGeometry(0.04, 0).translate(0, 0.24, 0), 0xffffff), paint(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 3).translate(0, 0.11, 0), 0x4a7a2c)]); }
