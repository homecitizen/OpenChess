import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { parseGame, uci } from '../../src/chess/game';
import type { Analysis, AnalyzedMove } from '../../src/analysis/analyze';
import type { Evaluation } from '../../src/engine/types';
import { CATEGORIES, type Category } from '../../src/classification/config';
import { gameAccuracy, moveAccuracy, winPercent } from '../../src/classification/accuracy';
import { formatClock, inTimeTrouble, moveTimes, parseClock, parseTimeControl, readClocks } from '../../src/training/clock';
import { gamePhases, phaseAccuracy } from '../../src/training/phases';
import { annotatedPgn, clockTag, pgnLine } from '../../src/training/pgn';
import { extractPuzzles, isCorrect, pickThemed, puzzleId, schedule, themePuzzle, trainingQueue, updateRating, INTERVALS, type PuzzleRow } from '../../src/training/puzzles';
import { buildRecord, keyMoments, myColor, openingFamily, progressStats, recommendations, recommendedThemes, timeClass, THEMES, type GameRecord } from '../../src/training/insights';
import { PIECE_SETS } from '../../src/ui/appearance';

const PGN = `[Event "Test"]
[Date "2026.12.10"]
[White "tester"]
[Black "rival"]
[Result "0-1"]
[TimeControl "180+2"]

1. e4 {[%clk 0:03:01]} e5 {[%clk 0:03:00]} 2. Bc4 {[%clk 0:02:55]} Nc6 {[%clk 0:02:58]} 3. Nf3 {[%clk 0:02:50]} Nf6 {[%clk 0:02:55]}
4. Ng5 {[%clk 0:02:40]} d5 {[%clk 0:02:50]} 5. exd5 {[%clk 0:02:30]} Nxd5 {[%clk 0:02:45]} 6. Nxf7 {[%clk 0:02:20]} Kxf7 {[%clk 0:02:40]}
7. Qf3+ {[%clk 0:02:10]} Ke6 {[%clk 0:02:35]} 8. Nc3 {[%clk 0:02:00]} Ncb4 {[%clk 0:02:30]} 9. a3 {[%clk 0:00:08]} Nxc2+ {[%clk 0:02:20]}
10. Kd1 {[%clk 0:00:05]} Nxa1 {[%clk 0:02:15]} 11. Nxd5 {[%clk 0:00:04]} Qxd5 {[%clk 0:02:10]} 0-1`;

/** A hand-made analysis: equal positions, a blunder at 9.a3 (best O-O) and a mistake at 11.Nxd5 (best Qxd5+). */
function fakeAnalysis(): Analysis {
  const game = parseGame(PGN);
  const errors: Record<number, { category: Category; loss: number; best: string; tags: string[]; score: number }> = {
    17: { category: 'blunder', loss: 24, best: 'e1g1', tags: ['material'], score: 40 },
    21: { category: 'mistake', loss: 12, best: 'f3d5', tags: ['king'], score: -150 },
  };
  const positions: Evaluation[] = game.positions.map((position, i) => {
    const chess = new Chess(position.fen);
    const best = errors[i + 1]?.best ?? (i < game.moves.length ? uci(game.moves[i]) : (chess.moves({ verbose: true }).map(uci)[0] ?? ''));
    const value = errors[i + 1]?.score ?? (i < 17 ? 30 : -400);
    return { fen: position.fen, depth: 12, bestMove: best, lines: [{ rank: 1, depth: 12, score: { type: 'cp', value }, moves: best ? [best] : [] }] };
  });
  const moves: AnalyzedMove[] = game.moves.map((move, i) => {
    const error = errors[i + 1]; const loss = error?.loss ?? 0;
    const category: Category = error?.category ?? (i < 6 ? 'book' : 'best');
    return { category, loss, accuracy: moveAccuracy(loss), sacrifice: 0, reason: '', ply: i + 1, san: move.san, uci: uci(move), color: move.color,
      opening: i === 5 ? { eco: 'C55', name: 'Italian Game: Two Knights Defense' } : undefined,
      playedLine: { rank: 1, depth: 12, score: positions[i + 1].lines[0].score, moves: [uci(move)] },
      explanation: { text: '', best: '', idea: '', tags: error?.tags ?? [] } } as AnalyzedMove;
  });
  const wins = positions.map(p => winPercent(p.lines[0].score));
  const summary = (color: 'w' | 'b') => ({ accuracy: gameAccuracy(moves.filter(m => m.color === color), wins),
    counts: Object.fromEntries(CATEGORIES.map(c => [c, moves.filter(m => m.color === color && m.category === c).length])) as Record<Category, number> });
  return { game, depth: 12, positions, moves, players: { w: summary('w'), b: summary('b') }, createdAt: '2026-12-15T10:00:00.000Z' };
}

