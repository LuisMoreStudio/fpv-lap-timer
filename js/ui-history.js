// Interfaz del historial: tarjetas de sesiones guardadas, borrado, exportar CSV y vaciar capturas.
import { $, esc } from './dom.js';
import { fmt, stats, lapList } from './laps.js';
import { save } from './settings.js';
import { state } from './state.js';
import { upsertSession, capsInUse, savedIndex } from './session.js';
import { capBySid, capDel, capClear, usage } from './store.js';
import { pdfFromHist } from './pdf.js';
import { renderLaps, openView, clearThumbs } from './ui-laps.js';

// ---------- historial ----------
$('bSave').onclick=()=>{
  const laps=lapList(state.crosses);if(!laps.length)return;
  // Guardar otra vez la misma carrera actualiza su entrada (mismo sid) en lugar de duplicarla.
  const session={d:new Date().toISOString(),p:$('pilot').value||'',sid: state.sid,laps:laps.map(l=>+l.t.toFixed(3)),cx:state.crosses.map(c=>({t:Math.round(c.t),m:c.m,pct:c.pct,cap:c.cap}))};
  state.hist=upsertSession(state.hist,session).slice(0,200);save('hist',state.hist);renderHist();
  $('bSave').textContent='Guardada ✓';setTimeout(()=>$('bSave').textContent='Guardar sesión',1500);
};
export function renderHist(){
  $('hist').innerHTML=!state.hist.length?'<div class="empty">Aún no has guardado sesiones.</div>':
   state.hist.map((h,i)=>{
    const s=stats(h.laps),d=new Date(h.d);
    const fecha=d.toLocaleDateString('es-ES',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});
    return `<div class="hrow"><div class="hmain"><b>${fecha}</b>${h.p?' · '+esc(h.p):''}</div>`+
     `<div class="hstats"><span>${s.n} ${s.n===1?'vuelta':'vueltas'}</span><span>Mejor <b>${fmt(s.best)}</b></span><span>Media ${fmt(s.avg)}</span></div>`+
     `<div class="hact">${h.sid?`<button class="sm" data-caps="${esc(h.sid)}">Capturas</button>`:''}<button class="sm" data-pdf="${i}">PDF</button><button class="sm danger" data-del="${i}">✕ Borrar</button></div></div>`}).join('');
}
let pendingDel=null;
$('hist').addEventListener('click',async e=>{
  const pb=e.target.closest('[data-pdf]');if(pb){const h=state.hist[+pb.dataset.pdf];pdfFromHist(h,pb);return}
  const cb=e.target.closest('[data-caps]');
  if(cb){const caps=(await capBySid(cb.dataset.caps)).sort((a,b)=>a.t-b.t);if(!caps.length){cb.textContent='Sin capturas';return}openView(caps.map(c=>c.id),caps[0].id,false);return}
  const b=e.target.closest('[data-del]');if(!b)return;const i=+b.dataset.del;
  if(pendingDel===i){
    // Las capturas que usa otra sesión guardada o la carrera en curso se conservan.
    const inUse=capsInUse(state.hist,state.crosses,i);
    const h=state.hist.splice(i,1)[0];save('hist',state.hist);pendingDel=null;
    if(h.sid)(await capBySid(h.sid)).forEach(c=>{if(!inUse.has(c.id))capDel(c.id)});
    renderHist();usage()}
  else{pendingDel=i;b.textContent='¿Borrar sesión y capturas?';setTimeout(()=>{if(pendingDel===i){pendingDel=null;renderHist()}},3000)}});
let clearArm=false;
$('bClear').onclick=async()=>{
  if(!clearArm){clearArm=true;$('bClear').textContent='Pulsa otra vez para borrar todas las capturas';$('bClear').classList.add('stop');setTimeout(()=>{clearArm=false;$('bClear').textContent='Vaciar todas las capturas';$('bClear').classList.remove('stop')},3000);return}
  clearArm=false;
  $('bClear').textContent='Borrando…';$('bClear').classList.remove('stop');
  const ok=await capClear();
  clearThumbs();state.crosses.forEach(c=>c.cap=null);
  renderLaps();usage();
  setTimeout(usage,1500); // el navegador tarda en actualizar su propia estimación
  $('bClear').textContent=ok?'Vaciar todas las capturas':'No se pudo borrar todo: prueba otra vez';
  if(!ok)setTimeout(()=>{$('bClear').textContent='Vaciar todas las capturas'},4000);
};
$('bCsv').onclick=()=>{
  const rows=[['fecha','piloto','vuelta','tiempo_s']];
  state.hist.forEach(h=>h.laps.forEach((t,i)=>rows.push([h.d,h.p,i+1,t])));
  // La carrera en curso solo se añade si no está guardada ya; si se guardó y luego hubo más vueltas, van solo las nuevas.
  const savedAt=savedIndex(state.hist,state.sid),savedLaps=savedAt<0?0:state.hist[savedAt].laps.length;
  lapList(state.crosses).slice(savedLaps).forEach(l=>rows.push(['(sin guardar)',$('pilot').value||'',l.i,l.t.toFixed(3)]));
  const csv=rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='vueltas-fpv.csv';a.click();
};
