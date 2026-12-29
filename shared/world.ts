import { B, BASE, BLOCKS, LIQ, OPAQUE, SOLID, SPILL, hasFront, turned } from './blocks.ts';
import type { Rng } from './rng.ts';

export interface Hit { x: number; y: number; z: number; nx: number; ny: number; nz: number; dist: number; id: number }

/** Mundo voxel acotado. Fuera de los límites todo es aire. */
export class World {
  readonly sx: number; readonly sy: number; readonly sz: number;
  readonly data: Uint8Array;
  constructor(sx: number, sy: number, sz: number, data?: Uint8Array) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.data = data ?? new Uint8Array(sx * sy * sz);
  }
  inside(x: number, y: number, z: number) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }
  idx(x: number, y: number, z: number) { return (y * this.sz + z) * this.sx + x; }
  get(x: number, y: number, z: number) { return this.inside(x, y, z) ? this.data[(y * this.sz + z) * this.sx + x]! : 0; }
  set(x: number, y: number, z: number, id: number) { if (this.inside(x, y, z)) this.data[(y * this.sz + z) * this.sx + x] = id; }
  solid(x: number, y: number, z: number) { return SOLID[this.get(x, y, z)] === 1; }

  /** Altura del primer hueco libre sobre el bloque sólido más alto de la columna. */
  top(x: number, z: number, from = this.sy - 1) {
    for (let y = from; y >= 0; y--) if (this.solid(x, y, z)) return y + 1;
    return 0;
  }

  /** Gira cofres, hornos y calabazas de un mapa recién generado hacia el lado más despejado. */
  orient() {
    const front = Uint8Array.from(BLOCKS, (b) => (hasFront(b.id) ? 1 : 0));
    for (let i = 0; i < this.data.length; i++) if (front[this.data[i]!]) {
      const x = i % this.sx, z = Math.floor(i / this.sx) % this.sz, y = Math.floor(i / (this.sx * this.sz)); let best = 0, far = -1;
      for (const [f, dx, dz] of [[0, 0, 1], [2, 0, -1], [1, 1, 0], [3, -1, 0]] as const) { let n = 0; while (n < 5 && this.inside(x + dx * (n + 1), y, z + dz * (n + 1)) && !this.solid(x + dx * (n + 1), y, z + dz * (n + 1))) n++; if (n > far) { far = n; best = f; } }
      this.data[i] = turned(this.data[i]!, best);
    }
    return this;
  }

  // --- Herramientas de construcción de mapas ---
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, z, id);
  }
  /** Caja hueca: paredes, suelo y techo. */
  shell(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number, inner = 0) {
    this.fill(x0, y0, z0, x1, y1, z1, id);
    this.fill(x0 + 1, y0 + 1, z0 + 1, x1 - 1, y1 - 1, z1 - 1, inner);
  }
  walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number) {
    this.fill(x0, y0, z0, x1, y1, z0, id); this.fill(x0, y0, z1, x1, y1, z1, id);
    this.fill(x0, y0, z0, x0, y1, z1, id); this.fill(x1, y0, z0, x1, y1, z1, id);
  }
  disc(cx: number, y: number, cz: number, r: number, id: number) {
    const c = Math.ceil(r);
    for (let z = -c; z <= c; z++) for (let x = -c; x <= c; x++) if (x * x + z * z <= r * r) this.set(cx + x, y, cz + z, id);
  }
  /** Isla flotante con base rocosa irregular. La superficie queda en y. */
  island(cx: number, y: number, cz: number, r: number, rand: Rng, top: number = B.GRASS, mid: number = B.DIRT, low: number = B.STONE, depth = r * 1.1) {
    const c = Math.ceil(r) + 1, wob: number[] = Array.from({ length: 12 }, () => 0.86 + rand() * 0.24);
    for (let z = -c; z <= c; z++) for (let x = -c; x <= c; x++) {
      const a = ((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * 12, i = Math.floor(a), f = a - i;
      const rr = r * (wob[i]! * (1 - f) + wob[(i + 1) % 12]! * f), d = Math.hypot(x, z) / rr;
      if (d > 1) continue;
      const down = Math.max(1, Math.round((1 - d * d) * depth + rand() * 1.5));
      for (let k = 0; k <= down; k++) this.set(cx + x, y - k, cz + z, k === 0 ? top : k < 3 ? mid : low);
    }
  }
  tree(x: number, y: number, z: number, rand: Rng, log: number = B.LOG, leaves: number = B.LEAVES, h = rand.int(4, 6)) {
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy < 0 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === 1 || rand() < 0.5)) continue;
        if (!this.get(x + dx, y + h + dy, z + dz)) this.set(x + dx, y + h + dy, z + dz, leaves);
      }
    }
    for (let i = 0; i < h; i++) this.set(x, y + i, z, log);
  }
  spruce(x: number, y: number, z: number, rand: Rng) {
    const h = rand.int(7, 10);
    for (let dy = 2; dy <= h; dy++) {
      const r = dy === h ? 0 : Math.max(1, Math.min(3, Math.ceil((h - dy) / 2.4)) - ((h - dy) % 2 ? 1 : 0)); // Nunca 0 bajo la punta: el tronco no asoma.
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++)
        if (Math.abs(dx) + Math.abs(dz) <= r + 1 && !this.get(x + dx, y + dy, z + dz)) this.set(x + dx, y + dy, z + dz, B.SPRUCE_LEAVES);
    }
    for (let i = 0; i < h; i++) this.set(x, y + i, z, B.SPRUCE_LOG);
  }
}

