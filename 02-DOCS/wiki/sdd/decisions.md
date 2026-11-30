# Decisiones

| Fecha | Decisión | Opciones | Por qué |
|-------|----------|----------|---------|
| 2026-11-30 | Estructura: módulos ES nativos sin build | Vite + TypeScript · un solo archivo | Mantiene la web estática en Vercel, sin npm ni compilación. |
| 2026-11-30 | Autoría de commits solo humana | Con co-autor de IA | Regla fija de rsc. Se reescribe el commit 1811f25, que aún no estaba en remoto. |
| 2026-11-30 | Commits: gitmoji + `vX.Y.Z:` | Solo gitmoji | Cumple la guarda de rsc y conserva el versionado. |
| 2026-11-30 | Calidad: tests + prueba manual en móvil | Solo prueba manual | El refactor necesita red de seguridad automática en la lógica pura. |
