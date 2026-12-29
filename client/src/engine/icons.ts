import * as THREE from 'three';
import { BLOCKS } from '../../../shared/blocks.ts';
import { I, itemDef } from '../../../shared/items.ts';
import { tile, packed } from './textures.ts';

/** Iconos de objetos 16×16 dibujados por código con la paleta de cada material. */
type Draw = (p: (x: number, y: number, c: string) => void, l: string, b: string, d: string) => void;
const W1 = '#8a6535', W2 = '#5b4120', OUT = '#241a10';
const diag = (p: Parameters<Draw>[0], x: number, y: number, n: number, a: string, b: string) => { for (let i = 0; i < n; i++) { p(x + i, y - i, a); p(x + i + 1, y - i, b); } };
const rows = (r: string[], x0 = 0, y0 = 0): Draw => (p, l, b, d) => r.forEach((s, y) => [...s].forEach((c, x) => { const k = { '+': l, '#': b, '-': d, h: W1, H: W2, o: OUT, w: '#ffffff', u: '#3f7ae0', U: '#6ea4f5', f: '#f0801c', F: '#ffc24a', r: '#d6311f', g: '#4f9637', y: '#ffd34a' }[c]; if (k) p(x0 + x, y0 + y, k); }));
const handle = (p: Parameters<Draw>[0], n: number) => { for (let i = 0; i < n; i++) { p(2 + i, 13 - i, W1); p(3 + i, 13 - i, W2); p(2 + i, 14 - i, W2); } };
const PAIL = ['.+++++++++..', '+---------+.', '+#-------#-.', '+#########-.', '.+##+####-..', '.+##+####-..', '.+##+####-..', '..+#+###-...', '..+#+###-...', '..+#####-...', '...-----....'];
const DRAW: Record<string, Draw> = {
  sword: (p, l, b, d) => { for (let i = 0; i < 9; i++) { p(5 + i, 9 - i, l); p(6 + i, 9 - i, b); p(6 + i, 10 - i, d); } p(14, 1, l); for (const [x, y] of [[3, 8], [4, 9], [5, 10], [6, 11], [7, 12]] as const) p(x, y, d); for (const [x, y] of [[4, 8], [5, 9], [6, 10], [7, 11]] as const) p(x, y, b); p(3, 11, W1); p(4, 11, W2); p(4, 12, W2); p(2, 12, W1); p(3, 12, W2); p(1, 13, d); p(2, 13, b); p(1, 14, d); p(2, 14, d); },
  knife: (p, l, b, d) => { for (let i = 0; i < 6; i++) { p(6 + i, 8 - i, l); p(7 + i, 8 - i, b); p(7 + i, 9 - i, d); p(8 + i, 9 - i, d); } p(13, 2, l); for (let i = 0; i < 4; i++) { p(2 + i, 13 - i, '#3a2230'); p(3 + i, 13 - i, '#1f1119'); } p(5, 9, '#9a2020'); p(6, 10, '#9a2020'); p(10, 6, '#c22'); p(11, 5, '#c22'); },
  pickaxe: (p, l, b, d) => { handle(p, 9); for (const [x, y, c] of [[4, 2, d], [5, 1, l], [6, 1, l], [7, 1, l], [8, 1, l], [9, 2, l], [5, 2, b], [6, 2, b], [7, 2, b], [8, 2, b], [9, 3, b], [10, 2, b], [10, 3, l], [11, 3, b], [11, 4, b], [12, 4, l], [12, 5, b], [13, 5, b], [13, 6, l], [14, 6, l], [13, 7, b], [14, 7, l], [14, 8, l], [13, 8, b], [14, 9, l], [13, 9, b], [14, 10, d], [13, 10, d], [8, 3, d], [12, 7, d], [12, 6, d], [9, 4, d], [11, 6, d]] as const) p(x, y, c); },
  axe: (p, l, b, d) => { handle(p, 10); for (const [y, x0, x1] of [[1, 8, 10], [2, 7, 12], [3, 6, 13], [4, 6, 12], [5, 6, 11], [6, 7, 10], [7, 8, 9]] as [number, number, number][]) for (let x = x0; x <= x1; x++) if (!(x - 2 === 13 - y && x > 9)) p(x, y, x === x0 ? l : y > 5 || x === x1 ? d : b); },
  shovel: (p, l, b, d) => { handle(p, 8); for (const [y, x0, x1] of [[1, 11, 13], [2, 10, 14], [3, 9, 14], [4, 9, 14], [5, 9, 13], [6, 10, 12]] as [number, number, number][]) for (let x = x0; x <= x1; x++) p(x, y, x === x0 || y === 1 ? l : x === x1 || y === 6 ? d : b); },
  shears: rows(['..........++', '.........+#-', '........+#-.', '++.....+#-..', '+#+...+#-...', '.+#+.+#-....', '..+#+#-.....', '...+#-......', '..rr.rr.....', '.r..r..r....', '.r..r..r....', '..rr.rr.....'], 2, 2),
  bow: (p) => { for (const [x, y] of [[6, 2], [7, 2], [8, 3], [9, 3], [10, 4], [11, 5], [12, 6], [12, 7], [13, 8], [13, 9]] as const) { p(x, y, W1); p(x + 1, y - 1 < 0 ? 0 : y - 1, '#b58c55'); p(x, y + 1, W2); } for (let i = 0; i < 9; i++) p(5 + i, 2 + i, '#e6e2cf'); p(14, 11, W2); p(4, 1, W2); },
  arrow: (p, l) => { diag(p, 4, 11, 8, W1, W2); for (const [x, y] of [[12, 3], [13, 2], [13, 3], [12, 2], [14, 1], [13, 4], [11, 2]] as const) p(x, y, '#b9bec4'); for (const [x, y] of [[2, 11], [3, 12], [4, 13], [3, 11], [4, 12], [2, 12], [3, 13], [2, 13]] as const) p(x, y, l); },
  ball: (p, l, b, d) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const r = Math.hypot(x - 7.5, y - 7.5); if (r < 5.6) p(x, y, Math.hypot(x - 5.5, y - 5.5) < 2.2 ? l : r > 4.4 || x + y > 19 ? d : b); } },
  chestplate: rows(['.++......+#.', '+##+....+##-', '+###++++###-', '+##########-', '#-+######-#-', '#.+######-.-', '..+######-..', '..+######-..', '..+######-..', '..+######-..', '..+######-..', '...------...'], 2, 2),
  bread: rows(['........++..', '......++##+.', '....++####-.', '..++###+##-.', '.+####+##--.', '+##+####--..', '+#+###---...', '.-----......'], 2, 4),
  steak: rows(['....++++....', '..++####++..', '.+####+###+.', '+###+######-', '+##########-', '.+####+###-.', '..-####---..', '...----.....'], 2, 4),
  apple: rows(['.....H......', '.....Hgg....', '..++.H##....', '.+########..', '+w+#######-.', '+++#######-.', '+#########-.', '+########--.', '.########-..', '.-######--..', '..--..--....'], 2, 2),
  ingot: rows(['......+++++.', '...+++++++#-', '+++++++###--', '+#######---.', '-####---....', '.---........'], 2, 5),
  gem: rows(['...++++...', '..+w+###..', '.+w+####-.', '+w+######-', '+++#####--', '.+#####--.', '..+###--..', '...+#--...', '....--....'], 3, 3),
  lump: rows(['...+++....', '.++###+...', '+###+##-..', '+#####+#-.', '-##+####-.', '.-#####--.', '..------..'], 3, 5), stick: (p) => { diag(p, 3, 13, 11, W1, W2); },
  hoe: (p, l, b, d) => { handle(p, 10); for (const [x, y, c] of [[7, 1, l], [8, 1, l], [9, 1, l], [10, 1, l], [11, 2, l], [6, 2, l], [7, 2, b], [8, 2, b], [9, 2, b], [10, 2, b], [6, 3, d], [7, 3, d], [11, 3, b], [12, 3, d], [10, 3, d]] as const) p(x, y, c); },
  wheat: rows(['.....+...+..', '..+.+#+.+#+.', '.+#+-#-+##-.', '.-##+-+##-..', '..-#+#+#-...', '+..+-#-+.+..', '#+.-##-.+#-.', '-#+.#-.+#-..', '.-#+#-+#-...', '...-##-.....', '....#-......', '....#-......'], 2, 2),
  seeds: rows(['..g.......', '.g+g...g..', '.g#g..g+g.', '..g...g#g.', '.....g.g..', '..g.g+g...', '.g+gg#g...', '.g#g.g..g.', '..g....g+g', '.......g#g', '........g.'], 3, 3),
  bone: rows(['........++..', '.......++++.', '.......+##+-', '......+##+--', '.....+#-....', '....+#-.....', '...+#-......', '.+++#-......', '+++##-......', '-+##--......', '.-+-........', '..-.........'], 2, 2),
  string: rows(['..++++....', '.+...-+...', '+..+++.+..', '+.+...-+.+', '.+.+++..+-', '..+...++-.', '.+.+++.-..', '+.+...+...', '.-.++-....', '..-.......'], 3, 3),
  powder: rows(['.....+......', '...+###+....', '..+#+##-#...', '.+##-####+..', '+###+##-###.', '-####+####--', '.---------..'], 2, 6),
  hide: rows(['+#......+#..', '##+....+###.', '.####+####-.', '..########..', '..+#####+#..', '..########..', '..#+######..', '.+########+.', '###-####-##-', '##-..--..-#-', '--........-.'], 2, 3),
  feather: rows(['.........++.', '.......+++#.', '......+w##-.', '.....+w#-#-.', '....+w#-##..', '...+w#-##-..', '...+#-##-...', '..+#-##-....', '..#-##-.....', '..-#-.......', '.-..........', '-...........'], 2, 2),
  bucket: rows(PAIL, 2, 2), bucket_water: rows(PAIL.map((s, y) => (y === 1 ? '+uUuuUuuUu-' : y === 2 ? '+-UuuuUuu--' : s)), 2, 2), bucket_lava: rows(PAIL.map((s, y) => (y === 1 ? '+fFffFffFf-' : y === 2 ? '+-FfffFff--' : s)), 2, 2),
  flint: rows(['....++....', '...+##+...', '..+###-+..', '..+##-#+..', '.+##-###-.', '.+#-####-.', '+##-###--.', '.-#####-..', '..-----...'], 3, 3), flint_steel: rows(['..++++++....', '.+######+...', '+##----##+..', '+#-....-#-..', '+#-.....--..', '+##-........', '.+##-..+o...', '..---.+-oo..', '.....o-oo-o.', '....o-ooo-oo', '....oo-oo-oo', '.....ooooo..'], 2, 2),
  shard: rows(['......+...', '.....+w+..', '..+..+#+..', '.+w+.+#-..', '.+#+.+#-+.', '.+#-+##-w+', '.+#-+#--#-', '+##-#--##-', '+#--##-#--', '.---.---..'], 3, 3), rod: (p, l, b, d) => { for (let i = 0; i < 11; i++) { p(2 + i, 13 - i, l); p(3 + i, 13 - i, b); p(3 + i, 14 - i, d); } p(13, 2, l); for (const i of [2, 5, 8]) p(3 + i, 13 - i, '#ffffff'); },
  book: rows(['..++++++++..', '.+#######+..', '.+#yyyyy#+-.', '.+#######+-.', '.+##yyy##+-.', '.+#######+-.', '.+#######+-.', '.+#######+-.', '.+++++++++-.', '.-wwwwwwww-.', '.-wwwwwwww-.', '..---------.'], 2, 2),
  compass: (p, l, b, d) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const r = Math.hypot(x - 7.5, y - 7.5); if (r < 6.6) p(x, y, r > 5.2 ? (x + y < 15 ? l : d) : r > 4.4 ? b : '#2a2f3a'); } for (let i = 0; i < 4; i++) { p(8 + i, 7 - i, '#ff5a4d'); p(7 - i, 8 + i, '#ffffff'); } },
  rocket: rows(['....rr....', '...rrrr...', '...++++...', '...+##-...', '...rrrr...', '...+##-...', '...+##-...', '...rrrr...', '..r+##-r..', '..r.yy.r..', '....yy....', '....h.....', '....h.....'], 3, 1),
  door: rows(['hhhhhhhh', 'hHHhhHHh', 'hHHhhHHh', 'hHHhhHHh', 'hhhhhhhh', 'hhhhhhyh', 'hHHhhHHh', 'hHHhhHHh', 'hHHhhHHh', 'hHHhhHHh', 'hhhhhhhh'], 4, 2),
  head: rows(['HHHHHHHH', 'HHHHHHHH', 'H++++++H', '++++++++', '+w-++-w+', '+++##+++', '++o##o++', '++oooo++'].map((s) => [...s].join('')), 4, 4), flag: rows(['H#####....', 'H#######..', 'H#########', 'H#######..', 'H#####....', 'H.........', 'H.........', 'H.........', 'H.........', 'H.........'], 3, 3),
};

