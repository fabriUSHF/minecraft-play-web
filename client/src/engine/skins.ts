import { CLOTH, EYE_COLORS, HAIR_COLORS, TONES, type Look } from '../../../shared/cosmetics.ts';
import { rng } from '../../../shared/rng.ts';

/**
 * Pinta la piel de un personaje en un lienzo de 64×64. Cada parte es una caja desplegada:
 * [x, y, ancho, alto, fondo]; las caras se colocan alrededor igual en todas las partes.
 */
export const PARTS = { head: [0, 0, 8, 8, 8], body: [16, 16, 8, 12, 4], arm: [40, 16, 4, 12, 4], leg: [0, 16, 4, 12, 4] } as const;
export type Part = keyof typeof PARTS;
export type Face = 'top' | 'bottom' | 'left' | 'front' | 'right' | 'back';
export function faceRect(p: Part, f: Face): [number, number, number, number] {
  const [x, y, w, h, d] = PARTS[p];
  return { top: [x + d, y, w, d], bottom: [x + d + w, y, w, d], right: [x, y + d, d, h], front: [x + d, y + d, w, h], left: [x + d + w, y + d, d, h], back: [x + d * 2 + w, y + d, w, h] }[f] as [number, number, number, number];
}
const SIDES: Face[] = ['front', 'back', 'left', 'right'];

