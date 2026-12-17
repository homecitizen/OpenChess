import { Chess, type Color, type Square } from 'chess.js';
import { t } from '../i18n';
import type { Evaluation } from '../engine/types';
import { numberedLine, sanLine } from '../chess/game';
import type { ReviewBoard } from '../ui/board';
import { escapeHtml as esc } from '../ui/dom';
import { playSound } from '../ui/appearance';
import type { GameRecord } from './insights';
import { openingGames, type LibraryGame } from './library';
import { INTERVALS, schedule } from './puzzles';
import { bookMoves, cardId, cardsOnLine, deviations, gameTree, myOpenings, newCard, openingErrors, openingName, positionKey, START, suggestRepertoire, type Book, type OpeningStat, type RepertoireCard, type Tree } from './repertoire';

export interface RepertoireHost {
  board: ReviewBoard;
  view: HTMLElement;
  setup(color: Color): void;
  book(): Promise<Book>;
  records(): Promise<GameRecord[]>;
  /** Games imported from chess.com (moves and results only). */
  library(): Promise<LibraryGame[]>;
  /** Downloads and stores the user's chess.com games of the last `months`; returns how many. */
  importChessCom(user: string, months: number, progress: (month: string, games: number) => void): Promise<number>;
  username(): string | undefined;
  cards(): Promise<RepertoireCard[]>;
  save(cards: RepertoireCard[]): Promise<void>;
  remove(id: string): Promise<void>;
  /** Stockfish's top lines for a position (shared explorer engine). */
  evaluate(fen: string): Promise<Evaluation | undefined>;
  play(fen: string, label: string): void;
  error(message: string): void;
}

const percent = (points: number, decided: number) => decided ? `${Math.round(points / decided * 100)}%` : '—';
const score = (evaluation: Evaluation, i: number) => {
  const value = evaluation.lines[i].score;
  return value.type === 'mate' ? `${value.value > 0 ? '+' : '−'}M${Math.abs(value.value)}` : `${value.value >= 0 ? '+' : '−'}${(Math.abs(value.value) / 100).toFixed(2)}`;
};
const lineOf = (line: string[]) => numberedLine(START, line, 60);

interface Row { uci: string; san: string; games: number; points: number; decided: number; errors: number; book?: string; engine?: string; rank?: number; mine: boolean }

/** Opening repertoire: a tree of the user's games and the opening book, their chosen moves, and spaced-repetition drills. */
export class RepertoireView {
  active = false;
  private color: Color = 'w'; private path: string[] = [];
  private book: Book = () => undefined; private trees: Record<Color, Tree> = { w: new Map(), b: new Map() };
  private cards: RepertoireCard[] = []; private records = 0;
  private openings: Record<Color, OpeningStat[]> = { w: [], b: [] }; private imported = 0; private importUser = ''; private importing = ''; private importNote = '';
  private evaluation?: Evaluation; private evaluating = false;
  // Drill state
  private mode: 'explore' | 'drill' = 'explore';
  private queue: RepertoireCard[] = []; private index = 0; private failed = false; private locked = false; private firstTry = 0; private answered = false; private message = ''; private tone = '';
  constructor(private host: RepertoireHost) {}

  async open() {
    this.active = true; this.mode = 'explore'; this.importNote = '';
    this.host.view.innerHTML = `<p class="idea">${esc(t('rep.loading'))}</p>`;
    try {
      const [book, records, cards, library] = await Promise.all([this.host.book(), this.host.records(), this.host.cards(), this.host.library()]);
      if (!this.active) return;
      const all = openingGames(records, library);
      this.book = book; this.cards = cards; this.records = all.length;
      this.imported = library.length; this.importUser = library[0]?.user ?? '';
      this.trees = { w: gameTree(all, 'w'), b: gameTree(all, 'b') };
      this.openings = { w: myOpenings(all, 'w', book), b: myOpenings(all, 'b', book) };
      const games = (color: Color) => this.trees[color].get(positionKey(START))?.games ?? 0;
      if (!cards.some(card => card.color === this.color) && games(this.other()) > games(this.color)) this.color = this.other();
    } catch { this.host.error(t('error.indexedDb')); }
    this.explore([]);
  }
  stop() { this.active = false; }
  private other(): Color { return this.color === 'w' ? 'b' : 'w'; }
  private chess() { const chess = new Chess(); for (const move of this.path) chess.move(move); return chess; }
  private cardAt(fen: string) { return this.cards.find(card => card.id === cardId(this.color, fen)); }

