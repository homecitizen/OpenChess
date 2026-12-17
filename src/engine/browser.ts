import { t } from '../i18n';
import { UciEngine } from './uci';
import { EnginePool, poolSize } from './pool';
import type { Transport } from './types';

export async function createBrowserEngine(signal?: AbortSignal): Promise<UciEngine> {
  const base = `${import.meta.env.BASE_URL}engine/`;
  const response = await fetch(`${base}manifest.json`, { signal });
  if (!response.ok) throw new Error(t('engine.missing'));
  const { file } = await response.json() as { file: string };
  const worker = new Worker(`${base}${file}`);
  const transport: Transport = {
    send: command => worker.postMessage(command),
    onLine: listener => { const fn = (e: MessageEvent) => { if (typeof e.data === 'string') e.data.split('\n').forEach(listener); }; worker.addEventListener('message', fn); return () => worker.removeEventListener('message', fn); },
    onError: listener => { const fn = (e: ErrorEvent) => listener(new Error(t('engine.runFailed', { message: e.message }))); worker.addEventListener('error', fn); return () => worker.removeEventListener('error', fn); },
    terminate: () => worker.terminate(),
  };
  return new UciEngine(transport);
}

/** Several engines for game analysis; the worker script is fetched once and then served from the HTTP cache. */
export async function createAnalysisPool(signal?: AbortSignal): Promise<EnginePool> {
  const mobile = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  const engines: UciEngine[] = [];
  try {
    for (let i = 0; i < poolSize(undefined, mobile); i++) engines.push(await createBrowserEngine(signal));
    const pool = new EnginePool(engines); await pool.init(); return pool;
  } catch (error) { engines.forEach(engine => engine.dispose()); throw error; }
}
