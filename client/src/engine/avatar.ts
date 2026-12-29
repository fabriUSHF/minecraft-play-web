import * as THREE from 'three';
import { TEAMS } from '../../../shared/modes.ts';
import type { Look } from '../../../shared/cosmetics.ts';
import { itemDef } from '../../../shared/items.ts';
import { F } from '../../../shared/protocol.ts';
import { grab, gripped, itemMesh } from './icons.ts';
import { PARTS, faceRect, paintSkin, type Face, type Part } from './skins.ts';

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

/** Personaje articulado con animaciones por código. */
export class Avatar {
  readonly root = new THREE.Group(); readonly mob?: string;
  private body = new THREE.Group(); private head = new THREE.Group(); private armR = new THREE.Group(); private armL = new THREE.Group(); private legR = new THREE.Group(); private legL = new THREE.Group(); private torso!: THREE.Mesh;
  private mat = new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.5 }); private deco: THREE.Object3D[] = []; private capeM: THREE.Object3D | null = null; private armorM: THREE.Mesh[] = [];
  private held: THREE.Object3D | null = null; private heldId = -1; private hand = new THREE.Group(); private slime: THREE.Mesh | null = null;
  private phase = 0; private amp = 0; private swingT = 1; private hurtT = 0; private bodyYaw = 0; private emoteK = -1; private emoteT = 0; private deadT = -1; private sneakA = 0;
  constructor(look: Look, mob?: string) {
    this.mob = mob; this.root.add(this.body);
    if (mob === 'slime') { this.slime = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), new THREE.MeshLambertMaterial({ color: '#6cc24f', transparent: true, opacity: 0.8 })); this.slime.position.y = 0.4; this.slime.castShadow = true; for (const x of [-0.2, 0.2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.05), lambert('#1f3d16')); e.position.set(x, 0.1, -0.45); this.slime.add(e); } this.body.add(this.slime); return; }
    if (mob === 'pig') { const P = '#eda0a0'; const b = (w: number, h: number, d: number, x: number, y: number, z: number, c = P) => { const m = box(w, h, d, c, x, y, z); this.body.add(m); return m; }; b(10, 8, 16, 0, 10, 0); b(8, 8, 8, 0, 13, -11); b(4, 3, 1.2, 0, 12, -15.5, '#d98383'); b(1, 1.4, 0.4, -2.6, 14.5, -15.1, '#2a1a1a'); b(1, 1.4, 0.4, 2.6, 14.5, -15.1, '#2a1a1a'); for (const [g, x, z] of [[this.legL, -3, -5], [this.legR, 3, -5], [this.armL, 3, 6], [this.armR, -3, 6]] as const) { g.position.set(x * U, 6 * U, z * U); g.add(box(4, 6, 4, '#dd8f8f', 0, -3, 0)); this.body.add(g); } return; }
    const part = (g: THREE.Group, p: Part, x: number, y: number, cy: number) => { const m = new THREE.Mesh(geos[p], this.mat); m.position.y = cy * U; m.castShadow = true; g.add(m); g.position.set(x * U, y * U, 0); this.body.add(g); return m; };
    part(this.head, 'head', 0, 24, 4); const t = new THREE.Group(); this.torso = part(t, 'body', 0, 12, 6); part(this.armR, 'arm', 6, 22, -4); part(this.armL, 'arm', -6, 22, -4); part(this.legR, 'leg', 2, 12, -6); part(this.legL, 'leg', -2, 12, -6);
    this.hand.position.set(0, -9 * U, -1 * U); this.armR.add(this.hand); this.setLook(look);
  }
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
  setHeld(id: number) {
    if (id === this.heldId) return; this.heldId = id; this.held?.removeFromParent(); this.held = id ? itemMesh(id) : null; if (!this.held) return;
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

  /** @param speed velocidad horizontal en m/s */
  update(dt: number, yaw: number, pitch: number, speed: number, flags: number) {
    if (this.hurtT > 0) { this.hurtT -= dt; const k = this.hurtT > 0 ? 0.55 : 0; this.mat.emissive.setRGB(k, 0, 0); if (this.slime) (this.slime.material as THREE.MeshLambertMaterial).emissive.setRGB(k, 0, 0); }
    if (this.deadT >= 0) { this.deadT += dt; this.body.rotation.z = Math.min(1, this.deadT * 3) * Math.PI / 2; if (this.deadT > 1) this.root.visible = false; return; }
    this.amp += (Math.min(1, speed / 4.5) - this.amp) * Math.min(1, dt * 10); this.phase += dt * Math.min(speed, 7) * 2.3;
    const w = Math.sin(this.phase) * this.amp, air = !(flags & F.GROUND);
    if (this.slime) { this.root.rotation.y = yaw; const q = air ? 1.15 : 1 - this.amp * 0.12; this.slime.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q)); this.slime.position.y = 0.4 * q; return; }
    if (this.mob === 'pig') { this.root.rotation.y = yaw; this.legR.rotation.x = this.armL.rotation.x = w * 0.7; this.legL.rotation.x = this.armR.rotation.x = -w * 0.7; return; }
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