  /** A move on the board: navigates the tree, or answers the drill. */
  move(token: string) {
    if (!this.active) return;
    if (this.mode === 'drill') { this.answer(token); return; }
    const chess = this.chess();
    try { chess.move(token); } catch { this.showBoard(); return; }
    this.explore([...this.path, token]);
  }

  private explore(path: string[]) {
    this.mode = 'explore'; this.path = path; this.evaluation = undefined;
    this.host.setup(this.color); this.showBoard(); this.render();
  }
  private showBoard(arrow?: string) {
    const chess = this.chess();
    this.host.board.set(chess.fen(), this.path.at(-1), arrow, !!arrow);
  }

  private rows(fen: string): Row[] {
    const node = this.trees[this.color].get(positionKey(fen)); const card = this.cardAt(fen);
    const rows = new Map<string, Row>();
    const row = (uci: string, san: string) => { let r = rows.get(uci); if (!r) { r = { uci, san, games: 0, points: 0, decided: 0, errors: 0, mine: card?.move === uci }; rows.set(uci, r); } return r; };
    for (const move of node?.moves.values() ?? []) Object.assign(row(move.uci, move.san), { games: move.games, points: move.points, decided: move.decided, errors: move.errors });
    for (const move of bookMoves(fen, this.book)) row(move.uci, move.san).book = move.opening.name;
    if (card) row(card.move, card.san);
    const best = this.evaluation?.fen === fen ? this.evaluation : undefined;
    best?.lines.forEach((line, i) => { const first = line.moves[0]; if (first) Object.assign(row(first, sanLine(fen, [first], 1)), { engine: score(best, i), rank: i }); });
    return [...rows.values()].sort((a, b) => Number(b.mine) - Number(a.mine) || b.games - a.games || (a.rank ?? 9) - (b.rank ?? 9) || Number(!!b.book) - Number(!!a.book) || a.san.localeCompare(b.san));
  }

