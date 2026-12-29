import { useEffect, useRef } from 'react';
import type { GameView } from './render/GameView';
import type { GameState, Unit } from './game/types';
import { isVisible } from './game/combat';

export interface RadialItem { key: string; icon: string; label: string; sub?: string; on?: boolean; off?: boolean; title?: string; click: () => void }

/**
 * Інтерфейс прямо на карті: смужки HP над юнітами, коло дій навколо вибраного бійця, бульбашка «ВОГОНЬ» над ціллю.
 * Положення елементів оновлюються щокадру напряму в DOM (без перерендеру React) за атрибутами data-track.
 */
export function MapUI({ view, s, items, stances, stanceNow, target, zoom, narrow, showRadial, ink = '#16213a', accent = '#ffe14d' }: {
  view: GameView | null; s: GameState; items: RadialItem[];
  stances: { key: 'stand' | 'kneel' | 'prone'; icon: string; label: string; on: boolean; off: boolean; click: () => void }[]; stanceNow: string;
  target: { u: Unit; chance: number | null; peek: boolean; can: boolean; auto: boolean; parts: [string, number][] | null; fire: () => void } | null;
  zoom: number; narrow: boolean; showRadial: boolean; ink?: string; accent?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = root.current; if (!el || !view) return;
      const W = window.innerWidth, H = window.innerHeight;
      el.querySelectorAll<HTMLElement>('[data-track]').forEach(n => {
        const id = Number(n.dataset.track), h = Number(n.dataset.h ?? 1.7), p = view.screenOfUnit(id, h);
        if (!p || !p.ok) { n.style.display = 'none'; return; }
        n.style.display = '';
        const m = Number(n.dataset.margin ?? 0);
        const x = m ? Math.max(m, Math.min(W - m, p.x)) : p.x, y = m ? Math.max(m, Math.min(H - m - 120, p.y)) : p.y;
        n.style.transform = `translate(${x}px, ${y}px)`;
      });
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [view]);

  const sel = s.units.find(u => u.id === s.selectedId && u.hp > 0 && u.team === 'human');
  const B = narrow ? 48 : 46, R = items.length > 6 ? (narrow ? 92 : 84) : (narrow ? 76 : 70);
  const btn = (on?: boolean, off?: boolean): React.CSSProperties => ({ width: B, height: B, borderRadius: '50%', border: `3px solid ${ink}`, background: on ? accent : '#fff', color: ink, boxShadow: `0 3px 0 ${ink}`, opacity: off ? 0.4 : 1, display: 'grid', placeItems: 'center', padding: 0, font: 'inherit', cursor: off ? 'default' : 'pointer', pointerEvents: 'auto', position: 'absolute' });
  const tagUnits = s.units.filter(u => u.hp > 0 && (u.team === 'human' || (view && u.team === 'alien' && !u.dormant && isVisible(s, u))));

  return (
    <div ref={root} style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 3, overflow: 'hidden' }}>
      {/* смужки HP і набої над юнітами */}
      {tagUnits.map(u => {
        const pct = Math.max(0, u.hp) / u.maxHp, human = u.team === 'human', isSel = u.id === s.selectedId;
        return (
          <div key={u.id} data-track={u.id} data-team={u.team} data-h={human ? 1.35 : 1.55} style={{ position: 'absolute', left: 0, top: 0, willChange: 'transform' }}>
            <div style={{ transform: `translate(-50%, -100%) scale(${zoom})`, transformOrigin: '50% 100%', display: 'grid', gap: 1, justifyItems: 'center', opacity: isSel || !human ? 1 : 0.9 }}>
              <div style={{ width: human ? 40 : 36, height: 6, borderRadius: 3, background: '#0006', border: `1.5px solid ${ink}`, overflow: 'hidden' }}>
                <div style={{ width: `${pct * 100}%`, height: '100%', transition: 'width .35s ease-out', background: pct < 0.35 ? '#e8590c' : human ? '#4cd964' : '#e8403c' }} />
              </div>
              {human && <div style={{ fontSize: 10, fontWeight: 800, color: '#fff', textShadow: `0 1px 2px ${ink}, 0 0 3px ${ink}`, whiteSpace: 'nowrap' }}>
                {u.name.length <= 9 ? u.name : u.name.slice(0, 8) + '…'}{(u.cd ?? 0) > 0 ? ` ⏳${(u.cd ?? 0).toFixed(0)}` : ''}{u.overwatch ? ' ◉' : ''}{u.bleeding ? ' 🩸' : ''}{u.down ? ' ⬇' : ''}{u.suppressed ? ' 😵' : ''}{u.courage ? ' 🔥' : ''}
              </div>}
              {human && isSel && <div style={{ fontSize: 10, fontWeight: 800, color: accent, textShadow: `0 1px 2px ${ink}, 0 0 3px ${ink}` }}>▮{u.ammo}/{u.maxAmmo}</div>}
            </div>
          </div>
        );
      })}

      {/* коло дій навколо вибраного бійця */}
      {showRadial && sel && !sel.down && (
        <div data-track={sel.id} data-h={0.9} data-margin={R + B / 2 + 54} style={{ position: 'absolute', left: 0, top: 0, willChange: 'transform' }}>
          <div style={{ transform: `scale(${zoom})`, position: 'absolute', left: 0, top: 0 }} data-testid="radial">
            {items.map((it, i) => {
              const a = (-90 + (360 / items.length) * i) * Math.PI / 180;
              return (
                <button key={it.key} title={it.title} disabled={it.off} onClick={it.click}
                  style={{ ...btn(it.on, it.off), left: Math.cos(a) * R - B / 2, top: Math.sin(a) * R - B / 2, flexDirection: 'column', gap: 0 }}>
                  <span style={{ fontSize: 18, lineHeight: 1 }}>{it.icon}</span>
                  <span style={{ fontSize: 9, fontWeight: 800, lineHeight: 1, marginTop: 1 }}>{it.label}</span>
                  {it.sub ? <b style={{ position: 'absolute', top: -5, right: -5, minWidth: 17, height: 17, borderRadius: 9, background: accent, border: `2px solid ${ink}`, fontSize: 9, display: 'grid', placeItems: 'center', padding: '0 2px' }}>{it.sub}</b> : null}
                </button>
              );
            })}
            {/* стійки — під колом (не на самому бійці: повторний тап по бійцю має ховати коло, а не міняти стійку) */}
            <div style={{ position: 'absolute', left: -(stances.length * 44 - 4) / 2, top: R + B / 2 + 8, display: 'flex', gap: 4, pointerEvents: 'auto' }}>
              {stances.map(st => (
                <button key={st.key} title={st.label} disabled={st.off} onClick={st.click}
                  style={{ width: 40, height: 40, borderRadius: '50%', border: `2.5px solid ${ink}`, background: st.on || stanceNow === st.key ? accent : '#fff', color: ink, fontSize: 18, padding: 0, opacity: st.off && stanceNow !== st.key ? 0.4 : 1, cursor: 'pointer' }}>{st.icon}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* бульбашка над ціллю */}
      {target && (
        <div data-track={target.u.id} data-h={2.15} data-margin={90} style={{ position: 'absolute', left: 0, top: 0, willChange: 'transform' }}>
          <div style={{ transform: `translate(-50%, -100%) scale(${zoom})`, transformOrigin: '50% 100%', display: 'grid', gap: 3, justifyItems: 'center', pointerEvents: 'none' }}>
            <div style={{ background: '#fff', border: `3px solid ${ink}`, borderRadius: 10, padding: '2px 8px', fontSize: 11, fontWeight: 800, color: ink, boxShadow: `0 2px 0 ${ink}`, whiteSpace: 'nowrap' }}>
              {target.u.name} · HP {target.u.hp}/{target.u.maxHp}
            </div>
            <button disabled={!target.can} onClick={target.fire} data-testid="target-fire"
              style={{ pointerEvents: 'auto', minWidth: 96, height: 44, borderRadius: 22, border: `3px solid ${ink}`, background: target.can ? 'linear-gradient(180deg,#ff7a4a,#e8410c)' : '#cfd6e4', color: target.can ? '#fff' : '#4a5a7a', fontWeight: 900, fontSize: 15, textShadow: target.can ? `0 2px 0 ${ink}` : 'none', boxShadow: `0 4px 0 ${ink}`, font: 'inherit', cursor: target.can ? 'pointer' : 'default', padding: '0 14px' }}>
              🎯 {target.chance !== null ? `${target.peek ? 'виглянути ' : ''}${target.chance}%` : 'нема лінії'}
            </button>
            {target.parts && target.can && (
              <div style={{ background: '#ffffffee', border: `2px solid ${ink}`, borderRadius: 8, padding: '2px 6px', fontSize: 9.5, fontWeight: 700, color: ink, maxWidth: 190, textAlign: 'center', lineHeight: 1.25 }}>
                {target.parts.map(([l, v], i) => <span key={l} style={{ whiteSpace: 'nowrap' }}>{i ? ' · ' : ''}{l.toLowerCase()} <b style={{ color: i === 0 ? ink : v > 0 ? '#1f8a3a' : '#c0392b' }}>{i === 0 ? v : (v > 0 ? '+' : '−') + Math.abs(v)}</b></span>)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
