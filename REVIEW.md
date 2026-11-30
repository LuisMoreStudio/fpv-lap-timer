# REVIEW — FPV Lap Timer

Lo primero del resumen es el recuento: «3 hallazgos: 1 bloqueante, 2 menores».

## Cómo se ve un fallo aquí
- Una vuelta mal contada: un pase que se pierde o se duplica, o `tLastCross` mal recalculado tras deshacer o quitar un pase.
- Trabajo pesado por fotograma en `js/detector.js` (DOM, `innerHTML`, redimensionar canvas): baja los fps.
- Cambios que rompen datos ya guardados (`hist`, `roi`, `cfg_*`, IndexedDB `fpvlap`) sin migración.
- Texto de usuario pintado en HTML sin pasar por `esc()`.
- Un CDN o librería nueva, o un paso de build.
- Un commit con co-autor de IA o sin gitmoji y `vX.Y.Z:`.

## Rutas que se saltan
- `vendor/` (jsPDF copiado).
- `.claude/`, `.codex/`, `.rsc/`, `01-TOOLS/`.

## Tope de menores
Como máximo 3 menores por revisión; el resto se descarta.

## Rutas siempre con persona
Nada de esto se fusiona sin que una persona lo vea:
- `manifest.json` y `sw.js` (instalación y caché offline).
- `js/store.js` (esquema de IndexedDB y migraciones).
- `js/settings.js` (claves guardadas del usuario).

Estas rutas aún no se aplican por máquina: hay que añadirlas a `.rsc/sello-config.json` (`risk.raise`) para que `rsc risk` las exija.
