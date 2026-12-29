import { weatherNow } from './weather';
import { bldgAt, coverAt, flOf, sagBuilding } from './floors';
import { nightAmount } from './tod';
import { openDoorAt } from './doors';
import { autoPickup, encumbrance, randomWeapon } from './inventory';
import { cellKind, partX, wallKey } from '../render/buildings';
import type { GameState, LaunchKind, Stance, Unit } from './types';
import { houseType, isWreck } from './types';
import { catOf, SPEC } from './catalog';
import { smokeTick, thermalAt } from './smoke';
import { isAlienWeapon, WEAPONS } from './weapons';

export interface ShotResult {
  attackerId: number;
  targetId: number;
  hit: boolean;
  dmg: number;
  chance: number;
  killed: boolean;
  reaction: boolean;
  wound?: 'bleed' | 'fracture';
  part?: BodyPart;
  alerted?: number[];
  suppress?: boolean;
  psi?: boolean;
  melee?: boolean;
  flank?: boolean;
  downed?: boolean;
  peek?: { x: number; y: number }; // стрелок выглянул из укрытия в эту клетку и вернулся
  broken?: { x: number; y: number };
  why?: string; // промах бійця: що найбільше знизило шанс
}

/** Детерминированный генератор (mulberry32) — состояние хранится в GameState.rng. */
export function rand(s: { rng: number }): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const living = (s: GameState, team?: Unit['team']) =>
  s.units.filter(u => u.hp > 0 && (!team || u.team === team));

export function log(s: GameState, msg: string) {
  s.log.push(msg);
  if (s.log.length > 120) s.log.shift(); // довша історія для журналу з фільтром
}

/** Линия видимости (Bresenham): полное укрытие блокирует, половинное — нет. */
export function los(s: GameState, a: { x: number; y: number; fl?: number }, b: { x: number; y: number; fl?: number }): boolean {
  let x = a.x, y = a.y;
  const la = s.height[a.y][a.x], lb = s.height[b.y][b.x];
  const fa = flOf(a), fb = flOf(b), multi = fa > 0 || fb > 0;
  const dx = Math.abs(b.x - x), dy = Math.abs(b.y - y), tot = Math.max(1, dx + dy);
  const sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1;
  let err = dx - dy, k = 0;
  while (x !== b.x || y !== b.y) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; k++; }
    if (e2 < dx) { err += dx; y += sy; k++; }
    if (x === b.x && y === b.y) break;
    if (s.smokes?.length && s.smokes.some(m => m.x === x && m.y === y)) return false; // дым
    if (multi) { // этажи: уровень луча меняется от стрелка к цели; стены зданий — по этажам, лес сверху не мешает
      const rf = k / tot < 0.5 ? fa : fb;
      if (rf > 0) { if (coverAt(s, x, y, rf) === 'full') return false; continue; }
    }
    const lv = s.height[y][x];
    if (lv > Math.max(la, lb)) return false; // холм закрывает обзор
    if (s.cover[y][x] === 'full' && lv >= la) return false; // полное укрытие, если стрелок не выше
  }
  return true;
}

/** Укрытие, защищающее цель от стрелка (рядом с целью, со стороны стрелка). */
export function coverSource(s: GameState, shooter: Unit, target: Unit): { bonus: number; x: number; y: number; trench?: boolean } | null {
  let best: { bonus: number; x: number; y: number; trench?: boolean } | null = null;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cx = target.x + dx, cy = target.y + dy;
    if (cx < 0 || cy < 0 || cx >= s.size || cy >= s.size) continue;
    const c = flOf(target) > 0 ? coverAt(s, cx, cy, flOf(target)) : s.cover[cy][cx];
    if (c === 'none') continue;
    if ((shooter.x - target.x) * dx + (shooter.y - target.y) * dy <= 0) continue;
    const bonus = c === 'full' ? 40 : 20;
    if (!best || bonus > best.bonus) best = { bonus, x: cx, y: cy };
  }
  // окоп даёт укрытие со всех сторон (как среднее между половинным и полным)
  if (s.trenches.some(tr => tr.x === target.x && tr.y === target.y) && (!best || best.bonus < 30)) best = { bonus: 30, x: target.x, y: target.y, trench: true };
  if (!best && flOf(target) === 0 && craterAt(s, target.x, target.y)) best = { bonus: CRATER_COVER, x: target.x, y: target.y, trench: true }; // вирва — слабке, зате з усіх боків
  return best;
}

/** Фланг: у цели есть укрытие рядом, но не со стороны стрелка — выстрел точнее (+10%), цель теряет мораль. */
export function isFlanked(s: GameState, a: Unit, t: Unit): boolean {
  if (coverSource(s, a, t)) return false;
  const near = ([dx, dy]: number[]) => { const x = t.x + dx, y = t.y + dy; return x >= 0 && y >= 0 && x < s.size && y < s.size && coverAt(s, x, y, flOf(t)) !== 'none'; }; // укриття — на поверсі цілі
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(near) && Math.hypot(a.x - t.x, a.y - t.y) >= 2;
}

export const coverBonus = (s: GameState, shooter: Unit, target: Unit) => coverSource(s, shooter, target)?.bonus ?? 0;

/** Шанс попадания, % — или null, если выстрел невозможен. */
/** Складники шансу влучити — той самий розрахунок, що й hitChance, але з підписами для гравця. */
export function hitParts(s: GameState, a: Unit, t: Unit, reaction = false, bonus = 0): [string, number][] | null {
  const P: [string, number][] = [];
  return calcHit(s, a, t, reaction, bonus, P) === null ? null : P;
}
/** Сума складників; out — якщо треба підписи (без нього нічого не виділяє: ШІ кличе це тисячі разів). */
function calcHit(s: GameState, a: Unit, t: Unit, reaction: boolean, bonus: number, out?: [string, number][]): number | null {
  if (a.ammo <= 0 || a.hp <= 0 || t.hp <= 0 || a.team === t.team) return null;
  const dist = Math.hypot(a.x - t.x, a.y - t.y);
  if (dist > a.range || !los(s, a, t) || !canFire(a)) return null;
  const cat = catOf(a.weapon), onRest = !!a.brace && bracedAt(s, a, t.x, t.y);
  let sum = a.aim; out?.push(['Влучність бійця', a.aim]);
  const add = (l: string, v: number) => { if (v) { v = Math.round(v); sum += v; out?.push([l, v]); } };
  add('Укриття цілі', -coverBonus(s, a, t));
  add('Відстань понад прицільну', -Math.max(0, dist - a.falloffFrom) * a.falloff);
  add('Постріл із засідки', reaction ? -10 : 0);
  add('Перелом', a.fracture ? -20 : 0);
  add('Поранена рука', a.team === 'alien' && hurtN(a, 'arm') === 1 ? -15 : 0);
  add('Ціль не насторожі', t.team === 'alien' && !t.alert ? 15 : 0);
  add('Вміння', bonus);
  add('Під придушенням', a.suppressed ? -suppPen(a) : 0);
  add('Висота', heightBonus(s, a, t));
  { const w = weatherNow(s); add('Дощ', w === 'rain' ? -5 : 0); add('Сніг', w === 'snow' && dist > 6 ? -3 : 0); add('Туман', w === 'fog' && dist > 5 ? -8 : 0); }
  add('Втома', a.team === 'human' && (a.sta ?? 100) < 30 ? -Math.round((30 - (a.sta ?? 100)) / 2) : 0);
  add('Перевантаження', -Math.round(encumbrance(a) * 8));
  add('Наколінники', a.stance === 'kneel' || a.stance === 'prone' ? a.kneelAim ?? 0 : 0);
  add('Віддача', a.team === 'human' ? -Math.round(a.rec ?? 0) : 0);
  add('Ціль лежить/присіла', -stanceDefense(a, t));
  add(a.stance === 'prone' ? 'Лежачи' : 'З коліна', a.stance === 'kneel' ? 5 : a.stance === 'prone' ? 10 : 0);
  add(cat === 'mg' ? 'Кулемет: позиція' : 'Пістолет: дистанція', cat === 'mg' ? (a.stance === 'prone' || onRest ? 10 : a.stance === 'kneel' ? 4 : -6) : cat === 'pistol' ? (dist <= 3 ? 10 : dist > 7 ? -6 : 0) : 0);
  add('Сошки на упорі', onRest ? BRACE_AIM : 0);
  add('Фланг', a.team === 'human' && isFlanked(s, a, t) ? 10 : 0);
  return sum;
}

export function hitChance(s: GameState, a: Unit, t: Unit, reaction = false, bonus = 0): number | null {
  const sum = calcHit(s, a, t, reaction, bonus);
  return sum === null ? null : Math.round(Math.min(95, Math.max(5, sum)));
}

const has = (u: Unit, t: string) => (u.traits as string[]).includes(t) || (u.perks as string[]).includes(t) || u.cls === t;
export const panicAt = (_u: Unit) => -1; // мораль вимкнено: паніки немає
/** Штраф влучності під придушенням: холоднокровний/сталеві нерви — менше, боягуз — більше. */
export const suppPen = (u: Unit) => (has(u, 'stoic') || has(u, 'nerve') ? 10 : has(u, 'coward') ? 35 : has(u, 'veteran') ? 18 : 25);
const moraleFactor = (u: Unit) => (has(u, 'coward') ? 1.5 : 1) * (has(u, 'veteran') ? 0.7 : 1) * (has(u, 'nerve') ? 0.75 : 1);

function shift(u: Unit, d: number) {
  u.morale = Math.min(100, Math.max(0, Math.round(u.morale + (d < 0 ? d * moraleFactor(u) : d))));
}

/** Части тела бойца: голова — мгновенная смерть, торс — медлительность, руки — оружие, ноги — движение. */
export type BodyPart = 'head' | 'torso' | 'armL' | 'armR' | 'legL' | 'legR';
export const PART_NAME: Record<BodyPart, string> = { head: 'голова', torso: 'тіло', armL: 'ліва рука', armR: 'права рука', legL: 'ліва нога', legR: 'права нога' };
export const hurtN = (u: Unit, k: 'arm' | 'leg') => (u.hurt ?? []).filter(p => p.startsWith(k)).length;
export const torsoHurt = (u: Unit) => (u.hurt ?? []).includes('torso');
/** Раненая рука: двуручное нельзя (пистолет — можно); обе — стрелять нельзя совсем. */
export const canFire = (u: Unit) => u.team !== 'human' ? hurtN(u, 'arm') < 2 : (hurtN(u, 'arm') === 0 || (hurtN(u, 'arm') === 1 && catOf(u.weapon) === 'pistol')); // пришелец с одной раненой рукой стреляет хуже, с двумя — не может
export const immobile = (u: Unit) => hurtN(u, 'leg') >= 2;
/** Множитель медлительности: торс ×1.4, одна нога ×2. */
export const slowMul = (u: Unit) => !u ? 1 : (torsoHurt(u) ? 1.4 : 1) * (hurtN(u, 'leg') === 1 ? 2 : 1);
export function rollPart(s: GameState): BodyPart {
  const r = rand(s);
  return r < 0.06 ? 'head' : r < 0.5 ? 'torso' : r < 0.62 ? 'armL' : r < 0.74 ? 'armR' : r < 0.87 ? 'legL' : 'legR';
}
export function maimed(u: Unit, p: BodyPart) { if (p === 'head') return; const h = (u.hurt ??= []); if (!h.includes(p)) h.push(p); }

