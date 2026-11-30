---
type: spec
title: Spec — Refactor a piezas independientes (v0.11.0)
description: WHAT y WHY de partir la app en piezas con una responsabilidad, sin cambiar lo que ve y hace quien la usa.
tags: [sdd, spec]
timestamp: 2026-11-30T16:00:00Z
topic: sdd
slug: refactor-modulos
status: clarified
---

# Spec — Refactor a piezas independientes (v0.11.0)

> Slug: `refactor-modulos` · Status: approved (2026-11-30, por el usuario: "si") · Created: 2026-11-30
> Inherits: [constitution](../constitution.md) · Parte de: [plan de mejora](../../plan/mejora-v0.11-v0.15.md), Fase 1

## Problem & why
Toda la app vive en un solo archivo de unas 460 líneas de código compactado. La cámara, la detección, el sonido, el almacenamiento, el PDF y la miniatura flotante comparten las mismas variables. Cada función nueva toca ese estado común, y un cambio en una parte puede romper otra sin que se note hasta probarlo en pista. Las Fases 2 a 5 (offline, modos de carrera, pilotos y circuitos, análisis) añaden mucho más código sobre esa base.

## Cost of not building it
Las Fases 2 a 5 se harían igual, pero cada una costaría más y arriesgaría más regresiones. Hoy ya hay lógica de vueltas copiada en tres sitios, y un arreglo en uno no llega a los otros. Sin esta fase no hay tests automáticos de nada, así que cada versión depende solo de la prueba manual con cámara. El coste es de tiempo y de fallos en pista, no de dinero.

## The cheapest alternative
Extraer solo la lógica de vueltas, con sus tests, y dejar cámara, detección e interfaz como están. Da la parte más valiosa de la red de seguridad con mucho menos riesgo. No basta porque las Fases 2 a 5 tocan precisamente la cámara, el guardado y la interfaz: seguirían en el archivo único, y esa fase de limpieza se pospondría hasta tener más código que mover. Se escoge el refactor completo por decisión del usuario, que asume el riesgo de regresión (ver *Points to clarify*).

## Goals
- La app queda dividida en piezas, cada una con una responsabilidad clara, y ninguna depende de variables sueltas de otra.
- La lógica de vueltas existe en un único sitio, comprobable sin cámara ni pantalla.
- Quien usa la app no nota ninguna diferencia, salvo que no baja de fps.
- Una versión nueva se puede probar y revisar por piezas.

## Non-goals / out of scope
- Ninguna función nueva ni cambio de aspecto: modo offline, modos de carrera, pilotos, circuitos y gráficas son fases posteriores.
- Los arreglos pequeños (deshacer que ignora el siguiente pase, el aviso de disparos ignorados que no se borra, el trabajo por fotograma): salen antes como v0.10.1, no en esta fase.
- No se cambia el formato de los datos guardados, y no hay migraciones.
- No se cambian los algoritmos de detección ni sus umbrales.
- No se añaden herramientas de compilación ni librerías (constitución, reglas 1 y 2).

## Users & context
Quien desarrolla la app (el usuario) y, a través de la app, el piloto que la usa en pista con el móvil fijo en un trípode, a 1–2 m de la puerta, con la cámara trasera y sin red fiable.

## What the user can do
Todo lo que podía hacer en la v0.10.1, sin cambios: activar la cámara, marcar la puerta, calibrar el ruido, armar y parar, registrar pases (automáticos y manuales), deshacer, quitar un pase falso desde el visor, guardar la sesión, ver el historial, exportar CSV y PDF, usar la miniatura flotante, y cambiar los ajustes de sonido, voz y OSD. Puede hacerlo cualquiera que abra la app: no hay cuentas ni permisos.

## What result they get
El resultado de referencia es la propia v0.10.1 publicada: la misma pantalla, los mismos tiempos y las mismas capturas, la misma voz y los mismos sonidos. La referencia que aprueba el humano es la lista de comprobación de abajo (*How it proves it*), pasada en un móvil real con la v0.10.1 y repetida con la v0.11.0. Una captura de pantalla de la v0.10.1, tomada antes de empezar, sirve de comparación visual para quien la apruebe.

## What it must respect
- Los datos guardados por versiones anteriores siguen funcionando sin que el usuario haga nada: historial, puerta marcada, ajustes, tamaño y posición de la miniatura, y capturas.
- La app sigue siendo un sitio estático que no necesita compilarse (constitución, reglas 1 y 3).
- Los fps del OSD no bajan respecto a la v0.10.1 en el mismo móvil y con la misma calidad (regla 6).
- El texto de usuario que se pinta en pantalla sigue pasando por el escapado (regla 16).
- Las capturas y el vídeo no salen del dispositivo (regla 15).

