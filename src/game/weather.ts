/** Погода місії: визначається номером місії й біомом (однакова для графіки й ігрової логіки). */
export type Weather = 'clear' | 'rain' | 'fog' | 'dusk' | 'dawn' | 'night' | 'snow';
export const weatherOf = (missionNo: number, biome: string): Weather => (['clear', 'snow', 'rain', 'fog', 'dawn', 'dusk', 'night', 'clear'] as const)[(missionNo * 7 + (biome === 'forest' ? 3 : biome === 'lake' ? 6 : 0)) % 8];
/** Фактична погода бою: при зміні часу доби — ясно. */
export const weatherNow = (s: { todOn?: boolean; weather?: string; missionNo: number; biome: string }): Weather => s.todOn ? 'clear' : (s.weather as Weather | undefined) ?? weatherOf(s.missionNo, s.biome);
