import { useState, type CSSProperties } from 'react';

/** Комикс: белые карточки с толстым тёмным контуром и сплошной тенью на ярком небе. */
export const INK = '#16213a';
export const NM = {
  bg: '#2f8fff', pn: '#ffffff', solid: '#fff4c9',
  fg: INK, dim: '#4a5a7a', accent: '#e8590c', onAccent: INK, line: INK,
  out: `0 7px 0 ${INK}`, outS: `0 4px 0 ${INK}`, inn: 'inset 0 3px 0 rgba(22,33,58,.25)',
};

/** Карточка в стиле комикса. */
export const glass: CSSProperties = { background: NM.pn, border: `4px solid ${INK}`, boxShadow: NM.out, color: INK };

/** Кнопка: белая с толстым контуром; primary = выбрано (жёлтая). */
export const btn = (primary = false, off = false): CSSProperties => ({
  padding: '9px 16px', border: `4px solid ${INK}`, borderRadius: 12, color: INK, fontWeight: 800, background: primary ? '#ffe14d' : '#fff',
  boxShadow: `0 4px 0 ${INK}`, opacity: off ? 0.45 : 1, font: 'inherit', cursor: off ? 'default' : 'pointer', letterSpacing: '.02em',
});

/** Главное действие: яркая жёлто-оранжевая кнопка. */
export const cta = (off = false): CSSProperties => ({
  padding: '12px 22px', border: `5px solid ${INK}`, borderRadius: 16, color: INK, fontWeight: 900, font: 'inherit', fontSize: 16, letterSpacing: '.04em', textTransform: 'uppercase',
  background: 'linear-gradient(180deg,#ffe14d,#ffae1f)', boxShadow: `0 6px 0 ${INK}`, opacity: off ? 0.45 : 1, cursor: off ? 'default' : 'pointer',
});

/** Заголовок: толстые буквы с контуром, как на первой странице. */
export const comicH: CSSProperties = {
  fontFamily: "'Rubik Mono One','Onest',sans-serif", textTransform: 'uppercase', color: '#ffe14d', WebkitTextStroke: `9px ${INK}`, paintOrder: 'stroke fill',
  textShadow: `0 4px 0 ${INK}`, margin: 0, letterSpacing: '.02em', lineHeight: 1.05,
};

export const VERSION = `v${__APP_VERSION__}`;
export const BUILD = __BUILD__;

/** Розмір інтерфейсу: пять ступеней, выбор общий для лагеря, меню и боя. */
export const UI_SCALES = [0.8, 0.9, 1, 1.15, 1.3];
export const UI_NAMES = ['XS', 'S', 'M', 'L', 'XL'];
const UI_KEY = 'alien-pressure:ui';
export const loadUi = (): number => { try { const raw = localStorage.getItem(UI_KEY); const v = Number(raw); return raw !== null && v >= 0 && v < UI_SCALES.length ? v : 2; } catch { return 2; } };
export const saveUi = (i: number) => { try { localStorage.setItem(UI_KEY, String(i)); } catch { /* ignore */ } };
export const useUiSize = (): [number, (i: number) => void] => {
  const [i, set] = useState(loadUi);
  return [i, (n: number) => { set(n); saveUi(n); }];
};

/** Тема інтерфейсу: «Комікс» (світла, з контуром) або «Неон-ніч» (чорний неоморфізм: скруглені, м’які тіні, градієнти).
 *  Компоненти мають вбудовані стилі, тому темна тема — шар CSS поверх них (атрибутні селектори + !important). */
