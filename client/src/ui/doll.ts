import * as THREE from 'three';
import type { Look } from '../../../shared/cosmetics.ts';
import { F } from '../../../shared/protocol.ts';
import { Avatar } from '../engine/avatar.ts';
import { Particles } from '../engine/particles.ts';

/** Maniquí 3D: enseña un personaje, se gira arrastrando. */
export class Doll {
  readonly el = document.createElement('canvas'); private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(32, 1, 0.1, 30); private av: Avatar; private fx = new Particles(); private yaw = 0.45; private spin = true; private raf = 0; private last = performance.now(); private t = 0; private look: Look; walk = false;
  constructor(look: Look) {
    this.look = look; this.el.className = 'doll'; this.gl = new THREE.WebGLRenderer({ canvas: this.el, alpha: true, antialias: true }); this.av = new Avatar(look); this.scene.add(this.av.root, this.fx.mesh, new THREE.HemisphereLight('#fff4e0', '#5a4a70', 2.4)); const l = new THREE.DirectionalLight('#ffe9c4', 2.2); l.position.set(2, 4, -5); this.scene.add(l);
    this.cam.position.set(0, 1.25, -5); this.cam.lookAt(0, 1.02, 0); let drag = false, px = 0; this.el.addEventListener('pointerdown', (e) => { drag = true; px = e.clientX; this.spin = false; this.el.setPointerCapture(e.pointerId); }); this.el.addEventListener('pointermove', (e) => { if (drag) { this.yaw += (e.clientX - px) * 0.012; px = e.clientX; } }); for (const k of ['pointerup', 'pointercancel']) this.el.addEventListener(k, () => { drag = false; });
    this.raf = requestAnimationFrame(this.frame);
  }
  set(look: Look) { this.look = look; this.av.setLook(look); }
  /** Con qué va equipado: armadura puesta y objeto en la mano. */
  wear(armor: number, held: number) { this.av.setArmor(armor); this.av.setHeld(held); }
  emote(k: number) { this.av.emote(k); }
  private frame = (n: number) => {
    this.raf = requestAnimationFrame(this.frame); const dt = Math.min(0.05, (n - this.last) / 1000); this.last = n; const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return; const r = Math.min(2, devicePixelRatio);
    if (this.el.width !== Math.floor(w * r) || this.el.height !== Math.floor(h * r)) { this.gl.setPixelRatio(r); this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w / h < 0.6 ? 42 : 32; this.cam.updateProjectionMatrix(); }
    if (this.spin) this.yaw += dt * 0.5; this.t += dt; if (this.look.trail && this.t > 0.09) { this.t = 0; this.fx.trail(this.look.trail, (Math.random() - 0.5) * 0.7, 0.05, 0.35); } this.av.root.rotation.y = this.yaw; this.av.update(dt, 0, 0, this.walk ? 4.3 : 0, F.GROUND); this.fx.update(dt, null); this.gl.render(this.scene, this.cam);
  };
  dispose() { cancelAnimationFrame(this.raf); this.av.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); }
}
