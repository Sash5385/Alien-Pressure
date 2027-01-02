import { baseAttrs, growAfter, rollAttrs, type AttrId } from './attrs';
import { FINAL_MISSION } from './story';
import { BIOME_NAME } from './difficulty';
import { rand } from './combat';
import { pickTraits, ROSTER, shuffle, XP_STEPS } from './traits';
import { CLASS_IDS } from './classes';
import { ARMORS, WEAPONS } from './weapons';
import { GEARS, HELMETS, GEAR_SLOTS } from './gear';
import { emptyStats, recordMission, type Stats } from './achievements';
import { DEFEND_KINDS } from './mission';
import type { ArmorId, Biome, ClassId, Difficulty, GameState, Objective, PerkId, Soldier, Tech, WeaponId } from './types';

/** Вариант следующей миссии на карте операций. */
export interface MissionOption { objective: Objective; biome: Biome; boss: boolean; risky: boolean; variant?: number }

export interface Campaign {
  v: 1;
  rng: number;
  difficulty: Difficulty;
  missionNo: number;
  objective: Objective;
  biome: Biome;
  grown?: { name: string; up: string[] }[]; // ріст характеристик за останню місію
  stats?: Stats; ach?: string[]; achNew?: string[]; // статистика, достижения и непросмотренные новые
  cleared?: number[]; // локації, які вже зачищено
  loc?: number; // локація великих карт (-1/пусто — за номером місії)
  mapSize: 44 | 64 | 640 | 1024; // размер карты миссий (640 и 1024 — огромный лес с засадами)
  roster: Soldier[];
  fallen: { name: string; mission: number; kills?: number; missions?: number; rank?: number; cls?: ClassId; how?: string }[];
  scrap: number;
  tech: Tech;
  nextId: number;
  over: boolean;
  weapons: WeaponId[]; // разблокированное оружие
  armors: ArmorId[]; // разблокированная броня
  helmets?: string[]; gears?: string[]; // разблокированные каски и обвес
  boss: boolean; // следующая миссия — с боссом
  losses?: number; // програні місії
  won?: boolean; // кампанію пройдено (фінальний бос переможений)
  endless?: boolean; // гра триває після фіналу
  risky: boolean; // рискованная: +2 пехотинца, +3 трофея
  variant: number; // вариант обороны (DEFEND_KINDS)
  rt: boolean; // бой в реальном времени (с паузой)
  options: MissionOption[]; // карта операций: выбор следующей миссии
  sandbox?: boolean; // песочница: всё открыто и бесплатно, любая миссия, отряд не кончается
  event?: string; // подія в таборі після місії (показується, доки не закрили)
  survival?: boolean; // пісочниця: оборона без кінця
  nemesis?: { name: string; lvl: number }; // командир прибульців, що втік: повернеться сильнішим
  daily?: number; // місія дня: номер дня (кампанія тимчасова, не зберігається)
  bestSurv?: number; // рекорд виживання (ходів)
}

export const OBJECTIVE_NAME: Record<Objective, string> = {
  clear: 'Зачистка',
  extract: 'Евакуація',
  hold: 'Утримання',
  defend: 'Оборона',
  assassinate: 'Ліквідація',
  sabotage: 'Диверсія',
  rescue: 'Порятунок',
  storm: 'Штурм будівлі',
  holdbld: 'Утримання будівлі',
  hostage: 'Заручник',
  bomb: 'Підрив будівлі',
  counter: 'Контрснайпер',
  escort: 'Евакуація заручника',
  ambush: 'Засідка на колону',
  raid: 'Наліт на склад',
};

