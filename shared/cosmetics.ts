export type CosmeticKind = 'skin' | 'hat' | 'cape' | 'trail';
export interface Cosmetic { id: string; kind: CosmeticKind; name: string; price: number }
export interface Look {
  /** 'custom' usa los colores de abajo; otro valor es una skin de la tienda. */
  skin: string; hat: string; cape: string; trail: string;
  tone: number; hair: number; hairColor: number; eyes: number; shirt: number; shirtStyle: number; pants: number; shoes: number;
}
export const TONES = ['#ffdbb8', '#f1c27d', '#d9a066', '#b07a4b', '#8a5a34', '#5c3a21'];
export const HAIR_COLORS = ['#2b1d14', '#5b3a1e', '#8e5a2b', '#d8b25a', '#b8452a', '#dfe3e6', '#3a67c9', '#d65ca0', '#43a35a'];
export const EYE_COLORS = ['#4a6fd4', '#4d8a3c', '#6b4423', '#2b2b33', '#8b45c4', '#c43d3d'];
export const CLOTH = ['#2f9e9a', '#c43d3d', '#3b57c4', '#e0902b', '#57a83f', '#7b3fa8', '#e9ecec', '#2e3036', '#d65ca0', '#f0c93a', '#6b4a2f', '#7a8790'];
export const HAIR_STYLES = ['Rapado', 'Corto', 'Flequillo', 'Largo', 'Cresta', 'Calvo'];
export const SHIRT_STYLES = ['Lisa', 'Rayas', 'Chaqueta', 'Peto', 'Corazón', 'Cuadros'];
export const LOOK_RANGE = {
  tone: TONES.length, hair: HAIR_STYLES.length, hairColor: HAIR_COLORS.length, eyes: EYE_COLORS.length,
  shirt: CLOTH.length, shirtStyle: SHIRT_STYLES.length, pants: CLOTH.length, shoes: CLOTH.length,
} as const;

const c = (kind: CosmeticKind, id: string, name: string, price: number): Cosmetic => ({ id, kind, name, price });
export const COSMETICS: Cosmetic[] = [
  c('skin', 'ninja', 'Ninja', 150), c('skin', 'robot', 'Autómata', 250), c('skin', 'skeleton', 'Esqueleto', 200), c('skin', 'astronaut', 'Astronauta', 350),
  c('skin', 'pirate', 'Pirata', 200), c('skin', 'wizard', 'Archimago', 300), c('skin', 'knight', 'Caballero', 350), c('skin', 'slimeman', 'Hombre Slime', 400),
  c('skin', 'lava', 'Gólem de Lava', 600), c('skin', 'golden', 'Leyenda Dorada', 1500),
  c('hat', 'cap', 'Gorra', 60), c('hat', 'tophat', 'Chistera', 120), c('hat', 'party', 'Gorro de fiesta', 80), c('hat', 'headphones', 'Cascos', 150),
  c('hat', 'horns', 'Cuernos', 220), c('hat', 'halo', 'Aureola', 400), c('hat', 'crown', 'Corona', 1000),
  c('cape', 'red', 'Capa carmesí', 100), c('cape', 'ocean', 'Capa oceánica', 160), c('cape', 'forest', 'Capa del bosque', 160), c('cape', 'end', 'Capa del End', 400), c('cape', 'royal', 'Capa real', 800),
  c('trail', 'smoke', 'Rastro de humo', 120), c('trail', 'flame', 'Rastro de fuego', 250), c('trail', 'hearts', 'Rastro de corazones', 250), c('trail', 'snow', 'Rastro de nieve', 200), c('trail', 'rainbow', 'Rastro arcoíris', 700),
];
export const cosmetic = (kind: string, id: string) => COSMETICS.find((x) => x.kind === kind && x.id === id);

export const defaultLook = (seed = 0): Look => ({
  skin: 'custom', hat: '', cape: '', trail: '', tone: seed % 6, hair: seed % 5, hairColor: (seed * 7) % 9, eyes: (seed * 3) % 6,
  shirt: (seed * 5) % 12, shirtStyle: (seed * 11) % 6, pants: (seed * 7 + 2) % 12, shoes: 7,
});
/** Sanea una apariencia recibida del cliente; solo acepta cosméticos en propiedad. */
export function cleanLook(raw: unknown, prev: Look, owned: ReadonlySet<string>): Look {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Look = { ...prev };
  for (const k of Object.keys(LOOK_RANGE) as (keyof typeof LOOK_RANGE)[]) {
    const v = r[k];
    if (Number.isInteger(v) && (v as number) >= 0 && (v as number) < LOOK_RANGE[k]) out[k] = v as number;
  }
  for (const k of ['skin', 'hat', 'cape', 'trail'] as const) {
    const v = r[k];
    if (typeof v !== 'string') continue;
    if (v === (k === 'skin' ? 'custom' : '') || (cosmetic(k, v) && owned.has(`${k}:${v}`))) out[k] = v;
  }
  return out;
}
