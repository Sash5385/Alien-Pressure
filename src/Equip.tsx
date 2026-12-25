import { useEffect, useState } from 'react';
import type { Campaign } from './game/campaign';
import { GEARS, GEAR_SLOTS, HELMETS, type GearDef } from './game/gear';
import { ARMORS } from './game/weapons';
import type { Soldier } from './game/types';
import { SoldierView } from './SoldierView';
import { thumb } from './render/thumbs';
import { btn, glass, HN, HUDF, HUDH } from './hud';

export type EquipTab = 'helm' | 'armor' | 'gear';
const panel = { ...glass, borderRadius: 12, padding: 12 };
const hex = (n?: number, d = '#4a5a34') => (n === undefined ? d : '#' + n.toString(16).padStart(6, '0'));
const ARMOR_COL: Record<string, string> = { jacket: '#4a5a34', vest: '#3b3f45', carrier: '#4a4f3a', stealth: '#3d5a3a', ghillie: '#5a5a30', plate: '#4a4e55', assault: '#33373d', exo: '#5a6068', heavy: '#2f3338', sapper: '#6a4a2a', riot: '#2b2e33' };

/** 3D-значок (рендер бійця в цій речі); поки готується — намальований. */
export function Icon(p: { kind: EquipTab; id: string; size?: number }) {
  const [, tick] = useState(0);
  const url = thumb(p.kind, p.id, () => tick(n => n + 1));
  if (url) return <img src={url} alt="" width={p.size ?? 72} height={p.size ?? 72} style={{ display: 'block', borderRadius: 8 }} />;
  return <FlatIcon {...p} />;
}

