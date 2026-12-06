# Decisiones

- 2026-12-06: repositorio inicialmente vacío. Vite + TypeScript sin framework y Chessground para mantener un build estático pequeño. Interfaz propia en español, sin recursos visuales de chess.com.
- Stockfish npm, WASM lite de un solo hilo, MultiPV 3 y profundidad 16 por defecto. No requiere SharedArrayBuffer ni cabeceras COOP/COEP, compatibles con GitHub Pages. Se fijará la versión en package-lock.json y se copiarán binarios y licencia al build.
- Las evaluaciones almacenadas son siempre desde blancas; UCI habla desde quien mueve. Las tablas reglamentarias prevalecen sobre la evaluación del motor. Se conserva el historial UCI para repeticiones.
- Las categorías son heurísticas transparentes, no una réplica del algoritmo propietario de chess.com. Todos los umbrales viven en classification/config.ts. Brillante exige evidencia material legal y confirmación de línea; no basta con mover una pieza a una casilla atacada.
- Precisión tipo Lichess: fórmula pública por jugada y combinación de media ponderada por volatilidad y media armónica. Se documentarán las diferencias de implementación.
- Los enlaces no permiten resolver directamente el PGN mediante la API pública documentada: la app ofrece búsqueda por usuario/mes; la extensión pasa contexto visible y la app consulta archivos públicos. Nunca se usarán endpoints privados.
- Las explicaciones son reglas deterministas. Se expondrá explainMove(position, move, bestLine) y un adaptador opcional; no se enviarán partidas ni claves a terceros por defecto.
- Se creará una extensión MV3 con variantes Chrome/Firefox, sin motor en chess.com, y un bookmarklet configurable para la URL real del despliegue. No hay un alojamiento publicado que pueda asumirse.
