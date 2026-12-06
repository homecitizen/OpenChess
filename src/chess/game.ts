import { Chess, DEFAULT_POSITION, type Color, type Move } from 'chess.js';
import type { SearchPosition } from '../engine/types';

export interface Game { pgn: string; headers: Record<string, string>; initialFen: string; moves: Move[]; positions: SearchPosition[] }
export function uci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string { return move.from + move.to + (move.promotion ?? ''); }
export function parseGame(pgn: string): Game {
  if (!pgn.trim()) throw new Error('Pega un PGN con al menos una jugada.');
  if (pgn.length > 500000) throw new Error('El PGN es demasiado grande (máximo 500 KB).');
  const chess = new Chess();
  try { chess.loadPgn(pgn); } catch (error) { throw new Error(`PGN inválido: ${error instanceof Error ? error.message : 'revisa las jugadas'}`); }
  const headers = chess.getHeaders();
  if (headers.Variant && !['standard', 'chess'].includes(headers.Variant.toLowerCase())) throw new Error('Solo se admite ajedrez estándar.');
  const moves = chess.history({ verbose: true });
  if (!moves.length) throw new Error('El PGN no contiene jugadas.');
  if (moves.length > 1000) throw new Error('Máximo 1.000 medias jugadas por análisis.');
  const initialFen = moves[0]?.before ?? headers.FEN ?? DEFAULT_POSITION;
  const replay = new Chess(initialFen);
  const positions: SearchPosition[] = [{ initialFen, moves: [], fen: replay.fen(), legalMoves: replay.moves().length }];
  for (const move of moves) {
    if (replay.isGameOver()) throw new Error('El PGN continúa después de una posición terminal.');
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
