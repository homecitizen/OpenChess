import { Chess, type PieceSymbol } from 'chess.js';
import { numberedLine, parseGame, sanLine, uci, type Game } from './chess/game';
import type { Analysis } from './analysis/analyze';
import { cacheKey, readCache, writeCache, clearCache } from './analysis/cache';
import { loadAnalyzer } from './analysis/load';
import { createBrowserEngine } from './engine/browser';
import type { Engine, Evaluation, Score } from './engine/types';
import type { UciEngine } from './engine/uci';
import { CATEGORY, CATEGORIES, type Category } from './classification/config';
import { winPercent } from './classification/accuracy';
import { fetchArchives, fetchGameByLink, fetchMonth, type PublicGame } from './chesscom/api';
import { makeBookmarklet, readImport } from './chesscom/share';
import { ReviewBoard } from './ui/board';
import { renderChart } from './ui/chart';
import { $, escapeHtml as esc } from './ui/dom';
import { gradeIcon } from './ui/icons';
import opera from '../examples/opera.pgn?raw';
import scholars from '../examples/scholars-mate.pgn?raw';
import { explainMove } from './explanations/explain';
import { LANGS, language, saveLanguage, t, type Lang } from './i18n';
import './ui/style.css';

document.documentElement.lang = language();
document.title = t('meta.title');
document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'));
$('#app').innerHTML = `
<header class="topbar"><a class="brand" href="./" aria-label="${t('brand.home')}"><span class="brand-mark">♞</span>open<span>chess</span></a><div class="header-actions"><span class="top-note"><span class="live-dot"></span>${t('top.note')}</span><div class="lang-switch" role="group" aria-label="${t('header.language')}">${LANGS.map(l => `<button data-lang="${l}" aria-pressed="${l === language()}" lang="${l}">${l.toUpperCase()}</button>`).join('')}</div><button id="import-toggle" class="quiet" aria-expanded="true">${t('header.import')}</button><button id="help-toggle" class="quiet">${t('header.help')}</button></div></header>
<main class="workspace">
  <section class="board-column" aria-label="${t('board.region')}">
    <div class="player-strip top-player"><div class="avatar black-avatar">♚</div><div class="player-name"><strong id="top-player">${t('side.black')}</strong><span id="top-rating">${t('side.black')}</span></div><span id="top-accuracy" class="player-accuracy" title="${t('accuracy')}">—</span></div>
    <div class="board-row"><div class="evaluation" aria-label="${t('board.evalBar')}"><div id="eval-white"></div><span id="eval-label">0.0</span></div><div class="board-shell"><div id="board" class="board" aria-label="${t('board.interactive')}"></div><div id="board-grade" hidden></div></div></div>
    <div class="player-strip bottom-player"><div class="avatar white-avatar">♔</div><div class="player-name"><strong id="bottom-player">${t('side.white')}</strong><span id="bottom-rating">${t('side.white')}</span></div><span id="bottom-accuracy" class="player-accuracy" title="${t('accuracy')}">—</span></div>
  </section>
  <aside id="review-panel" class="review-panel" aria-label="${t('review.region')}">
    <div class="panel-header"><span class="panel-title">${gradeIcon('best')}<h2>${t('review.title')}</h2></span><span id="depth-badge" class="tag">${t('badge.ownPace')}</span></div>
    <div class="panel-body">
      <section id="help" class="help-panel" hidden><h3>${t('help.title')}</h3><p>${t('help.p1')}</p><p>${t('help.p2')}</p><p>${t('help.p3')}</p><div class="help-actions"><a href="./extension/chrome.zip" download>${t('help.chrome')}</a><a href="./extension/firefox.zip" download>${t('help.firefox')}</a><a id="bookmarklet" href="#">${t('help.bookmarklet')}</a><button id="clear-cache" class="quiet">${t('help.clearCache')}</button></div><p class="field-note">${t('help.disclaimer')}</p></section>
      <section id="import-panel" class="import-panel">
        <div class="tabs" role="tablist" aria-label="${t('import.source')}"><button role="tab" id="tab-pgn" aria-selected="true" aria-controls="input-pgn" data-tab="pgn">${t('import.tabPgn')}</button><button role="tab" id="tab-link" aria-selected="false" aria-controls="input-link" data-tab="link">${t('import.tabLink')}</button><button role="tab" id="tab-user" aria-selected="false" aria-controls="input-user" data-tab="user">${t('import.tabUser')}</button></div>
        <div id="input-pgn" class="input-view" role="tabpanel" aria-labelledby="tab-pgn"><label for="pgn" class="sr-only">${t('import.pgnLabel')}</label><textarea id="pgn" spellcheck="false" placeholder='[White "${t('import.pgnPlaceholderWhite')}"]&#10;[Black "${t('import.pgnPlaceholderBlack')}"]&#10;&#10;1. e4 e5 2. Nf3 Nc6 3. Bb5…'></textarea><div class="example-row"><span>${t('import.examples')}</span><button id="example-opera" class="text-link">${t('import.exampleOpera')}</button><button id="example-mate" class="text-link">${t('import.exampleMate')}</button></div></div>
        <div id="input-link" class="input-view" role="tabpanel" aria-labelledby="tab-link" hidden><label for="game-url">${t('import.linkLabel')}</label><input id="game-url" type="url" placeholder="https://www.chess.com/game/live/…"/><label for="link-user">${t('import.linkUser')}</label><input id="link-user" autocomplete="off" placeholder="${t('import.linkUserPlaceholder')}"/><label for="link-month">${t('import.linkMonth')}</label><input id="link-month" type="month"/><p class="field-note">${t('import.linkNote')}</p><button id="load-link" class="secondary full">${t('import.loadLink')}</button></div>
        <div id="input-user" class="input-view" role="tabpanel" aria-labelledby="tab-user" hidden><div class="field-grid"><div><label for="username">${t('import.username')}</label><input id="username" autocomplete="off" placeholder="${t('import.usernamePlaceholder')}"/></div><div><label for="month">${t('import.month')}</label><input id="month" type="month"/></div></div><button id="load-user" class="secondary full">${t('import.searchGames')}</button><div id="games" class="game-picker"></div></div>
        <div class="depth-row"><label for="depth">${t('import.depth')}</label><select id="depth" aria-label="${t('import.depthAria')}">${([8, 12, 16, 20, 24] as const).map(d => `<option value="${d}"${d === 16 ? ' selected' : ''}>${t(`depth.${d}`)}</option>`).join('')}</select></div>
        <button id="analyze" class="primary full big" aria-label="${t('import.analyze')}">${t('import.analyze')}</button>
      </section>
      <div id="status" class="status" role="status" aria-live="polite" hidden></div><div id="error" class="error" role="alert" hidden></div>
      <section id="progress-panel" class="progress-panel" hidden><div class="section-label"><strong>${t('progress.searching')}</strong><button id="cancel" class="quiet">${t('progress.cancel')}</button></div><progress id="progress" max="100" value="0"></progress><p id="progress-text">${t('progress.preparing')}</p></section>
      <div id="review-empty" class="review-empty"><div class="coach"><div class="coach-avatar">♞</div><div class="bubble">${t('empty.coach')}</div></div><div class="category-preview">${(['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder'] as const).map(c => badge(c)).join('')}</div></div>
      <div id="review-tabs" class="tabs review-tabs" role="tablist" aria-label="${t('review.view')}" hidden><button id="tab-summary" role="tab" aria-selected="true" aria-controls="summary">${t('review.summary')}</button><button id="tab-moves" role="tab" aria-selected="false" aria-controls="review-content">${t('review.moves')}</button></div>
      <section class="chart-panel"><div id="chart">${renderChart(undefined, 0)}</div><span id="chart-info" class="sr-only">${t('chart.whiteAdvantage')}</span></section>
      <section id="summary" class="summary-panel" role="tabpanel" aria-labelledby="tab-summary" hidden></section>
      <div id="variation" class="variation" hidden><span class="variation-tag">${t('variation.tag')}</span><span id="variation-line"></span><button id="reset-variation" class="quiet">${t('variation.back')}</button></div>
      <div id="review-content" role="tabpanel" aria-labelledby="tab-moves" hidden><div id="game-title" class="game-title"></div><div id="move-detail" class="move-detail"></div><div class="review-actions"><button id="review-best" class="secondary">${t('review.best')}</button><button id="review-next" class="primary">${t('review.next')}</button></div><details class="engine-disclosure" open><summary>${t('review.engineLines')}</summary><div id="engine-lines" class="engine-lines"></div></details><div id="move-list" class="move-list" aria-label="${t('review.moveList')}"></div></div>
    </div>
    <div class="navigation"><button id="flip" class="icon-button" title="${t('nav.flip')}" aria-label="${t('nav.flip')}">⇅</button><button id="first" class="icon-button" title="${t('nav.firstTitle')}" aria-label="${t('nav.first')}">⏮</button><button id="prev" class="icon-button" title="${t('nav.prevTitle')}" aria-label="${t('nav.prev')}">◀</button><span id="position-label">${t('nav.initial')}</span><button id="next" class="icon-button" title="${t('nav.nextTitle')}" aria-label="${t('nav.next')}">▶</button><button id="last" class="icon-button" title="${t('nav.lastTitle')}" aria-label="${t('nav.last')}">⏭</button><button id="arrow" class="icon-button active" aria-pressed="true" title="${t('nav.arrow')}" aria-label="${t('nav.arrow')}">↗</button></div>
  </aside>
</main>
<dialog id="promotion-dialog"><h2>${t('promotion.title')}</h2><div class="promotion-options">${(['q', 'r', 'b', 'n'] as const).map((p, i) => `<button data-piece="${p}" aria-label="${t(`promotion.${p}`)}">${['♕', '♖', '♗', '♘'][i]}</button>`).join('')}</div><button id="promotion-cancel" class="quiet">${t('progress.cancel')}</button></dialog>`;