const cache = new Map<number, HTMLCanvasElement>();
export function icon(id: number): HTMLCanvasElement {
  let c = cache.get(id); if (c) return c;
  c = document.createElement('canvas'); const it = itemDef(id), g = c.getContext('2d')!; cache.set(id, c);
  if (it?.kind === 'block') {
    const b = BLOCKS[id]!; c.width = c.height = 48; g.imageSmoothingEnabled = false;
    if (b.shape === 'cross') { g.drawImage(tile(b.tex[1]), 4, 4, 40, 40); return c; }
    // Cubo isométrico con las tres caras visibles.
    const h = (b.box[4] - b.box[1]), w = Math.max(0.35, b.box[3] - b.box[0]), H = 24 * h, y0 = 24 - H / 2 - 11 * w + 1, X = 21 * w;
    const f = (t: string, a: number, bb: number, cc: number, d: number, e: number, ff: number, k: number, sh = 16) => { g.setTransform(a, bb, cc, d, e, ff); g.drawImage(tile(t), 0, 16 - sh, 16, sh, 0, 0, 16, sh); if (k < 1) { g.fillStyle = `rgba(0,0,0,${1 - k})`; g.globalCompositeOperation = 'source-atop'; g.fillRect(0, 0, 16, sh); g.globalCompositeOperation = 'source-over'; } };
    const u = X / 16, v = 11 * w / 16, sh = Math.max(2, Math.round(16 * h)), q = H / sh;
    f(b.faces[2], u, v, 0, q, 24 - X, y0 + 11 * w, 0.82, sh); f(b.faces[4], u, -v, 0, q, 24, y0 + 22 * w, 0.62, sh); f(b.tex[0], u, -v, u, v, 24 - X, y0 + 11 * w, 1);
    g.setTransform(1, 0, 0, 1, 0, 0); return c;
  }
  c.width = c.height = 16; const p = packed(`item:${id}`); if (p) { g.putImageData(new ImageData(new Uint8ClampedArray(p), 16, 16), 0, 0); return c; }
  if (it) (DRAW[it.icon] ?? DRAW.lump!)((x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); }, ...it.pal);
  return c;
}
const urls = new Map<number, string>();
export const iconUrl = (id: number) => { let u = urls.get(id); if (!u) urls.set(id, (u = icon(id).toDataURL())); return u; };

