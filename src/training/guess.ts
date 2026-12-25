import { Chess, type Color } from 'chess.js';
import { t } from '../i18n';
import type { Analysis } from '../analysis/analyze';
import type { EngineLine, SearchPosition } from '../engine/types';
import { CATEGORY, CONFIG, type Category } from '../classification/config';
import { playerRating, winLoss, winSlope } from '../classification/accuracy';
import { numberedLine, sanLine, uci } from '../chess/game';
import type { ReviewBoard } from '../ui/board';
import { escapeHtml as esc } from '../ui/dom';
import { gradeIcon } from '../ui/icons';
import { playSound } from '../ui/appearance';

/** Grade of a guess by its loss in win percentage, with the review's own thresholds. */
export function guessGrade(loss: number, best: boolean): Category {
  if (best) return 'best';
  if (loss <= CONFIG.loss.excellent) return 'excellent';
  if (loss <= CONFIG.loss.good) return 'good';
  if (loss <= CONFIG.loss.inaccuracy) return 'inaccuracy';
  if (loss <= CONFIG.loss.mistake) return 'mistake';
  return 'blunder';
}
export const POINTS: Partial<Record<Category, number>> = { best: 5, excellent: 5, good: 4, inaccuracy: 2, mistake: 1, blunder: 0 };

export interface GuessHost {
  board: ReviewBoard;
  view: HTMLElement;
  setup(color: Color, white: string, black: string): void;
  /** Stockfish's line for one move (searchmoves), at the analysis depth. */
  evaluate(position: SearchPosition, depth: number, move: string): Promise<EngineLine | undefined>;
  openReview(ply: number): void;
  exit(): void;
}
interface Outcome { ply: number; guess: string; category: Category; points: number; matched: boolean; better: boolean }

/** "Guess the move" over an analysed game: the user plays one side and every guess is graded by Stockfish. */
export class GuessController {
  active = false;
  private analysis?: Analysis; private color: Color = 'w'; private index = 0;
  private results: Outcome[] = []; private waiting = false; private busy = false; private feedback = '';
  constructor(private host: GuessHost) {}

  start(analysis: Analysis, color: Color) {
    this.active = true; this.analysis = analysis; this.color = color; this.index = 0; this.results = []; this.feedback = '';
    const name = (side: Color) => analysis.game.headers[side === 'w' ? 'White' : 'Black'] ?? (side === 'w' ? t('side.white') : t('side.black'));
    this.host.setup(color, name('w'), name('b'));
    this.host.board.set(analysis.game.positions[0].fen);
    this.advance();
  }
  stop() { this.active = false; }

  /** Plays the other side's moves until it is the user's turn (or the game ends). */
  private advance() {
    const analysis = this.analysis!; const moves = analysis.game.moves;
    this.feedback = '';
    while (this.index < moves.length && moves[this.index].color !== this.color) {
      const move = moves[this.index]; this.index++;
      this.host.board.set(analysis.game.positions[this.index].fen, uci(move), undefined, false);
    }
    this.waiting = this.index < moves.length;
    this.render();
  }

  async move(token: string) {
    const analysis = this.analysis;
    if (!this.active || !analysis || !this.waiting || this.busy) { this.show(); return; }
    const i = this.index; const position = analysis.game.positions[i]; const before = analysis.positions[i];
    const trial = new Chess(position.fen);
    let san: string;
    try { san = trial.move(token).san; } catch { this.show(); return; }
    this.busy = true; this.host.board.set(trial.fen(), token, undefined, false); this.render(t('guess.checking'));
    const actual = analysis.moves[i];
    let line: EngineLine | undefined;
    if (trial.isCheckmate()) line = { rank: 1, depth: before.depth, score: { type: 'mate', value: this.color === 'w' ? 1 : -1 }, moves: [token] };
    else if (token === actual.uci) line = actual.playedLine;
    else line = before.lines.find(l => l.moves[0] === token);
    try { line ??= await this.host.evaluate(position, analysis.depth, token); } catch { line = undefined; }
    this.busy = false;
    if (!this.active || this.analysis !== analysis) return;
    const best = before.lines[0];
    const loss = line ? winLoss(best.score, line.score, this.color, winSlope(playerRating(analysis.game.headers, this.color))) : 100;
    const category = guessGrade(loss, token === best.moves[0]);
    const outcome: Outcome = { ply: i + 1, guess: san, category, points: POINTS[category] ?? 0, matched: token === actual.uci, better: token !== actual.uci && loss + CONFIG.loss.excellent < actual.loss };
    this.results.push(outcome);
    playSound(outcome.points >= 4 ? 'success' : outcome.points <= 1 ? 'error' : 'move');
    this.showGameMove(outcome, best);
  }
  private skip() {
    const analysis = this.analysis; if (!analysis || !this.waiting || this.busy) return;
    const i = this.index;
    this.results.push({ ply: i + 1, guess: '—', category: 'blunder', points: 0, matched: false, better: false });
    this.showGameMove(undefined, analysis.positions[i].lines[0]);
  }
  /** After a guess: the game move is played on the board, with Stockfish's choice as an arrow. */
  private showGameMove(outcome: Outcome | undefined, best: EngineLine) {
    const analysis = this.analysis!; const i = this.index; const actual = analysis.moves[i];
    const fen = analysis.game.positions[i].fen;
    const bestSan = sanLine(fen, [best.moves[0]], 1);
    const parts = [
      outcome ? `<p class="guess-line">${gradeIcon(outcome.category)}<span><strong>${esc(t('guess.yours', { move: outcome.guess }))}</strong> · ${esc(CATEGORY[outcome.category].label)} · ${esc(t('guess.points', { points: outcome.points }))}</span></p>` : `<p><strong>${esc(t('guess.skipped'))}</strong></p>`,
      `<p class="guess-line">${gradeIcon(actual.category)}<span>${esc(t('guess.game', { move: actual.san, category: CATEGORY[actual.category].label }))}</span></p>`,
      `<p class="idea">${esc(t('guess.engine', { move: bestSan }))}</p>`,
      outcome?.matched ? `<p class="idea">${esc(t('guess.matched'))}</p>` : '', outcome?.better ? `<p class="idea"><strong>${esc(t('guess.better'))}</strong></p>` : '',
    ];
    this.feedback = parts.join('');
    this.index++; this.waiting = false;
    this.host.board.set(analysis.game.positions[this.index].fen, actual.uci, best.moves[0], true);
    this.render();
  }
  private show() {
    const analysis = this.analysis; if (!analysis) return;
    this.host.board.set(analysis.game.positions[this.index].fen, this.index ? uci(analysis.game.moves[this.index - 1]) : undefined, undefined, false);
  }

