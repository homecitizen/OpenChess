import { t } from '../i18n';
import type { Engine, EngineLine, Evaluation, SearchPosition, Transport } from './types';

export const ENGINE_ID = 'stockfish-19.0.1-lite-single';

export function parseInfo(text: string, turn: 'w' | 'b'): EngineLine | undefined {
  if (!text.startsWith('info ') || /\b(lowerbound|upperbound)\b/.test(text)) return;
  const depth = /\bdepth (\d+)/.exec(text);
  const score = /\bscore (cp|mate) (-?\d+)/.exec(text);
  const pv = /\bpv (.+)/.exec(text);
  if (!depth || !score || !pv) return;
  return { rank: Number(/\bmultipv (\d+)/.exec(text)?.[1] ?? 1), depth: Number(depth[1]),
    score: { type: score[1] as 'cp' | 'mate', value: Number(score[2]) * (turn === 'w' ? 1 : -1) },
    moves: pv[1].trim().split(/\s+/) };
}

export class UciEngine implements Engine {
  private listeners = new Set<(line: string) => void>();
  private errors = new Set<(error: Error) => void>();
  private dead = false;
  private busy = false;
  private initialized?: Promise<void>;
  private off: (() => void)[];
  constructor(private transport: Transport, private timeoutMs = 180000) {
    this.off = [transport.onLine(line => this.listeners.forEach(fn => fn(line.trim()))),
      transport.onError(error => this.fail(error))];
  }
  /** True once disposed, aborted or timed out: the worker is gone and a new engine is needed. */
  get stopped() { return this.dead; }
  private fail(error: Error) { this.errors.forEach(fn => fn(error)); }
  private exchange<T>(command: string, read: (line: string) => T | undefined, signal?: AbortSignal, timeout = this.timeoutMs): Promise<T> {
    if (this.dead || signal?.aborted) return Promise.reject(new DOMException(t('analysis.cancelled'), 'AbortError'));
    return new Promise((resolve, reject) => {
      const clean = () => { clearTimeout(timer); this.listeners.delete(onLine); this.errors.delete(onError); signal?.removeEventListener('abort', onAbort); };
      const onError = (error: Error) => { clean(); reject(error); };
      const onAbort = () => { onError(new DOMException(t('analysis.cancelled'), 'AbortError')); this.dispose(); };
      const onLine = (line: string) => {
        try { const result = read(line); if (result !== undefined) { clean(); resolve(result); } } catch (error) { onError(error instanceof Error ? error : new Error(String(error))); }
      };
      const timer = setTimeout(() => { onError(new Error(t('engine.timeout'))); this.dispose(); }, timeout);
      this.listeners.add(onLine); this.errors.add(onError); signal?.addEventListener('abort', onAbort, { once: true });
      try { this.transport.send(command); } catch (error) { onError(error instanceof Error ? error : new Error(String(error))); }
    });
  }
  init(): Promise<void> {
    return this.initialized ??= (async () => {
      await this.exchange('uci', line => line === 'uciok' ? true : undefined, undefined, 45000);
      this.transport.send('setoption name Threads value 1');
      this.transport.send('setoption name Hash value 32');
      this.transport.send('setoption name MultiPV value 3');
      await this.exchange('isready', line => line === 'readyok' ? true : undefined);
    })();
  }
  async evaluate(position: SearchPosition, depth: number, signal?: AbortSignal, searchMove?: string): Promise<Evaluation> {
    if (this.busy) throw new Error(t('engine.concurrent'));
    this.busy = true;
    try {
      await this.init();
      if (signal?.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
      const count = searchMove ? 1 : Math.min(3, position.legalMoves);
      if (!count) throw new Error(t('engine.terminal'));
      this.transport.send(`setoption name MultiPV value ${searchMove ? 1 : 3}`);
      // Avoid hash/history differences between an unrestricted and a forced-root search.
      this.transport.send('setoption name Clear Hash');
      this.transport.send(`position fen ${position.initialFen}${position.moves.length ? ` moves ${position.moves.join(' ')}` : ''}`);
      const byDepth = new Map<number, Map<number, EngineLine>>();
      const turn = position.fen.split(' ')[1] as 'w' | 'b';
      return await this.exchange(`go depth ${depth}${searchMove ? ` searchmoves ${searchMove}` : ''}`, text => {
        const info = parseInfo(text, turn);
        if (info) { const lines = byDepth.get(info.depth) ?? new Map(); lines.set(info.rank, info); byDepth.set(info.depth, lines); }
        if (!text.startsWith('bestmove ')) return;
        const complete = [...byDepth.entries()].filter(([, lines]) => lines.size === count).sort(([a], [b]) => b - a)[0];
        if (!complete) throw new Error(t('engine.incomplete'));
        const lines = [...complete[1].values()].sort((a, b) => a.rank - b.rank);
        return { fen: position.fen, depth: complete[0], lines, bestMove: lines[0].moves[0] };
      }, signal);
    } finally { this.busy = false; }
  }
  /**
   * A move to play against the user. `elo` uses Stockfish's calibrated UCI_Elo (1320–3190); below that,
   * `skill` and `depth` weaken it further. The engine is put back to full strength afterwards.
   */
  async play(position: SearchPosition, strength: { elo?: number; skill?: number; depth?: number; movetime: number }, signal?: AbortSignal): Promise<string | undefined> {
    if (this.busy) throw new Error(t('engine.concurrent'));
    this.busy = true;
    try {
      await this.init();
      const send = (command: string) => this.transport.send(command);
      send('setoption name MultiPV value 1');
      send(`setoption name UCI_LimitStrength value ${strength.elo ? 'true' : 'false'}`);
      if (strength.elo) send(`setoption name UCI_Elo value ${strength.elo}`);
      send(`setoption name Skill Level value ${strength.skill ?? 20}`);
      send(`position fen ${position.initialFen}${position.moves.length ? ` moves ${position.moves.join(' ')}` : ''}`);
      const move = await this.exchange(`go${strength.depth ? ` depth ${strength.depth}` : ''} movetime ${strength.movetime}`, line => line.startsWith('bestmove ') ? line.split(/\s+/)[1] ?? '' : undefined, signal);
      return move && move !== '(none)' ? move : undefined;
    } finally {
      if (!this.dead) { this.transport.send('setoption name UCI_LimitStrength value false'); this.transport.send('setoption name Skill Level value 20'); }
      this.busy = false;
    }
  }
  /** Reports every completed depth; aborting sends `stop` and keeps the worker alive. */
  async stream(position: SearchPosition, maxDepth: number, onUpdate: (evaluation: Evaluation) => void, signal: AbortSignal): Promise<void> {
    if (this.busy) throw new Error(t('engine.concurrent'));
    this.busy = true;
    try {
      await this.init();
      if (signal.aborted || this.dead) return;
      const count = Math.min(3, position.legalMoves);
      if (!count) throw new Error(t('engine.terminal'));
      this.transport.send(`setoption name MultiPV value ${count}`);
      this.transport.send(`position fen ${position.initialFen}${position.moves.length ? ` moves ${position.moves.join(' ')}` : ''}`);
      const turn = position.fen.split(' ')[1] as 'w' | 'b';
      const byDepth = new Map<number, Map<number, EngineLine>>();
      let reported = 0;
      await new Promise<void>((resolve, reject) => {
        const clean = () => { this.listeners.delete(onLine); this.errors.delete(onError); signal.removeEventListener('abort', onAbort); };
        const onError = (error: Error) => { clean(); if (error.name === 'AbortError') resolve(); else reject(error); };
        const onAbort = () => { if (!this.dead) this.transport.send('stop'); };
        const onLine = (text: string) => {
          if (text.startsWith('bestmove')) { clean(); resolve(); return; }
          const info = parseInfo(text, turn);
          if (!info) return;
          const lines = byDepth.get(info.depth) ?? new Map<number, EngineLine>();
          lines.set(info.rank, info); byDepth.set(info.depth, lines);
          if (lines.size === count && info.depth > reported && !signal.aborted) {
            reported = info.depth;
            const sorted = [...lines.values()].sort((a, b) => a.rank - b.rank);
            onUpdate({ fen: position.fen, depth: info.depth, lines: sorted, bestMove: sorted[0].moves[0] });
          }
        };
        this.listeners.add(onLine); this.errors.add(onError); signal.addEventListener('abort', onAbort, { once: true });
        this.transport.send(`go depth ${maxDepth}`);
      });
    } finally { this.busy = false; }
  }
  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.fail(new DOMException(t('engine.stopped'), 'AbortError'));
    this.off.forEach(fn => fn()); this.transport.terminate();
    this.listeners.clear(); this.errors.clear();
  }
}
