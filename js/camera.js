// Cámara: abrir, cortar, reactivar y vigilar que la imagen no se congele.
// No depende de la interfaz ni del bucle de detección: avisa con eventos de estado
// ('camera-started', 'camera-stopped', 'camera-lost', 'camera-resume') y quien le interesa los escucha.
import { $, esc, video as v, freshVideo, onVideoReplaced } from './dom.js';
import { lsGet, lsSet } from './settings.js';
import { state, emit } from './state.js';
import { audio, unlockAudio } from './audio.js';
import { flashMsg } from './status.js';

const cam = $('cam');

async function listCams(){
  try{const ds=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    const cur=lsGet('cfg_cam')||'';
    $('camSel').innerHTML='<option value="">Trasera (por defecto)</option>'+ds.map((d,i)=>`<option value="${esc(d.deviceId)}">${esc(d.label||('Cámara '+(i+1)))}</option>`).join('');
    $('camSel').value=ds.some(d=>d.deviceId===cur)?cur:'';
  }catch(e){}
}
function constraints(){
  const q=$('qual').value,id=$('camSel').value;
  const video={width:{ideal:q==='540'?960:q==='720'?1280:1920},height:{ideal:q==='540'?540:q==='720'?720:1080},frameRate:{ideal:q==='1080s'?30:60}};
  if(id)video.deviceId={exact:id};else video.facingMode={ideal:'environment'};
  return{audio:false,video};
}
// Un solo arranque a la vez: el arranque automático por permiso más un toque en «Activar cámara»,
// o dos toques rápidos, abrían dos flujos y uno se quedaba encendido sin usar (cámara ocupada y batería).
let starting=false;
async function startCam(){
  unlockAudio();
  if(starting)return;
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$('st').innerHTML='<span style="color:var(--warn)">Este navegador no da acceso a la cámara. Ábrela en Chrome o Safari.</span>';return}
  starting=true;
  $('st').textContent='Pidiendo permiso de cámara…';
  const slow=setTimeout(()=>{if(!state.stream)$('st').innerHTML='<span style="color:var(--warn)">El navegador no responde al permiso. Revisa el icono de cámara en la barra de direcciones o los permisos de cámara del sistema.</span>'},6000);
  try{
    const stream=await navigator.mediaDevices.getUserMedia(constraints());
    clearTimeout(slow);
    if(state.stream){stream.getTracks().forEach(t=>t.stop());return} // ya hay una cámara abierta: el flujo nuevo sobra
    state.stream=stream;
    // Safari dibuja mal el vídeo si se cambia el flujo en un elemento ya usado (ver freshVideo en dom.js).
    if(v.srcObject||v.readyState>0)freshVideo(); // elemento nuevo si ya se usó (ver dom.js); v apunta ya al nuevo
    v.srcObject=state.stream;await v.play();
    // Si el navegador o el sistema corta la cámara (aviso de "cámara en uso", otra app, bloqueo de pantalla…), lo detectamos
    state.stream.getVideoTracks().forEach(tr=>{tr.addEventListener('ended',camLostHandler);tr.addEventListener('unmute',resumeVideo)});
    const s=state.stream.getVideoTracks()[0].getSettings();state.settingsTxt=(s.width||'?')+'×'+(s.height||'?')+' @'+Math.round(s.frameRate||0);
    // la proporción del recuadro sale ya de los datos de la cámara, sin esperar a que el elemento de vídeo la anuncie
    if(s.width&&s.height)cam.style.setProperty('--ar',(s.width/s.height).toFixed(4));
    $('bCam').textContent='Apagar cámara';$('bCam').classList.remove('pri');
    $('bArm').disabled=false;$('bMan').disabled=false;$('bCal').disabled=false;$('bRoi').disabled=false;$('camNote').hidden=true;
    try{state.wakeLock=await navigator.wakeLock?.request('screen')}catch(e){}
    audio();state.prev=null;state.prevG=null;
    state.lastFrameAt=performance.now();state.stallStage=0;listCams();emit('camera-started');
  }catch(e){clearTimeout(slow);state.stream=null;const m={NotAllowedError:'permiso denegado (icono de cámara en la barra de direcciones → Permitir)',NotFoundError:'no se encuentra esa cámara',NotReadableError:'la cámara la está usando otra app',OverconstrainedError:'esa cámara no admite esta calidad, prueba otra'};
    $('st').innerHTML='<span style="color:var(--warn)">Sin cámara: '+esc(m[e.name]||e.name||e)+'</span>';}
  finally{starting=false}
}
function camLostHandler(){if(!state.stream)return;const wasArmed=state.armed;stopCam();state.camLost=true;
  $('hint').style.display='';$('hint').textContent='Cámara desactivada · toca aquí para reactivarla';
  state.msgUntil=performance.now()+600000;$('st').innerHTML='<span style="color:var(--warn)">El navegador ha cortado la cámara'+(wasArmed?' (carrera parada; las vueltas siguen guardadas)':'')+'. Pulsa Activar cámara o toca la imagen.</span>';
  emit('camera-lost')}
