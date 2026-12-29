import * as THREE from 'three';
import { TEAMS } from '../../../shared/modes.ts';
import { defaultLook, type Look } from '../../../shared/cosmetics.ts';
import { itemDef } from '../../../shared/items.ts';
import { F } from '../../../shared/protocol.ts';
import { MOBS } from '../../../shared/mobs.ts';
import { canvasTex, grab, gripped, itemMesh } from './icons.ts';
import { PARTS, faceRect, paintSkin, type Face, type Part } from './skins.ts';
import { tile } from './textures.ts';

const SIT = 4;
const U = 1.8 / 32; // Un píxel de piel en metros: el personaje mide 1,8 m.
const geos = {} as Record<Part, THREE.BufferGeometry>;
for (const p of Object.keys(PARTS) as Part[]) {
  const [, , w, h, d] = PARTS[p], g = new THREE.BoxGeometry(w * U, h * U, d * U), uv = g.attributes.uv as THREE.BufferAttribute;
  // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z. El personaje mira a -z.
  (['right', 'left', 'top', 'bottom', 'back', 'front'] as Face[]).forEach((f, i) => { const [x, y, W, H] = faceRect(p, f), a = x / 64, b = (x + W) / 64, t = 1 - y / 64, q = 1 - (y + H) / 64; uv.setXY(i * 4, a, t); uv.setXY(i * 4 + 1, b, t); uv.setXY(i * 4 + 2, a, q); uv.setXY(i * 4 + 3, b, q); });
  geos[p] = g;
}
const lambert = (c: THREE.ColorRepresentation, e = 0) => new THREE.MeshLambertMaterial({ color: c, emissive: e });
const box = (w: number, h: number, d: number, c: THREE.ColorRepresentation, x = 0, y = 0, z = 0, e = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w * U, h * U, d * U), lambert(c, e)); m.position.set(x * U, y * U, z * U); m.castShadow = true; return m; };

function hat(k: string): THREE.Group | null {
  const g = new THREE.Group(), top = 8;
  switch (k) {
    case 'cap': g.add(box(8.8, 3, 8.8, '#3b57c4', 0, top, 0), box(8, 0.8, 4, '#2c4194', 0, top - 1, -6)); break;
    case 'tophat': g.add(box(12, 1, 12, '#1d1d24', 0, top + 0.4, 0), box(8.4, 7, 8.4, '#1d1d24', 0, top + 4, 0), box(8.6, 1.4, 8.6, '#b3312c', 0, top + 1.7, 0)); break;
    case 'party': for (let i = 0; i < 5; i++) g.add(box(7 - i * 1.4, 2, 7 - i * 1.4, ['#ff5a7a', '#ffd34a', '#3aa0dc', '#66d94c', '#a558ec'][i]!, 0, top + 1 + i * 2, 0)); break;
    case 'headphones': g.add(box(1.6, 5, 5, '#24262d', 4.9, 4, 0), box(1.6, 5, 5, '#24262d', -4.9, 4, 0), box(11, 1.2, 2, '#e0452f', 0, top + 0.8, 0), box(0.8, 3, 3, '#ff7a3c', 5.9, 4, 0, 0x552200), box(0.8, 3, 3, '#ff7a3c', -5.9, 4, 0, 0x552200)); break;
    case 'horns': for (const s of [-1, 1]) g.add(box(2, 2, 2, '#e6e2cf', s * 4.6, top - 1, -1), box(1.7, 3, 1.7, '#d4cfb4', s * 5.8, top + 1, -1), box(1.2, 2.4, 1.2, '#b8b293', s * 5.2, top + 3.4, -1)); break;
    case 'halo': for (const [x, z, w, d] of [[0, -4.5, 8, 1.4], [0, 4.5, 8, 1.4], [-4.5, 0, 1.4, 8], [4.5, 0, 1.4, 8]] as const) g.add(box(w, 1, d, '#ffe88a', x, top + 4.5, z, 0xaa8800)); break;
    case 'crown': for (const [x, z, w, d] of [[0, -4.4, 9.6, 1], [0, 4.4, 9.6, 1], [-4.4, 0, 1, 9.6], [4.4, 0, 1, 9.6]] as const) g.add(box(w, 2.4, d, '#f5cf38', x, top + 0.6, z, 0x443300)); for (const [x, z] of [[-4.4, -4.4], [4.4, -4.4], [-4.4, 4.4], [4.4, 4.4], [0, -4.4], [0, 4.4]] as const) g.add(box(1.4, 2.4, 1.4, '#ffe27a', x, top + 2.6, z, 0x443300)); g.add(box(1.4, 1.4, 0.8, '#d6311f', 0, top + 0.6, -5, 0x440000)); break;
    default: return null;
  }
  return g;
}
const CAPES: Record<string, [string, string]> = { red: ['#b3312c', '#7a1c1a'], ocean: ['#2a6fb8', '#7fd0e8'], forest: ['#2f6b34', '#9fd66a'], end: ['#1a1228', '#a558ec'], royal: ['#5a2a92', '#f5cf38'] };

