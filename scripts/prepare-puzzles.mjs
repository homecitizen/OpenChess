// Builds src/data/puzzles.json: a small, theme-balanced selection of the Lichess puzzle database (CC0).
// The database is sorted by PuzzleId (effectively random), so only the beginning of the stream is read
// and the download is cancelled as soon as every theme has enough well-rated puzzles.
// Usage: node scripts/prepare-puzzles.mjs
import { createZstdDecompress } from 'node:zlib';
import { writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';

const URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
/** Lichess theme keys offered for training, grouped as they appear in the app. */
export const THEMES = ['hangingPiece', 'trappedPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'deflection', 'attraction',
  'sacrifice', 'mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate', 'exposedKing', 'kingsideAttack', 'defensiveMove', 'quietMove',
  'opening', 'middlegame', 'endgame', 'rookEndgame', 'pawnEndgame', 'promotion', 'zugzwang', 'short'];
const BANDS = [[400, 1000], [1000, 1400], [1400, 1800], [1800, 2200], [2200, 3000]];
const PER_BAND = 24;
/** Rare themes (smothered mate, zugzwang…) may never fill every band: stop reading after this many rows. */
const MAX_ROWS = 900_000;
const need = new Map(THEMES.map(theme => [theme, BANDS.map(() => PER_BAND)]));
const remaining = () => [...need.values()].reduce((sum, bands) => sum + bands.reduce((a, b) => a + b, 0), 0);

const controller = new AbortController();
const response = await fetch(URL, { signal: controller.signal });
if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
const lastModified = response.headers.get('last-modified');
const download = Readable.fromWeb(response.body); const decompress = createZstdDecompress();
// Cancelling the download on purpose makes both streams error: that is the expected end.
download.on('error', () => {}); decompress.on('error', () => {});
const lines = createInterface({ input: download.pipe(decompress), crlfDelay: Infinity });
const puzzles = []; let read = 0;
try {
  for await (const line of lines) {
    if (!read++) continue; // header
    if (read > MAX_ROWS) break;
    const [id, fen, moves, rating, deviation, popularity, plays, themes] = line.split(',');
    const r = Number(rating);
    if (Number(deviation) > 85 || Number(popularity) < 85 || Number(plays) < 300) continue;
    const list = themes.split(' ');
    const band = BANDS.findIndex(([min, max]) => r >= min && r < max);
    if (band < 0) continue;
    // Each puzzle fills one slot: the theme of its own that still needs the most puzzles in this band.
    const theme = list.filter(t => need.get(t)?.[band]).sort((a, b) => need.get(b)[band] - need.get(a)[band])[0];
    if (!theme) continue;
    need.get(theme)[band]--;
    puzzles.push([id, fen, moves, r, list.filter(t => THEMES.includes(t)).join(' ')]);
    if (!remaining()) break;
  }
} finally { lines.close(); controller.abort(); download.destroy(); decompress.destroy(); }
puzzles.sort((a, b) => a[0].localeCompare(b[0]));
await writeFile(new globalThis.URL('../src/data/puzzles.json', import.meta.url), JSON.stringify(puzzles));
await writeFile(new globalThis.URL('../src/data/puzzles-source.json', import.meta.url), JSON.stringify({
  source: URL, license: 'CC0-1.0', lastModified, rowsRead: read - 1, selected: puzzles.length,
  criteria: { maxRatingDeviation: 85, minPopularity: 85, minPlays: 300, bands: BANDS, perThemeAndBand: PER_BAND },
  missing: Object.fromEntries([...need].filter(([, bands]) => bands.some(Boolean))),
  format: '[PuzzleId, FEN before the opponent move, UCI moves (first is the opponent move), Rating, themes]',
}, null, 2) + '\n');
console.log(`Read ${read - 1} rows, kept ${puzzles.length} puzzles.`);
