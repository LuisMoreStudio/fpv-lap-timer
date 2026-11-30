# Progreso — refactor-modulos (v0.11.0)

## T001 · Referencia de la v0.10.1
- Móvil de pista, cámara trasera, 720p a 60 fps.
- fps del OSD: **48–51** (dato del usuario, 2026-11-30).
- Lista manual completa (FULL) con la v0.10.1: pendiente.
- Sesión guardada de prueba para datos antiguos: pendiente.
- Captura de pantalla de referencia: pendiente.

Criterio AC5: la v0.11.0 debe medir **≥ 48 fps** en las mismas condiciones.

## Hecho
- T002 a T006: CSS y JS fuera de index.html, `laps.js` con 12 tests.
- v0.10.2 (interfaz) insertada antes del refactor; la referencia de comparación pasa a la v0.10.2.
- T007 a T009: `settings.js`, `store.js`, `audio.js`, `version.js`, más `dom.js` (no estaba en el plan: `$` y `esc` los usan todos los módulos).
- Comprobado por máquina: ESLint `no-undef` limpio, `npm test` 12/12, ejecución en seco de los módulos con un DOM simulado.
- Comprobado por el usuario en navegador: carga de la página con módulos (T003) con cámara virtual de escritorio. Pendiente: T007 a T009 en navegador y móvil.

## T010 · Estado compartido
- `js/state.js`: un objeto `state` con 27 campos (cámara, puerta y detección, carrera en curso, historial y mensajes) y `on`/`emit` síncronos.
- `app.js`: 223 usos de variables sueltas reescritos a `state.x` con un analizador de JavaScript (acorn, fuera del proyecto) y no a mano; se comprobó que no hubiese declaraciones con sombra y se arreglaron las asignaciones, que la primera pasada se había saltado.
- ESLint `no-undef` limpio, 15 tests en verde. Pendiente: SMOKE en navegador y móvil.
- Versión probada por el usuario hasta ahora: v0.10.7 (interfaz) en la vista previa.

## T011 a T014
- T011 `overlay.js` (puerta, OSD, geometría del vídeo) y `running` en `state.js`. T012 `pdf.js` y `fullscreen.js`. T013 `camera.js` (eventos `camera-started`, `camera-stopped`, `camera-lost`, `camera-resume`) y `status.js` (`flashMsg`).
- T014 `detector.js`: bucle, medida de movimiento, calibración, capturas y registro de pases; avisa con `frame`, `cross`, `cross-ignored`, `calib-done`, `capture-saved`. Sin importar interfaz.
- Rendimiento (fuera del refactor, versiones 0.10.8 a 0.10.11): con `?debug` se midió que leer el vídeo era el 94 % del coste (≈10 ms por fotograma en iPhone, igual a 720p que a 540p: espera de la GPU, no ancho de banda). Reposo a 15 fps y una sola lectura del vídeo por fotograma. El ahorro grande queda para una fase propia de detección en GPU (WebGL), decidida por el usuario después del refactor.
- Tests: 24 (lógica de vueltas, estado y eventos, arranque en seco y detector con fotogramas simulados).

## T015 a T019
- `ui-laps.js` (armar, pase manual, deshacer, calibrar, tabla, visor), `ui-history.js` (historial, CSV, vaciar capturas), `minicam.js` (cámara flotante), `roi.js` (puerta; no estaba en el plan). `app.js` pasa de 469 a 69 líneas (criterio T018: ≤150).
- T019 `scripts/check-imports.js` + `tests/imports.test.js`: sin ciclos, núcleo sin importar interfaz, todo módulo clasificado. Comprobado también en negativo con módulos malos a propósito.
- 25 tests en verde, ESLint `no-undef` y `no-unused-vars` limpios.
- Pendiente: T020 (fps y FULL en móvil con datos antiguos), T021 (README y versión 0.11.0), T022 (cierre y push a main).

## T020 · Evidencia
- **fps (AC5):** referencia en la v0.10.1, móvil de pista, 720p a 60 fps, OSD: **48–51 fps**. En la vista previa con el refactor: **52–55 fps a 720p** (capturas del usuario con v0.10.9 y v0.10.15) y **60 fps a 540p**. Sin bajada.
- **Coste por fotograma (`?debug`, iPhone):** `LEE` 13.6 ms → 10.2 ms (una lectura) / 8.5 ms; el resto de fases < 1 ms. Detalle y causa en el CHANGELOG 0.11.0.
- **Prueba manual en móvil (AC2, AC3, AC4):** el usuario ha ido probando cada versión en la vista previa y confirmó «todo correcto» tras la v0.10.17: carrera, historial, PDF, miniatura, voz, espera, puerta, cambio de resolución y borrado de capturas.
- **Datos antiguos (AC1):** NO se ha comprobado de forma explícita una sesión guardada por la v0.10.x sobre la v0.11 en el mismo navegador. Las claves de `localStorage` y la base `fpvlap` v1 no cambiaron (tests y README lo fijan).
- **Tests:** 48 en verde; `npm run check` limpio; ESLint `no-undef` y `no-unused-vars` limpios.

## T021
- README con estructura, comandos y diagnóstico; CHANGELOG 0.11.0; `APP_VERSION` 0.11.0.

## T022 · Cierre
- Publicado en producción el 30 nov 2026: `main` a `a1549f1`, v0.11.0. Comprobado que https://fpv-lap-timer-lemon.vercel.app sirve `js/version.js` con `APP_VERSION='0.11.0'` y que `/`, `css/app.css`, `js/app.js`, `js/detector.js` y `manifest.json` responden 200.
- Pendiente (solo posible tras publicar, mismo origen): que el usuario compruebe en producción que su historial, puerta y ajustes de la v0.10.x siguen ahí (AC1). Rollback disponible en Vercel.
- Rama `preview-refactor` en GitHub: queda para borrar cuando el usuario lo confirme.
- Siguiente decidido por el usuario: fase de detección en GPU (WebGL) con su propia especificación y respaldo al sistema actual; después las fases 2 a 5 del plan de mejora (offline, modos de carrera, pilotos y circuitos, análisis).
