import { Chess, type Color, type PieceSymbol } from 'chess.js';
import { numberedLine, parseGame, sanLine, uci, type Game } from './chess/game';
import type { Analysis, AnalyzedMove } from './analysis/analyze';
import { cacheKey, readCache, writeCache, clearCache } from './analysis/cache';
import { loadAnalyzer } from './analysis/load';
import { createAnalysisPool, createBrowserEngine } from './engine/browser';
import type { Engine, Evaluation, Score } from './engine/types';
import type { UciEngine } from './engine/uci';
import { CATEGORY, CATEGORIES, CONFIG, type Category } from './classification/config';
import { winPercent } from './classification/accuracy';
import { fetchArchives, fetchGameByLink, fetchMonth, type PublicGame } from './chesscom/api';
import { makeBookmarklet, readImport } from './chesscom/share';
import { ReviewBoard } from './ui/board';
import { renderChart } from './ui/chart';
import { $, escapeHtml as esc } from './ui/dom';
import { gradeIcon, symbol } from './ui/icons';
import { slideThumb } from './ui/segments';
import opera from '../examples/opera.pgn?raw';
import scholars from '../examples/scholars-mate.pgn?raw';
import { explainMove } from './explanations/explain';
import { LANGS, language, saveLanguage, t, type Lang } from './i18n';
import { annotatedPgn } from './training/pgn';
import { formatClock, formatSpent, inTimeTrouble, moveTimes, parseTimeControl, readClocks, type MoveTime } from './training/clock';
import { PHASES, gamePhases, phaseAccuracy } from './training/phases';
import { extractPuzzles, pickThemed, puzzleStats, schedule, themePuzzle, trainingQueue, updateRating, TRAINABLE, type PuzzleRow, type TrainingPuzzle } from './training/puzzles';
import { buildRecord, keyMoments, myColor, progressStats, recommendations, recommendedThemes, recordId, sortRecords, THEMES, TIME_CLASSES, type GameRecord, type Theme, type TimeClass } from './training/insights';
import { extractConversion } from './training/conversion';
import { addConversion, addPuzzles, allCards, allConversions, allLibrary, allPuzzles, allRecords, clearTraining, deleteCard, exportTraining, importTraining, readBackup, saveCards, saveConversion, saveLibrary, savePuzzle, saveRecord } from './training/store';
import { fetchChessComGames } from './training/library';
import { PLAY_EVENT, PlayController } from './training/play';
import { GuessController } from './training/guess';
import { RepertoireView } from './training/repertoire-ui';
import { Trainer, renderHub, renderProgress } from './training/ui';
import '@fontsource-variable/inter';
import '@fontsource/instrument-serif';
import './ui/style.css';
import { BOARDS, PIECE_SETS, THEMES as COLOR_THEMES, applyAppearance, loadAllPieceSets, readAppearance, type Board, type PieceSet, type Theme as ColorTheme } from './ui/appearance';

/** Training sections, in tab order. */
const TRAIN_VIEWS = ['puzzles', 'openings', 'play', 'guess', 'progress'] as const;
type TrainView = typeof TRAIN_VIEWS[number];
const viewId = (view: TrainView) => view === 'puzzles' ? 'puzzle-view' : `${view}-view`;
document.documentElement.lang = language();
document.title = t('meta.title');
document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'));
$('#app').innerHTML = `
<header class="topbar"><div class="brand-row"><a class="brand" href="./" aria-label="${t('brand.home')}"><span class="brand-mark" aria-hidden="true">♞</span><span>open<b>chess</b></span></a><span class="top-note">${t('top.note')}</span></div>
<div class="segments mode-switch" role="group" aria-label="${t('header.mode')}"><button id="mode-analyze" aria-pressed="true">${t('header.analyze')}</button><button id="train-toggle" aria-pressed="false">${t('header.train')}</button></div>
<div class="header-actions"><button id="import-toggle" class="quiet" aria-expanded="true">${symbol('plus')}<span>${t('header.import')}</span></button><button id="help-toggle" class="quiet">${symbol('help')}<span>${t('header.help')}</span></button><button id="appearance-toggle" class="round" aria-haspopup="dialog" title="${t('header.appearance')}" aria-label="${t('header.appearance')}">${symbol('palette')}</button><div class="lang-switch" role="group" aria-label="${t('header.language')}">${LANGS.map(l => `<button data-lang="${l}" aria-pressed="${l === language()}" lang="${l}">${l.toUpperCase()}</button>`).join('')}</div></div></header>
<main class="workspace">
  <section class="board-column" aria-label="${t('board.region')}">
    <div class="player-strip top-player"><div class="avatar black-avatar">♚</div><div class="player-name"><strong id="top-player">${t('side.black')}</strong><span id="top-rating">${t('side.black')}</span></div><span id="top-accuracy" class="player-accuracy" title="${t('accuracy')}">—</span></div>
    <div class="board-row"><div class="evaluation" aria-label="${t('board.evalBar')}"><div id="eval-white"></div><span id="eval-label">0.0</span></div><div class="board-shell"><div id="board" class="board" aria-label="${t('board.interactive')}"></div><div id="board-grade" hidden></div></div></div>
    <div class="player-strip bottom-player"><div class="avatar white-avatar">♔</div><div class="player-name"><strong id="bottom-player">${t('side.white')}</strong><span id="bottom-rating">${t('side.white')}</span></div><span id="bottom-accuracy" class="player-accuracy" title="${t('accuracy')}">—</span></div>
  </section>
  <aside id="review-panel" class="review-panel" aria-label="${t('review.region')}">
    <div class="panel-header"><span class="panel-title"><h2>${t('review.title')}</h2></span><span id="depth-badge" class="tag">${t('badge.ownPace')}</span></div>
    <div class="panel-body">
      <section id="help" class="help-panel" hidden><h3>${t('help.title')}</h3><p>${t('help.p1')}</p><p>${t('help.p2')}</p><p>${t('help.p3')}</p><div class="help-actions"><a href="./extension/chrome.zip" download>${t('help.chrome')}</a><a href="./extension/firefox.zip" download>${t('help.firefox')}</a><a id="bookmarklet" href="#">${t('help.bookmarklet')}</a><button id="clear-cache" class="quiet">${t('help.clearCache')}</button></div><p class="field-note">${t('help.disclaimer')}</p></section>
      <section id="import-panel" class="import-panel">
        <p class="headline">${t('empty.title')} <span>${t('empty.titleRest')}</span></p>
        <div class="segments" role="tablist" aria-label="${t('import.source')}"><button role="tab" id="tab-pgn" aria-selected="true" aria-controls="input-pgn" data-tab="pgn">${t('import.tabPgn')}</button><button role="tab" id="tab-link" aria-selected="false" aria-controls="input-link" data-tab="link">${t('import.tabLink')}</button><button role="tab" id="tab-user" aria-selected="false" aria-controls="input-user" data-tab="user">${t('import.tabUser')}</button></div>
        <div id="input-pgn" class="input-view" role="tabpanel" aria-labelledby="tab-pgn"><label for="pgn" class="sr-only">${t('import.pgnLabel')}</label><textarea id="pgn" spellcheck="false" placeholder='[White "${t('import.pgnPlaceholderWhite')}"]&#10;[Black "${t('import.pgnPlaceholderBlack')}"]&#10;&#10;1. e4 e5 2. Nf3 Nc6 3. Bb5…'></textarea><div class="example-row"><span>${t('import.examples')}</span><button id="example-opera" class="text-link">${t('import.exampleOpera')}</button><button id="example-mate" class="text-link">${t('import.exampleMate')}</button></div></div>
        <div id="input-link" class="input-view" role="tabpanel" aria-labelledby="tab-link" hidden><label for="game-url">${t('import.linkLabel')}</label><input id="game-url" type="url" placeholder="https://www.chess.com/game/live/…"/><label for="link-user">${t('import.linkUser')}</label><input id="link-user" autocomplete="off" placeholder="${t('import.linkUserPlaceholder')}"/><label for="link-month">${t('import.linkMonth')}</label><input id="link-month" type="month"/><p class="field-note">${t('import.linkNote')}</p><button id="load-link" class="secondary full">${t('import.loadLink')}</button></div>
        <div id="input-user" class="input-view" role="tabpanel" aria-labelledby="tab-user" hidden><div class="field-grid"><div><label for="username">${t('import.username')}</label><input id="username" autocomplete="off" placeholder="${t('import.usernamePlaceholder')}"/></div><div><label for="month">${t('import.month')}</label><input id="month" type="month"/></div></div><button id="load-user" class="secondary full">${t('import.searchGames')}</button><div id="games" class="game-picker"></div></div>
        <div class="depth-row"><label for="depth">${t('import.depth')}</label><select id="depth" aria-label="${t('import.depthAria')}">${([8, 12, 16, 20, 24] as const).map(d => `<option value="${d}"${d === 16 ? ' selected' : ''}>${t(`depth.${d}`)}</option>`).join('')}</select></div>
        <button id="analyze" class="primary full" aria-label="${t('import.analyze')}">${t('import.analyze')}</button>
      </section>
      <div id="status" class="status" role="status" aria-live="polite" hidden></div><div id="error" class="error" role="alert" hidden></div>
      <section id="progress-panel" class="progress-panel" hidden><div class="section-label"><strong>${t('progress.searching')}</strong><button id="cancel" class="quiet">${t('progress.cancel')}</button></div><progress id="progress" max="100" value="0"></progress><p id="progress-text">${t('progress.preparing')}</p></section>
      <div id="review-empty" class="review-empty"><div class="coach"><div class="bubble">${t('empty.coach')}</div></div><div class="category-preview">${(['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder'] as const).map(c => badge(c)).join('')}</div></div>
      <div id="review-tabs" class="segments review-tabs" role="tablist" aria-label="${t('review.view')}" hidden><button id="tab-summary" role="tab" aria-selected="true" aria-controls="summary">${t('review.summary')}</button><button id="tab-moves" role="tab" aria-selected="false" aria-controls="review-content">${t('review.moves')}</button></div>
      <section class="chart-panel"><div id="chart">${renderChart(undefined, 0)}</div><span id="chart-info" class="sr-only">${t('chart.whiteAdvantage')}</span></section>
      <section id="summary" class="summary-panel" role="tabpanel" aria-labelledby="tab-summary" hidden></section>
      <div id="variation" class="variation" hidden><span class="variation-tag">${t('variation.tag')}</span><span id="variation-line"></span><button id="reset-variation" class="quiet">${t('variation.back')}</button></div>
      <section id="training" class="training-panel" aria-label="${t('train.region')}" hidden><div class="segments train-tabs" role="tablist" aria-label="${t('train.region')}">${TRAIN_VIEWS.map(v => `<button role="tab" id="tab-${v}" data-train="${v}" aria-selected="${v === 'puzzles'}" aria-controls="${viewId(v)}">${t(`train.${v}`)}</button>`).join('')}</div>${TRAIN_VIEWS.map(v => `<div id="${viewId(v)}" class="${viewId(v)}" role="tabpanel" aria-labelledby="tab-${v}"${v === 'puzzles' ? '' : ' hidden'}></div>`).join('')}</section>
      <div id="review-content" role="tabpanel" aria-labelledby="tab-moves" hidden><div id="game-title" class="game-title"></div><div id="move-detail" class="move-detail"></div><div class="review-actions"><button id="review-best" class="secondary">${t('review.best')}</button><button id="review-next" class="primary">${t('review.next')}</button></div><div id="move-list" class="move-list" aria-label="${t('review.moveList')}"></div><details class="engine-disclosure" open><summary>${t('review.engineLines')}</summary><div id="engine-lines" class="engine-lines"></div></details></div>
    </div>
    <div class="navigation"><button id="flip" class="round" title="${t('nav.flip')}" aria-label="${t('nav.flip')}">${symbol('flip')}</button><button id="first" class="round" title="${t('nav.firstTitle')}" aria-label="${t('nav.first')}">${symbol('first')}</button><button id="prev" class="round" title="${t('nav.prevTitle')}" aria-label="${t('nav.prev')}">${symbol('prev')}</button><span id="position-label">${t('nav.initial')}</span><button id="next" class="round" title="${t('nav.nextTitle')}" aria-label="${t('nav.next')}">${symbol('next')}</button><button id="last" class="round" title="${t('nav.lastTitle')}" aria-label="${t('nav.last')}">${symbol('last')}</button><button id="arrow" class="round active" aria-pressed="true" title="${t('nav.arrow')}" aria-label="${t('nav.arrow')}">${symbol('arrow')}</button></div>
  </aside>
</main>
<dialog id="appearance-dialog" class="appearance-dialog" aria-labelledby="appearance-title"><form method="dialog"><div class="dialog-head"><h2 id="appearance-title">${t('appearance.title')}</h2><button class="round" value="close" aria-label="${t('appearance.close')}">${symbol('close')}</button></div>
<h3>${t('appearance.theme')}</h3><div class="segments" role="radiogroup" aria-label="${t('appearance.theme')}">${COLOR_THEMES.map(name => `<button type="button" role="radio" data-scheme="${name}" aria-checked="false">${t(`appearance.theme.${name}`)}</button>`).join('')}</div>
<h3>${t('appearance.board')}</h3><div class="swatches" role="radiogroup" aria-label="${t('appearance.board')}">${(Object.keys(BOARDS) as Board[]).map(b => `<button type="button" role="radio" data-board="${b}" aria-label="${t(`board.${b}`)}" title="${t(`board.${b}`)}" style="--l:${BOARDS[b][0]};--d:${BOARDS[b][1]}"><span></span>${t(`board.${b}`)}</button>`).join('')}</div>
<h3>${t('appearance.pieces')}</h3><div class="piece-sets" role="radiogroup" aria-label="${t('appearance.pieces')}">${PIECE_SETS.map(set => `<button type="button" role="radio" data-pieces="${set}" aria-label="${set}"><span class="piece-preview pieces-${set}"><span class="cg-wrap"><piece class="king white"></piece><piece class="knight black"></piece><piece class="queen white"></piece></span></span><small>${set}</small></button>`).join('')}</div>
<label class="switch"><input type="checkbox" id="sound-toggle"/><span>${t('appearance.sound')}</span></label><p class="field-note">${t('appearance.credit')}</p></form></dialog>
<dialog id="promotion-dialog"><h2>${t('promotion.title')}</h2><div class="promotion-options">${(['q', 'r', 'b', 'n'] as const).map((p, i) => `<button data-piece="${p}" aria-label="${t(`promotion.${p}`)}">${['♕', '♖', '♗', '♘'][i]}</button>`).join('')}</div><button id="promotion-cancel" class="quiet">${t('progress.cancel')}</button></dialog>`;

