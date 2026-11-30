// Interfaz de la carrera en curso: armar, pase manual, deshacer, calibrar, tabla de vueltas y visor de capturas.
import { $, esc } from './dom.js';
import { fmt, stats, lapList, removeCross } from './laps.js';
import { state, running } from './state.js';
import { unsavedLaps, capsInUse } from './session.js';
import { capGet, capDel, usage } from './store.js';
import { crossManual } from './detector.js';

// ---------- armado / pases ----------
// Armar empieza una carrera nueva y vacía la anterior. Si tiene vueltas sin guardar, pide una segunda pulsación
// en 3 s (como «Vaciar capturas») para no perderlas sin querer.
let discardArmed=false,discardTimer=null;
$('bArm').onclick=()=>{
  if(state.armed){state.armed=false;armUI();return}
  const pending=unsavedLaps(state.hist,state.sid,state.crosses);
  if(pending>0&&!discardArmed){
    discardArmed=true;
    $('bArm').textContent='¿Descartar '+pending+(pending===1?' vuelta':' vueltas')+' sin guardar? Pulsa otra vez';
    $('bArm').className='stop';
    discardTimer=setTimeout(()=>{discardArmed=false;armUI()},3000);
    return;
  }
  discardArmed=false;clearTimeout(discardTimer);
  state.armed=true;state.crosses=[];state.ignored=0;$('ign').textContent='';state.tLastCross=-1e9;state.sid='s'+Date.now();
  clearThumbs(); // las miniaturas de la carrera anterior ya no se ven: se libera su memoria
  renderLaps();
  armUI();
};
export function armUI(){const b=$('bArm');b.textContent=state.armed?'Parar':'Armar';b.className=state.armed?'stop':(state.stream?'pri':'')}
$('bMan').onclick=()=>{if(state.armed)crossManual()};
// La captura del pase quitado solo se borra si nadie más la usa (por ejemplo, la sesión ya guardada en el historial).
const capFree=id=>!capsInUse(state.hist,state.crosses).has(id);
$('bUndo').onclick=()=>{const c=state.crosses.pop();if(c&&c.cap&&capFree(c.cap))capDel(c.cap);
  state.tLastCross=state.crosses.length?state.crosses[state.crosses.length-1].t:-1e9; // sin esto el siguiente pase real podía ignorarse por vuelta mínima
  renderLaps()};

// ---------- calibración de ruido ----------
$('bCal').onclick=()=>{state.calib={until:performance.now()+3000,max:0};$('bCal').textContent='Calibrando… no pases nada';$('bCal').disabled=true};

