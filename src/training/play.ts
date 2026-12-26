import { Chess, DEFAULT_POSITION, type Color } from 'chess.js';
import { t } from '../i18n';
import type { UciEngine } from '../engine/uci';
import { numberedLine } from '../chess/game';
import type { ReviewBoard } from '../ui/board';
import { escapeHtml as esc } from '../ui/dom';
import { playSound } from '../ui/appearance';
import { schedule, trainingQueue } from './puzzles';
import { scoreText, type Conversion } from './conversion';

/**
 * Ten levels. From level 4 up Stockfish's own UCI_Elo calibration is used; below its 1320 floor the search is
 * cut short and Skill Level adds random errors. The Elo shown is approximate, only a guide.
 */
export const LEVELS = [
  { elo: 600, strength: { skill: 0, depth: 1, movetime: 100 } },
  { elo: 800, strength: { skill: 0, depth: 3, movetime: 150 } },
  { elo: 1000, strength: { skill: 3, depth: 5, movetime: 200 } },
  { elo: 1300, strength: { elo: 1320, movetime: 300 } },
  { elo: 1500, strength: { elo: 1500, movetime: 300 } },
  { elo: 1700, strength: { elo: 1700, movetime: 350 } },
  { elo: 1900, strength: { elo: 1900, movetime: 400 } },
  { elo: 2100, strength: { elo: 2100, movetime: 400 } },
  { elo: 2400, strength: { elo: 2400, movetime: 500 } },
  { elo: 3000, strength: { movetime: 1500 } },
] as const;
/** The level closest to a rating (1-based). */
export function levelFor(rating: number): number {
  let best = 0;
  LEVELS.forEach((level, i) => { if (Math.abs(level.elo - rating) < Math.abs(LEVELS[best].elo - rating)) best = i; });
  return best + 1;
}

export type Result = 'win' | 'loss' | 'draw';
/** The game's result from the user's side, or undefined while it goes on. */
export function playResult(chess: Chess, color: Color): Result | undefined {
  if (chess.isCheckmate()) return chess.turn() === color ? 'loss' : 'win';
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) return 'draw';
}
export const PLAY_EVENT = 'OpenChess vs Stockfish';
/** PGN of a game against Stockfish, ready for the analyzer. */
export function playPgn(chess: Chess, color: Color, me: string, level: number, outcome?: Result | 'resigned'): string {
  const pgn = new Chess(); const start = chess.history({ verbose: true })[0]?.before ?? chess.fen();
  if (start !== DEFAULT_POSITION) { pgn.load(start); pgn.setHeader('SetUp', '1'); pgn.setHeader('FEN', start); }
  for (const move of chess.history()) pgn.move(move);
  const engine = `Stockfish (${t('play.levelShort', { level })})`;
  const won = outcome === 'win' ? color : outcome === 'loss' || outcome === 'resigned' ? (color === 'w' ? 'b' : 'w') : undefined;
  const result = outcome === 'draw' ? '1/2-1/2' : won === 'w' ? '1-0' : won === 'b' ? '0-1' : '*';
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  for (const [key, value] of Object.entries({ Event: PLAY_EVENT, Date: date, White: color === 'w' ? me : engine, Black: color === 'b' ? me : engine, Result: result })) pgn.setHeader(key, value);
  return pgn.pgn();
}

export interface PlayHost {
  board: ReviewBoard;
  view: HTMLElement;
  /** Orientation and player names. */
  setup(color: Color, white: string, black: string): void;
  /** A dedicated engine for this mode (created on first use). */
  engine(): Promise<UciEngine>;
  analyze(pgn: string, color: Color): void;
  me(): string;
  rating(): number;
  /** Winning positions the user did not convert (from their analysed games). */
  conversions(): Promise<Conversion[]>;
  saveConversion(drill: Conversion): Promise<void>;
  /** Reopens the game a drill comes from, at its move. */
  openGame(pgn: string, depth: number, ply: number): void;
}
interface Saved { level: number; color: Color | 'random' }
const KEY = 'openchess-play';
const load = (): Partial<Saved> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>; } catch { return {}; } };
const save = (value: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* storage may be blocked */ } };