export const moveRange = (u: Unit) => immobile(u) ? 0 : Math.min(u.stance === 'prone' ? 2 : 99, Math.max(1, Math.ceil((u.move - (u.fracture ? 2 : 0)) / (hurtN(u, 'leg') === 1 ? 2 : 1)))); // лёжа — ползком не больше 2 клеток

export function faceToward(u: Unit, x: number, y: number) {
  if (x !== u.x || y !== u.y) u.facing = Math.atan2(x - u.x, y - u.y);
}

/** Авто-реакції бійців (лягти під вогнем); гравець може вимкнути в налаштуваннях. */
export const autoReact = { on: (() => { try { return localStorage.getItem('ap_autoreact') !== '0'; } catch { return true; } })() };
export function setAutoReact(on: boolean) { autoReact.on = on; try { localStorage.setItem('ap_autoreact', on ? '1' : '0'); } catch { /* */ } }

/** Пробити стіну, вікно чи двері першого поверху так, щоб модель будинку збігалася з кліткою. Кути й перегородки не ламаються. */
function breakWall(s: GameState, x: number, y: number): boolean {
  if (s.look[y][x] === 'door') return openDoorAt(s, x, y, true);
  const sp = s.bldgs![bldgAt(s, x, y)], k = wallKey(sp, x - sp.x!, y - sp.y!); if (!k) return false;
  (sp.broken ??= []).push(`0${k.side}${k.idx}`); sp.rev = (sp.rev ?? 0) + 1; s.cover[y][x] = 'none'; s.look[y][x] = '';
  return true;
}

export function shoot(s: GameState, a: Unit, t: Unit, reaction = false, bonus = 0): ShotResult {
  faceToward(a, t.x, t.y);
  if (a.team === 'human' && t.team === 'alien') (s.aiMem ??= {})[a.id] = { x: a.x, y: a.y, t: s.turnNo }; // вспышка выстрела выдаёт позицию
  if (a.team === 'human') (s.noise ??= []).push({ x: a.x, y: a.y, r: noiseOf(a) }); // выстрел слышно (глушитель и оружие меняют радиус): ближайшие лагеря просыпаются
  const chance = hitChance(s, a, t, reaction, bonus) ?? 0;
  const parts = a.team === 'human' ? hitParts(s, a, t, reaction, bonus) : null; // до витрати набою: для підказки «чому промах»
  a.ammo -= 1;
  if (!reaction) a.ap -= 1;
  if (a.team === 'alien' && !s.revealed.includes(a.id)) s.revealed.push(a.id);
  const hit = rand(s) * 100 < chance;
  let dmg = hit ? a.dmg[0] + Math.floor(rand(s) * (a.dmg[1] - a.dmg[0] + 1)) : 0;
  const wd = WEAPONS[a.weapon], pen = a.team === 'human' ? wd?.pen ?? 0 : 0;
  if (hit && a.team === 'human' && (a.burst ?? 1) >= 4 && Math.hypot(a.x - t.x, a.y - t.y) <= a.falloffFrom) dmg += 1; // плотная очередь вблизи
  if (hit && t.cut > 0) dmg = Math.max(1, dmg - Math.max(0, t.cut - pen)); // пробитие брони
  if (hit && t.team === 'human' && t.hcut && rand(s) * 100 < t.hcut && dmg > 1) dmg -= 1; // каска гасит часть удара
  if (a.team === 'human') a.rec = Math.min(24, (a.rec ?? 0) + (wd?.recoil ?? 5) * (a.brace && bracedAt(s, a, t.x, t.y) ? 0.3 : a.stance === 'prone' ? 0.5 : a.stance === 'kneel' ? 0.75 : 1)); // отдача копится
  if (autoReact.on && t.team === 'human' && t.hp > 0 && t.stance === 'stand' && !t.dest && !t.queue?.length && !t.route) { t.stance = 'prone'; t.autoProne = true; log(s, `${t.name} лягає під вогнем.`); } // під вогнем нерухомий боєць одразу лягає (природна реакція)
  const flank = isFlanked(s, a, t);
  const hp0 = t.hp;
  if (a.team === 'human') { a.st = a.st ?? [0, 0, 0]; a.st[0]++; if (hit) { a.st[1]++; a.st[2] += Math.min(dmg, t.hp); } } // статистика бою: постріли, влучання, шкода
  t.hp = Math.max(0, t.hp - dmg);
  let downed = false, headSave = false;
  if (hit && t.team === 'human' && t.hp <= 0 && !t.revived && rand(s) < 0.6) { // не гибнет сразу: падает, его можно поднять за 3 хода
    t.hp = 1; t.down = true; t.bleedOut = 3; t.revived = true; t.stance = 'prone'; t.overwatch = false; downed = true;
  }
  let part: BodyPart | undefined;
  if (hit) { // зоны поражения — у всех, и у бойцов, и у пришельцев
    part = rollPart(s);
    if (part === 'head') {
      if (t.team === 'human' && t.hcut && rand(s) * 100 < t.hcut) part = 'torso'; // каска уводит пулю
      else if (hp0 >= t.maxHp && t.hp > 0) { headSave = true; t.hp = Math.max(1, t.hp - dmg); if (a.team === 'human') a.st![2] += hp0 - t.hp - dmg; dmg = hp0 - t.hp; if (t.team === 'human') t.bleeding = true; } // с полного здоровья — тяжёлое ранение, не смерть
      else { t.hp = 0; t.down = false; downed = false; }
    } else if (t.hp > 0) maimed(t, part);
  }
  const killed = hit && t.hp <= 0;
  if (flank && t.team === 'human' && a.team === 'alien') shift(t, -3);
  const alerted = a.team === 'human' ? raiseAlert(s, a.x, a.y, Math.max(4, Math.round(noiseOf(a) * 0.6))) : undefined; // выстрел слышно
  let wound: ShotResult['wound'];
  if (t.team === 'human') {
    if (hit && !killed) {
      shift(t, -10);
      const roll = rand(s);
      if (roll < 0.25 * (1 - (t.bleedRes ?? 0)) && !t.bleeding) { t.bleeding = true; wound = 'bleed'; }
      else if (roll >= 0.25 && roll < 0.45 && !t.fracture) { t.fracture = true; wound = 'fracture'; }
    } else if (!hit) shift(t, -4); // давление: пули свистят рядом
    if (killed) living(s, 'human').forEach(h => shift(h, -15));
  } else if (killed) {
    shift(a, 8);
    a.kills += 1; streak(s, a); if (a.team === 'human' && flOf(a) > 0) s.upKills = (s.upKills ?? 0) + 1; // «Із висоти»: рахуємо й постріли, не лише ближній бій
    living(s, 'human').forEach(h => shift(h, 4));
  }
  let broken: ShotResult['broken'];
  if (a.kind === 'heavy') {
    const cs = coverSource(s, a, t);
    if (cs && !cs.trench && s.look[cs.y][cs.x] === 'car') igniteCar(s, cs.x, cs.y, a.id); // авто не ламається, а загоряється
    else if (cs && !cs.trench && bldgAt(s, cs.x, cs.y) >= 0) { if (flOf(t) === 0 && breakWall(s, cs.x, cs.y)) broken = { x: cs.x, y: cs.y }; } // стіна будинку: пробоїна й на моделі; нижній поверх під ціллю згори не чіпаємо
    else if (cs && !cs.trench && flOf(t) === 0 && s.look[cs.y][cs.x] !== 'rock' && s.look[cs.y][cs.x] !== 'well' && s.look[cs.y][cs.x] !== 'house' && s.look[cs.y][cs.x] !== 'ship') { s.cover[cs.y][cs.x] = 'none'; broken = { x: cs.x, y: cs.y }; }
  }
  const ptxt = part ? ` [${PART_NAME[part]}${part === 'head' && headSave ? ' — важке поранення' : part === 'head' && killed ? ' — смерть' : part !== 'head' && part !== 'torso' ? (part.startsWith('arm') ? ' — рука виведена' : ' — нога виведена') : part === 'torso' ? ' — уповільнення' : ''}]` : '';
  const wtxt = ptxt + (wound === 'bleed' ? ', кровотеча' : wound === 'fracture' ? ', перелом' : '');
  const btxt = broken ? ' Укриття зруйновано.' : '';
  const why = !hit && parts ? parts.filter(p => p[1] < 0).sort((x, y) => x[1] - y[1]).slice(0, 2).map(p => `${p[0].toLowerCase()} ${p[1]}`).join(', ') || undefined : undefined;
  log(s, `${reaction ? '[Засідка] ' : ''}${a.name} → ${t.name}: ${hit ? `−${dmg} HP${killed ? ', вбито' : ''}${downed ? ', важко поранений — упав' : ''}${wtxt}` : 'повз'} (${chance}%${why ? `; заважало: ${why}` : ''})${flank ? ' · фланг' : ''}${btxt}`);
  checkEnd(s);
  return { attackerId: a.id, targetId: t.id, hit, dmg, chance, killed, reaction, wound, part, broken, alerted, flank, downed, why };
}

/** Реакция overwatch бойцов на движущегося пришельца. */
export function reactions(s: GameState, mover: Unit): ShotResult[] {
  const out: ShotResult[] = [];
  for (const h of living(s, 'human')) {
    if (mover.hp <= 0) break;
    if (!h.overwatch || WEAPONS[h.weapon].launch || !isVisible(s, mover) || hitChance(s, h, mover, true) === null) continue;
    h.overwatch = false;
    out.push(shoot(s, h, mover, true));
  }
  return out;
}

/** Можно ли поставить мешки с песком на клетку (до 2 клеток от бойца, 1 AP и 1 материал). */
export function canBuildBags(s: GameState, u: Unit, x: number, y: number): boolean {
  if ((s.mats ?? 0) < 1 || u.ap < 1 || u.down) return false;
  if (Math.hypot(u.x - x, u.y - y) > 2.3 || x < 1 || y < 1 || x >= s.size - 1 || y >= s.size - 1) return false;
  if (s.cover[y][x] !== 'none' || s.terrain[y][x] !== 'ground' || s.trenches.some(t => t.x === x && t.y === y)) return false;
  if (s.units.some(v => v.hp > 0 && v.x === x && v.y === y) || s.barrels.some(b => b.x === x && b.y === y) || s.beacons.some(b => b.x === x && b.y === y)) return false;
  return true;
}
export function buildBags(s: GameState, u: Unit, x: number, y: number): boolean {
  if (!canBuildBags(s, u, x, y)) return false;
  u.ap -= 1; s.mats = (s.mats ?? 0) - 1; u.overwatch = false;
  s.cover[y][x] = 'half'; s.look[y][x] = 'bags';
  log(s, `${u.name} викладає мішки з піском.`);
  return true;
}

