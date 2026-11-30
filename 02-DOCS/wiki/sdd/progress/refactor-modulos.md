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
