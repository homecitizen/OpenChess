import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const PGN = `[Event "Test"]
[Date "2026.12.10"]
[White "tester"]
[Black "rival"]
[Result "0-1"]
[TimeControl "180+2"]

1. e4 {[%clk 0:03:01]} e5 {[%clk 0:03:00]} 2. Bc4 {[%clk 0:02:55]} Nc6 {[%clk 0:02:58]} 3. Nf3 {[%clk 0:02:50]} Nf6 {[%clk 0:02:55]} 4. Ng5 {[%clk 0:02:40]} d5 {[%clk 0:02:50]} 5. exd5 {[%clk 0:02:30]} Nxd5 {[%clk 0:02:45]} 6. Nxf7 {[%clk 0:02:20]} Kxf7 {[%clk 0:02:40]} 7. Qf3+ {[%clk 0:02:10]} Ke6 {[%clk 0:02:35]} 8. Nc3 {[%clk 0:02:00]} Ncb4 {[%clk 0:02:30]} 9. a3 {[%clk 0:00:08]} Nxc2+ {[%clk 0:02:20]} 10. Kd1 {[%clk 0:00:05]} Nxa1 {[%clk 0:02:15]} 11. Nxd5 {[%clk 0:00:04]} Qxd5 {[%clk 0:02:10]} 0-1`;

