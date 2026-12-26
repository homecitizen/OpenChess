import { Chess, type Color, type Square } from 'chess.js';
import { language, t, type MessageKey } from '../i18n';
import { CATEGORY } from '../classification/config';
import { numberedLine, sanLine } from '../chess/game';
import type { ReviewBoard } from '../ui/board';
import { escapeHtml as esc } from '../ui/dom';
import { gradeIcon, symbol, type SymbolName } from '../ui/icons';
import { playSound } from '../ui/appearance';
import { INTERVALS, isCorrect, type Puzzle, type TrainingPuzzle } from './puzzles';
import { PHASES } from './phases';
import type { Advice, GameRecord, ProgressStats, Theme, ThemeAdvice, TimeClass } from './insights';
import { ERROR_TAGS, sortRecords, THEME_GROUPS, THEMES, type ErrorTag } from './insights';

const badge = (category: Puzzle['category']) => `<span class="grade-icon" title="${CATEGORY[category].label}">${gradeIcon(category)}</span>`;
const coach = (content: string, tone = '') => `<div class="coach ${tone}"><div class="bubble">${content}</div></div>`;
const side = (color: Color) => color === 'w' ? t('side.white') : t('side.black');
const percent = (value: number | null | undefined) => value == null ? '—' : `${value.toFixed(1)}%`;

export interface TrainerHost {
  board: ReviewBoard;
  view: HTMLElement;
  /** Puts the solving side at the bottom and shows the names. */
  setup(puzzle: TrainingPuzzle): void;
  openGame(puzzle: Puzzle): void;
  exit(): void;
  /** Stockfish's reply in a position, used to keep playing once the puzzle is over. */
  reply?(fen: string, signal: AbortSignal): Promise<string | undefined>;
}
export interface SessionOptions {
  exitLabel: MessageKey;
  /** Small label above the puzzle, such as "5 due today" or the theme name. */
  intro?: string;
  /** Called once per puzzle with the first-try result; returns the updated puzzle to keep in the session. */
  onResult?: (puzzle: TrainingPuzzle, solved: boolean) => Promise<TrainingPuzzle | void>;
  /** Shows when the puzzle comes back (only for spaced-repetition sessions). */
  showSchedule?: boolean;
  rating?: () => number | undefined;
}

type State = 'solving' | 'solved' | 'revealed';
/** Runs a puzzle session on the main board. Only a first try without hints counts as solved. */
export class Trainer {
  active = false;
  private queue: TrainingPuzzle[] = []; private index = 0; private options: SessionOptions = { exitLabel: 'trainer.back' };
  private state: State = 'solving'; private failed = false; private locked = false; private firstTry = 0;
  /** Solved before it was due: practice that leaves the review date as it was. */
  private early = false;
  private step = 0; private position = new Chess(); private lastMove?: string;
  private feedback = ''; private tone = ''; private timers: number[] = [];
  /** Free play after the puzzle: the moves made from `exploreFrom` and the pending engine reply. */
  private explored: string[] = []; private exploreFrom = ''; private thinking?: AbortController;
  constructor(private host: TrainerHost) {}

  start(queue: TrainingPuzzle[], options: SessionOptions) {
    this.clearTimers();
    this.active = true; this.queue = queue; this.index = 0; this.options = options; this.firstTry = 0;
    if (!queue.length) { this.renderEmpty(); return; }
    this.load();
  }
  stop() { this.clearTimers(); this.stopThinking(); this.active = false; }
  private stopThinking() { this.thinking?.abort(); this.thinking = undefined; }