/** Намальований значок шолома / броні (вигляд спереду). */
function FlatIcon({ kind, id, size = 72 }: { kind: EquipTab; id: string; size?: number }) {
  const line = '#0a1420';
  if (kind === 'helm') {
    const d = HELMETS[id], c = hex(d?.color), look = d?.look ?? 'none';
    const head = <ellipse cx="32" cy="42" rx="13" ry="15" fill="#c98e6b" stroke={line} strokeWidth="1.5" />;
    const dome = (h = 18) => <path d={`M12 38 C12 ${38 - h - 4} 52 ${38 - h - 4} 52 38 Z`} fill={c} stroke={line} strokeWidth="1.5" />;
    return (
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        {look === 'none' && <><ellipse cx="32" cy="42" rx="13" ry="15" fill="none" stroke={HN.dim} strokeDasharray="3 3" /><path d="M20 24 h24" stroke={HN.dim} strokeDasharray="3 3" /></>}
        {look !== 'none' && look !== 'hood' && head}
        {look === 'cap' && <>{dome(12)}<ellipse cx="32" cy="38" rx="21" ry="4" fill={c} stroke={line} strokeWidth="1.5" /></>}
        {look === 'steel' && <>{dome()}<ellipse cx="32" cy="37" rx="22" ry="4" fill={c} stroke={line} strokeWidth="1.5" /></>}
        {look === 'kevlar' && <>{dome(19)}{[22, 32, 42].map(x => <path key={x} d={`M${x} 22 V37`} stroke={line} strokeWidth="1.5" />)}<path d="M13 40 L21 56 M51 40 L43 56" stroke={line} strokeWidth="1.5" /><rect x="22" y="33" width="20" height="5" fill="#2a2a20" /></>}
        {look === 'ach' && <>{dome(18)}<rect x="8" y="30" width="5" height="12" fill="#55595f" stroke={line} /><rect x="51" y="30" width="5" height="12" fill="#55595f" stroke={line} /><rect x="26" y="20" width="12" height="8" fill="#33373d" stroke={line} /></>}
        {look === 'boonie' && <><ellipse cx="32" cy="34" rx="29" ry="7" fill={c} stroke={line} strokeWidth="1.5" /><path d="M16 34 C16 14 48 14 48 34 Z" fill={c} stroke={line} strokeWidth="1.5" /><path d="M16 30 H48" stroke={line} strokeWidth="1" /></>}
        {look === 'nvg' && <>{dome(18)}<rect x="24" y="20" width="16" height="9" rx="2" fill="#1d2024" stroke={line} />{[27, 37].map(x => <circle key={x} cx={x} cy="28" r="4" fill="#6aff6a" stroke={line} />)}</>}
        {look === 'visor' && <>{dome(18)}<rect x="15" y="34" width="34" height="16" rx="3" fill="#4a9ad0" fillOpacity=".55" stroke={line} strokeWidth="1.5" /></>}
        {look === 'command' && <>{dome(18)}<rect x="14" y="30" width="36" height="4" fill="#c42a2a" /><path d="M52 34 L58 8" stroke={line} strokeWidth="2" /></>}
        {look === 'hood' && <><path d="M8 58 C4 14 60 14 56 58 L46 50 H18 Z" fill={c} stroke={line} strokeWidth="1.5" /><ellipse cx="32" cy="44" rx="11" ry="12" fill="#c98e6b" stroke={line} />{[14, 22, 30, 38, 46].map((x, i) => <path key={x} d={`M${x} 18 l-2 ${8 + (i % 2) * 3}`} stroke={i % 2 ? '#6a5a32' : '#3a4a22'} strokeWidth="2" />)}</>}
        {look === 'heavy' && <>{dome(19)}<rect x="13" y="34" width="38" height="20" rx="4" fill={c} stroke={line} strokeWidth="1.5" />{[20, 26, 32, 38, 44].map(x => <path key={x} d={`M${x} 38 V50`} stroke={line} strokeWidth="1.5" />)}</>}
      </svg>
    );
  }
  if (kind === 'armor') {
    const c = ARMOR_COL[id] ?? '#4a4e55', look = ARMORS[id]?.look ?? 'none';
    const body = <path d="M10 22 L22 14 H42 L54 22 L50 58 H14 Z" fill={look === 'none' ? 'none' : '#3a4a5a'} stroke={look === 'none' ? HN.dim : line} strokeWidth="1.5" strokeDasharray={look === 'none' ? '3 3' : undefined} />;
    return (
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        {body}
        {look === 'jacket' && id !== 'stealth' && <><path d="M10 22 L22 14 H42 L54 22 L50 58 H14 Z" fill={c} stroke={line} strokeWidth="1.5" /><path d="M26 14 L32 26 L38 14" fill="#2d3626" stroke={line} /><rect x="17" y="38" width="12" height="9" fill="#3a4630" stroke={line} /><rect x="35" y="38" width="12" height="9" fill="#3a4630" stroke={line} /></>}
        {look === 'vest' && <><path d="M18 18 L26 14 H38 L46 18 L44 56 H20 Z" fill={c} stroke={line} strokeWidth="1.5" /><rect x="23" y="22" width="18" height="22" fill="#555a62" stroke={line} /></>}
        {look === 'carrier' && <><path d="M16 18 L26 14 H38 L48 18 L46 56 H18 Z" fill={c} stroke={line} strokeWidth="1.5" /><rect x="22" y="20" width="20" height="20" fill="#555a62" stroke={line} />{[19, 29, 39].map(x => <rect key={x} x={x} y="44" width="8" height="11" fill="#2b3022" stroke={line} />)}</>}
        {(id === 'stealth' || look === 'ghillie') && <><path d="M10 22 L22 14 H42 L54 22 L50 58 H14 Z" fill={c} stroke={line} strokeWidth="1.5" />{Array.from({ length: 22 }, (_, i) => <path key={i} d={`M${14 + (i % 11) * 3.6} ${20 + Math.floor(i / 11) * 18} l${(i % 3) - 1} ${12 + (i % 4) * 2}`} stroke={['#6a8a3a', '#8a7a3a', '#35502a'][i % 3]} strokeWidth="2" />)}</>}
        {look === 'plate' && <><path d="M12 22 L22 14 H42 L52 22 L48 58 H16 Z" fill={c} stroke={line} strokeWidth="1.5" /><rect x="20" y="20" width="24" height="28" rx="3" fill="#6a707a" stroke={line} /><rect x="10" y="16" width="10" height="9" fill="#5a606a" stroke={line} /><rect x="44" y="16" width="10" height="9" fill="#5a606a" stroke={line} /></>}
        {look === 'exo' && <><path d="M10 22 L22 14 H42 L54 22 L50 58 H14 Z" fill="#2a2f36" stroke={line} strokeWidth="1.5" /><path d="M32 16 V56 M18 30 H46 M20 44 H44" stroke="#19d3ff" strokeWidth="2" />{[[18, 30], [46, 30], [20, 44], [44, 44]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r="3.5" fill="#9aa4ae" stroke={line} />)}</>}
        {(look === 'heavy' || look === 'sapper' || look === 'riot') && <><path d="M12 22 L22 14 H42 L52 22 L48 58 H16 Z" fill={c} stroke={line} strokeWidth="1.5" /><ellipse cx="12" cy="22" rx="8" ry="6" fill="#4a5058" stroke={line} /><ellipse cx="52" cy="22" rx="8" ry="6" fill="#4a5058" stroke={line} /><rect x="20" y="20" width="24" height="26" rx="3" fill="#5a606a" stroke={line} />{look === 'riot' && [28, 34, 40].map(y => <path key={y} d={`M20 ${y} H44`} stroke={line} />)}{look === 'sapper' && <rect x="16" y="48" width="32" height="6" fill="#d8742a" stroke={line} />}</>}
      </svg>
    );
  }
  const L = line, dark = '#2b3022', red = '#c42a2a';
  const G: Record<string, React.ReactElement> = {
    kneepads: <>{[22, 42].map(x => <g key={x}><rect x={x - 8} y="8" width="16" height="22" rx="4" fill="#3a3f45" stroke={L} /><ellipse cx={x} cy="40" rx="12" ry="10" fill="#23282a" stroke={L} strokeWidth="1.5" /><path d={`M${x - 8} 40 H${x + 8}`} stroke="#5a6068" /><rect x={x - 8} y="48" width="16" height="10" rx="3" fill="#3a3f45" stroke={L} /></g>)}</>,
    pouches: <>{[10, 25, 40].map(x => <g key={x}><rect x={x} y="22" width="14" height="26" rx="2" fill={dark} stroke={L} /><rect x={x} y="22" width="14" height="8" rx="2" fill="#3a4630" stroke={L} /><rect x={x + 5} y="27" width="4" height="4" fill="#9aa4ae" /></g>)}</>,
    backpack: <><rect x="14" y="10" width="36" height="46" rx="8" fill="#3a4a2c" stroke={L} strokeWidth="1.5" /><rect x="20" y="30" width="24" height="18" rx="3" fill="#2f3a24" stroke={L} /><path d="M20 10 V4 M44 10 V4" stroke={L} strokeWidth="3" /><path d="M32 30 V48" stroke={L} /></>,
    grenrig: <>{[12, 26, 40].map(x => <g key={x}><ellipse cx={x + 6} cy="36" rx="7" ry="10" fill="#2f4a23" stroke={L} strokeWidth="1.5" /><rect x={x + 3} y="22" width="6" height="5" fill="#9aa4ae" stroke={L} /><path d={`M${x + 6} 24 q6 -6 8 -2`} stroke="#d8d8d8" fill="none" /></g>)}<path d="M6 52 H58" stroke={L} strokeWidth="3" /></>,
    smokerig: <>{[0, 1, 2].map(i => <g key={i}><rect x={13 + i * 13} y="16" width="10" height="34" rx="3" fill="#cfd3d6" stroke={L} /><rect x={13 + i * 13} y="16" width="10" height="7" fill={i === 2 ? red : '#8a929a'} stroke={L} /></g>)}</>,
    ifak: <><rect x="10" y="16" width="44" height="32" rx="5" fill="#2f3a24" stroke={L} strokeWidth="1.5" /><rect x="28" y="22" width="8" height="20" fill={red} /><rect x="22" y="28" width="20" height="8" fill={red} /></>,
    tourniquet: <><rect x="22" y="6" width="20" height="52" rx="8" fill="#c98e6b" stroke={L} /><rect x="20" y="24" width="24" height="14" rx="3" fill={red} stroke={L} /><path d="M32 6 V24" stroke="none" /><rect x="29" y="14" width="6" height="26" fill="#111" opacity=".55" /></>,
    gloves: <><path d="M14 56 V30 q0 -6 5 -6 q3 -14 6 -2 l2 -14 q4 -2 5 6 l1 -8 q4 -1 4 6 l1 -3 q4 0 4 6 V40 q0 16 -12 16 Z" fill="#1b1d1a" stroke="#5a6068" strokeWidth="1.5" /><path d="M20 44 H46" stroke="#5a6068" /></>,
    goggles: <><path d="M6 24 H58 V40 H6 Z" fill="none" /><rect x="8" y="22" width="22" height="20" rx="8" fill="#4a9ad0" fillOpacity=".6" stroke={L} strokeWidth="2" /><rect x="34" y="22" width="22" height="20" rx="8" fill="#4a9ad0" fillOpacity=".6" stroke={L} strokeWidth="2" /><path d="M30 30 H34 M2 30 H8 M56 30 H62" stroke={L} strokeWidth="3" /></>,
    laser: <><rect x="8" y="24" width="30" height="16" rx="3" fill="#2a2e32" stroke={L} strokeWidth="1.5" /><circle cx="40" cy="32" r="5" fill="#ff3b3b" stroke={L} /><path d="M45 32 H62" stroke="#ff3b3b" strokeWidth="2" /><rect x="14" y="28" width="8" height="4" fill="#5a6068" /></>,
    headset: <><path d="M12 38 C12 10 52 10 52 38" fill="none" stroke="#2a2e32" strokeWidth="5" /><rect x="6" y="32" width="12" height="20" rx="5" fill="#33373d" stroke={L} strokeWidth="1.5" /><rect x="46" y="32" width="12" height="20" rx="5" fill="#33373d" stroke={L} strokeWidth="1.5" /><path d="M50 52 q-4 6 -14 6" stroke={L} strokeWidth="2" fill="none" /><circle cx="35" cy="58" r="2.5" fill="#9aa4ae" /></>,
    flask: <><rect x="22" y="6" width="20" height="8" rx="2" fill="#2a2e32" stroke={L} /><path d="M20 16 H44 V54 q0 6 -6 6 H26 q-6 0 -6 -6 Z" fill="#5a6a3a" stroke={L} strokeWidth="1.5" /><rect x="20" y="26" width="24" height="16" fill="#3a4630" /></>,
    sling: <><path d="M10 6 L54 58" stroke="#1b1d1a" strokeWidth="7" /><path d="M10 6 L54 58" stroke="#5a6068" strokeWidth="1" strokeDasharray="3 3" /><rect x="44" y="46" width="14" height="10" rx="2" fill="#9aa4ae" stroke={L} /></>,
  };
  return <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">{G[id] ?? <text x="32" y="42" textAnchor="middle" fontSize="28">{GEARS[id]?.icon}</text>}</svg>;
}

