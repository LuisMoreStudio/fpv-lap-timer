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
      if (behaviour.durationMs !== Infinity) setTimeout(() => u.dispatchEvent(new Event('end')), behaviour.durationMs); // Infinity: Safari no avisa del fin
    }, 1);
  },
};

// Trucos de audio de iPhone: se cuentan las veces que se toca la sesión de audio y se crean contextos y pistas.
let sessionSets = 0, contexts = 0, audioPlays = 0, bufferStarts = 0;
Object.defineProperty(globalThis, 'navigator', { value: { audioSession: { set type(v) { sessionSets++; }, get type() { return 'playback'; } } }, configurable: true });
globalThis.AudioContext = class { constructor() { contexts++; this.state = 'running'; } resume() { return Promise.resolve(); } createBuffer() { return {}; } createBufferSource() { return { connect() {}, start() { bufferStarts++; } }; } get destination() { return {}; } };
globalThis.Audio = class { constructor() { this.paused = true; this.loop = false; } setAttribute() {} play() { audioPlays++; this.paused = false; return Promise.resolve(); } };

const { say, initAudio, unlockAudio, speakText, MAX_VOICE_RATE } = await import('../js/audio.js');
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
  mk('voiceRate').value = '1';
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

test('la velocidad nunca pasa de 1.3×, aunque haya guardado un valor mayor', () => {
  assert.equal(MAX_VOICE_RATE, 1.3);
  mk('voiceRate').value = '1.6';   // valor guardado con la v0.11.2, cuando el máximo era 1.6
  assert.equal(say('x').rate, 1.3);
  mk('voiceRate').value = '1';
});

test('speakText añade una cola de pausa al final y conserva el texto', () => {
  assert.equal(speakText('Salida'), 'Salida, .');
  assert.ok(speakText('siete coma cuarenta y dos').startsWith('siete coma cuarenta y dos'));
});

test('say envía al motor el texto con la cola de pausa', () => {
  const u = say('Salida');
  assert.equal(u.text, speakText('Salida'));
});

test('la duración esperada se calcula con el texto original, sin la cola de pausa', async () => {
  // «abc»: mínimo 100 + 20·3 = 160 ms; con la cola («abc, .», 6 letras) serían 220 ms
  behaviour = { durationMs: 2, error: null };
  say('abc');
  await wait(60);
  assert.match(mk('audioWhy').textContent, /más de 160 ms/);
  behaviour = { durationMs: 250, error: null };
  say('Salida'); await wait(350);   // deja la voz otra vez en «funciona»
});

test('Probar voz: si no llega el evento de fin NO muestra el aviso rojo y enseña el diagnóstico', async () => {
  behaviour = { durationMs: Infinity, error: null };   // la voz «se oye» pero Safari no avisa del final
  mk('audioWarn').hidden = true;
  mk('voiceInfo').textContent = '';
  mk('bVoiceTest').onclick();
  await wait(4700);
  assert.equal(mk('audioWarn').hidden, true, 'sin aviso rojo');
  assert.match(mk('voiceInfo').textContent, /No llegó el aviso de fin/);
  assert.match(mk('voiceInfo').textContent, /inicio/);
  assert.match(mk('voiceInfo').textContent, /velocidad/);
});

test('unlockAudio: los trucos de audio se activan una sola vez, por muchos toques que haya', () => {
  for (let i = 0; i < 12; i++) unlockAudio();   // cuatro eventos por toque, varios toques
  assert.equal(sessionSets, 1, 'la sesión de audio se fija una vez');
  assert.equal(contexts, 1, 'un solo contexto de audio');
  assert.equal(audioPlays, 1, 'la pista silenciosa se lanza una vez');
  assert.equal(bufferStarts, 1, 'el sonido silencioso se lanza una vez');
});

test('con la casilla de voz desmarcada no habla', () => {
  mk('voice').checked = false;
  assert.equal(say('x'), null);
  mk('voice').checked = true;
});