/** Трофеї: с убитого пришельца с шансом падает боезапас, граната или материалы; боец, вставший на клетку, их подбирает. */
function lootTick(s: GameState) {
  s.loot ??= [];
  for (const a of s.units) {
    if (a.hp > 0 || a.looted) continue;
    if (a.team === 'alien') {
      a.looted = true;
      if (rand(s) < 0.3) s.loot.push({ x: a.x, y: a.y, kind: rand(s) < 0.6 ? 'mat' : 'kit', n: 1 }); // уламки броні (матеріали) або їхня аптечка; людських магазинів і гранат у прибульців немає
      if (rand(s) < (a.kind === 'sniper' || a.kind === 'heavy' || a.kind === 'commander' ? 0.45 : 0.3)) { // власна зброя прибульця: бластер, імпульсна, лазер, плазма
        const w = a.kind === 'sniper' ? 'laser' : a.kind === 'heavy' ? 'plasma' : a.kind === 'commander' || a.kind === 'psi' ? 'blaster' : 'pulse';
        s.loot.push({ x: a.x, y: a.y, kind: 'wpn', n: 1, w, ammo: Math.max(1, Math.ceil(WEAPONS[w].ammo * 0.6)) });
      }
    } else { // снаряжение павшего бойца остаётся на теле
      a.looted = true;
      s.loot.push({ x: a.x, y: a.y, kind: 'wpn', n: 1, w: a.weapon, ammo: a.ammo });
      if (a.sec) s.loot.push({ x: a.x, y: a.y, kind: 'wpn', n: 1, w: a.sec, ammo: a.secAmmo });
      if (a.mags > 0) s.loot.push({ x: a.x, y: a.y, kind: 'mag', n: a.mags });
      if (a.grenades > 0) s.loot.push({ x: a.x, y: a.y, kind: 'gren', n: a.grenades });
    }
  }
  for (const u of s.units) { if (u.team === 'human' && u.hp > 0) autoPickup(s, u); }
}

export function checkEnd(s: GameState) {
  lootTick(s);
  const humans = living(s, 'human');
  if (humans.length === 0) { s.status = 'lost'; return; }
  const z = s.zone;
  const clock = s.rt?.clock ?? 0;
  if (s.scn === 'bomb') { // заряд: после закладки — запал; кто в радиусе 6 при взрыве, гибнет
    if (!s.fuse) return;
    if (clock < s.fuse.at) return;
    const f = s.fuse; s.fuse = undefined;
    for (const h of humans) if (Math.hypot(h.x - f.x, h.y - f.y) <= 6) { h.hp = 0; log(s, `${h.name} загинув у вибуху.`); }
    for (const a of living(s, 'alien')) if (Math.hypot(a.x - f.x, a.y - f.y) <= 6) a.hp = 0;
    log(s, 'Будівля підірвана!'); (s.noise ??= []).push({ x: f.x, y: f.y, r: 30 });
    s.status = living(s, 'human').length ? 'won' : 'lost'; return;
  }
  if (s.scn === 'raid') {
    if (!(s.loot ?? []).some(l => l.raid)) { s.status = 'won'; return; }
    if (s.raidUntil !== undefined && clock >= s.raidUntil) { log(s, 'Час вийшов — склад не винесено!'); s.status = 'lost'; }
    return;
  }
  if (s.scn === 'ambush') {
    const ex = s.exitPt;
    if (ex && living(s, 'alien').some(a => Math.hypot(a.x - ex.x, a.y - ex.y) <= 2.5)) { log(s, 'Колона прорвалася!'); s.status = 'lost'; return; }
    if (!living(s, 'alien').length) s.status = 'won';
    return;
  }
  if (s.objective === 'extract' && z && s.scn === 'escort') { if (humans.every(h => h.x >= z.x && h.x < z.x + z.w && h.y >= z.y && h.y < z.y + z.h)) s.status = 'won'; return; }
  if (s.objective === 'hold' || s.objective === 'defend') { if (s.turnNo > s.holdTurns) s.status = 'won'; return; }
  if (s.objective === 'assassinate') { if (!living(s, 'alien').some(a => a.kind === 'commander')) s.status = 'won'; return; }
  if (s.objective === 'rescue' && s.captives) {
    for (const c of s.captives) if (!c.saved && humans.some(h => Math.hypot(h.x - c.x, h.y - c.y) <= 1.6 && flOf(h) === (c.fl ?? 0))) { c.saved = true; s.mats = (s.mats ?? 0) + 2; log(s, `Полоненого звільнено! (${s.captives.filter(q => q.saved).length}/${s.captives.length})`); }
    if (s.captives.every(c => c.saved)) {
      if (s.scn === 'escort') { // бранця звільнено: тривога, і всім до точки евакуації
        s.objective = 'extract'; s.zone = { x: (s.size >> 1) - 5, y: s.size - 9, w: 10, h: 6 };
        for (const a of living(s, 'alien')) { a.alert = true; a.dormant = false; }
        log(s, 'Бранця звільнено! Тривога! Усім до точки евакуації (зелена зона на півдні).');
      } else s.status = 'won';
    }
    return;
  }
  if (s.objective === 'sabotage') { if (s.beacons.length > 0 && s.beacons.every(b => b.done)) s.status = 'won'; return; }
  if (s.huge) { if (!living(s, 'alien').some(a => (a.grp ?? 0) < 500)) s.status = 'won'; return; } // огромный лес: победа, когда зачищены все лагеря (ямы — по желанию)
  if (living(s, 'alien').length === 0) s.status = 'won';
  else if (s.objective === 'extract' && z && humans.every(h => h.x >= z.x && h.x < z.x + z.w && h.y >= z.y && h.y < z.y + z.h)) s.status = 'won';
}

/** Стрейф: если прямой линии огня нет, боец на шаг в сторону выглядывает из-за укрытия, стреляет и возвращается. */
export function peekTile(s: GameState, a: Unit, t: Unit): { x: number; y: number; chance: number } | null {
  if (a.ammo <= 0 || a.hp <= 0 || t.hp <= 0 || a.team === t.team || a.down) return null;
  const da = Math.hypot(a.x - t.x, a.y - t.y); if (da > a.range + 1.5 || !canFire(a)) return null; // і з сусідньої клітинки не дістати
  const fl = flOf(a), bi = fl > 0 ? bldgAt(s, a.x, a.y) : -1; // нагорі — стіни свого поверху, і за межі будинку не ступити
  let best: { x: number; y: number; chance: number } | null = null, gh: Unit | null = null; // одна копія стрільця на всі клітинки: ШІ кличе це тисячі разів
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const x = a.x + dx, y = a.y + dy;
    if (x < 0 || y < 0 || x >= s.size || y >= s.size || coverAt(s, x, y, fl) !== 'none' || s.terrain[y][x] === 'water' || (fl > 0 && bldgAt(s, x, y) !== bi)) continue;
    if (Math.hypot(x - t.x, y - t.y) > da + 0.3) continue; // назад не выглядывают
    if (Math.abs(s.height[y][x] - s.height[a.y][a.x]) > 1 || s.units.some(u => u.hp > 0 && u.x === x && u.y === y && flOf(u) === fl)) continue;
    if (dx && dy && (coverAt(s, x, a.y, fl) === 'full' || coverAt(s, a.x, y, fl) === 'full')) continue; // по диагонали сквозь угол не выглянуть
    gh ??= { ...a }; gh.x = x; gh.y = y;
    const c = hitChance(s, gh, t);
    if (c !== null && (!best || c > best.chance)) best = { x, y, chance: c };
  }
  return best;
}
export function peekShot(s: GameState, a: Unit, t: Unit): ShotResult | null {
  const pk = peekTile(s, a, t);
  if (!pk) return null;
  const home = { x: a.x, y: a.y }, homeFace = a.facing;
  a.x = pk.x; a.y = pk.y;
  const r = shoot(s, a, t);
  a.x = home.x; a.y = home.y;
  if (a.hp > 0) a.facing = homeFace;
  return { ...r, peek: { x: pk.x, y: pk.y } };
}

/** Ближний бой: цель в соседней клетке. 1 AP, без патронов, тихо (шум в радиусе 3). */
export function canMelee(a: Unit, t: Unit): boolean {
  return a.hp > 0 && t.hp > 0 && a.team !== t.team && a.ap > 0 && flOf(a) === flOf(t) && Math.max(Math.abs(a.x - t.x), Math.abs(a.y - t.y)) <= 1;
}
export function melee(s: GameState, a: Unit, t: Unit): ShotResult {
  faceToward(a, t.x, t.y);
  a.ap -= 1; a.overwatch = false;
  const chance = Math.max(10, 80 + (a.cls === 'assault' ? 5 : 0) - (a.fracture ? 20 : 0) + (t.stance === 'prone' ? 10 : 0));
  const hit = rand(s) * 100 < chance;
  let dmg = hit ? 1 + Math.floor(rand(s) * 2) + (a.cls === 'assault' ? 1 : 0) : 0;
  if (hit && t.cut > 0) dmg = Math.max(1, dmg - t.cut);
  t.hp = Math.max(0, t.hp - dmg);
  const killed = hit && t.hp <= 0;
  if (a.team === 'human') { raiseAlert(s, a.x, a.y, 3); if (killed) { a.kills += 1; streak(s, a); if (flOf(a) > 0) s.upKills = (s.upKills ?? 0) + 1; living(s, 'human').forEach(h => shift(h, 4)); } }
  log(s, `${a.name} б’є в ближньому бою ${t.name}: ${hit ? `−${dmg} HP${killed ? ', вбито' : ''}` : 'повз'} (${chance}%)`);
  checkEnd(s);
  return { attackerId: a.id, targetId: t.id, hit, dmg, chance, killed, reaction: false, melee: true };
}

/** Поднять упавшего соседа: 1 AP, он встаёт на колено с 2 HP. */
export const canRevive = (a: Unit, t: Unit) => a.hp > 0 && a.ap > 0 && !a.down && t.hp > 0 && !!t.down && a.team === t.team && flOf(a) === flOf(t) && Math.max(Math.abs(a.x - t.x), Math.abs(a.y - t.y)) <= 1;
export function revive(s: GameState, a: Unit, t: Unit): boolean {
  if (!canRevive(a, t)) return false;
  a.ap -= 1; a.overwatch = false;
  t.down = false; t.bleedOut = 0; t.hp = Math.min(t.maxHp, 2); t.stance = 'kneel'; t.morale = Math.min(100, t.morale + 10);
  log(s, `${a.name} піднімає ${t.name}.`);
  return true;
}