  private render() {
    if (this.mode === 'drill') { this.renderDrill(); return; }
    const view = this.host.view; const chess = this.chess(); const fen = chess.fen();
    const mine = chess.turn() === this.color; const card = mine ? this.cardAt(fen) : undefined;
    const own = this.cards.filter(c => c.color === this.color); const due = own.filter(c => c.due <= Date.now()).length;
    const root = this.trees[this.color].get(positionKey(START))?.games ?? 0;
    const name = this.path.length ? openingName(this.path, this.book) : undefined;
    const all = this.rows(fen); const main = all.filter(r => r.games || r.mine || r.engine); const extra = all.filter(r => !(r.games || r.mine || r.engine));
    const onLine = cardsOnLine(this.cards, this.color, this.path);
    const devs = this.path.length ? [] : deviations(this.trees[this.color], this.color, this.book, 6);
    const errors = this.path.length ? [] : openingErrors(this.trees[this.color], this.color, this.book, 5);
    const openings = this.path.length ? [] : this.openings[this.color];
    const openingRow = (o: OpeningStat, i: number) => {
      const bar = (n: number, cls: string) => n ? `<span class="${cls}" style="flex:${n}"></span>` : '';
      return `<button class="rep-opening-row" data-open="${i}"><span class="rep-opening-name"><strong>${esc(o.name)}</strong><small>${esc(numberedLine(START, o.line, 30))}${o.variations.length ? ` · ${esc(o.variations.map(v => v.name.split(':').slice(1).join(':').trim()).join(', '))}` : ''}</small></span>
        <span class="rep-opening-stats"><span>${esc(t('rep.games', { count: o.games }))} · ${percent(o.wins + o.draws / 2, o.wins + o.draws + o.losses)}</span><span class="wdl" title="${esc(t('rep.wdl', { wins: o.wins, draws: o.draws, losses: o.losses }))}">${bar(o.wins, 'w')}${bar(o.draws, 'd')}${bar(o.losses, 'l')}</span></span></button>`;
    };
    const openingList = openings.length ? `<h3>${esc(t('rep.mine'))}</h3><div class="rep-list">${openings.slice(0, 6).map(openingRow).join('')}</div>${openings.length > 6 ? `<details class="rep-more"><summary>${esc(t('rep.moreOpenings', { count: openings.length - 6 }))}</summary><div class="rep-list">${openings.slice(6).map((o, i) => openingRow(o, i + 6)).join('')}</div></details>` : ''}` : '';
    const user = this.importUser || this.host.username() || '';
    const months = [3, 6, 12].map(n => `<option value="${n}"${n === 6 ? ' selected' : ''}>${esc(t('rep.months', { count: n }))}</option>`).join('') + `<option value="1200">${esc(t('rep.allMonths'))}</option>`;
    const importBox = this.path.length ? '' : `<details class="rep-import"${this.imported && !this.importing && !this.importNote ? '' : ' open'}><summary>${esc(this.imported ? t('rep.imported', { count: this.imported, user: this.importUser }) : t('rep.importTitle'))}</summary>
      <form id="rep-import-form" class="rep-import-form"><input id="rep-user" value="${esc(user)}" placeholder="${esc(t('rep.importUser'))}" aria-label="${esc(t('rep.importUser'))}" autocomplete="off" spellcheck="false" required${this.importing ? ' disabled' : ''}>
      <select id="rep-months" aria-label="${esc(t('rep.importMonths'))}"${this.importing ? ' disabled' : ''}>${months}</select><button class="primary"${this.importing ? ' disabled' : ''}>${esc(this.imported ? t('rep.reimport') : t('rep.import'))}</button></form>
      ${this.importing || this.importNote ? `<p class="status-inline" role="status">${esc(this.importing || this.importNote)}</p>` : ''}<p class="field-note">${esc(t('rep.importNote'))}</p></details>`;
    const colorButtons = (['w', 'b'] as const).map(c => `<button type="button" role="radio" data-rep-color="${c}" aria-checked="${this.color === c}">${c === 'w' ? '♔ ' + esc(t('rep.asWhite')) : '♚ ' + esc(t('rep.asBlack'))}</button>`).join('');
    const intro = !own.length
      ? root ? `<p class="idea">${esc(t('rep.buildIntro', { games: root }))}</p><button id="rep-build" class="primary full">${esc(t('rep.build'))}</button>`
        : `<p class="idea">${esc(t(this.records ? 'rep.noGamesColor' : 'rep.noGames'))}</p>`
      : `<button id="rep-drill" class="primary full big"${own.length ? '' : ' disabled'}>${esc(due ? t('rep.drillDue', { due }) : t('rep.drillAll', { count: own.length }))}</button>`;
    const rowHtml = (r: Row) => `<div class="rep-move${r.mine ? ' mine' : ''}" role="listitem">
        <button class="rep-san" data-go="${esc(r.uci)}">${r.mine ? '★ ' : ''}${esc(r.san)}</button>
        <span class="rep-info">${r.games ? `<span title="${esc(t('rep.gamesTitle'))}">${esc(t('rep.games', { count: r.games }))} · ${percent(r.points, r.decided)}</span>` : ''}${r.errors ? `<span class="rep-warn" title="${esc(t('rep.errorsTitle'))}">⚠ ${r.errors}</span>` : ''}${r.engine ? `<span class="rep-engine">SF ${esc(r.engine)}</span>` : ''}${r.book ? `<span class="rep-book" title="${esc(r.book)}">▤ ${esc(r.book)}</span>` : ''}</span>
        ${mine ? r.mine ? `<button class="quiet rep-pick" data-remove="${esc(r.uci)}" title="${esc(t('rep.removeTitle'))}">${esc(t('rep.remove'))}</button>` : `<button class="quiet rep-pick" data-pick="${esc(r.uci)}">${esc(t('rep.pick'))}</button>` : ''}
      </div>`;
    const list = (rows: Row[]) => `<div class="rep-moves" role="list">${rows.map(rowHtml).join('')}</div>`;
    const table = (main.length ? list(main) : '') + (extra.length ? `<details class="rep-more"${main.length ? '' : ' open'}><summary>${esc(t('rep.moreBook', { count: extra.length }))}</summary>${list(extra)}</details>` : '') || `<p class="idea">${esc(t('rep.empty'))}</p>`;
    const engineBox = this.evaluation?.fen === fen ? '' : `<button id="rep-eval" class="quiet"${this.evaluating ? ' disabled' : ''}>${esc(this.evaluating ? t('rep.evaluating') : t('rep.evaluate'))}</button>`;
    view.innerHTML = `<div class="segmented" role="radiogroup" aria-label="${esc(t('rep.color'))}">${colorButtons}</div>
      <p class="rep-summary">${esc(t('rep.summary', { moves: own.length, due, games: root }))}</p>
      ${importBox}
      ${intro}
      ${openingList}
      <div class="rep-node">
        <div class="rep-path"><button id="rep-start" class="quiet" title="${esc(t('rep.startTitle'))}"${this.path.length ? '' : ' disabled'}>⟲</button><button id="rep-back" class="quiet" title="${esc(t('rep.backTitle'))}"${this.path.length ? '' : ' disabled'}>←</button><span>${esc(this.path.length ? lineOf(this.path) : t('rep.startPosition'))}</span></div>
        ${name ? `<p class="rep-opening">${esc(name)}</p>` : ''}
        <p class="rep-turn">${esc(mine ? card ? t('rep.yourMove', { move: card.san }) : t('rep.chooseMove') : t('rep.theirMove'))}</p>
        ${table}
        <div class="rep-tools">${engineBox}<button id="rep-play" class="quiet">${esc(t('rep.play'))}</button>${onLine.length ? `<button id="rep-line" class="quiet">${esc(t('rep.drillLine', { count: onLine.length }))}</button>` : ''}</div>
      </div>
      ${devs.length ? `<h3>${esc(t('rep.deviations'))}</h3><p class="field-note">${esc(t('rep.deviationsNote'))}</p><div class="rep-list">${devs.map((d, i) => `<button class="rep-item" data-dev="${i}"><strong>${esc(numberedLine(START, [...d.line, d.played.uci], 30))}</strong><span>${esc(t('rep.deviation', { count: d.played.games, book: d.book.slice(0, 3).map(b => b.san).join(', ') }))}${d.opening ? ` · ${esc(d.opening)}` : ''}</span></button>`).join('')}</div>` : ''}
      ${errors.length ? `<h3>${esc(t('rep.errors'))}</h3><div class="rep-list">${errors.map((e, i) => `<button class="rep-item" data-err="${i}"><strong>${esc(numberedLine(START, [...e.line, e.move.uci], 30))}</strong><span>${esc(t('rep.error', { count: e.move.errors, games: e.move.games }))}${e.move.best ? ` · ${esc(t('rep.better', { move: sanLine(e.fen, [e.move.best], 1) }))}` : ''}</span></button>`).join('')}</div>` : ''}
      ${own.length ? `<p class="field-note">${esc(t('rep.footer'))}</p><button id="rep-update" class="quiet full">${esc(t('rep.update'))}</button>` : ''}`;
    const on = (selector: string, fn: () => void) => view.querySelector(selector)?.addEventListener('click', fn);
    view.querySelectorAll<HTMLElement>('[data-rep-color]').forEach(b => b.onclick = () => { this.color = b.dataset.repColor as Color; this.explore([]); });
    view.querySelectorAll<HTMLElement>('[data-go]').forEach(b => b.onclick = () => this.move(b.dataset.go!));
    view.querySelectorAll<HTMLElement>('[data-pick]').forEach(b => b.onclick = () => void this.pick(b.dataset.pick!));
    view.querySelectorAll<HTMLElement>('[data-remove]').forEach(b => b.onclick = () => void this.removeAt(fen));
    view.querySelectorAll<HTMLElement>('[data-dev]').forEach(b => b.onclick = () => this.explore(devs[Number(b.dataset.dev)].line));
    view.querySelectorAll<HTMLElement>('[data-err]').forEach(b => b.onclick = () => this.explore(errors[Number(b.dataset.err)].line));
    view.querySelectorAll<HTMLElement>('[data-open]').forEach(b => b.onclick = () => this.explore(openings[Number(b.dataset.open)].line));
    view.querySelector<HTMLFormElement>('#rep-import-form')?.addEventListener('submit', event => { event.preventDefault(); void this.importGames(view.querySelector<HTMLInputElement>('#rep-user')!.value, Number(view.querySelector<HTMLSelectElement>('#rep-months')!.value)); });
    on('#rep-start', () => this.explore([]));
    on('#rep-back', () => this.explore(this.path.slice(0, -1)));
    on('#rep-build', () => void this.build(false));
    on('#rep-update', () => void this.build(true));
    on('#rep-drill', () => this.drill(own));
    on('#rep-line', () => this.drill(onLine, true));
    on('#rep-eval', () => void this.evaluate(fen));
    on('#rep-play', () => this.host.play(fen, this.path.length ? lineOf(this.path) : t('rep.startPosition')));
  }

