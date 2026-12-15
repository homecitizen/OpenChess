// Downloads freely licensed piece sets from lichess-org/lila (pinned commit) and writes one CSS file per set,
// with the SVGs inlined as data URIs, so the app works offline and inside the extensions.
// Licences per set: see THIRD_PARTY_NOTICES.md. Usage: node scripts/prepare-pieces.mjs
import { mkdir, writeFile } from 'node:fs/promises';

const REVISION = process.env.LILA_REVISION ?? '53953fcd5d9881193286eec0be9c98bd02413464';
export const SETS = ['merida', 'chessnut', 'fantasy', 'celtic', 'spatial', 'rhosgfx', 'mpchess', 'kiwen-suwi', 'firi', 'papercut', 'totoy'];
const ROLES = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
/** Kaneo (inspired by chess.com's Neo) and its wood board come from Kadagaden/chess-pieces, CC BY 4.0. */
const KANEO_REVISION = process.env.KANEO_REVISION ?? 'b035b0cc6a68e9fb99c872c8fe073c3ae3eba8a0';
const KANEO = `https://raw.githubusercontent.com/Kadagaden/chess-pieces/${KANEO_REVISION}`;
const out = new URL('../src/ui/pieces/', import.meta.url);
await mkdir(out, { recursive: true });
for (const set of [...SETS, 'kaneo']) {
  const rules = [];
  for (const color of ['w', 'b']) for (const [letter, role] of Object.entries(ROLES)) {
    const url = set === 'kaneo' ? `${KANEO}/chess_kaneo/${color}${letter}.svg` : `https://raw.githubusercontent.com/lichess-org/lila/${REVISION}/public/piece/${set}/${color}${letter}.svg`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const svg = Buffer.from(await response.arrayBuffer()).toString('base64');
    rules.push(`.pieces-${set.toLowerCase()} .cg-wrap piece.${role}.${color === 'w' ? 'white' : 'black'}{background-image:url('data:image/svg+xml;base64,${svg}')}`);
  }
  const origin = set === 'kaneo' ? `Kadagaden/chess-pieces@${KANEO_REVISION}` : `lichess-org/lila@${REVISION}`;
  await writeFile(new URL(`${set.toLowerCase()}.css`, out), `/* ${set} piece set from ${origin}. Licence: THIRD_PARTY_NOTICES.md */\n${rules.join('\n')}\n`);
  console.log(`${set}: ${rules.length} pieces`);
}
const board = await fetch(`${KANEO}/boards/8x8_wood.svg`);
if (!board.ok) throw new Error(`wood board: HTTP ${board.status}`);
await mkdir(new URL('../src/ui/boards/', import.meta.url), { recursive: true });
// Drop the fixed pixel size so the texture stretches to the board.
const svg = (await board.text()).replace(/^<svg([^>]*)>/, (open, attributes) => `<svg${attributes.replace(/ (height|width)="[^"]*"/g, '')} preserveAspectRatio="none">`);
await writeFile(new URL('../src/ui/boards/wood.svg', import.meta.url), svg);
console.log('wood board saved');