export const MAX_ROSTER = 6;
export const DEPLOY = 4;
export const COST = { heal: 1, recruit: 3, armor: 6, optics: 6, kits: 4, grenades: 4 } as const;
export const ATT = {
  optic: { name: 'Приціл', icon: '◎', cost: 4, desc: '+8 до влучності, +3 до дальності' },
  supp: { name: 'Глушник', icon: '▥', cost: 4, desc: 'Постріли чутно лише за 5 клітинок: табори не прокидаються' },
  nvg: { name: 'Нічний приціл', icon: '◐', cost: 5, desc: 'Уночі бачить на 12 клітинок (без нього — на 7)' },
  mag: { name: 'Місткий магазин', icon: '▮', cost: 3, desc: '+50% набоїв у магазині' },
} as const;
export type AttId = keyof typeof ATT;
/** Поставить/снять обвес: установка стоит трофеев, снятие бесплатно. */
export function setSec(c: Campaign, soldierId: number, id: WeaponId | undefined): string | null {
  const s = c.roster.find(x => x.id === soldierId);
  if (!s) return 'Недоступно.';
  if (id !== undefined && !c.weapons.includes(id) && WEAPONS[id]?.cost !== 0) return 'Недоступно.';
  if (id !== undefined && !c.weapons.includes(id)) c.weapons.push(id);
  s.sec = id; return null;
}
export function toggleAtt(c: Campaign, soldierId: number, a: AttId): string | null {
  const s = c.roster.find(x => x.id === soldierId);
  if (!s) return 'Недоступно.';
  const att = (s.att ??= []);
  const i = att.indexOf(a);
  if (i >= 0) { att.splice(i, 1); return null; }
  if (c.scrap < ATT[a].cost) return 'Не вистачає трофеїв.';
  c.scrap -= ATT[a].cost; att.push(a);
  return null;
}

export const TECH_INFO: Record<keyof Tech, string> = {
  armor: 'Бронепластини: +2 HP всім',
  optics: 'Оптика: +5 до влучності всім',
  kits: 'Запас бинтів: +1 аптечка на місію',
  grenades: 'Гранати: +1 кожному бійцю',
};

const KEY = 'alien-pressure:v1';
const KEY_SB = 'alien-pressure:sandbox'; // песочница сохраняется отдельно от кампании

function mkSoldier(c: Campaign, name: string, bio: string, cls?: ClassId): Soldier {
  const count = (k: ClassId) => c.roster.filter(r => r.cls === k).length;
  cls ??= [...CLASS_IDS].sort((a, b) => count(a) - count(b) || rand(c) - 0.5)[0]; // самый редкий класс
  return { id: c.nextId++, name, bio, traits: pickTraits(c), hpLoss: 0, fracture: false, kills: 0, missions: 0, xp: 0, rank: 0, perks: [], perkPoints: 0, weapon: 'rifle', armor: 'none', cls, attr: rollAttrs(() => rand(c), cls) };
}

export function newCampaign(difficulty: Difficulty, seed = Date.now() >>> 0, sandbox = false): Campaign {
  const c: Campaign = {
    v: 1, rng: seed, difficulty, rt: true, missionNo: 1, objective: 'clear', biome: 'ruins', mapSize: 640, roster: [], fallen: [], scrap: 3,
    tech: { armor: false, optics: false, kits: false, grenades: false }, nextId: 1, over: false, weapons: ['rifle', 'smg', 'p01', 'a01'], armors: ['none'], helmets: ['none', 'cap'], gears: ['kneepads'], boss: false, risky: false, variant: 0, options: [],
  };
  for (const r of shuffle(ROSTER, c).slice(0, DEPLOY)) c.roster.push(mkSoldier(c, r.name, r.bio));
  c.biome = pickBiome(c);
  c.options = [{ objective: 'clear', biome: c.biome, boss: false, risky: false }]; // перша місія — навчальна зачистка
  if (sandbox) fillSandbox(c);
  return c;
}

/** Песочница: открыто всё оружие, броня и технологии, трофеев сколько угодно, отряд полный и здоровый. */
export function fillSandbox(c: Campaign) {
  c.sandbox = true;
  c.weapons = Object.keys(WEAPONS) as WeaponId[];
  c.armors = Object.keys(ARMORS) as ArmorId[];
  c.helmets = Object.keys(HELMETS); c.gears = Object.keys(GEARS);
  c.tech = { armor: true, optics: true, kits: true, grenades: true };
  c.scrap = 9999; c.over = false;
  for (let i = 0; i < 12 && c.roster.length < MAX_ROSTER; i++) if (recruit(c)) break;
  c.scrap = 9999;
  for (const x of c.roster) { x.hpLoss = 0; x.fracture = false; }
}

