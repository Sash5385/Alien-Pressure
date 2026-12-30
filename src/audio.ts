/** Синтезированные звуки (WebAudio) — без файлов. Контекст создаётся лениво, после первого клика. */
import { sndProfile } from './game/catalog';
export type Sfx =
  | 'alert' | 'throw' | 'pin' | 'grenade' | 'shot' | 'alienShot' | 'hit' | 'miss' | 'psi' | 'death' | 'courage'
  | 'reload' | 'click' | 'select' | 'step' | 'dig' | 'heal' | 'bandage' | 'stance' | 'stanceProne' | 'roll' | 'emerge' | 'mine' | 'charge'
  | 'kick' | 'radio' | 'launcher' | 'mortar' | 'overwatch' | 'fire' | 'collapse' | 'splash' | 'crumble' | 'wound' | 'turnPlayer' | 'turnEnemy' | 'win' | 'lose' | 'ring' | 'thunder' | 'carBoom' | 'carAlarm' | 'glass' | 'sink' | 'cityFar' | 'creep';

export interface SfxOpts { vol?: number; pitch?: number; variant?: string; pan?: number; slow?: number }

const KEY = 'alien-pressure:mute';
let ctx: AudioContext | null = null;
let bus: AudioNode | null = null;
let wet: GainNode | null = null;
let masterG: GainNode | null = null;
const VKEY = 'ap_vol';
const loadVol = (): { sfx: number; music: number } => { try { const v = JSON.parse(localStorage.getItem(VKEY) ?? ''); return { sfx: Math.min(1, Math.max(0, Number(v.sfx ?? 1))), music: Math.min(1, Math.max(0, Number(v.music ?? 1))) }; } catch { return { sfx: 1, music: 1 }; } };
let vols = loadVol();
export const getVolumes = () => ({ ...vols });
/** Гучність ефектів (разом із фоном погоди) та музики, 0..1; зберігається в браузері. */
export function setVolumes(v: Partial<{ sfx: number; music: number }>) {
  vols = { ...vols, ...v };
  try { localStorage.setItem(VKEY, JSON.stringify(vols)); } catch { /* */ }
  if (masterG && ctx) masterG.gain.setTargetAtTime(0.9 * vols.sfx, ctx.currentTime, 0.05);
}
/** Насколько гулкое место: 0 — открытое поле, 1 — каменный город. */
export function setReverb(amount: number) { if (wet) wet.gain.setTargetAtTime(0.05 + 0.4 * Math.max(0, Math.min(1, amount)), ctx!.currentTime, 0.6); }
let V = 1; // громкость текущего звука
let P = 1; // высота (множитель частот)
let muted = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();

export const isMuted = () => muted;
let amb: { src: AudioBufferSourceNode; gain: GainNode; base: number; osc: OscillatorNode[] } | null = null;

