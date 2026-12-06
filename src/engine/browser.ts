import { UciEngine } from './uci';
import type { Transport } from './types';

export async function createBrowserEngine(signal?: AbortSignal): Promise<UciEngine> {
  const base = `${import.meta.env.BASE_URL}engine/`;
  const response = await fetch(`${base}manifest.json`, { signal });
  if (!response.ok) throw new Error('No se encuentra el motor. Ejecuta npm run build o npm run dev.');
  const { file } = await response.json() as { file: string };
  const worker = new Worker(`${base}${file}`);
  const transport: Transport = {
    send: command => worker.postMessage(command),
    onLine: listener => { const fn = (e: MessageEvent) => { if (typeof e.data === 'string') e.data.split('\n').forEach(listener); }; worker.addEventListener('message', fn); return () => worker.removeEventListener('message', fn); },
    onError: listener => { const fn = (e: ErrorEvent) => listener(new Error(`No se pudo ejecutar Stockfish WASM: ${e.message}`)); worker.addEventListener('error', fn); return () => worker.removeEventListener('error', fn); },
    terminate: () => worker.terminate(),
  };
  return new UciEngine(transport);
}