/** Дым: 3×3 клетки на 2 хода, закрывает обзор и линию огня. 1 AP и 1 гранату. */
export function throwSmoke(s: GameState, u: Unit, x: number, y: number) {
  faceToward(u, x, y);
  u.grenades -= 1; u.ap -= 1; u.overwatch = false;
  s.aiming = null; s.smokeMode = false;
  s.smokes ??= [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = x + dx, cy = y + dy;
    if (cx < 0 || cy < 0 || cx >= s.size || cy >= s.size || s.terrain[cy][cx] === 'water') continue;
    s.smokes.push({ x: cx, y: cy, ttl: 2 });
  }
  log(s, `${u.name} ставить димову завісу.`);
}

/** Overwatch пришельцев: выстрел по бойцу, пробегающему через их сектор. */
export function alienReactions(s: GameState, mover: Unit): ShotResult[] {
  const out: ShotResult[] = [];
  for (const a of living(s, 'alien')) {
    if (a.dormant) continue;
    if (mover.hp <= 0) break;
    if (!a.overwatch || hitChance(s, a, mover, true) === null) continue;
    a.overwatch = false;
    out.push(shoot(s, a, mover, true));
  }
  return out;
}

/** Реальний час: периодические эффекты (раз в «ход»): кровотечение, упавшие, паника, огонь, дым. */
export function humanPulse(s: GameState) {
  for (const a of living(s)) a.suppressed = false;
  tickFire(s);
  smokeTick(s);
  if (s.smokes) s.smokes = s.smokes.map(m => ({ ...m, ttl: m.ttl - 1 })).filter(m => m.ttl > 0);
  for (const u of living(s, 'human')) {
    if (u.down) {
      u.bleedOut = (u.bleedOut ?? 3) - 1;
      if (u.bleedOut <= 0) { u.hp = 0; u.down = false; log(s, `${u.name} не дочекався допомоги.`); living(s, 'human').forEach(h => { h.morale = Math.max(0, h.morale - 15); }); }
      else log(s, `${u.name} лежить безсилий (лишилося ${u.bleedOut} ходи).`);
      continue;
    }
    if (u.bleeding) {
      u.hp -= 1;
      log(s, `${u.name} стікає кров’ю (−1 HP).`);
      if (u.hp <= 0) { log(s, `${u.name} помер від крововтрати.`); living(s, 'human').forEach(h => { h.morale = Math.max(0, h.morale - 15); }); }
    }
  }
  checkEnd(s);
  for (const u of living(s, 'human')) {
    if (u.down) { u.panic = false; continue; } // непритомний не панікує
    const was = u.panic;
    u.panic = u.morale < panicAt(u);
    if (u.panic && !was) { u.cd = (u.cd ?? 0) + 6; u.morale = 40; u.dest = undefined; u.atk = undefined; log(s, `${u.name} у паніці й втрачає час.`); }
  }
}

/** Начало хода людей: кровотечение, паника, восстановление AP. */
export function startHumanTurn(s: GameState) {
  for (const a of living(s, 'alien')) a.suppressed = false;
  tickFire(s);
  smokeTick(s);
  if (s.smokes) s.smokes = s.smokes.map(m => ({ ...m, ttl: m.ttl - 1 })).filter(m => m.ttl > 0);
  for (const u of living(s, 'human')) {
    u.ap = Math.max(1, u.maxAp - (u.suppressed ? 1 : 0));
    u.overwatch = false;
    if (u.down) {
      u.ap = 0;
      u.bleedOut = (u.bleedOut ?? 3) - 1;
      if (u.bleedOut <= 0) {
        u.hp = 0; u.down = false;
        log(s, `${u.name} не дочекався допомоги.`);
        living(s, 'human').forEach(h => { h.morale = Math.max(0, h.morale - 15); });
      } else log(s, `${u.name} лежить безсилий (лишилося ${u.bleedOut} ходи).`);
      continue;
    }
    if (u.bleeding) {
      u.hp -= 1;
      log(s, `${u.name} стікає кров’ю (−1 HP).`);
      if (u.hp <= 0) {
        log(s, `${u.name} помер від крововтрати.`);
        living(s, 'human').forEach(h => { h.morale = Math.max(0, h.morale - 15); });
      }
    }
  }
  checkEnd(s);
  for (const u of living(s, 'human')) {
    u.panic = !u.down && u.morale < panicAt(u);
    if (u.panic) { u.ap = 0; u.morale = 40; log(s, `${u.name} у паніці й втрачає хід.`); }
  }
}

/** Перев’язка: тратит 1 AP и бинт; стопорит кровотечение и даёт +2 HP. */
/** Кого цей боєць може перев’язати зараз: себе чи сусіда на тому ж поверсі, з кровотечею або раною; найслабший перший. */
export function bandageTargets(s: GameState, medic: Unit): Unit[] {
  if (medic.ap <= 0 || medic.down || (s.medkits <= 0 && !has(medic, 'medic'))) return [];
  return living(s, 'human')
    .filter(h => (h.bleeding || (h.hurt?.length ?? 0) > 0) && flOf(h) === flOf(medic) && Math.abs(h.x - medic.x) + Math.abs(h.y - medic.y) <= 1)
    .sort((a, b) => a.hp - b.hp);
}

export function bandage(s: GameState, medic: Unit, target?: Unit): Unit | null {
  const ts = bandageTargets(s, medic);
  const t = (target && ts.includes(target)) ? target : ts[0];
  if (!t) return null;
  const pro = has(medic, 'medic');
  if (!pro) s.medkits -= 1;
  medic.ap -= 1;
  t.bleeding = false; if (t.hurt?.length) { const ord = ['legL', 'legR', 'armL', 'armR', 'torso']; t.hurt.sort((a, b) => ord.indexOf(a) - ord.indexOf(b)); t.hurt.shift(); } // шина/жгут: одна рана снята
  t.hp = Math.min(t.maxHp, t.hp + (pro ? 4 : 2) + (medic.healBonus ?? 0));
  log(s, `${medic.name} перев’язує ${t.name}.`);
  return t;
}

export function canPsi(a: Unit, t: Unit): boolean {
  return a.kind === 'psi' && a.hp > 0 && t.hp > 0 && t.team === 'human' && Math.hypot(a.x - t.x, a.y - t.y) <= a.range;
}

/** Псионіка не нужна линия огня: шанс зависит от черт цели. */
export function psiAttack(s: GameState, a: Unit, t: Unit): ShotResult {
  faceToward(a, t.x, t.y);
  const chance = Math.min(95, Math.max(15, 65 - (has(t, 'stoic') ? 25 : 0) - (has(t, 'veteran') ? 10 : 0) + (has(t, 'coward') ? 15 : 0)));
  a.ap -= 1;
  const hit = rand(s) * 100 < chance;
  if (!s.revealed.includes(a.id)) s.revealed.push(a.id);
  if (hit) t.suppressed = true;
  log(s, `${a.name} тисне на ${t.name}: ${hit ? 'придушений' : 'встояв'} (${chance}%)`);
  return { attackerId: a.id, targetId: t.id, hit, dmg: 0, chance, killed: false, reaction: false, psi: true };
}

export const SIGHT = 12;
/** Дальность зрения бойца: уночі 7 клеток, с ночным прицелом — 12. */
/** Ночь сейчас: явная погода или тёмное время суток при смене дня и ночи. */
export const isNight = (s: GameState) => s.todOn ? nightAmount(s.tod ?? 0.5) > 0.6 : weatherNow(s) === 'night'; // та сама ніч, що на екрані (раніше — лише примусова)
/** Радиус слышимости выстрела: у оружия свой, глушитель режет почти всё. */
export const noiseOf = (a: Unit) => a.supp ? 5 : (a.team === 'human' ? WEAPONS[a.weapon]?.noise ?? 22 : 22);
export const sightOf = (s: GameState, u: Unit) => (isNight(s) && !u.nvg ? 7 : weatherNow(s) === 'fog' ? 9 : SIGHT) + (u.sightBonus ?? 0); // туман — бачать на 9 клітин

/** Пересчёт зоны видимости бойцов (радиус + линия видимости) и карты исследованного. */
const visMarks = new WeakMap<GameState, number[]>();
/** Відбиток усього, від чого залежить огляд: бійці, рельєф і повні укриття довкола них, дим, дрон. NaN — боєць на поверсі (стіни будинку), тоді рахуємо щоразу. */
function visKey(s: GameState): number {
  const n = s.size; let k = 17;
  for (const h of s.units) {
    if (h.team !== 'human' || h.hp <= 0) continue;
    if (flOf(h) > 0) return NaN;
    const SR = sightOf(s, h), x1 = Math.min(n - 1, h.x + SR);
    k = Math.imul(k ^ (h.y * n + h.x), 16777619); k = Math.imul(k ^ SR, 16777619);
    for (let y = Math.max(0, h.y - SR); y <= Math.min(n - 1, h.y + SR); y++) {
      const c = s.cover[y], hh = s.height[y];
      for (let x = Math.max(0, h.x - SR); x <= x1; x++) k = Math.imul(k ^ (hh[x] * 2 + (c[x] === 'full' ? 1 : 0)), 16777619);
    }
  }
  for (const m of s.smokes ?? []) k = Math.imul(k ^ ((m.y * n + m.x) * 2 + (m.kind === 'thermal' ? 1 : 0)), 16777619);
  const dr = s.drone;
  return dr ? Math.imul(k ^ ((dr.y * n + dr.x) * 2 + ((s.rt?.clock ?? 0) < dr.until ? 1 : 0) + 1), 16777619) : k;
}
const visLast = new WeakMap<GameState, { key: number; vis: boolean[][] }>();
export function updateVision(s: GameState) {
  const n = s.size, key = visKey(s), last = visLast.get(s); // кличеться щокадру (rtTick): нічого не змінилося — сітка та сама
  if (last && last.key === key && last.vis === s.vis) { wakeTick(s); return; }
  if (s.huge) { // огромная карта: сетку не пересоздаём, чистим только прошлые отметки
    const prev = visMarks.get(s) ?? [];
    for (const k of prev) s.vis[(k / n) | 0][k % n] = false;
    const marks: number[] = [];
    for (const h of living(s, 'human')) {
      const SR = sightOf(s, h);
      for (let y = Math.max(0, h.y - SR); y <= Math.min(n - 1, h.y + SR); y++) {
        for (let x = Math.max(0, h.x - SR); x <= Math.min(n - 1, h.x + SR); x++) {
          if (!s.vis[y][x] && Math.hypot(x - h.x, y - h.y) <= SR && los(s, h, { x, y })) { s.vis[y][x] = true; s.seen[y][x] = true; marks.push(y * n + x); }
        }
      }
    }
    const dr = s.drone;
    if (dr && (s.rt?.clock ?? 0) < dr.until) { // дрон: всё в радиусе 24 видно без учёта леса
      for (let y = Math.max(0, dr.y - 24); y <= Math.min(n - 1, dr.y + 24); y++) for (let x = Math.max(0, dr.x - 24); x <= Math.min(n - 1, dr.x + 24); x++) {
        if (!s.vis[y][x] && Math.hypot(x - dr.x, y - dr.y) <= 24 && !thermalAt(s, x, y)) { s.vis[y][x] = true; s.seen[y][x] = true; marks.push(y * n + x); }
      }
    } else if (dr) s.drone = undefined;
    visMarks.set(s, marks); visLast.set(s, { key, vis: s.vis });
    wakeTick(s);
    return;
  }
  const vis = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  for (const h of living(s, 'human')) {
    const SR = sightOf(s, h);
    for (let y = Math.max(0, h.y - SR); y <= Math.min(n - 1, h.y + SR); y++) {
      for (let x = Math.max(0, h.x - SR); x <= Math.min(n - 1, h.x + SR); x++) {
        if (!vis[y][x] && Math.hypot(x - h.x, y - h.y) <= SR && los(s, h, { x, y })) vis[y][x] = true;
      }
    }
  }
  s.vis = vis; visLast.set(s, { key, vis });
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (vis[y][x]) s.seen[y][x] = true;
  wakeTick(s);
}

