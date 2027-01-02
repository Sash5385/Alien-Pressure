import type { GameState, Soldier, Unit } from './types';
import { los, sightOf, living, isNight, ALERT_SIGHT, stealthOf } from './combat';

/** Характеристики бійця (1–10, середнє 5). Ростуть від того, що боєць робить у бою. */
export type AttrId = 'aim' | 'sta' | 'tough' | 'alert' | 'stealth';
export type Attrs = Record<AttrId, number>;
export const ATTR_IDS: AttrId[] = ['aim', 'sta', 'tough', 'alert', 'stealth'];

export const ATTRS: Record<AttrId, { icon: string; name: string; desc: string; grow: string; need: number; color: string }> = {
  aim: { icon: '🎯', name: 'Точність', desc: '±3% до влучності за кожен пункт від 5', grow: 'влучання', need: 4, color: '#e8590c' },
  sta: { icon: '⚡', name: 'Витривалість', desc: 'біг менше втомлює, сили швидше вертаються', grow: 'пройдені клітинки', need: 40, color: '#f0b429' },
  tough: { icon: '❤', name: 'Міцність', desc: '±1 HP за 2–3 пункти, рідше кровотеча', grow: 'пережиті поранення', need: 1, color: '#e8403c' },
  alert: { icon: '👁', name: 'Пильність', desc: 'зір +1 від 8 (−1 до 2), точніший постріл із засідки', grow: 'помічені прибульці', need: 3, color: '#4cc3ea' },
  stealth: { icon: '🤫', name: 'Тиша', desc: 'прибульцям важче помітити бійця', grow: 'ходи непоміченим поруч із ворогом', need: 4, color: '#8a7ad8' },
};

export const baseAttrs = (): Attrs => ({ aim: 5, sta: 5, tough: 5, alert: 5, stealth: 5 });
/** Новий боєць: 3–7 у кожній, клас додає +1 до своєї. */
export function rollAttrs(r: () => number, cls?: string): Attrs {
  const a = baseAttrs();
  for (const k of ATTR_IDS) a[k] = 3 + Math.floor(r() * 5);
  const fav: AttrId | undefined = cls === 'sniper' ? 'aim' : cls === 'assault' ? 'sta' : cls === 'medic' ? 'alert' : cls === 'engineer' ? 'tough' : undefined;
  if (fav) a[fav] = Math.min(10, a[fav] + 1);
  return a;
}

/** Вплив характеристик на бійця в бою (після спорядження). */
export function applyAttrs(u: Unit, a: Attrs) {
  u.attr = a;
  u.aim += (a.aim - 5) * 3;
  const hp = Math.round((a.tough - 5) / 2.5); u.maxHp += hp; u.hp = Math.max(1, u.hp + hp);
  u.bleedRes = Math.max(-0.3, Math.min(0.8, (u.bleedRes ?? 0) + (a.tough - 5) * 0.04));
  u.sightBonus = (u.sightBonus ?? 0) + (a.alert >= 8 ? 1 : a.alert <= 2 ? -1 : 0);
  u.stealth = Math.max(0, Math.min(0.6, (u.stealth ?? 0) + (a.stealth - 5) * 0.03));
  u.staDrain = 1 - (a.sta - 5) * 0.06;
  u.staRegen = (u.staRegen ?? 0) + (a.sta - 5) * 0.06;
}

const bump = (u: Unit, i: number, n = 1) => { const g = (u.gx ??= [0, 0, 0, 0, 0]); g[i] += n; };
export const growHit = (u: Unit) => { if (u.team === 'human') bump(u, 0); };
export const growWound = (u: Unit) => { if (u.team === 'human' && u.hp > 0) bump(u, 2); };

/** Раз на хід / пульс: рух, помічені прибульці, непомітність поруч із ворогом. */
export function growTick(s: GameState) {
  const hs = living(s, 'human'), as = living(s, 'alien');
  for (const h of hs) {
    if (h.lx !== undefined && h.ly !== undefined) bump(h, 1, Math.min(12, Math.hypot(h.x - h.lx, h.y - h.ly)));
    h.lx = h.x; h.ly = h.y;
    if (!h.down && as.some(a => Math.hypot(a.x - h.x, a.y - h.y) <= 10)
      && !as.some(a => Math.hypot(h.x - a.x, h.y - a.y) <= (isNight(s) ? 8 : ALERT_SIGHT) * (1 - stealthOf(h)) && los(s, a, h))) bump(h, 4);
  }
  const seen = (s.spotIds ??= []);
  for (const a of as) {
    if (seen.includes(a.id) || !s.vis?.[a.y]?.[a.x]) continue;
    let best: Unit | undefined, bd = 1e9;
    for (const h of hs) { const d = Math.hypot(a.x - h.x, a.y - h.y); if (d < bd && d <= sightOf(s, h) && los(s, h, a)) { bd = d; best = h; } }
    if (best) { seen.push(a.id); bump(best, 3); }
  }
}

/** Після успішної місії: до двох характеристик +1 (чим вище значення, тим більше треба). */
export function growAfter(sol: Soldier, u: Unit): string[] {
  const a = (sol.attr ??= baseAttrs()), g = u.gx ?? [0, 0, 0, 0, 0];
  const r = ATTR_IDS.map((k, i) => ({ k, q: g[i] / (ATTRS[k].need * (1 + Math.max(0, a[k] - 5) * 0.25)) }))
    .filter(x => x.q >= 1 && a[x.k] < 10).sort((x, y) => y.q - x.q).slice(0, 2);
  return r.map(({ k }) => { a[k] += 1; return `${ATTRS[k].icon} ${a[k] - 1}→${a[k]}`; });
}
