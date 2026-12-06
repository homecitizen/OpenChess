import { Chess, type PieceSymbol } from 'chess.js';
import { parseGame, sanLine, type Game } from './chess/game';
import type { Analysis } from './analysis/analyze';
import { cacheKey, readCache, writeCache, clearCache } from './analysis/cache';
import { loadAnalyzer } from './analysis/load';
import { createBrowserEngine } from './engine/browser';
import type { Engine, Score } from './engine/types';
import { CATEGORY, CATEGORIES, type Category } from './classification/config';
import { winPercent } from './classification/accuracy';
import { fetchArchives, fetchGameByLink, fetchMonth, type PublicGame } from './chesscom/api';
import { makeBookmarklet, readImport } from './chesscom/share';
import { ReviewBoard } from './ui/board';
import { renderChart } from './ui/chart';
import { $, escapeHtml as esc } from './ui/dom';
import opera from '../examples/opera.pgn?raw';
import scholars from '../examples/scholars-mate.pgn?raw';
import './ui/style.css';
import './ui/review.css';

$('#app').innerHTML = `
<header class="topbar"><a class="brand" href="./" aria-label="OpenChess inicio"><span class="brand-mark">♞</span>open<span>chess</span><span class="brand-dot"></span></a><div class="top-note"><span class="live-dot"></span>Stockfish 19 · en tu ordenador</div><div class="header-actions"><button id="import-toggle" class="quiet" aria-expanded="true">Importar partida</button><button id="help-toggle" class="quiet">Cómo funciona <span>↗</span></button></div></header>
<main>
  <section class="page-heading"><div><div class="eyebrow">EL AJEDREZ SE ENTIENDE JUGANDO</div><h1>Cada jugada cuenta<span>.</span></h1><p>Descubre lo que viste. Y lo que se te escapó.</p></div><div class="engine-label"><span class="engine-icon">⌘</span><div>Stockfish 19 <span>WASM · análisis local</span></div><span class="live-dot"></span></div></section>
  <section id="help" class="help-panel" hidden><h2>Un análisis abierto, en tu navegador</h2><p>Importa una partida terminada y pulsa Analizar. Stockfish evalúa cada posición y compara la jugada con su mejor opción. Las etiquetas son heurísticas propias: no coinciden necesariamente con chess.com. Más profundidad puede cambiar el resultado.</p><p>Usa ← → para navegar, Inicio/Fin para saltar y el tablero para probar variantes legales. La flecha verde muestra la mejor continuación de la posición visible. Las variantes manuales no se evalúan. Los mates aparecen como M y las probabilidades son un modelo, no una predicción personal.</p><p>Las partidas y los análisis se guardan solo en este navegador (hasta 20). Importar un usuario consulta api.chess.com. No hay cuentas ni backend.</p><div class="help-actions"><a href="./extension/chrome.zip" download>Extensión Chrome</a><a href="./extension/firefox.zip" download>Extensión Firefox</a><a id="bookmarklet" href="#">Arrastra «Analizar gratis» a marcadores</a><button id="clear-cache" class="quiet">Borrar caché</button></div><p>Extensión: descomprime el ZIP y carga la carpeta en modo desarrollador; la app está incluida y se abrirá al pulsar Analizar gratis tras terminar una partida. Proyecto independiente, sin afiliación con chess.com. Motor y tablero bajo GPL-3.0.</p></section>
  <div class="workspace">
    <section class="board-column" aria-label="Tablero y evaluación">
      <div class="player-strip"><div class="avatar black-avatar">♚</div><div><strong id="top-player">Negras</strong><span id="top-rating">El otro lado del tablero</span></div><span id="top-accuracy" class="player-accuracy">—</span></div>
      <div class="board-row"><div class="evaluation" aria-label="Barra de evaluación"><div id="eval-white"></div><span id="eval-label">0.0</span></div><div class="board-shell"><div id="board" class="board" aria-label="Tablero interactivo"></div><div id="board-grade" hidden></div></div></div>
      <div class="player-strip bottom-player"><div class="avatar white-avatar">♔</div><div><strong id="bottom-player">Blancas</strong><span id="bottom-rating">Una nueva perspectiva</span></div><span id="bottom-accuracy" class="player-accuracy">—</span></div>
      <div class="navigation"><button id="flip" class="icon-button" title="Girar tablero" aria-label="Girar tablero">⇅</button><div class="nav-center"><button id="first" class="icon-button" title="Primera posición (Inicio)" aria-label="Primera posición">|‹</button><button id="prev" class="icon-button" title="Anterior (←)" aria-label="Anterior">‹</button><span id="position-label">Posición inicial</span><button id="next" class="icon-button" title="Siguiente (→)" aria-label="Siguiente">›</button><button id="last" class="icon-button" title="Última posición (Fin)" aria-label="Última posición">›|</button></div><button id="arrow" class="icon-button active" aria-pressed="true" title="Mostrar mejor jugada" aria-label="Mostrar mejor jugada">↗</button></div>
      <div id="variation" class="variation" hidden>Variante local · sin evaluar <button id="reset-variation" class="quiet">Volver a la partida ↩</button></div>
      <div class="board-footnote"><span class="live-dot"></span>Sin suscripciones. Sin enviar tu PGN a un servidor.</div>
    </section>
    <aside class="analysis-column">
      <section id="import-panel" class="panel import-panel"><div class="panel-heading"><div><span class="step">01</span><h2>Trae tu partida</h2></div><span class="tag">GRATIS, SIEMPRE</span></div>
        <div class="tabs" role="tablist" aria-label="Origen de la partida"><button role="tab" id="tab-pgn" aria-selected="true" aria-controls="input-pgn" data-tab="pgn">Pegar PGN</button><button role="tab" id="tab-link" aria-selected="false" aria-controls="input-link" data-tab="link">Enlace</button><button role="tab" id="tab-user" aria-selected="false" aria-controls="input-user" data-tab="user">Usuario</button></div>
        <div id="input-pgn" class="input-view" role="tabpanel" aria-labelledby="tab-pgn"><label for="pgn" class="sr-only">PGN de la partida</label><textarea id="pgn" spellcheck="false" placeholder='[White "Tú"]&#10;[Black "Tu rival"]&#10;&#10;1. e4 e5 2. Nf3 Nc6 3. Bb5…'></textarea><div class="example-row"><span>O prueba una clásica</span><button id="example-opera" class="text-link">La partida de la ópera ↗</button><button id="example-mate" class="text-link">Mate del pastor</button></div></div>
        <div id="input-link" class="input-view" role="tabpanel" aria-labelledby="tab-link" hidden><label for="game-url">Enlace de la partida</label><input id="game-url" type="url" placeholder="https://www.chess.com/game/live/…"/><label for="link-user">Usuario de uno de los jugadores</label><input id="link-user" autocomplete="off" placeholder="Necesario para la API pública"/><label for="link-month">Mes (opcional, acelera la búsqueda)</label><input id="link-month" type="month"/><p class="field-note">La API pública busca por jugador y mes. Sin mes, recorreremos sus archivos del más reciente al más antiguo.</p><button id="load-link" class="secondary full">Cargar partida <span>↗</span></button></div>
        <div id="input-user" class="input-view" role="tabpanel" aria-labelledby="tab-user" hidden><div class="field-grid"><div><label for="username">Usuario de chess.com</label><input id="username" autocomplete="off" placeholder="Tu nombre de usuario"/></div><div><label for="month">Mes</label><input id="month" type="month"/></div></div><button id="load-user" class="secondary full">Buscar partidas <span>⌕</span></button><div id="games" class="game-picker"></div></div>
        <div class="depth-row"><div><label for="depth">Profundidad del análisis</label><span>Más profundidad, más detalle</span></div><select id="depth" aria-label="Profundidad del análisis"><option value="8">8 · rápido</option><option value="12">12 · equilibrado</option><option value="16" selected>16 · recomendado</option><option value="20">20 · profundo</option><option value="24">24 · exhaustivo</option></select></div>
        <button id="analyze" class="primary full" aria-label="Analizar partida"><span>Analizar partida</span><span aria-hidden="true">↗</span></button><p class="privacy-note">⌑ El motor trabaja en tu dispositivo</p>
      </section>
      <div id="status" class="status" role="status" aria-live="polite" hidden></div><div id="error" class="error" role="alert" hidden></div>
      <section id="progress-panel" class="panel" hidden><div class="section-label"><h2>Buscando las mejores jugadas</h2><button id="cancel" class="quiet">Cancelar ×</button></div><progress id="progress" max="100" value="0"></progress><p id="progress-text">Preparando motor…</p><p class="field-note">La profundidad es por posición. Puedes cancelar en cualquier momento.</p></section>
      <section id="review-panel" class="panel review-panel"><div class="panel-heading"><div><span class="review-star">★</span><h2>Revisión de partida</h2></div><span id="depth-badge" class="tag neutral">A TU RITMO</span></div><div id="review-tabs" class="tabs review-tabs" role="tablist" aria-label="Vista de revisión" hidden><button id="tab-summary" role="tab" aria-selected="true" aria-controls="summary">Resumen</button><button id="tab-moves" role="tab" aria-selected="false" aria-controls="review-content">Jugadas</button></div><div id="review-empty" class="review-empty"><span class="empty-knight">♘</span><h3>Siempre hay algo que aprender</h3><p>Tu mejor jugada. Esa táctica escondida.<br/>Empieza con una partida y descubre más.</p><div class="category-preview"><span style="color:#26c2a3">!! Brillante</span><span style="color:#81b64c">★ Mejor</span><span style="color:#fa412d">?? Blunder</span></div></div><section id="summary" class="summary-panel" role="tabpanel" aria-labelledby="tab-summary" hidden></section><div id="review-content" role="tabpanel" aria-labelledby="tab-moves" hidden><div id="game-title"></div><div id="move-detail" class="move-detail"></div><div class="review-actions"><button id="review-best" class="secondary">★ Mejor jugada</button><button id="review-next" class="primary">Siguiente →</button></div><div id="move-list" class="move-list" aria-label="Jugadas de la partida"></div><details class="engine-disclosure"><summary>Líneas de Stockfish</summary><div id="engine-lines" class="engine-lines"></div></details></div><section class="chart-panel"><div class="section-label"><h2>Evaluación</h2><span id="chart-info">Ventaja de blancas ↑</span></div><div id="chart">${renderChart(undefined, 0)}</div><div class="chart-axis"><span>INICIO</span><span>Haz clic para explorar</span><span>FINAL</span></div></section></section>
    </aside>
  </div>
  <footer><span>openchess <span class="muted">/ El análisis es de todos.</span></span><span>Hecho para aprender · Stockfish + código abierto</span></footer>
</main>
<dialog id="promotion-dialog"><h2>Elige la promoción</h2><div class="promotion-options">${(['q', 'r', 'b', 'n'] as const).map((p, i) => `<button data-piece="${p}" aria-label="${['Dama', 'Torre', 'Alfil', 'Caballo'][i]}">${['♕', '♖', '♗', '♘'][i]}</button>`).join('')}</div><button id="promotion-cancel" class="quiet">Cancelar</button></dialog>`;