document.querySelectorAll<HTMLElement>('.segments').forEach(slideThumb);

let game: Game | undefined; let analysis: Analysis | undefined; let selected = 0;
let tab = 'pgn'; let arrow = true; let flipped = false; let variation: Chess | undefined;
let active: AbortController | undefined; let engine: Engine | undefined; let importing = false;
let publicGames: PublicGame[] = [];
let reviewView: 'summary' | 'moves' = 'summary';
const LIVE_DEPTH = 22;
let variationMoves: string[] = []; let liveEval: Evaluation | undefined; let liveStatus = '';
let explorer: Promise<UciEngine> | undefined; let live: { controller: AbortController; done: Promise<void> } | undefined;

const board = new ReviewBoard($('#board'), token => {
  if (trainingView) { const mode = activeMode(); if (mode) void mode.move(token); else refreshBoard(); return; }
  if (!game) { board.set(new Chess().fen()); return; }
  if (!variation && game.positions[selected + 1]?.moves.at(-1) === token) { navigate(selected + 1); return; }
  playVariation(token);
}, () => new Promise(resolve => {
  const dialog = $<HTMLDialogElement>('#promotion-dialog');
  const close = () => { resolve(dialog.returnValue === 'cancel' ? undefined : dialog.returnValue as PieceSymbol); dialog.removeEventListener('close', close); };
  dialog.returnValue = 'cancel'; dialog.addEventListener('close', close); dialog.showModal();
}));
document.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach(button => button.onclick = () => $<HTMLDialogElement>('#promotion-dialog').close(button.dataset.piece));
$('#promotion-cancel').onclick = () => $<HTMLDialogElement>('#promotion-dialog').close('cancel');
let appearance = readAppearance();
function syncAppearanceDialog() {
  document.querySelectorAll<HTMLElement>('[data-board]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.board === appearance.board)));
  document.querySelectorAll<HTMLElement>('[data-pieces]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.pieces === appearance.pieces)));
  document.querySelectorAll<HTMLElement>('button[data-scheme]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.scheme === appearance.theme)));
  $<HTMLInputElement>('#sound-toggle').checked = appearance.sound;
}
async function updateAppearance(change: Partial<typeof appearance>) { appearance = { ...appearance, ...change }; syncAppearanceDialog(); await applyAppearance(appearance); }
document.querySelectorAll<HTMLElement>('[data-board]').forEach(b => b.onclick = () => void updateAppearance({ board: b.dataset.board as Board }));
document.querySelectorAll<HTMLElement>('[data-pieces]').forEach(b => b.onclick = () => void updateAppearance({ pieces: b.dataset.pieces as PieceSet }));
document.querySelectorAll<HTMLElement>('button[data-scheme]').forEach(b => b.onclick = () => void updateAppearance({ theme: b.dataset.scheme as ColorTheme }));
$<HTMLInputElement>('#sound-toggle').onchange = event => void updateAppearance({ sound: (event.target as HTMLInputElement).checked });
$('#appearance-toggle').onclick = () => { syncAppearanceDialog(); void loadAllPieceSets().catch(() => undefined); $<HTMLDialogElement>('#appearance-dialog').showModal(); };
$<HTMLDialogElement>('#appearance-dialog').addEventListener('click', event => { if (event.target === event.currentTarget) $<HTMLDialogElement>('#appearance-dialog').close(); });
void applyAppearance(appearance, false);

function showError(message?: string) { $('#error').hidden = !message; $('#error').textContent = message ?? ''; }
function status(message?: string) { $('#status').hidden = !message; $('#status').textContent = message ?? ''; }
function setTab(value: string) {
  tab = value;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tab]')) { const current = button.dataset.tab === tab; button.setAttribute('aria-selected', String(current)); button.tabIndex = current ? 0 : -1; }
  for (const name of ['pgn', 'link', 'user']) $(`#input-${name}`).hidden = name !== tab;
}
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(button => {
  button.onclick = () => setTab(button.dataset.tab!);
  button.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); const names = ['pgn', 'link', 'user']; setTab(names[(names.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : 2)) % 3]); $<HTMLButtonElement>(`[data-tab="${tab}"]`).focus();
  };
});
function setBusy(value: boolean) {
  for (const element of document.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('#import-panel button, #import-panel input, #import-panel select, #import-panel textarea')) element.disabled = value;
  $('#progress-panel').hidden = !value;
  if (!value) { active = undefined; importing = false; }
}
const ME_KEY = 'openchess-me';
/** The user's own chess.com name, remembered so their side is always shown at the bottom. */
function rememberedPlayer(): string | undefined { try { return localStorage.getItem(ME_KEY) ?? undefined; } catch { return undefined; } }
function rememberPlayer(name?: string) {
  if (!name || !/^[a-zA-Z0-9_-]{2,50}$/.test(name.trim())) return;
  try { localStorage.setItem(ME_KEY, name.trim()); } catch { /* storage may be blocked */ }
}
const NAMES_KEY = 'openchess-names';
/** Every name the user plays under (chess.com, Lichess…): the remembered player plus any extra names. */
function myNames(): string[] {
  let extra: string[] = [];
  try { extra = (localStorage.getItem(NAMES_KEY) ?? '').split(',').map(n => n.trim()).filter(Boolean); } catch { /* storage may be blocked */ }
  const me = rememberedPlayer();
  return [...new Set([...(me ? [me] : []), ...extra])];
}
function saveNames(value: string) {
  const names = [...new Set(value.split(',').map(n => n.trim()).filter(n => /^[a-zA-Z0-9_-]{2,50}$/.test(n)))];
  try {
    if (names[0]) localStorage.setItem(ME_KEY, names[0]); else localStorage.removeItem(ME_KEY);
    localStorage.setItem(NAMES_KEY, names.slice(1).join(','));
  } catch { /* storage may be blocked */ }
  $<HTMLInputElement>('#username').value = names[0] ?? '';
}
function setOrientation(bottom: 'w' | 'b') {
  if (flipped === (bottom === 'b')) return;
  flipped = bottom === 'b'; board.flip();
}
/** Bottom side: an explicit hint (the chess.com board orientation), else the remembered player, else White. */
function bottomColor(source: Game, hint?: 'w' | 'b'): 'w' | 'b' {
  if (hint) return hint;
  return myColor(source.headers, myNames()) ?? 'w';
}
function loadPgn(pgn: string, bottom?: 'w' | 'b') {
  const parsed = parseGame(pgn);
  if (trainingView) exitTraining(false);
  $<HTMLTextAreaElement>('#pgn').value = pgn; game = parsed; analysis = undefined; selected = 0; variation = undefined;
  setOrientation(bottomColor(parsed, bottom));
  render(); status(t('status.loaded', { white: playerName(game, 'w'), black: playerName(game, 'b'), count: game.moves.length })); showError();
}
/** PGN uses "?" for unknown tag values; show a localized fallback instead. */
function known(value?: string) { return value && value.trim() !== '?' ? value : undefined; }
function playerName(source: Game | undefined, color: 'w' | 'b') { return known(source?.headers[color === 'w' ? 'White' : 'Black']) ?? (color === 'w' ? t('side.white') : t('side.black')); }
function scoreText(score?: Score, terminal?: string): string {
  if (!score) return '—';
  if (terminal === 'mate') return score.value > 0 ? '1–0' : '0–1';
  return score.type === 'mate' ? `${score.value > 0 ? '+' : '−'}M${Math.abs(score.value)}` : `${score.value >= 0 ? '+' : '−'}${(Math.abs(score.value) / 100).toFixed(1)}`;
}
function setEvalBar(score?: Score, terminal?: string) {
  const bar = $('.evaluation'); const text = score ? scoreText(score, terminal) : '—';
  bar.classList.toggle('flipped', flipped);
  bar.classList.toggle('black-ahead', !!score && winPercent(score) < 50);
  $('#eval-white').style.height = `${score ? winPercent(score) : 50}%`;
  $('#eval-label').textContent = text; bar.setAttribute('aria-label', t('eval.aria', { value: score ? text : t('eval.notAnalyzed') }));
}
function variationRoot(): Chess {
  const chess = new Chess(game!.initialFen);
  for (const token of game!.positions[selected].moves) chess.move(token);
  return chess;
}
function playVariation(token: string) {
  variation ??= variationRoot();
  try { variationMoves.push(uci(variation.move(token))); } catch { if (!variationMoves.length) refreshBoard(); else board.set(variation.fen(), variationMoves.at(-1), undefined, false); return; }
  board.set(variation.fen(), token, undefined, false);
  startLive();
}
function undoVariation() {
  if (!variation) return;
  variation.undo(); variationMoves.pop();
  if (!variationMoves.length) { refreshBoard(); return; }
  board.set(variation.fen(), variationMoves.at(-1), undefined, false);
  startLive();
}
function startLive() {
  liveEval = undefined; liveStatus = t('live.calculating');
  const previous = live; previous?.controller.abort();
  const controller = new AbortController(); const chess = variation!;
  const position = { initialFen: game!.initialFen, moves: [...game!.positions[selected].moves, ...variationMoves], fen: chess.fen(), legalMoves: chess.moves().length };
  const update = () => { if (!controller.signal.aborted) renderVariation(); };
  const done = (async () => {
    await previous?.done;
    // A training search may still be finishing on the shared engine.
    await explorerQueue.catch(() => undefined);
    if (controller.signal.aborted) return;
    if (chess.isGameOver()) {
      const mate = chess.isCheckmate();
      liveEval = { fen: position.fen, depth: 0, terminal: mate ? 'mate' : 'draw', lines: [{ rank: 1, depth: 0, score: mate ? { type: 'mate', value: chess.turn() === 'w' ? -1 : 1 } : { type: 'cp', value: 0 }, moves: [] }] };
      liveStatus = ''; update(); return;
    }
    if (active) { liveStatus = t('live.waitForGame'); update(); return; }
    if (!explorer) { liveStatus = t('live.loading'); update(); }
    const engine = await explorerEngine();
    if (controller.signal.aborted) return;
    liveStatus = t('live.calculating'); update();
    await engine.stream(position, LIVE_DEPTH, evaluation => { liveEval = evaluation; liveStatus = ''; update(); }, controller.signal);
  })().catch(error => { liveStatus = error instanceof Error ? error.message : t('live.failed'); update(); });
  live = { controller, done };
  setReviewView('moves'); renderVariation();
}
function renderVariation() {
  if (!variation || !game) return;
  const base = game.positions[selected]; const evaluation = liveEval; const score = evaluation?.lines[0].score;
  const line = numberedLine(base.fen, variationMoves, 60);
  $('#variation-line').textContent = line; $('#variation').hidden = false; $('#board-grade').hidden = true;
  $('#chart-info').textContent = t('chart.liveVariation');
  board.showBest(arrow ? evaluation?.bestMove : undefined);
  setEvalBar(score, evaluation?.terminal);
  $('#position-label').textContent = t('variation.label', { move: variation.history().at(-1) ?? '' });
  $<HTMLButtonElement>('#first').disabled = false; $<HTMLButtonElement>('#prev').disabled = false;
  const best = evaluation && !evaluation.terminal ? numberedLine(evaluation.fen, evaluation.lines[0].moves, 8) : '';
  const verdict = evaluation?.terminal ? `<p>${evaluation.terminal === 'mate' ? t('checkmate.sentence') : t('draw.sentence')}</p>` : '';
  const gameMove = game.moves[selected]; const gameAfter = analysis?.positions[selected + 1]; const gameGrade = analysis?.moves[selected];
  $('#move-detail').innerHTML = coach(`<div class="detail-heading"><strong>${t('variation.yours')}</strong>${evalPill(score, evaluation?.terminal)}</div><p class="variation-moves">${esc(line)}</p>${verdict}${best ? `<p class="idea">${esc(t('variation.bestContinuation', { line: best }))}</p>` : ''}${liveStatus ? `<p class="idea live-status">${esc(liveStatus)}</p>` : ''}`)
    + (gameMove && gameAfter && gameGrade ? `<div class="best-choice">${badge(gameGrade.category)}<div><strong>${esc(t('variation.inGame', { move: numberedLine(base.fen, [uci(gameMove)], 1) }))}</strong><span>${CATEGORY[gameGrade.category].label}</span></div>${evalPill(gameAfter.lines[0].score, gameAfter.terminal)}</div>` : '');
  $('#engine-lines').innerHTML = engineLines(evaluation, evaluation ? (evaluation.terminal ? (evaluation.terminal === 'mate' ? t('checkmate') : t('draw')) : t('lines.depthLive', { depth: evaluation.depth, max: LIVE_DEPTH })) : liveStatus);
}
function engineLines(evaluation: Evaluation | undefined, label: string) {
  return `<div class="section-label"><span>${t('lines.fromHere')}</span><span>${esc(label)}</span></div>${!evaluation ? '' : evaluation.terminal ? `<p>${scoreText(evaluation.lines[0].score, evaluation.terminal)}</p>` : evaluation.lines.map(l => `<div class="engine-line">${evalPill(l.score)}<span>${esc(numberedLine(evaluation.fen, l.moves, 8))}</span></div>`).join('')}`;
}
function refreshBoard() {
  variation = undefined; variationMoves = []; liveEval = undefined; live?.controller.abort(); $('#variation').hidden = true;
  $('#chart-info').textContent = t('chart.whiteAdvantage');
  const position = game?.positions[selected]; const evaluation = analysis?.positions[selected];
  board.set(position?.fen ?? new Chess().fen(), selected ? game!.positions[selected].moves.at(-1) : undefined, evaluation?.bestMove, arrow);
  const grade = analysis?.moves[selected - 1]; const marker = $('#board-grade');
  marker.hidden = !grade;
  if (grade && game) {
    const square = game.moves[selected - 1].to; const file = square.charCodeAt(0) - 97; const rank = Number(square[1]) - 1;
    marker.style.left = `${((flipped ? 7 - file : file) + 1) * 12.5}%`;
    marker.style.top = `${(flipped ? rank : 7 - rank) * 12.5}%`;
    marker.innerHTML = badge(grade.category); marker.setAttribute('aria-label', `${game.moves[selected - 1].san}: ${CATEGORY[grade.category].label}`);
  }
  setEvalBar(evaluation?.lines[0].score, evaluation?.terminal);
  $('#position-label').textContent = selected ? `${Math.floor((Number(game!.initialFen.split(' ')[5]) * 2 - (game!.initialFen.split(' ')[1] === 'w' ? 2 : 1) + selected - 1) / 2) + 1}${game!.moves[selected - 1].color === 'w' ? '.' : '…'} ${game!.moves[selected - 1].san}` : t('nav.initial');
  for (const id of ['first', 'prev']) $<HTMLButtonElement>(`#${id}`).disabled = !selected;
  for (const id of ['next', 'last']) $<HTMLButtonElement>(`#${id}`).disabled = !game || selected >= game.moves.length;
}
function playerStrip() {
  for (const [location, color] of [['top', flipped ? 'w' : 'b'], ['bottom', flipped ? 'b' : 'w']] as const) {
    const side = color === 'w' ? 'White' : 'Black';
    $(`#${location}-player`).textContent = playerName(game, color);
    $(`#${location}-rating`).textContent = game?.headers[`${side}Elo`] ? `(${game.headers[`${side}Elo`]})` : '';
    const accuracy = analysis?.players[color].accuracy;
    $(`#${location}-accuracy`).textContent = accuracy == null ? '—' : `${accuracy.toFixed(1)}%`;
    $(`#${location}-accuracy`).title = t('accuracy');
    const avatar = $(`#${location === 'top' ? 'top-player' : 'bottom-player'}`).parentElement!.previousElementSibling!;
    avatar.textContent = color === 'w' ? '♔' : '♚'; avatar.className = `avatar ${color === 'w' ? 'white' : 'black'}-avatar`;
  }
}
function badge(category: Category) { return `<span class="grade-icon" title="${CATEGORY[category].label}">${gradeIcon(category)}</span>`; }
const phrase = (category: Category) => t(`phrase.${category}`);
function evalPill(score?: Score, terminal?: string) { return `<span class="eval-pill ${score && winPercent(score) < 50 ? 'black' : 'white'}">${scoreText(score, terminal)}</span>`; }
function coach(content: string) { return `<div class="coach"><div class="bubble">${content}</div></div>`; }
function renderMoves() {
  if (!game) return;
  let html = ''; let number = Number(game.initialFen.split(' ')[5]);
  for (const [i, move] of game.moves.entries()) {
    if (i === 0 || move.color === 'w') { if (i) html += '</div>'; html += `<div class="move-row"><span class="move-number">${number}.</span>`; if (i === 0 && move.color === 'b') html += '<span class="move-placeholder">…</span>'; }
    const grade = analysis?.moves[i];
    html += `<button class="move ${selected === i + 1 ? 'selected' : ''}" data-ply="${i + 1}" ${grade ? `data-category="${grade.category}" title="${CATEGORY[grade.category].label}"` : ''} aria-label="${number}${move.color === 'w' ? '.' : '…'} ${esc(move.san)}${grade ? `, ${CATEGORY[grade.category].label}` : ''}" aria-current="${selected === i + 1 ? 'step' : 'false'}">${grade ? `<span class="move-classification">${badge(grade.category)}</span>` : ''}<span class="move-san">${esc(move.san)}</span></button>`;
    if (move.color === 'b') number++;
  }
  $('#move-list').innerHTML = html + '</div>';
}
function renderDetail() {
  const move = analysis?.moves[selected - 1];
  if (!analysis) { $('#move-detail').innerHTML = coach(esc(t('detail.analyzeFirst'))); $('#engine-lines').innerHTML = ''; return; }
  if (move) {
    const after = analysis.positions[selected];
    const bestLine = analysis.positions[selected - 1].lines[0];
    // Re-derived on render so the text follows the current language, including cached analyses.
    const explanation = explainMove(analysis.game.moves[selected - 1].before, move.uci, bestLine, { grade: move, played: move.playedLine });
    const showBest = !['best', 'brilliant', 'great', 'book'].includes(move.category) && bestLine.moves.length > 0;
    const time = timesFor(analysis)[selected - 1]; const control = parseTimeControl(analysis.game.headers.TimeControl);
    const timeLine = time?.remaining === undefined ? '' : `<p class="idea move-time">${esc(time.spent === undefined ? t('detail.timeLeft', { left: formatClock(time.remaining) }) : t('detail.time', { spent: formatSpent(time.spent), left: formatClock(time.remaining) }))}${inTimeTrouble(time.remaining, control) ? ` · <strong>${t('detail.timeTrouble')}</strong>` : ''}</p>`;
    const retry = TRAINABLE.includes(move.category) && bestLine.moves.length > 0 ? `<button id="retry-move" class="secondary">${t('detail.retry')}</button>` : '';
    $('#move-detail').innerHTML = coach(`<div class="detail-heading">${badge(move.category)}<strong>${esc(game!.moves[selected - 1].san)} ${phrase(move.category)}</strong>${evalPill(after.lines[0].score, after.terminal)}</div><p>${esc(explanation.text)}</p><p class="idea">${esc(explanation.idea)}</p>${timeLine}`)
      + (showBest ? `<div class="best-choice">${badge('best')}<div><strong>${esc(t('detail.wasBest', { move: sanLine(analysis.game.moves[selected - 1].before, [bestLine.moves[0]], 1) }))}</strong><span>${esc(numberedLine(analysis.game.moves[selected - 1].before, bestLine.moves, 6))} · ${t('detail.loss', { loss: move.loss.toFixed(1) })}</span></div>${evalPill(bestLine.score)}</div>` : '')
      + `<div class="trainer-actions">${retry}${after.terminal === undefined ? `<button id="play-from" class="secondary">${t('detail.playFrom')}</button>` : ''}</div>`;
    document.querySelector('#retry-move')?.addEventListener('click', () => startRetry(selected));
    document.querySelector('#play-from')?.addEventListener('click', playFromHere);
  } else $('#move-detail').innerHTML = coach(`<div class="detail-heading"><strong>${t('detail.startTitle')}</strong></div><p>${t('detail.startText')}</p>`);
  const evaluation = analysis.positions[selected];
  $('#engine-lines').innerHTML = engineLines(evaluation, evaluation.terminal ? (evaluation.terminal === 'mate' ? t('checkmate') : t('draw')) : t('lines.depth', { depth: evaluation.depth, count: evaluation.lines.length }));
}
function resultText(): string {
  const h = analysis!.game.headers; const white = playerName(analysis!.game, 'w'); const black = playerName(analysis!.game, 'b');
  if (h.Result === '1-0') return esc(t('result.whiteWins', { name: white }));
  if (h.Result === '0-1') return esc(t('result.blackWins', { name: black }));
  if (h.Result === '1/2-1/2') return t('result.draw');
  return t('result.other');
}
function renderSummary() {
  if (!analysis) return;
  const { players } = analysis;
  const phases = gamePhases(analysis); const phaseRows = { w: phaseAccuracy(analysis, 'w', phases), b: phaseAccuracy(analysis, 'b', phases) };
  const mine = myColor(analysis.game.headers, myNames());
  const moments = keyMoments(analysis, mine);
  const practice = (mine ? [mine] : ['w', 'b'] as Color[]).reduce((n, c) => n + extractPuzzles(analysis!, c).length, 0);
  const head = `<div class="summary-row summary-head"><span></span><strong>${t('side.white')}</strong><span></span><strong>${t('side.black')}</strong></div>`;
  const score = (color: Color) => `<div class="score ${color === 'w' ? 'white' : 'black'}"><span class="score-name">${esc(playerName(analysis!.game, color))}</span><strong>${players[color].accuracy?.toFixed(1) ?? '—'}</strong><span>${t('accuracy')}</span></div>`;
  const phaseHtml = PHASES.map(p => `<div class="summary-row phase-row"><span class="category-label">${t(`phase.${p}`)}</span><strong>${phaseRows.w[p]?.toFixed(1) ?? '—'}</strong><span></span><strong>${phaseRows.b[p]?.toFixed(1) ?? '—'}</strong></div>`).join('');
  const momentsHtml = `<section class="key-moments"><h3>${mine ? t('summary.keyMomentsYou') : t('summary.keyMoments')}</h3>${moments.length ? moments.map(m => momentButton(m)).join('') : `<p class="field-note">${t('summary.noErrors')}</p>`}${practice ? `<button id="practice-game" class="secondary full">${t('summary.practice', { count: practice })}</button>` : ''}${mine ? '' : `<p class="field-note">${t('summary.notYou')}</p>`}</section>`;
  const gradesHtml = CATEGORIES.map(c => `<div class="summary-row" data-category="${c}"><span class="category-label">${CATEGORY[c].label}</span><strong>${players.w.counts[c]}</strong>${badge(c)}<strong>${players.b.counts[c]}</strong></div>`).join('');
  $('#summary').innerHTML = `<p class="headline">${resultText()}</p><div class="scores">${score('w')}${score('b')}</div><button id="start-review" class="primary full">${t('summary.start')}</button>${momentsHtml}
    <section class="summary-table"><h3>${t('summary.grades')}</h3>${head}${gradesHtml}</section><section class="summary-table"><h3>${t('progress.phases')}</h3>${head}${phaseHtml}</section>
    <button id="guess-game" class="secondary full">${t('summary.guess')}</button><section class="downloads"><h3>${t('summary.download')}</h3><div class="trainer-actions"><button id="export-pgn" class="secondary">${t('summary.exportPgn')}</button><button id="export-analysis" class="secondary">${t('summary.export')}</button></div></section>`;
  $('#summary').querySelectorAll<HTMLElement>('[data-ply]').forEach(button => button.onclick = () => navigate(Number(button.dataset.ply)));
  document.querySelector('#practice-game')?.addEventListener('click', () => void practiceGame());
  $('#guess-game').onclick = guessCurrent;
  $('#export-pgn').onclick = () => download('openchess-analysis.pgn', annotatedPgn(analysis!), 'application/x-chess-pgn');
  $('#start-review').onclick = () => navigate(1);
  $('#export-analysis').onclick = () => download('openchess-analysis.json', JSON.stringify(analysis, null, 2), 'application/json');
}
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a');
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function moveLabel(move: AnalyzedMove) {
  const before = analysis!.game.moves[move.ply - 1].before;
  return `${before.split(' ')[5]}${move.color === 'w' ? '.' : '…'} ${move.san}`;
}
function momentButton(move: AnalyzedMove) {
  return `<button class="moment" data-ply="${move.ply}" style="--grade:${CATEGORY[move.category].color}">${badge(move.category)}<span><strong>${esc(moveLabel(move))}</strong> · ${esc(playerName(analysis!.game, move.color))}</span><span class="moment-loss">${t('detail.loss', { loss: move.loss.toFixed(1) })}</span></button>`;
}
const clockCache = new WeakMap<Analysis, MoveTime[]>();
function timesFor(source: Analysis): MoveTime[] {
  let times = clockCache.get(source);
  if (!times) { times = moveTimes(readClocks(source.game.pgn, source.game.moves.length), parseTimeControl(source.game.headers.TimeControl)); clockCache.set(source, times); }
  return times;
}
function setReviewView(view: 'summary' | 'moves') {
  reviewView = view;
  $('#summary').hidden = !analysis || view !== 'summary';
  $('#review-content').hidden = !game || (!!analysis && view !== 'moves');
  for (const name of ['summary', 'moves'] as const) { const current = name === view; $(`#tab-${name}`).setAttribute('aria-selected', String(current)); $(`#tab-${name}`).tabIndex = current ? 0 : -1; }
}
for (const name of ['summary', 'moves'] as const) {
  $(`#tab-${name}`).onclick = () => setReviewView(name);
  $(`#tab-${name}`).onkeydown = event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); const next = event.key === 'Home' ? 'summary' : event.key === 'End' ? 'moves' : reviewView === 'summary' ? 'moves' : 'summary'; setReviewView(next); $(`#tab-${next}`).focus(); } };
}
function render() {
  refreshBoard(); playerStrip();
  document.body.classList.toggle('has-game', !!game);
  $('#review-empty').hidden = !!game; $('#review-tabs').hidden = !analysis;
  $('#review-panel').classList.toggle('analyzed', !!analysis);
  if (analysis) { $('#import-panel').hidden = true; $('#import-toggle').setAttribute('aria-expanded', 'false'); }
  $('#depth-badge').textContent = analysis ? t('badge.depth', { depth: analysis.depth }) : game ? t('badge.ready') : t('badge.ownPace');
  $('#game-title').textContent = game ? `${known(game.headers.Event) ?? t('game.imported')} · ${game.headers.Result ?? '*'}` : '';
  renderMoves(); renderDetail(); renderSummary(); setReviewView('summary'); $('#chart').innerHTML = renderChart(analysis, selected);
}
function navigate(ply: number) {
  if (!active) status();
  selected = Math.max(0, Math.min(game?.moves.length ?? 0, ply)); refreshBoard(); renderMoves(); renderDetail(); setReviewView('moves'); $('#chart').innerHTML = renderChart(analysis, selected);
  // Scrolls only the list: scrollIntoView would also move the panel (or the page on a phone) away from the chart.
  const list = $('#move-list'); const row = list.querySelector('.selected')?.getBoundingClientRect(); const box = list.getBoundingClientRect();
  if (row) list.scrollTop += Math.min(0, row.top - box.top) || Math.max(0, row.bottom - box.bottom);
}
$('#first').onclick = () => navigate(0); $('#prev').onclick = back; $('#next').onclick = () => navigate(selected + 1); $('#last').onclick = () => navigate(game?.moves.length ?? 0);
function back() { if (variation) undoVariation(); else navigate(selected - 1); }
$('#flip').onclick = () => { flipped = !flipped; board.flip(); playerStrip(); if (variation) renderVariation(); else refreshBoard(); };
$('#review-next').onclick = () => navigate(selected + 1);
$('#review-best').onclick = () => { if (variation) { if (liveEval?.bestMove) playVariation(liveEval.bestMove); return; } arrow = true; $('#arrow').classList.add('active'); $('#arrow').setAttribute('aria-pressed', 'true'); navigate(Math.max(0, selected - 1)); };
$('#import-toggle').onclick = () => { const show = !!trainingView || $('#import-panel').hidden; if (trainingView) exitTraining(); $('#import-panel').hidden = !show; $('#import-toggle').setAttribute('aria-expanded', String(!$('#import-panel').hidden)); };
$('#arrow').onclick = () => { arrow = !arrow; $('#arrow').classList.toggle('active', arrow); $('#arrow').setAttribute('aria-pressed', String(arrow)); if (variation) renderVariation(); else refreshBoard(); };
$('#reset-variation').onclick = refreshBoard;
document.addEventListener('keydown', event => {
  if (trainingView) return;
  if ((event.target as HTMLElement).closest('input, textarea, select, [role="tab"], [role="button"], dialog, [contenteditable="true"]') || event.altKey || event.ctrlKey || event.metaKey) return;
  const keys: Record<string, number> = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: game?.moves.length ?? 0 };
  if (event.key === 'ArrowLeft' && variation) { event.preventDefault(); undoVariation(); return; }
  if (event.key in keys) { event.preventDefault(); navigate(keys[event.key]); }
});
for (const id of ['move-list', 'chart']) {
  $("#" + id).addEventListener('click', event => { const target = (event.target as Element).closest<HTMLElement>('[data-ply]'); if (target) navigate(Number(target.dataset.ply)); });
  $("#" + id).addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { const target = (event.target as Element).closest<HTMLElement>('[data-ply]'); if (target) { event.preventDefault(); navigate(Number(target.dataset.ply)); } } });
}
$('#help-toggle').onclick = () => { $('#help').hidden = !$('#help').hidden; };
$<HTMLAnchorElement>('#bookmarklet').href = makeBookmarklet(location.href);
if (['chrome-extension:', 'moz-extension:', 'safari-web-extension:'].includes(location.protocol)) {
  document.querySelectorAll<HTMLAnchorElement>('#help .help-actions a').forEach(link => { link.hidden = true; });
}
$('#clear-cache').onclick = async () => { try { await clearCache(); status(t('status.cacheCleared')); } catch { showError(t('error.indexedDb')); } };
$('#example-opera').onclick = () => loadPgn(opera); $('#example-mate').onclick = () => loadPgn(scholars);

