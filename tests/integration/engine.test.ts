import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeEngine } from '../../src/engine/node';
import { parseGame } from '../../src/chess/game';
import { analyzeGame } from '../../src/analysis/analyze';
import { Chess } from 'chess.js';
import type { UciEngine } from '../../src/engine/uci';

describe('Stockfish WASM real en Node', () => {
  let engine: UciEngine;
  beforeAll(async () => { engine = createNodeEngine(); await engine.init(); });
  afterAll(() => engine.dispose());
  it('entrega tres PV legales y completas a profundidad 10', async () => {
    const game = parseGame('1. e4 e5 *');
    const evaluation = await engine.evaluate(game.positions[0], 10);
    expect(evaluation.lines).toHaveLength(3);
    for (const line of evaluation.lines) {
      expect(line.depth).toBe(10);
      const chess = new Chess();
      for (const token of line.moves) expect(() => chess.move(token)).not.toThrow();
    }
    const forced = await engine.evaluate(game.positions[0], 10, undefined, 'f2f3');
    expect(forced.lines).toHaveLength(1);
    expect(forced.bestMove).toBe('f2f3');
  });
  it('analiza mate del loco, perspectiva negra, blunder y mate terminal', async () => {
    const game = parseGame('1. f3 e5 2. g4 Qh4# 0-1');
    const result = await analyzeGame(game, engine, 10);
    expect(result.moves[2].category).toBe('blunder');
    expect(result.positions[3].lines[0].score.type).toBe('mate');
    expect(result.positions[3].lines[0].score.value).toBeLessThan(0);
    expect(result.positions[4].terminal).toBe('mate');
    expect(result.moves[3].loss).toBe(0);
    expect(result.moves[3].category).toBe('great');
    expect(result.players.b.accuracy).toBeGreaterThan(result.players.w.accuracy!);
  });
  it('respeta la triple repetición con el historial completo', async () => {
    const game = parseGame('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2');
    const result = await analyzeGame(game, engine, 8);
    expect(result.positions.at(-1)?.terminal).toBe('draw');
    expect(result.positions.at(-1)?.lines[0].score).toEqual({ type: 'cp', value: 0 });
  });
  it('cancelación mata el worker/proceso sin devolver resultado parcial', async () => {
    const separate = createNodeEngine();
    try {
      await separate.init();
      const controller = new AbortController();
      const promise = separate.evaluate(parseGame('1. e4 *').positions[0], 24, controller.signal);
      setTimeout(() => controller.abort(), 20);
      await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    } finally { separate.dispose(); }
  });
});
