import { chromium, firefox, expect, test, type BrowserContext } from '@playwright/test';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { FirefoxAddons, freePort } from './firefox-addon';
import { escapeHtml } from '../../src/ui/dom';

test('extensión MV3: opciones, botón único, importación automática y SPA', async ({ playwright }, info) => {
  expect(playwright.chromium).toBeDefined();
  let context: BrowserContext;
  let addons: FirefoxAddons | undefined;
  let optionsUrl: string;
  let firefoxConsole: string | undefined;
  if (info.project.name === 'chromium') {
    const path = resolve('dist/extension/chrome');
    context = await chromium.launchPersistentContext(info.outputPath('extension-profile'), {
      channel: 'chromium', headless: true, args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    optionsUrl = `chrome-extension://${new URL(worker.url()).hostname}/options.html`;
  } else {
    const port = await freePort();
    context = await firefox.launchPersistentContext(info.outputPath('extension-profile'), {
      headless: true, args: ['-start-debugger-server', String(port)],
      firefoxUserPrefs: { 'devtools.debugger.remote-enabled': true, 'devtools.debugger.prompt-connection': false, 'devtools.debugger.force-local': true, 'devtools.chrome.enabled': true },
    });
    try {
      await expect.poll(async () => { try { addons = await FirefoxAddons.connect(port); return true; } catch { return false; } }).toBe(true);
      await addons!.install(resolve('dist/extension/firefox'));
      const installed = await addons!.request('root', 'listAddons');
      const addon = (installed.addons as { id: string; actor: string; manifestURL?: string; temporarilyInstalled?: boolean; warnings?: string[] }[])
        .find(addon => addon.id === 'openchess-review@local.example');
      expect(addon?.temporarilyInstalled).toBe(true);
      expect(addon?.warnings).toEqual([]);
      if (!addon?.manifestURL) throw new Error('Installed Firefox extension has no manifest URL');
      optionsUrl = new URL('options.html', addon.manifestURL).href;
      const consoleActor = await addons!.backgroundConsole(addon.actor);
      firefoxConsole = consoleActor;
      await addons!.evaluate(consoleActor, "browser.storage.local.set({appUrl:'http://127.0.0.1:4173/'}).then(()=>browser.storage.local.get('appUrl')).then(settings=>{globalThis.__openChessTestUrl=settings.appUrl;})");
      await expect.poll(async () => (await addons!.evaluate(consoleActor, 'globalThis.__openChessTestUrl')).result).toBe('http://127.0.0.1:4173/');
    } catch (error) { addons?.close(); await context.close(); throw error; }
  }
  try {
    if (info.project.name === 'chromium') {
      const options = await context.newPage(); await options.goto(optionsUrl);
      await options.locator('#app-url').fill('http://127.0.0.1:4173/'); await options.locator('button').click();
      await expect(options.locator('#status')).toContainText(/Saved|Guardado/);
    }
    const pgn = await readFile('examples/scholars-mate.pgn', 'utf8');
    await context.route('https://api.chess.com/pub/player/test/games/**', route => route.fulfill({ json: route.request().url().endsWith('archives') ? { archives: ['https://api.chess.com/pub/player/test/games/2026/12'] } : { games: [{ url: 'https://www.chess.com/game/live/123', pgn, rules: 'chess', time_class: 'rapid', end_time: 1796515200, white: { username: 'test', result: 'win' }, black: { username: 'other', result: 'checkmated' } }] } }));
    await context.route('https://www.chess.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main class="player"><a href="/member/test">test</a><time datetime="2026-12-01">1 diciembre</time><h1>Partida terminada</h1></main></body></html>' }));
    const chess = await context.newPage(); await chess.goto('https://www.chess.com/analysis/game/live/123/review?move=6');
    await expect(chess.locator('#openchess-analyze')).toHaveCount(1);
    await chess.evaluate(() => { for (let i = 0; i < 10; i++) document.body.append(document.createElement('span')); });
    await expect(chess.locator('#openchess-analyze')).toHaveCount(1);
    const pending = context.waitForEvent('page'); await chess.locator('#openchess-analyze').click(); const app = await pending;
    await expect(app.locator('#status')).toContainText(/Analysis complete|Análisis completo/, { timeout: 120000 });
    await expect(app.locator('#summary')).toBeVisible();
    await chess.evaluate(() => history.pushState({}, '', '/member/test'));
    await expect(chess.locator('#openchess-analyze')).toHaveCount(0);
    // The default package works without a web server or a published game archive.
    if (info.project.name === 'chromium') {
      const settings = await context.newPage(); await settings.goto(optionsUrl);
      await settings.locator('#app-url').fill(''); await settings.locator('button').click();
      await expect(settings.locator('#status')).toContainText(/included|incluido/);
    } else {
      await addons!.evaluate(firefoxConsole!, "browser.storage.local.remove('appUrl')");
    }
    const moveRows = [['e4', 'e5'], ['Qh5', '<span class="icon-font-chess knight"></span>c6'], ['Bc4', 'Nf6'], ['Qxf7#']]
      .map((moves, i) => `<div class="move-list-row"><span class="move-number">${i + 1}.</span>${moves.map(move => `<span class="node">${move}</span>`).join('')}</div>`).join('');
    await context.route('https://www.chess.com/play/online', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><main data-game-status="playing"><a href="/member/test">test</a><a href="/member/other">other</a>${moveRows}</main>` }));
    await chess.goto('https://www.chess.com/play/online');
    await expect(chess.locator('#openchess-analyze')).toHaveCount(0);
    await chess.locator('main').evaluate(element => element.setAttribute('data-game-status', 'finished'));
    await expect(chess.locator('#openchess-analyze')).toHaveCount(1);
    // Block the public API entirely: the rendered moves must be sufficient.
    await context.route('https://api.chess.com/**', route => route.abort());
    const embeddedPending = info.project.name === 'chromium' ? context.waitForEvent('page') : undefined;
    await chess.locator('#openchess-analyze').click();
    if (info.project.name === 'chromium') {
      const embedded = await embeddedPending!;
      await expect(embedded).toHaveURL(/chrome-extension:\/\/[^/]+\/app\/index.html/);
      await expect(embedded.locator('#status')).toContainText(/Analysis complete|Análisis completo/, { timeout: 120000 });
      await expect(embedded.locator('#summary')).toBeVisible();
    } else {
      // Firefox privileged extension pages are observed through RDP, like its options.
      await expect.poll(() => addons!.consoleForUrl('/app/index.html')).toBeTruthy();
      const appConsole = addons!.consoleForUrl('/app/index.html')!;
      let state: { status: string; error: string };
      await expect.poll(async () => {
        const result = await addons!.evaluate(appConsole, 'JSON.stringify({status:document.querySelector("#status")?.textContent,error:document.querySelector("#error")?.textContent})');
        state = JSON.parse(String(result.result));
        return state.error ? `ERROR ${state.error}` : state.status;
      }, { timeout: 120000 }).toMatch(/Analysis complete|Análisis completo|ERROR/);
      expect(state!.error).toBe('');
      expect(state!.status).toMatch(/Analysis complete|Análisis completo/);
    }
    // A just-finished game may not exist in PubAPI and the current move list may
    // be incomplete. Exercise the official Share → PGN UI with API blocked.
    if (info.project.name === 'chromium') {
      const settings = await context.newPage(); await settings.goto(optionsUrl);
      await settings.locator('#app-url').fill('http://127.0.0.1:4173/'); await settings.locator('button').click();
      await expect(settings.locator('#status')).toContainText(/Saved|Guardado/);
    } else {
      await addons!.evaluate(firefoxConsole!, "browser.storage.local.set({appUrl:'http://127.0.0.1:4173/'})");
      await expect.poll(async () => (await addons!.evaluate(firefoxConsole!, "browser.storage.local.get('appUrl').then(s=>globalThis.__shareAppUrl=s.appUrl);globalThis.__shareAppUrl")).result).toBe('http://127.0.0.1:4173/');
    }
    const sharedPgn = pgn.replace('[Site "Local"]', '[Site "Local"]\n[Link "https://www.chess.com/game/124"]');
    await context.route('https://www.chess.com/game/124', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><main><h1>Partida terminada</h1><a href="/member/test">test</a>
      <button aria-label="Compartir" onclick="document.querySelector('#share-dialog').hidden=false">Compartir</button>
      <div id="share-dialog" role="dialog" hidden><button aria-label="Cerrar" onclick="document.querySelector('#share-dialog').hidden=true">Cerrar</button><button id="tab-pgn" onclick="document.querySelector('#official-pgn').hidden=false">PGN</button><textarea id="official-pgn" hidden>${escapeHtml(sharedPgn)}</textarea></div></main>` }));
    await chess.goto('https://www.chess.com/game/124');
    await expect(chess.locator('#openchess-analyze')).toHaveCount(1);
    const sharedPending = context.waitForEvent('page');
    await chess.locator('#openchess-analyze').click();
    const sharedApp = await sharedPending;
    await expect(sharedApp.locator('#status')).toContainText(/Analysis complete|Análisis completo/, { timeout: 120000 });
    await expect(sharedApp.locator('#pgn')).toHaveValue(/\[Link "https:\/\/www.chess.com\/game\/124"\]/);
    await expect(chess.locator('#share-dialog')).toBeHidden();
    await expect(sharedApp.locator('#summary')).toBeVisible();
    await chess.locator('main').evaluate(element => element.setAttribute('data-game-status', 'playing'));
    await expect(chess.locator('#openchess-analyze')).toHaveCount(0);
  } finally { addons?.close(); await context.close(); }
});
