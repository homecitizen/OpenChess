import { expect, test, type Route } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { makeBookmarklet } from '../../src/chesscom/share';

test('analiza con WASM real, navega, muestra líneas y recupera IndexedDB', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Mate del pastor', exact: true }).click();
  await page.locator('#depth').selectOption('8');
  await page.getByRole('button', { name: 'Analizar partida', exact: true }).click();
  await expect(page.locator('#status')).toContainText('Análisis completo');
  await expect(page.locator('#summary')).toBeVisible();
  const boardBox = await page.locator('#board').boundingBox();
  const summaryBox = await page.locator('#summary').boundingBox();
  expect(summaryBox!.x).toBeGreaterThan(boardBox!.x + boardBox!.width);
  await expect(page.locator('#summary [data-category]')).toHaveCount(10);
  await page.getByRole('tab', { name: 'Jugadas', exact: true }).click();
  await expect(page.locator('#engine-lines .engine-line')).toHaveCount(3);
  await expect(page.locator('#move-list .move-classification')).toHaveCount(7);
  await page.locator('#move-list [data-ply="6"]').click();
  await expect(page.locator('#move-detail')).toContainText(/error grave/i);
  await expect(page.locator('#move-detail')).toContainText('Permite mate en 1: Qxf7#');
  await expect(page.locator('#move-detail')).toContainText('Nf6');
  await expect(page.locator('#board-grade')).toHaveAttribute('aria-label', 'Nf6: Error grave');
  const markerBefore = await page.locator('#board-grade').getAttribute('style');
  await page.locator('#flip').click();
  expect(await page.locator('#board-grade').getAttribute('style')).not.toBe(markerBefore);
  await page.locator('#flip').click();
  await expect(page.locator('#board piece.anim')).toHaveCount(0);
  await page.screenshot({ path: `test-results/review-desktop-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('tab', { name: 'Resumen', exact: true }).click();
  await page.screenshot({ path: `test-results/summary-desktop-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('tab', { name: 'Jugadas', exact: true }).click();
  await page.setViewportSize({ width: 1523, height: 729 });
  const fittedBoard = await page.locator('#board').boundingBox();
  const fittedNavigation = await page.locator('.navigation').boundingBox();
  expect(fittedBoard!.y + fittedBoard!.height).toBeLessThan(729);
  expect(fittedNavigation!.y + fittedNavigation!.height).toBeLessThanOrEqual(729);
  const fittedChart = await page.locator('#chart').boundingBox();
  expect(fittedChart!.y + fittedChart!.height).toBeLessThanOrEqual(729);
  await page.screenshot({ path: `test-results/review-laptop-${test.info().project.name}.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/review-mobile-${test.info().project.name}.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.locator('#next').click();
  await expect(page.locator('#engine-lines')).toContainText('Jaque mate');
  await page.locator('#next').blur();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#position-label')).toContainText('Nf6');
  await page.locator('#chart [data-ply="0"]').click();
  await expect(page.locator('#position-label')).toContainText('inicial');
  await page.locator('#flip').click();
  await expect(page.locator('#top-player')).toHaveText('Blancas');
  await page.reload();
  await page.getByRole('button', { name: 'Mate del pastor', exact: true }).click();
  await page.locator('#depth').selectOption('8');
  await page.locator('#analyze').click();
  await expect(page.locator('#status')).toContainText('caché local');
  await expect(page.locator('#summary')).toBeVisible();
  await page.getByRole('button', { name: 'Importar partida', exact: true }).click();
  await expect(page.locator('#pgn')).toBeVisible();
  expect(errors).toEqual([]);
});

test('el libro ECO se descarga al analizar y la caché funciona sin descargarlo', async ({ page }) => {
  const books: string[] = [];
  page.on('request', request => { if (/\/assets\/opening-[a-e]-[^/]+\.js(?:\?|$)/.test(request.url())) books.push(request.url()); });
  await page.goto('/');
  await page.locator('#example-mate').click();
  expect(books).toEqual([]);
  await page.locator('#depth').selectOption('8'); await page.locator('#analyze').click();
  await expect(page.locator('#status')).toContainText('Análisis completo');
  expect(new Set(books).size).toBe(5);
  await page.reload(); books.length = 0;
  await page.route('**/assets/opening-*.js', route => route.abort());
  await page.locator('#example-mate').click();
  await page.locator('#depth').selectOption('8'); await page.locator('#analyze').click();
  await expect(page.locator('#status')).toContainText('caché local');
  expect(books).toEqual([]);
});

test('cancelar durante una descarga ECO lenta libera la interfaz inmediatamente', async ({ page }) => {
  const requests: Route[] = [];
  await page.route('**/assets/opening-*.js', route => { requests.push(route); });
  await page.goto('/');
  await page.locator('#example-mate').click(); await page.locator('#analyze').click();
  await expect.poll(() => requests.length).toBe(5);
  await page.locator('#cancel').click();
  await expect(page.locator('#progress-panel')).toBeHidden();
  await expect(page.locator('#status')).toContainText('cancelado');
  await expect(page.locator('#analyze')).toBeEnabled();
  await Promise.all(requests.map(request => request.abort()));
  await expect(page.locator('#error')).toBeHidden();
});

test('un fallo de descarga ECO muestra un error claro y permite volver a importar', async ({ page }) => {
  await page.route('**/assets/opening-*.js', route => route.abort());
  await page.goto('/');
  await page.locator('#example-mate').click(); await page.locator('#analyze').click();
  await expect(page.locator('#error')).toContainText('Revisa la conexión y recarga la página');
  await expect(page.locator('#progress-panel')).toBeHidden();
  await expect(page.locator('#analyze')).toBeEnabled();
  await expect(page.locator('#summary')).toBeHidden();
  await page.locator('#example-opera').click();
  await expect(page.locator('#error')).toBeHidden();
});

test('errores PGN, cancelación y layout móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#pgn').fill('1. e4 e5 2. Ke9');
  await page.locator('#analyze').click();
  await expect(page.getByRole('alert')).toContainText('PGN inválido');
  await page.locator('#example-opera').click();
  await page.locator('#depth').selectOption('24');
  await page.locator('#analyze').click();
  await page.locator('#cancel').click();
  await expect(page.locator('#progress-panel')).toBeHidden();
  await expect(page.locator('#status')).toContainText('cancelado');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/mobile-${test.info().project.name}.png`, fullPage: true });
});

test('API pública por usuario, enlace y fragmento de extensión', async ({ page }) => {
  const pgn = await readFile('examples/scholars-mate.pgn', 'utf8');
  const game = { url: 'https://www.chess.com/game/live/123', pgn, rules: 'chess', time_class: 'rapid', end_time: 1796515200, white: { username: 'test', result: 'win' }, black: { username: 'other', result: 'checkmated' } };
  await page.route('https://api.chess.com/pub/player/test/games/**', route => route.fulfill({ json: route.request().url().endsWith('archives') ? { archives: ['https://api.chess.com/pub/player/test/games/2026/12'] } : { games: [game] } }));
  await page.goto('/');
  await page.getByRole('tab', { name: 'Usuario', exact: true }).click();
  await page.locator('#username').fill('test');
  await page.locator('#load-user').click();
  await page.locator('[data-game="0"]').click();
  await expect(page.locator('#pgn')).toHaveValue(pgn);
  await page.getByRole('tab', { name: 'Enlace', exact: true }).click();
  await page.locator('#game-url').fill(game.url); await page.locator('#link-user').fill('test'); await page.locator('#link-month').fill('2026-12');
  await page.locator('#load-link').click();
  await expect(page.locator('#status')).toContainText('cargadas');
  await page.goto(`/#${new URLSearchParams({ pgn }).toString()}`);
  await expect(page.locator('#status')).toContainText('Análisis completo', { timeout: 120000 });
  await expect(page.locator('#summary')).toBeVisible();
  await expect(page).not.toHaveURL(/#pgn/);
});

test('capturas de escritorio y tablero con piezas visibles', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 }); await page.goto('/');
  await expect(page.locator('#board cg-board piece')).toHaveCount(32);
  const box = await page.locator('#board').boundingBox();
  expect(box!.height).toBeGreaterThan(300); expect(Math.abs(box!.height - box!.width)).toBeLessThan(2);
  await page.screenshot({ path: `test-results/desktop-${test.info().project.name}.png`, fullPage: true });
});

