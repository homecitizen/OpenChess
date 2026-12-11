import { t } from '../i18n';
export interface ImportPayload { url?: string; user?: string; month?: string; pgn?: string; orientation?: 'white' | 'black' }
export function readImport(hash: string): ImportPayload {
  if (hash.length > 700000) throw new Error(t('import.hashTooLong'));
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const payload: ImportPayload = {};
  for (const key of ['url', 'user', 'month', 'pgn'] as const) { const value = params.get(key); if (value) payload[key] = value; }
  const orientation = params.get('orientation');
  if (orientation === 'white' || orientation === 'black') payload.orientation = orientation;
  return payload;
}
export function makeBookmarklet(appUrl: string, notOnChessCom = t('bookmarklet.openGame')): string {
  const target = new URL(appUrl); target.search = ''; target.hash = '';
  // Only uses visible, rendered links. Imports via the documented public API in the app.
  return `javascript:(()=>{if(!/(^|\\.)chess\\.com$/.test(location.hostname)){alert(${JSON.stringify(notOnChessCom)});return}const a=[...document.querySelectorAll('a[href]')].map(e=>e.getAttribute('href')).find(h=>/^\\/(?:member|members)\\/[^/]+\\/?$/.test(h));const p=new URLSearchParams({url:location.href});if(a)p.set('user',a.split('/')[2]);window.open(${JSON.stringify(target.href)}+'#'+p.toString(),'_blank','noopener')})()`;
}
