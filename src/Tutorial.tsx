import { useEffect, useRef, useState } from 'react';
import type { GameState } from './game/types';
import { INK } from './ui';

const KEY = 'ap_tut_done';
export const tutorialDone = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
export const resetTutorial = () => { try { localStorage.removeItem(KEY); } catch { /* */ } };
const finish = () => { try { localStorage.setItem(KEY, '1'); } catch { /* */ } };

type Step = { text: string; done?: (s: GameState, base: Base) => boolean };
interface Base { pos: string; ammo: number; turn: number; paused: boolean }
const humans = (s: GameState) => s.units.filter(u => u.team === 'human' && u.hp > 0);
const snap = (s: GameState): Base => ({ pos: humans(s).map(u => `${u.x},${u.y}`).join(';'), ammo: humans(s).reduce((a, u) => a + u.ammo + u.mags * 100, 0), turn: s.turnNo, paused: !!s.rt?.paused });

/** Навчання в першій місії: покрокові підказки, кожна закривається сама, щойно гравець зробив дію. */
export function Tutorial({ s, narrow, force, top, sandbox, bar }: { s: GameState; narrow: boolean; force?: boolean; top?: number; sandbox?: boolean; bar?: boolean }) {
  const [on, setOn] = useState(() => !!force || (!tutorialDone() && !sandbox && s.missionNo <= 1)); // у пісочниці — лише на вимогу (⚙)
  const [i, setI] = useState(0);
  const base = useRef<Base>(snap(s));
  const rt = !!s.rt;
  const steps: Step[] = [
    { text: rt ? 'Бій на паузі — роздивись карту. Тапни свого бійця (або його картку вгорі), щоб вибрати.' + (bar ? ' Його дії — на панелі внизу, рідкісні — під «Ще».' : ' Тапни вибраного бійця ще раз — поруч з’являться його дії (і сховаються так само).') : 'Тапни свого бійця (або його картку вгорі), щоб вибрати. Тапни вибраного бійця ще раз — поруч з’являться його дії (і сховаються так само).', done: x => (x.selectedId != null && (bar || x.radialOff === false)) || x.units.some(u => u.team === 'human' && !!u.dest) }, // підказка тримається, поки гравець не відкриє коло дій або не віддасть наказ
    { text: 'Тапни клітинку, куди йти: щит біля клітинки — укриття, за ним влучити у бійця значно важче.' + (rt ? ' Наказ на паузі виконається, щойно натиснеш ▶.' : ''), done: (x, b) => snap(x).pos !== b.pos || x.units.some(u => u.team === 'human' && !!u.dest) },
    ...(rt ? [{ text: 'Натисни ▶, щоб бій пішов. II знову ставить паузу — у паузі можна спокійно віддати накази всім бійцям.', done: (x: GameState, b: Base) => !!x.rt?.paused !== b.paused }] : []),
    { text: 'Прибульці попереду ще не помітили загін. Підійди ближче, тапни ворога (червоне кільце) і натисни ВОГОНЬ: відсоток на кнопці — шанс влучити. Постріл розбудить решту.', done: x => !!x.tutFired },
    { text: 'Засідка 👁: боєць сам вистрілить у ворога, що рухається в полі зору. Під вогнем бійці самі лягають.' },
    ...(rt ? [] : [{ text: 'Коли всі походили, тисни «Кінець ходу» — далі ходять пришельці.', done: (x: GameState, b: Base) => x.turnNo > b.turn }]),
    { text: 'Готово! Решту дій знайдеш у меню 🎒 (інвентар) і 📣 (накази). Навчання можна повторити в ⚙. Удачі!' },
  ];
  const iRef = useRef(i); iRef.current = i;
  const stepsRef = useRef(steps); stepsRef.current = steps;
  const next = () => { base.current = snap(s); if (iRef.current + 1 >= stepsRef.current.length) { finish(); setOn(false); } else setI(iRef.current + 1); };
  const skip = () => { finish(); setOn(false); };
  useEffect(() => { // перевірка кроку: один таймер на весь час навчання (стан гри змінюється без перерендеру цього компонента)
    if (!on) return;
    const t = setInterval(() => {
      if (s.status !== 'playing') { finish(); setOn(false); return; } // місія скінчилась — навчання зараховано
      if (s.rt && !s.rt.auto && (s.tutFired || s.units.some(u => u.team === 'alien' && u.hp > 0 && (u.alert || !u.dormant)))) s.rt.auto = true; // вороги прокинулись — бійці знову відстрілюються самі
      const d = stepsRef.current[iRef.current]?.done; if (d && d(s, base.current)) next();
    }, 300);
    return () => clearInterval(t);
  }, [on]);
  useEffect(() => { // під час навчання бійці не стріляють самі: перший постріл — за гравцем
    if (!s.rt) return;
    s.rt.auto = !on;
    return () => { if (s.rt) s.rt.auto = true; };
  }, [on]);
  if (!on) return null;
  const last = i === steps.length - 1;
  return (
    <div role="dialog" aria-label="Навчання" style={{ position: 'fixed', left: narrow ? 8 : '50%', top: top ?? 86, transform: narrow ? undefined : 'translateX(-50%)', zIndex: 30, width: narrow ? 'calc(100vw - 70px)' : 440, boxSizing: 'border-box', background: '#fff', color: INK, border: `4px solid ${INK}`, borderRadius: 14, boxShadow: `0 5px 0 ${INK}`, padding: narrow ? '6px 9px' : '10px 12px', display: 'grid', gap: narrow ? 4 : 8, fontFamily: "'Onest',system-ui,sans-serif", pointerEvents: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: '#4a5a7a' }}>
        <span>Навчання · {i + 1}/{steps.length}</span>
        {!last && <button onClick={skip} style={{ border: 0, background: 'none', color: '#4a5a7a', font: 'inherit', cursor: 'pointer', padding: '8px 4px', margin: '-8px -4px', textDecoration: 'underline' }}>Пропустити</button>}
      </div>
      <div style={{ fontSize: narrow ? 12 : 14, fontWeight: 600, lineHeight: 1.3 }}>{steps[i].text}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
        <button onClick={next} style={{ border: `3px solid ${INK}`, borderRadius: 10, background: '#ffe14d', color: INK, fontWeight: 800, padding: narrow ? '4px 8px' : '7px 10px', font: 'inherit', cursor: 'pointer', boxShadow: `0 3px 0 ${INK}` }}>{last ? 'Зрозуміло' : steps[i].done ? 'Далі (або зроби дію)' : 'Далі'}</button>
      </div>
    </div>
  );
}
