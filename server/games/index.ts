import type { GameId } from '../../shared/modes.ts';
import type { Room, RoomHost, RoomOpts } from '../room.ts';
import { Bedwars } from './bedwars.ts';
import { Bridge } from './bridge.ts';
import { BuildBattle } from './build.ts';
import { Skywars, Spleef, Survival, TntRun } from './ffa.ts';
import { Murder } from './murder.ts';
import { OneBlock } from './oneblock.ts';
import { Solo } from './solo.ts';
import { Parkour } from './parkour.ts';

/** Para añadir un minijuego: clase que hereda de Room, entrada aquí y ficha en shared/modes.ts. */
export const GAMES: Record<GameId, new (hub: RoomHost, o: RoomOpts) => Room> = {
  bedwars: Bedwars, skywars: Skywars, tntrun: TntRun, spleef: Spleef, build: BuildBattle, parkour: Parkour, murder: Murder, bridge: Bridge, survival: Survival, oneblock: OneBlock, solo: Solo,
};
export { Lobby } from './lobby.ts';
