// Capturas en IndexedDB: recuento real, borrado verificado y plan de reserva si el borrado normal no funciona.
// Usa una IndexedDB de mentira mínima en memoria (en Node no existe).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
let clearBroken = false;   // simula un borrado que no hace efecto
let deletedDb = 0;
const fakeDb = {
  close() {},
  createObjectStore: () => ({ createIndex() {} }),
  transaction() {
    const tx = {};
    const store = {
      put: v => { data.set(v.id, v); return { result: v.id }; },
      get: id => ({ result: data.get(id) }),
      delete: id => { data.delete(id); return {}; },
      clear: () => { if (!clearBroken) data.clear(); return {}; },
      openCursor() {
        const req = {};
        const items = [...data.values()];
        let i = 0;
        const step = () => {
          if (i >= items.length) { req.onsuccess && req.onsuccess({ target: { result: null } }); return; }
          const cur = { value: items[i++], continue: () => step() };
          req.onsuccess && req.onsuccess({ target: { result: cur } });
        };
        setTimeout(step, 0);
        return req;
      },
      index: () => ({ getAll: () => ({ result: [...data.values()] }) }),
    };
    tx.objectStore = () => store;
    setTimeout(() => tx.oncomplete && tx.oncomplete(), 10);
    return tx;
  },
};
globalThis.indexedDB = {
  open() { const r = {}; setTimeout(() => { r.result = fakeDb; r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); }, 0); return r; },
  deleteDatabase() { const r = {}; setTimeout(() => { data.clear(); clearBroken = false; deletedDb++; r.onsuccess && r.onsuccess(); }, 0); return r; },
};
const usageEl = { textContent: '' };
globalThis.document = { getElementById: id => (id === 'usage' ? usageEl : {}) };
Object.defineProperty(globalThis, 'navigator', { value: { storage: { estimate: async () => ({ usage: 5 * 1048576 }) } }, configurable: true });

const { capPut, capStats, capClear, usage } = await import('../js/store.js');
const blob = n => ({ size: n });
const cap = (id, bytes) => ({ id, sid: 's1', t: 0, pct: 1, frames: [blob(bytes), blob(bytes)] });

test('capStats cuenta capturas y bytes reales', async () => {
  await capPut(cap('a', 1000));
  await capPut(cap('b', 3000));
  assert.deepEqual(await capStats(), { n: 2, bytes: 8000 });
});

test('usage muestra capturas reales y, aparte, lo que cuenta el navegador', async () => {
  await usage();
  assert.match(usageEl.textContent, /2 capturas/);
  assert.match(usageEl.textContent, /el navegador cuenta 5\.0 MB/);
});

test('capClear borra todo y lo verifica', async () => {
  assert.equal(await capClear(), true);
  assert.deepEqual(await capStats(), { n: 0, bytes: 0 });
  assert.equal(deletedDb, 0, 'si el borrado normal funciona no hace falta borrar la base');
});

test('capClear: si el borrado normal no hace efecto, borra la base entera y lo logra', async () => {
  await capPut(cap('c', 500));
  clearBroken = true;
  assert.equal(await capClear(), true);
  assert.equal(deletedDb, 1);
  assert.deepEqual(await capStats(), { n: 0, bytes: 0 });
});

test('tras vaciar, usage dice 0 capturas', async () => {
  await usage();
  assert.match(usageEl.textContent, /0 capturas/);
});
