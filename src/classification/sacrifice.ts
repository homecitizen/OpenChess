import { Chess, type Color, type Square } from 'chess.js';
import { CONFIG } from './config';

export function material(chess: Chess, color: Color): number {
  return chess.board().flat().reduce((sum, p) => sum + (p ? CONFIG.material[p.type] * (p.color === color ? 1 : -1) : 0), 0);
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
/** The same position with `color` to move, as if the other side had passed; undefined when chess.js rejects it. */
function withTurn(chess: Chess, color: Color): Chess | undefined {
  const fields = chess.fen().split(' '); fields[1] = color; fields[3] = '-';
  try { return new Chess(fields.join(' ')); } catch { return undefined; }
}
/** The most the side to move can win by one static exchange against any piece or pawn. */
const bestGain = (chess: Chess) => Math.max(0, ...chess.board().flat().filter(p => p && p.color !== chess.turn() && p.type !== 'k').map(p => exchangeGain(chess, p!.square)));

/** The opponent's last move and the position before it. */
export interface PreviousMove { fen: string; move: string }
/** The move takes back on the square where the opponent has just captured. */
export function isRecapture(previous: PreviousMove | undefined, move: string): boolean {
  if (!previous || move.slice(2, 4) !== previous.move.slice(2, 4)) return false;
  try { return !!new Chess(previous.fen).move(previous.move).captured; } catch { return false; }
}
/** A piece the opponent can win after a move, and what surrounds the offer. Points as in `CONFIG.material`. */
export interface Offer {
  /** What the opponent wins by taking, what the move had captured, and the balance given up. */
  gain: number; captured: number; net: number;
  /** The piece on offer is the one that moved (otherwise it was left behind). */
  moved: boolean;
  /** Left behind while the move threatens to win at least as much elsewhere: a counter-attack. */
  counterattack: boolean;
  /** The moved piece is taken but at least as much is won back at once: closer to an exchange. */
  wonBack: boolean;
  /** Something is recaptured on the same square, so the piece was defended. */
  defended: boolean;
  /** The move itself recaptures where the opponent has just captured. */
  recapture: boolean;
  /** The same piece could already be taken a move ago and the opponent declined. */
  stale: boolean;
  /** A piece left behind that was already hanging before the move. */
  alreadyHanging: boolean;
}
/** The knight, bishop, rook or queen a move leaves the opponent to win by a static exchange, or undefined if there is none. */
export function pieceOffer(fen: string, token: string, previous?: PreviousMove): Offer | undefined {
  const chess = new Chess(fen); const color = chess.turn(); const other: Color = color === 'w' ? 'b' : 'w';
  const before = withTurn(chess, other);
  let move; try { move = chess.move(token); } catch { return undefined; }
  const offers = chess.board().flat().flatMap(p => p && p.color === color && 'nbrq'.includes(p.type) ? [{ square: p.square, type: p.type, gain: exchangeGain(chess, p.square) }] : [])
    .sort((a, b) => b.gain - a.gain || Number(b.square === move.to) - Number(a.square === move.to));
  const top = offers[0];
  if (!top || top.gain < CONFIG.brilliant.minSacrifice) return undefined;
  const moved = top.square === move.to; const captured = move.captured ? CONFIG.material[move.captured] : 0;
  // The capture that leaves the mover least to win back, and what is won back on that very square.
  let wonBack = Infinity; let onSquare = 0;
  for (const capture of chess.moves({ verbose: true }).filter(m => m.to === top.square)) {
    chess.move(capture); const gain = bestGain(chess);
    if (gain < wonBack) { wonBack = gain; onSquare = exchangeGain(chess, top.square); }
    chess.undo();
  }
  const next = moved ? undefined : withTurn(chess, color);
  const earlier = previous ? new Chess(previous.fen) : undefined;
  const origin = moved ? move.from : top.square; const old = earlier?.get(origin);
  const stale = !!earlier && old?.color === color && (moved || old.type === top.type) && exchangeGain(earlier, origin) >= CONFIG.brilliant.minSacrifice;
  const recapture = !!move.captured && isRecapture(previous, token);
  return {
    gain: top.gain, captured, net: top.gain - captured, moved, recapture, stale,
    counterattack: !!next && bestGain(next) >= top.gain,
    wonBack: moved && wonBack !== Infinity && wonBack >= top.gain, defended: onSquare >= 1,
    alreadyHanging: !moved && !!before && exchangeGain(before, top.square) >= CONFIG.brilliant.minSacrifice,
  };
}
/**
 * How much an offer looks like the ones chess.com calls Brilliant; 0 or more is a Brilliant. `win` is the mover's win
 * percentage after the move and `lead` their material lead before it. The weights are fitted, see DECISIONS.md.
 */
export function brilliantScore(offer: Offer, win: number, lead: number): number {
  const w = CONFIG.brilliant.weights;
  return w.base + w.win * (win - 50) / 50 + w.lead * Math.max(-3, Math.min(9, lead)) / 3
    + (offer.counterattack ? w.counterattack : 0) + (offer.wonBack ? w.wonBack : 0) + (offer.defended ? w.defended : 0)
    + (offer.recapture ? w.recapture : 0) + (offer.stale ? w.stale : 0) + (offer.alreadyHanging ? w.alreadyHanging : 0);
}
