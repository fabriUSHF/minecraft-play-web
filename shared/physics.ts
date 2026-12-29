import { B, BLOCKS, LIQ, SOLID, SPILL } from './blocks.ts';
import type { World } from './world.ts';

export const WIDTH = 0.6, HEIGHT = 1.8, EYE = 1.62, EYE_SNEAK = 1.4;
export const GRAVITY = 32, JUMP = 9, WALK = 4.32, SPRINT = 5.7, SPRINT_AIR = 7.1, SNEAK = 1.35, FLY = 11;
export const STEP = 0.6;
const H = WIDTH / 2, EPS = 1e-4;

export interface Body {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  ground: boolean; water: boolean; lava: boolean; sneak: boolean; fly: boolean;
  /** Bloque bajo los pies tras el último paso. */
  under: number;
}
export const newBody = (x = 0, y = 0, z = 0): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, ground: false, water: false, lava: false, sneak: false, fly: false, under: 0 });
export interface Input { fwd: number; side: number; jump: boolean; sneak: boolean; sprint: boolean; yaw: number }

/** ¿La caja choca con algún bloque sólido? */
export function collides(w: World, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  for (let y = Math.floor(y0); y <= Math.floor(y1); y++)
    for (let z = Math.floor(z0); z <= Math.floor(z1); z++)
      for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
        const id = w.get(x, y, z);
        if (!SOLID[id]) continue;
        const b = BLOCKS[id]!.box;
        if (x + b[0] < x1 && x + b[3] > x0 && y + b[1] < y1 && y + b[4] > y0 && z + b[2] < z1 && z + b[5] > z0) return true;
      }
  return false;
}
export const bodyCollides = (w: World, x: number, y: number, z: number, h = HEIGHT, shrink = 0) =>
  collides(w, x - H + shrink, y + shrink, z - H + shrink, x + H - shrink, y + h - shrink, z + H - shrink);
export const onGround = (w: World, x: number, y: number, z: number, tol = 0.08) =>
  collides(w, x - H, y - tol, z - H, x + H, y + 0.02, z + H);

/** Desplaza en un eje hasta tocar; devuelve el desplazamiento aplicado. */
function sweep(w: World, b: Body, axis: 'x' | 'y' | 'z', d: number, h: number): number {
  if (!d) return 0;
  const s = Math.sign(d);
  let left = Math.abs(d), done = 0;
  while (left > 0) {
    const q = Math.min(left, 0.45);
    const nx = b.x + (axis === 'x' ? s * (done + q) : 0), ny = b.y + (axis === 'y' ? s * (done + q) : 0), nz = b.z + (axis === 'z' ? s * (done + q) : 0);
    if (bodyCollides(w, nx, ny, nz, h, EPS)) {
      let lo = 0, hi = q;
      for (let i = 0; i < 14; i++) {
        const m = (lo + hi) / 2, t = s * (done + m);
        if (bodyCollides(w, b.x + (axis === 'x' ? t : 0), b.y + (axis === 'y' ? t : 0), b.z + (axis === 'z' ? t : 0), h, EPS)) hi = m; else lo = m;
      }
      done += lo;
      break;
    }
    done += q; left -= q;
  }
  b[axis] += s * done;
  return s * done;
}

/** Hacia dónde empuja la corriente en una celda de agua o lava: vector unitario o cero. */
export function current(w: World, x: number, y: number, z: number): [number, number] {
  const id = w.get(x, y, z), k = LIQ[id]!, own = SPILL[id]! & 7; let fx = 0, fz = 0; if (!k) return [0, 0];
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const n = w.get(x + a, y, z + b); if (LIQ[n] === k) { const d = (SPILL[n]! & 7) - own; fx += a * d; fz += b * d; } else if (!SOLID[n] && LIQ[w.get(x + a, y - 1, z + b)] === k) { fx += a; fz += b; } }
  const l = Math.hypot(fx, fz); return l ? [fx / l, fz / l] : [0, 0];
}

