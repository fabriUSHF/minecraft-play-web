import { coarse } from './device.ts';
export interface Settings { sens: number; fov: number; dist: number; shadows: number; scale: number; master: number; music: number; sfx: number; bob: boolean; names: boolean; invertY: boolean; autorun: boolean; autojump: boolean }
const DEF: Settings = { sens: 1, fov: 75, dist: 8, shadows: 1, scale: 1, master: 0.8, music: 0.35, sfx: 0.9, bob: true, names: true, invertY: false, autorun: true, autojump: true };
// Un móvil parte de gráficos ligeros; se pueden subir en Ajustes.
if (coarse) Object.assign(DEF, { dist: 5, shadows: 0, scale: 0.75 });
function load(): Settings { try { return { ...DEF, ...JSON.parse(localStorage.getItem('mpw.settings') ?? '{}') }; } catch { return { ...DEF }; } }
export const settings = load();
const subs = new Set<() => void>();
export const onSettings = (f: () => void) => { subs.add(f); };
export function saveSettings(p: Partial<Settings>) { Object.assign(settings, p); try { localStorage.setItem('mpw.settings', JSON.stringify(settings)); } catch { /* modo privado */ } for (const f of subs) f(); }
