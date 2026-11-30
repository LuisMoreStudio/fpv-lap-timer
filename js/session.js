// Lógica pura de sesiones guardadas: no toca el DOM ni guarda estado propio.
// Una sesión del historial es { d, p, sid, laps: [segundos], cx: [pases] }; cada pase puede llevar `cap` (id de captura).
import { lapList } from './laps.js';

// Posición en el historial de la sesión con ese sid, o -1 si no está guardada (o no tiene sid).
export function savedIndex(hist, sid) {
  if (!sid) return -1;
  return hist.findIndex(session => session.sid === sid);
}

// Guarda una sesión en el historial: si ya hay una con el mismo sid la sustituye en su sitio,
// y si no la pone la primera. Así «Guardar sesión» dos veces no la duplica. Devuelve un historial nuevo.
export function upsertSession(hist, session) {
  const index = savedIndex(hist, session.sid);
  if (index < 0) return [session, ...hist];
  const updated = hist.slice();
  updated[index] = session;
  return updated;
}

// Vueltas de la carrera en curso que aún no están guardadas en el historial.
// Si la sesión se guardó y luego se hicieron más vueltas, cuenta solo las nuevas.
export function unsavedLaps(hist, sid, crosses) {
  const total = lapList(crosses).length;
  const index = savedIndex(hist, sid);
  const saved = index < 0 ? 0 : (hist[index].laps || []).length;
  return Math.max(0, total - saved);
}

// Ids de las capturas que siguen en uso: las de los pases de la carrera en curso y las de las sesiones
// del historial, salvo la de la posición exceptIndex (la que se va a borrar). Devuelve un Set.
export function capsInUse(hist, crosses, exceptIndex = -1) {
  const inUse = new Set();
  const addCaps = list => (list || []).forEach(cross => { if (cross && cross.cap) inUse.add(cross.cap); });
  hist.forEach((session, index) => { if (index !== exceptIndex) addCaps(session.cx); });
  addCaps(crosses);
  return inUse;
}
