/* Cronómetro de vueltas FPV con cámara del móvil.
   Detección: diferencia entre fotogramas dentro de la puerta (ROI), muestreada a resolución casi nativa
   para drones pequeños. Cada pase guarda 5 fotogramas (2 antes, el del disparo, 2 después) en IndexedDB.
   Las vueltas salen de la lista de pases: quitar un pase falso fusiona las dos vueltas afectadas. */
const $=id=>document.getElementById(id);
const v=$('v'),ov=$('ov'),ctx=ov.getContext('2d'),cam=$('cam');
const work=document.createElement('canvas'),wctx=work.getContext('2d',{willReadFrequently:true});
const glob=document.createElement('canvas'),gctx=glob.getContext('2d',{willReadFrequently:true});glob.width=64;glob.height=36;
let stream=null,roi=load('roi',{x:.4,y:.3,w:.2,h:.4}),prev=null,prevG=null,armed=false;
let crosses=[],sid=null,fps=0,fCount=0,fT=0,wakeLock=null,ac=null,ignored=0,tLastCross=-1e9,peak=0,calib=null,settingsTxt='';
let hist=load('hist',[]);
// ---------- ajustes recordados ----------
['sens','minLap','pix','pilot','snd','vol','qual'].forEach(k=>{const s=lsGet('cfg_'+k);if(s!==null)$(k).value=s;$(k).addEventListener('input',()=>{lsSet('cfg_'+k,$(k).value);labels()})});
['voice','beep','bestSnd','capOn','osd'].forEach(k=>{const s=lsGet('cfg_'+k);if(s!==null)$(k).checked=s==='1';$(k).addEventListener('change',()=>lsSet('cfg_'+k,$(k).checked?'1':'0'))});
function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function lsSet(k,val){try{localStorage.setItem(k,val)}catch(e){}}
function load(k,d){try{const s=localStorage.getItem(k);return s?JSON.parse(s):d}catch(e){return d}}
function save(k,val){lsSet(k,JSON.stringify(val))}
function labels(){$('sensV').textContent=(+$('sens').value).toFixed(1)+' %';$('minLapV').textContent=$('minLap').value+' s';$('pixV').textContent=$('pix').value;$('volV').textContent=Math.round($('vol').value*100)+' %';$('mb').style.left=meterPos(+$('sens').value)+'%'}
const meterPos=p=>Math.min(100,Math.sqrt(p/20)*100); // escala raíz: más resolución en valores bajos
labels();
const fmt=s=>s>=60?Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0'):s.toFixed(2);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---------- IndexedDB para capturas ----------
let dbP=null;
function db(){if(!dbP)dbP=new Promise((res,rej)=>{const r=indexedDB.open('fpvlap',1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('caps',{keyPath:'id'});s.createIndex('sid','sid')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return dbP}
async function dbDo(mode,fn){const d=await db();return new Promise((res,rej)=>{const tx=d.transaction('caps',mode);const st=tx.objectStore('caps');const out=fn(st);tx.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);tx.onerror=()=>rej(tx.error)})}
const capPut=c=>dbDo('readwrite',s=>s.put(c)).catch(()=>{});
const capGet=id=>dbDo('readonly',s=>s.get(id)).catch(()=>null);
const capDel=id=>dbDo('readwrite',s=>s.delete(id)).catch(()=>{});
const capBySid=id=>dbDo('readonly',s=>s.index('sid').getAll(id)).catch(()=>[]);
const capClear=()=>dbDo('readwrite',s=>s.clear()).catch(()=>{});
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
async function usage(){try{const e=await navigator.storage.estimate();$('usage').textContent='· '+(e.usage/1048576).toFixed(1)+' MB usados en este navegador'}catch(e){}}
usage();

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
  const slow=setTimeout(()=>{if(!stream)$('st').innerHTML='<span style="color:var(--warn)">El navegador no responde al permiso. Revisa el icono de cámara en la barra de direcciones o los permisos de cámara del sistema.</span>'},6000);
  try{
    stream=await navigator.mediaDevices.getUserMedia(constraints());
    clearTimeout(slow);
    v.srcObject=stream;await v.play();
    // Si el navegador o el sistema corta la cámara (aviso de "cámara en uso", otra app, bloqueo de pantalla…), lo detectamos
    stream.getVideoTracks().forEach(tr=>tr.addEventListener('ended',camLostHandler));
    const s=stream.getVideoTracks()[0].getSettings();settingsTxt=(s.width||'?')+'×'+(s.height||'?')+' @'+Math.round(s.frameRate||0);
    $('bCam').textContent='Apagar cámara';$('bCam').classList.remove('pri');
    $('bArm').disabled=false;$('bMan').disabled=false;$('bCal').disabled=false;
    try{wakeLock=await navigator.wakeLock?.request('screen')}catch(e){}
    audio();prev=null;prevG=null;
    listCams();loop();
  }catch(e){clearTimeout(slow);stream=null;const m={NotAllowedError:'permiso denegado (icono de cámara en la barra de direcciones → Permitir)',NotFoundError:'no se encuentra esa cámara',NotReadableError:'la cámara la está usando otra app',OverconstrainedError:'esa cámara no admite esta calidad, prueba otra'};
    $('st').innerHTML='<span style="color:var(--warn)">Sin cámara: '+esc(m[e.name]||e.name||e)+'</span>';}
}
let camLost=false;
function camLostHandler(){if(!stream)return;const wasArmed=armed;stopCam();camLost=true;
  $('hint').style.display='';$('hint').textContent='Cámara desactivada · toca aquí para reactivarla';
  msgUntil=performance.now()+600000;$('st').innerHTML='<span style="color:var(--warn)">El navegador ha cortado la cámara'+(wasArmed?' (carrera parada; las vueltas siguen guardadas)':'')+'. Pulsa Activar cámara o toca la imagen.</span>';
  if(cam.classList.contains('mini'))setMini&&setMini()}
cam.addEventListener('click',()=>{if(!stream&&camLost){camLost=false;$('hint').textContent='Arrastra sobre la imagen para marcar la puerta';if(lsGet('roi'))$('hint').style.display='none';msgUntil=0;startCam()}});
setInterval(()=>{if(stream&&!stream.active)camLostHandler()},1000);
function stopCam(){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;v.srcObject=null;armed=false;
  $('bCam').textContent='Activar cámara';$('bCam').classList.add('pri');['bArm','bMan','bCal'].forEach(b=>$(b).disabled=true);armUI();wakeLock?.release?.();}
$('bCam').onclick=()=>{if(stream)stopCam();else{if(camLost){camLost=false;msgUntil=0;$('hint').textContent='Arrastra sobre la imagen para marcar la puerta';if(lsGet('roi'))$('hint').style.display='none'}startCam()}};
const restart=()=>{lsSet('cfg_cam',$('camSel').value);if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;startCam()}};
$('camSel').addEventListener('change',restart);$('qual').addEventListener('change',restart);

