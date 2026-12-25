import { t, type MessageKey } from '../i18n';
import { Chess, type Color } from 'chess.js';
import type { EngineLine, Evaluation, Score } from '../engine/types';
import { CONFIG, type Category } from './config';
import { lossAccuracy, winLoss, winPercent, winSlope } from './accuracy';
import { openingFor, type Opening } from './openings';
import { brilliantScore, exchangeGain, isRecapture, material, pieceOffer, type PreviousMove } from './sacrifice';

export interface ClassificationInput {
  before: Evaluation; afterFen: string; played: EngineLine; move: string; color: Color;
  previousOpponentLoss?: number; previousOpponentScore?: Score;
  /** The opponent's move just before this one: an offer they already declined, or a recapture, is rarely Brilliant. */
  previous?: PreviousMove;
  /** The player's rating: it decides how much win probability a loss costs. */
  rating?: number;
}
export interface Grade { category: Category; loss: number; accuracy: number; sacrifice: number; opening?: Opening; reason: string; reasonKey?: MessageKey }
const favorableMate = (s: Score, color: Color) => s.type === 'mate' && (color === 'w' ? s.value > 0 : s.value < 0);
/**
 * Points given up by a Brilliant move, or 0: a sound move, not a reply to check, that offers a piece worth more than what
 * it captures. The limits are more generous below the default curve's rating, never stricter above it; the score was
 * fitted with that curve.
 */
function brilliantOffer({ before, played, color, move, rating, previous }: ClassificationInput, limits: { maxLoss: number; minAfterWin: number }): number {
  const slope = Math.min(winSlope(rating), winSlope());
  if (winLoss(before.lines[0].score, played.score, color, slope) > limits.maxLoss || winPercent(played.score, color, slope) < limits.minAfterWin) return 0;
  const board = new Chess(before.fen); if (board.isCheck()) return 0;
  const offer = pieceOffer(before.fen, move, previous);
  return offer && offer.net > 0 && brilliantScore(offer, winPercent(played.score, color), material(board, color)) >= 0 ? offer.net : 0;
}
/** A sacrifice that only misses Brilliant by a few points of evaluation, so a deeper search may still prove it sound. */
export function nearBrilliant(input: ClassificationInput): boolean { return brilliantOffer(input, CONFIG.brilliant.near) > 0; }
export function classify(input: ClassificationInput): Grade {
  const { before, played, color, move } = input;
  const best = before.lines[0];
  if (!best) throw new Error(t('reason.noEvaluation'));
  const slope = winSlope(input.rating);
  const loss = winLoss(best.score, played.score, color, slope);
  const accuracy = lossAccuracy(loss);
  const result = (category: Category, reason: MessageKey | string, sacrifice = 0, opening?: Opening): Grade => reason.startsWith('reason.')
    ? { category, loss, accuracy, sacrifice, opening, reason: t(reason as MessageKey), reasonKey: reason as MessageKey }
    : { category, loss, accuracy, sacrifice, opening, reason };
  const opening = openingFor(input.afterFen);
  // Named traps/mating sequences in an ECO dataset must not conceal a tactical mate.
  if (opening && loss <= CONFIG.loss.good && best.score.type === 'cp' && played.score.type === 'cp')
    return result('book', `${opening.eco} · ${opening.name}`, 0, opening);
  const sacrifice = brilliantOffer(input, CONFIG.brilliant);
  if (sacrifice) return result('brilliant', 'reason.brilliant', sacrifice);
  const missedMate = favorableMate(best.score, color) && !favorableMate(played.score, color);
  // Mate missed while still winning easily, or allowed when already lost: the result does not change.
  const sign = color === 'w' ? 1 : -1; const { winning, lost } = CONFIG.decided;
  if (missedMate && played.score.type === 'cp' && played.score.value * sign >= winning) return result('good', 'reason.missedMate');
  if (best.score.type === 'cp' && best.score.value * sign <= -lost && played.score.type === 'mate' && !favorableMate(played.score, color)) return result('good', 'reason.good');
  const opponentError = (input.previousOpponentLoss ?? 0) >= CONFIG.miss.opponentErrorLoss;
  const tacticalGain = best.score.type === 'cp' && input.previousOpponentScore?.type === 'cp'
    && (best.score.value - input.previousOpponentScore.value) * (color === 'w' ? 1 : -1) >= CONFIG.miss.minGainCp;
  if (opponentError && (missedMate || (loss >= CONFIG.miss.minLoss && (tacticalGain || winPercent(best.score, color, slope) >= CONFIG.miss.winning))))
    return result('miss', missedMate ? 'reason.missMate' : 'reason.miss');
  if (missedMate && loss < CONFIG.loss.inaccuracy) return result('inaccuracy', 'reason.missedMate');
  if (loss > CONFIG.loss.mistake) return result('blunder', 'reason.blunder');
  if (loss > CONFIG.loss.inaccuracy) return result('mistake', 'reason.mistake');
  if (loss > CONFIG.loss.good) return result('inaccuracy', 'reason.inaccuracy');
  // Great: the only good move, unless it just takes something or takes back.
  const bestWin = winPercent(best.score, color, slope); const second = before.lines.find(l => l.moves[0] !== move);
  const gap = second ? bestWin - winPercent(second.score, color, slope) : 0;
  if (move === best.moves[0] && bestWin >= CONFIG.great.minWin && gap >= (opponentError ? CONFIG.great.gapAfterError : CONFIG.great.gap)
    && !isRecapture(input.previous, move)) {
    const board = new Chess(before.fen); const made = board.move(move);
    if (!made.captured || CONFIG.material[made.captured] <= exchangeGain(board, made.to)) return result('great', 'reason.great');
  }
  if (move === best.moves[0]) return result('best', 'reason.best');
  if (loss <= CONFIG.loss.excellent) return result('excellent', 'reason.excellent');
  return result('good', 'reason.good');
}
