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
import { readBackup } from '../../src/training/store';
import { buildRecord, currentScale, keyMoments, myColor, openingFamily, progressStats, recommendations, recommendedThemes, timeClass, THEMES, type GameRecord } from '../../src/training/insights';
import { PIECE_SETS } from '../../src/ui/appearance';
import { EnginePool, poolSize } from '../../src/engine/pool';
import type { Engine, SearchPosition } from '../../src/engine/types';
import { bookMoves, cardsOnLine, deviations, gameTree, myOpenings, openingErrors, openingMoves, openingName, positionKey, suggestRepertoire, type Book } from '../../src/training/repertoire';
import { fromChessCom, openingGames } from '../../src/training/library';
import { LEVELS, levelFor, playPgn, playResult } from '../../src/training/play';
import { guessGrade, POINTS } from '../../src/training/guess';
import { CONVERSION, extractConversion, scoreText } from '../../src/training/conversion';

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
    // White errs once in each phase; Black never does.
    expect(white.opening).toBeLessThan(60);
    expect(white.middlegame).toBeLessThan(60);
    expect(phaseAccuracy(analysis, 'b', phases).opening).toBeCloseTo(100, 1);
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
    // Solving it again before it is due is practice: it cannot reach "mastered" in one sitting.
    const again = schedule(schedule(solved, true, 1), true, 2);
    expect([again.box, again.due, again.solved, again.attempts]).toEqual([1, INTERVALS[1], 3, 3]);
    expect(schedule(again, true, INTERVALS[1]).box).toBe(2);
    expect(schedule(again, false, 3).box).toBe(0);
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
  it('moves accuracies saved on the older scale to the current one, once', () => {
    const old = currentScale(base({ rules: undefined, accuracy: 80, opponentAccuracy: null }));
    expect(old.accuracy).toBeCloseTo(75.33);
    expect(old.opponentAccuracy).toBeNull();
    expect(currentScale(base({ accuracy: 80 })).accuracy).toBe(80);
  });
  it('reads only OpenChess training backups', () => {
    expect(readBackup(null)).toBeUndefined();
    expect(readBackup({ app: 'other', kind: 'training', version: 1, stores: {} })).toBeUndefined();
    const stores = readBackup({ app: 'openchess', kind: 'training', version: 1, stores: { puzzles: [{ id: 'a' }, null, { x: 1 }], games: 'no', extra: [{ id: 'b' }] } });
    expect(stores).toEqual({ puzzles: [{ id: 'a' }], games: [], repertoire: [], library: [], conversions: [] });
  });
  it('aggregates records into stats, advice and recommended themes', () => {
    const phases = { opening: 90, middlegame: 60, endgame: null };
    const records = [base({ id: 'a', date: '2026-12-01', accuracy: 60, phases }), base({ id: 'b', date: '2026-12-02', accuracy: 70, color: 'b', result: 'win', phases }),
      base({ id: 'c', date: '2026-12-03', accuracy: 80, result: 'draw', phases }), base({ id: 'd', date: '2026-12-04', accuracy: 90, phases })];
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

describe('parallel analysis', () => {
  it('sizes the pool to the machine and never runs two searches on one engine', async () => {
    expect(poolSize(12)).toBe(6); expect(poolSize(8)).toBe(4); expect(poolSize(2)).toBe(1); expect(poolSize(1)).toBe(1); expect(poolSize(16, true)).toBe(2);
    const running = new Set<number>(); let peak = 0; let overlap = false;
    const fake = (id: number): Engine => ({ init: async () => undefined, dispose: () => undefined, evaluate: async (position: SearchPosition) => {
      if (running.has(id)) overlap = true;
      running.add(id); peak = Math.max(peak, running.size);
      await new Promise(resolve => setTimeout(resolve, 5)); running.delete(id);
      return { fen: position.fen, depth: 1, lines: [] };
    } });
    const pool = new EnginePool([fake(1), fake(2), fake(3)]);
    const position = parseGame('1. e4 *').positions[0];
    await Promise.all(Array.from({ length: 10 }, () => pool.evaluate(position, 1)));
    expect(peak).toBe(3); expect(overlap).toBe(false);
  });
});

describe('opening repertoire', () => {
  // A tiny book: the positions after 1.e4, 1.e4 e5, 1.e4 e5 2.Nf3 and 1.e4 c5.
  const named = new Map<string, string>();
  for (const [line, name] of [[['e2e4'], "King's Pawn Game"], [['e2e4', 'e7e5'], "King's Pawn Game"], [['e2e4', 'e7e5', 'g1f3'], "King's Knight Opening"], [['e2e4', 'c7c5'], 'Sicilian Defense']] as const) {
    const chess = new Chess(); for (const move of line) chess.move(move); named.set(positionKey(chess.fen()), name);
  }
  const book: Book = fen => { const name = named.get(positionKey(fen)); return name ? { eco: 'X', name } : undefined; };
  const record = (pgn: string, result: GameRecord['result'], early: GameRecord['early'] = []): GameRecord => ({ ...buildRecord(fakeAnalysis(), 'w'), pgn, result, color: 'w', early });
  const records = [
    record('1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'win'),
    record('1. e4 e5 2. Qh5 Nc6 3. Bc4 *', 'loss', [{ ply: 3, category: 'mistake', loss: 12, best: 'g1f3' }]),
    record('1. e4 e5 2. Qh5 g6 *', 'loss', [{ ply: 3, category: 'inaccuracy', loss: 6, best: 'g1f3' }]),
    record('1. e4 c5 2. Nf3 d6 *', 'draw'),
  ];
  const tree = gameTree(records, 'w');
  it('builds a tree of the user’s games with results and graded errors', () => {
    const root = tree.get(positionKey(new Chess().fen()))!;
    expect(root.games).toBe(4); expect(root.moves.get('e2e4')).toMatchObject({ games: 4, points: 1.5, decided: 4 });
    const afterE5 = new Chess(); afterE5.move('e4'); afterE5.move('e5');
    const node = tree.get(positionKey(afterE5.fen()))!;
    expect(node.moves.get('d1h5')).toMatchObject({ games: 2, errors: 2, best: 'g1f3' });
    expect(node.line).toEqual(['e2e4', 'e7e5']);
  });
  it('suggests a repertoire: most played moves, Stockfish’s move where the habit fails, every opponent reply', () => {
    const cards = suggestRepertoire(tree, 'w', book, 0);
    const byLine = new Map(cards.map(card => [card.line.join(' '), card]));
    expect(byLine.get('')).toMatchObject({ move: 'e2e4', san: 'e4', source: 'games' });
    expect(byLine.get('e2e4 e7e5')).toMatchObject({ move: 'g1f3', san: 'Nf3' }); // Qh5 failed twice: Nf3 instead
    expect(byLine.get('e2e4 c7c5')).toMatchObject({ move: 'g1f3' });
    expect(byLine.get('e2e4 e7e5 g1f3 b8c6')).toMatchObject({ move: 'f1c4' });
    expect(cards.every(card => card.color === 'w' && card.box === 0)).toBe(true);
    expect(cardsOnLine(cards, 'w', ['e2e4', 'e7e5', 'g1f3', 'b8c6']).map(card => card.san)).toEqual(['e4', 'Nf3', 'Bc4']);
  });
  it('finds where the user leaves the book and their recurring opening errors', () => {
    const start = bookMoves(new Chess().fen(), book);
    expect(start.map(move => move.san)).toEqual(['e4']);
    expect(openingName(['e2e4', 'e7e5', 'g1f3', 'b8c6'], book)).toBe("King's Knight Opening");
    const found = deviations(tree, 'w', book);
    expect(found.map(d => d.played.san)).toContain('Qh5');
    expect(found.find(d => d.played.san === 'Qh5')!.book.map(b => b.san)).toEqual(['Nf3']);
    expect(openingErrors(tree, 'w', book)[0].move).toMatchObject({ san: 'Qh5', errors: 2 });
  });
  it('imports chess.com games for the tree and summarises the user’s openings', () => {
    const game = (white: string, black: string, result: [string, string], pgn: string, url: string) => ({ url, pgn, end_time: 1_765_000_000, time_class: 'blitz', rules: 'chess', white: { username: white, rating: 1200, result: result[0] }, black: { username: black, rating: 1250, result: result[1] } });
    const pgn = '[Event "Live Chess"]\n[Link "https://www.chess.com/game/live/1"]\n\n1. e4 {[%clk 0:04:59.9]} 1... c5 {[%clk 0:04:58]} 2. Nf3 {[%clk 0:04:57]} 2... d6 1-0';
    const won = fromChessCom(game('Tester', 'rival', ['win', 'resigned'], pgn, 'https://www.chess.com/game/live/1'), 'tester')!;
    expect(won).toMatchObject({ color: 'w', result: 'win', opponent: 'rival', user: 'tester', date: '2025-12-06' });
    expect(won.pgn).not.toContain('%clk');
    expect(fromChessCom(game('rival', 'Tester', ['win', 'checkmated'], pgn, 'x'), 'tester')).toMatchObject({ color: 'b', result: 'loss' });
    expect(fromChessCom(game('rival', 'Tester', ['repetition', 'repetition'], pgn, 'x'), 'tester')!.result).toBe('draw');
    expect(fromChessCom(game('a', 'b', ['win', 'resigned'], pgn, 'x'), 'tester')).toBeUndefined();
    expect(openingMoves(pgn)!.map(move => move.san)).toEqual(['e4', 'c5', 'Nf3', 'd6']);
    expect(openingMoves('1.e4!? e5 (1... c5 2. Nf3) 2.Nf3 $1 Nc6 *')!.map(move => move.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(openingMoves('[FEN "7k/P7/8/8/8/8/6PP/6K1 w - - 0 1"]\n\n1. a8=Q+ *')).toBeUndefined();
    // An analysed copy of the same game replaces the imported one.
    const analysed = record(pgn, 'win');
    expect(openingGames([analysed], [won, { ...won, id: 'other' }])).toHaveLength(2);
    // Imported games count in the tree, but not against a move's error rate (they were never graded).
    const tree = gameTree([...records, { ...won, pgn: '1. e4 e5 2. Qh5 Nc6 *' }, { ...won, pgn: '1. e4 e5 2. Qh5 Nc6 *' }], 'w');
    const afterE5 = new Chess(); afterE5.move('e4'); afterE5.move('e5');
    expect(tree.get(positionKey(afterE5.fen()))!.moves.get('d1h5')).toMatchObject({ games: 4, graded: 2, errors: 2 });
    const stats = myOpenings(records, 'w', book);
    expect(stats.map(o => [o.name, o.games, o.wins, o.draws, o.losses])).toEqual([["King's Pawn Game", 2, 0, 0, 2], ["King's Knight Opening", 1, 1, 0, 0], ['Sicilian Defense', 1, 0, 1, 0]]);
    expect(stats.map(o => o.line.join(' '))).toEqual(['e2e4', 'e2e4 e7e5 g1f3', 'e2e4 c7c5']);
  });
});

describe('play and guess the move', () => {
  it('maps ratings to levels and writes a PGN the analyser accepts', () => {
    expect(LEVELS).toHaveLength(10); expect(levelFor(1500)).toBe(5); expect(levelFor(400)).toBe(1); expect(levelFor(3300)).toBe(10);
    const chess = new Chess(); for (const move of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(move);
    expect(playResult(chess, 'w')).toBe('loss'); expect(playResult(chess, 'b')).toBe('win');
    const pgn = playPgn(chess, 'b', 'tester', 4, 'win');
    const game = parseGame(pgn);
    expect(game.headers).toMatchObject({ White: 'Stockfish (level 4)', Black: 'tester', Result: '0-1' });
    expect(game.moves).toHaveLength(4);
    const fromPosition = new Chess('7k/P7/8/8/8/8/6PP/6K1 w - - 0 1'); fromPosition.move('a8=Q+');
    expect(parseGame(playPgn(fromPosition, 'w', 'tester', 2)).initialFen).toBe('7k/P7/8/8/8/8/6PP/6K1 w - - 0 1');
  });
  it('grades guesses with the review thresholds', () => {
    expect(guessGrade(0, true)).toBe('best'); expect(guessGrade(1.5, false)).toBe('excellent'); expect(guessGrade(4, false)).toBe('good');
    expect(guessGrade(8, false)).toBe('inaccuracy'); expect(guessGrade(15, false)).toBe('mistake'); expect(guessGrade(40, false)).toBe('blunder');
    expect([POINTS.best, POINTS.good, POINTS.inaccuracy, POINTS.blunder]).toEqual([5, 4, 2, 0]);
  });
});

describe('convert your advantage', () => {
  /** The fake game re-scored: White (tester) is +5 from move 7, keeps it, then collapses to -4 and loses. */
  function thrown(scores: (i: number) => number): Analysis {
    const analysis = fakeAnalysis();
    analysis.positions = analysis.positions.map((p, i) => ({ ...p, lines: p.lines.map(l => ({ ...l, score: { type: 'cp' as const, value: scores(i) } })) }));
    return analysis;
  }
  it('takes the first clearly winning position, with the user to move, of a game they did not win', () => {
    const drill = extractConversion(thrown(i => i < 12 ? 30 : i < 17 ? 500 : -400), 'w', 1000)!;
    expect(drill.ply).toBe(13); expect(drill.color).toBe('w'); expect(drill.result).toBe('loss');
    expect(drill.fen).toBe(fakeAnalysis().positions[12].fen); expect(drill.win).toBeGreaterThanOrEqual(CONVERSION.minWin);
    expect(drill.worst).toBeLessThanOrEqual(CONVERSION.thrownWin); expect(drill.due).toBe(1000); expect(drill.box).toBe(0);
    expect(scoreText(drill.score, 'w')).toBe('+5.0');
  });
  it('ignores wins, the opponent side, advantages never thrown and positions that were not clearly winning', () => {
    expect(extractConversion(thrown(i => i < 12 ? 30 : i < 17 ? 500 : -400), 'b')).toBeUndefined();
    expect(extractConversion(thrown(i => i < 12 ? 30 : 500), 'w')).toBeUndefined();
    expect(extractConversion(thrown(i => i < 12 ? 30 : i < 17 ? 200 : -400), 'w')).toBeUndefined();
    const won = thrown(i => i < 12 ? 30 : i < 17 ? 500 : -400); won.game.headers.Result = '1-0';
    expect(extractConversion(won, 'w')).toBeUndefined();
  });
  it('keeps the same id when the game is analysed again', () => {
    const a = extractConversion(thrown(i => i < 12 ? 30 : i < 17 ? 500 : -400), 'w', 1)!;
    const b = extractConversion(thrown(i => i < 12 ? 30 : i < 17 ? 600 : -300), 'w', 2)!;
    expect(a.id).toBe(b.id);
  });
  it('shows scores from the user side', () => {
    expect(scoreText({ type: 'cp', value: -420 }, 'b')).toBe('+4.2');
    expect(scoreText({ type: 'mate', value: 3 }, 'w')).toBe('M3');
    expect(scoreText({ type: 'mate', value: 3 }, 'b')).toBe('-M3');
  });
});
