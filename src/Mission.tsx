import { newRec, recFrame, Replay, type Rec } from './Replay';
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { runAlienTurn } from './game/ai';
import { braceGun, isBraced, restSpot, unbrace, tickCars, breachTile, setBreach, fireBreach, setAutoReact, autoReact, hitParts, PART_NAME, canFire as armsOk, canSelfBlast, immobile, type BodyPart, callSupply, radioReady, droneReady, aimedShot, bandage, bandageTargets, canLaunch, LAUNCH, peekShot, peekTile, canMelee, canRevive, coverSource, melee, revive, canShootBarrel, checkEnd, digIn, setStance, trenchAt, hitChance, isVisible, living, log, medicHeal, mineTile, nearBeacon, placeCharge, placeMine, reload, shoot, shootBarrel, startHumanTurn, suppress } from './game/combat';
import { CLASSES } from './game/classes';
import type { GameState, Unit } from './game/types';
import { btn, cta, glass, loadUi, saveUi, UI_NAMES, UI_SCALES, VERSION, loadTheme, saveTheme } from './ui';
import { TRAITS } from './game/traits';
import { reinforce } from './game/mission';
import { GameView, setTimeScale, WEATHER_NAME, weatherOf, type Weather } from './render/GameView';
import { rtTick, orderAttack, orderMove, TURN_SECS, CD_PER_AP, canQuick, tapSoldier, type RtHooks } from './game/rt';
import { bldgAt, flOf, stairPos } from './game/floors';
import { clearBuilding, focusFire, holdAll, regroup } from './game/orders';
import { maxLevel } from './render/buildings';
import { todLabel } from './game/tod';
import { weaponIcon } from './render/models';
import { kickDoor, nearDoor, openQuiet } from './game/doors';
import { SMOKE, SMOKE_IDS, smokeCount } from './game/smoke';
import { getVolumes, setVolumes, isMusicOn, setMusicOn, setTension, startMusic, stopMusic } from './audio';
import { Tutorial, resetTutorial } from './Tutorial';
import { actOf } from './game/story';
import { Help } from './Help';
import { BagIcon, type BagKind } from './BagIcons';
import { MapUI, type RadialItem } from './MapUI';
import { type BagItem, bagOf, bagUsed, canSwap, capOf, dropItem, encumbrance, loadOf, giveItem, takers, searchStash, stashNear, swapWeapons, takeWeapon, weaponHere } from './game/inventory';
import { loadModels } from './render/models';
import { isMuted, setMuted, sfx } from './audio';
import { BIOME_NAME } from './game/difficulty';
import { ARMORS, isAlienWeapon, WEAPONS } from './game/weapons';

