// Sonidos (Web Audio) y voz. En móvil el audio solo suena si se activa dentro de un gesto del usuario.
import { $ } from './dom.js';

export function audio(){try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state!=='running')ac.resume()}catch(e){}}
// Desbloqueo de audio en el primer toque: iOS/Android solo dejan sonar si se activa dentro de un gesto,
// y en iPhone el interruptor de silencio apaga Web Audio salvo que la sesión sea de "reproducción".
let ac = null, unlocked = false, keepAlive = null;
function silentWav(){const n=800,b=new ArrayBuffer(44+n*2),d=new DataView(b);const w=(o,t)=>[...t].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));
  w(0,'RIFF');d.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*2,true);
  return URL.createObjectURL(new Blob([b],{type:'audio/wav'}))}
export function unlockAudio(){
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(e){}
  audio();
  if(ac){try{const bf=ac.createBuffer(1,1,22050),sr=ac.createBufferSource();sr.buffer=bf;sr.connect(ac.destination);sr.start(0)}catch(e){}}
  if(!keepAlive){try{keepAlive=new Audio(silentWav());keepAlive.loop=true;keepAlive.setAttribute('playsinline','');keepAlive.volume=0.01}catch(e){}}
  if(keepAlive&&keepAlive.paused)keepAlive.play().catch(()=>{});
  if(!unlocked&&window.speechSynthesis){try{const u=new SpeechSynthesisUtterance(' ');u.volume=0;speechSynthesis.speak(u)}catch(e){}}
  unlocked=true;
}
function tone(f,start,dur,type,vol,f2){const o=ac.createOscillator(),gn=ac.createGain(),t0=ac.currentTime+start;
  o.type=type;o.frequency.setValueAtTime(f,t0);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t0+dur);
  gn.gain.setValueAtTime(0.0001,t0);gn.gain.exponentialRampToValueAtTime(vol,t0+0.005);gn.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  o.connect(gn).connect(ac.destination);o.start(t0);o.stop(t0+dur+0.02)}
export function sound(kind){
  if(!$('beep').checked)return;audio();if(!ac)return;const V=+$('vol').value,s=$('snd').value;
  if(kind==='best'){[1047,1319,1568,2093].forEach((f,i)=>tone(f,i*0.08,0.14,'triangle',V*0.8));return}
  if(kind==='start'){tone(660,0,0.15,'sine',V*0.7);tone(990,0.17,0.2,'sine',V*0.7);return}
  if(s==='click')tone(1800,0,0.05,'sine',V*0.5);
  else if(s==='beep')tone(1320,0,0.18,'sine',V*0.8);
  else if(s==='double'){tone(1400,0,0.12,'square',V*0.45);tone(1900,0.14,0.16,'square',V*0.45)}
  else if(s==='siren')tone(900,0,0.35,'sawtooth',V*0.35,2400);
}
export function say(txt){if(!$('voice').checked||!window.speechSynthesis)return;speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(txt);u.lang='es-ES';u.rate=1.15;u.volume=Math.min(1,+$('vol').value+0.2);speechSynthesis.speak(u)}

// Registra el desbloqueo en el primer toque y el botón «Probar». notify(texto) muestra un aviso en pantalla.
export function initAudio(notify) {
  ['pointerdown','touchend','click','keydown'].forEach(ev=>document.addEventListener(ev,unlockAudio,{capture:true,passive:true}));
  $('bTest').onclick=()=>{unlockAudio();const b=$('beep').checked;$('beep').checked=true;sound('pass');$('beep').checked=b;
    setTimeout(()=>{if(!ac||ac.state!=='running')notify('El navegador no deja sonar el audio: toca la pantalla otra vez y revisa el volumen/silencio')},300)};
}
