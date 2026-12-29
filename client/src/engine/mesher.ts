import { B, BLOCKS, LIQ, OPAQUE, SOLID, SPILL, brim, isPortal, type Box } from '../../../shared/blocks.ts';
import type { World } from '../../../shared/world.ts';
import type { Light } from './light.ts';
import { layerOf } from './textures.ts';

export const CHUNK = 16;
export interface MeshData { pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; lit: Uint8Array; idx: Uint32Array }
const TEX = BLOCKS.map((b) => (b.shape === 'none' ? [0, 0, 0, 0, 0, 0] : b.faces.map(layerOf)));
const PARTS = BLOCKS.map((b) => b.parts?.map((p) => ({ box: p.box, tex: Array(6).fill(layerOf(p.tex)) as number[] })));
/** Superficies naturales que se giran por celda para que no se note la cuadrícula. */
const SPIN = new Set(['grass_top', 'dirt', 'sand', 'red_sand', 'gravel', 'snow', 'stone', 'netherrack', 'end_stone', 'bedrock', 'soul_sand', 'nylium', 'wart_block'].map(layerOf));
const TINTED = new Set(['grass_top', 'tall_grass', 'leaves', 'spruce_leaves'].map(layerOf)), LEAFY = Uint8Array.from(BLOCKS, (b) => (b.key.includes('leaves') ? 1 : 0));
/** Los vértices con parte decimal en la capa se mecen con el viento; la capa se redondea al leerla. */
const SWAY = 0.3, RUSTLE = 0.1;
const h2 = (x: number, y: number, z = 0) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Manchas grandes de verde más seco o más fresco: −1 a 1. */
function meadow(x: number, z: number) { const n = (s: number) => { const X = Math.floor(x / s), Z = Math.floor(z / s), u = x / s - X, v = z / s - Z, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h2(X, Z, s) * (1 - a) + h2(X + 1, Z, s) * a) * (1 - b) + (h2(X, Z + 1, s) * (1 - a) + h2(X + 1, Z + 1, s) * a) * b; }; return (n(23) * 0.65 + n(7) * 0.35) * 2 - 1; }

/** Seis caras: normal, eje u y eje v. Las esquinas van en orden antihorario. */
const FACES: { n: [number, number, number]; c: [number, number, number][]; k: number }[] = [
  { n: [0, 1, 0], k: 1, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] }, { n: [0, -1, 0], k: 0.62, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], k: 0.86, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] }, { n: [0, 0, -1], k: 0.86, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
  { n: [1, 0, 0], k: 0.76, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] }, { n: [-1, 0, 0], k: 0.76, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
];
const AO = [0.5, 0.7, 0.86, 1];

class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; lit: number[] = []; idx: number[] = []; n = 0;
  done(): MeshData | null { return this.n ? { pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), uv: new Float32Array(this.uv), col: new Uint8Array(this.col), lit: new Uint8Array(this.lit), idx: new Uint32Array(this.idx) } : null; }
}

