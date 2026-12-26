import moveSound from './sounds/move.wav?url';
import captureSound from './sounds/capture.wav?url';
import castleSound from './sounds/castle.wav?url';
import checkSound from './sounds/check.wav?url';
import successSound from './sounds/success.wav?url';
import errorSound from './sounds/error.wav?url';
import woodBoard from './boards/wood.svg?url';
// Kaneo is the default set, so it ships with the page instead of flashing cburnett first.
import './pieces/staunton.css';
/** Board colours, piece sets and sounds chosen by the user, stored in this browser. */
const KEY = 'openchess-appearance';

/** Light and dark square colours (original CSS); `wood` also draws the CC BY 4.0 texture from Kadagaden/chess-pieces. */
export const BOARDS = {
  wood: ['#d2b48c', '#7b5639'], green: ['#ebecd0', '#739552'], brown: ['#f0d9b5', '#b58863'], blue: ['#dee3e6', '#8ca2ad'], ocean: ['#d9e8f2', '#5b87a8'],
  purple: ['#e9e1f2', '#8f73b3'], coral: ['#f6e4d6', '#d4826a'], sand: ['#f3e7c9', '#c9a46b'], slate: ['#c9ccd1', '#6b7280'],
  night: ['#9ea3a8', '#3f4a54'], mint: ['#e7f3ec', '#6fae8f'],
} as const satisfies Record<string, readonly [string, string]>;
export type Board = keyof typeof BOARDS;

/** Free piece sets (licences in THIRD_PARTY_NOTICES.md). Staunton (default, CC0 shapes recoloured like a wooden tournament set) and cburnett ship with the page; the rest load on demand. */
export const PIECE_SETS = ['staunton', 'kaneo', 'cburnett', 'merida', 'chessnut', 'fantasy', 'celtic', 'spatial', 'rhosgfx', 'mpchess', 'kiwen-suwi', 'firi', 'papercut', 'totoy'] as const;
export type PieceSet = typeof PIECE_SETS[number];
const loaders: Record<Exclude<PieceSet, 'cburnett'>, () => Promise<unknown>> = {
  staunton: () => Promise.resolve(), kaneo: () => import('./pieces/kaneo.css'), merida: () => import('./pieces/merida.css'), chessnut: () => import('./pieces/chessnut.css'), fantasy: () => import('./pieces/fantasy.css'),
  celtic: () => import('./pieces/celtic.css'), spatial: () => import('./pieces/spatial.css'), rhosgfx: () => import('./pieces/rhosgfx.css'),
  mpchess: () => import('./pieces/mpchess.css'), 'kiwen-suwi': () => import('./pieces/kiwen-suwi.css'), firi: () => import('./pieces/firi.css'),
  papercut: () => import('./pieces/papercut.css'), totoy: () => import('./pieces/totoy.css'),
};

/** `auto` follows the system; the others force one side of every `light-dark()` colour in style.css. */
export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = typeof THEMES[number];

export interface Appearance { board: Board; pieces: PieceSet; sound: boolean; theme: Theme }
const DEFAULT: Appearance = { board: 'wood', pieces: 'staunton', sound: true, theme: 'auto' };

export function readAppearance(): Appearance {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Appearance>;
    return {
      board: stored.board && stored.board in BOARDS ? stored.board : DEFAULT.board,
      pieces: stored.pieces && (PIECE_SETS as readonly string[]).includes(stored.pieces) ? stored.pieces : DEFAULT.pieces,
      theme: stored.theme && (THEMES as readonly string[]).includes(stored.theme) ? stored.theme : DEFAULT.theme,
      sound: typeof stored.sound === 'boolean' ? stored.sound : DEFAULT.sound,
    };
  } catch { return { ...DEFAULT }; }
}

export async function loadPieceSet(set: PieceSet): Promise<void> { if (set !== 'cburnett') await loaders[set](); }
export function loadAllPieceSets(): Promise<unknown> { return Promise.all(PIECE_SETS.map(loadPieceSet)); }

export async function applyAppearance(value: Appearance, save = true): Promise<void> {
  const [light, dark] = BOARDS[value.board];
  const root = document.documentElement;
  if (value.theme === 'auto') delete root.dataset.scheme; else root.dataset.scheme = value.theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(meta => { meta.content = (value.theme === 'auto' ? meta.media.includes('dark') : value.theme === 'dark') ? '#000000' : '#f5f5f7'; });
  root.style.setProperty('--light-sq', light); root.style.setProperty('--dark-sq', dark);
  root.style.setProperty('--board-image', value.board === 'wood' ? `url("${woodBoard}")` : 'none');
  try { await loadPieceSet(value.pieces); } catch { /* keep the previous pieces if a chunk fails to load */ }
  // Scoped to the main board so previews of other sets (in the appearance dialog) keep their own pieces.
  const shell = document.querySelector('.board-shell');
  for (const set of PIECE_SETS) shell?.classList.toggle(`pieces-${set}`, set === value.pieces);
  current = value;
  if (save) { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* storage may be blocked */ } }
}

let current: Appearance = DEFAULT;
let audio: AudioContext | undefined;
export type Sound = 'move' | 'capture' | 'castle' | 'check' | 'success' | 'error';
/** Recorded wooden-piece sounds from PyChess (GPL-3.0-or-later), see THIRD_PARTY_NOTICES.md. */
const SOUND_URLS: Record<Sound, string> = { move: moveSound, capture: captureSound, castle: castleSound, check: checkSound, success: successSound, error: errorSound };
const VOLUME: Record<Sound, number> = { move: 0.9, capture: 0.8, castle: 0.8, check: 0.9, success: 0.45, error: 0.5 };
const buffers = new Map<Sound, Promise<AudioBuffer | undefined>>();
function buffer(context: AudioContext, kind: Sound) {
  let pending = buffers.get(kind);
  if (!pending) {
    pending = fetch(SOUND_URLS[kind]).then(response => response.arrayBuffer()).then(data => context.decodeAudioData(data)).catch(() => undefined);
    buffers.set(kind, pending);
  }
  return pending;
}
/** Plays a short sound unless muted. The files are decoded once, on first use. */
export function playSound(kind: Sound) {
  if (!current.sound) return;
  try {
    const context = audio ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    if (!buffers.size) (['move', 'capture', 'castle', 'check'] as Sound[]).forEach(name => void buffer(context, name));
    void buffer(context, kind).then(data => {
      if (!data) return;
      const source = context.createBufferSource(); const gain = context.createGain();
      source.buffer = data; gain.gain.value = VOLUME[kind];
      source.connect(gain).connect(context.destination); source.start();
    });
  } catch { /* audio unavailable */ }
}
