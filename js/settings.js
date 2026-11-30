// Ajustes y datos pequeños en localStorage. Todas las lecturas y escrituras son a prueba de fallos.
import { $ } from './dom.js';

export function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
export function lsSet(k,val){try{localStorage.setItem(k,val)}catch(e){}}
export function load(k,d){try{const s=localStorage.getItem(k);return s?JSON.parse(s):d}catch(e){return d}}
export function save(k,val){lsSet(k,JSON.stringify(val))}
export function labels(){$('sensV').textContent=(+$('sens').value).toFixed(1)+' %';$('minLapV').textContent=$('minLap').value+' s';$('pixV').textContent=$('pix').value;$('voiceRateV').textContent=(+$('voiceRate').value).toFixed(2)+'×';$('volV').textContent=Math.round($('vol').value*100)+' %';$('mb').style.left=meterPos(+$('sens').value)+'%'}
export const meterPos=p=>Math.min(100,Math.sqrt(p/20)*100); // escala raíz: más resolución en valores bajos

// Valor actual de un control de ajustes: booleano si es una casilla, texto en los demás casos.
export function setting(name) {
  const el = $(name);
  return el.type === 'checkbox' ? el.checked : el.value;
}

// Restaura los ajustes guardados en los controles y los guarda cuando cambian.
export function initSettings() {
  ['sens','minLap','pix','pilot','snd','vol','qual','standby','voiceRate'].forEach(k=>{const s=lsGet('cfg_'+k);if(s!==null)$(k).value=s;$(k).addEventListener('input',()=>{lsSet('cfg_'+k,$(k).value);labels()})});
  ['voice','beep','bestSnd','capOn','osd'].forEach(k=>{const s=lsGet('cfg_'+k);if(s!==null)$(k).checked=s==='1';$(k).addEventListener('change',()=>lsSet('cfg_'+k,$(k).checked?'1':'0'))});
  labels();
}
