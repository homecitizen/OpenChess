import { Chess, DEFAULT_POSITION, type Color, type Move } from 'chess.js';
import type { Opening } from '../classification/openings';
import type { TreeGame } from './library';
import type { Review } from './puzzles';
import { TRAINABLE } from './puzzles';

/** Opening book lookup (the CC0 ECO positions), injected so this module stays light and testable. */
export type Book = (fen: string) => Opening | undefined;
/** Positions are compared without the move counters, so transpositions meet. */
export const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
export const cardId = (color: Color, fen: string) => `${color}:${positionKey(fen)}`;
export const START = DEFAULT_POSITION;

/** One move of the user's repertoire: in `fen` (their turn), they answer `move`. Reviewed with spaced repetition. */
export interface RepertoireCard extends Review {
  id: string; color: Color; fen: string; line: string[]; move: string; san: string;
  opening?: string; source: 'games' | 'book' | 'engine' | 'manual';
}
/** `graded`: games where the move was graded by an analysis (imported games are not), the base for `errors`. */
export interface TreeMove { uci: string; san: string; games: number; points: number; decided: number; graded: number; errors: number; loss: number; best?: string }
export interface TreeNode { key: string; fen: string; line: string[]; ply: number; games: number; moves: Map<string, TreeMove> }
export type Tree = Map<string, TreeNode>;

const points = (record: TreeGame) => record.result === 'win' ? 1 : record.result === 'draw' ? 0.5 : record.result === 'loss' ? 0 : undefined;

/** Every opening position of the user's games with one colour, and what was played there (by both sides). */
/**
 * The first moves of a PGN from the initial position, read straight from the move text (much faster than loading
 * the whole game, which matters with hundreds of imported games). Undefined for games from a set-up position.
 */
const parsed = new Map<string, Move[] | undefined>();
export function openingMoves(pgn: string, maxPly = 24): Move[] | undefined {
  const cacheKey = `${maxPly}:${pgn}`;
  if (parsed.has(cacheKey)) return parsed.get(cacheKey);
  let result: Move[] | undefined;
  const fen = /\[FEN "([^"]+)"\]/.exec(pgn)?.[1];
  if (!fen || fen === DEFAULT_POSITION) {
    let text = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    while (/\([^()]*\)/.test(text)) text = text.replace(/\([^()]*\)/g, ' ');
    const tokens = text.replace(/\$\d+/g, ' ').replace(/\d+\.+/g, ' ').split(/\s+/).filter(token => token && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token));
    const chess = new Chess(); result = [];
    for (const token of tokens.slice(0, maxPly)) { try { result.push(chess.move(token.replace(/[!?]+$/, ''))); } catch { break; } }
  }
  if (parsed.size > 5000) parsed.clear();
  parsed.set(cacheKey, result);
  return result;
}

export function gameTree(records: TreeGame[], color: Color, maxPly = 24): Tree {
  const tree: Tree = new Map();
  for (const record of records) {
    if (record.color !== color) continue;
    const history = openingMoves(record.pgn, maxPly);
    if (!history) continue; // only games from the initial position
    const early = new Map((record.early ?? []).map(move => [move.ply, move]));
    const result = points(record); const line: string[] = [];
    for (const [i, move] of history.slice(0, maxPly).entries()) {
      const key = positionKey(move.before);
      const node = tree.get(key) ?? { key, fen: move.before, line: [...line], ply: i, games: 0, moves: new Map() };
      node.games++; tree.set(key, node);
      const uci = move.from + move.to + (move.promotion ?? '');
      const entry = node.moves.get(uci) ?? { uci, san: move.san, games: 0, points: 0, decided: 0, graded: 0, errors: 0, loss: 0 };
      entry.games++;
      if (result !== undefined) { entry.points += result; entry.decided++; }
      const graded = early.get(i + 1);
      if (record.early && move.color === color) entry.graded++;
      if (graded && move.color === color) {
        entry.loss += graded.loss;
        if ((TRAINABLE as string[]).includes(graded.category) || graded.category === 'inaccuracy') { entry.errors++; entry.best ??= graded.best; }
      }
      node.moves.set(uci, entry); line.push(uci);
    }
  }
  return tree;
}

export interface BookMove { uci: string; san: string; opening: Opening }
/** Legal moves that stay in the opening book, with the name of the position they reach. */
export function bookMoves(fen: string, book: Book): BookMove[] {
  const chess = new Chess(fen); const result: BookMove[] = [];
  for (const move of chess.moves({ verbose: true })) {
    const opening = book(move.after);
    if (opening) result.push({ uci: move.from + move.to + (move.promotion ?? ''), san: move.san, opening });
  }
  return result;
}
/** The name of a position, or of the last named position on the way to it. */
export function openingName(line: string[], book: Book): string | undefined {
  const chess = new Chess(); let name: string | undefined;
  for (const move of line) { try { chess.move(move); } catch { break; } name = book(chess.fen())?.name ?? name; }
  return name;
}

const bad = (move: TreeMove) => move.errors > 0 && move.errors * 2 >= move.graded;
/**
 * A starting repertoire from the user's games: at each of their turns the move they play most, unless it
 * usually turned out to be an error (then Stockfish's choice); every reply opponents actually played is followed.
 */
