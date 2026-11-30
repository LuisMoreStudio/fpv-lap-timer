/* Cronómetro de vueltas FPV con cámara del móvil.
   Detección: diferencia entre fotogramas dentro de la puerta (ROI), muestreada a resolución casi nativa
   para drones pequeños. Cada pase guarda 5 fotogramas (2 antes, el del disparo, 2 después) en IndexedDB.
   Las vueltas salen de la lista de pases: quitar un pase falso fusiona las dos vueltas afectadas. */
import { fmt, stats, lapList, removeCross } from './laps.js';
import { $, esc } from './dom.js';
import { lsGet, lsSet, load, save, labels, meterPos, initSettings } from './settings.js';
import { capPut, capGet, capDel, capBySid, capClear, usage, initStore } from './store.js';
import { audio, unlockAudio, sound, say, initAudio } from './audio.js';
import { APP_VERSION, NEWS } from './version.js';
import { state } from './state.js';

const v=$('v'),ov=$('ov'),ctx=ov.getContext('2d'),cam=$('cam');
const work=document.createElement('canvas'),wctx=work.getContext('2d',{willReadFrequently:true});
const glob=document.createElement('canvas'),gctx=glob.getContext('2d',{willReadFrequently:true});glob.width=64;glob.height=36;



initSettings();

initStore();
// ---------- cámara ----------
async function listCams(){
  try{const ds=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    const cur=lsGet('cfg_cam')||'';
    $('camSel').innerHTML='<option value="">Trasera (por defecto)</option>'+ds.map((d,i)=>`<option value="${esc(d.deviceId)}">${esc(d.label||('Cámara '+(i+1)))}</option>`).join('');
    $('camSel').value=ds.some(d=>d.deviceId===cur)?cur:'';
  }catch(e){}
}
function constraints(){
  const q=$('qual').value,id=$('camSel').value;
  const video={width:{ideal:q==='720'?1280:1920},height:{ideal:q==='720'?720:1080},frameRate:{ideal:q==='1080s'?30:60}};
  if(id)video.deviceId={exact:id};else video.facingMode={ideal:'environment'};
  return{audio:false,video};
}
async function startCam(){
  unlockAudio();
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$('st').innerHTML='<span style="color:var(--warn)">Este navegador no da acceso a la cámara. Ábrela en Chrome o Safari.</span>';return}
  $('st').textContent='Pidiendo permiso de cámara…';
  const slow=setTimeout(()=>{if(!state.stream)$('st').innerHTML='<span style="color:var(--warn)">El navegador no responde al permiso. Revisa el icono de cámara en la barra de direcciones o los permisos de cámara del sistema.</span>'},6000);
  try{
    state.stream=await navigator.mediaDevices.getUserMedia(constraints());
    clearTimeout(slow);
    v.srcObject=state.stream;await v.play();
    // Si el navegador o el sistema corta la cámara (aviso de "cámara en uso", otra app, bloqueo de pantalla…), lo detectamos
    state.stream.getVideoTracks().forEach(tr=>{tr.addEventListener('ended',camLostHandler);tr.addEventListener('unmute',resumeVideo)});
    const s=state.stream.getVideoTracks()[0].getSettings();state.settingsTxt=(s.width||'?')+'×'+(s.height||'?')+' @'+Math.round(s.frameRate||0);
    $('bCam').textContent='Apagar cámara';$('bCam').classList.remove('pri');
    $('bArm').disabled=false;$('bMan').disabled=false;$('bCal').disabled=false;$('camNote').hidden=true;armUI();
    try{state.wakeLock=await navigator.wakeLock?.request('screen')}catch(e){}
    audio();state.prev=null;state.prevG=null;
    state.lastFrameAt=performance.now();state.stallStage=0;listCams();rearmLoop();
  }catch(e){clearTimeout(slow);state.stream=null;const m={NotAllowedError:'permiso denegado (icono de cámara en la barra de direcciones → Permitir)',NotFoundError:'no se encuentra esa cámara',NotReadableError:'la cámara la está usando otra app',OverconstrainedError:'esa cámara no admite esta calidad, prueba otra'};
    $('st').innerHTML='<span style="color:var(--warn)">Sin cámara: '+esc(m[e.name]||e.name||e)+'</span>';}
}

