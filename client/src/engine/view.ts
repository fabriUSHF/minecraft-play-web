import { coarse } from '../device.ts';
import * as THREE from 'three';
import { B, BLOCKS, LIQ, brim, isPortal } from '../../../shared/blocks.ts';
import type { DropInfo, Env, Label } from '../../../shared/protocol.ts';
import { rng } from '../../../shared/rng.ts';
import type { World } from '../../../shared/world.ts';
import { onSettings, settings } from '../settings.ts';
import { freeSprite, textSprite } from './avatar.ts';
import { glint, itemMesh } from './icons.ts';
import { Light, relight } from './light.ts';
import { CHUNK, meshChunk, type MeshData } from './mesher.ts';
import { Particles } from './particles.ts';
import { LAYERS, T, layerData, layerOf } from './textures.ts';

const SKY: Record<Env['sky'], { top: string; low: string; sun: string; sunI: number; hemi: string; ground: string; hemiI: number; az: number; el: number; cloud: string }> = {
  day: { top: '#3f86e0', low: '#b9defb', sun: '#fff1d6', sunI: 2.5, hemi: '#cfe5ff', ground: '#8a7a5c', hemiI: 1.75, az: 0.7, el: 0.95, cloud: '#ffffff' },
  sunset: { top: '#4b4a92', low: '#ffb37a', sun: '#ffc48a', sunI: 2.5, hemi: '#e6c6d8', ground: '#7a5a50', hemiI: 1.55, az: 2.4, el: 0.42, cloud: '#ffd2b8' },
  night: { top: '#0b1030', low: '#2b3767', sun: '#a9bfff', sunI: 0.95, hemi: '#9db0ea', ground: '#4a4a68', hemiI: 1.5, az: 0.9, el: 0.85, cloud: '#3d4a7c' },
  end: { top: '#0a0614', low: '#2a1a3e', sun: '#e6c2ff', sunI: 1.4, hemi: '#b49ad8', ground: '#3a2c4a', hemiI: 1.3, az: 0.6, el: 1, cloud: '#3a2a55' },
  nether: { top: '#1c0504', low: '#4a120c', sun: '#ff8a4a', sunI: 0, hemi: '#ffb79a', ground: '#7a3320', hemiI: 1.9, az: 0.7, el: 1, cloud: '#000000' },
};
interface Chunk { solid?: THREE.Mesh; blend?: THREE.Mesh; dirty: boolean; cx: number; cz: number }
// La niebla mide distancia real, no profundidad: así tapa igual el centro que las esquinas de la pantalla.
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = length(mvPosition.xyz);\n#endif';
const time = { value: 0 }, tmp = new THREE.Color();

