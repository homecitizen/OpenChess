import { t } from '../i18n';
import { abortable } from './cancellation';

export async function loadAnalyzer(signal: AbortSignal) {
  try { return await abortable(import('./analyze'), signal); }
  catch {
    if (signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    throw new Error(t('analysis.loadFailed'));
  }
}
