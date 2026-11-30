// Sonidos (Web Audio) y voz. En móvil el audio solo suena si se activa dentro de un gesto del usuario.
import { $, esc } from './dom.js';
import { lsGet, lsSet } from './settings.js';
import { state } from './state.js';

export function audio(){try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state!=='running')ac.resume()}catch(e){}}
// Desbloqueo de audio en el primer toque: iOS/Android solo dejan sonar si se activa dentro de un gesto,
// y en iPhone el interruptor de silencio apaga Web Audio salvo que la sesión sea de "reproducción".
let ac = null, unlocked = false, keepAlive = null;
function silentWav(){const n=800,b=new ArrayBuffer(44+n*2),d=new DataView(b);const w=(o,t)=>[...t].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));
  w(0,'RIFF');d.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*2,true);
  return URL.createObjectURL(new Blob([b],{type:'audio/wav'}))}
// Interruptor de experimento: con ?sinaudio en la dirección no se activa ninguno de los trucos de audio de iPhone
// (sesión «playback», pista silenciosa en bucle, sonido silencioso). Sirve para comprobar si cortan o atenúan la voz.
const NO_HACKS=typeof location!=='undefined'&&/[?&]sinaudio\b/.test(location.search);
export function unlockAudio(){
  if(NO_HACKS)return;
  if(unlocked){ // ya desbloqueado: solo se reanuda lo que el sistema haya suspendido, sin volver a tocar la sesión de audio en cada toque
    if(ac&&ac.state!=='running')ac.resume().catch(()=>{});
    if(keepAlive&&keepAlive.paused)keepAlive.play().catch(()=>{});
    return;
  }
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
// Voces en español del dispositivo.
const esVoices = () => speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith('es'));

// Voz a usar: la elegida en el desplegable «Voz»; si es «Automática», es-ES primero, si no cualquier es-*, y si no la del sistema.
function chosenVoice() {
  const all = speechSynthesis.getVoices();
  const name = $('voiceName') ? $('voiceName').value : '';
  return (name && all.find(v => v.name === name))
    || all.find(v => v.lang === 'es-ES')
    || all.find(v => v.lang.toLowerCase().startsWith('es'))
    || null;
}

// Rellena el desplegable «Voz» con las voces en español disponibles y recupera la elegida.
function fillVoices() {
  const sel = $('voiceName');
  if (!sel || !window.speechSynthesis) return;
  const list = esVoices();
  const saved = lsGet('cfg_voiceName') || '';
  sel.innerHTML = '<option value="">Automática</option>' + list.map(v => '<option value="' + esc(v.name) + '">' + esc(v.name) + ' (' + esc(v.lang) + ')</option>').join('');
  sel.value = list.some(v => v.name === saved) ? saved : '';
}

// Una frase real tarda como mínimo unos milisegundos por letra. Si Safari la da por terminada mucho antes,
// no ha producido sonido: el móvil está en silencio (interruptor lateral), sin volumen o sin voz descargada.
const MIN_MS_BASE = 100;
const MIN_MS_PER_CHAR = 20;

// Muestra u oculta el aviso fijo de «la voz no suena» y actualiza la línea de «Probar voz».
// why: el motivo concreto (error del navegador, o cuánto duró la voz frente a lo esperado), para poder diagnosticar.
function reportVoice(works, why = '') {
  $('audioWarn').hidden = works;
  $('audioWhy').textContent = works || !why ? '' : ' (' + why + ')';
  $('voiceInfo').textContent = works
    ? 'La voz suena correctamente.'
    : 'La voz no suena' + (why ? ' (' + why + ')' : '') + '. Revisa el modo silencio, el volumen y que haya una voz en español.';
}

// Vigila una frase: si termina demasiado rápido, avisa. Los cortes que hacemos nosotros (cancel) no cuentan.
// Además apunta con su tiempo todo lo que Safari notifica (inicio, palabras, pausas, errores, fin) en u.log,
// que enseña «Probar voz» para diagnosticar. Que no llegue el evento de fin NO es un fallo: Safari a veces no lo envía.
function watchVoice(u, text) {
  const t0 = performance.now();
  const at = () => Math.round(performance.now() - t0) + ' ms';
  let startedAt = 0, words = 0, lastWord = '';
  u.log = [];
  u.addEventListener('start', () => { startedAt = performance.now(); u.log.push('inicio ' + at()); });
  u.addEventListener('boundary', () => { words++; lastWord = at(); });
  u.addEventListener('pause', () => u.log.push('pausa ' + at()));
  u.addEventListener('resume', () => u.log.push('reanudada ' + at()));
  u.addEventListener('end', () => {
    u.log.push(words + ' palabras (última a ' + (lastWord || '–') + ')', 'fin ' + at());
    if (!startedAt) return;
    const ms = performance.now() - startedAt;
    const min = MIN_MS_BASE + MIN_MS_PER_CHAR * text.length;
    if (ms >= min) reportVoice(true);
    else reportVoice(false, 'la voz terminó en ' + Math.round(ms) + ' ms y debería tardar más de ' + min + ' ms');
  });
  u.addEventListener('error', e => {
    u.log.push('error ' + e.error + ' ' + at());
    if (e.error === 'canceled' || e.error === 'interrupted') return;
    reportVoice(false, 'error del navegador: ' + e.error);
  });
}

