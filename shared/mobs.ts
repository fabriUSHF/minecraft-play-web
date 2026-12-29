/** Criaturas: el servidor usa sus números y el cliente su altura y su nombre. */
export interface MobInfo { name: string; hp: number; speed: number; dmg: number; h: number; foe: boolean; /** Mitad de su ancho. */ w?: number; /** No le hacen nada el fuego ni la lava. */ fire?: boolean; fly?: boolean; xp: number }
export const MOBS: Record<string, MobInfo> = {
  zombie: { name: 'Zombi', hp: 14, speed: 0.55, dmg: 3, h: 1.8, foe: true, xp: 7 }, skeleton: { name: 'Esqueleto', hp: 12, speed: 0.5, dmg: 3, h: 1.8, foe: true, xp: 7 },
  spider: { name: 'Araña', hp: 10, speed: 0.72, dmg: 2, h: 0.9, foe: true, xp: 7 }, boomer: { name: 'Mechacorta', hp: 13, speed: 0.6, dmg: 15, h: 1.3, foe: true, xp: 7 }, slime: { name: 'Slime', hp: 8, speed: 0.55, dmg: 2, h: 0.9, foe: true, xp: 7 },
  pigman: { name: 'Zombi porcino', hp: 20, speed: 0.62, dmg: 5, h: 1.8, foe: true, fire: true, xp: 6 }, magma: { name: 'Cubo de magma', hp: 14, speed: 0.6, dmg: 4, h: 0.9, foe: true, fire: true, xp: 6 },
  blaze: { name: 'Blaze', hp: 20, speed: 2.6, dmg: 4, h: 1.8, foe: true, w: 0.45, fire: true, fly: true, xp: 12 }, ghast: { name: 'Ghast', hp: 10, speed: 2.2, dmg: 9, h: 2.4, foe: true, w: 1.2, fire: true, fly: true, xp: 10 },
  pig: { name: 'Cerdo', hp: 6, speed: 0.35, dmg: 0, h: 1, foe: false, xp: 2 }, cow: { name: 'Vaca', hp: 8, speed: 0.32, dmg: 0, h: 1.4, foe: false, xp: 2 }, sheep: { name: 'Oveja', hp: 6, speed: 0.33, dmg: 0, h: 1.3, foe: false, xp: 2 }, chicken: { name: 'Gallina', hp: 3, speed: 0.35, dmg: 0, h: 0.8, foe: false, xp: 2 },
};
