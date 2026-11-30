// Prueba del núcleo de detección con fotogramas simulados (sin cámara ni navegador).
// Comprueba: pases por movimiento local, filtro de cambio global, vuelta mínima, reposo a ~15 fps y calibración.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const els = new Map();
const mkEl = (id, props = {}) => ({ id, value: '1', checked: false, type: 'text', style: {}, ...props });
const el = (id, props) => { if (!els.has(id)) els.set(id, mkEl(id, props)); return els.get(id); };
let frameCb = null;
let roiLevel = 0;   // valor de los píxeles de la puerta
let globLevel = 0;  // valor de los píxeles del plano completo reducido (64x36)
const ctxStub = () => ({
  drawImage() {}, strokeRect() {}, fillRect() {}, fillText() {},
  getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(w === 64 && h === 36 ? globLevel : roiLevel) }),
});
const mkCanvas = () => ({ width: 300, height: 150, getContext: ctxStub, toBlob: cb => cb(new Blob()) });
globalThis.document = {
  getElementById: id => {
    if (id === 'v') return el('v', { videoWidth: 640, videoHeight: 360, requestVideoFrameCallback: cb => { frameCb = cb; } });
    if (id === 'capOn') return el('capOn', { type: 'checkbox', checked: false });
    return el(id);
  },
  createElement: tag => (tag === 'canvas' ? mkCanvas() : {}),
};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {} };

const { state, on } = await import('../js/state.js');
const { initDetector, frameTime } = await import('../js/detector.js');
initDetector();

const events = [];
['frame', 'cross', 'cross-ignored', 'calib-done'].forEach(name => on(name, d => events.push([name, d])));
const count = name => events.filter(e => e[0] === name).length;
const reset = () => { events.length = 0; state.crosses = []; state.ignored = 0; state.tLastCross = -1e9; state.prev = null; state.prevG = null; state.pend = null; state.calib = null; state.lastProcAt = -1e9; };

// simula la llegada de un fotograma de la cámara; ts = instante de captura en ms
let clock = 1000;
const frame = (ts, roi, glob = 0) => { roiLevel = roi; globLevel = glob; const cb = frameCb; frameCb = null; cb(ts, { captureTime: ts }); };
const startCamera = () => { state.stream = {}; state.loopGen = 0; frameCb = null; on('camera-started', () => {}); };

test('arrancar la cámara pide el primer fotograma', async () => {
  startCamera();
  const { emit } = await import('../js/state.js');
  emit('camera-started');
  assert.equal(typeof frameCb, 'function');
});

test('armado: un cambio fuerte solo en la puerta registra un pase', () => {
  reset(); state.armed = true; state.sid = 's1';
  frame(clock += 17, 10);           // primer fotograma: no hay anterior con que comparar
  frame(clock += 17, 10);           // sin cambio: nada
  assert.equal(count('cross'), 0);
  frame(clock += 17, 90);           // la puerta cambia, el plano completo no
  assert.equal(count('cross'), 1);
  assert.equal(state.crosses.length, 1);
  assert.equal(state.crosses[0].m, false);
});

test('un cambio en toda la imagen (cambio de luz) no cuenta como pase', () => {
  reset(); state.armed = true; state.sid = 's2';
  frame(clock += 17, 10, 10);
  frame(clock += 17, 90, 90);       // puerta y plano completo cambian a la vez
  assert.equal(count('cross'), 0);
});

test('vuelta mínima: un disparo demasiado seguido se descarta, uno posterior vale', () => {
  reset(); state.armed = true; state.sid = 's3';
  el('minLap').value = '1';         // 1 segundo
  frame(clock += 17, 10);
  frame(clock += 17, 90);           // pase 1
  assert.equal(count('cross'), 1);
  frame(clock += 500, 10);          // vuelve a cambiar a los 500 ms: dentro de la vuelta mínima
  assert.equal(count('cross'), 1);
  assert.equal(count('cross-ignored'), 1);
  assert.equal(state.ignored, 1);
  frame(clock += 1500, 90);         // pasado el segundo: vale
  assert.equal(count('cross'), 2);
  assert.equal(state.crosses.length, 2);
});

test('reposo: sin carrera armada se procesan muchos menos fotogramas; armado, todos', () => {
  reset(); state.armed = false; state.dragging = false;
  for (let i = 0; i < 8; i++) frame(clock += 17, 10);
  assert.equal(count('frame'), 1, 'en reposo, ráfaga de 8 fotogramas seguidos → solo se procesa el primero');
  reset(); state.armed = true;
  for (let i = 0; i < 8; i++) frame(clock += 17, 10);
  assert.equal(count('frame'), 8, 'armado se procesan todos');
});

test('arrastrar la puerta cuenta como actividad: no se reduce el ritmo', () => {
  reset(); state.armed = false; state.dragging = true;
  for (let i = 0; i < 4; i++) frame(clock += 17, 10);
  assert.equal(count('frame'), 4);
  state.dragging = false;
});

test('calibración: al terminar emite la sensibilidad recomendada y se apaga', () => {
  reset(); state.armed = false;
  state.calib = { until: performance.now() - 1, max: 0 };
  frame(clock += 17, 10);
  frame(clock += 17, 30);           // ruido simulado
  const done = events.find(e => e[0] === 'calib-done');
  assert.ok(done, 'debe emitir calib-done');
  assert.ok(done[1].sens >= 0.1 && done[1].sens <= 20);
  assert.equal(state.calib, null);
});

test('el bucle sigue pidiendo fotogramas aunque falle uno', () => {
  reset(); state.armed = true;
  const orig = console.error; console.error = () => {};
  on('frame', () => { throw new Error('fallo simulado'); });
  assert.doesNotThrow(() => frame(clock += 17, 10));
  console.error = orig;
  assert.equal(typeof frameCb, 'function', 'tras el fallo debe haber pedido el siguiente fotograma');
});

test('frameTime: usa la hora de captura si es coherente con el reloj', () => {
  assert.equal(frameTime(5000, 5030), 5000);
  assert.equal(frameTime(5000, 6000), 5000, 'justo 1 s de diferencia todavía vale');
});

test('frameTime: sin hora de captura, o desviada más de 1 s, usa la del momento', () => {
  assert.equal(frameTime(undefined, 5030), 5030);
  assert.equal(frameTime(null, 5030), 5030);
  assert.equal(frameTime(NaN, 5030), 5030);
  assert.equal(frameTime(1.7e12, 5030), 5030, 'hora en otra base (epoch)');
  assert.equal(frameTime(3000, 5030), 5030, 'desviada 2 s hacia atrás');
});

test('captura: el pase guarda la hora real (at) además del instante t', () => {
  reset(); state.armed = true; state.sid = 's9';
  el('capOn').checked = true;
  const before = Date.now();
  frame(clock += 17, 10);
  frame(clock += 17, 10);
  frame(clock += 17, 90);           // pase con captura
  assert.ok(state.pend, 'hay una captura en curso');
  assert.ok(state.pend.at >= before && state.pend.at <= Date.now(), 'at es la hora del reloj');
  assert.equal(state.pend.t, state.crosses[0].t);
  el('capOn').checked = false; state.pend = null;
});