/** Засады: пришельцы в лагерях и ямах спят, пока рядом нет бойцов (12 клеток и видимость, либо 6 клеток) или поблизости не прозвучал выстрел. Просыпается вся группа. */
export function wakeTick(s: GameState) {
  const dorm = s.units.filter(u => u.team === 'alien' && u.hp > 0 && u.dormant);
  if (!dorm.length) { s.noise = []; return; }
  const hs = living(s, 'human'), noise = s.noise ?? [];
  const woke = new Set<number>();
  for (const a of dorm) {
    if (a.hp < a.maxHp) { woke.add(a.grp ?? a.id); continue; }
    if (noise.some(q => Math.hypot(q.x - a.x, q.y - a.y) <= (q.r ?? 22))) { woke.add(a.grp ?? a.id); continue; }
    for (const h of hs) {
      const d = Math.hypot(h.x - a.x, h.y - a.y);
      const sn = a.kind === 'sniper' && (a.grp ?? 0) >= 700; // снайперское гнездо на холме: замечает издалека, если есть прямая видимость
      if (d <= (a.hidden ? 4.5 : 6) || (sn ? d <= 15 && los(s, a, h) : !a.hidden && d <= 12 && los(s, a, h))) { woke.add(a.grp ?? a.id); break; }
    }
  }
  s.noise = [];
  if (!woke.size) return;
  let count = 0;
  for (const a of dorm) if (woke.has(a.grp ?? a.id)) { a.dormant = false; a.hidden = false; a.alert = true; count++; }
  s.revealed = [...new Set([...s.revealed, ...dorm.filter(a => woke.has(a.grp ?? a.id)).map(a => a.id)])];
  log(s, `Засідка! Прибульці піднялися: ${count}.`);
}

export const isVisible = (s: GameState, u: Unit) => u.team === 'human' || u.id === s.markId || ((s.vis[u.y][u.x] && (flOf(u) === 0 || living(s, 'human').some(h => Math.hypot(h.x - u.x, h.y - u.y) <= sightOf(s, h) && los(s, h, u))) || s.revealed.includes(u.id)) && !(u.hidden && !living(s, 'human').some(h => Math.hypot(h.x - u.x, h.y - u.y) <= 3.2)));

/** Перезаряджання: 1 AP; у людей тратит запасной магазин. */
export function reload(s: GameState, u: Unit): boolean {
  const cell = isAlienWeapon(u.weapon); // зброя прибульців: батарея сама відновлюється
  if (u.ap <= 0 || u.maxAmmo <= 0 || u.ammo >= u.maxAmmo || (u.team === 'human' && u.mags <= 0 && !cell)) return false;
  u.ap -= 1;
  u.ammo = u.maxAmmo;
  if (u.team === 'human' && !cell) u.mags -= 1;
  u.overwatch = false;
  log(s, `${u.name} перезаряджається.`);
  return true;
}

export const GRENADE_RANGE = 8;
export const BLAST = 1.9;

export interface GrenadeResult {
  thrower: number;
  x: number;
  y: number;
  hits: { id: number; dmg: number; killed: boolean }[];
  broken: { x: number; y: number }[];
  alerted: number[];
  ignited: { x: number; y: number }[];
  chain: GrenadeResult[]; // цепные взрывы бочек
  r?: number; // радиус взрыва (по умолчанию BLAST)
  launch?: LaunchKind; // чем выпущено
  thrown?: boolean; // кинуто рукою (показуємо політ до вибуху)
}

/** Можно ли кинуть гранату в клетку: дальность и исследованная клетка. */
export function canThrow(s: GameState, u: Unit, x: number, y: number): boolean {
  return u.grenades > 0 && u.ap > 0 && u.stance !== 'prone' && x >= 0 && y >= 0 && x < s.size && y < s.size &&
    Math.hypot(u.x - x, u.y - y) <= GRENADE_RANGE && s.seen[y][x];
}

/** Бросок гранаты: тратит гранату и AP, затем взрыв. */
export function throwGrenade(s: GameState, u: Unit, x: number, y: number): GrenadeResult {
  faceToward(u, x, y);
  u.grenades -= 1;
  u.ap -= 1;
  u.overwatch = false;
  s.aiming = null;
  const same = bldgAt(s, x, y) >= 0 && bldgAt(s, x, y) === bldgAt(s, u.x, u.y);
  return blast(s, u, x, y, `${u.name} кидає гранату`, false, undefined, same ? flOf(u) : 0); // из окна верхнего этажа — на тот же этаж, иначе на землю
}

/** Обе руки выведены: единственное, что остаётся, — подорвать себя гранатой вместе с врагами рядом. */
export const canSelfBlast = (s: GameState, u: Unit) => u.team === 'human' && u.hp > 0 && hurtN(u, 'arm') >= 2 && (u.grenades > 0 || (s.mats ?? 0) >= 3) && !u.down;
export function selfBlast(s: GameState, u: Unit): GrenadeResult {
  const viaMats = u.grenades <= 0; if (viaMats) s.mats = (s.mats ?? 0) - 3; else u.grenades -= 1;
  u.overwatch = false; s.aiming = null;
  const res = blast(s, u, u.x, u.y, `${u.name} підриває себе ${viaMats ? 'зарядом із матеріалів' : 'гранатою'}`, false, { r: BLAST + (viaMats ? 1.0 : 0.6), center: viaMats ? 11 : 9, edge: viaMats ? 6 : 5 }, flOf(u));
  u.hp = 0;
  if (!res.hits.some(h => h.id === u.id)) res.hits.push({ id: u.id, dmg: 99, killed: true });
  checkEnd(s);
  return res;
}

