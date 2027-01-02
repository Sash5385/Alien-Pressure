// Рослини й каміння: крони зі справжніх листків (без текстур і прозорості), кущі, колоте каміння. Геометрія спільна — малюється інстансами.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const rand = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
type P3 = [number, number, number];
class Build {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, ca: THREE.Color, cb = ca, cc = ca) {
    for (const v of [a, b, c]) this.pos.push(v.x, v.y, v.z);
    for (let i = 0; i < 3; i++) this.nor.push(n.x, n.y, n.z);
    for (const k of [ca, cb, cc]) this.col.push(k.r, k.g, k.b);
  }
  /** Готова геометрія одним кольором (стовбур, серцевина крони). */
  add(g: THREE.BufferGeometry, lo: number, hi: number, y0: number, y1: number) {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal, a = new THREE.Color(lo), b = new THREE.Color(hi), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); c.copy(a).lerp(b, Math.max(0, Math.min(1, (p.getY(i) - y0) / (y1 - y0)))); this.col.push(c.r, c.g, c.b); }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3 * 2), 2)); g.userData.plant = true;
    return g;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
/** М'якші нормалі неіндексованої геометрії: усереднення по вершинах у тій самій точці, t — частка згладжування (0 — гранчасто, 1 — кругло). */
export function smoothNormals(g: THREE.BufferGeometry, t: number) {
  const p = g.attributes.position, n = g.attributes.normal, acc = new Map<string, THREE.Vector3>(), key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); let a = acc.get(k); if (!a) acc.set(k, a = new THREE.Vector3()); a.x += n.getX(i); a.y += n.getY(i); a.z += n.getZ(i); }
  const v = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { f.fromBufferAttribute(n, i); v.copy(acc.get(key(i))!).normalize(); f.lerp(v, t).normalize(); n.setXYZ(i, f.x, f.y, f.z); }
  n.needsUpdate = true; return g;
}