// Velocidad máxima de la voz: en iPhone, cuanto más rápida, más se recorta el final de la frase.
export const MAX_VOICE_RATE = 1.3;

// Velocidad elegida en el deslizador «Velocidad de la voz», recortada al máximo (un valor guardado antiguo puede ser mayor).
function voiceRate() {
  return Math.min(MAX_VOICE_RATE, +$('voiceRate').value || 1);
}

// Texto que se envía al motor de voz: el original con una cola de pausa al final.
// iOS recorta con un fundido el final de la frase, sobre todo a velocidad alta; así se come la pausa y no la última sílaba.
export function speakText(text) {
  return text + ', .';
}

// Canta un texto. Devuelve la frase o null si no se puede hablar.
// Safari y Chrome pierden la frase si speak() va pegado a cancel(), y el motor puede quedarse en pausa:
// por eso solo se cancela si hay algo hablando, se reanuda y se espera un instante tras cancelar.
export function say(txt) {
  if (!$('voice').checked || !window.speechSynthesis) return null;
  const synth = speechSynthesis;
  const mustCancel = synth.speaking || synth.pending;
  if (mustCancel) synth.cancel();
  synth.resume();
  const u = new SpeechSynthesisUtterance(speakText(txt)); // con cola de pausa; la duración esperada se calcula con el texto original
  u.lang = 'es-ES';
  const voice = chosenVoice();
  if (voice) u.voice = voice;
  u.rate = voiceRate(); // velocidad elegida en el deslizador «Velocidad de la voz» (antes fija en 1.15), como mucho 1.3×
  u.volume = Math.min(1, +$('vol').value + 0.2);
  watchVoice(u, txt);
  if (mustCancel) setTimeout(() => synth.speak(u), 60);
  else synth.speak(u);
  return u;
}

// Registra el desbloqueo en el primer toque y el botón «Probar». notify(texto) muestra un aviso en pantalla.
export function initAudio(notify) {
  if (window.speechSynthesis) {
    fillVoices();
    if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', fillVoices);
    if ($('voiceName')) $('voiceName').addEventListener('change', () => lsSet('cfg_voiceName', $('voiceName').value));
  }
  ['pointerdown','touchend','click','keydown'].forEach(ev=>document.addEventListener(ev,unlockAudio,{capture:true,passive:true}));
  $('bTest').onclick=()=>{unlockAudio();const b=$('beep').checked;$('beep').checked=true;sound('pass');$('beep').checked=b;
    setTimeout(()=>{if(!ac||ac.state!=='running')notify('El navegador no deja sonar el audio: toca la pantalla otra vez y revisa el volumen/silencio')},300)};
  $('bVoiceTest').onclick = () => {
    unlockAudio();
    if (!window.speechSynthesis) {
      $('voiceInfo').textContent = 'Este navegador no tiene voz de síntesis.';
      return;
    }
    $('voiceInfo').textContent = 'Probando…';
    const wasOn = $('voice').checked;
    $('voice').checked = true;
    const u = say('Prueba de voz. Siete coma cuarenta y dos');
    $('voice').checked = wasOn;
    // Pasados unos segundos se enseña lo que ha notificado Safari. Si no llegó el fin no se da por fallo (puede haberse oído bien).
    setTimeout(() => {
      const voz = u.voice ? u.voice.name + ' (' + u.voice.lang + ')' : 'la del sistema';
      const sesion = typeof navigator !== 'undefined' && navigator.audioSession ? navigator.audioSession.type : 'no disponible';
      const camara = state.stream ? 'encendida' : 'apagada';
      const fin = u.log.some(e => e.startsWith('fin'));
      if (!fin) { try { speechSynthesis.cancel(); } catch (e) { /* ya no hay nada que cortar */ } }
      const detalle = 'Voz: ' + voz + ' · velocidad ' + voiceRate() + '× · cámara ' + camara + ' · sesión de audio: ' + sesion
        + (NO_HACKS ? ' · modo sinaudio' : '') + ' · eventos: ' + (u.log.join(', ') || 'ninguno');
      $('voiceInfo').textContent = (fin ? '' : 'No llegó el aviso de fin (no es necesariamente un fallo: ¿se oyó entera?). ') + detalle;
    }, 4500);
  };
}