function resumeVideo(){v.play().catch(()=>{});emit('camera-resume')}
function stopCam(){if(state.stream)state.stream.getTracks().forEach(t=>t.stop());state.stream=null;v.srcObject=null;state.armed=false;
  state.calib=null; // una calibración a medias se cancela (el botón lo restaura la interfaz al oír 'camera-stopped')
  $('bCam').textContent='Activar cámara';$('bCam').classList.add('pri');['bArm','bMan','bCal','bRoi'].forEach(b=>$(b).disabled=true);$('camNote').hidden=false;emit('camera-stopped');state.wakeLock?.release?.();}
const restart=()=>{lsSet('cfg_cam',$('camSel').value);if(state.stream){state.stream.getTracks().forEach(t=>t.stop());state.stream=null;startCam()}};

// Pone la cámara en espera para ahorrar batería (la pide standby.js). Un toque sobre la imagen la reactiva.
export function standbyCam() {
  if (!state.stream) return;
  stopCam();
  state.camLost = true; // reutiliza el camino de reactivación con un toque
  $('hint').style.display = '';
  $('hint').textContent = 'Cámara en espera para ahorrar batería · toca aquí para reactivarla';
  state.msgUntil = performance.now() + 600000;
  $('st').innerHTML = '<b>Cámara en espera</b> para ahorrar batería. Toca la imagen o pulsa Activar cámara.';
}

// Enlaza los controles de cámara y los vigilantes, y arranca sola si el permiso ya estaba concedido.
export function initCamera() {
  cam.addEventListener('click',()=>{if(!state.stream&&state.camLost){state.camLost=false;$('hint').textContent='Pulsa «Marcar puerta» y arrastra sobre la imagen';if(lsGet('roi'))$('hint').style.display='none';state.msgUntil=0;startCam()}});
  // Vigilante de imagen congelada. Si no llegan fotogramas nuevos: 2 s → reintenta reproducir y rearma el bucle;
  // 5 s → reinicia la cámara sin parar la carrera (los pases siguen guardados). Más de 3 reinicios en un minuto → se da por perdida.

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
  $('bCam').onclick=()=>{if(state.stream)stopCam();else{if(state.camLost){state.camLost=false;state.msgUntil=0;$('hint').textContent='Pulsa «Marcar puerta» y arrastra sobre la imagen';if(lsGet('roi'))$('hint').style.display='none'}startCam()}};
  $('camSel').addEventListener('change',restart);$('qual').addEventListener('change',restart);
  const onPause=()=>{if(state.stream&&document.visibilityState==='visible')resumeVideo()};
  v.addEventListener('pause',onPause);
  onVideoReplaced(el=>el.addEventListener('pause',onPause));
  document.addEventListener('visibilitychange',async()=>{if(state.stream&&document.visibilityState==='visible'){state.lastFrameAt=performance.now();resumeVideo();try{state.wakeLock=await navigator.wakeLock?.request('screen')}catch(e){}}});
  if(navigator.mediaDevices&&navigator.mediaDevices.enumerateDevices)listCams();
  // Si el navegador ya tiene concedido el permiso de cámara para este sitio, la cámara arranca sola al abrir la app
  try{navigator.permissions&&navigator.permissions.query({name:'camera'}).then(p=>{if(p.state==='granted'&&!state.stream&&lsGet('cfg_autocam')!=='0')startCam()}).catch(()=>{})}catch(e){}
}
