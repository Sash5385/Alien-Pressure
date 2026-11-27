import { useEffect, useRef, useState } from 'react';

/** На телефоні підказок `title` не видно: довге натискання на елемент показує його підказку бульбашкою. */
export function TouchTips() {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const shown = useRef(false);
  useEffect(() => {
    let t = 0, hide = 0, sx = 0, sy = 0, swallow = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      const el = (e.target as HTMLElement | null)?.closest?.('[title]') as HTMLElement | null;
      if (!el || !el.title) return;
      sx = e.clientX; sy = e.clientY; window.clearTimeout(t);
      t = window.setTimeout(() => { shown.current = true; setTip({ x: sx, y: sy, text: el.title }); navigator.vibrate?.(15); }, 420);
    };
    const move = (e: PointerEvent) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) window.clearTimeout(t); };
    const up = () => { window.clearTimeout(t); if (shown.current) { shown.current = false; swallow = true; window.setTimeout(() => { swallow = false; }, 350); window.clearTimeout(hide); hide = window.setTimeout(() => setTip(null), 2600); } };
    const click = (e: Event) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }; // після підказки клік не спрацьовує
    const menu = (e: Event) => { if (shown.current || (e.target as HTMLElement | null)?.closest?.('[title]')) e.preventDefault(); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
    document.addEventListener('click', click, true); document.addEventListener('contextmenu', menu, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true); document.removeEventListener('click', click, true); document.removeEventListener('contextmenu', menu, true); };
  }, []);
  if (!tip) return null;
  const w = Math.min(280, window.innerWidth - 24), left = Math.max(12, Math.min(window.innerWidth - w - 12, tip.x - w / 2)), below = tip.y < 140;
  return (
    <div role="tooltip" style={{ position: 'fixed', left, top: below ? tip.y + 28 : undefined, bottom: below ? undefined : window.innerHeight - tip.y + 28, width: w, zIndex: 100, background: '#fff', color: '#16213a', border: '3px solid #16213a', borderRadius: 12, boxShadow: '0 4px 0 #16213a', padding: '8px 10px', fontSize: 14, fontWeight: 600, lineHeight: 1.35, fontFamily: "'Onest',system-ui,sans-serif", pointerEvents: 'none' }}>
      {tip.text}
    </div>
  );
}
