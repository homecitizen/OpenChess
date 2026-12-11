const api = globalThis.browser ?? chrome;
const msg = (key, fallback) => { try { return api.i18n?.getMessage(key) || fallback; } catch { return fallback; } };
function safeTarget(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error(msg('errorUrlScheme', 'Use an HTTPS or localhost URL.'));
  if (url.username || url.password) throw new Error(msg('errorUrlCredentials', 'The URL must not contain credentials.'));
  url.hash = ''; url.search = ''; return url;
}
async function openAnalysis(message, sender) {
  if (!sender.tab?.url || !/^https:\/\/(?:www\.)?chess\.com\//.test(sender.tab.url)) return { error: msg('errorOrigin', 'Origin not allowed') };
  const payload = message.payload;
  if (!payload) return { error: msg('errorGame', 'Invalid game') };
  const pgn = typeof payload.pgn === 'string' && payload.pgn.length <= 100000 ? payload.pgn.trim() : '';
  let url;
  if (payload.url) {
    url = new URL(payload.url);
    if (url.protocol !== 'https:' || url.username || url.password || !['chess.com', 'www.chess.com'].includes(url.hostname) || !/^\/game\/(live|daily)\/\d+$/.test(url.pathname)) return { error: msg('errorLink', 'Invalid link') };
  }
  if (!url && !pgn) return { error: msg('errorNoMoves', 'Could not read the moves of this game') };
  const { appUrl } = await api.storage.local.get('appUrl');
  const target = appUrl ? safeTarget(appUrl) : new URL(api.runtime.getURL('app/index.html'));
  const params = new URLSearchParams();
  if (pgn) params.set('pgn', pgn);
  else params.set('url', url.href);
  if (typeof payload.user === 'string' && /^[a-zA-Z0-9_-]{2,50}$/.test(payload.user)) params.set('user', payload.user);
  if (typeof payload.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(payload.month)) params.set('month', payload.month);
  if (payload.orientation === 'white' || payload.orientation === 'black') params.set('orientation', payload.orientation);
  target.hash = params.toString();
  await api.tabs.create({ url: target.href }); return { ok: true };
}
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'OPEN_ANALYSIS') return false;
  openAnalysis(message, sender).then(sendResponse, error => sendResponse({ error: error.message }));
  return true;
});
api.action.onClicked.addListener(() => { void api.runtime.openOptionsPage(); });
