import { bldgAt, coverAt, flOf } from './floors';
import type { GameState } from './types';

const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];

/** Поиск в ширину в окне вокруг старта (массивы вместо строковых ключей: быстро и на огромных картах). */
function bfs(s: GameState, sx: number, sy: number, range: number, fl = 0) {
  const n = s.size, R = Math.min(range, n), W = 2 * R + 1, ox = sx - R, oy = sy - R;
  const dist = new Int16Array(W * W).fill(-1), prev = new Int32Array(W * W).fill(-1), q = new Int32Array(W * W);
  const occ = new Set<number>();
  for (const u of s.units) if (u.hp > 0 && flOf(u) === fl) occ.add(u.y * n + u.x);
  const bi = fl > 0 ? bldgAt(s, sx, sy) : -1;
  const fire = new Set<number>();
  for (const f of s.fires) fire.add(f.y * n + f.x);
  for (const m of s.mines) if (m.alien && m.seen) fire.add(m.y * n + m.x); // помічену пастку обходять
  let head = 0, tail = 0;
  const si = (sy - oy) * W + (sx - ox);
  dist[si] = 0; q[tail++] = si;
  while (head < tail) {
    const i = q[head++], d = dist[i];
    if (d >= range) continue;
    const x = (i % W) + ox, y = ((i / W) | 0) + oy, h0 = s.height[y][x];
    for (let k = 0; k < 4; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const li = (ny - oy) * W + (nx - ox);
      if (li < 0 || li >= W * W || nx < ox || nx >= ox + W || dist[li] >= 0) continue;
      if (fl > 0) { if (bldgAt(s, nx, ny) !== bi || coverAt(s, nx, ny, fl) !== 'none') continue; } // этаж: только внутри здания
      else { if (Math.abs(s.height[ny][nx] - h0) > 1) continue; // обрыв
        if ((s.cover[ny][nx] !== 'none' && s.look[ny][nx] !== 'door') || s.terrain[ny][nx] === 'water') continue; } // закрытую дверь можно пройти — она откроется
      const key = ny * n + nx;
      if (fire.has(key) || occ.has(key)) continue;
      dist[li] = d + 1; prev[li] = i; q[tail++] = li;
    }
  }
  return { dist, prev, W, ox, oy, count: tail, q };
}

/** Клетки, достижимые за `range` шагов (4-связность), с расстояниями. */
export const reachable = (s: GameState, sx: number, sy: number, range: number, fl = 0) => {
  const { dist, q, count, W, ox, oy } = bfs(s, sx, sy, range, fl);
  const out = new Map<string, number>();
  for (let j = 0; j < count; j++) { const i = q[j]; out.set(`${(i % W) + ox},${((i / W) | 0) + oy}`, dist[i]); }
  return out;
};

/** Досяжна клітинка, найближча до цілі (сама ціль може бути зайнята чи замкнена), або null, якщо ближче не підійти. */
export function closest(s: GameState, sx: number, sy: number, tx: number, ty: number, range: number): [number, number] | null {
  const { q, count, W, ox, oy } = bfs(s, sx, sy, range);
  let to: [number, number] | null = null, bd = (tx - sx) ** 2 + (ty - sy) ** 2;
  for (let j = 0; j < count; j++) { const x = (q[j] % W) + ox, y = ((q[j] / W) | 0) + oy, d = (tx - x) ** 2 + (ty - y) ** 2; if (d < bd) { bd = d; to = [x, y]; } }
  return to;
}

/** Путь (без стартовой клетки) до достижимой клетки. */
export function findPath(s: GameState, sx: number, sy: number, tx: number, ty: number, range: number, fl = 0): [number, number][] {
  const { dist, prev, W, ox, oy } = bfs(s, sx, sy, range, fl);
  if (tx < ox || ty < oy || tx >= ox + W || ty >= oy + W) return [];
  let i = (ty - oy) * W + (tx - ox);
  if (dist[i] < 0) return [];
  const out: [number, number][] = [];
  const start = (sy - oy) * W + (sx - ox), lx = tx - sx, ly = ty - sy, ll = Math.hypot(lx, ly) || 1;
  while (i !== start) { // з усіх найкоротших шляхів — найближчий до прямої: боєць іде навпростець, а не літерою «Г»
    const x = i % W, y = (i / W) | 0, d = dist[i];
    out.push([x + ox, y + oy]);
    let best = prev[i], bd = Infinity;
    for (let k = 0; k < 4; k++) {
      const nx = x + DX[k], ny = y + DY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= W) continue;
      const j = ny * W + nx; if (dist[j] !== d - 1) continue;
      const e = Math.abs((nx + ox - sx) * ly - (ny + oy - sy) * lx) / ll;
      if (e < bd - 1e-9) { bd = e; best = j; }
    }
    i = best;
    if (i < 0) return [];
  }
  return out.reverse();
}
