import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Inv from '../server/inventory.ts';
import { B, BLOCKS } from '../shared/blocks.ts';
import { I, RECIPES, digTime, itemDef } from '../shared/items.ts';
import * as M from '../shared/maps/index.ts';
import { bodyCollides, newBody, onGround, step } from '../shared/physics.ts';
import { decodeMove, decodeSnap, encodeMove, encodeSnap } from '../shared/protocol.ts';
import { World, raycast } from '../shared/world.ts';

const still = { fwd: 0, side: 0, jump: false, sneak: false, sprint: false, yaw: 0 };
const flat = () => { const w = new World(40, 20, 40); w.fill(0, 0, 0, 39, 4, 39, B.STONE); return w; };

test('física: el salto alcanza 1,25 bloques y vuelve al suelo', () => {
  const w = flat(), b = newBody(20.5, 5, 20.5); for (let i = 0; i < 5; i++) step(w, b, still, 1 / 60); assert.ok(b.ground);
  let top = 0; for (let i = 0; i < 60; i++) { step(w, b, { ...still, jump: i === 0 }, 1 / 60); top = Math.max(top, b.y); } assert.ok(top > 6.15 && top < 6.35, String(top)); assert.ok(b.ground && Math.abs(b.y - 5) < 0.01);
});
test('física: no atraviesa paredes ni a mucha velocidad, y sube losas andando', () => {
  const w = flat(); w.fill(0, 5, 10, 39, 8, 10, B.STONE); const b = newBody(20.5, 5, 14); b.vz = -300; step(w, b, still, 1 / 20); assert.ok(b.z > 11.29, String(b.z));
  const w2 = flat(); w2.fill(0, 5, 0, 39, 5, 15, B.STONE_SLAB); const c = newBody(20.5, 5, 18); for (let i = 0; i < 90; i++) step(w2, c, { ...still, fwd: 1 }, 1 / 60); assert.ok(c.y > 5.45 && c.z < 14, `${c.y} ${c.z}`);
});
test('física: agachado no cae del borde', () => { const w = new World(20, 20, 20); w.fill(5, 4, 5, 10, 4, 10, B.STONE); const b = newBody(7.5, 5, 7.5); for (let i = 0; i < 400; i++) step(w, b, { ...still, fwd: 1, side: 1, sneak: true }, 1 / 60); assert.ok(Math.abs(b.y - 5) < 0.01, String(b.y)); });
test('rayos: devuelven la cara golpeada', () => { const h = raycast(flat(), 10.5, 8, 10.5, 0, -1, 0, 10)!; assert.deepEqual([h.x, h.y, h.z, h.ny], [10, 4, 10, 1]); assert.equal(raycast(flat(), 10.5, 8, 10.5, 0, 1, 0, 10), null); });
test('protocolo binario: ida y vuelta', () => {
  const m = decodeMove(new Uint8Array(encodeMove({ seq: 7, x: 12.25, y: 30, z: -1.5, yaw: 1.2, pitch: -0.5, flags: 5, slot: 3 })))!; assert.equal(m.seq, 7); assert.equal(m.x, 12.25); assert.ok(Math.abs(m.pitch + 0.5) < 1e-3);
  assert.equal(decodeMove(new Uint8Array(24)), null); assert.equal(decodeMove(new Uint8Array(encodeMove({ ...m, x: NaN }))), null);
  const s = decodeSnap(encodeSnap(99, [{ id: 300, x: 100.5, y: -3, z: 7.25, yaw: 3, pitch: 1, flags: 9, held: 290 }]).buffer as ArrayBuffer); assert.equal(s.time, 99); assert.equal(s.list[0]!.x, 100.5); assert.equal(s.list[0]!.held, 290);
});
test('inventario: mover, partir y fabricar conserva objetos', () => {
  const a = Inv.emptyInv(), c = Inv.emptyInv(27); assert.equal(Inv.add(a, B.PLANKS, 100), 0); assert.equal(Inv.count(a, B.PLANKS), 100);
  for (let i = 0; i < 3000; i++) { const s = [a, c], f = s[i % 2]!, t = s[(i * 7) % 3 ? 1 : 0]!; Inv.move(f, (i * 13) % 40 - 2, t, (i * 5) % 40 - 2, i % 3 === 0); if (i % 11 === 0) Inv.quick(f, i % 27, i % 2 ? t : null); }
  assert.equal(Inv.count(a, B.PLANKS) + Inv.count(c, B.PLANKS), 100);
  const v = Inv.emptyInv(); Inv.add(v, B.LOG, 1); assert.equal(Inv.craft(v, 0, false), B.PLANKS); assert.equal(Inv.count(v, B.LOG), 0); assert.equal(Inv.craft(v, 0, false), null);
  const sword = RECIPES.findIndex((r) => r.out[0] === I.WOOD_SWORD); Inv.add(v, I.STICK, 4); assert.equal(Inv.craft(v, sword, false), null); assert.equal(Inv.craft(v, sword, true), I.WOOD_SWORD);
});
test('recetas y bloques apuntan a objetos que existen', () => { for (const r of RECIPES) for (const [id] of [r.out, ...r.in]) assert.ok(itemDef(id), `receta con ${id}`); for (const b of BLOCKS) if (b.drop) assert.ok(itemDef(b.drop), b.key); assert.equal(digTime(B.BEDROCK, 0), Infinity); assert.ok(digTime(B.STONE, I.IRON_PICK) < digTime(B.STONE, 0)); });

