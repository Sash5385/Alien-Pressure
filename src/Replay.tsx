import { useEffect, useRef, useState } from 'react';
import type { GameState } from './game/types';
import { btn } from './ui';

/** Запис бою для повтору: кадри позицій (раз на 0,5 с, лише коли щось змінилось) і постріли. */
export interface Rec { frames: Int16Array[]; shots: [number, number, number, number, number, number][] } // shot: кадр, x1, y1, x2, y2, влучив
export const newRec = (): Rec => ({ frames: [], shots: [] });
const MAXF = 1200;
/** Кадр: на кожного бійця/прибульця 4 числа — id, x, y, живий (1 боєць, 2 прибулець, 0 мертвий). */
export function recFrame(r: Rec, s: GameState) {
  if (r.frames.length >= MAXF) return;
  const f = new Int16Array(s.units.length * 4);
  s.units.forEach((u, i) => { f[i * 4] = u.id; f[i * 4 + 1] = u.x; f[i * 4 + 2] = u.y; f[i * 4 + 3] = u.hp > 0 ? (u.team === 'human' ? 1 : 2) : 0; });
  const p = r.frames[r.frames.length - 1];
  if (p && p.length === f.length && p.every((v, i) => v === f[i])) return;
  r.frames.push(f);
}

/** Повтор: вигляд згори на 2D-карті, бійці сині, прибульці червоні, лінії — постріли. */
export function Replay({ s, rec, onClose }: { s: GameState; rec: Rec; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), bg = useRef<HTMLCanvasElement | null>(null);
  const [i, setI] = useState(0), [play, setPlay] = useState(true), [sp, setSp] = useState(1);
  const n = s.size, px = Math.max(3, Math.min(10, Math.floor(Math.min(innerWidth - 40, innerHeight - 160) / n)));
  useEffect(() => { // фон один раз
    const c = document.createElement('canvas'); c.width = c.height = n * px; const g = c.getContext('2d')!;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const l = s.look[y][x], cv = s.cover[y][x];
      g.fillStyle = s.terrain[y][x] === 'water' ? '#2a5a8a' : cv === 'none' ? `rgb(${46 + s.height[y][x] * 12},${78 + s.height[y][x] * 12},40)` : l === 'tree' ? '#1d4a20' : l === 'wall' || l === 'window' || l === 'house' ? '#b8a27a' : '#6a6a5a';
      g.fillRect(x * px, y * px, px, px);
    }
    bg.current = c;
  }, [s, n, px]);
  useEffect(() => {
    if (!play) return;
    const t = setInterval(() => setI(v => { if (v + 1 >= rec.frames.length) { setPlay(false); return v; } return v + 1; }), 160 / sp);
    return () => clearInterval(t);
  }, [play, sp, rec.frames.length]);
  useEffect(() => {
    const c = ref.current, f = rec.frames[i]; if (!c || !f || !bg.current) return;
    const g = c.getContext('2d')!; g.drawImage(bg.current, 0, 0);
    for (const sh of rec.shots) if (sh[0] <= i && sh[0] > i - 3) { g.strokeStyle = sh[5] ? 'rgba(255,230,120,.95)' : 'rgba(255,255,255,.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo((sh[1] + 0.5) * px, (sh[2] + 0.5) * px); g.lineTo((sh[3] + 0.5) * px, (sh[4] + 0.5) * px); g.stroke(); }
    for (let k = 0; k < f.length; k += 4) {
      const x = (f[k + 1] + 0.5) * px, y = (f[k + 2] + 0.5) * px, st = f[k + 3];
      g.fillStyle = st === 1 ? '#4fc3ff' : st === 2 ? '#ff5a5a' : 'rgba(40,40,40,.6)';
      g.beginPath(); g.arc(x, y, st ? px * 0.6 + 1 : px * 0.4, 0, Math.PI * 2); g.fill();
      if (st) { g.strokeStyle = '#0b1220'; g.lineWidth = 1; g.stroke(); }
    }
  }, [i, rec, px]);
  const b = { ...btn(false), padding: '6px 12px', fontSize: 13 };
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(8,14,28,.94)', display: 'grid', placeItems: 'center', padding: 10 }}>
      <div style={{ display: 'grid', gap: 8, justifyItems: 'center', maxWidth: '100%' }}>
        <b style={{ color: '#fff' }}>Повтор бою · {rec.frames.length ? i + 1 : 0}/{rec.frames.length}</b>
        {rec.frames.length ? <canvas ref={ref} width={n * px} height={n * px} style={{ maxWidth: 'calc(100vw - 20px)', borderRadius: 8 }} /> : <span style={{ color: '#ccd' }}>Немає запису (бій продовжено зі збереження).</span>}
        <input type="range" min={0} max={Math.max(0, rec.frames.length - 1)} value={i} onChange={e => { setPlay(false); setI(Number(e.target.value)); }} style={{ width: 'min(420px, calc(100vw - 40px))' }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button style={b} onClick={() => { if (i + 1 >= rec.frames.length) setI(0); setPlay(!play); }}>{play ? '⏸ Пауза' : '▶ Грати'}</button>
          <button style={b} onClick={() => setSp(sp === 1 ? 2 : sp === 2 ? 4 : 1)}>×{sp}</button>
          <button style={b} onClick={onClose}>✕ Закрити</button>
        </div>
        <span style={{ color: '#aab', fontSize: 12 }}>сині — бійці, червоні — прибульці, лінії — постріли</span>
      </div>
    </div>
  );
}
