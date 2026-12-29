/** Criaturas: el servidor usa sus números y el cliente su altura y su nombre. */
export interface MobInfo { name: string; hp: number; speed: number; dmg: number; h: number; foe: boolean }
export const MOBS: Record<string, MobInfo> = {
  zombie: { name: 'Zombi', hp: 14, speed: 0.55, dmg: 3, h: 1.8, foe: true }, skeleton: { name: 'Esqueleto', hp: 12, speed: 0.5, dmg: 3, h: 1.8, foe: true },
  spider: { name: 'Araña', hp: 10, speed: 0.72, dmg: 2, h: 0.9, foe: true }, boomer: { name: 'Mechacorta', hp: 13, speed: 0.6, dmg: 15, h: 1.3, foe: true }, slime: { name: 'Slime', hp: 8, speed: 0.55, dmg: 2, h: 0.9, foe: true },
  pig: { name: 'Cerdo', hp: 6, speed: 0.35, dmg: 0, h: 1, foe: false }, cow: { name: 'Vaca', hp: 8, speed: 0.32, dmg: 0, h: 1.4, foe: false }, sheep: { name: 'Oveja', hp: 6, speed: 0.33, dmg: 0, h: 1.3, foe: false }, chicken: { name: 'Gallina', hp: 3, speed: 0.35, dmg: 0, h: 0.8, foe: false },
};