/** A game against Stockfish at an adjustable level, from the start or from any position. */
export class PlayController {
  active = false;
  private chess = new Chess(); private color: Color = 'w'; private level = 4; private choice: Color | 'random' = 'w';
  private start = DEFAULT_POSITION; private startLabel = '';
  private thinking?: AbortController; private outcome?: Result | 'resigned'; private playing = false;
  /** The engine search in flight. Searches are short and never cancelled (that would kill the worker): a stale reply is ignored. */
  private search?: Promise<unknown>;
  /** The "convert your advantage" drill being played, if any: no take-backs, and the result is scheduled. */
  private drill?: Conversion; private drillScored = false;
  constructor(private host: PlayHost) {}

  /** Shows the setup; `fen` starts from a position of a game. */
  open(fen?: string, label = '') {
    this.stop(); this.active = true; this.playing = false; this.drill = undefined;
    this.start = fen ?? DEFAULT_POSITION; this.startLabel = fen ? label : '';
    const saved = load();
    this.level = saved.level && saved.level >= 1 && saved.level <= LEVELS.length ? saved.level : levelFor(this.host.rating());
    this.choice = saved.color ?? 'w';
    if (fen) this.choice = new Chess(fen).turn();
    this.chess = new Chess(this.start);
    this.host.setup(this.choice === 'b' ? 'b' : 'w', t('play.you'), 'Stockfish'); this.host.board.set(this.start);
    this.renderSetup();
  }
  stop() { this.thinking?.abort(); this.thinking = undefined; this.active = false; }

  private renderSetup() {
    const view = this.host.view;
    const colors = (['w', 'random', 'b'] as const).map(c => `<button type="button" role="radio" data-color="${c}" aria-checked="${this.choice === c}">${c === 'w' ? '♔ ' + esc(t('side.white')) : c === 'b' ? '♚ ' + esc(t('side.black')) : esc(t('play.random'))}</button>`).join('');
    view.innerHTML = `<div class="play-setup">
      <div class="coach"><div class="bubble"><p><strong>${esc(t('play.title'))}</strong></p><p class="idea">${esc(t(this.startLabel ? 'play.fromPosition' : 'play.intro', { position: this.startLabel }))}</p></div></div>
      <h3>${esc(t('play.color'))}</h3><div class="segmented" role="radiogroup" aria-label="${esc(t('play.color'))}">${colors}</div>
      <h3><label for="play-level">${esc(t('play.level'))}</label> <span id="play-level-label" class="level-label"></span></h3>
      <input id="play-level" type="range" min="1" max="${LEVELS.length}" value="${this.level}"/>
      <p class="field-note">${esc(t('play.levelNote'))}</p>
      <button id="play-start" class="primary full">${esc(t('play.start'))}</button>
      ${this.startLabel ? '' : `<section class="convert-list"><h3>${esc(t('convert.title'))}</h3><p class="field-note">${esc(t('convert.intro'))}</p><div id="convert-items" class="rep-list"><p class="idea">${esc(t('rep.loading'))}</p></div></section>`}</div>`;
    const slider = view.querySelector<HTMLInputElement>('#play-level')!;
    const label = () => { view.querySelector('#play-level-label')!.textContent = this.levelText(); slider.style.setProperty('--level', `${(this.level - 1) / (LEVELS.length - 1) * 100}%`); };
    label();
    slider.oninput = event => { this.level = Number((event.target as HTMLInputElement).value); label(); };
    view.querySelectorAll<HTMLElement>('[data-color]').forEach(button => button.onclick = () => { this.choice = button.dataset.color as Color | 'random'; this.renderSetup(); });
    view.querySelector('#play-start')!.addEventListener('click', () => this.begin());
    if (!this.startLabel) void this.renderDrills();
  }

