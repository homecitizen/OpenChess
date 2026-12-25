import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { classify } from '../../src/classification/classify';
import { winPercent, winLoss, winSlope, playerRating, lossAccuracy, gameAccuracy } from '../../src/classification/accuracy';
import { openingFor } from '../../src/classification/openings';
import { exchangeGain, pieceOffer } from '../../src/classification/sacrifice';
import type { PreviousMove } from '../../src/classification/sacrifice';
import type { EngineLine, Evaluation } from '../../src/engine/types';
import { parseInfo } from '../../src/engine/uci';
import { parseGame } from '../../src/chess/game';

const line = (move: string, value: number, type: 'cp' | 'mate' = 'cp', pv = [move], rank = 1): EngineLine => ({ rank, depth: 16, score: { type, value }, moves: pv });
function grade(fen: string, move: string, best: EngineLine, played: EngineLine, second?: EngineLine, previousOpponentLoss = 0, previous?: PreviousMove, rating?: number) {
  const chess = new Chess(fen); const color = chess.turn(); chess.move(move);
  const before: Evaluation = { fen, depth: 16, bestMove: best.moves[0], lines: second ? [best, second] : [best] };
  return classify({ before, move, played, afterFen: chess.fen(), color, previousOpponentLoss, previous, rating });
}
describe('probabilidades y precisión', () => {
  it('respeta simetría, perspectiva y fórmula pública', () => {
    expect(winPercent({ type: 'cp', value: 0 })).toBe(50);
    expect(winPercent({ type: 'cp', value: 100 })).toBeCloseTo(59.102, 2);
    expect(winPercent({ type: 'cp', value: 100 }, 'b') + winPercent({ type: 'cp', value: 100 })).toBeCloseTo(100);
    expect(winPercent({ type: 'mate', value: -3 }, 'b')).toBe(100);
    expect(winLoss({ type: 'cp', value: -300 }, { type: 'cp', value: 500 }, 'b')).toBeGreaterThan(50);
    expect(lossAccuracy(0)).toBe(100);
    expect(lossAccuracy(5)).toBeCloseTo(54.88, 1);
    expect(gameAccuracy([])).toBeNull();
    // A disaster counts as 20 points at most: one blunder does not sink a clean game.
    expect(gameAccuracy([{ loss: 90 }, { loss: 0 }, { loss: 0 }, { loss: 0 }])).toBeCloseTo(lossAccuracy(5));
  });
  it('la misma ventaja vale menos cuanto más bajo es el nivel', () => {
    const lost = (rating?: number) => winLoss({ type: 'cp', value: 0 }, { type: 'cp', value: -100 }, 'w', winSlope(rating));
    expect(lost(1000)).toBeCloseTo(5.23, 1); expect(lost(2650)).toBeCloseTo(17.8, 0);
    expect(winSlope(600)).toBe(winSlope(1000)); expect(winSlope(1000)).toBeLessThan(winSlope(1500));
    expect(winSlope()).toBeCloseTo(winSlope(1730), 4);
    expect(playerRating({ WhiteElo: '1012', BlackElo: '?' }, 'w')).toBe(1012);
    expect(playerRating({ WhiteElo: '1012', BlackElo: '?' }, 'b')).toBeUndefined();
    const fen = parseGame('1. e4 e5 2. a3 a6 3. h3 h6 *').positions[6].fen;
    const at = (rating?: number) => grade(fen, 'h3h4', line('g1f3', 0), line('h3h4', -100), undefined, 0, undefined, rating).category;
    expect([at(700), at(1500), at(2600)]).toEqual(['inaccuracy', 'inaccuracy', 'mistake']);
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
    expect(grade(fen, 'd1d2', line('d1d8', 1, 'mate'), line('d1d2', 1000)).category).toBe('good');
    expect(grade(fen, 'd1d2', line('d1d8', 1, 'mate'), line('d1d2', 1000), undefined, 30).category).toBe('good');
    expect(grade(fen, 'd1d2', line('d1d8', 1, 'mate'), line('d1d2', 450)).category).not.toBe('good');
  });
  it('llama Brillante a ofrecer una pieza por más de lo que se captura, en una jugada sólida', () => {
    const fen = 'r1bq1rk1/ppp2ppp/2nbp3/3p4/2PP4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 8';
    const pv = ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5'];
    expect(pieceOffer(fen, 'd3h7')).toMatchObject({ gain: 3, captured: 1, net: 2, moved: true, stale: false });
    const best = line('d3h7', 5, 'mate', pv);
    expect(grade(fen, 'd3h7', best, best, line('c3b5', 0, 'cp', undefined, 2)).category).toBe('brilliant');
    // chess.com también lo marca cuando otra jugada ya ganaba.
    expect(grade(fen, 'd3h7', best, best, line('c3b5', 1100, 'cp', undefined, 2)).category).toBe('brilliant');
    expect(grade(fen, 'd3h7', line('c3b5', 100), line('d3h7', -600, 'cp', pv)).category).toBe('blunder');
    // La misma oferta con posición peor después no compensa.
    expect(grade(fen, 'd3h7', line('d3h7', -120, 'cp', pv), line('d3h7', -120, 'cp', pv)).category).not.toBe('brilliant');
  });
  it('cuenta como Brillante una pieza que se deja colgando y el rival no debe tomar (como chess.com)', () => {
    // Trampa de Légal: 5.Nxe5!! deja la dama en d1; la línea de Stockfish rechaza ...Bxd1.
    const fen = parseGame('1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 *').positions[8].fen;
    const best = line('f3e5', 150, 'cp', ['f3e5', 'd6e5', 'd1g4']);
    expect(pieceOffer(fen, 'f3e5')).toMatchObject({ gain: 6, captured: 1, moved: false, alreadyHanging: false });
    expect(grade(fen, 'f3e5', best, best, line('e1g1', 40, 'cp', undefined, 2)).category).toBe('brilliant');
  });
  it('acepta que Stockfish prefiera algo mejor por poco, pero no una imprecisión', () => {
    const fen = 'r1bq1rk1/ppp2ppp/2nbp3/3p4/2PP4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 8';
    expect(grade(fen, 'd3h7', line('c3b5', 140), line('d3h7', 100)).category).toBe('brilliant');
    expect(grade(fen, 'd3h7', line('c3b5', 200), line('d3h7', 100)).category).toBe('inaccuracy');
  });
  it('no llama sacrificio a salvar una pieza de una horquilla', () => {
    const fen = 'k7/p2p4/4p3/3R1N2/8/8/8/7K w - - 0 1';
    expect(exchangeGain(new Chess('k7/p2p4/4p3/3R1N2/8/8/8/7K b - - 0 1'), 'd5')).toBe(5);
    expect(pieceOffer(fen, 'd5e5')).toMatchObject({ net: 2, moved: false, alreadyHanging: true });
    const best = line('d5e5', 300, 'cp', ['d5e5', 'e6f5', 'e5e8']);
    expect(grade(fen, 'd5e5', best, best, line('d5d7', 250, 'cp', undefined, 2)).category).not.toBe('brilliant');
  });
  it('no llama sacrificio a un contraataque que deja una pieza atacada', () => {
    // 13...Nxc3 ataca la dama: si hxg4, Nxd1. El alfil de g4 no se entrega.
    const fen = 'r2q1rk1/1pp2ppp/p1p5/3nP3/3P2b1/2P2N1P/P4PP1/R1BQR1K1 b - - 0 13';
    expect(pieceOffer(fen, 'd5c3')).toMatchObject({ moved: false, counterattack: true });
    const best = line('d5c3', -100, 'cp', ['d5c3', 'd1d3', 'g4f3']);
    expect(grade(fen, 'd5c3', best, best).category).not.toBe('brilliant');
  });
  it('tiene en cuenta la jugada anterior: recapturas y ofertas ya rechazadas', () => {
    const trade = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 *');
    expect(pieceOffer(trade.positions[6].fen, 'b5c6')).toMatchObject({ net: 0 });
    const fen = '4k3/8/8/3n4/8/1B6/8/4K3 w - - 0 1';
    expect(pieceOffer(fen, 'b3d5')).toBeUndefined();
    const hanging = { fen: '4k3/p7/8/1p6/N7/8/8/4K3 b - - 0 1', move: 'a7a6' };
    expect(pieceOffer('4k3/8/p7/1p6/N7/8/8/4K3 w - - 0 2', 'e1e2', hanging)).toMatchObject({ gain: 3, stale: true, alreadyHanging: true });
    expect(pieceOffer('4k3/8/p7/1p6/N7/8/8/4K3 w - - 0 2', 'e1e2')).toMatchObject({ stale: false });
  });
  it('no llama sacrificio a un cambio con recaptura inmediata', () => {
    const best = line('b5c6', 30, 'cp', ['b5c6', 'd7c6']);
    expect(grade('r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 1 4', 'b5c6', best, best).category).not.toBe('brilliant');
  });
  it('llama Genial a la única buena jugada, pero no a una captura sin más ni a una recaptura', () => {
    const game = parseGame('1. e4 e5 2. a3 Nc6 3. Nf3 a5 4. Bb5 h6 5. Bxc6 *'); const { fen } = game.positions[9];
    const best = line('d7c6', 0); const other = line('g8f6', -300, 'cp', undefined, 2);
    expect(grade(fen, 'd7c6', best, best, other, 0, { fen: game.positions[8].fen, move: 'b5c6' }).category).toBe('best');
    const quiet = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. d4 h6 *').positions[8].fen;
    expect(grade(quiet, 'b5a4', line('b5a4', 0), line('b5a4', 0), line('h2h3', -200, 'cp', undefined, 2)).category).toBe('great');
    expect(grade(quiet, 'b5a4', line('b5a4', 0), line('b5a4', 0), line('h2h3', -80, 'cp', undefined, 2)).category).toBe('best');
    // Tras un error del rival basta con menos diferencia: hay que saber castigarlo.
    expect(grade(quiet, 'b5a4', line('b5a4', 0), line('b5a4', 0), line('h2h3', -80, 'cp', undefined, 2), 15).category).toBe('great');
    const hanging = '4k3/8/8/3n4/8/1B6/8/4K3 w - - 0 1';
    expect(grade(hanging, 'b3d5', line('b3d5', 500), line('b3d5', 500), line('e1e2', 0, 'cp', undefined, 2)).category).toBe('best');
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
