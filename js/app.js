/* Cronómetro de vueltas FPV con cámara del móvil.
   Detección: diferencia entre fotogramas dentro de la puerta (ROI), muestreada a resolución casi nativa
   para drones pequeños. Cada pase guarda 5 fotogramas (2 antes, el del disparo, 2 después) en IndexedDB.
   Las vueltas salen de la lista de pases: quitar un pase falso fusiona las dos vueltas afectadas. */
import { fmt, stats, lapList, removeCross } from './laps.js';
import { $, esc } from './dom.js';
import { lsGet, lsSet, load, save, labels, meterPos, initSettings } from './settings.js';
import { capPut, capGet, capDel, capBySid, capClear, usage, initStore } from './store.js';
import { sound, say, initAudio } from './audio.js';
import { APP_VERSION, NEWS } from './version.js';
import { state, running, on } from './state.js';
import { flashMsg } from './status.js';
import { initCamera } from './camera.js';
import { draw, videoRect, fitCam } from './overlay.js';
import { initPdf, pdfFromHist } from './pdf.js';
import { initFullscreen } from './fullscreen.js';

const v=$('v'),cam=$('cam');
const work=document.createElement('canvas'),wctx=work.getContext('2d',{willReadFrequently:true});
const glob=document.createElement('canvas'),gctx=glob.getContext('2d',{willReadFrequently:true});glob.width=64;glob.height=36;
// Lienzo intermedio: el vídeo se copia aquí UNA vez por fotograma y de aquí salen la puerta, el filtro global y las capturas.
// Antes eran hasta tres copias del vídeo por fotograma, y esa lectura era el 90 % del coste (medido con ?debug).
const full=document.createElement('canvas'),fctx=full.getContext('2d',{willReadFrequently:true});



initSettings();

initStore();


// ---------- armado / pases ----------
$('bArm').onclick=()=>{
  if(state.armed){state.armed=false}
  else{state.armed=true;state.crosses=[];state.ignored=0;$('ign').textContent='';state.tLastCross=-1e9;state.sid='s'+Date.now();renderLaps()}
  armUI();
};
function armUI(){const b=$('bArm');b.textContent=state.armed?'Parar':'Armar';b.className=state.armed?'stop':(state.stream?'pri':'')}
$('bMan').onclick=()=>{if(state.armed)cross(performance.now(),true,0)};
$('bUndo').onclick=()=>{const c=state.crosses.pop();if(c&&c.cap)capDel(c.cap);
  state.tLastCross=state.crosses.length?state.crosses[state.crosses.length-1].t:-1e9; // sin esto el siguiente pase real podía ignorarse por vuelta mínima
  renderLaps()};

// ---------- calibración de ruido ----------
$('bCal').onclick=()=>{state.calib={until:performance.now()+3000,max:0};$('bCal').textContent='Calibrando… no pases nada';$('bCal').disabled=true};

// ---------- puerta (ROI) ----------
let drag=null;
function rel(e){const r=videoRect();const b=cam.getBoundingClientRect();
  return{x:Math.max(0,Math.min(1,(e.clientX-b.left-r.x)/r.w)),y:Math.max(0,Math.min(1,(e.clientY-b.top-r.y)/r.h))}}
cam.addEventListener('pointerdown',e=>{if(cam.classList.contains('mini'))return;drag=rel(e);cam.setPointerCapture(e.pointerId)});
cam.addEventListener('pointermove',e=>{if(!drag)return;const p=rel(e);
  state.roi={x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y)}});
cam.addEventListener('pointerup',()=>{if(!drag)return;drag=null;if(state.roi.w<.01||state.roi.h<.01)state.roi={x:.4,y:.3,w:.2,h:.4};save('roi',state.roi);state.prev=null;$('hint').style.display='none'});
v.addEventListener('loadedmetadata',fitCam);v.addEventListener('resize',()=>{fitCam();state.prev=null;state.prevG=null});

