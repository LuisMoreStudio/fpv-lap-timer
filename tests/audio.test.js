// Voz: elección de voz, aviso cuando no suena (con su motivo) y selector de voces.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const els = new Map();
const mk = (id, props = {}) => { if (!els.has(id)) els.set(id, { id, value: '', checked: true, hidden: true, textContent: '', innerHTML: '', style: {}, addEventListener() {}, ...props }); return els.get(id); };
globalThis.document = { getElementById: id => mk(id, id === 'vol' ? { value: '0.6' } : {}), addEventListener() {} };
globalThis.window = globalThis;
const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
globalThis.SpeechSynthesisUtterance = class extends EventTarget { constructor(t) { super(); this.text = t; } };

const voices = [
  { name: 'Samantha', lang: 'en-US' },
  { name: 'Eddy', lang: 'es-ES' },
  { name: 'Monica', lang: 'es-ES' },
  { name: 'Paulina', lang: 'es-MX' },
];
let behaviour = { durationMs: 200, error: null };
const spoken = [];
globalThis.speechSynthesis = {
  speaking: false, pending: false, getVoices: () => voices, cancel() {}, resume() {},
  speak(u) {
    spoken.push(u);
    setTimeout(() => {
      u.dispatchEvent(new Event('start'));
      if (behaviour.error) { const e = new Event('error'); e.error = behaviour.error; setTimeout(() => u.dispatchEvent(e), 2); return; }
      setTimeout(() => u.dispatchEvent(new Event('end')), behaviour.durationMs);
    }, 1);
  },
};

const { say, initAudio } = await import('../js/audio.js');
initAudio(() => {});
const wait = ms => new Promise(r => setTimeout(r, ms));
const warn = () => mk('audioWarn').hidden === false;

test('el desplegable «Voz» lista solo voces en español, con «Automática» primero', () => {
  const html = mk('voiceName').innerHTML;
  assert.match(html, /Automática/);
  assert.match(html, /Eddy \(es-ES\)/);
  assert.match(html, /Monica \(es-ES\)/);
  assert.match(html, /Paulina \(es-MX\)/);
  assert.doesNotMatch(html, /Samantha/);
});

test('en automática usa la primera voz es-ES', () => {
  mk('voiceName').value = '';
  const u = say('x');
  assert.equal(u.voice.name, 'Eddy');
});

test('si se elige una voz, se usa esa', () => {
  mk('voiceName').value = 'Monica';
  const u = say('x');
  assert.equal(u.voice.name, 'Monica');
});

test('una voz que dura lo esperado no avisa', async () => {
  behaviour = { durationMs: 250, error: null };
  mk('audioWarn').hidden = true;
  say('Salida');
  await wait(350);
  assert.equal(warn(), false);
});

test('una voz que termina al instante avisa y dice cuánto duró', async () => {
  behaviour = { durationMs: 2, error: null };
  say('Prueba de voz larga');
  await wait(80);
  assert.equal(warn(), true);
  assert.match(mk('audioWhy').textContent, /terminó en \d+ ms y debería tardar más de \d+ ms/);
});

test('un error del navegador avisa y dice cuál', async () => {
  behaviour = { durationMs: 200, error: 'audio-busy' };
  say('x');
  await wait(60);
  assert.equal(warn(), true);
  assert.match(mk('audioWhy').textContent, /error del navegador: audio-busy/);
});

test('un corte hecho por la propia app (canceled) no cuenta como fallo', async () => {
  behaviour = { durationMs: 250, error: null };
  say('Salida'); await wait(350);          // vuelve a estar bien
  assert.equal(warn(), false);
  behaviour = { durationMs: 200, error: 'canceled' };
  say('x'); await wait(60);
  assert.equal(warn(), false);
});

test('la velocidad sale del deslizador, y por defecto es la normal (1)', () => {
  mk('voiceRate').value = '0.8';
  assert.equal(say('x').rate, 0.8);
  mk('voiceRate').value = '1.3';
  assert.equal(say('x').rate, 1.3);
  mk('voiceRate').value = '';
  assert.equal(say('x').rate, 1);
});

test('con la casilla de voz desmarcada no habla', () => {
  mk('voice').checked = false;
  assert.equal(say('x'), null);
  mk('voice').checked = true;
});