/** Malla para llevar un objeto en la mano: cubo con sus texturas o silueta extruida píxel a píxel. */
const geos = new Map<number, { g: THREE.BufferGeometry; m: THREE.Material | THREE.Material[]; flat: boolean }>();
const shine = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 p; uniform float t; void main(){ vec3 q = floor(p * 16.0) / 16.0; float a = pow(0.5 + 0.5 * sin((q.x + q.y * 0.7 + q.z) * 7.0 - t * 2.6), 5.0) + 0.6 * pow(0.5 + 0.5 * sin((q.x * 0.6 - q.y) * 9.0 + t * 1.7), 7.0); gl_FragColor = vec4(vec3(0.62, 0.3, 1.0) * (0.13 + a * 0.6), 1.0); }' });
/** Avanza el brillo de los objetos encantados. */
export const glint = (dt: number) => { shine.uniforms.t!.value += dt; };
export function itemMesh(id: number, magic = false): THREE.Mesh | null {
  const it = itemDef(id); if (!it) return null;
  let e = geos.get(id);
  if (!e) {
    if (it.kind === 'block' && BLOCKS[id]!.shape !== 'cross') {
      const b = BLOCKS[id]!, [x0, y0, z0, x1, y1, z1] = b.box, g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), t = (k: string) => new THREE.MeshLambertMaterial({ map: canvasTex(tile(k)), transparent: b.blend, alphaTest: b.blend ? 0 : 0.4, emissive: b.light ? 0x777777 : 0 });
      const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < 24; i++) { const u = uv.getX(i), v = uv.getY(i), f = i >> 2; if (f === 2 || f === 3) uv.setXY(i, x0 + u * (x1 - x0), z0 + v * (z1 - z0)); else uv.setXY(i, f < 2 ? z0 + u * (z1 - z0) : x0 + u * (x1 - x0), y0 + v * (y1 - y0)); }
      e = { g, m: [4, 5, 0, 1, 2, 3].map((i) => t(b.faces[i]!)), flat: false };
    } else {
      const c = it.kind === 'block' ? tile(BLOCKS[id]!.tex[1]) : icon(id), d = c.getContext('2d')!.getImageData(0, 0, 16, 16).data, pos: number[] = [], col: number[] = [], nor: number[] = [], on = (x: number, y: number) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3]! > 40, tmp = new THREE.Color();
      const quad = (p: number[][], n: number[]) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]!); nor.push(...n); col.push(tmp.r, tmp.g, tmp.b); } };
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (on(x, y)) {
        const i = (y * 16 + x) * 4, s = 1 / 16, a = x * s - 0.5, b = a + s, q = 0.5 - y * s, p = q - s, z = s / 2; tmp.setRGB(d[i]! / 255, d[i + 1]! / 255, d[i + 2]! / 255, THREE.SRGBColorSpace);
        quad([[a, p, z], [b, p, z], [b, q, z], [a, q, z]], [0, 0, 1]); quad([[b, p, -z], [a, p, -z], [a, q, -z], [b, q, -z]], [0, 0, -1]);
        if (!on(x - 1, y)) quad([[a, p, -z], [a, p, z], [a, q, z], [a, q, -z]], [-1, 0, 0]); if (!on(x + 1, y)) quad([[b, p, z], [b, p, -z], [b, q, -z], [b, q, z]], [1, 0, 0]); if (!on(x, y - 1)) quad([[a, q, z], [b, q, z], [b, q, -z], [a, q, -z]], [0, 1, 0]); if (!on(x, y + 1)) quad([[a, p, -z], [b, p, -z], [b, p, z], [a, p, z]], [0, -1, 0]);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); e = { g, m: new THREE.MeshLambertMaterial({ vertexColors: true }), flat: true };
    }
    geos.set(id, e);
  }
  const m = new THREE.Mesh(e.g, e.m); m.userData.flat = e.flat; if (magic) m.add(new THREE.Mesh(e.g, shine)); return m;
}
/** Objetos que se empuñan por el mango; el resto se sostiene de frente. */
export const gripped = (id: number) => { const it = itemDef(id); return !!it && (it.kind === 'tool' || it.kind === 'bow' || it.id === I.KNIFE || it.id === I.STICK); };
/** Coloca una malla con el punto `grip` (en su propio espacio, −0,5 a 0,5) justo en `at`. */
export function grab(m: THREE.Object3D, scale: number, rot: [number, number, number], grip: [number, number, number], at: [number, number, number]) { m.scale.setScalar(scale); m.rotation.set(...rot); m.position.set(...grip).multiplyScalar(-scale).applyEuler(m.rotation).add(new THREE.Vector3(...at)); }
const texs = new Map<HTMLCanvasElement, THREE.CanvasTexture>();
export function canvasTex(c: HTMLCanvasElement): THREE.CanvasTexture { let t = texs.get(c); if (!t) { t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.colorSpace = THREE.SRGBColorSpace; texs.set(c, t); } return t; }