// ---------- búfer de fotogramas para capturas ----------
const RING=3,ring=[],capW=360;
for(let i=0;i<RING;i++){const c=document.createElement('canvas');ring.push(c)}
function captureBox(vw,vh){ // zona de la puerta ampliada un 60 % para ver el contexto
  const cx=(state.roi.x+state.roi.w/2)*vw,cy=(state.roi.y+state.roi.h/2)*vh,w=Math.min(vw,state.roi.w*vw*1.6+40),h=Math.min(vh,state.roi.h*vh*1.6+40);
  const x=Math.max(0,Math.min(vw-w,cx-w/2)),y=Math.max(0,Math.min(vh-h,cy-h/2));
  const s=Math.min(1,capW/w);return{x,y,w,h,cw:Math.round(w*s),ch:Math.round(h*s),s}
}
function grabTo(c,b){if(c.width!==b.cw)c.width=b.cw;if(c.height!==b.ch)c.height=b.ch;c.getContext('2d').drawImage(full,b.x,b.y,b.w,b.h,0,0,b.cw,b.ch)}
function copyFrame(src,b,label){
  const c=document.createElement('canvas');c.width=b.cw;c.height=b.ch;const g=c.getContext('2d');g.drawImage(src,0,0);
  const vw=v.videoWidth,vh=v.videoHeight;g.strokeStyle='#3dffa8';g.lineWidth=1.5;
  g.strokeRect((state.roi.x*vw-b.x)*b.s,(state.roi.y*vh-b.y)*b.s,state.roi.w*vw*b.s,state.roi.h*vh*b.s);
  g.fillStyle='rgba(0,0,0,.6)';g.fillRect(0,0,30,16);g.fillStyle='#fff';g.font='11px system-ui';g.fillText(label,4,12);return c
}
const toBlob=c=>new Promise(r=>c.toBlob(r,'image/jpeg',.82));
async function finishCapture(p){
  const blobs=await Promise.all(p.frames.map(toBlob));
  await capPut({id:p.id,sid:p.sid,t:p.t,pct:p.pct,frames:blobs});
  renderLaps();usage();
}

// ---------- bucle de detección ----------
// Bucle por fotograma. Un error en un fotograma no puede parar el bucle (antes lo dejaba muerto sin avisar),
// y solo vale la cadena más reciente: rearmLoop() invalida las anteriores para no duplicar el trabajo.

