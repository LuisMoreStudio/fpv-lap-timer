# Changelog · FPV Lap Timer

Cada cambio que se publica es una versión nueva (versionado semántico: MAYOR.MENOR.PARCHE).
- **MENOR** (0.x.0): funciones nuevas.
- **PARCHE** (0.0.x): arreglos y ajustes.
Cada versión se publica con un commit que empieza por `vX.Y.Z:` y se ve en la app (cabecera y "Novedades").

## 0.11.4 · 30 nov 2026
**Voz**
- El final de la frase ya no se corta con un fundido a velocidad alta: al texto que se envía al motor de voz se le añade una cola de pausa («, .»), de modo que el recorte de iOS se come silencio y no la última sílaba. La duración esperada (aviso de «la voz no suena») se sigue calculando con el texto original.
- El deslizador «Velocidad de la voz» llega como mucho a 1.3× (antes 1.6×), porque el corte crece con la velocidad. Un valor guardado mayor se recorta a 1.3× al hablar.
- Se mantiene todo lo de la 0.11.3: desbloqueo de audio una sola vez, sin falsa alarma de 4 s, diagnóstico en «Probar voz» e interruptor `?sinaudio`.

**Arreglos encontrados en la revisión del código**
- Doble arranque de cámara: el arranque automático por permiso más un toque en «Activar cámara», o dos toques rápidos, abrían dos flujos y uno se quedaba encendido (cámara ocupada y gasto de batería). Ahora solo hay un arranque a la vez y, si al llegar el permiso ya hay cámara, el flujo sobrante se para.
- «Armar» con una carrera sin guardar la borraba sin avisar. Ahora pide una segunda pulsación: «¿Descartar N vueltas sin guardar? Pulsa otra vez» (3 s, como «Vaciar capturas»). Si la sesión se guardó y después hubo más vueltas, cuenta solo las nuevas.
- «Guardar sesión» dos veces duplicaba la sesión en el historial, y las dos copias compartían capturas. Ahora se actualiza la entrada existente (mismo identificador de sesión).
- Borrar una sesión del historial ya no borra las capturas que siguen en uso por otra sesión guardada (por ejemplo, copias duplicadas de versiones anteriores) o por la carrera en curso.
- «Deshacer» y «Quitar pase» del visor ya no borran la captura del pase si la sesión ya está guardada en el historial (quedaba una captura rota en el visor y el PDF).
- Hora del visor: se calculaba con el reloj interno de la página, que se reinicia en cada carga, y salía una hora falsa en sesiones de otros días. Las capturas nuevas guardan la hora real (campo opcional `at`); las antiguas no muestran hora. Sin migración ni cambio de formato.
- Base de tiempo de los pases: si la hora de captura de la cámara falta o se desvía más de 1 s del reloj de la página, se usa la del momento, para que pases automáticos, manuales y crono en vivo vayan siempre en la misma base.
- Calibración atascada: apagar la cámara a mitad de «Calibrar ruido» dejaba la calibración y el texto «Calibrando…» colgados. Ahora se cancela y el botón vuelve a «Calibrar ruido».
- Las miniaturas de la carrera anterior se liberan al armar una nueva (antes se acumulaban en memoria).
- El CSV ya no repite la carrera en curso si ya está guardada en el historial (solo añade las vueltas posteriores al guardado, si las hay).

**Código y tests**
- Nuevo módulo de núcleo `js/session.js` con funciones puras: `upsertSession`, `unsavedLaps`, `capsInUse` y `savedIndex`. `speakText` (en `audio.js`) y `frameTime` (en `detector.js`) también son puras y exportadas.
- 18 tests nuevos (77 en total): voz, sesiones, base de tiempo, hora de las capturas y arranque y apagado de la cámara con un `getUserMedia` simulado.
- Datos guardados compatibles: sin cambios de formato (solo el campo opcional `at` en las capturas nuevas).

## 0.11.3 · 30 nov 2026
- El desbloqueo de audio de iPhone (sesión «playback», sonido silencioso, pista en bucle) se hacía en cada toque de la pantalla, cuatro veces por toque. Cada vez tocaba la sesión de audio, algo que en iOS puede cortar o atenuar con un fundido una voz que está sonando. Ahora se activa una sola vez y después solo se reanuda lo que el sistema haya suspendido.
- Falsa alarma corregida: «la voz no llegó a terminar en 4 s» ya no se da por fallo. Safari a veces no envía el evento de fin aunque la voz se oiga entera.
- «Probar voz» muestra un diagnóstico con tiempos: voz, velocidad, cámara, sesión de audio, y los eventos que ha notificado Safari (inicio, palabras, pausas, errores, fin).
- Interruptor de experimento: con `?sinaudio` en la dirección no se activa ningún truco de audio de iPhone, para comprobar si causan cortes en la voz.