type Bit = [w: number, h: number, d: number, x: number, y: number, z: number, c: string];
/** Animales y monstruos de cajas: cuerpo fijo, cabeza y patas. Medidas en píxeles de piel; miran a −Z. */
const BEASTS: Record<string, { body: Bit[]; head: [pivot: [number, number, number], bits: Bit[]]; leg: Bit; legs: [number, number, number][] }> = {
  pig: { body: [[10, 8, 16, 0, 10, 0, '#eda0a0'], [1, 3, 1, 0, 13, 8.5, '#dd8f8f']], head: [[0, 12, -8], [[8, 8, 8, 0, 1, -3, '#f0a8a8'], [4, 3, 1.2, 0, 0, -7.5, '#d98383'], [0.9, 1, 0.3, -1, 0, -8.2, '#8d4a4a'], [0.9, 1, 0.3, 1, 0, -8.2, '#8d4a4a'], [1.6, 1.4, 0.4, -2.9, 2.4, -7.1, '#ffffff'], [1.6, 1.4, 0.4, 2.9, 2.4, -7.1, '#ffffff'], [0.9, 1.4, 0.5, -2.5, 2.4, -7.15, '#2a1a1a'], [0.9, 1.4, 0.5, 2.5, 2.4, -7.15, '#2a1a1a'], [2, 2.6, 1, -4, 4, -3, '#d98383'], [2, 2.6, 1, 4, 4, -3, '#d98383']]], leg: [4, 6, 4, 0, -3, 0, '#dd8f8f'], legs: [[3, 6, -5], [-3, 6, -5], [3, 6, 6], [-3, 6, 6]] },
  cow: { body: [[12, 10, 18, 0, 17, 0, '#5b3d28'], [12.2, 5, 6, 0, 18, 4, '#efe9df'], [7, 4, 5, 2.7, 20.2, -4, '#efe9df'], [4, 1.6, 6, 0, 11.6, 4, '#e8a9a4']], head: [[0, 20, -9], [[8, 8, 6, 0, 1, -2.5, '#5b3d28'], [4, 8.1, 0.6, 0, 1, -5.5, '#efe9df'], [6, 3.4, 1.2, 0, -1.6, -5.8, '#d9c3b4'], [0.9, 1, 0.3, -1.5, -1.4, -6.5, '#4a3328'], [0.9, 1, 0.3, 1.5, -1.4, -6.5, '#4a3328'], [1.2, 1.4, 0.5, -3, 2, -5.6, '#141014'], [1.2, 1.4, 0.5, 3, 2, -5.6, '#141014'], [1.4, 3, 1.4, -4.6, 5, -2, '#d8d2bf'], [1.4, 3, 1.4, 4.6, 5, -2, '#d8d2bf'], [2.4, 1.6, 1, -5, 2.6, -1.4, '#4a3120'], [2.4, 1.6, 1, 5, 2.6, -1.4, '#4a3120']]], leg: [4, 12, 4, 0, -6, 0, '#4d3321'], legs: [[4, 12, -6], [-4, 12, -6], [4, 12, 7], [-4, 12, 7]] },
  sheep: { body: [[12, 10, 17, 0, 15, 0, '#f2f0ea'], [10, 1.4, 14, 0, 20.4, 0, '#ffffff']], head: [[0, 18, -8], [[6, 6, 6, 0, 1, -4, '#d8b8a0'], [7.4, 5.4, 5, 0, 2.6, -1.7, '#f2f0ea'], [6.6, 2, 5.4, 0, 4.4, -4, '#ffffff'], [1.3, 1.2, 0.4, -2, 1.6, -7, '#1b1518'], [1.3, 1.2, 0.4, 2, 1.6, -7, '#1b1518'], [2, 1, 0.4, 0, -0.6, -7, '#e29a9a']]], leg: [3.6, 11, 3.6, 0, -5.5, 0, '#c9a890'], legs: [[3, 11, -5], [-3, 11, -5], [3, 11, 6], [-3, 11, 6]] },
  chicken: { body: [[6, 6, 8, 0, 8, 0, '#f5f2ea'], [1.2, 4.4, 6, 3.5, 8.4, 0, '#dedacd'], [1.2, 4.4, 6, -3.5, 8.4, 0, '#dedacd'], [4, 3, 2, 0, 11, 4.4, '#e4e0d4']], head: [[0, 11, -4], [[4, 6, 3, 0, 2.4, -0.6, '#fbf9f3'], [3, 1.6, 2, 0, 2.4, -3, '#f0a02c'], [1.6, 2, 1, 0, 0.6, -2.4, '#d43a2c'], [1, 1.6, 3, 0, 6, -0.4, '#d43a2c'], [0.5, 1, 1, 2, 3.6, -1.2, '#17120f'], [0.5, 1, 1, -2, 3.6, -1.2, '#17120f']]], leg: [1.2, 5, 1.2, 0, -2.5, 0, '#e09a2a'], legs: [[1.6, 5, 0], [-1.6, 5, 0]] },
  spider: { body: [[7, 6, 7, 0, 8, 0, '#332a2c'], [11, 9, 12, 0, 9, 9, '#3f3436'], [6, 1, 7, 0, 13.6, 9, '#6b2a2a']], head: [[0, 8, -4], [[8, 7, 8, 0, 0, -3.6, '#3a3032'], [1.6, 1.6, 0.4, -2, 1, -7.7, '#e02a2a'], [1.6, 1.6, 0.4, 2, 1, -7.7, '#e02a2a'], [1, 1, 0.4, -3.2, 2.6, -7.7, '#b01a1a'], [1, 1, 0.4, 3.2, 2.6, -7.7, '#b01a1a'], [1, 2, 1, -1.4, -3.4, -7, '#161112'], [1, 2, 1, 1.4, -3.4, -7, '#161112']]], leg: [14, 1.8, 1.8, 0, 0, 0, '#2a2224'], legs: [[4, 8, -2.4], [-4, 8, -2.4], [4, 8, -0.8], [-4, 8, -0.8], [4, 8, 0.8], [-4, 8, 0.8], [4, 8, 2.4], [-4, 8, 2.4]] },
  boomer: { body: [[11, 13, 11, 0, 11, 0, '#c8382b'], [11.4, 4, 11.4, 0, 11, 0, '#e9dfc4'], [11.2, 1.2, 11.2, 0, 17.6, 0, '#8d231b'], [1.8, 1.6, 0.5, -2.6, 13.8, -5.7, '#1a1010'], [1.8, 1.6, 0.5, 2.6, 13.8, -5.7, '#1a1010'], [5, 1.4, 0.5, 0, 10.6, -5.9, '#1a1010'], [1.2, 1.4, 0.5, -2.9, 9.6, -5.9, '#1a1010'], [1.2, 1.4, 0.5, 2.9, 9.6, -5.9, '#1a1010']], head: [[0, 18, 0], [[1.2, 3.4, 1.2, 0, 1.6, 0, '#d8cfb4'], [2, 2, 2, 0, 4, 0, '#ffb03a']]], leg: [3.6, 5, 4.4, 0, -2.5, 0, '#4a2320'], legs: [[3.2, 5, -3], [-3.2, 5, -3], [3.2, 5, 3], [-3.2, 5, 3]] },
  // Las «patas» del blaze son sus varas, en tres anillos que giran; las del ghast, sus tentáculos.
  blaze: { body: [], head: [[0, 24, 0], [[8, 8, 8, 0, 0, 0, '#f0b429'], [8.2, 2, 8.2, 0, 3.2, 0, '#c97a16'], [2, 1.4, 0.4, -2, 0.4, -4.1, '#4a2408'], [2, 1.4, 0.4, 2, 0.4, -4.1, '#4a2408'], [4, 1, 0.4, 0, -2.4, -4.1, '#a85a10'], [8.2, 1, 8.2, 0, -3.6, 0, '#ffd86a']]], leg: [2, 7, 2, 0, 0, 0, '#ffc93a'], legs: [[10, 17, 0], [7.5, 10, 0], [5, 3, 0]] },
  ghast: { body: [[36, 30, 36, 0, 28, 0, '#eceaea'], [36.4, 3, 36.4, 0, 41, 0, '#f8f8f8'], [36.3, 4, 36.3, 0, 14.4, 0, '#cfcaca'], [8, 2.4, 0.6, -8.5, 31, -18.1, '#7d7070'], [8, 2.4, 0.6, 8.5, 31, -18.1, '#7d7070'], [2, 6, 0.6, -10, 27, -18.1, '#b5a7a7'], [2, 6, 0.6, 10, 27, -18.1, '#b5a7a7'], [9, 3, 0.6, 0, 21.5, -18.1, '#7d7070']], head: [[0, 28, 0], []], leg: [4, 13, 4, 0, -6, 0, '#dcd8d8'], legs: [[-12, 13, -12], [0, 13, -12], [12, 13, -12], [-12, 13, 0], [0, 13, 0], [12, 13, 0], [-12, 13, 12], [0, 13, 12], [12, 13, 12]] },
};
/** Personaje articulado con animaciones por código. */
export class Avatar {
  readonly root = new THREE.Group(); readonly mob?: string;
  private body = new THREE.Group(); private head = new THREE.Group(); private armR = new THREE.Group(); private armL = new THREE.Group(); private legR = new THREE.Group(); private legL = new THREE.Group(); private torso!: THREE.Mesh;
  private mat = new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.5 }); private deco: THREE.Object3D[] = []; private capeM: THREE.Object3D | null = null; private armorM: THREE.Mesh[] = [];
  private held: THREE.Object3D | null = null; private heldId = -1; private hand = new THREE.Group(); private slime: THREE.Mesh | null = null;
  private legs: THREE.Group[] = []; private skins: THREE.MeshLambertMaterial[] = []; private beast = false;
  private phase = 0; private amp = 0; private swingT = 1; private hurtT = 0; private bodyYaw = 0; private emoteK = -1; private emoteT = 0; private deadT = -1; private sneakA = 0;
  constructor(look: Look, mob?: string) {
    this.mob = mob; this.root.add(this.body);
    if (mob === 'slime') { this.slime = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), new THREE.MeshLambertMaterial({ color: '#6cc24f', transparent: true, opacity: 0.8 })); this.slime.position.y = 0.4; this.slime.castShadow = true; for (const x of [-0.2, 0.2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.05), lambert('#1f3d16')); e.position.set(x, 0.1, -0.45); this.slime.add(e); } this.body.add(this.slime); return; }
    if (mob === 'magma') { this.hot = true; this.slime = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), lambert('#ffffff')); (this.slime.material as THREE.MeshLambertMaterial).map = canvasTex(tile('magma')); this.slime.position.y = 0.4; this.slime.castShadow = true; for (const x of [-0.2, 0.2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.05), new THREE.MeshBasicMaterial({ color: '#ffd24a' })); e.position.set(x, 0.12, -0.45); this.slime.add(e); } this.body.add(this.slime); return; }
    const z = mob ? BEASTS[mob] : undefined; this.hot = mob === 'blaze' || mob === 'ghast';
    if (z) { const put = (g: THREE.Object3D, l: Bit[]) => { for (const [w, h, d, x, y, q, c] of l) { const m = box(w, h, d, c, x, y, q); g.add(m); this.skins.push(m.material as THREE.MeshLambertMaterial); } }; put(this.body, z.body); this.head.position.set(...(z.head[0].map((v) => v * U) as [number, number, number])); put(this.head, z.head[1]); this.body.add(this.head); z.legs.forEach((p, i) => { const g = new THREE.Group(); if (mob === 'blaze') { g.position.y = p[1] * U; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; put(g, [[z.leg[0], z.leg[1], z.leg[2], Math.cos(a) * p[0], 0, Math.sin(a) * p[0], z.leg[6]]]); } this.body.add(g); this.legs.push(g); return; } g.position.set(p[0] * U, p[1] * U, p[2] * U); if (mob === 'spider') { const s = Math.sign(p[0]), k = new THREE.Group(); put(k, [[z.leg[0], z.leg[1], z.leg[2], s * 7, 0, 0, z.leg[6]]]); k.rotation.z = -s * 0.55; g.add(k); g.rotation.y = -s * (Math.floor(i / 2) - 1.5) * 0.42; g.userData.y = g.rotation.y; } else put(g, [z.leg]); this.body.add(g); this.legs.push(g); }); this.beast = true; if (this.hot) this.ember(); return; }
    const part = (g: THREE.Group, p: Part, x: number, y: number, cy: number) => { const m = new THREE.Mesh(geos[p], this.mat); m.position.y = cy * U; m.castShadow = true; g.add(m); g.position.set(x * U, y * U, 0); this.body.add(g); return m; };
    part(this.head, 'head', 0, 24, 4); const t = new THREE.Group(); this.torso = part(t, 'body', 0, 12, 6); part(this.armR, 'arm', 6, 22, -4); part(this.armL, 'arm', -6, 22, -4); part(this.legR, 'leg', 2, 12, -6); part(this.legL, 'leg', -2, 12, -6);
    this.hand.position.set(0, -9 * U, -1 * U); this.armR.add(this.hand); this.setLook(mob === 'skeleton' ? { ...defaultLook(), skin: 'skeleton' } : look);
  }
  /** El blaze brilla con luz propia. */
  private ember() { if (this.mob === 'blaze') for (const m of this.skins) m.emissive.copy(m.color).multiplyScalar(0.75); }
  setLook(look: Look) {
    const t = new THREE.CanvasTexture(paintSkin(look, this.mob)); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; this.mat.map?.dispose(); this.mat.map = t; this.mat.needsUpdate = true;
    for (const d of this.deco) d.removeFromParent(); this.deco = []; this.capeM = null; if (this.mob) return;
    const h = hat(look.hat); if (h) { this.head.add(h); this.deco.push(h); }
    const c = CAPES[look.cape]; if (c) { const g = new THREE.Group(); g.position.set(0, 11.6 * U, 2.4 * U); g.add(box(10, 16, 0.8, c[0], 0, -8, 0), box(10, 1.6, 0.9, c[1], 0, -15, 0), box(4, 4, 0.9, c[1], 0, -7, 0.1)); this.torso.parent!.add(g); this.deco.push(g); this.capeM = g; }
  }
  setArmor(id: number) {
    for (const m of this.armorM) m.removeFromParent(); this.armorM = []; const it = itemDef(id); if (!it || this.mob) return;
    const mat = new THREE.MeshLambertMaterial({ color: it.pal[1] }), add = (g: THREE.Object3D, w: number, h: number, d: number, y: number, c = mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w * U, h * U, d * U), c); m.position.y = y * U; g.add(m); this.armorM.push(m); };
    const dark = new THREE.MeshLambertMaterial({ color: it.pal[2] }); add(this.torso.parent!, 9, 9, 5, 7.8); add(this.torso.parent!, 9.1, 1.4, 5.1, 3, dark); add(this.head, 9, 3, 9, 7); for (const a of [this.armR, this.armL]) add(a, 5, 4.4, 5, 0.2); for (const l of [this.legR, this.legL]) { add(l, 4.7, 5, 4.7, -3, dark); add(l, 4.8, 3.6, 4.8, -10.3); }
  }
  setHeld(id: number, magic = false) {
    if (id === this.heldId && magic === this.magic) return; this.heldId = id; this.magic = magic; this.held?.removeFromParent(); this.held = id ? itemMesh(id, magic) : null; if (!this.held) return;
    const H = Math.PI / 2; this.held.castShadow = true;
    if (itemDef(id)?.kind === 'bow') grab(this.held, 0.8, [0, H, -Math.PI / 4], [0.14, 0.14, 0], [0, 0, 0]); // Cuerda en vertical y curva hacia delante.
    else if (gripped(id)) grab(this.held, 0.82, [0, H, -0.42], [-0.27, -0.27, 0], [0, 0, 0]); // El puño cierra sobre el mango; la hoja apunta adelante y arriba.
    else if (this.held.userData.flat) grab(this.held, 0.44, [0, 0.35, 0], [0, -0.3, 0], [0, -0.04, -0.16]);
    else grab(this.held, 0.34, [0, 0.78, 0], [0, 0, 0], [0, -0.07, -0.22]);
    this.hand.add(this.held);
  }
  swing() { if (this.swingT >= 0.6) this.swingT = 0; }
  hurt() { this.hurtT = 0.35; }
  /** Sentarse dura hasta que el jugador se mueva o repita el gesto; los demás acaban solos. */
  emote(k: number) { this.endEmote(); if (k === SIT && this.sat) { this.sat = false; return; } this.sat = k === SIT; this.emoteK = k; this.emoteT = 0; }
  private endEmote() { this.emoteK = -1; this.body.rotation.y = 0; this.body.position.y = 0; }
  private sat = false; private sitA = 0;
  get emoting() { return this.emoteK >= 0; }
  /** Cuánto baja la cabeza al sentarse, en metros. */
  get lowered() { return this.sitA * 10 * U; }
  die() { this.deadT = 0; this.sat = false; this.endEmote(); }
  revive() { this.deadT = -1; this.body.rotation.z = 0; this.root.visible = true; }
  get dead() { return this.deadT >= 0; }

  /** Llamas alrededor del cuerpo mientras arde. */
  private burn(on: boolean) {
    if (on && !this.flame) { const i = MOBS[this.mob ?? ''], w = (i?.w ?? 0.36) * 2.7, h = (i?.h ?? 1.8) * 1.05, mat = new THREE.MeshBasicMaterial({ map: canvasTex(tile('fire')), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }); this.flame = new THREE.Group(); for (const a of [0.78, -0.78]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.y = h / 2; m.rotation.y = a; this.flame.add(m); } this.root.add(this.flame); }
    if (this.flame) { this.flame.visible = on; if (on) this.flame.scale.set(Math.floor(performance.now() / 90) % 2 ? 1 : -1, 0.92 + Math.sin(performance.now() / 70) * 0.1, 1); }
  }
  private flame: THREE.Group | null = null; private hot = false; private magic = false;
  /** @param speed velocidad horizontal en m/s */
  update(dt: number, yaw: number, pitch: number, speed: number, flags: number) {
    if (this.hurtT > 0) { this.hurtT -= dt; const k = this.hurtT > 0 ? 0.55 : 0; this.mat.emissive.setRGB(k, 0, 0); for (const m of this.skins) m.emissive.setRGB(k, 0, 0); if (!k && this.hot) this.ember(); if (this.slime) (this.slime.material as THREE.MeshLambertMaterial).emissive.setRGB(k, 0, 0); }
    this.burn(!!(flags & F.FIRE) && this.deadT < 0);
    if (this.deadT >= 0) { this.deadT += dt; this.body.rotation.z = Math.min(1, this.deadT * 3) * Math.PI / 2; if (this.deadT > 1) this.root.visible = false; return; }
    this.amp += (Math.min(1, speed / 4.5) - this.amp) * Math.min(1, dt * 10); this.phase += dt * Math.min(speed, 7) * 2.3;
    const w = Math.sin(this.phase) * this.amp, air = !(flags & F.GROUND);
    if (this.slime) { this.root.rotation.y = yaw; const q = air ? 1.15 : 1 - this.amp * 0.12; this.slime.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q)); this.slime.position.y = 0.4 * q; return; }
    if (this.beast) {
      this.root.rotation.y = yaw; const n0 = performance.now() / 1000;
      if (this.mob === 'blaze') { this.legs.forEach((g, i) => { g.rotation.y = n0 * (i % 2 ? -2.2 : 2.2) + i; g.position.y = [17, 10, 3][i]! * U + Math.sin(n0 * 3 + i * 2) * 0.05; }); this.head.rotation.x = pitch; this.swingT = 1; return; }
      if (this.mob === 'ghast') { this.legs.forEach((g, i) => { g.rotation.x = Math.sin(n0 * 2 + i * 1.3) * 0.22; g.scale.y = 0.75 + ((i * 7) % 5) * 0.12; }); this.body.position.y = Math.sin(n0 * 1.2 + this.root.id) * 0.12; this.swingT = 1; return; }
      const sp = this.mob === 'spider'; this.legs.forEach((g, i) => { const k = (i + (i >> 1)) % 2 ? 1 : -1; if (sp) { g.rotation.y = g.userData.y + w * 0.5 * k; g.rotation.z = Math.abs(Math.cos(this.phase + i)) * this.amp * 0.2 * (i % 2 ? -1 : 1); } else g.rotation.x = w * 0.75 * k; });
      if (this.mob === 'chicken' && air) this.body.position.y = Math.abs(Math.sin(performance.now() / 60)) * 0.04; else if (!sp && this.mob !== 'boomer') { const n = performance.now() / 1000 + this.root.id; this.head.rotation.x = this.amp < 0.1 && Math.sin(n * 0.35) > 0.55 ? -0.7 : 0; this.head.rotation.y = Math.sin(n * 0.6) * 0.25 * (1 - this.amp); }
      if (this.mob === 'boomer') { const on = !!(flags & F.USING), q = on ? 1 + Math.sin(performance.now() / 45) * 0.06 + 0.06 : 1; this.body.scale.setScalar(q); if (this.hurtT <= 0) { const f = on && Math.floor(performance.now() / 110) % 2 ? 0.6 : 0; for (const m of this.skins) m.emissive.setScalar(f); } }
      if (this.swingT < 1) { this.swingT += dt * 4; this.head.rotation.x = -Math.sin(Math.min(1, this.swingT) * Math.PI) * 0.6; } return;
    }
    // El torso sigue a la cabeza con retraso, como al girar el cuello.
    let d = yaw - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const lim = 0.75; if (speed > 0.5) this.bodyYaw += d * Math.min(1, dt * 9); else if (Math.abs(d) > lim) this.bodyYaw += d - Math.sign(d) * lim;
    d = Math.atan2(Math.sin(yaw - this.bodyYaw), Math.cos(yaw - this.bodyYaw)); this.root.rotation.y = this.bodyYaw; this.head.rotation.set(pitch, d, 0, 'YXZ');
    this.sneakA += ((flags & F.SNEAK ? 1 : 0) - this.sneakA) * Math.min(1, dt * 14); const s = this.sneakA, T = this.torso.parent!;
    T.rotation.x = -s * 0.42; T.position.y = (12 - s * 0.6) * U; T.position.z = s * 2.4 * U; const up = (22 - s * 1.6) * U, fw = -s * 2 * U; this.head.position.set(0, (24 - s * 1.8) * U, fw * 1.2); this.armR.position.set(6 * U, up, fw); this.armL.position.set(-6 * U, up, fw); this.legR.position.z = this.legL.position.z = s * 2.4 * U;
    if (this.sat && (speed > 0.6 || air || flags & F.SNEAK)) { this.sat = false; this.endEmote(); } this.sitA += ((this.sat ? 1 : 0) - this.sitA) * Math.min(1, dt * 11); if (this.sitA < 0.002) this.sitA = 0;
    this.legR.rotation.set(w * 0.95, 0, 0); this.legL.rotation.set(-w * 0.95, 0, 0); const idle = Math.sin(performance.now() / 900) * 0.03;
    let rx = -w * 0.8 - (this.heldId > 0 ? 0 : 0), lx = w * 0.8, rz = idle + 0.04, lz = -idle - 0.04, ry = 0;
    if (air && !(flags & F.FLY)) { this.legR.rotation.x = 0.5; this.legL.rotation.x = -0.35; }
    if (this.heldId > 0) rx = rx * 0.5 + 0.3; if (this.mob === 'zombie') { rx = lx = Math.PI / 2 - 0.1 + idle; }
    if (flags & F.USING) { const bow = itemDef(this.heldId)?.kind === 'bow'; if (bow) { rx = Math.PI / 2 + pitch; lx = Math.PI / 2 + pitch; ry = 0.05 + d; lz = -0.55 + d; } else { rx = 1.75 + Math.sin(performance.now() / 45) * 0.12; ry = 0.5; } }
    if (this.swingT < 1) { this.swingT += dt * 3.6; const q = Math.sin(Math.min(1, this.swingT) * Math.PI); rx += q * 1.5; ry += q * 0.35; T.rotation.y = Math.sin(Math.min(1, this.swingT) * Math.PI * 2) * 0.18; }
    if (this.emoteK >= 0) { this.emoteT += dt; const t = this.emoteT, q = Math.sin(t * 9); if (this.emoteK !== SIT && (t > 2.4 || speed > 1.5)) this.endEmote(); else switch (this.emoteK) { case 0: rx = Math.PI - 0.2; rz = 0.35 + q * 0.4; break; case 1: rx = lx = Math.PI * 0.95; rz = q * 0.3; lz = -rz; this.body.position.y = Math.abs(q) * 0.22; break; case 2: this.body.rotation.y = t * 7; rx = lx = 1.2 + q * 0.7; break; case 3: rx = lx = 1.35; rz = -0.35 - Math.abs(q) * 0.3; lz = -rz; break;  case 5: rx = Math.PI / 2; rz = 0; ry = 0; break; } }
    // Sentado: la cadera baja hasta el suelo, las piernas se estiran al frente y las manos caen junto a las rodillas.
    if (this.sitA) { const k = this.sitA, m = (a: number, b: number) => a + (b - a) * k; this.body.position.y = -10 * U * k; this.legR.rotation.set(m(this.legR.rotation.x, 1.5), -0.2 * k, 0, 'YXZ'); this.legL.rotation.set(m(this.legL.rotation.x, 1.5), 0.2 * k, 0, 'YXZ'); T.rotation.x = m(T.rotation.x, 0.06); if (this.swingT >= 1) { rx = m(rx, 0.62 + idle); ry = m(ry, 0.12); } lx = m(lx, 0.62 - idle); }
    if (this.held && itemDef(this.heldId)?.kind === 'bow') this.hand.rotation.x = flags & F.USING ? -Math.PI / 2 : -0.5; else this.hand.rotation.x = 0;
    this.armR.rotation.set(rx, ry, rz, 'YXZ'); this.armL.rotation.set(lx, 0, lz, 'YXZ'); if (this.capeM) this.capeM.rotation.x = -0.1 - Math.min(1.1, speed * 0.14) - s * 0.3 - this.sitA * 0.5 + Math.sin(this.phase * 0.8) * 0.05 * this.amp;
  }
  /** Oscurece la figura según la luz del sitio en el que está. */
  shade(k: number) { if (this.hot) return; if (Math.abs(k - this.lit) < 0.02) return; this.lit += (k - this.lit) * 0.25; this.mat.color.setScalar(this.lit); for (const m of this.skins) { m.userData.c ??= m.color.clone(); m.color.copy(m.userData.c).multiplyScalar(this.lit); } if (this.slime) (this.slime.material as THREE.MeshLambertMaterial).color.setScalar(this.lit); }
  private lit = 1;
  dispose() { this.root.removeFromParent(); this.mat.map?.dispose(); this.mat.dispose(); }
}

/** Etiqueta de texto pixelada que siempre mira a la cámara. */
export function textSprite(text: string, color = '#ffffff', size = 1, back = true, sub = ''): THREE.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, px = 44, font = `${px}px "Jersey 25", monospace`; g.font = font; const w = Math.ceil(Math.max(g.measureText(text).width, sub ? g.measureText(sub).width * 0.55 : 0)) + 28, h = sub ? 86 : 60; c.width = w; c.height = h; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (back) { g.fillStyle = 'rgba(12,14,22,.55)'; g.fillRect(0, 0, w, h); } g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(text, w / 2 + 3, 33); g.fillStyle = color; g.fillText(text, w / 2, 30); if (sub) { g.font = `24px "Jersey 25", monospace`; g.fillStyle = '#e8e2c8'; g.fillText(sub, w / 2, 66); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: true, alphaTest: 0.02 })); s.scale.set(w / 100 * size * 0.55, h / 100 * size * 0.55, 1); return s;
}
export const freeSprite = (s: THREE.Sprite) => { s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); };
export const teamColor = (t?: number) => (t !== undefined && t >= 0 ? TEAMS[t]?.hex : undefined);
