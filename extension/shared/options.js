const api = globalThis.browser ?? chrome;
const msg = (key, fallback) => { try { return api.i18n?.getMessage(key) || fallback; } catch { return fallback; } };
document.documentElement.lang = api.i18n?.getUILanguage?.().split('-')[0] === 'es' ? 'es' : 'en';
for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = msg(element.dataset.i18n, element.textContent);
for (const element of document.querySelectorAll('[data-i18n-placeholder]')) element.placeholder = msg(element.dataset.i18nPlaceholder, element.placeholder);
const input = document.querySelector('#app-url');
api.storage.local.get('appUrl').then(({ appUrl }) => { input.value = appUrl ?? ''; });
document.querySelector('#settings').addEventListener('submit', async event => {
  event.preventDefault(); const status = document.querySelector('#status');
  try {
    if (!input.value.trim()) {
      await api.storage.local.remove('appUrl');
      status.textContent = msg('savedIncluded', 'Saved. The OpenChess app included in the extension will open. You can now analyze with one click.');
      return;
    }
    const url = new URL(input.value.trim());
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error(msg('errorUrlScheme', 'Use an HTTPS or localhost URL.'));
    if (url.username || url.password) throw new Error(msg('errorUrlCredentials', 'The URL must not contain credentials.'));
    url.hash = ''; url.search = ''; await api.storage.local.set({ appUrl: url.href });
    status.textContent = msg('savedCustom', 'Saved. Open a finished chess.com game and press “Analyze free”.');
  } catch (error) { status.textContent = error instanceof TypeError || !error.message ? msg('errorUrlInvalid', 'Enter a valid URL.') : error.message; }
});
