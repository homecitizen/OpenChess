import type { Color } from 'chess.js';
import type { Analysis, AnalyzedMove } from '../analysis/analyze';
import { CONFIG, type Category } from '../classification/config';
import type { MessageKey } from '../i18n';
import { inTimeTrouble, parseTimeControl, readClocks } from './clock';
import { PHASES, phaseAccuracy, type Phase } from './phases';
import { hashText, TRAINABLE } from './puzzles';

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily';
export const TIME_CLASSES: TimeClass[] = ['rapid', 'blitz', 'bullet', 'classical', 'daily'];
export type Outcome = 'win' | 'draw' | 'loss' | 'unknown';
/** Compact per-game summary from the user's side, kept beyond the analysis cache. */
export interface GameRecord {
  id: string; date: string; analyzedAt: string;
  color: Color; me: string; opponent: string; myElo?: number; opponentElo?: number;
  result: Outcome; accuracy: number | null; opponentAccuracy: number | null;
  phases: Record<Phase, number | null>; counts: Record<Category, number>;
  moves: number; opening?: string; timeClass?: TimeClass;
  errors: number; timeTroubleErrors: number; tags: Record<string, number>;
  depth: number; pgn: string;
  /** The user's opening moves (first 30 plies) with their grade and Stockfish's choice, for the repertoire. Absent in older records. */
  early?: EarlyMove[];
  /** Rules version that graded it. Absent in records from before version 5, whose accuracies use the older, more generous scale. */
  rules?: number;
}
export interface EarlyMove { ply: number; category: Category; loss: number; best?: string }

const known = (value?: string) => value && value.trim() !== '?' ? value.trim() : undefined;
export const ERRORS: Category[] = TRAINABLE;

/** The side the user played, from the names they told us (chess.com, Lichess…), case-insensitively. */
export function myColor(headers: Record<string, string>, names: string[]): Color | undefined {
  const wanted = names.map(n => n.trim().toLowerCase()).filter(Boolean);
  if (wanted.includes(known(headers.White)?.toLowerCase() ?? '\0')) return 'w';
  if (wanted.includes(known(headers.Black)?.toLowerCase() ?? '\0')) return 'b';
}

export function timeClass(timeControl?: string): TimeClass | undefined {
  if (timeControl?.includes('/')) return 'daily';
  const control = parseTimeControl(timeControl);
  if (!control) return undefined;
  const estimate = control.base + 40 * control.increment;
  return estimate < 180 ? 'bullet' : estimate < 480 ? 'blitz' : estimate < 1500 ? 'rapid' : 'classical';
}

function outcome(result: string | undefined, color: Color): Outcome {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return color === 'w' ? 'win' : 'loss';
  if (result === '0-1') return color === 'b' ? 'win' : 'loss';
  return 'unknown';
}

/** Opening family: "Sicilian Defense: Najdorf Variation" → "Sicilian Defense". */
export function openingFamily(name?: string): string | undefined { return name?.split(':')[0].trim() || undefined; }

