// Arranque en seco de js/app.js con un DOM simulado: comprueba que todos los módulos enlazan
// (nombres importados que existen, sin ciclos) y que el arranque y los vigilantes periódicos no lanzan errores.
// No prueba la cámara ni el sonido reales: eso es la prueba manual en el móvil.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mkEl = id => {
  const target = function () {};
  const store = { id, value: '1', checked: true, hidden: false, style: {}, classList: { add(){}, remove(){}, toggle(){}, contains: () => false }, children: [], dataset: {}, textContent: '', innerHTML: '', videoWidth: 1280, videoHeight: 720, clientWidth: 640, clientHeight: 360, offsetWidth: 640, offsetHeight: 360,
    getContext: () => new Proxy({}, { get: (_, k) => k === 'canvas' ? {} : (() => ({ data: new Uint8ClampedArray(4) })), set: () => true }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }), addEventListener(){}, setAttribute(){}, observe(){}, closest: () => null, play: () => Promise.resolve() };
  return new Proxy(target, { get: (_, k) => (k in store ? store[k] : (() => undefined)), set: (_, k, v) => { store[k] = v; return true }, apply: () => undefined });
};
const els = new Map();
globalThis.document = { getElementById: id => { if (!els.has(id)) els.set(id, mkEl(id)); return els.get(id) }, createElement: () => mkEl('x'), addEventListener(){}, head: { appendChild(){} }, documentElement: {}, fullscreenEnabled: true, visibilityState: 'visible' };
globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test', mediaDevices: undefined, storage: { persist: async () => true, estimate: async () => ({ usage: 0 }) } }, configurable: true });
globalThis.localStorage = { getItem: () => null, setItem(){} };
globalThis.indexedDB = { open: () => ({}) };
globalThis.matchMedia = () => ({ matches: false });
globalThis.IntersectionObserver = class { constructor(){} observe(){} };
globalThis.devicePixelRatio = 1; globalThis.innerWidth = 400; globalThis.innerHeight = 800;
globalThis.addEventListener = () => {};
globalThis.speechSynthesis = undefined;
const timers = [];
globalThis.setInterval = (fn, ms) => { timers.push(fn); return 0 };

test('app.js arranca con un DOM simulado y sus vigilantes periódicos no fallan', async () => {
  await import('../js/app.js');
  assert.ok(timers.length >= 1, 'debe registrar al menos un vigilante periódico');
  assert.doesNotThrow(() => timers.forEach(fn => fn()));
});
