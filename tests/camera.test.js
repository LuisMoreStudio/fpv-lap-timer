// Cámara: un solo arranque a la vez y apagado limpio (sin cámara real: getUserMedia simulado).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const els = new Map();
const mkEl = id => ({ id, value: '', checked: false, disabled: false, hidden: false, textContent: '', innerHTML: '', style: { setProperty() {} },
  classList: { add() {}, remove() {} }, addEventListener() {}, play: () => Promise.resolve(), srcObject: null, readyState: 0 });
globalThis.document = { getElementById: id => { if (!els.has(id)) els.set(id, mkEl(id)); return els.get(id); }, addEventListener() {}, visibilityState: 'visible' };
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.setInterval = () => 0;

// Flujo simulado: cuenta las pistas paradas.
let stopped = 0;
const fakeStream = () => {
  const track = { stop() { stopped++; }, addEventListener() {}, getSettings: () => ({ width: 1280, height: 720, frameRate: 60 }) };
  return { active: true, getTracks: () => [track], getVideoTracks: () => [track] };
};
// getUserMedia que no responde hasta que el test lo decide (como el diálogo de permiso).
const pending = [];
Object.defineProperty(globalThis, 'navigator', {
  value: { mediaDevices: { getUserMedia: () => new Promise(resolve => pending.push(resolve)), enumerateDevices: async () => [] } },
  configurable: true,
});

const { state } = await import('../js/state.js');
const { initCamera } = await import('../js/camera.js');
initCamera();
const flush = () => new Promise(r => setTimeout(r, 0));

test('dos toques seguidos en «Activar cámara» piden la cámara una sola vez', async () => {
  els.get('bCam').onclick();
  els.get('bCam').onclick();          // segundo toque mientras se espera el permiso
  assert.equal(pending.length, 1, 'un solo getUserMedia');
  pending.shift()(fakeStream());
  await flush(); await flush();
  assert.ok(state.stream, 'la cámara queda abierta');
});

test('un toque cuando el arranque ya ha terminado apaga la cámara (no abre otra)', async () => {
  els.get('bCam').onclick();
  assert.equal(state.stream, null);
  assert.equal(pending.length, 0);
});

test('apagar la cámara a mitad de calibración la cancela', async () => {
  els.get('bCam').onclick();
  pending.shift()(fakeStream());
  await flush(); await flush();
  state.calib = { until: 1e12, max: 0 };
  els.get('bCam').onclick();          // apagar
  assert.equal(state.stream, null);
  assert.equal(state.calib, null);
});

test('si al llegar el permiso ya hay una cámara abierta, el flujo nuevo se para', async () => {
  els.get('bCam').onclick();
  const resolveLate = pending.shift();
  const other = fakeStream();
  state.stream = other;               // otra cámara abierta mientras tanto
  const before = stopped;
  resolveLate(fakeStream());
  await flush(); await flush();
  assert.equal(state.stream, other, 'se conserva la cámara que ya estaba');
  assert.equal(stopped, before + 1, 'la pista del flujo sobrante se para');
});
