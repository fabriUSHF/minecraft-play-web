import type { BlockDef } from '../../../shared/blocks.ts';
import { onSettings, settings } from '../settings.ts';

/** Todo el sonido se sintetiza con WebAudio: ruido filtrado y osciladores con envolvente. */
let ctx: AudioContext | null = null, master: GainNode, sfxBus: GainNode, musBus: GainNode, noise: AudioBuffer;
const ear = { x: 0, y: 0, z: 0, yaw: 0 };
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return; }
  try { ctx = new AudioContext(); } catch { return; }
  master = ctx.createGain(); const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination); sfxBus = ctx.createGain(); musBus = ctx.createGain(); sfxBus.connect(master); musBus.connect(master);
  const echo = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(); echo.delayTime.value = 0.38; fb.gain.value = 0.38; wet.gain.value = 0.3; musBus.connect(echo); echo.connect(fb).connect(echo); echo.connect(wet).connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; vol(); setInterval(music, 200);
}
const vol = () => { if (!ctx) return; master.gain.value = settings.master; sfxBus.gain.value = settings.sfx; musBus.gain.value = settings.music * 0.55; };
onSettings(vol);
export function listener(x: number, y: number, z: number, yaw: number) { Object.assign(ear, { x, y, z, yaw }); }

function out(g: number, at?: At): AudioNode | null {
  if (!ctx) return null; const a = ctx.createGain(); if (!at) { a.gain.value = g; a.connect(sfxBus); return a; }
  const dx = at.x - ear.x, dz = at.z - ear.z, d = Math.hypot(dx, at.y - ear.y, dz); if (d > 30) return null; a.gain.value = g / (1 + (d / 5) ** 1.6); const p = ctx.createStereoPanner(); p.pan.value = d < 0.5 ? 0 : Math.max(-0.85, Math.min(0.85, (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d)); a.connect(p).connect(sfxBus); return a;
}
function hiss(o: AudioNode, f: number, q: number, len: number, g: number, delay = 0, type: BiquadFilterType = 'bandpass', f2 = f) { const t = ctx!.currentTime + delay, s = ctx!.createBufferSource(), b = ctx!.createBiquadFilter(), e = ctx!.createGain(); s.buffer = noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + len); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(b).connect(e).connect(o); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02); }
function tone(o: AudioNode, f: number, len: number, g: number, delay = 0, type: OscillatorType = 'triangle', f2 = f, att = 0.004) { const t = ctx!.currentTime + delay, s = ctx!.createOscillator(), e = ctx!.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (f2 !== f) s.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + len); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + att); e.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(e).connect(o); s.start(t); s.stop(t + len + 0.02); }
interface At { x: number; y: number; z: number }

