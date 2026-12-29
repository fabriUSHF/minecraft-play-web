import { B, concrete, stained, wool } from '../blocks.ts';
import { PARKOUR_COURSES } from '../modes.ts';
import { rng, type Rng } from '../rng.ts';
import { World } from '../world.ts';
import type { GameMap, P3, P4 } from './types.ts';

/** Una pista: placa de salida, controles en orden y la secuencia de saltos (para validarla en las pruebas). */
export interface Course { id: string; start: P3; checks: P3[]; end: P3; floor: number; steps: P3[] }
export interface ParkourMap extends GameMap { courses: Course[] }
interface Style { gap: [number, number]; up: number; blocks: number[]; pad: number; deco: (w: World, x: number, y: number, z: number, r: Rng) => void; n: number; turn: number }

const STYLES: Style[] = [
  { gap: [2, 3], up: 0.35, blocks: [B.LEAVES, B.LOG, B.HAY, B.MOSSY_BRICKS, B.MELON], pad: B.GRASS, n: 36, turn: 1,
    deco: (w, x, y, z, r) => { w.island(x, y, z, 3.4, r, B.GRASS, B.DIRT, B.STONE, 4); w.tree(x, y + 1, z, r); } },
  { gap: [3, 4], up: 0.4, blocks: [B.STONE_BRICKS, B.TERRACOTTA, B.IRON_BLOCK, B.SANDSTONE, B.STONE_SLAB], pad: B.STONE_BRICKS, n: 42, turn: 2,
    deco: (w, x, y, z, r) => { for (let k = 0; k < 9; k++) w.disc(x, y - k, z, 2.6 - Math.abs(k - 4) * 0.35, r.chance(0.5) ? B.STONE : B.IRON_ORE); } },
  { gap: [3, 5], up: 0.42, blocks: [B.END_STONE, B.OBSIDIAN, stained('purple'), concrete('black'), B.FENCE], pad: B.OBSIDIAN, n: 48, turn: 3,
    deco: (w, x, y, z, r) => { const h = r.int(8, 18); for (let k = 0; k < h; k++) w.disc(x, y - 6 + k, z, 1.5, B.OBSIDIAN); w.set(x, y - 6 + h, z, B.GLOWSTONE); } },
];

export function parkourMap(): ParkourMap {
  const SX = 150, SZ = 150, w = new World(SX, 84, SZ), courses: Course[] = [], labels: GameMap['labels'] = [];
  const HX = 14, HY = 24, HZ = 75;
  w.island(HX, HY, HZ, 12, rng(5), B.GRASS, B.DIRT, B.STONE, 14); w.disc(HX, HY, HZ, 6, B.STONE_BRICKS); w.disc(HX, HY, HZ, 3, wool('lime'));
  STYLES.forEach((st, ci) => {
    const r = rng(101 + ci * 17), info = PARKOUR_COURSES[ci]!, z0 = 25 + ci * 50;
    // Pasarela desde la isla de inicio hasta la salida del circuito.
    for (let i = 0; i <= 60; i++) { const z = Math.round(HZ + (z0 - HZ) * i / 60); w.fill(HX + 6, HY, z - 1, HX + 8, HY, z + 1, B.SPRUCE_PLANKS); }
    w.fill(HX + 5, HY, z0 - 3, HX + 13, HY, z0 + 3, st.pad);
    const start: P3 = [HX + 12, HY + 1, z0]; w.set(...start, B.START_PLATE);
    labels.push({ x: HX + 12.5, y: HY + 4.3, z: z0 + 0.5, text: info.name, color: info.color, size: 1.2 }, { x: HX + 12.5, y: HY + 3.3, z: z0 + 0.5, text: info.level, color: '#ffffff', size: 0.7 });
    let x = HX + 13, y = HY, z = z0, dir = 1, lane = 0;
    const checks: P3[] = [], steps: P3[] = [[x, y, z]];
    for (let i = 1; i <= st.n; i++) {
      const last = i === st.n, pad = i % 12 === 0 || last;
      let gap = r.int(st.gap[0], st.gap[1]), dy = r.chance(st.up) ? 1 : r.chance(0.3) ? -1 : 0, dz = r.int(-st.turn, st.turn);
      if (dy > 0 && w.get(x, y, z) === B.STONE_SLAB) dy = 0; // Desde media losa no se sube un bloque.
      if (y > HY + 22) dy = Math.min(dy, 0); if (y < HY - 4) dy = Math.max(dy, 0);
      // Los bordes del carril obligan a girar.
      if (Math.abs(z + dz - (z0 + lane)) > 5) dz = -dz;
      if ((dir > 0 && x > SX - 22) || (dir < 0 && x < HX + 30)) { dir = -dir; lane += lane === 0 ? 11 : -22; dz = Math.sign(z0 + lane - z) * 3; gap = 2; dy = 0; }
      // Límites de salto comprobados con la física real en tests/parkour.test.ts.
      const max = dy > 0 ? 3.7 : dy < 0 ? 4.8 : 4.4;
      while (Math.hypot(gap, dz) > max) { if (Math.abs(dz) > 1) dz -= Math.sign(dz); else gap--; }
      x += gap * dir; y += dy; z += dz;
      if (pad) {
        const nx = x + dir; w.fill(Math.min(x, x + 2 * dir), y, z - 1, Math.max(x, x + 2 * dir), y, z + 1, last ? B.GOLD_BLOCK : st.pad);
        w.set(nx, y + 1, z, B.CHECKPOINT); checks.push([nx, y + 1, z]); steps.push([x, y, z]);
        w.set(nx, y + 1, z - 1, B.LANTERN);
        x += 2 * dir; steps.push([x, y, z]);
      } else {
        const id = r.pick(st.blocks); w.set(x, y, z, id); if (id === B.FENCE) w.set(x, y - 1, z, B.OBSIDIAN);
        steps.push([x, y, z]);
      }
      if (i % 5 === 2) { const s = r.chance(0.5) ? 1 : -1, bx = x, bz = z0 + s * 21; if (bz > 6 && bz < SZ - 6) st.deco(w, bx, y + r.int(-8, 2), bz, r); }
    }
    const end = checks.pop()!;
    labels.push({ x: end[0] + 0.5, y: end[1] + 2.8, z: end[2] + 0.5, text: 'META', color: '#ffd83d', size: 1.2 });
    checks.forEach((c, i) => labels.push({ x: c[0] + 0.5, y: c[1] + 2, z: c[2] + 0.5, text: `Control ${i + 1}`, color: '#fff2b8', size: 0.6 }));
    courses.push({ id: info.id, start, checks, end, floor: Math.min(...steps.map((s) => s[1])) - 6, steps });
  });
  const spawns: P4[] = [0, 1, 2, 3].map((i) => [HX - 2 + i, HY + 1, HZ + 0.5, -Math.PI / 2]);
  return { world: w, env: { sky: 'day', fog: 140, music: 'rush' }, spawns, labels, npcs: [], chests: [], courses, view: [HX + 6, HY + 14, 12, -2.35, -0.3] };
}