// ---------- armado / pases ----------
$('bArm').onclick=()=>{
  if(armed){armed=false}
  else{armed=true;crosses=[];ignored=0;$('ign').textContent='';tLastCross=-1e9;sid='s'+Date.now();renderLaps()}
  armUI();
};
const running=()=>armed&&crosses.length>0;
function armUI(){const b=$('bArm');b.textContent=armed?'Parar':'Armar';b.className=armed?'stop':''}
$('bMan').onclick=()=>{if(armed)cross(performance.now(),true,0)};
$('bUndo').onclick=()=>{const c=crosses.pop();if(c&&c.cap)capDel(c.cap);
  tLastCross=crosses.length?crosses[crosses.length-1].t:-1e9; // sin esto el siguiente pase real podía ignorarse por vuelta mínima
  renderLaps()};

// ---------- calibración de ruido ----------
$('bCal').onclick=()=>{calib={until:performance.now()+3000,max:0};$('bCal').textContent='Calibrando… no pases nada';$('bCal').disabled=true};

// ---------- puerta (ROI) ----------
let drag=null;
function rel(e){const r=videoRect();const b=cam.getBoundingClientRect();
  return{x:Math.max(0,Math.min(1,(e.clientX-b.left-r.x)/r.w)),y:Math.max(0,Math.min(1,(e.clientY-b.top-r.y)/r.h))}}
cam.addEventListener('pointerdown',e=>{if(cam.classList.contains('mini'))return;drag=rel(e);cam.setPointerCapture(e.pointerId)});
cam.addEventListener('pointermove',e=>{if(!drag)return;const p=rel(e);
  roi={x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y)}});