/** Крона: темна серцевина й листки-ромби по поверхні «хмарок». Нормалі сферичні — світло лягає м'яко, як на об'єм. */
function crown(b: Build, blobs: [...P3, number][], leaves: number, size: number, pal: [number, number, number], seed: number, round = false) {
  const rnd = rand(seed), y0 = Math.min(...blobs.map(q => q[1] - q[3])), y1 = Math.max(...blobs.map(q => q[1] + q[3]));
  const [cd, cm, cl] = pal.map(x => new THREE.Color(x)), mid = new THREE.Vector3(0, (y0 * 0.65 + y1 * 0.35), 0), area = blobs.reduce((s, q) => s + q[3] ** 2, 0);
  const n = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3(), s = new THREE.Vector3(), f = new THREE.Vector3(), sn = new THREE.Vector3();
  for (const [x, y, z, r] of blobs) {
    b.add(new THREE.IcosahedronGeometry(r * 0.84, 1).scale(1, 0.88, 1).translate(x, y, z), new THREE.Color(pal[0]).multiplyScalar(0.55).getHex(), new THREE.Color(pal[1]).multiplyScalar(0.7).getHex(), y0, y1);
    const k = Math.round(leaves * r * r / area);
    for (let i = 0; i < k; i++) {
      const h = 1 - 2 * (i + 0.5) / k, a = i * 2.39996 + rnd() * 0.9; if (h < -0.75) continue;
      const q = Math.sqrt(1 - h * h); n.set(Math.cos(a) * q, h, Math.sin(a) * q);
      c.copy(n).multiplyScalar(r * (0.86 + rnd() * 0.2)); c.y *= 0.88; c.x += x; c.y += y; c.z += z;
      if (blobs.some(o => o[3] !== r && (c.x - o[0]) ** 2 + ((c.y - o[1]) / 0.88) ** 2 + (c.z - o[2]) ** 2 < (o[3] * 0.8) ** 2)) continue; // листок усередині сусідньої хмарки
      f.set(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5).multiplyScalar(0.95).add(n).normalize(); // площина листка трохи врозтіч
      t.set(rnd() - 0.5, -0.35 - rnd() * 0.5, rnd() - 0.5).add(n).addScaledVector(f, -t.dot(f)).normalize(); s.crossVectors(f, t).normalize(); t.crossVectors(s, f);
      const L = size * (0.75 + rnd() * 0.6), w = L * 0.3;
      sn.copy(c).sub(mid).normalize().lerp(n, 0.45).normalize();
      const v = Math.max(0, Math.min(1, (c.y - y0) / (y1 - y0) + (rnd() - 0.5) * 0.45)), col = v < 0.5 ? cd.clone().lerp(cm, v * 2) : cm.clone().lerp(cl, v * 2 - 1); col.multiplyScalar(0.86 + rnd() * 0.28);
      const p0 = c.clone().addScaledVector(t, -L * 0.5), p2 = c.clone().addScaledVector(t, L * 0.5), p1 = c.clone().addScaledVector(s, w).addScaledVector(f, L * 0.08), p3 = c.clone().addScaledVector(s, -w).addScaledVector(f, L * 0.08), dk = col.clone().multiplyScalar(0.72);
      if (!round) { b.tri(p0, p2, p1, sn, dk, col, col); b.tri(p0, p3, p2, sn, dk, col, col); continue; }
      // овальний листок (кущі): 6 точок, краї трохи вигнуті вниз — м'якша, пухка форма
      const qp = (u: number, side: number) => c.clone().addScaledVector(t, L * u).addScaledVector(s, w * side * 1.15).addScaledVector(f, -Math.abs(side) * L * 0.06);
      const l1 = qp(-0.22, 1), l2 = qp(0.18, 0.85), r1 = qp(-0.22, -1), r2 = qp(0.18, -0.85), mc = col.clone().multiplyScalar(0.9);
      b.tri(p0, l1, r1, sn, dk, mc, mc); b.tri(l1, l2, r1, sn, mc, col, mc); b.tri(r1, l2, r2, sn, mc, col, col); b.tri(l2, p2, r2, sn, col, col, col);
    }
  }
}
const limb = (from: P3, to: P3, r0: number, r1: number, seg = 8) => {
  const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a), len = d.length();
  return new THREE.CylinderGeometry(r1, r0, len, seg, 1, true).translate(0, len / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate(...from);
};

