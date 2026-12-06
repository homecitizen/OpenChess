import { Chess, SQUARES } from 'chess.js';
import type { EngineLine } from '../engine/types';
import type { Grade } from '../classification/classify';
import { material } from '../classification/sacrifice';
import { sanLine } from '../chess/game';

export interface Explanation { text: string; best: string; idea: string; tags: string[] }
export interface ExplanationContext { grade?: Grade; played?: EngineLine }
/** Stable seam for an optional user-key LLM adapter. The default is entirely local. */
export function explainMove(position: string, move: string, bestLine: EngineLine, context: ExplanationContext = {}): Explanation {
  const chess = new Chess(position); const color = chess.turn(); const tags: string[] = [];
  const best = sanLine(position, bestLine.moves);
  const mateForMover = bestLine.score.type === 'mate' && bestLine.score.value * (color === 'w' ? 1 : -1) > 0;
  let idea = 'Compara la continuación principal con las alternativas del motor.';
  if (mateForMover) { tags.push('mate'); idea = `Había mate en ${Math.abs(bestLine.score.value)} con juego preciso: ${best}.`; }
  const pv = new Chess(position);
  try {
    const first = pv.move(bestLine.moves[0]);
    // Only call it a fork when the legal best move attacks two valuable pieces.
    const targets = pv.board().flat().filter(p => p && p.color !== color && ['q', 'r', 'k'].includes(p.type)
      && pv.attackers(p.square, color).includes(first.to));
    if (targets.length >= 2 && first.piece === 'n') { tags.push('fork'); idea = `La mejor jugada ${first.san} crea una horquilla sobre ${targets.length} piezas importantes.`; }
  } catch { /* terminal PV */ }
  if (context.played && context.grade && context.grade.loss > 3) {
    const line = new Chess(position); const initial = material(line, color);
    let deficit = 0;
    try {
      for (const token of context.played.moves.slice(0, 6)) { line.move(token); deficit = Math.max(deficit, initial - material(line, color)); }
    } catch { /* a short PV still has useful material evidence */ }
    if (deficit >= 3) { tags.push('material'); idea = `La línea del motor muestra pérdida de material (hasta ${deficit} puntos). Mejor: ${best}.`; }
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
      if (attackers >= 4) { tags.push('king'); if (!tags.includes('mate') && !tags.includes('material')) idea = `El rey queda expuesto: el rival controla ${attackers} casillas de su entorno. Examina ${best}.`; }
    }
  } catch { /* moves are validated by the analyzer */ }
  return { text: context.grade?.reason ?? 'Evaluación local de Stockfish.', best, idea, tags };
}

export type ExplanationProvider = (input: { position: string; move: string; bestLine: EngineLine; local: Explanation }, apiKey: string, signal?: AbortSignal) => Promise<string>;
/** Keys are passed explicitly and never stored. Implement a provider separately and opt in per call. */
export async function explainWithProvider(position: string, move: string, bestLine: EngineLine, apiKey: string, provider: ExplanationProvider, signal?: AbortSignal): Promise<string> {
  if (!apiKey.trim()) throw new Error('El proveedor opcional necesita tu propia API key.');
  return provider({ position, move, bestLine, local: explainMove(position, move, bestLine) }, apiKey, signal);
}