/** Un paso de física. El cliente lo ejecuta a 60 Hz; el servidor lo reutiliza para criaturas y pruebas. */
export function step(w: World, b: Body, inp: Input, dt: number, speedMul = 1): void {
  b.sneak = inp.sneak && !b.fly;
  const cx = Math.floor(b.x), cy = Math.floor(b.y + 0.3), cz = Math.floor(b.z), liq = LIQ[w.get(cx, cy, cz)]!;
  b.water = liq > 0; b.lava = liq === 2;
  let max = b.fly ? FLY * (inp.sprint ? 1.6 : 1) : b.sneak ? SNEAK : inp.sprint ? (b.ground ? SPRINT : SPRINT_AIR) : WALK;
  if (b.water && !b.fly) max *= b.lava ? 0.32 : 0.55; else if (b.ground && b.under === B.SOUL_SAND) max *= 0.55;
  max *= speedMul;
  const len = Math.hypot(inp.fwd, inp.side) || 1, f = inp.fwd / len, s = inp.side / len;
  const sin = Math.sin(inp.yaw), cos = Math.cos(inp.yaw);
  let tx = (-sin * f + cos * s) * max, tz = (-cos * f - sin * s) * max;
  const moving = !!(inp.fwd || inp.side);
  if (liq && !b.fly) { const c = current(w, cx, cy, cz), q = b.lava ? 0.5 : 1.5; tx += c[0] * q; tz += c[1] * q; }
  // En el aire se conserva la inercia (empujones, almohadillas de salto).
  const acc = b.fly ? 9 : b.ground ? (b.under === B.ICE ? 2.5 : 16) : moving ? 4.5 : 0.9;
  const k = 1 - Math.exp(-acc * dt);
  b.vx += (tx - b.vx) * k; b.vz += (tz - b.vz) * k;

  if (b.fly) {
    const ty = ((inp.jump ? 1 : 0) - (inp.sneak ? 1 : 0)) * 9;
    b.vy += (ty - b.vy) * (1 - Math.exp(-10 * dt));
  } else if (b.water) {
    b.vy += ((inp.jump ? (b.lava ? 2.4 : 4.2) : b.lava ? -1.2 : -2.2) - b.vy) * (1 - Math.exp(-5 * dt));
    // Impulso para salir del agua al tocar una orilla.
    if (inp.jump && moving && bodyCollides(w, b.x + Math.sign(tx) * 0.1, b.y, b.z + Math.sign(tz) * 0.1)) b.vy = Math.max(b.vy, 6);
  } else {
    if (inp.jump && b.ground) {
      b.vy = JUMP; b.ground = false;
      if (inp.sprint && inp.fwd > 0) { b.vx = tx / max * SPRINT_AIR * speedMul; b.vz = tz / max * SPRINT_AIR * speedMul; }
    }
    b.vy = Math.max(b.vy - GRAVITY * dt, -60);
  }

  let dx = b.vx * dt, dz = b.vz * dt;
  const dy = b.vy * dt, h = HEIGHT;
  // Agachado no se cae del borde: clave para construir puentes.
  if (b.sneak && b.ground) {
    const safe = (ox: number, oz: number) => collides(w, b.x + ox - H, b.y - STEP, b.z + oz - H, b.x + ox + H, b.y - EPS, b.z + oz + H);
    while (dx && !safe(dx, 0)) dx = Math.abs(dx) < 0.02 ? 0 : dx - Math.sign(dx) * 0.02;
    while (dz && !safe(0, dz)) dz = Math.abs(dz) < 0.02 ? 0 : dz - Math.sign(dz) * 0.02;
    while (dx && dz && !safe(dx, dz)) { dx = Math.abs(dx) < 0.02 ? 0 : dx - Math.sign(dx) * 0.02; dz = Math.abs(dz) < 0.02 ? 0 : dz - Math.sign(dz) * 0.02; }
  }
  const wasGround = b.ground;
  const my = sweep(w, b, 'y', dy, h);
  const landed = dy < 0 && my > dy + 1e-7;
  if (Math.abs(my - dy) > 1e-7) {
    if (landed && b.vy < -7 && !b.sneak && w.get(Math.floor(b.x), Math.floor(b.y - 0.1), Math.floor(b.z)) === B.SLIME) b.vy = -b.vy * 0.88;
    else b.vy = 0;
  }
  b.ground = landed && b.vy <= 0;
  const x0 = b.x, z0 = b.z, y0 = b.y;
  let mx = sweep(w, b, 'x', dx, h), mz = sweep(w, b, 'z', dz, h);
  if ((Math.abs(mx - dx) > 1e-6 || Math.abs(mz - dz) > 1e-6) && (b.ground || wasGround) && !b.fly) {
    // Subir escalones bajos (losas) sin saltar.
    const flat = { x: b.x, y: b.y, z: b.z };
    b.x = x0; b.z = z0;
    const up = sweep(w, b, 'y', STEP, h);
    const ux = sweep(w, b, 'x', dx, h), uz = sweep(w, b, 'z', dz, h);
    sweep(w, b, 'y', -up, h);
    if (ux * ux + uz * uz > mx * mx + mz * mz + 1e-8) { mx = ux; mz = uz; b.ground = true; }
    else { b.x = flat.x; b.y = flat.y; b.z = flat.z; }
  }
  if (Math.abs(mx - dx) > 1e-6) b.vx = 0;
  if (Math.abs(mz - dz) > 1e-6) b.vz = 0;
  if (b.fly && b.ground) b.y = Math.max(b.y, y0);
  b.under = w.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)) || (b.ground ? groundBlock(w, b) : 0);
}

/** Bloque sólido que sostiene al cuerpo, aunque pise solo una esquina. */
export function groundBlock(w: World, b: { x: number; y: number; z: number }): number {
  for (const [x, , z] of supports(b.x, b.y, b.z)) { const id = w.get(x, Math.floor(b.y - 0.2), z); if (SOLID[id]) return id; }
  return 0;
}
/** Celdas (hasta 4) bajo los pies. */
export function supports(px: number, py: number, pz: number): [number, number, number][] {
  const y = Math.floor(py - 0.1), out: [number, number, number][] = [];
  for (let x = Math.floor(px - H + 0.001); x <= Math.floor(px + H - 0.001); x++)
    for (let z = Math.floor(pz - H + 0.001); z <= Math.floor(pz + H - 0.001); z++) out.push([x, y, z]);
  return out;
}
/** Vector de mirada. yaw 0 mira a -Z; pitch positivo mira arriba. */
export const lookDir = (yaw: number, pitch: number): [number, number, number] =>
  [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