## How it proves it
1. Los tests de la lógica de vueltas pasan: `node --test`. Cubren tiempos de vuelta, estadísticas, formato de tiempos y quitar un pase.
2. Una lista de comprobación manual en un móvil real, con las dos versiones y el mismo montaje: activar cámara, marcar puerta, calibrar, armar, 3 pases con el dron o con la mano, un pase manual, deshacer, quitar un pase falso desde el visor, guardar, abrir el historial, CSV, PDF con capturas, miniatura (arrastrar y pellizcar), y sonido y voz.
3. La medida de fps del OSD, anotada para las dos versiones en el móvil de pista del usuario, cámara trasera, 720p a 60 fps.
4. Prueba con datos antiguos: cargar en el móvil la app v0.10.1 con una sesión guardada y abrir la v0.11.0 sobre el mismo navegador.
5. La evidencia queda anotada en `02-DOCS/wiki/sdd/progress/refactor-modulos.md`.

## Behaviour
- Main path: la app se comporta igual que la v0.10.1 en todas las pantallas y acciones.
- Edge cases: sin cámara concedida, cámara cortada por el sistema, historial vacío, sesión sin pases, sesiones antiguas sin pases completos.
- Error paths: los mensajes de error y avisos actuales (permiso denegado, PDF sin conexión, etc.) siguen siendo los mismos.

## Acceptance criteria
- Given la v0.11.0 instalada en un móvil con datos de la v0.10.1, When el usuario abre la app, Then ve el mismo historial, la misma puerta marcada y los mismos ajustes.
- Given la cámara activa y la puerta marcada, When pasan 3 veces por la puerta, Then se registran 3 pases y 2 vueltas con los mismos tiempos que la v0.10.1 en la misma grabación o montaje.
- Given una sesión con una vuelta falsa, When el usuario quita el pase desde el visor, Then las dos vueltas vecinas se fusionan, igual que en la v0.10.1.
- Given una sesión guardada, When el usuario descarga el PDF, Then el informe contiene piloto, resumen, tabla de vueltas y capturas, igual que en la v0.10.1.
- Given la cámara activa en el móvil de pista a 720p y 60 fps, When se mira el OSD, Then los fps no son menores que los de la v0.10.1 en el mismo móvil.
- Given `node --test`, When se ejecuta, Then todos los tests pasan y cubren la lógica de vueltas.
- Given el proyecto, When se sirve como sitio estático sin ningún paso de compilación, Then la app funciona entera.

## Points to clarify
- **suposición tomada** — la medida de fps de referencia es el móvil de pista del usuario, cámara trasera, 720p a 60 fps. *Base:* respuesta del usuario en `clarify` (2026-11-30). *Riesgo:* si se cambia de móvil, hay que repetir la medida de la v0.10.1.
- **suposición tomada** — la v0.10.1 estará publicada antes de empezar esta fase. *Base:* decisión del usuario de sacar los arreglos antes. *Riesgo:* si no se publica, hay que repetir la referencia y la fase pierde su comparación limpia.
- **suposición tomada** — el comportamiento de la detección no se puede cubrir con tests automáticos y se comprueba solo a mano. *Base:* depende de la cámara real. *Riesgo:* una regresión sutil en detección puede pasar la lista y verse solo en pista.
- **decisión diferida** — probar la detección con una grabación de vídeo guardada en vez de cámara en vivo, para tener una prueba repetible. Es una mejora de herramientas, fuera de esta fase.
- **área no formulable** — cómo se dividirán las piezas para soportar el modo offline de la Fase 2. Se concreta en `plan`.

## Clarifications

| Fecha | Pregunta | Decisión | Por qué |
|-------|----------|----------|---------|
| 2026-11-30 | ¿Con qué móvil y calidad se mide el fps de referencia? | Móvil de pista del usuario, 720p a 60 fps. | Es el montaje real de uso y el valor por defecto de la app. |

Repaso de los puntos tipificados: la suposición de la v0.10.2 se **cumple** (push hecho); la de detección solo manual se **valida** y se mantiene; la grabación de vídeo queda **diferida**; la división para el modo offline sigue **no formulable** y pasa a `plan`.

| 2026-11-30 | ¿Cambia la referencia? | La referencia de comparación pasa de la v0.10.1 a la **v0.10.2**, que añade mejoras de interfaz (historial en tarjetas, ajustes agrupados) antes del refactor. | Mantiene el refactor sin cambios de aspecto. Los fps de 48–51 medidos en la v0.10.1 siguen valiendo, porque la v0.10.2 no toca la detección. |