export function paintSkin(look: Look, mob?: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = rng(look.tone * 97 + look.shirt * 13 + look.hair + 5);
  const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  const dot = (p: Part, f: Face, x: number, y: number, col: string, w = 1, h = 1) => { const [a, b, W, H] = faceRect(p, f); g.fillStyle = col; for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (x + i < W && y + j < H && x + i >= 0 && y + j >= 0) g.fillRect(a + x + i, b + y + j, 1, 1); };
  const fill = (p: Part, f: Face | 'all' | 'sides', col: string, y0 = 0, y1 = 99, v = 0.09) => { for (const q of f === 'all' ? ([...SIDES, 'top', 'bottom'] as Face[]) : f === 'sides' ? SIDES : [f]) { const [a, b, W, H] = faceRect(p, q); for (let y = y0; y < Math.min(H, y1); y++) for (let x = 0; x < W; x++) { g.fillStyle = shade(col, 1 - v / 2 + r() * v); g.fillRect(a + x, b + y, 1, 1); } } };
  const eyes = (white: string, iris: string, y = 4) => { dot('head', 'front', 1, y, white); dot('head', 'front', 2, y, iris); dot('head', 'front', 5, y, iris); dot('head', 'front', 6, y, white); };

  if (mob === 'zombie') { fill('head', 'all', '#5e9148', 0, 99, 0.2); fill('arm', 'all', '#5e9148', 0, 99, 0.2); fill('arm', 'sides', '#2e7f7c', 0, 4, 0.15); fill('body', 'all', '#2e7f7c', 0, 99, 0.18); fill('leg', 'all', '#3b3f86', 0, 99, 0.16); eyes('#151a12', '#151a12'); dot('head', 'front', 3, 5, '#47713a', 2, 2); return c; }

  const skin = TONES[look.tone] ?? TONES[0]!, hair = HAIR_COLORS[look.hairColor] ?? HAIR_COLORS[0]!, shirt = CLOTH[look.shirt] ?? CLOTH[0]!, pants = CLOTH[look.pants] ?? CLOTH[1]!, shoes = CLOTH[look.shoes] ?? CLOTH[7]!, eye = EYE_COLORS[look.eyes] ?? EYE_COLORS[0]!;
  switch (look.skin) {
    case 'ninja': fill('head', 'all', '#23252d'); fill('body', 'all', '#23252d'); fill('arm', 'all', '#23252d'); fill('leg', 'all', '#23252d'); fill('head', 'front', skin, 3, 5); eyes('#ffffff', '#2b2b33', 4); fill('head', 'sides', '#c22f2f', 1, 2); fill('body', 'sides', '#c22f2f', 7, 9); fill('arm', 'sides', '#c22f2f', 9, 10); fill('leg', 'sides', '#15161b', 9); break;
    case 'robot': fill('head', 'all', '#aeb8c2', 0, 99, 0.05); fill('body', 'all', '#8d99a5', 0, 99, 0.05); fill('arm', 'all', '#77838f', 0, 99, 0.05); fill('leg', 'all', '#77838f', 0, 99, 0.05); fill('head', 'front', '#1b2733', 2, 6, 0); dot('head', 'front', 1, 3, '#3cf0e0', 2, 2); dot('head', 'front', 5, 3, '#3cf0e0', 2, 2); dot('body', 'front', 2, 2, '#1b2733', 4, 4); dot('body', 'front', 3, 3, '#ff7a3c', 2, 2); fill('arm', 'sides', '#4b5661', 5, 6); fill('leg', 'sides', '#4b5661', 5, 6); fill('leg', 'sides', '#3a434c', 10); break;
    case 'skeleton': fill('head', 'all', '#dcdccf', 0, 99, 0.07); fill('body', 'all', '#4b4b46'); fill('arm', 'all', '#cfcfc1'); fill('leg', 'all', '#cfcfc1'); for (const f of SIDES) for (let y = 1; y < 9; y += 2) { const W = faceRect('body', f)[2]; dot('body', f, 0, y, '#dcdccf', W); } for (let y = 0; y < 12; y++) dot('body', 'front', 3, y, '#dcdccf', 2); dot('head', 'front', 1, 3, '#1b1b18', 2, 2); dot('head', 'front', 5, 3, '#1b1b18', 2, 2); dot('head', 'front', 3, 5, '#55554d', 2); for (let x = 1; x < 7; x += 2) dot('head', 'front', x, 7, '#1b1b18'); break;
    case 'astronaut': for (const p of ['head', 'body', 'arm', 'leg'] as Part[]) fill(p, 'all', '#eceff2', 0, 99, 0.05); fill('head', 'front', '#d99a24', 1, 7, 0.1); dot('head', 'front', 1, 2, '#ffe9a8', 3); dot('head', 'front', 1, 3, '#ffe9a8'); dot('body', 'front', 2, 4, '#46505c', 4, 3); dot('body', 'front', 2, 4, '#e0452f'); dot('body', 'front', 4, 4, '#3aa0dc'); fill('arm', 'sides', '#e0742b', 3, 4); fill('leg', 'sides', '#8c97a3', 10); fill('body', 'back', '#b9c2cb', 1, 9); break;
    case 'pirate': fill('head', 'all', skin); fill('head', 'top', '#c43d3d'); fill('head', 'sides', '#c43d3d', 0, 3); for (let i = 1; i < 8; i += 3) dot('head', 'front', i, 1, '#ffffff'); eyes('#ffffff', eye); dot('head', 'front', 4, 4, '#17171a', 3, 2); dot('head', 'front', 0, 3, '#17171a', 8); fill('head', 'front', '#3b2415', 6); dot('head', 'front', 3, 6, '#8d4a3a', 2); fill('body', 'all', '#efe9dc'); fill('body', 'sides', '#5b3a1e', 0, 9); dot('body', 'front', 2, 0, '#efe9dc', 4, 9); fill('body', 'sides', '#241a10', 9, 10); dot('body', 'front', 3, 9, '#ffd34a', 2); fill('arm', 'all', '#5b3a1e'); fill('arm', 'sides', skin, 9); fill('leg', 'all', '#2c3550'); fill('leg', 'sides', '#241a10', 7); break;
    case 'wizard': fill('head', 'all', skin); fill('head', 'sides', '#e3e6ea', 0, 2); fill('head', 'top', '#e3e6ea'); eyes('#ffffff', '#3b67c9'); fill('head', 'front', '#e3e6ea', 5); fill('body', 'all', '#4a2c9a'); fill('arm', 'all', '#4a2c9a'); fill('leg', 'all', '#3a2180'); dot('body', 'front', 2, 0, '#e3e6ea', 4, 4); fill('body', 'sides', '#ffd34a', 8, 9); for (const [x, y] of [[1, 5], [6, 10], [6, 6]] as const) dot('body', 'front', x, y, '#ffe88a'); fill('arm', 'sides', '#ffd34a', 9, 10); fill('arm', 'sides', skin, 10); break;
    case 'knight': for (const p of ['head', 'body', 'arm', 'leg'] as Part[]) fill(p, 'all', '#b7bec6', 0, 99, 0.12); fill('head', 'front', '#14161a', 3, 5, 0); dot('head', 'front', 3, 5, '#14161a', 2, 3); fill('body', 'sides', '#b3312c', 3, 11); dot('body', 'front', 3, 4, '#f5cf38', 2, 6); dot('body', 'front', 1, 6, '#f5cf38', 6, 2); fill('arm', 'sides', '#7b848e', 3, 4); fill('leg', 'sides', '#7b848e', 4, 5); break;
    case 'slimeman': for (const p of ['head', 'body', 'arm', 'leg'] as Part[]) { fill(p, 'all', '#6cc24f', 0, 99, 0.16); fill(p, 'sides', '#8fe070', 0, 1); } dot('head', 'front', 1, 3, '#1f3d16', 2, 2); dot('head', 'front', 5, 3, '#1f3d16', 2, 2); dot('head', 'front', 3, 6, '#1f3d16', 2); fill('body', 'front', '#4c9a35', 3, 9); break;
    case 'lava': for (const p of ['head', 'body', 'arm', 'leg'] as Part[]) { fill(p, 'all', '#2a1b19', 0, 99, 0.3); for (const f of SIDES) for (let i = 0; i < 9; i++) dot(p, f, r.int(0, 7), r.int(0, 11), r.pick(['#ff7a1c', '#ffc23a', '#e2401a']), r.int(1, 2), r.int(1, 2)); } dot('head', 'front', 1, 3, '#fff3a0', 2); dot('head', 'front', 5, 3, '#fff3a0', 2); break;
    case 'golden': fill('head', 'all', skin); fill('head', 'sides', '#ffe27a', 0, 2); fill('head', 'top', '#ffe27a'); eyes('#ffffff', '#c98a14'); for (const p of ['body', 'arm', 'leg'] as Part[]) fill(p, 'all', '#f5cf38', 0, 99, 0.14); fill('body', 'sides', '#ffffff', 0, 1); dot('body', 'front', 3, 3, '#ff5a7a', 2, 2); fill('body', 'sides', '#a87214', 8, 9); fill('arm', 'sides', '#a87214', 8, 9); fill('leg', 'sides', '#a87214', 9); break;
    default: {
      fill('head', 'all', skin, 0, 99, 0.05); eyes('#ffffff', eye); dot('head', 'front', 3, 5, shade(skin, 0.85), 2); dot('head', 'front', 3, 6, shade(skin, 0.62), 2);
      if (look.hair !== 5) { fill('head', 'top', hair, 0, 99, 0.16); const len = [2, 3, 3, 7, 1][look.hair] ?? 3; for (const f of ['left', 'right', 'back'] as Face[]) fill('head', f, hair, 0, f === 'back' ? len + 1 : len, 0.16); fill('head', 'front', hair, 0, look.hair === 0 ? 1 : 2, 0.16); if (look.hair === 2) for (const x of [0, 1, 2, 4, 6, 7]) dot('head', 'front', x, 2, hair); if (look.hair === 3) { dot('head', 'front', 0, 2, hair, 1, 6); dot('head', 'front', 7, 2, hair, 1, 6); } if (look.hair === 4) { fill('head', 'top', skin, 0, 99, 0.05); for (const f of ['front', 'left', 'right'] as Face[]) fill('head', f, skin, 0, 2, 0.05); for (let y = 0; y < 8; y++) dot('head', 'top', 3, y, hair, 2); dot('head', 'front', 3, 0, hair, 2, 2); dot('head', 'back', 3, 0, hair, 2, 5); } dot('head', 'front', 1, 3, shade(hair, 0.8), 2); dot('head', 'front', 5, 3, shade(hair, 0.8), 2); }
      fill('body', 'all', shirt); fill('arm', 'all', shirt); fill('arm', 'sides', skin, look.shirtStyle === 2 ? 10 : 5, 99, 0.05); fill('arm', 'bottom', skin); const dark = shade(shirt, 0.68), light = shade(shirt, 1.35);
      if (look.shirtStyle === 1) for (const f of SIDES) for (let y = 1; y < 12; y += 4) { dot('body', f, 0, y, light, 8, 2); if (y < 5) dot('arm', f, 0, y, light, 4, 2); }
      if (look.shirtStyle === 2) { dot('body', 'front', 3, 0, '#e9ecec', 2, 12); dot('body', 'front', 2, 0, dark, 1, 12); dot('body', 'front', 5, 0, dark, 1, 12); }
      if (look.shirtStyle === 3) { fill('body', 'sides', pants, 5); dot('body', 'front', 1, 1, pants, 1, 5); dot('body', 'front', 6, 1, pants, 1, 5); dot('body', 'front', 2, 7, shade(pants, 0.75), 4, 2); dot('body', 'back', 1, 1, pants, 1, 5); dot('body', 'back', 6, 1, pants, 1, 5); }
      if (look.shirtStyle === 4) for (const [x, y, w] of [[2, 3, 1], [5, 3, 1], [1, 4, 6], [1, 5, 6], [2, 6, 4], [3, 7, 2]] as const) dot('body', 'front', x, y, '#ff5a6e', w + (w === 1 ? 0 : 0));
      if (look.shirtStyle === 5) for (const f of SIDES) for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) if ((x >> 1) + (y >> 1) & 1) dot('body', f, x, y, dark);
      dot('body', 'front', 3, 0, skin, 2); fill('leg', 'all', pants); fill('leg', 'sides', shoes, 10); fill('leg', 'bottom', shoes); if (look.shirtStyle !== 3) fill('body', 'sides', shade(pants, 0.7).startsWith('rgb') ? '#3a2a1a' : pants, 11);
    }
  }
  return c;
}
/** Cara para listas y fichas. */
export function faceUrl(look: Look): string { const k = JSON.stringify(look); let u = faces.get(k); if (!u) { const s = paintSkin(look), c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d')!.drawImage(s, ...faceRect('head', 'front'), 0, 0, 8, 8); u = c.toDataURL(); faces.set(k, u); } return u; }
const faces = new Map<string, string>();