/** Взрыв (граната/мина): центр 5, край 3 (−броня); бьёт и по своим, срывает половинные укрытия. Убийства засчитываются owner. */
export function blast(s: GameState, owner: Unit | null, x: number, y: number, label: string, oil = false, opts?: { r: number; center: number; edge: number; noFire?: boolean }, fl = 0): GrenadeResult {
  const R = opts?.r ?? BLAST, hits: GrenadeResult['hits'] = [];
  for (const t of living(s)) {
    const d = Math.hypot(t.x - x, t.y - y);
    if (d > R || flOf(t) !== fl) continue; // взрыв поражает только свой этаж
    const dmg = Math.max(1, (d <= (opts ? Math.min(1, R * 0.6) : 1.0) ? (opts?.center ?? 5) : (opts?.edge ?? 3)) - t.cut - (t.blastRes ?? 0) - (s.trenches.some(tr => tr.x === t.x && tr.y === t.y) ? 1 : 0) - (t.stance === 'prone' ? 1 : 0));
    t.hp = Math.max(0, t.hp - dmg);
    const killed = t.hp <= 0;
    hits.push({ id: t.id, dmg, killed });
    if (t.team === 'human') {
      shift(t, -10);
      if (!killed && !t.bleeding && rand(s) < 0.25 * (1 - (t.bleedRes ?? 0))) t.bleeding = true;
      if (killed) living(s, 'human').forEach(h => shift(h, -15));
    } else if (killed) {
      if (owner) { owner.kills += 1; shift(owner, 8); if (owner.team === 'human') streak(s, owner); }
      living(s, 'human').forEach(h => shift(h, 4));
    }
  }
  const broken: GrenadeResult['broken'] = [], hot: { x: number; y: number }[] = [];
  for (let cy = Math.max(0, Math.floor(y - 1.5)); cy <= Math.min(s.size - 1, Math.ceil(y + 1.5)); cy++) {
    for (let cx = Math.max(0, Math.floor(x - 1.5)); cx <= Math.min(s.size - 1, Math.ceil(x + 1.5)); cx++) {
      if (s.look[cy][cx] === 'car' && s.cover[cy][cx] !== 'none') { if (fl === 0 && !opts?.noFire && Math.hypot(cx - x, cy - y) <= Math.min(1.5, R) && !igniteCar(s, cx, cy, owner?.id ?? 0) && carFireAt(s, cx, cy)) hot.push({ x: cx, y: cy }); continue; }
      if (s.cover[cy][cx] === 'half' && s.look[cy][cx] !== 'rock' && Math.hypot(cx - x, cy - y) <= Math.min(1.5, R)) { s.cover[cy][cx] = 'none'; broken.push({ x: cx, y: cy }); }
    }
  }
  // взрыв пробивает окна и стены первого этажа (кроме углов)
  const holed = new Set<number>();
  if (fl === 0 && s.bldgs) for (let cy = Math.max(0, Math.floor(y - R)); cy <= Math.min(s.size - 1, Math.ceil(y + R)); cy++) for (let cx = Math.max(0, Math.floor(x - R)); cx <= Math.min(s.size - 1, Math.ceil(x + R)); cx++) {
    const lk = s.look[cy][cx], d = Math.hypot(cx - x, cy - y);
    if (lk === 'door' && d <= Math.min(R, 1.9)) { if (openDoorAt(s, cx, cy, true)) broken.push({ x: cx, y: cy }); continue; } // взрыв выносит дверь
    if ((lk !== 'wall' && lk !== 'window') || d > Math.min(R, lk === 'window' ? 1.9 : 1.3)) continue;
    const bi = bldgAt(s, cx, cy); if (bi < 0) continue;
    const sp = s.bldgs[bi], k = wallKey(sp, cx - sp.x!, cy - sp.y!); if (!k) continue;
    holed.add(bi); s.breaches = (s.breaches ?? 0) + 1; (sp.broken ??= []).push(`0${k.side}${k.idx}`); sp.rev = (sp.rev ?? 0) + 1;
    s.cover[cy][cx] = 'none'; s.look[cy][cx] = ''; broken.push({ x: cx, y: cy });
  }
  for (const bi of holed) { // забагато пробоїн — верхній поверх осідає
    const hurt = sagBuilding(s, bi); if (!hurt) continue;
    for (const h of hurt) { const p = hits.find(q => q.id === h.id); if (p) p.dmg += h.dmg; else hits.push({ ...h, killed: false }); }
    log(s, `Верхній поверх обвалився!${hurt.length ? ` Поранено: ${hurt.length}.` : ''}`);
  }
  // дома рядом со взрывом получают урон и обрушиваются; мосты рушатся
  for (const hs of [...s.houses]) {
    let dmin = 99;
    for (let yy = hs.y; yy < hs.y + hs.h; yy++) for (let xx = hs.x; xx < hs.x + hs.w; xx++) dmin = Math.min(dmin, Math.hypot(xx - x, yy - y));
    if (dmin > R - 0.2) continue;
    hs.hp -= dmin <= 1.0 ? 3 : 2;
    if (hs.hp <= 0) {
      for (let yy = hs.y; yy < hs.y + hs.h; yy++) for (let xx = hs.x; xx < hs.x + hs.w; xx++) { s.cover[yy][xx] = 'half'; s.look[yy][xx] = 'rock'; (s.rubble ??= []).push({ x: xx, y: yy, t: houseType(s, hs.id) }); }
      s.houses = s.houses.filter(v => v.id !== hs.id);
      log(s, 'Будинок обвалився!');
    }
  }
  if (fl === 0 && R >= 1.5) digCrater(s, Math.round(x), Math.round(y), R);
  const fallen = s.bridges.filter(b => Math.hypot(b.x - x, b.y - y) <= Math.min(1.3, R));
  if (fallen.length) {
    s.bridges = s.bridges.filter(b => !fallen.includes(b));
    for (const b of fallen) s.terrain[b.y][b.x] = 'water';
    log(s, 'Міст зруйновано!');
  }
  const names = hits.map(h => `${s.units.find(v => v.id === h.id)!.name} −${h.dmg}${h.killed ? ' (вбито)' : ''}`).join(', ');
  log(s, `${label}: ${names || 'нікого'}.`);
  checkEnd(s);
  // цепная реакция: бочки рядом тоже взрываются
  const chain: GrenadeResult[] = [];
  for (const b of [...s.barrels]) {
    if (Math.hypot(b.x - x, b.y - y) <= R + 0.1 && !(b.x === x && b.y === y) && s.barrels.includes(b)) chain.push(detonateBarrel(s, owner, b.x, b.y));
  }
  for (const c of hot) if (carFireAt(s, c.x, c.y)) chain.push(detonateCar(s, owner, c.x, c.y)); // авто, що вже горіло, вибухає одразу
  // огонь: в лесу и у воды горит трава, в руинах — только разлитое топливо бочек
  const ignited: GrenadeResult['ignited'] = [];
  if ((oil || s.biome !== 'ruins') && !opts?.noFire) {
    for (let cy = Math.max(0, Math.floor(y - 1.5)); cy <= Math.min(s.size - 1, Math.ceil(y + 1.5)); cy++) {
      for (let cx = Math.max(0, Math.floor(x - 1.5)); cx <= Math.min(s.size - 1, Math.ceil(x + 1.5)); cx++) {
        if (Math.hypot(cx - x, cy - y) <= 1.5 && igniteTile(s, cx, cy, oil ? 2 : 3)) ignited.push({ x: cx, y: cy });
      }
    }
  }
  if (ignited.length) log(s, 'Пожежа!');
  const alerted = raiseAlert(s, x, y, 16);
  return { thrower: owner?.id ?? 0, x, y, hits, broken, alerted, ignited, chain, r: R };
}

/** Гранатометы: подствольник, гранатомёт, миномёт, АГС. */
export const LAUNCH: Record<LaunchKind, { name: string; min: number; range: number; r: number; center: number; edge: number; ap: number; rounds: number; scatter: number; los: boolean; verb: string }> = {
  ugl: { name: 'Підствольник', min: 2, range: 10, r: 1.2, center: 4, edge: 2, ap: 1, rounds: 1, scatter: 0.7, los: true, verb: 'стріляє з підствольника' },
  launcher: { name: 'Гранатомет', min: 3, range: 13, r: 1.5, center: 6, edge: 3, ap: 1, rounds: 1, scatter: 0.5, los: true, verb: 'стріляє з гранатомета' },
  mortar: { name: 'Міномет', min: 7, range: 24, r: 2, center: 5, edge: 3, ap: 2, rounds: 1, scatter: 1.2, los: false, verb: 'веде мінометний вогонь' },
  ags: { name: 'АГС', min: 3, range: 14, r: 1, center: 4, edge: 2, ap: 2, rounds: 3, scatter: 1.1, los: true, verb: 'б’є з АГС' },
};

export const launchKindOf = (u: Unit): LaunchKind | undefined => WEAPONS[u.weapon].launch;

/** Можно ли выстрелить гранатой launcher-типа в клетку. */
export function canLaunch(s: GameState, u: Unit, x: number, y: number, kind: LaunchKind): boolean {
  const c = LAUNCH[kind];
  if (u.hp <= 0 || u.down || u.ap < c.ap || x < 0 || y < 0 || x >= s.size || y >= s.size || !s.seen[y][x]) return false;
  if (kind === 'ugl' ? (u.ugl ?? 0) < 1 : u.ammo < c.rounds) return false;
  const d = Math.hypot(u.x - x, u.y - y);
  if (d < c.min || d > c.range) return false;
  return !c.los || los(s, u, { x, y });
}

/** Выстрел: с разбросом (миномёт и АГС — заметно), АГС даёт залп из трёх гранат. */
export function launch(s: GameState, u: Unit, x: number, y: number, kind: LaunchKind): GrenadeResult[] {
  const c = LAUNCH[kind];
  faceToward(u, x, y);
  u.ap -= c.ap; u.overwatch = false;
  if (kind === 'ugl') u.ugl = (u.ugl ?? 0) - 1; else u.ammo -= c.rounds;
  s.aiming = null; s.launch = undefined; s.smokeMode = false;
  const out: GrenadeResult[] = [];
  for (let i = 0; i < c.rounds; i++) {
    const ang = rand(s) * Math.PI * 2, rr = rand(s) * c.scatter * (kind === 'mortar' ? 1 + Math.hypot(u.x - x, u.y - y) / 24 : 1);
    const tx = Math.min(s.size - 1, Math.max(0, Math.round(x + Math.cos(ang) * rr))), ty = Math.min(s.size - 1, Math.max(0, Math.round(y + Math.sin(ang) * rr)));
    const r = blast(s, u, tx, ty, `${u.name} ${c.verb}`, false, { r: c.r, center: c.center, edge: c.edge });
    r.launch = kind;
    out.push(r);
  }
  return out;
}

export const nearBeacon = (s: GameState, u: Unit) =>
  s.beacons.find(b => !b.done && Math.max(Math.abs(b.x - u.x), Math.abs(b.y - u.y)) <= 1 && (b.fl ?? 0) === flOf(u));

/** Заряд на маяк: 1 AP и 1 граната; маяк разрушается. */
export function placeCharge(s: GameState, u: Unit): { x: number; y: number } | null {
  const b = nearBeacon(s, u);
  if (!b || u.ap <= 0 || u.grenades <= 0) return null;
  u.ap -= 1;
  u.grenades -= 1;
  u.overwatch = false;
  b.done = true;
  if (!b.fl) s.cover[b.y][b.x] = 'none';
  faceToward(u, b.x, b.y);
  if (s.scn === 'bomb') { s.fuse = { x: b.x, y: b.y, fl: b.fl ?? 0, at: (s.rt?.clock ?? 0) + 25 }; log(s, `${u.name} закладає заряд! Вибух через 25 с — усі геть із будівлі (6+ клітинок)!`); }
  else log(s, `${u.name} підриває маяк (${s.beacons.filter(x => x.done).length}/${s.beacons.length}).`);
  raiseAlert(s, b.x, b.y, 12);
  checkEnd(s);
  return { x: b.x, y: b.y };
}

export const ALERT_SIGHT = 12;

/** Пришелец видит бойца (радиус + линия видимости). */
export const alienSees = (s: GameState, u: Unit) =>
  living(s, 'human').some(h => Math.hypot(h.x - u.x, h.y - u.y) <= (isNight(s) ? 8 : ALERT_SIGHT) * (1 - (h.stealth ?? 0)) && los(s, u, h));

/** Тревога: все непредупреждённые пришельцы в радиусе узнают о бойцах. Возвращает их id. */
export function raiseAlert(s: GameState, x: number, y: number, radius: number): number[] {
  const ids: number[] = [];
  for (const a of living(s, 'alien')) {
    if (!a.alert && Math.hypot(a.x - x, a.y - y) <= radius) { a.alert = true; ids.push(a.id); }
  }
  if (ids.length) log(s, 'Прибульці підняли тривогу!');
  return ids;
}

// --- умения классов ---

/** Штурмовик: подавление — цель теряет меткость и AP в свой хід. */
export function suppress(s: GameState, a: Unit, t: Unit): ShotResult | null {
  const chance = hitChance(s, a, t);
  if (a.ap <= 0 || a.ammo < 2 || chance === null) return null;
  faceToward(a, t.x, t.y);
  a.ap -= 1; a.ammo -= 2; a.overwatch = false;
  t.suppressed = true;
  const alerted = raiseAlert(s, a.x, a.y, 14);
  log(s, `${a.name} придушує вогнем ${t.name}.`);
  return { attackerId: a.id, targetId: t.id, hit: false, dmg: 0, chance, killed: false, reaction: false, suppress: true, alerted };
}

/** Снайпер: прицельный выстрел — 2 AP, меткость +30. */
export function aimedShot(s: GameState, a: Unit, t: Unit): ShotResult | null {
  if (a.ap < 2 || hitChance(s, a, t, false, 30) === null) return null;
  const r = shoot(s, a, t, false, 30);
  a.ap = Math.max(0, a.ap - 1);
  return r;
}

/** Медик: лечит всех в радиусе 2 на 3 HP и останавливает кровь. */
export function medicHeal(s: GameState, u: Unit): boolean {
  if (u.ap <= 0 || u.abilityUsed >= 2) return false;
  const allies = living(s, 'human').filter(h => Math.max(Math.abs(h.x - u.x), Math.abs(h.y - u.y)) <= 2);
  if (!allies.some(h => h.hp < h.maxHp || h.bleeding)) return false;
  u.ap -= 1; u.abilityUsed += 1;
  for (const h of allies) { h.hp = Math.min(h.maxHp, h.hp + 3); h.bleeding = false; }
  log(s, `${u.name} лікує загін.`);
  return true;
}

