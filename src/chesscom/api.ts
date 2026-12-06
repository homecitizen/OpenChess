export interface PublicGame {
  url: string; pgn: string; end_time: number; time_class: string; rules: string;
  white: { username: string; rating?: number; result: string };
  black: { username: string; rating?: number; result: string };
}
const API = 'https://api.chess.com/pub';
export function validUsername(value: string): string {
  const name = value.trim();
  if (!/^[a-zA-Z0-9_-]{2,50}$/.test(name)) throw new Error('Introduce un usuario de chess.com válido (2–50 letras, números, guiones).');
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
    if (response.status === 404) throw new Error('No se encuentra ese usuario o archivo de partidas.');
    if (response.status === 429) throw new Error('chess.com ha limitado las consultas. Espera un minuto y vuelve a intentarlo.');
    if (!response.ok) throw new Error(`chess.com respondió con un error (${response.status}).`);
    return await response.json();
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Importación cancelada', 'AbortError');
    if (controller.signal.aborted) throw new Error('chess.com tardó demasiado. Vuelve a intentarlo o pega el PGN.');
    if (error instanceof TypeError) throw new Error('No se pudo conectar con chess.com. Revisa la conexión o pega el PGN exportado.');
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}
export async function fetchArchives(user: string, signal?: AbortSignal): Promise<string[]> {
  const data = await request(`/player/${validUsername(user)}/games/archives`, signal) as { archives?: unknown };
  if (!Array.isArray(data.archives)) throw new Error('La API no devolvió un listado de meses válido.');
  return data.archives.filter((value): value is string => typeof value === 'string' && /^https:\/\/api\.chess\.com\/pub\/player\/[a-zA-Z0-9_-]+\/games\/\d{4}\/\d{2}$/.test(value));
}
export async function fetchMonth(user: string, month: string, signal?: AbortSignal): Promise<PublicGame[]> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Elige un mes válido.');
  const [year, mm] = month.split('-');
  const data = await request(`/player/${validUsername(user)}/games/${year}/${mm}`, signal) as { games?: unknown };
  if (!Array.isArray(data.games)) throw new Error('La API devolvió un archivo inválido.');
  return data.games.filter((game): game is PublicGame => !!game && typeof game === 'object' && typeof game.pgn === 'string'
    && typeof game.url === 'string' && !!game.white?.username && !!game.black?.username && game.rules === 'chess').sort((a, b) => b.end_time - a.end_time);
}
export interface GameLink { id: string; kind: 'live' | 'daily'; url: string }
export function parseGameLink(input: string): GameLink {
  let url: URL;
  try { url = new URL(input); } catch { throw new Error('Pega un enlace completo de una partida de chess.com.'); }
  if (!['chess.com', 'www.chess.com'].includes(url.hostname) || url.protocol !== 'https:') throw new Error('El enlace debe ser https://www.chess.com/game/live/… o /game/daily/…');
  const match = /^\/(?:analysis\/)?game\/(live|daily)\/(\d+)(?:\/review)?\/?$/.exec(url.pathname) ?? /^\/(live|daily)\/game\/(\d+)\/?$/.exec(url.pathname);
  const current = /^\/(?:analysis\/)?game\/(\d+)(?:\/review)?\/?$/.exec(url.pathname);
  if (current) return { kind: 'live', id: current[1], url: `https://www.chess.com/game/live/${current[1]}` };
  if (!match) throw new Error('El enlace no identifica una partida. Abre una partida terminada y copia su enlace.');
  return { kind: match[1] as 'live' | 'daily', id: match[2], url: `https://www.chess.com/game/${match[1]}/${match[2]}` };
}
export async function fetchGameByLink(link: string, user: string, month?: string, signal?: AbortSignal, progress?: (message: string) => void): Promise<PublicGame> {
  const target = parseGameLink(link);
  if (!user.trim()) throw new Error('La API pública no busca por ID. Añade el usuario de uno de los jugadores para localizar el enlace en sus archivos, o pega el PGN.');
  const archives = month ? [month] : (await fetchArchives(user, signal)).reverse().map(url => url.split('/').slice(-2).join('-'));
  for (const archive of archives) {
    if (signal?.aborted) throw new DOMException('Importación cancelada', 'AbortError');
    progress?.(`Buscando la partida en ${archive}…`);
    const games = await fetchMonth(user, archive, signal);
    const found = games.find(game => { try { const ref = parseGameLink(game.url); return ref.id === target.id && ref.kind === target.kind; } catch { return false; } });
    if (found) return found;
  }
  throw new Error('La partida todavía no aparece en los archivos públicos consultados. Si usas la extensión, vuelve a la partida terminada de Chess.com y pulsa «Analizar gratis»: intentará leer Compartir → PGN directamente. También puedes copiar ese PGN y pegarlo aquí.');
}
