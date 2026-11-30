// Capturas de cada pase en IndexedDB (base fpvlap v1, almacén caps, clave id, índice sid).
import { $ } from './dom.js';

let dbP=null;
function db(){if(!dbP)dbP=new Promise((res,rej)=>{const r=indexedDB.open('fpvlap',1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('caps',{keyPath:'id'});s.createIndex('sid','sid')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return dbP}
async function dbDo(mode,fn){const d=await db();return new Promise((res,rej)=>{const tx=d.transaction('caps',mode);const st=tx.objectStore('caps');const out=fn(st);tx.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);tx.onerror=()=>rej(tx.error)})}
export const capPut=c=>dbDo('readwrite',s=>s.put(c)).catch(()=>{});
export const capGet=id=>dbDo('readonly',s=>s.get(id)).catch(()=>null);
export const capDel=id=>dbDo('readwrite',s=>s.delete(id)).catch(()=>{});
export const capBySid=id=>dbDo('readonly',s=>s.index('sid').getAll(id)).catch(()=>[]);
export const capClear=()=>dbDo('readwrite',s=>s.clear()).catch(()=>{});
export async function usage(){try{const e=await navigator.storage.estimate();$('usage').textContent='· '+(e.usage/1048576).toFixed(1)+' MB usados en este navegador'}catch(e){}}

// Pide almacenamiento persistente y muestra el espacio usado.
export function initStore() {
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
  usage();
}
