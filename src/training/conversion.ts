import type { Color } from 'chess.js';
import type { Analysis } from '../analysis/analyze';
import type { Score } from '../engine/types';
import { winPercent } from '../classification/accuracy';
import { hashText, type Review } from './puzzles';

/**
 * Thresholds, in the mover's win percentage (the same curve as the review). 80% is about +3.8 pawns: clearly
 * winning. The advantage counts as thrown when a later position falls to 60% or less (about +1.1).
 */
export const CONVERSION = { minWin: 80, thrownWin: 60 };

/** A position from one of the user's games that they were clearly winning and did not win, to be played out again. */
export interface Conversion extends Review {
  id: string;
  /** Start position, with the user (`color`) to move. */
  fen: string; color: Color; lastMove?: string;
  /** Engine score and win percentage for the user at the start, and the lowest win percentage reached later in the game. */
  score: Score; win: number; worst: number;
  result: 'draw' | 'loss'; ply: number;
  white: string; black: string; date?: string; opening?: string;
  pgn: string; depth: number;
  /** Last attempts, newest last: 'win', 'draw', 'loss' or 'resigned'. */
  history?: string[];
}

const known = (value?: string) => value && value.trim() !== '?' ? value : undefined;
function gameResult(result: string | undefined, color: Color): 'win' | 'draw' | 'loss' | undefined {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return color === 'w' ? 'win' : 'loss';
  if (result === '0-1') return color === 'b' ? 'win' : 'loss';
}

/**
 * The first position where the user, to move, was clearly winning in a game they drew or lost, if the advantage
 * was really thrown afterwards (not, say, a loss on time in a position that stayed winning).
 */
export function extractConversion(analysis: Analysis, color: Color, now = Date.now()): Conversion | undefined {
  const { game, positions, moves } = analysis;
  const result = gameResult(game.headers.Result, color);
  if (!result || result === 'win') return undefined;
  const wins = positions.map(p => p.lines[0] ? winPercent(p.lines[0].score, color) : undefined);
  const start = moves.findIndex((move, i) => move.color === color && !positions[i].terminal && (wins[i] ?? 0) >= CONVERSION.minWin);
  if (start < 0) return undefined;
  const later = wins.slice(start + 1).filter((w): w is number => w !== undefined);
  const worst = Math.min(...later.length ? later : [100]);
  if (worst > CONVERSION.thrownWin) return undefined;
  const position = positions[start];
  const opening = moves.reduce<string | undefined>((name, move) => move.opening ? `${move.opening.eco} ${move.opening.name}` : name, undefined);
  return {
    id: `c${hashText(`${position.fen.split(' ').slice(0, 4).join(' ')}|${color}`)}`, fen: position.fen, color, lastMove: game.positions[start].moves.at(-1),
    score: position.lines[0].score, win: wins[start]!, worst, result, ply: start + 1,
    white: known(game.headers.White) ?? '?', black: known(game.headers.Black) ?? '?', date: known(game.headers.Date)?.replace(/\./g, '-'), opening,
    pgn: game.pgn, depth: analysis.depth, box: 0, due: now, attempts: 0, solved: 0, createdAt: now,
  };
}

/** Engine score from the user's side, as shown to them: "+4.2" or "M3". */
export function scoreText(score: Score, color: Color): string {
  const sign = color === 'w' ? 1 : -1; const value = score.value * sign;
  if (score.type === 'mate') return `${value > 0 ? '' : '-'}M${Math.abs(value)}`;
  return `${value >= 0 ? '+' : ''}${(value / 100).toFixed(1)}`;
}
