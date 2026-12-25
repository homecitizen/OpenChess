import type { Engine, Evaluation, SearchPosition } from './types';

/**
 * Spreads searches over several single-threaded engines. Every search clears the hash and sets the
 * position from scratch, so results are identical to running them one after another on one engine.
 */
export class EnginePool implements Engine {
  private idle: Engine[];
  private waiting: ((engine: Engine) => void)[] = [];
  constructor(private engines: Engine[]) { this.idle = [...engines]; }
  get size() { return this.engines.length; }
  /** One of the engines got stuck and was stopped: the pool must be replaced. */
  get stopped() { return this.engines.some(engine => engine.stopped); }
  init(): Promise<void> { return Promise.all(this.engines.map(engine => engine.init())).then(() => undefined); }
  private acquire(): Promise<Engine> {
    const engine = this.idle.pop();
    return engine ? Promise.resolve(engine) : new Promise(resolve => this.waiting.push(resolve));
  }
  private release(engine: Engine) { const next = this.waiting.shift(); if (next) next(engine); else this.idle.push(engine); }
  async evaluate(position: SearchPosition, depth: number, signal?: AbortSignal, searchMove?: string): Promise<Evaluation> {
    const engine = await this.acquire();
    try { return await engine.evaluate(position, depth, signal, searchMove); } finally { this.release(engine); }
  }
  dispose() { this.engines.forEach(engine => engine.dispose()); this.waiting = []; }
}

/**
 * How many engines to run: half the logical cores (hyper-threads add little), at most 6 (about 40 MB each),
 * and at most 2 on phones. Measured on 12 threads, depth 16: 1 engine 44 s, 4 engines 22 s, 6 engines 18 s.
 */
export function poolSize(cores = globalThis.navigator?.hardwareConcurrency ?? 2, mobile = false): number {
  return Math.max(1, Math.min(mobile ? 2 : 6, Math.floor(cores / 2)));
}