/** Фоновый звук локации и погоды: дождь, ветер в лесу, вода у реки, гул руин. */
export function setAmbient(kind: 'rain' | 'wind' | 'water' | 'drone' | null) {
  if (kind === 'drone') kind = null; // постійний гул у руїнах прибрано
  if (amb) { try { amb.src.stop(); } catch { /* уже остановлен */ } amb.src.disconnect(); for (const o of amb.osc) o.stop(); amb = null; }
  if (roof) { try { roof.src.stop(); } catch { /* */ } roof.src.disconnect(); roof = null; }
  if (!kind) return;
  const c = ac();
  if (!c || !bus) return;
  const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = c.createBiquadFilter();
  const cfg = { rain: ['highpass', 1800, 0.018], wind: ['bandpass', 520, 0.06], water: ['lowpass', 700, 0.035], drone: ['lowpass', 200, 0.03] }[kind] as [BiquadFilterType, number, number];
  f.type = cfg[0]; f.frequency.value = cfg[1];
  const g = c.createGain(); g.gain.value = muted ? 0 : cfg[2];
  const lfo = c.createGain(), osc: OscillatorNode[] = []; // пориви вітру; хлюпіт, що набігає й відступає (до регулятора гучності, тож «без звуку» глушить усе)
  for (const [hz, a] of kind === 'wind' ? [[0.12, 0.5]] : kind === 'water' ? [[0.31, 0.32], [0.47, 0.24]] : []) { const o = c.createOscillator(), og = c.createGain(); o.frequency.value = hz; og.gain.value = a; o.connect(og).connect(lfo.gain); o.start(); osc.push(o); }
  src.connect(f).connect(lfo).connect(g).connect(bus);
  src.start();
  amb = { src, gain: g, base: cfg[2], osc };
  if (kind === 'rain') { // стукіт по дахах: нижчий шар, гучність задає roofRain()
    const s2 = c.createBufferSource(); s2.buffer = buf; s2.loop = true; s2.playbackRate.value = 0.7;
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 950; f2.Q.value = 1.4;
    const g2 = c.createGain(); g2.gain.value = 0;
    s2.connect(f2).connect(g2).connect(bus); s2.start(); roof = { src: s2, gain: g2 };
  }
}
let roof: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
/** Дощ по дахах: k 0..1 — наскільки близько камера до будинків. */
export function roofRain(k: number) { const c = ac(); if (roof && c) roof.gain.gain.setTargetAtTime(muted ? 0 : 0.05 * k, c.currentTime, 0.6); }

let musicWanted = false;
export function setMuted(m: boolean) {
  muted = m;
  if (m) { mus?.stop(); mus = null; } else if (musicWanted) startMusic(lastOpts);
  if (amb) amb.gain.gain.value = m ? 0 : amb.base;
  try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* ignore */ }
}

