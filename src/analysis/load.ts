import { abortable } from './cancellation';

export async function loadAnalyzer(signal: AbortSignal) {
  try { return await abortable(import('./analyze'), signal); }
  catch {
    if (signal.aborted) throw new DOMException('Análisis cancelado', 'AbortError');
    throw new Error('No se pudo descargar el núcleo de análisis o la base de aperturas. Revisa la conexión y recarga la página para volver a intentarlo.');
  }
}
