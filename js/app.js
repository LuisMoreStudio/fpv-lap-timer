/* Cronómetro de vueltas FPV con cámara del móvil.
   Detección: diferencia entre fotogramas dentro de la puerta (ROI), muestreada a resolución casi nativa
   para drones pequeños. Cada pase guarda 5 fotogramas (2 antes, el del disparo, 2 después) en IndexedDB.
   Las vueltas salen de la lista de pases: quitar un pase falso fusiona las dos vueltas afectadas. */
import { fmt, lapList } from './laps.js';
import { $, esc } from './dom.js';
import { lsGet, lsSet, labels, meterPos, initSettings } from './settings.js';
import { usage, initStore } from './store.js';
import { sound, say, initAudio } from './audio.js';
import { APP_VERSION, NEWS } from './version.js';
import { state, running, on } from './state.js';
import { flashMsg } from './status.js';
import { initCamera, standbyCam } from './camera.js';
import { initStandby } from './standby.js';
import { initDetector } from './detector.js';
import { draw, fitCam } from './overlay.js';
import { initPdf } from './pdf.js';
import { initFullscreen } from './fullscreen.js';
import { armUI, renderLaps } from './ui-laps.js';
import { renderHist } from './ui-history.js';
import { initMinicam } from './minicam.js';
import { initRoi } from './roi.js';

const cam=$('cam');



initSettings();

initStore();


initRoi();
initMinicam();
initAudio(flashMsg);
initPdf(flashMsg);
initFullscreen();
// ---------- versión ----------
$('ver').textContent='v'+APP_VERSION;$('ver2').textContent='· v'+APP_VERSION;
$('news').innerHTML=NEWS.map(([v,t])=>'<b>v'+v+'</b> · '+esc(t)).join('<br>');
const seenV=lsGet('cfg_seenVersion');if(seenV&&seenV!==APP_VERSION)state.msgUntil=performance.now()+5000,$('st').innerHTML='<b>Actualizada a v'+APP_VERSION+'</b>';lsSet('cfg_seenVersion',APP_VERSION);
if(lsGet('roi'))$('hint').style.display='none';
// La cámara avisa con eventos; aquí se enlazan con la interfaz y el bucle de detección.
on('camera-started',armUI);
on('camera-stopped',armUI);
// Si se apaga la cámara a mitad de calibración, la calibración se cancela: el botón vuelve a su texto.
on('camera-stopped',()=>{$('bCal').textContent='Calibrar ruido'});
// El núcleo de detección avisa con eventos; aquí se enlazan con la interfaz, el sonido y la voz.
initDetector();
on('cross',()=>{
  cam.classList.remove('flash');void cam.offsetWidth;cam.classList.add('flash');
  if(state.crosses.length===1){sound('start');say('Salida')}
  else{const laps=lapList(state.crosses),lap=laps[laps.length-1],best=Math.min(...laps.map(l=>l.t));
    sound(laps.length>1&&lap.t===best&&$('bestSnd').checked?'best':'pass');say(lap.t.toFixed(2).replace('.',' coma '))}
  renderLaps();
});
on('cross-ignored',()=>{$('ign').textContent='· '+state.ignored+' disparos ignorados por vuelta mínima'});
on('calib-done',({max,sens})=>{
  $('sens').value=sens;lsSet('cfg_sens',$('sens').value);labels();
  $('bCal').textContent='Calibrar ruido';$('bCal').disabled=false;
  flashMsg('Ruido máx. '+max.toFixed(2)+' % → sensibilidad '+(+$('sens').value).toFixed(1)+' %');
});
on('capture-saved',()=>{renderLaps();usage()});
on('frame',({frac,sens,pn})=>{
  const uiTick=pn-state.uiT>=50; // medidor y crono: 20 veces por segundo bastan
  if(uiTick){state.uiT=pn;$('mi').style.width=meterPos(frac)+'%';$('mu').style.width=meterPos(state.peak)+'%';fitCam()} // fitCam: el recuadro sigue al vídeo aunque Safari no avise del cambio de tamaño
  if(uiTick&&running())$('cur').textContent=fmt((pn-state.crosses[state.crosses.length-1].t)/1000);
  if(pn-state.drawT>=33){state.drawT=pn;draw(frac>=sens)} // el OSD se redibuja como mucho 30 veces por segundo
  if((!state.msgUntil||pn>state.msgUntil)&&pn-state.stT>100&&(state.stT=pn))$('st').innerHTML=(state.armed?(running()?'<b>En carrera</b>':'<b>Armado</b> · esperando 1ª pasada')+' · ':'Cámara lista · ')+(state.fps|0)+' fps · '+state.settingsTxt;
});
initCamera();
initStandby(standbyCam);
renderLaps();renderHist();armUI();
