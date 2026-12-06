const api = globalThis.browser ?? chrome;
function safeTarget(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('Configura una URL HTTPS o localhost.');
  if (url.username || url.password) throw new Error('La URL no debe contener credenciales.');
  url.hash = ''; url.search = ''; return url;
}
async function openAnalysis(message, sender) {
  if (!sender.tab?.url || !/^https:\/\/(?:www\.)?chess\.com\//.test(sender.tab.url)) return { error: 'Origen no admitido' };
  const payload = message.payload;
  if (!payload || typeof payload.url !== 'string' || payload.url.length > 200) return { error: 'Enlace no válido' };
  const url = new URL(payload.url);
  if (url.protocol !== 'https:' || url.username || url.password || !['chess.com', 'www.chess.com'].includes(url.hostname) || !/^\/game\/(live|daily)\/\d+$/.test(url.pathname)) return { error: 'Enlace no válido' };
  const { appUrl } = await api.storage.local.get('appUrl');
  if (!appUrl) { await api.runtime.openOptionsPage(); return { error: 'Configura la URL de tu app y vuelve a pulsar' }; }
  const target = safeTarget(appUrl);
  const params = new URLSearchParams({ url: url.href });
  if (typeof payload.user === 'string' && /^[a-zA-Z0-9_-]{2,50}$/.test(payload.user)) params.set('user', payload.user);
  if (typeof payload.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(payload.month)) params.set('month', payload.month);
  target.hash = params.toString();
  await api.tabs.create({ url: target.href }); return { ok: true };
}
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'OPEN_ANALYSIS') return false;
  openAnalysis(message, sender).then(sendResponse, error => sendResponse({ error: error.message }));
  return true;
});
api.runtime.onInstalled.addListener(() => { void api.storage.local.get('appUrl').then(({ appUrl }) => { if (!appUrl) return api.runtime.openOptionsPage(); }); });
api.action.onClicked.addListener(() => { void api.runtime.openOptionsPage(); });
