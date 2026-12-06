import { describe, expect, it } from 'vitest';
import { explainMove, explainWithProvider } from '../../src/explanations/explain';
import { parseGame } from '../../src/chess/game';
import type { EngineLine } from '../../src/engine/types';
describe('explicaciones basadas en evidencia y adaptador optativo', () => {
  it('muestra la continuación de mate sin llamadas de red', () => {
    const game = parseGame('1. f3 e5 2. g4 Qh4# 0-1');
    const best: EngineLine = { rank: 1, depth: 16, score: { type: 'mate', value: -1 }, moves: ['d8h4'] };
    const result = explainMove(game.positions[3].fen, 'd8h4', best);
    expect(result.idea).toContain('mate en 1');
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
  it('pasa una clave explícita al proveedor sin almacenarla', async () => {
    const best: EngineLine = { rank: 1, depth: 16, score: { type: 'cp', value: 30 }, moves: ['e2e4'] };
    const position = parseGame('1. e4 *').initialFen;
    await expect(explainWithProvider(position, 'e2e4', best, '', async () => '')).rejects.toThrow('API key');
    expect(await explainWithProvider(position, 'e2e4', best, 'test-key', async (input, key) => `${input.local.best}:${key}`)).toBe('e4:test-key');
  });
});
