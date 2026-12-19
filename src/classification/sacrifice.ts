import { Chess, type Color, type Square } from 'chess.js';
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
/** Static exchange on `square` for the side to move: what it wins by capturing there with its cheapest legal piece first. */
export function exchangeGain(chess: Chess, square: Square): number {
  const target = chess.get(square);
  if (!target || !chess.attackers(square, chess.turn()).length) return 0;
  const captures = chess.moves({ verbose: true }).filter(m => m.to === square);
  if (!captures.length) return 0;
  const cheapest = captures.reduce((a, b) => CONFIG.material[b.piece] < CONFIG.material[a.piece] ? b : a);
  chess.move(cheapest); const gain = CONFIG.material[target.type] - exchangeGain(chess, square); chess.undo();
  return Math.max(0, gain);
}
/** Material a move puts at risk: what it gives up now plus the best capture of a knight, bishop, rook or queen it leaves to the opponent. */
function staticRisk(chess: Chess, color: Color, before: number): number {
  const pieces = chess.board().flat().filter(p => p && p.color === color && 'nbrq'.includes(p.type));
  return before - material(chess, color) + Math.max(0, ...pieces.map(p => exchangeGain(chess, p!.square)));
}
/** What `color` would win next by a static exchange if it could move again: a counter-threat that pays for the material left hanging. */
function threat(chess: Chess, color: Color): number {
  const fields = chess.fen().split(' '); fields[1] = color; fields[3] = '-';
  let board: Chess; try { board = new Chess(fields.join(' ')); } catch { return 0; }
  return Math.max(0, ...board.board().flat().filter(p => p && p.color !== color && p.type !== 'k').map(p => exchangeGain(board, p!.square)));
}
/** Sacrifice in material points, as chess.com counts it: a piece the line gives up (accepted in the PV) or leaves
 * capturable (declined because taking loses), beyond what the safest legal move would already lose (forks, pins).
 * A piece left hanging while the move threatens at least as much in return is a counter-attack, not a sacrifice. */
export function sacrificeSize(fen: string, playedUci: string, pv: string[]): number {
  const chess = new Chess(fen); const color = chess.turn(); const before = material(chess, color);
  const risk = (move: string | { from: string; to: string; promotion?: string }, offered = false) => {
    try { chess.move(move); } catch { return undefined; }
    try { const r = staticRisk(chess, color, before); return offered && r > 0 && threat(chess, color) >= r ? 0 : r; } finally { chess.undo(); }
  };
  const played = risk(playedUci, true);
  if (played === undefined) return 0;
  const offered = Math.max(played, sacrificeEvidence(fen, playedUci, pv));
  if (offered < CONFIG.brilliant.minSacrifice) return 0;
  const safest = Math.min(...chess.moves({ verbose: true }).map(m => risk(m) ?? Infinity));
  const size = offered - Math.max(0, safest);
  return size >= CONFIG.brilliant.minSacrifice ? size : 0;
}
