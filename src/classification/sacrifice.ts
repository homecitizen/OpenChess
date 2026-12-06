import { Chess, type Color } from 'chess.js';
import { CONFIG } from './config';

export function material(chess: Chess, color: Color): number {
  return chess.board().flat().reduce((sum, p) => sum + (p ? CONFIG.material[p.type] * (p.color === color ? 1 : -1) : 0), 0);
}
/** A PV must accept material and keep it through the next response (or reach mate).
 * This rejects hanging-piece guesses, ordinary exchanges, and immediate recaptures.
 */
export function sacrificeEvidence(fen: string, playedUci: string, pv: string[]): number {
  const chess = new Chess(fen); const color = chess.turn(); const before = material(chess, color);
  if (pv[0] !== playedUci) return 0;
  let pending = 0;
  for (const [i, token] of pv.slice(0, CONFIG.brilliant.pvPlies).entries()) {
    try {
      const move = chess.move(token);
      const deficit = before - material(chess, color);
      if (move.color !== color && move.captured && i <= 3 && deficit >= CONFIG.brilliant.minSacrifice) pending = deficit;
      else if (pending && move.color === color) {
        if (deficit >= CONFIG.brilliant.minSacrifice || chess.isCheckmate()) return pending;
        pending = 0;
      }
    } catch { return 0; }
  }
  return 0;
}
