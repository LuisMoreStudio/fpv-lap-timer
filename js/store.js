// Capturas de cada pase en IndexedDB (base fpvlap v1, almacén caps, clave id, índice sid).
import { $ } from './dom.js';

let dbP=null;
function db(){if(!dbP)dbP=new Promise((res,rej)=>{const r=indexedDB.open('fpvlap',1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('caps',{keyPath:'id'});s.createIndex('sid','sid')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return dbP}
async function dbDo(mode,fn){const d=await db();return new Promise((res,rej)=>{const tx=d.transaction('caps',mode);const st=tx.objectStore('caps');const out=fn(st);tx.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);tx.onerror=()=>rej(tx.error)})}
export const capPut=c=>dbDo('readwrite',s=>s.put(c)).catch(()=>{});
export const capGet=id=>dbDo('readonly',s=>s.get(id)).catch(()=>null);
export const capDel=id=>dbDo('readwrite',s=>s.delete(id)).catch(()=>{});
export const capBySid=id=>dbDo('readonly',s=>s.index('sid').getAll(id)).catch(()=>[]);
// Recuento real de lo guardado: número de capturas y tamaño de sus imágenes (no la estimación del navegador).
export async function capStats() {
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const tx = d.transaction('caps', 'readonly');
      let n = 0, bytes = 0;
      tx.objectStore('caps').openCursor().onsuccess = e => {
        const cur = e.target.result;
        if (!cur) return;
        n++;
        (cur.value.frames || []).forEach(b => { bytes += b.size || 0; });
        cur.continue();
      };
      tx.oncomplete = () => res({ n, bytes });
      tx.onerror = () => rej(tx.error);
    });
  } catch (e) { return null; }
}

// Borra todas las capturas y lo comprueba. Si algo se resiste, borra la base entera y la recrea vacía.
// Devuelve true si no queda ninguna captura, false si no se ha podido.
export async function capClear() {
  try { await dbDo('readwrite', s => s.clear()); } catch (e) { /* se comprueba abajo */ }
  let stats = await capStats();
  if (stats && stats.n === 0) return true;
  try {
    const d = await db();
    d.close();
    dbP = null;
    await new Promise(res => {
      const r = indexedDB.deleteDatabase('fpvlap');
      r.onsuccess = r.onerror = r.onblocked = () => res();
      setTimeout(res, 2000);
    });
  } catch (e) { /* se comprueba abajo */ }
  stats = await capStats();
  return !!stats && stats.n === 0;
}
// Muestra cuántas capturas hay y cuánto ocupan de verdad. El navegador actualiza su propia estimación con retraso,
// por eso se enseña aparte: tras borrar, las capturas deben bajar a 0 aunque la estimación tarde en reflejarlo.
export async function usage() {
  try {
    const [stats, est] = await Promise.all([capStats(), navigator.storage.estimate().catch(() => null)]);
    const mb = n => (n / 1048576).toFixed(1);
    const partes = [];
    if (stats) partes.push(stats.n + (stats.n === 1 ? ' captura' : ' capturas') + ' · ' + mb(stats.bytes) + ' MB');
    if (est && est.usage != null) partes.push('el navegador cuenta ' + mb(est.usage) + ' MB en total');
    $('usage').textContent = partes.length ? '· ' + partes.join(' · ') : '';
  } catch (e) {}
}

// Pide almacenamiento persistente y muestra el espacio usado.
export function initStore() {
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
  usage();
}
