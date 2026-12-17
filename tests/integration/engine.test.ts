import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeEngine } from '../../src/engine/node';
import { parseGame } from '../../src/chess/game';
import { analyzeGame } from '../../src/analysis/analyze';
import { Chess } from 'chess.js';
import type { UciEngine } from '../../src/engine/uci';
import { readFileSync } from 'node:fs';
import { EnginePool } from '../../src/engine/pool';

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
  it('emite profundidades crecientes y se detiene sin destruir el motor', async () => {
    const game = parseGame('1. e4 e5 2. Nf3 *');
    const depths: number[] = [];
    await engine.stream(game.positions[3], 8, evaluation => { depths.push(evaluation.depth); expect(evaluation.lines).toHaveLength(3); }, new AbortController().signal);
    expect(depths.at(-1)).toBe(8);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    const controller = new AbortController(); let updates = 0;
    await engine.stream(game.positions[3], 60, () => { if (++updates === 3) controller.abort(); }, controller.signal);
    expect(updates).toBe(3);
    const after = await engine.evaluate(game.positions[3], 8);
    expect(after.lines).toHaveLength(3);
    expect(after.lines[0].score.value).toBeGreaterThan(0);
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
  it('detecta un mate fallado tras el error del rival', async () => {
    const result = await analyzeGame(parseGame('1. f3 e5 2. g4 a6 *'), engine, 10);
    expect(result.moves[2].category).toBe('blunder');
    expect(result.moves[3].category).toBe('miss');
    expect(result.positions[3].bestMove).toBe('d8h4');
  });
  it('confirma con el motor el sacrificio de torre de Morphy', async () => {
    const full = parseGame(readFileSync('examples/opera.pgn', 'utf8'));
    const fen = full.positions[24].fen;
    const game = parseGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n13. Rxd7 Rxd7 14. Rd1 *`);
    const result = await analyzeGame(game, engine, 12);
    expect(result.positions[0].bestMove).toBe('d1d7');
    expect(result.moves[0].category).toBe('brilliant');
    expect(result.moves[0].sacrifice).toBeGreaterThanOrEqual(2);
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
  it('un pool de motores da exactamente el mismo análisis que un solo motor', async () => {
    const game = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1');
    const single = await analyzeGame(game, engine, 8);
    const extra = createNodeEngine();
    const pool = new EnginePool([createNodeEngine(), extra]);
    try {
      const parallel = await analyzeGame(game, pool, 8);
      const fingerprint = (a: typeof single) => JSON.stringify({ p: a.positions.map(p => p.lines.map(l => [l.score, l.moves[0]])), m: a.moves.map(m => [m.category, m.loss]) });
      expect(fingerprint(parallel)).toBe(fingerprint(single));
    } finally { pool.dispose(); }
  }, 120000);
  it('juega con fuerza limitada y vuelve a fuerza completa', async () => {
    const game = parseGame('1. e4 e5 *');
    const move = await engine.play(game.positions[2], { skill: 0, depth: 1, movetime: 100 });
    expect(() => new Chess(game.positions[2].fen).move(move!)).not.toThrow();
    const limited = await engine.play(game.positions[2], { elo: 1500, movetime: 100 });
    expect(() => new Chess(game.positions[2].fen).move(limited!)).not.toThrow();
    const after = await engine.evaluate(game.positions[2], 8);
    expect(after.lines).toHaveLength(3);
  });
});
