// Sustitución del elemento de vídeo: elemento nuevo, enlace vivo y eventos enlazados de nuevo.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mkVideo = (tag) => {
  const el = {
    tag, srcObject: null, paused: false, replacedBy: null, attrs: { id: 'v', playsinline: '' },
    pause() { this.paused = true; },
    cloneNode(deep) { assert.equal(deep, false); return mkVideo(tag + "'"); },
    replaceWith(n) { this.replacedBy = n; },
  };
  return el;
};
const original = mkVideo('v0');
globalThis.document = { getElementById: id => (id === 'v' ? original : null) };

const dom = await import('../js/dom.js');

test('el enlace vivo apunta al elemento original al principio', () => {
  assert.equal(dom.video, original);
});

test('freshVideo sustituye el elemento, suelta el flujo viejo y avisa a los oyentes', () => {
  const avisados = [];
  dom.onVideoReplaced(el => avisados.push(el));
  original.srcObject = { stream: true };
  const nuevo = dom.freshVideo();
  assert.notEqual(nuevo, original);
  assert.equal(original.paused, true);
  assert.equal(original.srcObject, null, 'el viejo suelta su flujo');
  assert.equal(original.replacedBy, nuevo, 'el nuevo ocupa su sitio');
  assert.deepEqual(avisados, [nuevo]);
});

test('el enlace vivo importado ya apunta al elemento nuevo', async () => {
  const { video: alias } = await import('../js/dom.js');
  assert.notEqual(alias, original);
  assert.equal(alias, dom.video);
});

test('varias sustituciones seguidas funcionan y siguen avisando', () => {
  const avisados = [];
  dom.onVideoReplaced(el => avisados.push(el));
  const a = dom.freshVideo();
  const b = dom.freshVideo();
  assert.notEqual(a, b);
  assert.equal(dom.video, b);
  assert.equal(avisados.length, 2);
});