describe('clocks', () => {
  it('parses clocks, time controls and the time spent per move', () => {
    expect(parseClock('0:02:59.9')).toBeCloseTo(179.9);
    expect(parseClock('1:00:00')).toBe(3600);
    expect(parseClock('nope')).toBeUndefined();
    expect(parseTimeControl('180+2')).toEqual({ base: 180, increment: 2 });
    expect(parseTimeControl('1/86400')).toBeUndefined();
    const game = parseGame(PGN);
    const clocks = readClocks(game.pgn, game.moves.length);
    expect(clocks).toHaveLength(22);
    expect(clocks[16]).toBe(8);
    const times = moveTimes(clocks, parseTimeControl('180+2'));
    expect(times[0].spent).toBe(1); // 180 - 181 + 2
    expect(times[16].spent).toBe(114); // 120 - 8 + 2
    expect(inTimeTrouble(8, { base: 180, increment: 2 })).toBe(true);
    expect(inTimeTrouble(60, { base: 180, increment: 2 })).toBe(false);
    expect(formatClock(65)).toBe('1:05');
    expect(clockTag(179.9)).toBe('0:02:59.9');
    expect(timeClass('180+2')).toBe('blitz');
    expect(timeClass('1/86400')).toBe('daily');
  });
  it('ignores clocks inside variations', () => {
    expect(readClocks('1. e4 {[%clk 0:01:00]} (1. d4 {[%clk 0:00:01]}) 1... e5 {[%clk 0:00:59]} *', 2)).toEqual([60, 59]);
  });
});

describe('phases and annotated PGN', () => {
  it('splits the game into phases and measures accuracy per phase', () => {
    const analysis = fakeAnalysis();
    const phases = gamePhases(analysis);
    expect(phases[0]).toBe('opening');
    expect(phases.at(-1)).toBe('middlegame');
    expect(phases.indexOf('middlegame')).toBeGreaterThan(5);
    const white = phaseAccuracy(analysis, 'w', phases);
    expect(white.opening).toBeGreaterThan(white.middlegame!);
    expect(white.endgame).toBeNull();
  });
  it('writes NAGs, evals, clocks and the engine alternative as a variation', () => {
    const pgn = annotatedPgn(fakeAnalysis());
    expect(pgn).toContain('[Annotator "OpenChess · Stockfish 19 · depth 12"]');
    expect(pgn.replace(/\s+/g, ' ')).toContain('9. a3 $4 { [%eval -4.00] [%clk 0:00:08] Blunder. } ( 9. O-O { [%eval 0.40] } ) 9... Nxc2+');
    expect(pgn.replace(/\s+/g, ' ')).toContain('11. Nxd5 $2 { [%eval -4.00] [%clk 0:00:04] Mistake. } ( 11. Qxd5+ { [%eval -1.50] } )');
    expect(pgn.split('\n').every(line => line.length <= 80)).toBe(true);
    expect(pgn).toContain('C55 Italian Game: Two Knights Defense.');
    const reread = new Chess(); reread.loadPgn(pgn);
    expect(reread.history()).toHaveLength(22);
    expect(pgnLine(new Chess().fen(), ['e2e4', 'e7e5', 'g1f3'])).toBe('1. e4 e5 2. Nf3');
  });
});

describe('puzzles from your own errors', () => {
  it('turns the user’s blunders and mistakes into puzzles with stable ids', () => {
    const analysis = fakeAnalysis();
    const puzzles = extractPuzzles(analysis, 'w', 1000);
    expect(puzzles.map(p => [p.ply, p.category, p.solution[0], p.playedSan])).toEqual([[17, 'blunder', 'e1g1', 'a3'], [21, 'mistake', 'f3d5', 'Nxd5']]);
    expect(puzzles[0].accepted).toEqual(['e1g1']);
    expect(puzzles.map(p => p.phase)).toEqual(['opening', 'middlegame']);
    expect(puzzles[0].tags).toEqual(['material']);
    expect(puzzles[0].id).toBe(puzzleId(puzzles[0].fen, 'e1g1'));
    expect(extractPuzzles(analysis, 'b')).toEqual([]);
    expect(isCorrect(puzzles[0], 'e1g1')).toBe(true);
    expect(isCorrect(puzzles[0], 'a2a3')).toBe(false);
  });
  it('schedules reviews in Leitner boxes', () => {
    const [puzzle] = extractPuzzles(fakeAnalysis(), 'w', 0);
    const solved = schedule(puzzle, true, 0);
    expect([solved.box, solved.due, solved.solved, solved.attempts]).toEqual([1, INTERVALS[1], 1, 1]);
    const failed = schedule(solved, false, 0);
    expect([failed.box, failed.due]).toEqual([0, INTERVALS[0]]);
    const { queue, due } = trainingQueue([solved, { ...failed, id: 'other' }], 1);
    expect(due).toBe(0);
    expect(queue[0].id).toBe('other');
  });
});

