# FPV Lap Timer

Cronómetro de vueltas para drones FPV con la cámara del móvil. Web estática, sin build ni dependencias, desplegada en Vercel: https://fpv-lap-timer-lemon.vercel.app

## Cómo funciona
Se marca una puerta sobre la imagen de la cámara (botón «Marcar puerta»). La detección compara fotogramas dentro de esa zona; cada pasada del dron registra un pase, y las vueltas salen de la lista de pases. Cada pase guarda 5 fotogramas (2 antes, el del disparo, 2 después) en IndexedDB, que se pueden revisar, borrar si el pase es falso, y salen en el informe PDF.

## Estructura

```
index.html        la página (solo HTML)
css/app.css       estilos
js/app.js         arranque: conecta los módulos
```

El código vive en `js/`, un módulo por responsabilidad. **El núcleo no depende de la interfaz**: avisa de lo que ocurre con eventos (`on` / `emit` de `state.js`) y la interfaz los escucha.

| Núcleo | Qué hace |
| --- | --- |
| `laps.js` | Cálculo puro de vueltas (tiempos, estadísticas, quitar un pase). Sin DOM. |
| `session.js` | Lógica pura de sesiones guardadas: guardar sin duplicar, vueltas sin guardar, capturas en uso. Sin DOM. |
| `state.js` | Estado vivo compartido (`state`) y emisor de eventos. |
| `settings.js` | Ajustes y datos pequeños en `localStorage`. |
| `store.js` | Capturas en IndexedDB: guardar, borrar y contar. |
| `camera.js` | Abrir, cortar, reactivar y vigilar la cámara; espera para ahorrar batería. |
| `detector.js` | Bucle por fotograma, movimiento en la puerta, calibración, capturas, pases. |
| `standby.js` | Regla de espera automática de la cámara. |
| `audio.js` | Sonidos y voz. |
| `dom.js`, `status.js`, `version.js` | Ayudas de DOM (y el elemento de vídeo), mensajes de estado, versión. |

| Interfaz | Qué hace |
| --- | --- |
| `overlay.js` | Puerta y OSD sobre el vídeo, geometría del vídeo. |
| `roi.js` | «Marcar puerta». |
| `ui-laps.js` | Armar, pase manual, deshacer, calibrar, tabla de vueltas, visor de capturas. |
| `ui-history.js` | Historial, CSV, vaciar capturas. |
| `minicam.js` | Cámara flotante al hacer scroll. |
| `pdf.js`, `fullscreen.js` | Informe PDF y pantalla completa. |

## Desarrollo
Las páginas con módulos no se abren con doble clic (`file://`): hay que servirlas.

```bash
python3 -m http.server 8000     # y abrir http://localhost:8000 (la cámara solo va en localhost o con HTTPS)
npm test                        # tests (node --test), sin dependencias
npm run check                   # arquitectura: sin ciclos de importación y el núcleo no importa interfaz
```

- **Probar en el móvil:** la cámara exige HTTPS, así que se prueba en la vista previa de Vercel de una rama.
- **Diagnóstico:** añadir `?debug` a la dirección muestra en el OSD el coste de cada fase del fotograma y las medidas del vídeo.
- **Qué prueban los tests:** la lógica de vueltas y de sesiones guardadas, el estado y los eventos, el arranque y apagado de la cámara con un `getUserMedia` simulado, la voz, la detección con fotogramas simulados, el modo puerta con dedos simulados, la espera automática, el almacenamiento con una IndexedDB simulada y el arranque de la app con un DOM simulado. **No prueban** la cámara, el sonido ni el dibujo reales: eso es la prueba manual en un móvil.

## Datos guardados
No cambiar sin migración: `localStorage` (`hist`, `roi`, `miniPos`, `miniW`, `cfg_*`) e IndexedDB `fpvlap` versión 1 (almacén `caps`, clave `id`, índice `sid`).

## Versionado
Cada cambio publicado es una versión nueva:
1. Subir `APP_VERSION` y la lista `NEWS` en `js/version.js`.
2. Añadir la entrada en `CHANGELOG.md`.
3. Commit con un gitmoji y el mensaje empezando por `vX.Y.Z:`, sin co-autor de IA.

MENOR = funciones nuevas · PARCHE = arreglos.

## Más documentación
Plan, especificación, decisiones y evidencias en `02-DOCS/wiki/` (`plan/`, `sdd/`). Las reglas del proyecto están en `02-DOCS/wiki/sdd/constitution.md`.