async function analyze() {
  if (active) return;
  live?.controller.abort();
  showError(); status();
  try {
    const pgn = $<HTMLTextAreaElement>('#pgn').value;
    if (!game || parseGame(pgn).pgn !== game.pgn) loadPgn(pgn);
    status(); const current = game!;
    const depth = Number($<HTMLSelectElement>('#depth').value);
    const controller = new AbortController(); active = controller; setBusy(true);
    $<HTMLProgressElement>('#progress').value = 0;
    $('#progress-text').textContent = t('progress.lookingCache');
    let key: string | undefined; let cached: Analysis | undefined; let cacheAvailable = true;
    try { key = await cacheKey(current.pgn, depth); cached = await readCache(key); } catch { cacheAvailable = false; }
    if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    if (cached) { analysis = cached; selected = 0; render(); const added = await recordTraining(cached); status(t('status.fromCache') + puzzlesNote(added)); return; }
    $('#progress-text').textContent = t('progress.loadingCore');
    const { analyzeGame } = await loadAnalyzer(controller.signal);
    if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    engine = await createAnalysisPool(controller.signal);
    if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    const result = await analyzeGame(current, engine, depth, controller.signal, progress => {
      $<HTMLProgressElement>('#progress').value = progress.done / progress.total * 100;
      $('#progress-text').textContent = `${Math.round(progress.done / progress.total * 100)}% · ${progress.stage}`;
    });
    if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    analysis = result; selected = 0;
    if (key) { try { await writeCache(key, result); } catch { cacheAvailable = false; } }
    render(); const added = await recordTraining(result);
    status(t('status.complete', { count: result.moves.length, depth }) + (cacheAvailable ? t('status.saved') : t('status.notSaved')) + puzzlesNote(added));
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') status(t('status.analysisCancelled'));
    else showError(error instanceof Error ? error.message : t('error.analysis'));
  } finally { engine?.dispose(); engine = undefined; setBusy(false); }
}
$('#analyze').onclick = analyze;
$('#cancel').onclick = () => { active?.abort(); engine?.dispose(); status(importing ? t('status.importCancelled') : t('status.cancelling')); };

