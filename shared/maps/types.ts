import type { Env, Label, NpcInfo } from '../protocol.ts';
import type { World } from '../world.ts';

export type P3 = [x: number, y: number, z: number];
export type P4 = [x: number, y: number, z: number, yaw: number];
export interface ChestSpot { p: P3; tier: number }
/** Resultado de un generador de mapas. Los campos opcionales los usan modos concretos. */
export interface GameMap {
  world: World; env: Env; spawns: P4[];
  labels: Label[]; npcs: NpcInfo[]; chests: ChestSpot[];
  /** Punto desde el que miran espectadores y capturas: posición + yaw + pitch. */
  view: [number, number, number, number, number];
  /** Mundo recuperado de una partida guardada: los muebles ya miran a donde los puso su dueño. */
  kept?: boolean;
}
/** Yaw para mirar desde (x,z) hacia (tx,tz). */
export const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(-(tx - x), -(tz - z));
/** Rotación de 90° en pasos: rot 0 deja (dx,dz) igual. */
export const rot = (r: number, dx: number, dz: number): [number, number] =>
  r === 0 ? [dx, dz] : r === 1 ? [-dz, dx] : r === 2 ? [-dx, -dz] : [dz, -dx];