// ---------- vueltas ----------
const thumbs=new Map();
async function thumb(id){if(!id)return'';if(thumbs.has(id))return thumbs.get(id);const c=await capGet(id);if(!c)return'';const u=URL.createObjectURL(c.frames[2]||c.frames[0]);thumbs.set(id,u);return u}
let renderSeq=0;
export async function renderLaps(){
  const seq=++renderSeq,laps=lapList(state.crosses),s=stats(laps.map(l=>l.t));
  $('last').textContent=laps.length?fmt(laps[laps.length-1].t):'–';
  $('best').textContent=s?fmt(s.best):'–';
  $('bUndo').disabled=!state.crosses.length;$('bSave').disabled=!laps.length;$('bPdf').disabled=!state.crosses.length;
  if(!running())$('cur').textContent='0.00';
  if(!state.crosses.length){$('laps').innerHTML='<div class="empty">Sin pases todavía.</div>';return}
  const rows=[];
  for(const l of laps.slice().reverse())rows.push({lab:'Vuelta '+l.i+(l.c.m?' <span class="tag">manual</span>':''),t:fmt(l.t),d:l.t-s.best<0.005?'—':'+'+(l.t-s.best).toFixed(2),pct:l.c.m?'':l.c.pct+' %',cap:l.c.cap,best:l.t===s.best&&laps.length>1});
  const c0=state.crosses[0];rows.push({lab:'Salida',t:'',d:'',pct:c0.m?'':c0.pct+' %',cap:c0.cap,best:false});
  const imgs=await Promise.all(rows.map(r=>thumb(r.cap)));if(seq!==renderSeq)return;
  $('laps').innerHTML='<table><thead><tr><th>Pase</th><th></th><th>Tiempo</th><th>Δ mejor</th><th>Mov.</th></tr></thead><tbody>'+
   rows.map((r,i)=>`<tr class="${r.best?'best':''}"><td>${r.lab}</td><td>${imgs[i]?`<img src="${imgs[i]}" data-cap="${esc(r.cap)}" alt="Captura">`:''}</td><td>${r.t}</td><td>${r.d}</td><td class="tag">${r.pct}</td></tr>`).join('')+
   '</tbody></table>'+(s?`<div class="empty">Media ${fmt(s.avg)} · Total ${fmt(s.total)} · ${s.n} vueltas</div>`:'');
}
$('laps').addEventListener('click',e=>{const im=e.target.closest('img[data-cap]');if(im)openView(state.crosses.filter(c=>c.cap).map(c=>c.cap),im.dataset.cap,true)});
// ---------- visor de capturas ----------
let vList=[],vIdx=0,vFrame=2,vLive=false,vUrls=[];
export async function openView(list,id,live){vList=list;vIdx=Math.max(0,list.indexOf(id));vLive=live;vFrame=2;$('view').classList.add('on');await showView()}
async function showView(){
  vUrls.forEach(u=>URL.revokeObjectURL(u));vUrls=[];
  const id=vList[vIdx],c=id&&await capGet(id);
  if(!c){$('vInfo').textContent='Captura no disponible';$('vImg').removeAttribute('src');$('vStrip').innerHTML='';return}
  vUrls=c.frames.map(b=>URL.createObjectURL(b));
  const ci=state.crosses.findIndex(x=>x.cap===id);
  let lab='Pase';if(vLive&&ci>=0){lab=ci===0?'Salida':'Vuelta '+ci+' · '+fmt((state.crosses[ci].t-state.crosses[ci-1].t)/1000)+' s'}
  // La hora sale de `at` (reloj real, guardado desde la v0.11.4). Las capturas antiguas no lo tienen y no se inventa:
  // `t` va en la base de performance.now(), que cambia en cada carga de la página.
  const hora=c.at?' · '+new Date(c.at).toLocaleTimeString('es-ES'):'';
  $('vInfo').textContent=lab+' · movimiento '+c.pct+' %'+hora+' · '+(vIdx+1)+'/'+vList.length;
  $('vStrip').innerHTML=vUrls.map((u,i)=>`<img src="${u}" data-f="${i}" class="${i===vFrame?'sel':''}" alt="Fotograma ${i-2}">`).join('');
  $('vImg').src=vUrls[Math.min(vFrame,vUrls.length-1)];
  $('vPrev').disabled=vIdx<=0;$('vNext').disabled=vIdx>=vList.length-1;$('vDel').style.display=vLive&&ci>=0?'':'none';
}
$('vStrip').addEventListener('click',e=>{const im=e.target.closest('img[data-f]');if(!im)return;vFrame=+im.dataset.f;$('vImg').src=vUrls[vFrame];[...$('vStrip').children].forEach((x,i)=>x.classList.toggle('sel',i===vFrame))});
$('vPrev').onclick=()=>{if(vIdx>0){vIdx--;showView()}};
$('vNext').onclick=()=>{if(vIdx<vList.length-1){vIdx++;showView()}};
$('vClose').onclick=()=>{$('view').classList.remove('on')};
document.addEventListener('keydown',e=>{if(!$('view').classList.contains('on'))return;if(e.key==='Escape')$('vClose').onclick();if(e.key==='ArrowLeft')$('vPrev').onclick();if(e.key==='ArrowRight')$('vNext').onclick()});
$('vDel').onclick=()=>{ // pase falso: se quita y las dos vueltas de alrededor quedan fusionadas en una
  const id=vList[vIdx],ci=state.crosses.findIndex(x=>x.cap===id);if(ci<0)return;
  state.crosses=removeCross(state.crosses,ci);if(capFree(id))capDel(id);if(thumbs.has(id)){URL.revokeObjectURL(thumbs.get(id));thumbs.delete(id)}vList.splice(vIdx,1);
  if(ci===state.crosses.length&&state.crosses.length)state.tLastCross=state.crosses[state.crosses.length-1].t;
  renderLaps();usage();if(!vList.length)$('vClose').onclick();else{vIdx=Math.min(vIdx,vList.length-1);showView()}
};

// Vacía la caché de miniaturas (al borrar todas las capturas).
export const clearThumbs = () => { thumbs.forEach(url => URL.revokeObjectURL(url)); thumbs.clear(); };
