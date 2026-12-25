import { Chess, type Color } from 'chess.js';
import type { Analysis } from '../analysis/analyze';
import { playerRating, winLoss, winSlope } from '../classification/accuracy';
import { CONFIG, type Category } from '../classification/config';
import { gamePhases, type Phase } from './phases';

/** Spaced-repetition state shared by every kind of puzzle. */
export interface Review { box: number; due: number; attempts: number; solved: number; createdAt: number }
/** A position from one of the user's own games where they went wrong, to be solved again later. */
export interface Puzzle extends Review {
  kind?: 'game';
  id: string;
  /** Position to solve; `color` is to move. */
  fen: string; color: Color;
  /** Opponent move that led to the position, for the last-move highlight. */
  lastMove?: string;
  /** Engine line from `fen`; its first move is the main answer. */
  solution: string[];
  /** Every first move within the "excellent" loss band of the best one. */
  accepted: string[];
  /** What was played in the game, its category and its loss in win-percentage points. */
  played: string; playedSan: string; category: Category; loss: number;
  ply: number; phase: Phase; tags: string[];
  white: string; black: string; date?: string; opening?: string;
  /** To reopen the game: its PGN and the depth it was analysed at. */
  pgn: string; depth: number;
}
/**
 * A themed exercise from the Lichess puzzle database (CC0). `fen` is already after the opponent's move
 * (`lastMove`); the user plays `solution[0]`, `[2]`…, and the opponent's replies are played automatically.
 */
export interface ThemePuzzle extends Review {
  kind: 'theme';
  id: string; fen: string; color: Color; lastMove: string; solution: string[]; rating: number; themes: string[];
}
export type TrainingPuzzle = Puzzle | ThemePuzzle;

export const TRAINABLE: Category[] = ['blunder', 'mistake', 'miss'];
const MINUTE = 60_000; const DAY = 86_400_000;
/** Review intervals per box: a failed puzzle comes back in ten minutes, a mastered one in about a month. */
export const INTERVALS = [10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];
export const MASTERED_BOX = 4;

const known = (value?: string) => value && value.trim() !== '?' ? value : undefined;
/** Stable id: the same position and answer is the same puzzle, even if the game is re-analysed. */
export function puzzleId(fen: string, best: string): string { return `p${hashText(`${fen.split(' ').slice(0, 4).join(' ')}|${best}`)}`; }
/** Small non-cryptographic FNV-1a hash, enough for local ids. */
export function hashText(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(36);
}

/** Puzzles from the given side's blunders, mistakes and misses. */
export function extractPuzzles(analysis: Analysis, color: Color, now = Date.now()): Puzzle[] {
  const phases = gamePhases(analysis); const { game } = analysis;
  const opening = analysis.moves.reduce<string | undefined>((name, move) => move.opening ? `${move.opening.eco} ${move.opening.name}` : name, undefined);
  const puzzles: Puzzle[] = []; const slope = winSlope(playerRating(game.headers, color));
  for (const [i, move] of analysis.moves.entries()) {
    if (move.color !== color || !TRAINABLE.includes(move.category)) continue;
    const before = analysis.positions[i]; const best = before?.lines[0];
    if (!best?.moves.length || before.terminal) continue;
    const accepted = [...new Set(before.lines.filter(line => line.moves.length && winLoss(best.score, line.score, color, slope) <= CONFIG.loss.excellent).map(line => line.moves[0]))];
    if (accepted.includes(move.uci)) continue;
    puzzles.push({
      id: puzzleId(before.fen, best.moves[0]), fen: before.fen, color, lastMove: game.positions[i].moves.at(-1),
      solution: best.moves.slice(0, 8), accepted, played: move.uci, playedSan: move.san, category: move.category, loss: move.loss,
      ply: i + 1, phase: phases[i], tags: [...(move.explanation?.tags ?? [])],
      white: known(game.headers.White) ?? '?', black: known(game.headers.Black) ?? '?', date: known(game.headers.Date)?.replace(/\./g, '-'), opening,
      pgn: game.pgn, depth: analysis.depth, box: 0, due: now, attempts: 0, solved: 0, createdAt: now,
    });
  }
  return puzzles;
}

