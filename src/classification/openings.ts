import { Chess } from 'chess.js';
import eco from '../data/eco.json';
export interface Opening { eco: string; name: string }
const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const book = new Map<string, Opening>();
for (const entry of eco) {
  const chess = new Chess();
  for (const move of entry.moves.split(' ')) {
    chess.move(move);
    // Prefixes are also book moves; a full named position overrides a prefix label.
    if (!book.has(key(chess.fen()))) book.set(key(chess.fen()), { eco: entry.eco, name: entry.name });
  }
  book.set(key(chess.fen()), { eco: entry.eco, name: entry.name });
}
export const openingFor = (fen: string): Opening | undefined => book.get(key(fen));
