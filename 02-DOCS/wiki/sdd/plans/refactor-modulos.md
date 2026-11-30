---
type: plan
title: Plan — Refactor a piezas independientes (v0.11.0)
description: Plan técnico a nivel de estructura para partir la app en módulos ES sin cambiar su comportamiento.
tags: [sdd, plan]
timestamp: 2026-11-30T17:00:00Z
topic: sdd
slug: refactor-modulos
status: approved
---

# Plan — Refactor a piezas independientes (v0.11.0)

> Spec: [../specs/refactor-modulos.md](../specs/refactor-modulos.md) · Constitution: [../constitution.md](../constitution.md) · Status: draft
> Last updated: 2026-11-30

## 0. Global Constraints

- **Pila:** HTML, CSS y módulos ES nativos (`<script type="module">`). Sin build, sin `npm install` para ejecutar la app. (constitución 1)
- **Librerías:** ninguna nueva. jsPDF 2.5.1 sigue cargándose del CDN en esta fase; copiarlo a `vendor/` es la Fase 2. (constitución 2)
- **Comportamiento:** idéntico a la v0.10.1. Ningún cambio de aspecto, algoritmo de detección ni umbral. (spec: goals, non-goals)
- **Datos guardados:** mismas claves y formatos. `localStorage`: `hist`, `roi`, `miniPos`, `miniW`, `cfg_*`. IndexedDB `fpvlap` versión 1, almacén `caps`, clave `id`, índice `sid`. Sin migraciones.
- **fps:** no pueden bajar respecto a la v0.10.1 en el móvil de pista, 720p a 60 fps. (constitución 6, spec: clarifications)
- **Texto de usuario en HTML:** siempre por `esc()`. (constitución 16)
- **Interfaz:** textos en español. (constitución 19)
- **Commits:** gitmoji + `vX.Y.Z:`, sin `Co-Authored-By` de IA. (constitución 11, 13)
- **Versión:** `APP_VERSION`, `NEWS` y `CHANGELOG.md` suben a 0.11.0 al publicar. (constitución 12)
- **Código nuevo legible:** nombres completos, una instrucción por línea, no JS compactado. (constitución 8)

## 1. Context & constraints

- Criterios de aceptación que condicionan el diseño: spec §Acceptance #1 (datos antiguos), #2 (mismos tiempos), #5 (fps), #6 (tests de lógica de vueltas), #7 (sin build).
- Hecho en la v0.10.1: arreglos de deshacer, aviso de ignorados y trabajo por fotograma. Esta fase no los repite.
- Hoy el código vive en un bloque `{ … }` dentro de `index.html` (líneas 160–622), con unas 40 variables compartidas, y ejecuta al cargar. Los módulos también se difieren, así que el momento de arranque no cambia.
- Fuera de alcance: modo offline, `sw.js`, `vendor/`, modos de carrera, pilotos, circuitos, gráficas.

## 2. Architecture

```text
index.html ──<script type="module">──> js/app.js          (arranque y cableado)
                                          │
        ┌────────────────┬────────────────┼───────────────┬───────────────┐
        v                v                v               v               v
   js/camera.js    js/detector.js    js/ui-laps.js   js/ui-history.js  js/minicam.js
   (cámara)        (detección)       (vueltas+visor) (historial,CSV)   (miniatura)
        │                │                │               │
        └──────┬─────────┴───────┬────────┴───────┬───────┘
               v                 v                v
          js/state.js       js/settings.js    js/store.js      js/audio.js
          (estado vivo)     (ajustes, ls)     (IndexedDB)      (sonido y voz)
               │
               v
          js/laps.js ◄── js/overlay.js (OSD)   js/pdf.js (informe)   js/fullscreen.js   js/version.js
          (PURO, sin DOM)
```

Responsabilidades (una frase cada una). Todas son INTERNAS; la única EXTERNA es jsPDF por CDN y las APIs del navegador.

