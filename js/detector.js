// Detección de pases: bucle por fotograma, medida de movimiento en la puerta, calibración de ruido y capturas.
// No toca la interfaz: avisa con eventos de estado y quien le interesa los escucha.
//   'frame'         { frac, sens, pn }   tras procesar un fotograma (medidor, crono, OSD, estado)
//   'cross'         { cross }            un pase registrado (marca, sonido, voz, tabla)
//   'cross-ignored'                      un disparo descartado por la vuelta mínima
//   'calib-done'    { max, sens }        calibración terminada
//   'capture-saved'                      una captura se ha guardado en IndexedDB
import { video as v } from './dom.js';
import { setting } from './settings.js';
import { state, emit, on } from './state.js';
import { capPut } from './store.js';

const work = document.createElement('canvas'), wctx = work.getContext('2d', { willReadFrequently: true });
const glob = document.createElement('canvas'), gctx = glob.getContext('2d', { willReadFrequently: true });
glob.width = 64; glob.height = 36;
// Lienzo intermedio: el vídeo se copia aquí UNA vez por fotograma y de aquí salen la puerta, el filtro global y las capturas.
// Antes eran hasta tres copias del vídeo por fotograma, y esa lectura era el 90 % del coste (medido con ?debug).
const full = document.createElement('canvas'), fctx = full.getContext('2d', { willReadFrequently: true });

// ---------- búfer de fotogramas para capturas ----------
const RING = 3, ring = [], capW = 360;
for (let i = 0; i < RING; i++) { const c = document.createElement('canvas'); ring.push(c); }
function captureBox(vw, vh) { // zona de la puerta ampliada un 60 % para ver el contexto
  const cx = (state.roi.x + state.roi.w / 2) * vw, cy = (state.roi.y + state.roi.h / 2) * vh, w = Math.min(vw, state.roi.w * vw * 1.6 + 40), h = Math.min(vh, state.roi.h * vh * 1.6 + 40);
  const x = Math.max(0, Math.min(vw - w, cx - w / 2)), y = Math.max(0, Math.min(vh - h, cy - h / 2));
  const s = Math.min(1, capW / w);
  return { x, y, w, h, cw: Math.round(w * s), ch: Math.round(h * s), s };
}
function grabTo(c, b) {
  if (c.width !== b.cw) c.width = b.cw;
  if (c.height !== b.ch) c.height = b.ch;
  c.getContext('2d').drawImage(full, b.x, b.y, b.w, b.h, 0, 0, b.cw, b.ch);
}
function copyFrame(src, b, label) {
  const c = document.createElement('canvas'); c.width = b.cw; c.height = b.ch;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const vw = v.videoWidth, vh = v.videoHeight;
  g.strokeStyle = '#3dffa8'; g.lineWidth = 1.5;
  g.strokeRect((state.roi.x * vw - b.x) * b.s, (state.roi.y * vh - b.y) * b.s, state.roi.w * vw * b.s, state.roi.h * vh * b.s);
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, 30, 16); g.fillStyle = '#fff'; g.font = '11px system-ui'; g.fillText(label, 4, 12);
  return c;
}
const toBlob = c => new Promise(r => c.toBlob(r, 'image/jpeg', .82));
async function finishCapture(p) {
  const blobs = await Promise.all(p.frames.map(toBlob));
  // at: hora real del pase (Date.now()), campo opcional desde la v0.11.4 para que el visor enseñe la hora correcta
  // en sesiones de otros días; t va en la base de performance.now(), que cambia en cada carga de la página.
  await capPut({ id: p.id, sid: p.sid, t: p.t, at: p.at, pct: p.pct, frames: blobs });
  emit('capture-saved');
}

// Instante de un fotograma en la base de performance.now(), la misma de los pases manuales y del crono en vivo.
// Se usa la hora de captura de la cámara si la hay y es coherente; si falta o se desvía más de 1 s, la del momento.
const MAX_CAPTURE_DRIFT_MS = 1000;
export function frameTime(captureTime, now) {
  if (typeof captureTime !== 'number' || !Number.isFinite(captureTime)) return now;
  if (Math.abs(captureTime - now) > MAX_CAPTURE_DRIFT_MS) return now;
  return captureTime;
}

// ---------- bucle de detección ----------
// Bucle por fotograma. Un error en un fotograma no puede parar el bucle (antes lo dejaba muerto sin avisar),
// y solo vale la cadena más reciente: rearmLoop() invalida las anteriores para no duplicar el trabajo.
const IDLE_FRAME_MS = 66;
function loop() {
  if (!state.stream) return;
  const gen = state.loopGen;
  const cb = (now, meta) => {
    if (gen !== state.loopGen) return;
    const t = performance.now();
    state.lastFrameAt = t;
    // fps reales de la cámara: se cuentan todos los fotogramas, se procesen o no
    state.fCount++;
    if (t - state.fT > 1000) { state.fps = state.fCount * 1000 / (t - state.fT); state.fCount = 0; state.fT = t; }
    // Sin carrera armada, sin calibración y sin captura en curso la detección no se usa:
    // basta con ~15 fotogramas por segundo para el medidor y la puerta. Ahorra CPU y batería.
    const idle = !state.armed && !state.calib && !state.pend && !state.dragging; // arrastrar la puerta también cuenta como actividad
    if (idle && t - state.lastProcAt < IDLE_FRAME_MS) { loop(); return; }
    state.lastProcAt = t;
    try { process(frameTime(meta ? meta.captureTime : undefined, now)); } catch (e) { console.error('Error en el fotograma', e); }
    state.procMs = state.procMs * 0.9 + (performance.now() - t) * 0.1; // coste medio de procesar un fotograma
    loop();
  };
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(cb); else requestAnimationFrame(t => cb(t, null));
}
function rearmLoop() { state.loopGen++; loop(); }

