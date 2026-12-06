/** Pure extraction from normally rendered links/metadata, no private APIs or page globals. */
globalThis.OpenChessContext = {
  gameLink(value) {
    try {
      const url = new URL(value);
      if (!['chess.com', 'www.chess.com'].includes(url.hostname) || url.protocol !== 'https:') return;
      const match = /^\/(?:analysis\/)?game\/(live|daily)\/(\d+)\/?$/.exec(url.pathname) ?? /^\/(live|daily)\/game\/(\d+)\/?$/.exec(url.pathname);
      if (match) return { url: `https://www.chess.com/game/${match[1]}/${match[2]}`, kind: match[1], id: match[2] };
    } catch { /* not a game page */ }
  },
  extract(doc, href) {
    const game = this.gameLink(href);
    if (!game) return;
    // Prefer player links inside visible game/player components; an arbitrary member link is only a fallback.
    const links = [...doc.querySelectorAll('[class*="player"] a[href], [data-test-element*="player"] a[href], a[href*="/member/"]')];
    const users = links.map(a => { try { return /^\/(?:member|members)\/([a-zA-Z0-9_-]+)\/?$/.exec(new URL(a.getAttribute('href'), href).pathname)?.[1]; } catch { return; } }).filter(Boolean);
    const date = doc.querySelector('time[datetime]')?.getAttribute('datetime');
    const month = date && /^\d{4}-(0[1-9]|1[0-2])/.test(date) ? date.slice(0, 7) : undefined;
    return { url: game.url, user: users[0], month };
  },
};
