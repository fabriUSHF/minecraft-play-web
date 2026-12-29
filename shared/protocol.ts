import type { Look } from './cosmetics.ts';
import type { Extra } from './enchants.ts';
import type { Slot } from './items.ts';
import type { GameId, ModeId } from './modes.ts';

export const TICK = 20;
export const F = { SNEAK: 1, SPRINT: 2, GROUND: 4, USING: 8, HIDDEN: 16, FLY: 32, FIRE: 64 } as const;

// ---------- Cliente → servidor ----------
export type InvSpace = 'i' | 'c';
export type C2S =
  | { t: 'quick'; mode: GameId; variant?: string }
  | { t: 'create'; mode: GameId; priv: boolean; variant?: string }
  | { t: 'enter'; id?: string; code?: string; spec?: boolean }
  | { t: 'lobby' } | { t: 'start' } | { t: 'again' } | { t: 'rooms' }
  | { t: 'chat'; ch: 'global' | 'room' | 'party' | 'pm'; to?: string; m: string }
  | { t: 'swing' } | { t: 'attack'; id: number }
  | { t: 'dig'; s: 0 | 1 | 2; x: number; y: number; z: number }
  | { t: 'place'; x: number; y: number; z: number }
  | { t: 'use' } | { t: 'release' } | { t: 'djump' }
  | { t: 'block'; x: number; y: number; z: number }
  | { t: 'npc'; id: string }
  | { t: 'inv'; op: 'move' | 'quick' | 'drop' | 'creative' | 'half' | 'strip'; from?: InvSpace; a?: number; to?: InvSpace; b?: number; all?: boolean; item?: number }
  | { t: 'close' } | { t: 'craft'; i: number } | { t: 'enchant'; i: number } | { t: 'buy'; i: number } | { t: 'vote'; n: number }
  | { t: 'emote'; k: number } | { t: 'spec'; d: number } | { t: 'pause'; on: boolean }
  | { t: 'friend'; op: 'add' | 'accept' | 'decline' | 'remove'; name: string }
  | { t: 'party'; op: 'invite' | 'accept' | 'leave' | 'kick'; name?: string }
  | { t: 'invite'; name: string }
  | { t: 'ping'; n: number };

// ---------- Servidor → cliente ----------
export interface EntInfo {
  id: number; name: string; kind: 'player' | 'mob' | 'npc';
  look?: Look; team?: number; mob?: string; hp?: number; spec?: boolean; armor?: number; level?: number;
  x: number; y: number; z: number; yaw: number; away?: boolean;
}
export interface Label { x: number; y: number; z: number; text: string; color?: string; size?: number; id?: string }
export interface NpcInfo { id: string; name: string; sub?: string; x: number; y: number; z: number; yaw: number; look: Look }
export interface Env { sky: 'day' | 'sunset' | 'night' | 'end' | 'nether'; fog: number; ambient?: number; music?: string; /** Altura del mar que rodea el mapa hasta el horizonte. */ sea?: number; /** El cielo sigue la hora que manda el servidor. */ cycle?: boolean }
export interface RoomInfo {
  id: string; code: string; mode: ModeId; priv: boolean; variant?: string; host: string; state: RoomState;
  size: [number, number, number]; env: Env; you: number; spawn: [number, number, number, number];
  ents: EntInfo[]; labels: Label[]; npcs: NpcInfo[]; items: DropInfo[]; min: number; max: number; practice: boolean;
}
export type RoomState = 'open' | 'waiting' | 'countdown' | 'playing' | 'ended';
export interface DropInfo { id: number; item: number; n: number; x: number; y: number; z: number }
export interface RoomRow { id: string; mode: ModeId; state: RoomState; n: number; max: number; host: string; variant?: string; specs: number }
export interface ShopRow { name: string; item: number; n: number; cost: [number, number]; cat: string; desc?: string; owned?: boolean }
export interface ResultRow { name: string; place: number; score: string; coins: number; won: boolean; you?: boolean }
export interface FriendRow { name: string; online: boolean; where?: string; look: Look }
export interface Me {
  id: number; name: string; coins: number; xp: number; look: Look; owned: string[]; created: string;
  /** Día por el que va su mundo de Supervivencia; 0 si no tiene. */
  solo: number;
}
/** `need` niveles para poder elegirla, `cost` niveles que gasta. */
export interface Offer { text: string; need: number; cost: number; lapis: number; ok: boolean; out?: Slot }
export interface Sidebar { title: string; lines: string[] }