/** Песочница: выбрать любую миссию (задание, оборона, биом, босс, риск). */
export function sandboxMission(c: Campaign, o: MissionOption): string | null {
  c.options = [o];
  return chooseOption(c, 0);
}

const pickBiome = (c: Campaign): Biome => (['ruins', 'forest', 'lake'] as const)[Math.floor(rand(c) * 3)];

export const maxHpOf = (s: Soldier, t: Tech) =>
  8 + (s.traits.includes('tough') ? 3 : 0) + (t.armor ? 2 : 0) + ARMORS[s.armor].hp + s.perks.filter(p => p === 'hp').length * 2 + Math.round(((s.attr?.tough ?? 5) - 5) / 2.5);

/** Все действия лагеря возвращают текст ошибки или null. */
export function recruit(c: Campaign): string | null {
  if (c.roster.length >= MAX_ROSTER) return 'Табір повний.';
  if (c.scrap < COST.recruit) return 'Не вистачає трофеїв.';
  const used = new Set([...c.roster.map(s => s.name), ...c.fallen.map(f => f.name)]);
  const r = ROSTER.find(x => !used.has(x.name));
  c.scrap -= COST.recruit;
  c.roster.push(r ? mkSoldier(c, r.name, r.bio) : mkSoldier(c, `Рекрут ${c.nextId}`, 'Доброволець без досвіду.'));
  return null;
}

export function heal(c: Campaign, id: number): string | null {
  const s = c.roster.find(x => x.id === id);
  if (!s || (s.hpLoss === 0 && !s.fracture)) return 'Лікування не потрібне.';
  if (c.scrap < COST.heal) return 'Не вистачає трофеїв.';
  c.scrap -= COST.heal;
  s.hpLoss = 0;
  s.fracture = false;
  return null;
}

export function buy(c: Campaign, key: keyof Tech): string | null {
  if (c.tech[key]) return 'Уже вивчено.';
  if (c.scrap < COST[key]) return 'Не вистачає трофеїв.';
  c.scrap -= COST[key];
  c.tech[key] = true;
  return null;
}

/** Итоги миссии: раны остаются, павшие уходят в мемориал, победа даёт трофеи. */
const OBJS = ['clear', 'extract', 'hold', 'assassinate', 'sabotage', 'defend', 'storm', 'holdbld', 'hostage', 'bomb', 'counter', 'escort', 'ambush', 'raid'] as const;

/** Карта операций: 3 разных задания; каждая 5-я миссия — босс (единственный вариант). */
export function pickOptions(c: Campaign): MissionOption[] {
  if (c.missionNo % 5 === 0) return [{ objective: 'assassinate', biome: pickBiome(c), boss: true, risky: false }]; // боси на 5, 10 і фінал на 15
  const others = shuffle(OBJS.filter(o => o !== 'defend'), c);
  const vs = shuffle(Array.from({ length: DEFEND_KINDS.length }, (_, i) => i), c);
  // чаще всего предлагаем оборону в центре карты: два варианта из трёх
  const list: MissionOption[] = [
    { objective: others[0], biome: pickBiome(c), boss: false, risky: false },
    { objective: 'defend', biome: pickBiome(c), boss: false, risky: false, variant: vs[0] },
    { objective: 'defend', biome: pickBiome(c), boss: false, risky: true, variant: vs[1] },
  ];
  return shuffle(list, c);
}
export function chooseOption(c: Campaign, i: number): string | null {
  const o = c.options[i];
  if (!o) return 'Немає такого завдання';
  c.objective = o.objective; c.biome = o.biome; c.boss = o.boss; c.risky = o.risky; c.variant = o.variant ?? 0;
  return null;
}

