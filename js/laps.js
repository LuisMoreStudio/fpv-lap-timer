// Lógica pura de vueltas: no toca el DOM ni guarda estado propio.
// Un pase es { t: milisegundos, m: manual?, pct: movimiento %, cap: id de captura | null }.
// Las vueltas salen de la lista de pases: vuelta i = pase i menos pase i-1.

// Formato de tiempo: "12.34" o, desde un minuto, "1:02.34".
export const fmt = seconds =>
  seconds >= 60
    ? Math.floor(seconds / 60) + ':' + (seconds % 60).toFixed(2).padStart(5, '0')
    : seconds.toFixed(2);

// Resumen de una lista de tiempos de vuelta (en segundos). Sin vueltas devuelve null.
export function stats(times) {
  if (!times.length) return null;
  const best = Math.min(...times);
  const total = times.reduce((sum, t) => sum + t, 0);
  return { best, avg: total / times.length, n: times.length, total };
}

// Vueltas a partir de los pases. Cada una: tiempo en segundos, el pase que la cierra e índice desde 1.
export function lapList(crosses) {
  const laps = [];
  for (let i = 1; i < crosses.length; i++) {
    laps.push({ t: (crosses[i].t - crosses[i - 1].t) / 1000, c: crosses[i], i });
  }
  return laps;
}

// Quita un pase (por ejemplo uno falso). Las dos vueltas vecinas quedan fusionadas en una.
// Devuelve una lista nueva; un índice fuera de rango deja la lista como está.
export function removeCross(crosses, index) {
  if (!Number.isInteger(index) || index < 0 || index >= crosses.length) return crosses;
  return crosses.filter((_, i) => i !== index);
}