cam.addEventListener('pointerup',()=>{if(!drag)return;drag=null;if(roi.w<.01||roi.h<.01)roi={x:.4,y:.3,w:.2,h:.4};save('roi',roi);prev=null;$('hint').style.display='none'});
function fitCam(){if(v.videoWidth&&v.videoHeight)cam.style.setProperty('--ar',(v.videoWidth/v.videoHeight).toFixed(4))}
v.addEventListener('loadedmetadata',fitCam);v.addEventListener('resize',()=>{fitCam();prev=null;prevG=null});
function videoRect(){const W=cam.clientWidth,H=cam.clientHeight,vw=v.videoWidth||16,vh=v.videoHeight||9;
  const s=Math.min(W/vw,H/vh);return{w:vw*s,h:vh*s,x:(W-vw*s)/2,y:(H-vh*s)/2}}

// ---------- búfer de fotogramas para capturas ----------
const RING=3,ring=[],capW=360;let ringI=0,capBox=null,pend=null;
for(let i=0;i<RING;i++){const c=document.createElement('canvas');ring.push(c)}
function captureBox(vw,vh){ // zona de la puerta ampliada un 60 % para ver el contexto
  const cx=(roi.x+roi.w/2)*vw,cy=(roi.y+roi.h/2)*vh,w=Math.min(vw,roi.w*vw*1.6+40),h=Math.min(vh,roi.h*vh*1.6+40);
  const x=Math.max(0,Math.min(vw-w,cx-w/2)),y=Math.max(0,Math.min(vh-h,cy-h/2));
  const s=Math.min(1,capW/w);return{x,y,w,h,cw:Math.round(w*s),ch:Math.round(h*s),s}
}
function grabTo(c,b){c.width=b.cw;c.height=b.ch;c.getContext('2d').drawImage(v,b.x,b.y,b.w,b.h,0,0,b.cw,b.ch)}
function copyFrame(src,b,label){
  const c=document.createElement('canvas');c.width=b.cw;c.height=b.ch;const g=c.getContext('2d');g.drawImage(src,0,0);
  const vw=v.videoWidth,vh=v.videoHeight;g.strokeStyle='#3dffa8';g.lineWidth=1.5;
  g.strokeRect((roi.x*vw-b.x)*b.s,(roi.y*vh-b.y)*b.s,roi.w*vw*b.s,roi.h*vh*b.s);
  g.fillStyle='rgba(0,0,0,.6)';g.fillRect(0,0,30,16);g.fillStyle='#fff';g.font='11px system-ui';g.fillText(label,4,12);return c
}
const toBlob=c=>new Promise(r=>c.toBlob(r,'image/jpeg',.82));
async function finishCapture(p){
  const blobs=await Promise.all(p.frames.map(toBlob));
  await capPut({id:p.id,sid:p.sid,t:p.t,pct:p.pct,frames:blobs});
  renderLaps();usage();
}

