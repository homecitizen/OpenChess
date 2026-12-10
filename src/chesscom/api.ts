import { t } from '../i18n';
export interface PublicGame {
  url: string; pgn: string; end_time: number; time_class: string; rules: string;
  white: { username: string; rating?: number; result: string };
  black: { username: string; rating?: number; result: string };
}
const API = 'https://api.chess.com/pub';
export function validUsername(value: string): string {
  const name = value.trim();
  if (!/^[a-zA-Z0-9_-]{2,50}$/.test(name)) throw new Error(t('api.username'));
  return name.toLowerCase();
}
async function request(path: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort(signal.reason);
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${API}${path}`, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (response.status === 404) throw new Error(t('api.notFound'));
    if (response.status === 429) throw new Error(t('api.rateLimited'));
    if (!response.ok) throw new Error(t('api.status', { status: response.status }));
    return await response.json();
  } catch (error) {
    if (signal?.aborted) throw new DOMException(t('api.cancelled'), 'AbortError');
    if (controller.signal.aborted) throw new Error(t('api.timeout'));
    if (error instanceof TypeError) throw new Error(t('api.network'));
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}
export async function fetchArchives(user: string, signal?: AbortSignal): Promise<string[]> {
  const data = await request(`/player/${validUsername(user)}/games/archives`, signal) as { archives?: unknown };
  if (!Array.isArray(data.archives)) throw new Error(t('api.archives'));
  return data.archives.filter((value): value is string => typeof value === 'string' && /^https:\/\/api\.chess\.com\/pub\/player\/[a-zA-Z0-9_-]+\/games\/\d{4}\/\d{2}$/.test(value));
}
export async function fetchMonth(user: string, month: string, signal?: AbortSignal): Promise<PublicGame[]> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error(t('api.month'));
  const [year, mm] = month.split('-');
  const data = await request(`/player/${validUsername(user)}/games/${year}/${mm}`, signal) as { games?: unknown };
  if (!Array.isArray(data.games)) throw new Error(t('api.archive'));
  return data.games.filter((game): game is PublicGame => !!game && typeof game === 'object' && typeof game.pgn === 'string'
    && typeof game.url === 'string' && !!game.white?.username && !!game.black?.username && game.rules === 'chess').sort((a, b) => b.end_time - a.end_time);
}
export interface GameLink { id: string; kind: 'live' | 'daily'; url: string }
export function parseGameLink(input: string): GameLink {
  let url: URL;
  try { url = new URL(input); } catch { throw new Error(t('api.fullLink')); }
  if (!['chess.com', 'www.chess.com'].includes(url.hostname) || url.protocol !== 'https:') throw new Error(t('api.linkHost'));
  const match = /^\/(?:analysis\/)?game\/(live|daily)\/(\d+)(?:\/review)?\/?$/.exec(url.pathname) ?? /^\/(live|daily)\/game\/(\d+)\/?$/.exec(url.pathname);
  const current = /^\/(?:analysis\/)?game\/(\d+)(?:\/review)?\/?$/.exec(url.pathname);
  if (current) return { kind: 'live', id: current[1], url: `https://www.chess.com/game/live/${current[1]}` };
  if (!match) throw new Error(t('api.linkGame'));
  return { kind: match[1] as 'live' | 'daily', id: match[2], url: `https://www.chess.com/game/${match[1]}/${match[2]}` };
}
export async function fetchGameByLink(link: string, user: string, month?: string, signal?: AbortSignal, progress?: (message: string) => void): Promise<PublicGame> {
  const target = parseGameLink(link);
  if (!user.trim()) throw new Error(t('api.needUser'));
  const archives = month ? [month] : (await fetchArchives(user, signal)).reverse().map(url => url.split('/').slice(-2).join('-'));
  for (const archive of archives) {
    if (signal?.aborted) throw new DOMException(t('api.cancelled'), 'AbortError');
    progress?.(t('api.searching', { month: archive }));
    const games = await fetchMonth(user, archive, signal);
    const found = games.find(game => { try { const ref = parseGameLink(game.url); return ref.id === target.id && ref.kind === target.kind; } catch { return false; } });
    if (found) return found;
  }
  throw new Error(t('api.notYet'));
}