/** 0 — дуб, 1 — береза, 2 — сосна. dens — густота листя (слабкі телефони й огромні карти — менше). Висота ~2,2, ширина до 1,3. */
export function treeGeo(kind: 0 | 1 | 2, dens = 1): THREE.BufferGeometry {
  const b = new Build(), big = 1 / Math.sqrt(dens); // менше листків — вони більші, щоб крона не рідшала
  if (kind === 0) {
    b.add(limb([0, -0.05, 0], [0.03, 0.75, 0.02], 0.13, 0.085, 12), 0x3a2a1c, 0x6a4e34, 0, 0.9);
    for (const [x, y, z] of [[0.34, 1.2, 0.1], [-0.32, 1.25, -0.08], [0.04, 1.4, -0.3], [0.02, 1.5, 0.12]] as P3[]) b.add(limb([0.03, 0.68, 0.02], [x, y, z], 0.06, 0.025, 6), 0x4e3a26, 0x6a4e34, 0.6, 1.4);
    crown(b, [[0.02, 1.62, 0, 0.46], [0.36, 1.32, 0.12, 0.35], [-0.35, 1.36, -0.08, 0.36], [0.05, 1.3, -0.37, 0.33], [-0.05, 1.28, 0.37, 0.33]], 560 * dens, 0.155 * big, [0x22401a, 0x40702a, 0x6a9a3e], 11, true);
  } else if (kind === 1) {
    b.add(limb([0, -0.05, 0], [0.05, 1.5, 0.02], 0.075, 0.035, 10), 0xb8b2a4, 0xe4dfd2, 0, 1.2);
    for (const [y, a] of [[0.25, 0.4], [0.45, 2.6], [0.62, 4.6], [0.82, 1.5], [0.98, 3.6]]) b.add(new THREE.BoxGeometry(0.07, 0.025, 0.03).translate(0, 0, 0.055).rotateY(a).translate(0.02, y, 0), 0x2e2a26, 0x2e2a26, 0, 1); // темні риски на корі
    crown(b, [[0.05, 1.98, 0.02, 0.3], [0.16, 1.62, 0.1, 0.34], [-0.17, 1.58, -0.06, 0.33], [0.06, 1.24, -0.16, 0.3], [-0.04, 1.2, 0.2, 0.28]], 520 * dens, 0.125 * big, [0x3c5a1e, 0x668a36, 0x98b050], 23, true);
  } else {
    const rnd = rand(7);
    b.add(limb([0, -0.05, 0], [0, 1.9, 0], 0.095, 0.02, 10), 0x3a281a, 0x5e4630, 0, 1.4);
    const lo = new THREE.Color(0x16341f), hi = new THREE.Color(0x4d8048), tiers = 7, S = 18;
    const fn = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const face = (a: THREE.Vector3, b2: THREE.Vector3, c: THREE.Vector3, ca: THREE.Color, cb: THREE.Color, cc: THREE.Color) => { e1.subVectors(b2, a); e2.subVectors(c, a); fn.crossVectors(e1, e2).normalize(); if (fn.y < 0) { fn.negate(); b.tri(a, c, b2, fn, ca, cc, cb); } else b.tri(a, b2, c, fn, ca, cb, cc); };
    for (let k = 0; k < tiers; k++) { // яруси-«спіднички»: округлий купол із хвилястим обвислим краєм
      const f = k / (tiers - 1), y = 0.55 + f * 1.5, R = 0.66 * (1 - f) ** 0.85 + 0.12, m = 5 + Math.round((1 - f) * 4), ph = rnd() * 6.283, up = 0.24;
      const ring = (t: number, i: number) => { const a = i / S * Math.PI * 2, w = Math.sin(a * m + ph), r = R * t * (1 + (t > 0.9 ? 0.13 * w : 0.04 * w)), h = y + up * (1 - t * t) - (t > 0.9 ? 0.16 + 0.06 * (1 - w) : 0); return new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r); };
      const cTop = lo.clone().lerp(hi, 0.25 + f * 0.35), cMid = lo.clone().lerp(hi, 0.5 + f * 0.35), cEdge = lo.clone().lerp(hi, 0.75 + f * 0.2), cIn = lo.clone().multiplyScalar(0.6);
      const top = new THREE.Vector3(0, y + up, 0);
      for (let i = 0; i < S; i++) {
        const a1 = ring(0.5, i), b1 = ring(0.5, i + 1), a2 = ring(1, i), b2 = ring(1, i + 1), v = (0.9 + rnd() * 0.2);
        face(top, b1, a1, cTop, cMid, cMid); face(a1, b1, b2, cMid, cMid, cEdge.clone().multiplyScalar(v)); face(a1, b2, a2, cMid, cEdge.clone().multiplyScalar(v), cEdge.clone().multiplyScalar(v));
        const ia = new THREE.Vector3(a2.x * 0.55, a2.y - 0.05, a2.z * 0.55), ib = new THREE.Vector3(b2.x * 0.55, b2.y - 0.05, b2.z * 0.55); // темний спід ярусу — щоб не світилося наскрізь
        b.tri(a2, b2, ib, new THREE.Vector3(0, -1, 0), cEdge, cEdge, cIn); b.tri(a2, ib, ia, new THREE.Vector3(0, -1, 0), cEdge, cIn, cIn);
      }
    }
    b.add(new THREE.ConeGeometry(0.4, 1.5, 12, 1, true).translate(0, 1.28, 0), 0x0e2214, 0x1f3f26, 0.5, 2); // темна серцевина, щоб не світилося наскрізь
    b.add(new THREE.ConeGeometry(0.09, 0.3, 8, 1, true).translate(0, 2.25, 0), 0x2f5a34, 0x5c8f52, 2.1, 2.4);
    return smoothNormals(b.geo(), 0.85); // м'яке світло — округла ялинка
  }
  return b.geo();
}
/** Кущ: низькі «хмарки» листя; 0 — густий, 1 — розлогий. */
export function shrubGeo(kind: 0 | 1, dens = 1): THREE.BufferGeometry {
  const b = new Build(), big = 1 / Math.sqrt(dens);
  if (kind === 0) crown(b, [[0, 0.32, 0, 0.32], [0.24, 0.22, 0.1, 0.24], [-0.23, 0.24, 0.05, 0.25], [0.02, 0.2, -0.25, 0.23]], 260 * dens, 0.13 * big, [0x22401a, 0x3c6a29, 0x64923c], 31, true);
  else crown(b, [[0.12, 0.27, 0.05, 0.27], [-0.2, 0.2, -0.12, 0.23], [-0.06, 0.18, 0.26, 0.2], [0.3, 0.16, -0.14, 0.19]], 240 * dens, 0.12 * big, [0x2f481c, 0x52762f, 0x809c48], 47, true);
  return b.geo();
}