function camLostHandler(){if(!state.stream)return;const wasArmed=state.armed;stopCam();state.camLost=true;
  $('hint').style.display='';$('hint').textContent='Cámara desactivada · toca aquí para reactivarla';
  state.msgUntil=performance.now()+600000;$('st').innerHTML='<span style="color:var(--warn)">El navegador ha cortado la cámara'+(wasArmed?' (carrera parada; las vueltas siguen guardadas)':'')+'. Pulsa Activar cámara o toca la imagen.</span>';
  if(cam.classList.contains('mini'))setMini&&setMini()}
cam.addEventListener('click',()=>{if(!state.stream&&state.camLost){state.camLost=false;$('hint').textContent='Arrastra sobre la imagen para marcar la puerta';if(lsGet('roi'))$('hint').style.display='none';state.msgUntil=0;startCam()}});
// Vigilante de imagen congelada. Si no llegan fotogramas nuevos: 2 s → reintenta reproducir y rearma el bucle;
// 5 s → reinicia la cámara sin parar la carrera (los pases siguen guardados). Más de 3 reinicios en un minuto → se da por perdida.

function resumeVideo(){v.play().catch(()=>{});rearmLoop()}
setInterval(()=>{
  if(!state.stream)return;
  if(!state.stream.active){camLostHandler();return}
  if(document.visibilityState!=='visible'){state.lastFrameAt=performance.now();return} // en segundo plano no hay fotogramas, es normal
  const idle=performance.now()-state.lastFrameAt;
  if(idle<2000){state.stallStage=0;return}
  if(state.stallStage===0){state.stallStage=1;resumeVideo();flashMsg('Imagen parada: reintentando…');return}
  if(state.stallStage===1&&idle>5000){
    state.stallStage=2;
    const now=performance.now();state.restarts=state.restarts.filter(t=>now-t<60000);state.restarts.push(now);
    if(state.restarts.length>3){camLostHandler();return}
    flashMsg('La cámara se había congelado: reiniciada'+(state.armed?'. La carrera sigue armada.':'.'));
    state.stream.getTracks().forEach(t=>t.stop());state.stream=null;startCam();
  }
},1000);
function stopCam(){if(state.stream)state.stream.getTracks().forEach(t=>t.stop());state.stream=null;v.srcObject=null;state.armed=false;
  $('bCam').textContent='Activar cámara';$('bCam').classList.add('pri');['bArm','bMan','bCal'].forEach(b=>$(b).disabled=true);$('camNote').hidden=false;armUI();state.wakeLock?.release?.();}
$('bCam').onclick=()=>{if(state.stream)stopCam();else{if(state.camLost){state.camLost=false;state.msgUntil=0;$('hint').textContent='Arrastra sobre la imagen para marcar la puerta';if(lsGet('roi'))$('hint').style.display='none'}startCam()}};
const restart=()=>{lsSet('cfg_cam',$('camSel').value);if(state.stream){state.stream.getTracks().forEach(t=>t.stop());state.stream=null;startCam()}};
$('camSel').addEventListener('change',restart);$('qual').addEventListener('change',restart);

// ---------- armado / pases ----------
$('bArm').onclick=()=>{
  if(state.armed){state.armed=false}
  else{state.armed=true;state.crosses=[];state.ignored=0;$('ign').textContent='';state.tLastCross=-1e9;state.sid='s'+Date.now();renderLaps()}
  armUI();
};
const running=()=>state.armed&&state.crosses.length>0;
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
function fitCam(){if(v.videoWidth&&v.videoHeight)cam.style.setProperty('--ar',(v.videoWidth/v.videoHeight).toFixed(4))}
v.addEventListener('pause',()=>{if(state.stream&&document.visibilityState==='visible')resumeVideo()});
v.addEventListener('loadedmetadata',fitCam);v.addEventListener('resize',()=>{fitCam();state.prev=null;state.prevG=null});
function videoRect(){const W=cam.clientWidth,H=cam.clientHeight,vw=v.videoWidth||16,vh=v.videoHeight||9;
  const s=Math.min(W/vw,H/vh);return{w:vw*s,h:vh*s,x:(W-vw*s)/2,y:(H-vh*s)/2}}

