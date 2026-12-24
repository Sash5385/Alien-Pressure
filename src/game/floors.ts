// Этажи: укрытия, обзор и перемещение по лестнице внутри зданий.
import { maxLevel, stairTiles, tileCover } from '../render/buildings';
import type { Cover, GameState, Unit } from './types';

export const flOf = (u: { fl?: number }) => u.fl ?? 0;

/** Индекс здания, в чьём основании лежит клетка, или -1. */
export function bldgAt(s: GameState, x: number, y: number): number {
  if (!s.bidx || x < 0 || y < 0 || x >= s.size || y >= s.size) return -1;
  return s.bidx[y * s.size + x] - 1;
}

/** Укрытие клетки на этаже fl: внутри здания — по этажам, снаружи при fl>0 лес и ящики не мешают. */
export function coverAt(s: GameState, x: number, y: number, fl: number): Cover {
  if (fl <= 0) return s.cover[y][x];
  const bi = bldgAt(s, x, y);
  if (bi < 0) return 'none';
  const sp = s.bldgs![bi];
  if (fl > sp.floors) return 'none';
  return tileCover(sp, x - sp.x!, y - sp.y!, fl);
}

export function stairPos(s: GameState, bi: number, which: 'bottom' | 'top') {
  const sp = s.bldgs![bi], t = stairTiles(sp);
  return { x: sp.x! + t.dx, y: sp.y! + (which === 'bottom' ? t.bottom : t.top) };
}

/** Можно ли подняться (dir=1) или спуститься (dir=-1) из текущей клетки. */
export function canClimb(s: GameState, u: Unit, dir: 1 | -1): boolean {
  const bi = bldgAt(s, u.x, u.y);
  if (bi < 0) return false;
  const sp = s.bldgs![bi], f = flOf(u);
  if (dir > 0 ? f >= maxLevel(sp) : f <= 0) return false;
  const p = stairPos(s, bi, dir > 0 ? 'bottom' : 'top');
  return u.x === p.x && u.y === p.y;
}

/** Перейти на этаж выше/ниже: боец оказывается на другом конце лестницы. */
export function climb(s: GameState, u: Unit, dir: 1 | -1): boolean {
  if (!canClimb(s, u, dir)) return false;
  const bi = bldgAt(s, u.x, u.y), p = stairPos(s, bi, dir > 0 ? 'top' : 'bottom');
  const other = s.units.some(v => v.hp > 0 && v.id !== u.id && v.x === p.x && v.y === p.y && flOf(v) === flOf(u) + dir);
  if (other) return false;
  u.fl = flOf(u) + dir; u.x = p.x; u.y = p.y;
  return true;
}

/** Скільки пробоїн першого поверху витримує будинок, перш ніж осяде верхній поверх. */
export const sagLimit = (sp: { w: number; d: number }) => Math.max(5, Math.round((sp.w + sp.d) * 0.45));
/** Обвал верхнього поверху: усі, хто був нагорі, опиняються нижче й поранені (але живі). Повертає отриману шкоду або null, якщо будинок ще стоїть. */
export function sagBuilding(s: GameState, bi: number): { id: number; dmg: number }[] | null {
  const sp = s.bldgs![bi], holes = (sp.broken ?? []).filter(k => k[0] === '0').length;
  if (sp.floors < 2 || holes < sagLimit(sp) * ((sp.sunk ?? 0) + 1)) return null;
  sp.floors -= 1; sp.sunk = (sp.sunk ?? 0) + 1; sp.rev = (sp.rev ?? 0) + 1;
  const top = maxLevel(sp), inside = (o: { x: number; y: number }) => bldgAt(s, o.x, o.y) === bi, used = new Set<string>(), hits: { id: number; dmg: number }[] = [];
  const key = (x: number, y: number, f: number) => `${x},${y},${f}`;
  for (const u of s.units) if (u.hp > 0 && flOf(u) <= top) used.add(key(u.x, u.y, flOf(u)));
  for (const o of [...(s.captives ?? []).filter(c => !c.saved), ...s.beacons.filter(b => !b.done)]) if ((o.fl ?? 0) <= top) used.add(key(o.x, o.y, o.fl ?? 0));
  const drop = (o: { x: number; y: number; fl?: number }) => { // найближча вільна клітинка поверхом нижче; якщо тісно — ще нижче, а тоді надвір
    let to: [number, number, number] | null = null, bd = Infinity;
    const look = (x0: number, y0: number, x1: number, y1: number, f: number, out: boolean) => { for (let y = Math.max(1, y0); y <= Math.min(s.size - 2, y1); y++) for (let x = Math.max(1, x0); x <= Math.min(s.size - 2, x1); x++) {
      if (used.has(key(x, y, f)) || coverAt(s, x, y, f) !== 'none' || (out ? s.terrain[y][x] === 'water' : bldgAt(s, x, y) !== bi)) continue; const d = Math.hypot(x - o.x, y - o.y); if (d < bd) { bd = d; to = [x, y, f]; } } };
    for (let f = top; f >= 0 && !to; f--) look(sp.x!, sp.y!, sp.x! + sp.w - 1, sp.y! + sp.d - 1, f, false);
    if (!to) look(sp.x! - 6, sp.y! - 6, sp.x! + sp.w + 6, sp.y! + sp.d + 6, 0, true);
    const at = to as [number, number, number] | null; if (at) [o.x, o.y, o.fl] = at; else o.fl = top;
    used.add(key(o.x, o.y, o.fl!));
  };
  for (const u of s.units) {
    if (!inside(u)) { if (u.dest && (u.dest.fl ?? 0) > top && inside(u.dest)) { u.dest = undefined; u.queue = undefined; u.route = undefined; } continue; }
    const f = flOf(u); if (u.hp <= 0) { if (f > top) u.fl = top; continue; }
    u.queue = undefined; u.dest = undefined; u.route = undefined; // план поверхів змінився
    if (f > top) drop(u); else if (f < top) continue; // на нижчих поверхах — лише пил
    const dmg = Math.min(u.hp - 1, Math.max(1, 2 - u.cut)); if (dmg > 0) { u.hp -= dmg; hits.push({ id: u.id, dmg }); }
    if (u.team === 'alien') { u.dormant = false; u.alert = true; } else u.morale = Math.max(0, u.morale - 10);
    u.stance = 'kneel'; u.overwatch = false;
  }
  for (const o of [...(s.captives ?? []), ...s.beacons]) if (inside(o) && (o.fl ?? 0) > top) drop(o);
  if (s.fuse && inside(s.fuse) && s.fuse.fl > top) s.fuse.fl = top;
  return hits;
}
