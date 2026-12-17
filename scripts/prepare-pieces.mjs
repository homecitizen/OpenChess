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
// Staunton: kmar/chess_svg_piece_sets "meridian_shaded" (CC0), recoloured like a wooden tournament set:
// ivory white pieces and charcoal black ones with a soft highlight.
const STAUNTON_REVISION = process.env.STAUNTON_REVISION ?? 'af40ea51e87eddee1ae7ee35ae312893a1271233';
const IVORY = { '#ffffff': '#fffaf0', '#fefdfd': '#fffaf0', '#fdfbfb': '#fffaf0', '#cdcdcd': '#ecdfc6', '#989898': '#bfae90', '#000000': '#2a2622' };
const CHARCOAL = { '#ffffff': '#b4aea6', '#cdcdcd': '#8f8982', '#989898': '#6e6862' };
export function recolour(svg, color) {
  const map = color === 'w' ? IVORY : CHARCOAL;
  // A tighter viewBox (the drawings have a wide margin) makes the pieces fill the square like most sites' sets.
  let out = svg.replace(/<svg\b/, '<svg viewBox="2 1.5 60 60"').replace(/#(?:[0-9a-f]{6})\b/gi, hex => map[hex.toLowerCase()] ?? hex);
  if (color === 'b') {
    out = out.replace(/fill:#000000/g, 'fill:url(#stauntonBody)').replace(/stroke:#000000/g, 'stroke:#161412')
      .replace(/<svg([^>]*)>/, (open) => `${open}<defs><linearGradient id="stauntonBody" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#625d58"/><stop offset="0.4" stop-color="#3d3936"/><stop offset="1" stop-color="#1f1d1b"/></linearGradient></defs>`);
  }
  return out;
}
{
  const rules = [];
  for (const color of ['w', 'b']) for (const [letter, role] of Object.entries(ROLES)) {
    const url = `https://raw.githubusercontent.com/kmar/chess_svg_piece_sets/${STAUNTON_REVISION}/meridian_shaded/${color}${letter.toLowerCase()}.svg`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const svg = Buffer.from(recolour(await response.text(), color)).toString('base64');
    rules.push(`.pieces-staunton .cg-wrap piece.${role}.${color === 'w' ? 'white' : 'black'}{background-image:url('data:image/svg+xml;base64,${svg}')}`);
  }
  await writeFile(new URL('staunton.css', out), `/* staunton piece set: kmar/chess_svg_piece_sets@${STAUNTON_REVISION} meridian_shaded (CC0), recoloured. Licence: THIRD_PARTY_NOTICES.md */\n${rules.join('\n')}\n`);
  console.log(`staunton: ${rules.length} pieces`);
}
const board = await fetch(`${KANEO}/boards/8x8_wood.svg`);
if (!board.ok) throw new Error(`wood board: HTTP ${board.status}`);
await mkdir(new URL('../src/ui/boards/', import.meta.url), { recursive: true });
// Drop the fixed pixel size so the texture stretches to the board.
const svg = (await board.text()).replace(/^<svg([^>]*)>/, (open, attributes) => `<svg${attributes.replace(/ (height|width)="[^"]*"/g, '')} preserveAspectRatio="none">`);
await writeFile(new URL('../src/ui/boards/wood.svg', import.meta.url), svg);
console.log('wood board saved');
