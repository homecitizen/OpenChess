import { t } from '../i18n';
import { Chess, SQUARES, type Move, type PieceSymbol } from 'chess.js';
import type { EngineLine, Score } from '../engine/types';
import { CONFIG } from '../classification/config';
import type { Grade } from '../classification/classify';
import { exchangeGain, material } from '../classification/sacrifice';
import { sanLine } from '../chess/game';

export interface Explanation { text: string; best: string; idea: string; tags: string[] }
export interface ExplanationContext { grade?: Grade; played?: EngineLine }
/** Win-percentage loss from which a move is explained by what it allows or misses. */
const NOTABLE_LOSS = 3;
const mateFor = (score: Score, color: string) => score.type === 'mate' && score.value * (color === 'w' ? 1 : -1) > 0;
/** Pieces the one that just moved attacks at once: the king, a more valuable piece or an undefended one. Empty if it can simply be taken. */
function doubleAttack(chess: Chess, move: Move): PieceSymbol[] {
  if (exchangeGain(chess, move.to) > 0) return [];
  const value = CONFIG.material[move.promotion ?? move.piece];
  const targets = chess.board().flat().filter(p => p && p.color !== move.color && chess.attackers(p.square, move.color).includes(move.to)
    && (p.type === 'k' || CONFIG.material[p.type] > value || (CONFIG.material[p.type] >= 3 && !chess.attackers(p.square, p.color).length)));
  return targets.length >= 2 ? targets.map(p => p!.type) : [];
}
/** Material that `token` wins by capturing on its square, after the recaptures there. */
function captureGain(chess: Chess, token: string): number {
  const target = chess.get(token.slice(2, 4) as Move['to']);
  if (!target || target.type === 'k') return 0;
  const move = chess.move(token); const gain = CONFIG.material[target.type] - exchangeGain(chess, move.to); chess.undo();
  return gain;
}
/** Stable seam for an optional user-key LLM adapter. The default is entirely local. */
export function explainMove(position: string, move: string, bestLine: EngineLine, context: ExplanationContext = {}): Explanation {
  const chess = new Chess(position); const color = chess.turn(); const tags: string[] = [];
  const best = sanLine(position, bestLine.moves);
  const { played, grade } = context; const notable = !!played && !!grade && grade.loss > NOTABLE_LOSS;
  const mateForMover = mateFor(bestLine.score, color);
  let idea = t('explain.default');
  if (mateForMover) {
    tags.push('mate');
    idea = played && mateFor(played.score, color) ? t('explain.mating', { n: Math.abs(played.score.value), line: sanLine(position, played.moves) }) : t('explain.mate', { n: Math.abs(bestLine.score.value), line: best });
  }
  try {
    const pv = new Chess(position); const gain = captureGain(pv, bestLine.moves[0]);
    const first = pv.move(bestLine.moves[0]); const targets = doubleAttack(pv, first);
    if (targets.length) { tags.push('fork'); idea = t('explain.fork', { move: first.san, count: targets.length }); }
    else if (notable && !mateForMover && gain >= 2 && move !== bestLine.moves[0]) { tags.push('missedWin'); idea = t('explain.missedWin', { move: first.san, points: gain }); }
  } catch { /* terminal PV */ }
  // What the opponent's best reply does is the most direct reason a move is bad, so it replaces the ideas above.
  const other = color === 'w' ? 'b' : 'w'; let refuted = false; const plain = idea === t('explain.default');
  if (notable && played.moves[1]) {
    try {
      const reply = new Chess(position); reply.move(played.moves[0]); const token = played.moves[1];
      const line = sanLine(reply.fen(), played.moves.slice(1)); const gain = captureGain(reply, token); const answer = reply.move(token);
      const targets = doubleAttack(reply, answer);
      // No tactic to name: at least show how the opponent profits and what was better.
      if (plain) idea = t('explain.reply', { line, best });
      if (mateFor(played.score, other)) {
        refuted = true;
        if (!mateFor(bestLine.score, other)) { tags.push('allowsMate'); idea = t('explain.allowsMate', { n: Math.abs(played.score.value), line, best }); }
      } else if (gain >= 2) { refuted = true; tags.push('material'); if (!mateForMover) idea = t('explain.allowsCapture', { move: answer.san, square: answer.to, points: gain, line: best }); }
      else if (targets.length) { refuted = true; if (!tags.includes('fork')) tags.push('fork'); if (!mateForMover) idea = t('explain.allowsFork', { move: answer.san, targets: targets.map(p => t(`piece.${p}`)).join(', '), line: best }); }
    } catch { /* a short or terminal line has no reply to explain */ }
  }
  if (notable && !refuted) {
    const line = new Chess(position); const initial = material(line, color);
    let deficit = 0;
    try {
      for (const token of played.moves.slice(0, 6)) { line.move(token); deficit = Math.max(deficit, initial - material(line, color)); }
    } catch { /* a short PV still has useful material evidence */ }
    if (deficit >= 3) { tags.push('material'); idea = t('explain.material', { points: deficit, line: best }); }
  }
  try {
    chess.move(move);
    const king = chess.board().flat().find(p => p?.color === color && p.type === 'k');
    if (king) {
      const file = king.square.charCodeAt(0); const rank = Number(king.square[1]);
      let attackers = 0;
      for (const square of SQUARES) {
        if (Math.abs(square.charCodeAt(0) - file) <= 1 && Math.abs(Number(square[1]) - rank) <= 1 && chess.isAttacked(square, color === 'w' ? 'b' : 'w')) attackers++;
      }
      if (attackers >= 4) { tags.push('king'); if (!refuted && !tags.includes('mate') && !tags.includes('material')) idea = t('explain.king', { count: attackers, line: best }); }
    }
  } catch { /* moves are validated by the analyzer */ }
  return { text: context.grade ? (context.grade.reasonKey ? t(context.grade.reasonKey) : context.grade.reason) : t('explain.local'), best, idea, tags };
}

export type ExplanationProvider = (input: { position: string; move: string; bestLine: EngineLine; local: Explanation }, apiKey: string, signal?: AbortSignal) => Promise<string>;
/** Keys are passed explicitly and never stored. Implement a provider separately and opt in per call. */
export async function explainWithProvider(position: string, move: string, bestLine: EngineLine, apiKey: string, provider: ExplanationProvider, signal?: AbortSignal): Promise<string> {
  if (!apiKey.trim()) throw new Error(t('explain.apiKey'));
  return provider({ position, move, bestLine, local: explainMove(position, move, bestLine) }, apiKey, signal);
}
