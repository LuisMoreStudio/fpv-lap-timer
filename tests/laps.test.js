import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmt, stats, lapList, removeCross } from '../js/laps.js';

const cross = (t, extra = {}) => ({ t, m: false, pct: 5, cap: null, ...extra });

test('fmt: segundos con dos decimales', () => {
  assert.equal(fmt(0), '0.00');
  assert.equal(fmt(12.345), '12.35');
  assert.equal(fmt(59.994), '59.99');
});

test('fmt: desde un minuto usa m:ss.cc con ceros', () => {
  assert.equal(fmt(60), '1:00.00');
  assert.equal(fmt(62.5), '1:02.50');
  assert.equal(fmt(125.07), '2:05.07');
});

test('stats: lista vacía devuelve null', () => {
  assert.equal(stats([]), null);
});

test('stats: mejor, media, total y número de vueltas', () => {
  const s = stats([10, 8, 12]);
  assert.equal(s.best, 8);
  assert.equal(s.n, 3);
  assert.equal(s.total, 30);
  assert.equal(s.avg, 10);
});

test('lapList: sin pases o con uno solo no hay vueltas', () => {
  assert.deepEqual(lapList([]), []);
  assert.deepEqual(lapList([cross(1000)]), []);
});

test('lapList: tiempos en segundos e índice desde 1', () => {
  const cs = [cross(1000), cross(11000), cross(19500)];
  const laps = lapList(cs);
  assert.equal(laps.length, 2);
  assert.equal(laps[0].t, 10);
  assert.equal(laps[0].i, 1);
  assert.equal(laps[0].c, cs[1]);
  assert.equal(laps[1].t, 8.5);
  assert.equal(laps[1].i, 2);
});

test('lapList: un pase manual cuenta como cualquier otro', () => {
  const cs = [cross(0), cross(5000, { m: true, pct: 0 })];
  assert.equal(lapList(cs)[0].t, 5);
  assert.equal(lapList(cs)[0].c.m, true);
});

test('removeCross: quitar un pase central fusiona las dos vueltas vecinas', () => {
  const cs = [cross(0), cross(10000), cross(18000), cross(30000)];
  const out = removeCross(cs, 2);
  assert.equal(out.length, 3);
  assert.deepEqual(lapList(out).map(l => l.t), [10, 20]);
});

test('removeCross: quitar la salida deja la siguiente como nueva salida', () => {
  const cs = [cross(0), cross(10000), cross(20000)];
  const out = removeCross(cs, 0);
  assert.deepEqual(lapList(out).map(l => l.t), [10]);
});

test('removeCross: quitar el último pase elimina la última vuelta', () => {
  const cs = [cross(0), cross(10000), cross(20000)];
  const out = removeCross(cs, 2);
  assert.deepEqual(lapList(out).map(l => l.t), [10]);
});

test('removeCross: no modifica la lista original', () => {
  const cs = [cross(0), cross(10000), cross(20000)];
  removeCross(cs, 1);
  assert.equal(cs.length, 3);
});

test('removeCross: un índice fuera de rango devuelve la misma lista', () => {
  const cs = [cross(0), cross(10000)];
  assert.deepEqual(removeCross(cs, 9), cs);
  assert.deepEqual(removeCross(cs, -1), cs);
});