const MAT: Record<BlockDef['sound'], [f: number, q: number, tone: number]> = { stone: [1500, 1.2, 0], wood: [620, 2.4, 170], grass: [2600, 0.8, 0], sand: [3400, 0.6, 0], wool: [480, 0.8, 0], glass: [4600, 5, 1900], snow: [5200, 0.7, 0] };
export function blockSound(k: 'step' | 'break' | 'place' | 'hit', m: BlockDef['sound'], at?: At) {
  const o = out({ step: 0.24, hit: 0.3, place: 0.6, break: 0.75 }[k], at); if (!o) return; const [f, q, t] = MAT[m], r = 0.88 + Math.random() * 0.24;
  if (k === 'step' || k === 'hit') { hiss(o, f * r, q, 0.09, 0.8); if (t) tone(o, t * r, 0.06, 0.25); hiss(o, 220, 1, 0.05, 0.6); } else if (k === 'place') { hiss(o, f * r * 0.8, q, 0.1, 0.9); tone(o, (t || 200) * r, 0.08, 0.5, 0, 'triangle', (t || 200) * 0.6); } else { for (let i = 0; i < 4; i++) hiss(o, f * (0.7 + Math.random() * 0.6), q, 0.13, 0.7, i * 0.035); if (t) tone(o, t * r, 0.12, 0.35); }
}
const arp = (o: AudioNode, n: number[], step: number, len: number, g: number, type: OscillatorType = 'triangle') => n.forEach((f, i) => tone(o, f, len, g, i * step, type));
const FX: Record<string, (o: AudioNode, d: number) => void> = {
  snap: (o) => { hiss(o, 2400, 2, 0.1, 1); tone(o, 900, 0.09, 0.5, 0, 'square', 260); hiss(o, 1200, 1.5, 0.16, 0.6, 0.06); }, orb: (o) => tone(o, 1100 + Math.random() * 700, 0.14, 0.26, 0, 'sine', 2300), levelup: (o) => arp(o, [659, 784, 988, 1319, 1568], 0.07, 0.4, 0.26), hum: (o) => { tone(o, 74, 2.6, 0.5, 0, 'sawtooth', 190, 0.6); hiss(o, 260, 3, 2.6, 0.6, 0, 'bandpass', 1500); },
  fizz: (o) => { hiss(o, 5200, 0.7, 0.55, 0.7, 0, 'highpass', 2400); }, splash: (o) => { hiss(o, 900, 0.8, 0.28, 0.9, 0, 'bandpass', 380); hiss(o, 2200, 1, 0.16, 0.4, 0.07); }, lava: (o) => { hiss(o, 320, 1.4, 0.4, 1.1, 0, 'bandpass', 140); tone(o, 120, 0.22, 0.4, 0.05, 'sine', 70); }, ignite: (o) => { hiss(o, 5000, 3, 0.05, 0.8); hiss(o, 800, 0.8, 0.45, 0.7, 0.05, 'bandpass', 1700); }, enchant: (o) => { arp(o, [784, 1175, 988, 1480, 1976], 0.08, 0.7, 0.2, 'sine'); tone(o, 196, 1.2, 0.25, 0, 'sine', 392, 0.2); }, anvil: (o) => { for (const [f, g] of [[1480, 0.4], [2217, 0.26], [3110, 0.16]] as const) { tone(o, f, 0.5, g, 0, 'square'); tone(o, f, 0.7, g, 0.16, 'square'); } hiss(o, 3000, 1, 0.06, 0.8); }, ghast: (o) => { tone(o, 880, 0.55, 0.32, 0, 'sine', 1250, 0.08); tone(o, 1250, 0.7, 0.3, 0.42, 'sine', 540, 0.05); },
  fuse: (o) => hiss(o, 3800, 1.5, 1.5, 0.9, 0, 'bandpass', 6800), burn: (o) => { hiss(o, 900, 0.8, 0.3, 0.35); hiss(o, 2600, 2, 0.12, 0.25, 0.08); }, grow: (o) => arp(o, [523, 784, 1047], 0.06, 0.16, 0.22),
  click: (o) => { tone(o, 900, 0.04, 0.3, 0, 'square'); tone(o, 620, 0.05, 0.2, 0.02, 'square'); }, hover: (o) => tone(o, 1300, 0.025, 0.1, 0, 'square'), open: (o) => arp(o, [420, 630], 0.05, 0.1, 0.3), no: (o) => { tone(o, 180, 0.12, 0.35, 0, 'square', 140); tone(o, 140, 0.14, 0.3, 0.1, 'square', 110); },
  jump: (o) => { hiss(o, 700, 0.8, 0.09, 0.35, 0, 'bandpass', 1300); }, land: (o) => hiss(o, 260, 1, 0.12, 1), swing: (o) => hiss(o, 900, 0.9, 0.13, 0.35, 0, 'bandpass', 2200), hit: (o) => { hiss(o, 900, 1, 0.09, 0.9); tone(o, 190, 0.1, 0.7, 0, 'square', 90); }, crit: (o) => { hiss(o, 2600, 2, 0.12, 0.6); tone(o, 760, 0.1, 0.35, 0, 'square', 420); }, hurt: (o) => { tone(o, 330, 0.17, 0.5, 0, 'sawtooth', 170); hiss(o, 700, 1, 0.1, 0.5); }, die: (o) => { tone(o, 360, 0.5, 0.45, 0, 'sawtooth', 80); hiss(o, 420, 1, 0.35, 0.5); },
  chest: (o) => { tone(o, 130, 0.28, 0.35, 0, 'sawtooth', 210); hiss(o, 850, 6, 0.24, 0.5, 0.02, 'bandpass', 1500); tone(o, 1200, 0.2, 0.12, 0.2); }, pop: (o) => tone(o, 520 + Math.random() * 380, 0.08, 0.4, 0, 'sine', 1300), equip: (o) => { hiss(o, 3200, 4, 0.12, 0.5); hiss(o, 2100, 4, 0.12, 0.5, 0.08); }, eat: (o) => { for (let i = 0; i < 3; i++) hiss(o, 1100 + i * 200, 2, 0.07, 0.6, i * 0.09); }, craft: (o) => { hiss(o, 700, 3, 0.07, 0.7); hiss(o, 900, 3, 0.07, 0.7, 0.1); tone(o, 880, 0.15, 0.25, 0.18); }, buy: (o) => arp(o, [784, 1175], 0.07, 0.16, 0.3, 'square'), coin: (o) => arp(o, [988, 1319, 1568], 0.07, 0.28, 0.28, 'square'),
  toast: (o) => arp(o, [660, 880], 0.09, 0.2, 0.28), msg: (o) => tone(o, 1050, 0.09, 0.2, 0, 'sine'), tick: (o) => tone(o, 740, 0.09, 0.4, 0, 'square'), horn: (o) => { for (const f of [220, 277, 330]) tone(o, f, 0.9, 0.22, 0, 'sawtooth', f, 0.06); }, goal: (o) => arp(o, [523, 659, 784, 1047], 0.08, 0.35, 0.32, 'square'), check: (o) => arp(o, [784, 1047], 0.08, 0.25, 0.35), fall: (o) => tone(o, 500, 0.35, 0.35, 0, 'triangle', 160), kill: (o) => arp(o, [440, 660, 990], 0.06, 0.2, 0.32, 'square'), ding: (o) => tone(o, 1760, 0.25, 0.4, 0, 'sine'), phase: (o) => arp(o, [392, 523, 659, 784, 1047], 0.09, 0.4, 0.3), portal: (o) => { tone(o, 160, 0.7, 0.3, 0, 'sine', 620); hiss(o, 500, 3, 0.7, 0.4, 0, 'bandpass', 2600); },
  win: (o) => { arp(o, [523, 659, 784, 1047, 784, 1047, 1319], 0.12, 0.42, 0.34, 'square'); for (const f of [262, 330, 392]) tone(o, f, 1.4, 0.2, 0.5, 'triangle', f, 0.05); }, lose: (o) => { arp(o, [440, 415, 392, 311], 0.22, 0.45, 0.32, 'triangle'); tone(o, 98, 1.3, 0.32, 0.6, 'sawtooth', 82); }, bed: (o) => { tone(o, 110, 0.9, 0.5, 0, 'sawtooth', 60); arp(o, [622, 587, 466], 0.13, 0.3, 0.3, 'square'); }, scream: (o) => { tone(o, 720, 0.5, 0.26, 0, 'sawtooth', 300); hiss(o, 1500, 1, 0.4, 0.35); },
  boom: (o) => { hiss(o, 700, 0.5, 0.9, 1.6, 0, 'lowpass', 60); tone(o, 90, 0.6, 1, 0, 'sine', 30); }, firework: (o, d) => { hiss(o, 1400, 1, 0.35, 0.5, 0, 'bandpass', 3600); hiss(o, 900, 0.7, 0.4, 0.9, 0.3); for (let i = 0; i < 6; i++) hiss(o, 5200, 2, 0.05, 0.35, 0.42 + i * 0.06 + d * 0.004); }, note: (o, d) => { const f = [262, 294, 330, 349, 392, 440, 494, 523][d % 8]! * 2; tone(o, f, 0.5, 0.5); tone(o, f * 2, 0.3, 0.13); }, bell: (o) => { for (const [f, g] of [[880, 0.4], [1108, 0.2], [1760, 0.2], [2637, 0.1]] as const) tone(o, f, 1.8, g, 0, 'sine'); }, bow: (o) => { hiss(o, 1300, 2, 0.12, 0.6, 0, 'bandpass', 500); tone(o, 220, 0.1, 0.3, 0, 'triangle', 420); }, throw: (o) => hiss(o, 1100, 1, 0.14, 0.45, 0, 'bandpass', 500), poof: (o) => hiss(o, 1200, 0.7, 0.2, 0.45, 0, 'bandpass', 400), pearl: (o) => { tone(o, 300, 0.3, 0.35, 0, 'sine', 900); hiss(o, 1500, 2, 0.25, 0.4); }, pad: (o) => tone(o, 220, 0.3, 0.45, 0, 'sine', 760), crumble: (o) => hiss(o, 1700, 0.8, 0.14, 0.45), tnt: (o) => hiss(o, 4200, 1.5, 1.5, 0.22),
};
export function sfx(k: string, at?: At, d = 0, g = 0.55) { const f = FX[k]; if (!f || !ctx) return; const o = out(k === 'boom' ? 1 : g, at); if (o) f(o, d); }