export type Theme = 'comic' | 'neo';
const THEME_KEY = 'alien-pressure:theme';
export const loadTheme = (): Theme => { try { return localStorage.getItem(THEME_KEY) === 'neo' ? 'neo' : 'comic'; } catch { return 'comic'; } };
const W = ['[style*="background: rgb(255, 255, 255)"]', '[style*="background: rgb(255, 244, 201)"]', '[style*="background: rgba(255, 255, 255"]', '[style*="background: rgb(245, 247, 251)"]', '[style*="background: rgb(232, 238, 248)"]', '[style*="background: rgb(227, 232, 240)"]'];
const ON = ['[style*="background: rgb(255, 225, 77)"]', '[style*="rgb(255, 225, 77), rgb(255, 174, 31)"]'];
const sc = (sel: string | string[]) => (typeof sel === 'string' ? [sel] : sel).map(s => `html[data-theme=neo] ${s}`).join(',');
const notOn = ON.map(s => `:not(${s})`).join('');
const NEO_CSS = `
html[data-theme=neo] body{background:#121418}
${sc(['[style*="background: rgb(47, 143, 255)"]', '[style*="background: linear-gradient(rgb(124, 196, 255)"]'])}{background:radial-gradient(120% 90% at 30% 0%,#2a2f3a 0%,#15171c 55%,#0d0e11 100%)!important}
${sc(W)}{background:linear-gradient(145deg,#2a2e35,#1a1c21)!important;color:#e7eaf0!important;border-color:rgba(255,255,255,.06)!important;box-shadow:6px 6px 14px rgba(0,0,0,.6),-4px -4px 10px rgba(255,255,255,.045),inset 0 1px 0 rgba(255,255,255,.06)!important}
${sc(W.map(s => s + ':not([style*="50%"])'))}{border-radius:16px!important}
${sc(ON)}{background:linear-gradient(145deg,#ffb54a,#ff6b3d)!important;color:#1b1206!important;border-color:transparent!important;box-shadow:0 0 14px rgba(255,140,60,.45),inset 0 1px 0 rgba(255,255,255,.35),4px 4px 10px rgba(0,0,0,.55)!important}
${sc('[style*="color: rgb(22, 33, 58)"]' + notOn)}{color:#e7eaf0!important}
${sc('[style*="color: rgb(74, 90, 122)"]')}{color:#9aa5b8!important}
${sc('[style*="solid rgb(22, 33, 58)"]')}{border-color:rgba(255,255,255,.07)!important}
${sc('[style*="0px 3px 0px rgb(22, 33, 58)"]' + notOn)}{box-shadow:4px 4px 10px rgba(0,0,0,.55),-3px -3px 8px rgba(255,255,255,.04)!important}
html[data-theme=neo] .tt{background:radial-gradient(120% 80% at 50% 0%,#2a2f3a,#0d0e11)!important}
html[data-theme=neo] .tt svg:not(.burst),html[data-theme=neo] .tt canvas{filter:brightness(.35) saturate(.6)}
html[data-theme=neo] .tt .burst{opacity:.18}
html[data-theme=neo] .tt .btn{background:linear-gradient(145deg,#2c3038,#191b20)!important;color:#e7eaf0!important;border-color:rgba(255,255,255,.07)!important;border-radius:20px!important;box-shadow:7px 7px 16px rgba(0,0,0,.65),-5px -5px 12px rgba(255,255,255,.045),inset 0 1px 0 rgba(255,255,255,.07)!important}
html[data-theme=neo] .tt .d1{color:#7be08a!important}html[data-theme=neo] .tt .d2,html[data-theme=neo] .tt .go{color:#ffb54a!important}html[data-theme=neo] .tt .d3{color:#ff6b7d!important}html[data-theme=neo] .tt .d4{color:#b48cff!important}html[data-theme=neo] .tt .sb{color:#6cc8ff!important}
html[data-theme=neo] .tt .btn small{color:#9aa5b8!important}
html[data-theme=neo] .tt .lab,html[data-theme=neo] .tt .ver,html[data-theme=neo] .tt .sub,html[data-theme=neo] .tt .inst{background:linear-gradient(145deg,#2a2e35,#1a1c21)!important;color:#c9d1de!important;border-color:rgba(255,255,255,.07)!important;box-shadow:4px 4px 10px rgba(0,0,0,.55)!important}
html[data-theme=neo] button{transition:box-shadow .15s,transform .1s}
html[data-theme=neo] button:active{transform:translateY(1px);box-shadow:inset 3px 3px 8px rgba(0,0,0,.6),inset -2px -2px 6px rgba(255,255,255,.05)!important}
${sc('[style*="-webkit-text-stroke"]')}{-webkit-text-stroke-color:#0d0e11!important;text-shadow:0 0 18px rgba(255,170,60,.35),0 3px 0 #0d0e11!important}
`;
export const applyTheme = (t: Theme) => {
  document.documentElement.dataset.theme = t;
  if (!document.getElementById('ap-theme')) { const st = document.createElement('style'); st.id = 'ap-theme'; st.textContent = NEO_CSS; document.head.appendChild(st); }
};
export const saveTheme = (t: Theme) => { try { localStorage.setItem(THEME_KEY, t); } catch { /* */ } applyTheme(t); };
export const THEME_NAMES: Record<Theme, string> = { comic: 'Комікс', neo: 'Неон-ніч' };
