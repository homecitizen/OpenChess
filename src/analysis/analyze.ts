import { t } from '../i18n';
import { Chess, type Color } from 'chess.js';
import type { Game } from '../chess/game';
import { uci } from '../chess/game';
import type { Engine, EngineLine, Evaluation } from '../engine/types';
import { classify, nearBrilliant, type ClassificationInput, type Grade } from '../classification/classify';
import { CATEGORIES, CONFIG, type Category } from '../classification/config';
import { gameAccuracy, playerRating } from '../classification/accuracy';
import { explainMove, type Explanation } from '../explanations/explain';
import { EnginePool } from '../engine/pool';

export interface AnalyzedMove extends Grade { ply: number; san: string; uci: string; color: Color; playedLine: EngineLine; explanation: Explanation }
export interface PlayerSummary { accuracy: number | null; counts: Record<Category, number> }
export interface Analysis { game: Game; depth: number; positions: Evaluation[]; moves: AnalyzedMove[]; players: Record<Color, PlayerSummary>; createdAt: string }
export interface Progress { done: number; total: number; stage: string }

function terminal(chess: Chess): Evaluation | undefined {
  if (chess.isCheckmate()) return { fen: chess.fen(), depth: 0, terminal: 'mate', lines: [{ rank: 1, depth: 0, score: { type: 'mate', value: chess.turn() === 'w' ? -1 : 1 }, moves: [] }] };
  if (chess.isDraw()) return { fen: chess.fen(), depth: 0, terminal: 'draw', lines: [{ rank: 1, depth: 0, score: { type: 'cp', value: 0 }, moves: [] }] };
}
export async function analyzeGame(game: Game, source: Engine, depth: number, signal?: AbortSignal, onProgress?: (p: Progress) => void): Promise<Analysis> {
  if (!Number.isInteger(depth) || depth < 8 || depth > 24) throw new Error(t('analysis.depthRange'));
  // A single engine is wrapped so concurrent searches queue instead of colliding.
  const engine = source instanceof EnginePool ? source : new EnginePool([source]);
  const moves: AnalyzedMove[] = [];
  const total = game.positions.length + game.moves.length;
  let done = 0;
  const checkAbort = () => { if (signal?.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError'); };
  const report = (stage: string) => { onProgress?.({ done, total, stage }); };
  report(t('analysis.preparing')); checkAbort(); await engine.init(); checkAbort();
  // Searches run concurrently when the engine is a pool; classification stays in game order.
  const replay = new Chess(game.initialFen); const finals: (Evaluation | undefined)[] = [];
  for (const [i] of game.positions.entries()) { finals.push(terminal(replay)); if (i < game.moves.length) replay.move(uci(game.moves[i])); }
  report(t('analysis.evaluating', { i: 1, total: game.positions.length }));
  const positions: Evaluation[] = await Promise.all(game.positions.map(async (position, i) => {
    checkAbort();
    const evaluation = finals[i] ?? await engine.evaluate(position, depth, signal);
    done++; report(t('analysis.evaluated', { i: done })); return evaluation;
  }));
  checkAbort();
  const playedLines = await Promise.all(game.moves.map(async (move, i): Promise<EngineLine> => {
    const token = uci(move); const before = positions[i]; const after = positions[i + 1];
    // A real terminal state (including repetition) must override PV search scores.
    if (after.terminal) return { ...after.lines[0], moves: [token], depth: before.depth };
    return before.lines.find(line => line.moves[0] === token) ?? (await engine.evaluate(game.positions[i], depth, signal, token)).lines[0];
  }));
  const ratings = { w: playerRating(game.headers, 'w'), b: playerRating(game.headers, 'b') };
  // Stockfish often needs more depth to see that a sacrifice works. Returns the deeper input only if it proves Brilliant.
  const verifySacrifice = async (input: ClassificationInput, position: Game['positions'][number]): Promise<ClassificationInput | undefined> => {
    const deeper = depth + CONFIG.brilliant.extraDepth;
    try {
      const before = await engine.evaluate(position, deeper, signal);
      const played = before.lines.find(line => line.moves[0] === input.move) ?? (await engine.evaluate(position, deeper, signal, input.move)).lines[0];
      const verified = { ...input, before, played };
      return classify(verified).category === 'brilliant' ? verified : undefined;
    } catch { checkAbort(); return undefined; }
  };
  for (const [i, move] of game.moves.entries()) {
    checkAbort(); report(t('analysis.classifying', { i: i + 1, total: game.moves.length, san: move.san }));
    const token = uci(move);
    const input: ClassificationInput = { before: positions[i], played: playedLines[i], afterFen: move.after, move: token, color: move.color,
      rating: ratings[move.color], previousOpponentLoss: moves[i - 1]?.loss, previousOpponentScore: positions[i - 1]?.lines[0].score,
      previous: i ? { fen: game.positions[i - 1].fen, move: uci(game.moves[i - 1]) } : undefined };
    const verified = !positions[i + 1].terminal && nearBrilliant(input) && classify(input).category !== 'brilliant' ? await verifySacrifice(input, game.positions[i]) : undefined;
    const { before, played } = verified ?? input; positions[i] = before;
    const grade = classify(verified ?? input);
    moves.push({ ...grade, ply: i + 1, san: move.san, uci: token, color: move.color, playedLine: played,
      explanation: explainMove(move.before, token, before.lines[0], { grade, played }) });
    done++; report(t('analysis.classified', { i: i + 1 }));
  }
  const summary = (color: Color): PlayerSummary => {
    const own = moves.filter(m => m.color === color);
    return { accuracy: gameAccuracy(own), counts: Object.fromEntries(CATEGORIES.map(c => [c, own.filter(m => m.category === c).length])) as Record<Category, number> };
  };
  checkAbort();
  return { game, depth, positions, moves, players: { w: summary('w'), b: summary('b') }, createdAt: new Date().toISOString() };
}