export function finishMission(c: Campaign, s: GameState, deployed: number[]) {
  const grown: { name: string; up: string[] }[] = [];
  const keep: MissionOption = { objective: c.objective, biome: c.biome, boss: c.boss, risky: c.risky, variant: c.variant };
  for (const sol of [...c.roster]) {
    if (!deployed.includes(sol.id)) continue;
    const u = s.units.find(x => x.id === sol.id);
    if (!u || u.hp <= 0) {
      c.roster = c.roster.filter(x => x.id !== sol.id);
      c.fallen.push({ name: sol.name, mission: c.missionNo, kills: sol.kills + (u?.kills ?? 0), missions: sol.missions + 1, rank: sol.rank, cls: sol.cls, how: `${OBJECTIVE_NAME[c.objective]} · ${BIOME_NAME[c.biome]}` });
      continue;
    }
    sol.hpLoss = Math.max(0, u.maxHp - u.hp);
    sol.fracture = u.fracture;
    sol.kills += u.kills;
    sol.missions += 1;
    sol.xp += u.kills * 2 + 1 + (s.status === 'won' ? 1 : 0);
    while (sol.rank < XP_STEPS.length && sol.xp >= XP_STEPS[sol.rank]) { sol.rank += 1; sol.perkPoints += 1; }
    if (s.status === 'won') { const g = growAfter(sol, u); if (g.length) grown.push({ name: sol.name, up: g }); }
  }
  c.grown = grown; // що виросло за місію — показує табір
  c.roster.forEach(x => { x.hpLoss = Math.max(0, x.hpLoss - 3); }); // отдых между миссиями
  c.rng = (s.rng + Math.floor(rand(c) * 1e6)) >>> 0;
  { const alive = deployed.filter(id => s.units.some(u => u.id === id && u.hp > 0)).length; const n = recordMission(c.stats ??= emptyStats(), c.ach ??= [], s, alive, deployed.length, (c.cleared ?? []).length + (s.status === 'won' && s.huge && s.locId !== undefined && !(c.cleared ?? []).includes(s.locId) ? 1 : 0)); c.achNew = [...(c.achNew ?? []), ...n]; }
  for (const fg of s.foundGear ?? []) { const [gk, gid] = fg.split(':'); const list = (gk === 'helmet' ? (c.helmets ??= ['none', 'cap']) : gk === 'gear' ? (c.gears ??= ['kneepads']) : c.armors) as string[]; if (!list.includes(gid)) list.push(gid); }
  for (const w of s.found ?? []) if (!c.weapons.includes(w)) { c.weapons.push(w); } // найденное оружие открывается в лагере
  if (s.status === 'won' && s.huge && s.locId !== undefined && !(c.cleared ??= []).includes(s.locId)) { c.cleared.push(s.locId); c.scrap += 3; } // перше проходження локації: +3
  if (s.status === 'won') {
    c.scrap += 3 + c.missionNo + (c.objective === 'clear' ? 0 : c.objective === 'assassinate' || c.objective === 'sabotage' ? 3 : 2) + (c.boss ? 4 : 0) + (c.risky ? 3 : 0);
    if (c.boss && c.missionNo === FINAL_MISSION && !c.sandbox && !c.endless) c.won = true;
    c.missionNo += 1;
    c.options = pickOptions(c);
    chooseOption(c, 0);
  } else { // поразка — не кінець: трофеїв нема, загиблі втрачені, та сама місія з новим вибором завдань
    c.losses = (c.losses ?? 0) + 1;
    c.options = pickOptions(c);
    chooseOption(c, 0);
  }
  if (c.roster.length === 0) c.over = true; // кампанія завершується лише без жодного бійця
  c.event = undefined;
  if (s.survival) c.bestSurv = Math.max(c.bestSurv ?? 0, s.turnNo - 1);
  if (!c.sandbox && !c.over && rand(c) < 0.4) campEvent(c);
  const cmd = s.units.find(u => u.team === 'alien' && u.kind === 'commander' && u.name.startsWith('Командир '));
  if (cmd && !c.sandbox) {
    if (cmd.hp <= 0) { if (c.nemesis) c.event = `${c.event ? c.event + ' ' : ''}${cmd.name} нарешті загинув — більше не повернеться.`; c.nemesis = undefined; }
    else { c.nemesis = { name: cmd.name, lvl: Math.min(4, (c.nemesis?.name === cmd.name ? c.nemesis.lvl : 0) + 1) }; c.event = `${c.event ? c.event + ' ' : ''}${cmd.name} утік — він повернеться сильнішим.`; }
  }
  if (c.sandbox) { fillSandbox(c); sandboxMission(c, keep); } // песочница: миссия и отряд сохраняются
}