export function suggestRepertoire(tree: Tree, color: Color, book: Book, now = Date.now(), maxPly = 20): RepertoireCard[] {
  const cards: RepertoireCard[] = []; const seen = new Set<string>();
  const visit = (fen: string, line: string[]) => {
    const key = positionKey(fen); const node = tree.get(key);
    if (!node || seen.has(key) || line.length >= maxPly) return;
    seen.add(key);
    const chess = new Chess(fen);
    if (chess.turn() !== color) {
      for (const reply of [...node.moves.values()].sort((a, b) => b.games - a.games)) { const next = new Chess(fen); try { next.move(reply.uci); } catch { continue; } visit(next.fen(), [...line, reply.uci]); }
      return;
    }
    const played = [...node.moves.values()].sort((a, b) => b.games - a.games || b.points - a.points);
    const choice = played.find(move => !bad(move));
    const engineMove = played.find(move => move.best)?.best;
    const uci = choice?.uci ?? engineMove;
    if (!uci) return;
    let san: string;
    try { san = new Chess(fen).move(uci).san; } catch { return; }
    const after = new Chess(fen); after.move(uci);
    cards.push(newCard(color, fen, line, uci, san, choice ? 'games' : 'engine', openingName([...line, uci], book), now));
    visit(after.fen(), [...line, uci]);
  };
  visit(START, []);
  return cards;
}
export function newCard(color: Color, fen: string, line: string[], move: string, san: string, source: RepertoireCard['source'], opening: string | undefined, now = Date.now()): RepertoireCard {
  return { id: cardId(color, fen), color, fen, line, move, san, opening, source, box: 0, due: now, attempts: 0, solved: 0, createdAt: now };
}

export interface Deviation { fen: string; line: string[]; played: TreeMove; book: BookMove[]; opening?: string }
/** Where the user leaves theory: positions still in the book where their move is not a book move. */
export function deviations(tree: Tree, color: Color, book: Book, limit = 8): Deviation[] {
  const found: Deviation[] = [];
  for (const node of tree.values()) {
    if (new Chess(node.fen).turn() !== color) continue;
    if (node.ply > 0 && !book(node.fen)) continue;
    const options = bookMoves(node.fen, book);
    if (!options.length) continue;
    for (const move of node.moves.values()) {
      if (options.some(option => option.uci === move.uci)) continue;
      found.push({ fen: node.fen, line: node.line, played: move, book: options, opening: openingName(node.line, book) });
    }
  }
  return found.sort((a, b) => b.played.games - a.played.games || a.line.length - b.line.length).slice(0, limit);
}

/** Opening moves the user keeps getting wrong (graded inaccuracy or worse in their games). */
export function openingErrors(tree: Tree, color: Color, book: Book, limit = 6) {
  const found: { fen: string; line: string[]; move: TreeMove; opening?: string }[] = [];
  for (const node of tree.values()) {
    if (new Chess(node.fen).turn() !== color) continue;
    for (const move of node.moves.values()) if (move.errors) found.push({ fen: node.fen, line: node.line, move, opening: openingName(node.line, book) });
  }
  return found.sort((a, b) => b.move.errors - a.move.errors || b.move.loss - a.move.loss).slice(0, limit);
}

/** Cards along one line (the user's turns only), for drilling a whole variation in order. */
export function cardsOnLine(cards: RepertoireCard[], color: Color, line: string[]): RepertoireCard[] {
  const byKey = new Map(cards.filter(card => card.color === color).map(card => [positionKey(card.fen), card]));
  const chess = new Chess(); const result: RepertoireCard[] = [];
  const take = () => { const card = byKey.get(positionKey(chess.fen())); if (card && chess.turn() === color) result.push(card); };
  take();
  for (const move of line) { try { chess.move(move); } catch { break; } take(); }
  return result;
}

export interface OpeningStat {
  name: string; line: string[]; games: number; wins: number; draws: number; losses: number;
  variations: { name: string; line: string[]; games: number }[];
}
/**
 * The openings the user plays with one colour, by family (the book name before the colon), most played first:
 * results, the line where the family is first reached, and its most frequent named variations.
 */
export function myOpenings(games: TreeGame[], color: Color, book: Book, maxPly = 20): OpeningStat[] {
  const families = new Map<string, OpeningStat & { lines: Map<string, number>; named: Map<string, { line: string[]; games: number }> }>();
  for (const game of games) {
    if (game.color !== color) continue;
    const moves = openingMoves(game.pgn, maxPly);
    if (!moves?.length) continue;
    let name: string | undefined; let familyLine: string[] = []; let nameLine: string[] = []; const line: string[] = [];
    for (const move of moves) {
      line.push(move.from + move.to + (move.promotion ?? ''));
      const found = book(move.after)?.name;
      if (!found) continue;
      if (!name || family(found) !== family(name)) familyLine = [...line];
      if (found !== name) nameLine = [...line];
      name = found;
    }
    if (!name) continue;
    const key = family(name);
    const entry = families.get(key) ?? { name: key, line: familyLine, games: 0, wins: 0, draws: 0, losses: 0, variations: [], lines: new Map(), named: new Map() };
    entry.games++;
    if (game.result === 'win') entry.wins++; else if (game.result === 'draw') entry.draws++; else if (game.result === 'loss') entry.losses++;
    const lineKey = familyLine.join(' '); entry.lines.set(lineKey, (entry.lines.get(lineKey) ?? 0) + 1);
    if (name !== key) { const variation = entry.named.get(name) ?? { line: nameLine, games: 0 }; variation.games++; entry.named.set(name, variation); }
    families.set(key, entry);
  }
  return [...families.values()].map(({ lines, named, ...stat }) => ({
    ...stat,
    line: [...lines.entries()].sort((a, b) => b[1] - a[1])[0][0].split(' ').filter(Boolean),
    variations: [...named.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.games - a.games).slice(0, 3),
  })).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
}
const family = (name: string) => name.split(':')[0].trim();
