import { Chess } from 'chess.js';
import type { Analysis } from '../analysis/analyze';
import type { Score } from '../engine/types';
import { CATEGORY, type Category } from '../classification/config';
import { readClocks } from './clock';

/** Standard Numeric Annotation Glyphs, readable by Lichess, ChessBase and chess.com. */
const NAG: Partial<Record<Category, string>> = { brilliant: '$3', great: '$1', inaccuracy: '$6', mistake: '$2', miss: '$2', blunder: '$4' };
const ALTERNATIVE: Category[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];

function evalTag(score: Score): string {
  return score.type === 'mate' ? `#${score.value}` : (score.value / 100).toFixed(2);
}
/** `h:mm:ss` with tenths when present, as chess.com and Lichess write `[%clk]`. */
export function clockTag(seconds: number): string {
  const tenths = Math.round(seconds * 10); const whole = Math.floor(tenths / 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(whole / 3600)}:${pad(Math.floor(whole % 3600 / 60))}:${pad(whole % 60)}${tenths % 10 ? `.${tenths % 10}` : ''}`;
}
const commentText = (text: string) => text.replace(/[{}]/g, '');

/** SAN moves with PGN numbering ("3... g6 4. Nf3"), stopping at the first illegal token. */
export function pgnLine(fen: string, moves: string[], limit = 8): string {
  const chess = new Chess(fen); const parts: string[] = [];
  let number = Number(fen.split(' ')[5]); let white = fen.split(' ')[1] === 'w';
  for (const [i, move] of moves.slice(0, limit).entries()) {
    let san: string;
    try { san = chess.move(move).san; } catch { break; }
    parts.push(white ? `${number}. ${san}` : i === 0 ? `${number}... ${san}` : san);
    if (!white) number++;
    white = !white;
  }
  return parts.join(' ');
}

function wrap(tokens: string[], width = 80): string {
  const lines: string[] = []; let line = '';
  for (const token of tokens) {
    if (line && line.length + token.length + 1 > width) { lines.push(line); line = token; }
    else line = line ? `${line} ${token}` : token;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

/**
 * Annotated PGN of the analysed main line: NAG symbols, `[%eval]` and `[%clk]` comments, the category of
 * each move and, after every inaccuracy, mistake, miss or blunder, the engine's alternative as a variation.
 */
export function annotatedPgn(analysis: Analysis, annotator = 'OpenChess'): string {
  const { game } = analysis;
  const headers: Record<string, string> = { ...game.headers, Annotator: `${annotator} · Stockfish 19 · depth ${analysis.depth}` };
  const clocks = readClocks(game.pgn, game.moves.length);
  const tokens: string[] = []; let needNumber = true;
  const lastBook = analysis.moves.reduce((last, move, i) => move.category === 'book' ? i : last, -1);
  for (const [i, move] of game.moves.entries()) {
    const number = Number(move.before.split(' ')[5]);
    if (move.color === 'w') tokens.push(`${number}.`); else if (needNumber) tokens.push(`${number}...`);
    const grade = analysis.moves[i]; const after = analysis.positions[i + 1];
    tokens.push(move.san + (grade && NAG[grade.category] ? ` ${NAG[grade.category]}` : ''));
    needNumber = false;
    const notes: string[] = [];
    if (after && !after.terminal) notes.push(`[%eval ${evalTag(after.lines[0].score)}]`);
    if (clocks[i] !== undefined) notes.push(`[%clk ${clockTag(clocks[i]!)}]`);
    if (grade && grade.category !== 'book') notes.push(`${CATEGORY[grade.category].label}.`);
    if (grade?.opening && i === lastBook) notes.push(`${grade.opening.eco} ${commentText(grade.opening.name)}.`);
    if (notes.length) { tokens.push(`{ ${notes.join(' ')} }`); needNumber = true; }
    const best = analysis.positions[i]?.lines[0];
    if (grade && ALTERNATIVE.includes(grade.category) && best?.moves.length) {
      const line = pgnLine(move.before, best.moves, 6);
      if (line) { tokens.push(`( ${line} { [%eval ${evalTag(best.score)}] } )`); needNumber = true; }
    }
  }
  tokens.push(headers.Result ?? '*');
  const tagSection = Object.entries(headers).map(([key, value]) => `[${key} "${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`).join('\n');
  return `${tagSection}\n\n${wrap(tokens)}\n`;
}