/** Випадкова подія в таборі: дрібний бонус або неприємність. */
function campEvent(c: Campaign) {
  const r = rand(c), pick = <T,>(a: T[]) => a[Math.floor(rand(c) * a.length)];
  if (r < 0.25) { const n = 2 + Math.floor(rand(c) * 3); c.scrap += n; c.event = `Місцеві принесли запаси: +${n} брухту.`; }
  else if (r < 0.45) { c.roster.forEach(x => { x.hpLoss = Math.max(0, x.hpLoss - 2); }); c.event = 'Тиха ніч без тривог — бійці виспались і підлікувались.'; }
  else if (r < 0.6 && c.roster.length < 8) { const s = mkSoldier(c, `Рекрут ${c.nextId}`, 'Прибився до табору сам — каже, бачив, що коїться.'); c.roster.push(s); c.event = `До табору прибився доброволець: ${s.name}.`; }
  else if (r < 0.78) { const n = Math.min(c.scrap, 2); c.scrap -= n; c.event = n ? `Злива затопила склад: −${n} брухту.` : 'Злива затопила порожній склад — втрат немає.'; }
  else if (c.roster.length) { const s = pick(c.roster); s.hpLoss += 2; c.event = `${s.name} травмувався на тренуванні (−2 HP на наступну місію).`; }
}

const CMD_NAMES = ['Ксет', 'Ворр', 'Тал-Ікс', 'Морг', 'Шрак', 'Зіал', 'Ург-Тан', 'Нікс'];
/** Командир прибульців отримує ім’я; той, що втік раніше, повертається сильнішим. */
export function nameCommander(c: Campaign, s: GameState) {
  const u = s.units.find(v => v.team === 'alien' && v.kind === 'commander' && v.name === 'Командир');
  if (!u || c.sandbox) return;
  if (c.nemesis) {
    const k = c.nemesis.lvl; u.name = c.nemesis.name; u.maxHp += 2 * k; u.hp = u.maxHp; u.aim += 3 * k;
    s.log.push(`Розвідка: тут знову ${u.name} — той, що втік від нас (${k === 1 ? 'вдруге' : `уже ${k + 1}-й раз`}). Він сильніший.`);
  } else u.name = `Командир ${CMD_NAMES[(c.missionNo * 7 + c.rng) % CMD_NAMES.length]}`;
}

/** Місія дня: одна місія з однаковим для всіх зерном (номер дня); загін — 4 бійці з базовим спорядженням. */
export function dailyCampaign(day: number): Campaign {
  const c = newCampaign('hard', (day * 2246822519) >>> 0);
  c.daily = day; c.missionNo = 4;
  const objs: Objective[] = ['clear', 'assassinate', 'sabotage', 'extract'];
  c.objective = objs[Math.floor(rand(c) * objs.length)]; c.biome = (['ruins', 'forest', 'lake'] as const)[Math.floor(rand(c) * 3)];
  c.boss = false; c.risky = false; c.tech.grenades = true;
  return c;
}
const DKEY = 'alien-pressure:daily';
export type DailyRec = { day: number; won: boolean; alive: number; turns: number };
export const loadDaily = (): DailyRec | null => { try { return JSON.parse(localStorage.getItem(DKEY) ?? 'null') as DailyRec | null; } catch { return null; } };
/** Рекорд дня: перемога > більше живих > менше ходів. */
export function recordDaily(r: DailyRec) {
  const p = loadDaily(), better = !p || p.day !== r.day || (+r.won - +p.won || r.alive - p.alive || p.turns - r.turns) > 0;
  if (better) try { localStorage.setItem(DKEY, JSON.stringify(r)); } catch { /* */ }
}

