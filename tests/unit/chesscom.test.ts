import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchArchives, fetchGameByLink, fetchMonth, parseGameLink } from '../../src/chesscom/api';
import { readImport, makeBookmarklet } from '../../src/chesscom/share';
afterEach(() => vi.unstubAllGlobals());
describe('importación chess.com', () => {
  it('admite enlaces de partida/análisis y bloquea otros hosts', () => {
    expect(parseGameLink('https://www.chess.com/analysis/game/live/123?tab=review').id).toBe('123');
    expect(parseGameLink('https://www.chess.com/live/game/123').kind).toBe('live');
    expect(parseGameLink('https://www.chess.com/game/123').url).toBe('https://www.chess.com/game/live/123');
    expect(parseGameLink('https://www.chess.com/analysis/game/live/123/review').id).toBe('123');
    expect(() => parseGameLink('https://chess.com.evil.test/game/live/123')).toThrow();
    expect(() => parseGameLink('javascript:alert(1)')).toThrow();
  });
  it('busca en archivos públicos y conserva PGN', async () => {
    const pgn = '1. e4 e5 *';
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ archives: ['https://api.chess.com/pub/player/test/games/2026/12'] }))
      .mockResolvedValueOnce(Response.json({ games: [{ pgn, url: 'https://www.chess.com/game/123', rules: 'chess', white: { username: 'test' }, black: { username: 'other' }, end_time: 5 }] }));
    vi.stubGlobal('fetch', fetch);
    expect((await fetchGameByLink('https://www.chess.com/game/live/123', 'test')).pgn).toBe(pgn);
    expect(fetch.mock.calls[1][0]).toBe('https://api.chess.com/pub/player/test/games/2026/12');
  });
  it('muestra errores útiles de API y enlaces sin contexto', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 429 })));
    await expect(fetchMonth('test', '2026-12')).rejects.toThrow('rate-limited');
    await expect(fetchArchives('!!')).rejects.toThrow('username');
    await expect(fetchGameByLink('https://www.chess.com/game/live/1', '')).rejects.toThrow('public API');
  });
  it('importa por fragmento sin tratar contenido como HTML', () => {
    expect(readImport('#pgn=1.+e4+e5+*&user=test').pgn).toBe('1. e4 e5 *');
    expect(readImport('#pgn=1.+e4+*&orientation=black').orientation).toBe('black');
    expect(readImport('#pgn=1.+e4+*&orientation=sideways').orientation).toBeUndefined();
    expect(makeBookmarklet('https://example.org/chess/')).toContain('https://example.org/chess/');
  });
});