| Pieza | Responsabilidad única |
| --- | --- |
| `laps.js` | Cálculo puro sobre la lista de pases: tiempos de vuelta, estadísticas, formato, quitar un pase. Sin DOM, sin estado propio. |
| `state.js` | El estado vivo de la sesión y de la cámara en un solo objeto, más un emisor de eventos mínimo. |
| `settings.js` | Leer y guardar ajustes y datos pequeños en `localStorage`; valores actuales de los controles. |
| `store.js` | Capturas en IndexedDB y estimación de espacio. |
| `camera.js` | Abrir, cortar y reactivar la cámara; lista de cámaras; bloqueo de pantalla; arranque automático. |
| `detector.js` | Bucle por fotograma: medir movimiento en la puerta, calibrar, búfer de capturas, decidir un pase. No toca el DOM de vueltas. |
| `audio.js` | Desbloqueo de audio, tonos y voz. |
| `overlay.js` | Dibujar la puerta y el OSD sobre el vídeo. |
| `ui-laps.js` | Pintar la tabla de vueltas, miniaturas y el visor de capturas; acciones sobre pases. |
| `ui-history.js` | Pintar el historial, borrar sesiones, exportar CSV, vaciar capturas. |
| `minicam.js` | Miniatura flotante: aparecer, arrastrar, pellizcar. |
| `pdf.js` | Carga perezosa de jsPDF y generación del informe. |
| `fullscreen.js` | Pantalla completa y aviso de iOS. |
| `version.js` | `APP_VERSION` y `NEWS`. |
| `app.js` | Conectar todo: enlazar botones, arrancar y mostrar la versión. |

**La decisión que más importa: un solo objeto de estado compartido, sin importaciones circulares.**
Hoy `process()` llama a `cross()`, que llama a `renderLaps()` y `sound()`. Con módulos, `detector.js` no importa nada de interfaz: avisa de lo ocurrido con eventos (`state.emit('cross')`) y `app.js` los enlaza con `ui-laps`, `audio` y `overlay`. La dirección de dependencias es siempre hacia abajo en el diagrama: la interfaz depende del núcleo, el núcleo nunca de la interfaz. Se defiende contra la restricción de comportamiento idéntico: el orden de efectos de un pase (marca, sonido, voz, pintar) debe conservarse, y los eventos se emiten de forma síncrona y en ese orden.

Alternativa descartada: pasar callbacks a cada función. Crea acoplamientos ocultos y obliga a tocar muchas firmas. Recomendación: eventos síncronos.

## 3. Interfaces & contracts

```text
laps.js  (todo puro; los pases son { t: ms, m: bool, pct: number, cap: id|null })
  fmt(seconds) -> string                     "12.34" o "1:02.34"
  stats(times[]) -> { best, avg, n, total } | null
  lapList(crosses[]) -> [{ t: seconds, c: cross, i: index }]
  removeCross(crosses[], index) -> crosses[]   fusiona las dos vueltas vecinas (devuelve lista nueva)

state.js
  state: { stream, armed, crosses[], sid, roi, tLastCross, ignored, fps, peak, calib, camLost, pend, ... }
  on(event, fn) · emit(event, data)          eventos: 'cross', 'lapsChanged', 'camState', 'status'

settings.js
  lsGet(k) · lsSet(k, v) · load(k, default) · save(k, value)      (a prueba de fallos; no lanzan)
  setting(name) -> string|number|bool        valor actual del control
  labels()                                   actualiza las etiquetas de los deslizadores

store.js
  capPut(c) · capGet(id) · capDel(id) · capBySid(sid) · capClear()   (promesas; nunca rechazan)
  usage() -> pinta el espacio usado

detector.js
  start(video) · stop()                      un fotograma por llamada de requestVideoFrameCallback
  Emite: 'cross' { ts, manual, pct, frame }, 'frameStats' { frac, peak, fps }

audio.js    unlock() · sound(kind) · say(text)
overlay.js  draw(hot)
pdf.js      buildPdf(info, crosses, button) · pdfFromHist(h, button)
```

Contratos que no cambian y que protegen los datos: forma de un pase, de una sesión del historial (`{ d, p, sid, laps[], cx[] }`) y de una captura (`{ id, sid, t, pct, frames[] }`).

## 4. Data model & flow

Sin cambios de datos. Flujo de un pase, que debe conservarse:

```text
fotograma → detector mide movimiento → supera sensibilidad y filtro global
          → state.emit('cross') → [1] marcar destello  [2] guardar pase en state.crosses
          → [3] sonido  [4] voz  [5] ui-laps.renderLaps → [6] overlay en el siguiente fotograma
captura   → detector guarda 2 fotogramas antes + el del pase + 2 después → store.capPut
```

Estado vivo (`state`) frente a ajustes (`settings`): lo que se reinicia al armar (pases, `sid`, ignorados) vive en `state`; lo que sobrevive entre sesiones (puerta, sensibilidad, sonido) vive en `settings`.

