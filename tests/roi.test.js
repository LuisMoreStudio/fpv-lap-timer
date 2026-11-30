// Puerta: solo se marca en «modo puerta»; un toque suelto, un pellizco o el scroll no la cambian.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const els = new Map();
const classes = new Map();
const mkClassList = id => ({
  toggle: (c, on) => { const s = classes.get(id) || new Set(); (on ? s.add(c) : s.delete(c)); classes.set(id, s); },
  contains: c => (classes.get(id) || new Set()).has(c),
  add() {}, remove() {},
});
const el = (id, props = {}) => {
  if (!els.has(id)) els.set(id, { id, value: '1', checked: false, type: 'text', style: {}, textContent: '', classList: mkClassList(id), ...props });
  return els.get(id);
};
const handlers = {};
const stored = {};
globalThis.document = {
  getElementById: id => {
    if (id === 'cam') return el('cam', {
      clientWidth: 400, clientHeight: 225,
      addEventListener: (ev, fn) => { handlers[ev] = fn; },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 225 }),
      setPointerCapture() {},
    });
    if (id === 'v') return el('v', { videoWidth: 1280, videoHeight: 720, addEventListener() {} });
    if (id === 'ov') return el('ov', { getContext: () => ({}) });
    if (id === 'camWrap') return el('camWrap', { scrollIntoView() {} });
    return el(id);
  },
  createElement: () => ({}),
};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: k => (k in stored ? stored[k] : null), setItem: (k, v) => { stored[k] = String(v); } };

const { state, emit } = await import('../js/state.js');
const { initRoi } = await import('../js/roi.js');
initRoi();

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} no es cercano a ${b}`);
const ptr = (type, x, y, id = 1) => handlers[type]({ clientX: x, clientY: y, pointerId: id });
const original = { x: .4, y: .3, w: .2, h: .4 };
const isEditing = () => state.editRoi;

test('fuera del modo puerta, arrastrar o tocar no cambia la puerta', () => {
  state.roi = { ...original };
  ptr('pointerdown', 100, 50); ptr('pointermove', 300, 200); ptr('pointerup', 300, 200);
  assert.deepEqual(state.roi, original);
  assert.equal(state.dragging, false);
});

test('«Marcar puerta» activa el modo y «Listo» lo cierra sin cambiar nada', () => {
  assert.equal(isEditing(), false);
  el('bRoi').onclick();
  assert.equal(isEditing(), true);
  assert.equal(el('cam').classList.contains('edit'), true);
  el('bRoi').onclick();
  assert.equal(isEditing(), false);
  assert.deepEqual(state.roi, original);
});

test('en modo puerta, un arrastre define la puerta, la guarda y cierra el modo', () => {
  el('bRoi').onclick();
  ptr('pointerdown', 100, 50); ptr('pointermove', 300, 200); ptr('pointerup', 300, 200);
  near(state.roi.x, .25); near(state.roi.y, 50 / 225); near(state.roi.w, .5); near(state.roi.h, 150 / 225);
  assert.ok(stored.roi, 'la puerta se guarda');
  assert.equal(isEditing(), false, 'el modo se cierra solo');
  assert.equal(state.dragging, false);
});

test('en modo puerta, un toque sin arrastrar conserva la puerta anterior y sigue en modo puerta', () => {
  const keep = { ...state.roi };
  el('bRoi').onclick();
  ptr('pointerdown', 200, 100); ptr('pointerup', 200, 100);
  assert.deepEqual(state.roi, keep);
  assert.equal(isEditing(), true);
  el('bRoi').onclick(); // salir
});

test('un segundo dedo (pellizco) no crea otra puerta', () => {
  const keep = { ...state.roi };
  el('bRoi').onclick();
  ptr('pointerdown', 100, 50, 1);
  ptr('pointerdown', 350, 200, 2);   // segundo dedo: se ignora
  ptr('pointermove', 350, 200, 2);
  ptr('pointerup', 350, 200, 2);
  assert.equal(state.dragging, true, 'el primer dedo sigue arrastrando');
  ptr('pointermove', 300, 150, 1); ptr('pointerup', 300, 150, 1);
  near(state.roi.x, .25); near(state.roi.w, .5);
  assert.notDeepEqual(state.roi, keep);
});

test('cancelar el gesto (pointercancel) restaura la puerta', () => {
  const keep = { ...state.roi };
  el('bRoi').onclick();
  ptr('pointerdown', 10, 10); ptr('pointermove', 50, 50);
  ptr('pointercancel', 50, 50);
  assert.deepEqual(state.roi, keep);
  assert.equal(state.dragging, false);
});

test('apagar la cámara cierra el modo puerta', () => {
  assert.equal(isEditing(), true);
  emit('camera-stopped');
  assert.equal(isEditing(), false);
});
