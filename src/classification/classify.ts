import { t, type MessageKey } from '../i18n';
import { Chess, type Color } from 'chess.js';
import type { EngineLine, Evaluation, Score } from '../engine/types';
import { CONFIG, type Category } from './config';
import { moveAccuracy, winLoss, winPercent } from './accuracy';
import { openingFor, type Opening } from './openings';
import { brilliantScore, material, pieceOffer, type PreviousMove } from './sacrifice';

export interface ClassificationInput {
  before: Evaluation; afterFen: string; played: EngineLine; move: string; color: Color;
  previousOpponentLoss?: number; previousOpponentScore?: Score;
  /** The opponent's move just before this one: an offer they already declined, or a recapture, is rarely Brilliant. */
  previous?: PreviousMove;
}
export interface Grade { category: Category; loss: number; accuracy: number; sacrifice: number; opening?: Opening; reason: string; reasonKey?: MessageKey }
const favorableMate = (s: Score, color: Color) => s.type === 'mate' && (color === 'w' ? s.value > 0 : s.value < 0);
export function classify(input: ClassificationInput): Grade {
  const { before, played, color, move } = input;
  const best = before.lines[0];
  if (!best) throw new Error(t('reason.noEvaluation'));
  const loss = winLoss(best.score, played.score, color);
  const accuracy = moveAccuracy(loss);
  const result = (category: Category, reason: MessageKey | string, sacrifice = 0, opening?: Opening): Grade => reason.startsWith('reason.')
    ? { category, loss, accuracy, sacrifice, opening, reason: t(reason as MessageKey), reasonKey: reason as MessageKey }
    : { category, loss, accuracy, sacrifice, opening, reason };
  const opening = openingFor(input.afterFen);
  // Named traps/mating sequences in an ECO dataset must not conceal a tactical mate.
  if (opening && loss <= CONFIG.loss.good && best.score.type === 'cp' && played.score.type === 'cp')
    return result('book', `${opening.eco} · ${opening.name}`, 0, opening);
  const missedMate = favorableMate(best.score, color) && !favorableMate(played.score, color);
  const opponentError = (input.previousOpponentLoss ?? 0) >= CONFIG.miss.opponentErrorLoss;
  const tacticalGain = best.score.type === 'cp' && input.previousOpponentScore?.type === 'cp'
    && (best.score.value - input.previousOpponentScore.value) * (color === 'w' ? 1 : -1) >= CONFIG.miss.minGainCp;
  if (opponentError && (missedMate || (loss >= CONFIG.miss.minLoss && (tacticalGain || winPercent(best.score, color) >= CONFIG.miss.winning))))
    return result('miss', missedMate ? 'reason.missMate' : 'reason.miss');
  if (missedMate && loss < CONFIG.loss.inaccuracy) return result('inaccuracy', 'reason.missedMate');
  if (loss > CONFIG.loss.mistake) return result('blunder', 'reason.blunder');
  if (loss > CONFIG.loss.inaccuracy) return result('mistake', 'reason.mistake');
  if (loss > CONFIG.loss.good) return result('inaccuracy', 'reason.inaccuracy');
  const second = before.lines[1];
  // Brilliant: a sound move, not a reply to check, that offers a piece worth more than what it captures.
  const win = winPercent(played.score, color);
  if (loss <= CONFIG.brilliant.maxLoss && win >= CONFIG.brilliant.minAfterWin) {
    const board = new Chess(before.fen);
    const offer = board.isCheck() ? undefined : pieceOffer(before.fen, move, input.previous);
    if (offer && offer.net > 0 && brilliantScore(offer, win, material(board, color)) >= 0) return result('brilliant', 'reason.brilliant', offer.net);
  }
  const bestWin = winPercent(best.score, color);
  const secondWin = second ? winPercent(second.score, color) : bestWin;
  const changesOutcome = (bestWin >= CONFIG.great.winning && secondWin < CONFIG.great.winning)
    || (bestWin >= CONFIG.great.losing && secondWin < CONFIG.great.losing)
    || (second && favorableMate(best.score, color) && !favorableMate(second.score, color));
  // A forced legal move is not a discovery. Require an evaluated alternative.
  if (move === best.moves[0] && second && bestWin - secondWin >= CONFIG.great.gap && changesOutcome)
    return result('great', 'reason.great');
  if (move === best.moves[0]) return result('best', 'reason.best');
  if (loss <= CONFIG.loss.excellent) return result('excellent', 'reason.excellent');
  return result('good', 'reason.good');
}
