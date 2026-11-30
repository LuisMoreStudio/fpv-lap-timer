// Estado vivo compartido por todos los módulos, en un solo objeto, y un emisor de eventos mínimo.
// Los módulos leen y escriben `state.algo`; no hay variables sueltas compartidas.
// Dirección de dependencias: la interfaz depende del núcleo, el núcleo no depende de la interfaz;
// el núcleo avisa de lo que ocurre con eventos (emit) y la interfaz los escucha (on).
import { load } from './settings.js';

export const state = {
  // cámara
  stream: null,
  wakeLock: null,
  camLost: false,
  settingsTxt: '',
  lastFrameAt: 0,
  loopGen: 0,
  stallStage: 0,
  restarts: [],
  // puerta y detección
  dragging: false,
  editRoi: false,
  roi: load('roi', { x: .4, y: .3, w: .2, h: .4 }),
  prev: null,
  prevG: null,
  fps: 0,
  fCount: 0,
  fT: 0,
  lastProcAt: 0,
  drawT: 0,
  uiT: 0,
  procMs: 0,
  prof: { read: 0, l1: 0, l2: 0, l3: 0, cap: 0, diff: 0, logic: 0, draw: 0 },
  peak: 0,
  calib: null,
  pend: null,
  ringI: 0,
  capBox: null,
  // carrera en curso
  armed: false,
  crosses: [],
  sid: null,
  ignored: 0,
  tLastCross: -1e9,
  // historial guardado y mensajes de estado
  hist: load('hist', []),
  msgUntil: 0,
  stT: 0,
};

const listeners = {};
export function on(event, fn) {
  (listeners[event] ||= []).push(fn);
}
// Síncrono y en el orden en que se registraron los oyentes: el orden de efectos de un pase depende de ello.
export function emit(event, data) {
  (listeners[event] || []).forEach(fn => fn(data));
}

// Hay una carrera en marcha: armada y con la salida ya dada.
export const running = () => state.armed && state.crosses.length > 0;
