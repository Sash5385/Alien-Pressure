/** PWA: реєстрація service worker і кнопка «Встановити». */
type Bip = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: Bip | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

export const standalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e as Bip; emit(); });
  addEventListener('appinstalled', () => { deferred = null; emit(); });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    addEventListener('load', () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => { /* без офлайну */ }); });
  }
}

export const canInstall = () => !!deferred;
export const onInstallChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export async function install() { if (!deferred) return; const d = deferred; deferred = null; emit(); await d.prompt(); }