let game: Game | undefined; let analysis: Analysis | undefined; let selected = 0;
let tab = 'pgn'; let arrow = true; let flipped = false; let variation: Chess | undefined;
let active: AbortController | undefined; let engine: Engine | undefined; let importing = false;
let publicGames: PublicGame[] = [];
let reviewView: 'summary' | 'moves' = 'summary';

const board = new ReviewBoard($('#board'), token => {
  if (!game) { board.set(new Chess().fen()); return; }
  if (!variation && game.positions[selected + 1]?.moves.at(-1) === token) { navigate(selected + 1); return; }
  variation ??= new Chess(game.positions[selected].fen);
  try { variation.move(token); board.set(variation.fen(), token, undefined, false); $('#board-grade').hidden = true; $('#variation').hidden = false; $('#eval-label').textContent = '—'; $('#eval-white').style.height = '50%'; $('#chart-info').textContent = 'Variante sin evaluar'; } catch { refreshBoard(); }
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
function loadPgn(pgn: string) {
  const parsed = parseGame(pgn);
  $<HTMLTextAreaElement>('#pgn').value = pgn; game = parsed; analysis = undefined; selected = 0; variation = undefined;
  render(); status(`${game.headers.White ?? 'Blancas'} vs ${game.headers.Black ?? 'Negras'} · ${game.moves.length} medias jugadas cargadas. Pulsa Analizar.`); showError();
}
function scoreText(score?: Score, terminal?: string): string {
  if (!score) return '—';
  if (terminal === 'mate') return score.value > 0 ? '1–0' : '0–1';
  return score.type === 'mate' ? `${score.value > 0 ? '+' : '−'}M${Math.abs(score.value)}` : `${score.value >= 0 ? '+' : '−'}${(Math.abs(score.value) / 100).toFixed(1)}`;
}
function refreshBoard() {
  variation = undefined; $('#variation').hidden = true;
  $('#chart-info').textContent = 'Ventaja de blancas ↑';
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
  $('.evaluation').classList.toggle('flipped', flipped);
  const score = evaluation?.lines[0].score;
  const whiteWin = score ? winPercent(score) : 50;
  $('#eval-white').style.height = `${whiteWin}%`; $('#eval-label').textContent = score ? scoreText(score, evaluation?.terminal) : '—';
  $('.evaluation').setAttribute('aria-label', `Evaluación blancas: ${score ? scoreText(score, evaluation?.terminal) : 'sin analizar'}`);
  $('#position-label').textContent = selected ? `${Math.floor((Number(game!.initialFen.split(' ')[5]) * 2 - (game!.initialFen.split(' ')[1] === 'w' ? 2 : 1) + selected - 1) / 2) + 1}${game!.moves[selected - 1].color === 'w' ? '.' : '…'} ${game!.moves[selected - 1].san}` : 'Posición inicial';
  for (const id of ['first', 'prev']) $<HTMLButtonElement>(`#${id}`).disabled = !selected;
  for (const id of ['next', 'last']) $<HTMLButtonElement>(`#${id}`).disabled = !game || selected >= game.moves.length;
}
function playerStrip() {
  for (const [location, color] of [['top', flipped ? 'w' : 'b'], ['bottom', flipped ? 'b' : 'w']] as const) {
    const side = color === 'w' ? 'White' : 'Black';
    $(`#${location}-player`).textContent = game?.headers[side] ?? (color === 'w' ? 'Blancas' : 'Negras');
    $(`#${location}-rating`).textContent = game?.headers[`${side}Elo`] ? `${game.headers[`${side}Elo`]} Elo · ${color === 'w' ? 'Blancas' : 'Negras'}` : color === 'w' ? 'Blancas' : 'Negras';
    const accuracy = analysis?.players[color].accuracy;
    $(`#${location}-accuracy`).textContent = accuracy == null ? '—' : `${accuracy.toFixed(1)}%`;
    $(`#${location}-accuracy`).title = 'Precisión tipo Lichess';
    const avatar = $(`#${location === 'top' ? 'top-player' : 'bottom-player'}`).parentElement!.previousElementSibling!;
    avatar.textContent = color === 'w' ? '♔' : '♚'; avatar.className = `avatar ${color === 'w' ? 'white' : 'black'}-avatar`;
  }
}
function badge(category: Category) { const c = CATEGORY[category]; return `<span class="grade-icon" style="--grade:${c.color}" title="${c.label}">${c.icon}</span>`; }
function renderMoves() {
  if (!game) return;
  let html = ''; let number = Number(game.initialFen.split(' ')[5]);
  for (const [i, move] of game.moves.entries()) {
    if (i === 0 || move.color === 'w') { if (i) html += '</div>'; html += `<div class="move-row"><span class="move-number">${number}.</span>`; if (i === 0 && move.color === 'b') html += '<span class="move-placeholder">…</span>'; }
    const grade = analysis?.moves[i];
    html += `<button class="move ${selected === i + 1 ? 'selected' : ''}" data-ply="${i + 1}" ${grade ? `data-category="${grade.category}" style="--grade:${CATEGORY[grade.category].color}" title="${CATEGORY[grade.category].label}"` : ''} aria-label="${number}${move.color === 'w' ? '.' : '…'} ${esc(move.san)}${grade ? `, ${CATEGORY[grade.category].label}` : ''}" aria-current="${selected === i + 1 ? 'step' : 'false'}"><span class="move-san">${esc(move.san)}</span>${grade ? `<span class="move-classification">${badge(grade.category)}<span class="move-type">${CATEGORY[grade.category].label}</span></span>` : '<span class="pending-dot">·</span>'}</button>`;
    if (move.color === 'b') number++;
  }
  $('#move-list').innerHTML = html + '</div>';
}
function renderDetail() {
  const move = analysis?.moves[selected - 1];
  if (!analysis) { $('#move-detail').innerHTML = '<p class="field-note">Analiza la partida para descubrir sus puntos clave.</p>'; $('#engine-lines').innerHTML = ''; return; }
  if (move) {
    const c = CATEGORY[move.category];
    $('#move-detail').innerHTML = `<div class="detail-heading">${badge(move.category)}<strong>${esc(game!.moves[selected - 1].san)} · <span style="color:${c.color}">${c.label}</span></strong><span>${scoreText(analysis.positions[selected].lines[0].score, analysis.positions[selected].terminal)}</span></div><p>${esc(move.explanation.text)}</p><p class="idea">${esc(move.explanation.idea)}</p><div class="best-choice"><span>MEJOR EN LA POSICIÓN ANTERIOR · PÉRDIDA ${move.loss.toFixed(1)} pp</span><strong>${esc(sanLine(analysis.game.moves[selected - 1].before, analysis.positions[selected - 1].lines[0].moves, 5))}</strong></div>`;
  } else $('#move-detail').innerHTML = '<div class="detail-heading"><strong>Todo empieza aquí</strong></div><p>Explora las jugadas o sigue la mejor continuación del motor.</p>';
  const evaluation = analysis.positions[selected];
  $('#engine-lines').innerHTML = `<div class="section-label"><h3>Desde esta posición</h3><span>${evaluation.terminal ? (evaluation.terminal === 'mate' ? 'Jaque mate' : 'Tablas') : `Prof. ${evaluation.depth} · MultiPV ${evaluation.lines.length}`}</span></div>${evaluation.terminal ? `<p>${scoreText(evaluation.lines[0].score, evaluation.terminal)}</p>` : evaluation.lines.map((line, i) => `<div class="engine-line"><span class="line-rank">${i + 1}</span><strong>${scoreText(line.score)}</strong><span>${esc(sanLine(evaluation.fen, line.moves, 6))}</span></div>`).join('')}`;
}
function renderSummary() {
  if (!analysis) return;
  const { players } = analysis;
  $('#summary').innerHTML = `<div class="summary-table"><div class="summary-row summary-head"><span>Jugadores</span><strong><span class="summary-piece">♔</span>${esc(analysis.game.headers.White ?? 'Blancas')}</strong><strong><span class="summary-piece">♚</span>${esc(analysis.game.headers.Black ?? 'Negras')}</strong></div><div class="summary-row summary-accuracy"><span>Precisión</span><strong><b>${players.w.accuracy?.toFixed(1) ?? '—'}</b></strong><strong><b>${players.b.accuracy?.toFixed(1) ?? '—'}</b></strong></div>${CATEGORIES.map(c => `<div class="summary-row" data-category="${c}" style="--grade:${CATEGORY[c].color}"><span>${badge(c)} ${CATEGORY[c].label}</span><strong>${players.w.counts[c]}</strong><strong>${players.b.counts[c]}</strong></div>`).join('')}</div><button id="start-review" class="primary full">Empezar revisión →</button><button id="export-analysis" class="quiet full">Descargar análisis JSON ↓</button>`;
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
  if (analysis) { $('#import-panel').hidden = true; $('#import-toggle').setAttribute('aria-expanded', 'false'); }
  $('#depth-badge').textContent = analysis ? `PROFUNDIDAD ${analysis.depth}` : game ? 'LISTA PARA ANALIZAR' : 'A TU RITMO';
  $('#game-title').textContent = game ? `${game.headers.Event ?? 'Partida importada'} · ${game.headers.Result ?? '*'}` : '';
  renderMoves(); renderDetail(); renderSummary(); setReviewView('summary'); $('#chart').innerHTML = renderChart(analysis, selected);
}
function navigate(ply: number) {
  selected = Math.max(0, Math.min(game?.moves.length ?? 0, ply)); refreshBoard(); renderMoves(); renderDetail(); setReviewView('moves'); $('#chart').innerHTML = renderChart(analysis, selected);
  document.querySelector('#move-list .selected')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
$('#first').onclick = () => navigate(0); $('#prev').onclick = () => navigate(selected - 1); $('#next').onclick = () => navigate(selected + 1); $('#last').onclick = () => navigate(game?.moves.length ?? 0);
$('#flip').onclick = () => { flipped = !flipped; board.flip(); playerStrip(); refreshBoard(); };
$('#review-next').onclick = () => navigate(selected + 1);
$('#review-best').onclick = () => { arrow = true; $('#arrow').classList.add('active'); $('#arrow').setAttribute('aria-pressed', 'true'); navigate(Math.max(0, selected - 1)); };
$('#import-toggle').onclick = () => { $('#import-panel').hidden = !$('#import-panel').hidden; $('#import-toggle').setAttribute('aria-expanded', String(!$('#import-panel').hidden)); };
$('#arrow').onclick = () => { arrow = !arrow; $('#arrow').classList.toggle('active', arrow); $('#arrow').setAttribute('aria-pressed', String(arrow)); refreshBoard(); };
$('#reset-variation').onclick = refreshBoard;
document.addEventListener('keydown', event => {
  if ((event.target as HTMLElement).closest('input, textarea, select, [role="tab"], [role="button"], dialog, [contenteditable="true"]') || event.altKey || event.ctrlKey || event.metaKey) return;
  const keys: Record<string, number> = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: game?.moves.length ?? 0 };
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
$('#clear-cache').onclick = async () => { try { await clearCache(); status('Caché local borrada.'); } catch { showError('No se puede acceder a IndexedDB en este navegador.'); } };
$('#example-opera').onclick = () => loadPgn(opera); $('#example-mate').onclick = () => loadPgn(scholars);

async function analyze() {
  if (active) return;
  showError(); status();
  try {
    const pgn = $<HTMLTextAreaElement>('#pgn').value;
    if (!game || parseGame(pgn).pgn !== game.pgn) loadPgn(pgn);
    status(); const current = game!;
    const depth = Number($<HTMLSelectElement>('#depth').value);
    const controller = new AbortController(); active = controller; setBusy(true);
    $<HTMLProgressElement>('#progress').value = 0;
    $('#progress-text').textContent = 'Buscando análisis guardado…';
    let key: string | undefined; let cached: Analysis | undefined; let cacheAvailable = true;
    try { key = await cacheKey(current.pgn, depth); cached = await readCache(key); } catch { cacheAvailable = false; }
    if (controller.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (cached) { analysis = cached; selected = 0; render(); status('Análisis recuperado de la caché local.'); return; }
    $('#progress-text').textContent = 'Cargando el núcleo de análisis y la base de aperturas…';
    const { analyzeGame } = await loadAnalyzer(controller.signal);
    if (controller.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
    engine = await createBrowserEngine(controller.signal);
    if (controller.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
    const result = await analyzeGame(current, engine, depth, controller.signal, progress => {
      $<HTMLProgressElement>('#progress').value = progress.done / progress.total * 100;
      $('#progress-text').textContent = `${Math.round(progress.done / progress.total * 100)}% · ${progress.stage}`;
    });
    if (controller.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
    analysis = result; selected = 0;
    if (key) { try { await writeCache(key, result); } catch { cacheAvailable = false; } }
    render(); status(`Análisis completo · ${result.moves.length} medias jugadas · profundidad ${depth}.${cacheAvailable ? ' Guardado en este dispositivo.' : ' IndexedDB no disponible; el resultado sigue disponible en pantalla.'}`);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') status('Análisis cancelado. Puedes volver a iniciarlo.');
    else showError(error instanceof Error ? error.message : 'No se pudo analizar la partida.');
  } finally { engine?.dispose(); engine = undefined; setBusy(false); }
}
$('#analyze').onclick = analyze;
$('#cancel').onclick = () => { active?.abort(); engine?.dispose(); status(importing ? 'Importación cancelada.' : 'Cancelando el análisis…'); };

async function importTask(work: (signal: AbortSignal) => Promise<void>) {
  if (active) return;
  active = new AbortController(); importing = true; setBusy(true); showError(); status();
  $<HTMLProgressElement>('#progress').removeAttribute('value'); $('#progress-text').textContent = 'Consultando archivos públicos de chess.com…';
  try { await work(active.signal); }
  catch (error) { if (error instanceof Error && error.name === 'AbortError') status('Importación cancelada.'); else showError(error instanceof Error ? error.message : 'No se pudo importar.'); }
  finally { setBusy(false); }
}
function displayGames(games: PublicGame[]) {
  publicGames = games;
  $('#games').innerHTML = games.length ? `<p class="field-note">${games.length} partidas estándar · elige una</p>${games.map((g, i) => `<button class="game-option" data-game="${i}"><span><strong>${esc(g.white.username)}</strong> vs <strong>${esc(g.black.username)}</strong></span><span>${new Date(g.end_time * 1000).toLocaleDateString('es')} · ${esc(g.time_class)} · ${esc(g.white.result)}</span></button>`).join('')}` : '<p class="field-note">No hay partidas estándar publicadas en este mes.</p>';
}
$('#games').onclick = event => {
  const button = (event.target as Element).closest<HTMLElement>('[data-game]');
  if (button) { try { loadPgn(publicGames[Number(button.dataset.game)].pgn); } catch (error) { showError((error as Error).message); } }
};
$('#load-user').onclick = () => importTask(async signal => {
  const user = $<HTMLInputElement>('#username').value;
  let month = $<HTMLInputElement>('#month').value;
  if (!month) { const archives = await fetchArchives(user, signal); const latest = archives.at(-1); if (!latest) throw new Error('Este usuario todavía no tiene partidas públicas.'); month = latest.split('/').slice(-2).join('-'); $<HTMLInputElement>('#month').value = month; }
  displayGames(await fetchMonth(user, month, signal)); status('Elige una partida de la lista.');
});
$('#load-link').onclick = () => importTask(async signal => {
  const result = await fetchGameByLink($<HTMLInputElement>('#game-url').value, $<HTMLInputElement>('#link-user').value, $<HTMLInputElement>('#link-month').value || undefined, signal, message => { $('#progress-text').textContent = message; }); loadPgn(result.pgn);
});
async function initialImport() {
  try {
    const payload = readImport(location.hash);
    if (payload.pgn) { loadPgn(payload.pgn); await analyze(); }
    else if (payload.url) {
      setTab('link'); $<HTMLInputElement>('#game-url').value = payload.url; $<HTMLInputElement>('#link-user').value = payload.user ?? ''; $<HTMLInputElement>('#link-month').value = payload.month ?? '';
      if (payload.user) { await importTask(async signal => { const result = await fetchGameByLink(payload.url!, payload.user!, payload.month, signal, message => { $('#progress-text').textContent = message; }); loadPgn(result.pgn); }); if (game) await analyze(); }
      else status('Enlace recibido. Añade el usuario de uno de los jugadores para localizar la partida mediante la API pública.');
    }
  } catch (error) { showError((error as Error).message); }
  finally { if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
}
render(); void initialImport();
window.addEventListener('hashchange', () => { if (!active && location.hash) void initialImport(); });