function ac(): AudioContext | null {
  if (!ctx) {
    try {
      ctx = new AudioContext();
      const comp = ctx.createDynamicsCompressor(); // много звуков сразу не клиппуют
      comp.threshold.value = -14; comp.ratio.value = 6;
      const master = ctx.createGain();
      master.gain.value = 0.9 * vols.sfx; masterG = master;
      comp.connect(master).connect(ctx.destination);
      // вход: сухой сигнал + реверберация (эхо в городе, в лесу короче)
      const inp = ctx.createGain(); inp.connect(comp);
      const conv = ctx.createConvolver(), len = Math.floor(ctx.sampleRate * 2.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = 0.12; inp.connect(conv); conv.connect(wet).connect(comp);
      bus = inp;
    } catch { return null; }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noise(c: AudioContext, t: number, dur: number, gain: number, type: BiquadFilterType, freq: number) {
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type; f.frequency.value = freq * P;
  const g = c.createGain();
  g.gain.setValueAtTime(Math.max(0.0002, gain * V), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus!);
  src.start(t);
}

function tone(c: AudioContext, t: number, dur: number, f0: number, f1: number, gain: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0 * P, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1 * P), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(Math.max(0.0002, gain * V), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Россыпь коротких щелчков/хрустов (огонь, обломки). */
function pops(c: AudioContext, t: number, n: number, span: number, gain: number, lo: number, hi: number) {
  for (let i = 0; i < n; i++) noise(c, t + Math.random() * span, 0.02 + Math.random() * 0.04, gain * (0.5 + Math.random() * 0.8), 'highpass', lo + Math.random() * (hi - lo));
}

/** Удар металу: кілька негармонійних обертонів, що гаснуть. */
function clang(c: AudioContext, t: number, f: number, gain: number, dur: number) { for (const [m, g] of [[1, 1], [2.76, 0.6], [5.4, 0.35], [8.9, 0.2]]) tone(c, t, dur / Math.sqrt(m), f * m, f * m * 0.985, gain * g); noise(c, t, 0.03, gain * 1.2, 'highpass', 1800); }
/** Скалки скла: високі короткі дзвіночки врозсип. */
function shards(c: AudioContext, t: number, n: number, span: number, gain: number) { for (let i = 0; i < n; i++) { const f = 2400 + Math.random() * 5200; tone(c, t + Math.random() ** 1.6 * span, 0.05 + Math.random() * 0.12, f, f * 0.97, gain * (0.3 + Math.random() * 0.7)); } }

/** Выстрел по профилю оружия: резкий щелчок, «бум» по калибру, хвост эха; глушитель глушит; пулемёт — с разбросом тона. */
function gun(c: AudioContext, t: number, variant: string) {
  const sp = sndProfile(variant), p = sp.p, jit = 0.93 + Math.random() * 0.14;
  const save = P; P = save * jit;
  if (sp.sup) { // глушитель: глухой хлопок и механика затвора
    noise(c, t, 0.05, 0.18 + 0.03 * p, 'bandpass', 900); tone(c, t, 0.07, 140 / Math.sqrt(p), 70, 0.22 + 0.04 * p); noise(c, t + 0.015, 0.09, 0.1, 'lowpass', 500); noise(c, t + 0.05, 0.03, 0.07, 'highpass', 3500);
  } else if (sp.cat === 'shotgun') { noise(c, t, 0.06, 0.6, 'highpass', 900); noise(c, t, 0.28, 0.5, 'lowpass', 1000); tone(c, t, 0.24, 120, 35, 0.6); noise(c, t + 0.04, 0.6, 0.14, 'lowpass', 400); }
  else if (sp.cat === 'launcher') { noise(c, t, 0.3, 0.7, 'lowpass', 500); tone(c, t, 0.28, 150, 55, 0.5); }
  else {
    const pistol = sp.cat === 'pistol', mg = sp.cat === 'mg', rifle = sp.cat === 'rifle';
    noise(c, t, pistol ? 0.035 : 0.05, 0.4 + 0.06 * p, 'highpass', pistol ? 1900 : mg ? 1300 : 1000 + 150 * (3 - Math.min(3, p)));
    noise(c, t, 0.06 + 0.025 * p, 0.28 + 0.05 * p, 'bandpass', pistol ? 2600 : 1700 - 120 * p);
    tone(c, t, 0.05 + 0.045 * p, 230 / Math.pow(p, 0.55), 36 + 14 / p, (pistol ? 0.3 : 0.4) + 0.07 * p);
    noise(c, t + 0.02, (pistol ? 0.12 : 0.22) + 0.22 * p * (rifle ? 1.4 : 1), 0.07 + 0.03 * p, 'lowpass', 520 - 60 * Math.min(4, p)); // хвост
    if (mg) noise(c, t + 0.015, 0.04, 0.18, 'bandpass', 700); // лязг затвора пулемёта
  }
  P = save;
}

// ——— записані семпли (CC0, public/sfx); поки не завантажились або не декодуються — грає синтез ———
const SAMPLES = ['gun_pistol', 'gun_magnum', 'gun_rifle', 'heavy_shot', 'laser_rifle', 'laser_pistol', 'boom1', 'boom2', 'boom_low', 'hit1', 'hit2', 'crumble'];
const bufs = new Map<string, AudioBuffer>();
let sampleLoad = false;
function loadSamples(c: AudioContext) {
  if (sampleLoad) return; sampleLoad = true;
  for (const n of SAMPLES) {
    fetch(`${import.meta.env.BASE_URL}sfx/${n}.ogg`).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).then(a => { bufs.set(n, a); }).catch(() => { /* лишається синтез */ });
  }
}
/** Зіграти семпл із випадковою зміною висоти; false — семпла ще нема. */
function samp(c: AudioContext, t: number, name: string, vol: number, rate = 1): boolean {
  const b = bufs.get(name); if (!b || !bus) return false;
  const src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = rate * P * (0.96 + Math.random() * 0.08);
  const g = c.createGain(); g.gain.value = vol * V; src.connect(g).connect(bus); src.start(t); return true;
}

/** Звук зі сторони: pan −1 (ліворуч) … 1 (праворуч), решта — як sfxRaw. */
export function sfx(kind: Sfx, o: SfxOpts = {}) {
  if (!o.pan || !bus || !ctx || muted) return sfxRaw(kind, o);
  const base = bus, p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); p.connect(base); bus = p;
  try { sfxRaw(kind, o); } finally { bus = base; }
}
function sfxRaw(kind: Sfx, o: SfxOpts = {}) {
  if (import.meta.env.DEV) (globalThis as { __sfx?: string[] }).__sfx?.push(kind + (o.variant ? ':' + o.variant : '')); // журнал для тестов
  if (muted) return;
  const c = ac();
  if (!c || !bus) return;
  V = o.vol ?? 1;
  P = o.pitch ?? 1;
  const t = c.currentTime;
  loadSamples(c);
  const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  switch (kind) {
    case 'shot': { const pr = sndProfile(o.variant ?? 'rifle');
      const ok = !pr.sup && (pr.cat === 'pistol' ? samp(c, t, pr.p >= 1.7 ? 'gun_magnum' : 'gun_pistol', 0.9, 1.1 - pr.p * 0.08)
        : pr.cat === 'shotgun' || pr.cat === 'launcher' ? samp(c, t, 'heavy_shot', 1.0, 1)
        : samp(c, t, 'gun_rifle', 0.95, Math.min(1.25, Math.max(0.75, 1.5 - pr.p * 0.28))));
      if (!ok) gun(c, t, o.variant ?? 'rifle'); break; }
    case 'alienShot': if (!samp(c, t, pick(['laser_rifle', 'laser_pistol']), 0.7, 1)) { tone(c, t, 0.2, 1000, 220, 0.14, 'sawtooth'); noise(c, t, 0.06, 0.12, 'highpass', 3000); } break;
    case 'hit': if (!samp(c, t, pick(['hit1', 'hit2']), 0.7, 1)) noise(c, t, 0.1, 0.35, 'lowpass', 700); break;
    case 'miss': tone(c, t, 0.14, 2600, 1100, 0.08); break;
    case 'psi': tone(c, t, 0.6, 200, 480, 0.18); tone(c, t, 0.6, 300, 360, 0.1, 'triangle'); break;
    case 'courage': [392, 523, 659, 784].forEach((f, i) => tone(c, t + i * 0.08, 0.28, f, f * 1.01, 0.13, 'triangle')); tone(c, t + 0.32, 0.5, 1046, 1046, 0.08); break; // короткі фанфари
    case 'death': tone(c, t, 0.55, 320, 60, 0.25, 'triangle'); break;
    case 'alert': tone(c, t, 0.12, 700, 700, 0.12, 'square'); tone(c, t + 0.14, 0.18, 1000, 1000, 0.12, 'square'); break;
    case 'click': noise(c, t, 0.03, 0.15, 'highpass', 2500); break;
    case 'ring': tone(c, t + 0.15, 2.4, 3900, 3750, 0.03); break; // дзвін у вухах після близького вибуху
    case 'select': tone(c, t, 0.05, 900, 1100, 0.07); break;
    // перезарядка: магазин вынут — затвор — магазин вставлен
    case 'reload': { // у такт анімації (2 с): магазин виймають, вставляють, затвор; пістолет — дзвінко, кулемет — ще й стрічка
      const k = o.slow ?? 1, a = t + 0.38 * k, b = t + 1.32 * k, d = t + 1.64 * k, hi = o.variant === 'pistol' ? 1.35 : o.variant === 'rifle' ? 0.6 : o.variant === 'mg' ? 0.5 : 1;
      noise(c, a, 0.05, 0.28, 'highpass', 2000 * hi); tone(c, a, 0.05, 1500 * hi, 1100 * hi, 0.08, 'square');
      if (o.variant === 'mg') pops(c, t + 0.8 * k, 6, 0.35, 0.2, 900, 2200);
      noise(c, b, 0.06, 0.34, 'bandpass', 1500 * hi); tone(c, b, 0.07, 480 * hi, 300 * hi, 0.13, 'square');
      noise(c, d, 0.05, 0.3, 'highpass', 1700 * hi); tone(c, d, 0.05, 1600 * hi, 1200 * hi, 0.1, 'square'); noise(c, d + 0.1 * k, 0.05, 0.34, 'highpass', 1500 * hi); tone(c, d + 0.1 * k, 0.06, 1100 * hi, 800 * hi, 0.12, 'square'); break;
    }
    // шаги: мягкий глухой удар
    case 'step':
      if (o.variant === 'road') { noise(c, t, 0.05, 0.28, 'bandpass', 1500 + Math.random() * 600); tone(c, t, 0.04, 220, 120, 0.1); }
      else if (o.variant === 'floor') { noise(c, t, 0.06, 0.2, 'bandpass', 900 + Math.random() * 300); tone(c, t, 0.09, 150, 85, 0.2, 'triangle'); noise(c, t + 0.02, 0.18, 0.06, 'lowpass', 500); }
      else if (o.variant === 'water') { noise(c, t, 0.12, 0.2, 'bandpass', 900 + Math.random() * 500); noise(c, t + 0.04, 0.16, 0.1, 'highpass', 2500); } // хлюп по воді
      else if (o.variant === 'grass') { noise(c, t, 0.09, 0.14, 'bandpass', 2400 + Math.random() * 800); noise(c, t, 0.05, 0.12, 'lowpass', 350); }
      else { noise(c, t, 0.07, 0.22, 'lowpass', 450 + Math.random() * 300); tone(c, t, 0.07, 120, 62, 0.16); }
      break;
    case 'kick': tone(c, t, 0.12, 140, 50, 0.5); noise(c, t, 0.1, 0.5, 'lowpass', 900); noise(c, t + 0.03, 0.22, 0.3, 'bandpass', 1200); pops(c, t + 0.05, 4, 0.2, 0.2, 600, 1600); break; // удар по двери, треск
    case 'radio': noise(c, t, 0.05, 0.16, 'highpass', 3000); tone(c, t + 0.05, 0.07, 1300, 1300, 0.06, 'square'); noise(c, t + 0.16, 0.3, 0.05, 'bandpass', 1800); tone(c, t + 0.5, 0.05, 900, 700, 0.05, 'square'); break; // треск рации
    // окапывание: три взмаха лопаты по земле и глухой удар
    case 'dig':
      for (let i = 0; i < 3; i++) { noise(c, t + i * 0.2, 0.14, 0.2, 'bandpass', 950 - i * 150); tone(c, t + i * 0.2 + 0.12, 0.07, 160, 80, 0.12); }
      noise(c, t + 0.66, 0.2, 0.25, 'lowpass', 300);
      break;
    // лечение: мягкий аккорд
    case 'heal': [523, 659, 784].forEach((f, i) => tone(c, t + i * 0.1, 0.35, f, f, 0.1)); break;
    case 'bandage': noise(c, t, 0.18, 0.2, 'highpass', 2600); noise(c, t + 0.22, 0.12, 0.14, 'bandpass', 1500); break;
    case 'stance': noise(c, t, 0.14, 0.12, 'bandpass', 1400); break;
    case 'emerge': noise(c, t, 0.35, 0.3, 'lowpass', 500); noise(c, t + 0.15, 0.25, 0.22, 'bandpass', 900); tone(c, t + 0.3, 0.25, 220, 90, 0.2, 'sawtooth'); break; // земля осыпается, пришелец вылезает из ямы
    case 'roll': noise(c, t, 0.12, 0.18, 'bandpass', 1500); noise(c, t + 0.1, 0.22, 0.14, 'bandpass', 900); noise(c, t + 0.3, 0.1, 0.1, 'lowpass', 500); tone(c, t + 0.34, 0.1, 110, 55, 0.22); break; // шорох, кувырок, глухой удар об землю
    case 'stanceProne': noise(c, t, 0.16, 0.14, 'bandpass', 1200); tone(c, t + 0.1, 0.12, 90, 50, 0.2); noise(c, t + 0.1, 0.1, 0.2, 'lowpass', 400); break;
    case 'mine': tone(c, t, 0.06, 1800, 1800, 0.1, 'square'); tone(c, t + 0.14, 0.06, 1800, 1800, 0.1, 'square'); noise(c, t + 0.28, 0.06, 0.2, 'lowpass', 500); break;
    case 'pin': tone(c, t, 0.05, 3000, 2500, 0.14); noise(c, t, 0.05, 0.12, 'highpass', 3500); tone(c, t + 0.1, 0.04, 2000, 1800, 0.08); break;
    case 'throw': noise(c, t, 0.25, 0.12, 'bandpass', 900); break;
    case 'charge': [800, 900, 1000, 1200].forEach((f, i) => tone(c, t + i * 0.12, 0.06, f, f, 0.1, 'square')); break;
    case 'overwatch': tone(c, t, 0.08, 600, 600, 0.1, 'triangle'); tone(c, t + 0.1, 0.1, 900, 900, 0.1, 'triangle'); break;
    case 'thunder': samp(c, t, 'boom_low', 0.55, 0.45); noise(c, t + 0.05, 2.6, 0.35, 'lowpass', 160); noise(c, t + 0.4, 1.8, 0.2, 'lowpass', 90); break; // грім: низький гуркіт, що котиться
    case 'grenade': if (samp(c, t, pick(['boom1', 'boom2']), 1.0, 1)) { samp(c, t, 'boom_low', 0.8, 0.9); break; } noise(c, t, 0.9, 0.7, 'lowpass', 350); tone(c, t, 0.7, 90, 28, 0.6); noise(c, t, 0.15, 0.5, 'bandpass', 2000); break;
    case 'launcher': noise(c, t, 0.35, 0.8, 'lowpass', 500); tone(c, t, 0.3, 160, 60, 0.5); noise(c, t + 0.05, 0.5, 0.25, 'bandpass', 1800); break;
    case 'mortar': tone(c, t, 0.5, 110, 38, 0.6); noise(c, t, 0.4, 0.6, 'lowpass', 260); tone(c, t + 0.35, 0.6, 1400, 300, 0.05, 'sawtooth'); break;
    case 'carBoom': // глухий удар, бак, що рветься, і бляха, яка падає на асфальт
      if (!samp(c, t, 'boom_low', 0.9, 0.8)) noise(c, t, 0.9, 0.6, 'lowpass', 320); samp(c, t, 'boom1', 0.6, 0.8); tone(c, t, 0.8, 75, 24, 0.55); noise(c, t + 0.05, 0.8, 0.2, 'bandpass', 700);
      for (let i = 0; i < 6; i++) { const q = t + 0.35 + Math.random() * 1.1; clang(c, q, 260 + Math.random() * 700, 0.05 + Math.random() * 0.05, 0.25 + Math.random() * 0.3); } shards(c, t + 0.12, 12, 0.5, 0.05); break;
    case 'carAlarm': for (let i = 0; i < 4; i++) { tone(c, t + i * 0.34, 0.17, 780, 800, 0.11, 'square'); tone(c, t + 0.17 + i * 0.34, 0.16, 590, 600, 0.11, 'square'); } break;
    case 'glass': noise(c, t, 0.12, 0.14, 'highpass', 3800); shards(c, t, 22, 0.7, 0.07); break;
    case 'sink': // стогін бетону, тріск, важкий удар плити, довгий обсип
      tone(c, t, 0.7, 62, 48, 0.3, 'sawtooth'); noise(c, t, 0.8, 0.2, 'bandpass', 190); pops(c, t, 12, 0.7, 0.2, 400, 1400);
      noise(c, t + 0.75, 1.3, 0.75, 'lowpass', 170); tone(c, t + 0.75, 0.9, 58, 22, 0.65); if (!samp(c, t + 0.75, 'crumble', 0.9, 0.7)) noise(c, t + 0.75, 0.8, 0.3, 'lowpass', 600);
      pops(c, t + 0.85, 30, 1.9, 0.16, 500, 2200); shards(c, t + 0.7, 14, 1.0, 0.045); noise(c, t + 1.1, 2.4, 0.13, 'lowpass', 480); break;
    case 'creep': // прибулець поруч: комашине клацання, шепіт або вологе гарчання
      switch (Math.floor(Math.random() * 3)) {
        case 0: { let q = t; for (let i = 0, k = 6 + Math.floor(Math.random() * 6); i < k; i++) { noise(c, q, 0.018, 0.16, 'bandpass', 2600 + Math.random() * 1400); q += 0.035 + Math.random() * 0.045; } break; }
        case 1: noise(c, t, 0.9, 0.06, 'bandpass', 1500); noise(c, t + 0.35, 0.7, 0.05, 'bandpass', 2300); tone(c, t + 0.1, 0.8, 140, 95, 0.025, 'sawtooth'); break;
        default: tone(c, t, 0.7, 72, 52, 0.12, 'sawtooth'); noise(c, t, 0.6, 0.1, 'lowpass', 320); tone(c, t + 0.05, 0.6, 108, 80, 0.05, 'square'); }
      break;
    case 'cityFar': // далекий звук порожнього міста: скрегіт бляхи, удар дверей або собака
      switch (Math.floor(Math.random() * 3)) { case 0: for (let i = 0; i < 3; i++) clang(c, t + i * (0.5 + Math.random() * 0.4), 170 + Math.random() * 90, 0.025, 0.9); break; case 1: noise(c, t, 0.25, 0.09, 'lowpass', 260); tone(c, t, 0.2, 95, 55, 0.08); noise(c, t + 0.5, 0.2, 0.05, 'lowpass', 240); break; default: for (let i = 0; i < 3; i++) { const q = t + i * 0.42 + Math.random() * 0.06; tone(c, q, 0.13, 420, 230, 0.022, 'sawtooth'); noise(c, q, 0.11, 0.03, 'bandpass', 700); } } break;
    case 'fire': noise(c, t, 0.9, 0.16, 'lowpass', 300); pops(c, t, 14, 0.8, 0.14, 1500, 3500); break;
    case 'collapse': noise(c, t, 1.1, 0.5, 'lowpass', 250); tone(c, t, 0.9, 70, 30, 0.4); pops(c, t + 0.1, 8, 0.9, 0.25, 500, 1500); break;
    case 'splash': noise(c, t, 0.5, 0.3, 'bandpass', 1200); tone(c, t, 0.2, 300, 150, 0.2); break;
    case 'crumble': if (samp(c, t, 'crumble', 0.8, 1)) break; noise(c, t, 0.4, 0.35, 'lowpass', 500); pops(c, t, 5, 0.35, 0.2, 700, 1800); break;
    case 'wound': tone(c, t, 0.15, 160, 90, 0.1, 'sawtooth'); noise(c, t, 0.1, 0.15, 'lowpass', 600); break;
    case 'turnPlayer': tone(c, t, 0.12, 440, 440, 0.09, 'triangle'); tone(c, t + 0.13, 0.16, 660, 660, 0.09, 'triangle'); break;
    case 'turnEnemy': tone(c, t, 0.32, 220, 165, 0.1, 'sawtooth'); break;
    case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(c, t + i * 0.14, 0.4, f, f, 0.12)); break;
    case 'lose': [392, 330, 262, 196].forEach((f, i) => tone(c, t + i * 0.24, 0.5, f, f * 0.95, 0.12, 'triangle')); break;
  }
  V = 1; P = 1;
}


// ——— живой фон: птицы днём, сверчки ночью ———
let lifeT: ReturnType<typeof setInterval> | null = null, lifeNight = 0;
export function setLife(night: number, on = true) {
  lifeNight = night;
  if (!on) { if (lifeT) { clearInterval(lifeT); lifeT = null; } return; }
  if (lifeT) return;
  lifeT = setInterval(() => {
    if (muted) return;
    const c = ac(); if (!c || !bus) return;
    const t = c.currentTime;
    V = 0.5; P = 1;
    if (lifeNight < 0.4) { if (Math.random() < 0.45) { const f = 2400 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) tone(c, t + i * 0.09, 0.06, f, f * (1.1 + Math.random() * 0.3), 0.035); } } // птичья трель
    else if (Math.random() < 0.7) { for (let i = 0; i < 5; i++) tone(c, t + i * 0.05, 0.03, 4300, 4300, 0.02, 'square'); } // сверчок
    V = 1;
  }, 1400);
}