async function importTask(work: (signal: AbortSignal) => Promise<void>) {
  if (active) return;
  active = new AbortController(); importing = true; setBusy(true); showError(); status();
  $<HTMLProgressElement>('#progress').removeAttribute('value'); $('#progress-text').textContent = t('progress.queryingArchives');
  try { await work(active.signal); }
  catch (error) { if (error instanceof Error && error.name === 'AbortError') status(t('status.importCancelled')); else showError(error instanceof Error ? error.message : t('error.import')); }
  finally { setBusy(false); }
}
function displayGames(games: PublicGame[]) {
  publicGames = games;
  $('#games').innerHTML = games.length ? `<p class="field-note">${t('games.count', { count: games.length })}</p>${games.length > 1 ? `<button id="analyze-all" class="secondary full">${t('games.analyzeAll', { count: games.length })}</button><p class="field-note">${t('games.analyzeAllNote')}</p>` : ''}${games.map((g, i) => `<button class="game-option" data-game="${i}"><span><strong>${esc(g.white.username)}</strong> vs <strong>${esc(g.black.username)}</strong></span><span>${new Date(g.end_time * 1000).toLocaleDateString(language())} · ${esc(g.time_class)} · ${esc(g.white.result)}</span></button>`).join('')}` : `<p class="field-note">${t('games.none')}</p>`;
}
$('#games').onclick = event => {
  if ((event.target as Element).closest('#analyze-all')) { void analyzeAll(); return; }
  const button = (event.target as Element).closest<HTMLElement>('[data-game]');
  if (button) { try { loadPgn(publicGames[Number(button.dataset.game)].pgn); } catch (error) { showError((error as Error).message); } }
};
$('#load-user').onclick = () => importTask(async signal => {
  const user = $<HTMLInputElement>('#username').value;
  rememberPlayer(user);
  let month = $<HTMLInputElement>('#month').value;
  if (!month) { const archives = await fetchArchives(user, signal); const latest = archives.at(-1); if (!latest) throw new Error(t('error.noPublicGames')); month = latest.split('/').slice(-2).join('-'); $<HTMLInputElement>('#month').value = month; }
  displayGames(await fetchMonth(user, month, signal)); status(t('status.chooseGame'));
});
$('#load-link').onclick = () => importTask(async signal => {
  const result = await fetchGameByLink($<HTMLInputElement>('#game-url').value, $<HTMLInputElement>('#link-user').value, $<HTMLInputElement>('#link-month').value || undefined, signal, message => { $('#progress-text').textContent = message; }); loadPgn(result.pgn);
});
async function initialImport() {
  try {
    const payload = readImport(location.hash);
    // chess.com shows the signed-in player at the bottom: keep that orientation and remember who they are.
    const hint = payload.orientation === 'black' ? 'b' : payload.orientation === 'white' ? 'w' : undefined;
    const learn = () => { if (hint && game) rememberPlayer(known(game.headers[hint === 'w' ? 'White' : 'Black'])); };
    if (payload.pgn) { loadPgn(payload.pgn, hint); learn(); await analyze(); }
    else if (payload.url) {
      setTab('link'); $<HTMLInputElement>('#game-url').value = payload.url; $<HTMLInputElement>('#link-user').value = payload.user ?? ''; $<HTMLInputElement>('#link-month').value = payload.month ?? '';
      if (payload.user) { await importTask(async signal => { const result = await fetchGameByLink(payload.url!, payload.user!, payload.month, signal, message => { $('#progress-text').textContent = message; }); loadPgn(result.pgn, hint); learn(); }); if (game) await analyze(); }
      else status(t('status.linkReceived'));
    }
  } catch (error) { showError((error as Error).message); }
  finally { if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
}
// ---- Training: puzzles from the user's own errors, spaced repetition and progress across games ----
let trainingView: TrainView | undefined; let orientationBeforeTraining: 'w' | 'b' = 'w'; let retryReturn: number | undefined;
function trainingStrip(puzzle: TrainingPuzzle) {
  for (const [location, color] of [['bottom', puzzle.color], ['top', puzzle.color === 'w' ? 'b' : 'w']] as const) {
    const own = color === puzzle.color;
    $(`#${location}-player`).textContent = puzzle.kind === 'theme' ? (own ? t('trainer.you') : 'Lichess') : color === 'w' ? puzzle.white : puzzle.black;
    $(`#${location}-rating`).textContent = puzzle.kind === 'theme' && !own ? `(${puzzle.rating})` : ''; $(`#${location}-accuracy`).textContent = '—';
    const avatar = $(`#${location}-player`).parentElement!.previousElementSibling!;
    avatar.textContent = color === 'w' ? '♔' : '♚'; avatar.className = `avatar ${color === 'w' ? 'white' : 'black'}-avatar`;
  }
}
/** Orientation and names for the training modes (no ratings or accuracy). */
function setStrip(bottom: Color, white: string, black: string) {
  setOrientation(bottom);
  for (const [location, color] of [['bottom', bottom], ['top', bottom === 'w' ? 'b' : 'w']] as const) {
    $(`#${location}-player`).textContent = color === 'w' ? white : black;
    $(`#${location}-rating`).textContent = ''; $(`#${location}-accuracy`).textContent = '—';
    const avatar = $(`#${location}-player`).parentElement!.previousElementSibling!;
    avatar.textContent = color === 'w' ? '♔' : '♚'; avatar.className = `avatar ${color === 'w' ? 'white' : 'black'}-avatar`;
  }
  setEvalBar(); $('#board-grade').hidden = true;
}
/** The shared explorer engine, started again if a timeout stopped the previous one. */
async function explorerEngine(): Promise<UciEngine> {
  const current = explorer;
  if (current && (await current.catch(() => undefined))?.stopped !== false && explorer === current) explorer = undefined;
  return explorer ??= createBrowserEngine().catch(error => { explorer = undefined; throw error; });
}
/** Training modes share the explorer engine one search at a time; live variations are stopped first. */
let explorerQueue: Promise<unknown> = Promise.resolve();
function withExplorer<T>(work: (engine: UciEngine) => Promise<T>): Promise<T> {
  const run = explorerQueue.catch(() => undefined).then(async () => {
    live?.controller.abort(); await live?.done.catch(() => undefined); live = undefined;
    return work(await explorerEngine());
  });
  explorerQueue = run; return run;
}
const trainer = new Trainer({
  board, view: $('#puzzle-view'),
  setup: puzzle => { setOrientation(puzzle.color); trainingStrip(puzzle); setEvalBar(); $('#board-grade').hidden = true; },
  openGame: puzzle => { retryReturn = undefined; exitTraining(false); void openStoredGame(puzzle.pgn, puzzle.depth, puzzle.ply); },
  exit: () => { if (retryReturn !== undefined) exitTraining(); else void showHub(); },
  reply: (fen, signal) => withExplorer(async engine => {
    // Never pass the signal down: aborting a search terminates the worker. A late reply is simply ignored.
    const legalMoves = new Chess(fen).moves().length; if (signal.aborted || !legalMoves) return undefined;
    return (await engine.evaluate({ initialFen: fen, moves: [], fen, legalMoves }, 12)).bestMove;
  }),
});
let playEngine: Promise<UciEngine> | undefined;
const player = new PlayController({
  board, view: $('#play-view'), setup: setStrip,
  engine: () => playEngine ??= createBrowserEngine().catch(error => { playEngine = undefined; throw error; }),
  analyze: (pgn, color) => { exitTraining(false); try { loadPgn(pgn, color); } catch (error) { showError((error as Error).message); return; } void analyze(); },
  me: () => myNames()[0] ?? t('play.you'),
  rating: () => startingRating,
  conversions: allConversions, saveConversion,
  openGame: (pgn, depth, ply) => { exitTraining(false); void openStoredGame(pgn, depth, ply); },
});
const repertoire = new RepertoireView({
  board, view: $('#openings-view'),
  setup: color => setStrip(color, color === 'w' ? t('play.you') : t('rep.opponent'), color === 'b' ? t('play.you') : t('rep.opponent')),
  book: async () => (await import('./classification/openings')).openingFor,
  records: allRecords, cards: allCards, save: saveCards, remove: deleteCard, library: allLibrary,
  username: () => rememberedPlayer() ?? myNames()[0],
  importChessCom: async (user, months, progress) => {
    const games = await fetchChessComGames(user, months, undefined, progress);
    await saveLibrary(games); if (!rememberedPlayer()) rememberPlayer(user);
    return games.length;
  },
  evaluate: fen => withExplorer(engine => { const legalMoves = new Chess(fen).moves().length; return legalMoves ? engine.evaluate({ initialFen: fen, moves: [], fen, legalMoves }, 16) : Promise.resolve(undefined); }),
  play: (fen, label) => { if (enterTraining('play', false)) player.open(fen, label); },
  error: message => showError(message),
});
const guesser = new GuessController({
  board, view: $('#guess-view'), setup: setStrip,
  evaluate: (position, depth, move) => withExplorer(async engine => (await engine.evaluate(position, depth, undefined, move)).lines[0]),
  openReview: () => { exitTraining(); navigate(0); },
  exit: () => showGuessMenu(),
});
function activeMode() { return [trainer, player, repertoire, guesser].find(mode => mode.active); }
function stopModes(except?: TrainView) {
  if (except !== 'puzzles') trainer.stop();
  if (except !== 'play') player.stop();
  if (except !== 'openings') repertoire.stop();
  if (except !== 'guess') guesser.stop();
}
function puzzlesNote(added?: number) { return added ? t('status.puzzlesAdded', { count: added }) : ''; }
/** Saves the game summary and the user's errors as puzzles, when one of the user's names plays in it. */
async function recordTraining(result: Analysis): Promise<number | undefined> {
  const color = myColor(result.game.headers, myNames());
  if (!color) return undefined;
  // Games against Stockfish feed puzzles but not the progress statistics.
  try {
    if (result.game.headers.Event !== PLAY_EVENT) {
      await saveRecord(buildRecord(result, color));
      const drill = extractConversion(result, color); if (drill) await addConversion(drill);
    }
    return await addPuzzles(extractPuzzles(result, color));
  }
  catch { return undefined; }
}
/** Opens a training section; false while an analysis runs (the caller must not start a mode then). */
function enterTraining(view: TrainView, showMenu = true): boolean {
  if (active) { status(t('status.wait')); return false; }
  if (!trainingView) {
    orientationBeforeTraining = flipped ? 'b' : 'w';
    live?.controller.abort(); variation = undefined; variationMoves = []; $('#variation').hidden = true;
  }
  trainingView = view; document.body.classList.add('training'); $('#training').hidden = false; setMode(true);
  $('.panel-title h2').textContent = t('train.region');
  showError(); status();
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-train]')) { const current = button.dataset.train === view; button.setAttribute('aria-selected', String(current)); button.tabIndex = current ? 0 : -1; }
  for (const name of TRAIN_VIEWS) $(`#${viewId(name)}`).hidden = name !== view;
  stopModes(view);
  if (view === 'progress') { restoreReviewBoard(); void showProgress(); }
  else if (!showMenu) return true;
  else if (view === 'puzzles') void showHub();
  else if (view === 'openings') void repertoire.open();
  else if (view === 'play') player.open();
  else void showGuessMenu();
  return true;
}
function restoreReviewBoard() { setOrientation(orientationBeforeTraining); playerStrip(); refreshBoard(); }
function exitTraining(restore = true) {
  if (!trainingView) return;
  stopModes(); trainingView = undefined;
  void playEngine?.then(engine => engine.dispose(), () => undefined); playEngine = undefined;
  document.body.classList.remove('training'); $('#training').hidden = true; setMode(false);
  $('.panel-title h2').textContent = t('review.title');
  setOrientation(orientationBeforeTraining); playerStrip();
  const ply = retryReturn; retryReturn = undefined;
  if (!restore) return;
  if (ply !== undefined && game) navigate(ply); else refreshBoard();
}