  private async evaluate(fen: string) {
    this.evaluating = true; this.render();
    try { const result = await this.host.evaluate(fen); if (result && this.chess().fen() === fen) this.evaluation = result; }
    catch (error) { this.host.error(error instanceof Error ? error.message : t('live.failed')); }
    this.evaluating = false; if (this.active && this.mode === 'explore') this.render();
  }
  private async pick(move: string) {
    const fen = this.chess().fen(); let san: string;
    try { san = new Chess(fen).move(move).san; } catch { return; }
    const source = this.trees[this.color].get(positionKey(fen))?.moves.has(move) ? 'games' : this.evaluation?.lines.some(l => l.moves[0] === move) ? 'engine' : bookMoves(fen, this.book).some(b => b.uci === move) ? 'book' : 'manual';
    const card = newCard(this.color, fen, [...this.path], move, san, source, openingName([...this.path, move], this.book));
    await this.persist(async () => { await this.host.save([card]); this.cards = [...this.cards.filter(c => c.id !== card.id), card]; });
    this.render();
  }
  private async removeAt(fen: string) {
    const id = cardId(this.color, fen);
    await this.persist(async () => { await this.host.remove(id); this.cards = this.cards.filter(c => c.id !== id); });
    this.render();
  }
  /** Fills the repertoire from the user's games; `keep` leaves existing choices (and their review history) alone. */
  private async build(keep: boolean) {
    const suggested = suggestRepertoire(this.trees[this.color], this.color, this.book);
    const existing = new Set(this.cards.map(c => c.id));
    const fresh = keep ? suggested.filter(c => !existing.has(c.id)) : suggested;
    await this.persist(async () => { await this.host.save(fresh); const ids = new Set(fresh.map(c => c.id)); this.cards = [...this.cards.filter(c => !ids.has(c.id)), ...fresh]; });
    this.render();
    this.host.view.querySelector('.rep-summary')?.insertAdjacentHTML('afterend', `<p class="status-inline">${esc(t('rep.built', { count: fresh.length }))}</p>`);
  }
  private async importGames(user: string, months: number) {
    if (this.importing) return;
    this.importNote = ''; this.importing = t('rep.importStart'); this.render();
    try {
      const count = await this.host.importChessCom(user, months, (month, games) => { this.importing = t('rep.importing', { month, count: games }); if (this.active && this.mode === 'explore' && !this.path.length) this.render(); });
      this.importing = '';
      if (!this.active) return;
      await this.open();
      this.importNote = t('rep.importDone', { count });
    } catch (error) { this.importing = ''; this.importNote = error instanceof Error ? error.message : t('live.failed'); }
    if (this.active && this.mode === 'explore') this.render();
  }
  private async persist(work: () => Promise<void>) { try { await work(); } catch { this.host.error(t('error.indexedDb')); } }