test('tablero interactivo: jugada de partida, variante local y promoción elegible', async ({ page }) => {
  await page.goto('/');
  await page.locator('#example-mate').click();
  async function square(file: number, rank: number) {
    await page.locator('#board').scrollIntoViewIfNeeded();
    const box = await page.locator('#board').boundingBox();
    // Locator actions wait for a stable layout after scrolling; raw mouse coordinates do not.
    await page.locator('#board').click({ position: { x: (file + 0.5) * box!.width / 8, y: (7 - rank + 0.5) * box!.height / 8 } });
  }
  await square(4, 1); await square(4, 3); // e2–e4 follows the game
  await expect(page.locator('#position-label')).toContainText('e4');
  await square(2, 6); await square(2, 4); // c7–c5 explores instead of e7–e5
  await expect(page.locator('#variation')).toBeVisible();
  await expect(page.locator('#eval-label')).toHaveText(/^[+−]/, { timeout: 30000 });
  await expect(page.locator('#engine-lines .engine-line')).toHaveCount(3);
  await expect(page.locator('#variation-line')).toHaveText('1… c5');
  await square(6, 0); await square(5, 2); // Nf3 inside the variation
  await expect(page.locator('#variation-line')).toHaveText('1… c5 2. Nf3');
  await page.locator('body').press('ArrowLeft');
  await expect(page.locator('#variation-line')).toHaveText('1… c5');
  await page.locator('#reset-variation').click();
  await expect(page.locator('#variation')).toBeHidden();
  await page.locator('#pgn').fill('[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/6PP/6K1 w - - 0 1"]\n\n1. a8=Q+ *');
  await page.locator('#depth').selectOption('8');
  await page.locator('#analyze').click();
  await expect(page.locator('#status')).toContainText('Análisis completo');
  await square(0, 6); await square(0, 7);
  await expect(page.locator('#promotion-dialog')).toBeVisible();
  await page.locator('[data-piece="n"]').click();
  await expect(page.locator('#variation')).toBeVisible();
  await expect(page.locator('#board cg-board piece.white.knight')).toHaveCount(1);
});