// ------------------------------------------------------------ Música generativa
interface Theme { bpm: number; chords: number[][]; scale: number[]; wave: OscillatorType; dens: number; bass: boolean; pulse: boolean; oct: number }
const THEMES: Record<string, Theme> = {
  lobby: { bpm: 74, chords: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]], scale: [0, 2, 4, 7, 9, 12, 14, 16], wave: 'triangle', dens: 0.4, bass: true, pulse: false, oct: 60 },
  calm: { bpm: 62, chords: [[0, 7, 11, 14], [5, 9, 12, 16], [2, 9, 12, 17], [7, 11, 14, 19]], scale: [0, 2, 4, 7, 9, 11, 12, 16], wave: 'sine', dens: 0.34, bass: false, pulse: false, oct: 62 },
  battle: { bpm: 104, chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], scale: [0, 3, 5, 7, 10, 12, 15], wave: 'triangle', dens: 0.42, bass: true, pulse: true, oct: 57 },
  rush: { bpm: 126, chords: [[0, 3, 7], [5, 8, 12], [8, 12, 15], [7, 11, 14]], scale: [0, 2, 3, 5, 7, 8, 12, 14], wave: 'square', dens: 0.42, bass: true, pulse: true, oct: 60 },
  mystery: { bpm: 58, chords: [[0, 3, 6], [1, 4, 8], [0, 3, 7], [11, 14, 17]], scale: [0, 1, 3, 6, 7, 11, 12], wave: 'sine', dens: 0.3, bass: true, pulse: false, oct: 55 },
};
let theme: Theme | null = null, step = 0, nextAt = 0;
export function setMusic(k: string | undefined) { theme = THEMES[k ?? ''] ?? null; step = 0; nextAt = 0; }
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
function music() {
  if (!ctx || !theme || settings.music <= 0 || ctx.state !== 'running' || document.hidden) { nextAt = 0; return; }
  const t = theme, beat = 60 / t.bpm / 2; if (!nextAt || nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.05;
  while (nextAt < ctx.currentTime + 0.5) {
    const d = nextAt - ctx.currentTime, bar = Math.floor(step / 16), c = t.chords[bar % 4]!, s = step % 16; const loud = bar % 16 < 12;
    if (s === 0) for (const n of c) tone(musBus, hz(t.oct - 12 + n), beat * 15, 0.085, d, 'sine', undefined, beat * 3);
    if (t.bass && (s === 0 || s === 10 || (t.pulse && s % 4 === 0))) tone(musBus, hz(t.oct - 24 + c[0]!), beat * 3, 0.2, d, 'triangle');
    if (loud && Math.random() < t.dens * (s % 2 ? 0.55 : 1.2)) { const n = s % 4 === 0 ? c[Math.floor(Math.random() * c.length)]! : t.scale[Math.floor(Math.random() * t.scale.length)]!; tone(musBus, hz(t.oct + 12 + n), beat * 4, t.wave === 'square' ? 0.045 : 0.13, d, t.wave); }
    if (t.pulse && s % 2 === 0) hiss(musBus, s % 8 === 4 ? 1800 : 6500, 1, s % 8 === 4 ? 0.12 : 0.04, s % 8 === 4 ? 0.09 : 0.045, d);
    step++; nextAt += beat;
  }
}
