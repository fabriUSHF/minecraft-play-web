export type Rng = (() => number) & { int(a: number, b: number): number; pick<T>(a: readonly T[]): T; chance(p: number): boolean; shuffle<T>(a: T[]): T[] };
/** mulberry32: pequeño, rápido y determinista. */
export function rng(seed: number): Rng {
  let s = seed >>> 0;
  const f = (() => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.pick = (a) => a[Math.floor(f() * a.length)]!;
  f.chance = (p) => f() < p;
  f.shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
    return a;
  };
  return f;
}
const hash = (x: number, z: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Ruido de valor 2D suavizado en [0,1]. */
export function noise2(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi, seed), b = hash(xi + 1, zi, seed), c = hash(xi, zi + 1, seed), d = hash(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, z: number, seed: number) =>
  noise2(x, z, seed) * 0.55 + noise2(x * 2.1, z * 2.1, seed + 1) * 0.3 + noise2(x * 4.3, z * 4.3, seed + 2) * 0.15;
/** Ruido de valor 3D suavizado en [0,1]. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const yi = Math.floor(y), f = y - yi, v = f * f * (3 - 2 * f), a = noise2(x, z, seed + yi * 131), b = noise2(x, z, seed + (yi + 1) * 131);
  return a + (b - a) * v;
}