const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);

/** Показники предмета для порівняння: значення й чи «більше — краще». */
type StatK = 'hp' | 'cut' | 'hcut' | 'aim' | 'move' | 'stealth' | 'sight' | 'bag' | 'gren' | 'smoke' | 'heal' | 'sta' | 'bleedRes' | 'morale' | 'kneelAim' | 'kg';
const STAT: Record<StatK, { n: string; fmt: (v: number) => string; less?: boolean }> = {
  hp: { n: 'Здоров’я', fmt: v => `${sign(v)} HP` },
  cut: { n: 'Захист', fmt: v => `−${v} шкоди` },
  hcut: { n: 'Захист голови', fmt: v => `голова −${v}% шкоди` },
  aim: { n: 'Влучність', fmt: v => `${sign(v)}` },
  move: { n: 'Хід', fmt: v => `${sign(v)} хід` },
  stealth: { n: 'Непомітність', fmt: v => `непомітн. ${Math.round(v * 100)}%` },
  sight: { n: 'Зір', fmt: v => `${sign(v)} зір` },
  bag: { n: 'Слоти рюкзака', fmt: v => `${sign(v)}` },
  gren: { n: 'Гранати', fmt: v => `${sign(v)}` },
  smoke: { n: 'Димові', fmt: v => `${sign(v)}` },
  heal: { n: 'Лікування', fmt: v => `${sign(v)}` },
  sta: { n: 'Витривалість', fmt: v => `${sign(v)}` },
  bleedRes: { n: 'Від кровотечі', fmt: v => `кровотеча −${Math.round(v * 100)}%` },
  morale: { n: 'Мораль', fmt: v => `${sign(v)}` },
  kneelAim: { n: 'Влучність з коліна', fmt: v => `${sign(v)}` },
  kg: { n: 'Вага', fmt: v => `${Math.round(v * 10) / 10} кг`, less: true },
};
type Def = { name: string; desc: string; kg: number; cost: number };
function statsOf(kind: EquipTab, id: string | null): Partial<Record<StatK, number>> & { nvg?: boolean; radio?: boolean; sling?: boolean } {
  if (!id) return {};
  if (kind === 'armor') { const d = ARMORS[id as keyof typeof ARMORS]; return d ? { hp: d.hp, cut: d.cut, aim: d.aim, move: d.move, stealth: d.stealth, kg: d.kg } : {}; }
  const d = (kind === 'helm' ? HELMETS : GEARS)[id]; if (!d) return {};
  const { nvg, radio, ...num } = d.fx; return { ...(num as Partial<Record<StatK, number>>), kg: d.kg, nvg, radio, sling: id === 'sling' };
}
/** Рідкість за ціною: смужка кольору на картці. */
const tier = (cost: number) => cost === 0 ? { c: '#9aa4b4', n: 'базове' } : cost <= 3 ? { c: '#2fae4a', n: 'звичайне' } : cost <= 7 ? { c: '#2f8fff', n: 'добре' } : cost <= 10 ? { c: '#9b4dff', n: 'рідкісне' } : { c: '#ff8a1f', n: 'елітне' };

