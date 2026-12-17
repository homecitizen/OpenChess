import type { Color } from 'chess.js';
import { fetchArchives, fetchMonth, type PublicGame } from '../chesscom/api';
import type { GameRecord, Outcome } from './insights';

/** A game imported from chess.com for the opening tree only: no engine analysis, just the moves and the result. */
export interface LibraryGame {
  id: string; pgn: string; color: Color; result: Outcome; date: string;
  opponent: string; opponentElo?: number; timeClass?: string; source: 'chesscom'; user: string;
}
/** What the opening tree needs from a game: analysed records also carry graded moves (`early`). */
export type TreeGame = Pick<GameRecord, 'color' | 'pgn' | 'result' | 'early'>;

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

/** The user's side and result in a chess.com game; undefined when they did not play it. Clock comments are dropped. */
export function fromChessCom(game: PublicGame, user: string): LibraryGame | undefined {
  const me = user.trim().toLowerCase();
  const color: Color | undefined = game.white.username.toLowerCase() === me ? 'w' : game.black.username.toLowerCase() === me ? 'b' : undefined;
  if (!color) return undefined;
  const mine = color === 'w' ? game.white : game.black; const them = color === 'w' ? game.black : game.white;
  const result: Outcome = mine.result === 'win' ? 'win' : DRAWS.has(mine.result) ? 'draw' : 'loss';
  return {
    id: game.url, pgn: game.pgn.replace(/\s*\{\[%clk [^}]*\}/g, ''), color, result, date: new Date(game.end_time * 1000).toISOString().slice(0, 10),
    opponent: them.username, opponentElo: them.rating, timeClass: game.time_class, source: 'chesscom', user: me,
  };
}

export const gameLink = (pgn: string) => /\[Link "([^"]+)"\]/.exec(pgn)?.[1];

/** Analysed records and imported games together; an analysed copy wins, since it carries the error grades. */
export function openingGames(records: GameRecord[], library: LibraryGame[]): TreeGame[] {
  const analysed = new Set(records.map(record => gameLink(record.pgn)).filter(Boolean));
  return [...records, ...library.filter(game => !analysed.has(game.id))];
}

/** Downloads the user's last `months` monthly archives from the public chess.com API (newest first). */
export async function fetchChessComGames(user: string, months: number, signal?: AbortSignal, progress?: (month: string, games: number) => void): Promise<LibraryGame[]> {
  const archives = (await fetchArchives(user, signal)).slice(-months).reverse();
  const games: LibraryGame[] = [];
  for (const url of archives) {
    if (signal?.aborted) break;
    const month = url.split('/').slice(-2).join('-');
    progress?.(month, games.length);
    for (const game of await fetchMonth(user, month, signal)) { const entry = fromChessCom(game, user); if (entry) games.push(entry); }
  }
  return games;
}