// Puzzle rating (Elo-style) and recently seen themed puzzles, stored in this browser.
const RATING_KEY = 'openchess-puzzle-rating'; const SEEN_KEY = 'openchess-seen-puzzles';
function readJson<T>(key: string, fallback: T): T { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } }
function writeJson(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be blocked */ } }
let startingRating = 1200;
function puzzleRating(): { rating: number; played: number } { return readJson(RATING_KEY, { rating: startingRating, played: 0 }); }
function ratePuzzle(puzzle: TrainingPuzzle, solved: boolean) {
  if (puzzle.kind !== 'theme') return;
  const current = puzzleRating();
  writeJson(RATING_KEY, { rating: updateRating(current.rating, puzzle.rating, solved, current.played), played: current.played + 1 });
  const seen = readJson<string[]>(SEEN_KEY, []);
  writeJson(SEEN_KEY, [...seen.filter(id => id !== puzzle.id), puzzle.id].slice(-800));
}
/** Spaced repetition: every puzzle of the user's own games, and every themed puzzle they failed. */
const reviewResult = (stored: Set<string>) => async (puzzle: TrainingPuzzle, solved: boolean) => {
  ratePuzzle(puzzle, solved);
  if (puzzle.kind === 'theme' && solved && !stored.has(puzzle.id)) return undefined;
  const next = schedule(puzzle, solved); await savePuzzle(next); stored.add(next.id); return next;
};
let themeRows: Promise<PuzzleRow[]> | undefined;
function loadThemeRows() { return themeRows ??= import('./data/puzzles.json').then(module => module.default as unknown as PuzzleRow[]).catch(error => { themeRows = undefined; throw error; }); }