/** Сапер: куда можно поставить мину (впереди бойца, иначе рядом). */
export function mineTile(s: GameState, u: Unit): { x: number; y: number } | null {
  const front = { x: u.x + Math.round(Math.sin(u.facing)), y: u.y + Math.round(Math.cos(u.facing)) };
  const cands = [front, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: u.x + dx, y: u.y + dy }))];
  return cands.find(c => c.x >= 0 && c.y >= 0 && c.x < s.size && c.y < s.size && s.cover[c.y][c.x] === 'none' && s.terrain[c.y][c.x] === 'ground' &&
    !s.units.some(v => v.hp > 0 && v.x === c.x && v.y === c.y) && !s.mines.some(m => m.x === c.x && m.y === c.y)) ?? null;
}

/** Сапер: стіна або вікно будинку поруч (по сторонах, перший поверх, не кут), яку можна пробити зарядом. */
export function breachTile(s: GameState, u: Unit): { x: number; y: number } | null {
  if (u.cls !== 'engineer' || flOf(u) !== 0 || !s.bldgs || u.grenades < 1 || u.ap < 1) return null;
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const x = u.x + dx, y = u.y + dy; if (x < 0 || y < 0 || x >= s.size || y >= s.size) continue;
    const lk = s.look[y][x]; if (lk !== 'wall' && lk !== 'window') continue;
    const bi = bldgAt(s, x, y); if (bi < 0) continue;
    const sp = s.bldgs[bi]; if (wallKey(sp, x - sp.x!, y - sp.y!)) return { x, y };
  }
  return null;
}
/** Заряд закладено: 1 AP і граната; вибух — через blast із малим радіусом (лише ця стіна, без шкоди). */
export function setBreach(s: GameState, u: Unit): { x: number; y: number } | null {
  const t = breachTile(s, u); if (!t) return null;
  u.ap -= 1; u.grenades -= 1; u.overwatch = false; faceToward(u, t.x, t.y);
  log(s, `${u.name} закладає заряд на стіну!`);
  return t;
}
export const fireBreach = (s: GameState, u: Unit, t: { x: number; y: number }) => blast(s, u, t.x, t.y, 'Пролом у стіні', false, { r: 0.9, center: 0, edge: 0, noFire: true });

export function placeMine(s: GameState, u: Unit): boolean {
  const t = u.abilityUsed < 2 && u.ap > 0 ? mineTile(s, u) : null;
  if (!t) return false;
  u.ap -= 1; u.abilityUsed += 1; u.overwatch = false;
  s.mines.push({ x: t.x, y: t.y, owner: u.id });
  faceToward(u, t.x, t.y);
  log(s, `${u.name} ставить міну.`);
  return true;
}

/** Пришелец наступил на мину — взрыв. */
export function triggerMine(s: GameState, u: Unit): GrenadeResult | null {
  if (u.team !== 'alien') return null;
  const i = s.mines.findIndex(m => m.x === u.x && m.y === u.y && !m.alien);
  if (i < 0) return null;
  const m = s.mines.splice(i, 1)[0];
  return blast(s, s.units.find(v => v.id === m.owner) ?? null, m.x, m.y, 'Міна вибухає');
}

/** Пастки прибульців: 2–3 біля їхніх позицій, далеко від загону (з другої місії, не в обороні). */
/** Серія: третє вбивство за бій — «кураж» до кінця місії (+10 влучності). */
function streak(s: GameState, a: Unit) {
  if (a.team !== 'human' || a.kills !== 3) return;
  a.aim += 10; shift(a, 15); a.courage = true; log(s, `${a.name} у куражі: +10 до влучності до кінця бою.`);
}

export function placeTraps(s: GameState) {
  if (s.missionNo < 2 || s.objective === 'defend' || s.huge) return;
  const al = s.units.filter(u => u.team === 'alien' && u.hp > 0), hs = s.units.filter(u => u.team === 'human');
  if (!al.length) return;
  const n = 2 + (rand(s) < 0.5 ? 1 : 0);
  for (let k = 0, tries = 0; k < n && tries < 80; tries++) {
    const a = al[Math.floor(rand(s) * al.length)], x = a.x + Math.round((rand(s) - 0.5) * 10), y = a.y + Math.round((rand(s) - 0.5) * 10);
    if (x < 1 || y < 1 || x >= s.size - 1 || y >= s.size - 1 || s.cover[y][x] !== 'none' || s.terrain[y][x] !== 'ground' || (s.bidx && s.bidx[y * s.size + x] > 0)) continue;
    if (s.units.some(v => v.x === x && v.y === y) || s.mines.some(m => m.x === x && m.y === y) || hs.some(h => Math.hypot(h.x - x, h.y - y) < 12)) continue;
    s.mines.push({ x, y, owner: -1, alien: true }); k++;
  }
}

/** Крок бійця: поруч (≤2 клітини) пастку помічено; сапер поруч знешкоджує; наступив — вибух. */
export function trapStep(s: GameState, u: Unit): GrenadeResult | null {
  if (u.team !== 'human') return null;
  for (const m of s.mines) if (m.alien && !m.seen && Math.max(Math.abs(m.x - u.x), Math.abs(m.y - u.y)) <= 2) { m.seen = true; log(s, `${u.name}: «Обережно, пастка!»`); }
  const i = s.mines.findIndex(m => m.alien && m.x === u.x && m.y === u.y);
  if (i >= 0) { const m = s.mines.splice(i, 1)[0]; return blast(s, null, m.x, m.y, `${u.name} наступає на пастку прибульців`, false, { r: 1.5, center: 4, edge: 2, noFire: true }); }
  if (u.cls === 'engineer') { const j = s.mines.findIndex(m => m.alien && m.seen && Math.max(Math.abs(m.x - u.x), Math.abs(m.y - u.y)) <= 1); if (j >= 0) { s.mines.splice(j, 1); log(s, `${u.name} знешкоджує пастку.`); } }
  return null;
}

// --- бочки и огонь ---

/** Поджечь клетку (не воду, не укрытие, не выжженное). */
export function igniteTile(s: GameState, x: number, y: number, ttl: number): boolean {
  if (x < 0 || y < 0 || x >= s.size || y >= s.size) return false;
  const burnable = s.look[y][x] === 'tree' || s.look[y][x] === 'bush'; // деревья и кусты горят
  if (s.terrain[y][x] === 'water' || (s.cover[y][x] !== 'none' && !burnable) || s.scorched[y][x] || s.fires.some(f => f.x === x && f.y === y)) return false;
  s.fires.push({ x, y, ttl });
  return true;
}

/** Вибух бочки: бочка исчезает, укрытие снято, огонь на разлитом топливе. */
export function detonateBarrel(s: GameState, owner: Unit | null, x: number, y: number): GrenadeResult {
  s.barrels = s.barrels.filter(b => !(b.x === x && b.y === y));
  s.cover[y][x] = 'none';
  return blast(s, owner, x, y, 'Вибух бочки', true);
}

// --- авто: від вибуху загоряється, за кілька секунд (або за хід) вибухає й лишає остов ---
export const CAR_SECS = 6;
export const carFireAt = (s: GameState, x: number, y: number) => s.carFires?.find(c => c.x === x && c.y === y);
/** Клітинку накриє вибухом палаючого авто. */
export const carDanger = (s: GameState, x: number, y: number) => !!s.carFires?.some(c => Math.hypot(c.x - x, c.y - y) <= BLAST);
export function igniteCar(s: GameState, x: number, y: number, by: number): boolean {
  if (s.look[y]?.[x] !== 'car' || s.cover[y][x] === 'none' || isWreck(s, x, y) || carFireAt(s, x, y)) return false;
  (s.carFires ??= []).push({ x, y, by, at: s.rt ? s.rt.clock + CAR_SECS : s.turnNo + (s.turn === 'human' ? 1 : 2) }); // покроково — обидві сторони встигають відійти
  log(s, `Авто горить! Вибухне ${s.rt ? `за ${CAR_SECS} с` : 'за хід'} — відійдіть.`);
  return true;
}
export function detonateCar(s: GameState, owner: Unit | null, x: number, y: number): GrenadeResult {
  s.carFires = s.carFires?.filter(c => c.x !== x || c.y !== y); (s.wrecks ??= []).push({ x, y });
  return blast(s, owner, x, y, 'Вибух авто', true);
}
/** Авто, яким час вибухати. */
export function tickCars(s: GameState): GrenadeResult[] {
  const now = s.rt ? s.rt.clock : s.turnNo, out: GrenadeResult[] = [];
  for (const c of [...(s.carFires ?? [])]) if (c.at <= now && carFireAt(s, c.x, c.y) && s.status === 'playing') out.push(detonateCar(s, s.units.find(u => u.id === c.by) ?? null, c.x, c.y));
  return out;
}

export const barrelAt = (s: GameState, x: number, y: number) => s.barrels.find(b => b.x === x && b.y === y);

/** Можно ли выстрелить в бочку: патрон, AP, дальность и линия видимости. */
export function canShootBarrel(s: GameState, a: Unit, x: number, y: number): boolean {
  return a.ap > 0 && a.ammo > 0 && !!barrelAt(s, x, y) && Math.hypot(a.x - x, a.y - y) <= a.range && los(s, a, { x, y });
}

/** Выстрел в бочку: всегда попадает и взрывается. */
export function shootBarrel(s: GameState, a: Unit, x: number, y: number): GrenadeResult | null {
  if (!canShootBarrel(s, a, x, y)) return null;
  faceToward(a, x, y);
  a.ap -= 1; a.ammo -= 1; a.overwatch = false;
  s.targetBarrel = null;
  raiseAlert(s, a.x, a.y, 14);
  return detonateBarrel(s, a, x, y);
}