/** Колотий камінь: опукле тіло, обтесане випадковими площинами, з дрібними нерівностями; знизу темніший, зверху мох (moss). */
export function stoneGeo(seed: number, moss: boolean): THREE.BufferGeometry {
  const one = (sd: number, r: number, off: P3, sy: number, det = 1) => {
    const rnd = rand(sd), cuts = Array.from({ length: 15 }, () => { const h = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - h * h); return { n: new THREE.Vector3(Math.cos(a) * q, h, Math.sin(a) * q), d: 0.74 + rnd() * 0.24 }; });
    const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize(); let m = 1.06; for (const c of cuts) { const q = v.dot(c.n); if (q > 0.05) m = Math.min(m, c.d / q); }
      m *= 1 + 0.025 * Math.sin(v.x * 17 + sd) * Math.sin(v.y * 19) * Math.sin(v.z * 15 + sd);
      p.setXYZ(i, v.x * m * r + off[0], v.y * m * r * sy + off[1], v.z * m * r * 0.92 + off[2]);
    }
    g.computeVertexNormals(); smoothNormals(g, 0.65); // обтесаний, але без різких граней світла
    const col = new Float32Array(p.count * 3), n = g.attributes.normal, base = new THREE.Color(0x8b877c), low = new THREE.Color(0x4a473f), ms = new THREE.Color(0x5c7434), c = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, x = p.getX(i), z = p.getZ(i), up = n.getY(i);
      c.copy(low).lerp(base, Math.min(1, Math.max(0, y / (r * 1.1)) + 0.12)).multiplyScalar(0.92 + 0.16 * rnd());
      if (moss) { const q = up * 1.3 - 0.55 + 0.5 * Math.sin(x * 9 + sd) * Math.cos(z * 8); if (q > 0) c.lerp(ms, Math.min(0.85, q * 1.8)); }
      for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  };
  const g = mergeGeometries([one(seed, 0.5, [0, 0.24, 0], 0.86, 3), one(seed + 5, 0.22, [0.4, 0.1, 0.24], 0.8), one(seed + 9, 0.14, [-0.38, 0.06, 0.32], 0.75)])!;
  return g;
}

