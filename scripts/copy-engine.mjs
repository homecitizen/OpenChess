import { readdir, mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { prepareOpenings } from './prepare-openings.mjs';
await prepareOpenings();
const root = 'node_modules/stockfish';
const files = await readdir(join(root, 'bin'));
const js = files.find(f => /lite-single\.js$/.test(f));
if (!js) throw new Error('No se encuentra Stockfish WASM lite-single en npm.');
const wasm = js.replace(/\.js$/, '.wasm');
await mkdir('public/engine', { recursive: true });
for (const name of [js, wasm]) await copyFile(join(root, 'bin', name), join('public/engine', name));
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
await writeFile('public/engine/manifest.json', JSON.stringify({ file: js, version: pkg.version }));
for (const license of ['Copying.txt', 'COPYING', 'LICENSE']) {
  try { await copyFile(join(root, license), 'public/engine/COPYING.txt'); break; } catch { /* npm versions differ */ }
}
console.log(`Stockfish ${pkg.version}: ${js} + ${wasm}`);
