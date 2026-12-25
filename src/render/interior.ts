// Інтер'єр міських будинків: шпалери, панелі, килими, кухня, спальня, вітальня. Будується лише для поверху, який зараз відкрито,
// і стоїть у клітинках стін (там ніхто не ходить), тож на бій не впливає.
import * as THREE from 'three';
import { isOpen, cellKind, hh, STOREY as H, partX, type BuildingSpec, type Side } from './buildings';
import { Bld, finish } from './cottage';

const T = 0.4, FLOOR = 0.1;
const WALL = [0xc9b98a, 0x8fa89a, 0xb88a7c, 0x8c9cb4, 0xc4b4a0, 0xa8a878], RUG = [[0x8a2f2a, 0xd8b878], [0x2f4a6a, 0xc8c0a8], [0x3f5a3a, 0xd0c090], [0x6a3a5a, 0xd8c0a0]], CLOTH = [0x7c4a3a, 0x4a6480, 0x5a7050, 0x8a7448], BOOK = [0x8a3a30, 0x2f5070, 0x4a6a3a, 0xc09a48, 0x5a3a5a, 0xd0c8b4];
type Room = 'living' | 'kitchen' | 'bedroom' | 'office';

export function buildInterior(sp: BuildingSpec, f: number, mat: THREE.Material): THREE.Mesh {
  const b = new Bld(), { w, d } = sp, sd = (sp.seed ?? 7) + f * 101, y = f * H + FLOOR, px = partX(sp), office = sp.style === 'concrete', ruined = (sp.damage ?? 0) >= 0.6;
  const kinds: Room[] = office ? ['office', 'office'] : [['living', 'kitchen'], ['bedroom', 'living'], ['living', 'bedroom'], ['kitchen', 'living']][Math.floor(hh(sd, 1, 80) * 4)] as Room[];
  if (px < 0) kinds[1] = kinds[0];
  const roomOf = (side: Side, i: number) => side === 'L' ? 0 : side === 'R' ? 1 : i < px ? 0 : 1, paper = [0, 1].map(r => WALL[Math.floor(hh(sd, r, 81) * WALL.length)]);
  // підлога кімнат: плитка на кухні, килим у житлових
  const rooms: [number, number][] = px >= 0 ? [[T, px + 0.44], [px + 0.56, w - T]] : [[T, w - T]];
  if (!ruined) rooms.forEach(([x0, x1], r) => {
    if (kinds[r] === 'kitchen') { for (let i = 0, x = x0; x < x1 - 0.05; i++, x += 0.36) for (let j = 0, z = T; z < d - T - 0.05; j++, z += 0.36) { const sx = Math.min(0.35, x1 - x), sz = Math.min(0.35, d - T - z), cx = x + sx / 2, cz = z + sz / 2; if (f > 0 && cx > w - 2 && cx < w - 1 && cz > 1 && cz < d - 1) continue; b.box(sx, 0.012, sz, cx, y + 0.004, cz, (i + j) % 2 ? 0xd4ccba : 0x6f7d78); } }
    else { const [c1, c2] = RUG[Math.floor(hh(sd, r, 82) * 4)], hi = r === 1 || px < 0 ? Math.min(x1, w - 2) : x1, L = Math.min(1.9, hi - x0 - 0.5), W = Math.min(1.3, d - 2 * T - 0.9); if (L < 0.7 || W < 0.6) return; const cx = (x0 + hi) / 2 + 0.1, cz = d / 2 + 0.15;
      b.box(L, 0.012, W, cx, y + 0.005, cz, c1); b.box(L - 0.16, 0.012, W - 0.16, cx, y + 0.008, cz, c2); b.box(L - 0.26, 0.012, W - 0.26, cx, y + 0.011, cz, c1); for (let i = 0; i < 3; i++) b.box(0.24, 0.012, 0.24, cx + (i - 1) * L * 0.27, y + 0.014, cz, c2, 0, { ry: Math.PI / 4 }); for (const s of [-1, 1]) b.box(0.05, 0.01, W, cx + s * (L / 2 + 0.02), y + 0.003, cz, 0xe0d4b8); }
  });
  for (const side of ['B', 'L', 'R', 'F'] as Side[]) {
    const fb = side === 'F' || side === 'B', sc = side.charCodeAt(0), n = fb ? w : d - 1;
    // a — уздовж стіни, o — від внутрішньої площини в кімнату
    const p = (la: number, h: number, t: number, a: number, yy: number, o: number, c: number, kind = 0, rz = 0) => { const q = T + o, x = fb ? a : side === 'L' ? q : w - q, z = fb ? (side === 'F' ? d - q : q) : a; b.box(la, h, t, x, y + yy + h / 2, z, c, kind, { ry: fb ? 0 : Math.PI / 2, rz }); };
    const legs = (la: number, t: number, a: number, o: number, h: number, c: number) => { for (const i of [-1, 1]) for (const j of [-1, 1]) p(0.04, h, 0.04, a + i * (la / 2 - 0.03), 0, o + j * (t / 2 - 0.03), c); };
    for (let i = fb ? 0 : 1; i < n; i++) {
      const k = cellKind(sp, side, i, f), r = (q: number) => hh(sd + q * 19, i * 7, sc), room = kinds[roomOf(side, i)], wp = paper[roomOf(side, i)], a0 = fb && i === 0 ? T : i, a1 = fb && i === w - 1 ? w - T : i + 1, la = a1 - a0, a = (a0 + a1) / 2, c = i + 0.5, HH = H - FLOOR;
      if (k === 'breach' || (fb && i === px)) continue;
      // стіна: панель унизу, шпалери зі смугами вгорі
      const strip = (x: number, l: number, y0: number, y1: number) => { if (l > 0.02) p(l, y1 - y0, 0.012, x, y0, 0.006, wp, ruined || r(1) < 0.12 ? 1 : 0); }, wd = room === 'kitchen' ? 0xd8dcd4 : room === 'office' ? 0x8a8e90 : 0x6a4a30;
      if (k === 'solid') { strip(a, la, 0.42, HH); p(la, 0.42, 0.02, a, 0, 0.01, wd, room === 'kitchen' || office ? 0 : 3); }
      else { const top = k === 'door' ? H * 0.8 - FLOOR : 1.02, lo = k === 'door' ? 0 : 0.42, l = c - 0.36 - a0, rr = a1 - c - 0.36; strip(a0 + l / 2, l, lo, HH); strip(a1 - rr / 2, rr, lo, HH); strip(c, 0.72, top + 0.06, HH); if (lo) p(la, 0.42, 0.02, a, 0, 0.01, wd, room === 'kitchen' || office ? 0 : 3);
        for (const s of [-1, 1]) p(0.05, top + 0.05 - lo, 0.03, c + s * 0.335, lo, 0.012, 0xe4dccb); p(0.72, 0.05, 0.03, c, top + 0.02, 0.012, 0xe4dccb); if (lo) p(0.76, 0.035, 0.13, c, 0.43, 0.05, 0xe4dccb); }
      p(la, 0.025, 0.03, a, 0.42, 0.014, office ? 0x6a6e70 : 0xd8ccb0); p(la, 0.05, 0.03, a, 0, 0.022, 0x3e2c1e); // рейка й плінтус
      if (ruined || k === 'door' || la < 0.55 || (side === 'L' && i < 3) || (side === 'B' && i <= (px >= 0 ? px : w - 2) - 1 && room !== 'kitchen')) { if (side === 'B' && k === 'solid' && r(2) < 0.5) p(0.3, 0.24, 0.02, a, 0.8, 0.02, 0x5a4028); continue; } // біля лівої й задньої стін уже стоять ліжко та шафа
      const win = k === 'window', q = r(3), cl = CLOTH[Math.floor(r(4) * 4)];
      if (win) { for (const s of [-1, 1]) p(0.13, 0.86, 0.03, c + s * 0.38, 0.34, 0.06, cl, 0, s * 0.02); p(0.98, 0.025, 0.025, c, 1.2, 0.07, 0x4a3420); } // штори
      if (win && isOpen(sp, side, i, f)) continue; // біля відчиненого вікна стоїть стрілець: меблів немає
      if (room === 'kitchen') {
        if (side === 'B' && fb && i <= 2 && px < 0) continue;
        p(la, 0.42, 0.34, a, 0, 0.18, q < 0.3 ? 0xe8e8e2 : 0x9ab0a4); p(la + 0.01, 0.03, 0.38, a, 0.42, 0.19, 0x5a4a3c, 3); p(0.012, 0.36, 0.01, a, 0.03, 0.354, 0x4a5a52); for (const s of [-1, 1]) p(0.08, 0.02, 0.02, a + s * 0.12, 0.34, 0.365, 0xb8b8b0);
        if (q < 0.3) { for (const s of [-1, 1]) for (const e of [0.1, 0.27]) p(0.13, 0.012, 0.13, a + s * 0.14, 0.45, e, 0x222222); p(la * 0.7, 0.2, 0.01, a, 0.08, 0.355, 0x20242a, 5); p(0.14, 0.1, 0.14, a + 0.14, 0.462, 0.1, 0xb03a30); } // плита з каструлею
        else if (q < 0.55) { p(0.36, 0.012, 0.22, a, 0.445, 0.19, 0xc8ccd0); p(0.28, 0.014, 0.15, a, 0.447, 0.2, 0x6a7074); p(0.025, 0.16, 0.025, a, 0.45, 0.06, 0xc8ccd0); p(0.025, 0.025, 0.12, a, 0.6, 0.11, 0xc8ccd0); } // мийка
        else if (q < 0.7 && !win) { p(0.6, 1.1, 0.4, a, 0, 0.2, 0xe4e6e2); p(0.6, 0.012, 0.41, a, 0.72, 0.205, 0x8a8e8c); p(0.02, 0.2, 0.03, a + 0.22, 0.78, 0.41, 0x8a8e8c); } // холодильник
        else for (let j = 0; j < 3; j++) p(0.06 + r(10 + j) * 0.05, 0.08 + r(13 + j) * 0.1, 0.08, a - 0.25 + j * 0.24, 0.45, 0.14 + r(16 + j) * 0.1, [0xd8d0c0, 0x7a9a6a, 0xc87a40, 0x4a6a8a][Math.floor(r(20 + j) * 4)]);
        if (!win && q >= 0.7) { p(la * 0.9, 0.3, 0.2, a, 0.9, 0.1, 0x9ab0a4); p(0.012, 0.26, 0.01, a, 0.92, 0.205, 0x4a5a52); }
      } else if (room === 'office') {
        if (win || q < 0.4) { p(0.86, 0.035, 0.44, a, 0.44, 0.23, 0x9a7a54, 3); legs(0.86, 0.44, a, 0.23, 0.44, 0x3a3e42); p(0.3, 0.22, 0.03, a - 0.1, 0.53, 0.12, 0x20242a); p(0.26, 0.17, 0.01, a - 0.1, 0.555, 0.14, 0x3a5a70, 5); p(0.05, 0.06, 0.05, a - 0.1, 0.475, 0.1, 0x20242a); p(0.26, 0.015, 0.1, a - 0.1, 0.475, 0.32, 0x30343a); for (let j = 0; j < 3; j++) p(0.16, 0.01, 0.2, a + 0.27, 0.476 + j * 0.01, 0.25, j % 2 ? 0xe8e4d8 : 0xd8d4c4, 0, 0); }
        else { p(0.5, 0.95, 0.36, a, 0, 0.18, 0x6e767a); for (let j = 0; j < 3; j++) { p(0.44, 0.27, 0.012, a, 0.04 + j * 0.3, 0.362, 0x838c90); p(0.12, 0.02, 0.02, a, 0.2 + j * 0.3, 0.375, 0x3a3e42); } }
      } else if (win) { // радіатор або квітка під вікном
        for (let j = 0; j < 7; j++) p(0.055, 0.3, 0.07, a - 0.24 + j * 0.08, 0.07, 0.06, 0xd8d4ca);
        if (q < 0.45) { p(0.11, 0.09, 0.1, c + 0.12, 0.465, 0.05, 0x9a5a3a); for (let j = 0; j < 7; j++) p(0.03, 0.12 + r(30 + j) * 0.07, 0.012, c + 0.12 + (r(37 + j) - 0.5) * 0.12, 0.54, 0.05 + (r(44 + j) - 0.5) * 0.07, j % 2 ? 0x3f6a2c : 0x5a8038, 0, (r(50 + j) - 0.5) * 1.1); }
      } else if (q < 0.4) { // книжкова шафа
        p(0.8, 1.15, 0.03, a, 0, 0.02, 0x4a3220, 3); for (const s of [-1, 1]) p(0.03, 1.15, 0.24, a + s * 0.4, 0, 0.12, 0x5a3e28, 3);
        for (let j = 0; j < 5; j++) { p(0.8, 0.025, 0.24, a, j * 0.28, 0.12, 0x5a3e28, 3); if (j < 4) for (let e = 0, x = -0.36; e < 9; e++) { const bw = 0.035 + r(60 + j * 9 + e) * 0.035; if (r(100 + j * 9 + e) < 0.82) p(bw - 0.004, 0.15 + r(140 + j * 9 + e) * 0.08, 0.15, a + x + bw / 2, j * 0.28 + 0.025, 0.12, BOOK[Math.floor(r(180 + j * 9 + e) * 6)], 0, r(220 + j * 9 + e) < 0.1 ? 0.2 : 0); x += bw + 0.02; } }
      } else if (q < 0.65) { // комод, телевізор чи лампа
        p(0.7, 0.4, 0.3, a, 0.05, 0.16, 0x6e4c30, 3); for (let j = 0; j < 2; j++) { p(0.62, 0.15, 0.012, a, 0.08 + j * 0.18, 0.315, 0x835c3c, 3); p(0.06, 0.02, 0.02, a, 0.145 + j * 0.18, 0.33, 0xc0a050); }
        if (room === 'living') { p(0.42, 0.3, 0.22, a - 0.06, 0.45, 0.15, 0x2c2622); p(0.3, 0.22, 0.012, a - 0.1, 0.49, 0.265, 0x2a3a38, 5); for (const s of [-1, 1]) p(0.01, 0.2, 0.01, a - 0.06 + s * 0.05, 0.75, 0.12, 0xa0a0a0, 0, -s * 0.4); } else { p(0.03, 0.14, 0.03, a, 0.45, 0.15, 0xb09040); p(0.17, 0.13, 0.17, a, 0.58, 0.15, 0xffd890, 6); }
      } else { p(0.4, 0.3, 0.02, a, 0.72, 0.022, 0x6a4a28); p(0.33, 0.23, 0.01, a, 0.755, 0.034, [0x6a8a9a, 0x8a9a5a, 0xb08a5a][Math.floor(r(5) * 3)]); p(0.33, 0.1, 0.012, a, 0.755, 0.035, 0x4a5a38); // картина й крісло
        p(0.5, 0.2, 0.42, a, 0.05, 0.24, cl); p(0.5, 0.5, 0.12, a, 0.05, 0.09, cl); for (const s of [-1, 1]) p(0.1, 0.34, 0.42, a + s * 0.25, 0.05, 0.24, cl); p(0.34, 0.07, 0.3, a, 0.25, 0.28, 0xd0c4a8); }
    }
  }
  const m = finish(b, mat, false); m.castShadow = false; return m;
}
