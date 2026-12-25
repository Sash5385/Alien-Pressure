// Деталі міських будинків: лиштви, підвіконня, карнизи, русти, цоколь, ґанок, ринви, плющ, кондиціонери, черепиця з мансардами.
// Будується окремо від стін (buildings.ts) і лише для ближчих будинків — здалеку лишається проста модель.
import * as THREE from 'three';
import { isOpen, cellKind, hh, STOREY as H, type BuildingObj, type BuildingSpec, type Side } from './buildings';
import { Bld, finish } from './cottage';

export const ROOF_PAL = [0x9a4a32, 0x5b6068, 0x74492f, 0x4a5a4c];
export const roofColor = (sp: BuildingSpec) => ROOF_PAL[Math.floor(hh(sp.seed ?? 7, 3, 41) * 4)];
const PAINT = [0xe4dcc8, 0xd8dcd8, 0x9db0a0, 0xb8a888], DOORS = [0x3f6048, 0x7a3428, 0x34506a, 0x6a4a2c], CURTAIN = [0xe8dcc0, 0xb86a58, 0x7c9a94, 0xd8b868];

/** Крок генератора — один поверх (або дах), щоб прокрутка мапи не смикалась. */
export function* addFacade(b: BuildingObj, sp: BuildingSpec, mat: THREE.Material): Generator<void> {
  const { w, d, floors } = sp, sd = sp.seed ?? 7, st = sp.style ?? 'brick', dmg = sp.damage ?? 0, gable = sp.roof === 'gable';
  const paint = PAINT[Math.floor(hh(sd, 1, 42) * 4)], stone = st === 'brick' ? 0xcfc2a8 : st === 'plaster' ? 0xe8e2d4 : 0xa8a8a2, curt = CURTAIN[Math.floor(hh(sd, 2, 42) * 4)], shut = st === 'plaster' && hh(sd, 5, 42) < 0.6 ? DOORS[Math.floor(hh(sd, 6, 42) * 3)] : 0;
  for (let f = 0; f < floors; f++) {
    const e = new Bld(), y0 = f * H;
    // брус на стіні: a — уздовж, h — низ, o — назовні від площини стіни
    const at = (side: Side) => (la: number, h: number, t: number, a: number, y: number, o: number, c: number, kind = 0, rx = 0, rz = 0) => {
      const fb = side === 'F' || side === 'B', x = fb ? a : side === 'L' ? -o : w + o, z = fb ? (side === 'F' ? d + o : -o) : a; e.box(la, h, t, x, y + h / 2, z, c, kind, { ry: fb ? 0 : Math.PI / 2, rx, rz }); };
    for (const side of ['F', 'B', 'L', 'R'] as Side[]) {
      const p = at(side), fb = side === 'F' || side === 'B', len = fb ? w : d, sc = side.charCodeAt(0), door = Math.floor(w / 2);
      let whole = true;
      for (let i = fb ? 0 : 1; i < (fb ? w : d - 1); i++) {
        const k = cellKind(sp, side, i, f), c = i + 0.5, r = (n: number) => hh(sd + n * 17, i * 7 + f * 31, sc); if (k === 'breach') { whole = false; continue; }
        if (st === 'concrete' && i > 0) p(0.022, H, 0.008, i, y0, 0, 0x6e6e6a); // шви панелей
        if (k === 'solid') continue;
        if (k === 'door') {
          for (const s of [-1, 1]) { p(0.09, H * 0.8 - 0.1, 0.06, c + s * 0.33, y0 + 0.1, 0.02, stone); p(0.05, 0.05, 0.26, c + s * 0.4, y0 + H * 0.8 - 0.06, 0.13, 0x3a3430, 0, 0.5); }
          p(0.96, 0.05, 0.36, c, y0 + H * 0.8 + 0.07, 0.18, roofColor(sp), 2); p(1.0, 0.09, 0.34, c, 0, 0.17, 0x9a9488, 4); p(1.2, 0.045, 0.52, c, 0, 0.26, 0x8a8478, 4);
          p(0.08, 0.1, 0.08, c + 0.42, y0 + 0.92, 0.05, 0xffe0a0, 6); // ліхтар біля входу
          if (sp.door === 'closed') { const dc = DOORS[Math.floor(hh(sd, 7, 42) * 4)]; p(0.55, H * 0.8 - 0.1, 0.03, c, y0 + 0.1, 0.004, dc, 3); for (const h of [0.2, 0.62]) p(0.36, 0.3, 0.02, c, y0 + h, 0.025, dc); p(0.04, 0.04, 0.05, c + 0.21, y0 + 0.56, 0.04, 0xc8a850); }
          continue;
        }
        const oy = y0 + 0.55, oh = 0.57;
        for (const s of [-1, 1]) { p(0.045, oh, 0.035, c + s * 0.278, oy, -0.155, paint); if (st !== 'concrete') p(0.065, oh, 0.035, c + s * 0.332, oy, 0.012, stone); }
        p(0.55, 0.045, 0.035, c, oy, -0.155, paint); p(0.55, 0.045, 0.035, c, oy + oh - 0.045, -0.155, paint);
        const op = isOpen(sp, side, i, f);
        if (op) for (const s of [-1, 1]) { const x = c + s * 0.29; p(0.025, 0.04, 0.27, x, oy, 0.13, paint); p(0.025, 0.04, 0.27, x, oy + oh - 0.05, 0.13, paint); p(0.025, 0.026, 0.27, x, oy + oh * 0.64, 0.13, paint); for (const o of [0.01, 0.25]) p(0.025, oh - 0.01, 0.03, x, oy, o, paint); } // стулки розчинено надвір
        else { p(0.03, oh, 0.035, c, oy, -0.155, paint); p(0.55, 0.026, 0.035, c, oy + oh * 0.64, -0.155, paint); }
        p(0.76, 0.045, 0.13, c, oy - 0.045, 0.04, stone); // підвіконня
        if (st !== 'concrete') { p(0.8, 0.085, 0.05, c, oy + oh, 0.015, stone); if (st === 'brick') p(0.1, 0.12, 0.07, c, oy + oh - 0.01, 0.02, stone); else p(0.86, 0.03, 0.1, c, oy + oh + 0.085, 0.04, stone); }
        if (shut) for (const s of [-1, 1]) p(0.13, oh, 0.025, c + s * 0.432, oy, 0.02, shut, 3);
        if (r(1) < 0.7 && !op) for (const s of [-1, 1]) p(0.12 + r(2) * 0.08, oh - 0.06, 0.012, c + s * 0.2, oy + 0.03, -0.24, curt); // фіранки
        const bal = side === 'F' && f >= 1 && (i + f) % 3 === 1;
        if (bal) { for (let j = 0; j < 7; j++) p(0.02, 0.3, 0.02, c - 0.36 + j * 0.12, y0 + 0.1, 0.385, 0x2c2622); if (r(4) < 0.5) { p(0.5, 0.012, 0.012, c, y0 + 0.62, 0.34, 0xcccccc); for (let j = 0; j < 3; j++) p(0.12, 0.17, 0.008, c - 0.16 + j * 0.16, y0 + 0.45, 0.34, [0xe8e4dc, 0x6a8cae, 0xc86a58, 0xd8b84a][Math.floor(r(5 + j) * 4)]); } } // перила й білизна
        else if (st !== 'concrete' && r(3) < 0.22 && !op) { p(0.56, 0.1, 0.13, c, oy - 0.03, 0.12, 0x7a4a30); for (let j = 0; j < 9; j++) p(0.07, 0.06 + r(20 + j) * 0.06, 0.06, c - 0.24 + j * 0.06, oy + 0.06, 0.09 + r(30 + j) * 0.07, j % 2 ? 0x4c7a30 : [0xd8486a, 0xe8b03a, 0xe4dce4][Math.floor(r(40 + j) * 3)], 9, 0, r(50 + j) * 2); }
        else if (side !== 'F' && !gable && r(6) < 0.2) { p(0.36, 0.25, 0.17, c - 0.02, oy - 0.36, 0.1, 0xc8c8c0); p(0.2, 0.19, 0.01, c - 0.07, oy - 0.33, 0.188, 0x3a3c3e); p(0.03, 0.03, 0.2, c - 0.14, oy - 0.39, 0.1, 0x4a4a4a); p(0.03, 0.03, 0.2, c + 0.1, oy - 0.39, 0.1, 0x4a4a4a); } // кондиціонер
      }
      if (f === 0) { // цоколь; біля дверей — розрив
        const seg = (a0: number, a1: number) => p(a1 - a0, 0.3, 0.05, (a0 + a1) / 2, 0, 0.03, 0x86807a, 4); if (side === 'F') { seg(-0.05, door + 0.12); seg(door + 0.88, w + 0.05); } else seg(-0.05, len + 0.05);
      } else { p(len + 0.08, 0.07, 0.05, len / 2, y0 - 0.035, 0.02, stone); if (st !== 'concrete') p(len + 0.14, 0.025, 0.085, len / 2, y0 + 0.035, 0.03, stone); }
      if (f === floors - 1 && whole && dmg < 0.6 && !sp.sunk) { // карниз
        p(len + 0.1, 0.1, 0.07, len / 2, y0 + H - 0.16, 0.03, stone); p(len + 0.24, 0.06, 0.15, len / 2, y0 + H - 0.06, 0.06, stone);
        if (st === 'brick') for (let a = 0.12; a < len; a += 0.24) p(0.09, 0.07, 0.07, a, y0 + H - 0.12, 0.085, stone);
      }
      if (st !== 'concrete') for (const a of [0, len]) for (let j = 0; j < 7; j++) { const L = (j + (fb ? 0 : 1)) % 2 ? 0.17 : 0.29; p(L, 0.19, 0.03, a + (a ? -L / 2 : L / 2), y0 + (f ? 0.06 : 0.3) + j * 0.2 - (f ? 0 : 0.0), 0.012, stone); if (!f && j >= 5) break; } // русти на кутах
      if (fb) { const a = side === 'F' ? w - 0.36 : 0.36; if (dmg < 0.4) { p(0.055, H, 0.055, a, y0, 0.07, 0x6a6e70); p(0.09, 0.03, 0.07, a, y0 + 0.75, 0.05, 0x4a4e50); } } // ринва
      if (side !== 'F' && st !== 'concrete' && f < 2 && hh(sd, sc, 44) < 0.3) for (let j = 0, n = f ? 45 : 90; j < n; j++) { const R = (q: number) => hh(sd + q, j, sc + f), sz = 0.07 + R(3) * 0.07; p(sz, sz * 0.8, 0.03, 0.05 + R(1) * R(4) * (f ? 1.1 : 1.9), y0 + R(2) * (f ? 0.9 : H), 0.04 + R(5) * 0.05, [0x3c6428, 0x4e7a30, 0x2f5222][j % 3], 9, (R(6) - 0.5) * 1.2, R(7) * 3); } // плющ
    }
    const m = finish(e, mat, false); m.castShadow = false; m.userData.facade = true; b.userData.floors[f].add(m); yield;
  }
  if (sp.sunk && b.userData.roof) { // завал: похилі плити, балки, цегла й черепиця нагорі та попід стінами
    const e = new Bld(), g = new Bld(), r = (i: number, k: number) => hh(sd + sp.sunk! * 13, i, k), wall = st === 'brick' ? 0x8a4a38 : st === 'plaster' ? 0xcabfa6 : 0x8e8e8a, wk = st === 'brick' ? 8 : 1;
    const piece = (o: Bld, i: number, x: number, y: number, z: number, m: number) => { const t = i % 5, s = m * (0.7 + r(i, 70) * 0.7), R = { rx: (r(i, 71) - 0.5) * 0.9, ry: r(i, 72) * 6.28, rz: (r(i, 73) - 0.5) * 0.9 };
      if (t === 0) o.box(1.5 * s, 0.09 * s, 0.11 * s, x, y + 0.14 * s, z, 0x5a4230, 3, R); else if (t === 1) o.box(0.5 * s, 0.3 * s, 0.14 * s, x, y + 0.09 * s, z, wall, wk, R); else if (t === 2) o.box(0.7 * s, 0.07 * s, 0.5 * s, x, y + 0.12 * s, z, 0x9a968c, 0, R); else if (t === 3) o.box(0.42 * s, 0.04 * s, 0.3 * s, x, y + 0.1 * s, z, gable ? roofColor(sp) : 0x4a4a48, gable ? 2 : 0, R); else o.box(0.2 * s, 0.12 * s, 0.12 * s, x, y + 0.05 * s, z, wall, wk, R); };
    for (let i = 0, n = Math.round(w * d * 1.8); i < n; i++) { const x = (r(i, 74) - 0.5) * (w - 1), z = (r(i, 75) - 0.5) * (d - 1), c = 1 - Math.max(Math.abs(x) / w, Math.abs(z) / d) * 2; piece(e, i, x, 0.1 + c * 0.35 * r(i, 76), z, 1); }
    for (let i = 0, n = (w + d) * 3; i < n; i++) { const o = 0.15 + r(i, 77) ** 2 * 0.8, a = r(i, 78), s = i % 4, x = s < 2 ? a * w : s === 2 ? -o : w + o, z = s < 2 ? (s ? d + o : -o) : a * d; if (s === 1 && Math.abs(x - w / 2) < 1) continue; piece(g, i * 5 + 1 + i % 4, x, 0, z, 0.6); } // вхід лишається вільним
    const m = finish(e, mat, false), k = finish(g, mat, false); m.position.set(w / 2, floors * H, d / 2); for (const q of [m, k]) { q.castShadow = false; q.userData.facade = true; } b.userData.roof.add(m); b.userData.floors[0].add(k); return;
  }
  if (dmg > 0.6 || !b.userData.roof) return;
  const e = new Bld(), ry = floors * H, turn = gable && d > w;
  if (gable) { // черепиця рядами; гребінь уздовж x (turn — повертаємо)
    const L = Math.max(w, d), W = Math.min(w, d), rh = W * 0.4, ov = 0.22, hw = W / 2 + ov, A = Math.atan2(rh, hw), sl = Math.hypot(rh, hw), n = Math.round(sl / 0.2), rl = sl / n, col = roofColor(sp), RL = L + 0.44;
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, z = s * hw * (1 - t), y = rh * t + 0.05; e.box(RL + (hh(sd, i, 45) - 0.5) * 0.03, 0.04, rl * 1.2, 0, y, z, col, 2, { rx: s * (A - 0.09), row: i + (s > 0 ? 40 : 0) }); }
      e.box(RL - 0.05, 0.03, sl - 0.04, 0, rh / 2 + 0.005, s * hw / 2, 0x5a4632, 3, { rx: s * A });
      e.box(RL, 0.06, 0.07, 0, 0.0, s * (hw + 0.03), 0x6a6e70); // ринва під звисом
      for (const x of [-1, 1]) e.box(0.04, 0.11, sl + 0.04, x * (RL / 2 + 0.01), rh / 2 + 0.01, s * hw / 2, stone, 0, { rx: s * A }); // вітрові дошки
      for (let q = 0, m = Math.max(1, Math.floor(L / 3)); q < m; q++) { // мансардні вікна
        if (hh(sd, q, s + 46) < 0.35) continue; const x = -L / 2 + (q + 0.5) * L / m, z = s * hw * 0.62, y = rh * 0.38;
        e.box(0.56, 0.5, 0.62, x, y + 0.2, z - s * 0.12, st === 'brick' ? 0x8a5242 : 0xc8bea8, st === 'brick' ? 8 : 0); e.box(0.36, 0.32, 0.02, x, y + 0.23, z + s * 0.195, 0x20303c, hh(sd, q, 47) < 0.4 ? 6 : 5);
        for (const k of [-1, 1]) { e.box(0.05, 0.4, 0.04, x + k * 0.2, y + 0.23, z + s * 0.2, paint); e.box(0.4, 0.04, 0.84, x + k * 0.17, y + 0.55, z - s * 0.08, col, 2, { rz: -k * 0.6 }); } e.box(0.44, 0.05, 0.05, x, y + 0.42, z + s * 0.2, paint); e.box(0.46, 0.05, 0.07, x, y + 0.05, z + s * 0.21, paint); e.box(0.03, 0.32, 0.03, x, y + 0.23, z + s * 0.2, paint);
      }
    }
    for (let i = 0, m = Math.round(RL / 0.24); i < m; i++) e.box(0.26, 0.07, 0.15, -RL / 2 + (i + 0.5) * RL / m, rh + 0.07, 0, col, 0, { rz: 0.06 });
    for (const x of [-1, 1]) { e.box(0.02, 0.36, 0.36, x * (L / 2 + 0.012), rh * 0.42, 0, 0x20303c, 5); for (const k of [-1, 1]) { e.box(0.05, 0.44, 0.05, x * (L / 2 + 0.02), rh * 0.42, k * 0.2, paint); e.box(0.05, 0.05, 0.44, x * (L / 2 + 0.02), rh * 0.42 + k * 0.2, 0, paint); } }
    for (let i = 0; i < (L > 6 ? 2 : 1); i++) { const x = (i ? -1 : 1) * L * (0.2 + hh(sd, i, 48) * 0.1), z = (i ? 1 : -1) * 0.32; e.box(0.34, 0.75, 0.3, x, rh + 0.12, z, 0x8a4a38, 8); e.box(0.42, 0.06, 0.38, x, rh + 0.5, z, stone); for (const k of [-1, 1]) e.box(0.1, 0.14, 0.1, x + k * 0.08, rh + 0.58, z, 0x9a5a40); }
  } else { // плаский дах: кришка парапету, вентиляція, бак, труби
    const pr = (dmg < 0.6 ? 0.5 : 0.16), W = w + 0.16, D = d + 0.16;
    for (const s of [-1, 1]) { e.box(W, 0.045, 0.27, 0, pr + 0.02, s * (d / 2 - 0.05), stone); e.box(0.27, 0.045, D - 0.5, s * (w / 2 - 0.05), pr + 0.02, 0, stone); }
    const px = -w / 2 + 0.75 + hh(sd, 1, 49) * Math.max(0, w - 4), pz = d / 2 - 0.75; e.box(0.3, 0.5, 0.3, px, 0.3, pz, 0x8a4a38, 8); e.box(0.38, 0.05, 0.38, px, 0.57, pz, stone);
    for (let i = 0; i < 3; i++) { e.box(0.07, 0.34, 0.07, px + 0.4 + i * 0.2, 0.2, pz + 0.1, 0x7a7e80); e.box(0.12, 0.04, 0.12, px + 0.4 + i * 0.2, 0.38, pz + 0.1, 0x55595c); }
  }
  const m = finish(e, mat, turn); m.position.set(w / 2, ry, d / 2); m.castShadow = false; m.userData.facade = true; b.userData.roof.add(m);
  b.userData.roof.traverse(o => { if (o.userData.tiles) { o.userData.far = true; o.visible = false; } });
}
/** Показати чи сховати деталі (простий дах показуємо замість черепиці). */
export function facadeOn(b: BuildingObj, on: boolean) { b.traverse(o => { if (o.userData.facade) o.visible = on; else if (o.userData.far) o.visible = !on; }); }