/** Material Lambert que muestrea un array de texturas y aplica la luz horneada por vértice. */
function voxelMaterial(tex: THREE.DataArrayTexture, blend: boolean, amb: { value: number }, sea: Record<'uSky' | 'uSun' | 'uSunC', { value: unknown }>) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: blend, alphaTest: blend ? 0 : 0.5, side: blend ? THREE.DoubleSide : THREE.FrontSide, depthWrite: !blend });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTiles = { value: tex }; s.uniforms.uTime = time; s.uniforms.uAmb = amb; Object.assign(s.uniforms, sea);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aTile; attribute vec4 aLit; varying vec3 vTile; varying vec4 vLit; varying vec3 vWorld; varying float vBack; uniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
vTile = aTile; vLit = aLit; vBack = normal.y; float sw = fract(aTile.z); if (sw > 0.05) { float wt = uTime * 1.5 + position.x * 0.55 + position.z * 0.4; vec2 gust = vec2(sin(wt) + sin(wt * 2.3 + position.y) * 0.4, cos(wt * 0.8 + position.y * 0.6)); transformed.xz += gust * (sw > 0.2 ? 0.055 : 0.018); }
if (aLit.z > 0.1 && aLit.z < 0.4 && normal.y > 0.5) transformed.y += (sin(uTime * 1.3 + position.x * 0.8) + cos(uTime * 1.1 + position.z * 0.9)) * 0.022 - 0.02;
vWorld = transformed;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uTiles; uniform float uTime; uniform float uAmb; varying vec3 vTile; varying vec4 vLit; varying vec3 vWorld; varying float vBack; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uSunC;')
      .replace('#include <map_fragment>', 'vec2 tuv = vTile.xy; float an = vLit.z; if (an > 0.9) tuv += vec2(sin(uTime * 0.7 + tuv.y * 3.0) * 0.12, uTime * 0.22); else if (an > 0.65) tuv = vec2(tuv.x + sin(uTime * 9.0 + floor(tuv.y * 16.0) * 0.7) * 0.07 * tuv.y, clamp(tuv.y * (1.0 + 0.16 * abs(sin(uTime * 7.0 + vWorld.x * 3.0))), 0.0, 0.99)); else if (an > 0.5) tuv.y += uTime * 0.16; else if (an > 0.4) tuv += vec2(sin(uTime * 0.25 + tuv.y * 6.283) * 0.05, uTime * 0.022); else if (an > 0.3) tuv.y += uTime * 0.7; else if (an > 0.1) tuv += vec2(uTime * 0.03, uTime * 0.05);\nvec4 tx = texture(uTiles, vec3(tuv, floor(vTile.z + 0.5))); diffuseColor *= tx;\nbool wet = an > 0.1 && an < 0.4;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
float sk = vLit.x * vLit.x; reflectedLight.directDiffuse *= smoothstep(0.35, 0.8, vLit.x); reflectedLight.indirectDiffuse *= mix(0.16 * uAmb, 1.0, sk);
float bl = vLit.y * vLit.y; totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.78, 0.5) * bl * mix(1.15, 0.45, sk) + diffuseColor.rgb * vLit.w * 0.55;
if (wet) { vec3 toEye = normalize(cameraPosition - vWorld); vec2 q = floor(vWorld.xz * 8.0) / 8.0; vec3 wn = normalize(vec3(sin(q.x * 1.7 + uTime * 1.1) * 0.05 + sin(q.y * 2.9 - uTime * 0.7) * 0.04, 1.0, cos(q.y * 1.9 + uTime * 0.9) * 0.05 + cos(q.x * 2.3 + uTime) * 0.04)); if (vBack < 0.5) wn = normal;
  float fr = vBack > 0.5 ? pow(1.0 - clamp(dot(toEye, wn), 0.0, 1.0), 3.0) : 0.15; float gl = vBack > 0.5 ? pow(max(dot(reflect(-toEye, wn), uSun), 0.0), 90.0) * smoothstep(0.5, 1.0, vLit.x) : 0.0; totalEmissiveRadiance += uSky * fr * 0.55 * sk + uSunC * gl * 1.4; diffuseColor.a = clamp(diffuseColor.a + fr * 0.3 + gl, 0.0, 0.96); }`);
  };
  return m;
}

export class View {
  readonly canvas: HTMLCanvasElement; readonly gl: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(75, 1, 0.05, 600); readonly fx = new Particles();
  readonly handScene = new THREE.Scene(); readonly handCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  world: World | null = null; private light: Light | null = null; private chunks = new Map<string, Chunk>(); private dirty = new Map<string, [number, number, number, number]>(); private queue: Chunk[] = [];
  private amb = { value: 1 }; private mats: { solid: THREE.Material; blend: THREE.Material }; private sun = new THREE.DirectionalLight('#fff', 2); private hemi = new THREE.HemisphereLight('#fff', '#888', 1); private sky: THREE.Mesh; private skyU: Record<string, { value: unknown }>; private clouds = new THREE.Group(); private sunDir = new THREE.Vector3(); private fogFar = 120;
  private drops = new Map<number, { o: THREE.Object3D; t: number; gone?: { to: () => THREE.Vector3 | null; t: number } }>(); private shots = new Map<number, { o: THREE.Object3D; v: THREE.Vector3; g: number; k: string; t: number }>(); private labels: THREE.Sprite[] = []; private zoneM: THREE.Mesh | null = null; private zoneR = 0; private zoneTo = 0; private outline: THREE.LineSegments; private crack: THREE.Mesh; private crackTex: THREE.CanvasTexture[] = [];
  private handKey = new THREE.DirectionalLight('#fff', 1.2); private handHemi = new THREE.HemisphereLight('#fff', '#998', 2.2); lost = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas; this.gl = new THREE.WebGLRenderer({ canvas, antialias: !coarse, powerPreference: 'high-performance' }); this.gl.autoClear = false; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.toneMapping = THREE.NoToneMapping;
    const tex = new THREE.DataArrayTexture(layerData() as Uint8Array<ArrayBuffer>, T, T, LAYERS.length); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapLinearFilter; tex.generateMipmaps = true; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4; tex.needsUpdate = true;
        this.sun.castShadow = true; const sc = this.sun.shadow.camera; sc.left = sc.bottom = -46; sc.right = sc.top = 46; sc.near = 1; sc.far = 240; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05; this.scene.add(this.sun, this.sun.target, this.hemi, this.clouds, this.fx.mesh);
    this.skyU = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, dir: { value: this.sunDir }, stars: { value: 0 }, disc: { value: 1 } };
    const sea = { uSky: this.skyU.low!, uSun: this.skyU.dir!, uSunC: this.skyU.sunC! }; this.mats = { solid: voxelMaterial(tex, false, this.amb, sea), blend: voxelMaterial(tex, true, this.amb, sea) };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 d; uniform vec3 top, low, sunC, dir; uniform float stars, disc; float h(vec3 p){ return fract(sin(dot(p, vec3(12.98, 78.2, 37.7))) * 43758.5); }
      void main(){ vec3 n = normalize(d); vec3 c = mix(low, top, smoothstep(-0.05, 0.6, n.y)); c = mix(c, low * 0.8, smoothstep(0.0, -0.7, n.y)); vec3 r = normalize(cross(dir, vec3(0.0, 1.0, 0.0))), u = cross(r, dir); float f = dot(n, dir); vec2 q = vec2(dot(n, r), dot(n, u)); q = floor(q * 90.0 + 0.5) / 90.0; float s = max(abs(q.x), abs(q.y)); if (f > 0.0 && disc > 0.5) { c += sunC * 0.28 * pow(max(f, 0.0), 24.0); if (s < 0.075) c = mix(sunC, vec3(1.0), s < 0.055 ? 0.75 : 0.25); }
      if (stars > 0.0 && n.y > 0.0 && s > 0.08) { vec3 g = floor(n * 95.0); if (h(g) > 0.9975) c += vec3(stars) * h(g + 3.0) * smoothstep(0.0, 0.3, n.y); } gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      }` })); this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#0a0a0f', transparent: true, opacity: 0.65 })); this.outline.visible = false; this.scene.add(this.outline);
    const r = rng(3); const cc = document.createElement('canvas'); cc.width = cc.height = 16; const g = cc.getContext('2d')!; const pts: [number, number][] = []; for (let a = 0; a < 7; a++) { let x = 8, y = 8; const dx = Math.cos(a * 0.9 + r()), dy = Math.sin(a * 0.9 + r()); for (let i = 0; i < 9; i++) { pts.push([Math.floor(x), Math.floor(y)]); x += dx + (r() - 0.5) * 1.3; y += dy + (r() - 0.5) * 1.3; } } pts.sort((a, b) => Math.hypot(a[0] - 8, a[1] - 8) - Math.hypot(b[0] - 8, b[1] - 8));
    for (let s = 1; s <= 8; s++) { const q = document.createElement('canvas'); q.width = q.height = 16; const h = q.getContext('2d')!; h.fillStyle = 'rgba(10,8,8,.72)'; for (const [x, y] of pts.slice(0, Math.floor(pts.length * s / 8))) h.fillRect(x, y, 1, 1); const t = new THREE.CanvasTexture(q); t.magFilter = t.minFilter = THREE.NearestFilter; this.crackTex.push(t); } void g;
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.004, 1.004, 1.004), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })); this.crack.visible = false; this.scene.add(this.crack); this.handScene.add(this.handHemi, this.handKey);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });
    addEventListener('resize', () => this.resize()); onSettings(() => this.apply()); this.apply();
  }
  private apply() { this.gl.shadowMap.enabled = this.sun.castShadow = settings.shadows > 0; const s = settings.shadows > 1 ? 4096 : 2048; if (this.sun.shadow.mapSize.x !== s) { this.sun.shadow.mapSize.set(s, s); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } for (const m of Object.values(this.mats)) m.needsUpdate = true; this.setFog(); this.resize(); }
  /** En vertical se abre el ángulo para no ver el mundo por una rendija. */
  fov() { return Math.max(settings.fov, Math.min(100, 2 * Math.atan(Math.tan(0.48) / this.cam.aspect) * 180 / Math.PI)); }
  resize() { const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(Math.min(devicePixelRatio, 2) * settings.scale); this.gl.setSize(w, h, false); this.cam.aspect = this.handCam.aspect = w / Math.max(1, h); this.cam.fov = this.fov(); this.cam.updateProjectionMatrix(); this.handCam.updateProjectionMatrix(); }
  private setFog() { const far = Math.min(this.fogFar, settings.dist * CHUNK), f = this.scene.fog as THREE.Fog | null; if (f) { f.near = far * 0.55; f.far = far; } }

  /** Mar abierto más allá del borde del mapa, con el mismo material que el agua de dentro y un fondo oscuro. */
  private ocean: THREE.Group | null = null;
  private setOcean(w: World, y?: number) {
    this.ocean?.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.ocean?.removeFromParent(); this.ocean = null; if (y === undefined) return;
    const C = 16, R = 18, pos: number[] = [], uv: number[] = [], lit: number[] = [], col: number[] = [], nor: number[] = [], L = layerOf('water'); for (let z = -R; z < w.sz / C + R; z++) for (let x = -R; x < w.sx / C + R; x++) { if (x >= 0 && z >= 0 && x < w.sx / C && z < w.sz / C) continue; for (const [a, b] of [[0, 1], [1, 1], [1, 0], [0, 1], [1, 0], [0, 0]] as const) { pos.push((x + a) * C, 0, (z + b) * C); uv.push(a * C, b * C, L); lit.push(1, 0, 0.235, 0); col.push(1, 1, 1); nor.push(0, 1, 0); } }
    const g = new THREE.BufferGeometry(), f = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); f('position', pos, 3); f('aTile', uv, 3); f('aLit', lit, 4); f('color', col, 3); f('normal', nor, 3); const top = new THREE.Mesh(g, this.mats.blend), bed = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#1f3f6e' })); top.position.y = y + 0.875; bed.position.y = y - 9; top.renderOrder = 1; this.ocean = new THREE.Group(); this.ocean.add(bed, top); this.scene.add(this.ocean);
  }
  /** Mezcla cielo, sol y niebla según la hora: 0 amanece, 0,25 mediodía, 0,5 anochece, 0,75 medianoche. */
  daytime(t: number) {
    const a = t * Math.PI * 2, up = Math.sin(a), day = Math.max(0, Math.min(1, (up + 0.12) / 0.4)), glow = Math.max(0, 1 - Math.abs(up) / 0.32) * (day > 0.02 ? 1 : 0.5), D = SKY.day, N = SKY.night, S = SKY.sunset;
    const mix = (k: 'top' | 'low' | 'sun' | 'hemi' | 'ground', out: THREE.Color, g = glow * 0.75) => out.set(N[k]).lerp(tmp.set(D[k]), day).lerp(tmp.set(S[k]), g); mix('top', this.skyU.top!.value as THREE.Color, glow * 0.45); mix('low', this.skyU.low!.value as THREE.Color); mix('sun', this.skyU.sunC!.value as THREE.Color); this.skyU.stars!.value = 1 - day;
    // De noche manda la luna, en el lado contrario; ninguna baja del horizonte para que las sombras no se disparen.
    const moon = up < -0.05, e = moon ? a + Math.PI : a; this.sunDir.set(Math.cos(e), Math.max(0.16, Math.sin(e)), 0.32).normalize(); mix('sun', this.sun.color); this.sun.intensity = moon ? 0.5 * Math.min(1, (-up - 0.05) / 0.2) : D.sunI * Math.min(1, Math.max(0, up + 0.05) / 0.3);
    mix('hemi', this.hemi.color); mix('ground', this.hemi.groundColor); this.hemi.intensity = 0.5 + (D.hemiI - 0.5) * day; (this.scene.fog as THREE.Fog).color.copy(this.skyU.low!.value as THREE.Color); this.handDay = 1 + 1.4 * day; this.cloudU.color.value.set(N.cloud).lerp(tmp.set(D.cloud), day).lerp(tmp.set(S.cloud), glow * 0.8); this.cloudU.op.value = 0.5 + 0.35 * day;
  }

  load(w: World, env: Env) {
    this.unload(); this.world = w; this.light = new Light(w); const s = SKY[env.sky]; this.amb.value = (env.ambient ?? 1) * 1.6;
    (this.skyU.top!.value as THREE.Color).set(s.top); (this.skyU.low!.value as THREE.Color).set(s.low); (this.skyU.sunC!.value as THREE.Color).set(s.sun); this.skyU.stars!.value = env.sky === 'night' || env.sky === 'end' ? 1 : 0; const hell = env.sky === 'nether'; this.skyU.disc!.value = hell ? 0 : 1; this.open = !hell; this.clouds.visible = !hell; this.sky.visible = true; this.gl.shadowMap.autoUpdate = !hell; this.sunk = 0; this.canvas.classList.remove('sunk');
    this.sunDir.set(Math.cos(s.az) * Math.cos(s.el), Math.sin(s.el), Math.sin(s.az) * Math.cos(s.el)).normalize(); this.sun.color.set(s.sun); this.sun.intensity = s.sunI; this.hemi.color.set(s.hemi); this.hemi.groundColor.set(s.ground); this.hemi.intensity = s.hemiI; this.fogFar = env.fog; this.scene.fog = new THREE.Fog(s.low, 50, 100); this.setFog(); this.handDay = env.sky === 'night' ? 1.6 : 2.4;
    this.setOcean(w, env.sea); this.makeClouds(s.cloud, env.sky === 'night' ? 0.5 : 0.85);
    for (let cz = 0; cz * CHUNK < w.sz; cz++) for (let cx = 0; cx * CHUNK < w.sx; cx++) { const c: Chunk = { cx, cz, dirty: true }; this.chunks.set(cx + ',' + cz, c); this.queue.push(c); }
  }
  /** Nubes de bloques con volumen: una rejilla que se repite sin costura y se difumina a lo lejos. */
  private cloudU = { color: { value: new THREE.Color() }, op: { value: 1 }, off: { value: new THREE.Vector2() } };
  private makeClouds(color: string, op: number) {
    this.cloudU.color.value.set(color); this.cloudU.op.value = op; if (this.clouds.children.length) return;
    const N = 56, C = 13, r = rng(77), lat = (n: number) => { const g = Array.from({ length: n * n }, r); return (x: number, z: number) => { const a = x / N * n, b = z / N * n, i = Math.floor(a), k = Math.floor(b), u = a - i, v = b - k, q = (p: number, o: number) => g[(o % n) * n + p % n]!; return (q(i, k) * (1 - u) + q(i + 1, k) * u) * (1 - v) + (q(i, k + 1) * (1 - u) + q(i + 1, k + 1) * u) * v; }; }, big = lat(7), fine = lat(20), on = (x: number, z: number) => { x = (x + N) % N; z = (z + N) % N; return big(x, z) * 0.62 + fine(x, z) * 0.38 > 0.565; };
    const pos: number[] = [], mid: number[] = [], lum: number[] = [], quad = (cx: number, cz: number, l: number, p: number[][]) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]!); mid.push(cx, cz); lum.push(l); } }, h = C / 2, y = 5;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (on(x, z)) { const X = x * C, Z = z * C; quad(X, Z, 1, [[-h, y, h], [h, y, h], [h, y, -h], [-h, y, -h]]); quad(X, Z, 0.8, [[-h, 0, -h], [h, 0, -h], [h, 0, h], [-h, 0, h]]); if (!on(x + 1, z)) quad(X, Z, 0.92, [[h, 0, h], [h, 0, -h], [h, y, -h], [h, y, h]]); if (!on(x - 1, z)) quad(X, Z, 0.92, [[-h, 0, -h], [-h, 0, h], [-h, y, h], [-h, y, -h]]); if (!on(x, z + 1)) quad(X, Z, 0.87, [[-h, 0, h], [h, 0, h], [h, y, h], [-h, y, h]]); if (!on(x, z - 1)) quad(X, Z, 0.87, [[h, 0, -h], [-h, 0, -h], [-h, y, -h], [h, y, -h]]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('mid', new THREE.Float32BufferAttribute(mid, 2)); g.setAttribute('lum', new THREE.Float32BufferAttribute(lum, 1)); const L = (N * C).toFixed(1);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, uniforms: this.cloudU, vertexShader: `attribute vec2 mid; attribute float lum; uniform vec2 off; varying float l, a; void main(){ vec2 c = mod(mid + off, ${L}) - ${L} * 0.5; l = lum; a = 1.0 - smoothstep(190.0, 340.0, length(c)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(c.x, 0.0, c.y), 1.0); }`, fragmentShader: 'uniform vec3 color; uniform float op; varying float l, a; void main(){ if (a < 0.01) discard; gl_FragColor = vec4(color * l, op * a);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = -5; this.clouds.add(m); this.clouds.position.y = 104;
  }
  /** Luz del sitio entre 0 y 1: oscurece criaturas y mano dentro de las cuevas. */
  lum(x: number, y: number, z: number) { const w = this.world, l = this.light; if (!w || !l) return 1; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); if (X < 0 || Y < 0 || Z < 0 || X >= w.sx || Y >= w.sy || Z >= w.sz) return 1; const i = (Y * w.sz + Z) * w.sx + X, s = l.sky[i]! / 15, b = l.blk[i]! / 15; return Math.max(0.125 * this.amb.value, s * s, Math.min(1, b * 1.1)); }
  /** Bajo el agua la vista se acorta y todo se tiñe de azul; dentro de la lava casi no se ve. */
  private sunk = 0; private open = true; private dry = new THREE.Color(); private handL = 1; private handDay = 2.2;
  private dive(p: THREE.Vector3, dt: number) {
    const w = this.world, f = this.scene.fog as THREE.Fog | null; if (!w || !f) return; const X = Math.floor(p.x), Y = Math.floor(p.y - 0.06), Z = Math.floor(p.z), id = w.get(X, Y, Z), on = LIQ[id] && p.y - 0.06 < Y + (LIQ[w.get(X, Y + 1, Z)] ? 1 : brim(id)) ? LIQ[id]! : 0; if (on !== this.sunk) { if (!this.sunk) this.dry.copy(f.color); this.sunk = on; if (!on) { f.color.copy(this.dry); this.setFog(); } this.canvas.classList.toggle('sunk', on === 1); this.sky.visible = !on; this.clouds.visible = !on && this.open; if (!on) this.gl.setClearColor('#000000'); } if (on) { if (on === 2) { f.color.set('#d2480c'); f.near = 0; f.far = 2.6; } else { f.color.set('#1c4d93').multiplyScalar(Math.max(0.35, Math.min(1, this.hemi.intensity / 1.6))); f.near = 1; f.far = 34; } this.gl.setClearColor(f.color); }
    this.handL += (this.lum(p.x, p.y, p.z) - this.handL) * Math.min(1, dt * 6); this.handKey.intensity = 1.2 * this.handL; this.handHemi.intensity = this.handDay * this.handL;
  }
  unload() {
    for (const c of this.chunks.values()) this.freeChunk(c); this.chunks.clear(); this.queue = []; this.dirty.clear(); for (const d of this.drops.values()) d.o.removeFromParent(); this.drops.clear(); for (const s of this.shots.values()) s.o.removeFromParent(); this.shots.clear(); this.setLabels([]); this.zone(0, 0, 0); this.ocean?.removeFromParent(); this.ocean = null; this.fx.clear(); this.outline.visible = this.crack.visible = false; this.world = null;
  }
  private freeChunk(c: Chunk) { for (const k of ['solid', 'blend'] as const) { const m = c[k]; if (m) { m.removeFromParent(); m.geometry.dispose(); c[k] = undefined; } } }
  private build(c: Chunk) {
    const d = meshChunk(this.world!, this.light!, c.cx, c.cz); this.freeChunk(c); c.dirty = false;
    const mk = (m: MeshData | null, blend: boolean) => { if (!m) return undefined; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3, true)); g.setAttribute('aTile', new THREE.BufferAttribute(m.uv, 3)); g.setAttribute('color', new THREE.BufferAttribute(m.col, 3, true)); g.setAttribute('aLit', new THREE.BufferAttribute(m.lit, 4, true)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeBoundingSphere(); const q = new THREE.Mesh(g, blend ? this.mats.blend : this.mats.solid); q.castShadow = !blend; q.receiveShadow = true; q.matrixAutoUpdate = false; if (blend) q.renderOrder = 2; this.scene.add(q); return q; };
    c.solid = mk(d.solid, false); c.blend = mk(d.blend, true);
  }
  /** Aplica cambios de bloques y marca lo que hay que volver a mallar. */
  setBlocks(b: number[]) {
    const w = this.world; if (!w || !this.light) return; const zones = new Map<number, { x0: number; z0: number; x1: number; z1: number; how: number }>();
    for (let i = 0; i < b.length; i += 4) { const x = b[i]!, y = b[i + 1]!, z = b[i + 2]!, id = b[i + 3]!, old = w.get(x, y, z); if (old === id) continue; w.set(x, y, z, id); const k = (x >> 5) * 512 + (z >> 5), q = zones.get(k), how = relight(old, id); if (q) { q.x0 = Math.min(q.x0, x); q.x1 = Math.max(q.x1, x); q.z0 = Math.min(q.z0, z); q.z1 = Math.max(q.z1, z); q.how = Math.max(q.how, how); } else zones.set(k, { x0: x, x1: x, z0: z, z1: z, how }); }
    // Los cambios se agrupan por zonas para no recalcular medio mapa cuando corre agua en dos sitios a la vez.
    for (const { x0, z0, x1, z1, how } of zones.values()) {
    const r = how === 2 ? 14 : how ? 5 : 1; // La luz se recalcula solo alrededor del cambio.
    if (how) this.light.region(x0 - r, z0 - r, x1 + r, z1 + r); for (let cz = Math.floor((z0 - r) / CHUNK); cz <= Math.floor((z1 + r) / CHUNK); cz++) for (let cx = Math.floor((x0 - r) / CHUNK); cx <= Math.floor((x1 + r) / CHUNK); cx++) { const c = this.chunks.get(cx + ',' + cz); if (!c || c.dirty) continue; c.dirty = true; const near = cx * CHUNK - 2 <= x1 && (cx + 1) * CHUNK + 2 > x0 && cz * CHUNK - 2 <= z1 && (cz + 1) * CHUNK + 2 > z0; near ? this.queue.unshift(c) : this.queue.push(c); }
    }
  }
  get pending() { return this.queue.length / Math.max(1, this.chunks.size); }
  private work(ms: number, x: number, z: number, sort: boolean) { if (!this.queue.length) return; if (sort) this.queue.sort((a, b) => Math.hypot(a.cx * CHUNK + 8 - x, a.cz * CHUNK + 8 - z) - Math.hypot(b.cx * CHUNK + 8 - x, b.cz * CHUNK + 8 - z)); const t = performance.now(); do this.build(this.queue.shift()!); while (this.queue.length && performance.now() - t < ms); }

  // ------------------------------------------------------------ Elementos dinámicos
  setLabels(l: Label[]) { for (const s of this.labels) freeSprite(s); this.labels = l.map((q) => { const s = textSprite(q.text, q.color, (q.size ?? 1) * 1.6, false); s.position.set(q.x, q.y, q.z); this.scene.add(s); return s; }); }
  drop(d: DropInfo) { const old = this.drops.get(d.id); if (old) { old.o.position.set(d.x, d.y, d.z); return; } const m = itemMesh(d.item); if (!m) return; const g = new THREE.Group(); m.scale.setScalar(m.userData.flat ? 0.42 : 0.26); m.position.y = 0.28; m.castShadow = true; g.add(m); g.position.set(d.x, d.y, d.z); this.scene.add(g); this.drops.set(d.id, { o: g, t: Math.random() * 6 }); }
  undrop(id: number, to?: () => THREE.Vector3 | null) { const d = this.drops.get(id); if (!d) return; if (to) d.gone = { to, t: 0 }; else { d.o.removeFromParent(); this.drops.delete(id); } }
  shot(id: number, k: string, p: THREE.Vector3, v: THREE.Vector3) { let o: THREE.Object3D; if (k === 'tnt') { o = itemMesh(29)!; o.scale.setScalar(0.98); (o as THREE.Mesh).material = ((o as THREE.Mesh).material as THREE.MeshLambertMaterial[]).map((m) => m.clone()); } else if (k === 'arrow') { o = new THREE.Group(); const a = itemMesh(272)!; a.rotation.z = -Math.PI / 4; const h = new THREE.Group(); h.add(a); h.rotation.y = Math.PI / 2; o.add(h); o.scale.setScalar(0.75); } else { o = itemMesh({ snowball: 273, pearl: 274, fireball: 275, ember: 275 }[k] ?? 273)!; o.scale.setScalar(k === 'fireball' ? 0.7 : 0.4); } o.position.copy(p); this.scene.add(o); this.shots.set(id, { o, v: v.clone(), g: k === 'fireball' || k === 'ember' || k === 'tnt' ? 0 : 20, k, t: 0 }); }
  unshot(id: number) { const s = this.shots.get(id); if (s) { s.o.removeFromParent(); this.shots.delete(id); } }
  zone(x: number, z: number, r: number) { if (!r) { this.zoneM?.removeFromParent(); this.zoneM = null; return; } if (!this.zoneM) { this.zoneM = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 140, 72, 1, true), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: time }, vertexShader: 'varying vec3 p; void main(){ p = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p,1.0); }', fragmentShader: 'varying vec3 p; uniform float t; void main(){ float s = step(0.5, fract((p.y + t * 2.0 + atan(p.z, p.x)) * 0.25)); gl_FragColor = vec4(1.0, 0.32, 0.26, 0.13 + s * 0.11); }' })); this.zoneM.renderOrder = 3; this.scene.add(this.zoneM); this.zoneR = r; } this.zoneTo = r; this.zoneM.position.set(x, 40, z); }
  select(x: number, y: number, z: number, id: number, prog = 0) { if (!id) { this.outline.visible = this.crack.visible = false; return; } const b = BLOCKS[id]!, q = b.shape === 'cross' ? [0.15, 0, 0.15, 0.85, 0.85, 0.85] : b.hit ?? b.box; for (const o of [this.outline, this.crack]) { o.position.set(x + (q[0]! + q[3]!) / 2, y + (q[1]! + q[4]!) / 2, z + (q[2]! + q[5]!) / 2); o.scale.set(q[3]! - q[0]! + 0.004, q[4]! - q[1]! + 0.004, q[5]! - q[2]! + 0.004); } this.outline.visible = true; this.crack.visible = prog > 0; if (prog > 0) (this.crack.material as THREE.MeshBasicMaterial).map = this.crackTex[Math.min(7, Math.floor(prog * 8))]!; }

  /** Chispas de la lava, humo del fuego y motas del portal: se miran unas pocas celdas cercanas al azar por fotograma. */
  private sparks() {
    const w = this.world, p = this.cam.position, r = Math.random; if (!w) return;
    for (let n = 0; n < 22; n++) { const x = Math.floor(p.x + (r() - 0.5) * 22), y = Math.floor(p.y + (r() - 0.55) * 14), z = Math.floor(p.z + (r() - 0.5) * 22), id = w.get(x, y, z); if (!id) continue; if (LIQ[id] === 2) { if (r() < 0.16 && !w.get(x, y + 1, z)) this.fx.add(x + r(), y + 0.95, z + r(), (r() - 0.5) * 1.4, 2.4 + r() * 2.4, (r() - 0.5) * 1.4, 0.8, 0.08, 9, r() < 0.5 ? '#ffb03a' : '#ff6a1a'); } else if (id === B.FIRE) this.fx.add(x + r(), y + 0.8, z + r(), 0, 1 + r(), 0, 1.1, 0.12, -0.5, '#4a4444'); else if (isPortal(id)) for (let k = 0; k < 2; k++) this.fx.add(x + 0.5 + (r() - 0.5) * 2.4, y + r(), z + 0.5 + (r() - 0.5) * 2.4, (r() - 0.5) * 0.8, 0.2, (r() - 0.5) * 0.8, 1.1, 0.07, 0, r() < 0.5 ? '#b04af0' : '#7a2ad0'); else if (id === B.ENCHANTING && r() < 0.6) { const a = r() * 6.3; this.fx.add(x + 0.5 + Math.cos(a) * 1.5, y + 1.7, z + 0.5 + Math.sin(a) * 1.5, -Math.cos(a) * 1.5, -0.4, -Math.sin(a) * 1.5, 0.9, 0.06, 0, r() < 0.5 ? '#d9b8ff' : '#8a5af0'); } }
  }
  frame(dt: number, hand: boolean) {
    if (this.lost) return; time.value += dt; glint(dt); this.sparks(); const p = this.cam.position; this.work(this.pending > 0.1 ? 12 : 5, p.x, p.z, this.pending > 0.05);
    const far = settings.dist * CHUNK + 12; for (const c of this.chunks.values()) { const v = Math.hypot(c.cx * CHUNK + 8 - p.x, c.cz * CHUNK + 8 - p.z) < far; if (c.solid) c.solid.visible = v; if (c.blend) c.blend.visible = v; }
    for (const [id, d] of this.drops) { d.t += dt; const m = d.o.children[0]!; m.rotation.y = d.t * 1.6; m.position.y = 0.3 + Math.sin(d.t * 2.4) * 0.07; if (d.gone) { const to = d.gone.to(); d.gone.t += dt; if (!to || d.gone.t > 0.18) { d.o.removeFromParent(); this.drops.delete(id); } else d.o.position.lerp(to, Math.min(1, d.gone.t * 5)); } }
    for (const s of this.shots.values()) { s.t += dt; if (s.k === 'tnt') { const f = Math.floor(s.t * 5) % 2 ? 0.75 : 0; for (const m of (s.o as THREE.Mesh).material as THREE.MeshLambertMaterial[]) m.emissive.setScalar(f); s.o.scale.setScalar(0.98 + Math.max(0, s.t - 2.2) * 0.4); continue; } s.o.position.addScaledVector(s.v, dt); s.v.y -= s.g * dt; if (s.k === 'arrow') s.o.lookAt(s.o.position.clone().sub(s.v)); else { s.o.rotation.y += dt * 9; } if (s.k === 'fireball' || s.k === 'ember') this.fx.trail('flame', s.o.position.x, s.o.position.y, s.o.position.z); }
    if (this.zoneM) { this.zoneR += (this.zoneTo - this.zoneR) * Math.min(1, dt * 1.5); this.zoneM.scale.set(this.zoneR, 1, this.zoneR); }
    for (const l of this.labels) { const d = l.position.distanceTo(p); l.material.opacity = Math.min(1, Math.max(0, (62 - d) / 14)); l.visible = d < 62; }
    this.fx.update(dt, this.world); this.sky.position.copy(p); this.clouds.position.x = p.x; this.clouds.position.z = p.z; this.cloudU.off.value.set(time.value * 1.1 - p.x, -p.z); this.dive(p, dt);
    // La sombra se mueve a saltos de un téxel para que no tiemble.
    const st = 92 / this.sun.shadow.mapSize.x * 8, t = this.sun.target.position; t.set(Math.round(p.x / st) * st, Math.round(p.y / st) * st, Math.round(p.z / st) * st); this.sun.position.copy(t).addScaledVector(this.sunDir, 120);
    this.gl.clear(); this.gl.render(this.scene, this.cam); if (hand) { this.gl.clearDepth(); this.gl.render(this.handScene, this.handCam); }
  }
}
