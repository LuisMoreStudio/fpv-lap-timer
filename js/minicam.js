// Cámara flotante: si la cámara está encendida y su sitio sale de pantalla, queda en miniatura en una esquina
// (con OSD y puerta); se arrastra con el dedo, se redimensiona con pellizco y un toque vuelve arriba.
import { $ } from './dom.js';
import { load, save } from './settings.js';
import { state, on } from './state.js';

const cam = $('cam');

export function initMinicam() {
  const camWrap=$('camWrap');let camVisible=true;
  function setMini(){const on=!!state.stream&&!camVisible;if(on===cam.classList.contains('mini'))return;
    if(on)camWrap.style.minHeight=camWrap.offsetHeight+'px';cam.classList.toggle('mini',on);if(!on)camWrap.style.minHeight='';applyW();placeMini()}
  new IntersectionObserver(es=>{camVisible=es[0].isIntersecting;setMini()},{threshold:0.25}).observe(camWrap);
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
  on('camera-lost', () => { if (cam.classList.contains('mini')) setMini(); });
  on('camera-stopped', () => { if (cam.classList.contains('mini')) setMini(); });
}
