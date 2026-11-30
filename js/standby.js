// Espera automática de la cámara: si no se usa durante unos minutos, se apaga para ahorrar batería.
// «Usar» es: tener una carrera armada, calibrar, arrastrar la puerta, una captura en curso o tocar la pantalla.
// Un toque sobre la imagen la reactiva (lo gestiona camera.js).
import { state, on } from './state.js';
import { setting } from './settings.js';

const CHECK_MS = 5000;

// Regla pura (sin DOM): ¿hay que poner la cámara en espera ahora?
export function shouldStandby({ stream, armed, calib, pend, dragging, visible, minutes, idleMs }) {
  if (!stream || !minutes) return false;          // cámara apagada, o la espera desactivada («Nunca»)
  if (armed || calib || pend || dragging) return false;
  if (!visible) return false;
  return idleMs >= minutes * 60000;
}

// enter(): función que apaga la cámara y avisa en pantalla (standbyCam de camera.js).
export function initStandby(enter) {
  let lastActivity = performance.now();
  const touch = () => { lastActivity = performance.now(); };
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => document.addEventListener(ev, touch, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', touch);
  on('camera-started', touch);   // la cuenta empieza al encender la cámara
  setInterval(() => {
    const now = performance.now();
    const busy = state.armed || state.calib || state.pend || state.dragging;
    if (busy || !state.stream) { lastActivity = now; return; }
    if (shouldStandby({
      stream: state.stream, armed: state.armed, calib: state.calib, pend: state.pend, dragging: state.dragging,
      visible: document.visibilityState === 'visible', minutes: +setting('standby'), idleMs: now - lastActivity,
    })) enter();
  }, CHECK_MS);
}
