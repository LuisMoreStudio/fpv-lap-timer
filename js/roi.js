// Puerta (zona de detección). Se marca solo en «modo puerta»: pulsa «Marcar puerta», arrastra sobre la imagen y listo.
// Fuera de ese modo la imagen no captura los dedos: el scroll de la página funciona con normalidad y un toque
// suelto, o un pellizco, no cambia la puerta (antes un toque la reiniciaba al centro).
import { $, video as v, onVideoReplaced } from './dom.js';
import { lsGet, save } from './settings.js';
import { state, on } from './state.js';
import { videoRect, fitCam } from './overlay.js';

const cam = $('cam');
const MIN_SIDE = 0.01; // una puerta más pequeña que esto (por ejemplo un toque sin arrastrar) se descarta

export function initRoi() {
  let drag = null;      // punto donde empezó el arrastre, en proporción del vídeo
  let before = null;    // puerta anterior, para restaurarla si el arrastre se cancela
  let pointerId = null; // solo cuenta el primer dedo
  let drawn = false;    // si el dedo se ha movido y ya hay una puerta dibujada en este arrastre

  const rel = e => {
    const r = videoRect(), b = cam.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - b.left - r.x) / r.w)),
      y: Math.max(0, Math.min(1, (e.clientY - b.top - r.y) / r.h)),
    };
  };

  function setEdit(active) {
    state.editRoi = active;
    cam.classList.toggle('edit', active);
    $('bRoi').textContent = active ? '✔ Listo' : 'Marcar puerta';
    $('bRoi').classList.toggle('pri', active);
    if (active) {
      $('hint').style.display = '';
      $('hint').textContent = 'Arrastra sobre la imagen para marcar la puerta';
      $('camWrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (lsGet('roi')) {
      $('hint').style.display = 'none';
    }
  }

  function endDrag() {
    drag = null; pointerId = null;
    state.dragging = false;
  }

  $('bRoi').onclick = () => setEdit(!state.editRoi);
  on('camera-stopped', () => setEdit(false));

  cam.addEventListener('pointerdown', e => {
    if (!state.editRoi || cam.classList.contains('mini') || drag) return; // fuera del modo puerta, o un segundo dedo
    before = { ...state.roi };
    drawn = false;
    drag = rel(e);
    pointerId = e.pointerId;
    state.dragging = true;
    cam.setPointerCapture(e.pointerId);
  });
  cam.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== pointerId) return;
    const p = rel(e);
    drawn = true;
    state.roi = { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) };
  });
  cam.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== pointerId) return;
    endDrag();
    if (!drawn || state.roi.w < MIN_SIDE || state.roi.h < MIN_SIDE) { state.roi = before; return; } // toque sin arrastrar: se conserva la puerta anterior
    save('roi', state.roi);
    state.prev = null;
    setEdit(false);
  });
  cam.addEventListener('pointercancel', e => {
    if (!drag || e.pointerId !== pointerId) return;
    endDrag();
    state.roi = before;
  });

  const bindVideo = el => {
    el.addEventListener('loadedmetadata', fitCam);
    el.addEventListener('resize', () => { fitCam(); state.prev = null; state.prevG = null; });
  };
  bindVideo(v);
  onVideoReplaced(bindVideo); // al sustituir el elemento de vídeo, los eventos se enlazan al nuevo
}
