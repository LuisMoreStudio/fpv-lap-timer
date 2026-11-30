// Ayudas de DOM comunes a todos los módulos.
export const $ = id => document.getElementById(id);
// Escapa texto de usuario antes de pintarlo en HTML (constitución, regla 16).
export const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Elemento de vídeo de la cámara. Se importa como enlace vivo (`import { video as v }`): cambia cuando se sustituye.
export let video = typeof document !== 'undefined' ? document.getElementById('v') : null;
const replacedHooks = [];
// Registra una función que se llamará con el elemento nuevo cada vez que se sustituya (para volver a enlazar eventos).
export function onVideoReplaced(fn) { replacedHooks.push(fn); }

// Sustituye el elemento de vídeo por uno nuevo, igual pero sin flujo.
// Safari dibuja mal el vídeo de cámara girado (a 9/16 del recuadro, centrado) si se cambia el flujo en un elemento
// ya usado, por ejemplo al cambiar de resolución. Un elemento nuevo se comporta como en la primera activación.
export function freshVideo() {
  const old = video;
  if (!old || !old.replaceWith || !old.cloneNode) return old;
  try { old.pause(); old.srcObject = null; } catch (e) { /* el elemento viejo se descarta igualmente */ }
  const nuevo = old.cloneNode(false);
  old.replaceWith(nuevo);
  video = nuevo;
  replacedHooks.forEach(fn => fn(nuevo));
  return nuevo;
}