// ——— адаптивная музыка: тихий пад и пульс напряжения ———
/** Фонова музика: CC0-треки cynicmusic (OpenGameArt), див. public/music/CREDITS.txt. */
let mus: { stop: () => void } | null = null, tension = 0, tensionNow = 0;
const MKEY = 'ap_music';
let musicOn = (() => { try { return localStorage.getItem(MKEY) !== '0'; } catch { return true; } })();
export const isMusicOn = () => musicOn;
export function setMusicOn(on: boolean) {
  musicOn = on; try { localStorage.setItem(MKEY, on ? '1' : '0'); } catch { /* */ }
  if (!on) { mus?.stop(); mus = null; } else if (musicWanted) startMusic(lastOpts);
}
/** Два шари: спокійний трек розвідки й бойовий (на босах — тривожний); перехід між ними за напругою бою. */
export function startMusic(o: { boss?: boolean; n?: number } = {}) {
  musicWanted = true; lastOpts = o;
  if (mus || muted || !musicOn || typeof Audio === 'undefined') return;
  const mk = (f: string) => { const el = new Audio(`${import.meta.env.BASE_URL}music/${f}`); el.loop = true; el.volume = 0; void el.play().catch(() => { /* автозапуск заборонено — спробуємо пізніше */ }); return el; };
  const calm = mk('calm.mp3'), fight = mk(o.boss ? 'boss.mp3' : (o.n ?? 1) % 2 ? 'battle.mp3' : 'battle2.mp3');
  const tick = setInterval(() => {
    tensionNow += (tension - tensionNow) * 0.08;
    const k = Math.min(1, tensionNow * 1.6), ease = (cur: number, want: number) => Math.min(1, Math.max(0, cur + (want - cur) * 0.12));
    calm.volume = ease(calm.volume, 0.22 * (1 - k) * vols.music); fight.volume = ease(fight.volume, (0.34 * k + (o.boss ? 0.08 : 0)) * vols.music);
  }, 200);
  mus = { stop: () => { clearInterval(tick); const fade = setInterval(() => { calm.volume = Math.max(0, calm.volume - 0.03); fight.volume = Math.max(0, fight.volume - 0.03); if (calm.volume <= 0 && fight.volume <= 0) { clearInterval(fade); calm.pause(); fight.pause(); calm.src = ''; fight.src = ''; } }, 60); } };
}
let lastOpts: { boss?: boolean; n?: number } = {};
export function stopMusic() { musicWanted = false; mus?.stop(); mus = null; tensionNow = 0; }
/** Напряжение боя 0..1 (враги видны и в тревоге, идёт стрельба). */
export function setTension(t: number) { tension = Math.max(0, Math.min(1, t)); }