## 5. Testing strategy

| Criterio de aceptación | Nivel | Qué comprueba | Qué se simula |
| --- | --- | --- | --- |
| #6 tests de lógica | unitario, `node --test` | `fmt` (segundos, minutos, ceros), `stats` (mejor, media, vacío), `lapList` (0, 1 y N pases; manual), `removeCross` (pase central, primero y último, que fusiona tiempos) | nada: funciones puras |
| #2 mismos tiempos | manual en móvil + unitario de `lapList` | tiempos de vuelta idénticos a la v0.10.1 en el mismo montaje | cámara real |
| #1 datos antiguos | manual | abrir la v0.11.0 sobre un navegador con sesión guardada por la v0.10.1: historial, puerta, ajustes, capturas, PDF | datos reales |
| #3 quitar pase falso | manual + unitario de `removeCross` | fusión de las dos vueltas | – |
| #4 PDF | manual | informe con piloto, resumen, tabla y capturas | – |
| #5 fps | manual | OSD en 720p 60 fps, mismo móvil, anotado en dos versiones | – |
| #7 sin build | manual | `python3 -m http.server` sirve la app y funciona | – |

Comprobación automática extra, barata: un script que recorre los `import` de `js/` y falla si hay un ciclo o un módulo de núcleo que importa interfaz. Evidencia de todo en `02-DOCS/wiki/sdd/progress/refactor-modulos.md`.

## 6. Sequencing & dependencies

Cada paso deja la app funcionando y se commitea por separado, con una pasada rápida en móvil al final de los pasos 3, 8 y 12. Si un paso falla, se revierte solo ese commit.

1. **Referencia:** el usuario anota los fps de la v0.10.1 en 720p 60 fps y pasa la lista manual. Sin esto no se empieza.
2. Mover el CSS a `css/app.css` y enlazarlo. Sin riesgo de lógica.
3. Mover todo el JS tal cual a `js/app.js` y cargarlo con `<script type="module">`. **Un solo módulo, comportamiento idéntico.** Aquí aparece cualquier problema de modo estricto o de carga. Se prueba en móvil.
4. Añadir `package.json` mínimo (`"type": "module"`, sin dependencias) y `tests/`.
5. Extraer `laps.js` (puro) con sus tests, y hacer que `buildPdf`, `osd` y `renderLaps` lo usen (elimina la lógica de vueltas repetida).
6. Extraer `settings.js` y `store.js`.
7. Extraer `audio.js` y `version.js`.
8. Crear `state.js` y mover a él las variables compartidas. Prueba en móvil.
9. Extraer `overlay.js`, `pdf.js` y `fullscreen.js`.
10. Extraer `camera.js` y `detector.js` (con eventos). Es el paso de mayor riesgo.
11. Extraer `ui-laps.js`, `ui-history.js` y `minicam.js`.
12. Dejar `app.js` solo con el cableado. Prueba completa en móvil, medida de fps, datos antiguos.
13. Script de ciclos de importación, `README.md` (estructura y cómo correr tests), v0.11.0 en `APP_VERSION`, `NEWS` y `CHANGELOG.md`.

Dependencias: 3 antes que todo lo demás; 5 antes que 9 y 11 (usan `laps.js`); 8 antes que 10 y 11; 10 antes que 12. Los pasos 6, 7 y 9 son independientes entre sí.

## 7. Risks & open decisions

| # | Riesgo | Disparador | Impacto | Mitigación |
| --- | --- | --- | --- | --- |
| 1 | Regresión sutil en detección que la lista manual no ve | Cambiar el orden de lectura de ajustes, el búfer de capturas o el momento de `prev=null` | Falsos pases o pases perdidos en pista | Mover el código del paso 10 casi sin tocarlo; prueba con cámara real y con el dron o la mano; un commit por paso para poder revertir |
| 2 | Modo estricto de los módulos rompe código "descuidado" | Variable no declarada o `this` suelto | La app no arranca | El paso 3 lo expone solo, antes de dividir nada. Consola en el móvil o escritorio |
| 3 | `file://` deja de funcionar | Abrir `index.html` con doble clic | El usuario ve una página en blanco | Documentarlo en el README: servir con `python3 -m http.server` o usar Vercel |
| 4 | Más lecturas de objeto por fotograma bajan los fps | Acceso a `state.x` en el bucle caliente | Menos fps en móviles modestos | En `detector.js` copiar a variables locales al principio del fotograma; medir fps en el paso 12 |
| 5 | `package.json` cambia cómo Vercel despliega | Aparece un paso de build | Despliegue roto | Sin `scripts.build` ni dependencias; comprobar el despliegue de vista previa antes de publicar |
| 6 | Caché del navegador sirve módulos viejos mezclados con nuevos | Actualización a medias en iOS (app en pantalla de inicio) | Errores de importación tras publicar | Vercel entrega los estáticos con revalidación; comprobar en iPhone tras publicar. Si falla, añadir `?v=` a las importaciones |
| 7 | Ciclos de importación | `detector` importando interfaz | Error de arranque difícil de leer | Dirección de dependencias fija y script de comprobación |