/** Спрощені моделі тих самих розмірів — для рослин і каміння далеко від камери (огромні карти). */
export function lowGeo(kind: 'pine' | 'oak' | 'bush' | 'rock'): THREE.BufferGeometry {
  const b = new Build(), blob = (x: number, y: number, z: number, r: number, lo: number, hi: number, y0: number, y1: number) => {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.16 * Math.sin(p.getX(i) * 43 + p.getY(i) * 51 + p.getZ(i) * 39 + x * 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.88, p.getZ(i) * k); }
    b.add(g.translate(x, y, z), lo, hi, y0, y1); };
  if (kind === 'pine') for (const [r, h, y] of [[0.64, 0.9, 0.95], [0.5, 0.85, 1.45], [0.3, 0.7, 2.02]]) b.add(new THREE.ConeGeometry(r, h, 7, 1, true).translate(0, y, 0), 0x17351f, 0x44743f, 0.5, 2.3);
  else if (kind === 'oak') { blob(0.16, 1.5, 0.08, 0.52, 0x22401a, 0x628f3a, 0.9, 2.05); blob(-0.28, 1.34, -0.14, 0.46, 0x22401a, 0x628f3a, 0.9, 2.05); }
  else if (kind === 'bush') blob(0, 0.26, 0, 0.42, 0x22401a, 0x5c8838, 0, 0.62);
  else blob(0, 0.26, 0, 0.5, 0x4a473f, 0x827e70, 0, 0.6);
  if (kind === 'pine' || kind === 'oak') b.add(new THREE.CylinderGeometry(0.08, 0.12, 1, 4, 1, true).translate(0, 0.48, 0), 0x3a2a1c, 0x5a4430, 0, 0.9);
  return b.geo();
}
/** Інстанси шматками 16×16 (рідкі — 32×32) у двох деталізаціях зі спільними матрицями; видно одну — перемикає updateLod. */
export function lodMeshes(near: THREE.BufferGeometry, far: THREE.BufferGeometry, mat: THREE.Material, items: { m: THREE.Matrix4; c: THREE.Color }[], shadow: boolean): THREE.InstancedMesh[] {
  const S = items.length < 90 ? 32 : 16, by = new Map<string, typeof items>(), out: THREE.InstancedMesh[] = [];
  for (const it of items) { const e = it.m.elements, k = Math.floor(e[12] / S) + ',' + Math.floor(e[14] / S); let a = by.get(k); if (!a) by.set(k, a = []); a.push(it); }
  for (const [k, list] of by) {
    const [i, j] = k.split(',').map(Number), a = new THREE.InstancedMesh(near, mat, list.length), b = new THREE.InstancedMesh(far, mat, list.length);
    list.forEach((it, n) => { a.setMatrixAt(n, it.m); a.setColorAt(n, it.c); });
    b.instanceMatrix = a.instanceMatrix; b.instanceColor = a.instanceColor;
    for (const q of [a, b]) { q.castShadow = shadow; q.receiveShadow = true; q.computeBoundingSphere(); q.userData.lod = { x: (i + 0.5) * S, z: (j + 0.5) * S, h: S / 2, near: q === a }; q.visible = q === b; out.push(q); }
  }
  return out;
}
export function updateLod(objs: THREE.Object3D[], cam: THREE.Vector3) {
  for (const o of objs) { const l = o.userData.lod; if (l) o.visible = (Math.hypot(Math.max(0, Math.abs(l.x - cam.x) - l.h), Math.max(0, Math.abs(l.z - cam.z) - l.h), cam.y) < 22) === l.near; }
}

/** Дерево далекого плану: ~40 трикутників, сферичні нормалі. */
export function farTreeGeo(pine: boolean): THREE.BufferGeometry {
  const b = new Build();
  if (pine) { b.add(new THREE.ConeGeometry(0.8, 1.6, 7, 1, true).translate(0, 1.3, 0), 0x17351f, 0x3a6a3c, 0.5, 2); b.add(new THREE.ConeGeometry(0.55, 1.5, 7, 1, true).translate(0, 2.2, 0), 0x1c3d24, 0x4a7c48, 1.4, 3); }
  else for (const [x, y, z, r] of [[0, 1.6, 0, 0.72], [0.45, 1.15, 0.2, 0.55], [-0.42, 1.2, -0.15, 0.58]]) { // три горбкуваті хмарки
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.16 * Math.sin(p.getX(i) * 23 + p.getY(i) * 31 + p.getZ(i) * 19 + x * 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.9, p.getZ(i) * k); }
    b.add(g.translate(x, y, z), 0x1f3a18, 0x5f8a38, 0.6, 2.2); }
  b.add(new THREE.CylinderGeometry(0.08, 0.14, 0.9, 4, 1, true).translate(0, 0.35, 0), 0x3a2a1c, 0x4a3826, 0, 0.8);
  return b.geo();
}