export const recordId = (pgn: string) => `g${hashText(pgn)}`;
export function buildRecord(analysis: Analysis, color: Color): GameRecord {
  const { game } = analysis; const h = game.headers;
  const own = analysis.moves.map((move, i) => ({ move, i })).filter(({ move }) => move.color === color);
  const control = parseTimeControl(h.TimeControl);
  const clocks = readClocks(game.pgn, game.moves.length);
  const errors = own.filter(({ move }) => ERRORS.includes(move.category));
  const tags: Record<string, number> = {};
  for (const { move } of errors) for (const tag of move.explanation?.tags ?? []) tags[tag] = (tags[tag] ?? 0) + 1;
  const opening = analysis.moves.reduce<string | undefined>((name, move) => move.opening?.name ?? name, undefined);
  const date = known(h.Date)?.replace(/\./g, '-');
  const elo = (value?: string) => /^\d+$/.test(value ?? '') ? Number(value) : undefined;
  return {
    id: recordId(game.pgn), date: date && !date.includes('?') ? date : analysis.createdAt.slice(0, 10), analyzedAt: analysis.createdAt,
    color, me: known(h[color === 'w' ? 'White' : 'Black']) ?? '?', opponent: known(h[color === 'w' ? 'Black' : 'White']) ?? '?',
    myElo: elo(h[color === 'w' ? 'WhiteElo' : 'BlackElo']), opponentElo: elo(h[color === 'w' ? 'BlackElo' : 'WhiteElo']),
    result: outcome(h.Result, color), accuracy: analysis.players[color].accuracy, opponentAccuracy: analysis.players[color === 'w' ? 'b' : 'w'].accuracy,
    phases: phaseAccuracy(analysis, color), counts: { ...analysis.players[color].counts },
    moves: own.length, opening, timeClass: timeClass(h.TimeControl),
    errors: errors.length, timeTroubleErrors: errors.filter(({ i }) => inTimeTrouble(clocks[i], control)).length, tags, depth: analysis.depth, pgn: game.pgn,
    early: own.filter(({ move }) => move.ply <= 30).map(({ move, i }) => ({ ply: move.ply, category: move.category, loss: Math.round(move.loss * 10) / 10, best: analysis.positions[i]?.lines[0]?.moves[0] })),
    rules: CONFIG.version,
  };
}

/** The biggest errors of one side (or both), in game order. */
export function keyMoments(analysis: Analysis, color?: Color, limit = 3): AnalyzedMove[] {
  return analysis.moves.filter(m => (!color || m.color === color) && ERRORS.includes(m.category))
    .sort((a, b) => b.loss - a.loss).slice(0, limit).sort((a, b) => a.ply - b.ply);
}

const average = (values: (number | null | undefined)[]) => {
  const numbers = values.filter((v): v is number => typeof v === 'number');
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
};
const scoreOf = (records: GameRecord[]) => {
  const decided = records.filter(r => r.result !== 'unknown');
  return decided.length ? decided.reduce((sum, r) => sum + (r.result === 'win' ? 1 : r.result === 'draw' ? 0.5 : 0), 0) / decided.length * 100 : null;
};

export interface OpeningStat { name: string; games: number; accuracy: number | null; score: number | null }
export interface ProgressStats {
  games: number; wins: number; draws: number; losses: number;
  accuracy: number | null; trend: number[]; recent: number | null; previous: number | null;
  phases: Record<Phase, number | null>; weakestPhase?: Phase; strongestPhase?: Phase;
  perGame: Record<'blunder' | 'mistake' | 'miss', number>;
  tags: Record<string, number>; errors: number; timeTroubleShare: number | null;
  byColor: Record<Color, { games: number; accuracy: number | null; score: number | null }>;
  openings: OpeningStat[];
}

/**
 * Accuracies saved before rules version 5 moved to the current scale, so the trend does not show a false drop.
 * Linear fit over 438 player-games measured on both scales: unbiased on average, about ±4 points per game.
 */
export function currentScale(record: GameRecord): GameRecord {
  if (record.rules) return record;
  const convert = (value: number | null) => value === null ? null : 13.65 + 0.771 * value;
  return { ...record, accuracy: convert(record.accuracy), opponentAccuracy: convert(record.opponentAccuracy),
    phases: Object.fromEntries(PHASES.map(p => [p, convert(record.phases[p])])) as GameRecord['phases'] };
}
/** Chronological order: game date, then analysis time. */
export function sortRecords(records: GameRecord[]): GameRecord[] { return [...records].sort((a, b) => a.date.localeCompare(b.date) || a.analyzedAt.localeCompare(b.analyzedAt)); }

