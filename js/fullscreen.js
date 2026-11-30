// Pantalla completa.
// Android/escritorio: Fullscreen API. Si sales de ella (o el sistema la quita), el siguiente toque vuelve a entrar.
// iPhone no permite pantalla completa en webs: se usa como app desde la pantalla de inicio (manifest).
import { $ } from './dom.js';
import { lsGet, lsSet } from './settings.js';

export function initFullscreen() {
  const standalone=matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches||navigator.standalone;
  const fsOk=document.fullscreenEnabled&&!standalone;
  let fsWant=lsGet('cfg_fs')==='1';
  if(fsOk)$('bFs').hidden=false;
  else if(!standalone&&/iPhone|iPod/.test(navigator.userAgent))$('iosTip').hidden=false;
  const goFs=()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{})};
  $('bFs').onclick=()=>{if(document.fullscreenElement){fsWant=false;document.exitFullscreen().catch(()=>{})}else{fsWant=true;goFs()}lsSet('cfg_fs',fsWant?'1':'0')};
  document.addEventListener('fullscreenchange',()=>{$('bFs').textContent=document.fullscreenElement?'✕ Salir':'⛶ Pantalla completa'});
  document.addEventListener('pointerup',e=>{if(fsOk&&fsWant&&!document.fullscreenElement&&!e.target.closest('#bFs'))goFs()});
}