/**
 * Whether `move` solves the current step. Game puzzles accept any move within the "excellent" band of the
 * engine's best; themed puzzles follow their line, and any checkmate is always accepted (as on Lichess).
 */
export function isCorrect(puzzle: TrainingPuzzle, move: string, step = 0, mates = false): boolean {
  if (mates) return true;
  if (puzzle.kind === 'theme') return puzzle.solution[step] === move;
  return step === 0 ? puzzle.accepted.includes(move) : puzzle.solution[step] === move;
}

/**
 * Leitner step: a first-try solve moves a due puzzle up one box, a failure sends it back to the first.
 * Solving it again before it is due is extra practice: counted, but it neither moves it up nor delays the review.
 */
export function schedule<T extends Review>(puzzle: T, solved: boolean, now = Date.now()): T {
  if (solved && puzzle.due > now) return { ...puzzle, attempts: puzzle.attempts + 1, solved: puzzle.solved + 1 };
  const box = solved ? Math.min(INTERVALS.length - 1, puzzle.box + 1) : 0;
  return { ...puzzle, box, due: now + INTERVALS[box], attempts: puzzle.attempts + 1, solved: puzzle.solved + (solved ? 1 : 0) };
}

/** Due puzzles first (oldest due first); with none due, everything ordered by weakest box. */
export function trainingQueue<T extends Review>(puzzles: T[], now = Date.now()): { queue: T[]; due: number } {
  const due = puzzles.filter(p => p.due <= now).sort((a, b) => a.due - b.due);
  return { queue: due.length ? due : [...puzzles].sort((a, b) => a.box - b.box || a.due - b.due), due: due.length };
}

export function puzzleStats(puzzles: Review[], now = Date.now()) {
  return { total: puzzles.length, due: puzzles.filter(p => p.due <= now).length, mastered: puzzles.filter(p => p.box >= MASTERED_BOX).length };
}

/** Compact rows of src/data/puzzles.json: [id, FEN before the opponent move, UCI moves, rating, themes]. */
export type PuzzleRow = [string, string, string, number, string];
/** Applies the opponent's first move so the position is the one to solve. */
export function themePuzzle(row: PuzzleRow, now = Date.now()): ThemePuzzle {
  const [id, fen, moves, rating, themes] = row;
  const [lastMove, ...solution] = moves.split(' ');
  const chess = new Chess(fen); chess.move(lastMove);
  return { kind: 'theme', id: `l${id}`, fen: chess.fen(), color: chess.turn(), lastMove, solution, rating, themes: themes.split(' ').filter(Boolean),
    box: 0, due: now, attempts: 0, solved: 0, createdAt: now };
}

/**
 * Up to `count` puzzles of a theme near the given rating, preferring ones not seen yet.
 * `random` is injectable for tests.
 */
export function pickThemed(rows: PuzzleRow[], theme: string, rating: number, count = 10, seen: ReadonlySet<string> = new Set(), random = Math.random): PuzzleRow[] {
  const matching = rows.filter(row => row[4].split(' ').includes(theme));
  const scored = matching.map(row => ({ row, score: Math.abs(row[3] - rating) + (seen.has(`l${row[0]}`) ? 1000 : 0) + random() * 150 }));
  return scored.sort((a, b) => a.score - b.score).slice(0, count).map(s => s.row).sort((a, b) => a[3] - b[3]);
}

/** Elo-style puzzle rating: K is larger while few puzzles have been played. */
export function updateRating(rating: number, puzzleRating: number, solved: boolean, played = 0): number {
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  const k = played < 20 ? 40 : 20;
  return Math.round(Math.min(3000, Math.max(400, rating + k * ((solved ? 1 : 0) - expected))));
}