function process(ts) {
  if (!v.videoWidth) return;
  const pn = performance.now();
  const vw = v.videoWidth, vh = v.videoHeight;
  // ROI a resolución casi nativa (máx. 420 px de lado) para no perder drones de pocos píxeles
  const rw = state.roi.w * vw, rh = state.roi.h * vh, k = Math.min(1, 420 / Math.max(rw, rh));
  const sw = Math.max(8, Math.round(rw * k)), sh = Math.max(8, Math.round(rh * k));
  if (work.width !== sw || work.height !== sh) { work.width = sw; work.height = sh; state.prev = null; }
  if (full.width !== vw || full.height !== vh) { full.width = vw; full.height = vh; }
  fctx.drawImage(v, 0, 0);
  const pa = performance.now();
  wctx.drawImage(full, state.roi.x * vw, state.roi.y * vh, rw, rh, 0, 0, sw, sh);
  const a = wctx.getImageData(0, 0, sw, sh).data;
  const pb = performance.now();
  gctx.drawImage(full, 0, 0, vw, vh, 0, 0, 64, 36);
  const g = gctx.getImageData(0, 0, 64, 36).data;
  const p1 = performance.now();
  // El búfer de capturas solo hace falta con la carrera armada y las capturas activas (o mientras se acaba una captura).
  const capturing = (state.armed && setting('capOn')) || state.pend;
  let b = null, curC = null;
  if (capturing) { b = captureBox(vw, vh); state.capBox = b; grabTo(ring[state.ringI], b); curC = ring[state.ringI]; state.ringI = (state.ringI + 1) % RING; }
  const p2 = performance.now();
  const th = +setting('pix') * 3; let ch = 0, gch = 0;
  if (state.prev && state.prev.length === a.length) { for (let i = 0; i < a.length; i += 4) { if (Math.abs(a[i] - state.prev[i]) + Math.abs(a[i + 1] - state.prev[i + 1]) + Math.abs(a[i + 2] - state.prev[i + 2]) > th) ch++; } }
  if (state.prevG) { for (let i = 0; i < g.length; i += 4) { if (Math.abs(g[i] - state.prevG[i]) + Math.abs(g[i + 1] - state.prevG[i + 1]) + Math.abs(g[i + 2] - state.prevG[i + 2]) > th) gch++; } }
  state.prev = a; state.prevG = g;
  const p3 = performance.now();
  const frac = ch / (a.length / 4) * 100, gfrac = gch / (g.length / 4) * 100, sens = +setting('sens');
  state.peak = Math.max(frac, state.peak * 0.92);
  // fotogramas posteriores de una captura en curso
  if (state.pend) {
    state.pend.frames.push(copyFrame(curC, b, '+' + (state.pend.frames.length - 2)));
    if (state.pend.frames.length >= 5) { finishCapture(state.pend); state.pend = null; }
  }
  // calibración
  if (state.calib) {
    state.calib.max = Math.max(state.calib.max, frac);
    if (pn > state.calib.until) {
      const s = Math.max(0.1, Math.ceil((state.calib.max * 1.6 + 0.2) * 10) / 10);
      emit('calib-done', { max: state.calib.max, sens: Math.min(20, s) });
      state.calib = null;
    }
  } else if (state.armed && frac >= sens && gfrac < 40) registerCross(ts, false, frac, curC);
  const p4 = performance.now();
  emit('frame', { frac, sens, pn });
  const p5 = performance.now();
  // desglose del coste por fase (se ve en el OSD con ?debug): lectura del vídeo, búfer de capturas, comparación, lógica, interfaz
  const pr = state.prof, mix = (key, x) => { pr[key] = pr[key] * 0.9 + x * 0.1; };
  mix('read', p1 - pn); mix('l1', pa - pn); mix('l2', pb - pa); mix('l3', p1 - pb); mix('cap', p2 - p1); mix('diff', p3 - p2); mix('logic', p4 - p3); mix('draw', p5 - p4);
}

// Registra un pase. Descarta los disparos demasiado seguidos (vuelta mínima) salvo los manuales.
function registerCross(ts, manual, pct, curC) {
  if (!manual && ts - state.tLastCross < +setting('minLap') * 1000) {
    if (ts - state.tLastCross > 300) { state.ignored++; emit('cross-ignored'); }
    return;
  }
  state.tLastCross = ts;
  const c = { t: ts, m: manual, pct: +pct.toFixed(2), cap: null };
  if (!manual && setting('capOn') && curC && state.capBox && !state.pend) {
    c.cap = state.sid + '_' + Math.round(ts);
    const frames = [];
    for (let i = RING - 1; i >= 1; i--) { const src = ring[(state.ringI - 1 - i + RING * 2) % RING]; frames.push(copyFrame(src, state.capBox, '-' + i)); }
    frames.push(copyFrame(curC, state.capBox, '0'));
    state.pend = { id: c.cap, sid: state.sid, t: ts, at: Date.now(), pct: c.pct, frames };
  }
  state.crosses.push(c);
  emit('cross', { cross: c });
}

// Pase manual (botón «Pase manual»).
export function crossManual() {
  registerCross(performance.now(), true, 0);
}

// El bucle arranca cuando la cámara se enciende o se reanuda.
export function initDetector() {
  on('camera-started', rearmLoop);
  on('camera-resume', rearmLoop);
}
