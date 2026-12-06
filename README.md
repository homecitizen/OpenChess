# OpenChess

Analizador gratuito de partidas de ajedrez: Vite + TypeScript, chess.js, Chessground y Stockfish 19 WASM. Web completamente estática, sin registro, servidor ni suscripción. Interfaz propia e independiente; no está afiliada ni respaldada por chess.com o Lichess.

## Ejecutar en local

Requiere Node.js 22.12+ (o 24/26) y npm.

```bash
npm ci
npm run dev
```

Abre la dirección que muestra Vite, normalmente <http://127.0.0.1:5173/>. `predev` copia automáticamente el motor desde npm. No abras `index.html` con `file://`: WASM y Workers necesitan HTTP(S).

```bash
npm run build
npm run preview
```

El resultado en `dist/` es autónomo: JavaScript, CSS, Worker, WASM (~1,8 MB), licencia y extensiones descargables. No usa fuentes, imágenes ni scripts de CDN. El análisis de PGN funciona sin conexiones externas una vez descargados los recursos. No hay un service worker de instalación/offline.

## Uso

1. **PGN:** pega una partida estándar o carga uno de los dos ejemplos incorporados. Admite cabeceras, comentarios, variantes PGN y posiciones iniciales FEN; se analiza la línea principal.
2. **Usuario:** introduce un usuario de chess.com y mes. Si dejas el mes vacío, usa el último archivo publicado. Elige una partida de la lista.
3. **Enlace:** pega un enlace de partida terminada, el usuario de uno de los jugadores y, opcionalmente, el mes. La API pública no tiene búsqueda documentada por ID. Sin mes, la app recorre los archivos del usuario en orden descendente, secuencialmente y con cancelación. Un enlace desnudo no permite deducir el jugador: la interfaz lo explica y permite introducirlo. No se usan endpoints privados ni proxies.
4. Elige profundidad (8–24; **16 por defecto**) y pulsa **Analizar partida**. El progreso cuenta posiciones evaluadas y jugadas clasificadas; cada posición puede tardar de forma diferente. Cancelar destruye el Worker y no guarda un análisis incompleto.
5. Navega con la lista, gráfica, botones o **← → Inicio Fin**. La flecha verde muestra la mejor continuación **de la posición visible**. El detalle de la jugada muestra la alternativa **de la posición anterior**. Puedes girar el tablero, ocultar la flecha o probar variantes legales arrastrando/clicando piezas; las variantes manuales quedan marcadas **sin evaluar**, con botón para regresar. La promoción permite elegir dama, torre, alfil o caballo.
6. El resumen muestra precisión de cada jugador y las diez categorías. Descarga el análisis completo como JSON. Hasta 20 análisis completos se guardan en IndexedDB, indexados por PGN, profundidad, motor y versión de las reglas. «Cómo funciona → Borrar caché» los elimina. Si el almacenamiento está bloqueado, el análisis funciona en memoria y lo comunica.

## Cómo se calcula

El motor usa UCI en un Web Worker dedicado, variante **Stockfish 19.0.1 lite-single**, un hilo, Hash 32 MB y **MultiPV 3**. No requiere SharedArrayBuffer ni cabeceras COOP/COEP, que GitHub Pages no permite configurar. La variante lite incluye una red neuronal menor y es menos fuerte que la versión completa; la profundidad finita nunca garantiza la verdad absoluta.

