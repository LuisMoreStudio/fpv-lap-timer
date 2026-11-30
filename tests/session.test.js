import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedIndex, upsertSession, unsavedLaps, capsInUse } from '../js/session.js';

const cross = (t, cap = null) => ({ t, m: false, pct: 5, cap });
const session = (sid, laps, cx = []) => ({ d: '2026-11-30T10:00:00.000Z', p: '', sid, laps, cx });

test('savedIndex: posición por sid; sin sid o sin coincidencia, -1', () => {
  const hist = [session('s2', [1]), session('s1', [1])];
  assert.equal(savedIndex(hist, 's1'), 1);
  assert.equal(savedIndex(hist, 's9'), -1);
  assert.equal(savedIndex(hist, null), -1);
  assert.equal(savedIndex([{ laps: [1] }], undefined), -1, 'las sesiones antiguas sin sid no coinciden con una carrera sin sid');
});

test('upsertSession: una sesión nueva va la primera', () => {
  const hist = [session('s1', [1])];
  const out = upsertSession(hist, session('s2', [2]));
  assert.deepEqual(out.map(h => h.sid), ['s2', 's1']);
  assert.equal(hist.length, 1, 'no modifica el historial recibido');
});

test('upsertSession: guardar dos veces la misma sesión no la duplica, la sustituye en su sitio', () => {
  const hist = [session('s3', [3]), session('s2', [2, 2]), session('s1', [1])];
  const out = upsertSession(hist, session('s2', [2, 2, 2]));
  assert.equal(out.length, 3);
  assert.deepEqual(out.map(h => h.sid), ['s3', 's2', 's1']);
  assert.deepEqual(out[1].laps, [2, 2, 2]);
});

test('unsavedLaps: todas sin guardar, ninguna tras guardar, solo las nuevas si se siguió corriendo', () => {
  const crosses = [cross(0), cross(10000), cross(20000)];   // 2 vueltas
  assert.equal(unsavedLaps([], 's1', crosses), 2);
  assert.equal(unsavedLaps([session('s1', [10, 10])], 's1', crosses), 0);
  assert.equal(unsavedLaps([session('s1', [10])], 's1', crosses), 1);
  assert.equal(unsavedLaps([session('s1', [10, 10, 10])], 's1', crosses), 0, 'tras deshacer no da negativo');
  assert.equal(unsavedLaps([], 's1', [cross(0)]), 0, 'solo la salida no es ninguna vuelta');
});

test('capsInUse: capturas de la carrera en curso y del historial, salvo la sesión indicada', () => {
  const hist = [
    session('s2', [5], [cross(0, 's2_0'), cross(5000, 's2_5')]),
    session('s1', [5], [cross(0, 's1_0'), cross(5000, null)]),
    { d: 'x', p: '', laps: [1] },                          // sesión antigua sin cx
  ];
  const crosses = [cross(0, 'cur_0'), cross(100, null)];
  assert.deepEqual([...capsInUse(hist, crosses)].sort(), ['cur_0', 's1_0', 's2_0', 's2_5']);
  assert.deepEqual([...capsInUse(hist, crosses, 0)].sort(), ['cur_0', 's1_0']);
  assert.equal(capsInUse([], []).size, 0);
});

test('capsInUse: una sesión duplicada protege las capturas de su copia al borrar la otra', () => {
  const copy = session('s1', [5], [cross(0, 's1_0')]);
  const hist = [copy, { ...copy }];
  assert.ok(capsInUse(hist, [], 0).has('s1_0'));
});

test('capsInUse: la captura del pase deshecho sigue en uso si la sesión está guardada', () => {
  const hist = [session('s1', [5], [cross(0, 's1_0'), cross(5000, 's1_5')])];
  const crossesAfterUndo = [cross(0, 's1_0')];
  assert.ok(capsInUse(hist, crossesAfterUndo).has('s1_5'));
  assert.ok(!capsInUse([], crossesAfterUndo).has('s1_5'));
});
