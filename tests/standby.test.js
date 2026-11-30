// Espera automática de la cámara: regla pura y comportamiento del vigilante con tiempo simulado.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// DOM mínimo
const els = new Map();
const el = (id, props) => { if (!els.has(id)) els.set(id, { id, value: '1', checked: false, type: 'text', style: {}, ...props }); return els.get(id); };
const listeners = {};
globalThis.document = {
  getElementById: id => el(id),
  addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
  visibilityState: 'visible',
};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {} };
let tick = null;
globalThis.setInterval = fn => { tick = fn; return 0; };

const { state, emit } = await import('../js/state.js');
const { shouldStandby, initStandby } = await import('../js/standby.js');

const base = { stream: {}, armed: false, calib: null, pend: null, dragging: false, visible: true, minutes: 3, idleMs: 3 * 60000 };

test('regla: se pone en espera al cumplirse el tiempo sin usar', () => {
  assert.equal(shouldStandby(base), true);
  assert.equal(shouldStandby({ ...base, idleMs: 3 * 60000 - 1 }), false);
});

test('regla: nunca con carrera armada, calibración, captura o arrastre de la puerta', () => {
  assert.equal(shouldStandby({ ...base, armed: true }), false);
  assert.equal(shouldStandby({ ...base, calib: {} }), false);
  assert.equal(shouldStandby({ ...base, pend: {} }), false);
  assert.equal(shouldStandby({ ...base, dragging: true }), false);
});

test('regla: no hace nada con la cámara apagada, con «Nunca» o con la pantalla oculta', () => {
  assert.equal(shouldStandby({ ...base, stream: null }), false);
  assert.equal(shouldStandby({ ...base, minutes: 0 }), false);
  assert.equal(shouldStandby({ ...base, visible: false }), false);
});

// vigilante con reloj simulado
let now = 0;
const realNow = performance.now.bind(performance);
performance.now = () => now;
let entered = 0;
initStandby(() => { entered++; state.stream = null; });
const advance = ms => { now += ms; tick(); };
const touch = () => listeners.pointerdown.forEach(fn => fn());

test('vigilante: tras 3 minutos sin tocar, la cámara entra en espera una vez', () => {
  el('standby').value = '3';
  state.stream = {}; state.armed = false;
  emit('camera-started');
  advance(2 * 60000);
  assert.equal(entered, 0);
  advance(61000);
  assert.equal(entered, 1);
});

test('vigilante: tocar la pantalla reinicia la cuenta', () => {
  entered = 0; state.stream = {}; emit('camera-started');
  advance(2.5 * 60000); touch();
  advance(2.5 * 60000);
  assert.equal(entered, 0, 'tras el toque faltan casi 3 minutos');
  advance(60000);
  assert.equal(entered, 1);
});

test('vigilante: con la carrera armada no entra en espera por mucho que pase', () => {
  entered = 0; state.stream = {}; state.armed = true; emit('camera-started');
  advance(30 * 60000);
  assert.equal(entered, 0);
  state.armed = false;
  advance(10000);               // al desarmar la cuenta empieza de cero
  assert.equal(entered, 0);
  advance(3 * 60000);
  assert.equal(entered, 1);
});

test('vigilante: con «Nunca» no se apaga', () => {
  entered = 0; el('standby').value = '0'; state.stream = {}; emit('camera-started');
  advance(60 * 60000);
  assert.equal(entered, 0);
  performance.now = realNow;
});
