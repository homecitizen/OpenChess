import { Chess } from 'chess.js';
import { writeFile } from 'node:fs/promises';
import { prepareOpenings } from './prepare-openings.mjs';

// Reproduce with OPENINGS_REVISION=<sha>. The checked-in JSON needs no network at build/runtime.
let revision = process.env.OPENINGS_REVISION;
if (!revision) {
  const response = await fetch('https://api.github.com/repos/lichess-org/chess-openings/commits/master', { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw new Error(`GitHub: ${response.status}`);
  revision = (await response.json()).sha;
}
if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid opening dataset revision');
const root = `https://raw.githubusercontent.com/lichess-org/chess-openings/${revision}`;
const files = await Promise.all(['a', 'b', 'c', 'd', 'e'].map(async letter => {
  const response = await fetch(`${root}/${letter}.tsv`);
  if (!response.ok) throw new Error(`Opening data: ${response.status}`);
  return response.text();
}));
const entries = files.flatMap(file => file.trim().split('\n').slice(1).map(row => {
  const [eco, name, pgn] = row.trim().split('\t');
  return { eco, name, moves: pgn.replace(/\d+\.(?:\.\.)?/g, '').trim().split(/\s+/) };
})).sort((a, b) => a.moves.length - b.moves.length || a.name.length - b.name.length || a.name.localeCompare(b.name));
const key = fen => fen.split(' ').slice(0, 4).join(' ');
const exact = new Map();
for (const entry of entries) {
  const chess = new Chess();
  for (const move of entry.moves) chess.move(move);
  const fen = key(chess.fen());
  if (!exact.has(fen)) exact.set(fen, { eco: entry.eco, name: entry.name });
}
const positions = new Map(exact);
for (const entry of entries) {
  const chess = new Chess(); let parent;
  for (const move of entry.moves) {
    chess.move(move); const fen = key(chess.fen());
    parent = exact.get(fen) ?? parent;
    if (!positions.has(fen) && parent) positions.set(fen, parent);
  }
}
const license = await fetch(`${root}/COPYING.txt`);
if (!license.ok) throw new Error('Opening license unavailable');
await writeFile('src/data/ECO-LICENSE.txt', await license.text());
await writeFile('src/data/eco.json', JSON.stringify([...positions].map(([fen, opening]) => ({ fen, ...opening }))) + '\n');
await writeFile('src/data/eco-source.json', JSON.stringify({ repository: 'https://github.com/lichess-org/chess-openings', revision, license: 'CC0-1.0', entries: entries.length, positions: positions.size }, null, 2) + '\n');
await prepareOpenings();
console.log(`ECO: ${entries.length} openings, ${positions.size} positions, revision ${revision}`);
