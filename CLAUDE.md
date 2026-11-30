<!-- rsc:claude-md-shadow -->
# Project instructions

Claude Code reads this file. Every other assistant wired in this project reads `AGENTS.md`.

Project instructions for Claude Code go below.

<!--
  Why rsc created this file
  =========================
  rsc's always-on layer reaches Claude Code through its SessionStart hook, and reaches the
  AGENTS.md-family assistants through the root AGENTS.md. From Claude Code 2.1.277, a project
  with no CLAUDE.md is read through AGENTS.md directly — which would deliver that same body a
  second time, every session. The existence of this file is what prevents it.

  Do NOT add "@AGENTS.md" here: the import would expand the always-on block into context and
  bring the duplication back.

  rsc removes this file on uninstall while it is still untouched. Edit it and it is yours —
  rsc then leaves it alone, and it keeps doing its job just as well.
-->

## FPV Lap Timer

- PWA estática (HTML/CSS/JS sin build), desplegada en Vercel. Cámara del móvil, detección por diferencia de fotogramas en una puerta (ROI).
- Plan vigente: `02-DOCS/wiki/plan/mejora-v0.11-v0.15.md` (refactor a módulos ES sin build, offline, modos de carrera, pilotos/circuitos, análisis).
- Versionado: cada cambio publicado sube `APP_VERSION` y `NEWS` en el código, añade entrada en `CHANGELOG.md` y se commitea con mensaje que empieza por `vX.Y.Z:`. MENOR = funciones, PARCHE = arreglos.
- Compatibilidad: no romper los datos guardados (`localStorage` `hist`/`roi`/`cfg_*`, IndexedDB `fpvlap` v1).
- Sin dependencias ni paso de build. Tests con `npm test` (`node --test`) y arquitectura con `npm run check`. Estructura de `js/` en el README.
- Probar en móvil real con HTTPS (preview de Vercel): la cámara no funciona sin HTTPS.