  private get puzzle() { return this.queue[this.index]; }
  private clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; }
  private later(fn: () => void, ms: number) { this.timers.push(window.setTimeout(fn, ms)); }
  private showPosition(arrow?: string) { this.host.board.set(this.position.fen(), this.lastMove, arrow, !!arrow); }

  private load() {
    const puzzle = this.puzzle;
    this.stopThinking(); this.explored = []; this.exploreFrom = '';
    this.state = 'solving'; this.failed = false; this.early = false; this.locked = false; this.feedback = ''; this.tone = ''; this.step = 0;
    this.position = new Chess(puzzle.fen); this.lastMove = puzzle.lastMove;
    this.host.setup(puzzle); this.showPosition();
    this.render();
  }

  /** A move made on the board while the trainer owns it. */
  move(token: string) {
    const puzzle = this.puzzle;
    if (!this.active || !puzzle) return;
    if (this.state !== 'solving') { this.explore(token); return; }
    if (this.locked) { this.showPosition(); return; }
    const trial = new Chess(this.position.fen());
    let san: string;
    try { san = trial.move(token).san; } catch { this.showPosition(); return; }
    if (!isCorrect(puzzle, token, this.step, trial.isCheckmate())) {
      this.failed = true; this.locked = true;
      this.host.board.set(trial.fen(), token, undefined, false);
      const inGame = puzzle.kind !== 'theme' && this.step === 0 && token === puzzle.played;
      this.feedback = `<p>${esc(t(inGame ? 'trainer.wrongGame' : 'trainer.wrong', { move: san }))}</p>`; this.tone = 'warning'; playSound('error');
      this.render();
      this.later(() => { this.locked = false; this.showPosition(); }, 750);
      return;
    }
    this.position = trial; this.lastMove = token; this.showPosition();
    const done = trial.isGameOver() || puzzle.kind !== 'theme' || this.step + 1 >= puzzle.solution.length;
    if (!done) {
      // Themed puzzles go on: play the opponent's reply and wait for the next move.
      this.locked = true; this.feedback = `<p><strong>${esc(t('trainer.keepGoing', { move: san }))}</strong></p>`; this.tone = 'success'; this.render();
      this.later(() => {
        try { this.position.move(puzzle.solution[this.step + 1]); this.lastMove = puzzle.solution[this.step + 1]; } catch { /* malformed line */ }
        this.step += 2; this.locked = false; this.showPosition();
        if (this.step >= puzzle.solution.length) { this.complete(san); return; }
        this.render();
      }, 450);
      return;
    }
    this.complete(san, puzzle.kind !== 'theme' && token !== puzzle.solution[0]);
  }

  private complete(san: string, alternative = false) {
    const puzzle = this.puzzle;
    this.state = 'solved'; this.locked = true;
    this.feedback = `<p><strong>${esc(t(puzzle.kind === 'theme' ? 'trainer.solvedLine' : 'trainer.correct', { move: san }))}</strong></p>${alternative ? `<p>${esc(t('trainer.goodAlternative', { best: sanLine(puzzle.fen, puzzle.solution, 1) }))}</p>` : ''}`;
    this.tone = this.failed ? 'warning' : 'success'; if (!this.failed) window.setTimeout(() => playSound('success'), 120);
    // A game puzzle shows how the engine line continues after the right move.
    if (puzzle.kind !== 'theme' && !alternative && puzzle.solution[1]) this.later(() => {
      try { this.position.move(puzzle.solution[1]); this.lastMove = puzzle.solution[1]; this.showPosition(); } catch { /* short PV */ }
    }, 650);
    void this.finish();
  }

  /** Once the puzzle is over, any legal move goes; Stockfish answers for the other side. */
  private explore(token: string) {
    if (this.thinking) { this.showPosition(); return; }
    this.clearTimers();
    if (!this.explored.length) this.exploreFrom = this.position.fen();
    try { this.explored.push(this.position.move(token).san); } catch { this.showPosition(); return; }
    this.lastMove = token; this.showPosition(); this.render();
    const puzzle = this.puzzle; const reply = this.host.reply;
    if (!reply || this.position.isGameOver() || this.position.turn() === puzzle.color) return;
    const controller = new AbortController(); this.thinking = controller; this.render();
    void reply(this.position.fen(), controller.signal).then(best => {
      if (controller.signal.aborted || !best) return;
      try { this.explored.push(this.position.move(best).san); this.lastMove = best; this.showPosition(); } catch { /* stale reply */ }
    }).catch(() => undefined).finally(() => { if (this.thinking === controller) { this.thinking = undefined; this.render(); } });
  }
  private resetExplore() {
    if (!this.exploreFrom) return;
    this.stopThinking(); this.clearTimers();
    this.position = new Chess(this.exploreFrom); this.explored = []; this.exploreFrom = '';
    this.lastMove = undefined; this.showPosition(); this.render();
  }

  private hint() {
    const puzzle = this.puzzle; if (!puzzle || this.state !== 'solving' || this.locked) return;
    this.failed = true;
    const square = puzzle.solution[this.step].slice(0, 2);
    this.showPosition(); this.host.board.hint(square);
    const piece = this.position.get(square as Square);
    this.feedback = `<p>${esc(t('trainer.hintText', { piece: piece ? t(`piece.${piece.type}`) : '', square }))}</p>`; this.tone = '';
    this.render();
  }

  private reveal() {
    const puzzle = this.puzzle; if (!puzzle || this.state !== 'solving') return;
    this.clearTimers(); this.failed = true; this.state = 'revealed'; this.locked = true;
    this.showPosition(puzzle.solution[this.step]);
    this.feedback = `<p><strong>${esc(t('trainer.revealed', { move: sanLine(this.position.fen(), [puzzle.solution[this.step]], 1) }))}</strong></p>`; this.tone = 'warning';
    void this.finish();
  }

  private async finish() {
    const puzzle = this.puzzle;
    if (!this.failed) this.firstTry++;
    this.early = !this.failed && puzzle.due > Date.now();
    try { const next = await this.options.onResult?.(puzzle, !this.failed); if (next) this.queue[this.index] = next; } catch { /* storage blocked: the session still works */ }
    this.render();
  }

  private next() {
    this.clearTimers(); this.stopThinking();
    if (this.index + 1 < this.queue.length) { this.index++; this.load(); return; }
    this.renderDone();
  }

  private header(puzzle: TrainingPuzzle): string {
    if (puzzle.kind === 'theme') {
      const chips = puzzle.themes.filter(theme => (THEMES as string[]).includes(theme)).slice(0, 4).map(theme => `<span class="chip">${esc(t(`theme.${theme as Theme}`))}</span>`).join('');
      return `<p class="idea">${esc(t('trainer.themeSource', { rating: puzzle.rating }))}</p><div class="chips">${chips}</div>`;
    }
    const tags = [t(`phase.${puzzle.phase}`), ...puzzle.tags.filter((tag): tag is ErrorTag => (ERROR_TAGS as readonly string[]).includes(tag)).map(tag => t(`tag.${tag}`))];
    return `<p class="idea">${esc(t('trainer.context', { white: puzzle.white, black: puzzle.black }))}${puzzle.date ? ` · ${esc(puzzle.date)}` : ''}</p>
      <p class="trainer-played">${badge(puzzle.category)}<span>${esc(t('trainer.played', { move: puzzle.playedSan, category: CATEGORY[puzzle.category].label, loss: puzzle.loss.toFixed(1) }))}</span></p>
      <div class="chips">${tags.map(tag => `<span class="chip">${esc(tag)}</span>`).join('')}</div>`;
  }

  private render() {
    const puzzle = this.puzzle; const view = this.host.view;
    const finished = this.state !== 'solving';
    const line = finished ? numberedLine(puzzle.fen, puzzle.solution, puzzle.kind === 'theme' ? 12 : 8) : '';
    const interval = this.options.showSchedule && finished ? INTERVALS[this.failed ? 0 : puzzle.box] : undefined;
    const when = interval === undefined ? '' : this.early ? t('trainer.early') : interval < 86_400_000 ? t('trainer.nextSoon') : interval < 2 * 86_400_000 ? t('trainer.nextTomorrow') : t('trainer.nextDays', { days: Math.round(interval / 86_400_000) });
    const rating = this.options.rating?.();
    const progress = this.queue.map((_, i) => `<span class="${i < this.index ? 'done' : i === this.index ? 'current' : ''}"></span>`).join('');
    view.innerHTML = `
      <div class="trainer-meta"><span>${esc(t('trainer.counter', { n: this.index + 1, total: this.queue.length }))}</span><span>${esc(this.options.intro ?? '')}${rating ? ` · ${esc(t('trainer.rating', { rating }))}` : ''}</span></div>
      <div class="session-dots" aria-hidden="true">${progress}</div>
      ${coach(`<div class="detail-heading"><span class="turn-dot ${puzzle.color === 'w' ? 'white' : 'black'}"></span><strong>${esc(t('trainer.find', { side: side(puzzle.color) }))}</strong></div>${this.header(puzzle)}`)}
      ${this.feedback ? coach(`${this.feedback}${line ? `<p class="idea">${esc(t('trainer.line', { line }))}</p>` : ''}${when ? `<p class="idea">${esc(when)}</p>` : ''}`, `feedback ${this.tone}`) : ''}
      ${finished ? `<div class="explore-box"><p class="idea">${esc(t(this.host.reply ? 'trainer.explore' : 'trainer.exploreFree'))}</p>${this.explored.length ? `<p class="explore-line">${esc(this.exploreLine())}${this.thinking ? ` <span class="thinking">${esc(t('trainer.thinking'))}</span>` : ''}</p><button id="trainer-reset" class="quiet">${esc(t('trainer.resetExplore'))}</button>` : ''}</div>` : ''}
      <div class="trainer-actions">${finished
        ? `<button id="trainer-next" class="primary">${esc(this.index + 1 < this.queue.length ? t('trainer.next') : t('trainer.finish'))}</button>${puzzle.kind === 'theme' ? `<a class="secondary button-link" href="https://lichess.org/training/${esc(puzzle.id.slice(1))}" target="_blank" rel="noopener noreferrer">${esc(t('trainer.onLichess'))}</a>` : `<button id="trainer-game" class="secondary">${esc(t('trainer.openGame'))}</button>`}`
        : `<button id="trainer-hint" class="secondary">${esc(t('trainer.hint'))}</button><button id="trainer-reveal" class="secondary">${esc(t('trainer.solution'))}</button>`}</div>
      <button id="trainer-exit" class="quiet full">${esc(t(this.options.exitLabel))}</button>`;
    view.querySelector('#trainer-next')?.addEventListener('click', () => this.next());
    view.querySelector('#trainer-game')?.addEventListener('click', () => { if (puzzle.kind !== 'theme') this.host.openGame(puzzle); });
    view.querySelector('#trainer-reset')?.addEventListener('click', () => this.resetExplore());
    view.querySelector('#trainer-hint')?.addEventListener('click', () => this.hint());
    view.querySelector('#trainer-reveal')?.addEventListener('click', () => this.reveal());
    view.querySelector('#trainer-exit')!.addEventListener('click', () => this.host.exit());
  }

  private exploreLine() {
    const [, turn, , , , number] = this.exploreFrom.split(' ');
    let move = Number(number) || 1; let white = turn === 'w';
    return this.explored.map((san, i) => { const text = white ? `${move}. ${san}` : i === 0 ? `${move}… ${san}` : san; if (!white) move++; white = !white; return text; }).join(' ');
  }

  private renderDone() {
    this.active = false;
    const total = this.queue.length; const share = total ? Math.round(this.firstTry / total * 100) : 0;
    this.host.view.innerHTML = `<div class="session-result"><div class="result-ring" style="--share:${share}"><strong>${this.firstTry}/${total}</strong></div>${coach(`<p><strong>${esc(t('trainer.done', { solved: this.firstTry, total }))}</strong></p><p class="idea">${esc(t('trainer.doneTip'))}</p>`, 'feedback success')}</div>
      <button id="trainer-again" class="secondary full">${esc(t('trainer.again'))}</button><button id="trainer-exit" class="quiet full">${esc(t(this.options.exitLabel))}</button>`;
    this.host.view.querySelector('#trainer-again')!.addEventListener('click', () => this.start(this.queue, this.options));
    this.host.view.querySelector('#trainer-exit')!.addEventListener('click', () => this.host.exit());
  }
  private renderEmpty() {
    this.host.view.innerHTML = `${coach(`<p>${esc(t('trainer.empty'))}</p>`)}<button id="trainer-exit" class="quiet full">${esc(t(this.options.exitLabel))}</button>`;
    this.host.view.querySelector('#trainer-exit')!.addEventListener('click', () => this.host.exit());
  }
}

