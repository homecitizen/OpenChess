# Decisiones

## Extensión con análisis integrado · 2026-12-06

- El usuario solicita terminar una partida y analizarla con un clic. La versión 1.1 incluye una copia de la app, Stockfish WASM y ECO dentro de cada extensión. Por defecto abre su propio app/index.html y no requiere servidor, publicación ni configurar una URL. La URL alternativa anterior sigue siendo compatible y se puede borrar desde opciones.
- El botón requiere señales visibles de final y se retira al detectar otra partida activa. Se observan cambios en el mismo /play/online, además de enlaces de archivo y navegación SPA. La instalación en el navegador sigue siendo un paso inicial necesario.
- Para evitar el retraso de publicación y los bloqueos Cloudflare de la API, se leen primero las jugadas ya renderizadas. Chess.js valida SAN y figurines, numeración desde 1 y continuidad. Se comprueba el tablero final si está disponible. Sin tablero se exige una posición terminal. Las secuencias incompletas no se envían como partidas completas. Si no puede validarse la lista se conserva la alternativa por enlace y usuario. Si también falla, se requiere PGN.
- Los nombres solo se asignan con colores explícitos. El orden de los jugadores en la página puede estar invertido por la orientación del tablero, por lo que se usan Blancas/Negras como alternativa.
- El content script incluye chess.js para reglas, y Stockfish se ejecuta en la nueva pestaña de análisis. CSP permite wasm-unsafe-eval para el motor local. Se conserva solo el permiso storage y los content scripts de chess.com.
- Los ZIP incorporan archivos anidados y las licencias. Ocultamos enlaces de instalación y bookmarklet dentro de la app de extensión, donde ya no son necesarios.
- Build, lint, 25 tests unitarios/integración y 22 E2E pasan con el nuevo paquete. Web-ext informa cero errores y 11 advertencias del analizador estático al incluir la app completa: diez asignaciones innerHTML en plantillas y una limitación del analizador en el cargador minificado original de Stockfish. Los campos externos de las plantillas se escapan con escapeHtml o se escriben con textContent/value. Son advertencias que habrá que justificar en una revisión de tienda, no una publicación o firma ya realizada.
- Verificación ampliada en perfiles aislados Chrome/Firefox. El fixture pasa de activa a terminada sin cambiar de URL, muestra un solo botón, reconoce un caballo como icono, abre la app incluida y completa análisis a profundidad 16 con toda la API bloqueada. El botón desaparece al comenzar otra partida. La verificación utiliza fixtures del DOM y no una partida en una cuenta real de Chess.com. El DOM de terceros puede cambiar.

Las decisiones históricas de URL obligatoria y extensión como lanzador quedan sustituidas por este apartado.

- 2026-12-06: repositorio inicialmente vacío. Vite + TypeScript sin framework y Chessground para mantener un build estático pequeño. Interfaz propia en español, sin recursos visuales de chess.com.
- Stockfish npm, WASM lite de un solo hilo, MultiPV 3 y profundidad 16 por defecto. No requiere SharedArrayBuffer ni cabeceras COOP/COEP, compatibles con GitHub Pages. Se fijará la versión en package-lock.json y se copiarán binarios y licencia al build.
- Las evaluaciones almacenadas son siempre desde blancas; UCI habla desde quien mueve. Las tablas reglamentarias prevalecen sobre la evaluación del motor. Se conserva el historial UCI para repeticiones.
- Las categorías son heurísticas transparentes, no una réplica del algoritmo propietario de chess.com. Todos los umbrales viven en classification/config.ts. Brillante exige evidencia material legal y confirmación de línea; no basta con mover una pieza a una casilla atacada.
- Precisión tipo Lichess: fórmula pública por jugada y combinación de media ponderada por volatilidad y media armónica. Se documentarán las diferencias de implementación.
- Los enlaces no permiten resolver directamente el PGN mediante la API pública documentada: la app ofrece búsqueda por usuario/mes; la extensión pasa contexto visible y la app consulta archivos públicos. Nunca se usarán endpoints privados.
- Las explicaciones son reglas deterministas. Se expondrá explainMove(position, move, bestLine) y un adaptador opcional; no se enviarán partidas ni claves a terceros por defecto.
- Se creará una extensión MV3 con variantes Chrome/Firefox, sin motor en chess.com, y un bookmarklet configurable para la URL real del despliegue. No hay un alojamiento publicado que pueda asumirse.
- Stockfish fijado a 19.0.1. Cada búsqueda usa Hash limpio; si la jugada real no está entre las tres PV se evalúa con searchmoves a la misma profundidad. No se comparan directamente los scores de raíz y de una búsqueda hija con horizonte distinto. Se guarda además el análisis de todas las posiciones para navegar.
- Brillante no excluye automáticamente una jugada que descubre mate: la ventaja trivial se comprueba en la segunda opción. Exigir win% <90 en la mejor evaluación descartaría los sacrificios tácticos correctos que fuerzan mate. La evidencia de sacrificio debe persistir tras la respuesta propia; Bxh7+ entrega dos puntos netos (alfil menos peón), no tres.
- La profundidad real de un mate puede ser menor a la solicitada. Se muestra en cada posición. Las evaluaciones terminales llevan signo del ganador; el UI muestra 1–0/0–1 en vez de una distancia ficticia al mate.
- La precisión es tipo Lichess con media armónica y media ponderada por volatilidad, sin prometer igualdad con Lichess ni chess.com. Las diferencias están en README.
- Firefox MV3 usa background scripts y versión mínima 142 (incluye compatibilidad de data_collection_permissions). Chrome usa service worker. Se configura la URL de la app una vez, porque no existe despliegue remoto suministrado. El bookmarklet deriva la URL del despliegue actual.
- Los tests de API usan respuestas deterministas; se comprobó además la API real de erik/2024/01: HTTP 200, CORS *, 81 partidas. No se usan endpoints de callback ni scraping.
- Las pruebas de navegador requieren ejecutarse fuera del sandbox de red local, que bloquea sockets a 127.0.0.1. No cambia el comportamiento de la app.
- Verificados ambos PGN con Stockfish real a profundidad 16: Morphy 98,4 / rivales 79,9; pastor blancas 89,3 / negras 16,9. Se guardan scores, etiquetas y pérdidas por jugada en verification/. Las cifras varían si se cambia la profundidad o el motor.
- Se sustituyó la selección ECO manual inicial por 3.865 aperturas / 7.982 posiciones de lichess-org/chess-openings (CC0), fijadas al SHA de eco-source.json. Los FEN se generan fuera del navegador para evitar miles de reproducciones PGN al abrir. Los prefijos heredan el nombre ya alcanzado. El libro no prevalece si hay mate: la base también contiene trampas como el mate del loco. Versión de caché incrementada a 2.