  private render(note = '') {
    const analysis = this.analysis!; const view = this.host.view;
    const total = this.results.reduce((sum, r) => sum + r.points, 0); const max = this.results.length * 5;
    const ownMoves = analysis.game.moves.filter(m => m.color === this.color).length;
    const done = !this.waiting && this.index >= analysis.game.moves.length;
    if (done && this.results.length) { this.renderDone(); return; }
    const recent = numberedLine(analysis.game.positions[Math.max(0, this.index - 6)].fen, analysis.game.positions[this.index].moves.slice(Math.max(0, this.index - 6)), 6);
    view.innerHTML = `<div class="trainer-meta"><span>${esc(t('guess.progress', { n: Math.min(ownMoves, this.results.length + (this.waiting ? 1 : 0)), total: ownMoves }))}</span><span>${esc(t('guess.score', { points: total, max }))}</span></div>
      <div class="coach"><div class="coach-avatar" aria-hidden="true">♞</div><div class="bubble"><div class="detail-heading"><span class="turn-dot ${this.color === 'w' ? 'white' : 'black'}"></span><strong>${esc(this.waiting ? t('guess.prompt', { side: this.color === 'w' ? t('side.white') : t('side.black') }) : t('guess.title'))}</strong></div>${recent ? `<p class="idea">${esc(recent)}</p>` : ''}${note ? `<p class="idea thinking">${esc(note)}</p>` : ''}</div></div>
      ${this.feedback ? `<div class="coach feedback"><div class="coach-avatar" aria-hidden="true">♞</div><div class="bubble">${this.feedback}</div></div>` : ''}
      <div class="trainer-actions">${this.waiting
        ? `<button id="guess-skip" class="secondary"${this.busy ? ' disabled' : ''}>${esc(t('guess.skip'))}</button>`
        : `<button id="guess-next" class="primary">${esc(this.index >= analysis.game.moves.length ? t('guess.finish') : t('guess.continue'))}</button>`}</div>
      <button id="guess-exit" class="quiet full">${esc(t('guess.exit'))}</button>`;
    view.querySelector('#guess-skip')?.addEventListener('click', () => this.skip());
    view.querySelector('#guess-next')?.addEventListener('click', () => { if (this.index >= analysis.game.moves.length) this.renderDone(); else this.advance(); });
    view.querySelector('#guess-exit')!.addEventListener('click', () => this.host.exit());
  }
  private renderDone() {
    const total = this.results.reduce((sum, r) => sum + r.points, 0); const max = this.results.length * 5;
    const matched = this.results.filter(r => r.matched).length; const better = this.results.filter(r => r.better).length;
    const share = max ? total / max : 0;
    this.host.view.innerHTML = `<div class="session-result"><div class="result-ring" style="--share:${share}"><strong>${Math.round(share * 100)}%</strong></div>
      <div class="coach feedback success"><div class="coach-avatar" aria-hidden="true">♞</div><div class="bubble"><p><strong>${esc(t('guess.done', { points: total, max }))}</strong></p><p class="idea">${esc(t('guess.doneDetail', { matched, total: this.results.length, better }))}</p></div></div></div>
      <div class="trainer-actions"><button id="guess-again" class="primary">${esc(t('guess.again'))}</button><button id="guess-review" class="secondary">${esc(t('guess.review'))}</button></div>
      <button id="guess-exit" class="quiet full">${esc(t('guess.exit'))}</button>`;
    this.host.view.querySelector('#guess-again')!.addEventListener('click', () => this.start(this.analysis!, this.color));
    this.host.view.querySelector('#guess-review')!.addEventListener('click', () => this.host.openReview(0));
    this.host.view.querySelector('#guess-exit')!.addEventListener('click', () => this.host.exit());
  }
}