function loop(){
  if(!state.stream)return;
  const gen=state.loopGen;
  const cb=(now,meta)=>{
    if(gen!==state.loopGen)return;
    const t=performance.now();
    state.lastFrameAt=t;
    // fps reales de la cámara: se cuentan todos los fotogramas, se procesen o no
    state.fCount++;if(t-state.fT>1000){state.fps=state.fCount*1000/(t-state.fT);state.fCount=0;state.fT=t}
    // Sin carrera armada, sin calibración y sin captura en curso la detección no se usa:
    // basta con ~15 fotogramas por segundo para el medidor y la puerta. Ahorra CPU y batería.
    const idle=!state.armed&&!state.calib&&!state.pend&&!drag; // arrastrar la puerta también cuenta como actividad
    if(idle&&t-state.lastProcAt<IDLE_FRAME_MS){loop();return}
    state.lastProcAt=t;
    try{process(meta&&meta.captureTime?meta.captureTime:now)}catch(e){console.error('Error en el fotograma',e)}
    state.procMs=state.procMs*0.9+(performance.now()-t)*0.1; // coste medio de procesar un fotograma
    loop();
  };
  if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(cb);else requestAnimationFrame(t=>cb(t,null));
}
const IDLE_FRAME_MS=66;
function rearmLoop(){state.loopGen++;loop()}
function process(ts){
  if(!v.videoWidth)return;
  const pn=performance.now();
  const vw=v.videoWidth,vh=v.videoHeight;
  // ROI a resolución casi nativa (máx. 420 px de lado) para no perder drones de pocos píxeles
  const rw=state.roi.w*vw,rh=state.roi.h*vh,k=Math.min(1,420/Math.max(rw,rh));
  const sw=Math.max(8,Math.round(rw*k)),sh=Math.max(8,Math.round(rh*k));
  if(work.width!==sw||work.height!==sh){work.width=sw;work.height=sh;state.prev=null}
  if(full.width!==vw||full.height!==vh){full.width=vw;full.height=vh}
  fctx.drawImage(v,0,0);
  const pa=performance.now();
  wctx.drawImage(full,state.roi.x*vw,state.roi.y*vh,rw,rh,0,0,sw,sh);
  const a=wctx.getImageData(0,0,sw,sh).data;
  const pb=performance.now();
  gctx.drawImage(full,0,0,vw,vh,0,0,64,36);
  const g=gctx.getImageData(0,0,64,36).data;
  const p1=performance.now();
  // fotograma al búfer de capturas
  // El búfer de capturas solo hace falta con la carrera armada y las capturas activas (o mientras se acaba una captura).
  const capturing=(state.armed&&$('capOn').checked)||state.pend;
  let b=null,curC=null;
  if(capturing){b=captureBox(vw,vh);state.capBox=b;grabTo(ring[state.ringI],b);curC=ring[state.ringI];state.ringI=(state.ringI+1)%RING}
  const p2=performance.now();
  const th=+$('pix').value*3;let ch=0,gch=0;
  if(state.prev&&state.prev.length===a.length){for(let i=0;i<a.length;i+=4){if(Math.abs(a[i]-state.prev[i])+Math.abs(a[i+1]-state.prev[i+1])+Math.abs(a[i+2]-state.prev[i+2])>th)ch++}}
  if(state.prevG){for(let i=0;i<g.length;i+=4){if(Math.abs(g[i]-state.prevG[i])+Math.abs(g[i+1]-state.prevG[i+1])+Math.abs(g[i+2]-state.prevG[i+2])>th)gch++}}
  state.prev=a;state.prevG=g;
  const p3=performance.now();
  const frac=ch/(a.length/4)*100,gfrac=gch/(g.length/4)*100,sens=+$('sens').value;
  state.peak=Math.max(frac,state.peak*0.92);
  const uiTick=pn-state.uiT>=50; // medidor y crono: 20 veces por segundo bastan
  if(uiTick){state.uiT=pn;$('mi').style.width=meterPos(frac)+'%';$('mu').style.width=meterPos(state.peak)+'%'}
  // fotogramas posteriores de una captura en curso
  if(state.pend){state.pend.frames.push(copyFrame(curC,b,'+'+(state.pend.frames.length-2)));if(state.pend.frames.length>=5){finishCapture(state.pend);state.pend=null}}
  // calibración
  if(state.calib){state.calib.max=Math.max(state.calib.max,frac);if(pn>state.calib.until){const s=Math.max(0.1,Math.ceil((state.calib.max*1.6+0.2)*10)/10);$('sens').value=Math.min(20,s);lsSet('cfg_sens',$('sens').value);labels();
    $('bCal').textContent='Calibrar ruido';$('bCal').disabled=false;flashMsg('Ruido máx. '+state.calib.max.toFixed(2)+' % → sensibilidad '+(+$('sens').value).toFixed(1)+' %');state.calib=null}}
  else if(state.armed&&frac>=sens&&gfrac<40)cross(ts,false,frac,curC);
  if(uiTick&&running())$('cur').textContent=fmt((pn-state.crosses[state.crosses.length-1].t)/1000);
  const p4=performance.now();
  if(pn-state.drawT>=33){state.drawT=pn;draw(frac>=sens)} // el OSD se redibuja como mucho 30 veces por segundo
  const p5=performance.now();
  // desglose del coste por fase (se ve en el OSD con ?debug): lectura del vídeo, búfer de capturas, comparación, lógica, dibujo
  const pr=state.prof,mix=(k,x)=>{pr[k]=pr[k]*0.9+x*0.1};
  mix('read',p1-pn);mix('l1',pa-pn);mix('l2',pb-pa);mix('l3',p1-pb);mix('cap',p2-p1);mix('diff',p3-p2);mix('logic',p4-p3);mix('draw',p5-p4);
  if((!state.msgUntil||pn>state.msgUntil)&&pn-state.stT>100&&(state.stT=pn))$('st').innerHTML=(state.armed?(running()?'<b>En carrera</b>':'<b>Armado</b> · esperando 1ª pasada')+' · ':'Cámara lista · ')+(state.fps|0)+' fps · '+state.settingsTxt;
}
function cross(ts,manual,pct,curC){
  if(!manual&&ts-state.tLastCross<+$('minLap').value*1000){if(ts-state.tLastCross>300)state.ignored++,$('ign').textContent='· '+state.ignored+' disparos ignorados por vuelta mínima';return}
  state.tLastCross=ts;
  cam.classList.remove('flash');void cam.offsetWidth;cam.classList.add('flash');
  const c={t:ts,m:manual,pct:+pct.toFixed(2),cap:null};
  if(!manual&&$('capOn').checked&&curC&&state.capBox&&!state.pend){
    c.cap=state.sid+'_'+Math.round(ts);
    const frames=[];for(let i=RING-1;i>=1;i--){const src=ring[(state.ringI-1-i+RING*2)%RING];frames.push(copyFrame(src,state.capBox,'-'+i))}
    frames.push(copyFrame(curC,state.capBox,'0'));state.pend={id:c.cap,sid: state.sid,t:ts,pct:c.pct,frames};
  }
  state.crosses.push(c);
  if(state.crosses.length===1){sound('start');say('Salida')}
  else{const laps=lapList(state.crosses),lap=laps[laps.length-1],best=Math.min(...laps.map(l=>l.t));
    sound(laps.length>1&&lap.t===best&&$('bestSnd').checked?'best':'pass');say(lap.t.toFixed(2).replace('.',' coma '))}
  renderLaps();
}
initAudio(flashMsg);
initPdf(flashMsg);
initFullscreen();
// ---------- vueltas ----------
const thumbs=new Map();
async function thumb(id){if(!id)return'';if(thumbs.has(id))return thumbs.get(id);const c=await capGet(id);if(!c)return'';const u=URL.createObjectURL(c.frames[2]||c.frames[0]);thumbs.set(id,u);return u}
let renderSeq=0;
async function renderLaps(){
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
async function openView(list,id,live){vList=list;vIdx=Math.max(0,list.indexOf(id));vLive=live;vFrame=2;$('view').classList.add('on');await showView()}
async function showView(){
  vUrls.forEach(u=>URL.revokeObjectURL(u));vUrls=[];
  const id=vList[vIdx],c=id&&await capGet(id);
  if(!c){$('vInfo').textContent='Captura no disponible';$('vImg').removeAttribute('src');$('vStrip').innerHTML='';return}
  vUrls=c.frames.map(b=>URL.createObjectURL(b));
  const ci=state.crosses.findIndex(x=>x.cap===id);
  let lab='Pase';if(vLive&&ci>=0){lab=ci===0?'Salida':'Vuelta '+ci+' · '+fmt((state.crosses[ci].t-state.crosses[ci-1].t)/1000)+' s'}
  $('vInfo').textContent=lab+' · movimiento '+c.pct+' % · '+new Date(Date.now()-(performance.now()-c.t)).toLocaleTimeString('es-ES')+' · '+(vIdx+1)+'/'+vList.length;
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
  state.crosses=removeCross(state.crosses,ci);capDel(id);thumbs.delete(id);vList.splice(vIdx,1);
  if(ci===state.crosses.length&&state.crosses.length)state.tLastCross=state.crosses[state.crosses.length-1].t;
  renderLaps();usage();if(!vList.length)$('vClose').onclick();else{vIdx=Math.min(vIdx,vList.length-1);showView()}
};
// ---------- historial ----------
$('bSave').onclick=()=>{
  const laps=lapList(state.crosses);if(!laps.length)return;
  state.hist.unshift({d:new Date().toISOString(),p:$('pilot').value||'',sid: state.sid,laps:laps.map(l=>+l.t.toFixed(3)),cx:state.crosses.map(c=>({t:Math.round(c.t),m:c.m,pct:c.pct,cap:c.cap}))});
  state.hist=state.hist.slice(0,200);save('hist',state.hist);renderHist();
  $('bSave').textContent='Guardada ✓';setTimeout(()=>$('bSave').textContent='Guardar sesión',1500);
};
function renderHist(){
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
  if(pendingDel===i){const h=state.hist.splice(i,1)[0];save('hist',state.hist);pendingDel=null;if(h.sid)(await capBySid(h.sid)).forEach(c=>capDel(c.id));renderHist();usage()}
  else{pendingDel=i;b.textContent='¿Borrar sesión y capturas?';setTimeout(()=>{if(pendingDel===i){pendingDel=null;renderHist()}},3000)}});