/** Чіпи ефектів; з `base` — колір за тим, краще чи гірше за надягнуте. */
function Chips({ s, base, small }: { s: ReturnType<typeof statsOf>; base?: ReturnType<typeof statsOf>; small?: boolean }) {
  const keys = (Object.keys(STAT) as StatK[]).filter(k => k !== 'kg' && (s[k] ?? 0) !== 0);
  const out = keys.map(k => {
    const v = s[k] ?? 0, b = base?.[k] ?? 0, better = STAT[k].less ? v < b : v > b, same = v === b;
    const col = !base || same ? '#e9eef6' : better ? '#d6f5dc' : '#ffdcd6', fg = !base || same ? HN.fg : better ? '#1d7a32' : '#b3261e';
    return <span key={k} style={{ background: col, color: fg, borderRadius: 6, padding: small ? '1px 5px' : '2px 6px', fontSize: small ? 10.5 : 11.5, fontWeight: 800, whiteSpace: 'nowrap' }}>{STAT[k].fmt(v)}{k === 'aim' || k === 'gren' || k === 'bag' || k === 'heal' || k === 'sta' || k === 'morale' || k === 'smoke' || k === 'kneelAim' ? ' ' + STAT[k].n.toLowerCase() : ''}</span>;
  });
  if (s.nvg) out.push(<span key="nvg" style={{ background: '#e9eef6', borderRadius: 6, padding: '1px 5px', fontSize: small ? 10.5 : 11.5, fontWeight: 800 }}>ПНБ</span>);
  if (s.sling) out.push(<span key="sling" style={{ background: '#e9eef6', borderRadius: 6, padding: '1px 5px', fontSize: small ? 10.5 : 11.5, fontWeight: 800 }}>зброя −2 кг</span>);
  if (s.radio) out.push(<span key="radio" style={{ background: '#e9eef6', borderRadius: 6, padding: '1px 5px', fontSize: small ? 10.5 : 11.5, fontWeight: 800 }}>рація</span>);
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>{out.length ? out : <span style={{ fontSize: 11, color: HN.dim }}>без ефектів</span>}</div>;
}

