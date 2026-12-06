/** Pure extraction from normally rendered links/metadata, no private APIs or page globals. */
globalThis.OpenChessContext = {
  gameLink(value) {
    try {
      const url = new URL(value);
      if (!['chess.com', 'www.chess.com'].includes(url.hostname) || url.protocol !== 'https:') return;
      const match = /^\/(?:analysis\/)?game\/(live|daily)\/(\d+)(?:\/review)?\/?$/.exec(url.pathname) ?? /^\/(live|daily)\/game\/(\d+)\/?$/.exec(url.pathname);
      if (match) return { url: `https://www.chess.com/game/${match[1]}/${match[2]}`, kind: match[1], id: match[2] };
    } catch { /* not a game page */ }
  },
  extract(doc, href) {
    let game = this.gameLink(href);
    if (!game) {
      for (const link of doc.querySelectorAll('a[href]')) {
        try { game = this.gameLink(new URL(link.getAttribute('href'), href).href); }
        catch { continue; }
        if (game) break;
      }
    }
    // Prefer player links inside visible game/player components; an arbitrary member link is only a fallback.
    const links = [...doc.querySelectorAll('[class*="player"] a[href], [data-test-element*="player"] a[href], a[href*="/member/"]')];
    const users = links.map(a => { try { return /^\/(?:member|members)\/([a-zA-Z0-9_-]+)\/?$/.exec(new URL(a.getAttribute('href'), href).pathname)?.[1]; } catch { return; } }).filter(Boolean);
    const date = doc.querySelector('time[datetime]')?.getAttribute('datetime');
    const month = date && /^\d{4}-(0[1-9]|1[0-2])/.test(date) ? date.slice(0, 7) : undefined;
    const pgn = this.renderedPgn(doc);
    if (!game && !pgn) return;
    return { url: game?.url, user: users[0], month, pgn };
  },
  finished(doc, href) {
    const page = new URL(href);
    if (!['chess.com', 'www.chess.com'].includes(page.hostname)) return false;
    if (doc.querySelector('[data-game-status="playing"], [data-game-status="active"]')) return false;
    const visible = node => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
    if ([...doc.querySelectorAll('[data-game-status="finished"], .game-over-modal-content, .game-over-component, .game-over-header-component')].some(visible)) return true;
    const controls = [...doc.querySelectorAll('button, h1, h2, [role="button"]')];
    return controls.some(node => visible(node) && /^(?:revancha|rematch|partida terminada|game over|revisión de partida|game review)$/i.test(node.textContent.trim()));
  },
  renderedPgn(doc) {
    if (!this.Chess) return;
    const pgnField = doc.querySelector('textarea[data-pgn], textarea[name="pgn"], textarea[aria-label="PGN"]');
    if (pgnField?.value) {
      try { const game = new this.Chess(); game.loadPgn(pgnField.value); if (game.history().length) return game.pgn(); } catch { /* try move rows */ }
    }
    const rows = [...doc.querySelectorAll('.move-list-row')];
    if (!rows.length) return;
    const game = new this.Chess();
    const symbols = { '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R', '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '' };
    const roles = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: '' };
    try {
      for (const [index, row] of rows.entries()) {
        const number = row.querySelector('.move-number, .move-number-component, [data-move-number]');
        if (!number || Number.parseInt(number.textContent, 10) !== index + 1) return;
        const moves = [...row.querySelectorAll('.node')];
        if (!moves.length || moves.length > 2 || (index < rows.length - 1 && moves.length !== 2)) return;
        for (const node of moves) {
          const clone = node.cloneNode(true);
          clone.querySelectorAll('.time, .clock, .move-time, .annotation').forEach(element => element.remove());
          let san = clone.textContent.trim().replace(/[♔♚♕♛♖♜♗♝♘♞♙♟]/g, symbol => symbols[symbol]).replace(/[!?]+/g, '').replace(/\s+/g, '');
          const icon = node.querySelector('[data-figurine], .icon-font-chess, [data-piece]');
          const figurine = icon?.getAttribute('data-figurine') ?? icon?.getAttribute('data-piece');
          const role = Object.keys(roles).find(role => icon?.classList.contains(role));
          const prefix = figurine?.replace(/^[wb](?=[kqrbnp]$)/i, '').toUpperCase() ?? (role ? roles[role] : '');
          if (prefix && prefix !== 'P' && !/^[KQRBN]/.test(san) && !/^(?:O|0)-/.test(san)) san = prefix + san;
          if (!/^(?:O-O(?:-O)?|0-0(?:-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/.test(san)) return;
          game.move(san);
        }
      }
      if (!game.history().length) return;
      const hasPieces = doc.querySelector('wc-chess-board .piece, chess-board .piece, .board .piece');
      if (hasPieces ? !this.matchesBoard(doc, game) : !game.isGameOver()) return;
      // DOM order often puts Black first. Use explicit colors or neutral labels.
      const nameFor = color => {
        const link = doc.querySelector(`[data-player-color="${color}"] a[href], .player-${color} a[href]`);
        if (!link) return;
        try { return /^\/(?:member|members)\/([a-zA-Z0-9_-]+)\/?$/.exec(new URL(link.getAttribute('href'), 'https://www.chess.com').pathname)?.[1]; }
        catch { return; }
      };
      game.setHeader('White', nameFor('white') ?? 'Blancas');
      game.setHeader('Black', nameFor('black') ?? 'Negras');
      game.setHeader('Event', 'Partida importada desde Chess.com');
      return game.pgn();
    } catch { return; }
  },
  matchesBoard(doc, game) {
    const board = doc.querySelector('wc-chess-board, chess-board, .board');
    if (!board) return false;
    const pieces = [...board.querySelectorAll('.piece')].filter(piece => !piece.classList.contains('ghost'));
    const expected = game.board().flat().filter(Boolean);
    if (pieces.length !== expected.length) return false;
    return expected.every(piece => {
      const square = `square-${piece.square.charCodeAt(0) - 96}${piece.square[1]}`;
      return pieces.some(node => node.classList.contains(piece.color + piece.type) && node.classList.contains(square));
    });
  },
};
