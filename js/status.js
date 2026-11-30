// Mensajes breves en la línea de estado de la cabecera.
import { $, esc } from './dom.js';
import { state } from './state.js';

export function flashMsg(t){state.msgUntil=performance.now()+4000;$('st').innerHTML='<b>'+esc(t)+'</b>'}