// ---------- búfer de fotogramas para capturas ----------
const RING=3,ring=[],capW=360;
for(let i=0;i<RING;i++){const c=document.createElement('canvas');ring.push(c)}
function captureBox(vw,vh){ // zona de la puerta ampliada un 60 % para ver el contexto
  const cx=(state.roi.x+state.roi.w/2)*vw,cy=(state.roi.y+state.roi.h/2)*vh,w=Math.min(vw,state.roi.w*vw*1.6+40),h=Math.min(vh,state.roi.h*vh*1.6+40);
  const x=Math.max(0,Math.min(vw-w,cx-w/2)),y=Math.max(0,Math.min(vh-h,cy-h/2));
  const s=Math.min(1,capW/w);return{x,y,w,h,cw:Math.round(w*s),ch:Math.round(h*s),s}
}
function grabTo(c,b){c.width=b.cw;c.height=b.ch;c.getContext('2d').drawImage(v,b.x,b.y,b.w,b.h,0,0,b.cw,b.ch)}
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
    state.lastFrameAt=performance.now();
    try{process(meta&&meta.captureTime?meta.captureTime:now)}catch(e){console.error('Error en el fotograma',e)}
    loop();
  };
  if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(cb);else requestAnimationFrame(t=>cb(t,null));
}
function rearmLoop(){state.loopGen++;loop()}
function process(ts){
  if(!v.videoWidth)return;
  state.fCount++;const pn=performance.now();if(pn-state.fT>1000){state.fps=state.fCount*1000/(pn-state.fT);state.fCount=0;state.fT=pn}
  const vw=v.videoWidth,vh=v.videoHeight;
  // ROI a resolución casi nativa (máx. 420 px de lado) para no perder drones de pocos píxeles
  const rw=state.roi.w*vw,rh=state.roi.h*vh,k=Math.min(1,420/Math.max(rw,rh));
  const sw=Math.max(8,Math.round(rw*k)),sh=Math.max(8,Math.round(rh*k));
  if(work.width!==sw||work.height!==sh){work.width=sw;work.height=sh;state.prev=null}
  wctx.drawImage(v,state.roi.x*vw,state.roi.y*vh,rw,rh,0,0,sw,sh);
  const a=wctx.getImageData(0,0,sw,sh).data;
  gctx.drawImage(v,0,0,vw,vh,0,0,64,36);
  const g=gctx.getImageData(0,0,64,36).data;
  // fotograma al búfer de capturas
  const b=captureBox(vw,vh);state.capBox=b;grabTo(ring[state.ringI],b);const curC=ring[state.ringI];state.ringI=(state.ringI+1)%RING;
  const th=+$('pix').value*3;let ch=0,gch=0;
  if(state.prev&&state.prev.length===a.length){for(let i=0;i<a.length;i+=4){if(Math.abs(a[i]-state.prev[i])+Math.abs(a[i+1]-state.prev[i+1])+Math.abs(a[i+2]-state.prev[i+2])>th)ch++}}
  if(state.prevG){for(let i=0;i<g.length;i+=4){if(Math.abs(g[i]-state.prevG[i])+Math.abs(g[i+1]-state.prevG[i+1])+Math.abs(g[i+2]-state.prevG[i+2])>th)gch++}}
  state.prev=a;state.prevG=g;
  const frac=ch/(a.length/4)*100,gfrac=gch/(g.length/4)*100,sens=+$('sens').value;
  state.peak=Math.max(frac,state.peak*0.92);
  $('mi').style.width=meterPos(frac)+'%';$('mu').style.width=meterPos(state.peak)+'%';
  // fotogramas posteriores de una captura en curso
  if(state.pend){state.pend.frames.push(copyFrame(curC,b,'+'+(state.pend.frames.length-2)));if(state.pend.frames.length>=5){finishCapture(state.pend);state.pend=null}}
  // calibración
  if(state.calib){state.calib.max=Math.max(state.calib.max,frac);if(pn>state.calib.until){const s=Math.max(0.1,Math.ceil((state.calib.max*1.6+0.2)*10)/10);$('sens').value=Math.min(20,s);lsSet('cfg_sens',$('sens').value);labels();
    $('bCal').textContent='Calibrar ruido';$('bCal').disabled=false;flashMsg('Ruido máx. '+state.calib.max.toFixed(2)+' % → sensibilidad '+(+$('sens').value).toFixed(1)+' %');state.calib=null}}
  else if(state.armed&&frac>=sens&&gfrac<40)cross(ts,false,frac,curC);
  if(running())$('cur').textContent=fmt((pn-state.crosses[state.crosses.length-1].t)/1000);
  draw(frac>=sens);
  if((!state.msgUntil||pn>state.msgUntil)&&pn-state.stT>100&&(state.stT=pn))$('st').innerHTML=(state.armed?(running()?'<b>En carrera</b>':'<b>Armado</b> · esperando 1ª pasada')+' · ':'Cámara lista · ')+(state.fps|0)+' fps · '+state.settingsTxt;
}
function flashMsg(t){state.msgUntil=performance.now()+4000;$('st').innerHTML='<b>'+esc(t)+'</b>'}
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
function draw(hot){
  const W=Math.round(cam.clientWidth*devicePixelRatio),H=Math.round(cam.clientHeight*devicePixelRatio);
  if(ov.width!==W)ov.width=W;if(ov.height!==H)ov.height=H; // reasignar el tamaño en cada fotograma reserva el canvas de nuevo
  const r=videoRect(),k=devicePixelRatio;ctx.clearRect(0,0,W,H);
  ctx.lineWidth=3*k;ctx.strokeStyle=hot?'#ff6f59':'#3dffa8';ctx.fillStyle=hot?'rgba(255,111,89,.18)':'rgba(61,255,168,.08)';
  const x=(r.x+state.roi.x*r.w)*k,y=(r.y+state.roi.y*r.h)*k,w=state.roi.w*r.w*k,h=state.roi.h*r.h*k;
  ctx.fillRect(x,y,w,h);ctx.strokeRect(x,y,w,h);
  ctx.font=(13*k)+'px system-ui';ctx.fillStyle='#fff';ctx.fillText('PUERTA',x+6*k,y+16*k);
  if($('osd').checked)osd(r,k);
}
// ---------- OSD estilo Betaflight sobre la imagen ----------
function osd(r,k){
  const X=r.x*k,Y=r.y*k,W=r.w*k,H=r.h*k,u=Math.max(11*k,Math.min(W,H)/22),pad=u*0.7;
  const txt=(t,x,y,al,sz,col)=>{ctx.font='700 '+Math.round(u*(sz||1))+'px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';ctx.textAlign=al;ctx.textBaseline='top';
    ctx.lineJoin='round';ctx.lineWidth=Math.max(2,u*0.22);ctx.strokeStyle='rgba(0,0,0,.85)';ctx.strokeText(t,x,y);ctx.fillStyle=col||'#fff';ctx.fillText(t,x,y)};
  const laps=lapList(state.crosses),n=laps.length,ts=laps.map(l=>l.t),best=n?Math.min(...ts):null,bi=n?ts.indexOf(best)+1:0,last=n?ts[n-1]:null;
  const now=performance.now(),cur=running()?(now-state.crosses[state.crosses.length-1].t)/1000:0;
  // arriba izquierda: vuelta en curso
  txt('LAP '+(running()?n+1:0),X+pad,Y+pad,'left',1.3);
  txt(($('pilot').value||'').toUpperCase().slice(0,16),X+pad,Y+pad+u*1.5,'left',0.8,'#cfe');
  // arriba derecha: crono de la vuelta en curso, grande; en rojo si va peor que la mejor
  txt(fmt(cur),X+W-pad,Y+pad,'right',1.9,best&&cur>best?'#ff6f59':'#3dffa8');
  // arriba centro: estado
  const st=!state.armed?'DISARMED':!running()?'READY':'';
  if(st&&(st!=='DISARMED'||Math.floor(now/600)%2===0))txt(st,X+W/2,Y+pad,'center',1,st==='READY'?'#ffd84d':'#fff');
  // abajo izquierda: mejor y última
  const by=Y+H-pad-u*2.6;
  txt('BEST '+(best?fmt(best)+' L'+bi:'--.--'),X+pad,by,'left',1,'#3dffa8');
  if(last!==null){const d=last-best;txt('LAST '+fmt(last)+(n>1&&d>=0.005?' +'+d.toFixed(2):n>1?' PB':''),X+pad,by+u*1.3,'left',1,d>0?'#ffb3a6':'#3dffa8')}
  else txt('LAST --.--',X+pad,by+u*1.3,'left',1);
  // abajo derecha: media, total, fps
  const s=stats(ts);
  txt('AVG '+(s?fmt(s.avg):'--.--'),X+W-pad,by,'right',0.9);
  txt((state.fps|0)+'FPS  '+state.peak.toFixed(1)+'%',X+W-pad,by+u*1.3,'right',0.9,state.fps&&state.fps<45?'#ffb3a6':'#fff');
  ctx.textAlign='left';ctx.textBaseline='alphabetic';
}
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
  const r=cam.getBoundingClientRect();if(!mPos)mPos={};mPos={x:(e.clientX-mDrag.dx)/innerWidth,y:(e.clientY-mDrag.dy)/innerHeight};placeMini()});