describe('themed exercises from the Lichess puzzle database', () => {
  const rows = JSON.parse(readFileSync('src/data/puzzles.json', 'utf8')) as PuzzleRow[];
  it('ships a legal, theme-balanced selection', () => {
    expect(rows.length).toBeGreaterThan(3000);
    for (const row of rows) {
      const chess = new Chess(row[1]);
      for (const move of row[2].split(' ')) expect(() => chess.move(move), `${row[0]} ${move}`).not.toThrow();
      expect(row[3]).toBeGreaterThanOrEqual(400);
    }
    for (const theme of THEMES) expect(rows.filter(r => r[4].split(' ').includes(theme)).length, theme).toBeGreaterThanOrEqual(20);
  });
  it('applies the opponent move first and accepts the line or any mate', () => {
    const puzzle = themePuzzle(['01c3W', '3r1rk1/ppp1qp1p/6p1/8/4p1b1/3BP3/PPP2RPP/RN3QK1 w - - 0 17', 'd3c4 d8d1 f1d1 g4d1', 1144, 'pin middlegame short'], 0);
    expect(puzzle).toMatchObject({ id: 'l01c3W', color: 'b', lastMove: 'd3c4', solution: ['d8d1', 'f1d1', 'g4d1'], rating: 1144 });
    expect(isCorrect(puzzle, 'd8d1', 0)).toBe(true);
    expect(isCorrect(puzzle, 'g4d1', 0)).toBe(false);
    expect(isCorrect(puzzle, 'g4d1', 2)).toBe(true);
    expect(isCorrect(puzzle, 'a7a6', 0, true)).toBe(true);
  });
  it('picks puzzles near the user’s rating, unseen first, and updates the rating', () => {
    const picked = pickThemed(rows, 'fork', 1500, 10, new Set(), () => 0);
    expect(picked).toHaveLength(10);
    expect(picked.every(r => r[4].split(' ').includes('fork') && Math.abs(r[3] - 1500) < 250)).toBe(true);
    const seen = new Set(picked.map(r => `l${r[0]}`));
    expect(pickThemed(rows, 'fork', 1500, 10, seen, () => 0).some(r => seen.has(`l${r[0]}`))).toBe(false);
    expect(updateRating(1500, 1500, true)).toBe(1520);
    expect(updateRating(1500, 1500, false, 50)).toBe(1490);
  });
});

describe('progress across games', () => {
  const base = (overrides: Partial<GameRecord>): GameRecord => ({ ...buildRecord(fakeAnalysis(), 'w'), ...overrides });
  it('summarises a game from the user’s side', () => {
    const record = buildRecord(fakeAnalysis(), 'w');
    expect(record).toMatchObject({ color: 'w', me: 'tester', opponent: 'rival', result: 'loss', errors: 2, timeTroubleErrors: 2, timeClass: 'blitz', opening: 'Italian Game: Two Knights Defense', date: '2026-12-10' });
    expect(record.tags).toEqual({ material: 1, king: 1 });
    expect(myColor({ White: 'Tester', Black: 'x' }, ['tester'])).toBe('w');
    expect(myColor({ White: 'a', Black: 'b' }, ['tester'])).toBeUndefined();
    expect(keyMoments(fakeAnalysis(), 'w').map(m => m.san)).toEqual(['a3', 'Nxd5']);
    expect(openingFamily('Sicilian Defense: Najdorf Variation')).toBe('Sicilian Defense');
  });
  it('aggregates records into stats, advice and recommended themes', () => {
    const records = [base({ id: 'a', date: '2026-12-01', accuracy: 60 }), base({ id: 'b', date: '2026-12-02', accuracy: 70, color: 'b', result: 'win' }),
      base({ id: 'c', date: '2026-12-03', accuracy: 80, result: 'draw' }), base({ id: 'd', date: '2026-12-04', accuracy: 90 })];
    const stats = progressStats(records);
    expect(stats).toMatchObject({ games: 4, wins: 1, draws: 1, losses: 2, accuracy: 75, trend: [60, 70, 80, 90], recent: 85, previous: 65 });
    expect(stats.weakestPhase).toBe('middlegame');
    expect(stats.perGame.blunder).toBe(1);
    expect(stats.timeTroubleShare).toBe(1);
    expect(stats.openings[0]).toMatchObject({ name: 'Italian Game', games: 4 });
    const advice = recommendations(stats, 3).map(a => a.key);
    expect(advice).toEqual(expect.arrayContaining(['advice.puzzles', 'advice.blunders', 'advice.time', 'advice.middlegame']));
    const themes = recommendedThemes(stats).map(r => r.theme);
    expect(themes.slice(0, 2)).toEqual(['hangingPiece', 'trappedPiece']);
    expect(themes).toContain('middlegame');
    expect(recommendations(progressStats([])).map(a => a.key)).toEqual(['advice.more']);
    expect(recommendedThemes(progressStats([])).map(r => r.reason)).toEqual(['why.basics', 'why.basics', 'why.basics']);
  });
});

describe('piece sets', () => {
  it('has a generated stylesheet with all twelve pieces for every bundled set', () => {
    for (const set of PIECE_SETS.filter(s => s !== 'cburnett')) {
      const css = readFileSync(`src/ui/pieces/${set}.css`, 'utf8');
      expect(css.match(/background-image:url\('data:image\/svg\+xml;base64,/g), set).toHaveLength(12);
    }
  });
});
