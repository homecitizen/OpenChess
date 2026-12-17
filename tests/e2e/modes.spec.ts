import { expect, test, type Page } from '@playwright/test';

const PGN = `[White "tester"]
[Black "rival"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`;

/** Clicks a square on the board with White at the bottom (file and rank from 0). */
async function square(page: Page, file: number, rank: number) {
  const box = (await page.locator('#board').boundingBox())!;
  await page.locator('#board').click({ position: { x: (file + 0.5) * box.width / 8, y: (7 - rank + 0.5) * box.height / 8 } });
}

test('repertorio de aperturas, jugar contra Stockfish y adivina la jugada', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('openchess-me', 'tester'); sessionStorage.setItem('seeded', '1'); } });
  await page.goto('/');
  await page.locator('#pgn').fill(PGN);
  await page.locator('#depth').selectOption('8');
  await page.getByRole('button', { name: 'Analizar partida', exact: true }).click();
  await expect(page.locator('#status')).toContainText('Análisis completo');

  // Guess the move on the analysed game, as White (the user's side).
  await page.getByRole('button', { name: '🎯 Adivina la jugada' }).click();
  await expect(page.locator('#guess-view')).toContainText('¿Qué jugarías con Blancas?');
  await square(page, 4, 1); await square(page, 4, 3); // e4
  await expect(page.locator('#guess-view')).toContainText('Tú: e4');
  await expect(page.locator('#guess-view')).toContainText('La misma jugada que en la partida.');
  await expect(page.locator('#guess-view')).toContainText('5 / 5 puntos');
  await page.getByRole('button', { name: 'Volver a la lista de partidas' }).click();
  await expect(page.locator('#guess-records')).toContainText('tester vs rival');

  // Opening repertoire built from the game, then drilled.
  await page.getByRole('tab', { name: 'Aperturas' }).click();
  await page.getByRole('button', { name: 'Crear mi repertorio desde mis partidas' }).click();
  await expect(page.locator('#openings-view')).toContainText('jugadas añadidas a tu repertorio');
  await expect(page.locator('#openings-view')).toContainText('Tu jugada de repertorio aquí: ★ e4');
  await page.locator('[data-go="e2e4"]').click();
  await page.locator('[data-go="e7e5"]').click();
  await expect(page.locator('.rep-opening')).toContainText("King's Pawn Game");
  await expect(page.locator('#openings-view')).toContainText('Tu jugada de repertorio aquí');
  await page.locator('#rep-start').click();
  await page.getByRole('button', { name: /Practicar repertorio/ }).click();
  await expect(page.locator('#openings-view')).toContainText('Juega tu jugada de repertorio.');
  await square(page, 4, 1); await square(page, 4, 3);
  await expect(page.locator('#openings-view')).toContainText('¡Correcto! e4 es tu jugada.');
  await page.getByRole('button', { name: 'Volver al árbol' }).click();

  // A game against Stockfish at level 1, then analysed.
  await page.getByRole('tab', { name: 'Jugar' }).click();
  await page.locator('#play-level').fill('1');
  await expect(page.locator('#play-level-label')).toHaveText('Nivel 1 · ~600 Elo');
  await page.getByRole('radio', { name: /Blancas/ }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await square(page, 4, 1); await square(page, 4, 3);
  await expect(page.locator('.play-moves')).toHaveText(/^1\. e4 \S+$/, { timeout: 30000 });
  await expect(page.locator('#play-view')).toContainText('Te toca mover.');
  await page.getByRole('button', { name: 'Parar y analizar lo jugado' }).click();
  await expect(page.locator('#status')).toContainText('Análisis completo');
  await expect(page.locator('#top-player')).toContainText('Stockfish');

  // From any reviewed position, play it out against Stockfish.
  await page.getByRole('tab', { name: 'Jugadas' }).click();
  await page.locator('#move-list [data-ply="1"]').click();
  await page.getByRole('button', { name: '♟ Jugar desde aquí contra Stockfish' }).click();
  await expect(page.locator('#play-view')).toContainText('Empiezas desde la posición tras');
  expect(errors).toEqual([]);
});