export type S2C =
  | { t: 'hello'; me: Me; online: number }
  | { t: 'me'; me: Partial<Me> }
  | { t: 'kicked'; why: string }
  | { t: 'room'; r: RoomInfo }
  | { t: 'state'; state: RoomState; left?: number; practice?: boolean }
  | { t: 'join'; e: EntInfo } | { t: 'leave'; id: number }
  | { t: 'ent'; id: number; p: Partial<EntInfo> }
  | { t: 'set'; b: number[] }
  | { t: 'tp'; seq: number; x: number; y: number; z: number; yaw?: number; pitch?: number }
  | { t: 'vel'; x: number; y: number; z: number }
  | { t: 'inv'; s: Slot[]; armor: number; ax?: Extra }
  | { t: 'slot'; n: number }
  | { t: 'hp'; hp: number; abs: number; hurt?: boolean; food?: number; air?: number; fire?: boolean; /** Nivel de experiencia de Supervivencia y avance hasta el siguiente (0 a 1). */ lv?: number; xp?: number }
  /** Lo que ofrecen la mesa de encantamientos o el yunque con lo que hay dentro. */
  | { t: 'offers'; l: Offer[] }
  /** Hora del día (0 amanece, 0,5 anochece) y segundos que dura un día. */
  | { t: 'time'; v: number; len: number; day: number } | { t: 'dream' }
  | { t: 'furnace'; burn: number; cook: number }
  | { t: 'caps'; fly: boolean; build: boolean; pvp: boolean; creative: boolean; djump: number }
  | { t: 'spectate'; on: boolean; follow?: number }
  | { t: 'title'; a: string; b?: string; ms?: number; c?: string }
  | { t: 'bar'; text: string }
  | { t: 'side'; s: Sidebar | null }
  | { t: 'timer'; label: string; left: number; up?: boolean }
  | { t: 'swing'; id: number } | { t: 'hurt'; id: number; crit?: boolean } | { t: 'die'; id: number }
  | { t: 'fx'; k: string; x: number; y: number; z: number; d?: number }
  | { t: 'snd'; k: string }
  | { t: 'shot'; id: number; k: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; by: number }
  | { t: 'unshot'; id: number }
  | { t: 'drop'; d: DropInfo } | { t: 'undrop'; id: number; by?: number }
  | { t: 'open'; k: 'chest' | 'shop' | 'craft' | 'menu' | 'furnace' | 'enchant' | 'anvil'; title: string; s?: Slot[]; shop?: ShopRow[]; mode?: string }
  | { t: 'chest'; s: Slot[] } | { t: 'shut' }
  | { t: 'labels'; l: Label[] }
  | { t: 'zone'; x: number; z: number; r: number } 
  | { t: 'vote'; on: boolean; who?: string; theme?: string }
  | { t: 'end'; title: string; won: boolean; rows: ResultRow[]; mode: ModeId; practice: boolean; left: number }
  | { t: 'emote'; id: number; k: number }
  | { t: 'chat'; ch: 'global' | 'room' | 'party' | 'pm' | 'sys'; from?: string; to?: string; m: string; c?: string }
  | { t: 'toast'; m: string; k?: 'ok' | 'err' | 'info' | 'coin'; act?: { label: string; send: C2S } }
  | { t: 'rooms'; l: RoomRow[]; online: number; per: Record<string, number> }
  | { t: 'online'; n: number }
  | { t: 'friends'; l: FriendRow[]; inc: string[]; out: string[] }
  | { t: 'party'; leader: string; l: { name: string; online: boolean }[] }
  | { t: 'pong'; n: number };

// ---------- Mensajes binarios ----------
// Posiciones en coma fija 1/64: resolución de 1,6 cm y 14 bytes por entidad.
const Q = 64, TAU = Math.PI * 2;
const qa = (a: number) => Math.round((((a % TAU) + TAU) % TAU) / TAU * 255) & 255;
export interface MoveMsg { seq: number; x: number; y: number; z: number; yaw: number; pitch: number; flags: number; slot: number }
export function encodeMove(m: MoveMsg): ArrayBuffer {
  const d = new DataView(new ArrayBuffer(24));
  d.setUint8(0, 1); d.setUint8(1, m.seq);
  d.setFloat32(2, m.x); d.setFloat32(6, m.y); d.setFloat32(10, m.z);
  d.setFloat32(14, m.yaw); d.setInt16(18, Math.round(m.pitch * 10000)); d.setUint8(20, m.flags); d.setUint8(21, m.slot);
  return d.buffer;
}
export function decodeMove(b: Uint8Array): MoveMsg | null {
  if (b.byteLength !== 24 || b[0] !== 1) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const m = { seq: d.getUint8(1), x: d.getFloat32(2), y: d.getFloat32(6), z: d.getFloat32(10), yaw: d.getFloat32(14), pitch: d.getInt16(18) / 10000, flags: d.getUint8(20), slot: d.getUint8(21) };
  return Number.isFinite(m.x + m.y + m.z + m.yaw) && Math.abs(m.yaw) < 1e5 ? m : null;
}
export interface Snap { id: number; x: number; y: number; z: number; yaw: number; pitch: number; flags: number; held: number }
export function encodeSnap(time: number, list: Snap[]): Uint8Array {
  const d = new DataView(new ArrayBuffer(6 + list.length * 13));
  d.setUint8(0, 2); d.setUint32(1, time >>> 0); d.setUint8(5, list.length);
  let o = 6;
  for (const e of list) {
    d.setUint16(o, e.id); d.setInt16(o + 2, Math.round(e.x * Q)); d.setInt16(o + 4, Math.round(e.y * Q)); d.setInt16(o + 6, Math.round(e.z * Q));
    d.setUint8(o + 8, qa(e.yaw)); d.setInt8(o + 9, Math.round(e.pitch / (Math.PI / 2) * 127)); d.setUint8(o + 10, e.flags); d.setUint16(o + 11, e.held);
    o += 13;
  }
  return new Uint8Array(d.buffer);
}
export function decodeSnap(buf: ArrayBuffer): { time: number; list: Snap[] } {
  const d = new DataView(buf), n = d.getUint8(5), list: Snap[] = [];
  for (let i = 0, o = 6; i < n; i++, o += 13)
    list.push({ id: d.getUint16(o), x: d.getInt16(o + 2) / Q, y: d.getInt16(o + 4) / Q, z: d.getInt16(o + 6) / Q, yaw: d.getUint8(o + 8) / 255 * TAU, pitch: d.getInt8(o + 9) / 127 * (Math.PI / 2), flags: d.getUint8(o + 10), held: d.getUint16(o + 11) });
  return { time: d.getUint32(1), list };
}