// ---------- bucle de detección ----------
function loop(){
  if(!stream)return;
  const cb=(now,meta)=>{process(meta&&meta.captureTime?meta.captureTime:now);loop()};
  if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(cb);else requestAnimationFrame(t=>cb(t,null));
}
function process(ts){
  if(!v.videoWidth)return;
  fCount++;const pn=performance.now();if(pn-fT>1000){fps=fCount*1000/(pn-fT);fCount=0;fT=pn}
  const vw=v.videoWidth,vh=v.videoHeight;
  // ROI a resolución casi nativa (máx. 420 px de lado) para no perder drones de pocos píxeles
  const rw=roi.w*vw,rh=roi.h*vh,k=Math.min(1,420/Math.max(rw,rh));
  const sw=Math.max(8,Math.round(rw*k)),sh=Math.max(8,Math.round(rh*k));
  if(work.width!==sw||work.height!==sh){work.width=sw;work.height=sh;prev=null}
  wctx.drawImage(v,roi.x*vw,roi.y*vh,rw,rh,0,0,sw,sh);
  const a=wctx.getImageData(0,0,sw,sh).data;
  gctx.drawImage(v,0,0,vw,vh,0,0,64,36);
  const g=gctx.getImageData(0,0,64,36).data;
  // fotograma al búfer de capturas
  const b=captureBox(vw,vh);capBox=b;grabTo(ring[ringI],b);const curC=ring[ringI];ringI=(ringI+1)%RING;
  const th=+$('pix').value*3;let ch=0,gch=0;
  if(prev&&prev.length===a.length){for(let i=0;i<a.length;i+=4){if(Math.abs(a[i]-prev[i])+Math.abs(a[i+1]-prev[i+1])+Math.abs(a[i+2]-prev[i+2])>th)ch++}}
  if(prevG){for(let i=0;i<g.length;i+=4){if(Math.abs(g[i]-prevG[i])+Math.abs(g[i+1]-prevG[i+1])+Math.abs(g[i+2]-prevG[i+2])>th)gch++}}
  prev=a;prevG=g;
  const frac=ch/(a.length/4)*100,gfrac=gch/(g.length/4)*100,sens=+$('sens').value;
  peak=Math.max(frac,peak*0.92);
  $('mi').style.width=meterPos(frac)+'%';$('mu').style.width=meterPos(peak)+'%';
  // fotogramas posteriores de una captura en curso
  if(pend){pend.frames.push(copyFrame(curC,b,'+'+(pend.frames.length-2)));if(pend.frames.length>=5){finishCapture(pend);pend=null}}
  // calibración
  if(calib){calib.max=Math.max(calib.max,frac);if(pn>calib.until){const s=Math.max(0.1,Math.ceil((calib.max*1.6+0.2)*10)/10);$('sens').value=Math.min(20,s);lsSet('cfg_sens',$('sens').value);labels();
    $('bCal').textContent='Calibrar ruido';$('bCal').disabled=false;flashMsg('Ruido máx. '+calib.max.toFixed(2)+' % → sensibilidad '+(+$('sens').value).toFixed(1)+' %');calib=null}}
  else if(armed&&frac>=sens&&gfrac<40)cross(ts,false,frac,curC);
  if(running())$('cur').textContent=fmt((pn-crosses[crosses.length-1].t)/1000);
  draw(frac>=sens);
  if((!msgUntil||pn>msgUntil)&&pn-stT>100&&(stT=pn))$('st').innerHTML=(armed?(running()?'<b>En carrera</b>':'<b>Armado</b> · esperando 1ª pasada')+' · ':'Cámara lista · ')+(fps|0)+' fps · '+settingsTxt;
}
let msgUntil=0,stT=0;function flashMsg(t){msgUntil=performance.now()+4000;$('st').innerHTML='<b>'+esc(t)+'</b>'}
function cross(ts,manual,pct,curC){
  if(!manual&&ts-tLastCross<+$('minLap').value*1000){if(ts-tLastCross>300)ignored++,$('ign').textContent='· '+ignored+' disparos ignorados por vuelta mínima';return}
  tLastCross=ts;
  cam.classList.remove('flash');void cam.offsetWidth;cam.classList.add('flash');
  const c={t:ts,m:manual,pct:+pct.toFixed(2),cap:null};
  if(!manual&&$('capOn').checked&&curC&&capBox&&!pend){
    c.cap=sid+'_'+Math.round(ts);
    const frames=[];for(let i=RING-1;i>=1;i--){const src=ring[(ringI-1-i+RING*2)%RING];frames.push(copyFrame(src,capBox,'-'+i))}
    frames.push(copyFrame(curC,capBox,'0'));pend={id:c.cap,sid,t:ts,pct:c.pct,frames};
  }
  crosses.push(c);
  if(crosses.length===1){sound('start');say('Salida')}
  else{const laps=lapList(),lap=laps[laps.length-1],best=Math.min(...laps.map(l=>l.t));
    sound(laps.length>1&&lap.t===best&&$('bestSnd').checked?'best':'pass');say(lap.t.toFixed(2).replace('.',' coma '))}
  renderLaps();
}
// ---------- sonidos ----------
function audio(){try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state!=='running')ac.resume()}catch(e){}}
// Desbloqueo de audio en el primer toque: iOS/Android solo dejan sonar si se activa dentro de un gesto,
// y en iPhone el interruptor de silencio apaga Web Audio salvo que la sesión sea de "reproducción".
let unlocked=false,keepAlive=null;
function silentWav(){const n=800,b=new ArrayBuffer(44+n*2),d=new DataView(b);const w=(o,t)=>[...t].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));
  w(0,'RIFF');d.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*2,true);
  return URL.createObjectURL(new Blob([b],{type:'audio/wav'}))}
function unlockAudio(){
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(e){}
  audio();
  if(ac){try{const bf=ac.createBuffer(1,1,22050),sr=ac.createBufferSource();sr.buffer=bf;sr.connect(ac.destination);sr.start(0)}catch(e){}}
  if(!keepAlive){try{keepAlive=new Audio(silentWav());keepAlive.loop=true;keepAlive.setAttribute('playsinline','');keepAlive.volume=0.01}catch(e){}}
  if(keepAlive&&keepAlive.paused)keepAlive.play().catch(()=>{});
  if(!unlocked&&window.speechSynthesis){try{const u=new SpeechSynthesisUtterance(' ');u.volume=0;speechSynthesis.speak(u)}catch(e){}}
  unlocked=true;
}
['pointerdown','touchend','click','keydown'].forEach(ev=>document.addEventListener(ev,unlockAudio,{capture:true,passive:true}));
function tone(f,start,dur,type,vol,f2){const o=ac.createOscillator(),gn=ac.createGain(),t0=ac.currentTime+start;
  o.type=type;o.frequency.setValueAtTime(f,t0);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t0+dur);
  gn.gain.setValueAtTime(0.0001,t0);gn.gain.exponentialRampToValueAtTime(vol,t0+0.005);gn.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  o.connect(gn).connect(ac.destination);o.start(t0);o.stop(t0+dur+0.02)}
