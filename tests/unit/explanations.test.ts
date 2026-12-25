import { describe, expect, it } from 'vitest';
import { explainMove, explainWithProvider } from '../../src/explanations/explain';
import { parseGame } from '../../src/chess/game';
import type { EngineLine } from '../../src/engine/types';
describe('explicaciones basadas en evidencia y adaptador optativo', () => {
  it('muestra la continuación de mate sin llamadas de red', () => {
    const game = parseGame('1. f3 e5 2. g4 Qh4# 0-1');
    const best: EngineLine = { rank: 1, depth: 16, score: { type: 'mate', value: -1 }, moves: ['d8h4'] };
    const result = explainMove(game.positions[3].fen, 'd8h4', best);
    expect(result.idea).toContain('mate in 1');
    expect(result.best).toBe('Qh4#');
    expect(result.tags).toContain('mate');
  });
  it('identifica una horquilla de caballo legal', () => {
    const fen = '6k1/8/8/3q4/8/5N2/5PPP/6K1 w - - 0 1';
    const best: EngineLine = { rank: 1, depth: 16, score: { type: 'cp', value: 500 }, moves: ['f3e5'] };
    // This knight move does not fork the king/queen: no invented tactical label.
    expect(explainMove(fen, 'f3e5', best).tags).not.toContain('fork');
    const forkFen = '6k1/8/8/3q4/8/8/5PPP/4N1K1 w - - 0 1';
    const fork: EngineLine = { ...best, moves: ['e1f3'] };
    expect(explainMove(forkFen, 'e1f3', fork).tags).not.toContain('fork');
    const realFork = '6k1/3q4/8/8/4N3/8/5PPP/6K1 w - - 0 1';
    expect(explainMove(realFork, 'e4f6', { ...best, moves: ['e4f6'] }).tags).toContain('fork');
  });
  const at = (value: number, moves: string[], type: 'cp' | 'mate' = 'cp'): EngineLine => ({ rank: 1, depth: 16, score: { type, value }, moves });
  const explain = (fen: string, best: EngineLine, played: EngineLine, loss = 30) => explainMove(fen, played.moves[0], best, { played, grade: { category: 'blunder', loss, accuracy: 0, sacrifice: 0, reason: 'x' } });
  it('dice que la jugada permite mate', () => {
    const fen = parseGame('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 *').positions[5].fen;
    const result = explain(fen, at(20, ['g7g6', 'h5f3']), at(1, ['g8f6', 'h5f7'], 'mate'));
    expect(result.idea).toContain('allows mate in 1: Qxf7#');
    expect(result.tags).toEqual(['allowsMate']);
    // Already lost to a forced mate: it is not this move's fault.
    expect(explain(fen, at(3, ['g7g6'], 'mate'), at(1, ['g8f6', 'h5f7'], 'mate')).tags).not.toContain('allowsMate');
  });
  it('señala la pieza que se deja colgada', () => {
    const fen = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 *').positions[8].fen;
    const result = explain(fen, at(30, ['e4d5', 'c6a5']), at(-250, ['c4a6', 'b7a6', 'e4d5']));
    expect(result.idea).toContain('allows bxa6, which wins material on a6 (3 points)');
    expect(result.tags).toEqual(['material']);
  });
  it('señala el ataque doble del rival y el material que se deja sin ganar', () => {
    const fork = explain('r3k3/8/8/1n6/8/8/4P3/4K2R w - - 0 1', at(0, ['e1f1']), at(-400, ['h1h8', 'e8f7']));
    expect(fork.tags).not.toContain('fork');
    const forked = explain('4k3/8/8/8/3n4/8/8/R5K1 w - - 0 1', at(200, ['a1d1']), at(-300, ['g1h1', 'd4b3']));
    expect(forked.tags).not.toContain('fork');
    const royal = explain('4k3/8/8/8/3n4/8/P7/R3K3 w - - 0 1', at(200, ['e1d2']), at(-300, ['a2a3', 'd4c2']));
    expect(royal.idea).toContain('allows Nc2+, which attacks several pieces at once');
    expect(royal.tags).toEqual(['fork']);
    const missed = explain('4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', at(900, ['d1d5']), at(400, ['e1f1', 'd5d1']), 10);
    expect(missed.tags).toContain('missedWin');
  });
  it('sin táctica que nombrar, enseña la respuesta del rival y la jugada mejor', () => {
    const fen = parseGame('1. e4 e5 *').positions[2].fen;
    expect(explain(fen, at(30, ['g1f3', 'b8c6']), at(-60, ['f2f3', 'd7d5']), 9).idea).toBe('The opponent answers with d5. Better: Nf3 Nc6.');
  });
  it('no habla de un mate perdido cuando la jugada lo conserva', () => {
    const fen = parseGame('1. f3 e5 2. g4 Qh4# 0-1').positions[3].fen;
    expect(explain(fen, at(-1, ['d8h4'], 'mate'), at(-1, ['d8h4'], 'mate'), 0).idea).toContain('forces mate in 1');
  });
  it('pasa una clave explícita al proveedor sin almacenarla', async () => {
    const best: EngineLine = { rank: 1, depth: 16, score: { type: 'cp', value: 30 }, moves: ['e2e4'] };
    const position = parseGame('1. e4 *').initialFen;
    await expect(explainWithProvider(position, 'e2e4', best, '', async () => '')).rejects.toThrow('API key');
    expect(await explainWithProvider(position, 'e2e4', best, 'test-key', async (input, key) => `${input.local.best}:${key}`)).toBe('e4:test-key');
  });
});
