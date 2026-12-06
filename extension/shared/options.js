const api = globalThis.browser ?? chrome;
const input = document.querySelector('#app-url');
api.storage.local.get('appUrl').then(({ appUrl }) => { input.value = appUrl ?? ''; });
document.querySelector('#settings').addEventListener('submit', async event => {
  event.preventDefault(); const status = document.querySelector('#status');
  try {
    if (!input.value.trim()) {
      await api.storage.local.remove('appUrl');
      status.textContent = 'Guardado. Se abrirá OpenChess incluido en la extensión. Ya puedes analizar con un clic.';
      return;
    }
    const url = new URL(input.value.trim());
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('Usa HTTPS o localhost para desarrollo.');
    if (url.username || url.password) throw new Error('La URL no debe contener credenciales.');
    url.hash = ''; url.search = ''; await api.storage.local.set({ appUrl: url.href });
    status.textContent = 'Guardado. Abre una partida terminada de chess.com y pulsa «Analizar gratis».';
  } catch (error) { status.textContent = error.message || 'Introduce una URL válida.'; }
});