Decisiones abiertas (sin bloquear): ninguna que impida empezar. La carga de jsPDF por CDN se mantiene y se resuelve en la Fase 2.

Decisión registrada en `decisions.md`: eventos síncronos entre núcleo e interfaz, un objeto de estado, sin ciclos.

## Tasks
<!-- generated by tasks on 2026-11-30; IDs are stable, do not renumber -->

Criterios de la spec (`AC`): AC1 datos antiguos · AC2 tres pases, mismos tiempos · AC3 quitar pase falso · AC4 PDF · AC5 fps · AC6 tests de lógica · AC7 sin build.
`SMOKE` = pasada corta en móvil: activar cámara, marcar puerta, armar, 2 pases, deshacer, parar. `FULL` = la lista manual completa de la spec (*How it proves it*, punto 2).

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Anotar la referencia de la v0.10.1 | `02-DOCS/wiki/sdd/progress/refactor-modulos.md` contiene fps del OSD (720p 60 fps, móvil de pista) y el resultado de FULL con la v0.10.1; una sesión guardada de prueba existe en ese navegador | — | AC1, AC5 | — |
| T002 |  | Mover el CSS a `css/app.css` y enlazarlo | `python3 -m http.server` sirve la app y se ve igual que antes (comparar con la captura de T001); `index.html` ya no contiene `<style>` | T001 | AC7 | 1 |
| T003 |  | Mover todo el JS a `js/app.js` y cargarlo con `<script type="module">` | La app carga sin errores en la consola; SMOKE en móvil pasa; `index.html` no contiene el bloque `{ … }` | T002 | AC7, AC2 | 1 |
| T004 |  | Añadir `package.json` mínimo (`"type":"module"`, sin dependencias) | `node -e "require('./package.json')"` lee sin error; el preview de Vercel despliega sin paso de build | T003 | AC7 | 1 |
| T005 |  | Escribir los tests de `laps.js` (rojo) | `node --test tests/` falla porque `js/laps.js` no existe | T004 | AC6 | 1 |
| T006 |  | Implementar `js/laps.js` puro (`fmt`, `stats`, `lapList`, `removeCross`) y usarlo desde `app.js`, `buildPdf` y `osd` | `node --test tests/` en verde; `grep -n "function lapList\|function stats\|const fmt" js/app.js` no devuelve nada; SMOKE pasa | T005 | AC6, AC2, AC3 | 1 |
| T007 | [P] | Extraer `js/settings.js` (`lsGet`, `lsSet`, `load`, `save`, `labels`) | Mismas claves en `localStorage` (comprobar con la consola antes y después); SMOKE pasa | T006 | AC1 | 1 |
| T008 | [P] | Extraer `js/store.js` (IndexedDB y `usage`) | Las capturas de la sesión de prueba de T001 siguen abriéndose en el visor; sin cambios en la base `fpvlap` v1 | T006 | AC1 | 1 |
| T009 | [P] | Extraer `js/audio.js` y `js/version.js` | El botón «Probar» suena; la versión se ve en la cabecera y en Novedades | T006 | AC2 | 1 |
| T010 |  | Crear `js/state.js` y mover a él las variables compartidas, con `on` y `emit` | SMOKE en móvil pasa; ningún módulo declara estado suelto de sesión (`grep -n "^let " js/*.js` solo muestra estado local de cada módulo) | T007, T008, T009 | AC2 | 1 |
| T011 | [P] | Extraer `js/overlay.js` (puerta y OSD) | El OSD y la puerta se ven igual que en la captura de T001 | T010 | AC2 | 1 |
| T012 | [P] | Extraer `js/pdf.js` y `js/fullscreen.js` | El PDF de la sesión de prueba tiene piloto, resumen, tabla y capturas; pantalla completa entra y sale | T010 | AC4 | 1 |
| T013 |  | Extraer `js/camera.js` | SMOKE: activar, apagar y reactivar la cámara; cortar el permiso y comprobar el aviso de cámara cortada | T010 | AC2 | 1 |
| T014 |  | Extraer `js/detector.js` con eventos (`cross`, `frameStats`), sin importar interfaz | SMOKE con el dron o la mano: 3 pases, 2 vueltas con tiempos coherentes con T001; un pase manual; una calibración completa | T011, T013 | AC2, AC5 | 1 |
| T015 | [P] | Extraer `js/ui-laps.js` (tabla, miniaturas y visor) | Quitar un pase falso desde el visor fusiona las dos vueltas vecinas | T014 | AC3 | 1 |
| T016 | [P] | Extraer `js/ui-history.js` | Historial de T001 visible; CSV se descarga; borrar sesión pide confirmación; vaciar capturas funciona | T014 | AC1 | 1 |
| T017 | [P] | Extraer `js/minicam.js` | La miniatura aparece al hacer scroll, se arrastra, se pellizca y un toque vuelve arriba | T014 | AC2 | 1 |
| T018 |  | Dejar `js/app.js` solo con el cableado | `wc -l js/app.js` ≤ 150 líneas; SMOKE pasa | T015, T016, T017 | AC2 | 1 |
| T019 |  | Añadir el script de comprobación de importaciones | `node scripts/check-imports.js` termina con código 0 y sale 1 si un módulo de núcleo importa interfaz o hay un ciclo | T018 | AC7 | 1 |
| T020 |  | Medir fps y repetir FULL con datos antiguos | fps de la v0.11 ≥ fps de T001 (720p 60 fps, mismo móvil); FULL pasa; la sesión de prueba de T001 se abre intacta; resultado anotado en `progress/refactor-modulos.md` | T019 | AC1, AC2, AC3, AC4, AC5 | — |
| T021 |  | Documentar y versionar | `README.md` explica la estructura de `js/` y cómo correr los tests y servir en local; `APP_VERSION`, `NEWS` y `CHANGELOG.md` en 0.11.0 | T020 | AC6, AC7 | 0 |
| T022 |  | Cierre: todos los done-checks pasan y `node --test tests/` verde | Cada fila marcada; `node --test tests/` y `node scripts/check-imports.js` salen con 0; preview de Vercel desplegado; luego push a `main` | todas | todos los AC | — |

