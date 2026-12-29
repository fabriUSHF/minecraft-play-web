import { B, BLOCKS, OPAQUE } from '../../../shared/blocks.ts';
import type { World } from '../../../shared/world.ts';
import type { Light } from './light.ts';
import { layerOf } from './textures.ts';

export const CHUNK = 16;
export interface MeshData { pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; lit: Uint8Array; idx: Uint32Array }
const TEX = BLOCKS.map((b) => (b.shape === 'none' ? [0, 0, 0] : b.tex.map(layerOf)));

/** Seis caras: normal, eje u y eje v. Las esquinas van en orden antihorario. */
const FACES: { n: [number, number, number]; c: [number, number, number][]; t: 0 | 1 | 2; k: number }[] = [
  { n: [0, 1, 0], t: 0, k: 1, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] }, { n: [0, -1, 0], t: 2, k: 0.62, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], t: 1, k: 0.86, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] }, { n: [0, 0, -1], t: 1, k: 0.86, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
  { n: [1, 0, 0], t: 1, k: 0.76, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] }, { n: [-1, 0, 0], t: 1, k: 0.76, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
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
  for (let y = 0; y < sy; y++) for (let z = z0; z < z1; z++) for (let x = x0, i = (y * sz + z) * sx + x0; x < x1; x++, i++) {
    const id = data[i]!; if (!id) continue;
    const b = BLOCKS[id]!; if (b.shape === 'none') continue;
    const o = b.blend ? blend : solid, tex = TEX[id]!, glow = b.light ? 255 : 0, anim = id === B.PORTAL ? 255 : id === B.WATER ? 60 : 0;
    if (b.shape === 'cross') {
      const s = sky(i) * 17, l = blk(i) * 17, jx = ((x * 7 + z * 13) % 5 - 2) * 0.05, jz = ((x * 11 + z * 5) % 5 - 2) * 0.05;
      for (const [ax, az, bx, bz] of [[0.15, 0.15, 0.85, 0.85], [0.85, 0.15, 0.15, 0.85]] as const) for (const f of [0, 1]) {
        const p = f ? [bx, bz, ax, az] : [ax, az, bx, bz], n = o.n;
        o.pos.push(x + p[0]! + jx, y, z + p[1]! + jz, x + p[2]! + jx, y, z + p[3]! + jz, x + p[2]! + jx, y + 0.95, z + p[3]! + jz, x + p[0]! + jx, y + 0.95, z + p[1]! + jz);
        for (let k = 0; k < 4; k++) { o.nor.push(0, 127, 0); o.col.push(240, 240, 240); o.lit.push(s, l, 0, 0); } o.uv.push(0, 0, tex[1]!, 1, 0, tex[1]!, 1, 1, tex[1]!, 0, 1, tex[1]!); o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); o.n += 4;
      }
      continue;
    }
    const q = b.box, full = b.shape === 'cube';
    for (const f of FACES) {
      const [nx, ny, nz] = f.n, ni = at(x + nx, y + ny, z + nz), nid = ni < 0 ? 0 : data[ni]!;
      const flush = full || (nx > 0 ? q[3] === 1 : nx < 0 ? q[0] === 0 : ny > 0 ? q[4] === 1 : ny < 0 ? q[1] === 0 : nz > 0 ? q[5] === 1 : q[2] === 0);
      if (flush && (OPAQUE[nid] || (nid === id && (b.blend || id === B.GLASS || !full)) || (ni < 0 && y + ny < 0))) continue;
      if (id === B.WATER && nid === B.WATER) continue;
      const n = o.n, ao: number[] = [], li = flush && ni >= 0 ? ni : i, ls = Math.max(sky(li), flush ? 0 : sky(ni)), lb = Math.max(blk(li), blk(i));
      for (const c of f.c) {
        o.pos.push(x + (c[0] ? q[3] : q[0]), y + (c[1] ? q[4] : q[1]), z + (c[2] ? q[5] : q[2])); o.nor.push(nx * 127, ny * 127, nz * 127);
        let a = 3, s = ls * 17, l = lb * 17;
        if (full) { // Oclusión y suavizado con las tres celdas vecinas de la esquina.
          const dx = c[0] * 2 - 1, dy = c[1] * 2 - 1, dz = c[2] * 2 - 1, X = x + nx, Y = y + ny, Z = z + nz;
          const e1 = nx ? at(X, Y + dy, Z) : at(X + dx, Y, Z), e2 = nz ? at(X, Y + dy, Z) : at(X, Y, Z + dz), e3 = nx ? at(X, Y + dy, Z + dz) : ny ? at(X + dx, Y, Z + dz) : at(X + dx, Y + dy, Z);
          const s1 = op(e1), s2 = op(e2), s3 = op(e3); a = s1 && s2 ? 0 : 3 - (s1 ? 1 : 0) - (s2 ? 1 : 0) - (s3 ? 1 : 0);
          let ss = ls, sl = lb, m = 1; if (!s1) { ss += sky(e1); sl += blk(e1); m++; } if (!s2) { ss += sky(e2); sl += blk(e2); m++; } if (!s3 && !(s1 && s2)) { ss += sky(e3); sl += blk(e3); m++; } s = ss / m * 17; l = sl / m * 17;
        }
        ao.push(a); const k = AO[a]! * f.k * 255; o.col.push(k, k, k); o.lit.push(s, glow || l, anim, glow);
        const u = nx ? (nx > 0 ? 1 - (c[2] ? q[5] : q[2]) : c[2] ? q[5] : q[2]) : nz < 0 ? 1 - (c[0] ? q[3] : q[0]) : c[0] ? q[3] : q[0], v = ny ? (ny > 0 ? 1 - (c[2] ? q[5] : q[2]) : c[2] ? q[5] : q[2]) : c[1] ? q[4] : q[1];
        o.uv.push(u, v, tex[f.t]!);
      }
      if (ao[0]! + ao[2]! < ao[1]! + ao[3]!) o.idx.push(n + 1, n + 2, n + 3, n + 1, n + 3, n); else o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      o.n += 4;
    }
  }
  return { solid: solid.done(), blend: blend.done() };
}