/** Вікно екіпірування: зліва (на телефоні — вгорі) боєць приміряє вибране, порівняння з надягнутим і кнопка дії; справа список речей. */
/** Телефон боком: ширина колонки з бійцем і колонки показників. */
export const landCols = () => { const w = window.innerWidth; return { sw: Math.round(Math.max(150, Math.min(200, w * 0.24))), rw: Math.round(Math.max(170, Math.min(220, w * 0.26))) }; };
export type EquipPreview = { helmet?: string; armor: Soldier['armor']; gear: string[] };
export function Equip({ c, soldier, tab: t0, onEquip, onBuy, onClose, side, onPreview }: {
  c: Campaign; soldier: Soldier; tab: EquipTab;
  onEquip: (kind: EquipTab, id: string) => void; onBuy: (kind: EquipTab, id: string) => void; onClose: () => void;
  side?: { left: number; top: number; right: number; bottom: number }; onPreview?: (pv: EquipPreview) => void; // side: телефон — панель поруч із бійцем, приміряє боєць на екрані загону
}) {
  const [tab, setTab] = useState<EquipTab>(t0);
  const [pick, setPick] = useState<string | null>(null);
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => { const r = () => setVw(window.innerWidth); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('resize', r); addEventListener('keydown', k); return () => { removeEventListener('resize', r); removeEventListener('keydown', k); }; }, [onClose]);
  const narrow = vw < 760;
  const TABS: [EquipTab, string, string][] = [['helm', '⛑', 'Шоломи'], ['armor', '▣', 'Броня'], ['gear', '✦', 'Обвіс']];
  const gearOn = soldier.gear ?? [];
  const items: { id: string; d: Def; own: boolean; on: boolean }[] =
    tab === 'helm' ? Object.entries(HELMETS).map(([id, d]: [string, GearDef]) => ({ id, d, own: d.cost === 0 || (c.helmets ?? []).includes(id), on: (soldier.helmet ?? 'none') === id }))
    : tab === 'armor' ? Object.entries(ARMORS).map(([id, d]) => ({ id, d, own: d.cost === 0 || c.armors.includes(id), on: soldier.armor === id }))
    : Object.entries(GEARS).map(([id, d]: [string, GearDef]) => ({ id, d, own: d.cost === 0 || (c.gears ?? []).includes(id), on: gearOn.includes(id) }));
  const curId = tab === 'helm' ? (soldier.helmet ?? 'none') : tab === 'armor' ? soldier.armor : null;
  const sel = items.find(i => i.id === pick) ?? items.find(i => i.on) ?? items[0];
  const cur = statsOf(tab, curId), nxt = statsOf(tab, sel.id);
  // гравцеві видно, як виглядатиме боєць із вибраним
  const pv = { helmet: soldier.helmet, armor: soldier.armor, gear: gearOn };
  if (tab === 'helm') pv.helmet = sel.id; else if (tab === 'armor') pv.armor = sel.id as Soldier['armor'];
  else if (!sel.on && gearOn.length < GEAR_SLOTS) pv.gear = [...gearOn, sel.id];
  const full = tab === 'gear' && !sel.on && gearOn.length >= GEAR_SLOTS;
  const poor = !sel.own && c.scrap < sel.d.cost;
  const act = sel.on ? (tab === 'gear' ? 'Зняти' : '✓ Надягнуто') : sel.own ? (full ? `Слоти зайняті (${GEAR_SLOTS}/${GEAR_SLOTS})` : 'Надягти') : poor ? `Бракує ${sel.d.cost - c.scrap} тр.` : `Купити й надягти · ${sel.d.cost} тр.`;
  const actOff = (sel.on && tab !== 'gear') || (sel.own && full) || poor;
  const doAct = () => { if (actOff) return; if (sel.own) onEquip(tab, sel.id); else onBuy(tab, sel.id); };
  const kgDelta = tab === 'gear' ? (sel.on ? -sel.d.kg : full ? 0 : sel.d.kg) : sel.d.kg - (cur.kg ?? 0);
  const tr = tier(sel.d.cost);
  const pvKey = JSON.stringify(pv);
  useEffect(() => { onPreview?.(JSON.parse(pvKey)); }, [pvKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const preview = (
    <div style={{ ...panel, padding: narrow ? 8 : 12, display: 'grid', gridTemplateColumns: narrow && !side ? `${vw < 360 ? 104 : 124}px minmax(0,1fr)` : '1fr', gap: narrow ? 8 : 10, alignItems: 'start', position: 'sticky', top: narrow ? 0 : 8, zIndex: 2, boxShadow: '0 6px 18px rgba(0,0,0,.25)' }}>
      {!side && <div style={{ display: 'grid', justifyItems: 'center', background: 'radial-gradient(circle at 50% 40%, #3b5378, #16213a 75%)', borderRadius: 10 }}>
        <SoldierView weapon={soldier.weapon} armor={pv.armor} helmet={pv.helmet} gear={pv.gear} sec={soldier.sec} grenades={3} mags={2} width={narrow ? (vw < 360 ? 104 : 124) : 276} height={narrow ? (vw < 360 ? 150 : 172) : 300} />
      </div>}
      <div style={{ display: 'grid', gap: narrow ? 5 : 8, minWidth: 0 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase', color: tr.c }}>{tr.n}{sel.on ? ' · надягнуто' : sel.own ? ' · твоє' : ''}</div>
          <b style={{ fontSize: narrow ? 14 : 17, lineHeight: 1.15, display: 'block' }}>{sel.d.name}</b>
          {sel.d.desc && <div style={{ fontSize: narrow ? 11 : 12, color: HN.dim, lineHeight: 1.3, marginTop: 2 }}>{sel.d.desc}</div>}
        </div>
        <Chips s={nxt} base={tab === 'gear' ? undefined : cur} small={narrow} />
        <div style={{ fontSize: narrow ? 11 : 12, color: HN.dim, fontWeight: 700 }}>
          Вага {Math.round(sel.d.kg * 10) / 10} кг{kgDelta !== 0 && <span style={{ color: kgDelta > 0 ? '#b3261e' : '#1d7a32' }}> ({kgDelta > 0 ? '+' : '−'}{Math.round(Math.abs(kgDelta) * 10) / 10} кг до бійця)</span>}
          {tab !== 'gear' && curId && curId !== sel.id && <div style={{ fontWeight: 600 }}>Зараз: {(tab === 'helm' ? HELMETS[curId]?.name : ARMORS[curId as keyof typeof ARMORS]?.name) ?? '—'}</div>}
          {tab === 'gear' && <div style={{ fontWeight: 600 }}>Слоти обвісу: {gearOn.length}/{GEAR_SLOTS}</div>}
        </div>
        <button onClick={doAct} disabled={actOff} style={{ ...btn(!actOff && !sel.on), padding: narrow ? '7px 8px' : '10px 12px', fontSize: narrow ? 12.5 : 14, opacity: actOff ? 0.6 : 1, cursor: actOff ? 'default' : 'pointer' }}>{act}</button>
      </div>
    </div>
  );

  const list = (
    <div style={{ display: 'grid', gridTemplateColumns: vw >= 1000 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0,1fr)', gap: 6, alignContent: 'start' }}>
      {items.map(it => {
        const s = statsOf(tab, it.id), t2 = tier(it.d.cost), isSel = it.id === sel.id;
        return (
          <button key={it.id} title={it.d.desc} onClick={() => setPick(it.id)} onDoubleClick={() => { setPick(it.id); if (it.own && !(it.on && tab !== 'gear')) onEquip(tab, it.id); }}
            style={{ ...panel, padding: '6px 8px 6px 11px', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: HN.fg, display: 'grid', gridTemplateColumns: `${narrow ? 50 : 60}px minmax(0,1fr) auto`, gap: 8, alignItems: 'center', position: 'relative', overflow: 'hidden',
              background: isSel ? '#fff8d6' : '#fff', outline: isSel ? `3px solid ${HN.sel}` : 'none', outlineOffset: -3 }}>
            <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, background: t2.c }} />
            <span style={{ display: 'grid', placeItems: 'center', background: '#eef2f8', borderRadius: 8, opacity: it.own ? 1 : 0.75 }}><Icon kind={tab} id={it.id} size={narrow ? 48 : 58} /></span>
            <span style={{ display: 'grid', gap: 3, minWidth: 0 }}>
              <b style={{ fontSize: 13, lineHeight: 1.1 }}>{it.d.name}</b>
              <Chips s={s} base={tab === 'gear' ? undefined : cur} small />
            </span>
            <span style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: '.06em', textAlign: 'right', whiteSpace: 'nowrap', color: it.on ? HN.good : it.own ? HN.dim : c.scrap >= it.d.cost ? HN.warn : '#b3261e' }}>
              {it.on ? '✓' : it.own ? `${it.d.kg} кг` : `${it.d.cost} тр.`}
            </span>
          </button>
        );
      })}
    </div>
  );

  if (side) return ( // телефон боком: вибір праворуч, 3D-боєць ліворуч лишається видно
    <div style={{ position: 'fixed', ...side, zIndex: 60, background: 'rgba(22,33,58,.97)', border: `3px solid ${HN.line}`, borderRadius: 14, boxShadow: `0 3px 0 ${HN.line}`, padding: 8, fontFamily: HUDF, color: HN.fg, boxSizing: 'border-box', display: 'grid', gridTemplateRows: 'auto minmax(0,1fr)', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {TABS.map(([k, ic, n]) => <button key={k} style={{ ...btn(tab === k), flex: 1, padding: '5px 4px', fontSize: 12 }} onClick={() => { setTab(k); setPick(null); }}>{ic} {n}</button>)}
        <b style={{ background: HN.sel, color: HN.fg, borderRadius: 8, padding: '3px 8px', fontSize: 12, border: `2px solid ${HN.line}`, whiteSpace: 'nowrap' }}>🏆 {c.scrap}</b>
        <button style={{ ...btn(false), padding: '4px 10px' }} onClick={onClose} aria-label="Закрити">✕</button>
      </div>
      <div style={vw < 600 ? { display: 'grid', gridTemplateRows: 'auto minmax(0,1fr)', gap: 6, minHeight: 0 } : { display: 'grid', gridTemplateColumns: `${vw < 760 ? 170 : 200}px minmax(0,1fr)`, gap: 8, minHeight: 0 }}>
        <div style={{ overflowY: 'auto', minHeight: 0, maxHeight: vw < 600 ? '42vh' : undefined }}>{preview}</div>
        <div style={{ overflowY: 'auto', minHeight: 0 }}>{list}</div>
      </div>
    </div>
  );
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(22,33,58,.96)', overflow: 'auto', padding: narrow ? 8 : 14, fontFamily: HUDF, color: HN.fg, boxSizing: 'border-box' }} onClick={onClose}>
      <div style={{ maxWidth: 1060, margin: '0 auto', display: 'grid', gap: 8 }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <b style={{ fontFamily: HUDH, letterSpacing: '.04em', fontSize: narrow ? 12 : 14, color: '#fff', minWidth: 0 }}>ЕКІПІРУВАННЯ · {soldier.name}</b>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
            <b style={{ background: HN.sel, color: HN.fg, borderRadius: 8, padding: '3px 9px', fontSize: 12.5, border: `2px solid ${HN.line}` }}>🏆 {c.scrap}</b>
            <button style={{ ...btn(false), padding: '4px 12px' }} onClick={onClose} aria-label="Закрити">✕</button>
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
          {TABS.map(([k, ic, n]) => <button key={k} style={{ ...btn(tab === k), padding: narrow ? '6px 4px' : undefined }} onClick={() => { setTab(k); setPick(null); }}>{ic} {n}</button>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : '300px minmax(0, 1fr)', gap: 10, alignItems: 'start' }}>
          {preview}
          {list}
        </div>
        <div style={{ fontSize: 11, color: '#c8d4ea', textAlign: 'center' }}>Тапни річ — боєць її приміряє. Придбане лишається назавжди{narrow ? '' : ' · подвійний клік — одразу надягти'}.</div>
      </div>
    </div>
  );
}
