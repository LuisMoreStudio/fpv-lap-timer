---
type: constitution
title: FPV Lap Timer — Constitution
description: Reglas no negociables del proyecto: pila, calidad, convenciones, commits y mínimos de rendimiento.
tags: [sdd, constitution]
timestamp: 2026-11-30T15:00:00Z
topic: sdd
version: v1.0.1
---

# FPV Lap Timer — Constitution

Ratificada: 2026-11-30 · Última enmienda: 2026-11-30 · Versión: v1.0.1

Las reglas de la casa: todo paso posterior (specify, plan, implement, verify, review) las obedece.

## Datos de partida

- Objetivo: cronómetro de vueltas FPV con la cámara del móvil, PWA estática en Vercel. Refactor a módulos ES y nuevas funciones (offline, modos de carrera, pilotos y circuitos, análisis).
- Plan vigente: [mejora-v0.11-v0.15](../plan/mejora-v0.11-v0.15.md).
- Cambios de código: directos a `main`.

## 1. Pila

1. La app es HTML, CSS y módulos ES nativos (`<script type="module">`). No hay paso de build ni `npm install` para ejecutarla.
2. No se añade ninguna librería nueva. La única externa es jsPDF 2.5.1, copiada dentro del repo (`vendor/`), nunca cargada de un CDN.
3. El despliegue es estático en Vercel. La cámara exige HTTPS, y por eso las pruebas con cámara se hacen en el preview de Vercel.

## 2. Calidad

4. La lógica de vueltas (`js/laps.js`) es pura (no toca el DOM) y tiene tests. `node --test` debe pasar en verde antes de cada versión.
5. Cada versión pasa una prueba manual en un móvil real con cámara: activar cámara, marcar puerta, armar, pases, deshacer, guardar, PDF.
6. El bucle de detección no puede bajar los fps medidos en el OSD respecto a la v0.10.0, en el mismo móvil y con la misma calidad de cámara.

## 3. Convenciones

7. Los archivos de `js/` son módulos con una responsabilidad. El estado compartido vive en `js/state.js`, no en variables sueltas.
8. El código nuevo se escribe legible (nombres completos, sin JS compactado en una línea).
9. Se mantiene la estructura `js/`, `css/`, `tests/`, `vendor/` descrita en el plan.

## 4. Ramas y publicación

10. Los commits van directos a `main`.
11. El mensaje de cada versión publicada empieza por un gitmoji y luego `vX.Y.Z:`. Ejemplo: `✨ v0.11.0: módulos ES`. Los demás commits llevan gitmoji y un mensaje claro.
12. Cada versión publicada sube `APP_VERSION` y `NEWS` en el código y añade su entrada en `CHANGELOG.md`. MENOR = funciones nuevas, PARCHE = arreglos.
13. **La autoría de los commits es solo de la persona** (el usuario git configurado). Ningún commit ni PR lleva `Co-Authored-By` de una IA ni un pie de «generado con».

## 5. Seguridad y privacidad

14. Ningún secreto se sube al repo. Las claves, si hicieran falta, van en `01-TOOLS/<proveedor>/.env`, que está ignorado.
15. La cámara y las capturas se quedan en el dispositivo (IndexedDB y `localStorage`). La app no envía vídeo ni capturas a ningún servidor.
16. Toda cadena de usuario que se pinta en el HTML (piloto, circuito, etc.) pasa por `esc()`.

## 6. Interfaz y accesibilidad

17. Móvil primero. Todo es usable con una mano, en vertical y en horizontal.
18. Los controles táctiles miden al menos 44 px de alto (excepto los botones `.sm` secundarios, de 34 px).
19. El texto de la interfaz está en español.

## 7. Rendimiento

20. Ver la regla 6. Además, ningún trabajo pesado (DOM, `innerHTML`, redimensionar canvas) se hace en cada fotograma si puede hacerse solo cuando cambia algo.

## 8. Conocimiento y decisiones

21. Las decisiones importantes se anotan en `02-DOCS/wiki/sdd/decisions.md` con fecha, opciones y motivo.
22. El plan y las especificaciones viven en `02-DOCS/wiki/`. Si el código cambia el plan, se actualiza el plan en el mismo cambio.

## Definition of Done (lo que `verify` comprueba)

- [ ] `node --test` en verde.
- [ ] Prueba manual en móvil real hecha (regla 5) y fps sin bajar (regla 6).
- [ ] `APP_VERSION`, `NEWS` y `CHANGELOG.md` actualizados.
- [ ] Commit con gitmoji + `vX.Y.Z:` y sin co-autor de IA.
- [ ] Sin librerías ni build nuevos.
- [ ] El plan y la wiki reflejan lo que se ha hecho.

## Amendment log (append-only)

| Fecha | Versión | Cambio | Por qué |
|-------|---------|--------|---------|
| 2026-11-30 | draft | Borrador generado por `rsc onboard`. | El suelo de SDD necesita constitución. |
| 2026-11-30 | v1.0.0 | Ratificada con 22 reglas. | Entrevista con el usuario: autoría solo humana, gitmoji + versión, tests + prueba en móvil, fps sin bajar, móvil primero. |
| 2026-11-30 | v1.0.1 | PATCH: el comando de tests pasa de `node --test tests/` a `node --test`. | En Node 22 el primero falla con "Cannot find module .../tests"; sin cambio de comportamiento. |