  // ---- Drill: one card at a time, the user plays their repertoire move.
  private drill(cards: RepertoireCard[], inOrder = false) {
    const now = Date.now();
    const due = cards.filter(c => c.due <= now).sort((a, b) => a.due - b.due);
    this.queue = inOrder ? [...cards] : (due.length ? due : [...cards].sort((a, b) => a.box - b.box || a.due - b.due)).slice(0, 20);
    if (!this.queue.length) return;
    this.mode = 'drill'; this.index = 0; this.firstTry = 0; this.loadCard();
  }
  private get card() { return this.queue[this.index]; }
  private loadCard() {
    const card = this.card; this.failed = false; this.locked = false; this.answered = false; this.message = ''; this.tone = '';
    this.host.setup(card.color);
    this.host.board.set(card.fen, card.line.at(-1), undefined, false);
    this.render();
  }
  private answer(token: string) {
    const card = this.card; if (!card || this.locked || this.answered) { this.host.board.set(card?.fen ?? START, card?.line.at(-1), undefined, false); return; }
    const trial = new Chess(card.fen); let san: string;
    try { san = trial.move(token).san; } catch { this.host.board.set(card.fen, card.line.at(-1), undefined, false); return; }
    if (token === card.move) {
      this.host.board.set(trial.fen(), token, undefined, false);
      this.message = t('rep.correct', { move: san }); this.tone = 'success';
      if (!this.failed) window.setTimeout(() => playSound('success'), 120);
      void this.finishCard(); return;
    }
    this.failed = true; this.locked = true; playSound('error');
    this.host.board.set(trial.fen(), token, undefined, false);
    const book = bookMoves(card.fen, this.book).some(b => b.uci === token);
    this.message = t(book ? 'rep.wrongBook' : 'rep.wrong', { move: san }); this.tone = 'warning';
    this.render();
    window.setTimeout(() => { if (this.mode !== 'drill' || this.card !== card) return; this.locked = false; this.host.board.set(card.fen, card.line.at(-1), undefined, false); }, 800);
  }
  private hint() {
    const card = this.card; if (!card || this.answered) return;
    this.failed = true; this.host.board.set(card.fen, card.line.at(-1), undefined, false); this.host.board.hint(card.move.slice(0, 2));
    const piece = new Chess(card.fen).get(card.move.slice(0, 2) as Square);
    this.message = t('trainer.hintText', { piece: piece ? t(`piece.${piece.type}`) : '', square: card.move.slice(0, 2) }); this.tone = '';
    this.render();
  }
  private reveal() {
    const card = this.card; if (!card || this.answered) return;
    this.failed = true; this.host.board.set(card.fen, card.line.at(-1), card.move, true);
    this.message = t('rep.revealed', { move: card.san }); this.tone = 'warning';
    void this.finishCard();
  }
  private async finishCard() {
    const card = this.card; this.answered = true; this.locked = true;
    if (!this.failed) this.firstTry++;
    const next = schedule(card, !this.failed);
    await this.persist(async () => { await this.host.save([next]); this.cards = this.cards.map(c => c.id === next.id ? next : c); this.queue[this.index] = next; });
    this.render();
  }
  private nextCard() { if (this.index + 1 < this.queue.length) { this.index++; this.loadCard(); } else this.renderDrillDone(); }

