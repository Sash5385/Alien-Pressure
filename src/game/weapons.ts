import type { ArmorId, LaunchKind, WeaponId } from './types';

export interface WeaponDef {
  name: string;
  desc: string;
  aim: number;
  dmg: [number, number];
  ammo: number;
  range: number;
  burst: number; // патронов в очереди (визуально)
  falloffFrom: number; // с какой дистанции падает меткость
  falloff: number; // % за клетку сверх этого
  move: number; // бонус/штраф к ходу
  cost: number; // трофеев за разблокировку
  launch?: LaunchKind; // оружие стреляет гранатами по клетке
  kg: number; // вес, кг
  pen?: number; // пробитие брони: снижает защиту цели
  recoil?: number; // отдача: каждый выстрел подряд снижает меткость
  noise?: number; // радиус слышимости выстрела, клеток
  alien?: boolean; // зброя прибульців: енергетична, сама перезаряджається (магазини не потрібні), лише трофей
}

import { CATALOG, specDesc } from './catalog';
const BASE: Record<string, WeaponDef> = {
  rifle: { kg: 3.6, name: 'Автомат', desc: 'Універсальний: дальність 14, 5 набоїв', aim: 70, dmg: [2, 4], ammo: 5, range: 14, burst: 3, falloffFrom: 6, falloff: 3, move: 0, cost: 0 },
  smg: { kg: 2.9, name: 'Пістолет-кулемет', desc: '8 набоїв, хід +1, дальність 10', aim: 78, dmg: [2, 4], ammo: 8, range: 10, burst: 4, falloffFrom: 5, falloff: 3, move: 1, cost: 0 },
  shotgun: { kg: 3.8, name: 'Дробовик', desc: 'Шкода 4–6, але влучність швидко падає далі 3 клітинок', aim: 80, dmg: [4, 6], ammo: 3, range: 8, burst: 1, falloffFrom: 3, falloff: 6, move: 0, cost: 5 },
  sniper: { kg: 5.2, name: 'Снайперська гвинтівка', desc: 'Дальність 20, шкода 3–5, 3 набої, хід −1', aim: 70, dmg: [3, 5], ammo: 3, range: 20, burst: 1, falloffFrom: 10, falloff: 1, move: -1, cost: 7 },
  launcher: { kg: 7.5, name: 'Гранатомет', desc: 'Граната по видимій точці: дальність 3–13, вибух радіусом 1,5, 2 заряди, хід −1', aim: 60, dmg: [0, 0], ammo: 2, range: 13, burst: 1, falloffFrom: 99, falloff: 0, move: -1, cost: 8, launch: 'launcher' },
  mortar: { kg: 12, name: 'Міномет', desc: 'Навісом по будь-якій дослідженій клітинці без лінії вогню: дальність 7–24, радіус 2, 2 AP, 3 міни, хід −2', aim: 60, dmg: [0, 0], ammo: 3, range: 24, burst: 1, falloffFrom: 99, falloff: 0, move: -2, cost: 10, launch: 'mortar' },
  ags: { kg: 14, name: 'АГС', desc: 'Станковий автоматичний гранатомет: 2 AP, залп із трьох гранат із розкидом, радіус 1, 6 гранат, хід −2', aim: 60, dmg: [0, 0], ammo: 6, range: 14, burst: 3, falloffFrom: 99, falloff: 0, move: -2, cost: 12, launch: 'ags' },
  // зброя прибульців: трофеї з убитих, магазини не потрібні — батарея відновлюється при перезаряджанні
  blaster: { kg: 1.3, name: 'Бластер', desc: 'Зброя прибульців: енергетичний пістолет, пробиття +1, перезаряджання без магазинів', aim: 76, dmg: [2, 4], ammo: 7, range: 10, burst: 1, falloffFrom: 5, falloff: 3, move: 1, cost: 99, alien: true, pen: 1, recoil: 2, noise: 12 },
  pulse: { kg: 3.4, name: 'Імпульсна гвинтівка', desc: 'Зброя прибульців: черга з 3 імпульсів, пробиття +1, перезаряджання без магазинів', aim: 74, dmg: [2, 4], ammo: 8, range: 14, burst: 3, falloffFrom: 7, falloff: 3, move: 0, cost: 99, alien: true, pen: 1, recoil: 3, noise: 16 },
  laser: { kg: 4.4, name: 'Лазерна гвинтівка', desc: 'Зброя прибульців: точний промінь на 20 клітинок без віддачі, пробиття +2, перезаряджання без магазинів', aim: 82, dmg: [3, 5], ammo: 4, range: 20, burst: 1, falloffFrom: 12, falloff: 1, move: -1, cost: 99, alien: true, pen: 2, recoil: 1, noise: 10 },
  plasma: { kg: 8.5, name: 'Плазмовий кулемет', desc: 'Зброя прибульців: черга з 4 згустків плазми, шкода 3–5, пробиття +2, хід −1, перезаряджання без магазинів', aim: 66, dmg: [3, 5], ammo: 12, range: 12, burst: 4, falloffFrom: 6, falloff: 3, move: -1, cost: 99, alien: true, pen: 2, recoil: 5, noise: 24 },
};
export const ALIEN_WEAPONS = ['blaster', 'pulse', 'laser', 'plasma'] as const;
export const isAlienWeapon = (id?: string) => !!id && !!BASE[id]?.alien;

