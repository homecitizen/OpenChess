import type { Color } from 'chess.js';
import type { Analysis } from '../analysis/analyze';
import { gameAccuracy, winPercent } from '../classification/accuracy';

export const PHASES = ['opening', 'middlegame', 'endgame'] as const;
export type Phase = typeof PHASES[number];

/** Queens, rooks, bishops and knights of both sides. */
function majorsAndMinors(board: string): number { return (board.match(/[qrbnQRBN]/g) ?? []).length; }
/** Fewer than four own pieces left on the back rank means the side has developed. */
function backRankSparse(board: string): boolean {
  const ranks = board.split('/');
  const count = (rank: string, pieces: RegExp) => (rank.match(pieces) ?? []).length;
  return count(ranks[7] ?? '', /[QRBNK]/g) < 4 || count(ranks[0] ?? '', /[qrbnk]/g) < 4;
}

/**
 * Phase of the position before each move, in the spirit of Lichess's Divider: the middlegame starts once
 * pieces are traded or developed (book moves always stay in the opening), and the endgame once six or
 * fewer queens, rooks and minor pieces remain. Phases never go back.
 */
export function gamePhases(analysis: Pick<Analysis, 'moves' | 'game'>): Phase[] {
  const lastBook = analysis.moves.reduce((last, move, i) => move.category === 'book' ? i : last, -1);
  let phase: Phase = 'opening';
  return analysis.game.moves.map((move, i) => {
    const board = move.before.split(' ')[0];
    if (majorsAndMinors(board) <= 6) phase = 'endgame';
    else if (phase === 'opening' && i > lastBook && (majorsAndMinors(board) <= 12 || backRankSparse(board) || i >= 24)) phase = 'middlegame';
    return phase;
  });
}

/** Lichess-style accuracy restricted to one player's moves in each phase; null when they made none there. */
export function phaseAccuracy(analysis: Pick<Analysis, 'moves' | 'game' | 'positions'>, color: Color, phases = gamePhases(analysis)): Record<Phase, number | null> {
  const wins = analysis.positions.map(p => winPercent(p.lines[0].score));
  return Object.fromEntries(PHASES.map(phase => [phase,
    gameAccuracy(analysis.moves.filter((m, i) => m.color === color && phases[i] === phase), wins)])) as Record<Phase, number | null>;
}