function sound(kind){
  if(!$('beep').checked)return;audio();if(!ac)return;const V=+$('vol').value,s=$('snd').value;
  if(kind==='best'){[1047,1319,1568,2093].forEach((f,i)=>tone(f,i*0.08,0.14,'triangle',V*0.8));return}
  if(kind==='start'){tone(660,0,0.15,'sine',V*0.7);tone(990,0.17,0.2,'sine',V*0.7);return}
  if(s==='click')tone(1800,0,0.05,'sine',V*0.5);
  else if(s==='beep')tone(1320,0,0.18,'sine',V*0.8);
  else if(s==='double'){tone(1400,0,0.12,'square',V*0.45);tone(1900,0.14,0.16,'square',V*0.45)}
  else if(s==='siren')tone(900,0,0.35,'sawtooth',V*0.35,2400);
}
$('bTest').onclick=()=>{unlockAudio();const b=$('beep').checked;$('beep').checked=true;sound('pass');$('beep').checked=b;
  setTimeout(()=>{if(!ac||ac.state!=='running')flashMsg('El navegador no deja sonar el audio: toca la pantalla otra vez y revisa el volumen/silencio')},300)};
function say(txt){if(!$('voice').checked||!window.speechSynthesis)return;speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(txt);u.lang='es-ES';u.rate=1.15;u.volume=Math.min(1,+$('vol').value+0.2);speechSynthesis.speak(u)}
function draw(hot){
  const W=Math.round(cam.clientWidth*devicePixelRatio),H=Math.round(cam.clientHeight*devicePixelRatio);
  if(ov.width!==W)ov.width=W;if(ov.height!==H)ov.height=H; // reasignar el tamaño en cada fotograma reserva el canvas de nuevo
  const r=videoRect(),k=devicePixelRatio;ctx.clearRect(0,0,W,H);
  ctx.lineWidth=3*k;ctx.strokeStyle=hot?'#ff6f59':'#3dffa8';ctx.fillStyle=hot?'rgba(255,111,89,.18)':'rgba(61,255,168,.08)';
  const x=(r.x+roi.x*r.w)*k,y=(r.y+roi.y*r.h)*k,w=roi.w*r.w*k,h=roi.h*r.h*k;
  ctx.fillRect(x,y,w,h);ctx.strokeRect(x,y,w,h);
  ctx.font=(13*k)+'px system-ui';ctx.fillStyle='#fff';ctx.fillText('PUERTA',x+6*k,y+16*k);
  if($('osd').checked)osd(r,k);
}
// ---------- OSD estilo Betaflight sobre la imagen ----------
function osd(r,k){
  const X=r.x*k,Y=r.y*k,W=r.w*k,H=r.h*k,u=Math.max(11*k,Math.min(W,H)/22),pad=u*0.7;
  const txt=(t,x,y,al,sz,col)=>{ctx.font='700 '+Math.round(u*(sz||1))+'px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';ctx.textAlign=al;ctx.textBaseline='top';
    ctx.lineJoin='round';ctx.lineWidth=Math.max(2,u*0.22);ctx.strokeStyle='rgba(0,0,0,.85)';ctx.strokeText(t,x,y);ctx.fillStyle=col||'#fff';ctx.fillText(t,x,y)};
  const laps=lapList(),n=laps.length,ts=laps.map(l=>l.t),best=n?Math.min(...ts):null,bi=n?ts.indexOf(best)+1:0,last=n?ts[n-1]:null;
  const now=performance.now(),cur=running()?(now-crosses[crosses.length-1].t)/1000:0;
  // arriba izquierda: vuelta en curso
  txt('LAP '+(running()?n+1:0),X+pad,Y+pad,'left',1.3);
  txt(($('pilot').value||'').toUpperCase().slice(0,16),X+pad,Y+pad+u*1.5,'left',0.8,'#cfe');
  // arriba derecha: crono de la vuelta en curso, grande; en rojo si va peor que la mejor
  txt(fmt(cur),X+W-pad,Y+pad,'right',1.9,best&&cur>best?'#ff6f59':'#3dffa8');
  // arriba centro: estado
  const st=!armed?'DISARMED':!running()?'READY':'';
  if(st&&(st!=='DISARMED'||Math.floor(now/600)%2===0))txt(st,X+W/2,Y+pad,'center',1,st==='READY'?'#ffd84d':'#fff');
  // abajo izquierda: mejor y última
  const by=Y+H-pad-u*2.6;
  txt('BEST '+(best?fmt(best)+' L'+bi:'--.--'),X+pad,by,'left',1,'#3dffa8');
  if(last!==null){const d=last-best;txt('LAST '+fmt(last)+(n>1&&d>=0.005?' +'+d.toFixed(2):n>1?' PB':''),X+pad,by+u*1.3,'left',1,d>0?'#ffb3a6':'#3dffa8')}
  else txt('LAST --.--',X+pad,by+u*1.3,'left',1);
  // abajo derecha: media, total, fps
  const s=stats(ts);
  txt('AVG '+(s?fmt(s.avg):'--.--'),X+W-pad,by,'right',0.9);
  txt((fps|0)+'FPS  '+peak.toFixed(1)+'%',X+W-pad,by+u*1.3,'right',0.9,fps&&fps<45?'#ffb3a6':'#fff');
  ctx.textAlign='left';ctx.textBaseline='alphabetic';
}
// ---------- vueltas ----------
function lapList(){const l=[];for(let i=1;i<crosses.length;i++)l.push({t:(crosses[i].t-crosses[i-1].t)/1000,c:crosses[i],i});return l}
function stats(ts){if(!ts.length)return null;const best=Math.min(...ts),tot=ts.reduce((a,b)=>a+b,0);return{best,avg:tot/ts.length,n:ts.length,total:tot}}
const thumbs=new Map();
async function thumb(id){if(!id)return'';if(thumbs.has(id))return thumbs.get(id);const c=await capGet(id);if(!c)return'';const u=URL.createObjectURL(c.frames[2]||c.frames[0]);thumbs.set(id,u);return u}
let renderSeq=0;
async function renderLaps(){
  const seq=++renderSeq,laps=lapList(),s=stats(laps.map(l=>l.t));
  $('last').textContent=laps.length?fmt(laps[laps.length-1].t):'–';
  $('best').textContent=s?fmt(s.best):'–';
  $('bUndo').disabled=!crosses.length;$('bSave').disabled=!laps.length;$('bPdf').disabled=!crosses.length;
  if(!running())$('cur').textContent='0.00';
  if(!crosses.length){$('laps').innerHTML='<div class="empty">Sin pases todavía.</div>';return}
  const rows=[];
  for(const l of laps.slice().reverse())rows.push({lab:'Vuelta '+l.i+(l.c.m?' <span class="tag">manual</span>':''),t:fmt(l.t),d:l.t-s.best<0.005?'—':'+'+(l.t-s.best).toFixed(2),pct:l.c.m?'':l.c.pct+' %',cap:l.c.cap,best:l.t===s.best&&laps.length>1});
  const c0=crosses[0];rows.push({lab:'Salida',t:'',d:'',pct:c0.m?'':c0.pct+' %',cap:c0.cap,best:false});
  const imgs=await Promise.all(rows.map(r=>thumb(r.cap)));if(seq!==renderSeq)return;
  $('laps').innerHTML='<table><thead><tr><th>Pase</th><th></th><th>Tiempo</th><th>Δ mejor</th><th>Mov.</th></tr></thead><tbody>'+
   rows.map((r,i)=>`<tr class="${r.best?'best':''}"><td>${r.lab}</td><td>${imgs[i]?`<img src="${imgs[i]}" data-cap="${esc(r.cap)}" alt="Captura">`:''}</td><td>${r.t}</td><td>${r.d}</td><td class="tag">${r.pct}</td></tr>`).join('')+
   '</tbody></table>'+(s?`<div class="empty">Media ${fmt(s.avg)} · Total ${fmt(s.total)} · ${s.n} vueltas</div>`:'');
}
$('laps').addEventListener('click',e=>{const im=e.target.closest('img[data-cap]');if(im)openView(crosses.filter(c=>c.cap).map(c=>c.cap),im.dataset.cap,true)});
// ---------- visor de capturas ----------
let vList=[],vIdx=0,vFrame=2,vLive=false,vUrls=[];
async function openView(list,id,live){vList=list;vIdx=Math.max(0,list.indexOf(id));vLive=live;vFrame=2;$('view').classList.add('on');await showView()}
async function showView(){
  vUrls.forEach(u=>URL.revokeObjectURL(u));vUrls=[];
  const id=vList[vIdx],c=id&&await capGet(id);
  if(!c){$('vInfo').textContent='Captura no disponible';$('vImg').removeAttribute('src');$('vStrip').innerHTML='';return}
  vUrls=c.frames.map(b=>URL.createObjectURL(b));
  const ci=crosses.findIndex(x=>x.cap===id);
  let lab='Pase';if(vLive&&ci>=0){lab=ci===0?'Salida':'Vuelta '+ci+' · '+fmt((crosses[ci].t-crosses[ci-1].t)/1000)+' s'}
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
  const id=vList[vIdx],ci=crosses.findIndex(x=>x.cap===id);if(ci<0)return;
  crosses.splice(ci,1);capDel(id);thumbs.delete(id);vList.splice(vIdx,1);
  if(ci===crosses.length&&crosses.length)tLastCross=crosses[crosses.length-1].t;
  renderLaps();usage();if(!vList.length)$('vClose').onclick();else{vIdx=Math.min(vIdx,vList.length-1);showView()}
};
// ---------- historial ----------
$('bSave').onclick=()=>{
  const laps=lapList();if(!laps.length)return;
  hist.unshift({d:new Date().toISOString(),p:$('pilot').value||'',sid,laps:laps.map(l=>+l.t.toFixed(3)),cx:crosses.map(c=>({t:Math.round(c.t),m:c.m,pct:c.pct,cap:c.cap}))});
  hist=hist.slice(0,200);save('hist',hist);renderHist();
  $('bSave').textContent='Guardada ✓';setTimeout(()=>$('bSave').textContent='Guardar sesión',1500);
};
function renderHist(){
  $('hist').innerHTML=!hist.length?'<div class="empty">Aún no has guardado sesiones.</div>':
   '<table><thead><tr><th>Fecha</th><th>Piloto</th><th>Vueltas</th><th>Mejor</th><th>Media</th><th></th></tr></thead><tbody>'+
   hist.map((h,i)=>{const s=stats(h.laps);const d=new Date(h.d);
    return `<tr><td>${d.toLocaleDateString('es-ES',{day:'2-digit',month:'2-digit'})} ${d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}</td><td>${esc(h.p)}</td><td>${s.n}</td><td>${fmt(s.best)}</td><td>${fmt(s.avg)}</td><td>${h.sid?`<button class="sm" data-caps="${esc(h.sid)}">Capturas</button> `:''}<button class="sm" data-pdf="${i}">PDF</button> <button class="sm" data-del="${i}">✕</button></td></tr>`}).join('')+'</tbody></table>';
}
let pendingDel=null;
$('hist').addEventListener('click',async e=>{
  const pb=e.target.closest('[data-pdf]');if(pb){const h=hist[+pb.dataset.pdf];pdfFromHist(h,pb);return}
  const cb=e.target.closest('[data-caps]');
  if(cb){const caps=(await capBySid(cb.dataset.caps)).sort((a,b)=>a.t-b.t);if(!caps.length){cb.textContent='Sin capturas';return}openView(caps.map(c=>c.id),caps[0].id,false);return}
  const b=e.target.closest('[data-del]');if(!b)return;const i=+b.dataset.del;
  if(pendingDel===i){const h=hist.splice(i,1)[0];save('hist',hist);pendingDel=null;if(h.sid)(await capBySid(h.sid)).forEach(c=>capDel(c.id));renderHist();usage()}
  else{pendingDel=i;b.textContent='¿Borrar sesión y capturas?';setTimeout(()=>{if(pendingDel===i){pendingDel=null;renderHist()}},3000)}});
