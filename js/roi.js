// Puerta (zona de detección): se marca arrastrando sobre la imagen y se recuerda.
import { $ } from './dom.js';
import { save } from './settings.js';
import { state } from './state.js';
import { videoRect, fitCam } from './overlay.js';

const v = $('v'), cam = $('cam');

export function initRoi() {
  let drag=null;
  function rel(e){const r=videoRect();const b=cam.getBoundingClientRect();
    return{x:Math.max(0,Math.min(1,(e.clientX-b.left-r.x)/r.w)),y:Math.max(0,Math.min(1,(e.clientY-b.top-r.y)/r.h))}}
  cam.addEventListener('pointerdown',e=>{if(cam.classList.contains('mini'))return;drag=rel(e);state.dragging=true;cam.setPointerCapture(e.pointerId)});
  cam.addEventListener('pointermove',e=>{if(!drag)return;const p=rel(e);
    state.roi={x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y)}});
  cam.addEventListener('pointerup',()=>{if(!drag)return;drag=null;state.dragging=false;if(state.roi.w<.01||state.roi.h<.01)state.roi={x:.4,y:.3,w:.2,h:.4};save('roi',state.roi);state.prev=null;$('hint').style.display='none'});
  v.addEventListener('loadedmetadata',fitCam);v.addEventListener('resize',()=>{fitCam();state.prev=null;state.prevG=null});
}
