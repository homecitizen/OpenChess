import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { Chess } from 'chess.js';
const source = readFileSync('extension/shared/background.js', 'utf8');

it('reconoce el enlace de revisión nativa y conserva un ID canónico estricto', () => {
  const context = vm.createContext({ URL });
  vm.runInContext(readFileSync('extension/shared/context.js', 'utf8'), context);
  const link = (url: string) => vm.runInContext(`OpenChessContext.gameLink(${JSON.stringify(url)})`, context);
  expect(link('https://www.chess.com/analysis/game/live/123/review?move=66')).toEqual({ url: 'https://www.chess.com/game/live/123', kind: 'live', id: '123' });
  expect(link('https://www.chess.com/game/123')).toEqual({ url: 'https://www.chess.com/game/live/123', kind: 'live', id: '123' });
  expect(link('https://evil.test/analysis/game/live/123/review')).toBeUndefined();
  expect(link('https://www.chess.com/analysis/game/live/123/review/extra')).toBeUndefined();
});

it('valida el PGN oficial de una partida terminada y rechaza otro ID, texto inválido o campos ocultos', () => {
  const context = vm.createContext({ URL, getComputedStyle: () => ({ visibility: 'visible' }) });
  vm.runInContext(readFileSync('extension/shared/context.js', 'utf8'), context);
  context.OpenChessContext.Chess = Chess;
  const pgn = '[Event "Live Chess"]\n[Result "1-0"]\n[Link "https://www.chess.com/game/123"]\n\n1. e4 e5 2. Nf3 Nc6 1-0';
  context.doc = { querySelectorAll: () => [{ value: pgn, getClientRects: () => [1] }] };
  expect(vm.runInContext('OpenChessContext.exportedPgn(doc,"https://www.chess.com/game/123")', context)).toContain('Nf3 Nc6');
  expect(vm.runInContext('OpenChessContext.exportedPgn(doc,"https://www.chess.com/game/124")', context)).toBeUndefined();
  context.doc = { querySelectorAll: () => [{ value: pgn, getClientRects: () => [] }] };
  expect(vm.runInContext('OpenChessContext.exportedPgn(doc,"https://www.chess.com/game/123")', context)).toBeUndefined();
  context.doc = { querySelectorAll: () => [{ value: '[Event "Live Chess"]\n\n1. Ke9 *', getClientRects: () => [1] }] };
  expect(vm.runInContext('OpenChessContext.exportedPgn(doc,"https://www.chess.com/game/123")', context)).toBeUndefined();
});
describe('background MV3 Chrome y Firefox', () => {
  for (const browser of ['chrome', 'browser']) {
    it(`valida origen y abre importación ${browser}`, async () => {
      let listener: (message: unknown, sender: unknown, respond: (value: unknown) => void) => boolean;
      const create = vi.fn().mockResolvedValue({}); const options = vi.fn().mockResolvedValue(undefined);
      const api = { runtime: { getURL: (path: string) => `chrome-extension://test/${path}`, onMessage: { addListener: (fn: typeof listener) => { listener = fn; } }, onInstalled: { addListener: vi.fn() }, openOptionsPage: options },
        storage: { local: { get: vi.fn().mockResolvedValue({ appUrl: 'https://example.com/chess/' }) } }, tabs: { create }, action: { onClicked: { addListener: vi.fn() } } };
      vm.runInNewContext(source, { [browser]: api, URL, URLSearchParams });
      const send = (payload: unknown, sender = { tab: { url: 'https://www.chess.com/game/live/123' } }) => new Promise(resolve => listener({ type: 'OPEN_ANALYSIS', payload }, sender, resolve));
      expect(await send({ url: 'https://www.chess.com/game/live/123', user: 'test', month: '2026-12' })).toEqual({ ok: true });
      expect(create).toHaveBeenCalledWith({ url: 'https://example.com/chess/#url=https%3A%2F%2Fwww.chess.com%2Fgame%2Flive%2F123&user=test&month=2026-12' });
      expect(await send({ url: 'https://evil.test/game/live/123' })).toEqual({ error: 'Invalid link' });
      expect(await send({ url: 'https://www.chess.com/game/live/123' }, { tab: { url: 'https://evil.test/' } })).toEqual({ error: 'Origin not allowed' });
      api.storage.local.get.mockResolvedValue({ appUrl: '' });
      expect(await send({ pgn: '1. e4 e5 *' })).toEqual({ ok: true });
      expect(create).toHaveBeenLastCalledWith({ url: 'chrome-extension://test/app/index.html#pgn=1.+e4+e5+*' });
      expect(await send({ pgn: '1. e4 e5 *', orientation: 'black' })).toEqual({ ok: true });
      expect(create).toHaveBeenLastCalledWith({ url: 'chrome-extension://test/app/index.html#pgn=1.+e4+e5+*&orientation=black' });
      expect(await send({ pgn: '1. e4 e5 *', orientation: 'evil' })).toEqual({ ok: true });
      expect(create).toHaveBeenLastCalledWith({ url: 'chrome-extension://test/app/index.html#pgn=1.+e4+e5+*' });
    });
  }
});