test('entrena con tus errores, ejercicios por tema, progreso y apariencia', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('openchess-me', 'tester'); sessionStorage.setItem('seeded', '1'); } });
  await page.goto('/');
  await page.locator('#pgn').fill(PGN);
  await page.locator('#depth').selectOption('8');
  await page.getByRole('button', { name: 'Analizar partida', exact: true }).click();
  await expect(page.locator('#status')).toContainText('puzzles nuevos guardados en Entrenar');

  // Summary: phases, your key moments and the annotated PGN.
  await expect(page.locator('#summary .phase-row')).toHaveCount(3);
  await expect(page.locator('#summary .key-moments h3')).toHaveText('Tus momentos clave');
  await expect(page.locator('#summary .moment').first()).toContainText('9. a3');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PGN anotado' }).click();
  const pgn = await readFile(await (await download).path(), 'utf8');
  expect(pgn).toContain('[Annotator "OpenChess');
  expect(pgn).toMatch(/9\. a3 \$4/);
  expect(pgn).toContain('[%clk 0:00:08]');

  // Move detail shows the clock and a retry button.
  await page.locator('#summary .moment').first().click();
  await expect(page.locator('#move-detail .move-time')).toContainText('quedaban 0:08');
  await expect(page.locator('#move-detail .move-time')).toContainText('apuros de tiempo');
  await page.getByRole('button', { name: 'Reintentar esta jugada' }).click();
  await expect(page.locator('#puzzle-view')).toContainText('Encuentra la mejor jugada para las Blancas.');
  await expect(page.locator('#puzzle-view')).toContainText('En la partida: a3');
  await page.getByRole('button', { name: 'Ver solución' }).click();
  await expect(page.locator('#puzzle-view')).toContainText('La mejor jugada era');
  await page.getByRole('button', { name: 'Volver a la partida' }).click();
  await expect(page.locator('#position-label')).toContainText('a3');

  // Exercise hub: own puzzles plus themes recommended from the errors.
  await page.getByRole('button', { name: 'Entrenar', exact: true }).click();
  await expect(page.locator('.hub-hero .hero-number')).toHaveText('2');
  await expect(page.locator('.theme-card.recommended')).not.toHaveCount(0);
  await page.getByRole('button', { name: /Repasar tus errores/ }).click();
  await expect(page.locator('.session-dots span')).toHaveCount(2);
  await page.getByRole('button', { name: 'Pista' }).click();
  await expect(page.locator('#puzzle-view')).toContainText('Mueve tu');
  await page.getByRole('button', { name: 'Ver solución' }).click();
  await expect(page.locator('#puzzle-view')).toContainText('volverá en unos 10 minutos para repasarlo.');
  // After the puzzle the position stays playable and Stockfish answers.
  await expect(page.locator('#puzzle-view')).toContainText('Sigue jugando desde aquí');
  const box = (await page.locator('#board').boundingBox())!;
  const square = (file: number, rank: number) => page.locator('#board').click({ position: { x: (file + 0.5) * box.width / 8, y: (7 - rank + 0.5) * box.height / 8 } });
  await square(2, 3); await square(3, 4); // Bc4xd5+, legal in both puzzles
  await expect(page.locator('.explore-line')).toHaveText(/^\d+\. Bxd5\+ \S+$/, { timeout: 30000 });
  await page.getByRole('button', { name: 'Volver a la posición del puzzle' }).click();
  await expect(page.locator('.explore-line')).toHaveCount(0);
  await page.getByRole('button', { name: 'Volver a ejercicios' }).click();

  // A themed Lichess exercise, solved with the reveal and continued to the end of the session.
  await page.locator('[data-theme="fork"]').first().click();
  await expect(page.locator('#puzzle-view')).toContainText('Puzzle de Lichess');
  await expect(page.locator('.session-dots span')).toHaveCount(10);
  await expect(page.locator('#top-player')).toHaveText('Lichess');
  await page.getByRole('button', { name: 'Ver solución' }).click();
  await expect(page.getByRole('link', { name: 'Abrir en Lichess ↗' })).toHaveAttribute('href', /lichess\.org\/training\//);
  await page.screenshot({ path: `test-results/training-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Volver a ejercicios' }).click();
  await expect(page.locator('#puzzle-view')).toContainText('ejercicios por tema que fallaste');

  // Progress: one game, phases and advice.
  await page.getByRole('tab', { name: 'Mi progreso' }).click();
  await expect(page.locator('.stat-card').first()).toContainText('1');
  await expect(page.locator('.stat-bar')).toHaveCount(3);
  await expect(page.locator('#progress-view .advice li')).not.toHaveCount(0);
  // Backup: save a copy, delete everything and load it back.
  await expect(page.locator('.class-filter')).toHaveCount(0);
  const backup = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar copia' }).click();
  const copy = await readFile(await (await backup).path());
  expect(JSON.parse(copy.toString('utf8'))).toMatchObject({ app: 'openchess', kind: 'training', stores: { games: [{ me: 'tester' }] } });
  page.once('dialog', dialog => void dialog.accept());
  await page.getByRole('button', { name: 'Borrar datos de entrenamiento' }).click();
  await expect(page.locator('.stat-bar')).toHaveCount(0);
  await page.locator('#backup-import').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.locator('#error')).toContainText('no es una copia de entrenamiento');
  await page.locator('#backup-import').setInputFiles({ name: 'copy.json', mimeType: 'application/json', buffer: copy });
  await expect(page.locator('#status')).toContainText('Copia cargada');
  await expect(page.locator('.stat-bar')).toHaveCount(3);
  await page.screenshot({ path: `test-results/progress-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Entrenar', exact: true }).click();
  await expect(page.locator('#training')).toBeHidden();

  // Appearance: board colours and a lazily loaded piece set, kept after reload.
  await expect(page.locator('.board-shell')).toHaveClass(/pieces-staunton/);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--board-image'))).toMatch(/^url\(/);
  await page.getByRole('button', { name: 'Apariencia' }).click();
  await page.getByRole('radio', { name: 'Verde' }).click();
  await page.getByRole('radio', { name: 'merida' }).click();
  await page.getByRole('radio', { name: 'Oscuro' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(page.locator('.board-shell')).toHaveClass(/pieces-merida/);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('.board-shell')).toHaveClass(/pieces-merida/);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--board-image'))).toBe('none');
  const image = await page.locator('#board piece.knight.white').first().evaluate(e => getComputedStyle(e).backgroundImage);
  expect(image).toContain('data:image/svg+xml');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Entrenar', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/training-mobile-${test.info().project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('«Analizar todas» no repite partidas ya analizadas y el progreso se filtra por ritmo', async ({ page }) => {
  const game = (id: number, control: string, moves: string) => ({ url: `https://www.chess.com/game/live/${id}`, rules: 'chess', time_class: 'rapid', end_time: 1796515200 + id,
    pgn: `[Date "2026.12.1${id}"]\n[White "tester"]\n[Black "rival"]\n[Result "0-1"]\n[TimeControl "${control}"]\n\n${moves} 0-1`, white: { username: 'tester', result: 'resigned' }, black: { username: 'rival', result: 'win' } });
  const games = [game(1, '600', '1. e4 e5 2. Qh5 Nc6 3. Qxe5+ Nxe5'), game(2, '180', '1. f3 e5 2. g4 Qh4#')];
  await page.route('https://api.chess.com/pub/player/tester/games/**', route => route.fulfill({ json: route.request().url().endsWith('archives') ? { archives: ['https://api.chess.com/pub/player/tester/games/2026/12'] } : { games } }));
  await page.addInitScript(() => localStorage.setItem('openchess-me', 'tester'));
  const batch = async () => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Usuario', exact: true }).click();
    await page.locator('#username').fill('tester'); await page.locator('#load-user').click();
    await page.locator('#depth').selectOption('8');
    await page.locator('#analyze-all').click();
  };
  await batch();
  await expect(page.locator('#status')).toContainText('2 partidas analizadas (0 ya hechas)');
  // Even without the analysis cache, the saved records are enough to skip them.
  await page.locator('#help-toggle').click(); await page.locator('#clear-cache').click();
  await expect(page.locator('#status')).toContainText('Caché local borrada');
  await page.locator('#import-toggle').click();
  await expect(page.locator('#training')).toBeHidden();
  await expect(page.locator('#import-panel')).toBeVisible();
  await batch();
  await expect(page.locator('#status')).toContainText('2 partidas analizadas (2 ya hechas)');
  await expect(page.locator('.class-filter .chip')).toHaveText(['Todas · 2', 'Rápidas · 1', 'Blitz · 1']);
  await page.locator('[data-time-class="rapid"]').click();
  await expect(page.locator('[data-time-class="rapid"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.stat-card').first().locator('strong')).toHaveText('1');
  await page.screenshot({ path: `test-results/progress-filter-${test.info().project.name}.png`, fullPage: true });
});
