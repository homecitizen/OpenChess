import type { Score } from '../engine/types';
import { CONFIG } from './config';
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
/**
 * Steepness of the win curve for a player's rating: the same advantage is worth less between weaker players. Unknown
 * ratings use Lichess's curve, which matches about 1700. The constants are fitted to chess.com, see DECISIONS.md.
 */
export function winSlope(rating?: number): number {
  const { fallback, base, from, to, scale } = CONFIG.curve;
  return rating ? base * Math.exp((clamp(rating, from, to) - from) / scale) : fallback;
}
/** The rating a PGN gives for one side, if any. */
export function playerRating(headers: Record<string, string>, color: 'w' | 'b'): number | undefined {
  const rating = Number(headers[color === 'w' ? 'WhiteElo' : 'BlackElo']); return Number.isFinite(rating) && rating > 0 ? rating : undefined;
}
export function winPercent(score: Score, color: 'w' | 'b' = 'w', slope: number = CONFIG.curve.fallback): number {
  const sign = color === 'w' ? 1 : -1;
  if (score.type === 'mate') return score.value * sign > 0 ? 100 : score.value * sign < 0 ? 0 : 50;
  return 50 + 50 * (2 / (1 + Math.exp(-slope * score.value * sign)) - 1);
}
export function winLoss(best: Score, played: Score, color: 'w' | 'b', slope?: number): number { return Math.max(0, winPercent(best, color, slope) - winPercent(played, color, slope)); }
/** Accuracy for an average loss of win percentage. */
export function lossAccuracy(loss: number): number { return clamp(100 * Math.exp(-CONFIG.accuracy.decay * Math.max(0, loss)), 0, 100); }
/** Accuracy of a set of moves: from their average loss, where a single move counts for at most `maxLoss`. */
export function gameAccuracy(moves: { loss: number }[]): number | null {
  return moves.length ? lossAccuracy(moves.reduce((sum, move) => sum + Math.min(move.loss, CONFIG.accuracy.maxLoss), 0) / moves.length) : null;
}