let clearArm=false;
$('bClear').onclick=async()=>{
  if(!clearArm){clearArm=true;$('bClear').textContent='Pulsa otra vez para borrar todas las capturas';$('bClear').classList.add('stop');setTimeout(()=>{clearArm=false;$('bClear').textContent='Vaciar todas las capturas';$('bClear').classList.remove('stop')},3000);return}
  clearArm=false;await capClear();thumbs.clear();crosses.forEach(c=>c.cap=null);$('bClear').textContent='Vaciar todas las capturas';$('bClear').classList.remove('stop');renderLaps();usage();
};
$('bCsv').onclick=()=>{
  const rows=[['fecha','piloto','vuelta','tiempo_s']];
  hist.forEach(h=>h.laps.forEach((t,i)=>rows.push([h.d,h.p,i+1,t])));
  lapList().forEach(l=>rows.push(['(sin guardar)',$('pilot').value||'',l.i,l.t.toFixed(3)]));
  const csv=rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='vueltas-fpv.csv';a.click();
};
// ---------- cámara flotante al hacer scroll ----------
// Si la cámara está encendida y su sitio sale de pantalla, se queda en miniatura en una esquina (con OSD y puerta).
const camWrap=$('camWrap');let camVisible=true;
function setMini(){const on=!!stream&&!camVisible;if(on===cam.classList.contains('mini'))return;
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
    const laps=[];for(let i=1;i<cx.length;i++)laps.push({i,t:(cx[i].t-cx[i-1].t)/1000,c:cx[i]});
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
$('bPdf').onclick=()=>{if(crosses.length)buildPdf({pilot:$('pilot').value||'',date:new Date(Date.now()-(performance.now()-crosses[0].t))},crosses,$('bPdf'))};
async function pdfFromHist(h,btn){
  let cx=h.cx;
  if(!cx){ // sesiones guardadas antes de la v0.10: solo tiempos, capturas por orden
    const caps=h.sid?(await capBySid(h.sid)).sort((a,b)=>a.t-b.t):[];let t=0;cx=[{t:0,m:false,pct:caps[0]?caps[0].pct:0,cap:caps[0]?caps[0].id:null}];
    h.laps.forEach((l,i)=>{t+=l*1000;const c=caps[i+1];cx.push({t,m:false,pct:c?c.pct:0,cap:c?c.id:null})})}
  buildPdf({pilot:h.p,date:new Date(h.d)},cx,btn);
}
// ---------- versión ----------
// Regla: cada cambio publicado sube la versión aquí y en CHANGELOG.md, con su etiqueta vX.Y.Z en Git.
const APP_VERSION='0.10.1';
const NEWS=[
 ['0.10.1','Arreglos: deshacer ya no hace que se ignore el siguiente pase, se borra el aviso de disparos ignorados al armar, y menos trabajo por fotograma.'],
 ['0.10.0','Informe PDF de la carrera con tiempos y capturas de cada pase (sesión actual e historial).'],
 ['0.9.0','Versionado de la app y esta sección de novedades.'],
 ['0.8.0','Pellizco para cambiar el tamaño de la cámara flotante; la cámara arranca sola si el permiso ya está concedido.'],
 ['0.7.0','Cámara flotante arrastrable con el dedo.'],
 ['0.6.1','Reactivar la cámara si el navegador la corta, sin perder las vueltas.'],
 ['0.6.0','Cámara flotante en miniatura al hacer scroll.'],
 ['0.5.0','Estadísticas de visitas (Vercel Analytics).'],
 ['0.4.2','Arreglo del sonido en móvil.'],
 ['0.4.1','Ajustes del OSD.'],
 ['0.4.0','OSD estilo Betaflight sobre la cámara.'],
 ['0.3.0','Capturas de cada pase, detección fina, selector de cámara, sonidos y pantalla completa.'],
 ['0.2.0','Visor más grande con la proporción real del vídeo.'],
 ['0.1.1','Avisos claros del permiso de cámara.'],
 ['0.1.0','Primera versión.']];
$('ver').textContent='v'+APP_VERSION;$('ver2').textContent='· v'+APP_VERSION;
$('news').innerHTML=NEWS.map(([v,t])=>'<b>v'+v+'</b> · '+esc(t)).join('<br>');
const seenV=lsGet('cfg_seenVersion');if(seenV&&seenV!==APP_VERSION)msgUntil=performance.now()+5000,$('st').innerHTML='<b>Actualizada a v'+APP_VERSION+'</b>';lsSet('cfg_seenVersion',APP_VERSION);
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
document.addEventListener('visibilitychange',async()=>{if(stream&&document.visibilityState==='visible'){try{wakeLock=await navigator.wakeLock?.request('screen')}catch(e){}}});
if(lsGet('roi'))$('hint').style.display='none';
if(navigator.mediaDevices&&navigator.mediaDevices.enumerateDevices)listCams();
// Si el navegador ya tiene concedido el permiso de cámara para este sitio, la cámara arranca sola al abrir la app
try{navigator.permissions&&navigator.permissions.query({name:'camera'}).then(p=>{if(p.state==='granted'&&!stream&&lsGet('cfg_autocam')!=='0')startCam()}).catch(()=>{})}catch(e){}
renderLaps();renderHist();armUI();