**T006 — Interfaces**
- Consumes: un pase es `{ t: number /* ms */, m: boolean, pct: number, cap: string|null }`.
- Produces: `fmt(seconds:number) -> string` (`"12.34"` o `"1:02.34"`); `stats(times:number[]) -> {best,avg,n,total}|null`; `lapList(crosses:Cross[]) -> {t:number /* s */, c:Cross, i:number}[]` con `t = (crosses[i].t - crosses[i-1].t)/1000` e `i` desde 1; `removeCross(crosses:Cross[], index:number) -> Cross[]` (lista nueva, sin mutar).

**T010 — Interfaces**
- Produces: `state` con al menos `stream, armed, crosses, sid, roi, tLastCross, ignored, fps, peak, calib, camLost, pend, msgUntil`; `on(event, fn)`; `emit(event, data)` síncrono, en el orden de registro.

**T014 — Interfaces**
- Consumes: `state`, `settings.setting('sens'|'pix'|'minLap'|'capOn')`, `store.capPut`.
- Produces: eventos `cross` `{ ts:number, manual:boolean, pct:number, frame:HTMLCanvasElement|null }` y `frameStats` `{ frac:number, peak:number, fps:number, hot:boolean }`. Orden de efectos de un pase: marca del pase, sonido, voz, pintar tabla.

## Review Workload Forecast

| Dimension | Forecast | Why |
| --- | --- | --- |
| Estimated changed lines | ~1500 movidas, ~250 nuevas | El código se mueve, no se reescribe; lo nuevo es `state.js`, `laps.js`, tests y el script de importaciones |
| Files / areas | 17 módulos, `css/`, `tests/`, `scripts/`, `package.json`, docs | Una pieza por responsabilidad |
| Risk | Tier máximo 1; 0 tareas de tier 2 | `rsc risk` da tier 1 en todas las rutas de código y tier 0 en los documentos |
| Suggested delivery | single-pr por tarea, push único al final | Un commit por tarea en local; el push a `main` despliega, así que solo se hace tras T022 |