/** Malla de una columna de 16×16: solo caras visibles, con oclusión ambiental y luz suavizada por vértice. */
export function meshChunk(w: World, L: Light, cx: number, cz: number): { solid: MeshData | null; blend: MeshData | null } {
  const solid = new Buf(), blend = new Buf(), { sx, sy, sz, data } = w, x0 = cx * CHUNK, z0 = cz * CHUNK, x1 = Math.min(x0 + CHUNK, sx), z1 = Math.min(z0 + CHUNK, sz);
  const at = (x: number, y: number, z: number) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? -1 : (y * sz + z) * sx + x);
  const sky = (i: number) => (i < 0 ? 15 : L.sky[i]!), blk = (i: number) => (i < 0 ? 0 : L.blk[i]!), op = (i: number) => i >= 0 && OPAQUE[data[i]!] === 1;
  /** Altura del líquido en una esquina: la media de las cuatro celdas que la comparten, así la superficie baja en rampa. */
  const lip = (kind: number, x: number, y: number, z: number) => {
    let h = 0, n = 0; for (let a = -1; a < 1; a++) for (let c = -1; c < 1; c++) {
      const up = at(x + a, y + 1, z + c), j = at(x + a, y, z + c); if (up >= 0 && LIQ[data[up]!] === kind) return 1; if (j < 0) continue; const id = data[j]!;
      if (LIQ[id] === kind) { const k = SPILL[id] ? 1 : 10; h += brim(id) * k; n += k; } else if (!SOLID[id]) n++;
    } return n ? h / n : 0.875;
  };
  /** Agua y lava: tapa inclinada según las celdas vecinas y costados solo donde se ven. */
  const pool = (o: Buf, x: number, y: number, z: number, i: number, id: number) => {
    const kind = LIQ[id]!, hot = kind === 2, up = at(x, y + 1, z), deep = up >= 0 && LIQ[data[up]!] === kind, H = [lip(kind, x, y, z), lip(kind, x + 1, y, z), lip(kind, x, y, z + 1), lip(kind, x + 1, y, z + 1)];
    for (let fi = 0; fi < 6; fi++) {
      const f = FACES[fi]!, [nx, ny, nz] = f.n, ni = at(x + nx, y + ny, z + nz), nid = ni < 0 ? 0 : data[ni]!; if (ny > 0 ? deep : LIQ[nid] === kind || OPAQUE[nid] || ni < 0) continue; // En el borde sigue el mar abierto.
      const n = o.n, layer = TEX[id]![fi]!, s = Math.max(sky(i), ny > 0 ? sky(ni) : 0) * 17, l = hot ? 255 : Math.max(blk(i), ni < 0 ? 0 : blk(ni)) * 17, run = !ny && (SPILL[id]! > 0 || deep), k = f.k * 238, an = hot ? (run ? 140 : 115) : run ? 85 : 60;
      for (const c of f.c) { const yy = c[1] ? H[c[2] * 2 + c[0]]! : 0; o.pos.push(x + c[0], y + yy, z + c[2]); o.nor.push(nx * 127, ny * 127, nz * 127); o.col.push(k, k, k); o.lit.push(s, l, an, hot ? 255 : 0); o.uv.push(nx ? (nx > 0 ? 1 - c[2] : c[2]) : nz < 0 ? 1 - c[0] : c[0], ny ? (ny > 0 ? 1 - c[2] : c[2]) : yy, layer); }
      if (ny > 0 && Math.abs(H[0]! - H[3]!) < Math.abs(H[1]! - H[2]!)) o.idx.push(n + 1, n + 2, n + 3, n + 1, n + 3, n); else o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); o.n += 4;
    }
  };
  for (let y = 0; y < sy; y++) for (let z = z0; z < z1; z++) for (let x = x0, i = (y * sz + z) * sx + x0; x < x1; x++, i++) {
    const id = data[i]!; if (!id) continue;
    const b = BLOCKS[id]!; if (b.shape === 'none') continue;
    const o = b.blend ? blend : solid, glow = b.light ? 255 : 0, anim = id === B.PORTAL || isPortal(id) ? 255 : 0, m = meadow(x, z);
    if (LIQ[id]) { pool(o, x, y, z, i, id); continue; }
    if (b.shape === 'cross') {
      const s = sky(i) * 17, l = blk(i) * 17, crop = id >= B.WHEAT_0 && id <= B.WHEAT_2, jx = crop ? 0 : ((x * 7 + z * 13) % 5 - 2) * 0.05, jz = crop ? 0 : ((x * 11 + z * 5) % 5 - 2) * 0.05, t = TEX[id]![2]!, dy = crop ? -0.06 : 0, w = id === B.SAPLING || id === B.MUSHROOM || id === B.FIRE ? 0 : SWAY, c = TINTED.has(t) ? [240 + m * 15, 240, 226 - m * 20] : [240, 240, 240];
      for (const [ax, az, bx, bz] of [[0.15, 0.15, 0.85, 0.85], [0.85, 0.15, 0.15, 0.85]] as const) for (const f of [0, 1]) {
        const p = f ? [bx, bz, ax, az] : [ax, az, bx, bz], n = o.n;
        o.pos.push(x + p[0]! + jx, y + dy, z + p[1]! + jz, x + p[2]! + jx, y + dy, z + p[3]! + jz, x + p[2]! + jx, y + dy + 0.98, z + p[3]! + jz, x + p[0]! + jx, y + dy + 0.98, z + p[1]! + jz);
        for (let k = 0; k < 4; k++) { const d = k < 2 ? 0.82 : 1; o.nor.push(0, 127, 0); o.col.push(c[0]! * d, c[1]! * d, c[2]! * d); o.lit.push(s, glow || l, id === B.FIRE ? 180 : 0, glow); } o.uv.push(0, 0, t, 1, 0, t, 1, 1, t + w, 0, 1, t + w); o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); o.n += 4;
      }
      continue;
    }
    const box = (q: Box, tex: number[], full: boolean, loose = false) => {
      for (let fi = 0; fi < 6; fi++) {
        const f = FACES[fi]!, [nx, ny, nz] = f.n, ni = at(x + nx, y + ny, z + nz), nid = ni < 0 ? 0 : data[ni]!;
        const flush = full || (nx > 0 ? q[3] === 1 : nx < 0 ? q[0] === 0 : ny > 0 ? q[4] === 1 : ny < 0 ? q[1] === 0 : nz > 0 ? q[5] === 1 : q[2] === 0);
        if (flush && (OPAQUE[nid] || (!loose && nid === id && (b.blend || id === B.GLASS || !full)) || (ni < 0 && y + ny < 0))) continue;
        const n = o.n, ao: number[] = [], li = flush && ni >= 0 ? ni : i, ls = Math.max(sky(li), flush ? 0 : sky(ni)), lb = Math.max(blk(li), blk(i)), layer = tex[fi]!, spin = SPIN.has(layer) ? Math.floor(h2(x, y * 3 + fi, z) * (ny ? 4 : 2)) : 0;
        const tint = TINTED.has(layer) ? m : 0, r = 1 + tint * 0.07, bl = 1 - tint * 0.12, frac = LEAFY[id] ? RUSTLE : 0;
        for (const c of f.c) {
          o.pos.push(x + (c[0] ? q[3] : q[0]), y + (c[1] ? q[4] : q[1]), z + (c[2] ? q[5] : q[2])); o.nor.push(nx * 127, ny * 127, nz * 127);
          let a = 3, s = ls * 17, l = lb * 17;
          if (full) { // Oclusión y suavizado con las tres celdas vecinas de la esquina.
            const dx = c[0] * 2 - 1, dy = c[1] * 2 - 1, dz = c[2] * 2 - 1, X = x + nx, Y = y + ny, Z = z + nz;
            const e1 = nx ? at(X, Y + dy, Z) : at(X + dx, Y, Z), e2 = nz ? at(X, Y + dy, Z) : at(X, Y, Z + dz), e3 = nx ? at(X, Y + dy, Z + dz) : ny ? at(X + dx, Y, Z + dz) : at(X + dx, Y + dy, Z);
            const s1 = op(e1), s2 = op(e2), s3 = op(e3); a = s1 && s2 ? 0 : 3 - (s1 ? 1 : 0) - (s2 ? 1 : 0) - (s3 ? 1 : 0);
            let ss = ls, sl = lb, k = 1; if (!s1) { ss += sky(e1); sl += blk(e1); k++; } if (!s2) { ss += sky(e2); sl += blk(e2); k++; } if (!s3 && !(s1 && s2)) { ss += sky(e3); sl += blk(e3); k++; } s = ss / k * 17; l = sl / k * 17;
          }
          ao.push(a); const k = AO[a]! * f.k * 238; o.col.push(Math.min(255, k * r), k, k * bl); o.lit.push(s, glow || l, anim, glow);
          let u = nx ? (nx > 0 ? 1 - (c[2] ? q[5] : q[2]) : c[2] ? q[5] : q[2]) : nz < 0 ? 1 - (c[0] ? q[3] : q[0]) : c[0] ? q[3] : q[0], v = ny ? (ny > 0 ? 1 - (c[2] ? q[5] : q[2]) : c[2] ? q[5] : q[2]) : c[1] ? q[4] : q[1];
          if (spin) { if (ny) { if (spin & 1) { const t = u; u = v; v = 1 - t; } if (spin & 2) { u = 1 - u; v = 1 - v; } } else u = 1 - u; }
          o.uv.push(u, v, layer + frac);
        }
        if (ao[0]! + ao[2]! < ao[1]! + ao[3]!) o.idx.push(n + 1, n + 2, n + 3, n + 1, n + 3, n); else o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
        o.n += 4;
      }
    };
    box(b.box, TEX[id]!, b.shape === 'cube'); for (const p of PARTS[id] ?? []) box(p.box, p.tex, false, true);
    // La valla tiende travesaños hacia las vallas y bloques vecinos.
    if (id === B.FENCE) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const j = at(x + dx, y, z + dz), nid = j < 0 ? 0 : data[j]!; if (nid !== B.FENCE && !OPAQUE[nid]) continue; for (const y0 of [0.375, 0.75]) box([dx > 0 ? 0.6875 : dx < 0 ? 0 : 0.4375, y0, dz > 0 ? 0.6875 : dz < 0 ? 0 : 0.4375, dx > 0 ? 1 : dx < 0 ? 0.3125 : 0.5625, y0 + 0.1875, dz > 0 ? 1 : dz < 0 ? 0.3125 : 0.5625], TEX[id]!, false); }
  }
  return { solid: solid.done(), blend: blend.done() };
}
