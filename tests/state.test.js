import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state, on, emit } from '../js/state.js';

test('state: valores iniciales de una carrera sin empezar', () => {
  assert.equal(state.armed, false);
  assert.deepEqual(state.crosses, []);
  assert.equal(state.stream, null);
  assert.equal(state.tLastCross, -1e9);
  assert.deepEqual(state.roi, { x: .4, y: .3, w: .2, h: .4 });
  assert.deepEqual(state.hist, []);
});

test('emit: avisa a los oyentes en el orden en que se registraron y de forma síncrona', () => {
  const orden = [];
  on('pase-test', d => orden.push('marca:' + d.n));
  on('pase-test', d => orden.push('sonido:' + d.n));
  on('pase-test', d => orden.push('pintar:' + d.n));
  emit('pase-test', { n: 1 });
  assert.deepEqual(orden, ['marca:1', 'sonido:1', 'pintar:1']);
});

test('emit: un evento sin oyentes no falla', () => {
  assert.doesNotThrow(() => emit('nadie-escucha', {}));
});