## Cierre verificado · 2026-12-06

El usuario reanudó el trabajo tras la pausa. Se completaron la instalación real de Firefox, la revisión visual del análisis terminado y la optimización del libro ECO.

### Decisiones al reanudar

- Firefox se instala temporalmente en un perfil aislado mediante su RDP local: getRoot → addonsActor → installTemporaryAddon. El test consulta los targets de la extensión, descarta el documento vacío del depurador y configura su API browser.storage desde el contexto real. Los clics en chess.com y el análisis posterior se prueban con Playwright. No se toca ningún perfil ni preferencia del usuario y no se desactiva la firma de extensiones. Chrome configura su URL por la página de opciones. Las páginas internas de Firefox no se instrumentan con Playwright.
- El libro ECO se divide en cinco grupos A–E, derivados de eco.json por prepare-openings.mjs. Se regeneran al actualizar la fuente y antes de dev/build. Un test comprueba igualdad completa de posiciones y etiquetas. El algoritmo y los informes de precisión no cambian.
- El núcleo y el libro se importan al analizar, después de consultar IndexedDB. El JavaScript inicial baja de ~1,2 MB a ~110 KB (~40 KB gzip). Ningún chunk supera 350 KB y desaparece el aviso de Vite. La caché evita las descargas del libro y del motor.
- La cancelación deja de esperar una importación lenta inmediatamente; los errores posteriores quedan observados sin sobrescribir el estado cancelado. El manifiesto del motor también recibe AbortSignal. Si falla la descarga del núcleo o del libro se muestra un error en español con instrucciones para recargar.
- Las capturas esperan a que terminen las animaciones del tablero, para inspeccionar posiciones reales sin piezas a medio movimiento.

### Verificación final

- Build y lint pasan, sin avisos de tamaño de Vite.
- 25 tests unitarios/integración pasan: Stockfish WASM real en Node, perspectivas, MultiPV, búsquedas restringidas, mates fallados, sacrificio de Morphy, repeticiones, cancelación y fidelidad de los fragmentos ECO.
- 22 casos E2E pasan, sin omisiones: app y extensiones reales en Chromium/Firefox, WASM, caché, red lenta/error de descarga, importación API/fragmento, navegación, gráfica, cancelación, móvil/escritorio, piezas, variantes, subpromoción, bookmarklet y hosting en /chess-analyzer/.
- Firefox: instalación temporal confirmada y manifiesto sin avisos; web-ext lint 10.9.0 sin errores ni avisos. La configuración de la prueba usa la API real de la extensión; la página de opciones se cubre en Chrome y sus fuentes son compartidas.
- Se inspeccionaron visualmente las capturas del análisis terminado en escritorio y móvil. Se guardan en test-results/ al ejecutar E2E.
- Los dos PGN se volvieron a analizar a profundidad 16: Morphy 98,4 / rivales 79,9; pastor blancas 89,3 / negras 16,9. Informes completos en verification/.

### Entrega y límites