let clearArm=false;
$('bClear').onclick=async()=>{
  if(!clearArm){clearArm=true;$('bClear').textContent='Pulsa otra vez para borrar todas las capturas';$('bClear').classList.add('stop');setTimeout(()=>{clearArm=false;$('bClear').textContent='Vaciar todas las capturas';$('bClear').classList.remove('stop')},3000);return}
  clearArm=false;await capClear();thumbs.clear();state.crosses.forEach(c=>c.cap=null);$('bClear').textContent='Vaciar todas las capturas';$('bClear').classList.remove('stop');renderLaps();usage();
};
$('bCsv').onclick=()=>{
  const rows=[['fecha','piloto','vuelta','tiempo_s']];
  state.hist.forEach(h=>h.laps.forEach((t,i)=>rows.push([h.d,h.p,i+1,t])));
  lapList(state.crosses).forEach(l=>rows.push(['(sin guardar)',$('pilot').value||'',l.i,l.t.toFixed(3)]));
  const csv=rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='vueltas-fpv.csv';a.click();
};
// ---------- cámara flotante al hacer scroll ----------
// Si la cámara está encendida y su sitio sale de pantalla, se queda en miniatura en una esquina (con OSD y puerta).
const camWrap=$('camWrap');let camVisible=true;
function setMini(){const on=!!state.stream&&!camVisible;if(on===cam.classList.contains('mini'))return;
  if(on)camWrap.style.minHeight=camWrap.offsetHeight+'px';cam.classList.toggle('mini',on);if(!on)camWrap.style.minHeight='';applyW();placeMini()}
