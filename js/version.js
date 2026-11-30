// ---------- versión ----------
// Regla: cada cambio publicado sube la versión aquí y en CHANGELOG.md, con su etiqueta vX.Y.Z en Git.
export const APP_VERSION='0.10.11';
export const NEWS=[
 ['0.10.11','Nueva calidad 540p a 60 fps para ahorrar batería, y el diagnóstico ?debug separa el coste de copiar el vídeo, la puerta y el filtro global.'],
 ['0.10.10','Menos consumo: el vídeo se lee una sola vez por fotograma en lugar de hasta tres; la lectura era el 90 % del coste.'],
 ['0.10.9','Diagnóstico de rendimiento: con ?debug en la dirección el OSD muestra el coste de cada fase del fotograma.'],
 ['0.10.8','Menos consumo: sin carrera armada la app procesa unos 15 fotogramas por segundo, el OSD se redibuja a 30 y el búfer de capturas solo trabaja con la carrera armada. El OSD muestra el coste por fotograma en ms.'],
 ['0.10.7','Botones, campos y desplegables con contorno claro; la acción principal destaca; los botones desactivados explican por qué; borrar se distingue en rojo.'],
 ['0.10.6','Imagen congelada: la app detecta que la cámara se ha parado y la recupera sola, sin parar la carrera, y un error en un fotograma ya no detiene la detección.'],
 ['0.10.5','Aviso fijo cuando la voz no suena (modo silencio, sin volumen o sin voz en español) y «Probar voz» dice si funciona.'],
 ['0.10.4','«Probar voz» muestra un diagnóstico en pantalla (voces, voz elegida, eventos y sesión de audio) para saber por qué no suena.'],
 ['0.10.3','Voz: la frase ya no se pierde en Safari y Chrome, usa una voz en español y hay un botón «Probar voz» que avisa si no suena.'],
 ['0.10.2','Interfaz: el historial ya no se corta en pantallas estrechas (tarjetas con botones visibles) y los ajustes están agrupados en Detección, Sonido y voz, y Pantalla y capturas.'],
 ['0.10.1','Arreglos: deshacer ya no hace que se ignore el siguiente pase, se borra el aviso de disparos ignorados al armar, y menos trabajo por fotograma.'],
 ['0.10.0','Informe PDF de la carrera con tiempos y capturas de cada pase (sesión actual e historial).'],
 ['0.9.0','Versionado de la app y esta sección de novedades.'],
 ['0.8.0','Pellizco para cambiar el tamaño de la cámara flotante; la cámara arranca sola si el permiso ya está concedido.'],
 ['0.7.0','Cámara flotante arrastrable con el dedo.'],
 ['0.6.1','Reactivar la cámara si el navegador la corta, sin perder las vueltas.'],
 ['0.6.0','Cámara flotante en miniatura al hacer scroll.'],
 ['0.5.0','Estadísticas de visitas (Vercel Analytics).'],
 ['0.4.2','Arreglo del sonido en móvil.'],
 ['0.4.1','Ajustes del OSD.'],
 ['0.4.0','OSD estilo Betaflight sobre la cámara.'],
 ['0.3.0','Capturas de cada pase, detección fina, selector de cámara, sonidos y pantalla completa.'],
 ['0.2.0','Visor más grande con la proporción real del vídeo.'],
 ['0.1.1','Avisos claros del permiso de cámara.'],
 ['0.1.0','Primera versión.']];