/** Огонь за раунд: стоящие в огне получают 2 урона, пламя гаснет и (на траве) перекидывается на соседей. */
export function tickFire(s: GameState) {
  const burning = [...s.fires];
  for (const f of burning) {
    for (const u of living(s)) {
      if (u.x !== f.x || u.y !== f.y) continue;
      u.hp = Math.max(0, u.hp - Math.max(1, 2 - u.cut));
      if (u.team === 'human') u.morale = Math.max(0, u.morale - 5);
      log(s, `${u.name} горить (−2 HP${u.hp <= 0 ? ', вбито' : ''}).`);
    }
  }
  // жар: стоящие вплотную к огню (но не в нём) получают 1 урон
  const hot = new Set<number>();
  for (const f of burning) for (const u of living(s)) {
    if (Math.max(Math.abs(u.x - f.x), Math.abs(u.y - f.y)) === 1 && !burning.some(g => g.x === u.x && g.y === u.y)) hot.add(u.id);
  }
  for (const id of hot) {
    const u = s.units.find(v => v.id === id)!;
    u.hp = Math.max(0, u.hp - 1);
    log(s, `${u.name} обпікає жар (−1 HP${u.hp <= 0 ? ', вбито' : ''}).`);
  }
  for (const f of burning) {
    f.ttl -= 1;
    if (s.biome !== 'ruins') {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (rand(s) < 0.3) igniteTile(s, f.x + dx, f.y + dy, 3);
    }
    if (f.ttl <= 0) {
      s.scorched[f.y][f.x] = true;
      if (s.look[f.y][f.x] === 'tree' || s.look[f.y][f.x] === 'bush') { s.cover[f.y][f.x] = 'none'; s.look[f.y][f.x] = ''; log(s, 'Дерево згоріло.'); }
    }
  }
  s.fires = s.fires.filter(f => f.ttl > 0);
  checkEnd(s);
}

/** Высота: стрелок выше — +10% за уровень (до +20), ниже — −10%. */
export function heightBonus(s: GameState, a: Unit, t: Unit): number {
  const dh = s.height[a.y][a.x] - s.height[t.y][t.x] + flOf(a) - flOf(t);
  return dh > 0 ? Math.min(20, dh * 10) : dh < 0 ? -10 : 0;
}

/** Вирва: −15% влучності по тому, хто в ній. На асфальті, підлозі, у воді й на місці окопу не з'являється; стара засипається, коли їх забагато. */
export const CRATER_COVER = 15, CRATER_MAX = 24;
export const craterAt = (s: GameState, x: number, y: number) => !!s.craters?.some(c => c.x === x && c.y === y);
function digCrater(s: GameState, x: number, y: number, r: number) {
  const i = y * s.size + x;
  if (s.cover[y]?.[x] !== 'none' || s.terrain[y][x] !== 'ground' || s.roadm?.[i] || s.bidx?.[i] || trenchAt(s, x, y) || s.bridges.some(b => b.x === x && b.y === y)) return;
  s.craters = [...(s.craters ?? []).filter(c => c.x !== x || c.y !== y), { x, y, r }].slice(-CRATER_MAX);
}
export const trenchAt = (s: GameState, x: number, y: number) => s.trenches.some(t => t.x === x && t.y === y);

/** Окопаться: 1 AP; на клетке появляется окоп (укрытие со всех сторон, −1 урон от взрывов). */
export function digIn(s: GameState, u: Unit): boolean {
  if (u.ap <= 0 || s.terrain[u.y][u.x] === 'water' || trenchAt(s, u.x, u.y) || (s.mats ?? 0) < 1) return false;
  u.ap -= 1; s.mats = (s.mats ?? 0) - 1;
  u.overwatch = false;
  s.trenches.push({ x: u.x, y: u.y });
  log(s, `${u.name} окопується.`);
  return true;
}

/** Защита цели за счёт стойки: колено −10%, лёжа −20% (вблизи, ближе 3 клеток, всего −5%). */
const stanceDefense = (a: Unit, t: Unit) =>
  t.stance === 'kneel' ? 10 : t.stance === 'prone' ? (Math.hypot(a.x - t.x, a.y - t.y) < 3 ? 5 : 20) : 0;

const STANCE_RANK = { stand: 0, kneel: 1, prone: 2 } as const;
const STANCE_NAME = { stand: 'підводиться', kneel: 'опускається навколішки', prone: 'лягає' } as const;

/** Смена стойки: опуститься — 1 AP; встать/приподняться — бесплатно. Лёжа: +10% меткости, −20% шанса попасть по тебе, гранаты бросать нельзя. */
export function setStance(s: GameState, u: Unit, st: Stance): boolean {
  const cur = u.stance ?? 'stand';
  if (st === cur) return false;
  const down = STANCE_RANK[st] > STANCE_RANK[cur];
  if (down && u.ap <= 0) return false;
  if (down) u.ap -= 1;
  u.stance = st; u.brace = undefined;
  log(s, `${u.name} ${STANCE_NAME[st]}.`);
  return true;
}

/** Сошки: зброю можна поставити на ящик, камінь, мішки, криницю чи підвіконня поруч. Вгору й убік від упору — сектор 45°. */
export const BRACE_AIM = 15;
const BRACE_ON = ['crate', 'rock', 'bags', 'well'], BRACE_COS = Math.cos(Math.PI / 4) - 1e-6;
export const hasBipod = (u: Unit) => u.team === 'human' && !!SPEC[u.weapon]?.bipod;
/** Вікно в цій клітинці стіни (на поверсі бійця, прямо перед ним): ключ для списку відчинених. */
export function sillKey(s: GameState, u: Unit, x: number, y: number): string | null {
  const bi = bldgAt(s, x, y), f = flOf(u); if (bi < 0) return null;
  const sp = s.bldgs![bi], k = f < sp.floors ? wallKey(sp, x - sp.x!, y - sp.y!) : null;
  if (!k || cellKind(sp, k.side, k.idx, f) !== 'window' || (k.side === 'F' || k.side === 'B' ? u.x !== x : u.y !== y)) return null;
  if ((k.side === 'F' || k.side === 'B') && k.idx === partX(sp)) return null; // у це вікно впирається перегородка
  return `${f}${k.side}${k.idx}`;
}
const canRest = (s: GameState, u: Unit, x: number, y: number) => !!sillKey(s, u, x, y) || (u.fl ?? 0) === 0 && s.cover[y]?.[x] === 'half' && BRACE_ON.includes(s.look[y][x]) && Math.abs((s.height[y][x] ?? 0) - (s.height[u.y][u.x] ?? 0)) < 0.5;
/** Зброя зараз стоїть на упорі. */
export const isBraced = (s: GameState, u: Unit) => { const b = u.brace; return !!b && b.x === u.x && b.y === u.y && u.stance === 'kneel' && !u.down && u.hp > 0 && hasBipod(u) && canRest(s, u, b.tx, b.ty); };
/** На упорі й ціль у секторі обстрілу. */
export function bracedAt(s: GameState, u: Unit, x: number, y: number): boolean {
  if (!isBraced(s, u)) return false;
  const b = u.brace!, d = Math.hypot(x - u.x, y - u.y);
  return d > 0 && ((x - u.x) * (b.tx - u.x) + (y - u.y) * (b.ty - u.y)) / d >= BRACE_COS;
}
/** Куди поставити зброю: сусідній упор, найближчий до напрямку цілі або погляду. */
export function restSpot(s: GameState, u: Unit, at?: { x: number; y: number }): { x: number; y: number } | null {
  if (!hasBipod(u) || u.down) return null;
  const a = at && (at.x !== u.x || at.y !== u.y) ? Math.atan2(at.x - u.x, at.y - u.y) : u.facing;
  let best: { x: number; y: number } | null = null, bd = -2;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const c = Math.sin(a) * dx + Math.cos(a) * dy; if (c > bd && canRest(s, u, u.x + dx, u.y + dy)) { bd = c; best = { x: u.x + dx, y: u.y + dy }; } }
  return best;
}
/** Поставити зброю на упор: 1 AP, боєць стає навколішки. */
export function braceGun(s: GameState, u: Unit, at?: { x: number; y: number }): boolean {
  const r = restSpot(s, u, at);
  if (!r || u.ap <= 0 || isBraced(s, u)) return false;
  u.ap -= 1; u.overwatch = false; u.autoProne = false;
  u.brace = { x: u.x, y: u.y, tx: r.x, ty: r.y, st: u.stance === 'prone' ? 'stand' : u.stance ?? 'stand' }; u.stance = 'kneel';
  faceToward(u, r.x, r.y);
  const w = sillKey(s, u, r.x, r.y);
  if (w) { const sp = s.bldgs![bldgAt(s, r.x, r.y)]; if (!sp.open?.includes(w)) { (sp.open ??= []).push(w); sp.rev = (sp.rev ?? 0) + 1; } } // вікно лишається відчиненим
  log(s, `${u.name} ставить зброю на ${w ? 'підвіконня' : ({ crate: 'ящик', rock: 'камінь', bags: 'мішки', well: 'криницю' } as Record<string, string>)[s.look[r.y][r.x]]}.`);
  return true;
}
/** Зняти зброю з упору: безкоштовно, стійка повертається. */
export function unbrace(u: Unit) { if (!u.brace) return; if (u.stance === 'kneel') u.stance = u.brace.st; u.brace = undefined; }

/** Рация: сброс снабжения рядом с отрядом (магазины, гранаты, материалы), раз в 90 секунд реального времени. */
export function radioReady(s: GameState): number {
  return Math.max(0, (s.radioAt ?? 0) - (s.rt?.clock ?? 0));
}
export function callSupply(s: GameState): boolean {
  const hs = living(s, 'human');
  if (!hs.length || radioReady(s) > 0) return false;
  const cx = Math.round(hs.reduce((a, h) => a + h.x, 0) / hs.length), cy = Math.round(hs.reduce((a, h) => a + h.y, 0) / hs.length);
  s.loot ??= [];
  const kinds = ['mag', 'gren', 'kit', 'mat', 'wpn'] as const;
  let k = 0;
  for (let r = 2; r <= 6 && k < 5; r++) for (let oy = -r; oy <= r && k < 5; oy++) for (let ox = -r; ox <= r && k < 5; ox++) {
    if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
    const x = cx + ox, y = cy + oy;
    if (s.cover[y]?.[x] !== 'none' || s.terrain[y][x] !== 'ground' || s.loot.some(l => l.x === x && l.y === y) || s.units.some(u => u.hp > 0 && u.x === x && u.y === y)) continue;
    s.loot.push(kinds[k] === 'wpn' ? { x, y, ...randomWeapon(s, true) } : { x, y, kind: kinds[k], n: 1 }); k++;
  }
  s.radioAt = (s.rt?.clock ?? 0) + (hs.some(h => h.radio) ? 60 : 90);
  log(s, 'Рація: скид постачання здійснено, скрині поруч із загоном.');
  return true;
}

export function droneReady(s: GameState): number { return Math.max(0, (s.droneAt ?? 0) - (s.rt?.clock ?? 0)); }
/** Разведдрон: 25 секунд видит всё в радиусе 24 клеток от выбранной точки (ямы с затаившимися не видит); перезарядка 120 секунд. */
export function launchDrone(s: GameState, x: number, y: number): boolean {
  if (droneReady(s) > 0 || x < 0 || y < 0 || x >= s.size || y >= s.size) return false;
  const clock = s.rt?.clock ?? 0;
  s.drone = { x, y, until: clock + 25 }; s.droneAt = clock + 120;
  log(s, 'Розвідник-дрон запущено: 25 секунд бачимо все навколо точки.');
  return true;
}
