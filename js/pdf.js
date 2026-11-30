// Informe PDF de la carrera: se genera en el propio móvil con jsPDF (cargada bajo demanda desde el CDN).
import { $ } from './dom.js';
import { fmt, stats, lapList } from './laps.js';
import { capGet, capBySid } from './store.js';
import { APP_VERSION } from './version.js';
import { state } from './state.js';

let notify = () => {};

let pdfLib=null;
function loadPdfLib(){if(window.jspdf)return Promise.resolve();if(!pdfLib)pdfLib=new Promise((res,rej)=>{const sc=document.createElement('script');sc.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';sc.onload=res;sc.onerror=()=>{pdfLib=null;rej(new Error('sin conexión'))};document.head.appendChild(sc)});return pdfLib}
const blobURL=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
export async function buildPdf(info,cx,btn){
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
  }catch(e){notify('No se pudo generar el PDF: '+(e.message||e))}
  btn.disabled=false;btn.textContent=old;
}
export async function pdfFromHist(h,btn){
  let cx=h.cx;
  if(!cx){ // sesiones guardadas antes de la v0.10: solo tiempos, capturas por orden
    const caps=h.sid?(await capBySid(h.sid)).sort((a,b)=>a.t-b.t):[];let t=0;cx=[{t:0,m:false,pct:caps[0]?caps[0].pct:0,cap:caps[0]?caps[0].id:null}];
    h.laps.forEach((l,i)=>{t+=l*1000;const c=caps[i+1];cx.push({t,m:false,pct:c?c.pct:0,cap:c?c.id:null})})}
  buildPdf({pilot:h.p,date:new Date(h.d)},cx,btn);
}

// Enlaza el botón «Descargar PDF». notify(texto) muestra un aviso en pantalla.
export function initPdf(notifyFn) {
  notify = notifyFn;
  $('bPdf').onclick=()=>{if(state.crosses.length)buildPdf({pilot:$('pilot').value||'',date:new Date(Date.now()-(performance.now()-state.crosses[0].t))},state.crosses,$('bPdf'))};
}