const ptrEnd=e=>{ptrs.delete(e.pointerId);if(pinch&&ptrs.size<2){pinch=null;save('miniW',mW);if(!mPos){const r=cam.getBoundingClientRect();mPos={x:r.left/innerWidth,y:r.top/innerHeight}}save('miniPos',mPos);placeMini()}
  if(mDrag&&mMoved)save('miniPos',mPos);if(!ptrs.size)mDrag=null};
cam.addEventListener('pointerup',ptrEnd);cam.addEventListener('pointercancel',ptrEnd);
cam.addEventListener('click',()=>{if(cam.classList.contains('mini')&&!mMoved)camWrap.scrollIntoView({behavior:'smooth',block:'start'});mMoved=false});
addEventListener('resize',()=>{applyW();placeMini()});
setInterval(setMini,500);
// ---------- informe PDF (se genera en el propio móvil con jsPDF) ----------
let pdfLib=null;
function loadPdfLib(){if(window.jspdf)return Promise.resolve();if(!pdfLib)pdfLib=new Promise((res,rej)=>{const sc=document.createElement('script');sc.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';sc.onload=res;sc.onerror=()=>{pdfLib=null;rej(new Error('sin conexión'))};document.head.appendChild(sc)});return pdfLib}
const blobURL=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
async function buildPdf(info,cx,btn){
  const old=btn.textContent;btn.disabled=true;btn.textContent='Generando PDF…';
  try{
    await loadPdfLib();const {jsPDF}=window.jspdf;const doc=new jsPDF({unit:'mm',format:'a4'});
    const W=210,M=14;let y=M;
    const laps=lapList(cx);
    const ts=laps.map(l=>l.t),st=ts.length?stats(ts):null;
    const newPage=()=>{doc.addPage();y=M};
    // cabecera
    doc.setFillColor(11,15,14);doc.rect(0,0,W,30,'F');doc.setTextColor(61,255,168);doc.setFont('helvetica','bold');doc.setFontSize(18);doc.text('FPV Lap Timer · Informe de carrera',M,13);
    doc.setTextColor(230,240,236);doc.setFont('helvetica','normal');doc.setFontSize(10);
    doc.text((info.pilot?'Piloto / dron: '+info.pilot+'   ·   ':'')+info.date.toLocaleString('es-ES')+'   ·   app v'+APP_VERSION,M,22);
    y=40;doc.setTextColor(20,20,20);
    // resumen
    const box=(x,lab,val)=>{doc.setDrawColor(210);doc.roundedRect(x,y,42,18,2,2);doc.setFontSize(8);doc.setTextColor(110);doc.text(lab,x+3,y+6);doc.setFontSize(14);doc.setTextColor(20);doc.setFont('helvetica','bold');doc.text(val,x+3,y+14);doc.setFont('helvetica','normal')};
    box(M,'Vueltas',String(laps.length));box(M+45,'Mejor vuelta',st?fmt(st.best)+' s':'–');box(M+90,'Media',st?fmt(st.avg)+' s':'–');box(M+135,'Tiempo total',st?fmt(st.total)+' s':'–');
    y+=28;
    // tabla de vueltas
    doc.setFontSize(12);doc.setFont('helvetica','bold');doc.text('Vueltas',M,y);y+=6;doc.setFontSize(9);
    const cols=[M,M+30,M+65,M+100,M+130];
    const head=()=>{doc.setFont('helvetica','bold');doc.setTextColor(110);['Vuelta','Tiempo (s)','Dif. mejor','Movimiento','Tipo'].forEach((h,i)=>doc.text(h,cols[i],y));y+=2;doc.setDrawColor(200);doc.line(M,y,W-M,y);y+=5;doc.setFont('helvetica','normal')};
    head();
    if(!laps.length){doc.setTextColor(110);doc.text('Sin vueltas completas (solo la salida).',M,y);y+=6}
    for(const l of laps){if(y>280){newPage();head()}
      const best=st&&l.t-st.best<0.005;doc.setTextColor(best?0:20,best?140:20,best?80:20);if(best)doc.setFont('helvetica','bold');
      doc.text(String(l.i),cols[0],y);doc.text(fmt(l.t),cols[1],y);doc.text(best?'MEJOR':'+'+(l.t-st.best).toFixed(2),cols[2],y);doc.text(l.c.m?'–':l.c.pct+' %',cols[3],y);doc.text(l.c.m?'manual':'cámara',cols[4],y);
      doc.setFont('helvetica','normal');y+=5.5}
    // capturas
    const withCap=cx.map((c,i)=>({c,i})).filter(o=>o.c.cap);
    if(withCap.length){
      newPage();doc.setTextColor(20);doc.setFontSize(12);doc.setFont('helvetica','bold');doc.text('Capturas de cada pase (2 antes · disparo · 2 después)',M,y);y+=7;doc.setFont('helvetica','normal');
      const fw=(W-2*M-4*2.5)/5;
      for(let k=0;k<withCap.length;k++){
        btn.textContent='PDF… '+(k+1)+'/'+withCap.length;
        const {c,i}=withCap[k],cap=await capGet(c.cap);if(!cap)continue;
        const urls=await Promise.all(cap.frames.map(blobURL));
        const p=doc.getImageProperties(urls[0]),fh=fw*p.height/p.width;
        if(y+fh+10>287)newPage();
        const lab=i===0?'Salida':'Vuelta '+i+' · '+fmt((c.t-cx[i-1].t)/1000)+' s';
        doc.setFontSize(9);doc.setTextColor(20);doc.setFont('helvetica','bold');doc.text(lab,M,y);doc.setFont('helvetica','normal');doc.setTextColor(110);doc.text('movimiento '+c.pct+' %',M+60,y);y+=2.5;
        urls.forEach((u,j)=>{const x=M+j*(fw+2.5);doc.addImage(u,'JPEG',x,y,fw,fh);if(j===2){doc.setDrawColor(61,200,140);doc.setLineWidth(0.6);doc.rect(x,y,fw,fh);doc.setLineWidth(0.2)}});
        y+=fh+7}
    }
    const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(140);doc.text('fpv-lap-timer · página '+i+' de '+n,W-M,293,{align:'right'})}
    const d=info.date,pad=x=>String(x).padStart(2,'0');
    doc.save('carrera-fpv-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+'.pdf');
  }catch(e){flashMsg('No se pudo generar el PDF: '+(e.message||e))}
  btn.disabled=false;btn.textContent=old;
}
$('bPdf').onclick=()=>{if(state.crosses.length)buildPdf({pilot:$('pilot').value||'',date:new Date(Date.now()-(performance.now()-state.crosses[0].t))},state.crosses,$('bPdf'))};
async function pdfFromHist(h,btn){
  let cx=h.cx;
  if(!cx){ // sesiones guardadas antes de la v0.10: solo tiempos, capturas por orden
    const caps=h.sid?(await capBySid(h.sid)).sort((a,b)=>a.t-b.t):[];let t=0;cx=[{t:0,m:false,pct:caps[0]?caps[0].pct:0,cap:caps[0]?caps[0].id:null}];
    h.laps.forEach((l,i)=>{t+=l*1000;const c=caps[i+1];cx.push({t,m:false,pct:c?c.pct:0,cap:c?c.id:null})})}
  buildPdf({pilot:h.p,date:new Date(h.d)},cx,btn);
}
// ---------- versión ----------
$('ver').textContent='v'+APP_VERSION;$('ver2').textContent='· v'+APP_VERSION;
$('news').innerHTML=NEWS.map(([v,t])=>'<b>v'+v+'</b> · '+esc(t)).join('<br>');
const seenV=lsGet('cfg_seenVersion');if(seenV&&seenV!==APP_VERSION)state.msgUntil=performance.now()+5000,$('st').innerHTML='<b>Actualizada a v'+APP_VERSION+'</b>';lsSet('cfg_seenVersion',APP_VERSION);
// ---------- pantalla completa ----------
// Android/escritorio: Fullscreen API. Si sales de ella (o el sistema la quita), el siguiente toque vuelve a entrar.
// iPhone no permite pantalla completa en webs: se usa como app desde la pantalla de inicio (manifest).
const standalone=matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches||navigator.standalone;
const fsOk=document.fullscreenEnabled&&!standalone;
let fsWant=lsGet('cfg_fs')==='1';
if(fsOk)$('bFs').hidden=false;
else if(!standalone&&/iPhone|iPod/.test(navigator.userAgent))$('iosTip').hidden=false;
const goFs=()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{})};
$('bFs').onclick=()=>{if(document.fullscreenElement){fsWant=false;document.exitFullscreen().catch(()=>{})}else{fsWant=true;goFs()}lsSet('cfg_fs',fsWant?'1':'0')};
document.addEventListener('fullscreenchange',()=>{$('bFs').textContent=document.fullscreenElement?'✕ Salir':'⛶ Pantalla completa'});
document.addEventListener('pointerup',e=>{if(fsOk&&fsWant&&!document.fullscreenElement&&!e.target.closest('#bFs'))goFs()});
document.addEventListener('visibilitychange',async()=>{if(state.stream&&document.visibilityState==='visible'){state.lastFrameAt=performance.now();resumeVideo();try{state.wakeLock=await navigator.wakeLock?.request('screen')}catch(e){}}});
if(lsGet('roi'))$('hint').style.display='none';
if(navigator.mediaDevices&&navigator.mediaDevices.enumerateDevices)listCams();
// Si el navegador ya tiene concedido el permiso de cámara para este sitio, la cámara arranca sola al abrir la app
try{navigator.permissions&&navigator.permissions.query({name:'camera'}).then(p=>{if(p.state==='granted'&&!state.stream&&lsGet('cfg_autocam')!=='0')startCam()}).catch(()=>{})}catch(e){}
renderLaps();renderHist();armUI();