## 0.11.2 · 30 nov 2026
- Nuevo deslizador «Velocidad de la voz» (0.6× a 1.6×), que se recuerda. Por defecto es 1.0×, la velocidad normal: hasta ahora iba fija en 1.15×, y en iPhone suena bastante más rápida de lo esperado.

## 0.11.1 · 30 nov 2026
- Nuevo desplegable «Voz» en Sonido y voz: lista las voces en español del dispositivo y recuerda la elegida («Automática» usa la primera es-ES, como antes). Útil si el sistema elige una voz que suena peor.
- El aviso de «La voz no suena» y «Probar voz» ahora dicen el motivo concreto: el error que da el navegador, o cuánto duró la voz frente a lo que debería durar.
- 8 tests nuevos de la voz.

## 0.11.0 · 30 nov 2026
Versión que cierra el refactor. Reúne el trabajo de las versiones 0.10.1 a 0.10.17 de abajo, que se probaron una a una en la vista previa, y reorganiza el código.
- **Estructura:** el código pasa de un `index.html` de 626 líneas con JS compactado a módulos ES en `js/` (un módulo por responsabilidad), CSS en `css/app.css` y `app.js` de 69 líneas. Sin build ni dependencias. El núcleo (lógica, estado, cámara, detección) no depende de la interfaz: se comunican con eventos.
- **Tests:** 48 tests con `node --test` (lógica de vueltas, estado y eventos, detección con fotogramas simulados, modo puerta, espera automática, almacenamiento, arranque) y `npm run check` para vigilar que no haya ciclos de importación ni núcleo que importe interfaz.
- **Batería:** espera automática de la cámara (ajustable), procesado a ~15 fps sin carrera armada, una sola lectura del vídeo por fotograma, OSD a 30 fps. Medido con `?debug`: leer el vídeo era el 94 % del coste y no depende de la resolución.
- **Cámara y puerta:** «Marcar puerta» (el scroll ya no se atasca sobre la imagen y un toque no pierde la puerta), imagen a todo el ancho en vertical, y arreglo de los márgenes negros al cambiar de resolución (Safari dibujaba el vídeo girado a 9/16).
- **Otros:** aviso fijo si la voz no suena y botón «Probar voz», recuperación de la cámara congelada, historial en tarjetas, botones, campos y desplegables con contraste, contador y borrado de capturas fiables.
- Datos guardados compatibles: sin cambios de formato.

## 0.10.17 · 30 nov 2026
- Margenes negros al cambiar de resolución: el diagnóstico `?debug` mostró que vídeo, recuadro y proporción eran correctos (540×960, 430×764, 0.5625) pero Safari dibujaba la imagen a 9/16 del recuadro, centrada (242×430): trata el vídeo girado como horizontal al encajarlo y luego lo gira. Pasa solo al cambiar el flujo en un elemento de vídeo ya usado. Ahora se crea un elemento nuevo en cada cambio de flujo, como en la primera activación.

## 0.10.16 · 30 nov 2026
- El contador de capturas ya no depende solo de la estimación del navegador (que tarda en actualizarse al borrar): muestra «N capturas · X MB» contadas de la propia base de datos y, aparte, lo que cuenta el navegador en total.
- «Vaciar todas las capturas» comprueba que no queda ninguna; si el borrado normal no funciona, borra y recrea la base entera. Si aun así falla, lo avisa en el botón (antes el error se tragaba en silencio).
- Las miniaturas liberan su memoria al borrar capturas.

## 0.10.15 · 30 nov 2026
- Nuevo botón «Marcar puerta». La puerta solo se dibuja arrastrando sobre la imagen en ese modo, que se cierra solo al terminar el arrastre (o con «✔ Listo»).
- Fuera del modo puerta, la imagen de la cámara deja pasar el scroll con el dedo: ya no se queda atascada y un pellizco o un toque no crean una puerta nueva.
- Un toque sin arrastrar en modo puerta cancela y conserva la puerta anterior (antes la reiniciaba al centro). Un segundo dedo se ignora.

