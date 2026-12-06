import { chromium, expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

test('extensión Chrome MV3: opciones, botón único, importación automática y SPA', async ({ playwright }, info) => {
  expect(playwright.chromium).toBeDefined();
  test.skip(info.project.name !== 'chromium', 'Pendiente: instalación Firefox real. Background y manifiesto ya validados.');
  const path = resolve('dist/extension/chrome');
  const context = await chromium.launchPersistentContext(info.outputPath('extension-profile'), {
    channel: 'chromium', headless: true, args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const optionsUrl = `chrome-extension://${new URL(worker.url()).hostname}/options.html`;
    const options = await context.newPage(); await options.goto(optionsUrl);
    await options.locator('#app-url').fill('http://127.0.0.1:4173/'); await options.locator('button').click();
    await expect(options.locator('#status')).toContainText('Guardado');
    const pgn = await readFile('examples/scholars-mate.pgn', 'utf8');
    await context.route('https://api.chess.com/pub/player/test/games/**', route => route.fulfill({ json: route.request().url().endsWith('archives') ? { archives: ['https://api.chess.com/pub/player/test/games/2026/12'] } : { games: [{ url: 'https://www.chess.com/game/live/123', pgn, rules: 'chess', time_class: 'rapid', end_time: 1796515200, white: { username: 'test', result: 'win' }, black: { username: 'other', result: 'checkmated' } }] } }));
    await context.route('https://www.chess.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main class="player"><a href="/member/test">test</a><time datetime="2026-12-01">1 diciembre</time><h1>Partida terminada</h1></main></body></html>' }));
    const chess = await context.newPage(); await chess.goto('https://www.chess.com/game/live/123');
    await expect(chess.locator('#openchess-analyze')).toHaveCount(1);
    await chess.evaluate(() => { for (let i = 0; i < 10; i++) document.body.append(document.createElement('span')); });
    await expect(chess.locator('#openchess-analyze')).toHaveCount(1);
    const pending = context.waitForEvent('page'); await chess.locator('#openchess-analyze').click(); const app = await pending;
    await expect(app.locator('#status')).toContainText('Análisis completo', { timeout: 120000 });
    await expect(app.locator('#summary')).toBeVisible();
    await chess.evaluate(() => history.pushState({}, '', '/member/test'));
    await expect(chess.locator('#openchess-analyze')).toHaveCount(0);
  } finally { await context.close(); }
});