  private renderDrill() {
    const card = this.card; const view = this.host.view;
    const interval = this.answered ? INTERVALS[this.failed ? 0 : card.box] : undefined;
    const when = interval === undefined ? '' : interval < 86_400_000 ? t('trainer.nextSoon') : interval < 2 * 86_400_000 ? t('trainer.nextTomorrow') : t('trainer.nextDays', { days: Math.round(interval / 86_400_000) });
    const progress = this.queue.map((_, i) => `<span class="${i < this.index ? 'done' : i === this.index ? 'current' : ''}"></span>`).join('');
    view.innerHTML = `<div class="trainer-meta"><span>${esc(t('rep.counter', { n: this.index + 1, total: this.queue.length }))}</span><span>${esc(card.color === 'w' ? t('rep.asWhite') : t('rep.asBlack'))}</span></div>
      <div class="session-dots" aria-hidden="true">${progress}</div>
      <div class="coach"><div class="coach-avatar" aria-hidden="true">♞</div><div class="bubble"><div class="detail-heading"><span class="turn-dot ${card.color === 'w' ? 'white' : 'black'}"></span><strong>${esc(t('rep.drillPrompt'))}</strong></div>${this.drillOpening(card)}<p class="idea">${esc(card.line.length ? lineOf(card.line) : t('rep.startPosition'))}</p></div></div>
      ${this.message ? `<div class="coach feedback ${this.tone}"><div class="coach-avatar" aria-hidden="true">♞</div><div class="bubble"><p><strong>${esc(this.message)}</strong></p>${when ? `<p class="idea">${esc(when)}</p>` : ''}</div></div>` : ''}
      <div class="trainer-actions">${this.answered
        ? `<button id="rep-next" class="primary">${esc(this.index + 1 < this.queue.length ? t('rep.next') : t('trainer.finish'))}</button>`
        : `<button id="rep-hint" class="secondary">${esc(t('trainer.hint'))}</button><button id="rep-reveal" class="secondary">${esc(t('rep.show'))}</button>`}</div>
      <button id="rep-exit" class="quiet full">${esc(t('rep.backTree'))}</button>`;
    view.querySelector('#rep-next')?.addEventListener('click', () => this.nextCard());
    view.querySelector('#rep-hint')?.addEventListener('click', () => this.hint());
    view.querySelector('#rep-reveal')?.addEventListener('click', () => this.reveal());
    view.querySelector('#rep-exit')!.addEventListener('click', () => this.explore(this.path));
  }
  /** The opening reached so far, never the name the answer would lead to. */
  private drillOpening(card: RepertoireCard) { const name = openingName(card.line, this.book); return name ? `<p class="rep-opening">${esc(name)}</p>` : ''; }
  private renderDrillDone() {
    const total = this.queue.length; const share = total ? this.firstTry / total : 0;
    this.host.view.innerHTML = `<div class="session-result"><div class="result-ring" style="--share:${share}"><strong>${this.firstTry}/${total}</strong></div>
      <div class="coach feedback success"><div class="coach-avatar" aria-hidden="true">♞</div><div class="bubble"><p><strong>${esc(t('rep.drillDone', { solved: this.firstTry, total }))}</strong></p><p class="idea">${esc(t('rep.drillTip'))}</p></div></div></div>
      <button id="rep-exit" class="primary full">${esc(t('rep.backTree'))}</button>`;
    this.host.view.querySelector('#rep-exit')!.addEventListener('click', () => this.explore(this.path));
  }
}