let game: Game | undefined; let analysis: Analysis | undefined; let selected = 0;
let tab = 'pgn'; let arrow = true; let flipped = false; let variation: Chess | undefined;
let active: AbortController | undefined; let engine: Engine | undefined; let importing = false;
let publicGames: PublicGame[] = [];
let reviewView: 'summary' | 'moves' = 'summary';
const LIVE_DEPTH = 22;
let variationMoves: string[] = []; let liveEval: Evaluation | undefined; let liveStatus = '';
let explorer: Promise<UciEngine> | undefined; let live: { controller: AbortController; done: Promise<void> } | undefined;

const board = new ReviewBoard($('#board'), token => {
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
function setOrientation(bottom: 'w' | 'b') {
  if (flipped === (bottom === 'b')) return;
  flipped = bottom === 'b'; board.flip();
}
/** Bottom side: an explicit hint (the chess.com board orientation), else the remembered player, else White. */
function bottomColor(source: Game, hint?: 'w' | 'b'): 'w' | 'b' {
  if (hint) return hint;
  const me = rememberedPlayer()?.toLowerCase();
  if (me && known(source.headers.Black)?.toLowerCase() === me) return 'b';
  return 'w';
}
function loadPgn(pgn: string, bottom?: 'w' | 'b') {
  const parsed = parseGame(pgn);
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
    if (controller.signal.aborted) return;
    if (chess.isGameOver()) {
      const mate = chess.isCheckmate();
      liveEval = { fen: position.fen, depth: 0, terminal: mate ? 'mate' : 'draw', lines: [{ rank: 1, depth: 0, score: mate ? { type: 'mate', value: chess.turn() === 'w' ? -1 : 1 } : { type: 'cp', value: 0 }, moves: [] }] };
      liveStatus = ''; update(); return;
    }
    if (active) { liveStatus = t('live.waitForGame'); update(); return; }
    if (!explorer) { liveStatus = t('live.loading'); update(); }
    explorer ??= createBrowserEngine().catch(error => { explorer = undefined; throw error; });
    const engine = await explorer;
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
function coach(content: string) { return `<div class="coach"><div class="coach-avatar" aria-hidden="true">♞</div><div class="bubble">${content}</div></div>`; }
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
    const c = CATEGORY[move.category]; const after = analysis.positions[selected];
    const bestLine = analysis.positions[selected - 1].lines[0];
    // Re-derived on render so the text follows the current language, including cached analyses.
    const explanation = explainMove(analysis.game.moves[selected - 1].before, move.uci, bestLine, { grade: move, played: move.playedLine });
    const showBest = !['best', 'brilliant', 'great', 'book'].includes(move.category) && bestLine.moves.length > 0;
    $('#move-detail').innerHTML = coach(`<div class="detail-heading">${badge(move.category)}<strong>${esc(game!.moves[selected - 1].san)} <span style="color:${c.color}">${phrase(move.category)}</span></strong>${evalPill(after.lines[0].score, after.terminal)}</div><p>${esc(explanation.text)}</p><p class="idea">${esc(explanation.idea)}</p>`)
      + (showBest ? `<div class="best-choice">${badge('best')}<div><strong>${esc(t('detail.wasBest', { move: sanLine(analysis.game.moves[selected - 1].before, [bestLine.moves[0]], 1) }))}</strong><span>${esc(numberedLine(analysis.game.moves[selected - 1].before, bestLine.moves, 6))} · ${t('detail.loss', { loss: move.loss.toFixed(1) })}</span></div>${evalPill(bestLine.score)}</div>` : '');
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
  $('#summary').innerHTML = `${coach(`<p>${resultText()}</p>`)}<div class="summary-table"><div class="summary-row summary-head"><span>${t('summary.players')}</span><strong>${esc(playerName(analysis.game, 'w'))}</strong><span></span><strong>${esc(playerName(analysis.game, 'b'))}</strong></div><div class="summary-row summary-accuracy"><span>${t('accuracy')}</span><b class="accuracy-box white">${players.w.accuracy?.toFixed(1) ?? '—'}</b><span></span><b class="accuracy-box black">${players.b.accuracy?.toFixed(1) ?? '—'}</b></div><hr/>${CATEGORIES.map(c => `<div class="summary-row" data-category="${c}" style="--grade:${CATEGORY[c].color}"><span class="category-label">${CATEGORY[c].label}</span><strong>${players.w.counts[c]}</strong>${badge(c)}<strong>${players.b.counts[c]}</strong></div>`).join('')}</div><button id="start-review" class="primary full big">${t('summary.start')}</button><button id="export-analysis" class="quiet full">${t('summary.export')}</button>`;
  $('#start-review').onclick = () => navigate(1);
  $('#export-analysis').onclick = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(analysis, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'openchess-analysis.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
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
  selected = Math.max(0, Math.min(game?.moves.length ?? 0, ply)); refreshBoard(); renderMoves(); renderDetail(); setReviewView('moves'); $('#chart').innerHTML = renderChart(analysis, selected);
  document.querySelector('#move-list .selected')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
$('#first').onclick = () => navigate(0); $('#prev').onclick = back; $('#next').onclick = () => navigate(selected + 1); $('#last').onclick = () => navigate(game?.moves.length ?? 0);
function back() { if (variation) undoVariation(); else navigate(selected - 1); }
$('#flip').onclick = () => { flipped = !flipped; board.flip(); playerStrip(); if (variation) renderVariation(); else refreshBoard(); };
$('#review-next').onclick = () => navigate(selected + 1);
$('#review-best').onclick = () => { if (variation) { if (liveEval?.bestMove) playVariation(liveEval.bestMove); return; } arrow = true; $('#arrow').classList.add('active'); $('#arrow').setAttribute('aria-pressed', 'true'); navigate(Math.max(0, selected - 1)); };
$('#import-toggle').onclick = () => { $('#import-panel').hidden = !$('#import-panel').hidden; $('#import-toggle').setAttribute('aria-expanded', String(!$('#import-panel').hidden)); };
$('#arrow').onclick = () => { arrow = !arrow; $('#arrow').classList.toggle('active', arrow); $('#arrow').setAttribute('aria-pressed', String(arrow)); if (variation) renderVariation(); else refreshBoard(); };
$('#reset-variation').onclick = refreshBoard;
document.addEventListener('keydown', event => {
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
    if (cached) { analysis = cached; selected = 0; render(); status(t('status.fromCache')); return; }
    $('#progress-text').textContent = t('progress.loadingCore');
    const { analyzeGame } = await loadAnalyzer(controller.signal);
    if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    engine = await createBrowserEngine(controller.signal);
    if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    const result = await analyzeGame(current, engine, depth, controller.signal, progress => {
      $<HTMLProgressElement>('#progress').value = progress.done / progress.total * 100;
      $('#progress-text').textContent = `${Math.round(progress.done / progress.total * 100)}% · ${progress.stage}`;
    });
    if (controller.signal.aborted) throw new DOMException(t('analysis.cancelled'), 'AbortError');
    analysis = result; selected = 0;
    if (key) { try { await writeCache(key, result); } catch { cacheAvailable = false; } }
    render(); status(t('status.complete', { count: result.moves.length, depth }) + (cacheAvailable ? t('status.saved') : t('status.notSaved')));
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
  $('#games').innerHTML = games.length ? `<p class="field-note">${t('games.count', { count: games.length })}</p>${games.map((g, i) => `<button class="game-option" data-game="${i}"><span><strong>${esc(g.white.username)}</strong> vs <strong>${esc(g.black.username)}</strong></span><span>${new Date(g.end_time * 1000).toLocaleDateString(language())} · ${esc(g.time_class)} · ${esc(g.white.result)}</span></button>`).join('')}` : `<p class="field-note">${t('games.none')}</p>`;
}
$('#games').onclick = event => {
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
    analysis = cached; selected = 0; render(); status(t('status.fromCache'));
    if (state.selected > 0) navigate(state.selected);
  } catch { /* IndexedDB unavailable: the game stays loaded and can be analyzed again */ }
}
$<HTMLInputElement>('#username').value = rememberedPlayer() ?? '';
render(); void (location.hash ? initialImport() : restoreAfterLanguageChange());
window.addEventListener('hashchange', () => { if (!active && location.hash) void initialImport(); });