export function save(c: Campaign) {
  try { localStorage.setItem(c.sandbox ? KEY_SB : KEY, JSON.stringify(c)); } catch { /* нет доступа к хранилищу */ }
}
export function load(sandbox = false): Campaign | null {
  try {
    const raw = localStorage.getItem(sandbox ? KEY_SB : KEY);
    const c = raw ? (JSON.parse(raw) as Campaign) : null;
    if (!c || c.v !== 1) return null;
    c.objective ??= 'clear';
    c.tech.grenades ??= false;
    c.biome ??= 'ruins';
    c.mapSize ??= 44;
    c.weapons ??= ['rifle', 'smg'];
    c.armors ??= ['none'];
    c.helmets ??= ['none', 'cap']; c.gears ??= ['kneepads'];
    c.boss ??= false; c.risky ??= false; c.variant ??= 0; if (!c.sandbox) c.rt = true; c.rt ??= true; // реальний час — основний режим кампанії
    c.options ??= [{ objective: c.objective, biome: c.biome, boss: false, risky: false }];
    for (const s of c.roster) { s.xp ??= 0; s.rank ??= 0; s.perks ??= []; s.perkPoints ??= 0; s.weapon ??= 'rifle'; s.armor ??= 'none'; s.cls ??= 'assault'; s.attr ??= baseAttrs(); }
    return c;
  } catch { return null; }
}
export function clearSave(sandbox = false) {
  try { localStorage.removeItem(sandbox ? KEY_SB : KEY); } catch { /* ignore */ }
}

/** Очко звання: +1 до характеристики на вибір. */
export function raiseAttr(c: Campaign, id: number, k: AttrId): string | null {
  const s = c.roster.find(x => x.id === id);
  if (!s || s.perkPoints <= 0) return 'Немає очок підвищення.';
  const a = (s.attr ??= baseAttrs());
  if (a[k] >= 10) return 'Уже максимум.';
  a[k] += 1; s.perkPoints -= 1;
  return null;
}

export function choosePerk(c: Campaign, id: number, perk: PerkId): string | null {
  const s = c.roster.find(x => x.id === id);
  if (!s || s.perkPoints <= 0) return 'Немає очок підвищення.';
  s.perks.push(perk);
  s.perkPoints -= 1;
  return null;
}

/** Разблокировка оружия/брони за трофеи. */
export function unlock(c: Campaign, kind: 'weapon' | 'armor', id: WeaponId | ArmorId): string | null {
  const list = kind === 'weapon' ? c.weapons : c.armors;
  const cost = kind === 'weapon' ? WEAPONS[id as WeaponId].cost : ARMORS[id as ArmorId].cost;
  if ((list as string[]).includes(id)) return 'Уже відкрито.';
  if (c.scrap < cost) return 'Не вистачає трофеїв.';
  c.scrap -= cost;
  (list as string[]).push(id);
  return null;
}

