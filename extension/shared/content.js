globalThis.startOpenChess = () => {
  const api = globalThis.browser ?? chrome;
  const label = '♞  Analyze free';
  const msg = (key, fallback) => { try { return api.i18n?.getMessage(key) || fallback; } catch { return fallback; } };
  const buttonText = () => msg('analyzeButton', label);
  let button;
  let lastUrl = '';
  function update() {
    const finished = globalThis.OpenChessContext.finished(document, location.href);
    const context = finished && globalThis.OpenChessContext.extract(document, location.href);
    if (!context) { button?.remove(); button = undefined; return; }
    if (button?.isConnected && lastUrl === location.href) return;
    lastUrl = location.href;
    if (!button?.isConnected) {
      button = document.createElement('button'); button.id = 'openchess-analyze';
      button.type = 'button'; button.textContent = buttonText();
      button.title = msg('analyzeButtonTitle', 'Open this game in OpenChess (independent tool)');
      button.setAttribute('aria-label', msg('analyzeButtonLabel', 'Analyze free with OpenChess'));
      Object.assign(button.style, { position: 'fixed', bottom: '24px', right: '24px', zIndex: '2147483000', padding: '13px 20px', borderRadius: '9px', border: '1px solid #72956a', background: '#b9ec91', color: '#1e321c', font: 'bold 14px system-ui,sans-serif', boxShadow: '0 4px 24px #0005', cursor: 'pointer' });
      button.addEventListener('click', async () => {
        if (!globalThis.OpenChessContext.finished(document, location.href)) return;
        const href = location.href;
        const clicked = button;
        clicked.disabled = true;
        try {
          clicked.textContent = msg('readingGame', 'Reading game…');
          const payload = await globalThis.OpenChessContext.exportContext(document, href);
          if (!payload || location.href !== href || !globalThis.OpenChessContext.finished(document, href)) throw new Error('Partida cambiada');
          const response = await api.runtime.sendMessage({ type: 'OPEN_ANALYSIS', payload });
          if (response?.error) { clicked.textContent = response.error; setTimeout(() => { if (clicked.isConnected) clicked.textContent = buttonText(); }, 6000); }
          else clicked.textContent = buttonText();
        } catch { clicked.textContent = msg('reloadPage', 'Reload the page to use OpenChess'); }
        finally { clicked.disabled = false; }
      });
      document.body.append(button);
    }
  }
  let queued = false;
  const observer = new MutationObserver(() => { if (!queued) { queued = true; setTimeout(() => { queued = false; update(); }, 500); } });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-game-status', 'class'] });
  window.addEventListener('popstate', update);
  // pushState does not emit popstate; detect SPA URL changes without injecting page scripts.
  setInterval(() => { if (lastUrl !== location.href) update(); }, 1500);
  update();
};
