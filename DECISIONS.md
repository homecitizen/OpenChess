# Decisiones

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

## Punto de continuación · pausa solicitada el 2026-12-06

El usuario pide cerrar para continuar mañana. No publicar ni abrir tareas nuevas. Se conserva una versión compilable y funcional.

### Verificado

- 24 tests unitarios/integración pasan, con Stockfish WASM real en Node, mates fallados y sacrificio real de Morphy incluidos.
- Build y lint pasan. Las extensiones Chrome/Firefox se generan como carpetas y ZIP en dist/extension/.
- Suite E2E: 15 casos pasan, 1 omitido explícitamente para la instalación real Firefox. La app web pasa en Chromium y Firefox: WASM, IndexedDB tras recarga, importación API/fragmento, teclado/gráfica, cancelación, móvil/escritorio, interacción con piezas, variantes y subpromoción.
- Se probó el build en /chess-analyzer/ con un servidor estático real: funciona el Worker y el WASM bajo subcarpeta.
- Bookmarklet probado con contexto visible. Extensión Chrome instalada en perfil aislado: opciones → botón único en fixture chess.com → importación → análisis automático → navegación SPA.
- Paquete Firefox: web-ext lint 10.9.0, cero errores/avisos; background con API browser/chrome probado por unitarios.
- Ambos PGN a profundidad 16: informes guardados en verification/. README, licencias y workflow GitHub Pages preparados.

### Pendiente para mañana

1. Verificar instalación y recorrido real de la extensión Firefox. La carga de XPI copiado al perfil no quedó instalada; automatizar about:debugging con Playwright quedó esperando la navegación interna. Estos intentos se retiraron de la suite estable. Siguiente vía razonable: cargar temporalmente mediante Firefox RDP, como hace web-ext (getRoot → addonsActor → installTemporaryAddon), en un perfil aislado, y usar Playwright para el flujo. No hace falta modificar preferencias ni perfiles del usuario.
2. Revisar la interfaz de análisis completado visualmente (ya se inspeccionaron capturas inicial/móvil; la funcionalidad completa tiene E2E). Opcional: separar la base ECO en un asset/chunk para evitar el aviso informativo de Vite por JS de 1,2 MB (180 KB gzip); no falla el build.
3. Decidir/publicar un remoto y GitHub Pages solo si el usuario lo solicita. No existe remoto, alojamiento ni firma de tiendas. La app se ejecuta con npm run dev; build estático en dist/.

### Comandos al retomar

```powershell
npm run dev
npm run lint
npm test
npm run build
npm run test:e2e
```

E2E requiere acceso a sockets locales; en este entorno hay que usar la ejecución permitida fuera del sandbox de red. No iniciar suites E2E simultáneas: comparten test-results/.