/** Exercise menu: own due puzzles, themes recommended from the user's errors, and every theme. */
async function showHub() {
  trainer.stop(); restoreReviewBoard();
  let puzzles: TrainingPuzzle[] = []; let records: GameRecord[] = [];
  try { [puzzles, records] = await Promise.all([allPuzzles(), allRecords()]); } catch { showError(t('error.indexedDb')); }
  if (trainingView !== 'puzzles') return;
  const elos = records.map(r => r.myElo).filter((e): e is number => !!e);
  startingRating = elos.length ? Math.round(elos.slice(-10).reduce((a, b) => a + b, 0) / Math.min(10, elos.length)) : 1200;
  const stats = progressStats(records); const counts = puzzleStats(puzzles);
  const failed = new Map<Theme, number>();
  for (const p of puzzles) if (p.kind === 'theme' && p.box === 0 && p.attempts) for (const theme of p.themes) if ((THEMES as string[]).includes(theme)) failed.set(theme as Theme, (failed.get(theme as Theme) ?? 0) + 1);
  const recommended = [...[...failed].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([theme, count]) => ({ theme, reason: 'why.failedTheme' as const, count })), ...recommendedThemes(stats)]
    .filter((item, i, list) => list.findIndex(other => other.theme === item.theme) === i).slice(0, 6);
  const { rating, played } = puzzleRating();
  const view = $('#puzzle-view');
  view.innerHTML = renderHub({ ...counts, rating, played, recommended, failedThemes: puzzles.filter(p => p.kind === 'theme').length });
  view.querySelector('#hub-due')?.addEventListener('click', () => {
    const { queue, due } = trainingQueue(puzzles);
    trainer.start(queue.slice(0, 15), { exitLabel: 'trainer.backHub', showSchedule: true, intro: due ? t('trainer.dueIntro', { due }) : t('trainer.extraIntro'), onResult: reviewResult(new Set(puzzles.map(p => p.id))), rating: () => puzzleRating().rating });
  });
  view.querySelectorAll<HTMLElement>('[data-theme]').forEach(button => button.onclick = () => void startTheme(button.dataset.theme as Theme, new Set(puzzles.map(p => p.id))));
}
async function startTheme(theme: Theme, stored: Set<string>) {
  let rows: PuzzleRow[];
  try { rows = await loadThemeRows(); } catch { showError(t('error.puzzles')); return; }
  if (trainingView !== 'puzzles') return;
  const queue = pickThemed(rows, theme, puzzleRating().rating, 10, new Set(readJson<string[]>(SEEN_KEY, []))).map(row => themePuzzle(row));
  trainer.start(queue, { exitLabel: 'trainer.backHub', intro: t(`theme.${theme}`), onResult: reviewResult(stored), rating: () => puzzleRating().rating });
}
/** "Retry" on one reviewed move: a single puzzle, then back to the same move. */
function startRetry(ply: number) {
  if (!analysis) return;
  const move = analysis.moves[ply - 1];
  const puzzle = extractPuzzles(analysis, move.color).find(p => p.ply === ply);
  if (!puzzle) return;
  if (!enterTraining('puzzles', false)) return;
  retryReturn = ply;
  trainer.start([puzzle], { exitLabel: 'trainer.backGame' });
}
/** All of this game's errors (the user's, or both sides' if unknown) in game order. */
async function practiceGame() {
  if (!analysis) return;
  const mine = myColor(analysis.game.headers, myNames());
  const extracted = (mine ? [mine] : ['w', 'b'] as Color[]).flatMap(c => extractPuzzles(analysis!, c)).sort((a, b) => a.ply - b.ply);
  let stored = new Map<string, TrainingPuzzle>();
  if (mine) { try { stored = new Map((await allPuzzles()).map(p => [p.id, p])); } catch { /* still playable without storage */ } }
  const ply = selected;
  if (!enterTraining('puzzles', false)) return;
  retryReturn = ply;
  trainer.start(extracted.map(p => stored.get(p.id) ?? p), { exitLabel: 'trainer.backGame', showSchedule: !!mine, onResult: mine ? reviewResult(new Set(stored.keys())) : undefined });
}
async function openStoredGame(pgn: string, depth: number, ply = 0) {
  try { loadPgn(pgn); } catch (error) { showError((error as Error).message); return; }
  if ([8, 12, 16, 20, 24].includes(depth)) $<HTMLSelectElement>('#depth').value = String(depth);
  try {
    const cached = await readCache(await cacheKey(game!.pgn, depth));
    if (cached) { analysis = cached; selected = 0; render(); if (ply) navigate(ply); return; }
  } catch { /* IndexedDB unavailable */ }
  $('#import-panel').hidden = false; $('#import-toggle').setAttribute('aria-expanded', 'true');
  if (ply) navigate(ply);
  status(t('status.notCached'));
}
const PROGRESS_CLASS_KEY = 'openchess-progress-class';
async function showProgress() {
  let records: GameRecord[] = []; let puzzles: TrainingPuzzle[] = [];
  try { [records, puzzles] = await Promise.all([allRecords(), allPuzzles()]); } catch { showError(t('error.indexedDb')); }
  if (trainingView !== 'progress') return;
  const classes = TIME_CLASSES.map(name => ({ name, games: records.filter(r => r.timeClass === name).length })).filter(c => c.games);
  const saved = readJson<TimeClass | ''>(PROGRESS_CLASS_KEY, ''); const timeClass = classes.length > 1 && classes.some(c => c.name === saved) ? saved : '';
  if (timeClass) records = records.filter(r => r.timeClass === timeClass);
  const stats = progressStats(records); const counts = puzzleStats(puzzles);
  const view = $('#progress-view');
  view.innerHTML = renderProgress({ stats, records, puzzles: counts, advice: recommendations(stats, counts.due), names: myNames().join(', '), classes, timeClass });
  view.querySelectorAll<HTMLElement>('[data-time-class]').forEach(button => button.onclick = () => { writeJson(PROGRESS_CLASS_KEY, button.dataset.timeClass); void showProgress(); });
  view.querySelector('#backup-export')?.addEventListener('click', async () => {
    try { download(`openchess-training-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...await exportTraining(), rating: readJson(RATING_KEY, null) }), 'application/json'); } catch { showError(t('error.indexedDb')); }
  });
  view.querySelector<HTMLInputElement>('#backup-import')?.addEventListener('change', async event => {
    const file = (event.target as HTMLInputElement).files?.[0]; if (!file) return;
    let data: unknown; try { data = JSON.parse(await file.text()); } catch { /* reported below */ }
    const stores = readBackup(data);
    if (!stores) { showError(t('backup.invalid')); return; }
    try {
      const count = await importTraining(stores);
      const rating = (data as { rating?: { rating?: unknown; played?: unknown } }).rating;
      if (typeof rating?.rating === 'number' && typeof rating.played === 'number' && rating.played > puzzleRating().played) writeJson(RATING_KEY, { rating: rating.rating, played: rating.played });
      showError(); await showProgress(); status(t('backup.imported', { count }));
    } catch { showError(t('error.indexedDb')); }
  });
  view.querySelector('#progress-train')?.addEventListener('click', () => enterTraining('puzzles'));
  view.querySelector<HTMLFormElement>('#names-form')!.onsubmit = event => { event.preventDefault(); saveNames($<HTMLInputElement>('#my-names').value); status(t('status.namesSaved')); void showProgress(); };
  view.querySelector('#reset-training')?.addEventListener('click', async () => {
    if (!confirm(t('progress.resetConfirm'))) return;
    try { await clearTraining(); status(t('status.trainingReset')); } catch { showError(t('error.indexedDb')); }
    void showProgress();
  });
  const byId = new Map(records.map(r => [r.id, r]));
  view.querySelectorAll<HTMLElement>('[data-record]').forEach(button => button.onclick = () => {
    const record = byId.get(button.dataset.record!); if (!record) return;
    exitTraining(false); void openStoredGame(record.pgn, record.depth);
  });
}
/** "Guess the move": the loaded game, or one of the user's analysed games still in the cache. */
async function showGuessMenu() {
  guesser.stop(); restoreReviewBoard();
  const view = $('#guess-view');
  const current = analysis ? `<div class="guess-current"><p><strong>${esc(t('guess.thisGame', { white: playerName(analysis.game, 'w'), black: playerName(analysis.game, 'b') }))}</strong></p><div class="trainer-actions"><button class="secondary" data-guess-color="w">♔ ${t('guess.asWhite')}</button><button class="secondary" data-guess-color="b">♚ ${t('guess.asBlack')}</button></div></div>` : '';
  view.innerHTML = `${coach(`<p><strong>${t('guess.title')}</strong></p><p class="idea">${t('guess.intro')}</p>`)}${current}<h3>${t('guess.yourGames')}</h3><div id="guess-records" class="rep-list"><p class="idea">${t('rep.loading')}</p></div><p class="field-note">${t('guess.masterTip')}</p>`;
  view.querySelectorAll<HTMLElement>('[data-guess-color]').forEach(button => button.onclick = () => { if (analysis) guesser.start(analysis, button.dataset.guessColor as Color); });
  let records: GameRecord[] = [];
  try { records = sortRecords(await allRecords()).slice(0, 10); } catch { /* storage blocked */ }
  if (trainingView !== 'guess' || guesser.active) return;
  const list = $('#guess-records');
  list.innerHTML = records.length ? records.map((r, i) => `<button class="rep-item" data-guess-record="${i}"><strong>${esc(r.color === 'w' ? `${r.me} vs ${r.opponent}` : `${r.opponent} vs ${r.me}`)}</strong><span>${esc(r.date)}${r.opening ? ` · ${esc(r.opening)}` : ''}</span></button>`).join('') : `<p class="idea">${t('guess.noGames')}</p>`;
  list.querySelectorAll<HTMLElement>('[data-guess-record]').forEach(button => button.onclick = () => void guessRecord(records[Number(button.dataset.guessRecord)]));
}
async function guessRecord(record: GameRecord) {
  let cached: Analysis | undefined;
  try { cached = await readCache(await cacheKey(record.pgn, record.depth)); } catch { /* IndexedDB unavailable */ }
  if (!cached) { exitTraining(false); void openStoredGame(record.pgn, record.depth); return; }
  try { loadPgn(cached.game.pgn, record.color); } catch (error) { showError((error as Error).message); return; }
  analysis = cached; selected = 0; render();
  if (enterTraining('guess', false)) guesser.start(cached, record.color);
}
function guessCurrent() {
  if (!analysis) return;
  const color = myColor(analysis.game.headers, myNames()) ?? (flipped ? 'b' : 'w');
  if (enterTraining('guess', false)) guesser.start(analysis, color);
}
/** Plays the selected review position against Stockfish. */
function playFromHere() {
  if (!game) return;
  const position = game.positions[selected]; const label = $('#position-label').textContent ?? '';
  if (enterTraining('play', false)) player.open(position.fen, label);
}
function setMode(training: boolean) { $('#train-toggle').setAttribute('aria-pressed', String(training)); $('#mode-analyze').setAttribute('aria-pressed', String(!training)); }
$('#mode-analyze').onclick = () => exitTraining();
$('#train-toggle').onclick = () => { if (trainingView) exitTraining(); else enterTraining('puzzles'); };
document.querySelectorAll<HTMLButtonElement>('[data-train]').forEach(button => {
  button.onclick = () => enterTraining(button.dataset.train as TrainView);
  button.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); const step = event.key === 'ArrowRight' ? 1 : TRAIN_VIEWS.length - 1;
    const next = TRAIN_VIEWS[(TRAIN_VIEWS.indexOf(trainingView ?? 'puzzles') + step) % TRAIN_VIEWS.length]; enterTraining(next); $(`#tab-${next}`).focus();
  };
});
/**
 * Analyses every listed game in turn and feeds progress and puzzles. Games already in the user's progress at this
 * depth (or deeper) and with the current rules are skipped, so a long month can be stopped and resumed.
 */
async function analyzeAll() {
  if (active) return;
  const games = [...publicGames]; const depth = Number($<HTMLSelectElement>('#depth').value);
  live?.controller.abort();
  const controller = new AbortController(); active = controller; setBusy(true); showError(); status();
  let analyzed = 0; let cached = 0; let added = 0; let failed = 0; let finished = false;
  const known = new Set<string>();
  try { for (const r of await allRecords()) if (r.rules === CONFIG.version && r.depth >= depth) known.add(r.id); } catch { /* IndexedDB unavailable */ }
  try {
    for (const [i, item] of games.entries()) {
      if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
      let parsed: Game;
      try { parsed = parseGame(item.pgn); } catch { continue; }
      const prefix = t('progress.batch', { n: i + 1, total: games.length, white: item.white.username, black: item.black.username });
      $<HTMLProgressElement>('#progress').value = i / games.length * 100; $('#progress-text').textContent = prefix;
      if (known.has(recordId(parsed.pgn))) { cached++; continue; }
      let key: string | undefined; let result: Analysis | undefined;
      try { key = await cacheKey(parsed.pgn, depth); result = await readCache(key); } catch { key = undefined; }
      if (result) cached++;
      else {
        const { analyzeGame } = await loadAnalyzer(controller.signal);
        engine ??= await createAnalysisPool(controller.signal);
        try {
          result = await analyzeGame(parsed, engine, depth, controller.signal, progress => {
            $<HTMLProgressElement>('#progress').value = (i + progress.done / progress.total) / games.length * 100;
            $('#progress-text').textContent = `${prefix} · ${Math.round(progress.done / progress.total * 100)}%`;
          });
        } catch (error) {
          if (controller.signal.aborted) throw error;
          // Stockfish rarely gets stuck on a position and is stopped: leave that game out and go on with new engines.
          engine.dispose(); engine = undefined; failed++; continue;
        }
        if (key) { try { await writeCache(key, result); } catch { /* memory only */ } }
        analyzed++;
        if (engine.stopped) { engine.dispose(); engine = undefined; }
      }
      added += await recordTraining(result) ?? 0;
    }
    finished = true;
    status(t('status.batchDone', { count: analyzed + cached, cached, puzzles: added }) + (failed ? t('status.batchFailed', { count: failed }) : ''));
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') status(t('status.batchCancelled', { count: analyzed + cached }));
    else showError(error instanceof Error ? error.message : t('error.analysis'));
  } finally { engine?.dispose(); engine = undefined; setBusy(false); }
  if (finished || analyzed + cached) { const message = $('#status').textContent ?? ''; enterTraining('progress'); status(message); }
}
const RESTORE_KEY = 'openchess-restore';
interface RestoreState { pgn: string; depth: number; selected: number; loaded: boolean; analyzed: boolean; flipped?: boolean }
document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach(button => button.onclick = () => {
  const next = button.dataset.lang as Lang;
  if (next === language()) return;
  // The page is rebuilt in the new language; keep the current game and position across the reload.
  const state: RestoreState = { pgn: $<HTMLTextAreaElement>('#pgn').value, depth: analysis?.depth ?? Number($<HTMLSelectElement>('#depth').value), selected, loaded: !!game, analyzed: !!analysis, flipped };
  try { sessionStorage.setItem(RESTORE_KEY, JSON.stringify(state)); } catch { /* storage may be blocked */ }
  saveLanguage(next); location.reload();
});
async function restoreAfterLanguageChange() {
  let state: RestoreState | undefined;
  try { const raw = sessionStorage.getItem(RESTORE_KEY); sessionStorage.removeItem(RESTORE_KEY); state = raw ? JSON.parse(raw) as RestoreState : undefined; } catch { return; }
  if (!state || typeof state.pgn !== 'string') return;
  $<HTMLTextAreaElement>('#pgn').value = state.pgn;
  if ([8, 12, 16, 20, 24].includes(state.depth)) $<HTMLSelectElement>('#depth').value = String(state.depth);
  if (!state.loaded) return;
  try { loadPgn(state.pgn, state.flipped === undefined ? undefined : state.flipped ? 'b' : 'w'); } catch { return; }
  if (!state.analyzed) return;
  try {
    const cached = await readCache(await cacheKey(game!.pgn, state.depth));
    if (!cached || active) return;
    analysis = cached; selected = 0; render();
    if (state.selected > 0) navigate(state.selected);
    status(t('status.fromCache'));
  } catch { /* IndexedDB unavailable: the game stays loaded and can be analyzed again */ }
}
$<HTMLInputElement>('#username').value = rememberedPlayer() ?? '';
render(); void (location.hash ? initialImport() : restoreAfterLanguageChange());
window.addEventListener('hashchange', () => { if (!active && location.hash) void initialImport(); });
