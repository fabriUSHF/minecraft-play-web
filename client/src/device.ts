/** ¿Se está jugando con el dedo? Arranca según el dispositivo y cambia solo si se usa el otro (portátiles táctiles, móvil con ratón). */
export const coarse = matchMedia('(pointer: coarse)').matches;
export const touch = { on: coarse };
const subs = new Set<() => void>();
export const onTouchMode = (f: () => void) => { subs.add(f); };
function set(on: boolean) { if (touch.on !== on) { touch.on = on; for (const f of subs) f(); } document.body.classList.toggle('touch', on); }
set(coarse);
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') set(true); else if (e.pointerType === 'mouse') set(false); }, { capture: true });
for (const e of ['gesturestart', 'dblclick']) document.addEventListener(e, (q) => { if (touch.on) q.preventDefault(); }, { passive: false }); // sin zoom accidental en iOS
export const canFull = () => !!document.fullscreenEnabled;
export async function fullscreen() { try { if (document.fullscreenElement) { await document.exitFullscreen(); return; } await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* el navegador no lo permite: se juega en ventana */ } }
