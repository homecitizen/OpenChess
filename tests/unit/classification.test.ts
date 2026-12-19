import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { classify } from '../../src/classification/classify';
import { winPercent, winLoss, moveAccuracy, gameAccuracy } from '../../src/classification/accuracy';
import { openingFor } from '../../src/classification/openings';
import { sacrificeEvidence, sacrificeSize, exchangeGain } from '../../src/classification/sacrifice';
import type { EngineLine, Evaluation } from '../../src/engine/types';
import { parseInfo } from '../../src/engine/uci';
import { parseGame } from '../../src/chess/game';

const line = (move: string, value: number, type: 'cp' | 'mate' = 'cp', pv = [move], rank = 1): EngineLine => ({ rank, depth: 16, score: { type, value }, moves: pv });
function grade(fen: string, move: string, best: EngineLine, played: EngineLine, second?: EngineLine, previousOpponentLoss = 0) {
  const chess = new Chess(fen); const color = chess.turn(); chess.move(move);
  const before: Evaluation = { fen, depth: 16, bestMove: best.moves[0], lines: second ? [best, second] : [best] };
  return classify({ before, move, played, afterFen: chess.fen(), color, previousOpponentLoss });
}
describe('probabilidades y precisión', () => {
  it('respeta simetría, perspectiva y fórmula pública', () => {
    expect(winPercent({ type: 'cp', value: 0 })).toBe(50);
    expect(winPercent({ type: 'cp', value: 100 })).toBeCloseTo(59.102, 2);
    expect(winPercent({ type: 'cp', value: 100 }, 'b') + winPercent({ type: 'cp', value: 100 })).toBeCloseTo(100);
    expect(winPercent({ type: 'mate', value: -3 }, 'b')).toBe(100);
    expect(winLoss({ type: 'cp', value: -300 }, { type: 'cp', value: 500 }, 'b')).toBeGreaterThan(50);
    expect(moveAccuracy(0)).toBeCloseTo(100, 2);
    expect(moveAccuracy(100)).toBe(0);
    expect(gameAccuracy([], [50])).toBeNull();
    expect(gameAccuracy([{ ply: 1, accuracy: 0 }], [50, 0])).toBeCloseTo(0.5);
    expect(gameAccuracy([{ ply: 1, accuracy: 0 }, { ply: 3, accuracy: 100 }], [50, 50, 0, 0])).toBeGreaterThan(1);
  });
});
describe('clasificación con posiciones legales conocidas', () => {
  it('reconoce libro por posición y transposición', () => {
    const game = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 *');
    expect(openingFor(game.positions[5].fen)?.eco).toBe('C60');
    const before = game.positions[4].fen;
    expect(grade(before, 'f1b5', line('f1b5', 30), line('f1b5', 30)).category).toBe('book');
    expect(openingFor(parseGame('1. Nf3 d5 2. d4 Nf6 3. Bf4 *').positions[5].fen)?.eco).toBe('D02');
  });
  it('clasifica g4?? en el mate del loco desde negras/blancas correctamente', () => {
    const game = parseGame('1. f3 e5 2. g4 Qh4# 0-1');
    expect(grade(game.positions[2].fen, 'g2g4', line('e2e4', -80), line('g2g4', -1, 'mate')).category).toBe('blunder');
    expect(grade(game.positions[3].fen, 'd8h4', line('d8h4', -1, 'mate'), line('d8h4', -1, 'mate'), line('b8c6', -30, 'cp', undefined, 2)).category).toBe('great');
  });
  it('distingue mate fallado tras error del rival y ventaja mantenida', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1';
    expect(grade(fen, 'd1d2', line('d1d8', 1, 'mate'), line('d1d2', 0), undefined, 30).category).toBe('miss');
    expect(grade(fen, 'd1d2', line('d1d8', 1, 'mate'), line('d1d2', 1000)).category).toBe('inaccuracy');
  });
  it('exige sacrificio aceptado, sostenido y compensación para Brillante', () => {
    const fen = 'r1bq1rk1/ppp2ppp/2nbp3/3p4/2PP4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 8';
    const pv = ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5'];
    expect(sacrificeEvidence(fen, 'd3h7', pv)).toBe(2);
    const best = line('d3h7', 5, 'mate', pv);
    expect(grade(fen, 'd3h7', best, best, line('c3b5', 0, 'cp', undefined, 2)).category).toBe('brilliant');
    expect(grade(fen, 'd3h7', best, best, line('c3b5', 1100, 'cp', undefined, 2)).category).not.toBe('brilliant');
    expect(grade(fen, 'd3h7', line('c3b5', 100), line('d3h7', -600, 'cp', pv)).category).toBe('blunder');
    expect(sacrificeEvidence(fen, 'd3h7', ['d3h7', 'g8h8'])).toBe(0);
  });
  it('cuenta como Brillante una pieza que se deja colgando y el rival no debe tomar (como chess.com)', () => {
    // Trampa de Légal: 5.Nxe5!! deja la dama en d1; la línea de Stockfish rechaza ...Bxd1.
    const fen = parseGame('1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 *').positions[8].fen;
    const pv = ['f3e5', 'd6e5', 'd1g4'];
    expect(sacrificeEvidence(fen, 'f3e5', pv)).toBe(0);
    expect(sacrificeSize(fen, 'f3e5', pv)).toBeGreaterThanOrEqual(5);
    const best = line('f3e5', 150, 'cp', pv);
    expect(grade(fen, 'f3e5', best, best, line('e1g1', 40, 'cp', undefined, 2)).category).toBe('brilliant');
  });
  it('no llama sacrificio a salvar una pieza de una horquilla', () => {
    const fen = 'k7/p2p4/4p3/3R1N2/8/8/8/7K w - - 0 1';
    expect(exchangeGain(new Chess('k7/p2p4/4p3/3R1N2/8/8/8/7K b - - 0 1'), 'd5')).toBe(5);
    const pv = ['d5e5', 'e6f5', 'e5e8'];
    expect(sacrificeEvidence(fen, 'd5e5', pv)).toBe(3);
    expect(sacrificeSize(fen, 'd5e5', pv)).toBe(0);
    const best = line('d5e5', 300, 'cp', pv);
    expect(grade(fen, 'd5e5', best, best, line('d5d7', 250, 'cp', undefined, 2)).category).not.toBe('brilliant');
  });
  it('no llama sacrificio a un contraataque que deja una pieza atacada', () => {
    // 13...Nxc3 ataca la dama: si hxg4, Nxd1. El alfil de g4 no se entrega.
    const fen = 'r2q1rk1/1pp2ppp/p1p5/3nP3/3P2b1/2P2N1P/P4PP1/R1BQR1K1 b - - 0 13';
    expect(sacrificeSize(fen, 'd5c3', ['d5c3', 'd1d3', 'g4f3'])).toBe(0);
    expect(sacrificeSize('r2q1rk1/p4ppp/2p5/3pp3/3b2P1/5Q1P/PPP1NPK1/R3R3 b - - 1 16', 'e5e4', ['e5e4', 'f3f4'])).toBe(0);
  });
  it('mide la alternativa con la mejor jugada distinta de la jugada', () => {
    const fen = 'r1bq1rk1/ppp2ppp/2nbp3/3p4/2PP4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 8';
    const pv = ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5'];
    expect(sacrificeSize(fen, 'd3h7', pv)).toBe(2);
    // Stockfish prefería otra jugada que ya gana de sobra: no es Brillante aunque la segunda línea sea igualada.
    expect(grade(fen, 'd3h7', line('c3b5', 1200), line('d3h7', 1150, 'cp', pv), line('a2a3', 0, 'cp', undefined, 2)).category).not.toBe('brilliant');
  });
  it('no llama sacrificio a un cambio con recaptura inmediata', () => {
    const game = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 *');
    expect(sacrificeEvidence(game.positions[6].fen, 'b5c6', ['b5c6', 'd7c6', 'f3e5'])).toBe(0);
  });
  it('no llama Genial a una única jugada legal', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1';
    expect(grade(fen, 'd1d8', line('d1d8', 1, 'mate'), line('d1d8', 1, 'mate')).category).toBe('best');
  });
});
describe('UCI y PGN', () => {
  it('normaliza mate/cp y rechaza cotas', () => {
    expect(parseInfo('info depth 16 multipv 2 score cp 125 nodes 5 pv e7e5 g1f3', 'b')?.score.value).toBe(-125);
    expect(parseInfo('info depth 16 score mate -2 pv a1a8', 'b')?.score.value).toBe(2);
    expect(parseInfo('info depth 16 score cp 900 lowerbound pv a1a8', 'w')).toBeUndefined();
  });
  it('valida PGN y preserva FEN inicial/historial', () => {
    expect(() => parseGame('')).toThrow();
    expect(() => parseGame('1. e4 e5 2. Ke9')).toThrow();
    const game = parseGame('[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1"]\n\n1. Qd8# 1-0');
    expect(game.positions[0].fen).toBe(game.initialFen);
    expect(game.positions[1].moves).toEqual(['d1d8']);
  });
});