  /** The user's thrown advantages: due ones first, as in the puzzles. */
  private async renderDrills() {
    let drills: Conversion[] = [];
    try { drills = await this.host.conversions(); } catch { /* storage blocked */ }
    const list = this.host.view.querySelector('#convert-items'); if (!list || !this.active || this.playing) return;
    const { queue, due } = trainingQueue(drills);
    const items = queue.slice(0, 8);
    list.innerHTML = drills.length
      ? `<p class="field-note">${esc(t('convert.count', { total: drills.length, due }))}</p>${items.map((d, i) => `<button class="rep-item" data-drill="${i}"><strong>${esc(d.color === 'w' ? `${d.white} vs ${d.black}` : `${d.black} vs ${d.white}`)} · ${esc(scoreText(d.score, d.color))}</strong><span>${esc([d.date, t(`convert.result.${d.result}`), d.attempts ? t('convert.record', { solved: d.solved, attempts: d.attempts }) : t('convert.new')].filter(Boolean).join(' · '))}</span></button>`).join('')}`
      : `<p class="idea">${esc(t('convert.none'))}</p>`;
    list.querySelectorAll<HTMLElement>('[data-drill]').forEach(button => button.onclick = () => this.startDrill(items[Number(button.dataset.drill)]));
  }
  private startDrill(drill: Conversion) {
    this.start = drill.fen; this.startLabel = ''; this.choice = drill.color; this.drill = drill;
    this.begin();
  }
  /** Schedules the drill once per attempt: only a win counts as converted. */
  private async scoreDrill() {
    if (!this.drill || this.drillScored || !this.outcome) return;
    this.drillScored = true;
    const next = { ...schedule(this.drill, this.outcome === 'win'), history: [...this.drill.history ?? [], this.outcome].slice(-10) };
    this.drill = next;
    try { await this.host.saveConversion(next); } catch { /* still playable without storage */ }
  }
  private levelText() { return this.level === LEVELS.length ? t('play.levelMax', { level: this.level }) : t('play.levelElo', { level: this.level, elo: LEVELS[this.level - 1].elo }); }

  private begin() {
    if (!this.drill) save({ level: this.level, color: this.choice });
    this.color = this.choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : this.choice;
    this.chess = new Chess(this.start); this.outcome = undefined; this.playing = true; this.drillScored = false;
    const engine = `Stockfish · ${this.levelText()}`;
    this.host.setup(this.color, this.color === 'w' ? t('play.you') : engine, this.color === 'b' ? t('play.you') : engine);
    this.host.board.set(this.chess.fen());
    this.render();
    if (this.chess.turn() !== this.color) void this.reply();
  }

  /** A move made on the board while this mode owns it. */
  move(token: string) {
    if (!this.active || !this.playing || this.outcome || this.thinking || this.chess.turn() !== this.color) { this.show(); return; }
    try { this.chess.move(token); } catch { this.show(); return; }
    this.host.board.set(this.chess.fen(), token, undefined, false);
    this.outcome = playResult(this.chess, this.color);
    this.render();
    if (!this.outcome) void this.reply();
    else this.finished();
  }
  private show() { const last = this.chess.history({ verbose: true }).at(-1); this.host.board.set(this.chess.fen(), last ? last.from + last.to + (last.promotion ?? '') : undefined, undefined, false); }

  private async reply() {
    const controller = new AbortController(); this.thinking = controller; this.render();
    const started = performance.now();
    try {
      await this.search?.catch(() => undefined);
      const engine = await this.host.engine();
      if (controller.signal.aborted) return;
      const history = this.chess.history({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? ''));
      const search = engine.play({ initialFen: this.start, moves: history, fen: this.chess.fen(), legalMoves: this.chess.moves().length }, LEVELS[this.level - 1].strength);
      this.search = search; const best = await search;
      // A short pause so instant replies at low levels still read as a move.
      const wait = 350 - (performance.now() - started); if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      if (controller.signal.aborted || !best) return;
      this.chess.move(best);
      this.host.board.set(this.chess.fen(), best, undefined, false);
      this.outcome = playResult(this.chess, this.color);
      if (this.outcome) this.finished();
    } catch (error) {
      const note = this.host.view.querySelector('.play-status'); if (!controller.signal.aborted && note) note.textContent = error instanceof Error ? error.message : t('live.failed');
      return;
    } finally { if (this.thinking === controller) this.thinking = undefined; }
    if (this.active) this.render();
  }
  private finished() { void this.scoreDrill(); window.setTimeout(() => playSound(this.outcome === 'win' ? 'success' : 'error'), 150); }

