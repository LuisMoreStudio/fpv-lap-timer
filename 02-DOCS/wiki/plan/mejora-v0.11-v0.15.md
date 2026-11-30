---
title: Plan de mejora estructural y funcional
status: aprobado
date: 2026-11-30
---

# Plan de mejora · FPV Lap Timer

## Contexto
La app (v0.10.0) es una PWA estática en Vercel. Todo vive en un solo [index.html](index.html) de 626 líneas, con el CSS, el HTML y unas 460 líneas de JS compactado dentro de un único bloque `{…}` con estado global. Funciona bien, pero:
- Cuesta mantenerla: detección, UI, audio, IndexedDB, PDF y cámara flotante comparten variables globales (`crosses`, `roi`, `armed`, `msgUntil`…).
- En pista falla justo donde más importa: no hay service worker (sin cobertura no carga), jsPDF viene de un CDN y la carrera en curso solo está en memoria (si recargas antes de "Guardar sesión", se pierde).
- El bucle de detección escribe en el DOM en cada fotograma (`$('st').innerHTML`, el medidor, `ov.width=` en `draw()`), y eso le quita fps en móviles modestos.

Decisiones del usuario: **módulos ES nativos sin build** y **las cuatro áreas de funciones**: fiabilidad, modos de carrera, pilotos y circuitos, análisis.

Se mantienen el versionado del README (cada fase = versión MENOR, `APP_VERSION` + `NEWS` + CHANGELOG + commit `vX.Y.Z:`) y la compatibilidad con los datos ya guardados (`localStorage` `hist`/`roi`/`cfg_*`, IndexedDB `fpvlap` v1).

---

## Fase 0 · Directrices de trabajo para el agente (rsc-harness) → antes de tocar código
Hoy el proyecto no tiene `CLAUDE.md`, `AGENTS.md`, `.claude/` ni `.rsc/`. Los pasos van en este orden:

1. Ver qué valores exactos admite el CLI: `npx @ericrisco/rsc@latest onboard --help` (ids de `--target` y valor de `--software-scope` para "mediano").
2. Hacer el primer paso, que no escribe nada y solo imprime el plan y su id SHA-256:
   ```bash
   npx @ericrisco/rsc@latest onboard --technical-level <analogías> \
     --project-kind software --software-scope <mediano> \
     --goal "Cronómetro de vueltas FPV con la cámara del móvil, PWA estática en Vercel; refactor a módulos ES y nuevas funciones (offline, modos de carrera, pilotos/circuitos, análisis)" \
     --target <claude-code> --target <codex>
   ```
3. Enseñar al usuario el plan de rsc: lo seleccionado, lo aplazado, lo excluido y "Your own skills this plan replaces". El usuario lo acepta.
4. Solo después, repetir el comando con `--accept-plan <id>` y esperar `RSC_ONBOARDING_READY`.
5. Pasar este plan de mejora a `02-DOCS/`. El trabajo de las fases 1 a 5 seguirá el carril que marque rsc: ASDD para el refactor y las funciones acopladas, FTD para los arreglos sueltos.
6. Commit `chore: harness rsc` antes del refactor.

Opcional, de midudev/better-claude (`/commit` ya está instalado): el plugin **Time Machine**, que hace un snapshot git por turno y permite deshacer con `/timeline`. Da red de seguridad durante el refactor. Lo instala el usuario con `/plugin marketplace add midudev/better-claude` y luego `/plugin install time-machine@better-claude`.

## Fase 1 · Refactor estructural sin cambiar comportamiento → v0.11.0
Partir el JS en módulos con `<script type="module" src="js/app.js">`. CSS a `css/app.css`.

```
js/
  app.js          arranque: conecta módulos y eventos de la UI
  state.js        estado de la sesión (crosses, sid, armed) + pequeño emisor de eventos
  laps.js         PURO: lapList, stats, fmt, mejores N consecutivas, fusionar/partir pases
  settings.js     cfg_* (lsGet/lsSet/load/save), labels()
  store.js        IndexedDB: db/dbDo/capPut/capGet/capDel/capBySid/capClear, usage()
  camera.js       listCams, constraints, startCam/stopCam, camLostHandler, wakeLock
  detector.js     process(): ROI + global, umbral, calibración, búfer circular y capturas
  audio.js        unlockAudio, silentWav, tone, sound, say
  overlay.js      draw() + osd()
  ui-laps.js      renderLaps, thumbs, visor (openView/showView/vDel)
  ui-history.js   renderHist, borrar, CSV
  minicam.js      IntersectionObserver, arrastre, pellizco
  pdf.js          buildPdf, pdfFromHist, carga perezosa de jsPDF
  fullscreen.js   Fullscreen API + aviso de iOS
  version.js      APP_VERSION, NEWS
```
Reglas:
- Mover el código casi tal cual, con nombres legibles. Los módulos reciben el estado por `state.js` y no leen variables sueltas.
- Las funciones puras de `laps.js` no tocan el DOM. Hoy hay lógica de vueltas duplicada en `lapList()` (línea 415), en `buildPdf()` (línea 531) y en `osd()` (línea 393): unificarla ahí.