export function progressStats(input: GameRecord[]): ProgressStats {
  const records = sortRecords(input);
  const accuracies = records.map(r => r.accuracy).filter((v): v is number => v !== null);
  const phases = Object.fromEntries(PHASES.map(p => [p, average(records.map(r => r.phases[p]))])) as Record<Phase, number | null>;
  const ranked = PHASES.filter(p => phases[p] !== null).sort((a, b) => phases[a]! - phases[b]!);
  const tags: Record<string, number> = {};
  for (const record of records) for (const [tag, n] of Object.entries(record.tags)) tags[tag] = (tags[tag] ?? 0) + n;
  const errors = records.reduce((sum, r) => sum + r.errors, 0);
  const timed = records.filter(r => r.timeClass && r.timeClass !== 'daily');
  const timedErrors = timed.reduce((sum, r) => sum + r.errors, 0);
  const families = new Map<string, GameRecord[]>();
  for (const record of records) { const family = openingFamily(record.opening); if (family) families.set(family, [...(families.get(family) ?? []), record]); }
  const byColor = (color: Color) => { const own = records.filter(r => r.color === color); return { games: own.length, accuracy: average(own.map(r => r.accuracy)), score: scoreOf(own) }; };
  const half = Math.min(5, Math.floor(accuracies.length / 2));
  return {
    games: records.length, wins: records.filter(r => r.result === 'win').length, draws: records.filter(r => r.result === 'draw').length, losses: records.filter(r => r.result === 'loss').length,
    accuracy: average(accuracies), trend: accuracies.slice(-20),
    recent: half ? average(accuracies.slice(-half)) : null, previous: half ? average(accuracies.slice(-2 * half, -half)) : null,
    phases, weakestPhase: ranked.length > 1 ? ranked[0] : undefined, strongestPhase: ranked.length > 1 ? ranked.at(-1) : undefined,
    perGame: Object.fromEntries((['blunder', 'mistake', 'miss'] as const).map(c => [c, records.length ? records.reduce((s, r) => s + (r.counts[c] ?? 0), 0) / records.length : 0])) as ProgressStats['perGame'],
    tags, errors, timeTroubleShare: timedErrors ? timed.reduce((sum, r) => sum + r.timeTroubleErrors, 0) / timedErrors : null,
    byColor: { w: byColor('w'), b: byColor('b') },
    openings: [...families].map(([name, games]) => ({ name, games: games.length, accuracy: average(games.map(g => g.accuracy)), score: scoreOf(games) }))
      .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)).slice(0, 6),
  };
}

export interface Advice { key: MessageKey; vars?: Record<string, string | number> }
/** Games needed before the advice says anything about patterns. */
const MIN_GAMES = 3;
/** Concrete study advice ranked by how much each weakness shows up in the user's own games. */
export function recommendations(stats: ProgressStats, duePuzzles = 0): Advice[] {
  const advice: Advice[] = [];
  if (duePuzzles) advice.push({ key: 'advice.puzzles', vars: { count: duePuzzles } });
  if (stats.games < MIN_GAMES) { advice.push({ key: 'advice.more', vars: { count: MIN_GAMES } }); return advice; }
  if (stats.perGame.blunder >= 1) advice.push({ key: 'advice.blunders', vars: { count: stats.perGame.blunder.toFixed(1) } });
  if (stats.timeTroubleShare !== null && stats.timeTroubleShare >= 0.3 && stats.errors >= 3) advice.push({ key: 'advice.time', vars: { share: Math.round(stats.timeTroubleShare * 100) } });
  const { weakestPhase: weak, strongestPhase: strong } = stats;
  if (weak && strong && stats.phases[strong]! - stats.phases[weak]! >= 4) advice.push({ key: `advice.${weak}`, vars: { accuracy: stats.phases[weak]!.toFixed(1) } });
  const tag = Object.entries(stats.tags).sort((a, b) => b[1] - a[1])[0];
  if (tag && tag[1] >= 2 && isErrorTag(tag[0])) advice.push({ key: `advice.tag.${tag[0]}`, vars: { count: tag[1] } });
  if (stats.perGame.miss >= 0.5) advice.push({ key: 'advice.misses' });
  const worst = stats.openings.filter(o => o.games >= 2 && o.score !== null).sort((a, b) => a.score! - b.score!)[0];
  if (worst && worst.score! < 40) advice.push({ key: 'advice.openingLine', vars: { name: worst.name, score: Math.round(worst.score!) } });
  const { w, b } = stats.byColor;
  if (w.games >= 2 && b.games >= 2 && w.score !== null && b.score !== null && Math.abs(w.score - b.score) >= 25)
    advice.push({ key: w.score < b.score ? 'advice.white' : 'advice.black' });
  if (advice.length === (duePuzzles ? 1 : 0)) advice.push({ key: 'advice.solid' });
  return advice;
}