/** Базовые 7 видов и каталог из 100 (пистолеты, автоматы, винтовки, пулемёты). */
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  ...Object.fromEntries(Object.entries(BASE).map(([k, w]) => [k, { pen: { rifle: 1, smg: 0, shotgun: 0, sniper: 2 }[k] ?? 0, recoil: { rifle: 7, smg: 4, shotgun: 12, sniper: 10 }[k] ?? 5, noise: { rifle: 22, smg: 18, shotgun: 20, sniper: 32 }[k] ?? 24, ...w }])),
  ...Object.fromEntries(CATALOG.map(g => [g.id, { name: g.name, desc: specDesc(g), aim: g.stats.aim, dmg: g.stats.dmg, ammo: g.stats.ammo, range: g.stats.range, burst: g.stats.burst, falloffFrom: g.stats.falloffFrom, falloff: g.stats.falloff, move: g.stats.move, cost: g.stats.cost, kg: g.stats.kg, pen: g.stats.pen, recoil: g.stats.recoil, noise: g.stats.noise } as WeaponDef])),
};

export interface ArmorDef { stealth?: number; blast?: number; look?: 'none' | 'jacket' | 'vest' | 'carrier' | 'plate' | 'heavy' | 'exo' | 'sapper' | 'ghillie' | 'riot'; kg: number; name: string; desc: string; hp: number; cut: number; move: number; aim: number; cost: number }

export const ARMORS: Record<ArmorId, ArmorDef> = {
  none: { kg: 0, name: 'Без броні', desc: '', hp: 0, cut: 0, move: 0, aim: 0, cost: 0, look: 'none' },
  jacket: { kg: 1.2, name: 'Тактична куртка', desc: '+1 HP, трохи менш помітний', hp: 1, cut: 0, move: 0, aim: 0, cost: 1, stealth: 0.05, look: 'jacket' },
  vest: { kg: 2.5, name: 'Бронежилет', desc: '+2 HP', hp: 2, cut: 0, move: 0, aim: 0, cost: 3, look: 'vest' },
  carrier: { kg: 3.6, name: 'Плитоноска', desc: '+2 HP, +1 слот рюкзака, −1 шкоди від слабких куль', hp: 2, cut: 0, move: 0, aim: 0, cost: 4, look: 'carrier' },
  stealth: { kg: 2.2, name: 'Розвідувальний камуфляж', desc: '+1 HP, на 25% важче помітити, +2 влучності', hp: 1, cut: 0, move: 0, aim: 2, cost: 5, stealth: 0.25, look: 'jacket' },
  ghillie: { kg: 3.4, name: 'Маскхалат «Лісовик»', desc: 'на 40% важче помітити, +3 влучності, хід −1', hp: 0, cut: 0, move: -1, aim: 3, cost: 6, stealth: 0.4, look: 'ghillie' },
  plate: { kg: 5.5, name: 'Бронепластини', desc: '−1 шкоди від кожного влучання', hp: 0, cut: 1, move: 0, aim: 0, cost: 6, look: 'plate' },
  assault: { kg: 6.5, name: 'Штурмова броня', desc: '+2 HP, −1 шкоди, влучність −2', hp: 2, cut: 1, move: 0, aim: -2, cost: 8, look: 'plate' },
  exo: { kg: 9, name: 'Екзоскелет', desc: '−1 шкоди, +3 HP, хід −1, влучність −5', hp: 3, cut: 1, move: -1, aim: -5, cost: 9, look: 'exo' },
  heavy: { kg: 9.5, name: 'Важка броня', desc: '+3 HP, −1 шкоди, хід −1, влучність −3', hp: 3, cut: 1, move: -1, aim: -3, cost: 10, look: 'heavy' },
  sapper: { kg: 11, name: 'Саперний костюм', desc: '+3 HP, −1 шкоди, вибухи б’ють на 2 слабше, хід −1, влучність −4', hp: 3, cut: 1, move: -1, aim: -4, cost: 11, blast: 2, look: 'sapper' },
  riot: { kg: 13, name: 'Штурмовий щит-костюм', desc: '+3 HP, −2 шкоди, хід −2, влучність −6', hp: 3, cut: 2, move: -2, aim: -6, cost: 13, look: 'riot' },
};