- No quedan tareas obligatorias de implementación o verificación pendientes. Las etiquetas especiales son heurísticas transparentes; la precisión y la fuerza del motor tienen los límites descritos en README.
- Los enlaces sin contexto requieren el usuario de un jugador porque la API pública no resuelve IDs directamente. La extensión y el bookmarklet aportan el contexto visible cuando está disponible.
- Se entregan carpetas y ZIP Chrome/Firefox en dist/extension/, más el build estático completo en dist/. La URL del despliegue se configura una vez en la extensión.
- No se ha creado un remoto, publicado GitHub Pages ni firmado extensiones en tiendas: el encargo solicita una app desplegable e instrucciones, y no aporta un destino de publicación. README y el workflow permiten hacerlo posteriormente.

### Comandos

```powershell
npm run dev
npm run lint
npm test
npm run build
npm run test:e2e
```

E2E requiere acceso a sockets locales; en este entorno hay que usar la ejecución permitida fuera del sandbox de red. No iniciar suites E2E simultáneas: comparten test-results/.

## Revisión visual y Safari · 2026-12-06

- Se adoptan los tonos carbón/verde y la distribución de las capturas del usuario: tablero de madera a la izquierda; resumen y revisión en el panel derecho. Las diez categorías permanecen en la pestaña Resumen y no en un bloque al pie. En móvil se apila el panel para conservar un tablero usable.
- Se mantiene Chessground con piezas Cburnett de licencia abierta; la madera se genera con SVG procedural propio. No se descargan ni incluyen los recursos propietarios de Chess.com. No se promete una copia exacta de sus piezas ni sus clasificaciones.
- La pestaña Jugadas muestra icono y nombre por movimiento. La tarjeta superior añade SAN, tipo, evaluación y mejor alternativa. Un distintivo sobre la casilla de llegada respeta el giro del tablero; se oculta al probar variantes sin evaluar. La gráfica usa puntos con los colores de clasificación.
- Al finalizar se oculta el importador, recuperable mediante Importar partida. Resumen es la vista inicial; Empezar revisión y la navegación abren Jugadas.
- Evaluación, reglas, umbrales, precisión y caché del motor no cambian. El trabajo ocurre en la CPU local mediante WASM/Worker, sin servidor de análisis ni sincronización entre dispositivos.
- Se añade un paquete fuente Safari MV3 (background scripts/module) y un script de conversión para macOS/Xcode, compatible con el nombre actual safari-web-extension-packager y el anterior converter. La firma, instalación y ejecución real en Safari quedan pendientes de un Mac: este entorno Windows no permite verificarlas. Se documenta ese límite explícitamente; el ZIP no se anuncia como una app de Mac instalable.
- Durante la comprobación en el Brave del usuario se detectó la ruta /analysis/game/live/{id}/review. Se normaliza al enlace público canónico y se añade una regresión unitaria y E2E, conservando el filtro de partidas terminadas.
- Verificación: build y lint pasan; 26 unitarios/integración pasan; 22 E2E pasan en Chromium/Firefox y se repiten los dos casos de extensión tras corregir la ruta /review. Capturas de Resumen, Jugadas y móvil inspeccionadas. Extensión 1.2.0 recargada en el Brave del usuario.

## Partidas recién terminadas · extensión 1.2.1 · 2026-12-06

- Fallo observado en Brave: la lectura de la lista de jugadas no produjo un PGN válido, la app recurrió a la API pública y esta búsqueda no encontró la partida. Se comprobó después que el PGN completo estaba disponible en Compartir → PGN. Una consulta posterior a la API ya incluía la partida; no se atribuye el fallo inicial a un retraso o caché específicos sin evidencia.
- Se incorpora la exportación oficial como alternativa automática antes de recurrir a la API. Se abre la interfaz Compartir, se selecciona PGN, se valida la secuencia con chess.js y, cuando existe, el encabezado Link debe coincidir con la partida actual. Se ignoran campos ocultos, inválidos o de otra partida y se cierra únicamente el diálogo abierto por la extensión. No se utilizan endpoints privados, descargas ni el portapapeles.
- Se admiten también los enlaces actuales /game/{id}, además de /game/live/{id} y sus rutas de revisión. No se modifica la prohibición de analizar partidas en curso.
- La espera de exportación está acotada a seis segundos; un cambio de URL o de estado de la partida cancela esa importación. Se conserva la API pública como última alternativa y el error explica cómo acceder al PGN manualmente.
- Build y lint pasan. 27 pruebas unitarias/integración y 22 E2E pasan. La nueva regresión abre Compartir → PGN con la API totalmente bloqueada y una lista de jugadas ausente, tanto en Chromium como en Firefox. La versión 1.2.1 se ha recargado en el Brave del usuario y su partida real se ha importado automáticamente con 55 medias jugadas, iniciando Stockfish a profundidad 16.
- Comprobación final en el Brave real: «Análisis completo · 55 medias jugadas · profundidad 16. Guardado en este dispositivo». El resultado queda abierto para el usuario.