/** Мінікарта: рельеф, укрытия, туман войны, бойцы и видимые пришельцы; клик — перенос камеры. */
function Minimap({ s, narrow, onPick }: { s: GameState; narrow: boolean; onPick: (x: number, y: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const huge = s.size > 200;
  const px = huge ? 1 : s.size <= 44 ? 3 : 2;
  const MS = huge ? 190 : s.size * px; // размер холста; на огромной карте рисуем выборкой тайлов
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d')!;
    const n = s.size;
    if (huge) { // выборка: каждый пиксель — одна клетка из квадрата n/MS
      const img = g.createImageData(MS, MS), d = img.data, k = n / MS;
      for (let py = 0; py < MS; py++) for (let pxx = 0; pxx < MS; pxx++) {
        const x = Math.floor(pxx * k), y = Math.floor(py * k), o = (py * MS + pxx) * 4;
        let r = 40 + s.height[y][x] * 14, gg = 70 + s.height[y][x] * 14, b = 34;
        const l = s.look[y][x];
        if (s.roadm?.[y * n + x] && s.cover[y][x] === 'none') { r = 70; gg = 72; b = 78; }
        if (s.cover[y][x] !== 'none') { if (l === 'tree') { r = 26; gg = 70; b = 28; } else if (l === 'house' || l === 'wall') { r = 200; gg = 180; b = 140; } else if (l === 'car') { r = 190; gg = 60; b = 50; } else if (l === 'window') { r = 150; gg = 140; b = 110; } else if (l === 'bush') { r = 50; gg = 96; b = 40; } else { r = 120; gg = 118; b = 108; } }
        const f = s.vis[y][x] ? 1 : s.seen[y][x] ? 0.62 : 0.22;
        d[o] = r * f; d[o + 1] = gg * f; d[o + 2] = b * f; d[o + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      for (const c of s.captives ?? []) if (!c.saved) { g.fillStyle = '#ffb84d'; g.fillRect(c.x / k - 2, c.y / k - 2, 4, 4); }
      for (const p of s.pits ?? []) if (s.seen[p.y][p.x]) { g.fillStyle = '#1c150d'; g.fillRect(p.x / k - 1, p.y / k - 1, 2, 2); }
      for (const u of s.units) {
        if (u.hp <= 0) continue;
        if (u.team === 'human') { g.fillStyle = u.id === s.selectedId ? '#ffd34d' : '#4fc3ff'; g.fillRect(u.x / k - 2, u.y / k - 2, 5, 5); }
        else if (isVisible(s, u)) { lastSeen(s).set(u.id, [u.x, u.y]); g.fillStyle = '#ff6b6b'; g.fillRect(u.x / k - 2, u.y / k - 2, 4, 4); }
        else { const ls = lastSeen(s).get(u.id); if (ls) { g.strokeStyle = 'rgba(255,107,107,.7)'; g.strokeRect(ls[0] / k - 2, ls[1] / k - 2, 4, 4); } } // де бачили востаннє
      }
      return;
    }
    const cov: Record<string, string> = { tree: '#2f6a2a', bush: '#3f7a2e', rock: '#8a8a84', house: '#c9b88f', crate: '#8a6a42', container: '#4a5a72' };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let col = s.terrain[y][x] === 'water' ? '#2d6aa0' : s.cover[y][x] !== 'none' ? (cov[s.look[y][x]] ?? '#6b6254') : `hsl(95 22% ${22 + s.height[y][x] * 7}%)`;
      g.fillStyle = col;
      g.fillRect(x * px, y * px, px, px);
      if (!s.vis[y][x]) { g.fillStyle = s.seen[y][x] ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.7)'; g.fillRect(x * px, y * px, px, px); }
    }
    if (s.zone) { g.strokeStyle = '#35e07a'; g.strokeRect(s.zone.x * px + 0.5, s.zone.y * px + 0.5, s.zone.w * px, s.zone.h * px); }
    g.fillStyle = '#ffd34d';
    for (const c of s.captives ?? []) if (!c.saved) { g.fillStyle = '#ffb84d'; g.fillRect(c.x * px - 1, c.y * px - 1, px + 2, px + 2); }
    for (const b of s.beacons) if (!b.done) g.fillRect(b.x * px - 1, b.y * px - 1, px + 2, px + 2);
    for (const t of s.trenches) { g.fillStyle = '#1c150d'; g.fillRect(t.x * px, t.y * px, px, px); }
    for (const u of s.units) {
      if (u.hp <= 0) continue;
      if (u.team === 'human') { g.fillStyle = u.id === s.selectedId ? '#ffd34d' : '#4fc3ff'; g.fillRect(u.x * px - 1, u.y * px - 1, px + 2, px + 2); }
      else if (isVisible(s, u)) { lastSeen(s).set(u.id, [u.x, u.y]); g.fillStyle = u.id === s.markId ? '#ff2222' : '#ff6b6b'; g.fillRect(u.x * px - 1, u.y * px - 1, px + 2, px + 2); }
      else { const ls = lastSeen(s).get(u.id); if (ls) { g.strokeStyle = 'rgba(255,107,107,.7)'; g.lineWidth = 1; g.strokeRect(ls[0] * px - 0.5, ls[1] * px - 0.5, px + 1, px + 1); } } // контур — де бачили востаннє
    }
  });
  const [big, setBig] = useState(false); // на телефоні мала, щоб не закривала бійців; ⤢ — збільшити
  return (
    <div style={{ position: 'relative' }}>
    <canvas
      ref={ref} width={MS} height={MS}
      onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onPick(Math.floor(((e.clientX - r.left) / r.width) * s.size), Math.floor(((e.clientY - r.top) / r.height) * s.size)); }}
      style={{ border: '1px solid #667', borderRadius: 4, background: '#000', width: narrow ? Math.min(MS * (big ? 1 : 0.58), big ? 230 : 112) : MS, imageRendering: 'pixelated', pointerEvents: 'auto', display: 'block' }}
    />
    {narrow && <button aria-label={big ? 'Зменшити мінікарту' : 'Збільшити мінікарту'} title={big ? 'Зменшити мінікарту' : 'Збільшити мінікарту'} onClick={() => setBig(!big)} style={{ position: 'absolute', right: 2, top: 2, width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(10,20,35,.7)', color: '#fff', fontSize: 14, lineHeight: 1, padding: 0, cursor: 'pointer', pointerEvents: 'auto' }}>{big ? '⤡' : '⤢'}</button>}
    </div>
  );
}

const CLS_BADGE: Record<string, [string, string]> = { assault: ['⚔', '#d9534f'], sniper: ['◎', '#3a7bd5'], medic: ['✚', '#2fa86a'], engineer: ['⚒', '#e08a1e'] }; // значок класу в картці бійця
const seenMap = new WeakMap<GameState, Map<number, [number, number]>>(); // мінікарта: де прибульця бачили востаннє
const lastSeen = (s: GameState) => { let m = seenMap.get(s); if (!m) seenMap.set(s, m = new Map()); return m; };

export function Mission({ initial, onExit, onSave, sandbox, daily }: { initial: GameState; onExit: (s: GameState, repeat?: boolean) => void; onSave: (s: GameState) => void; sandbox?: boolean; daily?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef(initial);
  const view = useRef<GameView | null>(null);
  const rec = useRef<Rec>(newRec()), [replay, setReplay] = useState(false);
  useEffect(() => { const t = setInterval(() => { const s0 = state.current; if (s0.status === 'playing' && !s0.huge) recFrame(rec.current, s0); }, 500); return () => clearInterval(t); }, []);
  const hot = useRef<{ fire?: () => void; gren?: () => void }>({}); // гарячі клавіші F/G бачать свіжі дії
  const [, rerender] = useReducer(n => n + 1, 0);
  const [tutKey, setTutKey] = useState(0);
  const [help, setHelp] = useState(false);
  const [uiMode, setUiModeS] = useState<'map' | 'classic'>(() => { try { return localStorage.getItem('ap_uimode') === 'classic' ? 'classic' : 'map'; } catch { return 'map'; } });
  const setUiMode = (m: 'map' | 'classic') => { setUiModeS(m); try { localStorage.setItem('ap_uimode', m); } catch { /* */ } };
  const [moreActs, setMoreActs] = useState(false); // телефон: решта дій за кнопкою «Ще»
  const [allActs, setAllActs] = useState(false); // у режимі «на карті» повна панель дій по кутах — за кнопкою ☰
  const [brief, setBrief] = useState(() => !sandbox && initial.turnNo === 1 && initial.log.length <= 4 && !(initial.rt && initial.rt.clock > 1));
  useEffect(() => { if (brief && state.current.rt) state.current.rt.paused = true; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let dead = false;
    loadModels().then(() => {
      if (dead) return;
      view.current = new GameView(host.current!, state.current, rerender);
      { const v = view.current, orig = v.shotFx.bind(v); v.shotFx = async r => { // запис пострілів для повтору
        const a = state.current.units.find(u => u.id === r.attackerId), t = state.current.units.find(u => u.id === r.targetId);
        if (a && t && !state.current.huge) { recFrame(rec.current, state.current); rec.current.shots.push([Math.max(0, rec.current.frames.length - 1), a.x, a.y, t.x, t.y, r.hit ? 1 : 0]); }
        return orig(r); }; }
      if (location.search.includes('debug')) (window as unknown as Record<string, unknown>).__ap = { s: state.current, view: view.current }; // для автотестів
      let wasPaused = false; // зажатое колесо мыши: время стоит, пока держишь
      view.current.onMiddle = down => {
        const rt = state.current.rt;
        if (!rt) return;
        if (down) { wasPaused = rt.paused; rt.paused = true; } else { rt.paused = wasPaused; }
        rerender();
      };
      rerender();
    });
    return () => { dead = true; view.current?.dispose(); view.current = null; };
  }, []);

  const s = state.current;
  if (import.meta.env.DEV) Object.assign(window, { __s: s, __view: view.current });
  const [more, setMore] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [logF, setLogF] = useState<'all' | 'mine' | 'fight'>('all'); // фільтр журналу бою
  const botRef = useRef<HTMLDivElement>(null), [botH, setBotH] = useState(0); // висота нижнього блоку (кутові меню стають над ним)
  useEffect(() => { const h = botRef.current?.offsetHeight ?? 0; if (Math.abs(h - botH) > 2) setBotH(h); });
  const [infoMin, setInfoMinS] = useState(() => { try { const v = localStorage.getItem('ap_infomin'); return v ? v === '1' : innerHeight < 500 || innerWidth < 600; } catch { return false; } }); // на телефоні з новою панеллю — згорнута за замовчуванням // телефон: інфопанель згорнута в один рядок
  const setInfoMin = (v: boolean) => { setInfoMinS(v); try { localStorage.setItem('ap_infomin', v ? '1' : '0'); } catch { /* */ } };
  const [showMap, setShowMap] = useState(true);
  const [uiIdx, setUiIdx] = useState(loadUi);
  const [ordersOpen, setOrdersOpen] = useState(false);
  useEffect(() => { // адаптивная музыка: фон и напряжение от врагов в тревоге поблизости
    startMusic({ boss: state.current.boss, n: state.current.missionNo });
    const iv = setInterval(() => {
      const st = state.current; if (!st) return;
      const hs = st.units.filter(u => u.team === 'human' && u.hp > 0);
      const n = st.units.filter(a => a.team === 'alien' && a.hp > 0 && a.alert && hs.some(h => Math.hypot(h.x - a.x, h.y - a.y) < 24)).length;
      setTension(Math.min(1, n * 0.16));
    }, 600);
    return () => { clearInterval(iv); stopMusic(); setTension(0); };
  }, []);
  const [invOpen, setInvOpen] = useState(false), [bagSel, setBagSel] = useState<string | null>(null); // вибрана річ у рюкзаку
  const z = UI_SCALES[uiIdx];
  const vwE = (typeof window !== 'undefined' ? window.innerWidth : 1280) / z; // ширина интерфейса с учётом размера
  const vw = (n: number) => `calc(${n} * 1vw / ${z})`;
  const narrow = vwE < 600;
  const short = !narrow && (typeof window !== 'undefined' ? window.innerHeight : 800) / z < 500; // телефон боком: мало висоти
  const lift = vwE < 1400; // на средних экранах угловые блоки поднимаем над диском
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const [gest, setGest] = useState(() => { try { return touch && localStorage.getItem('ap_gest') !== '1'; } catch { return false; } }); // підказка жестів — один раз на телефоні
  const closeGest = () => { setGest(false); try { localStorage.setItem('ap_gest', '1'); } catch { /* */ } };
  // автосохранение: в начале хода и после каждого действия игрока
  useEffect(() => { if (s.status === 'playing' && (s.rt ? s.rt.paused : s.turn === 'human' && !s.busy)) onSave(s); });
  // реальное время: игровой цикл, пауза по пробелу
  useEffect(() => {
    if (!state.current.rt) return;
    let raf = 0, last = performance.now(), acc = 0;
    const hooks: RtHooks = {
      moved: async u => { await view.current!.moved(u); },
      step: async u => { await view.current!.moved(u); },
      alerted: ids => view.current!.alertFx(ids),
      blast: async r => { await view.current!.blastFx(r); },
      shot: async r => { await view.current!.shotFx(r); view.current!.syncUnits(); },
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.25, (now - last) / 1000); last = now;
      const st = state.current, v = view.current;
      if (!v || !st.rt) return;
      setTimeScale(st.rt.speed);
      rtTick(st, dt, hooks);
      acc += dt;
      if (acc > 0.2) { acc = 0; v.syncUnits(); rerender(); }
    };
    raf = requestAnimationFrame(loop);
    const key = (e: KeyboardEvent) => {
      const st = state.current;
      if (e.code === 'Space' && st.rt && st.status === 'playing') { e.preventDefault(); st.rt.paused = !st.rt.paused; sfx('click'); rerender(); }
      if (e.target instanceof HTMLInputElement || st.status !== 'playing') return;
      if (e.code === 'Escape') { // Esc: скасувати прицілювання, потім наказ вибраного бійця
        const u = st.units.find(v => v.id === st.selectedId && v.hp > 0);
        if (st.aiming) st.aiming = null; else if (u && (u.dest || u.queue?.length || u.atk)) { u.dest = undefined; u.queue = undefined; u.route = undefined; u.atk = undefined; } else if (st.radialOff === false) st.radialOff = true; else st.selectedId = null; // Esc: далі — зняти вибір
        view.current?.syncUnits(); rerender();
      }
      if (e.code === 'KeyC') { view.current?.setFollow(!view.current.follow); rerender(); } // C — камера за бійцем
      if (e.code === 'KeyF') hot.current.fire?.(); // F — вогонь
      if (e.code === 'KeyG') hot.current.gren?.(); // G — граната
      if (/^Digit[1-9]$/.test(e.code)) { // 1–9: вибрати бійця за номером
        const n = st.units.filter(v => v.team === 'human' && v.hp > 0)[+e.code.slice(5) - 1];
        if (n) { st.selectedId = n.id; st.radialOff = true; view.current?.panTo(n.x, n.y, true); view.current?.syncUnits(); rerender(); }
      }
      if (e.code === 'Tab') { // Tab / Shift+Tab: наступний / попередній живий боєць
        e.preventDefault();
        const hs = st.units.filter(v => v.team === 'human' && v.hp > 0); if (!hs.length) return;
        const i = hs.findIndex(v => v.id === st.selectedId), n = hs[(i + (e.shiftKey ? -1 : 1) + hs.length) % hs.length];
        st.selectedId = n.id; st.radialOff = true; view.current?.panTo(n.x, n.y, true); view.current?.syncUnits(); rerender();
      }
    };
    window.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); setTimeScale(1); };
  }, []);
  useEffect(() => { if (s.status === 'won') sfx('win'); else if (s.status === 'lost') sfx('lose'); }, [s.status]);
  const sel = s.units.find(u => u.id === s.selectedId && u.hp > 0);
  const tgt = s.units.find(u => u.id === s.targetId && u.hp > 0);
  const wl = sel ? WEAPONS[sel.weapon].launch : undefined;
  const direct = sel && tgt ? hitChance(s, sel, tgt) : null;
  const peek = sel && tgt && direct === null ? peekTile(s, sel, tgt) : null;
  const chance = direct ?? peek?.chance ?? null;
  const canAct = !!view.current && s.status === 'playing' && (s.rt ? true : s.turn === 'human' && !s.busy);
  // реальний час: боєць ще чекає (перезарядка) або гра на паузі — дію ставимо в чергу, вона виконається, щойно він буде готовий
  const rtWait = !!s.rt && !!sel && sel.ap <= 0 && !sel.down;
  const apOk = !!sel && (sel.ap > 0 || rtWait);
  const doQ = (label: string, f: () => boolean, snd = 'select') => {
    if (!sel || sel.down) return;
    const run = () => { const ok = f(); if (ok) { sfx(snd as 'select'); view.current?.syncUnits(); rerender(); } return ok; };
    if ((sel.ap > 0 && !((sel.lock ?? 0) > 0)) || !s.rt) { run(); return; } // замок після дії — у чергу
    sel.qAct = run; sel.qLabel = label; sel.dest = undefined; sel.atk = undefined;
    log(s, `${sel.name}: «${label}» — виконає, щойно буде готовий.`); sfx('click'); rerender();
  };
  const tb = s.targetBarrel;
  const barrelOk = canAct && !!sel && !!tb && canShootBarrel(s, sel, tb.x, tb.y);
  // авто-ціль: якщо ціль не вибрано, кнопка ВОГОНЬ бере найкращого видимого прибульця
  const autoT = sel && !tgt && !wl ? s.units.filter(u => u.team === 'alien' && u.hp > 0 && isVisible(s, u)).map(u => ({ u, c: hitChance(s, sel, u) ?? peekTile(s, sel, u)?.chance ?? -1 })).filter(e => e.c >= 0).sort((a, b) => b.c - a.c)[0] : undefined;
  const fireT = tgt ?? autoT?.u, fireC = tgt ? chance : autoT?.c ?? null;
  const canFire = wl ? canAct && !!sel && sel.ap >= LAUNCH[wl].ap && sel.ammo >= LAUNCH[wl].rounds : (canAct && !!sel && !sel.down && (s.rt || sel.ap > 0) && fireC !== null) || barrelOk;
  const bTs = canAct && sel ? bandageTargets(s, sel) : [], canBandage = bTs.length > 0;
  const canGrenade = canAct && !!sel && (sel.ap > 0 || canQuick(s, sel)) && sel.grenades > 0; // реальний час: кидок і на бігу
  const canRoll = canAct && !!sel && !sel.down && (s.rt ? (sel.cd ?? 0) <= 0 && !sel.busyRt : sel.ap > 0);
  const canBags = canAct && !!sel && !sel.down && sel.ap > 0 && (s.mats ?? 0) > 0;
  const toggleBags = () => {
    if (!canBags) return;
    s.smokeMode = false; s.launch = undefined; s.targetId = null;
    s.aiming = s.aiming === 'bags' ? null : 'bags';
    view.current!.syncUnits(); rerender();
  };
  const toggleRoll = () => {
    if (!canRoll) return;
    s.smokeMode = false; s.launch = undefined; s.targetId = null;
    s.aiming = s.aiming === 'roll' ? null : 'roll';
    view.current!.syncUnits(); rerender();
  };
  const toggleGrenade = () => {
    if (!canGrenade) return;
    s.smokeMode = false; s.launch = undefined;
    s.aiming = s.aiming === 'grenade' && !s.smokeMode ? null : 'grenade';
    s.targetId = null;
    view.current!.syncUnits();
    rerender();
  };
  const canSmoke = canAct && !!sel && (sel.ap > 0 || canQuick(s, sel)) && (smokeCount(sel) > 0 || sel.grenades > 0);
  const toggleSmoke = () => {
    if (!canSmoke || !sel) return;
    const on = s.aiming === 'grenade' && s.smokeMode;
    if (!on && !((sel.smoke?.[s.smokeKind ?? ''] ?? 0) > 0)) s.smokeKind = SMOKE_IDS.find(k => (sel.smoke?.[k] ?? 0) > 0) ?? 'white';
    s.launch = undefined; s.smokeMode = !on; s.aiming = on ? null : 'grenade'; s.targetId = null;
    view.current!.syncUnits(); rerender();
  };
  const canUgl = canAct && !!sel && (sel.ugl ?? 0) > 0 && sel.ap >= 1 && !wl;
  const toggleUgl = () => {
    if (!canUgl) return;
    const on = s.aiming === 'grenade' && s.launch === 'ugl';
    s.launch = on ? undefined : 'ugl'; s.smokeMode = false; s.aiming = on ? null : 'grenade'; s.targetId = null;
    view.current!.syncUnits(); rerender();
  };
  const canMeleeNow = canAct && !!sel && !!tgt && canMelee(sel, tgt);
  const doMelee = async () => {
    if (!canMeleeNow || !sel || !tgt) return;
    s.busy = true;
    const r = melee(s, sel, tgt);
    rerender();
    await view.current!.meleeFx(r);
    if (tgt!.hp <= 0) s.targetId = null;
    s.busy = false; checkEnd(s);
    view.current!.syncUnits(); rerender();
  };
  const downedAlly = sel ? s.units.find(h => h.team === 'human' && h !== sel && h.hp > 0 && h.down && canRevive(rtWait ? { ...sel, ap: sel.maxAp } : sel, h)) : undefined;
  const doRevive = () => {
    if (!canAct || !sel || !downedAlly) return;
    const t = downedAlly; doQ('Підняти', () => revive(s, sel, t), 'heal');
  };
  const canCharge = canAct && !!sel && sel.ap > 0 && sel.grenades > 0 && !!nearBeacon(s, sel);
  const canBreach = canAct && !!sel && !!breachTile(s, sel);
  const doBreach = async () => {
    if (!canBreach || !sel) return;
    const u = sel, t = setBreach(s, u); if (!t) return;
    sfx('charge'); view.current!.syncUnits(); rerender();
    for (let left = 1500; left > 0;) { await new Promise(r => setTimeout(r, 100)); if (!s.rt?.paused) left -= 100 * (s.rt?.speed ?? 1); if (s.status !== 'playing') break; } // запал: на паузі час стоїть
    if (s.status !== 'playing') return;
    const r = fireBreach(s, u, t); await view.current?.blastFx(r); rerender();
  };
  const doCharge = () => {
    if (!canCharge || !sel) return;
    if (placeCharge(s, sel)) sfx('charge');
    view.current!.syncUnits();
    rerender();
  };
  const cls = sel?.cls;
  const canAbility = canAct && !!sel && sel.ap > 0 && (
    cls === 'assault' ? !!tgt && chance !== null && sel.ammo >= 2 :
    cls === 'sniper' ? sel.ap >= 2 && !!tgt && hitChance(s, sel, tgt, false, 30) !== null :
    cls === 'medic' ? sel.abilityUsed < 2 && living(s, 'human').some(h => Math.max(Math.abs(h.x - sel.x), Math.abs(h.y - sel.y)) <= 2 && (h.hp < h.maxHp || h.bleeding)) :
    sel.abilityUsed < 2 && !!mineTile(s, sel));
  const doAbility = async () => {
    if (!canAbility || !sel) return;
    if (cls === 'assault' || cls === 'sniper') {
      if (!tgt) return;
      s.busy = true;
      const r = cls === 'assault' ? suppress(s, sel, tgt) : aimedShot(s, sel, tgt);
      rerender();
      if (r) await view.current!.shotFx(r);
      if (tgt.hp <= 0) s.targetId = null;
      s.busy = false;
    } else if (cls === 'medic') medicHeal(s, sel);
    else placeMine(s, sel);
    view.current!.syncUnits();
    rerender();
  };
  const abilityLabel = sel ? { assault: 'Придушити', sniper: 'Прицільний (2 AP)', medic: `Лікування (${2 - sel.abilityUsed})`, engineer: `Міна (${2 - sel.abilityUsed})` }[sel.cls] : '';
  const canDig = canAct && !!sel && sel.ap > 0 && (s.mats ?? 0) > 0 && !trenchAt(s, sel.x, sel.y) && s.terrain[sel.y][sel.x] !== 'water';
  const doDig = () => {
    if (!canDig || !sel) return;
    digIn(s, sel);
    view.current!.syncUnits();
    rerender();
  };
  const rank = { stand: 0, kneel: 1, prone: 2 } as const;
  const stanceNow = sel?.stance ?? 'stand';
  const canStance = (st: 'stand' | 'kneel' | 'prone') => canAct && !!sel && st !== stanceNow && (rank[st] <= rank[stanceNow] || apOk);
  const doStance = (st: 'stand' | 'kneel' | 'prone') => {
    if (!sel) return;
    if (rank[st] > rank[stanceNow] && sel.ap <= 0 && s.rt && !sel.down) { // реальний час: лягає/сідає одразу, навіть на бігу чи після пострілу; стріляти — трохи пізніше
      const u = sel; u.stance = st; u.brace = undefined; u.autoProne = false; u.lock = (u.lock ?? 0) + CD_PER_AP * 0.5;
      if (u.dest) { u.dest = undefined; u.queue = undefined; u.route = undefined; }
      log(s, `${u.name} ${st === 'prone' ? 'лягає' : 'сідає на коліно'}.`); sfx('select'); view.current?.syncUnits(); rerender(); return; }
    if (!setStance(s, sel, st)) return; sel.autoProne = false;
    view.current!.syncUnits();
    rerender();
  };
  const canOw = canAct && !!sel && apOk && armsOk(sel) && sel.ammo > 0 && !sel.overwatch && !wl;

  const fire = async () => {
    s.tutFired = true;
    if (barrelOk && sel && tb) {
      s.busy = true;
      const res = shootBarrel(s, sel, tb.x, tb.y);
      rerender();
      if (res) await view.current!.barrelShotFx(sel, res);
      s.busy = false;
      view.current!.syncUnits();
      rerender();
      return;
    }
    if (wl && sel) { // гранатомёт/миномёт/АГС: по цели или выбор клетки
      if (!canFire) return;
      if (tgt && canLaunch(s, sel, tgt.x, tgt.y, wl)) {
        s.launch = wl; s.targetId = null;
        await view.current!.launchAt(sel, tgt.x, tgt.y);
      } else {
        const on = s.aiming === 'grenade' && s.launch === wl;
        s.launch = on ? undefined : wl; s.smokeMode = false; s.aiming = on ? null : 'grenade'; s.targetId = null;
        view.current!.syncUnits();
      }
      rerender();
      return;
    }
    if (!canFire || !sel || !fireT) return;
    s.targetId = fireT.id;
    if (s.rt && (sel.ap <= 0 || (sel.cd ?? 0) > 0 || sel.busyRt)) { orderAttack(sel, fireT); sfx('click'); view.current!.syncUnits(); rerender(); return; } // боєць перезаряджається/чекає: наказ виконається, щойно буде готовий (працює й на паузі)
    s.busy = true;
    if (s.rt) orderAttack(sel, fireT);
    const tgt2 = fireT, d2 = hitChance(s, sel, tgt2);
    const r = (d2 === null ? peekShot(s, sel, tgt2) : null) ?? shoot(s, sel, tgt2);
    sel.overwatch = false;
    rerender();
    await view.current!.shotFx(r);
    if (tgt2.hp <= 0) s.targetId = null;
    s.busy = false;
    view.current!.syncUnits();
    rerender();
  };

  const canReload = canAct && !!sel && sel.ap > 0 && sel.ammo < sel.maxAmmo && (sel.mags > 0 || isAlienWeapon(sel.weapon));
  const doReload = () => {
    if (!canReload || !sel) return;
    reload(s, sel);
    view.current!.syncUnits();
    rerender();
  };

  const heal = (t?: Unit) => {
    if (!canBandage || !sel) return;
    bandage(s, sel, t);
    view.current!.syncUnits();
    rerender();
  };

  const pick = (id: number) => {
    if (!canAct) return;
    tapSoldier(s, id);
    sfx('select');
    const u = s.units.find(v => v.id === id);
    if (u) view.current!.panTo(u.x, u.y, true); // кнопка бойца сверху: камера сразу к нему, в любом режиме
    view.current!.syncUnits();
    rerender();
  };

  const overwatch = () => {
    if (!canOw || !sel) return;
    const u = sel; s.targetId = null;
    doQ('Засідка', () => { if (u.ammo <= 0 || !armsOk(u)) return false; u.overwatch = true; u.ap = 0; log(s, `${u.name} займає засідку: стрілятиме по ворогу, що рухається в полі зору.`); return true; });
  };

  const endTurn = async () => {
    if (!canAct) return;
    sfx('turnEnemy');
    s.turn = 'alien'; s.busy = true; s.targetId = null; s.aiming = null;
    if ((s.objective === 'hold' && s.turnNo % 2 === 0) || s.objective === 'defend') reinforce(s);
    view.current!.syncUnits();
    rerender();
    await runAlienTurn(s, {
      moved: async u => { await view.current!.moved(u); rerender(); },
      alerted: ids => view.current!.alertFx(ids),
      blast: async r => { await view.current!.blastFx(r); rerender(); },
      shot: async r => { rerender(); await view.current!.shotFx(r); view.current!.syncUnits(); rerender(); },
    });
    view.current!.unfocus();
    checkEnd(s);
    if (s.status === 'playing') {
      s.turnNo += 1;
      log(s, `— Хід ${s.turnNo} —`);
      for (const r of tickCars(s)) await view.current!.blastFx(r);
      if (s.status === 'playing') startHumanTurn(s);
      sfx('turnPlayer');
      if (s.fires.length) setTimeout(() => sfx('fire'), 400);
    }
    s.turn = 'human'; s.busy = false;
    view.current!.syncUnits();
    rerender();
  };

  const leave = () => onExit(s);

  const info = sel
    ? `${narrow || short ? '' : sel.name + ' · '}❤ ${sel.hp}/${sel.maxHp} · ⚡ ${Math.round(sel.sta ?? 100)}% · ${s.rt ? ((sel.cd ?? 0) > 0 ? `⏳ ${(sel.cd ?? 0).toFixed(1)} с` : '✓ готовий') + (sel.qAct && sel.qLabel ? ` → ${sel.qLabel}` : '') : `AP ${sel.ap}/${sel.maxAp}`}${sel.overwatch ? ' · ◉ засідка' : ''}${isBraced(s, sel) ? ' · на сошках' : ''}${sel.hurt?.length ? ' · поранено: ' + sel.hurt.map(p => PART_NAME[p as BodyPart]).join(', ') : ''}${immobile(sel) ? ' · НЕ РУХАЄТЬСЯ' : ''}${!armsOk(sel) ? ' · НЕ СТРІЛЯЄ' : ''}${sel.bleeding ? ' · кровотеча' : ''}${sel.fracture ? ' · перелом' : ''}${sel.down ? ` · ВАЖКО ПОРАНЕНИЙ (${s.rt ? `ще ~${Math.max(1, Math.round(((sel.bleedOut ?? 3) - 1) * TURN_SECS + TURN_SECS - (s.rt.clock - s.rt.pulseAt)))} с` : `${sel.bleedOut ?? 3} ходи`})` : ''}`
    : 'Обери бійця';
  const cmd = s.units.find(u => u.kind === 'commander' && u.hp > 0);
  const scnGoal = s.scn === 'storm' ? `штурм: ворогів ${living(s, 'alien').filter(a => (a.grp ?? 0) < 500).length}` : (s.scn === 'bomb' ? (s.fuse ? `ВИБУХ ЧЕРЕЗ ${Math.max(0, Math.ceil(s.fuse.at - (s.rt?.clock ?? 0)))} с — геть!` : 'закласти заряд нагорі (⚡ Підірвати біля маяка)') : s.scn === 'counter' ? `снайперів: ${living(s, 'alien').filter(a => a.kind === 'sniper').length}` : s.scn === 'ambush' ? `колона: ${living(s, 'alien').length}` : s.scn === 'raid' ? `ящиків: ${(s.loot ?? []).filter(l => l.raid).length} · ${Math.max(0, Math.ceil((s.raidUntil ?? 0) - (s.rt?.clock ?? 0)))} с` : s.scn === 'escort' ? (s.captives?.every(c => c.saved) ? 'до зеленої зони евакуації!' : 'знайти й звільнити бранця') : s.scn === 'hostage' ? `заручник ${s.captives?.filter(c => c.saved).length ?? 0}/1` : s.scn === 'holdbld' ? `утримання будівлі ${Math.min(s.turnNo, s.holdTurns)}/${s.holdTurns}` : '');
  const goal = (s.scn && scnGoal) || ({
    clear: 'зачистка',
    extract: 'евакуація: усі в зелену зону',
    hold: `утримання ${Math.min(s.turnNo, s.holdTurns)}/${s.holdTurns}`,
    defend: s.survival ? `виживання: хід ${s.turnNo}` : `оборона ${Math.min(s.turnNo, s.holdTurns)}/${s.holdTurns}`,
    assassinate: cmd ? `вбити командира (HP ${cmd.hp}/${cmd.maxHp})` : 'командира вбито',
    sabotage: `маяки ${s.beacons.filter(b => b.done).length}/${s.beacons.length}`,
    rescue: `полонені ${s.captives?.filter(c => c.saved).length ?? 0}/${s.captives?.length ?? 0}`,
    storm: '', holdbld: '', hostage: '', bomb: '', counter: '', escort: '', ambush: '', raid: '',
  } as Record<string, string>)[s.objective] || scnGoal; // у кварталі сценарій важливіший за технічну ціль (clear/rescue/defend)
  const aliens = living(s, 'alien').filter(u => isVisible(s, u)).length;
  const campHint = (() => {
    if (!s.huge || s.scn) return '';
    const hs = living(s, 'human');
    if (!hs.length) return '';
    const cx = hs.reduce((a, h) => a + h.x, 0) / hs.length, cy = hs.reduce((a, h) => a + h.y, 0) / hs.length;
    const camps = s.units.filter(u => u.team === 'alien' && u.hp > 0 && (u.grp ?? 0) < 500);
    if (!camps.length) return ' · табори зачищено';
    let best = camps[0];
    for (const a of camps) if (Math.hypot(a.x - cx, a.y - cy) < Math.hypot(best.x - cx, best.y - cy)) best = a;
    const dx = best.x - cx, dy = best.y - cy, d = Math.round(Math.hypot(dx, dy) / 10) * 10;
    const dirs = ['В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ', 'С', 'СВ'];
    const dir = dirs[Math.round(((Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
    return ` · таборів: ${new Set(camps.map(a => a.grp)).size} · найближчий: ${dir} ~${d} кл.`;
  })();
  const kindName: Record<string, string> = { trooper: 'піхота', heavy: 'важкий', sniper: 'снайпер', psi: 'псі', commander: 'командир' };
  const waveText = (s.objective === 'defend' || s.objective === 'hold') && s.wavePlan?.length
    ? ` · хвиля: ${[...new Set(s.wavePlan.map(w => kindName[w.kind] ?? w.kind))].join(', ')} ×${s.wavePlan.length} через ${s.rt ? `${Math.max(0, Math.ceil(9 - (s.rt.clock - s.rt.pulseAt)))} с` : `${s.objective === 'defend' && s.turnNo < 2 ? 3 - s.turnNo : 1} хід.`}${s.objective === 'defend' && s.turnNo < 2 ? ' (підготовка)' : ''}`
    : '';

  const humans = s.units.filter(u => u.team === 'human');
  const AC = '#ffe14d', ONAC = '#16213a'; // комікс: білі картки з товстим контуром, жовте виділення
  const nbBase: React.CSSProperties = { background: '#fff', color: '#16213a', border: '3px solid #16213a', font: 'inherit' };
  const OUT = '0 5px 0 #16213a', OUTS = '0 3px 0 #16213a';
  const nb = (on = false, off = false): React.CSSProperties => ({
    ...nbBase, background: on ? AC : nbBase.background, color: ONAC, borderRadius: 14, boxShadow: OUTS, opacity: off ? 0.45 : 1, fontWeight: 800, fontSize: narrow ? 11 : 13,
    padding: narrow ? '4px 2px' : '6px 8px', minWidth: narrow ? 0 : 76, width: narrow ? '100%' : undefined, minHeight: 46, cursor: off ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1,
  });
  const round = (on = false): React.CSSProperties => ({ ...nbBase, background: on ? AC : nbBase.background, width: 46, height: 46, borderRadius: '50%', boxShadow: OUTS, color: ONAC, fontSize: 18, cursor: 'pointer' });
  type Item = { icon: string; label: string; sub: string; on: boolean; off: boolean; click: () => void; title?: string };
  const it = (icon: string, label: string, sub: string, on: boolean, off: boolean, click: () => void, title?: string): Item => ({ icon, label, sub, on, off, click, title });
  const bi = sel && s.bldgs ? bldgAt(s, sel.x, sel.y) : -1, sf = sel ? flOf(sel) : 0, nfl = bi >= 0 ? maxLevel(s.bldgs![bi]) + 1 : 1;
  const goFloor = (dir: 1 | -1) => { if (!sel || bi < 0 || sel.down) return; const p = stairPos(s, bi, dir > 0 ? 'top' : 'bottom'); orderMove(sel, p.x, p.y, sf + dir); s.targetId = null; view.current?.syncUnits(); rerender(); };
  const act2 = (f: () => boolean) => { if (!sel || sel.down) return; if (f()) { sfx('select'); view.current?.syncUnits(); rerender(); } };
  const doorNear = sel && s.bldgs ? nearDoor(s, sel) : undefined;
  const nearStash = sel && s.stash ? stashNear(s, sel) : undefined, wpnHere = sel ? weaponHere(s, sel) : undefined;
  const toggleLook = () => { s.lookMode = !s.lookMode; view.current?.syncUnits(); rerender(); };
  const doBrace = () => { // сошки на ящик або камінь; ціль підказує, з якого боку
    if (!sel) return;
    if (isBraced(s, sel)) { unbrace(sel); sfx('select'); view.current?.syncUnits(); rerender(); return; }
    const at = fireT ? { x: fireT.x, y: fireT.y } : undefined;
    doQ('Сошки', () => braceGun(s, sel, at));
  };
  const bigL = it('◉', 'Засідка', '', false, !canOw, overwatch, 'Засідка (overwatch): боєць стоїть і стріляє по ворогу, що потрапив у поле зору');
  const itemsL: Item[] = [
    it('↻', 'Заряд', sel ? (isAlienWeapon(sel.weapon) ? '⚡' : `${sel.mags}`) : '', false, !canReload, doReload, 'Перезаряджання'),
    ...(sel && (isBraced(s, sel) || restSpot(s, sel)) ? [it('⩚', 'Сошки', '', isBraced(s, sel), !isBraced(s, sel) && !apOk, doBrace, isBraced(s, sel) ? 'Зброя на упорі: +15% влучності, менша віддача в секторі 45° від упору. Натисни, щоб зняти' : 'Поставити зброю на ящик, камінь чи підвіконня поруч (1 дія): +15% влучності, менша віддача')] : []),
    it('⛏', 'Окіп', '', false, !canDig || !sel, doDig, 'Окіп: укриття з усіх боків, −1 шкоди від вибухів'),
    it('⟲', 'Перекат', '', s.aiming === 'roll', !canRoll, toggleRoll, 'Перекат: 1 AP, до 2 клітинок, швидкий кульбіт, боєць лишається лежачи'),
    it('▤', 'Мішки', `${s.mats ?? 0}`, s.aiming === 'bags', !canBags, toggleBags, 'Мішки з піском: 1 AP і 1 матеріал, півукриття на клітинці до 2 кроків від бійця. Окіп теж коштує 1 матеріал'),
    ...(bTs.length > 1 ? bTs.map(t => it('✚', 'Бинт', t.id === sel!.id ? 'себе' : t.name.split(' ')[0].slice(0, 7), true, false, () => heal(t), `Перев’язати: ${t.id === sel!.id ? 'себе' : t.name} (${t.hp}/${t.maxHp} HP${t.bleeding ? ', кровотеча' : ''}). Аптечок: ${s.medkits}`))
      : [it('✚', 'Бинт', bTs[0] && bTs[0].id !== sel?.id ? bTs[0].name.split(' ')[0].slice(0, 7) : `${s.medkits}`, false, !canBandage, () => heal(), bTs[0] ? `Перев’язати: ${bTs[0].id === sel?.id ? 'себе' : bTs[0].name}. Аптечок: ${s.medkits}` : 'Перев’язка: себе чи сусіда з кровотечею або раною (1 AP, аптечка)')]),
    sel ? it('★', { assault: 'Придуш.', sniper: 'Снайп.', medic: 'Лікувати', engineer: 'Міна' }[sel.cls], abilityLabel.match(/\((.*)\)/)?.[1] ?? '', false, !canAbility, doAbility, `${abilityLabel}: ${CLASSES[sel.cls].desc}`) : it('★', 'Вміння', '', false, true, () => {}),
    ...(doorNear && sel ? [it('🚪', 'Відкрити', '', true, !apOk, () => doQ('Відкрити', () => openQuiet(s, sel)), 'Тихо відчинити двері (1 дія)'), it('🦶', 'Виламати', '70%', true, !apOk, () => doQ('Виламати', () => { const r = kickDoor(s, sel); if (r) sfx('kick'); return r; }), 'Вибити двері: швидко, але гучно (чутно за 12 клітинок), 70% успіху')] : []),
    ...(sel && canSelfBlast(s, sel) ? [it('💥', 'Підрив', 'себе', true, false, () => { if (confirm('Підірвати себе гранатою?')) void view.current!.selfBlastAt(sel); }, 'Обидві руки виведені: підірвати себе гранатою (або зарядом із 3 матеріалів) разом з ворогами поруч')] : []),
    ...(nearStash && sel ? [it('📦', 'Обшук', '', true, !apOk, () => doQ('Обшук', () => searchStash(s, sel)), 'Обшукати ящик поруч (1 дія)')] : []),
    ...(wpnHere && sel ? [it('🔫', 'Взяти', WEAPONS[wpnHere.w!].name.slice(0, 7), true, !apOk, () => doQ('Взяти', () => takeWeapon(s, sel)), `Підняти: ${WEAPONS[wpnHere.w!].name}`)] : []),
    ...(sel?.sec ? [it('⇄', 'Зброя', WEAPONS[sel.sec].name.slice(0, 7), false, !canSwap(sel), () => act2(() => swapWeapons(s, sel)), 'Змінити зброю на запасну (1 дія)')] : []),
    ...(downedAlly ? [it('⇪', 'Підняти', '', true, !canAct, doRevive, `Підняти: ${downedAlly.name}`)] : []),
    ...(s.objective === 'sabotage' ? [it('⚡', 'Підірвати', '', true, !canCharge, doCharge, 'Підірвати маяк')] : []),
    ...(sel?.cls === 'engineer' && s.bldgs?.length ? [it('🧱', 'Пролом', sel.grenades ? `${sel.grenades}` : '', true, !canBreach, () => void doBreach(), 'Сапер: заряд на стіну поруч пробиває пролом через 1,5 с (1 дія й 1 граната)')] : []),
  ];
  const itemsR: Item[] = [
    it('✹', 'Граната', sel ? `${sel.grenades}` : '', s.aiming === 'grenade' && !s.launch && !s.smokeMode, !canGrenade, toggleGrenade, 'Граната'),
    ...(sel && (sel.ugl ?? 0) > 0 && !wl ? [it('◎', 'Підств.', `${sel.ugl}`, s.aiming === 'grenade' && s.launch === 'ugl', !canUgl, toggleUgl, 'Підствольник: дальність 2–10, радіус 1,2, 1 AP')] : []),
    it('✊', 'Удар', '', false, !canMeleeNow, doMelee, 'Ближній бій: ціль у сусідній клітинці, 1 AP, без набоїв, тихо'),
    ...(sel && (smokeCount(sel) > 0 || sel.cls === 'engineer') ? [it('☁', 'Дим', smokeCount(sel) > 0 ? `${smokeCount(sel)}` : sel.grenades > 0 ? 'з ✹' : '0', !!s.smokeMode && s.aiming === 'grenade', !canSmoke, toggleSmoke, 'Димові гранати: біла, щільна, широка, фосфорна, сигнальні кольорові… обери вид у списку над панеллю')] : []),
    ...(bi >= 0 ? [it('⬆', 'Вгору', `${sf + 1}/${nfl}`, false, sf >= nfl - 1 || !!sel?.down, () => goFloor(1), 'Піднятися на поверх вище: боєць іде до сходів і піднімається')] : []),
    ...(bi >= 0 && sf > 0 ? [it('⬇', 'Вниз', `${sf + 1}/${nfl}`, false, !!sel?.down, () => goFloor(-1), 'Спуститися на поверх нижче')] : []),
    it('👁', 'Огляд', '', !!s.lookMode, !sel, toggleLook, 'Огляд: підсвітити зону огляду й дальність обраного бійця (без витрат AP)'),
  ];
  // показуємо лише доречні зараз дії; базові (засідка, граната, огляд) — завжди
  const fan = !narrow && vwE >= 900 && !short;
  const cornerActs = uiMode === 'classic' || allActs; // кутові панелі дій

  // телефон з інтерфейсом на карті: пауза/швидкість і 🎒/📣 по боках від ВОГОНЬ в один ряд, меню — колонкою справа
  const nBar = (narrow || short) && !fan && !cornerActs;
  const ph = narrow || short; // телефонна розкладка (вертикально або боком): картки, інфопанель, мінікарта
  const phB = narrow || nBar; // нижня панель у телефонному вигляді (у класичному режимі боком — як на ПК)
  const pb = ph && uiMode === 'map' && !fan; // телефон: панель дій унизу й ВОГОНЬ праворуч
  const cornerBottom = pb ? (narrow ? 236 : 160) : short && nBar ? 8 : fan ? 262 : lift ? (narrow ? (nBar ? (s.rt ? 132 : 186) : Math.max(215, botH + 16)) : 150) : 8;
  const cardsTop = ph ? 10 : 8, infoTop = ph ? cardsTop + (touch ? 40 : 34) + 8 : cardsTop + Math.ceil(humans.length / 2) * 46 + 6;
  const txt = (i: Item) => <button key={i.label} style={nb(i.on, i.off)} disabled={i.off} title={i.title} onClick={i.click}><span style={{ fontSize: 15, lineHeight: 1 }}>{i.icon}</span>{i.label}{i.sub && <small style={{ fontWeight: 700, opacity: 0.75, fontSize: 11 }}>{i.sub}</small>}</button>;
  const FR = 150, FC = 70;
  const fanBtn = (i: Item, k: number, n: number, side: 'left' | 'right', size: number) => {
    const a = (n === 1 ? 45 : 90 * k / (n - 1)) * Math.PI / 180;
    const x = FC + Math.cos(a) * FR - size / 2, y = FC + Math.sin(a) * FR - size / 2;
    return (
      <button key={i.label} disabled={i.off} title={i.title} onClick={i.click}
        style={{ ...nb(i.on, i.off), position: 'absolute', [side]: x, bottom: y, width: size, height: size, borderRadius: '50%', minWidth: 0, minHeight: 0, padding: 0, gap: 0, pointerEvents: 'auto' }}>
        <span style={{ fontSize: 20, lineHeight: 1 }}>{i.icon}</span>
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: -0.2 }}>{i.label}</span>
        {i.sub && <b style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, background: i.on ? ONAC : AC, color: i.on ? AC : ONAC, fontSize: 10, display: 'grid', placeItems: 'center', padding: '0 3px' }}>{i.sub}</b>}
      </button>
    );
  };
  hot.current = { fire: canFire ? () => void fire() : undefined, gren: canGrenade ? toggleGrenade : undefined };
  const fireBtn = (size: number, extra: React.CSSProperties = {}) => (
    <button data-dk="fire" disabled={!canFire} onClick={fire} style={{ width: size, height: size, borderRadius: '50%', border: '4px solid #16213a', background: canFire ? 'linear-gradient(180deg,#ff7a4a,#e8410c)' : 'linear-gradient(180deg,#9aa3ad,#6c757f)', color: '#fff', textShadow: '0 2px 0 #16213a', /* неактивна — сіра, а не тьмяно-бура */ fontWeight: 800, fontSize: size < 100 ? 14 : 16, font: 'inherit', cursor: canFire ? 'pointer' : 'default', opacity: canFire ? 1 : 0.8, boxShadow: OUT, display: 'grid', placeItems: 'center', alignContent: 'center', pointerEvents: 'auto', ...extra }}>
      <span style={{ fontWeight: 800 }}>{peek && tgt ? 'ВИГЛЯНУТИ' : wl && !tgt ? 'ЦІЛЬ' : 'ВОГОНЬ'}</span>
      <small style={{ fontWeight: 600, opacity: 0.75 }}>{wl ? LAUNCH[wl].name : fireC !== null ? `${fireC}%${tgt ? '' : ' авто'}` : tb ? 'бочка' : sel ? (s.targetId != null ? 'нема лінії' : 'нема цілі') : 'обери бійця'}</small>
    </button>
  );
  const rtPad = narrow ? '6px 9px' : '6px 12px';
  const rtPause = s.rt && <button style={{ ...nb(s.rt.paused), minWidth: 0, padding: rtPad }} title="Пауза (Пробіл)" onClick={() => { s.rt!.paused = !s.rt!.paused; sfx('click'); rerender(); }}>{s.rt.paused ? '▶' : 'II'}</button>;
  const rtInv = <button style={{ ...nb(invOpen), minWidth: 0, padding: rtPad }} title="Інвентар бійця: зброя, рюкзак, обшук" onClick={() => { setInvOpen(o => !o); setOrdersOpen(false); setMore(false); sfx('click'); }}>🎒</button>;
  const rtOrd = <button style={{ ...nb(ordersOpen), minWidth: 0, padding: rtPad }} title="Накази загону: збір, атака, зачистка будівлі, стояти" onClick={() => { setOrdersOpen(o => !o); setInvOpen(false); setMore(false); sfx('click'); }}>📣</button>;
  const rtSpeed = s.rt && (nBar
    ? <button style={{ ...nb(s.rt.speed !== 1), minWidth: 0, padding: rtPad }} title="Швидкість: ×1 / ×2 / ×0.5" onClick={() => { s.rt!.speed = s.rt!.speed === 1 ? 2 : s.rt!.speed === 2 ? 0.5 : 1; sfx('click'); rerender(); }}>×{s.rt.speed === 0.5 ? '½' : s.rt.speed}</button>
    : ([0.5, 1, 2] as const).map(v => <button key={v} style={{ ...nb(s.rt!.speed === v), minWidth: 0, padding: narrow ? '6px 7px' : '6px 10px' }} title={`Швидкість ×${v}`} onClick={() => { s.rt!.speed = v; sfx('click'); rerender(); }}>×{v}</button>));
  const rtOrEnd = s.rt ? (
    <div style={{ display: 'flex', gap: 6 }}>{rtPause}{rtInv}{rtOrd}{rtSpeed}</div>
  ) : <button data-dk="end" style={{ ...nb(false, !canAct), background: AC, minWidth: narrow ? 84 : 120 }} disabled={!canAct} onClick={endTurn}>Кінець ходу</button>;
  // ——— телефон: панель дій вибраного бійця (великі кнопки з підписами) і ВОГОНЬ під правий палець ———
  const CTX = ['Відкрити', 'Виламати', 'Обшук', 'Взяти', 'Підняти', 'Підірвати', 'Пролом', 'Підрив', 'Сошки'];
  const phoneBar = () => {
    const all = [bigL, ...itemsL, ...itemsR], by = (l: string) => all.find(i => i.label === l);
    const nextSt = (['stand', 'kneel', 'prone'] as const).filter(k => k !== stanceNow && canStance(k));
    const ST: Record<string, [string, string]> = { stand: ['🧍', 'Стоячи'], kneel: ['🧎', 'Навколішки'], prone: ['🛌', 'Лежачи'] };
    const stance: Item = it(ST[stanceNow][0], 'Стійка', '', false, !nextSt.length, () => { const o = ['stand', 'kneel', 'prone'] as const, i = o.indexOf(stanceNow as 'stand'); const n = [1, 2].map(d => o[(i + d) % 3]).find(k => canStance(k)); if (n) doStance(n); }, `Стійка: ${ST[stanceNow][1]}. Натисни, щоб змінити`);
    const ctx = all.filter(i => CTX.includes(i.label) && !i.off);
    const base = ['Граната', 'Засідка', 'Заряд', 'Бинт'].map(by).filter((i): i is Item => !!i);
    const k = (sel && CLASSES[sel.cls]) ? all.find(i => i.icon === '★') : undefined;
    const used = new Set<Item>([...ctx, ...base, ...(k ? [k] : [])]);
    const rest = all.filter(i => !used.has(i) && !i.off && i.label !== 'Огляд');
    const und = (() => { const q = s.undo, uu = q && s.units.find(v => v.id === q.id && v.hp > 0); return !!q && !!uu && canAct && `${uu.x},${uu.y},${uu.ap},${uu.ammo},${uu.stance},${uu.overwatch},${s.log.length}` === q.fp; })();
    const sys: Item[] = [
      it('🎒', 'Рюкзак', '', invOpen, false, () => { setInvOpen(o => !o); setOrdersOpen(false); setMore(false); setMoreActs(false); sfx('click'); }, 'Інвентар бійця: зброя, рюкзак, обшук'),
      it('📣', 'Загін', '', ordersOpen, false, () => { setOrdersOpen(o => !o); setInvOpen(false); setMore(false); setMoreActs(false); sfx('click'); }, 'Накази загону: збір, атака, зачистка будівлі, стояти'),
    ];
    const extra: Item[] = [
      it('↻', 'Поворот', '', !!s.turning, !sel, () => { s.turning = !s.turning; s.aiming = null; rerender(); }, 'Повернути бійця: торкнись карти в потрібному напрямку'),
      ...(und ? [it('↶', 'Назад', '', false, false, () => { if (view.current?.undoMove()) { sfx('click'); rerender(); } }, 'Скасувати останній хід')] : []),
      ...(s.huge ? [it('🛸', 'Дрон', droneReady(s) > 0 ? `${Math.ceil(droneReady(s))}с` : '', s.aiming === 'drone', droneReady(s) > 0, () => { s.aiming = s.aiming === 'drone' ? null : 'drone'; rerender(); }, 'Розвідник-дрон: обери точку на карті'),
        it('📻', 'Рація', radioReady(s) > 0 ? `${Math.ceil(radioReady(s))}с` : '', false, radioReady(s) > 0, () => { if (callSupply(s)) { sfx('select'); view.current?.syncUnits(); rerender(); } }, 'Рація: скид постачання')] : []),
      ...(by('Огляд') ? [by('Огляд')!] : []),
    ];
    const list = [stance, ...ctx, ...base, ...sys, ...(k ? [{ ...k, sub: '' }] : []), ...rest, ...extra];
    const B = 60, G = 6, right = narrow ? 0 : 206, avail = vwE - 16 - right, slots = Math.max(3, Math.floor((avail + G) / (B + G)));
    const shown = list.length > slots ? list.slice(0, slots - 1) : list, hidden = list.length > slots ? list.slice(slots - 1) : [];
    const btnP = (i: Item, key: string | number) => { const hint = CTX.includes(i.label) && !i.on;
      return <button key={key} disabled={i.off} title={i.title} onClick={() => { i.click(); if (hidden.includes(i)) setMoreActs(false); }} style={{ ...nbBase, position: 'relative', width: B, height: B, padding: 0, borderRadius: 12, boxShadow: hint ? '0 3px 0 #c99400' : OUTS, borderColor: hint ? '#e0a800' : undefined, background: i.on ? AC : hint ? '#fff3b8' : nbBase.background, color: ONAC, opacity: i.off ? 0.42 : 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, cursor: i.off ? 'default' : 'pointer', flex: 'none' }}>
        <span style={{ fontSize: 24, lineHeight: 1 }}>{i.icon}</span><span style={{ fontSize: 10.5, fontWeight: 800, lineHeight: 1, whiteSpace: 'nowrap', maxWidth: B - 4, overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.label}</span>
        {i.sub && <b style={{ position: 'absolute', top: -7, right: -7, minWidth: 18, height: 18, borderRadius: 9, background: ONAC, color: '#fff', fontSize: 10, display: 'grid', placeItems: 'center', padding: '0 4px', boxSizing: 'border-box' }}>{i.sub}</b>}
      </button>; };
    const more = it('⋯', 'Ще', `${hidden.length}`, moreActs, false, () => { setMoreActs(m => !m); sfx('click'); }, 'Інші дії бійця');
    const wpn = sel && sel.team === 'human' ? `${WEAPONS[sel.weapon].name} ${sel.ammo}/${sel.maxAmmo}${fireC !== null ? ` · ${fireC}%` : ''}` : '';
    const sideB: React.CSSProperties = { ...nb(false), minWidth: 0, width: 46, minHeight: 46, padding: 0 };
    return <div data-nodrag="1" style={{ pointerEvents: 'none' }}>
      <div data-testid="actbar" style={{ position: 'absolute', left: 8, bottom: 8, display: 'flex', gap: G, alignItems: 'flex-end', pointerEvents: 'auto', zIndex: 4 }}>
        {shown.map((i, n) => btnP(i, n))}{hidden.length > 0 && btnP(more, 'more')}
      </div>
      {moreActs && hidden.length > 0 && <div data-testid="actmore" style={{ position: 'absolute', left: 8, bottom: 8 + B + 12, ...nbBase, borderRadius: 14, boxShadow: OUT, padding: 10, display: 'grid', gridTemplateColumns: `repeat(${Math.min(hidden.length, Math.max(3, Math.floor((avail - 20) / (B + G))))}, ${B}px)`, gap: G + 4, pointerEvents: 'auto', zIndex: 7 }}>{hidden.map((i, n) => btnP(i, 'h' + n))}</div>}
      <div style={{ position: 'absolute', right: 8, bottom: narrow ? 8 + B + 10 : 8, display: 'flex', alignItems: 'flex-end', gap: 8, pointerEvents: 'auto', zIndex: 4 }}>
        <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
          {wpn && <div style={{ ...nbBase, borderRadius: 20, boxShadow: OUTS, padding: '3px 10px', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' }}>{wpn}</div>}
          <div style={{ display: 'flex', gap: 6 }}>
            {s.rt ? <>
              <button style={{ ...sideB, background: s.rt.paused ? AC : nbBase.background }} title="Пауза (Пробіл)" onClick={() => { s.rt!.paused = !s.rt!.paused; sfx('click'); rerender(); }}><span style={{ fontSize: 18, lineHeight: 1 }}>{s.rt.paused ? '▶' : 'II'}</span><small style={{ fontSize: 9 }}>{s.rt.paused ? 'Бій' : 'Пауза'}</small></button>
              <button style={sideB} title="Швидкість: ×1 / ×2 / ×0.5" onClick={() => { s.rt!.speed = s.rt!.speed === 1 ? 2 : s.rt!.speed === 2 ? 0.5 : 1; sfx('click'); rerender(); }}><span style={{ fontSize: 16, lineHeight: 1 }}>×{s.rt.speed === 0.5 ? '½' : s.rt.speed}</span><small style={{ fontSize: 9 }}>Швидк.</small></button>
            </> : <button data-dk="end" style={{ ...nb(false, !canAct), background: AC, minWidth: 0, padding: '4px 10px' }} disabled={!canAct} onClick={endTurn}>Кінець ходу</button>}
          </div>
        </div>
        {fireBtn(92)}
      </div>
    </div>;
  };
  // Перетягування кнопок: довге натискання → рух; позиції зберігаються (CSS translate не конфліктує з transform)
  const hudRef = useRef<HTMLDivElement>(null);
  const [btnEpoch, setBtnEpoch] = useState(0);
  const [edit, setEdit] = useState(false), [selKey, setSelKey] = useState<string | null>(null);
  const editRef = useRef(false); editRef.current = edit;
  const dkMode = fan ? 'f' : narrow ? 'n' : 'd';
  const dkOf = (b: HTMLElement) => dkMode + ':' + (b.dataset.dk || (b.textContent ?? '').replace(/[\d.%×]+/g, '').trim() || b.title);
  const loadPos = (): Record<string, [number, number, number?]> => { try { return JSON.parse(localStorage.getItem('ap_btnpos') ?? '{}'); } catch { return {}; } };
  useEffect(() => { // применить сохранённые позиции ко всем кнопкам после каждой отрисовки
    const root = hudRef.current; if (!root) return;
    const pos = loadPos();
    root.querySelectorAll<HTMLElement>('button').forEach(b => {
      if (b.closest('[data-nodrag]')) return;
      b.style.touchAction = 'none';
      const k = dkOf(b), p = pos[k]; b.style.translate = p ? `${p[0]}px ${p[1]}px` : ''; b.style.scale = p?.[2] && p[2] !== 1 ? String(p[2]) : '';
      b.style.outline = edit ? (k === selKey ? '2px solid #ffd34d' : '2px dashed #7ee0ff88') : '';
    });
  });
  useEffect(() => {
    const root = hudRef.current; if (!root) return;
    let timer = 0, cur: { b: HTMLElement; id: number; sx: number; sy: number; ox: number; oy: number; on: boolean; key: string; sc?: number; moved?: boolean } | null = null;
    const down = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLElement | null;
      if (!b || b.closest('[data-nodrag]') || !root.contains(b)) return;
      const key = dkOf(b), cp = loadPos()[key] ?? [0, 0];
      cur = { b, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: cp[0], oy: cp[1], on: false, key, sc: loadPos()[key]?.[2] };
      window.clearTimeout(timer);
      if (editRef.current) { cur.on = true; setSelKey(key); b.style.zIndex = '30'; try { b.setPointerCapture(e.pointerId); } catch { /* */ } return; }
      if (!editRef.current) { cur = null; return; } // поза режимом розстановки довге натискання показує підказку, а не тягне кнопку
      timer = window.setTimeout(() => { if (!cur) return; cur.on = true; b.style.zIndex = '30'; b.style.outline = '2px dashed #7ee0ff'; b.style.opacity = '0.85'; try { b.setPointerCapture(cur.id); navigator.vibrate?.(25); } catch { /* */ } }, 450);
    };
    const move = (e: PointerEvent) => {
      if (!cur) return;
      if (!cur.on) { if (Math.hypot(e.clientX - cur.sx, e.clientY - cur.sy) > 10) { window.clearTimeout(timer); cur = null; } return; }
      e.preventDefault();
      let dx = cur.ox + (e.clientX - cur.sx) / z, dy = cur.oy + (e.clientY - cur.sy) / z;
      if (editRef.current) { dx = Math.round(dx / 10) * 10; dy = Math.round(dy / 10) * 10; cur.moved = true; }
      const b = cur.b; b.style.translate = `${dx}px ${dy}px`;
      const r = b.getBoundingClientRect(); // не выпускать за экран
      if (r.left < 0) dx -= r.left / z; if (r.right > window.innerWidth) dx -= (r.right - window.innerWidth) / z;
      if (r.top < 0) dy -= r.top / z; if (r.bottom > window.innerHeight) dy -= (r.bottom - window.innerHeight) / z;
      b.style.translate = `${dx}px ${dy}px`; (cur as any).nx = dx; (cur as any).ny = dy;
    };
    const up = () => {
      window.clearTimeout(timer);
      if (cur?.on) {
        const c: any = cur, pos = loadPos(); pos[c.key] = [c.nx ?? c.ox, c.ny ?? c.oy, c.sc];
        try { localStorage.setItem('ap_btnpos', JSON.stringify(pos)); } catch { /* */ }
        c.b.style.zIndex = ''; c.b.style.outline = editRef.current ? '2px solid #ffd34d' : ''; c.b.style.opacity = '';
        const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; // клик после перетягивания не срабатывает
        root.addEventListener('click', stop, { capture: true, once: true }); window.setTimeout(() => root.removeEventListener('click', stop, true), 400);
      }
      cur = null;
    };
    const noMenu = (e: Event) => { if ((e.target as HTMLElement).closest('button') && !(e.target as HTMLElement).closest('[data-nodrag]')) e.preventDefault(); };
    const stopClick = (ev: Event) => { if (editRef.current && (ev.target as HTMLElement).closest('button') && !(ev.target as HTMLElement).closest('[data-nodrag]') && !(ev.target as HTMLElement).closest('[data-editbar]')) { ev.stopPropagation(); ev.preventDefault(); } };
    root.addEventListener('click', stopClick, true);
    root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move); root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up); root.addEventListener('contextmenu', noMenu);
    return () => { root.removeEventListener('click', stopClick, true); window.clearTimeout(timer); root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move); root.removeEventListener('pointerup', up); root.removeEventListener('pointercancel', up); root.removeEventListener('contextmenu', noMenu); };
  }, [z, dkMode]);
  // Вікна на ПК (рюкзак, журнал, налаштування, мінікарта): тягнути за смужку зверху; подвійний клік — на своє місце.
  // Зберігаємо частку вільного місця екрана (0…1), тож вікно не губиться, коли змінився розмір вікна браузера.
  const winOn = !ph && matchMedia('(pointer: fine)').matches;
  const winPos = useRef<Record<string, [number, number]>>((() => { try { return JSON.parse(localStorage.getItem('ap_winpos') ?? '{}') ?? {}; } catch { return {}; } })());
  const placeWins = useRef(() => {}); placeWins.current = () => hudRef.current?.querySelectorAll<HTMLElement>('[data-win]').forEach(w => {
    if (!winOn) { w.style.translate = ''; return; }
    const id = w.dataset.win!, p = winPos.current[id], st = w.style; st.translate = '';
    if (id === 'set' || id === 'log') { // журнал і налаштування стоять стовпчиком: пересунуте вікно не повинно займати там місце
      st.position = ''; if (id === 'set') st.width = '';
      if (p) { if (id === 'set') st.width = `${w.offsetWidth}px`; st.position = 'absolute'; }
    }
    const q = w.getBoundingClientRect(), fw = Math.max(0, innerWidth - q.width), fh = Math.max(0, innerHeight - q.height);
    const x = p ? p[0] * fw : Math.min(fw, Math.max(0, q.left)), y = p ? p[1] * fh : Math.min(fh, Math.max(0, q.top)); // непересунуте — лише не за край екрана
    if (Math.abs(x - q.left) > 0.5 || Math.abs(y - q.top) > 0.5) st.translate = `${(x - q.left) / z}px ${(y - q.top) / z}px`;
  });
  useLayoutEffect(() => placeWins.current());
  useEffect(() => { const f = () => placeWins.current(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const saveWins = () => { try { localStorage.setItem('ap_winpos', JSON.stringify(winPos.current)); } catch { /* */ } placeWins.current(); };
  const grip = (id: string, name: string) => winOn && <div data-grip={id} title="Тягни, щоб пересунути вікно. Подвійний клік — повернути на місце"
    style={{ position: 'sticky', top: -10, zIndex: 2, margin: id === 'map' ? '-6px -6px 4px' : '-10px -10px 0', padding: '3px 10px', borderRadius: '11px 11px 0 0', background: '#dfe6f2', color: '#16213a', fontSize: 11, fontWeight: 800, cursor: 'move', userSelect: 'none', touchAction: 'none', pointerEvents: 'auto' }}
    onDoubleClick={() => { delete winPos.current[id]; saveWins(); }}
    onPointerDown={e => {
      if (e.button) return; const g = e.currentTarget, w = g.closest<HTMLElement>('[data-win]')!, q = w.getBoundingClientRect(), ox = e.clientX - q.left, oy = e.clientY - q.top, sx = e.clientX, sy = e.clientY; let on = false;
      g.setPointerCapture(e.pointerId);
      const fr = (v: number, free: number) => free > 0 ? Math.min(1, Math.max(0, v / free)) : 0;
      g.onpointermove = m => { if (!on && Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return; on = true; winPos.current[id] = [fr(m.clientX - ox, innerWidth - q.width), fr(m.clientY - oy, innerHeight - q.height)]; placeWins.current(); };
      g.onpointerup = g.onpointercancel = () => { g.onpointermove = g.onpointerup = g.onpointercancel = null; if (on) saveWins(); };
    }}>⠿ {name}</div>;
  const scaleSel = (d: number | null) => { if (!selKey) return; const pos = loadPos(), c = pos[selKey] ?? [0, 0]; pos[selKey] = [c[0], c[1], d === null ? 1 : Math.min(2.2, Math.max(0.6, Math.round(((c[2] ?? 1) + d) * 100) / 100))]; try { localStorage.setItem('ap_btnpos', JSON.stringify(pos)); } catch { /* */ } setBtnEpoch(n => n + 1); };
  void btnEpoch;
  return (
    <div style={{ position: 'fixed', inset: 0, color: '#d8dccf', fontFamily: 'system-ui, sans-serif', fontSize: 14 }}>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />
      {view.current?.getQuality() !== 'high' && <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(ellipse at center, transparent 55%, rgba(10,14,24,.28) 100%)' }} />}
      {help && <Help onClose={() => setHelp(false)} />}
      {brief ? (() => { const a = actOf(s.missionNo); return (
        <div role="dialog" aria-label="Брифінг" style={{ position: 'fixed', inset: 0, zIndex: 40, display: 'grid', placeItems: 'center', background: 'rgba(22,33,58,.55)', padding: 16 }}>
          <div style={{ background: '#fff', color: '#16213a', border: '4px solid #16213a', borderRadius: 16, boxShadow: '0 6px 0 #16213a', padding: 16, maxWidth: 440, display: 'grid', gap: 10, fontFamily: "'Onest',system-ui,sans-serif" }}>
            <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: '#4a5a7a' }}>Брифінг · місія {s.missionNo}</span>
            <b style={{ fontSize: 18 }}>{a.title}</b>
            <span style={{ fontSize: 14, lineHeight: 1.4 }}>{a.text}</span>
            <span style={{ fontSize: 14, lineHeight: 1.4, fontWeight: 700 }}>{s.log[0]}</span>
            <button style={{ border: '3px solid #16213a', borderRadius: 12, background: '#ffe14d', color: '#16213a', fontWeight: 900, padding: '10px', font: 'inherit', fontSize: 16, cursor: 'pointer', boxShadow: '0 4px 0 #16213a' }} onClick={() => { setBrief(false); if (s.rt) { s.rt.paused = true; log(s, 'Бій на паузі: віддай накази й натисни ▶, коли будеш готовий.'); } rerender(); }}>До бою</button>
          </div>
        </div>); })() : <>{gest && !brief && s.status === 'playing' && <div data-nodrag="1" onClick={closeGest} style={{ ...glass, position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 40, borderRadius: 16, padding: '12px 14px', width: 'min(300px, calc(100vw - 32px))', boxSizing: 'border-box', fontSize: 12, lineHeight: 1.45, textAlign: 'left' }}>
          <b style={{ display: 'block', marginBottom: 6, fontSize: 14 }}>Жести</b>
          ☝ Тягни одним пальцем — рух камери<br />✌ Двома пальцями: провести або прокрутити — оберт, звести — масштаб<br />👆 Тап по бійцю — вибрати, по землі — йти<br />⏱ Довге натискання на кнопку — підказка<br />✋ Довге натискання на землю — повернути бійця й побачити, кого він звідти вцілить<br />
          <span style={{ display: 'block', marginTop: 8, opacity: 0.7, fontSize: 12 }}>Торкнись, щоб закрити</span></div>}{!(gest && !brief && s.status === 'playing') && <Tutorial bar={pb} key={tutKey} s={s} sandbox={sandbox} narrow={narrow} force={tutKey > 0} top={narrow ? (infoTop + 78) * z : undefined} />}</>}
      {edit && (
        <div data-editbar="1" style={{ position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 50, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', padding: 8, borderRadius: 14, background: '#0b1220ee', border: '1px solid #7ee0ff', color: '#eaf2ff', fontSize: 12, maxWidth: '94vw' }}>
          <span>{selKey ? 'Тягни кнопку · розмір:' : 'Тягни будь-яку кнопку (крок 10). Тап — вибрати.'}</span>
          <button disabled={!selKey} style={{ ...nb(false, !selKey), minWidth: 40 }} onClick={() => scaleSel(-0.15)}>−</button>
          <button disabled={!selKey} style={{ ...nb(false, !selKey), minWidth: 40 }} onClick={() => scaleSel(0.15)}>+</button>
          <button disabled={!selKey} style={nb(false, !selKey)} onClick={() => { if (!selKey) return; const pos = loadPos(); delete pos[selKey]; try { localStorage.setItem('ap_btnpos', JSON.stringify(pos)); } catch { /* */ } setBtnEpoch(n => n + 1); }}>Скинути її</button>
          <button style={nb(true, false)} onClick={() => { setEdit(false); setSelKey(null); }}>Готово</button>
        </div>
      )}
      <style>{'.hud>*{pointer-events:auto}@keyframes apPulse{0%,100%{opacity:.55}50%{opacity:1}}.rcap{position:relative}.rcap::after{content:attr(data-cap);position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:1px;font-size:9px;font-weight:800;color:#fff;text-shadow:0 1px 2px #000,0 0 3px #000;white-space:nowrap;pointer-events:none}@keyframes apLogFade{0%,70%{opacity:1}100%{opacity:0}}'}</style>
      <div className="hud" ref={hudRef} style={{ position: 'absolute', left: 0, top: 0, width: `${100 / z}%`, height: `${100 / z}%`, transform: `scale(${z})`, transformOrigin: '0 0', pointerEvents: 'none' }}>
      {s.smokeMode && sel && s.aiming === 'grenade' && (
        <div data-nodrag="1" style={{ position: 'absolute', bottom: narrow ? 200 : 140, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'center', maxWidth: narrow ? vw(94) : 640, pointerEvents: 'auto', zIndex: 4 }}>
          {SMOKE_IDS.filter(k => (sel.smoke?.[k] ?? 0) > 0 || (k === 'white' && sel.grenades > 0)).map(k => (
            <button key={k} title={SMOKE[k].desc} style={{ ...nb(s.smokeKind === k, false), minHeight: 40, minWidth: 0, padding: '4px 8px' }} onClick={() => { s.smokeKind = k; sfx('click'); rerender(); }}>{SMOKE[k].icon} {SMOKE[k].name}<small style={{ opacity: 0.7, fontSize: 10 }}>×{sel.smoke?.[k] ?? sel.grenades}</small></button>
          ))}
        </div>
      )}
      {invOpen && sel && (
        <div data-nodrag="1" data-win="inv" style={{ position: 'absolute', top: narrow ? 92 : 64, left: narrow ? 8 : 'max(8px, calc(50% - 560px))', width: narrow ? vw(94) : 280, boxSizing: 'border-box', maxWidth: `calc(${vw(100)} - 16px)`, maxHeight: `calc(100vh / ${z} - ${narrow ? 104 : 76}px)`, overflowY: 'auto', ...nbBase, borderRadius: 16, boxShadow: OUT, padding: 10, display: 'grid', gap: 8, pointerEvents: 'auto', fontSize: 12, zIndex: 7 }}>
          {grip('inv', 'Рюкзак')}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b style={{ fontSize: 14 }}>🎒 {sel.name}</b><button style={{ ...nb(false), minWidth: 0, width: 36, minHeight: 30, padding: 0 }} onClick={() => setInvOpen(false)}>✕</button></div>
          <div style={{ display: 'grid', gap: 4, padding: 6, borderRadius: 10, background: '#f1f4fa', border: '2px solid #16213a' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{weaponIcon(sel.weapon) ? <img src={weaponIcon(sel.weapon)!} alt="" style={{ width: 76, height: 38, objectFit: 'contain' }} /> : '🔫'}<span><b>{WEAPONS[sel.weapon].name}</b><br />{sel.ammo}/{sel.maxAmmo}</span></span>
            <small style={{ opacity: 0.8, fontSize: 11 }}>Ефективна дальність {sel.falloffFrom} · макс. {sel.range} · шум {sel.supp ? 5 : WEAPONS[sel.weapon].noise ?? 22} · віддача {WEAPONS[sel.weapon].recoil ?? 5}{(WEAPONS[sel.weapon].pen ?? 0) > 0 ? ` · пробиття +${WEAPONS[sel.weapon].pen}` : ''}{(sel.rec ?? 0) >= 1 ? ` · зараз −${Math.round(sel.rec!)}% влучності` : ''}</small>
            <span style={{ opacity: sel.sec ? 1 : 0.55, display: 'flex', alignItems: 'center', gap: 6 }}>{sel.sec && weaponIcon(sel.sec) ? <img src={weaponIcon(sel.sec)!} alt="" style={{ width: 76, height: 38, objectFit: 'contain', filter: 'brightness(2.2) drop-shadow(0 0 2px rgba(255,255,255,.7))' }} /> : '🎽'}{sel.sec ? <span><b>{WEAPONS[sel.sec].name}</b><br />{sel.secAmmo ?? WEAPONS[sel.sec].ammo}</span> : 'запасної зброї немає'}</span>
            {sel.sec && <button style={{ ...nb(false, !canSwap(sel)), minHeight: 30 }} disabled={!canSwap(sel)} onClick={() => act2(() => swapWeapons(s, sel))}>⇄ Змінити зброю (1 дія)</button>}
          </div>
          <div title="Перегруз сповільнює біг, швидше втомлює і псує влучність">Вага {loadOf(sel).toFixed(1)} / {capOf(sel)} кг{encumbrance(sel) > 0.05 ? ` · ${encumbrance(sel) > 0.6 ? 'ВАЖКО' : 'навантаження'}` : ''}
            <div style={{ height: 6, borderRadius: 4, background: '#dfe6f2', border: '1px solid #16213a', overflow: 'hidden', marginTop: 3 }}><div style={{ width: `${Math.min(100, loadOf(sel) / (capOf(sel) * 1.4) * 100)}%`, height: '100%', background: encumbrance(sel) > 0.6 ? '#ff5a4a' : encumbrance(sel) > 0.05 ? '#ffd34d' : '#6fe39a' }} /></div></div>
          {(() => { // предмети згруповано: малюнок, назва, кількість; порожні клітинки показують вільне місце
            const groups: { key: string; kind: BagKind; name: string; n: number; color?: string; it: BagItem; tip: string }[] = [
              ...(sel.mags > 0 ? [{ key: 'mag', kind: 'mag' as BagKind, name: 'Магазин', n: sel.mags, it: 'mag' as const, tip: 'Запасний магазин: перезарядити, передати або викласти' }] : []),
              ...(sel.grenades > 0 ? [{ key: 'gren', kind: 'gren' as BagKind, name: 'Граната', n: sel.grenades, it: 'gren' as const, tip: 'Осколкова граната: кинути, передати або викласти' }] : []),
              ...SMOKE_IDS.filter(k => (sel.smoke?.[k] ?? 0) > 0).map(k => ({ key: 'sm' + k, kind: 'smoke' as BagKind, it: `smoke:${k}` as BagItem, name: SMOKE[k].name, n: sel.smoke![k], color: '#' + SMOKE[k].color.toString(16).padStart(6, '0'), tip: SMOKE[k].desc })),
            ];
            const free = Math.max(0, bagOf(sel) - bagUsed(sel)), g = groups.find(v => v.key === bagSel), near = takers(s, sel);
            // чому річ зараз не використати (порожньо — можна)
            const busy = !canAct ? 'Зараз не твій хід' : sel.down ? 'Боєць поранений' : sel.ap <= 0 ? (s.rt ? 'Боєць ще не готовий' : 'Немає дій') : '';
            const why = !g ? '' : busy || (g.it === 'mag' ? (sel.ammo >= sel.maxAmmo ? 'Магазин у зброї повний' : '') : '');
            const use = () => {
              if (!g || why) return;
              if (g.it === 'mag') { doReload(); sfx('select'); return; }
              s.smokeMode = g.it !== 'gren'; if (g.it !== 'gren') s.smokeKind = g.it.slice(6) as typeof s.smokeKind;
              s.launch = undefined; s.aiming = 'grenade'; s.targetId = null; setBagSel(null); if (ph) setInvOpen(false); // на телефоні вікно закриває поле
              sfx('click'); view.current!.syncUnits(); rerender();
            };
            const move = (f: () => boolean) => { if (g && g.it !== 'mag' && s.aiming === 'grenade') { s.aiming = null; s.smokeMode = false; } act2(f); }; // віддав гранату — більше нею не цілимось
            const mb = (off = false, on = false): React.CSSProperties => ({ ...nb(on, off), minWidth: 0, minHeight: 40, padding: '4px 6px', fontSize: 12 });
            return (<>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                {groups.map(g => (
                  <button key={g.key} aria-expanded={bagSel === g.key} title={g.tip} onClick={() => { setBagSel(bagSel === g.key ? null : g.key); sfx('click'); }}
                    style={{ ...nb(bagSel === g.key, false), minHeight: 70, padding: '4px 2px', gap: 0, position: 'relative' }}>
                    <BagIcon kind={g.kind} color={g.color} size={narrow ? 30 : 34} />
                    <span style={{ fontSize: 10, lineHeight: 1.1, fontWeight: 800, overflowWrap: 'anywhere' }}>{g.name}</span>
                    <b style={{ position: 'absolute', top: -6, right: -6, minWidth: 22, height: 22, borderRadius: 11, background: '#ffe14d', border: '2px solid #16213a', display: 'grid', placeItems: 'center', fontSize: 12 }}>×{g.n}</b>
                  </button>
                ))}
                {Array.from({ length: Math.min(free, groups.length % 3 ? 3 - (groups.length % 3) : 0) }, (_, i) => <div key={'e' + i} style={{ display: 'grid', placeItems: 'center', minHeight: 70, borderRadius: 14, border: '2px dashed #9aa6bd' }}><BagIcon kind="empty" size={26} /></div>)}
              </div>
              {g && <div data-bagmenu="1" style={{ display: 'grid', gap: 6, padding: 6, borderRadius: 10, background: '#f1f4fa', border: '2px solid #16213a' }}>
                <button style={mb(!!why, true)} disabled={!!why} onClick={use}>{g.it === 'mag' ? '↻ Перезарядити' : '✹ Кинути: обери місце'}</button>
                {why && <small style={{ textAlign: 'center' }}>{why}</small>}
                {near.map(h => <button key={h.id} style={mb(sel.down)} disabled={sel.down} onClick={() => move(() => giveItem(s, sel, g.it, h))}>→ Передати: {h.name}</button>)}
                {!near.length && <small style={{ textAlign: 'center', opacity: 0.75 }}>Передати нікому: поруч немає бійця з місцем у рюкзаку</small>}
                <button style={mb(sel.down)} disabled={sel.down} onClick={() => move(() => dropItem(s, sel, g.it))}>⤓ Викласти на землю</button>
              </div>}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <span>Місце в рюкзаку</span>
                <span style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${bagOf(sel)}, 1fr)`, gap: 2 }}>{Array.from({ length: bagOf(sel) }, (_, i) => <i key={i} style={{ height: 10, borderRadius: 2, border: '1px solid #16213a', background: i < bagUsed(sel) ? '#4cc3ea' : '#fff' }} />)}</span>
                <b>{bagUsed(sel)}/{bagOf(sel)}</b>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><BagIcon kind="kit" size={24} />Аптечки загону: <b>{s.medkits}</b></span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><BagIcon kind="mat" size={24} />Матеріали: <b>{s.mats ?? 0}</b></span>
              </div>
              <div style={{ opacity: 0.75, fontSize: 11 }}>Натисни річ, щоб використати, передати або викласти. Аптечка — кнопка «Бинт».</div>
            </>);
          })()}
          {(nearStash || wpnHere) && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {nearStash && <button style={nb(true, !apOk)} disabled={!apOk} onClick={() => doQ('Обшук', () => searchStash(s, sel))}>📦 Обшукати</button>}
            {wpnHere && <button style={nb(true, !apOk)} disabled={!apOk} onClick={() => doQ('Взяти', () => takeWeapon(s, sel))}>🔫 Взяти: {WEAPONS[wpnHere.w!].name}</button>}
          </div>}
        </div>
      )}
      {ordersOpen && s.rt && s.status === 'playing' && (
        <div data-nodrag="1" style={{ position: 'absolute', bottom: narrow ? cornerBottom + 8 : 140, left: '50%', transform: 'translateX(-50%)', display: narrow ? 'grid' : 'flex', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', width: narrow ? vw(80) : undefined, gap: 6, flexWrap: 'wrap', justifyContent: 'center', maxWidth: narrow ? vw(94) : 520, pointerEvents: 'auto', zIndex: 7 }}>
          {(() => {
            const ld = sel ?? s.units.find(u => u.team === 'human' && u.hp > 0 && !u.down);
            const run = (f: (l: NonNullable<typeof ld>) => string | boolean | null | void) => { if (!ld) return; const r = f(ld); if (typeof r === 'string') s.log.push(r); sfx('click'); view.current?.syncUnits(); rerender(); };
            const b = (label: string, title: string, f: () => void, off = false) => <button key={label} style={nb(false, off)} disabled={off} title={title} onClick={f}>{label}</button>;
            return [
              b('⚑ Збір', 'Усі йдуть до обраного бійця', () => run(l => { regroup(s, l); return `Наказ: усі до ${l.name}.`; })),
              b('🎯 Вогонь', 'Усі атакують найближчого ворога, якого видно', () => run(l => { if (!focusFire(s, l)) return 'Ворогів не видно.'; return 'Наказ: вогонь по найближчому ворогу.'; })),
              b('🏚 Зачистка', s.bldgs ? 'Загін заходить у найближчу будівлю й розходиться по поверхах' : 'Зачистка: на цій карті немає будівель', () => run(l => clearBuilding(s, l)), !s.bldgs),
              b('✋ Стояти', 'Скасувати всі накази руху й атаки', () => run(() => { holdAll(s); return 'Наказ: стояти.'; })),
            ];
          })()}
        </div>
      )}
      {/* ——— верх: лише відряд по краях; центр екрана вільний ——— */}
      {ph ? ( // телефон: компактні картки — значок класу, ім’я, смужка HP
        <div style={{ position: 'absolute', top: cardsTop, left: 8, right: 8, display: 'flex', gap: 5, overflow: 'hidden' }}>
          {humans.map(u => { const cw = Math.max(64, Math.min(112, Math.floor((vwE - 16 - (pb && !narrow ? 70 : 0) - 5 * (humans.length - 1)) / humans.length))), tiny = cw < 92;
            return (
            <button key={u.id} data-card={u.id} disabled={u.hp <= 0 || !canAct} onClick={() => pick(u.id)} title={`${u.name} · ${CLASSES[u.cls].name} · HP ${u.hp}/${u.maxHp}${u.traits.length ? ' · ' + u.traits.map(t => TRAITS[t].name).join(', ') : ''}`}
              style={{ ...nbBase, flex: 'none', width: cw, borderRadius: 10, boxShadow: OUTS, background: u.id === s.selectedId ? AC : '#fff', color: ONAC, padding: '3px 5px', fontSize: 11, fontWeight: 800, minHeight: touch ? 40 : 34, opacity: u.hp <= 0 ? 0.4 : 1, textDecoration: u.hp <= 0 ? 'line-through' : 'none', display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', boxSizing: 'border-box' }}>
              {!tiny && <i style={{ flex: 'none', width: 24, height: 24, borderRadius: '50%', display: 'grid', placeItems: 'center', fontStyle: 'normal', fontSize: 13, color: '#fff', background: CLS_BADGE[u.cls][1], border: '2px solid #16213a', boxSizing: 'border-box' }}>{CLS_BADGE[u.cls][0]}</i>}
              <span style={{ display: 'grid', gap: 3, minWidth: 0, flex: 1, textAlign: 'left' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.courage ? '🔥' : ''}{u.bleeding ? '🩸' : ''}{u.down ? '⬇' : ''}{u.name}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <span style={{ flex: 1, height: 5, borderRadius: 3, background: 'rgba(0,0,0,.25)', position: 'relative' }}><b style={{ position: 'absolute', inset: '0 auto 0 0', width: `${Math.max(0, u.hp) / u.maxHp * 100}%`, transition: 'width .35s ease-out', borderRadius: 3, background: u.hp / u.maxHp < 0.5 ? '#ff7a7a' : '#6fe39a' }} /></span>
                  {!tiny && <small style={{ fontSize: 9, fontWeight: 700, opacity: 0.75 }}>{Math.max(0, u.hp)}</small>}
                </span>
              </span>
            </button>); })}
        </div>
      ) : [humans].map(list => ( // ПК: увесь загін разом — сіткою по 2 угорі ліворуч (центр угорі вільний), під ним — інфо й мінікарта
        <div key="squad" style={{ position: 'absolute', top: cardsTop, left: 8, display: 'grid', gridTemplateColumns: 'repeat(2, auto)', gap: 6, alignItems: 'stretch', pointerEvents: 'none' }}>
          {list.map(u => (
            <button key={u.id} disabled={u.hp <= 0 || !canAct} onClick={() => pick(u.id)} title={u.traits.map(t => TRAITS[t].name).join(', ')}
              style={{ ...nbBase, borderRadius: 14, boxShadow: OUTS, background: u.id === s.selectedId ? AC : '#fff', color: ONAC, padding: '6px 10px', fontSize: narrow ? 11 : 12, fontWeight: 700, minWidth: narrow ? 0 : 160, width: narrow ? '100%' : undefined, pointerEvents: 'auto', opacity: u.hp <= 0 ? 0.4 : 1, textDecoration: u.hp <= 0 ? 'line-through' : 'none', display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between', cursor: 'pointer', minHeight: touch ? 40 : undefined }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}><i title={CLASSES[u.cls].name} style={{ flex: 'none', width: 22, height: 22, borderRadius: '50%', display: 'grid', placeItems: 'center', fontStyle: 'normal', fontSize: 12, color: '#fff', background: CLS_BADGE[u.cls][1], border: '2px solid #16213a' }}>{CLS_BADGE[u.cls][0]}</i>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name}{u.courage ? ' 🔥' : ''}{u.bleeding ? ' 🩸' : ''}{u.down ? ' ⬇' : ''}</span></span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                <span style={{ width: 36, height: 6, borderRadius: 3, background: 'rgba(0,0,0,.35)', position: 'relative' }}><b style={{ position: 'absolute', inset: '0 auto 0 0', width: `${Math.max(0, u.hp) / u.maxHp * 100}%`, transition: 'width .35s ease-out', borderRadius: 3, background: u.hp / u.maxHp < 0.5 ? '#ff7a7a' : '#6fe39a' }} /></span>
                <i style={{ fontStyle: 'normal', opacity: 0.7, fontWeight: 500 }}>{u.hp}/{u.maxHp}</i>
              </span>
            </button>
          ))}
        </div>
      ))}
      {(() => { // інтерфейс на карті
        if (uiMode !== 'map' || s.status !== 'playing' || brief) return null;
        const ORDER = ['Відкрити', 'Виламати', 'Обшук', 'Взяти', 'Підняти', 'Підірвати', 'Пролом', 'Підрив', 'Сошки', 'Засідка', 'Заряд', 'Граната', 'Дим', 'Бинт', 'Придуш.', 'Снайп.', 'Лікувати', 'Міна', 'Вміння', 'Окіп', 'Перекат', 'Мішки', 'Зброя', 'Удар', 'Вгору', 'Вниз', 'Підств.', 'Огляд'];
        const all = [bigL, ...itemsL, ...itemsR].filter(i => !i.off).sort((a, b) => (ORDER.indexOf(a.label) < 0 ? 99 : ORDER.indexOf(a.label)) - (ORDER.indexOf(b.label) < 0 ? 99 : ORDER.indexOf(b.label)));
        const radial: RadialItem[] = all.slice(0, 8).map(i => ({ key: i.label, icon: i.icon, label: i.label, sub: i.sub || undefined, on: i.on, title: i.title, click: i.click }));
        const showRadial = !pb && !!sel && s.radialOff === false && !s.turning && !s.aiming && !sel.dest && !help && !invOpen && !ordersOpen && radial.length > 0;
        try { // одноразова підказка про кільце дій (для тих, хто пропустив навчання)
          if (showRadial) localStorage.setItem('ap_ringTip', '1');
          else if (!pb && sel && !brief && localStorage.getItem('ap_ringTip') !== '1') { localStorage.setItem('ap_ringTip', '1'); s.log.push((touch ? 'Підказка: двічі тапни' : 'Підказка: двічі клацни') + ' бійця — навколо нього з’являться його дії. Ще один тап по вибраному — зняти вибір.'); }
        } catch { /* без localStorage — без підказки */ }
        const target = sel && tgt && !wl ? { u: tgt, chance, peek: !!peek && direct === null, can: canFire && chance !== null, auto: false, parts: hitParts(s, sel, tgt), fire } : null;
        return <MapUI view={view.current} s={s} items={radial} stanceNow={stanceNow} zoom={Math.min(1.25, z)} narrow={narrow} showRadial={showRadial} target={target}
          stances={([['stand', '🧍', 'Стоячи'], ['kneel', '🧎', 'Навколішки'], ['prone', '🛌', 'Лежачи']] as const).map(([k, ic, lb]) => ({ key: k, icon: ic, label: lb, on: stanceNow === k, off: !canStance(k) && stanceNow !== k, click: () => doStance(k) }))} />;
      })()}
      {/* ——— инфо о бойце и цели, по центру ——— */}
      <div style={{ position: 'absolute', top: infoTop, left: 8, width: narrow ? vw(52) : 250, maxHeight: `max(64px, calc(100% - ${pb ? infoTop + (narrow && showMap ? 340 : 84) + 8 : ph ? infoTop + cornerBottom + (showMap ? 150 : 12) : infoTop + 90}px))`, overflow: 'hidden', boxSizing: 'border-box', minWidth: 0, display: 'grid', gap: 5, justifyItems: 'start', textAlign: 'left', pointerEvents: 'auto', zIndex: 2, ...nbBase, borderRadius: 14, boxShadow: OUTS, padding: ph ? '6px 18px 6px 8px' : '6px 8px', fontSize: narrow ? 11 : 12, textShadow: 'none', cursor: ph ? 'pointer' : undefined }} onClick={e => { if (ph && !(e.target as HTMLElement).closest('button')) setInfoMin(!infoMin); }} title={ph ? (infoMin ? 'Розгорнути' : 'Згорнути') : undefined}>
        {ph && infoMin ? (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', maxWidth: '100%', fontWeight: 700 }}>
            <span style={{ opacity: 0.6, flex: 'none' }}>▸</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{uiMode !== 'map' && tgt && chance !== null ? `${tgt.name} · ${chance}%` : info}</span>
          </div>
        ) : (<>
        {ph && <span style={{ position: 'absolute', top: 4, right: 8, opacity: 0.6, fontSize: 11 }}>▾</span>}
        <div style={{ fontSize: narrow ? 10 : 11, color: '#4a5a7a', fontWeight: 700 }}>
          Місія {s.missionNo} · {s.locName ? (s.scn ? `квартал «${s.locName}»` : s.locName) : BIOME_NAME[s.biome]} · {goal}<br />{s.rt ? <>⏱ {Math.floor(s.rt.clock / 60)}:{String(Math.floor(s.rt.clock % 60)).padStart(2, '0')}{s.rt.paused ? <b style={{ color: '#c0392b' }}> · ПАУЗА</b> : ` · ×${s.rt.speed}`}</> : <>Хід {s.turnNo} · {s.turn === 'human' ? 'твій хід' : 'хід прибульців…'}</>} · 👁 видно: {aliens}{waveText}{campHint}{s.todOn ? ` · ${todLabel(s.tod ?? 0.5)}` : ''}{view.current?.perfNote ? ` · ⚙ ${view.current.perfNote}` : ''}{((s.weather as Weather | undefined) ?? weatherOf(s.missionNo, s.biome)) !== 'clear' && view.current?.isWeatherOn() !== false ? ` · ${WEATHER_NAME[(s.weather as Weather | undefined) ?? weatherOf(s.missionNo, s.biome)]}` : ''}
        </div>
        <div style={{ fontWeight: 700 }}>{info}</div>
        {uiMode !== 'map' && sel && tgt && (() => { const P = hitParts(s, sel, tgt); if (!P) return null; const tot = Math.round(Math.min(95, Math.max(5, P.reduce((x, [, v]) => x + v, 0))));
          return (
            <div style={{ ...nbBase, borderRadius: 12, padding: '4px 10px', fontSize: narrow ? 11 : 12, fontWeight: 600, maxWidth: narrow ? vw(92) : 520, textAlign: 'center', boxShadow: OUTS, pointerEvents: 'auto' }}>
              <b>Шанс {tot}%</b>{P.map(([l, v], i) => <span key={l} style={{ whiteSpace: 'nowrap' }}>{i === 0 ? ' = ' : ' · '}{l.toLowerCase()} <b style={{ color: i === 0 ? '#16213a' : v > 0 ? '#1f8a3a' : '#c0392b' }}>{i === 0 ? v : (v > 0 ? '+' : '−') + Math.abs(v)}</b></span>)}{tot === 95 || tot === 5 ? ` (межа ${tot}%)` : ''}
            </div>); })()}
        {sel && sel.team === 'human' && (uiMode !== 'map' || (sel.hurt?.length ?? 0) > 0) && (() => { const h = sel.hurt ?? [], c = (k: string) => h.includes(k) ? '#e23b3b' : '#4a5a6a'; return (
          <svg width="34" height="52" viewBox="0 0 34 52" role="img" aria-label="Стан частин тіла" style={{ pointerEvents: 'none' }}>
            <circle cx="17" cy="6" r="5" fill="#4a5a6a" /><rect x="10" y="13" width="14" height="17" rx="3" fill={c('torso')} />
            <rect x="3" y="13" width="6" height="16" rx="3" fill={c('armL')} /><rect x="25" y="13" width="6" height="16" rx="3" fill={c('armR')} />
            <rect x="10" y="32" width="6" height="18" rx="3" fill={c('legL')} /><rect x="18" y="32" width="6" height="18" rx="3" fill={c('legR')} />
          </svg>); })()}
        {sel && !narrow && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', fontSize: 12 }}>
            {[`🎖 ${CLASSES[sel.cls].name}`, `🔫 ${sel.team === 'human' ? WEAPONS[sel.weapon].name : ''} ${sel.ammo}/${sel.maxAmmo}`, ...(sel.armor !== 'none' ? [`🛡 ${ARMORS[sel.armor].name}`] : []), `📦 ${sel.mags}`, `💣 ${sel.grenades}`, `🧱 ${s.mats ?? 0}`, ...(s.medkits > 0 ? [`➕ ${s.medkits}`] : [])].map(t => (
              <span key={t} style={{ borderRadius: 999, padding: '2px 8px', background: 'rgba(10,20,35,.55)' }}>{t}</span>
            ))}
          </div>
        )}
        {sel && uiMode !== 'map' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, pointerEvents: 'auto', alignItems: 'center' }}>
            {([['stand', 'Стоячи'], ['kneel', 'Навколішки'], ['prone', 'Лежачи']] as const).map(([st, label]) => (
              <button key={st} disabled={!canStance(st)} title="Опуститися — 1 AP, підвестися — безкоштовно. Лежачи: +10% влучності, −20% шанс влучити в тебе, гранати не можна; повзком не більше 2 клітинок (у реальному часі повільно)"
                style={{ ...nb(stanceNow === st, !canStance(st) && stanceNow !== st), minWidth: 0, minHeight: touch ? 36 : 30, padding: '4px 10px', borderRadius: 999, fontSize: 12 }} onClick={() => doStance(st)}>{label}</button>
            ))}
          </div>
        )}
        {s.turning && <div style={{ color: '#9be86a' }}>Поворот: натисни клітинку, куди дивитися бійцю (довге натискання на карті робить те саме).</div>}
        {s.aiming === 'drone' && <div style={{ color: '#7ee0ff' }}>Розвідник-дрон: клікни точку на карті: 25 секунд видно весь радіус 24 клітинок, окрім ям із причаєними. {touch ? 'Утримай палець — скасувати.' : 'ПКМ — скасувати.'}</div>}
        {s.aiming === 'bags' && <div style={{ color: '#7ee0ff' }}>Мішки з піском: клікни клітинку в блакитній зоні (до 2 кроків). Червоні мітки на карті — звідки прийде наступна хвиля. {touch ? 'Утримай палець — скасувати.' : 'ПКМ — скасувати.'}</div>}
        {s.aiming === 'grenade' && s.launch && <div style={{ color: '#ffb36b' }}>{LAUNCH[s.launch].name}: клікни клітинку в помаранчевій зоні (дальність {LAUNCH[s.launch].min}–{LAUNCH[s.launch].range}, радіус {LAUNCH[s.launch].r}; є розкид, б’є й по своїх). {touch ? 'Утримай палець — скасувати.' : 'ПКМ — скасувати.'}</div>}
        {s.aiming === 'grenade' && !s.launch && <div style={{ color: '#ffb36b' }}>Кидок гранати: клікни клітинку в помаранчевій зоні (червоне коло — радіус вибуху, б’є й по своїх). {touch ? 'Утримай палець — скасувати.' : 'ПКМ — скасувати.'}</div>}
        {tb && !tgt && <div style={{ color: '#ff8a8a' }}>Ціль: вибухонебезпечна бочка · {barrelOk ? 'влучання 100%, вибух радіусом 2' : 'немає лінії вогню'}</div>}
        {uiMode !== 'map' && !narrow && sel && !tgt && !s.aiming && !s.turning && s.rt && <div style={{ fontSize: 12, opacity: 0.8 }}>Реальний час: клік по землі — йти, по прибульцю — атакувати (бійці стріляють самі), Пробіл — пауза, ×0.5 / ×1 — швидкість.</div>}
        {uiMode !== 'map' && !narrow && sel && !tgt && !s.aiming && !s.turning && !s.rt && <div style={{ fontSize: 12, opacity: 0.75 }}>Укриття захищає з боку, де воно стоїть: <span style={{ color: '#3cff7a' }}>зелена смужка</span> — повне (−40% до влучання), <span style={{ color: '#ffd34d' }}>жовта</span> — половинне (−20%). Зелені клітинки — де можна сховатися.</div>}
        {uiMode !== 'map' && tgt && <div style={{ color: '#ff8a8a' }}>Ціль: {tgt.name} · HP {tgt.hp}/{tgt.maxHp} · {chance === null ? 'немає лінії вогню' : `${peek ? 'стрейф із-за укриття' : 'шанс'} ${chance}%`}{direct !== null && sel && (() => { const cs = coverSource(s, sel, tgt); return cs ? ` · укриття −${cs.bonus}% (${cs.trench ? 'окіп' : cs.bonus === 40 ? 'повне' : 'половинне'})` : ' · без укриття'; })()}</div>}
              </>)}
      </div>
      {/* ——— низ: миникарта и меню по углам, диск действий по центру ——— */}
      {showMap && (
        <div data-win="map" style={{ position: 'absolute', ...(pb ? (narrow ? { left: 8, bottom: 178 } : { right: 62, top: infoTop }) : ph ? { left: 8, bottom: cornerBottom } : { right: 8, top: 8 }), /* ПК: правий верхній кут — не налазить на інфо ліворуч */ ...nbBase, borderRadius: 16, boxShadow: OUT, padding: 6 }}>
          {grip('map', 'Мінікарта')}
          <Minimap s={s} narrow={ph} onPick={(x, y) => view.current?.panTo(x, y)} />
        </div>
      )}
      <div style={{ position: 'absolute', right: 8, bottom: cornerBottom, display: 'flex', flexDirection: nBar ? 'row' : 'column', gap: 8, alignItems: 'flex-end', zIndex: 6 }}>
        {showLog && (
          <div data-nodrag="1" data-win="log" style={{ ...nbBase, boxSizing: 'border-box', borderRadius: 16, boxShadow: OUT, padding: 10, width: narrow ? `calc(${vw(100)} - ${nBar ? 70 : 16}px)` : 340, maxHeight: `min(260px, calc(100vh / ${z} - ${cornerBottom + 70}px))`, overflowY: 'auto', fontSize: 12, lineHeight: 1.45, pointerEvents: 'auto' }}>
            {grip('log', 'Журнал бою')}
            <div style={{ display: 'flex', gap: 4, margin: winOn ? '8px 0 6px' : '0 0 6px' }}>{([['all', 'Усе'], ['mine', 'Мої'], ['fight', 'Влучання']] as const).map(([k, n]) => <button key={k} style={{ ...nb(logF === k, false), minWidth: 0, minHeight: 28, padding: '2px 8px', fontSize: 11, flex: 1 }} onClick={() => setLogF(k)}>{n}</button>)}</div>
            {[...s.log].reverse().filter(l => logF === 'all' || l.startsWith('—') ? true : logF === 'mine' ? s.units.some(u => u.team === 'human' && l.includes(u.name)) : /→|влуч|поран|загин|вбит|помер|−\d|промах/i.test(l)).slice(0, 60).map((l, i) => <div key={i} style={{ opacity: l.startsWith('—') ? 0.55 : 1, borderTop: l.startsWith('—') ? '1px solid #2a3348' : undefined, paddingTop: l.startsWith('—') ? 4 : 0 }}>{l}</div>)}
          </div>
        )}
        {more && (
          <div data-nodrag="1" data-win="set" style={{ ...nbBase, borderRadius: 16, boxShadow: OUT, padding: 10, boxSizing: 'border-box', display: 'grid', gap: 8, fontSize: 12, maxHeight: `calc(100vh / ${z} - ${nBar ? cornerBottom + 20 : cornerBottom + 70}px)`, overflowY: 'auto' }}>
            {grip('set', 'Налаштування')}
            <button style={nb(false, false)} onClick={() => { const v = view.current; if (v) { const q = v.getQuality(); v.setQuality(q === 'high' ? 'mid' : q === 'mid' ? 'low' : 'high'); } rerender(); }}>Графіка: {({ high: 'висока', mid: 'середня', low: 'економна' } as const)[view.current?.getQuality() ?? 'high']}{view.current?.perfNote ? ' (знижено: низький FPS)' : ''}</button>
            {matchMedia('(pointer: fine)').matches && view.current && <>
              <label style={{ display: 'grid', gap: 3, fontSize: 11, fontWeight: 700 }} title="У якій роздільності малювати гру: менша — швидше, більша — чіткіше">Роздільність
                <select value={view.current.getRes()} onChange={e => { view.current?.setRes(Number(e.target.value)); e.target.blur(); rerender(); }} style={{ ...nb(false, false), width: '100%', cursor: 'pointer' }}>
                  <option value={0} style={{ color: '#111', background: '#fff' }}>Авто (за швидкістю)</option>
                  {view.current.resOptions().map(([r, l]) => <option key={r} value={r} style={{ color: '#111', background: '#fff' }}>{l}</option>)}
                </select>
              </label>
              {document.fullscreenEnabled && <button style={nb(!!document.fullscreenElement, false)} onClick={() => { const d = document; void (d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen()).catch(() => {}).then(() => setTimeout(rerender, 150)); }}>Повний екран: {document.fullscreenElement ? 'так' : 'ні'}</button>}
            </>}
            <button style={nb(false, false)} onClick={() => { const v = view.current; if (v) v.setAutoCam(!v.getAutoCam()); rerender(); }}>Камера: {view.current?.getAutoCam() === false ? 'ручна' : 'авто'}</button>
            <button style={nb(false, false)} title="Швидкість обертання, пересування й наближення камери" onClick={() => { const v = view.current; if (v) v.setCamSens(v.camSens < 0.8 ? 1 : v.camSens < 1.2 ? 1.5 : 0.6); rerender(); }}>Чутливість камери: {view.current ? (view.current.camSens < 0.8 ? 'низька' : view.current.camSens < 1.2 ? 'звичайна' : 'висока') : ''}</button>
            <button style={nb(!!view.current?.follow, false)} title="Камера їде за вибраним бійцем, поки він рухається (клавіша C)" onClick={() => { const v = view.current; if (v) v.setFollow(!v.follow); rerender(); }}>За бійцем: {view.current?.follow ? 'так' : 'ні'}</button>
            <button style={nb(!!view.current?.voice, false)} title="Короткі репліки бійців над головою з клацанням рації" onClick={() => { const v = view.current; if (v) v.setVoice(!v.voice); rerender(); }}>Репліки: {view.current?.voice ? 'так' : 'ні'}</button>
            <button style={nb(false, false)} onClick={() => { const v = view.current; if (v) v.setViewSq(!v.isViewSq()); rerender(); }}>Квадрати огляду: {view.current?.isViewSq() ? 'ввімк' : 'вимк'}</button>
            <button style={nb(false, false)} onClick={() => { const v = view.current; if (v) v.setWeatherOn(!v.isWeatherOn()); rerender(); }}>Погода: {view.current?.isWeatherOn() === false ? 'вимк' : 'ввімк'}</button>
            <button style={nb(false, false)} onClick={() => { setMusicOn(!isMusicOn()); rerender(); }}>Музика: {isMusicOn() ? 'ввімк' : 'вимк'}</button>
            {([['music', '🎵 Гучність музики'], ['sfx', '🔊 Гучність звуків']] as const).map(([k, l]) => (
              <label key={k} style={{ display: 'grid', gap: 2, fontSize: 11, fontWeight: 700 }}>{l}: {Math.round(getVolumes()[k] * 100)}%
                <input type="range" min={0} max={100} step={5} value={Math.round(getVolumes()[k] * 100)} aria-label={l} onChange={e => { setVolumes({ [k]: Number(e.target.value) / 100 }); rerender(); }} onPointerUp={() => k === 'sfx' && sfx('click')} style={{ width: '100%', accentColor: '#e8590c', minHeight: 28 }} />
              </label>
            ))}
            <button style={nb(false, false)} onClick={() => { setMuted(!isMuted()); sfx('click'); rerender(); }}>{isMuted() ? 'Звук: вимк' : 'Звук: ввімк'}</button>
            <button style={nb(false, false)} onClick={() => { saveTheme(loadTheme() === 'neo' ? 'comic' : 'neo'); sfx('click'); rerender(); }}>{loadTheme() === 'neo' ? 'Тема: Неон-ніч' : 'Тема: Комікс'}</button>
            <div style={{ display: 'grid', gap: 4 }}>
              <span style={{ opacity: 0.7, fontSize: 11 }}>Розмір інтерфейсу</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {UI_NAMES.map((n, i) => <button key={n} style={{ ...nb(i === uiIdx, false), minWidth: 0, minHeight: 40, padding: '4px 8px', width: 'auto', flex: 1, fontSize: 12, borderRadius: 10 }} onClick={() => { setUiIdx(i); saveUi(i); }}>{n}</button>)}
              </div>
            </div>
            <button style={nb(edit, false)} onClick={() => { setEdit(true); setMore(false); setSelKey(null); }}>Налаштувати кнопки</button>
            <button style={nb(uiMode === 'map', false)} title="Дії навколо бійця й кнопка «Вогонь» над ціллю прямо на карті. Вимкни, щоб повернути панелі по кутах." onClick={() => setUiMode(uiMode === 'map' ? 'classic' : 'map')}>Інтерфейс на карті: {uiMode === 'map' ? 'ввімк' : 'вимк'}</button>
            <button style={nb(autoReact.on, false)} title="Боєць без наказу, по якому стріляють, сам лягає. Вимкни, щоб керувати стійками вручну." onClick={() => { setAutoReact(!autoReact.on); rerender(); }}>Авто-лягання під вогнем: {autoReact.on ? 'ввімк' : 'вимк'}</button>
            <button style={nb(false, false)} onClick={() => { setHelp(true); setMore(false); }}>📖 Довідка: як усе працює</button>
            {s.status === 'playing' && <button style={nb(false, false)} title="Покинути бій: місію буде провалено, нагороди не буде (полеглі лишаються полеглими)" onClick={() => { if (!confirm(daily ? 'Покинути місію дня? Рекорд не зарахується.' : 'Відступити в табір? Місію буде провалено, нагороди не буде.')) return; s.status = 'lost'; s.retreat = true; log(s, 'Загін відступив.'); onExit(s, false); }}>🏳 {daily ? 'Покинути (до меню)' : 'Відступити в табір'}</button>}
            <button style={nb(false, false)} onClick={() => { resetTutorial(); setTutKey(k => k + 1); setMore(false); }}>Повторити навчання</button>
            <button style={nb(false, false)} onClick={() => { try { localStorage.removeItem('ap_btnpos'); } catch { /* */ } winPos.current = {}; saveWins(); setBtnEpoch(n => n + 1); }}>Скинути позиції кнопок{winOn ? ' і вікон' : ''}</button>
            <div style={{ opacity: 0.6, maxWidth: 200, lineHeight: 1.35 }}>{touch ? '1 палець — рухати карту, 2 — обертати, щипок — масштаб, довге натискання — повернути бійця. Довге натискання на кнопці — підказка. Переставити кнопки: ⚙ → «Налаштувати кнопки».' : 'ЛКМ із затисканням — рухати карту, ПКМ із затисканням — обертати, колесо — масштаб, затиснуте колесо — пауза (в реальному часі). Клік ПКМ — повернути бійця.'}</div>
            <div style={{ opacity: 0.45, textAlign: 'center' }}>{VERSION}</div>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: nBar ? 'column-reverse' : 'row', gap: nBar ? 16 : 8, marginBottom: nBar ? 0 : 12 }}>
          {uiMode === 'map' && !pb && <button style={round(allActs)} className="rcap" data-cap="Дії" title="Усі дії бійця по кутах екрана" onClick={() => setAllActs(!allActs)}>☰</button>}
          <button style={round(showMap)} className="rcap" data-cap="Карта" title="Мінікарта" onClick={() => setShowMap(!showMap)}>🗺</button>
          {(() => { const k = s.undo, uu = k && s.units.find(v => v.id === k.id && v.hp > 0); const ok = !!k && !!uu && canAct && `${uu.x},${uu.y},${uu.ap},${uu.ammo},${uu.stance},${uu.overwatch},${s.log.length}` === k.fp; return ok && !pb ? <button style={round(false)} className="rcap" data-cap="Назад" title="Скасувати останній хід" onClick={() => { if (view.current?.undoMove()) { sfx('click'); } rerender(); }}>↶</button> : null; })()}
          {!pb && <button style={round(s.turning)} className="rcap" data-cap="Поворот" title="Повернути бійця" onClick={() => { s.turning = !s.turning; s.aiming = null; rerender(); }}>↻</button>}
          {s.huge && !pb && <button className="rcap" data-cap="Дрон" style={{ ...round(s.aiming === 'drone'), opacity: droneReady(s) > 0 ? 0.5 : 1 }} title={droneReady(s) > 0 ? `Розвідник-дрон: готовий через ${Math.ceil(droneReady(s))} с` : 'Розвідник-дрон: обери точку на карті, 25 секунд видно все в радіусі 24 клітинок'} onClick={() => { if (droneReady(s) > 0) return; s.aiming = s.aiming === 'drone' ? null : 'drone'; rerender(); }}>🛸</button>}
          {s.huge && !pb && <button className="rcap" data-cap="Рація" style={{ ...round(false), opacity: radioReady(s) > 0 ? 0.5 : 1 }} title={radioReady(s) > 0 ? `Рація: скид постачання через ${Math.ceil(radioReady(s))} с` : 'Рація: викликати скид постачання (скрині поруч із загоном)'} onClick={() => { if (callSupply(s)) { sfx('select'); view.current?.syncUnits(); } rerender(); }}>📡</button>}
          <button style={round(showLog)} className="rcap" data-cap="Журнал" title="Журнал бою" onClick={() => setShowLog(!showLog)}>📜</button>
          <button style={round(more)} className="rcap" data-cap="Меню" title="Налаштування" onClick={() => { setMore(!more); setOrdersOpen(false); setInvOpen(false); }}>⚙</button>
        </div>
      </div>
      <div ref={botRef} style={{ position: 'absolute', left: '50%', bottom: pb ? (narrow ? 150 : 84) : 8, transform: 'translateX(-50%)', display: 'grid', gap: 8, justifyItems: 'center', width: narrow ? `calc(${vw(100)} - 16px)` : nBar ? `min(440px, calc(${vw(100)} - 300px))` : undefined, pointerEvents: 'none' }}>
        <div key={s.log.length} style={{ maxWidth: narrow ? vw(34) : ph ? 200 : 420, fontSize: ph ? 9 : 12, textAlign: 'center', textShadow: '0 1px 2px #000', pointerEvents: 'none', maxHeight: ph ? 42 : 64, overflow: 'hidden', background: 'rgba(10,20,35,.62)', borderRadius: 10, padding: s.log.length ? (ph ? '3px 6px' : '5px 10px') : 0, lineHeight: 1.35, animation: 'apLogFade 9s forwards' /* підкладка, щоб читалося на траві; через кілька секунд згасає */ }}>
          {s.log.slice(ph ? -1 : -3).map((l, i) => <div key={s.log.length + ':' + i}>{l}</div>)}
        </div>
        {pb ? null : <>{!fan && narrow && s.rt && !nBar && <div style={{ pointerEvents: 'auto' }}>{rtOrEnd}</div>}
        {fan ? <div style={{ pointerEvents: 'auto' }}>{rtOrEnd}</div> : (
          <div style={{ display: phB ? 'grid' : 'flex', gridTemplateColumns: phB ? 'minmax(0,1fr) auto minmax(0,1fr)' : undefined, width: phB ? '100%' : undefined, alignItems: 'flex-end', justifyContent: 'center', gap: phB ? 6 : 14, pointerEvents: 'none' }}>
            <div style={{ display: phB ? 'grid' : 'flex', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, alignItems: 'flex-end', minWidth: 0, ...(!phB && short ? { overflowX: 'auto', width: `calc((${vw(100)} - 160px) / 2)`, flexShrink: 0, pointerEvents: 'auto', paddingBottom: 2 } : {}) /* альбом, класична панель: стрічка з прокруткою, а не за краї екрана */ }}>
              {cornerActs && [bigL, ...itemsL].map((b, i) => <div key={i} style={{ minWidth: 0, flexShrink: short && !phB ? 0 : undefined, pointerEvents: 'auto' }}>{txt(b)}</div>)}
              {nBar && s.rt && <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', pointerEvents: 'auto', gridColumn: '1 / -1' }}>{rtPause}{rtSpeed}</div>}
            </div>
            <div style={{ display: 'grid', gap: 8, justifyItems: 'center', pointerEvents: 'auto' }}>{!(phB && s.rt) && rtOrEnd}{fireBtn(ph ? 84 : 104)}</div>
            <div style={{ display: phB ? 'grid' : 'flex', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, alignItems: 'flex-end', minWidth: 0, ...(!phB && short ? { overflowX: 'auto', width: `calc((${vw(100)} - 160px) / 2)`, flexShrink: 0, pointerEvents: 'auto', paddingBottom: 2 } : {}) }}>
              {cornerActs && itemsR.map((b, i) => <div key={i} style={{ minWidth: 0, flexShrink: short && !phB ? 0 : undefined, pointerEvents: 'auto' }}>{txt(b)}</div>)}
              {nBar && s.rt && <div style={{ display: 'flex', gap: 6, pointerEvents: 'auto', gridColumn: '1 / -1' }}>{rtInv}{rtOrd}</div>}
            </div>
          </div>
        )}</>}
      </div>
      {pb && s.status === 'playing' && !brief && phoneBar()}
      {fan && (<>
        <div style={{ position: 'absolute', left: 8, bottom: 8, width: 0, height: 0, pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', left: 0, bottom: 0 }}>
            {cornerActs && <button disabled={bigL.off} title={bigL.title} onClick={bigL.click} style={{ ...nb(bigL.on, bigL.off), position: 'absolute', left: FC - 52, bottom: FC - 52, width: 104, height: 104, borderRadius: '50%', pointerEvents: 'auto' }}><span style={{ fontSize: 30, lineHeight: 1 }}>{bigL.icon}</span><span style={{ fontWeight: 800 }}>{bigL.label}</span></button>}
            {cornerActs && itemsL.map((i, k) => fanBtn(i, k, itemsL.length, 'left', itemsL.length > 5 ? 46 : 52))}
          </div>
        </div>
        <div style={{ position: 'absolute', right: 8, bottom: 8, width: 0, height: 0, pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', right: 0, bottom: 0 }}>
            {fireBtn(104, { position: 'absolute', right: FC - 52, bottom: FC - 52 })}
            {cornerActs && itemsR.map((i, k) => fanBtn(i, k, itemsR.length, 'right', itemsR.length > 5 ? 46 : 52))}
          </div>
        </div>
      </>)}
      </div>
      {view.current?.hover && s.status === 'playing' && s.turn === 'human' && (s.rt || !s.busy) && (
        <div style={{ position: 'fixed', left: Math.max(4, Math.min(view.current.hover.sx + 16, window.innerWidth - 300)), top: view.current.hover.sy + 18, ...nbBase, borderRadius: 10, boxShadow: OUTS, padding: '4px 10px', fontSize: 12, fontWeight: 700, pointerEvents: 'none', whiteSpace: 'pre', zIndex: 5 }}>{view.current.hover.text}</div>
      )}
      {s.status !== 'playing' && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: '#0b0f18cc' }}>
          <div style={{ textAlign: 'center', ...glass, zoom: z, borderRadius: 22, padding: '24px 32px', maxWidth: 'calc(100vw - 32px)' }}>
            <h1 style={{ margin: 0 }}>{s.status === 'won' ? (s.objective === 'clear' && !s.scn ? 'Зачистку завершено' : 'Місію виконано') : 'Місію провалено'}</h1>
            <p>Ходів: {s.turnNo} · вижило: {living(s, 'human').length}/{s.units.filter(u => u.team === 'human').length}</p>
            <table style={{ margin: '0 auto 12px', fontSize: 12, borderCollapse: 'collapse', textAlign: 'right' }}><thead><tr style={{ opacity: 0.7 }}><th style={{ textAlign: 'left', paddingRight: 8 }}>Боєць</th><th style={{ padding: '0 6px' }}>Влуч.</th><th style={{ padding: '0 6px' }}>Шкода</th><th style={{ padding: '0 6px' }}>Вбив</th></tr></thead>
              <tbody>{s.units.filter(u => u.team === 'human').map(u => { const [sh, ht, dm] = u.st ?? [0, 0, 0]; return <tr key={u.id} style={{ opacity: u.hp > 0 ? 1 : 0.55 }}><td style={{ textAlign: 'left', paddingRight: 8 }}>{u.hp > 0 ? '' : '✝ '}{u.name}</td><td style={{ padding: '0 6px' }}>{sh ? `${Math.round(ht / sh * 100)}% (${ht}/${sh})` : '—'}</td><td style={{ padding: '0 6px' }}>{dm}</td><td style={{ padding: '0 6px' }}>{u.kills}</td></tr>; })}</tbody></table>
            {s.status === 'lost' && <button style={{ ...cta(), marginRight: 8 }} onClick={() => onExit(s, true)}>Повторити місію</button>}
            {!s.huge && <button style={btn()} onClick={() => { recFrame(rec.current, s); setReplay(true); if (view.current) view.current.halt = true; }}>▶ Повтор бою</button>}
            {replay && <Replay s={s} rec={rec.current} onClose={() => { setReplay(false); if (view.current) view.current.halt = false; }} />}
            <button style={s.status === 'won' ? cta() : btn()} onClick={leave}>{daily ? 'До меню (рекорд збережено)' : s.status === 'won' ? 'До табору' : 'До табору (без нагороди)'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