Arreglos pequeños durante el refactor:
- `bUndo` no recalcula `tLastCross` (línea 250): el siguiente pase real puede ignorarse por vuelta mínima.
- Al armar no se borra el texto `#ign` (línea 244).
- `draw()` redimensiona el canvas en cada fotograma: hacerlo solo si cambia el tamaño.
- `$('st').innerHTML` y el medidor se actualizan en cada fotograma: limitarlo a unas 10 veces por segundo.
- `$('sens').value`, `$('pix').value` y `$('minLap').value` se leen del DOM en cada fotograma: leerlos de `settings` en memoria.
- Quitar el `setInterval(setMini,500)` redundante (el IntersectionObserver ya lo cubre). Unificar los dos `pointerdown` de `#cam`.

Tests: `tests/laps.test.js` con `node --test` (sin dependencias). Cubre lapList, stats, fmt, mejores 3 consecutivas y fusionar/partir pases.

## Fase 2 · Fiabilidad en pista → v0.12.0
- **Offline**: `sw.js` precachea index, css, js, iconos, manifest y `vendor/jspdf.umd.min.js` (jsPDF 2.5.1 copiado al repo; `pdf.js` deja de usar el CDN). Estrategia: primero la caché y revalidación con `APP_VERSION` como nombre de caché. El aviso "Actualizada a vX" ya existe (línea 603).
- **Autoguardado**: guardar `{sid, crosses, pilot, trackId}` en `localStorage` (`cur_session`) en cada pase. Al abrir con una sesión pendiente, ofrecer "Recuperar carrera sin guardar". Ojo: los `t` son `performance.now()` y no sobreviven a una recarga. Guardar también `epoch0 = Date.now()` del primer pase para rehacer la fecha; las diferencias entre pases siguen valiendo.
- **Copia de seguridad**: exportar e importar un JSON con `hist`, pilotos, circuitos y ajustes. Capturas opcionales en base64, avisando del tamaño.
- **Compartir**: botón de compartir el PDF con `navigator.share({files})`, si el navegador lo admite.

## Fase 3 · Modos de carrera → v0.13.0
- Selector de modo: **Libre** (actual) · **N vueltas** (termina sola al llegar a N) · **Por tiempo** (X min; tras el tiempo cuenta la vuelta en curso y para).
- **Salida con cuenta atrás**: "Preparados… listos…" y pitido tras un retardo aleatorio de 1 a 3 s, como en carrera real. El crono arranca en el pitido, no en el primer pase. La primera pasada es el *holeshot* y se muestra aparte.
- **Mejores 3 consecutivas** (`laps.js`) en el resumen, el OSD, el historial y el PDF.
- OSD: mostrar `LAP n/N` o el tiempo restante según el modo.

## Fase 4 · Pilotos y circuitos → v0.14.0
- **Pilotos**: una lista (`pilots` en localStorage: id, nombre, dron) con selector en lugar del texto libre `#pilot`. Migración: los nombres distintos de `hist[].p` pasan a ser pilotos.
- **Circuitos**: `tracks` con nombre, ROI, sensibilidad, umbral y vuelta mínima. Al elegir un circuito se cargan su puerta y su calibración. El `roi` actual pasa a ser el circuito "Por defecto".
- **Historial**: cada sesión guarda `pilotId`, `trackId` y modo. Filtros por piloto y circuito. **Ranking por circuito**: mejor vuelta y mejores 3 consecutivas de cada piloto.

## Fase 5 · Análisis y corrección → v0.15.0
- **Gráfica de tiempos** por vuelta (SVG inline, sin librería) en la sesión actual y en el detalle del historial, con la línea de la mejor vuelta y de la media.
- **Partir una vuelta doble** (pase perdido): en la fila de la vuelta, la opción "Partir" inserta un pase manual. Por defecto va en el punto medio y se puede ajustar con un deslizador. Es la lógica inversa de `vDel` (línea 456), en `laps.js`.
- **Aviso de vuelta sospechosa**: resaltar vueltas de más de 1,7 veces la mediana como posible pase perdido.
- **Voz**: elegir qué se canta: tiempo, tiempo + diferencia con la mejor ("más cero coma tres"), o número de vuelta + tiempo.

---

## Archivos críticos
- [index.html](index.html): queda solo el HTML, más los `<link>` y `<script type="module">`
- nuevos: `css/app.css`, `js/*.js`, `sw.js`, `vendor/jspdf.umd.min.js`, `tests/laps.test.js`
- [manifest.json](manifest.json): sin cambios, salvo `id`/`scope` si el SW lo pide
- [CHANGELOG.md](CHANGELOG.md), [README.md](README.md): versión por fase. El README explica la estructura de `js/` y cómo correr los tests.

## Verificación
1. `node --test tests/` en verde en cada fase.
2. Servir en local (`npx serve .` o `python3 -m http.server`) y abrir en el móvil por la red local con HTTPS (Vercel preview) para tener cámara.
3. Fase 1, regresión manual: activar cámara, marcar puerta, calibrar, armar, pases reales y manuales, deshacer, quitar un pase falso en el visor, guardar, historial, CSV, PDF, cámara flotante (arrastre y pellizco), sonidos y voz. Comparar fps con la v0.10.0 en el OSD.
4. Fase 2: modo avión con la app instalada; carga, crono y PDF sin red. Recargar a mitad de carrera y recuperarla. Exportar, borrar los datos e importar.
5. Fases 3–5: carrera de 3 vueltas con cuenta atrás; sesiones de 2 pilotos en 2 circuitos, ranking y filtros; partir una vuelta doble y revisar la gráfica y el PDF.
6. Datos antiguos: cargar un `hist` de la v0.10 (con y sin `cx`) y comprobar que historial, PDF y capturas siguen funcionando.
