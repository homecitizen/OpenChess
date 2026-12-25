import type { Score } from '../engine/types';
import { CONFIG } from './config';
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export function winPercent(score: Score, color: 'w' | 'b' = 'w'): number {
  const sign = color === 'w' ? 1 : -1;
  if (score.type === 'mate') return score.value * sign > 0 ? 100 : score.value * sign < 0 ? 0 : 50;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.value * sign)) - 1);
}
export function winLoss(best: Score, played: Score, color: 'w' | 'b'): number { return Math.max(0, winPercent(best, color) - winPercent(played, color)); }
export function moveAccuracy(loss: number): number { return clamp(103.1668 * Math.exp(-CONFIG.accuracy.decay * Math.max(0, loss)) - 3.1669, 0, 100); }
export function gameAccuracy(moves: { accuracy: number; ply: number }[], whiteWins: number[]): number | null {
  if (!moves.length) return null;
  const windowSize = clamp(Math.floor(whiteWins.length / 10), 2, 8);
  const weights = moves.map(({ ply }) => {
    const start = clamp(ply - Math.floor(windowSize / 2), 0, Math.max(0, whiteWins.length - windowSize));
    const values = whiteWins.slice(start, start + windowSize);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return clamp(Math.sqrt(values.reduce((sum, n) => sum + (n - mean) ** 2, 0) / values.length), 0.5, 12);
  });
  const weighted = moves.reduce((sum, move, i) => sum + move.accuracy * weights[i], 0) / weights.reduce((a, b) => a + b, 0);
  // Floor at 1 like Lichess so a single 0% move does not zero the whole game.
  const harmonic = moves.length / moves.reduce((sum, move) => sum + 1 / Math.max(1, move.accuracy), 0);
  return clamp(CONFIG.accuracy.weighted * weighted + (1 - CONFIG.accuracy.weighted) * harmonic, 0, 100);
}
