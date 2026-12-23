/** Колір форми загону (сорочка, штани) — лише вигляд; зберігається в браузері. */
export const UNIFORMS = [
  { id: 'olive', name: 'Олива', shirt: 0x64783e, pants: 0x6a7040 },
  { id: 'desert', name: 'Пустеля', shirt: 0xb59a68, pants: 0x8f7a52 },
  { id: 'urban', name: 'Місто', shirt: 0x6a7380, pants: 0x4a525e },
  { id: 'night', name: 'Ніч', shirt: 0x2e3442, pants: 0x262b36 },
  { id: 'snow', name: 'Сніг', shirt: 0xd8dde2, pants: 0xa9b0b8 },
] as const;
const KEY = 'alien-pressure:uniform';
export const loadUniform = (): string => { try { return localStorage.getItem(KEY) ?? 'olive'; } catch { return 'olive'; } };
export const saveUniform = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* */ } };
export const uniformOf = (id = loadUniform()) => UNIFORMS.find(u => u.id === id) ?? UNIFORMS[0];