  private undo() {
    if (this.thinking || !this.chess.history().length || this.drill) return;
    this.outcome = undefined;
    do { this.chess.undo(); } while (this.chess.history().length && this.chess.turn() !== this.color);
    if (this.chess.turn() !== this.color) { this.show(); this.render(); void this.reply(); return; }
    this.show(); this.render();
  }

  private render() {
    const view = this.host.view; const chess = this.chess;
    const line = numberedLine(this.start, chess.history({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? '')), 400);
    const message = this.outcome ? t(`play.result.${this.outcome}`) : this.thinking ? t('play.thinking') : chess.isCheck() ? t('play.check') : t('play.yourTurn');
    const tone = this.outcome === 'win' ? 'success' : this.outcome ? 'warning' : '';
    const drill = this.drill;
    const drillNote = drill ? `<p class="idea">${esc(this.outcome ? t(this.outcome === 'win' ? 'convert.won' : 'convert.lost') : t('convert.goal', { score: scoreText(drill.score, drill.color), result: t(`convert.result.${drill.result}`) }))}</p>` : '';
    view.innerHTML = `<div class="trainer-meta"><span>${esc(this.levelText())}</span><span>${esc(t('play.youPlay', { side: this.color === 'w' ? t('side.white') : t('side.black') }))}</span></div>
      <div class="coach feedback ${tone}"><div class="bubble"><p class="play-status"><strong>${esc(message)}</strong></p>${drillNote}${this.outcome && !drill ? `<p class="idea">${esc(t('play.analyzeTip'))}</p>` : ''}</div></div>
      <div class="play-moves" aria-label="${esc(t('review.moveList'))}">${esc(line) || `<span class="idea">${esc(t('play.noMoves'))}</span>`}</div>
      <div class="trainer-actions">${this.outcome
        ? `<button id="play-analyze" class="primary">${esc(t('play.analyze'))}</button><button id="play-again" class="secondary">${esc(t(drill ? 'convert.retry' : 'play.again'))}</button>`
        : `${drill ? '' : `<button id="play-undo" class="secondary"${this.thinking || !chess.history().length ? ' disabled' : ''}>${esc(t('play.undo'))}</button>`}<button id="play-resign" class="secondary"${this.thinking ? ' disabled' : ''}>${esc(t('play.resign'))}</button>`}</div>
      ${!this.outcome && chess.history().length ? `<button id="play-analyze" class="quiet full">${esc(t('play.analyzeNow'))}</button>` : ''}
      ${drill ? `<button id="play-game" class="quiet full">${esc(t('convert.openGame'))}</button>` : ''}
      <button id="play-new" class="quiet full">${esc(t(drill ? 'convert.back' : 'play.setup'))}</button>`;
    const pgn = () => playPgn(chess, this.color, this.host.me(), this.level, this.outcome);
    view.querySelector('#play-analyze')?.addEventListener('click', () => { this.stop(); this.host.analyze(pgn(), this.color); });
    view.querySelector('#play-again')?.addEventListener('click', () => this.begin());
    view.querySelector('#play-undo')?.addEventListener('click', () => this.undo());
    view.querySelector('#play-resign')?.addEventListener('click', () => { if (!confirm(t('play.resignConfirm'))) return; this.outcome = 'resigned'; this.finished(); this.render(); });
    view.querySelector('#play-game')?.addEventListener('click', () => { if (drill) { this.stop(); this.host.openGame(drill.pgn, drill.depth, drill.ply); } });
    view.querySelector('#play-new')!.addEventListener('click', () => { this.thinking?.abort(); this.thinking = undefined; if (drill) { this.open(); return; } this.open(this.start === DEFAULT_POSITION ? undefined : this.start, this.startLabel); });
  }
}
