import * as THREE from 'three';
import { BLOCKS, SOLID } from '../../../shared/blocks.ts';
import type { World } from '../../../shared/world.ts';
import { sample } from './textures.ts';

const MAX = 900;
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s: number; g: number; c: THREE.Color; grow: number }
const FW = ['#ff5a4d', '#ffd83d', '#5b8cff', '#66d94c', '#ff8ad0', '#7fe8dc', '#e2a5ff', '#ffffff'];

/** Cubitos instanciados: un solo dibujo para todas las partículas. */
export class Particles {
  readonly mesh: THREE.InstancedMesh; private l: P[] = []; private m = new THREE.Matrix4(); private c = new THREE.Color();
  constructor() { this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.setColorAt(0, new THREE.Color()); }
  clear() { this.l = []; this.mesh.count = 0; }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s: number, g: number, c: string | [number, number, number], grow = -1) { if (this.l.length >= MAX) this.l.splice(0, 40); const col = new THREE.Color(); if (typeof c === 'string') col.set(c); else col.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); this.l.push({ x, y, z, vx, vy, vz, t: 0, life, s, g, c: col, grow }); }
  private rnd(k = 1) { return (Math.random() - 0.5) * 2 * k; }
  block(id: number, x: number, y: number, z: number, n = 18, spread = 0.45) { const b = BLOCKS[id]; if (!b || b.shape === 'none') return; for (let i = 0; i < n; i++) this.add(x + this.rnd(spread), y + this.rnd(spread), z + this.rnd(spread), this.rnd(1.8), 1 + Math.random() * 2.6, this.rnd(1.8), 0.4 + Math.random() * 0.5, 0.07 + Math.random() * 0.07, 16, sample(b.tex[1], Math.random)); }
  burst(k: string, x: number, y: number, z: number, d = 0) {
    switch (k) {
      case 'boom': for (let i = 0; i < 50; i++) this.add(x + this.rnd(d * 0.5), y + this.rnd(d * 0.5), z + this.rnd(d * 0.5), this.rnd(6), this.rnd(5) + 2, this.rnd(6), 0.4 + Math.random() * 0.6, 0.25 + Math.random() * 0.4, -1, i % 3 ? (i % 2 ? '#8a8a8a' : '#e9e9e9') : i % 2 ? '#ffb03a' : '#ff6a2a'); break;
      case 'firework': { const c = FW[d % 8]!, c2 = FW[(d + 3) % 8]!; for (let i = 0; i < 90; i++) { const a = Math.random() * 6.28, b = Math.acos(this.rnd()), v = 6 + Math.random() * 2; this.add(x, y, z, Math.sin(b) * Math.cos(a) * v, Math.cos(b) * v, Math.sin(b) * Math.sin(a) * v, 0.9 + Math.random() * 0.6, 0.13, 3.5, i % 3 ? c : c2); } break; }
      case 'poof': case 'pearl': case 'pad': for (let i = 0; i < 16; i++) this.add(x + this.rnd(0.4), y + this.rnd(0.4) + 0.1, z + this.rnd(0.4), this.rnd(1.6), Math.random() * 2, this.rnd(1.6), 0.4 + Math.random() * 0.4, 0.14, -1, k === 'pearl' ? '#7ae0c8' : k === 'pad' ? '#8fe070' : '#eeeeee'); break;
      case 'burn': for (let i = 0; i < 9; i++) this.add(x + this.rnd(0.35), y + this.rnd(0.7), z + this.rnd(0.35), this.rnd(0.4), 1.2 + Math.random(), this.rnd(0.4), 0.6, 0.12, -1, i % 2 ? '#ffb03a' : '#ff5a2a'); break;
      case 'fizz': for (let i = 0; i < 14; i++) this.add(x + this.rnd(0.4), y + 0.3 + this.rnd(0.2), z + this.rnd(0.4), this.rnd(0.5), 1 + Math.random() * 1.2, this.rnd(0.5), 0.7, 0.15, -0.5, i % 2 ? '#d8d8d8' : '#8a8a8a'); break;
      case 'splash': for (let i = 0; i < 16; i++) this.add(x + this.rnd(0.4), y + 0.4, z + this.rnd(0.4), this.rnd(1.6), 1.6 + Math.random() * 2, this.rnd(1.6), 0.5, 0.08, 12, i % 2 ? '#5b9af0' : '#a8ccff'); break;
      case 'lava': case 'ignite': for (let i = 0; i < 14; i++) this.add(x + this.rnd(0.35), y + 0.2 + this.rnd(0.2), z + this.rnd(0.35), this.rnd(0.9), 1.4 + Math.random() * 1.8, this.rnd(0.9), 0.6, 0.09, k === 'lava' ? 9 : -0.5, i % 2 ? '#ffb03a' : '#ff6a1a'); break;
      case 'enchant': for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = 1.2 + Math.random(); this.add(x + Math.cos(a) * r, y + Math.random() * 1.6, z + Math.sin(a) * r, -Math.cos(a) * r * 1.3, 0.3, -Math.sin(a) * r * 1.3, 0.9, 0.08, 0, i % 3 ? '#b98aff' : '#ffffff'); } break;
      case 'anvil': for (let i = 0; i < 16; i++) this.add(x + this.rnd(0.3), y + 0.6, z + this.rnd(0.3), this.rnd(3), 1.5 + Math.random() * 2, this.rnd(3), 0.4, 0.06, 12, i % 2 ? '#ffe08a' : '#ffffff'); break;
      case 'grow': for (let i = 0; i < 12; i++) this.add(x + this.rnd(0.45), y + this.rnd(0.4), z + this.rnd(0.45), 0, 0.5 + Math.random() * 0.5, 0, 0.8, 0.08, 0, i % 2 ? '#8ff06a' : '#d4ffc2'); break;
      case 'fuse': for (let i = 0; i < 8; i++) this.add(x + this.rnd(0.2), y + 0.3, z + this.rnd(0.2), this.rnd(1), 1 + Math.random(), this.rnd(1), 0.5, 0.08, 2, '#ffe08a'); break;
      case 'crit': for (let i = 0; i < 10; i++) this.add(x + this.rnd(0.3), y + this.rnd(0.5), z + this.rnd(0.3), this.rnd(3), this.rnd(3), this.rnd(3), 0.35, 0.07, 4, '#ffe88a'); break;
      case 'blood': for (let i = 0; i < 26; i++) this.add(x, y, z, this.rnd(2.4), Math.random() * 3.4, this.rnd(2.4), 0.8, 0.09, 15, i % 2 ? '#a51a1a' : '#6d1010'); break;
      case 'note': this.add(x, y, z, 0, 1.1, 0, 0.9, 0.24, 0, FW[d % 8]!); this.add(x + 0.14, y + 0.24, z, 0, 1.1, 0, 0.9, 0.09, 0, FW[d % 8]!); break;
      case 'chest': for (let i = 0; i < 8; i++) this.add(x + this.rnd(0.35), y + 0.5, z + this.rnd(0.35), this.rnd(0.5), 1 + Math.random(), this.rnd(0.5), 0.6, 0.06, 1, '#ffd34a'); break;
      case 'bell': for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28; this.add(x, y, z, Math.cos(a) * 3, 0, Math.sin(a) * 3, 0.5, 0.08, 0, '#ffe88a'); } break;
    }
  }
  trail(k: string, x: number, y: number, z: number) {
    const hue = performance.now() / 6 % 360, c = { smoke: '#9a9a9a', flame: Math.random() < 0.5 ? '#ffb03a' : '#ff5a2a', hearts: '#ff5a8a', snow: '#ffffff', rainbow: `hsl(${Math.round(hue)},90%,60%)` }[k]; if (!c) return;
    this.add(x + this.rnd(0.2), y + 0.1 + Math.random() * 0.3, z + this.rnd(0.2), this.rnd(0.25), k === 'snow' ? -0.2 : 0.5 + Math.random() * 0.4, this.rnd(0.25), 0.8, k === 'hearts' ? 0.13 : 0.1, 0, c);
  }
  update(dt: number, w: World | null) {
    let n = 0; const keep: P[] = [];
    for (const p of this.l) {
      p.t += dt; if (p.t >= p.life) continue; p.vy -= p.g * dt; const ny = p.y + p.vy * dt;
      if (w && p.g > 5 && SOLID[w.get(Math.floor(p.x), Math.floor(ny - 0.03), Math.floor(p.z))]) { p.vy = 0; p.vx *= 0.7; p.vz *= 0.7; } else p.y = ny;
      p.x += p.vx * dt; p.z += p.vz * dt; if (p.g <= 0) { p.vx *= 1 - dt * 2.5; p.vy *= 1 - dt * 2.5; p.vz *= 1 - dt * 2.5; }
      const s = p.s * Math.min(1, (1 - p.t / p.life) * 2.2); this.m.makeScale(s, s, s).setPosition(p.x, p.y, p.z); this.mesh.setMatrixAt(n, this.m); this.mesh.setColorAt(n, this.c.copy(p.c)); n++; keep.push(p);
    }
    this.l = keep; this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
