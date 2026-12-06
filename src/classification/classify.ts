import type { Color } from 'chess.js';
import type { EngineLine, Evaluation, Score } from '../engine/types';
import { CONFIG, type Category } from './config';
import { moveAccuracy, winLoss, winPercent } from './accuracy';
import { openingFor, type Opening } from './openings';
import { sacrificeEvidence } from './sacrifice';

export interface ClassificationInput {
  before: Evaluation; afterFen: string; played: EngineLine; move: string; color: Color;
  previousOpponentLoss?: number; previousOpponentScore?: Score;
}
export interface Grade { category: Category; loss: number; accuracy: number; sacrifice: number; opening?: Opening; reason: string }
const favorableMate = (s: Score, color: Color) => s.type === 'mate' && (color === 'w' ? s.value > 0 : s.value < 0);
export function classify(input: ClassificationInput): Grade {
  const { before, played, color, move } = input;
  const best = before.lines[0];
  if (!best) throw new Error('No hay evaluación previa para clasificar.');
  const loss = winLoss(best.score, played.score, color);
  const accuracy = moveAccuracy(loss);
  const result = (category: Category, reason: string, sacrifice = 0, opening?: Opening): Grade => ({ category, loss, accuracy, sacrifice, opening, reason });
  const opening = openingFor(input.afterFen);
  // Named traps/mating sequences in an ECO dataset must not conceal a tactical mate.
  if (opening && loss <= CONFIG.loss.good && best.score.type === 'cp' && played.score.type === 'cp')
    return result('book', `${opening.eco} · ${opening.name}`, 0, opening);
  const missedMate = favorableMate(best.score, color) && !favorableMate(played.score, color);
  const opponentError = (input.previousOpponentLoss ?? 0) >= CONFIG.miss.opponentErrorLoss;
  const tacticalGain = best.score.type === 'cp' && input.previousOpponentScore?.type === 'cp'
    && (best.score.value - input.previousOpponentScore.value) * (color === 'w' ? 1 : -1) >= CONFIG.miss.minGainCp;
  if (opponentError && (missedMate || (loss >= CONFIG.miss.minLoss && (tacticalGain || winPercent(best.score, color) >= CONFIG.miss.winning))))
    return result('miss', missedMate ? 'Había un mate forzado tras el error del rival y ya no se conserva.' : 'No se aprovecha la oportunidad táctica que dejó el rival.');
  if (missedMate && loss < CONFIG.loss.inaccuracy) return result('inaccuracy', 'Se pierde un mate forzado, aunque se conserva ventaja.');
  if (loss > CONFIG.loss.mistake) return result('blunder', 'La jugada cambia mucho las posibilidades de ganar.');
  if (loss > CONFIG.loss.inaccuracy) return result('mistake', 'La jugada cede una ventaja importante al rival.');
  if (loss > CONFIG.loss.good) return result('inaccuracy', 'Había una continuación más precisa.');
  const sacrifice = sacrificeEvidence(before.fen, move, played.moves);
  const second = before.lines[1];
  const alternativeWin = second ? winPercent(second.score, color) : 100;
  if (loss <= CONFIG.brilliant.maxLoss && sacrifice >= CONFIG.brilliant.minSacrifice
    && alternativeWin < CONFIG.brilliant.maxBeforeWin && winPercent(played.score, color) >= CONFIG.brilliant.minAfterWin)
    return result('brilliant', 'Sacrificio real aceptado en la línea del motor, con compensación suficiente.', sacrifice);
  const bestWin = winPercent(best.score, color);
  const secondWin = second ? winPercent(second.score, color) : bestWin;
  const changesOutcome = (bestWin >= CONFIG.great.winning && secondWin < CONFIG.great.winning)
    || (bestWin >= CONFIG.great.losing && secondWin < CONFIG.great.losing)
    || (second && favorableMate(best.score, color) && !favorableMate(second.score, color));
  // A forced legal move is not a discovery. Require an evaluated alternative.
  if (move === best.moves[0] && second && bestWin - secondWin >= CONFIG.great.gap && changesOutcome)
    return result('great', 'Única continuación claramente superior que conserva o cambia el resultado.');
  if (move === best.moves[0]) return result('best', 'Primera elección de Stockfish a esta profundidad.');
  if (loss <= CONFIG.loss.excellent) return result('excellent', 'Prácticamente tan fuerte como la mejor jugada.');
  return result('good', 'Mantiene la mayor parte de las posibilidades de la posición.');
}
