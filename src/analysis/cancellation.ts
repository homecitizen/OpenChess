import { t } from '../i18n';
/** Dynamic imports continue downloading in the browser, but callers can stop waiting.
 * Both completion paths stay observed, including a failed download after cancellation.
 */
export function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', abort);
    const abort = () => { cleanup(); reject(new DOMException(t('analysis.cancelled'), 'AbortError')); };
    pending.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}