## 0.10.14 · 30 nov 2026
- Al cambiar de resolución (mayor o menor) o de cámara, la imagen se quedaba dibujada al tamaño anterior, con márgenes negros. Ahora se reinicia el elemento de vídeo antes de conectar el nuevo flujo y la proporción del recuadro se toma de los datos de la cámara.
- `?debug` añade una línea con las medidas reales (vídeo, recuadro y proporción) para diagnosticar casos así.

## 0.10.13 · 30 nov 2026
- El recuadro de la cámara se ajusta a la proporción real del vídeo en cuanto cambia (resolución, orientación del móvil o cámara), sin depender de que Safari avise.
- En el móvil en vertical la imagen ocupa todo el ancho de la pantalla, sin las franjas negras laterales que dejaba el tope de altura. En horizontal y en escritorio se mantiene el tope del 78 % de alto.

## 0.10.12 · 30 nov 2026
- Espera automática de la cámara: si pasan unos minutos sin carrera armada, sin calibrar, sin arrastrar la puerta y sin tocar la pantalla, la cámara se apaga y se suelta el bloqueo de pantalla para ahorrar batería. Un toque sobre la imagen (o «Activar cámara») la reactiva.
- El tiempo se elige en «Pantalla y capturas»: Nunca, 1, 2, 3 (por defecto), 5 o 10 minutos. Nunca se apaga con la carrera armada.

## 0.10.11 · 30 nov 2026
- Nueva calidad de cámara «540p · 60 fps (ahorra batería)»: procesa un 44 % menos de píxeles que 720p.
- El diagnóstico `?debug` descompone «LEE» en tres partes: copia del vídeo, puerta y filtro global.

## 0.10.10 · 30 nov 2026
- Menos CPU y batería: el diagnóstico `?debug` mostró que leer el vídeo era el 94 % del coste de un fotograma (13.6 de 14.5 ms en iPhone). Ahora el vídeo se copia una sola vez por fotograma a un lienzo intermedio y de ahí salen la puerta, el filtro global y las capturas, en lugar de hasta tres copias.

## 0.10.9 · 30 nov 2026
- Diagnóstico de rendimiento: si la dirección acaba en `?debug`, el OSD añade una línea amarilla con el coste medio, en ms, de cada fase del fotograma (lee el vídeo, búfer de capturas, comparación, lógica y dibujo). Sin `?debug` no se ve nada.

## 0.10.8 · 30 nov 2026
- Menos CPU y batería con la cámara encendida: sin carrera armada, sin calibración y sin captura en curso se procesan unos 15 fotogramas por segundo en lugar de 60. Al armar vuelve a procesar todos.
- El búfer de capturas (que copiaba el vídeo a un lienzo en cada fotograma) solo trabaja con la carrera armada y las capturas activas, y ya no reasigna el tamaño del lienzo cada vez.
- El OSD se redibuja como máximo 30 veces por segundo y a una resolución máxima de 2×. El medidor y el crono se actualizan 20 veces por segundo.
- Los fps del OSD siguen siendo los de la cámara (se cuentan todos los fotogramas). Nuevo: el OSD muestra el coste medio por fotograma en milisegundos.

## 0.10.7 · 30 nov 2026
- Botones, campos de texto y desplegables con borde claro (contraste 4.6:1; antes 1.4:1) y fondo propio: ya se distinguen del fondo.
- Una acción principal por momento: «Activar cámara» antes de encender, «Armar» con la cámara lista, «Parar» en rojo con texto oscuro legible.
- Los botones desactivados llevan borde discontinuo y una nota que dice por qué (activa la cámara).
- Desplegables con título destacado y flecha que gira; los desplegables de selección con flecha propia.
- «Borrar» y «Vaciar capturas» en rojo contorneado. Mejor respuesta al tocar. Casillas de 24 px. Etiquetas de 14 px.

## 0.10.6 · 30 nov 2026
- Si la imagen de la cámara se congela, la app lo detecta: a los 2 s reintenta reproducir y a los 5 s reinicia la cámara. La carrera sigue armada y los pases se conservan.
- Un error en un solo fotograma ya no deja la detección, el OSD y el contador parados para siempre.
- El vídeo pausado por el sistema (aviso, llamada, bloqueo breve) se reanuda al volver o al desmutearse la cámara.