- Se evalúan las N+1 posiciones, conservando el FEN inicial y todo el historial UCI para reconocer repeticiones. Se guarda cp/mate, profundidad realmente alcanzada, mejor jugada y hasta tres líneas legales. Solo se aceptan evaluaciones exactas, sin `lowerbound`/`upperbound`, del mismo nivel de profundidad completo.
- Toda evaluación almacenada está normalizada **desde blancas**. Antes de medir una jugada se convierte a la perspectiva del jugador que mueve. Los mates se convierten en 100%/0%; las tablas reglamentarias en 50%. Las posiciones terminales se resuelven con chess.js, incluso repetición, regla de 50 movimientos y material insuficiente.
- Si la jugada realizada está en MultiPV, se usa su evaluación en la raíz. Si no está, se hace una búsqueda adicional `searchmoves` a la misma profundidad, limpiando Hash entre búsquedas. Así no se resta una evaluación del rival con el signo incorrecto ni se comparan directamente búsquedas de profundidad distinta antes/después. El horizonte y el modo de búsqueda aún pueden producir pequeñas discrepancias; la pérdida negativa se limita a cero.
- Probabilidad blanca: `win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`. La pérdida es `max(0, win%Mejor - win%Realizada)` desde quien mueve, en puntos porcentuales, **no centipeones**. La gráfica representa esa probabilidad derivada de la evaluación, con cp/mate en sus puntos.
- Precisión por jugada: `clamp(103.1668 * exp(-0.04354 * pérdida) - 3.1669, 0, 100)`. La precisión del jugador promedia la media armónica y la media ponderada por volatilidad (desviación en ventanas de 2–8 posiciones, peso 0,5–12). Es una fórmula **tipo Lichess**, no una reproducción exacta de su código/versiones, ni del CAPS de chess.com. Incluye las jugadas de libro. Ver [modelo público de Lichess](https://lichess.org/page/accuracy).

Todos los umbrales de clasificación están en [`src/classification/config.ts`](src/classification/config.ts). Las reglas se aplican en orden y son auditables:

| Categoría | Regla |
| --- | --- |
| Libro | FEN presente en la base ECO local y pérdida ≤3 pp, sin mate en las evaluaciones; no oculta errores demostrados ni mates de trampas catalogadas. |
| Miss | Tras error rival ≥7 pp, se pierde un mate o una oportunidad de al menos 7 pp, con ganancia táctica ≥150 cp o evaluación ganadora ≥75%. |
| Blunder | Pérdida >15 pp. |
| Error | Pérdida >7 y ≤15 pp. |
| Imprecisión | Pérdida >3 y ≤7 pp; también mate forzado perdido conservando gran ventaja. |
| Brillante | Pérdida ≤1 pp; sacrificio aceptado y sostenido de al menos 2 puntos materiales en la PV, compensación ≥45%, y la segunda alternativa no es ya trivialmente ganadora (90%). |
| Genial | Primera opción con separación ≥12 pp frente a la segunda y cambio de banda de resultado (25%/75%) o conservación exclusiva de mate. Requiere alternativa: una jugada legal forzada no basta. |
| Mejor | Primera opción restante del motor. |
| Excelente | Otra jugada con pérdida ≤1 pp. |
| Bueno | Otra jugada con pérdida ≤3 pp. |

«Sacrificio real» exige que la línea acepte material en los primeros cuatro plies y que la pérdida persista tras la respuesta del sacrificante, o concluya en mate. Un intercambio con recaptura inmediata, una pieza meramente atacada y una jugada mala no cuentan. Para evitar excluir sacrificios que **descubren** un mate, se comprueba la ventaja trivial de la segunda opción, no el mate de la jugada hallada. Esto sigue siendo conservador: un sacrificio que el motor rehúsa o que queda fuera de su PV puede no recibir la etiqueta.

La base [`src/data/eco.json`](src/data/eco.json) incluye **7.982 posiciones de 3.865 aperturas** de [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), bajo CC0. Reconoce FEN, prefijos y transposiciones. Se genera fuera del navegador; las posiciones intermedias heredan el nombre de la apertura ya alcanzada, no de una variante futura. La revisión exacta y procedencia están en `src/data/eco-source.json`. El build y la app no consultan ningún servicio de aperturas. Para actualizar deliberadamente: `npm run update:openings`; para reproducir, define `OPENINGS_REVISION` con el SHA de ese archivo. Los nombres de esta fuente están en inglés. No toda jugada teórica está en la base y el motor puede rechazar variantes dudosas.

El build divide el libro en cinco archivos por grupos A–E, comprobados contra la fuente completa, y los descarga al iniciar un análisis nuevo. La interfaz inicial carga unos **110 KB de JavaScript (~40 KB gzip)**. Recuperar un análisis de IndexedDB evita descargar tanto el libro como el motor. La cancelación libera la interfaz incluso si la descarga de aperturas está esperando; si falla, se explica cómo reintentar.

## Un clic desde chess.com

`npm run build` genera:

- `dist/extension/chrome/` y `dist/extension/chrome.zip`.
- `dist/extension/firefox/` y `dist/extension/firefox.zip`.

También puedes descargar los ZIP desde «Cómo funciona» en la app compilada. En el servidor de desarrollo esos ZIP aún no existen: ejecuta build y preview para descargarlos.

**Chrome / Edge:** abre `chrome://extensions` o `edge://extensions`, activa modo desarrollador, «Cargar descomprimida» y selecciona `dist/extension/chrome`. La extensión incluye la app, Stockfish y el libro ECO. Al finalizar una partida aparece **Analizar gratis** y un clic abre su análisis automáticamente. Funciona sin servidor local ni URL publicada. Si ya tenías una versión anterior con una URL configurada, deja ese campo vacío y guarda para usar la app incluida.

**Firefox:** abre `about:debugging#/runtime/this-firefox`, «Cargar complemento temporal» y selecciona `dist/extension/firefox/manifest.json`. Incluye la misma app y abre el análisis con un clic al terminar. Es MV3 con background script (Firefox), mientras Chrome usa service worker. La instalación temporal desaparece al cerrar Firefox. Para distribución permanente requiere firma/publicación en AMO; no se ha publicado en tiendas.

La extensión 1.2.1 detecta señales visibles de final de partida, incluso en `/play/online` sin cambiar de URL. Lee las jugadas ya renderizadas y valida su secuencia con chess.js. Comprueba numeración completa y legalidad, y exige un final reglamentario o coincidencia con las piezas del tablero para evitar analizar una lista parcial. Reconoce figurines de piezas. Envía el PGN a la app incluida por fragmento y comienza el análisis automáticamente, también si la API pública está bloqueada o aún no ha publicado la partida. Si no puede validar las jugadas, abre automáticamente Compartir → PGN, lee y valida la exportación oficial, comprueba el ID de la partida y cierra ese diálogo. Si tampoco está disponible, utiliza el enlace y el jugador en la API pública. El DOM de terceros puede cambiar y, si ninguna vía funciona, habrá que importar el PGN. Se adapta a navegación SPA, evita duplicar el botón y lo retira al comenzar otra partida.

Solo pide `storage` y acceso de content script a chess.com. Stockfish se ejecuta en la pestaña de análisis de la extensión. La CSP permite `wasm-unsafe-eval` para el motor WASM. Opcionalmente puedes elegir una URL HTTPS o localhost en opciones para utilizar una app alojada en otro destino. Dejarla vacía restablece la app incluida.

**Bookmarklet:** en la app abre «Cómo funciona» y arrastra el enlace **Analizar gratis** a tu barra de marcadores. Está generado con la URL del despliegue actual. Después abre una partida terminada de chess.com y pulsa el marcador. En navegadores que impidan arrastrar, crea un marcador y pega su URL `javascript:` copiada del enlace. Algunos navegadores/políticas CSP bloquean bookmarklets: utiliza la extensión o pega PGN. No hay que editar una URL ficticia en el código.

## Apariencia y revisión

Interfaz de tonos oscuros y tablero de madera generado localmente. Las piezas Cburnett son de código abierto; no son los recursos gráficos de Chess.com. En escritorio, el panel **a la derecha del tablero** tiene dos pestañas: **Resumen** muestra precisión y las diez categorías para ambos jugadores; **Jugadas** muestra la clasificación de cada movimiento, la explicación de la jugada seleccionada, la mejor alternativa y las líneas del motor. El distintivo de la jugada aparece también sobre su casilla de llegada y la gráfica tiene puntos de colores. En móvil el panel se adapta debajo del tablero. «Importar partida» vuelve a abrir el formulario tras analizar.

El análisis se calcula en la CPU de **tu ordenador**, dentro de un Web Worker WASM del navegador. No se envían posiciones a una nube. La API pública solo se consulta cuando hace falta importar la partida. La caché permanece en ese navegador/dispositivo, sin sincronización entre Windows y Mac.

## Safari en Mac (preparado, pendiente de verificar en macOS)

El MacBook Air M4 puede ejecutar la app web y Stockfish WASM local. La carpeta de Chrome/Brave no se instala directamente en Safari. El build genera `dist/extension/safari/` y `safari.zip`, con manifiesto específico y la misma app incluida. Son **fuentes para empaquetar**, no una extensión firmada o una app de Mac lista para instalar.

En el Mac, con Node y **Xcode completo** instalados:

```bash
npm ci
npm run build
bash scripts/package-safari.command
```

El script utiliza `safari-web-extension-packager` (o el nombre anterior `safari-web-extension-converter`, según Xcode), crea `safari-project/` sin sobrescribir proyectos existentes y lo abre en Xcode. Elige el destino macOS y ejecuta la app contenedora. Después activa OpenChess en **Safari → Ajustes → Extensiones**, autorizando su acceso a Chess.com. Para pruebas sin firma sigue la configuración de desarrollo de Apple; para distribución habitual hay que firmar/empaquetar la app. Esta conversión y el flujo de Stockfish dentro de Safari necesitan comprobarse en un Mac: aquí solo se han probado Chromium/Brave y Firefox. Como alternativa inmediata, el mismo paquete Chrome funciona en Brave para Mac.

Referencias: [empaquetado oficial de Apple](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari), [ejecutar y probar una extensión Safari](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

## Explicaciones y LLM opcional

[`explainMove(position, move, bestLine)`](src/explanations/explain.ts) genera texto local basado en evidencia: mate en N, pérdida de material en la PV, horquilla de caballo verificable y casillas atacadas alrededor del rey. Muestra la jugada correcta y la continuación. Son explicaciones básicas, no un entrenador estratégico.

El mismo módulo exporta `ExplanationProvider` y `explainWithProvider`. Puedes implementar un proveedor opcional que reciba FEN, jugada y PV verificados y una API key propia, pasada explícitamente en cada llamada. No se incluye UI de LLM ni se guarda/transmite ninguna clave; el análisis completo funciona gratis. Cualquier integración debe ser optativa, considerar el CORS del proveedor y no alterar las evaluaciones del motor.

## Verificación

```bash
npm run lint
npm test
npm run build
npm run verify:examples
npx playwright install chromium firefox
npm run test:e2e
```

- Unitarios: probabilidades, perspectivas, mates, umbrales, libro y transposiciones, sacrificios, PGN y errores/importación de API.
- Integración: **Stockfish WASM real en Node**, tres PV legales, búsqueda restringida, mate del loco, triple repetición y cancelación. Usa el mismo binario npm que el navegador.
- Ejemplos: `examples/scholars-mate.pgn` y `examples/opera.pgn`. `verify:examples` guarda informes auditables en `verification/*.json` y comprueba coherencia, mates finales y límites de las métricas. Profundidad 12 por defecto para un chequeo rápido; para 16 usa `VERIFY_DEPTH=16 npm run verify:examples` en bash, o `$env:VERIFY_DEPTH='16'; npm run verify:examples` en PowerShell.
- E2E Chromium/Firefox: Worker WASM real, caché IndexedDB tras recarga, navegación, gráfica, errores, cancelación, importación por API/fragmento con respuestas deterministas, y capturas móvil/escritorio en `test-results/`. Se ejecutan sobre el build de producción, no sobre mocks del motor.

Estado verificado el 2026-12-06: **27 tests unitarios/integración y 22 E2E pasan, sin omisiones**. Ambas extensiones se instalan de verdad en perfiles aislados y completan botón → importación → análisis automático → navegación SPA. Chrome configura la URL mediante su página de opciones; Firefox utiliza su API `browser.storage` desde el contexto real de la extensión, instalada temporalmente mediante RDP (el mismo protocolo de desarrollo que usa web-ext). Playwright no controla sus páginas internas `moz-extension://`, por eso esa preparación se hace mediante RDP, solo en el perfil de pruebas. El paquete Firefox valida con `npx --yes web-ext lint --source-dir dist/extension/firefox --no-input` sin errores (la versión 1.1 genera 11 advertencias estáticas por las plantillas HTML escapadas y el cargador de Stockfish, documentadas en DECISIONS.md). Las pruebas también cubren subpromoción, variantes locales, bookmarklet, hosting bajo subcarpeta, carga diferida de ECO, caché sin libro descargado, errores de red y cancelación de descargas. Se inspeccionaron capturas del análisis terminado en escritorio y móvil. Decisiones y resultados en [`DECISIONS.md`](DECISIONS.md).

## GitHub Pages

1. Sube este repositorio completo (incluye código y licencia) a GitHub.
2. En **Settings → Pages → Build and deployment**, elige **GitHub Actions**.
3. El workflow [`pages.yml`](.github/workflows/pages.yml) verifica lint/tests, construye y publica `dist/` al hacer push a `main` o `master`, o manualmente. El repo puede llamarse como quieras: Vite usa `base: './'` y el Worker/fragmentos respetan subcarpetas.
4. Si prefieres usar la web publicada desde la extensión, configura esa URL en opciones. Por defecto utiliza su app incluida. El bookmarklet generado en la web publicada ya apunta al destino correcto.

No se ha creado un repositorio remoto ni publicado ningún sitio. Para otros hosts sirve `dist/` por HTTPS con MIME correctos para `.js` y `.wasm`. No requiere redirecciones SPA porque el enrutado de importación usa fragmentos.

## Límites conocidos

- Solo ajedrez estándar y una partida PGN por entrada; máximo 500 KB y 1.000 plies. Se rechazan jugadas después de un estado terminal.
- El cálculo profundo puede consumir batería y tardar, especialmente en móvil. No hay búsqueda en paralelo ni límites artificiales de tiempo que simulen haber alcanzado la profundidad. Si una búsqueda excede 180 segundos se notifica y se puede reintentar a menor profundidad. En mate el motor puede completar antes del nivel solicitado; se muestra la profundidad real por posición.
- Las etiquetas especiales son heurísticas conservadoras. La precisión y el modelo win% no dependen de Elo, ritmo o reloj. No coinciden exactamente con plataformas comerciales.
- Sin tablebases Syzygy, sin variantes Chess960, sin entrenamiento personalizado, sin análisis de variantes manuales y sin proveedor LLM conectado por defecto.
- La API pública puede demorar la publicación, limitar peticiones o no incluir partidas privadas/en curso. Consultar archivos muy antiguos por enlace sin mes puede tardar. La extensión utiliza jugadas visibles validadas o la exportación oficial Compartir → PGN; la API queda como alternativa. Si Chess.com cambia ambas interfaces, habrá que copiar el PGN manualmente.
- No se ha firmado ni distribuido la extensión en tiendas ni realizado un despliegue remoto. Las pruebas de interfaz usan respuestas de API deterministas para no depender de datos mutables.

## Estructura y licencias

```text
src/engine/          UCI, Worker navegador y transporte Node
src/classification/ umbrales, reglas, sacrificios, aperturas y precisión
src/chess/          validación PGN/FEN y líneas SAN
src/chesscom/       API pública, enlaces y bookmarklet
src/analysis/       orquestación y caché IndexedDB
src/explanations/   reglas locales y punto de extensión LLM
src/ui/             tablero, gráfica, DOM y estilos
extension/          MV3 Chrome/Firefox y opciones
tests/              unitarios, integración y E2E
examples/           dos PGN de demostración
verification/       informes reales de Stockfish
```

Este proyecto se distribuye bajo **GPL-3.0-or-later**, ver [`LICENSE`](LICENSE). **Stockfish es GPL v3** y Chessground GPL-3.0-or-later. La licencia del motor se copia a `dist/engine/COPYING.txt` y su versión queda en `manifest.json`. La base de aperturas es CC0 y su licencia también se incluye en el build. Si redistribuyes binarios, conserva avisos y proporciona el código fuente correspondiente y las instrucciones de compilación según GPL. El código de la app debe acompañar tu distribución con la misma licencia.

Fuentes y avisos: [Stockfish.js v19.0.1, código y build](https://github.com/nmrugg/stockfish.js/tree/v19.0.1), [Stockfish](https://github.com/official-stockfish/Stockfish), [Chessground](https://github.com/lichess-org/chessground), [chess.js (BSD-2-Clause)](https://github.com/jhlywa/chess.js), [idb (ISC)](https://github.com/jakearchibald/idb). Ver [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Referencia de importación: [API pública y política de herramientas independientes de chess.com](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it). Referencia MV3: [background en Firefox y Chrome (MDN)](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background).
