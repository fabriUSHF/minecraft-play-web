import { unlock, sfx } from '../audio/audio.ts';
import type { App } from '../main.ts';
import { api, ApiError } from '../net.ts';
import { btn, fill, h } from './dom.ts';

/** Pantalla de entrada: el lobby de verdad gira de fondo y el formulario cuelga de un cartel. */
export function title(app: App, code: string, note = ''): HTMLElement {
  let mode: 'login' | 'register' = localStorage.getItem('mpw.seen') ? 'login' : 'register'; const box = h('form.plank', { on: { submit: (e: Event) => { e.preventDefault(); void go(); } } }), err = h('p.err', { role: 'alert' }, note);
  const name = h('input', { type: 'text', name: 'username', maxLength: 16, autocomplete: 'username', spellcheck: false, autocapitalize: 'off', id: 'f-name', required: true }) as HTMLInputElement, pass = h('input', { type: 'password', name: 'password', maxLength: 100, id: 'f-pass', required: true }) as HTMLInputElement; let busy = false;
  const go = async () => {
    if (busy) return; unlock(); err.textContent = ''; const n = name.value.trim(); if (mode === 'register' && !/^[A-Za-z0-9_]{3,16}$/.test(n)) { err.textContent = 'El nombre debe tener de 3 a 16 letras, números o guiones bajos.'; name.focus(); return; } if (mode === 'register' && pass.value.length < 6) { err.textContent = 'La contraseña debe tener al menos 6 caracteres.'; pass.focus(); return; }
    busy = true; box.classList.add('busy'); try { await api(mode, { name: n, pass: pass.value }); localStorage.setItem('mpw.seen', '1'); sfx('coin'); app.enter(); } catch (e) { err.textContent = e instanceof ApiError ? e.message : 'No se ha podido entrar.'; sfx('no'); } finally { busy = false; box.classList.remove('busy'); }
  };
  const draw = () => { pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password'; fill(box, h('div.tabs2', { role: 'tablist' }, btn('Crear cuenta', () => { mode = 'register'; draw(); name.focus(); }, mode === 'register' ? 'on' : '', { role: 'tab', 'aria-selected': String(mode === 'register') }), btn('Ya tengo cuenta', () => { mode = 'login'; draw(); name.focus(); }, mode === 'login' ? 'on' : '', { role: 'tab', 'aria-selected': String(mode === 'login') })), code && h('p.invited', null, 'Te esperan en la sala ', h('b', null, code)), h('label', { htmlFor: 'f-name' }, 'Nombre de jugador'), name, h('label', { htmlFor: 'f-pass' }, 'Contraseña'), pass, err, h('button.go.huge', { type: 'submit' }, mode === 'register' ? 'Crear cuenta y entrar' : 'Entrar')); };
  draw(); return h('div#title', { id: 'title' }, h('h1.biglogo', { 'aria-label': 'Minecraft Play Web' }, h('span', { 'aria-hidden': 'true' }, 'MINECRAFT'), h('b', { 'aria-hidden': 'true' }, 'PLAY WEB')), box, h('p.legal', null, 'Proyecto de aficionados. No es un producto oficial de Minecraft ni está asociado a Mojang o Microsoft.'), matchMedia('(pointer: coarse) and (hover: none)').matches && h('p.legal.warn', null, 'Para jugar hacen falta teclado y ratón: todavía no hay controles táctiles.'));
}