## 0.10.5 · 30 nov 2026
- Si la voz no suena (modo silencio del iPhone, sin volumen o sin voz en español), aparece un aviso fijo arriba con lo que hay que revisar. Se oculta solo cuando la voz vuelve a sonar.
- «Probar voz» dice si la voz funciona o no, en vez de mostrar datos técnicos.

## 0.10.4 · 30 nov 2026
- «Probar voz» muestra un diagnóstico visible: número de voces, voz elegida, eventos de la voz y tipo de sesión de audio.

## 0.10.3 · 30 nov 2026
- La voz que canta los tiempos ya no se pierde en Safari y Chrome: no cancela y habla seguido, reanuda el motor y elige una voz en español.
- Nuevo botón "Probar voz" en Sonido y voz. Si el navegador no reproduce la voz, avisa de qué revisar.

## 0.10.2 · 30 nov 2026
- El historial ya no se corta en pantallas estrechas: cada sesión es una tarjeta con fecha, piloto, vueltas, mejor, media y los botones Capturas, PDF y Borrar siempre visibles.
- Los ajustes están agrupados en Detección (abierto), Sonido y voz, y Pantalla y capturas. El piloto queda junto a la cámara.
- Las tablas que no caben se desplazan en horizontal en vez de cortarse, y las miniaturas se reducen en móviles estrechos.

## 0.10.1 · 30 nov 2026
- Deshacer un pase ya no hace que el siguiente pase real se ignore por la vuelta mínima.
- El aviso de "disparos ignorados" se borra al armar una carrera nueva.
- Menos trabajo por fotograma: la capa de dibujo ya no se redimensiona en cada fotograma y el estado de cabecera se refresca 10 veces por segundo.

## 0.10.0 · 28 nov 2026
- Botón "Descargar PDF": informe con piloto, fecha, resumen (vueltas, mejor, media, total), tabla de vueltas y las capturas de cada pase. También desde cada sesión del historial.
- El historial guarda ahora los pases completos para poder rehacer el informe.

## 0.9.0 · 28 nov 2026
- Versionado de la app: número de versión en la cabecera, sección "Novedades" y este changelog.

## 0.8.0 · 28 nov 2026
- Pellizco con dos dedos para cambiar el tamaño de la cámara flotante (recuerda el tamaño).
- La cámara arranca sola al abrir la app si el navegador ya tiene el permiso concedido.

## 0.7.0 · 28 nov 2026
- La cámara flotante se puede arrastrar con el dedo y recuerda su posición.

## 0.6.1 · 28 nov 2026
- Si el navegador o el sistema cortan la cámara, la app lo detecta, para la carrera sin perder las vueltas y deja reactivarla con un toque.

## 0.6.0 · 28 nov 2026
- Cámara flotante en miniatura (con OSD) al hacer scroll por los ajustes; un toque vuelve arriba.

## 0.5.0 · 28 nov 2026
- Vercel Web Analytics (visitas, países, dispositivos).

## 0.4.2 · 28 nov 2026
- Arreglo del sonido en móvil: audio activado en el primer toque y compatible con el interruptor de silencio del iPhone.

## 0.4.1 · 28 nov 2026
- Ajustes del OSD: sin "+0.00" en empates; aviso de la puerta centrado y oculto si ya hay puerta marcada.

## 0.4.0 · 28 nov 2026
- OSD estilo Betaflight sobre la cámara: vuelta, crono, mejor, última, media, fps y % de movimiento.

## 0.3.0 · 28 nov 2026
- Capturas de cada pase (5 fotogramas) guardadas en el navegador, visor y "Quitar pase (falso)".
- Detección más fina para drones pequeños y rápidos, y calibración de ruido.
- Selector de cámara y calidad (720p/1080p, 30/60 fps).
- Sonido en cada paso por meta: 4 tipos, volumen, sonido de mejor vuelta.
- Pantalla completa (Android) e instalable como app (iPhone, pantalla de inicio).

## 0.2.0 · 28 nov 2026
- Visor de cámara más grande y con la proporción real del vídeo (vertical u horizontal).

## 0.1.1 · 28 nov 2026
- Mensajes claros al pedir el permiso de cámara y cuando falla.

## 0.1.0 · 28 nov 2026
- Primera versión: detección por puerta con la cámara, vuelta mínima, registro de vueltas, voz, historial y CSV.