export interface HubInput { due: number; total: number; mastered: number; rating: number; played: number; recommended: ThemeAdvice[]; failedThemes: number }
/** Exercise menu: the user's own due puzzles, themes picked from their errors, then every theme. */
export function renderHub(input: HubInput): string {
  const card = (theme: Theme, reason?: string) => `<button class="theme-card${reason ? ' recommended' : ''}" data-theme="${theme}"><span class="theme-icon" aria-hidden="true">${themeIcon(theme)}</span><span class="theme-text"><strong>${esc(t(`theme.${theme}`))}</strong><small>${esc(reason ?? t(`themeInfo.${theme}`))}</small></span></button>`;
  return `
    <div class="hub-hero">
      <div><span class="eyebrow">${esc(t('hub.yourPuzzles'))}</span><strong class="hero-number">${input.due}</strong><span>${esc(t('hub.dueToday'))}</span></div>
      <div class="hero-side"><span>${esc(t('hub.rating'))}</span><strong>${input.rating}</strong><small>${esc(t('hub.ratingNote', { count: input.played }))}</small></div>
    </div>
    <button id="hub-due" class="primary full"${input.total ? '' : ' disabled'}>${esc(input.due ? t('hub.trainDue', { count: input.due }) : input.total ? t('hub.trainExtra') : t('hub.noOwn'))}</button>
    <p class="field-note">${esc(t('hub.ownNote', { mastered: input.mastered, total: input.total, failed: input.failedThemes }))}</p>
    <section class="hub-section"><h3>${esc(t('hub.forYou'))}</h3><div class="theme-grid">${input.recommended.map(r => card(r.theme, t(r.reason, { count: r.count ?? 0 }))).join('')}</div></section>
    ${(Object.keys(THEME_GROUPS) as (keyof typeof THEME_GROUPS)[]).map(group => `<section class="hub-section"><h3>${esc(t(`themeGroup.${group}`))}</h3><div class="theme-grid compact">${THEME_GROUPS[group].map(theme => card(theme)).join('')}</div></section>`).join('')}
    <p class="field-note">${esc(t('hub.credit'))}</p>`;
}
/** Drawn symbols; the rest use a chess piece or the usual notation. */
const THEME_SYMBOL: Partial<Record<Theme, SymbolName>> = {
  trappedPiece: 'cage', pin: 'pin', skewer: 'skewer', discoveredAttack: 'bolt', deflection: 'deflect', attraction: 'magnet', sacrifice: 'flame', quietMove: 'dots',
  backRankMate: 'rank', kingsideAttack: 'swords', defensiveMove: 'shield', opening: 'book', zugzwang: 'hourglass', short: 'clock',
};
const THEME_GLYPH: Partial<Record<Theme, string>> = {
  hangingPiece: '♙', fork: '♘', doubleCheck: '++', mateIn1: '#1', mateIn2: '#2', mateIn3: '#3', smotheredMate: '♞', exposedKing: '♔',
  middlegame: '♜', endgame: '♚', rookEndgame: '♖', pawnEndgame: '♙', promotion: '♕',
};
const themeIcon = (theme: Theme) => { const name = THEME_SYMBOL[theme]; return name ? symbol(name) : THEME_GLYPH[theme] ?? '♟'; };

