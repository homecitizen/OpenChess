import { t } from '../i18n';
import { Chess, DEFAULT_POSITION, type Color, type Move } from 'chess.js';
import type { SearchPosition } from '../engine/types';

export interface Game { pgn: string; headers: Record<string, string>; initialFen: string; moves: Move[]; positions: SearchPosition[] }
export function uci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string { return move.from + move.to + (move.promotion ?? ''); }
export function parseGame(pgn: string): Game {
  if (!pgn.trim()) throw new Error(t('pgn.empty'));
  if (pgn.length > 500000) throw new Error(t('pgn.tooLarge'));
  const chess = new Chess();
  try { chess.loadPgn(pgn); } catch (error) { throw new Error(t('pgn.invalid', { message: error instanceof Error ? error.message : t('pgn.checkMoves') })); }
  const headers = chess.getHeaders();
  if (headers.Variant && !['standard', 'chess'].includes(headers.Variant.toLowerCase())) throw new Error(t('pgn.variant'));
  const moves = chess.history({ verbose: true });
  if (!moves.length) throw new Error(t('pgn.noMoves'));
  if (moves.length > 1000) throw new Error(t('pgn.tooLong'));
  const initialFen = moves[0]?.before ?? headers.FEN ?? DEFAULT_POSITION;
  const replay = new Chess(initialFen);
  const positions: SearchPosition[] = [{ initialFen, moves: [], fen: replay.fen(), legalMoves: replay.moves().length }];
  for (const move of moves) {
    if (replay.isGameOver()) throw new Error(t('pgn.afterEnd'));
    replay.move(uci(move));
    positions.push({ initialFen, moves: [...positions.at(-1)!.moves, uci(move)], fen: replay.fen(), legalMoves: replay.moves().length });
  }
  return { pgn: chess.pgn(), headers, initialFen, moves, positions };
}
export function other(color: Color): Color { return color === 'w' ? 'b' : 'w'; }
export function sanLine(fen: string, moves: string[], limit = 8): string {
  const chess = new Chess(fen); const san: string[] = [];
  for (const move of moves.slice(0, limit)) {
    try { san.push(chess.move(move).san); } catch { break; }
  }
  return san.join(' ');
}
export function numberedLine(fen: string, moves: string[], limit = 8): string {
  const chess = new Chess(fen); const parts: string[] = [];
  let number = Number(fen.split(' ')[5]); let white = fen.split(' ')[1] === 'w';
  for (const [i, move] of moves.slice(0, limit).entries()) {
    let san: string;
    try { san = chess.move(move).san; } catch { break; }
    parts.push(white ? `${number}. ${san}` : i === 0 ? `${number}… ${san}` : san);
    if (!white) number++;
    white = !white;
  }
  return parts.join(' ');
}