/** Открыть каску/обвес/броню за трофеи. */
export function unlockGear(c: Campaign, kind: 'helmet' | 'gear' | 'armor', id: string): string | null {
  const tbl = kind === 'helmet' ? HELMETS : kind === 'gear' ? GEARS : ARMORS, list = (kind === 'helmet' ? (c.helmets ??= ['none', 'cap']) : kind === 'gear' ? (c.gears ??= ['kneepads']) : c.armors) as string[];
  const def = tbl[id]; if (!def) return 'Недоступно.';
  if (list.includes(id)) return 'Уже відкрито.';
  if (c.scrap < def.cost) return 'Не вистачає трофеїв.';
  c.scrap -= def.cost; list.push(id); return null;
}
const ownedGear = (c: Campaign, kind: 'helmet' | 'gear' | 'armor', id: string) => ((kind === 'helmet' ? c.helmets : kind === 'gear' ? c.gears : c.armors) as string[] | undefined)?.includes(id) || (kind === 'helmet' ? HELMETS[id]?.cost : kind === 'gear' ? GEARS[id]?.cost : ARMORS[id]?.cost) === 0;
export function setHelmet(c: Campaign, soldierId: number, id: string): string | null {
  const s = c.roster.find(x => x.id === soldierId); if (!s || !HELMETS[id] || !ownedGear(c, 'helmet', id)) return 'Недоступно.';
  if (!(c.helmets ??= []).includes(id)) c.helmets.push(id);
  s.helmet = id; return null;
}
export function toggleGearItem(c: Campaign, soldierId: number, id: string): string | null {
  const s = c.roster.find(x => x.id === soldierId); if (!s || !GEARS[id] || !ownedGear(c, 'gear', id)) return 'Недоступно.';
  const g = (s.gear ??= []);
  if (g.includes(id)) { s.gear = g.filter(x => x !== id); return null; }
  if (g.length >= GEAR_SLOTS) return `Лише ${GEAR_SLOTS} предмети обвісу — зніми щось.`;
  if (!(c.gears ??= []).includes(id)) c.gears.push(id);
  g.push(id); return null;
}
export function equip(c: Campaign, soldierId: number, kind: 'weapon' | 'armor', id: WeaponId | ArmorId): string | null {
  const s = c.roster.find(x => x.id === soldierId);
  const list = (kind === 'weapon' ? c.weapons : c.armors) as string[];
  if (kind === 'armor' && !list.includes(id) && ARMORS[id as ArmorId]?.cost === 0) list.push(id);
  if (kind === 'weapon' && !list.includes(id) && WEAPONS[id as WeaponId]?.cost === 0) list.push(id); // безкоштовне — відкривається саме
  if (!s || !list.includes(id)) return 'Недоступно.';
  if (kind === 'weapon') s.weapon = id as WeaponId; else s.armor = id as ArmorId;
  return null;
}

// --- сохранение посреди миссии ---
const MKEY = 'alien-pressure:mission';
export interface MissionSave { state: GameState; deployed: number[]; before: Campaign }

export function saveMission(m: MissionSave) {
  try { localStorage.setItem(MKEY, JSON.stringify(m)); } catch { /* ignore */ }
}
export function loadMission(): MissionSave | null {
  try {
    const raw = localStorage.getItem(MKEY);
    const m = raw ? (JSON.parse(raw) as MissionSave) : null;
    if (!m || m.state.status !== 'playing' || !Array.isArray(m.state.barrels) || !Array.isArray(m.state.mines) || !Array.isArray(m.state.height) || (m.state.size !== 44 && m.state.size !== 64)) return null; // старые сохранения несовместимы
    m.state.busy = false; m.state.aiming = null; m.state.turning = false; m.state.turn = 'human';
    return m;
  } catch { return null; }
}
export function clearMission() {
  try { localStorage.removeItem(MKEY); } catch { /* ignore */ }
}

export function setClass(c: Campaign, soldierId: number, cls: ClassId): string | null {
  const s = c.roster.find(x => x.id === soldierId);
  if (!s) return 'Недоступно.';
  s.cls = cls;
  return null;
}

export function setLoc(c: Campaign, i: number): string | null { c.loc = i; return null; }

export function setRt(c: Campaign, on: boolean): string | null { c.rt = on; return null; }

export function setMapSize(c: Campaign, size: 44 | 64 | 640 | 1024): string | null {
  c.mapSize = size;
  if (size >= 640) c.rt = true; // на огромной карте пошаговый режим неудобен
  return null;
}