function sparkline(values: number[]): string {
  if (values.length < 2) return '';
  const width = 300; const height = 60; const min = Math.max(0, Math.min(...values) - 5); const max = Math.min(100, Math.max(...values) + 5);
  const x = (i: number) => i / (values.length - 1) * width; const y = (v: number) => height - (v - min) / Math.max(1, max - min) * height;
  const path = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${esc(t('progress.trendAria', { values: values.map(v => v.toFixed(0)).join(', ') }))}"><path class="trend" d="${path}" vector-effect="non-scaling-stroke"/></svg>`;
}
const bar = (label: string, value: number | null, extra = '') => `<div class="stat-bar"><span>${esc(label)}${extra}</span><div class="bar-track"><div class="bar-fill" style="width:${value ?? 0}%"></div></div><strong>${percent(value)}</strong></div>`;

export interface ProgressInput { stats: ProgressStats; records: GameRecord[]; puzzles: { total: number; due: number; mastered: number }; advice: Advice[]; names: string;
  /** Time controls with games, and the one shown ('' for all). */
  classes?: { name: TimeClass; games: number }[]; timeClass?: TimeClass | '' }
/** "My progress": accuracy trend, phases, recurring errors, openings, colours and study advice. */
export function renderProgress({ stats, records, puzzles, advice, names, classes = [], timeClass = '' }: ProgressInput): string {
  const namesForm = `<form id="names-form" class="names-form"><label for="my-names">${esc(t('progress.names'))}</label><div class="inline-field"><input id="my-names" autocomplete="off" value="${esc(names)}" placeholder="${esc(t('progress.namesPlaceholder'))}"/><button class="secondary">${esc(t('progress.save'))}</button></div><p class="field-note">${esc(t('progress.namesNote'))}</p></form>`;
  const puzzleCard = `<div class="stat-card"><span>${esc(t('progress.puzzles'))}</span><strong>${puzzles.due}</strong><small>${esc(t('progress.puzzleStats', { mastered: puzzles.mastered, total: puzzles.total }))}</small></div>`;
  const adviceBlock = advice.length ? coach(`<p><strong>${esc(t('progress.advice'))}</strong></p><ul class="advice">${advice.map(a => `<li>${esc(t(a.key, a.vars))}</li>`).join('')}</ul>`) : '';
  const train = `<button id="progress-train" class="primary full"${puzzles.total ? '' : ' disabled'}>${esc(puzzles.due ? t('progress.trainDue', { count: puzzles.due }) : t('progress.train'))}</button>`;
  const backup = `<section class="progress-section"><h3>${esc(t('backup.title'))}</h3><p class="field-note">${esc(t('backup.note'))}</p><div class="trainer-actions"><button id="backup-export" class="secondary">${esc(t('backup.export'))}</button><label class="secondary button-link file-button">${esc(t('backup.import'))}<input id="backup-import" type="file" accept="application/json,.json"/></label></div></section>`;
  const filter = classes.length > 1 ? `<div class="chips class-filter" role="group" aria-label="${esc(t('progress.timeClass'))}">${[{ name: '' as const, games: classes.reduce((sum, c) => sum + c.games, 0) }, ...classes].map(c => `<button class="chip" data-time-class="${c.name}" aria-pressed="${c.name === timeClass}">${esc(t(`timeClass.${c.name || 'all'}`))} · ${c.games}</button>`).join('')}</div>` : '';
  if (!stats.games) return `${adviceBlock || coach(`<p>${esc(t('progress.empty'))}</p>`)}${namesForm}<div class="stat-grid">${puzzleCard}</div>${train}${backup}`;
  const delta = stats.recent !== null && stats.previous !== null ? stats.recent - stats.previous : null;
  const trend = delta === null ? '' : `<small class="${delta >= 0 ? 'up' : 'down'}">${esc(t(delta >= 0 ? 'progress.trendUp' : 'progress.trendDown', { delta: Math.abs(delta).toFixed(1) }))}</small>`;
  const tagRows = ERROR_TAGS.filter(tag => stats.tags[tag]).map(tag => `<li><span>${esc(t(`tag.${tag}`))}</span><strong>${stats.tags[tag]}</strong></li>`).join('');
  const color = (c: Color) => { const s = stats.byColor[c]; return `<div class="summary-row color-row"><span class="category-label">${esc(side(c))}</span><strong>${s.games}</strong><strong>${percent(s.accuracy)}</strong><strong>${s.score == null ? '—' : `${Math.round(s.score)}%`}</strong></div>`; };
  const recent = sortRecords(records).slice(-8).reverse();
  return `${filter}${adviceBlock}${train}
    <div class="stat-grid">
      <div class="stat-card"><span>${esc(t('progress.games'))}</span><strong>${stats.games}</strong><small>${esc(t('progress.record', { w: stats.wins, d: stats.draws, l: stats.losses }))}</small></div>
      <div class="stat-card"><span>${esc(t('progress.accuracy'))}</span><strong>${percent(stats.accuracy)}</strong>${trend}</div>
      ${puzzleCard}
    </div>
    ${stats.trend.length > 1 ? `<section class="progress-section"><h3>${esc(t('progress.trend'))}</h3>${sparkline(stats.trend)}</section>` : ''}
    <section class="progress-section"><h3>${esc(t('progress.phases'))}</h3>${PHASES.map(p => bar(t(`phase.${p}`), stats.phases[p], p === stats.weakestPhase ? ` <em>${esc(t('progress.weakest'))}</em>` : '')).join('')}</section>
    <section class="progress-section"><h3>${esc(t('progress.errors'))}</h3><div class="error-grid">${(['blunder', 'mistake', 'miss'] as const).map(c => `<div style="--grade:${CATEGORY[c].color}">${badge(c)}<strong>${stats.perGame[c].toFixed(1)}</strong><span>${esc(CATEGORY[c].label)}</span></div>`).join('')}</div>
      ${tagRows ? `<ul class="tag-list">${tagRows}</ul>` : ''}${stats.timeTroubleShare !== null ? `<p class="field-note">${esc(t('progress.timeTrouble', { share: Math.round(stats.timeTroubleShare * 100) }))}</p>` : ''}</section>
    <section class="progress-section"><h3>${esc(t('progress.colors'))}</h3><div class="summary-row color-row summary-head"><span></span><span>${esc(t('progress.games'))}</span><span>${esc(t('accuracy'))}</span><span>${esc(t('progress.score'))}</span></div>${color('w')}${color('b')}</section>
    ${stats.openings.length ? `<section class="progress-section"><h3>${esc(t('progress.openings'))}</h3><div class="summary-row color-row summary-head"><span></span><span>${esc(t('progress.games'))}</span><span>${esc(t('accuracy'))}</span><span>${esc(t('progress.score'))}</span></div>${stats.openings.map(o => `<div class="summary-row color-row"><span class="category-label opening-name" title="${esc(o.name)}">${esc(o.name)}</span><strong>${o.games}</strong><strong>${percent(o.accuracy)}</strong><strong>${o.score == null ? '—' : `${Math.round(o.score)}%`}</strong></div>`).join('')}</section>` : ''}
    <section class="progress-section"><h3>${esc(t('progress.recent'))}</h3>${recent.map(r => `<button class="game-option" data-record="${esc(r.id)}"><span><strong>${esc(side(r.color))}</strong> vs <strong>${esc(r.opponent)}</strong> · ${esc(t(`outcome.${r.result}`))}</span><span>${esc(new Date(`${r.date}T12:00:00`).toLocaleDateString(language()))} · ${esc(t('accuracy'))} ${percent(r.accuracy)}${r.opening ? ` · ${esc(r.opening)}` : ''}</span></button>`).join('')}</section>
    ${namesForm}
    ${backup}
    <button id="reset-training" class="quiet full">${esc(t('progress.reset'))}</button>`;
}