/** Lichess themes offered for training, grouped for the exercise menu. */
export const THEME_GROUPS = {
  tactics: ['hangingPiece', 'trappedPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'deflection', 'attraction', 'sacrifice', 'quietMove'],
  mates: ['mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate'],
  king: ['exposedKing', 'kingsideAttack', 'defensiveMove'],
  phases: ['opening', 'middlegame', 'endgame', 'rookEndgame', 'pawnEndgame', 'promotion', 'zugzwang', 'short'],
} as const;
export type Theme = typeof THEME_GROUPS[keyof typeof THEME_GROUPS][number];
export const THEMES: Theme[] = Object.values(THEME_GROUPS).flat();

/** Weaknesses the explanations detect in an error. */
export const ERROR_TAGS = ['allowsMate', 'material', 'missedWin', 'mate', 'fork', 'king'] as const;
export type ErrorTag = typeof ERROR_TAGS[number];
const isErrorTag = (tag: string): tag is ErrorTag => (ERROR_TAGS as readonly string[]).includes(tag);
/** Which exercises train each weakness found in the user's own errors. */
const FOR_TAG: Record<ErrorTag, Theme[]> = {
  allowsMate: ['defensiveMove', 'mateIn1', 'backRankMate'], missedWin: ['hangingPiece', 'fork'],
  material: ['hangingPiece', 'trappedPiece'], fork: ['fork', 'doubleCheck'], mate: ['mateIn2', 'mateIn1', 'backRankMate'], king: ['defensiveMove', 'exposedKing'],
};
const FOR_PHASE: Record<Phase, Theme[]> = { opening: ['opening'], middlegame: ['middlegame', 'pin', 'discoveredAttack'], endgame: ['endgame', 'rookEndgame', 'pawnEndgame'] };
export interface ThemeAdvice { theme: Theme; reason: MessageKey; count?: number }

/**
 * Exercise themes ranked by what the user actually gets wrong: tags of their own errors (and of the
 * puzzles they keep failing), their weakest phase, misses, blunders and time trouble.
 */
export function recommendedThemes(stats: ProgressStats, failedTags: Record<string, number> = {}): ThemeAdvice[] {
  const result: ThemeAdvice[] = [];
  const add = (themes: Theme[], reason: MessageKey, count?: number) => { for (const theme of themes) if (!result.some(r => r.theme === theme)) result.push({ theme, reason, count }); };
  const tags: Record<string, number> = { ...stats.tags };
  for (const [tag, n] of Object.entries(failedTags)) tags[tag] = (tags[tag] ?? 0) + n;
  for (const [tag, n] of Object.entries(tags).sort((a, b) => b[1] - a[1])) if (isErrorTag(tag) && n > 0) add(FOR_TAG[tag], `why.${tag}`, n);
  if (stats.weakestPhase) add(FOR_PHASE[stats.weakestPhase], `why.${stats.weakestPhase}`);
  if (stats.perGame.miss >= 0.5) add(['attraction', 'deflection'], 'why.misses');
  if (stats.perGame.blunder >= 1) add(['hangingPiece', 'defensiveMove'], 'why.blunders');
  if (stats.timeTroubleShare !== null && stats.timeTroubleShare >= 0.3) add(['short', 'mateIn1'], 'why.time');
  if (!result.length) add(['fork', 'hangingPiece', 'mateIn2'], 'why.basics');
  return result.slice(0, 6);
}