test('build servido en subcarpeta como GitHub Pages', async ({ page }) => {
  const root = resolve('dist');
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url!, 'http://localhost').pathname;
    if (!pathname.startsWith('/chess-analyzer/')) { response.writeHead(404).end(); return; }
    const file = resolve(root, decodeURIComponent(pathname.slice('/chess-analyzer/'.length)) || 'index.html');
    if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    try { const data = await readFile(file); response.writeHead(200, { 'Content-Type': ({ '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.html': 'text/html', '.svg': 'image/svg+xml' } as Record<string, string>)[extname(file)] ?? 'application/octet-stream' }); response.end(data); }
    catch { response.writeHead(404).end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No local test port');
    await page.goto(`http://127.0.0.1:${address.port}/chess-analyzer/`);
    await page.locator('#example-mate').click(); await page.locator('#depth').selectOption('8'); await page.locator('#analyze').click();
    await expect(page.locator('#status')).toContainText('Análisis completo');
    await expect(page.locator('#summary')).toBeVisible();
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});

test('bookmarklet abre la app con el contexto visible y sin endpoint privado', async ({ page, context }) => {
  await page.route('https://www.chess.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><a href="/member/test">test</a>' }));
  await page.goto('https://www.chess.com/game/live/123');
  // Capture window.open without loading an external origin. The actual import is tested above.
  await page.evaluate(() => { window.open = (url) => { document.body.dataset.opened = String(url); return null; }; });
  const code = makeBookmarklet('https://example.test/chess-analyzer/').slice('javascript:'.length);
  await page.evaluate(code);
  const opened = await page.locator('body').getAttribute('data-opened');
  const target = new URL(opened!);
  expect(target.origin + target.pathname).toBe('https://example.test/chess-analyzer/');
  expect(new URLSearchParams(target.hash.slice(1)).get('user')).toBe('test');
  expect(context.pages().length).toBe(1);
});

test.describe('English interface', () => {
  test.use({ locale: 'en-US' });
  test('follows the browser language and switches to Spanish keeping the analysis', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.getByRole('button', { name: 'Scholar’s mate', exact: true }).click();
    await page.locator('#depth').selectOption('8');
    await page.getByRole('button', { name: 'Analyze game', exact: true }).click();
    await expect(page.locator('#status')).toContainText('Analysis complete');
    await expect(page.locator('#summary')).toContainText('Accuracy');
    await page.getByRole('tab', { name: 'Moves', exact: true }).click();
    await page.locator('#move-list [data-ply="6"]').click();
    await expect(page.locator('#move-detail')).toContainText('is a blunder');
    await expect(page.locator('#move-detail')).toContainText('The move greatly changes the winning chances.');
    await page.getByRole('button', { name: 'ES', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.locator('#status')).toContainText('Análisis recuperado');
    await expect(page.locator('#position-label')).toContainText('Nf6');
    await expect(page.locator('#move-detail')).toContainText('es un error grave');
    await expect(page.locator('#move-detail')).toContainText('La jugada cambia mucho las posibilidades de ganar.');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Analizar partida', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Analyze game', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test('el jugador propio aparece siempre abajo y se recuerda', async ({ page }) => {
  const pgn = '[Event "Live Chess"]\n[White "Alice"]\n[Black "PlayerOne"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
  // The extension reports chess.com's board orientation: Black at the bottom.
  await page.goto(`/#${new URLSearchParams({ pgn, orientation: 'black' }).toString()}`);
  await expect(page.locator('#bottom-player')).toHaveText('PlayerOne');
  await expect(page.locator('#top-player')).toHaveText('Alice');
  await page.locator('#cancel').click();
  // Later games are oriented from the remembered player, even when pasted by hand.
  await page.goto('/');
  await expect(page.locator('#username')).toHaveValue('PlayerOne');
  await page.locator('#pgn').fill(pgn.replace('Alice', 'Bob'));
  await page.locator('#depth').selectOption('8');
  await page.locator('#analyze').click();
  await expect(page.locator('#status')).toContainText('Análisis completo');
  await expect(page.locator('#bottom-player')).toHaveText('PlayerOne');
  await expect(page.locator('#bottom-accuracy')).toHaveText(/%$/);
  // A game the remembered player plays with White keeps White at the bottom.
  await page.goto('/');
  await page.locator('#pgn').fill(pgn.replace('[White "Alice"]\n[Black "PlayerOne"]', '[White "PlayerOne"]\n[Black "Alice"]'));
  await page.locator('#analyze').click();
  await expect(page.locator('#bottom-player')).toHaveText('PlayerOne');
});
