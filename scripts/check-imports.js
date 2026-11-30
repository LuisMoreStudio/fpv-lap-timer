// Comprueba la arquitectura de js/: sin ciclos de importación y sin que el núcleo importe interfaz.
// Uso: node scripts/check-imports.js   (sale con código 1 si hay problemas)
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Módulos de interfaz o de presentación: el núcleo no puede depender de ellos.
const INTERFAZ = ['app', 'ui-laps', 'ui-history', 'minicam', 'roi', 'overlay', 'pdf', 'fullscreen'];
// Núcleo: lógica, estado, datos, cámara y detección.
const NUCLEO = ['laps', 'session', 'state', 'settings', 'store', 'dom', 'status', 'audio', 'version', 'camera', 'detector', 'standby'];

export function leerImportaciones(dir) {
  const grafo = {};
  for (const f of readdirSync(dir).filter(n => n.endsWith('.js'))) {
    const nombre = f.replace(/\.js$/, '');
    const texto = readFileSync(join(dir, f), 'utf8');
    grafo[nombre] = [...texto.matchAll(/^import[^'"]*['"]\.\/([\w-]+)\.js['"]/gm)].map(m => m[1]);
  }
  return grafo;
}

export function comprobar(dir) {
  const grafo = leerImportaciones(dir);
  const problemas = [];
  // 1) el núcleo no importa interfaz
  for (const mod of NUCLEO) {
    for (const dep of grafo[mod] || []) {
      if (INTERFAZ.includes(dep)) problemas.push(`${mod}.js (núcleo) importa ${dep}.js (interfaz)`);
    }
  }
  // 2) todo módulo importado existe
  for (const [mod, deps] of Object.entries(grafo)) {
    for (const dep of deps) if (!(dep in grafo)) problemas.push(`${mod}.js importa ${dep}.js, que no existe`);
  }
  // 3) sin ciclos
  const estado = {};
  const pila = [];
  const visitar = mod => {
    if (estado[mod] === 2) return;
    if (estado[mod] === 1) { problemas.push('ciclo: ' + [...pila.slice(pila.indexOf(mod)), mod].join(' → ')); return; }
    estado[mod] = 1; pila.push(mod);
    for (const dep of grafo[mod] || []) if (dep in grafo) visitar(dep);
    pila.pop(); estado[mod] = 2;
  };
  Object.keys(grafo).forEach(visitar);
  // 4) todo módulo está clasificado (un módulo nuevo obliga a decidir si es núcleo o interfaz)
  for (const mod of Object.keys(grafo)) {
    if (!INTERFAZ.includes(mod) && !NUCLEO.includes(mod)) problemas.push(`${mod}.js no está clasificado como núcleo ni como interfaz en scripts/check-imports.js`);
  }
  return problemas;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'js');
  const problemas = comprobar(dir);
  if (problemas.length) { console.error(problemas.join('\n')); process.exit(1); }
  console.log('Importaciones correctas: sin ciclos y el núcleo no depende de la interfaz.');
}