new IntersectionObserver(es=>{camVisible=es[0].isIntersecting;setMini()},{threshold:0.25}).observe(camWrap);
// arrastrar la miniatura con el dedo; un toque sin mover vuelve arriba
let mDrag=null,mMoved=false,mPos=load('miniPos',null);
function placeMini(){if(!cam.classList.contains('mini')||!mPos){cam.style.left=cam.style.top='';cam.style.right=cam.style.bottom='';return}
  const w=cam.offsetWidth,h=cam.offsetHeight,x=Math.max(4,Math.min(innerWidth-w-4,mPos.x*innerWidth)),y=Math.max(4,Math.min(innerHeight-h-4,mPos.y*innerHeight));
  cam.style.left=x+'px';cam.style.top=y+'px';cam.style.right='auto';cam.style.bottom='auto'}
// pellizco con dos dedos: cambia el tamaño (ancho guardado en px)
const ptrs=new Map();let pinch=null,mW=load('miniW',null);
function applyW(){cam.style.width=cam.classList.contains('mini')&&mW?Math.max(120,Math.min(innerWidth-8,mW))+'px':''}
cam.addEventListener('pointerdown',e=>{if(!cam.classList.contains('mini'))return;ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});cam.setPointerCapture(e.pointerId);
  if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch={d0:Math.hypot(a.x-b.x,a.y-b.y),w0:cam.offsetWidth};mDrag=null;mMoved=true;return}
  const r=cam.getBoundingClientRect();mDrag={dx:e.clientX-r.left,dy:e.clientY-r.top,x0:e.clientX,y0:e.clientY};mMoved=false});
cam.addEventListener('pointermove',e=>{if(!ptrs.has(e.pointerId))return;ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&ptrs.size===2){const [a,b]=[...ptrs.values()];mW=pinch.w0*Math.hypot(a.x-b.x,a.y-b.y)/pinch.d0;applyW();placeMini();return}
  if(!mDrag)return;if(Math.hypot(e.clientX-mDrag.x0,e.clientY-mDrag.y0)>8)mMoved=true;if(!mMoved)return;
  if(!mPos)mPos={};mPos={x:(e.clientX-mDrag.dx)/innerWidth,y:(e.clientY-mDrag.dy)/innerHeight};placeMini()});
const ptrEnd=e=>{ptrs.delete(e.pointerId);if(pinch&&ptrs.size<2){pinch=null;save('miniW',mW);if(!mPos){const r=cam.getBoundingClientRect();mPos={x:r.left/innerWidth,y:r.top/innerHeight}}save('miniPos',mPos);placeMini()}
  if(mDrag&&mMoved)save('miniPos',mPos);if(!ptrs.size)mDrag=null};
cam.addEventListener('pointerup',ptrEnd);cam.addEventListener('pointercancel',ptrEnd);
cam.addEventListener('click',()=>{if(cam.classList.contains('mini')&&!mMoved)camWrap.scrollIntoView({behavior:'smooth',block:'start'});mMoved=false});
addEventListener('resize',()=>{applyW();placeMini()});
setInterval(setMini,500);
// ---------- versión ----------
$('ver').textContent='v'+APP_VERSION;$('ver2').textContent='· v'+APP_VERSION;
$('news').innerHTML=NEWS.map(([v,t])=>'<b>v'+v+'</b> · '+esc(t)).join('<br>');
const seenV=lsGet('cfg_seenVersion');if(seenV&&seenV!==APP_VERSION)state.msgUntil=performance.now()+5000,$('st').innerHTML='<b>Actualizada a v'+APP_VERSION+'</b>';lsSet('cfg_seenVersion',APP_VERSION);
if(lsGet('roi'))$('hint').style.display='none';
// La cámara avisa con eventos; aquí se enlazan con la interfaz y el bucle de detección.
on('camera-started',()=>{armUI();rearmLoop()});
on('camera-stopped',armUI);
on('camera-resume',rearmLoop);
on('camera-lost',()=>{if(cam.classList.contains('mini'))setMini()});
initCamera();
renderLaps();renderHist();armUI();