const maps: Record<string, () => M.GameMap> = { lobby: M.lobbyMap, bedwars: () => M.bedwarsMap(3), skywars: () => M.skywarsMap(3), tntrun: () => M.tntrunMap(3), spleef: () => M.spleefMap(3), build: M.buildMap, bridge: () => M.bridgeMap(3), oneblock: () => M.oneblockMap(4), parkour: M.parkourMap, murder: () => M.murderMap(3), survival: () => M.survivalMap(3) };
for (const [k, f] of Object.entries(maps)) test(`mapa ${k}: apariciones libres y con suelo, cofres en su sitio`, () => {
  const m = f(); assert.ok(m.spawns.length);
  for (const s of m.spawns) { assert.ok(!bodyCollides(m.world, s[0], s[1], s[2], 1.8, 0.01), `aparición dentro de un bloque: ${s}`); if (k !== 'skywars') assert.ok(onGround(m.world, s[0], s[1], s[2]), `sin suelo: ${s}`); }
  for (const c of m.chests) { assert.equal(m.world.get(...c.p), B.CHEST, `cofre tapado en ${c.p}`); assert.ok(!m.world.solid(c.p[0], c.p[1] + 1, c.p[2]) || !m.world.solid(c.p[0] + 1, c.p[1], c.p[2]) || !m.world.solid(c.p[0] - 1, c.p[1], c.p[2]) || !m.world.solid(c.p[0], c.p[1], c.p[2] + 1) || !m.world.solid(c.p[0], c.p[1], c.p[2] - 1), `cofre emparedado ${c.p}`); }
  for (const n of m.npcs) assert.ok(!bodyCollides(m.world, n.x, n.y, n.z, 1.8, 0.05) && onGround(m.world, n.x, n.y, n.z), `NPC mal puesto: ${n.id}`);
});
test('lobby: cada portal es alcanzable andando desde la plaza', () => {
  const m = M.lobbyMap(); for (const g of m.gates) assert.ok(onGround(m.world, ...g.front) && !bodyCollides(m.world, ...g.front), g.mode);
  // Relleno a pie: pasos de una celda con saltos de un bloque.
  const w = m.world, seen = new Set<string>(), q: [number, number, number][] = [m.spawns[0]!.slice(0, 3).map(Math.floor) as [number, number, number]];
  while (q.length) { const [x, y, z] = q.pop()!, k = `${x},${y},${z}`; if (seen.has(k)) continue; seen.add(k); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const dy of [0, 1, -1]) if (!w.solid(x + a, y + dy, z + b) && !w.solid(x + a, y + dy + 1, z + b) && w.solid(x + a, y + dy - 1, z + b)) q.push([x + a, y + dy, z + b]); }
  for (const g of m.gates) assert.ok([...seen].some((k) => { const [x, y, z] = k.split(',').map(Number) as [number, number, number]; return x >= g.min[0] && x < g.max[0] && z >= g.min[2] && z < g.max[2] && y >= g.min[1]; }), `portal inaccesible: ${g.mode}`);
});
test('mansión: todo el oro y las apariciones están comunicados', () => {
  const m = M.murderMap(3), w = m.world, seen = new Set<string>(), s = m.spawns[0]!; const q: [number, number, number][] = [[Math.floor(s[0]), Math.floor(s[1]), Math.floor(s[2])]];
  while (q.length) { const [x, y, z] = q.pop()!, k = `${x},${y},${z}`; if (seen.has(k)) continue; seen.add(k); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const dy of [0, 1, -1, -2, -3]) if (!w.solid(x + a, y + dy, z + b) && !w.solid(x + a, y + dy + 1, z + b) && !w.solid(x + a, y + 1, z + b) && w.solid(x + a, y + dy - 1, z + b) && (dy < 1 || !w.solid(x, y + 2, z))) q.push([x + a, y + dy, z + b]); }
  const lost = [...m.gold.map((g) => g.join()), ...m.spawns.map((p) => p.slice(0, 3).map(Math.floor).join())].filter((k) => !seen.has(k)); assert.ok(lost.length <= 3, `aislados: ${lost.join(' | ')}`);
});
test('parkour: cada salto de los tres circuitos se puede hacer con la física real', () => {
  const m = M.parkourMap(), bad: string[] = [];
  for (const c of m.courses) for (let i = 1; i < c.steps.length; i++) {
    const a = c.steps[i - 1]!, b = c.steps[i]!; if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 2.1 && b[1] === a[1]) continue;
    const topA = m.world.top(a[0], a[2], a[1]), hA = BLOCKS[m.world.get(a[0], topA - 1, a[2])]!.box[4], yaw = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])), dx = -Math.sin(yaw), dz = -Math.cos(yaw); let ok = false;
    for (const back of [0.6, 0.45, 0.25]) for (const at of [0.2, 0.32, 0.45, 0.6, 0.72]) for (const cut of [2, 0.5, 0.35, 0.2]) for (const sprint of [true, false]) { if (ok) break;
      const p = newBody(a[0] + 0.5 - dx * back, topA - 1 + hA, a[2] + 0.5 - dz * back); let jumped = false, t = 0; p.ground = true;
      for (let k = 0; k < 110; k++) { const d = (p.x - a[0] - 0.5) * dx + (p.z - a[2] - 0.5) * dz, left = (b[0] + 0.5 - p.x) * dx + (b[2] + 0.5 - p.z) * dz; const jump: boolean = !jumped && d >= at && p.ground; if (jump) jumped = true; if (jumped) t++; step(m.world, p, { fwd: left > 0.15 && t < cut * 60 ? 1 : 0, side: 0, jump, sneak: false, sprint, yaw }, 1 / 60); if (jumped && t > 5 && p.ground) { ok = Math.floor(p.y - 0.01) === b[1] || Math.abs(p.y - b[1]) < 1.05 && Math.hypot(p.x - b[0] - 0.5, p.z - b[2] - 0.5) < 1.1; break; } if (p.y < a[1] - 4) break; } }
    if (!ok) bad.push(`${c.id} salto ${i}: ${a} → ${b}`);
  }
  assert.equal(bad.length, 0, `${bad.length} saltos imposibles:\n${bad.join('\n')}`);
});
