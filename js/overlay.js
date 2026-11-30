// Dibujo sobre el vídeo: la puerta, el OSD estilo Betaflight y la geometría del vídeo en pantalla.
import { $ } from './dom.js';
import { fmt, stats, lapList } from './laps.js';
import { state, running } from './state.js';

const v = $('v'), ov = $('ov'), ctx = ov.getContext('2d'), cam = $('cam');
// Con ?debug en la dirección, el OSD muestra el coste medio de cada fase de un fotograma, en milisegundos.
const DEBUG = typeof location !== 'undefined' && /[?&]debug\b/.test(location.search);

// Ajusta el recuadro de la cámara a la proporción real del vídeo. Solo escribe si cambia, así que se puede llamar a menudo.
export function fitCam(){
  if(!(v.videoWidth&&v.videoHeight))return;
  const ar=(v.videoWidth/v.videoHeight).toFixed(4);
  if(cam.style.getPropertyValue('--ar')!==ar)cam.style.setProperty('--ar',ar);
}
export function videoRect(){const W=cam.clientWidth,H=cam.clientHeight,vw=v.videoWidth||16,vh=v.videoHeight||9;
  const s=Math.min(W/vw,H/vh);return{w:vw*s,h:vh*s,x:(W-vw*s)/2,y:(H-vh*s)/2}}
export function draw(hot){
  const dpr=Math.min(devicePixelRatio,2); // más de 2× no se nota en el OSD y cuesta mucho redibujar
  const W=Math.round(cam.clientWidth*dpr),H=Math.round(cam.clientHeight*dpr);
  if(ov.width!==W)ov.width=W;if(ov.height!==H)ov.height=H; // reasignar el tamaño en cada fotograma reserva el canvas de nuevo
  const r=videoRect(),k=dpr;ctx.clearRect(0,0,W,H);
  ctx.lineWidth=3*k;ctx.strokeStyle=hot?'#ff6f59':'#3dffa8';ctx.fillStyle=hot?'rgba(255,111,89,.18)':'rgba(61,255,168,.08)';
  const x=(r.x+state.roi.x*r.w)*k,y=(r.y+state.roi.y*r.h)*k,w=state.roi.w*r.w*k,h=state.roi.h*r.h*k;
  ctx.fillRect(x,y,w,h);ctx.strokeRect(x,y,w,h);
  ctx.font=(13*k)+'px system-ui';ctx.fillStyle='#fff';ctx.fillText('PUERTA',x+6*k,y+16*k);
  if($('osd').checked)osd(r,k);
}
function osd(r,k){
  const X=r.x*k,Y=r.y*k,W=r.w*k,H=r.h*k,u=Math.max(11*k,Math.min(W,H)/22),pad=u*0.7;
  const txt=(t,x,y,al,sz,col)=>{ctx.font='700 '+Math.round(u*(sz||1))+'px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';ctx.textAlign=al;ctx.textBaseline='top';
    ctx.lineJoin='round';ctx.lineWidth=Math.max(2,u*0.22);ctx.strokeStyle='rgba(0,0,0,.85)';ctx.strokeText(t,x,y);ctx.fillStyle=col||'#fff';ctx.fillText(t,x,y)};
  const laps=lapList(state.crosses),n=laps.length,ts=laps.map(l=>l.t),best=n?Math.min(...ts):null,bi=n?ts.indexOf(best)+1:0,last=n?ts[n-1]:null;
  const now=performance.now(),cur=running()?(now-state.crosses[state.crosses.length-1].t)/1000:0;
  // arriba izquierda: vuelta en curso
  txt('LAP '+(running()?n+1:0),X+pad,Y+pad,'left',1.3);
  txt(($('pilot').value||'').toUpperCase().slice(0,16),X+pad,Y+pad+u*1.5,'left',0.8,'#cfe');
  if(DEBUG){const p=state.prof;txt('LEE '+p.read.toFixed(1)+'  CAP '+p.cap.toFixed(1)+'  CMP '+p.diff.toFixed(1)+'  LOG '+p.logic.toFixed(1)+'  DIB '+p.draw.toFixed(1),X+pad,Y+pad+u*2.5,'left',0.7,'#ffd84d');
    txt('LEE = COPIA '+p.l1.toFixed(1)+' + PUERTA '+p.l2.toFixed(1)+' + GLOBAL '+p.l3.toFixed(1),X+pad,Y+pad+u*3.4,'left',0.7,'#ffd84d')
    txt('VID '+v.videoWidth+'x'+v.videoHeight+'  CAJA '+cam.clientWidth+'x'+cam.clientHeight+'  AR '+cam.style.getPropertyValue('--ar'),X+pad,Y+pad+u*4.3,'left',0.7,'#ffd84d');
    const vb=v.getBoundingClientRect();txt('ELEM '+Math.round(vb.width)+'x'+Math.round(vb.height)+'  r '+Math.round(r.w)+'x'+Math.round(r.h)+'+'+Math.round(r.x)+'+'+Math.round(r.y),X+pad,Y+pad+u*5.2,'left',0.7,'#ffd84d')}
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
  txt((state.fps|0)+'FPS  '+state.peak.toFixed(1)+'%  '+state.procMs.toFixed(1)+'ms',X+W-pad,by+u*1.3,'right',0.9,state.fps&&state.fps<45?'#ffb3a6':'#fff');
  ctx.textAlign='left';ctx.textBaseline='alphabetic';
}