/** Trazado de rayo voxel exacto (Amanatides & Woo), con cajas parciales. `wet` se detiene también en las fuentes de agua y lava. */
export function raycast(w: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, solidOnly = false, wet = false): Hit | null {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
  const tdx = Math.abs(1 / dx), tdy = Math.abs(1 / dy), tdz = Math.abs(1 / dz);
  let tx = dx ? ((sx > 0 ? x + 1 - ox : ox - x)) * tdx : Infinity;
  let ty = dy ? ((sy > 0 ? y + 1 - oy : oy - y)) * tdy : Infinity;
  let tz = dz ? ((sz > 0 ? z + 1 - oz : oz - z)) * tdz : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  while (t <= max) {
    const id = w.get(x, y, z), b = BLOCKS[id]!;
    if (id && b.shape !== 'none' && (LIQ[id] ? wet && !SPILL[id] : BASE[id] !== B.PORTAL) && (!solidOnly || b.solid)) {
      if (b.shape === 'box' || b.shape === 'cross') {
        const q = b.shape === 'cross' ? CROSS : b.hit ?? b.box;
        const h = rayBox(ox, oy, oz, dx, dy, dz, x + q[0], y + q[1], z + q[2], x + q[3], y + q[4], z + q[5]);
        if (h && h.t <= max) return { x, y, z, nx: h.nx, ny: h.ny, nz: h.nz, dist: h.t, id };
      } else return { x, y, z, nx, ny, nz, dist: t, id };
    }
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = nz = 0; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; ny = -sy; nx = nz = 0; }
    else { if (!Number.isFinite(tz)) return null; z += sz; t = tz; tz += tdz; nz = -sz; nx = ny = 0; }
  }
  return null;
}
const CROSS = [0.15, 0, 0.15, 0.85, 0.8, 0.85];

export function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  let tmin = -Infinity, tmax = Infinity, nx = 0, ny = 0, nz = 0;
  const axis = (o: number, d: number, a: number, b: number, ax: 0 | 1 | 2) => {
    if (d === 0) { if (o < a || o > b) tmax = -Infinity; return; }
    let t0 = (a - o) / d, t1 = (b - o) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (t0 > tmin) { tmin = t0; nx = ny = nz = 0; const s = -Math.sign(d); if (ax === 0) nx = s; else if (ax === 1) ny = s; else nz = s; }
    if (t1 < tmax) tmax = t1;
  };
  axis(ox, dx, x0, x1, 0); axis(oy, dy, y0, y1, 1); axis(oz, dz, z0, z1, 2);
  return tmax >= Math.max(tmin, 0) ? { t: Math.max(tmin, 0), nx, ny, nz } : null;
}
export const isOpaque = (id: number) => OPAQUE[id] === 1;
