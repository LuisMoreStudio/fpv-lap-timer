import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { comprobar } from '../scripts/check-imports.js';

test('arquitectura de js/: sin ciclos de importación y el núcleo no importa interfaz', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'js');
  assert.deepEqual(comprobar(dir), []);
});
